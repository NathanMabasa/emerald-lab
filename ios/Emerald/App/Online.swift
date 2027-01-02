@preconcurrency import GameKit
import OSLog
import WebKit

/// Connects both players through Game Center and passes short messages between their games. Apple signs players in and
/// carries the messages, so there is no server and no password of ours. The page checks everything it is given.
@MainActor
final class Online: NSObject, WKScriptMessageHandler {
    static let name = "online"
    weak var page: WKWebView?
    private let log = Logger(subsystem: "com.thannlab.emerald", category: "online")
    private var wanted = false
    private var asked = false
    private var answered = false
    private var signIn: UIViewController?
    private var match: GKMatch?
    private var search: Task<Void, Never>?
    nonisolated private static let longest = 300, known = "friends", beat = 0.04
    nonisolated private let inbox = Inbox()
    private var agreed = false
    private var question: UIAlertController?
    /// When the other phone was last heard. A match can die without Apple saying so.
    private var heard = Date.distantPast
    private var spoke = false
    private var watch: Task<Void, Never>?
    nonisolated private static let joining = 25.0, silence = 20.0, naming = 180.0
    /// The port of the phone's own server, when the page comes from there.
    var port: Int?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "emerald" || (origin.host == "127.0.0.1" && port != nil && origin.port == port),
              let ask = message.body as? [String: Any], let what = ask["do"] as? String else { return }
        switch what {
        case "join": join()
        case "leave": leave()
        case "say":
            guard let text = ask["text"] as? String, text.utf8.count <= Self.longest else { return }
            say(text, surely: ask["sure"] as? Bool ?? false)
        default: break
        }
    }

    func leave() {
        stopLooking()
        drop()
    }

    private func stopLooking() {
        wanted = false
        search?.cancel()
        search = nil
        GKMatchmaker.shared().cancel()
    }

    /// Apple ends the connection while the app sleeps.
    func wake() {
        if let match, match.players.isEmpty { drop() }
        guard wanted, match == nil else { return }
        // A search that slept with the app may never answer, so it is started afresh.
        search?.cancel()
        search = nil
        GKMatchmaker.shared().cancel()
        look()
    }

    private func join() {
        wanted = true
        if GKLocalPlayer.local.isAuthenticated { return signedIn() }
        if let signIn { return ask(signIn) }
        if asked, !answered { return }
        guard !asked else { return refuse("Sign in to Game Center in the Settings app, then try again.") }
        asked = true
        GKLocalPlayer.local.authenticateHandler = { [weak self] screen, error in
            DispatchQueue.main.async {
                guard let self else { return }
                self.answered = true
                self.signIn = screen
                if let screen { if self.wanted { self.ask(screen) } } else if GKLocalPlayer.local.isAuthenticated { if self.wanted { self.signedIn() } } else {
                    self.log.error("sign in: \(error?.localizedDescription ?? "declined", privacy: .public)")
                    self.drop()
                    self.refuse("Could not sign in to Game Center. Check Game Center in the Settings app.")
                }
            }
        }
    }

    private func ask(_ screen: UIViewController) {
        tell(["t": "asking"])
        show(screen)
    }

    private func signedIn() {
        guard !GKLocalPlayer.local.isMultiplayerGamingRestricted else { return refuse("Multiplayer is switched off for this Apple Account.") }
        tell(["t": "in"])
        look()
    }

    /// Keeps asking until the other player is there too. Playing goes on meanwhile.
    private func look() {
        guard wanted, match == nil, search == nil, !GKLocalPlayer.local.isMultiplayerGamingRestricted else { return }
        search = Task { [weak self] in
            var wait = 2.0, failed = 0
            while !Task.isCancelled {
                // Game Center may still be signing back in after the app was away.
                guard GKLocalPlayer.local.isAuthenticated else { try? await Task.sleep(for: .seconds(1)); continue }
                let request = GKMatchRequest()
                request.minPlayers = 2
                request.maxPlayers = 2
                do {
                    let found = try await GKMatchmaker.shared().findMatch(for: request)
                    guard let self, self.wanted, !Task.isCancelled else { return found.disconnect() }
                    self.search = nil
                    self.match = found
                    found.delegate = self
                    self.guardMatch(found)
                    self.started(found)
                    return
                } catch {
                    guard let self, !Task.isCancelled else { return }
                    failed += 1
                    if failed == 3 { self.tell(["t": "trouble", "why": error.localizedDescription]) }
                    self.log.notice("looking again: \(error.localizedDescription, privacy: .public)")
                }
                try? await Task.sleep(for: .seconds(wait))
                wait = min(wait * 2, 30)
            }
        }
    }

    /// Gives up on a match that never fills or has gone silent, and looks for the other player again.
    private func guardMatch(_ found: GKMatch) {
        heard = .now
        watch?.cancel()
        watch = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                guard let self, !Task.isCancelled, self.match === found else { return }
                let quiet = Date.now.timeIntervalSince(self.heard), full = found.expectedPlayerCount == 0 && !found.players.isEmpty
                // Choosing a name or answering the question sends nothing, so a player who has not spoken yet is given longer.
                guard (!full && quiet > Self.joining) || (full && self.agreed && quiet > (self.spoke ? Self.silence : Self.naming)) else { continue }
                self.drop()
                self.look()
                return
            }
        }
    }

    private func started(_ found: GKMatch) {
        guard !agreed, question == nil, found.expectedPlayerCount == 0, let friend = found.players.first else { return }
        GKMatchmaker.shared().finishMatchmaking(for: found)
        let friends = UserDefaults.standard.stringArray(forKey: Self.known) ?? []
        if friends.contains(friend.teamPlayerID) { return welcome() }
        let ask = UIAlertController(title: "Play with \(friend.displayName)?", message: "They will see your trainer name and where you are in the game. You are only asked once.", preferredStyle: .alert)
        ask.addAction(UIAlertAction(title: "Not now", style: .cancel) { [weak self] _ in
            guard let self, self.match === found else { return }
            self.question = nil
            self.stopLooking()
            self.drop()
        })
        ask.addAction(UIAlertAction(title: "Play together", style: .default) { [weak self] _ in
            guard let self, self.match === found else { return }
            UserDefaults.standard.set(friends + [friend.teamPlayerID], forKey: Self.known)
            self.question = nil
            self.welcome()
        })
        question = ask
        show(ask)
    }

    private func welcome() {
        guard !agreed else { return }
        agreed = true
        heard = .now
        tell(["t": "here"])
    }

    private func say(_ text: String, surely: Bool) {
        guard let match, agreed else { return }
        do { try match.sendData(toAllPlayers: Data(text.utf8), with: surely ? .reliable : .unreliable) } catch {
            log.error("send: \(error.localizedDescription, privacy: .public)")
        }
    }

    /// The match a message came from, if it is still the one being played.
    private func current(_ id: ObjectIdentifier) -> GKMatch? { match.flatMap { ObjectIdentifier($0) == id ? $0 : nil } }

    private func drop() {
        guard let match else { return }
        self.match = nil
        agreed = false
        spoke = false
        watch?.cancel()
        question?.dismiss(animated: true)
        question = nil
        match.delegate = nil
        match.disconnect()
        tell(["t": "left"])
    }

    private func refuse(_ why: String) {
        stopLooking()
        tell(["t": "out", "why": why])
    }

    private func show(_ screen: UIViewController) {
        guard var top = page?.window?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        if top !== screen { top.present(screen, animated: true) }
    }

    /// The words are passed as a value, never pasted into code, so a message cannot run anything.
    private func tell(_ news: [String: String]) {
        page?.callAsyncJavaScript("window.emeraldOnline?.(news)", arguments: ["news": news], in: nil, in: .page)
    }
}

extension Online: GKMatchDelegate {
    nonisolated func match(_ match: GKMatch, didReceive data: Data, fromRemotePlayer player: GKPlayer) {
        guard data.count <= Self.longest, let text = String(data: data, encoding: .utf8) else { return }
        let id = ObjectIdentifier(match)
        guard inbox.put(text, for: id) else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.beat) {
            guard let newest = self.inbox.take(for: id), self.current(id) != nil else { return }
            self.heard = .now
            self.spoke = true
            guard self.agreed else { return }
            self.tell(["t": "said", "text": newest])
        }
    }

    nonisolated func match(_ match: GKMatch, player: GKPlayer, didChange state: GKPlayerConnectionState) {
        let id = ObjectIdentifier(match)
        DispatchQueue.main.async {
            guard let match = self.current(id) else { return }
            if state == .connected { self.started(match) } else if state == .disconnected { self.drop(); self.look() }
        }
    }

    nonisolated func match(_ match: GKMatch, didFailWithError error: Error?) {
        let id = ObjectIdentifier(match)
        DispatchQueue.main.async {
            guard self.current(id) != nil else { return }
            self.drop()
            self.look()
        }
    }
}

/// Holds only the newest message until the game is ready for it, so a flood of them cannot pile up.
private final class Inbox: @unchecked Sendable {
    private let lock = NSLock()
    // A delayed delivery from a previous match must never consume a new player's update.
    private var newest: [ObjectIdentifier: String] = [:]

    func put(_ text: String, for id: ObjectIdentifier) -> Bool {
        lock.withLock { newest.updateValue(text, forKey: id) == nil }
    }

    func take(for id: ObjectIdentifier) -> String? {
        lock.withLock { newest.removeValue(forKey: id) }
    }
}
