package com.tubitle.android;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.util.Base64;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String SITE = BuildConfig.SITE_ORIGIN;
    private static final String PLAYER = "com.tubitle.android";
    private static final String PREFIX = "/_android/";
    private static final int PICK_FILE = 51;
    private static final int PICK_DICTIONARY = 53;
    private static final int REQUEST_AUDIO = 54;
    private PermissionRequest pendingAudioPermission;
    private final ExecutorService workers = Executors.newFixedThreadPool(2);
    private final CaptionTranslator translator = new CaptionTranslator();
    private WebView web;
    private DictionarySpeech dictionarySpeech;
    private YouTubeCaptions youtubeCaptions;
    private TranscriptDownload transcriptDownload;
    private FrameLayout content;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private int requestedOrientationBeforeFullscreen;
    private ValueCallback<Uri[]> fileCallback;
    private String sharedText = "";
    private boolean appReady;
    private CancellationSignal googleSignIn;
    private float tapStartX, tapStartY;
    private int tapSlop;
    private boolean trackingTap;

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        tapSlop = ViewConfiguration.get(this).getScaledTouchSlop();
        web = new WebView(this);
        dictionarySpeech = new DictionarySpeech(this, id -> {
            if (!isDestroyed()) web.evaluateJavascript("window.onDictionarySpeechUnavailable?.(" + JSONObject.quote(id) + ")", null);
        });
        transcriptDownload = new TranscriptDownload(this, web, workers);
        web.setBackgroundColor(Color.rgb(252, 251, 254));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setSupportZoom(false);
        web.getSettings().setBuiltInZoomControls(false);
        web.getSettings().setDisplayZoomControls(false);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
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
                requestedOrientationBeforeFullscreen = getRequestedOrientation();
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                updateFullscreenSystemBars(true);
            }

            @Override
            public void onHideCustomView() {
                closeFullscreen();
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    Uri origin = request.getOrigin();
                    boolean trusted = origin != null && SITE.equalsIgnoreCase(origin.getScheme() + "://" + origin.getAuthority());
                    boolean wantsAudio = Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                    if (!trusted || !wantsAudio) {
                        request.deny();
                        return;
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        if (pendingAudioPermission != null) pendingAudioPermission.deny();
                        pendingAudioPermission = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_AUDIO);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    if (Arrays.asList(params.getAcceptTypes()).contains("application/x-tubitle-dictionary-directory")) {
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), PICK_DICTIONARY);
                    } else {
                        startActivityForResult(params.createIntent(), PICK_FILE);
                    }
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
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(light, light);
            }
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                int types = WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
                if (fullscreen == null) types |= WindowInsets.Type.systemBars();
                android.graphics.Insets bars = insets.getInsets(types);
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            int appearance = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) appearance |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(appearance);
            getWindow().setStatusBarColor(Color.rgb(252, 251, 254));
            if (Build.VERSION.SDK_INT >= 26) getWindow().setNavigationBarColor(Color.rgb(252, 251, 254));
        }
    }

    private void updateFullscreenSystemBars(boolean immersive) {
        content.setBackgroundColor(immersive ? Color.BLACK : Color.rgb(252, 251, 254));
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(immersive ? WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                        : WindowInsetsController.BEHAVIOR_DEFAULT);
                if (immersive) controller.hide(WindowInsets.Type.systemBars());
                else controller.show(WindowInsets.Type.systemBars());
            }
            content.requestApplyInsets();
        } else {
            View decor = getWindow().getDecorView();
            int fullscreenFlags = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            int flags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(immersive ? flags | fullscreenFlags : flags & ~fullscreenFlags);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && fullscreen != null) updateFullscreenSystemBars(true);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_AUDIO && pendingAudioPermission != null) {
            PermissionRequest req = pendingAudioPermission;
            pendingAudioPermission = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                req.deny();
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        dictionarySpeech.setForeground(true);
        if (appReady) web.evaluateJavascript("window.refreshMembershipScreen?.()", null);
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
        }
    }

    private void deliverSharedText() {
        if (!appReady || sharedText == null || sharedText.isEmpty()) return;
        web.evaluateJavascript("window.receiveSharedVideo(" + JSONObject.quote(sharedText) + ")", null);
        sharedText = "";
    }

    private void startGoogle() {
        if (googleSignIn != null) return;
        googleSignIn = new CancellationSignal();
        workers.execute(() -> {
            try {
                Remote result = request(SITE + "/api/config/public", null, 16384);
                if (result.status != 200) throw new IOException("Sign-in configuration unavailable");
                JSONObject config = new JSONObject(result.body).getJSONObject("data");
                String clientId = config.optString("google_client_id");
                if (!"true".equals(config.optString("google_auth_enabled")) || clientId.isEmpty()) {
                    runOnUiThread(() -> finishGoogle("unavailable"));
                    return;
                }
                runOnUiThread(() -> selectGoogleAccount(clientId));
            } catch (Exception exception) {
                runOnUiThread(() -> finishGoogle("network"));
            }
        });
    }

    private void selectGoogleAccount(String clientId) {
        if (isDestroyed()) return;
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String nonce = Base64.encodeToString(bytes, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE);
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(clientId)
                .setNonce(nonce).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager.create(this).getCredentialAsync(this, request, googleSignIn, this::runOnUiThread,
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        if (isDestroyed()) return;
                        if (!(result.getCredential() instanceof CustomCredential credential)
                                || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            finishGoogle("failed");
                            return;
                        }
                        try {
                            String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                            workers.execute(() -> exchangeGoogleToken(token, nonce));
                        } catch (Exception exception) {
                            finishGoogle("failed");
                        }
                    }

                    @Override
                    public void onError(GetCredentialException error) {
                        finishGoogle(error instanceof GetCredentialCancellationException ? "cancelled" : "device");
                    }
                });
    }

    private void exchangeGoogleToken(String token, String nonce) {
        try {
            JSONObject body = new JSONObject().put("provider", "google")
                    .put("idToken", new JSONObject().put("token", token).put("nonce", nonce));
            Remote result = request(SITE + "/api/auth/sign-in/social", body.toString(), 16384, Collections.singletonMap("Origin", SITE));
            boolean hasSession = false;
            for (String cookie : result.cookies) {
                if (cookie.matches("^[^=]+\\.session_token=.*")) hasSession = true;
            }
            if (result.status != 200 || !hasSession) {
                runOnUiThread(() -> finishGoogle("rejected"));
                return;
            }
            JSONObject user = new JSONObject(result.body).getJSONObject("user");
            JSONObject profile = new JSONObject().put("id", user.getString("id"))
                    .put("name", user.optString("name"));
            runOnUiThread(() -> storeGoogleCookies(result.cookies, 0, profile));
        } catch (Exception exception) {
            runOnUiThread(() -> finishGoogle("network"));
        }
    }

    private void storeGoogleCookies(List<String> cookies, int index, JSONObject profile) {
        if (isDestroyed()) return;
        CookieManager manager = CookieManager.getInstance();
        if (index == cookies.size()) {
            manager.flush();
            googleSignIn = null;
            web.evaluateJavascript("window.onGoogleSignIn('success', JSON.parse("
                    + JSONObject.quote(profile.toString()) + "))", null);
            return;
        }
        manager.setCookie(SITE, cookies.get(index), accepted -> {
            if (accepted) storeGoogleCookies(cookies, index + 1, profile);
            else finishGoogle("failed");
        });
    }

    private void finishGoogle(String result) {
        googleSignIn = null;
        if (!isDestroyed()) web.evaluateJavascript("window.onGoogleSignIn(" + JSONObject.quote(result) + ")", null);
    }

    private void openBrowser(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            showWebNotice("未找到可以打开此链接的应用");
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        float x = event.getRawX();
        float y = event.getRawY();
        if (action == MotionEvent.ACTION_DOWN) {
            tapStartX = x;
            tapStartY = y;
            trackingTap = true;
        }
        if (action == MotionEvent.ACTION_CANCEL || event.getPointerCount() != 1
                || Math.hypot(x - tapStartX, y - tapStartY) > tapSlop) trackingTap = false;
        boolean tapped = trackingTap && action == MotionEvent.ACTION_UP
                && event.getEventTime() - event.getDownTime() < ViewConfiguration.getLongPressTimeout();
        if (action == MotionEvent.ACTION_UP) trackingTap = false;
        boolean handled = super.dispatchTouchEvent(event);
        if (handled && tapped && appReady) reportPlayerTap(x, y);
        return handled;
    }

    private void reportPlayerTap(float x, float y) {
        // The player iframe is cross-origin and its touch events do not bubble to the page.
        View viewport = fullscreen != null ? fullscreen : web;
        int[] location = new int[2];
        viewport.getLocationOnScreen(location);
        int width = viewport.getWidth();
        int height = viewport.getHeight();
        if (width == 0 || height == 0) return;
        float localX = (x - location[0]) / width;
        float localY = (y - location[1]) / height;
        if (localX >= 0 && localX < 1 && localY >= 0 && localY < 1) {
            web.evaluateJavascript("window.onNativePlayerTap?.(" + localX + "," + localY + ")", null);
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreen != null) {
            web.evaluateJavascript("window.closeFullscreenStudySheet?.() === true", handled -> {
                if (!"true".equals(handled)) closeFullscreen();
            });
        } else web.evaluateJavascript("window.navigateBack()", null);
    }

    private void showWebNotice(String message) {
        runOnUiThread(() -> {
            if (isDestroyed()) return;
            if (appReady) web.evaluateJavascript("window.showNativeNotice?.(" + JSONObject.quote(message) + ")", null);
            else Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
        });
    }

    private void closeFullscreen() {
        if (fullscreen == null) return;
        content.removeView(fullscreen);
        fullscreen = null;
        web.setVisibility(View.VISIBLE);
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        setRequestedOrientation(requestedOrientationBeforeFullscreen);
        updateFullscreenSystemBars(false);
        callback.onCustomViewHidden();
    }

    @Override
    protected void onPause() {
        super.onPause();
        dictionarySpeech.setForeground(false);
        if (web != null) web.evaluateJavascript("window.pauseVideo?.()", null);
    }

    @Override
    protected void onDestroy() {
        dictionarySpeech.close();
        if (googleSignIn != null) googleSignIn.cancel();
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
        if ((request != PICK_FILE && request != PICK_DICTIONARY) || fileCallback == null) return;
        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        if (request == PICK_FILE) {
            callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        } else if (result != RESULT_OK || data == null || data.getData() == null) {
            callback.onReceiveValue(null);
        } else {
            Uri tree = data.getData();
            workers.execute(() -> {
                Uri[] files = dictionaryFiles(tree);
                runOnUiThread(() -> {
                    if (!isDestroyed()) callback.onReceiveValue(files);
                });
            });
        }
    }


    private Uri[] dictionaryFiles(Uri tree) {
        String id = android.provider.DocumentsContract.getTreeDocumentId(tree);
        Uri children = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
        String documentId = android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID;
        String name = android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME;
        java.util.ArrayList<Uri> files = new java.util.ArrayList<>();
        try (android.database.Cursor cursor = getContentResolver().query(children, new String[]{documentId, name}, null, null, null)) {
            while (cursor != null && cursor.moveToNext() && files.size() < 128) {
                String filename = cursor.getString(1);
                if (filename != null && filename.toLowerCase(java.util.Locale.ROOT).matches(".*\\.(mdx|css|mdd)$")) {
                    files.add(android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0)));
                }
            }
        } catch (RuntimeException error) {
            files.clear();
        }
        if (files.isEmpty()) showWebNotice("所选目录中没有词典文件");
        return files.isEmpty() ? null : files.toArray(new Uri[0]);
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
                if (request.hasGesture() && (SITE + PREFIX + "index.html").equals(view.getUrl())
                        && "/signin".equals(uri.getPath())) startGoogle();
                return true;
            }
            boolean webLink = "https".equals(uri.getScheme()) || "http".equals(uri.getScheme());
            if (webLink && request.hasGesture()) openBrowser(uri);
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
            if (Arrays.asList("index.html", "app.js", "app.css", "auth.js", "study.css", "study-screens.js", "account-screens.js", "podcast-screens.js", "voice-client.js", "voice-screens.js", "google.svg", "tubitle-logo.svg", "shared-panel.js", "watch-tools.js", "transcript-pdf.js").contains(name)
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
                    case "youtube-suggest" -> requestYouTubeSuggest(uri);
                    case "youtube-captions" -> requestYouTubeCaptions(uri);
                    case "youtube-caption-tracks", "youtube-caption-download" -> {
                        try {
                            JSONObject result = new YouTubeDataApi(MainActivity.this).cloudCaptions(
                                    name, uri, requestHeader(request.getRequestHeaders(), "X-Tubitle-YouTube-OAuth"));
                            yield json(200, result.toString());
                        } catch (YouTubeDataApi.Failure error) {
                            yield json(error.status, new JSONObject().put("message", error.getMessage()).toString());
                        }
                    }
                    case "save-transcript" -> {
                        String token = uri.getQueryParameter("token");
                        String title = uri.getQueryParameter("title");
                        if (token == null || !token.matches("[a-f0-9-]{36}") || title == null || title.length() > 120)
                            yield json(400, "{}");
                        boolean text = "text".equals(uri.getQueryParameter("format"));
                        runOnUiThread(() -> transcriptDownload.save(token, title, text));
                        yield json(200, "{}");
                    }
                    case "dictionary" -> dictionary(uri);
                    case "dictionary-speech" -> requestDictionarySpeech(uri);
                    case "translate" -> translate(uri, request.getRequestHeaders());
                    case "capabilities" -> json(200, new JSONObject().put("localTranslation", translator.available()).put("version", BuildConfig.VERSION_NAME).toString());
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
                : name.endsWith(".svg") ? "image/svg+xml"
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

    private WebResourceResponse requestYouTubeSuggest(Uri uri) throws Exception {
        String query = uri.getQueryParameter("q");
        if (query == null || query.trim().isEmpty() || query.length() > 120) {
            return json(200, "{\"items\":[]}");
        }
        String url = "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=" + Uri.encode(query.trim());
        Remote result = request(url, null, 65536);
        org.json.JSONArray items = new org.json.JSONArray();
        if (result.status == 200 && result.body != null) {
            try {
                org.json.JSONArray root = new org.json.JSONArray(result.body);
                org.json.JSONArray list = root.optJSONArray(1);
                if (list != null) {
                    for (int i = 0; i < list.length() && items.length() < 8; i++) {
                        String text = list.optString(i, "").trim();
                        if (!text.isEmpty()) items.put(text);
                    }
                }
            } catch (Exception ignored) {
            }
        }
        return json(200, new JSONObject().put("items", items).toString());
    }

    private WebResourceResponse dictionary(Uri uri) throws Exception {
        String word = uri.getQueryParameter("word");
        String provider = uri.getQueryParameter("provider");
        if (word == null || word.trim().isEmpty() || word.length() > 100) return json(400, "{}");
        String encoded = Uri.encode(word);
        if ("free-dictionary".equals(provider)) {
            String language = uri.getQueryParameter("language");
            if (language == null || !language.matches("[a-z]{2,3}")) return json(400, "{}");
            Remote result = request("https://freedictionaryapi.com/api/v1/entries/" + language + "/" + encoded, null, 1048576);
            return resource(result.status, "application/json", result.body);
        }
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

    private WebResourceResponse requestDictionarySpeech(Uri uri) {
        String order = uri.getQueryParameter("sequence");
        String word = uri.getQueryParameter("word");
        String language = uri.getQueryParameter("language");
        if (order == null || !order.matches("[1-9][0-9]{0,17}")
                || (word != null && (word.trim().isEmpty() || word.length() > 200
                || language == null || !language.matches("[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}")))) {
            return json(400, "{}");
        }
        long sequence = Long.parseLong(order);
        runOnUiThread(() -> dictionarySpeech.request(sequence, word, language));
        return json(200, "{}");
    }

    private WebResourceResponse translate(Uri uri, Map<String, String> headers) throws Exception {
        String source = uri.getQueryParameter("from");
        String target = uri.getQueryParameter("to");
        String text = uri.getQueryParameter("text");
        if (source == null || target == null || text == null || text.trim().isEmpty() || text.length() > 1200
                || (!"auto".equals(source) && !source.matches("[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?"))
                || !target.matches("[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?")) return json(400, "{}");
        try {
            String engine = uri.getQueryParameter("engine");
            if (engine == null) engine = "local";
            switch (engine) {
                case "edge-free": return translated(KeylessTranslation.edge(source, target, text));
                case "google-free": return translated(KeylessTranslation.google(source, target, text));
                case "volcengine-free": return translated(KeylessTranslation.volcengine(source, target, text));
                case "tencent-free":
                    if (target.toLowerCase(java.util.Locale.ROOT).matches("zh-(tw|hant|hk)"))
                        return json(400, new JSONObject().put("message", "腾讯免 Key 翻译不支持繁体中文，请切换引擎").toString());
                    return translated(KeylessTranslation.tencent(source, target, text));
                case "microsoft":
                    return translated(KeylessTranslation.microsoft(source, target, text,
                            requestHeader(headers, "X-Tubitle-Translation-Key"), requestHeader(headers, "X-Tubitle-Translation-Endpoint"),
                            requestHeader(headers, "X-Tubitle-Translation-Region")));
                case "google":
                    return translated(KeylessTranslation.googleCloud(source, target, text, requestHeader(headers, "X-Tubitle-Translation-Key")));
                case "local":
                case "keyless":
                    break;
                default: return json(400, new JSONObject().put("message", "此翻译引擎在安卓端不可用").toString());
            }
            if ("local".equals(engine) && !"auto".equals(source) && translator.available()) {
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

    private static String requestHeader(Map<String, String> headers, String name) {
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (name.equalsIgnoreCase(entry.getKey())) return entry.getValue();
        }
        return "";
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
            List<String> cookies = Collections.emptyList();
            for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                if ("Set-Cookie".equalsIgnoreCase(header.getKey())) cookies = header.getValue();
            }
            boolean successful = status >= 200 && status < 300;
            InputStream response = successful ? connection.getInputStream() : connection.getErrorStream();
            if (response == null) return new Remote(status, "", cookies);
            try (InputStream stream = response; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int size;
                while ((size = stream.read(buffer)) != -1) {
                    if (output.size() + size > maxBytes) throw new IOException("Response too large");
                    output.write(buffer, 0, size);
                }
                return new Remote(status, new String(output.toByteArray(), StandardCharsets.UTF_8), cookies);
            }
        } finally {
            connection.disconnect();
        }
    }

    static final class Remote {
        final int status;
        final String body;
        final List<String> cookies;
        Remote(int status, String body, List<String> cookies) {
            this.status = status;
            this.body = body;
            this.cookies = cookies;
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

}
