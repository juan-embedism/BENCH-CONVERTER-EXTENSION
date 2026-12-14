# Bench Converter

A browser extension for electronics work. Click the toolbar icon (or press `Alt+Shift+C`) and a small converter opens beside the datasheet or BOM you are reading. You get unit conversions, component codes, quick calculators and parts searches without opening more tabs.

Works in Chrome, Edge and Brave. No account, no API keys, no tracking.

**[Download the latest release](https://github.com/juan-embedism/BENCH-CONVERTER-EXTENSION/releases/latest)**

<p align="center"><img src="docs/images/popup-convert.png" width="340" alt="Bench Converter popup converting 100 nF to 0.1 µF"></p>

## Contents

- [Install](#install)
- [Part search (Octopart and LCSC)](#part-search-octopart-and-lcsc)
- [Conv: unit converter](#conv-unit-converter)
- [Cur: currency and crypto](#cur-currency-and-crypto)
- [Calc: calculator and programmer mode](#calc-calculator-and-programmer-mode)
- [Code: component markings](#code-component-markings)
- [Tools: engineering calculators](#tools-engineering-calculators)
- [Shape: true-scale shapes](#shape-true-scale-shapes)
- [Convert a value on any web page](#convert-a-value-on-any-web-page)
- [Permissions and privacy](#permissions-and-privacy)
- [Accuracy](#accuracy)
- [Development](#development)

## Install

1. Open the [latest release](https://github.com/juan-embedism/BENCH-CONVERTER-EXTENSION/releases/latest) and download `bench-converter-<version>.zip`.
2. Extract it to a folder you will keep. The browser loads the extension from this folder every time, so do not delete or move it.
3. Open `chrome://extensions` (Edge: `edge://extensions`).
4. Switch on **Developer mode** (top right).
5. Click **Load unpacked** and select the extracted folder.
6. Click the puzzle-piece icon in the toolbar and pin **Bench Converter**.

**Update:** extract the new zip over the same folder, then click the reload icon on the extension's card in `chrome://extensions`.

**Pop out:** the arrow button at the top right opens the converter in its own window, which stays open beside the page.

## Part search (Octopart and LCSC)

<img src="docs/images/search-bar.png" width="352" alt="Search bar with Octopart and LCSC buttons">

The bar at the top is always visible. Type a part number or keyword, then click **Octopart** or **LCSC** to search that site in a new tab. Press **Enter** to search the site you used last (shown with a highlighted border). With the box empty, each button opens the site's home page.

## Conv: unit converter

Type a value, pick the units, and read the result in amber. Click any result to copy it. The swap button exchanges the two units.

| Category | Units |
|----------|-------|
| Length | mil, mm, inch, cm, µm, m, ft |
| Capacitance | pF, nF, µF, mF, F |
| Current | µA, mA, A, kA |
| Voltage | µV, mV, V, kV |
| Resistance | Ω, kΩ, MΩ |
| Power | µW, mW, W, kW |
| Frequency | Hz, kHz, MHz, GHz |
| Inductance | nH, µH, mH, H |
| AWG | wire gauge ⇄ diameter ⇄ area, with ampacity |
| Temp | °C, °F, K |
| Weight | g, kg, oz, lb |
| Data | bit, byte, kB/KiB, MB/MiB, GB/GiB, TiB |

For capacitance, resistance and inductance the converter also shows:

- **E-series check:** whether the value is a standard E24 or E96 value, or the nearest one and the error in %.
- **Capacitor code:** the 3-digit marking (for example 100 nF → `104`).
- **Distributor links:** choose a package (0402, 0603, … or through-hole) and click LCSC, Octopart, Mouser, DigiKey or Farnell. Each link opens a search already filtered for that value and package. Hover a package to see its metric code and size in mm.

**Pick from page** (in the pop-out window) lets you click a value on the web page instead of typing it.

**AWG** takes a gauge (`18`, `4/0`), an area in mm² or a diameter in mm or mil. It shows the nearest gauge, diameter, area, and a chassis and power-transmission current guide.

<img src="docs/images/convert-awg.png" width="326" alt="AWG 18 converted to diameter, area and ampacity">

## Cur: currency and crypto

<img src="docs/images/currency.png" width="326" alt="1 GBP converted to USD at the ECB rate">

Converts between 32 currencies and 10 cryptocurrencies (BTC, ETH, USDT, USDC, SOL, XRP, DOGE, ADA, BNB, LTC), in any direction. Fiat rates are the European Central Bank daily rates. Crypto prices are live from CoinGecko, with Coinbase as a fallback. Rates are saved, so the tab still works offline. The line under the result says where the rate came from, and whether it is a saved (offline) value.

## Calc: calculator and programmer mode

<table><tr>
<td><img src="docs/images/calc.png" width="326" alt="Expression calculator"></td>
<td><img src="docs/images/prog.png" width="326" alt="Programmer mode showing 0xDEADBEEF"></td>
</tr></table>

**Calc** evaluates expressions as you type: `+ - * / % ^ ( )` and scientific notation such as `4.7e-6`. Press Enter or `=` to keep the result.

**Prog** shows one value in hex, decimal, binary and octal at the same time. Type in any of the four boxes and the others follow.

- Bit width 8, 16, 32 or 64 (64-bit values are exact).
- Signed (two's complement) or unsigned.
- AND, OR, XOR, NOT, shift left and shift right: enter a value, press the operation, enter the second value, press `=`.
- Click any bit in the grid to flip it. Useful for building register masks.
- Shows the low byte as an ASCII character.

## Code: component markings

<table><tr>
<td valign="top"><img src="docs/images/code-capacitor.png" width="300" alt="Capacitor code 104K decoded"></td>
<td valign="top"><img src="docs/images/code-resistor.png" width="300" alt="4.7 kΩ resistor colour bands"></td>
</tr><tr>
<td valign="top"><img src="docs/images/code-smd.png" width="300" alt="SMD code 01C decoded as 10 kΩ"></td>
<td valign="top">

**Ceramic capacitor:** type a marking (`104`, `104K`, `4R7`, `22`) to get pF, nF, µF and the tolerance. Or type a value with a unit to get the marking.

**Resistor colour bands:** type a value to see the four bands drawn on a resistor, or choose the band colours to get the value.

**SMD resistor:** type the marking printed on the part. 3-digit (`103`, `4R7`), 4-digit (`1002`, `R100`) and EIA-96 (`01C`, `68X`) are detected automatically.

Each card has the same distributor links as the converter.

</td></tr></table>

## Tools: engineering calculators

<img src="docs/images/tools-list.png" width="300" align="right" alt="Tools tab with collapsed cards">

Each tool is a card. Click its title to open it. Results update as you type and copy when clicked.

| Tool | What it gives you |
|------|-------------------|
| Ohm's law / power | Enter any two of V, I, R, P to get the other two. |
| LED series resistor | Resistor for a supply, forward voltage and current, rounded up to the next E24 value, plus the power rating needed. |
| Voltage divider | Vout and ratio from Vin, R1 and R2. |
| RC / LC | RC cut-off frequency and time constant, LC resonant frequency. |
| Reactance | Xc and Xl at a frequency. |
| Trace width (IPC-2221) | Track width in mil and mm for a current, temperature rise, copper weight and layer. |
| Microstrip / stripline Z₀ | Estimated single-ended impedance from track width, dielectric height, copper thickness and εr. |
| Header / connector finder | Pitch, male/female, rows, pins and orientation become a search at five distributors. |
| Distributor search | One part number, searched at LCSC, Octopart, Mouser, DigiKey and Farnell. |
| Amazon search | UK, US and DE stores. |
| KiCad footprint / symbol finder | Searches SnapEDA, Component Search Engine, Ultra Librarian and Octopart CAD for a part number. |
| Resistor / capacitor combos | Series and parallel totals for a list such as `10k, 4.7k, 1k`. |
| Frequency · period · wavelength | Period and free-space wavelength. |
| Battery life | Runtime from capacity, load current and a derating factor. |
| Epoch ⇄ datetime | Unix time to UTC and local time, and back. |
| Package sizes (actual) | 01005 to 2512 chip packages drawn at real size. |

<br clear="right">

<table><tr>
<td valign="top"><img src="docs/images/tool-ohm.png" width="300" alt="Ohm's law: 5 V across 1 kΩ"></td>
<td valign="top"><img src="docs/images/tool-led.png" width="300" alt="LED resistor for 3.3 V, 2.0 V, 5 mA"></td>
</tr><tr>
<td valign="top"><img src="docs/images/tool-trace.png" width="300" alt="IPC-2221 trace width for 2 A"></td>
<td valign="top"><img src="docs/images/tool-z0.png" width="300" alt="Microstrip and stripline impedance"></td>
</tr><tr>
<td valign="top"><img src="docs/images/tool-header.png" width="300" alt="Header finder: 2x20 pin header"></td>
<td valign="top"><img src="docs/images/tool-combo.png" width="300" alt="Resistor combinations"></td>
</tr><tr>
<td valign="top"><img src="docs/images/tool-pkg.png" width="300" alt="SMD package sizes at actual size"></td>
<td></td>
</tr></table>

## Shape: true-scale shapes

Draws a shape at its real size on your screen, so you can hold a part, PCB or enclosure up to it. Clicking the Shape tab opens a larger pop-out window.

- Shapes: rectangle (with corner radius), circle, ellipse, regular polygon, triangle from three sides, and a free **profile** drawn with moves such as `r45 u7 l15 u8 l30` (right 45, up 7, …).
- Units: mm, cm or inch.
- Views: **2D**, **Drawing** (dimensions and angles) and **3D** (extruded to a depth).
- **Fit** shrinks a large shape to the window. **Save PNG** exports the view.
- **Calibrate** once for your screen: match a bank card on screen to a real one, or enter your screen's resolution and diagonal. True size needs 100% browser zoom.

<table><tr>
<td><img src="docs/images/shape-drawing.png" width="380" alt="Triangle 30/40/50 mm with dimensions and angles"></td>
<td><img src="docs/images/shape-3d.png" width="380" alt="Hexagon extruded 20 mm in 3D"></td>
</tr></table>

## Convert a value on any web page

<img src="docs/images/selection-card.png" width="760" alt="Selected 100 nF on a datasheet, with the conversion card">

Select a value on a page, right-click, and choose:

- **Bench Converter: convert selection** shows a small card with the value in the other units. Click a line to copy it. Press Esc or click elsewhere to close it.
- **Send selection to Bench Converter** opens the converter with the value already filled in.

It recognises values such as `100 nF`, `4.7uF`, `3.3 V`, `12 Volts`, `10 kΩ`, `4.7k`, `25 °C`, `1.27 mm` and `16 MHz`. It skips text that is not a value, so `STM32F4` is not read as 32 F. If nothing in the selection is a value, it says so.

## Permissions and privacy

| Permission | Why |
|------------|-----|
| `storage` | Remembers your settings (package, search site, header options, calibration) and saved rates, on this computer only. |
| `contextMenus`, `activeTab`, `scripting` | The right-click card. Access is to the tab you clicked only, and only when you click. |
| Frankfurter, CoinGecko, Coinbase | Currency and crypto rates. These are the only network requests the extension makes, and they need no keys. |
| All sites (optional) | Asked for only when you use **Pick from page**. You can refuse it and everything else still works. |

Searches open the distributor's own site in a new tab. The extension sends no analytics and collects no personal data.

## Accuracy

Unit conversions, component codes, AWG geometry and E-series values are exact and tested. Some results are estimates, and the cards say so:

- **Ampacity** depends on insulation, bundling, ambient temperature and duty cycle. Use it as a guide only, not for safety-critical sizing. Source: PowerStream / *Handbook of Electronic Tables and Formulas*.
- **IPC-2221 trace width** and **IPC-2141 impedance** are first estimates. Differential impedance is not 2 × Z₀. For controlled-impedance work, use your fabricator's stackup or a field solver.
- **True-scale shapes** are only as accurate as your calibration.

## Development

No build step, no dependencies, no framework. Plain JavaScript loaded by `popup.html`.

```
manifest.json    Manifest V3
popup.html/css   UI
popup.js         UI wiring only
background.js    service worker: right-click menu and card
data/            pure logic, no DOM: units, codes, E-series, calculators, parser, shapes, distributor links
test/run.js      Node tests
docs/images/     README screenshots
```

**Test** (Node 18 or later):

```sh
node test/run.js
```

This tests all conversion logic against the fixtures in `bench-converter-spec.md` §10, plus static checks of the Manifest V3 and security rules (no `eval`, no inline scripts, minimal permissions).

**Build the zip:**

```sh
mkdir -p dist
git archive --format=zip -o dist/bench-converter-$(node -p "require('./manifest.json').version").zip HEAD
```

`git archive` packages the committed files. `.gitattributes` leaves tests, docs and the spec out of the zip.

Changes are recorded in [CHANGELOG.md](CHANGELOG.md).
