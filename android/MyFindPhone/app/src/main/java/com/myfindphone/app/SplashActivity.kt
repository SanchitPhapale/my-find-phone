package com.myfindphone.app

import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout

class SplashActivity : BaseActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screen("MY FIND PHONE")
        (root as LinearLayout).gravity = Gravity.CENTER_VERTICAL
        add(muted("Smart online + offline personal phone finder"))
        Async.postDelayed(700) {
            val next = when {
                !prefs.isSignedIn -> AuthActivity::class.java
                else -> HomeActivity::class.java
            }
            startActivity(Intent(this, next))
            finish()
        }
    }
}
