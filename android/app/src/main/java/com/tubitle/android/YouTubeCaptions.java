package com.tubitle.android;

import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

final class YouTubeCaptions {
    interface Listener {
        void onResult(JSONObject result);
    }

    private static final long LOAD_TIMEOUT_MS = 28000;
    private static final String RESULT = "__tubitleCaptionReadResult";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final FrameLayout container;
    private final String script;
    private WebView reader;
    private int generation;

    YouTubeCaptions(Context context, FrameLayout container) throws IOException {
        this.container = container;
        try (InputStream stream = context.getAssets().open("youtube-captions.js");
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = stream.read(buffer)) != -1) output.write(buffer, 0, count);
            script = output.toString("UTF-8");
        }
    }

    void load(String videoId, String language, Listener listener) {
        cancel();
        final int current = generation;
        WebView page = new WebView(container.getContext());
        reader = page;
        page.setBackgroundColor(Color.TRANSPARENT);
        page.setAlpha(0f);
        page.setImportantForAccessibility(WebView.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setDomStorageEnabled(true);
        String userAgent = page.getSettings().getUserAgentString();
        page.getSettings().setUserAgentString(userAgent
                .replaceFirst("\\(Linux;[^)]*\\)", "(X11; Linux x86_64)")
                .replace(" Mobile Safari", " Safari"));
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false);
        container.addView(page, 0, new FrameLayout.LayoutParams(360, 600));
        page.setWebViewClient(new WebViewClient() {
            private boolean started;

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !isWatchPage(request.getUrl(), videoId);
            }

            private void read(String url) {
                if (started || current != generation || !isWatchPage(Uri.parse(url), videoId)) return;
                started = true;
                String command = script + "\n;window." + RESULT + " = null;" +
                        "TubitleYouTubeCaptions.load(" + JSONObject.quote(videoId) + "," + JSONObject.quote(language) + ")" +
                        ".then(value => window." + RESULT + " = value)" +
                        ".catch(() => window." + RESULT + " = {error:'CAPTIONS_UNAVAILABLE'});";
                page.evaluateJavascript(command, ignored -> poll(current, listener));
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                read(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                read(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) finish(current, listener, failure("NETWORK_ERROR"));
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                finish(current, listener, failure("CAPTIONS_UNAVAILABLE"));
                return true;
            }
        });
        page.loadUrl("https://www.youtube.com/watch?app=desktop&v=" + videoId);
        handler.postDelayed(() -> finish(current, listener, failure("TIMEOUT")), LOAD_TIMEOUT_MS);
    }

    private boolean isWatchPage(Uri uri, String videoId) {
        String host = uri.getHost();
        return "https".equals(uri.getScheme()) && ("www.youtube.com".equals(host) || "m.youtube.com".equals(host))
                && "/watch".equals(uri.getPath()) && videoId.equals(uri.getQueryParameter("v"));
    }

    private void poll(int current, Listener listener) {
        if (current != generation || reader == null) return;
        reader.evaluateJavascript("window." + RESULT, raw -> {
            if (current != generation) return;
            if (raw == null || "null".equals(raw) || "undefined".equals(raw)) {
                handler.postDelayed(() -> poll(current, listener), 450);
                return;
            }
            try {
                finish(current, listener, raw.length() <= 2_000_000
                        ? new JSONObject(raw) : failure("CAPTIONS_UNAVAILABLE"));
            } catch (Exception exception) {
                finish(current, listener, failure("CAPTIONS_UNAVAILABLE"));
            }
        });
    }

    private void finish(int current, Listener listener, JSONObject result) {
        if (current != generation) return;
        cancel();
        listener.onResult(result);
    }

    void cancel() {
        generation++;
        handler.removeCallbacksAndMessages(null);
        if (reader == null) return;
        WebView page = reader;
        reader = null;
        container.removeView(page);
        page.stopLoading();
        page.destroy();
    }

    static JSONObject failure(String code) {
        JSONObject result = new JSONObject();
        try { result.put("error", code); } catch (org.json.JSONException ignored) { }
        return result;
    }
}
