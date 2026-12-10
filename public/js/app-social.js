/* =====================================================================
   Matches, community, sessions, messages and wallet — all backed by the API.
   ===================================================================== */

/* ---------------- Level-aware matches ---------------- */
const matchState = { data: null, onlyVerified: false };
async function loadMatches() {
  if (!matchState.data) setPanelHTML("matchesPanel", loadingHTML("Finding your best matches…"));
  const { ok, data } = await api("/api/matches");
  if (state.panel !== "matchesPanel") return;
  if (!ok) { setPanelHTML("matchesPanel", errorHTML(data.error || "Could not load matches.", "loadMatches()")); return; }
  matchState.data = data;
  renderMatches();
}
function matchDetailHTML(d) {
  const lvl = (l) => (l ? levelBadge(l) : `<span class="level-badge level-none">Not verified</span>`);
  const text = d.direction === "learn"
    ? `<span class="tag">They teach · ${escapeHTML(d.skill)}</span> ${lvl(d.teacherLevel)}`
    : `<span class="tag learn">You teach · ${escapeHTML(d.skill)}</span> ${d.learnerLevel ? `<span class="muted" style="font-size:11px">they are</span> ${levelBadge(d.learnerLevel)}` : ""}`;
  return `<div class="fit-row">${text}<span class="fit-chip fit-${escapeHTML(d.fit)}">${escapeHTML(d.fitLabel)}</span></div>`;
}
function renderMatches() {
  const d = matchState.data;
  if (!d) return;
  let list = d.matches;
  if (matchState.onlyVerified) list = list.filter((m) => m.details.some((x) => x.direction === "learn" && x.teacherLevel));
  const mine = Object.entries(d.myLevels || {});
  setPanelHTML("matchesPanel", `<div class="panel-title"><div><p class="section-label">SMART MATCHES</p><h2>People you can exchange with</h2><p class="muted">Ranked by skill overlap <strong>and</strong> verified level — a teacher above your level scores highest.</p></div></div>
    <div class="community-filter"><span class="muted" style="font-size:12px">${list.length} match${list.length === 1 ? "" : "es"}${mine.length ? " · your levels: " + mine.map(([l, v]) => `${escapeHTML(l)} ${levelBadge(v)}`).join(" ") : ""}</span>
      <label class="check"><input type="checkbox" id="onlyVerified" ${matchState.onlyVerified ? "checked" : ""}> Only verified teachers</label></div>
    ${list.length ? `<div class="match-list">${list.map((m) => `<div class="match-user-card"><div class="match-user-info"><div class="big-avatar purple">${initials(m.name)}</div><div><h3>${escapeHTML(m.name)}</h3><p class="muted">${escapeHTML(m.location || "Location not set")}</p>${m.details.map(matchDetailHTML).join("")}</div></div>
      <div><div class="match-percent">${m.score}% match</div>${m.reciprocal ? `<div class="muted" style="font-size:11px;text-align:right">Two-way swap ⇄</div>` : ""}<div class="small-actions"><button class="small-btn primary" onclick="openSession('${m.userId}')">Request Session</button><button class="small-btn" onclick="openMessage('${m.userId}')">Message</button><button class="small-btn" onclick="viewProfile('${m.userId}')">Profile</button></div></div></div>`).join("")}</div>`
    : `<div class="empty"><h3>No matches yet</h3><p>${d.matches.length ? "No verified teachers match this filter." : "Add at least one skill you can teach and one you want to learn — other members must have added matching skills."}</p><br><button class="primary-btn" onclick="showPanel('skillsPanel');openSkillModal()">Add Skills</button></div>`}`);
}
document.getElementById("matchesPanel").addEventListener("change", (e) => {
  if (e.target.id === "onlyVerified") { matchState.onlyVerified = e.target.checked; renderMatches(); }
});

/* ---------------- Community ---------------- */
const communityState = { sort: "desc", language: "all", members: null };
async function loadCommunity() {
  if (!communityState.members) setPanelHTML("communityPanel", loadingHTML("Loading members…"));
  const q = new URLSearchParams({ sort: communityState.sort });
  if (communityState.language !== "all") q.set("language", communityState.language);
  const { ok, data } = await api("/api/community?" + q);
  if (state.panel !== "communityPanel") return;
  if (!ok) { setPanelHTML("communityPanel", errorHTML(data.error || "Could not load members.", "loadCommunity()")); return; }
  communityState.members = data.members;
  renderCommunity();
}
function verifiedTags(list) {
  return list.map((v) => `<span class="tag">✓ ${escapeHTML(v.language)} · ${levelBadge(v.level)} · ${v.score}%</span>`).join("");
}
function renderCommunity() {
  const me = state.user, members = communityState.members || [];
  const teach = me.skills.filter((s) => s.type === "teach"), learn = me.skills.filter((s) => s.type === "learn");
  const myVerified = Object.entries(state.assess.best).map(([language, r]) => ({ language, level: r.level, score: r.score }));
  setPanelHTML("communityPanel", `
    <div class="community-top">
      <div class="community-me"><div class="big-avatar purple">${initials(me.name)}</div><h3>${escapeHTML(me.name)}</h3><p class="muted">${escapeHTML(me.location || "Location not set")}</p><p class="muted" style="font-size:12px">${escapeHTML(me.bio || "")}</p>
        <div>${teach.map((s) => `<span class="tag">${escapeHTML(s.name)}</span>`).join("")}${learn.map((s) => `<span class="tag learn">${escapeHTML(s.name)}</span>`).join("")}</div><div>${verifiedTags(myVerified)}</div></div>
      <div class="community-intro"><p class="section-label">COMMUNITY</p><h2>Meet verified learners</h2><p class="muted">People who proved their skills with an assessment. View a profile, send a session request or start a chat.</p>
        ${myVerified.length ? "" : `<div class="integrity-warning">You haven't verified any skills yet. <a href="#" onclick="showPanel('assessmentsPanel');return false;">Take a test</a> so others can see your level too.</div>`}</div>
    </div>
    <div class="community-filter"><span class="muted" style="font-size:12px">${members.length} verified member${members.length === 1 ? "" : "s"}</span>
      <select id="communityLang" aria-label="Language"><option value="all">All languages</option>${LANGUAGES.map((l) => `<option value="${escapeHTML(l)}" ${communityState.language === l ? "selected" : ""}>${escapeHTML(l)}</option>`).join("")}</select>
      <select id="communitySort" aria-label="Sort by score"><option value="desc" ${communityState.sort === "desc" ? "selected" : ""}>Highest → lowest</option><option value="asc" ${communityState.sort === "asc" ? "selected" : ""}>Lowest → highest</option></select></div>
    ${members.length ? `<div class="match-list">${members.map((u) => `<div class="match-user-card"><div class="match-user-info"><div class="big-avatar purple">${initials(u.name)}</div><div><h3>${escapeHTML(u.name)}</h3><p class="muted">${escapeHTML(u.location || "Location not set")}</p><div>${verifiedTags(u.verified)}</div></div></div>
      <div><div class="match-percent">${u.topScore}% weighted</div><div class="small-actions"><button class="small-btn" onclick="viewProfile('${u.id}')">View Profile</button><button class="small-btn primary" onclick="requestFromProfile('${u.id}')">Request Session</button><button class="small-btn" onclick="messageFromProfile('${u.id}')">Message</button></div></div></div>`).join("")}</div>`
    : `<div class="empty">No verified members found for this filter yet.</div>`}`);
}
document.getElementById("communityPanel").addEventListener("change", (e) => {
  if (e.target.id === "communitySort") communityState.sort = e.target.value;
  else if (e.target.id === "communityLang") communityState.language = e.target.value;
  else return;
  loadCommunity();
});

/* ---------------- Profile modal ---------------- */
async function viewProfile(id) {
  const [p, a] = await Promise.all([api(`/api/profile/${encodeURIComponent(id)}`), api(`/api/assessments/user/${encodeURIComponent(id)}`)]);
  if (!p.ok) { toast(p.data.error || "Could not load profile."); return; }
  const u = p.data.user, skills = u.skills || [], verified = a.ok ? a.data.verified : [];
  const teach = skills.filter((s) => s.type === "teach"), learn = skills.filter((s) => s.type === "learn");
  document.getElementById("profileModalBody").innerHTML = `
    <div style="text-align:center;margin-bottom:14px"><div class="big-avatar purple" style="margin:0 auto 10px">${initials(u.name)}</div><h2>${escapeHTML(u.name)}</h2><p class="muted">${escapeHTML(u.location || "Location not set")}</p></div>
    <p class="muted" style="margin-bottom:14px">${escapeHTML(u.bio || "No bio yet.")}</p>
    <label>Can teach</label><div>${teach.map((s) => `<span class="tag">${escapeHTML(s.name)}</span>`).join("") || '<span class="muted">Nothing added yet</span>'}</div>
    <label>Wants to learn</label><div>${learn.map((s) => `<span class="tag learn">${escapeHTML(s.name)}</span>`).join("") || '<span class="muted">Nothing added yet</span>'}</div>
    <label>Verified skills</label>
    ${verified.map((v) => `<div class="score-row"><div class="score-row-head"><span>${escapeHTML(v.language)} ${levelBadge(v.level)}</span><strong>${v.score}%</strong></div><div class="score-bar-track"><div class="score-bar-fill" style="width:${v.score}%"></div></div></div>`).join("") || '<p class="muted">No verified skills yet.</p>'}
    <div class="small-actions" style="margin-top:20px"><button class="primary-btn" onclick="requestFromProfile('${u.id}')">Request Session</button><button class="secondary-btn" onclick="messageFromProfile('${u.id}')">Message</button></div>`;
  document.getElementById("profileModal").classList.remove("hidden");
}
function closeProfileModal() { document.getElementById("profileModal").classList.add("hidden"); }
function requestFromProfile(id) { closeProfileModal(); openSession(id); }
function messageFromProfile(id) { closeProfileModal(); openMessage(id); }

/* ---------------- Sessions (exchanges) ---------------- */
async function openSession(targetId) {
  const { ok, data } = await api(`/api/profile/${encodeURIComponent(targetId)}`);
  if (!ok) { toast(data.error || "Could not load this member."); return; }
  const target = data.user;
  const teachList = (target.skills || []).filter((s) => s.type === "teach").map((s) => s.name);
  const wanted = teachList.filter((n) => state.user.skills.some((s) => s.type === "learn" && s.name.toLowerCase() === n.toLowerCase()));
  const options = wanted.length ? wanted : teachList;
  document.getElementById("sessionTarget").textContent = `Learning from ${target.name} · your balance: ${state.wallet.balance} credit(s)`;
  document.getElementById("sessionSkill").innerHTML = options.map((s) => `<option>${escapeHTML(s)}</option>`).join("");
  const dateInput = document.getElementById("sessionDate");
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  dateInput.min = today;
  if (!dateInput.value || dateInput.value < today) dateInput.value = "";
  const modal = document.getElementById("sessionModal");
  modal.dataset.target = targetId;
  document.getElementById("sessionError").textContent = options.length ? "" : `${target.name} has not listed any teaching skills yet.`;
  modal.classList.remove("hidden");
}
function closeSessionModal() { document.getElementById("sessionModal").classList.add("hidden"); }
async function requestSession() {
  const err = document.getElementById("sessionError");
  const body = {
    toUserId: document.getElementById("sessionModal").dataset.target,
    skill: document.getElementById("sessionSkill").value,
    date: document.getElementById("sessionDate").value,
    time: document.getElementById("sessionTime").value,
    duration: Number(document.getElementById("sessionDuration").value),
  };
  if (!body.date || !body.time) { err.textContent = "Please choose date and time."; return; }
  if (!body.skill) { err.textContent = "This person has no teaching skills to request yet."; return; }
  if (state.wallet.balance < body.duration) { err.textContent = `You need ${body.duration} Time Credit(s). Your balance is ${state.wallet.balance}.`; return; }
  err.textContent = "Sending...";
  const { ok, data } = await api("/api/exchanges", { method: "POST", body });
  if (!ok) { err.textContent = data.error || "Could not send the request."; return; }
  err.textContent = "";
  closeSessionModal();
  await loadExchanges(true);
  showPanel("sessionsPanel");
  toast("Session request sent.");
}
const STATUS_LABEL = { pending: "Pending", accepted: "Accepted", rejected: "Declined", completed: "Completed", cancelled: "Cancelled" };
function stars(n) { return "★".repeat(n) + "☆".repeat(5 - n); }
function renderSessions() {
  const me = state.user;
  if (!me) return;
  const list = state.exchanges;
  setPanelHTML("sessionsPanel", `<div class="panel-title"><div><p class="section-label">SESSIONS</p><h2>Learning Sessions</h2></div></div>
  ${list.length ? `<div class="session-list">${list.map((x) => {
    const iAmLearner = x.fromUserId === me.id, otherId = iAmLearner ? x.toUserId : x.fromUserId, otherName = iAmLearner ? x.toName : x.fromName;
    const actions = [];
    if (x.status === "pending" && !iAmLearner) actions.push(`<button class="small-btn primary" data-ex="${x.id}" data-to="accepted">Accept</button><button class="small-btn" data-ex="${x.id}" data-to="rejected">Decline</button>`);
    if (x.status === "pending" && iAmLearner) actions.push(`<button class="small-btn" data-ex="${x.id}" data-to="cancelled">Cancel request</button>`);
    if (x.status === "accepted") actions.push(`<button class="small-btn primary" data-ex="${x.id}" data-to="completed">Mark completed</button><button class="small-btn" data-ex="${x.id}" data-to="cancelled">Cancel</button>`);
    if (x.status === "pending" || x.status === "accepted") actions.push(`<button class="small-btn" onclick="openMessage('${otherId}')">Message</button>`);
    if (x.status === "completed" && iAmLearner) {
      actions.push(x.rating ? `<span class="stars" title="Your rating">${stars(x.rating)}</span>` : `<span class="rate-row">Rate: ${[1, 2, 3, 4, 5].map((n) => `<button class="star-btn" data-rate="${n}" data-ex="${x.id}" aria-label="${n} star${n > 1 ? "s" : ""}">☆</button>`).join("")}</span>`);
    }
    if (x.status === "completed" && !iAmLearner && x.rating) actions.push(`<span class="stars" title="Learner's rating">${stars(x.rating)}</span>`);
    return `<div class="session-card"><div><h3>${escapeHTML(x.skill)}</h3><p class="muted">${iAmLearner ? "Teacher" : "Student"}: ${escapeHTML(otherName || "Unknown")} · ${escapeHTML(x.date || "")} at ${escapeHTML(x.time || "")} · ${x.duration || 1}h</p><span class="tag status-${escapeHTML(x.status)}">${STATUS_LABEL[x.status] || escapeHTML(x.status)}</span></div><div class="small-actions">${actions.join("")}</div></div>`;
  }).join("")}</div>` : `<div class="empty">No sessions yet. Find a match and request a session.<br><br><button class="primary-btn" onclick="showPanel('matchesPanel')">Find matches</button></div>`}`);
}
document.getElementById("sessionsPanel").addEventListener("click", async (e) => {
  const act = e.target.closest("[data-to]");
  if (act) { await updateSession(act.dataset.ex, act.dataset.to); return; }
  const star = e.target.closest("[data-rate]");
  if (star) {
    const { ok, data } = await api(`/api/exchanges/${encodeURIComponent(star.dataset.ex)}/review`, { method: "POST", body: { rating: Number(star.dataset.rate) } });
    if (!ok) { toast(data.error || "Could not save your rating."); return; }
    await loadExchanges(true); renderSessions(); toast("Thanks for rating!");
  }
});
document.getElementById("sessionsPanel").addEventListener("mouseover", (e) => {
  const star = e.target.closest("[data-rate]");
  if (!star) return;
  const n = Number(star.dataset.rate);
  star.parentElement.querySelectorAll("[data-rate]").forEach((b) => (b.textContent = Number(b.dataset.rate) <= n ? "★" : "☆"));
});
async function updateSession(id, status) {
  const { ok, data } = await api(`/api/exchanges/${encodeURIComponent(id)}`, { method: "PATCH", body: { status } });
  if (!ok) { toast(data.error || "Could not update the session."); return; }
  await Promise.all([loadExchanges(true), loadWallet()]);
  renderSessions();
  toast(status === "completed" ? "Session completed and credits transferred." : "Session updated.");
}

/* ---------------- Messages ---------------- */
const chat = { list: [], activeId: null, activeName: "", messages: [], sig: "" };
function openMessage(id) {
  chat.activeId = id;
  chat.messages = [];
  showPanel("messagesPanel");
}
async function loadMessages() {
  if (!chat.list.length && !chat.activeId) setPanelHTML("messagesPanel", loadingHTML("Loading conversations…"));
  await refreshMessages(false);
}
async function refreshMessages(silent) {
  const calls = [api("/api/chats")];
  if (chat.activeId) calls.push(api(`/api/chats/${encodeURIComponent(chat.activeId)}`));
  const [list, convo] = await Promise.all(calls);
  if (state.panel !== "messagesPanel") return;
  if (!list.ok) { if (!silent) setPanelHTML("messagesPanel", errorHTML(list.data.error || "Could not load messages.", "loadMessages()")); return; }
  chat.list = list.data.chats;
  let convoRes = convo;
  if (!chat.activeId && chat.list.length) { // open the most recent conversation by default
    chat.activeId = chat.list[0].userId;
    convoRes = await api(`/api/chats/${encodeURIComponent(chat.activeId)}`);
  }
  if (convoRes) {
    if (convoRes.ok) { chat.messages = convoRes.data.messages; chat.activeName = convoRes.data.with.name; }
    else if (convoRes.status === 404) { chat.activeId = null; chat.messages = []; }
  }
  const last = chat.messages[chat.messages.length - 1];
  const sig = [chat.list.map((c) => c.userId + c.lastAt).join(), chat.activeId, chat.messages.length, last && last.id].join("|");
  if (silent && sig === chat.sig) return; // nothing new: don't disturb what the person is typing
  chat.sig = sig;
  renderMessages();
}
function renderMessages() {
  const me = state.user;
  const prev = document.getElementById("messageInput");
  const draft = prev ? prev.value : "";
  const hadFocus = prev && document.activeElement === prev;
  const convs = chat.list.slice();
  if (chat.activeId && !convs.some((c) => c.userId === chat.activeId)) convs.unshift({ userId: chat.activeId, name: chat.activeName || "New chat", lastBody: "" });
  const listHTML = convs.length ? `<div class="match-list" style="margin-bottom:18px">${convs.map((c) => `<div class="match-user-card" style="cursor:pointer" data-open-chat="${c.userId}"><div class="match-user-info"><div class="big-avatar purple">${initials(c.name)}</div><div><h3>${escapeHTML(c.name)}</h3><p class="muted">${escapeHTML((c.lastBody || "").slice(0, 60))}</p></div></div>${chat.activeId === c.userId ? '<span class="tag">Open</span>' : ""}</div>`).join("")}</div>` : "";
  setPanelHTML("messagesPanel", `<div class="panel-title"><div><p class="section-label">MESSAGES</p><h2>Chat</h2></div></div>${listHTML}
  ${chat.activeId ? `<div class="message-box"><h3>${escapeHTML(chat.activeName || "Chat")}</h3><div class="conversation" id="conversation">${chat.messages.map((m) => `<div class="bubble ${m.senderId === me.id ? "me" : "them"}" title="${escapeHTML(fmtDateTime(m.createdAt))}">${escapeHTML(m.body)}</div>`).join("") || `<p class="muted">Start the conversation.</p>`}</div>
    <form class="message-form" onsubmit="sendMessage(event)"><input id="messageInput" placeholder="Write a message..." maxlength="1000" autocomplete="off" required><button class="primary-btn">Send</button></form></div>`
    : convs.length ? `<div class="empty">Choose a conversation above to continue chatting.</div>` : `<div class="empty">Choose a match and click Message to start chatting.</div>`}`);
  const input = document.getElementById("messageInput");
  if (input) { input.value = draft; if (hadFocus) input.focus(); }
  const conv = document.getElementById("conversation");
  if (conv) conv.scrollTop = conv.scrollHeight;
}
document.getElementById("messagesPanel").addEventListener("click", (e) => {
  const card = e.target.closest("[data-open-chat]");
  if (!card) return;
  chat.activeId = card.dataset.openChat;
  chat.messages = [];
  chat.sig = "";
  refreshMessages(false);
});
async function sendMessage(e) {
  e.preventDefault();
  const input = document.getElementById("messageInput");
  const body = input.value.trim();
  if (!body) return;
  input.disabled = true;
  const { ok, data } = await api(`/api/chats/${encodeURIComponent(chat.activeId)}`, { method: "POST", body: { body } });
  if (!ok) { input.disabled = false; toast(data.error || "Message not sent."); return; }
  input.value = "";
  chat.messages.push(data.message);
  chat.sig = "";
  await refreshMessages(false);
  document.getElementById("messageInput")?.focus();
}

/* ---------------- Wallet ---------------- */
function renderWallet() {
  const { balance, transactions } = state.wallet;
  setPanelHTML("walletPanel", `<div class="panel-title"><div><p class="section-label">TIME CREDITS</p><h2>Your Wallet</h2></div></div>
  <div class="wallet-box"><p class="muted">Available Time Credits</p><div class="balance">${balance}</div><p class="muted">1 completed teaching hour = 1 Time Credit. New members start with 3.</p><hr>
  ${transactions.length ? transactions.map((t) => `<div class="transaction"><span>${escapeHTML(t.reason || "Transaction")}<br><small class="muted">${escapeHTML(fmtDateTime(t.createdAt))}</small></span><strong class="${t.amount > 0 ? "positive" : "negative"}">${t.amount > 0 ? "+" : ""}${t.amount}</strong></div>`).join("") : `<p class="muted">No transactions yet. Teach a session to earn credits.</p>`}</div>`);
}
