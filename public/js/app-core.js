/* =====================================================================
   Masterpiece front-end — core
   State lives on the SERVER (MongoDB). The browser only keeps what it needs to draw the screen.
   ===================================================================== */
const state = {
  user: null,
  wallet: { balance: 0, transactions: [] },
  exchanges: [],
  assess: { best: {}, history: [], cooldowns: {}, active: null, fetchedAt: 0 },
  panel: "overview",
};
let quizState = null; // used by quiz-guard.js and app-assess.js

/* ---------------- API client ---------------- */
async function api(path, { method = "GET", body } = {}) {
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* empty body */ }
    const isAuthCall = /^\/api\/(login|register|me|logout|verify-email|resend-verification)/.test(path);
    if (res.status === 401 && state.user && !isAuthCall) sessionExpired();
    return { ok: res.ok, status: res.status, data };
  } catch (_) {
    return { ok: false, status: 0, data: { error: "Cannot reach the server. Check your connection and that the backend is running." } };
  }
}
function sessionExpired() {
  state.user = null;
  showPublicLayout();
  updateNav();
  toast("Your session expired. Please log in again.");
  openAuth("login");
}

/* ---------------- Small helpers ---------------- */
const LEVEL_ORDER = ["Beginner", "Intermediate", "Advanced", "Expert"];
function levelBadge(level, extra = "") {
  if (!level) return "";
  return `<span class="level-badge level-${escapeHTML(level.toLowerCase())}">${escapeHTML(level)}${extra}</span>`;
}
// Which assessments can verify a profile skill (mirrors the server rule).
function assessmentsForSkill(name) {
  const n = String(name || "").trim().toLowerCase();
  const direct = LANGUAGES.filter((l) => l.toLowerCase() === n);
  if (direct.length) return direct;
  if (n === "html/css" || n === "html & css" || n === "html and css") return ["HTML", "CSS"];
  return [];
}
function myLevelForSkill(name) {
  let best = null;
  for (const l of assessmentsForSkill(name)) {
    const r = state.assess.best[l];
    if (r && (!best || LEVEL_ORDER.indexOf(r.level) > LEVEL_ORDER.indexOf(best))) best = r.level;
  }
  return best;
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}
function fmtMinutes(seconds) {
  const m = Math.ceil(seconds / 60);
  return m <= 1 ? "1 minute" : `${m} minutes`;
}
function setPanelHTML(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function loadingHTML(label = "Loading…") {
  return `<div class="empty"><span class="spinner" aria-hidden="true"></span> ${escapeHTML(label)}</div>`;
}
function errorHTML(message, retryFn) {
  return `<div class="empty"><h3>Something went wrong</h3><p>${escapeHTML(message)}</p><br><button class="primary-btn" onclick="${retryFn}">Try again</button></div>`;
}

/* ---------------- Auth modal ---------------- */
function openAuth(mode) {
  document.getElementById("authModal").classList.remove("hidden");
  switchAuth(mode);
}
function closeAuth() {
  document.getElementById("authModal").classList.add("hidden");
}
function switchAuth(mode) {
  document.getElementById("loginForm").classList.toggle("hidden", mode !== "login");
  document.getElementById("registerForm").classList.toggle("hidden", mode !== "register");
  document.getElementById("loginTab").classList.toggle("active", mode === "login");
  document.getElementById("registerTab").classList.toggle("active", mode === "register");
  document.getElementById("verifyForm").classList.add("hidden");
  document.getElementById("forgotForm").classList.add("hidden");
  document.getElementById("resetForm").classList.add("hidden");
  document.getElementById("loginInfo").textContent = "";
  document.getElementById("loginError").textContent = "";
  document.getElementById("registerError").textContent = "";
  clearRegisterFieldErrors();
}

/* Email verification */
function showVerifyForm(email, emailSent) {
  document.getElementById("authModal").classList.remove("hidden");
  document.getElementById("loginForm").classList.add("hidden");
  document.getElementById("registerForm").classList.add("hidden");
  document.getElementById("verifyForm").classList.remove("hidden");
  document.getElementById("verifyCode").value = "";
  document.getElementById("verifyError").textContent = "";
  document.getElementById("verifyInfo").textContent = emailSent === false
    ? "We could not send the email right now. Press 'Resend code' to try again."
    : "We're sending a 6-digit code to " + email + ". It usually arrives within a minute - check your Spam/Promotions folder too. It expires in 10 minutes.";
  startResendCooldown(emailSent === false ? 0 : 45);
}
let resendTimer = null;
function startResendCooldown(seconds) {
  const btn = document.getElementById("resendCodeBtn");
  clearInterval(resendTimer);
  let left = seconds;
  const paint = () => {
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? "Resend code in " + left + "s" : "Resend code";
  };
  paint();
  if (left <= 0) return;
  resendTimer = setInterval(() => { left--; paint(); if (left <= 0) clearInterval(resendTimer); }, 1000);
}
document.getElementById("verifyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("verifyCode").value.trim();
  const err = document.getElementById("verifyError");
  if (!/^\d{6}$/.test(code)) { err.textContent = "Enter the 6-digit code."; return; }
  err.textContent = "Verifying...";
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { ok, data } = await api("/api/verify-email", { method: "POST", body: { code } });
  btn.disabled = false;
  if (!ok) { err.textContent = data.error || "Verification failed."; return; }
  state.user = data.user;
  closeAuth();
  enterApp();
  toast("Email verified. Welcome!");
});
document.getElementById("resendCodeBtn").addEventListener("click", async () => {
  const err = document.getElementById("verifyError");
  err.textContent = "Sending...";
  const { ok, data } = await api("/api/resend-verification", { method: "POST" });
  err.textContent = ok ? (data.message || "A new code has been sent.") : (data.error || "Could not send code.");
  if (ok) startResendCooldown(data.cooldown || 45);
  else if (data.retryAfter) startResendCooldown(data.retryAfter);
});

/* ---------------- Forgot / reset password ---------------- */
let resetEmail = "";
function showAuthForm(id) {
  ["loginForm", "registerForm", "verifyForm", "forgotForm", "resetForm"].forEach((f) => document.getElementById(f).classList.toggle("hidden", f !== id));
}
function startButtonCooldown(btn, seconds, readyText) {
  clearInterval(btn._timer);
  let left = seconds;
  const paint = () => { btn.disabled = left > 0; btn.textContent = left > 0 ? `${readyText} in ${left}s` : readyText; };
  paint();
  if (left <= 0) return;
  btn._timer = setInterval(() => { left--; paint(); if (left <= 0) clearInterval(btn._timer); }, 1000);
}
document.getElementById("forgotLink").addEventListener("click", () => {
  showAuthForm("forgotForm");
  document.getElementById("forgotError").textContent = "";
  document.getElementById("forgotEmail").value = document.getElementById("loginEmail").value.trim();
  document.getElementById("forgotEmail").focus();
});
document.querySelectorAll("[data-back-login]").forEach((b) => b.addEventListener("click", () => switchAuth("login")));
function openResetStep(email, cooldown) {
  resetEmail = email;
  showAuthForm("resetForm");
  document.getElementById("resetInfo").textContent = `If an account exists for ${email}, we sent it a 6-digit code. It expires in 10 minutes - check your Spam folder too.`;
  document.getElementById("resetError").textContent = "";
  ["resetCode", "resetPassword", "resetPassword2"].forEach((id) => (document.getElementById(id).value = ""));
  startButtonCooldown(document.getElementById("resetResendBtn"), cooldown, "Resend code");
}
document.getElementById("forgotForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("forgotEmail").value.trim().toLowerCase();
  const err = document.getElementById("forgotError");
  if (!EMAIL_RE.test(email)) { err.textContent = "Enter a valid email address."; return; }
  err.textContent = "Sending...";
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { ok, data } = await api("/api/forgot-password", { method: "POST", body: { email } });
  btn.disabled = false;
  if (!ok) { err.textContent = data.error || "Could not send the code. Please try again."; return; }
  err.textContent = "";
  openResetStep(email, data.cooldown || 45);
});
document.getElementById("resetResendBtn").addEventListener("click", async () => {
  const err = document.getElementById("resetError");
  err.textContent = "Sending...";
  const { ok, data } = await api("/api/forgot-password", { method: "POST", body: { email: resetEmail } });
  err.textContent = ok ? "A new code is on its way." : data.error || "Could not send the code.";
  startButtonCooldown(document.getElementById("resetResendBtn"), ok ? data.cooldown || 45 : 10, "Resend code");
});
document.getElementById("resetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("resetCode").value.trim();
  const pw = document.getElementById("resetPassword").value, pw2 = document.getElementById("resetPassword2").value;
  const err = document.getElementById("resetError");
  if (!/^\d{6}$/.test(code)) { err.textContent = "Enter the 6-digit code from the email."; return; }
  if (pw.length < 8) { err.textContent = "Password must be at least 8 characters."; return; }
  if (!/[A-Z]/.test(pw)) { err.textContent = "Password must include at least one capital letter (A-Z)."; return; }
  if (!/[0-9]/.test(pw)) { err.textContent = "Password must include at least one number (0-9)."; return; }
  if (pw !== pw2) { err.textContent = "The two passwords do not match."; return; }
  err.textContent = "Saving...";
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { ok, data } = await api("/api/reset-password", { method: "POST", body: { email: resetEmail, code, password: pw } });
  btn.disabled = false;
  if (!ok) { err.textContent = data.error || "Could not reset the password."; return; }
  switchAuth("login");
  document.getElementById("loginEmail").value = resetEmail;
  document.getElementById("loginPassword").value = "";
  document.getElementById("loginInfo").textContent = "Password changed. Log in with your new password.";
  document.getElementById("loginPassword").focus();
});

/* Sign-up validation (mirrors the server rules so people get instant, field-level feedback) */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_FIELDS = {
  name: ["regName", "regNameError"], email: ["regEmail", "regEmailError"], password: ["regPassword", "regPasswordError"],
  location: ["regLocation", "regLocationError"], bio: ["regBio", "regBioError"],
};
function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId), error = document.getElementById(errorId);
  if (input) input.classList.toggle("invalid", Boolean(message));
  if (error) error.textContent = message || "";
}
function clearRegisterFieldErrors() {
  Object.values(REG_FIELDS).forEach(([i, e]) => setFieldError(i, e, ""));
}
function validateRegisterForm() {
  const v = {
    name: document.getElementById("regName").value.trim(),
    email: document.getElementById("regEmail").value.trim().toLowerCase(),
    password: document.getElementById("regPassword").value,
    location: document.getElementById("regLocation").value.trim(),
    bio: document.getElementById("regBio").value.trim(),
  };
  const errors = {};
  if (!v.name) errors.name = "Full name is required."; else if (v.name.length < 2) errors.name = "Name must be at least 2 characters.";
  if (!v.email) errors.email = "Email is required."; else if (!EMAIL_RE.test(v.email)) errors.email = "Enter a valid email address.";
  if (!v.password) errors.password = "Password is required.";
  else if (v.password.length < 8) errors.password = "Password must be at least 8 characters.";
  else if (!/[A-Z]/.test(v.password)) errors.password = "Password must include at least one capital letter (A-Z).";
  else if (!/[0-9]/.test(v.password)) errors.password = "Password must include at least one number (0-9).";
  if (!v.location) errors.location = "Location is required.";
  if (!v.bio) errors.bio = "A short bio is required."; else if (v.bio.length < 10) errors.bio = "Bio must be at least 10 characters.";
  return { values: v, errors };
}
document.getElementById("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearRegisterFieldErrors();
  const { values, errors } = validateRegisterForm();
  Object.keys(errors).forEach((k) => setFieldError(REG_FIELDS[k][0], REG_FIELDS[k][1], errors[k]));
  const box = document.getElementById("registerError");
  if (Object.keys(errors).length) { box.textContent = "Please fix the highlighted fields before continuing."; return; }
  box.textContent = "Creating account...";
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { ok, status, data } = await api("/api/register", { method: "POST", body: values });
  btn.disabled = false;
  if (!ok) {
    if (status === 409) setFieldError("regEmail", "regEmailError", data.error);
    box.textContent = data.error || "Registration failed.";
    return;
  }
  e.target.reset();
  box.textContent = "";
  state.user = null; // not usable until the email is verified
  showVerifyForm(data.user.email, data.emailSent);
  toast("Account created! Please verify your email.");
});
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value.trim().toLowerCase();
  const password = document.getElementById("loginPassword").value;
  const box = document.getElementById("loginError");
  document.getElementById("loginInfo").textContent = "";
  box.textContent = "Checking account...";
  const { ok, data } = await api("/api/login", { method: "POST", body: { email, password } });
  if (!ok) { box.textContent = data.error || "Invalid email or password."; return; }
  box.textContent = "";
  document.getElementById("loginPassword").value = "";
  if (data.user.isVerified === false) { showVerifyForm(data.user.email); return; }
  state.user = data.user;
  closeAuth();
  enterApp();
  toast("Welcome back, " + data.user.name + "!");
});

/* ---------------- Layout & navigation ---------------- */
function mainSections() { return document.querySelectorAll("main>section"); }
function showPublicLayout() {
  document.getElementById("dashboard").classList.add("hidden");
  mainSections().forEach((s) => { if (s.id !== "dashboard") s.classList.remove("hidden"); });
}
function showPublicSection(id) {
  showPublicLayout();
  const section = document.getElementById(id);
  if (section) setTimeout(() => section.scrollIntoView({ behavior: "smooth", block: "start" }), 10);
}
function goHome() {
  showPublicLayout();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function updateNav() {
  document.getElementById("navButtons").innerHTML = state.user
    ? `<button class="login-btn" onclick="requireLogin()">Dashboard</button><button class="signup-btn" onclick="logout()">Log Out</button>`
    : `<button class="login-btn" onclick="openAuth('login')">Log In</button><button class="signup-btn" onclick="openAuth('register')">Get Started</button>`;
}
function requireLogin() {
  if (!state.user) { openAuth("login"); return; }
  showDashboard();
  document.getElementById("dashboard").scrollIntoView({ behavior: "smooth" });
}
async function logout() {
  await api("/api/logout", { method: "POST" });
  state.user = null;
  state.wallet = { balance: 0, transactions: [] };
  state.exchanges = [];
  state.assess = { best: {}, history: [], cooldowns: {}, active: null, fetchedAt: 0 };
  showPublicLayout();
  updateNav();
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast("Logged out.");
}
function showDashboard() {
  mainSections().forEach((s) => { if (s.id !== "dashboard") s.classList.add("hidden"); });
  document.getElementById("dashboard").classList.remove("hidden");
  document.getElementById("welcomeTitle").textContent = "Welcome, " + state.user.name + "!";
  document.getElementById("dashName").textContent = state.user.name;
  document.getElementById("dashEmail").textContent = state.user.email;
  document.getElementById("dashAvatar").textContent = initials(state.user.name);
  updateNav();
}
async function enterApp() {
  if (!state.user) return;
  showDashboard();
  showPanel(state.panel || "overview", { scroll: false });
  await Promise.all([loadWallet(), loadExchanges(true), loadAssessments(true)]);
  renderOverview();
  renderSkillsPanel();
  renderProfile();
  updateBadges();
}
function showPanel(id, { scroll = true } = {}) {
  if (!state.user) { openAuth("login"); return; }
  showDashboard();
  state.panel = id;
  document.querySelectorAll(".dash-panel").forEach((x) => x.classList.add("hidden"));
  const panel = document.getElementById(id);
  if (panel) panel.classList.remove("hidden");
  document.querySelectorAll(".side-btn").forEach((x) => x.classList.remove("active"));
  const btn = [...document.querySelectorAll(".side-btn")].find((x) => x.getAttribute("onclick")?.includes(`'${id}'`));
  if (btn) btn.classList.add("active");
  loadPanel(id);
  if (scroll) document.getElementById("dashboard").scrollIntoView({ behavior: "smooth", block: "start" });
}
// Every panel draws from fresh server data when it opens.
function loadPanel(id) {
  switch (id) {
    case "overview": renderOverview(); Promise.all([loadWallet(), loadExchanges(true), loadAssessments(true)]).then(() => { if (state.panel === "overview") renderOverview(); updateBadges(); }); break;
    case "profile": renderProfile(); break;
    case "skillsPanel": renderSkillsPanel(); loadAssessments(true).then(() => state.panel === "skillsPanel" && renderSkillsPanel()); break;
    case "assessmentsPanel": renderAssessmentsPanel(); loadAssessments().then(() => state.panel === "assessmentsPanel" && renderAssessmentsPanel()); break;
    case "playgroundPanel": renderPlayground(); break;
    case "matchesPanel": loadMatches(); break;
    case "communityPanel": loadCommunity(); break;
    case "sessionsPanel": renderSessions(); loadExchanges().then(() => state.panel === "sessionsPanel" && renderSessions()); break;
    case "messagesPanel": loadMessages(); break;
    case "walletPanel": renderWallet(); loadWallet().then(() => state.panel === "walletPanel" && renderWallet()); break;
  }
}

/* Small "needs attention" badges on the sidebar. */
function updateBadges() {
  const pending = state.exchanges.filter((x) => x.status === "pending" && x.toUserId === state.user?.id).length;
  document.querySelectorAll(".side-btn").forEach((b) => {
    const target = b.getAttribute("onclick") || "";
    b.querySelector(".nav-badge")?.remove();
    if (target.includes("'sessionsPanel'") && pending) b.insertAdjacentHTML("beforeend", `<span class="nav-badge" title="${pending} request(s) waiting for you">${pending}</span>`);
  });
}

/* ---------------- Data loaders ---------------- */
async function loadWallet() {
  const { ok, data } = await api("/api/wallet");
  if (ok) state.wallet = { balance: data.balance, transactions: data.transactions };
  return ok;
}
async function loadExchanges(silent) {
  const { ok, data } = await api("/api/exchanges");
  if (ok) { state.exchanges = data.exchanges; updateBadges(); }
  else if (!silent) toast(data.error || "Could not load sessions.");
  return ok;
}
async function loadAssessments() {
  const { ok, data } = await api("/api/assessments/mine");
  if (ok) state.assess = { best: data.best, history: data.history, cooldowns: data.cooldowns, active: data.active, fetchedAt: Date.now() };
  return ok;
}

/* ---------------- Landing page ---------------- */
function renderPublicSkills() {
  const counts = {};
  SKILLS.forEach((s) => (counts[s.category] = (counts[s.category] || 0) + 1));
  const icons = { Programming: "💻", Design: "🎨", Languages: "🌎", Photography: "📷", Cooking: "🍳", Music: "🎸" };
  document.getElementById("publicSkills").innerHTML = Object.keys(counts).map((c) =>
    `<div class="skill-card"><div class="skill-icon">${icons[c]}</div><h3>${c}</h3><p>${SKILLS.filter((s) => s.category === c).slice(0, 3).map((s) => escapeHTML(s.name)).join(" · ")}</p><span>${counts[c]} skills</span></div>`).join("");
  document.getElementById("publicMatchPreview").innerHTML =
    `<div class="match-header"><div><small>EXAMPLE MATCH</small><h3>95% Match</h3></div><span class="heart">♡</span></div><div class="user-match"><div class="big-avatar purple">SA</div><div><h3>Sarah Ahmed</h3><p>Graphic Designer · Dhaka</p></div></div><div class="skill-match"><div><span>You want to learn</span><strong>UI/UX Design</strong></div><div class="arrow">⇄</div><div><span>They can teach</span><strong>UI/UX Design ${levelBadge("Advanced")}</strong></div></div><button class="connect-btn" onclick="requireLogin()">Create Profile to Match</button>`;
}

/* ---------------- Overview ---------------- */
function nextSteps() {
  const u = state.user, steps = [];
  const teach = u.skills.filter((s) => s.type === "teach"), learn = u.skills.filter((s) => s.type === "learn");
  if (!u.skills.length) steps.push(["Add the skills you can teach and want to learn", "skillsPanel", "Add skills"]);
  else if (!teach.length) steps.push(["Add at least one skill you can teach so others can learn from you", "skillsPanel", "Add a teaching skill"]);
  else if (!learn.length) steps.push(["Add a skill you want to learn to unlock matches", "skillsPanel", "Add a learning skill"]);
  const unverified = teach.filter((s) => assessmentsForSkill(s.name).length && !myLevelForSkill(s.name));
  if (unverified.length) steps.push([`Prove your ${unverified[0].name} level with a test so learners can trust it`, "assessmentsPanel", "Take the test"]);
  const pending = state.exchanges.filter((x) => x.status === "pending" && x.toUserId === u.id).length;
  if (pending) steps.push([`${pending} session request${pending === 1 ? " is" : "s are"} waiting for your answer`, "sessionsPanel", "Review requests"]);
  if (!steps.length) steps.push(["You're all set. Browse your level-matched partners.", "matchesPanel", "See matches"]);
  return steps;
}
function renderOverview() {
  const u = state.user;
  if (!u) return;
  const teach = u.skills.filter((s) => s.type === "teach"), learn = u.skills.filter((s) => s.type === "learn");
  const verified = Object.entries(state.assess.best);
  setPanelHTML("overview", `<div class="panel-title"><div><p class="section-label">OVERVIEW</p><h2>Your skill exchange</h2></div><button class="primary-btn" onclick="showPanel('skillsPanel');openSkillModal()">+ Add Skill</button></div>
  <div class="stat-grid"><div class="stat-card"><small>Time Credits</small><strong>${state.wallet.balance}</strong></div><div class="stat-card"><small>Can Teach</small><strong>${teach.length}</strong></div><div class="stat-card"><small>Want to Learn</small><strong>${learn.length}</strong></div><div class="stat-card"><small>Verified Skills</small><strong>${verified.length}</strong></div></div>
  <div class="profile-box next-steps" style="padding:22px;margin-bottom:20px"><h3>Next steps</h3>${nextSteps().map(([text, panel, cta]) => `<div class="next-step"><span>${escapeHTML(text)}</span><button class="small-btn primary" onclick="showPanel('${panel}')">${escapeHTML(cta)}</button></div>`).join("")}</div>
  <div class="profile-box" style="padding:22px;margin-bottom:20px"><h3>Quick profile</h3><p class="muted" style="margin:8px 0 15px">${escapeHTML(u.bio || "Add a short bio to help people understand what you can offer.")}</p><div>${teach.map((s) => `<span class="tag">Teach · ${escapeHTML(s.name)}</span>`).join("")}${learn.map((s) => `<span class="tag learn">Learn · ${escapeHTML(s.name)}</span>`).join("")}</div></div>
  <div class="profile-box" style="padding:22px"><div class="panel-title" style="margin-bottom:12px"><h3>🏅 Verified skill levels</h3><button class="small-btn" onclick="showPanel('assessmentsPanel')">Take a Test</button></div>
    ${verified.length ? verified.map(([lang, r]) => `<div class="score-row"><div class="score-row-head"><span>${escapeHTML(lang)} ${levelBadge(r.level)}</span><strong>${r.score}%</strong></div><div class="score-bar-track"><div class="score-bar-fill" style="width:${r.score}%"></div></div></div>`).join("") : `<p class="muted">No verified skills yet. Take a skill test to get a proficiency level and better-matched partners.</p>`}
  </div>`);
}

/* ---------------- Profile ---------------- */
function renderProfile() {
  const u = state.user;
  if (!u) return;
  setPanelHTML("profile", `<div class="panel-title"><div><p class="section-label">PROFILE</p><h2>My Profile</h2></div></div>
  <form class="profile-form" onsubmit="saveProfile(event)">
    <div class="form-row"><div><label>Name</label><input id="pName" value="${escapeHTML(u.name)}" required></div><div><label>Location</label><input id="pLocation" value="${escapeHTML(u.location || "")}"></div></div>
    <div><label>Email</label><input value="${escapeHTML(u.email)}" disabled></div>
    <div><label>Bio</label><textarea id="pBio" rows="5">${escapeHTML(u.bio || "")}</textarea></div>
    <button class="primary-btn" type="submit">Save Profile</button>
  </form>`);
}
async function saveProfile(e) {
  e.preventDefault();
  const body = {
    name: document.getElementById("pName").value.trim(),
    location: document.getElementById("pLocation").value.trim(),
    bio: document.getElementById("pBio").value.trim(),
  };
  if (body.name.length < 2 || !body.location || body.bio.length < 10) { toast("Enter a name, location and a bio of at least 10 characters."); return; }
  const { ok, data } = await api(`/api/profile/${encodeURIComponent(state.user.id)}`, { method: "PATCH", body });
  if (!ok) { toast(data.error || "Could not update profile."); return; }
  state.user = { ...state.user, ...data.user, skills: state.user.skills };
  showDashboard();
  renderProfile();
  toast("Profile updated.");
}

/* ---------------- Skills ---------------- */
function openSkillModal() {
  document.getElementById("skillSelect").innerHTML = `<option value="">-- Select a skill --</option>` +
    SKILLS.map((s) => `<option value="${escapeHTML(s.name)}">${escapeHTML(s.name)} — ${escapeHTML(s.category)}</option>`).join("");
  document.getElementById("customSkill").value = "";
  document.getElementById("skillType").value = "teach";
  document.getElementById("skillError").textContent = "";
  document.getElementById("skillModal").classList.remove("hidden");
}
function closeSkillModal() { document.getElementById("skillModal").classList.add("hidden"); }
async function addSkill() {
  const name = (document.getElementById("customSkill").value.trim() || document.getElementById("skillSelect").value.trim());
  const type = document.getElementById("skillType").value;
  const error = document.getElementById("skillError");
  error.textContent = "";
  if (!name) { error.textContent = "Please select a skill or type your own skill."; return; }
  if (name.length < 2) { error.textContent = "Skill name is too short."; return; }
  if (state.user.skills.some((s) => s.name.toLowerCase() === name.toLowerCase() && s.type === type)) { error.textContent = "You already added this skill in that category."; return; }
  const { ok, data } = await api(`/api/skills/${encodeURIComponent(state.user.id)}`, { method: "POST", body: { name, type } });
  if (!ok) { error.textContent = data.error || "Could not save skill."; return; }
  state.user.skills = data.skills;
  closeSkillModal();
  showPanel("skillsPanel", { scroll: false });
  const hint = type === "teach" && assessmentsForSkill(name).length ? " Take its test to show your level." : "";
  toast(`${name} added.${hint}`);
}
async function removeSkill(name, type) {
  const { ok, data } = await api(`/api/skills/${encodeURIComponent(state.user.id)}`, { method: "DELETE", body: { name, type } });
  if (!ok) { toast(data.error || "Could not remove skill."); return; }
  state.user.skills = data.skills;
  renderSkillsPanel();
  toast("Skill removed.");
}
function skillChip(s) {
  const teach = s.type === "teach";
  const lvl = teach ? myLevelForSkill(s.name) : null;
  const testable = teach && assessmentsForSkill(s.name).length;
  const verify = testable
    ? lvl ? levelBadge(lvl) : `<button class="chip-test" data-test="${escapeHTML(assessmentsForSkill(s.name)[0])}" title="Verify this skill">Verify</button>`
    : "";
  return `<span class="tag ${teach ? "" : "learn"}">${teach ? "✓" : "→"} ${escapeHTML(s.name)} ${verify} <button class="remove-skill-btn" aria-label="Remove ${escapeHTML(s.name)}" data-name="${escapeHTML(s.name)}" data-type="${s.type}">×</button></span>`;
}
function renderSkillsPanel() {
  const u = state.user;
  if (!u) return;
  const teach = u.skills.filter((s) => s.type === "teach"), learn = u.skills.filter((s) => s.type === "learn");
  setPanelHTML("skillsPanel", `
  <div class="panel-title"><div><p class="section-label">SKILLS</p><h2>My Skills</h2><p class="muted">Tell people what you can teach and what you want to learn.</p></div><button class="primary-btn" onclick="openSkillModal()">+ Add Skill</button></div>
  <div class="profile-box" style="padding:20px;margin-bottom:20px"><h3>How to add your skills</h3><p class="muted" style="margin-top:7px">Click <strong>+ Add Skill</strong>, choose <strong>I Can Teach</strong> for skills you already know, or <strong>I Want to Learn</strong> for skills you want to learn. Teaching skills that have a test can be <strong>verified</strong>, so learners see your real level.</p></div>
  <div class="skill-column"><div class="skill-column-head"><div><h3>I Can Teach</h3><p class="muted">Skills you can offer to other people.</p></div><button class="small-btn primary" onclick="openSkillModal();document.getElementById('skillType').value='teach'">+ Teach</button></div>
    <div class="skill-list">${teach.length ? teach.map(skillChip).join("") : `<div class="empty">You have not added any teaching skills yet.<br><button class="primary-btn" onclick="openSkillModal()">Add a skill</button></div>`}</div></div>
  <div class="skill-column"><div class="skill-column-head"><div><h3>I Want to Learn</h3><p class="muted">Skills you are looking for from others.</p></div><button class="small-btn primary" onclick="openSkillModal();document.getElementById('skillType').value='learn'">+ Learn</button></div>
    <div class="skill-list">${learn.length ? learn.map(skillChip).join("") : `<div class="empty">You have not added any learning skills yet.<br><button class="primary-btn" onclick="openSkillModal();document.getElementById('skillType').value='learn'">Add a skill</button></div>`}</div></div>`);
}
document.getElementById("skillsPanel").addEventListener("click", (e) => {
  const rm = e.target.closest(".remove-skill-btn");
  if (rm) { removeSkill(rm.dataset.name, rm.dataset.type); return; }
  const test = e.target.closest(".chip-test");
  if (test) { selectedCoderLanguage = test.dataset.test; showPanel("assessmentsPanel"); }
});

/* ---------------- Live refresh (light polling) ---------------- */
setInterval(() => {
  if (!state.user || document.hidden || quizState) return;
  if (state.panel === "messagesPanel") refreshMessages(true);
  else if (state.panel === "sessionsPanel") loadExchanges(true).then(() => state.panel === "sessionsPanel" && renderSessions());
  else if (state.panel === "assessmentsPanel") renderAssessmentsPanel(); // keeps cooldown labels current
  else loadExchanges(true);
}, 8000);

/* ---------------- Boot ---------------- */
document.addEventListener("DOMContentLoaded", async () => {
  api("/api/health").then(({ ok, data, status }) => {
    const el = document.getElementById("backendStatus");
    if (!el) return;
    el.textContent = ok && data.ok ? "Backend API: connected ✓" : status === 0 ? "Backend API: offline (run npm start)" : "Backend API: unavailable";
  });
  renderPublicSkills();
  updateNav();
  const { ok, data } = await api("/api/me");
  if (ok && data.user) {
    if (data.user.isVerified) { state.user = data.user; enterApp(); }
    else showVerifyForm(data.user.email);
    updateNav();
  }
});
