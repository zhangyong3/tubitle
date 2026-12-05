package com.tubitle.android;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;

import java.util.concurrent.TimeUnit;

final class CaptionTranslator {
    private Translator client;
    private String pair;
    private boolean ready;

    boolean available() { return true; }

    synchronized String translate(String source, String target, String text) throws Exception {
        String from = TranslateLanguage.fromLanguageTag(source);
        String to = TranslateLanguage.fromLanguageTag(target);
        if (source.equals(target)) return text;
        if (from == null || to == null || from.equals(to) || target.matches("(?i)zh-(TW|HK|Hant)"))
            throw new IllegalArgumentException("Unsupported translation pair");
        String key = from + ':' + to;
        if (!key.equals(pair)) {
            close();
            client = Translation.getClient(new TranslatorOptions.Builder().setSourceLanguage(from).setTargetLanguage(to).build());
            pair = key;
        }
        if (!ready) {
            Tasks.await(client.downloadModelIfNeeded(), 90, TimeUnit.SECONDS);
            ready = true;
        }
        return Tasks.await(client.translate(text), 15, TimeUnit.SECONDS);
    }

    synchronized void close() {
        if (client != null) client.close();
        client = null;
        pair = null;
        ready = false;
    }
}
