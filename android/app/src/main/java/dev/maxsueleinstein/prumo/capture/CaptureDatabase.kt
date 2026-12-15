package dev.maxsueleinstein.prumo.capture

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/** Row states. PENDING rows are resent until the server answers 2xx; REJECTED rows were refused by the server and are kept. */
object QueueStatus {
    const val PENDING = "PENDING"
    const val SENT = "SENT"
    const val REJECTED = "REJECTED"
}

/** The local queue: the raw text of an allowed notification, how far it got, and how many times it was tried. */
@Entity(
    tableName = "captured_notifications",
    indices = [Index(value = ["dedupKey"], unique = true), Index(value = ["status"])],
)
data class CapturedNotificationEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val dedupKey: String,
    val packageName: String,
    val title: String?,
    val text: String,
    val postedAtMillis: Long,
    val status: String = QueueStatus.PENDING,
    val attempts: Int = 0,
    val lastError: String? = null,
    val createdAtMillis: Long,
    val sentAtMillis: Long? = null,
    // P46: where the phone was, and until when the row waits for it (null = not waiting)
    val latitude: Double? = null,
    val longitude: Double? = null,
    val accuracyMeters: Float? = null,
    val locatedAtMillis: Long? = null,
    val locationUntilMillis: Long? = null,
    // P46 #02: the short address resolved on the phone
    val locationAddress: String? = null,
) {
    fun toItem() = CaptureItem(packageName, title, text, postedAtMillis, location())

    private fun location(): CaptureLocation? {
        val lat = latitude ?: return null
        val lon = longitude ?: return null
        val at = locatedAtMillis ?: return null
        return CaptureLocation(lat, lon, accuracyMeters, at, locationAddress)
    }
}

@Dao
interface CaptureDao {
    /** Returns -1 when the dedup key already exists (the same notification posted again). */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(row: CapturedNotificationEntity): Long

    /** Rows waiting for their location are held until the deadline: mirrored in [LocationPolicy.isSendable]. */
    @Query(
        "SELECT * FROM captured_notifications WHERE status = 'PENDING' " +
            "AND (locationUntilMillis IS NULL OR locationUntilMillis <= :now) ORDER BY postedAtMillis ASC, id ASC LIMIT :limit",
    )
    suspend fun pending(limit: Int, now: Long): List<CapturedNotificationEntity>

    /** P46: stores where the phone was and releases the row for sending. */
    @Query(
        "UPDATE captured_notifications SET latitude = :latitude, longitude = :longitude, accuracyMeters = :accuracyMeters, " +
            "locatedAtMillis = :locatedAtMillis, locationAddress = :address, locationUntilMillis = NULL WHERE dedupKey = :dedupKey",
    )
    suspend fun setLocation(dedupKey: String, latitude: Double, longitude: Double, accuracyMeters: Float?, locatedAtMillis: Long, address: String?)

    /** P46: no location came; the row goes as it is. */
    @Query("UPDATE captured_notifications SET locationUntilMillis = NULL WHERE dedupKey = :dedupKey")
    suspend fun releaseLocationWait(dedupKey: String)

    @Query("UPDATE captured_notifications SET status = 'SENT', sentAtMillis = :now, attempts = attempts + 1, lastError = NULL WHERE id IN (:ids)")
    suspend fun markSent(ids: List<Long>, now: Long)

    @Query("UPDATE captured_notifications SET attempts = attempts + 1, lastError = :error WHERE id IN (:ids)")
    suspend fun markAttempt(ids: List<Long>, error: String)

    @Query("UPDATE captured_notifications SET status = 'REJECTED', attempts = attempts + 1, lastError = :error WHERE id IN (:ids)")
    suspend fun markRejected(ids: List<Long>, error: String)

    @Query("SELECT COUNT(*) FROM captured_notifications WHERE status = :status")
    suspend fun count(status: String): Int

    /**
     * Sent and rejected rows are kept for a while for the diagnostics counters, then dropped so the raw text does not pile
     * up. The rule is mirrored in [CaptureRetention.isPurgeable]; change both together.
     */
    @Query(
        "DELETE FROM captured_notifications WHERE " +
            "(status = 'SENT' AND sentAtMillis < :before) OR (status = 'REJECTED' AND createdAtMillis < :before)",
    )
    suspend fun purgeSent(before: Long): Int
}

/**
 * How long finished rows stay in the queue. SENT rows age from the moment they were sent (sentAtMillis). REJECTED rows
 * have no rejection time in the schema, so they age from the moment they were captured (createdAtMillis).
 */
object CaptureRetention {
    const val RETENTION_MS = 14L * 24 * 60 * 60 * 1000

    fun cutoff(nowMillis: Long): Long = nowMillis - RETENTION_MS

    fun isPurgeable(status: String, sentAtMillis: Long?, createdAtMillis: Long, cutoffMillis: Long): Boolean = when (status) {
        QueueStatus.SENT -> sentAtMillis != null && sentAtMillis < cutoffMillis
        QueueStatus.REJECTED -> createdAtMillis < cutoffMillis
        else -> false
    }
}

/** Version 2 (P46): the location columns. Additive, so a queue of version 1 keeps its rows. */
val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN latitude REAL")
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN longitude REAL")
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN accuracyMeters REAL")
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN locatedAtMillis INTEGER")
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN locationUntilMillis INTEGER")
    }
}

/** Version 3 (P46 #02): the short address of the point. Additive. */
val MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE captured_notifications ADD COLUMN locationAddress TEXT")
    }
}

// exportSchema is off; the migrations are written by hand above.
@Database(entities = [CapturedNotificationEntity::class], version = 3, exportSchema = false)
abstract class CaptureDatabase : RoomDatabase() {
    abstract fun dao(): CaptureDao

    companion object {
        @Volatile
        private var instance: CaptureDatabase? = null

        fun get(context: Context): CaptureDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(context.applicationContext, CaptureDatabase::class.java, "capture-queue.db")
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
                    .build()
                    .also { instance = it }
            }
    }
}

object CaptureRepository {
    /**
     * Queues one captured notification. Returns false when it was already queued. [locationUntilMillis] holds the row back
     * from sending while its location is read (P46); null sends it as soon as the uploader runs.
     */
    suspend fun enqueue(
        context: Context,
        item: CaptureItem,
        nowMillis: Long = System.currentTimeMillis(),
        locationUntilMillis: Long? = null,
    ): Boolean {
        val row = CapturedNotificationEntity(
            dedupKey = NotificationFilter.dedupKey(item),
            packageName = item.packageName,
            title = item.title,
            text = item.text,
            postedAtMillis = item.postedAtMillis,
            createdAtMillis = nowMillis,
            locationUntilMillis = locationUntilMillis,
        )
        return CaptureDatabase.get(context).dao().insert(row) != -1L
    }

    /** P46: stores the location of a queued notification (or releases it without one). */
    suspend fun settleLocation(context: Context, item: CaptureItem, location: CaptureLocation?) {
        val dao = CaptureDatabase.get(context).dao()
        val key = NotificationFilter.dedupKey(item)
        if (location == null) {
            dao.releaseLocationWait(key)
        } else {
            dao.setLocation(key, location.latitude, location.longitude, location.accuracyMeters, location.locatedAtMillis, location.address)
        }
    }
}
