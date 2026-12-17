import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DictionaryDefinition, lookupOfflineWord, type LookupResult } from "./offline-dictionary-definition";
import { initializeI18n, t } from "./shared/i18n";
import { isReviewOrigin } from "./shared/review-bridge";
import { REVIEW_WORD, REVIEW_DICTIONARY_HEIGHT } from "./shared/review-messages";
import { useI18n } from "./shared/use-i18n";

function ReviewDictionary({ word, parentOrigin }: { word: string; parentOrigin: string }) {
  useI18n();
  const content = useRef<HTMLElement>(null);
  const [entry, setEntry] = useState(word);
  const [result, setResult] = useState<LookupResult>();
  const [playbackError, setPlaybackError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let audioUrls: string[] | undefined;
    setResult(undefined);
    setPlaybackError("");
    void lookupOfflineWord(entry).then(value => {
      if (cancelled) for (const url of value.audioUrls ?? []) URL.revokeObjectURL(url);
      else {
        audioUrls = value.audioUrls;
        setResult(value);
      }
    });
    return () => {
      cancelled = true;
      for (const url of audioUrls ?? []) URL.revokeObjectURL(url);
    };
  }, [entry]);

  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      window.parent.postMessage({
        type: REVIEW_DICTIONARY_HEIGHT,
        word,
        height: Math.ceil(element.getBoundingClientRect().height),
      }, parentOrigin);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [parentOrigin, word]);

  return <main ref={content}>
    {playbackError && <p role="status">{t(playbackError)}</p>}
    {result?.definition
      ? <DictionaryDefinition html={result.definition} css={result.css} onSearch={setEntry} onPlaybackError={setPlaybackError} />
      : <p role="status">{t(result?.error ?? (result ? "离线词典中没有找到完全匹配的词条。" : "正在查询离线词典…"))}</p>}
  </main>;
}

initializeI18n(true);
const root = createRoot(document.getElementById("root")!);
window.addEventListener("message", event => {
  if (window.parent === window || event.source !== window.parent || !isReviewOrigin(event.origin)) return;
  if (event.data?.type !== REVIEW_WORD || typeof event.data.word !== "string" || !event.data.word.trim() || event.data.word.length > 2000) return;
  root.render(<ReviewDictionary key={event.data.word} word={event.data.word} parentOrigin={event.origin} />);
});
