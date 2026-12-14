# Change log

Version numbers match `version` in `manifest.json`.

## 1.6.0 (2026-12-14)

- **New: LCSC search in the top bar.** The search bar now has **Octopart** and **LCSC** buttons. Enter searches the site used last (remembered). With the box empty, a button opens the site's home page.
- **Fix: large and small numbers.** Results of 10⁹ or more, or 10⁻⁹ or less, lost their exponent: 10 GHz in Hz showed `1.000000e+1` instead of `1e+10`. The formatter is now one shared, tested function for the popup and the right-click card, and exponent results drop their trailing zeros (`1e-7`, not `1.000000e-7`).
- **Fix: E-series label.** Exact standard values showed `-0.00%`. They now show "· E24 value". Resistor labels use k/M notation (`4.7k`, not `4700`).
- **Fix: LED resistor** power is shown to 3 significant figures.
- **README** rewritten with screenshots of every feature (`docs/images`).
- **Tests:** 253 Node tests; 69 in-browser checks, including the search bar.

## 1.5.1 (2026-12-14)

Fixes found during a full verification run in a real browser (Edge 159, extension loaded unpacked).

- **Popup height:** Codes, Tools and Prog views were taller than the 600 px popup limit in Chrome and Edge. The extra height added outer scrollbars, which also clipped the Shape tab. All views now fit, and long panels scroll inside the popup.
- **Prog, 64-bit:** the lower bit-grid rows were cut off and could not be reached. The Calc panel now scrolls, and the grid shows 16 bits per row at 32 and 64 bits.
- **Calc:** `-2^2` gave `4`. It now gives `-4` (power binds tighter than unary minus). A trailing decimal point (`1.`) is accepted.
- **Currency:** cached ECB rates were never refreshed after the first fetch. They now refresh after 6 hours. Cached values show at once while the refresh runs, and stale values are labelled "offline (cached)".
- **Crypto:** cached prices were labelled "live" when the network was down. They are now labelled "offline · cached". The Coinbase fallback fetches all coins in parallel.
- **Convert selection / Pick from page:** the parser now scans past text that does not match a unit (for example "Part 1 of 100 nF"), ignores digits inside part numbers (`STM32F4`), and accepts spelled-out units (`12 Volts`, `10 ohms`), `k`/`M` resistor shorthand, `25° C` and the Unicode minus sign.
- **Context menu:** menus are cleared before they are created again, so updating the extension no longer logs duplicate-id errors.
- **Code quality:** the expression evaluator moved to `data/calc.js`, so the Node tests now cover it. Unused source-strip bookkeeping was removed.
- **Housekeeping:** removed the stale 20 MB `release_dist.html`; use the zip on the GitHub release instead.
- **Tests:** 239 Node tests (was 178), including static checks of the Manifest V3 and CSP rules in spec §6.

## 1.5.0

Selection → convert, Shape visualiser and all spec phases 1 to 5.
