package com.myfindphone.app

import java.nio.ByteBuffer
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Bluetooth identity token. Same algorithm as server/src/utils/bleToken.js (checked with the same test vector).
 *
 *   token       = first 8 bytes of HMAC-SHA256(bleKey, "MFP1" || uint64_be(windowIndex))
 *   windowIndex = floor(unixSeconds / 300)
 *   advertised  = manufacturer data, company id 0xFFFF:  'M', version(1), token(8 bytes)
 *
 * This lets the owner's finder phone recognise the owner's phone (and not an arbitrary nearby BLE device).
 * It identifies; it does not encrypt or authenticate a connection. A nearby attacker could replay a captured token
 * for up to ~15 minutes. That is why this version supports proximity finding only - no command is accepted over Bluetooth.
 */
object BleIdentity {
    const val COMPANY_ID = 0xFFFF
    const val VERSION = 1
    private const val WINDOW_SECONDS = 300L
    private val PREFIX = "MFP1".toByteArray(Charsets.US_ASCII)

    fun windowIndex(nowMs: Long): Long = nowMs / 1000 / WINDOW_SECONDS

    fun token(key: ByteArray, index: Long): ByteArray {
        val msg = ByteBuffer.allocate(PREFIX.size + 8).put(PREFIX).putLong(index).array() // big-endian
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        return mac.doFinal(msg).copyOf(8)
    }

    fun payload(key: ByteArray, nowMs: Long): ByteArray =
        byteArrayOf('M'.code.toByte(), VERSION.toByte()) + token(key, windowIndex(nowMs))

    /** Returns the 8-byte token inside advertised manufacturer data, or null if it is not one of ours. */
    fun parsePayload(data: ByteArray?): ByteArray? {
        if (data == null || data.size != 10) return null
        if (data[0] != 'M'.code.toByte() || data[1] != VERSION.toByte()) return null
        return data.copyOfRange(2, 10)
    }

    fun matches(key: ByteArray, tokenBytes: ByteArray, nowMs: Long): Boolean {
        val w = windowIndex(nowMs)
        return (w - 1..w + 1).any { MessageDigest.isEqual(token(key, it), tokenBytes) }
    }
}
