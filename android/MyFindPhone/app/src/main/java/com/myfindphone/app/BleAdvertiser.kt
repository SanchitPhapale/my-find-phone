package com.myfindphone.app

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.Context

/** Makes THIS phone recognisable to the owner's finder phone. Advertises a rotating identity token (see BleIdentity). */
class BleAdvertiser(private val ctx: Context) {
    @Volatile var isAdvertising = false
        private set
    @Volatile var lastError: String? = null
        private set
    private var callback: AdvertiseCallback? = null

    @SuppressLint("MissingPermission")
    fun start(key: ByteArray): Boolean {
        stop()
        if (!Permissions.bluetoothAdvertise(ctx)) { lastError = "Bluetooth permission not granted"; return false }
        val adapter = ctx.getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null) { lastError = "This phone has no Bluetooth"; return false }
        if (!adapter.isEnabled) { lastError = "Bluetooth is turned off"; return false }
        val advertiser = adapter.bluetoothLeAdvertiser
        if (advertiser == null) { lastError = "This phone cannot advertise over Bluetooth LE"; return false }

        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
            .setConnectable(false) // no Bluetooth connection/commands in this version
            .setTimeout(0)
            .build()
        val data = AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .setIncludeTxPowerLevel(false)
            .addManufacturerData(BleIdentity.COMPANY_ID, BleIdentity.payload(key, System.currentTimeMillis()))
            .build()
        val cb = object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) { isAdvertising = true; lastError = null }
            override fun onStartFailure(errorCode: Int) {
                isAdvertising = false
                lastError = when (errorCode) {
                    ADVERTISE_FAILED_TOO_MANY_ADVERTISERS -> "Too many Bluetooth advertisers are active"
                    ADVERTISE_FAILED_FEATURE_UNSUPPORTED -> "Bluetooth LE advertising is not supported"
                    ADVERTISE_FAILED_DATA_TOO_LARGE -> "Advertising data too large"
                    else -> "Advertising failed (code $errorCode)"
                }
            }
        }
        callback = cb
        return try { advertiser.startAdvertising(settings, data, cb); true } catch (e: Exception) { lastError = e.message ?: "Advertising failed"; false }
    }

    @SuppressLint("MissingPermission")
    fun stop() {
        val cb = callback ?: return
        try { ctx.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeAdvertiser?.stopAdvertising(cb) } catch (_: Exception) { /* Bluetooth may be off */ }
        callback = null
        isAdvertising = false
    }
}
