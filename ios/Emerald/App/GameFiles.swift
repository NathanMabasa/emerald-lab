import Foundation

struct Answer {
    var status = 200
    var data = Data()
    var type = "application/octet-stream"

    var headers: [String: String] {
        [
            "Content-Type": type,
            "Content-Length": String(data.count),
            "Cache-Control": "no-store",
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
            "Cross-Origin-Resource-Policy": "same-origin",
        ]
    }
}

/// The game's own files, which never change, and the player's saves, which stay on this device.
struct GameFiles: Sendable {
    static let limit = 1024 * 1024
    private static let keepOldAfter: TimeInterval = 600
    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript", "css": "text/css", "wasm": "application/wasm", "png": "image/png",
    ]
    private let game: URL
    private let saves: URL
    private let own: URL
    private let needs: [Needed]

    init(
        game: URL = Bundle.main.bundleURL.appendingPathComponent(Self.gameFolder),
        saves: URL = URL.applicationSupportDirectory.appendingPathComponent("Emerald/saves"),
        own: URL = URL.applicationSupportDirectory.appendingPathComponent("Emerald/art")
    ) {
        self.game = game.standardizedFileURL
        self.saves = saves
        self.own = own
        needs = Needed.list(in: self.game)
        bringStartingSaves()
    }

    #if targetEnvironment(macCatalyst)
    private static let gameFolder = "Contents/Resources/Game"
    #else
    private static let gameFolder = "Game"
    #endif

    func answer(_ method: String, _ path: String, body: Data? = nil) -> Answer {
        if path == "/saves" || path == "/saves/" { return method == "GET" ? list() : Answer(status: 405) }
        if path.hasPrefix("/saves/") {
            let name = String(path.dropFirst("/saves/".count))
            guard Self.isSave(name) else { return Answer(status: 400) }
            switch method {
            case "GET": return read(saves.appendingPathComponent(name))
            case "PUT": return keep(name, body ?? Data())
            case "DELETE": return drop(name)
            default: return Answer(status: 405)
            }
        }
        guard method == "GET" else { return Answer(status: 405) }
        let file = game.appendingPathComponent(path == "/" ? "index.html" : path).standardizedFileURL
        guard file.path.hasPrefix(game.path + "/") else { return Answer(status: 404) }
        if let need = needs.first(where: { path == "/art/" + $0.name }), !FileManager.default.fileExists(atPath: file.path) {
            // Safe to map because take() only ever replaces these files by renaming a finished copy over them.
            return read(own.appendingPathComponent(need.name), options: .mappedIfSafe)
        }
        return read(file, options: .mappedIfSafe)
    }

    /// What the player still has to bring. A copy that was damaged, or belongs to an older version of the app, counts as missing.
    func missing() -> [Needed] {
        needs.filter { !FileManager.default.fileExists(atPath: game.appendingPathComponent("art/" + $0.name).path) && !$0.matches(own.appendingPathComponent($0.name)) }
    }

    /// Keeps a file the player picked, if it is one the game needs. It is known by what is in it, so its name does not matter.
    func take(_ file: URL) throws -> Bool {
        guard let need = needs.first(where: { $0.matches(file) }) else { return false }
        let files = FileManager.default, part = own.appendingPathComponent(need.name + ".part")
        try files.createDirectory(at: own, withIntermediateDirectories: true)
        var folder = own, values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        try? files.removeItem(at: part)
        try files.copyItem(at: file, to: part)
        let place = own.appendingPathComponent(need.name)
        try? files.removeItem(at: place)
        try files.moveItem(at: part, to: place)
        return true
    }

    private static func isSave(_ name: String) -> Bool {
        name.wholeMatch(of: #/BPEE-[0-9a-f]{8}(\.ss[0-9]|(-online)?(_auto\.ss|\.sav)|-online_(lost|last)\.ss)|emerald-(modded|online)\.sav|hero\.json/#) != nil
    }

    private func read(_ file: URL, options: Data.ReadingOptions = []) -> Answer {
        guard let data = try? Data(contentsOf: file, options: options) else { return Answer(status: 404) }
        return Answer(data: data, type: Self.types[file.pathExtension] ?? "application/octet-stream")
    }

    private func list() -> Answer {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: saves.path)) ?? []
        let found = names.filter(Self.isSave).compactMap { name in
            Self.changed(saves.appendingPathComponent(name)).map { ["name": name, "at": ($0.timeIntervalSince1970 * 1000).rounded()] as [String: Any] }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: found) else { return Answer(status: 500) }
        return Answer(data: data, type: "application/json")
    }

    private func keep(_ name: String, _ data: Data) -> Answer {
        guard !data.isEmpty, data.count <= Self.limit else { return Answer(status: 413) }
        let file = saves.appendingPathComponent(name), old = file.appendingPathExtension("old")
        do {
            try FileManager.default.createDirectory(at: saves, withIntermediateDirectories: true)
            if let before = Self.changed(file), Date.now.timeIntervalSince(before) > Self.keepOldAfter {
                try? FileManager.default.removeItem(at: old)
                try FileManager.default.copyItem(at: file, to: old)
            }
            try data.write(to: file, options: .atomic)
            return Answer(status: 204)
        } catch {
            return Answer(status: 500)
        }
    }

    /// Only the online story can be deleted from inside the game. The copy beside it goes too, because deleting has to mean gone.
    private func drop(_ name: String) -> Answer {
        guard name.contains("online") else { return Answer(status: 403) }
        let file = saves.appendingPathComponent(name)
        for old in [file, file.appendingPathExtension("old")] where FileManager.default.fileExists(atPath: old.path) {
            guard (try? FileManager.default.removeItem(at: old)) != nil else { return Answer(status: 500) }
        }
        return Answer(status: 204)
    }

    /// A build can carry saves from the Mac. They are used once, when this device has none of its own.
    private func bringStartingSaves() {
        let start = game.appendingPathComponent("start"), files = FileManager.default
        guard !files.fileExists(atPath: saves.path), files.fileExists(atPath: start.path) else { return }
        try? files.createDirectory(at: saves.deletingLastPathComponent(), withIntermediateDirectories: true)
        // Copied beside its place first, so a copy that is cut short is never mistaken for a finished one.
        let part = saves.appendingPathExtension("part")
        try? files.removeItem(at: part)
        guard (try? files.copyItem(at: start, to: part)) != nil else { return }
        try? files.moveItem(at: part, to: saves)
    }

    private static func changed(_ file: URL) -> Date? {
        (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date
    }
}
