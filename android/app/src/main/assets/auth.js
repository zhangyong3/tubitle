"use strict";

const authView = document.getElementById("auth");
const authMessages = {
  INVALID_EMAIL: "请输入有效的邮箱地址",
  INVALID_EMAIL_OR_PASSWORD: "邮箱或密码不正确",
  USER_ALREADY_EXISTS: "这个邮箱已注册，请登录",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "这个邮箱已注册，请登录",
  PASSWORD_TOO_SHORT: "密码至少需要 8 个字符",
  EMAIL_PASSWORD_DISABLED: "邮箱登录暂不可用",
};

let authFlow;
let authConfig;
let pendingSharedVideo;

async function authRequest(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    return await json(path, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function authPost(path, body) {
  return authRequest(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    body: JSON.stringify(body),
  });
}

function loadAuthConfig() {
  authConfig ??= authRequest("/api/config/public").catch((error) => {
    authConfig = undefined;
    throw error;
  });
  return authConfig;
}

function showAuth({ fromApp = false, message = "" } = {}) {
  closeSheet({ restoreComments: false });
  window.pauseVideo?.();
  authFlow = { fromApp, message, step: "email", email: "", busy: false };
  document.body.classList.add("auth-active");
  renderAuth();
}

function leaveAuth() {
  const focusMain = authFlow?.fromApp;
  authFlow = undefined;
  document.body.classList.remove("auth-active");
  authView.replaceChildren();
  if (pendingSharedVideo) {
    const text = pendingSharedVideo;
    pendingSharedVideo = undefined;
    window.receiveSharedVideo(text);
  } else if (focusMain) {
    main.focus();
  }
}

function authBack() {
  if (!authFlow || authFlow.busy) return;
  if (authFlow.step === "signup" || authFlow.step === "verify") setAuthStep("signin");
  else if (authFlow.step === "signin") setAuthStep("email");
  else if (authFlow.fromApp) leaveAuth();
}

function setAuthStep(step) {
  authFlow.step = step;
  renderAuth(true);
}

function authInput(label, name, type, autocomplete, value = "") {
  const field = node("label", label, "auth-field");
  const input = node("input");
  Object.assign(input, { name, type, autocomplete, value, required: true });
  input.maxLength = name === "email" ? 254 : 128;
  if (name === "email") {
    input.inputMode = "email";
    input.autocapitalize = "none";
    input.spellcheck = false;
  }
  field.append(input);
  return field;
}

function renderAuth(focus = false) {
  const flow = authFlow;
  const step = flow.step;
  const page = node("div", null, "auth-page");
  const top = node("div", null, "auth-top");
  const brand = node("div", null, "auth-brand");
  const mark = node("img", null, "auth-mark");
  Object.assign(mark, { src: ios?.logo ?? "tubitle-logo.svg", alt: "", width: 36, height: 36 });
  brand.append(mark, node("span", "Tubitle"));
  top.append(brand);
  if (flow.fromApp || step !== "email")
    top.append(iconButton("back", "返回", authBack));

  const heading = node("h1", {
    email: "登录或注册",
    signin: "邮箱登录",
    signup: "创建账号",
    verify: "验证邮箱",
  }[step]);
  heading.tabIndex = -1;
  heading.id = "auth-title";
  const content = node("div", null, "auth-content");
  content.append(heading, node("p", {
    email: flow.message || "在不同设备上同步词句和学习记录。",
    signin: flow.email,
    signup: flow.email,
    verify: visibleLabel("请打开寄往 {0} 的邮件，验证后返回 App 登录。", flow.email),
  }[step], "auth-description"));

  const status = node("p", "", "auth-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  const form = node("form", null, "auth-form");
  const submit = node("button", {
    email: "使用邮箱继续",
    signin: "登录",
    signup: "注册",
    verify: "我已验证，去登录",
  }[step], "primary");
  submit.type = "submit";

  if (step === "email") form.append(authInput("邮箱地址", "email", "email", "email", flow.email));
  if (step === "signup") form.append(authInput("昵称", "name", "text", "nickname"));
  if (step === "signin" || step === "signup") {
    const password = authInput("密码", "password", "password", step === "signup" ? "new-password" : "current-password");
    if (step === "signup") password.lastChild.minLength = 8;
    form.append(password);
  }
  if (step === "signup") {
    const confirmation = authInput("确认密码", "confirmation", "password", "new-password");
    confirmation.lastChild.minLength = 8;
    form.append(confirmation);
    if (flow.inviteRequired) form.append(authInput("邀请码", "invite", "text", "off"));
  }
  form.append(submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (flow.busy) return;
    const fields = new FormData(form);
    if (step === "email") {
      flow.email = fields.get("email").trim();
      setAuthStep("signin");
    } else if (step === "verify") {
      setAuthStep("signin");
    } else {
      void submitEmailAuth(fields);
    }
  });
  content.append(form);
  if (step === "email") {
    const divider = node("div", "或", "auth-divider");
    const google = ios ? button("使用 Google 登录", signInWithGoogleOnIOS, "button auth-google")
      : link("使用 Google 登录", "com.tubitle.android://action/signin", "button auth-google");
    const googleMark = node("img");
    Object.assign(googleMark, { src: ios?.googleMark || "google.svg", alt: "", width: 18, height: 18 });
    google.prepend(googleMark);
    if (!ios) google.addEventListener("click", (event) => {
      if (flow.busy) event.preventDefault();
      else setAuthBusy(true, "正在打开 Google 登录…");
    });
    content.append(divider, google);
  } else if (step === "signin") {
    content.append(button("创建账号", async () => {
      setAuthBusy(true, "正在加载…");
      try {
        const config = await loadAuthConfig();
        if (config.email_auth_enabled === "false") {
          setAuthBusy(false, "邮箱注册暂不可用");
          return;
        }
        flow.inviteRequired = config.invite_code_required === "true";
        setAuthStep("signup");
      } catch {
        setAuthBusy(false, "无法加载注册设置，请检查网络后重试");
      }
    }, "quiet auth-switch"));
  } else if (step === "signup") {
    content.append(button("已有账号，去登录", () => setAuthStep("signin"), "quiet auth-switch"));
  } else {
    content.append(button("重新发送验证邮件", () => void sendAuthVerification(), "quiet auth-switch"));
  }
  content.append(status);

  page.append(top, content);
  if (step === "email") {
    const footer = node("div", null, "auth-footer");
    footer.append(button(flow.fromApp ? "暂不登录" : "以游客身份继续", leaveAuth, "quiet"));
    const legal = node("p");
    const legalLabel = visibleLabel("继续即表示你同意 {0} 和 {1}。");
    const terms = link("服务条款", androidWebPath("terms-of-service"), "auth-legal");
    const privacy = link("隐私政策", androidWebPath("privacy-policy"), "auth-legal");
    for (const part of legalLabel.split(/(\{[01]\})/u))
      legal.append(part === "{0}" ? terms : part === "{1}" ? privacy : part);
    footer.append(legal);
    page.append(footer);
  }
  authView.replaceChildren(page);
  authView.scrollTop = 0;
  flow.busy = false;
  if (focus || flow.fromApp) heading.focus({ preventScroll: true });
}

async function signInWithGoogleOnIOS() {
  if (authFlow.busy) return;
  setAuthBusy(true, "正在打开 Google 登录…");
  try {
    const config = await loadAuthConfig();
    if (config.google_auth_enabled !== "true" || !config.google_client_id) {
      setAuthBusy(false, "Google 登录暂不可用，请使用邮箱继续");
      return;
    }
    const result = await json("google-sign-in");
    if (result.cancelled) {
      setAuthBusy(false);
      return;
    }
    if (!result.success) throw new Error();
    const response = await fetch("/api/auth/get-session?disableCookieCache=true", {
      cache: "no-store", signal: AbortSignal.timeout(12000),
    });
    const session = response.ok ? await response.json() : null;
    if (!session?.user?.id) {
      setAuthBusy(false, "Google 已授权，但 App 读取登录会话失败。请重试。");
      return;
    }
    completeAuth(session.user);
  } catch (error) {
    setAuthBusy(false, error.status === 404 || error.status === 503
      ? "Google 登录暂不可用，请使用邮箱继续"
      : error.status ? error.message : "Google 登录未完成，请重试或使用邮箱");
  }
}

function setAuthBusy(busy, message = "") {
  authFlow.busy = busy;
  for (const control of authView.querySelectorAll("button, input")) control.disabled = busy;
  const google = authView.querySelector(".auth-google");
  if (google) google.setAttribute("aria-disabled", String(busy));
  authView.querySelector(".auth-status").textContent = visibleLabel(message);
}

function authError(error, message) {
  if (error.status === 429) return "操作过于频繁，请稍等后重试";
  return authMessages[error.authCode] || message;
}

async function sendAuthVerification() {
  setAuthBusy(true, "正在发送验证邮件…");
  try {
    await authPost("/api/auth/send-verification-email", { email: authFlow.email, callbackURL: androidWebPath() });
    setAuthBusy(false, "验证邮件已发送，请检查收件箱及垃圾邮件。");
  } catch (error) {
    setAuthBusy(false, authError(error, "发送失败，请检查网络后重试"));
  }
}

async function submitEmailAuth(fields) {
  const { step, email } = authFlow;
  const password = fields.get("password");
  const signup = step === "signup";
  const name = fields.get("name")?.trim();
  const invite = fields.get("invite")?.trim();
  if (signup && (!name || (authFlow.inviteRequired && !invite))) {
    setAuthBusy(false, !name ? "请输入昵称" : "请输入邀请码");
    return;
  }
  if (signup && password !== fields.get("confirmation")) {
    setAuthBusy(false, "两次输入的密码不一致");
    return;
  }

  setAuthBusy(true, signup ? "正在注册…" : "正在登录…");
  try {
    if (invite) {
      try {
        await authPost("/api/invite-codes/validate", { code: invite });
      } catch (error) {
        setAuthBusy(false, authError(error, error.status === 200 ? "邀请码无效或已失效" : "无法验证邀请码，请重试"));
        return;
      }
    }
    const result = await authPost(signup ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email",
      { email, password, ...(signup ? { name } : {}) });
    if (invite) write("pendingAuthInvite", { email, code: invite });
    if (signup && !result.token) {
      setAuthStep("verify");
      await sendAuthVerification();
      return;
    }
    completeAuth(result.user);
    const pending = read("pendingAuthInvite", null);
    if (pending && pending.email.toLowerCase() === result.user?.email?.toLowerCase()) {
      try {
        await authPost("/api/invite-codes/redeem", { code: pending.code });
        write("pendingAuthInvite", null);
      } catch {
        toast("邀请码未兑换，请在网站登录后检查");
      }
    }
  } catch (error) {
    if (!signup && error.authCode === "EMAIL_NOT_VERIFIED") {
      setAuthStep("verify");
      await sendAuthVerification();
      return;
    }
    setAuthBusy(false, authError(error, signup ? "注册失败，请稍后重试" : "登录失败，请稍后重试"));
  }
}

function completeAuth(user) {
  if (!user?.id) {
    setAuthBusy(false, "暂时无法载入账号，请检查网络后重试");
    return;
  }
  applyAccount(user);
  leaveAuth();
}

async function checkAuthAccount(timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    await refreshAccount({ signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

window.onGoogleSignIn = (result, user) => {
  if (!authFlow) return;
  if (result === "success") {
    completeAuth(user);
    return;
  }
  setAuthBusy(false, {
    cancelled: "",
    unavailable: "Google 登录暂不可用，请使用邮箱继续",
    network: "无法连接登录服务，请检查网络后重试",
    device: "无法打开 Google 账号选择器，请检查 Google Play 服务后重试",
    rejected: "Google 登录未完成，请重试或使用邮箱",
  }[result] ?? "Google 登录未完成，请重试");
};
