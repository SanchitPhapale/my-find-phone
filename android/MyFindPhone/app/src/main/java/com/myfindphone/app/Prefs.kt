package com.myfindphone.app

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.util.UUID

/** Everything sensitive (tokens, device secret, Bluetooth key) is stored encrypted with a key held in the Android Keystore. */
class Prefs private constructor(private val sp: SharedPreferences) {

    var serverUrl: String
        get() = sp.getString("serverUrl", null) ?: BuildConfig.DEFAULT_API_URL
        set(v) = sp.edit().putString("serverUrl", v.trim().trimEnd('/')).apply()
    var accessToken: String?
        get() = sp.getString("accessToken", null)
        set(v) = sp.edit().putString("accessToken", v).apply()
    var refreshToken: String?
        get() = sp.getString("refreshToken", null)
        set(v) = sp.edit().putString("refreshToken", v).apply()
    var userName: String?
        get() = sp.getString("userName", null)
        set(v) = sp.edit().putString("userName", v).apply()

    var deviceId: String?
        get() = sp.getString("deviceId", null)
        set(v) = sp.edit().putString("deviceId", v).apply()
    var deviceSecret: String?
        get() = sp.getString("deviceSecret", null)
        set(v) = sp.edit().putString("deviceSecret", v).apply()
    var deviceName: String?
        get() = sp.getString("deviceName", null)
        set(v) = sp.edit().putString("deviceName", v).apply()
    /** This phone's own Bluetooth identity key (base64). */
    var ownBleKey: String?
        get() = sp.getString("ownBleKey", null)
        set(v) = sp.edit().putString("ownBleKey", v).apply()

    var findable: Boolean
        get() = sp.getBoolean("findable", false)
        set(v) = sp.edit().putBoolean("findable", v).apply()

    /** Cached JSON array of finder profiles (name, deviceId, bleKey) so Bluetooth finding works with no internet. */
    var finderProfiles: String?
        get() = sp.getString("finderProfiles", null)
        set(v) = sp.edit().putString("finderProfiles", v).apply()

    var lostActive: Boolean
        get() = sp.getBoolean("lostActive", false)
        set(v) = sp.edit().putBoolean("lostActive", v).apply()
    var lostMessage: String
        get() = sp.getString("lostMessage", "") ?: ""
        set(v) = sp.edit().putString("lostMessage", v).apply()
    var lostPhone: String
        get() = sp.getString("lostPhone", "") ?: ""
        set(v) = sp.edit().putString("lostPhone", v).apply()

    /** Random id for this app install; lets the server recognise a re-registration of the same phone. */
    val installId: String
        get() = sp.getString("installId", null) ?: UUID.randomUUID().toString().also { sp.edit().putString("installId", it).apply() }

    // Command ids already handled (a server retry must never ring the phone twice).
    fun hasHandled(id: String) = (sp.getString("handled", "") ?: "").split(',').contains(id)
    fun markHandled(id: String) {
        val list = ((sp.getString("handled", "") ?: "").split(',').filter { it.isNotBlank() } + id).takeLast(50)
        sp.edit().putString("handled", list.joinToString(",")).apply()
    }

    val isSignedIn get() = refreshToken != null
    val hasDevice get() = deviceId != null && deviceSecret != null
    fun ownKeyBytes(): ByteArray? = ownBleKey?.let { Base64.decode(it, Base64.DEFAULT) }

    fun signOut() {
        sp.edit().remove("accessToken").remove("refreshToken").remove("userName").remove("finderProfiles").apply()
    }
    fun forgetDevice() {
        sp.edit().remove("deviceId").remove("deviceSecret").remove("deviceName").remove("ownBleKey")
            .putBoolean("findable", false).putBoolean("lostActive", false).apply()
    }

    companion object {
        @Volatile private var instance: Prefs? = null
        fun get(ctx: Context): Prefs = instance ?: synchronized(this) {
            instance ?: Prefs(open(ctx.applicationContext)).also { instance = it }
        }

        private fun open(ctx: Context): SharedPreferences {
            fun create() = EncryptedSharedPreferences.create(
                ctx, "mfp_secure",
                MasterKey.Builder(ctx).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
            return try { create() } catch (e: Exception) {
                // Keystore data can become unreadable (e.g. restored backup). Start clean rather than crash.
                ctx.deleteSharedPreferences("mfp_secure")
                create()
            }
        }
    }
}
