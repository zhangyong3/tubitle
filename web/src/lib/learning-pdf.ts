import { localizeAnalysisHeadings, localizeLearningNote } from '@/lib/analysis-headings';
import { localizeDictionaryName, readDictionarySnapshots } from '@/lib/dictionary-snapshots';
import type { LearningItem } from '@/lib/learning';
import { renderNotesPdf } from '@/lib/notes-pdf';
import type { NoteSection, TranscriptNoteRow } from '@/lib/notes-pdf-row';
import { m } from '@/paraglide/messages.js';
import { isVoiceLearningRecord } from '@/lib/voice-learning';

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
    const voiceConversation = isVoiceLearningRecord(item.clientRecordId);
    const analysis =
      item.kind === 'sentence' && !voiceConversation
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
        { kind: 'heading', text: voiceConversation ? m['tubitle.library.voiceChat']() : m['tubitle.library.pdf.analysis']() },
        { text: analysis },
      ],
    });
  }
  for (const dictionary of dictionaries) {
    const dictionaryName = localizeDictionaryName(dictionary, {
      bing: m['tubitle.tools.dict.bingTitle'](),
      youdao: m['tubitle.tools.dict.youdaoTitle'](),
      offline: m['tubitle.library.offlineDictionary'](),
    });
    notes.push({
      paragraphs: [
        {
          kind: 'heading',
          text: [
            dictionaryName,
            dictionary.lemma,
            ...(dictionary.phonetics ?? []),
          ].join(' · '),
        },
        ...dictionary.senses.flatMap((sense, index) => [
          ...(sense.definitionTranslations?.some(Boolean)
            ? sense.definitions.flatMap((definition, definitionIndex) => {
                const translation = sense.definitionTranslations?.[definitionIndex];
                const prefix = definitionIndex === 0
                  ? `${index + 1}. ${sense.partOfSpeech ? `${sense.partOfSpeech} · ` : ''}`
                  : '';
                return [{ text: prefix + definition }, ...(translation && translation !== definition ? [{ text: translation }] : [])];
              })
            : [{ text: `${index + 1}. ${[sense.partOfSpeech, ...sense.definitions].filter(Boolean).join(' · ')}` }]),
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
        {
          text: localizeLearningNote(item.note, (value) =>
            m['tubitle.library.contextTranslation']({ text: value })
          ),
        },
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
    hasWiktionary: dictionaries.some(
      (dictionary) => dictionary.provider === 'free-dictionary' && Boolean(dictionary.sourceUrl)
    ),
  };
}

export async function downloadLearningPdf(
  items: LearningItem[],
  start: string,
  end: string,
  locale: string,
  authorizeDownload: () => Promise<void>
) {
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const range = format.formatRange(
    new Date(`${start}T00:00:00`),
    new Date(`${end}T00:00:00`)
  );
  const sourceMap = new Map<string, { title?: string; url: string }>();
  for (const item of items) {
    if (!item.videoId) continue;
    const existing = sourceMap.get(item.videoId);
    if (!existing) {
      sourceMap.set(item.videoId, {
        title: item.videoTitle?.trim() || undefined,
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`,
      });
    } else if (!existing.title && item.videoTitle?.trim()) {
      existing.title = item.videoTitle.trim();
    }
  }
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
      wordNetAdaptation: m['tubitle.wordnet.adaptation'](),
    },
    {
      disclaimer: m['tubitle.library.pdf.disclaimer'](),
      sources: [...sourceMap.values()],
    }
  );
  await authorizeDownload();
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
