package com.myfindphone.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Restarts the findable service after a reboot if the owner had it turned on. Android may still delay or block this. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val p = Prefs.get(context)
        if (p.findable && p.hasDevice && Permissions.canRunFindableService(context)) {
            try { DeviceLinkService.start(context) } catch (_: Exception) { /* Android refused a background start */ }
        }
    }
}
