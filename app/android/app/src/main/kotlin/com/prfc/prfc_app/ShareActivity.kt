package com.prfc.prfc_app

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * "PRFC" in Android's Share menu. It shows nothing: it hands the text to the one open board and
 * closes. Without it Android would start a second copy of the board inside the sharing app.
 */
class ShareActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val text = intent?.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val subject = intent?.getCharSequenceExtra(Intent.EXTRA_SUBJECT)?.toString().orEmpty()
        if (intent?.action == Intent.ACTION_SEND && (text.isNotBlank() || subject.isNotBlank())) {
            startActivity(
                Intent(this, MainActivity::class.java)
                    .setAction(MainActivity.SHARED)
                    .putExtra(Intent.EXTRA_TEXT, text.take(MAX))
                    .putExtra(Intent.EXTRA_SUBJECT, subject.take(MAX))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
        finish()
    }

    private companion object {
        const val MAX = 8000
    }
}
