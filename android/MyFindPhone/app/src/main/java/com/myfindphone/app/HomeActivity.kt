package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import org.json.JSONArray

class HomeActivity : BaseActivity() {
    private var devices: JSONArray? = null
    private var loadError: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!prefs.isSignedIn) { startActivity(Intent(this, AuthActivity::class.java)); finish(); return }
    }

    override fun onResume() {
        super.onResume()
        if (!prefs.isSignedIn) return
        render()
        Async.run({ Api.user(this, "GET", "/api/devices").getJSONArray("devices") }) { r ->
            r.onSuccess { devices = it; loadError = null }.onFailure { e -> if (handleAuthFailure(e)) return@run; loadError = errorText(e) }
            render()
        }
        // Save the Bluetooth keys of this account's phones on THIS phone, so Bluetooth finding keeps working with no internet later.
        Async.run({ Api.user(this, "GET", "/api/finder/profiles").getJSONArray("profiles") }) { r -> r.onSuccess { prefs.finderProfiles = it.toString() } }
    }

    private fun render() {
        screen("My Find Phone", "Signed in as ${prefs.userName ?: "you"}")

        if (prefs.lostActive) add(note("This phone is marked LOST. ${prefs.lostMessage}${if (prefs.lostPhone.isNotBlank()) "  Call: ${prefs.lostPhone}" else ""}", warn = true), 14)

        // ----- this phone -----
        val me = card(); add(me, 16)
        me.addView(text("This phone", 18f, Ui.TEXT, true))
        if (!prefs.hasDevice) {
            me.addView(muted("Not registered. Register it to make it findable from your account."), lp(6))
            me.addView(button("Register this phone", primary = true) { startActivity(Intent(this, SetupActivity::class.java)) }, lp(10))
        } else {
            kv(me, "Name", prefs.deviceName ?: "-")
            kv(me, "Findable", if (prefs.findable && LinkStatus.serviceRunning) "ON" else if (prefs.findable) "starting..." else "OFF", prefs.findable && LinkStatus.serviceRunning)
            kv(me, "Server", if (LinkStatus.serverConnected) "connected" else "not connected", LinkStatus.serverConnected)
            kv(me, "Bluetooth advertising", if (LinkStatus.advertising) "yes" else "no", LinkStatus.advertising)
            me.addView(button(if (prefs.findable) "Stop being findable" else "Make this phone findable", primary = !prefs.findable) { toggleFindable() }, lp(10))
            me.addView(button("Device details") { startActivity(Intent(this, DeviceDetailsActivity::class.java).putExtra("id", prefs.deviceId)) }, lp(8))
        }

        // ----- find -----
        add(button("Find a phone nearby (Bluetooth)", primary = true) { startActivity(Intent(this, FindActivity::class.java)) }, 16)

        // ----- account devices -----
        add(text("Your phones", 18f, Ui.TEXT, true), 22)
        val list = devices
        if (loadError != null) add(note("Could not load phones: $loadError", warn = true))
        else if (list == null) add(muted("Loading..."))
        else if (list.length() == 0) add(muted("No phones registered yet."))
        else for (i in 0 until list.length()) {
            val d = list.getJSONObject(i)
            val c = card(); add(c, 8)
            c.addView(text(d.getString("name"), 16f, Ui.TEXT, true))
            kv(c, "Status", if (d.getBoolean("online")) "online" else "offline", d.getBoolean("online"))
            kv(c, "Lost Mode", if (d.getBoolean("lost")) "ON" else "off", if (d.getBoolean("lost")) false else null)
            c.addView(button("Ring / details") { startActivity(Intent(this, DeviceDetailsActivity::class.java).putExtra("id", d.getString("id"))) }, lp(8))
        }

        add(button("Lost Mode") { startActivity(Intent(this, LostModeActivity::class.java)) }, 22)
        add(button("Diagnostics") { startActivity(Intent(this, DiagnosticsActivity::class.java)) }, 8)
        add(button("Permissions") { startActivity(Intent(this, PermissionsActivity::class.java)) }, 8)
        add(button("Settings") { startActivity(Intent(this, SettingsActivity::class.java)) }, 8)
    }

    private fun toggleFindable() {
        if (prefs.findable) { prefs.findable = false; DeviceLinkService.stop(this); render(); return }
        if (!Permissions.canRunFindableService(this)) { toast("Grant Bluetooth permissions first."); startActivity(Intent(this, PermissionsActivity::class.java)); return }
        prefs.findable = true
        DeviceLinkService.start(this, fromUi = true)
        Async.postDelayed(1500) { render() }
        render()
    }
}
