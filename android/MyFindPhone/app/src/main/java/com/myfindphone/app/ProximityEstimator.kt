package com.myfindphone.app

import kotlin.math.abs

/** Approximate proximity states. Same rules as web/js/proximity.js. RSSI is NOT an exact distance or direction. */
enum class Proximity(val label: String, val beepIntervalMs: Long?, val litRings: Int) {
    NO_SIGNAL("NO SIGNAL", null, 0),
    VERY_FAR("VERY FAR", 2200, 1),
    FAR("FAR", 1500, 2),
    SEARCHING("SEARCHING", 1000, 3),
    GETTING_CLOSER("GETTING CLOSER", 600, 3),
    CLOSE("CLOSE", 300, 4),
    VERY_CLOSE("VERY CLOSE", 150, 5),
    FOUND("FOUND", 0, 5), // 0 = continuous tone
}

enum class Trend { CLOSER, FARTHER, STEADY, UNKNOWN }

data class ProximityResult(val state: Proximity, val smoothedRssi: Int?, val trend: Trend, val samples: Int, val lastSampleAt: Long?)

class ProximityEstimator {
    private var ema: Double? = null
    private val history = ArrayList<Pair<Long, Double>>()
    private var outlierRun = 0
    private var samples = 0
    private var lastSampleAt: Long? = null
    private var committed = Proximity.NO_SIGNAL
    private var pending: Proximity? = null
    private var pendingCount = 0

    fun addSample(rssi: Int, t: Long): Boolean {
        if (rssi < MIN_RSSI || rssi > MAX_RSSI) return false
        lastSampleAt = t
        samples++
        val cur = ema
        if (cur == null) ema = rssi.toDouble()
        else if (abs(rssi - cur) > OUTLIER_DB && outlierRun < 2) { outlierRun++; return true }
        else { outlierRun = 0; ema = cur + ALPHA * (rssi - cur) }
        history.add(t to ema!!)
        history.removeAll { t - it.first > TREND_WINDOW_MS * 2 }
        return true
    }

    private fun trend(t: Long): Trend {
        val win = history.filter { t - it.first <= TREND_WINDOW_MS }
        if (win.size < 2) return Trend.UNKNOWN
        val first = win.first(); val last = win.last()
        if (last.first - first.first < TREND_MIN_SPAN_MS) return Trend.UNKNOWN
        val d = last.second - first.second
        return if (d >= TREND_DB) Trend.CLOSER else if (d <= -TREND_DB) Trend.FARTHER else Trend.STEADY
    }

    fun evaluate(t: Long): ProximityResult {
        val last = lastSampleAt
        val level = ema
        val stale = last == null || t - last > STALE_MS
        val tr = trend(t)
        val candidate = if (stale || level == null) Proximity.NO_SIGNAL else classify(level, tr)
        if (candidate == committed) { pending = null; pendingCount = 0 }
        else if (candidate == Proximity.NO_SIGNAL) { committed = candidate; pending = null; pendingCount = 0 }
        else {
            if (candidate == pending) pendingCount++ else { pending = candidate; pendingCount = 1 }
            if (pendingCount >= DWELL || committed == Proximity.NO_SIGNAL) { committed = candidate; pending = null; pendingCount = 0 }
        }
        return ProximityResult(committed, level?.let { Math.round(it).toInt() }, tr, samples, last)
    }

    fun reset() {
        ema = null; history.clear(); outlierRun = 0; samples = 0; lastSampleAt = null
        committed = Proximity.NO_SIGNAL; pending = null; pendingCount = 0
    }

    companion object {
        const val MIN_RSSI = -100
        const val MAX_RSSI = -20
        const val ALPHA = 0.3
        const val OUTLIER_DB = 25.0
        const val STALE_MS = 6000L
        const val TREND_WINDOW_MS = 4000L
        const val TREND_MIN_SPAN_MS = 1500L
        const val TREND_DB = 3.0
        const val DWELL = 2

        fun classify(level: Double, trend: Trend): Proximity = when {
            level >= -40 -> Proximity.FOUND
            level >= -52 -> Proximity.VERY_CLOSE
            level >= -62 -> Proximity.CLOSE
            level >= -85 -> if (trend == Trend.CLOSER) Proximity.GETTING_CLOSER else Proximity.SEARCHING
            level >= -92 -> Proximity.FAR
            else -> Proximity.VERY_FAR
        }
    }
}
