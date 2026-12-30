import { localizeDictionaryName, readDictionarySnapshots, WIKTIONARY_LICENSE_URL, type DictionarySnapshot } from '@/lib/dictionary-snapshots';
import { WORDNET_NAME, WORDNET_SITE, WORDNET_COPYRIGHT, WORDNET_LICENSE, PRINCETON_NOTICE, PRINCETON_LICENSE } from '@/lib/wordnet';
import { m } from '@/paraglide/messages.js';
export function SavedDictionarySource({ source, showLemma = true, showTranslations = true }: {
  source: DictionarySnapshot;
  showLemma?: boolean;
  showTranslations?: boolean;
}) {
  const pronunciation = source.phonetics?.join(' · ');
  const displayName = localizeDictionaryName(source, {
    bing: m['tubitle.tools.dict.bingTitle'](),
    youdao: m['tubitle.tools.dict.youdaoTitle'](),
    offline: m['tubitle.library.offlineDictionary'](),
  });
  return <section className="tt-study-wordnet" aria-label={displayName}>
    <h3>{displayName}</h3>
    {(showLemma || pronunciation) && <p className="tt-study-source" lang={source.language}>
      {[showLemma ? source.lemma : '', pronunciation].filter(Boolean).join(' · ')}
    </p>}
    <ol>{source.senses.map((sense, index) => <li key={index}>
      {sense.partOfSpeech && <span className="tt-study-wordnet-pos">{sense.partOfSpeech}</span>}
      {sense.definitions.map((text, index) => {
        const translation = sense.definitionTranslations?.[index];
        return <div key={index}>
          <p lang={source.language} dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{text}</p>
          {showTranslations && translation && translation !== text && <p className="tt-study-dictionary-translation" lang={source.translationLanguage} dir="auto">{translation}</p>}
        </div>;
      })}
      {sense.examples.map((text, index) => <blockquote key={index}>{text}</blockquote>)}
    </li>)}</ol>
    <SavedDictionaryCredit source={source} />
  </section>;
}

export function SavedDictionaryCredit({ source }: { source: Pick<DictionarySnapshot, 'provider' | 'sourceUrl'> }) {
  return <>
    {source.provider === 'wordnet' && <details className="tt-study-wordnet-credit"><summary>{m['tubitle.wordnet.license']()}</summary><p><a href={WORDNET_SITE} target="_blank" rel="noopener noreferrer">{WORDNET_NAME}</a> · {WORDNET_COPYRIGHT} <a href={WORDNET_LICENSE} target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · {m['tubitle.wordnet.adaptation']()}</p><p lang="en">{PRINCETON_NOTICE}</p><a href={PRINCETON_LICENSE} target="_blank" rel="noopener noreferrer">Princeton WordNet</a></details>}
    {source.provider === 'free-dictionary' && source.sourceUrl && <div className="tt-study-wordnet-credit">
      <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">Wiktionary</a>
      {' · '}<a href={WIKTIONARY_LICENSE_URL} target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
    </div>}
  </>;
}

export function SavedDictionaries({ value }: { value: string }) {
  return <>{readDictionarySnapshots(value).map(source => <SavedDictionarySource key={source.provider} source={source} />)}</>;
}
