package com.myfindphone.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

object Permissions {
    private fun granted(ctx: Context, p: String) = ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED

    /** Runtime Bluetooth permissions (Android 12+). Older versions need location for scanning instead. */
    fun bluetoothScan(ctx: Context) =
        if (Build.VERSION.SDK_INT >= 31) granted(ctx, Manifest.permission.BLUETOOTH_SCAN) else granted(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
    fun bluetoothAdvertise(ctx: Context) = if (Build.VERSION.SDK_INT >= 31) granted(ctx, Manifest.permission.BLUETOOTH_ADVERTISE) else true
    fun bluetoothConnect(ctx: Context) = if (Build.VERSION.SDK_INT >= 31) granted(ctx, Manifest.permission.BLUETOOTH_CONNECT) else true
    fun location(ctx: Context) = granted(ctx, Manifest.permission.ACCESS_FINE_LOCATION) || granted(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
    fun fineLocation(ctx: Context) = granted(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
    /** "granted" = precise, "approximate" = coarse only (Android 12+ lets the user pick), "denied". Same words the server uses. */
    fun locationState(ctx: Context) = if (fineLocation(ctx)) "granted" else if (location(ctx)) "approximate" else "denied"
    /** Needed for location while the app is closed (Android 10+: user must choose "Allow all the time"). */
    fun backgroundLocation(ctx: Context) = if (Build.VERSION.SDK_INT < 29) location(ctx) else granted(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
    /** The system-wide Location switch (quick settings). Bluetooth scanning on Android 11 and older also needs it. */
    fun locationSwitchOn(ctx: Context) = androidx.core.location.LocationManagerCompat.isLocationEnabled(ctx.getSystemService(android.location.LocationManager::class.java))
    fun notifications(ctx: Context) = Build.VERSION.SDK_INT < 33 || granted(ctx, Manifest.permission.POST_NOTIFICATIONS)

    /** Everything the permission screen asks for. */
    fun required(): Array<String> {
        val l = ArrayList<String>()
        if (Build.VERSION.SDK_INT >= 31) { l.add(Manifest.permission.BLUETOOTH_SCAN); l.add(Manifest.permission.BLUETOOTH_ADVERTISE); l.add(Manifest.permission.BLUETOOTH_CONNECT) }
        l.add(Manifest.permission.ACCESS_FINE_LOCATION)
        l.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS)
        return l.toTypedArray()
    }

    fun canRunFindableService(ctx: Context) = bluetoothAdvertise(ctx) && bluetoothConnect(ctx)
}
