package com.daypulse.phonesync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val ctx = applicationContext
        val nowFmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date())

        if (!SyncPrefs.isConfigured(ctx)) {
            SyncPrefs.saveResult(ctx, nowFmt, "Not configured (missing Apps Script URL or token)")
            return@withContext Result.success()
        }

        if (!UsageCollector.hasUsageAccess(ctx)) {
            SyncPrefs.saveResult(ctx, nowFmt, "Waiting for Usage Access permission")
            return@withContext Result.success()
        }

        val url = SyncPrefs.getWebhookUrl(ctx)
        val token = SyncPrefs.getSyncToken(ctx)

        return@withContext try {
            val collected = UsageCollector.collectLastDays(ctx, token, daysBack = 3)
            val responseText = postToAppsScript(url, collected.json)
            val parsed = runCatching { JSONObject(responseText) }.getOrNull()
            if (parsed?.optBoolean("ok", false) == true) {
                SyncPrefs.saveResult(
                    ctx,
                    nowFmt,
                    "Synced ${collected.totalSessions} sessions across ${collected.totalDays} day(s)"
                )
                Result.success()
            } else {
                val err = parsed?.optString("error").takeIf { !it.isNullOrBlank() }
                    ?: responseText.take(120)
                SyncPrefs.saveResult(ctx, nowFmt, "Sync error: $err")
                Result.retry()
            }
        } catch (e: Exception) {
            SyncPrefs.saveResult(ctx, nowFmt, "Offline / retry queued: ${e.message}")
            Result.retry()
        }
    }

    /**
     * Posts JSON to a Google Apps Script Web App URL.
     * Apps Script executes doPost() at /exec and responds with HTTP 302 to a googleusercontent
     * echo URL that must be read with GET (auto-following redirects on POST causes HTTP 405).
     */
    private fun postToAppsScript(endpoint: String, jsonBody: String): String {
        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            instanceFollowRedirects = false
            connectTimeout = 15_000
            readTimeout = 20_000
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
        }

        conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode

        if (code in 300..399) {
            val location = conn.getHeaderField("Location")
            conn.disconnect()
            if (location.isNullOrBlank()) return """{"ok":true}"""

            val follow = (URL(location).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = 15_000
                readTimeout = 20_000
            }
            return try {
                val stream = if (follow.responseCode in 200..299) follow.inputStream else follow.errorStream
                stream?.bufferedReader()?.use { it.readText() } ?: """{"ok":true}"""
            } finally {
                follow.disconnect()
            }
        }

        return try {
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code in 200..299) text.ifBlank { """{"ok":true}""" }
            else """{"ok":false,"error":"HTTP $code: ${text.take(100)}"}"""
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        private const val PERIODIC_WORK_NAME = "daypulse_phone_periodic_sync"
        private const val IMMEDIATE_WORK_NAME = "daypulse_phone_immediate_sync"

        fun schedulePeriodic(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        }

        fun runNow(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<SyncWorker>()
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                IMMEDIATE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
