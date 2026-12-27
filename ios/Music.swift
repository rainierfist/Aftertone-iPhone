import AVFoundation
import AudioToolbox
import MediaToolbox
import MediaPlayer
import WebKit

// Reads audio the player has already decoded. The audio thread skips writes
// when the UI is sampling so it never waits on the visualizer.
private final class BeatMeter {
    private let lock = NSLock()
    private var peak: Float = 0
    private var floor: Float = 0
    private var previous: Float?
    private var bass: Float = 0
    private var sum: Float = 0
    private var count = 0
    private var cooldown = 0
    var floatPCM = false
    var window = 882
    var filter: Float = 0.024

    func capture(_ samples: UnsafePointer<Float>, frames: Int, channels: Int) {
        guard channels > 0 else { return }
        for frame in 0..<frames {
            let sample = samples[frame * channels]
            bass += filter * (sample - bass)
            sum += (bass * bass * 4 + sample * sample) / 5
            count += 1
            if count < window { continue }
            let level = log(0.008 + sqrt(sum / Float(count)))
            let rise = max(0, level - (previous ?? level))
            let threshold = max(0.16, floor * 2.4)
            if cooldown > 0 { cooldown -= 1 }
            if cooldown == 0, level > -3.8, rise > threshold {
                cooldown = 8
                if lock.try() {
                    peak = max(peak, min(1, 0.32 + (rise - threshold) * 1.6))
                    lock.unlock()
                }
            }
            floor += (min(rise, 0.7) - floor) * 0.055
            previous = level
            sum = 0
            count = 0
        }
    }

    func sample() -> Float {
        lock.lock()
        defer { peak = 0; lock.unlock() }
        return peak
    }

    func mix(for track: AVAssetTrack) -> AVAudioMix? {
        var callbacks = MTAudioProcessingTapCallbacks(
            version: kMTAudioProcessingTapCallbacksVersion_0,
            clientInfo: Unmanaged.passUnretained(self).toOpaque(),
            init: { _, client, storage in
                if let client {
                    storage.pointee = Unmanaged<BeatMeter>.fromOpaque(client).retain().toOpaque()
                }
            },
            finalize: { tap in Unmanaged<BeatMeter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).release() },
            prepare: { tap, _, format in
                let meter = Unmanaged<BeatMeter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue()
                let desc = format.pointee
                meter.floatPCM = desc.mFormatID == kAudioFormatLinearPCM &&
                    (desc.mFormatFlags & kAudioFormatFlagIsFloat) != 0 && desc.mBitsPerChannel == 32
                if desc.mSampleRate > 0 {
                    meter.window = max(1, Int(desc.mSampleRate * 0.02))
                    meter.filter = Float(1 - exp(-2 * Double.pi * 175 / desc.mSampleRate))
                }
            },
            unprepare: nil,
            process: { tap, frames, _, buffers, framesOut, flagsOut in
                guard MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, flagsOut, nil, framesOut) == noErr else { return }
                let meter = Unmanaged<BeatMeter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue()
                guard meter.floatPCM, framesOut.pointee > 0 else { return }
                let list = UnsafeMutableAudioBufferListPointer(buffers)
                guard let first = list.first, let data = first.mData else { return }
                let samples = data.assumingMemoryBound(to: Float.self)
                let channels = Int(first.mNumberChannels)
                guard channels > 0 else { return }
                let count = min(Int(first.mDataByteSize) / MemoryLayout<Float>.size / channels, framesOut.pointee)
                meter.capture(samples, frames: count, channels: channels)
            }
        )
        var result: MTAudioProcessingTap?
        guard MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks,
                                          kMTAudioProcessingTapCreationFlag_PostEffects, &result) == noErr,
              let tap = result else { return nil }
        let input = AVMutableAudioMixInputParameters(track: track)
        input.audioTapProcessor = tap
        let mix = AVMutableAudioMix()
        mix.inputParameters = [input]
        return mix
    }
}

@MainActor
final class Music: NSObject {
    private let player = AVPlayer()
    private var queue: [JSON] = []
    private var index = 0, generation = 0, serial = 0
    private var videoID = ""
    private var mode = "off"
    private var wantsPlay = false
    private var loading = false
    private var clock: Any?
    private var status: NSKeyValueObservation?
    private weak var web: WKWebView?
    private var end: NSObjectProtocol?
    private var failure: NSObjectProtocol?
    private var loadingTask: Task<Void,Never>?
    private var boundary: Any?
    private var effectiveEnd: Double?
    private var meter: BeatMeter?
    private var meterTick = 0

    private var seconds: Double {
        let t = player.currentTime().seconds
        return t.isFinite ? t : 0
    }
    private var duration: Double {
        if let effectiveEnd { return effectiveEnd }
        if let n = player.currentItem?.duration.seconds, n.isFinite { return n }
        return queue.indices.contains(index) ? queue[index]["duration"] as? Double ?? 0 : 0
    }

    func attach(_ view: WKWebView) {
        web = view
        let center = MPRemoteCommandCenter.shared()
        func bind(_ command: MPRemoteCommand,_ action: @escaping (Music,MPRemoteCommandEvent)->Void) {
            command.isEnabled = true
            command.addTarget { [weak self] event in
                Task { @MainActor in if let self { action(self,event) } }
                return .success
            }
        }
        bind(center.playCommand) { m,_ in m.setPlaying(true) }
        bind(center.pauseCommand) { m,_ in m.setPlaying(false) }
        bind(center.togglePlayPauseCommand) { m,_ in m.setPlaying(!m.wantsPlay) }
        bind(center.nextTrackCommand) { m,_ in m.next(false) }
        bind(center.previousTrackCommand) { m,_ in
            if m.seconds > 4 || m.index == 0 { m.seek(0) } else { m.open(m.index-1) }
        }
        bind(center.changePlaybackPositionCommand) { m,e in
            if let event = e as? MPChangePlaybackPositionCommandEvent { m.seek(event.positionTime) }
        }
        clock = player.addPeriodicTimeObserver(forInterval: CMTime(seconds:0.05,preferredTimescale:600),queue:.main) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
        NotificationCenter.default.addObserver(self,selector:#selector(interrupt(_:)),name:AVAudioSession.interruptionNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(route(_:)),name:AVAudioSession.routeChangeNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(refresh),name:UIApplication.didBecomeActiveNotification,object:nil)
    }
    private func tick() {
        let pulse = meter?.sample() ?? 0
        if pulse > 0, player.timeControlStatus == .playing, UIApplication.shared.applicationState == .active {
            web?.callAsyncJavaScript("window.aftertoneBeat?.(serial, pulse)",
                                     arguments:["serial":serial,"pulse":pulse],in:nil,in:.page,completionHandler:nil)
        }
        meterTick = (meterTick + 1) % 4
        if meterTick == 0 { publish() }
    }
    @objc private func refresh() { publish() }
    @objc private func interrupt(_ n: Notification) {
        if n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { setPlaying(false) }
    }
    @objc private func route(_ n: Notification) {
        if n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { setPlaying(false) }
    }
    func command(_ cmd:String,_ args:JSON) throws {
        switch cmd {
        case "start","queue":
            guard let list = args["queue"] as? [JSON], let i = args["index"] as? Int,
                  list.indices.contains(i), let g = args["generation"] as? Int else { throw Problem.message("Invalid queue") }
            if cmd == "queue" && (g != generation || !queue.indices.contains(index) || queue[index]["id"] as? String != list[i]["id"] as? String) { return }
            generation = g
            queue = list
            mode = args["repeat"] as? String ?? "off"
            index = i
            if cmd == "start" { open(i) }
        case "toggle": setPlaying(!wantsPlay)
        case "seek": seek(args["time"] as? Double ?? 0)
        default: throw Problem.message("Unknown command")
        }
    }
    private func seek(_ t:Double) {
        let target = effectiveEnd.map { min(t, $0) } ?? t
        player.seek(to:CMTime(seconds:max(0,target),preferredTimescale:600))
    }
    private func next(_ auto:Bool) {
        if auto && mode == "one" { open(index); return }
        if index+1 < queue.count { open(index+1) }
        else if mode == "all" { open(0) }
        else { setPlaying(false); seek(0) }
    }
    private func setPlaying(_ play:Bool) {
        guard queue.indices.contains(index) else { return }
        wantsPlay = play
        if play {
            if !loading && (player.currentItem == nil || player.currentItem?.status == .failed) { open(index); return }
            try? AVAudioSession.sharedInstance().setActive(true)
            player.play()
        } else { player.pause() }
        publish()
    }
    private func open(_ i:Int) {
        guard queue.indices.contains(i) else { return }
        serial += 1
        let token = serial
        index = i
        if let boundary { player.removeTimeObserver(boundary) }
        boundary = nil
        effectiveEnd = nil
        meter = nil
        status = nil
        if let end { NotificationCenter.default.removeObserver(end) }
        if let failure { NotificationCenter.default.removeObserver(failure) }
        player.pause()
        player.replaceCurrentItem(with:nil)
        videoID = ""
        loading = true
        wantsPlay = true
        publish()
        let bg = UIApplication.shared.beginBackgroundTask(withName:"Load next song",expirationHandler:nil)
        loadingTask?.cancel()
        let track = queue[i]
        loadingTask = Task {
            defer { if bg != .invalid { UIApplication.shared.endBackgroundTask(bg) } }
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playback,mode:.default)
                try session.setActive(true)
                let (resolved,url,_) = try await playableSource(track)
                guard token == serial else { return }
                videoID = resolved
                guard token == serial else { return }
                let item = AVPlayerItem(url:url)
                let beat = BeatMeter()
                meter = beat
                item.preferredForwardBufferDuration = 4
                item.preferredPeakBitRate = 160_000
                item.canUseNetworkResourcesForLiveStreamingWhilePaused = false
                end = NotificationCenter.default.addObserver(forName:AVPlayerItem.didPlayToEndTimeNotification,object:item,queue:.main) { [weak self] _ in
                    Task { @MainActor in self?.finish(token) }
                }
                failure = NotificationCenter.default.addObserver(forName:AVPlayerItem.failedToPlayToEndTimeNotification,object:item,queue:.main) { [weak self] _ in
                    Task { @MainActor in if self?.serial == token { self?.fail("Playback interrupted. Tap play to retry.") } }
                }
                status = item.observe(\.status,options:[.new]) { [weak self] item,_ in
                    Task { @MainActor in
                        guard let self, self.serial == token else { return }
                        if item.status == .failed { self.fail("Audio unavailable. Try another song.") }
                        if item.status == .readyToPlay {
                            self.loading = false
                            self.publish()
                            await self.correctEnd(item,track:track,token:token)
                        }
                    }
                }
                player.replaceCurrentItem(with:item)
                Task {
                    guard let tracks = try? await item.asset.loadTracks(withMediaType: .audio),
                          let first = tracks.first, self.serial == token, self.player.currentItem === item else { return }
                    item.audioMix = beat.mix(for: first)
                }
                if wantsPlay { player.play() }
            } catch { if token == serial { fail(error.localizedDescription) } }
        }
    }
    private func finish(_ token: Int) {
        guard token == serial, wantsPlay else { return }
        next(true)
    }

    private func correctEnd(_ item: AVPlayerItem, track: JSON, token: Int) async {
        let actual = item.duration.seconds
        guard actual.isFinite, actual >= 180 else { return }
        let key = track["id"] as? String ?? ""
        var expected = track["duration"] as? Double ?? 0
        if key.hasPrefix("yt:") {
            guard actual >= 240 else { return }
            var input = track
            input["albumId"] = NSNull()
            input["artistId"] = NSNull()
            let hint = try? await engine("aftertone", ["cmd":"recording_length","track":input,"duration":actual])
            expected = hint?.value as? Double ?? 0
        }
        guard serial == token, player.currentItem === item, expected >= 60,
              (1.8...2.2).contains(actual / expected), effectiveEnd == nil else { return }
        effectiveEnd = expected
        let stop = CMTime(seconds:expected,preferredTimescale:600)
        item.forwardPlaybackEndTime = stop
        boundary = player.addBoundaryTimeObserver(forTimes:[NSValue(time:stop)],queue:.main) { [weak self] in
            Task { @MainActor in self?.finish(token) }
        }
        if seconds >= expected { finish(token) }
        else { publish() }
    }
    private func fail(_ reason:String) {
        loading = false
        wantsPlay = false
        player.pause()
        player.replaceCurrentItem(with:nil)
        publish(reason)
    }
    private func publish(_ error:String? = nil) {
        guard queue.indices.contains(index) else { return }
        let track = queue[index]
        let info: [String:Any] = [
            MPMediaItemPropertyTitle:track["title"] as? String ?? "",
            MPMediaItemPropertyArtist:track["artist"] as? String ?? "",
            MPMediaItemPropertyPlaybackDuration:duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime:seconds,
            MPNowPlayingInfoPropertyPlaybackRate:player.rate
        ]
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        if UIApplication.shared.applicationState == .background && error == nil { return }
        let rate = player.timeControlStatus == .playing ? player.rate : 0
        var state:JSON = ["time":seconds,"rate":rate,"duration":duration,"playing":wantsPlay,"loading":loading,
                         "index":index,"generation":generation,"serial":serial,"id":track["id"] as? String ?? ""]
        state["error"] = error
        state["videoId"] = videoID
        web?.callAsyncJavaScript("window.aftertoneState?.(state)",arguments:["state":state],in:nil,in:.page,completionHandler:nil)
    }
}
