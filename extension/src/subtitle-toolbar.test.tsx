import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubtitleToolbar } from './subtitle-toolbar';
import type { AiSubtitleState } from './shared/ai-subtitles';
const props = { mode: 'bilingual' as const, onModeChange() {}, autoFollow: true, onAutoFollowChange() {}, canExport: true, exporting: false, onExport() {} };
function aiButton(status: AiSubtitleState['status']) {
  const html = renderToStaticMarkup(<SubtitleToolbar {...props} ai={{ status, enabled: status === 'completed', progress: 0, total: 10, credits: 2, available: true }} />);
  return html.match(/<button[^>]*class="subtitle-icon ai-translate"[^>]*>/)?.[0] || '';
}
it.each(['checking', 'starting', 'recovering', 'queued', 'running'] as const)('disables the AI button while %s', status => {
  expect(aiButton(status)).toContain('disabled=""');
  expect(aiButton(status)).toContain('aria-busy="true"');
});
it.each(['idle', 'completed', 'failed'] as const)('enables the AI button when %s', status => {
  expect(aiButton(status)).not.toContain('disabled=');
  expect(aiButton(status)).toContain('aria-busy="false"');
});
