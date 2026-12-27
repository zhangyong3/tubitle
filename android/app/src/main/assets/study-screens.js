"use strict";

const studyRoutes = {
  me: ["我的", () => renderMe()],
  history: ["历史记录", () => typeof renderHistory === "function" && renderHistory()],
  settings: ["设置", () => renderAccountSettings()],
  engines: ["字幕翻译 API", () => renderEngineSettings()],
  dictionaries: ["词典", () => renderDictionarySettings()],
  profile: ["编辑资料", () => renderProfile()],
  membership: ["会员套餐", () => renderMembership()],
  checkout: ["确认订阅", () => renderCheckout()],
  credits: ["积分", () => renderCredits()],
  tickets: ["工单支持", () => renderTickets()],
  ticket: ["工单详情", () => renderTicket()],
  compose: ["创建工单", () => renderTicketForm()],
  about: ["关于", () => renderAbout()],
  practice: ["练习", () => renderPractice()],
  flash: ["闪卡复习", () => renderPracticeRound("flash")],
  choice: ["选择题", () => renderPracticeRound("choice")],
  listen: ["听力复习", () => renderPracticeRound("listen")],
  cloze: ["语境填空", () => renderPracticeRound("cloze")],
  match: ["词义配对", () => renderPracticeRound("match")],
  podcasts: ["学习播客", () => renderPodcasts()],
  podsettings: ["播客设置", () => renderPodcastSettings()],
  podpick: ["选择播客素材", () => renderPodcastPicker()],
  podepisode: ["播客详情", () => renderPodcastEpisode()],
};

const studyTabs = ["channels", "library", "practice", "me"];
const studyHistory = [];
let studyRouteData;
let studyRequest;
let studyCleanup;
let studyScroll = 0;

function openStudy(where, data) {
  studyHistory.push({ screen, data: studyRouteData, scroll: main.scrollTop });
  navigate(where, { data, keepHistory: true });
}

function backFromStudy() {
  const previous = studyHistory.pop();
  if (!previous) return false;
  navigate(previous.screen, { data: previous.data, keepHistory: true, scroll: previous.scroll });
  return true;
}

function stopStudyPage() {
  studyRequest?.abort();
  studyRequest = null;
  studyCleanup?.();
  studyCleanup = null;
}

function studyPage(where, scroll) {
  const [title, render] = studyRoutes[where];
  renderHeader(title, studyHistory.length > 0);
  $("bar").classList.add("study-bar");
  studyScroll = scroll;
  main.classList.add("study");
  studyRequest = new AbortController();
  render();
}

function studyCard(...children) {
  const card = node("div", null, "study-card");
  card.append(...children);
  return card;
}

function studyInset(...children) {
  const inset = node("div", null, "study-inset");
  inset.append(...children);
  return inset;
}

function studyHeading(label) {
  return node("h3", label, "study-section-title");
}

function studyNote(label) {
  return node("p", label, "study-footnote");
}

function studyAction(label, callback, style = "") {
  return button(label, callback, ["study-action", style && "study-" + style].filter(Boolean).join(" "));
}

function studyActions(...children) {
  const actions = node("div", null, "study-actions");
  actions.append(...children);
  return actions;
}

function studyRow(label, callback, { detail, value, glyph, rawLabel = false, rawDetail = false } = {}) {
  const control = callback ? button("", callback, "study-row") : node("div", null, "study-row");
  if (glyph) {
    const emblem = node("span", null, "study-rowIcon");
    emblem.append(icon(glyph));
    control.append(emblem);
  }
  const copy = rawLabel ? contentNode("span", label, "study-copy") : node("span", label, "study-copy");
  if (detail) copy.append(rawDetail ? contentNode("small", detail) : node("small", detail));
  control.append(copy);
  if (value != null) {
    const tail = node("span", null, "study-value");
    tail.append(value instanceof Node ? value : visibleLabel(String(value)));
    control.append(tail);
  }
  if (callback) {
    const chevron = icon("chevron");
    chevron.classList.add("study-chev");
    control.append(chevron);
  }
  return control;
}

function studyField(label, input) {
  const field = node("label", label, "study-field");
  field.append(input);
  return field;
}

function studySegments(options, value, select, className = "study-segment") {
  const tabs = node("div", null, className);
  for (const [key, label] of options) {
    const tab = button(label, () => select(key));
    tab.setAttribute("aria-pressed", String(key === value));
    if (key === value && className === "practice-tabs") tab.setAttribute("aria-current", "page");
    tabs.append(tab);
  }
  return tabs;
}

function studyToggle(label, detail, checked, change, { rawLabel = false } = {}) {
  const row = node("label", null, "study-row");
  const copy = rawLabel ? contentNode("span", label, "study-copy") : node("span", label, "study-copy");
  if (detail) copy.append(node("small", detail));
  const toggle = node("input", null, "study-toggle");
  toggle.type = "checkbox";
  toggle.checked = checked;
  toggle.setAttribute("role", "switch");
  toggle.addEventListener("change", () => change(toggle.checked, toggle));
  row.append(copy, toggle);
  return row;
}

function studyMeter(value, total, label) {
  const meter = node("div", null, "meter");
  meter.setAttribute("role", "progressbar");
  meter.setAttribute("aria-label", visibleLabel(label));
  meter.setAttribute("aria-valuemax", String(total || 1));
  meter.setAttribute("aria-valuenow", String(value));
  const fill = node("span");
  fill.style.width = (total ? Math.min(1, value / total) * 100 : 0) + "%";
  meter.append(fill);
  return meter;
}

function studyEmpty(glyph, title, detail, control) {
  const empty = node("div", null, "study-empty");
  empty.append(icon(glyph), node("h3", title));
  if (detail) empty.append(studyNote(detail));
  if (control) empty.append(studyActions(control));
  return studyCard(empty);
}

function studySignIn() {
  return studyEmpty("user", "登录后查看", "", studyAction("登录或注册", () => showAuth({ fromApp: true }), "primary"));
}

function studyJson(path, method, payload, signal, timeoutMs = 15000) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onParentAbort, { once: true });
  }
  return json(path, {
    method,
    signal: controller.signal,
    cache: "no-store",
    ...(payload === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  }).catch((error) => {
    if (timedOut) {
      const err = new Error("请求超时，请检查网络后重试");
      err.name = "TimeoutError";
      throw err;
    }
    throw error;
  }).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  });
}

function studyLoad(task, display, retry, target = main, onError = () =>
  studyCard(studyInset(studyNote("暂时无法加载。"), studyActions(studyAction("重试", retry))))) {
  const current = epoch;
  const status = node("p", "正在加载…", "study-status");
  status.setAttribute("role", "status");
  target.append(status);
  return task.then((data) => {
    if (current !== epoch || !status.isConnected) return;
    display(data);
    status.remove();
    if (studyScroll) {
      main.scrollTop = studyScroll;
      studyScroll = 0;
    }
  }).catch((error) => {
    if (current !== epoch || !status.isConnected || error.name === "AbortError") return;
    status.replaceWith(onError(error));
  });
}

async function studySubmit(control, request, done, fallback) {
  if (control.disabled) return;
  const owner = account?.userId;
  control.disabled = true;
  try {
    const result = await request();
    if (owner === account?.userId && control.isConnected) done(result);
  } catch (error) {
    if (owner === account?.userId && control.isConnected) {
      toast((typeof fallback === "function" ? fallback(error) : fallback) ||
        localizedError(error.message, "暂时无法完成此操作"));
    }
  } finally {
    control.disabled = false;
  }
}

function studyConfirm(title, description, confirmLabel, submit, options = {}) {
  const area = openSheet(title, "study-confirm");
  area.classList.add("study-confirm-body");
  const destructive = Boolean(options.destructive);

  const heading = node("h2", title, "study-confirm-title");
  area.append(heading);
  if (description) {
    area.append(node("p", description, "study-confirm-desc"));
  }

  const cancel = studyAction("取消", closeSheet, "study-confirm-cancel");
  const confirm = studyAction(
    confirmLabel,
    () => submit(confirm),
    destructive ? "study-confirm-danger" : "primary"
  );
  const actions = node("div", null, "study-confirm-actions");
  actions.append(cancel, confirm);
  area.append(actions);
}

function studyDate(value, options = { month: "numeric", day: "numeric" }) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(document.documentElement.lang || "zh-CN", options).format(date);
}

const practicePath = "/api/learning/practice";

function podcastEntry(detail) {
  const entry = studyCard(studyRow("学习播客", () => openStudy("podcasts"), { detail, glyph: "headphones" }));
  entry.classList.add("podcast-entry");
  return entry;
}

let practiceCacheMem = null;

function renderPractice() {
  if (!account) {
    main.append(studySignIn());
    return;
  }
  const owner = account.userId;
  const cacheKey = "practiceCache:" + owner;
  const cached =
    practiceCacheMem?.owner === owner
      ? practiceCacheMem.data
      : read(cacheKey, null);
  const container = node("div", null, "practice-root");
  main.append(container);

  const paintOverview = (overview) => {
    const cards = overview.due ? overview.queue : overview.extra;
    const choiceItems = Array.isArray(overview.choice) ? overview.choice : [];
    const listenItems = Array.isArray(overview.listening) ? overview.listening : [];
    const clozeItems = Array.isArray(overview.cloze) ? overview.cloze : [];
    const matchItems = Array.isArray(overview.match) ? overview.match : [];

    const start = (mode, items = cards) => {
      if (mode === "match") {
        openStudy("match", { cards: items, index: 0, revealed: false, meanings: shufflePractice(items), pairs: new Set(), selected: {}, misses: 0 });
        return;
      }
      if (mode === "listen") {
        openStudy("listen", { cards: items, index: 0, revealed: false, listening: true });
        return;
      }
      if (mode === "choice") {
        const prepared = items.map((q) => ({ ...q, options: shufflePractice(q.options || []) }));
        openStudy("choice", { cards: prepared, index: 0, selected: null, correctCount: 0 });
        return;
      }
      if (mode === "cloze") {
        openStudy("cloze", { cards: items, index: 0, answered: null, inputValue: "", correctCount: 0 });
        return;
      }
      openStudy(mode, { cards: items, index: 0, revealed: false, listening: false });
    };

    const tabs = studySegments(
      [
        ["practice", "统计"],
        ["flash", "闪卡"],
        ["choice", "选择"],
        ["listen", "听力"],
        ["cloze", "填空"],
      ],
      "practice",
      (mode) => {
        if (mode === "flash") start("flash", cards);
        else if (mode === "choice") start("choice", choiceItems);
        else if (mode === "listen") start("listen", listenItems);
        else if (mode === "cloze") start("cloze", clozeItems);
      },
      "practice-tabs"
    );
    const total = overview.due + overview.completed;
    const title = node("h3", "今日复习");
    const labels = node("div", null, "practice-count");
    const due = node("strong", null, "practice-due");
    due.append(...TubitlePanel.androidQuantity(preferences.uiLanguage, "{0} 项待复习", localeNumber(overview.due))
      .map((part) => part.quantity ? contentNode("strong", part.value) : contentNode("small", part.value)));
    labels.append(due, node("small", visibleLabel("已完成 {0} / {1} 项", localeNumber(overview.completed), localeNumber(total))));
    const today = studyInset(title, labels, studyMeter(overview.completed, total, "今日复习"));
    if (cards.length) today.append(studyActions(studyAction(overview.due ? "开始今日复习" : "再练一次", () => start("flash"), "primary")));
    const todayCard = studyCard(today);
    todayCard.classList.add("today-card");

    const metrics = node("div", null, "practice-metrics");
    for (const [label, value, unit, detail] of [
      ["练过的词和表达", overview.practiced, "", "同一表达只计一次"],
      ["有练习的天数", overview.days.filter((day) => day.count > 0).length, " / 7 天", "有练习记录的日期"],
      ["闪卡回想率", overview.recall ?? "—", overview.recall == null ? "" : "%", "自评「记住了」比例"],
    ]) {
      const number = node("b", String(value));
      number.append(node("small", unit));
      const metric = studyCard(node("h3", label), number, node("small", detail));
      metric.classList.add("study-metric");
      metrics.append(metric);
    }
    const quickDrills = studyCard(
      studyRow("选择题", () => start("choice", choiceItems), {
        glyph: "review",
        detail: choiceItems.length ? visibleLabel("{0} 题可练", localeNumber(choiceItems.length)) : "保存更多词汇后自动生成",
      }),
      studyRow("听力复习", () => start("listen", listenItems), {
        glyph: "play",
        detail: listenItems.length ? visibleLabel("{0} 条原声片段", localeNumber(listenItems.length)) : "有原声时间戳的词句会出现在这里",
      }),
      studyRow("语境填空", () => start("cloze", clozeItems), {
        glyph: "book",
        detail: clozeItems.length ? visibleLabel("{0} 题可练", localeNumber(clozeItems.length)) : "带语境句子的表达会出现在这里",
      }),
      studyRow("词义配对", () => start("match", matchItems), {
        glyph: "globe",
        detail: matchItems.length ? visibleLabel("{0} 对词汇", localeNumber(matchItems.length)) : "保存 4 个以上词汇即可开始配对",
      })
    );
    const savedScroll = main.scrollTop;
    container.replaceChildren(
      tabs, todayCard, podcastEntry("用收藏的词句生成和收听播客"), studyHeading("专项练习"), quickDrills, studyHeading("近 7 天"), metrics,
      practiceChart(overview.days), studyHeading("容易忘记的表达"),
      studyCard(...(overview.difficult.length ? overview.difficult.map(({ card, forgotten, attempts }) => studyRow(card.text,
        () => start("flash", [card]), { detail: visibleLabel("近 {0} 次有 {1} 次没想起来", localeNumber(attempts), localeNumber(forgotten)), value: "再练", rawLabel: true }))
        : [studyInset(studyNote("暂时没有反复忘记的表达。"))]))
    );
    if (savedScroll) main.scrollTop = savedScroll;
  };

  let lastJson = "";
  if (cached && Array.isArray(cached.days)) {
    lastJson = JSON.stringify(cached);
    paintOverview(cached);
    if (studyScroll) {
      main.scrollTop = studyScroll;
      studyScroll = 0;
    }
    const current = epoch;
    void studyJson(practicePath, "GET", undefined, studyRequest.signal).then((fresh) => {
      if (current !== epoch || !container.isConnected || account?.userId !== owner) return;
      practiceCacheMem = { owner, data: fresh };
      write(cacheKey, fresh);
      const nextJson = JSON.stringify(fresh);
      if (nextJson !== lastJson) paintOverview(fresh);
    }).catch(() => {});
    return;
  }

  studyLoad(studyJson(practicePath, "GET", undefined, studyRequest.signal), (overview) => {
    if (account?.userId === owner) {
      practiceCacheMem = { owner, data: overview };
      write(cacheKey, overview);
    }
    paintOverview(overview);
  }, () => navigate("practice"), container);
}

function practiceChart(days) {
  const head = node("div", null, "practice-head");
  head.append(node("h3", "练习趋势"), node("small", "每日练过的词和表达"));
  const chart = node("div", null, "bar-chart");
  const max = Math.max(20, Math.ceil(Math.max(...days.map((day) => day.count)) / 4) * 4);
  days.forEach(({ day, count }, index) => {
    const label = index === days.length - 1 ? "今天" : new Intl.DateTimeFormat(document.documentElement.lang,
      { month: "numeric", day: "numeric", timeZone: "UTC" }).format(new Date(day + "T00:00:00Z"));
    const column = node("div", null, "bar-day");
    column.setAttribute("role", "img");
    column.setAttribute("aria-label", visibleLabel("{0}，{1} 项", visibleLabel(label), localeNumber(count)));
    const track = node("span", null, "bar-track");
    const bar = node("i");
    bar.style.height = 40 * count / max + "px";
    track.append(node("b", String(count)), bar);
    column.append(track, node("span", label));
    chart.append(column);
  });
  const card = studyCard(studyInset(head, chart));
  card.classList.add("trend");
  return card;
}

function shufflePractice(cards) {
  const shuffled = [...cards];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  if (shuffled.length > 1 && shuffled.every((card, index) => card.id === cards[index].id))
    shuffled.push(shuffled.shift());
  return shuffled;
}

function practiceProgress(title, hint, current, total, unit = "") {
  const info = node("div", null, "quiz-info");
  const head = node("div", null, "practice-head");
  head.append(node("h3", title), node("small", unit ? visibleLabel("{0} / {1} 对", localeNumber(current), localeNumber(total)) : localeNumber(current) + " / " + localeNumber(total)));
  info.append(head);
  if (hint) info.append(studyNote(hint));
  info.append(studyMeter(unit ? current : current - 1, total, title));
  return info;
}

function practiceResult(title, detail, next) {
  const result = node("div", null, "study-result");
  result.append(icon("check"), node("h3", title), studyNote(detail),
    studyActions(studyAction("查看统计", backFromStudy), next));
  main.append(studyCard(result));
}

function renderPracticeRound(mode) {
  const round = studyRouteData;
  if (!account) return main.append(studySignIn());
  if (!round.cards.length) {
    const emptyCopy = {
      flash: ["book", "暂无可用闪卡", "学习库中有释义的单词或有译文的句子会出现在这里。"],
      listen: ["play", "暂无可用听力卡片", "保存带完整原声片段与译文的词句后即可进行盲听复习。"],
      choice: ["review", "暂无可用选择题", "请先在学习库中保存至少 4 个带释义的表达。"],
      cloze: ["book", "暂无可用语境填空题", "保存带原句语境的单词或已解析句子后会自动生成填空题。"],
      match: ["review", "暂无可配对的词汇", "请至少保存 4 个同一语言的词汇，每个词都需有不同的词典释义。"],
    }[mode] || ["book", "暂无可练习内容", ""];
    return main.append(studyEmpty(emptyCopy[0], emptyCopy[1], emptyCopy[2],
      studyAction("去学习库", () => navigate("library"))));
  }
  if (mode === "flash" || mode === "listen") renderFlash(round, mode);
  else if (mode === "choice") renderChoice(round);
  else if (mode === "cloze") renderCloze(round);
  else renderMatching(round);
}

function repaintPractice(mode) {
  if (mode === "flash" || mode === "listen") {
    stopDictionarySpeech();
    studyCleanup?.();
    studyCleanup = null;
  }
  main.replaceChildren();
  main.scrollTop = 0;
  renderPracticeRound(mode);
}

function normalizeClozeInput(text) {
  return String(text || "")
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function renderChoice(round) {
  const q = round.cards[round.index];
  if (!q) {
    return practiceResult(
      "选择题练完了",
      visibleLabel("已完成 {0} 题，首次答对 {1} 题。", localeNumber(round.cards.length), localeNumber(round.correctCount || 0)),
      studyAction("再练一组", () => {
        Object.assign(round, {
          cards: shufflePractice(round.cards).map((item) => ({ ...item, options: shufflePractice(item.options || []) })),
          index: 0,
          selected: null,
          correctCount: 0,
        });
        repaintPractice("choice");
      }, "primary")
    );
  }
  main.append(practiceProgress("选择题", "根据释义选出对应的表达", round.index + 1, round.cards.length));

  const promptCard = studyCard(
    studyInset(
      node("span", "释义", "exercise-tag"),
      contentNode("p", q.definition, "exercise-prompt")
    )
  );
  main.append(promptCard);

  const optionsWrap = node("div", null, "choice-options");
  const answered = round.selected !== null;
  const isRight = answered && round.selected === q.answer;

  for (const opt of q.options || []) {
    const btn = button("", () => {
      if (answered || round.saving) return;
      round.selected = opt;
      if (opt === q.answer) {
        round.correctCount = (round.correctCount || 0) + 1;
        void submitPracticeAttempt(round, q.recordId, "choice", () => {}, () => {});
      }
      repaintPractice("choice");
    }, "choice-option");
    btn.append(contentNode("span", opt));
    btn.disabled = answered;
    if (answered) {
      if (opt === q.answer) {
        btn.classList.add("is-correct");
        btn.append(icon("check"));
      } else if (opt === round.selected) {
        btn.classList.add("is-wrong");
      }
    }
    optionsWrap.append(btn);
  }
  main.append(optionsWrap);

  if (answered) {
    const feedback = studyInset(
      node("p", isRight ? "回答正确！" : visibleLabel("正确答案：{0}", q.answer), isRight ? "exercise-feedback ok" : "exercise-feedback err")
    );
    if (q.lookup?.context) {
      const ctx = contentNode("p", q.lookup.context, "exercise-context");
      ctx.dir = "auto";
      feedback.append(ctx);
    }
    if (q.lookup?.contextTranslation) {
      feedback.append(contentNode("p", q.lookup.contextTranslation, "study-footnote"));
    }
    const nextBtn = studyAction(round.index + 1 < round.cards.length ? "下一题" : "查看结果", () => {
      round.index++;
      round.selected = null;
      round.pending = null;
      repaintPractice("choice");
    }, "primary");
    feedback.append(studyActions(nextBtn));
    main.append(studyCard(feedback));
  }
}

function renderCloze(round) {
  const q = round.cards[round.index];
  if (!q) {
    return practiceResult(
      "语境填空练完了",
      visibleLabel("已完成 {0} 题，答对 {1} 题。", localeNumber(round.cards.length), localeNumber(round.correctCount || 0)),
      studyAction("再练一组", () => {
        Object.assign(round, {
          cards: shufflePractice(round.cards),
          index: 0,
          answered: null,
          inputValue: "",
          correctCount: 0,
        });
        repaintPractice("cloze");
      }, "primary")
    );
  }
  main.append(practiceProgress("语境填空", "根据句子语境与提示填写缺失的表达", round.index + 1, round.cards.length));

  const sentenceEl = node("p", "", "cloze-sentence");
  sentenceEl.dir = "auto";
  const blank = node("span", round.answered ? q.answer : "\u00A0", "cloze-blank" + (round.answered === "ok" ? " is-ok" : round.answered === "err" ? " is-err" : ""));
  sentenceEl.append(document.createTextNode(q.before || ""), blank, document.createTextNode(q.after || ""));

  const hintText = q.card?.contextTranslation || q.card?.meaning || "";
  const promptBody = studyInset(node("span", "原句语境", "exercise-tag"), sentenceEl);
  if (hintText) promptBody.append(contentNode("p", hintText, "study-footnote"));
  main.append(studyCard(promptBody));

  if (!round.answered) {
    const form = node("form", null, "study-inset cloze-form");
    const input = node("input");
    input.type = "text";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.placeholder = visibleLabel("输入缺失的单词或短语…");
    input.value = round.inputValue || "";
    input.addEventListener("input", () => { round.inputValue = input.value; });

    const checkBtn = studyAction("检查答案", () => {}, "primary");
    checkBtn.type = "submit";
    const skipBtn = studyAction("看答案", () => {
      round.answered = "err";
      repaintPractice("cloze");
    });

    form.append(studyField("填写表达", input), studyActions(skipBtn, checkBtn));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      const ok = normalizeClozeInput(val) === normalizeClozeInput(q.answer);
      round.answered = ok ? "ok" : "err";
      if (ok) {
        round.correctCount = (round.correctCount || 0) + 1;
        void submitPracticeAttempt(round, q.card.id, "cloze", () => {}, () => {});
      }
      repaintPractice("cloze");
    });
    main.append(studyCard(form));
    setTimeout(() => input.focus(), 50);
  } else {
    const ok = round.answered === "ok";
    const resultBody = studyInset(
      node("p", ok ? "拼写完全正确！" : visibleLabel("参考答案：{0}", q.answer), ok ? "exercise-feedback ok" : "exercise-feedback err")
    );
    if (code.test(q.card?.videoId || "")) {
      const play = setIconLabel(studyAction("", () => openFlashVideo(q.card), "flash-video"), "play", "播放原视频");
      play.append(node("span", formatTime(q.card.startSeconds), "muted"));
      resultBody.append(play);
    } else if (q.card?.context || q.card?.text) {
      const ttsBtn = setIconLabel(studyAction("", () => {
        if ("speechSynthesis" in window) {
          try { window.speechSynthesis.cancel(); } catch {}
          const u = new SpeechSynthesisUtterance(q.card.context || q.card.text);
          u.lang = q.card.sourceLanguage || preferences.source || "en-US";
          window.speechSynthesis.speak(u);
        }
      }, "flash-video"), "audio", "朗读原句 (TTS)");
      resultBody.append(ttsBtn);
    }
    resultBody.append(studyActions(studyAction(round.index + 1 < round.cards.length ? "下一题" : "查看结果", () => {
      round.index++;
      round.answered = null;
      round.inputValue = "";
      round.pending = null;
      repaintPractice("cloze");
    }, "primary")));
    main.append(studyCard(resultBody));
  }
}

function renderFlash(round, roundMode = "flash") {
  const card = round.cards[round.index];
  if (!card) {
    return practiceResult("这组闪卡练完了", visibleLabel("已完成 {0} 张闪卡。", localeNumber(round.cards.length)), studyAction("去做配对", async () => {
      const view = epoch;
      try {
        const { match } = await studyJson(practicePath, "GET", undefined, studyRequest.signal);
        if (view !== epoch) return;
        navigate("match", { keepHistory: true, data: { cards: match, meanings: shufflePractice(match), pairs: new Set(),selected: {}, misses: 0 } });
      } catch (error) {
        if (view === epoch) toast("暂时无法加载练习");
      }
    }, "primary"));
  }
  const sentence = card.kind === "sentence";
  const start = Number(card.startSeconds);
  const end = Number(card.endSeconds);
  const listening = Boolean(round.listening && code.test(card.videoId || "") && end > start &&
    (sentence || (card.context && card.contextTranslation)));
  const modes = studyActions(...[false, true].map((mode) => {
    const control = studyAction(mode ? "听力模式" : "普通模式", () => {
      if (Boolean(round.listening) === mode || round.saving || round.pending) return;
      round.listening = mode;
      round.revealed = false;
      repaintPractice("flash");
    }, Boolean(round.listening) === mode ? "primary" : "");
    control.setAttribute("aria-pressed", String(Boolean(round.listening) === mode));
    return control;
  }));
  modes.classList.add("flashcard-modes");
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", visibleLabel("闪卡模式"));
  main.append(practiceProgress(listening ? "闪卡复习" : sentence ? "句子" : "表达",
    listening ? "" : sentence ? "先回想这句话的意思" : "先回想这句话里标出的表达是什么意思",
    round.index + 1, round.cards.length), modes);
  if (listening) main.append(flashListeningPlayer(card, start, end));
  else if (round.listening) main.append(studyNote("这张卡片缺少完整的原声或译文，使用普通模式复习。"));
  const face = node("div", null, "flashcard-face");
  main.append(face);
  renderFlashFace(round, card, face, listening);
}

function flashListeningPlayer(card, start, end) {
  const area = node("div", null, "player-viewport flash-listening-player");
  const player = mountPlayer(card.videoId, start, false, false, end);
  player.dataset.listeningClip = "true";
  const replay = studyAction("重听整句", () => {
    player.dataset.clipRequested = "true";
    delete player.dataset.autoplay;
    playerMessage({ type: "replay-clip" });
  });
  replay.disabled = true;
  const status = node("p", null, "study-footnote");
  status.setAttribute("role", "status");
  area.append(player, studyActions(replay), status);
  detailTransport = {
    ready() { replay.disabled = false; },
    state({ playing }) {
      if (!playing) return;
      player.dataset.clipRequested = "true";
      replay.textContent = visibleLabel("重听整句");
    },
    autoplayBlocked() { replay.textContent = visibleLabel("播放原声"); },
    error() {
      replay.disabled = true;
      delete player.dataset.autoplay;
      player.dataset.clipRequested = "true";
      status.textContent = visibleLabel("没有可播放的视频来源");
    },
  };
  const observer = new IntersectionObserver(([entry]) => {
    if (frame !== player) return;
    if (entry.intersectionRatio > 0.5 && !player.dataset.clipRequested) {
      player.dataset.autoplay = "true";
      startRequestedPlayback();
    } else {
      delete player.dataset.autoplay;
    }
  }, { threshold: [0.51] });
  observer.observe(player);
  studyCleanup = () => {
    observer.disconnect();
    if (frame !== player) return;
    window.pauseVideo();
    frame = null;
    detailTransport = null;
  };
  return area;
}

function renderFlashFace(round, card, face, listening) {
  face.replaceChildren();
  if (listening && !round.revealed) {
    const reveal = studyAction("揭晓", () => {
      round.revealed = true;
      renderFlashFace(round, card, face, listening);
      face.querySelector(".ratings button")?.focus({ preventScroll: true });
    }, "primary");
    const footer = studyActions(reveal);
    footer.classList.add("flashcard-footer");
    return face.append(studyNote("听完，想想这句话的意思。"), footer);
  }
  const sentence = card.kind === "sentence";
  const term = contentNode("h3", card.text, sentence ? "term sentence" : "term");
  term.dir = "auto";
  term.lang = card.sourceLanguage || "";
  const headword = row(term);
  headword.classList.add("flashcard-headword");
  const content = studyCard(headword);
  content.classList.add("flashcard");
  if (!sentence && !listening) {
    const status = node("p", null, "flashcard-speech-status study-footnote");
    status.setAttribute("role", "status");
    headword.append(iconButton("audio", "使用设备语音朗读", () =>
      speakDictionaryWord(card.text, card.sourceLanguage || "", status)));
    content.append(status);
  }
  if (!sentence && card.context && card.context !== card.text) {
    const context = highlightedExpression(card.context, card.text);
    context.classList.add("context");
    context.dir = "auto";
    context.lang = card.sourceLanguage || "";
    content.append(context);
  }
  face.append(content);
  if (!round.revealed) {
    const footer = studyActions(studyAction("显示答案", () => { round.revealed = true; repaintPractice("flash"); }, "primary"));
    footer.classList.add("flashcard-footer");
    return face.append(footer);
  }
  const answer = node("div", null, "answer");
  if (card.contextTranslation) {
    const translation = contentNode("p", card.contextTranslation, "study-footnote");
    translation.dir = "auto";
    answer.append(translation);
  }
  const dictionary = card.dictionaryEntry?.provider === "free-dictionary" ? card.dictionaryEntry : null;
  const repeatedMeaning = dictionary?.senses?.some((sense) =>
    sense.definitions?.includes(card.meaning) || sense.definitionTranslations?.includes(card.meaning));
  if (card.meaning && card.meaning !== card.contextTranslation && !repeatedMeaning) {
    const meaning = contentNode("strong", card.meaning, "flashcard-meaning");
    meaning.dir = "auto";
    meaning.lang = card.answerLanguage || "";
    answer.append(meaning);
  }
  if (card.sentenceAnalysis) {
    const analysis = node("div", null, "flashcard-analysis");
    showAnalysis(analysis, card.sentenceAnalysis, card.answerLanguage || undefined);
    answer.append(analysis);
  }
  if (dictionary?.senses?.length) {
    const entry = dictionarySection(answer, dictionary.name || dictionaryNames["free-dictionary"]);
    entry.dir = "auto";
    showSenses(entry, dictionary, card.text, { showLemma: true, showTranslations: true });
    if (dictionary.sourceUrl) entry.append(freeDictionaryCredit(dictionary.sourceUrl));
  }
  if (card.wordnet) answer.append(wordnetCredit());
  if (!listening && code.test(card.videoId || "")) {
    const play = setIconLabel(studyAction("", () => openFlashVideo(card), "flash-video"), "play", "播放原视频");
    play.setAttribute("aria-haspopup", "dialog");
    play.append(node("span", formatTime(card.startSeconds), "muted"));
    answer.append(play);
  } else if (!listening && (card.context || card.text)) {
    const sourceMeta = typeof recordSourceMeta === "function" ? recordSourceMeta(card) : null;
    const ttsBtn = setIconLabel(studyAction("", () => {
      if ("speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch {}
        const u = new SpeechSynthesisUtterance(card.context || card.text);
        u.lang = card.sourceLanguage || preferences.source || "en-US";
        window.speechSynthesis.speak(u);
      }
    }, "flash-video"), "audio", "朗读原句 (TTS)");
    if (sourceMeta?.subtitle) ttsBtn.append(node("span", sourceMeta.subtitle, "muted"));
    answer.append(ttsBtn);
  }
  content.append(answer);
  const ratings = node("div", null, "ratings");
  for (const [rating, label] of [["again", "忘了"], ["hard", "有点模糊"], ["remembered", "记住了"]]) {
    const control = studyAction(label, () => {
      if (round.saving || (round.pending && round.pending.result !== rating)) return;
      for (const choice of ratings.children) choice.disabled = true;
      void submitPracticeAttempt(round, card.id, rating, () => {
        round.index++;
        round.revealed = false;
        repaintPractice("flash");
      }, () => {
        control.textContent = visibleLabel("重试");
        control.disabled = false;
      });
    }, rating === "remembered" ? "primary" : "");
    ratings.append(control);
  }
  face.append(studyNote("根据刚才的回想情况给自己打分"), ratings);
}

function openFlashVideo(card) {
  stopDictionarySpeech();
  const body = openSheet(card.videoTitle || "YouTube 视频", "practice-video", undefined, { rawTitle: Boolean(card.videoTitle) });
  const status = node("p", null, "practice-video-status muted");
  status.setAttribute("role", "status");
  const area = node("div", null, "player-viewport");
  area.append(mountPlayer(card.videoId, Math.max(0, Number(card.startSeconds) || 0), true));
  addPlayerBack(area);
  body.append(area, status);
}

async function submitPracticeAttempt(round, recordId, result, done, failed) {
  const view = epoch;
  round.pending ??= { id: crypto.randomUUID(), recordId, result };
  round.saving = true;
  try {
    await studyJson(practicePath, "POST", round.pending);
    round.pending = null;
    round.saving = false;
    if (epoch === view) done();
  } catch {
    round.saving = false;
    if (epoch === view) {
      failed();
      toast("这次结果未能保存，请重试。");
    }
  }
}

function renderMatching(round) {
  if (round.pairs.size === round.cards.length) {
    return practiceResult("配对完成", round.misses ? visibleLabel("{0} 对全部匹配，重试 {1} 次。", localeNumber(round.cards.length), localeNumber(round.misses)) :
      visibleLabel("{0} 对全部匹配。", localeNumber(round.cards.length)),
      studyAction("再练一次", () => {
        Object.assign(round, { meanings: shufflePractice(round.cards), pairs: new Set(), selected: {}, misses: 0, feedback: "", wrong: null });
        repaintPractice("match");
      }, "primary"));
  }
  function choose(side, id) {
    if (round.saving || round.pending) return;
    round.wrong = null;
    round.selected[side] = round.selected[side] === id ? undefined : id;
    const { word, meaning } = round.selected;
    if (word && meaning) {
      if (word === meaning) return accept(id);
      round.wrong = { word, meaning };
      round.selected = {};
      round.misses++;
      round.feedback = "这两个不匹配，请再试一次。";
    } else round.feedback = word ? "已选表达，请选择释义。" : meaning ? "已选释义，请选择表达。" : "";
    repaintPractice("match");
  }
  function accept(id) {
    if (round.saving) return;
    void submitPracticeAttempt(round, id, "matched", () => {
      round.pairs.add(id);
      round.selected = {};
      round.feedback = "配对正确。";
      repaintPractice("match");
    }, () => repaintPractice("match"));
    repaintPractice("match");
  }
  function column(side, label, items) {
    const column = node("div", null, "match-column");
    column.append(node("h3", label));
    for (const card of items) {
      const source = card.dictionaryEntry;
      const meanings = source?.senses.flatMap((sense) => sense.definitions).filter(Boolean) || [];
      const control = button("", () => choose(side, card.id), "study-choice");
      control.textContent = side === "word" ? card.text : meanings[0] || card.meaning;
      if (side === "meaning" && source) {
        for (const clue of [...(source.phonetics || []), ...meanings.slice(1)])
          control.append(contentNode("span", clue, "match-clue"));
        for (const sense of source.senses) {
          if (sense.partOfSpeech)
            control.append(contentNode("span", sense.partOfSpeech, "match-clue"));
          for (const text of sense.examples || []) {
            if (!text) continue;
            const example = contentNode("i", text, "match-clue");
            example.dir = "auto";
            control.append(example);
          }
        }
      }
      control.disabled = round.pairs.has(card.id) || round.saving || Boolean(round.pending);
      control.setAttribute("aria-pressed", String(round.selected[side] === card.id));
      if (round.wrong?.[side] === card.id) control.classList.add("wrong");
      if (round.pairs.has(card.id)) {
        control.classList.add("correct");
        control.append(icon("check"));
      }
      column.append(control);
    }
    return column;
  }
  const grid = node("div", null, "match-grid");
  grid.append(column("word", "表达", round.cards), column("meaning", "词典释义", round.meanings));
  const feedback = node("p", round.saving ? "正在保存…" : round.pending ? "这次结果未能保存，请重试。" : round.feedback || "", "study-feedback");
  feedback.setAttribute("role", "status");
  main.append(practiceProgress("词义配对", "各选一个表达和对应的释义，可以从任一列开始。", round.pairs.size, round.cards.length, " 对"), grid, feedback);
  if (round.pending && !round.saving) main.append(studyAction("重试保存", () => accept(round.pending.recordId)));
}
