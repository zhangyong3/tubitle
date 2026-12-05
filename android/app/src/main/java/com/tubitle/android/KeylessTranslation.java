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
    private static String google(String source, String target, String text) throws Exception {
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

    private static String edge(String source, String target, String text) throws Exception {
        Uri url = Uri.parse("https://edge.microsoft.com/translate/translatetext").buildUpon()
                .appendQueryParameter("from", code(source, true)).appendQueryParameter("to", code(target, true))
                .appendQueryParameter("isEnterpriseClient", "false").build();
        MainActivity.Remote response = MainActivity.request(url.toString(), new JSONArray().put(text).toString(), 131072);
        if (response.status != 200) throw new IOException("Microsoft translation unavailable");
        JSONArray lines = new JSONArray(response.body).getJSONObject(0).getJSONArray("translations");
        return requireText(lines.getJSONObject(0).optString("text"));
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
