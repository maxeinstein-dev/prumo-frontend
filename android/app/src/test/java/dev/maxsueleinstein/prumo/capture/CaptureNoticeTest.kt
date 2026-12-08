package dev.maxsueleinstein.prumo.capture

import dev.maxsueleinstein.prumo.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** P01 D3: the local notice for a spending the server understood. Invented values only. */
class CaptureNoticeTest {
    @Test
    fun formatsCentsAsBrazilianReais() {
        assertEquals("R$ 0,05", CaptureNoticeText.brl(5))
        assertEquals("R$ 37,50", CaptureNoticeText.brl(3750))
        assertEquals("R$ 1.234,56", CaptureNoticeText.brl(123456))
        assertEquals("R$ 1.000.000,00", CaptureNoticeText.brl(100000000))
    }

    @Test
    fun formatsCentsInEnglishWithEnglishSeparators() {
        assertEquals("R$ 0.05", CaptureNoticeText.brl(5, english = true))
        assertEquals("R$ 1,234.56", CaptureNoticeText.brl(123456, english = true))
        assertEquals("R$ 1,000,000.00", CaptureNoticeText.brl(100000000, english = true))
    }

    @Test
    fun aCardPurchaseAsksToConfirm() {
        val notice = CaptureNoticeText.of("k1", "CARD_PURCHASE", 3750, "PADARIA ZETA")!!
        // The words live in res/values (pt) and res/values-en (en); the code only picks the string
        assertEquals(R.string.capture_title_purchase, CaptureNoticeText.titleRes(notice))
        assertEquals("PADARIA ZETA", CaptureNoticeText.merchant(notice))
    }

    @Test
    fun aPixOrAnotherSpendingIsNotCalledAPurchase() {
        assertEquals(R.string.capture_title_pix, CaptureNoticeText.titleRes(CaptureNoticeText.of("k", "PIX_OUT", 1200, null)!!))
        assertEquals(R.string.capture_title_pix, CaptureNoticeText.titleRes(CaptureNoticeText.of("k", "WALLET_PIX_OUT", 1200, null)!!))
        assertEquals(R.string.capture_title_other, CaptureNoticeText.titleRes(CaptureNoticeText.of("k", "DEBIT_PURCHASE_X", 1200, null)!!))
    }

    @Test
    fun withoutAMerchantTheBodySaysWhereTheTapGoes() {
        // No merchant: the notifier shows R.string.capture_body_open
        assertNull(CaptureNoticeText.merchant(CaptureNoticeText.of("k", "CARD_PURCHASE", 100, "  ")!!))
    }

    @Test
    fun nothingIsShownWithoutAKeyOrAPositiveValue() {
        assertNull(CaptureNoticeText.of(null, "CARD_PURCHASE", 100, null))
        assertNull(CaptureNoticeText.of("", "CARD_PURCHASE", 100, null))
        assertNull(CaptureNoticeText.of("k", "CARD_PURCHASE", null, null))
        assertNull(CaptureNoticeText.of("k", "CARD_PURCHASE", 0, null))
        assertNull(CaptureNoticeText.of("k", "CARD_PURCHASE", -100, null))
    }

    @Test
    fun theMerchantIsCutSoALongTextNeverFillsTheShade() {
        val long = "LOJA ".repeat(40)
        assertEquals(80, CaptureNoticeText.merchant(CaptureNoticeText.of("k", "CARD_PURCHASE", 100, long)!!)!!.length)
    }

    @Test
    fun eachCaptureHasItsOwnNotificationAndTheSameCaptureTheSame() {
        val a = CaptureNoticeText.notificationId("a".repeat(40))
        assertEquals(a, CaptureNoticeText.notificationId("a".repeat(40)))
        assertNotEquals(a, CaptureNoticeText.notificationId("b".repeat(40)))
    }
}
