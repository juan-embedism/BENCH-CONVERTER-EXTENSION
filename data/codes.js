"use strict";
/* ============================================================
   Component code codecs (§4.2 / §4.3 / §4.10)
   Pure, DOM-free. EIA-96 reuses BC.E96 from eseries.js.
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  /* ---------- tolerance letters (caps) ---------- */
  const CAP_TOL = {
    B: "±0.1pF", C: "±0.25pF", D: "±0.5pF", F: "±1%", G: "±2%",
    J: "±5%", K: "±10%", M: "±20%", Z: "+80/−20%",
  };

  /* ---------- ceramic capacitor EIA code (§4.2) ---------- */
  // 3-digit/2-digit/R code -> { pf, tol } or null
  function decodeCapacitor(code) {
    let s = String(code).trim().toUpperCase();
    let tol = null;
    const t = s.match(/[B-DFGJKMZ]$/); // optional tolerance letter
    if (t && s.length > 2) { tol = t[0]; s = s.slice(0, -1); }
    if (/^\d+R\d+$/.test(s) || /^R\d+$/.test(s) || /^\d+R$/.test(s))
      return { pf: parseFloat(s.replace("R", ".")), tol };
    if (/^\d{2}$/.test(s)) return { pf: parseInt(s, 10), tol }; // literal pF
    const m = s.match(/^(\d)(\d)(\d)$/);
    if (!m) return null;
    const sig = parseInt(s.slice(0, 2), 10);
    const d = parseInt(m[3], 10);
    const mult = d === 8 ? 0.01 : d === 9 ? 0.1 : Math.pow(10, d);
    return { pf: sig * mult, tol };
  }

  // picofarads -> 3-char code string, or null if not representable in 2 sig figs
  function encodeCapacitor(pf) {
    if (!(pf > 0)) return null;
    let m = Math.floor(Math.log10(pf)) - 1; // multiplier exponent
    let sig = Math.round(pf / Math.pow(10, m));
    if (sig >= 100) { sig = Math.round(sig / 10); m++; }
    if (sig < 10) { sig = Math.round(sig * 10); m--; }
    if (m < 0) { const d = m === -1 ? 9 : m === -2 ? 8 : null; return d === null ? null : `${sig}${d}`; }
    if (m > 7) return null;
    return `${sig}${m}`;
  }

  /* ---------- resistor 4-band colour code (§4.3) ---------- */
  // [name, digit|null, multiplierExp|null, tolPct|null]
  const RES_COLORS = [
    ["black", 0, 0, null],
    ["brown", 1, 1, 1],
    ["red", 2, 2, 2],
    ["orange", 3, 3, null],
    ["yellow", 4, 4, null],
    ["green", 5, 5, 0.5],
    ["blue", 6, 6, 0.25],
    ["violet", 7, 7, 0.1],
    ["grey", 8, 8, null],
    ["white", 9, 9, null],
    ["gold", null, -1, 5],
    ["silver", null, -2, 10],
  ];
  const COLOR_HEX = {
    black: "#222", brown: "#7a3b10", red: "#d33", orange: "#e8730c",
    yellow: "#f2c200", green: "#1f9d4d", blue: "#2566d6", violet: "#8a4fd1",
    grey: "#8b929e", white: "#e6e8ec", gold: "#c9a227", silver: "#bfc4cc",
  };
  const byName = (n) => RES_COLORS.find((c) => c[0] === n);
  const digitColor = (d) => RES_COLORS.find((c) => c[1] === d)[0];
  const multColor = (e) => RES_COLORS.find((c) => c[2] === e)[0];
  const tolColor = (p) => (RES_COLORS.find((c) => c[3] === p) || [])[0] || null;

  // bands (3 or 4 colour names) -> { ohms, tolPct } or null
  function decodeResistorBands(bands) {
    if (!Array.isArray(bands) || bands.length < 3) return null;
    const b1 = byName(bands[0]), b2 = byName(bands[1]), b3 = byName(bands[2]);
    if (!b1 || !b2 || !b3 || b1[1] == null || b2[1] == null || b3[2] == null) return null;
    const ohms = (b1[1] * 10 + b2[1]) * Math.pow(10, b3[2]);
    let tolPct = null;
    if (bands[3]) { const b4 = byName(bands[3]); tolPct = b4 ? b4[3] : null; }
    return { ohms, tolPct };
  }

  // ohms (+optional tolerance %) -> 4 colour-band names, or null
  function encodeResistorBands(ohms, tolPct) {
    if (!(ohms > 0)) return null;
    let m = Math.floor(Math.log10(ohms)) - 1;
    let sig = Math.round(ohms / Math.pow(10, m));
    if (sig >= 100) { sig = Math.round(sig / 10); m++; }
    if (sig < 10) { sig = Math.round(sig * 10); m--; }
    const d1 = Math.floor(sig / 10), d2 = sig % 10;
    if (m < -2 || m > 9) return null;
    const t = tolColor(tolPct == null ? 5 : tolPct) || "gold";
    return [digitColor(d1), digitColor(d2), multColor(m), t];
  }

  /* ---------- SMD resistor codes (§4.10) ---------- */
  // EIA-96 multiplier letters
  const EIA96_MULT = {
    Z: 0.001, Y: 0.01, R: 0.01, X: 0.1, S: 0.1, A: 1, B: 10, H: 10,
    C: 100, D: 1000, E: 10000, F: 100000,
  };

  // marking -> { ohms, system } or null
  function decodeSmd(code) {
    let s = String(code).trim().toUpperCase();
    // EIA-96: two digits + multiplier letter
    if (/^\d{2}[A-Z]$/.test(s) && EIA96_MULT[s[2]] !== undefined) {
      const E96 = BC.E96;
      const idx = parseInt(s.slice(0, 2), 10) - 1;
      const base = E96 && E96[idx];
      if (base === undefined) return null;
      return { ohms: base * EIA96_MULT[s[2]], system: "EIA-96" };
    }
    // R decimal notation (3- or 4-char)
    if (/R/.test(s) && /^[0-9R]+$/.test(s)) {
      return { ohms: parseFloat(s.replace("R", ".")), system: s.length >= 4 ? "4-digit" : "3-digit" };
    }
    if (/^\d{4}$/.test(s)) {
      const sig = parseInt(s.slice(0, 3), 10);
      const mult = parseInt(s[3], 10);
      return { ohms: sig * Math.pow(10, mult), system: "4-digit" };
    }
    if (/^\d{3}$/.test(s)) {
      const sig = parseInt(s.slice(0, 2), 10);
      const mult = parseInt(s[2], 10);
      return { ohms: sig * Math.pow(10, mult), system: "3-digit" };
    }
    return null;
  }

  // ohms -> 3-digit SMD marking (best-effort, 2 sig figs), or null
  function encodeSmd3(ohms) {
    if (!(ohms > 0)) return null;
    if (ohms < 10) return String(ohms).replace(".", "R"); // 4.7 -> 4R7
    let m = Math.floor(Math.log10(ohms)) - 1;
    let sig = Math.round(ohms / Math.pow(10, m));
    if (sig >= 100) { sig = Math.round(sig / 10); m++; }
    if (m < 0 || m > 9) return null;
    return `${sig}${m}`;
  }

  Object.assign(BC, {
    CAP_TOL, RES_COLORS, COLOR_HEX, EIA96_MULT,
    decodeCapacitor, encodeCapacitor,
    decodeResistorBands, encodeResistorBands, digitColor, multColor, tolColor,
    decodeSmd, encodeSmd3,
  });
})(typeof self !== "undefined" ? self : globalThis);
