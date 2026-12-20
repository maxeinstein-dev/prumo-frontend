package dev.maxsueleinstein.prumo.capture

import android.content.Context
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/**
 * P50 10: the Caixa "acumulou" (the rule lives on the server, capture-backlog.ts: the oldest pending capture waits more
 * than 2 whole days, or 10 or more wait). The server has no push to the phone: the backlog arrives with the answer of
 * POST /captures (the reader's send) and from the page when the app opens (GET /captures/count, via the plugin).
 */
data class CaptureBacklog(val pending: Int, val overLimit: Boolean)

enum class BacklogAction { SHOW, CANCEL, NONE }

/** Pure, so the JVM unit tests cover it. */
object CaptureBacklogRule {
    /**
     * At most one warning a day: over the limit and no warning today shows it; below the limit takes it away; no backlog
     * (an old server) changes nothing. Taking it away does not reset the day, so a Caixa that crosses the limit twice in
     * one day warns once.
     */
    fun decide(backlog: CaptureBacklog?, lastWarnedDay: String?, today: String): BacklogAction {
        if (backlog == null) return BacklogAction.NONE
        if (!backlog.overLimit) return BacklogAction.CANCEL
        return if (lastWarnedDay == today) BacklogAction.NONE else BacklogAction.SHOW
    }

    /** "yyyy-MM-dd" of the phone's own day. */
    fun dayOf(epochMillis: Long, zone: ZoneId = ZoneId.systemDefault()): String =
        Instant.ofEpochMilli(epochMillis).atZone(zone).toLocalDate().toString()
}

/** Reads `data.backlog` of the answer of POST /captures; null when the server did not send it (old server) or it is broken. */
object CaptureBacklogJson {
    fun parse(body: String?): CaptureBacklog? {
        if (body.isNullOrBlank()) return null
        val backlog = try {
            JSONObject(body).optJSONObject("data")?.optJSONObject("backlog")
        } catch (e: Exception) {
            null
        } ?: return null
        if (!backlog.has("pending") || !backlog.has("overLimit")) return null
        return CaptureBacklog(pending = backlog.optInt("pending", 0).coerceAtLeast(0), overLimit = backlog.optBoolean("overLimit", false))
    }
}

/** The day of the last warning, kept on this phone only. */
class CaptureBacklogSettings(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var lastWarnedDay: String?
        get() = prefs.getString(KEY_DAY, null)
        set(value) {
            prefs.edit().putString(KEY_DAY, value).apply()
        }

    private companion object {
        const val PREFS = "capture_backlog"
        const val KEY_DAY = "last_warned_day"
    }
}
