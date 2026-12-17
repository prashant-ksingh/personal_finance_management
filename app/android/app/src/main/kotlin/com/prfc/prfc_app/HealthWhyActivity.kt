package com.prfc.prfc_app

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle

/** Health Connect links here from its permission question: why PRFC asks, in plain words. */
class HealthWhyActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AlertDialog.Builder(this)
            .setTitle("Why PRFC asks")
            .setMessage(
                "PRFC reads only the kinds you turn on: steps, sleep or heart rate. It uses them for your own health page and weekly summary.\n\n" +
                    "It never writes to Health Connect. The numbers are sealed on this phone before they are synced, so the server cannot read them. They are not shared with anyone.\n\n" +
                    "Turn each one off in PRFC, Profile, or take the permission back in Health Connect.",
            )
            .setPositiveButton("Close", null)
            .setOnDismissListener { finish() }
            .show()
    }
}
