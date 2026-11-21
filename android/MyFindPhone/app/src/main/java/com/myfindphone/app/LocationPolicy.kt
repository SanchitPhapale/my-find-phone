package com.myfindphone.app

/** Pure rules for which position fixes are worth sending. Kept free of Android classes so it can be unit tested. */
object LocationPolicy {
    const val MAX_AGE_MS = 120_000L        // a fix older than 2 minutes is not "live"
    const val MAX_ACCURACY_M = 2_000f      // worse than 2 km is useless for finding a phone
    const val MIN_INTERVAL_MS = 4_000L

    fun shouldSend(ageMs: Long, accuracyM: Float?, sinceLastSendMs: Long, minIntervalMs: Long = MIN_INTERVAL_MS): Boolean {
        if (ageMs < -60_000L) return false                     // timestamp far in the future: the phone's clock is wrong
        if (ageMs > MAX_AGE_MS) return false
        if (accuracyM != null && accuracyM > MAX_ACCURACY_M) return false
        return sinceLastSendMs >= minIntervalMs
    }
}
