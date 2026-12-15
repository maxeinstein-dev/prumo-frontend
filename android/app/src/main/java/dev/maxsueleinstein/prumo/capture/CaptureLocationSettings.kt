package dev.maxsueleinstein.prumo.capture

import android.content.Context

/**
 * P46 #05: the switch "Local da captura" of Ajustes, kept on this phone only (each member of the household decides on
 * their own phone; nothing about it goes to the server). On by default: it only reads once the permission is granted.
 */
class CaptureLocationSettings(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var enabled: Boolean
        get() = prefs.getBoolean(KEY_ENABLED, true)
        set(value) {
            prefs.edit().putBoolean(KEY_ENABLED, value).apply()
        }

    private companion object {
        const val PREFS = "capture_location"
        const val KEY_ENABLED = "enabled"
    }
}
