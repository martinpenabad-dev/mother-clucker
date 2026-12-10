(function (global) {
  'use strict';

  // ===========================================================================
  // METAL-SLUG-STYLE SCENERY
  // Everything here is pre-rendered once into offscreen canvases so the per-frame
  // renderer only blits images. Backgrounds are horizontally tileable strips.
  // ===========================================================================

  const TS = 16;

  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return [c, ctx];
  }

  function px(ctx, color, x, y, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  // Hard-edged pixel disc (no anti-aliasing).
  function disc(ctx, color, cx, cy, r) {
    if (r < 0.5) return;
    ctx.fillStyle = color;
    const rr = r * r;
    const ir = Math.ceil(r);
    for (let dy = -ir; dy <= ir; dy++) {
      const span = rr - dy * dy;
      if (span < 0) continue;
      const half = Math.floor(Math.sqrt(span));
      ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
    }
  }

  // Checkerboard dither, the classic arcade gradient trick.
  function dither(ctx, color, x, y, w, h, phase = 0) {
    ctx.fillStyle = color;
    for (let j = 0; j < h; j++) {
      for (let i = (j + phase) & 1; i < w; i += 2) {
        ctx.fillRect(x + i, y + j, 1, 1);
      }
    }
  }

  // Sparse dither (1 in 4) for softer transitions.
  function dither4(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    for (let j = 0; j < h; j++) {
      for (let i = (j & 1) * 2; i < w; i += 4) {
        ctx.fillRect(x + i, y + j, 1, 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // SKY (static, screen-sized)
  // ---------------------------------------------------------------------------
  function buildSky(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    const bands = [
      ['#2b4f80', 34],
      ['#38639a', 28],
      ['#4a79b0', 26],
      ['#6191c2', 24],
      ['#7eaad0', 22],
      ['#a0c0d8', 20],
      ['#c2d2d6', 20],
      ['#dcd8c0', 18],
      ['#eed9a6', 18],
      ['#f3cf8e', 60],
    ];
    let y = 0;
    for (let i = 0; i < bands.length; i++) {
      const [col, bh] = bands[i];
      px(ctx, col, 0, y, w, bh);
      if (i > 0) {
        // Dither the seam with the previous band
        dither(ctx, bands[i - 1][0], 0, y, w, 2, 0);
        dither4(ctx, bands[i - 1][0], 0, y + 2, w, 3);
      }
      y += bh;
    }

    // Hazy desert sun
    const sx = Math.floor(w * 0.78);
    const sy = 150;
    // Dithered circular halo
    for (let dy = -34; dy <= 34; dy++) {
      for (let dx = -34; dx <= 34; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 20 && d < 34 && ((dx + dy) & 1) === 0 && (d < 27 || ((dx & 1) === 0 && (dy & 1) === 0))) {
          px(ctx, '#fbe7b5', sx + dx, sy + dy, 1, 1);
        }
      }
    }
    disc(ctx, '#fbeac0', sx, sy, 19);
    disc(ctx, '#fff6dc', sx, sy, 14);
    disc(ctx, '#ffffff', sx - 3, sy - 3, 7);
    return c;
  }

  function paintBands(ctx, w, bands) {
    let y = 0;
    for (let i = 0; i < bands.length; i++) {
      const [col, bh] = bands[i];
      px(ctx, col, 0, y, w, bh);
      if (i > 0) {
        dither(ctx, bands[i - 1][0], 0, y, w, 2, 0);
        dither4(ctx, bands[i - 1][0], 0, y + 2, w, 3);
      }
      y += bh;
    }
  }

  function buildDuskSky(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    paintBands(ctx, w, [
      ['#2b1d4f', 30],
      ['#3b2360', 26],
      ['#522a6c', 24],
      ['#6d3374', 22],
      ['#8b3d74', 22],
      ['#ab4c6e', 20],
      ['#c95f63', 20],
      ['#df7a58', 18],
      ['#ee9a56', 18],
      ['#f6bb66', 70],
    ]);
    // Big low sun sinking into the haze
    const sx = Math.floor(w * 0.7);
    const sy = 138;
    for (let dy = -40; dy <= 40; dy++) {
      for (let dx = -40; dx <= 40; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 24 && d < 40 && ((dx + dy) & 1) === 0 && (d < 31 || ((dx & 1) === 0 && (dy & 1) === 0))) {
          px(ctx, '#f7b46a', sx + dx, sy + dy, 1, 1);
        }
      }
    }
    disc(ctx, '#f48a4a', sx, sy, 23);
    disc(ctx, '#fca95c', sx, sy, 19);
    disc(ctx, '#ffd38a', sx - 2, sy - 3, 12);
    // Thin cloud streaks across the sun
    for (const [yy, ww] of [[166, 70], [178, 90], [188, 60]]) {
      px(ctx, '#c45a68', sx - ww / 2, yy, ww, 2);
      px(ctx, '#e47d6a', sx - ww / 2 + 4, yy, ww - 8, 1);
    }
    return c;
  }

  function buildNightSky(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    paintBands(ctx, w, [
      ['#0a0f24', 34],
      ['#0e1530', 28],
      ['#131c3c', 26],
      ['#182448', 24],
      ['#1e2c54', 22],
      ['#25355e', 20],
      ['#2d3e68', 20],
      ['#36486f', 18],
      ['#405274', 18],
      ['#4a5a78', 60],
    ]);
    // Stars
    const r = rng(555);
    for (let i = 0; i < 150; i++) {
      const x = Math.floor(r() * w);
      const y = Math.floor(r() * 170 * r());
      const b = r();
      px(ctx, b > 0.8 ? '#ffffff' : b > 0.45 ? '#c9d4f0' : '#7e8cb4', x, y, 1, 1);
      if (b > 0.93) {
        px(ctx, '#8d9cc8', x - 1, y, 1, 1);
        px(ctx, '#8d9cc8', x + 1, y, 1, 1);
        px(ctx, '#8d9cc8', x, y - 1, 1, 1);
        px(ctx, '#8d9cc8', x, y + 1, 1, 1);
      }
    }
    // Moon with dithered halo and craters
    const mx = Math.floor(w * 0.22);
    const my = 50;
    for (let dy = -34; dy <= 34; dy++) {
      for (let dx = -34; dx <= 34; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 17 && d < 34 && ((dx + dy) & 1) === 0 && (d < 24 || ((dx & 1) === 0 && (dy & 1) === 0))) {
          px(ctx, '#2f4270', mx + dx, my + dy, 1, 1);
        }
      }
    }
    disc(ctx, '#9fb0cf', mx, my, 15);
    disc(ctx, '#dfe7f4', mx - 1, my - 1, 14);
    disc(ctx, '#fbfdff', mx - 4, my - 4, 7);
    disc(ctx, '#b9c6dc', mx + 5, my + 3, 3);
    disc(ctx, '#c5d0e2', mx - 6, my + 6, 2);
    disc(ctx, '#b9c6dc', mx + 2, my - 7, 2);
    px(ctx, '#a8b6cf', mx + 7, my - 3, 2, 2);
    return { canvas: c, moon: { x: mx, y: my, r: 15 } };
  }

  // Recolor a pre-rendered layer: multiply by `mul`, then wash with `haze` (atmospheric depth).
  function tintLayer(src, mul, haze, hazeA) {
    const [c, ctx] = makeCanvas(src.width, src.height);
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = mul;
    ctx.fillRect(0, 0, c.width, c.height);
    if (haze) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = hazeA;
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return c;
  }

  // Sprinkle lit windows on the (already tinted) night ruins.
  function addLitWindows(canvas, seed) {
    const ctx = canvas.getContext('2d');
    const r = rng(seed);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let placed = 0;
    for (let tries = 0; tries < 900 && placed < 26; tries++) {
      const x = Math.floor(r() * (canvas.width - 4));
      const y = 30 + Math.floor(r() * (canvas.height - 60));
      const i = (y * canvas.width + x) * 4;
      const i2 = ((y + 4) * canvas.width + x + 3) * 4;
      if (data[i + 3] < 255 || data[i2 + 3] < 255) continue;
      // only on fairly dark wall pixels (window holes)
      const lum = data[i] + data[i + 1] + data[i + 2];
      if (lum > 160) continue;
      px(ctx, '#ffcf5a', x, y, 3, 4);
      px(ctx, '#fff0b0', x, y, 1, 1);
      px(ctx, '#c58a2a', x, y + 3, 3, 1);
      placed++;
    }
  }

  // ---------------------------------------------------------------------------
  // CLOUDS (tileable strip)
  // ---------------------------------------------------------------------------
  function buildClouds(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    const r = rng(77);
    const clouds = [];
    for (let i = 0; i < 6; i++) {
      clouds.push({ x: Math.floor(i * (w / 6) + r() * 40), y: 22 + Math.floor(r() * 60), s: 0.7 + r() * 0.7 });
    }
    for (const cl of clouds) {
      const puffs = [];
      const n = 5 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        puffs.push({
          dx: (i - n / 2) * 9 * cl.s + r() * 6,
          dy: -Math.abs(Math.sin((i / (n - 1)) * Math.PI)) * 9 * cl.s - r() * 3,
          r: (6 + r() * 7) * cl.s,
        });
      }
      // Draw in wrapped positions so the strip tiles seamlessly
      for (const off of [-w, 0, w]) {
        const bx = cl.x + off;
        const by = cl.y;
        for (const p of puffs) disc(ctx, '#8fa6bf', bx + p.dx, by + p.dy + 3, p.r);
        for (const p of puffs) disc(ctx, '#c7d5e2', bx + p.dx, by + p.dy + 1, p.r);
        for (const p of puffs) disc(ctx, '#f2f5f8', bx + p.dx - 1, by + p.dy - 1, p.r - 2);
        for (const p of puffs) disc(ctx, '#ffffff', bx + p.dx - 3, by + p.dy - 3, p.r * 0.45);
        // Flat, shaded underside
        const left = Math.min(...puffs.map((p) => p.dx - p.r));
        const right = Math.max(...puffs.map((p) => p.dx + p.r));
        ctx.clearRect(bx + left - 2, by + 4, right - left + 4, 30);
        px(ctx, '#8fa6bf', bx + left + 3, by + 2, right - left - 6, 2);
        dither(ctx, '#8fa6bf', bx + left + 6, by + 4, right - left - 12, 1);
      }
    }
    return c;
  }

  // ---------------------------------------------------------------------------
  // FAR MESAS / MOUNTAINS (tileable strip)
  // ---------------------------------------------------------------------------
  function buildMountains(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    const r = rng(1234);
    const heights = new Array(w);
    // Sum of sines with integer periods per strip -> seamless wrap
    const waves = [
      [1, 22, r() * 6],
      [3, 10, r() * 6],
      [7, 4, r() * 6],
      [13, 2, r() * 6],
    ];
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (const [f, a, ph] of waves) v += Math.sin((x / w) * Math.PI * 2 * f + ph) * a;
      heights[x] = Math.floor(h * 0.42 + v);
    }
    // Flatten into mesa plateaus
    for (let x = 0; x < w; x++) heights[x] = Math.round(heights[x] / 5) * 5;

    for (let x = 0; x < w; x++) {
      const top = heights[x];
      px(ctx, '#8c97a8', x, top, 1, h - top);
      // Lit slopes (light comes from the right / the sun)
      const next = heights[(x + 1) % w];
      if (next > top || heights[(x - 1 + w) % w] > top) {
        px(ctx, '#b3bccb', x, top, 1, 2);
      } else {
        px(ctx, '#a4aebe', x, top, 1, 1);
      }
      // Vertical strata
      if (x % 11 === 0) px(ctx, '#7c8798', x, top + 6, 1, h - top - 6);
    }
    // Strata bands
    for (let x = 0; x < w; x++) {
      const top = heights[x];
      for (let y = top + 10; y < h; y += 9) px(ctx, '#7f8a9b', x, y, 1, 1);
    }
    // Atmospheric haze at the base
    dither(ctx, '#b8bfc2', 0, h - 26, w, 10, 0);
    dither(ctx, '#c9c8bb', 0, h - 16, w, 16, 0);
    px(ctx, '#c9c8bb', 0, h - 8, w, 8);
    return c;
  }

  // ---------------------------------------------------------------------------
  // MID LAYER: RUINED TOWN, WRECKED TANK, DUNES (tileable strip)
  // ---------------------------------------------------------------------------
  function drawRuin(ctx, r, x, baseY, bw, bh) {
    const wall = '#8d7b67';
    const lit = '#a89580';
    const dark = '#66574a';
    const ink = '#3a2f28';
    // Jagged broken roofline
    const tops = [];
    let cur = baseY - bh;
    for (let i = 0; i < bw; i++) {
      if (r() < 0.18) cur = baseY - bh + Math.floor(r() * bh * 0.45);
      tops.push(cur);
    }
    for (let i = 0; i < bw; i++) {
      px(ctx, wall, x + i, tops[i], 1, baseY - tops[i]);
      px(ctx, ink, x + i, tops[i], 1, 1);
    }
    const litTop = Math.max(...tops.slice(-3));
    px(ctx, lit, x + bw - 3, litTop + 1, 3, baseY - litTop - 1);
    px(ctx, dark, x, tops[0] + 1, 2, baseY - tops[0] - 1);
    // Floors
    for (let fy = baseY - 14; fy > baseY - bh + 4; fy -= 14) {
      for (let i = 0; i < bw; i++) if (tops[i] < fy) px(ctx, dark, x + i, fy, 1, 1);
    }
    // Windows (some blown out)
    for (let wy = baseY - bh + 8; wy < baseY - 10; wy += 14) {
      for (let wx = 4; wx < bw - 6; wx += 9) {
        if (tops[wx] >= wy - 2 || tops[wx + 4] >= wy - 2) continue;
        if (r() < 0.25) {
          // blasted hole
          disc(ctx, ink, x + wx + 2, wy + 3, 3 + Math.floor(r() * 2));
          continue;
        }
        px(ctx, ink, x + wx, wy, 5, 7);
        px(ctx, '#55473c', x + wx + 1, wy + 1, 3, 1);
        px(ctx, lit, x + wx, wy + 7, 5, 1);
      }
    }
    // Bullet pocks
    for (let i = 0; i < bw / 3; i++) {
      const bx = x + Math.floor(r() * bw);
      const by = baseY - Math.floor(r() * bh * 0.8);
      if (by > tops[bx - x] + 2) px(ctx, dark, bx, by, 1, 1);
    }
  }

  function drawWreckTank(ctx, x, baseY) {
    const ink = '#2f2a22';
    const hull = '#6d6a4c';
    const hullLit = '#8a8662';
    const hullDark = '#4b4934';
    // Tracks
    px(ctx, ink, x + 2, baseY - 9, 52, 9);
    for (let i = 0; i < 6; i++) disc(ctx, '#5a5546', x + 8 + i * 8, baseY - 5, 3);
    for (let i = 0; i < 6; i++) px(ctx, ink, x + 8 + i * 8, baseY - 5, 1, 1);
    // Hull
    px(ctx, ink, x, baseY - 17, 56, 9);
    px(ctx, hull, x + 1, baseY - 16, 54, 7);
    px(ctx, hullLit, x + 1, baseY - 16, 54, 2);
    px(ctx, hullDark, x + 1, baseY - 11, 54, 2);
    // Turret (tilted, knocked off its ring)
    px(ctx, ink, x + 14, baseY - 26, 24, 10);
    px(ctx, hull, x + 15, baseY - 25, 22, 8);
    px(ctx, hullLit, x + 15, baseY - 25, 22, 2);
    // Drooping cannon
    for (let i = 0; i < 26; i++) {
      const yy = baseY - 22 + Math.floor(i / 5);
      px(ctx, ink, x + 37 + i, yy - 1, 1, 4);
      px(ctx, hullLit, x + 37 + i, yy, 1, 1);
      px(ctx, hull, x + 37 + i, yy + 1, 1, 1);
    }
    // Scorch & star decal
    dither(ctx, ink, x + 20, baseY - 16, 10, 6, 0);
    px(ctx, '#d8c79a', x + 42, baseY - 14, 3, 1);
    px(ctx, '#d8c79a', x + 43, baseY - 15, 1, 3);
  }

  function buildRuins(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    const r = rng(4242);
    const baseY = h - 18;
    const smokeSources = [];

    // Buildings
    let x = 6;
    while (x < w - 60) {
      const bw = 28 + Math.floor(r() * 34);
      const bh = 40 + Math.floor(r() * 60);
      drawRuin(ctx, r, x, baseY, bw, bh);
      if (r() < 0.55) smokeSources.push({ x: x + Math.floor(bw / 2), y: baseY - bh + 10 });
      x += bw + 14 + Math.floor(r() * 50);
    }

    // Wrecked tank
    drawWreckTank(ctx, Math.floor(w * 0.42), baseY + 4);
    smokeSources.push({ x: Math.floor(w * 0.42) + 26, y: baseY - 20 });

    // Telephone poles with sagging wire
    const poles = [Math.floor(w * 0.12), Math.floor(w * 0.37), Math.floor(w * 0.66), Math.floor(w * 0.91)];
    for (const pxl of poles) {
      px(ctx, '#4a3b2c', pxl, baseY - 64, 2, 64);
      px(ctx, '#4a3b2c', pxl - 6, baseY - 60, 14, 2);
    }
    ctx.fillStyle = '#3a3029';
    for (let i = 0; i < poles.length; i++) {
      const a = poles[i];
      const b = i + 1 < poles.length ? poles[i + 1] : poles[0] + w;
      for (let t = 0; t <= b - a; t++) {
        const sag = Math.sin((t / (b - a)) * Math.PI) * 10;
        ctx.fillRect((a + t) % w, Math.floor(baseY - 59 + sag), 1, 1);
      }
    }

    // Dunes in front of the town
    for (let xx = 0; xx < w; xx++) {
      const d = Math.floor(
        Math.sin((xx / w) * Math.PI * 2 * 3) * 5 + Math.sin((xx / w) * Math.PI * 2 * 7 + 1) * 3
      );
      const top = baseY - 4 + d;
      px(ctx, '#b99a6c', xx, top, 1, h - top);
      px(ctx, '#d6bb88', xx, top, 1, 1);
      if ((xx + top) % 3 === 0) px(ctx, '#a3865c', xx, top + 4, 1, 1);
    }
    dither(ctx, '#a3865c', 0, h - 8, w, 8, 0);

    return { canvas: c, smokeSources };
  }

  // ---------------------------------------------------------------------------
  // NEAR LAYER: PALMS, JUNGLE BRUSH, SANDBAGS, BARBED FENCE (tileable strip)
  // ---------------------------------------------------------------------------
  function drawPalm(ctx, r, x, baseY, height) {
    const trunk = '#8b6239';
    const trunkDark = '#5e3f22';
    const trunkLit = '#b0844f';
    const lean = (r() - 0.5) * 0.5;
    let tx = x;
    let ty = baseY;
    for (let i = 0; i < height; i++) {
      tx = x + Math.round(Math.sin((i / height) * 1.4) * height * lean);
      ty = baseY - i;
      px(ctx, trunk, tx - 2, ty, 5, 1);
      px(ctx, trunkLit, tx + 1, ty, 2, 1);
      px(ctx, trunkDark, tx - 2, ty, 1, 1);
      if (i % 4 === 0) px(ctx, trunkDark, tx - 2, ty, 5, 1);
    }
    // Fronds: drooping arcs
    const fronds = 7;
    for (let f = 0; f < fronds; f++) {
      const ang = (f / (fronds - 1)) * Math.PI - Math.PI + (r() - 0.5) * 0.3;
      const len = 18 + r() * 10;
      for (let s = 0; s < len; s++) {
        const k = s / len;
        const fx = tx + Math.cos(ang) * s;
        const fy = ty + Math.sin(ang) * s * 0.55 + k * k * 14;
        const thick = Math.max(1, Math.round(3 * (1 - k)));
        px(ctx, '#244d18', Math.round(fx), Math.round(fy), 1, thick + 2);
        px(ctx, '#3f7a2a', Math.round(fx), Math.round(fy), 1, thick + 1);
        if (s % 2 === 0) px(ctx, '#6aa83a', Math.round(fx), Math.round(fy), 1, 1);
        // Leaflets
        if (s % 3 === 1 && k > 0.2) px(ctx, '#2f6220', Math.round(fx), Math.round(fy) + thick + 2, 1, 3);
      }
    }
    // Coconuts
    disc(ctx, '#3b2a17', tx - 2, ty + 3, 2);
    disc(ctx, '#3b2a17', tx + 2, ty + 4, 2);
    px(ctx, '#7a5a35', tx - 3, ty + 2, 1, 1);
  }

  function drawBush(ctx, r, x, baseY, size) {
    const blobs = 4 + Math.floor(r() * 3);
    const list = [];
    for (let i = 0; i < blobs; i++) {
      list.push({ dx: (i - blobs / 2) * size * 0.8, dy: -r() * size * 0.6, r: size * (0.7 + r() * 0.4) });
    }
    for (const b of list) disc(ctx, '#1d3a14', x + b.dx, baseY + b.dy - b.r * 0.5 + 1, b.r);
    for (const b of list) disc(ctx, '#2f5e1f', x + b.dx, baseY + b.dy - b.r * 0.5, b.r - 1);
    for (const b of list) disc(ctx, '#4b8a2c', x + b.dx - 1, baseY + b.dy - b.r * 0.6 - 1, b.r * 0.55);
    for (const b of list) px(ctx, '#7cbd44', Math.round(x + b.dx - 2), Math.round(baseY + b.dy - b.r * 0.9), 2, 1);
  }

  function drawSandbags(ctx, x, baseY, cols, rows) {
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? 5 : 0;
      for (let i = 0; i < cols - (row % 2); i++) {
        const bx = x + off + i * 10;
        const by = baseY - (row + 1) * 6;
        px(ctx, '#4a3d22', bx, by, 11, 7);
        px(ctx, '#b49c66', bx + 1, by + 1, 9, 5);
        px(ctx, '#d3bc85', bx + 2, by + 1, 6, 1);
        px(ctx, '#8a7648', bx + 1, by + 5, 9, 1);
        px(ctx, '#8a7648', bx + 5, by + 2, 1, 2);
      }
    }
  }

  function buildJungle(w, h) {
    const [c, ctx] = makeCanvas(w, h);
    const r = rng(9001);
    const baseY = h - 22;

    // Back row of dark brush
    for (let x = 0; x < w; x += 14) drawBush(ctx, r, x + r() * 6, baseY + 4, 7 + r() * 4);

    // Palms
    const palms = [0.08, 0.27, 0.36, 0.58, 0.8, 0.93];
    for (const f of palms) drawPalm(ctx, r, Math.floor(w * f), baseY + 2, 46 + Math.floor(r() * 30));

    // Sandbag emplacements
    drawSandbags(ctx, Math.floor(w * 0.15), baseY + 6, 4, 3);
    drawSandbags(ctx, Math.floor(w * 0.68), baseY + 6, 5, 2);

    // Barbed-wire fence posts
    const fenceStart = Math.floor(w * 0.42);
    for (let i = 0; i < 4; i++) {
      const fx = fenceStart + i * 18;
      px(ctx, '#3b2a17', fx, baseY - 14, 2, 18);
      px(ctx, '#5e4024', fx, baseY - 14, 1, 18);
    }
    ctx.fillStyle = '#3d3a36';
    for (let t = 0; t < 54; t++) {
      ctx.fillRect(fenceStart + t, baseY - 11 + Math.round(Math.sin(t * 0.35)), 1, 1);
      ctx.fillRect(fenceStart + t, baseY - 5 + Math.round(Math.sin(t * 0.35 + 2)), 1, 1);
      if (t % 5 === 0) {
        ctx.fillRect(fenceStart + t - 1, baseY - 12, 3, 1);
        ctx.fillRect(fenceStart + t - 1, baseY - 6, 3, 1);
      }
    }

    // Front brush & ground
    for (let x = 0; x < w; x += 10) drawBush(ctx, r, x + r() * 5, baseY + 14, 5 + r() * 3);
    px(ctx, '#2a3a1a', 0, baseY + 12, w, h - baseY - 12);
    dither(ctx, '#1f2b13', 0, baseY + 14, w, h - baseY - 14, 0);
    return c;
  }

  // ---------------------------------------------------------------------------
  // TILES
  // ---------------------------------------------------------------------------
  function drawRock(ctx, x, y, rad) {
    disc(ctx, '#3e2412', x, y + 1, rad);
    disc(ctx, '#7d6650', x, y, rad);
    disc(ctx, '#9c8468', x - 1, y - 1, Math.max(1, rad - 1.5));
    px(ctx, '#c9b391', Math.round(x - rad + 1), Math.round(y - rad + 1), 1, 1);
  }

  function buildDirtTile(seed, withGrass) {
    const [c, ctx] = makeCanvas(TS, TS + 4);
    const r = rng(seed);
    const o = 4; // grass overhang space at the top
    px(ctx, '#8a5a32', 0, o, TS, TS);
    // Soil texture
    for (let i = 0; i < 22; i++) {
      px(ctx, r() < 0.5 ? '#74482a' : '#9b6a3e', Math.floor(r() * TS), o + Math.floor(r() * TS), 1 + Math.floor(r() * 2), 1);
    }
    dither4(ctx, '#6b4325', 0, o + 10, TS, 6);
    // Embedded rocks
    const rocks = 1 + Math.floor(r() * 2);
    for (let i = 0; i < rocks; i++) {
      drawRock(ctx, 3 + Math.floor(r() * 10), o + (withGrass ? 9 : 4) + Math.floor(r() * 5), 1.5 + r() * 1.5);
    }
    // Roots / pebbles
    px(ctx, '#c49a62', Math.floor(r() * 14), o + 6 + Math.floor(r() * 8), 1, 1);

    if (withGrass) {
      // Dark soil lip under the turf
      px(ctx, '#4d2e18', 0, o + 5, TS, 2);
      // Turf
      px(ctx, '#3d7a1f', 0, o, TS, 5);
      px(ctx, '#5e9c2f', 0, o, TS, 3);
      px(ctx, '#8cc63f', 0, o, TS, 1);
      // Hanging grass drips
      for (let x = 0; x < TS; x++) {
        const d = Math.floor(r() * 3);
        if (d > 0) px(ctx, '#2f5e17', x, o + 5, 1, d);
        if (d === 2 && r() < 0.5) px(ctx, '#3d7a1f', x, o + 5, 1, 1);
      }
      // Blades poking up above the tile
      for (let i = 0; i < 4; i++) {
        const bx = Math.floor(r() * TS);
        const bh = 1 + Math.floor(r() * 4);
        px(ctx, '#5e9c2f', bx, o - bh, 1, bh);
        px(ctx, '#a8dc5a', bx, o - bh, 1, 1);
      }
    }
    return c;
  }

  function buildStoneTile(seed, topLit) {
    const [c, ctx] = makeCanvas(TS, TS);
    const r = rng(seed);
    const mortar = '#3a372e';
    px(ctx, mortar, 0, 0, TS, TS);
    const off = seed % 2 ? 8 : 0;
    const bricks = [
      [0, 0, 16, 8],
      [-8 + off, 8, 16, 8],
      [8 + off, 8, 16, 8],
    ];
    for (const [bx0, by, bw, bh] of bricks) {
      const bx = bx0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, TS, TS);
      ctx.clip();
      px(ctx, '#8f8a78', bx + 1, by + 1, bw - 2, bh - 2);
      px(ctx, '#b4ae98', bx + 1, by + 1, bw - 2, 1);
      px(ctx, '#b4ae98', bx + 1, by + 1, 1, bh - 2);
      px(ctx, '#5f5a4c', bx + 1, by + bh - 2, bw - 2, 1);
      px(ctx, '#5f5a4c', bx + bw - 2, by + 1, 1, bh - 2);
      // Chips & grime
      for (let i = 0; i < 3; i++) {
        px(ctx, r() < 0.5 ? '#76715f' : '#a39d87', bx + 2 + Math.floor(r() * (bw - 4)), by + 2 + Math.floor(r() * (bh - 4)), 1, 1);
      }
      ctx.restore();
    }
    if (topLit) {
      px(ctx, '#d2ccb4', 0, 0, TS, 1);
      dither(ctx, '#7c8b4a', 0, 1, TS, 1, seed & 1); // moss
    }
    return c;
  }

  function buildBridgeTile() {
    const [c, ctx] = makeCanvas(TS, 8);
    // Steel girder deck with truss underneath
    px(ctx, '#232a31', 0, 0, TS, 4);
    px(ctx, '#d6dde3', 0, 0, TS, 1);
    px(ctx, '#9aa5b1', 0, 1, TS, 2);
    px(ctx, '#56616d', 0, 3, TS, 1);
    // Rivets
    px(ctx, '#2a3038', 2, 2, 1, 1);
    px(ctx, '#2a3038', 13, 2, 1, 1);
    px(ctx, '#f1f5f8', 2, 1, 1, 1);
    px(ctx, '#f1f5f8', 13, 1, 1, 1);
    // Truss "V"
    for (let i = 0; i < 4; i++) {
      px(ctx, '#56616d', i * 2, 4 + i, 2, 1);
      px(ctx, '#56616d', 14 - i * 2, 4 + i, 2, 1);
    }
    px(ctx, '#3a424d', 0, 7, TS, 1);
    px(ctx, '#3a424d', 0, 4, 1, 4);
    return c;
  }

  function buildCrateTile() {
    const [c, ctx] = makeCanvas(TS, TS);
    px(ctx, '#2b1a0c', 0, 0, TS, TS);
    // Planks
    for (let i = 0; i < 3; i++) {
      const y = 1 + i * 5;
      px(ctx, '#a8692f', 1, y, 14, 4);
      px(ctx, '#d0914f', 1, y, 14, 1);
      px(ctx, '#7a4a1f', 1, y + 3, 14, 1);
      // Wood grain
      px(ctx, '#8f5726', 3 + i * 3, y + 1, 4, 1);
      px(ctx, '#8f5726', 9 - i, y + 2, 3, 1);
    }
    // Diagonal brace
    for (let i = 0; i < 12; i++) {
      px(ctx, '#5e3512', 2 + i, 13 - i, 2, 1);
      px(ctx, '#c4844a', 2 + i, 12 - i, 1, 1);
    }
    // Steel corner brackets
    const corners = [[1, 1], [12, 1], [1, 12], [12, 12]];
    for (const [x, y] of corners) {
      px(ctx, '#56616d', x, y, 3, 3);
      px(ctx, '#c4ced8', x, y, 2, 1);
      px(ctx, '#c4ced8', x, y, 1, 2);
      px(ctx, '#1e2329', x + 1, y + 1, 1, 1);
    }
    // Stencil star
    px(ctx, '#3d2510', 7, 6, 2, 1);
    px(ctx, '#3d2510', 6, 7, 4, 1);
    px(ctx, '#3d2510', 7, 8, 2, 1);
    return c;
  }

  function buildCrackedTile() {
    const [c, ctx] = makeCanvas(TS, TS);
    px(ctx, '#2a2722', 0, 0, TS, TS);
    px(ctx, '#a39f90', 1, 1, 14, 14);
    px(ctx, '#cfcab6', 1, 1, 14, 1);
    px(ctx, '#cfcab6', 1, 1, 1, 14);
    px(ctx, '#6c685b', 1, 14, 14, 1);
    px(ctx, '#6c685b', 14, 1, 1, 14);
    dither4(ctx, '#8c887a', 2, 2, 12, 12);
    // Hazard stripe band: "kick here"
    for (let x = 1; x < 15; x++) {
      px(ctx, ((x >> 1) & 1) ? '#1e1e1e' : '#e8b82a', x, 12, 1, 2);
    }
    // Cracks
    const crack = [[4, 1], [4, 2], [5, 3], [5, 4], [6, 5], [7, 5], [8, 6], [8, 7], [9, 8], [10, 9], [10, 10], [11, 11],
      [6, 6], [5, 7], [4, 8], [3, 9], [8, 2], [9, 3], [10, 3], [11, 4]];
    for (const [x, y] of crack) px(ctx, '#2a2722', x, y, 1, 1);
    for (const [x, y] of crack) if (y > 1) px(ctx, '#e4dfca', x + 1, y, 1, 1);
    // Exposed rebar
    px(ctx, '#8b3a1a', 12, 6, 3, 1);
    px(ctx, '#c0622d', 12, 5, 2, 1);
    return c;
  }

  function buildSpringTile(compressed) {
    const [c, ctx] = makeCanvas(TS, TS);
    const plateY = compressed ? 7 : 3;
    // Base
    px(ctx, '#1e2329', 0, 12, TS, 4);
    px(ctx, '#7d8a9c', 1, 12, 14, 1);
    px(ctx, '#4b5561', 1, 13, 14, 2);
    // Spring coil
    const coilTop = plateY + 4;
    for (let y = coilTop; y < 12; y++) {
      const phase = (y - coilTop) % 3;
      if (phase === 0) {
        px(ctx, '#1e2329', 3, y, 10, 1);
        px(ctx, '#e3e9ee', 4, y, 8, 1);
      } else {
        px(ctx, '#7d8a9c', 4 + (phase === 1 ? 0 : 6), y, 2, 1);
      }
    }
    // Hazard-striped plate
    px(ctx, '#1e1e1e', 0, plateY, TS, 4);
    for (let x = 1; x < 15; x++) {
      px(ctx, (((x + plateY) >> 1) & 1) ? '#1e1e1e' : '#ffcc33', x, plateY + 1, 1, 2);
    }
    px(ctx, '#fff099', 1, plateY, 14, 1);
    px(ctx, '#b38600', 1, plateY + 3, 14, 1);
    return c;
  }

  function buildSpikeTile() {
    const [c, ctx] = makeCanvas(TS, TS);
    // Three steel stakes
    for (let i = 0; i < 3; i++) {
      const cx = 2 + i * 5;
      for (let y = 4; y < 16; y++) {
        const half = Math.floor((y - 4) / 4);
        px(ctx, '#1e2329', cx - half - 1, y, half * 2 + 3, 1);
        px(ctx, '#c4ced8', cx - half, y, half + 1, 1);
        px(ctx, '#5f6b78', cx + 1, y, half, 1);
      }
      px(ctx, '#ffffff', cx, 4, 1, 1);
      px(ctx, '#a3161f', cx, 5, 1, 1);
    }
    // Barbed wire
    for (let x = 0; x < TS; x++) {
      const y = 9 + Math.round(Math.sin(x * 0.8) * 1);
      px(ctx, '#3d3a36', x, y, 1, 1);
      if (x % 4 === 1) {
        px(ctx, '#8d8a82', x - 1, y - 1, 1, 1);
        px(ctx, '#8d8a82', x + 1, y + 1, 1, 1);
      }
    }
    px(ctx, '#4b3a2a', 0, 14, TS, 2);
    return c;
  }

  // Tiny 3x5 bitmap font for in-world signage.
  const MINI_FONT = {
    S: ['111', '100', '111', '001', '111'],
    H: ['101', '101', '111', '101', '101'],
    O: ['111', '101', '101', '101', '111'],
    P: ['111', '101', '111', '100', '100'],
    '?': ['111', '001', '011', '000', '010'],
    '!': ['010', '010', '010', '000', '010'],
    '+': ['000', '010', '111', '010', '000'],
    A: ['010', '101', '111', '101', '101'],
    E: ['111', '100', '110', '100', '111'],
    M: ['101', '111', '111', '101', '101'],
    X: ['101', '101', '010', '101', '101'],
    G: ['111', '100', '101', '101', '111'],
  };

  // Chunky 5x7 font for crate / box markings.
  const BIG_FONT = {
    '?': ['.111.', '11.11', '...11', '..11.', '..11.', '.....', '..11.'],
    H: ['11.11', '11.11', '11.11', '11111', '11.11', '11.11', '11.11'],
    S: ['.1111', '11...', '11...', '.111.', '...11', '...11', '1111.'],
    '!': ['.11..', '.11..', '.11..', '.11..', '.11..', '.....', '.11..'],
  };

  function drawBigGlyph(ctx, ch, x, y, color, shadow) {
    const g = BIG_FONT[ch];
    if (!g) return;
    for (let pass = shadow ? 0 : 1; pass < 2; pass++) {
      const col = pass === 0 ? shadow : color;
      const o = pass === 0 ? 1 : 0;
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (g[gy][gx] === '1') px(ctx, col, x + gx + o, y + gy + o, 1, 1);
        }
      }
    }
  }

  // 'M' mystery box: riveted olive steel crate with a "?" plate. lit = blinking state.
  function buildMysteryTile(lit) {
    const [c, ctx] = makeCanvas(TS, TS);
    px(ctx, '#15140c', 0, 0, TS, TS);
    px(ctx, '#5f6e3a', 1, 1, 14, 14);
    px(ctx, '#8a9a56', 1, 1, 14, 1);
    px(ctx, '#8a9a56', 1, 1, 1, 14);
    px(ctx, '#3c4624', 1, 14, 14, 1);
    px(ctx, '#3c4624', 14, 1, 1, 14);
    // Recessed plate
    px(ctx, '#1d1c12', 3, 3, 10, 10);
    px(ctx, lit ? '#3a2c10' : '#2a2416', 4, 4, 8, 8);
    // Hazard corners
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
      px(ctx, '#c4ced8', x, y, 1, 1);
    }
    drawBigGlyph(ctx, '?', 5, 4, lit ? '#ffd166' : '#b0701c', lit ? '#7a3c00' : '#40280c');
    if (lit) px(ctx, '#fff3b0', 6, 4, 2, 1);
    return c;
  }

  // 'U' used box: dented, dark gunmetal plate.
  function buildUsedTile() {
    const [c, ctx] = makeCanvas(TS, TS);
    px(ctx, '#121318', 0, 0, TS, TS);
    px(ctx, '#4a4f58', 1, 1, 14, 14);
    px(ctx, '#6c727c', 1, 1, 14, 1);
    px(ctx, '#6c727c', 1, 1, 1, 14);
    px(ctx, '#30343b', 1, 14, 14, 1);
    px(ctx, '#30343b', 14, 1, 1, 14);
    px(ctx, '#3a3e46', 4, 4, 8, 8);
    px(ctx, '#2a2d33', 4, 11, 8, 1);
    px(ctx, '#2a2d33', 11, 4, 1, 8);
    dither4(ctx, '#5a3a24', 5, 5, 6, 6);
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
      px(ctx, '#9aa3ae', x, y, 1, 1);
      px(ctx, '#1d1f24', x, y + 1 > 14 ? y : y + 1, 1, 1);
    }
    return c;
  }

  // 16x16 weapon crate pickup with a big letter.
  function buildWeaponCrate(letter, letterColor) {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, '#140e18', 0, 1, 16, 15);
    px(ctx, '#56703a', 1, 2, 14, 13);
    px(ctx, '#7f9c52', 1, 2, 14, 1);
    px(ctx, '#3a4c26', 1, 14, 14, 1);
    // Strap
    px(ctx, '#2f3a1e', 1, 7, 14, 1);
    // Plate
    px(ctx, '#140e18', 3, 3, 10, 11);
    px(ctx, '#f3e6c4', 4, 4, 8, 9);
    px(ctx, '#ffffff', 4, 4, 8, 1);
    px(ctx, '#cbb990', 4, 12, 8, 1);
    drawBigGlyph(ctx, letter, 5, 5, letterColor, null);
    // Handles
    px(ctx, '#c4ced8', 0, 4, 1, 3);
    px(ctx, '#c4ced8', 15, 4, 1, 3);
    return c;
  }

  function drawMiniText(ctx, text, x, y, color) {
    for (let i = 0; i < text.length; i++) {
      const glyph = MINI_FONT[text[i]];
      if (!glyph) continue;
      for (let gy = 0; gy < 5; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          if (glyph[gy][gx] === '1') px(ctx, color, x + i * 4 + gx, y + gy, 1, 1);
        }
      }
    }
  }

  // Supply hut that serves as the Coop Shop: corrugated roof, plank walls, sandbags.
  function buildCoopHut() {
    const W = 44;
    const H = 34;
    const [c, ctx] = makeCanvas(W, H);
    const ink = '#1e140c';

    // Walls
    px(ctx, ink, 5, 12, 34, 20);
    for (let y = 13; y < 31; y += 3) {
      px(ctx, '#8a5a2e', 6, y, 32, 3);
      px(ctx, '#a8733f', 6, y, 32, 1);
      px(ctx, '#5e3a1a', 6, y + 2, 32, 1);
    }
    // Doorway with nest & egg glow
    px(ctx, ink, 17, 18, 10, 13);
    px(ctx, '#2e2016', 18, 19, 8, 12);
    px(ctx, '#c49a3a', 18, 28, 8, 3);
    px(ctx, '#fff3b0', 21, 26, 2, 2);
    // Window with crossbar
    px(ctx, ink, 30, 16, 6, 6);
    px(ctx, '#f0c050', 31, 17, 4, 4);
    px(ctx, ink, 32, 17, 1, 4);
    px(ctx, ink, 31, 18, 4, 1);

    // Corrugated tin roof
    px(ctx, ink, 1, 6, 42, 8);
    for (let x = 2; x < 42; x++) {
      const ridge = x % 3 === 0;
      px(ctx, ridge ? '#c4ced8' : '#7d8a9c', x, 7, 1, 6);
      if (!ridge && x % 3 === 2) px(ctx, '#56616d', x, 7, 1, 6);
    }
    px(ctx, '#56616d', 2, 12, 40, 1);
    // Rust patches
    dither(ctx, '#a0522d', 8, 8, 6, 3, 0);
    dither(ctx, '#a0522d', 30, 9, 5, 3, 1);

    // SHOP sign
    px(ctx, ink, 11, 0, 22, 8);
    px(ctx, '#d92638', 12, 1, 20, 6);
    px(ctx, '#ff4d5a', 12, 1, 20, 1);
    drawMiniText(ctx, 'SHOP', 14, 1, '#fff3b0');
    px(ctx, ink, 15, 8, 1, 2);
    px(ctx, ink, 28, 8, 1, 2);

    // Sandbag base
    drawSandbags(ctx, 0, H, 2, 2);
    drawSandbags(ctx, 31, H, 2, 1);
    // Ammo crate leaning on the hut
    px(ctx, ink, 34, 26, 9, 8);
    px(ctx, '#4f6d3a', 35, 27, 7, 6);
    px(ctx, '#749852', 35, 27, 7, 1);
    px(ctx, '#ffd166', 37, 29, 3, 1);

    return { canvas: c, w: W, h: H, lanternX: 4, lanternY: 14 };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC BUILD
  // ---------------------------------------------------------------------------
  function build(viewW, viewH) {
    if (typeof document === 'undefined') return null;
    const ruins = buildRuins(640, 150);
    const dirtTop = [];
    const dirt = [];
    for (let i = 0; i < 4; i++) {
      dirtTop.push(buildDirtTile(100 + i * 17, true));
      dirt.push(buildDirtTile(300 + i * 31, false));
    }
    const stone = [buildStoneTile(11, false), buildStoneTile(12, false)];
    const stoneTop = [buildStoneTile(21, true), buildStoneTile(22, true)];

    const clouds = buildClouds(640, 110);
    const mountains = buildMountains(512, 110);
    const jungle = buildJungle(560, 130);
    const night = buildNightSky(viewW, viewH);
    const nightRuins = tintLayer(ruins.canvas, '#7280b8', '#1a2448', 0.25);
    addLitWindows(nightRuins, 99);

    const themes = {
      desert: {
        sky: buildSky(viewW, viewH),
        clouds,
        mountains,
        ruins: ruins.canvas,
        jungle,
        smokeSources: ruins.smokeSources,
        smoke: ['#4e4741', '#625a53', '#6d6660', '#857e77'],
        birds: '#3a2f3a',
        sun: { x: Math.floor(viewW * 0.78), y: 150 },
      },
      dusk: {
        sky: buildDuskSky(viewW, viewH),
        clouds: tintLayer(clouds, '#f2a2b0', '#ff9a6a', 0.12),
        mountains: tintLayer(mountains, '#b685a8', '#c86a7a', 0.3),
        ruins: tintLayer(ruins.canvas, '#b88aa0', '#7a3c5e', 0.22),
        jungle: tintLayer(jungle, '#a88a98', '#3a1c3a', 0.15),
        smokeSources: ruins.smokeSources,
        smoke: ['#3e2f3e', '#5a4352', '#5e4a58', '#7d6470'],
        birds: '#2a1630',
        sun: { x: Math.floor(viewW * 0.7), y: 138 },
      },
      night: {
        sky: night.canvas,
        moon: night.moon,
        clouds: tintLayer(clouds, '#56689c', '#1a2448', 0.2),
        mountains: tintLayer(mountains, '#5a6c9e', '#1e2a50', 0.35),
        ruins: nightRuins,
        jungle: tintLayer(jungle, '#6874a8', '#0e1430', 0.2),
        smokeSources: ruins.smokeSources,
        smoke: ['#1e2236', '#2a3048', '#2c3248', '#3c4460'],
        birds: '#0c1020',
      },
    };

    return {
      themes,
      // v1 compatibility: desert layers at top level
      sky: themes.desert.sky,
      clouds,
      mountains,
      ruins: ruins.canvas,
      smokeSources: ruins.smokeSources,
      jungle,
      pickups: {
        hmg: buildWeaponCrate('H', '#d92638'),
        spread: buildWeaponCrate('S', '#1d6fd9'),
      },
      tiles: {
        mystery: buildMysteryTile(true),
        mysteryDim: buildMysteryTile(false),
        used: buildUsedTile(),
        dirtTop,
        dirt,
        stone,
        stoneTop,
        bridge: buildBridgeTile(),
        crate: buildCrateTile(),
        cracked: buildCrackedTile(),
        spring: buildSpringTile(false),
        springDown: buildSpringTile(true),
        spikes: buildSpikeTile(),
      },
      coop: buildCoopHut(),
    };
  }

  global.GameScenery = {
    build,
    disc,
    dither,
    drawMiniText,
    drawBigGlyph,
  };
})(typeof window !== 'undefined' ? window : globalThis);
