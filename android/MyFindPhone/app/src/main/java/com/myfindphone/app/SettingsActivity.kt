package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import android.text.InputType
import org.json.JSONObject

class SettingsActivity : BaseActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screen("Settings")
        val c = card(); add(c, 14)
        kv(c, "Signed in as", prefs.userName ?: "-")
        kv(c, "App version", BuildConfig.VERSION_NAME)
        kv(c, "Build", if (BuildConfig.DEBUG) "debug" else "release")

        val server = input("Server address", value = prefs.serverUrl, type = InputType.TYPE_TEXT_VARIATION_URI)
        add(muted("Server address"), 18); add(server, 4)
        add(button("Save server address") {
            val err = Api.checkUrl(server.text.toString())
            if (err != null) toast(err) else { prefs.serverUrl = server.text.toString(); toast("Saved") }
        }, 8)

        add(button("Diagnostics") { startActivity(Intent(this, DiagnosticsActivity::class.java)) }, 18)

        if (prefs.hasDevice) add(button("Remove this phone from my account", danger = true) {
            confirm("Remove this phone?", "It will stop being findable and its credentials are revoked on the server.", "Remove") {
                val id = prefs.deviceId
                Async.run({ Api.user(this, "DELETE", "/api/devices/$id") }) { r ->
                    r.onSuccess { DeviceLinkService.stop(this); prefs.forgetDevice(); toast("Phone removed"); recreate() }.onFailure { e -> if (!handleAuthFailure(e)) toast(errorText(e)) }
                }
            }
        }, 8)

        add(button("Sign out", danger = true) {
            val rt = prefs.refreshToken
            DeviceLinkService.stop(this)
            Async.run({ if (rt != null) runCatching { Api.user(this, "POST", "/api/auth/logout", JSONObject().put("refreshToken", rt)) } }) {
                prefs.signOut(); prefs.findable = false
                startActivity(Intent(this, AuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            }
        }, 8)
        add(note("To change your password or delete your account, use the website (Settings page)."), 18)
    }
}
