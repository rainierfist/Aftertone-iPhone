import Foundation

// YouTube's files state the whole song's length at the start and once more in the pieces that follow. iOS adds
// the two up, so every such song seemed twice as long. The true length stands in the address as `dur`, and in the
// first bytes of the file itself, which is all a saved song has.
func songLength(_ url: URL) async -> Double? {
    let stated = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.first { $0.name == "dur" }?.value
    if let stated, let seconds = Double(stated), seconds > 0 { return seconds }
    if url.isFileURL {
        guard let file = try? FileHandle(forReadingFrom:url) else { return nil }
        defer { try? file.close() }
        return headerLength((try? file.read(upToCount:65_536)) ?? Data())
    }
    var ask = URLRequest(url:url,timeoutInterval:4)
    ask.setValue("bytes=0-65535",forHTTPHeaderField:"Range")
    guard let (data,response) = try? await URLSession.shared.data(for:ask),
          (response as? HTTPURLResponse)?.statusCode == 206 else { return nil }
    return headerLength(data)
}

/// The length in the header of a file made of pieces (`mvex`); nil for others, which iOS reads correctly.
func headerLength(_ data: Data) -> Double? {
    let bytes = [UInt8](data)
    func find(_ name: String) -> Int? { data.range(of:Data(name.utf8)).map { $0.upperBound - data.startIndex } }
    func number(_ at: Int,_ size: Int) -> Double? {
        at + size <= bytes.count ? bytes[at..<at+size].reduce(0) { $0 * 256 + Double($1) } : nil
    }
    guard find("mvex") != nil, let at = find("mvhd"), at < bytes.count else { return nil }
    let long = bytes[at] == 1 // version 1 writes times in 8 bytes
    guard let scale = number(at + (long ? 20 : 12),4), let length = number(at + (long ? 24 : 16),long ? 8 : 4),
          scale > 0 else { return nil }
    if length > 0 { return length / scale }
    // A song of ours (phone-core/src/opus.rs) says it here instead; a little less, so that the end is always reached.
    guard let end = find("mehd"), end < bytes.count, let whole = number(end + 4,bytes[end] == 1 ? 8 : 4), whole > 0 else { return nil }
    return whole / scale - 0.06
}
