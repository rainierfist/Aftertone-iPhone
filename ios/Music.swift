import AVFoundation
import AudioToolbox
import MediaToolbox
import MediaPlayer
import WebKit

// Reads audio the player has already decoded. The audio thread skips writes
// when the UI is sampling so it never waits on the visualizer.
private final class BeatMeter {
    private let lock = NSLock()
    private var hits: [[Double]] = [] // when each beat falls in the song, and how hard
    private var found: [[Double]] = []
    private var floor: Float = 0
    private var previous: Float?
    private var bass: Float = 0
    private var sum: Float = 0
    private var count = 0
    private var cooldown = 0
    var floatPCM = false
    let equalizer: Equalizer
    init(_ setting: Equalizer.Setting) { equalizer = Equalizer(setting) }
    private var rate = 44_100.0
    private var window = 882
    private var filter: Float = 0.024
    private var low: [LowPass] = []

    // Two of these keep what lies below 3.5 kHz, the band the desktop listens to. Cymbals would hide the beats.
    private struct LowPass {
        let a: Float, b: Float, c: Float
        var x: Float = 0, y: Float = 0
        init(_ rate: Double, _ q: Double) {
            let w = 2 * Double.pi * 3500 / rate, s = sin(w) / (2 * q)
            a = Float((1 - cos(w)) / 2 / (1 + s))
            b = Float(-2 * cos(w) / (1 + s))
            c = Float((1 - s) / (1 + s))
        }
        mutating func run(_ v: Float) -> Float {
            let out = a * v + x
            x = 2 * a * v - b * out + y
            y = a * v - c * out
            return out
        }
    }

    func prepare(_ rate: Double) {
        self.rate = rate
        window = max(1, Int(rate * 0.02))
        filter = Float(1 - exp(-2 * Double.pi * 175 / rate))
        low = [LowPass(rate, 0.541), LowPass(rate, 1.307)]
    }

    func capture(_ left: UnsafePointer<Float>, _ right: UnsafePointer<Float>, frames: Int, stride: Int, start: Double) {
        guard low.count == 2 else { return }
        for frame in 0..<frames {
            let once = low[0].run((left[frame * stride] + right[frame * stride]) / 2)
            let sample = low[1].run(once)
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
                found.append([start + Double(frame - window) / rate, Double(min(1, 0.32 + (rise - threshold) * 1.6))])
            }
            if !found.isEmpty, lock.try() {
                hits += found
                found.removeAll(keepingCapacity: true)
                lock.unlock()
            }
            floor += (min(rise, 0.7) - floor) * 0.055
            previous = level
            sum = 0
            count = 0
        }
    }

    func take() -> [[Double]] {
        lock.lock()
        defer { hits.removeAll(); lock.unlock() }
        return hits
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
                if desc.mSampleRate > 0 { meter.prepare(desc.mSampleRate); meter.equalizer.prepare(desc.mSampleRate) }
            },
            unprepare: nil,
            process: { tap, frames, _, buffers, framesOut, flagsOut in
                var range = CMTimeRange.invalid
                guard MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, flagsOut, &range, framesOut) == noErr else { return }
                let meter = Unmanaged<BeatMeter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue()
                guard meter.floatPCM, framesOut.pointee > 0 else { return }
                let list = UnsafeMutableAudioBufferListPointer(buffers)
                guard let first = list.first, let data = first.mData else { return }
                let left = data.assumingMemoryBound(to: Float.self)
                let channels = Int(first.mNumberChannels)
                guard channels > 0 else { return }
                // Both sides of a stereo song: woven into one buffer, or each in its own.
                var right = left
                if channels > 1 { right = left + 1 }
                else if list.count > 1, let other = list[1].mData { right = other.assumingMemoryBound(to: Float.self) }
                let count = min(Int(first.mDataByteSize) / MemoryLayout<Float>.size / channels, framesOut.pointee)
                let start = range.start.isNumeric ? range.start.seconds : 0
                meter.capture(left, right, frames: count, stride: channels, start: start)
                meter.equalizer.run(list, left, right, frames: count, stride: channels, start: start)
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

/// A song's cover, from the listener's own photos or from its address, which names the size. A connection that hangs is
/// given up soon, and `again` does not go through it once more.
private func picture(_ track: JSON,_ px: Int,again: Bool) async -> UIImage? {
    var url = track["art"] as? String ?? ""
    if url.isEmpty, let id = track["id"] as? String, id.hasPrefix("sp:") {
        url = (try? await engine("aftertone",["cmd":"spotify_art","id":String(id.dropFirst(3))]))?.value as? String ?? ""
    }
    if let file = pictureFile(url) { return UIImage(contentsOfFile:file.path) }
    for (size,wanted) in [("/\\d+x\\d+(-|bb)","/\(px)x\(px)$1"),("=w\\d+-h\\d+","=w\(px)-h\(px)"),
                          ("^(https://i\\d?\\.ytimg\\.com/vi)(_webp)?/([\\w-]{11})/.*","$1/$3/mq2.jpg")] { // out of the film, not the stamped one
        url = url.replacingOccurrences(of:size,with:wanted,options:.regularExpression)
    }
    let session = again ? URLSession(configuration:.ephemeral) : .shared
    defer { if again { session.finishTasksAndInvalidate() } }
    guard let place = URL(string:url), place.scheme == "https",
          let (data,_) = try? await session.data(for:URLRequest(url:place,timeoutInterval:8)) else { return nil }
    return UIImage(data:data)
}
/// Out here because the lock screen asks for the picture on a thread of its own.
private func artwork(_ image: UIImage) -> MPMediaItemArtwork { MPMediaItemArtwork(boundsSize:image.size) { _ in image } }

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
    private var tone = Equalizer.Setting()
    private var sound: JSON? // what the song playing is made of
    private var cover: (song: String,from: String,art: MPMediaItemArtwork?)? // for the lock screen
    let ahead = Ahead { track,saver in
        let (video,url,_,opus) = try await openSource(track,saver:saver)
        if let opus { return (video,url,opus.seconds,opus) }
        return (video,url,await songLength(url),nil)
    }
    private var opus: Opus? // the song playing, when it comes in pieces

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
        opus?.heard = seconds
        let hits = meter?.take() ?? []
        if !hits.isEmpty, UIApplication.shared.applicationState == .active {
            web?.callAsyncJavaScript("window.aftertoneBeat?.(serial, hits)",
                                     arguments:["serial":serial,"hits":hits],in:nil,in:.page,completionHandler:nil)
        }
        if tone.watch, let heard = meter?.equalizer.take(), !heard.isEmpty, UIApplication.shared.applicationState == .active {
            web?.callAsyncJavaScript("window.aftertoneLevels?.(serial, heard)",
                                     arguments:["serial":serial,"heard":heard],in:nil,in:.page,completionHandler:nil)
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
            if cmd == "start" { open(i) } else { lookAhead(); publish() }
        case "toggle": setPlaying(!wantsPlay)
        case "sound":
            guard let gains = args["gains"] as? [Double], gains.count == 10 else { throw Problem.message("Invalid equalizer") }
            tone = Equalizer.Setting(gains:gains.map { max(-20,min(12,$0)) },quiet:max(-40,min(0,args["quiet"] as? Double ?? 0)),
                                     watch:args["watch"] as? Bool ?? false)
            meter?.equalizer.set(tone)
            if let quality = args["quality"] as? [String:String], quality != ahead.quality {
                ahead.quality = quality
                lookAhead()
            }
        case "seek": seek(args["time"] as? Double ?? 0)
        default: throw Problem.message("Unknown command")
        }
    }
    private func seek(_ t:Double) {
        let target = effectiveEnd.map { min(t, $0 - 0.2) } ?? t // so the end is always played into
        opus?.heard = target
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
    /// What a page that starts anew needs to go on with the song.
    var now: JSON? {
        guard queue.indices.contains(index) else { return nil }
        return ["queue":queue,"index":index,"generation":generation,"repeat":mode]
    }
    /// A video has the sound for itself.
    func rest() {
        if wantsPlay { setPlaying(false) }
        try? AVAudioSession.sharedInstance().setCategory(.playback,mode:.default)
        try? AVAudioSession.sharedInstance().setActive(true)
    }
    func guess(_ tracks:[JSON]) { if !loading { ahead.guess(tracks) } }
    func forget(_ track:JSON) { ahead.forget(track) }
    var costly: Bool { ahead.costly }
    var saves: Bool { ahead.saver } // "Data saver" is chosen for the network in use
    /// The next song is found while this one plays, with its first seconds, so it follows at once.
    private func lookAhead() {
        guard !loading, mode != "one", let next = index+1 < queue.count ? queue[index+1] : mode == "all" ? queue.first : nil else { return }
        let search = ahead.find(next)
        Task { (try? await search.value)?.opus?.warm() }
    }
    private func open(_ i:Int, again:Bool = false) {
        guard queue.indices.contains(i) else { return }
        serial += 1
        let token = serial
        index = i
        if let boundary { player.removeTimeObserver(boundary) }
        boundary = nil
        effectiveEnd = nil
        meter = nil
        sound = nil
        status = nil
        if let end { NotificationCenter.default.removeObserver(end) }
        if let failure { NotificationCenter.default.removeObserver(failure) }
        player.pause()
        player.replaceCurrentItem(with:nil)
        videoID = ""
        loading = true
        if !again { wantsPlay = true }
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
                let search = ahead.find(track)
                let place = try await withTaskCancellationHandler { try await search.value } onCancel: { search.cancel() }
                guard token == serial else { return }
                videoID = place.video
                if opus !== place.opus { opus?.close() }
                opus = place.opus
                opus?.heard = 0
                opus?.warm()
                let item = opus?.item() ?? AVPlayerItem(url:place.url)
                if let length = place.length { stopAt(length,item,token) }
                let beat = BeatMeter(tone)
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
                        if item.status == .failed {
                            // Every byte arrived and it still failed: Opus itself is refused, so on with AAC.
                            let unplayable = self.opus.map { !$0.lost } ?? false
                            if unplayable { self.refuse(i); return }
                            if again { self.fail("Audio unavailable. Try another song."); return }
                            self.ahead.forget(track) // an address found earlier can have gone stale, as after leaving Wi-Fi
                            self.open(i,again:true)
                        }
                        if item.status == .readyToPlay {
                            self.loading = false
                            if self.wantsPlay { self.player.playImmediately(atRate:1) } // with what is there, not after a longer stretch
                            self.publish()
                            self.lookAhead()
                        }
                    }
                }
                player.replaceCurrentItem(with:item)
                Task {
                    guard let tracks = try? await item.asset.loadTracks(withMediaType: .audio),
                          let first = tracks.first, self.serial == token, self.player.currentItem === item else { return }
                    // Without the decoder it would not fail but play silence.
                    if self.opus != nil, (try? await first.load(.isDecodable)) == false, self.serial == token { self.refuse(i); return }
                    item.audioMix = beat.mix(for: first)
                    var made = await describe(first)
                    guard self.serial == token else { return }
                    if let opus = self.opus { made?["kbps"] = opus.kbps } // as it was sent, without what fills it up
                    self.sound = made
                }
                if wantsPlay { player.play() }
            } catch { if token == serial { fail(error.localizedDescription) } }
        }
    }
    /// This iPhone does not play Opus after all: on with AAC.
    private func refuse(_ i: Int) {
        Opus.refused = true
        ahead.forgetAll()
        open(i,again:true)
    }
    private func finish(_ token: Int) {
        guard token == serial, wantsPlay else { return }
        next(true)
    }

    private func stopAt(_ length: Double,_ item: AVPlayerItem,_ token: Int) {
        effectiveEnd = length
        let stop = CMTime(seconds:length,preferredTimescale:600)
        item.forwardPlaybackEndTime = stop
        boundary = player.addBoundaryTimeObserver(forTimes:[NSValue(time:stop)],queue:.main) { [weak self] in
            Task { @MainActor in self?.finish(token) }
        }
    }
    private func fail(_ reason:String) {
        loading = false
        wantsPlay = false
        ahead.forget(queue[index])
        player.pause()
        player.replaceCurrentItem(with:nil)
        publish(reason)
    }
    /// The cover of the song playing is fetched once. One that does not come is asked for again a little later.
    /// While a better one is on its way the first stays.
    private func fetchCover(_ id: String,_ from: String,_ track: JSON) {
        cover = (id,from,cover?.song == id ? cover?.art : nil)
        Task {
            for wait: UInt64 in [0,3,10,30] {
                try? await Task.sleep(nanoseconds:wait * 1_000_000_000)
                guard cover?.song == id, cover?.from == from else { return }
                let image = await picture(track,ahead.saver ? 400 : 800,again:wait > 0)
                guard cover?.song == id, cover?.from == from else { return }
                if let image {
                    cover = (id,from,artwork(image))
                    MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPMediaItemPropertyArtwork] = cover?.art
                    return
                }
            }
        }
    }
    private func publish(_ error:String? = nil) {
        guard queue.indices.contains(index) else { return }
        let track = queue[index], id = track["id"] as? String ?? "", from = track["art"] as? String ?? ""
        if cover?.song != id || cover?.from != from { fetchCover(id,from,track) }
        var info: [String:Any] = [
            MPMediaItemPropertyTitle:track["title"] as? String ?? "",
            MPMediaItemPropertyArtist:track["artist"] as? String ?? "",
            MPMediaItemPropertyAlbumTitle:track["album"] as? String ?? "",
            MPMediaItemPropertyPlaybackDuration:duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime:seconds,
            MPNowPlayingInfoPropertyPlaybackRate:player.rate
        ]
        info[MPMediaItemPropertyArtwork] = cover?.art
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        if UIApplication.shared.applicationState == .background && error == nil { return }
        let rate = player.timeControlStatus == .playing ? player.rate : 0
        var state:JSON = ["time":seconds,"rate":rate,"duration":duration,"playing":wantsPlay,"loading":loading,
                         "index":index,"generation":generation,"serial":serial,"id":id]
        state["error"] = error
        state["videoId"] = videoID
        state["sound"] = sound
        web?.callAsyncJavaScript("window.aftertoneState?.(state)",arguments:["state":state],in:nil,in:.page,completionHandler:nil)
    }
}
