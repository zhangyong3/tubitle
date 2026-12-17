import { useEffect, useRef, useState } from 'react';

import { m } from '@/paraglide/messages.js';
import { REVIEW_DICTIONARY_HEIGHT, REVIEW_WORD } from '../../../extension/src/shared/review-messages';

export function ReviewOfflineDictionary({ word, url }: { word: string; url: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(60);
  const frameOrigin = `chrome-extension://${new URL(url).hostname}`;

  function sendWord() {
    frame.current?.contentWindow?.postMessage({ type: REVIEW_WORD, word }, frameOrigin);
  }

  useEffect(() => {
    function onFrameResize(event: MessageEvent) {
      if (event.origin !== frameOrigin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (data?.type === REVIEW_DICTIONARY_HEIGHT && data.word === word &&
        typeof data.height === 'number' && Number.isFinite(data.height) && data.height > 0) {
        setHeight(Math.ceil(data.height));
      }
    }
    window.addEventListener('message', onFrameResize);
    sendWord();
    return () => window.removeEventListener('message', onFrameResize);
  }, [word, frameOrigin]);

  const title = m['tubitle.library.offlineDictionary']();
  return <section className="tt-study-explanation">
    <h3>{title}</h3>
    <iframe
      ref={frame}
      title={title}
      src={url}
      onLoad={sendWord}
      style={{ display: 'block', width: '100%', height, border: 0 }}
    />
  </section>;
}
