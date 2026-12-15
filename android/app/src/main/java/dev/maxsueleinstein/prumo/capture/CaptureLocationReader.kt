package dev.maxsueleinstein.prumo.capture

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.coroutines.resume

/**
 * P46: reads where the phone is when a bank notice arrives. Never throws, never logs the point: without permission, with
 * the location off, on an Android older than 11 or with no fix in [LocationPolicy.FIX_TIMEOUT_MS], it answers null and the
 * capture goes without it. The address (P46 #02) comes from the address service of the Android within what is left of the
 * same limit; without it the point still goes.
 */
object CaptureLocationReader {
    private val executor = Executors.newSingleThreadExecutor()

    /** Precise location granted. */
    fun hasPrecise(context: Context): Boolean = granted(context, Manifest.permission.ACCESS_FINE_LOCATION)

    /** Location "all the time": the notice arrives with the app closed. Implied by the precise one before Android 10. */
    fun hasBackground(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || granted(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION)

    private fun granted(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    suspend fun read(context: Context, nowMillis: Long = System.currentTimeMillis()): CaptureLocation? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || !hasPrecise(context)) return null
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        return try {
            val fresh = withTimeoutOrNull(LocationPolicy.FIX_TIMEOUT_MS) { currentFix(manager) }
            val point = LocationPolicy.choose(fresh?.toCapture(), lastKnown(manager)?.toCapture(), nowMillis) ?: return null
            point.copy(address = address(context, point, LocationPolicy.addressBudget(nowMillis, System.currentTimeMillis())))
        } catch (e: SecurityException) {
            null
        } catch (e: IllegalArgumentException) {
            null
        }
    }

    /** Street and neighborhood of the point, or null: no address service, no time left, no answer or a failure. */
    private suspend fun address(context: Context, point: CaptureLocation, budgetMillis: Long): String? {
        if (budgetMillis <= 0 || !Geocoder.isPresent()) return null
        return LocationPolicy.addressOrNull {
            val found = withTimeoutOrNull(budgetMillis) { geocode(Geocoder(context, Locale.getDefault()), point) }
            found?.let { LocationPolicy.shortAddress(it.thoroughfare, it.subLocality, it.locality ?: it.subAdminArea) }
        }
    }

    private suspend fun geocode(geocoder: Geocoder, point: CaptureLocation): Address? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            suspendCancellableCoroutine { continuation ->
                geocoder.getFromLocation(point.latitude, point.longitude, 1, object : Geocoder.GeocodeListener {
                    override fun onGeocode(addresses: MutableList<Address>) {
                        if (continuation.isActive) continuation.resume(addresses.firstOrNull())
                    }

                    override fun onError(errorMessage: String?) {
                        if (continuation.isActive) continuation.resume(null)
                    }
                })
            }
        } else {
            @Suppress("DEPRECATION") // the listener form exists only from Android 13
            runInterruptible(Dispatchers.IO) { geocoder.getFromLocation(point.latitude, point.longitude, 1)?.firstOrNull() }
        }

    /** The providers, best first: the fused one (GPS, Wi-Fi and cell together) when it exists, then GPS, then network. */
    private fun providers(): List<String> = buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
    }

    private fun provider(manager: LocationManager): String? =
        providers().firstOrNull { name -> runCatching { manager.isProviderEnabled(name) }.getOrDefault(false) }

    @Suppress("MissingPermission") // checked by hasPermission; a revoked permission throws SecurityException, caught above
    private suspend fun currentFix(manager: LocationManager): Location? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        val name = provider(manager) ?: return null
        return suspendCancellableCoroutine { continuation ->
            val signal = CancellationSignal()
            continuation.invokeOnCancellation { signal.cancel() }
            val deliver = { location: Location? -> if (continuation.isActive) continuation.resume(location) }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                // Without a request Android 12+ answers in the balanced mode (Wi-Fi and cell): ask for the GPS
                manager.getCurrentLocation(name, highAccuracyRequest(), signal, executor) { deliver(it) }
            } else {
                manager.getCurrentLocation(name, signal, executor) { deliver(it) }
            }
        }
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.S)
    private fun highAccuracyRequest(): LocationRequest {
        val wanted = LocationPolicy.fixRequest()
        return LocationRequest.Builder(0L)
            .setQuality(if (wanted.highAccuracy) LocationRequest.QUALITY_HIGH_ACCURACY else LocationRequest.QUALITY_BALANCED_POWER_ACCURACY)
            .setDurationMillis(wanted.durationMillis)
            .build()
    }

    @Suppress("MissingPermission")
    private fun lastKnown(manager: LocationManager): Location? =
        providers()
            .mapNotNull { name -> runCatching { manager.getLastKnownLocation(name) }.getOrNull() }
            .maxByOrNull { it.time }

    private fun Location.toCapture() = CaptureLocation(
        latitude = latitude,
        longitude = longitude,
        accuracyMeters = if (hasAccuracy()) accuracy else null,
        locatedAtMillis = time,
    )
}
