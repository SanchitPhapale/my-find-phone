package com.myfindphone.app

import android.bluetooth.BluetoothManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.PowerManager

/** Facts about this phone shown on the Diagnostics screen. Every value is read from the system, none is assumed. */
object Diagnostics {
    data class Row(val name: String, val value: String, val ok: Boolean?)

    fun isOnline(ctx: Context): Boolean {
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    private fun keyCount(p: Prefs) = try { org.json.JSONArray(p.finderProfiles ?: "[]").length() } catch (_: Exception) { 0 }

    fun rows(ctx: Context): List<Row> {
        val adapter = ctx.getSystemService(BluetoothManager::class.java)?.adapter
        val pm = ctx.getSystemService(PowerManager::class.java)
        val ignoringBattery = pm.isIgnoringBatteryOptimizations(ctx.packageName)
        val online = isOnline(ctx)
        val p = Prefs.get(ctx)
        return listOf(
            Row("Bluetooth", if (adapter == null) "NOT AVAILABLE" else if (adapter.isEnabled) "AVAILABLE (on)" else "OFF", adapter?.isEnabled),
            Row("BLE", if (ctx.packageManager.hasSystemFeature("android.hardware.bluetooth_le")) "SUPPORTED" else "NOT SUPPORTED", ctx.packageManager.hasSystemFeature("android.hardware.bluetooth_le")),
            Row("BLE advertising", if (adapter?.bluetoothLeAdvertiser != null) "SUPPORTED" else "NOT SUPPORTED", adapter?.bluetoothLeAdvertiser != null),
            Row("Bluetooth scan permission", if (Permissions.bluetoothScan(ctx)) "GRANTED" else "DENIED", Permissions.bluetoothScan(ctx)),
            Row("Bluetooth advertise permission", if (Permissions.bluetoothAdvertise(ctx)) "GRANTED" else "DENIED", Permissions.bluetoothAdvertise(ctx)),
            Row("Location permission", when (Permissions.locationState(ctx)) { "granted" -> "GRANTED (precise)"; "approximate" -> "APPROXIMATE ONLY (choose Precise)"; else -> "DENIED" }, Permissions.fineLocation(ctx)),
            Row("Location while app is closed", if (Permissions.backgroundLocation(ctx)) "ALLOWED" else "NOT ALLOWED (optional: Allow all the time)", Permissions.backgroundLocation(ctx)),
            Row("Location switch (system)", if (Permissions.locationSwitchOn(ctx)) "ON" else "OFF", Permissions.locationSwitchOn(ctx)),
            Row("Notifications", if (Permissions.notifications(ctx)) "GRANTED" else "DENIED", Permissions.notifications(ctx)),
            Row("Battery optimization", if (ignoringBattery) "UNRESTRICTED (good)" else "OPTIMIZED (Android may stop the app)", ignoringBattery),
            Row("Internet", if (online) "ONLINE" else "OFFLINE", online),
            Row("Server", if (!p.hasDevice) "THIS PHONE IS NOT REGISTERED" else if (LinkStatus.serverConnected) "CONNECTED" else "DISCONNECTED" + (LinkStatus.lastError?.let { " ($it)" } ?: ""), if (p.hasDevice) LinkStatus.serverConnected else null),
            Row("Findable service", if (LinkStatus.serviceRunning) "RUNNING" else "STOPPED", LinkStatus.serviceRunning),
            Row("Advertising now", if (LinkStatus.advertising) "YES" else "NO" + (LinkStatus.advertisingError?.let { " ($it)" } ?: ""), LinkStatus.advertising),
            Row("Last location sent", if (LinkStatus.lastLocationAt > 0) java.text.DateFormat.getTimeInstance().format(java.util.Date(LinkStatus.lastLocationAt)) else "never" + (LinkStatus.lastLocationNote?.let { " ($it)" } ?: ""), null),
            Row("Live tracking", if (LinkStatus.trackingActive) "ACTIVE until ${LinkStatus.trackingUntil}" else "off", null),
            Row("Offline Bluetooth finding", keyCount(p).let { if (it > 0) "READY ($it phone key(s) saved)" else "NOT READY (sign in with internet once)" }, keyCount(p) > 0),
            Row("Last command", LinkStatus.lastCommand ?: "none", null),
        )
    }
}
