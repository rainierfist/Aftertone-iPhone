import AVFoundation
import AudioToolbox
import UIKit
import UniformTypeIdentifiers

// The listener's own music files, such as lossless ones, copied from the Files app. Each lies in `own` beside a
// `.song` with what it says about itself, and its id is `file:<name>`.
let own = root.appendingPathComponent("own")

func ownFile(_ id: String) -> URL? {
    guard id.range(of:"^file:[0-9A-F-]{36}\\.[a-z0-9]{1,5}$",options:.regularExpression) != nil else { return nil }
    let file = own.appendingPathComponent(String(id.dropFirst(5)))
    return files.fileExists(atPath:file.path) ? file : nil
}
func ownSongs() -> [JSON] {
    ((try? files.contentsOfDirectory(at:own,includingPropertiesForKeys:nil)) ?? []).filter { $0.pathExtension == "song" }
        .compactMap { try? JSONSerialization.jsonObject(with:Data(contentsOf:$0)) as? JSON }
}
/// The listener's own copy of a song from the catalogue.
func ownCopy(_ track: JSON) async -> URL? {
    let mine = ownSongs()
    if mine.isEmpty { return nil }
    let found = try? await engine("aftertone",["cmd":"matches","least":0.85,"track":track,"candidates":mine]).value as? [String]
    return found?.first.flatMap(ownFile)
}
func dropOwn(_ song: JSON) throws {
    guard let id = song["id"] as? String, let file = ownFile(id) else { throw Problem.message("File not found") }
    try files.removeItem(at:file)
    try? files.removeItem(at:file.deletingPathExtension().appendingPathExtension("song"))
    if let photo = pictureFile(song["art"] as? String ?? "") { try? files.removeItem(at:photo) }
}

/// What a file says about itself. iOS reads this from every kind it plays, FLAC included.
func tags(_ file: URL) -> (words: [String:Any], cover: Data?) {
    var handle: AudioFileID?
    guard AudioFileOpenURL(file as CFURL,.readPermission,0,&handle) == noErr, let handle else { return ([:],nil) }
    defer { AudioFileClose(handle) }
    func ask(_ property: AudioFilePropertyID) -> CFTypeRef? {
        var value: Unmanaged<CFTypeRef>?
        var size = UInt32(MemoryLayout<Unmanaged<CFTypeRef>?>.size)
        return AudioFileGetProperty(handle,property,&size,&value) == noErr ? value?.takeRetainedValue() : nil
    }
    return (ask(kAudioFilePropertyInfoDictionary) as? [String:Any] ?? [:],ask(0x61617274) as? Data ?? flacCover(file)) // 'aart', the cover: Swift has no name for it
}

/// The front cover inside a FLAC file, which iOS leaves unread.
func flacCover(_ file: URL) -> Data? {
    guard let data = try? Data(contentsOf:file,options:.mappedIfSafe), data.prefix(4) == Data("fLaC".utf8) else { return nil }
    func number(_ at: Int,_ bytes: Int = 4) -> Int { at + bytes <= data.count ? data[at..<at + bytes].reduce(0) { $0 << 8 | Int($1) } : 0 }
    var at = 4, last = false, found: Data?
    while !last, at + 4 <= data.count {
        last = data[at] & 0x80 != 0
        let kind = data[at] & 0x7F, size = number(at + 1,3)
        if kind == 6 { // what it shows, then its type, a description, four measures and the picture
            let words = at + 12 + number(at + 8)
            let start = words + 24 + number(words), length = number(start - 4)
            if length > 0, start + length <= data.count, found == nil || number(at + 4) == 3 { found = data.subdata(in:start..<start + length) }
        }
        at += 4 + size
    }
    return found
}

func keepOwn(_ given: URL) async throws {
    try files.createDirectory(at:own,withIntermediateDirectories:true)
    let name = given.deletingPathExtension().lastPathComponent, ext = given.pathExtension.lowercased()
    let id = UUID().uuidString
    let file = own.appendingPathComponent(id + "." + ext)
    try files.moveItem(at:given,to:file)
    let asset = AVURLAsset(url:file)
    guard let (plays,length) = try? await asset.load(.isPlayable,.duration), plays else {
        try? files.removeItem(at:file)
        throw Problem.message("\(name) is not a kind of file this iPhone plays")
    }
    let (said,picture) = tags(file)
    var words = said, cover = picture
    for item in (try? await asset.load(.commonMetadata)) ?? [] {
        guard let key = item.commonKey else { continue }
        if key == .commonKeyArtwork { if cover == nil { cover = try? await item.load(.dataValue) } }
        else if words[key.rawValue] == nil, let text = try? await item.load(.stringValue) { words[key.rawValue == "albumName" ? "album" : key.rawValue] = text }
    }
    // Without tags the name often says it: "Artist - Title".
    let parts = name.components(separatedBy:" - ")
    var art = ""
    if let cover, let image = UIImage(data:cover) {
        let scale = min(1,1000 / max(image.size.width,image.size.height,1))
        let size = CGSize(width:image.size.width * scale,height:image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size:size,format:format).jpegData(withCompressionQuality:0.88) { _ in image.draw(in:CGRect(origin:.zero,size:size)) }
        let url = "/picture/" + UUID().uuidString + ".jpg"
        if let place = pictureFile(url) {
            try? files.createDirectory(at:place.deletingLastPathComponent(),withIntermediateDirectories:true)
            if (try? jpeg.write(to:place,options:.atomic)) != nil { art = url }
        }
    }
    let song: JSON = ["id":"file:" + file.lastPathComponent,"from":given.lastPathComponent,
        "title":words["title"] as? String ?? (parts.count > 1 ? parts.dropFirst().joined(separator:" - ") : name),
        "artist":words["artist"] as? String ?? (parts.count > 1 ? parts[0] : ""),
        "album":words["album"] as? String ?? "","duration":length.seconds.isFinite ? length.seconds : 0,"art":art]
    for old in ownSongs() where old["from"] as? String == given.lastPathComponent { try? dropOwn(old) } // brought in again
    try JSONSerialization.data(withJSONObject:song).write(to:own.appendingPathComponent(id + ".song"),options:.atomic)
}

/// Lets the listener choose files, and answers with copies of them.
@MainActor
final class Chooser: NSObject, UIDocumentPickerDelegate {
    private var answer: CheckedContinuation<[URL],Never>?
    func choose(on screen: UIViewController) async -> [URL] {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes:[.audio],asCopy:true)
        picker.allowsMultipleSelection = true
        picker.delegate = self
        return await withCheckedContinuation { answer = $0; screen.present(picker,animated:true) }
    }
    private func give(_ urls: [URL]) { answer?.resume(returning:urls); answer = nil }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { give(urls) }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { give([]) }
}
