"use strict";
/* Node test harness — validates pure logic against spec §10.
   Run: node test/run.js   */

// Load data modules in dependency order (they attach to globalThis.BC).
require("../data/eseries.js");
require("../data/units.js");
require("../data/codes.js");
require("../data/sources.js");
require("../data/calc.js");
require("../data/parse.js");
require("../data/shapes.js");
const BC = globalThis.BC;

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; }
  else { fail++; console.log(`  ✗ ${name}` + (got !== undefined ? `  (got ${got})` : "")); }
}
// approx-equal to `digits` significant-ish figures
function close(a, b, tol) {
  tol = tol == null ? 1e-3 : tol;
  if (b === 0) return Math.abs(a) < tol;
  return Math.abs(a - b) / Math.abs(b) < tol;
}
function group(name) { console.log(name); }

/* ---------- §10 capacitor codes ---------- */
group("Capacitor codes");
const capTable = [
  [0.1, "104", 100, 100000], [0.12, "124", 120, 120000], [0.15, "154", 150, 150000],
  [0.22, "224", 220, 220000], [0.27, "274", 270, 270000], [0.33, "334", 330, 330000],
  [0.39, "394", 390, 390000], [0.47, "474", 470, 470000], [0.68, "684", 680, 680000],
  [1, "105", 1000, 1000000], [2.2, "225", 2200, 2200000], [4.7, "475", 4700, 4700000],
  [10, "106", 10000, 10000000],
];
for (const [uF, code, , pf] of capTable) {
  const d = BC.decodeCapacitor(code);
  ok(`decode ${code} -> ${pf}pF`, d && close(d.pf, pf, 1e-6), d && d.pf);
  ok(`encode ${pf}pF -> ${code}`, BC.encodeCapacitor(pf) === code, BC.encodeCapacitor(pf));
}
const capTop = [["100", 10], ["101", 100], ["102", 1000], ["103", 10000], ["104", 100000]];
for (const [code, pf] of capTop) ok(`decode ${code}=${pf}pF`, close(BC.decodeCapacitor(code).pf, pf, 1e-6));
const capSpecial = [["479", 4.7], ["229", 2.2], ["109", 1], ["478", 0.47], ["22", 22], ["4R7", 4.7]];
for (const [code, pf] of capSpecial) ok(`decode ${code}=${pf}pF`, close(BC.decodeCapacitor(code).pf, pf, 1e-6), BC.decodeCapacitor(code).pf);
const k = BC.decodeCapacitor("104K");
ok("104K -> 100000pF +tol K", k && close(k.pf, 100000, 1e-6) && k.tol === "K", k && k.tol);

/* ---------- §10 SI conversion sanity ---------- */
group("SI conversions");
const cats = BC.buildCategories();
ok("1 µF = 1e6 pF", close(BC.convertValue(cats.Capacitance, 1, "µF", "pF"), 1e6));
ok("1 µF = 1000 nF", close(BC.convertValue(cats.Capacitance, 1, "µF", "nF"), 1000));
ok("1 A = 1000 mA", close(BC.convertValue(cats.Current, 1, "A", "mA"), 1000));
ok("1 A = 1e6 µA", close(BC.convertValue(cats.Current, 1, "A", "µA"), 1e6));
ok("1 kΩ = 1000 Ω", close(BC.convertValue(cats.Resistance, 1, "kΩ", "Ω"), 1000));
ok("Length/Temp/Weight preserved", !!(cats.Length && cats.Temp && cats.Weight && cats.Weight.units.length === 4));
ok("Temp 100°C -> 212°F", close(BC.convertValue(cats.Temp, 100, "°C", "°F"), 212));

/* ---------- §10 AWG geometry ---------- */
group("AWG geometry");
const awg = [
  [10, 2.588, 5.26], [18, 1.024, 0.823], [24, 0.511, 0.205],
  [30, 0.255, 0.0509], [0, 8.251, 53.5], [-3, 11.68, 107.2],
];
for (const [n, dia, area] of awg) {
  ok(`AWG ${n} dia=${dia}mm`, close(BC.awgDia(n), dia, 2e-3), BC.awgDia(n).toFixed(3));
  ok(`AWG ${n} area=${area}mm²`, close(BC.awgArea(n), area, 5e-3), BC.awgArea(n).toFixed(3));
  ok(`AWG ${n} round-trip`, Math.abs(BC.areaToAwg(BC.awgArea(n)) - n) < 1e-6);
}

/* ---------- §10 resistor colour codes ---------- */
group("Resistor colour bands");
ok("brown-black-red-gold = 1k ±5%", (() => { const r = BC.decodeResistorBands(["brown", "black", "red", "gold"]); return r && close(r.ohms, 1000) && r.tolPct === 5; })());
ok("yellow-violet-orange = 47k", (() => { const r = BC.decodeResistorBands(["yellow", "violet", "orange"]); return r && close(r.ohms, 47000); })());
ok("brown-black-black = 10Ω", (() => { const r = BC.decodeResistorBands(["brown", "black", "black"]); return r && close(r.ohms, 10); })());
ok("green-blue-brown-gold = 560 ±5%", (() => { const r = BC.decodeResistorBands(["green", "blue", "brown", "gold"]); return r && close(r.ohms, 560) && r.tolPct === 5; })());
ok("encode 560 -> green,blue,brown,gold", JSON.stringify(BC.encodeResistorBands(560, 5)) === JSON.stringify(["green", "blue", "brown", "gold"]), JSON.stringify(BC.encodeResistorBands(560, 5)));
ok("encode 10 -> brown,black,black", BC.encodeResistorBands(10, 5).slice(0, 3).join() === "brown,black,black", BC.encodeResistorBands(10, 5).join());

/* ---------- §10 SMD resistor codes ---------- */
group("SMD resistor codes");
const smd = [
  ["103", 10000], ["470", 47], ["4R7", 4.7], ["R47", 0.47],
  ["1002", 10000], ["4701", 4700], ["R100", 0.1],
  ["01C", 10000], ["68X", 49.9], ["01A", 100],
];
for (const [code, ohms] of smd) {
  const r = BC.decodeSmd(code);
  ok(`SMD ${code} = ${ohms}Ω`, r && close(r.ohms, ohms, 1e-6), r && r.ohms);
}

/* ---------- §10 E-series snap ---------- */
group("E-series snap");
ok("E96 length 96", BC.E96.length === 96, BC.E96.length);
ok("E192 length 192", BC.E192.length === 192, BC.E192.length);
const sn = (v, s) => BC.snap(v, s);
ok("4700 E24 = 4700 (0%)", close(sn(4700, "E24").value, 4700) && Math.abs(sn(4700, "E24").errPct) < 0.01);
ok("4700 E96 = 4750 (+1.06%)", close(sn(4700, "E96").value, 4750) && close(sn(4700, "E96").errPct, 1.06, 0.02), sn(4700, "E96").errPct.toFixed(2));
ok("3300 E96 = 3320 (+0.61%)", close(sn(3300, "E96").value, 3320) && close(sn(3300, "E96").errPct, 0.61, 0.05), sn(3300, "E96").errPct.toFixed(2));
ok("512 E24 = 510 (-0.39%)", close(sn(512, "E24").value, 510) && close(sn(512, "E24").errPct, -0.39, 0.05), sn(512, "E24").errPct.toFixed(2));
ok("512 E96 = 511 (-0.20%)", close(sn(512, "E96").value, 511) && close(sn(512, "E96").errPct, -0.20, 0.1), sn(512, "E96").errPct.toFixed(2));
ok("68.2 E24 = 68 (-0.29%)", close(sn(68.2, "E24").value, 68) && close(sn(68.2, "E24").errPct, -0.29, 0.05), sn(68.2, "E24").errPct.toFixed(2));
ok("68.2 E96 = 68.1 (-0.15%)", close(sn(68.2, "E96").value, 68.1, 1e-3) && close(sn(68.2, "E96").errPct, -0.15, 0.1), sn(68.2, "E96").errPct.toFixed(2));

/* ---------- §10 programmer ---------- */
group("Programmer");
ok("0xFF = 255", BC.parseInBase("0xFF", "auto") === 255n);
ok("255 -> bin 11111111", BC.formatInBase(255n, 2) === "11111111");
ok("0xFF signed 8-bit = -1", BC.toSigned(255n, 8) === -1n, BC.toSigned(255n, 8));
ok("0x1234 & 0x00FF = 0x34", BC.formatInBase(BC.bitwise("AND", 0x1234n, 0x00ffn, 16), 16) === "34", BC.formatInBase(BC.bitwise("AND", 0x1234n, 0xffn, 16), 16));
ok("1 << 4 = 16", BC.bitwise("<<", 1n, 4n, 32) === 16n);
ok("64-bit 0xFFFF…FFFF = 18446744073709551615", BC.maskWidth(BC.parseInBase("0xFFFFFFFFFFFFFFFF", "auto"), 64) === 18446744073709551615n);

/* ---------- §10 IPC-2221 + microstrip ---------- */
group("PCB layout");
ok("trace 1A/10°C/1oz/ext ≈ 0.30mm", close(BC.traceWidth(1, 10, 1, true).width_mm, 0.30, 0.02), BC.traceWidth(1, 10, 1, true).width_mm.toFixed(3));
ok("trace 1A mil ≈ 11.8", close(BC.traceWidth(1, 10, 1, true).width_mil, 11.8, 0.01), BC.traceWidth(1, 10, 1, true).width_mil.toFixed(2));
ok("trace 3A ≈ 1.37mm", close(BC.traceWidth(3, 10, 1, true).width_mm, 1.37, 0.02), BC.traceWidth(3, 10, 1, true).width_mm.toFixed(3));
ok("microstrip ~48Ω", close(BC.microstrip(0.3, 0.17, 0.035, 4.3), 48, 0.05), BC.microstrip(0.3, 0.17, 0.035, 4.3).toFixed(1));

/* ---------- §10 EE calcs ---------- */
group("EE calcs");
const oh = BC.ohmsLaw({ V: 5, R: 1000 });
ok("5V/1k -> 5mA", close(oh.I, 0.005), oh.I);
ok("5V/1k -> 25mW", close(oh.P, 0.025), oh.P);
const led = BC.ledResistor(5, 2.0, 0.01, "E24");
ok("LED 5/2.0/10mA -> R=300", close(led.R, 300), led.R);
ok("LED dissipation ≈ 30mW", close(led.dissipationIdeal, 0.03), led.dissipationIdeal);
ok("RC 1k/100nF -> ~1592Hz", close(BC.rcCutoff(1000, 100e-9), 1592, 1e-3), BC.rcCutoff(1000, 100e-9).toFixed(1));

/* ---------- §10 header keywords ---------- */
group("Header finder");
ok("male/2.54/1x40 straight", BC.headerQuery({ pitch: "2.54mm", gender: "male", rows: 1, pins: 40, angle: "" }) === "pin header 2.54mm 1x40", BC.headerQuery({ pitch: "2.54mm", gender: "male", rows: 1, pins: 40, angle: "" }));
ok("female/2.54/2x20 RA", BC.headerQuery({ pitch: "2.54mm", gender: "female", rows: 2, pins: 20, angle: "ra" }) === "female header 2.54mm 2x20 right angle", BC.headerQuery({ pitch: "2.54mm", gender: "female", rows: 2, pins: 20, angle: "ra" }));
ok("male/1.27/1x10", BC.headerQuery({ pitch: "1.27mm", gender: "male", rows: 1, pins: 10, angle: "" }) === "pin header 1.27mm 1x10", BC.headerQuery({ pitch: "1.27mm", gender: "male", rows: 1, pins: 10, angle: "" }));

/* ---------- ceramic-cap deep distributor links ---------- */
group("Cap deep links");
const distOf = (id) => BC.DISTRIBUTORS.find((d) => d.id === id);
const ceramic = (id, pf, pkgImp, pkgMet) => distOf(id).deep.ceramic({ pf, pkgImp, pkgMet });
ok("LCSC 1nF 0402", ceramic("lcsc", 1000, "0402", "1005") === "https://www.lcsc.com/category/1142.html?scene=FULL_MATCH&globalKeyword=1nF%200402&s_z=n_q_t_1nF%200402", ceramic("lcsc", 1000, "0402", "1005"));
ok("Octopart 1nF 0402", ceramic("octopart", 1000, "0402", "1005") === "https://octopart.com/search?q=1nF%200402&full_query=1nF%200402&subcategory_id=6332", ceramic("octopart", 1000, "0402", "1005"));
ok("Mouser 1uF 0402", ceramic("mouser", 1e6, "0402", "1005") === "https://www.mouser.co.uk/c/passive-components/capacitors/ceramic-capacitors/mlccs-multilayer-ceramic-capacitors/multilayer-ceramic-capacitors-mlcc-smd-smt/?capacitance=1%20uF&case%20code%20-%20in=0402&termination%20style=SMD%2FSMT", ceramic("mouser", 1e6, "0402", "1005"));
ok("Mouser 4pF 0402", ceramic("mouser", 4, "0402", "1005").includes("capacitance=4%20pF"), ceramic("mouser", 4, "0402", "1005"));
ok("Mouser 1nF -> 1000 pF", ceramic("mouser", 1000, "0402", "1005").includes("capacitance=1000%20pF"), ceramic("mouser", 1000, "0402", "1005"));
ok("Mouser 10nF -> 0.01 uF", ceramic("mouser", 1e4, "0402", "1005").includes("capacitance=0.01%20uF"), ceramic("mouser", 1e4, "0402", "1005"));
ok("Mouser 100nF -> 0.1 uF", ceramic("mouser", 1e5, "0402", "1005").includes("capacitance=0.1%20uF"), ceramic("mouser", 1e5, "0402", "1005"));
ok("Farnell 1uF 0402", ceramic("farnell", 1e6, "0402", "1005") === "https://uk.farnell.com/c/passive-components/capacitors/ceramic-capacitors/smd-mlcc-multilayer-ceramic-capacitors?capacitance=1uf&capacitor-case-package=0402-1005-metric-", ceramic("farnell", 1e6, "0402", "1005"));
ok("Farnell 1pF 0603", ceramic("farnell", 1, "0603", "1608") === "https://uk.farnell.com/c/passive-components/capacitors/ceramic-capacitors/smd-mlcc-multilayer-ceramic-capacitors?capacitance=1pf&capacitor-case-package=0603-1608-metric-", ceramic("farnell", 1, "0603", "1608"));
ok("DigiKey 1nF 0402", ceramic("digikey", 1000, "0402", "1005") === "https://www.digikey.co.uk/en/products/result?keywords=1nF%200402", ceramic("digikey", 1000, "0402", "1005"));

/* ---------- resistor deep distributor links ---------- */
group("Resistor deep links");
const resistor = (id, ohms, pkgImp, pkgMet) => distOf(id).deep.resistor({ ohms, pkgImp, pkgMet });
ok("LCSC resistor -> category page", resistor("lcsc", 1, "0402", "1005") === "https://www.lcsc.com/category/1199.html", resistor("lcsc", 1, "0402", "1005"));
ok("Octopart 1R 0402", resistor("octopart", 1, "0402", "1005") === "https://octopart.com/search?q=1r%200402&full_query=1r%200402&subcategory_id=6309", resistor("octopart", 1, "0402", "1005"));
ok("Mouser 1 Ohm 0402", resistor("mouser", 1, "0402", "1005") === "https://www.mouser.co.uk/c/passive-components/resistors/film-resistors/thick-film-resistors-smd/?case%20code%20-%20in=0402&resistance=1%20Ohms", resistor("mouser", 1, "0402", "1005"));
ok("Mouser 100 Ohm 0603", resistor("mouser", 100, "0603", "1608") === "https://www.mouser.co.uk/c/passive-components/resistors/film-resistors/thick-film-resistors-smd/?case%20code%20-%20in=0603&resistance=100%20Ohms", resistor("mouser", 100, "0603", "1608"));
ok("Mouser 10k 0805", resistor("mouser", 10000, "0805", "2012").includes("resistance=10%20kOhms"), resistor("mouser", 10000, "0805", "2012"));
ok("Farnell 1ohm 0402", resistor("farnell", 1, "0402", "1005") === "https://uk.farnell.com/w/c/passive-components/resistors-fixed-value/chip-smd-resistors?resistance=1ohm&resistor-case-package=0402-1005-metric-", resistor("farnell", 1, "0402", "1005"));
ok("Farnell 100ohm 0603", resistor("farnell", 100, "0603", "1608") === "https://uk.farnell.com/w/c/passive-components/resistors-fixed-value/chip-smd-resistors?resistance=100ohm&resistor-case-package=0603-1608-metric-", resistor("farnell", 100, "0603", "1608"));
ok("DigiKey 4.7k 0603", resistor("digikey", 4700, "0603", "1608") === "https://www.digikey.co.uk/en/products/result?keywords=4.7k%200603", resistor("digikey", 4700, "0603", "1608"));

/* ---------- inductor deep distributor links ---------- */
group("Inductor deep links");
const inductor = (id, h, pkgImp, pkgMet) => distOf(id).deep.inductor({ h, pkgImp, pkgMet });
ok("LCSC 1uH 0402", inductor("lcsc", 1e-6, "0402", "1005") === "https://www.lcsc.com/category/1181.html?scene=FULL_MATCH&globalKeyword=1uH%200402&s_z=n_q_1uH%200402", inductor("lcsc", 1e-6, "0402", "1005"));
ok("Octopart 1uH 0402", inductor("octopart", 1e-6, "0402", "1005") === "https://octopart.com/search?q=1uH%200402&full_query=1uH%200402&category_id=4190&subcategory_id=4193", inductor("octopart", 1e-6, "0402", "1005"));
ok("Mouser 1nH 0402", inductor("mouser", 1e-9, "0402", "1005") === "https://www.mouser.co.uk/c/passive-components/inductors-chokes-coils/power-inductors-smd/?inductance=1%20nH&package%20%2F%20case=0402%20%281005%20metric%29", inductor("mouser", 1e-9, "0402", "1005"));
ok("Mouser 1uH 0603", inductor("mouser", 1e-6, "0603", "1608") === "https://www.mouser.co.uk/c/passive-components/inductors-chokes-coils/power-inductors-smd/?inductance=1%20uH&package%20%2F%20case=0603%20%281608%20metric%29", inductor("mouser", 1e-6, "0603", "1608"));
ok("Farnell 1nH 0402", inductor("farnell", 1e-9, "0402", "1005") === "https://uk.farnell.com/w/c/passive-components/inductors/inductors-chokes-coils?inductance=1nh&inductor-case-package=0402-1005-metric-", inductor("farnell", 1e-9, "0402", "1005"));
ok("Farnell 100nH 0603", inductor("farnell", 1e-7, "0603", "1608") === "https://uk.farnell.com/w/c/passive-components/inductors/inductors-chokes-coils?inductance=100nh&inductor-case-package=0603-1608-metric-", inductor("farnell", 1e-7, "0603", "1608"));
ok("DigiKey 1uH 0402", inductor("digikey", 1e-6, "0402", "1005") === "https://www.digikey.co.uk/en/products/result?keywords=1uH%200402", inductor("digikey", 1e-6, "0402", "1005"));

/* ---------- parseQuantity ---------- */
group("parseQuantity");
ok("'100 nF'", (() => { const p = BC.parseQuantity("100 nF"); return p && p.value === 100 && p.unit === "nF" && p.category === "Capacitance"; })());
ok("'4.7uF' -> µF", (() => { const p = BC.parseQuantity("4.7uF"); return p && close(p.value, 4.7) && p.unit === "µF"; })());
ok("'10kΩ'", (() => { const p = BC.parseQuantity("10kΩ"); return p && p.value === 10 && p.unit === "kΩ"; })());
ok("'3.3 V'", (() => { const p = BC.parseQuantity("3.3 V"); return p && close(p.value, 3.3) && p.unit === "V"; })());
ok("'25°C'", (() => { const p = BC.parseQuantity("25°C"); return p && p.value === 25 && p.unit === "°C"; })());
ok("no match -> null", BC.parseQuantity("hello world") === null);
const pq = (s) => BC.parseQuantity(s);
const is = (p, v, u) => !!p && close(p.value, v) && p.unit === u;
ok("skips unknown first pair: 'Part 1 of 100 nF'", is(pq("Part 1 of 100 nF"), 100, "nF"), JSON.stringify(pq("Part 1 of 100 nF")));
ok("part number not a value: 'STM32F4 at 3.3V'", is(pq("STM32F4 at 3.3V"), 3.3, "V"), JSON.stringify(pq("STM32F4 at 3.3V")));
ok("'12 Volts'", is(pq("12 Volts"), 12, "V"));
ok("'10 ohms'", is(pq("10 ohms"), 10, "Ω"));
ok("'4.7k' -> kΩ", is(pq("R1 4.7k 1%"), 4.7, "kΩ"), JSON.stringify(pq("R1 4.7k 1%")));
ok("'2.2 Mohm' -> MΩ", is(pq("2.2 Mohm"), 2.2, "MΩ"));
ok("'5 mmHg' is not mm", pq("5 mmHg") === null, JSON.stringify(pq("5 mmHg")));
ok("unicode minus '−40 °C'", is(pq("−40 °C"), -40, "°C"), JSON.stringify(pq("−40 °C")));
ok("'25° C'", is(pq("25° C"), 25, "°C"));
ok("'1,000 µF'", is(pq("1,000 µF"), 1000, "µF"));
ok("'300 K' stays Kelvin", is(pq("300 K"), 300, "K"));

/* ---------- shared number formatter ---------- */
group("fmt");
for (const [v, want] of [[1e10, "1e+10"], [1.5e10, "1.5e+10"], [2.4e9, "2.4e+9"], [1e-7, "1e-7"],
  [1e-10, "1e-10"], [2.753146e-5, "2.753146e-5"], [0.1, "0.1"], [100000, "100000"], [25.4, "25.4"],
  [999.9999999999999, "1000"], [0, "0"], [-3.5, "-3.5"], [NaN, "—"], [255n, "255"]])
  ok(`fmt(${String(v)}) = ${want}`, BC.fmt(v) === want, BC.fmt(v));

/* ---------- Calc expression evaluator ---------- */
group("Calc evaluator");
const ev = (s) => BC.evaluate(s);
ok("2*(3.3/0.15) = 44", close(ev("2*(3.3/0.15)"), 44));
ok("-2^2 = -4", ev("-2^2") === -4, ev("-2^2"));
ok("2^-1 = 0.5", ev("2^-1") === 0.5, ev("2^-1"));
ok("2^3^2 = 512 (right assoc)", ev("2^3^2") === 512, ev("2^3^2"));
ok("-3*2 = -6", ev("-3*2") === -6, ev("-3*2"));
ok("2*-3 = -6", ev("2*-3") === -6, ev("2*-3"));
ok("--2 = 2", ev("--2") === 2, ev("--2"));
ok("1e3/4 = 250", ev("1e3/4") === 250);
ok("trailing dot '1.+1' = 2", ev("1.+1") === 2);
ok("10%3 = 1", ev("10%3") === 1);
ok("bad input throws", (() => { try { ev("2+abc"); return false; } catch (_) { return true; } })());
ok("unbalanced paren throws", (() => { try { ev("(1+2"); return false; } catch (_) { return true; } })());

/* ---------- new helpers ---------- */
group("Data size");
ok("1 MiB = 1024 KiB", close(BC.convertValue(cats.Data, 1, "MiB", "KiB"), 1024));
ok("1 KiB = 8192 bit", close(BC.convertValue(cats.Data, 1, "KiB", "bit"), 8192));
ok("1 kB = 1000 B", close(BC.convertValue(cats.Data, 1, "kB", "B"), 1000));
ok("1 GiB = 1024 MiB", close(BC.convertValue(cats.Data, 1, "GiB", "MiB"), 1024));

group("Component combos");
ok("parallel 1k||1k = 500", close(BC.combineParallel([1000, 1000]), 500));
ok("series 1k+2k2+1k = 4200", close(BC.combineSeries([1000, 2200, 1000]), 4200));
ok("parallel 10k||10k||10k = 3333.3", close(BC.combineParallel([10000, 10000, 10000]), 10000 / 3));

group("Freq / period / wavelength");
ok("16MHz period = 62.5ns", close(BC.periodOf(16e6), 62.5e-9));
ok("100MHz λ ≈ 2.998m", close(BC.wavelengthOf(100e6), 2.99792458));
ok("1kHz period = 1ms", close(BC.periodOf(1000), 1e-3));

group("Battery life");
ok("2000mAh / 50mA @100% = 40h", close(BC.batteryLife(2000, 50, 100), 40));
ok("2000mAh / 50mA @80% = 32h", close(BC.batteryLife(2000, 50, 80), 32));

group("ASCII");
ok("0x41 = 'A'", BC.asciiInfo(0x41).printable && BC.asciiInfo(0x41).char === "A");
ok("0x20 = space", BC.asciiInfo(0x20).printable && BC.asciiInfo(0x20).char === "space");
ok("0x0A = LF", !BC.asciiInfo(0x0a).printable && BC.asciiInfo(0x0a).name === "LF");
ok("0x7F = DEL", !BC.asciiInfo(0x7f).printable && BC.asciiInfo(0x7f).name === "DEL");

/* ---------- shape geometry ---------- */
group("Shape units");
ok("1 in = 25.4 mm", close(BC.toMm(1, "in"), 25.4));
ok("2 cm = 20 mm", close(BC.toMm(2, "cm"), 20));
ok("100 mil = 2.54 mm", close(BC.toMm(100, "mil"), 2.54));

group("Shape: rect");
const rc = BC.shapeRect(45, 7, 0);
ok("45x7 bbox", close(rc.bbox.w, 45) && close(rc.bbox.h, 7));
ok("rect 4 verts", rc.outline.length === 4);
ok("corner r clamped to half-min", BC.shapeRect(10, 4, 99).radius === 2);

group("Shape: round");
const ci = BC.shapeCircle(20);
ok("circle ⌀20 -> r10", close(ci.round.rx, 10) && close(ci.round.ry, 10));
ok("circle bbox 20x20", close(ci.bbox.w, 20, 1e-2) && close(ci.bbox.h, 20, 1e-2));
const elp = BC.shapeEllipse(30, 15);
ok("ellipse 30x15 -> rx15 ry7.5", close(elp.round.rx, 15) && close(elp.round.ry, 7.5));

group("Shape: regular polygon");
const hex = BC.shapeRegularPolygon(6, 10, "flats");
ok("hex across-flats=10 -> side 5.7735", close(hex.sideLen, 5.7735, 1e-3), hex.sideLen);
ok("hex interior angle 120", close(hex.angles[0].deg, 120, 1e-3), hex.angles[0].deg);
ok("hex 6 verts", hex.outline.length === 6);
const sq = BC.shapeRegularPolygon(4, 10, "side");
ok("square side=10 interior 90", close(sq.angles[0].deg, 90, 1e-3), sq.angles[0].deg);
ok("bad polygon note", BC.shapeRegularPolygon(2, 10, "side").note !== "");

group("Shape: triangle SSS");
const tri = BC.shapeTriangleSSS(3, 4, 5);
ok("3-4-5 valid", tri.outline.length === 3 && tri.note === "");
ok("3-4-5 right angle at C", close(tri.angles[2].deg, 90, 1e-3), tri.angles[2].deg);
ok("3-4-5 angles sum 180", close(tri.angles.reduce((s, a) => s + a.deg, 0), 180, 1e-6));
ok("degenerate 1-1-5 rejected", BC.shapeTriangleSSS(1, 1, 5).outline.length === 0);

group("Shape: profile turtle");
const prof = BC.shapeProfile("r45 u7 l15 u8 l30", (n) => n);
ok("step profile 6 verts", prof.outline.length === 6, prof.outline.length);
ok("step profile bbox 45x15", close(prof.bbox.w, 45) && close(prof.bbox.h, 15));
ok("angled move a45:10", (() => { const p = BC.shapeProfile("r10 a45:14.142 d10", (n) => n); return p.outline.length >= 3 && close(p.outline[2].x, 20, 1e-2) && close(p.outline[2].y, 10, 1e-2); })());
ok("bad token -> note", BC.shapeProfile("r10 zz5", (n) => n).note !== "");

group("Shape calibration");
ok("card 342.4px -> 4 px/mm", close(BC.ppmmFromCard(342.4), 4, 1e-6));
ok("2560x1440 @27in -> ~4.28 px/mm", close(BC.ppmmFromResolution(2560, 1440, 27, 1), 4.283, 1e-2), BC.ppmmFromResolution(2560, 1440, 27, 1));
ok("dpr 2 halves css ppmm", close(BC.ppmmFromResolution(2560, 1440, 27, 2), BC.ppmmFromResolution(2560, 1440, 27, 1) / 2, 1e-9));

/* ---------- static checks: spec §6 hard constraints ---------- */
group("Static checks (§6)");
{
  const fs = require("fs"), path = require("path");
  const root = path.join(__dirname, "..");
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const manifest = JSON.parse(read("manifest.json"));
  const html = read("popup.html");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const code = ["background.js", ...scripts];
  ok("manifest is MV3", manifest.manifest_version === 3);
  ok("no 'tabs' permission", !manifest.permissions.includes("tabs"));
  ok("no broad required host access", !(manifest.host_permissions || []).some((h) => /<all_urls>|^\*:\/\//.test(h)));
  for (const f of [...code, manifest.action.default_popup, ...Object.values(manifest.icons)])
    ok(`file exists: ${f}`, fs.existsSync(path.join(root, f)));
  for (const f of code) {
    const src = read(f);
    ok(`${f}: no eval/new Function`, !/\beval\s*\(|new\s+Function\s*\(/.test(src));
    ok(`${f}: no localStorage/sessionStorage`, !/\b(localStorage|sessionStorage)\b/.test(src));
  }
  ok("popup.html: no inline scripts", !/<script(?![^>]*\bsrc=)[^>]*>/.test(html));
  ok("popup.html: no inline handlers", !/\son[a-z]+\s*=/.test(html));
  ok("popup.js loads last", scripts[scripts.length - 1] === "popup.js");
  ok("eseries.js before codes.js", scripts.indexOf("data/eseries.js") < scripts.indexOf("data/codes.js"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
