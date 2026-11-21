package com.myfindphone.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BleIdentityTest {
    private val key = ByteArray(32) { it.toByte() }
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    @Test fun knownAnswerVectors_matchServer() {
        // Computed independently with Python hmac and Node (server/tests/unit/bleToken.test.js).
        assertEquals("4111612826b9158e", hex(BleIdentity.token(key, 1000)))
        assertEquals("f1ef3db563a10026", hex(BleIdentity.token(key, 5876543)))
    }

    @Test fun payloadRoundTrip() {
        val now = 1000L * 300 * 1000 + 5000
        val p = BleIdentity.payload(key, now)
        assertEquals(10, p.size)
        val token = BleIdentity.parsePayload(p)!!
        assertTrue(BleIdentity.matches(key, token, now))
    }

    @Test fun acceptsAdjacentWindowsOnly() {
        val now = 1000L * 300 * 1000 + 5000
        assertTrue(BleIdentity.matches(key, BleIdentity.token(key, 999), now))
        assertTrue(BleIdentity.matches(key, BleIdentity.token(key, 1001), now))
        assertFalse(BleIdentity.matches(key, BleIdentity.token(key, 1002), now))
    }

    @Test fun rejectsForeignDevices() {
        val other = ByteArray(32) { 9 }
        val now = 1000L * 300 * 1000
        assertFalse(BleIdentity.matches(key, BleIdentity.token(other, 1000), now))
        assertNull(BleIdentity.parsePayload(byteArrayOf(1, 2, 3)))
        assertNull(BleIdentity.parsePayload(null))
        assertNull(BleIdentity.parsePayload(ByteArray(10)))
    }
}
