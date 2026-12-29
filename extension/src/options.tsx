import { VoiceSettings } from "./voice-settings";
import { dictionaryPermissionOrigins, ONLINE_DICTIONARIES } from "./shared/online-dictionaries";
import { WIKTIONARY_ORIGIN } from "./shared/wiktionary-audio";
import { parseCustomDictionaryUrl, type CustomDictionary } from "./shared/custom-dictionaries";
import { optionalTranslationOrigin } from "./shared/translation-permissions";
import { translateInChrome } from "./shared/chrome-translator";
import { t, initializeI18n, UI_LANGUAGES, setUiLanguage } from "./shared/i18n";
import { useI18n } from "./shared/use-i18n";
import { createSettingsAutosave } from "./shared/settings-autosave";
import { normalizeHistoryDays } from "./shared/history-retention";
import { useEffect, useRef, useState, type ChangeEvent, type SetStateAction, type FocusEvent, type KeyboardEvent } from "react";
import { createRoot } from "react-dom/client";
import { LANGUAGES, languageName } from "./shared/languages";
import { DEFAULT_SETTINGS, getSettings, MAX_AUTO_RETURN_SECONDS, normalizeAutoReturnSeconds, updateSettings } from "./shared/settings";
import {
  removeOfflineDictionary,
  removeOfflineDictionaryCss,
  removeOfflineDictionaryResources,
  saveOfflineDictionary,
  saveOfflineDictionaryCss,
  saveOfflineDictionaryResources
} from "./shared/offline-dictionary";
import type { ExtensionSettings, ShortcutSettings, TranslationProvider } from "./shared/types";
import {
  collectDictionaryFilesFromDirectoryHandle,
  selectDictionaryDirectoryFiles,
  type DirectoryHandleLike
} from "./shared/dictionary-directory";
import { sendMessage } from "./shared/messaging";
import { KEYLESS_PROVIDERS, isKeylessProvider } from "./shared/service-mode";
import { findShortcutConflict, shortcutFromEvent } from "./content/shortcuts";
import {
  DEFAULT_WEB_READER_MODIFIERS,
  formatWebReaderModifiers,
  toggleWebReaderModifier,
  WEB_READER_MODIFIER_ORDER,
  webReaderModifierLabel,
} from "./shared/web-reader-shortcut";

const categories = [
  { id: "general", label: "常规", icon: "settings", description: "" },
  { id: "services", label: "翻译与语聊", icon: "services", description: "配置字幕翻译引擎与 AI 语聊偏好。" },
  { id: "dictionary", label: "词典", icon: "dictionary", description: "" },
  { id: "about", label: "关于 Tubitle", icon: "info", description: "" }
] as const;
type CategoryId = typeof categories[number]["id"];

function CategoryIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    settings: "M4 7h16M4 17h16M8 4v6M16 14v6",
    services: "m9 4-5 8 5 8m6-16 5 8-5 8M13 5l-2 14",
    dictionary: "M12 6C9 4 5 4 3 5v14c3-1 6-1 9 1m0-14c3-2 7-2 9-1v14c-3-1-6-1-9 1V6Z",
    info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-8h.01"
  };
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

const shortcutLabels: Record<keyof ShortcutSettings, string> = {
  previous: "上一句",
  next: "下一句",
  repeat: "重复当前句",
  slower: "调慢播放速度",
  normalSpeed: "恢复正常速度",
  faster: "调快播放速度",
  togglePlayback: "播放／暂停",
  toggleTranslation: "显示/隐藏翻译",
  analyze: "解析当前句",
  askVoice: "唤起 AI 语音"
};
const shortcutNames = Object.keys(shortcutLabels) as Array<keyof ShortcutSettings>;
const dictionaryLanguages = {
  bing: "主要支持英语和中文",
  youdao: "支持英语、中文、日语、韩语和法语",
  wordnet: "仅支持英语",
  "free-dictionary": "支持多种语言"
};

export function App({ initialCategory = "general", languageSetup = false, extensionVersion }: {
  initialCategory?: CategoryId;
  languageSetup?: boolean;
  extensionVersion?: string;
}) {
  const uiLanguage = useI18n();
  const [form, setFormState] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryId>(initialCategory);
  const [saveStatus, setSaveStatus] = useState("所有更改已保存");
  const formRef = useRef(form);
  const autosave = useRef(createSettingsAutosave(updateSettings));
  const revision = useRef(0);
  const [dictionaryBusy, setDictionaryBusy] = useState(false);
  const [dictionaryMessage, setDictionaryMessage] = useState("");
  const [providerMessage, setProviderMessage] = useState("");
  const [testedProvider, setTestedProvider] = useState<TranslationProvider>();
  const dictionaryDirectoryInput = useRef<HTMLInputElement>(null);
  const [shortcutConflict, setShortcutConflict] = useState<{ field: keyof ShortcutSettings; key: string; existing: keyof ShortcutSettings }>();

  useEffect(() => {
    formRef.current = { ...formRef.current, uiLanguage };
    setFormState((current) => ({ ...current, uiLanguage }));
  }, [uiLanguage]);

  useEffect(() => {
    void getSettings().then((settings) => {
      formRef.current = settings;
      setFormState(settings);
      setLoaded(true);
    });
  }, []);

  async function requestApiPermissions(settings: ExtensionSettings, provider: TranslationProvider): Promise<boolean> {
    const origin = optionalTranslationOrigin(provider, settings);
    return !origin || chrome.permissions.request({ origins: [origin] });
  }

  // Serialize patches so rapid edits cannot overwrite one another or dictionary imports.
  function setForm(action: SetStateAction<ExtensionSettings>) {
    const current = formRef.current;
    const next = typeof action === "function" ? action(current) : action;
    const patch: Partial<ExtensionSettings> = {};
    for (const key of Object.keys(next) as Array<keyof ExtensionSettings>) {
      if (JSON.stringify(current[key]) !== JSON.stringify(next[key])) {
        Object.assign(patch, { [key]: next[key] });
      }
    }
    if (next.uiLanguage !== current.uiLanguage) setUiLanguage(next.uiLanguage);
    formRef.current = next;
    setFormState(next);
    // Keep an empty number field editable without persisting an unintended default.
    if (!Number.isFinite(patch.autoReturnToSubtitlesSeconds)) delete patch.autoReturnToSubtitlesSeconds;
    if (!Number.isFinite(patch.historyRetentionDays)) delete patch.historyRetentionDays;
    if (Object.keys(patch).length === 0) return;
    const version = ++revision.current;
    setSaveStatus("正在保存…");
    void persist(patch, version);
  }

  async function persist(patch: Partial<ExtensionSettings>, version = ++revision.current) {
    setSaveStatus("正在保存…");
    try {
      await autosave.current.save(patch);
      if (version === revision.current) setSaveStatus("所有更改已保存");
    } catch {
      if (version === revision.current) setSaveStatus("保存失败，请重试");
    }
  }

  function normalizeField(event: FocusEvent<HTMLFormElement>) {
    if (event.target.id === "auto-return-subtitles") {
      setForm((current) => ({ ...current, autoReturnToSubtitlesSeconds: normalizeAutoReturnSeconds(current.autoReturnToSubtitlesSeconds) }));
    } else if (event.target.id === "history-limit") {
      setForm((current) => ({ ...current, historyRetentionDays: normalizeHistoryDays(current.historyRetentionDays) }));
    } else if (event.target.id === "ms-endpoint") {
      setForm((current) => ({ ...current, microsoftTranslatorEndpoint: current.microsoftTranslatorEndpoint.trim().replace(/\/+$/, "") }));
    }
  }

  async function testProvider(provider: TranslationProvider) {
    setTestedProvider(provider);
    setProviderMessage("正在测试连接…");
    try {
      if (!await requestApiPermissions(form, provider)) throw new Error("需要先允许访问所配置的 API 域名");
      await autosave.current.settled();
      await autosave.current.save({});
      if (provider === "chrome-local") await translateInChrome("This is a connection test.", "en", form.targetLanguage, undefined, loaded => setProviderMessage(t("语言包下载进度：{0}%", Math.round(loaded * 100))));
      else await sendMessage({ type: "TEST_PROVIDER", provider });
      setProviderMessage("连接成功 ✓");
    } catch (error) {
      setProviderMessage(error instanceof Error ? error.message : "连接失败");
    }
  }

  function recordShortcut(name: keyof ShortcutSettings, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Tab" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.key === "Escape") {
      event.currentTarget.blur();
      return;
    }
    if (event.repeat || ["Control", "Alt", "AltGraph", "Shift", "Meta", "Dead", "Process", "Unidentified"].includes(event.key)) return;
    const pressed = shortcutFromEvent(event);
    const value = pressed === "Backspace" || pressed === "Delete" ? "" : pressed;
    const existing = findShortcutConflict(formRef.current.shortcuts, name, value);
    if (existing) {
      setShortcutConflict({ field: name, key: value, existing });
      return;
    }
    setShortcutConflict(undefined);
    setForm((current) => ({ ...current, shortcuts: { ...current.shortcuts, [name]: value } }));
  }

  async function importDictionaryFiles(files: File[], preferredDirectoryName?: string) {
    setDictionaryBusy(true);
    setDictionaryMessage("正在扫描并导入词典目录…");
    try {
      const { mdx, css, mddFiles, directoryName } = selectDictionaryDirectoryFiles(files, preferredDirectoryName);
      await navigator.storage.persist?.();
      const dictionaryMetadata = await saveOfflineDictionary(mdx);
      const cssMetadata = css
        ? await saveOfflineDictionaryCss(css)
        : (await removeOfflineDictionaryCss(), { configured: false, name: "", size: 0, lastModified: 0 });
      const resourceMetadata = mddFiles.length > 0
        ? await saveOfflineDictionaryResources(mddFiles)
        : (await removeOfflineDictionaryResources(), { configured: false, files: [] });
      setForm((current) => ({ ...current,
        offlineDictionary: dictionaryMetadata,
        offlineDictionaryCss: cssMetadata,
        offlineDictionaryResources: resourceMetadata,
        offlineDictionaryDirectory: { name: directoryName, lastImported: Date.now() }
      }));
      setDictionaryMessage(`词典已导入。MDX：${mdx.name}；CSS：${css?.name || "N/A"}；MDD：${mddFiles.length}`);
    } catch (error) {
      setDictionaryMessage(error instanceof Error ? error.message : "导入词典目录失败");
    } finally {
      setDictionaryBusy(false);
    }
  }

  async function pickDictionaryDirectory() {
    type ShowDirectoryPicker = (options?: { id?: string; mode?: "read" | "readwrite" }) => Promise<DirectoryHandleLike>;
    const showDirectoryPicker = (window as Window & { showDirectoryPicker?: ShowDirectoryPicker }).showDirectoryPicker;
    if (typeof showDirectoryPicker !== "function") {
      dictionaryDirectoryInput.current?.click();
      return;
    }
    try {
      const handle = await showDirectoryPicker({ id: "tubitle-offline-dictionary", mode: "read" });
      setDictionaryBusy(true);
      setDictionaryMessage("正在扫描并导入词典目录…");
      const { directoryName, files } = await collectDictionaryFilesFromDirectoryHandle(handle);
      await importDictionaryFiles(files, directoryName);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setDictionaryMessage(error instanceof Error ? error.message : "导入词典目录失败");
      setDictionaryBusy(false);
    }
  }

  async function chooseDictionaryDirectory(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length === 0) return;
    await importDictionaryFiles(files);
  }

  async function removeDictionary() {
    setDictionaryBusy(true);
    try {
      await removeOfflineDictionary();
      await removeOfflineDictionaryCss();
      await removeOfflineDictionaryResources();
      setForm((current) => ({ ...current,
        offlineDictionary: { configured: false, name: "", size: 0, lastModified: 0 },
        offlineDictionaryCss: { configured: false, name: "", size: 0, lastModified: 0 },
        offlineDictionaryResources: { configured: false, files: [] },
        offlineDictionaryDirectory: { name: "", lastImported: 0 }
      }));
      setDictionaryMessage("已移除离线词典。");
    } catch (error) {
      setDictionaryMessage(error instanceof Error ? error.message : "移除离线词典失败");
    } finally {
      setDictionaryBusy(false);
    }
  }

  function editCustomDictionary(id: string, fields: Partial<Pick<CustomDictionary, "name" | "url">>) {
    setForm((current) => ({
      ...current,
      customDictionaries: current.customDictionaries.map((entry) => entry.id === id ? { ...entry, ...fields } : entry)
    }));
  }

  const category = categories.find((item) => item.id === activeCategory)!;
  const offlineGuideUrl = `https://tubitle.com${uiLanguage.startsWith("zh") ? "/zh" : ""}/offline-dictionary`;
  if (!loaded) return <main className="loading" role="status">{t("正在加载设置…")}</main>;
  return (
    <div className="settings-shell">
      <aside className="sidebar" aria-label={t("设置导航")}>
        <div className="brand"><img className="brand-mark" src="icons/logo.svg" alt="" width="26" height="26" /><span>Tubitle <span className="brand-label">{t("设置")}</span></span></div>
        <nav aria-label={t("设置分类")}>
          {categories.map((item) =>
            <button key={item.id} type="button" className={`nav-item ${activeCategory === item.id ? "is-active" : ""}`} aria-current={activeCategory === item.id ? "page" : undefined} onClick={() => setActiveCategory(item.id)}>
              <CategoryIcon name={item.icon} /><span>{t(item.label)}</span>
            </button>
          )}
        </nav>
        <div className="sidebar-footer">Tubitle<span>{t("浏览器扩展")}</span></div>
      </aside>
      <main className="page">
        <header className="page-header">
          <div>
            <h1>{activeCategory === "about" ? t(category.label) : t("{0}设置", t(category.label))}</h1>
            {category.description && <p className="lead">{t(category.description)}</p>}
          </div>
          {activeCategory !== "about" && <span className={`save-status ${saveStatus.includes("失败") ? "is-error" : ""}`} role="status">
            {t(saveStatus)}{saveStatus.includes("失败") && <button type="button" className="retry-save" onClick={() => void persist({})}>{t("重试")}</button>}
          </span>}
        </header>
        {activeCategory === "about" && <section className="card about-card" aria-labelledby="about-title">
          <h2 id="about-title">{t("用 YouTube 学英语")}</h2>
          <p className="about-tagline">{t("看你喜欢的视频，弄懂每个词，把听到的英语变成自己的表达。")}</p>
          <footer className="about-details">
            {extensionVersion && <span>{t("扩展版本 {0}", extensionVersion)}</span>}
            <span>{t("© {0} Tubitle。保留所有权利。", new Date().getFullYear())}</span>
          </footer>
        </section>}
        <form hidden={activeCategory === "about"} onSubmit={(event) => event.preventDefault()} onBlur={normalizeField}>
        <div hidden={activeCategory !== "services"}>
        <section className="card">
          <h2>{t("字幕翻译")}</h2>
          <div className="field">
            <label htmlFor="provider">{t("翻译服务商")}</label>
            <select id="provider" value={form.provider} onChange={(event) => { setForm({ ...form, serviceMode: event.target.value === "hy-mt-local" ? "tubitle" : "custom", provider: event.target.value as TranslationProvider }); setProviderMessage(""); }}>
              {/* Temporarily closed. Restore this entry and TUBITLE_SUBTITLE_SERVICE_ENABLED together.
              <option value="hy-mt-local">{t("Tubitle 服务（有配额限制）")}</option>
              */}
              <optgroup label={t("免 Key 翻译")} >{KEYLESS_PROVIDERS.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</optgroup>
              <optgroup label={t("自备 API Key")}><option value="microsoft">Microsoft Translator</option>
              <option value="google">Google Cloud Translation</option></optgroup>
            </select>
          </div>
          <p className="hint">{t("默认使用 Microsoft Edge 翻译，无需填写 API Key。自备 API 的密钥仅保存在本机浏览器，不会上传到 Tubitle。")}</p>
          {form.provider === "hy-mt-local" ? <p className="hint">{t("由 Tubitle 提供字幕翻译，受账号套餐额度限制。")}</p> : isKeylessProvider(form.provider) ? <>
          <p className="hint">{form.provider === "chrome-local" ? t("翻译在本机运行。需桌面 Chrome 138 或更新版本；首次使用需要点击测试并下载语言包，视频页面也可能需要点击播放以完成初始化。") : t("无需填写 Key，字幕会发送到所选服务。服务可能限流或变更；不可用时请切换引擎。点击测试可授予该服务域名的访问权限。")}</p>
          <div className="actions"><button className="secondary" type="button" onClick={() => void testProvider(form.provider)}>{t("测试翻译引擎")}</button></div>
          {testedProvider === form.provider && providerMessage && <p className="hint" role="status">{t(providerMessage)}</p>}
          </> : form.provider === "microsoft" ? <>
          <h3>Microsoft Translator</h3>
          <div className="grid">
            <div className="field"><label htmlFor="ms-key">Subscription Key</label><input id="ms-key" type="password" value={form.microsoftTranslatorKey} onChange={(event) => setForm({ ...form, microsoftTranslatorKey: event.target.value })} autoComplete="off" /></div>
            <div className="field"><label htmlFor="ms-region">Region</label><input id="ms-region" value={form.microsoftTranslatorRegion} onChange={(event) => setForm({ ...form, microsoftTranslatorRegion: event.target.value })} /></div>
            <div className="field full"><label htmlFor="ms-endpoint">Endpoint</label><input id="ms-endpoint" type="url" value={form.microsoftTranslatorEndpoint} onChange={(event) => setForm({ ...form, microsoftTranslatorEndpoint: event.target.value })} /></div>
          </div>
          <div className="actions"><button className="secondary" type="button" onClick={() => void testProvider("microsoft")}>{t("测试 Microsoft")}</button></div>
          {testedProvider === "microsoft" && providerMessage && <p className="hint" role="status">{t(providerMessage)}</p>}
          </> : <>
          <h3>Google Cloud Translation</h3>
          <div className="grid"><div className="field full"><label htmlFor="google-key">API Key</label><input id="google-key" type="password" value={form.googleTranslateApiKey} onChange={(event) => setForm({ ...form, googleTranslateApiKey: event.target.value })} autoComplete="off" /></div></div>
          <div className="actions"><button className="secondary" type="button" onClick={() => void testProvider("google")}>{t("测试 Google")}</button></div>
          {testedProvider === "google" && providerMessage && <p className="hint" role="status">{t(providerMessage)}</p>}
          </>}
        </section>
        <VoiceSettings active={activeCategory === "services"} />
        </div>
        <div className="compact-settings" hidden={activeCategory !== "dictionary"}>
          <section className="card"><h2>{t("在线词典（可多选）")}</h2>
            <p className="hint">{t("查词时分别显示所选词典结果，单个词典失败不会影响其他词典或离线词典。")}</p>
            <div className="setting-rows">{ONLINE_DICTIONARIES.map(([id,name])=><div className="online-dictionary-row" key={id}>
              <label>
              <input type="checkbox" checked={form.onlineDictionaries.includes(id)} onChange={event=>{
                const checked=event.target.checked;
                void (async()=>{
                  if(checked && !await chrome.permissions.request({origins:dictionaryPermissionOrigins(id)})){setProviderMessage("未获得词典域名访问权限");return;}
                  setForm(current=>({...current,onlineDictionaries:checked?[...current.onlineDictionaries.filter(value=>value!==id),id]:current.onlineDictionaries.filter(value=>value!==id)}));
                })().catch(()=>setProviderMessage("未获得词典域名访问权限"));
              }} aria-describedby={`dictionary-languages-${id}`} />{t(name)}
              </label>
              <p className="hint" id={`dictionary-languages-${id}`}>{t(dictionaryLanguages[id])}</p>
              {id === "free-dictionary" && form.onlineDictionaries.includes(id) && (
                <button className="secondary" type="button" onClick={() => {
                  void chrome.permissions.request({ origins: [`${WIKTIONARY_ORIGIN}/*`] })
                    .then(granted => setProviderMessage(granted ? "已允许访问 API 域名" : "未获得词典域名访问权限"))
                    .catch(() => setProviderMessage("未获得词典域名访问权限"));
                }}>{t("允许访问 API 域名")} · Wiktionary</button>
              )}
            </div>)}</div>
            {providerMessage && <p className="hint" role="status">{t(providerMessage)}</p>}
          </section>
          <section className="card">
            <div className="dictionary-card-heading">
              <h2>{t("离线词典")}</h2>
              <a className="dictionary-help" href={offlineGuideUrl} target="_blank" rel="noopener noreferrer"
                aria-label={t("如何使用离线词典")} data-tooltip={t("如何使用离线词典")}>?</a>
            </div>
            <input ref={dictionaryDirectoryInput} hidden multiple type="file" {...({ webkitdirectory: "" } as { webkitdirectory: string })} onChange={(event) => void chooseDictionaryDirectory(event)} />
            {form.offlineDictionary.configured ? (
              <div>
                <p><strong>{form.offlineDictionaryDirectory.name || t("已导入的词典目录")}</strong></p>
                <p className="hint">MDX：{form.offlineDictionary.name}（{formatFileSize(form.offlineDictionary.size)}）</p>
                <p className="hint">CSS：{form.offlineDictionaryCss.configured ? `${form.offlineDictionaryCss.name}（${formatFileSize(form.offlineDictionaryCss.size)}）` : t("未找到")}</p>
                <p className="hint">MDD：{form.offlineDictionaryResources.configured
                  ? form.offlineDictionaryResources.files.map((file) => `${file.name}（${formatFileSize(file.size)}）`).join("、")
                  : t("未找到")}</p>
                <p className="hint">{t("目录内的匹配文件已复制到浏览器扩展存储，不会上传到服务。")}</p>
              </div>
            ) : <p className="hint">{t("选择包含 MDX、CSS 和 MDD 的词典目录，扩展会自动识别并导入。未设置时，查词页会隐藏离线词典。")}</p>}
            <div className="actions">
              <button type="button" disabled={dictionaryBusy} onClick={() => void pickDictionaryDirectory()}>{form.offlineDictionary.configured ? t("重新选择词典目录") : t("选择词典目录")}</button>
              {form.offlineDictionary.configured && <button type="button" disabled={dictionaryBusy} onClick={() => void removeDictionary()}>{t("移除离线词典")}</button>}
            </div>
            {dictionaryMessage && <p className="hint">{t(dictionaryMessage)}</p>}
          </section>
          <section className="card">
            <div className="dictionary-card-heading">
              <h2>{t("用户自定义词典")}</h2>
              <button type="button" className="dictionary-row-button" aria-label={t("添加自定义词典")} title={t("添加自定义词典")}
                onClick={() => setForm((current) => ({ ...current, customDictionaries: [
                  ...current.customDictionaries, { id: crypto.randomUUID(), name: "", url: "" }
                ] }))}>+</button>
            </div>
            <p className="hint" id="custom-dictionary-hint">{t("查词时会用当前词替换网址中的大写 WORD，并显示你填写的词典名称。")}</p>
            {form.customDictionaries.map(({ id, name, url }) => {
              const invalidName = Boolean(url.trim() && !name.trim());
              const invalidUrl = Boolean(url.trim() && !parseCustomDictionaryUrl(url));
              const nameId = `custom-dictionary-name-${id}`;
              const urlId = `custom-dictionary-url-${id}`;
              const nameErrorId = `${nameId}-error`;
              const urlErrorId = `${urlId}-error`;
              return <div className="custom-dictionary-row" key={id}>
                <div className="custom-dictionary-field">
                  <label htmlFor={nameId}>{t("词典名称")}</label>
                  <input id={nameId} value={name} aria-invalid={invalidName} aria-describedby={invalidName ? nameErrorId : undefined}
                    onChange={(event) => editCustomDictionary(id, { name: event.target.value })} />
                  {invalidName && <span className="hint field-error" id={nameErrorId}>{t("请输入词典名称。")}</span>}
                </div>
                <div className="custom-dictionary-field">
                  <label htmlFor={urlId}>{t("词典网址")}</label>
                  <input id={urlId} type="url" value={url} spellCheck={false} placeholder="https://www.example.com/dictionary?q=WORD"
                    aria-invalid={invalidUrl} aria-describedby={invalidUrl ? `custom-dictionary-hint ${urlErrorId}` : "custom-dictionary-hint"}
                    onChange={(event) => editCustomDictionary(id, { url: event.target.value })} />
                  {invalidUrl && <span className="hint field-error" id={urlErrorId}>{t("请输入包含大写 WORD 的 HTTP 或 HTTPS 网址。")}</span>}
                </div>
                <button type="button" className="dictionary-row-button" aria-label={t("移除自定义词典")} title={t("移除自定义词典")}
                  onClick={() => setForm((current) => ({ ...current, customDictionaries: current.customDictionaries.filter((entry) => entry.id !== id) }))}>−</button>
              </div>;
            })}
          </section>
        </div>
        <div className="compact-settings general-settings" hidden={activeCategory !== "general"}>
          <div>
            <section className="card" aria-labelledby="language">
              <h2 id="language">{t("语言设置")}</h2>
              {languageSetup && <p className="hint" id="language-setup-hint">{t("首次使用，请设置界面语言、学习的语言和母语。")}</p>}
              <div className="field">
                <label htmlFor="ui-language">{t("界面语言")}</label>
                <select id="ui-language" value={form.uiLanguage} onChange={(event) => setForm({ ...form, uiLanguage: event.target.value as ExtensionSettings["uiLanguage"] })}>
                  {UI_LANGUAGES.map(([code, name]) => <option lang={code} dir="auto" key={code} value={code}>{name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="learning-language">{t("学习的语言")}</label>
                <select id="learning-language" autoFocus={languageSetup} aria-describedby={languageSetup ? "language-setup-hint" : undefined}
                  value={form.learningLanguage} onChange={(event) => {
                    const next = event.target.value;
                    setForm({
                      ...form,
                      learningLanguage: next,
                      ...(next === form.targetLanguage ? { targetLanguage: form.learningLanguage } : {}),
                    });
                  }}>
                  {LANGUAGES.map(([code]) => <option key={code} value={code}>{languageName(code, uiLanguage)}</option>)}
                </select>
              </div>
              <div className="field"><label htmlFor="target-language">{t("目标语言（母语）")}</label>
                <select id="target-language" value={form.targetLanguage} onChange={(event) => {
                  const next = event.target.value;
                  setForm({
                    ...form,
                    targetLanguage: next,
                    ...(next === form.learningLanguage ? { learningLanguage: form.targetLanguage } : {}),
                  });
                }}>
                  {LANGUAGES.map(([code]) => <option key={code} value={code}>{languageName(code, uiLanguage)}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="proficiency-level">{t("学习语言当前水平")}</label>
                <select
                  id="proficiency-level"
                  value={form.proficiencyLevel}
                  onChange={(event) => setForm({ ...form, proficiencyLevel: event.target.value as ExtensionSettings["proficiencyLevel"] })}
                >
                  <option value="A">{t("初级（A 档 · A1–A2）")}</option>
                  <option value="B">{t("中级（B 档 · B1–B2）")}</option>
                  <option value="C">{t("高级（C 档 · C1–C2）")}</option>
                </select>
                <p className="hint">{t("AI 语句分析与语音陪聊将根据你的水平调整词汇难度、讲解深度与提问方式。")}</p>
              </div>
            </section>
            <section className="card">
              <h2 id="interaction">{t("字幕交互")}</h2>
              <div className="setting-rows">
                <label><input type="checkbox" checked={form.showChinese} onChange={(event) => setForm({ ...form, showChinese: event.target.checked })} />{t("默认显示翻译")}</label>
                <label><input type="checkbox" checked={form.hoverPause} onChange={(event) => setForm({ ...form, hoverPause: event.target.checked })} />{t("悬停字幕时暂停")}</label>
                <label><input type="checkbox" checked={form.resumeAfterHover} onChange={(event) => setForm({ ...form, resumeAfterHover: event.target.checked })} />{t("离开后恢复播放")}</label>
                <div className="field">
                  <label htmlFor="auto-return-subtitles">{t("自动返回字幕（秒）")}</label>
                  <input id="auto-return-subtitles" type="number" min="0" max={MAX_AUTO_RETURN_SECONDS} step="1" required
                    aria-describedby="auto-return-subtitles-hint"
                    value={Number.isNaN(form.autoReturnToSubtitlesSeconds) ? "" : form.autoReturnToSubtitlesSeconds}
                    onChange={(event) => setForm({ ...form, autoReturnToSubtitlesSeconds: event.target.valueAsNumber })} />
                  <span className="hint" id="auto-return-subtitles-hint">{t("播放时自动返回字幕面板（默认10秒，填0关闭）。")}</span>
                </div>
              </div>
            </section>
            <section className="card">
              <h2 id="appearance">{t("字幕样式")}</h2>
              <div className="setting-rows">
                <div className="field">
                  <label htmlFor="english-size">{t("原文字号：")}{form.subtitleAppearance.englishFontSize}px</label>
                  <input id="english-size" type="range" min="14" max="48" value={form.subtitleAppearance.englishFontSize} onChange={(event) => setForm({ ...form, subtitleAppearance: { ...form.subtitleAppearance, englishFontSize: Number(event.target.value) } })} />
                </div>
                <div className="field">
                  <label htmlFor="chinese-size">{t("译文字号：")}{form.subtitleAppearance.chineseFontSize}px</label>
                  <input id="chinese-size" type="range" min="12" max="42" value={form.subtitleAppearance.chineseFontSize} onChange={(event) => setForm({ ...form, subtitleAppearance: { ...form.subtitleAppearance, chineseFontSize: Number(event.target.value) } })} />
                </div>
                <div className="field">
                  <label htmlFor="english-color">{t("原文颜色")}</label>
                  <input id="english-color" type="color" value={form.subtitleAppearance.englishColor} onChange={(event) => setForm({ ...form, subtitleAppearance: { ...form.subtitleAppearance, englishColor: event.target.value } })} />
                </div>
                <div className="field">
                  <label htmlFor="chinese-color">{t("译文颜色")}</label>
                  <input id="chinese-color" type="color" value={form.subtitleAppearance.chineseColor} onChange={(event) => setForm({ ...form, subtitleAppearance: { ...form.subtitleAppearance, chineseColor: event.target.value } })} />
                </div>
              </div>
              <div className="actions"><button type="button" onClick={() => setForm({ ...form, subtitlePosition: DEFAULT_SETTINGS.subtitlePosition })}>{t("恢复默认字幕位置")}</button></div>
              <p className="hint">{t("字幕默认位于播放器中下方。播放时也可以从字幕框的空白处拖动，位置会自动保存。")}</p>
            </section>
          </div>
          <div>
            <section className="card">
              <h2>{t("快捷键")}</h2>
              <div className="setting-rows">
                {shortcutNames.map((name) => (
                  <div className="field" key={name}>
                    <label htmlFor={`shortcut-${name}`}>{t(shortcutLabels[name])}</label>
                    <input id={`shortcut-${name}`} value={form.shortcuts[name]} readOnly onKeyDown={(event) => recordShortcut(name, event)}
                      aria-invalid={shortcutConflict?.field === name}
                      aria-describedby={shortcutConflict?.field === name ? "shortcut-conflict shortcut-hint" : "shortcut-hint"} />
                    {shortcutConflict?.field === name && <span className="hint field-error" id="shortcut-conflict" role="status">
                      {t("快捷键 {0} 已用于「{1}」。", shortcutConflict.key, t(shortcutLabels[shortcutConflict.existing]))}
                    </span>}
                  </div>
                ))}
              </div>
              <p className="hint" id="shortcut-hint">{t("点击输入框后按下快捷键。按 Backspace 或 Delete 清除。")}</p>
              <p className="hint">{t("这里只检测 Tubitle 内部的快捷键冲突。")}</p>
              <div className="modifier-field">
                <div className="modifier-header">
                  <label>{t("网页AI查词与句子分析触发键")}</label>
                  <span className="modifier-active-badge">
                    {formatWebReaderModifiers(form.webReaderModifiers ?? DEFAULT_WEB_READER_MODIFIERS)}
                  </span>
                </div>
                <div className="modifier-grid" role="group" aria-label={t("网页AI查词与句子分析触发键")}>
                  {WEB_READER_MODIFIER_ORDER.map((key) => {
                    const active = (form.webReaderModifiers ?? DEFAULT_WEB_READER_MODIFIERS).includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        className="modifier-key"
                        aria-pressed={active}
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            webReaderModifiers: toggleWebReaderModifier(
                              current.webReaderModifiers ?? DEFAULT_WEB_READER_MODIFIERS,
                              key
                            ),
                          }))
                        }
                      >
                        {webReaderModifierLabel(key)}
                      </button>
                    );
                  })}
                </div>
                <span className="hint">
                  {t("当前生效：按住 {0} 双击单词查词，或按住并划选句子进行AI分析（支持多键组合，至少保留一个键）。", formatWebReaderModifiers(form.webReaderModifiers ?? DEFAULT_WEB_READER_MODIFIERS))}
                </span>
              </div>
              <div className="actions">
                <button type="button" onClick={() => void chrome.tabs.create({ url: "chrome://extensions/shortcuts" })}>
                  {t("查看 Chrome 扩展快捷键")}
                </button>
                <button type="button" onClick={() => {
                  setShortcutConflict(undefined);
                  setForm((current) => ({
                    ...current,
                    shortcuts: { ...DEFAULT_SETTINGS.shortcuts },
                    webReaderModifiers: [...DEFAULT_WEB_READER_MODIFIERS],
                  }));
                }}>
                  {t("恢复默认快捷键")}
                </button>
              </div>
            </section>
          </div>
          <section className="card">
            <h2>{t("学习面板历史")}</h2>
            <div className="field">
              <label htmlFor="history-limit">{t("最多保存天数")}</label>
              <input id="history-limit" type="number" min="1" max="365" value={Number.isNaN(form.historyRetentionDays) ? "" : form.historyRetentionDays} onChange={(event) => setForm({ ...form, historyRetentionDays: event.target.valueAsNumber })} />
              <span className="hint">{t("按本地日期保留最近 1–365 天（含今天）的查词、翻译和分析记录，默认 30 天。过期记录自动清理；不影响已上传的网页记录。")}</span>
            </div>
          </section>
        </div>
        </form>
      </main>
    </div>
  );
}

if (typeof document !== "undefined") {
  initializeI18n(true);
  createRoot(document.getElementById("root")!).render(
    <App initialCategory={location.hash === "#services" ? "services" : location.hash === "#dictionary" ? "dictionary" : "general"}
      languageSetup={location.hash === "#language"} extensionVersion={chrome.runtime.getManifest().version} />
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
