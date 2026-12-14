"use strict";
/* ============================================================
   Units: SI-prefix engine + explicit Length/Temp/Weight + AWG
   Pure, DOM-free. Dependency-free (loads in popup or worker).
   §3.1, §4.1, §4.8
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  // SI prefixes as powers of ten relative to the base unit.
  const SI = {
    p: -12, n: -9, "µ": -6, m: -3, "": 0, k: 3, M: 6, G: 9,
  };

  // A metric quantity = base symbol + which prefixes to expose
  // (+ optional default [from,to] + optional code module key).
  const METRIC = {
    Capacitance: { base: "F", prefixes: ["p", "n", "µ", "m", ""], default: ["nF", "µF"], code: "capacitor", quick: ["pF", "nF", "µF"] },
    Current:     { base: "A", prefixes: ["µ", "m", "", "k"],       default: ["mA", "A"],  quick: ["µA", "mA", "A"] },
    Voltage:     { base: "V", prefixes: ["µ", "m", "", "k"],       default: ["mV", "V"] },
    Resistance:  { base: "Ω", prefixes: ["", "k", "M"],            default: ["Ω", "kΩ"], code: "resistor" },
    Power:       { base: "W", prefixes: ["µ", "m", "", "k"],       default: ["mW", "W"] },
    Frequency:   { base: "Hz", prefixes: ["", "k", "M", "G"],      default: ["MHz", "kHz"] },
    Inductance:  { base: "H", prefixes: ["n", "µ", "m", ""],       default: ["µH", "mH"] },
  };

  // Explicit (non-SI-ladder) categories, same shape as the original code.
  const EXPLICIT = {
    Length: {
      base: "m",
      units: [
        ["mil", "mil (thou)", 0.0000254],
        ["mm", "mm", 0.001],
        ["in", "inch", 0.0254],
        ["cm", "cm", 0.01],
        ["µm", "µm", 0.000001],
        ["m", "m", 1],
        ["ft", "ft", 0.3048],
      ],
      quick: ["in", "mm", "mil"],
      default: ["in", "mm"],
    },
    Temp: {
      base: "C",
      nonLinear: true,
      units: [["°C", "°C", null], ["°F", "°F", null], ["K", "K", null]],
      default: ["°C", "°F"],
    },
    Weight: {
      base: "g",
      units: [["g", "g", 1], ["kg", "kg", 1000], ["oz", "oz", 28.349523125], ["lb", "lb", 453.59237]],
    },
    Data: {
      base: "B",
      units: [
        ["bit", "bit", 0.125],
        ["B", "byte", 1],
        ["kB", "kB", 1e3],
        ["KiB", "KiB", 1024],
        ["MB", "MB", 1e6],
        ["MiB", "MiB", 1048576],
        ["GB", "GB", 1e9],
        ["GiB", "GiB", 1073741824],
        ["TiB", "TiB", 1099511627776],
      ],
      quick: ["B", "KiB", "MiB", "GiB"],
      default: ["MiB", "KiB"],
    },
  };

  // Build a metric category's unit list from its prefixes.
  function metricUnits(def) {
    return def.prefixes.map((p) => {
      const sym = p + def.base;
      return [sym, sym, Math.pow(10, SI[p])];
    });
  }

  /* ---------- AWG wire gauge (§4.8) — verified geometry ---------- */
  // AWG number n (use 0 for 1/0, -1 for 2/0, -2 for 3/0, -3 for 4/0)
  const awgDia = (n) => 0.127 * Math.pow(92, (36 - n) / 39);      // diameter, mm
  const awgArea = (n) => (Math.PI / 4) * Math.pow(awgDia(n), 2);  // area, mm²
  const areaToAwg = (mm2) =>
    36 - (39 * Math.log(Math.sqrt((4 * mm2) / Math.PI) / 0.127)) / Math.log(92);

  // Ampacity reference (PowerStream / "Handbook of Electronic Tables and
  // Formulas"). Keyed by AWG number (negatives for 1/0..4/0). [chassis, power].
  // Approximate — see caveat shown in UI. NOT for safety-critical sizing.
  const AMPACITY = {
    "-3": [380, 195], "-2": [328, 165], "-1": [283, 145], "0": [245, 125],
    "1": [211, 110], "2": [181, 95], "3": [158, 85], "4": [135, 70],
    "5": [118, 60], "6": [101, 55], "7": [89, 47], "8": [73, 40],
    "9": [64, 35], "10": [55, 30], "11": [47, 25], "12": [41, 20],
    "13": [35, 17], "14": [32, 15], "15": [28, 13], "16": [22, 10],
    "17": [19, 9], "18": [16, 7], "19": [14, 6], "20": [11, 5],
    "21": [9, 4], "22": [7, 3], "23": [4.7, 2.5], "24": [3.5, 2.1],
    "25": [2.7, 1.7], "26": [2.2, 1.3], "27": [1.7, 1.0], "28": [1.4, 0.83],
    "29": [1.2, 0.66], "30": [0.86, 0.52],
  };
  const AMPACITY_SOURCE = "PowerStream / Handbook of Electronic Tables & Formulas";

  // Label an AWG number: 0 -> "1/0", -3 -> "4/0", positive -> "10".
  function awgLabel(n) {
    if (n <= 0) return `${1 - n}/0`;
    return String(n);
  }

  // AWG geometry bundle for a gauge number.
  function awgInfo(n) {
    const dia = awgDia(n);
    const amp = AMPACITY[String(n)] || null;
    return {
      awg: n,
      label: awgLabel(n),
      dia_mm: dia,
      dia_mil: dia / 0.0254,
      area_mm2: awgArea(n),
      ampChassis: amp ? amp[0] : null,
      ampPower: amp ? amp[1] : null,
    };
  }

  /* ---------- merged category list ---------- */
  function buildCategories() {
    const out = {};
    // Order: Length, then electrical (Capacitance/Current first), then misc.
    out.Length = EXPLICIT.Length;
    const order = ["Capacitance", "Current", "Voltage", "Resistance", "Power", "Frequency", "Inductance"];
    for (const name of order) {
      const def = METRIC[name];
      out[name] = {
        base: def.base,
        units: metricUnits(def),
        default: def.default,
        code: def.code || null,
        quick: def.quick || null,
        metric: true,
      };
    }
    out.AWG = { awg: true, base: "mm2" };
    out.Temp = EXPLICIT.Temp;
    out.Weight = EXPLICIT.Weight;
    out.Data = EXPLICIT.Data;
    return out;
  }

  // Generic linear/temp converter (AWG handled separately in the UI).
  function convertValue(catDef, value, fromU, toU) {
    if (catDef.nonLinear) {
      // Celsius pivot.
      const toC = (v, u) => (u === "°C" ? v : u === "°F" ? ((v - 32) * 5) / 9 : v - 273.15);
      const fromC = (c, u) => (u === "°C" ? c : u === "°F" ? (c * 9) / 5 + 32 : c + 273.15);
      return fromC(toC(value, fromU), toU);
    }
    const fu = catDef.units.find((u) => u[0] === fromU);
    const tu = catDef.units.find((u) => u[0] === toU);
    if (!fu || !tu) return NaN; // unit not in this category — don't throw
    return (value * fu[2]) / tu[2];
  }

  // Shared number formatting (popup + right-click card): ~10 significant
  // figures, trailing zeros trimmed, exponent form outside 1e-4 .. 1e9.
  // Zeros are trimmed from the mantissa only, never from the exponent.
  function fmt(n) {
    if (typeof n === "bigint") return n.toString();
    if (!isFinite(n)) return "—";
    if (n === 0) return "0";
    const abs = Math.abs(n);
    if (abs < 1e-4 || abs >= 1e9) return n.toExponential(6).replace(/\.?0+e/, "e");
    let s = parseFloat(n.toPrecision(10)).toString();
    if (s.includes(".") && s.split(".")[1].length > 6) s = n.toFixed(6);
    if (s.includes(".")) s = s.replace(/\.?0+$/, "");
    return s;
  }

  Object.assign(BC, {
    fmt, SI, METRIC, EXPLICIT, metricUnits, buildCategories, convertValue,
    awgDia, awgArea, areaToAwg, awgInfo, awgLabel, AMPACITY, AMPACITY_SOURCE,
  });
})(typeof self !== "undefined" ? self : globalThis);
