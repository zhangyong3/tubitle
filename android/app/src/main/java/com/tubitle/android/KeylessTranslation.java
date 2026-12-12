package com.tubitle.android;

import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Locale;

final class KeylessTranslation {
    private KeylessTranslation() {}

    static String translate(String source, String target, String text) throws Exception {
        try {
            return google(source, target, text);
        } catch (IOException | org.json.JSONException exception) {
            return edge(source, target, text);
        }
    }

    // Use the same Google and Microsoft request formats as the browser extension.
    static String google(String source, String target, String text) throws Exception {
        Uri url = Uri.parse("https://translate.googleapis.com/translate_a/single").buildUpon()
                .appendQueryParameter("client", "gtx").appendQueryParameter("dt", "t").appendQueryParameter("dj", "1")
                .appendQueryParameter("sl", code(source, false)).appendQueryParameter("tl", code(target, false))
                .appendQueryParameter("q", text).build();
        MainActivity.Remote response = MainActivity.request(url.toString(), null, 131072);
        if (response.status != 200) throw new IOException("Google translation unavailable");
        JSONArray lines = new JSONObject(response.body).getJSONArray("sentences");
        StringBuilder translation = new StringBuilder();
        for (int index = 0; index < lines.length(); index++)
            translation.append(lines.getJSONObject(index).optString("trans"));
        return requireText(translation.toString());
    }

    static String edge(String source, String target, String text) throws Exception {
        Uri url = Uri.parse("https://edge.microsoft.com/translate/translatetext").buildUpon()
                .appendQueryParameter("from", "auto".equals(source) ? "" : code(source, true)).appendQueryParameter("to", code(target, true))
                .appendQueryParameter("isEnterpriseClient", "false").build();
        MainActivity.Remote response = MainActivity.request(url.toString(), new JSONArray().put(text).toString(), 131072);
        if (response.status != 200) throw new IOException("Microsoft translation unavailable");
        JSONArray lines = new JSONArray(response.body).getJSONObject(0).getJSONArray("translations");
        return requireText(lines.getJSONObject(0).optString("text"));
    }


    static String volcengine(String source, String target, String text) throws Exception {
        JSONObject request = new JSONObject()
                .put("source_language", family(source))
                .put("target_language", traditional(target) ? "zh-Hant" : family(target))
                .put("text", text);
        return requireText(object("https://translate.volcengine.com/crx/translate/v1/", request).optString("translation"));
    }

    static String tencent(String source, String target, String text) throws Exception {
        if (traditional(target)) throw new IOException("Tencent Transmart does not support Traditional Chinese");
        JSONObject header = new JSONObject().put("fn", "auto_translation")
                .put("client_key", "browser-chrome-" + java.util.UUID.randomUUID() + "-" + System.currentTimeMillis());
        JSONObject request = new JSONObject().put("header", header).put("type", "plain").put("model_category", "normal")
                .put("source", new JSONObject().put("text_list", new JSONArray().put(text)).put("lang", family(source)))
                .put("target", new JSONObject().put("lang", family(target)));
        JSONArray lines = object("https://transmart.qq.com/api/imt", request).getJSONArray("auto_translation");
        return requireText(lines.optString(0));
    }

    static String microsoft(String source, String target, String text, String key, String endpoint, String region) throws Exception {
        Uri host = Uri.parse(endpoint);
        if (!"https".equals(host.getScheme()) || host.getHost() == null || host.getUserInfo() != null ||
                host.getFragment() != null || host.getQuery() != null) throw new IOException("Invalid translation endpoint");
        Uri.Builder url = Uri.parse(endpoint.replaceFirst("/+$", "") + "/translate").buildUpon()
                .appendQueryParameter("api-version", "3.0").appendQueryParameter("to", code(target, true));
        if (!"auto".equals(source)) url.appendQueryParameter("from", code(source, true));
        java.util.Map<String, String> headers = new java.util.HashMap<>();
        headers.put("Ocp-Apim-Subscription-Key", key);
        headers.put("X-ClientTraceId", java.util.UUID.randomUUID().toString());
        if (region != null && !region.trim().isEmpty()) headers.put("Ocp-Apim-Subscription-Region", region);
        String body = new JSONArray().put(new JSONObject().put("text", text)).toString();
        MainActivity.Remote response = MainActivity.request(url.build().toString(), body, 131072, headers);
        if (response.status != 200) throw new IOException("Microsoft translation unavailable");
        return requireText(new JSONArray(response.body).getJSONObject(0).getJSONArray("translations").getJSONObject(0).optString("text"));
    }

    static String googleCloud(String source, String target, String text, String key) throws Exception {
        Uri url = Uri.parse("https://translation.googleapis.com/language/translate/v2").buildUpon()
                .appendQueryParameter("key", key).build();
        JSONObject payload = new JSONObject().put("q", new JSONArray().put(text))
                .put("target", code(target, false)).put("format", "text");
        if (!"auto".equals(source)) payload.put("source", code(source, false));
        JSONObject translation = object(url.toString(), payload).getJSONObject("data").getJSONArray("translations").getJSONObject(0);
        return requireText(translation.optString("translatedText"));
    }

    private static JSONObject object(String url, JSONObject body) throws Exception {
        MainActivity.Remote response = MainActivity.request(url, body.toString(), 131072);
        if (response.status != 200) throw new IOException("Translation unavailable");
        return new JSONObject(response.body);
    }

    private static String family(String language) {
        return language.toLowerCase(Locale.ROOT).split("-")[0];
    }

    private static boolean traditional(String language) {
        return "zh-TW".equals(code(language, false));
    }

    private static String code(String language, boolean microsoft) {
        String[] parts = language.toLowerCase(Locale.ROOT).split("-");
        if (!"zh".equals(parts[0])) return parts[0];
        boolean traditional = parts.length > 1 && parts[1].matches("tw|hk|mo|hant");
        if (microsoft) return traditional ? "zh-Hant" : "zh-Hans";
        return traditional ? "zh-TW" : "zh-CN";
    }

    private static String requireText(String value) throws IOException {
        String text = value.trim();
        if (text.isEmpty() || text.length() > 20000) throw new IOException("Invalid translation");
        return text;
    }
}
