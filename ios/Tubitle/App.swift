import AuthenticationServices
import AVFoundation
import CryptoKit
import Security
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = TubitleViewController()
        self.window = window
        window.makeKeyAndVisible()
    }

    @available(iOS 27.0, *)
    func supportedInterfaceOrientations(for windowScene: UIWindowScene) -> UIInterfaceOrientationMask {
        guard windowScene.traitCollection.userInterfaceIdiom == .pad else { return .allButUpsideDown }
        guard window?.windowScene === windowScene,
              let controller = window?.rootViewController else { return .all }
        return controller.supportedInterfaceOrientations
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? TubitleViewController)?.restorePlayerOrientation()
    }
}

enum MobileAssets {
    static func url(for path: String) -> URL? {
        let root = Bundle.main.resourceURL?.appendingPathComponent("MobileAssets", isDirectory: true)
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        guard let root, !parts.isEmpty, parts.allSatisfy({
            $0.range(of: "^[a-zA-Z0-9_.-]+$", options: .regularExpression) != nil && $0 != "." && $0 != ".."
        }) else { return nil }
        return root.appendingPathComponent(path)
    }

}

final class TubitleViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, UIGestureRecognizerDelegate, UIScrollViewDelegate, ASWebAuthenticationPresentationContextProviding {
    static let start: URL = {
        let host = Bundle.main.infoDictionary?["TubitleSiteHost"] as? String ?? ""
        var url = URLComponents()
        url.scheme = "https"
        url.host = host.isEmpty ? "tubitle.com" : host
        url.path = "/_ios/index.html"
        return url.url ?? URL(string: "https://tubitle.com/_ios/index.html")!
    }()
    private let bridge = MobileBridge()
    private var web: WKWebView!
    private var unavailable: UIButton?
    private var windowConstraints: [NSLayoutConstraint] = []
    private var safeAreaConstraints: [NSLayoutConstraint] = []
    private var playerFullscreen = false
    private var playerPageActive = false
    private var orientationBeforeFullscreen: UIInterfaceOrientationMask = .portrait

    private var isPad: Bool { traitCollection.userInterfaceIdiom == .pad }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        if playerFullscreen { return .landscape }
        if isPad { return playerPageActive ? .portrait : .all }
        return .allButUpsideDown
    }

    override var prefersStatusBarHidden: Bool { playerFullscreen }
    override var prefersHomeIndicatorAutoHidden: Bool { playerFullscreen }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge {
        playerFullscreen ? .all : []
    }

    private var googleSession: ASWebAuthenticationSession?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 250 / 255, green: 248 / 255, blue: 253 / 255, alpha: 1)
        let safeArea = view.safeAreaLayoutGuide

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        if isPad {
            configuration.userContentController.addUserScript(WKUserScript(
                source: "window.TubitleIsPad = true;",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            ))
        }
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "tubitle")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.delegate = self
        web.scrollView.bouncesZoom = false
        web.scrollView.minimumZoomScale = 1.0
        web.scrollView.maximumZoomScale = 1.0
        web.scrollView.pinchGestureRecognizer?.isEnabled = false
        let playerTap = UITapGestureRecognizer(target: self, action: #selector(reportPlayerTap(_:)))
        playerTap.cancelsTouchesInView = false
        playerTap.delaysTouchesEnded = false
        playerTap.delegate = self
        web.addGestureRecognizer(playerTap)
        bridge.controller = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        safeAreaConstraints = [
            web.leadingAnchor.constraint(equalTo: safeArea.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor),
            web.topAnchor.constraint(equalTo: safeArea.topAnchor),
            web.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor),
        ]
        windowConstraints = [
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ]
        NSLayoutConstraint.activate(safeAreaConstraints)
        loadApp()
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        nil
    }

    func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?) {
        scrollView.pinchGestureRecognizer?.isEnabled = false
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        true
    }

    @objc private func reportPlayerTap(_ gesture: UITapGestureRecognizer) {
        guard gesture.state == .ended, web.bounds.width > 0, web.bounds.height > 0 else { return }
        let position = gesture.location(in: web)
        guard web.bounds.contains(position) else { return }
        web.callAsyncJavaScript("window.onNativePlayerTap?.(x, y)",
                                arguments: ["x": position.x / web.bounds.width, "y": position.y / web.bounds.height],
                                in: nil, in: .page, completionHandler: nil)
    }

    func setPlayerPageActive(_ active: Bool) {
        guard isPad, playerPageActive != active else { return }
        playerPageActive = active
        if !active && playerFullscreen {
            setPlayerFullscreen(false)
            return
        }
        setNeedsUpdateOfSupportedInterfaceOrientations()
        if active { requestPlayerOrientation(.portrait) }
    }

    func restorePlayerOrientation() {
        guard isPad, playerPageActive else { return }
        requestPlayerOrientation(playerFullscreen ? .landscape : .portrait)
    }

    private func requestPlayerOrientation(_ orientations: UIInterfaceOrientationMask) {
        view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: orientations)) { error in
            NSLog("Tubitle playback orientation request failed: %@", error.localizedDescription)
        }
    }

    func setPlayerFullscreen(_ active: Bool) {
        guard playerFullscreen != active, !active || !isPad || playerPageActive,
              let scene = view.window?.windowScene else { return }
        if active && !isPad {
            let orientation: UIInterfaceOrientation
            if #available(iOS 26.0, *) {
                orientation = scene.effectiveGeometry.interfaceOrientation
            } else {
                orientation = scene.interfaceOrientation
            }
            switch orientation {
            case .landscapeLeft: orientationBeforeFullscreen = .landscapeLeft
            case .landscapeRight: orientationBeforeFullscreen = .landscapeRight
            default: orientationBeforeFullscreen = .portrait
            }
        }
        playerFullscreen = active
        NSLayoutConstraint.deactivate(active ? safeAreaConstraints : windowConstraints)
        NSLayoutConstraint.activate(active ? windowConstraints : safeAreaConstraints)
        view.backgroundColor = active ? .black : UIColor(red: 250 / 255, green: 248 / 255, blue: 253 / 255, alpha: 1)
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
        setNeedsUpdateOfSupportedInterfaceOrientations()
        if active {
            requestPlayerOrientation(.landscape)
        } else if isPad {
            if playerPageActive { requestPlayerOrientation(.portrait) }
        } else {
            requestPlayerOrientation(orientationBeforeFullscreen)
        }
    }

    @objc private func loadApp() {
        unavailable?.removeFromSuperview()
        unavailable = nil
        guard let url = MobileAssets.url(for: "index.html"),
              let html = try? String(contentsOf: url, encoding: .utf8) else {
            showUnavailable()
            return
        }
        let page = isPad ? html.replacingOccurrences(
            of: "width=device-width,initial-scale=1,viewport-fit=cover",
            with: "width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"
        ) : html
        web.loadSimulatedRequest(URLRequest(url: Self.start), responseHTML: page)
    }

    private func showUnavailable() {
        setPlayerPageActive(false)
        setPlayerFullscreen(false)
        guard unavailable == nil else { return }
        let retry = UIButton(type: .system)
        retry.setTitle("Tubitle 无法加载，轻点重试", for: .normal)
        retry.backgroundColor = .systemBackground
        retry.frame = view.bounds
        retry.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        retry.addTarget(self, action: #selector(loadApp), for: .touchUpInside)
        view.addSubview(retry)
        unavailable = retry
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            NSLog("Tubitle page load failed: %@", error.localizedDescription)
            showUnavailable()
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            NSLog("Tubitle page load failed: %@", error.localizedDescription)
            showUnavailable()
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { showUnavailable() }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("typeof window.receiveSharedVideo === 'function'") { [weak self] value, _ in
            if value as? Bool != true { self?.showUnavailable() }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            showUnavailable()
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard type == .microphone, origin.host == Self.start.host else {
            decisionHandler(.deny)
            return
        }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
        try? session.setActive(true)
        decisionHandler(.grant)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.targetFrame?.isMainFrame == false { return .allow }
        if url == Self.start, action.targetFrame != nil { return .allow }
        if action.navigationType == .linkActivated, ["https", "mailto"].contains(url.scheme ?? "") {
            _ = await UIApplication.shared.open(url)
        }
        return .cancel
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        view.window ?? ASPresentationAnchor()
    }

    func startGoogleSignIn() async throws -> [String: String]? {
        guard googleSession == nil, view.window != nil else { throw BridgeError(409, "Google 登录已打开") }
        var random = Data(count: 32)
        let status = random.withUnsafeMutableBytes { bytes in
            SecRandomCopyBytes(kSecRandomDefault, bytes.count, bytes.baseAddress!)
        }
        guard status == errSecSuccess else { throw BridgeError(500, "无法初始化 Google 登录") }
        func encode(_ bytes: Data) -> String {
            bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        }
        let verifier = encode(random)
        let challenge = encode(Data(SHA256.hash(data: Data(verifier.utf8))))
        var request = URLComponents(url: Self.start, resolvingAgainstBaseURL: false)!
        request.path = "/api/auth/android-google"
        request.queryItems = [.init(name: "challenge", value: challenge), .init(name: "platform", value: "ios")]
        let callbackScheme = "com.tubitle.ios"
        defer { googleSession = nil }
        let callback = try await withCheckedThrowingContinuation { (completion: CheckedContinuation<URL, Error>) in
            let session = ASWebAuthenticationSession(url: request.url!, callbackURLScheme: callbackScheme) { url, error in
                if let url { completion.resume(returning: url) }
                else { completion.resume(throwing: error ?? BridgeError(502, "Google 未返回授权结果")) }
            }
            session.presentationContextProvider = self
            googleSession = session
            if !session.start() { completion.resume(throwing: BridgeError(503, "无法打开 Google 登录")) }
        }
        guard let components = URLComponents(url: callback, resolvingAgainstBaseURL: false),
              components.scheme == callbackScheme, components.host == "google", components.path == "/callback" else {
            throw BridgeError(400, "Google 登录回调无效")
        }
        if components.queryItems?.contains(where: { $0.name == "error" && $0.value == "cancelled" }) == true {
            return nil
        }
        guard let ticket = components.queryItems?.first(where: { $0.name == "ticket" })?.value,
              !ticket.isEmpty, ticket.count <= 3600 else { throw BridgeError(400, "Google 登录凭据无效") }
        return ["ticket": ticket, "verifier": verifier]
    }

    func installGoogleSession(from response: HTTPURLResponse) async throws {
        guard let url = response.url, url.scheme == "https", url.host == Self.start.host else {
            throw BridgeError(502, "Tubitle 登录服务返回了意外的地址")
        }
        let fields = response.allHeaderFields.reduce(into: [String: String]()) { headers, field in
            if let name = field.key as? String, let value = field.value as? String { headers[name] = value }
        }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: fields, for: url)
        guard cookies.contains(where: { $0.name.hasSuffix(".session_token") && $0.isHTTPOnly && $0.isSecure }) else {
            throw BridgeError(502, "Tubitle 未返回可保存的登录会话")
        }
        let store = web.configuration.websiteDataStore.httpCookieStore
        for cookie in cookies { await store.setCookie(cookie) }
    }

    func export(token: String, title: String, suffix: String) async throws {
        guard presentedViewController == nil else { throw BridgeError(409, "已有文件正在分享") }
        defer {
            web.callAsyncJavaScript("window.releaseTranscriptPdf(token)", arguments: ["token": token],
                                    in: nil, in: .page, completionHandler: nil)
        }
        var file = Data()
        let chunkSize = 16_384
        while true {
            let result = try await web.callAsyncJavaScript(
                "return window.readTranscriptPdf(token, offset, size)",
                arguments: ["token": token, "offset": file.count, "size": chunkSize], contentWorld: .page
            )
            guard let base64 = result as? String, let chunk = Data(base64Encoded: base64) else {
                throw BridgeError(400, "无法读取导出的文件")
            }
            file.append(chunk)
            if file.count > 32 * 1024 * 1024 { throw BridgeError(413, "文件太大") }
            if chunk.count < chunkSize { break }
        }
        guard presentedViewController == nil, !file.isEmpty else { throw BridgeError(409, "无法分享文件") }
        let safeTitle = title.components(separatedBy: CharacterSet(charactersIn: "/:\\").union(.controlCharacters))
            .joined(separator: "_").trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        let name = safeTitle.isEmpty ? "Tubitle" : String(safeTitle.prefix(110))
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let url = folder.appendingPathComponent(name.lowercased().hasSuffix("." + suffix) ? name : name + "." + suffix)
        do { try file.write(to: url, options: .atomic) }
        catch {
            try? FileManager.default.removeItem(at: folder)
            throw error
        }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        share.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
        present(share, animated: true)
    }
}
