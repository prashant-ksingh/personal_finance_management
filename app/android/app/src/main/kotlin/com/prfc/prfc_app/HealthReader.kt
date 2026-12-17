package com.prfc.prfc_app

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResultLauncher
import androidx.fragment.app.FragmentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.time.Instant
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Steps, sleep and heart rate from Health Connect: read only, only the kinds the owner turned on,
 * only when the board asks. It must be made before the activity starts (the permission question).
 */
class HealthReader(private val activity: FragmentActivity) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var channel: MethodChannel? = null
    private var asked: MethodChannel.Result? = null
    private val ask: ActivityResultLauncher<Set<String>> =
        activity.registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
            asked?.success(names(granted))
            asked = null
        }

    fun connect(messenger: BinaryMessenger) {
        channel = MethodChannel(messenger, "com.prfc.prfc_app/health").apply { setMethodCallHandler(::answer) }
    }

    fun close() {
        channel?.setMethodCallHandler(null)
        scope.cancel()
    }

    private fun answer(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "state" -> result.success(
                when (HealthConnectClient.getSdkStatus(activity)) {
                    HealthConnectClient.SDK_AVAILABLE -> "ready"
                    HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "install"
                    else -> "none"
                },
            )
            "install" -> result.success(open(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER"))))
            "settings" -> result.success(open(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)))
            "granted" -> read(result) { names(client().permissionController.getGrantedPermissions()) }
            "ask" -> {
                asked?.success(emptyList<String>())
                asked = result
                ask.launch(kinds(call).mapNotNull { PERMISSIONS[it] }.toSet())
            }
            "read" -> {
                val from = local(call.argument<Number>("from")!!.toLong())
                val until = local(call.argument<Number>("until")!!.toLong())
                read(result) { days(kinds(call), from, until) }
            }
            else -> result.notImplemented()
        }
    }

    private fun client() = HealthConnectClient.getOrCreate(activity)
    private fun kinds(call: MethodCall): List<String> = call.argument<List<String>>("kinds").orEmpty()
    private fun local(ms: Long): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), ZoneId.systemDefault())
    private fun names(granted: Set<String>) = PERMISSIONS.filterValues { it in granted }.keys.toList()

    private fun read(result: MethodChannel.Result, work: suspend () -> Any) {
        scope.launch {
            runCatching { work() }.fold(result::success) { result.error("health", "Health Connect could not be read.", null) }
        }
    }

    private fun open(intent: Intent): Boolean = try {
        activity.startActivity(intent)
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    private suspend fun days(kinds: List<String>, from: LocalDateTime, until: LocalDateTime): Map<String, Any> {
        val out = HashMap<String, Any>()
        val range = TimeRangeFilter.between(from, until)
        if ("steps" in kinds) {
            out["steps"] = client().aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL), range, Period.ofDays(1)))
                .mapNotNull { d -> d.result[StepsRecord.COUNT_TOTAL]?.let { listOf(d.startTime.toLocalDate().toString(), it) } }
        }
        if ("heart" in kinds) {
            val metrics = setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX)
            out["heart"] = client().aggregateGroupByPeriod(AggregateGroupByPeriodRequest(metrics, range, Period.ofDays(1))).mapNotNull { d ->
                val avg = d.result[HeartRateRecord.BPM_AVG] ?: return@mapNotNull null
                listOf(d.startTime.toLocalDate().toString(), avg, d.result[HeartRateRecord.BPM_MIN] ?: avg, d.result[HeartRateRecord.BPM_MAX] ?: avg)
            }
        }
        if ("sleep" in kinds) {
            // The night before the first day counts too: it ends on that day.
            out["sleep"] = client().readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(from.minusDays(1), until))).records
                .map { listOf(it.startTime.toEpochMilli(), it.endTime.toEpochMilli()) }
        }
        return out
    }

    private companion object {
        const val PROVIDER = "com.google.android.apps.healthdata"
        val PERMISSIONS = mapOf(
            "steps" to HealthPermission.getReadPermission(StepsRecord::class),
            "sleep" to HealthPermission.getReadPermission(SleepSessionRecord::class),
            "heart" to HealthPermission.getReadPermission(HeartRateRecord::class),
        )
    }
}
