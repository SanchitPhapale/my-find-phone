package com.myfindphone.app

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator

/**
 * Makes the phone loud: alarm sound (even if the ringer is silent - it uses the ALARM stream), vibration and flashlight.
 * Do-Not-Disturb settings or a dead speaker can still prevent sound; the result reported to the server says only
 * what this code could actually start.
 */
object Alerts {
    private val main = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var stopRunnable: Runnable? = null
    private var savedVolume: Int? = null
    private var torchOn = false
    private var torchRunnable: Runnable? = null
    @Volatile var ringing = false
        private set

    /** Returns null on success or a short failure reason. Safe to call from any thread. */
    fun startRing(ctx: Context, seconds: Int): String? {
        var failure: String? = null
        val latch = java.util.concurrent.CountDownLatch(1)
        main.post {
            failure = try { startRingOnMain(ctx.applicationContext, seconds) } catch (e: Exception) { e.message ?: "ring failed" }
            latch.countDown()
        }
        latch.await(5, java.util.concurrent.TimeUnit.SECONDS)
        return failure
    }

    private fun startRingOnMain(ctx: Context, seconds: Int): String? {
        stopOnMain(ctx)
        val am = ctx.getSystemService(AudioManager::class.java)
        savedVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
        am.setStreamVolume(AudioManager.STREAM_ALARM, am.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0)

        val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ?: return "no alarm sound available on this phone"
        val mp = MediaPlayer()
        mp.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        mp.setDataSource(ctx, uri)
        mp.isLooping = true
        mp.prepare()
        mp.start()
        player = mp
        ringing = true

        vibratePattern(ctx, longArrayOf(0, 800, 400), repeat = true)
        startTorch(ctx)

        val stop = Runnable { stopOnMain(ctx) }
        stopRunnable = stop
        main.postDelayed(stop, seconds.coerceIn(1, 120) * 1000L)
        return null
    }

    fun stop(ctx: Context) { main.post { stopOnMain(ctx.applicationContext) } }

    private fun stopOnMain(ctx: Context) {
        stopRunnable?.let { main.removeCallbacks(it) }
        stopRunnable = null
        player?.let { try { it.stop() } catch (_: Exception) { /* not started */ }; it.release() }
        player = null
        savedVolume?.let { ctx.getSystemService(AudioManager::class.java).setStreamVolume(AudioManager.STREAM_ALARM, it, 0) }
        savedVolume = null
        vibrator(ctx)?.cancel()
        stopTorch(ctx)
        ringing = false
    }

    fun vibrateOnce(ctx: Context, ms: Long = 2000) = vibratePattern(ctx, longArrayOf(0, ms), repeat = false)

    private fun vibrator(ctx: Context): Vibrator? = ctx.getSystemService(Vibrator::class.java)?.takeIf { it.hasVibrator() }

    private fun vibratePattern(ctx: Context, pattern: LongArray, repeat: Boolean) {
        vibrator(ctx)?.vibrate(VibrationEffect.createWaveform(pattern, if (repeat) 1 else -1))
    }

    // ----- flashlight (best effort) -----
    private fun torchCamera(ctx: Context): String? {
        val cm = ctx.getSystemService(CameraManager::class.java)
        return cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
    }

    private fun startTorch(ctx: Context) {
        val id = try { torchCamera(ctx) } catch (_: Exception) { null } ?: return
        val cm = ctx.getSystemService(CameraManager::class.java)
        val r = object : Runnable {
            override fun run() {
                torchOn = !torchOn
                try { cm.setTorchMode(id, torchOn) } catch (_: Exception) { return }
                main.postDelayed(this, 500)
            }
        }
        torchRunnable = r
        main.post(r)
    }

    private fun stopTorch(ctx: Context) {
        torchRunnable?.let { main.removeCallbacks(it) }
        torchRunnable = null
        torchOn = false
        try { torchCamera(ctx)?.let { ctx.getSystemService(CameraManager::class.java).setTorchMode(it, false) } } catch (_: Exception) { /* ignore */ }
    }
}
