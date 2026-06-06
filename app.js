// STEP 1: Paste your published Google Sheet CSV link here.
// It should look similar to:
// https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=0&single=true&output=csv
const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTsTcIGXkFcFaiRPUypDYxyxBSSEU3eqp0VuSmqxQJdG-JhT7NQAHE4BNRhJPDglkBTpN9CTGxUTHNW/pub?gid=0&single=true&output=csv";

// Your expected Google Sheet column names.
const COLS = {
  id: "ID number",
  lemma: "Italian lemma",
  meaning: "English meaning",
  pos: "Part of speech",
  cefr: "CEFR estimate",
  italianExample: "Italian example sentence",
  englishExample: "English translation of example sentence",
  source: "Source category",
  notes: "Original notes"
};

const CACHE_NAME = "italian-vocab-data-v1";

const state = {
  rows: [],
  filtered: [],
  deferredPrompt: null
};

const $ = (selector) => document.querySelector(selector);

const els = {
  status: $("#statusText"),
  wordCount: $("#wordCount"),
  exampleCount: $("#exampleCount"),
  sourceStatus: $("#sourceStatus"),
  search: $("#searchInput"),
  cefr: $("#cefrSelect"),
  pos: $("#posSelect"),
  reload: $("#reloadBtn"),
  message: $("#messageArea"),
  list: $("#wordList"),
  dialog: $("#wordDialog"),
  closeDialog: $("#closeDialogBtn"),
  detail: $("#wordDetail"),
  install: $("#installBtn")
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showMessage(text, type = "warning") {
  els.message.innerHTML = `<div class="${type}">${escapeHtml(text)}</div>`;
}

function clearMessage() {
  els.message.innerHTML = "";
}

// Robust enough for quoted fields, commas, and newlines.
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(field);
      field = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function csvToObjects(csvText) {
  const rows = parseCSV(csvText);
  if (!rows.length) return [];

  const headers = rows[0].map((h) => h.trim());

  return rows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((header, index) => {
      obj[header] = (row[index] ?? "").trim();
    });
    return obj;
  }).filter((row) => row[COLS.lemma]);
}

async function saveCsvToCache(csvText) {
  if (!("caches" in window)) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(
    SHEET_CSV_URL,
    new Response(csvText, { headers: { "Content-Type": "text/csv" } })
  );
}

async function loadCsvFromCache() {
  if (!("caches" in window)) return null;
  const cache = await caches.open(CACHE_NAME);
  const response = await cache.match(SHEET_CSV_URL);
  return response ? response.text() : null;
}

async function fetchSheetCsv() {
  if (!SHEET_CSV_URL || SHEET_CSV_URL.includes("PASTE_YOUR")) {
    throw new Error("You still need to paste your published Google Sheet CSV URL into app.js.");
  }

  const response = await fetch(SHEET_CSV_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Could not load Google Sheet CSV. HTTP ${response.status}`);
  }

  return response.text();
}

async function loadData({ forceNetwork = false } = {}) {
  clearMessage();

  try {
    const csvText = await fetchSheetCsv();
    await saveCsvToCache(csvText);

    state.rows = csvToObjects(csvText);
    els.sourceStatus.textContent = "Live";
    els.status.textContent = `Loaded ${state.rows.length} rows from Google Sheets.`;
    showMessage("Loaded the latest data from Google Sheets.", "success");
  } catch (error) {
    console.error(error);
    const cachedCsv = await loadCsvFromCache();

    if (cachedCsv) {
      state.rows = csvToObjects(cachedCsv);
      els.sourceStatus.textContent = "Cached";
      els.status.textContent = "Using cached data.";
      showMessage("Could not reach Google Sheets, so the app is using the last cached copy.");
    } else {
      state.rows = [];
      els.sourceStatus.textContent = "Missing";
      els.status.textContent = "No data loaded.";
      showMessage(error.message);
    }
  }

  updateMetrics();
  buildPosFilter();
  applyFilters();
}

function updateMetrics() {
  els.wordCount.textContent = state.rows.length;
  const examples = state.rows.filter((row) => row[COLS.italianExample]).length;
  els.exampleCount.textContent = examples;
}

function buildPosFilter() {
  const current = els.pos.value;
  const values = [...new Set(state.rows.map((r) => r[COLS.pos]).filter(Boolean))].sort();

  els.pos.innerHTML = `<option value="">All</option>` +
    values.map((value) => `<option>${escapeHtml(value)}</option>`).join("");

  if (values.includes(current)) els.pos.value = current;
}

function applyFilters() {
  const q = els.search.value.trim().toLowerCase();
  const cefr = els.cefr.value;
  const pos = els.pos.value;

  state.filtered = state.rows.filter((row) => {
    const haystack = [
      row[COLS.lemma],
      row[COLS.meaning],
      row[COLS.italianExample],
      row[COLS.englishExample]
    ].join(" ").toLowerCase();

    if (q && !haystack.includes(q)) return false;
    if (cefr && row[COLS.cefr] !== cefr) return false;
    if (pos && row[COLS.pos] !== pos) return false;
    return true;
  });

  renderList();
}

function renderList() {
  const rows = state.filtered.slice(0, 200);

  if (!rows.length) {
    els.list.innerHTML = `<div class="card muted">No words found.</div>`;
    return;
  }

  els.list.innerHTML = rows.map((row, index) => `
    <article class="word-card">
      <div class="word-title">
        <h2>${escapeHtml(row[COLS.lemma])}</h2>
        <span class="badge">${escapeHtml(row[COLS.cefr] || "—")}</span>
      </div>
      <div class="meaning">${escapeHtml(row[COLS.meaning] || "")}</div>
      <div class="muted">${escapeHtml(row[COLS.pos] || "")}</div>
      ${row[COLS.italianExample] ? `<div class="example">${escapeHtml(row[COLS.italianExample])}</div>` : ""}
      <button data-index="${index}" class="open-word">Open</button>
    </article>
  `).join("");

  if (state.filtered.length > 200) {
    els.list.insertAdjacentHTML(
      "beforeend",
      `<div class="card muted">Showing first 200 of ${state.filtered.length} matches. Use search/filter to narrow results.</div>`
    );
  }
}

function openWord(index) {
  const row = state.filtered[index];

  els.detail.innerHTML = `
    <h2>${escapeHtml(row[COLS.lemma])} <span class="badge">${escapeHtml(row[COLS.cefr] || "—")}</span></h2>
    <div class="kv"><strong>Meaning</strong><span>${escapeHtml(row[COLS.meaning] || "")}</span></div>
    <div class="kv"><strong>Part of speech</strong><span>${escapeHtml(row[COLS.pos] || "")}</span></div>
    <div class="kv"><strong>ID</strong><span>${escapeHtml(row[COLS.id] || "")}</span></div>
    <h3>Example</h3>
    <div class="example">
      <strong>${escapeHtml(row[COLS.italianExample] || "No Italian example")}</strong><br>
      <span>${escapeHtml(row[COLS.englishExample] || "")}</span>
    </div>
    ${row[COLS.notes] ? `<h3>Notes</h3><p class="muted">${escapeHtml(row[COLS.notes])}</p>` : ""}
  `;

  els.dialog.showModal();
}

function registerInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    els.install.classList.remove("hidden");
  });

  els.install.addEventListener("click", async () => {
    if (!state.deferredPrompt) return;
    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    els.install.classList.add("hidden");
  });
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("./sw.js");
  } catch (error) {
    console.warn("Service worker registration failed:", error);
  }
}

function registerEvents() {
  els.reload.addEventListener("click", () => loadData({ forceNetwork: true }));
  els.search.addEventListener("input", applyFilters);
  els.cefr.addEventListener("change", applyFilters);
  els.pos.addEventListener("change", applyFilters);

  els.list.addEventListener("click", (event) => {
    const button = event.target.closest(".open-word");
    if (button) openWord(Number(button.dataset.index));
  });

  els.closeDialog.addEventListener("click", () => els.dialog.close());
}

async function start() {
  registerEvents();
  registerInstallPrompt();
  await registerServiceWorker();
  await loadData();
}

start();
