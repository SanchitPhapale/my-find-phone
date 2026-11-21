package com.myfindphone.app

import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

/** Tiny helper to run blocking work (network) off the main thread and deliver the result on the main thread. */
object Async {
    private val pool = Executors.newCachedThreadPool()
    private val main = Handler(Looper.getMainLooper())

    fun <T> run(work: () -> T, done: (Result<T>) -> Unit) {
        pool.execute {
            val r = runCatching(work)
            main.post { done(r) }
        }
    }

    fun post(block: () -> Unit) { main.post(block) }
    fun postDelayed(ms: Long, block: () -> Unit) { main.postDelayed(block, ms) }
}
