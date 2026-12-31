"use strict";

const $ = (id) => document.getElementById(id);
const main = $("main");
const sheet = $("sheet");
const ios = window.TubitleIOS;
const playerOrigin = ios ? window.origin : "https://com.tubitle.android";
const snapshotPrefix = "tubitle-dictionaries-v1:";
const code = /^[A-Za-z0-9_-]{11}$/;
const now = () => Date.now();
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast("设备存储空间不足");
    return false;
  }
};
const preferences = read("preferences", {
  source: "en",
  target: "zh",
  engine: "edge-free",
  providers: ["free-dictionary"],
  custom: [],
});
preferences.uiLanguage = TubitlePanel.resolveAndroidLanguage(preferences.uiLanguage || "zh-CN");
function setAndroidLanguage(language) {
  const root = document.documentElement;
  root.lang = language;
  root.dir = language === "ar" ? "rtl" : "ltr";
  $("tabs").setAttribute("aria-label", visibleLabel("主导航"));
}
setAndroidLanguage(preferences.uiLanguage);
$("auth-title").textContent = visibleLabel("正在检查登录状态…");
let screen = "channels";
let account = null;
let channels = read("channelLegacyOwner", "") ? [] : read("channels", []);
let video,
  frame,
  cueList,
  activeCue = -1,
  playbackSeconds = 0,
  playing = false;
let detailTransport;
let watchTransport;
let watchMenuCleanup;
let cueMenuCleanup;
let libraryCleanup;
let librarySummary = null;
let librarySummaryEl = null;
let libraryFooterEl = null;
let playerBack, playerBackTimer, playerBackUntil = 0;
let autoplayRetry;
let filter = "",
  sourceFilter = "",
  query = "",
  epoch = 0,
  lookupEpoch = 0,
  recordIndex = 0,
  libraryScroll = 0;
let records = [],
  libraryPage = 0,
  libraryTotal = 0,
  libraryBusy = false,
  libraryLoadFailed = false,
  libraryGeneration = 0;
let toastTimer,
  analysisController,
  dictionaryController,
  syncing = false,
  reviewSyncing = false,
  activitySyncing = false,
  translationConfig;
let lastPlaybackSample;
let audio;
let audioUrls = [];
let recordUpload;
const deletingRecords = new Set();
const heardCues = new Set();
const translations = new Map();
const queueKey = (owner = account?.userId) =>
  owner ? "pending:" + owner : "guest";
const reviewKey = () => "review:" + (account?.userId || "guest");

function node(tag, label, className) {
  const element = document.createElement(tag);
  if (label != null) element.textContent = visibleLabel(label);
  if (className) element.className = className;
  return element;
}

function visibleLabel(label, ...values) {
  return typeof label === "string"
    ? TubitlePanel.translateAndroidLabel(preferences.uiLanguage, label, ...values)
    : label;
}

function localizedError(message, fallback) {
  const label = visibleLabel(message || fallback);
  if (typeof label !== "string") return visibleLabel(fallback);
  if (!preferences.uiLanguage.startsWith("zh") && label === message && /\p{Script=Han}/u.test(label))
    return visibleLabel(fallback);
  return label;
}

function androidWebLocale() {
  return preferences.uiLanguage.startsWith("zh") ? "zh" : preferences.uiLanguage === "ja" ? "ja" : "en";
}

function androidWebPath(path = "") {
  const locale = androidWebLocale();
  return (locale === "en" ? "" : "/" + locale) + "/" + path;
}

function localeNumber(value, options) {
  return new Intl.NumberFormat(preferences.uiLanguage, options).format(value);
}

function contentNode(tag, value, className) {
  const element = node(tag, null, className);
  element.textContent = value ?? "";
  return element;
}

function button(label, action, classes) {
  const control = node("button", label, classes);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

const glyphs = {
  sparkle: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 2v4m-2-2h4",
  subtitles: "M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Zm1 5h4m3 0h3M7 14h3m3 0h4",
  subtitleSource: "M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM7 12h10",
  subtitleHidden: "M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM4 3l16 18",
  download: "M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4",
  follow: "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 12h8m-4-4v8",
  wand: "m4 20 11-11 2 2L6 22l-2-2Zm8-8 2 2m4-11v4m-2-2h4m2 7v4m-2-2h4M7 3v4M5 5h4",
  brand: "M4 4Q4 1 7 2L21 9Q25 12 21 15L7 22Q4 23 4 20Z M10 8L17 12L10 16Z",
  subscriptions: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 8l6 4-6 4Z",
  library: "m12 2 10 6-10 6L2 8Z M2 12l10 6 10-6 M2 16l10 6 10-6",
  review: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M7 3v4 M17 3v4 M3 10h18 M8 15l3 3 5-5",
  search: "M15.5 15.5 21 21 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z",
  plus: "M12 4v16 M4 12h16",
  minus: "M5 12h14",
  fullscreen: "M8 4H4v4m12-4h4v4m-4 12h4v-4M8 20H4v-4",
  exitFullscreen: "M4 8h4V4m12 4h-4V4m0 16v-4h4M8 20v-4H4",
  back: "M20 12H4 M11 5l-7 7 7 7",
  forward: "M4 12h16 M13 5l7 7-7 7",
  close: "M5 5l14 14 M19 5 5 19",
  play: "M7 4l13 8-13 8Z",
  pause: "M8 5v14 M16 5v14",
  replay: "M4 4v6h6 M4 10a8 8 0 1 1 0 5",
  previousRecord: "M5 6v12M18 6l-9 6 9 6Z",
  nextRecord: "M19 6v12M6 6l9 6-9 6Z",
  copy: "M8 6V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-2 M6 7h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z",
  analysis: "M10 3l2.2 5.8L18 11l-5.8 2.2L10 19l-2.2-5.8L2 11l5.8-2.2Z M19 2v6m-3-3h6 M19 15v6m-3-3h6",
  external: "M13 4h7v7 M20 4l-9 9 M9 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M8 12l3 3 5-6",
  audio: "M3 9h4l5-4v14l-5-4H3Z M16 9a5 5 0 0 1 0 6 M19 6a9 9 0 0 1 0 12",
  chevron: "m9 6 6 6-6 6",
  headphones: "M4 14v-2a8 8 0 0 1 16 0v2m-16 0h4v6H6a2 2 0 0 1-2-2v-4Zm16 0h-4v6h2a2 2 0 0 0 2-2v-4Z",
  settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
  coins: "M20 8c0 2.2-3.6 4-8 4S4 10.2 4 8s3.6-4 8-4 8 1.8 8 4Z M4 8v8c0 2.2 3.6 4 8 4s8-1.8 8-4V8 M4 12c0 2.2 3.6 4 8 4s8-1.8 8-4",
  ticket: "M4 4h16v12H9l-5 4V4Zm4 5h8m-8 3h5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-8h.01",
  crown: "m3 6 4 5 5-7 5 7 4-5-2 13H5Z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm7 9a7 7 0 0 1-14 0m7 7v3m-4 0h8",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c5 6 5 14 0 20-5-6-5-14 0-20Z",
  translate: "M3 5h12M9 3v2m4 0c0 5-4 9-9 11m2-8c1 4 4 6 7 8m0 5 4-10 4 10m-6-3h4",
  book: "M12 6C8 3 4 4 3 4v14c3-1 6-1 9 2 3-3 6-3 9-2V4c-1 0-5-1-9 2Zm0 0v14",
  signout: "M10 4H5v16h5m4-12 4 4-4 4m-5-4h9",
  moreDots: "M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z",
  loop: "m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  arrowUpLeft: "M17 17 7 7 M7 17V7h10",
  phoneOff: "M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91M23 1 1 23",
};

function icon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", glyphs[name]);
  svg.append(path);
  return svg;
}

function setIconLabel(control, name, label) {
  control.replaceChildren(icon(name), ...(label ? [node("span", label)] : []));
  return control;
}

function iconButton(name, label, action) {
  const control = setIconLabel(button("", action, "icon-button"), name);
  control.setAttribute("aria-label", visibleLabel(label));
  return control;
}

function link(label, href, className = "button") {
  const control = node("a", label, className);
  control.href = href;
  return control;
}

function row(...items) {
  const element = node("div", null, "row");
  element.append(...items);
  return element;
}

function toast(message) {
  clearTimeout(toastTimer);
  $("notice").textContent = visibleLabel(message);
  toastTimer = setTimeout(() => {
    $("notice").textContent = "";
  }, 3200);
}

window.showNativeNotice = toast;

function identityHeaders(owner = account?.userId) {
  return {
    "X-Tubitle-Extension": "1",
    ...(owner ? { "X-Tubitle-Account": owner } : {}),
  };
}

function localFetch(path, options = {}) {
  if (ios) return ios.fetch(path, options);
  return fetch(path, {
    ...options,
    headers: { ...options.headers, "X-Tubitle-App": "1" },
  });
}

async function json(path, options) {
  const response = await (path.startsWith("/")
    ? fetch(path, options)
    : localFetch(path, options));
  const data = await response.json().catch(() => {
    throw Object.assign(new Error("请求失败"), { status: response.status });
  });
  if (!response.ok || (typeof data.code === "number" && data.code !== 0))
    throw Object.assign(new Error(data.message || "请求失败"), {
      status: response.status,
      authCode: typeof data.code === "string" ? data.code : undefined,
    });
  return data.data ?? data;
}

async function refreshAccount({ signal } = {}) {
  const previous = account;
  let user;
  try {
    const response = await fetch("/api/auth/get-session?disableCookieCache=true", { signal, cache: "no-store" });
    if (!response.ok && response.status !== 401) return;
    user = response.ok ? (await response.json())?.user : null;
  } catch {
    return;
  }
  if (account === previous) applyAccount(user);
}
window.refreshAccount = refreshAccount;

function applyAccount(user, { keepPage = false } = {}) {
  const old = account?.userId;
  const next = user?.id ? { userId: user.id, name: user.name || "", email: user.email || "", image: user.image || "" } : null;
  if (old === next?.userId && account?.name === next?.name && account?.email === next?.email && account?.image === next?.image) {
    void syncQueue();
    void syncReview();
    void syncActivity();
    return;
  }
  account = next;
  if (old !== account?.userId) {
    const legacyOwner = read("channelLegacyOwner", "");
    channels = account ? read("channels:" + account.userId,
      !legacyOwner || legacyOwner === account.userId ? read("channels", []) : []) : [];
    selectedChannel = "";
    translationConfig = undefined;
    libraryGeneration++;
    libraryPage = 0;
    libraryTotal = 0;
    libraryBusy = false;
    libraryLoadFailed = false;
    records = [];
    if (screen === "watch" && video?.ai) {
      video.pdfRecords.clear();
      if (video.serverCaptionOwner) {
        video.serverCaptionOwner = null;
        video.cues = [];
        video.sourceLanguage = null;
        activeCue = -1;
      }
      video.ai.reset();
      video.aiInput = null;
      void requestAutomaticCaptions(video);
    }
    if (screen === "channels") navigate("channels");
    else if (["library", "detail"].includes(screen)) navigate("library");
    else if (studyRoutes[screen]) {
      const root = studyHistory[0]?.screen;
      navigate(studyTabs.includes(screen) ? screen : ["practice","library"].includes(root) ? root : "me");
    }
  }
  if (screen === "channels") renderHeader("Tubitle", false);
  if (!keepPage && old === account?.userId && screen === "me") reloadStudy();
  void syncQueue();
  void syncReview();
  void syncActivity();
}

function renderHeader(title, back) {
  const parts = [];
  if (back) parts.push(iconButton("back", "返回", navigateBack));
  const heading = node("h1", title, screen === "channels" ? "brand" : "");
  if (screen === "channels") {
    const logo = node("img", null, "brand-logo");
    logo.src = ios?.logo ?? "tubitle-logo.svg";
    logo.alt = "";
    heading.prepend(logo);
    parts.push(heading, iconButton("search", "搜索 YouTube", () => discoverySearch?.()),
      iconButton("user", "我的", () => navigate("me")));
  } else {
    parts.push(heading);
    if (screen === "library" && !account)
      parts.push(iconButton("user", "我的", () => navigate("me")));
  }
  $("bar").replaceChildren(...parts);
}

let disposeWatchStage;

function navigate(where, { data, keepHistory = false, scroll = 0 } = {}) {
  stopStudyPage();
  disposeWatchStage?.();
  watchMenuCleanup?.();
  watchMenuCleanup = null;
  cueMenuCleanup?.();
  cueMenuCleanup = null;
  libraryCleanup?.();
  libraryCleanup = null;
  watchTransport = null;
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  if (!keepHistory) studyHistory.length = 0;
  studyRouteData = data;
  if (where !== "watch") video?.ai?.reset();
  stopVisibleTranslations();
  epoch++;
  closeSheet({ restoreComments: false });
  if (where !== "watch" && where !== "detail") frame = null;
  const changedIPadPlayerPage = ios?.isIPad && (screen === "watch") !== (where === "watch");
  screen = where;
  if (changedIPadPlayerPage) void json("player-page?active=" + Number(where === "watch")).catch(() => {});
  document.body.classList.toggle("study-theme", where === "library" || Boolean(studyRoutes[where]));
  main.replaceChildren();
  $("bar").classList.remove("study-bar");
  $("bar").hidden = where === "detail";
  main.className = ["watch", "detail"].includes(where) ? "player-view" : "";
  main.classList.add("view-" + where);
  main.scrollTop = 0;
  $("footer").replaceChildren();
  const tabs = $("tabs");
  tabs.replaceChildren();
  if (studyTabs.includes(where)) {
    for (const [id, label, glyph] of [
      ["channels", "订阅", "subscriptions"],
      ["library", "学习库", "library"],
      ["practice", "练习", "review"],
      ["me", "我的", "user"],
    ]) {
      const control = button(
        "",
        () => navigate(id),
        where === id ? "active" : "",
      );
      setIconLabel(control, glyph, label);
      control.setAttribute("aria-current", where === id ? "page" : "false");
      tabs.append(control);
    }
  }
  if (where === "channels") renderChannels();
  if (where === "watch") renderWatch();
  if (where === "library") renderLibrary();
  if (where === "detail") renderDetail(data);
  if (studyRoutes[where]) studyPage(where, scroll);
  if (scroll) main.scrollTop = scroll;
}

function navigateBack() {
  if (document.body.classList.contains("auth-active")) return authBack();
  if (sheet.open) return closeSheet();
  if (screen === "watch" && video?.exitFullscreen?.()) return;
  if (screen === "watch") return navigate("channels");
  if (backFromStudy()) return;
  if (screen === "detail") return navigate("library");
  if (screen !== "channels") navigate("channels");
}
window.navigateBack = navigateBack;
window.closeFullscreenStudySheet = () => {
  if (!sheet.open || !document.fullscreenElement?.classList.contains("watch-player-stage")) return false;
  closeSheet();
  return true;
};

let commentsSession, commentsReturn, discoveryCleanup;

function openSheet(title, kind, action, { rawTitle = false } = {}) {
  dictionaryController?.abort();
  if (sheet.open && sheet.dataset.kind === "dictionary") stopDictionarySpeech();
  if (sheet.open && sheet.dataset.kind === "comments" && ["dictionary", "analysis"].includes(kind)) {
    commentsReturn = { nodes: Array.from(sheet.children), scroll: sheet.querySelector(".result")?.scrollTop || 0 };
  }
  lookupEpoch++;
  resetSheetDrag();
  sheet.dataset.kind = kind;
  delete sheet.dataset.guided;
  sheet.style.removeProperty("--voice-guided-top");
  sheet.setAttribute("aria-label", rawTitle ? title : visibleLabel(title));
  sheet.removeAttribute("aria-describedby");
  const heading = node("header");
  const close = iconButton("close", visibleLabel("关闭"), closeSheet);
  const label = rawTitle ? contentNode("h1", title) : node("h1", title);
  const body = node("div", null, "result");
  if (isSubtitleSheet()) {
    const handle = node("div", null, "subtitle-sheet-handle");
    handle.setAttribute("aria-hidden", "true");
    close.classList.add("subtitle-sheet-close");
    heading.append(handle, label);
    if (action) heading.append(action);
    heading.append(close);
  } else {
    heading.append(close, label);
    if (action) heading.append(action);
  }
  sheet.replaceChildren(heading, body);
  if (!sheet.open) sheet.showModal();
  return body;
}

function closeSheet({ restoreComments = true } = {}) {
  dictionaryController?.abort();
  const returnFromComments = sheet.open && (sheet.dataset.kind === "comments" || Boolean(commentsReturn));
  if (sheet.open && sheet.dataset.kind === "practice-video") {
    window.pauseVideo();
    frame?.remove();
    frame = null;
  }
  discoveryCleanup?.();
  discoveryCleanup = null;
  lookupEpoch++;
  analysisController?.abort();
  analysisController = null;
  stopDictionarySpeech();
  audio?.pause();
  audio = undefined;
  for (const url of audioUrls) URL.revokeObjectURL(url);
  audioUrls = [];
  resetSheetDrag();
  if (restoreComments && commentsReturn && sheet.open) {
    const { nodes, scroll } = commentsReturn;
    commentsReturn = null;
    sheet.dataset.kind = "comments";
    sheet.setAttribute("aria-label", visibleLabel("评论"));
    sheet.replaceChildren(...nodes);
    sheet.querySelector(".result").scrollTop = scroll;
    sheet.querySelector(".subtitle-sheet-close")?.focus({ preventScroll: true });
    return;
  }
  commentsReturn = null;
  commentsSession?.controller.abort();
  commentsSession = null;
  if (sheet.open) sheet.close();
  if (returnFromComments && screen === "watch") followActiveCue();
}

sheet.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeSheet();
});

let sheetDrag;

function isSubtitleSheet() {
  return ["dictionary", "analysis", "comments"].includes(sheet.dataset.kind);
}

function isSideLookup() {
  return ["dictionary", "analysis"].includes(sheet.dataset.kind) &&
    document.documentElement.classList.contains("watch-fullscreen-active") &&
    matchMedia("(orientation: landscape)").matches;
}

function resetSheetDrag() {
  sheetDrag = null;
  sheet.classList.remove("sheet-dragging");
  sheet.style.removeProperty("--sheet-drag");
}

sheet.addEventListener("touchstart", (event) => {
  if (!sheet.open || !isSubtitleSheet() || event.touches.length !== 1) return;
  const side = isSideLookup();
  const body = event.target.closest(".result");
  if (!side && body?.scrollTop > 0) return;
  const touch = event.changedTouches[0];
  sheetDrag = { id: touch.identifier, x: touch.clientX, y: touch.clientY, offset: 0, side };
}, { passive: true });

sheet.addEventListener("touchmove", (event) => {
  if (!sheetDrag || event.touches.length !== 1) return resetSheetDrag();
  const touch = Array.from(event.changedTouches).find(({ identifier }) => identifier === sheetDrag.id);
  if (!touch) return;
  const dx = touch.clientX - sheetDrag.x;
  const dy = touch.clientY - sheetDrag.y;
  const distance = sheetDrag.side ? dx : dy;
  const cross = sheetDrag.side ? dy : dx;
  if (!sheetDrag.offset && (distance < -6 || Math.abs(cross) > Math.max(8, distance))) return resetSheetDrag();
  if (distance < 6 && !sheetDrag.offset) return;
  if (event.cancelable) event.preventDefault();
  sheetDrag.offset = Math.max(0, distance);
  sheet.classList.add("sheet-dragging");
  sheet.style.setProperty("--sheet-drag", sheetDrag.offset + "px");
}, { passive: false });

sheet.addEventListener("touchend", (event) => {
  if (!sheetDrag || !Array.from(event.changedTouches).some(({ identifier }) => identifier === sheetDrag.id)) return;
  const size = sheetDrag.side ? sheet.offsetWidth : sheet.offsetHeight;
  if (sheetDrag.offset >= Math.min(96, size * 0.25)) closeSheet();
  else resetSheetDrag();
});
sheet.addEventListener("touchcancel", resetSheetDrag);
sheet.addEventListener("click", (event) => {
  if (event.target !== sheet) return;
  const kind = sheet.dataset.kind;
  if (!isSubtitleSheet() && kind !== "study-confirm") return;
  const bounds = sheet.getBoundingClientRect();
  if (event.clientY < bounds.top || event.clientY > bounds.bottom || event.clientX < bounds.left || event.clientX > bounds.right) closeSheet();
});

function videoId(input) {
  const text = String(input ?? "").trim();
  if (code.test(text)) return text;
  const match = text.match(/https?:\/\/[^\s]+/u);
  if (!match) return "";
  try {
    const url = new URL(match[0]);
    const host = url.hostname.replace(/^www\.|^m\./, "");
    const id =
      host === "youtu.be"
        ? url.pathname.split("/")[1]
        : host === "youtube.com"
          ? url.searchParams.get("v") ||
            /^\/(?:shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[1]
          : "";
    return code.test(id || "") ? id : "";
  } catch {
    return "";
  }
}

function watch(id, title, channel = "", details = {}) {
  video?.ai?.reset();
  const savedMode = preferences.subtitleMode;
  const lesson = {
    ...details,
    id,
    title: title || "YouTube 视频",
    channel,
    cues: TubitlePanel.splitImportedCaptions(read("captions:" + id, [])),
    captionState: "loading",
    mode: ["bilingual", "source", "hidden"].includes(savedMode) ? savedMode : "bilingual",
    pdfRecords: new Map(),
  };
  video = lesson;
  navigate("watch");
  void loadWatchMetadata(lesson, Boolean(title));
}

async function loadWatchMetadata(lesson, hasTitle) {
  try {
    if (!hasTitle) {
      const entry = await discoveryRequest("video", { id: lesson.id });
      if (screen !== "watch" || video !== lesson) return;
      Object.assign(lesson, entry);
      lesson.paintMetadata();
    }
    if (!channelCode.test(lesson.channelId || "")) return;
    const savedChannel = channels.find((channel) => channel.id === lesson.channelId);
    const logo = savedChannel?.avatar || (await discoveryRequest("channel", {
      channel: lesson.channelId,
      view: "summary",
    })).avatar;
    if (screen === "watch" && video === lesson && logo) lesson.paintChannelLogo(logo);
  } catch { /* Keep the available video details when discovery fails. */ }
}

window.receiveSharedVideo = (text) => {
  if (document.body.classList.contains("auth-active")) {
    pendingSharedVideo = text;
    return;
  }
  const id = videoId(text);
  if (id) watch(id, undefined, undefined, { autoplay: Boolean(ios) });
  else toast("未找到 YouTube 视频链接");
};

const channelCode = /^UC[A-Za-z0-9_-]{22}$/;
const feedFreshness = 30 * 60 * 1000;

function discoveryRequest(endpoint, params, options) {
  return json("youtube-" + endpoint + "?" + new URLSearchParams(params), options);
}

function findChannelReference(value) {
  if (channelCode.test(value) || /^@[\p{L}\p{M}\p{N}_.-]+$/u.test(value))
    return value;
  try {
    const url = new URL(value);
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) return "";
    const [, head, id] = url.pathname.split("/");
    if (head?.startsWith("@")) return decodeURIComponent(head);
    if (head === "channel" && channelCode.test(id || "")) return id;
    if (head === "user" && id) return decodeURIComponent(id);
  } catch { /* Plain words are search queries. */ }
  return "";
}

function formatDuration(duration) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration || "");
  if (!match) return "";
  const [, hours, minutes, seconds] = match;
  const tail = String(Number(seconds || 0)).padStart(2, "0");
  const minute = String(Number(minutes || 0));
  return hours ? hours + ":" + minute.padStart(2, "0") + ":" + tail : minute + ":" + tail;
}

function avatar(channel) {
  const face = node("span", null, "avatar");
  if (channel.avatar) {
    const img = node("img");
    img.alt = "";
    img.loading = "lazy";
    img.src = channel.avatar;
    face.append(img);
  } else face.textContent = channel.title.slice(0, 2).toLocaleUpperCase();
  return face;
}

function videoCard(entry) {
  const control = button("", () => watch(entry.id, entry.title, entry.channel, {
    ...entry, autoplay: true,
  }), "video-card");
  const cover = node("span", null, "video-cover");
  const img = node("img", null, "thumbnail");
  img.src = entry.thumbnail || "https://i.ytimg.com/vi/" + entry.id + "/hqdefault.jpg";
  img.alt = "";
  img.loading = "lazy";
  cover.append(img);
  const duration = formatDuration(entry.duration);
  if (duration) cover.append(node("span", duration, "duration"));
  const byline = node("span", null, "video-byline");
  const channel = channels.find((item) => item.id === entry.channelId || item.title === entry.channel);
  if (channel) byline.append(avatar(channel));
  byline.append(contentNode("span", entry.channel));
  control.append(cover, contentNode("strong", entry.title), byline);
  return control;
}

let selectedChannel = "";
let discoverySearch = null;
const channelSubscriptionsPath = "/api/learning/channels";
let channelLoad;
let channelChange = 0;

function cacheChannels() {
  if (account) write("channels:" + account.userId, channels);
}

function channelSubscription(channel) {
  const avatar = channel.avatar || channel.thumbnail || "";
  return {
    id: channel.id,
    title: String(channel.title || channel.id).slice(0, 300),
    avatar: /^https:\/\/[^\s]+$/.test(avatar) && avatar.length <= 2048 ? avatar : "",
  };
}

function channelSyncRequest(owner, method, entries, id) {
  return json(channelSubscriptionsPath + (id ? "?" + new URLSearchParams({ id }) : ""), {
    method,
    cache: "no-store",
    headers: { "X-Tubitle-Account": owner, ...(entries ? { "Content-Type": "application/json" } : {}) },
    ...(entries ? { body: JSON.stringify(entries.map(channelSubscription)) } : {}),
  });
}

function loadChannelSubscriptions(owner) {
  if (channelLoad?.owner === owner) return channelLoad.task;
  const revision = channelChange;
  const task = (async () => {
    const legacyOwner = read("channelLegacyOwner", "");
    const legacy = !legacyOwner || legacyOwner === owner
      ? read("channels", []).filter((channel) => channelCode.test(channel.id)) : [];
    if (legacy.length && (legacyOwner || write("channelLegacyOwner", owner))) {
      for (let start = 0; start < legacy.length; start += 100) {
        if (account?.userId !== owner) return;
        if (start) await new Promise((resolve) => setTimeout(resolve, 175));
        if (account?.userId !== owner) return;
        await channelSyncRequest(owner, "POST", legacy.slice(start, start + 100));
      }
      if (account?.userId === owner) {
        cacheChannels();
        write("channels", []);
      }
    }
    if (account?.userId !== owner) return;
    const remote = await channelSyncRequest(owner, "GET");
    if (account?.userId !== owner || channelChange !== revision) return;
    const cached = new Map([...legacy, ...channels].map((channel) => [channel.id, channel]));
    channels = remote.map((channel) => ({ videos: [], ...cached.get(channel.id), ...channel }));
    cacheChannels();
  })().finally(() => {
    if (channelLoad?.task === task) channelLoad = undefined;
  });
  channelLoad = { owner, task };
  return task;
}

function renderChannels() {
  renderHeader("Tubitle", false);
  main.classList.add("subscriptions");
  const rail = node("div", null, "channel-list");
  const notice = node("p", "", "muted discovery-notice");
  notice.setAttribute("role", "status");
  const feed = node("section", null, "feed");
  const pager = button("加载更多", async () => {
    const selected = selectedChannel;
    const current = channels.find((item) => item.id === selected);
    if (!current?.nextPage) return;
    pager.disabled = true;
    try {
      const data = await discoveryRequest("channel", { channel: selected, page: current.nextPage });
      if (view !== epoch || selected !== selectedChannel) return;
      const ids = new Set(current.videos.map((video) => video.id));
      const merged = { ...current, videos: [...current.videos, ...data.videos.filter((video) => !ids.has(video.id))], nextPage: data.nextPage };
      channels = channels.map((item) => item.id === selected ? merged : item);
      cacheChannels();
      paint();
    } catch (error) {
      if (view === epoch && selected === selectedChannel) notice.textContent = visibleLabel(error.message);
    } finally {
      pager.disabled = false;
    }
  }, "more-results");
  const view = epoch;
  const statusTools = node("div", null, "channel-actions");
  main.append(node("h2", "订阅", "subscription-title"), rail, statusTools, notice, feed, pager);

  function paint() {
    rail.replaceChildren();
    statusTools.replaceChildren();
    if (selectedChannel) {
      const all = button("全部", () => reload(""), "quiet");
      const unfollow = button("取消关注", async () => {
        const id = selectedChannel;
        const owner = account?.userId;
        if (!owner) return showAuth({ fromApp: true });
        unfollow.disabled = true;
        try {
          if (channelLoad?.owner === owner) await channelLoad.task;
          if (account?.userId !== owner) return;
          await channelSyncRequest(owner, "DELETE", null, id);
          if (account?.userId !== owner) return;
          channelChange++;
          channels = channels.filter((item) => item.id !== id);
          cacheChannels();
          if (view === epoch) void reload(selectedChannel === id ? "" : selectedChannel);
        } catch {
          if (view === epoch) toast("请求失败");
        } finally {
          unfollow.disabled = false;
        }
      }, "quiet");
      statusTools.append(all, unfollow);
    }
    for (const channel of channels) {
      const control = button("", () => reload(channel.id), "channel-avatar");
      control.append(avatar(channel), contentNode("span", channel.title, "channel-label"));
      control.setAttribute("aria-pressed", String(selectedChannel === channel.id));
      rail.append(control);
    }
    const add = button("", () => openDiscovery("channel"), "channel-avatar");
    const addIcon = node("span", null, "avatar add-channel");
    addIcon.append(icon("plus"));
    add.append(addIcon);
    add.setAttribute("aria-label", visibleLabel("查找并关注频道"));
    rail.append(add);
    const displayed = channels.filter((channel) => !selectedChannel || channel.id === selectedChannel);
    const videos = [...new Map(displayed.flatMap((channel) => channel.videos || []).map((item) => [item.id, item])).values()]
      .sort((a, b) => (Number(b.published) || Date.parse(b.published) || 0) - (Number(a.published) || Date.parse(a.published) || 0));
    feed.replaceChildren(...videos.map(videoCard));
    if (!videos.length) feed.append(node("p", channels.length ? "暂无可显示的视频" : "关注频道后，这里会显示最新视频。", "message"));
    pager.hidden = !selectedChannel || !displayed[0]?.nextPage;
  }

  let generation = 0;
  async function reload(selected) {
    const previous = ++generation;
    selectedChannel = selected;
    paint();
    notice.textContent = "";
    const stale = channels.filter((item) => (!selected || selected === item.id) && now() - (item.refreshedAt || 0) >= feedFreshness);
    if (!stale.length) return;
    if (!stale.some((channel) => channel.videos?.length)) notice.textContent = visibleLabel("正在刷新频道视频…");
    let failed = "";
    // Read channels sequentially so a large subscription list does not flood the API.
    for (const channel of stale) {
      if (view !== epoch || generation !== previous) return;
      try {
        const next = await discoveryRequest("channel", { channel: channel.id });
        if (view !== epoch || generation !== previous) return;
        channels = channels.map((item) => item.id === next.id ? { ...next, refreshedAt: now() } : item);
      } catch (error) {
        failed = error.message;
        if (error.status === 503) break;
      }
    }
    if (view !== epoch || generation !== previous) return;
    cacheChannels();
    paint();
    notice.textContent = failed ? localizedError(failed, "请求失败") : "";
  }

  discoverySearch = openDiscovery;
  const discoveryCurated = [
    { handle: "@AllEarsEnglish", title: "All Ears English", desc: "美式口语与地道日常表达", color: "#d97706", initials: "AEE" },
    { handle: "@bbclearningenglish", title: "BBC Learning English", desc: "6 Minute English · 经典英式听力", color: "#dc2626", initials: "BBC" },
    { handle: "@SpeakEnglishWithVanessa", title: "Speak English With Vanessa", desc: "慢速自然对话与场景词汇", color: "#7c3aed", initials: "SEV" },
    { handle: "@TEDEd", title: "TED-Ed", desc: "5 分钟科普动画 · 精听首选", color: "#e11d48", initials: "TED" },
    { handle: "@kurzgesagt", title: "Kurzgesagt – In a Nutshell", desc: "高质量科学动画与地道旁白", color: "#2563eb", initials: "KZ" },
  ];

  function openDiscovery(initialType = "video") {
    const body = openSheet("搜索 YouTube", "discovery");
    const topHeader = node("div", null, "discovery-header");
    const form = node("form", null, "discovery-search-row");
    const backBtn = iconButton("back", "返回", closeSheet);
    const pill = node("div", null, "discovery-pill");
    pill.append(icon("search"));
    const input = node("input");
    input.type = "search";
    input.maxLength = 200;
    input.autocomplete = "off";
    input.placeholder = visibleLabel("搜索频道、视频或粘贴链接");
    input.setAttribute("aria-label", input.placeholder);
    const clearBtn = button("", () => {
      input.value = "";
      submitted = "";
      generation++;
      clearTimeout(suggestTimer);
      renderEmpty();
      input.focus();
    }, "discovery-clear");
    clearBtn.setAttribute("aria-label", visibleLabel("清除"));
    clearBtn.append(icon("close"));
    clearBtn.hidden = true;
    pill.append(input, clearBtn);

    const searchBtn = node("button", "搜索", "discovery-submit");
    searchBtn.type = "submit";
    form.append(backBtn, pill, searchBtn);

    const filters = node("div", null, "discovery-seg");
    filters.setAttribute("role", "tablist");
    topHeader.append(form, filters);

    const scrollArea = node("div", null, "discovery-body");
    const state = node("p", "", "discovery-state");
    state.setAttribute("role", "status");
    const stage = node("div", null, "discovery-stage");
    scrollArea.append(state, stage);
    body.append(topHeader, scrollArea);

    let type = initialType === "channel" ? "channel" : "video";
    let submitted = "";
    let generation = 0;
    let composing = false;
    let suggestTimer = 0;
    const cache = new Map();
    const suggestCache = new Map();
    let recent = read("discoveryRecent", []);
    if (!Array.isArray(recent)) recent = [];

    function saveRecent(term) {
      const clean = String(term || "").trim();
      if (!clean || /^https?:\/\//i.test(clean) || videoId(clean) || findChannelReference(clean)) return;
      recent = [clean, ...recent.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      write("discoveryRecent", recent);
    }

    discoveryCleanup = () => {
      generation++;
      clearTimeout(suggestTimer);
    };

    const follow = (channel) => {
      const isFollowed = () => channels.some((item) => item.id === channel.id);
      const btn = button(isFollowed() ? "已关注" : "关注", async (event) => {
        event.stopPropagation();
        const control = event.currentTarget;
        if (isFollowed()) return;
        const owner = account?.userId;
        if (!owner) return showAuth({ fromApp: true });
        control.disabled = true;
        try {
          if (channelLoad?.owner === owner) await channelLoad.task;
          if (account?.userId !== owner) return;
          await channelSyncRequest(owner, "POST", [channel]);
          if (account?.userId !== owner) return;
          channelChange++;
          if (!isFollowed())
            channels = [{ ...channelSubscription(channel), videos: [] }, ...channels];
          cacheChannels();
          control.textContent = visibleLabel("已关注");
          control.className = "discovery-follow following";
          if (view === epoch) await reload(channel.id);
        } catch {
          control.disabled = false;
          if (view === epoch) toast("请求失败");
        }
      }, isFollowed() ? "discovery-follow following" : "discovery-follow");
      return btn;
    };

    const followCurated = (item) => {
      const findExisting = () => channels.find((c) => c.title?.toLowerCase() === item.title.toLowerCase());
      const already = Boolean(findExisting());
      const btn = button(already ? "已关注" : "关注", async (event) => {
        event.stopPropagation();
        const control = event.currentTarget;
        if (findExisting()) return;
        const owner = account?.userId;
        if (!owner) return showAuth({ fromApp: true });
        control.disabled = true;
        try {
          const resolved = await discoveryRequest("channel", { channel: item.handle, view: "summary" });
          if (channelLoad?.owner === owner) await channelLoad.task;
          if (account?.userId !== owner) return;
          await channelSyncRequest(owner, "POST", [resolved]);
          if (account?.userId !== owner) return;
          channelChange++;
          if (!channels.some((c) => c.id === resolved.id))
            channels = [{ ...channelSubscription(resolved), videos: [] }, ...channels];
          cacheChannels();
          control.textContent = visibleLabel("已关注");
          control.className = "discovery-follow following";
          if (view === epoch) await reload(resolved.id);
        } catch {
          control.disabled = false;
          if (view === epoch) toast("请求失败");
        }
      }, already ? "discovery-follow following" : "discovery-follow");
      return btn;
    };

    function curatedRow(item, showTag = false) {
      const row = node("div", null, "discovery-ch-row");
      const av = node("span", item.initials, "discovery-ch-badge");
      av.style.background = item.color;
      const meta = node("div", null, "discovery-ch-meta");
      const nameRow = node("div", null, "discovery-ch-name");
      nameRow.append(contentNode("span", item.title));
      if (showTag) nameRow.append(node("span", "频道", "discovery-ch-tag"));
      meta.append(nameRow, node("div", item.desc, "discovery-ch-sub"));
      row.append(av, meta, followCurated(item));
      row.addEventListener("click", () => {
        input.value = item.title;
        submitted = item.title;
        type = "channel";
        syncTabButtons();
        void run(item.handle);
      });
      return row;
    }

    function channelResult(channel, showTag = false) {
      const row = node("div", null, "discovery-ch-row");
      const meta = node("div", null, "discovery-ch-meta");
      const nameRow = node("div", null, "discovery-ch-name");
      nameRow.append(contentNode("span", channel.title));
      if (showTag) nameRow.append(node("span", "频道", "discovery-ch-tag"));
      meta.append(nameRow);
      if (channel.handle) meta.append(contentNode("div", channel.handle, "discovery-ch-sub"));
      row.append(avatar(channel), meta, follow(channel));
      row.addEventListener("click", () => {
        if (channels.some((c) => c.id === channel.id)) {
          selectedChannel = channel.id;
          closeSheet();
          paint();
        } else {
          input.value = channel.title;
          type = "video";
          syncTabButtons();
          submitted = channel.title;
          void run(channel.title);
        }
      });
      return row;
    }

    function discoveryVideoRow(entry) {
      const card = button("", () => watch(entry.id, entry.title, entry.channel, { ...entry, autoplay: true }), "discovery-video-card");
      const thumbWrap = node("span", null, "discovery-video-thumb");
      const img = node("img");
      img.src = entry.thumbnail || "https://i.ytimg.com/vi/" + entry.id + "/hqdefault.jpg";
      img.alt = "";
      img.loading = "lazy";
      thumbWrap.append(img);
      const dur = formatDuration(entry.duration);
      if (dur) thumbWrap.append(node("span", dur, "discovery-video-dur"));
      const info = node("span", null, "discovery-video-info");
      info.append(contentNode("strong", entry.title, "discovery-video-title"));
      if (entry.channel) info.append(contentNode("span", entry.channel, "discovery-video-meta"));
      card.append(thumbWrap, info);
      return card;
    }

    function highlightText(text, query) {
      const wrap = node("span", null, "discovery-sugg-text");
      const lowerText = text.toLowerCase();
      const lowerQuery = query.toLowerCase();
      const idx = lowerQuery ? lowerText.indexOf(lowerQuery) : -1;
      if (idx === -1) {
        wrap.textContent = text;
        return wrap;
      }
      if (idx > 0) wrap.append(document.createTextNode(text.slice(0, idx)));
      const mark = node("mark");
      mark.textContent = text.slice(idx, idx + query.length);
      wrap.append(mark);
      if (idx + query.length < text.length) wrap.append(document.createTextNode(text.slice(idx + query.length)));
      return wrap;
    }

    function renderEmpty() {
      clearBtn.hidden = true;
      state.textContent = "";
      stage.replaceChildren();

      if (recent.length) {
        const recSec = node("section", null, "discovery-section");
        const head = node("div", null, "discovery-sec-head");
        head.append(node("h3", "最近搜索"), button("清空", () => {
          recent = [];
          write("discoveryRecent", []);
          renderEmpty();
        }, "discovery-sec-action"));
        const chips = node("div", null, "discovery-chips");
        for (const term of recent) {
          const chip = button("", () => {
            input.value = term;
            submitted = term;
            saveRecent(term);
            input.blur();
            void run(term);
          }, "discovery-chip");
          chip.append(icon("history"), contentNode("span", term));
          chips.append(chip);
        }
        recSec.append(head, chips);
        stage.append(recSec);
      }

      const hint = node("div", null, "discovery-paste-hint");
      hint.append(icon("link"), node("span", "也可直接粘贴 YouTube 视频或频道链接快速打开"));
      stage.append(hint);

      const curSec = node("section", null, "discovery-section");
      const curHead = node("div", null, "discovery-sec-head");
      curHead.append(node("h3", "热门学语言频道"));
      const curCard = node("div", null, "discovery-card");
      for (const item of discoveryCurated) curCard.append(curatedRow(item, false));
      curSec.append(curHead, curCard);
      stage.append(curSec);
    }

    function renderSuggestions(query, remoteQueries) {
      state.textContent = "";
      stage.replaceChildren();
      const lower = query.toLowerCase();

      const directChannels = [];
      const seenTitles = new Set();
      for (const ch of channels) {
        if (ch.title?.toLowerCase().includes(lower)) {
          directChannels.push({ kind: "live", data: ch });
          seenTitles.add(ch.title.toLowerCase());
        }
      }
      for (const cur of discoveryCurated) {
        if (!seenTitles.has(cur.title.toLowerCase()) &&
            (cur.title.toLowerCase().includes(lower) || cur.handle.toLowerCase().includes(lower))) {
          directChannels.push({ kind: "curated", data: cur });
          seenTitles.add(cur.title.toLowerCase());
        }
      }
      if (directChannels.length) {
        const chSec = node("section", null, "discovery-section");
        const chHead = node("div", null, "discovery-sec-head");
        chHead.append(node("h3", "相关频道直达"));
        const chCard = node("div", null, "discovery-card");
        for (const entry of directChannels.slice(0, 2)) {
          chCard.append(entry.kind === "live" ? channelResult(entry.data, true) : curatedRow(entry.data, true));
        }
        chSec.append(chHead, chCard);
        stage.append(chSec);
      }

      const list = [];
      const seenQ = new Set();
      const addQuery = (text) => {
        const clean = String(text || "").trim();
        const key = clean.toLowerCase();
        if (!clean || seenQ.has(key)) return;
        seenQ.add(key);
        list.push(clean);
      };
      for (const r of recent) {
        if (r.toLowerCase().includes(lower)) addQuery(r);
      }
      for (const s of remoteQueries || []) addQuery(s);
      if (!list.length) addQuery(query);

      const suggSec = node("section", null, "discovery-section");
      const suggHead = node("div", null, "discovery-sec-head");
      suggHead.append(node("h3", "搜索联想"));
      const suggCard = node("div", null, "discovery-card");
      for (const text of list.slice(0, 7)) {
        const row = node("div", null, "discovery-sugg-row");
        const mainBtn = button("", () => {
          input.value = text;
          submitted = text;
          saveRecent(text);
          input.blur();
          void run(text);
        }, "discovery-sugg-main");
        mainBtn.append(icon("search"), highlightText(text, query));
        const fillBtn = button("", (event) => {
          event.stopPropagation();
          input.value = text;
          input.focus();
          suggest();
        }, "discovery-sugg-fill");
        fillBtn.setAttribute("aria-label", visibleLabel("填入搜索框"));
        fillBtn.append(icon("arrowUpLeft"));
        row.append(mainBtn, fillBtn);
        suggCard.append(row);
      }
      suggSec.append(suggHead, suggCard);
      stage.append(suggSec);
    }

    function suggest() {
      clearTimeout(suggestTimer);
      const query = input.value.trim();
      clearBtn.hidden = !query;
      generation++;
      submitted = "";
      if (composing) return;
      if (!query) {
        renderEmpty();
        return;
      }
      if (videoId(query) || findChannelReference(query) || /^https?:\/\//i.test(query)) {
        state.textContent = "";
        const banner = button("", () => {
          submitted = query;
          input.blur();
          void run(query);
        }, "discovery-url-banner");
        const ic = node("span", null, "discovery-url-ic");
        ic.append(icon("play"));
        const copy = node("span", null, "discovery-url-copy");
        copy.append(node("strong", "识别到 YouTube 链接 · 点击直接打开"), contentNode("span", query));
        banner.append(ic, copy);
        stage.replaceChildren(banner);
        return;
      }
      if (query.length > 120) return;

      const cacheKey = query.toLowerCase();
      const cached = suggestCache.get(cacheKey);
      renderSuggestions(query, cached || []);
      if (cached) return;

      const current = generation;
      suggestTimer = setTimeout(async () => {
        try {
          const res = await discoveryRequest("suggest", { q: query });
          const items = Array.isArray(res?.items) ? res.items : [];
          if (suggestCache.size >= 40) suggestCache.delete(suggestCache.keys().next().value);
          suggestCache.set(cacheKey, items);
          if (sheet.open && body.isConnected && current === generation && input.value.trim() === query) {
            renderSuggestions(query, items);
          }
        } catch {
          // Keep local suggestions silently on network errors.
        }
      }, 150);
    }

    function syncTabButtons() {
      for (const control of filters.children) {
        const active = control.dataset.type === type;
        control.classList.toggle("active", active);
        control.setAttribute("aria-selected", String(active));
      }
    }

    const setType = (value) => {
      if (type === value) return;
      type = value;
      syncTabButtons();
      if (submitted) void run(submitted);
      else if (input.value.trim()) suggest();
    };

    for (const [value, label] of [["video", "视频"], ["channel", "频道"]]) {
      const control = button(label, () => setType(value), value === type ? "discovery-seg-btn active" : "discovery-seg-btn");
      control.dataset.type = value;
      control.setAttribute("role", "tab");
      control.setAttribute("aria-selected", String(value === type));
      filters.append(control);
    }

    input.addEventListener("compositionstart", () => { composing = true; clearTimeout(suggestTimer); });
    input.addEventListener("compositionend", () => { composing = false; suggest(); });
    input.addEventListener("input", suggest);

    async function run(value, page = "") {
      clearTimeout(suggestTimer);
      const current = ++generation;
      const id = videoId(value);
      const reference = findChannelReference(value);
      const stillCurrent = () => sheet.open && body.isConnected && current === generation;
      if (!page) stage.replaceChildren();
      state.textContent = visibleLabel("正在搜索…");
      try {
        if (id) {
          if (stillCurrent()) watch(id, undefined, undefined, { autoplay: Boolean(ios) });
          return;
        }
        if (!reference && /^https?:\/\//i.test(value)) throw new Error("请输入 YouTube 频道或视频链接");
        if (!reference && value.length > 120) throw new Error("搜索词最多 120 个字符");
        const cacheKey = type + ":" + value.toLocaleLowerCase(preferences.uiLanguage);
        const cached = !reference && !page ? cache.get(cacheKey) : null;
        const data = reference
          ? { items: [await discoveryRequest("channel", { channel: reference, view: "summary" })] }
          : cached || await discoveryRequest("search", { q: value, type, ...(page ? { page } : {}) });
        if (!reference && !page && !cached) {
          if (cache.size >= 16) cache.delete(cache.keys().next().value);
          cache.set(cacheKey, data);
        }
        if (!stillCurrent()) return;
        state.textContent = visibleLabel(data.items.length ? "" : page ? "没有更多结果" : "未找到匹配结果");
        stage.querySelector(".more-results")?.remove();
        const isChannelMode = Boolean(reference) || type === "channel";
        let container = stage.querySelector(isChannelMode ? ".discovery-card" : ".discovery-video-list");
        if (!container && data.items.length) {
          container = node("div", null, isChannelMode ? "discovery-card" : "discovery-video-list");
          stage.append(container);
        }
        if (container) {
          container.append(...data.items.map((item) => isChannelMode ? channelResult(item) : discoveryVideoRow(item)));
        }
        if (data.nextPage) stage.append(button("加载更多", (event) => {
          event.currentTarget.disabled = true;
          void run(value, data.nextPage);
        }, "more-results"));
      } catch (error) {
        if (stillCurrent()) {
          state.textContent = visibleLabel(error.message);
          const more = stage.querySelector(".more-results");
          if (more) more.disabled = false;
        }
      }
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = input.value.trim();
      if (!submitted) return;
      saveRecent(submitted);
      input.blur();
      void run(submitted);
    });

    renderEmpty();
    input.focus();
  }
  const owner = account?.userId;
  paint();
  if (owner) void loadChannelSubscriptions(owner).then(() => {
    if (view === epoch) void reload(channels.some((item) => item.id === selectedChannel) ? selectedChannel : "");
  }).catch(() => {
    if (view !== epoch) return;
    notice.replaceChildren(node("span", "请求失败"), button("重试", () => navigate("channels"), "quiet"));
  });
}

function mountPlayer(id, seconds = 0, autoplay = false, appFullscreen = false, clipEnd) {
  clearTimeout(playerBackTimer);
  clearTimeout(autoplayRetry);
  playerBack = null;
  playerBackUntil = 0;
  playing = false;
  lastPlaybackSample = undefined;
  heardCues.clear();
  detailTransport = null;
  watchTransport = null;
  activeCue = -1;
  playbackSeconds = seconds;
  frame = null;
  if (!code.test(id || "")) return node("p", "没有可播放的视频来源", "message");
  frame = node("iframe", null, "player");
  const params = new URLSearchParams({ v: id, t: String(seconds), hl: preferences.uiLanguage,
    ...(appFullscreen ? { fs: "0" } : {}),
    ...(clipEnd === undefined ? {} : { end: String(clipEnd) }),
    ...(ios && autoplay && !document.hidden ? { autoplay: "1" } : {}),
  });
  if (ios?.bundled) {
    const player = frame;
    void ios.playerHTML(params).then((html) => {
      if (frame === player) player.srcdoc = html;
    }).catch(() => {
      if (frame === player) toast("无法加载播放器");
    });
  } else {
    frame.src = playerOrigin + (ios ? "/_ios/player.html?" : "/player.html?") + params;
  }
  frame.title = visibleLabel("YouTube 视频");
  frame.allow = appFullscreen ? "autoplay; encrypted-media; picture-in-picture"
    : "autoplay; fullscreen; encrypted-media; picture-in-picture";
  frame.allowFullscreen = !appFullscreen;
  if (autoplay) {
    frame.dataset.autoplay = "true";
    frame.dataset.start = String(seconds);
  }
  return frame;
}

function addPlayerBack(area, label = "返回") {
  playerBack = iconButton("back", label, navigateBack);
  playerBack.classList.add("player-back");
  area.append(playerBack);
}

function updatePlayerBack() {
  clearTimeout(playerBackTimer);
  if (!playerBack?.isConnected) return;
  const remaining = playerBackUntil - performance.now();
  playerBack.hidden = playing && remaining <= 0;
  if (playing && remaining > 0) playerBackTimer = setTimeout(updatePlayerBack, remaining + 1);
}

window.onNativePlayerTap = (x, y) => {
  if (!frame?.isConnected || !playerBack?.isConnected) return;
  const viewport = window.visualViewport;
  const target = document.elementFromPoint(x * (viewport?.width || innerWidth), y * (viewport?.height || innerHeight));
  if (target !== frame) return;
  playerBackUntil = performance.now() + 2500;
  updatePlayerBack();
};

function playerMessage(message) {
  frame?.contentWindow?.postMessage(message, playerOrigin);
}

window.pauseVideo = () => {
  clearTimeout(autoplayRetry);
  if (frame) delete frame.dataset.autoplay;
  playerMessage({ type: "pause" });
};

function startRequestedPlayback() {
  if (!frame?.dataset.autoplay || !frame.dataset.playerReady) return;
  if (document.hidden && (ios || frame.dataset.listeningClip)) return;
  const target = frame;
  delete target.dataset.autoplay;
  if (document.hidden || playing) return;
  if (target.dataset.listeningClip) target.dataset.clipRequested = "true";
  const command = target.dataset.listeningClip ? { type: "replay-clip" }
    : screen === "detail" || sheet.open && sheet.dataset.kind === "practice-video"
    ? { type: "seek", seconds: Number(target.dataset.start) || 0, play: true }
    : { type: "play" };
  playerMessage(command);
  if (ios && !target.dataset.listeningClip) {
    autoplayRetry = setTimeout(() => {
      if (frame === target && target.isConnected && !playing && !document.hidden) playerMessage(command);
    }, 1800);
  }
}

document.addEventListener("visibilitychange", () => {
  if (ios || frame?.dataset.listeningClip) startRequestedPlayback();
});

window.addEventListener("message", (event) => {
  if (
    !frame ||
    event.source !== frame.contentWindow ||
    event.origin !== playerOrigin
  )
    return;
  const data = event.data;
  if (data?.type === "ready") {
    detailTransport?.ready(data);
    watchTransport?.ready?.(data);
    frame.dataset.playerReady = "true";
    if (screen === "watch") syncPlayerCaptions();
    startRequestedPlayback();
  }
  if (data?.type === "autoplay-blocked" && frame.dataset.listeningClip) {
    clearTimeout(autoplayRetry);
    detailTransport?.autoplayBlocked?.();
  } else if (data?.type === "autoplay-blocked" && ios) {
    clearTimeout(autoplayRetry);
    if (!document.hidden) toast("请点视频上的播放按钮继续");
  }
  if (data?.type === "error") {
    clearTimeout(autoplayRetry);
    const status = sheet.open && sheet.dataset.kind === "practice-video" && sheet.querySelector(".practice-video-status");
    if (frame.dataset.listeningClip) detailTransport?.error?.();
    else if (status) status.textContent = visibleLabel("没有可播放的视频来源");
    else toast("此视频无法在 App 内播放，可在 YouTube 打开");
  }
  if (data?.type === "state") {
    playing = data.playing === true;
    if (playing) clearTimeout(autoplayRetry);
    detailTransport?.state(data);
    watchTransport?.state?.(data);
    updatePlayerBack();
  }
  if (data?.type === "rate") {
    detailTransport?.updateRate?.(data.rate);
    watchTransport?.updateRate?.(data.rate);
  }
  if (data?.type === "time") {
    if (Number.isFinite(data.seconds)) playbackSeconds = data.seconds;
    detailTransport?.time?.(data);
    watchTransport?.time?.(data);
    recordPlayback(data);
    if (screen === "watch" && video) {
      const playerCaptions = data.captions === true;
      const changed = video.playerCaptions !== playerCaptions;
      video.playerCaptions = playerCaptions;
      if (video.cues.length) {
        updateCue(data.seconds);
        if (changed) renderVideoSubtitles();
      }
    }
  }
});

function formatTime(seconds) {
  const time = Math.floor(Number(seconds) || 0);
  return Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0");
}

function parseCaptions(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split("\n");
  const cues = [];
  const time = /^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})/;
  const seconds = (match) =>
    Number(match[1] || 0) * 3600 +
    Number(match[2]) * 60 +
    Number(match[3]) +
    Number(match[4]) / 1000;
  for (let index = 0; index < lines.length; index++) {
    const [a, b] = lines[index].split(/\s+-->\s+/);
    const from = time.exec(a);
    const to = time.exec(b || "");
    if (!from || !to) continue;
    const parts = [];
    while (lines[index + 1]?.trim() && !lines[index + 1].includes("-->")) {
      if (/^\d+$/.test(lines[index + 1]) && lines[index + 2]?.includes("-->"))
        break;
      parts.push(lines[++index].trim().replace(/<[^>]*>/g, ""));
    }
    if (parts.length && seconds(to) > seconds(from))
      cues.push({
        start: seconds(from),
        end: seconds(to),
        text: parts.join(" "),
      });
  }
  return TubitlePanel.splitImportedCaptions(cues);
}

function syncPlayerCaptions() {
  if (frame?.dataset.playerReady && video?.cues.length)
    playerMessage({ type: "caption-overlay", active: true });
}

let captionDatabase;
function captionCache(key, value) {
  captionDatabase ||= new Promise((resolve) => {
    if (!window.indexedDB) return resolve(null);
    const request = indexedDB.open("tubitle-captions", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("originals");
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => resolve(null);
  }).catch(() => null);
  return captionDatabase.then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      const transaction = db.transaction("originals", value ? "readwrite" : "readonly");
      const store = transaction.objectStore("originals");
      const request = value ? store.put(value, key) : store.get(key);
      transaction.oncomplete = () => resolve(value ? null : request.result);
      transaction.onabort = transaction.onerror = () => resolve(null);
    });
  }).catch(() => null);
}

async function requestAutomaticCaptions(lesson) {
  const request = crypto.randomUUID();
  const params = new URLSearchParams({ video: lesson.id, language: preferences.source });
  const key = params.toString();
  lesson.captionRequest = request;
  lesson.captionCacheKey = key;
  lesson.captionState = "loading";
  renderCues();
  const current = () => screen === "watch" && video === lesson && lesson.captionRequest === request;
  const saved = await captionCache(key);
  if (!current()) return;
  if (saved?.cues?.length) {
    lesson.cues = saved.cues;
    lesson.sourceLanguage = saved.language;
    lesson.captionState = "ready";
    activeCue = -1;
    renderCues();
    updateCue(playbackSeconds);
  }
  if (account) {
    try {
      if (await reuseWatchAi(lesson, current)) return;
    } catch { /* Keep the local transcript available if the saved task cannot be reached. */ }
  }
  if (!current()) return;
  if (saved?.cues?.length) {
    applyImportedCaptions(lesson, saved.cues, saved.language);
    return;
  }
  try {
    if (ios) {
      const result = await json("youtube-captions-reader?" + key);
      window.receiveYouTubeCaptions(request, JSON.stringify(result));
      return;
    }
    await json(
      "youtube-captions?" +
        new URLSearchParams({
          video: lesson.id,
          language: params.get("language"),
          request,
        }),
    );
  } catch {
    if (
      screen === "watch" &&
      video === lesson &&
      lesson.captionRequest === request
    ) {
      lesson.captionRequest = null;
      lesson.captionState = "unavailable";
      renderCues();
      toast("暂无字幕");
    }
  }
}

window.receiveYouTubeCaptions = (request, payload) => {
  if (screen !== "watch" || request !== video?.captionRequest) return;
  const result = JSON.parse(payload);
  video.captionRequest = null;
  if (result.error || !Array.isArray(result.cues) || !result.cues.length) {
    video.captionState = "unavailable";
    renderCues();
    toast("暂无字幕");
    return;
  }
  void captionCache(video.captionCacheKey, { language: result.language, cues: result.cues });
  applyImportedCaptions(video, result.cues, result.language);
};

function watchStage(lesson, stage, area, overlay, surface, actions) {
  const notice = $("notice");
  const noticeHome = notice.parentElement;
  let fallback = false;
  let disposed = false;
  let requestPending = false;
  let nativeFullscreen = false;
  const expanded = () => fallback || document.fullscreenElement === stage;
  const fullscreen = iconButton("fullscreen", visibleLabel("全屏"), () => {
    if (lesson.exitFullscreen()) return;
    if (requestPending) return;
    if (ios || !stage.requestFullscreen) {
      fallback = true;
      updateFullscreen();
      return;
    }
    requestPending = true;
    stage.requestFullscreen().catch(() => {
      if (!disposed) {
        fallback = true;
        updateFullscreen();
      }
    }).finally(() => { requestPending = false; });
  });
  fullscreen.classList.add("watch-fullscreen");
  const currentCueForWatch = () => {
    if (activeCue >= 0 && lesson.cues[activeCue]) return lesson.cues[activeCue];
    if (!lesson.cues.length) return null;
    let low = 0;
    let high = lesson.cues.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lesson.cues[mid].start <= playbackSeconds) low = mid + 1;
      else high = mid - 1;
    }
    return lesson.cues[Math.max(0, high)] || null;
  };
  const mode = iconButton("subtitles", visibleLabel("字幕显示"), () => changeWatchSubtitleMode(lesson));
  mode.classList.add("watch-fullscreen-subtitles");
  const voiceBtn = iconButton("mic", visibleLabel("围绕当前字幕语聊"), () => {
    if (typeof openVoiceChat !== "function") return;
    const cue = currentCueForWatch();
    const lastMode = preferences.voiceMode === "live" ? "live" : "standard";
    openVoiceChat(lesson, cue, {
      mode: lastMode,
      scope: "sentence",
      autoStart: true,
    });
  });
  voiceBtn.classList.add("watch-fullscreen-voice");
  voiceBtn.hidden = true;
  const analysisBtn = iconButton("analysis", visibleLabel("AI 难句分析"), () => {
    const cue = currentCueForWatch();
    if (!cue) {
      toast("当前暂无可分析的字幕");
      return;
    }
    window.pauseVideo();
    void openAnalysis(cue);
  });
  analysisBtn.classList.add("watch-fullscreen-analysis");
  analysisBtn.hidden = true;
  const topControls = node("div", null, "watch-stage-top-controls");
  topControls.append(voiceBtn, analysisBtn);
  const controls = node("div", null, "watch-stage-controls");
  controls.append(mode, fullscreen);
  area.append(topControls, controls);
  lesson.paintFullscreenMode = () => {
    const label = { bilingual: "双语字幕", source: "仅原文", hidden: "隐藏字幕" }[lesson.mode];
    const glyph = { bilingual: "subtitles", source: "subtitleSource", hidden: "subtitleHidden" }[lesson.mode];
    setIconLabel(mode, glyph);
    mode.setAttribute("aria-label", visibleLabel("当前：{0}", visibleLabel(label)));
    mode.setAttribute("aria-pressed", String(lesson.mode === "bilingual"));
  };
  lesson.exitFullscreen = () => {
    if (!expanded()) return false;
    if (fallback) {
      fallback = false;
      updateFullscreen();
    } else void document.exitFullscreen().catch(() => {});
    return true;
  };
  function updateFullscreen() {
    const active = expanded();
    const noticeParent = active ? stage : noticeHome;
    if (notice.parentElement !== noticeParent) noticeParent.append(notice);
    stage.classList.toggle("watch-stage-expanded", active);
    document.documentElement.classList.toggle("watch-fullscreen-active", active);
    if (ios) {
      document.documentElement.classList.toggle("ios-watch-fullscreen", active);
      if (nativeFullscreen !== active) {
        nativeFullscreen = active;
        void json("player-fullscreen?active=" + Number(active)).catch(() => {});
      }
      updatePlayerBack();
    }
    if (active) {
      controls.append(mode, fullscreen);
    } else if (fullscreen.parentElement !== actions) {
      actions.append(fullscreen);
    }
    setIconLabel(fullscreen, active ? "exitFullscreen" : "fullscreen");
    fullscreen.setAttribute("aria-label", visibleLabel(active ? "退出全屏" : "全屏"));
    fullscreen.setAttribute("aria-pressed", String(active));
    mode.hidden = !active;
    voiceBtn.hidden = !active;
    analysisBtn.hidden = !active;
    paintPosition();
  }

  const saved = preferences.watchSubtitlePosition;
  let anchor = Number.isFinite(saved?.x) && Number.isFinite(saved?.y) ? saved : { x: 0.5, y: 0.74 };
  let drag;
  let lastDrag = -Infinity;
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  function paintPosition() {
    if (overlay.hidden || !area.clientWidth || !area.clientHeight) return;
    const width = area.clientWidth;
    const height = area.clientHeight;
    overlay.style.setProperty("--video-caption-height", height + "px");
    const text = lesson.overlay.text;
    surface.classList.toggle("scrollable", text.scrollHeight > text.clientHeight);
    const halfWidth = Math.min(width / 2, overlay.offsetWidth / 2 + 4);
    const halfHeight = Math.min(height / 2, overlay.offsetHeight / 2 + 4);
    overlay.style.left = clamp(anchor.x * width, halfWidth, width - halfWidth) + "px";
    overlay.style.top = clamp(anchor.y * height, halfHeight, height - halfHeight) + "px";
  }
  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    if (moved) {
      lastDrag = performance.now();
      if (event.type === "pointerup" && write("preferences", { ...preferences, watchSubtitlePosition: anchor }))
        preferences.watchSubtitlePosition = anchor;
      if (event.type !== "pointerup") anchor = drag.anchor;
    }
    drag = null;
    surface.classList.remove("dragging");
    if (moved) renderVideoSubtitles();
    else requestAnimationFrame(renderVideoSubtitles);
    paintPosition();
  }
  surface.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest(".video-subtitle-actions")) return;
    if (surface.classList.contains("scrollable") && lesson.overlay.text.contains(event.target)) return;
    const bounds = overlay.getBoundingClientRect();
    lastDrag = -Infinity;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
      left: bounds.left + bounds.width / 2, top: bounds.top + bounds.height / 2, anchor };
    if (event.isTrusted) event.target.setPointerCapture(event.pointerId);
  });
  area.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 7) return;
      drag.moved = true;
      if (event.isTrusted) surface.setPointerCapture(event.pointerId);
      surface.classList.add("dragging");
    }
    const bounds = area.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    anchor = { x: clamp((drag.left + dx - bounds.left) / bounds.width, 0, 1),
      y: clamp((drag.top + dy - bounds.top) / bounds.height, 0, 1) };
    paintPosition();
  });
  area.addEventListener("pointerup", finishDrag);
  area.addEventListener("pointercancel", finishDrag);
  surface.addEventListener("lostpointercapture", (event) => {
    // A word relinquishes its implicit capture when the surface takes over the drag.
    if (event.target === surface || !drag?.moved) finishDrag(event);
  });
  surface.addEventListener("click", (event) => {
    if (event.detail && performance.now() - lastDrag < 400) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  const resize = new ResizeObserver(paintPosition);
  resize.observe(area);
  resize.observe(overlay);
  document.addEventListener("fullscreenchange", updateFullscreen);
  lesson.paintSubtitlePosition = paintPosition;
  lesson.isDraggingSubtitle = () => Boolean(drag);
  disposeWatchStage = () => {
    disposed = true;
    lesson.exitFullscreen();
    if (notice.parentElement === stage) noticeHome.append(notice);
    document.documentElement.classList.remove("watch-fullscreen-active");
    resize.disconnect();
    lesson.cueListResize?.disconnect();
    document.removeEventListener("fullscreenchange", updateFullscreen);
    disposeWatchStage = null;
  };
  updateFullscreen();
  lesson.paintFullscreenMode();
}

function renderWatch() {
  const lesson = video;
  $("bar").replaceChildren();
  const stage = node("div", null, "watch-player-stage");
  const area = node("div", null, "watch-player-area player-viewport");
  const overlay = node("div", null, "video-subtitles");
  overlay.hidden = true;
  overlay.setAttribute("aria-label", visibleLabel("视频字幕"));
  const surface = node("div", null, "video-subtitle-surface");
  const original = node("p", null, "video-subtitle-original");
  original.dir = "auto";
  const translation = node("p", null, "video-subtitle-translation");
  translation.dir = "auto";
  const text = node("div", null, "video-subtitle-text");
  text.append(original, translation);
  surface.append(text);
  overlay.append(surface);
  area.append(mountPlayer(lesson.id, Math.max(0, Number(lesson.startSeconds) || 0), lesson.autoplay, true), overlay);
  addPlayerBack(area);
  stage.append(area);
  main.append(stage);
  lesson.overlay = { root: overlay, text, original, translation };
  const details = node("section", null, "watch-details");
  const title = node("h1", null, "watch-title");
  const logo = node("img", null, "watch-channel-logo");
  logo.alt = "";
  logo.hidden = true;
  logo.addEventListener("load", () => { logo.hidden = false; });
  logo.addEventListener("error", () => { logo.hidden = true; });
  const metadata = node("p", null, "watch-metadata");
  const comments = button("评论", () => {
    const body = openSheet("评论", "comments");
    commentsSession = { lesson, controller: new AbortController(), tail: Promise.resolve() };
    commentList(commentsSession, body);
  }, "quiet watch-action");
  const more = button("更多", () => {
    const body = openSheet(lesson.title, "video-details", undefined, { rawTitle: true });
    body.append(node("p", [lesson.channel, metadata.textContent].filter(Boolean).join(" · "), "muted"));
    if (lesson.description) body.append(contentNode("p", lesson.description, "video-description"));
    body.append(button("Google Cloud 字幕", () => openCloudCaptions(lesson)),
      link("在 YouTube 打开 ↗", "https://www.youtube.com/watch?v=" + lesson.id));
  }, "quiet watch-action");
  const actions = row(logo, metadata, comments, more);
  details.append(title, actions);
  main.append(details);
  watchStage(lesson, stage, area, overlay, surface, actions);
  lesson.paintChannelLogo = (url) => { logo.src = url; };
  lesson.paintMetadata = () => {
    title.textContent = lesson.title;
    const format = (value) => localeNumber(Number(value), { notation: "compact", maximumFractionDigits: 1 });
    const date = new Date(lesson.published);
    metadata.textContent = visibleLabel([
      lesson.views && visibleLabel("{0} 次观看", format(lesson.views)),
      lesson.likes && visibleLabel("{0} 次赞", format(lesson.likes)),
      Number.isFinite(date.getTime()) && date.toLocaleDateString(preferences.uiLanguage),
    ].filter(Boolean).join(" · "));
  };
  lesson.paintMetadata();

  const panel = node("section", null, "pane watch-subtitles");
  main.append(panel);
  lesson.ai = new TubitleWatchTools.AiSubtitleSession(
    () => {
      if (screen !== "watch" || video !== lesson) return;
      lesson.paintToolbar?.();
      repaintCueTranslations();
    },
    (message) => { if (screen === "watch" && video === lesson) toast(message); },
    (request) => requestWatchAi(lesson, request),
  );
  const subtitleHeading = node("h2", "双语字幕");
  subtitleHeading.id = "watch-subtitle-heading";
  panel.setAttribute("aria-labelledby", subtitleHeading.id);
  const { toolbar, status } = watchToolbar(lesson);
  const subtitleHeader = node("div", null, "watch-subtitle-header");
  subtitleHeader.append(subtitleHeading, toolbar);
  panel.append(subtitleHeader, status);
  cueList = node("ol", null, "transcript");
  const pauseAutoFollowForManualScroll = () => {
    if (video !== lesson || preferences.autoFollow === false) return;
    if (Date.now() < (lesson.programmaticScrollUntil || 0)) return;
    lesson.manualScrollUntil = Date.now() + 12000;
    clearTimeout(lesson.manualScrollTimer);
    lesson.manualScrollTimer = setTimeout(() => {
      lesson.manualScrollTimer = null;
      if (video === lesson && Date.now() >= (lesson.manualScrollUntil || 0)) {
        followActiveCue();
      }
    }, 12100);
  };
  cueList.addEventListener("touchstart", pauseAutoFollowForManualScroll, { passive: true });
  cueList.addEventListener("touchmove", pauseAutoFollowForManualScroll, { passive: true });
  cueList.addEventListener("wheel", pauseAutoFollowForManualScroll, { passive: true });
  cueList.addEventListener("scroll", pauseAutoFollowForManualScroll, { passive: true });
  panel.append(cueList);
  lesson.cueListResize = new ResizeObserver(scheduleCueFollow);
  lesson.cueListResize.observe(cueList);
  watchPlayerDock(lesson);
  void requestAutomaticCaptions(lesson);
}

function applyImportedCaptions(lesson, cues, language = null, savedAi = null) {
  lesson.captionRequest = null;
  lesson.captionState = "ready";
  lesson.sourceLanguage = language;
  lesson.cues = cues;
  lesson.serverCaptionOwner = savedAi ? account.userId : null;
  activeCue = -1;
  restoreWatchAi(savedAi);
  renderCues();
  updateCue(playbackSeconds);
}

function openCloudCaptions(lesson) {
  const body = openSheet("Google Cloud 字幕", "cloud-captions");
  body.append(node("p", "公开轨道可直接查询。下载正文需要有字幕编辑权限的 YouTube OAuth 访问令牌。", "message"));
  const field = node("input");
  field.type = "password";
  field.autocomplete = "off";
  field.maxLength = 2048;
  const label = node("label", "创作者 OAuth 访问令牌（可选）", "auth-field");
  label.append(field);
  const tracks = node("div");
  const status = node("p", "", "message");
  status.setAttribute("role", "status");
  const fetchTracks = async () => {
    query.disabled = true;
    tracks.replaceChildren();
    status.textContent = visibleLabel("正在查询 YouTube 字幕…");
    const token = field.value.trim();
    const headers = token ? { "X-Tubitle-YouTube-OAuth": token } : {};
    try {
      const { tracks: results } = await json("youtube-caption-tracks?" + new URLSearchParams({ video: lesson.id }), { headers });
      status.textContent = results.length ? "" : visibleLabel("未找到字幕轨道");
      for (const track of results) {
        const title = [track.language, track.name, track.automatic ? "ASR" : ""].filter(Boolean).join(" · ");
        if (!token) {
          tracks.append(contentNode("p", title));
          continue;
        }
        tracks.append(button(title, async (event) => {
          const control = event.currentTarget;
          control.disabled = true;
          try {
            const { text } = await json("youtube-caption-download?" + new URLSearchParams({ id: track.id }), { headers });
            if (!body.isConnected || screen !== "watch" || video !== lesson) return;
            const cues = parseCaptions(text);
            if (!cues.length) throw new Error("未找到有效 VTT 字幕");
            applyImportedCaptions(lesson, cues, track.language);
            closeSheet();
          } catch (error) {
            status.textContent = visibleLabel(error.message);
          } finally {
            control.disabled = false;
          }
        }));
      }
    } catch (error) {
      status.textContent = visibleLabel(error.message);
    } finally {
      query.disabled = false;
    }
  };
  const query = button("查询字幕轨道", fetchTracks, "primary");
  body.append(label, query, status, tracks);
}

function commentList(session, container, parent) {
  const { lesson, controller } = session;
  const list = node("div", null, parent ? "comment-replies" : "comment-list");
  const status = node("p", "", "muted");
  status.setAttribute("role", "status");
  const more = button("加载更多", () => void load(), "more-comments");
  container.append(list, status, more);
  let page = "";
  let loading = false;
  const ids = new Set();
  async function load() {
    if (loading) return;
    loading = true;
    more.hidden = true;
    status.textContent = visibleLabel("正在加载评论…");
    try {
      const response = await discoveryRequest("comments", {
        video: lesson.id, ...(parent ? { parent } : {}), ...(page ? { page } : {}),
      }, { signal: controller.signal });
      if (screen !== "watch" || video !== lesson || controller.signal.aborted) return;
      for (const comment of response.items) {
        if (ids.has(comment.id)) continue;
        ids.add(comment.id);
        const item = node("article", null, "watch-comment");
        const content = node("div", null, "comment-content");
        const date = new Date(comment.published);
        const text = String(comment.text || "");
        const cue = { text, origin: "comment" };
        const byline = node("div", null, "comment-byline");
        const author = node("span", null, "comment-author");
        author.textContent = comment.author || "";
        byline.append(author);
        if (Number.isFinite(date.getTime())) {
          const time = node("time", date.toLocaleDateString(document.documentElement.lang));
          time.dateTime = date.toISOString();
          byline.append(time);
        }
        if (text.trim()) byline.append(iconButton("wand", visibleLabel("解析这条评论"), () => void openAnalysis(cue)));
        const original = node("p", null, "comment-text");
        original.dir = "auto";
        original.append(...cueWords(cue));
        const translated = node("p", null, "comment-translation");
        translated.dir = "auto";
        translated.hidden = !text.trim();
        content.append(byline, original, translated);
        if (text.trim()) translateComment(session, cue, translated);
        if (comment.likes) content.append(node("p", visibleLabel("{0} 次赞", localeNumber(comment.likes)), "muted"));
        if (comment.replies) {
          const replies = node("div");
          replies.hidden = true;
          const toggle = button(visibleLabel("{0} 条回复", localeNumber(comment.replies)), () => {
            replies.hidden = !replies.hidden;
            toggle.setAttribute("aria-expanded", String(!replies.hidden));
            if (!replies.hidden && !replies.childElementCount) commentList(session, replies, comment.id);
          }, "quiet");
          toggle.setAttribute("aria-expanded", "false");
          content.append(toggle, replies);
        }
        item.append(avatar({ title: comment.author || "YouTube", avatar: comment.avatar }), content);
        list.append(item);
      }
      page = response.nextPage || "";
      status.textContent = visibleLabel(ids.size ? "" : parent ? "暂无回复" : "暂无评论");
      more.textContent = visibleLabel("加载更多");
      more.hidden = !page;
    } catch (error) {
      if (screen !== "watch" || video !== lesson || controller.signal.aborted) return;
      status.textContent = localizedError(error.message, "评论暂时无法加载");
      more.textContent = visibleLabel("重试");
      more.hidden = error.message === "该视频已关闭评论";
    } finally {
      loading = false;
    }
  }
  void load();
}

function commentChunks(value) {
  const chunks = [];
  let remaining = value.trim();
  while (remaining.length > 1100) {
    // Split at whitespace when possible and keep UTF-16 surrogate pairs intact.
    const prefix = remaining.slice(0, 1100);
    const whitespace = prefix.search(/\s+\S*$/u);
    let boundary = whitespace > 480 ? whitespace : 1100;
    const code = remaining.charCodeAt(boundary - 1);
    if (code >= 0xD800 && code <= 0xDBFF) boundary--;
    chunks.push(remaining.slice(0, boundary));
    remaining = remaining.slice(boundary).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function translateComment(session, cue, target) {
  const signal = session.controller.signal;
  target.textContent = visibleLabel("正在翻译…");
  target.hidden = false;
  session.tail = session.tail.then(async () => {
    if (signal.aborted) return;
    try {
      const translated = [];
      for (const text of commentChunks(cue.text)) {
        if (signal.aborted) return;
        translated.push(await translateText(text, "auto", preferences.target, signal));
      }
      if (signal.aborted) return;
      cue.translation = translated.join(" ").trim();
      target.textContent = cue.translation;
      target.hidden = !cue.translation || cue.translation === cue.text.trim();
    } catch {
      if (!signal.aborted) target.replaceChildren(button("重试翻译", () => translateComment(session, cue, target), "quiet"));
    }
  });
}

function changeWatchSubtitleMode(lesson) {
  lesson.mode = TubitleWatchTools.nextSubtitleDisplayMode(lesson.mode);
  preferences.subtitleMode = lesson.mode;
  write("preferences", preferences);
  lesson.paintToolbar();
  lesson.paintFullscreenMode();
  renderVideoSubtitles();
  if (lesson.mode === "bilingual") {
    startVisibleTranslations();
    void translateVisibleCues(Math.max(0, activeCue));
  } else stopVisibleTranslations();
  followActiveCue();
}

function watchToolbar(lesson) {
  const toolbar = node("div", null, "watch-toolbar watch-more-wrap");
  const status = node("p", "", "watch-tool-status muted");
  status.setAttribute("role", "status");

  const moreBtn = iconButton("moreDots", visibleLabel("字幕工具菜单"), (event) => {
    event.stopPropagation();
    const nextOpen = menu.hidden;
    menu.hidden = !nextOpen;
    moreBtn.classList.toggle("open", nextOpen);
    moreBtn.setAttribute("aria-expanded", String(nextOpen));
  });
  moreBtn.classList.add("watch-tool", "watch-more-btn");
  moreBtn.setAttribute("aria-haspopup", "menu");
  moreBtn.setAttribute("aria-expanded", "false");

  const menu = node("div", null, "watch-more-menu");
  menu.setAttribute("role", "menu");
  menu.hidden = true;

  const closeMenu = () => {
    menu.hidden = true;
    moreBtn.classList.remove("open");
    moreBtn.setAttribute("aria-expanded", "false");
  };

  const makeMenuItem = (glyphName, labelText, onClick) => {
    const item = button("", () => onClick(), "watch-more-item");
    item.setAttribute("role", "menuitem");
    const left = node("span", null, "watch-more-left");
    left.append(icon(glyphName), node("span", labelText));
    const badge = node("span", "", "watch-more-badge");
    item.append(left, badge);
    return { item, badge };
  };

  const aiRow = makeMenuItem("sparkle", "AI 智能字幕翻译", async () => {
    closeMenu();
    if (!account) return requireWatchAccount("登录后可使用 AI 字幕翻译");
    if (lesson.ai.state.status === "completed") {
      void lesson.ai.toggle(lesson.aiInput);
      return;
    }
    const owner = account.userId;
    aiRow.item.disabled = true;
    try {
      if (await reuseWatchAi(lesson)) return;
    } catch (error) {
      if (error.status !== 400 || error.message !== "翻译任务无效") {
        if (screen === "watch" && video === lesson && account?.userId === owner)
          toast("AI 字幕翻译暂不可用，请稍后重试");
        return;
      }
    } finally {
      lesson.paintToolbar();
    }
    if (video !== lesson || screen !== "watch" || account?.userId !== owner || !lesson.aiInput) return;
    confirmWatchAction("AI 智能翻译", visibleLabel("此视频预计消耗 {0} 积分，免费额度以账号为准。",
      localeNumber(TubitleWatchTools.subtitleCredits(lesson.aiInput.cues))), "确认翻译", () => {
      if (video === lesson && screen === "watch") void lesson.ai.toggle(lesson.aiInput);
    });
  });

  const modeRow = makeMenuItem("subtitles", "字幕显示模式", () => {
    changeWatchSubtitleMode(lesson);
  });

  const pdfRow = makeMenuItem("download", "下载字幕 PDF", () => {
    closeMenu();
    if (!account) return requireWatchAccount("登录后可下载旁批 PDF");
    confirmWatchAction("下载字幕 PDF", "导出原文、已加载译文和本视频的学习旁批，消耗 1 积分。", "确认下载", () => void exportWatchPdf(lesson));
  });

  const followRow = makeMenuItem("follow", "光标自动跟随", () => {
    preferences.autoFollow = preferences.autoFollow === false;
    write("preferences", preferences);
    if (preferences.autoFollow !== false) {
      lesson.manualScrollUntil = 0;
      clearTimeout(lesson.manualScrollTimer);
      lesson.manualScrollTimer = null;
    }
    lesson.paintToolbar();
    followActiveCue();
  });

  menu.append(aiRow.item, modeRow.item, pdfRow.item, followRow.item);
  toolbar.append(moreBtn, menu);

  const onOutsidePointer = (event) => {
    if (!menu.hidden && !toolbar.contains(event.target)) closeMenu();
  };
  const onEscape = (event) => {
    if (event.key === "Escape" && !menu.hidden) closeMenu();
  };
  document.addEventListener("pointerdown", onOutsidePointer);
  document.addEventListener("keydown", onEscape);
  watchMenuCleanup?.();
  watchMenuCleanup = () => {
    document.removeEventListener("pointerdown", onOutsidePointer);
    document.removeEventListener("keydown", onEscape);
  };

  lesson.paintToolbar = () => {
    const aiState = lesson.ai.state;
    const busy = TubitleWatchTools.isAiSubtitleBusy(aiState.status);
    const translating = busy && aiState.status !== "checking";
    const available = Boolean(lesson.aiInput);
    const followOn = preferences.autoFollow !== false;

    aiRow.item.disabled = busy || !available;
    aiRow.item.setAttribute("aria-busy", String(translating));
    const aiEnabled = aiState.status === "completed" && aiState.enabled;
    aiRow.badge.textContent = visibleLabel(
      translating
        ? "翻译中…"
        : aiEnabled
          ? "已开启"
          : aiState.status === "completed"
            ? "已暂停"
            : "去优化"
    );
    aiRow.badge.className = "watch-more-badge" + (aiEnabled ? " on" : "");

    const modes = { bilingual: "双语", source: "仅原文", hidden: "隐藏" };
    modeRow.badge.textContent = visibleLabel(modes[lesson.mode] || "双语");
    modeRow.badge.className = "watch-more-badge" + (lesson.mode === "hidden" ? " off" : " on");

    pdfRow.item.disabled = !lesson.cues.length || lesson.exporting === true;
    pdfRow.badge.textContent = visibleLabel(lesson.exporting ? "生成中…" : "1 积分");
    pdfRow.badge.className = "watch-more-badge";

    followRow.badge.textContent = visibleLabel(followOn ? "开" : "关");
    followRow.badge.className = "watch-more-badge " + (followOn ? "on" : "off");

    status.textContent = visibleLabel(lesson.exporting ? "正在生成 PDF…" : translating
      ? visibleLabel("AI 翻译 {0}/{1}", localeNumber(aiState.progress), localeNumber(aiState.total))
      : "");
    cueList?.classList.toggle("source-only", lesson.mode === "source");
    if (cueList?.isConnected) cueList.hidden = lesson.mode === "hidden" && Boolean(lesson.cues.length);
  };
  lesson.paintToolbar();
  return { toolbar, status };
}

function watchPlayerDock(lesson) {
  const shell = node("div", null, "watch-dock-shell");
  const toastPill = node("div", "", "watch-dock-toast");
  toastPill.setAttribute("aria-live", "polite");
  const dock = node("div", null, "watch-control-dock");

  let rate = 1;
  let rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  let loopCue = false;
  let autoPause = false;
  let autoPausedCue = -1;
  let dockVoiceMode = false;
  let selectedVoiceType = preferences.voiceMode === "live" ? "live" : "standard";
  let toastHideTimer;
  let guidedClip = null;

  const showDockToast = (label, duration = 1150) => {
    toastPill.textContent = visibleLabel(label);
    toastPill.classList.add("show");
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => {
      toastPill.classList.remove("show");
    }, duration);
  };

  const formatRate = (value) => `${Number(value.toFixed(2))}×`;

  // --- Mode A: Playback Controls ---
  const playbackPanel = node("div", null, "watch-dock-playback");
  const utilRow = node("div", null, "watch-dock-util");

  const speedPill = node("div", null, "watch-speed-pill");
  speedPill.setAttribute("aria-label", visibleLabel("播放倍速"));
  const slowerBtn = iconButton("minus", visibleLabel("调慢"), () => stepRate(-1));
  slowerBtn.classList.add("watch-speed-btn");
  const speedValBtn = button("1×", () => setRate(1, true), "watch-speed-val");
  speedValBtn.title = visibleLabel("恢复原速");
  const fasterBtn = iconButton("plus", visibleLabel("调快"), () => stepRate(1));
  fasterBtn.classList.add("watch-speed-btn");
  speedPill.append(slowerBtn, speedValBtn, fasterBtn);

  const utilRight = node("div", null, "watch-util-right");
  const paintModeChips = () => {
    loopBtn.classList.toggle("active", loopCue);
    loopBtn.setAttribute("aria-pressed", String(loopCue));
    apBtn.classList.toggle("active", autoPause);
    apBtn.setAttribute("aria-pressed", String(autoPause));
  };
  const apBtn = button("", () => {
    autoPause = !autoPause;
    if (autoPause) loopCue = false;
    autoPausedCue = -1;
    paintModeChips();
    showDockToast(autoPause ? "已开启每句自动暂停 (AP)" : "已关闭自动暂停");
  }, "watch-loop-chip");
  apBtn.setAttribute("aria-pressed", "false");
  apBtn.append(icon("pause"), node("span", "AP 自动暂停"));
  const loopBtn = button("", () => {
    loopCue = !loopCue;
    if (loopCue) autoPause = false;
    autoPausedCue = -1;
    paintModeChips();
    showDockToast(loopCue ? "已开启单句循环" : "已关闭单句循环");
  }, "watch-loop-chip");
  loopBtn.setAttribute("aria-pressed", "false");
  loopBtn.append(icon("loop"), node("span", "单句循环"));
  utilRight.append(apBtn, loopBtn);
  utilRow.append(speedPill, utilRight);

  const transportRow = node("div", null, "watch-transport-row");
  const prevBtn = iconButton("previousRecord", visibleLabel("上一句"), () => {
    if (!lesson.cues.length) {
      const target = Math.max(0, playbackSeconds - 5);
      playerMessage({ type: "seek", seconds: target, play: true });
      showDockToast("后退 5 秒");
      return;
    }
    const base = activeCue >= 0 ? activeCue : findNearestCueIndex(lesson.cues, playbackSeconds);
    const targetIdx = Math.max(0, base - 1);
    const cue = lesson.cues[targetIdx];
    autoPausedCue = -1;
    playerMessage({ type: "seek", seconds: cue.start, play: true });
    updateCue(cue.start);
    showDockToast(visibleLabel("上一句 · {0}", formatTime(cue.start)));
  });
  prevBtn.classList.add("watch-t-btn", "subtle");

  const replayBtn = iconButton("replay", visibleLabel("重播当前句"), () => {
    if (!lesson.cues.length) {
      const target = Math.max(0, playbackSeconds - 3);
      playerMessage({ type: "seek", seconds: target, play: true });
      return;
    }
    const idx = activeCue >= 0 ? activeCue : findNearestCueIndex(lesson.cues, playbackSeconds);
    const cue = lesson.cues[idx];
    if (!cue) return;
    autoPausedCue = -1;
    playerMessage({ type: "seek", seconds: cue.start, play: true });
    updateCue(cue.start);
    showDockToast(visibleLabel("重播 · {0}", formatTime(cue.start)));
  });
  replayBtn.classList.add("watch-t-btn", "soft");

  const playPauseBtn = iconButton("play", visibleLabel("播放"), () => {
    playerMessage({ type: "toggle" });
  });
  playPauseBtn.classList.add("watch-t-btn", "play-main");

  const nextBtn = iconButton("nextRecord", visibleLabel("下一句"), () => {
    if (!lesson.cues.length) {
      const target = playbackSeconds + 5;
      playerMessage({ type: "seek", seconds: target, play: true });
      showDockToast("前进 5 秒");
      return;
    }
    const base = activeCue >= 0 ? activeCue : findNearestCueIndex(lesson.cues, playbackSeconds);
    const targetIdx = Math.min(lesson.cues.length - 1, base + 1);
    const cue = lesson.cues[targetIdx];
    autoPausedCue = -1;
    playerMessage({ type: "seek", seconds: cue.start, play: true });
    updateCue(cue.start);
    showDockToast(visibleLabel("下一句 · {0}", formatTime(cue.start)));
  });
  nextBtn.classList.add("watch-t-btn", "subtle");

  const enterVoiceBtn = button("", () => setDockVoiceMode(true), "watch-t-btn watch-voice-switch");
  enterVoiceBtn.setAttribute("aria-label", visibleLabel("切换到语音模式"));
  enterVoiceBtn.append(icon("mic"), node("span", "语聊"));

  transportRow.append(replayBtn, prevBtn, playPauseBtn, nextBtn, enterVoiceBtn);
  playbackPanel.append(utilRow, transportRow);

  // --- Mode B: Voice Launch Controls ---
  const voicePanel = node("div", null, "watch-dock-voice");
  const voiceTop = node("div", null, "watch-voice-top");

  const modeSeg = node("div", null, "watch-mode-seg");
  modeSeg.setAttribute("role", "radiogroup");
  modeSeg.setAttribute("aria-label", visibleLabel("语音通话模式"));

  const stdOpt = button("", () => setVoiceType("standard"), "watch-seg-opt");
  stdOpt.setAttribute("role", "radio");
  stdOpt.append(node("span", "标准"));

  const liveOpt = button("", () => setVoiceType("live"), "watch-seg-opt");
  liveOpt.setAttribute("role", "radio");
  liveOpt.append(contentNode("span", "Live"));

  modeSeg.append(stdOpt, liveOpt);

  const modeHintChip = node("span", null, "watch-mode-hint");
  const modeHintText = node("span", "按住说话");
  modeHintChip.append(icon("mic"), modeHintText);

  function paintModeHint() {
    const isLive = selectedVoiceType === "live";
    modeHintChip.classList.toggle("live", isLive);
    modeHintText.textContent = visibleLabel(isLive ? "免提 · 随时打断" : "按住说话");
  }

  voiceTop.append(modeSeg, modeHintChip);

  const launchRow = node("div", null, "watch-voice-launch-row");

  const launchVoice = (scope) => {
    closeScopeMenu();
    if (typeof openVoiceChat !== "function") return;
    let focusCue = null;
    if (scope === "sentence") {
      if (activeCue >= 0 && lesson.cues[activeCue]?.text?.trim()) {
        focusCue = lesson.cues[activeCue];
      } else {
        let fallbackIdx = -1;
        for (let i = lesson.cues.length - 1; i >= 0; i--) {
          if (lesson.cues[i]?.start <= playbackSeconds && lesson.cues[i]?.text?.trim()) {
            fallbackIdx = i;
            break;
          }
        }
        if (fallbackIdx >= 0) {
          focusCue = lesson.cues[fallbackIdx];
          playerMessage({ type: "seek", seconds: focusCue.start, play: false });
          updateCue(focusCue.start);
        }
      }
      if (!focusCue?.text?.trim()) {
        showDockToast("当前播放位置没有可聊的字幕", 2200);
        return;
      }
    }
    const startNow = () => {
      openVoiceChat(lesson, focusCue, {
        mode: selectedVoiceType,
        scope,
        guided: scope === "highlights",
        autoStart: true,
      });
    };
    if (selectedVoiceType === "live" && preferences.voiceConfirmLive !== false) {
      confirmWatchAction(
        "切换到实时语音模式（Live）",
        "免提直接开口，无需按键，支持随时插话打断。更适合已有一定开口基础、追求像真人通话般自然交流的进阶用户（Pro 专享，20 积分/分钟）。如需边想边说，推荐使用标准模式（按住说话）。可在「AI 语音聊天设置」中关闭此提示。",
        "开始通话",
        startNow
      );
      return;
    }
    startNow();
  };

  const splitCta = node("div", null, "watch-split-cta");
  const startVoiceBtn = button("", () => launchVoice("sentence"), "watch-split-main");
  startVoiceBtn.append(icon("chat"), node("span", "聊这一句"));

  const splitDivider = node("span", null, "watch-split-divider");
  splitDivider.setAttribute("aria-hidden", "true");

  const scopeMenu = node("div", null, "watch-voice-more-menu");
  scopeMenu.setAttribute("role", "menu");
  scopeMenu.hidden = true;

  const closeScopeMenu = () => {
    scopeMenu.hidden = true;
    scopeMoreBtn.setAttribute("aria-expanded", "false");
  };

  const scopeMoreBtn = button("", (event) => {
    event.stopPropagation();
    const opening = scopeMenu.hidden;
    scopeMenu.hidden = !opening;
    scopeMoreBtn.setAttribute("aria-expanded", String(opening));
  }, "watch-split-more");
  scopeMoreBtn.setAttribute("aria-haspopup", "menu");
  scopeMoreBtn.setAttribute("aria-expanded", "false");
  scopeMoreBtn.setAttribute("aria-label", visibleLabel("更多语聊方式"));
  scopeMoreBtn.append(icon("chevron"));

  const makeScopeItem = (glyphName, labelText, descText, scope) => {
    const item = button("", () => launchVoice(scope), "watch-voice-more-item");
    item.setAttribute("role", "menuitem");
    const ico = node("span", null, "watch-scope-ico");
    ico.append(icon(glyphName));
    const copy = node("span", null, "watch-scope-copy");
    copy.append(
      node("span", labelText, "watch-scope-title"),
      node("span", descText, "watch-scope-desc")
    );
    item.append(ico, copy);
    return item;
  };
  scopeMenu.append(
    makeScopeItem("globe", "聊整个主题", "复述整片内容，AI 逐点纠错与总结", "topic"),
    makeScopeItem("sparkle", "带我聊重点", "AI 精选片段播放并带你开口练", "highlights")
  );
  splitCta.append(startVoiceBtn, splitDivider, scopeMoreBtn);

  const onDockOutsidePointer = (event) => {
    if (!scopeMenu.hidden && !scopeMenu.contains(event.target) && !scopeMoreBtn.contains(event.target)) closeScopeMenu();
  };
  document.addEventListener("pointerdown", onDockOutsidePointer);
  const prevCleanup = lesson.cleanupToolbar;
  lesson.cleanupToolbar = () => {
    document.removeEventListener("pointerdown", onDockOutsidePointer);
    prevCleanup?.();
  };

  const exitVoiceBtn = button("", () => {
    closeScopeMenu();
    setDockVoiceMode(false);
  }, "watch-t-btn watch-voice-switch watch-play-switch");
  exitVoiceBtn.setAttribute("aria-label", visibleLabel("播放"));
  exitVoiceBtn.append(icon("play"), node("span", "播放"));

  launchRow.append(splitCta, scopeMenu, exitVoiceBtn);
  voicePanel.append(voiceTop, launchRow);

  dock.append(playbackPanel, voicePanel);
  shell.append(toastPill, dock);
  $("footer").replaceChildren(shell);

  function findNearestCueIndex(cues, seconds) {
    if (!cues.length) return -1;
    let low = 0;
    let high = cues.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (cues[mid].start <= seconds) low = mid + 1;
      else high = mid - 1;
    }
    return Math.max(0, high);
  }

  function paintVoiceType() {
    stdOpt.classList.toggle("active", selectedVoiceType === "standard");
    stdOpt.setAttribute("aria-checked", String(selectedVoiceType === "standard"));
    liveOpt.classList.toggle("active", selectedVoiceType === "live");
    liveOpt.setAttribute("aria-checked", String(selectedVoiceType === "live"));
  }

  function setVoiceType(next) {
    selectedVoiceType = next === "live" ? "live" : "standard";
    preferences.voiceMode = selectedVoiceType;
    write("preferences", preferences);
    paintVoiceType();
    paintModeHint();
  }

  function setDockVoiceMode(next) {
    dockVoiceMode = next;
    dock.classList.toggle("voice-mode", dockVoiceMode);
    if (dockVoiceMode) {
      selectedVoiceType = preferences.voiceMode === "live" ? "live" : "standard";
      paintVoiceType();
      paintModeHint();
      window.pauseVideo();
    } else {
      closeScopeMenu();
    }
  }

  function paintPlayState() {
    setIconLabel(playPauseBtn, playing ? "pause" : "play");
    playPauseBtn.dataset.action = playing ? "pause" : "play";
    playPauseBtn.setAttribute("aria-label", visibleLabel(playing ? "暂停" : "播放"));
    enterVoiceBtn.classList.toggle("pulse-hint", !playing);
  }

  function paintRate() {
    speedValBtn.textContent = formatRate(rate);
    slowerBtn.disabled = !rates.some((v) => v < rate);
    fasterBtn.disabled = !rates.some((v) => v > rate);
  }

  function setRate(target, announce = true) {
    if (!Number.isFinite(target)) return;
    rate = target;
    playerMessage({ type: "rate", rate: target });
    paintRate();
    if (announce) showDockToast(target === 1 ? visibleLabel("已恢复 1× 原速") : visibleLabel("播放速度 {0}", formatRate(target)));
  }

  function stepRate(direction) {
    const target = direction < 0
      ? rates.findLast((v) => v < rate)
      : rates.find((v) => v > rate);
    if (target == null) return;
    setRate(target, true);
  }

  paintVoiceType();
  paintModeHint();
  paintPlayState();
  paintRate();

  window.playVoiceGuideClip = (cue, onDone, onPlaying) => {
    if (!cue || screen !== "watch" || video !== lesson) {
      onDone?.("skipped");
      return () => {};
    }
    const startSec = Math.max(0, Number(cue.start) - 0.15);
    const endSec = Math.max(startSec + 0.5, Number(cue.end));
    let finished = false;
    let endTimer = 0;
    const finish = (status) => {
      if (finished) return;
      finished = true;
      clearTimeout(endTimer);
      if (guidedClip?.finish === finish) guidedClip = null;
      window.pauseVideo();
      onDone?.(status);
    };
    const timeout = setTimeout(() => finish("completed"), Math.min(25000, Math.round((endSec - startSec) * 1000) + 6000));
    guidedClip = {
      startSec,
      endSec,
      started: false,
      markPlaying(currentSec) {
        if (this.started || finished) return;
        this.started = true;
        onPlaying?.();
        const remainingMs = Math.max(350, Math.round((endSec - currentSec) * 1000));
        endTimer = setTimeout(() => finish("completed"), remainingMs);
      },
      finish: (status) => {
        clearTimeout(timeout);
        finish(status);
      },
    };
    playerMessage({ type: "seek", seconds: startSec, play: true });
    updateCue(cue.start);
    return () => guidedClip?.finish("skipped");
  };

  watchTransport = {
    ready(data) {
      if (Array.isArray(data.rates) && data.rates.length) {
        rates = data.rates.filter(Number.isFinite);
      }
      if (Number.isFinite(data.rate)) rate = data.rate;
      paintRate();
      paintPlayState();
    },
    state(data) {
      if (Array.isArray(data.rates) && data.rates.length) {
        rates = data.rates.filter(Number.isFinite);
      }
      paintRate();
      paintPlayState();
    },
    updateRate(nextRate) {
      if (!Number.isFinite(nextRate)) return;
      rate = nextRate;
      paintRate();
    },
    time(data) {
      if (Number.isFinite(data.seconds)) {
        if (guidedClip) {
          if (!guidedClip.started) {
            if (playing && data.seconds >= guidedClip.startSec - 0.5 && data.seconds <= guidedClip.endSec + 0.5) {
              guidedClip.markPlaying(data.seconds);
            }
          } else if (data.seconds >= guidedClip.endSec - 0.08) {
            guidedClip.finish("completed");
          }
          return;
        }
        if (playing && activeCue >= 0) {
          const cue = lesson.cues[activeCue];
          if (cue && data.seconds >= cue.end - 0.08) {
            if (loopCue) {
              playerMessage({ type: "seek", seconds: cue.start, play: true });
            } else if (autoPause && autoPausedCue !== activeCue) {
              autoPausedCue = activeCue;
              window.pauseVideo();
              showDockToast("AP 自动暂停 · 点播放继续");
            }
          } else if (autoPausedCue !== -1 && autoPausedCue !== activeCue) {
            autoPausedCue = -1;
          }
        }
      }
    },
  };
}

function requireWatchAccount(message) {
  showAuth({ fromApp: true, message });
}

function confirmWatchAction(title, message, confirmLabel, action) {
  const body = openSheet(title, "watch-confirm");
  const explanation = node("p", message);
  explanation.id = "watch-confirm-description";
  sheet.setAttribute("aria-describedby", explanation.id);
  const cancel = button("取消", closeSheet);
  body.append(explanation, row(
    cancel,
    button(confirmLabel, () => { closeSheet(); action(); }, "primary"),
  ));
  cancel.focus();
}

function restoreWatchAi(savedAi = null) {
  const input = {
    videoId: video.id,
    videoTitle: video.title,
    source: sourceLocale(),
    target: preferences.target,
    cues: video.cues.map((cue) => ({ text: cue.text, startMs: Math.round(cue.start * 1000), endMs: Math.round(cue.end * 1000) })),
  };
  video.ai.reset();
  video.aiInput = input.cues.length && input.cues.length <= 5000 && input.source !== input.target &&
    TubitleWatchTools.subtitleCharacters(input.cues) <= TubitleWatchTools.MAX_SUBTITLE_CHARACTERS ? input : null;
  if (savedAi) {
    video.ai.restoreCompleted(savedAi.target, {
      id: savedAi.id,
      target: savedAi.target,
      status: "completed",
      progress: savedAi.cues.length,
      total: savedAi.cues.length,
      translations: savedAi.translations,
    });
  } else if (account && video.aiInput) void video.ai.restore(video.aiInput);
  video.paintToolbar();
}

async function reuseWatchAi(lesson, current = () => screen === "watch" && video === lesson) {
  const owner = account?.userId;
  const target = preferences.target;
  if (!owner) return false;
  const { transcript } = await json("/api/extension/subtitle-ai?" + new URLSearchParams({
    videoId: lesson.id, target,
  }), {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    headers: identityHeaders(owner),
  });
  if (!transcript || !current() || account?.userId !== owner || preferences.target !== target) return false;
  const cues = transcript.cues.map(({ text, startMs, endMs }) => ({ text, start: startMs / 1000, end: endMs / 1000 }));
  applyImportedCaptions(lesson, cues, transcript.source, transcript);
  return true;
}

async function requestWatchAi(lesson, request) {
  const owner = account?.userId;
  const failure = (message, details) => Object.assign(new Error(message), details);
  if (!owner) throw failure("请先登录 Tubitle", { status: 401, definitive: true });
  const status = request.action === "status";
  const response = await fetch("/api/extension/subtitle-ai" + (status ? "?" + new URLSearchParams({ id: request.id }) : ""), {
    method: status ? "GET" : "POST",
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { ...identityHeaders(owner), ...(status ? {} : { "Content-Type": "application/json" }) },
    ...(status ? {} : { body: JSON.stringify(request) }),
  });
  const data = await response.json();
  if (video !== lesson || account?.userId !== owner) throw failure("账号或视频已切换", { status: 401, definitive: true });
  if (!response.ok || data.code !== 0)
    throw failure(data.message || "AI 字幕翻译暂不可用", {
      status: response.status,
      definitive: response.status < 500 || response.status === 501 || data.data?.reason === "NOT_CONFIGURED",
      retryAfterMs: Number(response.headers.get("retry-after") || 0) * 1000,
    });
  return data.data;
}

let pdfRenderer;
const pendingPdfs = new Map();
window.readTranscriptPdf = (token, offset, size) => {
  const bytes = pendingPdfs.get(token);
  return bytes ? btoa(String.fromCharCode(...bytes.subarray(offset, offset + size))) : null;
};
window.releaseTranscriptPdf = (token) => pendingPdfs.delete(token);

async function saveStudyText(title, text) {
  const token = crypto.randomUUID();
  pendingPdfs.set(token, new TextEncoder().encode(text));
  try {
    await json("save-transcript?" + new URLSearchParams({ token, title: title.slice(0, 110), format: "text" }));
  } catch (error) {
    pendingPdfs.delete(token);
    throw error;
  }
}

function loadPdfRenderer() {
  if (!pdfRenderer) pdfRenderer = (async () => {
    const bundled = ios?.bundled
      ? URL.createObjectURL(new Blob([await ios.readAsset("transcript-pdf.js")], { type: "text/javascript" }))
      : null;
    const script = node("script");
    try {
      return await new Promise((resolve, reject) => {
        script.src = bundled || "transcript-pdf.js";
        script.onload = () => resolve(TubitleTranscriptPdf);
        script.onerror = () => reject(new Error("无法加载 PDF 导出模块"));
        document.head.append(script);
      });
    } finally {
      script.remove();
      if (bundled) URL.revokeObjectURL(bundled);
    }
  })().catch((error) => {
    pdfRenderer = null;
    throw error;
  });
  return pdfRenderer;
}

async function exportWatchPdf(lesson) {
  const owner = account?.userId;
  if (!owner || screen !== "watch" || video !== lesson || lesson.exporting || !lesson.cues.length) return;
  lesson.exporting = true;
  lesson.paintToolbar();
  try {
    const renderer = await loadPdfRenderer();
    // Use the same PDF renderer as the extension. Limit annotations to this video.
    const matching = [
      ...read(queueKey(owner), []),
      ...records,
      ...lesson.pdfRecords.values(),
    ].filter((record) => record.videoId === lesson.id);
    const notesAt = new Map();
    for (const record of matching) {
      const key = Math.round(record.startSeconds * 1000);
      if (!notesAt.has(key)) notesAt.set(key, []);
      notesAt.get(key).push(record);
    }
    const rows = lesson.cues.map((cue, index) => {
      const startMs = Math.round(cue.start * 1000);
      const notes = notesAt.get(startMs) || [];
      const words = new Map();
      const highlights = [];
      const saved = notes.find((record) => record.kind === "sentence" && record.text === cue.text);
      for (const record of notes) {
        if (record.kind !== "word") continue;
        const lower = cue.text.toLocaleLowerCase();
        const word = record.text.toLocaleLowerCase();
        const start = lower.indexOf(word);
        if (start < 0 || !word) continue;
        highlights.push({ start, end: start + record.text.length });
        const senses = savedSnapshots(record).find((source) => source.provider === "wordnet")?.senses;
        if (senses?.length) words.set(word, { word: record.text, senses });
      }
      const sections = saved?.analysis ? analysisSections(saved.analysis) : [];
      return { startMs, text: cue.text, highlights, words: [...words.values()],
        translation: translationFor(cue, index) || saved?.translation || undefined,
        explanation: sections.filter((part) => !["翻译", "原句", "语境背景"].includes(part.heading))
          .map((part) => [part.heading, ...part.lines].filter(Boolean).join("：")).join("\n") || undefined,
        contextBackground: sections.find((part) => part.heading === "语境背景")?.lines.join("\n"),
      };
    });
    const bytes = await renderer.createTranscriptPdf(lesson.title, rows, async (name) => {
      const path = "pdf-fonts/" + name;
      if (ios?.bundled) return ios.readAsset(path);
      const response = await fetch(path);
      if (!response.ok) throw new Error("无法读取 PDF 字体");
      return response.arrayBuffer();
    }, preferences.target);
    if (bytes.length > 32 * 1024 * 1024) throw new Error("字幕 PDF 过大");
    if (video !== lesson || screen !== "watch" || account?.userId !== owner) return;
    const token = crypto.randomUUID();
    const options = {
      method: "POST",
      headers: { ...identityHeaders(owner), "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: token, videos: [{ videoId: lesson.id, videoTitle: lesson.title }] }),
    };
    await json("/api/credits", options).catch((error) => {
      if (error.status) throw error;
      return json("/api/credits", options);
    });
    pendingPdfs.set(token, bytes);
    const title = lesson.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 100).trim() || "Tubitle";
    try {
      await json("save-transcript?" + new URLSearchParams({ token, title: title + " - tubitle.pdf" }));
    } catch (error) {
      pendingPdfs.delete(token);
      throw error;
    }
  } catch (error) {
    toast(error.message || "无法下载字幕 PDF");
  } finally {
    lesson.exporting = false;
    if (screen === "watch" && video === lesson) lesson.paintToolbar();
  }
}

function sourceLocale() {
  return video?.sourceLanguage || preferences.source;
}

function cueWords(cue) {
  return TubitlePanel.dictionaryTokens(cue.text).map((part) => {
    if (!part.word) return document.createTextNode(part.value);
    const word = button("", () => {
      for (const previous of document.querySelectorAll("#main .selected-word, #sheet .selected-word"))
        previous.classList.remove("selected-word");
      word.classList.add("selected-word");
      void lookupWord(part.value, cue, { pronounce: cue.origin !== "comment" });
    }, "word");
    word.textContent = part.value;
    return word;
  });
}

function renderVideoSubtitles() {
  const overlay = video?.overlay;
  if (screen !== "watch" || !overlay?.root.isConnected) return;
  if (video.isDraggingSubtitle?.()) return;
  const cue = video.cues[activeCue];
  overlay.root.hidden = !cue || video.mode === "hidden";
  if (overlay.root.hidden) return;
  if (overlay.cue !== cue) {
    overlay.cue = cue;
    overlay.original.replaceChildren(...cueWords(cue));
    overlay.text.scrollTop = 0;
  }
  const translated = video.mode === "bilingual" ? translationFor(cue, activeCue) : "";
  overlay.translation.hidden = !translated;
  if (overlay.translation.textContent !== translated) overlay.translation.textContent = translated;
  video.paintSubtitlePosition?.();
}

function openCueActionMenu(cue) {
  cueMenuCleanup?.();
  cueMenuCleanup = null;
  if (!cue || screen !== "watch" || !video) return;

  const lesson = video;
  const backdrop = node("div", null, "cue-action-backdrop");
  const card = node("div", null, "cue-action-card");
  card.setAttribute("role", "menu");
  card.setAttribute("aria-label", visibleLabel("字幕快捷操作"));

  const handle = node("span", null, "cue-action-handle");
  handle.setAttribute("aria-hidden", "true");

  const quoteWrap = node("div", null, "cue-action-quote-wrap");
  const quote = contentNode("p", cue.text, "cue-action-quote");
  quote.dir = "auto";
  quoteWrap.append(quote);

  const close = () => {
    cueMenuCleanup?.();
    cueMenuCleanup = null;
  };

  const makeAction = (glyphName, titleText, descText, accentClass, onClick) => {
    const btn = button("", onClick, "cue-action-item");
    btn.setAttribute("role", "menuitem");
    const ico = node("span", null, "cue-action-ico " + accentClass);
    ico.append(icon(glyphName));
    const copy = node("span", null, "cue-action-copy");
    copy.append(
      node("span", titleText, "cue-action-title"),
      node("span", descText, "cue-action-desc")
    );
    const arrow = node("span", null, "cue-action-arrow");
    arrow.append(icon("chevron"));
    btn.append(ico, copy, arrow);
    return btn;
  };

  const analyzeBtn = makeAction(
    "wand",
    "AI 难句分析",
    "拆解语法结构、核心词汇与地道用法",
    "analyze",
    () => {
      close();
      window.pauseVideo();
      void openAnalysis(cue);
    }
  );

  const voiceBtn = makeAction(
    "mic",
    "聊这一句",
    "围绕这句练习口语表达与造句",
    "voice",
    () => {
      close();
      window.pauseVideo();
      if (typeof openVoiceChat !== "function") return;
      const lastMode = preferences.voiceMode === "live" ? "live" : "standard";
      openVoiceChat(lesson, cue, {
        mode: lastMode,
        scope: "sentence",
        autoStart: true,
      });
    }
  );

  const actionList = node("div", null, "cue-action-list");
  actionList.append(analyzeBtn, voiceBtn);

  const cancelBtn = button("取消", close, "cue-action-cancel");

  card.append(handle, quoteWrap, actionList, cancelBtn);
  backdrop.append(card);
  document.body.append(backdrop);

  const onBackdropClick = (event) => {
    if (event.target === backdrop) close();
  };
  const onKeyDown = (event) => {
    if (event.key === "Escape") close();
  };
  backdrop.addEventListener("click", onBackdropClick);
  document.addEventListener("keydown", onKeyDown);
  cueMenuCleanup = () => {
    backdrop.removeEventListener("click", onBackdropClick);
    document.removeEventListener("keydown", onKeyDown);
    backdrop.remove();
  };
}

function renderCues() {
  if (!cueList?.isConnected || screen !== "watch") return;
  syncPlayerCaptions();
  stopVisibleTranslations();
  cueList.replaceChildren();
  cueList.classList.remove("center-current");
  video.paintToolbar();
  renderVideoSubtitles();
  if (!video.cues.length) {
    if (video.captionState === "loading") {
      const message = node("li", "正在自动加载 YouTube 字幕…", "message");
      message.setAttribute("role", "status");
      cueList.append(message);
    }
    return;
  }
  video.cues.forEach((cue, index) => {
    const content = node("div", null, "cue-body");
    const sentence = contentNode("p", cue.text, "cue-original");
    sentence.dir = "auto";
    const translated = node("p", translationFor(cue, index), "cue-translation");
    translated.dir = "auto";
    content.append(sentence, translated);
    const item = node(
      "li",
      null,
      "cue" + (index === activeCue ? " current" : ""),
    );
    item.dataset.index = String(index);
    item.setAttribute("role", "button");
    item.tabIndex = 0;

    let pressTimer = null;
    let startX = 0;
    let startY = 0;
    let longPressed = false;

    const cancelPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
      item.classList.remove("pressing");
    };

    item.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      startX = event.clientX;
      startY = event.clientY;
      longPressed = false;
      item.classList.add("pressing");
      pressTimer = setTimeout(() => {
        pressTimer = null;
        longPressed = true;
        item.classList.remove("pressing");
        navigator.vibrate?.(12);
        openCueActionMenu(cue);
      }, 450);
    });
    item.addEventListener("pointermove", (event) => {
      if (!pressTimer) return;
      if (Math.hypot(event.clientX - startX, event.clientY - startY) > 10) {
        cancelPress();
      }
    });
    item.addEventListener("pointerup", cancelPress);
    item.addEventListener("pointercancel", cancelPress);
    item.addEventListener("pointerleave", cancelPress);
    item.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      cancelPress();
      longPressed = true;
      openCueActionMenu(cue);
    });

    const seekToCue = () => {
      playerMessage({ type: "seek", seconds: cue.start, play: true });
      updateCue(cue.start);
    };
    item.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      if (longPressed) {
        longPressed = false;
        return;
      }
      seekToCue();
    });
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        seekToCue();
      }
    });
    const timestamp = node("span", formatTime(cue.start), "cue-time");
    item.append(timestamp, content);
    cueList.append(item);
  });
  void translateVisibleCues(Math.max(0, activeCue));
  startVisibleTranslations();
  followActiveCue();
}

function updateCue(seconds) {
  if (!Number.isFinite(seconds)) return;
  let low = 0;
  let high = video.cues.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (video.cues[middle].start <= seconds) low = middle + 1;
    else high = middle - 1;
  }
  const index = high >= 0 && seconds < video.cues[high].end ? high : -1;
  if (index === activeCue) return;
  cueList.children[activeCue]?.classList.remove("current");
  activeCue = index;
  renderVideoSubtitles();
  const line = cueList.children[index];
  line?.classList.add("current");
  followActiveCue();
  if (index >= 0) void translateVisibleCues(index);
}

function followActiveCue() {
  if (screen !== "watch" || !cueList?.isConnected) return;
  if (preferences.autoFollow === false) {
    cueList.classList.remove("center-current");
    return;
  }
  if (Date.now() < (video?.manualScrollUntil || 0)) return;
  const line = cueList.children[activeCue];
  const height = cueList.clientHeight;
  if (!line || cueList.hidden || !height || sheet.open) return;

  cueList.classList.add("center-current");
  cueList.style.setProperty("--cue-end-gap", Math.max(0, (height - cueList.lastElementChild.offsetHeight) / 2) + "px");
  const viewport = cueList.getBoundingClientRect();
  const item = line.getBoundingClientRect();
  const offset = item.top + item.height / 2 - viewport.top - height / 2;
  const target = Math.max(0, cueList.scrollTop + offset);
  if (Math.abs(target - cueList.scrollTop) > 1) {
    if (video) video.programmaticScrollUntil = Date.now() + 180;
    cueList.scrollTop = target;
  }
}

function scheduleCueFollow() {
  if (screen !== "watch" || video.cueFollowFrame || preferences.autoFollow === false) return;
  const lesson = video;
  lesson.cueFollowFrame = requestAnimationFrame(() => {
    lesson.cueFollowFrame = 0;
    if (video === lesson) followActiveCue();
  });
}

function translationKey(cue) {
  return [
    preferences.engine,
    sourceLocale(),
    preferences.target,
    cue.text,
  ].join("|");
}

function translationFor(cue, index) {
  if (video.ai?.state.enabled) {
    const translated = video.ai.translations[index ?? video.cues.indexOf(cue)];
    if (translated) return translated;
  }
  return translations.get(translationKey(cue))?.text || "";
}

function repaintCueTranslations() {
  if (!cueList?.isConnected) return;
  for (const [index, item] of Array.from(cueList.children).entries()) {
    const caption = item.querySelector(".cue-translation");
    if (caption && video.cues[index]) caption.textContent = translationFor(video.cues[index], index);
  }
  renderVideoSubtitles();
  scheduleCueFollow();
  void translateVisibleCues(Math.max(0, activeCue));
}

async function translateText(text, from, to, signal, settings = preferences) {
  if (from === to) return text;
  const nativeTranslate = async (engine) => {
    const headers = {};
    if (engine === "microsoft") {
      if (!settings.msKey || !validMsEndpoint(settings.msEndpoint || initialMicrosoftEndpoint))
        throw new Error("请先配置 Microsoft Translator Key 和 Endpoint");
      headers["X-Tubitle-Translation-Key"] = settings.msKey;
      headers["X-Tubitle-Translation-Region"] = settings.msRegion || "";
      headers["X-Tubitle-Translation-Endpoint"] = settings.msEndpoint || initialMicrosoftEndpoint;
    } else if (engine === "google") {
      if (!settings.googleKey) throw new Error("请先配置 Google Translation API Key");
      headers["X-Tubitle-Translation-Key"] = settings.googleKey;
    }
    const data = await json("translate?" + new URLSearchParams({ from, to, text, engine }), { signal, headers });
    return data.translation;
  };
  if (settings.engine !== "platform") return nativeTranslate(settings.engine);
  const discover = () =>
    json("/api/extension/translation", { headers: identityHeaders(), signal });
  async function translate(config) {
    const data = await json("/api/extension/translation", {
      method: "POST",
      signal,
      headers: {
        ...identityHeaders(config.userId),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        source: from === "auto" ? undefined : from,
        target: to,
        expectedRevision: config.revision,
      }),
    });
    return data.translation;
  }
  try {
    translationConfig ??= await discover();
    return await translate(translationConfig);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!error.status || error.status >= 500) return nativeTranslate("keyless");
    if (error.status !== 409) throw error;
    translationConfig = await discover();
    return translate(translationConfig);
  }
}

let visibleObserver;
let visibleTimer;
let visibleRun = 0;
function stopVisibleTranslations() {
  visibleObserver?.disconnect();
  visibleObserver = undefined;
  clearTimeout(visibleTimer);
  visibleRun++;
}

function startVisibleTranslations() {
  if (!("IntersectionObserver" in window) || visibleObserver || !cueList?.children.length ||
      video.mode !== "bilingual" || !video.cues.length) return;
  const list = cueList;
  const visible = new Set();
  visibleObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const index = Number(entry.target.dataset.index);
      if (entry.isIntersecting) visible.add(index);
      else visible.delete(index);
    }
    const run = ++visibleRun;
    clearTimeout(visibleTimer);
    visibleTimer = setTimeout(async () => {
      for (const index of [...visible].sort((a, b) => a - b)) {
        if (run !== visibleRun || screen !== "watch" || cueList !== list) return;
        await translateCue(index);
      }
    }, 220);
  }, { root: list, threshold: 0.25 });
  for (const item of list.children) visibleObserver.observe(item);
}

let translationRun = 0;
async function translateVisibleCues(start) {
  const run = ++translationRun;
  const lesson = video;
  for (let index = start; index < start + 3; index++) {
    if (run !== translationRun || lesson !== video || screen !== "watch") return;
    await translateCue(index);
  }
}

async function translateCue(index) {
  const lesson = video;
  const cue = lesson?.cues[index];
  if (!cue || cue.text.length > 1200 || lesson.mode !== "bilingual" ||
      lesson.ai?.state.enabled) return;
  const key = translationKey(cue);
  let state = translations.get(key);
  if (!state) {
    state = {};
    translations.set(key, state);
    state.pending = translateText(cue.text, sourceLocale(), preferences.target)
      .then((text) => {
        state.text = text || "";
      })
      .catch((error) => {
        state.text = "";
        state.error = error.message || "翻译暂不可用";
        state.failedAt = now();
      })
      .finally(() => {
        state.pending = null;
      });
  }
  const caption = cueList?.children[index]?.querySelector(".cue-translation");
  if (caption && state.pending && index === activeCue)
    caption.textContent = visibleLabel("正在翻译…");
  await state.pending;
  if (
    screen !== "watch" ||
    video !== lesson ||
    key !== translationKey(cue) ||
    !caption?.isConnected
  )
    return;
  if (lesson.ai?.state.enabled) return;
  if (state.text) {
    caption.textContent = state.text;
    if (index === activeCue) renderVideoSubtitles();
  } else if (index === activeCue) {
    const retry = button("重试", () => {
      translations.delete(key);
      void translateCue(index);
    });
    caption.replaceChildren(document.createTextNode(localizedError(state.error, "翻译暂不可用")), retry);
  }
  if (index <= activeCue || index === lesson.cues.length - 1) scheduleCueFollow();
}

const dictionaryNames = {
  "free-dictionary": "FreeDictionaryAPI.com",
  bing: "必应词典",
  youdao: "有道词典",
  wordnet: "Open English WordNet",
};

function dictionarySection(parent, name, href) {
  const section = node("section", null, "dictionary-source");
  const heading = row(node("h3", name, "full"));
  if (href) {
    const external = link("↗", href, "quiet button");
    external.setAttribute("aria-label", visibleLabel("在 {0} 查看", name));
    heading.append(external);
  }
  const content = node("div");
  section.append(heading, content);
  parent.append(section);
  return content;
}

function showSenses(parent, result, word, { showLemma = false, showTranslations = false } = {}) {
  parent.replaceChildren();
  if (!result?.senses?.length)
    return parent.append(node("p", "此词典未找到词条", "muted"));
  if (!showLemma && result.lemma && result.lemma !== word)
    parent.append(node("p", visibleLabel("按原形查到：{0}", result.lemma), "muted"));
  const pronunciation = [showLemma && result.lemma, ...(result.phonetics || [])].filter(Boolean);
  if (pronunciation.length) parent.append(contentNode("p", pronunciation.join(" · "), "muted"));
  const senses = node("ol");
  for (const sense of result.senses) {
    const item = node("li");
    if (sense.partOfSpeech) item.append(node("strong", sense.partOfSpeech));
    for (const [index, text] of (sense.definitions || []).entries()) {
      item.append(contentNode("p", text));
      const translation = showTranslations && sense.definitionTranslations?.[index];
      if (translation && translation !== text) {
        const gloss = contentNode("p", translation, "dictionary-definition-translation");
        gloss.dir = "auto";
        gloss.lang = result.translationLanguage || "";
        item.append(gloss);
      }
    }
    for (const text of sense.examples || []) {
      const quote = node("blockquote");
      const example = contentNode("i", text);
      example.dir = "auto";
      quote.append(example);
      item.append(quote);
    }
    senses.append(item);
  }
  parent.append(senses);
}

function wordnetCredit() {
  const credit = node("p", null, "muted dictionary-credit");
  credit.append(
    link(
      "Open English WordNet",
      "https://github.com/globalwordnet/english-wordnet/blob/main/LICENSE.md",
      "sublink",
    ),
    document.createTextNode(" / "),
    link(
      "Princeton WordNet",
      "https://github.com/globalwordnet/english-wordnet/blob/main/WNDB_License.txt",
      "sublink",
    ),
    document.createTextNode(" · "),
    link(
      "CC BY 4.0",
      "https://creativecommons.org/licenses/by/4.0/",
      "sublink",
    ),
  );
  return credit;
}

function freeDictionaryCredit(sourceUrl) {
  const credit = node("p", null, "muted dictionary-credit");
  credit.append(link("FreeDictionaryAPI.com", "https://freedictionaryapi.com", "sublink"),
    document.createTextNode(" · "),
    link("Wiktionary (CC BY-SA 4.0)", sourceUrl || "https://en.wiktionary.org", "sublink"));
  return credit;
}

function dictionaryHref(provider, word) {
  if (provider === "free-dictionary") return TubitlePanel.wiktionaryEntryUrl(word);
  if (provider === "bing")
    return "https://www.bing.com/dict/search?q=" + encodeURIComponent(word);
  if (provider === "youdao")
    return "https://dict.youdao.com/result?word=" + encodeURIComponent(word);
  return "https://en-word.net/lemma/" + encodeURIComponent(word);
}

async function translateFreeDictionary(result, language, signal) {
  const cache = new Map();
  let failed = false;
  result.translationLanguage = language;
  for (const sense of result.senses) {
    sense.definitionTranslations = [];
    for (const definition of sense.definitions) {
      signal.throwIfAborted();
      if (!cache.has(definition)) {
        let translation = null;
        try {
          const text = (await translateText(definition, "en", language, signal))?.trim();
          if (!text) failed = true;
          else if (text !== definition && !definition.split(" — ").includes(text)) translation = text;
        } catch {
          signal.throwIfAborted();
          failed = true;
        }
        cache.set(definition, translation);
      }
      sense.definitionTranslations.push(cache.get(definition));
    }
  }
  return failed;
}

async function lookupOnline(provider, word, language) {
  if (provider === "free-dictionary") {
    const url = "dictionary?" + new URLSearchParams({ provider, word, language: language.split("-")[0] });
    const response = await localFetch(url);
    if (response.status === 404) return { lemma: word, senses: [] };
    if (!response.ok) throw new Error("词典暂不可用");
    return TubitlePanel.parseFreeDictionary(await response.json(), word);
  }
  if (provider === "wordnet")
    return json("/api/wordnet?word=" + encodeURIComponent(word));
  const queryLanguage =
    language.split("-")[0] === "zh" ? "en" : language.split("-")[0];
  if (
    (provider === "bing" && !["en", "zh"].includes(language.split("-")[0])) ||
    (provider === "youdao" && !["en", "ja", "ko", "fr"].includes(queryLanguage))
  )
    throw new Error("此词典不支持所选词条语言");
  const response = await localFetch(
    "dictionary?" +
      new URLSearchParams({ provider, word, language: queryLanguage }),
  );
  if (!response.ok) throw new Error("词典暂不可用");
  if (provider === "bing") {
    const html = new DOMParser().parseFromString(
      await response.text(),
      "text/html",
    );
    const lemma = html.querySelector("#headword h1")?.textContent.trim();
    if (!lemma) throw new Error("词典未返回可读内容");
    const senses = [...html.querySelectorAll(".qdef > ul > li")]
      .map((item) => ({
        partOfSpeech: item.querySelector(".pos")?.textContent.trim() || "",
        definitions: [item.querySelector(".def")?.textContent.trim()].filter(
          Boolean,
        ),
        examples: [],
      }))
      .filter((item) => item.definitions.length);
    if (senses[0])
      senses[0].examples = [...html.querySelectorAll("#sentenceSeg .se_li")]
        .slice(0, 3)
        .map((item) => item.querySelector(".sen_en")?.textContent.trim())
        .filter(Boolean);
    const phonetics = [...html.querySelectorAll(".hd_pr,.hd_prUS")]
      .map((item) => item.textContent.trim())
      .filter(Boolean);
    return { lemma, senses, phonetics };
  }
  const data = await response.json();
  const section =
    data[{ en: "ec", ja: "newjc", ko: "kc", fr: "fc" }[queryLanguage]] ||
    (queryLanguage === "ja" && data.jc);
  const list = (value) =>
    Array.isArray(value)
      ? value
      : value && typeof value === "object"
        ? [value]
        : [];
  const strings = (value) =>
    typeof value === "string"
      ? [value.trim()].filter(Boolean)
      : Array.isArray(value)
        ? value.flatMap(strings)
        : [];
  const words = list(section?.word);
  const senses = words
    .flatMap((item) => [
      ...list(item.trs).map((sense) => ({
        partOfSpeech: typeof sense.pos === "string" ? sense.pos : "",
        definitions: [
          ...strings(sense.tran),
          ...list(sense.tr).flatMap((track) => strings(track.l?.i)),
        ],
        examples: [],
      })),
      ...list(item.sense).flatMap((sense) =>
        list(sense.phrList).map((phrase) => ({
          partOfSpeech: "",
          definitions: strings(phrase.jmsy),
          examples: strings(phrase.lj),
        })),
      ),
    ])
    .filter((sense) => sense.definitions.length);
  return {
    lemma: strings(words[0]?.["return-phrase"]?.l?.i)[0] || word,
    senses,
    phonetics: words.flatMap((item) => [
      ...strings(item.ukphone),
      ...strings(item.usphone),
      ...strings(item.phone),
    ]),
  };
}

let dictionarySpeechSequence = Math.floor(performance.timeOrigin * 1000);
let dictionarySpeechRequested = false;
let dictionarySpeechStatus;

window.onDictionarySpeechUnavailable = (id) => {
  if (String(dictionarySpeechSequence) === id && dictionarySpeechStatus?.isConnected)
    dictionarySpeechStatus.textContent = visibleLabel("设备无法朗读此语言。");
};

function speakDictionaryWord(word, source = "", status) {
  const family = TubitlePanel.dictionaryLanguage(word, source);
  const language = family === "auto" || family === "und" ? "en"
    : source.toLowerCase().split("-")[0] === family ? source : family;
  const sequence = ++dictionarySpeechSequence;
  dictionarySpeechRequested = true;
  dictionarySpeechStatus = status;
  if (status) status.textContent = "";
  audio?.pause();
  const params = new URLSearchParams({ sequence: String(sequence), word, language });
  void localFetch("dictionary-speech?" + params)
    .then((response) => {
      if (!response.ok) throw new Error();
    })
    .catch(() => window.onDictionarySpeechUnavailable(String(sequence)));
}

function stopDictionarySpeech() {
  if (!dictionarySpeechRequested) return;
  dictionarySpeechRequested = false;
  dictionarySpeechStatus = undefined;
  void localFetch("dictionary-speech?sequence=" + ++dictionarySpeechSequence).catch(() => {});
}

function showOfflineEntry(parent, result, queryEntry) {
  const entry = node("iframe", null, "offline-entry");
  entry.title = visibleLabel("离线词典释义");
  entry.setAttribute("sandbox", "allow-same-origin");
  entry.addEventListener(
    "load",
    () => {
      const root = entry.contentDocument;
      if (!root) return;
      const css = root.createElement("style");
      css.textContent =
        "body{margin:0;padding:4px;font:15px/1.55 system-ui;overflow-wrap:anywhere}table{max-width:100%}" +
        result.css;
      root.head.append(css);
      root.body.innerHTML = result.html;
      const resize = () => {
        entry.style.height = Math.max(90, root.body.scrollHeight + 8) + "px";
      };
      resize();
      root.body.addEventListener("click", (event) => {
        const target = event.target.closest("[data-sound],[data-entry]");
        if (!target) return;
        event.preventDefault();
        if (target.dataset.entry) return queryEntry(target.dataset.entry);
        if (!audioUrls.includes(target.dataset.audioUrl))
          return toast("请选取配套的 MDD 发音资源");
        stopDictionarySpeech();
        audio?.pause();
        audio = new Audio(target.dataset.audioUrl);
        void audio.play().catch(() => toast("发音格式暂不支持"));
      });
    },
    { once: true },
  );
  entry.srcdoc = "<!doctype html><html><head></head><body></body></html>";
  parent.replaceChildren(entry);
}

async function lookupWord(word, cue, { pronounce = false } = {}) {
  const lesson = video;
  const owner = account?.userId;
  const comment = cue.origin === "comment";
  const from = comment ? TubitlePanel.dictionaryLanguage(cue.text, sourceLocale()) : sourceLocale();
  const to = preferences.target;
  const translation = comment ? cue.translation : translationFor(cue);
  window.pauseVideo();
  const body = openSheet("查词", "dictionary");
  const controller = dictionaryController = new AbortController();
  const current = lookupEpoch;
  const record = comment ? null : makeRecord("word", word, cue, lesson, from, to, translation);
  if (record) saveRecord(record, owner, false);
  const speechStatus = node("p", null, "dictionary-speech-status muted");
  speechStatus.setAttribute("role", "status");
  const speaker = iconButton("audio", "使用设备语音朗读", () => speakDictionaryWord(word, from, speechStatus));
  speaker.title = visibleLabel("使用设备语音朗读");
  const headword = row(contentNode("h2", word), speaker);
  headword.classList.add("dictionary-headword");
  const heading = row(headword);
  heading.classList.add("dictionary-lookup-heading");
  if (to === "en")
    heading.append(
      link(
        "在朗文查看 ↗",
        "https://www.ldoceonline.com/search/?q=" + encodeURIComponent(word),
        "sublink",
      ),
    );
  body.append(heading, speechStatus);
  const context = node("section", null, "context");
  context.append(node("h3", comment ? "评论原文" : "视频原句"), highlightedExpression(cue.text, word));
  if (translation && translation !== cue.text) context.append(contentNode("p", translation, "muted"));
  body.append(context);
  if (pronounce) speakDictionaryWord(word, from, speechStatus);
  const offline = await TubitlePanel.getOfflineDictionaryFile().catch(
    () => undefined,
  );
  if (lookupEpoch !== current) return;
  if (offline) {
    const content = dictionarySection(body, "离线词典");
    content.textContent = visibleLabel("正在查询…");
    void TubitlePanel.lookup(word)
      .then((result) => {
        if (lookupEpoch !== current) {
          for (const url of result.urls || []) URL.revokeObjectURL(url);
          return;
        }
        if (!result.html)
          content.textContent = visibleLabel("离线词典中没有找到完全匹配的词条");
        else {
          audioUrls.push(...result.urls);
          showOfflineEntry(content, result, (entry) => lookupWord(entry, cue));
        }
        if (result.suggestions?.length) {
          const related = dictionarySection(body, "相关词条");
          related.append(row(...result.suggestions.map((entry) => {
            const control = button("", () => lookupWord(entry, cue));
            control.textContent = entry;
            return control;
          })));
        }
      })
      .catch((error) => {
        if (lookupEpoch === current) content.textContent = visibleLabel(error.message);
      });
  }
  const tasks = Object.keys(dictionaryNames)
    .filter((provider) => preferences.providers.includes(provider))
    .map(async (provider) => {
      const target = dictionarySection(
        body,
        dictionaryNames[provider],
        dictionaryHref(provider, word),
      );
      target.textContent = visibleLabel("正在查询…");
      const free = provider === "free-dictionary";
      async function load() {
        let result;
        let translated = false;
        function snapshot() {
          if (!result?.senses?.length) return null;
          return {
            provider,
            name: dictionaryNames[provider],
            language: provider === "wordnet" || free ? "en" : translated ? to : "zh",
            ...(free ? { sourceUrl: result.sourceUrl, translationLanguage: result.translationLanguage } : {}),
            lemma: String(result.lemma || word).slice(0, 200),
            phonetics: result.phonetics?.slice(0, 3).map((value) => value.slice(0, 200)),
            senses: result.senses.slice(0, free ? 20 : 6).map((sense) => ({
              partOfSpeech: sense.partOfSpeech.slice(0, 100),
              definitions: sense.definitions.slice(0, 3).map((value) => value.slice(0, 800)),
              ...(sense.definitionTranslations ? { definitionTranslations: sense.definitionTranslations
                .slice(0, 3).map((value) => value ? value.slice(0, 800) : null) } : {}),
              examples: sense.examples.slice(0, 1).map((value) => value.slice(0, 400)),
            })),
          };
        }
        try {
          result = await lookupOnline(provider, word, from);
          if (lookupEpoch !== current) return snapshot();
          function paintResult() {
            showSenses(target, result, word, { showTranslations: free });
            if (provider === "wordnet" && result.senses?.length) target.append(wordnetCredit());
            if (free && result.senses?.length) target.append(freeDictionaryCredit(result.sourceUrl));
          }
          if (free && result.senses?.length && !/^en(?:-|$)/i.test(to)) {
            paintResult();
            const progress = node("p", "正在翻译…", "muted");
            progress.setAttribute("role", "status");
            target.append(progress);
            const failed = await translateFreeDictionary(result, to, controller.signal);
            if (lookupEpoch !== current) return snapshot();
            paintResult();
            if (failed) target.append(node("p", "释义翻译失败，显示原文。", "muted"),
              button("重试", () => void load()));
          }
          if (
            provider !== "wordnet" && provider !== "free-dictionary" &&
            !to.startsWith("zh") &&
            result.senses?.length
          ) {
            try {
              const original = result.senses.slice(0, 6);
              const jobs = [];
              const nextSenses = original.map((sense) => ({
                ...sense,
                definitions: [...sense.definitions],
                examples: [...sense.examples],
              }));
              for (const sense of nextSenses) {
                for (const field of ["definitions", "examples"]) {
                  sense[field].forEach((text, index) => {
                    if (/\p{Script=Han}/u.test(text)) {
                      jobs.push(async () => {
                        sense[field][index] = await translateText(text, "zh", to);
                      });
                    }
                  });
                }
              }
              let cursor = 0;
              await Promise.all(
                Array.from({ length: Math.min(2, jobs.length) }, async () => {
                  while (cursor < jobs.length) {
                    const job = jobs[cursor++];
                    await job();
                  }
                }),
              );
              result.senses = nextSenses;
              translated = true;
            } catch {
              if (current === lookupEpoch) toast("部分释义翻译失败，显示原文");
            }
          }
          if (lookupEpoch === current && (!free || !result.translationLanguage)) paintResult();
          return snapshot();
        } catch (error) {
          if (controller.signal.aborted) return snapshot();
          if (lookupEpoch === current)
            target.replaceChildren(
              node(
                "p",
                error.status === 401 ? "登录后查看在线释义" : error.message,
                "muted",
              ),
              button("重试", () => void load()),
            );
          return null;
        }
      }
      return load();
    });
  if (preferences.custom.length) {
    const content = dictionarySection(body, "用户自定义词典");
    const buttons = preferences.custom.flatMap((item) => {
      try {
        const url = new URL(
          item.url.replaceAll("{word}", "WORD"),
        );
        const template = TubitlePanel.parseCustomDictionaryUrl(url.href);
        return template ? [link(item.name + " ↗", TubitlePanel.customDictionaryUrl(template, word))] : [];
      } catch {
        return [];
      }
    });
    content.append(row(...buttons));
  }
  const snapshots = (await Promise.all(tasks)).filter(Boolean);
  if (record) {
    if (snapshots.length) {
      let saved = snapshotPrefix + JSON.stringify(snapshots);
      while (saved.length > 50000) {
        const largest = snapshots.reduce((entry, next) =>
          next.senses.length > entry.senses.length ? next : entry);
        if (!largest || !largest.senses.length) break;
        largest.senses.pop();
        saved = snapshotPrefix + JSON.stringify(snapshots);
      }
      record.analysis = saved;
    }
    saveRecord(record, owner);
  }
  if (typeof saveMobileHistory === "function") {
    const firstSense = snapshots
      .flatMap((entry) => entry.senses || [])
      .find((s) => s?.definitions?.length);
    const preview =
      firstSense?.translations?.[0] ||
      firstSense?.definitions?.[0] ||
      translationFor(cue) ||
      "";
    const phonetic = snapshots.find((e) => e.phonetics?.length)?.phonetics?.[0]?.text || "";
    void saveMobileHistory({
      id: (record?.clientRecordId || globalThis.crypto.randomUUID()) + ":word",
      category: "words",
      createdAt: Date.now(),
      word: String(word || "").trim(),
      phonetic,
      preview: String(preview).slice(0, 180),
      context: String(cue?.text || "").slice(0, 800),
      snapshots: snapshots.slice(0, 4),
      sourceLanguage: sourceLocale(),
      videoId: video?.id || "",
      videoTitle: video?.title || "",
      startSeconds: Math.max(0, Math.floor(Number(cue?.start) || 0)),
    });
  }
}

function makeRecord(
  kind,
  text,
  cue,
  lesson,
  sourceLanguage,
  targetLanguage,
  translation,
) {
  const startSeconds = Math.floor(cue.start);
  const end = Math.ceil(cue.end);
  return {
    clientRecordId: globalThis.crypto.randomUUID(),
    kind,
    text: text.slice(0, 2000),
    sourceLanguage,
    targetLanguage,
    context: cue.text.slice(0, 4000),
    translation: translation.slice(0, 4000),
    note: "",
    analysis: "",
    videoId: lesson.id,
    videoTitle: lesson.title.slice(0, 300),
    startSeconds,
    endSeconds: end > startSeconds && end <= 604800 ? end : null,
    createdAt: new Date().toISOString(),
    status: "new",
  };
}

function saveRecord(record, owner, schedule = true) {
  if (deletingRecords.has(recordKey(record, owner))) return;
  if (owner && account?.userId !== owner) return;
  const key = queueKey(owner || "");
  const previous = read(key, []);
  const existing = previous.find(
    (entry) => entry.clientRecordId === record.clientRecordId,
  );
  if (schedule && record.kind === "word" && !existing) return;
  const value = { ...record, waitingForDictionary: !schedule };
  write(
    key,
    [
      value,
      ...previous.filter(
        (entry) => entry.clientRecordId !== record.clientRecordId,
      ),
    ].slice(0, 1000),
  );
  if (screen === "watch" && video?.id === record.videoId) video.pdfRecords.set(record.clientRecordId, value);
  if (schedule && owner) void syncQueue();
}

async function syncQueue() {
  const owner = account?.userId;
  if (!owner || syncing) return;
  syncing = true;
  try {
    const key = queueKey(owner);
    for (const record of read(key, []).slice().reverse()) {
      if (account?.userId !== owner) break;
      if (deletingRecords.has(recordKey(record, owner)) ||
          !read(key, []).some((item) => item.clientRecordId === record.clientRecordId)) continue;
      if (
        record.waitingForDictionary &&
        now() - Date.parse(record.createdAt) < 120000
      )
        continue;
      const { createdAt, status, waitingForDictionary, ...body } = record;
      try {
        const task = json("/api/extension/learning", {
          method: "POST",
          headers: {
            ...identityHeaders(owner),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
        recordUpload = { key: recordKey(record, owner), task };
        await task;
        write(
          key,
          read(key, []).filter(
            (entry) => entry.clientRecordId !== record.clientRecordId,
          ),
        );
        if (screen === "library") void refreshLibrary();
      } catch (error) {
        if (error.status === 403)
          toast(error.message || "已达到同步额度，记录保留在设备上");
        break;
      } finally {
        recordUpload = undefined;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } finally {
    syncing = false;
  }
}

function analysisSections(value, language = preferences.target) {
  return TubitlePanel.analysisSections(value, language);
}

function appendAnalysisText(target, text) {
  let end = 0;
  for (const match of text.matchAll(/\*\*([^*]+)\*\*/gu)) {
    target.append(text.slice(end, match.index));
    const emphasis = node("strong");
    emphasis.textContent = match[1];
    target.append(emphasis);
    end = match.index + match[0].length;
  }
  target.append(text.slice(end));
}

function showAnalysis(target, value, language = preferences.target) {
  const sections = analysisSections(value, language).flatMap(({ heading, lines, list }) => {
    if (!lines.length) return [];
    const block = node("section", null, "analysis-section");
    if (heading) block.append(node("h3", heading));
    const entries = list ? node("ul", null, "analysis-entries") : block;
    for (const text of lines) {
      const row = node(list ? "li" : "p");
      row.dir = "auto";
      row.lang = language || "";
      const entry = (heading === "词汇" || heading === "短语") &&
        /^(?:\*\*)?([^:：*]{1,64}?)(?:\*\*)?[:：](?:\*\*)?\s*(.+)$/u.exec(text);
      if (entry) {
        const term = node("strong", null, "analysis-term");
        term.textContent = entry[1].trim();
        row.append(term, "：");
        appendAnalysisText(row, entry[2]);
      } else appendAnalysisText(row, text);
      entries.append(row);
    }
    if (list) block.append(entries);
    return [block];
  });
  target.replaceChildren(...sections);
}

const analysisGuestTokenKey = "tubitleAnalysisGuest";

async function openAnalysis(cue) {
  const owner = account?.userId;
  if (cue.text.length > 2000) return toast("句子过长");
  const lesson = video;
  const targetLanguage = preferences.target;
  const sourceLanguage = sourceLocale();
  window.pauseVideo();
  let result = "";
  const copy = button("复制到笔记", async () => {
    const sections = analysisSections(result, targetLanguage).map((entry) =>
      [entry.heading, ...entry.lines].filter(Boolean).join("\n"),
    );
    try {
      const text = [visibleLabel("原句：{0}", cue.text), ...sections].join("\n\n");
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const field = node("textarea");
        field.value = text;
        body.append(field);
        field.select();
        try {
          if (!document.execCommand("copy"))
            throw new Error("Copy unavailable");
        } finally {
          field.remove();
        }
      }
      toast("已复制");
    } catch {
      toast("复制失败");
    }
  });
  setIconLabel(copy, "copy", "复制到笔记");
  copy.classList.add("outline");
  const body = openSheet("句子解析", "analysis", copy);
  const context = node("section", null, "context");
  const original = node("p");
  original.textContent = cue.text;
  original.dir = "auto";
  context.append(node("h3", cue.origin === "comment" ? "评论原文" : "原句"), original);
  const output = node("div");
  const progress = node("p", "正在获取解析…", "muted");
  body.append(context, output, progress);
  const controller = new AbortController();
  analysisController = controller;
  try {
    const requestId = crypto.randomUUID();
    const send = async () => {
      let guestToken = localStorage.getItem(analysisGuestTokenKey);
      if (!owner && !guestToken) {
        const admission = await fetch("/api/extension/analysis", {
          signal: controller.signal, headers: identityHeaders(),
        });
        const payload = await admission.json();
        guestToken = payload.data?.guestToken;
        if (!admission.ok || !guestToken)
          throw new Error(payload.message || "匿名分析暂不可用，请稍后重试");
        localStorage.setItem(analysisGuestTokenKey, guestToken);
      }
      return fetch("/api/extension/analysis", {
        method: "POST",
        signal: controller.signal,
        headers: {
          ...identityHeaders(owner),
          ...(guestToken ? { "X-Tubitle-Analysis-Guest": guestToken } : {}),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sentence: cue.text, targetLanguage, requestId }),
      });
    };
    let response = await send();
    if (!owner && response.status === 401 &&
        (await response.clone().json().catch(() => null))?.data?.reason === "GUEST_TOKEN_REQUIRED") {
      localStorage.removeItem(analysisGuestTokenKey);
      response = await send();
    }
    if (!response.ok || !response.body)
      throw new Error((await response.json()).message || "解析请求失败");
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let pending = "",
      completed = false,
      terminal = false;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        pending += chunk.value;
        if (pending.length > 160000) throw new Error("解析结果过长");
        const lines = pending.split("\n");
        pending = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (raw === "[DONE]") {
            terminal = true;
            continue;
          }
          const payload = JSON.parse(raw);
          if (payload.error)
            throw new Error(payload.error.message || "解析失败");
          const choice = payload.choices?.[0];
          if (choice?.finish_reason === "stop") completed = true;
          result += choice?.delta?.content || "";
          if (result.length > 50000) throw new Error("解析结果过长");
        }
        showAnalysis(output, result, targetLanguage);
        progress.textContent = visibleLabel("正在生成…");
      }
    } finally {
      reader.releaseLock();
    }
    if (!completed || !terminal || !result.trim())
      throw new Error("解析未完整完成");
    progress.textContent = visibleLabel("解析完成");
    if (typeof saveMobileHistory === "function") {
      const parsedTrans =
        analysisSections(result, targetLanguage)
          .find((part) => part.heading === "翻译")
          ?.lines.join(" ") ||
        translationFor(cue) ||
        "";
      void saveMobileHistory({
        id: globalThis.crypto.randomUUID() + ":sentence",
        category: "sentences",
        createdAt: Date.now(),
        sentence: String(cue?.text || "").slice(0, 1000),
        translation: String(parsedTrans).slice(0, 500),
        analysis: result,
        targetLanguage,
        videoId: lesson?.id || "",
        videoTitle: lesson?.title || "",
        startSeconds: Math.max(0, Math.floor(Number(cue?.start) || 0)),
      });
    }
    if (!owner || cue.origin === "comment") return;
    const record = makeRecord(
      "sentence",
      cue.text,
      cue,
      lesson,
      sourceLanguage,
      targetLanguage,
      translationFor(cue),
    );
    record.analysis = result;
    saveRecord(record, owner);
  } catch (error) {
    if (!controller.signal.aborted)
      progress.textContent = localizedError(error.message, "解析失败");
  } finally {
    if (analysisController === controller) analysisController = null;
  }
}

let libraryList, libraryMore, openLibraryRow;

function recordKey(record, owner) {
  return (owner || "") + ":" + (record.clientRecordId || record.id);
}

async function deleteLibraryRecord(record, control) {
  const owner = account?.userId;
  const key = recordKey(record, owner);
  if (deletingRecords.has(key)) return;
  control.disabled = true;
  deletingRecords.add(key);
  try {
    if (recordUpload?.key === key) await recordUpload.task.catch(() => {});
    if (owner !== account?.userId) return;
    if (owner) {
      const params = new URLSearchParams(record.id ? { id: record.id } : { clientRecordId: record.clientRecordId });
      await json("/api/learning?" + params, {
        method: "DELETE", headers: { "X-Tubitle-Account": owner },
      });
    }
    if (owner !== account?.userId) return;
    const queue = queueKey(owner || "");
    write(queue, read(queue, []).filter((item) => item.clientRecordId !== record.clientRecordId));
    video?.pdfRecords?.delete(record.clientRecordId);
    records = records.filter((item) => recordKey(item, owner) !== key);
    if (screen === "library") void refreshLibrary();
  } catch {
    if (owner === account?.userId) toast("删除失败，请重试");
  } finally {
    deletingRecords.delete(key);
    control.disabled = false;
  }
}

function librarySwipe(control, record) {
  const container = node("div", null, "library-swipe");
  const remove = button("删除", () => void deleteLibraryRecord(record, remove), "library-delete");
  const reveal = (show) => {
    if (show && openLibraryRow !== container) openLibraryRow?.classList.remove("revealed");
    openLibraryRow = show ? container : openLibraryRow === container ? null : openLibraryRow;
    container.classList.toggle("revealed", show);
  };
  let start, moved, suppress = false;
  control.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    suppress = moved = false;
  });
  control.addEventListener("pointermove", (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = start.x - event.clientX;
    const dy = Math.abs(start.y - event.clientY);
    if (dy > 14 && dy > Math.abs(dx)) start = null;
    else if (Math.abs(dx) > Math.max(12, dy)) {
      if (!moved && event.isTrusted) control.setPointerCapture(event.pointerId);
      moved = true;
      reveal(dx > 0);
    }
  });
  control.addEventListener("pointerup", () => { suppress = moved; start = null; });
  control.addEventListener("pointercancel", () => { start = null; moved = false; });
  control.addEventListener("click", (event) => {
    if (suppress || container.classList.contains("revealed")) {
      event.stopImmediatePropagation();
      if (!suppress) reveal(false);
      suppress = false;
    }
  }, true);
  remove.addEventListener("focus", () => reveal(true));
  container.append(remove, control);
  return container;
}
function safeHttpUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function recordSourceType(record) {
  const raw = String(record?.sourceType || "").toLowerCase();
  if (["youtube", "epub", "web", "dictionary"].includes(raw)) return raw;
  return code.test(record?.videoId || "") ? "youtube" : "dictionary";
}

function recordSourceMeta(record) {
  const type = recordSourceType(record);
  if (type === "epub") {
    let chapter = "";
    if (typeof record?.sourceAnchor === "string" && record.sourceAnchor.startsWith("{")) {
      try {
        const parsed = JSON.parse(record.sourceAnchor);
        chapter = String(parsed.chapterTitle || parsed.chapter || "").trim();
      } catch {}
    }
    return {
      type,
      short: "EPUB",
      label: "EPUB 书籍",
      badgeClass: "is-epub",
      subtitle: [record?.sourceTitle || "EPUB 书籍", chapter].filter(Boolean).join(" · "),
      href: "",
    };
  }
  if (type === "web") {
    const href = safeHttpUrl(record?.sourceUrl);
    let host = "";
    if (href) {
      try {
        host = new URL(href).hostname.replace(/^www\./i, "");
      } catch {}
    }
    return {
      type,
      short: "网页",
      label: "网页摘录",
      badgeClass: "is-web",
      subtitle: host ? visibleLabel("来自 {0}", host) : (record?.sourceTitle || visibleLabel("网页摘录")),
      href,
    };
  }
  if (type === "dictionary") {
    return {
      type,
      short: "词典",
      label: "词典查词",
      badgeClass: "is-dict",
      subtitle: visibleLabel("来自词典查词"),
      href: "",
    };
  }
  return {
    type: "youtube",
    short: "YouTube",
    label: "YouTube",
    badgeClass: "is-youtube",
    subtitle: record?.videoTitle || "",
    href: "",
  };
}

function allRecords() {
  const server = new Set(records.map((record) => record.clientRecordId));
  const local = read(queueKey(), []).filter(
    (record) => !server.has(record.clientRecordId),
  );
  return [...records, ...local]
    .filter(
      (record) =>
        (!filter || filter === record.kind) &&
        (!sourceFilter || sourceFilter === recordSourceType(record)) &&
        (!query ||
          [record.text, record.context, record.translation, record.sourceTitle, record.sourceUrl].some((value) =>
            value?.toLowerCase().includes(query.toLowerCase()),
          )),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function paintLibrarySummary() {
  if (!librarySummaryEl?.isConnected) return;
  let total = 0;
  let words = 0;
  let sentences = 0;
  let mastered = 0;
  if (librarySummary) {
    total = Number(librarySummary.total) || 0;
    words = Number(librarySummary.words) || 0;
    sentences = Number(librarySummary.sentences) || 0;
    mastered = Number(librarySummary.mastered) || 0;
  } else {
    const local = read(queueKey(), []);
    total = local.length;
    words = local.filter((r) => r.kind === "word").length;
    sentences = local.filter((r) => r.kind === "sentence").length;
    mastered = local.filter((r) => r.status === "mastered").length;
  }
  const metrics = [
    [total, "已收藏表达"],
    [words, "单词"],
    [sentences, "句子"],
    [mastered, "已掌握"],
  ];
  librarySummaryEl.replaceChildren(
    ...metrics.map(([value, label]) => {
      const cell = node("div", null, "library-stat");
      cell.append(
        contentNode("strong", localeNumber(value), "library-stat-num"),
        node("span", label, "library-stat-label")
      );
      return cell;
    })
  );
}

function renderLibrary() {
  renderHeader("学习库", false);
  $("bar").classList.add("study-bar");

  // Pull-to-refresh indicator
  const pullIndicator = node("div", null, "library-pull-indicator");
  const pullText = node("span", "下拉刷新", "library-pull-text");
  pullIndicator.append(pullText);
  main.append(pullIndicator);

  // 4-Metric Summary Card (matching Web Learning Library)
  librarySummaryEl = node("section", null, "library-summary");
  librarySummaryEl.setAttribute("aria-label", visibleLabel("学习统计"));
  paintLibrarySummary();
  main.append(librarySummaryEl);

  const toolbar = node("div", null, "library-toolbar");
  const searchBox = node("div", null, "library-search-field");
  const search = node("input");
  search.type = "search";
  search.placeholder = visibleLabel("搜索词句");
  search.setAttribute("aria-label", visibleLabel("搜索词句"));
  search.maxLength = 100;
  search.value = query;
  const clear = iconButton("close", visibleLabel("清空搜索"), () => {
    search.value = "";
    clear.hidden = true;
    search.focus({ preventScroll: true });
    applyCriteria(filter);
  });
  clear.hidden = !search.value;
  searchBox.append(icon("search"), search, clear);

  let timer;
  const filterRow = node("div", null, "library-filter-row");
  const filters = node("div", null, "library-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", visibleLabel("记录类型"));

  const sourceSelect = node("select", null, "library-source-select");
  sourceSelect.setAttribute("aria-label", visibleLabel("来源筛选"));
  for (const [value, label] of [
    ["", "全部来源"],
    ["youtube", "YouTube"],
    ["epub", "EPUB 书籍"],
    ["web", "网页摘录"],
    ["dictionary", "词典查词"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = visibleLabel(label);
    if (value === sourceFilter) option.selected = true;
    sourceSelect.append(option);
  }

  function applyCriteria(value, nextSource = sourceFilter) {
    clearTimeout(timer);
    if (
      !search.isConnected ||
      (query === search.value.trim() && filter === value && sourceFilter === nextSource)
    )
      return;
    query = search.value.trim();
    filter = value;
    sourceFilter = nextSource;
    libraryScroll = 0;
    main.scrollTop = 0;
    for (const control of filters.children)
      control.setAttribute("aria-pressed", String(control.dataset.filter === filter));
    void refreshLibrary();
  }
  sourceSelect.addEventListener("change", () => applyCriteria(filter, sourceSelect.value));
  search.addEventListener("input", () => {
    clear.hidden = !search.value;
    clearTimeout(timer);
    timer = setTimeout(() => applyCriteria(filter), 250);
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyCriteria(filter);
      search.blur();
    }
  });
  for (const [value, label] of [["", "全部"], ["word", "单词"], ["sentence", "句子"]]) {
    const control = button(label, () => applyCriteria(value));
    control.dataset.filter = value;
    control.setAttribute("aria-pressed", String(filter === value));
    filters.append(control);
  }
  filterRow.append(filters, sourceSelect);
  toolbar.append(searchBox, filterRow);
  main.append(toolbar);
  if (!account) main.append(studyCard(studyRow("登录以同步学习记录", () => showAuth({ fromApp: true }), { glyph: "user" })));

  libraryList = node("div", null, "library-records");
  libraryFooterEl = node("div", null, "library-load-footer");
  libraryMore = button("点击重试", () => void loadPage(), "library-more");
  libraryMore.hidden = true;
  const loadHint = node("span", "", "library-load-hint");
  libraryFooterEl.append(loadHint, libraryMore);
  main.append(libraryList, libraryFooterEl);

  // Pull-to-refresh gesture on #main
  let pullStartY = null;
  let pullDistance = 0;
  let refreshing = false;
  const PULL_THRESHOLD = 52;

  const resetPull = () => {
    pullStartY = null;
    pullDistance = 0;
    pullIndicator.style.height = "0px";
    pullIndicator.classList.remove("ready", "refreshing");
  };

  const onTouchStart = (event) => {
    if (screen !== "library" || refreshing || event.touches.length !== 1) return;
    if (main.scrollTop <= 0) {
      pullStartY = event.touches[0].clientY;
      pullDistance = 0;
    } else {
      pullStartY = null;
    }
  };
  const onTouchMove = (event) => {
    if (pullStartY === null || refreshing || screen !== "library") return;
    const dy = event.touches[0].clientY - pullStartY;
    if (dy <= 0 || main.scrollTop > 0) {
      resetPull();
      return;
    }
    pullDistance = Math.min(76, dy * 0.45);
    pullIndicator.style.height = `${Math.round(pullDistance)}px`;
    const ready = pullDistance >= PULL_THRESHOLD;
    pullIndicator.classList.toggle("ready", ready);
    pullText.textContent = visibleLabel(ready ? "松开刷新" : "下拉刷新");
  };
  const onTouchEnd = () => {
    if (pullStartY === null || refreshing) return;
    const shouldRefresh = pullDistance >= PULL_THRESHOLD;
    pullStartY = null;
    pullDistance = 0;
    if (!shouldRefresh) {
      resetPull();
      return;
    }
    refreshing = true;
    pullIndicator.style.height = "40px";
    pullIndicator.classList.remove("ready");
    pullIndicator.classList.add("refreshing");
    pullText.textContent = visibleLabel("正在刷新…");
    void refreshLibrary().finally(() => {
      refreshing = false;
      resetPull();
    });
  };

  // Infinite scroll (auto-load next page when scrolling near bottom)
  const maybeLoadMore = () => {
    if (screen !== "library" || !account || libraryBusy || libraryLoadFailed) return;
    if (libraryPage > 0 && records.length >= libraryTotal) return;
    const remaining = main.scrollHeight - main.scrollTop - main.clientHeight;
    if (remaining <= 180) void loadPage();
  };

  let observer = null;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) maybeLoadMore();
      },
      { root: main, rootMargin: "180px 0px" }
    );
    observer.observe(libraryFooterEl);
  }
  main.addEventListener("scroll", maybeLoadMore, { passive: true });
  main.addEventListener("touchstart", onTouchStart, { passive: true });
  main.addEventListener("touchmove", onTouchMove, { passive: true });
  main.addEventListener("touchend", onTouchEnd);
  main.addEventListener("touchcancel", onTouchEnd);

  libraryCleanup?.();
  libraryCleanup = () => {
    observer?.disconnect();
    main.removeEventListener("scroll", maybeLoadMore);
    main.removeEventListener("touchstart", onTouchStart);
    main.removeEventListener("touchmove", onTouchMove);
    main.removeEventListener("touchend", onTouchEnd);
    main.removeEventListener("touchcancel", onTouchEnd);
  };

  if (!libraryPage && account && !filter && !sourceFilter && !query) {
    const cachedLib = read("libraryCache:" + account.userId, null);
    if (cachedLib && Array.isArray(cachedLib.items)) {
      records = cachedLib.items;
      libraryTotal = Number(cachedLib.total) || cachedLib.items.length;
      if (cachedLib.summary) librarySummary = cachedLib.summary;
      redrawLibrary();
      main.scrollTop = libraryScroll;
      void refreshLibrary({ background: true });
      return;
    }
  }
  redrawLibrary();
  main.scrollTop = libraryScroll;
  if (!libraryPage && account) void refreshLibrary();
}

function redrawLibrary() {
  if (screen !== "library" || !libraryList?.isConnected) return;
  const items = allRecords();
  openLibraryRow = null;
  const groups = document.createDocumentFragment();
  const locale = document.documentElement.lang || "zh-CN";
  const dayFormat = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric" });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  let currentDay, entries;
  for (const [index, record] of items.entries()) {
    const date = new Date(record.createdAt);
    const validDate = Number.isFinite(date.getTime());
    const day = validDate ? date.toDateString() : "";
    if (day !== currentDay) {
      const group = node("section", null, "library-group");
      entries = studyCard();
      group.append(node("h2", validDate ? dayFormat.format(date) : "日期未知", "library-date"), entries);
      groups.append(group);
      currentDay = day;
    }

    const word = record.kind === "word";
    const sourceMeta = recordSourceMeta(record);
    const control = button("", () => {
      libraryScroll = main.scrollTop;
      recordIndex = index;
      navigate("detail");
    }, "library-record");
    const badges = node("span", null, "library-record-badges");
    const type = node("span", word ? "单词" : "句子", "library-kind" + (word ? " is-word" : ""));
    badges.append(type);
    if (sourceMeta.type !== "youtube") {
      badges.append(node("span", sourceMeta.short, "library-source-badge " + sourceMeta.badgeClass));
    }
    const content = node("span", null, "library-record-copy");
    const title = node("strong", null, "library-record-title");
    title.textContent = record.text;
    title.dir = "auto";
    content.append(title);
    const preview = [record.translation, ...savedSnapshots(record).slice(0, 1).flatMap((entry) =>
      entry.senses?.[0]?.definitions?.slice(0, 1) || []), record.context, sourceMeta.subtitle]
      .find((value) => typeof value === "string" && value.trim() && value.trim() !== record.text?.trim());
    if (preview) {
      const note = node("span", null, "library-record-preview");
      note.textContent = preview.trim();
      note.dir = "auto";
      content.append(note);
    }
    const meta = node("span", null, "library-record-meta");
    if (validDate) {
      const time = node("time", timeFormat.format(date));
      time.dateTime = date.toISOString();
      meta.append(time);
    }
    meta.append(icon("chevron"));
    control.append(badges, content, meta);
    entries.append(librarySwipe(control, record));
  }
  if (items.length) libraryList.replaceChildren(groups);
  else if (libraryBusy) {
    const loading = studyNote("正在加载…");
    loading.setAttribute("role", "status");
    libraryList.replaceChildren(studyCard(studyInset(loading)));
  } else {
    const hasFilter = Boolean(query || filter || sourceFilter);
    libraryList.replaceChildren(studyEmpty(
      libraryLoadFailed ? "info" : hasFilter ? "search" : "book",
      libraryLoadFailed ? "暂时无法加载学习记录" : hasFilter ? "没有符合条件的记录" : "暂无学习记录",
      libraryLoadFailed ? "" : query ? "试试其他关键词" : filter || sourceFilter ? "可以切换到全部来源或全部记录" : "收藏的单词和句子会出现在这里",
      libraryLoadFailed ? studyAction("重试", () => void loadPage()) : null,
    ));
  }
  paintLibrarySummary();
  const loadHint = libraryFooterEl?.querySelector(".library-load-hint");
  const hasMore = Boolean(account) && (libraryPage === 0 || records.length < libraryTotal);
  if (libraryFooterEl) {
    libraryFooterEl.hidden = !account || !items.length;
  }
  if (loadHint) {
    loadHint.textContent = visibleLabel(
      libraryBusy
        ? "正在加载更多…"
        : libraryLoadFailed
          ? ""
          : hasMore
            ? "上拉加载更多"
            : "已加载全部记录"
    );
  }
  libraryMore.hidden = !account || !libraryLoadFailed || !items.length;
  libraryMore.disabled = libraryBusy;
}

async function refreshLibrary({ background = false } = {}) {
  libraryGeneration++;
  libraryBusy = false;
  libraryLoadFailed = false;
  if (!background) {
    records = [];
    libraryPage = 0;
    libraryTotal = 0;
  }
  if (account) await loadPage({ replace: background });
  else redrawLibrary();
}

async function loadPage({ replace = false } = {}) {
  if (
    !account ||
    libraryBusy ||
    (!replace && libraryPage > 0 && records.length >= libraryTotal)
  )
    return;
  const generation = libraryGeneration;
  const owner = account.userId;
  const nextPage = replace ? 1 : libraryPage + 1;
  libraryBusy = true;
  libraryLoadFailed = false;
  if (!replace) redrawLibrary();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const params = new URLSearchParams({ page: String(nextPage) });
    if (filter) params.set("kind", filter);
    if (sourceFilter) params.set("sourceType", sourceFilter);
    if (query) params.set("search", query);
    const data = await json("/api/learning?" + params, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (generation !== libraryGeneration || account?.userId !== owner) return;
    if (data.summary) librarySummary = data.summary;
    records = replace ? data.items : [...records, ...data.items];
    libraryTotal = data.total;
    libraryPage = nextPage;
    if (nextPage === 1 && !filter && !sourceFilter && !query) {
      write("libraryCache:" + owner, {
        items: data.items,
        total: data.total,
        summary: data.summary || librarySummary,
      });
    }
  } catch (error) {
    if (generation === libraryGeneration) {
      libraryLoadFailed = true;
      if (!replace && allRecords().length) toast(error.message || "学习库加载失败");
    }
  } finally {
    clearTimeout(timer);
    if (generation === libraryGeneration) {
      libraryBusy = false;
      redrawLibrary();
    }
  }
}

function highlightedExpression(context, expression) {
  const line = node("p");
  const index = context.toLocaleLowerCase().indexOf(expression.toLocaleLowerCase());
  if (index < 0) {
    line.textContent = context;
  } else {
    line.append(context.slice(0, index), contentNode("strong", context.slice(index, index + expression.length), "highlighted"),
      context.slice(index + expression.length));
  }
  return line;
}

function savedSnapshots(record) {
  if (!record.analysis?.startsWith(snapshotPrefix)) return [];
  try {
    const parsed = JSON.parse(record.analysis.slice(snapshotPrefix.length));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function renderDetail({ direction = 0, rate = 1, focus } = {}) {
  const items = allRecords();
  const record = items[recordIndex];
  if (!record) {
    main.append(node("p", "该学习记录暂不可用", "message"),
      button("返回学习库", navigateBack, "quiet"));
    return;
  }

  const hasVideo = code.test(record.videoId || "");
  const sourceMeta = recordSourceMeta(record);
  const start = Math.max(0, Number(record.startSeconds) || 0);
  const page = node("div", null, "detail-page");
  main.append(page);
  if (hasVideo) {
    const area = node("div", null, "player-viewport");
    area.append(mountPlayer(record.videoId, start, true));
    addPlayerBack(area, "返回学习库");
    page.append(area);
  } else {
    frame = null;
    detailTransport = null;
    const hero = node("header", null, "detail-source-hero");
    const backBtn = iconButton("back", visibleLabel("返回学习库"), navigateBack);
    const metaWrap = node("div", null, "detail-source-meta");
    const badge = node("span", sourceMeta.label, "library-source-badge " + sourceMeta.badgeClass);
    const subtitle = contentNode("span", sourceMeta.subtitle, "detail-source-sub");
    subtitle.dir = "auto";
    metaWrap.append(badge, subtitle);
    hero.append(backBtn, metaWrap);
    if (sourceMeta.href) {
      const ext = link("打开原网页 ↗", sourceMeta.href, "detail-source-link");
      hero.append(ext);
    }
    page.append(hero);
  }

  const sentence = record.kind === "sentence";
  const details = node("article", null, "detail pane" + (sentence ? " sentence-detail" : ""));
  const end = Number(record.endSeconds);
  const controls = detailPlayerControls(page, details, record, start, end > start ? end : null, rate, { ttsOnly: !hasVideo });
  detailSwipe(details, controls.move);
  const expression = node("h2", null, "record-expression");
  expression.textContent = record.text;
  expression.dir = "auto";
  if (!sentence && record.context && record.context !== record.text) {
    const sourceContext = node("section", null, "source-context");
    const quote = node("div", null, "context");
    quote.append(highlightedExpression(record.context, record.text));
    if (record.translation) quote.append(contentNode("p", record.translation));
    sourceContext.append(quote);
    details.append(sourceContext);
  }
  if (sentence) details.append(expression);
  else {
    const status = node("p", null, "dictionary-speech-status muted");
    status.setAttribute("role", "status");
    const heading = row(expression, iconButton("audio", "使用设备语音朗读", () =>
      speakDictionaryWord(record.text, record.sourceLanguage || "", status)));
    heading.classList.add("detail-headword");
    details.append(heading, status);
    if ((!record.context || record.context === record.text) && record.translation)
      details.append(contentNode("p", record.translation));
  }
  if (sentence) {
    const language = record.targetLanguage || preferences.target;
    const explanation = node("div", null, "sentence-explanation");
    const translation = record.translation?.trim();
    const parsedTranslation = record.analysis && analysisSections(record.analysis, language)
      .find((part) => part.heading === "翻译")?.lines.join(" ");
    if (translation && !parsedTranslation) {
      const translated = node("section", null, "analysis-section");
      const text = node("p");
      text.textContent = translation;
      text.dir = "auto";
      translated.append(node("h3", "译文"), text);
      details.append(translated);
    }
    if (record.analysis?.trim()) {
      showAnalysis(explanation, record.analysis, language);
      if (explanation.childElementCount) details.append(explanation);
    }
  } else if (record.kind === "word") {
    const snapshots = savedSnapshots(record);
    for (const entry of snapshots) {
      const content = dictionarySection(details, entry.name);
      showSenses(content, entry, record.text, { showTranslations: entry.provider === "free-dictionary" });
      if (entry.provider === "wordnet") content.append(wordnetCredit());
      if (entry.provider === "free-dictionary") content.append(freeDictionaryCredit(TubitlePanel.wiktionaryEntryUrl(entry.lemma)));
    }
    if (!snapshots.length && account) {
      const content = dictionarySection(
        details,
        dictionaryNames.wordnet,
        dictionaryHref("wordnet", record.text),
      );
      void lookupOnline("wordnet", record.text, record.sourceLanguage || "en")
        .then((result) => {
          if (!content.isConnected) return;
          showSenses(content, result, record.text);
          if (result.senses?.length) content.append(wordnetCredit());
        })
        .catch(() => {
          content.textContent = visibleLabel("词典暂不可用");
        });
    }
  }
  page.append(details);
  if (direction) animateDetail(page, direction, true);
  if (focus) (controls[focus]?.disabled ? details : controls[focus])?.focus({ preventScroll: true });
}

function detailPlayerControls(page, article, record, start, end, rate, { ttsOnly = false } = {}) {
  const shell = node("div", null, "detail-player-shell");
  const controls = node("div", null, "detail-player-controls");
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", visibleLabel(ttsOnly ? "语音朗读控件" : "播放器控件"));
  const speed = node("output", null, "detail-speed-notice");
  speed.setAttribute("role", "status");
  let rateNotice, rateRequestTimeout;
  let requestedRate = null;
  let savedRate = rate;
  let rates = ttsOnly ? [0.7, 0.85, 1, 1.15, 1.3, 1.5] : [];
  let ready = ttsOnly;
  let ended = false;
  let ttsPlaying = false;
  let seekingToStart = false;
  let switching = false;
  const stopTts = () => {
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    ttsPlaying = false;
    if (ttsOnly) paintPlayback();
  };
  const speakTts = () => {
    const text = (record.context || record.text || "").trim();
    if (!text || !("speechSynthesis" in window)) {
      toast("当前设备暂不支持语音朗读");
      return;
    }
    try { window.speechSynthesis.cancel(); } catch {}
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = record.sourceLanguage || preferences.source || "en-US";
    utter.rate = Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1;
    utter.onend = () => {
      ttsPlaying = false;
      paintPlayback();
    };
    utter.onerror = () => {
      ttsPlaying = false;
      paintPlayback();
    };
    ttsPlaying = true;
    paintPlayback();
    window.speechSynthesis.speak(utter);
  };
  const previous = iconButton("previousRecord", "上一条", (event) => void move(-1, event.detail === 0 ? "previous" : undefined));
  const next = iconButton("nextRecord", "下一条", (event) => void move(1, event.detail === 0 ? "next" : undefined));
  const slower = iconButton("minus", "减速", () => changeRate(-1));
  const faster = iconButton("plus", "加速", () => changeRate(1));
  const play = iconButton("play", ttsOnly ? "朗读原句" : "播放", () => {
    if (ttsOnly) {
      if (ttsPlaying) stopTts();
      else speakTts();
      return;
    }
    if (ended) restart();
    else playerMessage({ type: "toggle" });
  });
  previous.classList.add("detail-skip");
  next.classList.add("detail-skip");
  slower.classList.add("detail-change-speed");
  faster.classList.add("detail-change-speed");
  play.classList.add("detail-play");
  controls.append(previous, slower, play, faster, next);
  shell.append(speed, controls);
  $("footer").append(shell);

  const keyOf = (item) => item.clientRecordId || item.id;
  const indexOf = (items, item) => items.findIndex((candidate) => keyOf(candidate) === keyOf(item));
  const hasMore = () => Boolean(account) && records.length < libraryTotal;
  function paintNavigation() {
    const items = allRecords();
    const index = indexOf(items, record);
    previous.disabled = switching || index <= 0;
    next.disabled = switching || index < 0 || (index === items.length - 1 && !hasMore());
  }

  function paintPlayback() {
    const activePlay = ttsOnly ? ttsPlaying : playing;
    const action = !ttsOnly && ended ? "replay" : activePlay ? "pause" : "play";
    if (play.dataset.action !== action) {
      const label = visibleLabel(
        ttsOnly
          ? (action === "pause" ? "停止朗读" : "朗读原句")
          : { play: "播放", pause: "暂停", replay: "重播" }[action]
      );
      setIconLabel(play, action);
      play.dataset.action = action;
      play.setAttribute("aria-label", label);
      play.title = label;
    }
    const current = requestedRate ?? rate;
    play.disabled = !ready;
    slower.disabled = !ready || !rates.some((value) => value < current);
    faster.disabled = !ready || !rates.some((value) => value > current);
  }

  function changeRate(direction) {
    const current = requestedRate ?? rate;
    const target = direction < 0 ? rates.findLast((value) => value < current) : rates.find((value) => value > current);
    if (target === undefined) return;
    if (ttsOnly) {
      rate = target;
      speed.textContent = localeNumber(rate, { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + "×";
      clearTimeout(rateNotice);
      rateNotice = setTimeout(() => { speed.textContent = ""; }, 1000);
      paintPlayback();
      if (ttsPlaying) speakTts();
      return;
    }
    savedRate = null;
    requestedRate = target;
    playerMessage({ type: "rate", rate: target });
    paintPlayback();
    clearTimeout(rateRequestTimeout);
    rateRequestTimeout = setTimeout(() => {
      requestedRate = null;
      paintPlayback();
    }, 1000);
  }

  function updateRate(value) {
    if (!Number.isFinite(value) || rate === value) return;
    rate = value;
    if (requestedRate !== null) {
      if (value === requestedRate) {
        clearTimeout(rateRequestTimeout);
        requestedRate = null;
      }
      speed.textContent = localeNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + "×";
      clearTimeout(rateNotice);
      rateNotice = setTimeout(() => { speed.textContent = ""; }, 1000);
    }
    paintPlayback();
  }

  function updateRates(values) {
    if (!Array.isArray(values) || !values.length) return;
    rates = values.filter(Number.isFinite);
    if (savedRate !== null && rates.includes(savedRate)) {
      if (savedRate !== rate) playerMessage({ type: "rate", rate: savedRate });
      savedRate = null;
    }
  }

  function restart() {
    ended = false;
    seekingToStart = end !== null;
    playerMessage({ type: "seek", seconds: start, play: true });
    paintPlayback();
  }

  detailTransport = ttsOnly ? null : {
    ready(data) {
      ready = true;
      rate = Number.isFinite(data.rate) ? data.rate : 1;
      updateRates(data.rates);
      paintPlayback();
    },
    state(data) {
      updateRates(data.rates);
      if (data.ended) ended = true;
      else if (playing && ended) restart();
      paintPlayback();
    },
    updateRate,
    time(data) {
      updateRate(data.rate);
      if (end === null || !Number.isFinite(data.seconds)) return;
      if (data.seconds < end) seekingToStart = false;
      if (!playing || seekingToStart || ended || data.seconds < end) return;
      ended = true;
      playing = false;
      playerMessage({ type: "pause" });
      paintPlayback();
      updatePlayerBack();
    },
  };

  async function move(direction, focus) {
    if (switching) return;
    if (ttsOnly) stopTts();
    switching = true;
    paintNavigation();
    try {
      let items = allRecords();
      let current = indexOf(items, record);
      if (current < 0 || current + direction < 0) return;
      if (direction > 0 && current === items.length - 1 && hasMore()) {
        await loadPage();
        if (screen !== "detail" || !article.isConnected) return;
        items = allRecords();
        current = indexOf(items, record);
      }
      const target = items[current + direction];
      if (current < 0 || !target) return;
      const outgoing = animateDetail(page, direction, false);
      if (outgoing) await outgoing.finished.catch(() => {});
      if (screen !== "detail" || !article.isConnected) return;
      const index = indexOf(allRecords(), target);
      if (index < 0) {
        outgoing?.cancel();
        return;
      }
      recordIndex = index;
      navigate("detail", { data: { direction, rate, focus } });
    } finally {
      switching = false;
      if (article.isConnected) paintNavigation();
    }
  }
  paintNavigation();
  paintPlayback();
  return { move, previous, next };
}

function animateDetail(page, direction, entering) {
  if (!page.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const still = { transform: "translateX(0)", opacity: 1 };
  const shifted = { transform: "translateX(" + direction * (entering ? 34 : -24) + "px)", opacity: 0 };
  return page.animate(entering ? [shifted, still] : [still, shifted], {
    duration: entering ? 210 : 120,
    easing: entering ? "cubic-bezier(.2,.75,.3,1)" : "ease-in",
    fill: entering ? "none" : "forwards",
  });
}

function detailSwipe(article, move) {
  article.tabIndex = 0;
  article.setAttribute("aria-label", visibleLabel("学习内容"));
  article.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
  let gesture;
  article.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.pointerType === "mouse" || event.target.closest("button, a, input, select")) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  article.addEventListener("pointercancel", () => { gesture = null; });
  article.addEventListener("pointerup", (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const horizontal = event.clientX - gesture.x;
    const vertical = event.clientY - gesture.y;
    gesture = null;
    if (Math.abs(horizontal) >= 60 && Math.abs(horizontal) > 1.5 * Math.abs(vertical))
      void move(horizontal < 0 ? 1 : -1);
  });
  article.addEventListener("keydown", (event) => {
    if (event.target !== article || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    void move(event.key === "ArrowLeft" ? 1 : -1);
  });
}

function mergeReview(schedule, remote) {
  const at = Date.parse(remote.reviewedAt);
  const due = Date.parse(remote.reviewDueAt);
  const old = schedule[remote.clientRecordId];
  if (!Number.isFinite(at) || !Number.isFinite(due) || (old?.at || 0) > at)
    return;
  schedule[remote.clientRecordId] = {
    at,
    due,
    days: Math.round((due - at) / 86400000),
  };
}

async function syncReview() {
  const owner = account?.userId;
  if (!owner || reviewSyncing) return;
  reviewSyncing = true;
  const key = "reviewQueue:" + owner;
  try {
    for (const event of read(key, [])) {
      if (account?.userId !== owner) return;
      try {
        const remote = await json("/api/learning/flashcards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(event),
        });
        if (account?.userId === owner) {
          const schedule = read(reviewKey(), {});
          mergeReview(schedule, remote);
          write(reviewKey(), schedule);
        }
      } catch (error) {
        if (error.status !== 404) return;
      }
      write(
        key,
        read(key, []).filter(
          (pending) =>
            pending.recordId !== event.recordId ||
            pending.reviewedAt !== event.reviewedAt,
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 220));
    }
  } finally {
    reviewSyncing = false;
  }
}

function recordPlayback(data) {
  const previous = lastPlaybackSample;
  const owner = account?.userId;
  const timestamp = now();
  lastPlaybackSample = { seconds: data.seconds, timestamp, owner };
  if (
    !owner ||
    previous?.owner !== owner ||
    !playing ||
    screen !== "watch" ||
    !video?.cues?.length
  )
    return;
  const elapsed = timestamp - previous.timestamp;
  const advance = data.seconds - previous.seconds;
  if (!(
    elapsed > 0 &&
    elapsed < 1400 &&
    advance > 0 &&
    advance < elapsed * 0.004
  ))
    return;
  const cue = video.cues[activeCue];
  if (!cue || data.seconds < cue.start || data.seconds >= cue.end) return;
  const day = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Shanghai",
  }).format(timestamp);
  const key = "activity:" + owner;
  const totals = read(key, {});
  const today = totals[day] || { day, sentences: 0, durationMs: 0 };
  const cueKey = day + ":" + video.id + ":" + cue.start;
  if (!heardCues.has(cueKey)) {
    heardCues.add(cueKey);
    today.sentences++;
  }
  today.durationMs += elapsed;
  totals[day] = today;
  const days = Object.keys(totals).sort().slice(-7);
  write(key, Object.fromEntries(days.map((value) => [value, totals[value]])));
}

async function syncActivity() {
  const owner = account?.userId;
  if (!owner || activitySyncing) return;
  const days = Object.values(read("activity:" + owner, {}));
  if (!days.length) return;
  const key = "activitySent:" + owner;
  const digest = JSON.stringify(days);
  if (digest === read(key, "")) return;
  let clientId = read("activityClient", "");
  if (!clientId) {
    clientId = crypto.randomUUID();
    write("activityClient", clientId);
  }
  activitySyncing = true;
  try {
    await json("/api/extension/learning", {
      method: "POST",
      headers: {
        ...identityHeaders(owner),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ type: "activity", clientId, days }),
    });
    write(key, digest);
  } catch {
    /* Retain cumulative totals for the next sync. */
  } finally {
    activitySyncing = false;
  }
}

window.addEventListener("online", () => {
  void refreshAccount();
});
setInterval(() => {
  void syncQueue();
  void syncReview();
  void syncActivity();
}, 60000);
navigate("channels");
void checkAuthAccount(5000).then(() => {
  if (account) leaveAuth();
  else showAuth();
});
