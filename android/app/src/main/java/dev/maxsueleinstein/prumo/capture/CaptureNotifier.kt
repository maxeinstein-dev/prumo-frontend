package dev.maxsueleinstein.prumo.capture

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import dev.maxsueleinstein.prumo.R
import org.json.JSONObject

/** Reads the notices out of the answer of POST /captures (`data.results[].notice`, see the backend's ingestCaptures). */
object CaptureNoticeJson {
    fun parse(body: String?): List<CaptureNotice> {
        if (body.isNullOrBlank()) return emptyList()
        val results = try {
            JSONObject(body).optJSONObject("data")?.optJSONArray("results")
        } catch (e: Exception) {
            null
        } ?: return emptyList()
        val notices = ArrayList<CaptureNotice>()
        for (i in 0 until results.length()) {
            val result = results.optJSONObject(i) ?: continue
            if (result.optString("status") != "created") continue
            val notice = result.optJSONObject("notice") ?: continue
            val cents = if (notice.has("amountCents")) notice.optLong("amountCents", -1) else null
            CaptureNoticeText.of(
                key = result.optString("dedupKey").ifEmpty { null },
                kind = notice.optString("kind"),
                amountCents = cents,
                merchant = if (notice.isNull("merchant")) null else notice.optString("merchant"),
                complete = notice.optBoolean("complete", false),
            )?.let { notices.add(it) }
        }
        return notices
    }
}

/**
 * Shows "Compra de R$ X capturada: confirmar?" for each new spending. Tapping it opens the app on the capture box
 * ([EXTRA_OPEN] = [OPEN_CAPTURES], read by MainActivity and handed to the page by [CaptureReaderPlugin]). On the lock
 * screen only "Compra capturada" shows: the value and the merchant stay behind the unlock.
 *
 * P27 L3: each notice carries the buttons of [CaptureActions.buttons] (every one asks for the unlock), and the notices
 * stay together in one group under a summary.
 */
object CaptureNotifier {
    const val CHANNEL_ID = "capture-notices"
    const val EXTRA_OPEN = "dev.maxsueleinstein.prumo.OPEN"
    const val OPEN_CAPTURES = "captures"
    private const val GROUP = "dev.maxsueleinstein.prumo.CAPTURES"
    private const val SUMMARY_ID = 0x5052554D
    /** P50 10: one warning of the Caixa, updated in place (never stacked). */
    const val BACKLOG_ID = 0x50524358

    fun canNotify(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun show(context: Context, notices: List<CaptureNotice>) {
        if (notices.isEmpty() || !canNotify(context)) return
        for (notice in notices) if (!showOne(context, notice)) return
        showSummary(context)
    }

    /** One notice with its buttons; false when the permission was taken away in between. */
    fun showOne(context: Context, notice: CaptureNotice): Boolean {
        if (!canNotify(context)) return false
        ensureChannel(context)
        val builder = base(context)
            .setContentTitle(context.getString(CaptureNoticeText.titleRes(notice), amount(context, notice)))
            .setContentText(body(context, notice))
            .setAutoCancel(true)
            .setContentIntent(openCapturesIntent(context, CaptureActions.requestCode(notice.key, "OPEN")))
        for (button in CaptureActions.buttons(notice)) builder.addAction(action(context, notice, button))
        return post(context, notice.key, builder)
    }

    /** "Confirmado" or "Descartado" with Desfazer, while the send waits for the undo window. */
    fun showPending(context: Context, notice: CaptureNotice, button: CaptureButton) {
        if (!canNotify(context)) return
        ensureChannel(context)
        val undo = Intent(context, CaptureActionReceiver::class.java).setAction(CaptureActionReceiver.ACTION_UNDO)
        CaptureNoticeExtras.put(undo, notice)
        val undoIntent = PendingIntent.getBroadcast(
            context, CaptureActions.requestCode(notice.key, CaptureActions.UNDO), undo,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = base(context)
            .setContentTitle(CaptureActions.pendingTitleRes(button)?.let { context.getString(it, amount(context, notice)) } ?: amount(context, notice))
            .setContentText(body(context, notice))
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setTimeoutAfter((CaptureActions.UNDO_SECONDS + 50) * 1000)
            .addAction(NotificationCompat.Action.Builder(0, context.getString(R.string.capture_button_undo), undoIntent).setAuthenticationRequired(true).build())
        post(context, notice.key, builder)
    }

    /**
     * P50 10: the Caixa piled up. [CaptureBacklogRule] decides; the day is stored only when the warning really showed, so
     * a refused permission does not spend the day. Below the limit the warning goes away.
     */
    fun applyBacklog(context: Context, backlog: CaptureBacklog?, nowMillis: Long = System.currentTimeMillis()) {
        val settings = CaptureBacklogSettings(context)
        val today = CaptureBacklogRule.dayOf(nowMillis)
        when (CaptureBacklogRule.decide(backlog, settings.lastWarnedDay, today)) {
            BacklogAction.SHOW -> if (showBacklog(context, backlog!!.pending)) settings.lastWarnedDay = today
            BacklogAction.CANCEL -> NotificationManagerCompat.from(context).cancel(BACKLOG_ID)
            BacklogAction.NONE -> Unit
        }
    }

    private fun showBacklog(context: Context, pending: Int): Boolean {
        if (!canNotify(context)) return false
        ensureChannel(context)
        val publicVersion = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setContentTitle(context.getString(R.string.capture_backlog_locked_title))
            .build()
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setContentTitle(context.resources.getQuantityString(R.plurals.capture_backlog_title, pending, pending))
            .setContentText(context.getString(R.string.capture_backlog_text))
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setContentIntent(openCapturesIntent(context, BACKLOG_ID))
        return try {
            NotificationManagerCompat.from(context).notify(BACKLOG_ID, builder.build())
            true
        } catch (e: SecurityException) {
            false // permission taken away in between
        }
    }

    /** The words come from res/values or res/values-en, by the phone's language; the amount follows it too. */
    private fun english(context: Context): Boolean = context.resources.configuration.locales[0].language == "en"

    private fun amount(context: Context, notice: CaptureNotice): String = CaptureNoticeText.brl(notice.amountCents, english(context))

    private fun body(context: Context, notice: CaptureNotice): String =
        CaptureNoticeText.merchant(notice) ?: context.getString(R.string.capture_body_open)

    fun cancel(context: Context, key: String) {
        NotificationManagerCompat.from(context).cancel(CaptureNoticeText.notificationId(key))
    }

    private fun base(context: Context): NotificationCompat.Builder {
        val publicVersion = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setContentTitle(context.getString(R.string.capture_locked_title))
            .setContentText(context.getString(R.string.capture_locked_text))
            .build()
        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setGroup(GROUP)
    }

    private fun post(context: Context, key: String, builder: NotificationCompat.Builder): Boolean = try {
        NotificationManagerCompat.from(context).notify(CaptureNoticeText.notificationId(key), builder.build())
        true
    } catch (e: SecurityException) {
        false // permission taken away in between
    }

    private fun showSummary(context: Context) {
        val summary = base(context)
            .setContentTitle(context.getString(R.string.capture_summary_title))
            .setContentText(context.getString(R.string.capture_summary_text))
            .setGroupSummary(true)
            .setAutoCancel(true)
            .setContentIntent(openCapturesIntent(context, SUMMARY_ID))
        try {
            NotificationManagerCompat.from(context).notify(SUMMARY_ID, summary.build())
        } catch (e: SecurityException) {
            /* the notices themselves are up; the summary is a convenience */
        }
    }

    private fun action(context: Context, notice: CaptureNotice, button: CaptureButton): NotificationCompat.Action {
        val code = CaptureActions.requestCode(notice.key, button.name)
        val intent = if (button.sendsToServer) {
            val send = Intent(context, CaptureActionReceiver::class.java)
                .setAction(CaptureActionReceiver.ACTION_SEND)
                .putExtra(CaptureNoticeExtras.BUTTON, button.name)
            CaptureNoticeExtras.put(send, notice)
            PendingIntent.getBroadcast(context, code, send, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        } else {
            openCapturesIntent(context, code)
        }
        return NotificationCompat.Action.Builder(0, context.getString(button.labelRes), intent).setAuthenticationRequired(button.needsUnlock).build()
    }

    private fun openCapturesIntent(context: Context, requestCode: Int): PendingIntent? {
        // Explicit, so the request reaches onNewIntent also when the app is in the background (see CaptureOpen).
        val open = Intent(context, CaptureOpen.TARGET)
        open.putExtra(EXTRA_OPEN, OPEN_CAPTURES)
        open.addFlags(CaptureOpen.FLAGS)
        return PendingIntent.getActivity(context, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun ensureChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.capture_channel_name), NotificationManager.IMPORTANCE_DEFAULT)
        channel.description = context.getString(R.string.capture_channel_description)
        manager.createNotificationChannel(channel)
    }
}
