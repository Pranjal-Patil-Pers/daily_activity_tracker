package com.daypulse.phonesync

import android.content.Context

object SyncPrefs {
    private const val PREFS_NAME = "daypulse_phone_sync_prefs"
    private const val KEY_WEBHOOK_URL = "webhook_url"
    private const val KEY_SYNC_TOKEN = "sync_token"
    private const val KEY_LAST_SYNC_AT = "last_sync_at"
    private const val KEY_LAST_STATUS = "last_status"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getWebhookUrl(context: Context): String =
        prefs(context).getString(KEY_WEBHOOK_URL, "")?.trim().orEmpty()

    fun getSyncToken(context: Context): String =
        prefs(context).getString(KEY_SYNC_TOKEN, "")?.trim().orEmpty()

    fun saveConfig(context: Context, webhookUrl: String, syncToken: String) {
        prefs(context).edit()
            .putString(KEY_WEBHOOK_URL, webhookUrl.trim())
            .putString(KEY_SYNC_TOKEN, syncToken.trim())
            .apply()
    }

    fun isConfigured(context: Context): Boolean =
        getWebhookUrl(context).startsWith("https://") && getSyncToken(context).isNotBlank()

    fun saveResult(context: Context, timestamp: String, status: String) {
        prefs(context).edit()
            .putString(KEY_LAST_SYNC_AT, timestamp)
            .putString(KEY_LAST_STATUS, status)
            .apply()
    }

    fun getLastSyncAt(context: Context): String =
        prefs(context).getString(KEY_LAST_SYNC_AT, "Never").orEmpty()

    fun getLastStatus(context: Context): String =
        prefs(context).getString(KEY_LAST_STATUS, "Waiting for first sync").orEmpty()
}
