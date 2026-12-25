let DATA = null;

const state = {
  query: "",
  category: "all",
  dawhoCapped: localStorage.getItem("dawhoCapped") === "1",
  isHoliday: (() => {
    const saved = localStorage.getItem("isHoliday");
    if (saved === "1") return true;
    if (saved === "0") return false;
    const day = new Date().getDay();
    return day === 0 || day === 6;
  })()
};

const els = {
  search: document.getElementById("searchInput"),
  clear: document.getElementById("clearBtn"),
  dawhoCap: document.getElementById("dawhoCapToggle"),
  dawhoCapLabel: document.getElementById("dawhoCapLabel"),
  holiday: document.getElementById("holidayToggle"),
  holidayLabel: document.getElementById("holidayLabel"),
  catBar: document.getElementById("categoryBar"),
  results: document.getElementById("results"),
  updatedNote: document.getElementById("updatedNote"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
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
  const r = effectiveRate(opt);
  if (opt.holidayOnly && !state.isHoliday) return "平日不適用";
  return `${r}%`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderToggles() {
  els.dawhoCap.classList.toggle("active", state.dawhoCapped);
  els.dawhoCap.setAttribute("aria-pressed", String(state.dawhoCapped));
  els.dawhoCapLabel.textContent = state.dawhoCapped
    ? "大戶已滿 $16,000（降 1%/2%）"
    : "大戶 $16,000 額度內";

  els.holiday.classList.toggle("active", state.isHoliday);
  els.holiday.setAttribute("aria-pressed", String(state.isHoliday));
  els.holidayLabel.textContent = state.isHoliday ? "今天假日（含假日刷 2%）" : "平日";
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
            ${isBest ? '<span class="best-tag">最佳</span>' : ""}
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
  let list = DATA.scenarios.filter((s) => {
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
    <p class="opt-note" style="margin-top:8px;">規則基準日：${escapeHtml(DATA.updatedAt)}。若銀行公告異動，更新 cards-data.json 即可同步全站。</p>
  `;
}

function bindEvents() {
  els.search.addEventListener("input", () => {
    state.query = els.search.value;
    els.clear.classList.toggle("hidden", !state.query);
    renderResults();
  });

  els.clear.addEventListener("click", () => {
    state.query = "";
    els.search.value = "";
    els.clear.classList.add("hidden");
    els.search.focus();
    renderResults();
  });

  els.dawhoCap.addEventListener("click", () => {
    state.dawhoCapped = !state.dawhoCapped;
    localStorage.setItem("dawhoCapped", state.dawhoCapped ? "1" : "0");
    renderToggles();
    renderResults();
  });

  els.holiday.addEventListener("click", () => {
    state.isHoliday = !state.isHoliday;
    localStorage.setItem("isHoliday", state.isHoliday ? "1" : "0");
    renderToggles();
    renderResults();
  });

  els.catBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    state.category = btn.dataset.cat;
    if (state.query) {
      state.query = "";
      els.search.value = "";
      els.clear.classList.add("hidden");
    }
    renderCategories();
    renderResults();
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
