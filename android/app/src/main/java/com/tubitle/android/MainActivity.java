package com.tubitle.android;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String SITE = BuildConfig.SITE_ORIGIN;
    private static final String PLAYER = "com.tubitle.android";
    private static final String PREFIX = "/_android/";
    private static final int PICK_FILE = 51;
    private final ExecutorService workers = Executors.newFixedThreadPool(2);
    private final CaptionTranslator translator = new CaptionTranslator();
    private WebView web;
    private YouTubeCaptions youtubeCaptions;
    private TranscriptDownload transcriptDownload;
    private FrameLayout content;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private ValueCallback<Uri[]> fileCallback;
    private String sharedText = "";
    private boolean appReady;
    private boolean loginPending;

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        web = new WebView(this);
        transcriptDownload = new TranscriptDownload(this, web, workers);
        web.setBackgroundColor(Color.rgb(252, 251, 254));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new Client());
        content = new FrameLayout(this);
        content.setBackgroundColor(Color.rgb(252, 251, 254));
        configureSystemBars();
        try {
            youtubeCaptions = new YouTubeCaptions(this, content);
        } catch (IOException exception) {
            android.util.Log.w("Tubitle", "YouTube caption module unavailable", exception);
        }
        content.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreen != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreen = view;
                fullscreenCallback = callback;
                web.setVisibility(View.INVISIBLE);
                content.addView(view, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            }

            @Override
            public void onHideCustomView() {
                closeFullscreen();
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                    return true;
                } catch (ActivityNotFoundException exception) {
                    fileCallback = null;
                    return false;
                }
            }
        });
        setContentView(content);
        content.requestApplyInsets();
        web.loadUrl(SITE + PREFIX + "index.html");
        acceptIntent(getIntent());
    }

    private void configureSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            android.view.WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(light, light);
            }
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                // Padding the parent gives WebView a viewport inside the safe area, including its fixed dialogs.
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        } else {
            int appearance = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) appearance |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(appearance);
            getWindow().setStatusBarColor(Color.rgb(252, 251, 254));
            if (Build.VERSION.SDK_INT >= 26) getWindow().setNavigationBarColor(Color.rgb(252, 251, 254));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        acceptIntent(intent);
    }

    private void acceptIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            deliverSharedText();
            return;
        }
        Uri uri = intent.getData();
        if (uri == null || !PLAYER.equals(uri.getScheme()) || !"google".equals(uri.getHost())
                || !"/callback".equals(uri.getPath())) return;
        String ticket = uri.getQueryParameter("ticket");
        if (ticket != null && ticket.length() <= 3600 && !loginPending) redeem(ticket);
    }

    private void deliverSharedText() {
        if (!appReady || sharedText == null || sharedText.isEmpty()) return;
        web.evaluateJavascript("window.receiveSharedVideo(" + JSONObject.quote(sharedText) + ")", null);
        sharedText = "";
    }

    private void startGoogle() {
        try {
            byte[] bytes = new byte[32];
            new SecureRandom().nextBytes(bytes);
            String verifier = base64(bytes);
            String challenge = base64(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            getPreferences(MODE_PRIVATE).edit().putString("googleVerifier", verifier).apply();
            openBrowser(Uri.parse(SITE + "/api/auth/android-google?challenge=" + challenge));
        } catch (Exception exception) {
            showLoginError();
        }
    }

    private void redeem(String ticket) {
        String verifier = getPreferences(MODE_PRIVATE).getString("googleVerifier", "");
        if (verifier.isEmpty()) return;
        loginPending = true;
        workers.execute(() -> {
            try {
                JSONObject body = new JSONObject().put("ticket", ticket).put("verifier", verifier);
                Remote response = request(SITE + "/api/auth/android-google", body.toString(), 16384);
                if (response.status != 200 || response.cookie == null) throw new IOException("Login rejected");
                runOnUiThread(() -> CookieManager.getInstance().setCookie(SITE, response.cookie, success -> {
                    loginPending = false;
                    if (!success) {
                        showLoginError();
                        return;
                    }
                    getPreferences(MODE_PRIVATE).edit().remove("googleVerifier").apply();
                    CookieManager.getInstance().flush();
                    if (appReady) web.evaluateJavascript("window.refreshAccount()", null);
                }));
            } catch (Exception exception) {
                runOnUiThread(() -> {
                    loginPending = false;
                    showLoginError();
                });
            }
        });
    }

    private void showLoginError() {
        Toast.makeText(this, "Google 登录未完成，请重试", Toast.LENGTH_LONG).show();
    }

    private void openBrowser(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "未找到可以打开此链接的应用", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreen != null) closeFullscreen();
        else web.evaluateJavascript("window.navigateBack()", null);
    }

    private void closeFullscreen() {
        if (fullscreen == null) return;
        content.removeView(fullscreen);
        fullscreen = null;
        web.setVisibility(View.VISIBLE);
        fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.evaluateJavascript("window.pauseVideo?.()", null);
    }

    @Override
    protected void onDestroy() {
        workers.shutdownNow();
        if (youtubeCaptions != null) youtubeCaptions.cancel();
        new Thread(translator::close).start();
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (transcriptDownload.onActivityResult(request, result, data)) return;
        if (request != PICK_FILE || fileCallback == null) return;
        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
    }

    private final class Client extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            if ((SITE + PREFIX + "index.html").equals(url)) {
                appReady = true;
                deliverSharedText();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            Uri uri = request.getUrl();
            if (PLAYER.equals(uri.getScheme()) && "action".equals(uri.getHost())) {
                if (request.hasGesture() && "/signin".equals(uri.getPath())) startGoogle();
                return true;
            }
            if ("https".equals(uri.getScheme()) && request.hasGesture()) openBrowser(uri);
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if ("https".equals(uri.getScheme()) && PLAYER.equals(uri.getHost()))
                return "/player.html".equals(path) ? asset("player.html") : json(404, "{}");
            if (!"https".equals(uri.getScheme()) || !Uri.parse(SITE).getHost().equals(uri.getHost())
                    || path == null || !path.startsWith(PREFIX)) return null;
            String name = path.substring(PREFIX.length());
            if (Arrays.asList("index.html", "app.js", "app.css", "shared-panel.js", "watch-tools.js", "transcript-pdf.js").contains(name)
                    || name.matches("pdf-fonts/[a-zA-Z0-9_.-]+")) return asset(name);
            boolean appRequest = false;
            for (java.util.Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
                if ("origin".equalsIgnoreCase(header.getKey()) && !SITE.equals(header.getValue()))
                    return json(403, "{\"message\":\"Invalid request source\"}");
                if ("x-tubitle-app".equalsIgnoreCase(header.getKey()) && "1".equals(header.getValue()))
                    appRequest = true;
            }
            // Only the first-party shell can send this header without CORS.
            if (!appRequest) return json(403, "{\"message\":\"Invalid request source\"}");

            if (!"GET".equals(request.getMethod())) return json(405, "{\"message\":\"Method not allowed\"}");
            try {
                return switch (name) {
                    case "youtube-channel", "youtube-search", "youtube-video", "youtube-comments" -> youtubeRequest(name, uri);
                    case "youtube-captions" -> requestYouTubeCaptions(uri);
                    case "save-transcript" -> {
                        String token = uri.getQueryParameter("token");
                        String title = uri.getQueryParameter("title");
                        if (token == null || !token.matches("[a-f0-9-]{36}") || title == null || title.length() > 120)
                            yield json(400, "{}");
                        runOnUiThread(() -> transcriptDownload.save(token, title));
                        yield json(200, "{}");
                    }
                    case "dictionary" -> dictionary(uri);
                    case "translate" -> translate(uri);
                    case "capabilities" -> json(200, new JSONObject().put("localTranslation", translator.available()).toString());
                    default -> json(404, "{\"message\":\"Unavailable\"}");
                };
            } catch (Exception exception) {
                return json(502, "{\"message\":\"服务暂不可用，请稍后重试\"}");
            }
        }
    }

    private WebResourceResponse asset(String name) {
        String mime = name.endsWith(".html") ? "text/html" : name.endsWith(".js") ? "text/javascript"
                : name.endsWith(".css") ? "text/css" : name.endsWith(".json") ? "application/json"
                : name.endsWith(".png") ? "image/png" : "application/octet-stream";
        try {
            return new WebResourceResponse(mime, "UTF-8", getAssets().open(name));
        } catch (IOException exception) {
            return json(404, "{}");
        }
    }

    private WebResourceResponse requestYouTubeCaptions(Uri uri) {
        String id = uri.getQueryParameter("video");
        String language = uri.getQueryParameter("language");
        String requestId = uri.getQueryParameter("request");
        if (id == null || !id.matches("[A-Za-z0-9_-]{11}") || language == null ||
                !language.matches("[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}") ||
                requestId == null || !requestId.matches("[a-f0-9-]{36}"))
            return json(400, "{}");
        runOnUiThread(() -> {
            if (isDestroyed()) return;
            if (youtubeCaptions == null) sendCaptionResult(requestId, YouTubeCaptions.failure("CAPTIONS_UNAVAILABLE"));
            else youtubeCaptions.load(id, language, result -> sendCaptionResult(requestId, result));
        });
        return json(200, "{}");
    }

    private void sendCaptionResult(String requestId, JSONObject result) {
        if (isDestroyed()) return;
        org.json.JSONArray cues = result.optJSONArray("cues");
        android.util.Log.i("Tubitle", cues == null
                ? "Automatic captions: " + result.optString("error", "unavailable") + " " + result.optString("diagnostic")
                : "Automatic captions loaded: " + cues.length());
        web.evaluateJavascript("window.receiveYouTubeCaptions(" + JSONObject.quote(requestId) + "," +
                JSONObject.quote(result.toString()) + ")", null);
    }

    private WebResourceResponse youtubeRequest(String name, Uri uri) throws Exception {
        try {
            YouTubeDataApi api = new YouTubeDataApi(this);
            JSONObject response = switch (name) {
                case "youtube-channel" -> api.channel(uri);
                case "youtube-search" -> api.search(uri);
                case "youtube-video" -> api.video(uri);
                case "youtube-comments" -> api.comments(uri);
                default -> throw new IllegalArgumentException();
            };
            return json(200, response.toString());
        } catch (YouTubeDataApi.Failure error) {
            return json(error.status, new JSONObject().put("message", error.getMessage()).toString());
        }
    }

    private WebResourceResponse dictionary(Uri uri) throws Exception {
        String word = uri.getQueryParameter("word");
        String provider = uri.getQueryParameter("provider");
        if (word == null || word.trim().isEmpty() || word.length() > 100) return json(400, "{}");
        String encoded = Uri.encode(word);
        if ("youdao".equals(provider)) {
            String language = uri.getQueryParameter("language");
            if (!Arrays.asList("en", "ja", "ko", "fr").contains(language == null ? "" : language)) return json(400, "{}");
            Remote result = request("https://dict.youdao.com/jsonapi_s?doctype=json&jsonversion=4&client=web&keyfrom=webdict&t=3&q="
                    + encoded + "&le=" + language, null, 524288);
            return resource(result.status, "application/json", result.body);
        }
        if ("bing".equals(provider)) {
            Remote result = request("https://www.bing.com/dict/search?cc=cn&q=" + encoded, null, 2097152);
            return resource(result.status, "text/html", result.body);
        }
        return json(400, "{}");
    }

    private WebResourceResponse translate(Uri uri) throws Exception {
        String source = uri.getQueryParameter("from");
        String target = uri.getQueryParameter("to");
        String text = uri.getQueryParameter("text");
        if (source == null || target == null || text == null || text.trim().isEmpty() || text.length() > 1200
                || !source.matches("[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?")
                || !target.matches("[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?")) return json(400, "{}");
        try {
            if (!"keyless".equals(uri.getQueryParameter("engine")) && translator.available()) {
                try {
                    return translated(translator.translate(source, target, text));
                } catch (Exception exception) {
                    android.util.Log.i("Tubitle", "On-device subtitle translation unavailable");
                }
            }
            String result = KeylessTranslation.translate(source, target, text);
            android.util.Log.i("Tubitle", "Online subtitle translation succeeded");
            return translated(result);
        } catch (Exception exception) {
            android.util.Log.i("Tubitle", "Online subtitle translation unavailable");
            return json(502, new JSONObject().put("message", "字幕翻译服务暂不可用，请检查网络后重试").toString());
        }
    }

    private static WebResourceResponse translated(String text) throws org.json.JSONException {
        return json(200, new JSONObject().put("translation", text).toString());
    }

    static Remote request(String endpoint, String body, int maxBytes) throws IOException {
        return request(endpoint, body, maxBytes, Collections.emptyMap());
    }

    static Remote request(String endpoint, String body, int maxBytes, java.util.Map<String, String> headers) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(endpoint).openConnection();
        for (java.util.Map.Entry<String, String> header : headers.entrySet())
            connection.setRequestProperty(header.getKey(), header.getValue());
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(15000);
        connection.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
        try {
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (java.io.OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            }
            int status = connection.getResponseCode();
            String cookie = connection.getHeaderField("Set-Cookie");
            boolean successful = status >= 200 && status < 300;
            InputStream response = successful ? connection.getInputStream() : connection.getErrorStream();
            if (response == null) return new Remote(status, "", null);
            try (InputStream stream = response; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int size;
                while ((size = stream.read(buffer)) != -1) {
                    if (output.size() + size > maxBytes) throw new IOException("Response too large");
                    output.write(buffer, 0, size);
                }
                return new Remote(status, new String(output.toByteArray(), StandardCharsets.UTF_8), cookie);
            }
        } finally {
            connection.disconnect();
        }
    }

    static final class Remote {
        final int status;
        final String body;
        final String cookie;
        Remote(int status, String body, String cookie) {
            this.status = status;
            this.body = body;
            this.cookie = cookie;
        }
    }

    private static WebResourceResponse json(int status, String data) {
        return resource(status, "application/json", data);
    }

    private static WebResourceResponse resource(int status, String mime, String data) {
        if (status < 200 || status == 300 || status == 304 || (status >= 300 && status < 400) || status > 599) status = 502;
        return new WebResourceResponse(mime, "UTF-8", status, status == 200 ? "OK" : "Unavailable",
                Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8)));
    }

    private static String base64(byte[] bytes) {
        return Base64.encodeToString(bytes, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE);
    }
}
