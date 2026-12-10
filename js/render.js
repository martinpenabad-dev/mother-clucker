(function (global) {
  'use strict';

  // ===========================================================================
  // MOTHER CLUCKER — ARCADE RUN-AND-GUN RENDERER
  // GameRenderer.create(canvas) -> { render(game), icons }
  // Reads only the public contract fields of `game`; robust to missing data.
  // ===========================================================================

  const VIEW_W = 480;
  const VIEW_H = 270;
  const TS = 16;
  const INK = '#140e18';

  const SOLID = { '#': 1, S: 1, W: 1, R: 1, B: 1, M: 1, U: 1 };
  const GROUND_LIKE = { '#': 1, S: 1, W: 1, R: 1, M: 1, U: 1 };

  const THEME_FX = {
    desert: { ambient: null, lightBoost: 0.4, vignette: 0.32 },
    dusk: { ambient: '#c7a0b4', lightBoost: 0.85, vignette: 0.42 },
    night: { ambient: '#6474b4', lightBoost: 1, vignette: 0.5 },
  };

  function arr(a) {
    return Array.isArray(a) ? a : [];
  }
  function num(v, d) {
    return typeof v === 'number' && isFinite(v) ? v : d;
  }
  function hash(n) {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = false;
    return [c, cx];
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Sharp rendering: the game is designed at 480x270, but the canvas is sized
    // to a whole-number multiple of that close to the real screen resolution,
    // so every game pixel becomes an even block of screen pixels and text is
    // drawn at full resolution instead of being stretched (blurry) by the browser.
    //
    // Quality: 'auto' caps the resolution on phones and steps it down if the
    // frame rate suffers; 'sharp' always uses full resolution; 'fast' uses 2x.
    let SCALE = 1;
    let quality = 'auto';
    let autoCap = 8;
    const isPhone = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    function maxScale() {
      if (quality === 'fast') return 2;
      if (quality === 'sharp') return 8;
      return Math.min(autoCap, isPhone ? 3 : 6);
    }
    function setQuality(q) {
      quality = q === 'sharp' || q === 'fast' ? q : 'auto';
      autoCap = 8;
      fitCanvas();
    }
    // Called by the main loop with the measured average frame time.
    function reportFrameTime(ms) {
      if (quality !== 'auto' || SCALE <= 2 || ms < 24) return false;
      autoCap = SCALE - 1;
      fitCanvas();
      return true;
    }
    function fitCanvas() {
      if (typeof window === 'undefined' || !canvas.getBoundingClientRect) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = window.devicePixelRatio || 1;
      const k = Math.max(1, Math.min(maxScale(), Math.ceil((rect.width * dpr) / VIEW_W - 0.05)));
      if (k === SCALE && canvas.width === VIEW_W * k) return;
      SCALE = k;
      canvas.width = VIEW_W * k;
      canvas.height = VIEW_H * k;
      ctx.imageSmoothingEnabled = false;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', fitCanvas);
      window.addEventListener('orientationchange', fitCanvas);
      if (typeof ResizeObserver === 'function') new ResizeObserver(fitCanvas).observe(canvas);
    }
    fitCanvas();
    const sprites = global.GameSprites.createSprites();
    const scenery = global.GameScenery.build(VIEW_W, VIEW_H);
    const disc = global.GameScenery.disc;
    const PHYS = (global.ChickenGameEngine && global.ChickenGameEngine.PHYSICS) || {};
    const PECK_DUR = PHYS.peckDuration || 0.16;
    const KICK_DUR = PHYS.kickDuration || 0.22;

    const icons = Object.assign({}, sprites.icons, {
      hmg: scenery.pickups.hmg.toDataURL(),
      spread: scenery.pickups.spread.toDataURL(),
    });
    const pickupArt = {
      armor: sprites.iconCanvases.armor,
      heart: sprites.heart,
      hmg: scenery.pickups.hmg,
      spread: scenery.pickups.spread,
      shield: sprites.iconCanvases.shield,
      magnet: sprites.iconCanvases.magnet,
      seeds: sprites.seed1,
      maxhp: sprites.iconCanvases.maxhp,
    };

    // Lightmap (dusk/night) and vignette buffers
    const [lightCanvas, lctx] = makeCanvas(VIEW_W, VIEW_H);
    const vignettes = {};
    function vignetteFor(strength) {
      const key = strength.toFixed(2);
      if (vignettes[key]) return vignettes[key];
      const [c, vc] = makeCanvas(VIEW_W, VIEW_H);
      const g = vc.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.62);
      g.addColorStop(0, 'rgba(10, 6, 16, 0)');
      g.addColorStop(1, 'rgba(10, 6, 16, ' + strength + ')');
      vc.fillStyle = g;
      vc.fillRect(0, 0, VIEW_W, VIEW_H);
      vignettes[key] = c;
      return c;
    }

    // Cached recolored silhouettes (hit flash, afterimages, charred corpses)
    const tintCache = new Map();
    function tintOf(spr, color) {
      let m = tintCache.get(color);
      if (!m) {
        m = new WeakMap();
        tintCache.set(color, m);
      }
      let f = m.get(spr);
      if (!f) {
        const [c, fc] = makeCanvas(spr.width, spr.height);
        fc.drawImage(spr, 0, 0);
        fc.globalCompositeOperation = 'source-in';
        fc.fillStyle = color;
        fc.fillRect(0, 0, c.width, c.height);
        m.set(spr, f = c);
      }
      return f;
    }
    const flashOf = (spr) => tintOf(spr, '#ffffff');

    // Per-frame state
    let game = null;
    let level = null;
    let T = 0; // game time
    let W = 0; // wall clock (ambient animation, also on title)
    let lights = [];

    function getTile(tx, ty) {
      if (!level || !level.tiles) return '.';
      if (tx < 0 || tx >= level.width) return '#';
      if (ty < 0 || ty >= level.height) return '.';
      const row = level.tiles[ty];
      return (row && row[tx]) || '.';
    }

    // light: world coords, radius, rgb array, intensity 0..1
    // bloom: multiplier for the additive glow pass (0 = lightmap only)
    function addLight(x, y, r, rgb, a, bloom) {
      lights.push({ x, y, r, rgb, a, bloom: bloom === undefined ? 1 : bloom });
    }

    // -------------------------------------------------------------------------
    // BACKGROUND
    // -------------------------------------------------------------------------
    function drawStrip(img, scroll, y) {
      const w = img.width;
      let x = -(((scroll % w) + w) % w);
      for (; x < VIEW_W; x += w) ctx.drawImage(img, Math.floor(x), Math.floor(y));
    }

    function drawSmoke(th, scroll, layerY) {
      const w = th.ruins.width;
      const cols = th.smoke;
      for (let i = 0; i < th.smokeSources.length; i++) {
        const src = th.smokeSources[i];
        for (let k = 0; k < 6; k++) {
          const t = (W * 0.35 + k / 6 + i * 0.13) % 1;
          const baseX = src.x - (((scroll % w) + w) % w);
          for (const off of [0, w]) {
            const sx = baseX + off + Math.sin(t * 5 + i) * 3 + t * 22;
            if (sx < -30 || sx > VIEW_W + 30) continue;
            const sy = layerY + src.y - t * 60;
            const r = 3 + t * 9;
            disc(ctx, t < 0.5 ? cols[0] : cols[2], sx, sy, r);
            disc(ctx, t < 0.5 ? cols[1] : cols[3], sx - 1, sy - 1, r * 0.6);
          }
        }
      }
    }

    function drawBirds(th, camX, yOff) {
      ctx.fillStyle = th.birds;
      for (let i = 0; i < 7; i++) {
        const speed = 8 + hash(i * 3.1) * 10;
        const span = VIEW_W + 120;
        const bx = ((hash(i * 7.7) * span - W * speed - camX * 0.08) % span + span) % span - 60;
        const by = 30 + hash(i * 1.9) * 70 + Math.sin(W * 0.7 + i) * 4 + yOff;
        const flap = Math.floor(W * 6 + i * 1.7) % 3;
        const x = Math.round(bx);
        const y = Math.round(by);
        ctx.fillRect(x, y, 1, 1);
        if (flap === 0) {
          ctx.fillRect(x - 2, y - 2, 1, 1);
          ctx.fillRect(x - 1, y - 1, 1, 1);
          ctx.fillRect(x + 1, y - 1, 1, 1);
          ctx.fillRect(x + 2, y - 2, 1, 1);
        } else if (flap === 1) {
          ctx.fillRect(x - 2, y, 2, 1);
          ctx.fillRect(x + 1, y, 2, 1);
        } else {
          ctx.fillRect(x - 1, y + 1, 1, 1);
          ctx.fillRect(x - 2, y + 2, 1, 1);
          ctx.fillRect(x + 1, y + 1, 1, 1);
          ctx.fillRect(x + 2, y + 2, 1, 1);
        }
      }
    }

    function drawBackground(th, theme, camX, camY) {
      const vy = -camY * 0.25;
      ctx.drawImage(th.sky, 0, 0);
      if (theme === 'night') {
        // twinkling stars
        for (let i = 0; i < 14; i++) {
          if (Math.sin(W * (2 + hash(i) * 3) + i * 5) < 0.3) continue;
          const x = Math.floor(hash(i * 13.3) * VIEW_W);
          const y = Math.floor(hash(i * 5.1) * 110);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, y - 1, 1, 3);
          ctx.fillRect(x - 1, y, 3, 1);
        }
      }
      drawStrip(th.clouds, camX * 0.06 + W * 4, 4 + vy * 0.3);
      drawBirds(th, camX, vy * 0.3);
      drawStrip(th.mountains, camX * 0.12, 118 + vy * 0.5);
      const ruinsY = 92 + vy * 0.8;
      drawSmoke(th, camX * 0.3, ruinsY);
      drawStrip(th.ruins, camX * 0.3, ruinsY);
      drawStrip(th.jungle, camX * 0.55, 150 + vy);
    }

    // -------------------------------------------------------------------------
    // TILES & PROPS
    // -------------------------------------------------------------------------
    function fxAt(list, tx, ty) {
      for (const f of arr(list)) if (f && f.tx === tx && f.ty === ty) return f;
      return null;
    }

    function drawTile(ch, sx, sy, tx, ty) {
      const Tl = scenery.tiles;
      const variant = (tx * 7 + ty * 13) & 3;
      if (ch === '#') {
        const above = getTile(tx, ty - 1);
        const hasTop = above !== '#' && above !== 'S';
        ctx.drawImage(hasTop ? Tl.dirtTop[variant] : Tl.dirt[variant], sx, sy - 4);
        if (!GROUND_LIKE[getTile(tx - 1, ty)]) {
          ctx.fillStyle = '#2a170a';
          ctx.fillRect(sx, sy + (hasTop ? 3 : 0), 1, TS - (hasTop ? 3 : 0));
          ctx.fillStyle = 'rgba(42, 23, 10, 0.35)';
          ctx.fillRect(sx + 1, sy + (hasTop ? 5 : 0), 2, TS - (hasTop ? 5 : 0));
        }
        if (!GROUND_LIKE[getTile(tx + 1, ty)]) {
          ctx.fillStyle = '#2a170a';
          ctx.fillRect(sx + TS - 1, sy + (hasTop ? 3 : 0), 1, TS - (hasTop ? 3 : 0));
          ctx.fillStyle = 'rgba(255, 220, 160, 0.18)';
          ctx.fillRect(sx + TS - 3, sy + (hasTop ? 5 : 0), 2, TS - (hasTop ? 5 : 0));
        }
        // Ambient occlusion under overhangs
        if (!hasTop && !GROUND_LIKE[getTile(tx, ty + 1)] && getTile(tx, ty + 1) !== '^') {
          ctx.fillStyle = 'rgba(20, 10, 4, 0.45)';
          ctx.fillRect(sx, sy + TS - 2, TS, 2);
        }
      } else if (ch === 'S') {
        const above = getTile(tx, ty - 1);
        const exposed = !GROUND_LIKE[above] && above !== '#';
        ctx.drawImage(exposed ? Tl.stoneTop[variant & 1] : Tl.stone[variant & 1], sx, sy);
      } else if (ch === '=') {
        ctx.drawImage(Tl.bridge, sx, sy);
      } else if (ch === 'W') {
        ctx.drawImage(Tl.crate, sx, sy);
      } else if (ch === 'R') {
        ctx.drawImage(Tl.cracked, sx, sy);
      } else if (ch === 'B') {
        ctx.drawImage(fxAt(game.springFx, tx, ty) ? Tl.springDown : Tl.spring, sx, sy);
      } else if (ch === '^') {
        ctx.drawImage(Tl.spikes, sx, sy);
      } else if (ch === 'M') {
        const bump = fxAt(game.bumpFx, tx, ty);
        const off = bump ? -Math.round(Math.min(1, Math.max(0, num(bump.life, 0)) / 0.12) * 5) : 0;
        const lit = Math.floor(W * 3 + tx * 0.3) % 2 === 0;
        ctx.drawImage(lit ? Tl.mystery : Tl.mysteryDim, sx, sy + off);
        if (lit) addLight(sx + 8, sy + 8 + off, 18, [255, 200, 80], 0.35);
      } else if (ch === 'U') {
        const bump = fxAt(game.bumpFx, tx, ty);
        const off = bump ? -Math.round(Math.min(1, Math.max(0, num(bump.life, 0)) / 0.12) * 5) : 0;
        ctx.drawImage(Tl.used, sx, sy + off);
      }
    }

    function drawCoop(coop) {
      const hut = scenery.coop;
      const x = Math.round(coop.x + num(coop.w, 24) / 2 - hut.w / 2);
      const y = Math.round(coop.y - hut.h);
      // ground shadow
      ctx.fillStyle = 'rgba(20, 10, 4, 0.35)';
      ctx.fillRect(x + 2, y + hut.h - 1, hut.w - 4, 2);
      ctx.drawImage(hut.canvas, x, y);
      const swing = Math.round(Math.sin(T * 3) * 1);
      const lx = x + hut.lanternX + swing;
      const ly = y + hut.lanternY;
      ctx.fillStyle = '#1e140c';
      ctx.fillRect(x + hut.lanternX, y + 12, 1, 2);
      ctx.fillRect(lx - 1, ly, 4, 5);
      const lit = Math.sin(T * 9) > -0.6;
      ctx.fillStyle = lit ? '#ffe14d' : '#f77f00';
      ctx.fillRect(lx, ly + 1, 2, 3);
      addLight(lx + 1, ly + 2, lit ? 46 : 38, [255, 190, 90], lit ? 0.85 : 0.6);
      addLight(x + 22, y + 26, 22, [255, 200, 110], 0.45, 0.4); // doorway glow
      if (game.nearCoop) {
        const ay = y - 8 + Math.round(Math.sin(T * 8) * 2);
        const ax = x + hut.w / 2;
        ctx.fillStyle = '#1e140c';
        ctx.fillRect(ax - 4, ay - 1, 9, 4);
        ctx.fillRect(ax - 2, ay + 3, 5, 2);
        ctx.fillRect(ax - 1, ay + 5, 3, 1);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(ax - 3, ay, 7, 2);
        ctx.fillRect(ax - 1, ay + 2, 3, 2);
        ctx.fillRect(ax, ay + 4, 1, 1);
      }
    }

    function drawWind(wz) {
      ctx.fillStyle = 'rgba(255, 214, 140, 0.10)';
      ctx.fillRect(wz.x, wz.y, wz.w, wz.h);
      for (let i = 0; i < wz.w; i += 4) {
        const wob = Math.round(Math.sin(T * 6 + i) * 1);
        ctx.fillStyle = 'rgba(255, 240, 200, 0.10)';
        ctx.fillRect(wz.x + i + wob, wz.y, 1, wz.h);
      }
      for (let i = 0; i < 8; i++) {
        const offset = (T * (60 + (i % 3) * 18) + i * 29) % Math.max(1, wz.h);
        const lx = wz.x + 3 + ((i * 11) % Math.max(1, wz.w - 6)) + Math.round(Math.sin(T * 4 + i) * 2);
        const ly = wz.y + wz.h - offset;
        ctx.fillStyle = i % 2 ? '#fff3d0' : '#e6c58a';
        ctx.fillRect(Math.floor(lx), Math.floor(ly), 1, i % 3 === 0 ? 5 : 3);
      }
      ctx.fillStyle = '#1e2329';
      ctx.fillRect(wz.x + 2, wz.y + wz.h - 3, wz.w - 4, 3);
      ctx.fillStyle = '#7d8a9c';
      for (let i = wz.x + 3; i < wz.x + wz.w - 3; i += 3) ctx.fillRect(i, wz.y + wz.h - 2, 2, 1);
    }

    function drawGoal() {
      const g = level.goal;
      if (!g) return;
      const boss = game.boss;
      let drop = 0;
      if (boss && boss.state !== 'dead') return; // locked until the boss falls
      if (boss) {
        const t = num(boss.deadTime, 99);
        if (t < 1.4) {
          const k = Math.max(0, 1 - t / 1.1);
          drop = -Math.round(k * k * 170);
          // beam of light guiding the egg down
          ctx.fillStyle = 'rgba(255, 243, 176, ' + (0.25 * (1 - t / 1.4)).toFixed(3) + ')';
          ctx.fillRect(Math.round(g.x + 2), 0, num(g.w, 16) - 4, Math.round(g.y + num(g.h, 20)));
        }
      }
      const egg = sprites.goldenEgg;
      const bob = Math.round(Math.sin(T * 3) * 2);
      const ex = Math.round(g.x + num(g.w, 16) / 2 - egg.width / 2);
      const ey = Math.round(g.y + num(g.h, 20) - egg.height - 2 + bob + drop);
      const pulse = 10 + Math.sin(T * 4) * 2;
      disc(ctx, 'rgba(255, 225, 77, 0.16)', ex + 8, ey + 7, pulse + 4);
      disc(ctx, 'rgba(255, 243, 176, 0.22)', ex + 8, ey + 7, pulse);
      for (let i = 0; i < 4; i++) {
        const a = T * 0.8 + (i * Math.PI) / 2;
        ctx.fillStyle = 'rgba(255, 243, 176, 0.5)';
        for (let r = 12; r < 20; r++) {
          ctx.fillRect(Math.round(ex + 8 + Math.cos(a) * r), Math.round(ey + 7 + Math.sin(a) * r), 1, 1);
        }
      }
      ctx.drawImage(egg, ex, ey);
      if (Math.floor(T * 3) % 3 === 0) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ex + 4, ey + 1, 1, 3);
        ctx.fillRect(ex + 3, ey + 2, 3, 1);
      }
      addLight(ex + 8, ey + 7, 60 + pulse, [255, 214, 90], 0.9);
    }

    function drawGlint(x, y, phase) {
      // diagonal twinkle star cycling every ~1.6s
      const k = ((W + phase) % 1.6) / 1.6;
      if (k > 0.25) return;
      const s = k < 0.125 ? 1 : 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y - s, 1, s * 2 + 1);
      ctx.fillRect(x - s, y, s * 2 + 1, 1);
    }

    function drawPickup(pk, i) {
      const art = pickupArt[pk.type] || sprites.iconCanvases.seed;
      const w = num(pk.w, 12);
      const h = num(pk.h, 12);
      const bob = Math.round(Math.sin(T * 4 + i * 1.3) * 2);
      const cx = pk.x + w / 2;
      const by = pk.y + h; // resting bottom
      const x = Math.round(cx - art.width / 2);
      const y = Math.round(by - art.height - 2 + bob);
      // soft glow ring behind
      const glow = pk.type === 'shield' ? 'rgba(120, 190, 255, 0.22)'
        : pk.type === 'magnet' ? 'rgba(255, 90, 90, 0.2)' : 'rgba(255, 225, 120, 0.2)';
      disc(ctx, glow, cx, y + art.height / 2, 10 + Math.sin(T * 5 + i) * 1.5);
      ctx.drawImage(art, x, y);
      drawGlint(x + art.width - 3, y + 2, i * 0.37);
      const rgb = pk.type === 'shield' ? [120, 190, 255] : pk.type === 'magnet' ? [255, 100, 100] : [255, 220, 130];
      addLight(cx, y + art.height / 2, 26, rgb, 0.45);
    }

    // -------------------------------------------------------------------------
    // SHADOWS
    // -------------------------------------------------------------------------
    function groundBelow(x, yFeet) {
      const tx = Math.floor(x / TS);
      let ty = Math.max(0, Math.floor((yFeet - 1) / TS));
      for (let n = 0; n < 14 && ty < num(level.height, 18); n++, ty++) {
        const ch = getTile(tx, ty);
        const top = ty * TS;
        if (top < yFeet - 2) continue;
        if (SOLID[ch] || ch === '=') return top;
      }
      return null;
    }

    function drawShadow(cx, yFeet, width) {
      const gy = groundBelow(cx, yFeet);
      if (gy === null) return;
      const dist = Math.max(0, gy - yFeet);
      const k = 1 - Math.min(1, dist / 110);
      if (k <= 0.05) return;
      const w = Math.max(4, Math.round(width * (0.55 + 0.45 * k)));
      const x = Math.round(cx - w / 2);
      ctx.fillStyle = 'rgba(16, 8, 12, ' + (0.42 * k).toFixed(3) + ')';
      ctx.fillRect(x + 2, gy - 2, w - 4, 1);
      ctx.fillRect(x, gy - 1, w, 2);
      ctx.fillRect(x + 2, gy + 1, w - 4, 1);
      ctx.fillStyle = 'rgba(16, 8, 12, ' + (0.3 * k).toFixed(3) + ')';
      ctx.fillRect(x + 4, gy - 1, w - 8, 2);
    }

    // -------------------------------------------------------------------------
    // ENEMIES
    // -------------------------------------------------------------------------
    function enemyFrames(type) {
      if (type === 'beetle') return [sprites.beetle.walk1, sprites.beetle.walk2];
      if (type === 'armored') return [sprites.armored.walk1, sprites.armored.walk2];
      if (type === 'rat') return [sprites.rat.walk1, sprites.rat.walk2];
      return [sprites.crow.fly1, sprites.crow.fly2];
    }

    // Weapon tip offsets in right-facing sprite space
    const MUZZLE = { beetle: [19, 8], rat: [20, 9], crow: [10, 12], armored: [17, 6] };

    function enemyDrawPos(e, spr) {
      const dx = Math.round(e.x + num(e.w, 14) / 2 - spr.width / 2);
      const dy = e.type === 'crow'
        ? Math.round(e.y + num(e.h, 14) / 2 - 7)
        : Math.round(e.y + num(e.h, 14) - 15);
      return [dx, dy];
    }

    function muzzlePoint(e, spr, dx, dy) {
      const m = MUZZLE[e.type] || [10, 8];
      const right = num(e.dir, 1) >= 0;
      return [right ? dx + m[0] : dx + spr.width - 1 - m[0], dy + m[1]];
    }

    function drawMuzzleFlash(x, y, dir, size, down) {
      const s = size;
      ctx.fillStyle = '#ff8c1a';
      if (down) {
        ctx.fillRect(x - s, y, s * 2 + 1, s + 1);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(x - 1, y, 3, s * 2);
        return;
      }
      const fx = dir > 0 ? x : x - s * 3;
      ctx.fillRect(fx, y - s, s * 3, s * 2 + 1);
      ctx.fillRect(dir > 0 ? x + s * 3 : x - s * 3 - 2, y - 1, 2, 3);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(fx + 1, y - s + 1, s * 3 - 2, s * 2 - 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(dir > 0 ? x : x - s * 2, y - 1, s * 2, 3);
      // spikes
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(fx + s, y - s - 2, 1, 2);
      ctx.fillRect(fx + s, y + s + 1, 1, 2);
    }

    function drawExclaim(x, y) {
      const red = Math.floor(T * 12) % 2 === 0;
      const bob = Math.round(Math.sin(T * 20) * 1);
      const yy = y + bob;
      ctx.fillStyle = INK;
      ctx.fillRect(x - 3, yy - 1, 7, 11);
      ctx.fillStyle = red ? '#ff2a3a' : '#ffd166';
      ctx.fillRect(x - 2, yy, 5, 9);
      ctx.fillStyle = INK;
      ctx.fillRect(x, yy + 1, 1, 4);
      ctx.fillRect(x, yy + 6, 1, 2);
    }

    function drawEnemy(e) {
      const frames = enemyFrames(e.type);
      const dirKey = num(e.dir, 1) >= 0 ? 'right' : 'left';
      const aiming = num(e.aimTimer, 0) > 0;
      const state = e.state || 'patrol';
      let frameIdx = Math.floor(T * (state === 'charge' ? 16 : 7) + num(e.phase, 0)) % 2;
      if (aiming && e.type !== 'crow') frameIdx = 0;
      if (state === 'rest' || state === 'windup') frameIdx = 0;
      const spr = frames[frameIdx][dirKey];
      let [dx, dy] = enemyDrawPos(e, spr);
      if (e.type === 'armored' && state === 'windup') dx += Math.round(Math.sin(T * 70) * 1.5);
      if (e.type === 'crow') dy += Math.round(Math.sin(T * 5 + num(e.phase, 0)) * 1);
      if (e.dropping && e.type !== 'crow') drawParachute(dx + Math.round(spr.width / 2), dy);

      if (e.type === 'armored' && state === 'charge') {
        const back = num(e.dir, 1) >= 0 ? dx - 2 : dx + spr.width + 2;
        for (let i = 0; i < 4; i++) {
          const k = (W * 3 + i / 4) % 1;
          const px = back - num(e.dir, 1) * k * 14;
          const r = 2 + k * 4;
          disc(ctx, 'rgba(210, 190, 160, ' + (0.6 * (1 - k)).toFixed(2) + ')', px, dy + 13 - k * 5, r);
        }
      }

      const flashing = num(e.hurtTimer, 0) > 0 && Math.floor(T * 30) % 2 === 0;
      ctx.drawImage(flashing ? flashOf(spr) : spr, dx, dy);
      if (e.type === 'armored' && state === 'windup' && Math.floor(T * 16) % 2 === 0) {
        ctx.globalAlpha = 0.35;
        ctx.drawImage(tintOf(spr, '#ff3030'), dx, dy);
        ctx.globalAlpha = 1;
      }

      const [mx, my] = muzzlePoint(e, spr, dx, dy);
      const dir = num(e.dir, 1) >= 0 ? 1 : -1;
      if (aiming || (e.type === 'armored' && state === 'windup')) {
        drawExclaim(Math.round(dx + spr.width / 2), dy - 13);
        if (e.type !== 'armored' && Math.floor(T * 14) % 2 === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(mx, my - 2, 1, 5);
          ctx.fillRect(mx - 2, my, 5, 1);
          ctx.fillStyle = '#ff4d5a';
          ctx.fillRect(mx, my, 1, 1);
        }
        addLight(mx, my, 16, [255, 80, 60], 0.4);
      }
      if (num(e.muzzle, 0) > 0 && e.type !== 'armored') {
        drawMuzzleFlash(mx, my, dir, e.type === 'beetle' ? 3 : 2, e.type === 'crow');
        addLight(mx, my, 48, [255, 190, 90], 1);
      }
    }

    function drawCorpse(c) {
      const frames = enemyFrames(c.type);
      const spr = frames[0][num(c.dir, 1) >= 0 ? 'right' : 'left'];
      const maxLife = Math.max(0.01, num(c.maxLife, 1));
      const k = Math.max(0, Math.min(1, num(c.life, 0) / maxLife));
      const cx = c.x + num(c.w, 14) / 2;
      const cy = c.y + num(c.h, 14) / 2;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.translate(Math.round(cx), Math.round(cy));
      ctx.rotate(num(c.rot, 0));
      ctx.drawImage(spr, -Math.round(spr.width / 2), -Math.round(spr.height / 2));
      ctx.globalAlpha = Math.min(1, k * 2.5) * 0.45;
      ctx.drawImage(tintOf(spr, '#1a0c08'), -Math.round(spr.width / 2), -Math.round(spr.height / 2));
      ctx.restore();
      // smoke wisp
      if (Math.floor(T * 10 + c.x) % 3 === 0) {
        disc(ctx, 'rgba(60, 54, 50, 0.5)', cx, cy - 8, 2);
      }
    }

    // -------------------------------------------------------------------------
    // BOSS: "BIG CHEESE" — rat general's tank with a cheese-wedge turret.
    // Drawn procedurally at 64x46, facing LEFT; the right-facing copy is mirrored.
    // Hitbox (56x36) maps to canvas x 4..59, bottom row 45.
    // -------------------------------------------------------------------------
    const BOSS_W = 64;
    const BOSS_H = 46;
    function buildBossFrame(frame) {
      const [c, b] = makeCanvas(BOSS_W, BOSS_H);
      const px = (col, x, y, w = 1, h = 1) => {
        b.fillStyle = col;
        b.fillRect(x, y, w, h);
      };
      // --- antenna + cheese flag (waves per frame)
      px(INK, 52, 0, 1, 10);
      px('#c4d0de', 51, 0, 1, 9);
      const wave = frame ? 1 : 0;
      px(INK, 53, 0 + wave, 7, 5);
      px('#f2c14e', 53, 1 + wave, 6, 3);
      px('#b8741a', 55, 2 + wave, 1, 1);

      // --- treads
      px(INK, 6, 34, 54, 12);
      px('#3a3f47', 7, 35, 52, 10);
      for (let x = 7 + (frame ? 2 : 0); x < 59; x += 4) px('#7d8a9c', x, 35, 2, 1);
      for (let x = 9 + (frame ? 0 : 2); x < 59; x += 4) px('#272d38', x, 44, 2, 1);
      for (const wx of [13, 23, 33, 43, 53]) {
        disc(b, '#1e2329', wx, 40, 4);
        disc(b, '#5c636e', wx, 40, 3);
        disc(b, '#8a94a3', wx - 1, 39, 1);
        px('#1e2329', wx, 40, 1, 1);
      }

      // --- hull (sloped glacis at the front/left)
      for (let y = 21; y <= 34; y++) {
        const left = 4 + Math.max(0, Math.floor((27 - y) / 2));
        px(INK, left, y, 62 - left, 1);
        if (y > 21 && y < 34) px('#5f6b3a', left + 1, y, 60 - left, 1);
      }
      px('#8a9656', 8, 22, 53, 1);
      px('#74804a', 6, 23, 55, 1);
      px('#3f4826', 5, 32, 56, 2);
      // armor skirt seams + rivets
      for (let x = 14; x < 60; x += 11) px('#3f4826', x, 24, 1, 8);
      for (let x = 9; x < 60; x += 5) {
        px('#c4d0de', x, 30, 1, 1);
        px('#272d38', x, 31, 1, 1);
      }
      // stencilled star
      const star = [[0, -2], [-1, -1], [0, -1], [1, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, 1], [1, 1], [-1, 2], [1, 2]];
      for (const [dx, dy] of star) px('#e8dcb0', 48 + dx, 27 + dy, 1, 1);
      // hull machine gun
      px(INK, 0, 25, 8, 4);
      px('#56616d', 1, 26, 7, 2);
      px('#9aa5b1', 1, 26, 7, 1);

      // --- cheese-wedge turret
      for (let x = 18; x <= 50; x++) {
        const top = 8 + Math.round((x - 18) * -0.34) + 11; // low at the front, high at the back
        const t = Math.max(8, Math.min(19, top));
        px(INK, x, t - 1, 1, 22 - t + 1);
        px('#f2c14e', x, t, 1, 20 - t);
        px('#ffe58a', x, t, 1, 1);
        px('#d99a2b', x, 18, 1, 2);
      }
      px(INK, 17, 18, 1, 4);
      px(INK, 51, 7, 1, 15);
      for (const [hx, hy, hr] of [[27, 16, 1.6], [36, 13, 2.2], [44, 16, 1.6], [40, 18, 1.2], [31, 18.5, 1]]) {
        disc(b, '#b8741a', hx, hy, hr);
        px('#8a5410', Math.round(hx), Math.round(hy + hr - 1), 1, 1);
      }
      // steel turret ring
      px(INK, 16, 20, 37, 2);
      px('#7d8a9c', 17, 20, 35, 1);

      // --- main cannon (pointing left)
      px(INK, 3, 11, 16, 5);
      px('#434d5e', 4, 12, 15, 3);
      px('#9aa5b1', 4, 12, 15, 1);
      px(INK, 0, 10, 5, 7);
      px('#56616d', 1, 11, 3, 5);
      px('#c4d0de', 1, 11, 3, 1);

      // --- rat commander in the hatch (monocle, officer helmet)
      px(INK, 39, 2, 10, 8);
      px('#8a7a6a', 40, 4, 8, 5);
      px('#b0a090', 40, 4, 8, 1);
      px(INK, 38, 5, 2, 2); // snout tip outline
      px('#e88a9a', 37, 5, 2, 1); // nose
      px(INK, 42, 5, 1, 1); // eye
      px('#ffffff', 41, 4, 3, 3);
      px(INK, 42, 5, 1, 1);
      px('#ffd166', 44, 6, 1, 2); // monocle chain
      px('#c9b0a0', 47, 1, 3, 3); // ear
      px('#e8a0a8', 48, 2, 1, 1);
      px(INK, 39, 0, 9, 3); // helmet
      px('#4f6d3a', 40, 1, 7, 2);
      px('#749852', 40, 1, 7, 1);
      px('#ffd166', 43, 1, 1, 1);
      for (let i = 0; i < 3; i++) px('#d8d0c0', 34 + i, 7 + i, 1, 1); // whiskers
      return c;
    }
    function mirror(src) {
      const [c, m] = makeCanvas(src.width, src.height);
      m.translate(src.width, 0);
      m.scale(-1, 1);
      m.drawImage(src, 0, 0);
      return c;
    }
    const bossLeft = [buildBossFrame(0), buildBossFrame(1)];
    const bossArt = { left: bossLeft, right: bossLeft.map(mirror) };

    function bossDrawPos(b) {
      return [Math.round(b.x - 4), Math.round(b.y + num(b.h, 36) - BOSS_H)];
    }

    function drawBoss(b) {
      if (!b || b.state === 'dormant' && !bossOnScreen(b)) return;
      const right = num(b.dir, -1) >= 0;
      const moving = Math.abs(num(b.vx, 0)) > 4;
      const frameIdx = moving ? Math.floor(T * 12) % 2 : Math.floor(T * 2) % 2;
      const spr = bossArt[right ? 'right' : 'left'][frameIdx];
      let [dx, dy] = bossDrawPos(b);
      const aiming = num(b.aimTimer, 0) > 0;
      if (b.state === 'dying') {
        dx += Math.round((Math.random() - 0.5) * 4);
        dy += Math.round((Math.random() - 0.5) * 2);
      } else if (aiming && b.attack === 'ram') {
        dx += Math.round(Math.sin(T * 60) * 1.5); // engine revving
      }

      if (b.state === 'dead') {
        // Burning wreck
        ctx.drawImage(spr, dx, dy + 3);
        ctx.globalAlpha = 0.72;
        ctx.drawImage(tintOf(spr, '#1a0c08'), dx, dy + 3);
        ctx.globalAlpha = 1;
        for (let i = 0; i < 3; i++) {
          const t = (T * 0.6 + i / 3) % 1;
          disc(ctx, t < 0.4 ? 'rgba(70, 62, 58, 0.75)' : 'rgba(110, 102, 96, 0.5)', dx + 22 + i * 10 + t * 8, dy + 14 - t * 40, 3 + t * 7);
        }
        if (Math.floor(T * 8) % 2 === 0) {
          disc(ctx, '#ff8c1a', dx + 30, dy + 20, 2);
          addLight(dx + 30, dy + 20, 30, [255, 140, 60], 0.6);
        }
        return;
      }

      const flashing = (num(b.hurtTimer, 0) > 0 && Math.floor(T * 40) % 2 === 0) || (b.state === 'dying' && Math.floor(T * 16) % 2 === 0);
      ctx.drawImage(flashing ? tintOf(spr, '#ffffff') : spr, dx, dy);
      if (b.phase === 2 && b.state !== 'dying') {
        // Enraged: red pulse + leaking smoke and sparks
        ctx.globalAlpha = 0.18 + 0.12 * Math.sin(T * 10);
        ctx.drawImage(tintOf(spr, '#ff2a1a'), dx, dy);
        ctx.globalAlpha = 1;
        const t = (T * 1.4) % 1;
        disc(ctx, 'rgba(50, 46, 44, 0.65)', dx + (right ? 14 : 48) + t * 6, dy + 22 - t * 26, 2 + t * 5);
        if (Math.floor(T * 14) % 5 === 0) {
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(dx + 30 + Math.round(Math.random() * 16), dy + 24, 1, 1);
        }
      }

      // Telegraphs
      const barrelX = right ? dx + BOSS_W - 1 : dx;
      const mgX = right ? dx + BOSS_W - 1 : dx;
      if (aiming) {
        drawExclaim(dx + 44 - (right ? 12 : 0), dy - 14);
        if (b.attack === 'cannon' && Math.floor(T * 16) % 2 === 0) {
          disc(ctx, '#ffe14d', barrelX, dy + 13, 3);
          addLight(barrelX, dy + 13, 30, [255, 200, 80], 0.8);
        } else if (b.attack === 'mg' && Math.floor(T * 20) % 2 === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(mgX - 1, dy + 26, 3, 3);
          addLight(mgX, dy + 27, 18, [255, 220, 150], 0.7);
        } else if (b.attack === 'ram') {
          // exhaust puffs out the back
          const back = right ? dx + 4 : dx + BOSS_W - 4;
          disc(ctx, 'rgba(70, 64, 60, 0.7)', back + Math.sin(T * 30) * 2, dy + 26, 3);
          addLight(dx + BOSS_W / 2, dy + 28, 44, [255, 60, 40], 0.5);
        }
      }
      if (num(b.muzzle, 0) > 0) {
        const mg = b.attack === 'mg';
        drawMuzzleFlash(mg ? mgX : barrelX, dy + (mg ? 27 : 13), right ? 1 : -1, mg ? 2 : 4, false);
        addLight(barrelX, dy + 13, mg ? 30 : 60, [255, 190, 90], 1);
      }
      if (b.attack === 'ram' && !aiming) {
        // speed lines
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        for (let i = 0; i < 4; i++) {
          const lx = right ? dx - 8 - i * 5 : dx + BOSS_W + 4 + i * 5;
          ctx.fillRect(lx, dy + 18 + i * 6, 6 - i, 1);
        }
      }
    }

    function bossOnScreen(b) {
      const cam = game.camera || {};
      return b.x + num(b.w, 56) > num(cam.x, 0) - 20 && b.x < num(cam.x, 0) + VIEW_W + 20;
    }

    // Screen-space boss UI: WARNING banner during the intro + health bar.
    const bossUi = { shownHp: null, lagHp: null, introAt: null };
    function drawBossUi() {
      const b = game.boss;
      if (!b || b.state === 'dormant' || b.state === 'dead') {
        bossUi.shownHp = null;
        bossUi.introAt = null;
        return;
      }
      if (bossUi.introAt === null) bossUi.introAt = T;
      const since = T - bossUi.introAt;
      const maxHp = Math.max(1, num(b.maxHp, 1));
      const hp = Math.max(0, num(b.hp, 0));
      if (bossUi.shownHp === null) {
        bossUi.shownHp = 0;
        bossUi.lagHp = 0;
      }
      // Bar fills dramatically during the intro, then tracks damage with a white "lag" segment.
      const fill = b.state === 'intro' ? Math.min(hp, maxHp * Math.min(1, since / 1.6)) : hp;
      bossUi.shownHp = fill;
      bossUi.lagHp = bossUi.lagHp < fill ? fill : bossUi.lagHp + (fill - bossUi.lagHp) * 0.06;

      // WARNING banner
      if (b.state === 'intro' && since < 2.6) {
        const on = Math.floor(since * 5) % 2 === 0;
        const y = 70;
        ctx.fillStyle = 'rgba(120, 0, 10, 0.35)';
        ctx.fillRect(0, y - 22, VIEW_W, 44);
        for (const sy of [y - 24, y + 20]) {
          for (let x = -16; x < VIEW_W + 16; x += 16) {
            const off = Math.floor(T * 40) % 16;
            ctx.fillStyle = '#ffcc33';
            ctx.beginPath();
            ctx.moveTo(x + off, sy);
            ctx.lineTo(x + off + 8, sy);
            ctx.lineTo(x + off + 4, sy + 4);
            ctx.lineTo(x + off - 4, sy + 4);
            ctx.fill();
          }
          ctx.fillStyle = INK;
          ctx.fillRect(0, sy - 1, VIEW_W, 1);
          ctx.fillRect(0, sy + 4, VIEW_W, 1);
        }
        if (on) {
          ctx.save();
          ctx.font = 'bold 34px Impact, "Arial Black", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 7;
          ctx.strokeStyle = INK;
          ctx.strokeText('WARNING!', VIEW_W / 2, y - 2);
          ctx.fillStyle = '#ff3b3b';
          ctx.fillText('WARNING!', VIEW_W / 2, y - 2);
          ctx.restore();
        }
        drawOutlinedText('A HUGE ENEMY IS APPROACHING', VIEW_W / 2, y + 15, '#ffd166', 8);
      }

      // Health bar along the bottom of the screen
      const bw = 220;
      const bx = Math.round(VIEW_W / 2 - bw / 2);
      const by = VIEW_H - 16;
      ctx.fillStyle = INK;
      ctx.fillRect(bx - 3, by - 3, bw + 6, 11);
      ctx.fillStyle = '#3a2228';
      ctx.fillRect(bx, by, bw, 5);
      ctx.fillStyle = '#fff6e0';
      ctx.fillRect(bx, by, Math.round((bw * bossUi.lagHp) / maxHp), 5);
      const w = Math.round((bw * bossUi.shownHp) / maxHp);
      const enraged = b.phase === 2;
      ctx.fillStyle = enraged && Math.floor(T * 6) % 2 === 0 ? '#ff5a4f' : '#d92638';
      ctx.fillRect(bx, by, w, 5);
      ctx.fillStyle = enraged ? '#ffb347' : '#ff6b5a';
      ctx.fillRect(bx, by, w, 1);
      ctx.fillStyle = '#7a1220';
      ctx.fillRect(bx, by + 4, w, 1);
      for (let i = 1; i < 10; i++) {
        ctx.fillStyle = 'rgba(20, 14, 24, 0.5)';
        ctx.fillRect(bx + Math.round((bw * i) / 10), by, 1, 5);
      }
      ctx.save();
      ctx.font = 'bold 9px Impact, "Arial Black", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = INK;
      const label = String(b.name || 'BOSS') + (num(b.number, 1) > 1 ? ' MK.' + num(b.number, 1) : '');
      ctx.strokeText(label, bx, by - 5);
      ctx.fillStyle = '#ffd166';
      ctx.fillText(label, bx, by - 5);
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // AMBUSH TROOPS, CHICK CAGES, FREED CHICKS
    // -------------------------------------------------------------------------
    function drawParachute(cx, top) {
      const sway = Math.round(Math.sin(T * 6 + cx) * 1);
      const cy = top - 20;
      ctx.fillStyle = INK;
      ctx.fillRect(cx - 11 + sway, cy - 1, 23, 7);
      ctx.fillRect(cx - 9 + sway, cy - 3, 19, 2);
      const stripes = ['#c94a3a', '#e8dcb0'];
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = stripes[i % 2];
        ctx.fillRect(cx - 10 + sway + i * 4, cy, 4, 5);
        ctx.fillRect(cx - 8 + sway + i * 3.6, cy - 2, 4, 2);
      }
      ctx.fillStyle = 'rgba(232, 220, 176, 0.8)';
      for (let k = 0; k < 9; k++) {
        const t = k / 8;
        ctx.fillRect(Math.round(cx - 9 + sway + t * 4), Math.round(cy + 6 + t * 13), 1, 1);
        ctx.fillRect(Math.round(cx + 9 + sway - t * 4), Math.round(cy + 6 + t * 13), 1, 1);
      }
    }

    // Tiny 8x8 chick, drawn directly. pose: 'sit' | 'salute' | 'fly' | 'peep'
    function drawChick(x, y, dir, pose) {
      x = Math.round(x);
      y = Math.round(y);
      const R = dir >= 0;
      const fx = (dx) => (R ? x + dx : x + 7 - dx);
      const px = (col, dx, dy, w = 1, h = 1) => {
        ctx.fillStyle = col;
        ctx.fillRect(R ? x + dx : x + 8 - dx - w, y + dy, w, h);
      };
      px(INK, 1, 1, 6, 7);
      px(INK, 0, 2, 8, 5);
      px('#ffe14d', 1, 2, 6, 5);
      px('#ffe14d', 2, 1, 4, 1);
      px('#fff3b0', 2, 2, 2, 1);
      px('#f4a300', 1, 6, 6, 1);
      px(INK, 5, 3, 1, 1); // eye
      px('#f77f00', 7, 4, 2, 1); // beak
      if (pose === 'peep' && Math.floor(T * 6) % 2 === 0) px('#f77f00', 7, 5, 1, 1);
      // feet
      px('#f77f00', 2, 8, 1, 1);
      px('#f77f00', 5, 8, 1, 1);
      // wing
      if (pose === 'fly') {
        const up = Math.floor(T * 18) % 2 === 0;
        px(INK, 1, up ? 0 : 4, 4, 2);
        px('#ffd166', 2, up ? 0 : 4, 2, 1);
      } else if (pose === 'salute') {
        px(INK, 5, -2, 2, 4); // wing raised to the brow
        px('#ffd166', 5, -1, 1, 2);
      } else {
        px('#f4c430', 2, 4, 3, 1);
      }
      void fx;
    }

    function drawCage(c) {
      const x = Math.round(c.x);
      const y = Math.round(c.y);
      const shake = num(c.hurtTimer, 0) > 0 ? Math.round(Math.sin(T * 80) * 1) : 0;
      // chick inside, hopping nervously
      const hop = Math.floor(T * 2.5 + x) % 3 === 0 ? -1 : 0;
      drawChick(x + 3, y + 4 + hop, Math.floor(T * 0.7 + x) % 2 ? 1 : -1, 'peep');
      const X = x + shake;
      ctx.fillStyle = INK;
      ctx.fillRect(X - 1, y - 1, 16, 3);
      ctx.fillRect(X - 1, y + 12, 16, 3);
      ctx.fillStyle = '#a8743a';
      ctx.fillRect(X, y, 14, 1);
      ctx.fillRect(X, y + 13, 14, 1);
      ctx.fillStyle = '#d9a066';
      ctx.fillRect(X, y - 1 + 1, 14, 0.5);
      for (let i = 0; i < 5; i++) {
        const bx = X + i * 3 + (i === 4 ? 1 : 0);
        ctx.fillStyle = INK;
        ctx.fillRect(bx, y + 1, 2, 12);
        ctx.fillStyle = i % 2 ? '#8a5a2b' : '#a8743a';
        ctx.fillRect(bx, y + 1, 1, 12);
      }
      // padlock
      ctx.fillStyle = INK;
      ctx.fillRect(X + 5, y + 6, 5, 5);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(X + 6, y + 7, 3, 3);
      ctx.fillStyle = '#c4d0de';
      ctx.fillRect(X + 6, y + 4, 3, 2);
      // Beacon: soft light column, bouncing arrow and a HELP! shout
      const pulse = 0.5 + 0.5 * Math.sin(T * 4 + x);
      const grad = ctx.createLinearGradient(0, y - 60, 0, y + 14);
      grad.addColorStop(0, 'rgba(255, 230, 120, 0)');
      grad.addColorStop(1, 'rgba(255, 230, 120, ' + (0.18 + 0.14 * pulse).toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 2, y - 60, 18, 74);
      const ay = y - 30 + Math.round(Math.abs(Math.sin(T * 5)) * -6);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(x + 1, ay - 1);
      ctx.lineTo(x + 14, ay - 1);
      ctx.lineTo(x + 7.5, ay + 8);
      ctx.fill();
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath();
      ctx.moveTo(x + 3, ay);
      ctx.lineTo(x + 12, ay);
      ctx.lineTo(x + 7.5, ay + 6);
      ctx.fill();
      if (Math.floor(T * 1.2 + x * 0.013) % 2 === 0) {
        drawOutlinedText('HELP!', x + 7, ay - 5, '#ffffff', 8);
      }
      addLight(x + 7, y + 7, 34 + pulse * 8, [255, 230, 120], 0.7);
    }

    // Edge-of-screen markers pointing at the nearest caged chick on each side.
    function drawCageIndicators(camX, camY) {
      const p = game.player;
      if (!p || game.state !== 'playing') return;
      const best = { left: null, right: null };
      for (const c of arr(level.cages)) {
        if (c.broken) continue;
        const sx = c.x + 7 - camX;
        if (sx > -4 && sx < VIEW_W + 4) continue; // on screen already
        const side = sx < 0 ? 'left' : 'right';
        const dist = Math.abs(sx < 0 ? sx : sx - VIEW_W);
        if (dist > (game.char && game.char.chickSense ? 1e9 : 900)) continue;
        if (!best[side] || dist < best[side].dist) best[side] = { c, dist, sy: c.y + 7 - camY };
      }
      for (const side of ['left', 'right']) {
        const b = best[side];
        if (!b) continue;
        const bob = Math.round(Math.sin(T * 6) * 2);
        const ex = side === 'left' ? 6 + bob : VIEW_W - 6 - bob;
        const ey = Math.max(46, Math.min(VIEW_H - 40, Math.round(b.sy)));
        const dir = side === 'left' ? -1 : 1;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.moveTo(ex + dir * 5, ey);
        ctx.lineTo(ex - dir * 4, ey - 8);
        ctx.lineTo(ex - dir * 4, ey + 8);
        ctx.fill();
        ctx.fillStyle = '#ffe14d';
        ctx.beginPath();
        ctx.moveTo(ex + dir * 3, ey);
        ctx.lineTo(ex - dir * 3, ey - 5);
        ctx.lineTo(ex - dir * 3, ey + 5);
        ctx.fill();
        drawChick(ex - dir * 14 - 4, ey - 5, dir, 'peep');
      }
    }

    function drawFreedChick(ch) {
      const pose = ch.state === 'salute' ? 'salute' : ch.state === 'fly' ? 'fly' : 'sit';
      drawChick(ch.x, ch.y, num(ch.dir, 1), pose);
      if (ch.state === 'salute') {
        disc(ctx, 'rgba(255, 243, 176, 0.35)', ch.x + 4, ch.y + 4, 7 + Math.sin(T * 10));
      }
    }

    // -------------------------------------------------------------------------
    // RANDOM EVENTS: bomber + target markers, supply crate, rat blimp, gold fever
    // -------------------------------------------------------------------------
    function drawBomber(pl) {
      const x = Math.round(pl.x);
      const y = Math.round(pl.y);
      // flying right-to-left: nose on the left
      ctx.fillStyle = INK;
      ctx.fillRect(x - 2, y + 3, 46, 9);
      ctx.fillRect(x + 34, y - 4, 10, 9); // tail fin
      ctx.fillRect(x + 12, y + 6, 18, 12); // wing (side view, lower)
      ctx.fillStyle = '#5f6b3a';
      ctx.fillRect(x, y + 4, 43, 7);
      ctx.fillRect(x + 35, y - 3, 8, 8);
      ctx.fillStyle = '#8a9656';
      ctx.fillRect(x + 1, y + 4, 41, 2);
      ctx.fillStyle = '#3f4826';
      ctx.fillRect(x + 13, y + 7, 16, 10);
      ctx.fillStyle = '#7fd8ff';
      ctx.fillRect(x + 3, y + 5, 5, 2); // cockpit
      ctx.fillStyle = '#ffd166';
      disc(ctx, '#f2c14e', x + 22, y + 8, 2.5); // cheese roundel
      // propeller blur
      ctx.fillStyle = 'rgba(220, 220, 220, ' + (Math.floor(T * 30) % 2 ? '0.7' : '0.35') + ')';
      ctx.fillRect(x - 4, y, 2, 14);
      // engine smoke trail
      for (let i = 0; i < 4; i++) {
        disc(ctx, 'rgba(70, 64, 60, ' + (0.4 - i * 0.08).toFixed(2) + ')', x + 48 + i * 9, y + 7 - i, 2 + i);
      }
    }

    function drawTargetMarker(t, evT) {
      if (t.dropped && evT - num(t.dropT, 0) > 1.4) return;
      const on = Math.floor(T * (t.dropped ? 14 : 6)) % 2 === 0;
      const x = Math.round(t.x);
      const y = Math.round(t.gy) - 2;
      ctx.strokeStyle = on ? '#ff2a3a' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 10, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = on ? '#ff2a3a' : '#ffd166';
      ctx.fillRect(x - 5, y - 1, 11, 2);
      ctx.fillRect(x - 1, y - 3, 2, 6);
      addLight(x, y, 18, [255, 60, 50], on ? 0.6 : 0.3);
    }

    function drawSupplyCrate(c) {
      const x = Math.round(c.x);
      const y = Math.round(c.y);
      if (c.chute) drawParachute(x + 7, y + 4);
      ctx.fillStyle = INK;
      ctx.fillRect(x - 1, y - 1, 16, 16);
      ctx.fillStyle = '#4f6d3a';
      ctx.fillRect(x, y, 14, 14);
      ctx.fillStyle = '#749852';
      ctx.fillRect(x, y, 14, 2);
      ctx.fillStyle = '#2e4122';
      ctx.fillRect(x, y + 12, 14, 2);
      ctx.fillStyle = '#e8dcb0';
      ctx.fillRect(x + 6, y + 3, 2, 8);
      ctx.fillRect(x + 3, y + 6, 8, 2);
      const pulse = 0.5 + 0.5 * Math.sin(T * 5);
      addLight(x + 7, y + 7, 30 + pulse * 10, [127, 216, 255], 0.75);
      if (!c.carrier && c.landed) drawOutlinedText('GRAB!', x + 7, y - 8 + Math.round(Math.sin(T * 7)), '#7fd8ff', 8);
    }

    function drawBlimp(B) {
      const x = Math.round(B.x);
      const y = Math.round(B.y);
      ctx.save();
      if (B.state === 'dead') {
        ctx.translate(x + 32, y + 13);
        ctx.rotate(Math.min(0.6, num(B.rot, 0)));
        ctx.translate(-x - 32, -y - 13);
      }
      const hurt = num(B.hurtTimer, 0) > 0;
      // envelope
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(x + 32, y + 10, 33, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hurt ? '#ffffff' : B.state === 'dead' ? '#4a4240' : '#9aa08a';
      ctx.beginPath();
      ctx.ellipse(x + 32, y + 10, 31, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!hurt && B.state !== 'dead') {
        ctx.fillStyle = '#c4c9b0';
        ctx.fillRect(x + 10, y + 3, 44, 2);
        ctx.fillStyle = '#6f7562';
        ctx.fillRect(x + 8, y + 15, 48, 2);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = '#7c8270';
          ctx.fillRect(x + 14 + i * 11, y + 1, 1, 18);
        }
      }
      // tail fins (rear is on the right)
      ctx.fillStyle = INK;
      ctx.fillRect(x + 56, y - 2, 9, 8);
      ctx.fillRect(x + 56, y + 13, 9, 8);
      ctx.fillStyle = '#c94a3a';
      ctx.fillRect(x + 57, y - 1, 7, 6);
      ctx.fillRect(x + 57, y + 14, 7, 6);
      // cheese emblem
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(x + 24, y + 14);
      ctx.lineTo(x + 40, y + 14);
      ctx.lineTo(x + 40, y + 5);
      ctx.fill();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(x + 26, y + 13);
      ctx.lineTo(x + 39, y + 13);
      ctx.lineTo(x + 39, y + 7);
      ctx.fill();
      disc(ctx, '#b8741a', x + 35, y + 11, 1.2);
      // gondola with a rat pilot
      ctx.fillStyle = INK;
      ctx.fillRect(x + 22, y + 21, 20, 7);
      ctx.fillStyle = '#5f6b3a';
      ctx.fillRect(x + 23, y + 22, 18, 5);
      ctx.fillStyle = '#7fd8ff';
      ctx.fillRect(x + 25, y + 23, 4, 2);
      ctx.fillStyle = '#8a7a6a';
      ctx.fillRect(x + 31, y + 19, 5, 3);
      ctx.fillStyle = INK;
      ctx.fillRect(x + 30, y + 20, 1, 1);
      // propeller at the back
      ctx.fillStyle = 'rgba(220, 220, 220, ' + (Math.floor(T * 30) % 2 ? '0.8' : '0.35') + ')';
      ctx.fillRect(x + 66, y + 4, 2, 13);
      ctx.restore();
      if (B.state === 'dead') {
        const t = (T * 2) % 1;
        disc(ctx, 'rgba(60, 54, 50, 0.6)', x + 30 + t * 6, y - t * 18, 3 + t * 6);
        return;
      }
      // health bar
      const w = Math.round((48 * Math.max(0, B.hp)) / Math.max(1, B.maxHp));
      ctx.fillStyle = INK;
      ctx.fillRect(x + 7, y - 9, 50, 5);
      ctx.fillStyle = '#3a2228';
      ctx.fillRect(x + 8, y - 8, 48, 3);
      ctx.fillStyle = '#ff8c42';
      ctx.fillRect(x + 8, y - 8, w, 3);
      addLight(x + 32, y + 24, 26, [255, 210, 140], 0.5);
    }

    function drawEventWorld() {
      const ev = game.event;
      if (!ev) return;
      if (ev.type === 'airstrike') {
        for (const t of arr(ev.targets)) drawTargetMarker(t, num(ev.t, 0));
        if (ev.plane) drawBomber(ev.plane);
      } else if (ev.type === 'supply' && ev.crate) {
        drawSupplyCrate(ev.crate);
      } else if (ev.type === 'blimp' && ev.blimp) {
        drawBlimp(ev.blimp);
      }
    }

    // Screen-space: golden frame + countdown during Gold Fever.
    function drawEventUi() {
      const ev = game.event;
      if (!ev || ev.type !== 'gold') return;
      const left = Math.max(0, Math.ceil(num(ev.dur, 20) - num(ev.t, 0)));
      const a = 0.35 + 0.25 * Math.sin(T * 8);
      ctx.fillStyle = 'rgba(255, 209, 102, ' + a.toFixed(3) + ')';
      ctx.fillRect(0, 0, VIEW_W, 4);
      ctx.fillRect(0, VIEW_H - 4, VIEW_W, 4);
      ctx.fillRect(0, 0, 4, VIEW_H);
      ctx.fillRect(VIEW_W - 4, 0, 4, VIEW_H);
      drawOutlinedText('GOLD FEVER ' + left, VIEW_W / 2, 38, left <= 3 && Math.floor(T * 6) % 2 ? '#ff5a4f' : '#ffd166', 10);
    }

    // -------------------------------------------------------------------------
    // PLAYER
    // -------------------------------------------------------------------------
    function pickChickenKey(p) {
      if (num(p.kickTimer, 0) > 0) return 'kick';
      if (num(p.peckTimer, 0) > 0) return 'peck';
      if (p.gliding) return Math.floor(T * 10) % 2 === 0 ? 'glide1' : 'glide2';
      if (num(p.dashTimer, 0) > 0) return Math.floor(T * 20) % 2 === 0 ? 'run1' : 'run2';
      if (!p.onGround) return 'jump';
      if (Math.abs(num(p.vx, 0)) > 10) return Math.floor(num(p.animTimer, 0) * 10) % 2 === 0 ? 'run1' : 'run2';
      return Math.floor(num(p.animTimer, 0) * 2.5) % 2 === 0 ? 'idle1' : 'idle2';
    }

    function playerScale(p) {
      let sx = 1;
      let sy = 1;
      const land = num(p.landTimer, 0);
      if (land > 0 && p.onGround) {
        const k = Math.min(1, land / 0.12);
        sx = 1 + 0.22 * k;
        sy = 1 - 0.2 * k;
      } else if (p.pounding) {
        sx = 0.84;
        sy = 1.16;
      } else if (!p.onGround && num(p.vy, 0) < -140) {
        const k = Math.min(1, (-num(p.vy, 0) - 140) / 160);
        sx = 1 - 0.12 * k;
        sy = 1 + 0.14 * k;
      }
      return [sx, sy];
    }

    function drawPlayer(p) {
      const dir = num(p.dir, 1) >= 0 ? 1 : -1;
      const dirKey = dir > 0 ? 'right' : 'left';
      const key = pickChickenKey(p);
      const sheet = (sprites.characters && sprites.characters[p.character]) || sprites.chicken;
      const set = sheet[key];
      const spr = set[dirKey];
      const bodyCenter = dir > 0 ? 9 : 15;
      const footX = p.x + num(p.w, 12) / 2;
      const footY = p.y + num(p.h, 13);
      const big = num(p.scale, 1);
      let [sx, sy] = playerScale(p);
      sx *= big;
      sy *= big;
      const dw = Math.round(24 * sx);
      const dh = Math.round(24 * sy);
      const dx = Math.round(footX - bodyCenter * sx);
      const dy = Math.round(footY - 23 * sy);

      // Dash afterimages (tinted silhouettes trailing behind)
      if (num(p.dashTimer, 0) > 0) {
        const vx = num(p.vx, dir * 200) || dir * 200;
        for (let i = 4; i >= 1; i--) {
          ctx.globalAlpha = 0.5 - i * 0.1;
          const col = i % 2 ? '#5fd3ff' : '#ff9f1c';
          ctx.drawImage(tintOf(spr, col), Math.round(dx - vx * 0.022 * i), dy, dw, dh);
        }
        ctx.globalAlpha = 1;
        // speed lines
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        for (let i = 0; i < 3; i++) {
          const lx = dir > 0 ? dx - 10 - i * 5 : dx + dw + 4 + i * 5;
          ctx.fillRect(Math.round(lx), dy + 8 + i * 5, 8 - i * 2, 1);
        }
      }

      const blinkHide = num(p.invulnTimer, 0) > 0 && num(p.dashTimer, 0) <= 0 && Math.floor(T * (game.reduceFx ? 5 : 18)) % 2 === 0;
      if (!blinkHide) {
        const flash = num(p.invulnTimer, 0) > 0.95 && num(p.dashTimer, 0) <= 0;
        ctx.drawImage(flash ? flashOf(spr) : spr, dx, dy, dw, dh);

        // Armor helmet overlay on top of the head
        const armor = Math.max(0, Math.min(3, Math.floor(num(p.armor, 0))));
        if (armor > 0 && sprites.helmet) {
          const head = set.head || { x: 10, y: 0 };
          const hx = dir > 0 ? head.x : 23 - head.x;
          const helm = sprites.helmet[armor - 1][dirKey];
          const hdx = Math.round(dx + (hx - 5) * sx);
          const hdy = Math.round(dy + (head.y - 1) * sy);
          ctx.drawImage(flash ? flashOf(helm) : helm, hdx, hdy, Math.round(helm.width * sx), Math.round(helm.height * sy));
        } else if (p.character === 'jenny') {
          // Jenny's pink bow, tied just behind her comb.
          const head = set.head || { x: 10, y: 0 };
          const bx = Math.round(dx + (dir > 0 ? head.x - 4 : 23 - head.x + 4) * sx);
          const by = Math.round(dy + (head.y + 1) * sy);
          ctx.fillStyle = INK;
          ctx.fillRect(bx - 4, by - 2, 9, 5);
          ctx.fillStyle = '#ff7eb0';
          ctx.fillRect(bx - 3, by - 1, 3, 3);
          ctx.fillRect(bx + 1, by - 1, 3, 3);
          ctx.fillStyle = '#c2185b';
          ctx.fillRect(bx, by, 1, 1);
          ctx.fillStyle = '#ffd1e6';
          ctx.fillRect(bx - 3, by - 1, 1, 1);
        }
      }

      // Shield bubble
      const shield = num(p.powerups && p.powerups.shield, 0);
      if (shield > 0 && !(shield < 2 && Math.floor(T * 12) % 2 === 0)) {
        const cx = Math.round(footX);
        const cy = Math.round(footY - 9);
        const r = 15 + Math.round(Math.sin(T * 6) * 1);
        ctx.fillStyle = 'rgba(110, 190, 255, 0.16)';
        disc(ctx, 'rgba(110, 190, 255, 0.14)', cx, cy, r);
        // pixel ring
        for (let a = 0; a < 64; a++) {
          const ang = (a / 64) * Math.PI * 2;
          const x = Math.round(cx + Math.cos(ang) * r);
          const y = Math.round(cy + Math.sin(ang) * r);
          const rot = (ang - T * 3) % (Math.PI * 2);
          ctx.fillStyle = Math.abs(Math.sin(rot * 1.5)) > 0.85 ? '#e8f6ff' : 'rgba(120, 200, 255, 0.85)';
          ctx.fillRect(x, y, 1, 1);
        }
        // specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.fillRect(cx - 8, cy - 10, 3, 1);
        ctx.fillRect(cx - 10, cy - 8, 1, 3);
        addLight(cx, cy, 34, [110, 180, 255], 0.55, 0.35);
      }

      // Aiming up: the egg blaster barrel points over the head.
      if (p.aimUp) {
        const bx = Math.round(p.x + num(p.w, 12) / 2 + dir * 2);
        const top = Math.round(p.y - 5 * big);
        ctx.fillStyle = INK;
        ctx.fillRect(bx - 2, top - 1, 5, Math.round(8 * big) + 1);
        ctx.fillStyle = '#7d8a9c';
        ctx.fillRect(bx - 1, top, 3, Math.round(8 * big) - 1);
        ctx.fillStyle = '#c4d0de';
        ctx.fillRect(bx - 1, top, 1, Math.round(8 * big) - 1);
      }

      // Egg blaster muzzle flash
      if (num(p.muzzleTimer, 0) > 0 && p.aimUp) {
        const mx = Math.round(p.x + num(p.w, 12) / 2 + dir * 2);
        const my = Math.round(p.y - 5 * big - 4);
        ctx.fillStyle = '#ff8c1a';
        ctx.fillRect(mx - 2, my - 3, 5, 5);
        ctx.fillStyle = '#ffe14d';
        ctx.fillRect(mx - 1, my - 5, 3, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mx, my - 3, 1, 3);
        addLight(mx, my, 44, [255, 200, 110], 1, 0.55);
      } else if (num(p.muzzleTimer, 0) > 0) {
        const mx = Math.round(dir > 0 ? p.x + num(p.w, 12) + 3 : p.x - 3);
        const my = Math.round(p.y + 6);
        drawMuzzleFlash(mx, my, dir, 2, false);
        addLight(mx, my, 44, [255, 200, 110], 1, 0.55);
      }

      // Attack slashes
      if (num(p.peckTimer, 0) > 0 && typeof game.getPeckHitbox === 'function') {
        const box = game.getPeckHitbox();
        const k = p.peckTimer / PECK_DUR;
        const tipX = dir > 0 ? box.x + box.w : box.x;
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(Math.round(box.x + 2), Math.round(box.y + 4), box.w - 4, 1);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(Math.round(dir > 0 ? box.x + 4 : box.x + 1), Math.round(box.y + 5), box.w - 6, 1);
        if (k > 0.5) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(tipX) - 1, Math.round(box.y + 2), 1, 5);
          ctx.fillRect(Math.round(tipX) - 3, Math.round(box.y + 4), 5, 1);
        }
      }
      if (num(p.kickTimer, 0) > 0 && typeof game.getKickHitbox === 'function') {
        const box = game.getKickHitbox();
        const k = p.kickTimer / KICK_DUR;
        const cx = dir > 0 ? box.x + box.w - 3 : box.x + 3;
        const cy = box.y + box.h - 5;
        disc(ctx, '#ff8c1a', cx, cy, 5 * k + 1);
        disc(ctx, '#fff3b0', cx, cy, 3 * k);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        for (let i = 0; i < 3; i++) {
          const lx = dir > 0 ? box.x - 6 - i * 4 : box.x + box.w + 2 + i * 4;
          ctx.fillRect(Math.round(lx), Math.round(box.y + 4 + i * 4), 5 - i, 1);
        }
        addLight(cx, cy, 30, [255, 160, 60], 0.6 * k);
      }
      // Ground pound streaks
      if (p.pounding) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        for (let i = 0; i < 4; i++) {
          const lx = Math.round(p.x - 3 + i * 6);
          ctx.fillRect(lx, Math.round(p.y - 10 - (i % 2) * 4), 1, 8);
        }
      }
    }

    // -------------------------------------------------------------------------
    // PROJECTILES & FX
    // -------------------------------------------------------------------------
    function drawEggShot(s) {
      if (s.up && !s.drawingUp) {
        // Upward eggs: draw a sideways egg rotated to point up.
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-Math.PI / 2 + Math.atan2(num(s.vx, 0), -num(s.vy, -1)));
        ctx.translate(-cx, -cy);
        drawEggShot({ x: cx - s.h / 2, y: cy - s.w / 2, w: s.h, h: s.w, vx: 1, big: s.big, drawingUp: true });
        ctx.restore();
        return;
      }
      if (s.big && !s.drawingBig) {
        // Big Daddy's huge eggs: the normal egg drawn 1.6x around its center.
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1.6, 1.6);
        ctx.translate(-cx, -cy);
        drawEggShot({ x: cx - 2.5, y: cy - 2, w: 5, h: 4, vx: s.vx, drawingBig: true });
        ctx.restore();
        return;
      }
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      const dir = num(s.vx, 1) >= 0 ? 1 : -1;
      // motion streak
      ctx.fillStyle = 'rgba(255, 243, 200, 0.55)';
      ctx.fillRect(dir > 0 ? x - 6 : x + 5, y + 1, 6, 1);
      ctx.fillStyle = 'rgba(255, 243, 200, 0.3)';
      ctx.fillRect(dir > 0 ? x - 10 : x + 9, y + 2, 5, 1);
      // 7x5 egg with ink outline, pointed end forward
      const f = (dx, w2) => (dir > 0 ? x + dx : x + 5 - dx - w2 + 1);
      ctx.fillStyle = INK;
      ctx.fillRect(f(0, 4), y - 1, 4, 1);
      ctx.fillRect(f(-1, 7), y, 7, 3);
      ctx.fillRect(f(0, 4), y + 3, 4, 1);
      ctx.fillStyle = '#efdcb4';
      ctx.fillRect(f(0, 5), y, 5, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(f(0, 3), y, 3, 1);
      ctx.fillRect(f(0, 1), y + 1, 1, 1);
      ctx.fillStyle = '#c9ad7a';
      ctx.fillRect(f(1, 3), y + 2, 3, 1);
      addLight(x + 3, y + 2, 18, [255, 240, 200], 0.45, 0.4);
    }

    function drawEnemyShot(s) {
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      const w = num(s.w, 6);
      const h = num(s.h, 4);
      const dir = num(s.vx, 1) >= 0 ? 1 : -1;
      if (s.type === 'bomb') {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const r = Math.max(3, Math.round(Math.max(w, h) / 2));
        disc(ctx, INK, cx, cy, r + 1);
        disc(ctx, '#2f3540', cx, cy, r);
        disc(ctx, '#56606e', cx - 1, cy - 1, r * 0.5);
        ctx.fillStyle = '#c4ced8';
        ctx.fillRect(Math.round(cx - r * 0.5), Math.round(cy - r * 0.5), 1, 1);
        // fuse
        ctx.fillStyle = '#7f4f24';
        ctx.fillRect(Math.round(cx), Math.round(cy - r - 2), 1, 2);
        const spark = Math.floor(T * 24) % 2 === 0;
        ctx.fillStyle = spark ? '#ffffff' : '#ffd166';
        ctx.fillRect(Math.round(cx) - 1, Math.round(cy - r - 4), 3, 1);
        ctx.fillRect(Math.round(cx), Math.round(cy - r - 5), 1, 3);
        addLight(cx, cy - r - 4, 18, [255, 180, 80], spark ? 0.7 : 0.45);
      } else if (s.type === 'shell') {
        // smoke trail
        for (let i = 1; i <= 3; i++) {
          disc(ctx, 'rgba(120, 112, 104, ' + (0.45 - i * 0.12).toFixed(2) + ')', x + w / 2 - dir * (4 + i * 5), y + h / 2, 1 + i * 0.6);
        }
        const len = Math.max(7, w + 1);
        const bx = dir > 0 ? x : x + w - len;
        ctx.fillStyle = INK;
        ctx.fillRect(bx - 1, y - 1, len + 2, 5);
        ctx.fillStyle = '#5f6b78';
        ctx.fillRect(bx, y, len, 3);
        ctx.fillStyle = '#c4ced8';
        ctx.fillRect(bx, y, len, 1);
        // brass base and pointed tip
        ctx.fillStyle = '#d9a63a';
        ctx.fillRect(dir > 0 ? bx : bx + len - 2, y, 2, 3);
        ctx.fillStyle = '#ff5400';
        ctx.fillRect(dir > 0 ? bx + len : bx - 1, y + 1, 1, 1);
        addLight(x + w / 2, y + h / 2, 22, [255, 150, 70], 0.5);
      } else {
        // glowing bullet
        const cx = x + w / 2;
        const cy = y + h / 2;
        ctx.fillStyle = 'rgba(255, 120, 40, 0.6)';
        ctx.fillRect(Math.round(dir > 0 ? cx - 8 : cx), Math.round(cy), 8, 1);
        ctx.fillStyle = '#ff8c1a';
        ctx.fillRect(Math.round(cx) - 2, Math.round(cy) - 1, 4, 3);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(Math.round(cx) - 1, Math.round(cy), 3, 1);
        addLight(cx, cy, 20, [255, 170, 70], 0.75);
      }
    }

    function drawExplosion(ex) {
      const maxLife = Math.max(0.01, num(ex.maxLife, 0.5));
      const t = 1 - num(ex.life, 0) / maxLife;
      const s = num(ex.size, 1);
      addLight(ex.x, ex.y, 40 + s * 50, [255, 150, 60], Math.max(0, 1 - t * 1.1));
      if (t < 0.1) {
        disc(ctx, '#ffffff', ex.x, ex.y, s * (4 + t * 60));
        disc(ctx, '#fff7c2', ex.x, ex.y, s * (2 + t * 40));
        return;
      }
      const seed = num(ex.seed, 1);
      for (let i = 0; i < 6; i++) {
        const ang = hash(seed + i) * Math.PI * 2;
        const dist = s * (2 + hash(seed + i * 3) * 5) * Math.min(1, t * 3);
        const rise = t * t * 18 * s;
        const bx = ex.x + Math.cos(ang) * dist;
        const by = ex.y + Math.sin(ang) * dist * 0.7 - rise;
        const base = s * (3.5 + hash(seed + i * 7) * 3);
        if (t < 0.55) {
          const r = base * (0.8 + t);
          disc(ctx, '#7a1e10', bx, by + 1, r + 1);
          disc(ctx, '#d9381e', bx, by, r);
          disc(ctx, '#ff8c1a', bx - 1, by - 1, r * 0.75);
          disc(ctx, '#ffe14d', bx - 1, by - 1, r * Math.max(0, 0.55 - t * 0.8));
        } else {
          const k = (t - 0.55) / 0.45;
          const r = base * (1.3 - k * 0.9);
          disc(ctx, '#2f2925', bx, by + 1, r + 1);
          disc(ctx, '#5a5049', bx, by, r);
          disc(ctx, '#8a7f74', bx - 1, by - 1, r * 0.5);
          if (k < 0.3) disc(ctx, '#d9381e', bx, by, r * 0.3);
        }
      }
    }

    function drawParticle(pt) {
      const x = Math.round(pt.x);
      const y = Math.round(pt.y);
      const size = Math.max(1, num(pt.size, 1));
      const k = Math.max(0, Math.min(1, num(pt.life, 1) / Math.max(0.01, num(pt.maxLife, 1))));
      if (pt.dust) {
        const r = size * (1.6 - k * 0.8);
        disc(ctx, 'rgba(190, 178, 160, ' + (0.55 * k).toFixed(3) + ')', x, y, r);
        disc(ctx, 'rgba(225, 215, 198, ' + (0.45 * k).toFixed(3) + ')', x - 1, y - 1, r * 0.55);
        return;
      }
      if (pt.casing) {
        const flip = Math.floor(num(pt.life, 0) * 30) % 2 === 0;
        ctx.fillStyle = INK;
        ctx.fillRect(x - 1, y - 1, flip ? 4 : 3, flip ? 3 : 4);
        ctx.fillStyle = pt.color || '#d9a63a';
        ctx.fillRect(x, y, flip ? 2 : 1, flip ? 1 : 2);
        ctx.fillStyle = '#fff0a0';
        ctx.fillRect(x, y, 1, 1);
        return;
      }
      if (pt.debris) {
        ctx.fillStyle = INK;
        ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
      }
      ctx.fillStyle = pt.color || '#ffffff';
      ctx.fillRect(x, y, size, size);
    }

    function drawOutlinedText(text, x, y, fill, size) {
      ctx.font = 'bold ' + size + 'px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = Math.max(2, Math.round(size / 3));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = INK;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y);
    }

    function drawBanner() {
      let text = null;
      let alpha = 1;
      let slide = 0;
      const bossBusy = game.boss && game.boss.state !== 'dormant' && game.boss.state !== 'dead';
      let sub = '';
      let tagline = '';
      let palette = null;
      const bn = game.banner;
      const bt = bn ? T - num(bn.t0, 0) : 99;
      if (bn && bt >= 0 && bt < num(bn.dur, 2) && (game.state === 'playing' || game.state === 'paused')) {
        const dur = num(bn.dur, 2);
        text = String(bn.text);
        sub = String(bn.sub || '');
        palette = bn.color;
        slide = bt < 0.2 ? (1 - bt / 0.2) * -VIEW_W : 0;
        alpha = bt > dur - 0.35 ? (dur - bt) / 0.35 : 1;
      } else if ((game.state === 'playing' || game.state === 'paused') && T < 3 && !bossBusy) {
        text = 'MISSION ' + num(game.stage, 1) + ' START!';
        sub = level.variantName || '';
        tagline = level.variantTagline || '';
        slide = T < 0.3 ? (1 - T / 0.3) * VIEW_W : 0;
        alpha = T > 2.6 ? (3 - T) / 0.4 : 1;
      }
      // (The win banner lives in the DOM end screen, so nothing is drawn for 'won'.)
      if (!text) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const cx = VIEW_W / 2 + slide;
      const cy = 92;
      ctx.font = 'bold 30px Impact, "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = INK;
      ctx.strokeText(text, cx, cy + 2);
      ctx.strokeText(text, cx, cy);
      const grad = ctx.createLinearGradient(0, cy - 14, 0, cy + 14);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.45, '#ffd166');
      grad.addColorStop(0.55, '#f77f00');
      grad.addColorStop(1, '#d92638');
      ctx.fillStyle = palette || grad;
      ctx.fillText(text, cx, cy);
      if (sub) {
        ctx.font = 'bold 16px Impact, "Arial Black", sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeText(sub, cx, cy + 26);
        ctx.fillStyle = palette ? '#ffffff' : '#ff8c42';
        ctx.fillText(sub, cx, cy + 26);
      }
      if (tagline) {
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        drawOutlinedText(tagline, cx, cy + 46, '#fff3b0', 9);
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // LIGHTING
    // -------------------------------------------------------------------------
    function rgba(rgb, a) {
      return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
    }

    function paintLight(c, x, y, r, rgb, a) {
      if (r <= 1 || a <= 0.01) return;
      if (x < -r || y < -r || x > VIEW_W + r || y > VIEW_H + r) return;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(rgb, a));
      g.addColorStop(0.4, rgba(rgb, a * 0.45));
      g.addColorStop(1, rgba(rgb, 0));
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function lightingPass(theme, th, ox, oy) {
      const fx = THEME_FX[theme] || THEME_FX.desert;
      if (fx.ambient) {
        // Lightmap: ambient tint + additive lights, multiplied over the scene
        lctx.globalCompositeOperation = 'source-over';
        lctx.fillStyle = fx.ambient;
        lctx.fillRect(0, 0, VIEW_W, VIEW_H);
        // Sky stays brighter than the ground plane
        const sky = lctx.createLinearGradient(0, 0, 0, VIEW_H);
        sky.addColorStop(0, rgba(theme === 'night' ? [70, 80, 120] : [70, 40, 50], 1));
        sky.addColorStop(0.55, rgba([0, 0, 0], 1));
        lctx.globalCompositeOperation = 'lighter';
        lctx.fillStyle = sky;
        lctx.fillRect(0, 0, VIEW_W, VIEW_H);
        if (th.moon) paintLight(lctx, th.moon.x, th.moon.y, 60, [255, 255, 255], 0.9);
        if (th.sun) paintLight(lctx, th.sun.x, th.sun.y, 90, [255, 200, 150], 0.7);
        for (const L of lights) {
          paintLight(lctx, L.x + ox, L.y + oy, L.r * 1.5, L.rgb, L.a);
        }
        lctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(lightCanvas, 0, 0);
        ctx.restore();
        ctx.imageSmoothingEnabled = false;
      }
      // Additive glow pass (bloom)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const L of lights) {
        if (L.bloom > 0) paintLight(ctx, L.x + ox, L.y + oy, L.r, L.rgb, L.a * 0.34 * fx.lightBoost * L.bloom);
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // FRAME
    // -------------------------------------------------------------------------
    function render(g) {
      game = g || {};
      level = game.level;
      T = num(game.time, 0);
      W = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      lights = [];
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (!level || !level.tiles) {
        ctx.fillStyle = '#0a0812';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        return;
      }

      const theme = scenery.themes[level.theme] ? level.theme : 'desert';
      const th = scenery.themes[theme];
      const cam = game.camera || {};
      const camX = Math.floor(num(cam.x, 0));
      const camY = Math.floor(num(cam.y, 0));
      const shaking = num(game.shakeTimer, 0) > 0;
      const mag = num(game.shakeMag, 2);
      const shakeX = shaking ? Math.round((Math.random() - 0.5) * mag * 2) : 0;
      const shakeY = shaking ? Math.round((Math.random() - 0.5) * mag * 2) : 0;
      const ox = -camX + shakeX;
      const oy = -camY + shakeY;
      const playing = game.state !== 'title';

      ctx.save();
      drawBackground(th, theme, camX, camY);
      ctx.translate(ox, oy);

      for (const wz of arr(level.windZones)) drawWind(wz);

      const height = num(level.height, level.tiles.length);
      const startTx = Math.max(0, Math.floor(camX / TS) - 1);
      const endTx = Math.min(num(level.width, 0) - 1, Math.ceil((camX + VIEW_W) / TS) + 1);
      const startTy = Math.max(0, Math.floor(camY / TS) - 1);
      const endTy = Math.min(height - 1, Math.ceil((camY + VIEW_H) / TS) + 1);
      for (let ty = startTy; ty <= endTy; ty++) {
        for (let tx = startTx; tx <= endTx; tx++) {
          const ch = getTile(tx, ty);
          if (ch !== '.') drawTile(ch, tx * TS, ty * TS, tx, ty);
        }
      }

      for (const c of arr(level.coops)) drawCoop(c);
      drawGoal();

      for (const s of arr(level.seeds)) {
        if (s.collected) continue;
        const bo = num(s.bobOffset, 0);
        const bob = s.dynamic ? 0 : Math.round(Math.sin(T * 4.5 + bo) * 2);
        const frame = Math.floor(T * 5 + bo) % 2 === 0 ? sprites.seed1 : sprites.seed2;
        ctx.drawImage(frame, Math.round(s.x - 4), Math.round(s.y + bob));
      }
      for (const h of arr(level.hearts)) {
        if (h.collected) continue;
        const bob = Math.round(Math.sin(T * 3.5) * 2);
        ctx.drawImage(sprites.heart, Math.round(h.x - 2), Math.round(h.y + bob));
        addLight(h.x + 6, h.y + 6 + bob, 18, [255, 90, 100], 0.35);
      }
      arr(level.pickups).forEach((pk, i) => {
        if (pk && !pk.collected) drawPickup(pk, i);
      });
      for (const c of arr(level.cages)) if (!c.broken) drawCage(c);

      // Contact shadows
      const enemies = arr(level.enemies);
      for (const e of enemies) {
        if (!e.alive) continue;
        const w = e.type === 'crow' ? 14 : 24;
        drawShadow(e.x + num(e.w, 14) / 2, e.y + num(e.h, 14), w);
      }
      const p = game.player;
      if (p && playing) drawShadow(p.x + num(p.w, 12) / 2, p.y + num(p.h, 13), 18);

      const boss = game.boss;
      if (boss && boss.state !== 'dead') drawShadow(boss.x + num(boss.w, 56) / 2, boss.y + num(boss.h, 36), 60);
      if (boss) drawBoss(boss);

      for (const c of arr(game.corpses)) drawCorpse(c);
      for (const e of enemies) if (e.alive) drawEnemy(e);

      if (p && playing) drawPlayer(p);
      for (const ch of arr(game.chicks)) drawFreedChick(ch);

      drawEventWorld();
      for (const s of arr(game.shots)) drawEggShot(s);
      for (const s of arr(game.enemyShots)) drawEnemyShot(s);
      for (const ex of arr(game.explosions)) drawExplosion(ex);
      for (const pt of arr(game.particles)) drawParticle(pt);

      // Soft ambient light around the hero at night / dusk
      if (p && playing && theme !== 'desert') {
        addLight(p.x + num(p.w, 12) / 2, p.y + 4, theme === 'night' ? 70 : 50, [255, 226, 180], theme === 'night' ? 0.55 : 0.3, 0);
      }
      ctx.restore();

      lightingPass(theme, th, ox, oy);

      const fx = THEME_FX[theme] || THEME_FX.desert;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(vignetteFor(fx.vignette), 0, 0);
      ctx.imageSmoothingEnabled = false;

      for (const ex of game.reduceFx ? [] : arr(game.explosions)) {
        if (num(ex.size, 0) >= 1.2 && num(ex.life, 0) > num(ex.maxLife, 0) - 0.05) {
          ctx.fillStyle = 'rgba(255, 246, 220, 0.25)';
          ctx.fillRect(0, 0, VIEW_W, VIEW_H);
          break;
        }
      }

      // Popups drawn after the lighting so they stay readable
      ctx.save();
      ctx.translate(ox, oy);
      for (const pop of arr(game.popups)) {
        const maxLife = num(pop.maxLife, 0);
        ctx.globalAlpha = maxLife > 0 ? Math.max(0, Math.min(1, (num(pop.life, 1) / maxLife) * 2)) : 1;
        drawOutlinedText(String(pop.text), Math.round(pop.x), Math.round(pop.y), pop.color || '#ffffff', 8);
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      drawCageIndicators(camX, camY);
      drawEventUi();
      drawBossUi();
      drawBanner();
    }

    return { render, icons, sprites, scenery, setQuality, reportFrameTime, getScale: () => SCALE };
  }

  global.GameRenderer = { create };
})(typeof window !== 'undefined' ? window : globalThis);
