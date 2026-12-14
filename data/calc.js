"use strict";
/* ============================================================
   Pure helpers for Calc, Prog mode + Tools tab (§4.11 / §4.13)
   DOM-free, Node-testable. 64-bit uses BigInt.
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  /* ---------- expression calculator (shunting-yard, no eval) ---------- */
  function tokenize(expr) {
    const tokens = [];
    const re = /\s*((?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?|[-+*/^%()])/g;
    let m, last = 0;
    while ((m = re.exec(expr)) !== null) {
      if (m.index !== last) throw new Error("bad");
      tokens.push(m[1]); last = re.lastIndex;
    }
    if (last < expr.trim().length) throw new Error("bad");
    return tokens;
  }
  // Unary minus sits between * and ^ so -2^2 = -(2^2) = -4 (standard maths
  // convention); as a prefix operator it never pops the stack when pushed.
  const PREC = { "+": 2, "-": 2, "*": 3, "/": 3, "%": 3, "u-": 3.5, "^": 4 };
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
      else if (t === "(" || t === "u-") ops.push(t);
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

  /* ---------- programmer's converter ---------- */
  const WIDTH_MASK = (bits) => (1n << BigInt(bits)) - 1n;

  // Parse a string in a given base (or auto by 0x/0b/0o prefix) -> BigInt | null
  function parseInBase(str, base) {
    if (str == null) return null;
    let s = String(str).trim().replace(/\s+/g, "").toLowerCase();
    if (s === "") return null;
    let neg = false;
    if (s[0] === "-") { neg = true; s = s.slice(1); }
    try {
      let v;
      if (base === "auto" || base == null) {
        if (/^0x[0-9a-f]+$/.test(s)) v = BigInt(s);
        else if (/^0b[01]+$/.test(s)) v = BigInt(s);
        else if (/^0o[0-7]+$/.test(s)) v = BigInt(s);
        else if (/^[0-9]+$/.test(s)) v = BigInt(s);
        else return null;
      } else {
        const radix = base === 16 ? "0x" : base === 2 ? "0b" : base === 8 ? "0o" : "";
        if (base === 10) { if (!/^[0-9]+$/.test(s)) return null; v = BigInt(s); }
        else {
          const re = base === 16 ? /^[0-9a-f]+$/ : base === 2 ? /^[01]+$/ : /^[0-7]+$/;
          if (!re.test(s)) return null;
          v = BigInt(radix + s);
        }
      }
      return neg ? -v : v;
    } catch (_) { return null; }
  }

  // Format a BigInt (already masked to width) in the requested base.
  function formatInBase(bi, base, opts) {
    opts = opts || {};
    let s;
    if (base === 16) s = bi.toString(16).toUpperCase();
    else if (base === 2) s = bi.toString(2);
    else if (base === 8) s = bi.toString(8);
    else s = bi.toString(10);
    if (base === 16 && opts.prefix) s = "0x" + s;
    if (base === 2 && opts.prefix) s = "0b" + s;
    if (base === 2 && opts.group) s = s.replace(/\B(?=(.{4})+$)/g, " ");
    return s;
  }

  // Mask an arbitrary BigInt into an unsigned width-bit value.
  function maskWidth(bi, bits) {
    const mask = WIDTH_MASK(bits);
    let v = bi & mask;
    if (v < 0n) v = (v + (1n << BigInt(bits))) & mask;
    return v;
  }

  // Interpret an unsigned width-bit value as signed two's complement.
  function toSigned(bi, bits) {
    const u = maskWidth(bi, bits);
    const signBit = 1n << BigInt(bits - 1);
    return u & signBit ? u - (1n << BigInt(bits)) : u;
  }

  // Bitwise op on two BigInts within a width.
  function bitwise(op, a, b, bits) {
    a = maskWidth(a, bits);
    b = b == null ? 0n : maskWidth(b, bits);
    let r;
    switch (op) {
      case "AND": r = a & b; break;
      case "OR": r = a | b; break;
      case "XOR": r = a ^ b; break;
      case "NOT": r = ~a; break;
      case "<<": r = a << b; break;
      case ">>": r = a >> b; break;
      default: return null;
    }
    return maskWidth(r, bits);
  }

  /* ---------- EE calculators (§4.13) ---------- */
  // Ohm's law: pass any two of {V,I,R,P}; returns full set.
  function ohmsLaw(input) {
    let { V, I, R, P } = input;
    const has = (x) => x != null && isFinite(x);
    for (let pass = 0; pass < 3; pass++) {
      if (!has(V)) {
        if (has(I) && has(R)) V = I * R;
        else if (has(P) && has(I)) V = P / I;
        else if (has(P) && has(R)) V = Math.sqrt(P * R);
      }
      if (!has(I)) {
        if (has(V) && has(R)) I = V / R;
        else if (has(P) && has(V)) I = P / V;
        else if (has(P) && has(R)) I = Math.sqrt(P / R);
      }
      if (!has(R)) {
        if (has(V) && has(I)) R = V / I;
        else if (has(V) && has(P)) R = (V * V) / P;
        else if (has(P) && has(I)) R = P / (I * I);
      }
      if (!has(P)) {
        if (has(V) && has(I)) P = V * I;
        else if (has(I) && has(R)) P = I * I * R;
        else if (has(V) && has(R)) P = (V * V) / R;
      }
    }
    return { V, I, R, P };
  }

  // LED series resistor. Snap R up to next E-series value.
  function ledResistor(Vsupply, Vf, If_A, series) {
    const drop = Vsupply - Vf;
    const Rideal = drop / If_A;
    const snapped = BC.snapUp ? BC.snapUp(Rideal, series || "E24") : null;
    const R = snapped ? snapped.value : Rideal;
    const Iactual = drop / R;
    const Pres = drop * Iactual;
    return { Rideal, R, Iactual, Pres, dissipationIdeal: drop * If_A };
  }

  // Voltage divider: Vout from R1/R2.
  function voltageDivider(Vin, R1, R2) {
    return Vin * (R2 / (R1 + R2));
  }

  const rcCutoff = (R, C) => 1 / (2 * Math.PI * R * C);
  const rcTau = (R, C) => R * C;
  const lcResonance = (L, C) => 1 / (2 * Math.PI * Math.sqrt(L * C));
  const reactanceC = (f, C) => 1 / (2 * Math.PI * f * C);
  const reactanceL = (f, L) => 2 * Math.PI * f * L;

  /* ---------- PCB layout aids (§4.13) ---------- */
  // IPC-2221 trace width. I [A], dT [°C rise], oz [copper weight], ext [external?]
  function traceWidth(I, dT, oz, ext) {
    const k = ext ? 0.048 : 0.024;
    const area_mil2 = Math.pow(I / (k * Math.pow(dT, 0.44)), 1 / 0.725);
    const th_mil = oz * 1.378; // 1 oz ≈ 1.378 mil
    const width_mil = area_mil2 / th_mil;
    return { width_mil, width_mm: width_mil * 0.0254 };
  }

  // IPC-2141 single-ended approximations (all mm).
  const microstrip = (w, h, t, er) =>
    (87 / Math.sqrt(er + 1.41)) * Math.log((5.98 * h) / (0.8 * w + t));
  const stripline = (w, b, t, er) =>
    (60 / Math.sqrt(er)) * Math.log((4 * b) / (0.67 * Math.PI * (0.8 * w + t)));

  // dBm <-> W helper (§4.4, low priority but cheap).
  const dbmToW = (dbm) => Math.pow(10, dbm / 10) / 1000;
  const wToDbm = (w) => 10 * Math.log10(w * 1000);

  /* ---------- component combinations ---------- */
  // Parallel of resistors (or series of capacitors): 1 / Σ(1/x).
  function combineParallel(vals) {
    let inv = 0, n = 0;
    for (const v of vals) { if (v > 0) { inv += 1 / v; n++; } }
    return n ? 1 / inv : NaN;
  }
  // Series of resistors (or parallel of capacitors): Σx.
  function combineSeries(vals) {
    let s = 0, n = 0;
    for (const v of vals) { if (isFinite(v)) { s += v; n++; } }
    return n ? s : NaN;
  }

  /* ---------- frequency / period / wavelength ---------- */
  const SPEED_OF_LIGHT = 299792458; // m/s
  const periodOf = (f) => 1 / f;
  const wavelengthOf = (f, vf) => (SPEED_OF_LIGHT * (vf == null ? 1 : vf)) / f;

  /* ---------- battery life ---------- */
  // capacity [mAh] / load [mA] * derating[%] -> runtime hours
  function batteryLife(capacity_mAh, load_mA, deratePct) {
    const d = deratePct == null ? 100 : deratePct;
    return (capacity_mAh / load_mA) * (d / 100);
  }

  /* ---------- ASCII ---------- */
  const CTRL = ["NUL", "SOH", "STX", "ETX", "EOT", "ENQ", "ACK", "BEL", "BS", "TAB",
    "LF", "VT", "FF", "CR", "SO", "SI", "DLE", "DC1", "DC2", "DC3", "DC4", "NAK",
    "SYN", "ETB", "CAN", "EM", "SUB", "ESC", "FS", "GS", "RS", "US"];
  function asciiInfo(byte) {
    byte = Number(byte) & 0xff;
    if (byte === 32) return { printable: true, char: "space", literal: " " };
    if (byte >= 33 && byte <= 126) return { printable: true, char: String.fromCharCode(byte), literal: String.fromCharCode(byte) };
    if (byte < 32) return { printable: false, name: CTRL[byte] };
    if (byte === 127) return { printable: false, name: "DEL" };
    return { printable: false, name: "ext-" + byte };
  }

  Object.assign(BC, {
    tokenize, evaluate,
    parseInBase, formatInBase, maskWidth, toSigned, bitwise, WIDTH_MASK,
    ohmsLaw, ledResistor, voltageDivider, rcCutoff, rcTau, lcResonance,
    reactanceC, reactanceL, traceWidth, microstrip, stripline, dbmToW, wToDbm,
    combineParallel, combineSeries, SPEED_OF_LIGHT, periodOf, wavelengthOf,
    batteryLife, asciiInfo,
  });
})(typeof self !== "undefined" ? self : globalThis);
