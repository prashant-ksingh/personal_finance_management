package com.prfc.prfc_app

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// FlutterFragmentActivity: the fingerprint prompt (biometric_storage) needs a FragmentActivity.
class MainActivity : FlutterFragmentActivity() {
    /** What another app shared, until the board takes it. Kept in memory only. */
    private var shared: Map<String, String>? = null
    private var channel: MethodChannel? = null
    private var reader: PhoneReader? = null
    private val health = HealthReader(this)

    override fun onCreate(savedInstanceState: Bundle?) {
        // Opened again from the recent apps list: an old share is not offered a second time.
        val again = savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
        if (!again) keep(intent)
        super.onCreate(savedInstanceState)
        // Release builds: no screenshots, screen recording or previews in the recent-apps list.
        // Debug builds stay open so screens can be checked.
        if (!BuildConfig.DEBUG) {
            window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (keep(intent)) channel?.invokeMethod("waiting", null)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        reader = PhoneReader(this, flutterEngine.dartExecutor.binaryMessenger)
        health.connect(flutterEngine.dartExecutor.binaryMessenger)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.prfc.prfc_app/share").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "take" -> {
                        result.success(shared)
                        shared = null
                    }
                    "open" -> result.success(openLink(call.arguments as? String))
                    "send" -> result.success(sendText(call.arguments as? String))
                    else -> result.notImplemented()
                }
            }
        }
    }

    override fun onDestroy() {
        reader?.close()
        health.close()
        super.onDestroy()
    }

    private fun keep(intent: Intent?): Boolean {
        if (intent?.action != SHARED) return false
        shared = mapOf(
            "text" to intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty(),
            "subject" to intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty(),
        )
        intent.removeExtra(Intent.EXTRA_TEXT)
        intent.removeExtra(Intent.EXTRA_SUBJECT)
        return true
    }

    /** Web links only, in the browser or the site's own app. */
    private fun openLink(url: String?): Boolean {
        val uri = Uri.parse(url ?: return false)
        if (uri.scheme?.lowercase() !in setOf("http", "https")) return false
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri.normalizeScheme()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    /** Android's Share menu with this text. The owner picks the app; PRFC's own Inbox is left out. */
    private fun sendText(text: String?): Boolean {
        if (text.isNullOrBlank()) return false
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        val chooser = Intent.createChooser(send, null)
            .putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(this, ShareActivity::class.java)))
        return try {
            startActivity(chooser)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    companion object {
        const val SHARED = "com.prfc.prfc_app.SHARED"
    }
}
