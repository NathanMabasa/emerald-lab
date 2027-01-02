import OSLog
import SwiftUI
import UniformTypeIdentifiers
import WebKit

struct GameView: UIViewRepresentable {
    func makeCoordinator() -> Host { Host() }
    func makeUIView(context: Context) -> UIView { context.coordinator.frame }
    func updateUIView(_ view: UIView, context: Context) {}
}

/// Plays the phone's own short vibrations when the game asks. iOS leaves them out when the player has turned system haptics off.
@MainActor
final class Buzzer: NSObject, WKScriptMessageHandler {
    static let name = "buzz"
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let medium = UIImpactFeedbackGenerator(style: .medium)
    private let heavy = UIImpactFeedbackGenerator(style: .heavy)
    private let notice = UINotificationFeedbackGenerator()

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let kind = message.body as? String else { return }
        switch kind {
        case "light": light.impactOccurred()
        case "medium": medium.impactOccurred()
        case "heavy": heavy.impactOccurred()
        case "success": notice.notificationOccurred(.success)
        default: break
        }
    }
}

/// Shows the game. It needs memory shared between threads, which a page only gets when iOS isolates it. Files handed
/// over by the app are the simple way to load one. If iOS will not isolate that page, a server on the phone is the other.
@MainActor
final class Host: NSObject, WKNavigationDelegate, UIDocumentPickerDelegate {
    let frame = UIView()
    private let files = GameFiles()
    private let log = Logger(subsystem: "com.thannlab.emerald", category: "game")
    private let online = Online()
    private let buzzer = Buzzer()
    private var server: PhoneServer?
    private var servedPort: Int?
    private var game: WKWebView?
    private var trouble: UIView?
    private var endings: [Date] = []
    /// Counts calls to open(), so a slow file check from an earlier call cannot open a second page.
    private var opening = 0
    private static let remembered = "needs-server"

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(wake), name: UIApplication.willEnterForegroundNotification, object: nil)
        _ = ProcessInfo.processInfo.thermalState
        for name in [ProcessInfo.thermalStateDidChangeNotification, .NSProcessInfoPowerStateDidChange] {
            NotificationCenter.default.addObserver(self, selector: #selector(phoneChanged), name: name, object: nil)
        }
        open()
    }

    /// Tells the game how warm the phone is and whether it is saving battery, so the game can ease off before iOS slows it down.
    private func tellPhone() {
        let info = ProcessInfo.processInfo
        let heat = switch info.thermalState {
        case .nominal: 0
        case .fair: 1
        case .serious: 2
        case .critical: 3
        @unknown default: 2
        }
        log.notice("heat \(heat), saving battery: \(info.isLowPowerModeEnabled)")
        game?.evaluateJavaScript("window.emeraldPhone = { heat: \(heat), saving: \(info.isLowPowerModeEnabled) }; null")
    }

    /// iOS posts these from a background thread, and the page may only be touched from the main one.
    @objc nonisolated private func phoneChanged() { Task { @MainActor [weak self] in self?.tellPhone() } }

    @objc private func wake() { server?.wake(); online.wake(); tellPhone() }

    private func open() {
        trouble?.removeFromSuperview()
        trouble = nil
        server?.stop()
        server = nil
        servedPort = nil
        online.port = nil
        opening += 1
        let attempt = opening, files = files
        Task { [weak self] in
            // Fingerprinting the player's files reads over 20 MB, which would hold up the screen on the main thread.
            let missing = await Task.detached { files.missing() }.value
            guard let self, attempt == self.opening else { return }
            guard missing.isEmpty else { return ask(for: missing) }
            if UserDefaults.standard.bool(forKey: Self.remembered) { openFromServer() } else { openFromApp() }
        }
    }

    /// Says what happened and offers another go, so the player is never left with an empty screen.
    private func fail(_ reason: String) {
        log.error("\(reason, privacy: .public)")
        if server != nil { UserDefaults.standard.removeObject(forKey: Self.remembered) }
        tell("The game could not open", "Your saves are safe on this device.", "Try again") { [weak self] in
            self?.endings = []
            self?.open()
        }
    }

    private func tell(_ title: String, _ more: String, _ button: String?, _ act: @escaping () -> Void) {
        var words = button == nil ? UIContentUnavailableConfiguration.loading() : .empty()
        words.text = title
        words.secondaryText = more
        if let button {
            words.button = .filled()
            words.button.title = button
            words.buttonProperties.primaryAction = UIAction { _ in act() }
        }
        trouble?.removeFromSuperview()
        let view = UIContentUnavailableView(configuration: words)
        view.frame = frame.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = .black
        view.overrideUserInterfaceStyle = .dark
        frame.addSubview(view)
        trouble = view
    }

    /// The app does not carry the games themselves. Each player adds their own files once.
    private func ask(for missing: [Needed], after problem: String? = nil) {
        let names = missing.map(\.name).joined(separator: " and ")
        tell(problem ?? "Add your game files", "Choose \(names) from Files. You only do this once, and they stay on this device.", "Choose files") { [weak self] in self?.pick() }
    }

    private func pick() {
        guard var top = frame.window?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.data], asCopy: true)
        picker.allowsMultipleSelection = true
        picker.delegate = self
        top.present(picker, animated: true)
    }

    func documentPicker(_ picker: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        tell("Checking your files", "This takes a moment.", nil) {}
        let files = files
        Task { [weak self] in
            let (wrong, full, missing) = await Task.detached { () -> (Int, Bool, [Needed]) in
                var wrong = 0, full = false
                for url in urls {
                    do { if try !files.take(url) { wrong += 1 } } catch { full = true }
                    try? FileManager.default.removeItem(at: url)
                }
                return (wrong, full, files.missing())
            }.value
            guard let self else { return }
            if missing.isEmpty { open() } else {
                ask(for: missing, after: full ? "The file could not be saved. Is this device full?" : wrong > 0 ? "That is not the right file" : "One more to go")
            }
        }
    }

    private func openFromApp() {
        let configuration = Self.configuration()
        configuration.setURLSchemeHandler(FileScheme(files: files), forURLScheme: "emerald")
        show(configuration).load(URLRequest(url: URL(string: "emerald://app/")!))
    }

    private func openFromServer() {
        let server = PhoneServer(files: files) { [weak self] in self?.open() }
        self.server = server
        let configuration = Self.configuration()
        configuration.websiteDataStore = .nonPersistent()
        let view = show(configuration)
        server.start { [weak self, weak server] port in
            guard let self, let server, server === self.server, view === self.game else { return }
            self.servedPort = port.map(Int.init)
            self.online.port = port.map(Int.init)
            guard let port, let cookie = server.cookie else {
                self.fail("the phone server did not start")
                return
            }
            configuration.websiteDataStore.httpCookieStore.setCookie(cookie) {
                view.load(URLRequest(url: URL(string: "http://127.0.0.1:\(port)/")!))
            }
        }
    }

    private static func configuration() -> WKWebViewConfiguration {
        #if targetEnvironment(macCatalyst)
        let device = "mac"
        #else
        let device = "phone"
        #endif
        let configuration = WKWebViewConfiguration()
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.addUserScript(
            WKUserScript(source: "window.emeraldApp = '\(device)';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // Keep the shared web game's desktop controls out of the app.
        let recovery = String(localized: "Emerald couldn’t continue. Close the app and open it again.")
        guard let recoveryData = try? JSONEncoder().encode(recovery) else { return configuration }
        let presentation = """
        (() => {
            const style = document.createElement('style');
            style.textContent = 'header h1, header label, #details { display: none !important; }';
            document.head.append(style);
            const picker = document.getElementById('rom');
            if (picker) picker.disabled = true;
            const status = document.getElementById('status');
            if (!status) return;
            const update = () => {
                const text = status.textContent;
                if (text.startsWith('Open a .gba')) {
                    status.textContent = '';
                } else if (/\\b(rom|gba|mgba|emulator|cartridge|wasm|npm)\\b|WebAssembly|SharedArrayBuffer/i.test(text)) {
                    console.error(text);
                    status.textContent = \(String(decoding: recoveryData, as: UTF8.self));
                }
            };
            new MutationObserver(update).observe(status, { childList: true, subtree: true, characterData: true });
            update();
        })();
        """
        configuration.userContentController.addUserScript(
            WKUserScript(source: presentation, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        // The web game sets data-playing only after the emulator accepts the cartridge.
        let loaded = String(localized: "Game loaded", comment: "Brief confirmation when the emulator starts playing.")
        let message = (try? JSONEncoder().encode(loaded)).map { String(decoding: $0, as: UTF8.self) }
        if let message {
            let script = """
            (() => {
                const showLoaded = () => {
                    if (document.body.dataset.playing !== 'true') return;
                    observer.disconnect();
                    const status = document.createElement('div');
                    status.setAttribute('role', 'status');
                    status.textContent = \(message);
                    status.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top) + 12px);left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#103b2f;color:white;padding:8px 16px;border-radius:16px;font:-apple-system-body;text-align:center';
                    document.body.append(status);
                    setTimeout(() => status.remove(), 2200);
                };
                const observer = new MutationObserver(showLoaded);
                observer.observe(document.body, {attributeFilter: ['data-playing']});
                showLoaded();
            })();
            """
            configuration.userContentController.addUserScript(
                WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        return configuration
    }

    private func show(_ configuration: WKWebViewConfiguration) -> WKWebView {
        game?.navigationDelegate = nil
        game?.removeFromSuperview()
        online.leave()
        configuration.userContentController.add(online, name: Online.name)
        configuration.userContentController.add(buzzer, name: Buzzer.name)
        let view = WKWebView(frame: frame.bounds, configuration: configuration)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = self
        #if DEBUG
        view.isInspectable = true
        #endif
        frame.addSubview(view)
        game = view
        online.page = view
        return view
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        view.becomeFirstResponder()
        tellPhone()
        view.evaluateJavaScript("crossOriginIsolated") { [weak self] isolated, _ in
            guard let self, view === self.game else { return }
            guard let isolated = isolated as? Bool else { return fail("the page did not answer") }
            log.notice("loaded \(view.url?.scheme ?? "nothing", privacy: .public), isolated: \(isolated)")
            if server == nil {
                if !isolated { openFromServer() }
            } else if isolated {
                UserDefaults.standard.set(true, forKey: Self.remembered)
            } else {
                fail("neither way of opening the page is isolated")
            }
        }
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("the game did not load: \(error.localizedDescription)")
    }

    /// iOS ends the page when memory runs out. The game saves its place every ten seconds, so opening it again carries on.
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
        log.error("web page ended, restarting")
        online.leave()
        endings = endings.filter { $0.timeIntervalSinceNow > -120 } + [.now]
        if endings.count < 4 { view.reload() } else { fail("iOS keeps ending the game") }
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        return url.scheme == "emerald" || (url.host == "127.0.0.1" && url.port != nil && url.port == servedPort) ? .allow : .cancel
    }
}

final class FileScheme: NSObject, WKURLSchemeHandler {
    private let files: GameFiles
    init(files: GameFiles) { self.files = files }

    func webView(_ view: WKWebView, start task: WKURLSchemeTask) {
        let request = task.request
        guard let url = request.url else { return task.didFailWithError(URLError(.badURL)) }
        let answer = files.answer(request.httpMethod ?? "GET", url.path, body: request.httpBody ?? request.httpBodyStream.map(Self.read))
        guard let response = HTTPURLResponse(url: url, statusCode: answer.status, httpVersion: "HTTP/1.1", headerFields: answer.headers)
        else { return task.didFailWithError(URLError(.badServerResponse)) }
        task.didReceive(response)
        task.didReceive(answer.data)
        task.didFinish()
    }

    func webView(_ view: WKWebView, stop task: WKURLSchemeTask) {}

    private static func read(_ stream: InputStream) -> Data {
        var data = Data(), part = [UInt8](repeating: 0, count: 65_536)
        stream.open()
        defer { stream.close() }
        while data.count <= GameFiles.limit {
            let count = stream.read(&part, maxLength: part.count)
            guard count > 0 else { break }
            data.append(contentsOf: part[..<count])
        }
        return data
    }
}
