// The equalizer and the listener's own files, on GitHub's Mac, as an iPad app without a window (Mac Catalyst):
// see the head of the workflow in CLAUDE-HANDOFF.md. Arguments: music files to bring in, one of them a FLAC.
import AVFoundation
import UIKit

func expect(_ ok: Bool,_ what: String) { if !ok { print("FAILED: " + what); exit(1) } }
var loudest: Float = 0 // sample of all that came out
/// How much louder a tone comes out than it went in, in dB, once the bells have come to rest.
func gain(_ equalizer: Equalizer,_ hertz: Double,_ rate: Double = 44_100, loud: Double = 0.1) -> Double {
    let frames = 1024
    let list = AudioBufferList.allocate(maximumBuffers:2)
    let sides = (0..<2).map { _ in UnsafeMutablePointer<Float>.allocate(capacity:frames) }
    for i in 0..<2 { list[i] = AudioBuffer(mNumberChannels:1,mDataByteSize:UInt32(frames * 4),mData:sides[i]) }
    var (before,after,phase) = (0.0,0.0,0.0)
    for block in 0..<220 {
        for i in 0..<frames {
            let v = Float(loud * sin(phase))
            phase += 2 * Double.pi * hertz / rate
            sides[0][i] = v
            sides[1][i] = v
            if block > 120 { before += Double(v * v) }
        }
        equalizer.run(list,sides[0],sides[1],frames:frames,stride:1,start:Double(block * frames) / rate)
        if block > 120 { for i in 0..<frames { after += Double(sides[1][i] * sides[1][i]); loudest = max(loudest,abs(sides[1][i])) } }
    }
    return 10 * log10(after / before)
}

@main struct Check {
    static func main() async throws {
        var setting = Equalizer.Setting()
        let flat = Equalizer(setting)
        flat.prepare(44_100)
        expect(gain(flat,440) == 0,"flat leaves every bit alone")

        setting.gains[1] = 9
        setting.gains[8] = -6
        setting.quiet = -9
        setting.watch = true
        let pulled = Equalizer(Equalizer.Setting())
        pulled.prepare(48_000)
        pulled.set(setting)
        let got = [64.0,1000,8000].map { gain(pulled,$0,48_000) }
        print("64 Hz, 1 kHz, 8 kHz:",got)
        expect(abs(got[0]) < 0.3 && abs(got[1] + 9) < 0.3 && abs(got[2] + 15) < 0.3,"each bell pulls its own band, the rest is only quieter")
        let heard = pulled.take()
        expect(heard.count > 20 && heard.allSatisfy { $0.count == 11 },"the page hears the bands")
        let last = heard.last!.dropFirst().map { Int($0) }
        print("8 kHz heard as",last)
        expect(last.max() == last[8],"the band that sounds is the loudest")
        pulled.set(Equalizer.Setting())
        _ = gain(pulled,440,48_000)
        expect(gain(pulled,440,48_000) == 0,"let go, the sound is untouched again")

        // The shape made for this app, on a tone as loud as a file can be: held below the limit, and only then.
        var signature = Equalizer.Setting()
        signature.gains = [5.5,5.5,1.5,-2.5,1,1.5,2,2.5,4.5,7]
        signature.quiet = -3.2
        let full = Equalizer(signature)
        full.prepare(48_000)
        let voice = gain(full,1000,48_000)
        loudest = 0
        let bass = gain(full,64,48_000,loud:0.99)
        print("Signature: voice",voice,"dB, loudest bass",bass,"dB, loudest sample",loudest)
        expect(abs(voice + 0.9) < 0.4 && loudest < 0.9999 && loudest > 0.9 && abs(bass) < 0.4,"peaks are held, the voice keeps its place")
        expect(abs(gain(full,1000,48_000) - voice) < 0.2,"and it lets go again")

        // More bass is more bass, not a quieter song; a loud one is rounded off, and crackles no more than before.
        var deep = Equalizer.Setting()
        deep.gains[1] = 12
        deep.quiet = -3
        let drum = Equalizer(deep)
        drum.prepare(48_000)
        let soft = gain(drum,64,48_000,loud:0.05), sung = gain(drum,1000,48_000)
        loudest = 0
        let hard = gain(drum,64,48_000,loud:0.3)
        print("Kick all the way up: soft",soft,"dB, loud",hard,"dB, voice",sung,"dB, loudest sample",loudest)
        expect(abs(soft - 9) < 0.3 && hard > 7 && hard < soft && abs(sung + 3) < 0.3 && loudest < 0.9999,"bass is laid over the song")

        // A deep band turned down stays down, also when its neighbours are raised.
        var hole = Equalizer.Setting()
        hole.gains = [5.5,-12,1.5,0,0,0,0,0,0,0]
        let dip = Equalizer(hole)
        dip.prepare(48_000)
        let gone = gain(dip,64,48_000)
        print("Kick all the way down between raised bands",gone,"dB")
        expect(gone < -7,"a deep band can be taken away")

        // A whole second must be worked out in far less than that.
        for i in 0..<10 { setting.gains[i] = 5 }
        pulled.set(setting)
        let from = Date()
        _ = gain(pulled,440,48_000)
        print("4.7 s of sound took \(Int(Date().timeIntervalSince(from) * 1000)) ms")

        try? files.removeItem(at:own)
        for path in CommandLine.arguments.dropFirst() {
            let given = URL(fileURLWithPath:NSTemporaryDirectory()).appendingPathComponent((path as NSString).lastPathComponent)
            try? files.removeItem(at:given)
            try files.copyItem(atPath:path,toPath:given.path)
            do { try await keepOwn(given) } catch { print("refused:",error.localizedDescription) }
        }
        for song in ownSongs() {
            let file = ownFile(song["id"] as! String)!
            let made = await describe(try await AVURLAsset(url:file).loadTracks(withMediaType:.audio)[0])
            print(song["from"]!,"|",song["title"]!,"|",song["artist"]!,"|",song["album"]!,"|",song["duration"]!,"| cover",song["art"] as? String != "","|",made ?? [:])
        }
        expect(ownFile("file:../library.json") == nil,"only own files are found")
        for song in ownSongs() { try dropOwn(song) }
        expect(ownSongs().isEmpty,"own files can be removed")
        print("Sound on iPhone passed")
    }
}
