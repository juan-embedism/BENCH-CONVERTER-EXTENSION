# Bench Converter

A browser extension for electronics work. One click (or `Alt+Shift+C`) opens a small converter beside the page you are reading, so you do not need to open more tabs.

Works in Chrome, Edge and Brave (Manifest V3). No account, no API keys, no tracking.

## Features

| Tab | What it does |
|-----|--------------|
| **Conv** | Length, capacitance, current, voltage, resistance, power, frequency, inductance, AWG wire gauge (with ampacity guide), temperature, weight, data size. Shows E24/E96 nearest values and the capacitor code. Opens filtered searches at LCSC, Octopart, Mouser, DigiKey and Farnell for the value and package. |
| **Cur** | Live fiat rates (ECB, via Frankfurter) and crypto (CoinGecko, with Coinbase as fallback). Works offline from cache. |
| **Calc** | Expression calculator, and a programmer's mode: hex/dec/bin/oct, 8 to 64 bit, signed/unsigned, bitwise operations, clickable bit grid. |
| **Code** | Ceramic capacitor codes (`104` ⇄ 100 nF), resistor colour bands, SMD resistor markings (3-digit, 4-digit, EIA-96). |
| **Tools** | Ohm's law, LED resistor, voltage divider, RC/LC, reactance, IPC-2221 trace width, microstrip/stripline Z₀, header finder, distributor/Amazon/KiCad footprint search, R/C combinations, frequency/wavelength, battery life, epoch time, SMD package sizes at actual size. |
| **Shape** | Draws a shape at true 1:1 scale on screen (after a one-off calibration), as 2D, a dimensioned drawing or 3D. Exports PNG. |

On any web page, select a value such as `100 nF` or `3.3 V`, right-click it and choose **Bench Converter: convert selection** to see the conversions in a small card.

## Install

### From the zip

1. Download `bench-converter-<version>.zip` and extract it to a folder you will keep.
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Switch on **Developer mode**.
4. Click **Load unpacked** and select the extracted folder.
5. Optional: pin the extension to the toolbar.

To update, extract the new zip over the same folder and click the reload icon on the extension card.

### From the repository

Clone the repository and do steps 2 to 4 with the repository folder.

## Permissions and privacy

| Permission | Why |
|------------|-----|
| `storage` | Remembers your last package, header settings, calibration and cached rates on this computer only. |
| `contextMenus`, `activeTab`, `scripting` | The right-click "convert selection" card. Access is given for the clicked tab only, and only when you click. |
| Frankfurter, CoinGecko, Coinbase hosts | Currency and crypto rates. These keyless public APIs are the only network requests the extension makes. |
| `<all_urls>` (optional) | Requested only if you use **Pick from page** in the pop-out window. You can refuse it; everything else still works. |

The extension sends no analytics and collects no personal data.

## Build the zip

No build step or dependencies are needed. From the repository folder:

```sh
mkdir -p dist
git archive --format=zip -o dist/bench-converter-$(node -p "require('./manifest.json').version").zip HEAD
```

`git archive` packages the committed files. `.gitattributes` keeps tests, the spec and other development files out of the zip.

## Test

```sh
node test/run.js
```

This runs the unit tests for all conversion logic against the fixtures in `bench-converter-spec.md` §10, plus static checks of the Manifest V3 and CSP rules (no `eval`, no inline scripts, minimal permissions). Node 18 or later.

## Project layout

```
manifest.json    MV3 manifest
popup.html/css   UI
popup.js         UI wiring only
background.js    service worker: right-click "convert selection"
data/            pure logic, no DOM: units, codes, E-series, calculators, parser, shapes, distributor links
test/run.js      Node tests
```

Changes are recorded in `CHANGELOG.md`.
