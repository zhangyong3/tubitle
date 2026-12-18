import { t } from './shared/i18n';

export function HistoryDeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="history-icon history-delete" aria-label={label} title={t('删除这条本地历史')} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg>
  </button>;
}
