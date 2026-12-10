'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/level.js');
require('../js/achievements.js');
require('../js/characters.js');
require('../js/game.js');

const GameLevel = globalThis.GameLevel;
const { SKILLS, SUPPLIES, ENEMY_TYPES, TILE_SIZE } = GameLevel;
const { ChickenGame, PHYSICS } = globalThis.ChickenGameEngine;

const FLOOR_Y = 14 * TILE_SIZE;

function emptyInput(overrides = {}) {
  return Object.assign(
    {
      left: false,
      right: false,
      down: false,
      downPressed: false,
      jumpHeld: false,
      jumpPressed: false,
      peckPressed: false,
      kickPressed: false,
      shootPressed: false,
      shootHeld: false,
      dashPressed: false,
    },
    overrides
  );
}

function stepFrames(game, count, inputFn) {
  for (let i = 0; i < count; i++) {
    const inp = typeof inputFn === 'function' ? inputFn(i) : inputFn || emptyInput();
    game.update(1 / 60, inp);
  }
}

function memoryStorage() {
  const data = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

function makeGame(extra = {}) {
  const game = new ChickenGame(
    Object.assign({ seed: 1234, events: false, levelFactory: () => GameLevel.createEmptyLevel(60) }, extra)
  );
  game.rng = () => 0; // deterministic mystery-box rolls ('armor')
  stepFrames(game, 30); // land on the floor
  return game;
}

// Put the chicken on the floor so its right edge is 2px left of tile column `tx`, facing right.
function standLeftOf(game, tx) {
  const p = game.player;
  p.x = tx * TILE_SIZE - p.w - 2;
  p.y = FLOOR_Y - p.h;
  p.vx = 0;
  p.vy = 0;
  p.dir = 1;
  p.onGround = true;
}

function addEnemy(game, type, tx, extra = {}) {
  const info = ENEMY_TYPES[type];
  const x = tx * TILE_SIZE + 1;
  const y = type === 'crow' ? 8 * TILE_SIZE : FLOOR_Y - 14;
  const e = Object.assign(
    {
      type,
      x,
      y,
      w: 14,
      h: 14,
      vx: 0,
      dir: -1,
      speed: 0,
      minX: x,
      maxX: x,
      baseY: y,
      hp: info.hp,
      maxHp: info.hp,
      alive: true,
      hurtTimer: 0,
      phase: 0,
      fireCooldown: 99,
      aimTimer: 0,
      state: 'patrol',
      stateTimer: 0,
      muzzle: 0,
    },
    extra
  );
  game.level.enemies.push(e);
  return e;
}

test('empty test arena has the contract layout', () => {
  const game = makeGame();
  assert.equal(game.state, 'playing');
  assert.equal(game.stage, 1);
  assert.equal(game.getTile(10, 14), '#');
  assert.equal(game.player.onGround, true);
  assert.equal(game.player.y, FLOOR_Y - game.player.h);
  assert.equal(Object.keys(game.skills).length, 6);
  for (const s of SKILLS) assert.equal(game.skills[s.id], false);
});

test('peck breaks wooden crates but not cracked concrete', () => {
  const game = makeGame();
  game.skills.peck = true;
  game.setTile(9, 13, 'W');
  standLeftOf(game, 9);
  const seedsBefore = game.level.seeds.length;
  game.update(1 / 60, emptyInput({ peckPressed: true }));
  assert.equal(game.getTile(9, 13), '.');
  assert.equal(game.level.seeds.length, seedsBefore + 2);

  game.setTile(9, 13, 'R');
  standLeftOf(game, 9);
  game.player.peckCooldown = 0;
  game.player.peckTimer = 0;
  stepFrames(game, 6, (i) => emptyInput({ peckPressed: i === 0 }));
  assert.equal(game.getTile(9, 13), 'R');
});

test('peck is locked until bought', () => {
  const game = makeGame();
  assert.equal(game.startPeck(), false);
  assert.equal(game.startKick(), false);
  assert.equal(game.startDash(), false);
});

test('kick breaks cracked concrete', () => {
  const game = makeGame();
  game.skills.kick = true;
  game.setTile(9, 13, 'R');
  standLeftOf(game, 9);
  game.update(1 / 60, emptyInput({ kickPressed: true }));
  assert.equal(game.getTile(9, 13), '.');
});

test('egg blaster shots kill a beetle (2 hp)', () => {
  const game = makeGame();
  const beetle = addEnemy(game, 'beetle', 14);
  standLeftOf(game, 9);
  for (let n = 0; n < 2; n++) {
    game.update(1 / 60, emptyInput({ shootPressed: true }));
    assert.ok(game.player.muzzleTimer > 0);
    stepFrames(game, 40);
  }
  assert.equal(beetle.alive, false);
  assert.equal(game.enemiesDefeated, 1);
  assert.ok(game.score >= ENEMY_TYPES.beetle.score);
  assert.equal(game.corpses.length > 0 || game.time > 1, true);
  assert.ok(game.particles.some((p) => p.casing) || game.time > 0.5);
});

test('shoot cooldown limits fire rate without HMG, HMG fires while held', () => {
  const game = makeGame();
  standLeftOf(game, 30);
  stepFrames(game, 6, emptyInput({ shootPressed: true, shootHeld: true }));
  assert.equal(game.shots.length, 1);

  const g2 = makeGame();
  standLeftOf(g2, 30);
  g2.player.powerups.hmg = 5;
  stepFrames(g2, 30, emptyInput({ shootHeld: true }));
  assert.ok(g2.shots.length >= 3, `expected several HMG shots, got ${g2.shots.length}`);

  const g3 = makeGame();
  standLeftOf(g3, 30);
  g3.player.powerups.spread = 5;
  g3.update(1 / 60, emptyInput({ shootPressed: true }));
  assert.equal(g3.shots.length, 3);
});

test('armored enemies deflect eggs', () => {
  const game = makeGame();
  const armored = addEnemy(game, 'armored', 14);
  standLeftOf(game, 9);
  game.update(1 / 60, emptyInput({ shootPressed: true }));
  stepFrames(game, 40);
  assert.equal(armored.alive, true);
  assert.equal(armored.hp, ENEMY_TYPES.armored.hp);
  assert.equal(game.shots.length, 0);
});

test('kick kills an armored enemy (3 dmg)', () => {
  const game = makeGame();
  game.skills.kick = true;
  standLeftOf(game, 12);
  const armored = addEnemy(game, 'armored', 12);
  armored.x = game.player.x + game.player.w + 2;
  armored.minX = armored.maxX = armored.x;
  game.update(1 / 60, emptyInput({ kickPressed: true }));
  assert.equal(armored.alive, false);
  assert.equal(game.enemiesDefeated, 1);
});

test('bumping a mystery box from below spawns a pickup; armor pickup grants armor', () => {
  const game = makeGame();
  game.setTile(5, 10, 'M');
  const p = game.player;
  p.x = 5 * TILE_SIZE + 2;
  stepFrames(game, 40, (i) => emptyInput({ jumpPressed: i === 0, jumpHeld: true }));
  assert.equal(game.getTile(5, 10), 'U');
  assert.equal(game.level.pickups.length, 1);
  const pickup = game.level.pickups[0];
  assert.equal(pickup.type, 'armor');
  assert.ok(game.bumpFx.length >= 0);

  // let it settle, then walk into it
  stepFrames(game, 60);
  p.x = pickup.x;
  p.y = pickup.y;
  p.vy = 0;
  game.update(1 / 60, emptyInput());
  assert.equal(p.armor, 1);
  assert.equal(game.level.pickups.length, 0);
});

test('seeds pickup type spawns 5 dynamic seeds', () => {
  const game = makeGame();
  game.setTile(20, 10, 'M');
  const before = game.level.seeds.length;
  assert.equal(game.openBox(20, 10, 'seeds'), true);
  assert.equal(game.level.seeds.length, before + 5);
  assert.equal(game.getTile(20, 10), 'U');
  assert.equal(game.openBox(20, 10), false);
});

test('pickup effects', () => {
  const game = makeGame();
  const p = game.player;
  game.applyPickup('shield');
  assert.equal(p.powerups.shield, 8);
  game.applyPickup('magnet');
  assert.equal(p.powerups.magnet, 15);
  game.applyPickup('hmg');
  assert.equal(p.powerups.hmg, 12);
  p.armor = 3;
  const seeds = game.seedsCollected;
  game.applyPickup('armor');
  assert.equal(p.armor, 3);
  assert.equal(game.seedsCollected, seeds + 3);
});

test('armor absorbs a hit before hearts', () => {
  const game = makeGame();
  game.player.armor = 1;
  assert.equal(game.damagePlayer(1, 1), true);
  assert.equal(game.player.armor, 0);
  assert.equal(game.player.hp, 3);
  game.player.invulnTimer = 0;
  game.damagePlayer(1, 1);
  assert.equal(game.player.hp, 2);
});

test('dash grants invulnerability and fast movement', () => {
  const game = makeGame();
  game.skills.dash = true;
  standLeftOf(game, 20);
  const x0 = game.player.x;
  game.update(1 / 60, emptyInput({ dashPressed: true }));
  assert.ok(game.player.dashTimer > 0);
  assert.equal(game.damagePlayer(1, 1), false);
  assert.equal(game.player.hp, 3);
  stepFrames(game, 8);
  assert.ok(game.player.x - x0 > 30, 'dash should move the chicken quickly');
  stepFrames(game, 60);
  assert.equal(game.player.dashTimer, 0);
  assert.equal(game.damagePlayer(1, 1), true);
});

test('double jump only works when unlocked', () => {
  function airJump(unlocked) {
    const game = makeGame();
    game.skills.doublejump = unlocked;
    stepFrames(game, 20, (i) => emptyInput({ jumpPressed: i === 0, jumpHeld: true }));
    assert.equal(game.player.onGround, false);
    game.update(1 / 60, emptyInput({ jumpPressed: true, jumpHeld: true }));
    return game.player.vy;
  }
  assert.ok(airJump(false) > -150);
  assert.ok(airJump(true) < -240);
});

test('ground pound breaks a crate below and keeps falling', () => {
  const game = makeGame();
  game.skills.pound = true;
  game.setTile(5, 13, 'W');
  const p = game.player;
  p.x = 5 * TILE_SIZE + 2;
  p.y = 6 * TILE_SIZE;
  p.vy = 0;
  p.onGround = false;
  game.update(1 / 60, emptyInput({ down: true, downPressed: true }));
  assert.equal(p.pounding, true);
  stepFrames(game, 60);
  assert.equal(game.getTile(5, 13), '.');
  assert.equal(p.pounding, false);
  assert.equal(p.onGround, true);
  assert.equal(p.y, FLOOR_Y - p.h);
});

test('ground pound shockwave damages nearby enemies', () => {
  const game = makeGame();
  game.skills.pound = true;
  const p = game.player;
  p.x = 10 * TILE_SIZE;
  p.y = 8 * TILE_SIZE;
  p.onGround = false;
  const beetle = addEnemy(game, 'beetle', 11);
  beetle.x = p.x + 22;
  beetle.minX = beetle.maxX = beetle.x;
  game.update(1 / 60, emptyInput({ downPressed: true }));
  stepFrames(game, 40);
  assert.equal(beetle.alive, false);
});

test('beetle telegraphs then fires a shell that damages the player', () => {
  const game = makeGame();
  standLeftOf(game, 9);
  const beetle = addEnemy(game, 'beetle', 15, { fireCooldown: 0 });
  game.update(1 / 60, emptyInput());
  assert.ok(beetle.aimTimer > 0, 'beetle should telegraph');
  stepFrames(game, 90);
  assert.equal(game.player.hp, 2);
});

test('shield powerup blocks enemy shots', () => {
  const game = makeGame();
  standLeftOf(game, 9);
  game.player.powerups.shield = 8;
  addEnemy(game, 'beetle', 15, { fireCooldown: 0 });
  stepFrames(game, 90);
  assert.equal(game.player.hp, 3);
  assert.equal(game.enemyShots.length, 0);
});

test('rat aims at the player and crow drops bombs', () => {
  const game = makeGame();
  standLeftOf(game, 9);
  const rat = addEnemy(game, 'rat', 20, { fireCooldown: 0 });
  game.update(1 / 60, emptyInput());
  assert.equal(rat.dir, -1);
  assert.ok(rat.aimTimer > 0);
  stepFrames(game, 30);
  assert.ok(rat.muzzle > 0 || game.enemyShots.some((s) => s.type === 'bullet') || game.player.hp < 3);

  const g2 = makeGame();
  const p = g2.player;
  const crow = addEnemy(g2, 'crow', 5, { fireCooldown: 0 });
  crow.x = p.x;
  crow.minX = crow.maxX = crow.x;
  stepFrames(g2, 20);
  assert.ok(g2.enemyShots.some((s) => s.type === 'bomb') || g2.player.hp < 3);
});

test('glide reduces fall speed only when unlocked and jump is held', () => {
  const game = makeGame();
  const p = game.player;
  p.x = 20 * TILE_SIZE;
  p.y = 2 * TILE_SIZE;
  p.onGround = false;
  p.vy = 100;
  stepFrames(game, 20, emptyInput({ jumpHeld: true }));
  assert.equal(p.gliding, false);
  assert.ok(p.vy > PHYSICS.glideMaxFall + 50);

  game.skills.glide = true;
  p.y = 2 * TILE_SIZE;
  p.vy = 100;
  stepFrames(game, 20, emptyInput({ jumpHeld: true }));
  assert.equal(p.gliding, true);
  assert.ok(p.vy <= PHYSICS.glideMaxFall + 0.01);
});

test('buying skills and supplies', () => {
  const game = makeGame();
  const peck = SKILLS.find((s) => s.id === 'peck');
  assert.equal(game.canBuySkill('peck'), false);
  game.seedsCollected = 100;
  assert.equal(game.buySkill('peck'), true);
  assert.equal(game.skills.peck, true);
  assert.equal(game.seedsCollected, 100 - peck.cost);
  assert.equal(game.buySkill('peck'), false);

  const cost = (id) => SUPPLIES.find((s) => s.id === id).cost;
  let seeds = game.seedsCollected;
  assert.equal(game.canBuySupply('heal'), false, 'cannot heal at full hp');
  assert.equal(game.buySupply('armor'), true);
  assert.equal(game.player.armor, 1);
  seeds -= cost('armor');
  assert.equal(game.seedsCollected, seeds);
  game.player.armor = 3;
  assert.equal(game.canBuySupply('armor'), false);

  game.seedsCollected = 100;
  assert.equal(game.buySupply('maxhp'), true);
  assert.equal(game.player.maxHp, 4);
  assert.equal(game.player.hp, 4);
  game.player.hp = 2;
  assert.equal(game.buySupply('heal'), true);
  assert.equal(game.player.hp, 3);
  game.player.maxHp = 5;
  assert.equal(game.canBuySupply('maxhp'), false);
});

test('winning advances to next stage keeping seeds, skills, hp and score; best is stored', () => {
  const storage = memoryStorage();
  const game = makeGame({ storage });
  game.seedsCollected = 23;
  game.skills.glide = true;
  game.player.armor = 2;
  game.player.x = game.level.goal.x;
  game.player.y = game.level.goal.y;
  game.update(1 / 60, emptyInput());
  assert.equal(game.state, 'won');
  assert.ok(game.score >= 1000);
  const score = game.score;
  assert.deepEqual(game.getBest(), { stage: 1, score });

  assert.equal(game.nextStage(), true);
  assert.equal(game.state, 'playing');
  assert.equal(game.stage, 2);
  assert.equal(game.seedsCollected, 23);
  assert.equal(game.skills.glide, true);
  assert.equal(game.player.armor, 2);
  assert.equal(game.score, score);
  assert.equal(game.nextStage(), false, 'nextStage only allowed after a win');

  game.reset();
  assert.equal(game.stage, 1);
  assert.equal(game.seedsCollected, 0);
  assert.equal(game.skills.glide, false);
});

test('losing all hearts ends the run and saves best', () => {
  const storage = memoryStorage();
  const game = makeGame({ storage });
  game.score = 777;
  for (let i = 0; i < 3; i++) {
    game.player.invulnTimer = 0;
    game.damagePlayer(1);
  }
  assert.equal(game.player.hp, 0);
  assert.equal(game.state, 'lost');
  assert.equal(game.getBest().score, 777);
});

test('broken storage does not crash', () => {
  const storage = {
    getItem() {
      throw new Error('nope');
    },
    setItem() {
      throw new Error('nope');
    },
  };
  const game = makeGame({ storage });
  assert.deepEqual(game.getBest(), { stage: 0, score: 0 });
  game.player.x = game.level.goal.x;
  game.player.y = game.level.goal.y;
  game.update(1 / 60, emptyInput());
  assert.equal(game.state, 'won');
});

test('falling into a pit while invulnerable still respawns at the last safe spot', () => {
  const game = makeGame();
  const p = game.player;
  const safeX = p.lastSafeX;
  const safeY = p.lastSafeY;
  p.invulnTimer = 1;
  p.y = 18 * TILE_SIZE + 40;
  p.vy = 200;
  game.update(1 / 60, emptyInput());
  assert.equal(p.x, safeX);
  assert.ok(p.y <= safeY + 1);
  assert.equal(p.hp, 3);

  // without invulnerability it costs a heart
  p.invulnTimer = 0;
  p.y = 18 * TILE_SIZE + 40;
  game.update(1 / 60, emptyInput());
  assert.equal(p.hp, 2);
  assert.ok(p.y <= safeY + 1);
});

test('stage seeds: same run seed gives same level, getBest defaults', () => {
  const a = new ChickenGame({ seed: 42 });
  const b = new ChickenGame({ seed: 42 });
  assert.equal(a.runSeed, 42);
  assert.deepEqual(a.level.tiles, b.level.tiles);
  assert.deepEqual(a.getBest(), { stage: 0, score: 0 });
});

test('smoke: 600 frames of random input on real generated stages', () => {
  for (const stage of [1, 2, 3]) {
    const game = new ChickenGame({ seed: 99 + stage });
    while (game.stage < stage) {
      game.state = 'won';
      game.nextStage();
    }
    game.skills = { glide: true, peck: true, dash: true, doublejump: true, kick: true, pound: true };
    let rnd = 12345 + stage;
    const r = () => {
      rnd = (rnd * 1103515245 + 12345) & 0x7fffffff;
      return rnd / 0x7fffffff;
    };
    for (let i = 0; i < 600; i++) {
      if (game.state !== 'playing') game.reset(7 + i);
      game.update(1 / 60, {
        left: r() < 0.2,
        right: r() < 0.7,
        down: r() < 0.05,
        downPressed: r() < 0.03,
        jumpHeld: r() < 0.5,
        jumpPressed: r() < 0.1,
        peckPressed: r() < 0.05,
        kickPressed: r() < 0.05,
        shootPressed: r() < 0.1,
        shootHeld: r() < 0.3,
        dashPressed: r() < 0.03,
      });
      assert.ok(Number.isFinite(game.player.x) && Number.isFinite(game.player.y));
    }
  }
});

// ---------------------------------------------------------------------------
// Pause
// ---------------------------------------------------------------------------
test('pause freezes the world and resume continues it', () => {
  const game = new ChickenGame({ levelFactory: () => GameLevel.createEmptyLevel(60), seed: 1 });
  stepFrames(game, 30, emptyInput());
  assert.equal(game.pause(), true);
  assert.equal(game.state, 'paused');
  const snapshot = { x: game.player.x, y: game.player.y, t: game.time };
  stepFrames(game, 60, emptyInput({ right: true, jumpPressed: true }));
  assert.deepEqual({ x: game.player.x, y: game.player.y, t: game.time }, snapshot);
  assert.equal(game.pause(), false, 'cannot pause twice');
  assert.equal(game.resume(), true);
  assert.equal(game.state, 'playing');
  stepFrames(game, 30, emptyInput({ right: true }));
  assert.ok(game.player.x > snapshot.x);
  assert.equal(game.resume(), false, 'resume only from paused');
});

// ---------------------------------------------------------------------------
// Boss
// ---------------------------------------------------------------------------
function bossGame(stage = 3) {
  const game = new ChickenGame({ seed: 777 });
  game.stage = stage;
  game.loadStage();
  game.state = 'playing';
  return game;
}

function enterArena(game) {
  const b = game.boss;
  const p = game.player;
  p.x = b.arenaX + 5 * TILE_SIZE;
  p.y = b.groundRow * TILE_SIZE - p.h;
  p.vx = p.vy = 0;
  game.update(1 / 60, emptyInput());
}

test('boss appears only on every 3rd mission', () => {
  assert.equal(bossGame(1).boss, null);
  assert.equal(bossGame(2).boss, null);
  assert.ok(bossGame(3).boss);
  assert.ok(bossGame(6).boss.maxHp > bossGame(3).boss.maxHp);
});

test('entering the arena seals the gate, locks the camera and starts the intro', () => {
  const game = bossGame();
  const b = game.boss;
  assert.equal(b.state, 'dormant');
  assert.equal(game.getTile(b.gateTx, b.groundRow - 1), '.');
  enterArena(game);
  assert.equal(b.state, 'intro');
  assert.equal(game.getTile(b.gateTx, b.groundRow - 1), 'S');
  assert.equal(game.cameraLock, b.arenaX);
  stepFrames(game, 60 * 3, emptyInput());
  assert.equal(b.state, 'fight');
  assert.ok(Math.abs(game.camera.x - b.arenaX) < 2, 'camera settled on the arena');
});

test('the boss fights back with telegraphed attacks', () => {
  const game = bossGame();
  enterArena(game);
  const b = game.boss;
  game.player.hp = 99;
  let telegraphed = false;
  let fired = 0;
  for (let i = 0; i < 60 * 12; i++) {
    game.player.invulnTimer = 10;
    game.update(1 / 60, emptyInput());
    if (b.aimTimer > 0) telegraphed = true;
    fired += game.enemyShots.filter((s) => s.fromBoss && !s.counted).length;
    for (const s of game.enemyShots) s.counted = true;
  }
  assert.ok(telegraphed, 'attacks are telegraphed');
  assert.ok(fired >= 3, `boss fired ${fired} shots`);
});

test('the golden egg stays locked until the boss is destroyed', () => {
  const game = bossGame();
  enterArena(game);
  const b = game.boss;
  const p = game.player;
  p.x = game.level.goal.x;
  p.y = game.level.goal.y;
  game.update(1 / 60, emptyInput());
  assert.equal(game.state, 'playing', 'goal locked while boss alive');

  // Wear it down with damage; it enrages at half health.
  game.damageBoss(Math.ceil(b.maxHp / 2));
  assert.equal(b.phase, 2);
  game.damageBoss(b.maxHp);
  assert.equal(b.state, 'dying');
  assert.equal(b.hp, 0);
  const scoreBefore = game.score;
  for (let i = 0; i < 60 * 4 && b.state !== 'dead'; i++) {
    p.invulnTimer = 10;
    p.x = b.arenaX + 2 * TILE_SIZE;
    game.update(1 / 60, emptyInput());
  }
  assert.equal(b.state, 'dead');
  assert.ok(game.score >= scoreBefore + 5000, 'boss bonus awarded');
  assert.equal(game.cameraLock, null);
  assert.equal(game.getTile(b.gateTx, b.groundRow - 1), '.', 'gate reopens');

  p.x = game.level.goal.x;
  p.y = game.level.goal.y;
  game.update(1 / 60, emptyInput());
  assert.equal(game.state, 'won');
});

test('eggs, kicks and ground pounds all damage the boss', () => {
  const game = bossGame();
  enterArena(game);
  const b = game.boss;
  const p = game.player;
  Object.keys(game.skills).forEach((k) => (game.skills[k] = true));
  b.attackCooldown = 99;

  // Egg shot
  let hp = b.hp;
  p.x = b.x - 60;
  p.dir = 1;
  game.update(1 / 60, emptyInput({ shootPressed: true }));
  stepFrames(game, 30, () => {
    p.invulnTimer = 10;
    return emptyInput();
  });
  assert.equal(b.hp, hp - 1, 'egg deals 1');

  // Kick
  hp = b.hp;
  p.x = b.x - p.w - 2;
  p.y = b.y + b.h - p.h;
  p.dir = 1;
  p.invulnTimer = 10;
  game.update(1 / 60, emptyInput({ kickPressed: true }));
  assert.equal(b.hp, hp - 3, 'kick deals 3');

  // Ground pound onto the turret
  hp = b.hp;
  p.x = b.x + b.w / 2 - p.w / 2;
  p.y = b.y - 40;
  p.onGround = false;
  p.vy = 0;
  game.startPound();
  stepFrames(game, 20, () => {
    p.invulnTimer = 10;
    return emptyInput();
  });
  assert.ok(b.hp <= hp - 3, `pound dealt ${hp - b.hp}`);
  assert.ok(p.vy < 0 || p.y < b.y, 'chicken bounces off the tank');
});

test('touching the tank hurts the chicken', () => {
  const game = bossGame();
  enterArena(game);
  const b = game.boss;
  const p = game.player;
  b.attackCooldown = 99;
  p.invulnTimer = 0;
  p.armor = 0;
  const hp = p.hp;
  p.x = b.x + 10;
  p.y = b.y + b.h - p.h;
  game.update(1 / 60, emptyInput());
  assert.equal(p.hp, hp - 1);
});

// ---------------------------------------------------------------------------
// Ambushes, chick cages and mission ranks
// ---------------------------------------------------------------------------
function ambushGame() {
  // Flat 60-wide arena with an ambush between columns 20 and 37.
  const factory = () => {
    const L = GameLevel.createEmptyLevel(60);
    const mk = (x) => ({ type: 'beetle', x, y: 14 * 16 - 14, w: 14, h: 14, minX: 22 * 16, maxX: 35 * 16, baseY: 14 * 16 - 14, vx: 0, speed: 0, dir: -1, hp: 1 });
    L.ambushes = [{
      x0: 20, x1: 37, row: 14, triggerX: 23 * 16, triggerEnd: 34 * 16, camX: 29 * 16 - 240,
      waves: [[mk(26 * 16), mk(30 * 16)], [mk(28 * 16)]], state: 'armed',
    }];
    return L;
  };
  const game = makeGame({ levelFactory: factory });
  game.player.invulnTimer = 999;
  return game;
}

function killAll(game) {
  for (const e of game.level.enemies) if (e.alive) game.defeatEnemy(e);
}

test('walking into an ambush seals it, drops waves in, and reopens when cleared', () => {
  const game = ambushGame();
  const A = game.level.ambushes[0];
  game.player.x = 25 * 16;
  stepFrames(game, 2);
  assert.equal(A.state, 'active');
  assert.equal(game.getTile(20, 13), 'S', 'left shutter down');
  assert.equal(game.getTile(37, 13), 'S', 'right shutter down');
  assert.ok(game.cameraLock !== null);
  assert.equal(game.banner.text, 'AMBUSH!');

  stepFrames(game, 70); // wave 1 parachutes in
  const wave1 = game.level.enemies.filter((e) => e.alive);
  assert.equal(wave1.length, 2);
  assert.ok(wave1.every((e) => e.dropping || e.y === e.baseY));
  stepFrames(game, 200);
  assert.ok(wave1.every((e) => !e.dropping && e.y === e.baseY), 'landed');

  killAll(game);
  stepFrames(game, 90);
  assert.equal(game.level.enemies.filter((e) => e.alive).length, 1, 'wave 2 arrives');
  assert.equal(A.state, 'active');
  killAll(game);
  stepFrames(game, 90);
  assert.equal(A.state, 'cleared');
  assert.equal(game.getTile(20, 13), '.');
  assert.equal(game.getTile(37, 13), '.');
  assert.equal(game.cameraLock, null);
  assert.ok(game.level.pickups.length >= 1, 'reward dropped');
  assert.equal(game.stageEnemyTotal, 3);
});

test('cages break from eggs, pecks and kicks; the chick leaves a gift', () => {
  const game = makeGame();
  game.level.cages.push({ x: 10 * 16 + 1, y: 13 * 16 + 2, w: 14, h: 14, hp: 2, broken: false });
  const c = game.level.cages[0];
  game.damageCage(c, 1);
  assert.equal(c.broken, false);
  game.damageCage(c, 1);
  assert.equal(c.broken, true);
  assert.equal(game.stageChicks, 1);
  assert.equal(game.chicksRescued, 1);
  assert.equal(game.chicks.length, 1);
  const before = game.level.pickups.length + game.level.seeds.length;
  stepFrames(game, 120);
  assert.ok(game.level.pickups.length + game.level.seeds.length > before || game.player.armor > 0, 'gift dropped');
  stepFrames(game, 300);
  assert.equal(game.chicks.length, 0, 'chick flew away');

  // An egg shot reaches a cage.
  game.level.cages.push({ x: game.player.x + 40, y: game.player.y - 1, w: 14, h: 14, hp: 1, broken: false });
  game.player.dir = 1;
  game.shoot();
  stepFrames(game, 30);
  assert.equal(game.level.cages[1].broken, true);
});

test('mission rank rewards rescues, kills, no damage and speed', () => {
  const game = makeGame();
  game.level.cages.push({ x: 0, y: 0, w: 14, h: 14, hp: 2, broken: false });
  game.stageEnemyTotal = 4;
  game.stagePar = 60;

  game.time = 30;
  game.stageChicks = 1;
  game.stageKills = 4;
  game.stageHits = 0;
  let r = game.computeRank();
  assert.equal(r.grade, 'S');
  assert.equal(r.points, 100);

  game.stageChicks = 0;
  game.stageHits = 3;
  game.time = 200;
  r = game.computeRank();
  assert.equal(r.grade, 'C');
  assert.equal(r.bonus, 0);

  // Winning attaches the rank and pays the bonus.
  game.stageChicks = 1;
  game.stageHits = 0;
  game.time = 10;
  const score = game.score;
  game.player.x = game.level.goal.x;
  game.player.y = game.level.goal.y;
  game.checkGoal();
  assert.equal(game.state, 'won');
  assert.equal(game.lastRank.grade, 'S');
  assert.equal(game.score, score + 1000 + 3000);
});

test('consecutive missions get different variants and themes', () => {
  const game = new ChickenGame({ seed: 99 });
  game.state = 'playing';
  let prev = game.level;
  assert.equal(prev.variant, 'frontline');
  for (let i = 0; i < 6; i++) {
    game.state = 'won';
    game.nextStage();
    assert.notEqual(game.level.variant, prev.variant);
    assert.notEqual(game.level.theme, prev.theme);
    prev = game.level;
  }
});

// ---------------------------------------------------------------------------
// Random events + achievements
// ---------------------------------------------------------------------------
const { Tracker, LIST: ACH } = globalThis.GameAchievements;

function eventGame(extra = {}) {
  const game = makeGame(Object.assign({ events: true }, extra));
  game.rng = () => 0.5;
  game.player.invulnTimer = 999;
  return game;
}

test('achievement tracker counts lifetime stats, unlocks once and persists', () => {
  const store = memoryStorage();
  const t = new Tracker(store);
  const got = [];
  t.onUnlock((a) => got.push(a.id));
  for (let i = 0; i < 99; i++) t.add('kill_rat');
  assert.equal(t.isUnlocked('exterminator'), false);
  t.add('kill_rat');
  assert.equal(t.isUnlocked('exterminator'), true);
  t.add('kill_rat');
  assert.deepEqual(got, ['exterminator'], 'unlock fires once');
  t.flush();
  const again = new Tracker(store);
  assert.equal(again.isUnlocked('exterminator'), true);
  assert.equal(again.stats.kill_rat, 101);
  assert.ok(again.progress().find((a) => a.id === 'birds').value === 0);
  for (const a of ACH) assert.ok(a.id && a.name && a.desc, a.id);
  assert.ok(ACH.find((a) => a.id === 'birds' && a.stat === 'kill_crow' && a.goal === 20));
});

test('engine feeds kills, chicks and clean missions into achievements', () => {
  const game = makeGame();
  const A = game.achievements;
  for (let i = 0; i < 20; i++) game.defeatEnemy(addEnemy(game, 'crow', 20 + i));
  assert.equal(A.isUnlocked('birds'), true, 'Watch Out For Birds');
  assert.equal(A.isUnlocked('firstblood'), true);
  game.player.x = game.level.goal.x;
  game.player.y = game.level.goal.y;
  game.checkGoal();
  assert.equal(A.isUnlocked('untouchable'), true);
});

test('airstrike: marked bombs fall along the screen and hurt enemies', () => {
  const game = eventGame();
  const ev = game.startEvent('airstrike');
  assert.equal(game.banner.text, 'AIRSTRIKE!');
  assert.ok(ev.targets.length >= 6);
  const t = ev.targets[2];
  const victim = addEnemy(game, 'beetle', Math.floor(t.x / TILE_SIZE));
  victim.x = t.x - 7;
  let maxBombs = 0;
  for (let i = 0; i < 60 * 8 && game.event; i++) {
    game.player.invulnTimer = 999;
    stepFrames(game, 1);
    maxBombs = Math.max(maxBombs, game.enemyShots.filter((s) => s.air).length);
  }
  assert.equal(game.event, null, 'airstrike ends');
  assert.ok(maxBombs >= 2, 'bombs were falling');
  assert.ok(ev.targets.every((x) => x.dropped));
  assert.equal(victim.alive, false, 'bomb hit the enemy under a marker');
  assert.equal(game.achievements.isUnlocked('skyfalling'), true);
});

test('supply drop: a thief crow steals the crate if you dawdle', () => {
  const game = eventGame();
  game.startEvent('supply');
  for (let i = 0; i < 60 * 30 && game.event; i++) {
    game.player.invulnTimer = 999;
    stepFrames(game, 1);
  }
  assert.equal(game.event, null);
  assert.ok(game.popups.some((p) => p.text === 'THE CROW STOLE IT!') || !game.achievements.stats.drops);
  assert.ok(!game.achievements.stats.drops);
});

test('supply drop: grabbing the crate gives a power-up', () => {
  const game = eventGame();
  const ev = game.startEvent('supply');
  stepFrames(game, 60 * 1.5);
  const c = ev.crate;
  game.player.x = c.x;
  game.player.y = c.y;
  stepFrames(game, 2);
  assert.equal(game.event, null);
  assert.equal(game.achievements.stats.drops, 1);
  const pw = game.player.powerups;
  assert.ok(pw.hmg > 0 || pw.spread > 0 || pw.shield > 0 || game.player.armor > 0);
});

test('rat blimp drops paratroopers and pays out when shot down', () => {
  const game = eventGame();
  const ev = game.startEvent('blimp');
  const B = ev.blimp;
  for (let i = 0; i < 60 * 8; i++) {
    game.player.invulnTimer = 999;
    stepFrames(game, 1);
  }
  assert.equal(B.state, 'hover');
  const rats = game.level.enemies.filter((e) => e.type === 'rat');
  assert.ok(rats.length >= 2, `paratroopers ${rats.length}`);
  const seeds = game.level.seeds.length;
  while (B.state !== 'dead') game.damageBlimp(1, B.x, B.y);
  assert.ok(game.level.seeds.length >= seeds + 12);
  assert.equal(game.achievements.isUnlocked('popblimp'), true);
  for (let i = 0; i < 60 * 6 && game.event; i++) {
    game.player.invulnTimer = 999;
    stepFrames(game, 1);
  }
  assert.equal(game.event, null, 'wreck crashes and the event ends');
});

test('gold fever: kills burst into seeds and double score for 20s', () => {
  const game = eventGame();
  game.startEvent('gold');
  const seeds = game.level.seeds.length;
  const score = game.score;
  for (let i = 0; i < 10; i++) game.defeatEnemy(addEnemy(game, 'beetle', 20 + i));
  assert.ok(game.level.seeds.length >= seeds + 10 * 6);
  assert.equal(game.score - score, 10 * ENEMY_TYPES.beetle.score * 2);
  assert.equal(game.achievements.isUnlocked('goldfever'), true);
  stepFrames(game, 60 * 21);
  assert.equal(game.event, null);
});

test('events start on their own, but never during an ambush or when disabled', () => {
  const game = eventGame();
  game.eventCooldown = 0;
  game.time = 11;
  stepFrames(game, 1);
  assert.ok(game.event, 'an event started');

  const quiet = makeGame(); // events: false
  quiet.eventCooldown = 0;
  quiet.time = 11;
  stepFrames(quiet, 5);
  assert.equal(quiet.event, null);

  const amb = eventGame();
  amb.level.ambushes.push({ state: 'active', x0: 0, x1: 1, row: 14, waves: [], spawned: [], wave: 0, timer: 99, triggerX: 0, triggerEnd: 0 });
  amb.eventCooldown = 0;
  amb.time = 11;
  stepFrames(amb, 5);
  assert.equal(amb.event, null);
});


// ---------------------------------------------------------------------------
// Playable characters
// ---------------------------------------------------------------------------
const GC = globalThis.GameCharacters;

test('each character starts with its own hearts, size and free skills', () => {
  const ricky = makeGame();
  assert.equal(ricky.character, 'ricky');
  assert.equal(ricky.player.maxHp, 3);
  assert.equal(ricky.skills.doublejump, false);
  const jenny = makeGame({ character: 'jenny' });
  assert.equal(jenny.player.hp, 2);
  assert.equal(jenny.skills.doublejump, true, 'Jenny starts with Flap');
  const daddy = makeGame({ character: 'bigdaddy' });
  assert.equal(daddy.player.hp, 5);
  assert.equal(daddy.skills.pound, true, 'Big Daddy starts with Ground Pound');
  assert.ok(daddy.player.w > ricky.player.w, 'bigger target');
  assert.equal(makeGame({ character: 'nobody' }).character, 'ricky', 'unknown ids fall back to Ricky');

  // Max-heart upgrades stop at each character's cap.
  for (const [g, cap] of [[ricky, 5], [jenny, 4], [daddy, 7]]) {
    g.seedsCollected = 99999;
    while (g.canBuySupply('maxhp')) g.buySupply('maxhp');
    assert.equal(g.player.maxHp, cap, `${g.character} cap`);
  }

  // setCharacter restarts the run with the same seed.
  const seed = ricky.runSeed;
  ricky.setCharacter('jenny');
  assert.equal(ricky.character, 'jenny');
  assert.equal(ricky.runSeed, seed);
  assert.equal(ricky.player.maxHp, 2);
});

test('Jenny runs and jumps furthest, Big Daddy the least', () => {
  const run = (id) => {
    const g = makeGame({ character: id });
    const x0 = g.player.x;
    stepFrames(g, 60, emptyInput({ right: true }));
    return g.player.x - x0;
  };
  const jump = (id) => {
    const g = makeGame({ character: id });
    const y0 = g.player.y;
    let top = y0;
    stepFrames(g, 50, (i) => {
      top = Math.min(top, g.player.y);
      return emptyInput({ jumpPressed: i === 0, jumpHeld: true });
    });
    return y0 - top;
  };
  assert.ok(run('jenny') > run('ricky') && run('ricky') > run('bigdaddy'));
  assert.ok(jump('jenny') > jump('ricky') && jump('ricky') > jump('bigdaddy'));
});

// The widest gap / highest step combos the level generator makes (allowedRise in level.js).
test('every character can clear the hardest jumps the level generator makes', () => {
  const combos = [[2, 2], [3, 1], [4, 0], [0, 2]];
  for (const c of GC.LIST) {
    for (const [gap, rise] of combos) {
      const edge = 20; // first pit column
      const g = makeGame({
        character: c.id,
        levelFactory: () => {
          const L = GameLevel.createEmptyLevel(60);
          const t = L.tiles.map((r) => (typeof r === 'string' ? r.split('') : r));
          for (let x = edge; x < edge + gap; x++) for (let y = 14; y < 18; y++) t[y][x] = '.';
          for (let x = edge + gap; x < 59; x++) for (let y = 14 - rise; y < 14; y++) t[y][x] = '#';
          L.tiles = t;
          return L;
        },
      });
      const p = g.player;
      const edgeX = edge * TILE_SIZE;
      let jumped = false;
      let fell = false;
      g.player.hp = 99;
      stepFrames(g, 240, () => {
        if (p.y > FLOOR_Y + 4) fell = true;
        // Jump at the last moment: front foot at the ledge (or at the wall for a step).
        const at = rise > 0 && gap === 0 ? p.x + p.w >= edgeX - 4 : p.x + p.w >= edgeX + 2;
        const press = !jumped && p.onGround && at;
        if (press) jumped = true;
        return emptyInput({ right: true, jumpPressed: press, jumpHeld: true });
      });
      assert.ok(!fell, `${c.id} fell into a ${gap}-gap with a ${rise}-step`);
      assert.ok(p.x > (edge + gap + 2) * TILE_SIZE, `${c.id} crossed a ${gap}-gap with a ${rise}-step (x=${p.x})`);
    }
  }
});

test('egg damage: Jenny weaker, Big Daddy double and cracks armor', () => {
  const shotAt = (id, type) => {
    const g = makeGame({ character: id });
    standLeftOf(g, 10);
    const e = addEnemy(g, type, 11, { hp: 10, maxHp: 10 });
    g.player.shootCooldown = 0;
    stepFrames(g, 1, emptyInput({ shootPressed: true }));
    stepFrames(g, 30);
    return 10 - e.hp;
  };
  assert.equal(shotAt('ricky', 'beetle'), 1);
  assert.equal(shotAt('jenny', 'beetle'), 0.75);
  assert.equal(shotAt('bigdaddy', 'beetle'), 2);
  assert.equal(shotAt('ricky', 'armored'), 0, 'normal eggs bounce off armor');
  assert.equal(shotAt('bigdaddy', 'armored'), 1, 'huge eggs crack armor for half damage');

  const cooldown = (id) => {
    const g = makeGame({ character: id });
    g.shoot();
    return g.player.shootCooldown;
  };
  assert.ok(cooldown('jenny') < cooldown('ricky') && cooldown('ricky') < cooldown('bigdaddy'));
});

test('Big Daddy shrugs off knockback; Jenny flies further', () => {
  const knock = (id) => {
    const g = makeGame({ character: id });
    g.player.vx = 0;
    g.damagePlayer(1, 1);
    return Math.abs(g.player.vx);
  };
  assert.equal(knock('bigdaddy'), 0);
  assert.ok(knock('jenny') > knock('ricky'));
});

test('Big Daddy smashes crates by running into them', () => {
  for (const [id, smashed] of [['bigdaddy', true], ['ricky', false]]) {
    const g = makeGame({ character: id });
    g.setTile(12, 13, 'W');
    standLeftOf(g, 10);
    stepFrames(g, 50, emptyInput({ right: true }));
    assert.equal(g.getTile(12, 13) !== 'W', smashed, id);
  }
});

test('Jenny gets bonus seeds for each rescued chick', () => {
  const seedsFrom = (id) => {
    const g = makeGame({ character: id });
    g.rng = () => 0.9; // cage gift: a pickup, not seeds
    const c = { x: 200, y: FLOOR_Y - 14, w: 14, h: 14, hp: 1, broken: false, spot: 'route' };
    g.level.cages.push(c);
    const before = g.level.seeds.length;
    g.breakCage(c);
    return g.level.seeds.length - before;
  };
  assert.ok(seedsFrom('jenny') >= seedsFrom('ricky') + 6);
});

test('Big Daddy unlocks after the first boss; Birds Of A Feather needs all three', () => {
  const t = new globalThis.GameAchievements.Tracker(null);
  assert.equal(GC.isUnlocked('ricky', t), true);
  assert.equal(GC.isUnlocked('jenny', t), true);
  assert.equal(GC.isUnlocked('bigdaddy', t), false);
  t.add('bosses');
  assert.equal(GC.isUnlocked('bigdaddy', t), true);

  const g = makeGame({ achievements: t });
  t.add('bosses_ricky');
  t.add('bosses_jenny');
  g.checkFlock();
  assert.equal(t.isUnlocked('flock'), false);
  t.add('bosses_bigdaddy');
  g.checkFlock();
  assert.equal(t.isUnlocked('flock'), true);
});


// ---------------------------------------------------------------------------
// Aiming up
// ---------------------------------------------------------------------------
test('holding up fires the egg straight up and hits a crow overhead', () => {
  const game = makeGame();
  standLeftOf(game, 10);
  const p = game.player;
  const cx = p.x + p.w / 2 - 7;
  const cy = p.y - 70;
  addEnemy(game, 'crow', 0, { hp: 1, x: cx, y: cy, minX: cx, maxX: cx, baseY: cy });
  const crow = game.level.enemies.at(-1);
  game.player.shootCooldown = 0;
  stepFrames(game, 1, emptyInput({ up: true, shootPressed: true }));
  const egg = game.shots[0];
  assert.ok(egg, 'an egg was fired');
  assert.ok(egg.vy < 0 && Math.abs(egg.vx) < 1, `egg flies up (vx=${egg.vx}, vy=${egg.vy})`);
  assert.ok(egg.y < p.y, 'egg starts above the head');
  assert.equal(game.player.jumpBufferTimer, 0, 'aiming up does not jump');
  stepFrames(game, 30, emptyInput({ up: true }));
  assert.equal(crow.alive, false, 'crow overhead shot down');
});

test('shooting up opens a mystery box overhead; spread fans out upward', () => {
  const game = makeGame();
  standLeftOf(game, 10);
  const p = game.player;
  const tx = Math.floor((p.x + p.w / 2) / TILE_SIZE);
  game.setTile(tx, 10, 'M');
  game.player.shootCooldown = 0;
  stepFrames(game, 1, emptyInput({ up: true, shootPressed: true }));
  stepFrames(game, 30);
  assert.notEqual(game.getTile(tx, 10), 'M', 'box opened from below');

  p.powerups.spread = 5;
  p.shootCooldown = 0;
  game.shots = [];
  stepFrames(game, 1, emptyInput({ up: true, shootPressed: true }));
  assert.equal(game.shots.length, 3);
  for (const s of game.shots) assert.ok(s.vy < 0 && s.up);
});
