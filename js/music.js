(function (global) {
  'use strict';

  // ===========================================================================
  // ADAPTIVE SOUNDTRACK
  // Everything is synthesized live with Web Audio: no audio files.
  //
  // A lookahead sequencer schedules 16th-note steps slightly ahead of time.
  // Loop tracks alternate an 8-bar "verse" (bass, light drums, arpeggio, pad)
  // and an 8-bar "chorus" (full drums, power-chord stabs, brass lead melody).
  // Combat intensity (enemies on screen, incoming fire, explosions, low health)
  // forces the chorus early and keeps it going while the fight lasts.
  //
  // Note numbers in track data are semitones relative to the track's key.
  // ===========================================================================

  const STEPS_PER_BAR = 16;
  const LOOKAHEAD = 0.15; // seconds scheduled ahead of the audio clock

  const chord = (root, minor) => ({ root, minor });

  // --- Main motif (shared by the title theme and the desert mission) --------
  const ANTHEM_CHORDS = [
    chord(0, true), chord(8, false), chord(10, false), chord(0, true),
    chord(0, true), chord(8, false), chord(5, true), chord(7, false),
  ];
  const ANTHEM_LEAD = [
    [[0, 7, 3], [3, 5, 1], [4, 7, 4], [8, 12, 6], [14, 10, 2]],
    [[0, 8, 6], [6, 7, 2], [8, 5, 4], [12, 3, 4]],
    [[0, 7, 3], [3, 5, 1], [4, 7, 4], [8, 10, 4], [12, 12, 4]],
    [[0, 12, 12], [12, 14, 2], [14, 15, 2]],
    [[0, 17, 6], [6, 15, 2], [8, 14, 4], [12, 12, 4]],
    [[0, 15, 6], [6, 14, 2], [8, 12, 4], [12, 10, 4]],
    [[0, 10, 3], [3, 12, 1], [4, 14, 4], [8, 15, 4], [12, 14, 4]],
    [[0, 11, 6], [6, 14, 2], [8, 19, 8]],
  ];

  const TRACKS = {
    // Majestic, slower take on the anthem for the title screen.
    title: {
      title: 'Operation: Golden Egg',
      key: 50, // D3
      tempo: 104,
      chords: ANTHEM_CHORDS,
      bass: [0, null, null, null, null, null, null, null, 0, null, null, null, 7, null, null, null],
      drums: {
        low: { kick: 'x.......x.......', snare: '................', hat: '....x.......x...' },
        high: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
        fill: '....x.......xxxx',
      },
      stabs: { verse: [], chorus: [0] },
      lead: ANTHEM_LEAD,
      leadOctave: 12,
      pad: true,
      arp: true,
    },

    // Mission theme 1: driving galloping bass, the anthem in full force.
    desert: {
      title: 'Sandstorm Offensive',
      key: 50, // D3
      tempo: 152,
      chords: ANTHEM_CHORDS,
      bass: [0, null, 0, 0, 12, null, 0, 0, 0, null, 0, 0, 12, null, 7, null],
      drums: {
        low: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
        high: { kick: 'x..x..x...x..x..', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
        fill: '....x...x.xxxxxx',
      },
      stabs: { verse: [0], chorus: [0, 6, 10] },
      lead: ANTHEM_LEAD,
      leadOctave: 12,
      pad: false,
      arp: true,
    },

    // Mission theme 2: heavy half-time verse into a soaring E-minor chorus.
    dusk: {
      title: 'Crimson Horizon',
      key: 52, // E3
      tempo: 140,
      chords: [
        chord(0, true), chord(8, false), chord(3, false), chord(10, false),
        chord(0, true), chord(8, false), chord(5, true), chord(7, false),
      ],
      bass: [0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, 12, null, 7],
      drums: {
        low: { kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.x.x.x.x.x.x.x.' },
        high: { kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx' },
        fill: '....x.......xxxx',
      },
      stabs: { verse: [0], chorus: [0, 3, 6, 10] },
      lead: [
        [[0, 7, 6], [6, 10, 2], [8, 12, 8]],
        [[0, 15, 6], [6, 14, 2], [8, 12, 4], [12, 10, 4]],
        [[0, 14, 4], [4, 15, 4], [8, 19, 8]],
        [[0, 17, 8], [8, 14, 4], [12, 10, 4]],
        [[0, 12, 3], [3, 14, 1], [4, 15, 4], [8, 19, 6], [14, 17, 2]],
        [[0, 20, 8], [8, 19, 4], [12, 15, 4]],
        [[0, 17, 6], [6, 15, 2], [8, 12, 8]],
        [[0, 14, 4], [4, 19, 4], [8, 23, 8]],
      ],
      leadOctave: 12,
      pad: false,
      arp: true,
    },

    // Mission theme 3: stealthy pulsing 16th-note bass, tense A-minor lines.
    night: {
      title: 'Silent Infiltration',
      key: 45, // A2
      tempo: 126,
      chords: [
        chord(0, true), chord(8, false), chord(5, true), chord(7, false),
        chord(0, true), chord(10, false), chord(8, false), chord(7, false),
      ],
      bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 7, 12, 7],
      drums: {
        low: { kick: 'x.......x.......', snare: '................', hat: '....x.......x...' },
        high: { kick: 'x..x....x..x....', snare: '....x.......x...', hat: '..x...x...x...x.' },
        fill: '....x.....x.xxxx',
      },
      stabs: { verse: [], chorus: [0, 10] },
      lead: [
        [[0, 0, 4], [4, 3, 4], [8, 7, 4], [12, 12, 4]],
        [[0, 12, 6], [6, 10, 2], [8, 8, 8]],
        [[0, 5, 4], [4, 8, 4], [8, 12, 6], [14, 10, 2]],
        [[0, 11, 12], [12, 7, 4]],
        [[0, 12, 4], [4, 15, 4], [8, 19, 8]],
        [[0, 17, 6], [6, 15, 2], [8, 14, 8]],
        [[0, 12, 4], [4, 15, 4], [8, 20, 8]],
        [[0, 19, 6], [6, 14, 2], [8, 11, 8]],
      ],
      leadOctave: 24,
      pad: true,
      arp: true,
    },

    // Supply depot: relaxed F-major groove, no lead.
    depot: {
      title: 'Supply Run',
      key: 53, // F3
      tempo: 100,
      chords: [
        chord(0, false), chord(9, true), chord(5, false), chord(7, false),
        chord(0, false), chord(9, true), chord(5, false), chord(7, false),
      ],
      bass: [0, null, null, null, 7, null, null, null, 12, null, null, null, 7, null, null, null],
      drums: {
        low: { kick: 'x.......x.......', snare: '................', hat: '..x...x...x...x.' },
        high: { kick: 'x.......x.......', snare: '................', hat: '..x...x...x...x.' },
        fill: null,
      },
      stabs: { verse: [], chorus: [] },
      lead: null,
      leadOctave: 12,
      pad: true,
      arp: true,
    },

    // Boss battle: relentless C-minor, always in full-chorus mode.
    boss: {
      title: 'Big Cheese Assault',
      key: 48, // C3
      tempo: 168,
      alwaysChorus: true,
      chords: [
        chord(0, true), chord(8, false), chord(10, false), chord(7, false),
        chord(0, true), chord(1, false), chord(10, false), chord(7, false),
      ],
      bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 7, 12, 7],
      drums: {
        low: { kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx' },
        high: { kick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx' },
        fill: '....x...xxxxxxxx',
      },
      stabs: { verse: [0, 3, 6, 10, 12], chorus: [0, 3, 6, 10, 12] },
      lead: [
        [[0, 12, 2], [2, 12, 2], [4, 15, 2], [6, 12, 2], [8, 19, 4], [12, 17, 2], [14, 15, 2]],
        [[0, 15, 4], [4, 12, 4], [8, 8, 4], [12, 12, 4]],
        [[0, 14, 2], [2, 14, 2], [4, 17, 2], [6, 14, 2], [8, 22, 4], [12, 20, 2], [14, 19, 2]],
        [[0, 19, 8], [8, 23, 4], [12, 26, 4]],
        [[0, 24, 4], [4, 22, 2], [6, 20, 2], [8, 19, 4], [12, 15, 4]],
        [[0, 20, 4], [4, 17, 4], [8, 13, 8]],
        [[0, 22, 4], [4, 20, 2], [6, 19, 2], [8, 17, 4], [12, 14, 4]],
        [[0, 19, 4], [4, 23, 4], [8, 26, 4], [12, 31, 4]],
      ],
      leadOctave: 12,
      pad: false,
      arp: false,
    },

    // ---------------------------------------------------- the mission mixtape
    // Original tunes written in the spirit of classic action-movie scores.

    // Underdog training-montage anthem: bright brass, major key, marching beat.
    underdog: {
      title: 'Underdog Anthem',
      key: 50, // D major
      tempo: 116,
      chords: [
        chord(0, false), chord(5, false), chord(7, false), chord(0, false),
        chord(9, true), chord(5, false), chord(10, false), chord(7, false),
      ],
      bass: [0, null, 12, null, 0, null, 12, null, 0, null, 12, null, 0, null, 7, null],
      drums: {
        low: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
        high: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx' },
        fill: '....x...xxxxxxxx',
      },
      stabs: { verse: [0], chorus: [0, 6, 8] },
      stabChord: 'triad', // full major brass hits instead of power chords
      lead: [
        [[0, 7, 4], [4, 12, 6], [10, 11, 1], [11, 12, 1], [12, 14, 4]],
        [[0, 16, 8], [8, 14, 2], [10, 12, 2], [12, 9, 4]],
        [[0, 11, 4], [4, 14, 4], [8, 19, 6], [14, 17, 2]],
        [[0, 16, 12], [12, 12, 2], [14, 14, 2]],
        [[0, 16, 4], [4, 21, 6], [10, 19, 2], [12, 16, 4]],
        [[0, 17, 6], [6, 16, 2], [8, 12, 4], [12, 9, 4]],
        [[0, 14, 4], [4, 17, 4], [8, 22, 8]],
        [[0, 19, 6], [6, 21, 2], [8, 23, 8]],
      ],
      leadOctave: 12,
      pad: true,
      arp: true,
    },

    // Mountain-rescue epic: slow, huge and sweeping, with timpani.
    summit: {
      title: 'Summit Fever',
      key: 43, // G minor
      tempo: 92,
      chords: [
        chord(0, true), chord(8, false), chord(3, false), chord(10, false),
        chord(0, true), chord(5, true), chord(8, false), chord(7, false),
      ],
      bass: [0, null, null, null, null, null, null, null, 12, null, null, null, 7, null, null, null],
      drums: {
        low: { kick: 'x.........x.....', snare: '................', hat: '................', timp: 'x.......x...x.x.' },
        high: { kick: 'x.....x...x.....', snare: '........x.......', hat: '..x...x...x...x.', timp: 'x..x..x.x...xxxx' },
        fill: '........x...xxxx',
      },
      stabs: { verse: [], chorus: [0, 8] },
      stabChord: 'triad',
      lead: [
        [[0, 7, 6], [6, 12, 2], [8, 15, 8]],
        [[0, 12, 8], [8, 15, 4], [12, 20, 4]],
        [[0, 19, 12], [12, 17, 2], [14, 15, 2]],
        [[0, 17, 8], [8, 14, 4], [12, 10, 4]],
        [[0, 12, 4], [4, 19, 8], [12, 24, 4]],
        [[0, 24, 6], [6, 20, 2], [8, 17, 8]],
        [[0, 15, 4], [4, 20, 4], [8, 24, 6], [14, 22, 2]],
        [[0, 23, 8], [8, 26, 4], [12, 19, 4]],
      ],
      leadOctave: 12,
      pad: true,
      arp: false,
    },

    // Spy caper in 5/4: a sneaky 2+3+2+3 pulse and a low creeping motif.
    impossible: {
      title: 'Impossible Odds',
      key: 49, // C# minor
      tempo: 150,
      barSteps: 20, // five beats to the bar
      chords: [
        chord(0, true), chord(0, true), chord(1, false), chord(0, true),
        chord(8, false), chord(7, false), chord(0, true), chord(7, false),
      ],
      bass: [0, null, 0, null, 10, null, null, null, 12, null, 0, null, 0, null, 7, null, null, null, 5, null],
      drums: {
        low: { kick: 'x.........x.........', snare: '....x.........x.....', hat: 'x.x.x.x.x.x.x.x.x.x.' },
        high: { kick: 'x...x.....x...x.....', snare: '......x.........x...', hat: 'xxxxxxxxxxxxxxxxxxxx' },
        fill: '......x...x.x.xxxxxx',
      },
      stabs: { verse: [], chorus: [0, 4, 10, 14] },
      verseLead: [
        [[0, 0, 2], [4, 3, 2], [10, 7, 4]],
        [[0, 8, 2], [4, 7, 6]],
        [[0, 1, 2], [4, 5, 2], [10, 8, 4]],
        [[0, 7, 2], [4, 6, 2], [10, 7, 6]],
        [[0, 8, 2], [4, 12, 2], [10, 15, 4]],
        [[0, 14, 2], [4, 11, 6]],
        [[0, 12, 2], [4, 10, 2], [10, 7, 4]],
        [[0, 11, 2], [4, 7, 2], [10, 2, 6]],
      ],
      lead: [
        [[0, 12, 3], [3, 12, 1], [4, 15, 6], [10, 14, 4], [14, 10, 6]],
        [[0, 12, 4], [4, 7, 6], [10, 8, 4], [14, 11, 6]],
        [[0, 13, 10], [10, 12, 4], [14, 8, 6]],
        [[0, 7, 4], [4, 12, 6], [10, 15, 10]],
        [[0, 20, 6], [6, 19, 4], [10, 15, 4], [14, 12, 6]],
        [[0, 19, 4], [4, 23, 6], [10, 19, 4], [14, 14, 6]],
        [[0, 24, 6], [6, 22, 4], [10, 19, 4], [14, 15, 6]],
        [[0, 14, 4], [4, 11, 6], [10, 7, 10]],
      ],
      leadOctave: 12,
      pad: true,
      arp: true,
    },

    // 80s action-movie synth: pumping octave bass and a big neon hook.
    neon: {
      title: 'Neon Commando',
      key: 47, // B minor
      tempo: 132,
      chords: [
        chord(0, true), chord(10, false), chord(8, false), chord(10, false),
        chord(0, true), chord(10, false), chord(8, false), chord(7, false),
      ],
      bass: [0, null, 12, null, 0, null, 12, null, 0, null, 12, null, 0, null, 12, 12],
      drums: {
        low: { kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
        high: { kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx' },
        fill: '....x...x.x.xxxx',
      },
      stabs: { verse: [], chorus: [0, 6, 12] },
      lead: [
        [[0, 12, 6], [6, 15, 6], [12, 19, 4]],
        [[0, 17, 6], [6, 14, 6], [12, 10, 4]],
        [[0, 15, 6], [6, 12, 6], [12, 8, 2], [14, 10, 2]],
        [[0, 14, 12], [12, 17, 4]],
        [[0, 19, 6], [6, 22, 6], [12, 24, 4]],
        [[0, 22, 6], [6, 19, 6], [12, 17, 4]],
        [[0, 20, 4], [4, 19, 4], [8, 15, 4], [12, 12, 4]],
        [[0, 14, 6], [6, 11, 6], [12, 7, 4]],
      ],
      leadOctave: 12,
      pad: false,
      arp: true,
      arpEvery: 1, // 16th-note sequencer arp
    },

    // ---------------------------------------------------------- jingles
    // events: [step, instrument, note(s), lengthInSteps]
    start: {
      title: 'Mission Start',
      key: 50,
      tempo: 150,
      oneShot: true,
      length: 32,
      events: [
        [0, 'snare', 0.3], [1, 'snare', 0.35], [2, 'snare', 0.4], [3, 'snare', 0.45],
        [4, 'snare', 0.5], [5, 'snare', 0.6], [6, 'snare', 0.7], [7, 'snare', 0.8],
        [0, 'lead', 0, 2], [2, 'lead', 3, 2], [4, 'lead', 7, 2],
        [8, 'lead', 12, 14], [8, 'stab', 0], [8, 'kick'], [8, 'crash'], [8, 'bass', 0, 8],
        [8, 'pad', [0, 7, 12, 15], 20],
        [14, 'stab', 0], [14, 'kick'], [16, 'bass', 0, 4],
      ],
    },
    win: {
      title: 'Mission Complete',
      key: 50,
      tempo: 140,
      oneShot: true,
      length: 48,
      events: [
        [0, 'lead', 7, 2], [2, 'lead', 7, 1], [3, 'lead', 7, 1], [4, 'lead', 12, 4],
        [4, 'stab', 0], [4, 'kick'],
        [8, 'lead', 10, 2], [10, 'lead', 12, 2], [8, 'stab', 10], [8, 'kick'],
        [8, 'snare', 0.4], [9, 'snare', 0.5], [10, 'snare', 0.6], [11, 'snare', 0.7],
        [12, 'lead', 16, 24], [12, 'pad', [0, 4, 7, 12, 16], 32], [12, 'stab', 0], [12, 'kick'],
        [12, 'crash'], [12, 'bass', 0, 16],
      ],
    },
    gameover: {
      title: 'Game Over',
      key: 50,
      tempo: 84,
      oneShot: true,
      length: 32,
      events: [
        [0, 'lead', 12, 4], [0, 'pad', [0, 3, 7], 8], [0, 'bass', 0, 8],
        [4, 'lead', 10, 4],
        [8, 'lead', 8, 4], [8, 'pad', [8, 12, 15], 8], [8, 'bass', 8, 8],
        [12, 'lead', 7, 16], [16, 'pad', [7, 11, 14], 16], [16, 'bass', -5, 16], [16, 'kick'],
      ],
    },
  };

  const midiToFreq = (n) => 440 * Math.pow(2, (n - 69) / 12);

  const MISSION_THEMES = ['desert', 'dusk', 'night'];
  // Every loop track a mission can play. Mission 1 always opens on the anthem.
  const PLAYLIST = ['desert', 'dusk', 'night', 'underdog', 'summit', 'impossible', 'neon'];

  // The mission's song (pure; exported for tests): each run shuffles the playlist,
  // so every song plays once before any repeats and none plays twice in a row.
  function missionTrackFor(runSeed, stage) {
    if (!(stage > 1)) return 'desert';
    const rest = PLAYLIST.filter((n) => n !== 'desert');
    let h = ((runSeed >>> 0) ^ 0x5bd1e995) >>> 0;
    const rand = () => {
      h = (h + 0x6d2b79f5) >>> 0;
      let x = Math.imul(h ^ (h >>> 15), 1 | h);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const order = rest.concat('desert');
    return order[(stage - 2) % order.length];
  }

  // Decide which track fits the current game state (pure; exported for tests).
  // Paused keeps whatever the mission is playing (the engine ducks it instead).
  function pickTrack(state, theme, bossActive = false, missionTrack = null) {
    if (state === 'title') return 'title';
    if (state === 'shop') return 'depot';
    if (state === 'won') return 'win';
    if (state === 'lost') return 'gameover';
    if (state === 'playing' || state === 'paused') {
      if (bossActive) return 'boss';
      if (PLAYLIST.includes(missionTrack)) return missionTrack;
      return MISSION_THEMES.includes(theme) ? theme : 'desert';
    }
    return null;
  }

  function bossIsActive(game) {
    const b = game && game.boss;
    return !!b && (b.state === 'intro' || b.state === 'fight' || b.state === 'dying');
  }

  // 0..1 threat level from what's happening around the player (pure; exported for tests).
  function measureThreat(game) {
    if (!game || !game.level) return 0;
    const cam = game.camera || { x: 0 };
    let threat = 0;
    for (const e of game.level.enemies || []) {
      if (!e.alive) continue;
      if (e.x < cam.x - 40 || e.x > cam.x + 520) continue;
      threat += e.type === 'armored' ? 0.35 : 0.25;
    }
    threat += (game.enemyShots ? game.enemyShots.length : 0) * 0.1;
    threat += (game.explosions ? game.explosions.length : 0) * 0.12;
    if (game.player && game.player.hp <= 1) threat += 0.2;
    return Math.min(1, threat);
  }

  class Music {
    constructor(sfx, storage) {
      this.sfx = sfx || null;
      this.storage = storage || null;
      this.ctx = null;
      this.volume = 0.5;
      this.muted = this.loadMuted();
      this.trackName = null;
      this.track = null;
      this.followUp = null;
      this.step = 0;
      this.nextNoteTime = 0;
      this.section = 'verse';
      this.intensity = 0;
      this.wanted = null;
      this.stageKey = null;
      this.bus = null;
      this.lastUpdate = 0;
    }

    loadMuted() {
      try {
        return !!(this.storage && this.storage.getItem('cluckdash-music') === 'off');
      } catch (_) {
        return false;
      }
    }

    // Must be called from a user gesture (browsers block audio until then).
    unlock() {
      if (typeof window === 'undefined') return;
      if (!this.ctx) {
        let ctx = this.sfx && this.sfx.ctx;
        if (!ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          ctx = new AudioCtx();
          if (this.sfx) this.sfx.ctx = ctx; // share one context with the sound effects
        }
        this.ctx = ctx;
        this.buildMasterChain();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }

    buildMasterChain() {
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      // Hall reverb from a generated decaying-noise impulse.
      this.reverb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.8);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const data = impulse.getChannelData(c);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      this.reverb.buffer = impulse;
      const revOut = ctx.createGain();
      revOut.gain.value = 0.32;
      this.reverb.connect(revOut);
      revOut.connect(this.master);

      // Tempo-synced echo for the lead and arps.
      this.delay = ctx.createDelay(1.5);
      this.delay.delayTime.value = 0.3;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      const delayOut = ctx.createGain();
      delayOut.gain.value = 0.22;
      this.delay.connect(fb);
      fb.connect(this.delay);
      this.delay.connect(delayOut);
      delayOut.connect(this.master);

      // White noise for drums.
      const nlen = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
      const nd = this.noise.getChannelData(0);
      for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    }

    toggleMute() {
      this.muted = !this.muted;
      try {
        if (this.storage) this.storage.setItem('cluckdash-music', this.muted ? 'off' : 'on');
      } catch (_) {
        /* storage unavailable */
      }
      if (this.ctx) {
        const t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * (this.ducked ? 0.25 : 1), t, 0.08);
        // Restart the current loop cleanly on unmute (jingles are simply skipped).
        const loop = this.wanted && TRACKS[this.wanted] && !TRACKS[this.wanted].oneShot ? this.wanted : null;
        if (!this.muted && loop) this.play(loop);
      }
      return this.muted;
    }

    // Called once per rendered frame.
    update(game) {
      if (!this.ctx || this.ctx.state !== 'running' || !game) return;
      const now = this.ctx.currentTime;
      const dt = Math.min(0.1, Math.max(0, now - this.lastUpdate));
      this.lastUpdate = now;

      // Smooth the threat level so the music doesn't flicker between sections.
      const target = game.state === 'playing' || game.state === 'paused' ? measureThreat(game) : 0;
      this.setDucked(game.state === 'paused');
      // Random events crank the music up to full intensity.
      this.forceChorus = !!(game.event && game.state === 'playing');
      const rate = target > this.intensity ? 2.5 : 0.6;
      this.intensity += (target - this.intensity) * Math.min(1, dt * rate);

      const theme = game.level && game.level.theme;
      const song = game.runSeed !== undefined ? missionTrackFor(game.runSeed, game.stage) : null;
      const want = pickTrack(game.state, theme, bossIsActive(game), song);
      const stageKey = `${game.runSeed}:${game.stage}`;
      const inMission = game.state === 'playing' || game.state === 'paused';
      if (want !== this.wanted || (inMission && stageKey !== this.stageKey)) {
        const prev = this.wanted;
        const newStage = stageKey !== this.stageKey;
        this.wanted = want;
        this.stageKey = stageKey;
        // Fanfare only when a mission actually begins (not after shop/boss/pause).
        const missionBegins = newStage || prev === null || prev === 'title' || prev === 'win' || prev === 'gameover';
        if (want && want !== 'boss' && inMission && missionBegins) {
          this.play('start', want); // fanfare, then the mission theme
        } else if (want) {
          this.play(want);
        } else {
          this.stop();
        }
      }

      if (this.muted || !this.track) return;
      // Re-sync after the tab was hidden (rAF paused) instead of bursting notes.
      if (this.nextNoteTime < now - 0.1) this.nextNoteTime = now + 0.05;
      while (this.nextNoteTime < now + LOOKAHEAD) {
        if (this.track.oneShot && this.step >= this.track.length) {
          if (this.followUp) {
            this.play(this.followUp, null, this.nextNoteTime);
          } else {
            this.track = null;
            return;
          }
        }
        this.scheduleStep(this.step, this.nextNoteTime);
        this.nextNoteTime += this.stepDur();
        this.step++;
      }
    }

    // Settings slider: 0..1 (the mix tops out at 0.5 master gain).
    setVolume(v) {
      this.volume = 0.5 * Math.max(0, Math.min(1, Number(v) || 0));
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.volume * (this.ducked ? 0.25 : 1), t, 0.05);
    }

    // Pause: drop the music to a muffled murmur instead of stopping it.
    setDucked(ducked) {
      if (!this.ctx || ducked === this.ducked) return;
      this.ducked = ducked;
      if (this.muted) return;
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(ducked ? this.volume * 0.25 : this.volume, t, 0.12);
    }

    stepDur() {
      return 60 / this.track.tempo / 4;
    }

    play(name, followUp = null, startAt = null) {
      const track = TRACKS[name];
      if (!track || !this.ctx) return;
      const ctx = this.ctx;
      const t = startAt !== null ? startAt : ctx.currentTime + 0.06;
      this.fadeOutBus(t);

      const bus = ctx.createGain();
      bus.connect(this.master);
      const rev = ctx.createGain();
      rev.connect(this.reverb);
      const dly = ctx.createGain();
      dly.connect(this.delay);
      this.bus = { dry: bus, rev, dly };

      this.trackName = name;
      this.track = track;
      if (!track.oneShot && this.onTrack) this.onTrack(name, track.title);
      this.followUp = followUp;
      this.step = 0;
      this.section = 'verse';
      this.nextNoteTime = t;
      this.delay.delayTime.setValueAtTime((60 / track.tempo) * 0.75, t); // dotted eighth
      if (track.oneShot) {
        this.eventsByStep = new Map();
        for (const ev of track.events) {
          if (!this.eventsByStep.has(ev[0])) this.eventsByStep.set(ev[0], []);
          this.eventsByStep.get(ev[0]).push(ev);
        }
      }
    }

    stop() {
      if (this.ctx) this.fadeOutBus(this.ctx.currentTime);
      this.track = null;
      this.trackName = null;
    }

    fadeOutBus(t) {
      if (!this.bus) return;
      const old = this.bus;
      for (const node of [old.dry, old.rev, old.dly]) {
        node.gain.cancelScheduledValues(t);
        node.gain.setValueAtTime(node.gain.value, t);
        node.gain.linearRampToValueAtTime(0, t + 0.35);
      }
      setTimeout(() => {
        for (const node of [old.dry, old.rev, old.dly]) node.disconnect();
      }, 1500);
      this.bus = null;
    }

    // ------------------------------------------------------------ sequencing
    scheduleStep(step, t) {
      const track = this.track;
      if (track.oneShot) {
        for (const ev of this.eventsByStep.get(step) || []) this.playEvent(ev, t);
        return;
      }

      const barSteps = track.barSteps || STEPS_PER_BAR;
      const s = step % barSteps;
      const bar = Math.floor(step / barSteps);
      const bars = track.chords.length;
      const loopBar = bar % bars;
      if (s === 0) this.chooseSection(bar, loopBar);

      const ch = track.chords[loopBar];
      const high = this.section === 'chorus';
      const sd = this.stepDur();
      const dr = high ? track.drums.high : track.drums.low;
      const snarePat = high && loopBar === bars - 1 && track.drums.fill ? track.drums.fill : dr.snare;

      if (dr.kick[s] === 'x') this.kick(t);
      if (snarePat[s] === 'x') this.snare(t, high && loopBar === bars - 1 && s >= 8 ? 0.35 + (s - 8) * 0.06 : 0.6);
      if (dr.hat[s] === 'x') this.hat(t, s % 4 === 2 ? 0.07 : 0.045);
      if (dr.timp && dr.timp[s] === 'x') this.timpani(track.key - 12 + ch.root, t, s === 0 ? 1 : 0.7);
      if (high && s === 0 && loopBar === 0) this.crash(t);

      const b = track.bass[s];
      if (b !== null && b !== undefined) this.bass(track.key - 12 + ch.root + b, t, sd * 0.85);

      const stabs = high ? track.stabs.chorus : track.stabs.verse;
      const third = ch.minor ? 3 : 4;
      if (stabs.includes(s)) {
        this.stab(track.key + ch.root, t, sd * 1.6, track.stabChord === 'triad' ? [0, third, 7, 12] : undefined);
      }

      if (s === 0 && (track.pad || !high)) {
        this.pad([0, third, 7].map((n) => track.key + ch.root + n), t, sd * barSteps, high ? 0.6 : 1);
      }

      const every = track.arpEvery || 2;
      if (track.arp && !high && s % every === 0) {
        const tones = [0, third, 7, 12, 7, third];
        const n = tones[(s / every) % tones.length];
        this.arp(track.key + 12 + ch.root + n, t, sd * (every === 1 ? 0.9 : 1.5));
      }

      if (!high && track.verseLead) {
        for (const ev of track.verseLead[loopBar]) {
          if (ev[0] === s) this.lead(track.key + 12 + ev[1], t, ev[2] * sd, 0.6);
        }
      }

      if (high && track.lead) {
        for (const ev of track.lead[loopBar]) {
          if (ev[0] === s) this.lead(track.key + track.leadOctave + ev[1], t, ev[2] * sd);
        }
      }
    }

    chooseSection(bar, loopBar) {
      const track = this.track;
      const phraseIsChorus = Math.floor(bar / track.chords.length) % 2 === 1;
      const fighting = this.intensity > 0.55 || track.alwaysChorus || this.forceChorus;
      const holding = this.section === 'chorus' && this.intensity > 0.3 && loopBar !== 0;
      this.section = phraseIsChorus || fighting || holding ? 'chorus' : 'verse';
    }

    playEvent(ev, t) {
      const [, type, arg, len] = ev;
      const k = this.track.key;
      const sd = this.stepDur();
      if (type === 'lead') this.lead(k + 12 + arg, t, len * sd);
      else if (type === 'stab') this.stab(k + arg, t, sd * 2.5);
      else if (type === 'pad') this.pad(arg.map((n) => k + n), t, len * sd, 1.6);
      else if (type === 'bass') this.bass(k - 12 + arg, t, len * sd);
      else if (type === 'kick') this.kick(t);
      else if (type === 'snare') this.snare(t, arg || 0.6);
      else if (type === 'crash') this.crash(t);
    }

    // ------------------------------------------------------------ instruments
    voice(type, freq, t) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      return osc;
    }

    envelope(t, attack, peak, hold, release) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
      return g;
    }

    noiseSource(t, dur) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur);
      return src;
    }

    kick(t) {
      const ctx = this.ctx;
      const osc = this.voice('sine', 150, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.bus.dry);
      osc.start(t);
      osc.stop(t + 0.3);
    }

    snare(t, vol = 0.6) {
      const ctx = this.ctx;
      const src = this.noiseSource(t, 0.18);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1900;
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.42 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);

      const body = this.voice('triangle', 200, t);
      body.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.28 * vol, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      body.connect(bg);
      bg.connect(this.bus.dry);
      body.start(t);
      body.stop(t + 0.12);
    }

    hat(t, vol = 0.05) {
      const ctx = this.ctx;
      const src = this.noiseSource(t, 0.05);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.bus.dry);
    }

    crash(t) {
      const ctx = this.ctx;
      const src = this.noiseSource(t, 1.4);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);
    }

    bass(note, t, dur) {
      const ctx = this.ctx;
      const f = midiToFreq(note);
      const saw = this.voice('sawtooth', f, t);
      const sub = this.voice('sine', f / 2, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 5;
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(380, t + Math.max(0.06, dur));
      const g = this.envelope(t, 0.005, 0.2, Math.max(0, dur - 0.05), 0.06);
      const sg = this.envelope(t, 0.005, 0.22, Math.max(0, dur - 0.05), 0.06);
      saw.connect(lp);
      lp.connect(g);
      sub.connect(sg);
      g.connect(this.bus.dry);
      sg.connect(this.bus.dry);
      const end = t + dur + 0.1;
      saw.start(t);
      sub.start(t);
      saw.stop(end);
      sub.stop(end);
    }

    // Brassy lead: detuned saws through a filter that "blows open" on attack, with delayed vibrato.
    lead(note, t, dur, level = 1) {
      const ctx = this.ctx;
      const f = midiToFreq(note);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2.5;
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.exponentialRampToValueAtTime(3400, t + 0.05);
      lp.frequency.exponentialRampToValueAtTime(1900, t + 0.25);
      const g = this.envelope(t, 0.025, 0.085 * level, Math.max(0, dur - 0.08), 0.12);
      lp.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);
      g.connect(this.bus.dly);

      const lfo = this.voice('sine', 5.6, t);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, t);
      lfoGain.gain.linearRampToValueAtTime(0, t + Math.min(0.18, dur * 0.5));
      lfoGain.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.4, dur));
      lfo.connect(lfoGain);

      const end = t + dur + 0.2;
      for (const detune of [-8, 8]) {
        const osc = this.voice('sawtooth', f, t);
        osc.detune.value = detune;
        lfoGain.connect(osc.frequency);
        osc.connect(lp);
        osc.start(t);
        osc.stop(end);
      }
      const sq = this.voice('square', f / 2, t);
      const sqg = ctx.createGain();
      sqg.gain.value = 0.35;
      lfoGain.connect(sq.frequency);
      sq.connect(sqg);
      sqg.connect(lp);
      sq.start(t);
      sq.stop(end);
      lfo.start(t);
      lfo.stop(end);
    }

    // Power chord: root + fifth + octave, short and punchy.
    stab(root, t, dur, intervals = [0, 7, 12]) {
      const ctx = this.ctx;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.exponentialRampToValueAtTime(700, t + dur);
      // Keep a 4-note triad hit about as loud as a 3-note power chord.
      const g = this.envelope(t, 0.004, 0.07 * Math.sqrt(3 / intervals.length), dur * 0.4, dur * 0.6);
      lp.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);
      for (const n of intervals) {
        const osc = this.voice('square', midiToFreq(root + n), t);
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }
    }

    // Timpani: a tuned low drum with a soft mallet thump, for the epic tracks.
    timpani(note, t, vol = 1) {
      const ctx = this.ctx;
      const f = midiToFreq(note);
      const osc = this.voice('sine', f * 1.5, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.55 * vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);
      osc.start(t);
      osc.stop(t + 0.95);
      const src = this.noiseSource(t, 0.06);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.25 * vol, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.bus.dry);
    }

    pad(notes, t, dur, level = 1) {
      const ctx = this.ctx;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const attack = Math.min(0.35, dur * 0.3);
      const g = this.envelope(t, attack, 0.022 * level, Math.max(0, dur - attack - 0.2), 0.45);
      lp.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.rev);
      const end = t + dur + 0.5;
      for (const n of notes) {
        for (const detune of [-6, 6]) {
          const osc = this.voice('sawtooth', midiToFreq(n), t);
          osc.detune.value = detune;
          osc.connect(lp);
          osc.start(t);
          osc.stop(end);
        }
      }
    }

    arp(note, t, dur) {
      const osc = this.voice('square', midiToFreq(note), t);
      const g = this.envelope(t, 0.003, 0.03, dur * 0.2, dur * 0.6);
      osc.connect(g);
      g.connect(this.bus.dry);
      g.connect(this.bus.dly);
      osc.start(t);
      osc.stop(t + dur);
    }
  }

  global.GameMusic = { Music, TRACKS, PLAYLIST, pickTrack, missionTrackFor, measureThreat, bossIsActive, STEPS_PER_BAR };
})(typeof window !== 'undefined' ? window : globalThis);
