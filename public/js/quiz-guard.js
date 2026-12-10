/* Anti-cheat helpers for the assessment modal. They only RECORD signals; the server decides what counts. */
// Watermark shown behind the quiz content: the taker's name, email and a
// timestamp, tiled faintly across the card. This can't stop a screenshot
// (nothing running in a browser can), but it means a screenshot that does
// leak is traceable to whoever took it.
function escapeSvgText(value = "") {
  return String(value).replace(
    /[&<>]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c],
  );
}
function applyQuizWatermark(user) {
  const el = document.getElementById("quizWatermark");
  if (!el || !user) return;
  const stamp = `${user.name} · ${user.email} · ${new Date().toLocaleString()}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="150">
    <text x="10" y="85" transform="rotate(-28 170 75)" font-family="Arial, sans-serif" font-size="13" fill="rgba(37,32,42,0.09)">${escapeSvgText(stamp)}</text>
  </svg>`;
  el.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
function clearQuizWatermark() {
  const el = document.getElementById("quizWatermark");
  if (el) el.style.backgroundImage = "";
}

function attachQuizIntegrityListeners() {
  document.addEventListener("visibilitychange", handleQuizVisibilityChange);
  document.addEventListener("keydown", handleQuizKeydown);
  const modal = document.getElementById("assessmentModal");
  modal.addEventListener("paste", blockQuizClipboard, true);
  modal.addEventListener("copy", blockQuizClipboard, true);
  modal.addEventListener("contextmenu", blockQuizContextMenu, true);
  modal.addEventListener("dragover", blockQuizDrag, true);
  modal.addEventListener("drop", blockQuizDrag, true);
}
function detachQuizIntegrityListeners() {
  document.removeEventListener("visibilitychange", handleQuizVisibilityChange);
  document.removeEventListener("keydown", handleQuizKeydown);
  const modal = document.getElementById("assessmentModal");
  modal.removeEventListener("paste", blockQuizClipboard, true);
  modal.removeEventListener("copy", blockQuizClipboard, true);
  modal.removeEventListener("contextmenu", blockQuizContextMenu, true);
  modal.removeEventListener("dragover", blockQuizDrag, true);
  modal.removeEventListener("drop", blockQuizDrag, true);
}
function handleQuizVisibilityChange() {
  if (document.hidden && quizState) {
    quizState.flags.tabSwitches += 1;
  }
}
// Best-effort only: on some Windows/browser combinations, pressing the
// literal PrintScreen key fires a keydown the page can see — but only
// after the OS has already copied the screen. There is nothing to
// preventDefault; this only logs that it happened. It never fires for
// Snipping Tool/Win+Shift+S, Mac shortcuts, mobile screenshots, or a
// second device's camera, because the page never sees those at all.
function handleQuizKeydown(e) {
  if (e.key === "PrintScreen" && quizState) {
    quizState.flags.screenshotKeyAttempts += 1;
    toast(
      "A screenshot key press was detected and noted (this can't block the capture itself).",
    );
  }
}
function blockQuizClipboard(e) {
  e.preventDefault();
  if (quizState) {
    if (e.type === "paste") quizState.flags.pasteAttempts += 1;
    else if (e.type === "copy") quizState.flags.copyAttempts += 1;
  }
  toast(
    e.type === "paste"
      ? "Pasting into the assessment is disabled — this attempt has been noted."
      : "Copying from the assessment is disabled — this attempt has been noted.",
  );
}
// dragover must also be prevented, or the browser won't allow drop to be
// blocked at all. Dragging text in from another window/app bypasses the
// clipboard entirely (no copy/paste events fire), so it needed its own
// listener separate from blockQuizClipboard.
function blockQuizDrag(e) {
  e.preventDefault();
  if (e.type === "drop" && quizState) {
    quizState.flags.dropAttempts += 1;
    toast(
      "Dragging content into the assessment is disabled — this attempt has been noted.",
    );
  }
}
function blockQuizContextMenu(e) {
  e.preventDefault();
}
