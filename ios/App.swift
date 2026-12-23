import UIKit
import WebKit
import UniformTypeIdentifiers
import AVFoundation

typealias JSON = [String:Any]
let files = FileManager.default
let root = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
enum Problem: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

func engine(_ method: String, _ args: JSON) async throws -> JSONValue {
    try await Task.detached(priority: .userInitiated) {
        let input = String(decoding: try JSONSerialization.data(withJSONObject: args), as: UTF8.self)
        guard let ptr = rustify_call(method,input) else { throw Problem.message("Engine unavailable") }
        defer { rustify_free(ptr) }
        let value = try JSONSerialization.jsonObject(with: Data(String(cString:ptr).utf8), options:.fragmentsAllowed)
        if let obj = value as? JSON, obj["success"] as? Bool == false {
            throw Problem.message("Music service unavailable. Try another track.")
        }
        return JSONValue(value: value)
    }.value
}
struct JSONValue: @unchecked Sendable { let value: Any }

func video(_ track: JSON) async throws -> String {
    if let title = track["title"] as? String, title.lowercased().hasPrefix("one dance"),
       let match = try? await engine("aftertone",["cmd":"match","track":track,"candidates":[]]),
       let original = match.value as? String { return try youtubeID(["id":original]) }
    if let direct = try? youtubeID(track) { return direct }
    guard let key = track["id"] as? String, let title = track["title"] as? String,
          let artist = track["artist"] as? String else { throw Problem.message("Missing song details") }
    // Offline catalogue entries retain their stable catalogue ID.
    for file in try files.contentsOfDirectory(at:root,includingPropertiesForKeys:nil) where file.pathExtension == "song" {
        if let saved = try? JSONSerialization.jsonObject(with:Data(contentsOf:file)) as? JSON,
           saved["id"] as? String == key { return file.deletingPathExtension().lastPathComponent }
    }
    let raw = try await engine("searchYtMusic",["query":artist+" "+title])
    let rows = (raw.value as? JSON)?["tracks"] as? [JSON] ?? []
    let candidates: [JSON] = rows.compactMap { row -> JSON? in
        guard let id = row["video_id"] as? String, let name = row["title"] as? String else { return nil }
        let names = (row["artists"] as? [JSON] ?? []).compactMap { $0["name"] as? String }
        return ["id":"yt:"+id,"title":name,"artist":names.joined(separator:", "),"duration":row["duration_sec"] as? Int ?? 0]
    }
    let match = try await engine("aftertone",["cmd":"match","track":track,"candidates":candidates])
    guard let id = match.value as? String else { throw Problem.message("No matching recording found") }
    return try youtubeID(["id":id])
}
func youtubeID(_ track: JSON) throws -> String {
    guard let id = track["id"] as? String, id.range(of:"^yt:[A-Za-z0-9_-]{11}$",options:.regularExpression) != nil
    else { throw Problem.message("Invalid song") }
    return String(id.dropFirst(3))
}
func source(_ id: String) async throws -> (URL,Int) {
    let file = root.appendingPathComponent(id+".m4a")
    if files.fileExists(atPath:file.path) { return (file,0) }
    let raw = try await engine("resolveInnertubeAudio", ["videoId":id,"prefs":["prefer":"aac"]])
    guard let data = raw.value as? JSON, let string = data["url"] as? String,
          let url = URL(string:string), url.scheme == "https",
          (data["mimeType"] as? String)?.contains("mp4") == true
    else { throw Problem.message("No AAC audio for this song") }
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
}

final class Screen: UIViewController, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, WKNavigationDelegate {
    var web: WKWebView!
    let music = Music()
    var downloads = Set<String>()
    var library: JSON = [:]
    var revision = 1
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
        web.isOpaque = false
        view.backgroundColor = .black
        view.addSubview(web)
        music.attach(web)
        Task {
            _ = try? await engine("initCacheDir",["dir":root.path])
            web.load(URLRequest(url:URL(string:"aftertone://app/index.html")!))
        }
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.absoluteString == "aftertone://app/index.html" ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app",
              let dir = Bundle.main.resourceURL?.appendingPathComponent("dist"),
              !url.pathComponents.contains(".."),
              let data = try? Data(contentsOf:dir.appendingPathComponent(String(url.path.dropFirst())))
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
        case "spotify_search":
            guard let query = a["query"] as? String,
                  let encoded = query.addingPercentEncoding(withAllowedCharacters:.alphanumerics),
                  let url = URL(string:"https://open.spotify.com/search/" + encoded + "/playlists"),
                  await UIApplication.shared.open(url) else { throw Problem.message("Could not open Spotify") }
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
        case "local_tracks":
            return try files.contentsOfDirectory(at:root,includingPropertiesForKeys:nil)
                .filter { $0.pathExtension == "song" && files.fileExists(atPath:$0.deletingPathExtension().appendingPathExtension("m4a").path) }
                .compactMap { try? JSONSerialization.jsonObject(with:Data(contentsOf:$0)) as? JSON }
        case "remove","download":
            let track = a["track"] as? JSON ?? [:]
            let id: String
            if cmd == "remove", let savedID = try? youtubeID(track),
               files.fileExists(atPath:root.appendingPathComponent(savedID+".song").path) {
                id = savedID
            } else {
                id = try await video(track)
            }
            let file = root.appendingPathComponent(id+".m4a")
            let meta = root.appendingPathComponent(id+".song")
            if cmd == "remove" {
                try files.removeItem(at:file)
                try? files.removeItem(at:meta)
                return true
            }
            guard downloads.insert(id).inserted else { throw Problem.message("Already downloading") }
            defer { downloads.remove(id) }
            let (url,size) = try await source(id)
            if !url.isFileURL {
                let (temp,response) = try await URLSession.shared.download(from:url)
                guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                      let bytes = try temp.resourceValues(forKeys:[.fileSizeKey]).fileSize,
                      bytes > 0, size == 0 || bytes == size
                else { throw Problem.message("Incomplete download") }
                let staging = root.appendingPathComponent(id+".partial.m4a")
                try? files.removeItem(at:staging)
                try files.moveItem(at:temp,to:staging)
                defer { try? files.removeItem(at:staging) }
                guard try await AVURLAsset(url:staging).load(.isPlayable) else { throw Problem.message("Invalid audio") }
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
