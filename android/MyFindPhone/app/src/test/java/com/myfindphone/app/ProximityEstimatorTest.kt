package com.myfindphone.app

import org.junit.Assert.assertEquals
import org.junit.Test

class ProximityEstimatorTest {
    private fun feed(e: ProximityEstimator, rssi: Int, seconds: Int): ProximityResult {
        var r = e.evaluate(0)
        var t = 0L
        while (t < seconds * 1000L) { e.addSample(rssi, t); r = e.evaluate(t); t += 500 }
        return r
    }

    @Test fun noSamples_isNoSignal() = assertEquals(Proximity.NO_SIGNAL, ProximityEstimator().evaluate(1000).state)

    @Test fun steadyLevels() {
        val cases = listOf(-35 to Proximity.FOUND, -48 to Proximity.VERY_CLOSE, -58 to Proximity.CLOSE,
            -75 to Proximity.SEARCHING, -88 to Proximity.FAR, -96 to Proximity.VERY_FAR)
        for ((rssi, expected) in cases) assertEquals("$rssi dBm", expected, feed(ProximityEstimator(), rssi, 8).state)
    }

    @Test fun invalidReadingsIgnored() {
        val e = ProximityEstimator()
        assertEquals(false, e.addSample(127, 0))
        assertEquals(Proximity.NO_SIGNAL, e.evaluate(100).state)
    }

    @Test fun signalLost_afterSixSeconds() {
        val e = ProximityEstimator()
        feed(e, -60, 5)
        assertEquals(Proximity.NO_SIGNAL, e.evaluate(12000).state)
    }

    @Test fun spikeIsIgnored() {
        val e = ProximityEstimator()
        feed(e, -75, 6)
        e.addSample(-30, 6000)
        assertEquals(Proximity.SEARCHING, e.evaluate(6100).state)
    }

    @Test fun cadenceGetsFaster() {
        val order = listOf(Proximity.VERY_FAR, Proximity.FAR, Proximity.SEARCHING, Proximity.GETTING_CLOSER, Proximity.CLOSE, Proximity.VERY_CLOSE)
        for (i in 0 until order.size - 1) assert(order[i].beepIntervalMs!! > order[i + 1].beepIntervalMs!!)
        assertEquals(0L, Proximity.FOUND.beepIntervalMs)
    }
}
