(function (global) {
  'use strict';

  // ===========================================================================
  // Mother Clucker: first-mission tutorial.
  // A short chain of hints on a player's very first mission. Each hint stays
  // up until the player does the thing (or its time runs out).
  // Node-safe: pure logic, the page draws the text.
  // ===========================================================================

  const KEY = 'cluckdash-tutorial-done';

  // Button names per input device.
  const LABELS = {
    keys: { move: '← → or A D', jump: 'SPACE', shoot: 'L', up: '↑ or W', shop: 'B' },
    touch: { move: 'the left pad', jump: 'JUMP', shoot: 'FIRE', up: 'the pad up', shop: 'SHOP' },
    pad: { move: 'the stick', jump: 'A', shoot: 'X', up: 'the stick up', shop: 'BACK' },
  };

  // Each step: text(labels), done(game, tut), optional maxTime (seconds) and
  // when(game) to wait before showing.
  const STEPS = [
    {
      id: 'move',
      text: (L) => `Move with ${L.move}`,
      done: (g, t) => Math.abs(g.player.x - t.startX) > 56,
    },
    {
      id: 'jump',
      text: (L) => `Press ${L.jump} to jump. Press it again in the air once you learn Flap!`,
      done: (g) => !g.player.onGround && g.player.vy < -60,
    },
    {
      id: 'shoot',
      text: (L) => `Press ${L.shoot} to fire your egg blaster. Hold ${L.up} to shoot up`,
      done: (g, t) => g.shots.length > 0 || t.shotsSeen,
    },
    {
      id: 'chick',
      text: () => 'A chick is caged nearby! Follow the yellow arrow and shoot the cage open',
      when: (g) => (g.level.cages || []).some((c) => !c.broken),
      done: (g, t) => g.stageChicks > t.startChicks,
      maxTime: 14,
    },
    {
      id: 'seeds',
      text: (L) => `Collect golden seeds and spend them at the shop (${L.shop}) for new moves`,
      done: (g, t) => g.seedsCollected >= 15 || t.stepTime > 7,
    },
    {
      id: 'goal',
      text: () => 'Reach the Golden Egg at the end of the level to win the mission. Good luck, soldier!',
      done: (g, t) => t.stepTime > 6,
    },
  ];

  class Tutorial {
    constructor(storage) {
      this.storage = storage || null;
      this.step = 0;
      this.stepTime = 0;
      this.active = false;
      this.finished = this.load();
    }

    load() {
      try {
        return !!(this.storage && this.storage.getItem(KEY) === '1');
      } catch (e) {
        return false;
      }
    }

    // Start on mission 1 of a run, unless the player has already finished it once.
    begin(game) {
      this.active = !this.finished && game && game.stage === 1;
      this.step = 0;
      this.stepTime = 0;
      this.mark(game);
    }

    mark(game) {
      if (!game || !game.player) return;
      this.startX = game.player.x;
      this.startChicks = game.stageChicks || 0;
      this.shotsSeen = false;
    }

    finish() {
      this.active = false;
      this.finished = true;
      try {
        if (this.storage) this.storage.setItem(KEY, '1');
      } catch (e) {
        /* storage blocked */
      }
    }

    reset() {
      this.finished = false;
      try {
        if (this.storage) this.storage.setItem(KEY, '0');
      } catch (e) {
        /* storage blocked */
      }
    }

    // Returns the hint to show this frame, or null.
    update(game, dt, device = 'keys') {
      if (!this.active || !game || game.state !== 'playing') return null;
      if (game.stage !== 1) {
        this.finish();
        return null;
      }
      const s = STEPS[this.step];
      if (!s) {
        this.finish();
        return null;
      }
      if (s.when && !s.when(game)) return null;
      this.stepTime += dt;
      if (game.shots && game.shots.length) this.shotsSeen = true;
      if (s.done(game, this) || (s.maxTime && this.stepTime > s.maxTime)) {
        this.step++;
        this.stepTime = 0;
        this.mark(game);
        return null;
      }
      return { id: s.id, text: s.text(LABELS[device] || LABELS.keys) };
    }
  }

  global.GameTutorial = { Tutorial, STEPS, LABELS, KEY };
})(typeof window !== 'undefined' ? window : globalThis);
