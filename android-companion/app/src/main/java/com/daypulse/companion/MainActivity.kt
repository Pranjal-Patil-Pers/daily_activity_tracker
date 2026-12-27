package com.daypulse.companion

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

private const val DEFAULT_PWA_URL = "https://pranjal-patil-pers.github.io/daily_activity_tracker/"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                DayPulseCompanionScreen()
            }
        }
    }
}

@Composable
fun DayPulseCompanionScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var hasAccess by remember { mutableStateOf(UsageTracker.hasUsageAccess(context)) }
    var sessions by remember { mutableStateOf<List<AppUsageSession>>(emptyList()) }
    var queuedTasks by remember { mutableStateOf<List<QuickTaskDraft>>(emptyList()) }
    var taskText by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("learning_tech") }
    var pwaUrl by remember { mutableStateOf(DEFAULT_PWA_URL) }
    var lanDaemonUrl by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf("") }

    val categories = listOf(
        "work_career" to "Work/Career",
        "learning_tech" to "Learning/SQL",
        "personal_health" to "Personal",
        "errands_admin" to "Errands",
        "projects_ideas" to "Projects"
    )

    fun refreshUsage() {
        hasAccess = UsageTracker.hasUsageAccess(context)
        if (hasAccess) {
            sessions = UsageTracker.collectTodaySessions(context)
            statusMsg = "Loaded ${sessions.size} app sessions from ${Build.MODEL}"
        }
    }

    LaunchedEffect(Unit) {
        refreshUsage()
    }

    val totalMinutes = sessions.sumOf { it.durationSec } / 60L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0B0D14))
            .statusBarsPadding()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "DayPulse Companion",
            color = Color.White,
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold
        )
        Text(
            text = "${Build.MODEL} · ${sessions.size} sessions (${totalMinutes}m tracked today)",
            color = Color(0xFF94A3B8),
            fontSize = 13.sp
        )

        if (!hasAccess) {
            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFF2B1B1E)),
                shape = RoundedCornerShape(14.dp)
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Usage Access Required",
                        color = Color(0xFFFDA4AF),
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        "Allow DayPulse Companion to read screen-time app usage on your Pixel so it can sync into your DayPulse timeline.",
                        color = Color(0xFFE2E8F0),
                        fontSize = 12.sp
                    )
                    Button(onClick = { UsageTracker.openUsageAccessSettings(context) }) {
                        Text("Grant Usage Access")
                    }
                }
            }
        }

        // Quick Brain-Dump Task Capture on Pixel
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF131722)),
            shape = RoundedCornerShape(14.dp)
        ) {
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Quick Brain-Dump Task (Voice via Keyboard Mic)",
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold
                )
                OutlinedTextField(
                    value = taskText,
                    onValueChange = { taskText = it },
                    placeholder = { Text("What's on your head?", fontSize = 13.sp) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    categories.take(3).forEach { (id, label) ->
                        FilterChip(
                            selected = selectedCategory == id,
                            onClick = { selectedCategory = id },
                            label = { Text(label, fontSize = 11.sp) }
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    categories.drop(3).forEach { (id, label) ->
                        FilterChip(
                            selected = selectedCategory == id,
                            onClick = { selectedCategory = id },
                            label = { Text(label, fontSize = 11.sp) }
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    Button(
                        enabled = taskText.isNotBlank(),
                        onClick = {
                            queuedTasks = queuedTasks + QuickTaskDraft(
                                id = "pixel-todo-${System.currentTimeMillis()}",
                                title = taskText.trim(),
                                category = selectedCategory
                            )
                            taskText = ""
                            statusMsg = "Queued task (${queuedTasks.size} ready to sync)"
                        }
                    ) {
                        Text("Queue")
                    }
                }
            }
        }

        // Sync Action Buttons
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(
                onClick = { refreshUsage() },
                modifier = Modifier.weight(1f)
            ) {
                Text("Refresh")
            }
            Button(
                onClick = {
                    val payload = UsageTracker.buildPayloadJson(sessions, queuedTasks)
                    val url = UsageTracker.buildPwaSyncUrl(pwaUrl, payload)
                    queuedTasks = emptyList()
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                },
                modifier = Modifier.weight(2f)
            ) {
                Text("Sync to DayPulse PWA")
            }
        }

        // Optional Direct LAN Push to Mac/Windows Daemon
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth()
        ) {
            OutlinedTextField(
                value = lanDaemonUrl,
                onValueChange = { lanDaemonUrl = it },
                placeholder = { Text("Optional LAN daemon: http://192.168.1.x:43210", fontSize = 11.sp) },
                modifier = Modifier.weight(1f),
                singleLine = true
            )
            OutlinedButton(
                enabled = lanDaemonUrl.startsWith("http"),
                onClick = {
                    scope.launch {
                        val payload = UsageTracker.buildPayloadJson(sessions, queuedTasks)
                        val result = pushToLanDaemon(lanDaemonUrl.trimEnd('/') + "/api/heartbeat/android", payload)
                        statusMsg = result
                        if (result.startsWith("Synced")) queuedTasks = emptyList()
                    }
                }
            ) {
                Text("Push LAN")
            }
        }

        if (statusMsg.isNotBlank()) {
            Text(statusMsg, color = Color(0xFF34D399), fontSize = 12.sp)
        }

        // App Usage List
        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            val grouped = sessions
                .groupBy { it.app }
                .mapValues { (_, list) -> list.sumOf { it.durationSec } }
                .entries
                .sortedByDescending { it.value }

            items(grouped) { (appName, totalSec) ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF131722)),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(appName, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        val mins = totalSec / 60
                        Text(
                            if (mins > 0) "${mins}m ${totalSec % 60}s" else "${totalSec}s",
                            color = Color(0xFF818CF8),
                            fontSize = 12.sp
                        )
                    }
                }
            }
        }
    }
}

private suspend fun pushToLanDaemon(endpoint: String, jsonBody: String): String =
    withContext(Dispatchers.IO) {
        try {
            val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 4000
                readTimeout = 4000
                setRequestProperty("Content-Type", "application/json")
            }
            conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            conn.disconnect()
            if (code in 200..299) "Synced directly to LAN daemon!" else "Daemon returned HTTP $code"
        } catch (e: Exception) {
            "LAN push failed: ${e.message}"
        }
    }
