import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getUiLanguage, initializeI18n, subscribeUiLanguage, t } from "./shared/i18n";
import { LANGUAGES, languageName } from "./shared/languages";
import { getSettings, updateSettings } from "./shared/settings";
import type { ProficiencyLevel } from "./shared/types";
import { SignInButton } from "./sign-in-button";

export interface StarterVideo {
  id: string;
  categoryKey: string;
  title: string;
  channel: string;
  duration: string;
  descKey: string;
}

export const STARTER_VIDEOS: readonly StarterVideo[] = [
  {
    id: "vFj8StShIdg",
    categoryKey: "日常口语",
    title: "Learn English While Shopping! 🛒 Real Life Conversations",
    channel: "Speak English With Vanessa",
    duration: "31:10",
    descKey: "跟着真实购物场景，听懂并练习逛店时常用的英文表达。",
  },
  {
    id: "arj7oStGLkU",
    categoryKey: "TED 演讲",
    title: "Inside the mind of a master procrastinator",
    channel: "Tim Urban · TED",
    duration: "14:04",
    descKey: "语速适中、故事感强，非常适合练习地道口语表达与复述。",
  },
  {
    id: "MBRqu0YOH14",
    categoryKey: "科技与科普",
    title: "Optimistic Nihilism",
    channel: "Kurzgesagt",
    duration: "06:26",
    descKey: "标准英式旁白与精准官方字幕，6 分钟轻松完成一次听说闭环。",
  },
];

export function resolveDistinctLanguages(learning: string, target: string): {
  learningLanguage: string;
  targetLanguage: string;
} {
  if (learning && target && learning !== target) {
    return { learningLanguage: learning, targetLanguage: target };
  }
  const safeLearning = learning || "en";
  const safeTarget = safeLearning === "zh" ? "en" : "zh";
  return { learningLanguage: safeLearning, targetLanguage: safeTarget };
}

const LEVEL_LABELS: Record<ProficiencyLevel, string> = {
  A: "初级（A 档 · A1–A2）",
  B: "中级（B 档 · B1–B2）",
  C: "高级（C 档 · C1–C2）",
};

const LEVEL_SHORT: Record<ProficiencyLevel, string> = {
  A: "初级 A",
  B: "中级 B",
  C: "高级 C",
};

export function WelcomeApp() {
  const [uiLanguage, setUiLanguage] = useState(getUiLanguage);
  const [learningLanguage, setLearningLanguage] = useState("en");
  const [targetLanguage, setTargetLanguage] = useState("zh");
  const [proficiencyLevel, setProficiencyLevel] = useState<ProficiencyLevel>("B");
  const [showLangModal, setShowLangModal] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => subscribeUiLanguage(() => setUiLanguage(getUiLanguage())), []);

  useEffect(() => {
    void getSettings().then((settings) => {
      const pair = resolveDistinctLanguages(
        settings.learningLanguage || "en",
        settings.targetLanguage || "zh"
      );
      setLearningLanguage(pair.learningLanguage);
      setTargetLanguage(pair.targetLanguage);
      setProficiencyLevel(settings.proficiencyLevel || "B");
    }).catch(() => undefined);
  }, []);

  const sameLanguage = learningLanguage === targetLanguage;

  function handleLearningChange(next: string) {
    if (next === targetLanguage) {
      setTargetLanguage(learningLanguage);
    }
    setLearningLanguage(next);
  }

  function handleTargetChange(next: string) {
    if (next === learningLanguage) {
      setLearningLanguage(targetLanguage);
    }
    setTargetLanguage(next);
  }

  function handleSwapLanguages() {
    const prevLearning = learningLanguage;
    setLearningLanguage(targetLanguage);
    setTargetLanguage(prevLearning);
  }

  async function handleConfirmLanguages() {
    if (sameLanguage || saving) return;
    setSaving(true);
    try {
      await updateSettings({ learningLanguage, targetLanguage, proficiencyLevel });
      setShowLangModal(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <img src="icons/logo.svg" alt="Tubitle" />
          <div>
            <span className="brand-name">Tubitle</span>
            <span className="brand-badge">{t("免登录免费使用")}</span>
          </div>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="lang-summary-btn"
            onClick={() => setShowLangModal(true)}
          >
            <span>{t("学习语言")}</span>
            <strong>{languageName(learningLanguage, uiLanguage)}</strong>
            <span className="sep">·</span>
            <strong>{t(LEVEL_SHORT[proficiencyLevel])}</strong>
            <span className="sep">→</span>
            <span>{t("目标语言（母语）")}</span>
            <strong>{languageName(targetLanguage, uiLanguage)}</strong>
          </button>
          {saved && <span className="saved-toast" role="status">{t("已保存")}</span>}
          <a className="ghost-link" href="options.html">
            {t("打开完整设置")}
          </a>
        </div>
      </header>

      <section className="hero">
        <h1>{t("1 分钟开启你的 YouTube 开口学英语")}</h1>
        <p>{t("无需登录即可直接看双语字幕与点击查词；打开右侧 Tubitle 面板，还能随时和 AI 语音老师开口对练。")}</p>
      </section>

      <section className="steps" aria-label={t("快速开始步骤")}>
        <article className="step">
          <span className="step-num">1</span>
          <h2>{t("选一个视频直接开看")}</h2>
          <p>{t("免登录即可自动显示双语字幕，点击任意单词即时查词与跟读。")}</p>
        </article>
        <article className="step">
          <span className="step-num">2</span>
          <h2>{t("在视频旁和 AI 开口聊")}</h2>
          <p>{t("点击右侧 Tubitle 面板中的「开始语聊」，围绕刚听到的地道表达实战造句。")}</p>
        </article>
        <article className="step">
          <span className="step-num">3</span>
          <h2>{t("登录解锁每日免费语聊")}</h2>
          <p>{t("登录后每天免费体验标准 AI 语音陪练，并自动同步生词本与复习进度。")}</p>
        </article>
      </section>

      <section aria-labelledby="starter-videos-heading">
        <div className="section-head">
          <h2 id="starter-videos-heading">{t("精选优质英文字幕视频（点击直达）")}</h2>
          <span>{t("提供英文字幕 · 打开即自动启用 Tubitle")}</span>
        </div>
        <div className="videos">
          {STARTER_VIDEOS.map((video) => (
            <a
              key={video.id}
              className="video-card"
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="thumb">
                <img
                  src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                  alt={video.title}
                  loading="lazy"
                />
                <span className="thumb-duration">{video.duration}</span>
              </div>
              <div className="video-body">
                <span className="video-tag">{t(video.categoryKey)}</span>
                <h3 className="video-title">{video.title}</h3>
                <p className="video-desc">
                  {video.channel} · {t(video.descKey)}
                </p>
                <span className="video-cta">{t("用 Tubitle 观看 →")}</span>
              </div>
            </a>
          ))}
        </div>
      </section>

      <section className="signin-bar">
        <div>
          <strong>{t("准备好试试 AI 语音陪聊了吗？")}</strong>
          <p>{t("免费版免登录即可看双语字幕与查词；登录后解锁每日免费标准 AI 语音陪练。")}</p>
        </div>
        <SignInButton />
      </section>

      {showLangModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-lang-modal-title"
        >
          <div className="modal-card">
            <div className="modal-brand">
              <img src="icons/logo.svg" alt="Tubitle" />
              <span>Tubitle</span>
            </div>
            <h2 id="welcome-lang-modal-title">{t("先确认你的学习语言与母语")}</h2>
            <p className="modal-subtitle">
              {t("我们将按此为你显示双语字幕、词典释义与 AI 语音讲解语言，之后随时可在右上角修改。")}
            </p>
            <div className="modal-fields">
              <div className="modal-field">
                <label htmlFor="welcome-learning-language">{t("学习语言")}</label>
                <select
                  id="welcome-learning-language"
                  value={learningLanguage}
                  onChange={(e) => handleLearningChange(e.target.value)}
                >
                  {LANGUAGES.map(([code]) => (
                    <option key={code} value={code}>
                      {languageName(code, uiLanguage)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-field">
                <label htmlFor="welcome-target-language">{t("目标语言（母语）")}</label>
                <select
                  id="welcome-target-language"
                  value={targetLanguage}
                  onChange={(e) => handleTargetChange(e.target.value)}
                >
                  {LANGUAGES.map(([code]) => (
                    <option key={code} value={code}>
                      {languageName(code, uiLanguage)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-field">
                <label htmlFor="welcome-proficiency-level">{t("学习语言当前水平")}</label>
                <select
                  id="welcome-proficiency-level"
                  value={proficiencyLevel}
                  onChange={(e) => setProficiencyLevel(e.target.value as ProficiencyLevel)}
                >
                  {(["A", "B", "C"] as const).map((level) => (
                    <option key={level} value={level}>
                      {t(LEVEL_LABELS[level])}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {sameLanguage && (
              <p className="modal-error" role="alert">
                {t("学习语言和目标语言不能相同，请重新选择。")}
              </p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="modal-swap"
                onClick={handleSwapLanguages}
              >
                {t("互换语言")}
              </button>
              <button
                type="button"
                className="modal-confirm"
                disabled={sameLanguage || saving}
                onClick={() => { void handleConfirmLanguages(); }}
              >
                {saving ? t("正在保存…") : t("确认并开始")}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

const rootEl = typeof document !== "undefined" ? document.getElementById("root") : null;
if (rootEl) {
  initializeI18n(true);
  createRoot(rootEl).render(<WelcomeApp />);
}
