package com.myfindphone.app

import android.os.Bundle
import android.os.Handler
import android.os.Looper

class DiagnosticsActivity : BaseActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable { override fun run() { render(); handler.postDelayed(this, 2000) } }

    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); render() }
    override fun onResume() { super.onResume(); handler.post(refresh) }
    override fun onPause() { super.onPause(); handler.removeCallbacks(refresh) }

    private fun render() {
        screen("Diagnostics", "Live status read from this phone (refreshes every 2 s).")
        val c = card(); add(c, 14)
        for (r in Diagnostics.rows(this)) kv(c, r.name, r.value, r.ok)
        add(note("Green = OK, red = needs attention. \"Server: CONNECTED\" means the findable service reached the server in the last 90 seconds."), 14)
    }
}
