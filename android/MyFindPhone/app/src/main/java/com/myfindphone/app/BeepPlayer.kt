package com.myfindphone.app

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator

/** Beeps (and optional vibration) that get faster as the finder gets closer. Used by FindActivity. */
class BeepPlayer(private val ctx: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var tone: ToneGenerator? = null
    private var state = Proximity.NO_SIGNAL
    var beepOn = true
    var vibrateOn = true
    var volumePercent = 80
        set(v) { field = v.coerceIn(0, 100); rebuild() }
    var muted = false
    private var running = false

    private val loop = object : Runnable {
        override fun run() {
            if (!running) return
            val interval = state.beepIntervalMs
            if (interval == null || muted) { main.postDelayed(this, 300); return }
            if (beepOn) tone?.startTone(ToneGenerator.TONE_PROP_BEEP, if (interval == 0L) 400 else (interval / 2).toInt().coerceAtMost(90))
            if (vibrateOn) ctx.getSystemService(Vibrator::class.java)?.takeIf { it.hasVibrator() }?.vibrate(VibrationEffect.createOneShot(if (interval == 0L) 400 else 40, VibrationEffect.DEFAULT_AMPLITUDE))
            main.postDelayed(this, if (interval == 0L) 450 else interval)
        }
    }

    private fun rebuild() { tone?.release(); tone = if (running) ToneGenerator(AudioManager.STREAM_MUSIC, volumePercent) else null }

    fun start() { if (running) return; running = true; rebuild(); main.post(loop) }
    fun stop() { running = false; main.removeCallbacks(loop); tone?.release(); tone = null }
    fun setState(p: Proximity) { state = p }
}
