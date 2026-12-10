'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/music.js');

const { Music, TRACKS, PLAYLIST, pickTrack, missionTrackFor, measureThreat, bossIsActive, STEPS_PER_BAR } =
  globalThis.GameMusic;

// ---------------------------------------------------------------------------
// Minimal Web Audio mock that enforces the API rules real browsers throw on.
// ---------------------------------------------------------------------------
function makeMockAudio() {
  const stats = { oscStarted: 0, sources: 0, errors: [] };
  const clock = { t: 0 };

  class Param {
    constructor(v = 0) {
      this.value = v;
    }
    check(v, t, name) {
      if (!Number.isFinite(v) || !Number.isFinite(t)) stats.errors.push(`${name}: non-finite ${v} @ ${t}`);
    }
    setValueAtTime(v, t) { this.check(v, t, 'setValueAtTime'); this.value = v; return this; }
    linearRampToValueAtTime(v, t) { this.check(v, t, 'linearRamp'); return this; }
    exponentialRampToValueAtTime(v, t) {
      this.check(v, t, 'expRamp');
      if (v <= 0) stats.errors.push(`exponentialRamp to non-positive value ${v}`);
      return this;
    }
    setTargetAtTime(v, t) { this.check(v, t, 'setTarget'); return this; }
    cancelScheduledValues() { return this; }
  }

  class Node {
    connect(dest) {
      if (!dest) stats.errors.push('connect to undefined');
      return dest;
    }
    disconnect() {}
  }

  class Scheduled extends Node {
    start(t) {
      if (!Number.isFinite(t)) stats.errors.push('start non-finite');
      this.started = t;
    }
    stop(t) {
      if (!Number.isFinite(t) || t < this.started) stats.errors.push(`stop ${t} before start ${this.started}`);
    }
  }

  class Osc extends Scheduled {
    constructor() {
      super();
      this.type = 'sine';
      this.frequency = new Param(440);
      this.detune = new Param(0);
    }
    start(t) {
      super.start(t);
      stats.oscStarted++;
    }
  }

  class Ctx {
    constructor() {
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = new Node();
    }
    get currentTime() { return clock.t; }
    resume() { return Promise.resolve(); }
    createGain() { const n = new Node(); n.gain = new Param(1); return n; }
    createOscillator() { return new Osc(); }
    createBiquadFilter() {
      const n = new Node();
      n.frequency = new Param(350);
      n.Q = new Param(1);
      return n;
    }
    createDynamicsCompressor() {
      const n = new Node();
      for (const k of ['threshold', 'ratio', 'attack', 'release', 'knee']) n[k] = new Param(0);
      return n;
    }
    createConvolver() { return new Node(); }
    createDelay() { const n = new Node(); n.delayTime = new Param(0); return n; }
    createBuffer(ch, len) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { getChannelData: (i) => data[i] };
    }
    createBufferSource() { stats.sources++; return new Scheduled(); }
  }

  return { Ctx, stats, clock };
}

function fakeGame(overrides = {}) {
  return Object.assign(
    {
      state: 'title',
      stage: 1,
      runSeed: 1,
      level: { theme: 'desert', enemies: [] },
      camera: { x: 0, y: 0 },
      enemyShots: [],
      explosions: [],
      player: { hp: 3 },
    },
    overrides
  );
}

// Run the music engine for `seconds` of simulated audio time at 60 fps.
function run(music, game, clock, seconds) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    clock.t += 1 / 60;
    music.update(typeof game === 'function' ? game(i) : game);
  }
}

// ---------------------------------------------------------------------------
test('every loop track has consistent, in-bar musical data', () => {
  for (const [name, t] of Object.entries(TRACKS)) {
    assert.ok(t.tempo >= 60 && t.tempo <= 200, `${name} tempo`);
    if (t.oneShot) continue;
    const BAR = t.barSteps || STEPS_PER_BAR;
    assert.equal(t.bass.length, BAR, `${name} bass length`);
    for (const set of ['low', 'high']) {
      for (const part of ['kick', 'snare', 'hat', 'timp']) {
        if (part === 'timp' && !t.drums[set].timp) continue;
        assert.equal(t.drums[set][part].length, BAR, `${name} ${set}.${part}`);
      }
    }
    if (t.drums.fill) assert.equal(t.drums.fill.length, BAR, `${name} fill`);
    for (const part of ['lead', 'verseLead']) {
      if (!t[part]) continue;
      assert.equal(t[part].length, t.chords.length, `${name}: one ${part} bar per chord`);
      t[part].forEach((bar, i) => {
        for (const [step, note, len] of bar) {
          assert.ok(step >= 0 && step < BAR, `${name} ${part} bar ${i} step`);
          assert.ok(len > 0 && step + len <= BAR, `${name} ${part} bar ${i} note overruns the bar`);
          assert.ok(Number.isInteger(note), `${name} ${part} bar ${i} note`);
        }
      });
    }
  }
});

test('jingles have events inside their length', () => {
  for (const name of ['start', 'win', 'gameover']) {
    const t = TRACKS[name];
    assert.ok(t.oneShot);
    for (const ev of t.events) assert.ok(ev[0] >= 0 && ev[0] < t.length, `${name} event at ${ev[0]}`);
  }
});

test('pickTrack maps game states and themes to tracks', () => {
  assert.equal(pickTrack('title', 'desert'), 'title');
  assert.equal(pickTrack('shop', 'night'), 'depot');
  assert.equal(pickTrack('won', 'dusk'), 'win');
  assert.equal(pickTrack('lost', 'dusk'), 'gameover');
  for (const theme of ['desert', 'dusk', 'night']) assert.equal(pickTrack('playing', theme), theme);
  assert.equal(pickTrack('playing', 'unknown-theme'), 'desert');
  assert.equal(pickTrack('playing', 'win'), 'desert', 'jingles are never used as a mission theme');
  assert.equal(pickTrack('playing', 'night', true), 'boss');
  assert.equal(pickTrack('paused', 'dusk'), 'dusk', 'pausing keeps the mission music');
  assert.equal(pickTrack('paused', 'dusk', true), 'boss');
});

test('the mission playlist opens on the anthem and rotates without repeats', () => {
  for (const name of PLAYLIST) assert.ok(TRACKS[name] && !TRACKS[name].oneShot, `${name} is a loop track`);
  for (let seed = 1; seed <= 40; seed++) {
    assert.equal(missionTrackFor(seed, 1), 'desert');
    const songs = [];
    for (let stage = 1; stage <= 30; stage++) songs.push(missionTrackFor(seed, stage));
    for (let i = 1; i < songs.length; i++) assert.notEqual(songs[i], songs[i - 1], `seed ${seed} repeats at ${i + 1}`);
    assert.equal(new Set(songs.slice(0, PLAYLIST.length)).size, PLAYLIST.length, 'every song before any repeat');
    assert.equal(missionTrackFor(seed, 5), missionTrackFor(seed, 5), 'deterministic');
  }
  assert.equal(pickTrack('playing', 'desert', false, 'impossible'), 'impossible');
  assert.equal(pickTrack('playing', 'desert', true, 'impossible'), 'boss');
  assert.equal(pickTrack('playing', 'dusk', false, 'win'), 'dusk', 'jingles never become mission music');
});

test('measureThreat rises with on-screen enemies and fire, and is clamped to 1', () => {
  const calm = fakeGame({ state: 'playing' });
  assert.equal(measureThreat(calm), 0);
  const enemies = [
    { alive: true, x: 100, type: 'beetle' },
    { alive: true, x: 200, type: 'armored' },
    { alive: false, x: 150, type: 'rat' },
    { alive: true, x: 5000, type: 'rat' }, // off screen
  ];
  const fight = fakeGame({ state: 'playing', level: { theme: 'desert', enemies } });
  assert.ok(Math.abs(measureThreat(fight) - 0.6) < 1e-9);
  const chaos = fakeGame({ level: { enemies }, enemyShots: new Array(20).fill({}), explosions: [{}, {}] });
  assert.equal(measureThreat(chaos), 1);
});

test('music engine schedules every track without Web Audio errors', () => {
  const { Ctx, stats, clock } = makeMockAudio();
  globalThis.window = { AudioContext: Ctx };
  try {
    const sfx = { ctx: null };
    const music = new Music(sfx, null);
    music.unlock();
    assert.ok(music.ctx, 'context created');
    assert.equal(sfx.ctx, music.ctx, 'context shared with sound effects');

    const game = fakeGame();
    run(music, game, clock, 3);
    assert.equal(music.trackName, 'title');

    // Start a mission: fanfare first, then the theme.
    game.state = 'playing';
    run(music, game, clock, 0.2);
    assert.equal(music.trackName, 'start');
    run(music, game, clock, 4);
    assert.equal(music.trackName, 'desert');

    // A big fight pushes the music into the chorus.
    game.level.enemies = [1, 2, 3, 4].map((i) => ({ alive: true, x: i * 60, type: 'beetle' }));
    run(music, game, clock, 6);
    assert.ok(music.intensity > 0.55, `intensity ${music.intensity}`);
    assert.equal(music.section, 'chorus');

    // Shop -> depot, back to mission without replaying the fanfare.
    game.state = 'shop';
    run(music, game, clock, 1);
    assert.equal(music.trackName, 'depot');
    game.state = 'playing';
    run(music, game, clock, 0.5);
    assert.equal(music.trackName, 'desert');

    // Every song in the playlist across new stages, then the end jingles.
    const heard = [];
    music.onTrack = (name, title) => heard.push(title);
    for (let stage = 2; stage <= PLAYLIST.length; stage++) {
      game.stage = stage;
      game.level = { theme: 'dusk', enemies: [] };
      const song = missionTrackFor(game.runSeed, stage);
      run(music, game, clock, 0.2);
      assert.equal(music.trackName, 'start', `fanfare before ${song}`);
      run(music, game, clock, 8);
      assert.equal(music.trackName, song);
      // Push each song into its chorus too.
      game.level.enemies = [1, 2, 3, 4].map((i) => ({ alive: true, x: i * 60, type: 'beetle' }));
      run(music, game, clock, 6);
      assert.equal(music.section, 'chorus', `${song} reaches its chorus`);
    }
    assert.ok(heard.includes('Impossible Odds') && heard.includes('Summit Fever'), 'onTrack reports song titles');
    game.state = 'won';
    run(music, game, clock, 6);
    assert.equal(music.track, null, 'win jingle plays once and stops');
    game.state = 'lost';
    run(music, game, clock, 6);
    assert.equal(music.track, null, 'game over jingle plays once and stops');

    assert.deepEqual(stats.errors, []);
    assert.ok(stats.oscStarted > 500, `notes were scheduled (${stats.oscStarted})`);
    assert.ok(stats.sources > 50, 'drums were scheduled');
  } finally {
    delete globalThis.window;
  }
});

test('mute silences scheduling and is remembered in storage', () => {
  const { Ctx, stats, clock } = makeMockAudio();
  globalThis.window = { AudioContext: Ctx };
  try {
    const store = {};
    const storage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
    const music = new Music({}, storage);
    music.unlock();
    const game = fakeGame({ state: 'playing' });
    run(music, game, clock, 1);
    assert.equal(music.toggleMute(), true);
    assert.equal(store['cluckdash-music'], 'off');
    const before = stats.oscStarted;
    run(music, game, clock, 3);
    assert.equal(stats.oscStarted, before, 'no notes while muted');
    assert.equal(new Music({}, storage).muted, true, 'mute preference restored');
    assert.equal(music.toggleMute(), false);
    run(music, game, clock, 1);
    assert.ok(stats.oscStarted > before, 'music resumes after unmute');
    assert.deepEqual(stats.errors, []);
  } finally {
    delete globalThis.window;
  }
});

test('boss fight switches straight to the boss track and back without a fanfare', () => {
  const { Ctx, stats, clock } = makeMockAudio();
  globalThis.window = { AudioContext: Ctx };
  try {
    const music = new Music({}, null);
    music.unlock();
    const game = fakeGame({ state: 'playing', stage: 3, level: { theme: 'night', enemies: [] } });
    const song = missionTrackFor(game.runSeed, 3);
    run(music, game, clock, 5);
    assert.equal(music.trackName, song);

    game.boss = { state: 'dormant' };
    assert.equal(bossIsActive(game), false);
    run(music, game, clock, 0.5);
    assert.equal(music.trackName, song);

    game.boss.state = 'intro';
    run(music, game, clock, 0.2);
    assert.equal(music.trackName, 'boss', 'no fanfare before the boss');
    run(music, game, clock, 2);
    assert.equal(music.section, 'chorus', 'boss track is always full intensity');

    game.boss.state = 'dead';
    run(music, game, clock, 0.3);
    assert.equal(music.trackName, song, 'mission song resumes, no fanfare');
    assert.deepEqual(stats.errors, []);
  } finally {
    delete globalThis.window;
  }
});

test('pausing ducks the music and keeps the same track', () => {
  const { Ctx, stats, clock } = makeMockAudio();
  globalThis.window = { AudioContext: Ctx };
  try {
    const music = new Music({}, null);
    music.unlock();
    const game = fakeGame({ state: 'playing' });
    run(music, game, clock, 5);
    const track = music.trackName;
    game.state = 'paused';
    run(music, game, clock, 1);
    assert.equal(music.trackName, track);
    assert.equal(music.ducked, true);
    game.state = 'playing';
    run(music, game, clock, 1);
    assert.equal(music.trackName, track, 'no fanfare after unpausing');
    assert.equal(music.ducked, false);
    assert.deepEqual(stats.errors, []);
  } finally {
    delete globalThis.window;
  }
});
