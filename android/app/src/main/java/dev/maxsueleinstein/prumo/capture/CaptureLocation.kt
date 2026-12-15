package dev.maxsueleinstein.prumo.capture

import kotlinx.coroutines.CancellationException

/**
 * P46: where the phone was when a bank notice arrived (the "local da captura", not the address of the shop). Never logged:
 * like the text of a notification, it only travels to the server.
 *
 * @param accuracyMeters radius of 68% confidence, null when the system did not give one.
 * @param locatedAtMillis when the system took the fix (not when the notice arrived).
 * @param address street and neighborhood resolved on the phone ([LocationPolicy.shortAddress]), null when none came.
 */
data class CaptureLocation(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Float?,
    val locatedAtMillis: Long,
    val address: String? = null,
)

/** The pure rules of the location of a capture; the Android reading is in [CaptureLocationReader]. */
object LocationPolicy {
    /** How long the reader waits for a fresh fix before giving up; also the most a send waits for the location. */
    const val FIX_TIMEOUT_MS = 10_000L

    /** The address is a short line ("Rua X, Bairro Y"), never the full postal address. */
    const val ADDRESS_MAX_CHARS = 80

    /**
     * The address of the point: the street and the neighborhood (the city when there is no neighborhood). No house number:
     * the line says where the phone was, not the door. The city alone says nothing, so it gives null (the screen shows
     * "Ver no mapa").
     */
    fun shortAddress(street: String?, neighborhood: String?, city: String?): String? {
        val road = street?.trim()?.takeIf { it.isNotEmpty() }
        val area = neighborhood?.trim()?.takeIf { it.isNotEmpty() }
        if (road == null && area == null) return null
        val town = city?.trim()?.takeIf { it.isNotEmpty() }
        val parts = if (road != null) listOfNotNull(road, area ?: town) else listOfNotNull(area, town)
        return parts.joinToString(", ").take(ADDRESS_MAX_CHARS)
    }

    /**
     * Runs the address lookup and turns any failure of it into "no address": a broken address service never costs the
     * point. A cancellation (the read was stopped) is passed on.
     */
    suspend fun addressOrNull(lookup: suspend () -> String?): String? =
        try {
            lookup()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }

    /** The address is resolved within the same limit as the fix: it gets only what is left of it, so the send never waits more. */
    fun addressBudget(startMillis: Long, nowMillis: Long): Long = (startMillis + FIX_TIMEOUT_MS - nowMillis).coerceAtLeast(0L)

    /** How the fresh fix is asked: [highAccuracy] (GPS) and for at most [durationMillis]. */
    data class FixRequest(val highAccuracy: Boolean, val durationMillis: Long)

    /**
     * The fix is asked at the highest accuracy, within the limit: the default request of Android 12+ is the balanced mode
     * (Wi-Fi and cell, about 100 m, often a cached point), seen on the A55 on 15/12/2026.
     */
    fun fixRequest() = FixRequest(highAccuracy = true, durationMillis = FIX_TIMEOUT_MS)

    /** A last known point older than this says where the phone was before, not where it is. */
    const val LAST_KNOWN_MAX_AGE_MS = 120_000L

    private val PURCHASE_BANK_APPS = setOf(AllowedPackages.NUBANK, AllowedPackages.MERCADO_PAGO)

    /**
     * Who reads where the phone is: the apps of the banks used for purchases (Nubank and Mercado Pago) and the e-mail of
     * Mercado Pago, whose Pix sent comes only by e-mail, a few minutes later (decided on 15/12/2026: the place is where
     * the phone was when the e-mail arrived, almost always the same). The phone reads it for every notice of these; the
     * server keeps it only for outflows (purchases, Pix sent). The other e-mails (Google Pay) and the broker never.
     *
     * @param title the title of the notification: for an e-mail, the sender.
     */
    fun readsLocation(packageName: String?, title: CharSequence? = null): Boolean =
        packageName in PURCHASE_BANK_APPS || (packageName == AllowedPackages.GMAIL && AllowedPackages.isMercadoPagoEmail(title))

    /**
     * Whether to hold a capture for its location: a notice that reads it, with the switch of Ajustes on ([enabled], on by
     * default) and precise location granted "all the time". The notice arrives with the app closed, and without the
     * background permission the system gives nothing: waiting for it would only delay the notice.
     */
    fun shouldRead(packageName: String?, title: CharSequence?, enabled: Boolean, precise: Boolean, background: Boolean): Boolean =
        enabled && readsLocation(packageName, title) && precise && background

    const val STATE_ON = "on"
    const val STATE_OFF = "off"
    const val STATE_NO_PERMISSION = "no-permission"

    /** What Ajustes shows: off when the switch is off; without precise "all the time", no permission; otherwise on. */
    fun locationState(enabled: Boolean, precise: Boolean, background: Boolean): String = when {
        !enabled -> STATE_OFF
        !precise || !background -> STATE_NO_PERMISSION
        else -> STATE_ON
    }

    /** A fresh fix wins; without one, the last known point serves while it is at most two minutes old. */
    fun choose(fresh: CaptureLocation?, last: CaptureLocation?, nowMillis: Long): CaptureLocation? {
        if (fresh != null && isOnTheGlobe(fresh)) return fresh
        if (last != null && isOnTheGlobe(last) && nowMillis - last.locatedAtMillis <= LAST_KNOWN_MAX_AGE_MS) return last
        return null
    }

    /** Until when a row is held back from sending while its location is read. */
    fun holdUntil(nowMillis: Long): Long = nowMillis + FIX_TIMEOUT_MS

    /**
     * Whether a pending row may be sent now. Mirrors the query of [CaptureDao.pending]; change both together. The hold has
     * a deadline, so a reading that never finishes (the process died) only delays the notice, never loses it.
     */
    fun isSendable(locationUntilMillis: Long?, nowMillis: Long): Boolean =
        locationUntilMillis == null || locationUntilMillis <= nowMillis

    private fun isOnTheGlobe(point: CaptureLocation): Boolean =
        point.latitude in -90.0..90.0 && point.longitude in -180.0..180.0
}
