import { useEffect, useRef } from 'react';
import { Volume2 } from 'lucide-react';
import { toast } from 'sonner';

import { speakDictionaryWord } from '../../../extension/src/shared/dictionary-speech';
import { m } from '@/paraglide/messages.js';

export function FlashcardPronunciation({
  word, language, active,
}: { word: string; language?: string; active: boolean }) {
  const stopSpeech = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!active || !globalThis.speechSynthesis) return;
    const synth = globalThis.speechSynthesis;
    function playWhenReady() {
      if (!stopSpeech.current) stopSpeech.current = speakDictionaryWord(word, language);
      if (stopSpeech.current) synth.removeEventListener('voiceschanged', playWhenReady);
    }
    synth.addEventListener('voiceschanged', playWhenReady);
    playWhenReady();
    return () => {
      synth.removeEventListener('voiceschanged', playWhenReady);
      stopSpeech.current?.();
      stopSpeech.current = undefined;
    };
  }, [active, word, language]);

  const label = m['tubitle.practice.pronounce']();
  return <button className="btn icon ghost word-speaker" type="button" aria-label={label} title={label} onClick={() => {
    stopSpeech.current = speakDictionaryWord(word, language, () => toast.error(m['tubitle.practice.speechUnavailable']()));
  }}>
    <Volume2 aria-hidden />
  </button>;
}
