import WebKit

@MainActor
final class CaptionReader: NSObject, WKNavigationDelegate {
    private var reader: WKWebView?
    private var continuation: CheckedContinuation<[String: Any], Error>?
    private var timeout: Task<Void, Never>?
    private var video = ""
    private var language = ""
    private var script = ""

    func load(video: String, language: String) async throws -> [String: Any] {
        if script.isEmpty {
            guard let url = MobileAssets.url(for: "youtube-captions.js"),
                  let source = try? String(contentsOf: url, encoding: .utf8) else {
                throw BridgeError(502, "无法载入字幕读取器")
            }
            script = source
        }
        finish(.failure(CancellationError()))
        self.video = video
        self.language = language
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let configuration = WKWebViewConfiguration()
            configuration.websiteDataStore = .nonPersistent()
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 360, height: 600), configuration: configuration)
            web.navigationDelegate = self
            reader = web
            var url = URLComponents(string: "https://www.youtube.com/watch")!
            url.queryItems = [URLQueryItem(name: "app", value: "desktop"), URLQueryItem(name: "v", value: video)]
            web.load(URLRequest(url: url.url!))
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 28_000_000_000)
                if !Task.isCancelled { self?.finish(.failure(BridgeError(504, "读取字幕超时"))) }
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard action.targetFrame?.isMainFrame == true else { return .cancel }
        guard let url = action.request.url, url.scheme == "https",
              ["www.youtube.com", "m.youtube.com"].contains(url.host ?? ""),
              url.path == "/watch",
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: {
                  $0.name == "v" && $0.value == video
              }) == true else { return .cancel }
        return .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard reader === webView else { return }
        Task {
            do {
                let result = try await webView.callAsyncJavaScript(
                    script + "\nreturn await TubitleYouTubeCaptions.load(video, language);",
                    arguments: ["video": video, "language": language], contentWorld: .page
                )
                guard reader === webView else { return }
                guard let captions = result as? [String: Any],
                      let data = try? JSONSerialization.data(withJSONObject: captions), data.count <= 2_000_000 else {
                    throw BridgeError(502, "未能读取字幕")
                }
                finish(.success(captions))
            } catch {
                if reader === webView { finish(.failure(error)) }
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if reader === webView { finish(.failure(error)) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if reader === webView { finish(.failure(BridgeError(502, "未能读取字幕"))) }
    }

    private func finish(_ result: Result<[String: Any], Error>) {
        let pending = continuation
        continuation = nil
        timeout?.cancel()
        timeout = nil
        reader?.navigationDelegate = nil
        reader?.stopLoading()
        reader = nil
        pending?.resume(with: result)
    }
}
