package com.myfindphone.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocationPolicyTest {
    @Test fun freshAccurateFixIsSent() = assertTrue(LocationPolicy.shouldSend(2_000, 12f, 10_000))
    @Test fun staleFixIsNotLive() = assertFalse(LocationPolicy.shouldSend(5 * 60_000L, 12f, 10_000))
    @Test fun uselessAccuracyIsDropped() = assertFalse(LocationPolicy.shouldSend(1_000, 5_000f, 10_000))
    @Test fun unknownAccuracyIsAllowed() = assertTrue(LocationPolicy.shouldSend(1_000, null, 10_000))
    @Test fun throttled() = assertFalse(LocationPolicy.shouldSend(1_000, 10f, 1_000))
    @Test fun futureTimestampMeansWrongClock() = assertFalse(LocationPolicy.shouldSend(-10 * 60_000L, 10f, 10_000))
}
