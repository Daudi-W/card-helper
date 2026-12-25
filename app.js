let DATA = null;

const QUICK_TERMS = ["7-11", "全聯", "蝦皮", "麥當勞", "LINE Pay", "加油", "日本", "保費"];

function getCycleKey(closingDay, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (closingDay <= 1) return `${y}-${String(m).padStart(2, "0")}`;
  // 若今天已過結帳日，屬於下一期帳單
  if (d > closingDay) {
    const nextM = m === 12 ? 1 : m + 1;
    const nextY = m === 12 ? y + 1 : y;
    return `${nextY}-${String(nextM).padStart(2, "0")}`;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}

function nextResetLabel(closingDay, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (closingDay <= 1) {
    const nm = m === 12 ? 1 : m + 1;
    return `${nm}/1`;
  }
  // 結帳日隔天歸零
  let targetY = y;
  let targetM = m;
  if (d > closingDay) {
    targetM = m === 12 ? 1 : m + 1;
    if (m === 12) targetY += 1;
  }
  const lastDay = new Date(targetY, targetM, 0).getDate();
  const actualClosing = Math.min(closingDay, lastDay);
  const resetDate = new Date(targetY, targetM - 1, actualClosing + 1);
  return `${resetDate.getMonth() + 1}/${resetDate.getDate()}`;
}

const savedClosingDay = Math.max(1, Math.min(31, Number(localStorage.getItem("dawhoClosingDay")) || 1));
const currentCycle = getCycleKey(savedClosingDay);
const savedCapCycle = localStorage.getItem("dawhoCappedCycle");
const initialDawhoCapped = localStorage.getItem("dawhoCapped") === "1" && savedCapCycle === currentCycle;
if (localStorage.getItem("dawhoCapped") === "1" && savedCapCycle !== currentCycle) {
  localStorage.setItem("dawhoCapped", "0");
}

const state = {
  query: "",
  category: "all",
  closingDay: savedClosingDay,
  dawhoCapped: initialDawhoCapped,
  isHoliday: (() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem("holidayDate") === todayKey) {
      return localStorage.getItem("isHoliday") === "1";
    }
    const day = new Date().getDay();
    return day === 0 || day === 6;
  })()
};

const els = {
  search: document.getElementById("searchInput"),
  clear: document.getElementById("clearBtn"),
  quickChips: document.getElementById("quickChips"),
  dawhoCap: document.getElementById("dawhoCapToggle"),
  dawhoCapLabel: document.getElementById("dawhoCapLabel"),
  holiday: document.getElementById("holidayToggle"),
  holidayLabel: document.getElementById("holidayLabel"),
  catBar: document.getElementById("categoryBar"),
  results: document.getElementById("results"),
  updatedNote: document.getElementById("updatedNote"),
  resetNote: document.getElementById("resetNote"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closingDaySelect: document.getElementById("closingDaySelect"),
  rulesBody: document.getElementById("rulesBody")
};

function effectiveRate(opt) {
  if (opt.excluded) return -1;
  if (opt.holidayOnly && !state.isHoliday) return -0.5;
  if (opt.card === "dawho" && state.dawhoCapped && typeof opt.rateWhenDawhoCapped === "number") {
    return opt.rateWhenDawhoCapped;
  }
  return opt.rate;
}

function formatRate(opt) {
  if (opt.excluded) return "排除";
  return `${effectiveRate(opt)}%`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderQuickChips() {
  const q = state.query.trim().toLowerCase();
  els.quickChips.innerHTML = QUICK_TERMS.map(
    (term) =>
      `<button class="quick-chip ${q === term.toLowerCase() ? "active" : ""}" type="button" data-quick="${escapeHtml(term)}">${escapeHtml(term)}</button>`
  ).join("");
}

function renderToggles() {
  els.dawhoCap.classList.toggle("active", state.dawhoCapped);
  els.dawhoCap.setAttribute("aria-pressed", String(state.dawhoCapped));
  els.dawhoCapLabel.textContent = state.dawhoCapped
    ? "大戶已滿（降 1%/2%）"
    : "大戶 $16,000 額度內";

  els.holiday.classList.toggle("active", state.isHoliday);
  els.holiday.setAttribute("aria-pressed", String(state.isHoliday));
  els.holidayLabel.textContent = state.isHoliday ? "假日（含假日刷 2%）" : "平日";

  els.resetNote.textContent = `大戶下次自動歸零：${nextResetLabel(state.closingDay)}`;
}

function renderCategories() {
  els.catBar.innerHTML = DATA.categories
    .map(
      (c) =>
        `<button class="cat-btn ${state.category === c.id ? "active" : ""}" type="button" data-cat="${c.id}">${escapeHtml(c.label)}</button>`
    )
    .join("");
}

function renderScenarioCard(scenario) {
  const sorted = [...scenario.options]
    .filter((opt) => !(opt.holidayOnly && !state.isHoliday))
    .sort((a, b) => effectiveRate(b) - effectiveRate(a));

  const topRate = sorted.length > 0 ? effectiveRate(sorted[0]) : -1;

  const rowsHtml = sorted
    .map((opt) => {
      const cardInfo = DATA.cards[opt.card];
      const rate = effectiveRate(opt);
      const isBest = !opt.excluded && rate > 0 && rate === topRate;
      const rowCls = opt.excluded ? "excluded" : isBest ? "best" : "";
      const noteText =
        opt.card === "dawho" && state.dawhoCapped && typeof opt.rateWhenDawhoCapped === "number"
          ? `已達月加碼上限，降回基本 ${opt.rateWhenDawhoCapped}% 無上限`
          : opt.note;

      return `
        <div class="option-row ${rowCls}">
          <div class="rate-box">
            <span class="rate-num">${escapeHtml(formatRate(opt))}</span>
            ${isBest ? '<span class="best-tag">最推</span>' : ""}
          </div>
          <div class="opt-main">
            <div class="opt-top">
              <span class="card-pill" style="color:${cardInfo.color};background:${cardInfo.bg};">${escapeHtml(cardInfo.short)}</span>
              <span class="plan-pill">${escapeHtml(opt.plan)}</span>
              <span class="pay-method">${escapeHtml(opt.payMethod)}</span>
            </div>
            <p class="opt-note">${escapeHtml(noteText)}</p>
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <section class="scenario-card">
      <div class="scenario-head">
        <h2 class="scenario-title">${escapeHtml(scenario.name)}</h2>
      </div>
      <div class="option-list">${rowsHtml}</div>
    </section>
  `;
}

function matchesQuery(scenario, q) {
  if (!q) return true;
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [
    scenario.name,
    ...(scenario.keywords || []),
    ...scenario.options.map((o) => `${o.plan} ${o.payMethod} ${o.note} ${DATA.cards[o.card].name}`)
  ]
    .join(" ")
    .toLowerCase();
  return tokens.every((t) => haystack.includes(t));
}

function renderResults() {
  const q = state.query.trim();
  const list = DATA.scenarios.filter((s) => {
    const catOk = q ? true : state.category === "all" || s.category === state.category;
    return catOk && matchesQuery(s, q);
  });

  if (list.length === 0) {
    els.results.innerHTML = `
      <div class="fallback-banner">找不到「${escapeHtml(q)}」的專屬加碼通路，改顯示一般消費通用建議：</div>
      ${renderScenarioCard(DATA.fallbackGeneral)}
    `;
    return;
  }

  els.results.innerHTML = list.map(renderScenarioCard).join("");
}

function renderRulesModal() {
  els.closingDaySelect.innerHTML = Array.from({ length: 31 }, (_, i) => i + 1)
    .map((d) => `<option value="${d}" ${d === state.closingDay ? "selected" : ""}>每月 ${d} 日</option>`)
    .join("");

  const cardsHtml = Object.values(DATA.cards)
    .map(
      (c) => `
      <div class="rule-item">
        <div class="rule-item-head">
          <span class="card-pill" style="color:${c.color};background:${c.bg};font-size:13px;">${escapeHtml(c.name)}</span>
          <span class="rule-level">${escapeHtml(c.level)}</span>
        </div>
        <p class="rule-summary">${escapeHtml(c.summary)}</p>
        <p class="rule-switch">切換方式：${escapeHtml(c.switchApp)}</p>
      </div>
    `
    )
    .join("");

  els.rulesBody.innerHTML = `
    ${cardsHtml}
    <p class="opt-note" style="margin-top:8px;">規則基準日：${escapeHtml(DATA.updatedAt)}。銀行換季改權益時更新 cards-data.json 即可同步全站。</p>
  `;
}

function setQuery(val) {
  state.query = val;
  els.search.value = val;
  els.clear.classList.toggle("hidden", !val);
  renderQuickChips();
  renderResults();
}

function bindEvents() {
  els.search.addEventListener("input", () => {
    state.query = els.search.value;
    els.clear.classList.toggle("hidden", !state.query);
    renderQuickChips();
    renderResults();
  });

  els.search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.query) setQuery("");
  });

  els.clear.addEventListener("click", () => {
    setQuery("");
    els.search.focus();
  });

  els.quickChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick]");
    if (!btn) return;
    const term = btn.dataset.quick;
    setQuery(state.query.trim().toLowerCase() === term.toLowerCase() ? "" : term);
  });

  els.dawhoCap.addEventListener("click", () => {
    state.dawhoCapped = !state.dawhoCapped;
    localStorage.setItem("dawhoCapped", state.dawhoCapped ? "1" : "0");
    localStorage.setItem("dawhoCappedCycle", getCycleKey(state.closingDay));
    renderToggles();
    renderResults();
  });

  els.holiday.addEventListener("click", () => {
    state.isHoliday = !state.isHoliday;
    localStorage.setItem("isHoliday", state.isHoliday ? "1" : "0");
    localStorage.setItem("holidayDate", new Date().toISOString().slice(0, 10));
    renderToggles();
    renderResults();
  });

  els.catBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    state.category = btn.dataset.cat;
    if (state.query) setQuery("");
    renderCategories();
    renderResults();
  });

  els.closingDaySelect.addEventListener("change", () => {
    state.closingDay = Number(els.closingDaySelect.value) || 1;
    localStorage.setItem("dawhoClosingDay", String(state.closingDay));
    localStorage.setItem("dawhoCappedCycle", getCycleKey(state.closingDay));
    renderToggles();
  });

  const openModal = () => els.rulesModal.classList.remove("hidden");
  const closeModal = () => els.rulesModal.classList.add("hidden");

  els.rulesBtn.addEventListener("click", openModal);
  els.closeRulesBtn.addEventListener("click", closeModal);
  els.modalBackdrop.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });
}

async function init() {
  const res = await fetch("cards-data.json");
  DATA = await res.json();
  els.updatedNote.textContent = `規則基準：${DATA.updatedAt}`;
  renderQuickChips();
  renderToggles();
  renderCategories();
  renderResults();
  renderRulesModal();
  bindEvents();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
