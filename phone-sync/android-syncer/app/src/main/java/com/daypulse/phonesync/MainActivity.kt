package com.daypulse.phonesync

import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.work.WorkInfo
import androidx.work.WorkManager

class MainActivity : Activity() {

    private lateinit var accessLabel: TextView
    private lateinit var statusLabel: TextView
    private lateinit var grantBtn: Button
    private lateinit var saveBtn: Button
    private lateinit var urlInput: EditText
    private lateinit var tokenInput: EditText
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pollRunnable: Runnable? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0D14"))
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(48), dp(20), dp(32))
        }

        container.addView(TextView(this).apply {
            text = "DayPulse Background Sync"
            textSize = 22f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
        })

        container.addView(TextView(this).apply {
            text = "${Build.MODEL} · Auto-syncs last 3 days of UsageStats every 15 min when online. After setup, you never need to open this app."
            textSize = 13f
            setTextColor(Color.parseColor("#94A3B8"))
            setPadding(0, dp(6), 0, dp(18))
        })

        // Status Card
        val statusCard = cardBox()
        accessLabel = TextView(this).apply {
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
        }
        statusLabel = TextView(this).apply {
            textSize = 12f
            setTextColor(Color.parseColor("#CBD5E1"))
            setPadding(0, dp(6), 0, 0)
        }
        grantBtn = styledButton("Grant Usage Access", "#F43F5E").apply {
            visibility = View.GONE
            setOnClickListener {
                val intent = Intent(
                    Settings.ACTION_USAGE_ACCESS_SETTINGS,
                    Uri.fromParts("package", packageName, null)
                )
                try {
                    startActivity(intent)
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                }
            }
        }
        statusCard.addView(accessLabel)
        statusCard.addView(statusLabel)
        statusCard.addView(grantBtn)
        container.addView(statusCard, cardParams())

        // Config Card
        val configCard = cardBox()
        configCard.addView(TextView(this).apply {
            text = "Google Apps Script Webhook URL"
            textSize = 12f
            setTextColor(Color.parseColor("#94A3B8"))
        })
        urlInput = styledInput("https://script.google.com/macros/s/.../exec", false)
        configCard.addView(urlInput, inputParams())

        configCard.addView(TextView(this).apply {
            text = "Secret Sync Token"
            textSize = 12f
            setTextColor(Color.parseColor("#94A3B8"))
            setPadding(0, dp(12), 0, 0)
        })
        tokenInput = styledInput("Same SYNC_TOKEN as in Code.gs", true)
        configCard.addView(tokenInput, inputParams())

        saveBtn = styledButton("Save & Start 15-Min Background Sync", "#4F46E5").apply {
            setOnClickListener {
                val u = urlInput.text.toString().trim()
                val t = tokenInput.text.toString().trim()
                if (!u.startsWith("https://") || t.isBlank()) {
                    Toast.makeText(this@MainActivity, "Enter a valid https:// URL and token", Toast.LENGTH_SHORT).show()
                    return@setOnClickListener
                }
                SyncPrefs.saveConfig(this@MainActivity, u, t)
                SyncWorker.schedulePeriodic(this@MainActivity)
                SyncWorker.runNow(this@MainActivity)
                setSyncingUi(true)
                Toast.makeText(this@MainActivity, "Syncing now...", Toast.LENGTH_SHORT).show()
                pollSyncCompletion()
            }
        }
        configCard.addView(saveBtn)

        val refreshBtn = styledButton("Refresh Status", "#1E293B").apply {
            setOnClickListener { refreshUi() }
        }
        configCard.addView(refreshBtn)
        container.addView(configCard, cardParams())

        root.addView(container)
        setContentView(root)

        applyLaunchExtras(intent)
        urlInput.setText(SyncPrefs.getWebhookUrl(this))
        tokenInput.setText(SyncPrefs.getSyncToken(this))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        applyLaunchExtras(intent)
        urlInput.setText(SyncPrefs.getWebhookUrl(this))
        tokenInput.setText(SyncPrefs.getSyncToken(this))
        refreshUi()
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
    }

    override fun onDestroy() {
        pollRunnable?.let { mainHandler.removeCallbacks(it) }
        super.onDestroy()
    }

    private fun setSyncingUi(syncing: Boolean) {
        saveBtn.isEnabled = !syncing
        saveBtn.alpha = if (syncing) 0.6f else 1.0f
        saveBtn.text = if (syncing) "Syncing to Google Drive..." else "Save & Start 15-Min Background Sync"
    }

    private fun pollSyncCompletion(attempts: Int = 0) {
        pollRunnable?.let { mainHandler.removeCallbacks(it) }
        val r = Runnable {
            val infos = runCatching {
                WorkManager.getInstance(this).getWorkInfosForUniqueWork(SyncWorker.IMMEDIATE_WORK_NAME).get()
            }.getOrNull()
            val running = infos?.any {
                it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING
            } ?: false

            refreshUi()
            if (running && attempts < 20) {
                pollSyncCompletion(attempts + 1)
            } else {
                setSyncingUi(false)
            }
        }
        pollRunnable = r
        mainHandler.postDelayed(r, 800L)
    }

    /**
     * Allows 1-command ADB setup:
     * adb shell am start -n com.daypulse.phonesync/.MainActivity \
     *   --es webhook_url "https://..." --es token "..." --ez auto_sync true
     */
    private fun applyLaunchExtras(intent: Intent?) {
        val u = intent?.getStringExtra("webhook_url")?.trim()
        val t = intent?.getStringExtra("token")?.trim()
        val autoSync = intent?.getBooleanExtra("auto_sync", false) ?: false
        if (!u.isNullOrBlank() && !t.isNullOrBlank()) {
            SyncPrefs.saveConfig(this, u, t)
            SyncWorker.schedulePeriodic(this)
            if (autoSync) {
                SyncWorker.runNow(this)
            }
        }
    }

    private fun refreshUi() {
        val hasAccess = UsageCollector.hasUsageAccess(this)
        val configured = SyncPrefs.isConfigured(this)

        if (hasAccess) {
            accessLabel.text = "Usage Access: GRANTED"
            accessLabel.setTextColor(Color.parseColor("#34D399"))
            grantBtn.visibility = View.GONE
            if (configured) {
                SyncWorker.schedulePeriodic(this)
            }
        } else {
            accessLabel.text = "Usage Access: NOT GRANTED"
            accessLabel.setTextColor(Color.parseColor("#FB7185"))
            grantBtn.visibility = View.VISIBLE
        }

        val stateLine = if (configured && hasAccess) {
            "Background sync: Active every 15 min (offline catch-up: 3 days)"
        } else if (!configured) {
            "Background sync: Paste Apps Script URL & token below (or run install-via-adb.sh)"
        } else {
            "Background sync: Paused until Usage Access is granted"
        }

        statusLabel.text =
            "$stateLine\nLast sync: ${SyncPrefs.getLastSyncAt(this)}\nResult: ${SyncPrefs.getLastStatus(this)}"
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun cardBox(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = GradientDrawable().apply {
            setColor(Color.parseColor("#131722"))
            cornerRadius = dp(14).toFloat()
            setStroke(dp(1), Color.parseColor("#1E293B"))
        }
    }

    private fun cardParams(): LinearLayout.LayoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply { bottomMargin = dp(14) }

    private fun inputParams(): LinearLayout.LayoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply { topMargin = dp(6) }

    private fun styledInput(hintText: String, password: Boolean): EditText = EditText(this).apply {
        hint = hintText
        setHintTextColor(Color.parseColor("#64748B"))
        setTextColor(Color.WHITE)
        textSize = 13f
        setSingleLine(true)
        if (password) {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        setPadding(dp(12), dp(10), dp(12), dp(10))
        background = GradientDrawable().apply {
            setColor(Color.parseColor("#0B0D14"))
            cornerRadius = dp(10).toFloat()
            setStroke(dp(1), Color.parseColor("#334155"))
        }
    }

    private fun styledButton(label: String, bgHex: String): Button = Button(this).apply {
        text = label
        setTextColor(Color.WHITE)
        textSize = 13f
        isAllCaps = false
        val shape = GradientDrawable().apply {
            setColor(Color.parseColor(bgHex))
            cornerRadius = dp(10).toFloat()
        }
        background = RippleDrawable(
            ColorStateList.valueOf(Color.parseColor("#44FFFFFF")),
            shape,
            shape
        )
        stateListAnimator = null
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(12) }
    }
}
