package dev.maxsueleinstein.prumo.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import kotlinx.coroutines.runBlocking
import org.junit.Assert.fail
import org.junit.Test

/** P46 ticket 01: where the phone was when a bank notice arrived. Points are fictitious (the middle of the Atlantic). */
class CaptureLocationTest {
    private val now = 1_700_000_000_000L // 2023-11-14T22:13:20Z
    private val point = CaptureLocation(latitude = -10.123456, longitude = -30.654321, accuracyMeters = 23.75f, locatedAtMillis = now - 1_000)

    @Test
    fun onlyTheAppsOfTheBanksUsedForPurchasesReadWhereThePhoneIs() {
        assertTrue(LocationPolicy.readsLocation("com.nu.production"))
        assertTrue(LocationPolicy.readsLocation("com.mercadopago.wallet"))
        // The e-mail of Mercado Pago too (its Pix sent comes only by e-mail, a few minutes later); the sender is the title.
        assertTrue(LocationPolicy.readsLocation("com.google.android.gm", "Mercado Pago"))
        assertTrue(LocationPolicy.readsLocation("com.google.android.gm", "  mercado   PAGO "))
        // The other e-mails and the broker never.
        assertFalse(LocationPolicy.readsLocation("com.google.android.gm", "Google Pay"))
        assertFalse(LocationPolicy.readsLocation("com.google.android.gm", null))
        assertFalse(LocationPolicy.readsLocation("com.google.android.gm"))
        assertFalse(LocationPolicy.readsLocation("com.mercadopago.wallet.fake"))
        assertFalse(LocationPolicy.readsLocation("br.com.xp.carteira"))
        assertFalse(LocationPolicy.readsLocation(null))
        assertFalse(LocationPolicy.readsLocation("com.nu.production.fake"))
    }

    @Test
    fun aFreshFixWins() {
        val last = point.copy(latitude = -11.0, locatedAtMillis = now - 30_000)
        assertEquals(point, LocationPolicy.choose(fresh = point, last = last, nowMillis = now))
    }

    @Test
    fun withoutAFreshFixTheLastKnownPointServesWhileItIsAtMostTwoMinutesOld() {
        val recent = point.copy(locatedAtMillis = now - 120_000)
        assertEquals(recent, LocationPolicy.choose(fresh = null, last = recent, nowMillis = now))
        val old = point.copy(locatedAtMillis = now - 120_001)
        assertNull(LocationPolicy.choose(fresh = null, last = old, nowMillis = now))
        assertNull(LocationPolicy.choose(fresh = null, last = null, nowMillis = now))
    }

    @Test
    fun aPointOffTheGlobeIsNeverUsed() {
        assertNull(LocationPolicy.choose(fresh = point.copy(latitude = 91.0), last = null, nowMillis = now))
        assertNull(LocationPolicy.choose(fresh = null, last = point.copy(longitude = -181.0), nowMillis = now))
        assertNull(LocationPolicy.choose(fresh = point.copy(latitude = Double.NaN), last = null, nowMillis = now))
    }

    @Test
    fun theBodyCarriesTheLocationWhenThereIsOne() {
        val item = CaptureItem("com.nu.production", "Compra", "Compra aprovada", now, location = point)
        val expected =
            """{"items":[{"package":"com.nu.production","title":"Compra","text":"Compra aprovada","postedAt":"2023-11-14T22:13:20Z",""" +
                """"location":{"latitude":-10.123456,"longitude":-30.654321,"accuracyMeters":23.75,"locatedAt":"2023-11-14T22:13:19Z"}}]}"""
        assertEquals(expected, CaptureBatch.toJson(listOf(item)))
    }

    @Test
    fun theBodyCarriesTheAddressWhenThePhoneResolvedOne() {
        val item = CaptureItem("com.nu.production", null, "x", now, location = point.copy(address = "Rua Ficticia, Bairro Inventado"))
        val body = CaptureBatch.toJson(listOf(item))
        assertTrue(body, body.contains(""","locatedAt":"2023-11-14T22:13:19Z","address":"Rua Ficticia, Bairro Inventado"}"""))
        assertFalse(CaptureBatch.toJson(listOf(item.copy(location = point))).contains("address"))
    }

    @Test
    fun theShortAddressIsTheStreetAndTheNeighborhood() {
        assertEquals("Rua Ficticia, Bairro Inventado", LocationPolicy.shortAddress("Rua Ficticia", "Bairro Inventado", "Cidade Teste"))
        // Without the neighborhood the city says where the street is; without the street the neighborhood alone still helps
        assertEquals("Rua Ficticia, Cidade Teste", LocationPolicy.shortAddress("Rua Ficticia", null, "Cidade Teste"))
        assertEquals("Bairro Inventado, Cidade Teste", LocationPolicy.shortAddress(null, "Bairro Inventado", "Cidade Teste"))
        assertEquals("Rua Ficticia", LocationPolicy.shortAddress(" Rua Ficticia ", " ", null))
        // The city alone says nothing about where the phone was
        assertNull(LocationPolicy.shortAddress(null, null, "Cidade Teste"))
        assertNull(LocationPolicy.shortAddress("  ", "", null))
        assertEquals(LocationPolicy.ADDRESS_MAX_CHARS, LocationPolicy.shortAddress("R".repeat(200), "B", null)!!.length)
    }

    @Test
    fun theAddressWaitsOnlyForWhatIsLeftOfTheFixTimeout() {
        assertEquals(7_000L, LocationPolicy.addressBudget(startMillis = now, nowMillis = now + 3_000))
        assertEquals(0L, LocationPolicy.addressBudget(startMillis = now, nowMillis = now + 10_000))
        assertEquals(0L, LocationPolicy.addressBudget(startMillis = now, nowMillis = now + 12_000))
    }

    @Test
    fun aFailingAddressServiceNeverCostsThePoint() = runBlocking {
        // Any failure of the address service (a revoked permission, a dead binder) gives no address; the point still goes
        assertNull(LocationPolicy.addressOrNull { throw SecurityException("revoked") })
        assertNull(LocationPolicy.addressOrNull { throw IllegalStateException("binder") })
        assertNull(LocationPolicy.addressOrNull { throw java.io.IOException("offline") })
        assertEquals("Rua Ficticia", LocationPolicy.addressOrNull { "Rua Ficticia" })
        // A cancelled read stays cancelled
        try {
            LocationPolicy.addressOrNull { throw kotlinx.coroutines.CancellationException("stop") }
            fail("the cancellation was swallowed")
        } catch (e: kotlinx.coroutines.CancellationException) {
            // expected
        }
    }

    @Test
    fun theSwitchOffStopsTheReading() {
        // The switch in Ajustes (on by default): off, the phone reads nothing even with the permission
        assertTrue(LocationPolicy.shouldRead("com.nu.production", null, enabled = true, precise = true, background = true))
        assertFalse(LocationPolicy.shouldRead("com.nu.production", null, enabled = false, precise = true, background = true))
    }

    @Test
    fun theStateIsOnOffOrWithoutPermission() {
        assertEquals(LocationPolicy.STATE_ON, LocationPolicy.locationState(enabled = true, precise = true, background = true))
        assertEquals(LocationPolicy.STATE_OFF, LocationPolicy.locationState(enabled = false, precise = true, background = true))
        assertEquals(LocationPolicy.STATE_OFF, LocationPolicy.locationState(enabled = false, precise = false, background = false))
        // Precise and "all the time" are both needed: either one missing is "no permission"
        assertEquals(LocationPolicy.STATE_NO_PERMISSION, LocationPolicy.locationState(enabled = true, precise = true, background = false))
        assertEquals(LocationPolicy.STATE_NO_PERMISSION, LocationPolicy.locationState(enabled = true, precise = false, background = true))
        assertEquals(listOf("on", "off", "no-permission"), listOf(LocationPolicy.STATE_ON, LocationPolicy.STATE_OFF, LocationPolicy.STATE_NO_PERMISSION))
    }

    @Test
    fun theFixIsAskedAtTheHighestAccuracyWithinTheLimit() {
        // "Quanto mais exato melhor": the GPS, not the balanced mode (Wi-Fi and cell, about 100 m), and never past the limit
        val request = LocationPolicy.fixRequest()
        assertTrue(request.highAccuracy)
        assertEquals(LocationPolicy.FIX_TIMEOUT_MS, request.durationMillis)
    }

    @Test
    fun anUnknownAccuracyIsLeftOutOfTheBody() {
        val item = CaptureItem("com.nu.production", null, "x", now, location = point.copy(accuracyMeters = null))
        val body = CaptureBatch.toJson(listOf(item))
        assertTrue(body.contains(""""location":{"latitude":-10.123456,"longitude":-30.654321,"locatedAt":"2023-11-14T22:13:19Z"}"""))
        assertFalse(body.contains("accuracyMeters"))
    }

    @Test
    fun aCaptureWithoutLocationKeepsTheBodyOfBefore() {
        val body = CaptureBatch.toJson(listOf(CaptureItem("com.nu.production", null, "x", now)))
        assertEquals("""{"items":[{"package":"com.nu.production","text":"x","postedAt":"2023-11-14T22:13:20Z"}]}""", body)
    }

    @Test
    fun theLocationIsNotPartOfTheNotificationIdentity() {
        val plain = CaptureItem("com.nu.production", "T", "x", now)
        assertEquals(NotificationFilter.dedupKey(plain), NotificationFilter.dedupKey(plain.copy(location = point)))
    }

    @Test
    fun aRowWaitingForItsLocationIsHeldOnlyUntilTheDeadline() {
        assertTrue(LocationPolicy.isSendable(locationUntilMillis = null, nowMillis = now))
        assertFalse(LocationPolicy.isSendable(locationUntilMillis = now + 1, nowMillis = now))
        assertTrue(LocationPolicy.isSendable(locationUntilMillis = now, nowMillis = now))
        assertTrue(LocationPolicy.isSendable(locationUntilMillis = now - 5_000, nowMillis = now))
    }

    @Test
    fun theSendWaitsAtMostTheFixTimeoutOfTenSeconds() {
        assertEquals(now + 10_000, LocationPolicy.holdUntil(now))
        assertEquals(10_000L, LocationPolicy.FIX_TIMEOUT_MS)
    }

    @Test
    fun thePhoneOnlyWaitsForAPointItCanGet() {
        // The notice arrives with the app closed: without "all the time" the system gives nothing, so waiting would only delay.
        assertTrue(LocationPolicy.shouldRead("com.nu.production", null, enabled = true, precise = true, background = true))
        assertFalse(LocationPolicy.shouldRead("com.nu.production", null, enabled = true, precise = true, background = false))
        assertFalse(LocationPolicy.shouldRead("com.nu.production", null, enabled = true, precise = false, background = true))
        assertTrue(LocationPolicy.shouldRead("com.mercadopago.wallet", null, enabled = true, precise = true, background = true))
        assertFalse(LocationPolicy.shouldRead("com.google.android.gm", "Google Pay", enabled = true, precise = true, background = true))
        assertTrue(LocationPolicy.shouldRead("com.google.android.gm", "Mercado Pago", enabled = true, precise = true, background = true))
        assertFalse(LocationPolicy.shouldRead("com.google.android.gm", "Mercado Pago", enabled = true, precise = true, background = false))
    }

    @Test
    fun aQueuedRowGivesBackItsLocation() {
        val row = CapturedNotificationEntity(
            dedupKey = "k", packageName = "com.nu.production", title = null, text = "x", postedAtMillis = now, createdAtMillis = now,
            latitude = point.latitude, longitude = point.longitude, accuracyMeters = point.accuracyMeters, locatedAtMillis = point.locatedAtMillis,
        )
        assertEquals(point, row.toItem().location)
        assertEquals("Rua Ficticia", row.copy(locationAddress = "Rua Ficticia").toItem().location?.address)
        val without = row.copy(latitude = null, longitude = null, accuracyMeters = null, locatedAtMillis = null)
        assertNull(without.toItem().location)
    }
}
