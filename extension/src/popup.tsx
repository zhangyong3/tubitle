import { SignInButton } from "./sign-in-button";
import { t, initializeI18n } from "./shared/i18n";
import { useI18n } from "./shared/use-i18n";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { learningPageUrl, TUBITLE_SITE_URL, type SyncStatus } from "./shared/learning-sync";
import { sendMessage } from "./shared/messaging";
import { getSettings, updateSettings } from "./shared/settings";
import type { ExtensionSettings } from "./shared/types";

function formatDuration(durationMs: number) {
  const seconds = Math.floor(durationMs / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0"))
    .join(":");
}

function avatarUrl(image?: string | null) {
  if (!image?.trim()) return undefined;
  try {
    const url = new URL(image, TUBITLE_SITE_URL);
    return url.protocol === "https:" || url.origin === TUBITLE_SITE_URL ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function AccountCard({ status }: { status?: SyncStatus }) {
  const language = useI18n();
  const [failedImage, setFailedImage] = useState<string>();

  if (status?.connected) {
    const name = status.name?.trim() || "Tubitle";
    const image = avatarUrl(status.image);
    const credits = status.creditsBalance !== undefined
      ? new Intl.NumberFormat(language).format(status.creditsBalance)
      : "—";
    return (
      <section className="account">
        <div className="profile">
          <span className="avatar" aria-hidden="true">
            {Array.from(name)[0]?.toLocaleUpperCase(language)}
            {image && image !== failedImage && (
              <img src={image} alt="" referrerPolicy="no-referrer" onError={() => setFailedImage(image)} />
            )}
          </span>
          <a className="profile-name" href={learningPageUrl("settings/membership", language)}
            target="_blank" rel="noreferrer" dir="auto">{name}</a>
        </div>
        <dl className="stats">
          <div className="metric">
            <dt>{t("剩余积分")}</dt>
            <dd dir="ltr">{credits}</dd>
          </div>
          <div className="metric">
            <dt>{t("今日语聊时长")}</dt>
            <dd dir="ltr">{formatDuration((status.todayVoiceSeconds ?? 0) * 1000)}</dd>
          </div>
        </dl>
      </section>
    );
  }

  const notice = status ? status.error : "正在检查 Tubitle 登录状态…";
  if (notice) {
    return <section className="account account-notice" role="status">{t(notice)}</section>;
  }

  return (
    <section className="account card-login">
      <div className="account-copy">
        <strong>{t("登录 Tubitle")}</strong>
        <small>{t("同步学习记录，查看积分与语聊时长")}</small>
      </div>
      <SignInButton />
    </section>
  );
}

function App() {
  const language = useI18n();
  const [settings, setSettings] = useState<ExtensionSettings>();
  const [status, setStatus] = useState<SyncStatus>();
  const [webTab, setWebTab] = useState<{ id: number; origin: string; host: string }>();
  const [webReaderActive, setWebReaderActive] = useState(false);
  const [webAutoSite, setWebAutoSite] = useState(false);
  const [webBusy, setWebBusy] = useState(false);

  useEffect(() => {
    void getSettings().then(setSettings);
    let active = true;
    void sendMessage<SyncStatus>({ type: "LEARNING_SYNC_STATUS", fresh: true }).then(value => {
      if (active) setStatus(value);
    }).catch(() => {
      if (active) setStatus({ connected: false, pending: 0, error: "暂时无法连接 Tubitle，请稍后重试" });
    });
    void chrome.tabs?.query({ active: true, currentWindow: true }).then(async tabs => {
      const tab = tabs[0];
      if (!active || !tab?.id || !tab.url) return;
      try {
        const url = new URL(tab.url);
        if ((url.protocol === "https:" || url.protocol === "http:") && !/(?:^|\.)youtube\.com$/i.test(url.hostname)) {
          const info = { id: tab.id, origin: url.origin, host: url.hostname };
          setWebTab(info);
          const state = await sendMessage<{ active: boolean; autoSite: boolean }>({
            type: "GET_WEB_READER_STATE", tabId: info.id, origin: info.origin,
          }).catch(() => null);
          if (active && state) {
            setWebReaderActive(state.active);
            setWebAutoSite(state.autoSite);
          }
        }
      } catch { /* Ignore non-web tabs. */ }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function toggleSubtitles() {
    if (settings) setSettings(await updateSettings({ enabled: !settings.enabled }));
  }

  async function toggleWebReader() {
    if (!webTab || webBusy) return;
    setWebBusy(true);
    try {
      const res = await sendMessage<{ active: boolean }>({
        type: webReaderActive ? "DISABLE_WEB_READER" : "ENABLE_WEB_READER",
        tabId: webTab.id,
      });
      setWebReaderActive(res.active);
    } finally {
      setWebBusy(false);
    }
  }

  async function toggleAutoSite(checked: boolean) {
    if (!webTab || webBusy) return;
    setWebBusy(true);
    try {
      if (checked) {
        const granted = await chrome.permissions.request({ origins: [`${webTab.origin}/*`] });
        if (!granted) return;
      }
      const res = await sendMessage<{ autoSite: boolean }>({
        type: "SET_WEB_READER_SITE_AUTO",
        origin: webTab.origin,
        enabled: checked,
      });
      setWebAutoSite(res.autoSite);
      if (checked && !webReaderActive) {
        const enabled = await sendMessage<{ active: boolean }>({ type: "ENABLE_WEB_READER", tabId: webTab.id });
        setWebReaderActive(enabled.active);
      }
    } finally {
      setWebBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="brand">Tubitle</div>
      <p className="tagline" lang="en">Learn English with YouTube</p>
      <AccountCard status={status} />
      <div className="controls">
        <div className="row">
          <span>{t("启用字幕插件")}</span>
          <button type="button" className="toggle" role="switch" aria-checked={settings?.enabled ?? false}
            disabled={!settings} onClick={() => void toggleSubtitles()} aria-label={t("启用字幕插件")}><span /></button>
        </div>
        {webTab && (
          <div style={{ display: "grid", gap: "8px", paddingTop: "8px", borderTop: "1px solid var(--border, #292c38)" }}>
            <div className="row">
              <span>{t("本页双击查词与难句分析")}</span>
              <button type="button" className="toggle" role="switch" aria-checked={webReaderActive}
                disabled={webBusy} onClick={() => void toggleWebReader()} aria-label={t("本页双击查词与难句分析")}><span /></button>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", opacity: 0.85, cursor: "pointer" }}>
              <input type="checkbox" checked={webAutoSite} disabled={webBusy} onChange={(e) => void toggleAutoSite(e.target.checked)} />
              <span>{t("在此网站自动启用")} ({webTab.host})</span>
            </label>
          </div>
        )}
        <div style={{ display: "flex", gap: "8px", fontSize: "12px", justifyContent: "space-between" }}>
          <a href={learningPageUrl("tools/dictionary", language)} target="_blank" rel="noreferrer">{t("免费查词页")}</a>
          <a href={learningPageUrl("tools/epub-reader", language)} target="_blank" rel="noreferrer">{t("本地 EPUB 阅读器")}</a>
        </div>
        <button type="button" className="primary" onClick={() => void chrome.runtime.sendMessage({ type: "OPEN_SETTINGS" })}>{t("完整设置")}</button>
      </div>
    </div>
  );
}

initializeI18n(true);
createRoot(document.getElementById("root")!).render(<App />);
