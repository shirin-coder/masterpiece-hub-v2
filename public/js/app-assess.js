/* =====================================================================
   Skill assessments — the browser only DISPLAYS questions and SENDS answers.
   The server picks questions, grades answers, measures time and decides the level.
   ===================================================================== */
let selectedCoderLanguage = LANGUAGES[0];
const LEVEL_INFO = [
  ["Beginner", "Under 40%", "You know the basics and are ready to learn more."],
  ["Intermediate", "40% – 69%", "You can solve everyday problems on your own."],
  ["Advanced", "70% – 89%", "You handle hard questions (needs at least 1 hard answer right)."],
  ["Expert", "90%+", "Near-perfect, including at least 2 of the 3 hard questions."],
];

function cooldownLeft(lang) {
  const secs = state.assess.cooldowns[lang];
  if (!secs) return 0;
  return Math.max(0, Math.ceil(secs - (Date.now() - state.assess.fetchedAt) / 1000));
}

/* ---------------- Assessments panel ---------------- */
function renderAssessmentsPanel() {
  const el = document.getElementById("assessmentsPanel");
  if (!el || !state.user) return;
  if (quizState) return; // never redraw the panel under a running test
  const { best, history, active } = state.assess;
  // An unfinished test always takes priority: the main button resumes it, whatever chip is highlighted.
  const target = active ? active.language : selectedCoderLanguage;
  const wait = active ? 0 : cooldownLeft(target);
  const results = LANGUAGES.filter((l) => best[l]);
  const startLabel = active
    ? `Resume ${active.language} test (${active.answered}/${active.total} answered) →`
    : `Start ${target} Test →`;
  el.innerHTML = `
    <div class="panel-title"><div><p class="section-label">SKILL ASSESSMENTS</p><h2>Test your skills</h2><p class="muted">Pass a test to earn a verified level. Your level is shown to other members and used to find you better-matched partners.</p></div></div>
    ${active ? `<div class="integrity-ok" style="margin-bottom:16px">You have an unfinished <strong>${escapeHTML(active.language)}</strong> test (${active.answered}/${active.total} answered). Its timer is still running. <button class="small-btn primary" data-resume="${escapeHTML(active.language)}">Resume</button> <button class="small-btn" data-discard="${escapeHTML(active.attemptId)}">Discard it</button></div>` : ""}
    <div class="profile-box coder-card" style="padding:22px;margin-bottom:24px">
      <h3>🧑‍💻 Coder's Challenge</h3>
      <p class="muted" style="margin:6px 0 18px">Pick a language for a 10-question test: 3 easy, 3 medium and 3 hard questions, plus 1 theory question. It is timed, and the server grades every answer.</p>
      <div class="language-grid">${LANGUAGES.map((l) => {
        const meta = LANGUAGE_META[l] || {};
        return `<button type="button" class="language-chip ${l === selectedCoderLanguage ? "selected" : ""}" data-lang="${escapeHTML(l)}">
          <span class="language-icon">${meta.icon ? `<img src="${meta.icon}" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode('💻'))">` : "💻"}</span>
          <span class="language-name">${escapeHTML(l)}</span>${best[l] ? `<span class="chip-level">${levelBadge(best[l].level)}</span>` : ""}
        </button>`;
      }).join("")}</div>
      <button class="primary-btn full" id="startTestBtn" style="margin-top:18px" ${wait ? "disabled" : ""} data-start="${escapeHTML(target)}">${wait ? `Retake available in ${fmtMinutes(wait)}` : escapeHTML(startLabel)}</button>
      <button type="button" class="small-btn" style="margin-top:10px" onclick="showPanel('playgroundPanel')">Practice in the Code Lab first</button>
    </div>
    <div class="profile-box" style="padding:22px;margin-bottom:24px"><h3>Your verified levels</h3>
      ${results.length ? results.map((lang) => resultCard(lang, best[lang])).join("") : `<p class="muted" style="margin-top:8px">No tests taken yet. Pick a language above to get your first level.</p>`}
    </div>
    <div class="profile-box" style="padding:22px;margin-bottom:24px"><h3>How levels work</h3>
      <div class="level-legend">${LEVEL_INFO.map(([n, range, text]) => `<div class="level-legend-row">${levelBadge(n)}<strong>${range}</strong><span class="muted">${text}</span></div>`).join("")}</div>
      <p class="muted" style="font-size:12px;margin-top:10px">Harder questions are worth more points (easy ×1, medium ×2, hard ×3, theory ×1). Your best result is the one that counts, so a bad retake never lowers your level.</p>
    </div>
    ${history.length ? `<div class="profile-box" style="padding:22px"><h3>Attempt history</h3><div class="history-list">${history.slice(0, 12).map((h) => `<div class="history-row"><span>${escapeHTML(h.language)}</span>${levelBadge(h.level)}<span>${h.score}%</span><span class="muted">${escapeHTML(fmtDateTime(h.finishedAt))}${h.status === "expired" ? " · timed out" : ""}${h.flagged ? " · ⚠ flagged" : ""}</span></div>`).join("")}</div></div>` : ""}`;
}
function resultCard(lang, r) {
  const b = r.breakdown || {};
  const flagged = r.integrity && r.integrity.flagged;
  const left = cooldownLeft(lang);
  return `<div class="score-row">
    <div class="score-row-head"><span>${escapeHTML(lang)} ${levelBadge(r.level)}</span><strong>${r.score}%</strong></div>
    <div class="score-bar-track"><div class="score-bar-fill" style="width:${r.score}%"></div></div>
    <p class="muted" style="font-size:11px;margin-top:6px">Easy ${b.easy?.correct ?? 0}/${b.easy?.total ?? 0} · Medium ${b.medium?.correct ?? 0}/${b.medium?.total ?? 0} · Hard ${b.hard?.correct ?? 0}/${b.hard?.total ?? 0} · Theory ${b.theory?.correct ?? 0}/${b.theory?.total ?? 0}</p>
    ${r.focusAreas && r.focusAreas.length ? `<p class="muted" style="font-size:11px;margin-top:2px">Focus on: ${r.focusAreas.map(escapeHTML).join(", ")}</p>` : ""}
    <p class="muted" style="font-size:11px;margin-top:2px">${flagged ? "⚠ Flagged for review" : "✓ No integrity flags"}</p>
    <div class="small-actions" style="margin-top:8px"><button class="small-btn primary" data-start="${escapeHTML(lang)}" ${left ? "disabled" : ""}>${left ? `Retake in ${fmtMinutes(left)}` : "Retake"}</button></div>
  </div>`;
}
document.getElementById("assessmentsPanel").addEventListener("click", (e) => {
  const chip = e.target.closest(".language-chip");
  if (chip) { selectedCoderLanguage = chip.dataset.lang; renderAssessmentsPanel(); return; }
  const start = e.target.closest("[data-start]");
  if (start && !start.disabled) { startAssessment(start.dataset.start); return; }
  const resume = e.target.closest("[data-resume]");
  if (resume) { startAssessment(resume.dataset.resume); return; }
  const discard = e.target.closest("[data-discard]");
  if (discard) discardAssessment(discard.dataset.discard);
});
function startCoderQuizFromSelect() { startAssessment(selectedCoderLanguage); }
function beginCoderQuiz(language) { startAssessment(language); }

/* ---------------- Running a test ---------------- */
function newFlags() {
  return { tabSwitches: 0, pasteAttempts: 0, copyAttempts: 0, screenshotKeyAttempts: 0, dropAttempts: 0, tamperDetected: 0 };
}
async function startAssessment(language) {
  if (quizState) return;
  const { ok, status, data } = await api("/api/assessments/start", { method: "POST", body: { language } });
  if (!ok) {
    toast(data.error || "Could not start the test.");
    if (status === 429 && data.retryAfter) { state.assess.cooldowns[language] = data.retryAfter; state.assess.fetchedAt = Date.now(); renderAssessmentsPanel(); }
    if (status === 409 && data.active) { selectedCoderLanguage = data.active.language; await loadAssessments(); renderAssessmentsPanel(); }
    return;
  }
  selectedCoderLanguage = language;
  quizState = { attemptId: data.attemptId, language, question: data.question, selected: null, submitting: false, flags: newFlags(), trackedCodeLength: 0, timer: null };
  setDeadline(data);
  document.getElementById("assessmentCloseBtn").classList.remove("hidden");
  attachQuizIntegrityListeners();
  applyQuizWatermark(state.user);
  document.getElementById("assessmentModal").classList.remove("hidden");
  renderQuizQuestion();
  quizState.timer = setInterval(tickTimer, 1000);
  if (data.resumed) toast("Resuming your unfinished test.");
}
function setDeadline(data) {
  // The server gives the deadline and its own clock, so a wrong computer clock can't distort the timer.
  const skew = data.serverTime ? new Date(data.serverTime).getTime() - Date.now() : 0;
  quizState.deadlineMs = new Date(data.deadline).getTime() - skew;
}
function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function tickTimer() {
  if (!quizState) return;
  const left = quizState.deadlineMs - Date.now();
  const el = document.getElementById("quizTimer");
  if (el) {
    el.textContent = "⏱ " + fmtClock(left);
    el.classList.toggle("urgent", left <= 60000);
  }
  if (left <= 0 && !quizState.submitting) submitAnswer(true); // time is up: the server closes the test
}
function renderQuizQuestion() {
  const q = quizState.question;
  const percent = Math.round(((q.number - 1) / q.total) * 100);
  quizState.selected = null;
  const label = `${escapeHTML(q.category)} <span class="quiz-difficulty-badge diff-${q.difficulty}">${q.difficulty.toUpperCase()}</span>`;
  let bodyHtml;
  if (q.type === "code-write") {
    const note = q.grader === "js-exec" ? "Your code will actually run against a few test cases." : q.note || "This language can't be compiled in the browser, so your answer is checked for the expected function name and logic — not executed.";
    const runTip = RUN_TIPS[q.category];
    const runRow = runTip ? `<div class="run-row"><button type="button" class="small-btn primary" id="quizRunBtn">▶ Run</button><span class="muted" style="font-size:11px">${escapeHTML(runTip)}</span></div><div class="run-output hidden" id="quizRunOutput"></div>` : "";
    bodyHtml = `<div class="quiz-question">${escapeHTML(q.prompt)}</div><textarea id="codeAnswerInput" class="code-editor" spellcheck="false">${escapeHTML(q.starter || "")}</textarea>${runRow}<p class="muted" style="font-size:11px;margin:8px 0 0">${escapeHTML(note)}</p>`;
  } else {
    bodyHtml = `${q.code ? `<pre class="code-block"><code>${escapeHTML(q.code)}</code></pre>` : ""}<div class="quiz-question">${escapeHTML(q.q)}</div><div class="quiz-options">${q.options.map((opt, i) => `<button type="button" class="quiz-option" data-option="${i}">${escapeHTML(opt)}</button>`).join("")}</div>`;
  }
  document.getElementById("assessmentBody").innerHTML = `
    <div class="quiz-progress"><span>Question ${q.number} of ${q.total}</span><span class="quiz-timer" id="quizTimer">⏱ ${fmtClock(quizState.deadlineMs - Date.now())}</span></div>
    <div class="quiz-progress-track"><div class="quiz-progress-fill" style="width:${percent}%"></div></div>
    <span class="quiz-category-label">${label}</span>
    ${bodyHtml}
    <div class="quiz-nav"><button class="primary-btn" id="quizNextBtn" ${q.type === "code-write" ? "" : "disabled"}>${q.number === q.total ? "Finish" : "Next"}</button></div>`;
  document.getElementById("quizNextBtn").addEventListener("click", () => submitAnswer(false));
  if (q.type !== "code-write") {
    document.querySelectorAll(".quiz-option").forEach((btn) => btn.addEventListener("click", () => {
      quizState.selected = Number(btn.dataset.option);
      document.querySelectorAll(".quiz-option").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      document.getElementById("quizNextBtn").disabled = false;
    }));
  } else {
    // Tamper check: the textarea length is tracked through real `input` events only.
    const input = document.getElementById("codeAnswerInput");
    quizState.trackedCodeLength = input.value.length;
    input.addEventListener("input", () => { quizState.trackedCodeLength = input.value.length; });
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      e.preventDefault();
      input.setRangeText("  ", input.selectionStart, input.selectionEnd, "end");
      quizState.trackedCodeLength = input.value.length;
    });
    const runBtn = document.getElementById("quizRunBtn");
    if (runBtn) runBtn.addEventListener("click", () => runFromButton(runBtn, document.getElementById("quizRunOutput"), q.category, () => input.value, RUN_EMPTY_HINTS[q.category]));
  }
}
async function submitAnswer(auto) {
  if (!quizState || quizState.submitting) return;
  const q = quizState.question;
  let answer;
  if (q.type === "code-write") {
    const input = document.getElementById("codeAnswerInput");
    const code = input ? input.value : "";
    if (input && code.length !== quizState.trackedCodeLength) quizState.flags.tamperDetected += 1;
    answer = { code };
  } else {
    if (quizState.selected === null && !auto) return;
    answer = { option: quizState.selected === null ? -1 : quizState.selected };
  }
  quizState.submitting = true;
  const btn = document.getElementById("quizNextBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Checking..."; }
  const { ok, status, data } = await api(`/api/assessments/${encodeURIComponent(quizState.attemptId)}/answer`, { method: "POST", body: { answer, flags: quizState.flags } });
  if (!quizState) return;
  quizState.submitting = false;
  if (!ok) {
    toast(data.error || "Could not submit your answer.");
    if (status === 404 || status === 400 || status === 401) { closeQuizSilently(); await loadAssessments(); renderAssessmentsPanel(); return; }
    if (btn) { btn.disabled = false; btn.textContent = q.number === q.total ? "Finish" : "Next"; } // network hiccup: let them retry
    return;
  }
  if (data.done) { showAssessmentResult(data.result, data.timedOut); return; }
  quizState.question = data.question;
  setDeadline(data);
  renderQuizQuestion();
}

/* ---------------- Results ---------------- */
async function showAssessmentResult(r, timedOut) {
  clearInterval(quizState.timer);
  detachQuizIntegrityListeners();
  const b = r.breakdown, i = r.integrity || {};
  const rows = [["Easy", "easy"], ["Medium", "medium"], ["Hard", "hard"], ["Theory", "theory"]].map(([name, k]) => {
    const pct = b[k].total ? Math.round((b[k].correct / b[k].total) * 100) : 0;
    return `<div class="score-row"><div class="score-row-head"><span>${name}</span><strong>${b[k].correct}/${b[k].total}</strong></div><div class="score-bar-track"><div class="score-bar-fill" style="width:${pct}%"></div></div></div>`;
  }).join("");
  const mins = Math.floor((r.durationSec || 0) / 60), secs = (r.durationSec || 0) % 60;
  document.getElementById("assessmentCloseBtn").classList.remove("hidden");
  document.getElementById("assessmentBody").innerHTML = `
    <div class="result-hero level-${r.level.toLowerCase()}">
      <small>${escapeHTML(r.language)} result${timedOut ? " · time ran out" : ""}</small>
      <div class="result-level">${escapeHTML(r.level)}</div>
      <div class="result-score">${r.score}% correct · ${r.weightedScore}% difficulty-weighted</div>
    </div>
    ${rows}
    ${r.strengths && r.strengths.length ? `<p class="muted" style="margin:12px 0 4px"><strong>Strong at:</strong> ${r.strengths.map(escapeHTML).join(", ")}</p>` : ""}
    ${r.focusAreas && r.focusAreas.length ? `<p class="muted" style="margin:4px 0"><strong>Work on:</strong> ${r.focusAreas.map(escapeHTML).join(", ")}</p>` : ""}
    <p class="muted" style="font-size:12px;margin:10px 0">Time taken: ${mins}m ${secs}s. Your best result per skill is what other members see and what matching uses.</p>
    <p class="muted" style="font-size:11px;margin-bottom:14px">Integrity signals — tab switches: ${i.tabSwitches || 0} · fast answers: ${i.fastAnswers || 0} · paste: ${i.pasteAttempts || 0} · copy: ${i.copyAttempts || 0} · screenshot key: ${i.screenshotKeyAttempts || 0} · drag-drop: ${i.dropAttempts || 0} · tamper: ${i.tamperDetected || 0}</p>
    ${i.flagged ? `<div class="integrity-warning">⚠ This attempt was flagged for review. These are heuristic signals only (tab switches, unusually fast answers, blocked paste/copy/drag-drop, screenshot-key presses, and code changed without typing), not proof of misconduct, and your score still stands. Screenshots by other means leave no trace.</div>` : `<div class="integrity-ok">No integrity flags were raised during this attempt.</div>`}
    <div class="small-actions" style="margin-top:16px"><button class="primary-btn" onclick="closeQuizResults('matchesPanel')">See my matches</button><button class="secondary-btn" onclick="closeQuizResults()">Done</button></div>`;
  quizState.finished = true;
  await loadAssessments();
}
function closeQuizSilently() {
  if (quizState) clearInterval(quizState.timer);
  detachQuizIntegrityListeners();
  document.getElementById("assessmentModal").classList.add("hidden");
  clearQuizWatermark();
  quizState = null;
}
async function closeQuizResults(goto) {
  closeQuizSilently();
  await Promise.all([loadAssessments(), loadWallet()]);
  renderOverview();
  renderSkillsPanel();
  if (goto) showPanel(goto);
  else showPanel("assessmentsPanel", { scroll: false });
}
// Closing the test window only PAUSES it: nothing is submitted, no result is saved and no cooldown starts.
// The timer keeps running on the server, so the test can be resumed until time runs out.
async function cancelQuiz() {
  if (!quizState) { document.getElementById("assessmentModal").classList.add("hidden"); return; }
  if (quizState.finished) { closeQuizResults(); return; }
  closeQuizSilently();
  await loadAssessments();
  showPanel("assessmentsPanel", { scroll: false });
  toast("Test paused — no result was saved. Resume it from this page before the timer runs out.");
}
// Throwing a test away is a deliberate choice: it records no result and no cooldown.
async function discardAssessment(id) {
  if (!window.confirm("Discard this test? No result will be saved, and you can start a new one right away.")) return;
  await api(`/api/assessments/${encodeURIComponent(id)}/abandon`, { method: "POST" });
  await loadAssessments();
  renderAssessmentsPanel();
  toast("Test discarded. No result was saved.");
}
