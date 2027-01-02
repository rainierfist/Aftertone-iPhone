# Makes a copy of the app for the simulator that a test can ask things (see Touch.swift). Never part of the real app.
# Songs come from serve.mjs, because YouTube refuses GitHub's machines.
import re
p='ios/App.swift'; s=open(p,encoding='utf-8').read()
at=re.search(r"func openSource\([^\n]*\{\n",s); assert at
s=s[:at.end()]+'    if ProcessInfo.processInfo.environment["ASK"] != nil { return ("plain",URL(string:"http://127.0.0.1:8125/plain.m4a?dur=40.0")!,0,nil) }\n'+s[at.end():]
p2='ios/Music.swift'; m=open(p2,encoding='utf-8').read(); a='    private let player = AVPlayer()'; assert m.count(a)==1
open(p2,'w',encoding='utf-8').write(m.replace(a,a.replace('private ','')))
# The film likewise, and what its player shows of it.
a='let url = URL(string:text), url.scheme == "https"'; assert s.count(a)==1
s=s.replace(a,'let url = URL(string:ProcessInfo.processInfo.environment["ASK"] != nil ? "http://127.0.0.1:8125/film/film.m3u8" : text)')
a='guard let found = try await engine("resolveInnertubeVideo",["videoId":id]).value as? JSON,'; assert s.count(a)==1
s=s.replace(a,'guard let found = ProcessInfo.processInfo.environment["ASK"] != nil ? ["url":"https://" + id] as JSON : try await engine("resolveInnertubeVideo",["videoId":id]).value as? JSON,')
a="        music.attach(web)\n"; assert s.count(a)==1
s=s.replace(a,a+"        listen()\n")
s=s.replace("final class Screen: UIViewController,",r"""import MediaPlayer
extension Screen {
    /// Runs what the test writes to ask.js in the page. `LOCK name` instead saves what the lock screen gets.
    func listen() {
        guard let dir = ProcessInfo.processInfo.environment["ASK"] else { return }
        let ask = dir + "/ask.js"
        // A sign of life every half second, so that whole.yml sees when the app hangs.
        Timer.scheduledTimer(withTimeInterval:0.5,repeats:true) { _ in try? Data("\(ProcessInfo.processInfo.processIdentifier)".utf8).write(to:URL(fileURLWithPath:dir + "/alive")) }
        Task { @MainActor in
            while true {
                if let text = try? String(contentsOfFile:ask,encoding:.utf8) {
                    try? files.removeItem(atPath:ask)
                    var said: Any = NSNull()
                    if text.hasPrefix("LOCK ") {
                        let info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:], art = info[MPMediaItemPropertyArtwork] as? MPMediaItemArtwork
                        // The lock screen asks on a thread of its own.
                        let image = await Task.detached { art?.image(at:CGSize(width:600,height:600)) }.value
                        try? image?.pngData()?.write(to:URL(fileURLWithPath:dir + "/" + text.dropFirst(5) + ".png"))
                        said = ["title":info[MPMediaItemPropertyTitle] ?? "","rate":info[MPNowPlayingInfoPropertyPlaybackRate] ?? 0,"art":image.map { "\($0.size.width)x\($0.size.height)" } ?? "none"]
                    } else if text == "FILM" {
                        let film = presentedViewController as? AVPlayerViewController, item = film?.player?.currentItem
                        said = ["open":film != nil,"tall":Double(item?.presentationSize.height ?? 0),"at":film?.player?.currentTime().seconds ?? -1,"rate":film?.player?.rate ?? 0]
                    } else if text == "SONG" {
                        let p = music.player, item = p.currentItem
                        said = ["at":p.currentTime().seconds.isFinite ? p.currentTime().seconds : -1,"state":p.timeControlStatus.rawValue,"rate":p.rate,"waits":p.reasonForWaitingToPlay?.rawValue ?? "","full":item?.isPlaybackBufferFull ?? false,"likely":item?.isPlaybackLikelyToKeepUp ?? false,
                            "loaded":(item?.loadedTimeRanges ?? []).map { "\($0.timeRangeValue.start.seconds)-\($0.timeRangeValue.end.seconds)" }.joined(separator:" "),"error":item?.error?.localizedDescription ?? ""]
                    } else if text == "SHUT" { dismiss(animated:false); said = 1
                    } else if text == "FINDER" { said = await finder.state()
                    } else if text == "TRY" { said = await finder.tries(beside:view)
                    } else if text == "NET" {
                        // How hosts answer over the connections the app kept, and over new ones.
                        var all: [String] = []
                        for kept in [true,false] {
                            for host in ["open.spotify.com","i.scdn.co","cdn-images.dzcdn.net","www.apple.com"] {
                                let session = kept ? URLSession.shared : URLSession(configuration:.ephemeral), t = Date()
                                do {
                                    let (_,r) = try await session.data(for:URLRequest(url:URL(string:"https://" + host + "/robots.txt")!,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:6))
                                    all.append("\(host) \((r as? HTTPURLResponse)?.statusCode ?? 0) \(Int(Date().timeIntervalSince(t) * 1000)) ms")
                                } catch { all.append("\(host) \((error as NSError).code) \(Int(Date().timeIntervalSince(t) * 1000)) ms") }
                            }
                            if kept { all.append("new:") }
                        }
                        said = all.joined(separator:", ")
                    } else {
                        do { said = try await web.callAsyncJavaScript(text,arguments:[:],in:nil,contentWorld:.page) ?? NSNull() } catch { said = "ERROR \(error)" }
                    }
                    // A number that is none ends the whole app here, past any `try`.
                    let whole = ["said":said], data = (JSONSerialization.isValidJSONObject(whole) ? try? JSONSerialization.data(withJSONObject:whole) : nil) ?? Data("{\"said\":\"?\"}".utf8)
                    try? data.write(to:URL(fileURLWithPath:dir + "/said.json"),options:.atomic)
                }
                try? await Task.sleep(nanoseconds:20_000_000)
            }
        }
    }
}

final class Screen: UIViewController,""",1)
open(p,'w',encoding='utf-8').write(s)
p='ios/Finder.swift'; s=open(p,encoding='utf-8').read()
a="        view.insertSubview(page,at:0)\n"; assert s.count(a)==1
s=s.replace(a,r"""        config.userContentController.addUserScript(WKUserScript(source:"window.log=[];addEventListener('error',e=>log.push('error '+(e.message||e.target?.src||e.target?.href)),true);addEventListener('unhandledrejection',e=>log.push('rejected '+e.reason));const f=fetch;window.fetch=(...a)=>f(...a).then(r=>{const h=r.url.split('?')[0].slice(8,80);log.push(r.status+' '+h);return r},e=>{log.push(e+' '+String(a[0]?.url??a[0]).slice(8,80));throw e})",injectionTime:.atDocumentStart,forMainFrameOnly:true))
"""+a)
s+=r"""
/// Opens the site in different ways and tells how far each gets.
final class Watch: NSObject, WKNavigationDelegate {
    var said: [String] = [], done = false
    let began = Date()
    func note(_ s: String,_ last: Bool = false) { said.append("\(s) \(Int(Date().timeIntervalSince(began) * 1000))"); if last { done = true } }
    var apps = true
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler: @escaping (WKNavigationActionPolicy)->Void) { note("asked"); decisionHandler(apps ? .allow : WKNavigationActionPolicy(rawValue:WKNavigationActionPolicy.allow.rawValue + 2)!) }
    func webView(_ webView: WKWebView,didStartProvisionalNavigation navigation: WKNavigation!) { note("began") }
    func webView(_ webView: WKWebView,didCommit navigation: WKNavigation!) { note("came",true) }
    func webView(_ webView: WKWebView,didFailProvisionalNavigation navigation: WKNavigation!,withError error: Error) { note("failed \((error as NSError).code)",true) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { note("ended",true) }
}
extension Finder {
    func tries(beside view: UIView) async -> String {
        var all: [String] = []
        for name in ["plain","plain, no apps","all of it, no apps"] {
            let config = WKWebViewConfiguration(), watch = Watch(), kind = String(name.split(separator:",")[0])
            watch.apps = !name.hasSuffix("no apps")
            if kind != "kept" { config.websiteDataStore = .nonPersistent() }
            if kind == "desktop" || kind == "all of it" { config.defaultWebpagePreferences.preferredContentMode = .desktop }
            if kind == "trusting" { config.preferences.isFraudulentWebsiteWarningEnabled = false }
            if kind == "rules" || kind == "all of it", let rules = try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"finder",encodedContentRuleList:Finder.rules) { config.userContentController.add(rules) }
            let page = WKWebView(frame:CGRect(x:kind == "in sight" ? 0 : -1200,y:0,width:1100,height:900),configuration:config)
            if kind == "agent" || kind == "all of it" { page.customUserAgent = Finder.desktop }
            page.navigationDelegate = watch
            view.insertSubview(page,at:0)
            page.load(URLRequest(url:URL(string:kind == "apple" ? "https://www.apple.com/robots.txt" : "https://open.spotify.com/search/" + (kind == "kept" ? "" : "tulus/tracks"))!))
            while !watch.done && Date().timeIntervalSince(watch.began) < 7 { try? await Task.sleep(nanoseconds:50_000_000) }
            all.append("\(name): " + watch.said.joined(separator:", ") + (watch.done ? "" : ", then nothing, loading \(page.isLoading) \(Int(page.estimatedProgress * 100))%"))
            page.navigationDelegate = nil; page.stopLoading(); page.removeFromSuperview()
        }
        return all.joined(separator:"\n        ")
    }
}
"""
s=s.replace("private static let rules","static let rules")
a="    private func close() {\n"; assert s.count(a)==1
s=s.replace(a,r"""    /// What the page looks like when it finds nothing.
    func state() async -> String {
        guard let page else { return "no page" }
        return (try? await page.evaluateJavaScript("[location.href,document.title,document.readyState,document.visibilityState,'asked '+window.asked,'turn '+window.turn,'pool '+window.pool?.size,'links '+document.querySelectorAll('a[href^=\"/playlist/\"]').length,document.scripts.length+' scripts',(document.body?.innerText??'').replace(/\\s+/g,' ').slice(0,500),(window.log??[]).join(' ; ')].join(' | ')") as? String).map { (came ? "came, " : "nothing came, ") + $0 } ?? "it does not answer, loading \(page.isLoading), \(page.url?.absoluteString ?? "no address")"
    }
"""+a)
a="                fresh = true\n"; assert s.count(a)==1
s=s.replace(a,a+"                gone += \"\\n        a fresh connection for \" + query\n")
a="        if Date().timeIntervalSince(start) >= 15 { close() }"; assert s.count(a)==1
s=s.replace(a,"        if Date().timeIntervalSince(start) >= 15 { gone += \"\\n        after 15 s: \" + (await state()); close() }")
s=s.replace("        guard let page else { return \"no page\" }","        guard let page else { return \"no page\" + gone }").replace("    private var turn = 0, waiting = 0\n","    private var turn = 0, waiting = 0, gone = \"\"\n")
open(p,'w',encoding='utf-8').write(s)
# What the engine and the face finder are busy with, and for how long.
p='ios/App.swift'; s=open(p,encoding='utf-8').read()
s=s.replace("private let engineRoom",'''func note(_ t: String) { if let d = ProcessInfo.processInfo.environment["ASK"] { let f = open(d + "/engine.txt",O_WRONLY|O_CREAT|O_APPEND,0o644); let l = t + "\\n"; _ = l.withCString { write(f,$0,strlen($0)) }; Darwin.close(f) } }
func timed<T>(_ mark: String,_ work: () throws -> T) rethrows -> T { let since = Date(); note("> \\(since) " + mark); defer { note("< \\(Int(Date().timeIntervalSince(since) * 1000)) ms " + mark) }; return try work() }
private let engineRoom''',1)
s,n=re.subn(r"guard let ptr = rustify_call\(method,input\) else",'guard let ptr = timed(method + " " + input.prefix(110),{ rustify_call(method,input) }) else',s); assert n==1
s,n=re.subn(r"\{ try faces\(in:photo\) \}",'{ try timed("faces \\(photo.count)") { try faces(in:photo) } }',s); assert n==1
open(p,'w',encoding='utf-8').write(s)
p='ios/project.yml'; s=open(p,encoding='utf-8').read()
s=s.replace("target/ios/iosArm64","target/ios/iosSimulatorArm64").replace("        UIUserInterfaceStyle: Dark\n","        UIUserInterfaceStyle: Dark\n        NSAppTransportSecurity: {NSAllowsArbitraryLoads: true}\n")
s=s.rstrip("\n")+"""
  Touch:
    type: bundle.ui-testing
    platform: iOS
    sources: [Touch.swift]
    dependencies: [{target: Aftertone}]
    settings: {base: {GENERATE_INFOPLIST_FILE: YES, PRODUCT_BUNDLE_IDENTIFIER: com.aftertone.touch, SWIFT_VERSION: "5.0"}}
schemes:
  Touch:
    build: {targets: {Aftertone: all, Touch: [test]}}
    test: {targets: [Touch]}
"""
open(p,'w',encoding='utf-8').write(s)
