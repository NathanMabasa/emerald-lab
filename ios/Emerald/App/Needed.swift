import CryptoKit
import Foundation

/// A game file the player brings themself. Only its size and fingerprint travel with the app.
struct Needed: Decodable, Sendable {
    let name: String
    let size: Int
    let sha256: String

    /// The size is checked first, so a huge file picked by mistake is never read.
    func matches(_ file: URL) -> Bool {
        guard (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize == size, let data = try? Data(contentsOf: file, options: .mappedIfSafe) else { return false }
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == sha256
    }

    static func list(in game: URL) -> [Needed] {
        struct List: Decodable { let files: [Needed] }
        guard let data = try? Data(contentsOf: game.appendingPathComponent("needs.json")) else { return [] }
        return (try? JSONDecoder().decode(List.self, from: data))?.files ?? []
    }
}
