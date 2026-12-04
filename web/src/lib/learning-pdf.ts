import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import { readDictionarySnapshots } from '@/lib/dictionary-snapshots';
import type { LearningItem } from '@/lib/learning';
import { renderNotesPdf } from '@/lib/notes-pdf';
import type { NoteSection, TranscriptNoteRow } from '@/lib/notes-pdf-row';
import { m } from '@/paraglide/messages.js';

export function learningPdfRow(item: LearningItem): TranscriptNoteRow {
  const text = (item.kind === 'word' && item.context.trim()) || item.text;
  const word = item.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const highlights =
    item.kind === 'word'
      ? [
          ...text.matchAll(
            new RegExp(
              `(?<![\\p{L}\\p{M}\\p{N}])${word}(?![\\p{L}\\p{M}\\p{N}])`,
              'giu'
            )
          ),
        ].map((match) => ({
          start: match.index,
          end: match.index + match[0].length,
        }))
      : [];
  const dictionaries = readDictionarySnapshots(item.analysis);
  const notes: NoteSection[] = [];
  if (item.kind === 'word') {
    notes.push({ paragraphs: [{ kind: 'heading', text: item.text }] });
  }
  if (item.translation) {
    notes.push({ paragraphs: [{ text: item.translation }] });
  }
  if (item.analysis && !dictionaries.length) {
    const analysis =
      item.kind === 'sentence'
        ? localizeAnalysisHeadings(item.analysis, {
            翻译: m['tubitle.library.analysis.translation'](),
            结构: m['tubitle.library.analysis.structure'](),
            词汇: m['tubitle.library.analysis.vocabulary'](),
            短语: m['tubitle.library.analysis.phrases'](),
            语境背景: m['tubitle.library.analysis.context'](),
          })
        : item.analysis;
    notes.push({
      paragraphs: [
        { kind: 'heading', text: m['tubitle.library.pdf.analysis']() },
        { text: analysis },
      ],
    });
  }
  for (const dictionary of dictionaries) {
    notes.push({
      paragraphs: [
        {
          kind: 'heading',
          text: [
            dictionary.name,
            dictionary.lemma,
            ...(dictionary.phonetics ?? []),
          ].join(' · '),
        },
        ...dictionary.senses.flatMap((sense, index) => [
          {
            text: `${index + 1}. ${[sense.partOfSpeech, ...sense.definitions].filter(Boolean).join(' · ')}`,
          },
          ...sense.examples.map((example) => ({
            text: `“${example}”`,
            kind: 'example' as const,
          })),
        ]),
      ],
    });
  }
  if (item.note) {
    notes.push({
      paragraphs: [
        { kind: 'heading', text: m['tubitle.library.noteLabel']() },
        { text: item.note },
      ],
    });
  }
  if (item.videoTitle) {
    notes.push({ paragraphs: [{ text: item.videoTitle }] });
  }
  return {
    startMs: item.startSeconds * 1000,
    text,
    highlights,
    words: [],
    notes,
    hasWordNet: dictionaries.some(
      (dictionary) => dictionary.provider === 'wordnet'
    ),
  };
}

export async function downloadLearningPdf(
  items: LearningItem[],
  start: string,
  end: string,
  locale: string
) {
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const range = format.formatRange(
    new Date(`${start}T00:00:00`),
    new Date(`${end}T00:00:00`)
  );
  const bytes = await renderNotesPdf(
    range,
    items.map(learningPdfRow),
    async (name) => {
      const url =
        name === 'logo.png' ? '/images/pdf-logo.png' : `/pdf-fonts/${name}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error('Unable to load PDF assets');
      return response.arrayBuffer();
    },
    locale,
    {
      title: m['tubitle.library.title'](),
      source: m['tubitle.library.pdf.source'](),
      notes: m['tubitle.library.pdf.notes'](),
      continued: m['tubitle.library.pdf.continued'](),
      analysis: m['tubitle.library.pdf.analysis'](),
      contextBackground: m['tubitle.library.analysis.context'](),
      wordNetCredit: (source) => m['tubitle.library.pdf.credit']({ source }),
      wordNetAdaptation: m['tubitle.wordnet.adaptation'](),
    }
  );
  const url = URL.createObjectURL(
    new Blob([bytes], { type: 'application/pdf' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `tubitle-learning-${start}_${end}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
