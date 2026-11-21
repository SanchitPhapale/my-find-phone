package com.myfindphone.app

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, val code: String, message: String) : Exception(message)

/** Blocking HTTP client. Always call from a background thread (see Async). */
object Api {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(80, TimeUnit.SECONDS) // free hosting may need ~1 min to wake; long-poll holds up to 25 s
        .build()
    private val JSON = "application/json; charset=utf-8".toMediaType()

    /** Release builds refuse plain http:// (tokens would travel unencrypted). */
    fun checkUrl(url: String): String? {
        val u = url.trim()
        if (!(u.startsWith("https://") || u.startsWith("http://"))) return "Address must start with https:// (or http:// in debug builds)"
        if (u.startsWith("http://") && !BuildConfig.DEBUG) return "Release builds only allow https:// addresses"
        return null
    }

    private fun send(ctx: Context, method: String, path: String, body: JSONObject?, auth: String?, idemKey: String? = null): JSONObject {
        val base = Prefs.get(ctx).serverUrl
        checkUrl(base)?.let { throw ApiException(0, "BAD_SERVER_URL", it) }
        val rb = when {
            body != null -> body.toString().toRequestBody(JSON)
            method == "POST" || method == "PUT" || method == "PATCH" -> "{}".toRequestBody(JSON)
            else -> null
        }
        val req = Request.Builder().url(base + path).method(method, rb).apply { if (auth != null) header("Authorization", auth); if (idemKey != null) header("Idempotency-Key", idemKey) }.build()
        try {
            client.newCall(req).execute().use { res ->
                val text = res.body?.string().orEmpty()
                val json = if (text.isBlank()) JSONObject() else try { JSONObject(text) } catch (e: Exception) { JSONObject() }
                if (!res.isSuccessful) {
                    val err = json.optJSONObject("error")
                    throw ApiException(res.code, err?.optString("code") ?: "HTTP_${res.code}", err?.optString("message") ?: "Request failed (${res.code})")
                }
                return json
            }
        } catch (e: IOException) {
            throw ApiException(0, "NETWORK", "Cannot reach the server. Check internet and the server address.")
        }
    }

    // ----- no authentication (login / register) -----
    fun open(ctx: Context, method: String, path: String, body: JSONObject?) = send(ctx, method, path, body, null)

    // ----- signed-in user -----
    fun user(ctx: Context, method: String, path: String, body: JSONObject? = null, idemKey: String? = null): JSONObject {
        val p = Prefs.get(ctx)
        if (p.accessToken == null) refresh(ctx)
        return try {
            send(ctx, method, path, body, "Bearer ${p.accessToken}", idemKey)
        } catch (e: ApiException) {
            if (e.status == 401 && (e.code == "TOKEN_EXPIRED" || e.code == "INVALID_TOKEN")) {
                refresh(ctx)
                send(ctx, method, path, body, "Bearer ${p.accessToken}", idemKey)
            } else throw e
        }
    }

    @Synchronized
    fun refresh(ctx: Context) {
        val p = Prefs.get(ctx)
        val rt = p.refreshToken ?: throw ApiException(401, "UNAUTHENTICATED", "Please sign in")
        try {
            saveSession(ctx, send(ctx, "POST", "/api/auth/refresh", JSONObject().put("refreshToken", rt), null))
        } catch (e: ApiException) {
            if (e.status == 401) p.signOut()
            throw e
        }
    }

    fun saveSession(ctx: Context, r: JSONObject) {
        val p = Prefs.get(ctx)
        p.accessToken = r.getString("accessToken")
        p.refreshToken = r.getString("refreshToken")
        p.userName = r.getJSONObject("user").optString("name")
    }

    // ----- this phone (device credentials) -----
    fun device(ctx: Context, method: String, path: String, body: JSONObject? = null): JSONObject {
        val p = Prefs.get(ctx)
        val id = p.deviceId; val secret = p.deviceSecret
        if (id == null || secret == null) throw ApiException(0, "NO_DEVICE", "This phone is not registered")
        return send(ctx, method, path, body, "Device $id.$secret")
    }
}
