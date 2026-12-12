import { useEffect, useRef, useState } from 'react';
import { t } from './shared/i18n';
import { speakDictionaryWord } from './shared/dictionary-speech';
import type { WiktionaryRecording } from './shared/wiktionary-audio';

function DictionarySpeaker({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="dictionary-external dictionary-speaker" type="button" title={label} aria-label={label} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
    </svg>
  </button>;
}

export function DictionaryHeadword({ word, language }: { word: string; language?: string }) {
  const [error, setError] = useState(false);
  const stopSpeech = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    globalThis.speechSynthesis?.getVoices();
    return () => { stopSpeech.current?.(); };
  }, []);

  function play() {
    setError(false);
    stopSpeech.current = speakDictionaryWord(word, language, () => setError(true));
  }

  return <div className="dictionary-headword">
    <div className="dictionary-headword-line">
      <h1 className="word" dir="auto">{word}</h1>
      <DictionarySpeaker label={t('使用设备语音朗读')} onClick={play} />
    </div>
    {error && <p className="brand error" role="status">{t('设备无法朗读此语言。')}</p>}
  </div>;
}

export function DictionaryPronunciation({ word, language, recording, phonetics }: {
  word: string;
  language: string;
  recording?: WiktionaryRecording | null;
  phonetics?: string[];
}) {
  const [recordingAttempted, setRecordingAttempted] = useState(false);
  const [error, setError] = useState('');
  const audio = useRef<HTMLAudioElement | undefined>(undefined);
  const stopSpeech = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    globalThis.speechSynthesis?.getVoices();
    return () => {
      audio.current?.pause();
      audio.current = undefined;
      stopSpeech.current?.();
      stopSpeech.current = undefined;
    };
  }, []);

  function play() {
    setError('');
    audio.current?.pause();
    audio.current = undefined;
    if (recording && !recordingAttempted) {
      setRecordingAttempted(true);
      const player = new Audio();
      player.crossOrigin = 'anonymous';
      player.src = recording.audioUrl;
      audio.current = player;
      const onError = () => {
        if (audio.current === player) setError('音频播放失败，该格式可能不受浏览器支持。');
      };
      player.onerror = onError;
      void player.play().catch(onError);
      return;
    }

    stopSpeech.current = speakDictionaryWord(word, language, () => setError('设备无法朗读此语言。'));
  }

  const label = t(recording && !recordingAttempted ? '播放词典发音' : '使用设备语音朗读');
  return <>
    <div className="dictionary-pronunciation brand">
      {!!phonetics?.length && <span>{phonetics.join(' · ')}</span>}
      {recording !== undefined && (recording || typeof globalThis.SpeechSynthesisUtterance === 'function') &&
        <DictionarySpeaker label={label} onClick={play} />}
    </div>
    {error && <p className="status error" role="status">{t(error)}</p>}
  </>;
}
