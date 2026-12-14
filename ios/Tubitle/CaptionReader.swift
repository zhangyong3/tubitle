import UIKit
import WebKit

@MainActor
final class CaptionReader: NSObject, WKNavigationDelegate {
    private var reader: WKWebView?
    private var continuation: CheckedContinuation<[String: Any], Error>?
    private var timeout: Task<Void, Never>?
    private var video = ""
    private var language = ""
    private var script = ""
    private var started = false

    func load(video: String, language: String, in container: UIView) async throws -> [String: Any] {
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
            configuration.defaultWebpagePreferences.preferredContentMode = .desktop
            configuration.mediaTypesRequiringUserActionForPlayback = .all
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 360, height: 600), configuration: configuration)
            web.navigationDelegate = self
            reader = web
            web.accessibilityElementsHidden = true
            web.isUserInteractionEnabled = false
            web.translatesAutoresizingMaskIntoConstraints = false
            container.insertSubview(web, at: 0)
            let bounds = container.safeAreaLayoutGuide
            NSLayoutConstraint.activate([
                web.leadingAnchor.constraint(equalTo: bounds.leadingAnchor),
                web.trailingAnchor.constraint(equalTo: bounds.trailingAnchor),
                web.topAnchor.constraint(equalTo: bounds.topAnchor),
                web.bottomAnchor.constraint(equalTo: bounds.bottomAnchor),
            ])
            var url = URLComponents(string: "https://www.youtube.com/watch")!
            url.queryItems = [URLQueryItem(name: "app", value: "desktop"), URLQueryItem(name: "v", value: video)]
            web.load(URLRequest(url: url.url!))
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 28_000_000_000)
                if !Task.isCancelled { self?.finish(.success(["error": "CAPTIONS_TIMEOUT"])) }
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let frame = action.targetFrame else { return .cancel }
        if !frame.isMainFrame { return .allow }
        if ["consent.youtube.com", "consent.google.com"].contains(action.request.url?.host ?? "") {
            finish(.success(["error": "CAPTIONS_CONSENT_REQUIRED"]))
            return .cancel
        }
        guard let url = action.request.url, url.scheme == "https",
              ["www.youtube.com", "m.youtube.com"].contains(url.host ?? ""),
              url.path == "/watch",
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: {
                  $0.name == "v" && $0.value == video
              }) == true else { return .cancel }
        return .allow
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        readCaptions(in: webView)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        readCaptions(in: webView)
    }

    private func readCaptions(in webView: WKWebView) {
        guard reader === webView, !started else { return }
        started = true
        Task {
            do {
                let result = try await webView.callAsyncJavaScript(
                    script + """
                    \nif (document.readyState === "loading") {
                        await new Promise((resolve) => {
                            const complete = () => {
                                clearTimeout(timer);
                                document.removeEventListener("DOMContentLoaded", complete);
                                resolve();
                            };
                            const timer = setTimeout(complete, 8000);
                            document.addEventListener("DOMContentLoaded", complete, { once: true });
                        });
                    }
                    return await TubitleYouTubeCaptions.load(video, language);
                    """,
                    arguments: ["video": video, "language": language], contentWorld: .page
                )
                guard reader === webView else { return }
                guard let captions = result as? [String: Any],
                      let data = try? JSONSerialization.data(withJSONObject: captions), data.count <= 2_000_000 else {
                    throw BridgeError(502, "未能读取字幕")
                }
                finish(.success(captions))
            } catch {
                if reader === webView {
                    finish(.success(["error": "CAPTIONS_READER_FAILED"]))
                }
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if reader === webView { finish(.success(["error": "CAPTIONS_NETWORK_ERROR"])) }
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
        reader?.removeFromSuperview()
        reader = nil
        started = false
        pending?.resume(with: result)
    }
}
