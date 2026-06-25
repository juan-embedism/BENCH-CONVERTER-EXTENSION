"use strict";
/* ============================================================
   E-series tables + snap()  (§4.12)
   Pure, DOM-free. E96 is reused by the EIA-96 SMD codec.
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  // E24 / E96 defined explicitly (spec §4.12). Others derived/standard.
  const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43,
    47, 51, 56, 62, 68, 75, 82, 91];

  const E96 = [100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130, 133,
    137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174, 178, 182, 187, 191,
    196, 200, 205, 210, 215, 221, 226, 232, 237, 243, 249, 255, 261, 267, 274,
    280, 287, 294, 301, 309, 316, 324, 332, 340, 348, 357, 365, 374, 383, 392,
    402, 412, 422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549, 562,
    576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732, 750, 768, 787, 806,
    825, 845, 866, 887, 909, 931, 953, 976]; // 96 entries

  // E6 / E12 are subsets of E24.
  const E6 = [10, 15, 22, 33, 47, 68];
  const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

  // E48 = every other E96 value (the 48-value precision series).
  const E48 = E96.filter((_, i) => i % 2 === 0);

  // E192 — standard IEC 60063 precision series (192 base values, 100..988).
  const E192 = [
    100, 101, 102, 104, 105, 106, 107, 109, 110, 111, 113, 114, 115, 117, 118, 120,
    121, 123, 124, 126, 127, 129, 130, 132, 133, 135, 137, 138, 140, 142, 143, 145,
    147, 149, 150, 152, 154, 156, 158, 160, 162, 164, 165, 167, 169, 172, 174, 176,
    178, 180, 182, 184, 187, 189, 191, 193, 196, 198, 200, 203, 205, 208, 210, 213,
    215, 218, 221, 223, 226, 229, 232, 234, 237, 240, 243, 246, 249, 252, 255, 258,
    261, 264, 267, 271, 274, 277, 280, 284, 287, 291, 294, 298, 301, 305, 309, 312,
    316, 320, 324, 328, 332, 336, 340, 344, 348, 352, 357, 361, 365, 370, 374, 379,
    383, 388, 392, 397, 402, 407, 412, 417, 422, 427, 432, 437, 442, 448, 453, 459,
    464, 470, 475, 481, 487, 493, 499, 505, 511, 517, 523, 530, 536, 542, 549, 556,
    562, 569, 576, 583, 590, 597, 604, 612, 619, 626, 634, 642, 649, 657, 665, 673,
    681, 690, 698, 706, 715, 723, 732, 741, 750, 759, 768, 777, 787, 796, 806, 816,
    825, 835, 845, 856, 866, 876, 887, 898, 909, 920, 931, 942, 953, 965, 976, 988]; // 192

  const SERIES = { E6, E12, E24, E48, E96, E192 };

  // Nearest standard value by ratio (log distance), across adjacent decades.
  function snap(val, series) {
    if (typeof series === "string") series = SERIES[series];
    if (!series || !(val > 0)) return null;
    const dec = Math.floor(Math.log10(val));
    let best = null, bestErr = Infinity;
    for (const s of series) {
      const sn = s / Math.pow(10, Math.floor(Math.log10(s))); // -> [1,10)
      for (const k of [dec - 1, dec, dec + 1]) {
        const cand = sn * Math.pow(10, k);
        const err = Math.abs(cand - val) / val;
        if (err < bestErr) { bestErr = err; best = cand; }
      }
    }
    return { value: best, errPct: ((best - val) / val) * 100 };
  }

  // Nearest standard value that is >= val (used for LED resistor "snap up").
  function snapUp(val, series) {
    if (typeof series === "string") series = SERIES[series];
    if (!series || !(val > 0)) return null;
    const dec = Math.floor(Math.log10(val));
    let best = Infinity;
    for (const s of series) {
      const sn = s / Math.pow(10, Math.floor(Math.log10(s)));
      for (const k of [dec - 1, dec, dec + 1, dec + 2]) {
        const cand = sn * Math.pow(10, k);
        if (cand >= val - 1e-12 && cand < best) best = cand;
      }
    }
    if (best === Infinity) return null;
    return { value: best, errPct: ((best - val) / val) * 100 };
  }

  Object.assign(BC, { SERIES, E6, E12, E24, E48, E96, E192, snap, snapUp });
})(typeof self !== "undefined" ? self : globalThis);
