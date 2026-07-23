"use strict";
/* ============================================================
   Distributor search config + package table + header query (§4.6)
   Pure, DOM-free. URL templates are data — a broken one is a 1-line fix.
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  // UK locale chosen deliberately; single constant so it's trivial to switch.
  const LOCALE = "uk";

  // encodeURIComponent, also escaping parentheses (Mouser encodes them as %28/%29).
  const enc = (s) => encodeURIComponent(s).replace(/\(/g, "%28").replace(/\)/g, "%29");
  const trim = (n) => parseFloat(n.toPrecision(6)).toString();

  // Split a picofarad magnitude into { num, unit } using the largest sensible
  // unit, e.g. 1000 -> {num:"1", unit:"nF"}, 4 -> {num:"4", unit:"pF"}.
  function capParts(pf) {
    if (pf >= 1e6) return { num: trim(pf / 1e6), unit: "uF" };
    if (pf >= 1e3) return { num: trim(pf / 1e3), unit: "nF" };
    return { num: trim(pf), unit: "pF" };
  }
  // Mouser's ceramic-cap facet only lists pF (≤ ~9400) and µF — never nF.
  // So 1 nF must be expressed as 1000 pF, 10 nF as 0.01 µF, etc.
  function capMouser(pf) {
    if (pf < 1e4) return { num: trim(pf), unit: "pF" };
    return { num: trim(pf / 1e6), unit: "uF" };
  }

  // Resistance in R/k/M notation, e.g. 1 -> "1R", 4700 -> "4.7k", 1e6 -> "1M".
  // The trailing "R" is what makes distributor keyword search treat "1R 0402"
  // as a resistor rather than the quantity "1".
  function ohmsRkm(ohms) {
    if (ohms >= 1e6) return trim(ohms / 1e6) + "M";
    if (ohms >= 1e3) return trim(ohms / 1e3) + "k";
    return trim(ohms) + "R";
  }
  // Mouser resistance facet: { num, unit } with unit in Ohms/kOhms/MOhms.
  function ohmsMouser(ohms) {
    if (ohms >= 1e6) return { num: trim(ohms / 1e6), unit: "MOhms" };
    if (ohms >= 1e3) return { num: trim(ohms / 1e3), unit: "kOhms" };
    return { num: trim(ohms), unit: "Ohms" };
  }
  // Farnell resistance facet token, e.g. 1 -> "1ohm", 4700 -> "4.7kohm".
  function ohmsFarnell(ohms) {
    if (ohms >= 1e6) return trim(ohms / 1e6) + "Mohm";
    if (ohms >= 1e3) return trim(ohms / 1e3) + "kohm";
    return trim(ohms) + "ohm";
  }
  // Split a henry magnitude into { num, unit }, e.g. 1e-6 -> {num:"1", unit:"uH"}.
  function indParts(h) {
    if (h >= 1) return { num: trim(h), unit: "H" };
    if (h >= 1e-3) return { num: trim(h / 1e-3), unit: "mH" };
    if (h >= 1e-6) return { num: trim(h / 1e-6), unit: "uH" };
    return { num: trim(h / 1e-9), unit: "nH" };
  }

  // Distributors. `url(q)` is the generic keyword search (q already encoded).
  // `deep` holds per-component faceted category builders, each taking
  // { pf|ohms|h, pkgImp, pkgMet } and returning a fully-built URL. A component
  // with no matching builder falls back to url(q).
  const DISTRIBUTORS = [
    {
      id: "lcsc", label: "LCSC",
      url: (q) => `https://www.lcsc.com/search?q=${q}`,
      deep: {
        ceramic: ({ pf, pkgImp }) => {
          const { num, unit } = capParts(pf);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://www.lcsc.com/category/1142.html?scene=FULL_MATCH&globalKeyword=${kw}&s_z=n_q_t_${kw}`;
        },
        // LCSC keyword search doesn't filter resistors reliably; land on the
        // resistor category page and let the user filter there.
        resistor: () => `https://www.lcsc.com/category/1199.html`,
        inductor: ({ h, pkgImp }) => {
          const { num, unit } = indParts(h);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://www.lcsc.com/category/1181.html?scene=FULL_MATCH&globalKeyword=${kw}&s_z=n_q_${kw}`;
        },
      },
    },
    {
      id: "octopart", label: "Octopart",
      url: (q) => `https://octopart.com/search?q=${q}`,
      deep: {
        ceramic: ({ pf, pkgImp }) => {
          const { num, unit } = capParts(pf);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://octopart.com/search?q=${kw}&full_query=${kw}&subcategory_id=6332`;
        },
        resistor: ({ ohms, pkgImp }) => {
          const kw = enc(`${ohmsRkm(ohms).toLowerCase()} ${pkgImp}`);
          return `https://octopart.com/search?q=${kw}&full_query=${kw}&subcategory_id=6309`;
        },
        inductor: ({ h, pkgImp }) => {
          const { num, unit } = indParts(h);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://octopart.com/search?q=${kw}&full_query=${kw}&category_id=4190&subcategory_id=4193`;
        },
      },
    },
    {
      id: "mouser", label: "Mouser",
      url: (q) => `https://www.mouser.co.uk/c/?q=${q}`,
      deep: {
        ceramic: ({ pf, pkgImp }) => {
          const { num, unit } = capMouser(pf);
          const cap = enc(`${num} ${unit}`);
          return `https://www.mouser.co.uk/c/passive-components/capacitors/ceramic-capacitors/mlccs-multilayer-ceramic-capacitors/multilayer-ceramic-capacitors-mlcc-smd-smt/?capacitance=${cap}&case%20code%20-%20in=${pkgImp}&termination%20style=SMD%2FSMT`;
        },
        resistor: ({ ohms, pkgImp }) => {
          const { num, unit } = ohmsMouser(ohms);
          const res = enc(`${num} ${unit}`);
          return `https://www.mouser.co.uk/c/passive-components/resistors/film-resistors/thick-film-resistors-smd/?case%20code%20-%20in=${pkgImp}&resistance=${res}`;
        },
        inductor: ({ h, pkgImp, pkgMet }) => {
          const { num, unit } = indParts(h);
          const ind = enc(`${num} ${unit}`);
          const pkg = enc(`${pkgImp} (${pkgMet} metric)`);
          return `https://www.mouser.co.uk/c/passive-components/inductors-chokes-coils/power-inductors-smd/?inductance=${ind}&package%20%2F%20case=${pkg}`;
        },
      },
    },
    {
      id: "digikey", label: "DigiKey",
      url: (q) => `https://www.digikey.co.uk/en/products/result?keywords=${q}`,
      deep: {
        // DigiKey's keyword search is reliable and honours "value package"
        // (e.g. "100nF 0402"), so the deep links stay keyword-based but pin the
        // value + imperial case code the same way the other distributors do.
        ceramic: ({ pf, pkgImp }) => {
          const { num, unit } = capParts(pf);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://www.digikey.co.uk/en/products/result?keywords=${kw}`;
        },
        resistor: ({ ohms, pkgImp }) => {
          const kw = enc(`${ohmsRkm(ohms).toLowerCase()} ${pkgImp}`);
          return `https://www.digikey.co.uk/en/products/result?keywords=${kw}`;
        },
        inductor: ({ h, pkgImp }) => {
          const { num, unit } = indParts(h);
          const kw = enc(`${num}${unit} ${pkgImp}`);
          return `https://www.digikey.co.uk/en/products/result?keywords=${kw}`;
        },
      },
    },
    {
      id: "farnell", label: "Farnell",
      url: (q) => `https://uk.farnell.com/search?st=${q}`,
      deep: {
        ceramic: ({ pf, pkgImp, pkgMet }) => {
          const { num, unit } = capParts(pf);
          const cap = enc(`${num}${unit}`.toLowerCase());
          return `https://uk.farnell.com/c/passive-components/capacitors/ceramic-capacitors/smd-mlcc-multilayer-ceramic-capacitors?capacitance=${cap}&capacitor-case-package=${pkgImp}-${pkgMet}-metric-`;
        },
        resistor: ({ ohms, pkgImp, pkgMet }) => {
          const res = enc(ohmsFarnell(ohms));
          return `https://uk.farnell.com/w/c/passive-components/resistors-fixed-value/chip-smd-resistors?resistance=${res}&resistor-case-package=${pkgImp}-${pkgMet}-metric-`;
        },
        inductor: ({ h, pkgImp, pkgMet }) => {
          const { num, unit } = indParts(h);
          const ind = enc(`${num}${unit}`.toLowerCase());
          return `https://uk.farnell.com/w/c/passive-components/inductors/inductors-chokes-coils?inductance=${ind}&inductor-case-package=${pkgImp}-${pkgMet}-metric-`;
        },
      },
    },
  ];

  // Amazon regional storefronts — general retail search (modules, tools, kits).
  // Keyword search endpoint (`/s?k=`) is stable across locales.
  const AMAZON = [
    { id: "amazon-uk", label: "Amazon UK", url: (q) => `https://www.amazon.co.uk/s?k=${q}` },
    { id: "amazon-com", label: "Amazon US", url: (q) => `https://www.amazon.com/s?k=${q}` },
    { id: "amazon-de", label: "Amazon DE", url: (q) => `https://www.amazon.de/s?k=${q}` },
  ];

  // CAD footprint / symbol / 3D-model libraries (KiCad-importable). Search by MPN.
  const FOOTPRINTS = [
    { id: "snapeda", label: "SnapEDA", url: (q) => `https://www.snapeda.com/search/?q=${q}` },
    { id: "cse", label: "Comp. Search Engine", url: (q) => `https://componentsearchengine.com/search?term=${q}` },
    { id: "ultralib", label: "Ultra Librarian", url: (q) => `https://app.ultralibrarian.com/search?queryText=${q}` },
    { id: "octopart", label: "Octopart CAD", url: (q) => `https://octopart.com/search?q=${q}&filter[fields][cad][]=true` },
  ];

  // SMD chip packages — [imperial, metric, "W × H mm", w_mm, h_mm]
  const PACKAGES = [
    ["01005", "0402", "0.4 × 0.2", 0.4, 0.2],
    ["0201", "0603", "0.6 × 0.3", 0.6, 0.3],
    ["0402", "1005", "1.0 × 0.5", 1.0, 0.5],
    ["0603", "1608", "1.6 × 0.8", 1.6, 0.8],
    ["0805", "2012", "2.0 × 1.25", 2.0, 1.25],
    ["1206", "3216", "3.2 × 1.6", 3.2, 1.6],
    ["1210", "3225", "3.2 × 2.5", 3.2, 2.5],
    ["2512", "6332", "6.3 × 3.2", 6.3, 3.2],
  ];

  // Through-hole packages — [search term, label, description]
  const PACKAGES_THT = [
    ["axial", "Axial (THT)", "leaded, horizontal body"],
    ["radial", "Radial (THT)", "leaded, vertical body"],
  ];

  // Build the passive-search keyword: value + package (+ dielectric/tolerance).
  function partQuery(value, pkg, extra) {
    return [value, pkg, extra].filter(Boolean).join(" ").trim();
  }

  // Generic connector / pin-header keyword (§4.6).
  function headerQuery({ pitch, gender, rows, pins, angle }) {
    const kind = gender === "female" ? "female header" : "pin header";
    const cfg = `${rows}x${pins}`; // e.g. "1x40"
    const ori = angle === "ra" ? "right angle" : angle === "smd" ? "SMD" : "";
    return [kind, pitch, cfg, ori].filter(Boolean).join(" ").trim();
  }

  function distributorUrl(id, query) {
    const d = DISTRIBUTORS.find((x) => x.id === id);
    return d ? d.url(encodeURIComponent(query)) : null;
  }

  Object.assign(BC, {
    LOCALE, DISTRIBUTORS, AMAZON, FOOTPRINTS, PACKAGES, PACKAGES_THT, partQuery, headerQuery, distributorUrl,
  });
})(typeof self !== "undefined" ? self : globalThis);
