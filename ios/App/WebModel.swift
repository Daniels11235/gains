// Zeigt die Web-App aus dem App-Paket und verbindet sie mit iOS (Gegenstück zu js/native.js).
import SwiftUI
import UserNotifications
import WebKit
import WidgetKit

@MainActor
final class WebModel: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    static let shared = WebModel()
    static let origin = "zenit://app/"
    static let ground = UIColor(named: "LaunchBackground") ?? .black
    let view: WKWebView
    private var ready = false
    private let started = Date.now
    private var waiting: [String] = [] // Aufrufe, bis die Web-App bereit ist

    override private init() {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(BundleFiles(), forURLScheme: "zenit")
        c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = []
        view = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "zenit")
        view.navigationDelegate = self; view.uiDelegate = self
        view.isOpaque = false; view.backgroundColor = WebModel.ground; view.scrollView.backgroundColor = WebModel.ground
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsLinkPreview = false
        view.allowsBackForwardNavigationGestures = true // Wischen vom Rand geht zurück, wie in jeder iPhone-App
        #if DEBUG
        view.isInspectable = true
        #endif
        view.load(URLRequest(url: URL(string: Self.origin + "index.html")!))
    }

    // ---------- Web → iOS ----------
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == "zenit", let b = m.body as? [String: Any], let type = b["type"] as? String else { return (nil, "abgelehnt") }
        let json = (b["data"] as? String)?.data(using: .utf8)
        switch type {
        case "ready":
            #if DEBUG
            print("App bereit nach", Date.now.timeIntervalSince(started))
            #endif
            ready = true; let q = waiting; waiting = []
            Task { try? await Task.sleep(for: .milliseconds(80)); for js in q { run(js) } }
            return (takePending(), nil)
        case "live":
            let w = json.flatMap { try? JSONDecoder().decode(LiveWorkout.self, from: $0) }
            if w != nil { await askNotifications() }
            await LiveCenter.update(w)
        case "snap":
            if let json, let s = try? JSONDecoder().decode(Snapshot.self, from: json) { Shared.write("snap", s); if let l = s.lang { Shared.defaults.set(l, forKey: "lang") }; WidgetCenter.shared.reloadAllTimelines() }
        case "theme":
            let dark = b["dark"] as? Bool ?? true
            view.window?.overrideUserInterfaceStyle = dark ? .dark : .light
            let bg = (b["bg"] as? String).map { UIColor(Color(hex: $0)) } ?? (dark ? .black : .white)
            for v in [view, view.scrollView, view.superview].compactMap({ $0 }) as [UIView] { v.backgroundColor = bg }
        case "healthAsk": return (await HealthCenter.shared.ask(), nil)
        case "health":
            guard HealthCenter.available else { return (nil, nil) }
            let since = Date(timeIntervalSince1970: (b["since"] as? Double ?? 0) / 1000)
            let r = await HealthCenter.shared.read(days: b["days"] as? Int ?? 30, workoutsSince: since)
            guard let d = try? JSONSerialization.data(withJSONObject: r) else { return (nil, nil) }
            return (String(data: d, encoding: .utf8), nil)
        case "guide":
            var g = json.flatMap { try? JSONDecoder().decode(Guide.self, from: $0) }
            g?.accent = Shared.read("snap", as: Snapshot.self)?.accent
            GuideCenter.shared.changed = { [weak self] in self?.pushGuide() }
            await GuideCenter.shared.set(g)
        case "aiState": return (OnDeviceAI.state, nil)
        case "ai":
            if let id = b["id"] as? Int, let sys = b["system"] as? String, let q = b["prompt"] as? String { answer(id, sys, q) }
        case "copy":
            guard let t = b["text"] as? String else { return (false, nil) }
            UIPasteboard.general.string = t; return (true, nil)
        case "icon":
            // Mit Namen: App-Symbol wechseln. Antwort ist immer das aktive Symbol, leer heißt Standard
            if let n = b["name"] as? String, ["", "Schlicht", "Sonne", "Hell"].contains(n) { try? await UIApplication.shared.setAlternateIconName(n.isEmpty ? nil : n) }
            return (UIApplication.shared.alternateIconName ?? "", nil)
        case "haptic":
            if b["kind"] as? String == "success" { UINotificationFeedbackGenerator().notificationOccurred(.success) } else { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
        case "share":
            if let n = b["name"] as? String, let s = b["data"] as? String, let d = Data(base64Encoded: s) { return (await share(n, d), nil) }
        default: return (nil, "unbekannt: \(type)")
        }
        return (nil, nil)
    }
    // Antwort der KI Stück für Stück an die Seite geben
    private func answer(_ id: Int, _ system: String, _ prompt: String) {
        Task { @MainActor in
            do {
                let full = try await OnDeviceAI.ask(system, prompt) { self.run("ZENIT_NATIVE.ai(\(id), \(self.quote($0)), false)") }
                run("ZENIT_NATIVE.ai(\(id), \(quote(full)), true)")
            } catch { run("ZENIT_NATIVE.ai(\(id), '', true, \(quote(OnDeviceAI.message(error))))") }
        }
    }
    private func askNotifications() async {
        let c = UNUserNotificationCenter.current()
        if await c.notificationSettings().authorizationStatus == .notDetermined { _ = try? await c.requestAuthorization(options: [.alert, .sound]) }
    }
    private func share(_ name: String, _ data: Data) async -> String {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let url = dir.appendingPathComponent((name as NSString).lastPathComponent)
        do { try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true); try data.write(to: url) } catch { return "abort" }
        guard var top = view.window?.rootViewController else { return "abort" }
        while let p = top.presentedViewController { top = p }
        let done: Bool = await withCheckedContinuation { k in
            let s = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            s.popoverPresentationController?.sourceView = view
            s.completionWithItemsHandler = { _, ok, _, _ in k.resume(returning: ok) }
            top.present(s, animated: true)
        }
        try? FileManager.default.removeItem(at: dir)
        return done ? "shared" : "abort"
    }

    // ---------- iOS → Web ----------
    private func run(_ js: String) { if ready { view.evaluateJavaScript(js + ";0") { _, e in if let e { print("JS:", e) } } } else { waiting.append(js) } }
    private func quote(_ s: String) -> String { String(data: try! JSONEncoder().encode(s), encoding: .utf8)! }
    private func takePending() -> [String: Any]? {
        let p = LiveCenter.pending; guard !p.sets.isEmpty || p.restChanged else { return nil }
        LiveCenter.pending = Pending()
        var o: [String: Any] = ["sets": p.sets.map { ["i": $0.i, "j": $0.j, "at": $0.at] }]
        if p.restChanged { o["rest"] = p.rest.map { ["end": $0.end, "total": $0.total] } ?? NSNull() }
        return o
    }
    func resume() {
        if ready { pushGuide() }
        guard ready, let p = takePending(), let d = try? JSONSerialization.data(withJSONObject: p), let s = String(data: d, encoding: .utf8) else { return }
        run("ZENIT_NATIVE.resume(\(s))")
    }
    // Pause oder Überspringen von außen an die Web-App melden
    private func pushGuide() {
        guard let g = GuideCenter.shared.guide else { return }
        run("ZENIT_NATIVE.resume({guide:{id:\(quote(g.id)),start:\(g.start),paused:\(g.paused.map { "\($0)" } ?? "null")}})")
    }
    func route(_ to: String) { run("ZENIT_NATIVE.open(\(quote(to)))") }
    func open(_ url: URL) {
        #if DEBUG
        if url.absoluteString == "\(Shared.scheme)://testdaten" { Task { await HealthCenter.shared.fillForTest() }; return }
        #endif
        if url.scheme == Shared.scheme { route((url.host() ?? "today") + url.path()); return }
        guard url.isFileURL else { return }
        let ok = url.startAccessingSecurityScopedResource(); defer { if ok { url.stopAccessingSecurityScopedResource() } }
        guard let d = try? Data(contentsOf: url) else { return }
        run("ZENIT_NATIVE.file(\(quote(url.lastPathComponent)), \"\(d.base64EncodedString())\")")
    }

    // ---------- Navigation: nur die eigene App im Fenster, alles andere in Safari ----------
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url else { return .cancel }
        if u.scheme == "zenit" || u.scheme == "about" || u.scheme == "blob" { return .allow }
        if u.scheme == "https" { await UIApplication.shared.open(u) }
        return .cancel
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url, u.scheme == "https" { UIApplication.shared.open(u) }
        return nil
    }
    // iOS beendet Web-Prozesse im Hintergrund manchmal: dann frisch laden statt weißer Seite
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { ready = false; w.load(URLRequest(url: URL(string: Self.origin + "index.html")!)) }
    // Kamera für den Barcode-Scanner. iOS fragt einmal selbst nach, danach nicht bei jedem Öffnen noch einmal
    func webView(_ w: WKWebView, decideMediaCapturePermissionsFor o: WKSecurityOrigin, initiatedBy f: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision { o.protocol == "zenit" && type == .camera ? .grant : .deny }
}

struct WebScreen: UIViewRepresentable {
    let web: WebModel
    func makeUIView(context: Context) -> WKWebView { web.view }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

// Liefert die Web-Dateien aus dem App-Paket. Eigene Adresse „zenit://app“, damit Module und Datenbank funktionieren.
final class BundleFiles: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true).standardizedFileURL
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "webmanifest": "application/manifest+json", "png": "image/png", "jpg": "image/jpeg", "woff2": "font/woff2", "glb": "model/gltf-binary", "svg": "image/svg+xml"]
    func webView(_ w: WKWebView, start t: any WKURLSchemeTask) {
        guard let u = t.request.url else { return }
        let path = u.path().removingPercentEncoding ?? "", f = root.appendingPathComponent(path.isEmpty || path == "/" ? "index.html" : path).standardizedFileURL
        guard f.path.hasPrefix(root.path + "/"), let d = try? Data(contentsOf: f) else {
            t.didReceive(HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!); t.didFinish(); return
        }
        let h = ["Content-Type": types[f.pathExtension.lowercased()] ?? "application/octet-stream", "Content-Length": "\(d.count)", "Cache-Control": "no-cache"]
        t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: h)!); t.didReceive(d); t.didFinish()
    }
    func webView(_ w: WKWebView, stop t: any WKURLSchemeTask) {}
}
