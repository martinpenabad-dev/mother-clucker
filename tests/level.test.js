'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/level.js');
const GL = globalThis.GameLevel;
const T = GL.TILE_SIZE;
const SOLID = new Set(['#', 'S', 'W', 'R', 'B', 'M', 'U']);

const COMBOS = [];
for (let i = 0; i < (Number(process.env.LEVEL_FUZZ) || 50); i++) {
  for (let stage = 1; stage <= 6; stage++) {
    COMBOS.push({ seed: GL.stageSeed(1000 + i * 7919, stage), stage });
  }
}

function tileAt(level, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return '#';
  return level.tiles[ty][tx];
}

function rectHitsSolid(level, r) {
  const x0 = Math.floor(r.x / T);
  const x1 = Math.floor((r.x + r.w - 1) / T);
  const y0 = Math.floor(r.y / T);
  const y1 = Math.floor((r.y + r.h - 1) / T);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (SOLID.has(tileAt(level, tx, ty))) return true;
    }
  }
  return false;
}

// ASCII dump for eyeballing: `DUMP=1 node --test tests/level.test.js`
function dumpLevel(level) {
  const grid = level.tiles.map((row) => row.slice());
  const put = (px, py, ch) => {
    const tx = Math.floor(px / T);
    const ty = Math.floor(py / T);
    if (grid[ty] && grid[ty][tx] !== undefined) grid[ty][tx] = ch;
  };
  level.seeds.forEach((s) => put(s.x, s.y, '*'));
  level.hearts.forEach((h) => put(h.x, h.y, 'h'));
  level.coops.forEach((c) => put(c.x, c.y - 1, 'C'));
  level.enemies.forEach((e) => put(e.x + 7, e.y + 7, { beetle: 'b', armored: 'a', crow: 'c', rat: 'r' }[e.type]));
  put(level.spawn.x + 6, level.spawn.y + 6, 'P');
  put(level.goal.x + 8, level.goal.y + 10, 'G');
  for (const wz of level.windZones) {
    for (let y = wz.y; y < wz.y + wz.h; y += T) {
      for (let x = wz.x; x < wz.x + wz.w; x += T) {
        const tx = x / T;
        const ty = y / T;
        if (grid[ty][tx] === '.') grid[ty][tx] = '~';
      }
    }
  }
  const lines = [];
  const chunk = 130;
  for (let s = 0; s < level.width; s += chunk) {
    lines.push(`--- cols ${s}..${Math.min(level.width, s + chunk) - 1}`);
    for (const row of grid) lines.push(row.slice(s, s + chunk).join(''));
  }
  return `seed=${level.seed} stage=${level.stage} theme=${level.theme} width=${level.width} ` +
    `seeds=${level.seeds.length} enemies=${level.enemies.length} boxes=${countTile(level, 'M')}\n` + lines.join('\n');
}

function countTile(level, ch) {
  let n = 0;
  for (const row of level.tiles) for (const c of row) if (c === ch) n++;
  return n;
}

if (process.env.DUMP) {
  for (const stage of [1, 3, 6]) console.log(dumpLevel(GL.createLevel({ seed: Number(process.env.DUMP) || 42, stage })));
}

test('exports', () => {
  assert.equal(GL.TILE_SIZE, 16);
  assert.equal(GL.LEVEL_HEIGHT, 18);
  assert.deepEqual(GL.SKILLS.map((s) => s.id), ['glide', 'peck', 'dash', 'doublejump', 'kick', 'pound']);
  assert.deepEqual(GL.SKILLS.map((s) => s.cost), [8, 10, 12, 14, 16, 18]);
  for (const s of GL.SKILLS) {
    for (const k of ['id', 'name', 'cost', 'keyLabel', 'iconKey', 'description']) assert.ok(s[k] !== undefined, k);
  }
  assert.deepEqual(GL.SUPPLIES.map((s) => [s.id, s.cost, s.iconKey]), [
    ['armor', 6, 'armor'],
    ['heal', 5, 'heart'],
    ['maxhp', 20, 'maxhp'],
  ]);
  assert.deepEqual(GL.ENEMY_TYPES.rat, { hp: 2, speed: 22, score: 200 });
  assert.deepEqual(GL.THEMES, ['desert', 'dusk', 'night']);
  assert.equal(GL.PICKUP_TYPES.length, 7);
  const r1 = GL.mulberry32(5);
  const r2 = GL.mulberry32(5);
  for (let i = 0; i < 10; i++) {
    const v = r1();
    assert.equal(v, r2());
    assert.ok(v >= 0 && v < 1);
  }
  assert.equal(GL.stageSeed(1, 2), GL.stageSeed(1, 2));
  assert.notEqual(GL.stageSeed(1, 2), GL.stageSeed(1, 3));
  assert.ok(Number.isInteger(GL.stageSeed(123, 4)) && GL.stageSeed(123, 4) >= 0);
});

test('createEmptyLevel', () => {
  const L = GL.createEmptyLevel();
  assert.equal(L.width, 60);
  assert.equal(L.height, 18);
  assert.equal(L.tiles.length, 18);
  for (let x = 0; x < 60; x++) {
    for (let y = 14; y < 18; y++) assert.equal(L.tiles[y][x], '#');
  }
  for (let y = 0; y < 18; y++) {
    assert.equal(L.tiles[y][0], '#');
    assert.equal(L.tiles[y][59], '#');
  }
  assert.equal(L.tiles[13][30], '.');
  assert.deepEqual(L.spawn, { x: 48, y: 192 });
  assert.equal(L.goal.x, 57 * 16);
  assert.equal(L.enemies.length, 0);
  assert.equal(L.seeds.length, 0);
  assert.deepEqual(L.pickups, []);
  assert.equal(GL.createEmptyLevel(40).width, 40);
});

test('determinism', () => {
  for (const { seed, stage } of COMBOS.slice(0, 60)) {
    const a = GL.createLevel({ seed, stage });
    const b = GL.createLevel({ seed, stage });
    assert.deepEqual(a, b);
  }
  const a = GL.createLevel({ seed: 7, stage: 1 });
  const b = GL.createLevel({ seed: 8, stage: 1 });
  assert.notDeepEqual(a.tiles, b.tiles);
});

test('generated levels are valid and beatable (300 combos)', () => {
  for (const { seed, stage } of COMBOS) {
    const L = GL.createLevel({ seed, stage });
    const ctx = `seed=${seed} stage=${stage}`;
    const W = L.width;

    // shape
    assert.equal(L.height, 18, ctx);
    assert.equal(L.tileSize, 16, ctx);
    assert.equal(L.seed, seed, ctx);
    assert.equal(L.stage, stage, ctx);
    assert.ok(GL.THEMES.includes(L.theme), ctx);
    assert.ok(GL.VARIANTS.some((v) => v.id === L.variant), ctx);
    assert.equal(L.tiles.length, 18, ctx);
    for (const row of L.tiles) assert.equal(row.length, W, ctx);
    assert.equal(L.walk.length, W, ctx);
    assert.deepEqual(L.pickups, [], ctx);
    const target = Math.round(Math.min(150 + stage * 18, 260) * (GL.isBossStage(stage) ? 0.75 : 1));
    const slack = GL.isBossStage(stage) ? 70 : 45; // the boss arena is wider than the goal plateau
    assert.ok(W >= target && W <= target + slack, `${ctx} width ${W}`);
    assert.equal(!!L.boss, GL.isBossStage(stage), `${ctx} boss presence`);

    // walls
    for (let y = 0; y < 18; y++) {
      assert.equal(L.tiles[y][0], '#', ctx);
      assert.equal(L.tiles[y][W - 1], '#', ctx);
    }

    // walk rules
    let lastRow = null;
    let gap = 0;
    for (let x = 1; x < W - 1; x++) {
      const w = L.walk[x];
      if (w === null) {
        gap++;
        assert.ok(gap <= 4, `${ctx} gap too wide at ${x}`);
        for (let y = 9; y <= 15; y++) assert.ok(!SOLID.has(L.tiles[y][x]), `${ctx} solid in pit at ${x},${y}`);
        assert.equal(L.tiles[16][x], '^', `${ctx} pit spikes ${x}`);
        assert.equal(L.tiles[17][x], 'S', `${ctx} pit floor ${x}`);
        continue;
      }
      assert.ok(Number.isInteger(w) && w >= 9 && w <= 15, `${ctx} walk row ${w} at ${x}`);
      const surf = L.tiles[w][x];
      assert.ok(SOLID.has(surf) || surf === '=', `${ctx} no surface at ${x},${w}`);
      for (let k = 1; k <= 2; k++) {
        assert.ok(!SOLID.has(L.tiles[w - k][x]), `${ctx} no headroom at ${x},${w - k}`);
      }
      assert.ok(lastRow !== null || x === 1, ctx);
      if (lastRow !== null) {
        const rise = lastRow - w;
        const maxRise = gap >= 3 ? 1 : 2;
        assert.ok(rise <= maxRise, `${ctx} rise ${rise} after gap ${gap} at ${x}`);
      }
      lastRow = w;
      gap = 0;
    }
    assert.equal(gap, 0, `${ctx} level ends in gap`);

    // spawn on solid ground
    const sp = { x: L.spawn.x, y: L.spawn.y, w: 12, h: 13 };
    assert.ok(!rectHitsSolid(L, sp), `${ctx} spawn in solid`);
    const scol = Math.floor((sp.x + 6) / T);
    let gyRow = Math.floor((sp.y + sp.h) / T);
    while (gyRow < 18 && !SOLID.has(L.tiles[gyRow][scol])) gyRow++;
    assert.ok(gyRow < 18 && gyRow === L.walk[scol], `${ctx} spawn not above walk ground`);
    assert.ok((gyRow * T) - (sp.y + sp.h) < 40, `${ctx} spawn too high`);

    // goal on pedestal
    const g = L.goal;
    assert.equal(g.w, 16, ctx);
    assert.equal(g.h, 20, ctx);
    assert.equal(g.x % T, 0, ctx);
    const gcol = g.x / T;
    const grow = (g.y + g.h) / T;
    assert.ok(Number.isInteger(grow), `${ctx} goal not tile aligned`);
    assert.equal(L.tiles[grow][gcol], 'S', `${ctx} goal pedestal`);
    assert.equal(L.walk[gcol], grow, `${ctx} pedestal not on route`);
    assert.ok(!rectHitsSolid(L, g), `${ctx} goal in solid`);
    assert.ok(gcol > W - 12, `${ctx} goal near the end`);

    // seeds / hearts
    assert.ok(L.seeds.length >= 40 + 5 * stage, `${ctx} seeds ${L.seeds.length}`);
    for (const s of L.seeds) {
      assert.equal(s.w, 8);
      assert.equal(s.h, 10);
      assert.equal(s.collected, false);
      assert.equal(typeof s.bobOffset, 'number');
      assert.ok(!rectHitsSolid(L, s), `${ctx} seed in solid ${s.x},${s.y}`);
      assert.ok(s.x > 0 && s.x < (W - 1) * T && s.y >= 0, ctx);
    }
    for (const h of L.hearts) {
      assert.equal(h.w, 12);
      assert.equal(h.h, 11);
      assert.ok(!rectHitsSolid(L, h), `${ctx} heart in solid`);
    }

    // coops
    assert.ok(L.coops.length >= 2, ctx);
    assert.ok(L.coops[0].x / T <= 8, `${ctx} first coop near start`);
    for (const c of L.coops) {
      assert.equal(c.w, 24);
      assert.equal(c.h, 22);
      const ty = c.y / T;
      for (let tx = Math.floor(c.x / T); tx <= Math.floor((c.x + c.w - 1) / T); tx++) {
        assert.ok(SOLID.has(L.tiles[ty][tx]), `${ctx} coop floating`);
      }
      assert.ok(!rectHitsSolid(L, { x: c.x, y: c.y - c.h, w: c.w, h: c.h }), `${ctx} coop in solid`);
    }

    // mystery boxes
    assert.ok(countTile(L, 'M') >= 3, `${ctx} boxes`);

    // enemies
    for (const e of L.enemies) {
      const ectx = `${ctx} enemy ${e.type}@${e.x},${e.y}`;
      assert.ok(GL.ENEMY_TYPES[e.type], ectx);
      for (const k of ['x', 'y', 'vx', 'dir', 'speed', 'minX', 'maxX', 'baseY', 'hp', 'maxHp', 'phase', 'fireCooldown']) {
        assert.equal(typeof e[k], 'number', `${ectx} ${k}`);
      }
      assert.equal(e.w, 14);
      assert.equal(e.h, 14);
      assert.equal(e.alive, true);
      assert.equal(e.hurtTimer, 0);
      assert.equal(e.aimTimer, 0);
      assert.equal(e.state, 'patrol');
      assert.equal(e.stateTimer, 0);
      assert.equal(e.muzzle, 0);
      assert.equal(e.hp, GL.ENEMY_TYPES[e.type].hp);
      assert.equal(e.maxHp, e.hp);
      assert.ok(e.fireCooldown >= 1 && e.fireCooldown <= 2.5, ectx);
      assert.equal(e.vx, e.dir * e.speed, ectx);
      assert.ok(e.minX < e.maxX && e.x >= e.minX && e.x <= e.maxX, ectx);
      assert.ok(e.minX >= T && e.maxX + e.w <= (W - 1) * T, ectx);
      assert.equal(e.y, e.baseY, ectx);
      assert.ok(e.minX > 12 * T, `${ectx} too close to spawn`);
      for (let px = e.minX; px <= e.maxX; px++) {
        assert.ok(!rectHitsSolid(L, { x: px, y: e.y, w: e.w, h: e.h }), `${ectx} overlaps solid at ${px}`);
      }
      if (e.type !== 'crow') {
        const row = (e.y + 14) / T;
        assert.ok(Number.isInteger(row), ectx);
        for (let px = e.minX; px < e.maxX + e.w; px++) {
          assert.ok(SOLID.has(L.tiles[row][Math.floor(px / T)]), `${ectx} unsupported at ${px}`);
        }
      } else {
        const col = Math.floor((e.minX + e.maxX) / 2 / T);
        let ground = 0;
        while (ground < 18 && !SOLID.has(L.tiles[ground][col]) && L.tiles[ground][col] !== '=' ) ground++;
        assert.ok(e.y / T >= 1, ectx);
      }
    }

    // chick cages: sitting on something standable, never inside solid
    const routeCages = L.cages.filter((c) => c.spot === 'route').length;
    assert.ok(routeCages >= (GL.getVariant(L.variant).minCages || 2), `${ctx} route cages ${routeCages}`);
    assert.ok(L.cages.filter((c) => c.spot === 'secret').length <= 1, `${ctx} too many secret cages`);
    for (const c of L.cages) {
      assert.ok(!rectHitsSolid(L, c), `${ctx} cage in solid`);
      const below = tileAt(L, Math.floor((c.x + 7) / T), Math.floor((c.y + c.h) / T));
      assert.ok(SOLID.has(below) || below === '=', `${ctx} cage floating`);
      assert.equal(c.hp, 2);
    }

    // ambushes: flat floor, open shutter columns, wave enemies supported inside
    assert.ok(L.ambushes.length >= 1, `${ctx} ambush count`);
    for (const A of L.ambushes) {
      for (let tx = A.x0; tx <= A.x1; tx++) assert.equal(L.walk[tx], A.row, `${ctx} ambush floor ${tx}`);
      for (const wc of [A.x0, A.x1]) {
        for (let y = A.row - 6; y < A.row; y++) assert.equal(L.tiles[y][wc], '.', `${ctx} shutter blocked`);
      }
      assert.ok(A.waves.length >= 1);
      for (const wave of A.waves) {
        assert.ok(wave.length >= 2);
        for (const e of wave) {
          assert.ok(e.minX > A.x0 * T && e.maxX + e.w < A.x1 * T, `${ctx} wave enemy outside ambush`);
          if (e.type !== 'crow') assert.equal(e.y + 14, A.row * T);
        }
      }
      for (const e of L.enemies) assert.ok(e.maxX + e.w <= A.x0 * T || e.minX >= (A.x1 + 1) * T, `${ctx} static enemy in ambush`);
    }

    // wind zones within level
    for (const wz of L.windZones) {
      assert.ok(wz.x >= T && wz.x + wz.w <= (W - 1) * T && wz.y >= 0 && wz.y + wz.h <= 18 * T, ctx);
    }
  }
});

test('difficulty scales with stage', () => {
  let e1 = 0;
  let e6 = 0;
  let tough1 = 0;
  let tough6 = 0;
  let wide = 0;
  for (let i = 0; i < 30; i++) {
    const a = GL.createLevel({ seed: i * 31 + 5, stage: 1 });
    const b = GL.createLevel({ seed: i * 31 + 5, stage: 6 });
    e1 += a.enemies.length;
    e6 += b.enemies.length;
    tough1 += a.enemies.filter((e) => e.type === 'rat' || e.type === 'armored').length;
    tough6 += b.enemies.filter((e) => e.type === 'rat' || e.type === 'armored').length;
    let gap = 0;
    for (const w of b.walk.slice(1, -1)) {
      gap = w === null ? gap + 1 : 0;
      if (gap === 4) wide++;
    }
  }
  assert.ok(e6 > e1 * 1.3, `enemies ${e1} -> ${e6}`);
  assert.ok(tough6 > tough1 * 2, `tough ${tough1} -> ${tough6}`);
  assert.ok(tough1 > 0, 'rats/armored can appear at stage 1');
  assert.ok(wide > 0, 'later stages contain 4-wide gaps');
});

test('levels have variety', () => {
  const sigs = new Set();
  for (let i = 0; i < 20; i++) {
    const L = GL.createLevel({ seed: i + 1, stage: 2 });
    sigs.add(L.walk.join(','));
    assert.ok(countTile(L, 'W') + countTile(L, 'R') + countTile(L, 'B') + countTile(L, '=') > 0);
  }
  assert.equal(sigs.size, 20);
});

module.exports = { dumpLevel };

test('every 3rd mission ends in a sealed one-screen boss arena', () => {
  assert.equal(GL.BOSS_EVERY, 3);
  for (let seed = 1; seed <= 60; seed++) {
    for (const stage of [3, 6, 9, 12]) {
      const L = GL.createLevel({ seed: seed * 7919, stage });
      const B = L.boss;
      const ctx = `seed=${seed * 7919} stage=${stage}`;
      assert.ok(B, ctx);
      assert.equal(B.maxHp, GL.bossHp(stage), ctx);
      assert.equal(B.hp, B.maxHp, ctx);
      assert.ok(GL.bossHp(stage) > GL.bossHp(stage - 3) || stage === 3, `${ctx} hp scales`);
      // Arena is exactly one screen wide and ends in the right wall.
      assert.equal(B.arenaW, 480, ctx);
      assert.equal(B.arenaX + B.arenaW, L.width * 16, ctx);
      const gr = B.groundRow;
      for (let tx = B.gateTx; tx < L.width - 1; tx++) {
        assert.ok('#S'.includes(L.tiles[gr][tx]), `${ctx} arena floor at ${tx}`);
      }
      // Gate column is open until the engine seals it.
      for (let y = gr - 5; y < gr; y++) assert.equal(L.tiles[y][B.gateTx], '.', `${ctx} gate open`);
      // Boss stands on the floor inside its patrol range, which avoids the egg pedestal.
      assert.equal(B.y + B.h, gr * 16, ctx);
      assert.ok(B.minX >= B.arenaX + 32 && B.maxX + B.w <= L.goal.x, ctx);
      assert.ok(B.x >= B.minX && B.x <= B.maxX, ctx);
      // No regular enemies spawn inside the arena.
      for (const e of L.enemies) assert.ok(e.maxX + e.w <= B.arenaX, `${ctx} enemy inside arena`);
      // Egg pedestal is inside the arena.
      assert.ok(L.goal.x > B.arenaX && L.goal.x < B.arenaX + B.arenaW, ctx);
    }
  }
  for (const stage of [1, 2, 4, 5, 7]) assert.equal(GL.createLevel({ seed: 5, stage }).boss, null);
});

test('missions roll variants and themes without immediate repeats', () => {
  assert.deepEqual(GL.pickMission(123, 1, null, null), { variant: 'frontline', theme: 'desert' });
  const seen = new Set();
  for (let seed = 1; seed < 200; seed++) {
    let prev = GL.pickMission(seed, 1);
    for (let stage = 2; stage < 10; stage++) {
      const m = GL.pickMission(seed * 31, stage, prev.variant, prev.theme);
      assert.notEqual(m.variant, prev.variant);
      assert.notEqual(m.theme, prev.theme);
      seen.add(m.variant);
      prev = m;
    }
  }
  assert.equal(seen.size, GL.VARIANTS.length, 'every variant shows up');
  // Variants really change the level makeup.
  let crowsA = 0, crowsB = 0, cages = 0, amb = 0;
  for (let i = 0; i < 20; i++) {
    crowsA += GL.createLevel({ seed: i + 9, stage: 4, variant: 'frontline' }).enemies.filter((e) => e.type === 'crow').length;
    crowsB += GL.createLevel({ seed: i + 9, stage: 4, variant: 'crows' }).enemies.filter((e) => e.type === 'crow').length;
    cages += GL.createLevel({ seed: i + 9, stage: 4, variant: 'rescue' }).cages.length;
    amb += GL.createLevel({ seed: i + 9, stage: 4, variant: 'ambush' }).ambushes.length;
  }
  assert.ok(crowsB > crowsA * 2, `crows ${crowsA} -> ${crowsB}`);
  assert.ok(cages >= 20 * 5);
  assert.ok(amb >= 20 * 2.5, `ambushes ${amb}`);
});
