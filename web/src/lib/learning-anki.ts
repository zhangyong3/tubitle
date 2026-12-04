import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import { readDictionarySnapshots } from '@/lib/dictionary-snapshots';
import { videoLink, type LearningItem } from '@/lib/learning';
import {
  PRINCETON_LICENSE,
  PRINCETON_NOTICE,
  WORDNET_COPYRIGHT,
  WORDNET_LICENSE,
  WORDNET_NAME,
  WORDNET_SITE,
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

function cardBack(item: LearningItem) {
  const sections = [htmlText(item.translation.trim())];
  const context = item.context.trim();
  if (context && context !== item.text.trim()) sections.push(htmlText(context));

  const dictionaries = readDictionarySnapshots(item.analysis);
  for (const dictionary of dictionaries) {
    const heading = [
      dictionary.name,
      dictionary.lemma,
      ...(dictionary.phonetics ?? []),
    ]
      .filter(Boolean)
      .join(' · ');
    const senses = dictionary.senses.flatMap((sense) => [
      [sense.partOfSpeech, ...sense.definitions].filter(Boolean).join(' · '),
      ...sense.examples,
    ]);
    sections.push(
      [
        `<strong>${htmlText(heading)}</strong>`,
        ...senses.filter(Boolean).map(htmlText),
      ].join('<br>')
    );
  }
  if (dictionaries.some((dictionary) => dictionary.provider === 'wordnet')) {
    sections.push(
      `<details><summary>${htmlText(m['tubitle.wordnet.license']())}</summary>` +
        `<a href="${WORDNET_SITE}">${WORDNET_NAME}</a> · ${WORDNET_COPYRIGHT} ` +
        `<a href="${WORDNET_LICENSE}">CC BY 4.0</a> · ${htmlText(m['tubitle.wordnet.adaptation']())}` +
        `<p lang="en">${htmlText(PRINCETON_NOTICE)}</p>` +
        `<a href="${PRINCETON_LICENSE}">Princeton WordNet</a></details>`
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
    sections.push(htmlText(analysis));
  }
  if (item.note.trim()) sections.push(htmlText(item.note.trim()));

  const title = item.videoTitle.trim();
  if (item.videoId) {
    const href = htmlText(videoLink(item.videoId, item.startSeconds));
    sections.push(
      `<a href="${href}">${htmlText(title || m['tubitle.library.anki.video']())}</a>`
    );
  } else if (title) {
    sections.push(htmlText(title));
  }
  return sections.filter(Boolean).join('<br><br>');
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
