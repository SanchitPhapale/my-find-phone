package com.myfindphone.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_LINK, "Findable service", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while this phone can be found and reached by your account."
                }
            )
        }
    }

    companion object {
        const val CHANNEL_LINK = "findable"
    }
}
