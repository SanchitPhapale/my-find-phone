package com.myfindphone.app

import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

object Ui {
    val BG = Color.parseColor("#060A13")
    val PANEL = Color.parseColor("#0E1729")
    val LINE = Color.parseColor("#1F2D48")
    val TEXT = Color.parseColor("#E8EEF9")
    val MUTED = Color.parseColor("#8FA2C0")
    val GREEN = Color.parseColor("#34F5A3")
    val CYAN = Color.parseColor("#22D3EE")
    val AMBER = Color.parseColor("#FBBF24")
    val RED = Color.parseColor("#FF6B7A")

    fun round(color: Int, radiusDp: Float, ctx: Context, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = radiusDp * ctx.resources.displayMetrics.density
        if (stroke != null) setStroke((1 * ctx.resources.displayMetrics.density).toInt(), stroke)
    }
}

fun Context.dp(v: Int) = (v * resources.displayMetrics.density).toInt()

/** Base class: builds screens in code (no XML layouts) with the same dark/green look as the website. */
abstract class BaseActivity : AppCompatActivity() {
    protected lateinit var root: LinearLayout
    protected val prefs: Prefs get() = Prefs.get(this)

    protected fun screen(title: String, subtitle: String? = null) {
        val sv = ScrollView(this).apply { setBackgroundColor(Ui.BG); isFillViewport = true }
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(28), dp(18), dp(36)) }
        sv.addView(root, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(sv)
        add(heading(title))
        subtitle?.let { add(muted(it)) }
    }

    protected fun lp(top: Int = 10, w: Int = ViewGroup.LayoutParams.MATCH_PARENT) =
        LinearLayout.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(top) }

    protected fun add(v: View, top: Int = 10, parent: LinearLayout = root): View { parent.addView(v, lp(top)); return v }

    protected fun text(t: String, sizeSp: Float = 15f, color: Int = Ui.TEXT, bold: Boolean = false) = TextView(this).apply {
        text = t; textSize = sizeSp; setTextColor(color); if (bold) setTypeface(typeface, Typeface.BOLD)
    }
    protected fun heading(t: String) = text(t, 26f, Ui.TEXT, true)
    protected fun muted(t: String) = text(t, 14f, Ui.MUTED)

    protected fun button(label: String, primary: Boolean = false, danger: Boolean = false, onClick: (View) -> Unit) = Button(this).apply {
        text = label; isAllCaps = false; textSize = 16f; minHeight = dp(48)
        setTextColor(if (primary) Color.parseColor("#02130E") else Ui.TEXT)
        background = Ui.round(if (primary) Ui.GREEN else if (danger) Color.parseColor("#3A1019") else Ui.PANEL, 10f, context, if (primary) Ui.GREEN else if (danger) Ui.RED else Ui.LINE)
        setOnClickListener(onClick)
    }

    protected fun input(hint: String, password: Boolean = false, value: String = "", type: Int = InputType.TYPE_CLASS_TEXT) = EditText(this).apply {
        this.hint = hint; setText(value); setTextColor(Ui.TEXT); setHintTextColor(Ui.MUTED); textSize = 16f
        inputType = if (password) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else if (type and InputType.TYPE_MASK_CLASS == 0) type or InputType.TYPE_CLASS_TEXT else type
        background = Ui.round(Color.parseColor("#0A1322"), 10f, context, Ui.LINE)
        setPadding(dp(14), dp(12), dp(14), dp(12)); isSingleLine = true
    }

    protected fun note(t: String, warn: Boolean = false) = text(t, 14f, if (warn) Ui.AMBER else Ui.TEXT).apply {
        background = Ui.round(if (warn) Color.parseColor("#231B08") else Color.parseColor("#0C1B2E"), 10f, context, if (warn) Ui.AMBER else Ui.CYAN)
        setPadding(dp(14), dp(10), dp(14), dp(10))
    }

    protected fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(14), dp(16), dp(14))
        background = Ui.round(Ui.PANEL, 14f, context, Ui.LINE)
    }

    protected fun kv(parent: LinearLayout, k: String, v: String, good: Boolean? = null) {
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        row.addView(text(k, 14f, Ui.MUTED), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        row.addView(text(v, 14f, when (good) { true -> Ui.GREEN; false -> Ui.RED; null -> Ui.TEXT }, true), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.4f))
        parent.addView(row, lp(6))
    }

    protected fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_LONG).show()

    protected fun confirm(title: String, message: String, yes: String, onYes: () -> Unit) {
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setNegativeButton("Cancel", null).setPositiveButton(yes) { _, _ -> onYes() }.show()
    }

    protected fun errorText(e: Throwable) = if (e is ApiException) e.message ?: "Request failed" else (e.message ?: "Something went wrong")

    /** Signed out elsewhere or token revoked: go back to sign-in. */
    protected fun handleAuthFailure(e: Throwable): Boolean {
        if (e is ApiException && e.status == 401) {
            prefs.signOut()
            startActivity(android.content.Intent(this, AuthActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK))
            return true
        }
        return false
    }
}
