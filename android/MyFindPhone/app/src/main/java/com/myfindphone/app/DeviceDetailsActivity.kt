package com.myfindphone.app

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.TextView
import org.json.JSONObject
import java.util.UUID

/** Details of one phone plus remote Ring / Stop / Vibrate with an evidence-based status list. */
class DeviceDetailsActivity : BaseActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var deviceId: String
    private lateinit var cmdText: TextView
    private var polling: Runnable? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        deviceId = intent.getStringExtra("id") ?: run { finish(); return }
        screen("Phone details")
        cmdText = text("", 14f, Ui.TEXT)
        add(muted("Loading..."))
        load()
    }

    private fun load() {
        Async.run({ Api.user(this, "GET", "/api/devices/$deviceId") }) { r ->
            r.onSuccess { render(it.getJSONObject("device")) }.onFailure { e -> if (!handleAuthFailure(e)) { screen("Phone details"); add(note(errorText(e), warn = true)) } }
        }
    }

    private fun render(d: JSONObject) {
        screen(d.getString("name"), "Phone details")
        val c = card(); add(c, 14)
        kv(c, "Status", if (d.getBoolean("online")) "online" else "offline", d.getBoolean("online"))
        kv(c, "Last seen", if (d.isNull("lastSeenAt")) "never" else d.getString("lastSeenAt"))
        val b = d.optJSONObject("battery"); kv(c, "Battery", if (b != null) "${b.getInt("level")}%" else "not reported")
        val ble = d.getJSONObject("ble"); kv(c, "Bluetooth", if (ble.getBoolean("supported")) (if (ble.getBoolean("advertising")) "advertising" else "supported") else "not supported")
        val loc = d.optJSONObject("lastLocation"); kv(c, "Last known location", if (loc != null) "%.5f, %.5f".format(loc.getDouble("lat"), loc.getDouble("lng")) else "none reported")
        kv(c, "Lost Mode", if (d.getBoolean("lost")) "ON" else "off", if (d.getBoolean("lost")) false else null)
        kv(c, "Model / OS", "${d.optString("model")} ${d.optString("osVersion")}")
        if (!d.getBoolean("online")) add(note("This phone has not contacted the server recently. Commands will be queued and expire if it does not fetch them in time.", warn = true), 12)

        add(button("🔔 RING MY PHONE", primary = true) { send("ring") }, 16)
        add(button("Stop ringing") { send("stop-ring") }, 8)
        add(button("Vibrate") { send("vibrate") }, 8)
        add(cmdText, 14)
        add(muted("Ringing needs the phone to be online with the app's findable service running. The status above only shows what the server and phone have really reported."), 8)
    }

    private fun send(kind: String) {
        cmdText.text = "Sending request..."
        Async.run({ Api.user(this, "POST", "/api/devices/$deviceId/$kind", JSONObject(), UUID.randomUUID().toString()) }) { r ->
            r.onSuccess { track(it.getJSONObject("command").getString("id")); cmdText.text = it.optString("note") }
                .onFailure { e -> if (!handleAuthFailure(e)) cmdText.text = "Not sent: ${errorText(e)}" }
        }
    }

    private fun track(cmdId: String) {
        polling?.let { handler.removeCallbacks(it) }
        val until = System.currentTimeMillis() + 5 * 60_000L
        val tick = object : Runnable {
            override fun run() {
                Async.run({ Api.user(this@DeviceDetailsActivity, "GET", "/api/devices/$deviceId/commands/$cmdId").getJSONObject("command") }) { r ->
                    r.onSuccess { c ->
                        val hist = c.getJSONArray("history")
                        val lines = (0 until hist.length()).joinToString("\n") { "✓ " + hist.getJSONObject(it).getString("status") }
                        cmdText.text = "${c.getString("type")}\n$lines\n\n${c.getString("meaning")}"
                        val s = c.getString("status")
                        if (s in listOf("executed", "failed", "expired") || System.currentTimeMillis() > until) return@onSuccess
                        handler.postDelayed(this, 1500)
                    }.onFailure { handler.postDelayed(this, 3000) }
                }
            }
        }
        polling = tick
        tick.run()
    }

    override fun onDestroy() { polling?.let { handler.removeCallbacks(it) }; super.onDestroy() }
}
