import AVFoundation
import ExpoModulesCore
import Network

// Video Mode Phase 1 native helpers. Kept deliberately small:
//   trimClip           — lossless (passthrough) cut of [startMs, endMs] from a recording
//   motionProfile      — per-frame mean luma difference inside a region of interest,
//                        used to detect pitches when nothing is charted (bullpen)
//   lockFocusAndExposure / unlockFocusAndExposure — VisionCamera v4 has tap-to-focus but
//                        no lock; AVCaptureDevice is shared, so we lock it here
//   isOnWifi           — NWPathMonitor one-shot (expo-network crashes on iOS 26.2 beta)

struct RegionOfInterest: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 1
  @Field var height: Double = 1
}

public class VideoClipToolsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VideoClipTools")

    AsyncFunction("trimClip") { (sourceUri: String, startMs: Double, endMs: Double, outputUri: String, promise: Promise) in
      guard let source = URL(string: sourceUri), let output = URL(string: outputUri) else {
        promise.reject("ERR_BAD_URI", "Invalid source or output URI")
        return
      }
      try? FileManager.default.removeItem(at: output)
      let asset = AVURLAsset(url: source)
      guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough) else {
        promise.reject("ERR_EXPORT", "Could not create export session")
        return
      }
      let start = CMTime(value: CMTimeValue(max(0, startMs)), timescale: 1000)
      let duration = CMTime(value: CMTimeValue(max(1, endMs - startMs)), timescale: 1000)
      export.outputURL = output
      export.outputFileType = .mp4
      export.timeRange = CMTimeRange(start: start, duration: duration)
      export.exportAsynchronously {
        switch export.status {
        case .completed:
          let outAsset = AVURLAsset(url: output)
          promise.resolve(["uri": output.absoluteString, "durationMs": CMTimeGetSeconds(outAsset.duration) * 1000])
        default:
          promise.reject("ERR_EXPORT", export.error?.localizedDescription ?? "Export failed")
        }
      }
    }

    AsyncFunction("motionProfile") { (sourceUri: String, roi: RegionOfInterest, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          promise.resolve(try Self.computeMotionProfile(sourceUri: sourceUri, roi: roi))
        } catch {
          promise.reject("ERR_MOTION", error.localizedDescription)
        }
      }
    }

    AsyncFunction("lockFocusAndExposure") { (deviceId: String) -> Bool in
      guard let device = AVCaptureDevice(uniqueID: deviceId) else { return false }
      try device.lockForConfiguration()
      defer { device.unlockForConfiguration() }
      if device.isFocusModeSupported(.locked) { device.focusMode = .locked }
      if device.isExposureModeSupported(.locked) { device.exposureMode = .locked }
      if device.isWhiteBalanceModeSupported(.locked) { device.whiteBalanceMode = .locked }
      return device.focusMode == .locked
    }

    AsyncFunction("unlockFocusAndExposure") { (deviceId: String) -> Bool in
      guard let device = AVCaptureDevice(uniqueID: deviceId) else { return false }
      try device.lockForConfiguration()
      defer { device.unlockForConfiguration() }
      if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
      if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
      if device.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) { device.whiteBalanceMode = .continuousAutoWhiteBalance }
      return true
    }

    AsyncFunction("isOnWifi") { (promise: Promise) in
      let monitor = NWPathMonitor()
      let queue = DispatchQueue(label: "VideoClipTools.wifi")
      var settled = false
      monitor.pathUpdateHandler = { path in
        if settled { return }
        settled = true
        monitor.cancel()
        promise.resolve(path.status == .satisfied && path.usesInterfaceType(.wifi))
      }
      monitor.start(queue: queue)
      queue.asyncAfter(deadline: .now() + 3) {
        if settled { return }
        settled = true
        monitor.cancel()
        promise.resolve(false)
      }
    }
  }

  // Decodes every frame once (hardware decoder, luma plane only) and records the
  // mean absolute luma change inside the ROI versus the previous frame. The ROI
  // arrives in display coordinates (as the user saw the preview); the track's
  // preferredTransform maps it back into stored pixel-buffer coordinates.
  private static func computeMotionProfile(sourceUri: String, roi: RegionOfInterest) throws -> [String: Any] {
    guard let url = URL(string: sourceUri) else { throw NSError(domain: "VideoClipTools", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid URI"]) }
    let asset = AVURLAsset(url: url)
    guard let track = asset.tracks(withMediaType: .video).first else {
      throw NSError(domain: "VideoClipTools", code: 2, userInfo: [NSLocalizedDescriptionKey: "No video track"])
    }
    let natural = track.naturalSize
    let transform = track.preferredTransform
    let displayRect = CGRect(origin: .zero, size: natural).applying(transform).standardized
    let roiDisplay = CGRect(
      x: displayRect.minX + roi.x * displayRect.width,
      y: displayRect.minY + roi.y * displayRect.height,
      width: roi.width * displayRect.width,
      height: roi.height * displayRect.height
    )
    let roiPixels = roiDisplay.applying(transform.inverted()).standardized
      .intersection(CGRect(origin: .zero, size: natural))

    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
    ])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    reader.startReading()

    let step = 4 // sample every 4th pixel in each direction
    var previous: [UInt8] = []
    var times: [Double] = []
    var values: [Double] = []

    while reader.status == .reading, let sample = output.copyNextSampleBuffer() {
      guard let pixels = CMSampleBufferGetImageBuffer(sample) else { continue }
      let t = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample)) * 1000
      CVPixelBufferLockBaseAddress(pixels, .readOnly)
      let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0)!.assumingMemoryBound(to: UInt8.self)
      let rowBytes = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
      let x0 = Int(roiPixels.minX), x1 = Int(roiPixels.maxX)
      let y0 = Int(roiPixels.minY), y1 = Int(roiPixels.maxY)
      var current: [UInt8] = []
      current.reserveCapacity(((x1 - x0) / step + 1) * ((y1 - y0) / step + 1))
      var y = y0
      while y < y1 {
        var x = x0
        let row = base + y * rowBytes
        while x < x1 {
          current.append(row[x])
          x += step
        }
        y += step
      }
      CVPixelBufferUnlockBaseAddress(pixels, .readOnly)

      if previous.count == current.count && !current.isEmpty {
        var sum = 0
        for i in 0..<current.count { sum += abs(Int(current[i]) - Int(previous[i])) }
        values.append(Double(sum) / Double(current.count))
        times.append(t)
      }
      previous = current
    }

    if reader.status == .failed {
      throw reader.error ?? NSError(domain: "VideoClipTools", code: 3, userInfo: [NSLocalizedDescriptionKey: "Read failed"])
    }
    return ["timesMs": times, "values": values, "fps": Double(track.nominalFrameRate)]
  }
}
