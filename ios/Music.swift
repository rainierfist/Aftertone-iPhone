import AVFoundation
import MediaPlayer
import WebKit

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

    private var seconds: Double {
        let t = player.currentTime().seconds
        return t.isFinite ? t : 0
    }
    private var duration: Double {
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
        clock = player.addPeriodicTimeObserver(forInterval: CMTime(seconds:0.2,preferredTimescale:600),queue:.main) { [weak self] _ in
            Task { @MainActor in self?.publish() }
        }
        NotificationCenter.default.addObserver(self,selector:#selector(interrupt(_:)),name:AVAudioSession.interruptionNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(route(_:)),name:AVAudioSession.routeChangeNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(refresh),name:UIApplication.didBecomeActiveNotification,object:nil)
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
        player.seek(to:CMTime(seconds:max(0,t),preferredTimescale:600))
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
                item.preferredForwardBufferDuration = 4
                item.preferredPeakBitRate = 160_000
                item.canUseNetworkResourcesForLiveStreamingWhilePaused = false
                end = NotificationCenter.default.addObserver(forName:AVPlayerItem.didPlayToEndTimeNotification,object:item,queue:.main) { [weak self] _ in
                    Task { @MainActor in if self?.serial == token { self?.next(true) } }
                }
                failure = NotificationCenter.default.addObserver(forName:AVPlayerItem.failedToPlayToEndTimeNotification,object:item,queue:.main) { [weak self] _ in
                    Task { @MainActor in if self?.serial == token { self?.fail("Playback interrupted. Tap play to retry.") } }
                }
                status = item.observe(\.status,options:[.new]) { [weak self] item,_ in
                    Task { @MainActor in
                        guard let self, self.serial == token else { return }
                        if item.status == .failed { self.fail("Audio unavailable. Try another song.") }
                        if item.status == .readyToPlay { self.loading = false; self.publish() }
                    }
                }
                player.replaceCurrentItem(with:item)
                if wantsPlay { player.play() }
            } catch { if token == serial { fail(error.localizedDescription) } }
        }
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
