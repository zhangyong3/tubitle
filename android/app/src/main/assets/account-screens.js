"use strict";

const membershipPath = "/api/user/membership";
const engines = [
  ["edge-free", "Microsoft Edge"], ["chrome-local", "Chrome Translator", "仅桌面 Chrome 可用"],
  ["google-free", "Google"], ["volcengine-free", "Volcengine"], ["tencent-free", "Tencent Transmart"],
  ["microsoft", "Microsoft Translator"], ["google", "Google Cloud Translation"],
];
const onlineDictionaries = [
  ["free-dictionary", "FreeDictionaryAPI.com", "支持多种语言"], ["wordnet", "Open English WordNet", "仅支持英语"],
  ["bing", "必应词典", "主要支持英语和中文"], ["youdao", "有道词典", "支持英语、中文、日语、韩语和法语"],
];
const initialMicrosoftEndpoint = "https://api.cognitive.microsofttranslator.com";

function studyBadge(label, emblem) {
  const badge = node("span", null, "study-badge");
  if (emblem) badge.append(icon(emblem));
  badge.append(node("span", label));
  return badge;
}

function memberLevel(data) {
  return data.plan === "pro" ? "Pro 会员" : "免费版";
}

function accountAvatar(name, image) {
  const fallback = () => { block.textContent = Array.from(name?.trim() || "用")[0]; };
  const block = node("div", null, "study-avatar");
  block.setAttribute("role", "img");
  block.setAttribute("aria-label", visibleLabel("用户头像"));
  if (!image || !/^(https:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(image)) fallback();
  else {
    const picture = node("img");
    picture.alt = "";
    picture.referrerPolicy = "no-referrer";
    picture.addEventListener("error", fallback, { once: true });
    picture.src = image;
    block.append(picture);
  }
  return block;
}

function renderMe() {
  const profile = account ? button("", () => openStudy("profile"), "study-profile") : node("div", null, "study-profile");
  const identity = node("span", null, "study-identity");
  identity.append(account ? contentNode("b", account.name) : node("b", "未登录"), node("small", account?.email || "登录后查看会员和积分", "study-footnote"));
  const profileAvatar = account ? accountAvatar(account.name, account.image) : node("span", null, "study-avatar");
  if (!account) profileAvatar.append(icon("user"));
  profile.append(profileAvatar, identity);
  if (account) {
    const edit = node("span", "编辑资料", "edit-hint");
    edit.append(icon("chevron"));
    profile.append(edit);
  } else profile.append(studyAction("登录", () => showAuth({ fromApp: true }), "primary"));
  main.append(profile);
  const membership = studyRow("会员套餐", () => openStudy("membership"), { glyph: "crown" });
  const historyCountBadge = node("span", "", "history-count-pill");
  historyCountBadge.hidden = true;
  const historyRow = studyRow("历史记录", () => openStudy("history"), {
    glyph: "history",
    detail: "查词、AI 难句分析与语聊录音",
    value: historyCountBadge,
  });
  const creditsValue = node("span", null, "study-value");
  const credits = studyRow("积分", () => openStudy("credits"), { glyph: "coins", value: creditsValue });
  if (account) main.append(studyCard(membership));
  main.append(studyCard(
    historyRow,
    studyRow("设置", () => openStudy("settings"), { glyph: "settings", detail: "语言、AI 语音聊天、翻译引擎、词典" }),
    credits,
    studyRow("工单支持", () => openStudy("tickets"), { glyph: "ticket" }),
    studyRow("关于", () => openStudy("about"), { glyph: "info" }),
  ));
  if (typeof countMobileHistory === "function") {
    void countMobileHistory().then((total) => {
      if (!historyCountBadge.isConnected) return;
      if (total > 0) {
        historyCountBadge.textContent = visibleLabel("{0} 条", localeNumber(total));
        historyCountBadge.hidden = false;
      }
    }).catch(() => {});
  }
  if (!account) return;
  const logout = studyCard(studyRow("退出登录", () => studyConfirm(
    "退出登录",
    "退出当前 Tubitle 账号？",
    "退出登录",
    (confirm) => studySubmit(confirm, () => studyJson("/api/auth/sign-out", "POST", {}), () => {
      closeSheet();
      applyAccount(null);
    }, "退出失败，请重试"),
    { destructive: true }
  ), { glyph: "signout" }));
  logout.classList.add("account-actions");
  main.append(logout);
  const signal = studyRequest.signal;
  void studyJson(membershipPath, "GET", undefined, signal).then((data) => {
    if (!membership.isConnected) return;
    membership.replaceWith(studyRow("会员套餐", () => openStudy("membership"), {
      glyph: "crown", detail: data.subscription?.status === "pending_cancel" ? "到期转为免费版" : undefined,
      value: studyBadge(memberLevel(data)),
    }));
    creditsValue.textContent = visibleLabel("{0} 可用", localeNumber(data.credits.balance));
  }).catch(() => {});
}

function renderProfile() {
  if (!account) return main.append(studySignIn());
  let image = account.image || "";
  const form = node("form", null, "study-inset");
  const area = node("div", null, "avatar-field");
  const preview = node("span");
  preview.append(accountAvatar(account.name, image));
  const file = node("input");
  file.type = "file";
  file.hidden = true;
  file.accept = "image/png,image/jpeg,image/webp";
  const options = node("div", null, "avatar-options");
  const username = node("input");
  username.value = account.name;
  username.required = true;
  username.maxLength = 100;
  const email = node("input");
  email.value = account.email;
  email.readOnly = true;
  const renderAvatar = () => preview.replaceChildren(accountAvatar(username.value, image));
  const save = studyAction("保存资料", () => {}, "primary");
  save.type = "submit";
  file.addEventListener("change", () => {
    const asset = file.files[0];
    if (!asset) return;
    if (!/^image\/(?:png|jpeg|webp)$/.test(asset.type) || asset.size > 2 * 1024 * 1024) {
      file.value = "";
      return toast("请选择小于 2 MB 的 PNG、JPG 或 WebP 图片");
    }
    const reader = new FileReader();
    save.disabled = true;
    reader.onload = () => { image = String(reader.result); renderAvatar(); };
    reader.onerror = () => toast("读取头像失败");
    reader.onloadend = () => { save.disabled = false; };
    reader.readAsDataURL(asset);
  });
  options.append(studyAction("更换头像", () => file.click()), studyAction("移除头像", () => {
    image = "";
    file.value = "";
    renderAvatar();
  }));
  area.append(preview, options, file);
  form.append(area, studyField("用户名", username), studyField("电子邮箱", email), studyActions(save));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = username.value.trim();
    if (!name) return toast("请输入用户名");
    if (name === account.name && image === (account.image || "")) return backFromStudy();
    void studySubmit(save, () => studyJson("/api/user/profile", "PATCH", { name, image }), (updated) => {
      applyAccount(updated, { keepPage: true });
      backFromStudy();
      toast("资料已更新");
    }, "保存资料失败，请重试");
  });
  main.append(studyCard(form));
}

function renderMembership() {
  if (!account) return main.append(studySignIn());
  studyLoad(studyJson(membershipPath, "GET", undefined, studyRequest.signal), drawPlans, reloadStudy);
}

const CHECKOUT_PRODUCTS = {
  "tubitle-pro-monthly": {
    title: "Tubitle Pro 月付（早鸟价）",
    price: "US$6.90",
    original: "US$9.90",
    unit: "/ 月",
    note: "按月自动续费，可在会员套餐页随时关闭续费。适用税费由收银台显示。",
  },
  "tubitle-pro-yearly": {
    title: "Tubitle Pro 年付（早鸟价）",
    price: "US$59.00",
    original: "US$79.00",
    unit: "/ 年（约 US$4.92/月）",
    note: "按年自动续费，相比月付立省 29%，可在会员套餐页随时关闭续费。适用税费由收银台显示。",
  },
  "tubitle-credits-1000": {
    title: "1,000 积分加油包",
    price: "US$6.90",
    original: "",
    unit: "一次性购买",
    note: "Pro 会员专享，最多 250 分钟标准语聊或 50 分钟实时发音纠错。180 天有效，优先消耗每月订阅积分。",
  },
  "tubitle-credits-3000": {
    title: "3,000 积分加油包（更划算）",
    price: "US$16.90",
    original: "",
    unit: "一次性购买",
    note: "Pro 会员专享，最多 750 分钟标准语聊或 150 分钟实时发音纠错。180 天有效，优先消耗每月订阅积分。",
  },
};

function drawPlans(data) {
  const pro = data.plan === "pro";
  const ending = data.subscription?.status === "pending_cancel";
  const date = studyDate(data.subscription?.currentPeriodEnd, { year: "numeric", month: "numeric", day: "numeric" });
  let billing = data.yearlyCheckoutAvailable ? "yearly" : "monthly";

  function plan(title, badge, priceSpec, notes, actions) {
    const header = node("div", null, "plan-head");
    header.append(node("h3", title), studyBadge(badge, priceSpec ? "crown" : undefined));
    const benefits = node("div", null, "plan-benefits");
    for (const note of notes) {
      const item = node("p");
      item.append(icon("check"), node("span", note));
      benefits.append(item);
    }
    const content = studyInset(header);
    if (priceSpec) {
      const amount = node("p", "", "plan-price");
      amount.append(node("span", priceSpec.price + " "));
      if (priceSpec.original) {
        const orig = node("s", priceSpec.original, "plan-original");
        amount.append(orig, " ");
      }
      amount.append(node("small", priceSpec.unit));
      content.append(amount);
      if (priceSpec.subline) content.append(studyNote(priceSpec.subline));
      if (date) content.append(studyNote(visibleLabel(ending ? "Pro 权益保留至 {0}" : "下次续费日期 · {0}", date)));
    }
    content.append(benefits);
    if (actions) content.append(studyActions(...(Array.isArray(actions) ? actions : [actions])));
    const card = studyCard(content);
    if (priceSpec) card.classList.add("plan-card");
    return card;
  }

  const freePlan = plan(
    "免费版",
    !pro ? "当前套餐" : ending ? "到期后生效" : "免费",
    null,
    [
      "每日免费体验标准 AI 语音陪聊",
      "每月 100 免费积分，可用于语聊、难句分析与 1 期播客",
      "闪卡、词义选择、听力训练与填空等复习功能",
      "导入自己的 MDX 词典离线查词 · Anki 与带批注 PDF 导出",
    ],
    pro && !ending && data.subscription?.subscriptionNo
      ? studyAction("到期转为免费版", () =>
          studyConfirm(
            "关闭自动续费",
            visibleLabel("Pro 权益保留至 {0}，到期后转为免费版。", date),
            "确认关闭续费",
            (confirm) =>
              studySubmit(
                confirm,
                () =>
                  studyJson("/api/user/subscriptions/cancel", "POST", {
                    subscriptionNo: data.subscription.subscriptionNo,
                  }),
                () => {
                  reloadStudy();
                  toast("已关闭自动续费");
                },
                "关闭续费失败，请重试"
              )
          )
        )
      : null
  );

  const proContainer = node("div", null, "pro-plan-slot");
  function renderProCard() {
    proContainer.replaceChildren();
    const isYearly = billing === "yearly" && data.yearlyCheckoutAvailable;
    const productId = isYearly ? "tubitle-pro-yearly" : "tubitle-pro-monthly";
    const priceSpec = isYearly
      ? {
          price: "US$4.92",
          original: "US$6.58",
          unit: "/ 月",
          subline: "按年计费 US$59.00/年（原价 US$79）· 早鸟立省 29%",
        }
      : {
          price: "US$6.90",
          original: "US$9.90",
          unit: "/ 月",
          subline: "早鸟月付特惠 · 随时可取消",
        };
    const upgrade = studyAction(
      isYearly ? "订阅 Pro 年付" : "订阅 Pro 月付",
      () => openStudy("checkout", { productId }),
      "primary"
    );
    upgrade.disabled = !data.checkoutAvailable;
    if (ios) upgrade.hidden = true;

    const proCard = plan(
      "Tubitle Pro",
      pro ? (ending ? "已关闭续费" : "当前套餐") : "早鸟价",
      priceSpec,
      [
        "包含免费版全部功能，并升级：",
        "每月最多 375 分钟标准语聊或 75 分钟实时发音纠错（1,500 积分）",
        "积分充足时，可以随时使用 AI 难句分析与智能翻译",
        "学习库记录数不限",
        "每个积分周期最多生成 15 期播客（支持定期自动生成）",
      ],
      pro || ios ? null : upgrade
    );
    if (!pro && !ios && data.yearlyCheckoutAvailable) {
      const switcher = studySegments(
        [
          ["yearly", "年付 · 省 29%"],
          ["monthly", "月付"],
        ],
        billing,
        (next) => {
          billing = next;
          renderProCard();
        }
      );
      switcher.classList.add("billing-switch");
      proContainer.append(switcher);
    }
    proContainer.append(proCard);
  }
  renderProCard();

  function renderTopups() {
    if (!pro || ios) return;
    const packs = [
      ["tubitle-credits-1000", "1,000 积分加油包", "US$6.90", "最多 250 分钟标准或 50 分钟实时 · 180 天有效"],
      ["tubitle-credits-3000", "3,000 积分加油包", "US$16.90", "更划算 · 最多 750 分钟标准或 150 分钟实时 · 180 天有效"],
    ];
    const available = packs.filter(
      ([id]) => data.topupCheckoutAvailable?.[id] !== false && data.checkoutAvailable
    );
    if (!available.length) return;
    main.append(studyHeading("Pro 积分加油包"));
    const list = studyCard(
      ...available.map(([id, title, price, detail]) =>
        studyRow(title, () => openStudy("checkout", { productId: id }), {
          glyph: "coins",
          detail,
          value: studyBadge(price),
        })
      )
    );
    main.append(list);
  }

  if (data.trialEndsAt) {
    main.append(
      plan(
        "Pro 7 天试用",
        "当前套餐",
        null,
        [
          "300 试用积分 · 已解锁 Live 实时发音纠错",
          visibleLabel("Pro 权益保留至 {0}，到期自动回到免费版不扣费", studyDate(data.trialEndsAt)),
        ],
        null
      ),
      studyHeading("升级正式会员"),
      proContainer,
      freePlan
    );
  } else if (pro) {
    main.append(proContainer);
    renderTopups();
    main.append(studyHeading("调整套餐"), freePlan);
  } else {
    main.append(freePlan);
    if (data.trialOffer?.eligible) {
      const claim = studyAction(
        "免绑卡领取 7 天 Pro",
        () => {
          void studySubmit(
            claim,
            () => studyJson(membershipPath, "POST", {}),
            reloadStudy,
            error => error.message === "AI_TRIAL_DAILY_LIMIT"
              ? "今天的 Pro 试用名额已用完，请明天再来。"
              : "试用暂不可领取"
          );
        },
        "primary"
      );
      main.append(
        plan(
          "Pro 7 天免费试用",
          "免绑卡",
          null,
          ["赠送 300 试用积分 · 体验 Live 实时发音纠错", "到期自动回到免费版，不自动扣费"],
          claim
        )
      );
    }
    main.append(studyHeading("升级会员"), proContainer);
    if (!data.checkoutAvailable) main.append(studyNote("目前暂无法开通 Pro。"));
  }
}

function renderCheckout() {
  if (!account) return main.append(studySignIn());
  if (ios) {
    main.append(studyNote("iOS 暂未开放应用内订阅。"));
    return;
  }
  const productId = studyRouteData?.productId || "tubitle-pro-monthly";
  const spec = CHECKOUT_PRODUCTS[productId] || CHECKOUT_PRODUCTS["tubitle-pro-monthly"];
  const heading = node("div", null, "plan-head");
  heading.append(node("h3", spec.title), studyBadge(productId.includes("credits") ? "加油包" : "早鸟价", "crown"));
  const priceLine = node("p", "", "plan-price");
  priceLine.append(node("span", spec.price + " "));
  if (spec.original) priceLine.append(node("s", spec.original, "plan-original"), " ");
  priceLine.append(node("small", spec.unit));
  const card = studyCard(studyInset(heading, priceLine, studyNote(spec.note)));
  card.classList.add("plan-card");
  const control = studyAction("前往收银台", () => studySubmit(control, async () => {
    const { checkout_url } = await studyJson("/api/payment/checkout", "POST", {
      product_id: productId, payment_provider: "waffo", redirect: "/settings/membership",
      locale: androidWebLocale(),
    });
    const url = new URL(checkout_url);
    if (url.protocol !== "https:") throw new Error("收银台地址无效");
    return url.href;
  }, (url) => {
    const checkout = link("打开收银台", url, "button study-action study-primary");
    control.replaceWith(checkout);
    checkout.addEventListener("click", () => {
      const timer = setInterval(window.refreshMembershipScreen, 15000);
      studyCleanup = () => clearInterval(timer);
    }, { once: true });
    checkout.focus();
  }, "无法打开收银台，请重试"), "primary");
  const actions = studyActions(control);
  actions.classList.add("checkout-actions");
  main.append(card, actions);
}

window.refreshMembershipScreen = () => {
  if (!account) return;
  if (screen === "checkout" && ios) {
    main.append(studyNote("iOS 暂未开放应用内订阅。"));
    return;
  }
  if (screen === "checkout") {
    const view = epoch;
    void studyJson(membershipPath, "GET").then((data) => {
      if (epoch === view && data.plan === "pro") backFromStudy();
    }).catch(() => {});
  } else if (["me", "membership", "credits"].includes(screen)) reloadStudy();
};

function renderCredits() {
  if (!account) return main.append(studySignIn());
  const { filter = "all", page = 1 } = studyRouteData || {};
  const params = new URLSearchParams({ page, pageSize: "20" });
  if (filter !== "all") params.set("transactionType", filter);
  studyLoad(Promise.all([studyJson(membershipPath, "GET", undefined, studyRequest.signal),
    studyJson("/api/user/credits?" + params, "GET", undefined, studyRequest.signal)]), ([data, ledger]) => {
    const balance = node("div", null, "study-balance");
    balance.append(node("p", "可用积分"), node("strong", localeNumber(data.credits.balance)),
      node("p", visibleLabel("每月赠送 {0} · {1} 重置", localeNumber(data.credits.allowance), studyDate(data.credits.resetsAt, {
        month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
      }))));
    if (data.credits.topupBalance > 0) {
      balance.append(node("p", visibleLabel("含加油包积分 {0}", localeNumber(data.credits.topupBalance)), "study-footnote"));
    }
    const scenes = {
      membership_month: "月度赠送",
      trial: "7 天试用赠送",
      credit_topup: "积分加油包",
      voice: "AI 语音聊天",
      voice_standard: "标准 AI 语音",
      voice_live: "Live 语音纠错",
      analysis: "语句分析",
      podcast: "个性化播客",
      pdf: "字幕 PDF",
      subtitle: "AI 字幕翻译",
    };
    const change = (nextFilter, nextPage) => reloadStudy({ filter: nextFilter, page: nextPage });
    main.append(balance, studyHeading("积分明细"), studySegments([["all", "全部"], ["grant", "获得"], ["consume", "消耗"]], filter, (key) => change(key, 1)),
      studyCard(...(ledger.items.length ? ledger.items.map((entry) => studyRow(scenes[entry.transactionScene] || entry.description || "积分", null, {
        detail: studyDate(entry.createdAt, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        value: node("strong", (entry.credits > 0 ? "+" : "−") + Math.abs(entry.credits)),
      })) : [studyInset(studyNote("暂无积分明细。"))])));
    if (page > 1 || page * 20 < ledger.total) main.append(studyPager(page, page * 20 < ledger.total, (next) => change(filter, next)));
  }, reloadStudy);
}

const ticketLabels = { open: "待回复", replied: "已回复", closed: "已关闭" };

function renderTickets() {
  if (!account) return main.append(studySignIn());
  const page = studyRouteData?.page || 1;
  main.append(studyActions(studyAction("创建工单", () => openStudy("compose"), "primary")));
  studyLoad(studyJson("/api/tickets?page=" + page + "&pageSize=20", "GET", undefined, studyRequest.signal), ({ items, total }) => {
    main.append(studyCard(...(items.length ? items.map((item) => studyRow(item.title, () => openStudy("ticket", { id: item.id }),
      { glyph: "ticket", value: ticketLabels[item.status], rawLabel: true })) : [studyInset(studyNote("还没有工单。"))])));
    if (page > 1 || page * 20 < total) main.append(studyPager(page, page * 20 < total, (next) => reloadStudy({ page: next })));
  }, reloadStudy);
}

function renderTicketForm() {
  if (!account) return main.append(studySignIn());
  const form = node("form", null, "study-inset");
  const title = node("input");
  title.required = true;
  title.maxLength = 200;
  const content = node("textarea");
  content.required = true;
  content.maxLength = 5000;
  const submit = studyAction("提交工单", () => {}, "primary");
  submit.type = "submit";
  form.append(studyField("标题", title), studyField("问题描述", content), submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!title.value.trim() || !content.value.trim()) return toast("请填写标题和问题描述");
    void studySubmit(submit, () => studyJson("/api/tickets", "POST", { title: title.value.trim(), content: content.value.trim() }), (ticket) =>
      navigate("ticket", { keepHistory: true, data: { id: ticket.id } }), "提交工单失败，请重试");
  });
  main.append(studyCard(form));
}

function renderTicket() {
  if (!account) return main.append(studySignIn());
  studyLoad(studyJson("/api/tickets/" + encodeURIComponent(studyRouteData.id), "GET", undefined, studyRequest.signal), ({ ticket, messages }) => {
    main.append(contentNode("h3", ticket.title, "study-section-title"), ...messages.map((message) =>
      studyCard(studyInset(studyHeading(message.role === "admin" ? "Tubitle 支持" : "我的留言"), contentNode("p", message.content, "study-footnote")))));
  }, reloadStudy);
}

function renderAbout() {
  const version = node("span", "—");
  main.append(studyCard(studyInset(node("h3", "Tubitle"), studyNote("用 YouTube 学英语")),
    studyRow(ios ? "iOS 版本" : "安卓版本", null, { value: version })));
  void json("capabilities", { signal: studyRequest.signal }).then((data) => {
    version.textContent = data.version || "—";
  }).catch(() => {});
}

function studyPager(page, hasNext, change) {
  const controls = node("div", null, "study-pager");
  const previous = studyAction("上一页", () => change(page - 1));
  const next = studyAction("下一页", () => change(page + 1));
  previous.disabled = page === 1;
  next.disabled = !hasNext;
  controls.append(previous, node("span", String(page)), next);
  return controls;
}

function reloadStudy(data = studyRouteData) {
  navigate(screen, { data, keepHistory: true, scroll: main.scrollTop });
}

function selectStudyOption(title, groups, current, change) {
  const body = openSheet(title, "study-select");
  body.classList.add("study-content");
  for (const [group, options] of groups) {
    if (group) body.append(studyHeading(group));
    for (const [value, label, detail] of options) {
      const control = studyRow(label, () => {
        closeSheet();
        change(value);
      }, { detail, value: current === value ? icon("check") : null });
      control.setAttribute("aria-pressed", String(value === current));
      control.disabled = Boolean(detail);
      body.append(control);
    }
  }
}

function changeStudyPreference(key, value) {
  const previous = preferences[key];
  preferences[key] = value;
  if (!write("preferences", preferences)) {
    preferences[key] = previous;
    return;
  }
  if (key === "uiLanguage") setAndroidLanguage(value);
  reloadStudy();
}

function renderAccountSettings() {
  const config = TubitlePanel.androidLanguages;
  const languages = TubitlePanel.androidStudyLanguages(preferences.uiLanguage);
  const language = (label, key, choices) => studyRow(label, () =>
    selectStudyOption(label, [["", choices]], preferences[key], (value) => changeStudyPreference(key, value)), {
    value: choices.find(([value]) => value === preferences[key])?.[1] || "",
  });
  const proficiencyChoices = typeof PROFICIENCY_CHOICES !== "undefined"
    ? PROFICIENCY_CHOICES
    : [
        ["A", "初级（A 档 · A1–A2）"],
        ["B", "中级（B 档 · B1–B2）"],
        ["C", "高级（C 档 · C1–C2）"],
      ];
  const currentProficiency = typeof normalizeProficiency === "function"
    ? normalizeProficiency(preferences.proficiencyLevel)
    : (preferences.proficiencyLevel === "A" || preferences.proficiencyLevel === "C" ? preferences.proficiencyLevel : "B");
  const proficiencyShort = { A: "初级 (A1–A2)", B: "中级 (B1–B2)", C: "高级 (C1–C2)" };
  const offline = node("span", "…");
  main.append(studyHeading("语言设置"), studyCard(
    language("界面语言", "uiLanguage", config.ui),
    language("学习语言", "source", languages),
    language("目标语言（母语）", "target", languages),
    studyRow("学习语言水平", () =>
      selectStudyOption("学习语言水平", [["", proficiencyChoices]], currentProficiency, (value) => changeStudyPreference("proficiencyLevel", value)), {
      value: proficiencyShort[currentProficiency] || "中级 (B1–B2)",
    }),
  ), studyHeading("AI 语音聊天"), studyCard(
    studyRow("AI 语音聊天设置", () => {
      if (typeof openVoiceSettingsSheet === "function") openVoiceSettingsSheet(() => reloadStudy());
    }, {
      glyph: "mic",
      detail: "模式、音色、语气风格、回复语言、保存记录",
      value: preferences.voiceMode === "live" ? "Live 畅聊" : "标准模式",
    })
  ), studyHeading("翻译引擎"), studyCard(studyRow("字幕翻译 API", () => openStudy("engines"), {
    glyph: "translate", value: engineLabel(),
  })), studyHeading("词典"), studyCard(
    studyRow("在线词典", () => openStudy("dictionaries", { anchor: "online" }), { glyph: "globe", value: preferences.providers.length ? visibleLabel("已启用 {0} 项", localeNumber(preferences.providers.length)) : "未启用" }),
    studyRow("离线词典", () => openStudy("dictionaries", { anchor: "offline" }), { glyph: "book", value: offline }),
    studyRow("用户自定义词典", () => openStudy("dictionaries", { anchor: "custom" }), { glyph: "settings", value: preferences.custom.length ? visibleLabel("{0} 项", localeNumber(preferences.custom.length)) : "未添加" }),
  ));
  void TubitlePanel.getOfflineDictionaryFile().then((file) => {
    offline.textContent = visibleLabel(file ? "已导入" : "未导入");
  }).catch(() => { offline.textContent = visibleLabel("暂不可用"); });
}

function engineLabel() {
  return engines.find(([id]) => id === preferences.engine)?.[1] ||
    ({ local: "自动（端侧优先）", keyless: "Google / 微软在线翻译", platform: "Tubitle 在线翻译" })[preferences.engine] || "Microsoft Edge";
}

function renderEngineSettings() {
  const retained = !engines.some(([id]) => id === preferences.engine) ? [[preferences.engine, engineLabel()]] : [];
  const chooser = studyRow("翻译服务商", () => selectStudyOption("翻译服务商", [
    ...(ios ? [["Tubitle", [["platform", "Tubitle 在线翻译"]]]] : retained.length ? [["当前服务", retained]] : []),
    ["免 Key 翻译", engines.slice(0, 5)], ["自备 API Key", engines.slice(5)],
  ], preferences.engine, (key) => changeStudyPreference("engine", key)), { value: engineLabel() });
  const body = studyInset();
  const custom = ["microsoft", "google"].includes(preferences.engine);
  body.append(studyNote(custom ? "填写所选服务商的 API 配置。" : "免 API Key。字幕通过所选服务翻译。"));
  const settings = [];
  function input(label, key, type, defaultValue = "") {
    const field = node("input");
    field.type = type;
    field.autocomplete = "off";
    field.value = preferences[key] ?? defaultValue;
    settings.push([key, field]);
    body.append(studyField(label, field));
  }
  if (preferences.engine === "microsoft") {
    input("Subscription Key", "msKey", "password");
    input("Region", "msRegion", "text");
    input("Endpoint", "msEndpoint", "url", initialMicrosoftEndpoint);
  } else if (preferences.engine === "google") input("API Key", "googleKey", "password");
  const save = () => {
    const updated = Object.fromEntries(settings.map(([key, field]) => [key, field.value.trim()]));
    if (updated.msEndpoint && !validMsEndpoint(updated.msEndpoint)) return toast("请输入有效的 HTTPS 翻译地址");
    const next = { ...preferences, ...updated };
    if (!write("preferences", next)) return;
    Object.assign(preferences, updated);
    translations.clear();
    toast("更改已保存");
  };
  const tx = studyAction("测试翻译引擎", () => studySubmit(tx, async () => {
    const fields = { ...preferences, ...Object.fromEntries(settings.map(([key, field]) => [key, field.value.trim()])) };
    const from = preferences.source;
    const to = preferences.target === from ? (from === "en" ? "zh" : "en") : preferences.target;
    return translateText(from === "zh" ? "你好" : "Hello", from, to, undefined, fields);
  }, (text) => toast(visibleLabel("翻译成功 · {0}", text)), null));
  body.append(studyActions(tx, ...(custom ? [studyAction("保存", save, "primary")] : [])));
  main.append(studyCard(chooser), studyCard(body));
}

function validMsEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

function renderDictionarySettings() {
  const sections = Object.fromEntries(["online", "offline", "custom"].map((id) => [id, node("section")]));
  const online = onlineDictionaries.map(([id, label, detail]) => studyToggle(label, detail, preferences.providers.includes(id), (checked, toggle) => {
    const previous = preferences.providers;
    const next = checked ? [...previous, id] : previous.filter((value) => value !== id);
    if (write("preferences", { ...preferences, providers: next })) preferences.providers = next;
    else toggle.checked = !checked;
  }));
  sections.online.append(studyHeading("在线词典（可多选）"), studyCard(...online));
  sections.offline.append(studyHeading("离线词典"));
  const target = studyInset();
  sections.offline.append(studyCard(target));
  const files = node("input");
  files.type = "file";
  files.multiple = true;
  files.accept = ios ? ".mdx,.mdd,.css" : "application/x-tubitle-dictionary-directory";
  files.hidden = true;
  const importDirectory = studyAction(ios ? "选择词典文件" : "选择词典目录", () => files.click());
  files.addEventListener("change", async () => {
    const selected = Array.from(files.files);
    if (!selected.length) return;
    importDirectory.disabled = true;
    try {
      await TubitlePanel.replaceDictionaryBundle(selected);
      if (target.isConnected) { await showOffline(); toast("词典已导入"); }
    } catch (error) {
      if (target.isConnected) toast(error.message || "导入失败");
    } finally {
      files.value = "";
      importDirectory.disabled = false;
    }
  });
  async function showOffline() {
    try {
      const { mdx, css, resources } = await TubitlePanel.androidDictionaryFiles();
      if (!target.isConnected) return;
      importDirectory.textContent = visibleLabel(ios ? "选择词典文件" : mdx ? "重新选择词典目录" : "选择词典目录");
      const size = (file) => file ? visibleLabel("{0}（{1}）", file.name, localeNumber(file.size / (file.size > 1048576 ? 1048576 : 1024), {
        style: "unit", unit: file.size > 1048576 ? "megabyte" : "kilobyte", maximumFractionDigits: 1,
      })) : "未找到";
      const notes = mdx ? [studyNote("MDX · " + size(mdx)), studyNote("CSS · " + size(css)),
        studyNote("MDD · " + (resources.length ? new Intl.ListFormat(preferences.uiLanguage, { type: "unit" }).format(resources.map(size)) : "未找到"))]
        : [studyNote("选择词典目录，自动识别 MDX、CSS 和 MDD 文件。")];
      const remove = studyAction("移除离线词典", () => studyConfirm("移除离线词典", "", "移除", (confirm) =>
        studySubmit(confirm, () => TubitlePanel.replaceDictionaryBundle(null), () => { closeSheet(); void showOffline(); })));
      target.replaceChildren(...notes, studyActions(importDirectory, ...(mdx ? [remove] : [])), files);
    } catch { target.replaceChildren(studyNote("无法读取离线词典"), studyAction("重试", showOffline)); }
  }
  sections.custom.append(studyHeading("用户自定义词典"), studyCard(
    ...preferences.custom.map((item, index) => studyRow(item.name, () => editCustomDictionary(index), { detail: item.url, rawLabel: true, rawDetail: true })),
    studyInset(studyNote("查词时会用当前词替换网址中的大写 WORD。"), studyActions(studyAction("添加自定义词典", () => editCustomDictionary()))),
  ));
  main.append(...Object.values(sections));
  void showOffline().then(() => {
    if (sections[studyRouteData?.anchor]?.isConnected) sections[studyRouteData.anchor].scrollIntoView({ block: "start" });
  });
}

function editCustomDictionary(index) {
  const entry = preferences.custom[index];
  const area = openSheet(entry ? "编辑自定义词典" : "添加自定义词典", "study-dictionary");
  const name = node("input");
  name.value = entry?.name || "";
  name.maxLength = 100;
  const url = node("input");
  url.type = "url";
  url.value = entry?.url.replaceAll("{word}", "WORD") || "";
  url.placeholder = "https://example.com/?q=WORD";
  function update(next) {
    if (!write("preferences", { ...preferences, custom: next })) return;
    preferences.custom = next;
    closeSheet();
    reloadStudy();
  }
  area.append(studyField("词典名称", name), studyField("词典网址", url), studyActions(studyAction("保存", () => {
    if (!name.value.trim() || !TubitlePanel.parseCustomDictionaryUrl(url.value.trim()))
      return toast("请输入词典名称和包含大写 WORD 的 HTTP 或 HTTPS 网址。");
    const next = [...preferences.custom];
    const item = { name: name.value.trim(), url: url.value.trim() };
    if (entry) next[index] = item;
    else next.push(item);
    update(next);
  }, "primary"), ...(entry ? [studyAction("移除", () => update(preferences.custom.filter((_, item) => item !== index)))] : [])));
}
