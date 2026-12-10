'use strict';

// Gamepad mapping, first-mission tutorial and accessibility settings.

const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/level.js');
require('../js/achievements.js');
require('../js/characters.js');
require('../js/tutorial.js');
require('../js/gamepad.js');
require('../js/game.js');

const { ChickenGame } = globalThis.ChickenGameEngine;
const { Tutorial, STEPS } = globalThis.GameTutorial;
const GP = globalThis.GamePad;

function memoryStorage() {
  const data = {};
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

function input(o = {}) {
  return Object.assign(
    {
      left: false, right: false, down: false, downPressed: false, jumpHeld: false, jumpPressed: false,
      peckPressed: false, kickPressed: false, shootPressed: false, shootHeld: false, dashPressed: false,
    },
    o
  );
}

// ---------------------------------------------------------------- gamepad
function fakePad(buttons = [], axes = [0, 0]) {
  const b = Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), value: buttons.includes(i) ? 1 : 0 }));
  return { connected: true, buttons: b, axes };
}

test('gamepad buttons and stick map to game keys', () => {
  const held = GP.readButtons(fakePad([GP.BTN.A, GP.BTN.X], [-0.9, 0.1]));
  assert.ok(held.A && held.X && held.LEFT && !held.RIGHT && !held.DOWN);
  assert.equal(GP.mapFor('playing').A, 'Space');
  assert.equal(GP.mapFor('playing').X, 'KeyL');
  assert.equal(GP.mapFor('title').A, 'Enter');
  assert.equal(GP.mapFor('paused').START, 'Escape');
});

test('gamepad poller sends key down/up once, and a held button stays quiet after a screen change', () => {
  const events = [];
  let pads = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true, writable: true });
  try {
    const poller = GP.create((type, code) => events.push(`${type}:${code}`));
    pads = [fakePad([GP.BTN.A])];
    poller.poll('title');
    poller.poll('title');
    assert.deepEqual(events, ['keydown:Enter'], 'one press, no repeats');
    // A confirmed the menu; the mission starts while A is still held: no jump.
    poller.poll('playing');
    assert.deepEqual(events, ['keydown:Enter', 'keyup:Enter']);
    pads = [fakePad([])];
    poller.poll('playing');
    pads = [fakePad([GP.BTN.A])];
    poller.poll('playing');
    assert.equal(events.at(-1), 'keydown:Space', 'a fresh press jumps');
    pads = [fakePad([])];
    poller.poll('playing');
    assert.equal(events.at(-1), 'keyup:Space');
    assert.equal(poller.isConnected(), true);
  } finally {
    delete globalThis.navigator;
    if (original) Object.defineProperty(globalThis, 'navigator', original);
  }
});

// ---------------------------------------------------------------- tutorial
test('tutorial walks a new player through mission 1, then never shows again', () => {
  const storage = memoryStorage();
  const game = new ChickenGame({ seed: 7, events: false, storage });
  const tut = new Tutorial(storage);
  tut.begin(game);
  const dt = 1 / 60;
  const seen = [];
  let frames = 0;
  // Play: run right, jump now and then, and start shooting after a few seconds.
  while (tut.active && frames < 60 * 90) {
    const i = frames++;
    const hint = tut.update(game, dt, 'keys');
    if (hint && seen.at(-1) !== hint.id) seen.push(hint.id);
    game.update(dt, input({ right: true, jumpPressed: i % 50 === 0, jumpHeld: i % 50 < 12, shootPressed: i > 240 && i % 20 === 0 }));
    if (game.state !== 'playing') break;
  }
  assert.deepEqual(seen.slice(0, 3), ['move', 'jump', 'shoot']);
  assert.ok(seen.includes('goal'), `reached the last hint (saw ${seen.join(', ')})`);
  assert.equal(storage.data['cluckdash-tutorial-done'], '1');

  const again = new Tutorial(storage);
  again.begin(game);
  assert.equal(again.active, false, 'finished players skip it');
  again.reset();
  const replay = new Tutorial(storage);
  replay.begin(new ChickenGame({ seed: 7, events: false, storage }));
  assert.equal(replay.active, true, 'Replay Tutorial turns it back on');
});

test('tutorial hints name the right buttons for each device', () => {
  const game = new ChickenGame({ seed: 7, events: false });
  for (const [device, word] of [['keys', 'SPACE'], ['touch', 'JUMP'], ['pad', 'A']]) {
    const t = new Tutorial(null);
    t.begin(game);
    t.step = STEPS.findIndex((s) => s.id === 'jump');
    const hint = t.update(game, 1 / 60, device);
    assert.ok(hint.text.includes(word), `${device}: ${hint.text}`);
  }
});

// ---------------------------------------------------------------- reduce flashing
test('reduce-flashing setting calms the screen shake', () => {
  const game = new ChickenGame({ seed: 7, events: false });
  game.triggerShake(4, 0.2);
  const full = game.shakeMag;
  game.shakeMag = 0;
  game.reduceFx = true;
  game.triggerShake(4, 0.2);
  assert.equal(game.shakeMag, full / 4);
});
