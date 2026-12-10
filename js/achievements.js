(function (global) {
  'use strict';

  // ===========================================================================
  // Mother Clucker: achievements.
  // Lifetime stats and unlocks, saved in the browser across runs.
  // Node-safe: pass any {getItem, setItem} storage, or none for a memory-only tracker.
  // ===========================================================================

  const STORAGE_KEY = 'cluckdash.achievements.v1';

  // stat + goal: unlocks when the lifetime counter reaches the goal.
  // No stat: unlocked directly by the engine with award(id).
  const LIST = [
    { id: 'exterminator', name: 'Exterminator', desc: 'Kill 100 rats.', stat: 'kill_rat', goal: 100, icon: 'R' },
    { id: 'birds', name: 'Watch Out For Birds', desc: 'Shoot down 20 crows.', stat: 'kill_crow', goal: 20, icon: 'V' },
    { id: 'bugspray', name: 'Bug Spray', desc: 'Destroy 50 beetle tanks.', stat: 'kill_beetle', goal: 50, icon: 'B' },
    { id: 'crabcracker', name: 'Crab Cracker', desc: 'Crack 25 armored crabs.', stat: 'kill_armored', goal: 25, icon: 'C' },
    { id: 'firstblood', name: 'Fresh Recruit', desc: 'Defeat your first enemy.', stat: 'kills', goal: 1, icon: '1' },
    { id: 'warmachine', name: 'War Machine', desc: 'Defeat 500 enemies.', stat: 'kills', goal: 500, icon: 'W' },
    { id: 'cheesegrater', name: 'Cheese Grater', desc: 'Destroy Big Cheese.', stat: 'bosses', goal: 1, icon: 'G' },
    { id: 'bighunter', name: 'Big Cheese Hunter', desc: 'Destroy 5 bosses.', stat: 'bosses', goal: 5, icon: 'H' },
    { id: 'motherhen', name: 'Mother Hen', desc: 'Rescue 25 chicks.', stat: 'chicks', goal: 25, icon: 'M' },
    { id: 'nochick', name: 'No Chick Left Behind', desc: 'Rescue every chick in a mission.', icon: 'N' },
    { id: 'untouchable', name: 'Untouchable', desc: 'Clear a mission without taking a hit.', icon: 'U' },
    { id: 'srank', name: 'S-Rank Soldier', desc: 'Earn an S rank.', icon: 'S' },
    { id: 'veteran', name: 'Veteran', desc: 'Reach mission 10.', icon: 'X' },
    { id: 'ambushpro', name: 'Ambush Survivor', desc: 'Clear 10 ambushes.', stat: 'ambushes', goal: 10, icon: 'A' },
    { id: 'skyfalling', name: "The Sky Is Falling", desc: 'Survive an airstrike without a scratch.', icon: 'F' },
    { id: 'popblimp', name: 'Pop Goes The Blimp', desc: 'Shoot down a rat blimp.', stat: 'blimps', goal: 1, icon: 'P' },
    { id: 'finders', name: 'Finders Keepers', desc: 'Grab a supply drop before the crow does.', stat: 'drops', goal: 1, icon: 'K' },
    { id: 'goldfever', name: 'Gold Fever', desc: 'Defeat 10 enemies during one Gold Fever.', icon: '$' },
    { id: 'golddigger', name: 'Gold Digger', desc: 'Collect 1000 seeds.', stat: 'seeds', goal: 1000, icon: 'D' },
    { id: 'parryking', name: 'Parry King', desc: 'Parry 25 enemy shots.', stat: 'parries', goal: 25, icon: 'Y' },
    { id: 'loaded', name: 'Fully Loaded', desc: 'Own all six combat skills in one run.', icon: 'L' },
    { id: 'henpower', name: 'Hen Power', desc: 'Clear 5 missions as Jenny the Henny.', stat: 'missions_jenny', goal: 5, icon: 'J' },
    { id: 'daddyduty', name: 'Daddy Duty', desc: 'Clear 5 missions as Big Daddy.', stat: 'missions_bigdaddy', goal: 5, icon: 'Q' },
    { id: 'flock', name: 'Birds Of A Feather', desc: 'Destroy Big Cheese with every chicken.', icon: '3' },
  ];

  class Tracker {
    constructor(storage) {
      this.storage = storage || null;
      this.stats = {};
      this.unlocked = {};
      this.listeners = [];
      this.dirty = false;
      this.load();
    }

    load() {
      if (!this.storage) return;
      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        this.stats = data.stats || {};
        this.unlocked = data.unlocked || {};
      } catch (e) {
        /* corrupt save: start fresh */
      }
    }

    save() {
      this.dirty = false;
      if (!this.storage) return;
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify({ stats: this.stats, unlocked: this.unlocked }));
      } catch (e) {
        /* storage full or blocked */
      }
    }

    flush() {
      if (this.dirty) this.save();
    }

    onUnlock(fn) {
      this.listeners.push(fn);
    }

    isUnlocked(id) {
      return !!this.unlocked[id];
    }

    // Add to a lifetime counter; unlocks any achievement whose goal it reaches.
    add(stat, n = 1) {
      this.stats[stat] = (this.stats[stat] || 0) + n;
      this.dirty = true;
      for (const a of LIST) {
        if (a.stat === stat && this.stats[stat] >= a.goal) this.award(a.id);
      }
    }

    award(id) {
      if (this.unlocked[id]) return false;
      const a = LIST.find((x) => x.id === id);
      if (!a) return false;
      this.unlocked[id] = Date.now();
      this.save();
      for (const fn of this.listeners) fn(a);
      return true;
    }

    reset() {
      this.stats = {};
      this.unlocked = {};
      this.save();
    }

    // For the achievements screen.
    progress() {
      return LIST.map((a) => ({
        ...a,
        unlocked: !!this.unlocked[a.id],
        value: a.stat ? Math.min(a.goal, this.stats[a.stat] || 0) : null,
      }));
    }

    count() {
      return LIST.filter((a) => this.unlocked[a.id]).length;
    }
  }

  global.GameAchievements = { LIST, Tracker, STORAGE_KEY };
})(typeof window !== 'undefined' ? window : globalThis);
