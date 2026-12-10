(function (global) {
  'use strict';

  // ===========================================================================
  // CLUCK & DASH — METAL SLUG STYLE RENDERER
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
      const egg = sprites.goldenEgg;
      const bob = Math.round(Math.sin(T * 3) * 2);
      const ex = Math.round(g.x + num(g.w, 16) / 2 - egg.width / 2);
      const ey = Math.round(g.y + num(g.h, 20) - egg.height - 2 + bob);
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
      const set = sprites.chicken[key];
      const spr = set[dirKey];
      const bodyCenter = dir > 0 ? 9 : 15;
      const footX = p.x + num(p.w, 12) / 2;
      const footY = p.y + num(p.h, 13);
      const [sx, sy] = playerScale(p);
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

      const blinkHide = num(p.invulnTimer, 0) > 0 && num(p.dashTimer, 0) <= 0 && Math.floor(T * 18) % 2 === 0;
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

      // Egg blaster muzzle flash
      if (num(p.muzzleTimer, 0) > 0) {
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
      if (game.state === 'playing' && T < 2.4) {
        text = 'MISSION ' + num(game.stage, 1) + ' START!';
        slide = T < 0.3 ? (1 - T / 0.3) * VIEW_W : 0;
        alpha = T > 2 ? (2.4 - T) / 0.4 : 1;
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
      ctx.fillStyle = grad;
      ctx.fillText(text, cx, cy);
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
        ctx.drawImage(lightCanvas, 0, 0);
        ctx.restore();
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
      ctx.setTransform(1, 0, 0, 1, 0, 0);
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

      // Contact shadows
      const enemies = arr(level.enemies);
      for (const e of enemies) {
        if (!e.alive) continue;
        const w = e.type === 'crow' ? 14 : 24;
        drawShadow(e.x + num(e.w, 14) / 2, e.y + num(e.h, 14), w);
      }
      const p = game.player;
      if (p && playing) drawShadow(p.x + num(p.w, 12) / 2, p.y + num(p.h, 13), 18);

      for (const c of arr(game.corpses)) drawCorpse(c);
      for (const e of enemies) if (e.alive) drawEnemy(e);

      if (p && playing) drawPlayer(p);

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
      ctx.drawImage(vignetteFor(fx.vignette), 0, 0);

      for (const ex of arr(game.explosions)) {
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

      drawBanner();
    }

    return { render, icons, sprites, scenery };
  }

  global.GameRenderer = { create };
})(typeof window !== 'undefined' ? window : globalThis);
