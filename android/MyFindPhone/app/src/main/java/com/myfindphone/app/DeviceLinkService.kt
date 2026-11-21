package com.myfindphone.app

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Foreground service. While "Make this phone findable" is on it:
 *  - long-polls the server for commands (ring / vibrate / stop) and for Lost Mode + live-tracking state,
 *  - sends a heartbeat (battery, Bluetooth, permissions) once a minute,
 *  - reports its location (every 15 min, every minute in Lost Mode, every ~10 s during live tracking),
 *  - advertises the Bluetooth identity token so the owner's other phone can find it nearby (works with no internet).
 * Android requires the visible notification; without it the system would stop this work in the background.
 */
class DeviceLinkService : Service() {
    @Volatile private var running = false
    private var worker: Thread? = null
    private lateinit var advertiser: BleAdvertiser
    private lateinit var tracker: LocationTracker
    private val uploader = Executors.newSingleThreadExecutor()
    @Volatile private var lastSentAt = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        advertiser = BleAdvertiser(this)
        tracker = LocationTracker(this) { fix -> onTrackingFix(fix) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = Prefs.get(this)
        if (!prefs.hasDevice || !Permissions.canRunFindableService(this)) { stopSelf(); return START_NOT_STICKY }
        startInForeground(fromUi = intent?.getBooleanExtra(EXTRA_FROM_UI, false) ?: false)
        if (!running) {
            running = true
            LinkStatus.serviceRunning = true
            worker = Thread({ loop() }, "mfp-link").also { it.start() }
        }
        return START_STICKY
    }

    private fun startInForeground(fromUi: Boolean) {
        val open = PendingIntent.getActivity(this, 0, Intent(this, HomeActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n: Notification = NotificationCompat.Builder(this, App.CHANNEL_LINK)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentTitle("My Find Phone is active")
            .setContentText("This phone can be found by your account.")
            .setOngoing(true)
            .setContentIntent(open)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        if (Build.VERSION.SDK_INT >= 29) {
            val base = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
            // A "location" service may only be started from the visible app, or if the user allowed background location.
            val withLocation = Permissions.location(this) && (fromUi || Permissions.backgroundLocation(this))
            try {
                startForeground(NOTIFICATION_ID, n, if (withLocation) base or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else base)
            } catch (e: Exception) {
                startForeground(NOTIFICATION_ID, n, base) // Android refused the location type; keep running without it
                LinkStatus.lastLocationNote = "Android did not allow background location for this service start"
            }
        } else startForeground(NOTIFICATION_ID, n)
    }

    override fun onDestroy() {
        running = false
        LinkStatus.serviceRunning = false
        LinkStatus.advertising = false
        LinkStatus.trackingActive = false
        tracker.stop()
        advertiser.stop()
        uploader.shutdown()
        worker?.interrupt()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ main loop
    private fun loop() {
        val prefs = Prefs.get(this)
        var backoff = 3000L
        var lastHeartbeat = 0L
        var lastLocation = 0L
        var lastAdvertTry = 0L
        while (running && !Thread.currentThread().isInterrupted) {
            try {
                val now = System.currentTimeMillis()
                // Bluetooth identity: renew every 4 min (token rotates every 5 min); retry every 30 s if advertising is not running
                // (e.g. Bluetooth was switched on later).
                if (now - lastAdvertTry > (if (advertiser.isAdvertising) 4 * 60_000L else 30_000L)) { lastAdvertTry = now; refreshAdvertising(prefs) }
                if (now - lastHeartbeat > 60_000L) { lastHeartbeat = now; heartbeat() }
                val every = if (prefs.lostActive) 60_000L else 15 * 60_000L
                if (!tracker.isRunning && now - lastLocation > every) { lastLocation = now; reportLocation() }

                val res = Api.device(this, "GET", "/api/device-link/commands/poll?wait=25")
                LinkStatus.lastContactOk = System.currentTimeMillis(); LinkStatus.lastError = null; backoff = 3000L
                applyState(prefs, res)
                val cmds = res.optJSONArray("commands")
                if (cmds != null) for (i in 0 until cmds.length()) handleCommand(prefs, cmds.getJSONObject(i))
            } catch (e: ApiException) {
                if (e.code == "DEVICE_UNAUTHENTICATED") { // device was removed on the website
                    LinkStatus.lastError = "This phone was removed from your account"
                    prefs.forgetDevice(); stopSelf(); return
                }
                LinkStatus.lastError = e.message
                sleepQuietly(backoff); backoff = (backoff * 2).coerceAtMost(60_000L)
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                LinkStatus.lastError = e.message ?: "unexpected error"
                sleepQuietly(backoff); backoff = (backoff * 2).coerceAtMost(60_000L)
            }
        }
    }

    private fun sleepQuietly(ms: Long) { try { Thread.sleep(ms) } catch (_: InterruptedException) { Thread.currentThread().interrupt() } }

    // ------------------------------------------------------------------ server-driven state
    private fun applyState(prefs: Prefs, res: JSONObject) {
        val lm = res.optJSONObject("lostMode")
        prefs.lostActive = lm?.optBoolean("active", false) ?: false
        prefs.lostMessage = lm?.optString("message", "") ?: ""
        prefs.lostPhone = lm?.optString("contactPhone", "") ?: ""
        applyTracking(res.optJSONObject("tracking"))
    }

    private fun applyTracking(t: JSONObject?) {
        val active = t?.optBoolean("active", false) ?: false
        LinkStatus.trackingActive = active
        LinkStatus.trackingUntil = if (active) t?.optString("until") else null
        if (active && !tracker.isRunning) {
            val interval = (t?.optInt("intervalSeconds", 10) ?: 10).coerceIn(5, 60) * 1000L
            if (tracker.start(interval)) LinkStatus.lastLocationNote = null
            else LinkStatus.lastLocationNote = "Live tracking was requested but location is unavailable (permission denied or Location switched off)"
        } else if (!active && tracker.isRunning) tracker.stop()
    }

    // ------------------------------------------------------------------ commands
    private fun handleCommand(prefs: Prefs, c: JSONObject) {
        val id = c.getString("commandId")
        if (prefs.hasHandled(id)) return // server retry: never ring twice for the same command
        val expires = runCatching { Instant.parse(c.getString("expiresAt")).toEpochMilli() }.getOrDefault(0L)
        if (expires < System.currentTimeMillis()) return

        try { Api.device(this, "POST", "/api/device-link/commands/$id/ack") }
        catch (e: ApiException) { if (e.status == 409) { prefs.markHandled(id) }; return } // 409: expired / already handled; network error: retry on redelivery
        prefs.markHandled(id)

        val type = c.getString("type")
        val seconds = c.optJSONObject("params")?.optInt("durationSeconds", 30) ?: 30
        var failure: String? = null
        when (type) {
            "ring" -> failure = Alerts.startRing(this, seconds)
            "stop_ring" -> Alerts.stop(this)
            "vibrate" -> try { Alerts.vibrateOnce(this) } catch (e: Exception) { failure = e.message ?: "vibration failed" }
            else -> failure = "unsupported command"
        }
        LinkStatus.lastCommand = "$type: ${failure ?: "executed"} at ${java.text.DateFormat.getTimeInstance().format(java.util.Date())}"
        val body = JSONObject().put("status", if (failure == null) "executed" else "failed")
        if (failure != null) body.put("reason", failure)
        try { Api.device(this, "POST", "/api/device-link/commands/$id/result", body) } catch (_: ApiException) { /* server will expire it */ }
    }

    // ------------------------------------------------------------------ heartbeat, advertising, location
    private fun refreshAdvertising(prefs: Prefs) {
        val key = prefs.ownKeyBytes()
        if (key != null) advertiser.start(key)
        LinkStatus.advertising = advertiser.isAdvertising
        LinkStatus.advertisingError = advertiser.lastError
    }

    private fun heartbeat() {
        val bm = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = bm?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = bm?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = bm?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val adapter = getSystemService(android.bluetooth.BluetoothManager::class.java)?.adapter
        val body = JSONObject()
            .put("bleSupported", packageManager.hasSystemFeature("android.hardware.bluetooth_le"))
            .put("bleAdvertiseSupported", adapter?.isMultipleAdvertisementSupported == true)
            .put("bleAdvertising", advertiser.isAdvertising)
            .put("locationPermission", Permissions.locationState(this))
            .put("backgroundLocation", Permissions.backgroundLocation(this))
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("osVersion", "Android ${Build.VERSION.RELEASE}")
        if (level >= 0) {
            body.put("batteryLevel", level * 100.0 / scale)
            body.put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
        }
        applyState(Prefs.get(this), Api.device(this, "POST", "/api/device-link/heartbeat", body))
    }

    /** Called on the main thread for every fix during live tracking. */
    private fun onTrackingFix(fix: Location) {
        val now = System.currentTimeMillis()
        if (!LocationPolicy.shouldSend(now - fix.time, if (fix.hasAccuracy()) fix.accuracy else null, now - lastSentAt)) return
        lastSentAt = now
        uploader.execute { try { sendFix(fix) } catch (_: Exception) { /* next fix will retry */ } }
    }

    private fun sendFix(fix: Location) {
        val body = JSONObject()
            .put("lat", fix.latitude).put("lng", fix.longitude)
            .put("recordedAt", Instant.ofEpochMilli(fix.time).toString())
            .put("source", if (fix.provider == LocationManager.GPS_PROVIDER) "gps" else if (fix.provider == LocationManager.NETWORK_PROVIDER) "network" else "unknown")
        if (fix.hasAccuracy()) body.put("accuracyM", fix.accuracy.toDouble())
        try {
            Api.device(this, "POST", "/api/device-link/location", body)
            LinkStatus.lastLocationAt = System.currentTimeMillis(); LinkStatus.lastLocationNote = null
        } catch (e: ApiException) {
            LinkStatus.lastLocationNote = if (e.status == 400) "Server rejected the position (check this phone's date and time)" else e.message
        }
    }

    private fun reportLocation() {
        if (!Permissions.location(this)) { LinkStatus.lastLocationNote = "Location permission not granted"; return }
        val fix = currentFix()
        if (fix == null) { LinkStatus.lastLocationNote = "No location fix available (Location may be switched off)"; return }
        if (!LocationPolicy.shouldSend(System.currentTimeMillis() - fix.time, if (fix.hasAccuracy()) fix.accuracy else null, Long.MAX_VALUE)) { LinkStatus.lastLocationNote = "Position too old or too inaccurate to send"; return }
        sendFix(fix)
    }

    /** A real fix only: waits up to 20 s for a new one, otherwise uses a last-known fix younger than 2 minutes. Never invents data. */
    @Suppress("MissingPermission")
    private fun currentFix(): Location? {
        val lm = getSystemService(LocationManager::class.java)
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }
        if (providers.isEmpty()) return null
        var result: Location? = null
        val latch = CountDownLatch(1)
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) { result = location; latch.countDown() }
            @Deprecated("Deprecated in Java") override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        try {
            providers.forEach { lm.requestLocationUpdates(it, 0L, 0f, listener, Looper.getMainLooper()) }
            latch.await(20, TimeUnit.SECONDS)
        } catch (_: Exception) { /* permission revoked while running */ } finally { runCatching { lm.removeUpdates(listener) } }
        result?.let { return it }
        return providers.mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
            .filter { System.currentTimeMillis() - it.time < LocationPolicy.MAX_AGE_MS }.maxByOrNull { it.time }
    }

    companion object {
        private const val NOTIFICATION_ID = 1001
        private const val EXTRA_FROM_UI = "ui"
        /** fromUi = true when called while the app is on screen (lets Android grant the location service type). */
        fun start(ctx: Context, fromUi: Boolean = false) {
            ContextCompat.startForegroundService(ctx, Intent(ctx, DeviceLinkService::class.java).putExtra(EXTRA_FROM_UI, fromUi))
        }
        fun stop(ctx: Context) { ctx.stopService(Intent(ctx, DeviceLinkService::class.java)) }
    }
}
