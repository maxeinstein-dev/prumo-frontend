package dev.maxsueleinstein.prumo.capture

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

/**
 * The small icon of the capture notice is the Prumo pendulum (identity of 26/11/2026, `specs/identidade`): a bar, the
 * string and a round weight, one solid white as Android requires for status bar icons. Before P27 L1 it was an inbox
 * tray that had nothing to do with the app.
 */
class StatusIconTest {
    private val android = "http://schemas.android.com/apk/res/android"

    private fun icon(): Element {
        val file = File("src/main/res/drawable/ic_stat_capture.xml")
        assertTrue("status icon not found at ${file.absolutePath}", file.exists())
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return factory.newDocumentBuilder().parse(file).documentElement
    }

    private fun paths(root: Element): List<Element> {
        val nodes = root.getElementsByTagName("path")
        return (0 until nodes.length).map { nodes.item(it) as Element }
    }

    @Test
    fun theIconIsTheThreePartsOfThePendulum() {
        val names = paths(icon()).map { it.getAttributeNS(android, "name") }
        assertEquals(listOf("bar", "string", "weight"), names)
    }

    @Test
    fun everyPartIsSolidWhite() {
        paths(icon()).forEach { path ->
            assertEquals("fill of ${path.getAttributeNS(android, "name")}", "#FFFFFFFF", path.getAttributeNS(android, "fillColor"))
            assertTrue("no stroke on a status icon", path.getAttributeNS(android, "strokeColor").isEmpty())
        }
    }

    @Test
    fun itHasTheStatusBarSizeOnASquareCanvas() {
        val root = icon()
        assertEquals("24dp", root.getAttributeNS(android, "width"))
        assertEquals("24dp", root.getAttributeNS(android, "height"))
        assertEquals(root.getAttributeNS(android, "viewportWidth"), root.getAttributeNS(android, "viewportHeight"))
    }
}
