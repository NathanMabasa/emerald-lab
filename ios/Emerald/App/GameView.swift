import OSLog
import SwiftUI
import UniformTypeIdentifiers
import WebKit

struct GameView: UIViewRepresentable {
    func makeCoordinator() -> Host { Host() }
    func makeUIView(context: Context) -> UIView { context.coordinator.frame }
    func updateUIView(_ view: UIView, context: Context) {}
}

/// Shows the game. It needs memory shared between threads, which a page only gets when iOS isolates it. Files handed
/// over by the app are the simple way to load one. If iOS will not isolate that page, a server on the phone is the other.
@MainActor
final class Host: NSObject, WKNavigationDelegate, UIDocumentPickerDelegate {
    let frame = UIView()
    private let files = GameFiles()
    private let log = Logger(subsystem: "com.thannlab.emerald", category: "game")
    private let online = Online()
    private var server: PhoneServer?
    private var servedPort: Int?
    private var game: WKWebView?
    private var trouble: UIView?
    private var endings: [Date] = []
    private static let remembered = "needs-server"

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(wake), name: UIApplication.willEnterForegroundNotification, object: nil)
        open()
    }

    @objc private func wake() { server?.wake(); online.wake() }

    private func open() {
        trouble?.removeFromSuperview()
        trouble = nil
        server?.stop()
        server = nil
        let missing = files.missing()
        guard missing.isEmpty else { return ask(for: missing) }
        if UserDefaults.standard.bool(forKey: Self.remembered) { openFromServer() } else { openFromApp() }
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
            self?.servedPort = port.map(Int.init)
            self?.online.port = port.map(Int.init)
            guard let port, let cookie = server?.cookie else {
                self?.fail("the phone server did not start")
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
        return configuration
    }

    private func show(_ configuration: WKWebViewConfiguration) -> WKWebView {
        game?.removeFromSuperview()
        online.leave()
        configuration.userContentController.add(online, name: Online.name)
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
        view.evaluateJavaScript("crossOriginIsolated") { [weak self] isolated, _ in
            guard let self else { return }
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
