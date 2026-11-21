package com.myfindphone.app

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator

/** Circular finder: rings light up (outside in) as the signal gets stronger; a ping pulses faster when closer. */
class ProximityView @JvmOverloads constructor(ctx: Context, attrs: AttributeSet? = null) : View(ctx, attrs) {
    private var state = Proximity.NO_SIGNAL
    private var phase = 0f
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = context.dp(2).toFloat() }
    private val core = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val ping = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = context.dp(2).toFloat(); color = Ui.CYAN }
    private var animator: ValueAnimator? = null

    init { contentDescription = "Proximity indicator" }

    fun setState(p: Proximity) {
        if (p == state) return
        state = p
        restartAnimator()
        invalidate()
    }

    private fun restartAnimator() {
        animator?.cancel()
        animator = null
        val interval = state.beepIntervalMs
        if (state == Proximity.NO_SIGNAL) return
        val duration = ((if (interval == null) 1600L else if (interval == 0L) 400L else interval) * 1.2).toLong().coerceAtLeast(350L)
        animator = ValueAnimator.ofFloat(0f, 1f).apply {
            this.duration = duration; repeatCount = ValueAnimator.INFINITE; interpolator = LinearInterpolator()
            addUpdateListener { phase = it.animatedValue as Float; invalidate() }
            start()
        }
    }

    override fun onDetachedFromWindow() { animator?.cancel(); super.onDetachedFromWindow() }

    override fun onMeasure(w: Int, h: Int) {
        val size = MeasureSpec.getSize(w).coerceAtMost(context.dp(320))
        setMeasuredDimension(size, size)
    }

    override fun onDraw(c: Canvas) {
        val cx = width / 2f; val cy = height / 2f; val max = width / 2f - ring.strokeWidth
        val radii = floatArrayOf(1f, 0.8f, 0.6f, 0.4f, 0.2f)
        radii.forEachIndexed { i, f ->
            val lit = i < state.litRings
            ring.color = if (lit) Ui.GREEN else Ui.LINE
            ring.alpha = if (lit) 230 else 255
            c.drawCircle(cx, cy, max * f, ring)
        }
        if (state != Proximity.NO_SIGNAL) {
            ping.alpha = ((1f - phase) * 200).toInt()
            c.drawCircle(cx, cy, max * phase.coerceAtLeast(0.05f), ping)
        }
        core.color = if (state == Proximity.FOUND || state == Proximity.VERY_CLOSE) Ui.GREEN else Color4
        c.drawCircle(cx, cy, max * 0.09f, core)
    }

    private companion object { val Color4 = android.graphics.Color.parseColor("#4F8CFF") }
}
