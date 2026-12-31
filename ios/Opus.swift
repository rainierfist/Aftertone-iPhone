import AVFoundation

/// YouTube's better sound is Opus, which iOS plays, but not in the file it comes in. The player is handed an MP4 that
/// does not exist: phone-core/src/opus.rs says from the first bytes of the real file how it would look, and each piece
/// of ten seconds is fetched and repacked as the player comes near it.
final class Opus: NSObject, AVAssetResourceLoaderDelegate, @unchecked Sendable {
    /// This iPhone would not play it after all: from then on songs come as AAC.
    static var refused = false
    static func isOpus(_ url: URL) -> Bool {
        URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.contains { $0.name == "mime" && $0.value == "audio/webm" } == true
    }

    private struct Part { let from: Int, to: Int, at: Int, size: Int, packet: Int }
    /// Pieces fetched or on their way, those near the last one asked for.
    private actor Shelf {
        private var pieces: [Int:Task<Data,Error>] = [:]
        func piece(_ i: Int,_ make: @escaping @Sendable () async throws -> Data) -> Task<Data,Error> {
            if let piece = pieces[i] { return piece }
            for far in pieces.keys where abs(far - i) > 12 { pieces[far] = nil }
            let piece = Task { try await make() }
            pieces[i] = piece
            return piece
        }
        func drop(_ i: Int) { pieces[i] = nil }
        func clear() {
            for piece in pieces.values { piece.cancel() }
            pieces = [:]
        }
    }

    let seconds: Double
    private let url: URL, head: Data, size: Int, parts: [Part]
    private let shelf = Shelf()
    private let line = DispatchQueue(label:"opus")
    private var serving: [ObjectIdentifier:Task<Void,Never>] = [:] // on `line` alone
    private let lock = NSLock()
    private var place = 0.0, gap = false
    /// Where in the song the listener is.
    var heard: Double {
        get { lock.withLock { place } }
        set { lock.withLock { place = newValue } }
    }
    /// The connection or the address failed, not the format.
    var lost: Bool { lock.withLock { gap } }

    init(_ url: URL) async throws {
        let start = try await bytes(url,0,16_384)
        guard let song = try await engine("aftertone",["cmd":"opus_head","data":start.base64EncodedString()]).value as? JSON,
              let head = Data(base64Encoded:song["head"] as? String ?? ""), let size = song["size"] as? Int,
              let seconds = song["seconds"] as? Double, let rows = song["parts"] as? [[Int]], !rows.isEmpty
        else { throw Problem.message("Unreadable audio") }
        self.url = url
        self.head = head
        self.size = size
        self.seconds = seconds
        parts = rows.map { Part(from:$0[0],to:$0[1],at:$0[2],size:$0[3],packet:$0[4]) }
        super.init()
    }

    /// Something for the player to play.
    func item() -> AVPlayerItem {
        let asset = AVURLAsset(url:URL(string:"aftertone-opus://" + UUID().uuidString + "/song.mp4")!)
        asset.resourceLoader.setDelegate(self,queue:line)
        return AVPlayerItem(asset:asset)
    }
    /// Fetches the first seconds, so that the song starts at once.
    func warm() { Task { _ = try? await piece(0) } }
    func close() { Task { await shelf.clear() } }
    /// The whole song, to be kept.
    func whole() async throws -> Data {
        var all = head
        for i in parts.indices { all += try await piece(i) }
        await shelf.clear()
        return all
    }

    private func piece(_ i: Int) async throws -> Data {
        let part = parts[i], url = url
        let task = await shelf.piece(i) {
            var tries = 0
            while true {
                do {
                    let raw = try await bytes(url,part.from,part.to)
                    guard raw.count == part.to - part.from else { throw URLError(.networkConnectionLost) }
                    let made = try await engine("aftertone",["cmd":"opus_part","data":raw.base64EncodedString(),
                                                             "nth":i + 1,"packet":part.packet,"size":part.size])
                    guard let data = Data(base64Encoded:made.value as? String ?? ""), data.count == part.size
                    else { throw Problem.message("Unreadable audio") }
                    return data
                } catch let error as URLError where error.code != .cancelled && tries < 30 {
                    tries += 1 // a gap in the connection, while there is still sound left to play
                    try await Task.sleep(nanoseconds:500_000_000)
                }
            }
        }
        do { return try await task.value } catch {
            await shelf.drop(i)
            throw error
        }
    }

    func resourceLoader(_ loader: AVAssetResourceLoader,shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest) -> Bool {
        if let facts = request.contentInformationRequest {
            facts.contentType = AVFileType.mp4.rawValue
            facts.contentLength = Int64(size)
            facts.isByteRangeAccessSupported = true
        }
        serving[ObjectIdentifier(request)] = Task {
            do {
                if let ask = request.dataRequest { try await serve(ask) }
                if !request.isCancelled { request.finishLoading() }
            } catch {
                if !request.isCancelled && !Task.isCancelled {
                    lock.withLock { gap = true }
                    request.finishLoading(with:error)
                }
            }
            line.async { self.serving[ObjectIdentifier(request)] = nil }
        }
        return true
    }
    func resourceLoader(_ loader: AVAssetResourceLoader,didCancel request: AVAssetResourceLoadingRequest) {
        serving.removeValue(forKey:ObjectIdentifier(request))?.cancel()
    }
    private func serve(_ ask: AVAssetResourceLoadingDataRequest) async throws {
        var at = Int(ask.requestedOffset), given = 0
        let end = ask.requestsAllDataToEndOfResource ? size : min(size,at + ask.requestedLength)
        while at < end {
            var from = 0, data = head
            if at >= head.count, let i = parts.lastIndex(where:{ $0.at <= at }) {
                // Forty seconds ahead is enough. The rest costs data, and is fetched once the song is heard that far.
                while given > 0, Double(parts[i].packet) / 50 > heard + 40 { try await Task.sleep(nanoseconds:200_000_000) }
                data = try await piece(i)
                from = parts[i].at
                given += 1
                if i + 1 < parts.count { Task { _ = try? await piece(i + 1) } }
            }
            try Task.checkCancellation()
            let to = min(end,from + data.count)
            ask.respond(with:data.subdata(in:at - from..<to - from))
            at = to
        }
    }
}

private func bytes(_ url: URL,_ from: Int,_ to: Int) async throws -> Data {
    var ask = URLRequest(url:url,timeoutInterval:8)
    ask.setValue("bytes=\(from)-\(to - 1)",forHTTPHeaderField:"Range")
    let (data,response) = try await URLSession.shared.data(for:ask)
    guard (response as? HTTPURLResponse)?.statusCode == 206 else { throw Problem.message("The address of this song no longer works") }
    return data
}
