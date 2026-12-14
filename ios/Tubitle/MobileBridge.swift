import AuthenticationServices
import AVFoundation
import Foundation
import Security
import WebKit

struct BridgeError: Error {
    let status: Int
    let message: String

    init(_ status: Int, _ message: String) {
        self.status = status
        self.message = message
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

private enum YouTubeKey {
    private static var item: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: Bundle.main.bundleIdentifier ?? "com.tubitle.ios",
         kSecAttrAccount as String: "YouTubeDataAPI"]
    }

    static var saved: String? {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static var active: String {
        saved ?? (Bundle.main.infoDictionary?["TubitleYouTubeKey"] as? String ?? "")
    }

    static func store(_ key: String) throws {
        let status: OSStatus
        if key.isEmpty {
            status = SecItemDelete(item as CFDictionary)
            if status == errSecItemNotFound { return }
        } else {
            let value = [kSecValueData as String: Data(key.utf8)]
            let update = SecItemUpdate(item as CFDictionary, value as CFDictionary)
            if update == errSecItemNotFound {
                var entry = item.merging(value) { _, new in new }
                entry[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
                status = SecItemAdd(entry as CFDictionary, nil)
            } else {
                status = update
            }
        }
        if status == errSecInteractionNotAllowed {
            throw BridgeError(500, "设备钥匙串当前不可用，请解锁 iPhone 后重试")
        }
        guard status == errSecSuccess else {
            throw BridgeError(500, "无法写入设备钥匙串（错误 \(status)）")
        }
    }
}

@MainActor
final class MobileBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var controller: TubitleViewController?
    private let captionReader = CaptionReader()
    private let synthesizer = AVSpeechSynthesizer()
    private var speechSequence: Int64 = 0
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 25
        config.httpShouldSetCookies = false
        return URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              let url = message.frameInfo.request.url,
              url.scheme == "https", url.host == TubitleViewController.start.host, url.port == nil,
              url.path == "/_ios/index.html",
              let payload = message.body as? [String: Any],
              let path = payload["path"] as? String, path.utf8.count <= 12_000,
              let components = URLComponents(string: path),
              components.scheme == nil, components.host == nil else {
            return (nil, "Invalid mobile bridge request")
        }
        let params = (components.queryItems ?? []).reduce(into: [String: String]()) {
            $0[$1.name] = $1.value
        }
        do {
            return (try await dispatch(components.path, params, payload["headers"] as? [String: String] ?? [:]), nil)
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            return (try? json(["cancelled": true]), nil)
        } catch let error as BridgeError {
            return (try? json(["message": error.message], status: error.status), nil)
        } catch {
            return (try? json(["message": "服务暂不可用，请稍后重试"], status: 502), nil)
        }
    }

    private func dispatch(_ action: String, _ params: [String: String], _ headers: [String: String]) async throws -> [String: Any] {
        switch action {
        case "read-asset":
            guard let name = params["name"],
                  name == "player.html" || name == "transcript-pdf.js" || name.hasPrefix("pdf-fonts/"),
                  let url = MobileAssets.url(for: name),
                  let bytes = try? Data(contentsOf: url, options: .mappedIfSafe) else {
                throw BridgeError(404, "应用内资源无法读取")
            }
            return try json(["base64": bytes.base64EncodedString()])
        case "google-sign-in":
            guard let controller else { throw BridgeError(503, "Google 登录暂不可用") }
            return try await json(controller.startGoogleSignIn())
        case "configure-youtube-key":
            guard let controller else { throw BridgeError(503, "无法打开密钥设置") }
            if let key = try await controller.promptForYouTubeKey(configured: YouTubeKey.saved != nil) {
                if !key.isEmpty {
                    guard matches(key, "^[A-Za-z0-9_-]{25,120}$") else { throw BridgeError(400, "API Key 格式无效") }
                    _ = try await youtubeAPI("videos", ["part": "id", "id": "jNQXAC9IVRw"], keyOverride: key)
                }
                try YouTubeKey.store(key)
            }
            return try json(["youtubeConfigured": !YouTubeKey.active.isEmpty])
        case "capabilities":
            return try json(["youtubeConfigured": !YouTubeKey.active.isEmpty, "localTranslation": false, "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""])
        case "youtube-captions-reader":
            return try await json(captionReader.load(video: videoID(params["video"]), language: params["language"] ?? "en"))
        case "youtube-caption-tracks", "youtube-caption-download":
            return try await json(cloudCaptions(action, params, token: headers["X-Tubitle-YouTube-OAuth"] ?? ""))
        case "youtube-channel", "youtube-search", "youtube-video", "youtube-comments":
            return try await json(youtube(action, params))
        case "translate":
            return try await json(["translation": translate(params, headers)])
        case "dictionary":
            return try await dictionary(params)
        case "dictionary-speech":
            try speak(params)
            return try json([:])
        case "save-transcript":
            guard let controller, let token = params["token"], UUID(uuidString: token) != nil else {
                throw BridgeError(400, "导出请求无效")
            }
            try await controller.export(token: token, title: params["title"] ?? "Tubitle",
                                        suffix: params["format"] == "text" ? "txt" : "pdf")
            return try json([:])
        default:
            throw BridgeError(404, "此功能在 iOS 上暂不可用")
        }
    }

    private func speak(_ params: [String: String]) throws {
        guard let sequence = Int64(params["sequence"] ?? ""), sequence > speechSequence else { return }
        speechSequence = sequence
        synthesizer.stopSpeaking(at: .immediate)
        guard let word = params["word"] else { return }
        guard word.count <= 200, let language = params["language"],
              let voice = AVSpeechSynthesisVoice(language: language) else {
            throw BridgeError(400, "设备无法朗读此语言")
        }
        let utterance = AVSpeechUtterance(string: word)
        utterance.voice = voice
        synthesizer.speak(utterance)
    }

    private func dictionary(_ params: [String: String]) async throws -> [String: Any] {
        guard let word = params["word"], !word.isEmpty, word.count <= 100,
              let language = params["language"], matches(language, "^[a-z]{2,3}$") else {
            throw BridgeError(400, "词条无效")
        }
        let url: URL
        var contentType = "application/json"
        switch params["provider"] {
        case "free-dictionary":
            guard let encoded = word.addingPercentEncoding(withAllowedCharacters: .alphanumerics),
                  let entry = URL(string: "https://freedictionaryapi.com/api/v1/entries/\(language)/\(encoded)") else {
                throw BridgeError(400, "词条无效")
            }
            url = entry
        case "youdao":
            url = try makeURL("https://dict.youdao.com/jsonapi_s", [
                "doctype": "json", "jsonversion": "4", "client": "web", "keyfrom": "webdict", "t": "3", "q": word, "le": language,
            ])
        case "bing":
            url = try makeURL("https://www.bing.com/dict/search", ["cc": "cn", "q": word])
            contentType = "text/html"
        default:
            throw BridgeError(400, "词典无效")
        }
        let (data, status) = try await request(URLRequest(url: url))
        return ["body": String(decoding: data, as: UTF8.self), "status": status, "contentType": contentType]
    }

    private func translationLanguage(_ locale: String, microsoft: Bool) -> String {
        let parts = locale.lowercased().split(separator: "-")
        guard parts.first == "zh" else { return parts.first.map(String.init) ?? locale }
        let traditional = parts.dropFirst().first.map { ["tw", "hk", "mo", "hant"].contains($0) } ?? false
        if microsoft { return traditional ? "zh-Hant" : "zh-Hans" }
        return traditional ? "zh-TW" : "zh-CN"
    }

    private func keylessTranslation(_ engine: String, source: String, target: String, text: String) async throws -> String {
        let sourceFamily = source.lowercased().split(separator: "-").first.map(String.init) ?? source
        let targetFamily = target.lowercased().split(separator: "-").first.map(String.init) ?? target
        let traditional = translationLanguage(target, microsoft: false) == "zh-TW"
        let url: URL
        let body: Any?
        switch engine {
        case "google-free":
            url = try makeURL("https://translate.googleapis.com/translate_a/single", [
                "client": "gtx", "dt": "t", "dj": "1", "sl": translationLanguage(source, microsoft: false),
                "tl": translationLanguage(target, microsoft: false), "q": text,
            ])
            body = nil
        case "edge-free":
            url = try makeURL("https://edge.microsoft.com/translate/translatetext", [
                "from": source == "auto" ? "" : translationLanguage(source, microsoft: true),
                "to": translationLanguage(target, microsoft: true), "isEnterpriseClient": "false",
            ])
            body = [text]
        case "volcengine-free":
            url = URL(string: "https://translate.volcengine.com/crx/translate/v1/")!
            body = ["source_language": sourceFamily, "target_language": traditional ? "zh-Hant" : targetFamily, "text": text]
        case "tencent-free":
            guard !traditional else { throw BridgeError(400, "腾讯交互翻译暂不支持繁体中文") }
            url = URL(string: "https://transmart.qq.com/api/imt")!
            body = [
                "header": ["fn": "auto_translation", "client_key": "browser-chrome-\(UUID().uuidString)-\(Int64(Date().timeIntervalSince1970 * 1000))"],
                "type": "plain", "model_category": "normal",
                "source": ["text_list": [text], "lang": sourceFamily], "target": ["lang": targetFamily],
            ] as [String: Any]
        default:
            do { return try await keylessTranslation("google-free", source: source, target: target, text: text) }
            catch { return try await keylessTranslation("edge-free", source: source, target: target, text: text) }
        }
        var req = URLRequest(url: url)
        if let body {
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, status) = try await request(req)
        guard status == 200 else { throw BridgeError(502, "翻译服务暂不可用") }
        let result = try JSONSerialization.jsonObject(with: data)
        let object = result as? [String: Any]
        let sentences = object?["sentences"] as? [[String: Any]]
        let translations = (result as? [[String: Any]])?.first?["translations"] as? [[String: Any]]
        let output = sentences?.compactMap { $0["trans"] as? String }.joined()
            ?? translations?.first?["text"] as? String
            ?? object?["translation"] as? String
            ?? (object?["auto_translation"] as? [String])?.first
        guard let output, !output.isEmpty, output.count <= 20_000 else { throw BridgeError(502, "翻译服务未返回译文") }
        return output
    }

    private func translate(_ params: [String: String], _ headers: [String: String]) async throws -> String {
        guard let text = params["text"], !text.isEmpty, text.count <= 1200,
              let target = params["to"], matches(target, "^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})?$") else {
            throw BridgeError(400, "请检查翻译设置")
        }
        let source = params["from"] ?? "auto"
        let engine = params["engine"] ?? ""
        if ["keyless", "edge-free", "google-free", "volcengine-free", "tencent-free"].contains(engine) {
            return try await keylessTranslation(engine, source: source, target: target, text: text)
        }
        guard let key = headers["X-Tubitle-Translation-Key"], !key.isEmpty else {
            throw BridgeError(400, "请配置翻译 API Key")
        }
        var req: URLRequest
        switch params["engine"] {
        case "google":
            req = URLRequest(url: try makeURL("https://translation.googleapis.com/language/translate/v2", [:]))
            req.setValue(key, forHTTPHeaderField: "X-Goog-Api-Key")
            var body = ["q": text, "target": translationLanguage(target, microsoft: false), "format": "text"]
            if source != "auto" { body["source"] = translationLanguage(source, microsoft: false) }
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        case "microsoft":
            guard let endpoint = headers["X-Tubitle-Translation-Endpoint"],
                  let base = URL(string: endpoint), base.scheme == "https", base.host != nil,
                  base.user == nil, base.password == nil, base.query == nil, base.fragment == nil else {
                throw BridgeError(400, "Microsoft 翻译地址无效")
            }
            let path = base.lastPathComponent == "translate" ? base : base.appendingPathComponent("translate")
            var query = ["api-version": "3.0", "to": translationLanguage(target, microsoft: true)]
            if source != "auto" { query["from"] = translationLanguage(source, microsoft: true) }
            req = URLRequest(url: try makeURL(path.absoluteString, query))
            req.setValue(key, forHTTPHeaderField: "Ocp-Apim-Subscription-Key")
            req.setValue(headers["X-Tubitle-Translation-Region"], forHTTPHeaderField: "Ocp-Apim-Subscription-Region")
            req.httpBody = try JSONSerialization.data(withJSONObject: [["Text": text]])
        default:
            throw BridgeError(400, "请选择 Tubitle 在线翻译或配置翻译 API Key")
        }
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let (data, status) = try await request(req)
        guard status == 200 else { throw BridgeError(502, "翻译服务拒绝请求，请检查配置") }
        let body = try JSONSerialization.jsonObject(with: data)
        let google = ((body as? [String: Any])?["data"] as? [String: Any])?["translations"] as? [[String: Any]]
        let microsoft = (body as? [[String: Any]])?.first?["translations"] as? [[String: Any]]
        if let translation = google?.first?["translatedText"] as? String ?? microsoft?.first?["text"] as? String {
            return translation
        }
        throw BridgeError(502, "翻译服务未返回译文")
    }

    private func youtube(_ action: String, _ params: [String: String]) async throws -> [String: Any] {
        let page = params["page"] ?? ""
        switch action {
        case "youtube-video":
            let id = try videoID(params["id"])
            guard let video = try await videos([id]).first else { throw BridgeError(404, "未找到公开视频") }
            return video
        case "youtube-search":
            let query = params["q"] ?? ""
            let type = params["type"] ?? ""
            guard !query.isEmpty, query.count <= 120, ["channel", "video"].contains(type) else {
                throw BridgeError(400, "搜索条件无效")
            }
            let listing = try await youtubeAPI("search", [
                "part": "snippet", "q": query, "type": type, "maxResults": "15",
                "pageToken": page, "videoEmbeddable": type == "video" ? "true" : "",
            ])
            let entries = items(listing)
            let result = try await (type == "video"
                ? videos(entries.compactMap { ($0["id"] as? [String: Any])?["videoId"] as? String })
                : entries.compactMap { channel($0, id: ($0["id"] as? [String: Any])?["channelId"] as? String) })
            return ["items": result, "nextPage": listing["nextPageToken"] ?? ""]
        case "youtube-channel":
            let reference = params["channel"] ?? ""
            let isID = matches(reference, "^UC[A-Za-z0-9_-]{22}$")
            let field = isID ? "id" : (reference.hasPrefix("@") ? "forHandle" : "forUsername")
            guard isID || matches(reference, "^@?[^/@?#]{1,100}$") else { throw BridgeError(400, "频道 ID 无效") }
            let data = try await youtubeAPI("channels", ["part": "snippet,contentDetails", field: reference])
            guard let item = items(data).first, var result = channel(item, id: item["id"] as? String) else {
                throw BridgeError(404, "未找到该频道")
            }
            if params["view"] == "summary" { return result }
            guard let details = item["contentDetails"] as? [String: Any],
                  let lists = details["relatedPlaylists"] as? [String: Any], let uploads = lists["uploads"] as? String else { return result }
            let listing = try await youtubeAPI("playlistItems", ["part": "contentDetails", "playlistId": uploads,
                                                                  "maxResults": "15", "pageToken": page])
            result["videos"] = try await videos(items(listing).compactMap {
                ($0["contentDetails"] as? [String: Any])?["videoId"] as? String
            })
            result["nextPage"] = listing["nextPageToken"] ?? ""
            return result
        default:
            let id = try videoID(params["video"])
            let parent = params["parent"] ?? ""
            guard parent.isEmpty || matches(parent, "^[A-Za-z0-9_-]{1,180}$") else { throw BridgeError(400, "评论 ID 无效") }
            let listing = try await youtubeAPI(parent.isEmpty ? "commentThreads" : "comments", [
                "part": "snippet", "textFormat": "plainText", "maxResults": "20", "pageToken": page,
                "videoId": parent.isEmpty ? id : "", "parentId": parent, "order": parent.isEmpty ? "relevance" : "",
            ])
            let result = items(listing).compactMap { item -> [String: Any]? in
                let outer = item["snippet"] as? [String: Any]
                let comment = parent.isEmpty ? outer?["topLevelComment"] as? [String: Any] : item
                guard let comment, let info = comment["snippet"] as? [String: Any] else { return nil }
                return ["id": comment["id"] ?? "", "author": info["authorDisplayName"] ?? "", "text": info["textDisplay"] ?? "",
                        "avatar": info["authorProfileImageUrl"] ?? "", "published": info["publishedAt"] ?? "",
                        "likes": info["likeCount"] ?? 0, "replies": outer?["totalReplyCount"] ?? 0]
            }
            return ["items": result, "nextPage": listing["nextPageToken"] ?? ""]
        }
    }

    private func cloudCaptions(_ action: String, _ params: [String: String], token: String) async throws -> [String: Any] {
        guard token.isEmpty || matches(token, "^[A-Za-z0-9._~+/-]{1,2048}={0,2}$") else {
            throw BridgeError(400, "OAuth 访问令牌格式无效")
        }
        if action == "youtube-caption-download" {
            guard !token.isEmpty, let id = params["id"], matches(id, "^[A-Za-z0-9_-]{1,256}$") else {
                throw BridgeError(400, "需要 OAuth 访问令牌和有效的字幕轨道")
            }
            var req = URLRequest(url: try makeURL("https://youtube.googleapis.com/youtube/v3/captions/" + id, ["tfmt": "vtt"]))
            req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            let (data, status) = try await request(req)
            guard status == 200 else { throw BridgeError(status, "下载失败，请检查令牌和字幕编辑权限") }
            return ["text": String(decoding: data, as: UTF8.self)]
        }
        let id = try videoID(params["video"])
        let data = try await youtubeAPI("captions", ["part": "snippet", "videoId": id], token: token)
        let tracks = items(data).compactMap { item -> [String: Any]? in
            guard let id = item["id"] as? String, let snippet = item["snippet"] as? [String: Any],
                  let language = snippet["language"] as? String else { return nil }
            return ["id": id, "language": language, "name": snippet["name"] ?? "",
                    "automatic": snippet["trackKind"] as? String == "ASR"]
        }
        return ["tracks": tracks]
    }

    private func youtubeAPI(_ endpoint: String, _ query: [String: String], token: String = "", keyOverride: String? = nil) async throws -> [String: Any] {
        let key = keyOverride ?? YouTubeKey.active
        guard !key.isEmpty || !token.isEmpty else {
            throw BridgeError(503, "请在「我的 → 设置」配置 YouTube Data API Key")
        }
        var request = URLRequest(url: try makeURL("https://youtube.googleapis.com/youtube/v3/" + endpoint, query))
        if token.isEmpty { request.setValue(key, forHTTPHeaderField: "X-Goog-Api-Key") }
        else { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        request.setValue(Bundle.main.bundleIdentifier, forHTTPHeaderField: "X-Ios-Bundle-Identifier")
        let data: Data
        let status: Int
        do {
            (data, status) = try await self.request(request)
        } catch let error as URLError {
            throw BridgeError(502, Self.youtubeConnectionMessage(error.code))
        }
        guard status == 200 else {
            throw BridgeError(status, Self.youtubeAPIMessage(data, status: status))
        }
        guard let result = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw BridgeError(502, "YouTube 返回的内容无法读取")
        }
        return result
    }

    private static func youtubeConnectionMessage(_ code: URLError.Code) -> String {
        switch code {
        case .notConnectedToInternet, .networkConnectionLost:
            return "网络未连接或已断开，无法验证 YouTube API Key"
        case .timedOut:
            return "连接 YouTube API 超时，请检查 iPhone 能否访问 YouTube 后重试"
        case .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost:
            return "iPhone 无法连接 YouTube API，请检查网络后重试"
        default:
            return "无法连接 YouTube API（网络错误 \(code.rawValue)）"
        }
    }

    private static func youtubeAPIMessage(_ data: Data, status: Int) -> String {
        let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let error = payload?["error"] as? [String: Any]
        let entries = (error?["details"] as? [[String: Any]] ?? []) + (error?["errors"] as? [[String: Any]] ?? [])
        let reasons = Set(entries.compactMap { $0["reason"] as? String })
        if !reasons.isDisjoint(with: ["API_KEY_IOS_APP_BLOCKED", "API_KEY_ANDROID_APP_BLOCKED", "API_KEY_HTTP_REFERRER_BLOCKED", "API_KEY_IP_ADDRESS_BLOCKED"]) {
            let bundleID = Bundle.main.bundleIdentifier ?? "com.tubitle.ios"
            return "Google 拒绝了应用限制验证，请确认 API Key 绑定到当前 iOS 包名 \(bundleID)"
        }
        if !reasons.isDisjoint(with: ["API_KEY_INVALID", "API_KEY_NOT_FOUND", "keyInvalid"]) {
            return "Google 未识别此 API Key，请从控制台复制完整的 iOS 密钥"
        }
        if !reasons.isDisjoint(with: ["API_KEY_SERVICE_BLOCKED", "SERVICE_DISABLED", "accessNotConfigured"]) {
            return "Google 拒绝访问 YouTube Data API v3，请检查项目是否已启用该 API，以及密钥的 API 限制"
        }
        if status == 429 || !reasons.isDisjoint(with: ["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "RATE_LIMIT_EXCEEDED"]) {
            return "YouTube Data API 配额或请求频率已达上限，请查看项目配额"
        }
        if reasons.contains("commentsDisabled") { return "该视频已关闭评论" }
        if status == 403 { return "YouTube 拒绝了请求（HTTP 403），请检查 API Key 的应用和 API 限制" }
        return "YouTube API 请求失败（HTTP \(status)）"
    }

    private func videos(_ ids: [String]) async throws -> [[String: Any]] {
        guard !ids.isEmpty else { return [] }
        let data = try await youtubeAPI("videos", ["part": "snippet,contentDetails,status,statistics", "id": ids.joined(separator: ",")])
        var found: [String: [String: Any]] = [:]
        for record in items(data) {
            guard let id = record["id"] as? String, let snippet = record["snippet"] as? [String: Any],
                  let status = record["status"] as? [String: Any], status["privacyStatus"] as? String == "public" else { continue }
            let statistics = record["statistics"] as? [String: Any]
            let details = record["contentDetails"] as? [String: Any]
            found[id] = [
                "id": id, "title": snippet["title"] ?? "", "channel": snippet["channelTitle"] ?? "",
                "channelId": snippet["channelId"] ?? "", "published": snippet["publishedAt"] ?? "",
                "thumbnail": thumbnail(snippet), "description": snippet["description"] ?? "",
                "views": statistics?["viewCount"] ?? "", "likes": statistics?["likeCount"] ?? "",
                "duration": details?["duration"] ?? "",
            ]
        }
        return ids.compactMap { found[$0] }
    }

    private func channel(_ item: [String: Any], id: String?) -> [String: Any]? {
        guard let id, let snippet = item["snippet"] as? [String: Any] else { return nil }
        return ["id": id, "title": snippet["title"] ?? "", "avatar": thumbnail(snippet)]
    }

    private func thumbnail(_ snippet: [String: Any]) -> String {
        guard let thumbnails = snippet["thumbnails"] as? [String: [String: Any]] else { return "" }
        return ["high", "medium", "default"].compactMap { thumbnails[$0]?["url"] as? String }.first ?? ""
    }

    private func items(_ response: [String: Any]) -> [[String: Any]] {
        response["items"] as? [[String: Any]] ?? []
    }

    private func videoID(_ value: String?) throws -> String {
        guard let value, matches(value, "^[A-Za-z0-9_-]{11}$") else { throw BridgeError(400, "视频 ID 无效") }
        return value
    }

    private func matches(_ value: String, _ pattern: String) -> Bool {
        value.range(of: pattern, options: .regularExpression) != nil
    }

    private func makeURL(_ base: String, _ values: [String: String]) throws -> URL {
        guard var parts = URLComponents(string: base) else { throw BridgeError(400, "地址无效") }
        parts.queryItems = values.filter { !$0.value.isEmpty }.map { URLQueryItem(name: $0.key, value: $0.value) }
        guard let url = parts.url else { throw BridgeError(400, "地址无效") }
        return url
    }

    private func request(_ request: URLRequest) async throws -> (Data, Int) {
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse, !(300..<400).contains(http.statusCode) else {
            throw BridgeError(502, "服务返回了意外的重定向")
        }
        let limit = 2 * 1024 * 1024
        guard response.expectedContentLength <= limit else { throw BridgeError(502, "服务响应过大") }
        var data = Data()
        for try await byte in bytes {
            guard data.count < limit else { throw BridgeError(502, "服务响应过大") }
            data.append(byte)
        }
        return (data, http.statusCode)
    }

    private func json(_ object: [String: Any], status: Int = 200) throws -> [String: Any] {
        let data = try JSONSerialization.data(withJSONObject: object)
        return ["body": String(decoding: data, as: UTF8.self), "status": status, "contentType": "application/json"]
    }
}
