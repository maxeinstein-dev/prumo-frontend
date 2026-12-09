package dev.maxsueleinstein.prumo.capture

import dev.maxsueleinstein.prumo.R

/**
 * P27 L3: the buttons of the capture notice (specs/redesign-enxuto.md, section 12). Pure, so the JVM unit tests cover
 * it; the receiver, the worker and the notifier only act on what this says.
 *
 * - A notice the server marked complete offers Confirmar, Descartar and Editar; any other only Completar and
 *   Descartar (no Confirmar: the server would refuse it, and a default category would spoil the budgets).
 * - Confirmar and Descartar talk to the server, with the device token and the capture's dedup key only; the server
 *   uses its own suggestion. The send waits [UNDO_SECONDS], so "Desfazer" on the notice can cancel it before anything
 *   leaves the phone: the server has no "unconfirm".
 * - Every button needs the phone unlocked (the content of the notice stays hidden on the lock screen too).
 */
enum class CaptureButton(val labelRes: Int, val sendsToServer: Boolean, val needsUnlock: Boolean) {
    CONFIRM(R.string.capture_button_confirm, sendsToServer = true, needsUnlock = true),
    DISMISS(R.string.capture_button_dismiss, sendsToServer = true, needsUnlock = true),
    EDIT(R.string.capture_button_edit, sendsToServer = false, needsUnlock = true),
    COMPLETE(R.string.capture_button_complete, sendsToServer = false, needsUnlock = true),
}

/** What a send from a button ended in, from the HTTP status (null: no answer at all). */
enum class ActionOutcome {
    /** Done on the server: the notice goes away. */
    DONE,

    /** The server needs the screen (409): the notice comes back with Completar. */
    NEEDS_SCREEN,

    /** The capture is not there any more or the request was refused as malformed: nothing to do. */
    GONE,

    /** The token was revoked or the owner lost the right: the notice comes back, untouched. */
    STOPPED,

    /** No answer, too many requests or a server error: WorkManager tries again later. */
    RETRY,
}

object CaptureActions {
    const val UNDO_SECONDS = 10L
    const val UNDO = "UNDO"

    private val DEDUP_KEY = Regex("^[0-9a-f]{40}$")

    fun buttons(notice: CaptureNotice): List<CaptureButton> =
        if (notice.complete) listOf(CaptureButton.CONFIRM, CaptureButton.DISMISS, CaptureButton.EDIT)
        else listOf(CaptureButton.COMPLETE, CaptureButton.DISMISS)

    /** The PendingIntent request code of a button of one capture: distinct per capture and button, stable across calls. */
    fun requestCode(key: String, action: String): Int = "$key|$action".hashCode()

    /** The line the notice shows while the send waits for the undo window (the amount as %1$s); null for no send. */
    fun pendingTitleRes(button: CaptureButton): Int? = when (button) {
        CaptureButton.CONFIRM -> R.string.capture_pending_confirmed
        CaptureButton.DISMISS -> R.string.capture_pending_dismissed
        else -> null
    }

    fun url(apiUrl: String, button: CaptureButton): String? {
        val base = apiUrl.trimEnd('/')
        return when (button) {
            CaptureButton.CONFIRM -> "$base/captures/device/confirm"
            CaptureButton.DISMISS -> "$base/captures/device/dismiss"
            else -> null
        }
    }

    /** `{"dedupKey":"..."}`; null for a key out of shape, which is never sent (and could not inject other fields). */
    fun body(key: String): String? = if (DEDUP_KEY.matches(key)) "{\"dedupKey\":\"$key\"}" else null

    fun outcome(status: Int?): ActionOutcome = when {
        status == null -> ActionOutcome.RETRY
        status in 200..299 -> ActionOutcome.DONE
        status == 409 -> ActionOutcome.NEEDS_SCREEN
        status == 401 || status == 403 -> ActionOutcome.STOPPED
        status == 429 || status >= 500 -> ActionOutcome.RETRY
        else -> ActionOutcome.GONE
    }

    /** The notice to show again when the server needs the screen: the same capture, without Confirmar. */
    fun backAsIncomplete(notice: CaptureNotice): CaptureNotice = notice.copy(complete = false)
}
