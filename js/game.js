(function (global) {
  'use strict';

  // =========================================================
  // Mother Clucker — pure game engine (Node-safe, no DOM).
  // Browser UI / input / loop lives in main.js, drawing in render.js.
  // =========================================================

  const VIEW_W = 480;
  const VIEW_H = 270;

  function GL() {
    return global.GameLevel || {};
  }
  const TILE_SIZE = 16;

  const DEFAULT_ENEMY_TYPES = {
    beetle: { hp: 2, speed: 30, score: 100 },
    armored: { hp: 3, speed: 26, score: 250 },
    crow: { hp: 1, speed: 42, score: 150 },
    rat: { hp: 2, speed: 22, score: 200 },
  };

  const PICKUP_WEIGHTS = [
    ['armor', 25],
    ['heart', 15],
    ['hmg', 15],
    ['spread', 12],
    ['shield', 10],
    ['magnet', 10],
    ['seeds', 13],
  ];

  const POWERUP_DURATIONS = { hmg: 12, spread: 12, shield: 8, magnet: 15 };
  const BEST_KEY = 'cluckdash.best.v2';

  const PHYSICS = {
    gravity: 900,
    moveSpeed: 118,
    groundAccel: 1100,
    airAccel: 760,
    groundFriction: 1200,
    jumpVel: -305,
    doubleJumpVel: -275,
    glideMaxFall: 36,
    windLiftVel: -175,
    bounceVel: -415,
    maxFall: 480,
    coyoteTime: 0.1,
    jumpBuffer: 0.1,
    peckDuration: 0.16,
    peckCooldown: 0.24,
    kickDuration: 0.22,
    kickCooldown: 0.36,
    kickImpulseX: 175,
    kickImpulseY: -95,
    dashDuration: 0.16,
    dashSpeed: 300,
    dashCooldown: 0.6,
    poundVel: 420,
    poundRadius: 28,
    shotSpeed: 260,
    shotLife: 0.75,
    shootCooldown: 0.3,
    hmgCooldown: 0.09,
    spreadAngle: 0.22,
    landTime: 0.12,
    muzzleTime: 0.06,
    magnetRadius: 90,
  };

  function isSolidTile(ch) {
    return ch === '#' || ch === 'S' || ch === 'W' || ch === 'R' || ch === 'B' || ch === 'M' || ch === 'U';
  }

  function isOneWayTile(ch) {
    return ch === '=';
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function knockDirFor(player, enemy) {
    return player.x + player.w / 2 < enemy.x + enemy.w / 2 ? -1 : 1;
  }

  const noop = () => {};
  function makeSfx(src) {
    const target = src || {};
    if (typeof Proxy === 'undefined') return target;
    return new Proxy(target, {
      get(t, k) {
        const v = t[k];
        return typeof v === 'function' ? v.bind(t) : noop;
      },
    });
  }

  const EVENT_TYPES = ['airstrike', 'supply', 'blimp', 'gold'];

  const FALLBACK_CHAR = {
    id: 'ricky', hp: 3, maxHpCap: 5, speed: 1, jump: 1, shotDmg: 1, fireRate: 1, knockback: 1,
    freeSkills: [], w: 12, h: 13, scale: 1, poundMul: 1, crateRam: false, bigEggs: false,
    chickSense: false, chickBonus: 0,
  };
  function getCharacter(id) {
    const GC = global.GameCharacters;
    return GC ? GC.get(id) : FALLBACK_CHAR;
  }

  function defaultSeed() {
    return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  }

  class ChickenGame {
    constructor(options = {}) {
      this.options = options;
      this.sfx = makeSfx(options.sfx);
      this.onUIUpdate = options.onUIUpdate || noop;
      this.onEnd = options.onEnd || noop;
      this.levelFactory = options.levelFactory || null;
      this.storage = options.storage || null;
      const GA = global.GameAchievements;
      this.achievements = options.achievements !== undefined
        ? options.achievements
        : GA ? new GA.Tracker(this.storage) : null;
      this.rng = Math.random;
      this.character = getCharacter(options.character).id;
      this.reset(options.seed);
    }

    // The chicken this run is played with (see characters.js).
    get char() {
      return getCharacter(this.character);
    }

    // Switch chicken and restart the run with the same seed.
    setCharacter(id, seed = this.runSeed) {
      this.character = getCharacter(id).id;
      this.reset(seed);
    }

    // ------------------------------------------------------------------ data
    get enemyTypes() {
      return GL().ENEMY_TYPES || DEFAULT_ENEMY_TYPES;
    }

    getSkillList() {
      return GL().SKILLS || [];
    }

    getSupplyList() {
      return GL().SUPPLIES || [];
    }

    getSkillInfo(skillId) {
      return this.getSkillList().find((s) => s.id === skillId) || null;
    }

    getSupplyInfo(id) {
      return this.getSupplyList().find((s) => s.id === id) || null;
    }

    // ------------------------------------------------------------------ runs & stages
    reset(seed) {
      const s = seed != null ? seed : this.options.seed != null ? this.options.seed : defaultSeed();
      this.runSeed = s >>> 0;
      this.stage = 1;
      this.score = 0;
      this.seedsCollected = 0;
      this.totalSeedsEarned = 0;
      this.enemiesDefeated = 0;
      this.chicksRescued = 0;
      this.level = null;
      this.skills = { glide: false, peck: false, dash: false, doublejump: false, kick: false, pound: false };
      for (const id of this.char.freeSkills) this.skills[id] = true;
      this.player = this.createPlayer();
      this.loadStage();
      this.state = 'playing'; // 'title' | 'playing' | 'shop' | 'won' | 'lost'
      this.onUIUpdate();
    }

    createPlayer() {
      return {
        x: 0,
        y: 0,
        w: this.char.w,
        h: this.char.h,
        character: this.char.id,
        scale: this.char.scale,
        vx: 0,
        vy: 0,
        dir: 1,
        onGround: false,
        coyoteTimer: 0,
        jumpBufferTimer: 0,
        gliding: false,
        glideSoundTimer: 0,
        peckTimer: 0,
        peckCooldown: 0,
        peckHitSet: new Set(),
        kickTimer: 0,
        kickCooldown: 0,
        kickHitSet: new Set(),
        dashTimer: 0,
        dashCooldown: 0,
        dashDir: 1,
        airJumpUsed: false,
        pounding: false,
        invulnTimer: 0,
        animTimer: 0,
        landTimer: 0,
        muzzleTimer: 0,
        shootCooldown: 0,
        dustTimer: 0,
        hp: this.char.hp,
        maxHp: this.char.hp,
        armor: 0,
        powerups: { hmg: 0, spread: 0, shield: 0, magnet: 0 },
        lastSafeX: 0,
        lastSafeY: 0,
      };
    }

    getLevelSeed(stage) {
      const lv = GL();
      if (typeof lv.stageSeed === 'function') return lv.stageSeed(this.runSeed, stage) >>> 0;
      return (this.runSeed ^ Math.imul(stage, 0x9e3779b1)) >>> 0;
    }

    buildLevel(stage, levelSeed) {
      if (this.levelFactory) return this.levelFactory(stage, levelSeed);
      const prev = this.level && this.level.stage === stage - 1 ? this.level : null;
      return GL().createLevel({
        seed: levelSeed,
        stage,
        prevVariant: prev ? prev.variant : null,
        prevTheme: prev ? prev.theme : null,
      });
    }

    loadStage() {
      const levelSeed = this.getLevelSeed(this.stage);
      const level = this.buildLevel(this.stage, levelSeed);
      level.tiles = level.tiles.map((row) => (typeof row === 'string' ? row.split('') : row));
      level.seeds = level.seeds || [];
      level.hearts = level.hearts || [];
      level.pickups = level.pickups || [];
      level.enemies = level.enemies || [];
      level.windZones = level.windZones || [];
      level.coops = level.coops || [];
      level.cages = level.cages || [];
      level.ambushes = level.ambushes || [];
      level.stage = level.stage || this.stage;
      level.width = level.width || level.tiles[0].length;
      level.height = level.height || level.tiles.length;
      this.level = level;
      for (const e of level.enemies) this.normalizeEnemy(e);

      const lv = GL();
      this.rng = typeof lv.mulberry32 === 'function' ? lv.mulberry32((levelSeed ^ 0x5bd1e995) >>> 0) : Math.random;

      this.time = 0;
      this.shakeTimer = 0;
      this.shakeMag = 0;
      this.hitStop = 0;
      this.shots = [];
      this.enemyShots = [];
      this.particles = [];
      this.explosions = [];
      this.corpses = [];
      this.springFx = [];
      this.bumpFx = [];
      this.popups = [];
      this.nearCoop = false;
      this.bestSaved = false;
      this.cameraLock = null;
      this.boss = level.boss ? this.initBoss(level.boss) : null;
      this.chicks = [];
      this.banner = null;
      this.event = null;
      this.lastEventType = null;
      this.eventCooldown = 18 + this.rng() * 12;
      this.lastRank = null;
      this.stageHits = 0;
      this.stageKills = 0;
      this.stageChicks = 0;
      this.stageEnemyTotal = level.enemies.length + (this.boss ? 1 : 0) +
        level.ambushes.reduce((n, a) => n + a.waves.reduce((m, w) => m + w.length, 0), 0);
      // Par time: a brisk run plus time for each ambush and the boss.
      this.stagePar = Math.round((level.width * TILE_SIZE) / (PHYSICS.moveSpeed * this.char.speed) * 1.6 + 14 * level.ambushes.length + (this.boss ? 45 : 0));

      const p = this.player;
      p.x = level.spawn.x;
      p.y = level.spawn.y;
      p.vx = 0;
      p.vy = 0;
      p.dir = 1;
      p.onGround = false;
      p.gliding = false;
      p.pounding = false;
      p.peckTimer = p.kickTimer = p.dashTimer = 0;
      p.peckCooldown = p.kickCooldown = p.dashCooldown = p.shootCooldown = 0;
      p.invulnTimer = 0;
      p.landTimer = 0;
      p.muzzleTimer = 0;
      p.airJumpUsed = false;
      p.powerups = { hmg: 0, spread: 0, shield: 0, magnet: 0 };
      p.lastSafeX = level.spawn.x;
      p.lastSafeY = level.spawn.y;

      this.camera = { x: 0, y: 0 };
      this.updateCamera(true);
    }

    nextStage() {
      if (this.state !== 'won') return false;
      this.stage++;
      if (this.stage >= 10) this.award('veteran');
      this.loadStage();
      this.state = 'playing';
      this.onUIUpdate();
      return true;
    }

    pause() {
      if (this.state !== 'playing') return false;
      this.state = 'paused';
      return true;
    }

    resume() {
      if (this.state !== 'paused') return false;
      this.state = 'playing';
      return true;
    }

    normalizeEnemy(e) {
      const info = this.enemyTypes[e.type] || DEFAULT_ENEMY_TYPES.beetle;
      if (e.w == null) e.w = 14;
      if (e.h == null) e.h = 14;
      if (e.hp == null) e.hp = info.hp;
      if (e.maxHp == null) e.maxHp = e.hp;
      if (e.speed == null) e.speed = Math.abs(e.vx || 0) || info.speed;
      if (e.vx == null) e.vx = e.speed;
      if (e.dir == null) e.dir = e.vx < 0 ? -1 : 1;
      if (e.minX == null) e.minX = e.x;
      if (e.maxX == null) e.maxX = e.x;
      if (e.baseY == null) e.baseY = e.y;
      if (e.phase == null) e.phase = 0;
      if (e.alive == null) e.alive = true;
      if (e.hurtTimer == null) e.hurtTimer = 0;
      if (e.fireCooldown == null) e.fireCooldown = 1 + (e.phase % 1.5);
      if (e.aimTimer == null) e.aimTimer = 0;
      if (e.state == null) e.state = 'patrol';
      if (e.stateTimer == null) e.stateTimer = 0;
      if (e.muzzle == null) e.muzzle = 0;
      e._norm = true;
      return e;
    }

    // ------------------------------------------------------------------ best record
    getBest() {
      const fallback = { stage: 0, score: 0 };
      if (!this.storage) return this._memBest || fallback;
      try {
        const raw = this.storage.getItem(BEST_KEY);
        if (!raw) return fallback;
        const b = JSON.parse(raw);
        return { stage: Number(b.stage) || 0, score: Number(b.score) || 0 };
      } catch (err) {
        return fallback;
      }
    }

    resetBest() {
      this._memBest = null;
      if (!this.storage) return;
      try {
        this.storage.setItem(BEST_KEY, JSON.stringify({ stage: 0, score: 0 }));
      } catch (err) {
        /* storage unavailable */
      }
    }

    saveBest() {
      const best = this.getBest();
      const next = { stage: Math.max(best.stage, this.stage), score: Math.max(best.score, this.score) };
      this._memBest = next;
      if (!this.storage) return next;
      try {
        this.storage.setItem(BEST_KEY, JSON.stringify(next));
      } catch (err) {
        /* storage unavailable */
      }
      return next;
    }

    // ------------------------------------------------------------------ shop
    canBuySkill(skillId) {
      const info = this.getSkillInfo(skillId);
      if (!info) return false;
      if (this.skills[skillId]) return false;
      return this.seedsCollected >= info.cost;
    }

    buySkill(skillId) {
      const info = this.getSkillInfo(skillId);
      if (!info || !this.canBuySkill(skillId)) return false;
      this.seedsCollected -= info.cost;
      this.skills[skillId] = true;
      this.sfx.buy();
      if (Object.values(this.skills).every(Boolean)) this.award('loaded');
      this.spawnPopup(this.player.x + this.player.w / 2, this.player.y - 10, `${info.name.toUpperCase()} UNLOCKED!`, '#ffd166');
      this.spawnBurst(this.player.x + 6, this.player.y + 6, '#ffd166', 14);
      this.onUIUpdate();
      return true;
    }

    canBuySupply(id) {
      const info = this.getSupplyInfo(id);
      if (!info) return false;
      if (this.seedsCollected < info.cost) return false;
      const p = this.player;
      if (id === 'armor') return p.armor < 3;
      if (id === 'heal') return p.hp < p.maxHp;
      if (id === 'maxhp') return p.maxHp < this.char.maxHpCap;
      return true;
    }

    buySupply(id) {
      if (!this.canBuySupply(id)) return false;
      const info = this.getSupplyInfo(id);
      const p = this.player;
      this.seedsCollected -= info.cost;
      if (id === 'armor') p.armor = Math.min(3, p.armor + 1);
      else if (id === 'heal') p.hp = Math.min(p.maxHp, p.hp + 1);
      else if (id === 'maxhp') {
        p.maxHp = Math.min(this.char.maxHpCap, p.maxHp + 1);
        p.hp = Math.min(p.maxHp, p.hp + 1);
      }
      this.sfx.buy();
      this.spawnPopup(p.x + p.w / 2, p.y - 10, info.name.toUpperCase() + '!', '#80cf57');
      this.onUIUpdate();
      return true;
    }

    // ------------------------------------------------------------------ fx helpers
    spawnPopup(x, y, text, color = '#ffd166') {
      this.popups.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
    }

    spawnBurst(x, y, color, count = 8, speed = 85) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const mag = speed * (0.4 + Math.random() * 0.7);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - 25,
          size: Math.random() < 0.5 ? 2 : 3,
          color,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          gravity: 240,
        });
      }
    }

    spawnSpark(x, y, color = '#fff3b0') {
      this.spawnBurst(x, y, color, 5, 70);
    }

    spawnExplosion(x, y, size = 1) {
      this.explosions.push({ x, y, size, life: 0.5 + size * 0.2, maxLife: 0.5 + size * 0.2, seed: Math.random() * 1000 });
    }

    spawnDebris(x, y, colors, count = 6) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 180,
          vy: -80 - Math.random() * 140,
          size: Math.random() < 0.5 ? 2 : 3,
          color: colors[i % colors.length],
          life: 0.6 + Math.random() * 0.4,
          maxLife: 1,
          gravity: 520,
          debris: true,
        });
      }
    }

    spawnDust(x, y, count = 1) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 4,
          y: y - 1,
          vx: (Math.random() - 0.5) * 30,
          vy: -10 - Math.random() * 15,
          size: Math.random() < 0.5 ? 2 : 3,
          color: '#d9c79a',
          life: 0.3 + Math.random() * 0.15,
          maxLife: 0.45,
          gravity: -10,
          dust: true,
        });
      }
    }

    spawnDynamicSeed(x, y, vx, vy, bob = 0) {
      this.level.seeds.push({ x, y, w: 8, h: 10, collected: false, bobOffset: bob, vx, vy, dynamic: true });
    }

    triggerShake(mag = 2.5, duration = 0.14) {
      if (this.reduceFx) mag *= 0.25; // accessibility setting: calmer screen
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }

    // ------------------------------------------------------------------ tiles
    getTile(tx, ty) {
      if (tx < 0 || tx >= this.level.width) return '#';
      if (ty < 0) return '.';
      if (ty >= this.level.height) return '.';
      return this.level.tiles[ty][tx];
    }

    setTile(tx, ty, ch) {
      if (tx >= 0 && tx < this.level.width && ty >= 0 && ty < this.level.height) {
        this.level.tiles[ty][tx] = ch;
      }
    }

    breakCrateTile(tx, ty, dropSeeds = 2) {
      const ch = this.getTile(tx, ty);
      if (ch !== 'W' && ch !== 'R') return false;
      this.setTile(tx, ty, '.');
      const cx = tx * TILE_SIZE + TILE_SIZE / 2;
      const cy = ty * TILE_SIZE + TILE_SIZE / 2;
      this.sfx.breakBlock();
      this.triggerShake(2.2, 0.12);
      this.spawnBurst(cx, cy, ch === 'W' ? '#d0914f' : '#cfcab6', 8, 100);
      this.spawnDebris(cx, cy, ch === 'W' ? ['#a8692f', '#5e3512', '#c4ced8'] : ['#a39f90', '#6c685b', '#2a2722']);
      this.spawnExplosion(cx, cy, ch === 'W' ? 0.7 : 1);
      for (let i = 0; i < dropSeeds; i++) {
        this.spawnDynamicSeed(cx - 4 + (i - 0.5) * 8, cy - 6, (i % 2 === 0 ? -1 : 1) * 32, -110 - i * 25, i * 1.4);
      }
      return true;
    }

    rollPickupType() {
      const total = PICKUP_WEIGHTS.reduce((s, w) => s + w[1], 0);
      let r = this.rng() * total;
      for (const [type, weight] of PICKUP_WEIGHTS) {
        if (r < weight) return type;
        r -= weight;
      }
      return 'armor';
    }

    openBox(tx, ty, forcedType) {
      if (this.getTile(tx, ty) !== 'M') return false;
      this.setTile(tx, ty, 'U');
      this.bumpFx.push({ tx, ty, life: 0.2 });
      this.sfx.box();
      this.score += 50;
      const cx = tx * TILE_SIZE + TILE_SIZE / 2;
      const top = ty * TILE_SIZE;
      this.spawnBurst(cx, top, '#ffd166', 8, 80);
      const type = forcedType || this.rollPickupType();
      if (type === 'seeds') {
        for (let i = 0; i < 5; i++) {
          this.spawnDynamicSeed(cx - 4, top - 10, (i - 2) * 26, -150 - (i % 2) * 30, i * 0.8);
        }
        this.spawnPopup(cx, top - 6, 'SEED STASH!', '#ffd166');
      } else {
        this.level.pickups.push({ type, x: cx - 6, y: top - 12, w: 12, h: 12, vx: 0, vy: -140, collected: false, age: 0 });
      }
      return true;
    }

    applyPickup(type, x, y) {
      const p = this.player;
      const px = x != null ? x : p.x + p.w / 2;
      const py = y != null ? y : p.y - 6;
      let text = '';
      let color = '#80cf57';
      switch (type) {
        case 'armor':
          if (p.armor < 3) {
            p.armor++;
            text = 'ARMOR UP!';
            color = '#c4d0de';
          } else {
            this.addSeeds(3);
            text = '+3 SEEDS';
            color = '#ffd166';
          }
          break;
        case 'heart':
          if (p.hp < p.maxHp) {
            p.hp++;
            text = '+1 HEART';
            color = '#ff758f';
          } else {
            this.addSeeds(2);
            text = '+2 SEEDS';
            color = '#ffd166';
          }
          break;
        case 'hmg':
          p.powerups.hmg = POWERUP_DURATIONS.hmg;
          text = 'HEAVY MACHINE GUN!';
          color = '#ff8c1a';
          break;
        case 'spread':
          p.powerups.spread = POWERUP_DURATIONS.spread;
          text = 'SPREAD SHOT!';
          color = '#ff8c1a';
          break;
        case 'shield':
          p.powerups.shield = POWERUP_DURATIONS.shield;
          text = 'SHIELD!';
          color = '#7fd8ff';
          break;
        case 'magnet':
          p.powerups.magnet = POWERUP_DURATIONS.magnet;
          text = 'SEED MAGNET!';
          color = '#ffd166';
          break;
        case 'seeds':
          this.addSeeds(5);
          text = '+5 SEEDS';
          color = '#ffd166';
          break;
        default:
          return false;
      }
      this.sfx.powerup();
      this.spawnPopup(px, py, text, color);
      this.spawnBurst(px, py + 6, color, 10, 80);
      this.onUIUpdate();
      return true;
    }

    addSeeds(n) {
      this.seedsCollected += n;
      this.stat('seeds', n);
      this.totalSeedsEarned += n;
      this.score += 10 * n;
    }

    // ------------------------------------------------------------------ attacks
    startPeck() {
      const p = this.player;
      if (!this.skills.peck || p.peckCooldown > 0 || p.kickTimer > 0) return false;
      p.peckTimer = PHYSICS.peckDuration;
      p.peckCooldown = PHYSICS.peckCooldown;
      p.peckHitSet.clear();
      this.sfx.peck();
      return true;
    }

    startKick() {
      const p = this.player;
      if (!this.skills.kick || p.kickCooldown > 0 || p.peckTimer > 0) return false;
      p.kickTimer = PHYSICS.kickDuration;
      p.kickCooldown = PHYSICS.kickCooldown;
      p.kickHitSet.clear();
      p.vx = p.dir * PHYSICS.kickImpulseX;
      if (!p.onGround) p.vy = Math.min(p.vy, PHYSICS.kickImpulseY);
      this.sfx.kick();
      this.spawnBurst(p.x + (p.dir > 0 ? p.w : 0), p.y + p.h - 3, '#fff9ec', 5, 55);
      return true;
    }

    startDash(moveAxis = 0) {
      const p = this.player;
      if (!this.skills.dash || p.dashCooldown > 0 || p.dashTimer > 0 || p.pounding) return false;
      if (moveAxis !== 0) p.dir = moveAxis;
      p.dashDir = p.dir;
      p.dashTimer = PHYSICS.dashDuration;
      p.dashCooldown = PHYSICS.dashCooldown;
      p.vx = p.dashDir * PHYSICS.dashSpeed;
      p.vy = 0;
      p.gliding = false;
      this.sfx.dash();
      this.spawnDust(p.x + p.w / 2, p.y + p.h, 4);
      return true;
    }

    startPound() {
      const p = this.player;
      if (!this.skills.pound || p.onGround || p.pounding || p.dashTimer > 0) return false;
      p.pounding = true;
      p.gliding = false;
      p.vx = 0;
      p.vy = PHYSICS.poundVel;
      return true;
    }

    shoot() {
      const p = this.player;
      const speed = PHYSICS.shotSpeed;
      const angles = p.powerups.spread > 0 ? [-PHYSICS.spreadAngle, 0, PHYSICS.spreadAngle] : [0];
      const C = this.char;
      const big = !!C.bigEggs;
      const len = big ? 8 : 5; // along the flight direction
      const thick = big ? 6 : 4;
      if (p.aimUp) {
        // Straight up out of the top of the head (spread fans out sideways).
        const sx = p.x + p.w / 2 - thick / 2 + p.dir * 2;
        const sy = p.y - len;
        for (const a of angles) {
          this.shots.push({
            x: sx, y: sy, w: thick, h: len, vx: Math.sin(a) * speed * p.dir, vy: -Math.cos(a) * speed,
            life: PHYSICS.shotLife, dmg: C.shotDmg, big, up: true,
          });
        }
      } else {
        const sx = p.dir > 0 ? p.x + p.w : p.x - len;
        const sy = p.y + (big ? 4 : 5);
        for (const a of angles) {
          this.shots.push({
            x: sx, y: sy, w: len, h: thick, vx: Math.cos(a) * speed * p.dir, vy: Math.sin(a) * speed,
            life: PHYSICS.shotLife, dmg: C.shotDmg, big,
          });
        }
      }
      p.shootCooldown = (p.powerups.hmg > 0 ? PHYSICS.hmgCooldown : PHYSICS.shootCooldown) * C.fireRate;
      p.muzzleTimer = PHYSICS.muzzleTime;
      this.particles.push({
        x: p.x + p.w / 2,
        y: p.y + 5,
        vx: -p.dir * (30 + Math.random() * 30),
        vy: -90 - Math.random() * 40,
        size: 2,
        color: '#ffd166',
        life: 0.6,
        maxLife: 0.6,
        gravity: 520,
        casing: true,
      });
      this.sfx.shoot();
      return true;
    }

    getPeckHitbox() {
      const p = this.player;
      const reach = 12;
      return { x: p.dir > 0 ? p.x + p.w - 2 : p.x - reach + 2, y: p.y + 1, w: reach, h: p.h - 2 };
    }

    getKickHitbox() {
      const p = this.player;
      const reach = 15;
      return { x: p.dir > 0 ? p.x + p.w - 3 : p.x - reach + 3, y: p.y, w: reach, h: p.h + 2 };
    }

    // ------------------------------------------------------------------ damage
    isPlayerProtected() {
      const p = this.player;
      return p.invulnTimer > 0 || p.dashTimer > 0 || p.powerups.shield > 0;
    }

    damagePlayer(amount = 1, knockDir = 0, fallHazard = false) {
      const p = this.player;
      if (this.state !== 'playing') return false;

      if (fallHazard) {
        // Always pull the chicken out of the pit / spikes, even while invulnerable.
        p.x = p.lastSafeX;
        p.y = p.lastSafeY;
        p.vx = 0;
        p.vy = -80;
        p.pounding = false;
        p.dashTimer = 0;
        p.gliding = false;
        if (p.invulnTimer > 0) return false;
      } else if (this.isPlayerProtected()) {
        return false;
      }

      p.invulnTimer = 1.15;
      this.stageHits++;
      this.triggerShake(3.5, 0.2);
      this.spawnBurst(p.x + p.w / 2, p.y + p.h / 2, '#fff9ec', 10, 95);

      if (p.armor > 0) {
        p.armor--;
        this.sfx.armorHit();
        this.spawnPopup(p.x + p.w / 2, p.y - 8, 'ARMOR!', '#c4d0de');
        this.spawnDebris(p.x + p.w / 2, p.y + 4, ['#c4d0de', '#7d8a9c', '#434d5e'], 5);
      } else {
        p.hp = Math.max(0, p.hp - amount);
        this.sfx.hurt();
      }
      this.onUIUpdate();

      if (p.hp <= 0) {
        this.state = 'lost';
        this.saveBest();
        if (this.achievements) this.achievements.flush();
        this.onEnd('lost');
        return true;
      }

      const kb = this.char.knockback;
      if (!fallHazard && kb > 0) {
        p.pounding = false;
        p.vy = -190 * Math.min(1.2, kb);
        p.vx = (knockDir !== 0 ? knockDir : -p.dir) * 120 * kb;
      } else if (!fallHazard) {
        p.pounding = false; // too heavy to be knocked around
      }
      return true;
    }

    damageEnemy(e, dmg, dir = 0) {
      if (!e || !e.alive) return false;
      e.hp -= dmg;
      e.hurtTimer = 0.2;
      this.hitStop = Math.max(this.hitStop, 0.05);
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      this.spawnBurst(cx, cy, '#ffd166', 6, 90);
      if (e.hp <= 0) {
        this.defeatEnemy(e, dir);
        return true;
      }
      if (dir) {
        e.x = Math.max(e.minX, Math.min(e.maxX, e.x + dir * 6));
      }
      this.sfx.peck();
      return false;
    }

    defeatEnemy(e, knockDir = 0) {
      if (!e.alive) return;
      const dir = knockDir || (e.dir >= 0 ? -1 : 1);
      e.alive = false;
      e.hp = 0;
      e.aimTimer = 0;
      this.enemiesDefeated++;
      this.stageKills++;
      this.stat('kills');
      this.stat('kill_' + e.type);
      const fever = this.event && this.event.type === 'gold' ? this.event : null;
      if (fever) {
        fever.kills++;
        if (fever.kills >= 10) this.award('goldfever');
        for (let i = 0; i < 5; i++) this.spawnDynamicSeed(e.x + 3, e.y, (i - 2) * 30, -150 - (i % 2) * 40, i);
      }
      const info = this.enemyTypes[e.type] || DEFAULT_ENEMY_TYPES.beetle;
      this.score += info.score;
      this.hitStop = Math.max(this.hitStop, 0.08);
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      this.sfx.explosion();
      this.spawnBurst(cx, cy, '#ffe14d', 10, 120);
      const debrisColors = {
        crow: ['#1f2433', '#49536e', '#d92638'],
        rat: ['#6b5a4a', '#4f6d3a', '#c9b27c'],
      };
      this.spawnDebris(cx, cy, debrisColors[e.type] || ['#7d8a9c', '#434d5e', '#4f6d3a']);
      this.spawnExplosion(cx, cy, e.type === 'armored' ? 1.5 : 1.2);
      this.triggerShake(3.2, 0.16);
      this.corpses.push({
        type: e.type,
        x: e.x,
        y: e.y,
        w: e.w,
        h: e.h,
        vx: dir * 70,
        vy: -170,
        rot: 0,
        vr: dir * 9,
        life: 1.2,
        maxLife: 1.2,
        dir: e.dir,
      });
      if (fever) this.score += info.score;
      this.spawnPopup(cx, e.y - 4, fever ? `${info.score * 2}!` : String(info.score), fever ? '#ffd166' : '#fff3b0');
      this.spawnDynamicSeed(e.x + 3, e.y + 2, dir * 28, -120, 0);
    }

    // ------------------------------------------------------------------ main update
    update(dt, input) {
      if (this.state !== 'playing') return;
      input = input || {};
      let step = Math.min(dt, 0.04);
      if (this.hitStop > 0) {
        this.hitStop = Math.max(0, this.hitStop - step);
        step *= 0.15;
      }
      this.time += step;

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - step);
        if (this.shakeTimer === 0) this.shakeMag = 0;
      }

      this.updatePlayer(step, input);
      if (this.state !== 'playing') return this.updateParticles(step);
      this.updateAttackCollisions();
      this.updateShots(step);
      this.updateCollectibles(step);
      this.updatePickups(step);
      this.updateAmbushes(step);
      this.updateEvents(step);
      this.updateEnemies(step);
      this.updateChicks(step);
      this.updateCages(step);
      if (this.state === 'playing') this.updateBoss(step);
      if (this.state === 'playing') this.updateEnemyShots(step);
      this.updateParticles(step);
      this.updateCamera();
      this.checkCoopProximity();
      if (this.state === 'playing') this.checkGoal();
    }

    updatePlayer(dt, input) {
      const p = this.player;
      p.animTimer += dt;
      const dec = (k) => {
        if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
      };
      dec('invulnTimer');
      dec('peckCooldown');
      dec('kickCooldown');
      dec('peckTimer');
      dec('kickTimer');
      dec('dashCooldown');
      dec('shootCooldown');
      dec('landTimer');
      dec('muzzleTimer');
      for (const k of Object.keys(p.powerups)) {
        if (p.powerups[k] > 0) p.powerups[k] = Math.max(0, p.powerups[k] - dt);
      }

      const moveAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);

      if (input.peckPressed) this.startPeck();
      if (input.kickPressed) this.startKick();
      if (input.dashPressed) this.startDash(moveAxis);
      if (input.downPressed && !p.onGround) this.startPound();

      p.aimUp = !!input.up; // hold Up to aim the egg blaster straight up
      const wantsShot = input.shootPressed || (p.powerups.hmg > 0 && input.shootHeld);
      if (wantsShot && p.shootCooldown <= 0) this.shoot();

      const dashing = p.dashTimer > 0;
      if (dashing) {
        p.dashTimer = Math.max(0, p.dashTimer - dt);
        p.vx = p.dashDir * PHYSICS.dashSpeed;
        p.vy = 0;
        if (Math.random() < 0.5) this.spawnDust(p.x + p.w / 2, p.y + p.h, 1);
      }

      if (moveAxis !== 0 && p.kickTimer <= 0 && !dashing) p.dir = moveAxis;

      if (!dashing && p.kickTimer <= 0 && !p.pounding) {
        const targetVx = moveAxis * PHYSICS.moveSpeed * this.char.speed;
        const accel = p.onGround ? PHYSICS.groundAccel : PHYSICS.airAccel;
        if (moveAxis !== 0) {
          if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
          else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);
        } else {
          const decel = p.onGround ? PHYSICS.groundFriction : PHYSICS.airAccel * 0.45;
          if (p.vx > 0) p.vx = Math.max(0, p.vx - decel * dt);
          else if (p.vx < 0) p.vx = Math.min(0, p.vx + decel * dt);
        }
      }

      // Coyote & jump buffer
      if (p.onGround) p.coyoteTimer = PHYSICS.coyoteTime;
      else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
      if (input.jumpPressed) p.jumpBufferTimer = PHYSICS.jumpBuffer;
      else p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

      if (!p.pounding) {
        if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
          p.vy = PHYSICS.jumpVel * this.char.jump;
          p.onGround = false;
          p.coyoteTimer = 0;
          p.jumpBufferTimer = 0;
          p.dashTimer = 0;
          this.sfx.jump();
          this.spawnDust(p.x + p.w / 2, p.y + p.h, 3);
        } else if (input.jumpPressed && !p.onGround && this.skills.doublejump && !p.airJumpUsed) {
          p.vy = PHYSICS.doubleJumpVel * this.char.jump;
          p.airJumpUsed = true;
          p.jumpBufferTimer = 0;
          p.dashTimer = 0;
          p.gliding = false;
          this.sfx.doubleJump();
          this.spawnBurst(p.x + p.w / 2, p.y + p.h, '#fff9ec', 6, 60);
        }
      }

      const stillDashing = p.dashTimer > 0 && dashing;

      if (p.pounding) {
        p.vx = 0;
        p.vy = PHYSICS.poundVel;
        p.gliding = false;
      } else if (!stillDashing) {
        if (!input.jumpHeld && p.vy < -110 && !p.gliding) p.vy += PHYSICS.gravity * 1.4 * dt;

        const inWind = this.level.windZones.some((wz) => rectsOverlap(p, wz));
        if (this.skills.glide && !p.onGround && input.jumpHeld && (p.vy > 0 || inWind) && p.kickTimer <= 0) {
          p.gliding = true;
          if (inWind) p.vy = Math.max(PHYSICS.windLiftVel, p.vy - 650 * dt);
          else p.vy = Math.min(p.vy + PHYSICS.gravity * 0.45 * dt, PHYSICS.glideMaxFall);
          p.glideSoundTimer -= dt;
          if (p.glideSoundTimer <= 0) {
            p.glideSoundTimer = 0.22;
            this.sfx.glideFlap();
            this.particles.push({
              x: p.x + p.w / 2 + (Math.random() - 0.5) * 8,
              y: p.y + p.h - 2,
              vx: -p.vx * 0.2,
              vy: 15,
              size: 2,
              color: '#fff9ec',
              life: 0.35,
              maxLife: 0.35,
              gravity: 20,
            });
          }
        } else {
          p.gliding = false;
          p.vy += PHYSICS.gravity * dt;
          if (p.vy > PHYSICS.maxFall) p.vy = PHYSICS.maxFall;
        }
      } else {
        p.gliding = false;
      }

      const wasOnGround = p.onGround;
      const landingVy = p.vy;

      p.x += p.vx * dt;
      this.resolveHorizontalCollisions();

      const prevBottom = p.y + p.h;
      p.y += p.vy * dt;
      p.onGround = false;
      this.resolveVerticalCollisions(prevBottom, input.down);

      if (p.onGround && !wasOnGround) {
        p.airJumpUsed = false;
        p.landTimer = PHYSICS.landTime;
        if (p.pounding) {
          this.poundImpact();
        } else if (landingVy > 150) {
          this.spawnDust(p.x + p.w / 2, p.y + p.h, 3);
        }
      }
      if (p.onGround) p.airJumpUsed = false;

      // Run dust
      if (p.onGround && Math.abs(p.vx) > 60) {
        p.dustTimer -= dt;
        if (p.dustTimer <= 0) {
          p.dustTimer = 0.1;
          this.spawnDust(p.x + p.w / 2 - p.dir * 4, p.y + p.h, 1);
        }
      }

      if (p.onGround) {
        const footTx = Math.floor((p.x + p.w / 2) / TILE_SIZE);
        const footTy = Math.floor((p.y + p.h + 2) / TILE_SIZE);
        const under = this.getTile(footTx, footTy);
        if (under === '#' || under === 'S' || under === '=' || under === 'U') {
          p.lastSafeX = p.x;
          p.lastSafeY = p.y;
        }
      }

      if (p.y > this.level.height * TILE_SIZE + 16) {
        this.damagePlayer(1, 0, true);
      } else {
        this.checkHazards();
      }
    }

    poundImpact() {
      const p = this.player;
      p.pounding = false;
      const R = PHYSICS.poundRadius * this.char.poundMul;
      this.sfx.pound();
      this.triggerShake(4, 0.22);
      const cx = p.x + p.w / 2;
      const by = p.y + p.h;
      this.spawnExplosion(cx, by - 3, 0.6);
      this.spawnDust(cx - 6, by, 4);
      this.spawnDust(cx + 6, by, 4);
      for (const e of this.level.enemies) {
        if (!e.alive) continue;
        const ecx = e.x + e.w / 2;
        if (Math.abs(ecx - cx) <= R + e.w / 2 && Math.abs(e.y + e.h - by) <= 20) {
          this.damageEnemy(e, 3, ecx < cx ? -1 : 1);
        }
      }
      for (let i = this.enemyShots.length - 1; i >= 0; i--) {
        const s = this.enemyShots[i];
        if (Math.abs(s.x - cx) < R && Math.abs(s.y - by) < 20) this.enemyShots.splice(i, 1);
      }
      for (const c of this.level.cages) {
        if (!c.broken && Math.abs(c.x + c.w / 2 - cx) <= R + c.w / 2 && Math.abs(c.y + c.h - by) <= 20) {
          this.damageCage(c, 2);
        }
      }
      const b = this.boss;
      if (b && this.bossVulnerable()) {
        const bcx = b.x + b.w / 2;
        if (Math.abs(bcx - cx) <= R + b.w / 2 && Math.abs(b.y + b.h - by) <= 24) {
          this.damageBoss(3, cx, by - 6);
        }
      }
    }

    // Big Daddy smashes wooden and reinforced crates just by running into them.
    ramCrate(tx, ty) {
      const p = this.player;
      if (!this.char.crateRam || Math.abs(p.vx) < 40) return false;
      const ch = this.getTile(tx, ty);
      if (ch !== 'W' && ch !== 'R') return false;
      this.breakCrateTile(tx, ty, 2);
      this.triggerShake(2, 0.1);
      return this.getTile(tx, ty) !== ch;
    }

    resolveHorizontalCollisions() {
      const p = this.player;
      const topTile = Math.floor((p.y + 1) / TILE_SIZE);
      const bottomTile = Math.floor((p.y + p.h - 1) / TILE_SIZE);
      if (p.vx > 0) {
        const rightTile = Math.floor((p.x + p.w) / TILE_SIZE);
        for (let ty = topTile; ty <= bottomTile; ty++) {
          if (this.ramCrate(rightTile, ty)) continue;
          if (isSolidTile(this.getTile(rightTile, ty))) {
            p.x = rightTile * TILE_SIZE - p.w;
            p.vx = 0;
            break;
          }
        }
      } else if (p.vx < 0) {
        const leftTile = Math.floor(p.x / TILE_SIZE);
        for (let ty = topTile; ty <= bottomTile; ty++) {
          if (this.ramCrate(leftTile, ty)) continue;
          if (isSolidTile(this.getTile(leftTile, ty))) {
            p.x = (leftTile + 1) * TILE_SIZE;
            p.vx = 0;
            break;
          }
        }
      }
    }

    resolveVerticalCollisions(prevBottom, dropThrough) {
      const p = this.player;
      const leftTile = Math.floor((p.x + 1) / TILE_SIZE);
      const rightTile = Math.floor((p.x + p.w - 1) / TILE_SIZE);

      if (p.vy >= 0) {
        const bottomTile = Math.floor((p.y + p.h) / TILE_SIZE);
        const tileTop = bottomTile * TILE_SIZE;
        if (p.pounding) {
          for (let tx = leftTile; tx <= rightTile; tx++) {
            const ch = this.getTile(tx, bottomTile);
            if (ch === 'W' || ch === 'R') {
              this.breakCrateTile(tx, bottomTile, 2);
              this.hitStop = Math.max(this.hitStop, 0.04);
            } else if (ch === 'M') {
              this.openBox(tx, bottomTile);
            }
          }
        }
        for (let tx = leftTile; tx <= rightTile; tx++) {
          const ch = this.getTile(tx, bottomTile);
          if (isSolidTile(ch)) {
            if (ch === 'B') {
              p.y = tileTop - p.h;
              p.vy = PHYSICS.bounceVel;
              p.onGround = false;
              p.pounding = false;
              p.airJumpUsed = false;
              this.sfx.bounce();
              this.spawnBurst(tx * TILE_SIZE + 8, tileTop, '#ffd166', 7, 70);
              this.springFx.push({ tx, ty: bottomTile, life: 0.18 });
              return;
            }
            p.y = tileTop - p.h;
            p.vy = 0;
            p.onGround = true;
            return;
          } else if (isOneWayTile(ch) && !dropThrough && prevBottom <= tileTop + 4) {
            p.y = tileTop - p.h;
            p.vy = 0;
            p.onGround = true;
            return;
          }
        }
      } else if (p.vy < 0) {
        const topTile = Math.floor(p.y / TILE_SIZE);
        // Prefer the column under the chicken's head centre for box bumps.
        const centerTx = Math.floor((p.x + p.w / 2) / TILE_SIZE);
        const order = [centerTx];
        for (let tx = leftTile; tx <= rightTile; tx++) if (tx !== centerTx) order.push(tx);
        for (const tx of order) {
          const ch = this.getTile(tx, topTile);
          if (isSolidTile(ch)) {
            if (ch === 'M') this.openBox(tx, topTile);
            else if (ch === 'U') this.bumpFx.push({ tx, ty: topTile, life: 0.1 });
            p.y = (topTile + 1) * TILE_SIZE;
            p.vy = 0;
            return;
          }
        }
      }
    }

    checkHazards() {
      const p = this.player;
      const leftTile = Math.floor((p.x + 2) / TILE_SIZE);
      const rightTile = Math.floor((p.x + p.w - 2) / TILE_SIZE);
      const topTile = Math.floor((p.y + 3) / TILE_SIZE);
      const bottomTile = Math.floor((p.y + p.h - 1) / TILE_SIZE);
      for (let ty = topTile; ty <= bottomTile; ty++) {
        for (let tx = leftTile; tx <= rightTile; tx++) {
          if (this.getTile(tx, ty) === '^') {
            this.damagePlayer(1, 0, true);
            return;
          }
        }
      }
    }

    // ------------------------------------------------------------------ melee
    updateAttackCollisions() {
      const p = this.player;
      if (p.peckTimer > 0) this.applyAttackBox(this.getPeckHitbox(), 'peck', p.peckHitSet);
      if (p.kickTimer > 0) this.applyAttackBox(this.getKickHitbox(), 'kick', p.kickHitSet);
    }

    applyAttackBox(box, kind, hitSet) {
      const tx1 = Math.floor(box.x / TILE_SIZE);
      const tx2 = Math.floor((box.x + box.w) / TILE_SIZE);
      const ty1 = Math.floor(box.y / TILE_SIZE);
      const ty2 = Math.floor((box.y + box.h) / TILE_SIZE);

      for (let ty = ty1; ty <= ty2; ty++) {
        for (let tx = tx1; tx <= tx2; tx++) {
          const key = `t:${tx},${ty}`;
          if (hitSet.has(key)) continue;
          const ch = this.getTile(tx, ty);
          if (ch === 'W') {
            hitSet.add(key);
            this.breakCrateTile(tx, ty, 2);
          } else if (ch === 'R') {
            hitSet.add(key);
            if (kind === 'kick') {
              this.breakCrateTile(tx, ty, 2);
            } else {
              this.sfx.ping();
              this.spawnSpark(tx * TILE_SIZE + (this.player.dir > 0 ? 1 : 15), box.y + box.h / 2);
              this.spawnPopup(tx * TILE_SIZE + 8, ty * TILE_SIZE - 4, 'NEED KICK!', '#f4a261');
            }
          } else if (ch === 'M') {
            hitSet.add(key);
            this.openBox(tx, ty);
          }
        }
      }

      // Parry enemy projectiles
      for (let i = this.enemyShots.length - 1; i >= 0; i--) {
        const s = this.enemyShots[i];
        if (rectsOverlap(box, s)) {
          this.enemyShots.splice(i, 1);
          this.sfx.ping();
          this.spawnSpark(s.x + s.w / 2, s.y + s.h / 2, '#ffffff');
          this.spawnPopup(s.x, s.y - 6, 'PARRY!', '#7fd8ff');
          this.stat('parries');
          this.score += 20;
        }
      }

      for (let i = 0; i < this.level.enemies.length; i++) {
        const e = this.level.enemies[i];
        if (!e.alive) continue;
        const key = `e:${i}`;
        if (hitSet.has(key)) continue;
        if (rectsOverlap(box, e)) {
          hitSet.add(key);
          this.triggerShake(kind === 'kick' ? 3 : 1.8, 0.12);
          this.spawnExplosion(e.x + e.w / 2 + knockDirFor(this.player, e) * 4, e.y + e.h / 2, 0.45);
          this.damageEnemy(e, kind === 'kick' ? 3 : 1, this.player.dir);
        }
      }

      this.level.cages.forEach((c, i) => {
        const key = `c:${i}`;
        if (c.broken || hitSet.has(key) || !rectsOverlap(box, c)) return;
        hitSet.add(key);
        this.damageCage(c, kind === 'kick' ? 2 : 1);
      });

      const blimp = this.blimpHittable();
      if (blimp && !hitSet.has('blimp') && rectsOverlap(box, blimp)) {
        hitSet.add('blimp');
        this.damageBlimp(kind === 'kick' ? 3 : 1, box.x + box.w / 2, box.y + box.h / 2);
      }

      const b = this.boss;
      if (b && !hitSet.has('boss') && this.bossVulnerable() && rectsOverlap(box, b)) {
        hitSet.add('boss');
        this.triggerShake(kind === 'kick' ? 3 : 1.8, 0.12);
        const hx = this.player.dir > 0 ? b.x + 4 : b.x + b.w - 4;
        this.spawnExplosion(hx, box.y + box.h / 2, 0.45);
        this.damageBoss(kind === 'kick' ? 3 : 1, hx, box.y + box.h / 2);
      }
    }

    // ------------------------------------------------------------------ projectiles
    updateShots(dt) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const s = this.shots[i];
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        let dead = s.life <= 0;
        if (!dead) {
          const tx = Math.floor((s.x + s.w / 2) / TILE_SIZE);
          const ty = Math.floor((s.y + s.h / 2) / TILE_SIZE);
          const ch = this.getTile(tx, ty);
          if (ch === 'M') {
            this.openBox(tx, ty);
            dead = true;
          } else if (isSolidTile(ch)) {
            this.spawnSpark(s.x + s.w / 2, s.y + s.h / 2, '#fff9ec');
            dead = true;
          }
        }
        if (!dead) {
          for (const e of this.level.enemies) {
            if (!e.alive || !rectsOverlap(s, e)) continue;
            dead = true;
            if (e.type === 'armored' && !s.big) {
              this.sfx.ping();
              this.spawnSpark(s.x + s.w / 2, s.y + s.h / 2, '#ffffff');
            } else {
              this.spawnSpark(s.x + s.w / 2, s.y + s.h / 2, '#ffd166');
              // Big Daddy's huge eggs crack armor, but only for half damage.
              const dmg = s.dmg ?? 1;
              this.damageEnemy(e, e.type === 'armored' ? dmg / 2 : dmg, s.vx >= 0 ? 1 : -1);
            }
            break;
          }
        }
        if (!dead) {
          for (const c of this.level.cages) {
            if (c.broken || !rectsOverlap(s, c)) continue;
            dead = true;
            this.damageCage(c, s.dmg ?? 1);
            break;
          }
        }
        const blimp = this.blimpHittable();
        if (!dead && blimp && rectsOverlap(s, blimp)) {
          dead = true;
          this.damageBlimp(s.dmg ?? 1, s.x + s.w / 2, s.y + s.h / 2);
        }
        const b = this.boss;
        if (!dead && b && this.bossVulnerable() && rectsOverlap(s, b)) {
          dead = true;
          this.spawnSpark(s.x + s.w / 2, s.y + s.h / 2, '#ffd166');
          this.damageBoss(s.dmg ?? 1, s.x + s.w / 2, s.y + s.h / 2);
        }
        if (dead) this.shots.splice(i, 1);
      }
    }

    fireEnemyShot(e, type, vx, vy) {
      const sizes = { shell: [6, 4], bullet: [4, 3], bomb: [6, 6] };
      const [w, h] = sizes[type];
      const x = type === 'bomb' ? e.x + e.w / 2 - w / 2 : e.dir > 0 ? e.x + e.w : e.x - w;
      const y = type === 'bomb' ? e.y + e.h : e.y + 5;
      this.enemyShots.push({ x, y, w, h, vx, vy, type, life: type === 'bomb' ? 3 : 2.2 });
      e.muzzle = 0.08;
      this.sfx.enemyShoot();
    }

    updateEnemyShots(dt) {
      const p = this.player;
      for (let i = this.enemyShots.length - 1; i >= 0; i--) {
        const s = this.enemyShots[i];
        s.life -= dt;
        if (s.type === 'bomb') s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        let remove = s.life <= 0;

        if (!remove && rectsOverlap(s, p)) {
          remove = true;
          if (p.powerups.shield > 0) {
            this.sfx.ping();
            this.spawnSpark(cx, cy, '#7fd8ff');
          } else if (s.type === 'bomb') {
            this.explodeBomb(s);
          } else if (p.dashTimer > 0) {
            remove = false; // dash through
          } else {
            this.damagePlayer(1, s.vx >= 0 ? 1 : -1);
            this.spawnSpark(cx, cy);
          }
        }
        if (!remove) {
          const ch = this.getTile(Math.floor(cx / TILE_SIZE), Math.floor(cy / TILE_SIZE));
          if (isSolidTile(ch) || s.y > this.level.height * TILE_SIZE) {
            remove = true;
            if (s.type === 'bomb') this.explodeBomb(s);
            else this.spawnSpark(cx, cy, '#fff9ec');
          }
        }
        if (remove) this.enemyShots.splice(i, 1);
        if (this.state !== 'playing') return;
      }
    }

    explodeBomb(s) {
      const cx = s.x + s.w / 2;
      const cy = s.y + s.h / 2;
      const radius = s.air ? 28 : 22;
      this.spawnExplosion(cx, cy, s.air ? 1.3 : 0.8);
      this.sfx.explosion();
      this.triggerShake(s.air ? 4 : 2.5, s.air ? 0.2 : 0.14);
      if (s.air) {
        for (const e of this.level.enemies) {
          if (e.alive && Math.hypot(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy) <= radius + 6) this.damageEnemy(e, 3);
        }
        const tx = Math.floor(cx / TILE_SIZE);
        const ty = Math.floor(cy / TILE_SIZE);
        for (let y = ty - 1; y <= ty + 1; y++) {
          for (let x = tx - 1; x <= tx + 1; x++) {
            const ch = this.getTile(x, y);
            if (ch === 'W' || ch === 'R') this.breakCrateTile(x, y, 1);
          }
        }
      }
      const p = this.player;
      const px = p.x + p.w / 2;
      const py = p.y + p.h / 2;
      if (Math.hypot(px - cx, py - cy) <= radius && p.powerups.shield <= 0) {
        this.damagePlayer(1, px < cx ? -1 : 1);
      }
    }

    // ------------------------------------------------------------------ collectibles
    updateCollectibles(dt) {
      const p = this.player;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      const magnet = p.powerups.magnet > 0;

      for (const s of this.level.seeds) {
        if (s.collected) continue;
        if (magnet) {
          const dx = pcx - (s.x + s.w / 2);
          const dy = pcy - (s.y + s.h / 2);
          const d = Math.hypot(dx, dy);
          if (d < PHYSICS.magnetRadius && d > 0.001) {
            const sp = 240 * dt;
            s.x += (dx / d) * Math.min(sp, d);
            s.y += (dy / d) * Math.min(sp, d);
            s.dynamic = false;
            s.vx = 0;
            s.vy = 0;
          }
        }
        if (s.dynamic) {
          s.vy += 450 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          const bottomTile = Math.floor((s.y + s.h) / TILE_SIZE);
          const centerTile = Math.floor((s.x + s.w / 2) / TILE_SIZE);
          const ch = this.getTile(centerTile, bottomTile);
          if ((isSolidTile(ch) || isOneWayTile(ch)) && s.vy > 0) {
            s.y = bottomTile * TILE_SIZE - s.h;
            s.vy = 0;
            s.vx = 0;
            s.dynamic = false;
          } else if (s.y > this.level.height * TILE_SIZE) {
            s.collected = true; // lost in a pit
            continue;
          }
        }
        if (rectsOverlap(p, s)) {
          s.collected = true;
          this.addSeeds(1);
          this.sfx.seed();
          this.spawnBurst(s.x + 4, s.y + 5, '#ffd166', 6, 65);
          this.spawnPopup(s.x + 4, s.y - 4, '+1', '#ffd166');
          this.onUIUpdate();
        }
      }

      for (const h of this.level.hearts) {
        if (h.collected || !rectsOverlap(p, h)) continue;
        h.collected = true;
        if (p.hp < p.maxHp) {
          p.hp++;
          this.sfx.heart();
          this.spawnBurst(h.x + 6, h.y + 5, '#e63946', 8, 70);
          this.spawnPopup(h.x + 6, h.y - 4, '+1 HEART', '#ff758f');
        } else {
          this.addSeeds(2);
          this.sfx.seed();
          this.spawnPopup(h.x + 6, h.y - 4, '+2 SEEDS', '#ffd166');
        }
        this.onUIUpdate();
      }
    }

    updatePickups(dt) {
      const p = this.player;
      const list = this.level.pickups;
      for (let i = list.length - 1; i >= 0; i--) {
        const k = list[i];
        if (k.collected) {
          list.splice(i, 1);
          continue;
        }
        k.age = (k.age || 0) + dt;
        if (k.vy !== 0 || !k.grounded) {
          k.vy = Math.min(k.vy + 520 * dt, 300);
          k.x += (k.vx || 0) * dt;
          const prevBottom = k.y + k.h;
          k.y += k.vy * dt;
          if (k.vy > 0) {
            const bt = Math.floor((k.y + k.h) / TILE_SIZE);
            const ctx = Math.floor((k.x + k.w / 2) / TILE_SIZE);
            const ch = this.getTile(ctx, bt);
            const top = bt * TILE_SIZE;
            if (isSolidTile(ch) || (isOneWayTile(ch) && prevBottom <= top + 4)) {
              k.y = top - k.h;
              k.vy = 0;
              k.vx = 0;
              k.grounded = true;
            }
          }
          if (k.y > this.level.height * TILE_SIZE + 32) {
            list.splice(i, 1);
            continue;
          }
        }
        if (k.age > 0.12 && rectsOverlap(p, k)) {
          k.collected = true;
          this.applyPickup(k.type, k.x + k.w / 2, k.y - 4);
          list.splice(i, 1);
        }
      }
    }

    // ------------------------------------------------------------------ enemies
    clampEnemy(e) {
      if (e.x < e.minX) e.x = e.minX;
      if (e.x > e.maxX) e.x = e.maxX;
    }

    patrol(e, dt, speed) {
      if (Math.abs(e.vx) < 0.001 && speed > 0) e.vx = (e.dir || 1) * speed;
      else if (speed > 0) e.vx = Math.sign(e.vx) * speed;
      else e.vx = 0;
      e.x += e.vx * dt;
      if (e.x <= e.minX) {
        e.x = e.minX;
        if (e.vx < 0) e.vx = -e.vx;
      } else if (e.x >= e.maxX) {
        e.x = e.maxX;
        if (e.vx > 0) e.vx = -e.vx;
      }
      if (e.vx !== 0) e.dir = e.vx > 0 ? 1 : -1;
    }

    updateEnemies(dt) {
      const p = this.player;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      const cdScale = Math.max(0.45, 1 - (this.stage - 1) * 0.08);

      for (const e of this.level.enemies) {
        if (!e.alive) continue;
        if (!e._norm) this.normalizeEnemy(e);
        if (e.dropping) {
          // Ambush reinforcements parachute in; they can be shot on the way down.
          e.vy = Math.min((e.vy || 0) + 500 * dt, 140);
          e.y += e.vy * dt;
          if (e.y >= e.baseY) {
            e.y = e.baseY;
            e.vy = 0;
            e.dropping = false;
            if (e.type !== 'crow') {
              this.spawnDust(e.x + e.w / 2, e.y + e.h, 3);
              this.sfx.land();
            }
          }
          continue;
        }
        if (e.scripted) continue; // driven by a random event
        if (e.hurtTimer > 0) e.hurtTimer = Math.max(0, e.hurtTimer - dt);
        if (e.muzzle > 0) e.muzzle = Math.max(0, e.muzzle - dt);
        if (e.fireCooldown > 0) e.fireCooldown = Math.max(0, e.fireCooldown - dt);

        const ecx = e.x + e.w / 2;
        const ecy = e.y + e.h / 2;
        const dx = pcx - ecx;
        const dy = pcy - ecy;
        const speed = e.speed;

        if (e.type === 'crow') {
          this.patrol(e, dt, speed);
          e.y = e.baseY + Math.sin(this.time * 3.4 + e.phase) * 10;
          if (e.aimTimer > 0) {
            e.aimTimer = Math.max(0, e.aimTimer - dt);
            if (e.aimTimer === 0) {
              this.fireEnemyShot(e, 'bomb', e.vx * 0.3, 20);
              e.fireCooldown = 2.0 * cdScale;
            }
          } else if (e.fireCooldown <= 0 && Math.abs(dx) < 18 && dy > 0 && dy < 200) {
            e.aimTimer = 0.2;
          }
        } else if (e.type === 'beetle') {
          if (e.aimTimer > 0) {
            e.aimTimer = Math.max(0, e.aimTimer - dt);
            if (e.aimTimer === 0) {
              this.fireEnemyShot(e, 'shell', e.dir * 130, 0);
              e.fireCooldown = 2.2 * cdScale;
            }
          } else {
            this.patrol(e, dt, speed);
            if (e.fireCooldown <= 0 && dx * e.dir > 0 && Math.abs(dx) < 170 && Math.abs(dy) < 20) {
              e.aimTimer = 0.35;
            }
          }
        } else if (e.type === 'rat') {
          const inRange = Math.abs(dx) < 220 && Math.abs(dy) < 90;
          if (e.aimTimer > 0) {
            e.dir = dx >= 0 ? 1 : -1;
            e.aimTimer = Math.max(0, e.aimTimer - dt);
            if (e.aimTimer === 0) {
              const d = Math.hypot(dx, dy) || 1;
              const sp = 150;
              this.fireEnemyShot(e, 'bullet', (dx / d) * sp, (dy / d) * sp);
              e.fireCooldown = 1.8 * cdScale;
            }
          } else if (inRange) {
            e.dir = dx >= 0 ? 1 : -1;
            e.vx = e.dir * Math.abs(e.vx || speed);
            if (e.fireCooldown <= 0) e.aimTimer = 0.45;
          } else {
            this.patrol(e, dt, speed);
          }
        } else if (e.type === 'armored') {
          if (e.state === 'windup') {
            e.stateTimer -= dt;
            e.aimTimer = Math.max(0, e.stateTimer);
            if (e.stateTimer <= 0) {
              e.state = 'charge';
              e.stateTimer = 1.0;
              e.aimTimer = 0;
              e.muzzle = 0.08;
            }
          } else if (e.state === 'charge') {
            e.stateTimer -= dt;
            e.x += e.dir * 100 * dt;
            let hitEdge = false;
            if (e.x <= e.minX || e.x >= e.maxX) hitEdge = true;
            this.clampEnemy(e);
            if (Math.random() < 0.4) this.spawnDust(e.x + e.w / 2, e.y + e.h, 1);
            if (e.stateTimer <= 0 || hitEdge) {
              e.state = 'rest';
              e.stateTimer = 0.8;
            }
          } else if (e.state === 'rest') {
            e.stateTimer -= dt;
            if (e.stateTimer <= 0) {
              e.state = 'patrol';
              e.fireCooldown = 1.5 * cdScale;
              e.vx = e.dir * speed;
            }
          } else {
            this.patrol(e, dt, speed);
            if (e.fireCooldown <= 0 && Math.abs(dx) < 140 && Math.abs(dy) < 20) {
              e.dir = dx >= 0 ? 1 : -1;
              e.vx = e.dir * Math.max(speed, 1);
              e.state = 'windup';
              e.stateTimer = 0.35;
              e.aimTimer = 0.35;
            }
          }
        } else {
          this.patrol(e, dt, speed);
        }
        this.clampEnemy(e);

        // Contact with player
        if (!rectsOverlap(p, e)) continue;
        const stomping = p.vy > 0 && p.y + p.h - p.vy * dt <= e.y + 6;
        if (stomping || (p.pounding && p.y + p.h <= e.y + 8)) {
          if (p.pounding) {
            p.pounding = false;
            p.vy = -230;
            this.sfx.pound();
            this.triggerShake(4, 0.2);
            this.defeatEnemy(e, knockDirFor(p, e) * -1);
          } else if (e.type === 'armored') {
            p.vy = -245;
            this.sfx.bounce();
            this.spawnPopup(e.x + 7, e.y - 6, 'ARMORED!', '#edf2f4');
          } else {
            p.vy = -230;
            this.defeatEnemy(e, p.dir);
          }
          p.airJumpUsed = false;
        } else if (p.dashTimer <= 0) {
          this.damagePlayer(1, knockDirFor(p, e), false);
          if (this.state !== 'playing') return;
        }
      }
    }

    // ------------------------------------------------------------------ particles & fx
    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        this.explosions[i].life -= dt;
        if (this.explosions[i].life <= 0) this.explosions.splice(i, 1);
      }
      for (let i = this.corpses.length - 1; i >= 0; i--) {
        const c = this.corpses[i];
        c.life -= dt;
        if (c.life <= 0) {
          this.corpses.splice(i, 1);
          continue;
        }
        c.vy += 600 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
      }
      for (const list of [this.springFx, this.bumpFx]) {
        for (let i = list.length - 1; i >= 0; i--) {
          list[i].life -= dt;
          if (list[i].life <= 0) list.splice(i, 1);
        }
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life -= dt;
        pop.y -= 18 * dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }
    }

    updateCamera(snap = false) {
      const p = this.player;
      const targetX = this.cameraLock !== null && this.cameraLock !== undefined
        ? this.cameraLock
        : p.x + p.w / 2 - VIEW_W * 0.4 + p.dir * 26;
      const maxCamX = Math.max(0, this.level.width * TILE_SIZE - VIEW_W);
      const clampedX = Math.max(0, Math.min(maxCamX, targetX));
      const targetY = p.y - VIEW_H * 0.55;
      const maxCamY = Math.max(0, this.level.height * TILE_SIZE - VIEW_H);
      const clampedY = Math.max(0, Math.min(maxCamY, targetY));
      if (snap) {
        this.camera.x = clampedX;
        this.camera.y = clampedY;
        return;
      }
      this.camera.x += (clampedX - this.camera.x) * 0.16;
      this.camera.y += (clampedY - this.camera.y) * 0.14;
    }

    // ------------------------------------------------------------------ boss
    // "Big Cheese": a rat general's tank with a cheese-wedge turret.
    // States: dormant -> intro (gate seals, camera locks) -> fight -> dying -> dead.
    initBoss(b) {
      return Object.assign(b, {
        state: 'dormant',
        timer: 0,
        phase: 1,
        dir: -1,
        vx: 0,
        hurtTimer: 0,
        muzzle: 0,
        aimTimer: 0,
        attack: null,
        attackCooldown: 1.6,
        burstLeft: 0,
        burstTimer: 0,
        ramDir: 0,
        stunTimer: 0,
        deathTimer: 0,
        deadTime: 0,
        boomTimer: 0,
      });
    }

    bossVulnerable() {
      const b = this.boss;
      return !!b && (b.state === 'fight' || b.state === 'intro');
    }

    setGate(ch) {
      const b = this.boss;
      for (let y = b.groundRow - 6; y < b.groundRow; y++) this.setTile(b.gateTx, y, ch);
    }

    damageBoss(dmg, x, y) {
      const b = this.boss;
      if (!this.bossVulnerable()) return false;
      if (b.state === 'intro') {
        b.state = 'fight'; // shooting it early just starts the fight
        b.timer = 0;
      }
      b.hp = Math.max(0, b.hp - dmg);
      b.hurtTimer = 0.12;
      this.score += 10 * dmg;
      this.hitStop = Math.max(this.hitStop, 0.03);
      if (x !== undefined) this.spawnBurst(x, y, '#ffd166', 4, 80);
      this.sfx.peck();
      if (b.hp <= b.maxHp / 2 && b.phase === 1) {
        b.phase = 2;
        this.triggerShake(4, 0.3);
        this.spawnPopup(b.x + b.w / 2, b.y - 10, 'ENRAGED!', '#ff5a4f');
      }
      if (b.hp <= 0) {
        b.state = 'dying';
        b.deathTimer = 2.6;
        b.attack = null;
        b.aimTimer = 0;
        b.vx = 0;
        this.enemyShots.length = 0;
        this.hitStop = Math.max(this.hitStop, 0.3);
        this.sfx.explosion();
      }
      this.onUIUpdate();
      return true;
    }

    bossBarrel() {
      const b = this.boss;
      return { x: b.dir < 0 ? b.x - 2 : b.x + b.w + 2, y: b.y + 9 };
    }

    bossFire(type, vx, vy) {
      const sizes = { shell: [8, 5], bullet: [4, 3], bomb: [8, 8] };
      const [w, h] = sizes[type];
      const o = this.bossBarrel();
      this.enemyShots.push({ x: o.x - w / 2, y: o.y - h / 2, w, h, vx, vy, type, life: 3.5, fromBoss: true });
      this.boss.muzzle = 0.08;
      this.sfx.enemyShoot();
    }

    startBossAttack() {
      const b = this.boss;
      const p = this.player;
      const dist = Math.abs(p.x + p.w / 2 - (b.x + b.w / 2));
      const r = this.rng();
      // Ram is likelier when the player hugs the tank; cannon when far away.
      const pRam = dist < 110 ? 0.45 : 0.2;
      const pCannon = dist > 180 ? 0.5 : 0.3;
      let attack = r < pRam ? 'ram' : r < pRam + pCannon ? 'cannon' : 'mg';
      // Mix it up: avoid repeating the previous attack.
      if (attack === b.lastAttack) {
        const others = ['ram', 'cannon', 'mg'].filter((a) => a !== attack);
        attack = others[Math.floor(this.rng() * others.length)];
      }
      b.attack = attack;
      b.lastAttack = attack;
      b.aimTimer = { ram: 0.8, cannon: 0.7, mg: 0.5 }[b.attack] * (b.phase === 2 ? 0.8 : 1);
      b.vx = 0;
    }

    endBossAttack() {
      const b = this.boss;
      b.attack = null;
      b.attackCooldown = (b.phase === 2 ? 1.1 : 1.9) + this.rng() * 0.7;
    }

    updateBoss(dt) {
      const b = this.boss;
      if (!b || b.state === 'dead') {
        if (b) b.deadTime += dt;
        return;
      }
      const p = this.player;
      if (b.hurtTimer > 0) b.hurtTimer = Math.max(0, b.hurtTimer - dt);
      if (b.muzzle > 0) b.muzzle = Math.max(0, b.muzzle - dt);
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      const bcx = b.x + b.w / 2;

      if (b.state === 'dormant') {
        if (p.x > b.arenaX + 3 * TILE_SIZE) {
          b.state = 'intro';
          b.timer = 2.4;
          this.setGate('S');
          this.cameraLock = b.arenaX;
          this.triggerShake(3, 0.4);
          this.spawnDust(b.arenaX + 8, b.groundRow * TILE_SIZE, 6);
          this.sfx.pound();
          this.onUIUpdate();
        }
        return;
      }

      if (b.state === 'dying') {
        b.deathTimer -= dt;
        b.boomTimer -= dt;
        if (b.boomTimer <= 0) {
          b.boomTimer = 0.11;
          const ex = b.x + this.rng() * b.w;
          const ey = b.y + this.rng() * b.h;
          this.spawnExplosion(ex, ey, 0.7 + this.rng() * 0.8);
          this.spawnDebris(ex, ey, ['#7d8a9c', '#ffd166', '#4f6d3a', '#272d38'], 3);
          this.triggerShake(3, 0.12);
          this.sfx.explosion();
        }
        if (b.deathTimer <= 0) this.defeatBoss();
        return;
      }

      // Face the player (except mid-ram).
      if (b.attack !== 'ram' || b.aimTimer > 0) b.dir = pcx < bcx ? -1 : 1;

      if (b.state === 'intro') {
        b.timer -= dt;
        if (b.timer <= 0) b.state = 'fight';
      } else if (b.stunTimer > 0) {
        b.stunTimer -= dt;
      } else if (!b.attack) {
        // Cruise: keep a fighting distance from the chicken.
        const dx = pcx - bcx;
        const speed = b.phase === 2 ? 55 : 38;
        let want = 0;
        if (Math.abs(dx) < 120) want = -Math.sign(dx);
        else if (Math.abs(dx) > 210) want = Math.sign(dx);
        b.vx += (want * speed - b.vx) * Math.min(1, dt * 4);
        b.attackCooldown -= dt;
        if (b.attackCooldown <= 0) this.startBossAttack();
      } else if (b.aimTimer > 0) {
        b.aimTimer -= dt;
        if (b.aimTimer <= 0) {
          if (b.attack === 'cannon') {
            const o = this.bossBarrel();
            const spreads = b.phase === 2 ? [0.55, 0.8, 1, 1.2, 1.45] : [0.75, 1, 1.25];
            const reach = Math.max(-230, Math.min(230, (pcx - o.x) / 1.05));
            for (const k of spreads) this.bossFire('bomb', reach * k, -235);
            this.triggerShake(2.5, 0.15);
            this.endBossAttack();
          } else if (b.attack === 'mg') {
            b.burstLeft = b.phase === 2 ? 10 : 6;
            b.burstTimer = 0;
          } else if (b.attack === 'ram') {
            b.ramDir = pcx < bcx ? -1 : 1;
            b.dir = b.ramDir;
          }
        }
      } else if (b.attack === 'mg') {
        b.burstTimer -= dt;
        if (b.burstTimer <= 0 && b.burstLeft > 0) {
          const o = this.bossBarrel();
          const sweep = (b.burstLeft % 4 - 1.5) * 0.06;
          const ang = Math.atan2(pcy - o.y, pcx - o.x) + sweep;
          this.bossFire('bullet', Math.cos(ang) * 155, Math.sin(ang) * 155);
          b.burstTimer = 0.09;
          b.burstLeft--;
          if (b.burstLeft === 0) this.endBossAttack();
        }
      } else if (b.attack === 'ram') {
        b.vx = b.ramDir * (b.phase === 2 ? 210 : 165);
        if (Math.floor(this.time * 20) % 2 === 0) this.spawnDust(b.ramDir > 0 ? b.x : b.x + b.w, b.y + b.h, 1);
        const hitWall = (b.ramDir < 0 && b.x <= b.minX) || (b.ramDir > 0 && b.x >= b.maxX);
        if (hitWall) {
          b.vx = 0;
          b.stunTimer = 0.6;
          this.triggerShake(4, 0.25);
          this.sfx.pound();
          this.endBossAttack();
        }
      }

      if (b.attack && b.attack !== 'ram') b.vx = 0;
      if (b.attack === 'ram' && b.aimTimer > 0) b.vx = 0;
      b.x = Math.max(b.minX, Math.min(b.maxX, b.x + b.vx * dt));

      // Contact: stomping bounces (pound hits hard), touching the hull hurts.
      if (rectsOverlap(p, b)) {
        const stomping = p.vy > 0 && p.y + p.h - p.vy * dt <= b.y + 8;
        if (stomping) {
          const dmg = p.pounding ? 3 : 1;
          p.pounding = false;
          p.vy = -300;
          p.airJumpUsed = false;
          this.sfx.bounce();
          this.damageBoss(dmg, pcx, b.y);
        } else {
          this.damagePlayer(1, pcx < bcx ? -1 : 1);
        }
      }
    }

    defeatBoss() {
      const b = this.boss;
      b.state = 'dead';
      b.deadTime = 0;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      for (let i = 0; i < 3; i++) this.spawnExplosion(cx + (i - 1) * 18, cy - i * 4, 2);
      this.spawnDebris(cx, cy, ['#7d8a9c', '#ffd166', '#4f6d3a', '#272d38'], 14);
      this.triggerShake(6, 0.5);
      this.sfx.explosion();
      const bonus = 5000 * b.number;
      this.score += bonus;
      this.enemiesDefeated++;
      this.stageKills++;
      this.stat('bosses');
      this.stat('bosses_' + this.character);
      this.checkFlock();
      this.spawnPopup(cx, b.y - 12, `BOSS DESTROYED! +${bonus}`, '#ffd166');
      for (let i = 0; i < 12; i++) {
        this.spawnDynamicSeed(cx - 6, b.y, (this.rng() - 0.5) * 220, -160 - this.rng() * 140, i * 0.5);
      }
      this.setGate('.');
      this.cameraLock = null;
      this.onUIUpdate();
    }

    // ------------------------------------------------------------------ achievements
    stat(name, n = 1) {
      if (this.achievements) this.achievements.add(name, n);
    }

    award(id) {
      if (this.achievements) this.achievements.award(id);
    }

    // ------------------------------------------------------------------ random events
    // Every so often a mission throws a surprise at you: an airstrike, a supply
    // drop that crows try to steal, a rat blimp dropping paratroopers, or a burst
    // of Gold Fever. Never during ambushes, boss fights or right at the goal.
    canStartEvent() {
      const p = this.player;
      if (this.time < 10 || this.cameraLock !== null) return false;
      if (this.level.ambushes.some((a) => a.state === 'active')) return false;
      const b = this.boss;
      if (b && !(b.state === 'dormant' && p.x < b.arenaX - 520)) return false;
      if (this.level.goal && p.x > this.level.goal.x - 600) return false;
      return true;
    }

    updateEvents(dt) {
      if (!this.event && this.options.events === false) return;
      if (!this.event) {
        this.eventCooldown -= dt;
        if (this.eventCooldown <= 0 && this.canStartEvent()) this.startEvent();
        return;
      }
      const ev = this.event;
      ev.t += dt;
      if (ev.type === 'airstrike') this.updateAirstrike(ev, dt);
      else if (ev.type === 'supply') this.updateSupply(ev, dt);
      else if (ev.type === 'blimp') this.updateBlimp(ev, dt);
      else if (ev.type === 'gold' && ev.t >= ev.dur) {
        this.spawnPopup(this.player.x + 6, this.player.y - 14, 'FEVER OVER', '#ffd166');
        this.endEvent();
      }
    }

    startEvent(type) {
      if (!type) {
        let pool = EVENT_TYPES.filter((t) => t !== this.lastEventType);
        if (this.stage <= 1) pool = pool.filter((t) => t !== 'blimp');
        type = pool[Math.floor(this.rng() * pool.length)];
      }
      const ev = { type, t: 0 };
      this.event = ev;
      if (type === 'airstrike') this.startAirstrike(ev);
      else if (type === 'supply') this.startSupply(ev);
      else if (type === 'blimp') this.startBlimp(ev);
      else {
        ev.dur = 20;
        ev.kills = 0;
        this.sfx.powerup();
        this.showBanner('GOLD FEVER!', 'EVERY KILL PAYS OUT', '#ffd166', 2);
      }
      if (this.event === ev) this.stat('events');
      return this.event;
    }

    endEvent() {
      if (!this.event) return;
      this.lastEventType = this.event.type;
      this.event = null;
      this.eventCooldown = Math.max(16, 34 - this.stage * 1.5) + this.rng() * 18;
    }

    groundYAt(px, fromY) {
      const tx = Math.floor(px / TILE_SIZE);
      for (let ty = Math.max(0, Math.floor(fromY / TILE_SIZE)); ty < this.level.height; ty++) {
        const ch = this.getTile(tx, ty);
        if (ch === '^') return null;
        if (isSolidTile(ch) || isOneWayTile(ch)) return ty * TILE_SIZE;
      }
      return null;
    }

    // --- Airstrike: a bomber crosses the screen; red markers show where bombs land.
    startAirstrike(ev) {
      const camX = this.camera.x;
      const camY = this.camera.y;
      ev.plane = { x: camX + VIEW_W + 220, y: camY + 50, vx: -165 };
      ev.targets = [];
      ev.hitsAtStart = this.stageHits;
      const n = 6 + Math.min(3, Math.floor(this.stage / 3));
      for (let i = 0; i < n; i++) {
        const x = camX + 40 + ((VIEW_W - 70) * (i + 0.5)) / n + (this.rng() - 0.5) * 20;
        const gy = this.groundYAt(x, camY + 30);
        if (gy !== null) ev.targets.push({ x, gy, dropped: false });
      }
      this.sfx.alarm();
      this.showBanner('AIRSTRIKE!', 'WATCH THE RED MARKERS', '#ff4d4d', 1.8);
    }

    updateAirstrike(ev, dt) {
      const pl = ev.plane;
      pl.x += pl.vx * dt;
      for (const t of ev.targets) {
        if (t.dropped || pl.x > t.x) continue;
        t.dropped = true;
        t.dropT = ev.t;
        this.enemyShots.push({ type: 'bomb', air: true, x: t.x - 4, y: pl.y + 10, w: 8, h: 8, vx: 0, vy: 60, life: 6 });
        this.sfx.enemyShoot();
      }
      const bombsLeft = this.enemyShots.some((s) => s.air);
      if (pl.x < this.camera.x - 140 && ev.targets.every((t) => t.dropped) && !bombsLeft) {
        if (this.stageHits === ev.hitsAtStart) {
          this.award('skyfalling');
          this.spawnPopup(this.player.x + 6, this.player.y - 14, 'NOT A SCRATCH!', '#7fe08a');
        }
        this.endEvent();
      }
    }

    // --- Supply drop: grab the crate before the thief crow carries it away.
    startSupply(ev) {
      const p = this.player;
      let gy = null;
      let x = p.x + 230;
      for (let i = 0; i < 8 && gy === null; i++, x += 16) {
        if (x > (this.level.width - 3) * TILE_SIZE) break;
        gy = this.groundYAt(x, this.camera.y);
      }
      if (gy === null) {
        this.event = null; // nowhere to land: try again later
        this.eventCooldown = 6;
        return;
      }
      ev.crate = { x: x - 7, y: this.camera.y - 20, w: 14, h: 14, vy: 32, landed: false, gy, carrier: null, chute: true };
      ev.thief = null;
      this.sfx.powerup();
      this.showBanner('SUPPLY DROP!', 'GRAB IT BEFORE THE CROWS DO', '#7fd8ff', 1.8);
    }

    updateSupply(ev, dt) {
      const c = ev.crate;
      const p = this.player;
      // thief crow swoops in from the far edge
      if (!ev.thief && ev.t > 2) {
        const right = this.rng() < 0.6;
        const e = this.normalizeEnemy({
          type: 'crow', x: this.camera.x + (right ? VIEW_W + 20 : -34), y: this.camera.y + 26,
          w: 14, h: 14, hp: 1, speed: 0, vx: 0, dir: right ? -1 : 1, fireCooldown: 99,
        });
        e.scripted = true;
        this.level.enemies.push(e);
        ev.thief = e;
        this.spawnPopup(e.x + 7, e.y + 24, 'CAW!', '#ff8c42');
      }
      const th = ev.thief;
      if (th && th.alive && th.scripted) {
        if (c.carrier === th) {
          th.vx = 55 * (th.dir || 1);
          th.x += th.vx * dt;
          th.y -= 48 * dt;
        } else {
          const tx = c.x + c.w / 2 - th.w / 2;
          const ty = c.y - 6;
          const dx = tx - th.x;
          const dy = ty - th.y;
          const d = Math.hypot(dx, dy) || 1;
          const sp = 72 + this.stage * 3;
          th.x += (dx / d) * sp * dt;
          th.y += (dy / d) * sp * dt;
          th.dir = dx >= 0 ? 1 : -1;
          if (rectsOverlap(th, c) && !c.carrier) {
            c.carrier = th;
            c.chute = false;
            this.spawnPopup(th.x + 7, th.y - 6, 'MINE!', '#ff8c42');
          }
        }
      }
      if (c.carrier) {
        if (!c.carrier.alive) {
          c.carrier = null; // shot it: the crate falls
          c.landed = false;
          c.vy = 0;
          this.spawnPopup(c.x + 7, c.y - 8, 'DROPPED IT!', '#7fe08a');
        } else {
          c.x = c.carrier.x;
          c.y = c.carrier.y + 12;
          if (c.carrier.y < this.camera.y - 30) {
            c.carrier.alive = false; // gone with the loot
            this.spawnPopup(p.x + 6, p.y - 14, 'THE CROW STOLE IT!', '#ff5a4f');
            this.endEvent();
            return;
          }
        }
      } else if (!c.landed) {
        if (c.chute) c.y += c.vy * dt;
        else {
          c.vy = Math.min(c.vy + 600 * dt, 320);
          c.y += c.vy * dt;
          c.gy = this.groundYAt(c.x + c.w / 2, c.y) ?? c.gy;
        }
        if (c.y + c.h >= c.gy) {
          c.y = c.gy - c.h;
          c.landed = true;
          c.chute = false;
          this.spawnDust(c.x + 7, c.gy, 3);
        }
        if (c.y > this.level.height * TILE_SIZE) return this.endEvent();
      }
      if (!c.carrier && rectsOverlap(p, c)) {
        const loot = ['hmg', 'spread', 'shield', 'armor'];
        const type = loot[Math.floor(this.rng() * loot.length)];
        this.applyPickup(type, c.x + 7, c.y - 4);
        for (let i = 0; i < 3; i++) this.spawnDynamicSeed(c.x + 3, c.y, (i - 1) * 40, -150, i);
        this.spawnDebris(c.x + 7, c.y + 7, ['#7d8a9c', '#4f6d3a', '#c4d0de'], 6);
        this.spawnPopup(c.x + 7, c.y - 18, 'SUPPLIES SECURED!', '#7fd8ff');
        this.score += 300;
        this.stat('drops');
        this.releaseThief(ev);
        this.endEvent();
        return;
      }
      if (ev.t > 30) {
        this.releaseThief(ev);
        this.endEvent();
      }
    }

    releaseThief(ev) {
      const th = ev.thief;
      if (!th || !th.alive) return;
      th.scripted = false; // becomes an ordinary crow
      th.baseY = th.y;
      th.minX = th.x - 60;
      th.maxX = th.x + 60;
      th.speed = 40;
      th.vx = 40 * (th.dir || 1);
      th.fireCooldown = 2;
    }

    // --- Rat blimp: hovers overhead dropping paratroopers until you shoot it down.
    startBlimp(ev) {
      const camX = this.camera.x;
      const hp = Math.min(24, 10 + 2 * this.stage);
      ev.blimp = {
        x: camX + VIEW_W + 40, y: this.camera.y + 30, w: 64, h: 26, vx: -60, vy: 0,
        hp, maxHp: hp, hurtTimer: 0, state: 'in', hoverX: camX + 200 + this.rng() * 100,
        drops: 0, maxDrops: Math.min(4, 2 + Math.floor(this.stage / 3)), dropTimer: 1, hoverT: 0, rot: 0,
      };
      this.sfx.alarm();
      this.showBanner('RAT BLIMP!', 'SHOOT IT DOWN!', '#ff8c42', 1.8);
    }

    updateBlimp(ev, dt) {
      const B = ev.blimp;
      if (B.hurtTimer > 0) B.hurtTimer = Math.max(0, B.hurtTimer - dt);
      if (B.state === 'in') {
        B.x += B.vx * dt;
        if (B.x <= B.hoverX) B.state = 'hover';
      } else if (B.state === 'hover') {
        B.hoverT += dt;
        B.y += Math.sin(ev.t * 2) * 6 * dt;
        B.dropTimer -= dt;
        if (B.dropTimer <= 0 && B.drops < B.maxDrops) {
          B.drops++;
          B.dropTimer = 1.8;
          this.dropParatrooper(B.x + B.w / 2);
        }
        if (B.drops >= B.maxDrops && B.hoverT > 9) {
          B.state = 'leave';
          this.spawnPopup(B.x + 32, B.y - 6, 'SO LONG, CHICKEN!', '#ff8c42');
        }
      } else if (B.state === 'leave') {
        B.x += 75 * dt;
        B.y -= 12 * dt;
        if (B.x > this.camera.x + VIEW_W + 90) this.endEvent();
      } else if (B.state === 'dead') {
        B.vy = Math.min(B.vy + 260 * dt, 260);
        B.y += B.vy * dt;
        B.x += 20 * dt;
        B.rot += dt * 0.8;
        if (Math.floor(ev.t * 12) !== Math.floor((ev.t - dt) * 12)) {
          this.spawnExplosion(B.x + 10 + this.rng() * 44, B.y + this.rng() * 20, 0.6);
        }
        const gy = this.groundYAt(B.x + B.w / 2, B.y);
        if ((gy !== null && B.y + B.h >= gy) || B.y > this.level.height * TILE_SIZE) {
          this.spawnExplosion(B.x + 32, B.y + 13, 1.8);
          this.triggerShake(5, 0.3);
          this.sfx.explosion();
          this.endEvent();
        }
      }
    }

    dropParatrooper(cx) {
      const walk = this.level.walk;
      if (!walk) return;
      let col = Math.floor(cx / TILE_SIZE);
      const row = walk[col];
      if (row === null || row === undefined) return;
      const open = (c) => walk[c] === row && isSolidTile(this.getTile(c, row)) && !isSolidTile(this.getTile(c, row - 1));
      if (!open(col)) return;
      let lo = col;
      let hi = col;
      while (lo > col - 5 && open(lo - 1)) lo--;
      while (hi < col + 5 && open(hi + 1)) hi++;
      if (hi - lo < 1) return;
      const y = row * TILE_SIZE - 14;
      const minX = lo * TILE_SIZE;
      const maxX = hi * TILE_SIZE + 2;
      const e = this.normalizeEnemy({
        type: 'rat', x: Math.max(minX, Math.min(maxX, cx - 7)), y: this.event.blimp.y + 20,
        minX, maxX, baseY: y, speed: 22, vx: 22, dir: 1, fireCooldown: 1.6,
      });
      e.dropping = true;
      e.vy = 0;
      this.level.enemies.push(e);
      this.stageEnemyTotal++;
    }

    blimpHittable() {
      const ev = this.event;
      return ev && ev.type === 'blimp' && ev.blimp.state !== 'dead' ? ev.blimp : null;
    }

    damageBlimp(dmg, x, y) {
      const B = this.blimpHittable();
      if (!B) return;
      B.hp -= dmg;
      B.hurtTimer = 0.12;
      this.spawnSpark(x, y, '#ffd166');
      if (B.hp > 0) return;
      B.state = 'dead';
      B.vy = -20;
      this.score += 800;
      this.stat('blimps');
      this.sfx.explosion();
      this.triggerShake(4, 0.25);
      this.spawnExplosion(B.x + 32, B.y + 13, 1.5);
      this.spawnPopup(B.x + 32, B.y - 6, 'BLIMP DOWN! +800', '#ffd166');
      for (let i = 0; i < 12; i++) {
        this.spawnDynamicSeed(B.x + 28, B.y + 14, (i - 5.5) * 22, -120 - (i % 3) * 40, i);
      }
    }

    // ------------------------------------------------------------------ banners
    showBanner(text, sub = '', color = '#ffd166', dur = 2) {
      this.banner = { text, sub, color, t0: this.time, dur };
    }

    // ------------------------------------------------------------------ ambushes
    updateAmbushes(dt) {
      const p = this.player;
      const pcx = p.x + p.w / 2;
      for (const A of this.level.ambushes) {
        if (A.state === 'armed') {
          if (pcx > A.triggerX && pcx < A.triggerEnd) this.startAmbush(A);
          continue;
        }
        if (A.state !== 'active') continue;
        A.timer -= dt;
        if (A.timer > 0 || A.spawned.some((e) => e.alive)) continue;
        if (A.wave < A.waves.length) this.spawnAmbushWave(A);
        else this.clearAmbush(A);
      }
    }

    setAmbushWalls(A, ch) {
      for (const wc of [A.x0, A.x1]) {
        for (let y = A.row - 6; y < A.row; y++) this.setTile(wc, y, ch);
      }
    }

    startAmbush(A) {
      A.state = 'active';
      A.wave = 0;
      A.timer = 0.9;
      A.spawned = [];
      this.setAmbushWalls(A, 'S');
      const maxCamX = Math.max(0, this.level.width * TILE_SIZE - VIEW_W);
      this.cameraLock = Math.max(0, Math.min(maxCamX, A.camX));
      this.triggerShake(4, 0.3);
      this.sfx.alarm();
      this.showBanner('AMBUSH!', `SURVIVE ${A.waves.length} WAVE${A.waves.length > 1 ? 'S' : ''}`, '#ff4d4d', 1.8);
      for (const wc of [A.x0, A.x1]) this.spawnDust(wc * TILE_SIZE + 8, A.row * TILE_SIZE, 4);
    }

    spawnAmbushWave(A) {
      const wave = A.waves[A.wave++];
      A.spawned = wave.map((tpl, i) => {
        const e = this.normalizeEnemy(Object.assign({}, tpl, { _norm: false }));
        e.dropping = true;
        e.vy = 0;
        e.y = e.baseY - 170 - i * 34; // staggered landings
        e.fireCooldown = Math.max(e.fireCooldown, 1.2);
        this.level.enemies.push(e);
        return e;
      });
      A.timer = 1.2;
      if (A.waves.length > 1) {
        this.spawnPopup(((A.x0 + A.x1 + 1) * TILE_SIZE) / 2, A.row * TILE_SIZE - 110, `WAVE ${A.wave}/${A.waves.length}`, '#ff8c42');
      }
    }

    clearAmbush(A) {
      A.state = 'cleared';
      this.stat('ambushes');
      this.setAmbushWalls(A, '.');
      this.cameraLock = null;
      this.score += 500;
      this.sfx.powerup();
      this.showBanner('AREA CLEAR!', '+500', '#7fe08a', 1.4);
      // Reward drops into the middle of the arena.
      let type = this.rollPickupType();
      if (type === 'seeds') type = 'armor';
      const cx = ((A.x0 + A.x1 + 1) * TILE_SIZE) / 2;
      this.level.pickups.push({ type, x: cx - 6, y: A.row * TILE_SIZE - 120, w: 12, h: 12, vx: 0, vy: 0, collected: false, age: 0 });
    }

    // ------------------------------------------------------------------ chick cages
    damageCage(c, dmg) {
      if (c.broken) return false;
      c.hp -= dmg;
      c.hurtTimer = 0.15;
      this.spawnDebris(c.x + c.w / 2, c.y + c.h / 2, ['#a8743a', '#6b4423', '#d9a066'], 3);
      if (c.hp <= 0) this.breakCage(c);
      else this.sfx.peck();
      return true;
    }

    breakCage(c) {
      c.broken = true;
      this.stageChicks++;
      this.chicksRescued++;
      this.stat('chicks');
      if (this.char.chickBonus) {
        // Mother hen: every rescued chick brings her extra seeds.
        for (let i = 0; i < this.char.chickBonus; i++) {
          this.spawnDynamicSeed(c.x + 3, c.y, (i - this.char.chickBonus / 2) * 22, -170 - (i % 2) * 30, i);
        }
      }
      this.score += 500;
      const cx = c.x + c.w / 2;
      this.spawnDebris(cx, c.y + c.h / 2, ['#a8743a', '#6b4423', '#d9a066', '#c4d0de'], 9);
      this.spawnBurst(cx, c.y + 4, '#fff3b0', 10, 90);
      this.sfx.chirp();
      this.spawnPopup(cx, c.y - 10, 'CHICK RESCUED! +500', '#fff3b0');
      const dir = this.player.x + this.player.w / 2 < cx ? -1 : 1;
      this.chicks.push({ x: cx - 4, y: c.y + c.h - 8, w: 8, h: 8, vx: 0, vy: -170, dir: -dir, state: 'hop', t: 0 });
      this.onUIUpdate();
    }

    chickGift(ch) {
      const r = this.rng();
      const x = ch.x + 4;
      const y = ch.y - 4;
      if (r < 0.35) {
        for (let i = 0; i < 4; i++) this.spawnDynamicSeed(x - 4, y, (i - 1.5) * 30, -140 - (i % 2) * 30, i);
        return;
      }
      let type = r < 0.55 ? 'heart' : r < 0.75 ? 'armor' : this.rollPickupType();
      if (type === 'seeds') type = 'magnet';
      this.level.pickups.push({ type, x: x - 6, y: y - 8, w: 12, h: 12, vx: ch.dir * 30, vy: -150, collected: false, age: 0 });
    }

    // Caged chicks peep when the hero is near and call out if they get left behind.
    updateCages(dt) {
      const p = this.player;
      const pcx = p.x + p.w / 2;
      this.peepTimer = (this.peepTimer || 0) - dt;
      for (const c of this.level.cages) {
        if (c.broken) continue;
        if (c.hurtTimer > 0) c.hurtTimer = Math.max(0, c.hurtTimer - dt);
        const d = pcx - (c.x + c.w / 2);
        if (Math.abs(d) < 170 && this.peepTimer <= 0) {
          this.sfx.peep();
          this.peepTimer = 2.2;
        }
        if (!c.reminded && d > 280) {
          c.reminded = true;
          this.spawnPopup(pcx, p.y - 16, '<< CHICK LEFT BEHIND!', '#fff3b0');
          this.sfx.peep();
        }
      }
    }

    // Freed chicks hop out, salute the hero, leave a gift and flutter away.
    updateChicks(dt) {
      for (let i = this.chicks.length - 1; i >= 0; i--) {
        const ch = this.chicks[i];
        ch.t += dt;
        if (ch.state === 'hop') {
          ch.vy += PHYSICS.gravity * 0.8 * dt;
          ch.y += ch.vy * dt;
          if (ch.vy > 0 && ch.t > 0.3) {
            ch.state = 'salute';
            ch.t = 0;
            ch.vy = 0;
            this.spawnPopup(ch.x + 4, ch.y - 8, 'THANK YOU!', '#ffd166');
          }
        } else if (ch.state === 'salute') {
          if (ch.t > 0.9) {
            ch.state = 'fly';
            ch.t = 0;
            this.chickGift(ch);
          }
        } else {
          ch.vx = ch.dir * 60;
          ch.vy = -70 - Math.sin(ch.t * 14) * 30;
          ch.x += ch.vx * dt;
          ch.y += ch.vy * dt;
          if (ch.t > 4) this.chicks.splice(i, 1);
        }
      }
    }

    // "Birds of a Feather": every chicken has destroyed Big Cheese.
    checkFlock() {
      const A = this.achievements;
      const GC = global.GameCharacters;
      if (!A || !GC) return;
      if (GC.LIST.every((c) => (A.stats['bosses_' + c.id] || 0) > 0)) this.award('flock');
    }

    // ------------------------------------------------------------------ mission rank
    computeRank() {
      const cages = this.level.cages.length;
      const chickFrac = cages ? this.stageChicks / cages : 1;
      const total = this.stageEnemyTotal;
      const killFrac = total ? Math.min(1, this.stageKills / total) : 1;
      const hitFrac = Math.max(0, 1 - this.stageHits / 3);
      const par = this.stagePar;
      const t = this.time;
      const timeFrac = t <= par ? 1 : Math.max(0, 1 - (t - par) / (par * 1.2));
      const points = Math.round(30 * chickFrac + 25 * killFrac + 25 * hitFrac + 20 * timeFrac);
      const grade = points >= 90 ? 'S' : points >= 75 ? 'A' : points >= 55 ? 'B' : 'C';
      const bonus = { S: 3000, A: 1500, B: 600, C: 0 }[grade];
      return {
        grade,
        points,
        bonus,
        chicks: [this.stageChicks, cages],
        kills: [this.stageKills, total],
        hits: this.stageHits,
        time: Math.round(t),
        par,
      };
    }

    checkCoopProximity() {
      const p = this.player;
      this.nearCoop = this.level.coops.some((c) => rectsOverlap(p, { x: c.x - 10, y: c.y - 24, w: c.w + 20, h: c.h + 10 }));
    }

    checkGoal() {
      if (this.boss && this.boss.state !== 'dead') return;
      if (!rectsOverlap(this.player, this.level.goal)) return;
      this.state = 'won';
      this.score += 1000 * this.stage;
      this.lastRank = this.computeRank();
      this.score += this.lastRank.bonus;
      if (this.stageHits === 0) this.award('untouchable');
      if (this.level.cages.length && this.stageChicks === this.level.cages.length) this.award('nochick');
      if (this.lastRank.grade === 'S') this.award('srank');
      this.stat('missions');
      this.stat('missions_' + this.character);
      if (this.achievements) this.achievements.flush();
      this.saveBest();
      this.sfx.victory();
      this.spawnBurst(this.level.goal.x + 8, this.level.goal.y + 8, '#ffd166', 24, 140);
      this.onUIUpdate();
      this.onEnd('won');
    }
  }

  global.ChickenGameEngine = {
    ChickenGame,
    PHYSICS,
    VIEW_W,
    VIEW_H,
    TILE_SIZE,
    isSolidTile,
    isOneWayTile,
    rectsOverlap,
  };
})(typeof window !== 'undefined' ? window : globalThis);
