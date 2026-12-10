(function (global) {
  'use strict';

  // ===========================================================================
  // Mother Clucker: playable characters.
  // Each chicken scales the base physics and combat numbers in game.js.
  // Node-safe: plain data, no DOM.
  // ===========================================================================

  const LIST = [
    {
      id: 'ricky',
      name: 'Ricky the Rooster',
      short: 'RICKY',
      tagline: 'The all-rounder.',
      pros: ['Balanced at everything', '3 hearts (up to 5)', 'Easy to learn'],
      cons: ['No specialty'],
      // Bars on the select screen, 1..5.
      bars: { speed: 3, toughness: 3, firepower: 3, agility: 3 },
      hp: 3,
      maxHpCap: 5,
      speed: 1,
      jump: 1,
      shotDmg: 1,
      fireRate: 1, // multiplies the shot cooldown (lower = faster)
      knockback: 1,
      freeSkills: [],
      w: 12,
      h: 13,
      scale: 1,
      poundMul: 1,
      crateRam: false,
      bigEggs: false,
      chickSense: false,
      chickBonus: 0,
    },
    {
      id: 'jenny',
      name: 'Jenny the Henny',
      short: 'JENNY',
      tagline: 'Fast, agile mother hen.',
      pros: ['Runs faster and jumps higher', 'Starts with Flap (double jump)', 'Rapid-fire eggs', 'Senses every caged chick; rescues pay extra'],
      cons: ['Only 2 hearts (up to 4)', 'Weaker eggs', 'Knocked back further'],
      bars: { speed: 5, toughness: 1, firepower: 2, agility: 5 },
      hp: 2,
      maxHpCap: 4,
      speed: 1.15,
      jump: 1.08,
      shotDmg: 0.75,
      fireRate: 0.72,
      knockback: 1.5,
      freeSkills: ['doublejump'],
      w: 12,
      h: 13,
      scale: 1,
      poundMul: 1,
      crateRam: false,
      bigEggs: false,
      chickSense: true,
      chickBonus: 6,
    },
    {
      id: 'bigdaddy',
      name: 'Big Daddy',
      short: 'BIG DADDY',
      tagline: 'The big black rooster tank.',
      pros: ['5 hearts (up to 7)', 'Huge eggs, double damage', 'No knockback', 'Smashes crates by running into them', 'Starts with a bigger Ground Pound'],
      cons: ['Slower', 'Fires slower', 'Jumps a little lower', 'Bigger target'],
      bars: { speed: 2, toughness: 5, firepower: 5, agility: 1 },
      hp: 5,
      maxHpCap: 7,
      speed: 0.84,
      jump: 0.97,
      shotDmg: 2,
      fireRate: 1.45,
      knockback: 0,
      freeSkills: ['pound'],
      w: 14,
      h: 14,
      scale: 1.22,
      poundMul: 1.5,
      crateRam: true,
      bigEggs: true,
      chickSense: false,
      chickBonus: 0,
      unlock: { stat: 'bosses', goal: 1, text: 'Destroy Big Cheese to unlock' },
    },
  ];

  function get(id) {
    return LIST.find((c) => c.id === id) || LIST[0];
  }

  // achievements: a GameAchievements.Tracker (or anything with .stats).
  function isUnlocked(id, achievements) {
    const c = get(id);
    if (!c.unlock) return true;
    const stats = (achievements && achievements.stats) || {};
    return (stats[c.unlock.stat] || 0) >= c.unlock.goal;
  }

  global.GameCharacters = { LIST, get, isUnlocked };
})(typeof window !== 'undefined' ? window : globalThis);
