package expo.modules.videocliptools

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.nio.ByteBuffer

// Android side of Video Mode Phase 1. trimClip and isOnWifi are implemented;
// motionProfile and the focus/exposure lock are iOS-only in Phase 1 (VisionCamera
// owns the Camera2 session, and frame-accurate decode needs a MediaCodec pipeline
// that is deferred). The JS wrapper treats NOT_SUPPORTED as "use marks only".
class VideoClipToolsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No React context", null)

  override fun definition() = ModuleDefinition {
    Name("VideoClipTools")

    AsyncFunction("trimClip") { sourceUri: String, startMs: Double, endMs: Double, outputUri: String ->
      val sourcePath = Uri.parse(sourceUri).path ?: throw CodedException("ERR_BAD_URI", "Invalid source URI", null)
      val outputPath = Uri.parse(outputUri).path ?: throw CodedException("ERR_BAD_URI", "Invalid output URI", null)
      File(outputPath).delete()
      trim(sourcePath, outputPath, (startMs * 1000).toLong(), (endMs * 1000).toLong())
      val retriever = MediaMetadataRetriever()
      val durationMs = try {
        retriever.setDataSource(outputPath)
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: (endMs - startMs)
      } finally {
        retriever.release()
      }
      mapOf("uri" to Uri.fromFile(File(outputPath)).toString(), "durationMs" to durationMs)
    }

    // motionProfile is intentionally not defined here; index.ts never calls it on Android.

    AsyncFunction("lockFocusAndExposure") { _: String -> false }
    AsyncFunction("unlockFocusAndExposure") { _: String -> false }

    AsyncFunction("isOnWifi") {
      val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val caps = cm.getNetworkCapabilities(cm.activeNetwork)
      caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
    }
  }

  // Passthrough copy of every track between [startUs, endUs], starting at the
  // sync frame at or before startUs so the clip decodes cleanly.
  private fun trim(sourcePath: String, outputPath: String, startUs: Long, endUs: Long) {
    val extractor = MediaExtractor()
    extractor.setDataSource(sourcePath)
    val muxer = MediaMuxer(outputPath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    try {
      val trackMap = HashMap<Int, Int>()
      var maxInput = 1 shl 20
      for (i in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(i)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
        if (!mime.startsWith("video/") && !mime.startsWith("audio/")) continue
        extractor.selectTrack(i)
        trackMap[i] = muxer.addTrack(format)
        if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
          maxInput = maxOf(maxInput, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
        }
      }
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(sourcePath)
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()?.let {
          muxer.setOrientationHint(it)
        }
      } finally {
        retriever.release()
      }
      muxer.start()
      extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      val buffer = ByteBuffer.allocate(maxInput)
      val info = MediaCodec.BufferInfo()
      var firstUs = -1L
      while (true) {
        val track = extractor.sampleTrackIndex
        if (track < 0) break
        val time = extractor.sampleTime
        if (time > endUs) break
        info.size = extractor.readSampleData(buffer, 0)
        if (info.size < 0) break
        if (firstUs < 0) firstUs = time
        info.offset = 0
        info.presentationTimeUs = time - firstUs
        info.flags = if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
        trackMap[track]?.let { muxer.writeSampleData(it, buffer, info) }
        extractor.advance()
      }
      muxer.stop()
    } finally {
      muxer.release()
      extractor.release()
    }
  }
}
