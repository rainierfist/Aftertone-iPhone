// What App.swift lends to Own.swift, without its engine.
import Foundation
typealias JSON = [String:Any]
let files = FileManager.default
let root = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("tone-check")
enum Problem: LocalizedError { case message(String); var errorDescription: String? { switch self { case .message(let text): return text } } }
struct Nothing { let value: Any }
func engine(_ method: String,_ args: JSON) async throws -> Nothing { Nothing(value:[String]()) }
