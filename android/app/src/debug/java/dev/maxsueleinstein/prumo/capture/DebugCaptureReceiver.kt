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
/** What the receiver needs of [BroadcastReceiver.PendingResult]; a fake stands in for it in DebugCaptureResultTest. */
internal interface PendingDebugResult {
    fun setResultData(data: String)
    fun finish()
}

/**
 * The order of the calls of the trigger, apart from Android so it can be tested: answer "rejected" when the filter
 * refused the notification; otherwise go async, answer "queued" through the pending result, run [work] and finish the
 * broadcast afterwards.
 */
internal fun handleDebugCapture(
    accepted: Boolean,
    setResult: (String) -> Unit,
    goAsync: () -> PendingDebugResult,
    launch: (suspend () -> Unit) -> Unit,
    work: suspend () -> Unit,
) {
    if (!accepted) {
        setResult("rejected")
        return
    }
    // After goAsync() the result belongs to the pending result: setting it on the receiver throws
    // "Call while result is not pending" and kills the process.
    val pending = goAsync()
    pending.setResultData("queued")
    launch {
        try {
            work()
        } finally {
            pending.finish()
        }
    }
}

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
        val appContext = context.applicationContext
        handleDebugCapture(
            accepted = item != null,
            setResult = { resultData = it },
            goAsync = {
                val pending = goAsync()
                object : PendingDebugResult {
                    override fun setResultData(data: String) { pending.resultData = data }
                    override fun finish() = pending.finish()
                }
            },
            launch = { block -> CoroutineScope(Dispatchers.IO).launch { block() } },
            work = {
                CaptureRepository.enqueue(appContext, item!!)
                UploadScheduler.enqueue(appContext, manual = true)
            },
        )
    }
}
