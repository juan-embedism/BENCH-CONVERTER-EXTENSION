"use strict";
/* ============================================================
   Service worker (§4.9): context-menu "convert selection".
   Uses activeTab + scripting — no always-on content script,
   no broad host permissions.
   ============================================================ */
importScripts("data/eseries.js", "data/units.js", "data/parse.js");

const MENU_ID = "bench-convert-selection";
const SEND_ID = "bench-send-to-converter";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Bench Converter: convert selection",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: SEND_ID,
    title: "Send selection to Bench Converter",
    contexts: ["selection"],
  });
});

// Stash a parsed value for the popup to pick up on next open, and try to open it.
function stashImport(parsed) {
  if (!parsed) return;
  chrome.storage.local.set({
    pendingImport: { value: parsed.value, unit: parsed.unit, category: parsed.category, time: Date.now() },
  });
  if (chrome.action.openPopup) chrome.action.openPopup().catch(() => {});
}

// Floating-card "Open Bench Converter" button posts this.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "bc-import" && msg.payload) stashImport(msg.payload);
});

// Build a small list of useful conversions for a parsed quantity.
function buildConversions(parsed) {
  const cats = self.BC.buildCategories();
  const cat = cats[parsed.category];
  if (!cat) return null;
  const rows = [];
  if (cat.nonLinear) {
    for (const [u] of cat.units) {
      if (u === parsed.unit) continue;
      rows.push({ unit: u, value: self.BC.convertValue(cat, parsed.value, parsed.unit, u) });
    }
  } else {
    for (const [u] of cat.units) {
      if (u === parsed.unit) continue;
      rows.push({ unit: u, value: self.BC.convertValue(cat, parsed.value, parsed.unit, u) });
    }
  }
  return rows;
}

// Number formatting mirrors popup.js fmt() so the card matches the popup.
function fmt(n) {
  if (!isFinite(n)) return "—";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  let s;
  if (abs < 1e-4 || abs >= 1e9) s = n.toExponential(6);
  else { s = parseFloat(n.toPrecision(10)).toString(); if (s.includes(".") && s.split(".")[1].length > 6) s = n.toFixed(6); }
  if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  return s;
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const parsed = self.BC.parseQuantity(info.selectionText || "");

  // "Send to Bench Converter" → stash + open popup (auto-fills on open).
  if (info.menuItemId === SEND_ID) { stashImport(parsed); return; }

  if (info.menuItemId !== MENU_ID || !tab || !tab.id) return;
  const rows = parsed ? buildConversions(parsed) : null;
  const payload = parsed && rows
    ? {
        ok: true,
        title: `${fmt(parsed.value)} ${parsed.unit}`,
        category: parsed.category,
        parsed: { value: parsed.value, unit: parsed.unit, category: parsed.category },
        rows: rows.map((r) => ({ label: `${fmt(r.value)} ${r.unit}`, copy: fmt(r.value) })),
      }
    : { ok: false, raw: (info.selectionText || "").slice(0, 40) };

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: renderCard,
      args: [payload],
    });
  } catch (_) {
    /* page may forbid injection (e.g. chrome:// pages) — fail silently */
  }
});

// Injected into the active tab. Self-contained — builds a floating card using
// the same token palette. Auto-dismiss on click-away / Esc.
function renderCard(data) {
  const ID = "__bench_converter_card__";
  document.getElementById(ID)?.remove();

  const card = document.createElement("div");
  card.id = ID;
  Object.assign(card.style, {
    position: "fixed", zIndex: 2147483647, top: "16px", right: "16px",
    minWidth: "200px", maxWidth: "280px",
    background: "#1c1f26", color: "#e6e8ec",
    border: "1px solid #2c313b", borderRadius: "10px",
    boxShadow: "0 8px 30px rgba(0,0,0,.5)",
    font: "12px ui-monospace, Menlo, Consolas, monospace", padding: "10px 12px",
  });

  const head = document.createElement("div");
  head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;";
  const brand = document.createElement("span");
  brand.textContent = "BENCH CONVERTER";
  brand.style.cssText = "font-size:9px;letter-spacing:1.2px;color:#5b626d;";
  const close = document.createElement("span");
  close.textContent = "✕";
  close.style.cssText = "cursor:pointer;color:#8b929e;padding:0 2px;";
  close.onclick = () => card.remove();
  head.append(brand, close);
  card.append(head);

  if (!data.ok) {
    const none = document.createElement("div");
    none.style.color = "#8b929e";
    none.textContent = data.raw ? `No quantity in "${data.raw}"` : "No quantity detected";
    card.append(none);
  } else {
    const big = document.createElement("div");
    big.textContent = data.title;
    big.style.cssText = "font-size:16px;font-weight:600;color:#ffb84d;text-shadow:0 0 14px rgba(255,184,77,.18);margin-bottom:6px;";
    card.append(big);
    const sub = document.createElement("div");
    sub.textContent = data.category;
    sub.style.cssText = "font-size:9px;color:#5b626d;margin-bottom:6px;";
    card.append(sub);
    for (const r of data.rows) {
      const row = document.createElement("div");
      row.textContent = r.label;
      row.title = "click to copy";
      row.style.cssText = "padding:3px 4px;border-radius:4px;cursor:pointer;display:flex;justify-content:space-between;";
      row.onmouseenter = () => (row.style.background = "#23272f");
      row.onmouseleave = () => (row.style.background = "transparent");
      row.onclick = () => {
        navigator.clipboard?.writeText(r.copy);
        const old = row.style.color;
        row.style.color = "#5fd1c4";
        setTimeout(() => (row.style.color = old), 500);
      };
      card.append(row);
    }
  }

  const open = document.createElement("button");
  open.textContent = data.ok && data.parsed ? "Send to Bench Converter" : "Open Bench Converter";
  open.style.cssText = "margin-top:8px;width:100%;padding:6px;border:1px solid #2c313b;border-radius:6px;background:#23272f;color:#5fd1c4;cursor:pointer;font:inherit;";
  open.onclick = () => {
    if (data.ok && data.parsed) { try { chrome.runtime.sendMessage({ type: "bc-import", payload: data.parsed }); } catch (_) {} }
    card.remove();
  };
  card.append(open);

  document.body.appendChild(card);

  const onKey = (e) => { if (e.key === "Escape") { card.remove(); cleanup(); } };
  const onAway = (e) => { if (!card.contains(e.target)) { card.remove(); cleanup(); } };
  function cleanup() {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("mousedown", onAway, true);
  }
  document.addEventListener("keydown", onKey);
  setTimeout(() => document.addEventListener("mousedown", onAway, true), 0);
}
