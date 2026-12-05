package com.tubitle.android;

final class CaptionTranslator {
    boolean available() { return false; }
    String translate(String source, String target, String text) {
        throw new UnsupportedOperationException("ML Kit is disabled in this build");
    }
    void close() {}
}
