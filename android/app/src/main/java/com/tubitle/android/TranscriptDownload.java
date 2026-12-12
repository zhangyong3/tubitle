package com.tubitle.android;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebView;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;

final class TranscriptDownload {
    private static final int CREATE_DOCUMENT = 52;
    private static final int BLOCK = 48 * 1024; // Keep WebView evaluation results below Binder limits.
    private static final int MAX_BYTES = 32 * 1024 * 1024;

    private final Activity activity;
    private final WebView web;
    private final ExecutorService workers;
    private ByteArrayOutputStream pending;
    private boolean plainText;

    TranscriptDownload(Activity activity, WebView web, ExecutorService workers) {
        this.activity = activity;
        this.web = web;
        this.workers = workers;
    }

    void save(String token, String title, boolean text) {
        if (activity.isDestroyed()) return;
        if (pending != null) {
            release(token);
            announce("请先完成正在保存的文件");
            return;
        }
        plainText = text;
        pending = new ByteArrayOutputStream();
        read(token, title, 0);
    }

    private void read(String token, String title, int offset) {
        web.evaluateJavascript("window.readTranscriptPdf(" + JSONObject.quote(token) + "," + offset + "," + BLOCK + ")", raw -> {
            try {
                Object value = new JSONTokener(raw == null ? "null" : raw).nextValue();
                if (!(value instanceof String text)) throw new IOException("Missing document");
                if (text.isEmpty()) {
                    if (pending.size() == 0) throw new IOException("Empty document");
                    release(token);
                    Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(plainText ? "text/plain" : "application/pdf")
                            .putExtra(Intent.EXTRA_TITLE, plainText && !title.endsWith(".txt") ? title + ".txt" : title);
                    activity.startActivityForResult(picker, CREATE_DOCUMENT);
                    return;
                }
                byte[] bytes = Base64.decode(text, Base64.DEFAULT);
                if (bytes.length > BLOCK || offset + bytes.length > MAX_BYTES || bytes.length == 0)
                    throw new IOException("Invalid document block");
                pending.write(bytes);
                read(token, title, offset + bytes.length);
            } catch (ActivityNotFoundException exception) {
                fail(token, "手机上没有可保存文件的应用");
            } catch (Exception exception) {
                fail(token, "暂时无法保存文件");
            }
        });
    }

    private void fail(String token, String message) {
        pending = null;
        release(token);
        announce(message);
    }

    private void release(String token) {
        web.evaluateJavascript("window.releaseTranscriptPdf(" + JSONObject.quote(token) + ")", null);
    }

    boolean onActivityResult(int request, int result, Intent data) {
        if (request != CREATE_DOCUMENT) return false;
        ByteArrayOutputStream bytes = pending;
        boolean text = plainText;
        pending = null;
        Uri uri = data == null ? null : data.getData();
        if (result != Activity.RESULT_OK || uri == null || bytes == null) return true;
        workers.execute(() -> {
            try (OutputStream file = activity.getContentResolver().openOutputStream(uri, "w")) {
                if (file == null) throw new IOException("Missing destination");
                bytes.writeTo(file);
                announce(text ? "播客脚本已保存" : "字幕 PDF 已保存");
            } catch (IOException | SecurityException error) {
                announce("无法写入所选文件");
            }
        });
        return true;
    }

    private void announce(String text) {
        activity.runOnUiThread(() -> {
            if (!activity.isDestroyed())
                web.evaluateJavascript("window.showNativeNotice?.(" + JSONObject.quote(text) + ")", null);
        });
    }
}
