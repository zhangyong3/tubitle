package com.tubitle.android;

import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONObject;

import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

final class YouTubeDataApi {
    private static final String VIDEO_ID = "[A-Za-z0-9_-]{11}";
    private static final String CHANNEL_ID = "UC[A-Za-z0-9_-]{22}";
    private final Context context;

    YouTubeDataApi(Context context) {
        this.context = context;
    }

    JSONObject cloudCaptions(String action, Uri uri, String token) throws Exception {
        if (!token.isEmpty() && !token.matches("[A-Za-z0-9._~+/-]{1,2048}={0,2}"))
            throw new Failure(400, "OAuth 访问令牌格式无效");
        boolean download = "youtube-caption-download".equals(action);
        Uri.Builder endpoint = Uri.parse("https://youtube.googleapis.com/youtube/v3/captions").buildUpon();
        if (download) {
            String id = parameter(uri, "id", 256);
            if (token.isEmpty() || !id.matches("[A-Za-z0-9_-]{1,256}"))
                throw new Failure(400, "需要 OAuth 访问令牌和有效的字幕轨道");
            endpoint.appendPath(id).appendQueryParameter("tfmt", "vtt");
        } else {
            String video = parameter(uri, "video", 11);
            if (!video.matches(VIDEO_ID)) throw new Failure(400, "视频 ID 无效");
            endpoint.appendQueryParameter("part", "snippet").appendQueryParameter("videoId", video);
        }
        Map<String, String> headers = new LinkedHashMap<>();
        if (token.isEmpty()) {
            if (BuildConfig.YOUTUBE_API_KEY.isEmpty()) throw new Failure(503, "未配置 YouTube Data API Key");
            headers.put("X-Goog-Api-Key", BuildConfig.YOUTUBE_API_KEY);
            headers.put("X-Android-Package", context.getPackageName());
            headers.put("X-Android-Cert", certificateFingerprint());
        } else {
            headers.put("Authorization", "Bearer " + token);
        }
        MainActivity.Remote response = MainActivity.request(endpoint.build().toString(), null, 2 * 1024 * 1024, headers);
        if (response.status != 200) {
            throw new Failure(response.status, download ? "下载失败，请检查令牌和字幕编辑权限" : "YouTube 暂未返回数据");
        }
        if (download) return new JSONObject().put("text", response.body);
        JSONArray result = new JSONArray();
        JSONArray entries = items(new JSONObject(response.body));
        for (int index = 0; index < entries.length(); index++) {
            JSONObject item = entries.getJSONObject(index);
            JSONObject snippet = item.getJSONObject("snippet");
            result.put(new JSONObject().put("id", item.getString("id"))
                    .put("language", snippet.getString("language")).put("name", snippet.optString("name"))
                    .put("automatic", "asr".equalsIgnoreCase(snippet.optString("trackKind"))));
        }
        return new JSONObject().put("tracks", result);
    }

    JSONObject channel(Uri uri) throws Exception {
        String input = parameter(uri, "channel", 120);
        String filter = input.matches(CHANNEL_ID) ? "id" : input.startsWith("@") ? "forHandle" : "forUsername";
        JSONObject channel = items(get("channels", "part", "snippet,contentDetails", filter, input)).optJSONObject(0);
        if (channel == null) throw new Failure(404, "未找到该频道");
        JSONObject result = channelEntity(channel.getString("id"), channel.getJSONObject("snippet"));
        if ("summary".equals(uri.getQueryParameter("view"))) return result;
        String uploads = channel.getJSONObject("contentDetails").getJSONObject("relatedPlaylists").getString("uploads");
        String page = pageToken(uri);
        JSONObject listing = get("playlistItems", "part", "contentDetails", "playlistId", uploads, "maxResults", "15",
                "pageToken", page);
        ArrayList<String> ids = new ArrayList<>();
        JSONArray entries = items(listing);
        for (int index = 0; index < entries.length(); index++) {
            String id = entries.getJSONObject(index).getJSONObject("contentDetails").optString("videoId");
            if (id.matches(VIDEO_ID)) ids.add(id);
        }
        return result.put("videos", videos(ids)).put("nextPage", listing.optString("nextPageToken"));
    }

    JSONObject search(Uri uri) throws Exception {
        String query = parameter(uri, "q", 120);
        String type = uri.getQueryParameter("type");
        if (!"channel".equals(type) && !"video".equals(type)) throw new Failure(400, "搜索类型无效");
        String page = pageToken(uri);
        JSONObject listing = get("search", "part", "snippet", "q", query, "type", type,
                "maxResults", "15", "pageToken", page, "videoEmbeddable", "video".equals(type) ? "true" : "");
        JSONArray results = new JSONArray();
        ArrayList<String> ids = new ArrayList<>();
        JSONArray entries = items(listing);
        for (int index = 0; index < entries.length(); index++) {
            JSONObject entry = entries.getJSONObject(index);
            JSONObject id = entry.getJSONObject("id");
            if ("channel".equals(type)) {
                String channel = id.optString("channelId");
                if (channel.matches(CHANNEL_ID)) results.put(channelEntity(channel, entry.getJSONObject("snippet")));
            } else {
                String video = id.optString("videoId");
                if (video.matches(VIDEO_ID)) ids.add(video);
            }
        }
        if ("video".equals(type)) results = videos(ids);
        return new JSONObject().put("items", results).put("nextPage", listing.optString("nextPageToken"));
    }

    JSONObject video(Uri uri) throws Exception {
        String id = parameter(uri, "id", 11);
        if (!id.matches(VIDEO_ID)) throw new Failure(400, "视频 ID 无效");
        JSONObject result = videos(java.util.Collections.singletonList(id)).optJSONObject(0);
        if (result == null) throw new Failure(404, "未找到该公开视频");
        return result;
    }

    JSONObject comments(Uri uri) throws Exception {
        String id = parameter(uri, "video", 11);
        if (!id.matches(VIDEO_ID)) throw new Failure(400, "视频 ID 无效");
        String parent = uri.getQueryParameter("parent");
        boolean replies = parent != null;
        if (replies && !parent.matches("[A-Za-z0-9_-]{1,180}"))
            throw new Failure(400, "评论 ID 无效");
        JSONObject listing = get(replies ? "comments" : "commentThreads", "part", "snippet",
                replies ? "parentId" : "videoId", replies ? parent : id,
                "order", replies ? "" : "relevance", "textFormat", "plainText",
                "maxResults", "20", "pageToken", pageToken(uri));
        JSONArray result = new JSONArray();
        JSONArray entries = items(listing);
        for (int index = 0; index < entries.length(); index++) {
            JSONObject entry = entries.getJSONObject(index);
            JSONObject thread = entry.getJSONObject("snippet");
            JSONObject comment = replies ? entry : thread.getJSONObject("topLevelComment");
            JSONObject info = comment.getJSONObject("snippet");
            result.put(new JSONObject().put("id", comment.getString("id"))
                    .put("author", info.optString("authorDisplayName")).put("text", info.optString("textDisplay"))
                    .put("avatar", imageUrl(info.optString("authorProfileImageUrl")))
                    .put("published", info.optString("publishedAt")).put("likes", info.optLong("likeCount"))
                    .put("replies", replies ? 0 : thread.optInt("totalReplyCount")));
        }
        return new JSONObject().put("items", result).put("nextPage", listing.optString("nextPageToken"));
    }

    private JSONArray videos(java.util.List<String> ids) throws Exception {
        JSONArray result = new JSONArray();
        if (ids.isEmpty()) return result;
        JSONArray data = items(get("videos", "part", "snippet,contentDetails,status,statistics", "id", TextUtils.join(",", ids)));
        Map<String, JSONObject> byId = new LinkedHashMap<>();
        for (int index = 0; index < data.length(); index++) {
            JSONObject item = data.getJSONObject(index);
            JSONObject snippet = item.getJSONObject("snippet");
            JSONObject status = item.getJSONObject("status");
            if (!"public".equals(status.optString("privacyStatus"))) continue;
            String id = item.getString("id");
            JSONObject statistics = item.optJSONObject("statistics");
            byId.put(id, new JSONObject().put("id", id).put("title", snippet.getString("title"))
                    .put("channel", snippet.optString("channelTitle")).put("channelId", snippet.optString("channelId"))
                    .put("published", snippet.optString("publishedAt")).put("thumbnail", thumbnail(snippet))
                    .put("description", snippet.optString("description"))
                    .put("views", statistics == null ? "" : statistics.optString("viewCount"))
                    .put("likes", statistics == null ? "" : statistics.optString("likeCount"))
                    .put("duration", item.getJSONObject("contentDetails").optString("duration")));
        }
        for (String id : ids) {
            JSONObject item = byId.get(id);
            if (item != null) result.put(item);
        }
        return result;
    }

    private JSONObject channelEntity(String id, JSONObject snippet) throws Exception {
        return new JSONObject().put("id", id).put("title", snippet.getString("title")).put("avatar", thumbnail(snippet));
    }

    private String thumbnail(JSONObject snippet) {
        JSONObject images = snippet.optJSONObject("thumbnails");
        if (images == null) return "";
        for (String size : new String[] { "high", "medium", "default" }) {
            JSONObject image = images.optJSONObject(size);
            if (image == null) continue;
            String url = imageUrl(image.optString("url"));
            if (!url.isEmpty()) return url;
        }
        return "";
    }

    private String imageUrl(String value) {
        Uri uri = Uri.parse(value);
        String host = uri.getHost();
        if ("https".equals(uri.getScheme()) && host != null &&
                (host.equals("i.ytimg.com") || host.equals("yt3.ggpht.com")
                || host.equals("yt3.googleusercontent.com"))) return uri.toString();
        return "";
    }

    private JSONObject get(String endpoint, String... values) throws Exception {
        if (BuildConfig.YOUTUBE_API_KEY.isEmpty()) throw new Failure(503, "此版本尚未配置 YouTube Data API");
        Uri.Builder url = Uri.parse("https://www.googleapis.com/youtube/v3/").buildUpon().appendPath(endpoint);
        for (int index = 0; index < values.length; index += 2) {
            if (!values[index + 1].isEmpty()) url.appendQueryParameter(values[index], values[index + 1]);
        }
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("X-Goog-Api-Key", BuildConfig.YOUTUBE_API_KEY);
        headers.put("X-Android-Package", context.getPackageName());
        headers.put("X-Android-Cert", certificateFingerprint());
        MainActivity.Remote response = MainActivity.request(url.build().toString(), null, 1_048_576, headers);
        if ("commentThreads".equals(endpoint) && response.status == 403 && response.body.contains("\"commentsDisabled\""))
            throw new Failure(403, "该视频已关闭评论");
        if (response.status == 403 || response.status == 429)
            throw new Failure(503, "YouTube API 拒绝请求，请检查密钥限制和当日配额");
        if (response.status != 200) throw new Failure(502, "YouTube 暂时无法返回结果");
        return new JSONObject(response.body);
    }

    @SuppressWarnings("deprecation")
    private String certificateFingerprint() throws Exception {
        PackageManager manager = context.getPackageManager();
        android.content.pm.Signature[] signatures = Build.VERSION.SDK_INT >= 28
                ? manager.getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES)
                    .signingInfo.getApkContentsSigners()
                : manager.getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNATURES).signatures;
        byte[] digest = MessageDigest.getInstance("SHA-1").digest(signatures[0].toByteArray());
        StringBuilder fingerprint = new StringBuilder();
        for (byte value : digest) fingerprint.append(String.format(Locale.ROOT, "%02X", value & 0xff));
        return fingerprint.toString();
    }

    private JSONArray items(JSONObject result) {
        JSONArray items = result.optJSONArray("items");
        return items == null ? new JSONArray() : items;
    }

    private String parameter(Uri uri, String name, int maxLength) throws Failure {
        String value = uri.getQueryParameter(name);
        if (value == null || value.trim().isEmpty() || value.length() > maxLength) throw new Failure(400, "输入无效");
        return value.trim();
    }

    private String pageToken(Uri uri) throws Failure {
        String page = uri.getQueryParameter("page");
        if (page == null || page.isEmpty()) return "";
        if (!page.matches("[A-Za-z0-9_=-]{1,300}")) throw new Failure(400, "分页参数无效");
        return page;
    }

    static final class Failure extends Exception {
        final int status;
        Failure(int status, String message) {
            super(message);
            this.status = status;
        }
    }
}
