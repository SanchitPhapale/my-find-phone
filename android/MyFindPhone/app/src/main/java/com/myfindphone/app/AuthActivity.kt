package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.TextView
import org.json.JSONObject

/** Login and Register on one screen. Nothing is stored or shown as success until the server really accepted the request. */
class AuthActivity : BaseActivity() {
    private var registerMode = false
    private lateinit var form: android.widget.LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    private fun render() {
        screen(if (registerMode) "Create account" else "Sign in", "Use the same account as the My Find Phone website.")
        val server = input("Server address", value = prefs.serverUrl, type = InputType.TYPE_TEXT_VARIATION_URI)
        add(muted("Server address (https://... for your deployed backend)"), 18)
        add(server, 4)

        val name = input("Your name"); val username = input("Username")
        val email = input("Email", type = InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); val phone = input("Phone number (optional if email given)", type = InputType.TYPE_CLASS_PHONE)
        val identifier = input("Username, email or phone"); val password = input("Password (min 10 characters)", password = true)
        val error = text("", 14f, Ui.RED)

        if (registerMode) listOf<EditText>(name, username, email, phone).forEach { add(it) } else add(identifier)
        add(password)
        add(error, 8)

        val submit = button(if (registerMode) "Create account" else "Sign in", primary = true) { btn ->
            error.text = ""
            Api.checkUrl(server.text.toString())?.let { error.text = it; return@button }
            prefs.serverUrl = server.text.toString()
            val body = JSONObject()
            val path: String
            if (registerMode) {
                path = "/api/auth/register"
                body.put("name", name.text.toString().trim()).put("username", username.text.toString().trim()).put("password", password.text.toString())
                if (email.text.isNotBlank()) body.put("email", email.text.toString().trim())
                if (phone.text.isNotBlank()) body.put("phone", phone.text.toString().trim())
            } else {
                path = "/api/auth/login"
                body.put("identifier", identifier.text.toString().trim()).put("password", password.text.toString())
            }
            btn.isEnabled = false; (btn as TextView).text = "Please wait..."
            Async.run({ Api.open(this, "POST", path, body) }) { r ->
                btn.isEnabled = true; btn.text = if (registerMode) "Create account" else "Sign in"
                r.onSuccess {
                    Api.saveSession(this, it)
                    startActivity(Intent(this, HomeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
                }.onFailure { e ->
                    val details = (e as? ApiException)?.message ?: errorText(e)
                    error.text = details
                }
            }
        }
        add(submit, 14)
        add(button(if (registerMode) "I already have an account" else "Create a new account") { registerMode = !registerMode; render() }, 8)
    }
}
