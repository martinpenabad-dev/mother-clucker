(function (global) {
  'use strict';

  // =====================================================================
  // Cluck & Dash v2 — seeded procedural level generator
  // Deterministic for (seed, stage). Node-safe (no DOM access).
  // =====================================================================

  const TILE_SIZE = 16;
  const LEVEL_HEIGHT = 18;

  const SKILLS = [
    {
      id: 'glide',
      name: 'Feather Glide',
      cost: 8,
      keyLabel: 'Hold Jump in Air',
      iconKey: 'glide',
      description: 'Pop the wings and drift over chasms. Ride wind updrafts up to hidden sky bridges.',
    },
    {
      id: 'peck',
      name: 'Beak Peck',
      cost: 10,
      keyLabel: 'J / Z',
      iconKey: 'peck',
      description: 'Close-quarters beak strike. Splinters wooden crates and pecks soldiers point-blank.',
    },
    {
      id: 'dash',
      name: 'Combat Dash',
      cost: 12,
      keyLabel: 'Shift',
      iconKey: 'dash',
      description: 'Burst forward through enemy fire. Brief invulnerability, maximum attitude.',
    },
    {
      id: 'doublejump',
      name: 'Double Flap',
      cost: 14,
      keyLabel: 'Jump in Air',
      iconKey: 'doublejump',
      description: 'One extra flap mid-air. Reach higher ledges and save botched jumps.',
    },
    {
      id: 'kick',
      name: 'Talon Kick',
      cost: 16,
      keyLabel: 'K / X',
      iconKey: 'kick',
      description: 'Heavy flying kick. Cracks concrete bunkers open and launches armored crabs.',
    },
    {
      id: 'pound',
      name: 'Ground Pound',
      cost: 18,
      keyLabel: 'Down in Air',
      iconKey: 'pound',
      description: 'Dive-bomb straight down. Crushes armor, smashes blocks and rattles the ground.',
    },
  ];

  const SUPPLIES = [
    { id: 'armor', name: 'Armor Plate', cost: 6, iconKey: 'armor', description: 'Strap on a steel plate. Absorbs one hit (max 3).' },
    { id: 'heal', name: 'Field Ration', cost: 5, iconKey: 'heart', description: 'Hot corn rations. Restores 1 heart.' },
    { id: 'maxhp', name: 'Heart Container', cost: 20, iconKey: 'maxhp', description: '+1 max heart and heals 1 (max 5).' },
  ];

  const ENEMY_TYPES = {
    beetle: { hp: 2, speed: 30, score: 100 },
    armored: { hp: 3, speed: 26, score: 250 },
    crow: { hp: 1, speed: 42, score: 150 },
    rat: { hp: 2, speed: 22, score: 200 },
  };

  const PICKUP_TYPES = ['armor', 'heart', 'hmg', 'spread', 'shield', 'magnet', 'seeds'];
  const THEMES = ['desert', 'dusk', 'night'];

  // A boss guards the Golden Egg on every BOSS_EVERY-th mission.
  const BOSS_EVERY = 3;
  const BOSS_ARENA_COLS = 30; // gate + 28 interior + right wall = exactly one screen wide
  function isBossStage(stage) {
    return stage > 0 && stage % BOSS_EVERY === 0;
  }
  function bossHp(stage) {
    const n = Math.max(1, Math.floor(stage / BOSS_EVERY));
    return 40 + 20 * (n - 1);
  }

  const SOLID = { '#': 1, S: 1, W: 1, R: 1, B: 1, M: 1, U: 1 };
  function isSolid(ch) {
    return SOLID[ch] === 1;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function stageSeed(runSeed, stage) {
    let h = ((runSeed >>> 0) ^ Math.imul((stage | 0) + 1, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  // Max rise (tiles upward) allowed after a gap of `gap` empty columns.
  function allowedRise(gap) {
    if (gap <= 2) return 2;
    if (gap === 3) return 1;
    return 0; // gap 4: keep it level (contract allows 1, we are kinder)
  }

  // ---------------------------------------------------------------------
  // Shared level builder (used by procedural + empty test arena)
  // ---------------------------------------------------------------------
  function makeBuilder(maxWidth) {
    const H = LEVEL_HEIGHT;
    const tiles = Array.from({ length: H }, () => Array(maxWidth).fill('.'));
    const walk = Array(maxWidth).fill(null);
    const seeds = [];
    const hearts = [];
    const enemies = [];
    const windZones = [];
    const coops = [];
    const occupied = new Set();

    const b = {
      tiles,
      walk,
      seeds,
      hearts,
      enemies,
      windZones,
      coops,
      boxCount: 0,
      get(tx, ty) {
        if (tx < 0 || tx >= maxWidth || ty < 0 || ty >= H) return '#';
        return tiles[ty][tx];
      },
      set(tx, ty, ch) {
        if (tx >= 0 && tx < maxWidth && ty >= 0 && ty < H) tiles[ty][tx] = ch;
      },
      solid(tx, ty) {
        return isSolid(b.get(tx, ty));
      },
      ground(x, gy, mat) {
        mat = mat || '#';
        for (let y = 0; y < H; y++) tiles[y][x] = y < gy ? '.' : mat;
        walk[x] = gy;
      },
      wall(x) {
        for (let y = 0; y < H; y++) tiles[y][x] = '#';
        walk[x] = null;
      },
      pit(x) {
        for (let y = 0; y < H; y++) tiles[y][x] = '.';
        tiles[16][x] = '^';
        tiles[17][x] = 'S';
        walk[x] = null;
      },
      plat(x, row) {
        b.pit(x);
        tiles[row][x] = '=';
        walk[x] = row;
      },
      free(tx, ty) {
        return tx > 0 && ty >= 0 && ty < H && b.get(tx, ty) === '.' && !occupied.has(tx + ',' + ty);
      },
      addSeed(tx, ty) {
        if (!b.free(tx, ty)) return false;
        occupied.add(tx + ',' + ty);
        seeds.push({
          x: tx * TILE_SIZE + 4,
          y: ty * TILE_SIZE + 3,
          w: 8,
          h: 10,
          collected: false,
          bobOffset: (tx * 0.7 + ty) % (Math.PI * 2),
        });
        return true;
      },
      addHeart(tx, ty) {
        if (!b.free(tx, ty)) return false;
        occupied.add(tx + ',' + ty);
        hearts.push({ x: tx * TILE_SIZE + 2, y: ty * TILE_SIZE + 2, w: 12, h: 11, collected: false });
        return true;
      },
      addBox(tx, ty) {
        if (ty < 1 || !b.free(tx, ty)) return false;
        occupied.add(tx + ',' + ty);
        tiles[ty][tx] = 'M';
        b.boxCount++;
        return true;
      },
      addCoop(tx, gy) {
        coops.push({ x: tx * TILE_SIZE, y: gy * TILE_SIZE, w: 24, h: 22 });
      },
      addWind(tx, tw, rowTop, rowBottom) {
        windZones.push({
          x: tx * TILE_SIZE,
          y: rowTop * TILE_SIZE,
          w: tw * TILE_SIZE,
          h: (rowBottom - rowTop + 1) * TILE_SIZE,
        });
      },
    };
    return b;
  }

  function finalize(b, width, extra) {
    const tiles = b.tiles.map((row) => row.slice(0, width));
    return Object.assign(
      {
        width,
        height: LEVEL_HEIGHT,
        tileSize: TILE_SIZE,
        tiles,
        walk: b.walk.slice(0, width),
        seeds: b.seeds,
        hearts: b.hearts,
        pickups: [],
        enemies: b.enemies,
        windZones: b.windZones,
        coops: b.coops,
      },
      extra
    );
  }

  // ---------------------------------------------------------------------
  // Procedural level
  // ---------------------------------------------------------------------
  function createLevel(opts) {
    opts = opts || {};
    const seed = (opts.seed === undefined || opts.seed === null ? 1 : opts.seed) >>> 0;
    const stage = Math.max(1, Math.floor(opts.stage || 1));
    const rng = mulberry32((seed ^ Math.imul(stage, 0x27d4eb2d) ^ 0x5bd1e995) >>> 0);
    const bossStage = isBossStage(stage);
    // Boss missions are a bit shorter: the arena is the climax.
    const targetLen = Math.round(Math.min(150 + stage * 18, 260) * (bossStage ? 0.75 : 1));
    const MAXW = targetLen + 80;
    const b = makeBuilder(MAXW);
    const { tiles, walk } = b;

    const ri = (a, c) => a + Math.floor(rng() * (c - a + 1));
    const chance = (p) => rng() < p;
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const clampRow = (r) => Math.max(10, Math.min(14, r));
    const MAX_BOXES = 8;

    const diff = Math.min(stage - 1, 7); // 0..7 difficulty steps
    const speedMul = Math.min(1 + 0.05 * diff, 1.3);

    // ---------------- enemies ----------------
    function makeEnemy(type, px, py, minX, maxX, baseY) {
      const def = ENEMY_TYPES[type];
      const speed = Math.round(def.speed * speedMul);
      const dir = chance(0.5) ? 1 : -1;
      return {
        type,
        x: px,
        y: py,
        w: 14,
        h: 14,
        vx: dir * speed,
        dir,
        speed,
        minX,
        maxX,
        baseY,
        hp: def.hp,
        maxHp: def.hp,
        alive: true,
        hurtTimer: 0,
        phase: rng() * Math.PI * 2,
        fireCooldown: 1 + rng() * 1.5,
        aimTimer: 0,
        state: 'patrol',
        stateTimer: 0,
        muzzle: 0,
      };
    }

    function groundType() {
      const r = rng();
      const pRat = Math.min(0.1 + 0.06 * diff, 0.38);
      const pArm = Math.min(0.07 + 0.05 * diff, 0.3);
      if (r < pRat) return 'rat';
      if (r < pRat + pArm) return 'armored';
      return 'beetle';
    }

    // Ground enemy patrolling columns a..c standing on row `row`.
    function groundEnemy(type, a, c, row) {
      if (c - a < 1) return false;
      for (let x = a; x <= c; x++) {
        if (walk[x] !== row || !b.solid(x, row) || b.solid(x, row - 1)) return false;
      }
      const minX = a * TILE_SIZE;
      const maxX = c * TILE_SIZE + 2;
      const px = Math.round(minX + rng() * (maxX - minX));
      const py = row * TILE_SIZE - 14;
      b.enemies.push(makeEnemy(type, px, py, minX, maxX, py));
      return true;
    }

    function crow(a, c, groundRow) {
      if (c - a < 2) return false;
      const row = groundRow - ri(5, 7);
      if (row < 1) return false;
      for (let x = a; x <= c + 1; x++) if (b.solid(x, row)) return false;
      const minX = a * TILE_SIZE;
      const maxX = c * TILE_SIZE;
      const py = row * TILE_SIZE;
      b.enemies.push(makeEnemy('crow', Math.round(minX + rng() * (maxX - minX)), py, minX, maxX, py));
      return true;
    }

    // ---------------- items ----------------
    function seedArc(x1, x2, baseRow, height) {
      const span = Math.max(1, x2 - x1);
      for (let x = x1; x <= x2; x++) {
        const t = (x - x1) / span;
        b.addSeed(x, baseRow - Math.round(height * 4 * t * (1 - t)));
      }
    }
    function seedLine(x1, x2, row, step) {
      for (let x = x1; x <= x2; x += step || 1) b.addSeed(x, row);
    }
    function box(tx, ty) {
      if (b.boxCount >= MAX_BOXES) return false;
      return b.addBox(tx, ty);
    }
    const heartChance = Math.max(0.03, 0.14 - 0.02 * diff);

    // ---------------- segments ----------------
    let x = 0;
    let gy = ri(12, 14);

    function segStart() {
      b.wall(0);
      for (x = 1; x <= 10; x++) b.ground(x, gy);
      b.addCoop(6, gy);
      seedLine(8, 10, gy - 1);
      x = 11;
    }

    function segFlat(noEnemy) {
      // gentle undulation so long runs don't feel like a ruler
      if (!noEnemy && chance(0.4)) gy = clampRow(gy + (gy <= 11 ? 1 : gy >= 14 ? -1 : pick([-1, 1])));
      const len = ri(5, 9);
      const a = x;
      for (let i = 0; i < len; i++) b.ground(x++, gy);
      const z = a + len - 1;
      if (chance(0.6)) seedArc(a + 1, z - 1, gy - 2, 1);
      else seedLine(a + 1, z - 1, gy - 1, 2);
      if (len >= 6 && chance(0.5)) {
        const bx = ri(a + 2, z - 2);
        box(bx, gy - 4);
        if (chance(0.25) && bx + 1 <= z - 1) box(bx + 1, gy - 4);
      }
      if (!noEnemy) {
        if (chance(0.3 + 0.07 * diff)) groundEnemy(groundType(), a + 1, z - 1, gy);
        if (stage >= 2 && chance(0.08 + 0.04 * diff)) crow(a, z, gy);
      }
      if (chance(heartChance)) b.addHeart(z - 1, gy - 1);
    }

    function segStep() {
      let d = pick([-2, -1, 1, 2]); // negative = up
      if ((gy <= 11 && d < 0) || (gy >= 14 && d > 0)) d = -d;
      let ng = clampRow(gy + d);
      if (ng === gy) ng = clampRow(gy - d);
      b.ground(x++, gy);
      if (ng === gy - 2 && chance(0.5)) {
        b.ground(x++, gy - 1); // stair
      }
      const a = x;
      const len = ri(3, 5);
      for (let i = 0; i < len; i++) b.ground(x++, ng);
      seedLine(a, a + 1, ng - 2);
      if (ng > gy && chance(0.3 + 0.05 * diff) && len >= 4) groundEnemy(groundType(), a + 1, a + len - 1, ng);
      gy = ng;
    }

    function segPit() {
      for (let i = 0; i < 2; i++) b.ground(x++, gy);
      const maxGap = stage >= 3 ? 4 : 3;
      let gap = ri(2, maxGap);
      if (gap === 4 && chance(0.5)) gap = 3;
      const rise = allowedRise(gap);
      let ng = clampRow(gy - ri(-2, rise));
      if (gy - ng > rise) ng = gy - rise;
      const p0 = x;
      for (let i = 0; i < gap; i++) b.pit(x++);
      const a = x;
      for (let i = 0; i < 3; i++) b.ground(x++, ng);
      const top = Math.min(gy, ng);
      seedArc(p0 - 1, a, top - 2, 1);
      if (chance(0.3)) b.addSeed(a + 2, ng - 1);
      gy = ng;
    }

    function segBridge() {
      for (let i = 0; i < 2; i++) b.ground(x++, gy);
      const start = x;
      let row = gy;
      const rows = [gy];
      const n = ri(2, 3) + (stage >= 4 && chance(0.4) ? 1 : 0);
      let firstGap = 0;
      for (let i = 0; i < n; i++) {
        const gap = ri(2, 3);
        if (i === 0) firstGap = gap;
        for (let k = 0; k < gap; k++) b.pit(x++);
        let nr = clampRow(row + pick([-1, 0, 0, 1]));
        if (row - nr > allowedRise(gap)) nr = row - allowedRise(gap);
        const w = ri(2, 3);
        const pa = x;
        for (let k = 0; k < w; k++) b.plat(x++, nr);
        b.addSeed(pa + (w >> 1), nr - 1);
        rows.push(nr);
        row = nr;
      }
      const gap = ri(2, 3);
      for (let k = 0; k < gap; k++) b.pit(x++);
      let ng = clampRow(row + ri(-1, 1));
      if (row - ng > allowedRise(gap)) ng = row - allowedRise(gap);
      const landing = x;
      for (let k = 0; k < 3; k++) b.ground(x++, ng);
      rows.push(ng);
      const minRow = Math.min.apply(null, rows);

      // Glide-only bonus: wind updraft + high sky bridge
      if (chance(0.55)) {
        const skyRow = minRow - 5;
        const wx = start;
        const sx = wx + 2;
        const ex = Math.min(sx + ri(3, 5), landing - 1);
        if (skyRow >= 3 && ex - sx >= 2 && firstGap >= 2) {
          b.addWind(wx, 2, skyRow - 2, 15);
          for (let k = sx; k <= ex; k++) b.set(k, skyRow, '=');
          seedLine(sx, ex, skyRow - 1);
          const mx = sx + ((ex - sx) >> 1);
          if (!(skyRow - 4 >= 1 && box(mx, skyRow - 4))) b.addHeart(mx, skyRow - 2);
        }
      }
      if (stage >= 2 && chance(0.15 + 0.05 * diff)) crow(start, landing - 1, minRow);
      gy = ng;
    }

    function segCrate() {
      let h = ri(1, 2);
      h = Math.min(h, gy - 9);
      const lead = ri(2, 3);
      for (let i = 0; i < lead; i++) b.ground(x++, gy);
      const wcols = chance(0.3) ? 2 : 1;
      const wa = x;
      for (let i = 0; i < wcols; i++) {
        b.ground(x, gy);
        for (let k = 1; k <= h; k++) b.set(x, gy - k, 'W');
        walk[x] = gy - h;
        x++;
      }
      const ta = x;
      const tail = ri(2, 4);
      for (let i = 0; i < tail; i++) b.ground(x++, gy);
      seedLine(wa, wa + wcols - 1, gy - h - 2);
      b.addSeed(ta, gy - 1);
      if (tail >= 3 && chance(0.25 + 0.05 * diff)) groundEnemy(groundType(), ta, ta + tail - 1, gy);
    }

    function segBunker() {
      b.ground(x++, gy);
      gy = Math.max(gy, 12);
      b.ground(x++, gy);
      const s = x; // step column
      b.ground(s, gy);
      b.set(s, gy - 1, 'S');
      walk[s] = gy - 1;
      x++;
      const ba = x; // bunker columns ba..ba+4
      for (let k = 0; k < 5; k++) {
        b.ground(x, gy, '#');
        b.set(x, gy - 3, 'S');
        walk[x] = gy - 3;
        x++;
      }
      b.set(ba, gy - 2, 'S');
      b.set(ba, gy - 1, 'S');
      b.set(ba + 4, gy - 2, 'R');
      b.set(ba + 4, gy - 1, 'R');
      // treasure inside
      b.addSeed(ba + 1, gy - 1);
      b.addSeed(ba + 3, gy - 1);
      if (chance(0.55)) b.addHeart(ba + 2, gy - 1);
      else b.addSeed(ba + 2, gy - 1);
      if (chance(0.5)) box(ba + 2, gy - 2);
      // roof goodies
      seedArc(ba, ba + 4, gy - 4, 1);
      for (let i = 0; i < 3; i++) b.ground(x++, gy);
      if (stage >= 2 && chance(0.2 + 0.06 * diff)) groundEnemy(chance(0.6) ? 'rat' : groundType(), ba, ba + 4, gy - 3);
    }

    function segBounce() {
      const a = x;
      for (let i = 0; i < 8; i++) b.ground(x++, gy);
      b.set(a + 2, gy - 1, 'B');
      walk[a + 2] = gy - 1;
      const br = gy - 6;
      for (let k = a + 2; k <= a + 6; k++) b.set(k, br, '=');
      seedLine(a + 3, a + 6, br - 1);
      if (!(br - 4 >= 1 && box(a + 4, br - 4))) b.addHeart(a + 4, br - 2);
      if (chance(0.3)) b.addHeart(a + 6, br - 2);
      b.addSeed(a + 5, gy - 1);
      if (chance(0.25 + 0.05 * diff)) groundEnemy(groundType(), a + 4, a + 7, gy);
    }

    function segArena() {
      const len = ri(12, 16);
      const a = x;
      for (let i = 0; i < len; i++) b.ground(x++, gy);
      const z = a + len - 1;
      b.set(a + 1, gy - 1, 'S');
      walk[a + 1] = gy - 1;
      b.set(z - 1, gy - 1, 'S');
      walk[z - 1] = gy - 1;
      const lo = a + 2;
      const hi = z - 2;
      const n = ri(2, 3) + (stage >= 4 ? 1 : 0) + (stage >= 7 ? 1 : 0);
      for (let i = 0; i < n; i++) groundEnemy(i === 0 && stage >= 3 ? pick(['rat', 'armored']) : groundType(), lo, hi, gy);
      if (stage >= 2 && chance(0.3 + 0.05 * diff)) crow(a, z, gy);
      seedLine(lo + 1, hi - 1, gy - 2, 2);
      if (chance(0.6)) box(a + (len >> 1), gy - 4);
      if (chance(heartChance * 2)) b.addHeart(hi, gy - 1);
    }

    function segCoop() {
      const a = x;
      for (let i = 0; i < 8; i++) b.ground(x++, gy);
      b.addCoop(a + 3, gy);
      b.addSeed(a + 1, gy - 1);
      b.addSeed(a + 6, gy - 1);
      if (chance(Math.max(0.15, 0.5 - 0.06 * diff))) b.addHeart(a + 6, gy - 2);
    }

    function segGoal() {
      for (let i = 0; i < 2; i++) b.ground(x++, gy);
      const ng = Math.max(10, gy - ri(0, 2));
      const a = x;
      for (let i = 0; i < 9; i++) b.ground(x++, ng, 'S');
      const px = a + 6;
      b.set(px, ng - 1, 'S');
      walk[px] = ng - 1;
      seedArc(a, a + 5, ng - 2, 1);
      b.wall(x);
      gy = ng;
      return {
        goal: { x: px * TILE_SIZE, y: (ng - 1) * TILE_SIZE - 20, w: 16, h: 20 },
        width: x + 1,
      };
    }

    // Boss arena: flat stone floor exactly one screen wide. The engine seals the
    // gate column behind the player and locks the camera while the fight lasts.
    function segBossArena() {
      const ag = 13;
      for (let i = 0; i < 4; i++) b.ground(x++, ag);
      const gate = x;
      b.ground(x++, ag);
      const a = x;
      for (let i = 0; i < BOSS_ARENA_COLS - 2; i++) b.ground(x++, ag, 'S');
      const ped = a + 25;
      b.set(ped, ag - 1, 'S');
      walk[ped] = ag - 1;
      b.wall(x);
      gy = ag;
      const hp = bossHp(stage);
      const bw = 56;
      const bh = 36;
      return {
        goal: { x: ped * TILE_SIZE, y: (ag - 1) * TILE_SIZE - 20, w: 16, h: 20 },
        width: x + 1,
        boss: {
          type: 'tank',
          name: 'BIG CHEESE',
          number: Math.floor(stage / BOSS_EVERY),
          x: (a + 17) * TILE_SIZE,
          y: ag * TILE_SIZE - bh,
          w: bw,
          h: bh,
          minX: (a + 1) * TILE_SIZE,
          maxX: (a + 24) * TILE_SIZE - bw,
          arenaX: gate * TILE_SIZE,
          arenaW: BOSS_ARENA_COLS * TILE_SIZE,
          gateTx: gate,
          groundRow: ag,
          hp,
          maxHp: hp,
        },
      };
    }

    // ---------------- assemble ----------------
    segStart();
    segFlat(true);
    const weights = {
      flat: 3,
      step: 2,
      pit: 2 + 0.3 * diff,
      bridge: 1.4 + 0.2 * diff,
      crate: 1.2,
      bunker: 1,
      bounce: 0.9,
      arena: 0.8 + 0.15 * diff,
    };
    const fns = { flat: segFlat, step: segStep, pit: segPit, bridge: segBridge, crate: segCrate, bunker: segBunker, bounce: segBounce, arena: segArena };
    let last = 'flat';
    let midCoop = false;
    while (x < targetLen - 12) {
      if (!midCoop && x >= targetLen * 0.45) {
        segCoop();
        midCoop = true;
        last = 'coop';
        continue;
      }
      let total = 0;
      const opts2 = [];
      for (const k in weights) {
        if (k === last && k !== 'flat') continue;
        opts2.push(k);
        total += weights[k];
      }
      let r = rng() * total;
      let choice = opts2[opts2.length - 1];
      for (const k of opts2) {
        r -= weights[k];
        if (r < 0) {
          choice = k;
          break;
        }
      }
      fns[choice]();
      last = choice;
    }
    if (!midCoop) segCoop();
    const end = bossStage ? segBossArena() : segGoal();
    const width = end.width;

    // ---------------- top-ups ----------------
    // Mystery boxes: at least 4, on flat stretches 4 rows above ground.
    if (b.boxCount < 4) {
      const cands = [];
      for (let c = 14; c < width - 12; c++) {
        const w = walk[c];
        if (w === null || walk[c - 1] !== w || walk[c + 1] !== w) continue;
        let ok = b.free(c, w - 4);
        for (let k = 1; k <= 3; k++) if (b.get(c, w - k) !== '.') ok = false;
        if (ok) cands.push(c);
      }
      const need = 4 - b.boxCount;
      for (let i = 0; i < need && cands.length; i++) {
        const idx = Math.floor(((i + 0.5) / need) * cands.length);
        const c = cands[Math.min(idx, cands.length - 1)];
        b.addBox(c, walk[c] - 4);
      }
    }

    // Seeds: at least 40 + 5*stage.
    const target = 40 + 5 * stage;
    for (const rowOff of [2, 1, 3]) {
      if (b.seeds.length >= target) break;
      const cands = [];
      for (let c = 5; c < width - 1; c++) {
        const w = walk[c];
        if (w !== null && b.free(c, w - rowOff)) cands.push(c);
      }
      let need = target - b.seeds.length;
      const stride = Math.max(1, Math.floor(cands.length / need));
      for (let i = 0; i < cands.length && need > 0; i += stride) {
        if (b.addSeed(cands[i], walk[cands[i]] - rowOff)) need--;
      }
      for (let i = 0; i < cands.length && need > 0; i++) {
        if (b.addSeed(cands[i], walk[cands[i]] - rowOff)) need--;
      }
    }

    // Spawn: col 3, standing area above the start ground.
    const startRow = walk[3];
    return finalize(b, width, {
      seed,
      stage,
      theme: THEMES[(stage - 1) % THEMES.length],
      spawn: { x: 3 * TILE_SIZE, y: (startRow - 2) * TILE_SIZE },
      goal: end.goal,
      boss: end.boss || null,
    });
  }

  // ---------------------------------------------------------------------
  // Flat test arena for engine tests
  // ---------------------------------------------------------------------
  function createEmptyLevel(width) {
    width = width || 60;
    const b = makeBuilder(width);
    for (let x = 1; x < width - 1; x++) b.ground(x, 14);
    b.wall(0);
    b.wall(width - 1);
    return finalize(b, width, {
      seed: 0,
      stage: 1,
      theme: THEMES[0],
      spawn: { x: 3 * TILE_SIZE, y: 12 * TILE_SIZE },
      goal: { x: (width - 3) * TILE_SIZE, y: 14 * TILE_SIZE - 20, w: 16, h: 20 },
    });
  }

  global.GameLevel = {
    TILE_SIZE,
    LEVEL_HEIGHT,
    SKILLS,
    SUPPLIES,
    ENEMY_TYPES,
    PICKUP_TYPES,
    THEMES,
    createLevel,
    createEmptyLevel,
    stageSeed,
    mulberry32,
    BOSS_EVERY,
    isBossStage,
    bossHp,
  };
})(typeof window !== 'undefined' ? window : globalThis);
