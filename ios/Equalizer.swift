import AVFoundation

/// Ten bells an octave apart, worked out on the sound just before it plays. The page says how far each is pulled, in
/// dB, and how much quieter the whole song must be (src/lib/sound.svelte.js); peaks beyond that are held down here.
/// What the deep bands gain is laid over the song by itself, with its peaks rounded off, as explained there.
final class Equalizer {
    struct Setting {
        var gains = [Double](repeating:0,count:10)
        var quiet = 0.0
        var watch = false // the page shows the music in the ring
    }
    static let bands: [Double] = [32,64,125,250,500,1000,2000,4000,8000,16000]
    private static let deep = 3, cap = 1.0
    private struct Filter { var b0 = 1.0, b1 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0 }

    private let lock = NSLock()
    private var wanted = Setting()
    private var heard: [[Double]] = [] // when in the song, then how loud each band is, in dB
    // From here on for the audio thread alone.
    private var goal = Setting()
    private var gains = [Double](repeating:0,count:10)
    private var quiet = 0.0
    private var still = true
    private var bells = [Filter](repeating:Filter(),count:10)
    private var order = [Int](repeating:0,count:10), used = 0 // deep bands turned down come first, or others would fill them up again
    private var memory = [Double](repeating:0,count:8 * 20)
    private var ears = [Filter](repeating:Filter(),count:10)
    private var earMemory = [Double](repeating:0,count:20)
    private var power = [Double](repeating:0,count:10)
    private var counted = 0
    private var found: [[Double]] = []
    private var rate = 44_100.0
    private var peaks = [Float](repeating:0,count:64)
    private var held = 1.0 // how far the limiter holds the sound down

    init(_ setting: Setting) { wanted = setting }

    func set(_ setting: Setting) {
        lock.lock()
        wanted = setting
        lock.unlock()
    }

    func take() -> [[Double]] {
        lock.lock()
        defer { heard.removeAll(); lock.unlock() }
        return heard
    }

    func prepare(_ rate: Double) {
        self.rate = rate
        lock.lock()
        goal = wanted
        lock.unlock()
        gains = goal.gains
        quiet = goal.quiet
        for i in 0..<10 where Equalizer.bands[i] < rate / 2 {
            let w = 2 * Double.pi * Equalizer.bands[i] / rate, alpha = sin(w) / 2.82
            ears[i] = Filter(b0:alpha / (1 + alpha),b1:0,b2:-alpha / (1 + alpha),a1:-2 * cos(w) / (1 + alpha),a2:(1 - alpha) / (1 + alpha))
        }
        shape()
    }

    private func shape() {
        still = quiet == 0 && gains.allSatisfy { $0 == 0 }
        used = 0
        for first in [true,false] {
            for i in 0..<10 where gains[i] != 0 && (i < Equalizer.deep && gains[i] < 0) == first { order[used] = i; used += 1 }
        }
        if still { held = 1; for i in memory.indices { memory[i] = 0 } }
        for i in 0..<10 {
            guard gains[i] != 0, Equalizer.bands[i] < rate / 2 else { bells[i] = Filter(); continue }
            let w = 2 * Double.pi * Equalizer.bands[i] / rate, alpha = sin(w) / 2.2, a = pow(10,gains[i] / 40)
            let whole = 1 + alpha / a
            if i < Equalizer.deep, gains[i] > 0 { // only what it adds
                let more = (a * a - 1) * alpha / a / whole
                bells[i] = Filter(b0:more,b1:0,b2:-more,a1:-2 * cos(w) / whole,a2:(1 - alpha / a) / whole)
                continue
            }
            bells[i] = Filter(b0:(1 + alpha * a) / whole,b1:-2 * cos(w) / whole,b2:(1 - alpha * a) / whole,
                              a1:-2 * cos(w) / whole,a2:(1 - alpha / a) / whole)
        }
    }

    /// Moves a little toward what is asked for, so a pulled band is heard gliding and never clicks.
    private func glide() {
        var moved = false
        func near(_ now: inout Double,_ to: Double) {
            if now == to { return }
            now = abs(to - now) < 0.02 ? to : now + (to - now) * 0.12
            moved = true
        }
        for i in 0..<10 { near(&gains[i],goal.gains[i]) }
        near(&quiet,goal.quiet)
        if moved { shape() }
    }

    func run(_ list: UnsafeMutableAudioBufferListPointer,_ left: UnsafePointer<Float>,_ right: UnsafePointer<Float>,
             frames: Int, stride: Int, start: Double) {
        if lock.try() { goal = wanted; lock.unlock() }
        var at = 0
        while at < frames {
            let count = min(256,frames - at)
            glide()
            if !still {
                var side = 0
                for buffer in list {
                    guard let data = buffer.mData?.assumingMemoryBound(to:Float.self) else { continue }
                    let channels = Int(buffer.mNumberChannels)
                    for channel in 0..<channels where side < 8 {
                        filter(data + at * channels + channel,count,channels,side * 20)
                        side += 1
                    }
                }
            }
            if goal.watch { listen(left + at * stride,right + at * stride,count,stride,start + Double(at) / rate) }
            at += count
        }
        if !still { limit(list,frames) }
    }

    /// Holds down what would be louder than the phone can play. It turns the sound down in the stretch before a peak
    /// and lets go slowly after it, so neither is heard.
    private func limit(_ list: UnsafeMutableAudioBufferListPointer,_ frames: Int) {
        let size = max(256,(frames + 63) / 64), blocks = (frames + size - 1) / size
        for k in 0..<blocks { peaks[k] = 0 }
        for buffer in list {
            guard let data = buffer.mData?.assumingMemoryBound(to:Float.self) else { continue }
            let channels = Int(buffer.mNumberChannels)
            for i in 0..<frames * channels { peaks[i / channels / size] = max(peaks[i / channels / size],abs(data[i])) }
        }
        for k in 0..<blocks {
            let peak = Double(k + 1 < blocks ? max(peaks[k],peaks[k + 1]) : peaks[k])
            let to = min(peak > 0.98 ? 0.98 / peak : 1,held > 0.999 ? 1 : held + (1 - held) * 0.03)
            if held == 1 && to == 1 { continue }
            let from = k * size, count = min(size,frames - from)
            for buffer in list {
                guard let data = buffer.mData?.assumingMemoryBound(to:Float.self) else { continue }
                let channels = Int(buffer.mNumberChannels)
                for i in 0..<count {
                    let level = Float(held + (to - held) * Double(i + 1) / Double(count))
                    for c in 0..<channels {
                        let at = (from + i) * channels + c
                        data[at] = max(-1,min(1,data[at] * level))
                    }
                }
            }
            held = to
        }
    }

    private func filter(_ data: UnsafeMutablePointer<Float>,_ count: Int,_ stride: Int,_ from: Int) {
        let level = pow(10,quiet / 20)
        for i in 0..<count {
            var v = Double(data[i * stride]) * level, more = 0.0
            for k in 0..<used {
                let b = order[k]
                let f = bells[b], m = from + b * 2
                let out = f.b0 * v + memory[m]
                memory[m] = f.b1 * v - f.a1 * out + memory[m + 1]
                memory[m + 1] = f.b2 * v - f.a2 * out
                if b < Equalizer.deep && gains[b] > 0 { more += out } else { v = out }
            }
            data[i * stride] = Float(more == 0 ? v : v + Equalizer.cap * tanh(more / Equalizer.cap))
        }
    }

    private func listen(_ left: UnsafePointer<Float>,_ right: UnsafePointer<Float>,_ count: Int,_ stride: Int,_ time: Double) {
        for i in 0..<count {
            let v = Double(left[i * stride] + right[i * stride]) / 2
            for b in 0..<10 {
                let f = ears[b]
                let out = f.b0 * v + earMemory[b * 2]
                earMemory[b * 2] = f.b1 * v - f.a1 * out + earMemory[b * 2 + 1]
                earMemory[b * 2 + 1] = f.b2 * v - f.a2 * out
                power[b] += out * out
            }
        }
        counted += count
        guard Double(counted) >= rate * 0.04 else { return }
        found.append([time] + power.map { 10 * log10($0 / Double(counted) + 1e-9) })
        for b in 0..<10 { power[b] = 0 }
        counted = 0
        if lock.try() {
            heard += found
            if heard.count > 100 { heard.removeFirst(heard.count - 100) } // nobody asks while the app is out of sight
            found.removeAll(keepingCapacity:true)
            lock.unlock()
        }
    }
}

/// What the sound is made of, and whether that keeps every bit of the recording.
func describe(_ track: AVAssetTrack) async -> JSON? {
    guard let (formats,speed) = try? await track.load(.formatDescriptions,.estimatedDataRate),
          let d = formats.first?.audioStreamBasicDescription else { return nil }
    let names: [AudioFormatID:String] = [kAudioFormatFLAC:"FLAC",kAudioFormatAppleLossless:"ALAC",kAudioFormatLinearPCM:"WAV",
        kAudioFormatMPEG4AAC:"AAC",kAudioFormatMPEG4AAC_HE:"AAC",kAudioFormatMPEG4AAC_HE_V2:"AAC",kAudioFormatMPEGLayer3:"MP3",kAudioFormatOpus:"Opus"]
    let codec = names[d.mFormatID] ?? ""
    let lossless = ["FLAC","ALAC","WAV"].contains(codec)
    // The two packed formats state in their flags how fine the recording was: 16, 20, 24 or 32 bits.
    let bits = codec == "WAV" ? Int(d.mBitsPerChannel) : lossless && (1...4).contains(d.mFormatFlags) ? 12 + 4 * Int(d.mFormatFlags) : 0
    return ["codec":codec,"lossless":lossless,"bits":bits == 28 ? 32 : bits,"rate":Int(d.mSampleRate),"kbps":Int((speed / 1000).rounded())]
}
