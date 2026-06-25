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

  // Normalise the matched unit string before lookup.
  function normUnit(u) {
    return u
      .replace(/μ/g, "µ") // Greek mu -> micro sign
      .replace(/^u(?=[FAVWH])/, "µ") // uF/uA/uV/uW/uH -> µ…
      .replace(/uF/g, "µF").replace(/uA/g, "µA").replace(/uV/g, "µV")
      .replace(/uW/g, "µW").replace(/uH/g, "µH").replace(/um/g, "µm");
  }

  // text -> { value, unit, category } or null
  function parseQuantity(text) {
    if (text == null) return null;
    const s = String(text).trim();
    // number (with optional thousands commas / decimal / exponent) + unit
    const re = /(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*([A-Za-zµμΩ°"']{1,4})/;
    const m = s.match(re);
    if (!m) return null;
    const value = parseFloat(m[1].replace(/,/g, ""));
    if (!isFinite(value)) return null;
    let unit = normUnit(m[2]);

    // direct hit
    if (UNIT_MAP[unit]) {
      const [category, canon] = UNIT_MAP[unit];
      return { value, unit: canon, category };
    }
    // try a degree-prefixed temp (e.g. "25 C" should NOT match; "25°C" handled above)
    return null;
  }

  Object.assign(BC, { parseQuantity, UNIT_MAP });
})(typeof self !== "undefined" ? self : globalThis);
