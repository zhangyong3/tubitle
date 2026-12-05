"use strict";

const $ = (id) => document.getElementById(id);
const main = $("main");
const sheet = $("sheet");
const playerOrigin = "https://com.tubitle.android";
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
  engine: "local",
  providers: ["wordnet"],
  custom: [],
});
let screen = "channels";
let account = null;
let channels = read("channels", []);
let video,
  frame,
  cueList,
  activeCue = -1,
  playbackSeconds = 0,
  playing = false,
  playButton,
  rateLabel;
let playerControls = [];
let filter = "",
  query = "",
  epoch = 0,
  lookupEpoch = 0,
  recordIndex = 0,
  libraryScroll = 0;
let records = [],
  libraryPage = 0,
  libraryTotal = 0,
  libraryBusy = false,
  libraryGeneration = 0,
  review,
  reviewPrior;
let toastTimer,
  analysisController,
  syncing = false,
  reviewSyncing = false,
  activitySyncing = false,
  translationConfig;
let lastPlaybackSample;
let audio;
let audioUrls = [];
const heardCues = new Set();
const translations = new Map();
const queueKey = (owner = account?.userId) =>
  owner ? "pending:" + owner : "guest";
const reviewKey = () => "review:" + (account?.userId || "guest");

function node(tag, label, className) {
  const element = document.createElement(tag);
  if (label != null) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function button(label, action, classes) {
  const control = node("button", label, classes);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

const glyphs = {
  brand: "M4 4Q4 1 7 2L21 9Q25 12 21 15L7 22Q4 23 4 20Z M10 8L17 12L10 16Z",
  subscriptions: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 8l6 4-6 4Z",
  library: "m12 2 10 6-10 6L2 8Z M2 12l10 6 10-6 M2 16l10 6 10-6",
  review: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M7 3v4 M17 3v4 M3 10h18 M8 15l3 3 5-5",
  search: "M15.5 15.5 21 21 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z",
  plus: "M12 4v16 M4 12h16",
  back: "M20 12H4 M11 5l-7 7 7 7",
  forward: "M4 12h16 M13 5l7 7-7 7",
  close: "M5 5l14 14 M19 5 5 19",
  play: "M7 4l13 8-13 8Z",
  pause: "M8 5v14 M16 5v14",
  replay: "M4 4v6h6 M4 10a8 8 0 1 1 0 5",
  copy: "M8 6V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-2 M6 7h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z",
  analysis: "M10 3l2.2 5.8L18 11l-5.8 2.2L10 19l-2.2-5.8L2 11l5.8-2.2Z M19 2v6m-3-3h6 M19 15v6m-3-3h6",
  external: "M13 4h7v7 M20 4l-9 9 M9 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3",
  check: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M8 12l3 3 5-6",
  audio: "M3 9h4l5-4v14l-5-4H3Z M16 9a5 5 0 0 1 0 6 M19 6a9 9 0 0 1 0 12",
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
  control.setAttribute("aria-label", label);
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
  $("notice").textContent = message;
  toastTimer = setTimeout(() => {
    $("notice").textContent = "";
  }, 3200);
}

function identityHeaders(owner = account?.userId) {
  return {
    "X-Tubitle-Extension": "1",
    ...(owner ? { "X-Tubitle-Account": owner } : {}),
  };
}

function localFetch(path, options = {}) {
  return fetch(path, {
    ...options,
    headers: { ...options.headers, "X-Tubitle-App": "1" },
  });
}

async function json(path, options) {
  const response = await (path.startsWith("/")
    ? fetch(path, options)
    : localFetch(path, options));
  const data = await response.json();
  if (!response.ok || (typeof data.code === "number" && data.code !== 0))
    throw Object.assign(new Error(data.message || "请求失败"), {
      status: response.status,
    });
  return data.data ?? data;
}

async function refreshAccount() {
  const old = account?.userId;
  try {
    account = await json("/api/extension/learning", {
      headers: identityHeaders(),
    });
  } catch (error) {
    if (error.status === 401 || !account) account = null;
  }
  if (old !== account?.userId) {
    translationConfig = undefined;
    libraryGeneration++;
    libraryPage = 0;
    libraryTotal = 0;
    libraryBusy = false;
    records = [];
    review = null;
    if (["library", "detail", "review"].includes(screen)) navigate("library");
  }
  if (screen === "channels") renderHeader("Tubitle", false);
  if (
    sheet.open &&
    sheet.dataset.kind === "settings" &&
    old !== account?.userId
  )
    openSettings();
  void syncQueue();
  void syncReview();
  void syncActivity();
}
window.refreshAccount = refreshAccount;

function renderHeader(title, back) {
  const parts = [];
  if (back) parts.push(iconButton("back", "返回", navigateBack));
  const heading = node("h1", title, screen === "channels" ? "brand" : "");
  if (screen === "channels") {
    heading.prepend(icon("brand"));
    parts.push(heading, iconButton("search", "搜索 YouTube", () => discoverySearch?.()),
      iconButton("user", account?.name ? account.name + "的设置" : "账号与设置", openSettings));
  } else {
    parts.push(heading);
    if (screen === "library") {
      if (account) {
        const sync = node("span", null, "sync-indicator");
        sync.append(icon("check"), node("span", "已登录"));
        parts.push(sync);
      } else parts.push(iconButton("user", "账号与设置", openSettings));
    }
  }
  $("bar").replaceChildren(...parts);
}

function navigate(where) {
  stopVisibleTranslations();
  epoch++;
  closeSheet();
  if (where !== "watch" && where !== "detail") frame = null;
  screen = where;
  main.replaceChildren();
  main.className = ["watch", "detail"].includes(where) ? "player-view" : "";
  main.classList.add("view-" + where);
  main.scrollTop = 0;
  $("footer").replaceChildren();
  const tabs = $("tabs");
  tabs.replaceChildren();
  if (["channels", "library", "review"].includes(where)) {
    for (const [id, label, glyph] of [
      ["channels", "订阅", "subscriptions"],
      ["library", "学习库", "library"],
      ["review", "复习", "review"],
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
  if (where === "detail") renderDetail();
  if (where === "review") renderReview();
}

function navigateBack() {
  if (sheet.open) return closeSheet();
  if (screen === "watch") return navigate("channels");
  if (screen === "detail") {
    if (reviewPrior) {
      reviewPrior = false;
      return navigate("review");
    }
    return navigate("library");
  }
  if (screen === "review" && review) {
    review = null;
    return navigate("review");
  }
  if (screen !== "channels") navigate("channels");
}
window.navigateBack = navigateBack;

function openSheet(title, kind, action) {
  lookupEpoch++;
  sheet.dataset.kind = kind;
  const heading = node("header");
  const close = iconButton("close", "关闭", closeSheet);
  heading.append(close, node("h1", title));
  if (action) heading.append(action);
  const body = node("div", null, "result");
  sheet.replaceChildren(heading, body);
  if (!sheet.open) sheet.showModal();
  return body;
}

function closeSheet() {
  lookupEpoch++;
  analysisController?.abort();
  analysisController = null;
  audio?.pause();
  audio = undefined;
  for (const url of audioUrls) URL.revokeObjectURL(url);
  audioUrls = [];
  if (sheet.open) sheet.close();
}

sheet.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeSheet();
});

function fileInput(label, accept, handler) {
  const input = node("input");
  input.type = "file";
  input.accept = accept;
  input.hidden = true;
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 4 * 1024 * 1024)
        throw new Error("请选择小于 4 MB 的文件");
      await handler(await file.text());
    } catch (error) {
      toast(error.message || "读取文件失败");
    }
    input.value = "";
  });
  return row(
    button(label, () => input.click()),
    input,
  );
}

function openSettings() {
  const body = openSheet("设置", "settings");
  body.append(node("h3", "Tubitle 账号", "section"));
  if (account)
    body.append(
      row(
        node("p", account.name, "full"),
        button("退出登录", async () => {
          try {
            await json("/api/auth/sign-out", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            });
            account = null;
            libraryGeneration++;
            libraryPage = 0;
            libraryTotal = 0;
            libraryBusy = false;
            translationConfig = undefined;
            records = [];
            review = null;
            navigate("channels");
          } catch {
            toast("退出失败，请重试");
          }
        }),
      ),
    );
  else
    body.append(
      link(
        "使用 Google 登录",
        "com.tubitle.android://action/signin",
        "button primary",
      ),
    );
  body.append(node("h3", "字幕与解析语言", "section"));
  const languages = [
    ["en", "英语"],
    ["zh", "简体中文"],
    ["zh-TW", "繁體中文"],
    ["ja", "日语"],
    ["ko", "韩语"],
    ["es", "西班牙语"],
    ["fr", "法语"],
    ["de", "德语"],
    ["pt", "葡萄牙语"],
    ["ar", "阿拉伯语"],
  ];
  for (const [key, label] of [
    ["source", "原语言"],
    ["target", "学习目标语言"],
  ]) {
    body.append(selectSetting(label, key, languages));
  }
  body.append(
    selectSetting("字幕翻译", "engine", [
      ["local", "自动（端侧优先）"],
      ["keyless", "Google / 微软在线翻译"],
      ["platform", "Tubitle 在线翻译"],
    ]),
  );
  body.append(node("h3", "查词来源", "section"));
  for (const [id, label] of [
    ["bing", "必应词典"],
    ["youdao", "有道词典"],
    ["wordnet", "Open English WordNet"],
  ]) {
    const field = node("label", null, "row");
    const checkbox = node("input");
    checkbox.type = "checkbox";
    checkbox.checked = preferences.providers.includes(id);
    checkbox.addEventListener("change", () => {
      preferences.providers = checkbox.checked
        ? [...preferences.providers, id]
        : preferences.providers.filter((value) => value !== id);
      write("preferences", preferences);
    });
    field.append(checkbox, node("span", label));
    body.append(field);
  }
  const importFiles = (label, accept, multiple, handler) => {
    const input = node("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    input.addEventListener("change", async () => {
      const files = [...input.files];
      if (!files.length) return;
      try {
        await handler(files);
        toast("已导入");
      } catch (error) {
        toast(error.message || "导入失败");
      } finally {
        input.value = "";
      }
    });
    body.append(
      row(
        button(label, () => input.click()),
        input,
      ),
    );
  };
  importFiles("导入离线词典（MDX）", ".mdx", false, ([file]) =>
    TubitlePanel.replaceDictionary(file),
  );
  importFiles(
    "导入发音资源（MDD）",
    ".mdd",
    true,
    TubitlePanel.replaceResources,
  );
  importFiles("导入词典样式（CSS）", ".css,text/css", false, ([file]) =>
    TubitlePanel.saveOfflineDictionaryCss(file),
  );
  const custom = node("form", null, "row");
  const name = node("input");
  name.placeholder = "词典名";
  name.required = true;
  const url = node("input");
  url.placeholder = "https://…/{word}";
  url.required = true;
  const submit = node("button", "添加词典");
  custom.append(name, url, submit);
  custom.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      if (
        !url.value.includes("{word}") ||
        new URL(url.value).protocol !== "https:"
      )
        throw new Error();
      preferences.custom.push({
        name: name.value.trim(),
        url: url.value.trim(),
      });
      write("preferences", preferences);
      openSettings();
    } catch {
      toast("词典链接必须使用 HTTPS，并包含 {word}");
    }
  });
  body.append(custom);
  for (const [index, item] of preferences.custom.entries())
    body.append(
      row(
        node("span", item.name, "full"),
        button("移除", () => {
          preferences.custom.splice(index, 1);
          write("preferences", preferences);
          openSettings();
        }),
      ),
    );
}

function selectSetting(label, key, options) {
  const element = node("label", null, "row");
  const select = node("select");
  for (const [value, title] of options) {
    const option = node("option", title);
    option.value = value;
    select.append(option);
  }
  select.value = preferences[key];
  select.addEventListener("change", () => {
    preferences[key] = select.value;
    write("preferences", preferences);
    if (screen === "watch") {
      renderCues();
      if (key === "source" && !video.sourceLanguage) void requestAutomaticCaptions(video);
    }
  });
  element.append(node("span", label), select);
  return element;
}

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

function watch(id, title, channel = "") {
  const lesson = {
    id,
    title: title || "YouTube 视频",
    channel,
    cues: read("captions:" + id, []),
    captionState: "loading",
  };
  video = lesson;
  navigate("watch");
  if (!title) {
    void discoveryRequest("video", { id }).then((entry) => {
      if (screen !== "watch" || video !== lesson) return;
      lesson.title = entry.title;
      lesson.channel = entry.channel;
      renderHeader(lesson.title, true);
    }).catch(() => {});
  }
}

window.receiveSharedVideo = (text) => {
  const id = videoId(text);
  if (id) watch(id);
  else toast("未找到 YouTube 视频链接");
};

const channelCode = /^UC[A-Za-z0-9_-]{22}$/;
const feedFreshness = 5 * 60 * 1000;

function discoveryRequest(endpoint, params) {
  return json("youtube-" + endpoint + "?" + new URLSearchParams(params));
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
  const control = button("", () => watch(entry.id, entry.title, entry.channel), "video-card");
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
  byline.append(node("span", entry.channel));
  control.append(cover, node("strong", entry.title), byline);
  return control;
}

let selectedChannel = "";
let discoverySearch = null;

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
      write("channels", channels);
      paint();
    } catch (error) {
      if (view === epoch && selected === selectedChannel) notice.textContent = error.message;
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
      const unfollow = button("取消关注", () => {
        channels = channels.filter((item) => item.id !== selectedChannel);
        write("channels", channels);
        void reload("");
      }, "quiet");
      statusTools.append(all, unfollow);
    }
    for (const channel of channels) {
      const control = button("", () => reload(channel.id), "channel-avatar");
      control.append(avatar(channel), node("span", channel.title, "channel-label"));
      control.setAttribute("aria-pressed", String(selectedChannel === channel.id));
      rail.append(control);
    }
    const add = button("", () => openDiscovery("channel"), "channel-avatar");
    const addIcon = node("span", null, "avatar add-channel");
    addIcon.append(icon("plus"));
    add.append(addIcon);
    add.setAttribute("aria-label", "查找并关注频道");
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
    if (!stale.some((channel) => channel.videos?.length)) notice.textContent = "正在刷新频道视频…";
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
    write("channels", channels);
    paint();
    notice.textContent = failed;
  }

  discoverySearch = openDiscovery;
  function openDiscovery(initialType = "video") {
    const body = openSheet("搜索 YouTube", "discovery");
    const form = node("form", null, "row discovery-form");
    const input = node("input", null, "full");
    input.type = "search";
    input.maxLength = 200;
    input.placeholder = "搜索频道、视频或粘贴链接";
    input.setAttribute("aria-label", input.placeholder);
    const search = node("button", "搜索", "primary");
    form.append(input, search);
    const filters = node("div", null, "row chips");
    const results = node("section", null, "feed discovery-results");
    const state = node("p", "", "muted");
    state.setAttribute("role", "status");
    body.append(form, filters, state, results);
    let type = initialType;
    let submitted = "";
    let generation = 0;
    const setType = (value) => {
      if (type === value) return;
      type = value;
      for (const control of filters.children) {
        const active = control.dataset.type === value;
        control.classList.toggle("active", active);
        control.setAttribute("aria-pressed", String(active));
      }
      if (submitted) void run(submitted);
    };
    for (const [value, label] of [["channel", "频道"], ["video", "视频"]]) {
      const control = button(label, () => setType(value), value === type ? "active" : "");
      control.dataset.type = value;
      control.setAttribute("aria-pressed", String(value === type));
      filters.append(control);
    }
    const follow = (channel) => {
      const followed = channels.some((item) => item.id === channel.id);
      return button(followed ? "已关注" : "关注", async (event) => {
        const control = event.currentTarget;
        if (followed || channels.some((item) => item.id === channel.id)) return;
        control.disabled = true;
        channels = [{ ...channel, videos: [] }, ...channels];
        write("channels", channels);
        control.textContent = "已关注";
        await reload(channel.id);
      }, followed ? "quiet" : "outline");
    };
    function channelResult(channel) {
      const item = node("div", null, "channel-result");
      item.append(avatar(channel), node("strong", channel.title, "full"), follow(channel));
      return item;
    }
    async function run(value, page = "") {
      const current = ++generation;
      const id = videoId(value);
      const reference = findChannelReference(value);
      const stillCurrent = () => body.isConnected && current === generation;
      if (!page) results.replaceChildren();
      state.textContent = "正在搜索…";
      try {
        if (id) {
          if (stillCurrent()) watch(id);
          return;
        }
        if (!reference && /^https?:\/\//i.test(value)) throw new Error("请输入 YouTube 频道或视频链接");
        if (!reference && value.length > 120) throw new Error("搜索词最多 120 个字符");
        const data = reference
          ? { items: [await discoveryRequest("channel", { channel: reference, view: "summary" })] }
          : await discoveryRequest("search", { q: value, type, ...(page ? { page } : {}) });
        if (!stillCurrent()) return;
        state.textContent = data.items.length ? "" : page ? "没有更多结果" : "未找到匹配结果";
        results.querySelector(".more-results")?.remove();
        results.append(...data.items.map(reference || type === "channel" ? channelResult : videoCard));
        if (data.nextPage) results.append(button("加载更多", (event) => {
          event.currentTarget.disabled = true;
          void run(value, data.nextPage);
        }, "more-results"));
      } catch (error) {
        if (stillCurrent()) {
          state.textContent = error.message;
          const more = results.querySelector(".more-results");
          if (more) more.disabled = false;
        }
      }
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = input.value.trim();
      if (!submitted) return;
      input.blur();
      void run(submitted);
    });
    input.focus();
  }
  void reload(selectedChannel);
}

function mountPlayer(id, seconds = 0) {
  playing = false;
  lastPlaybackSample = undefined;
  heardCues.clear();
  playerControls = [];
  activeCue = -1;
  playbackSeconds = seconds;
  if (!code.test(id || "")) return node("p", "没有可播放的视频来源", "message");
  frame = node("iframe", null, "player");
  frame.src =
    playerOrigin +
    "/player.html?" +
    new URLSearchParams({ v: id, t: String(seconds) });
  frame.title = "YouTube 视频";
  frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
  frame.allowFullscreen = true;
  return frame;
}

function playerMessage(message) {
  frame?.contentWindow?.postMessage(message, playerOrigin);
}

window.pauseVideo = () => playerMessage({ type: "pause" });

window.addEventListener("message", (event) => {
  if (
    !frame ||
    event.source !== frame.contentWindow ||
    event.origin !== playerOrigin
  )
    return;
  const data = event.data;
  if (data?.type === "ready") {
    for (const control of playerControls) control.disabled = false;
  }
  if (data?.type === "error")
    toast("此视频无法在 App 内播放，可在 YouTube 打开");
  if (data?.type === "state") {
    playing = data.playing === true;
    if (playButton?.isConnected)
      setIconLabel(playButton, playing ? "pause" : "play", playing ? "暂停" : "播放");
  }
  if (data?.type === "time") {
    if (Number.isFinite(data.seconds)) playbackSeconds = data.seconds;
    recordPlayback(data);
    if (rateLabel?.isConnected && Number.isFinite(data.rate))
      rateLabel.textContent = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(data.rate) + "×";
    if (screen === "watch" && video?.cues?.length) updateCue(data.seconds);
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
  return cues.sort((a, b) => a.start - b.start);
}

async function requestAutomaticCaptions(lesson) {
  const request = crypto.randomUUID();
  lesson.captionRequest = request;
  lesson.captionState = "loading";
  renderCues();
  try {
    await json(
      "youtube-captions?" +
        new URLSearchParams({
          video: lesson.id,
          language: preferences.source,
          request,
        }),
    );
  } catch {
    if (
      screen === "watch" &&
      video === lesson &&
      lesson.captionRequest === request
    ) {
      lesson.captionState = "unavailable";
      renderCues();
    }
  }
}

window.receiveYouTubeCaptions = (request, payload) => {
  if (screen !== "watch" || request !== video?.captionRequest) return;
  const result = JSON.parse(payload);
  if (result.error || !Array.isArray(result.cues) || !result.cues.length) {
    video.captionState =
      result.error === "NO_CAPTIONS" ? "none" : "unavailable";
    renderCues();
    return;
  }
  video.captionState = "ready";
  video.sourceLanguage = result.language;
  video.cues = result.cues;
  activeCue = -1;
  renderCues();
  updateCue(playbackSeconds);
};

function renderWatch() {
  renderHeader(video.title, true);
  main.append(mountPlayer(video.id));
  const panel = node("section", null, "pane");
  const analyzeButton = button("AI 解析", () => {
    const cue = video.cues[Math.max(0, activeCue)];
    if (cue) openAnalysis(cue);
    else toast("当前还没有可用字幕");
  }, "outline analyze-button");
  setIconLabel(analyzeButton, "analysis", "AI 解析");
  panel.append(row(node("h2", "双语字幕", "full"), analyzeButton));
  const options = node("details", null, "caption-options");
  options.append(
    node("summary", "字幕与播放选项"),
    row(
      fileInput(
        "使用自定义字幕",
        ".srt,.vtt,text/vtt,text/plain,application/x-subrip",
        (text) => {
          const cues = parseCaptions(text);
          if (!cues.length) throw new Error("未找到有效 SRT / VTT 字幕");
          video.captionRequest = null;
          video.captionState = "ready";
          video.sourceLanguage = null;
          video.cues = cues;
          write("captions:" + video.id, cues);
          activeCue = -1;
          renderCues();
          updateCue(playbackSeconds);
        },
      ),
      link(
        "在 YouTube 打开 ↗",
        "https://www.youtube.com/watch?v=" + video.id,
        "sublink",
      ),
    ),
  );
  cueList = node("ol", null, "transcript");
  panel.append(cueList, options);
  main.append(panel);
  void requestAutomaticCaptions(video);
}

function sourceLocale() {
  return video?.sourceLanguage || preferences.source;
}

function renderCues() {
  if (!cueList?.isConnected || screen !== "watch") return;
  stopVisibleTranslations();
  cueList.replaceChildren();
  const options = cueList.nextElementSibling;
  if (options) options.hidden = Boolean(video.cues.length);
  if (!video.cues.length) {
    const text =
      video.captionState === "loading"
        ? "正在自动加载 YouTube 字幕…"
        : video.captionState === "none"
          ? "这个视频没有可用的 YouTube 字幕。"
          : "暂时无法读取这个视频的字幕，可以重试。";
    const message = node("li", text, "message");
    message.setAttribute("role", "status");
    if (video.captionState === "unavailable")
      message.append(
        button("重试", () => void requestAutomaticCaptions(video)),
      );
    cueList.append(message);
    return;
  }
  video.cues.forEach((cue, index) => {
    const content = node("div");
    const sentence = node("p");
    const characters = Intl.Segmenter
      ? new Intl.Segmenter(sourceLocale(), { granularity: "word" }).segment(
          cue.text,
        )
      : cue.text
          .split(/([\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)/u)
          .map((segment) => ({ segment, isWordLike: /^\p{L}/u.test(segment) }));
    for (const part of characters) {
      if (part.isWordLike) {
        const word = button(part.segment, () => {
          cueList.querySelector(".selected-word")?.classList.remove("selected-word");
          word.classList.add("selected-word");
          void lookupWord(part.segment, cue);
        }, "word");
        sentence.append(word);
      } else sentence.append(document.createTextNode(part.segment));
    }
    content.append(sentence, node("p", translationFor(cue), "cue-translation"));
    const item = node(
      "li",
      null,
      "cue" + (index === activeCue ? " current" : ""),
    );
    const timestamp = button(formatTime(cue.start), () => {
      playerMessage({ type: "seek", seconds: cue.start, play: true });
      updateCue(cue.start);
    });
    item.dataset.index = String(index);
    item.append(timestamp, content);
    cueList.append(item);
  });
  void translateVisibleCues(Math.max(0, activeCue));
  startVisibleTranslations();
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
  const line = cueList.children[index];
  line?.classList.add("current");
  if (line && playing && !sheet.open) {
    const bounds = cueList.getBoundingClientRect();
    const item = line.getBoundingClientRect();
    if (item.top < bounds.top) cueList.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) cueList.scrollTop += item.bottom - bounds.bottom;
  }
  if (index >= 0) void translateVisibleCues(index);
}

function translationKey(cue) {
  return [
    preferences.engine,
    sourceLocale(),
    preferences.target,
    cue.text,
  ].join("|");
}

function translationFor(cue) {
  return translations.get(translationKey(cue))?.text || "";
}

async function translateText(text, from, to, signal) {
  if (from === to) return text;
  const nativeTranslate = async (engine) => {
    const data = await json("translate?" + new URLSearchParams({ from, to, text, engine }), { signal });
    return data.translation;
  };
  if (preferences.engine !== "platform") return nativeTranslate(preferences.engine);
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
        source: from,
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
  if (!("IntersectionObserver" in window)) return;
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
  if (!cue || cue.text.length > 1200) return;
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
    caption.textContent = "正在翻译…";
  await state.pending;
  if (
    screen !== "watch" ||
    video !== lesson ||
    key !== translationKey(cue) ||
    !caption?.isConnected
  )
    return;
  if (state.text) caption.textContent = state.text;
  else if (index === activeCue) {
    const retry = button("重试", () => {
      translations.delete(key);
      void translateCue(index);
    });
    caption.replaceChildren(document.createTextNode(state.error || "翻译暂不可用"), retry);
  }
}

const dictionaryNames = {
  bing: "必应词典",
  youdao: "有道词典",
  wordnet: "Open English WordNet",
};

function dictionarySection(parent, name, href) {
  const section = node("section", null, "dictionary-source");
  const heading = row(node("h3", name, "full"));
  if (href) {
    const external = link("↗", href, "quiet button");
    external.setAttribute("aria-label", "在" + name + "查看");
    heading.append(external);
  }
  const content = node("div");
  section.append(heading, content);
  parent.append(section);
  return content;
}

function showSenses(parent, result, word) {
  parent.replaceChildren();
  if (!result?.senses?.length)
    return parent.append(node("p", "此词典未找到词条", "muted"));
  if (result.lemma && result.lemma !== word)
    parent.append(node("p", "按原形查到：" + result.lemma, "muted"));
  if (result.phonetics?.length)
    parent.append(node("p", result.phonetics.join(" · "), "muted"));
  const senses = node("ol");
  for (const sense of result.senses) {
    const item = node("li");
    if (sense.partOfSpeech) item.append(node("strong", sense.partOfSpeech));
    for (const text of sense.definitions || []) item.append(node("p", text));
    for (const text of sense.examples || [])
      item.append(node("blockquote", text));
    senses.append(item);
  }
  parent.append(senses);
}

function wordnetCredit() {
  const credit = node("p", null, "muted");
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

function dictionaryHref(provider, word) {
  if (provider === "bing")
    return "https://www.bing.com/dict/search?q=" + encodeURIComponent(word);
  if (provider === "youdao")
    return "https://dict.youdao.com/result?word=" + encodeURIComponent(word);
  return "https://en-word.net/lemma/" + encodeURIComponent(word);
}

async function lookupOnline(provider, word, language) {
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

function showOfflineEntry(parent, result, queryEntry) {
  const entry = node("iframe", null, "offline-entry");
  entry.title = "离线词典释义";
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

async function lookupWord(word, cue) {
  const lesson = video;
  const owner = account?.userId;
  const from = sourceLocale();
  const to = preferences.target;
  const translation = translationFor(cue);
  window.pauseVideo();
  const body = openSheet("查词", "dictionary");
  const current = lookupEpoch;
  const record = makeRecord("word", word, cue, lesson, from, to, translation);
  saveRecord(record, owner, false);
  const heading = row(node("h2", word, "full"));
  if (to === "en")
    heading.append(
      link(
        "在朗文查看 ↗",
        "https://www.ldoceonline.com/search/?q=" + encodeURIComponent(word),
        "sublink",
      ),
    );
  body.append(heading);
  const offline = await TubitlePanel.getOfflineDictionaryFile().catch(
    () => undefined,
  );
  if (lookupEpoch !== current) return;
  if (offline) {
    const content = dictionarySection(body, "离线词典");
    content.textContent = "正在查询…";
    void TubitlePanel.lookup(word)
      .then((result) => {
        if (lookupEpoch !== current) {
          for (const url of result.urls || []) URL.revokeObjectURL(url);
          return;
        }
        if (!result.html)
          content.textContent = "离线词典中没有找到完全匹配的词条";
        else {
          audioUrls.push(...result.urls);
          showOfflineEntry(content, result, (entry) => lookupWord(entry, cue));
        }
        if (result.suggestions?.length) {
          content.append(
            node("p", "相关词条", "muted"),
            row(
              ...result.suggestions.map((entry) =>
                button(entry, () => lookupWord(entry, cue)),
              ),
            ),
          );
        }
      })
      .catch((error) => {
        if (lookupEpoch === current) content.textContent = error.message;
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
      target.textContent = "正在查询…";
      async function load() {
        try {
          const result = await lookupOnline(provider, word, from);
          let translated = false;
          if (
            provider !== "wordnet" &&
            !to.startsWith("zh") &&
            result.senses?.length
          ) {
            try {
              const original = result.senses;
              const convert = (text) =>
                /\p{Script=Han}/u.test(text)
                  ? translateText(text, "zh", to)
                  : text;
              result.senses = await Promise.all(
                original.slice(0, 6).map(async (sense) => ({
                  ...sense,
                  definitions: await Promise.all(
                    sense.definitions.map(convert),
                  ),
                  examples: await Promise.all(sense.examples.map(convert)),
                })),
              );
              translated = true;
            } catch {
              if (current === lookupEpoch) toast("部分释义翻译失败，显示原文");
            }
          }
          if (lookupEpoch === current) {
            showSenses(target, result, word);
            if (provider === "wordnet" && result.senses?.length)
              target.append(wordnetCredit());
          }
          if (!result.senses?.length) return null;
          return {
            provider,
            name: dictionaryNames[provider],
            language: provider === "wordnet" ? "en" : translated ? to : "zh",
            lemma: String(result.lemma || word).slice(0, 200),
            phonetics: result.phonetics?.slice(0, 3),
            senses: result.senses.slice(0, 6).map((sense) => ({
              partOfSpeech: sense.partOfSpeech.slice(0, 100),
              definitions: sense.definitions
                .slice(0, 3)
                .map((value) => value.slice(0, 800)),
              examples: sense.examples
                .slice(0, 1)
                .map((value) => value.slice(0, 400)),
            })),
          };
        } catch (error) {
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
          item.url.replaceAll("{word}", encodeURIComponent(word)),
        );
        return url.protocol === "https:"
          ? [link(item.name + " ↗", url.href)]
          : [];
      } catch {
        return [];
      }
    });
    content.append(row(...buttons));
  }
  const snapshots = (await Promise.all(tasks)).filter(Boolean);
  if (snapshots.length)
    record.analysis = snapshotPrefix + JSON.stringify(snapshots);
  saveRecord(record, owner);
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
      if (
        record.waitingForDictionary &&
        now() - Date.parse(record.createdAt) < 120000
      )
        continue;
      const { createdAt, status, waitingForDictionary, ...body } = record;
      try {
        await json("/api/extension/learning", {
          method: "POST",
          headers: {
            ...identityHeaders(owner),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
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

function showAnalysis(target, value) {
  const sections = analysisSections(value).map((item) => {
    const block = node("section", null, "analysis-section");
    if (item.title) block.append(node("h3", item.title));
    for (const line of item.lines) block.append(node("p", line));
    return block;
  });
  target.replaceChildren(...sections);
}

async function openAnalysis(cue) {
  const owner = account?.userId;
  if (!owner) {
    openSettings();
    toast("使用 Google 登录后可解析句子");
    return;
  }
  if (cue.text.length > 2000) return toast("句子过长");
  const lesson = video;
  const targetLanguage = preferences.target;
  const sourceLanguage = sourceLocale();
  window.pauseVideo();
  let result = "";
  const copy = button("复制到笔记", async () => {
    const sections = analysisSections(result).map((entry) =>
      [entry.title, ...entry.lines].filter(Boolean).join("\n"),
    );
    try {
      const text = ["原句：" + cue.text, ...sections].join("\n\n");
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
  context.append(node("h3", "原句"), node("p", cue.text));
  const output = node("div");
  const progress = node("p", "正在获取解析…", "muted");
  body.append(context, output, progress);
  const controller = new AbortController();
  analysisController = controller;
  try {
    const response = await fetch("/api/extension/analysis", {
      method: "POST",
      signal: controller.signal,
      headers: {
        ...identityHeaders(owner),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sentence: cue.text,
        targetLanguage,
        requestId: crypto.randomUUID(),
      }),
    });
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
        showAnalysis(output, result);
        progress.textContent = "正在生成…";
      }
    } finally {
      reader.releaseLock();
    }
    if (!completed || !terminal || !result.trim())
      throw new Error("解析未完整完成");
    progress.textContent = "解析完成";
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
      progress.textContent = error.message || "解析失败";
  } finally {
    if (analysisController === controller) analysisController = null;
  }
}

let libraryList, libraryMore;
function allRecords() {
  const server = new Set(records.map((record) => record.clientRecordId));
  const local = read(queueKey(), []).filter(
    (record) => !server.has(record.clientRecordId),
  );
  return [...records, ...local]
    .filter(
      (record) =>
        (!filter || filter === record.kind) &&
        (!query ||
          [record.text, record.context, record.translation].some((value) =>
            value?.toLowerCase().includes(query.toLowerCase()),
          )),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function renderLibrary() {
  renderHeader("学习库", false);
  const search = node("input");
  search.type = "search";
  search.placeholder = "搜索词句";
  search.setAttribute("aria-label", "搜索词句");
  search.maxLength = 100;
  search.value = query;
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (screen !== "library") return;
      query = search.value.trim();
      libraryScroll = 0;
      void refreshLibrary();
    }, 250);
  });
  const filters = row();
  filters.classList.add("chips");
  const setFilter = (value) => {
    filter = value;
    libraryScroll = 0;
    for (const control of filters.children) {
      control.classList.toggle("active", control.dataset.filter === filter);
      control.setAttribute(
        "aria-pressed",
        String(control.dataset.filter === filter),
      );
    }
    void refreshLibrary();
  };
  for (const [value, label] of [
    ["", "全部"],
    ["word", "单词"],
    ["sentence", "句子"],
  ]) {
    const control = button(
      label,
      () => setFilter(value),
      filter === value ? "active" : "",
    );
    control.dataset.filter = value;
    control.setAttribute("aria-pressed", String(filter === value));
    filters.append(control);
  }
  libraryList = node("div");
  libraryMore = button("加载更多", () => void loadPage());
  main.append(node("div", null, "stack"));
  const searchBox = node("div", null, "library-search");
  searchBox.append(icon("search"), search);
  main.firstChild.append(searchBox, filters);
  if (!account)
    main.append(
      link(
        "使用 Google 登录以同步学习记录",
        "com.tubitle.android://action/signin",
      ),
    );
  main.append(libraryList, libraryMore);
  redrawLibrary();
  main.scrollTop = libraryScroll;
  if (!libraryPage && account) void refreshLibrary();
}

function redrawLibrary() {
  if (screen !== "library" || !libraryList?.isConnected) return;
  const items = allRecords();
  const timeline = node("div", null, "timeline");
  let currentDay;
  items.forEach((record, index) => {
    const date = new Date(record.createdAt);
    const day = new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
    }).format(date);
    if (day !== currentDay) {
      timeline.append(node("h2", day, "day"));
      currentDay = day;
    }
    const control = button(
      "",
      () => {
        libraryScroll = main.scrollTop;
        recordIndex = index;
        reviewPrior = false;
        navigate("detail");
      },
      "entry",
    );
    const time = new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
    control.append(
      node("time", time, "muted"),
      node("span", record.kind === "word" ? "单词" : "句子", "tag"),
      node("span", record.text),
      node("span", "›"),
    );
    timeline.append(control);
  });
  libraryList.replaceChildren(
    items.length
      ? timeline
      : node("p", libraryBusy ? "正在加载…" : "暂无学习记录", "message"),
  );
  libraryMore.hidden =
    !account || (libraryPage > 0 && records.length >= libraryTotal);
  libraryMore.classList.toggle("hide", libraryMore.hidden);
  libraryMore.disabled = libraryBusy;
}

async function refreshLibrary() {
  libraryGeneration++;
  libraryBusy = false;
  records = [];
  libraryPage = 0;
  libraryTotal = 0;
  if (account) await loadPage();
  else redrawLibrary();
}

async function loadPage() {
  if (
    !account ||
    libraryBusy ||
    (libraryPage > 0 && records.length >= libraryTotal)
  )
    return;
  const generation = libraryGeneration;
  const owner = account.userId;
  libraryBusy = true;
  redrawLibrary();
  try {
    const params = new URLSearchParams({ page: String(libraryPage + 1) });
    if (filter) params.set("kind", filter);
    if (query) params.set("search", query);
    const data = await json("/api/learning?" + params);
    if (generation !== libraryGeneration || account?.userId !== owner) return;
    records = [...records, ...data.items];
    libraryTotal = data.total;
    libraryPage++;
  } catch (error) {
    if (generation === libraryGeneration)
      toast(error.message || "学习库加载失败");
  } finally {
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
    line.append(context.slice(0, index), node("strong", context.slice(index, index + expression.length), "highlighted"),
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

function renderDetail() {
  const items = reviewPrior ? reviewPrior.items : allRecords();
  const record = items[recordIndex];
  renderHeader("学习详情", true);
  if (!record) return main.append(node("p", "该学习记录暂不可用", "message"));
  $("bar").append(
    node(
      "span",
      recordIndex +
        1 +
        " / " +
        (reviewPrior ? items.length : Math.max(libraryTotal, items.length)),
      "muted",
    ),
  );
  main.append(mountPlayer(record.videoId, record.startSeconds));
  const player = node("div", null, "player-tools stack");
  playButton = setIconLabel(button("", () => playerMessage({ type: "toggle" }), "outline"), "play", "播放");
  const replay = setIconLabel(button("", () => {
    playerMessage({ type: "seek", seconds: record.startSeconds, play: true });
  }, "outline"), "replay", "重播");
  rateLabel = node("span", "1.0×", "speed");
  const slower = button("减速", () =>
    playerMessage({ type: "rate", delta: -1 }),
  );
  const faster = button("加速", () =>
    playerMessage({ type: "rate", delta: 1 }),
  );
  playerControls = [playButton, replay, slower, faster];
  for (const control of playerControls) control.disabled = true;
  const speedTools = row(slower, rateLabel, faster);
  speedTools.classList.add("speed-tools");
  player.append(row(playButton, replay), speedTools);
  main.append(player);
  const details = node("article", null, "detail pane");
  details.append(
    node(
      "p",
      (record.kind === "word" ? "单词" : "句子") +
        " · " +
        formatTime(record.startSeconds),
      "muted",
    ),
  );
  const expression = node("h2", record.text, "record-expression");
  details.append(expression);
  let sourceContext;
  if (record.context && record.context !== record.text) {
    sourceContext = node("section", null, "source-context");
    const quote = node("div", null, "context");
    quote.append(highlightedExpression(record.context, record.text));
    if (record.translation) quote.append(node("p", record.translation));
    sourceContext.append(node("h3", "视频原句"), quote);
  } else if (record.translation) details.append(node("p", record.translation));
  if (record.kind === "sentence" && record.analysis) {
    const explained = node("div");
    showAnalysis(explained, record.analysis);
    details.append(explained);
  } else if (record.kind === "word") {
    const snapshots = savedSnapshots(record);
    for (const entry of snapshots) {
      const content = dictionarySection(details, entry.name);
      showSenses(content, entry, record.text);
      if (entry.provider === "wordnet") content.append(wordnetCredit());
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
          content.textContent = "词典暂不可用";
        });
    }
  }
  if (sourceContext) details.append(sourceContext);
  if (code.test(record.videoId))
    details.append(
      link(
        "在 YouTube 打开 ↗",
        "https://www.youtube.com/watch?" +
          new URLSearchParams({
            v: record.videoId,
            t: record.startSeconds + "s",
          }),
        "sublink",
      ),
    );
  main.append(details);
  const previous = button("上一条", () => {
    recordIndex--;
    navigate("detail");
  }, "outline");
  setIconLabel(previous, "back", "上一条");
  previous.disabled = recordIndex === 0;
  const next = button(
    "下一条",
    async () => {
      if (
        !reviewPrior &&
        recordIndex + 1 >= items.length &&
        records.length < libraryTotal
      ) {
        next.disabled = true;
        await loadPage();
        if (screen !== "detail") return;
      }
      const list = reviewPrior ? reviewPrior.items : allRecords();
      const current = list.findIndex(
        (item) =>
          (item.id || item.clientRecordId) ===
          (record.id || record.clientRecordId),
      );
      if (current < 0 || current + 1 >= list.length) {
        next.disabled = false;
        return;
      }
      recordIndex = current + 1;
      navigate("detail");
    },
    "primary",
  );
  next.append(icon("forward"));
  next.disabled =
    recordIndex + 1 >= items.length &&
    (reviewPrior || records.length >= libraryTotal);
  const controls = row(previous, next);
  controls.classList.add("bottom-controls");
  $("footer").append(controls);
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

async function hydrateReview(items, owner) {
  const params = new URLSearchParams();
  for (const item of items) params.append("id", item.id);
  if (!items.length) return;
  const fresh = await json("/api/learning/flashcards?" + params);
  if (account?.userId !== owner) return;
  const key = reviewKey();
  const schedule = read(key, {});
  for (const entry of fresh) mergeReview(schedule, entry);
  write(key, schedule);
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

function dueReview(items) {
  const schedule = read(reviewKey(), {});
  return items.filter(
    (record) =>
      record.status !== "mastered" &&
      (schedule[record.clientRecordId]?.due || 0) <= now(),
  );
}

async function fetchReviewItems() {
  if (!account) return read(queueKey(""), []);
  const owner = account.userId;
  const items = [];
  for (let page = 1; page <= 100; page++) {
    const data = await json(
      "/api/learning?" + new URLSearchParams({ page: String(page) }),
    );
    if (account?.userId !== owner) return [];
    try {
      await hydrateReview(data.items, owner);
    } catch {
      /* Use the local schedule offline. */
    }
    items.push(...data.items);
    if (
      !data.items.length ||
      items.length >= data.total ||
      dueReview(items).length >= 30
    )
      break;
  }
  return items;
}

function renderReview() {
  renderHeader("闪卡复习", false);
  if (review?.owner !== (account?.userId || "")) review = null;
  const area = node("section", null, "stack review-area");
  main.append(area);
  if (review) return showReview(area);
  const begin = button(
    "开始复习",
    async () => {
      const view = epoch;
      const owner = account?.userId || "";
      begin.disabled = true;
      try {
        const items = dueReview(await fetchReviewItems());
        if (view !== epoch || owner !== (account?.userId || "")) return;
        review = { items: items.slice(0, 30), index: 0, flipped: false, owner };
        showReview(area);
      } catch (error) {
        toast(error.message || "复习记录暂不可用");
      } finally {
        begin.disabled = false;
      }
    },
    "primary",
  );
  area.append(
    node("p", "回忆单词或句意，翻面后按记忆程度评分。", "message"),
    begin,
  );
}

function showReview(area) {
  const record = review.items[review.index];
  area.replaceChildren();
  if (!record) {
    area.append(
      node(
        "p",
        review.items.length ? "本轮复习已完成" : "暂无待复习词句",
        "message",
      ),
      button("返回复习", () => {
        review = null;
        navigate("review");
      }),
    );
    return;
  }
  renderHeader("闪卡复习", false);
  $("bar").prepend(iconButton("back", "返回复习首页", () => {
    review = null;
    navigate("review");
  }));
  $("bar").append(node("span", review.index + 1 + " / " + review.items.length, "progress-count"));
  $("tabs").replaceChildren();
  const card = node("article", null, "card");
  card.append(node("h2", record.text));
  if (review.flipped) {
    const snapshots = savedSnapshots(record);
    const definition = snapshots[0]?.senses?.[0]?.definitions?.[0];
    const analysisTranslation = analysisSections(record.analysis || "")
      .find((part) => part.title === "翻译")
      ?.lines.join(" ");
    const meaning =
      record.kind === "word"
        ? definition
        : analysisTranslation || record.translation;
    card.append(node("p", meaning || "在学习详情查看释义", "card-meaning"));
    if (record.context && record.context !== record.text)
      card.append(highlightedExpression(record.context, record.text));
    card.append(
      setIconLabel(button("", () => {
        reviewPrior = { items: review.items };
        recordIndex = review.index;
        navigate("detail");
      }, "outline"), "play", "回到原片 · " + formatTime(record.startSeconds)),
    );
  } else
    card.append(
      button(
        "翻面",
        () => {
          review.flipped = true;
          showReview(area);
        },
        "primary",
      ),
    );
  area.append(card);
  if (review.flipped) {
    const choices = row();
    choices.classList.add("review-choices");
    for (const [rating, label] of [
      ["again", "忘了"],
      ["hard", "模糊"],
      ["good", "记住"],
    ]) {
      choices.append(
        button(
          label,
          async () => {
            const key = reviewKey();
            const schedule = read(key, {});
            const previous = schedule[record.clientRecordId];
            const days =
              rating === "again"
                ? 0
                : rating === "hard"
                  ? 1
                  : Math.min(365, Math.max(3, (previous?.days || 1) * 2));
            const at = Math.floor(now() / 1000) * 1000;
            schedule[record.clientRecordId] = {
              days,
              at,
              due: at + (days ? days * 86400000 : 10 * 60000),
            };
            if (!write(key, schedule)) return;
            review.index++;
            review.flipped = false;
            showReview(area);
            if (!record.id || !account) return;
            const queue = "reviewQueue:" + account.userId;
            const waiting = read(queue, []).filter(
              (event) => event.recordId !== record.id,
            );
            if (
              write(queue, [
                ...waiting,
                { recordId: record.id, reviewedAt: at, days },
              ])
            )
              void syncReview();
          },
          rating === "good" ? "full primary" : "full",
        ),
      );
    }
    area.append(choices);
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
void refreshAccount();

