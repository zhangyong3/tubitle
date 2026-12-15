import UIKit
import WebKit
import JavaScriptCore

@MainActor
final class CaptionReader: NSObject, WKNavigationDelegate {
    private var reader: WKWebView?
    private var continuation: CheckedContinuation<[String: Any], Error>?
    private var timeout: Task<Void, Never>?
    private var publicTranscript: Task<Void, Never>?
    private var video = ""
    private var language = ""
    private var script = ""
    private var started = false
    private var tablet = false
    private let publicSession: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.timeoutIntervalForRequest = 6
        configuration.timeoutIntervalForResource = 8
        configuration.httpAdditionalHeaders = [
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
        ]
        return URLSession(configuration: configuration, delegate: NoRedirects(), delegateQueue: nil)
    }()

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
        let tablet = container.traitCollection.userInterfaceIdiom == .pad
        self.tablet = tablet
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            if tablet {
                publicTranscript = Task { [weak self] in
                    guard let self else { return }
                    let result = try? await readPublicTranscript(video: video, language: language)
                    guard !Task.isCancelled else { return }
                    if let result { finish(.success(result)) }
                    else { beginWebRead(in: container) }
                }
            } else {
                beginWebRead(in: container)
            }
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: tablet ? 42_000_000_000 : 28_000_000_000)
                if !Task.isCancelled { self?.finish(.success(["error": "CAPTIONS_TIMEOUT"])) }
            }
        }
    }

    private func watchURL(_ video: String) -> URL {
        var url = URLComponents(string: "https://www.youtube.com/watch")!
        url.queryItems = [URLQueryItem(name: "app", value: "desktop"), URLQueryItem(name: "v", value: video)]
        return url.url!
    }

    private func readPublicTranscript(video: String, language: String) async throws -> [String: Any]? {
        let (data, response) = try await publicSession.data(from: watchURL(video))
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 5_000_000,
              let html = String(data: data, encoding: .utf8), let js = JSContext() else { return nil }
        js.evaluateScript("var window = globalThis;")
        js.evaluateScript(script)
        guard let captions = js.objectForKeyedSubscript("TubitleYouTubeCaptions"),
              let plan = captions.invokeMethod("publicTranscriptRequest", withArguments: [html, video, language])?.toDictionary(),
              let endpoint = plan["endpoint"] as? String, ["get_panel", "get_transcript"].contains(endpoint),
              let key = plan["key"] as? String, let body = plan["body"] as? String,
              let language = plan["language"] as? String else { return nil }

        var url = URLComponents(string: "https://www.youtube.com/youtubei/v1/" + endpoint)!
        url.queryItems = [URLQueryItem(name: "key", value: key), URLQueryItem(name: "prettyPrint", value: "false")]
        var request = URLRequest(url: url.url!, timeoutInterval: 6)
        request.httpMethod = "POST"
        request.httpBody = Data(body.utf8)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("https://www.youtube.com", forHTTPHeaderField: "Origin")
        request.setValue(plan["clientName"] as? String, forHTTPHeaderField: "X-Youtube-Client-Name")
        request.setValue(plan["clientVersion"] as? String, forHTTPHeaderField: "X-Youtube-Client-Version")
        request.setValue(plan["visitorId"] as? String, forHTTPHeaderField: "X-Goog-Visitor-Id")

        let (bodyData, bodyResponse) = try await publicSession.data(for: request)
        guard (bodyResponse as? HTTPURLResponse)?.statusCode == 200, bodyData.count <= 2_000_000,
              let text = String(data: bodyData, encoding: .utf8),
              let result = captions.invokeMethod("publicTranscriptResult", withArguments: [text, language])?.toDictionary() as? [String: Any],
              let cues = result["cues"] as? [Any], !cues.isEmpty,
              let encoded = try? JSONSerialization.data(withJSONObject: result), encoded.count <= 2_000_000
        else { return nil }
        return result
    }

    private func beginWebRead(in container: UIView) {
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
        web.load(URLRequest(url: watchURL(video)))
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
                    \nif (!tablet && document.readyState === "loading") {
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
                    return await TubitleYouTubeCaptions.load(video, language, tablet);
                    """,
                    arguments: ["video": video, "language": language, "tablet": tablet], contentWorld: .page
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
        publicTranscript?.cancel()
        publicTranscript = nil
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
