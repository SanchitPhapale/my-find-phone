package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONArray
import org.json.JSONObject
import android.util.Base64

/**
 * Offline / nearby finder: scans Bluetooth LE for the chosen phone's identity token, smooths the RSSI,
 * and shows an APPROXIMATE proximity. No server is needed while scanning (keys are cached on this phone).
 */
class FindActivity : BaseActivity(), BleScanner.Listener {
    private lateinit var scanner: BleScanner
    private lateinit var beeper: BeepPlayer
    private val estimator = ProximityEstimator()
    private val handler = Handler(Looper.getMainLooper())
    private var profiles = JSONArray()
    private var selected = 0

    private lateinit var proximityView: ProximityView
    private lateinit var stateText: TextView
    private lateinit var rssiText: TextView
    private lateinit var trendText: TextView
    private lateinit var connText: TextView
    private lateinit var timeText: TextView
    private lateinit var status: TextView
    private lateinit var startBtn: android.widget.Button
    private var scanning = false
    private var lastSampleAt = 0L
    private var lastShareAt = 0L

    private val permissionRequest = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { startScan() }

    private val ticker = object : Runnable {
        override fun run() {
            val r = estimator.evaluate(System.currentTimeMillis())
            proximityView.setState(r.state)
            stateText.text = r.state.label
            stateText.setTextColor(if (r.state.ordinal >= Proximity.CLOSE.ordinal) Ui.GREEN else if (r.state == Proximity.NO_SIGNAL) Ui.MUTED else Ui.TEXT)
            rssiText.text = r.smoothedRssi?.let { "$it dBm" } ?: "-"
            trendText.text = when (r.trend) { Trend.CLOSER -> "getting stronger"; Trend.FARTHER -> "getting weaker"; Trend.STEADY -> "steady"; Trend.UNKNOWN -> "-" }
            connText.text = if (!scanning) "not scanning" else if (r.state == Proximity.NO_SIGNAL) "scanning, nothing heard" else "receiving"
            timeText.text = if (lastSampleAt == 0L) "-" else "${(System.currentTimeMillis() - lastSampleAt) / 1000} s ago"
            beeper.setState(r.state)
            shareSighting(r)
            handler.postDelayed(this, 500)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        scanner = BleScanner(this); beeper = BeepPlayer(this)
        loadCachedProfiles()
        build()
        refreshProfilesFromServer()
    }

    private fun loadCachedProfiles() { profiles = try { JSONArray(prefs.finderProfiles ?: "[]") } catch (_: Exception) { JSONArray() } }

    private fun refreshProfilesFromServer() {
        if (!prefs.isSignedIn) return
        Async.run({ Api.user(this, "GET", "/api/finder/profiles").getJSONArray("profiles") }) { r ->
            r.onSuccess { prefs.finderProfiles = it.toString(); profiles = it; build(); handler.removeCallbacks(ticker); handler.post(ticker) }
                .onFailure { status.text = "Using saved keys (${errorText(it)})" }
        }
    }

    private fun build() {
        val wasScanning = scanning
        screen("Find nearby", "Follows the Bluetooth signal of your own phone.")
        if (profiles.length() == 0) {
            add(note("No phones to look for yet. Sign in with internet once so this app can download the Bluetooth keys of your registered phones - after that scanning works without internet. The lost phone must have been registered and set to \"findable\" beforehand.", warn = true), 14)
            status = text("", 13f, Ui.MUTED).also { add(it) }
            add(button("Reload keys") { refreshProfilesFromServer() }, 10)
            return
        }
        add(note("Works without internet: the Bluetooth keys of ${profiles.length()} phone(s) are saved on this device. The phone you look for must be \"findable\" with Bluetooth on.", warn = false), 14)
        val names = (0 until profiles.length()).map { profiles.getJSONObject(it).getString("name") }
        val spinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@FindActivity, android.R.layout.simple_spinner_dropdown_item, names)
            setSelection(selected.coerceIn(0, names.size - 1))
            onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) { if (pos != selected) { selected = pos; estimator.reset(); lastSampleAt = 0; if (scanning) startScan() } }
                override fun onNothingSelected(p: AdapterView<*>?) {}
            }
        }
        add(muted("Phone to find"), 14); add(spinner, 4)
        if (android.os.Build.VERSION.SDK_INT < 31 && !Permissions.locationSwitchOn(this)) add(note("Turn Location ON in the quick settings: Android 11 and older needs it to scan for Bluetooth devices.", warn = true), 10)

        proximityView = ProximityView(this)
        root.addView(proximityView, LinearLayout.LayoutParams(ViewGroupMatch, ViewGroupWrap).apply { topMargin = dp(10); gravity = android.view.Gravity.CENTER_HORIZONTAL })
        stateText = text("NO SIGNAL", 28f, Ui.MUTED, true).apply { gravity = android.view.Gravity.CENTER }; add(stateText, 8)

        val grid = card(); add(grid, 10)
        rssiText = text("-", 14f, Ui.TEXT, true); trendText = text("-", 14f, Ui.TEXT, true); connText = text("-", 14f, Ui.TEXT, true); timeText = text("-", 14f, Ui.TEXT, true)
        fun row(k: String, v: TextView) { val l = LinearLayout(this); l.orientation = LinearLayout.HORIZONTAL; l.addView(text(k, 14f, Ui.MUTED), LinearLayout.LayoutParams(0, ViewGroupWrap, 1f)); l.addView(v, LinearLayout.LayoutParams(0, ViewGroupWrap, 1.2f)); grid.addView(l, lp(6)) }
        row("Signal (RSSI)", rssiText); row("Signal trend", trendText); row("Connection", connText); row("Last update", timeText)

        status = text("", 13f, Ui.MUTED); add(status, 8)
        startBtn = button(if (wasScanning) "Stop scanning" else "Start scanning", primary = true) { if (scanning) stopScan() else requestAndStart() }
        add(startBtn, 10)

        // alert feedback
        val beep = CheckBox(this).apply { text = "Beep"; isChecked = beeper.beepOn; setTextColor(Ui.TEXT); setOnCheckedChangeListener { _, c -> beeper.beepOn = c } }
        val vib = CheckBox(this).apply { text = "Vibrate"; isChecked = beeper.vibrateOn; setTextColor(Ui.TEXT); setOnCheckedChangeListener { _, c -> beeper.vibrateOn = c } }
        val mute = CheckBox(this).apply { text = "Mute"; isChecked = beeper.muted; setTextColor(Ui.TEXT); setOnCheckedChangeListener { _, c -> beeper.muted = c } }
        val opts = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; addView(beep); addView(vib); addView(mute) }
        add(opts, 10)
        add(muted("Beep volume"), 6)
        add(SeekBar(this).apply { max = 100; progress = beeper.volumePercent; setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, fromUser: Boolean) { beeper.volumePercent = p }
            override fun onStartTrackingTouch(s: SeekBar?) {}
            override fun onStopTrackingTouch(s: SeekBar?) {}
        }) }, 2)

        add(button("Ring it over the internet instead") { val id = profiles.getJSONObject(selected).getString("deviceId"); startActivity(Intent(this, DeviceDetailsActivity::class.java).putExtra("id", id)) }, 16)
        add(note("Signal strength is only approximate. It is changed by walls, your body, how the phone is held and interference, and it never gives an exact distance or a direction. Walk slowly and watch whether the readout gets stronger.", warn = true), 14)
        if (wasScanning) { /* keep UI state after a profile reload */ }
    }

    /**
     * Relays what THIS phone really measured to the website radar (every ~3 s, only while scanning, signed in and with a
     * signal). Failure (no internet) is harmless: scanning, beeps and the readout keep working offline.
     */
    private fun shareSighting(r: ProximityResult) {
        val rssi = r.smoothedRssi ?: return
        val now = System.currentTimeMillis()
        if (!scanning || !prefs.isSignedIn || r.state == Proximity.NO_SIGNAL || now - lastShareAt < 3000L || profiles.length() == 0) return
        lastShareAt = now
        val id = profiles.getJSONObject(selected).getString("deviceId")
        val body = JSONObject().put("rssi", rssi).put("state", r.state.name).put("finderName", android.os.Build.MODEL)
        Async.run({ Api.user(this, "POST", "/api/finder/$id/sightings", body) }) { res ->
            res.onSuccess { status.text = "Scanning... (also shown live on your website radar)" }
                .onFailure { e -> if (!handleAuthFailure(e)) status.text = "Scanning... (not shared: ${errorText(e)}; local finding still works)" }
        }
    }

    private fun requestAndStart() {
        if (Permissions.bluetoothScan(this)) startScan() else permissionRequest.launch(Permissions.required())
    }

    private fun startScan() {
        if (profiles.length() == 0 || !Permissions.bluetoothScan(this)) { status.text = "Bluetooth permission is needed to scan."; return }
        if (android.os.Build.VERSION.SDK_INT < 31 && !Permissions.locationSwitchOn(this)) { status.text = "Turn Location ON (quick settings) to scan on this Android version."; return }
        val key = Base64.decode(profiles.getJSONObject(selected).getString("bleKey"), Base64.DEFAULT)
        estimator.reset(); lastSampleAt = 0
        scanning = scanner.start(key, this)
        if (scanning) { status.text = "Scanning..."; startBtn.text = "Stop scanning"; beeper.start() }
    }

    private fun stopScan() {
        scanner.stop(); scanning = false; beeper.stop(); status.text = "Stopped."; startBtn.text = "Start scanning"
    }

    override fun onSample(rssi: Int, atMs: Long) {
        runOnUiThread { if (estimator.addSample(rssi, atMs)) lastSampleAt = atMs }
    }

    override fun onError(message: String) { runOnUiThread { scanning = false; status.text = message; if (::startBtn.isInitialized) startBtn.text = "Start scanning"; beeper.stop() } }

    override fun onResume() { super.onResume(); if (profiles.length() > 0) handler.post(ticker) }
    override fun onPause() { super.onPause(); handler.removeCallbacks(ticker); if (scanning) stopScan() } // no background scanning: keeps it battery-friendly and permission-simple
    override fun onDestroy() { scanner.stop(); beeper.stop(); super.onDestroy() }

    private companion object {
        const val ViewGroupMatch = android.view.ViewGroup.LayoutParams.MATCH_PARENT
        const val ViewGroupWrap = android.view.ViewGroup.LayoutParams.WRAP_CONTENT
    }
}
