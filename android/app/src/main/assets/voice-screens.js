"use strict";

const VOICE_ACTORS = [
  ["Kore", "Kore · 清晰自然女声"],
  ["Aoede", "Aoede · 温和亲切女声"],
  ["Puck", "Puck · 阳光自然男声"],
  ["Charon", "Charon · 沉稳低沉男声"],
  ["Zephyr", "Zephyr · 轻快柔和女声"],
];

const VOICE_REPLY_LANGUAGES = [
  ["auto", "跟随我说的语言（自动）"],
  ["zh", "简体中文讲解 + 英语练习"],
  ["zh-TW", "繁體中文講解 + 英語練習"],
  ["ja", "日本語で解説 + 英語練習"],
  ["ko", "한국어 설명 + 영어 연습"],
  ["en", "全英文沉浸对话"],
];

const PROFICIENCY_CHOICES = [
  ["A", "初级 (A1–A2) · 放慢语速、多给提示"],
  ["B", "中级 (B1–B2) · 自然交流、地道改写"],
  ["C", "进阶 (C1–C2) · 高阶表达与精准纠错"],
];

const SUPPORTED_VOICE_LANGS = new Set([
  "zh", "zh-TW", "en", "ja", "ko", "fr", "de", "es", "pt", "ru", "it", "ar", "th", "vi",
]);

function normalizeProficiency(raw) {
  if (raw === "A" || raw === "B" || raw === "C") return raw;
  if (raw === "beginner") return "A";
  if (raw === "advanced") return "C";
  return "B";
}

function normalizeLearningLanguage(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "auto") return "en";
  if (SUPPORTED_VOICE_LANGS.has(s)) return s;
  if (/^zh[-_](tw|hk|mo|hant)/i.test(s)) return "zh-TW";
  const base = s.split(/[-_]/)[0].toLowerCase();
  return SUPPORTED_VOICE_LANGS.has(base) ? base : "en";
}

let activeVoiceSession = null;

function voicePrefs() {
  return {
    mode: preferences.voiceMode === "live" ? "live" : "standard",
    voice: VOICE_ACTORS.some(([id]) => id === preferences.voiceActor)
      ? preferences.voiceActor
      : "Kore",
    replyLanguage: preferences.voiceReplyLanguage || "auto",
    proficiency: normalizeProficiency(preferences.proficiencyLevel),
    pushToTalk: preferences.voicePushToTalk !== false, // default PTT on mobile to avoid speaker echo
  };
}

function saveVoicePref(key, value) {
  const prev = preferences[key];
  preferences[key] = value;
  if (!write("preferences", preferences)) {
    preferences[key] = prev;
  }
}

function stopActiveVoice() {
  if (activeVoiceSession) {
    const s = activeVoiceSession;
    activeVoiceSession = null;
    s.stop();
  }
}

function formatVoiceTimer(ms) {
  const sec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function openVoiceChat(lesson, focusCue = null) {
  if (!account) {
    showAuth({ fromApp: true });
    return;
  }
  stopActiveVoice();
  if (typeof window.pauseVideo === "function") window.pauseVideo();

  const body = openSheet("AI 语音陪练", "voice-chat");
  body.classList.add("study-content", "voice-sheet");

  let currentMode = voicePrefs().mode;
  let currentFocus = focusCue?.text?.trim() || "";
  let currentPtt = voicePrefs().pushToTalk;
  let membershipInfo = null;
  let phase = "idle"; // idle | connecting | ready | active | ended
  let isSpeaking = false;
  let transcriptEntries = [];

  // Mode Switcher (Standard 4 credits/min vs Live 20 credits/min)
  const modeBar = node("div", null, "voice-mode-grid");
  modeBar.setAttribute("role", "radiogroup");
  modeBar.setAttribute("aria-label", visibleLabel("语音通话模式"));

  const standardBtn = button("", () => selectMode("standard"), "voice-mode-card");
  standardBtn.setAttribute("role", "radio");
  const liveBtn = button("", () => selectMode("live"), "voice-mode-card");
  liveBtn.setAttribute("role", "radio");

  function paintModeCards() {
    const stdHead = node("div", null, "voice-mode-head");
    stdHead.append(
      node("strong", "标准语聊"),
      node("span", "4 积分/分", "voice-rate-pill")
    );
    standardBtn.replaceChildren(
      stdHead,
      node("small", "日常高频练造句 · 支持母语混说")
    );
    standardBtn.setAttribute("aria-checked", String(currentMode === "standard"));
    standardBtn.classList.toggle("active", currentMode === "standard");
    standardBtn.disabled = phase === "connecting" || phase === "active";

    const liveHead = node("div", null, "voice-mode-head");
    liveHead.append(
      node("strong", "Live 纠音"),
      node("span", "20 积分/分 · Pro", "voice-rate-pill voice-rate-pro")
    );
    liveBtn.replaceChildren(
      liveHead,
      node("small", "原生音频实时纠正发音、重音与连读")
    );
    liveBtn.setAttribute("aria-checked", String(currentMode === "live"));
    liveBtn.classList.toggle("active", currentMode === "live");
    liveBtn.disabled = phase === "connecting" || phase === "active";
  }

  function selectMode(nextMode) {
    if (phase === "connecting" || phase === "active") return;
    currentMode = nextMode;
    saveVoicePref("voiceMode", nextMode);
    paintModeCards();
    paintNotice();
  }

  modeBar.append(standardBtn, liveBtn);

  // Focus context banner (compact horizontal layout)
  const contextCard = node("div", null, "voice-context-card");
  function paintContext() {
    contextCard.replaceChildren();
    const head = node("div", null, "voice-context-head");
    head.append(
      node(
        "span",
        currentFocus ? "聚焦当前字幕" : "结合本视频语境对话",
        "voice-context-label"
      )
    );
    if (currentFocus) {
      const clearBtn = button("切回整片", () => {
        currentFocus = "";
        paintContext();
        activeVoiceSession?.focusOn(null);
      }, "voice-context-action");
      head.append(clearBtn);
    }
    const quote = contentNode(
      "p",
      currentFocus || lesson?.title || "YouTube 视频",
      "voice-context-text"
    );
    quote.dir = "auto";
    contextCard.append(head, quote);
  }
  paintContext();

  // Membership / Pro notice strip
  const noticeStrip = node("div", null, "voice-notice");
  noticeStrip.hidden = true;
  function paintNotice(customMessage, customAction) {
    noticeStrip.replaceChildren();
    if (customMessage) {
      noticeStrip.hidden = false;
      noticeStrip.append(node("p", customMessage));
      if (customAction) noticeStrip.append(customAction);
      return;
    }
    if (
      currentMode === "live" &&
      membershipInfo &&
      membershipInfo.plan === "free"
    ) {
      noticeStrip.hidden = false;
      const msg = membershipInfo.trialOffer?.eligible
        ? "Live 实时发音纠错为 Pro 专享，可免绑卡领取 7 天 Pro 试用（含 300 积分）。"
        : "Live 实时发音纠错为 Pro 会员专享，升级 Pro 后即可使用。";
      noticeStrip.append(
        node("p", msg),
        studyAction("查看会员方案", () => {
          closeSheet();
          openStudy("membership");
        }, "primary")
      );
      return;
    }
    noticeStrip.hidden = true;
  }

  // Status + timer bar
  const statusBar = node("div", null, "voice-status-bar");
  const statusDot = node("span", null, "voice-status-dot");
  const statusText = node("span", "准备就绪，点击下方按钮开始通话", "voice-status-text");
  const timerBadge = node("span", "", "voice-timer");
  statusBar.append(statusDot, statusText, timerBadge);

  // Live transcript stream
  const transcriptBox = node("div", null, "voice-transcript");
  transcriptBox.setAttribute("aria-live", "polite");
  const emptyHint = node(
    "p",
    "开启通话后，AI 老师会结合当前视频内容主动开场，你可以随时打断或围绕字幕造句练习。",
    "voice-empty-hint"
  );
  transcriptBox.append(emptyHint);

  function appendOrUpdateTranscript(role, text, finished) {
    if (!text && !finished) return;
    emptyHint.hidden = true;
    const last = transcriptEntries[transcriptEntries.length - 1];
    if (last && last.role === role && !last.finished) {
      if (text) last.text += text;
      if (finished) last.finished = true;
      last.node.textContent = last.text;
    } else if (text) {
      const bubble = node(
        "div",
        null,
        `voice-bubble ${role === "user" ? "voice-bubble-user" : "voice-bubble-ai"}`
      );
      const who = node("span", role === "user" ? "我" : "AI 老师", "voice-bubble-role");
      const content = contentNode("p", text, "voice-bubble-body");
      content.dir = "auto";
      bubble.append(who, content);
      transcriptBox.append(bubble);
      transcriptEntries.push({ role, text, finished: Boolean(finished), node: content });
    }
    transcriptBox.scrollTop = transcriptBox.scrollHeight;
  }

  // Controls dock
  const dock = node("div", null, "voice-dock");
  const secondaryRow = node("div", null, "voice-secondary-controls");

  const pttToggleBtn = button("", () => {
    currentPtt = !currentPtt;
    saveVoicePref("voicePushToTalk", currentPtt);
    activeVoiceSession?.setPushToTalk(currentPtt);
    paintControls();
  }, "voice-pill-btn");

  const interruptBtn = button("打断 AI", () => {
    activeVoiceSession?.interrupt();
  }, "voice-pill-btn");

  const settingsBtn = button("语聊设置", () => {
    openVoiceSettingsSheet(() => {
      currentPtt = voicePrefs().pushToTalk;
      activeVoiceSession?.setPushToTalk(currentPtt);
      paintControls();
    });
  }, "voice-pill-btn");

  secondaryRow.append(pttToggleBtn, interruptBtn, settingsBtn);

  const primaryRow = node("div", null, "voice-primary-controls");
  const callBtn = button("", () => {
    if (phase === "connecting" || phase === "active" || phase === "ready") {
      stopActiveVoice();
    } else {
      void startCall();
    }
  }, "voice-main-btn");

  const holdSpeakBtn = button("按住说话", () => {}, "voice-ptt-btn");
  const startHold = (event) => {
    event.preventDefault();
    if (phase !== "active" || !currentPtt) return;
    holdSpeakBtn.classList.add("pressed");
    holdSpeakBtn.textContent = visibleLabel("松开发送…");
    activeVoiceSession?.setPttPressed(true);
  };
  const endHold = (event) => {
    event.preventDefault();
    if (!holdSpeakBtn.classList.contains("pressed")) return;
    holdSpeakBtn.classList.remove("pressed");
    holdSpeakBtn.textContent = visibleLabel("按住说话");
    activeVoiceSession?.setPttPressed(false);
  };
  holdSpeakBtn.addEventListener("pointerdown", startHold);
  holdSpeakBtn.addEventListener("pointerup", endHold);
  holdSpeakBtn.addEventListener("pointercancel", endHold);
  holdSpeakBtn.addEventListener("pointerleave", endHold);

  primaryRow.append(holdSpeakBtn, callBtn);
  dock.append(secondaryRow, primaryRow);

  function paintControls() {
    pttToggleBtn.textContent = visibleLabel(
      currentPtt ? "模式：按住说话" : "模式：自由对话"
    );
    pttToggleBtn.setAttribute("aria-pressed", String(currentPtt));

    const live = phase === "active";
    const busy = phase === "connecting" || phase === "ready" || phase === "active";
    interruptBtn.hidden = !live || !isSpeaking;
    holdSpeakBtn.hidden = !live || !currentPtt;

    callBtn.classList.toggle("voice-main-end", busy);
    callBtn.textContent = visibleLabel(
      phase === "connecting"
        ? "正在连接…"
        : busy
          ? "结束通话"
          : currentMode === "live"
            ? "开始 Live 纠音"
            : "开始标准语聊"
    );
    callBtn.disabled = phase === "connecting";
  }

  async function startCall() {
    if (!window.TubitleVoice?.MobileVoiceSession) {
      toast("语音模块加载中，请稍后再试");
      return;
    }
    paintNotice();
    transcriptEntries = [];
    transcriptBox.replaceChildren(emptyHint);
    emptyHint.hidden = false;

    const vp = voicePrefs();
    const cues = Array.isArray(lesson?.cues) ? lesson.cues : [];
    const subtitles = cues.slice(0, 120).map((c) => ({
      timeSeconds: Math.max(0, Math.round(Number(c.start) || 0)),
      text: String(c.text || "").slice(0, 160),
    }));

    const session = new window.TubitleVoice.MobileVoiceSession({
      accountId: account.userId,
      mode: currentMode,
      voice: vp.voice,
      language: vp.replyLanguage,
      learningLanguage: normalizeLearningLanguage(
        lesson?.sourceLanguage || preferences.source
      ),
      proficiencyLevel: vp.proficiency,
      pushToTalk: currentPtt,
      video: {
        videoId: lesson?.id || "dQw4w9WgXcQ",
        title: lesson?.title || "YouTube",
        subtitleLanguage: lesson?.sourceLanguage || preferences.source || "en",
        focusSentence: currentFocus || undefined,
        subtitles,
        partialTranscript: cues.length > 120,
      },
      onStatus(st) {
        phase = st.phase;
        isSpeaking = Boolean(st.speaking);
        statusDot.className =
          "voice-status-dot " +
          (st.phase === "active"
            ? st.speaking
              ? "speaking"
              : st.listening
                ? "listening"
                : "ready"
            : st.phase === "connecting"
              ? "connecting"
              : "");
        if (st.phase === "connecting") {
          statusText.textContent = visibleLabel("正在连接 AI 语音老师…");
        } else if (st.phase === "ready") {
          statusText.textContent = visibleLabel("已连接，正在开启对话…");
        } else if (st.phase === "active") {
          statusText.textContent = visibleLabel(
            st.speaking
              ? "AI 老师正在回复…"
              : st.listening
                ? "正在聆听你的发音…"
                : currentPtt
                  ? "按住下方按钮说话"
                  : "请直接开口说英语"
          );
          timerBadge.textContent = st.remainingMs
            ? formatVoiceTimer(st.remainingMs)
            : "";
        } else if (st.phase === "ended") {
          if (activeVoiceSession === session) activeVoiceSession = null;
          timerBadge.textContent = "";
          const isError =
            st.reason &&
            st.reason !== "USER_REQUESTED_END" &&
            st.reason !== "TIME_LIMIT";
          if (isError) {
            statusText.textContent = visibleLabel("未连接 · 点击下方按钮可重试");
            const needsUpgrade = [
              "PRO_REQUIRED",
              "INSUFFICIENT_CREDITS",
              "VOICE_DAILY_LIMIT",
              "VOICE_TRIAL_OFFER",
            ].includes(st.reason);
            paintNotice(
              st.message,
              needsUpgrade
                ? studyAction("查看会员方案", () => {
                    closeSheet();
                    openStudy("membership");
                  }, "primary")
                : null
            );
          } else {
            statusText.textContent = visibleLabel(st.message || "通话已结束");
            paintNotice();
          }
        }
        paintModeCards();
        paintControls();
      },
      onTranscript({ role, text, finished }) {
        appendOrUpdateTranscript(role, text, finished);
      },
    });
    activeVoiceSession = session;
    await session.start();
  }

  paintModeCards();
  paintControls();
  body.append(modeBar, contextCard, noticeStrip, statusBar, transcriptBox, dock);

  // Clean up active voice session if the user dismisses the sheet.
  const onSheetClose = () => {
    stopActiveVoice();
  };
  sheet.addEventListener("close", onSheetClose, { once: true });

  // Fetch membership info to show accurate Pro / Trial banner.
  void studyJson(membershipPath, "GET")
    .then((data) => {
      membershipInfo = data;
      paintNotice();
    })
    .catch(() => {});
}

function openVoiceSettingsSheet(onChanged) {
  const vp = voicePrefs();
  const body = openSheet("AI 语聊设置", "voice-settings");
  body.classList.add("study-content");

  const actorLabel =
    VOICE_ACTORS.find(([id]) => id === vp.voice)?.[1] || vp.voice;
  const replyLabel =
    VOICE_REPLY_LANGUAGES.find(([id]) => id === vp.replyLanguage)?.[1] ||
    vp.replyLanguage;
  const levelLabel =
    PROFICIENCY_CHOICES.find(([id]) => id === vp.proficiency)?.[1] ||
    vp.proficiency;

  const choose = (title, list, current, key) => {
    selectStudyOption(title, [["", list]], current, (value) => {
      saveVoicePref(key, value);
      onChanged?.();
      openVoiceSettingsSheet(onChanged);
    });
  };

  body.append(
    studyCard(
      studyRow("AI 老师音色", () => choose("AI 老师音色", VOICE_ACTORS, vp.voice, "voiceActor"), {
        value: actorLabel,
      }),
      studyRow(
        "讲解与回复语言",
        () =>
          choose(
            "讲解与回复语言",
            VOICE_REPLY_LANGUAGES,
            vp.replyLanguage,
            "voiceReplyLanguage"
          ),
        { value: replyLabel }
      ),
      studyRow(
        "学习语言水平",
        () =>
          choose(
            "学习语言水平",
            PROFICIENCY_CHOICES,
            vp.proficiency,
            "proficiencyLevel"
          ),
        { value: levelLabel }
      ),
      studyToggle(
        "按住说话（防外放回声）",
        "手机外放时建议开启，按住按钮讲话、松手发送",
        vp.pushToTalk,
        (checked) => {
          saveVoicePref("voicePushToTalk", checked);
          onChanged?.();
        }
      )
    )
  );
}
