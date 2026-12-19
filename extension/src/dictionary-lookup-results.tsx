import { PanelError } from "./panel-errors";
import { useEffect, useId, useState } from "react";
import { DictionaryDefinition, lookupOfflineWord, type LookupResult } from "./offline-dictionary-definition";
import { OnlineDictionaries } from "./online-dictionaries";
import { dictionaryLanguage } from "./shared/languages";
import { t } from "./shared/i18n";
import type { LearningOwner } from "./shared/learning-sync";
import type { ExtensionSettings } from "./shared/types";

export interface DictionaryLookupConfig {
  providers: ExtensionSettings["onlineDictionaries"];
  customDictionaries: ExtensionSettings["customDictionaries"];
  targetLanguage: string;
  offlineConfigured: boolean;
  offlineRevision: number;
  historyDays: number;
}

export function DictionaryLookupResults({ word, sourceLanguage, config, onSearch, recordId, owner }: {
  word: string;
  sourceLanguage?: string;
  config: DictionaryLookupConfig;
  onSearch: (word: string) => void;
  recordId?: string;
  owner?: LearningOwner;
}) {
  const { providers, customDictionaries, targetLanguage, offlineConfigured, offlineRevision, historyDays } = config;
  const [result, setResult] = useState<LookupResult>();
  const [playbackError, setPlaybackError] = useState("");
  const offlineHeading = useId();

  useEffect(() => {
    setResult(undefined);
    setPlaybackError("");
    if (!offlineConfigured) return;
    let cancelled = false;
    let urls: string[] | undefined;
    void lookupOfflineWord(word).then((next) => {
      if (cancelled) {
        for (const url of next.audioUrls ?? []) URL.revokeObjectURL(url);
        return;
      }
      urls = next.audioUrls;
      setResult(next);
    });
    return () => {
      cancelled = true;
      for (const url of urls ?? []) URL.revokeObjectURL(url);
    };
  }, [word, offlineConfigured, offlineRevision]);

  return <>
    {offlineConfigured && <section className="dictionary-source" aria-labelledby={offlineHeading}>
      <h2 id={offlineHeading}>{t("离线词典")}</h2>
      {playbackError && <PanelError message={t(playbackError)} />}
      {!result ? <div className="status" role="status">{t("正在查询离线词典…")}</div>
        : result.error ? <PanelError message={t(result.error)} />
        : result.definition ? <DictionaryDefinition html={result.definition} css={result.css}
          onSearch={onSearch} onPlaybackError={setPlaybackError} />
        : <div className="status empty">{t("离线词典中没有找到完全匹配的词条。")}</div>}
    </section>}
    <OnlineDictionaries word={word} language={dictionaryLanguage(word, sourceLanguage)} targetLanguage={targetLanguage}
      providers={providers} customDictionaries={customDictionaries} offlineConfigured={offlineConfigured}
      historyDays={historyDays} recordId={recordId} owner={owner} />
    {offlineConfigured && !!result?.suggestions.length && <div className="suggestions">
      <div className="brand">{t("相关词条")}</div>
      {result.suggestions.map((suggestion) => <button type="button" key={suggestion}
        onClick={() => onSearch(suggestion)}>{suggestion}</button>)}
    </div>}
  </>;
}
