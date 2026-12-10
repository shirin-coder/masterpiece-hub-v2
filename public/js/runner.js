/* Code runner and Code Lab (unchanged from the original project). */
/* ---------------------------------------------------------------------
   Code runner — used by the Code Lab panel and by the Run button inside
   "write your own code" quiz questions.

   What runs where:
   - JavaScript: in a throw-away Web Worker (no DOM / storage access,
     killed after a timeout so an infinite loop can't freeze the page).
   - Python: in the browser via Pyodide (WebAssembly CPython), in its own
     Web Worker. The first run downloads ~10 MB from the jsDelivr CDN;
     the browser caches it afterwards.
   - HTML / CSS: rendered in a sandboxed iframe (scripts allowed, but no
     access to this site's storage or cookies).
   - Java / C / C++: these must be compiled, which a static page cannot
     do. They run only if `pistonUrl` points at a Piston server
     (https://github.com/engineer-man/piston). The free public Piston API
     was closed to the public on 15 Feb 2026, so you need to self-host
     one. Leave it empty and the Lab simply explains that these languages
     can't be run yet.
--------------------------------------------------------------------- */
const RUNNER_CONFIG = {
  pistonUrl: "", // e.g. "https://piston.your-domain.com" (no trailing slash)
  pyodideBase: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/",
  jsTimeoutMs: 4000,
  pyTimeoutMs: 15000,
  maxOutputChars: 8000,
};

const PISTON_LANG = {
  Java: { language: "java", file: "Main.java" },
  "C++": { language: "c++", file: "main.cpp" },
  C: { language: "c", file: "main.c" },
};

// Shown next to the quiz Run button (only for languages the browser runs).
const RUN_TIPS = {
  JavaScript: "Tip: call your function with console.log(...) to see its result.",
  Python: "Tip: call your function with print(...) to see its result.",
  HTML: "Shows a live preview of your HTML.",
  CSS: "Shows your CSS applied to a sample card inside a container.",
};
const RUN_EMPTY_HINTS = {
  JavaScript:
    "(no output) Add a line like console.log(yourFunction(...)) to see a result.",
  Python: "(no output) Add a line like print(your_function(...)) to see a result.",
};

// ----- JavaScript worker (stringified, so it needs no escaping) -----
function jsWorkerMain() {
  const out = [];
  const fmt = (v) => {
    if (typeof v === "string") return v;
    if (typeof v === "function") return String(v);
    if (v instanceof Error) return v.name + ": " + v.message;
    if (typeof v !== "object" || v === null) return String(v);
    try {
      const s = JSON.stringify(v, (k, x) =>
        typeof x === "bigint" ? x + "n" : x,
      );
      return s === undefined ? String(v) : s;
    } catch (err) {
      return String(v);
    }
  };
  ["log", "info", "debug", "warn", "error"].forEach((m) => {
    console[m] = (...args) => {
      const line = args.map(fmt).join(" ");
      out.push(
        m === "warn" || m === "error" ? m.toUpperCase() + ": " + line : line,
      );
    };
  });
  self.onmessage = async (e) => {
    const AsyncFunction = Object.getPrototypeOf(
      async function () {},
    ).constructor;
    try {
      await new AsyncFunction(e.data)();
      self.postMessage({ output: out.join("\n") });
    } catch (err) {
      const text = err && err.name ? err.name + ": " + err.message : String(err);
      self.postMessage({ output: out.join("\n"), error: text });
    }
  };
}
const JS_WORKER_SOURCE = `(${jsWorkerMain.toString()})();`;

function runJavaScript(code) {
  return new Promise((resolve) => {
    let worker;
    try {
      const blob = new Blob([JS_WORKER_SOURCE], {
        type: "application/javascript",
      });
      worker = new Worker(URL.createObjectURL(blob));
    } catch (e) {
      resolve({ error: "This browser can't start the code runner." });
      return;
    }
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({
        error: `Timed out after ${RUNNER_CONFIG.jsTimeoutMs / 1000} seconds — check for an infinite loop.`,
      });
    }, RUNNER_CONFIG.jsTimeoutMs);
    worker.onmessage = (e) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      worker.terminate();
      resolve({ error: e.message || "The code could not run." });
    };
    worker.postMessage(code);
  });
}

// ----- Python (Pyodide) worker -----
function pyWorkerMain(indexURL) {
  importScripts(indexURL + "pyodide.js");
  let pyodide = null;
  let buf = [];
  const ready = (async () => {
    pyodide = await loadPyodide({ indexURL });
    pyodide.setStdout({ batched: (s) => buf.push(s) });
    pyodide.setStderr({ batched: (s) => buf.push(s) });
  })();
  ready.then(
    () => self.postMessage({ type: "ready" }),
    (err) =>
      self.postMessage({
        type: "loadError",
        message: String((err && err.message) || err),
      }),
  );
  self.onmessage = async (e) => {
    try {
      await ready;
      buf = [];
      const globals = pyodide.globals.get("dict")();
      try {
        pyodide.runPython(e.data.code, { globals });
      } finally {
        globals.destroy();
      }
      self.postMessage({ type: "result", output: buf.join("\n") });
    } catch (err) {
      const lines = String((err && err.message) || err)
        .trim()
        .split("\n");
      self.postMessage({
        type: "result",
        output: buf.join("\n"),
        error: lines.slice(-6).join("\n"),
      });
    }
  };
}

const pyState = { worker: null, ready: null, pending: null };
function resetPython() {
  if (pyState.worker) pyState.worker.terminate();
  pyState.worker = null;
  pyState.ready = null;
  pyState.pending = null;
}
function ensurePython() {
  if (pyState.ready) return pyState.ready;
  pyState.ready = new Promise((resolve, reject) => {
    let worker;
    try {
      const source = `(${pyWorkerMain.toString()})(${JSON.stringify(RUNNER_CONFIG.pyodideBase)});`;
      const blob = new Blob([source], { type: "application/javascript" });
      worker = new Worker(URL.createObjectURL(blob));
    } catch (e) {
      pyState.ready = null;
      reject(new Error("This browser can't start the Python runtime."));
      return;
    }
    pyState.worker = worker;
    const loadTimer = setTimeout(() => {
      resetPython();
      reject(
        new Error(
          "Python took too long to load. Check your internet connection and try again.",
        ),
      );
    }, 90000);
    worker.onmessage = (e) => {
      const d = e.data;
      if (d.type === "ready") {
        clearTimeout(loadTimer);
        resolve();
      } else if (d.type === "loadError") {
        clearTimeout(loadTimer);
        resetPython();
        reject(
          new Error(
            "Could not load the Python runtime. Check your internet connection and try again.",
          ),
        );
      } else if (d.type === "result" && pyState.pending) {
        const done = pyState.pending;
        pyState.pending = null;
        done(d);
      }
    };
    worker.onerror = () => {
      clearTimeout(loadTimer);
      resetPython();
      reject(new Error("The Python runtime failed to start."));
    };
  });
  return pyState.ready;
}
async function runPython(code, onStatus) {
  try {
    if (!pyState.ready && onStatus)
      onStatus("Loading Python… the first run downloads about 10 MB.");
    await ensurePython();
  } catch (e) {
    return { error: e.message };
  }
  if (onStatus) onStatus("Running…");
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resetPython();
      resolve({
        error: `Timed out after ${RUNNER_CONFIG.pyTimeoutMs / 1000} seconds — check for an infinite loop. (Python reloads on the next run.)`,
      });
    }, RUNNER_CONFIG.pyTimeoutMs);
    pyState.pending = (d) => {
      clearTimeout(timer);
      resolve({ output: d.output, error: d.error });
    };
    pyState.worker.postMessage({ code });
  });
}

// ----- Java / C / C++ via an optional Piston server -----
async function runWithPiston(language, code) {
  const base = (RUNNER_CONFIG.pistonUrl || "").replace(/\/+$/, "");
  if (!base) {
    return {
      error: `Running ${language} isn't available on this site yet — it needs a compile server. JavaScript, Python, HTML and CSS run right here in your browser.`,
    };
  }
  const cfg = PISTON_LANG[language];
  try {
    const res = await fetch(`${base}/api/v2/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language: cfg.language,
        version: "*",
        files: [{ name: cfg.file, content: code }],
        compile_timeout: 10000,
        run_timeout: 5000,
      }),
    });
    if (!res.ok) throw new Error("the server answered " + res.status);
    const data = await res.json();
    if (data.compile && data.compile.code) {
      return {
        output: "",
        error: (data.compile.output || data.compile.stderr || "Compilation failed.").trim(),
      };
    }
    const run = data.run || {};
    const stderr = (run.stderr || "").trim();
    return {
      output: run.stdout || "",
      error: stderr || (run.code ? "Exited with code " + run.code : ""),
    };
  } catch (e) {
    return { error: "Could not reach the compile server: " + e.message };
  }
}

// ----- HTML / CSS preview -----
const CSS_SAMPLE_BODY =
  '<div class="container"><div class="card box"><h2 id="header">Card title</h2><p>Some text inside the card.</p><button>Button</button></div></div>';
function buildPreviewDoc(language, code) {
  if (language === "CSS") {
    return (
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      "<style>body{font-family:Arial,sans-serif;margin:12px}.container{min-height:140px}</style>" +
      "<style>" +
      code +
      "</style></head><body>" +
      CSS_SAMPLE_BODY +
      "</body></html>"
    );
  }
  return code;
}

// ----- Showing results -----
function clipOutput(text) {
  const max = RUNNER_CONFIG.maxOutputChars;
  return text.length > max ? text.slice(0, max) + "\n… (output cut off)" : text;
}
function showRunResult(outEl, r) {
  outEl.className = "run-output";
  outEl.textContent = "";
  const add = (cls, text) => {
    const pre = document.createElement("pre");
    pre.className = cls;
    pre.textContent = text;
    outEl.appendChild(pre);
  };
  if (r.status) {
    add("run-status", r.status);
    return;
  }
  if (r.output) add("run-text", clipOutput(r.output));
  if (r.error) add("run-err", clipOutput(r.error));
  if (!r.output && !r.error) add("run-status", r.empty || "(no output)");
}
async function runInto(outEl, language, code, emptyHint) {
  if (!outEl) return;
  if (language === "HTML" || language === "CSS") {
    outEl.className = "run-output has-preview";
    outEl.textContent = "";
    const frame = document.createElement("iframe");
    frame.className = "run-preview";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.title = language + " preview";
    frame.srcdoc = buildPreviewDoc(language, code);
    outEl.appendChild(frame);
    return;
  }
  showRunResult(outEl, { status: "Running…" });
  let result;
  if (language === "JavaScript") result = await runJavaScript(code);
  else if (language === "Python")
    result = await runPython(code, (status) => showRunResult(outEl, { status }));
  else result = await runWithPiston(language, code);
  showRunResult(outEl, { ...result, empty: emptyHint });
}
async function runFromButton(btn, outEl, language, getCode, emptyHint) {
  if (btn.disabled) return;
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Running…";
  try {
    await runInto(outEl, language, getCode(), emptyHint);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

/* ---------------------------------------------------------------------
   Code Lab — a free-form editor where learners can write code in any
   supported language, run it and see the output.
--------------------------------------------------------------------- */
const LAB_LANGUAGES = [
  "JavaScript",
  "Python",
  "HTML",
  "CSS",
  "Java",
  "C++",
  "C",
];
const LAB_STARTERS = {
  JavaScript:
    '// Write JavaScript here, then press Run\nfunction greet(name) {\n  return "Hello, " + name + "!";\n}\n\nconsole.log(greet("Masterpiece"));\n',
  Python:
    '# Write Python here, then press Run\ndef greet(name):\n    return f"Hello, {name}!"\n\nprint(greet("Masterpiece"))\n',
  HTML: "<!DOCTYPE html>\n<html>\n  <body>\n    <h1>Hello, Masterpiece!</h1>\n    <button onclick=\"this.textContent = 'Clicked!'\">Click me</button>\n  </body>\n</html>\n",
  CSS: ".card {\n  background: white;\n  padding: 16px;\n  border-radius: 8px;\n  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);\n}\n\n.container {\n  display: flex;\n  justify-content: center;\n  align-items: center;\n}\n",
  Java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello, Masterpiece!");\n  }\n}\n',
  "C++":
    '#include <iostream>\nusing namespace std;\n\nint main() {\n  cout << "Hello, Masterpiece!" << endl;\n  return 0;\n}\n',
  C: '#include <stdio.h>\n\nint main() {\n  printf("Hello, Masterpiece!\\n");\n  return 0;\n}\n',
};
const LAB_NOTES = {
  JavaScript:
    "Runs in your browser in a sandboxed worker. console.log output appears below, and the run stops after 4 seconds.",
  Python:
    "Runs in your browser using Pyodide. The first run downloads about 10 MB, then it's cached. input() isn't supported.",
  HTML: "Shows a live preview in a sandboxed frame. Scripts on the page can run, but they can't touch this site.",
  CSS: "Your CSS is applied to a sample card inside a container, so you can see what it does.",
  Java: "Java has to be compiled, so it only runs when a compile server is connected to this site. You can still write and practise your code here.",
  "C++":
    "C++ has to be compiled, so it only runs when a compile server is connected to this site. You can still write and practise your code here.",
  C: "C has to be compiled, so it only runs when a compile server is connected to this site. You can still write and practise your code here.",
};

// Code is kept per language for the whole session, so switching tabs or
// re-rendering the dashboard never loses what someone has typed.
const labState = { language: "JavaScript", codes: {} };
function labCode(lang) {
  return lang in labState.codes ? labState.codes[lang] : LAB_STARTERS[lang];
}

function renderPlayground() {
  const el = document.getElementById("playgroundPanel");
  if (!el) return;
  const lang = labState.language;
  el.innerHTML = `
    <div class="panel-title"><div><p class="section-label">CODE LAB</p><h2>Write code, run it, see the output</h2></div></div>
    <div class="profile-box" style="padding:22px">
      <div class="lab-tabs">${LAB_LANGUAGES.map((l) => {
        const meta = LANGUAGE_META[l] || {};
        return `<button type="button" class="lab-tab ${l === lang ? "selected" : ""}" data-lab-lang="${escapeHTML(l)}">${meta.icon ? `<img src="${meta.icon}" alt="" onerror="this.remove()">` : ""}${escapeHTML(l)}</button>`;
      }).join("")}</div>
      <textarea id="labEditor" class="code-editor lab-editor" spellcheck="false" aria-label="${escapeHTML(lang)} code editor">${escapeHTML(labCode(lang))}</textarea>
      <div class="run-row">
        <button class="primary-btn" id="labRunBtn" type="button">▶ Run</button>
        <button class="small-btn" id="labResetBtn" type="button">Reset</button>
        <span class="muted" style="font-size:11px">Ctrl/⌘ + Enter to run · Tab inserts two spaces</span>
      </div>
      <div class="run-output hidden" id="labOutput"></div>
      <p class="muted" style="font-size:11px;margin-top:6px">${escapeHTML(LAB_NOTES[lang])}</p>
    </div>`;
}
function runLab() {
  const btn = document.getElementById("labRunBtn");
  const editor = document.getElementById("labEditor");
  if (!btn || !editor) return;
  runFromButton(
    btn,
    document.getElementById("labOutput"),
    labState.language,
    () => editor.value,
    RUN_EMPTY_HINTS[labState.language],
  );
}
(function wirePlayground() {
  const panel = document.getElementById("playgroundPanel");
  if (!panel) return;
  panel.addEventListener("click", (e) => {
    const tab = e.target.closest(".lab-tab");
    if (tab) {
      labState.language = tab.dataset.labLang;
      renderPlayground();
      return;
    }
    if (e.target.closest("#labRunBtn")) runLab();
    else if (e.target.closest("#labResetBtn")) {
      delete labState.codes[labState.language];
      renderPlayground();
    }
  });
  panel.addEventListener("input", (e) => {
    if (e.target.id === "labEditor")
      labState.codes[labState.language] = e.target.value;
  });
  panel.addEventListener("keydown", (e) => {
    if (e.target.id !== "labEditor") return;
    if (e.key === "Tab") {
      e.preventDefault();
      const ed = e.target;
      ed.setRangeText("  ", ed.selectionStart, ed.selectionEnd, "end");
      labState.codes[labState.language] = ed.value;
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      runLab();
    }
  });
})();
