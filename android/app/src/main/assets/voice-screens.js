"use strict";

const VOICE_MODES_LIST = [
  ["standard", "标准模式 · 4 积分/分"],
  ["live", "Live 畅聊 · 20 积分/分 · Pro"],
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
const MOBILE_HISTORY_DB = "tubitle-mobile-history-v1";
const MOBILE_HISTORY_STORE = "entries";
let mobileHistoryDbPromise = null;
let legacyMigrated = false;

function openMobileHistoryDb() {
  if (mobileHistoryDbPromise) return mobileHistoryDbPromise;
  mobileHistoryDbPromise = new Promise((resolve) => {
    if (!window.indexedDB) return resolve(null);
    const req = indexedDB.open(MOBILE_HISTORY_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MOBILE_HISTORY_STORE)) {
        const store = db.createObjectStore(MOBILE_HISTORY_STORE, { keyPath: "id" });
        store.createIndex("category", "category", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => resolve(null);
  }).catch(() => null);
  return mobileHistoryDbPromise;
}

async function migrateLegacyVoiceHistory() {
  if (legacyMigrated) return;
  legacyMigrated = true;
  const legacy = read(VOICE_HISTORY_KEY, []);
  if (!Array.isArray(legacy) || !legacy.length) return;
  for (const item of legacy) {
    if (!item?.id) continue;
    await saveMobileHistory({
      ...item,
      category: "voice",
      createdAt: Number(item.startedAt) || Date.now(),
    });
  }
  write(VOICE_HISTORY_KEY, []);
}

async function saveMobileHistory(entry) {
  if (!entry?.id || !entry?.category) return;
  const db = await openMobileHistoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MOBILE_HISTORY_STORE, "readwrite");
      const store = tx.objectStore(MOBILE_HISTORY_STORE);
      const getReq = store.get(entry.id);
      getReq.onsuccess = () => {
        const prev = getReq.result;
        const merged = {
          ...(prev || {}),
          ...entry,
          // Never erase a saved recording Blob when a text-only update arrives later.
          recording: entry.recording || prev?.recording || null,
        };
        store.put(merged);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function listMobileHistory(category) {
  await migrateLegacyVoiceHistory();
  const db = await openMobileHistoryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MOBILE_HISTORY_STORE, "readonly");
      const store = tx.objectStore(MOBILE_HISTORY_STORE);
      const req = category
        ? store.index("category").getAll(category)
        : store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        items.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function countMobileHistory() {
  const items = await listMobileHistory();
  return items.length;
}

async function deleteMobileHistory(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const db = await openMobileHistoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MOBILE_HISTORY_STORE, "readwrite");
      const store = tx.objectStore(MOBILE_HISTORY_STORE);
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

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
  for (let i = Math.max(0, anchor - 25); i < Math.min(cues.length, anchor + 26); i++) {
    indexes.add(i);
  }
  const stride = cues.length <= 240 ? 1 : Math.ceil(cues.length / 190);
  for (let i = 0; i < cues.length; i += stride) {
    indexes.add(i);
  }
  const sorted = [...indexes].sort((a, b) => a - b).slice(0, 240);
  const subtitles = sorted.flatMap((idx) => {
    const cue = cues[idx];
    const text = String(cue?.text || "").trim();
    if (!text) return [];
    const cleaned = text.replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】|[♪♫]/gu, "").trim();
    const startMs = Math.max(0, Math.round((Number(cue.start) || 0) * 1000) - 150);
    const endMs = Math.round((Number(cue.end) || 0) * 1000) + 150;
    const dur = endMs - startMs;
    const canClip = Boolean(cleaned) && Number.isFinite(dur) && dur >= 500 && dur <= 15000;
    return [
      {
        timeSeconds: Math.max(0, Math.round(Number(cue.start) || 0)),
        text: text.slice(0, 220),
        ...(canClip ? { clipId: idx, clipDurationMs: dur } : {}),
      },
    ];
  });
  return {
    subtitles,
    partialTranscript:
      sorted.length < cues.length ||
      cues.some((c) => String(c?.text || "").length > 220),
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

  const syncGuidedTop = () => {
    if (!useGuided) return;
    const stageEl = document.querySelector(".watch-player-stage");
    const bottom = stageEl ? Math.round(stageEl.getBoundingClientRect().bottom) : 0;
    if (bottom > 60 && bottom < window.innerHeight - 220) {
      sheet.style.setProperty("--voice-guided-top", bottom + "px");
    } else {
      sheet.style.removeProperty("--voice-guided-top");
    }
  };
  if (useGuided) {
    sheet.dataset.guided = "true";
    syncGuidedTop();
    window.addEventListener("resize", syncGuidedTop);
  }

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

  function persistTranscriptIfEnabled(recordingBlob = null) {
    if (!voicePrefs().saveHistory) return;
    const lines = transcriptEntries
      .map((entry) => ({
        role: entry.role,
        text: String(entry.text || "").trim(),
        ...(entry.role === "clip"
          ? {
              translation: String(entry.translation || "").trim(),
              timeSeconds: Number.isFinite(entry.timeSeconds) ? entry.timeSeconds : 0,
            }
          : {}),
      }))
      .filter((entry) => entry.text);
    if (!lines.length && !recordingBlob) return;
    if (sessionSaved && !recordingBlob) return;
    sessionSaved = true;
    const title =
      currentFocus ||
      lines.find((l) => l.role === "user")?.text ||
      lesson?.title ||
      "AI 语音聊天";
    void saveMobileHistory({
      id: callRecordId,
      category: "voice",
      createdAt: callStartedAt,
      startedAt: callStartedAt,
      durationSeconds: elapsedSeconds,
      videoId: lesson?.id || "",
      videoTitle: lesson?.title || "YouTube",
      mode: currentMode,
      style: voicePrefs().style,
      scope,
      title: String(title).slice(0, 180),
      focusSentence: currentFocus || "",
      lines,
      ...(recordingBlob ? { recording: recordingBlob } : {}),
    });
  }

  const scopeLabels = {
    sentence: "聊这一句",
    topic: "聊整个主题",
    highlights: "带我聊重点",
  };
  const modeLabel = currentMode === "live" ? "Live 畅聊" : "标准语聊";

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
        ? visibleLabel(" · AI 将自动带你听并练习关键表达")
        : (": " + (lesson?.title || visibleLabel("YouTube 视频")))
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

  function appendClipCard(cue, clipIndex) {
    if (!cue?.text) return;
    emptyHint.hidden = true;
    const timeSeconds = Math.max(0, Math.floor(Number(cue.start) || 0));
    const trans = typeof translationFor === "function" ? translationFor(cue, clipIndex) : "";
    const card = node("div", null, "voice-clip-card");
    const head = node("div", null, "voice-clip-head");
    const badge = node("span", null, "voice-clip-badge");
    badge.append(icon("play"), node("span", "原片片段"));
    const meta = node("span", null, "voice-clip-meta");
    meta.append(contentNode("span", formatTime(timeSeconds)));
    head.append(badge, meta);
    const bodyText = contentNode("div", cue.text, "voice-clip-text");
    bodyText.dir = "auto";
    card.append(head, bodyText);
    if (trans) {
      const trEl = contentNode("div", trans, "voice-clip-trans");
      trEl.dir = "auto";
      card.append(trEl);
    }
    stream.append(card);
    transcriptEntries.push({
      role: "clip",
      text: cue.text,
      translation: trans,
      timeSeconds,
      finished: true,
      node: card,
    });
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

  const skipClipBtn = button("", () => {
    stopClipPlayback?.();
  }, "voice-skip-btn");
  skipClipBtn.append(icon("forward"), node("span", "跳过片段"));
  skipClipBtn.hidden = true;

  const hangupBtn = iconButton("phoneOff", visibleLabel("挂断通话"), () => {
    stopClipPlayback?.();
    stopActiveVoice();
    closeSheet();
  });
  hangupBtn.classList.add("voice-hangup-btn");

  actionRow.append(retryBtn, skipClipBtn, holdSpeakBtn, hangupBtn);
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
    const showSkip = live && isReplayingClip;
    const showHold = live && currentPtt && !isReplayingClip;

    skipClipBtn.hidden = !showSkip;
    holdSpeakBtn.hidden = !showHold;
    retryBtn.hidden = phase !== "ended";
    actionRow.classList.toggle("ptt-active", showHold || showSkip || phase === "ended");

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
      record: vp.saveHistory,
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
              visibleLabel(st.message || "AI 语音服务已断开，请重试。"),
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
      onRecorded(blob) {
        if (blob && blob.size > 0) {
          persistTranscriptIfEnabled(blob);
        }
      },
      onGuidedReplay(requestId, clipId) {
        const cue = cues[clipId];
        if (!cue || typeof window.playVoiceGuideClip !== "function") {
          session.reportGuidedPlayback(requestId, "skipped");
          return;
        }
        isReplayingClip = true;
        paintPttAndControls();
        appendClipCard(cue, clipId);
        stopClipPlayback = window.playVoiceGuideClip(
          cue,
          (status) => {
            stopClipPlayback = null;
            isReplayingClip = false;
            paintPttAndControls();
            session.reportGuidedPlayback(requestId, status === "completed" ? "completed" : "skipped");
          },
          () => {
            session.reportGuidedPlayback(requestId, "playing");
          }
        );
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
    // Ignore any stale queued "close" event fired from a previous dialog (e.g. watch-confirm)
    // that closed synchronously right before openVoiceChat re-opened #sheet.
    if (sheet.open && sheet.dataset.kind === "voice-chat" && body.isConnected) return;
    sheet.removeEventListener("close", onSheetClose);
    if (useGuided) {
      window.removeEventListener("resize", syncGuidedTop);
      delete sheet.dataset.guided;
      sheet.style.removeProperty("--voice-guided-top");
    }
    stopElapsedClock();
    persistTranscriptIfEnabled();
    stopClipPlayback?.();
    stopActiveVoice();
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
  };
  sheet.addEventListener("close", onSheetClose);

  if (autoStart) {
    void startCall();
  }
}

function historyDayLabel(ts) {
  const date = new Date(ts || Date.now());
  if (!Number.isFinite(date.getTime())) return visibleLabel("日期未知");
  const nowDate = new Date();
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return visibleLabel("今天");
  if (diffDays === 1) return visibleLabel("昨天");
  return new Intl.DateTimeFormat(document.documentElement.lang || "zh-CN", {
    month: "long",
    day: "numeric",
  }).format(date);
}

function jumpToHistoryVideo(videoId, videoTitle, startSeconds) {
  if (!code.test(videoId || "")) return;
  closeSheet();
  watch(videoId, videoTitle || "", "", {
    startSeconds: Math.max(0, Number(startSeconds) || 0),
    autoplay: true,
  });
}

function openHistoryDetailSheet(tab, item) {
  if (tab === "words") {
    const body = openSheet("查词历史", "history-detail");
    body.classList.add("study-content", "history-detail-body");
    const card = node("section", null, "history-detail-card");
    const head = node("div", null, "history-word-head");
    const titleWrap = node("div");
    const wordEl = contentNode("h2", item.word || "", "history-word-title");
    wordEl.dir = "auto";
    titleWrap.append(wordEl);
    if (item.phonetic) titleWrap.append(contentNode("p", item.phonetic, "history-word-phonetic"));
    const status = node("p", "", "dictionary-speech-status muted");
    const speakBtn = iconButton("audio", visibleLabel("朗读单词"), () => {
      speakDictionaryWord(item.word || "", item.sourceLanguage || preferences.source || "en", status);
    });
    speakBtn.classList.add("history-tts-btn");
    head.append(titleWrap, speakBtn);
    card.append(head, status);
    if (Array.isArray(item.snapshots) && item.snapshots.length) {
      for (const entry of item.snapshots) {
        const sec = dictionarySection(card, entry.name);
        showSenses(sec, entry, item.word, { showTranslations: entry.provider === "free-dictionary" });
      }
    } else if (item.preview) {
      card.append(contentNode("p", item.preview, "history-plain-preview"));
    }
    body.append(card);

    if (item.context) {
      const ctxCard = node("section", null, "history-detail-card");
      ctxCard.append(node("span", "所在原句", "history-sec-label"));
      const quote = node("div", null, "history-quote");
      quote.dir = "auto";
      quote.append(highlightedExpression(item.context, item.word || ""));
      ctxCard.append(quote);
      if (item.videoTitle) {
        ctxCard.append(
          contentNode(
            "p",
            [item.videoTitle, item.startSeconds ? formatTime(item.startSeconds) : ""].filter(Boolean).join(" · "),
            "history-source-foot"
          )
        );
      }
      body.append(ctxCard);
    }

    if (code.test(item.videoId || "")) {
      body.append(
        studyAction(
          visibleLabel("回到原视频 {0} 观看", formatTime(item.startSeconds || 0)),
          () => jumpToHistoryVideo(item.videoId, item.videoTitle, item.startSeconds),
          "primary history-jump-btn"
        )
      );
    }
    return;
  }

  if (tab === "sentences") {
    const body = openSheet("AI 难句分析", "history-detail");
    body.classList.add("study-content", "history-detail-body");
    const ctxCard = node("section", null, "history-detail-card");
    ctxCard.append(node("span", "原句", "history-sec-label"));
    const quote = contentNode("div", item.sentence || "", "history-quote");
    quote.dir = "auto";
    ctxCard.append(quote);
    if (item.videoTitle) {
      ctxCard.append(
        contentNode(
          "p",
          [item.videoTitle, item.startSeconds ? formatTime(item.startSeconds) : ""].filter(Boolean).join(" · "),
          "history-source-foot"
        )
      );
    }
    body.append(ctxCard);

    if (item.analysis) {
      const analysisCard = node("section", null, "history-detail-card");
      const wrap = node("div", null, "sentence-explanation");
      showAnalysis(wrap, item.analysis, item.targetLanguage || preferences.target);
      analysisCard.append(wrap);
      body.append(analysisCard);
    }

    if (code.test(item.videoId || "")) {
      body.append(
        studyAction(
          visibleLabel("回到原视频 {0} 精听", formatTime(item.startSeconds || 0)),
          () => jumpToHistoryVideo(item.videoId, item.videoTitle, item.startSeconds),
          "primary history-jump-btn"
        )
      );
    }
    return;
  }

  // Voice chat detail + sticky audio recording player
  const modeLabel = item.mode === "live" ? "Live 畅聊" : "标准语聊";
  const body = openSheet(visibleLabel("{0} · 回看", visibleLabel(modeLabel)), "history-voice-detail", undefined, { rawTitle: true });
  body.classList.add("history-voice-body");

  let audioUrl = "";
  let audioEl = null;

  if (item.recording instanceof Blob && item.recording.size > 0) {
    audioUrl = URL.createObjectURL(item.recording);
    audioEl = new Audio(audioUrl);
    const SPEEDS = [0.75, 1, 1.25, 1.5];
    let speedIdx = 1;

    const playerCard = node("div", null, "history-audio-card");
    const top = node("div", null, "history-audio-top");
    const titleSpan = node("span", null, "history-audio-title");
    titleSpan.append(icon("mic"), node("span", "本机语聊录音回听"));
    const topRight = node("div", null, "history-audio-actions");
    const speedBtn = button("1.0×", () => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      const next = SPEEDS[speedIdx];
      audioEl.playbackRate = next;
      speedBtn.textContent = `${next.toFixed(next % 1 === 0 ? 1 : 2)}×`;
    }, "history-speed-btn");
    const exportBtn = button("导出", () => {
      const a = document.createElement("a");
      a.href = audioUrl;
      const ext = item.recording.type.includes("mp4") ? "m4a" : "webm";
      a.download = `tubitle-voice-${formatElapsedSeconds(item.durationSeconds || 0).replace(":", "-")}.${ext}`;
      document.body.append(a);
      a.click();
      a.remove();
    }, "history-speed-btn");
    topRight.append(speedBtn, exportBtn);
    top.append(titleSpan, topRight);

    const controls = node("div", null, "history-audio-controls");
    const playBtn = iconButton("play", visibleLabel("播放录音"), () => {
      if (audioEl.paused) {
        void audioEl.play().catch(() => toast("无法播放该录音"));
      } else {
        audioEl.pause();
      }
    });
    playBtn.classList.add("history-audio-play");

    const trackWrap = node("div", null, "history-audio-track");
    const range = node("input", null, "history-audio-range");
    range.type = "range";
    range.min = "0";
    range.step = "0.1";
    let totalDuration = Math.max(1, Number(item.durationSeconds) || 1);
    range.max = String(totalDuration);
    range.value = "0";
    const times = node("div", null, "history-audio-times");
    const curEl = node("span", "00:00");
    const durEl = node("span", formatElapsedSeconds(item.durationSeconds || 0));
    times.append(curEl, durEl);
    trackWrap.append(range, times);
    controls.append(playBtn, trackWrap);

    function syncProgress(cur, dur) {
      const safeDur = Math.max(0.1, Number(dur) || totalDuration || 1);
      const clamped = Math.max(0, Math.min(safeDur, Number(cur) || 0));
      const pct = (clamped / safeDur) * 100;
      range.value = String(clamped);
      range.style.setProperty("--progress", `${pct.toFixed(2)}%`);
      curEl.textContent = formatElapsedSeconds(clamped);
    }
    syncProgress(0, totalDuration);

    playerCard.append(top, controls);
    body.append(playerCard);

    audioEl.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        totalDuration = audioEl.duration;
        range.max = String(totalDuration);
        durEl.textContent = formatElapsedSeconds(totalDuration);
        syncProgress(audioEl.currentTime || 0, totalDuration);
      }
    });
    audioEl.addEventListener("timeupdate", () => {
      syncProgress(audioEl.currentTime || 0, totalDuration);
    });
    audioEl.addEventListener("play", () => setIconLabel(playBtn, "pause"));
    audioEl.addEventListener("pause", () => setIconLabel(playBtn, "play"));
    audioEl.addEventListener("ended", () => {
      setIconLabel(playBtn, "play");
      syncProgress(0, totalDuration);
    });
    range.addEventListener("input", () => {
      const target = Number(range.value) || 0;
      if (audioEl) audioEl.currentTime = target;
      syncProgress(target, totalDuration);
    });
  }

  const stream = node("div", null, "history-voice-stream");
  const subInfo = [
    item.videoTitle || "",
    historyDayLabel(item.createdAt),
    formatElapsedSeconds(item.durationSeconds || 0),
  ].filter(Boolean).join(" · ");
  if (subInfo) stream.append(contentNode("p", subInfo, "history-voice-meta-line"));

  for (const line of item.lines || []) {
    if (line.role === "clip") {
      const canJump = code.test(item.videoId || "");
      const card = canJump
        ? button("", () => jumpToHistoryVideo(item.videoId, item.videoTitle, line.timeSeconds || 0), "voice-clip-card clickable")
        : node("div", null, "voice-clip-card");
      const head = node("div", null, "voice-clip-head");
      const badge = node("span", null, "voice-clip-badge");
      badge.append(icon("play"), node("span", "原片片段"));
      const meta = node("span", null, "voice-clip-meta");
      meta.append(contentNode("span", formatTime(line.timeSeconds || 0)));
      if (canJump) meta.append(icon("chevron"));
      head.append(badge, meta);
      const bodyText = contentNode("div", line.text || "", "voice-clip-text");
      bodyText.dir = "auto";
      card.append(head, bodyText);
      if (line.translation) {
        const trEl = contentNode("div", line.translation, "voice-clip-trans");
        trEl.dir = "auto";
        card.append(trEl);
      }
      stream.append(card);
      continue;
    }
    const rowEl = node("div", null, `voice-msg-row ${line.role === "user" ? "user" : "ai"}`);
    const who = node("span", line.role === "user" ? "我" : "AI 老师", "voice-msg-label");
    const bubble = contentNode("div", line.text || "", "voice-msg-bubble");
    bubble.dir = "auto";
    rowEl.append(who, bubble);
    stream.append(rowEl);
  }
  body.append(stream);

  sheet.addEventListener(
    "close",
    () => {
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute("src");
        audioEl = null;
      }
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
        audioUrl = "";
      }
    },
    { once: true }
  );
}

function renderHistory() {
  const initialTab =
    studyRouteData?.tab && ["words", "sentences", "voice"].includes(studyRouteData.tab)
      ? studyRouteData.tab
      : "words";
  let currentTab = initialTab;
  let bulkMode = false;
  let searchQuery = "";
  let allEntries = { words: [], sentences: [], voice: [] };
  const selectedIds = new Set();

  // Add bulk-manage button to top header bar
  const bar = $("bar");
  const bulkBtn = button("批量管理", () => {
    bulkMode = !bulkMode;
    selectedIds.clear();
    bulkBtn.classList.toggle("active", bulkMode);
    bulkBtn.textContent = visibleLabel(bulkMode ? "完成" : "批量管理");
    page.classList.toggle("bulk-mode", bulkMode);
    paintList();
  }, "history-bulk-btn");
  bar.append(bulkBtn);

  const page = node("div", null, "history-page-wrap");

  // Search + 3-Tab Segmented Control
  const controls = node("div", null, "history-controls");
  const searchBox = node("div", null, "library-search-field");
  const searchInput = node("input");
  searchInput.type = "search";
  searchInput.placeholder = visibleLabel("搜索查词、难句或语聊内容…");
  searchInput.setAttribute("aria-label", visibleLabel("搜索历史记录"));
  const clearBtn = iconButton("close", visibleLabel("清空搜索"), () => {
    searchInput.value = "";
    searchQuery = "";
    clearBtn.hidden = true;
    paintList();
  });
  clearBtn.hidden = true;
  searchBox.append(icon("search"), searchInput, clearBtn);

  const tabsRow = node("div", null, "history-seg-tabs");
  tabsRow.setAttribute("role", "tablist");
  const tabBtns = {};
  const tabCounts = {};
  for (const [key, label] of [
    ["words", "词汇"],
    ["sentences", "句子"],
    ["voice", "语音聊天"],
  ]) {
    const btn = button("", () => {
      if (currentTab === key) return;
      currentTab = key;
      selectedIds.clear();
      paintTabs();
      paintList();
    }, "history-seg-tab");
    btn.setAttribute("role", "tab");
    const countSpan = node("span", "0", "history-seg-count");
    btn.append(node("span", label), countSpan);
    tabBtns[key] = btn;
    tabCounts[key] = countSpan;
    tabsRow.append(btn);
  }
  controls.append(searchBox, tabsRow);

  const listWrap = node("div", null, "history-timeline");

  // Bulk bottom bar
  const bulkBar = node("div", null, "history-bulk-bar");
  const selectAllBtn = button("全选当前分类", () => {
    const items = filteredCurrent();
    const allChecked = items.length > 0 && items.every((i) => selectedIds.has(i.id));
    if (allChecked) selectedIds.clear();
    else items.forEach((i) => selectedIds.add(i.id));
    paintList();
  }, "history-select-all");
  const deleteBtn = button("删除所选", async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    await deleteMobileHistory(ids);
    const idSet = new Set(ids);
    allEntries[currentTab] = allEntries[currentTab].filter((item) => !idSet.has(item.id));
    selectedIds.clear();
    toast("已删除所选记录");
    paintTabs();
    paintList();
  }, "history-delete-btn");
  deleteBtn.disabled = true;
  bulkBar.append(selectAllBtn, deleteBtn);

  page.append(controls, listWrap);
  main.append(page);
  $("footer").replaceChildren(bulkBar);

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    clearBtn.hidden = !searchQuery;
    paintList();
  });

  function filteredCurrent() {
    const list = allEntries[currentTab] || [];
    if (!searchQuery) return list;
    return list.filter((item) => {
      const hay = [
        item.word,
        item.preview,
        item.sentence,
        item.translation,
        item.title,
        item.focusSentence,
        item.videoTitle,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(searchQuery);
    });
  }

  function paintTabs() {
    for (const key of ["words", "sentences", "voice"]) {
      const active = key === currentTab;
      tabBtns[key].classList.toggle("active", active);
      tabBtns[key].setAttribute("aria-selected", String(active));
      tabCounts[key].textContent = localeNumber(allEntries[key].length);
    }
  }

  function paintList() {
    const items = filteredCurrent();
    bulkBar.hidden = !bulkMode;
    const selectedCount = items.filter((i) => selectedIds.has(i.id)).length;
    deleteBtn.disabled = selectedCount === 0;
    deleteBtn.textContent = visibleLabel(
      selectedCount ? "删除所选 ({0})" : "删除所选",
      localeNumber(selectedCount)
    );
    selectAllBtn.textContent = visibleLabel(
      selectedCount === items.length && items.length > 0 ? "取消全选" : "全选当前分类"
    );

    if (!items.length) {
      listWrap.replaceChildren(
        studyEmpty(
          searchQuery ? "search" : "history",
          searchQuery ? "没有匹配的历史记录" : "暂无历史记录",
          searchQuery
            ? "试试其他关键词"
            : currentTab === "words"
              ? "在视频字幕中点词查询后会自动保存在这里"
              : currentTab === "sentences"
                ? "长按字幕使用 AI 难句分析后会保存在这里"
                : "开启「保存对话记录」后，AI 语聊文字与录音会保存在这里"
        )
      );
      return;
    }

    const locale = document.documentElement.lang || "zh-CN";
    const timeFmt = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const groups = new Map();
    for (const item of items) {
      const day = historyDayLabel(item.createdAt);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(item);
    }

    const frag = document.createDocumentFragment();
    for (const [day, list] of groups.entries()) {
      const sec = node("section", null, "history-group");
      const head = node("div", null, "history-group-head");
      head.append(
        contentNode("span", day),
        contentNode("span", visibleLabel("{0} 条", localeNumber(list.length)))
      );
      const box = node("div", null, "history-group-list");

      for (const item of list) {
        const card = button(
          "",
          () => {
            if (bulkMode) {
              if (selectedIds.has(item.id)) selectedIds.delete(item.id);
              else selectedIds.add(item.id);
              paintList();
              return;
            }
            openHistoryDetailSheet(currentTab, item);
          },
          "history-card" + (selectedIds.has(item.id) ? " selected" : "")
        );

        const check = node("span", null, "history-check");
        check.append(icon("check"));

        const body = node("div", null, "history-card-body");
        const topRow = node("div", null, "history-card-top");
        const titleEl = contentNode(
          "strong",
          currentTab === "words"
            ? item.word || ""
            : currentTab === "sentences"
              ? item.sentence || ""
              : item.title || item.focusSentence || visibleLabel("AI 语音聊天"),
          "history-card-title"
        );
        titleEl.dir = "auto";
        const timeEl = contentNode(
          "time",
          Number.isFinite(Number(item.createdAt)) ? timeFmt.format(new Date(item.createdAt)) : "",
          "history-card-time"
        );
        topRow.append(titleEl, timeEl);
        body.append(topRow);

        const previewText =
          currentTab === "words"
            ? [item.phonetic, item.preview].filter(Boolean).join(" · ")
            : currentTab === "sentences"
              ? item.translation || ""
              : item.lines?.[0]?.text || "";
        if (previewText) {
          const prevEl = contentNode("p", previewText, "history-card-preview");
          prevEl.dir = "auto";
          body.append(prevEl);
        }

        const metaRow = node("div", null, "history-card-meta");
        if (currentTab === "voice") {
          const isLive = item.mode === "live";
          metaRow.append(
            node("span", isLive ? "Live 畅聊" : "标准语聊", "history-pill " + (isLive ? "live" : "std"))
          );
          if (item.recording instanceof Blob && item.recording.size > 0) {
            const audioPill = node("span", null, "history-pill audio");
            audioPill.append(
              icon("mic"),
              contentNode("span", `${visibleLabel("含录音")} · ${formatElapsedSeconds(item.durationSeconds || 0)}`)
            );
            metaRow.append(audioPill);
          } else if (item.durationSeconds) {
            metaRow.append(
              contentNode("span", formatElapsedSeconds(item.durationSeconds), "history-pill std")
            );
          }
        }
        const srcText = [
          item.videoTitle || "",
          currentTab !== "voice" && item.startSeconds ? formatTime(item.startSeconds) : "",
        ]
          .filter(Boolean)
          .join(" · ");
        if (srcText) metaRow.append(contentNode("span", srcText, "history-pill src"));
        if (metaRow.childElementCount) body.append(metaRow);

        card.append(check, body);
        box.append(card);
      }

      sec.append(head, box);
      frag.append(sec);
    }
    listWrap.replaceChildren(frag);
  }

  paintTabs();
  listWrap.replaceChildren(studyCard(studyInset(studyNote("正在加载历史记录…"))));

  void listMobileHistory().then((items) => {
    if (!page.isConnected) return;
    allEntries = { words: [], sentences: [], voice: [] };
    for (const item of items) {
      if (item.category === "words") allEntries.words.push(item);
      else if (item.category === "sentences") allEntries.sentences.push(item);
      else if (item.category === "voice") allEntries.voice.push(item);
    }
    paintTabs();
    paintList();
  });
}

function openVoiceSettingsSheet(onChanged) {
  const vp = voicePrefs();
  const body = openSheet("AI 语音聊天设置", "voice-settings");
  body.classList.add("study-content");

  const modeShort = vp.mode === "live" ? "Live 畅聊" : "标准模式";
  const actorLabel =
    VOICE_ACTORS.find(([id]) => id === vp.voice)?.[1] || vp.voice;
  const styleLabel = VOICE_STYLE_SHORT[vp.style] || "耐心（默认）";
  const replyLabel =
    VOICE_REPLY_LANGUAGES.find(([id]) => id === vp.replyLanguage)?.[1] ||
    vp.replyLanguage;
  const voiceCountEl = node("span", "…");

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
        "保存对话记录与录音",
        "开启后，挂断时自动保存文字对话与本机录音到「历史记录」",
        vp.saveHistory,
        (checked) => {
          saveVoicePref("voiceSaveHistory", checked);
          onChanged?.();
        }
      ),
      studyRow(
        "查看语聊历史与录音",
        () => {
          closeSheet();
          openStudy("history", { tab: "voice" });
        },
        { value: voiceCountEl }
      ),
      studyToggle(
        "Live 畅聊前确认费率",
        "切换到 Live 实时纠音（20 积分/分）时提示费率说明",
        vp.confirmLive,
        (checked) => {
          saveVoicePref("voiceConfirmLive", checked);
          onChanged?.();
        }
      )
    )
  );

  void listMobileHistory("voice").then((list) => {
    if (!voiceCountEl.isConnected) return;
    voiceCountEl.textContent = list.length ? visibleLabel("{0} 条", localeNumber(list.length)) : visibleLabel("暂无");
  });
}
