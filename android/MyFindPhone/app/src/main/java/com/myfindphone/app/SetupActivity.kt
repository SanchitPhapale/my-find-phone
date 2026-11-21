package com.myfindphone.app

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.bluetooth.BluetoothManager
import org.json.JSONObject

/** Registers THIS phone with the account and stores its secrets (encrypted). */
class SetupActivity : BaseActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screen("Device setup", "Register this phone so your account can find it.")
        if (prefs.hasDevice) {
            val c = card(); add(c)
            kv(c, "Registered as", prefs.deviceName ?: "-", true)
            kv(c, "Device ID", prefs.deviceId ?: "-")
            add(note("This phone is already registered. Registering again creates new credentials for the same phone."), 12)
        }
        val name = input("Phone name", value = prefs.deviceName ?: "My ${Build.MODEL}")
        add(muted("Name shown on the website"), 16); add(name, 4)
        val error = text("", 14f, Ui.RED); add(error, 8)

        add(button(if (prefs.hasDevice) "Register again" else "Register this phone", primary = true) { btn ->
            val adapter = getSystemService(BluetoothManager::class.java)?.adapter
            val body = JSONObject().put("installId", prefs.installId).put("name", name.text.toString().trim())
                .put("model", Build.MODEL).put("osVersion", "Android ${Build.VERSION.RELEASE}").put("appVersion", BuildConfig.VERSION_NAME)
                .put("bleSupported", packageManager.hasSystemFeature("android.hardware.bluetooth_le"))
                .put("bleAdvertiseSupported", adapter?.bluetoothLeAdvertiser != null || adapter?.isMultipleAdvertisementSupported == true)
            btn.isEnabled = false
            Async.run({ Api.user(this, "POST", "/api/devices/register", body) }) { r ->
                btn.isEnabled = true
                r.onSuccess {
                    val cred = it.getJSONObject("credentials")
                    prefs.deviceId = cred.getString("deviceId"); prefs.deviceSecret = cred.getString("deviceSecret")
                    prefs.deviceName = it.getJSONObject("device").getString("name")
                    prefs.ownBleKey = it.getJSONObject("ble").getString("key")
                    startActivity(Intent(this, PermissionsActivity::class.java)); finish()
                }.onFailure { e -> if (!handleAuthFailure(e)) error.text = errorText(e) }
            }
        }, 16)
        add(button("Skip - use this phone only as a finder") { finish() }, 8)
        add(note("A finder-only phone does not need to be registered: it can scan for your other phones over Bluetooth using keys it downloads while signed in."), 16)
    }
}
