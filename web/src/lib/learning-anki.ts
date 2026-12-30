import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import {
  localizeDictionaryName,
  readDictionarySnapshots,
  WIKTIONARY_LICENSE_URL,
  type DictionarySnapshot,
} from '@/lib/dictionary-snapshots';
import {
  estimateLearningClipEnd,
  formatVideoTime,
  isSafeHttpUrl,
  parseSourceLocator,
  videoLink,
  type LearningItem,
} from '@/lib/learning';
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

const CARD_STYLE = [
  '.tt-anki{--tt-sf:#ffffff;--tt-sb:#f5f3fa;--tt-sq:#f4f1fb;--tt-sn:#fdf9f0;--tt-bd:#e6e2f0;--tt-bs:#efece6;--tt-nb:#edd8a8;--tt-in:#1d1a2b;--tt-i2:#534e68;--tt-im:#76708d;--tt-ac:#7863b5;--tt-as:rgba(120,99,181,.12);--tt-am:rgba(120,99,181,.18);--tt-ai:#5b469b;box-sizing:border-box;max-width:600px;margin:10px auto 20px;padding:0 4px;text-align:start;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:15px;line-height:1.6;color:var(--tt-in);overflow-wrap:anywhere}',
  '.nightMode .tt-anki,.night_mode .tt-anki{--tt-sf:#1e1e28;--tt-sb:#252432;--tt-sq:rgba(185,165,239,.09);--tt-sn:rgba(234,179,8,.08);--tt-bd:#2f2d3e;--tt-bs:#292736;--tt-nb:rgba(234,179,8,.28);--tt-in:#f2f0f7;--tt-i2:#c4bfd6;--tt-im:#948ea8;--tt-ac:#b9a5ef;--tt-as:rgba(185,165,239,.15);--tt-am:rgba(185,165,239,.24);--tt-ai:#d8ccfa}',
  '.tt-anki *{box-sizing:border-box}',
  '.tt-anki .tt-st{display:flex;flex-direction:column;gap:14px}',
  '.tt-anki .tt-hr{background:var(--tt-sf);border:1px solid var(--tt-bd);border-radius:14px;padding:15px 17px;box-shadow:0 1px 2px rgba(0,0,0,.03)}',
  '.tt-anki .tt-ht{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 12px}',
  '.tt-anki .tt-tr{font-size:18px;font-weight:650;line-height:1.45;color:var(--tt-in)}',
  '.tt-anki .tt-ph{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:12.5px;color:var(--tt-im);background:var(--tt-sb);padding:2px 8px;border-radius:6px}',
  '.tt-anki .tt-pr{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}',
  '.tt-anki .tt-pc{display:inline-block;font-size:11.5px;font-weight:650;color:var(--tt-ai);background:var(--tt-as);padding:2px 8px;border-radius:5px;letter-spacing:.02em}',
  '.tt-anki .tt-vc{background:var(--tt-sf);border:1px solid var(--tt-bd);border-radius:14px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.04)}',
  '.tt-anki .tt-vs{position:relative;width:100%;aspect-ratio:16/9;background:#14121d;overflow:hidden}',
  '.tt-anki .tt-vp{position:relative;width:100%;height:100%;border:0;padding:0;margin:0;background:#14121d;cursor:pointer;display:block;text-align:start}',
  '.tt-anki .tt-vp img{width:100%;height:100%;object-fit:cover;display:block;opacity:.84}',
  '.tt-anki .tt-vsc{position:absolute;inset:0;background:linear-gradient(180deg,rgba(16,14,24,.22) 0%,rgba(16,14,24,.12) 45%,rgba(16,14,24,.72) 100%);pointer-events:none}',
  '.tt-anki .tt-vpl{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:8px;padding:10px 18px 10px 14px;border-radius:999px;background:rgba(20,18,29,.84);border:1px solid rgba(255,255,255,.22);color:#fff;font-size:13.5px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.35)}',
  '.tt-anki .tt-vbg{position:absolute;bottom:10px;left:10px;display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:7px;background:rgba(15,13,22,.78);color:#f3f0fa;font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:11.5px;font-weight:500}',
  '.tt-anki .tt-vf{width:100%;height:100%;border:0;display:block}',
  '.tt-anki .tt-vb{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 13px;background:var(--tt-sf);border-top:1px solid var(--tt-bs)}',
  '.tt-anki .tt-vt{min-width:0;flex:1;font-size:12.5px;font-weight:550;color:var(--tt-i2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.tt-anki .tt-va{display:flex;align-items:center;gap:6px;flex-shrink:0}',
  '.tt-anki .tt-mb{appearance:none;border:1px solid var(--tt-bd);background:var(--tt-sb);color:var(--tt-i2);font-family:inherit;font-size:12px;font-weight:550;padding:5px 9px;min-height:30px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;text-decoration:none}',
  '.tt-anki .tt-mb:hover{border-color:var(--tt-ac);color:var(--tt-ai);background:var(--tt-as)}',
  '.tt-anki .tt-ey{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:650;letter-spacing:.03em;text-transform:uppercase;color:var(--tt-im);margin-bottom:7px}',
  '.tt-anki .tt-eyr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px}',
  '.tt-anki .tt-eyr .tt-ey{margin-bottom:0}',
  '.tt-anki .tt-ctx{background:var(--tt-sq);border:1px solid var(--tt-bd);border-inline-start:3.5px solid var(--tt-ac);border-radius:10px;padding:13px 15px}',
  '.tt-anki .tt-ce{font-size:15px;font-weight:550;line-height:1.6;color:var(--tt-in)}',
  '.tt-anki .tt-ce mark{background:var(--tt-am);color:var(--tt-ai);font-weight:650;padding:1px 5px;border-radius:5px}',
  '.tt-anki .tt-cz{margin-top:6px;font-size:13.5px;line-height:1.55;color:var(--tt-i2)}',
  '.tt-anki .tt-ac{background:var(--tt-sf);border:1px solid var(--tt-bd);border-radius:14px;padding:15px 17px;display:flex;flex-direction:column;gap:12px}',
  '.tt-anki .tt-ag{display:flex;flex-direction:column;gap:5px}',
  '.tt-anki .tt-ag+.tt-ag{padding-top:11px;border-top:1px solid var(--tt-bs)}',
  '.tt-anki .tt-at{font-size:12px;font-weight:650;color:var(--tt-ai)}',
  '.tt-anki .tt-ab{font-size:13.5px;line-height:1.62;color:var(--tt-i2)}',
  '.tt-anki .tt-al{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}',
  '.tt-anki .tt-al li{position:relative;padding-inline-start:13px;font-size:13.5px;line-height:1.56;color:var(--tt-i2)}',
  '.tt-anki .tt-al li::before{content:"";position:absolute;inset-inline-start:0;top:8px;width:5px;height:5px;border-radius:50%;background:var(--tt-ac);opacity:.72}',
  '.tt-anki .tt-tm{font-weight:650;color:var(--tt-in)}',
  '.tt-anki .tt-dc{background:var(--tt-sf);border:1px solid var(--tt-bd);border-radius:14px;overflow:hidden}',
  '.tt-anki .tt-ds{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:12px 15px;font-size:13.5px;font-weight:600;color:var(--tt-in);user-select:none}',
  '.tt-anki .tt-ds::-webkit-details-marker{display:none}',
  '.tt-anki .tt-dl{display:flex;align-items:center;gap:7px}',
  '.tt-anki .tt-dr{font-size:12px;font-weight:500;color:var(--tt-im)}',
  '.tt-anki .tt-ch{color:var(--tt-im);transition:transform 180ms ease}',
  '.tt-anki details[open] .tt-ch{transform:rotate(180deg)}',
  '.tt-anki .tt-db{padding:8px 15px 14px;border-top:1px solid var(--tt-bs);display:flex;flex-direction:column;gap:12px}',
  '.tt-anki .tt-dp{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:4px}',
  '.tt-anki .tt-spk{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;flex-shrink:0;border-radius:999px;border:1px solid var(--tt-bd);background:var(--tt-as);color:var(--tt-ai);cursor:pointer;padding:0}',
  '.tt-anki .tt-spk:hover{border-color:var(--tt-ac)}',
  '.tt-anki .tt-sn{display:flex;flex-direction:column;gap:7px;padding-top:9px}',
  '.tt-anki .tt-sn+.tt-sn{border-top:1px dashed var(--tt-bd)}',
  '.tt-anki .tt-di{display:grid;grid-template-columns:18px 1fr;gap:6px;align-items:baseline}',
  '.tt-anki .tt-dn{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:12px;color:var(--tt-im)}',
  '.tt-anki .tt-de{font-size:13.5px;line-height:1.55;color:var(--tt-in)}',
  '.tt-anki .tt-dz{font-size:13px;line-height:1.5;color:var(--tt-i2);margin-top:2px}',
  '.tt-anki .tt-ex{margin-top:5px;padding-inline-start:9px;border-inline-start:2px solid var(--tt-am);font-size:12.5px;font-style:italic;line-height:1.5;color:var(--tt-im)}',
  '.tt-anki .tt-cr{font-size:11.5px;color:var(--tt-im);padding-top:8px;border-top:1px solid var(--tt-bs)}',
  '.tt-anki .tt-cr a{color:inherit;text-decoration:underline;text-underline-offset:2px}',
  '.tt-anki .tt-nt{background:var(--tt-sn);border:1px solid var(--tt-nb);border-radius:10px;padding:12px 15px}',
  '.tt-anki .tt-nb{font-size:13.5px;line-height:1.6;color:var(--tt-in)}',
  '.tt-anki .tt-sc{background:var(--tt-sf);border:1px solid var(--tt-bd);border-radius:12px;padding:11px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px}',
  '.tt-anki .tt-sm{min-width:0;flex:1;display:flex;flex-direction:column;gap:4px}',
  '.tt-anki .tt-sb{display:inline-flex;align-items:center;gap:5px;width:fit-content;font-size:11.5px;font-weight:650;color:var(--tt-ai);background:var(--tt-as);padding:2px 8px;border-radius:999px}',
  '.tt-anki .tt-st2{font-size:13px;font-weight:550;color:var(--tt-in);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.tt-anki .tt-ss{font-size:12px;color:var(--tt-im);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.tt-anki .tt-ft{font-size:12.5px;color:var(--tt-im);padding:2px 4px}',
].join('');

// Static inline onclick handlers for Anki WebView (no <script> tag needed, no brackets).
const PLAY_CLIP_HANDLER =
  "var c=this.closest('.tt-vc'),s=c&&c.getAttribute('data-src'),v=c&&c.querySelector('.tt-vs');if(s&&v){var f=document.createElement('iframe');f.className='tt-vf';f.src=s+'&r='+Date.now();f.setAttribute('allow','accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture');f.setAttribute('referrerpolicy','strict-origin-when-cross-origin');f.setAttribute('allowfullscreen','');v.innerHTML='';v.appendChild(f);}";
const SPEAK_HANDLER =
  "var t=this.getAttribute('data-t'),l=this.getAttribute('data-l')||'en-US';if(t&&'speechSynthesis'in window){window.speechSynthesis.cancel();var u=new SpeechSynthesisUtterance(t);u.lang=l;window.speechSynthesis.speak(u);}";

const ICON_SPEAKER =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';

const ICON_PLAY =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
const ICON_CLOCK =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>';
const ICON_REPLAY =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>';
const ICON_EXTERNAL =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const ICON_QUOTE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const ICON_SPARKLE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 3l1.9 5.8L20 10.7l-5 3.6 1.9 5.7L12 16.4 7.1 20 9 14.3l-5-3.6 6.1-1.9L12 3z"/></svg>';
const ICON_BOOK =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';
const ICON_CHEVRON =
  '<svg class="tt-ch" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
const ICON_NOTE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
const ICON_GLOBE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
const ICON_SEARCH =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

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
    text += `<mark>${htmlText(match[0])}</mark>`;
    end = match.index + match[0].length;
  }
  return text + htmlText(context.slice(end));
}

function videoEmbedUrl(videoId: string, start: number, end: number) {
  const params = new URLSearchParams({
    start: String(start),
    end: String(end),
    autoplay: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

function renderSourceSection(item: LearningItem) {
  const sourceType = item.sourceType || (item.videoId ? 'youtube' : 'dictionary');
  const title = item.videoTitle.trim();

  if (sourceType === 'youtube' && item.videoId) {
    const start = Math.max(0, Math.floor(item.startSeconds));
    const rawEnd =
      item.endSeconds !== null && item.endSeconds > start
        ? item.endSeconds
        : estimateLearningClipEnd(item);
    const end = Math.max(start + 1, Math.ceil(rawEnd));
    const duration = end - start;
    const startLabel = formatVideoTime(start);
    const endLabel = formatVideoTime(end);
    const embedSrc = htmlText(videoEmbedUrl(item.videoId, start, end));
    const thumbSrc = htmlText(
      `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/hqdefault.jpg`
    );
    const watchHref = htmlText(videoLink(item.videoId, start));
    const playLabel = htmlText(m['tubitle.library.anki.playClip']());
    const replayLabel = htmlText(m['tubitle.library.anki.replay']());
    const videoLabel = htmlText(m['tubitle.library.anki.video']());
    const titleText = title ? htmlText(title) : videoLabel;

    return (
      `<section class="tt-vc" data-src="${embedSrc}">` +
      `<div class="tt-vs">` +
      `<button type="button" class="tt-vp" onclick="${PLAY_CLIP_HANDLER}" aria-label="${playLabel} ${startLabel}-${endLabel}">` +
      `<img src="${thumbSrc}" alt="${titleText}" loading="lazy">` +
      `<span class="tt-vsc"></span>` +
      `<span class="tt-vpl">${ICON_PLAY}<span>${playLabel}</span></span>` +
      `<span class="tt-vbg">${ICON_CLOCK}<span>${startLabel} - ${endLabel} · ${duration}s</span></span>` +
      `</button>` +
      `</div>` +
      `<div class="tt-vb">` +
      `<div dir="auto" class="tt-vt" title="${titleText}">${titleText}</div>` +
      `<div class="tt-va">` +
      `<button type="button" class="tt-mb" onclick="${PLAY_CLIP_HANDLER}">${ICON_REPLAY}<span>${replayLabel}</span></button>` +
      `<a class="tt-mb" href="${watchHref}" target="_blank" rel="noopener noreferrer">${ICON_EXTERNAL}<span>YouTube</span></a>` +
      `</div>` +
      `</div>` +
      `</section>`
    );
  }

  const locator = parseSourceLocator(item.sourceLocator);

  if (sourceType === 'web') {
    const webHref =
      item.sourceUrl && isSafeHttpUrl(item.sourceUrl) ? item.sourceUrl : '';
    let domain = locator?.domain?.trim() || '';
    if (!domain && webHref) {
      try {
        domain = new URL(webHref).hostname;
      } catch {
        domain = '';
      }
    }
    const badge = htmlText(m['tubitle.library.sourceWeb']());
    const openLabel = htmlText(m['tubitle.library.openInWeb']());
    const primaryTitle = title || domain;
    const subtitle = title && domain && title !== domain ? domain : '';
    return (
      `<section class="tt-sc">` +
      `<div class="tt-sm">` +
      `<span class="tt-sb">${ICON_GLOBE}<span>${badge}</span></span>` +
      (primaryTitle
        ? `<div dir="auto" class="tt-st2" title="${htmlText(primaryTitle)}">${htmlText(primaryTitle)}</div>`
        : '') +
      (subtitle
        ? `<div dir="auto" class="tt-ss">${htmlText(subtitle)}</div>`
        : '') +
      `</div>` +
      (webHref
        ? `<a class="tt-mb" href="${htmlText(webHref)}" target="_blank" rel="noopener noreferrer">${ICON_EXTERNAL}<span>${openLabel}</span></a>`
        : '') +
      `</section>`
    );
  }

  if (sourceType === 'epub') {
    const badge = htmlText(m['tubitle.library.sourceEpub']());
    const bookTitle = locator?.bookTitle?.trim() || title;
    const chapter = locator?.chapter?.trim() || '';
    return (
      `<section class="tt-sc">` +
      `<div class="tt-sm">` +
      `<span class="tt-sb">${ICON_BOOK}<span>${badge}</span></span>` +
      (bookTitle
        ? `<div dir="auto" class="tt-st2" title="${htmlText(bookTitle)}">${htmlText(bookTitle)}</div>`
        : '') +
      (chapter
        ? `<div dir="auto" class="tt-ss">${htmlText(chapter)}</div>`
        : '') +
      `</div>` +
      `</section>`
    );
  }

  if (sourceType === 'dictionary') {
    const badge = htmlText(m['tubitle.library.sourceDictionary']());
    return (
      `<section class="tt-sc">` +
      `<div class="tt-sm">` +
      `<span class="tt-sb">${ICON_SEARCH}<span>${badge}</span></span>` +
      (title
        ? `<div dir="auto" class="tt-st2" title="${htmlText(title)}">${htmlText(title)}</div>`
        : '') +
      `</div>` +
      `</section>`
    );
  }

  return title
    ? `<div dir="auto" class="tt-ft">${htmlText(title)}</div>`
    : '';
}

function renderHeroSection(
  item: LearningItem,
  translation: string,
  dictionaries: readonly DictionarySnapshot[]
) {
  // Word cards with dictionaries skip the top hero box (phonetics & POS live inside the dictionary card).
  if (item.kind === 'word' && dictionaries.length > 0) return '';
  if (!translation) return '';

  return `<section class="tt-hr"><div dir="auto" class="tt-tr">${htmlText(translation)}</div></section>`;
}

function renderDictionarySections(
  item: LearningItem,
  dictionaries: readonly DictionarySnapshot[]
) {
  const dictLabel = htmlText(m['tubitle.library.anki.dictionary']());
  const blocks: string[] = [];

  for (const dictionary of dictionaries) {
    const dictionaryName = localizeDictionaryName(dictionary, {
      bing: m['tubitle.tools.dict.bingTitle'](),
      youdao: m['tubitle.tools.dict.youdaoTitle'](),
      offline: m['tubitle.library.offlineDictionary'](),
    });
    const sourceHeading = [
      dictionaryName,
      dictionary.lemma !== item.text ? dictionary.lemma : '',
    ]
      .filter(Boolean)
      .map(htmlText)
      .join(' · ');

    const senses = dictionary.senses
      .map((sense) => {
        const defs = sense.definitions
          .map((definition, index) => {
            if (!definition) return '';
            const defTranslation = sense.definitionTranslations?.[index];
            return (
              `<div class="tt-di">` +
              `<span class="tt-dn">${index + 1}.</span>` +
              `<div>` +
              `<div dir="auto" class="tt-de">${htmlText(definition)}</div>` +
              (defTranslation && defTranslation !== definition
                ? `<div dir="auto" class="tt-dz">${htmlText(defTranslation)}</div>`
                : '') +
              `</div>` +
              `</div>`
            );
          })
          .filter(Boolean)
          .join('');

        const examples = sense.examples
          .filter(Boolean)
          .map(
            (example) =>
              `<div dir="auto" class="tt-ex">${htmlText(example)}</div>`
          )
          .join('');

        if (!defs && !examples) return '';
        const pos = sense.partOfSpeech
          ? `<div><span class="tt-pc">${htmlText(sense.partOfSpeech)}</span></div>`
          : '';
        return `<div class="tt-sn">${pos}${defs}${examples}</div>`;
      })
      .filter(Boolean)
      .join('');

    if (!senses) continue;

    const credit =
      dictionary.provider === 'wordnet'
        ? `<div class="tt-cr"><a href="${WORDNET_TERMS}">${WORDNET_CREDIT}</a></div>` +
          `<!-- ${htmlText([WORDNET_COPYRIGHT, m['tubitle.wordnet.adaptation'](), PRINCETON_NOTICE].join(' '))} -->`
        : dictionary.provider === 'free-dictionary' && dictionary.sourceUrl
          ? `<div class="tt-cr"><a href="${htmlText(dictionary.sourceUrl)}">Wiktionary</a> · <a href="${WIKTIONARY_LICENSE_URL}">CC BY-SA 4.0</a></div>`
          : '';

    const phoneticsText = (dictionary.phonetics ?? [])
      .map((value) => value.trim())
      .filter(Boolean)
      .map(htmlText)
      .join(' · ');
    const speakWord = htmlText(dictionary.lemma || item.text);
    const speakLang = htmlText(
      dictionary.language || item.sourceLanguage || 'en-US'
    );
    const listenLabel = htmlText(m['tubitle.library.listenTts']());
    const pronunciationBar =
      `<div class="tt-dp">` +
      (phoneticsText ? `<span dir="auto" class="tt-ph">${phoneticsText}</span>` : '') +
      `<button type="button" class="tt-spk" data-t="${speakWord}" data-l="${speakLang}" onclick="${SPEAK_HANDLER}" aria-label="${listenLabel}" title="${listenLabel}">${ICON_SPEAKER}</button>` +
      `</div>`;

    blocks.push(
      `<details class="tt-dc">` +
        `<summary class="tt-ds">` +
        `<span class="tt-dl">${ICON_BOOK}<span>${dictLabel}</span>${sourceHeading ? `<span dir="auto" class="tt-dr">· ${sourceHeading}</span>` : ''}</span>` +
        ICON_CHEVRON +
        `</summary>` +
        `<div class="tt-db">${pronunciationBar}${senses}${credit}</div>` +
        `</details>`
    );
  }

  return blocks;
}

function formatBulletLine(raw: string) {
  const cleaned = raw.replace(/^[-*•·]\s+/u, '').trim();
  const match = cleaned.match(/^([^:：]{1,42})([:：])\s*(.+)$/u);
  if (match) {
    return `<span class="tt-tm">${htmlText(match[1].trim())}</span>${htmlText(match[2])} ${htmlText(match[3].trim())}`;
  }
  return htmlText(cleaned);
}

function renderSentenceAnalysis(item: LearningItem, translation: string) {
  if (item.kind !== 'sentence' || !item.analysis?.trim()) return '';

  const translationHeading = m['tubitle.library.analysis.translation']().trim();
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

  const groups: Array<{ heading: string; lines: string[] }> = [];
  for (const rawLine of analysis.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const matched = headings.find((heading) => line.startsWith(heading));
    if (matched) {
      const rest = line.slice(matched.length).trim();
      groups.push({ heading: matched, lines: rest ? [rest] : [] });
    } else if (groups.length) {
      groups[groups.length - 1].lines.push(line);
    } else {
      groups.push({ heading: '', lines: [line] });
    }
  }

  const groupHtml = groups
    .map((group) => {
      if (!group.lines.length) return '';
      if (
        translation &&
        group.heading === translationHeading &&
        group.lines.join(' ').trim() === translation
      ) {
        return '';
      }
      const cleanHeading = group.heading.replace(/[:：]\s*$/u, '');
      const hasBullets = group.lines.some((line) => /^[-*•·]\s+/u.test(line));
      const body = hasBullets
        ? `<ul class="tt-al">${group.lines
            .map((line) => `<li>${formatBulletLine(line)}</li>`)
            .join('')}</ul>`
        : group.lines
            .map((line) => `<div class="tt-ab">${htmlText(line)}</div>`)
            .join('');
      return (
        `<div class="tt-ag">` +
        (cleanHeading
          ? `<div class="tt-at">${htmlText(cleanHeading)}</div>`
          : '') +
        body +
        `</div>`
      );
    })
    .filter(Boolean)
    .join('');

  if (!groupHtml) return '';

  return (
    `<section dir="auto" class="tt-ac">` +
    `<div class="tt-ey">${ICON_SPARKLE}<span>${htmlText(m['tubitle.library.anki.analysis']())}</span></div>` +
    groupHtml +
    `</section>`
  );
}

function cardBack(item: LearningItem) {
  const sections: string[] = [];
  const sourceType = item.sourceType || (item.videoId ? 'youtube' : 'dictionary');
  const translation = item.translation.trim();
  const context = (item.context || item.contextParagraph || '').trim();
  const note = item.note.trim();
  const contextTranslation =
    item.kind === 'word'
      ? note.match(/^语境译文[：:]\s*([\s\S]+)$/u)?.[1]?.trim()
      : undefined;
  const dictionaries = readDictionarySnapshots(item.analysis);

  const hero = renderHeroSection(item, translation, dictionaries);
  if (hero) sections.push(hero);

  const sourceCard = renderSourceSection(item);
  if (sourceType === 'youtube' && sourceCard) sections.push(sourceCard);

  const sourceLine = context && context !== item.text.trim() ? context : '';
  const quoteTranslation = item.kind === 'word' ? contextTranslation : '';
  if (sourceLine || quoteTranslation) {
    const contextLabel =
      sourceType === 'epub'
        ? m['tubitle.library.anchorEpubTitle']()
        : sourceType === 'web'
          ? m['tubitle.library.anchorWebTitle']()
          : sourceType === 'dictionary'
            ? m['tubitle.library.anchorDictTitle']()
            : m['tubitle.library.anki.context']();
    const listenLabel = htmlText(m['tubitle.library.listenTts']());
    const speakLang = htmlText(item.sourceLanguage || 'en-US');
    const contextSpeaker = sourceLine
      ? `<button type="button" class="tt-spk" data-t="${htmlText(sourceLine)}" data-l="${speakLang}" onclick="${SPEAK_HANDLER}" aria-label="${listenLabel}" title="${listenLabel}">${ICON_SPEAKER}</button>`
      : '';
    sections.push(
      `<section class="tt-ctx">` +
        `<div class="tt-eyr"><div class="tt-ey">${ICON_QUOTE}<span>${htmlText(contextLabel)}</span></div>${contextSpeaker}</div>` +
        (sourceLine
          ? `<div dir="auto" class="tt-ce">${captionText(sourceLine, item.kind === 'word' ? item.text : '')}</div>`
          : '') +
        (quoteTranslation
          ? `<div dir="auto" class="tt-cz">${htmlText(quoteTranslation)}</div>`
          : '') +
        `</section>`
    );
  }

  const analysisSection = renderSentenceAnalysis(item, translation);
  if (analysisSection) sections.push(analysisSection);

  sections.push(...renderDictionarySections(item, dictionaries));

  if (note && !contextTranslation) {
    sections.push(
      `<section class="tt-nt">` +
        `<div class="tt-ey">${ICON_NOTE}<span>${htmlText(m['tubitle.library.noteLabel']())}</span></div>` +
        `<div dir="auto" class="tt-nb">${htmlText(note)}</div>` +
        `</section>`
    );
  }

  // Place non-video source metadata card cleanly at the bottom (Web / EPUB / Dictionary).
  if (sourceType !== 'youtube' && sourceCard) sections.push(sourceCard);

  return sections.length
    ? `<style>${CARD_STYLE}</style><div class="tt-anki"><div class="tt-st">${sections.join('')}</div></div>`
    : '';
}

function cardFront(item: LearningItem) {
  const text = htmlText(item.text);
  const lang = htmlText(item.sourceLanguage || 'en-US');
  const listenLabel = htmlText(m['tubitle.library.listenTts']());
  return (
    `<div style="display:inline-flex;align-items:center;justify-content:center;gap:10px;max-width:100%">` +
    `<span dir="auto">${text}</span>` +
    `<button type="button" data-t="${text}" data-l="${lang}" onclick="${SPEAK_HANDLER}" aria-label="${listenLabel}" title="${listenLabel}" style="appearance:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;flex-shrink:0;border-radius:999px;border:1px solid rgba(128,128,144,.32);background:rgba(120,99,181,.14);color:#8b78de;cursor:pointer;padding:0;vertical-align:middle">${ICON_SPEAKER}</button>` +
    `</div>`
  );
}

export function learningAnkiTsv(items: readonly LearningItem[]) {
  const rows = items.map((item) => {
    const sourceType = item.sourceType || (item.videoId ? 'youtube' : 'dictionary');
    const tags = [
      'tubitle',
      `tubitle::${item.kind}`,
      `tubitle::from::${sourceType}`,
      item.sourceLanguage &&
        `tubitle::source::${item.sourceLanguage.toLowerCase()}`,
      item.targetLanguage &&
        `tubitle::target::${item.targetLanguage.toLowerCase()}`,
    ]
      .filter(Boolean)
      .join(' ');

    // Keep the same note on reimport while allowing identical fronts from different contexts.
    return [
      cardFront(item),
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
