package com.prfc.prfc_app

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.Settings
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.Executors

/**
 * Screen time, read only when the board asks and only with Android's "Usage access". It hands over
 * when apps were opened and left; the sums are made in Dart (usage.dart). Nothing is written or logged.
 */
class PhoneReader(private val context: Context, messenger: BinaryMessenger) {
    private val work = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val channel = MethodChannel(messenger, "com.prfc.prfc_app/phone")

    init {
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "usageAllowed" -> result.success(usageAllowed())
                "openUsageSettings" -> {
                    openUsageSettings()
                    result.success(null)
                }
                "usage" -> {
                    val (from, until) = (call.arguments as List<*>).map { (it as Number).toLong() }
                    work.execute {
                        val answer = runCatching { usage(from, until) }
                        main.post { answer.fold(result::success) { result.error("usage", "The screen time could not be read.", null) } }
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    fun close() {
        channel.setMethodCallHandler(null)
        work.shutdown()
    }

    private fun usageAllowed(): Boolean {
        val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        } else {
            @Suppress("DEPRECATION")
            ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun openUsageSettings() {
        val list = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            // Some phones open PRFC's own switch; others know only the list of apps.
            context.startActivity(Intent(list).setData(Uri.parse("package:${context.packageName}")))
        } catch (_: ActivityNotFoundException) {
            context.startActivity(list)
        }
    }

    private fun usage(from: Long, until: Long): Map<String, Any> {
        val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val apps = LinkedHashMap<String, Int>()
        val kinds = ArrayList<Int>()
        val of = ArrayList<Int>()
        val at = ArrayList<Long>()
        val events = manager.queryEvents(from, until)
        val e = UsageEvents.Event()
        while (events != null && events.hasNextEvent()) {
            events.getNextEvent(e)
            // The numbers are the order of UseKind in usage.dart.
            val kind = when (e.eventType) {
                1 -> 0 // an app came to the front
                2 -> 1 // and left it
                16, 26 -> 2 // the screen went off, the phone shut down
                18 -> 3 // unlocked
                else -> continue
            }
            kinds.add(kind)
            of.add(if (kind < 2) apps.getOrPut(e.packageName) { apps.size } else -1)
            at.add(e.timeStamp)
        }
        val names = apps.keys.associateWith { name(it) }
        return mapOf("apps" to apps.keys.toList(), "kinds" to kinds, "of" to of, "at" to at, "names" to names, "skip" to homeScreens() + "com.android.systemui")
    }

    private fun name(app: String): String = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString()
    } catch (_: PackageManager.NameNotFoundException) {
        app
    }

    private fun homeScreens(): List<String> =
        context.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
            .map { it.activityInfo.packageName }
            .filter { it != "com.android.settings" }
            .distinct()
}
