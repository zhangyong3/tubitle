import { t, initializeI18n } from "./shared/i18n";
import { useI18n } from "./shared/use-i18n";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getSettings, updateSettings } from "./shared/settings";
import type { ExtensionSettings } from "./shared/types";

function App() {
  useI18n();
  const [settings, setSettings] = useState<ExtensionSettings>();

  useEffect(() => {
    void getSettings().then(setSettings);
  }, []);

  async function patch(value: Partial<ExtensionSettings>) {
    const next = await updateSettings(value);
    setSettings(next);
  }

  if (!settings) return <div className="app"><div className="brand">Tubitle</div><p className="muted">{t("正在加载…")}</p></div>;
  return (
    <div className="app">
      <div className="brand">Tubitle</div>
      <p className="muted" lang="en">Learn English with YouTube</p>
      <div className="row">
        <span>{t("启用字幕插件")}</span>
        <button className={`toggle ${settings.enabled ? "on" : ""}`} onClick={() => void patch({ enabled: !settings.enabled })} aria-label={t("启用字幕插件")}><span /></button>
      </div>
      <div className="row">
        <span>{t("显示翻译")}</span>
        <button className={`toggle ${settings.showChinese ? "on" : ""}`} onClick={() => void patch({ showChinese: !settings.showChinese })} aria-label={t("显示翻译")}><span /></button>
      </div>
      <button className="primary" onClick={() => void chrome.runtime.openOptionsPage()}>{t("完整设置")}</button>
    </div>
  );
}

initializeI18n(true);
createRoot(document.getElementById("root")!).render(<App />);
