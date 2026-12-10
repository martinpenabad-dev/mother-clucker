(function (global) {
  'use strict';

  // ===========================================================================
  // Mother Clucker: on-screen touch controls.
  // Each control turns into the same keyboard events the game already handles,
  // so touch, keyboard and gamepad all go through one input path.
  // ===========================================================================

  function key(type, code) {
    global.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  }

  // Buttons: id, label, keyboard code, and the skill that unlocks it (if any).
  const BUTTONS = [
    { id: 'jump', label: 'JUMP', code: 'Space', cls: 'big' },
    { id: 'shoot', label: 'FIRE', code: 'KeyL', cls: 'big fire' },
    { id: 'dash', label: 'DASH', code: 'ShiftLeft', skill: 'dash' },
    { id: 'peck', label: 'PECK', code: 'KeyJ', skill: 'peck' },
    { id: 'kick', label: 'KICK', code: 'KeyK', skill: 'kick' },
  ];

  function init() {
    const doc = global.document;
    const body = doc.body;
    const params = new URLSearchParams(global.location.search);
    const coarse = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;

    const root = doc.createElement('div');
    root.id = 'touch-controls';
    root.className = 'touch-only';
    root.innerHTML = `
      <div id="touch-dpad" class="touch-dpad" aria-label="Move">
        <span class="dpad-arrow left">&#9664;</span>
        <span class="dpad-arrow right">&#9654;</span>
        <span class="dpad-arrow up">&#9650;</span>
        <span class="dpad-arrow down">&#9660;</span>
        <span class="dpad-knob"></span>
      </div>
      <div class="touch-actions"></div>
      <div class="touch-top">
        <button class="touch-mini" data-code="KeyP" aria-label="Pause">&#10074;&#10074;</button>
        <button class="touch-mini" data-action="fullscreen" aria-label="Fullscreen">&#9974;</button>
      </div>`;
    body.appendChild(root);

    const rotate = doc.createElement('div');
    rotate.id = 'rotate-hint';
    rotate.className = 'touch-only';
    rotate.innerHTML = '<div class="rotate-phone"></div><p>Turn your phone sideways to play</p>';
    body.appendChild(rotate);

    // Mode: 'auto' (show on touch screens), 'on' (always) or 'off' (never).
    const MODE_KEY = 'cluckdash-touch';
    let mode = params.get('touch') === '1' ? 'on' : 'auto';
    try {
      mode = global.localStorage.getItem(MODE_KEY) || mode;
    } catch (e) {
      /* storage blocked */
    }
    let autoOn = !!coarse;
    function apply() {
      body.classList.toggle('touch', mode === 'on' || (mode === 'auto' && autoOn));
    }
    function enable(on) {
      autoOn = on;
      apply();
    }
    function setMode(m) {
      mode = m;
      try {
        global.localStorage.setItem(MODE_KEY, m);
      } catch (e) {
        /* storage blocked */
      }
      apply();
    }
    apply();
    // In auto mode a real touch turns the controls on; a real key press turns them off.
    global.addEventListener('touchstart', () => enable(true), { passive: true });
    global.addEventListener('keydown', (e) => {
      if (e.isTrusted) enable(false);
    });

    // ---------------------------------------------------------------- buttons
    const actions = root.querySelector('.touch-actions');
    const buttonEls = {};
    for (const b of BUTTONS) {
      const el = doc.createElement('button');
      el.className = `touch-btn btn-${b.id} ${b.cls || ''}`;
      el.textContent = b.label;
      el.dataset.code = b.code;
      actions.appendChild(el);
      buttonEls[b.id] = el;
    }

    // Hold buttons: keydown on press, keyup on release/cancel. Works multi-touch.
    root.querySelectorAll('[data-code]').forEach((el) => {
      const code = el.dataset.code;
      const held = new Set();
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        if (held.size === 0) key('keydown', code);
        held.add(e.pointerId);
        el.classList.add('active');
        if (navigator.vibrate) navigator.vibrate(8);
      });
      const release = (e) => {
        if (!held.delete(e.pointerId)) return;
        if (held.size === 0) {
          key('keyup', code);
          el.classList.remove('active');
        }
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    });

    root.querySelector('[data-action="fullscreen"]').addEventListener('click', () => {
      const d = doc.documentElement;
      if (doc.fullscreenElement) doc.exitFullscreen().catch(() => {});
      else if (d.requestFullscreen) {
        d.requestFullscreen({ navigationUI: 'hide' })
          .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}))
          .catch(() => {});
      }
    });

    // ---------------------------------------------------------------- d-pad
    // One thumb zone: slide left/right to run, pull down to drop / ground-pound.
    const pad = root.querySelector('#touch-dpad');
    const knob = pad.querySelector('.dpad-knob');
    const dirs = { ArrowLeft: false, ArrowRight: false, ArrowDown: false, ArrowUp: false };
    let padPointer = null;
    function setDir(code, on) {
      if (dirs[code] === on) return;
      dirs[code] = on;
      key(on ? 'keydown' : 'keyup', code);
      pad.classList.toggle(`on-${code}`, on);
    }
    function padMove(e) {
      const r = pad.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const dead = r.width * 0.12;
      setDir('ArrowLeft', dx < -dead);
      setDir('ArrowRight', dx > dead);
      setDir('ArrowDown', dy > r.height * 0.22 && Math.abs(dx) < dy * 1.6);
      setDir('ArrowUp', dy < -r.height * 0.22 && Math.abs(dx) < -dy * 1.6); // aim up
      const lim = r.width * 0.32;
      const len = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, lim / len);
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    }
    function padEnd(e) {
      if (e.pointerId !== padPointer) return;
      padPointer = null;
      for (const c of Object.keys(dirs)) setDir(c, false);
      knob.style.transform = '';
    }
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      padPointer = e.pointerId;
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      padMove(e);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId === padPointer) padMove(e);
    });
    pad.addEventListener('pointerup', padEnd);
    pad.addEventListener('pointercancel', padEnd);
    pad.addEventListener('lostpointercapture', padEnd);

    // iPhone Safari ignores user-scalable=no: block double-tap and pinch zoom
    // anywhere on the page (sides included). Buttons and sliders still work.
    let lastTouchEnd = 0;
    doc.addEventListener(
      'touchend',
      (e) => {
        const now = Date.now();
        const t = e.target;
        const interactive = t && t.closest && t.closest('button, input, label, a, select');
        if (now - lastTouchEnd < 350 && !interactive) e.preventDefault();
        lastTouchEnd = now;
      },
      { passive: false }
    );
    doc.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    for (const g of ['gesturestart', 'gesturechange']) doc.addEventListener(g, (e) => e.preventDefault(), { passive: false });

    // No long-press menus, text selection or pinch zoom on the controls.
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    // Called by the game every frame: show the pad only in a mission and dim
    // the buttons for skills not bought yet.
    function sync(game) {
      const active = game && game.state === 'playing';
      root.classList.toggle('in-mission', !!active);
      if (!active) {
        if (padPointer !== null) padEnd({ pointerId: padPointer });
        return;
      }
      for (const b of BUTTONS) {
        if (b.skill) buttonEls[b.id].classList.toggle('locked', !game.skills[b.skill]);
      }
    }

    return { sync, enable, setMode, getMode: () => mode };
  }

  global.GameTouch = { init };
})(typeof window !== 'undefined' ? window : globalThis);
