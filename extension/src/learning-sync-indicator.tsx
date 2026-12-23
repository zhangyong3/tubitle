import { SignInButton } from "./sign-in-button";
import { useState, type ReactNode } from 'react';
import { t, getUiLanguage } from './shared/i18n';
import { useI18n } from './shared/use-i18n';
import { learningPageUrl, type SyncStatus } from './shared/learning-sync';
import { RECORDS_GUIDE_TEXT_ID } from './records-guide';

export function LearningLibraryLink({ onGuidedOpen }: { onGuidedOpen?: () => void } = {}) {
  useI18n();
  const label = t('学习库');
  return <a className="subtitle-icon" href={learningPageUrl('learning-library', getUiLanguage())} target="_blank" rel="noreferrer" aria-label={label} title={label}
    data-records-guide-anchor={onGuidedOpen ? "" : undefined}
    aria-describedby={onGuidedOpen ? RECORDS_GUIDE_TEXT_ID : undefined} onClick={onGuidedOpen}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 6v14M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z" />
    </svg>
  </a>;
}

export function DismissibleNotice({ error, children, onDismiss }: {
  error?: boolean;
  children: ReactNode;
  onDismiss: () => void;
}) {
  return <div className={`learning-sync-indicator${error ? '' : ' learning-sync-reminder'}`}>
    <div className="learning-sync-content" role={error ? 'alert' : 'status'}>{children}</div>
    <button type="button" className="subtitle-icon learning-sync-dismiss" aria-label={t('关闭提示')} title={t('关闭提示')} onClick={onDismiss}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
    </button>
  </div>;
}

function useDismissibleMessage(message?: string) {
  const [dismissedMessage, setDismissedMessage] = useState<string>();
  // A changed or cleared message ends the previous dismissal.
  if (dismissedMessage !== undefined && dismissedMessage !== message) {
    setDismissedMessage(undefined);
  }
  return [message !== dismissedMessage ? message : undefined, () => setDismissedMessage(message)] as const;
}

interface IndicatorProps {
  status?: SyncStatus;
  loginNotice?: string;
  checkingOwner?: boolean;
  dismissLookupReminder?: () => void;
}

export function LearningSyncStatusView({ status, loginNotice, checkingOwner, dismissLookupReminder }: IndicatorProps) {
  useI18n();
  const [syncError, dismissSyncError] = useDismissibleMessage(status?.error);
  const [loginError, dismissLoginError] = useDismissibleMessage(status?.connected ? undefined : loginNotice);
  // Focusing the panel can start a recheck between pressing and clicking
  // the close button. Keep the guest reminder mounted through that recheck.
  const lookupReminder = !status?.connected && dismissLookupReminder;
  const visibleSyncError = checkingOwner ? undefined : syncError;
  const visibleLoginError = checkingOwner ? undefined : loginError;
  const hasError = Boolean(visibleSyncError || visibleLoginError);
  if (!hasError && !lookupReminder) return null;

  function dismiss() {
    if (visibleSyncError) dismissSyncError();
    if (visibleLoginError) dismissLoginError();
    if (lookupReminder) lookupReminder();
  }

  return <DismissibleNotice error={hasError} onDismiss={dismiss}>
    {visibleLoginError && <span className="learning-login-notice" dir="auto">{t(visibleLoginError)}</span>}
    {lookupReminder && <span dir="auto">{t('登录后同步学习记录')}</span>}
    {(visibleLoginError || lookupReminder) && <SignInButton />}
    {visibleSyncError && <span className="learning-sync-detail" dir="auto">{t(visibleSyncError)}</span>}
  </DismissibleNotice>;
}
