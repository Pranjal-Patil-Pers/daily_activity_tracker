package com.daypulse.phonesync

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class PhoneSession(
    val id: String,
    val app: String,
    val pkg: String,
    val date: String,
    val startMs: Long,
    val endMs: Long,
    val durationSec: Long
)

data class DayPhoneStats(
    var unlocks: Int = 0,
    var notifications: Int = 0
)

data class CollectedPayload(
    val json: String,
    val totalSessions: Int,
    val totalDays: Int
)

object UsageCollector {
    // Official AOSP UsageEvents.Event integer constants (NOTIFICATION_INTERRUPTION is @SystemApi in public android.jar)
    private const val EVENT_NOTIFICATION_INTERRUPTION = 12
    private const val EVENT_SCREEN_NON_INTERACTIVE = 16
    private const val EVENT_KEYGUARD_HIDDEN = 18

    private val IGNORED_PREFIXES = listOf(
        "com.google.android.apps.nexuslauncher",
        "com.android.systemui",
        "com.android.launcher",
        "com.daypulse.phonesync"
    )

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = appOps.unsafeCheckOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    /**
     * Queries Android's UsageStatsManager (the same system service Digital Wellbeing uses)
     * for the last `daysBack` calendar days (default 3 days) so multi-hour/multi-day offline
     * gaps are recovered automatically on reconnect.
     */
    fun collectLastDays(
        context: Context,
        token: String,
        daysBack: Int = 3
    ): CollectedPayload {
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val pm = context.packageManager

        val cal = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, -(daysBack - 1).coerceAtLeast(0))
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
        val rawSessions = mutableListOf<PhoneSession>()
        val statsByDay = mutableMapOf<String, DayPhoneStats>()

        val localDateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val isoFmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }

        fun recordSession(pkg: String, sMs: Long, eMs: Long) {
            val durSec = (eMs - sMs) / 1000L
            if (durSec < 10L || durSec > 12 * 3600L) return
            val label = resolveAppName(pm, pkg)
            val dateStr = localDateFmt.format(Date(sMs))
            rawSessions.add(
                PhoneSession(
                    id = "phone-$sMs-${pkg.hashCode()}",
                    app = label,
                    pkg = pkg,
                    date = dateStr,
                    startMs = sMs,
                    endMs = eMs,
                    durationSec = durSec
                )
            )
        }

        while (usageEvents.hasNextEvent()) {
            usageEvents.getNextEvent(event)
            val dateStr = localDateFmt.format(Date(event.timeStamp))

            when (event.eventType) {
                EVENT_KEYGUARD_HIDDEN -> {
                    val st = statsByDay.getOrPut(dateStr) { DayPhoneStats() }
                    st.unlocks += 1
                }
                EVENT_NOTIFICATION_INTERRUPTION -> {
                    val st = statsByDay.getOrPut(dateStr) { DayPhoneStats() }
                    st.notifications += 1
                }
                UsageEvents.Event.ACTIVITY_RESUMED -> {
                    val pkg = event.packageName ?: continue
                    if (IGNORED_PREFIXES.any { pkg.startsWith(it) }) continue
                    if (!activeStarts.containsKey(pkg)) {
                        activeStarts[pkg] = event.timeStamp
                    }
                }
                UsageEvents.Event.ACTIVITY_PAUSED,
                UsageEvents.Event.ACTIVITY_STOPPED -> {
                    val pkg = event.packageName ?: continue
                    val sMs = activeStarts.remove(pkg) ?: continue
                    recordSession(pkg, sMs, event.timeStamp)
                }
                EVENT_SCREEN_NON_INTERACTIVE -> {
                    // Screen turned off: close any open foreground sessions cleanly
                    val snapshot = activeStarts.toMap()
                    activeStarts.clear()
                    for ((pkg, sMs) in snapshot) {
                        recordSession(pkg, sMs, event.timeStamp)
                    }
                }
            }
        }

        // Merge consecutive sessions of the same app separated by <= 60s
        val merged = mutableListOf<PhoneSession>()
        for (sess in rawSessions.sortedBy { it.startMs }) {
            val prev = merged.lastOrNull()
            if (prev != null && prev.pkg == sess.pkg && prev.date == sess.date) {
                val gapMs = sess.startMs - prev.endMs
                if (gapMs in 0..60_000) {
                    merged[merged.lastIndex] = prev.copy(
                        endMs = sess.endMs,
                        durationSec = prev.durationSec + sess.durationSec
                    )
                    continue
                }
            }
            merged.add(sess)
        }

        val deviceName = Build.MODEL?.takeIf { it.isNotBlank() } ?: "Pixel"
        val daysObj = JSONObject()
        val allDates = (merged.map { it.date } + statsByDay.keys).toSet().sorted()

        for (d in allDates) {
            val daySessions = merged.filter { it.date == d }
            val evArr = JSONArray()
            for (s in daySessions) {
                evArr.put(
                    JSONObject().apply {
                        put("id", s.id)
                        put("source", "phone")
                        put("device", deviceName)
                        put("app", s.app)
                        put("title", "${s.app} ($deviceName)")
                        put("pkg", s.pkg)
                        put("url", "")
                        put("domain", "")
                        put("category", "auto")
                        put("startTime", isoFmt.format(Date(s.startMs)))
                        put("endTime", isoFmt.format(Date(s.endMs)))
                        put("durationSec", s.durationSec)
                    }
                )
            }
            val st = statsByDay[d] ?: DayPhoneStats()
            daysObj.put(
                d,
                JSONObject().apply {
                    put(
                        "phoneStats",
                        JSONObject().apply {
                            put("unlocks", st.unlocks)
                            put("notifications", st.notifications)
                            put("device", deviceName)
                        }
                    )
                    put("activityEvents", evArr)
                }
            )
        }

        val root = JSONObject().apply {
            put("token", token)
            put("device", deviceName)
            put("updatedAt", isoFmt.format(Date(endMs)))
            put("days", daysObj)
        }

        return CollectedPayload(
            json = root.toString(),
            totalSessions = merged.size,
            totalDays = allDates.size
        )
    }

    private fun resolveAppName(pm: PackageManager, pkg: String): String {
        return try {
            val info = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(info).toString().ifBlank { pkg }
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }
}
