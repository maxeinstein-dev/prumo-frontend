package dev.maxsueleinstein.prumo.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

/** P50 10: the phone warning when the Caixa piled up. Invented values only. */
class CaptureBacklogTest {
    private val over = CaptureBacklog(pending = 12, overLimit = true)
    private val under = CaptureBacklog(pending = 3, overLimit = false)

    @Test
    fun overTheLimitWithNoWarningTodayWarns() {
        assertEquals(BacklogAction.SHOW, CaptureBacklogRule.decide(over, lastWarnedDay = null, today = "2026-12-19"))
        assertEquals(BacklogAction.SHOW, CaptureBacklogRule.decide(over, lastWarnedDay = "2026-12-18", today = "2026-12-19"))
    }

    @Test
    fun alreadyWarnedTodayDoesNotWarnAgain() {
        assertEquals(BacklogAction.NONE, CaptureBacklogRule.decide(over, lastWarnedDay = "2026-12-19", today = "2026-12-19"))
    }

    @Test
    fun belowTheLimitTakesTheWarningAway() {
        assertEquals(BacklogAction.CANCEL, CaptureBacklogRule.decide(under, lastWarnedDay = "2026-12-19", today = "2026-12-19"))
        assertEquals(BacklogAction.CANCEL, CaptureBacklogRule.decide(under, lastWarnedDay = null, today = "2026-12-19"))
    }

    @Test
    fun anOldServerWithoutTheBacklogChangesNothing() {
        assertEquals(BacklogAction.NONE, CaptureBacklogRule.decide(null, lastWarnedDay = null, today = "2026-12-19"))
    }

    @Test
    fun theDayIsTheLocalDayOfThePhone() {
        // 02:30 UTC of the 20th is still the 19th in São Paulo (UTC-3)
        val instant = Instant.parse("2026-12-20T02:30:00Z").toEpochMilli()
        assertEquals("2026-12-19", CaptureBacklogRule.dayOf(instant, ZoneId.of("America/Sao_Paulo")))
        assertEquals("2026-12-20", CaptureBacklogRule.dayOf(instant, ZoneId.of("UTC")))
    }

    @Test
    fun readsTheBacklogOfTheAnswerOfTheIntake() {
        val body = """{"success":true,"data":{"results":[],"backlog":{"pending":11,"oldestWaitingDays":0,"overLimit":true}}}"""
        assertEquals(CaptureBacklog(pending = 11, overLimit = true), CaptureBacklogJson.parse(body))
    }

    @Test
    fun anAnswerWithoutBacklogOrBrokenGivesNothing() {
        assertNull(CaptureBacklogJson.parse("""{"success":true,"data":{"results":[]}}"""))
        assertNull(CaptureBacklogJson.parse("""{"success":true,"data":{"results":[],"backlog":{"pending":3}}}"""))
        assertNull(CaptureBacklogJson.parse("not json"))
        assertNull(CaptureBacklogJson.parse(null))
        assertNull(CaptureBacklogJson.parse(""))
    }

    @Test
    fun aNegativeCountIsReadAsZero() {
        val body = """{"data":{"backlog":{"pending":-4,"overLimit":false}}}"""
        assertEquals(CaptureBacklog(pending = 0, overLimit = false), CaptureBacklogJson.parse(body))
    }
}
