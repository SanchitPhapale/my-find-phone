package com.myfindphone.app

/** Live status of the connection between this phone and the server (read by the Diagnostics screen). */
object LinkStatus {
    @Volatile var serviceRunning = false
    @Volatile var lastContactOk: Long = 0 // last successful server response
    @Volatile var lastError: String? = null
    @Volatile var advertising = false
    @Volatile var advertisingError: String? = null
    @Volatile var lastLocationAt: Long = 0
    @Volatile var lastLocationNote: String? = null
    @Volatile var lastCommand: String? = null
    @Volatile var trackingActive = false
    @Volatile var trackingUntil: String? = null

    val serverConnected get() = serviceRunning && lastError == null && System.currentTimeMillis() - lastContactOk < 90_000
}
