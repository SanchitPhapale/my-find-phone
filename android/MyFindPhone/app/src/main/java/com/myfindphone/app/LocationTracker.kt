package com.myfindphone.app

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Looper

/**
 * Continuous position updates for live tracking (GPS and network providers, whichever are switched on).
 * Fixes are delivered as measured by the phone; nothing is invented or interpolated.
 */
class LocationTracker(private val ctx: Context, private val onFix: (Location) -> Unit) {
    private val lm = ctx.getSystemService(LocationManager::class.java)
    private var listener: LocationListener? = null
    val isRunning get() = listener != null

    @SuppressLint("MissingPermission")
    @Synchronized
    fun start(intervalMs: Long): Boolean {
        stop()
        if (!Permissions.location(ctx)) return false
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }
        if (providers.isEmpty()) return false
        val l = object : LocationListener {
            override fun onLocationChanged(location: Location) { onFix(location) }
            @Deprecated("Deprecated in Java") override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        return try {
            providers.forEach { lm.requestLocationUpdates(it, intervalMs, 0f, l, Looper.getMainLooper()) }
            listener = l
            true
        } catch (e: SecurityException) { false }
    }

    @Synchronized
    fun stop() {
        listener?.let { runCatching { lm.removeUpdates(it) } }
        listener = null
    }
}
