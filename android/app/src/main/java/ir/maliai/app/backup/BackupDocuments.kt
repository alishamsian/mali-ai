package ir.maliai.app.backup

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ViewManager
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.io.InputStreamReader
import java.util.concurrent.Executors

private const val REQUEST_BACKUP_DOCUMENT = 5990
private const val MAX_BYTES = 32 * 1024 * 1024

/** Opens only the document selected by the user through Android's Storage Access Framework. */
class BackupDocumentsModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    private data class DocumentRequest(val promise: Promise, val contents: ByteArray? = null)
    private class FileTooLarge : IOException()

    private class BoundedInput(input: InputStream) : FilterInputStream(input) {
        private var bytesRead = 0

        override fun read(): Int = super.read().also { value ->
            if (value != -1) advance(1)
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int =
            super.read(buffer, offset, length).also { count ->
                if (count > 0) advance(count)
            }

        private fun advance(count: Int) {
            if (count > MAX_BYTES - bytesRead) throw FileTooLarge()
            bytesRead += count
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    // Picker state is accessed only on the main thread.
    private var pending: DocumentRequest? = null
    private val activityListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != REQUEST_BACKUP_DOCUMENT) return
            val request = pending ?: return
            if (resultCode == Activity.RESULT_CANCELED) {
                pending = null
                request.promise.resolve(null)
                return
            }
            val uri = data?.data
            if (resultCode != Activity.RESULT_OK || uri?.scheme != "content") {
                pending = null
                request.promise.reject("backup-file", "No readable document was selected")
                return
            }
            io.execute {
                try {
                    val result = if (request.contents == null) read(uri) else {
                        write(uri, request.contents)
                        true
                    }
                    main.post {
                        if (pending === request) {
                            pending = null
                            request.promise.resolve(result)
                        }
                    }
                } catch (error: Exception) {
                    main.post {
                        if (pending === request) {
                            pending = null
                            request.promise.reject(
                                if (error is FileTooLarge) "backup-file-size" else "backup-file",
                                "The backup document operation failed",
                            )
                        }
                    }
                }
            }
        }
    }

    init {
        context.addActivityEventListener(activityListener)
    }

    override fun getName() = "BackupDocuments"

    @ReactMethod
    fun open(promise: Promise) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
        launch(intent, DocumentRequest(promise))
    }

    @ReactMethod
    fun save(suggestedName: String, encryptedText: String, promise: Promise) {
        createDocument(suggestedName, encryptedText, "application/json", false, promise)
    }

    @ReactMethod
    fun saveCsv(suggestedName: String, text: String, promise: Promise) {
        createDocument(suggestedName, text, "text/csv", true, promise)
    }

    private fun createDocument(name: String, text: String, mimeType: String, localOnly: Boolean, promise: Promise) {
        if (text.length > MAX_BYTES) {
            promise.reject("backup-file-size", "The document is too large")
            return
        }
        val contents = text.toByteArray(Charsets.UTF_8)
        if (contents.size > MAX_BYTES) {
            promise.reject("backup-file-size", "The document is too large")
            return
        }
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mimeType)
            .putExtra(Intent.EXTRA_TITLE, name)
        if (localOnly) intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true)
        launch(intent, DocumentRequest(promise, contents))
    }

    private fun launch(intent: Intent, request: DocumentRequest) {
        main.post {
            val activity = context.currentActivity
            if (pending != null || activity == null) {
                request.promise.reject("backup-file", "The document picker is unavailable")
                return@post
            }
            pending = request
            try {
                activity.startActivityForResult(intent, REQUEST_BACKUP_DOCUMENT)
            } catch (_: Exception) {
                pending = null
                request.promise.reject("backup-file", "The document picker could not open")
            }
        }
    }

    private fun read(uri: Uri): WritableMap {
        val resolver = context.contentResolver
        var name: String? = null
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
            if (it.moveToFirst()) {
                val sizeIndex = it.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIndex >= 0 && it.getLong(sizeIndex) > MAX_BYTES) throw FileTooLarge()
                val nameIndex = it.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIndex >= 0) name = it.getString(nameIndex)?.take(150)
            }
        }
        val input = resolver.openInputStream(uri) ?: throw IOException("No input stream")
        val text = InputStreamReader(BoundedInput(input), Charsets.UTF_8.newDecoder()).use { reader ->
            reader.readText().removePrefix("\uFEFF")
        }
        return Arguments.createMap().apply {
            putString("name", name)
            putString("text", text)
        }
    }

    private fun write(uri: Uri, contents: ByteArray) {
        val resolver = context.contentResolver
        try {
            val output = resolver.openOutputStream(uri, "w") ?: throw IOException("No output stream")
            output.use { stream -> stream.write(contents) }
        } catch (error: Exception) {
            // ACTION_CREATE_DOCUMENT creates a new file, so a failed write can be cleaned up.
            runCatching { DocumentsContract.deleteDocument(resolver, uri) }
            throw error
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(activityListener)
        main.post {
            pending?.promise?.reject("backup-file", "The document request ended")
            pending = null
        }
        io.shutdown()
        super.invalidate()
    }
}

class BackupDocumentsPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(BackupDocumentsModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
