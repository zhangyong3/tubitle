export const WIKTIONARY_ORIGIN = 'https://en.wiktionary.org';
const COMMONS_ORIGIN = 'https://commons.wikimedia.org';
const WIKIMEDIA_UPLOAD_ORIGIN = 'https://upload.wikimedia.org';

export interface WiktionaryRecording {
  audioUrl: string;
  fileUrl: string;
}

export function findWiktionaryRecording(page: ParentNode, languageName: string): WiktionaryRecording | undefined {
  const languageHeading = [...page.querySelectorAll('section > h2')].find(
    heading => heading.textContent?.trim() === languageName
  );
  const languageSection = languageHeading?.parentElement;
  if (!languageSection) return;

  for (const heading of languageSection.querySelectorAll('section > :is(h3, h4, h5)')) {
    if (heading.textContent?.trim() !== 'Pronunciation') continue;
    for (const source of heading.parentElement!.querySelectorAll('audio > source[src]')) {
      const file = source.parentElement?.getAttribute('resource');
      const src = source.getAttribute('src');
      if (!file?.startsWith('./File:') || !src) continue;
      try {
        const audioUrl = new URL(src, WIKTIONARY_ORIGIN);
        if (audioUrl.origin !== WIKIMEDIA_UPLOAD_ORIGIN || !audioUrl.pathname.startsWith('/wikipedia/commons/')) continue;
        const fileName = decodeURIComponent(file.slice('./File:'.length));
        if (!fileName) continue;
        return { audioUrl: audioUrl.href, fileUrl: `${COMMONS_ORIGIN}/wiki/File:${encodeURIComponent(fileName)}` };
      } catch { /* Continue to the next source. */ }
    }
  }
}

export async function lookupWiktionaryRecording(entryUrl: string, languageName: string, signal: AbortSignal) {
  const url = new URL(entryUrl);
  if (url.origin !== WIKTIONARY_ORIGIN || !url.pathname.startsWith('/wiki/')) return;
  const title = decodeURIComponent(url.pathname.slice('/wiki/'.length)).replaceAll(' ', '_');
  const response = await fetch(`${WIKTIONARY_ORIGIN}/w/rest.php/v1/page/${encodeURIComponent(title)}/html`, {
    credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok) return;
  const html = await response.text();
  if (html.length > 3_000_000) return;
  const template = document.createElement('template');
  template.innerHTML = html;
  return findWiktionaryRecording(template.content, languageName);
}
