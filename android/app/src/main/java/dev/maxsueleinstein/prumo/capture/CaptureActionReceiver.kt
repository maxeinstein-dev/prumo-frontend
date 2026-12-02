package dev.maxsueleinstein.prumo.capture

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The capture a button belongs to travels in the intent and in the work data, so the notice can be shown again. */
internal object CaptureNoticeExtras {
    const val KEY = "dev.maxsueleinstein.prumo.capture.KEY"
    const val KIND = "dev.maxsueleinstein.prumo.capture.KIND"
    const val CENTS = "dev.maxsueleinstein.prumo.capture.CENTS"
    const val MERCHANT = "dev.maxsueleinstein.prumo.capture.MERCHANT"
    const val COMPLETE = "dev.maxsueleinstein.prumo.capture.COMPLETE"
    const val BUTTON = "dev.maxsueleinstein.prumo.capture.BUTTON"

    fun put(intent: Intent, notice: CaptureNotice) {
        intent.putExtra(KEY, notice.key)
        intent.putExtra(KIND, notice.kind)
        intent.putExtra(CENTS, notice.amountCents)
        intent.putExtra(MERCHANT, notice.merchant)
        intent.putExtra(COMPLETE, notice.complete)
    }

    fun read(intent: Intent): CaptureNotice? = CaptureNoticeText.of(
        key = intent.getStringExtra(KEY),
        kind = intent.getStringExtra(KIND),
        amountCents = intent.getLongExtra(CENTS, -1),
        merchant = intent.getStringExtra(MERCHANT),
        complete = intent.getBooleanExtra(COMPLETE, false),
    )
}

/**
 * Confirmar, Descartar and Desfazer of the capture notice (P27 L3). Confirmar and Descartar only schedule the send
 * [CaptureActions.UNDO_SECONDS] ahead and turn the notice into "Confirmado · Desfazer"; Desfazer cancels that send and
 * puts the notice back. Not exported: only this app's own PendingIntents reach it.
 */
class CaptureActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val notice = CaptureNoticeExtras.read(intent) ?: return
        when (intent.action) {
            ACTION_UNDO -> {
                WorkManager.getInstance(context.applicationContext).cancelUniqueWork(workName(notice.key))
                CaptureNotifier.showOne(context, notice)
            }
            ACTION_SEND -> {
                val button = runCatching { CaptureButton.valueOf(intent.getStringExtra(CaptureNoticeExtras.BUTTON).orEmpty()) }.getOrNull() ?: return
                if (!button.sendsToServer) return
                CaptureNotifier.showPending(context, notice, button)
                val request = OneTimeWorkRequestBuilder<CaptureActionWorker>()
                    .setInitialDelay(CaptureActions.UNDO_SECONDS, TimeUnit.SECONDS)
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, BACKOFF_SECONDS, TimeUnit.SECONDS)
                    .setInputData(
                        workDataOf(
                            CaptureNoticeExtras.BUTTON to button.name,
                            CaptureNoticeExtras.KEY to notice.key,
                            CaptureNoticeExtras.KIND to notice.kind,
                            CaptureNoticeExtras.CENTS to notice.amountCents,
                            CaptureNoticeExtras.MERCHANT to notice.merchant,
                            CaptureNoticeExtras.COMPLETE to notice.complete,
                        ),
                    )
                    .build()
                WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(workName(notice.key), ExistingWorkPolicy.REPLACE, request)
            }
        }
    }

    companion object {
        const val ACTION_SEND = "dev.maxsueleinstein.prumo.capture.SEND"
        const val ACTION_UNDO = "dev.maxsueleinstein.prumo.capture.UNDO"
        private const val BACKOFF_SECONDS = 30L

        fun workName(key: String): String = "capture-action-$key"
    }
}

/**
 * Sends a button of the notice once the undo window has passed: POST /captures/device/confirm or /dismiss with the
 * device token and the dedup key only. What happens next is [CaptureActions.outcome]'s.
 */
class CaptureActionWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val data = inputData
        val notice = CaptureNoticeText.of(
            key = data.getString(CaptureNoticeExtras.KEY),
            kind = data.getString(CaptureNoticeExtras.KIND),
            amountCents = data.getLong(CaptureNoticeExtras.CENTS, -1),
            merchant = data.getString(CaptureNoticeExtras.MERCHANT),
            complete = data.getBoolean(CaptureNoticeExtras.COMPLETE, false),
        ) ?: return Result.success()
        val button = runCatching { CaptureButton.valueOf(data.getString(CaptureNoticeExtras.BUTTON).orEmpty()) }.getOrNull()
            ?: return Result.success()

        val config = CaptureConfig(applicationContext)
        val apiUrl = config.apiUrl()
        val token = config.token()
        val url = apiUrl?.let { CaptureActions.url(it, button) }
        val body = CaptureActions.body(notice.key)
        if (url == null || token.isNullOrEmpty() || body == null) {
            CaptureNotifier.showOne(applicationContext, notice)
            return Result.success()
        }

        val status = try {
            withContext(Dispatchers.IO) { HttpCaptureTransport().post(url, token, body.toByteArray(Charsets.UTF_8)).status }
        } catch (e: IOException) {
            null
        }
        return when (CaptureActions.outcome(status)) {
            ActionOutcome.DONE, ActionOutcome.GONE -> {
                CaptureNotifier.cancel(applicationContext, notice.key)
                Result.success()
            }
            ActionOutcome.NEEDS_SCREEN -> {
                CaptureNotifier.showOne(applicationContext, CaptureActions.backAsIncomplete(notice))
                Result.success()
            }
            ActionOutcome.STOPPED -> {
                CaptureNotifier.showOne(applicationContext, notice)
                Result.success()
            }
            ActionOutcome.RETRY -> {
                if (runAttemptCount >= MAX_ATTEMPTS) {
                    // Give the notice back rather than keep "Confirmado" on a send that never went through
                    CaptureNotifier.showOne(applicationContext, notice)
                    Result.success()
                } else {
                    Result.retry()
                }
            }
        }
    }

    private companion object {
        const val MAX_ATTEMPTS = 5
    }
}
