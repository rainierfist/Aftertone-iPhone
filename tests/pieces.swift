// The iPhone's player with an Opus song that comes in pieces, in the simulator on GitHub's Mac (see CLAUDE-HANDOFF.md).
// The song is ten seconds of each tone in `tones`, so what is heard says where in the song the player is.
// song.webm, .json, .mp4 (played) and .m4a (saved) come from the test `real_songs` in phone-core/src/opus.rs, plain.m4a is AAC.
import UIKit
import AVFoundation
import WebKit

typealias JSON = [String:Any]
enum Problem: LocalizedError {
    case message(String)
    var errorDescription: String? { switch self { case .message(let text): return text } }
}
struct JSONValue: @unchecked Sendable { let value: Any }

let tones: [Double] = [125,250,500,1000,2000,4000,8000,16000,64,500]
func given(_ name: String) -> Data { try! Data(contentsOf:Bundle.main.url(forResource:name,withExtension:nil)!) }
let webm = given("song.webm"), played = given("song.mp4"), kept = given("song.m4a"), facts = try! JSONSerialization.jsonObject(with:given("song.json")) as! JSON
let saved = files.temporaryDirectory.appendingPathComponent("saved.m4a")
let files = FileManager.default
var broken = false // hands the player a file it cannot play
let lock = NSLock()
var made: [Int] = [] // the pieces repacked so far

/// Stands in for the core: the same answers, worked out beforehand.
func engine(_ method: String,_ args: JSON) async throws -> JSONValue {
    let data = Data(base64Encoded:args["data"] as! String)!
    if args["cmd"] as? String == "opus_head" {
        guard data == webm.prefix(16_384) else { throw Problem.message("wrong first bytes") }
        var song = facts, head = Data(base64Encoded:facts["head"] as! String)!
        if broken { while let at = head.range(of:Data("Opus".utf8)) { head.replaceSubrange(at,with:Data("Nope".utf8)) } }
        song["head"] = head.base64EncodedString()
        return JSONValue(value:song)
    }
    let parts = facts["parts"] as! [[Int]]
    guard let i = parts.firstIndex(where:{ data == webm[$0[0]..<$0[1]] }) else { throw Problem.message("not a piece") }
    if let nth = args["nth"] as? Int {
        guard nth == i + 1, args["packet"] as? Int == parts[i][2], args["size"] as? Int == parts[i][4] else { throw Problem.message("wrong facts") }
        let at = Data(base64Encoded:facts["savedHead"] as! String)!.count + parts[..<i].reduce(0) { $0 + $1[4] }
        return JSONValue(value:kept[at..<at + parts[i][4]].base64EncodedString())
    }
    guard args["count"] as? Int == parts[i][3] else { throw Problem.message("wrong facts") }
    lock.withLock { made.append(i + 1) }
    let even = facts["even"] as! Int, at = Data(base64Encoded:facts["head"] as! String)!.count + parts[i][2] * even
    return JSONValue(value:played[at..<at + parts[i][3] * even].base64EncodedString())
}
func pictureFile(_ url: String) -> URL? { nil }
/// As in App.swift.
func openSource(_ track: JSON, saver: Bool) async throws -> (String,URL,Int,Opus?) {
    let id = track["id"] as! String, server = "http://127.0.0.1:8125/"
    if id == "saved" { return ("",saved,0,nil) }
    if !Opus.refused && id != "plain" { return (id,URL(string:server)!,0,try await Opus(URL(string:server + "song.webm?mime=audio%2Fwebm&song=" + id)!)) }
    return (id,URL(string:server + "plain.m4a?dur=40.0")!,0,nil)
}

@main final class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    let music = Music(), web = WKWebView()
    let out = FileHandle(forWritingAtPath:CommandLine.arguments[1])!
    var failures = 0
    func say(_ s: String) { try? out.write(contentsOf:Data((s + "\n").utf8)) }
    func expect(_ ok: Bool,_ what: String) { say((ok ? "ok      " : "FAILED  ") + what); if !ok { failures += 1 } }

    /// What the page was told last.
    struct Now { var id = "", error = "", time = -1.0, length = -1.0, sounding = false, sound: JSON = [:] }
    func now() async -> Now {
        guard let s = try? await web.evaluateJavaScript("window.now ?? null") as? JSON else { return Now() }
        func number(_ key: String) -> Double { (s[key] as? NSNumber)?.doubleValue ?? -1 }
        return Now(id:s["id"] as? String ?? "",error:s["error"] as? String ?? "",time:number("time"),length:number("duration"),
                   sounding:number("rate") == 1 && number("time") > 0.05,sound:s["sound"] as? JSON ?? [:])
    }
    /// Waits until it is so, and says how long that took.
    func wait(_ limit: Double,_ so: (Now) -> Bool) async -> Double? {
        let start = Date()
        while Date().timeIntervalSince(start) < limit {
            if so(await now()) { return Date().timeIntervalSince(start) }
            try? await Task.sleep(nanoseconds:50_000_000)
        }
        return nil
    }
    /// The tone that is loudest now, out of the sound itself after the equalizer.
    func tone() async -> Double {
        _ = try? await web.evaluateJavaScript("window.heard = null")
        try? await Task.sleep(nanoseconds:900_000_000)
        guard let row = try? await web.evaluateJavaScript("window.heard") as? [Double], row.count == 11 else { return 0 }
        let loud = row.dropFirst().enumerated().max { $0.element < $1.element }!
        return loud.element > -40 ? Equalizer.bands[loud.offset] : 0
    }
    func play(_ ids: [String],_ generation: Int) {
        try! music.command("start",["queue":ids.map { ["id":$0,"title":$0,"artist":"x","duration":95.0] as JSON },"index":0,"generation":generation])
    }
    func playing(_ id: String,_ limit: Double = 15) async -> Double? {
        await wait(limit) { $0.id == id && $0.sounding }
    }
    /// Skips there and listens once the song really goes on from there.
    func seekAndHear(_ at: Double,_ name: String) async {
        try! music.command("seek",["time":at])
        let took = await wait(10) { $0.time > at + 0.2 && $0.time < at + 3 && $0.sounding }
        let heard = await tone(), wanted = tones[Int((at + 1) / 10)]
        if took == nil { say("        state: \(await now()), pieces \(lock.withLock { made })") }
        expect(took != nil && heard == wanted,"\(name): at \(Int(at)) s sounds \(Int(heard)) Hz, wanted \(Int(wanted)), after \(took.map { String(format:"%.2f",$0) } ?? "-") s")
    }

    func application(_ a: UIApplication,didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey:Any]?) -> Bool {
        window = UIWindow(frame:UIScreen.main.bounds)
        window!.rootViewController = UIViewController()
        window!.rootViewController!.view.addSubview(web)
        window!.makeKeyAndVisible()
        web.loadHTMLString("<script>aftertoneState=s=>window.now=s;aftertoneLevels=(_,h)=>window.heard=h.at(-1)</script>",baseURL:nil)
        music.attach(web)
        Task { @MainActor in
            say("iOS \(UIDevice.current.systemVersion)")
            for _ in 0..<100 {
                if (try? await web.evaluateJavaScript("typeof aftertoneState")) as? String == "function" { break }
                try? await Task.sleep(nanoseconds:200_000_000)
            }
            await check()
            say(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
            say("DONE")
        }
        return true
    }

    /// A song left alone from beginning to end, and one that stays paused for long.
    func checkLong() async {
        try! music.command("sound",["gains":[Double](repeating:0,count:10),"quiet":-2.0,"watch":true])
        play(["one","two","three"],1)
        _ = await playing("one",30)
        for (i,wanted) in tones.enumerated() where i < 9 {
            _ = await wait(12) { $0.id == "one" && $0.time > Double(i) * 10 + 2 }
            let at = await now().time, heard = await tone()
            expect(heard == wanted && at < Double(i) * 10 + 4,"played on to \(Int(at)) s: \(Int(heard)) Hz, wanted \(Int(wanted)), \(lock.withLock { made.count }) pieces")
        }
        let next = await playing("two",20)
        expect(next != nil,"the next song follows")
        try! music.command("toggle",[:])
        try? await Task.sleep(nanoseconds:45_000_000_000)
        try! music.command("toggle",[:])
        let on = await playing("two",10), heard = await tone()
        expect(on != nil && heard == 125,"after 45 s of silence it goes on, after \(on ?? -1) s, with \(Int(heard)) Hz")
        await seekAndHear(73,"and skips far")
        await seekAndHear(5,"and back")
    }

    func check() async {
        if CommandLine.arguments.count > 2 { return await checkLong() }
        try! music.command("sound",["gains":[Double](repeating:0,count:10),"quiet":-2.0,"watch":true])
        play(["plain"],0) // the first sound of all takes the simulator long
        let ready = await playing("plain",30)
        say("        AAC, the first sound of all: \(ready ?? -1) s")
        play(["one","two"],1)
        let start = await playing("one")
        expect(start != nil,"a song starts, after \(start.map { String(format:"%.2f",$0) } ?? "-") s")
        if start == nil { say("state: \(await now()), refused \(Opus.refused)"); return }
        try? await Task.sleep(nanoseconds:1_500_000_000)
        expect(!Opus.refused,"iOS plays Opus out of it")
        let told = await now(), length = told.length
        expect(told.sound["codec"] as? String == "Opus","the Sound page reads \(told.sound)")
        expect(abs(length - 94.94) < 0.1,"it is \(length) s long, wanted 94.94")
        let first = await tone()
        expect(first == 125,"the start sounds \(Int(first)) Hz, wanted 125")
        try? await Task.sleep(nanoseconds:2_000_000_000)
        let pieces = lock.withLock { Set(made) }
        expect(pieces.count <= 7,"only what is near is fetched: pieces \(pieces.sorted())")

        await seekAndHear(33,"skip on")
        play(["early"],4)
        _ = await playing("early")
        await seekAndHear(83,"skip far, right after the start")
        play(["gone"],5)
        _ = await playing("gone")
        _ = try? await URLSession.shared.data(from:URL(string:"http://127.0.0.1:8125/gap")!)
        await seekAndHear(83,"skip far while the connection is gone for 3 s")
        play(["again","two"],6)
        _ = await playing("again")
        await seekAndHear(73,"skip far, highest treble")
        await seekAndHear(13,"skip back")
        await seekAndHear(69.9,"skip to the last moment of a piece")
        await seekAndHear(63,"skip on again")
        // A gap in the connection: the server says nothing useful for three seconds.
        _ = try? await URLSession.shared.data(from:URL(string:"http://127.0.0.1:8125/gap")!)
        await seekAndHear(43,"skip while the connection is gone for 3 s")

        try! music.command("seek",["time":91.0])
        let next = await playing("two",12)
        expect(next != nil,"the next song follows by itself, \(next.map { String(format:"%.2f",$0 - 3.94) } ?? "-") s after the end")
        let second = await tone()
        expect(second == 125,"and sounds \(Int(second)) Hz, wanted 125")

        do {
            let whole = try await Opus(URL(string:"http://127.0.0.1:8125/song.webm?mime=audio%2Fwebm")!).whole()
            expect(whole == kept,"a download has every byte: \(whole.count)")
            try whole.write(to:saved)
            let asset = AVURLAsset(url:saved)
            expect((try? await asset.load(.isPlayable)) == true,"the saved .m4a can be played")
            let length = await songLength(saved) ?? -1
            expect(abs(length - 94.94) < 0.1,"its length is read as \(length) s; iOS says \((try? await asset.load(.duration).seconds) ?? -1)")
        } catch { expect(false,"a download: \(error)") }
        play(["saved"],7)
        let own = await playing("saved")
        expect(own != nil,"a saved song starts, after \(own ?? -1) s")
        await seekAndHear(73,"skip in a saved song")

        broken = true
        play(["three"],8)
        let other = await playing("three",20)
        try? await Task.sleep(nanoseconds:500_000_000)
        let codec = await now().sound["codec"] as? String ?? "nothing"
        expect(other != nil && Opus.refused && codec == "AAC","when iOS refuses a file it goes on with \(codec), after \(other.map { String(format:"%.2f",$0) } ?? "-") s")
    }
}
