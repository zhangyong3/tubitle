package com.tubitle.android;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.ValueCallback;

import java.util.Locale;
import java.util.Set;

final class DictionarySpeech {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final TextToSpeech engine;
    private final ValueCallback<String> unavailable;
    private boolean initialized;
    private boolean ready;
    private boolean foreground;
    private boolean closed;
    private long latestSequence;
    private String active;
    private Runnable pending;

    DictionarySpeech(Context context, ValueCallback<String> unavailable) {
        this.unavailable = unavailable;
        engine = new TextToSpeech(context, status -> main.post(() -> initialize(status)));
    }

    private void initialize(int status) {
        if (closed) return;
        initialized = true;
        ready = status == TextToSpeech.SUCCESS;
        if (ready) {
            engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { main.post(() -> finish(id, false)); }
                @Override public void onError(String id) { main.post(() -> finish(id, true)); }
            });
        }
        Runnable deferred = pending;
        pending = null;
        if (deferred != null) deferred.run();
    }

    void request(long sequence, String word, String language) {
        if (closed || sequence <= latestSequence) return;
        latestSequence = sequence;
        stop();
        if (!foreground || word == null) return;
        String id = Long.toString(sequence);
        Runnable play = () -> speak(id, word, Locale.forLanguageTag(language));
        if (initialized) play.run();
        else pending = play;
    }

    private void speak(String id, String word, Locale language) {
        Voice voice = ready ? localVoice(language) : null;
        if (voice == null || engine.setVoice(voice) != TextToSpeech.SUCCESS) {
            unavailable.onReceiveValue(id);
            return;
        }
        active = id;
        if (engine.speak(word, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
            finish(id, true);
        }
    }

    private Voice localVoice(Locale language) {
        Set<Voice> voices = engine.getVoices();
        if (voices == null) return null;
        Voice preferred = engine.getDefaultVoice();
        Voice best = null;
        int bestScore = -1;
        for (Voice voice : voices) {
            Locale locale = voice.getLocale();
            Set<String> features = voice.getFeatures();
            if (!locale.getLanguage().equals(language.getLanguage()) || voice.isNetworkConnectionRequired()
                    || (features != null && features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
            int score = voice.getQuality();
            if (voice.equals(preferred)) score += 1;
            if (locale.equals(language)) score += 1000;
            else if (!language.getCountry().isEmpty() && locale.getCountry().equals(language.getCountry())) score += 1000;
            else if (!language.getScript().isEmpty() && locale.getScript().equals(language.getScript())) score += 1000;
            if (score <= bestScore) continue;
            best = voice;
            bestScore = score;
        }
        return best;
    }

    private void finish(String id, boolean failed) {
        if (!id.equals(active)) return;
        active = null;
        if (failed) unavailable.onReceiveValue(id);
    }

    void setForeground(boolean foreground) {
        this.foreground = foreground;
        if (!foreground) stop();
    }

    private void stop() {
        pending = null;
        if (active != null) {
            active = null;
            engine.stop();
        }
    }

    void close() {
        closed = true;
        stop();
        engine.shutdown();
    }
}
