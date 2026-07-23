"use strict";
/* ============================================================
   Shapes: to-scale shape geometry + display calibration.
   Pure, DOM-free, dependency-free (loads in popup or Node test).

   Model space convention: millimetres, +x right, +y UP (CAD style).
   The renderer flips Y for the screen. Every builder returns:

     {
       type,                       // 'rect' | 'circle' | 'ellipse' | 'polygon'
                                   // | 'triangle' | 'profile'
       kind,                       // 'poly' | 'round'  (how to stroke it)
       outline: [{x,y}, ...],      // closed polygon vertices, mm (round
                                   //   shapes are polygonised for 3D/PNG/bbox)
       round: {rx, ry} | null,     // set for circle/ellipse (crisp 2D draw)
       bbox: {minX,minY,maxX,maxY,w,h},
       angles: [{x,y,deg}, ...],   // interior angles (triangle/polygon), or []
       closed: true,
       note: ""                    // optional human note (e.g. "not a valid triangle")
     }
   ============================================================ */
(function (root) {
  const BC = (root.BC = root.BC || {});

  // ---- units ----------------------------------------------------------
  // Length units accepted by the shape tool, expressed in millimetres.
  const MM_PER = { mm: 1, cm: 10, in: 25.4, mil: 0.0254, m: 1000 };
  function toMm(value, unit) {
    const f = MM_PER[unit];
    return f == null ? NaN : value * f;
  }

  // ISO/IEC 7810 ID-1 card (bank/credit card) — the calibration reference.
  const CARD_MM = { w: 85.6, h: 53.98 };

  // ---- geometry helpers ----------------------------------------------
  function bboxOf(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  // Unsigned angle (deg, 0..180) between edges (prev->cur) and (next->cur).
  // For convex polygons this is the interior angle at `cur`.
  function angleAtVertex(prev, cur, next) {
    const ax = prev.x - cur.x, ay = prev.y - cur.y;
    const bx = next.x - cur.x, by = next.y - cur.y;
    const dot = ax * bx + ay * by;
    const cross = ax * by - ay * bx;
    let deg = Math.atan2(Math.abs(cross), dot) * 180 / Math.PI;
    return deg;
  }

  // Interior angles at every vertex of a closed polygon (order preserved).
  function polygonAngles(pts) {
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const cur = pts[i];
      const next = pts[(i + 1) % n];
      out.push({ x: cur.x, y: cur.y, deg: angleAtVertex(prev, cur, next) });
    }
    return out;
  }

  // Polygonise an ellipse/circle for bbox, 3D extrusion and PNG rasterising.
  function ellipsePoints(rx, ry, segs) {
    segs = segs || 72;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * 2 * Math.PI;
      pts.push({ x: rx * Math.cos(t), y: ry * Math.sin(t) });
    }
    return pts;
  }

  function finish(obj) {
    obj.bbox = bboxOf(obj.outline);
    obj.closed = true;
    if (!obj.angles) obj.angles = [];
    if (!obj.round) obj.round = null;
    if (!obj.note) obj.note = "";
    return obj;
  }

  // ---- builders (all inputs already in mm) ----------------------------

  // Rectangle / square, optional corner radius (radius kept as metadata; the
  // outline stays a true rectangle so dimensions read cleanly).
  function rect(w, h, r) {
    const outline = [
      { x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h },
    ];
    return finish({ type: "rect", kind: "poly", outline, radius: r > 0 ? Math.min(r, w / 2, h / 2) : 0 });
  }

  function circle(d) {
    const r = d / 2;
    return finish({
      type: "circle", kind: "round", round: { rx: r, ry: r },
      outline: ellipsePoints(r, r),
    });
  }

  function ellipse(major, minor) {
    const rx = major / 2, ry = minor / 2;
    return finish({
      type: "ellipse", kind: "round", round: { rx, ry },
      outline: ellipsePoints(rx, ry),
    });
  }

  // Regular n-gon. `mode` selects what `size` means:
  //   'side'    — edge length
  //   'flats'   — distance across flats (spanner size)
  //   'corners' — distance across corners (circumdiameter)
  // Oriented with a flat edge at the bottom.
  function regularPolygon(n, size, mode) {
    n = Math.round(n);
    if (!(n >= 3) || !(size > 0)) return finish({ type: "polygon", kind: "poly", outline: [], note: "need n ≥ 3 and a positive size" });
    let R; // circumradius
    if (mode === "flats") R = (size / 2) / Math.cos(Math.PI / n);
    else if (mode === "corners") R = size / 2;
    else R = size / (2 * Math.sin(Math.PI / n)); // 'side'
    const outline = [];
    const base = -Math.PI / 2 - Math.PI / n; // flat edge centred at the bottom
    for (let i = 0; i < n; i++) {
      const t = base + i * (2 * Math.PI / n);
      outline.push({ x: R * Math.cos(t), y: R * Math.sin(t) });
    }
    const o = finish({ type: "polygon", kind: "poly", outline, sides: n });
    o.angles = polygonAngles(outline);
    o.sideLen = 2 * R * Math.sin(Math.PI / n);
    return o;
  }

  // Triangle from three side lengths (SSS). Sides: a=BC, b=AC, c=AB.
  // A=(0,0), B=(c,0), C solved above the base. Returns angles at A,B,C.
  function triangleSSS(a, b, c) {
    if (!(a > 0 && b > 0 && c > 0) || a + b <= c || b + c <= a || a + c <= b) {
      return finish({ type: "triangle", kind: "poly", outline: [], note: "not a valid triangle (check the side lengths)" });
    }
    const x = (b * b - a * a + c * c) / (2 * c);
    const y = Math.sqrt(Math.max(0, b * b - x * x));
    const outline = [{ x: 0, y: 0 }, { x: c, y: 0 }, { x, y }];
    const o = finish({ type: "triangle", kind: "poly", outline });
    o.angles = polygonAngles(outline);
    o.sides = { a, b, c };
    return o;
  }

  // Custom profile via a tiny turtle language. Whitespace/comma separated moves:
  //   r10  l10  u10  d10           relative right/left/up/down by <len>
  //   a30:20                       move 20 at absolute angle 30° (CCW from +x)
  // Starts at the origin; the outline is auto-closed back to the start.
  // `lengths` are in the caller's unit and converted with `conv(len)`.
  function parseProfile(spec, conv) {
    conv = conv || ((n) => n);
    const tokens = String(spec || "").trim().split(/[\s,]+/).filter(Boolean);
    const pts = [{ x: 0, y: 0 }];
    let cx = 0, cy = 0;
    let bad = "";
    for (const tok of tokens) {
      let dx = 0, dy = 0;
      let m;
      if ((m = tok.match(/^a(-?\d*\.?\d+):(-?\d*\.?\d+)$/i))) {
        const deg = parseFloat(m[1]), len = conv(parseFloat(m[2]));
        dx = len * Math.cos(deg * Math.PI / 180);
        dy = len * Math.sin(deg * Math.PI / 180);
      } else if ((m = tok.match(/^([rludRLUD])(-?\d*\.?\d+)$/))) {
        const len = conv(parseFloat(m[2]));
        const dir = m[1].toLowerCase();
        if (dir === "r") dx = len;
        else if (dir === "l") dx = -len;
        else if (dir === "u") dy = len;
        else dy = -len;
      } else { bad = tok; break; }
      cx += dx; cy += dy;
      pts.push({ x: cx, y: cy });
    }
    if (bad) return finish({ type: "profile", kind: "poly", outline: [], note: `couldn't read "${bad}" — use e.g. r45 u7 l45` });
    // drop a trailing point that already coincides with the start (explicit close)
    if (pts.length > 1) {
      const last = pts[pts.length - 1];
      if (Math.abs(last.x) < 1e-9 && Math.abs(last.y) < 1e-9) pts.pop();
    }
    if (pts.length < 3) return finish({ type: "profile", kind: "poly", outline: [], note: "need at least 3 segments" });
    return finish({ type: "profile", kind: "poly", outline: pts });
  }

  // ---- display calibration -------------------------------------------
  // Both methods return CSS pixels-per-millimetre (what the renderer scales
  // by). Nominal fallback assumes the CSS reference 96px = 1in.
  const NOMINAL_PPMM = 96 / 25.4;

  // Card method: a bar dragged to `widthPx` matched to a real card's 85.6 mm.
  // Measured in CSS px, so it is correct regardless of devicePixelRatio.
  function ppmmFromCard(widthPx) {
    return widthPx > 0 ? widthPx / CARD_MM.w : null;
  }

  // Resolution method: physical DPI from pixel count + diagonal, divided by
  // devicePixelRatio to land back in CSS px. dpr defaults to 1.
  function ppmmFromResolution(wPx, hPx, diagIn, dpr) {
    if (!(wPx > 0 && hPx > 0 && diagIn > 0)) return null;
    const devicePpi = Math.hypot(wPx, hPx) / diagIn;
    const cssPpi = devicePpi / (dpr > 0 ? dpr : 1);
    return cssPpi / 25.4;
  }

  Object.assign(BC, {
    MM_PER, CARD_MM, NOMINAL_PPMM,
    toMm, bboxOf, polygonAngles, angleAtVertex, ellipsePoints,
    shapeRect: rect, shapeCircle: circle, shapeEllipse: ellipse,
    shapeRegularPolygon: regularPolygon, shapeTriangleSSS: triangleSSS,
    shapeProfile: parseProfile,
    ppmmFromCard, ppmmFromResolution,
  });
})(typeof self !== "undefined" ? self : globalThis);
