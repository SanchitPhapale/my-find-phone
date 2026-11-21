package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts

class PermissionsActivity : BaseActivity() {
    private val request = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { render() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    override fun onResume() { super.onResume(); render() }

    private fun render() {
        screen("Permissions", "Each permission is used only for the purpose shown.")
        val c = card(); add(c)
        kv(c, "Bluetooth scan", if (Permissions.bluetoothScan(this)) "granted" else "needed", Permissions.bluetoothScan(this))
        kv(c, "Bluetooth advertise", if (Permissions.bluetoothAdvertise(this)) "granted" else "needed", Permissions.bluetoothAdvertise(this))
        kv(c, "Bluetooth connect", if (Permissions.bluetoothConnect(this)) "granted" else "needed", Permissions.bluetoothConnect(this))
        kv(c, "Location", when (Permissions.locationState(this)) { "granted" -> "precise"; "approximate" -> "approximate only - choose Precise"; else -> "needed" }, Permissions.fineLocation(this))
        kv(c, "Location while app is closed", if (Permissions.backgroundLocation(this)) "allowed" else "not allowed (optional)", Permissions.backgroundLocation(this))
        kv(c, "Notifications", if (Permissions.notifications(this)) "granted" else "needed", Permissions.notifications(this))
        add(note("Bluetooth: find your phones nearby and let this phone be found. Location: report where this phone last was (and, on older Android, required for Bluetooth scanning). Notifications: show the always-on indicator Android requires."), 14)
        add(button("Grant permissions", primary = true) { request.launch(Permissions.required()) }, 14)
        add(button("Allow location all the time") {
            if (!Permissions.location(this)) { toast("Grant location first, then come back."); request.launch(Permissions.required()); return@button }
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                toast("Open Permissions > Location and choose \"Allow all the time\" (and Use precise location).")
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName")))
            } else request.launch(arrayOf(android.Manifest.permission.ACCESS_BACKGROUND_LOCATION))
        }, 8)
        add(muted("Optional, but it makes live tracking more reliable when the app is closed. Without it Android may stop location updates in the background."), 6)
        add(button("Battery settings (set to Unrestricted)") { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }, 8)
        add(muted("Many phone makers stop background apps aggressively. Choose this app in the list and set it to \"Don't optimize\" / \"Unrestricted\"."), 6)
        add(button("Continue") { startActivity(Intent(this, HomeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)); finish() }, 14)
    }
}
