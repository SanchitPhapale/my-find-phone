package com.myfindphone.app

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context

/**
 * Scans for the owner's phone. Only advertisements that carry a valid token for the chosen device key are reported,
 * so an arbitrary nearby BLE device is never treated as the lost phone.
 */
class BleScanner(private val ctx: Context) {
    interface Listener {
        fun onSample(rssi: Int, atMs: Long)
        fun onError(message: String)
    }

    private var callback: ScanCallback? = null
    val isScanning get() = callback != null

    @SuppressLint("MissingPermission")
    fun start(key: ByteArray, listener: Listener): Boolean {
        stop()
        if (!Permissions.bluetoothScan(ctx)) { listener.onError("Bluetooth permission not granted"); return false }
        val adapter = ctx.getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null || !adapter.isEnabled) { listener.onError("Bluetooth is turned off"); return false }
        val scanner = adapter.bluetoothLeScanner ?: run { listener.onError("Bluetooth LE scanning unavailable"); return false }

        // Hardware pre-filter: only our manufacturer id + 'M', version prefix.
        val filter = ScanFilter.Builder()
            .setManufacturerData(BleIdentity.COMPANY_ID, byteArrayOf('M'.code.toByte(), BleIdentity.VERSION.toByte()), byteArrayOf(0xFF.toByte(), 0xFF.toByte()))
            .build()
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val data = result.scanRecord?.getManufacturerSpecificData(BleIdentity.COMPANY_ID)
                val token = BleIdentity.parsePayload(data) ?: return
                val now = System.currentTimeMillis()
                if (BleIdentity.matches(key, token, now)) listener.onSample(result.rssi, now)
            }
            override fun onScanFailed(errorCode: Int) { callback = null; listener.onError("Bluetooth scan failed (code $errorCode)") }
        }
        callback = cb
        return try { scanner.startScan(listOf(filter), settings, cb); true } catch (e: Exception) { callback = null; listener.onError(e.message ?: "Scan failed"); false }
    }

    @SuppressLint("MissingPermission")
    fun stop() {
        val cb = callback ?: return
        try { ctx.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner?.stopScan(cb) } catch (_: Exception) { /* Bluetooth may be off */ }
        callback = null
    }
}
