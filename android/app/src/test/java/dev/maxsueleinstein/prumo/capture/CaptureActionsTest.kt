package dev.maxsueleinstein.prumo.capture

import dev.maxsueleinstein.prumo.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** P27 L3: the buttons of the capture notice. Invented values only. */
class CaptureActionsTest {
    private val key = "a".repeat(39) + "1"
    private val otherKey = "b".repeat(40)
    private fun notice(complete: Boolean) = CaptureNoticeText.of(key, "CARD_PURCHASE", 3750, "PADARIA ZETA", complete)!!

    @Test
    fun theNoticeKeepsWhetherOneTapCanConfirmIt() {
        assertTrue(notice(true).complete)
        assertFalse(notice(false).complete)
        // An older server answers no flag: the notice is not confirmable by default
        assertFalse(CaptureNoticeText.of(key, "CARD_PURCHASE", 3750, null)!!.complete)
    }

    @Test
    fun aCompleteNoticeOffersConfirmDismissAndEdit() {
        assertEquals(
            listOf(CaptureButton.CONFIRM, CaptureButton.DISMISS, CaptureButton.EDIT),
            CaptureActions.buttons(notice(true)),
        )
        assertEquals(
            listOf(R.string.capture_button_confirm, R.string.capture_button_dismiss, R.string.capture_button_edit),
            CaptureActions.buttons(notice(true)).map { it.labelRes },
        )
    }

    @Test
    fun anIncompleteNoticeHasNoConfirmOnlyCompleteAndDismiss() {
        assertEquals(listOf(CaptureButton.COMPLETE, CaptureButton.DISMISS), CaptureActions.buttons(notice(false)))
        assertEquals(
            listOf(R.string.capture_button_complete, R.string.capture_button_dismiss),
            CaptureActions.buttons(notice(false)).map { it.labelRes },
        )
    }

    @Test
    fun onlyConfirmAndDismissTalkToTheServerAndBothNeedTheUnlock() {
        assertTrue(CaptureButton.CONFIRM.sendsToServer && CaptureButton.DISMISS.sendsToServer)
        assertFalse(CaptureButton.EDIT.sendsToServer || CaptureButton.COMPLETE.sendsToServer)
        for (button in CaptureButton.values()) assertTrue("$button needs the unlock", button.needsUnlock)
    }

    @Test
    fun everyButtonOfEveryCaptureHasItsOwnRequestCodeStableAcrossCalls() {
        val codes = listOf(key, otherKey).flatMap { k -> CaptureButton.values().map { CaptureActions.requestCode(k, it.name) } } +
            listOf(key, otherKey).map { CaptureActions.requestCode(it, CaptureActions.UNDO) }
        assertEquals(codes.size, codes.toSet().size)
        assertEquals(CaptureActions.requestCode(key, "CONFIRM"), CaptureActions.requestCode(key, "CONFIRM"))
    }

    @Test
    fun theSendWaitsTenSecondsSoUndoCanCancelIt() {
        assertEquals(10L, CaptureActions.UNDO_SECONDS)
        assertEquals(R.string.capture_pending_confirmed, CaptureActions.pendingTitleRes(CaptureButton.CONFIRM))
        assertEquals(R.string.capture_pending_dismissed, CaptureActions.pendingTitleRes(CaptureButton.DISMISS))
        assertNull(CaptureActions.pendingTitleRes(CaptureButton.EDIT))
    }

    @Test
    fun eachActionHasItsRouteAndABodyWithTheKeyOnly() {
        assertEquals("https://api.example.com/captures/device/confirm", CaptureActions.url("https://api.example.com", CaptureButton.CONFIRM))
        assertEquals("https://api.example.com/captures/device/dismiss", CaptureActions.url("https://api.example.com/", CaptureButton.DISMISS))
        assertNull(CaptureActions.url("https://api.example.com", CaptureButton.EDIT))
        assertEquals("{\"dedupKey\":\"$key\"}", CaptureActions.body(key))
    }

    @Test
    fun aKeyOutOfShapeIsNeverSent() {
        assertNull(CaptureActions.body("x\",\"amount\":1"))
        assertNull(CaptureActions.body("A".repeat(40)))
        assertNull(CaptureActions.body(""))
    }

    @Test
    fun theAnswerDecidesWhatTheNoticeDoesNext() {
        assertEquals(ActionOutcome.DONE, CaptureActions.outcome(200))
        assertEquals(ActionOutcome.DONE, CaptureActions.outcome(201))
        assertEquals(ActionOutcome.NEEDS_SCREEN, CaptureActions.outcome(409))
        assertEquals(ActionOutcome.GONE, CaptureActions.outcome(404))
        assertEquals(ActionOutcome.GONE, CaptureActions.outcome(400))
        assertEquals(ActionOutcome.STOPPED, CaptureActions.outcome(401))
        assertEquals(ActionOutcome.STOPPED, CaptureActions.outcome(403))
        assertEquals(ActionOutcome.RETRY, CaptureActions.outcome(429))
        assertEquals(ActionOutcome.RETRY, CaptureActions.outcome(503))
        assertEquals(ActionOutcome.RETRY, CaptureActions.outcome(null))
    }

    @Test
    fun whenTheScreenIsNeededTheNoticeComesBackAsIncomplete() {
        val back = CaptureActions.backAsIncomplete(notice(true))
        assertFalse(back.complete)
        assertEquals(listOf(CaptureButton.COMPLETE, CaptureButton.DISMISS), CaptureActions.buttons(back))
    }
}
