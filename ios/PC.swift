import Foundation
import Network

/// Asks Aftertone on the PC something, over the home network and never over mobile data. `at` names the places it may be
/// found at, in the order they are tried. The answer tells at which one it was.
func askPC(_ a: JSON) async throws -> JSON {
    guard let at = a["at"] as? [String], let key = a["key"] as? String, key.range(of:"^[0-9a-f]{32}$",options:.regularExpression) != nil,
          let path = a["path"] as? String, path.range(of:"^/[A-Za-z0-9_./-]+$",options:.regularExpression) != nil
    else { throw Problem.message("Invalid request") }
    let body = Data((a["body"] as? String ?? "").utf8), port = UInt16(a["port"] as? Int ?? 4780)
    // An answer in the old manner comes in one piece and ends with the connection.
    let head = "\(a["body"] == nil ? "GET" : "POST") \(path) HTTP/1.0\r\nHost: aftertone\r\nCookie: aftertone=\(key)\r\nContent-Length: \(body.count)\r\n\r\n"
    for (i,host) in at.enumerated() {
        guard let got = try? await exchange(host,port,Data(head.utf8) + body),
              let gap = got.range(of:Data("\r\n\r\n".utf8)),
              let status = String(data:got[..<gap.lowerBound],encoding:.utf8)?.split(separator:" ").dropFirst().first.flatMap({ Int($0) })
        else { continue }
        let rest = got[gap.upperBound...]
        return ["status":status,"at":i,"body":a["raw"] as? Bool == true ? rest.base64EncodedString() : String(decoding:rest,as:UTF8.self)]
    }
    throw Problem.message("Your PC did not answer")
}

/// Sends `data` and returns all that comes back. Who has not answered the door after three seconds is not at home.
private func exchange(_ host: String,_ port: UInt16,_ data: Data) async throws -> Data {
    let how = NWParameters.tcp
    how.prohibitedInterfaceTypes = [.cellular]
    let line = NWConnection(host:NWEndpoint.Host(host),port:NWEndpoint.Port(rawValue:port)!,using:how), room = DispatchQueue(label:"pc")
    defer { line.cancel() }
    return try await withCheckedThrowingContinuation { (done: CheckedContinuation<Data,Error>) in
        var over = false, open = false, all = Data()
        func end(_ result: Result<Data,Error>) { if !over { over = true; done.resume(with:result) } }
        func hear() {
            line.receive(minimumIncompleteLength:1,maximumLength:1 << 20) { part,_,last,error in
                if let part { all.append(part) }
                if let error { end(.failure(error)) } else if last { end(.success(all)) } else { hear() }
            }
        }
        line.stateUpdateHandler = { state in
            switch state {
            case .ready:
                guard !open else { return }
                open = true
                line.send(content:data,completion:.contentProcessed { if let error = $0 { end(.failure(error)) } })
                hear()
            case .failed(let error): end(.failure(error))
            default: break
            }
        }
        line.start(queue:room)
        room.asyncAfter(deadline:.now() + 3) { if !open { end(.failure(URLError(.cannotConnectToHost))) } }
        room.asyncAfter(deadline:.now() + 40) { end(.failure(URLError(.timedOut))) }
    }
}
