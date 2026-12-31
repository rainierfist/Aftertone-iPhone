import Foundation
import Network

/// Finds songs before they are played, so only the sound itself is left to wait for. It asks where a song is, never
/// for its sound, which costs little data.
@MainActor
final class Ahead {
    typealias Place = (video: String, url: URL, length: Double?, opus: Opus?)
    private var known: [String:(task: Task<Place,Error>, at: Date)] = [:]
    private var guesses: [Date] = []
    private let network = NWPathMonitor()
    private let locate: (JSON,Bool) async throws -> Place
    var quality: [String:String] = [:] // by network, as chosen in the app: "lossless", "high" or "saver"
    var costly: Bool { network.currentPath.isExpensive } // mobile data
    var saver: Bool { quality[costly ? "cellular" : "wifi"] == "saver" }
    private func name(_ track: JSON,_ saver: Bool) -> String { (track["id"] as? String ?? "") + (saver ? "|saver" : "") }

    init(_ locate: @escaping (JSON,Bool) async throws -> Place) {
        self.locate = locate
        network.start(queue:.global(qos:.utility))
    }

    /// The search for a song: the one already made or under way, or else a new one.
    @discardableResult
    func find(_ track: JSON) -> Task<Place,Error> {
        let small = saver, key = name(track,small)
        // YouTube's addresses hold for six hours.
        if let search = known[key], !search.task.isCancelled, search.at.timeIntervalSinceNow > -3 * 3600 { return search.task }
        let at = Date()
        let task = Task { () throws -> Place in
            do { return try await locate(track,small) }
            catch {
                if known[key]?.at == at { known[key] = nil }
                throw error
            }
        }
        known[key] = (task,at)
        if known.count > 60, let oldest = known.min(by:{ $0.value.at < $1.value.at }) { known[oldest.key] = nil }
        return task
    }

    func forget(_ track: JSON) { for saver in [true,false] { known[name(track,saver)] = nil } }
    func forgetAll() { known = [:] }

    /// Songs in sight, one of which may be next. On mobile data only the first, and only so many an hour.
    func guess(_ tracks: [JSON]) {
        let path = network.currentPath
        if path.isConstrained { return }
        guesses.removeAll { $0.timeIntervalSinceNow < -3600 }
        for track in tracks.prefix(path.isExpensive ? 1 : 3) where guesses.count < (path.isExpensive ? 20 : 60) {
            if known[name(track,saver)] != nil { continue }
            guesses.append(Date())
            find(track)
        }
    }
}
