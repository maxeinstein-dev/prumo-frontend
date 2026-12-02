package dev.maxsueleinstein.prumo.capture

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

/**
 * The debug trigger (DebugCaptureReceiver) takes text from outside the app and turns it into a capture on the user's
 * real account. It must stay a debug-build tool reachable only by adb: guarded by android.permission.DUMP (the shell
 * holds it; ordinary apps cannot), declared only in the debug manifest, and never in the main source set.
 */
class DebugCaptureTriggerTest {
    private val android = "http://schemas.android.com/apk/res/android"
    private val receiverName = ".capture.DebugCaptureReceiver"

    private fun receivers(manifest: File): List<Element> {
        assertTrue("manifest not found at ${manifest.absolutePath}", manifest.exists())
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        val nodes = factory.newDocumentBuilder().parse(manifest).documentElement.getElementsByTagName("receiver")
        return (0 until nodes.length).map { nodes.item(it) as Element }
    }

    @Test
    fun `the debug manifest guards the trigger with DUMP, so only adb can fire it`() {
        val trigger = receivers(File("src/debug/AndroidManifest.xml")).filter { it.getAttributeNS(android, "name") == receiverName }
        assertEquals("one DebugCaptureReceiver in the debug manifest", 1, trigger.size)
        assertEquals("android.permission.DUMP", trigger.single().getAttributeNS(android, "permission"))
    }

    @Test
    fun `the main manifest and the main sources never carry the trigger`() {
        val main = receivers(File("src/main/AndroidManifest.xml")).map { it.getAttributeNS(android, "name") }
        assertFalse("DebugCaptureReceiver in the main manifest", main.any { it.endsWith("DebugCaptureReceiver") })
        val inMain = File("src/main/java").walkTopDown().any { it.name == "DebugCaptureReceiver.kt" }
        assertFalse("DebugCaptureReceiver.kt in src/main", inMain)
        assertTrue("DebugCaptureReceiver.kt lives in src/debug", File("src/debug/java/dev/maxsueleinstein/prumo/capture/DebugCaptureReceiver.kt").exists())
    }
}
