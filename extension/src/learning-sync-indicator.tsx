import { t, getUiLanguage } from './shared/i18n';
import { useI18n } from './shared/use-i18n';
import { TUBITLE_SITE_URL, type SyncStatus } from './shared/learning-sync';

export function learningDuration(durationMs = 0): string {
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

interface IndicatorProps { loginNotice?: string }

export function LearningSyncStatusView({ status, loginNotice }: IndicatorProps & { status?: SyncStatus }) {
  useI18n();
  const base = `${TUBITLE_SITE_URL}${getUiLanguage().startsWith('zh') ? '/zh' : ''}`;
  return <div className={`learning-sync-indicator${status?.connected ? ' connected' : loginNotice ? ' login-required' : ''}`} role={!status?.connected && loginNotice ? 'alert' : 'status'}>
    <div className="learning-sync-content">
      {status?.connected ? <>
        <a className="learning-account" href={`${base}/learning-library`} target="_blank" rel="noreferrer">{status.name || 'Tubitle'}</a>
        <span className="learning-today">{t('今日 {0} 句', status.today?.sentences ?? 0)}</span>
        <span className="learning-duration">{t('时长 {0}', learningDuration(status.today?.durationMs))}</span>
        {(status.error || status.pending > 0) && <span className="learning-sync-detail">{status.error ? t(status.error) : t('学习库：{0} 条待上传', status.pending)}</span>}
      </> : <>
        {loginNotice && <span className="learning-login-notice">{t(loginNotice)}</span>}
        {status || loginNotice ? <a className="learning-login-link" href={`${base}/sign-in`} target="_blank" rel="noreferrer">
          {t(loginNotice ? '登录 Tubitle' : '登录 Tubitle，自动同步学习记录')}<span aria-hidden="true"> ↗</span>
        </a> : <span>{t('正在检查 Tubitle 登录状态…')}</span>}
        {status?.error && <span className="learning-sync-detail">{t(status.error)}</span>}
      </>}
    </div>
  </div>;
}
