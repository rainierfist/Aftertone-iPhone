import UIKit
import WebKit
import UniformTypeIdentifiers
import AVFoundation
import AVKit

typealias JSON = [String:Any]
let files = FileManager.default
let root = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
enum Problem: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

/// Does work that holds its thread until it is done, on a queue of its own. Swift has only as many threads for tasks as
/// the phone has cores, and while such work held them all, no answer reached the page any more.
func aside<T: Sendable>(_ line: DispatchQueue,_ work: @escaping @Sendable () throws -> T) async throws -> T {
    try await withCheckedThrowingContinuation { done in line.async { done.resume(with:Result(catching:work)) } }
}
private let engineRoom = DispatchQueue(label:"engine",qos:.userInitiated,attributes:.concurrent)
func engine(_ method: String, _ args: JSON) async throws -> JSONValue {
    let input = String(decoding: try JSONSerialization.data(withJSONObject: args), as: UTF8.self)
    return try await aside(engineRoom) {
        guard let ptr = rustify_call(method,input) else { throw Problem.message("Engine unavailable") }
        defer { rustify_free(ptr) }
        let value = try JSONSerialization.jsonObject(with: Data(String(cString:ptr).utf8), options:.fragmentsAllowed)
        if let obj = value as? JSON, obj["success"] as? Bool == false {
            throw Problem.message("Music service unavailable. Try another track.")
        }
        return JSONValue(value: value)
    }
}
private let darkroom = DispatchQueue(label:"faces",qos:.utility) // one photo after another
struct JSONValue: @unchecked Sendable { let value: Any }

func savedVideo(_ track: JSON) throws -> String? {
    guard let key = track["id"] as? String else { return nil }
    if let direct = try? youtubeID(track), files.fileExists(atPath:root.appendingPathComponent(direct+".m4a").path) { return direct }
    for file in try files.contentsOfDirectory(at:root,includingPropertiesForKeys:nil) where file.pathExtension == "song" {
        if let saved = try? JSONSerialization.jsonObject(with:Data(contentsOf:file)) as? JSON,
           saved["id"] as? String == key { return file.deletingPathExtension().lastPathComponent }
    }
    return nil
}

/// Where a song is to be had: the video it is from, or none for the listener's own file, its address and its size.
func playableSource(_ track: JSON, saver: Bool, plain: Bool) async throws -> (String,URL,Int) {
    guard let key = track["id"] as? String, let title = track["title"] as? String,
          let artist = track["artist"] as? String else { throw Problem.message("Missing song details") }
    if key.hasPrefix("file:") {
        if let file = ownFile(key) { return ("",file,0) }
        // One that lies on the PC is looked for like any other song.
        guard key.contains("/") || key.contains("\\") else { throw Problem.message("This file is no longer on your iPhone") }
    }
    var want = track
    want["albumId"] = NSNull()
    want["artistId"] = NSNull()
    if let file = await ownCopy(want) { return ("",file,0) }
    var tried = Set<String>()
    func check(_ id:String) async -> (String,URL,Int)? {
        guard !Task.isCancelled, tried.count < 4, tried.insert(id).inserted else { return nil }
        do {
            let (url,size) = try await source(id,saver:saver,plain:plain)
            // AVPlayer opens the selected stream once. Probing every candidate
            // as an AVURLAsset can download media before playback even starts.
            return Task.isCancelled ? nil : (id,url,size)
        } catch { return nil }
    }
    let verified = (try? await engine("aftertone",["cmd":"verified","track":track]))?.value as? [String] ?? []
    if let saved = try? savedVideo(track), verified.isEmpty || verified.contains(saved),
       let hit = await check(saved) { return hit }
    for id in verified {
        if let hit = await check(id) { return hit }
    }
    if verified.isEmpty, let direct = try? youtubeID(track), let hit = await check(direct) { return hit }
    if key == "yt:4IbRT6Vfl_U" { want["duration"] = 174 }
    for method in ["searchYtMusic","searchYouTube"] {
        try Task.checkCancellation()
        if tried.count >= 4 { break }
        guard let raw = try? await engine(method,["query":artist+" "+title]) else { continue }
        let rows = (raw.value as? JSON)?["tracks"] as? [JSON] ?? raw.value as? [JSON] ?? []
        let candidates: [JSON] = rows.compactMap { row -> JSON? in
            guard let id = (row["video_id"] ?? row["id"]) as? String, let name = row["title"] as? String else { return nil }
            let names = (row["artists"] as? [JSON] ?? []).compactMap { $0["name"] as? String }
            let credit = names.isEmpty ? (row["author"] as? String ?? "") : names.joined(separator:", ")
            return ["id":"yt:"+id,"title":name,"artist":credit,"duration":row["duration_sec"] as? Int ?? 0]
        }
        let matches = try await engine("aftertone",["cmd":"matches","track":want,"candidates":candidates])
        for result in matches.value as? [String] ?? [] {
            if let id = try? youtubeID(["id":result]), let hit = await check(id) { return hit }
        }
    }
    throw Problem.message("No playable matching recording found")
}
// The listener's own photos for playlists, as `/picture/<id>.jpg` in the page.
func pictureFile(_ url: String) -> URL? {
    guard let name = url.components(separatedBy:"/picture/").last, url.contains("/picture/"),
          name.range(of:"^[0-9A-F-]{36}\\.jpg$",options:.regularExpression) != nil else { return nil }
    return root.appendingPathComponent("pictures").appendingPathComponent(name)
}
func youtubeID(_ track: JSON) throws -> String {
    guard let id = track["id"] as? String, id.range(of:"^yt:[A-Za-z0-9_-]{11}$",options:.regularExpression) != nil
    else { throw Problem.message("Invalid song") }
    return String(id.dropFirst(3))
}
/// The same with the song ready to be played or kept: as Opus, or as AAC where that cannot be had.
func openSource(_ track: JSON, saver: Bool) async throws -> (String,URL,Int,Opus?) {
    let (id,url,size) = try await playableSource(track,saver:saver,plain:Opus.refused)
    guard Opus.isOpus(url) else { return (id,url,size,nil) }
    if let opus = try? await Opus(url) { return (id,url,size,opus) }
    try Task.checkCancellation()
    let (other,aac,length) = try await playableSource(track,saver:saver,plain:true)
    return (other,aac,length,nil)
}
func source(_ id: String, saver: Bool, plain: Bool) async throws -> (URL,Int) {
    let file = root.appendingPathComponent(id+".m4a")
    if files.fileExists(atPath:file.path) { return (file,0) }
    // The saver's stream needs about half the data of the best one.
    if saver, let small = try? await stream(id,atMost:80,plain) { return small }
    return try await stream(id,atMost:0,plain)
}
/// Opus keeps the treble that AAC of the same size leaves out: measured, 20 kHz against 16.
private func stream(_ id: String, atMost kbps: Int,_ plain: Bool) async throws -> (URL,Int) {
    let raw = try await engine("resolveInnertubeAudio", ["videoId":id,"prefs":["prefer":plain ? "aac" : "opus","maxKbps":kbps]])
    guard let data = raw.value as? JSON, let string = data["url"] as? String,
          let url = URL(string:string), url.scheme == "https",
          (data["mimeType"] as? String)?.contains("mp4") == true || !plain && Opus.isOpus(url)
    else { throw Problem.message("No audio for this song") }
    return (url,data["contentLength"] as? Int ?? 0)
}

@main
final class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]?) -> Bool {
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = Screen()
        window = w
        w.makeKeyAndVisible()
        return true
    }
    /// The code that the app on the PC shows, opened by the camera. The page asks whether to go along with it.
    func application(_ app: UIApplication,open url: URL,options: [UIApplication.OpenURLOptionsKey:Any] = [:]) -> Bool {
        guard url.scheme == "aftertone", url.host == "pair", let screen = window?.rootViewController as? Screen else { return false }
        screen.invited = url.absoluteString
        screen.web?.evaluateJavaScript("dispatchEvent(new Event('invited'))")
        return true
    }
}

final class Screen: UIViewController, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, WKNavigationDelegate {
    var web: WKWebView!
    let music = Music()
    let chooser = Chooser()
    let finder = Finder()
    var downloads = Set<String>()
    var invited = "" // the code of a PC, until the page has asked about it
    var library: JSON = [:]
    var revision = 1
    var place = "null" // where the page was, as it last said
    var gone = false // iOS ended the page while the app was in the background
    let db = root.appendingPathComponent("library.json")
    override func viewDidLoad() {
        super.viewDidLoad()
        do {
            try files.createDirectory(at:root,withIntermediateDirectories:true)
            if files.fileExists(atPath:db.path) {
                library = try JSONSerialization.jsonObject(with:Data(contentsOf:db)) as? JSON ?? [:]
            }
        } catch { NSLog("Library read failed: %@",error.localizedDescription) }
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(self,forURLScheme:"aftertone")
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"aftertone")
        web = WKWebView(frame:view.bounds,configuration:config)
        web.navigationDelegate = self
        web.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        web.scrollView.contentInsetAdjustmentBehavior = .never
        // Lists scroll inside the page. The page itself stays put, also after the keyboard has pushed it up.
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        NotificationCenter.default.addObserver(self,selector:#selector(settle),name:UIResponder.keyboardDidHideNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(back),name:UIApplication.willEnterForegroundNotification,object:nil)
        web.isOpaque = false
        view.backgroundColor = .black
        view.addSubview(web)
        music.attach(web)
        Task {
            _ = try? await engine("initCacheDir",["dir":root.path])
            open()
        }
    }
    private func open() { web.load(URLRequest(url:URL(string:"aftertone://app/index.html")!)) }
    // iOS ends the page when memory runs short, most of all in the background, while the song goes on. The page
    // starts anew and picks up the song and its place through "resume".
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if UIApplication.shared.applicationState == .background { gone = true } else { open() }
    }
    @objc private func back() { if gone { gone = false; open() } }
    @objc private func settle() { web.scrollView.setContentOffset(.zero,animated:false) }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.absoluteString == "aftertone://app/index.html" ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app",
              let dir = Bundle.main.resourceURL?.appendingPathComponent("dist"),
              !url.pathComponents.contains(".."),
              let data = try? Data(contentsOf:pictureFile(url.path) ?? dir.appendingPathComponent(String(url.path.dropFirst())))
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        let mime = ["js":"text/javascript","css":"text/css","html":"text/html","woff2":"font/woff2","webp":"image/webp"][url.pathExtension] ?? UTType(filenameExtension:url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(URLResponse(url:url,mimeType:mime,expectedContentLength:data.count,textEncodingName:nil))
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "aftertone",
              let input = message.body as? String,
              let obj = try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? JSON,
              let cmd = obj["cmd"] as? String, let args = obj["args"] as? JSON
        else { replyHandler(nil,"Invalid request"); return }
        Task {
            do { let result = try await call(cmd,args); replyHandler(result,nil) }
            catch { replyHandler(nil,error.localizedDescription) }
        }
    }
    func call(_ cmd:String,_ a:JSON) async throws -> Any {
        switch cmd {
        case "expiry":
            guard let url = Bundle.main.url(forResource:"embedded",withExtension:"mobileprovision"),
                  let bytes = try? Data(contentsOf:url),
                  let start = bytes.range(of:Data("<?xml".utf8)),
                  let end = bytes.range(of:Data("</plist>".utf8),in:start.lowerBound..<bytes.endIndex),
                  let plist = try? PropertyListSerialization.propertyList(from:bytes.subdata(in:start.lowerBound..<end.upperBound),options:[],format:nil) as? JSON,
                  let date = plist["ExpirationDate"] as? Date else { return NSNull() }
            return date.timeIntervalSince1970 * 1000
        case "sidestore","refresh":
            let link = cmd == "refresh" ? "shortcuts://run-shortcut?name=Refresh%20Aftertone" : "sidestore://"
            guard let url = URL(string:link), await UIApplication.shared.open(url) else {
                throw Problem.message("Open SideStore manually and tap My Apps.")
            }
            return true
        case "aftertone","searchYtMusic","searchYouTube","getYtmHome","getYtmAlbum","getYtmPlaylist":
            return try await engine(cmd,a).value
        case "playlists":
            let found = await finder.find(a["query"] as? String ?? "",kind:"playlists",yields:a["yields"] as? Bool ?? false,beside:view)
            if found.isEmpty { return found }
            return try await engine("aftertone",["cmd":"spotify_lists","found":found]).value
        case "official_ready":
            if !music.saves { finder.ready(beside:view) }
            return true
        case "official","official_cards","official_songs","official_releases","official_videos":
            let kind = ["official":"tracks","official_cards":"all","official_songs":"songs","official_videos":"videos"][cmd] ?? "releases"
            let later = a["later"] as? Bool ?? ["songs","releases","videos"].contains(kind)
            // The rest of a list comes from the page that is open already.
            if music.saves || (later && music.costly && kind != "songs") { return [] as [JSON] } // the page would cost more than the songs' names are worth there
            return await finder.find((a["query"] ?? a["id"]) as? String ?? "",kind:kind,yields:kind != "all" || a["yields"] as? Bool ?? false,later:later,beside:view)
        case "network":
            return ["costly":music.costly || music.saves] as JSON
        case "faces":
            let photo = Data(base64Encoded:a["data"] as? String ?? "") ?? Data()
            let found = try await aside(darkroom) { try faces(in:photo) }
            return ["hair":1.2,"faces":found] as JSON // Apple draws the box from brow to chin
        case "place":
            place = a["place"] as? String ?? "null"
            return true
        case "resume":
            return ["place":place,"song":music.now ?? NSNull()] as JSON
        case "watch":
            let id = try youtubeID(["id":"yt:"+(a["videoId"] as? String ?? "")])
            guard let found = try await engine("resolveInnertubeVideo",["videoId":id]).value as? JSON,
                  let text = found["url"] as? String, let url = URL(string:text), url.scheme == "https"
            else { throw Problem.message("This video can't be shown here.") }
            // Shown once it can play, so that a refused one leaves the song and the page as they are.
            let item = AVPlayerItem(url:url)
            func most(_ key:String) -> CGSize { let p = a[key] as? Double ?? 2160; return CGSize(width:(p * 16 / 9).rounded(.up) + 1,height:p) } // 480 lines are 854 wide, a little more than 16 to 9
            item.preferredMaximumResolution = most("wifi")
            item.preferredMaximumResolutionForExpensiveNetworks = most("cellular")
            let video = AVPlayer(playerItem:item)
            for _ in 0..<80 where video.currentItem?.status == .unknown { try await Task.sleep(nanoseconds:100_000_000) }
            guard video.currentItem?.status == .readyToPlay else { throw Problem.message("This video can't be shown here.") }
            music.rest()
            let film = AVPlayerViewController()
            film.updatesNowPlayingInfoCenter = false // the song keeps its place on the lock screen
            film.player = video
            present(film,animated:true) { video.play() }
            return true
        case "ahead":
            music.guess(a["tracks"] as? [JSON] ?? [])
            return true
        case "library":
            if a["since"] as? Int == revision { return ["rev":revision] }
            return ["rev":revision,"library":library] as JSON
        case "save":
            let next = library.merging(a["changes"] as? JSON ?? [:]) { _,new in new }
            try JSONSerialization.data(withJSONObject:next).write(to:db,options:.atomic)
            library = next
            revision += 1
            return ["rev":revision]
        case "invited":
            defer { invited = "" }
            return invited
        case "pc":
            return try await askPC(a)
        case "photo":
            guard let file = pictureFile(a["url"] as? String ?? "") else { return "" }
            return (try? Data(contentsOf:file).base64EncodedString()) ?? ""
        case "picture":
            var url = ""
            if let text = a["data"] as? String, !text.isEmpty {
                guard let bytes = Data(base64Encoded:text), bytes.starts(with:[0xff,0xd8]) else { throw Problem.message("That is not a photo") }
                url = "/picture/" + UUID().uuidString + ".jpg"
                let file = pictureFile(url)!
                try files.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
                try bytes.write(to:file,options:.atomic)
            }
            if let old = pictureFile(a["old"] as? String ?? "") { try? files.removeItem(at:old) }
            return url
        case "local_tracks":
            return try files.contentsOfDirectory(at:root,includingPropertiesForKeys:nil)
                .filter { $0.pathExtension == "song" && files.fileExists(atPath:$0.deletingPathExtension().appendingPathExtension("m4a").path) }
                .compactMap { try? JSONSerialization.jsonObject(with:Data(contentsOf:$0)) as? JSON } + ownSongs()
        case "add_files":
            var refused: [String] = []
            let chosen = await chooser.choose(on:self)
            for url in chosen {
                do { try await keepOwn(url) } catch { refused.append(error.localizedDescription) }
            }
            music.ahead.forgetAll() // a song found elsewhere may now be here
            return ["added":chosen.count - refused.count,"refused":refused.first ?? ""] as JSON
        case "remove","download":
            let track = a["track"] as? JSON ?? [:]
            defer { music.forget(track) } // where it is changes with this
            if cmd == "remove", let id = track["id"] as? String, id.hasPrefix("file:") {
                try dropOwn(track)
                music.ahead.forgetAll()
                return true
            }
            if cmd == "remove" {
                guard let id = try savedVideo(track) else { throw Problem.message("Download not found") }
                try files.removeItem(at:root.appendingPathComponent(id+".m4a"))
                try? files.removeItem(at:root.appendingPathComponent(id+".song"))
                return true
            }
            let (id,url,size,opus) = try await openSource(track,saver:music.ahead.quality["download"] == "saver")
            if id.isEmpty { throw Problem.message("Your own file of this song is already on this iPhone") }
            let file = root.appendingPathComponent(id+".m4a")
            let meta = root.appendingPathComponent(id+".song")
            guard downloads.insert(id).inserted else { throw Problem.message("Already downloading") }
            defer { downloads.remove(id) }
            if !url.isFileURL {
                let staging = root.appendingPathComponent(id+".partial.m4a")
                try? files.removeItem(at:staging)
                defer { try? files.removeItem(at:staging) }
                if let opus {
                    try await opus.whole().write(to:staging)
                } else {
                    let (temp,response) = try await URLSession.shared.download(from:url)
                    guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                          let bytes = try temp.resourceValues(forKeys:[.fileSizeKey]).fileSize,
                          bytes > 0, size == 0 || bytes == size
                    else { throw Problem.message("Incomplete download") }
                    try files.moveItem(at:temp,to:staging)
                }
                guard try await AVURLAsset(url:staging).load(.isPlayable) else {
                    if opus != nil { Opus.refused = true } // the next try takes AAC
                    throw Problem.message("Invalid audio")
                }
                try files.moveItem(at:staging,to:file)
                var saved = file
                var values = URLResourceValues()
                values.isExcludedFromBackup = true
                try? saved.setResourceValues(values)
            }
            try JSONSerialization.data(withJSONObject:track).write(to:meta,options:.atomic)
            return true
        case "lyrics":
            var url = URLComponents(string:"https://lrclib.net/api/get")!
            url.queryItems = [URLQueryItem(name:"track_name",value:a["title"] as? String),URLQueryItem(name:"artist_name",value:a["artist"] as? String)]
            let (data,_) = try await URLSession.shared.data(from:url.url!)
            return (try JSONSerialization.jsonObject(with:data) as? JSON)?["syncedLyrics"] as? String ?? ""
        default: try music.command(cmd,a); return true
        }
    }
}
