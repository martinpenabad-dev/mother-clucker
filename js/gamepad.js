(function (global) {
  'use strict';

  // ===========================================================================
  // Mother Clucker: gamepad support.
  // Polls the standard gamepad layout every frame and turns buttons into the
  // same keyboard events the game already handles (like the touch controls).
  // ===========================================================================

  // Standard mapping button indexes.
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const STICK_DEAD = 0.45;

  // In a mission: jump, shoot, peck, kick, dash, pause.
  const PLAY_MAP = {
    A: 'Space', X: 'KeyL', RB: 'KeyL', RT: 'KeyL', B: 'KeyJ', Y: 'KeyK',
    LB: 'ShiftLeft', LT: 'ShiftLeft', START: 'Escape', BACK: 'KeyB',
    UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight',
  };
  // Menus and end screens: A confirms, B goes back.
  const MENU_MAP = {
    A: 'Enter', B: 'Escape', START: 'Enter', BACK: 'Escape',
    UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight',
  };
  const PAUSE_MAP = Object.assign({}, MENU_MAP, { START: 'Escape', A: 'Escape' });

  // Which logical buttons are held on a pad snapshot (pure; exported for tests).
  function readButtons(pad) {
    const held = {};
    const b = (i) => {
      const x = pad.buttons && pad.buttons[i];
      return !!x && (x.pressed || x.value > 0.5);
    };
    for (const [name, i] of Object.entries(BTN)) if (b(i)) held[name] = true;
    const ax = (pad.axes && pad.axes[0]) || 0;
    const ay = (pad.axes && pad.axes[1]) || 0;
    if (ax < -STICK_DEAD) held.LEFT = true;
    if (ax > STICK_DEAD) held.RIGHT = true;
    if (ay < -STICK_DEAD) held.UP = true;
    if (ay > STICK_DEAD) held.DOWN = true;
    return held;
  }

  function mapFor(state) {
    if (state === 'playing') return PLAY_MAP;
    if (state === 'paused') return PAUSE_MAP;
    return MENU_MAP;
  }

  // emit(type, code) is called for each key change. Returns a poller.
  function create(emit) {
    const active = {}; // logical button -> key code it is currently holding
    const blocked = {};
    let connected = false;

    function poll(state) {
      const nav = global.navigator;
      const pads = nav && nav.getGamepads ? nav.getGamepads() : [];
      let held = {};
      let any = false;
      for (const pad of pads || []) {
        if (!pad || !pad.connected) continue;
        any = true;
        held = Object.assign(held, readButtons(pad));
      }
      connected = any;
      const map = mapFor(state);
      // Release first, so a button that changes meaning (menu -> mission) lets go cleanly.
      // A button still held across a screen change stays quiet until released,
      // so the A that confirmed a menu doesn't also jump in the mission.
      for (const name of Object.keys(blocked)) if (!held[name]) delete blocked[name];
      for (const name of Object.keys(active)) {
        if (!held[name] || map[name] !== active[name]) {
          emit('keyup', active[name]);
          if (held[name]) blocked[name] = true;
          delete active[name];
        }
      }
      for (const name of Object.keys(held)) {
        const code = map[name];
        if (code && !active[name] && !blocked[name] && !Object.values(active).includes(code)) {
          active[name] = code;
          emit('keydown', code);
        }
      }
    }

    return { poll, isConnected: () => connected };
  }

  global.GamePad = { create, readButtons, mapFor, BTN, PLAY_MAP, MENU_MAP };
})(typeof window !== 'undefined' ? window : globalThis);
