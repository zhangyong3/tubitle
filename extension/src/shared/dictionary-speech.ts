import { dictionaryLanguage, languageFamily } from "./languages";

// Chrome exposes macOS novelty and Eloquence voices by name, without their native traits.
const NOVELTY_VOICES = new Set([
  "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Good News",
  "Jester", "Organ", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
]);
const LEGACY_VOICES = new Set([
  "Eddy", "Flo", "Fred", "Grandma", "Grandpa", "Junior", "Kathy", "Ralph", "Reed",
  "Rocko", "Sandy", "Shelley",
]);

let activeSpeech: SpeechSynthesisUtterance | undefined;

function voiceName(voice: SpeechSynthesisVoice): string {
  return voice.name.split(" (")[0]!;
}

function selectLocalVoice(voices: SpeechSynthesisVoice[], family: string, preferredLanguage: string) {
  const candidates = voices.filter(voice =>
    voice.localService && languageFamily(voice.lang) === family && !NOVELTY_VOICES.has(voiceName(voice))
  );
  const regular = candidates.filter(voice => !LEGACY_VOICES.has(voiceName(voice)));
  const eligible = regular.length ? regular : candidates;
  const regional = eligible.filter(voice => voice.lang.toLowerCase() === preferredLanguage.toLowerCase());
  const matching = regional.length ? regional : eligible;
  return matching.find(voice => /\b(?:premium|enhanced|natural)\b/i.test(voice.name))
    ?? matching.find(voice => voice.default)
    ?? matching.find(voice => family === "en" && voice.lang.toLowerCase() === "en-us")
    ?? matching[0];
}

export function speakDictionaryWord(word: string, language = "", onError?: () => void): (() => void) | undefined {
  const synthesizer = globalThis.speechSynthesis;
  if (!synthesizer || typeof globalThis.SpeechSynthesisUtterance !== "function") {
    onError?.();
    return;
  }
  const detected = dictionaryLanguage(word, language);
  const family = detected === "auto" || detected === "und" ? "en" : detected;
  const preferredLanguage = languageFamily(language) === family ? language : family;
  const voice = selectLocalVoice(synthesizer.getVoices(), family, preferredLanguage);
  if (!voice) {
    onError?.();
    return;
  }

  const speech = new SpeechSynthesisUtterance(word);
  speech.lang = voice.lang;
  speech.voice = voice;
  speech.onend = () => {
    if (activeSpeech === speech) activeSpeech = undefined;
  };
  const fail = () => {
    if (activeSpeech !== speech) return;
    activeSpeech = undefined;
    onError?.();
  };
  speech.onerror = fail;
  activeSpeech = speech;
  try {
    synthesizer.cancel();
    synthesizer.speak(speech);
  } catch {
    fail();
    return;
  }
  return () => {
    if (activeSpeech !== speech) return;
    activeSpeech = undefined;
    synthesizer.cancel();
  };
}
