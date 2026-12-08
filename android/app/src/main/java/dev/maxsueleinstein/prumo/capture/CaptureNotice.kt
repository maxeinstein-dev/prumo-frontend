package dev.maxsueleinstein.prumo.capture

import dev.maxsueleinstein.prumo.R

/**
 * P01 D3: a new spending the server understood (the `notice` of an item in the answer of POST /captures). What counts
 * as a spending, and its value, come from the server's reader; this side only words and shows it.
 */
data class CaptureNotice(
    /** The capture's dedupKey: one notification per capture. */
    val key: String,
    val kind: String,
    val amountCents: Long,
    val merchant: String?,
    /** P27 L3: one tap can confirm it (the server's suggestion is complete); false when the server did not say. */
    val complete: Boolean = false,
)

/** The words of the local notice. Pure, so the JVM unit tests cover it. */
object CaptureNoticeText {
    private const val MERCHANT_MAX = 80

    /** A notice is shown only with a key and a positive value; anything else from the server is dropped. */
    fun of(key: String?, kind: String?, amountCents: Long?, merchant: String?, complete: Boolean = false): CaptureNotice? {
        if (key.isNullOrBlank()) return null
        if (amountCents == null || amountCents <= 0) return null
        val cleanMerchant = merchant?.trim()?.takeIf { it.isNotEmpty() }?.take(MERCHANT_MAX)
        return CaptureNotice(key = key, kind = kind.orEmpty(), amountCents = amountCents, merchant = cleanMerchant, complete = complete)
    }

    /** "R$ 1.234,56", from integer cents (no floating point); "R$ 1,234.56" in English. */
    fun brl(cents: Long, english: Boolean = false): String {
        val reais = cents / 100
        val rest = (cents % 100).toString().padStart(2, '0')
        val grouped = reais.toString().reversed().chunked(3).joinToString(if (english) "," else ".").reversed()
        return if (english) "R$ $grouped.$rest" else "R$ $grouped,$rest"
    }

    /** The title of the notice: a string with the amount as %1$s (res/values, res/values-en). */
    fun titleRes(notice: CaptureNotice): Int = when (notice.kind) {
        "CARD_PURCHASE" -> R.string.capture_title_purchase
        "PIX_OUT", "WALLET_PIX_OUT" -> R.string.capture_title_pix
        else -> R.string.capture_title_other
    }

    /** The body of the notice: the merchant, or null for R.string.capture_body_open. */
    fun merchant(notice: CaptureNotice): String? = notice.merchant

    /** Stable per capture, so the system replaces rather than stacks a notice sent twice. */
    fun notificationId(key: String): Int = key.hashCode()
}
