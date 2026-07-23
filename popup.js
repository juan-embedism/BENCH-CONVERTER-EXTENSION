"use strict";

/* ============================================================
   Bench Converter — popup UI wiring (logic lives in data/*.js → BC)
   ============================================================ */
const BC = window.BC;
const $ = (id) => document.getElementById(id);
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }

/* ---------- storage helpers (chrome.storage.local only) ---------- */
async function storeGet(key, def) {
  try { const r = await chrome.storage.local.get(key); return r[key] == null ? def : r[key]; }
  catch (_) { return def; }
}
function storeSet(key, val) { try { chrome.storage.local.set({ [key]: val }); } catch (_) {} }

/* ---------- detached window mode ---------- */
const isDetached = new URLSearchParams(location.search).get("detached") === "1";
if (isDetached) {
  document.body.classList.add("detached");
  $("detach").style.display = "none";
}
// Open a floating window running this same popup. `tab` pre-selects a tab and
// `size` widens the window (the Shape tool needs room the attached popup lacks).
function openDetached(tab, size) {
  const s = size || { width: 360, height: 620 };
  const q = "popup.html?detached=1" + (tab ? "&tab=" + encodeURIComponent(tab) : "");
  chrome.windows.create({ url: chrome.runtime.getURL(q), type: "popup", width: s.width, height: s.height });
  window.close();
}
$("detach").addEventListener("click", () => openDetached());

/* ---------- Octopart quick search ---------- */
function openUrl(url) {
  if (chrome?.tabs?.create) chrome.tabs.create({ url });
  else window.open(url, "_blank", "noopener");
}
$("octoForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("octoInput").value.trim();
  openUrl(q ? `https://octopart.com/search?q=${encodeURIComponent(q)}` : "https://octopart.com");
});

/* ---------- tabs ---------- */
const tabs = document.querySelectorAll(".tab");
const panels = document.querySelectorAll(".panel");
let toolsBuilt = false, codesBuilt = false, shapesBuilt = false;
let shapeRerender = null; // set by buildShapes(); re-fits canvas when re-shown
function setActiveTab(name) {
  const t = [...tabs].find((x) => x.dataset.tab === name);
  if (!t) return;
  tabs.forEach((x) => x.classList.toggle("is-active", x === t));
  panels.forEach((p) => p.classList.toggle("is-active", p.dataset.panel === name));
  if (name === "currency") ensureRates();
  if (name === "calc" && calcMode === "calc") $("calcExpr").focus();
  if (name === "codes" && !codesBuilt) { buildCodes(); codesBuilt = true; }
  if (name === "tools" && !toolsBuilt) { buildTools(); toolsBuilt = true; }
  if (name === "shape") {
    if (!shapesBuilt) { buildShapes(); shapesBuilt = true; }
    else if (shapeRerender) shapeRerender();
  }
}
tabs.forEach((t) => t.addEventListener("click", () => {
  // Shape needs a resizable window: from the attached popup, pop it out wide.
  if (t.dataset.tab === "shape" && !isDetached) { openDetached("shape", { width: 780, height: 700 }); return; }
  setActiveTab(t.dataset.tab);
}));

/* ---------- number formatting ---------- */
function fmt(n) {
  if (typeof n === "bigint") return n.toString();
  if (!isFinite(n)) return "—";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  let s;
  if (abs < 1e-4 || abs >= 1e9) s = n.toExponential(6);
  else {
    s = parseFloat(n.toPrecision(10)).toString();
    if (s.includes(".") && s.split(".")[1].length > 6) s = n.toFixed(6);
  }
  if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  return s;
}
function fmtMoney(n, dp) {
  if (!isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: dp == null ? 2 : dp });
}
function parseNum(str) {
  if (str == null) return NaN;
  return parseFloat(String(str).replace(/,/g, "").trim());
}
async function copyReadout(eln, text) {
  try {
    await navigator.clipboard.writeText(text);
    eln.classList.add("copied");
    setTimeout(() => eln.classList.remove("copied"), 600);
  } catch (_) {}
}

/* ---------- E-series snap label + keywords ---------- */
function snapLabel(val, series) {
  const r = BC.snap(val, series);
  if (!r) return "";
  return `≈ ${fmt(r.value)} (${series}, ${r.errPct >= 0 ? "+" : ""}${r.errPct.toFixed(2)}%)`;
}
function ohmsKeyword(ohms) {
  if (ohms >= 1e6) return fmt(ohms / 1e6) + "M";
  if (ohms >= 1e3) return fmt(ohms / 1e3) + "k";
  return fmt(ohms);
}
function capKeyword(pf) {
  if (pf >= 1e6) return fmt(pf / 1e6) + "uF";
  if (pf >= 1e3) return fmt(pf / 1e3) + "nF";
  return fmt(pf) + "pF";
}
function henryKeyword(h) {
  if (h >= 1) return fmt(h) + "H";
  if (h >= 1e-3) return fmt(h / 1e-3) + "mH";
  if (h >= 1e-6) return fmt(h / 1e-6) + "uH";
  return fmt(h / 1e-9) + "nH";
}
const SNAP_CATS = ["Resistance", "Capacitance", "Inductance"];

/* ---------- shared distributor Source strip (§4.6) ---------- */
let lastPkg = "0402";
const sourceRefreshers = [];
function buildSource(container, getSpec, showPkg, thtOk) {
  container.innerHTML = "";
  const head = el("div", "src-head");
  let pkgSel = null;
  if (showPkg) {
    const lab = el("span"); lab.textContent = "pkg";
    pkgSel = el("select");
    const smdGroup = el("optgroup"); smdGroup.label = "SMD";
    BC.PACKAGES.forEach(([imp, met, size]) => {
      const o = el("option"); o.value = imp; o.textContent = imp; o.title = `${met} · ${size} mm`;
      smdGroup.appendChild(o);
    });
    pkgSel.appendChild(smdGroup);
    if (thtOk !== false) {
      const thtGroup = el("optgroup"); thtGroup.label = "Through-hole";
      BC.PACKAGES_THT.forEach(([val, label, desc]) => {
        const o = el("option"); o.value = val; o.textContent = label; o.title = desc;
        thtGroup.appendChild(o);
      });
      pkgSel.appendChild(thtGroup);
    }
    // restore last-used (may be a THT term not present here → falls back to first)
    pkgSel.value = lastPkg;
    if (!pkgSel.value) pkgSel.value = BC.PACKAGES[0][0];
    const info = el("span", "src-pkg-info");
    const setInfo = () => {
      const sp = BC.PACKAGES.find((x) => x[0] === pkgSel.value);
      if (sp) { info.textContent = `${sp[1]} · ${sp[2]} mm`; return; }
      const tp = BC.PACKAGES_THT.find((x) => x[0] === pkgSel.value);
      info.textContent = tp ? tp[2] : "";
    };
    setInfo();
    pkgSel.addEventListener("change", () => { lastPkg = pkgSel.value; storeSet("pkg", lastPkg); setInfo(); refresh(); });
    head.append(lab, pkgSel, info);
  }
  const btns = el("div", "src-btns");
  const anchors = BC.DISTRIBUTORS.map((d) => {
    const a = document.createElement("a");
    a.className = "src-btn"; a.target = "_blank"; a.rel = "noopener"; a.textContent = d.label;
    btns.append(a); return [d, a];
  });
  function refresh() {
    const raw = getSpec();
    // getSpec may return a bare keyword string (generic) or { keyword, kind, mag }.
    const spec = typeof raw === "string"
      ? { keyword: raw, kind: "generic", mag: NaN }
      : (raw || { keyword: "", kind: "generic", mag: NaN });
    const pkgImp = showPkg && pkgSel ? pkgSel.value : "";
    const pkgRow = BC.PACKAGES.find((p) => p[0] === pkgImp);
    const pkgMet = pkgRow ? pkgRow[1] : ""; // empty for THT or no-pkg → no deep link
    const q = BC.partQuery(spec.keyword, pkgImp, "");
    const enc = encodeURIComponent(q);
    anchors.forEach(([d, a]) => {
      const build = spec.keyword && pkgMet && d.deep && d.deep[spec.kind];
      const href = build ? build({ pf: spec.mag, ohms: spec.mag, h: spec.mag, pkgImp, pkgMet }) : null;
      a.href = href || d.url(enc); a.title = q;
    });
  }
  container.append(head, btns);
  refresh();
  sourceRefreshers.push(refresh);
  return refresh;
}

/* ============================================================
   1. CONVERTER (generic SI engine + AWG)
   ============================================================ */
const CATS = BC.buildCategories();
let curCat = "Length";
let convSeries = "E24";

const catRow = $("catRow");
const convFrom = $("convFrom"), convFromUnit = $("convFromUnit"), convToUnit = $("convToUnit");
const convResult = $("convResult"), convQuick = $("convQuick"), convSnap = $("convSnap");
let convSourceRefresh = null;

function buildCategoryChips() {
  catRow.innerHTML = "";
  Object.keys(CATS).forEach((name) => {
    const b = el("button", "chip" + (name === curCat ? " is-active" : ""));
    b.textContent = name;
    b.addEventListener("click", () => {
      curCat = name; buildCategoryChips(); renderConvertMode();
    });
    catRow.appendChild(b);
  });
}

function renderConvertMode() {
  const isAwg = curCat === "AWG";
  $("convGeneric").hidden = isAwg;
  $("convAwg").hidden = !isAwg;
  if (isAwg) { renderAwg(); return; }
  populateUnits();
  buildConvSource();
  doConvert();
}

function populateUnits() {
  const C = CATS[curCat];
  [convFromUnit, convToUnit].forEach((sel) => {
    sel.innerHTML = "";
    C.units.forEach(([val, label]) => {
      const o = el("option"); o.value = val; o.textContent = label; sel.appendChild(o);
    });
  });
  if (C.default) { convFromUnit.value = C.default[0]; convToUnit.value = C.default[1]; }
  else { convFromUnit.value = C.units[0][0]; convToUnit.value = C.units[1][0]; }
}

function doConvert() {
  const C = CATS[curCat];
  const v = parseNum(convFrom.value);
  if (isNaN(v)) { convResult.textContent = "—"; convQuick.innerHTML = ""; convSnap.innerHTML = ""; return; }
  const out = BC.convertValue(C, v, convFromUnit.value, convToUnit.value);
  convResult.textContent = fmt(out);
  buildQuick(v);
  buildSnap(out);
  if (convSourceRefresh) convSourceRefresh();
}

function buildQuick(v) {
  convQuick.innerHTML = "";
  const C = CATS[curCat];
  if (C.nonLinear || isNaN(v)) return;
  const targets = (C.quick || C.units.map((u) => u[0])).filter((u) => u !== convFromUnit.value);
  targets.forEach((u) => {
    const out = BC.convertValue(C, v, convFromUnit.value, u);
    const row = el("div", "quick-row");
    row.innerHTML = `<span class="quick-label">${fmt(v)} ${convFromUnit.value} =</span>
      <span class="quick-val"><b>${fmt(out)}</b> ${u}</span>`;
    row.addEventListener("click", () => copyReadout(row, fmt(out)));
    convQuick.appendChild(row);
  });
  // capacitance: append the EIA code row (§4.5)
  if (curCat === "Capacitance") {
    const pf = BC.convertValue(C, v, convFromUnit.value, "pF");
    const code = BC.encodeCapacitor(pf);
    if (code) {
      const row = el("div", "quick-row");
      row.innerHTML = `<span class="quick-label">cap code =</span><span class="quick-val"><b>${code}</b></span>`;
      row.addEventListener("click", () => copyReadout(row, code));
      convQuick.appendChild(row);
    }
  }
}

function buildSnap(resultVal) {
  convSnap.innerHTML = "";
  if (!SNAP_CATS.includes(curCat)) return;
  if (!(resultVal > 0)) return;
  const lab = el("span"); lab.textContent = snapLabel(resultVal, convSeries) + " " + convToUnit.value;
  const sel = el("select", "snap-sel");
  ["E24", "E96"].forEach((s) => { const o = el("option"); o.value = s; o.textContent = s; sel.appendChild(o); });
  sel.value = convSeries;
  sel.addEventListener("change", () => { convSeries = sel.value; buildSnap(resultVal); });
  convSnap.append(lab, sel);
}

function buildConvSource() {
  const C = CATS[curCat];
  if (!SNAP_CATS.includes(curCat)) { $("convSource").innerHTML = ""; convSourceRefresh = null; return; }
  convSourceRefresh = buildSource($("convSource"), () => {
    const v = parseNum(convFrom.value);
    if (isNaN(v)) return null;
    if (curCat === "Capacitance") { const pf = BC.convertValue(C, v, convFromUnit.value, "pF"); return isFinite(pf) ? { keyword: capKeyword(pf), kind: "ceramic", mag: pf } : null; }
    if (curCat === "Inductance") { const h = BC.convertValue(C, v, convFromUnit.value, "H"); return isFinite(h) ? { keyword: henryKeyword(h), kind: "inductor", mag: h } : null; }
    const o = BC.convertValue(C, v, convFromUnit.value, "Ω");
    return isFinite(o) ? { keyword: ohmsKeyword(o), kind: "resistor", mag: o } : null;
  }, true);
}

convFrom.addEventListener("input", doConvert);
convFromUnit.addEventListener("change", doConvert);
convToUnit.addEventListener("change", doConvert);
convResult.addEventListener("click", () => copyReadout(convResult, convResult.textContent));
$("convSwap").addEventListener("click", () => {
  const a = convFromUnit.value; convFromUnit.value = convToUnit.value; convToUnit.value = a;
  const r = parseNum(convResult.textContent);
  if (!isNaN(r)) convFrom.value = fmt(r);
  doConvert();
});

/* ---------- import a parsed value into the converter ---------- */
const pickBtn = $("pickBtn"), pickNote = $("pickNote");
function setNote(msg) { if (pickNote) pickNote.textContent = msg || ""; }

function applyImport(p) {
  if (!p || !CATS[p.category]) return false;
  curCat = p.category;
  buildCategoryChips();
  renderConvertMode();
  const C = CATS[curCat];
  if (C.units && C.units.some((u) => u[0] === p.unit)) convFromUnit.value = p.unit;
  if (isFinite(p.value)) convFrom.value = fmt(p.value);
  doConvert();
  setActiveTab("convert");
  setNote(`imported ${fmt(p.value)} ${p.unit}`);
  setTimeout(() => setNote(""), 4000);
  return true;
}

/* injected into the page (isolated world): waits for a selection, posts it back */
function pagePicker() {
  if (window.__bcPicking) return;
  window.__bcPicking = true;
  const hint = document.createElement("div");
  hint.textContent = "Bench Converter: highlight a value (Esc to cancel)";
  hint.style.cssText = "position:fixed;z-index:2147483647;top:0;left:0;right:0;padding:6px 10px;background:#1c1f26;color:#ffb84d;font:12px ui-monospace,Menlo,Consolas,monospace;text-align:center;border-bottom:1px solid #2c313b;";
  document.documentElement.appendChild(hint);
  const prevCursor = document.body && document.body.style.cursor;
  if (document.body) document.body.style.cursor = "crosshair";
  function cleanup() {
    window.__bcPicking = false;
    hint.remove();
    if (document.body) document.body.style.cursor = prevCursor || "";
    document.removeEventListener("mouseup", onUp, true);
    document.removeEventListener("keydown", onKey, true);
  }
  function onKey(e) { if (e.key === "Escape") cleanup(); }
  function onUp() {
    const sel = window.getSelection && window.getSelection().toString().trim();
    if (!sel) return; // ignore plain clicks; wait for a real selection
    cleanup();
    try { chrome.runtime.sendMessage({ type: "bc-picked", text: sel }); } catch (_) {}
  }
  document.addEventListener("mouseup", onUp, true);
  document.addEventListener("keydown", onKey, true);
}

async function startPick() {
  if (!isDetached) { setNote("Pop out (⧉) first for live pick — or right-click a value on the page."); return; }
  let granted = false;
  try { granted = await chrome.permissions.request({ origins: ["<all_urls>"] }); } catch (_) {}
  if (!granted) { setNote("page access needed for live pick"); return; }
  // target = active tab of the last-focused normal browser window (not this pop-out)
  let tabId = null;
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    if (win) { const t = (await chrome.tabs.query({ active: true, windowId: win.id }))[0]; if (t) tabId = t.id; }
  } catch (_) {}
  if (tabId == null) {
    try { const t = (await chrome.tabs.query({ active: true, windowType: "normal" }))[0]; if (t) tabId = t.id; } catch (_) {}
  }
  if (tabId == null) { setNote("no web page tab found"); return; }
  pickBtn.classList.add("armed");
  setNote("highlight a value on the page…");
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: pagePicker });
  } catch (_) {
    pickBtn.classList.remove("armed");
    setNote("can't read that page (try a normal http(s) site)");
  }
}
if (pickBtn) pickBtn.addEventListener("click", startPick);

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "bc-picked") return;
  if (pickBtn) pickBtn.classList.remove("armed");
  const p = BC.parseQuantity(msg.text || "");
  if (p) applyImport(p);
  else setNote(`no value found in "${(msg.text || "").slice(0, 20)}"`);
});

/* ---------- AWG wire gauge (§4.8) ---------- */
const awgInput = $("awgInput"), awgUnit = $("awgUnit"), awgGrid = $("awgGrid");
function parseAwgNum(str) {
  const s = String(str).trim();
  const m = s.match(/^(\d+)\s*\/\s*0$/); // "4/0"
  if (m) return 1 - parseInt(m[1], 10);
  return parseFloat(s);
}
function renderAwg() {
  awgGrid.innerHTML = "";
  const raw = awgInput.value.trim();
  let area;
  if (awgUnit.value === "awg") { const n = parseAwgNum(raw); if (isNaN(n)) return; area = BC.awgArea(n); }
  else { const v = parseNum(raw); if (isNaN(v)) return;
    if (awgUnit.value === "mm2") area = v;
    else if (awgUnit.value === "mm") area = (Math.PI / 4) * v * v;
    else area = (Math.PI / 4) * Math.pow(v * 0.0254, 2); // mil Ø
  }
  if (!(area > 0)) return;
  const dia = Math.sqrt((4 * area) / Math.PI);
  const nearest = Math.round(BC.areaToAwg(area));
  const info = BC.awgInfo(nearest);
  const cells = [
    ["AWG (nearest)", info.label],
    ["Ø mm", fmt(dia)],
    ["Ø mil", fmt(dia / 0.0254)],
    ["Area mm²", fmt(area)],
    ["Chassis A", info.ampChassis != null ? fmt(info.ampChassis) : "—"],
    ["Power A", info.ampPower != null ? fmt(info.ampPower) : "—"],
  ];
  cells.forEach(([k, v]) => {
    const c = el("div", "awg-cell");
    c.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
    c.addEventListener("click", () => copyReadout(c, v));
    awgGrid.appendChild(c);
  });
  $("awgCaveat").textContent =
    `Ampacity: ${BC.AMPACITY_SOURCE}. Approximate — depends on insulation, bundling, ambient & duty. Not for safety-critical sizing; check the relevant standard. Geometry is exact.`;
}
awgInput.addEventListener("input", renderAwg);
awgUnit.addEventListener("change", renderAwg);

/* ============================================================
   2. CURRENCY (fiat via Frankfurter + crypto via CoinGecko, USD pivot)
   ============================================================ */
const FIAT = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "CNY", "HKD", "SGD",
  "INR", "BRL", "MXN", "ZAR", "KRW", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF",
  "TRY", "ILS", "AED", "THB", "MYR", "PHP", "IDR", "RON", "BGN", "ISK"];
const CRYPTO = { BTC: "bitcoin", ETH: "ethereum", USDT: "tether", USDC: "usd-coin",
  SOL: "solana", XRP: "ripple", DOGE: "dogecoin", ADA: "cardano", BNB: "binancecoin", LTC: "litecoin" };
const CRYPTO_SYMS = Object.keys(CRYPTO);

const curFrom = $("curFrom"), curFromCcy = $("curFromCcy"), curToCcy = $("curToCcy");
const curResult = $("curResult"), curRateEl = $("curRate"), curStampEl = $("curStamp");

[curFromCcy, curToCcy].forEach((sel) => {
  const gf = el("optgroup"); gf.label = "Fiat";
  FIAT.forEach((c) => { const o = el("option"); o.value = c; o.textContent = c; gf.appendChild(o); });
  const gc = el("optgroup"); gc.label = "Crypto";
  CRYPTO_SYMS.forEach((c) => { const o = el("option"); o.value = c; o.textContent = c; gc.appendChild(o); });
  sel.append(gf, gc);
});
curFromCcy.value = "GBP"; curToCcy.value = "USD";

const FRANK_HOSTS = ["https://api.frankfurter.dev/v1", "https://api.frankfurter.app"];
let fiatRates = null;   // { date, rates:{CCY: perUSD} }
let cryptoData = null;  // { time, prices:{SYM: usd} }
let fetchingFiat = false, fetchingCrypto = false;
const isCrypto = (c) => CRYPTO[c] != null;

async function fetchFiat() {
  let lastErr;
  for (const host of FRANK_HOSTS) {
    try {
      const res = await fetch(`${host}/latest?from=USD`);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!data.rates) throw new Error("no rates");
      data.rates.USD = 1;
      return { date: data.date, rates: data.rates };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
async function fetchCrypto() {
  // primary: CoinGecko bulk
  try {
    const ids = CRYPTO_SYMS.map((s) => CRYPTO[s]).join(",");
    const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const prices = {};
    for (const s of CRYPTO_SYMS) { const d = data[CRYPTO[s]]; if (d && d.usd != null) prices[s] = d.usd; }
    if (!Object.keys(prices).length) throw new Error("empty");
    return { time: Date.now(), prices };
  } catch (_) {
    // fallback: Coinbase per coin
    const prices = {};
    for (const s of CRYPTO_SYMS) {
      try {
        const res = await fetch(`https://api.coinbase.com/v2/exchange-rates?currency=${s}`);
        if (!res.ok) continue;
        const data = await res.json();
        const usd = data && data.data && data.data.rates && parseFloat(data.data.rates.USD);
        if (usd) prices[s] = usd;
      } catch (_) {}
    }
    if (!Object.keys(prices).length) throw new Error("crypto unavailable");
    return { time: Date.now(), prices };
  }
}

async function ensureRates() {
  // fiat table (always needed for the USD pivot)
  if (!fiatRates) {
    const cached = await storeGet("rates:USD", null);
    if (cached) { fiatRates = cached; }
  }
  if (!fiatRates && !fetchingFiat) {
    fetchingFiat = true;
    if (!fiatRates) curStampEl.textContent = "fetching…";
    try { fiatRates = await fetchFiat(); storeSet("rates:USD", fiatRates); }
    catch (_) {} finally { fetchingFiat = false; }
  }
  // crypto only if a side is crypto
  const needCrypto = isCrypto(curFromCcy.value) || isCrypto(curToCcy.value);
  if (needCrypto) {
    const fresh = cryptoData && Date.now() - cryptoData.time < 60000;
    if (!cryptoData) { const c = await storeGet("crypto:prices", null); if (c) cryptoData = c; }
    if (!fresh && !fetchingCrypto) {
      fetchingCrypto = true;
      try { cryptoData = await fetchCrypto(); storeSet("crypto:prices", cryptoData); }
      catch (_) {} finally { fetchingCrypto = false; }
    }
  }
  convertCurrency();
}

function valueInUSD(amt, code) {
  if (isCrypto(code)) { const p = cryptoData && cryptoData.prices[code]; return p ? amt * p : null; }
  const r = fiatRates && fiatRates.rates[code]; return r ? amt / r : null;
}
function fromUSD(usd, code) {
  if (isCrypto(code)) { const p = cryptoData && cryptoData.prices[code]; return p ? usd / p : null; }
  const r = fiatRates && fiatRates.rates[code]; return r != null ? usd * r : null;
}

function convertCurrency() {
  const from = curFromCcy.value, to = curToCcy.value;
  const amt = parseNum(curFrom.value);
  const usd1 = valueInUSD(1, from);
  const out1 = usd1 == null ? null : fromUSD(usd1, to);
  if (out1 == null) {
    curResult.textContent = "—";
    curStampEl.textContent = "offline — no cached rate"; curStampEl.classList.add("err");
    return;
  }
  curStampEl.classList.remove("err");
  const cryptoSide = isCrypto(from) || isCrypto(to);
  const result = isNaN(amt) ? NaN : amt * out1;
  curResult.textContent = isNaN(result) ? "—"
    : cryptoSide ? fmt(result) : fmtMoney(result);
  curRateEl.innerHTML = `1 ${from} = <b>${cryptoSide ? fmt(out1) : fmtMoney(out1, 6)}</b> ${to}`;
  if (cryptoSide && cryptoData) {
    const t = new Date(cryptoData.time).toLocaleTimeString();
    curStampEl.textContent = `CoinGecko · live · ${t}`;
  } else if (fiatRates) {
    curStampEl.textContent = "ECB · " + fiatRates.date;
  }
}

curFrom.addEventListener("input", convertCurrency);
curFromCcy.addEventListener("change", ensureRates);
curToCcy.addEventListener("change", ensureRates);
curResult.addEventListener("click", () => copyReadout(curResult, curResult.textContent.replace(/,/g, "")));
$("curSwap").addEventListener("click", () => {
  const a = curFromCcy.value; curFromCcy.value = curToCcy.value; curToCcy.value = a;
  const r = parseNum(curResult.textContent);
  if (!isNaN(r)) curFrom.value = fmt(r);
  ensureRates();
});

/* ============================================================
   3. CALC — expression evaluator (no eval) + Prog mode
   ============================================================ */
function tokenize(expr) {
  const tokens = [];
  const re = /\s*([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?|[-+*/^%()])/g;
  let m, last = 0;
  while ((m = re.exec(expr)) !== null) {
    if (m.index !== last) throw new Error("bad");
    tokens.push(m[1]); last = re.lastIndex;
  }
  if (last < expr.trim().length) throw new Error("bad");
  return tokens;
}
const PREC = { "+": 2, "-": 2, "*": 3, "/": 3, "%": 3, "^": 4, "u-": 5 };
const RIGHT = { "^": true, "u-": true };
function evaluate(expr) {
  const raw = tokenize(expr);
  if (!raw.length) return NaN;
  const tokens = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t === "-") {
      const prev = raw[i - 1];
      if (prev === undefined || prev === "(" || "+-*/^%".includes(prev)) { tokens.push("u-"); continue; }
    }
    tokens.push(t);
  }
  const out = [], ops = [];
  const isNum = (t) => /^[0-9.]/.test(t) || /e/i.test(t);
  for (const t of tokens) {
    if (isNum(t)) out.push(parseFloat(t));
    else if (t === "(") ops.push(t);
    else if (t === ")") {
      while (ops.length && ops[ops.length - 1] !== "(") out.push(ops.pop());
      if (!ops.length) throw new Error("paren");
      ops.pop();
    } else {
      while (ops.length && ops[ops.length - 1] !== "(" &&
        (PREC[ops[ops.length - 1]] > PREC[t] || (PREC[ops[ops.length - 1]] === PREC[t] && !RIGHT[t])))
        out.push(ops.pop());
      ops.push(t);
    }
  }
  while (ops.length) { const o = ops.pop(); if (o === "(") throw new Error("paren"); out.push(o); }
  const st = [];
  for (const tok of out) {
    if (typeof tok === "number") st.push(tok);
    else if (tok === "u-") st.push(-st.pop());
    else {
      const b = st.pop(), a = st.pop();
      if (a === undefined || b === undefined) throw new Error("operand");
      switch (tok) {
        case "+": st.push(a + b); break;
        case "-": st.push(a - b); break;
        case "*": st.push(a * b); break;
        case "/": st.push(a / b); break;
        case "%": st.push(a % b); break;
        case "^": st.push(Math.pow(a, b)); break;
      }
    }
  }
  if (st.length !== 1) throw new Error("malformed");
  return st[0];
}

const calcExpr = $("calcExpr"), calcResult = $("calcResult");
function runCalc() {
  const e = calcExpr.value.trim();
  if (!e) { calcResult.textContent = "0"; return; }
  try { const r = evaluate(e); calcResult.textContent = isFinite(r) ? fmt(r) : "—"; }
  catch (_) { calcResult.textContent = "…"; }
}
const KEYS = [
  ["C", "acc"], ["(", "op"], [")", "op"], ["/", "op"],
  ["7", ""], ["8", ""], ["9", ""], ["*", "op"],
  ["4", ""], ["5", ""], ["6", ""], ["-", "op"],
  ["1", ""], ["2", ""], ["3", ""], ["+", "op"],
  ["0", ""], [".", ""], ["^", "op"], ["=", "eq"],
];
const calcKeys = $("calcKeys");
KEYS.forEach(([label, cls]) => {
  const b = el("button", "key " + cls); b.textContent = label;
  b.addEventListener("click", () => {
    if (label === "C") { calcExpr.value = ""; calcResult.textContent = "0"; }
    else if (label === "=") { const r = calcResult.textContent; if (r !== "…" && r !== "—") calcExpr.value = r; }
    else calcExpr.value += label;
    runCalc(); calcExpr.focus();
  });
  calcKeys.appendChild(b);
});
calcExpr.addEventListener("input", runCalc);
calcExpr.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const r = calcResult.textContent; if (r !== "…" && r !== "—") { calcExpr.value = r; runCalc(); } }
});
calcResult.addEventListener("click", () => copyReadout(calcResult, calcResult.textContent));

/* ---------- Calc / Prog mode toggle ---------- */
let calcMode = "calc";
$("calcMode").querySelectorAll(".seg-btn").forEach((b) => {
  b.addEventListener("click", () => {
    calcMode = b.dataset.mode;
    $("calcMode").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("is-active", x === b));
    $("calcStd").hidden = calcMode !== "calc";
    $("progPane").hidden = calcMode !== "prog";
    if (calcMode === "prog" && !progBuilt) { buildProg(); progBuilt = true; }
  });
});

/* ---------- Prog mode (§4.11) ---------- */
let progBuilt = false;
let progVal = 0n, progWidth = 8, progSigned = false;
let pendingOp = null, operandA = null;
const progHex = $("progHex"), progDec = $("progDec"), progBin = $("progBin"), progOct = $("progOct");

function progRender(skip) {
  const v = progVal;
  if (skip !== "hex") progHex.value = BC.formatInBase(v, 16);
  if (skip !== "bin") progBin.value = BC.formatInBase(v, 2);
  if (skip !== "oct") progOct.value = BC.formatInBase(v, 8);
  if (skip !== "dec") progDec.value = progSigned ? BC.toSigned(v, progWidth).toString() : v.toString();
  renderAscii();
  renderBitGrid();
}
function renderAscii() {
  const a = $("progAscii");
  if (!a) return;
  const byte = Number(progVal & 0xffn);
  const hex = byte.toString(16).toUpperCase().padStart(2, "0");
  const info = BC.asciiInfo(byte);
  a.textContent = info.printable
    ? `low byte 0x${hex} = '${info.char}'`
    : `low byte 0x${hex} = <${info.name}>`;
}
function progSet(raw, skip) {
  if (raw == null) return;
  progVal = BC.maskWidth(raw, progWidth);
  progRender(skip);
}
[["hex", progHex, 16], ["dec", progDec, 10], ["bin", progBin, 2], ["oct", progOct, 8]].forEach(([id, inp, base]) => {
  inp.addEventListener("input", () => {
    const raw = BC.parseInBase(inp.value, base);
    if (raw == null) return;
    progSet(raw, id);
  });
});
function renderBitGrid() {
  const grid = $("bitGrid"); grid.innerHTML = "";
  const bits = progWidth;
  for (let i = bits - 1; i >= 0; i--) {
    const on = (progVal >> BigInt(i)) & 1n;
    const cell = el("div", "bit" + (on ? " on" : "") + (i % 4 === 0 && i !== 0 ? " sep" : ""));
    cell.textContent = on ? "1" : "0";
    cell.title = "bit " + i;
    cell.addEventListener("click", () => { progVal = BC.maskWidth(progVal ^ (1n << BigInt(i)), progWidth); progRender(); });
    grid.appendChild(cell);
  }
}
function buildProg() {
  // ops
  const ops = $("progOps"); ops.innerHTML = "";
  [["AND", "op"], ["OR", "op"], ["XOR", "op"], ["NOT", "op"], ["<<", "op"], [">>", "op"], ["=", "eq"], ["C", "acc"]]
    .forEach(([label, cls]) => {
      const b = el("button", "key " + cls); b.textContent = label;
      b.addEventListener("click", () => {
        if (label === "C") { progVal = 0n; pendingOp = null; operandA = null; }
        else if (label === "NOT") { progVal = BC.bitwise("NOT", progVal, null, progWidth); }
        else if (label === "=") { if (pendingOp != null && operandA != null) { progVal = BC.bitwise(pendingOp, operandA, progVal, progWidth); pendingOp = null; operandA = null; } }
        else { pendingOp = label; operandA = progVal; }
        progRender();
      });
      ops.appendChild(b);
    });
  // width
  $("progWidth").querySelectorAll(".seg-btn").forEach((b) => {
    b.addEventListener("click", () => {
      progWidth = parseInt(b.dataset.w, 10);
      $("progWidth").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("is-active", x === b));
      progVal = BC.maskWidth(progVal, progWidth); progRender();
    });
  });
  // signed toggle
  $("progSign").addEventListener("click", () => {
    progSigned = !progSigned;
    $("progSign").textContent = progSigned ? "signed" : "unsigned";
    progRender();
  });
  [progHex, progDec, progBin, progOct].forEach((inp) =>
    inp.addEventListener("click", () => { if (inp.value) copyReadout(inp, inp.value); }));
  progRender();
}

/* ============================================================
   4. CODES tab (§4.2 / §4.3 / §4.10)
   ============================================================ */
function buildCodes() {
  /* ----- capacitor ----- */
  const capInput = $("capInput"), capUnit = $("capUnit"), capCode = $("capCode"), capCols = $("capCols");
  const isCapCodeStr = (s) => /^(\d{2,3}[B-DFGJKMZ]?|\d*R\d+|\d+R|R\d+)$/i.test(s.trim());
  let capPf = null;
  function renderCap() {
    const raw = capInput.value.trim();
    let pf = null, tol = null;
    if (raw && isCapCodeStr(raw)) { const d = BC.decodeCapacitor(raw); if (d) { pf = d.pf; tol = d.tol; } }
    else { const v = parseNum(raw); if (!isNaN(v)) { const u = capUnit.value; pf = u === "pF" ? v : u === "nF" ? v * 1e3 : v * 1e6; } }
    capCols.innerHTML = "";
    if (pf == null || !(pf >= 0)) { capCode.textContent = "—"; capPf = null; return; }
    capPf = pf;
    const code = BC.encodeCapacitor(pf) || (isCapCodeStr(raw) ? raw.toUpperCase() : "—");
    capCode.textContent = code + (tol ? "  " + (BC.CAP_TOL[tol] || tol) : "");
    capCode.dataset.copy = code;
    const cols = [["µF", fmt(pf / 1e6)], ["code", code], ["nF", fmt(pf / 1e3)], ["pF", fmt(pf)]];
    cols.forEach(([k, v]) => {
      const c = el("div", "cc"); c.innerHTML = `<span class="k">${k}</span><span class="v">${v}</span>`;
      c.addEventListener("click", () => copyReadout(c, v)); capCols.appendChild(c);
    });
    if (capSourceRefresh) capSourceRefresh();
  }
  capInput.addEventListener("input", renderCap);
  capUnit.addEventListener("change", renderCap);
  capCode.addEventListener("click", () => copyReadout(capCode, capCode.dataset.copy || capCode.textContent));
  const capSourceRefresh = buildSource($("capSource"), () => (capPf != null ? { keyword: capKeyword(capPf), kind: "ceramic", mag: capPf } : null), true);
  capInput.value = "104";
  renderCap();

  /* ----- resistor 4-band ----- */
  const resInput = $("resInput"), resUnit = $("resUnit"), resReadout = $("resReadout"), resBands = $("resBands");
  const pickers = $("resPickers");
  let resOhms = null;
  const COLOR_NAMES = BC.RES_COLORS.map((c) => c[0]);
  // pickers: d1, d2, mult, tol
  const sel1 = el("select"), sel2 = el("select"), selM = el("select"), selT = el("select");
  [sel1, sel2, selM, selT].forEach((s) => { COLOR_NAMES.forEach((n) => { const o = el("option"); o.value = n; o.textContent = n; s.appendChild(o); }); pickers.appendChild(s); });
  function drawBands(colors) {
    resBands.innerHTML = "";
    const ns = "http://www.w3.org/2000/svg";
    const body = document.createElementNS(ns, "rect");
    body.setAttribute("x", "30"); body.setAttribute("y", "16"); body.setAttribute("width", "160"); body.setAttribute("height", "32");
    body.setAttribute("rx", "10"); body.setAttribute("fill", "#cdb892");
    const lead1 = document.createElementNS(ns, "line");
    lead1.setAttribute("x1", "0"); lead1.setAttribute("y1", "32"); lead1.setAttribute("x2", "30"); lead1.setAttribute("y2", "32"); lead1.setAttribute("stroke", "#888"); lead1.setAttribute("stroke-width", "3");
    const lead2 = document.createElementNS(ns, "line");
    lead2.setAttribute("x1", "190"); lead2.setAttribute("y1", "32"); lead2.setAttribute("x2", "220"); lead2.setAttribute("y2", "32"); lead2.setAttribute("stroke", "#888"); lead2.setAttribute("stroke-width", "3");
    resBands.append(lead1, lead2, body);
    const xs = [55, 80, 105, 160];
    colors.forEach((cname, i) => {
      if (!cname) return;
      const r = document.createElementNS(ns, "rect");
      r.setAttribute("x", xs[i]); r.setAttribute("y", "16"); r.setAttribute("width", "12"); r.setAttribute("height", "32");
      r.setAttribute("fill", BC.COLOR_HEX[cname] || "#000");
      resBands.append(r);
    });
  }
  function renderResFromValue() {
    const v = parseNum(resInput.value); if (isNaN(v)) { resReadout.textContent = "—"; return; }
    const u = resUnit.value; resOhms = u === "Ω" ? v : u === "kΩ" ? v * 1e3 : v * 1e6;
    const bands = BC.encodeResistorBands(resOhms, 5);
    if (!bands) { resReadout.textContent = "—"; return; }
    sel1.value = bands[0]; sel2.value = bands[1]; selM.value = bands[2]; selT.value = bands[3];
    drawBands(bands);
    resReadout.textContent = `${ohmsKeyword(resOhms)}Ω ±5%   ${snapLabel(resOhms, "E24")}`;
    if (resSourceRefresh) resSourceRefresh();
  }
  function renderResFromBands() {
    const bands = [sel1.value, sel2.value, selM.value, selT.value];
    const d = BC.decodeResistorBands(bands);
    if (!d) { resReadout.textContent = "—"; return; }
    resOhms = d.ohms;
    drawBands(bands);
    const tol = d.tolPct != null ? ` ±${d.tolPct}%` : "";
    resReadout.textContent = `${ohmsKeyword(d.ohms)}Ω${tol}   ${snapLabel(d.ohms, "E24")}`;
    // reflect into the value input
    resInput.value = fmt(resUnit.value === "Ω" ? d.ohms : resUnit.value === "kΩ" ? d.ohms / 1e3 : d.ohms / 1e6);
    if (resSourceRefresh) resSourceRefresh();
  }
  resInput.addEventListener("input", renderResFromValue);
  resUnit.addEventListener("change", renderResFromValue);
  [sel1, sel2, selM, selT].forEach((s) => s.addEventListener("change", renderResFromBands));
  resReadout.addEventListener("click", () => copyReadout(resReadout, resReadout.textContent.split(" ")[0]));
  const resSourceRefresh = buildSource($("resSource"), () => (resOhms != null ? { keyword: ohmsKeyword(resOhms), kind: "resistor", mag: resOhms } : null), true);
  renderResFromValue();

  /* ----- SMD resistor ----- */
  const smdInput = $("smdInput"), smdReadout = $("smdReadout");
  let smdOhms = null;
  function renderSmd() {
    const raw = smdInput.value.trim();
    if (!raw) { smdReadout.textContent = "—"; smdOhms = null; return; }
    const d = BC.decodeSmd(raw);
    if (!d) { smdReadout.textContent = "invalid"; smdOhms = null; return; }
    smdOhms = d.ohms;
    const series = d.system === "EIA-96" ? "E96" : "E24";
    smdReadout.textContent = `${ohmsKeyword(d.ohms)}Ω · ${d.system}   ${snapLabel(d.ohms, series)}`;
    if (smdSourceRefresh) smdSourceRefresh();
  }
  smdInput.addEventListener("input", renderSmd);
  smdReadout.addEventListener("click", () => copyReadout(smdReadout, smdReadout.textContent.split(" ")[0]));
  const smdSourceRefresh = buildSource($("smdSource"), () => (smdOhms != null ? { keyword: ohmsKeyword(smdOhms), kind: "resistor", mag: smdOhms } : null), true, false);
  smdInput.value = "103";
  renderSmd();
}

/* ============================================================
   5. TOOLS tab (§4.13)
   ============================================================ */
function buildTools() {
  const num = (v) => parseFloat(String(v).replace(/,/g, ""));
  function field(parent, label, def, options) {
    const row = el("div", "trow");
    const l = el("label", "lbl"); l.textContent = label; row.append(l);
    let inp;
    if (options) { inp = el("select"); options.forEach(([v, t]) => { const o = el("option"); o.value = v; o.textContent = t; inp.appendChild(o); }); if (def != null) inp.value = def; }
    else { inp = document.createElement("input"); inp.type = "text"; inp.inputMode = "decimal"; if (def != null) inp.value = def; }
    row.append(inp); parent.append(row); return inp;
  }
  function out(parent) { const o = el("div", "tool-out"); o.textContent = "—"; o.addEventListener("click", () => copyReadout(o, o.textContent)); parent.append(o); return o; }
  function caveat(parent, txt) { const c = el("p", "caveat"); c.textContent = txt; parent.append(c); }
  // value with an SI suffix (4.7k, 100n, 1u) -> number
  function parseEng(s) {
    const m = String(s).trim().match(/^(-?\d*\.?\d+)\s*([pnuµmkMG]?)/);
    if (!m) return NaN;
    const mult = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, "": 1, k: 1e3, M: 1e6, G: 1e9 }[m[2]];
    return parseFloat(m[1]) * mult;
  }
  const fFmt = (f) => (isFinite(f) ? capKeyword(f * 1e12).replace("uF", "µF") : "—");
  const secFmt = (s) => (s >= 1 ? fmt(s) + " s" : s >= 1e-3 ? fmt(s * 1e3) + " ms" : s >= 1e-6 ? fmt(s * 1e6) + " µs" : fmt(s * 1e9) + " ns");
  const mFmt = (m) => (m >= 1000 ? fmt(m / 1000) + " km" : m >= 1 ? fmt(m) + " m" : fmt(m * 100) + " cm");
  const toLocalInput = (d) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

  /* Ohm's law */
  {
    const b = $("toolOhm");
    const V = field(b, "V [V]", ""), I = field(b, "I [A]", ""), R = field(b, "R [Ω]", "1000"), P = field(b, "P [W]", "");
    const o = out(b);
    const recompute = () => {
      const inp = { V: num(V.value), I: num(I.value), R: num(R.value), P: num(P.value) };
      Object.keys(inp).forEach((k) => { if (!isFinite(inp[k])) inp[k] = null; });
      const r = BC.ohmsLaw(inp);
      o.textContent = `V = ${fmt(r.V)} V\nI = ${fmt(r.I)} A\nR = ${fmt(r.R)} Ω\nP = ${fmt(r.P)} W`;
    };
    [V, I, R, P].forEach((x) => x.addEventListener("input", recompute));
    V.value = "5"; recompute();
  }
  /* LED resistor */
  {
    const b = $("toolLed");
    const Vs = field(b, "Vsupply", "5"), Vf = field(b, "Vf [V]", "2.0"), If = field(b, "If [mA]", "10");
    const o = out(b);
    const recompute = () => {
      const r = BC.ledResistor(num(Vs.value), num(Vf.value), num(If.value) / 1000, "E24");
      if (!isFinite(r.R)) { o.textContent = "—"; return; }
      o.textContent = `R ≈ ${ohmsKeyword(r.R)} Ω (E24, snapped up)\nideal ${fmt(r.Rideal)} Ω\nP ≥ ${fmt(r.Pres * 1000)} mW → use ≥ ${fmt(Math.ceil(r.Pres / 0.125) * 0.125)} W`;
    };
    [Vs, Vf, If].forEach((x) => x.addEventListener("input", recompute));
    recompute();
  }
  /* Voltage divider */
  {
    const b = $("toolDiv");
    const Vin = field(b, "Vin [V]", "5"), R1 = field(b, "R1 [Ω]", "10000"), R2 = field(b, "R2 [Ω]", "10000");
    const o = out(b);
    const recompute = () => {
      const vout = BC.voltageDivider(num(Vin.value), num(R1.value), num(R2.value));
      o.textContent = isFinite(vout) ? `Vout = ${fmt(vout)} V\nratio = ${fmt(vout / num(Vin.value))}` : "—";
    };
    [Vin, R1, R2].forEach((x) => x.addEventListener("input", recompute));
    recompute();
  }
  /* RC / LC */
  {
    const b = $("toolRclc");
    const R = field(b, "R [kΩ]", "1"), C = field(b, "C [nF]", "100"), L = field(b, "L [µH]", "10");
    const o = out(b);
    const recompute = () => {
      const Rohm = num(R.value) * 1e3, Cf = num(C.value) * 1e-9, Lh = num(L.value) * 1e-6;
      const fc = BC.rcCutoff(Rohm, Cf), tau = BC.rcTau(Rohm, Cf), flc = BC.lcResonance(Lh, Cf);
      o.textContent = `RC fc = ${fmt(fc)} Hz\nRC τ = ${fmt(tau * 1e6)} µs\nLC f = ${fmt(flc)} Hz`;
    };
    [R, C, L].forEach((x) => x.addEventListener("input", recompute));
    recompute();
  }
  /* Reactance */
  {
    const b = $("toolReact");
    const f = field(b, "f [kHz]", "10"), C = field(b, "C [nF]", "100"), L = field(b, "L [µH]", "10");
    const o = out(b);
    const recompute = () => {
      const fh = num(f.value) * 1e3, Cf = num(C.value) * 1e-9, Lh = num(L.value) * 1e-6;
      o.textContent = `Xc = ${fmt(BC.reactanceC(fh, Cf))} Ω\nXl = ${fmt(BC.reactanceL(fh, Lh))} Ω`;
    };
    [f, C, L].forEach((x) => x.addEventListener("input", recompute));
    recompute();
  }
  /* Trace width IPC-2221 */
  {
    const b = $("toolTrace");
    const I = field(b, "I [A]", "1"), dT = field(b, "ΔT [°C]", "10");
    const oz = field(b, "Copper", "1", [["0.5", "0.5 oz"], ["1", "1 oz"], ["2", "2 oz"]]);
    const layer = field(b, "Layer", "ext", [["ext", "external"], ["int", "internal"]]);
    const o = out(b);
    const recompute = () => {
      const r = BC.traceWidth(num(I.value), num(dT.value), num(oz.value), layer.value === "ext");
      o.textContent = isFinite(r.width_mm) ? `width = ${fmt(r.width_mil)} mil\n        = ${fmt(r.width_mm)} mm` : "—";
    };
    [I, dT, oz, layer].forEach((x) => x.addEventListener("input", recompute));
    caveat(b, "IPC-2221 estimate. External vs internal differ; bundling, vias and copper purity matter.");
    recompute();
  }
  /* Microstrip / stripline */
  {
    const b = $("toolZ0");
    const w = field(b, "w [mm]", "0.3"), h = field(b, "h/b [mm]", "0.17"), t = field(b, "t [mm]", "0.035"), er = field(b, "εr", "4.3");
    const o = out(b);
    const recompute = () => {
      const ms = BC.microstrip(num(w.value), num(h.value), num(t.value), num(er.value));
      const sl = BC.stripline(num(w.value), num(h.value), num(t.value), num(er.value));
      o.textContent = `microstrip Z₀ ≈ ${fmt(ms)} Ω\nstripline  Z₀ ≈ ${fmt(sl)} Ω`;
    };
    [w, h, t, er].forEach((x) => x.addEventListener("input", recompute));
    caveat(b, "IPC-2141 single-ended estimates with limited validity. Differential impedance is NOT 2×Z₀ (coupling matters); εr varies with frequency/weave. Use your fab's controlled-impedance stackup or a field solver for real diff-pair work.");
    recompute();
  }
  /* Header finder (§4.6) */
  {
    const b = $("toolHeader");
    const pitch = field(b, "Pitch", "2.54mm", [["2.54mm", "2.54 mm"], ["2.00mm", "2.00 mm"], ["1.27mm", "1.27 mm"], ["1.00mm", "1.00 mm"]]);
    const gender = field(b, "Gender", "male", [["male", "male (pin)"], ["female", "female (socket)"]]);
    const rows = field(b, "Rows", "1", [["1", "1"], ["2", "2"]]);
    const pins = field(b, "Pins", "40");
    const angle = field(b, "Orient", "", [["", "straight"], ["ra", "right-angle"], ["smd", "SMD"]]);
    const kw = el("div", "tool-out"); kw.addEventListener("click", () => copyReadout(kw, kw.textContent)); b.append(kw);
    const btns = el("div", "src-btns"); b.append(btns);
    const anchors = BC.DISTRIBUTORS.map((d) => { const a = document.createElement("a"); a.className = "src-btn"; a.target = "_blank"; a.rel = "noopener"; a.textContent = d.label; btns.append(a); return [d, a]; });
    storeGet("hdrPitch", null).then((p) => { if (p) pitch.value = p; recompute(); });
    storeGet("hdrGender", null).then((g) => { if (g) gender.value = g; recompute(); });
    function recompute() {
      const q = BC.headerQuery({ pitch: pitch.value, gender: gender.value, rows: rows.value, pins: pins.value, angle: angle.value });
      kw.textContent = q;
      const enc = encodeURIComponent(q);
      anchors.forEach(([d, a]) => { a.href = d.url(enc); a.title = q; });
    }
    [pitch, gender, rows, pins, angle].forEach((x) => x.addEventListener("input", recompute));
    pitch.addEventListener("change", () => storeSet("hdrPitch", pitch.value));
    gender.addEventListener("change", () => storeSet("hdrGender", gender.value));
    recompute();
  }
  /* Distributor search */
  {
    const b = $("toolDist");
    const part = field(b, "Part no.", "");
    const btns = el("div", "src-btns"); b.append(btns);
    const anchors = BC.DISTRIBUTORS.map((d) => { const a = document.createElement("a"); a.className = "src-btn"; a.target = "_blank"; a.rel = "noopener"; a.textContent = d.label; btns.append(a); return [d, a]; });
    function recompute() {
      const q = part.value.trim();
      const enc = encodeURIComponent(q);
      anchors.forEach(([d, a]) => { a.href = d.url(enc); a.title = q; a.classList.toggle("is-off", !q); });
    }
    part.addEventListener("input", recompute);
    caveat(b, "Free-text search across distributors — part number, keyword, or value.");
    recompute();
  }
  /* Amazon search */
  {
    const b = $("toolAmazon");
    const term = field(b, "Search", "");
    const btns = el("div", "src-btns"); b.append(btns);
    const anchors = BC.AMAZON.map((d) => { const a = document.createElement("a"); a.className = "src-btn"; a.target = "_blank"; a.rel = "noopener"; a.textContent = d.label; btns.append(a); return [d, a]; });
    function recompute() {
      const q = term.value.trim();
      const enc = encodeURIComponent(q);
      anchors.forEach(([d, a]) => { a.href = d.url(enc); a.title = q; a.classList.toggle("is-off", !q); });
    }
    term.addEventListener("input", recompute);
    caveat(b, "Free-text Amazon search — modules, tools, kits, connectors. Pick your regional store.");
    recompute();
  }
  /* KiCad footprint / symbol finder */
  {
    const b = $("toolFootprint");
    const part = field(b, "Part no.", "");
    const btns = el("div", "src-btns"); b.append(btns);
    const anchors = BC.FOOTPRINTS.map((d) => { const a = document.createElement("a"); a.className = "src-btn"; a.target = "_blank"; a.rel = "noopener"; a.textContent = d.label; btns.append(a); return [d, a]; });
    function recompute() {
      const q = part.value.trim();
      const enc = encodeURIComponent(q);
      anchors.forEach(([d, a]) => { a.href = d.url(enc); a.title = q; a.classList.toggle("is-off", !q); });
    }
    part.addEventListener("input", recompute);
    caveat(b, "Enter a manufacturer part number to jump to its KiCad footprint, symbol & 3D model on each library.");
    recompute();
  }
  /* Resistor / capacitor combos */
  {
    const b = $("toolCombo");
    const comp = field(b, "Type", "R", [["R", "Resistor (Ω)"], ["C", "Capacitor"]]);
    const vals = field(b, "Values", "10k, 4.7k, 1k");
    const o = out(b);
    const parseList = (s) => String(s).split(/[,\s]+/).map((x) => x.trim()).filter(Boolean).map(parseEng).filter((v) => isFinite(v));
    const recompute = () => {
      const list = parseList(vals.value);
      if (!list.length) { o.textContent = "—"; return; }
      if (comp.value === "R") {
        const par = BC.combineParallel(list), ser = BC.combineSeries(list);
        o.textContent = `${list.length} resistors\nparallel = ${ohmsKeyword(par)} Ω  ${snapLabel(par, "E24")}\nseries   = ${ohmsKeyword(ser)} Ω  ${snapLabel(ser, "E24")}`;
      } else {
        // capacitors: parallel adds, series is the reciprocal sum
        const par = BC.combineSeries(list), ser = BC.combineParallel(list);
        o.textContent = `${list.length} capacitors\nparallel = ${fFmt(par)}\nseries   = ${fFmt(ser)}`;
      }
    };
    comp.addEventListener("change", () => { vals.value = comp.value === "R" ? "10k, 4.7k, 1k" : "100n, 100n, 1u"; recompute(); });
    vals.addEventListener("input", recompute);
    caveat(b, "Comma/space separated. SI suffixes: p n u µ m k M G (e.g. 4.7k, 100n).");
    recompute();
  }
  /* Frequency · period · wavelength */
  {
    const b = $("toolFreq");
    const f = field(b, "Freq", "16");
    const u = field(b, "Unit", "MHz", [["Hz", "Hz"], ["kHz", "kHz"], ["MHz", "MHz"], ["GHz", "GHz"]]);
    const mult = { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9 };
    const o = out(b);
    const recompute = () => {
      const hz = num(f.value) * mult[u.value];
      if (!(hz > 0)) { o.textContent = "—"; return; }
      o.textContent = `period = ${secFmt(BC.periodOf(hz))}\nλ (free space) = ${mFmt(BC.wavelengthOf(hz))}`;
    };
    [f, u].forEach((x) => x.addEventListener("input", recompute));
    caveat(b, "Wavelength is free-space (c). Divide by √εr (or × velocity factor) for a cable/medium.");
    recompute();
  }
  /* Battery life */
  {
    const b = $("toolBatt");
    const cap = field(b, "Cap [mAh]", "2000"), load = field(b, "Load [mA]", "50"), der = field(b, "Derate [%]", "80");
    const o = out(b);
    const recompute = () => {
      const h = BC.batteryLife(num(cap.value), num(load.value), num(der.value));
      if (!isFinite(h) || h <= 0) { o.textContent = "—"; return; }
      const d = Math.floor(h / 24);
      o.textContent = `runtime ≈ ${fmt(h)} h\n        ≈ ${d} d ${fmt(h - d * 24)} h`;
    };
    [cap, load, der].forEach((x) => x.addEventListener("input", recompute));
    caveat(b, "Derating accounts for real-world losses (voltage cutoff, self-discharge, temperature). A rough guide.");
    recompute();
  }
  /* Epoch ⇄ datetime */
  {
    const b = $("toolEpoch");
    const ep = field(b, "Epoch", "");
    const u = field(b, "Unit", "s", [["s", "seconds"], ["ms", "ms"]]);
    const dt = field(b, "Datetime", ""); dt.type = "datetime-local";
    const nowRow = el("div", "trow"); const sp = el("label", "lbl"); sp.textContent = "";
    const nowBtn = el("button", "mini-btn"); nowBtn.textContent = "set to now"; nowRow.append(sp, nowBtn); b.append(nowRow);
    const o = out(b);
    const show = (ms) => { const d = new Date(ms); o.textContent = `UTC   ${d.toISOString()}\nlocal ${d.toLocaleString()}`; };
    const fromEpoch = () => {
      const v = num(ep.value); if (!isFinite(v)) { o.textContent = "—"; return; }
      const ms = u.value === "ms" ? v : v * 1000;
      show(ms); dt.value = toLocalInput(new Date(ms));
    };
    const fromDt = () => {
      if (!dt.value) return;
      const ms = new Date(dt.value).getTime();
      ep.value = u.value === "ms" ? String(ms) : String(Math.round(ms / 1000));
      show(ms);
    };
    ep.addEventListener("input", fromEpoch);
    u.addEventListener("change", fromEpoch);
    dt.addEventListener("input", fromDt);
    nowBtn.addEventListener("click", (e) => { e.preventDefault(); const now = Date.now(); ep.value = u.value === "ms" ? String(now) : String(Math.round(now / 1000)); fromEpoch(); });
    ep.value = String(Math.round(Date.now() / 1000)); fromEpoch();
  }
  /* Package sizes — rendered at physical size */
  {
    const b = $("toolPkg");
    caveat(b, "Rendered at physical size at 100% browser zoom (approximate — depends on your display DPI).");
    const wrap = el("div", "pkg-ref");
    BC.PACKAGES.forEach(([imp, met, size, w, h]) => {
      const row = el("div", "pkg-row");
      const rect = el("div", "pkg-rect");
      rect.style.width = w + "mm"; rect.style.height = h + "mm";
      const lbl = el("div", "pkg-lbl");
      lbl.innerHTML = `<b>${imp}</b> (${met}) · ${size} mm`;
      row.append(rect, lbl); wrap.append(row);
    });
    b.append(wrap);
  }
}

/* ============================================================
   6. SHAPE tab — to-scale shape visualiser (2D / drawing / 3D)
   ============================================================ */
function buildShapes() {
  const COL = {
    line: "#2c313b", lineSoft: "#242832", txt: "#e6e8ec", dim: "#8b929e",
    faint: "#5b626d", amber: "#ffb84d", amberDeep: "#f59e1b", teal: "#5fd1c4",
    inset: "#0e1014", panel: "#1c1f26",
    face: "rgba(245,158,27,0.16)", faceLite: "rgba(245,158,27,0.24)",
    faceDark: "rgba(245,158,27,0.07)", fill2d: "rgba(245,158,27,0.10)",
  };

  const CARD = BC.CARD_MM;             // { w: 85.6, h: 53.98 }
  const UNITS = [["mm", "mm"], ["cm", "cm"], ["in", "inch"]];

  // Shape catalogue: chip label + the fields each type exposes.
  const TYPES = [
    { id: "rect", label: "Rect", fields: [
      ["w", "Width", "45"], ["h", "Height", "7"], ["r", "Corner r", "0"] ] },
    { id: "circle", label: "Circle", fields: [ ["d", "Diameter", "20"] ] },
    { id: "ellipse", label: "Ellipse", fields: [
      ["major", "Major (w)", "30"], ["minor", "Minor (h)", "15"] ] },
    { id: "polygon", label: "Polygon", fields: [
      ["n", "Sides", "6"], ["size", "Size", "10"],
      ["mode", "Measured", "flats", [["side", "per side"], ["flats", "across flats"], ["corners", "across corners"]]] ] },
    { id: "triangle", label: "Triangle", fields: [
      ["a", "Side a", "30"], ["b", "Side b", "40"], ["c", "Side c", "50"] ] },
    { id: "profile", label: "Profile", fields: [
      ["path", "Path", "r45 u7 l15 u8 l30", "text"] ] },
  ];

  // ---- state (persisted where useful) ----
  let type = "rect", unit = "mm", mode = "2d";
  let depth = "3";
  let ppmm = BC.NOMINAL_PPMM, calibMethod = "nominal (96 dpi guess)";
  const vals = {}; // "type.field" -> string
  TYPES.forEach((t) => t.fields.forEach(([f, , def]) => { vals[t.id + "." + f] = def; }));
  const v = (k) => vals[k];

  const dpr = () => window.devicePixelRatio || 1;

  // DOM handles
  const typeRow = $("shapeTypeRow"), inputWrap = $("shapeInputs");
  const canvas = $("shapeCanvas"), ctx = canvas.getContext("2d");
  const scroll = $("shapeScroll");
  const scaleEl = $("shapeScale"), noteEl = $("shapeNote");
  const calibBox = $("shapeCalibBox");
  const modeSeg = $("shapeMode");

  // Default is TRUE 1:1 (ruler-accurate); Fit shrinks an oversized shape to the view.
  let fitMode = false;
  let lastCanvasKey = ""; // recenter the scroll only when the drawing size changes

  // ---- unit helpers ----
  const mm = (val) => BC.toMm(parseNum(val), unit);
  const back = (mmVal) => mmVal / BC.MM_PER[unit];            // mm -> display unit
  const fmtLen = (mmVal) => `${fmt(back(mmVal))} ${unit}`;

  // ---- build the current shape from inputs ----
  function currentShape() {
    switch (type) {
      case "rect": return BC.shapeRect(mm(v("rect.w")), mm(v("rect.h")), mm(v("rect.r") || "0"));
      case "circle": return BC.shapeCircle(mm(v("circle.d")));
      case "ellipse": return BC.shapeEllipse(mm(v("ellipse.major")), mm(v("ellipse.minor")));
      case "polygon": return BC.shapeRegularPolygon(parseNum(v("polygon.n")), mm(v("polygon.size")), v("polygon.mode"));
      case "triangle": return BC.shapeTriangleSSS(mm(v("triangle.a")), mm(v("triangle.b")), mm(v("triangle.c")));
      case "profile": return BC.shapeProfile(v("profile.path"), (n) => BC.toMm(n, unit));
      default: return null;
    }
  }

  /* ---------- canvas sizing (crisp on HiDPI) ---------- */
  // Size the canvas to an explicit CSS size, crisp on HiDPI. The canvas can be
  // larger than its scroll viewport (that's how true 1:1 pans instead of shrinks).
  function sizeCanvasTo(cssW, cssH) {
    const r = dpr();
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * r);
    canvas.height = Math.round(cssH * r);
    ctx.setTransform(r, 0, 0, r, 0, 0); // now draw in CSS px
    return { w: cssW, h: cssH };
  }
  const viewH = () => scroll.clientHeight || (isDetached ? 360 : 240);
  const viewW = () => Math.max(200, scroll.clientWidth || 300);

  /* ---------- low-level draw helpers ---------- */
  function arrowHead(a, b, size) {
    // filled arrowhead at point b, pointing from a->b
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - size * Math.cos(ang - 0.4), b.y - size * Math.sin(ang - 0.4));
    ctx.lineTo(b.x - size * Math.cos(ang + 0.4), b.y - size * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }

  function label(text, x, y) {
    ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
    const w = ctx.measureText(text).width;
    ctx.fillStyle = COL.inset;
    ctx.fillRect(x - w / 2 - 3, y - 7, w + 6, 14);
    ctx.fillStyle = COL.txt;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
  }

  // Dimension between two screen points, offset outward from `centroid`.
  function dim(a, b, centroid, text, offPx) {
    offPx = offPx == null ? 16 : offPx;
    let nx = -(b.y - a.y), ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
    // flip so the normal points away from the shape
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((mx - centroid.x) * nx + (my - centroid.y) * ny < 0) { nx = -nx; ny = -ny; }
    const a2 = { x: a.x + nx * offPx, y: a.y + ny * offPx };
    const b2 = { x: b.x + nx * offPx, y: b.y + ny * offPx };
    ctx.strokeStyle = COL.dim; ctx.fillStyle = COL.dim; ctx.lineWidth = 1;
    // extension lines
    ctx.beginPath();
    ctx.moveTo(a.x + nx * 3, a.y + ny * 3); ctx.lineTo(a2.x + nx * 4, a2.y + ny * 4);
    ctx.moveTo(b.x + nx * 3, b.y + ny * 3); ctx.lineTo(b2.x + nx * 4, b2.y + ny * 4);
    ctx.stroke();
    // dimension line + arrowheads
    ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    arrowHead(b2, a2, 6); arrowHead(a2, b2, 6);
    label(text, (a2.x + b2.x) / 2 + nx * 8, (a2.y + b2.y) / 2 + ny * 8);
  }

  // Angle arc + degree label at screen vertex `c`, between edges to p & q.
  function angleMark(c, p, q, text) {
    const a1 = Math.atan2(p.y - c.y, p.x - c.x);
    const a2 = Math.atan2(q.y - c.y, q.x - c.x);
    let d = a2 - a1;
    while (d <= -Math.PI) d += 2 * Math.PI;
    while (d > Math.PI) d -= 2 * Math.PI;
    const rad = 18;
    ctx.strokeStyle = COL.teal; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(c.x, c.y, rad, a1, a1 + d, d < 0); ctx.stroke();
    const midA = a1 + d / 2;
    ctx.fillStyle = COL.teal;
    ctx.font = "9px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, c.x + Math.cos(midA) * (rad + 11), c.y + Math.sin(midA) * (rad + 11));
  }

  function centroidOf(pts) {
    let x = 0, y = 0; for (const p of pts) { x += p.x; y += p.y; }
    return { x: x / pts.length, y: y / pts.length };
  }

  /* ---------- main render ---------- */
  function render() {
    const shape = currentShape();
    noteEl.textContent = (shape && shape.note) || "";
    const vW = viewW(), vH = viewH();
    if (!shape || !shape.outline.length) {
      const g = sizeCanvasTo(vW, vH);
      ctx.clearRect(0, 0, g.w, g.h);
      scaleEl.textContent = "—";
      return;
    }

    const is3d = mode === "3d";
    const isTech = mode === "tech";
    const depthMm = is3d ? Math.max(0, mm(depth) || 0) : 0;

    // bounding box of everything we'll draw; in 3D include the receding depth
    const off = is3d ? projOffset(depthMm) : { x: 0, y: 0 };
    const fitPts = is3d
      ? shape.outline.concat(shape.outline.map((p) => ({ x: p.x + off.x, y: p.y + off.y })))
      : shape.outline;
    const bb = BC.bboxOf(fitPts);
    const pad = isTech ? 46 : (is3d ? 30 : 28);

    // Choose the scale. Default: TRUE 1:1 (scale = calibrated px/mm) and let the
    // canvas grow past the viewport so it scrolls. Fit: shrink to the viewport.
    let scale, cssW, cssH;
    if (fitMode) {
      const fit = Math.min((vW - 2 * pad) / (bb.w || 1), (vH - 2 * pad) / (bb.h || 1));
      scale = Math.min(ppmm, fit);
      cssW = vW; cssH = vH;
    } else {
      scale = ppmm; // exact physical scale
      cssW = Math.max(vW, Math.ceil(bb.w * scale + 2 * pad));
      cssH = Math.max(vH, Math.ceil(bb.h * scale + 2 * pad));
    }
    const g = sizeCanvasTo(cssW, cssH);
    ctx.clearRect(0, 0, g.w, g.h);

    const overflow = cssW > vW + 1 || cssH > vH + 1;
    const ratio = scale / ppmm; // displayed / real
    if (ratio >= 0.999) {
      scaleEl.innerHTML = `<b>1 : 1</b> · ${is3d ? "front face " : ""}true scale · ${calibMethod}` +
        (overflow ? " · scroll to pan" : "");
      scaleEl.classList.remove("scaled");
    } else {
      scaleEl.innerHTML = `<b>1 : ${(1 / ratio).toFixed(2)}</b> · fit to view (tap ⤢ Fit to toggle)`;
      scaleEl.classList.add("scaled");
    }

    // model(mm, +y up) -> screen(px, +y down), centred in the canvas
    const cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2;
    const ox = g.w / 2, oy = g.h / 2;
    const S = (p) => ({ x: ox + (p.x - cx) * scale, y: oy - (p.y - cy) * scale });

    if (is3d) draw3D(shape, S, off);
    else draw2D(shape, S, scale, isTech);

    // recentre the scroll on the shape when the drawing size changed
    const key = `${cssW}x${cssH}`;
    if (key !== lastCanvasKey) {
      lastCanvasKey = key;
      scroll.scrollLeft = Math.max(0, (cssW - vW) / 2);
      scroll.scrollTop = Math.max(0, (cssH - vH) / 2);
    }
  }

  // Oblique/cabinet depth vector in model mm (recedes up-right, ½ foreshorten).
  function projOffset(depthMm) {
    const k = 0.5, a = Math.PI / 6; // 30°
    return { x: depthMm * k * Math.cos(a), y: depthMm * k * Math.sin(a) };
  }

  /* ---------- 2D + technical drawing ---------- */
  function outlinePath(shape, S) {
    ctx.beginPath();
    if (shape.kind === "round") {
      const c = S({ x: 0, y: 0 });
      const rx = shape.round.rx, ry = shape.round.ry;
      // scale is uniform; recover it from a unit step
      const sx = S({ x: 1, y: 0 }).x - c.x;
      ctx.ellipse(c.x, c.y, rx * sx, ry * sx, 0, 0, 2 * Math.PI);
    } else if (shape.type === "rect" && shape.radius > 0) {
      const p = shape.outline.map(S);
      const rr = shape.radius * (S({ x: 1, y: 0 }).x - S({ x: 0, y: 0 }).x);
      roundRectPath(p, rr);
    } else {
      shape.outline.forEach((pt, i) => { const s = S(pt); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.closePath();
    }
  }

  function roundRectPath(p, r) {
    // p: 4 screen corners (bl,br,tr,tl). Clamp r to half the shortest side.
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const cur = p[i], prev = p[(i - 1 + n) % n], next = p[(i + 1) % n];
      const v1 = norm(sub(prev, cur)), v2 = norm(sub(next, cur));
      const rr = Math.min(r, dist(cur, prev) / 2, dist(cur, next) / 2);
      const a = add(cur, mul(v1, rr)), b = add(cur, mul(v2, rr));
      if (i === 0) ctx.moveTo(a.x, a.y); else ctx.lineTo(a.x, a.y);
      ctx.quadraticCurveTo(cur.x, cur.y, b.x, b.y);
    }
    ctx.closePath();
  }
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const norm = (a) => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };

  function draw2D(shape, S, scale, isTech) {
    // body
    outlinePath(shape, S);
    ctx.fillStyle = COL.fill2d; ctx.fill();
    ctx.strokeStyle = COL.amber; ctx.lineWidth = 1.6;
    ctx.shadowColor = "rgba(255,184,77,0.35)"; ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (!isTech) { drawSimpleDims(shape, S); return; }
    drawTechDims(shape, S, scale);
  }

  // light annotation in plain 2D: just the bounding size, unobtrusive
  function drawSimpleDims(shape, S) {
    const bb = shape.bbox;
    ctx.fillStyle = COL.dim;
    ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    const c = S({ x: (bb.minX + bb.maxX) / 2, y: bb.minY });
    let t;
    if (shape.kind === "round" && shape.type === "circle") t = `⌀ ${fmtLen(shape.round.rx * 2)}`;
    else t = `${fmtLen(bb.w)} × ${fmtLen(bb.h)}`;
    ctx.fillText(t, c.x, c.y + 8);
  }

  function drawTechDims(shape, S, scale) {
    const cScreen = centroidOf(shape.outline.map(S));
    if (shape.type === "rect") {
      const p = shape.outline.map(S); // bl,br,tr,tl
      dim(p[0], p[1], cScreen, fmtLen(shape.bbox.w));   // width (bottom)
      dim(p[1], p[2], cScreen, fmtLen(shape.bbox.h));   // height (right)
      if (shape.radius > 0) {
        const tl = S(shape.outline[3]);
        label("r " + fmtLen(shape.radius), tl.x + 26, tl.y + 12);
      }
    } else if (shape.type === "circle") {
      diameterDim(shape, S, "⌀ ");
    } else if (shape.type === "ellipse") {
      const c = S({ x: 0, y: 0 });
      dim(S({ x: -shape.round.rx, y: 0 }), S({ x: shape.round.rx, y: 0 }), { x: c.x, y: c.y + 9999 }, fmtLen(shape.round.rx * 2));
      dim(S({ x: 0, y: -shape.round.ry }), S({ x: 0, y: shape.round.ry }), { x: c.x + 9999, y: c.y }, fmtLen(shape.round.ry * 2));
    } else if (shape.type === "polygon") {
      const p = shape.outline.map(S);
      dim(p[0], p[1], cScreen, fmtLen(shape.sideLen));
      const a = shape.angles[0];
      angleMark(S(a), p[shape.outline.length - 1], p[1], a.deg.toFixed(1) + "°");
      const c = S({ x: 0, y: 0 });
      label(`${shape.sides}-gon`, c.x, c.y);
    } else if (shape.type === "triangle") {
      const p = shape.outline.map(S); // A,B,C
      dim(p[0], p[1], cScreen, fmtLen(shape.sides.c));
      dim(p[1], p[2], cScreen, fmtLen(shape.sides.a));
      dim(p[2], p[0], cScreen, fmtLen(shape.sides.b));
      const ang = shape.angles;
      angleMark(p[0], p[2], p[1], ang[0].deg.toFixed(1) + "°");
      angleMark(p[1], p[0], p[2], ang[1].deg.toFixed(1) + "°");
      angleMark(p[2], p[1], p[0], ang[2].deg.toFixed(1) + "°");
    } else if (shape.type === "profile") {
      const p = shape.outline.map(S);
      for (let i = 0; i < p.length; i++) {
        const j = (i + 1) % p.length;
        const segMm = dist(shape.outline[i], shape.outline[j]); // outline is in mm
        dim(p[i], p[j], cScreen, fmtLen(segMm), 12);
      }
    }
  }

  function diameterDim(shape, S, prefix) {
    const c = S({ x: 0, y: 0 });
    const r = shape.round.rx * (S({ x: 1, y: 0 }).x - c.x);
    ctx.strokeStyle = COL.dim; ctx.fillStyle = COL.dim; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x - r, c.y); ctx.lineTo(c.x + r, c.y); ctx.stroke();
    arrowHead({ x: c.x, y: c.y }, { x: c.x - r, y: c.y }, 6);
    arrowHead({ x: c.x, y: c.y }, { x: c.x + r, y: c.y }, 6);
    label(prefix + fmtLen(shape.round.rx * 2), c.x, c.y - 10);
  }

  /* ---------- 3D oblique extrusion ---------- */
  function draw3D(shape, S, off) {
    const front = shape.outline;
    const back = shape.outline.map((p) => ({ x: p.x + off.x, y: p.y + off.y }));
    const fS = front.map(S), bS = back.map(S);
    const n = front.length;

    // back face
    ctx.beginPath(); bS.forEach((s, i) => (i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y)));
    ctx.closePath(); ctx.fillStyle = COL.faceDark; ctx.fill();
    ctx.strokeStyle = COL.lineSoft; ctx.lineWidth = 1; ctx.stroke();

    // side faces
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      ctx.beginPath();
      ctx.moveTo(fS[i].x, fS[i].y); ctx.lineTo(fS[j].x, fS[j].y);
      ctx.lineTo(bS[j].x, bS[j].y); ctx.lineTo(bS[i].x, bS[i].y); ctx.closePath();
      ctx.fillStyle = COL.face; ctx.fill();
      ctx.strokeStyle = COL.line; ctx.lineWidth = 0.8; ctx.stroke();
    }

    // front face
    ctx.beginPath(); fS.forEach((s, i) => (i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y)));
    ctx.closePath(); ctx.fillStyle = COL.faceLite; ctx.fill();
    ctx.strokeStyle = COL.amber; ctx.lineWidth = 1.6; ctx.stroke();

    // depth label along the first connector
    const a = fS[0], b = bS[0];
    ctx.fillStyle = COL.teal;
    ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("d " + fmtLen(mm(depth) || 0), (a.x + b.x) / 2 + 6, (a.y + b.y) / 2);
  }

  /* ---------- inputs UI ---------- */
  function buildTypeChips() {
    typeRow.innerHTML = "";
    TYPES.forEach((t) => {
      const b = el("button", "chip" + (t.id === type ? " is-active" : ""));
      b.textContent = t.label;
      b.addEventListener("click", () => { type = t.id; storeSet("shapeType", type); buildTypeChips(); buildInputs(); render(); });
      typeRow.appendChild(b);
    });
  }

  function buildInputs() {
    inputWrap.innerHTML = "";
    const spec = TYPES.find((t) => t.id === type);
    // unit selector (shared)
    const uRow = el("div", "trow");
    const uLab = el("label", "lbl"); uLab.textContent = "Unit";
    const uSel = el("select");
    UNITS.forEach(([val, t]) => { const o = el("option"); o.value = val; o.textContent = t; uSel.appendChild(o); });
    uSel.value = unit;
    uSel.addEventListener("change", () => { unit = uSel.value; storeSet("shapeUnit", unit); render(); });
    uRow.append(uLab, uSel); inputWrap.append(uRow);

    // per-type fields
    spec.fields.forEach(([f, lab, def, kind]) => {
      const key = type + "." + f;
      const row = el("div", "trow");
      const l = el("label", "lbl"); l.textContent = lab; row.append(l);
      let inp;
      if (Array.isArray(kind)) { // select
        inp = el("select");
        kind.forEach(([val, t]) => { const o = el("option"); o.value = val; o.textContent = t; inp.appendChild(o); });
        inp.value = vals[key];
        inp.addEventListener("change", () => { vals[key] = inp.value; render(); });
      } else {
        inp = document.createElement("input");
        inp.type = "text"; inp.inputMode = kind === "text" ? "text" : "decimal";
        inp.value = vals[key];
        if (f === "path") inp.placeholder = "r45 u7 l15 u8 l30";
        inp.addEventListener("input", () => { vals[key] = inp.value; render(); });
      }
      row.append(inp); inputWrap.append(row);
    });

    // depth (only meaningful for 3D, but always editable)
    const dRow = el("div", "trow");
    const dLab = el("label", "lbl"); dLab.textContent = "Depth (3D)";
    const dInp = document.createElement("input");
    dInp.type = "text"; dInp.inputMode = "decimal"; dInp.value = depth;
    dInp.addEventListener("input", () => { depth = dInp.value; if (mode === "3d") render(); });
    dRow.append(dLab, dInp); inputWrap.append(dRow);

    if (type === "profile") {
      const c = el("p", "caveat");
      c.textContent = "Path = turtle moves from a start point, auto-closed: r/l/u/d + length (right/left/up/down), or a<deg>:<len> for an angled move. e.g. r45 u7 l15 u8 l30";
      inputWrap.append(c);
    }
  }

  /* ---------- calibration drawer ---------- */
  let calibOpen = false;
  function toggleCalib() {
    calibOpen = !calibOpen;
    calibBox.hidden = !calibOpen;
    if (calibOpen) buildCalib();
  }
  function setPpmm(val, method) {
    if (!(val > 0)) return;
    ppmm = val; calibMethod = method;
    storeSet("shapePpmm", ppmm); storeSet("shapeCalibMethod", method);
    render();
  }
  function buildCalib() {
    calibBox.innerHTML = "";
    const cur = el("div", "calib-cur");
    cur.innerHTML = `current: <b>${ppmm.toFixed(2)}</b> px/mm · ${calibMethod}`;
    calibBox.append(cur);

    // --- card method ---
    const h1 = el("div", "calib-h"); h1.textContent = "1 · Match a bank card (85.6 mm)";
    calibBox.append(h1);
    const cardWrap = el("div", "calib-card-wrap");
    const card = el("div", "calib-card");
    const cardTxt = el("span"); cardTxt.textContent = "bank card"; card.append(cardTxt);
    cardWrap.append(card); calibBox.append(cardWrap);
    const rng = document.createElement("input");
    rng.type = "range"; rng.min = "120"; rng.max = "620"; rng.step = "1";
    rng.value = String(Math.round(ppmm * CARD.w));
    const drawCard = () => {
      const wPx = parseFloat(rng.value);
      card.style.width = wPx + "px";
      card.style.height = (wPx * CARD.h / CARD.w) + "px";
    };
    rng.addEventListener("input", () => { drawCard(); setPpmm(parseFloat(rng.value) / CARD.w, "card-matched"); cur.innerHTML = `current: <b>${ppmm.toFixed(2)}</b> px/mm · ${calibMethod}`; });
    calibBox.append(rng);
    drawCard();

    // --- resolution method ---
    const h2 = el("div", "calib-h"); h2.textContent = "2 · Screen resolution + diagonal";
    calibBox.append(h2);
    const mkRow = (labTxt, val) => {
      const row = el("div", "trow");
      const l = el("label", "lbl"); l.textContent = labTxt;
      const i = document.createElement("input"); i.type = "text"; i.inputMode = "decimal"; i.value = val;
      row.append(l, i); calibBox.append(row); return i;
    };
    const rw = mkRow("Width px", String(Math.round(screen.width * dpr())));
    const rh = mkRow("Height px", String(Math.round(screen.height * dpr())));
    const rd = mkRow("Diagonal in", "24");
    const dprNote = el("p", "caveat");
    dprNote.textContent = `Detected device-pixel-ratio ${dpr()}. Width/Height prefilled from your screen (physical pixels). Enter the panel's diagonal in inches.`;
    calibBox.append(dprNote);
    const useRes = el("button", "mini-btn"); useRes.textContent = "Compute & use";
    useRes.addEventListener("click", () => {
      const p = BC.ppmmFromResolution(parseNum(rw.value), parseNum(rh.value), parseNum(rd.value), dpr());
      if (p) { setPpmm(p, "resolution"); buildCalib(); }
    });
    const reset = el("button", "mini-btn"); reset.textContent = "Reset to nominal";
    reset.addEventListener("click", () => { setPpmm(BC.NOMINAL_PPMM, "nominal (96 dpi guess)"); buildCalib(); });
    const btnRow = el("div", "calib-btns"); btnRow.append(useRes, reset); calibBox.append(btnRow);
  }

  /* ---------- PNG export ---------- */
  function exportPng() {
    try {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const name = `shape-${type}-${(v(type + ".w") || v(type + ".d") || "")}${unit}`.replace(/[^\w.-]+/g, "");
        a.href = url; a.download = (name || "shape") + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
    } catch (_) { noteEl.textContent = "PNG export blocked here — try the ⧉ pop-out window"; }
  }

  /* ---------- wire up ---------- */
  modeSeg.querySelectorAll(".seg-btn").forEach((b) => {
    b.addEventListener("click", () => {
      mode = b.dataset.mode;
      modeSeg.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("is-active", x === b));
      render();
    });
  });
  $("shapePng").addEventListener("click", exportPng);
  $("shapeCalib").addEventListener("click", toggleCalib);
  const fitBtn = $("shapeFit");
  fitBtn.addEventListener("click", () => {
    fitMode = !fitMode;
    fitBtn.classList.toggle("is-active", fitMode);
    fitBtn.textContent = fitMode ? "⤢ Fit ✓" : "⤢ Fit";
    lastCanvasKey = ""; // force recentre
    render();
  });
  // window resize changes the viewport (fit scaling / true-scale pan room)
  window.addEventListener("resize", () => { if (!$("shapeStage").offsetParent) return; render(); });
  $("shapeCaveat").textContent =
    "Shows at TRUE 1:1 using your calibration (measure it with a ruler — needs 100% browser zoom). If the shape is bigger than the box, scroll to pan, or tap ⤢ Fit to shrink it to view. 3D shows the front face at scale.";

  // load persisted state, then first paint
  (async function initShapes() {
    type = await storeGet("shapeType", "rect");
    unit = await storeGet("shapeUnit", "mm");
    const savedPpmm = await storeGet("shapePpmm", null);
    if (savedPpmm > 0) { ppmm = savedPpmm; calibMethod = await storeGet("shapeCalibMethod", "calibrated"); }
    buildTypeChips();
    buildInputs();
    render();
  })();

  shapeRerender = render;
}

/* ============================================================
   init
   ============================================================ */
(async function init() {
  lastPkg = await storeGet("pkg", "0402");
  buildCategoryChips();
  renderConvertMode();
  // a value sent from the page (right-click / floating card) auto-fills the converter
  const pend = await storeGet("pendingImport", null);
  if (pend) {
    chrome.storage.local.remove("pendingImport");
    if (Date.now() - (pend.time || 0) < 300000 && applyImport(pend)) return;
  }
  // a pre-selected tab (e.g. popped out straight into Shape) wins over the default
  const wantTab = new URLSearchParams(location.search).get("tab");
  if (wantTab && [...tabs].some((t) => t.dataset.tab === wantTab)) {
    setActiveTab(wantTab);
    return;
  }
  convFrom.focus();
  convFrom.select();
})();
