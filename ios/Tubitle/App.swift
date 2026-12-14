import AuthenticationServices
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

final class TubitleViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, ASWebAuthenticationPresentationContextProviding {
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
    private var googleSession: ASWebAuthenticationSession?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 250 / 255, green: 248 / 255, blue: 253 / 255, alpha: 1)
        let safeArea = view.safeAreaLayoutGuide

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "tubitle")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        bridge.controller = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: safeArea.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor),
            web.topAnchor.constraint(equalTo: safeArea.topAnchor),
            web.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor),
        ])
        loadApp()
    }

    @objc private func loadApp() {
        unavailable?.removeFromSuperview()
        unavailable = nil
        guard let url = MobileAssets.url(for: "index.html"),
              let html = try? String(contentsOf: url, encoding: .utf8) else {
            showUnavailable()
            return
        }
        web.loadSimulatedRequest(URLRequest(url: Self.start), responseHTML: html)
    }

    private func showUnavailable() {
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

    func startGoogleSignIn() async throws -> [String: String] {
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
            return ["cancelled": "1"]
        }
        guard let ticket = components.queryItems?.first(where: { $0.name == "ticket" })?.value,
              !ticket.isEmpty, ticket.count <= 3600 else { throw BridgeError(400, "Google 登录凭据无效") }
        return ["ticket": ticket, "verifier": verifier]
    }

    func promptForYouTubeKey(configured: Bool) async throws -> String? {
        guard presentedViewController == nil else { throw BridgeError(409, "设置窗口已打开") }
        return await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: "YouTube Data API Key",
                message: "请输入限制为 com.tubitle.ios 和 YouTube Data API v3 的密钥。密钥会保存在此设备的钥匙串中。",
                preferredStyle: .alert)
            alert.addTextField { field in
                field.placeholder = "API Key"
                field.isSecureTextEntry = true
                field.autocorrectionType = .no
                field.autocapitalizationType = .none
            }
            alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in continuation.resume(returning: nil) })
            if configured {
                alert.addAction(UIAlertAction(title: "移除本机密钥", style: .destructive) { _ in continuation.resume(returning: "") })
            }
            alert.addAction(UIAlertAction(title: "验证并保存", style: .default) { [weak alert] _ in
                let key = alert?.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines)
                continuation.resume(returning: key?.isEmpty == false ? key : nil)
            })
            present(alert, animated: true)
        }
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
