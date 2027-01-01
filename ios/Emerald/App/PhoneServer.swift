import Foundation
import Network

/// Serves the game on the loopback address, which other devices cannot reach. Other apps on this one can, so every
/// request must carry a secret that only the game's own page is given.
final class PhoneServer: @unchecked Sendable {
    private let files: GameFiles
    private let secret = (0..<4).map { _ in String(UInt64.random(in: .min ... .max), radix: 36) }.joined()
    private let queue = DispatchQueue(label: "phone-server")
    private var listener: NWListener?
    private var port: UInt16?
    /// Connections still sending their request. Another app could open many and never finish, so both are limited.
    private var hearing: Set<ObjectIdentifier> = []
    private static let most = 32, patience = 10.0
    private var ready: (@MainActor (UInt16?) -> Void)?
    private var misses = 0
    /// Called when the page's port is gone for good. Another app may hold it by now, so the page must not go back there.
    private let lost: @MainActor () -> Void

    init(files: GameFiles, lost: @escaping @MainActor () -> Void) { self.files = files; self.lost = lost }

    var cookie: HTTPCookie? {
        HTTPCookie(properties: [
            .name: "game", .value: secret, .domain: "127.0.0.1", .path: "/", .sameSitePolicy: "Strict",
            HTTPCookiePropertyKey("HttpOnly"): "TRUE",
        ])
    }

    func start(ready: @escaping @MainActor (UInt16?) -> Void) {
        queue.async { self.ready = ready; self.listen() }
    }

    /// iOS can take the listening socket away while the app sleeps. The page belongs to one port, so it comes back on the same one.
    func wake() {
        queue.async { [weak self] in
            guard let self, port != nil, let listener = self.listener else { return }
            self.listener = nil
            listener.stateUpdateHandler = { [weak self] state in
                guard case .cancelled = state else { return }
                listener.stateUpdateHandler = nil
                guard let self, self.port != nil, self.listener == nil else { return }
                self.listen()
            }
            listener.cancel()
        }
    }

    func stop() {
        queue.async { self.port = nil; self.ready = nil; self.listener?.cancel(); self.listener = nil }
    }

    private func listen() {
        let parameters = NWParameters.tcp
        parameters.allowLocalEndpointReuse = true
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: port.flatMap(NWEndpoint.Port.init(rawValue:)) ?? .any)
        guard let listener = try? NWListener(using: parameters) else { return failed() }
        self.listener = listener
        listener.stateUpdateHandler = { [weak self, weak listener] state in
            guard let self, let listener, listener === self.listener else { return }
            switch state {
            case .ready:
                port = listener.port?.rawValue
                misses = 0
                tell(port)
            case .failed:
                listener.cancel()
                self.listener = nil
                failed()
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self, hearing.count < Self.most else { return connection.cancel() }
            let id = ObjectIdentifier(connection)
            hearing.insert(id)
            connection.start(queue: queue)
            hear(connection, Data())
            queue.asyncAfter(deadline: .now() + Self.patience) { [weak self] in
                if self?.hearing.remove(id) != nil { connection.cancel() }
            }
        }
        listener.start(queue: queue)
    }

    private func failed() {
        guard port != nil else { return tell(nil) }
        misses += 1
        guard misses < 3 else {
            port = nil
            let lost = lost
            DispatchQueue.main.async { lost() }
            return
        }
        queue.asyncAfter(deadline: .now() + 1) { [weak self] in
            guard let self, port != nil, listener == nil else { return }
            listen()
        }
    }

    private func tell(_ port: UInt16?) {
        guard let ready else { return }
        self.ready = nil
        DispatchQueue.main.async { ready(port) }
    }

    private func hear(_ connection: NWConnection, _ heard: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { [weak self] data, _, done, error in
            guard let self else { return connection.cancel() }
            let all = heard + (data ?? Data())
            switch Request.read(all) {
            case .whole(let request): hearing.remove(ObjectIdentifier(connection)); send(connection, answer(request))
            case .bad: hearing.remove(ObjectIdentifier(connection)); send(connection, Answer(status: 400))
            case .more: if done || error != nil { hearing.remove(ObjectIdentifier(connection)); connection.cancel() } else { hear(connection, all) }
            }
        }
    }

    func answer(_ request: Request) -> Answer {
        let cookies = (request.headers["cookie"] ?? "").split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) }
        guard cookies.contains("game=\(secret)") else { return Answer(status: 403) }
        return files.answer(request.method, request.path, body: request.body)
    }

    private func send(_ connection: NWConnection, _ answer: Answer) {
        var head = "HTTP/1.1 \(answer.status) \(answer.status < 300 ? "OK" : "No")\r\nConnection: close\r\n"
        for (name, value) in answer.headers where answer.status != 204 || name != "Content-Length" { head += "\(name): \(value)\r\n" }
        // Stream the header separately to avoid copying the entire game into a second buffer.
        let header = Data((head + "\r\n").utf8)
        connection.send(content: header, isComplete: answer.data.isEmpty, completion: .contentProcessed { error in
            if error != nil || answer.data.isEmpty { connection.cancel() }
        })
        if !answer.data.isEmpty {
            connection.send(content: answer.data, isComplete: true, completion: .contentProcessed { _ in connection.cancel() })
        }
    }
}

struct Request {
    enum Read { case whole(Request), more, bad }
    let method: String
    let path: String
    let headers: [String: String]
    let body: Data

    static func read(_ data: Data) -> Read {
        guard let end = data.range(of: Data("\r\n\r\n".utf8)) else { return data.count > 32_768 ? .bad : .more }
        let lines = String(decoding: data[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let first = lines[0].split(separator: " ")
        guard first.count == 3, let path = URLComponents(string: String(first[1]))?.path, path.hasPrefix("/") else { return .bad }
        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
            guard let colon = line.firstIndex(of: ":") else { return .bad }
            headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
        }
        guard headers["transfer-encoding"] == nil, let length = Int(headers["content-length"] ?? "0"), (0...GameFiles.limit).contains(length) else { return .bad }
        let body = data[end.upperBound...]
        guard body.count >= length else { return .more }
        return .whole(Request(method: String(first[0]), path: path, headers: headers, body: Data(body.prefix(length))))
    }
}
