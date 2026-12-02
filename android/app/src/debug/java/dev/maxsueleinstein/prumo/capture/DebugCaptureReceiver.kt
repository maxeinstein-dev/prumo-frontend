package dev.maxsueleinstein.prumo.capture

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * DEBUG BUILD ONLY (src/debug): feeds a fake bank notification through the same path as [CaptureListenerService]
 * (filter → local queue → upload → the capture notice with its buttons), so the notice can be tested without a real
 * purchase. Guarded by android.permission.DUMP in the debug manifest: adb (the shell) holds it, ordinary apps do not.
 *
 *   adb shell am broadcast -a dev.maxsueleinstein.prumo.DEBUG_CAPTURE -n dev.maxsueleinstein.prumo/.capture.DebugCaptureReceiver \
 *     --es pkg com.nu.production --es title "Compra no crédito aprovada" --es text "Compra de R$ 1,00 APROVADA em TESTE PRUMO para o cartão com final 0000."
 *
 * The capture it creates is real (on the server of the build); dismiss it after the test.
 */
class DebugCaptureReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val item = NotificationFilter.build(
            packageName = intent.getStringExtra("pkg"),
            title = intent.getStringExtra("title"),
            text = intent.getStringExtra("text"),
            bigText = null,
            lines = null,
            postTimeMillis = System.currentTimeMillis(),
        )
        if (item == null) {
            resultData = "rejected"
            return
        }
        val appContext = context.applicationContext
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                CaptureRepository.enqueue(appContext, item)
                UploadScheduler.enqueue(appContext, manual = true)
            } finally {
                pending.finish()
            }
        }
        resultData = "queued"
    }
}
