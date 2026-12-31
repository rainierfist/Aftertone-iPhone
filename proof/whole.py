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
