# Makes a copy of the app for the simulator that a test can ask things (see Touch.swift). Never part of the real app.
# Songs come from serve.mjs, because YouTube refuses GitHub's machines.
import re
p='ios/App.swift'; s=open(p,encoding='utf-8').read()
at=re.search(r"func openSource\([^\n]*\{\n",s); assert at
s=s[:at.end()]+'    if ProcessInfo.processInfo.environment["ASK"] != nil { return ("plain",URL(string:"http://127.0.0.1:8125/plain.m4a?dur=40.0")!,0,nil) }\n'+s[at.end():]
a="        music.attach(web)\n"; assert s.count(a)==1
s=s.replace(a,a+"        listen()\n")
s=s.replace("final class Screen: UIViewController,",r"""import MediaPlayer
extension Screen {
    /// Spotify's search page made in several ways: which of them draws its lists here?
    func variants() async -> String {
        let watch = "window.log=[];addEventListener('error',e=>log.push('error '+(e.message||e.target?.src||e.target?.href)),true);addEventListener('unhandledrejection',e=>log.push('rejected '+e.reason));const f=fetch;window.fetch=(...a)=>f(...a).then(r=>{if(!r.ok)log.push(r.status+' '+r.url.slice(0,90));return r},e=>{log.push(e+' '+String(a[0]?.url??a[0]).slice(0,90));throw e})"
        let url = URL(string:"https://open.spotify.com/search/tulus/playlists")!
        func one(_ name: String,_ rules: Bool,_ x: CGFloat,_ agent: Bool) async -> String {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            config.defaultWebpagePreferences.preferredContentMode = .desktop
            if agent { config.applicationNameForUserAgent = "Version/17.6 Safari/605.1.15" }
            if rules, let list = try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"finder" + (name.hasPrefix("before") ? "2" : "3"),encodedContentRuleList:name.hasPrefix("before") ? Finder.rules.replacingOccurrences(of:"[^/]*\\\\.spotify\\\\.com",with:"nowhere") : Finder.rules) { config.userContentController.add(list) }
            config.userContentController.addUserScript(WKUserScript(source:watch,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            let page = WKWebView(frame:CGRect(x:x,y:0,width:1100,height:900),configuration:config)
            view.insertSubview(page,at:0); page.load(URLRequest(url:url))
            let start = Date(); var after = "never"
            while Date().timeIntervalSince(start) < 25 {
                if let n = try? await page.evaluateJavaScript("document.querySelectorAll('a[href^=\"/playlist/\"]').length") as? Int, n > 0 { after = String(format:"%.1f s, %d",Date().timeIntervalSince(start),n); break }
                try? await Task.sleep(nanoseconds:100_000_000)
            }
            let state = try? await page.evaluateJavaScript("[location.href,document.title,document.visibilityState,navigator.userAgent,document.scripts.length,document.body?.innerText.slice(0,200).replace(/\\s+/g,' '),log.slice(0,8).join(' ; ')].join(' | ')") as? String
            page.removeFromSuperview()
            return "\n        [\(name)] lists: \(after) | \(state ?? "no answer")"
        }
        async let a = one("as in the app",true,-1200,true)
        async let b = one("nothing blocked",false,-1200,true)
        async let c = one("on the screen",true,0,true)
        async let d = one("before: only the page itself",true,-1200,true)
        return await a + b + c + d
    }
    /// Runs what the test writes to ask.js in the page. `LOCK name` instead saves what the lock screen gets.
    func listen() {
        guard let dir = ProcessInfo.processInfo.environment["ASK"] else { return }
        let ask = dir + "/ask.js"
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
                    } else if text == "FIND" { said = await variants()
                    } else {
                        do { said = try await web.callAsyncJavaScript(text,arguments:[:],in:nil,contentWorld:.page) ?? NSNull() } catch { said = "ERROR \(error)" }
                    }
                    let data = (try? JSONSerialization.data(withJSONObject:["said":said])) ?? Data("{\"said\":\"?\"}".utf8)
                    try? data.write(to:URL(fileURLWithPath:dir + "/said.json"),options:.atomic)
                }
                try? await Task.sleep(nanoseconds:20_000_000)
            }
        }
    }
}

final class Screen: UIViewController,""",1)
open(p,'w',encoding='utf-8').write(s)
p='ios/Finder.swift'; s=open(p,encoding='utf-8').read(); assert 'private static let rules' in s; open(p,'w',encoding='utf-8').write(s.replace('private static let rules','static let rules'))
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
