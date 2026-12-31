// The parts of the iPhone app that run without a phone, on GitHub's Mac:
// swiftc -parse-as-library ios/Ahead.swift ios/Faces.swift tests/phone.swift -o check && ./check public/artists/*
import AppKit

typealias JSON = [String:Any]
final class Opus {} // what stands in for ios/Opus.swift here

@MainActor final class Log {
    var asked: [String] = []
    func add(_ id: String) -> Int { asked.append(id); return asked.filter { $0 == id }.count }
}

@main struct Check {
    static func expect(_ ok: Bool,_ what: String) { if !ok { print("FAILED: " + what); exit(1) } }
    static func song(_ id: String) -> JSON { ["id":id,"title":id,"artist":"Someone"] }

    @MainActor static func main() async throws {
        let log = Log()
        let ahead = Ahead { track,_ in
            let id = track["id"] as! String
            let times = await log.add(id)
            try await Task.sleep(nanoseconds:60_000_000)
            if id == "bad" && times == 1 { throw URLError(.badServerResponse) }
            return (id,URL(string:"https://example.com/\(id)/\(times)")!,100,nil)
        }
        ahead.find(song("a"))
        let first = try await ahead.find(song("a")).value
        let start = Date()
        let again = try await ahead.find(song("a")).value
        expect(log.asked == ["a"] && first.url == again.url && Date().timeIntervalSince(start) < 0.02,"a song is looked for once and is there at once after that")

        let dropped = ahead.find(song("b"))
        await Task.yield()
        dropped.cancel()
        let kept = ahead.find(song("b"))
        _ = try? await dropped.value
        let place = try await kept.value
        let later = try await ahead.find(song("b")).value
        expect(place.url == later.url && log.asked.filter { $0 == "b" }.count <= 2,"a skipped song can be chosen again")

        let bad = try? await ahead.find(song("bad")).value
        let good = try? await ahead.find(song("bad")).value
        expect(bad == nil && good != nil,"a failed search is made again")

        ahead.forget(song("a"))
        let fresh = try await ahead.find(song("a")).value
        expect(fresh.url != first.url,"a stale address is replaced")

        try await Task.sleep(nanoseconds:200_000_000) // the network is known by then
        for page in 0..<40 { ahead.guess((0..<5).map { song("p\(page)-\($0)") }) }
        try await Task.sleep(nanoseconds:200_000_000)
        let guessed = log.asked.filter { $0.hasPrefix("p") }
        expect((20...60).contains(guessed.count) && !guessed.contains("p0-3"),"songs in sight are looked for a few at a time and only so many an hour, not \(guessed.count)")
        print("Look-ahead passed")

        // The same sheet the page sends: 500 wide, with a margin around it.
        for path in CommandLine.arguments.dropFirst() {
            guard let picture = NSImage(contentsOfFile:path)?.cgImage(forProposedRect:nil,context:nil,hints:nil) else { continue }
            let edge = 75, w = 500, h = Int((Double(picture.height) * 500 / Double(picture.width)).rounded())
            let sheet = CGContext(data:nil,width:w + edge * 2,height:h + edge * 2,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
            sheet.interpolationQuality = .high
            sheet.draw(picture,in:CGRect(x:edge,y:edge,width:w,height:h))
            let jpeg = NSBitmapImageRep(cgImage:sheet.makeImage()!).representation(using:.jpeg,properties:[.compressionFactor:0.9])!
            let start = Date()
            let found = try faces(in:jpeg)
            let boxes = found.map { f in [f["x"]! - 75,f["y"]! - 75,f["width"]!,f["height"]!].map { String(Int($0.rounded())) }.joined(separator:",") }
            print((path as NSString).lastPathComponent,h,boxes.joined(separator:" | "),"in \(Int(Date().timeIntervalSince(start) * 1000)) ms")
        }
    }
}
