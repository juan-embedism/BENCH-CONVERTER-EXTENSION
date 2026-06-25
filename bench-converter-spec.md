# Bench Converter — Project Spec

> Hand this file to the developer working in VS Code. Read it fully, then read the existing source before writing anything. Existing code is the source of truth for style and structure; this doc defines the next phase.

---

## 0. TL;DR

Bench Converter is a Manifest V3 browser extension: a quick pop-out with three tabs — **Convert** (units), **Currency** (live), **Calc** (expression calculator). It already works.

**This phase adds electrical engineering units, component codes, sourcing, and on-page conversion**, driven by the kind of work where you're reading a datasheet and need to translate values fast:

1. A generic **SI-prefix conversion engine** so any electrical quantity (capacitance, current, voltage, resistance, power, frequency, inductance) converts uniformly — F/mF/µF/nF/pF, µA/mA/A/kA, etc. — plus an **AWG ⇄ mm² ⇄ diameter (+ampacity)** wire-gauge converter (§4.8).
2. A new **Codes** tab with bidirectional tools: **ceramic capacitor EIA code** (e.g. `104 ⇄ 100 nF ⇄ 0.1 µF`), **resistor 4-band colour code**, and **SMD resistor code** (3/4-digit + EIA-96, e.g. `103`/`4R7`/`01C`) (§4.2/4.3/4.10).
3. Surfacing the cap code inline in the capacitance quick-table, and **E-series snapping** (§4.12) annotating R/C values everywhere.
4. A **distributor Source strip** — one-click filtered search at LCSC/Octopart/Mouser/Farnell by value + package, and a **generic connector/pin-header finder** (pitch · gender · rows · pins) (§4.6).
5. **Crypto in the Currency tab** (keyless CoinGecko, USD-pivot) (§4.7).
6. A **programmer's converter** (hex/dec/bin + bitwise + bit grid) as a Calc mode (§4.11), and a **Tools** tab of EE calculators (Ohm/LED/divider/RC-LC/reactance) plus **PCB-layout aids** (IPC-2221 trace width, microstrip/stripline Z₀) (§4.13).
7. **Selection → convert (§4.9):** right-click a value on any page → conversions in a floating card. The original "stop tab-hopping" goal — built last, as its own phase.

Target is **Chrome/Edge/Brave** (Manifest V3). The capacitor/SMD-code, AWG, E-series, IPC-2221 and microstrip logic are all specified with **verified formulas + fixtures** below — implement exactly and validate against §10. Build in the phases of §9: Phase 1 (engine + codes) is the releasable core; sourcing/AWG, crypto, and calculators are independent; selection→convert is the final phase.

---

## 1. Current state (read this in the repo first)

```
bench-converter/
├── manifest.json      MV3; action popup; storage + frankfurter host perms; Alt+Shift+C command
├── popup.html         header (brand + detach btn), tab nav, 3 <section.panel> blocks
├── popup.css          all styling; design tokens in :root (see §5)
├── popup.js           all logic (no build step, no bundler, plain ES)
└── icons/             16/48/128 png
```

**What works today**

- **Convert tab** — categories defined in a `CATEGORIES` object in `popup.js`. Currently: `Length` (mil, mm, in, cm, µm, m, ft), `Temp` (°C/°F/K, handled non-linearly), `Weight` (g/kg/oz/lb). Linear units store a factor-to-base; temperature uses a Celsius pivot. There's a live result readout, a unit swap button, and a "quick" table showing the input in several units at once. Click any result to copy.
- **Currency tab** — Frankfurter API (`api.frankfurter.dev/v1`, falls back to `api.frankfurter.app`), keyless, CORS-enabled. Rates cached in `chrome.storage.local` keyed `rates:<BASE>`, so it works offline and shows the ECB rate date.
- **Calc tab** — safe shunting-yard expression evaluator (`tokenize` → unary-minus resolution → RPN → eval). Supports `+ - * / ^ % ( )` and scientific notation. **No `eval()`** (MV3 CSP forbids it). Keypad + keyboard input.
- **Pop-out** — header button opens `popup.html?detached=1` as a `chrome.windows` popup that persists beside the page. `Alt+Shift+C` opens the action.

**Conventions to preserve**

- Plain ES in one `popup.js`, no framework, no build step, no npm. Keep it that way unless a split is called for in §7.
- No `localStorage`/`sessionStorage` — use `chrome.storage.local` only.
- No `eval`/`Function`/inline event handlers (CSP).
- Number formatting goes through the existing `fmt()` (sig-fig aware, trims trailing zeros, switches to exponential for very large/small). Reuse it; don't reinvent.
- Click-to-copy on every readout, with the brief `.copied` flash.
- Honour `prefers-reduced-motion` (already wired in CSS).

---

## 2. Goal of this phase

Make Bench Converter genuinely useful for electronics work: SI-prefixed electrical units everywhere, and the two component-code tools an engineer reaches for most when reading a board or a BOM. Reference image (ceramic cap markings) is the canonical behaviour for the cap-code tool.

---

## 3. Architecture direction

### 3.1 Refactor the converter to a generic SI-prefix engine

Right now each category hardcodes its units. Most new electrical quantities are *the same metric ladder on a different base unit*, so don't hardcode 7 near-identical tables. Introduce a prefix-driven definition:

```js
// SI prefixes as powers of ten relative to the base unit
const SI = [
  ["p", -12, "p"], ["n", -9, "n"], ["µ", -6, "µ"], ["m", -3, "m"],
  ["",   0, ""],   ["k",  3, "k"], ["M",  6, "M"], ["G", 9, "G"],
];

// A metric quantity = base symbol + which prefixes to expose (+ optional 'code' module key)
const METRIC = {
  Capacitance: { base: "F", prefixes: ["p","n","µ","m",""], default: ["µ","n"], code: "capacitor" },
  Current:     { base: "A", prefixes: ["µ","m","","k"],      default: ["m","A".. ] },
  Voltage:     { base: "V", prefixes: ["µ","m","","k"] },
  Resistance:  { base: "Ω", prefixes: ["","k","M"], code: "resistor" },
  Power:       { base: "W", prefixes: ["µ","m","","k"] },
  Frequency:   { base: "Hz",prefixes: ["","k","M","G"] },
  Inductance:  { base: "H", prefixes: ["n","µ","m",""] },
};
```

A unit's factor-to-base is just `10^exponent`. Generate the unit list per category from `prefixes`. The existing `Length`/`Temp`/`Weight` categories stay as-is (they're not pure SI ladders) — keep two definition shapes: the existing explicit one, and this generated metric one. Merge both into the category list the Convert tab renders.

Keep `fmt()`, the swap button, quick-table, and copy behaviour working for the generated categories with no special-casing.

### 3.2 Code modules are separate, pure functions

Put `decodeCapacitor / encodeCapacitor` and `decodeResistor / encodeResistor` in pure, testable functions (no DOM). They power both the Codes tab and the inline cap-code in the capacitance quick-table.

---

## 4. Feature specs

### 4.1 Electrical unit categories (Convert tab)

Add the categories in §3.1. Required: **Capacitance** and **Current**. Recommended (cheap once the engine exists): Voltage, Resistance, Power, Frequency, Inductance.

Defaults that match real usage:
- Capacitance: input in **nF**, result in **µF** (and quick-table shows pF / nF / µF + the cap code).
- Current: input in **mA**, result in **A**.

Note: `µ` is U+00B5 (micro sign) — be consistent with the existing `Length` table which already uses `µm`. `Ω` is U+03A9.

### 4.2 Ceramic capacitor EIA code  ⭐ core feature

Bidirectional tool. The reference image is the spec.

**Code format:** 3 characters. First two digits = significant figures; third digit = multiplier (number of zeros). **Value is in picofarads (pF).**

```
value_pF = (first two digits as a number) × 10^(third digit)
```

**Multiplier digit table** (third digit) — note the special cases 8 and 9:

| digit | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|-------|---|---|---|---|---|---|---|---|---|---|
| ×     | 1 | 10 | 100 | 1k | 10k | 100k | 1M | 10M | ×0.01 | ×0.1 |

**Also accept on decode:**
- 2-digit codes as literal pF (e.g. `22` = 22 pF).
- `R` decimal notation: `4R7` = 4.7 pF, `R47` = 0.47 pF.
- An optional trailing tolerance letter (decode and display it, don't let it break parsing): `B ±0.1pF, C ±0.25pF, D ±0.5pF, F ±1%, G ±2%, J ±5%, K ±10%, M ±20%, Z +80/−20%`. e.g. `104K` = 0.1 µF ±10%.

**Verified reference implementation** (passes the full fixture in §10 — port faithfully):

```js
// 3-digit/2-digit/R code -> picofarads (number), or null
function decodeCapacitor(code) {
  let s = String(code).trim().toUpperCase();
  let tol = null;
  const t = s.match(/[B-DFGJKMZ]$/);            // optional tolerance letter
  if (t && s.length > 2) { tol = t[0]; s = s.slice(0, -1); }
  if (/^\d+R\d+$/.test(s) || /^R\d+$/.test(s) || /^\d+R$/.test(s))
    return { pf: parseFloat(s.replace("R", ".")), tol };
  if (/^\d{2}$/.test(s)) return { pf: parseInt(s, 10), tol };       // literal pF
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
  let m = Math.floor(Math.log10(pf)) - 1;        // multiplier exponent
  let sig = Math.round(pf / Math.pow(10, m));
  if (sig >= 100) { sig = Math.round(sig / 10); m++; }
  if (sig < 10)  { sig = Math.round(sig * 10); m--; }
  if (m < 0) { const d = m === -1 ? 9 : m === -2 ? 8 : null; return d === null ? null : `${sig}${d}`; }
  if (m > 7) return null;
  return `${sig}${m}`;
}
```

**UI:** in the Codes tab, one input that auto-detects whether the user typed a *code* (matches `^\d{2,3}[B-DFGJKMZ]?$` or R-notation) or a *value*. On code input → show pF / nF / µF + tolerance. On value input (with a pF/nF/µF unit selector) → show the code big and copyable (amber readout, like a real marking). Mirror the image's four-column relationship: µF · code · nF · pF.

### 4.3 Resistor 4-band colour code  (recommended, parallels the cap tool)

Bidirectional. Bands: [digit][digit][multiplier][tolerance]. Value in ohms.

| colour | digit | multiplier | tolerance |
|--------|-------|------------|-----------|
| black | 0 | ×1 | — |
| brown | 1 | ×10 | ±1% |
| red | 2 | ×100 | ±2% |
| orange | 3 | ×1k | — |
| yellow | 4 | ×10k | — |
| green | 5 | ×100k | ±0.5% |
| blue | 6 | ×1M | ±0.25% |
| violet | 7 | ×10M | ±0.1% |
| grey | 8 | ×100M | — |
| white | 9 | ×1G | — |
| gold | — | ×0.1 | ±5% |
| silver | — | ×0.01 | ±10% |

```
value_Ω = (band1·10 + band2) × multiplier(band3);  band4 = tolerance
```

**UI:** value-in (Ω/kΩ/MΩ) → render the four coloured bands on a resistor body SVG + show value & tolerance; or pick bands → show value. Use the actual band colours (this is the one place to spend a little visual effort — a small horizontal resistor with coloured stripes). Default to E24 4-band.

### 4.4 dBm ⇄ W  (optional, nice for RF/power work)

`P_dBm = 10·log10(P_mW)`, `P_mW = 10^(dBm/10)`. Expose as a tiny converter in the Power category or a one-line helper in the Codes tab. Low priority.

### 4.5 Where codes live

Add a **fourth tab: `Codes`**. Three stacked tools (Capacitor §4.2, Resistor colour-band §4.3, SMD resistor code §4.10), each a compact card. Reasons: code entry needs different input affordances than the numeric Convert field, and the resistor band needs a visual. Keep Convert clean.

Secondary nicety: in the **Capacitance** category's quick-table, append a row `code = <b>104</b>` using `encodeCapacitor`. Low effort, high value when reading a board.

### 4.6 Distributor quick-search: passives, packages + connectors  ⭐ core feature

Same goal as the whole extension: kill tab-hopping. When you've got a value and a package, jump straight to a filtered search at the distributors you actually use, in one click.

**Where:** a compact "Source" strip shown in the **Capacitance** and **Resistance** Convert categories, and in both Codes-tab tools. It has a **package selector** and a row of distributor buttons.

**Packages** (imperial code is the common label; show the metric code and physical size too — engineers mix these up constantly):

| Imperial | Metric | Size (mm) |
|----------|--------|-----------|
| 01005 | 0402 | 0.4 × 0.2 |
| 0201 | 0603 | 0.6 × 0.3 |
| 0402 | 1005 | 1.0 × 0.5 |
| 0603 | 1608 | 1.6 × 0.8 |
| 0805 | 2012 | 2.0 × 1.25 |
| 1206 | 3216 | 3.2 × 1.6 |
| 1210 | 3225 | 3.2 × 2.5 |
| 2512 | 6332 | 6.3 × 3.2 |

Default package: **0402** (don't hardcode forever — make it a `<select>` defaulting to last-used, persisted via `chrome.storage.local`). Showing the metric/size mapping is itself a useful reference card — surface it on hover/expand.

**Query construction:** build a keyword from `value + package (+ dielectric/tolerance if set)`, then `encodeURIComponent` it. Examples: capacitor `100nF 0603 X7R`, resistor `10k 0805 1%`. Pull the value from the current converter/code state.

**URL templates — keep these in a config object so a broken one is a one-line fix.** (Distributors change these occasionally; treat as data, verify periodically. Octopart is the most robust since it aggregates the rest.)

```js
const DISTRIBUTORS = [
  { id: "lcsc",     label: "LCSC",     url: q => `https://www.lcsc.com/search?q=${q}` },
  { id: "octopart", label: "Octopart", url: q => `https://octopart.com/search?q=${q}` },
  { id: "mouser",   label: "Mouser",   url: q => `https://www.mouser.co.uk/c/?q=${q}` },
  { id: "farnell",  label: "Farnell",  url: q => `https://uk.farnell.com/search?st=${q}` },
  // optional: { id:"digikey", label:"DigiKey", url:q=>`https://www.digikey.co.uk/en/products/result?keywords=${q}` }
];
// q = encodeURIComponent(`${value} ${pkg}${dielectric?` ${dielectric}`:""}`)
```

**Open behaviour:** render each as a real `<a target="_blank" rel="noopener">` (anchors open a tab from a popup with **no extra permissions** — do *not* request the `tabs` permission for this). Style the buttons with `--teal` (secondary accent), not amber. UK domains chosen deliberately (`.co.uk` / `uk.farnell.com`); make the locale a single constant so it's trivial to switch.

LCSC has no clean parametric-filter URL (only keyword `?q=`), so keyword search is the right call for all four — consistent and low-maintenance.

**Generic connectors / pin headers.** Beyond passives, you constantly need stock pin headers and sockets — "male pin header, 2.54 mm pitch, N pins". Add a small **Header finder** that builds a keyword the same way and reuses the same `DISTRIBUTORS` config (so it links to LCSC, Octopart, Mouser, Farnell — LCSC especially). Inputs:

- **Pitch:** `2.54mm`, `2.00mm`, `1.27mm`, `1.00mm` (default 2.54mm; 1.27mm matters for your fine-pitch work).
- **Gender:** male (pin header) / female (socket / receptacle header).
- **Rows × pins:** rows 1 or 2, pins a number (e.g. 40) → `1x40`, `2x20`.
- **Orientation:** straight (THT) / right-angle / SMD (optional, off by default).

Query builder (keep terms matching how LCSC labels parts):
```js
function headerQuery({ pitch, gender, rows, pins, angle }) {
  const kind = gender === "female" ? "female header" : "pin header";
  const cfg  = `${rows}x${pins}`;                 // e.g. "1x40"
  const ori  = angle === "ra" ? "right angle" : angle === "smd" ? "SMD" : "";
  return [kind, pitch, cfg, ori].filter(Boolean).join(" ").trim();
  // e.g. "pin header 2.54mm 1x40", "female header 2.54mm 2x20 right angle"
}
// open with the same DISTRIBUTORS[].url(encodeURIComponent(headerQuery(...)))
```
Fixtures (the keyword each produces): male/2.54/1×40/straight → `pin header 2.54mm 1x40`; female/2.54/2×20/RA → `female header 2.54mm 2x20 right angle`; male/1.27/1×10 → `pin header 1.27mm 1x10`.

**UI home:** a compact "Headers" card (the Source strip's sibling) — put it in the **Tools** tab (§4.13) since it isn't tied to a converted value, with the same `--teal` distributor anchor buttons. Persist last-used pitch/gender in `chrome.storage.local`.

### 4.7 Crypto in the Currency tab  ⭐

Extend the existing Currency tab to handle crypto alongside fiat. Don't fork the UI — same amount/from/to/swap layout, just more entries in the currency lists.

**Provider (keyless, no key, CORS-OK):** CoinGecko public API.
`https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,...&vs_currencies=usd`
No auth headers (they're ignored). It's **rate-limited**, so cache and don't poll — fetch on tab open / input change with debounce, reuse cached prices otherwise.

**Coin set (start small):** BTC, ETH, USDT, USDC, SOL, XRP, DOGE, ADA, BNB, LTC. Map display symbol → CoinGecko id:
```js
const CRYPTO = { BTC:"bitcoin", ETH:"ethereum", USDT:"tether", USDC:"usd-coin",
  SOL:"solana", XRP:"ripple", DOGE:"dogecoin", ADA:"cardano", BNB:"binancecoin", LTC:"litecoin" };
```

**Conversion model — pivot through USD.** Keep fiat (Frankfurter) and crypto (CoinGecko) as separate rate tables; convert any↔any via a USD bridge:
- fiat→USD: from the Frankfurter table (fetch with `from=USD` once to get USD→fiat, invert as needed).
- crypto→USD: from CoinGecko `vs_currencies=usd`.
- Then `result = amount × (fromUSD) ÷ (toUSD)` where each leg is its value in USD. Handles fiat↔fiat, crypto↔fiat, crypto↔crypto, fiat↔crypto uniformly.

**UI/labelling:** group the dropdowns (fiat vs crypto, e.g. an `<optgroup>`). Crypto is live and volatile — label the timestamp `CoinGecko · live · <local time>` and cache with a short TTL (~60 s), distinct from the fiat `ECB · <date>` label. Allow more decimal places when the result is crypto (BTC amounts need >2 dp); reuse `fmt()` for crypto, `fmtMoney()` for fiat targets. Fall back to cached values + an "offline" note exactly like fiat does.

Fallback provider if CoinGecko is unreachable: Coinbase `https://api.coinbase.com/v2/exchange-rates?currency=BTC` (keyless; `data.rates[FIAT]` = price of 1 BTC). Wire it the same way the currency code already tries `.dev` then `.app`.

**Permissions:** add `https://api.coingecko.com/*` (and `https://api.coinbase.com/*` if using the fallback) to `host_permissions`.

### 4.8 AWG ⇄ mm² ⇄ diameter (+ ampacity)  ⭐

A wire-gauge converter. Add as a Convert category, but it needs **special handling** (not a pure SI ladder): the relationship is exponential, and one axis is a gauge number.

**Verified geometry (exact — port as-is):**
```js
// AWG number n (use 0 for 1/0, -1 for 2/0, -2 for 3/0, -3 for 4/0)
const awgDia  = n => 0.127 * Math.pow(92, (36 - n) / 39);     // diameter, mm
const awgArea = n => Math.PI / 4 * Math.pow(awgDia(n), 2);    // area, mm²
const areaToAwg = mm2 => 36 - 39 * Math.log(Math.sqrt(4*mm2/Math.PI)/0.127) / Math.log(92);
```
Round-trips exactly. Fixtures (verify on build): AWG 10 → 2.588 mm / 5.26 mm²; AWG 24 → 0.511 mm / 0.205 mm²; 1/0 → 8.251 mm / 53.5 mm²; 4/0 → 11.68 mm / 107.2 mm².

**UI:** input either an AWG value (`<select>` or number, supporting 4/0…40) or a mm²/mm value (unit toggle); show diameter (mm + mil), cross-sectional area (mm²), and **ampacity**.

**Ampacity — handle responsibly.** Ampacity is empirical and depends on insulation, bundling, ambient temperature and duty cycle; it is **not** a single formula. Populate the ampacity column from **one named, cited reference table** (e.g. the commonly used chassis-wiring vs power-transmission chart, or NEC ampacity tables) — do not invent or mix values. Show both a "chassis wiring" and "power transmission" figure where the source gives them, and display a persistent caveat in the UI: *"Approximate — depends on insulation, bundling, ambient and duty. Not for safety-critical sizing; check the relevant standard."* Geometry is exact and authoritative; ampacity is a guide only.

### 4.9 Selection → convert (auto-find on the page)  ⭐⭐

The feature from the earlier draft, now in scope. This is the purest form of the original goal: stop opening tabs. Highlight a value on a datasheet/web page and get conversions in place.

**Trigger (privacy-first default):** right-click a text selection → context-menu item **"Bench Converter: convert selection"**. This uses `activeTab` (temporary access granted by the click) — **no always-on content script, no broad host permissions.**

**Flow:**
1. A minimal background **service worker** registers the context menu (`chrome.contextMenus.create`, `contexts:["selection"]`) and handles `onClicked`.
2. On click, read `info.selectionText`, run the **parser** (below), then `chrome.scripting.executeScript` into the active tab to render a small floating result card near the selection (pass parsed results as args; the injected function builds a styled `<div>` using the same token palette, auto-dismiss on click-away / Esc).
3. The card shows the detected quantity + the most useful conversions, a "copy" affordance per line, and an "Open Bench Converter" button.

**Parser (`parseQuantity(text)` — pure, in `data/parse.js`, reused by popup and injection):** regex-extract `number + unit` from a curated lexicon mapped onto the existing engine:
- length: `mil`, `thou`, `in`/`"`/`inch`, `mm`, `cm`, `µm`/`um`, `m`, `ft`/`'`
- electrical: `F`,`mF`,`µF`/`uF`,`nF`,`pF`; `A`,`mA`,`µA`/`uA`,`kA`; `V`,`mV`,`kV`; `Ω`/`ohm`,`kΩ`/`k`,`MΩ`/`M`; `W`,`mW`,`kW`; `Hz`,`kHz`,`MHz`,`GHz`; `H`,`mH`,`µH`,`nH`
- temperature: `°C`/`C`, `°F`/`F`, `K`
- currency: symbols `£`,`$`,`€` and 3-letter codes
- component codes: a bare 3-digit token in an obviously-capacitor context is ambiguous — only decode as a cap code if the user explicitly picked the cap tool; do **not** auto-assume from a loose number.
Return `{ value, unit, category }` or null. Be conservative: no match → no card (don't nag).

**Optional enhancement (off by default):** an "auto-detect on selection (no right-click)" toggle in settings. This needs a persistent content script on `<all_urls>`, which is more invasive — gate it behind an explicit opt-in stored in `chrome.storage.local`, and make the privacy trade-off clear in the toggle's label. Ship the context-menu version first.

**Permissions:** add `contextMenus`, `scripting`, `activeTab`. These do **not** grant broad host access; `activeTab` is per-click. Keep it that way.

### 4.10 SMD resistor code decoder  ⭐

Third tool in the **Codes** tab. Completes the "read the marking off the board" set. Bidirectional (value ⇄ marking) is nice but **decode is the priority** — you're reading tiny prints off parts. Pure functions in `codes.js`.

Three marking systems, auto-detected:

- **3-digit** — two sig figs + multiplier (zeros). `103`=10×10³=10 kΩ, `470`=47 Ω, `220`=22 Ω. `R` = decimal point: `4R7`=4.7 Ω, `R47`=0.47 Ω. Value in **ohms**.
- **4-digit** (1% parts) — three sig figs + multiplier. `1002`=100×10²=10 kΩ, `4701`=470×10=4.7 kΩ, `R100`=0.1 Ω.
- **EIA-96** (precision, two digits + letter) — two-digit code → E96 base value; letter → multiplier. Verified mapping:
  ```js
  // E96 base (the 96 three-sig-fig values, 100..976) defined once in eseries.js (§4.12)
  const EIA96_MULT = { Z:0.001, Y:0.01, R:0.01, X:0.1, S:0.1, A:1, B:10, H:10, C:100, D:1000, E:10000, F:100000 };
  const eia96 = code => E96[parseInt(code.slice(0,2),10) - 1] * EIA96_MULT[code[2].toUpperCase()];
  ```
  Fixtures (verified): `01C`=10 kΩ, `68X`=49.9 Ω, `01A`=100 Ω.

Detection order: letter present → EIA-96; 4 digits (or `Rxxx`/`xRxx` 4-char) → 4-digit; else 3-digit. After decoding, run the result through **E-series snapping (§4.12)** to show the nominal value + series (a `103` is exactly E-series; an EIA-96 part names its tolerance implicitly as E96/1%). Surface a "find on…" Source strip (§4.6) with the decoded value pre-filled.

### 4.11 Programmer's converter (hex / dec / bin + bitwise)  ⭐

You live in ESP32 registers — make Calc bilingual. Add a segmented toggle to the **Calc** tab: **`Calc`** (the existing expression evaluator) and **`Prog`**.

Prog mode shows one value simultaneously in **hex / decimal / binary** (and optionally octal), each editable — type in any base, the others update live. Plus:
- Bit width selector (8 / 16 / 32 / 64) with masking and **two's-complement** signed/unsigned toggle.
- Bitwise ops: `AND OR XOR NOT << >>` (and a small expression mode that accepts `0x`/`0b` literals).
- A **bit grid**: 32/64 toggle-able bit cells (click to flip), grouped in nibbles — the fastest way to build/read a register mask. Highlight set bits in `--amber`.
- Copy each representation on click (existing pattern). `0x`-prefix toggle for hex output.

Pure logic (parse/format per base, mask to width, two's complement) goes in a DOM-free helper so it's Node-testable. Use `BigInt` for 64-bit to avoid JS 53-bit float limits.

### 4.12 E-series snapping  ⭐ (shared helper, powers §4.13)

Pure function in `data/eseries.js`. Given a value + series, return the nearest standard value and % error. Underpins the LED-resistor and divider calcs, and annotates resistance/capacitance results everywhere.

Series: **E6, E12, E24** (covers 20/10/5%), **E48, E96, E192** (precision). Define E24 and E96 explicitly (E96 is reused by §4.10's EIA-96); derive E6/E12 as subsets, E48/E192 from their standard tables.

```js
const E24 = [10,11,12,13,15,16,18,20,22,24,27,30,33,36,39,43,47,51,56,62,68,75,82,91];
const E96 = [100,102,105,107,110,113,115,118,121,124,127,130,133,137,140,143,147,150,154,158,
  162,165,169,174,178,182,187,191,196,200,205,210,215,221,226,232,237,243,249,255,261,267,274,
  280,287,294,301,309,316,324,332,340,348,357,365,374,383,392,402,412,422,432,442,453,464,475,
  487,499,511,523,536,549,562,576,590,604,619,634,649,665,681,698,715,732,750,768,787,806,825,
  845,866,887,909,931,953,976]; // 96 entries

// nearest by ratio (log distance), across adjacent decades
function snap(val, series) {
  const dec = Math.floor(Math.log10(val));
  let best = null, bestErr = Infinity;
  for (const s of series) {
    const sn = s / Math.pow(10, Math.floor(Math.log10(s)));   // -> [1,10)
    for (const k of [dec - 1, dec, dec + 1]) {
      const cand = sn * Math.pow(10, k);
      const err = Math.abs(cand - val) / val;
      if (err < bestErr) { bestErr = err; best = cand; }
    }
  }
  return { value: best, errPct: (best - val) / val * 100 };
}
```
Fixtures (verified): 4700→E24 4700 (0%) / E96 4750 (+1.06%); 512→E96 511 (−0.20%); 68.2→E24 68 (−0.29%).

UI touch: wherever a resistance/capacitance value is shown (Convert, Codes, calc outputs), offer a tiny series picker (E24/E96 default E24) that appends `≈ 4.7k (E24)` with the error. Low-key, `--txt-dim`.

### 4.13 EE-calc panel + PCB-layout aids  ⭐ (new **Tools** tab)

A fifth tab, **Tools**: a scrollable column of compact, collapsible calculator cards. Each card = inputs + a live amber readout, same component vocabulary as the rest. All formulas below are textbook; the PCB ones are approximations — label them as such.

**Electronics calcs**
- **Ohm's law / power** — enter any two of V, I, R, P; compute the rest (`V=IR`, `P=VI=I²R=V²/R`).
- **LED series resistor** — `R = (Vsupply − Vf) / If`; dissipation `(Vsupply − Vf)·If`. Snap R **up** to the next E-series value (so If ends up ≤ target) and flag the resistor power rating needed.
- **Voltage divider** — `Vout = Vin·R2/(R1+R2)`. Two modes: compute Vout from R1/R2, or suggest E-series R1/R2 pairs for a target Vout (show actual ratio + error).
- **RC / LC** — RC cutoff `fc = 1/(2πRC)`, τ = RC; LC resonance `f = 1/(2π√(LC))`.
- **Reactance** — `Xc = 1/(2πfC)`, `Xl = 2πfL`.

**PCB-layout aids** (you do controlled-impedance work — frame these honestly)
- **Trace width (IPC-2221)** — verified:
  ```js
  // I [A], dT [°C rise], oz [copper weight], ext [external layer?]
  function traceWidth(I, dT, oz, ext) {
    const k = ext ? 0.048 : 0.024;
    const area_mil2 = Math.pow(I / (k * Math.pow(dT, 0.44)), 1 / 0.725);
    const th_mil = oz * 1.378;                 // 1 oz ≈ 1.378 mil
    const width_mil = area_mil2 / th_mil;
    return { width_mil, width_mm: width_mil * 0.0254 };
  }
  ```
  Fixtures (verified): 1 A / 10 °C / 1 oz / external → 11.8 mil ≈ **0.30 mm**; 3 A → 53.8 mil ≈ 1.37 mm.
- **Microstrip / stripline Z₀ (IPC-2141 approximation)**:
  ```js
  const microstrip = (w,h,t,er) => 87/Math.sqrt(er+1.41) * Math.log(5.98*h/(0.8*w+t));     // all mm
  const stripline  = (w,b,t,er) => 60/Math.sqrt(er)      * Math.log(4*b/(0.67*Math.PI*(0.8*w+t)));
  ```
  Sanity: microstrip w=0.3, h=0.17, t=0.035, εr=4.3 → ~48 Ω.
  **Caveat to show in the card:** these are single-ended IPC-2141 estimates with limited validity ranges; differential impedance is *not* simply 2×Z₀ (coupling matters), and εr varies with frequency and glass weave. For real USB diff-pair control, use your fab's controlled-impedance stackup / a field solver — treat this as a first-pass sanity check only.

**Sourcing**
- **Header finder** (§4.6) — pitch · gender · rows · pins → distributor search buttons (LCSC/Octopart/Mouser/Farnell). Lives here because it isn't tied to a converted value.

The Tools tab is the place where the EE-calc/PCB/sourcing cards live; keep them collapsed by default so the tab opens tidy. Use `<details>`/`<summary>` (no JS needed) or a simple accordion.

---

## 5. Design system (match exactly — do not introduce new colours)

The aesthetic is a dark "bench instrument": charcoal panels, amber monospace readouts like a multimeter/caliper display, one teal secondary accent. Tokens already in `popup.css :root`:

```css
--bg:#15171c; --panel:#1c1f26; --panel-2:#23272f; --inset:#0e1014;
--line:#2c313b; --line-soft:#242832;
--txt:#e6e8ec; --txt-dim:#8b929e; --txt-faint:#5b626d;
--amber:#ffb84d; --amber-deep:#f59e1b; --amber-glow:rgba(255,184,77,.18);
--teal:#5fd1c4;
--mono: ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;
--sans: ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
```

Rules:
- Result readouts: amber, `--mono`, with `--amber-glow` text-shadow (the `.readout` / `.calc-result` pattern). The capacitor **code** is a readout — render it large and amber like a marking.
- Category chips, tabs, unit selects: reuse existing `.chip`, `.tab`, `.unit-select` classes — don't restyle.
- New Codes and Tools tabs follow the same `.panel` / `.field` / `.io` structure.
- **Tab nav now holds 5 tabs** (Convert · Currency · Calc · Codes · Tools) at 340 px. Shorten labels if needed (e.g. Conv · Cur · Calc · Code · Tools) and/or reduce `.tab` padding — keep them evenly spaced and the active-amber underline. The Tools tab scrolls vertically; cap the popup body height and let it scroll, don't grow the popup.
- Resistor bands are the **only** place new colour is allowed, because the colours *are the data*. Everything around them stays in the token palette. The Prog-mode bit grid uses `--amber` for set bits, `--panel`/`--txt-faint` for cleared.
- No web fonts (offline, instant). System stacks only.
- Keep popup width 340px; `.detached` mode is full-width.
- Visible keyboard focus, reduced-motion respected (already in CSS — extend, don't drop).

---

## 6. Engineering constraints (hard requirements)

- **Manifest V3**, targeting **Chrome/Edge/Brave**. (Firefox is not a target.)
- **No `eval`/`new Function`/inline scripts/inline handlers** — CSP. Wire events in `popup.js`.
- **No `localStorage`/`sessionStorage`** — `chrome.storage.local` only.
- **No new dependencies, no bundler, no build step.** Plain ES, loaded via `<script src>`.
- All external data sources stay **keyless** — Frankfurter (fiat), CoinGecko/Coinbase (crypto). No keyed/paid APIs, ever.
- All network calls fail gracefully to cache; never leave a dead readout with no message.
- Pure logic functions (converters, code codecs, parser) must be DOM-free and unit-testable in Node.
- Accessibility floor: keyboard operable, visible focus, `aria-label` on icon buttons (follow existing markup).
- **Permissions** (keep minimal): `storage`, `contextMenus`, `scripting`, `activeTab`. `host_permissions`: frankfurter (×2), `https://api.coingecko.com/*`, optionally `https://api.coinbase.com/*`. Do **not** add `tabs` or broad `<all_urls>` host access (the optional auto-detect toggle in §4.9 is the only thing that would, and it's opt-in).

---

## 7. File structure (proposed)

`popup.js` is getting big. Split the **data and pure logic** out; keep one entry script. Since there's no bundler, load order matters — list pure modules before `popup.js` in `popup.html`.

```
bench-converter/
├── manifest.json       MV3; permissions per §6; version bump per phase
├── popup.html          + <script> tags for data/*.js BEFORE popup.js
├── popup.css           + .codes-tab, .resistor-bands, .source-strip styles (tokens only)
├── background.js       service worker: registers context menu, handles onClicked (§4.9)
├── data/
│   ├── units.js        SI table, METRIC defs, explicit Length/Temp/Weight, AWG, convert helpers
│   ├── codes.js        cap codec, resistor-band codec, SMD resistor (3/4-digit + EIA-96) codec, tables
│   ├── eseries.js      E6/E12/E24/E48/E96/E192 tables + snap(); E96 reused by EIA-96 in codes.js
│   ├── calc.js         pure helpers: programmer base/bitwise/two's-complement, EE + PCB formulas
│   ├── sources.js      DISTRIBUTORS url-template config + package (imperial/metric/size) table
│   └── parse.js        parseQuantity(text) lexicon + matcher (shared: popup + injection)
├── popup.js            UI wiring only: tabs, render, events, copy
└── icons/
```

Load order in `popup.html`: `eseries.js` before `codes.js` (codes uses E96); all `data/*.js` before `popup.js`. `calc.js` holds the Prog-mode and Tools-tab math as pure functions (Node-testable); `popup.js` only wires them to the DOM.

Crypto rate logic lives alongside the existing currency code in `popup.js` (or a small `data/rates.js` if it gets large). `background.js` and the injected card from §4.9 must reuse `parse.js`/`units.js` — keep those dependency-free so they load in a worker/injected context as well as the popup.

Expose pure functions on a small namespace (e.g. `window.BC = {convert, encodeCapacitor, ...}`) since there's no module system. Keep it tidy. If you'd rather use `<script type="module">` + `import`, that's fine in MV3 popups — pick one and be consistent.

---

## 8. Definition of done

- [ ] Convert tab has working **Capacitance** and **Current** categories (plus recommended ones) via the generic SI engine; swap, quick-table, copy all work.
- [ ] Capacitance quick-table includes the EIA **code** row.
- [ ] New **Codes** tab: capacitor tool decodes & encodes, auto-detecting code vs value; shows pF/nF/µF + tolerance; matches every row of the §10 fixture.
- [ ] Resistor colour-code tool renders coloured bands and converts both directions.
- [ ] **SMD resistor code** tool decodes 3-digit, 4-digit, and EIA-96 markings (passes §10 fixtures), auto-detecting the system.
- [ ] **Programmer's converter**: Calc has Calc/Prog toggle; hex/dec/bin sync live; bit-width + signed/unsigned + bitwise ops + bit grid work; 64-bit uses BigInt; pure helpers Node-tested.
- [ ] **E-series snap** (`eseries.js`) is pure, Node-tested, and annotates R/C values; E96 shared with EIA-96.
- [ ] **Tools tab**: Ohm's law, LED resistor, voltage divider, RC/LC, reactance, IPC-2221 trace width (passes §10), microstrip/stripline Z₀ — each with its caveat where applicable; cards collapsed by default; tab scrolls without growing the popup.
- [ ] **Source strip** in Capacitance/Resistance + Codes tab: package selector (persisted), distributor buttons open prefilled keyword searches in a new tab via anchors (no `tabs` permission); package metric/size reference visible.
- [ ] **Header finder** (Tools tab): pitch · gender · rows · pins build a keyword (matches §10 fixtures) and open at LCSC/Octopart/Mouser/Farnell via the shared `DISTRIBUTORS` config; last-used pitch/gender persisted.
- [ ] **Crypto** in Currency tab: fiat↔crypto↔crypto all convert via USD pivot; CoinGecko keyless; live timestamp distinct from ECB; offline fallback to cache; Coinbase fallback wired.
- [ ] **AWG** converter: AWG ⇄ mm² ⇄ diameter exact (passes §10 fixtures); ampacity shown from a cited reference with the approximate/safety caveat visible.
- [ ] **Selection → convert**: right-click a selection → floating result card via context menu + `activeTab`/`scripting`; `parseQuantity` is pure and Node-tested; no broad host permission; conservative (no match → no card). Optional auto-detect toggle, if built, is off by default.
- [ ] All pure logic — cap/resistor-band/SMD codecs, AWG helpers, `snap`, programmer + EE/PCB helpers in `calc.js`, and `parseQuantity` — is DOM-free and passes Node tests against §10.
- [ ] No `eval`, no `localStorage`, no new deps; CSP-clean; minimal permissions (§6); loads unpacked with no console errors.
- [ ] Visual: new UI is indistinguishable in style from existing tabs (tokens only; resistor bands excepted).
- [ ] Existing Convert/Currency/Calc/detach/Alt+Shift+C behaviour unchanged.

---

## 9. Build plan

Grouped into phases. **Phase 1 is the working core**; ship/test it before moving on. Phases 2–4 are independent of each other and can land in any order. Phase 5 (selection→convert) is the big one — do it last, on top of a solid core.

**Phase 0 — orient**
1. Read `popup.js`, `popup.css`, `popup.html`, `manifest.json`. Note `CATEGORIES`, `fmt`, `convertValue`, quick-table, tab-switching.

**Phase 1 — engine + codes (core; the milestone)**
2. `data/eseries.js`: E-series tables + `snap()` (§4.12). Node-test.
3. `data/units.js`: SI table + `METRIC` defs + `buildCategories()` merging explicit + generated categories. Refactor Convert to consume it; verify Length/Temp/Weight unchanged.
4. Add Capacitance + Current (+ recommended) with defaults (§4.1). Confirm quick-table + copy.
5. `data/codes.js`: cap codec (§4.2), resistor-band codec (§4.3), SMD resistor codec (§4.10, reuses E96). Node-test all against §10.
6. Build the **Codes** tab: capacitor, resistor-band (SVG), SMD cards. Add the cap-code row to the capacitance quick-table. Wire E-series annotation.
7. Smoke-test, commit. **This is a releasable milestone.**

**Phase 2 — sourcing + wire gauge**
8. `data/sources.js` + the **Source strip** (§4.6) in Capacitance/Resistance and Codes.
9. **Header finder** (§4.6): pitch/gender/rows/pins query builder + distributor anchor buttons (UI home: Tools tab). Reuses `DISTRIBUTORS`.
10. **AWG** (§4.8) in `units.js` with special handling + cited ampacity table + caveat. Node-test geometry.

**Phase 3 — money**
11. **Crypto** in Currency (§4.7): CoinGecko fetch + USD-pivot + grouped dropdowns + live timestamp + Coinbase fallback. Update `host_permissions`.

**Phase 4 — calculators**
12. `data/calc.js` pure helpers (programmer base/bitwise/two's-complement; Ohm/LED/divider/RC-LC/reactance; IPC-2221; microstrip/stripline). Node-test against §10.
13. **Prog mode** in the Calc tab (§4.11): hex/dec/bin sync, bit-width, signed/unsigned, bit grid (BigInt for 64-bit).
14. **Tools tab** (§4.13): collapsible EE + PCB cards (+ the Header finder from step 9) with caveats; scrolls without growing the popup.

**Phase 5 — selection → convert (separate phase, last)**
15. `data/parse.js` `parseQuantity()` (Node-test), `background.js` context menu, `chrome.scripting` injection + floating card (§4.9). Add `contextMenus`/`scripting`/`activeTab`.

**Ship**
16. Load unpacked in Chrome, click every tab, check the console, verify all §10 fixtures by hand. Bump `manifest.json` per phase (1.1 core, 1.2 sourcing/AWG, 1.3 crypto, 1.4 calculators, 1.5 selection).

Work in small commits within each phase.

---

## 10. Test fixtures

**Capacitor codes — from the reference image (decode and encode must both match):**

| µF | code | nF | pF |
|----|------|----|----|
| 0.1 | 104 | 100 | 100,000 |
| 0.12 | 124 | 120 | 120,000 |
| 0.15 | 154 | 150 | 150,000 |
| 0.22 | 224 | 220 | 220,000 |
| 0.27 | 274 | 270 | 270,000 |
| 0.33 | 334 | 330 | 330,000 |
| 0.39 | 394 | 390 | 390,000 |
| 0.47 | 474 | 470 | 470,000 |
| 0.68 | 684 | 680 | 680,000 |
| 1 | 105 | 1,000 | 1,000,000 |
| 2.2 | 225 | 2,200 | 2,200,000 |
| 4.7 | 475 | 4,700 | 4,700,000 |
| 10 | 106 | 10,000 | 10,000,000 |

Top-row markings: `100`=10 pF, `101`=100 pF, `102`=1 nF, `103`=10 nF, `104`=100 nF.

**Special multipliers / notation:** `479`=4.7 pF, `229`=2.2 pF, `109`=1 pF, `478`=0.47 pF, `22`=22 pF, `4R7`=4.7 pF, `104K`=0.1 µF ±10%.

**Conversion sanity:** 1 µF = 1000 nF = 1,000,000 pF; 1 A = 1000 mA = 1,000,000 µA; 1 kΩ = 1000 Ω.

**AWG geometry (exact, round-trips):** AWG 10 → 2.588 mm / 5.26 mm²; AWG 18 → 1.024 mm / 0.823 mm²; AWG 24 → 0.511 mm / 0.205 mm²; AWG 30 → 0.255 mm / 0.0509 mm²; 1/0 (n=0) → 8.251 mm / 53.5 mm²; 4/0 (n=−3) → 11.68 mm / 107.2 mm². (Ampacity values come from the cited reference table, not from these fixtures.)

**Resistor colours:** brown-black-red-gold = 1.0 kΩ ±5%; yellow-violet-orange = 47 kΩ; brown-black-black = 10 Ω; green-blue-brown-gold = 560 Ω ±5%.

**SMD resistor codes:** 3-digit `103`=10 kΩ, `470`=47 Ω, `4R7`=4.7 Ω, `R47`=0.47 Ω; 4-digit `1002`=10 kΩ, `4701`=4.7 kΩ, `R100`=0.1 Ω; EIA-96 `01C`=10 kΩ, `68X`=49.9 Ω, `01A`=100 Ω.

**E-series snap (verified):** 4700→E24 4700 (0%) / E96 4750 (+1.06%); 3300→E24 3300 / E96 3320 (+0.61%); 512→E24 510 (−0.39%) / E96 511 (−0.20%); 68.2→E24 68 (−0.29%) / E96 68.1 (−0.15%). E96 table length = 96.

**Programmer:** `0xFF`=255=`0b11111111`; 8-bit two's-complement `0xFF` signed = −1; `0x1234 & 0x00FF`=`0x34`; `1<<4`=16; 64-bit values exact via BigInt (e.g. `0xFFFFFFFFFFFFFFFF`=18446744073709551615).

**IPC-2221 trace width (verified):** 1 A / 10 °C / 1 oz / external → 11.8 mil ≈ 0.30 mm; 3 A → 53.8 mil ≈ 1.37 mm. **Microstrip sanity:** w=0.3, h=0.17, t=0.035 mm, εr=4.3 → ~48 Ω.

**EE calcs:** Ohm's law 5 V / 1 kΩ → 5 mA, 25 mW; LED 5 V supply, Vf=2.0 V, If=10 mA → 300 Ω (snap up E24 → 300 Ω exact), 30 mW; RC R=1 kΩ C=100 nF → fc≈1592 Hz.

**Header finder keywords:** male/2.54/1×40/straight → `pin header 2.54mm 1x40`; female/2.54/2×20/right-angle → `female header 2.54mm 2x20 right angle`; male/1.27/1×10 → `pin header 1.27mm 1x10`.

---

## 11. Icebox — genuinely deferred (don't build now)

Almost everything has been promoted into scope. What's left:

- **dBm ⇄ W ⇄ Vrms** (into 50 Ω) — a natural extra card in the Tools tab; add if RF work comes up.
- **Battery life estimator** (mAh ÷ load → runtime, with a derating factor) — relevant to low-power logger work.
- **Epoch / timestamp converter** — firmware-log timestamps; could be a Prog-mode extra.
- **Package dimension reference** as a standalone view — the data already exists in `sources.js` (§4.6); promote to its own card only if you want it browsable.

> **Now in scope:** SI engine + Capacitance/Current (§4.1), capacitor/resistor-band/SMD codes (§4.2/4.3/4.10), Source strip + header finder (§4.6), crypto (§4.7), AWG (§4.8), selection→convert (§4.9), programmer's converter (§4.11), E-series snap (§4.12), EE-calc + PCB aids (§4.13). Target: Chrome/Edge/Brave only.

Mention if you spot a clean hook for any remaining item while building, but don't implement without a green light.
