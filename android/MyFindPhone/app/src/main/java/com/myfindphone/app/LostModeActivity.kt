package com.myfindphone.app

import android.os.Bundle
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Spinner
import org.json.JSONArray
import org.json.JSONObject

class LostModeActivity : BaseActivity() {
    private var devices = JSONArray()
    private var selected = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screen("Lost Mode"); add(muted("Loading..."))
        Async.run({ Api.user(this, "GET", "/api/devices").getJSONArray("devices") }) { r ->
            r.onSuccess { devices = it; render() }.onFailure { e -> if (!handleAuthFailure(e)) { screen("Lost Mode"); add(note(errorText(e), warn = true)) } }
        }
    }

    private fun render() {
        screen("Lost Mode", "Mark a phone as lost and show your message on it.")
        if (devices.length() == 0) { add(muted("No phones registered yet."), 14); return }
        val names = (0 until devices.length()).map { devices.getJSONObject(it).getString("name") }
        add(Spinner(this).apply {
            adapter = ArrayAdapter(this@LostModeActivity, android.R.layout.simple_spinner_dropdown_item, names)
            setSelection(selected)
            onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) { if (pos != selected) { selected = pos; render() } }
                override fun onNothingSelected(p: AdapterView<*>?) {}
            }
        }, 14)

        val d = devices.getJSONObject(selected)
        val id = d.getString("id")
        if (d.getBoolean("lost")) {
            add(note("Lost Mode is ON for ${d.getString("name")}.", warn = true), 14)
            add(button("Turn Lost Mode off") {
                confirm("Turn Lost Mode off?", "${d.getString("name")} returns to normal.", "Turn off") {
                    Async.run({ Api.user(this, "DELETE", "/api/lost-mode/$id") }) { r ->
                        r.onSuccess { d.put("lost", false); toast("Lost Mode turned off"); render() }.onFailure { e -> if (!handleAuthFailure(e)) toast(errorText(e)) }
                    }
                }
            }, 12)
        } else {
            val msg = input("Message for whoever finds it", value = "This phone is lost. Please call me.")
            val contact = input("Contact phone number", type = android.text.InputType.TYPE_CLASS_PHONE)
            add(msg, 14); add(contact, 8)
            add(button("ACTIVATE LOST MODE", danger = true) {
                confirm("Activate Lost Mode?", "${d.getString("name")} will show your message and report its location more often. This takes effect only when the phone next contacts the server.", "Activate") {
                    val body = JSONObject().put("confirm", true).put("message", msg.text.toString().trim()).put("contactPhone", contact.text.toString().trim())
                    Async.run({ Api.user(this, "POST", "/api/lost-mode/$id", body) }) { r ->
                        r.onSuccess { d.put("lost", true); toast("Lost Mode saved on the server"); render() }.onFailure { e -> if (!handleAuthFailure(e)) toast(errorText(e)) }
                    }
                }
            }, 14)
        }
        add(note("Lost Mode cannot reach a phone that is switched off or has no internet."), 16)
    }
}
