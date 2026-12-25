"use strict";

const podcastsPath = "/api/podcasts";
const podcastStatus = {
  queued: "排队中", working: "生成中", retry: "等待重试", failed: "生成失败",
  ready: "可以收听", blocked: "需恢复会员后继续",
};
const pendingPodcast = (status) => ["queued", "working", "retry"].includes(status);
const podcastErrors = {
  CONFIRM_PODCAST_LANGUAGE: "请先选择播客翻译与讲解语言。",
  PODCAST_MONTHLY_LIMIT: "本积分周期的播客期数已用完，请等下一周期。",
  PODCAST_ALREADY_RESERVED: "有一期播客正在排队或生成中。",
  INVALID_PODCAST_SELECTION: "请选择同一源语言且内容不同的学习记录。",
  INSUFFICIENT_CREDITS: "积分不足，无法生成播客。",
  PODCAST_NOT_CONFIGURED: "播客生成暂未开放。",
  NOT_ENOUGH_MATERIAL: "同一源语言的新素材不足，请继续积累。",
  PODCAST_NOT_DUE: "尚未到下一期时间，每期间隔至少 72 小时。",
  NOT_RETRYABLE: "本期播客已无法重试。",
};

function podcastLanguage(code) {
  return TubitlePanel.androidStudyLanguages(preferences.uiLanguage).find(([id]) => id === code)?.[1] || code || "";
}

function podcastPath(id) {
  return podcastsPath + "/" + encodeURIComponent(id);
}

const podcastPollIntervalMs = 10000;
const podcastPollMaxDurationMs = 30 * 60 * 1000;
let podcastPollState = null;

function podcastPoll(refresh) {
  const key = screen + ":" + (studyRouteData?.id || studyRouteData?.page || "");
  const current = now();
  if (!podcastPollState || podcastPollState.key !== key) {
    podcastPollState = { key, startedAt: current };
  }
  if (current - podcastPollState.startedAt >= podcastPollMaxDurationMs) {
    podcastPollState = null;
    return;
  }
  let timer = null;
  let active = true;
  function cleanup(continuing = false) {
    active = false;
    clearTimeout(timer);
    timer = null;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (continuing) {
      if (studyCleanup === cancel) studyCleanup = null;
    } else {
      podcastPollState = null;
    }
  }
  const cancel = () => cleanup(false);
  function schedule() {
    if (!active || document.hidden) return;
    if (!podcastPollState || now() - podcastPollState.startedAt >= podcastPollMaxDurationMs) {
      cleanup(false);
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!active || document.hidden) return;
      cleanup(true);
      refresh();
    }, podcastPollIntervalMs);
  }
  function onVisibilityChange() {
    if (document.hidden) {
      clearTimeout(timer);
      timer = null;
    } else {
      schedule();
    }
  }
  document.addEventListener("visibilitychange", onVisibilityChange);
  studyCleanup = cancel;
  schedule();
}

function loadPodcast(path, display) {
  const retry = () => reloadStudy();
  return studyLoad(studyJson(path, "GET", undefined, studyRequest.signal), display, retry, main, (error) =>
    error.status === 401 ? studySignIn() : studyCard(studyInset(
      studyNote("无法加载播客，请重试。"), studyActions(studyAction("重试", retry)))));
}

function renderPodcasts() {
  if (!account) return main.append(studySignIn());
  const page = studyRouteData?.page || 1;
  loadPodcast(podcastsPath + "?page=" + page, (data) => {
    const { episodes, quota } = data;
    const pending = episodes.some((episode) => pendingPodcast(episode.status));
    const header = node("div", null, "pod-current");
    const emblem = node("span", null, "study-rowIcon");
    emblem.append(icon("headphones"));
    const count = node("div");
    count.append(node("h3", visibleLabel("本周期剩余 {0} / {1} 期", localeNumber(quota.remaining), localeNumber(quota.limit))), studyNote("每期成功发布后扣 40 积分"));
    header.append(emblem, count);
    const generate = studyAction("立即生成", () => {
      if (data.notice) {
        toast(podcastErrors.CONFIRM_PODCAST_LANGUAGE);
        openStudy("podsettings");
      } else {
        openStudy("podpick", { picked: new Map(), kind: "", page: 1, language: data.preference.language });
      }
    }, "primary");
    generate.disabled = !data.notice && (!quota.remaining || pending);
    const overview = studyInset(header, studyActions(generate, studyAction("播客设置", () => openStudy("podsettings"))));
    if (!quota.remaining) overview.append(studyNote(podcastErrors.PODCAST_MONTHLY_LIMIT));
    else if (pending) overview.append(studyNote(podcastErrors.PODCAST_ALREADY_RESERVED));
    const summary = studyCard(overview);
    summary.classList.add("pod-summary");
    const { podcastClock, podcastTimeAt } = TubitleWatchTools;
    const items = episodes.map((episode) => {
      const position = podcastTimeAt(episode.manifest, episode.progress || 0, episode.progressOffset || 0);
      const status = episode.completedAt ? "已听完" : episode.status === "ready" && position > 0 ?
        visibleLabel("继续收听 · {0}", podcastClock(position)) : podcastStatus[episode.status];
      return studyRow(episode.title || "学习播客", () => openStudy("podepisode", { id: episode.id }), {
        glyph: "headphones", detail: [studyDate(episode.createdAt), status].filter(Boolean).join(" · "),
        value: episode.status === "ready" ? podcastClock(episode.durationMs) : null,
        rawLabel: Boolean(episode.title),
      });
    });
    main.append(summary, studyHeading("已生成播客"), items.length ? studyCard(...items) :
      studyEmpty("headphones", "还没有播客", "从学习库选择单词或句子，生成你的第一期。"));
    if (page > 1 || episodes.length === 10) main.append(studyPager(page, episodes.length === 10, (next) => reloadStudy({ page: next })));
    main.append(studyNote("播客和脚本保留 30 天。"));
    if (pending) podcastPoll(reloadStudy);
  });
}

function updatePodcastPreference(data) {
  return studyJson(podcastsPath, "PATCH", data).catch((error) => {
    throw new Error(podcastErrors[error.message] || "播客设置暂时无法保存");
  });
}

function renderPodcastSettings() {
  if (!account) return main.append(studySignIn());
  loadPodcast(podcastsPath, ({ plan, preference, notice }) => {
    const selectedLanguage = notice ? "" : preference.language;
    const language = studyRow("翻译与讲解语言", () => selectStudyOption("翻译与讲解语言",
      [["", TubitlePanel.androidStudyLanguages(preferences.uiLanguage)]], selectedLanguage, (value) =>
        studySubmit(language, () => updatePodcastPreference({ language: value }), reloadStudy)),
    { value: podcastLanguage(selectedLanguage) });
    const auto = plan === "pro" || preference.enabled ? studyToggle("每 3 天自动生成",
      "默认关闭 · 只使用尚未播过的新素材", Boolean(preference.enabled), async (checked, toggle) => {
        toggle.disabled = true;
        try {
          await updatePodcastPreference({ enabled: checked });
          if (toggle.isConnected) reloadStudy();
        } catch (error) {
          if (toggle.isConnected) {
            toggle.checked = !checked;
            toast(error.message);
          }
        } finally { toggle.disabled = false; }
      }) : studyRow("每 3 天自动生成", () => openStudy("membership"), { detail: "Pro 会员可开启", value: "查看套餐" });
    const next = preference.enabled && preference.nextDueAt ? [studyInset(studyNote(visibleLabel("下次检查 · {0}", studyDate(preference.nextDueAt, {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    }))))] : [];
    main.append(studyCard(language), studyNote("修改仅影响之后创建的播客。"), studyCard(auto, ...next));
  });
}

function renderPodcastPicker() {
  if (!account) return main.append(studySignIn());
  const draft = studyRouteData;
  const { page, kind, picked } = draft;
  const params = new URLSearchParams({ page });
  if (kind) params.set("kind", kind);
  main.append(studyNote("选择 1–8 条同一源语言的单词或句子。"),
    studySegments([["", "全部"], ["word", "单词"], ["sentence", "已分析句子"]], kind, (next) =>
      reloadStudy({ ...draft, kind: next, page: 1 })));
  loadPodcast(podcastsPath + "/materials?" + params, ({ rows, hasMore }) => {
    const entries = studyCard();
    const footer = node("div", null, "pod-picker-footer");
    function redraw() {
      const language = picked.values().next().value?.sourceLanguage;
      entries.replaceChildren(...(rows.length ? rows.map((record) => {
        const row = studyToggle(record.text, visibleLabel(record.kind === "word" ? "单词" : "已分析句子") + " · " + podcastLanguage(record.sourceLanguage),
          picked.has(record.id), (checked) => {
            if (!checked) picked.delete(record.id);
            else if (picked.size < 8 && (!language || language === record.sourceLanguage)) picked.set(record.id, record);
            redraw();
          }, { rawLabel: true });
        const toggle = row.querySelector("input");
        toggle.setAttribute("role", "checkbox");
        toggle.disabled = !picked.has(record.id) && (picked.size === 8 || Boolean(language && language !== record.sourceLanguage));
        return row;
      }) : [studyInset(studyNote("暂无可选素材。"), studyActions(studyAction("去学习库", () => navigate("library"))))]));
      const head = node("div", null, "practice-head");
      head.append(node("strong", visibleLabel("已选 {0} / 8 条", localeNumber(picked.size))));
      if (picked.size) head.append(studyAction("清空选择", () => { picked.clear(); redraw(); }));
      const confirm = studyAction("确认生成", () => studyConfirm("生成学习播客",
        visibleLabel("已选 {0} 条 · {1} → {2}。每期成功发布后扣 40 积分。", localeNumber(picked.size), podcastLanguage(language), podcastLanguage(draft.language)),
        "提交生成", (control) => studySubmit(control, () => submitPodcast(podcastsPath, "POST", { recordIds: [...picked.keys()] }),
          (episode) => navigate("podepisode", { keepHistory: true, data: { id: episode.id } }))), "primary");
      confirm.disabled = !picked.size;
      footer.replaceChildren(head, ...(picked.size ? [studyNote([...picked.values()].map((record) => record.text).join(" · "))] : []), confirm);
    }
    main.append(entries);
    if (page > 1 || hasMore) main.append(studyPager(page, hasMore, (next) => reloadStudy({ ...draft, page: next })));
    main.append(footer);
    redraw();
  });
}

async function submitPodcast(path, method, body) {
  try { return await studyJson(path, method, body); }
  catch (error) { throw new Error(podcastErrors[error.message] || "暂时无法完成此操作。"); }
}

function renderPodcastEpisode() {
  if (!account) return main.append(studySignIn());
  const path = podcastPath(studyRouteData.id);
  loadPodcast(path, ({ episode, sources }) => {
    const body = node("div", null, "pod-detail");
    body.append(episode.title ? contentNode("h3", episode.title) : node("h3", "学习播客"),
      studyNote([podcastLanguage(episode.sourceLanguage) + " → " + podcastLanguage(episode.translationLanguage), visibleLabel("{0}创建", studyDate(episode.createdAt))].join(" · ")),
      studyNote(visibleLabel("到期时间 · {0}", studyDate(episode.expiresAt))));
    main.append(studyCard(body));
    if (episode.status === "ready" && episode.manifest.length) attachPodcastPlayer(episode, sources, body);
    else {
      body.append(studyNote(podcastStatus[episode.status] || "暂不可用"));
      if (pendingPodcast(episode.status)) podcastPoll(reloadStudy);
      if (["failed", "blocked"].includes(episode.status)) {
        const retry = studyAction("重试本期", () => studySubmit(retry, () => submitPodcast(path, "POST"), reloadStudy), "primary");
        retry.disabled = episode.manualRetries >= 3;
        body.append(studyActions(retry));
      }
    }
    const remove = studyAction("删除本期", () => studyConfirm("删除本期播客", "删除本期播客、脚本和音频？已消耗的积分不会退回。", "确认删除",
      (confirm) => studySubmit(confirm, () => submitPodcast(path, "DELETE"), backFromStudy)), "pod-delete");
    remove.classList.add("pod-delete");
    main.append(studyActions(remove));
  });
}

function attachPodcastPlayer(episode, sources, body) {
  const { podcastClock, podcastTimeAt, podcastPositionAt } = TubitleWatchTools;
  const parts = episode.manifest;
  const total = parts.reduce((sum, part) => sum + part.durationMs, 0);
  const path = podcastPath(episode.id);
  const audio = new Audio();
  audio.preload = "metadata";
  const owner = account.userId;
  const client = crypto.randomUUID();
  let sequence = 0;
  let loaded = -1;
  let desired = { index: Math.max(0, Math.min(episode.progress || 0, parts.length - 1)), offsetMs: episode.progressOffset || 0 };
  let timer;
  let disposed = false;
  let last = 0;
  let listened = 0;
  let engaged = false;
  let delivery = Promise.resolve();
  let running = false;
  const progress = node("input", null, "pod-seek");
  progress.type = "range";
  progress.min = "0";
  progress.max = String(total);
  progress.step = "1";
  progress.setAttribute("aria-label", visibleLabel("整期播放进度"));
  const position = node("span");
  const times = node("div", null, "pod-times");
  times.append(position, node("span", podcastClock(total)));
  const controls = node("div", null, "pod-controls");
  const play = studyAction("播放", () => {
    if (!running) {
      const at = podcastTimeAt(parts, desired.index, desired.offsetMs);
      seek(at >= total ? 0 : at, true);
    } else {
      audio.pause();
      running = false;
      flush();
      draw();
    }
  }, "primary");
  const mute = studyAction("静音", () => {
    audio.muted = !audio.muted;
    mute.textContent = visibleLabel(audio.muted ? "取消静音" : "静音");
    volume.value = String(audio.muted ? 0 : audio.volume);
  });
  const volume = node("input", null, "pod-volume");
  volume.type = "range";
  volume.min = "0";
  volume.max = "1";
  volume.step = "0.05";
  volume.value = "0.8";
  audio.volume = 0.8;
  volume.setAttribute("aria-label", visibleLabel("音量"));
  volume.addEventListener("input", () => {
    audio.volume = Number(volume.value);
    if (audio.muted) mute.click();
  });
  const speed = node("select");
  speed.setAttribute("aria-label", visibleLabel("播放速度"));
  for (const rate of [0.75, 1, 1.25, 1.5]) {
    const option = node("option", rate + "×");
    option.value = String(rate);
    speed.append(option);
  }
  speed.value = "1";
  speed.addEventListener("change", () => { audio.playbackRate = Number(speed.value); });
  controls.append(play, mute, volume, speed);
  const player = node("div", null, "pod-player");
  player.append(progress, times, controls);
  body.append(player);

  const script = episode.script?.segments || [];
  const lines = script.map((segment, index) => {
    const at = podcastTimeAt(parts, index, 0);
    const control = studyRow(segment.spokenText, () => seek(at, true), { rawLabel: true });
    control.prepend(node("span", podcastClock(at), "study-value"));
    return control;
  });
  const scriptTitle = node("div", null, "pod-title-row");
  scriptTitle.append(studyHeading("播客脚本"), studyAction("导出脚本", async () => {
    const lines = [episode.title, podcastLanguage(episode.sourceLanguage) + " → " + podcastLanguage(episode.translationLanguage),
      ...script.map((segment) => segment.spokenText), ...sources.map((source) => source.text + (code.test(source.videoId || "") ?
        " https://www.youtube.com/watch?v=" + source.videoId + "&t=" + Math.floor(source.startSeconds || 0) : ""))];
    try { await saveStudyText(episode.title || "学习播客", lines.join("\n\n")); }
    catch { toast("暂时无法导出脚本"); }
  }));
  if (script.length) {
    const card = studyCard(...lines);
    card.classList.add("pod-script");
    main.append(scriptTitle, card);
  }
  if (sources.length) {
    const details = node("details", null, "pod-source");
    details.append(node("summary", "来自你的学习库"));
    for (const source of sources) {
      details.append(code.test(source.videoId || "") ?
        link(source.text, "https://www.youtube.com/watch?" + new URLSearchParams({ v: source.videoId, t: Math.floor(source.startSeconds || 0) }), "sublink") :
        contentNode("p", source.text, "study-footnote"));
    }
    main.append(studyCard(studyInset(details)));
  }
  function flush() {
    if (!engaged || owner !== account?.userId) return;
    const body = { client, sequence: ++sequence, segment: desired.index,
      offset: Math.round(Math.max(0, Math.min(90000, parts[desired.index].durationMs, desired.offsetMs))),
      deltaMs: Math.round(Math.min(30000, listened)) };
    listened = 0;
    delivery = delivery.then(async () => {
      if (owner !== account?.userId) return;
      try { await studyJson(path, "PUT", body); }
      catch {
        if (owner === account?.userId && !disposed) {
          try { await studyJson(path, "PUT", body); } catch { /* A subsequent checkpoint can still save the position. */ }
        }
      }
    });
  }
  function draw() {
    const time = podcastTimeAt(parts, desired.index, desired.offsetMs);
    if (document.activeElement !== progress) progress.value = String(time);
    position.textContent = podcastClock(time);
    play.textContent = visibleLabel(running ? "暂停" : time > 0 && time < total ? "继续播放" : "播放");
    for (const [index, line] of lines.entries()) {
      line.classList.toggle("active", desired.index === index);
      if (desired.index === index) line.setAttribute("aria-current", "true");
      else line.removeAttribute("aria-current");
    }
  }
  function seek(time, autoplay) {
    if (disposed) return;
    desired = podcastPositionAt(parts, time);
    engaged = true;
    last = 0;
    flush();
    running = autoplay && time < total;
    if (loaded !== desired.index) {
      loaded = desired.index;
      audio.src = path + "/audio/" + loaded;
      audio.playbackRate = Number(speed.value);
    }
    if (audio.readyState > 0) audio.currentTime = desired.offsetMs / 1000;
    if (running) void audio.play().catch((error) => {
      if (disposed || error.name === "AbortError") return;
      running = false;
      draw();
      toast("暂时无法播放播客，请重试");
    });
    else audio.pause();
    draw();
  }
  progress.addEventListener("input", () => { position.textContent = podcastClock(Number(progress.value)); });
  progress.addEventListener("change", () => seek(Number(progress.value), running));
  audio.addEventListener("loadedmetadata", () => {
    audio.currentTime = Math.min(audio.duration || Infinity, desired.offsetMs / 1000);
    audio.playbackRate = Number(speed.value);
  });
  audio.addEventListener("timeupdate", () => {
    if (!audio.seeking && running && loaded === desired.index) {
      const now = performance.now();
      if (!audio.paused && last && now - last < 2000) listened += now - last;
      last = now;
      desired.offsetMs = Math.min(parts[loaded].durationMs, audio.currentTime * 1000);
      draw();
    }
  });
  audio.addEventListener("waiting", () => { last = 0; });
  audio.addEventListener("ended", () => {
    desired.offsetMs = parts[loaded].durationMs;
    seek(podcastTimeAt(parts, loaded, desired.offsetMs), loaded + 1 < parts.length);
  });
  timer = setInterval(() => { if (running) flush(); }, 15000);
  const saveWhenHidden = () => { if (document.hidden) flush(); };
  document.addEventListener("visibilitychange", saveWhenHidden);
  studyCleanup = () => {
    flush();
    disposed = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", saveWhenHidden);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };
  progress.value = String(podcastTimeAt(parts, desired.index, desired.offsetMs));
  draw();
}
