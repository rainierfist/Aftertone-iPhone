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
                    } else if text == "FINDER" { said = await finder.state()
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
