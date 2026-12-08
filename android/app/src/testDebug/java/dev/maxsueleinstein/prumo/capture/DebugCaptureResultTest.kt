package dev.maxsueleinstein.prumo.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The debug trigger answers adb with "queued" or "rejected". After goAsync(), Android owns the result: setting it on
 * the receiver throws "Call while result is not pending" and kills the process (seen on the A55 on 08/12/2026). The
 * fake below behaves the same way, so the order of the calls is what is tested.
 */
class DebugCaptureResultTest {
    private class FakeBroadcast {
        var asyncStarted = false
        var receiverResult: String? = null
        var pendingResult: String? = null
        var finished = false
        val work = mutableListOf<suspend () -> Unit>()

        fun setOnReceiver(data: String) {
            if (asyncStarted) throw IllegalStateException("Call while result is not pending")
            receiverResult = data
        }

        fun goAsync(): PendingDebugResult {
            asyncStarted = true
            return object : PendingDebugResult {
                override fun setResultData(data: String) { pendingResult = data }
                override fun finish() { finished = true }
            }
        }
    }

    private fun run(accepted: Boolean, fake: FakeBroadcast, job: suspend () -> Unit = {}) =
        handleDebugCapture(accepted, fake::setOnReceiver, fake::goAsync, { fake.work += it }, job)

    @Test
    fun `an accepted notification answers queued through the pending result, without touching the receiver`() {
        val fake = FakeBroadcast()
        run(accepted = true, fake = fake)
        assertEquals("queued", fake.pendingResult)
        assertEquals(null, fake.receiverResult)
        assertEquals(1, fake.work.size)
    }

    @Test
    fun `the pending result finishes after the work, even when the work fails`() {
        val fake = FakeBroadcast()
        run(accepted = true, fake = fake) { error("upload failed") }
        assertEquals(false, fake.finished)
        val failed = runCatching { kotlinx.coroutines.runBlocking { fake.work.single()() } }.isFailure
        assertTrue("the failure should surface", failed)
        assertTrue("the broadcast must be finished", fake.finished)
    }

    @Test
    fun `a rejected notification answers rejected on the receiver and never goes async`() {
        val fake = FakeBroadcast()
        run(accepted = false, fake = fake)
        assertEquals("rejected", fake.receiverResult)
        assertEquals(false, fake.asyncStarted)
        assertTrue(fake.work.isEmpty())
    }
}
