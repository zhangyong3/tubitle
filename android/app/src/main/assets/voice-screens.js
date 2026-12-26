"use strict";

const VOICE_MODES_LIST = [
  ["standard", "标准模式 · 4 积分/分"],
  ["live", "Live 纠音 · 20 积分/分 · Pro"],
];

const VOICE_ACTORS = [
  ["Kore", "Kore · 清晰自然女声"],
  ["Aoede", "Aoede · 温和亲切女声"],
  ["Puck", "Puck · 阳光自然男声"],
  ["Charon", "Charon · 沉稳低沉男声"],
  ["Zephyr", "Zephyr · 轻快柔和女声"],
];

const VOICE_STYLES = [
  ["patient", "耐心（默认）· 清晰稳重、循序渐进"],
  ["gentle", "温柔鼓励 · 语气温和、降低开口压力"],
  ["humorous", "幽默风趣 · 轻松俏皮、生活化比喻"],
  ["sarcastic", "毒舌吐槽 · 嘴硬心软、专治中式表达"],
];

const VOICE_STYLE_SHORT = {
  patient: "耐心（默认）",
  gentle: "温柔鼓励",
  humorous: "幽默风趣",
  sarcastic: "毒舌吐槽",
};

const VOICE_REPLY_LANGUAGES = [
  ["auto", "跟随我说的语言（自动）"],
  ["zh", "简体中文讲解 + 英语练习"],
  ["zh-TW", "繁體中文講解 + 英語練習"],
  ["ja", "日本語で解説 + 英語練習"],
  ["ko", "한국어 설명 + 영어 연습"],
  ["en", "全英文沉浸对话"],
];

const PROFICIENCY_CHOICES = [
  ["A", "初级（A 档 · A1–A2）· 放慢语速、多给提示"],
  ["B", "中级（B 档 · B1–B2）· 自然交流、地道改写"],
  ["C", "高级（C 档 · C1–C2）· 高阶表达与精准纠错"],
];

const VOICE_HISTORY_KEY = "tubitle-voice-history-v1";
const MAX_VOICE_HISTORY = 50;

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
    style: VOICE_STYLES.some(([id]) => id === preferences.voiceStyle)
      ? preferences.voiceStyle
      : "patient",
    replyLanguage: preferences.voiceReplyLanguage || "auto",
    proficiency: normalizeProficiency(preferences.proficiencyLevel),
    pushToTalk: preferences.voicePushToTalk !== false, // default PTT on mobile to avoid speaker echo
    saveHistory: preferences.voiceSaveHistory !== false,
    confirmLive: preferences.voiceConfirmLive !== false,
  };
}

function readVoiceHistory() {
  const list = read(VOICE_HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

function appendVoiceHistory(record) {
  if (!record?.lines?.length) return;
  const list = readVoiceHistory();
  const next = [record, ...list.filter((item) => item?.id !== record.id)].slice(0, MAX_VOICE_HISTORY);
  write(VOICE_HISTORY_KEY, next);
}

function clearVoiceHistory() {
  write(VOICE_HISTORY_KEY, []);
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

function formatElapsedSeconds(sec) {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function buildVoiceSubtitles(cues, focusCue) {
  if (!Array.isArray(cues) || !cues.length) {
    return { subtitles: [], partialTranscript: false };
  }
  const focusIdx = focusCue ? cues.indexOf(focusCue) : -1;
  const anchor = focusIdx >= 0 ? focusIdx : Math.max(0, activeCue);
  const indexes = new Set();
  for (let i = Math.max(0, anchor - 18); i < Math.min(cues.length, anchor + 19); i++) {
    indexes.add(i);
  }
  const stride = cues.length <= 120 ? 1 : Math.ceil(cues.length / 84);
  for (let i = 0; i < cues.length; i += stride) {
    indexes.add(i);
  }
  const sorted = [...indexes].sort((a, b) => a - b).slice(0, 120);
  const subtitles = sorted.flatMap((idx) => {
    const cue = cues[idx];
    const text = String(cue?.text || "").trim();
    if (!text) return [];
    const cleaned = text.replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】|[♪♫]/gu, "").trim();
    const startMs = Math.max(0, Math.round((Number(cue.start) || 0) * 1000) - 150);
    const endMs = Math.round((Number(cue.end) || 0) * 1000) + 150;
    const dur = endMs - startMs;
    const canClip = Boolean(cleaned) && Number.isFinite(dur) && dur >= 500 && dur <= 18000;
    return [
      {
        timeSeconds: Math.max(0, Math.round(Number(cue.start) || 0)),
        text: text.slice(0, 160),
        ...(canClip ? { clipId: idx, clipDurationMs: dur } : {}),
      },
    ];
  });
  return {
    subtitles,
    partialTranscript:
      sorted.length < cues.length ||
      cues.some((c) => String(c?.text || "").length > 160),
  };
}

function openVoiceChat(lesson, focusCue = null, options = {}) {
  if (!account) {
    showAuth({ fromApp: true });
    return;
  }
  stopActiveVoice();
  if (typeof window.pauseVideo === "function") window.pauseVideo();

  const currentMode =
    options.mode === "live" || options.mode === "standard"
      ? options.mode
      : voicePrefs().mode;
  saveVoicePref("voiceMode", currentMode);

  const currentFocus = focusCue?.text?.trim() || "";
  const scope =
    options.scope ||
    (options.guided ? "highlights" : currentFocus ? "sentence" : "topic");
  const useGuided = Boolean(options.guided || scope === "highlights") && !currentFocus;
  const autoStart = options.autoStart !== false;

  const body = openSheet("AI 语音聊天", "voice-chat");
  body.classList.add("voice-call-body");

  let currentPtt = voicePrefs().pushToTalk;
  let phase = "idle"; // idle | connecting | ready | active | ended
  let isSpeaking = false;
  let isListening = false;
  let inputState = "listening";
  let isReplayingClip = false;
  let elapsedSeconds = 0;
  let elapsedTimer = null;
  let stopClipPlayback = null;
  let transcriptEntries = [];
  let sessionSaved = false;
  const callStartedAt = Date.now();
  const callRecordId = crypto.randomUUID ? crypto.randomUUID() : String(callStartedAt);

  function persistTranscriptIfEnabled() {
    if (sessionSaved || !voicePrefs().saveHistory) return;
    const lines = transcriptEntries
      .map((entry) => ({
        role: entry.role,
        text: String(entry.text || "").trim(),
      }))
      .filter((entry) => entry.text);
    if (!lines.length) return;
    sessionSaved = true;
    appendVoiceHistory({
      id: callRecordId,
      startedAt: callStartedAt,
      durationSeconds: elapsedSeconds,
      videoId: lesson?.id || "",
      videoTitle: lesson?.title || "YouTube",
      mode: currentMode,
      style: voicePrefs().style,
      scope,
      focusSentence: currentFocus || "",
      lines,
    });
  }

  const scopeLabels = {
    sentence: "聊这一句",
    topic: "聊整个主题",
    highlights: "带我聊重点",
  };
  const modeLabel = currentMode === "live" ? "Live 纠音" : "标准语聊";

  // --- Minimal Top Bar inside dialog header ---
  const sheetHeader = sheet.querySelector("header");
  const topPill = node("div", null, "voice-top-pill");
  const liveDot = node("span", null, "voice-live-dot");
  const topLabel = node(
    "span",
    `${visibleLabel(modeLabel)} · ${visibleLabel(scopeLabels[scope] || "语聊")}`,
    "voice-top-label"
  );
  topPill.append(liveDot, topLabel);

  const topActions = node("div", null, "voice-top-actions");

  const pttToggleBtn = button("", () => {
    currentPtt = !currentPtt;
    saveVoicePref("voicePushToTalk", currentPtt);
    activeVoiceSession?.setPushToTalk(currentPtt);
    paintPttAndControls();
  }, "voice-ptt-chip");
  const pttToggleText = node("span", "");
  pttToggleBtn.append(icon("mic"), pttToggleText);

  const gearBtn = iconButton("settings", visibleLabel("语聊偏好"), (event) => {
    event.stopPropagation();
    const willOpen = settingsPopover.hidden;
    settingsPopover.hidden = !willOpen;
    gearBtn.classList.toggle("active", willOpen);
    if (willOpen) paintSettingsPopover();
  });
  gearBtn.classList.add("voice-gear-btn");
  topActions.append(pttToggleBtn, gearBtn);

  if (sheetHeader) {
    sheetHeader.classList.add("voice-call-header");
    sheetHeader.replaceChildren(topPill, topActions);
  }

  // --- Lightweight In-Call Settings Popover (no sheet teardown!) ---
  const settingsPopover = node("div", null, "voice-settings-popover");
  settingsPopover.hidden = true;

  function paintSettingsPopover() {
    const vp = voicePrefs();
    settingsPopover.replaceChildren();

    const makeSelectRow = (label, list, currentValue, prefKey) => {
      const wrap = node("label", null, "voice-pop-row");
      wrap.append(node("span", label, "voice-pop-label"));
      const sel = node("select", null, "voice-pop-select");
      for (const [id, text] of list) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = visibleLabel(text);
        if (id === currentValue) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener("change", () => {
        saveVoicePref(prefKey, sel.value);
        toast("已保存，将在下次通话生效");
      });
      wrap.append(sel);
      return wrap;
    };

    settingsPopover.append(
      makeSelectRow("AI 音色", VOICE_ACTORS, vp.voice, "voiceActor"),
      makeSelectRow("AI 语气风格", VOICE_STYLES, vp.style, "voiceStyle"),
      makeSelectRow("回复语言", VOICE_REPLY_LANGUAGES, vp.replyLanguage, "voiceReplyLanguage")
    );
  }

  // --- Notice Strip (only visible on errors / Pro gating) ---
  const noticeStrip = node("div", null, "voice-notice voice-call-notice");
  noticeStrip.hidden = true;
  function paintNotice(customMessage, customAction) {
    noticeStrip.replaceChildren();
    if (!customMessage) {
      noticeStrip.hidden = true;
      return;
    }
    noticeStrip.hidden = false;
    noticeStrip.append(node("p", customMessage));
    if (customAction) noticeStrip.append(customAction);
  }

  // --- Pure Conversation Transcript Stream (~80% screen) ---
  const stream = node("div", null, "voice-chat-stream");
  stream.setAttribute("role", "log");
  stream.setAttribute("aria-live", "polite");

  const topicChip = node("div", null, "voice-topic-chip");
  const topicStrong = node(
    "strong",
    scope === "sentence"
      ? "当前字幕"
      : scope === "highlights"
        ? "AI 精选重点"
        : "整片主题"
  );
  const topicText = contentNode(
    "span",
    scope === "sentence" && currentFocus
      ? `：“${currentFocus}”`
      : scope === "highlights"
        ? " · AI 将自动带你听并练习关键表达"
        : `：${lesson?.title || "YouTube 视频"}`
  );
  topicText.dir = "auto";
  topicChip.append(topicStrong, topicText);

  const emptyHint = node(
    "p",
    "正在连接 AI 老师，连接成功后会自动开场…",
    "voice-empty-hint"
  );
  stream.append(topicChip, emptyHint);

  function appendOrUpdateTranscript(role, text, finished) {
    if (!text && !finished) return;
    emptyHint.hidden = true;
    const last = transcriptEntries[transcriptEntries.length - 1];
    if (last && last.role === role && !last.finished) {
      if (text) last.text += text;
      if (finished) last.finished = true;
      last.node.textContent = last.text;
    } else if (text) {
      const rowEl = node(
        "div",
        null,
        `voice-msg-row ${role === "user" ? "user" : "ai"}`
      );
      const who = node("span", role === "user" ? "我" : "AI 老师", "voice-msg-label");
      const bubble = contentNode("div", text, "voice-msg-bubble");
      bubble.dir = "auto";
      rowEl.append(who, bubble);
      stream.append(rowEl);
      transcriptEntries.push({
        role,
        text,
        finished: Boolean(finished),
        node: bubble,
      });
    }
    stream.scrollTop = stream.scrollHeight;
  }

  // --- Minimal Bottom Bar: Elapsed Duration + (Optional Hold-to-Speak) + Red Hang-up ---
  const bottomBar = node("div", null, "voice-bottom-bar");

  const metaRow = node("div", null, "voice-call-meta");
  const waveform = node("div", null, "voice-waveform idle");
  waveform.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 4; i++) waveform.append(node("span"));
  const timerEl = node("span", "00:00", "voice-call-timer");
  const statusEl = node("span", "正在连接…", "voice-call-status");
  metaRow.append(waveform, timerEl, statusEl);

  const actionRow = node("div", null, "voice-action-row");

  const holdSpeakBtn = button("", () => {}, "voice-hold-btn");
  const holdSpeakLabel = node("span", "按住说话");
  holdSpeakBtn.append(icon("mic"), holdSpeakLabel);
  holdSpeakBtn.setAttribute("aria-label", visibleLabel("按住说话"));

  const startHold = (event) => {
    event?.preventDefault?.();
    if (phase !== "active" || !currentPtt || isReplayingClip) return;
    if (holdSpeakBtn.classList.contains("holding")) return;
    holdSpeakBtn.classList.add("holding");
    holdSpeakLabel.textContent = visibleLabel("松开发送…");
    waveform.classList.remove("idle");
    waveform.classList.add("recording");
    statusEl.textContent = visibleLabel("正在收音，松开发送…");
    activeVoiceSession?.setPttPressed(true);
  };
  const endHold = (event) => {
    event?.preventDefault?.();
    if (!holdSpeakBtn.classList.contains("holding")) return;
    holdSpeakBtn.classList.remove("holding");
    holdSpeakLabel.textContent = visibleLabel("按住说话");
    waveform.classList.remove("recording");
    activeVoiceSession?.setPttPressed(false);
    paintPttAndControls();
  };
  holdSpeakBtn.addEventListener("pointerdown", startHold);
  holdSpeakBtn.addEventListener("pointerup", endHold);
  holdSpeakBtn.addEventListener("pointercancel", endHold);
  holdSpeakBtn.addEventListener("pointerleave", endHold);

  const retryBtn = button("重新连接", () => {
    void startCall();
  }, "voice-retry-btn");
  retryBtn.hidden = true;

  const hangupBtn = iconButton("phoneOff", visibleLabel("挂断通话"), () => {
    stopClipPlayback?.();
    stopActiveVoice();
    closeSheet();
  });
  hangupBtn.classList.add("voice-hangup-btn");

  actionRow.append(retryBtn, holdSpeakBtn, hangupBtn);
  bottomBar.append(metaRow, actionRow);

  // Spacebar PTT support for iPad / external keyboards
  const onKeyDown = (event) => {
    if (event.code !== "Space" || event.repeat || !sheet.open || sheet.dataset.kind !== "voice-chat") return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (phase === "active" && currentPtt) startHold(event);
  };
  const onKeyUp = (event) => {
    if (event.code !== "Space" || !sheet.open || sheet.dataset.kind !== "voice-chat") return;
    if (holdSpeakBtn.classList.contains("holding")) endHold(event);
  };
  const onBodyClick = (event) => {
    if (!settingsPopover.hidden && !settingsPopover.contains(event.target) && !gearBtn.contains(event.target)) {
      settingsPopover.hidden = true;
      gearBtn.classList.remove("active");
    }
  };
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  body.addEventListener("click", onBodyClick);

  function startElapsedClock() {
    clearInterval(elapsedTimer);
    elapsedSeconds = 0;
    timerEl.textContent = "00:00";
    elapsedTimer = setInterval(() => {
      elapsedSeconds += 1;
      timerEl.textContent = formatElapsedSeconds(elapsedSeconds);
    }, 1000);
  }

  function stopElapsedClock() {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }

  function paintPttAndControls() {
    pttToggleBtn.classList.toggle("active", currentPtt);
    pttToggleBtn.setAttribute("aria-pressed", String(currentPtt));
    pttToggleText.textContent = visibleLabel(currentPtt ? "按住说话" : "自由对话");

    const live = phase === "active";
    const holding = holdSpeakBtn.classList.contains("holding");
    const showHold = live && currentPtt && !isReplayingClip;

    holdSpeakBtn.hidden = !showHold;
    retryBtn.hidden = phase !== "ended";
    actionRow.classList.toggle("ptt-active", showHold || phase === "ended");

    liveDot.className =
      "voice-live-dot " +
      (phase === "active"
        ? "live"
        : phase === "connecting" || phase === "ready"
          ? "connecting"
          : "ended");

    if (holding) {
      waveform.className = "voice-waveform recording";
      statusEl.textContent = visibleLabel("正在收音，松开发送…");
    } else if (isReplayingClip) {
      waveform.className = "voice-waveform";
      statusEl.textContent = visibleLabel("正在回放视频片段…");
    } else if (phase === "connecting") {
      waveform.className = "voice-waveform";
      statusEl.textContent = visibleLabel("正在连接 AI 老师…");
    } else if (phase === "ready") {
      waveform.className = "voice-waveform";
      statusEl.textContent = visibleLabel("已连接，AI 正在开场…");
    } else if (phase === "active") {
      if (isSpeaking) {
        waveform.className = "voice-waveform";
        statusEl.textContent = visibleLabel("AI 正在说话…");
      } else if (inputState === "transcribing") {
        waveform.className = "voice-waveform";
        statusEl.textContent = visibleLabel("正在识别语音…");
      } else if (inputState === "thinking") {
        waveform.className = "voice-waveform";
        statusEl.textContent = visibleLabel("正在准备回复…");
      } else if (inputState === "retry") {
        waveform.className = "voice-waveform idle";
        statusEl.textContent = visibleLabel("没听清，请再说一次");
      } else if (currentPtt) {
        waveform.className = "voice-waveform idle";
        statusEl.textContent = visibleLabel("按住下方按钮说话");
      } else {
        waveform.className = "voice-waveform" + (isListening ? " recording" : "");
        statusEl.textContent = visibleLabel(isListening ? "正在聆听…" : "请直接开口说话");
      }
    } else if (phase === "ended") {
      waveform.className = "voice-waveform idle";
    }
  }

  async function startCall() {
    if (!window.TubitleVoice?.MobileVoiceSession) {
      toast("语音模块加载中，请稍后再试");
      return;
    }
    stopActiveVoice();
    stopClipPlayback?.();
    stopClipPlayback = null;
    isReplayingClip = false;
    paintNotice();
    transcriptEntries = [];
    stream.replaceChildren(topicChip, emptyHint);
    emptyHint.hidden = false;
    emptyHint.textContent = visibleLabel("正在连接 AI 老师，连接成功后会自动开场…");

    const vp = voicePrefs();
    const cues = Array.isArray(lesson?.cues) ? lesson.cues : [];
    const { subtitles, partialTranscript } = buildVoiceSubtitles(cues, focusCue);

    const session = new window.TubitleVoice.MobileVoiceSession({
      accountId: account.userId,
      mode: currentMode,
      voice: vp.voice,
      style: vp.style,
      language: vp.replyLanguage,
      targetLanguage: normalizeLearningLanguage(preferences.target || "zh"),
      learningLanguage: normalizeLearningLanguage(
        lesson?.sourceLanguage || preferences.source
      ),
      proficiencyLevel: vp.proficiency,
      pushToTalk: currentPtt,
      guided: useGuided,
      video: {
        videoId: lesson?.id || "dQw4w9WgXcQ",
        title: lesson?.title || "YouTube",
        subtitleLanguage: lesson?.sourceLanguage || preferences.source || "en",
        focusSentence: currentFocus || undefined,
        subtitles,
        partialTranscript,
      },
      onStatus(st) {
        const wasActive = phase === "active";
        phase = st.phase;
        isSpeaking = Boolean(st.speaking);
        isListening = Boolean(st.listening);
        if (st.inputState) inputState = st.inputState;

        if (st.phase === "active" && !wasActive) {
          startElapsedClock();
        } else if (st.phase === "ended") {
          stopElapsedClock();
          persistTranscriptIfEnabled();
          stopClipPlayback?.();
          stopClipPlayback = null;
          isReplayingClip = false;
          if (activeVoiceSession === session) activeVoiceSession = null;
          const isError =
            st.reason &&
            st.reason !== "USER_REQUESTED_END" &&
            st.reason !== "TIME_LIMIT";
          if (isError) {
            statusEl.textContent = visibleLabel("通话未连接");
            const needsUpgrade = [
              "PRO_REQUIRED",
              "INSUFFICIENT_CREDITS",
              "VOICE_DAILY_LIMIT",
              "VOICE_TRIAL_OFFER",
            ].includes(st.reason);
            paintNotice(
              st.message,
              needsUpgrade
                ? studyAction(
                    "查看会员方案",
                    () => {
                      closeSheet();
                      openStudy("membership");
                    },
                    "primary"
                  )
                : null
            );
          } else {
            statusEl.textContent = visibleLabel(st.message || "通话已结束");
            paintNotice();
          }
        }
        paintPttAndControls();
      },
      onTranscript({ role, text, finished }) {
        appendOrUpdateTranscript(role, text, finished);
      },
      onGuidedReplay(requestId, clipId) {
        const cue = cues[clipId];
        if (!cue || typeof window.playVoiceGuideClip !== "function") {
          session.reportGuidedPlayback(requestId, "skipped");
          return;
        }
        isReplayingClip = true;
        paintPttAndControls();
        session.reportGuidedPlayback(requestId, "playing");
        stopClipPlayback = window.playVoiceGuideClip(cue, (status) => {
          stopClipPlayback = null;
          isReplayingClip = false;
          paintPttAndControls();
          session.reportGuidedPlayback(requestId, status === "completed" ? "completed" : "skipped");
        });
      },
      onGuidedReplayClosed() {
        stopClipPlayback?.();
        stopClipPlayback = null;
        isReplayingClip = false;
        paintPttAndControls();
      },
    });
    activeVoiceSession = session;
    await session.start();
  }

  paintPttAndControls();
  body.append(settingsPopover, noticeStrip, stream, bottomBar);

  const onSheetClose = () => {
    stopElapsedClock();
    persistTranscriptIfEnabled();
    stopClipPlayback?.();
    stopActiveVoice();
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
  };
  sheet.addEventListener("close", onSheetClose, { once: true });

  if (autoStart) {
    void startCall();
  }
}

function openVoiceHistorySheet(onBack) {
  const body = openSheet("本机语聊记录", "voice-history");
  body.classList.add("study-content");

  const list = readVoiceHistory();
  if (!list.length) {
    body.append(
      studyNote("暂无已保存的语聊记录。开启「保存对话记录」后，每次挂断会自动保存在本机。")
    );
    return;
  }

  for (const item of list) {
    const dateStr = new Date(item.startedAt || Date.now()).toLocaleString(preferences.uiLanguage);
    const modeStr = item.mode === "live" ? "Live 纠音" : "标准模式";
    const durStr = formatElapsedSeconds(item.durationSeconds || 0);
    const card = node("section", null, "voice-history-card");
    const head = node("div", null, "voice-history-head");
    head.append(
      contentNode("strong", item.videoTitle || "YouTube"),
      node("span", `${visibleLabel(modeStr)} · ${durStr}`, "voice-history-meta")
    );
    const time = node("p", dateStr, "voice-history-time");
    const turns = node("div", null, "voice-history-lines");
    for (const line of (item.lines || []).slice(0, 12)) {
      const p = contentNode(
        "p",
        `${line.role === "user" ? "我" : "AI"}：${line.text}`,
        line.role === "user" ? "vh-line-user" : "vh-line-ai"
      );
      p.dir = "auto";
      turns.append(p);
    }
    card.append(head, time, turns);
    body.append(card);
  }

  const clearBtn = button("清空本机记录", () => {
    clearVoiceHistory();
    toast("已清空本机语聊记录");
    openVoiceSettingsSheet(onBack);
  }, "outline voice-history-clear");
  body.append(clearBtn);
}

function openVoiceSettingsSheet(onChanged) {
  const vp = voicePrefs();
  const body = openSheet("AI 语音聊天设置", "voice-settings");
  body.classList.add("study-content");

  const modeShort = vp.mode === "live" ? "Live 纠音" : "标准模式";
  const actorLabel =
    VOICE_ACTORS.find(([id]) => id === vp.voice)?.[1] || vp.voice;
  const styleLabel = VOICE_STYLE_SHORT[vp.style] || "耐心（默认）";
  const replyLabel =
    VOICE_REPLY_LANGUAGES.find(([id]) => id === vp.replyLanguage)?.[1] ||
    vp.replyLanguage;
  const historyCount = readVoiceHistory().length;

  const choose = (title, list, current, key) => {
    selectStudyOption(title, [["", list]], current, (value) => {
      saveVoicePref(key, value);
      onChanged?.();
      openVoiceSettingsSheet(onChanged);
    });
  };

  body.append(
    studyHeading("对话偏好"),
    studyCard(
      studyRow("语聊模式", () => choose("语聊模式", VOICE_MODES_LIST, vp.mode, "voiceMode"), {
        value: modeShort,
      }),
      studyRow("AI 音色", () => choose("AI 音色", VOICE_ACTORS, vp.voice, "voiceActor"), {
        value: actorLabel,
      }),
      studyRow("AI 语气风格", () => choose("AI 语气风格", VOICE_STYLES, vp.style, "voiceStyle"), {
        value: styleLabel,
      }),
      studyRow(
        "回复语言",
        () =>
          choose(
            "回复语言",
            VOICE_REPLY_LANGUAGES,
            vp.replyLanguage,
            "voiceReplyLanguage"
          ),
        { value: replyLabel }
      )
    ),
    studyHeading("通话与记录"),
    studyCard(
      studyToggle(
        "按住说话（防外放回声）",
        "手机外放时建议开启，按住按钮讲话、松手发送",
        vp.pushToTalk,
        (checked) => {
          saveVoicePref("voicePushToTalk", checked);
          onChanged?.();
        }
      ),
      studyToggle(
        "保存对话记录",
        "开启后，挂断时自动将文字对话保存到本机，便于回顾",
        vp.saveHistory,
        (checked) => {
          saveVoicePref("voiceSaveHistory", checked);
          onChanged?.();
        }
      ),
      studyRow(
        "已保存的语聊记录",
        () => openVoiceHistorySheet(onChanged),
        {
          value: historyCount ? visibleLabel("{0} 条", localeNumber(historyCount)) : "暂无",
        }
      ),
      studyToggle(
        "Live 纠音前确认费率",
        "切换到 Live 实时纠音（20 积分/分）时提示费率说明",
        vp.confirmLive,
        (checked) => {
          saveVoicePref("voiceConfirmLive", checked);
          onChanged?.();
        }
      )
    )
  );
}
