/* Shared constants and helpers (loaded first). */
const SKILLS = [
  [
    "Programming",
    "💻",
    ["Python", "JavaScript", "C++", "Java", "HTML/CSS", "SQL"],
  ],
  ["Design", "🎨", ["UI/UX Design", "Figma", "Photoshop", "Graphic Design"]],
  [
    "Languages",
    "🌎",
    ["Spoken English", "German", "Spanish", "French", "Japanese"],
  ],
  [
    "Photography",
    "📷",
    ["Photography", "Photo Editing", "Portrait Photography"],
  ],
  ["Cooking", "🍳", ["Cooking", "Baking", "Desserts", "Bangla Cuisine"]],
  ["Music", "🎸", ["Guitar", "Piano", "Singing", "Music Theory"]],
].flatMap((x) => x[2].map((s) => ({ name: s, category: x[0], icon: x[1] })));

const LANGUAGES = [
  "JavaScript",
  "Python",
  "Java",
  "C++",
  "C",
  "HTML",
  "CSS",
];

// Official logos from Devicon (https://devicon.dev), loaded via jsDelivr.
// Pinned to a version so the icons never change unexpectedly. To avoid
// the CDN, download the SVGs into a local folder and point this at it.
const DEVICON_BASE =
  "https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons";

// Icon shown on each language's picker chip in the Coder's Challenge
// card. Falls back to a 💻 emoji for any language missing an entry
// here, or if an image fails to load.
const LANGUAGE_META = {
  JavaScript: { icon: `${DEVICON_BASE}/javascript/javascript-original.svg` },
  Python: { icon: `${DEVICON_BASE}/python/python-original.svg` },
  Java: { icon: `${DEVICON_BASE}/java/java-original.svg` },
  "C++": { icon: `${DEVICON_BASE}/cplusplus/cplusplus-original.svg` },
  C: { icon: `${DEVICON_BASE}/c/c-original.svg` },
  HTML: { icon: `${DEVICON_BASE}/html5/html5-original.svg` },
  CSS: { icon: `${DEVICON_BASE}/css3/css3-original.svg` },
};


function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
}
function initials(name = "") {
  return String(name).split(/\s+/).filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase() || "?";
}
let toastTimer = null;
function toast(message) {
  const t = document.getElementById("toast");
  t.textContent = message;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}
