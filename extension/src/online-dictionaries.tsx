import { PanelError } from "./panel-errors";
import { presentDictionaryResult } from "./shared/dictionary-translation";
import { persistDictionarySnapshot, type DictionarySnapshot } from "./shared/dictionary-snapshots";
import { useEffect, useState } from 'react';
import { DictionaryPronunciation } from './dictionary-pronunciation';
import { t } from './shared/i18n';
import { customDictionaryUrl, parseCustomDictionaryUrl, type CustomDictionary } from './shared/custom-dictionaries';
import { FREE_DICTIONARY_LICENSE, FREE_DICTIONARY_NAME, FREE_DICTIONARY_SITE } from './shared/free-dictionary';
import { languageFamily } from './shared/languages';
import { DEFAULT_ONLINE_DICTIONARY, ONLINE_DICTIONARIES, dictionaryPermissionOrigins, dictionaryQueryLanguage, dictionaryUrl, lookupDictionaryWithFallback, type OnlineDictionary, type OnlineDictionaryResult } from './shared/online-dictionaries';
import type { LearningOwner } from './shared/learning-sync';
import { saveWordNetLookup } from './shared/sidebar-history';
import { WORDNET_NAME, WORDNET_TERMS, WORDNET_LICENSE, PRINCETON_LICENSE } from './shared/wordnet';
import { lookupWiktionaryRecording, WIKTIONARY_ORIGIN, type WiktionaryRecording } from './shared/wiktionary-audio';
async function hasDictionaryAccess(origins: string[]): Promise<boolean> {
  if (chrome.permissions?.contains) return chrome.permissions.contains({ origins });
  const reply = await chrome.runtime.sendMessage({ type: "CHECK_DICTIONARY_ACCESS", origins });
  return reply?.ok && reply.data === true;
}

interface State {
  result?: OnlineDictionaryResult;
  localized?: OnlineDictionaryResult;
  error?: string;
  language?: string;
  translationError?: string;
  recording?: WiktionaryRecording | null;
  needsPermission?: boolean;
}
export function OnlineDictionaries({word,language,targetLanguage,providers,customDictionaries = [],offlineConfigured,historyDays,recordId,owner}:{word:string;language:string;targetLanguage:string;providers:OnlineDictionary[];customDictionaries?:CustomDictionary[];offlineConfigured?:boolean;historyDays:number;recordId?:string;owner?:LearningOwner}) {
  const [states,setStates]=useState<Partial<Record<OnlineDictionary,State>>>({});
  const [retry,setRetry]=useState(0);
  const [failedPopupHref, setFailedPopupHref] = useState("");
  useEffect(()=>{
    const controller=new AbortController();setStates({});
    for(const provider of providers){
      if (!dictionaryQueryLanguage(provider, language)) continue;
      void (async()=>{
        const allowed = await hasDictionaryAccess(dictionaryPermissionOrigins(provider));
        controller.signal.throwIfAborted();
        if (!allowed) {
          setStates(current => ({ ...current, [provider]: { needsPermission: true } }));
          return;
        }
        const raw=await lookupDictionaryWithFallback(provider,word,language,controller.signal);
        controller.signal.throwIfAborted();
        setStates(current => ({ ...current, [provider]: { result: raw, language: raw.language } }));
        if (!raw.senses.length) return;
        const freeDictionarySnapshot: DictionarySnapshot | undefined = provider === 'free-dictionary' && raw.sourceUrl ? {
          provider, name: FREE_DICTIONARY_NAME, language: 'en', lemma: raw.lemma, sourceUrl: raw.sourceUrl,
          phonetics: raw.phonetics?.map(text => text.slice(0, 200)),
          senses: raw.senses,
        } : undefined;
        const savedFreeDictionary = recordId && owner !== undefined && freeDictionarySnapshot
          ? persistDictionarySnapshot(word, freeDictionarySnapshot, historyDays, recordId, owner).catch(() => undefined)
          : undefined;
        if (provider === 'free-dictionary' && raw.sourceUrl && raw.sourceLanguageName) {
          const { sourceUrl, sourceLanguageName } = raw;
          void hasDictionaryAccess([`${WIKTIONARY_ORIGIN}/*`])
            .then(allowed => allowed ? lookupWiktionaryRecording(sourceUrl, sourceLanguageName, controller.signal) : undefined)
            .catch(() => undefined)
            .then(recording => {
              if (!controller.signal.aborted) setStates(current => ({ ...current, [provider]: { ...current[provider], recording: recording ?? null } }));
            });
        }
        if (provider === 'wordnet' && recordId && owner !== undefined) void saveWordNetLookup(recordId, word, raw, historyDays, owner).catch(() => undefined);
        // English Wiktionary defines words in English, including entries for other languages.
        const { result: localized, translationError } = await presentDictionaryResult(raw, targetLanguage, controller.signal, {
          glossLanguage: provider === 'wordnet' || provider === 'free-dictionary' ? 'en' : undefined,
        });
        controller.signal.throwIfAborted();
        setStates(current => ({ ...current, [provider]: { ...current[provider], localized, translationError } }));
        if (recordId && owner !== undefined && freeDictionarySnapshot) {
          const senses = freeDictionarySnapshot.senses.map((sense, senseIndex) => ({
            ...sense,
            definitionTranslations: sense.definitions.map((definition, index) => {
              const translated = localized.senses[senseIndex]?.definitions[index];
              return translated && translated !== definition ? translated.slice(0, 2000) : null;
            }),
          }));
          if (senses.some(sense => sense.definitionTranslations.some(Boolean))) {
            await savedFreeDictionary;
            controller.signal.throwIfAborted();
            await persistDictionarySnapshot(word, {
              ...freeDictionarySnapshot, translationLanguage: targetLanguage, senses,
            }, historyDays, recordId, owner).catch(() => undefined);
          }
        }
        if (provider !== 'free-dictionary' && recordId && owner !== undefined && (provider === 'wordnet' || !translationError)) {
          const result = provider === 'wordnet' ? raw : localized;
          const name = ONLINE_DICTIONARIES.find(([id]) => id === provider)![1];
          const senses = result.senses.slice(0, 6).map(sense => ({ partOfSpeech: sense.partOfSpeech, definitions: sense.definitions.slice(0, 3).map(text => text.slice(0, 300)), examples: sense.examples.slice(0, 1).map(text => text.slice(0, 300)) }));
          await persistDictionarySnapshot(word, { provider, name, language: provider === "wordnet" ? "en" : targetLanguage, lemma: result.lemma, phonetics: result.phonetics?.map(text => text.slice(0, 200)), senses }, historyDays, recordId, owner).catch(() => undefined);
        }
      })().catch(error => {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
          setStates(current => ({ ...current, [provider]: { error: error instanceof Error ? error.message : '词典暂不可用，请稍后重试' } }));
        }
      });
    }
    return ()=>controller.abort();
  },[word,language,targetLanguage,providers,historyDays,retry,recordId,owner]);
  const customLinks = customDictionaries.flatMap(({ id, name, url }) => {
    const template = parseCustomDictionaryUrl(url);
    return template && name.trim() ? [{ id, name: name.trim(), href: customDictionaryUrl(template, word), host: template.host }] : [];
  });
  if (!providers.length && !customLinks.length) {
    const [before, after] = t('未启用在线词典，可在{0}中多选词典。', '{0}').split('{0}');
    return <p className="status empty">{before}<a className="dictionary-link" href="options.html#dictionary" target="_blank" rel="noopener noreferrer">{t('设置')}</a>{after}</p>;
  }
  return <>
    {providers.length === 1 && providers[0] === DEFAULT_ONLINE_DICTIONARY && !offlineConfigured && customLinks.length === 0 &&
      <p className="dictionary-setup"><a className="dictionary-link" href="options.html#dictionary" target="_blank" rel="noopener noreferrer">{t('定义您的个性化词典')}</a></p>}
    {providers.map(provider=>{
    const state=states[provider];const result=state?.result;
    const [, name] = ONLINE_DICTIONARIES.find(([id]) => id === provider)!;
    const queryLanguage = dictionaryQueryLanguage(provider, language);
    return <section key={provider} className="dictionary-source" aria-label={t(name)}>
      <div className="dictionary-source-heading"><h2>{t(name)}</h2>{queryLanguage && <a className="dictionary-external" href={result?.sourceUrl || dictionaryUrl(provider,word,state?.language || queryLanguage)} target="_blank" rel="noopener noreferrer" title={t('在词典网站查看')} aria-label={t('在词典网站查看')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/></svg></a>}</div>
      {!queryLanguage ? <p className="status empty">{t('此词典不支持所选词条语言。')}</p>
      : state?.needsPermission ? <PanelError message={t('未获得词典域名访问权限')}>
        {chrome.permissions?.request && <button type="button" className="learning-login-link" onClick={() => void chrome.permissions.request({ origins: dictionaryPermissionOrigins(provider) })
          .then(granted => { if (granted) setRetry(value => value + 1); })
          .catch(() => undefined)}>{t('允许访问 API 域名')}</button>}{' '}
        <a className="learning-login-link" href="options.html#dictionary" target="_blank" rel="noopener noreferrer">{t('设置')}</a>
      </PanelError>
      : state?.error ? <PanelError message={t(state.error)}><button type="button" className="learning-login-link" onClick={() => setRetry(value => value + 1)}>{t('重试')}</button></PanelError>
      : !result ? <p className="status" role="status">{t('正在查询词典…')}</p>
      : !result.senses.length ? <p className="status empty">{t('此词典中没有找到词条，可尝试原形或切换语言。')}</p>
      : <>
        {state?.translationError && <PanelError message={`${t('释义翻译失败，显示原文。')} ${t(state.translationError)}`}><button type="button" className="learning-login-link" onClick={() => setRetry(value => value + 1)}>{t('重试')}</button></PanelError>}
        {result.lemma!==word && <p className="brand">{t('按原形查到：')}<strong>{result.lemma}</strong></p>}
        {provider === 'free-dictionary' && result.sourceUrl && result.sourceLanguageName && queryLanguage
          ? <DictionaryPronunciation
              key={JSON.stringify([word, result.sourceUrl, queryLanguage])}
              word={word}
              language={languageFamily(language) === queryLanguage ? language : queryLanguage}
              recording={state?.recording}
              phonetics={result.phonetics}
            />
          : !!result.phonetics?.length && <p className="brand">{result.phonetics.join(' · ')}</p>}
        <ol className="wordnet-senses">{result.senses.map((sense, senseIndex) => {
          const localized = state?.localized?.senses[senseIndex];
          const partOfSpeech = localized?.partOfSpeech ?? sense.partOfSpeech;
          return <li key={senseIndex}>
            {partOfSpeech && <span className="wordnet-pos">{partOfSpeech}</span>}
            {sense.definitions.map((text, index) => {
              const translation = localized?.definitions[index];
              const showTranslation = translation && translation !== text && !text.split(' — ').includes(translation);
              return <div key={index}>
                <div dir="auto">{text}</div>
                {showTranslation && <div className="dictionary-definition-translation" lang={targetLanguage} dir="auto">{translation}</div>}
              </div>;
            })}
            {(localized?.examples ?? sense.examples).map((text, index) => <blockquote key={index}><i dir="auto">{text}</i></blockquote>)}
          </li>;
        })}</ol>
        {!state?.localized && <p className="brand" role="status">{t('正在翻译…')}</p>}
      </>}

      {provider === 'wordnet' && !!result?.senses.length && <p className="dictionary-credit">
        <a href={WORDNET_TERMS} target="_blank" rel="noopener noreferrer">{WORDNET_NAME}</a>
        {' / '}<a href={PRINCETON_LICENSE} target="_blank" rel="noopener noreferrer">Princeton WordNet</a>
        {' · '}<a href={WORDNET_LICENSE} target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
      </p>}
      {provider === 'free-dictionary' && result?.sourceUrl && !!result.senses.length && <p className="dictionary-credit">
        <a href={result.sourceUrl} target="_blank" rel="noopener noreferrer">Wiktionary</a>
        {' · '}<a href={FREE_DICTIONARY_SITE} target="_blank" rel="noopener noreferrer">{name}</a>
        {' · '}<a href={FREE_DICTIONARY_LICENSE} target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
        {state?.recording && <> · <a href={state.recording.fileUrl} target="_blank" rel="noopener noreferrer">Wikimedia Commons</a></>}
      </p>}
    </section>;
  })}
    {customLinks.length > 0 && <section className="dictionary-source" aria-labelledby="custom-dictionary-heading">
      <h2 id="custom-dictionary-heading">{t("用户自定义词典")}</h2>
      <div className="custom-dictionary-links">
        {customLinks.map(({ id, name, href, host }) => (
          <a key={id} href={href} target="_blank" rel="noopener noreferrer" title={host}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              setFailedPopupHref("");
              void chrome.windows.create({ url: href, type: "popup", width: 680, height: 620, focused: true })
                .catch(() => setFailedPopupHref(href));
            }}>
            <bdi>{name}</bdi>
          </a>
        ))}
      </div>
      {customLinks.some(({ href }) => href === failedPopupHref) &&
        <PanelError message={t("词典暂不可用，请稍后重试")} />}
    </section>}
  </>;
}
