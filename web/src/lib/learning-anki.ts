import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import { readDictionarySnapshots, WIKTIONARY_LICENSE_URL } from '@/lib/dictionary-snapshots';
import { formatVideoTime, videoLink, type LearningItem } from '@/lib/learning';
import {
  PRINCETON_NOTICE,
  WORDNET_COPYRIGHT,
  WORDNET_CREDIT,
  WORDNET_TERMS,
} from '@/lib/wordnet';
import { m } from '@/paraglide/messages.js';

const headers = [
  '#separator:Tab',
  '#html:true',
  '#notetype:Basic',
  // Let Anki map the two card fields by position across localized note types.
  '#tags column:3',
  '#deck column:4',
  '#guid column:5',
];

function htmlText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('[', '&#91;')
    .replaceAll(']', '&#93;')
    .replaceAll('\t', '&#9;')
    .replace(/\r\n?|\n/g, '<br>');
}

function captionText(context: string, word: string) {
  if (!word) return htmlText(context);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`,
    'giu'
  );
  let text = '';
  let end = 0;
  for (const match of context.matchAll(pattern)) {
    text += htmlText(context.slice(end, match.index));
    text += `<mark style="background:#7864db38;color:inherit;border-radius:4px;padding:0 2px">${htmlText(match[0])}</mark>`;
    end = match.index + match[0].length;
  }
  return text + htmlText(context.slice(end));
}

const divider = 'border-top:1px solid rgba(128,128,144,.35);padding-top:13px';
const labelStyle = 'font-size:.8em;font-weight:650;opacity:.78';
const secondary = 'font-size:.86em;opacity:.8';

function cardBack(item: LearningItem) {
  const sections: string[] = [];
  const translation = item.translation.trim();
  const context = item.context.trim();
  const note = item.note.trim();
  const contextTranslation =
    item.kind === 'word'
      ? note.match(/^语境译文[：:]\s*([\s\S]+)$/u)?.[1]
      : undefined;

  if (translation && item.kind === 'word') {
    sections.push(
      `<div dir="auto" style="margin:0 0 14px;font-weight:600">${htmlText(translation)}</div>`
    );
  }

  const sourceLine = context && context !== item.text.trim() ? context : '';
  const translatedLine =
    item.kind === 'word' ? contextTranslation : translation;
  if (sourceLine || translatedLine) {
    sections.push(
      `<div style="margin:0 0 16px;padding:12px 15px;border-inline-start:3px solid #8b78de;border-radius:8px;background:rgba(125,104,200,.10)">` +
        (sourceLine
          ? `<div dir="auto" style="font-weight:600">${captionText(sourceLine, item.kind === 'word' ? item.text : '')}</div>`
          : '') +
        (translatedLine
          ? `<div dir="auto" style="${secondary};${sourceLine ? 'margin-top:5px' : ''}">${htmlText(translatedLine)}</div>`
          : '') +
        '</div>'
    );
  }

  for (const dictionary of readDictionarySnapshots(item.analysis)) {
    const heading = [
      dictionary.name,
      dictionary.lemma !== item.text ? dictionary.lemma : '',
    ]
      .filter(Boolean)
      .map(htmlText)
      .join(' · ');
    const phonetics = (dictionary.phonetics ?? [])
      .filter(Boolean)
      .map(htmlText)
      .join(' · ');
    const senses = dictionary.senses
      .map((sense) => {
        const definitions = sense.definitions
          .map((definition, index) => {
            if (!definition) return '';
            const translation = sense.definitionTranslations?.[index];
            return `<div dir="auto">${htmlText(definition)}</div>` +
              (translation && translation !== definition
                ? `<div dir="auto" style="${secondary}">${htmlText(translation)}</div>` : '');
          })
          .join('');
        const examples = sense.examples
          .filter(Boolean)
          .map(
            (example) =>
              `<div dir="auto" style="margin:4px 0 0;padding-inline-start:9px;border-inline-start:2px solid #8b78de77;${secondary}"><i>${htmlText(example)}</i></div>`
          )
          .join('');
        if (!definitions && !examples) return '';
        const partOfSpeech = sense.partOfSpeech
          ? `<span style="display:inline-block;margin-bottom:3px;padding:0 6px;border-radius:4px;background:#7864db26;${labelStyle}">${htmlText(sense.partOfSpeech)}</span>`
          : '';
        return `<div style="margin-top:8px">${partOfSpeech}${definitions}${examples}</div>`;
      })
      .filter(Boolean)
      .join('');
    if (!senses) continue;
    const credit =
      dictionary.provider === 'wordnet'
        ? `<div style="margin-top:9px;${secondary}"><a href="${WORDNET_TERMS}" style="color:inherit">${WORDNET_CREDIT}</a></div>` +
          `<!-- ${htmlText([WORDNET_COPYRIGHT, m['tubitle.wordnet.adaptation'](), PRINCETON_NOTICE].join(' '))} -->`
        : dictionary.provider === 'free-dictionary' && dictionary.sourceUrl
          ? `<div style="margin-top:9px;${secondary}"><a href="${htmlText(dictionary.sourceUrl)}">Wiktionary</a> · <a href="${WIKTIONARY_LICENSE_URL}">CC BY-SA 4.0</a></div>`
          : '';
    sections.push(
      `<section style="margin-top:14px;${divider}">` +
        `<div dir="auto" style="${labelStyle}">${heading}</div>` +
        (phonetics
          ? `<div dir="auto" style="${secondary}">${phonetics}</div>`
          : '') +
        senses +
        credit +
        '</section>'
    );
  }

  if (item.kind === 'sentence' && item.analysis?.trim()) {
    const analysis = localizeAnalysisHeadings(item.analysis.trim(), {
      翻译: m['tubitle.library.analysis.translation'](),
      结构: m['tubitle.library.analysis.structure'](),
      词汇: m['tubitle.library.analysis.vocabulary'](),
      短语: m['tubitle.library.analysis.phrases'](),
      语境背景: m['tubitle.library.analysis.context'](),
    });
    const headings = [
      m['tubitle.library.analysis.translation'](),
      m['tubitle.library.analysis.structure'](),
      m['tubitle.library.analysis.vocabulary'](),
      m['tubitle.library.analysis.phrases'](),
      m['tubitle.library.analysis.context'](),
    ].map((heading) => heading.trim());
    sections.push(
      `<section dir="auto" style="margin-top:14px;${divider}">` +
        analysis
          .split(/\r?\n/)
          .filter((line) => line.trim())
          .map((line) => {
            const heading = headings.find((heading) =>
              line.trimStart().startsWith(heading)
            );
            return heading
              ? `<div style="margin-top:8px"><strong>${htmlText(heading)}</strong> ${htmlText(line.trimStart().slice(heading.length).trimStart())}</div>`
              : `<div>${htmlText(line)}</div>`;
          })
          .join('') +
        '</section>'
    );
  }
  if (note && !contextTranslation) {
    sections.push(
      `<div style="margin-top:14px;${divider}"><div style="${labelStyle}">${htmlText(m['tubitle.library.noteLabel']())}</div><div dir="auto">${htmlText(note)}</div></div>`
    );
  }

  const title = item.videoTitle.trim();
  if (item.videoId) {
    const href = htmlText(videoLink(item.videoId, item.startSeconds));
    const time = formatVideoTime(item.startSeconds);
    sections.push(
      `<div style="margin-top:16px;${divider}">` +
        `<a href="${href}" style="color:inherit;font-weight:650;text-decoration:underline">${htmlText(m['tubitle.library.anki.video']())} · ${time}</a>` +
        (title
          ? `<div dir="auto" style="margin-top:4px;${secondary}">${htmlText(title)}</div>`
          : '') +
        '</div>'
    );
  } else if (title) {
    sections.push(
      `<div dir="auto" style="margin-top:14px;${secondary}">${htmlText(title)}</div>`
    );
  }
  return sections.length
    ? `<div style="box-sizing:border-box;max-width:42rem;margin:12px auto 20px;padding:0 8px;text-align:start;font-size:.92em;line-height:1.56;overflow-wrap:anywhere">${sections.join('')}</div>`
    : '';
}

export function learningAnkiTsv(items: readonly LearningItem[]) {
  const rows = items.map((item) => {
    const tags = [
      'tubitle',
      `tubitle::${item.kind}`,
      item.sourceLanguage &&
        `tubitle::source::${item.sourceLanguage.toLowerCase()}`,
      item.targetLanguage &&
        `tubitle::target::${item.targetLanguage.toLowerCase()}`,
    ]
      .filter(Boolean)
      .join(' ');

    // Keep the same note on reimport while allowing identical fronts from different contexts.
    return [
      htmlText(item.text),
      cardBack(item),
      tags,
      'Tubitle',
      `tubitle-${item.id}`,
    ]
      .map((field) => `"${field.replaceAll('"', '""')}"`)
      .join('\t');
  });
  return [...headers, ...rows, ''].join('\n');
}

export function downloadLearningAnki(
  items: LearningItem[],
  start: string,
  end: string
) {
  const url = URL.createObjectURL(
    new Blob([learningAnkiTsv(items)], {
      type: 'text/tab-separated-values;charset=utf-8',
    })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `tubitle-anki-${start}_${end}.tsv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
