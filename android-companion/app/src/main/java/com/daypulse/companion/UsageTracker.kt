package com.daypulse.companion

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class AppUsageSession(
    val id: String,
    val app: String,
    val pkg: String,
    val date: String,
    val startTimeIso: String,
    val endTimeIso: String,
    val durationSec: Long
)

data class QuickTaskDraft(
    val id: String,
    val title: String,
    val category: String,
    val list: String = "today",
    val priority: String = "medium"
)

object UsageTracker {
    private val IGNORED_PREFIXES = listOf(
        "com.google.android.apps.nexuslauncher",
        "com.android.systemui",
        "com.android.launcher",
        "com.daypulse.companion"
    )

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun openUsageAccessSettings(context: Context) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun collectTodaySessions(context: Context): List<AppUsageSession> {
        if (!hasUsageAccess(context)) return emptyList()

        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val pm = context.packageManager

        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val startMs = cal.timeInMillis
        val endMs = System.currentTimeMillis()

        val usageEvents = usm.queryEvents(startMs, endMs)
        val event = UsageEvents.Event()

        val activeStarts = mutableMapOf<String, Long>()
        val rawSessions = mutableListOf<AppUsageSession>()

        val isoFmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        val localDateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)

        while (usageEvents.hasNextEvent()) {
            usageEvents.getNextEvent(event)
            val pkg = event.packageName ?: continue
            if (IGNORED_PREFIXES.any { pkg.startsWith(it) }) continue

            when (event.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> {
                    if (!activeStarts.containsKey(pkg)) {
                        activeStarts[pkg] = event.timeStamp
                    }
                }
                UsageEvents.Event.ACTIVITY_PAUSED,
                UsageEvents.Event.ACTIVITY_STOPPED -> {
                    val sMs = activeStarts.remove(pkg) ?: continue
                    val durSec = (event.timeStamp - sMs) / 1000L
                    if (durSec < 10L) continue
                    val label = resolveAppName(pm, pkg)
                    rawSessions.add(
                        AppUsageSession(
                            id = "pixel-${sMs}-${pkg.hashCode()}",
                            app = label,
                            pkg = pkg,
                            date = localDateFmt.format(Date(sMs)),
                            startTimeIso = isoFmt.format(Date(sMs)),
                            endTimeIso = isoFmt.format(Date(event.timeStamp)),
                            durationSec = durSec
                        )
                    )
                }
            }
        }

        // Merge consecutive sessions of the same app separated by <= 60s to keep payload compact
        val merged = mutableListOf<AppUsageSession>()
        for (sess in rawSessions.sortedBy { it.startTimeIso }) {
            val prev = merged.lastOrNull()
            if (prev != null && prev.pkg == sess.pkg && prev.date == sess.date) {
                val prevEnd = isoFmt.parse(prev.endTimeIso)?.time ?: 0L
                val currStart = isoFmt.parse(sess.startTimeIso)?.time ?: 0L
                if (currStart - prevEnd in 0..60_000) {
                    merged[merged.lastIndex] = prev.copy(
                        endTimeIso = sess.endTimeIso,
                        durationSec = prev.durationSec + sess.durationSec
                    )
                    continue
                }
            }
            merged.add(sess)
        }
        return merged
    }

    private fun resolveAppName(pm: PackageManager, pkg: String): String {
        return try {
            val info = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(info).toString().ifBlank { pkg }
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }

    fun buildPayloadJson(
        sessions: List<AppUsageSession>,
        tasks: List<QuickTaskDraft> = emptyList(),
        deviceName: String = Build.MODEL ?: "Pixel 10 Pro"
    ): String {
        val evArr = JSONArray()
        // Keep up to 120 most significant sessions to stay safely inside browser URL hash limits
        sessions.takeLast(120).forEach { s ->
            evArr.put(
                JSONObject().apply {
                    put("id", s.id)
                    put("app", s.app)
                    put("title", s.app)
                    put("pkg", s.pkg)
                    put("date", s.date)
                    put("startTime", s.startTimeIso)
                    put("endTime", s.endTimeIso)
                    put("durationSec", s.durationSec)
                }
            )
        }

        val todoArr = JSONArray()
        tasks.forEach { t ->
            todoArr.put(
                JSONObject().apply {
                    put("id", t.id)
                    put("title", t.title)
                    put("category", t.category)
                    put("list", t.list)
                    put("priority", t.priority)
                    put("completed", false)
                    put("notes", "Captured on $deviceName")
                    put("createdAt", SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                        timeZone = TimeZone.getTimeZone("UTC")
                    }.format(Date()))
                }
            )
        }

        return JSONObject().apply {
            put("device", deviceName)
            put("events", evArr)
            put("todos", todoArr)
        }.toString()
    }

    fun buildPwaSyncUrl(basePwaUrl: String, payloadJson: String): String {
        val cleanBase = basePwaUrl.trimEnd('/') + "/"
        val b64 = Base64.encodeToString(payloadJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        val encoded = java.net.URLEncoder.encode(b64, "UTF-8")
        return "${cleanBase}#android-sync=${encoded}"
    }
}
