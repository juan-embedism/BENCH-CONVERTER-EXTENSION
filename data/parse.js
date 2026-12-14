"use strict";
/* ============================================================
   parseQuantity(text) — selection lexicon + matcher (§4.9)
   Pure, DOM-free, dependency-free (popup + worker + injection).
   Conservative: no confident match -> null (don't nag).
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  // unit token (already normalised) -> [category, canonical unit]
  // Bare "C"/"F" are ambiguous (Celsius/Coulomb, Fahrenheit/Farad); we treat a
  // bare "F" as Capacitance and require "°" for temperature C/F. "K" is safe.
  const UNIT_MAP = {
    // length
    mil: ["Length", "mil"], thou: ["Length", "mil"],
    mm: ["Length", "mm"], cm: ["Length", "cm"], "µm": ["Length", "µm"],
    m: ["Length", "m"], in: ["Length", "in"], inch: ["Length", "in"], '"': ["Length", "in"],
    ft: ["Length", "ft"], "'": ["Length", "ft"],
    // capacitance
    F: ["Capacitance", "F"], mF: ["Capacitance", "mF"], "µF": ["Capacitance", "µF"],
    nF: ["Capacitance", "nF"], pF: ["Capacitance", "pF"],
    // current
    A: ["Current", "A"], mA: ["Current", "mA"], "µA": ["Current", "µA"], kA: ["Current", "kA"],
    // voltage
    V: ["Voltage", "V"], mV: ["Voltage", "mV"], kV: ["Voltage", "kV"], "µV": ["Voltage", "µV"],
    // resistance
    "Ω": ["Resistance", "Ω"], ohm: ["Resistance", "Ω"], ohms: ["Resistance", "Ω"],
    "kΩ": ["Resistance", "kΩ"], "MΩ": ["Resistance", "MΩ"],
    // power
    W: ["Power", "W"], mW: ["Power", "mW"], kW: ["Power", "kW"], "µW": ["Power", "µW"],
    // frequency
    Hz: ["Frequency", "Hz"], kHz: ["Frequency", "kHz"], MHz: ["Frequency", "MHz"], GHz: ["Frequency", "GHz"],
    // inductance
    H: ["Inductance", "H"], mH: ["Inductance", "mH"], "µH": ["Inductance", "µH"], nH: ["Inductance", "nH"],
    // temperature
    "°C": ["Temp", "°C"], "°F": ["Temp", "°F"], K: ["Temp", "K"],
  };

  // Resistor shorthand common on schematics/BOMs (spec §4.9: k / M).
  // Bare "K" stays Kelvin; bare "m" stays metres.
  UNIT_MAP.k = ["Resistance", "kΩ"];
  UNIT_MAP.M = ["Resistance", "MΩ"];

  // Case-sensitive spelled forms (kohm vs Mohm differ only by case).
  const CASED = {
    kohm: "kΩ", kohms: "kΩ", kOhm: "kΩ", kOhms: "kΩ",
    Mohm: "MΩ", Mohms: "MΩ", MOhm: "MΩ", MOhms: "MΩ",
  };
  // Spelled-out unit words, matched case-insensitively.
  const WORDS = {
    volt: "V", volts: "V", amp: "A", amps: "A", ampere: "A", amperes: "A",
    watt: "W", watts: "W", hertz: "Hz", farad: "F", farads: "F",
    henry: "H", henries: "H", henrys: "H", ohm: "Ω", ohms: "Ω",
    kilohm: "kΩ", kilohms: "kΩ", megohm: "MΩ", megohms: "MΩ",
    inch: "in", inches: "in", foot: "ft", feet: "ft", mils: "mil",
    millimetre: "mm", millimetres: "mm", millimeter: "mm", millimeters: "mm",
    centimetre: "cm", centimetres: "cm", centimeter: "cm", centimeters: "cm",
    metre: "m", metres: "m", meter: "m", meters: "m",
  };

  // Normalise the matched unit string before lookup.
  function normUnit(u) {
    return u
      .replace(/μ/g, "µ") // Greek mu -> micro sign
      .replace(/^u(?=[FAVWH])/, "µ") // uF/uA/uV/uW/uH -> µ…
      .replace(/^um$/, "µm");
  }

  function lookup(raw) {
    const u = normUnit(raw);
    if (UNIT_MAP[u]) return UNIT_MAP[u];
    const alias = CASED[u] || WORDS[u.toLowerCase()];
    return alias ? UNIT_MAP[alias] : null;
  }

  // number (thousands commas / decimal / exponent) + unit word. The number may
  // not touch a letter or digit on its left (so "STM32F4" is not 32 F), and
  // the unit must end at a word boundary (so "5 mmHg" is not 5 mm).
  const QTY_RE = /(?<![A-Za-z0-9.])(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*([A-Za-zµμΩ°"']{1,11})(?![A-Za-z])/g;

  // text -> { value, unit, category } or null. Returns the first number+unit
  // pair that maps to a known unit, scanning past ones that don't.
  function parseQuantity(text) {
    if (text == null) return null;
    const s = String(text).trim()
      .replace(/[−–]/g, "-")          // unicode minus / en dash
      .replace(/℃/g, "°C").replace(/℉/g, "°F")
      .replace(/°\s+([CF])\b/g, "°$1")          // "25° C" -> "25°C"
      .replace(/Ω/g, "Ω");                 // ohm sign -> Greek omega
    QTY_RE.lastIndex = 0;
    let m;
    while ((m = QTY_RE.exec(s)) !== null) {
      const value = parseFloat(m[1].replace(/,/g, ""));
      if (!isFinite(value)) continue;
      const hit = lookup(m[2]);
      if (hit) return { value, unit: hit[1], category: hit[0] };
    }
    return null;
  }

  Object.assign(BC, { parseQuantity, UNIT_MAP });
})(typeof self !== "undefined" ? self : globalThis);
