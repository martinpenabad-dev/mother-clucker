(function (global) {
  'use strict';

  // =========================================================
  // Mother Clucker — browser bootstrap: DOM HUD, shop, screens,
  // keyboard input and the main loop. Drawing is done by GameRenderer.
  // =========================================================

  const POWERUP_INFO = {
    hmg: { label: 'HMG', max: 12 },
    spread: { label: 'SPREAD', max: 12 },
    shield: { label: 'SHIELD', max: 8 },
    magnet: { label: 'MAGNET', max: 15 },
  };

  const SHORT_SKILL_NAMES = {
    glide: 'GLIDE',
    peck: 'PECK',
    dash: 'DASH',
    doublejump: 'FLAP',
    kick: 'KICK',
    pound: 'POUND',
  };

  const SHORT_KEYS = {
    glide: 'HOLD JUMP',
    peck: 'J/Z',
    dash: 'SHIFT',
    doublejump: 'AIR JUMP',
    kick: 'K/X',
    pound: 'AIR ↓',
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function iconImg(icons, key, className, alt) {
    const src = icons && icons[key];
    if (!src) {
      const ph = el('span', className + ' icon-missing');
      ph.setAttribute('aria-hidden', 'true');
      return ph;
    }
    const img = el('img', className);
    img.src = src;
    img.alt = alt || key;
    img.draggable = false;
    return img;
  }

  function getStorage() {
    try {
      const s = window.localStorage;
      const probe = '__cluck_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (err) {
      return null;
    }
  }

  // Friendly crash screen instead of a frozen canvas.
  let crashed = false;
  function showCrash(err) {
    if (crashed) return;
    crashed = true;
    try {
      console.error(err);
      const g = global.__cluckGame;
      if (g && g.achievements) g.achievements.flush();
      const screen = document.getElementById('crash-screen');
      const detail = document.getElementById('crash-detail');
      if (detail) detail.textContent = String((err && (err.message || err)) || 'Unknown error').slice(0, 160);
      if (screen) screen.classList.remove('hidden');
    } catch (e) {
      /* nothing more we can do */
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('error', (e) => {
      // Ignore errors from browser extensions and other people's scripts.
      const file = e.filename || '';
      if (file && !(file.startsWith(location.origin) || file.startsWith('file:')) ) return;
      if (file && !/\/js\/[a-z]+\.js/.test(file)) return;
      showCrash(e.error || e.message);
    });
  }

  function init() {
    const canvas = document.getElementById('game');
    if (!canvas) return;
    const reloadBtn = document.getElementById('btn-crash-reload');
    if (reloadBtn) reloadBtn.addEventListener('click', () => window.location.reload());

    const GL = global.GameLevel;
    const { ChickenGame } = global.ChickenGameEngine;
    const SKILLS = GL.SKILLS || [];
    const SUPPLIES = GL.SUPPLIES || [];

    let renderer = null;
    try {
      if (global.GameRenderer && typeof global.GameRenderer.create === 'function') {
        renderer = global.GameRenderer.create(canvas);
      }
    } catch (err) {
      console.error('GameRenderer failed to initialise', err);
    }
    const icons = (renderer && renderer.icons) || {};

    const rootStyle = document.documentElement.style;
    if (icons.heart) rootStyle.setProperty('--heart-img', `url(${icons.heart})`);
    if (icons.seed) rootStyle.setProperty('--seed-img', `url(${icons.seed})`);
    if (icons.armor) rootStyle.setProperty('--armor-img', `url(${icons.armor})`);

    const sfx = global.SoundFX ? new global.SoundFX() : {};
    const storage = getStorage();

    // DOM
    const $ = (id) => document.getElementById(id);
    const hud = $('hud');
    const heartsEl = $('hearts');
    const seedCountEl = $('seed-count');
    const chickCountEl = $('chick-count');
    const missionVariantEl = $('mission-variant');
    const endRank = $('end-rank');
    const powerupsEl = $('powerups');
    const skillBar = $('skill-bar');
    const missionStageEl = $('mission-stage');
    const scoreEl = $('score-count');
    const bestEl = $('best-count');
    const contextPrompt = $('context-prompt');
    const titleScreen = $('title-screen');
    const titleBest = $('title-best');
    const shopScreen = $('shop-screen');
    const shopSeedCount = $('shop-seed-count');
    const shopSkillsEl = $('shop-skills');
    const shopSuppliesEl = $('shop-supplies');
    const endScreen = $('end-screen');
    const endTitle = $('end-title');
    const endMessage = $('end-message');
    const endStats = $('end-stats');
    const endBest = $('end-best');
    const achScreen = $('ach-screen');
    const achList = $('ach-list');
    const achCount = $('ach-count');
    const achToast = $('ach-toast');
    const touchButtons = [$('btn-touch-title'), $('btn-pause-touch')];
    const btnShop = $('btn-shop');
    const btnCloseShop = $('btn-close-shop');
    const btnMute = $('btn-mute');
    const btnMusic = $('btn-music');
    const btnRestart = $('btn-restart');
    const pauseScreen = $('pause-screen');
    const pauseInfo = $('pause-info');
    const btnResume = $('btn-resume');
    const btnPauseMusic = $('btn-pause-music');
    const btnPauseSfx = $('btn-pause-sfx');
    const btnPauseRestart = $('btn-pause-restart');
    const btnPauseQuit = $('btn-pause-quit');

    // Skill badges generated from SKILLS
    const badges = {};
    skillBar.innerHTML = '';
    for (const skill of SKILLS) {
      const badge = el('div', 'skill-badge locked');
      badge.id = `badge-${skill.id}`;
      badge.title = `${skill.name} (${skill.keyLabel})`;
      badge.appendChild(iconImg(icons, skill.iconKey, 'badge-icon', skill.name));
      const txt = el('div', 'badge-text');
      txt.appendChild(el('span', 'badge-name', SHORT_SKILL_NAMES[skill.id] || skill.name.toUpperCase()));
      txt.appendChild(el('span', 'badge-key', SHORT_KEYS[skill.id] || skill.keyLabel));
      badge.appendChild(txt);
      skillBar.appendChild(badge);
      badges[skill.id] = badge;
    }

    let game = null;
    let lastScore = -1;
    let powerupNodes = {};

    function bestText(best) {
      if (!best || (!best.stage && !best.score)) return 'NO RECORD YET';
      return `MISSION ${best.stage} • ${best.score} PTS`;
    }

    function updateHUD() {
      if (!game) return;
      const p = game.player;
      heartsEl.innerHTML = '';
      for (let i = 0; i < p.maxHp; i++) {
        heartsEl.appendChild(el('span', 'heart' + (i < p.hp ? '' : ' empty')));
      }
      if (p.armor > 0) {
        const pips = el('span', 'armor-pips');
        for (let i = 0; i < 3; i++) pips.appendChild(el('span', 'armor-pip' + (i < p.armor ? '' : ' empty')));
        heartsEl.appendChild(pips);
      }
      seedCountEl.textContent = game.seedsCollected;
      shopSeedCount.textContent = game.seedsCollected;
      missionStageEl.textContent = `MISSION ${game.stage}`;
      const lv = game.level || {};
      if (missionVariantEl) missionVariantEl.textContent = lv.variantName || '';
      if (chickCountEl) chickCountEl.textContent = `${game.stageChicks || 0}/${(lv.cages || []).length}`;
      const best = game.getBest();
      bestEl.textContent = best.score ? `${best.score}` : '-';
      for (const id of Object.keys(badges)) badges[id].classList.toggle('locked', !game.skills[id]);
      if (game.state === 'shop') renderShop();
    }

    function updateDynamicHUD() {
      if (!game) return;
      if (game.score !== lastScore) {
        lastScore = game.score;
        scoreEl.textContent = game.score;
      }
      const pw = game.player.powerups || {};
      for (const key of Object.keys(POWERUP_INFO)) {
        const left = pw[key] || 0;
        let node = powerupNodes[key];
        if (left > 0) {
          if (!node) {
            node = el('div', `powerup panel powerup-${key}`);
            node.appendChild(iconImg(icons, key, 'powerup-icon', POWERUP_INFO[key].label));
            const col = el('div', 'powerup-col');
            col.appendChild(el('span', 'powerup-label', POWERUP_INFO[key].label));
            const bar = el('div', 'powerup-bar');
            const fill = el('div', 'powerup-fill');
            bar.appendChild(fill);
            col.appendChild(bar);
            node.appendChild(col);
            node._fill = fill;
            powerupsEl.appendChild(node);
            powerupNodes[key] = node;
          }
          const pct = Math.max(0, Math.min(1, left / POWERUP_INFO[key].max));
          node._fill.style.width = `${(pct * 100).toFixed(1)}%`;
          node.classList.toggle('expiring', left < 2.5);
        } else if (node) {
          node.remove();
          delete powerupNodes[key];
        }
      }
    }

    function buildCard(item, opts) {
      const card = el('div', 'shop-card' + (opts.owned ? ' owned' : ''));
      const top = el('div', 'shop-card-top');
      top.appendChild(iconImg(icons, item.iconKey, 'shop-icon', item.name));
      const titleWrap = el('div', 'shop-card-head');
      titleWrap.appendChild(el('div', 'shop-card-title', item.name));
      if (opts.sub) titleWrap.appendChild(el('div', 'shop-card-key', opts.sub));
      top.appendChild(titleWrap);
      card.appendChild(top);
      card.appendChild(el('div', 'shop-card-desc', item.description || ''));

      const footer = el('div', 'shop-card-footer');
      const price = el('div', 'shop-price');
      if (opts.owned) {
        price.appendChild(el('span', 'learned', 'LEARNED'));
      } else {
        price.appendChild(el('span', 'seed-dot'));
        price.appendChild(document.createTextNode(` ${item.cost}`));
      }
      const btn = el('button', 'pixel-btn small' + (opts.affordable && !opts.owned ? ' primary' : ''));
      btn.textContent = opts.label;
      btn.disabled = opts.owned || !opts.affordable;
      btn.addEventListener('click', () => {
        btn.blur();
        if (opts.onBuy()) renderShop();
      });
      footer.appendChild(price);
      footer.appendChild(btn);
      card.appendChild(footer);
      return card;
    }

    function renderShop() {
      shopSeedCount.textContent = game.seedsCollected;
      shopSkillsEl.innerHTML = '';
      for (const skill of SKILLS) {
        const owned = !!game.skills[skill.id];
        const affordable = game.canBuySkill(skill.id);
        shopSkillsEl.appendChild(
          buildCard(skill, {
            owned,
            affordable,
            sub: skill.keyLabel,
            label: owned ? 'OWNED' : affordable ? 'BUY' : 'NEED SEEDS',
            onBuy: () => game.buySkill(skill.id),
          })
        );
      }
      shopSuppliesEl.innerHTML = '';
      const p = game.player;
      for (const sup of SUPPLIES) {
        const affordable = game.canBuySupply(sup.id);
        let sub = '';
        let label = affordable ? 'BUY' : 'NEED SEEDS';
        if (sup.id === 'armor') {
          sub = `ARMOR ${p.armor}/3`;
          if (p.armor >= 3) label = 'MAXED';
        } else if (sup.id === 'heal') {
          sub = `HP ${p.hp}/${p.maxHp}`;
          if (p.hp >= p.maxHp) label = 'FULL HP';
        } else if (sup.id === 'maxhp') {
          sub = `MAX HP ${p.maxHp}/5`;
          if (p.maxHp >= 5) label = 'MAXED';
        }
        shopSuppliesEl.appendChild(
          buildCard(sup, { owned: false, affordable, sub, label, onBuy: () => game.buySupply(sup.id) })
        );
      }
    }

    function showEndScreen(outcome) {
      endScreen.classList.remove('hidden');
      shopScreen.classList.add('hidden');
      const best = game.getBest();
      if (outcome === 'won') {
        endTitle.textContent = `MISSION ${game.stage} COMPLETE!`;
        endMessage.textContent = 'Golden Egg secured! Resupply at the depot and push deeper behind enemy lines.';
        btnRestart.textContent = 'NEXT MISSION';
      } else {
        endTitle.textContent = 'GAME OVER';
        endMessage.textContent = 'Your chicken ran out of hearts. Insert coin and start a new run!';
        btnRestart.textContent = 'NEW RUN';
      }
      renderRank(outcome === 'won' ? game.lastRank : null);
      endStats.innerHTML = '';
      const stats = [
        ['Mission', game.stage],
        ['Score', game.score],
        ['Seeds', game.seedsCollected],
        ['Defeated', game.enemiesDefeated],
        ['Chicks saved', game.chicksRescued || 0],
      ];
      for (const [k, v] of stats) {
        const d = el('div');
        d.appendChild(el('strong', null, `${k}: `));
        d.appendChild(document.createTextNode(String(v)));
        endStats.appendChild(d);
      }
      endBest.textContent = `BEST: ${bestText(best)}`;
      updateHUD();
    }

    function renderRank(rank) {
      if (!endRank) return;
      endRank.innerHTML = '';
      endRank.classList.toggle('hidden', !rank);
      if (!rank) return;
      const letter = el('div', `rank-letter rank-${rank.grade}`, rank.grade);
      const rows = el('div', 'rank-rows');
      const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      const lines = [
        ['Chicks', `${rank.chicks[0]}/${rank.chicks[1]}`, rank.chicks[0] === rank.chicks[1]],
        ['Enemies', `${rank.kills[0]}/${rank.kills[1]}`, rank.kills[0] >= rank.kills[1]],
        ['Hits taken', String(rank.hits), rank.hits === 0],
        ['Time', `${fmt(rank.time)} (par ${fmt(rank.par)})`, rank.time <= rank.par],
      ];
      for (const [k, v, perfect] of lines) {
        const row = el('div', 'rank-row' + (perfect ? ' perfect' : ''));
        row.appendChild(el('span', null, k));
        row.appendChild(el('strong', null, v + (perfect ? ' ★' : '')));
        rows.appendChild(row);
      }
      rows.appendChild(el('div', 'rank-bonus', rank.bonus ? `RANK BONUS +${rank.bonus}` : 'NO RANK BONUS'));
      endRank.appendChild(letter);
      endRank.appendChild(rows);
    }

    function continueAfterEnd() {
      endScreen.classList.add('hidden');
      shopScreen.classList.add('hidden');
      if (game.state === 'won') game.nextStage();
      else game.reset();
      lastScore = -1;
      updateHUD();
    }

    function restartRun() {
      pauseScreen.classList.add('hidden');
      endScreen.classList.add('hidden');
      shopScreen.classList.add('hidden');
      game.reset();
      if (tutorial) tutorial.begin(game);
      lastScore = -1;
      updateHUD();
    }

    function bossFightActive() {
      const b = game.boss;
      return !!b && (b.state === 'intro' || b.state === 'fight' || b.state === 'dying');
    }

    // ---------------------------------------------------------------- pause
    function syncPauseButtons() {
      const m = music && music.muted ? 'MUSIC: OFF' : 'MUSIC: ON';
      const f = sfx.muted ? 'SFX: OFF' : 'SFX: ON';
      if (btnPauseMusic) btnPauseMusic.textContent = m;
      if (btnPauseSfx) btnPauseSfx.textContent = f;
      const sm = $('btn-set-music');
      const sf = $('btn-set-sfx');
      if (sm) sm.textContent = m;
      if (sf) sf.textContent = f;
    }

    function pauseGame() {
      if (!game.pause()) return;
      const boss = bossFightActive() ? ' • BOSS FIGHT' : '';
      pauseInfo.textContent = `MISSION ${game.stage} • SCORE ${game.score}${boss}`;
      syncPauseButtons();
      pauseScreen.classList.remove('hidden');
      for (const k of Object.keys(pressed)) pressed[k] = false;
      keysDown.clear();
    }

    function resumeGame() {
      if (!game.resume()) return;
      pauseScreen.classList.add('hidden');
    }

    function togglePause() {
      if (game.state === 'playing') pauseGame();
      else if (game.state === 'paused') resumeGame();
    }

    function quitToTitle() {
      pauseScreen.classList.add('hidden');
      shopScreen.classList.add('hidden');
      endScreen.classList.add('hidden');
      game.reset();
      game.state = 'title';
      hud.classList.add('hidden');
      refreshTitle();
      selectMenu(0);
      titleScreen.classList.remove('hidden');
      lastScore = -1;
      updateHUD();
    }

    function toggleShop() {
      if (game.state === 'playing' && bossFightActive()) {
        game.spawnPopup(game.player.x + game.player.w / 2, game.player.y - 10, 'NO SHOPPING IN COMBAT!', '#ff5a4f');
        return;
      }
      if (game.state === 'playing') {
        game.state = 'shop';
        renderShop();
        shopScreen.classList.remove('hidden');
      } else if (game.state === 'shop') {
        game.state = 'playing';
        shopScreen.classList.add('hidden');
      }
    }

    function startGame() {
      if (game.state !== 'title') return;
      if (typeof sfx.ensureContext === 'function') sfx.ensureContext();
      titleScreen.classList.add('hidden');
      hud.classList.remove('hidden');
      game.state = 'playing';
      game.time = 0; // the title screen's attract mode ran the clock
      game.updateCamera(true);
      if (tutorial) tutorial.begin(game);
      updateHUD();
    }

    function syncMusicButton() {
      if (btnMusic) btnMusic.textContent = music && music.muted ? 'MUSIC: OFF' : 'MUSIC: ON';
    }

    function toggleMusic() {
      if (!music) return;
      music.unlock();
      music.toggleMute();
      syncMusicButton();
      syncPauseButtons();
    }

    function toggleMute() {
      if (typeof sfx.toggleMute !== 'function') return;
      const muted = sfx.toggleMute();
      btnMute.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
      syncPauseButtons();
    }

    const music = global.GameMusic ? new global.GameMusic.Music(sfx, storage) : null;
    // Show the song title for a moment whenever a new mission song starts.
    const nowPlaying = $('now-playing');
    if (music && nowPlaying) {
      music.onTrack = (name, title) => {
        if (name === 'title' || name === 'depot') return;
        nowPlaying.textContent = `♪ ${title}`;
        nowPlaying.classList.remove('show');
        void nowPlaying.offsetWidth; // restart the animation
        nowPlaying.classList.add('show');
      };
    }
    syncMusicButton();
    // Browsers only allow audio after a user gesture: unlock on the first one.
    const unlockAudio = () => {
      if (music) music.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('touchend', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    const touch = global.GameTouch ? global.GameTouch.init() : null;

    game = new ChickenGame({ sfx, onUIUpdate: updateHUD, onEnd: showEndScreen, storage });
    global.__cluckGame = game;

    // ---------------------------------------------------------------- achievements
    const toastQueue = [];
    let toastBusy = false;
    function nextToast() {
      if (toastBusy || !toastQueue.length) return;
      const a = toastQueue.shift();
      toastBusy = true;
      $('ach-toast-icon').textContent = a.icon;
      $('ach-toast').querySelector('.ach-toast-title').textContent = a.title || 'ACHIEVEMENT UNLOCKED!';
      $('ach-toast-name').textContent = a.name;
      $('ach-toast-desc').textContent = a.desc;
      achToast.classList.remove('hidden');
      achToast.classList.remove('show');
      void achToast.offsetWidth; // restart the animation
      achToast.classList.add('show');
      if (typeof sfx.achievement === 'function') sfx.achievement();
      setTimeout(() => {
        achToast.classList.add('hidden');
        toastBusy = false;
        nextToast();
      }, 3600);
    }
    if (game.achievements) {
      game.achievements.onUnlock((a) => {
        toastQueue.push(a);
        if (a.id === 'cheesegrater') {
          toastQueue.push({ icon: '!', title: 'NEW CHICKEN!', name: 'Big Daddy unlocked', desc: 'Pick him at the start of your next run.' });
        }
        nextToast();
        refreshTitle();
      });
    }
    const flushAchievements = () => game.achievements && game.achievements.flush();
    window.addEventListener('pagehide', flushAchievements);
    document.addEventListener('visibilitychange', flushAchievements);
    setInterval(flushAchievements, 5000);

    // ---------------------------------------------------------------- menu panels
    // Achievements, records, how-to and settings open on top of the title or
    // pause screen and return to it with BACK / Esc.
    let panelOpen = null;
    let panelReturn = null;
    function openPanel(panel, from) {
      panelReturn = from || null;
      if (from) from.classList.add('hidden');
      panelOpen = panel;
      panel.classList.remove('hidden');
      if (typeof sfx.box === 'function') sfx.box();
    }
    function closePanel() {
      if (!panelOpen) return;
      panelOpen.classList.add('hidden');
      if (panelReturn) panelReturn.classList.remove('hidden');
      panelOpen = null;
      panelReturn = null;
      refreshTitle();
    }
    document.querySelectorAll('.panel-back').forEach((b) =>
      b.addEventListener('click', () => {
        b.blur();
        closePanel();
      })
    );

    function openAchievements(from) {
      if (!game.achievements) return;
      const list = game.achievements.progress();
      achCount.textContent = `${list.filter((a) => a.unlocked).length} / ${list.length} UNLOCKED`;
      achList.innerHTML = '';
      for (const a of list) {
        const card = el('div', 'ach-card' + (a.unlocked ? ' unlocked' : ''));
        card.appendChild(el('div', 'ach-medal', a.unlocked ? a.icon : '?'));
        const col = el('div', 'ach-col');
        col.appendChild(el('div', 'ach-name', a.name));
        col.appendChild(el('div', 'ach-desc', a.desc));
        if (a.stat && !a.unlocked) {
          const bar = el('div', 'ach-bar');
          const fill = el('div', 'ach-fill');
          fill.style.width = `${Math.round((100 * a.value) / a.goal)}%`;
          bar.appendChild(fill);
          col.appendChild(bar);
          col.appendChild(el('div', 'ach-prog', `${a.value} / ${a.goal}`));
        }
        card.appendChild(col);
        achList.appendChild(card);
      }
      openPanel(achScreen, from);
    }

    function openRecords(from) {
      const best = game.getBest();
      const st = (game.achievements && game.achievements.stats) || {};
      const ach = game.achievements ? game.achievements.count() : 0;
      const total = global.GameAchievements ? global.GameAchievements.LIST.length : 0;
      const rows = [
        ['Best mission', best.stage || '-'],
        ['Best score', best.score || '-'],
        ['Missions cleared', st.missions || 0],
        ['Enemies defeated', st.kills || 0],
        ['  Rats', st.kill_rat || 0],
        ['  Crows', st.kill_crow || 0],
        ['  Beetle tanks', st.kill_beetle || 0],
        ['  Armored crabs', st.kill_armored || 0],
        ['Bosses destroyed', st.bosses || 0],
        ...(global.GameCharacters ? global.GameCharacters.LIST : []).map((c) => [`  Cleared as ${c.name}`, st['missions_' + c.id] || 0]),
        ['Chicks rescued', st.chicks || 0],
        ['Ambushes survived', st.ambushes || 0],
        ['Random events', st.events || 0],
        ['Seeds collected', st.seeds || 0],
        ['Achievements', `${ach} / ${total}`],
      ];
      const list = $('records-list');
      list.innerHTML = '';
      for (const [k, v] of rows) {
        const row = el('div', 'record-row' + (k.startsWith('  ') ? ' sub' : ''));
        row.appendChild(el('span', null, k.trim()));
        row.appendChild(el('strong', null, String(v)));
        list.appendChild(row);
      }
      openPanel($('records-screen'), from);
    }

    let resetArmed = null;
    const btnReset = $('btn-reset-progress');
    btnReset.addEventListener('click', () => {
      btnReset.blur();
      if (!resetArmed) {
        btnReset.textContent = 'CLICK AGAIN TO ERASE';
        resetArmed = setTimeout(() => {
          resetArmed = null;
          btnReset.textContent = 'RESET PROGRESS';
        }, 3000);
        return;
      }
      clearTimeout(resetArmed);
      resetArmed = null;
      if (game.achievements) game.achievements.reset();
      game.resetBest();
      btnReset.textContent = 'PROGRESS ERASED';
      setTimeout(() => (btnReset.textContent = 'RESET PROGRESS'), 1500);
      refreshTitle();
    });
    $('btn-set-music').addEventListener('click', (e) => {
      e.currentTarget.blur();
      toggleMusic();
    });
    $('btn-set-sfx').addEventListener('click', (e) => {
      e.currentTarget.blur();
      toggleMute();
    });

    // ---------------------------------------------------------------- character select
    const GC = global.GameCharacters;
    const charScreen = $('char-screen');
    const charCards = $('char-cards');
    const CHAR_KEY = 'cluckdash-character';
    let charIndex = 0;
    let charEls = [];
    const portraits = (renderer && renderer.sprites && renderer.sprites.portraits) || {};
    const charUnlocked = (c) => !GC || GC.isUnlocked(c.id, game.achievements);

    function buildCharCards() {
      charCards.innerHTML = '';
      charEls = GC.LIST.map((c, k) => {
        const locked = !charUnlocked(c);
        const card = el('button', 'char-card' + (locked ? ' locked' : ''));
        const pic = el('div', 'char-pic');
        if (portraits[c.id]) {
          const img = document.createElement('img');
          img.src = portraits[c.id];
          img.alt = c.name;
          if (c.scale > 1) img.style.transform = `scale(${c.scale})`;
          pic.appendChild(img);
        }
        if (locked) pic.appendChild(el('div', 'char-lock', 'LOCKED'));
        card.appendChild(pic);
        card.appendChild(el('div', 'char-name', c.name));
        card.appendChild(el('div', 'char-tag', locked ? c.unlock.text : c.tagline));
        const bars = el('div', 'char-bars');
        for (const [label, v] of Object.entries(c.bars)) {
          const row = el('div', 'char-bar');
          row.appendChild(el('span', null, label.toUpperCase()));
          const pips = el('i');
          for (let i = 1; i <= 5; i++) pips.appendChild(el('b', i <= v ? 'on' : null));
          row.appendChild(pips);
          bars.appendChild(row);
        }
        card.appendChild(bars);
        const ul = el('ul', 'char-traits');
        for (const t of c.pros) ul.appendChild(el('li', 'pro', t));
        for (const t of c.cons) ul.appendChild(el('li', 'con', t));
        card.appendChild(ul);
        card.addEventListener('mouseenter', () => selectChar(k));
        card.addEventListener('click', () => {
          card.blur();
          if (charIndex === k) confirmChar();
          else selectChar(k);
        });
        charCards.appendChild(card);
        return card;
      });
    }
    function selectChar(k) {
      charIndex = (k + GC.LIST.length) % GC.LIST.length;
      charEls.forEach((c, i) => c.classList.toggle('selected', i === charIndex));
      $('btn-char-go').disabled = !charUnlocked(GC.LIST[charIndex]);
    }
    function openCharSelect() {
      if (!GC) return startGame();
      buildCharCards();
      let saved = game.character;
      try {
        saved = localStorage.getItem(CHAR_KEY) || saved;
      } catch (e) {
        /* storage blocked */
      }
      const i = GC.LIST.findIndex((c) => c.id === saved && charUnlocked(c));
      selectChar(i >= 0 ? i : 0);
      openPanel(charScreen, titleScreen);
    }
    function confirmChar() {
      const c = GC.LIST[charIndex];
      if (!charUnlocked(c)) {
        const card = charEls[charIndex];
        card.classList.remove('nope');
        void card.offsetWidth;
        card.classList.add('nope');
        if (typeof sfx.ping === 'function') sfx.ping();
        return;
      }
      try {
        localStorage.setItem(CHAR_KEY, c.id);
      } catch (e) {
        /* storage blocked */
      }
      panelReturn = null; // straight into the mission, not back to the menu
      closePanel();
      if (game.character !== c.id) game.setCharacter(c.id);
      game.state = 'title';
      startGame();
    }
    $('btn-char-go').addEventListener('click', (e) => {
      e.currentTarget.blur();
      confirmChar();
    });

    // ---------------------------------------------------------------- settings
    // Volume, graphics quality and reduced flashing, saved together.
    const SETTINGS_KEY = 'cluckdash-settings';
    const settings = { musicVol: 100, sfxVol: 100, quality: 'auto', reduceFx: false };
    try {
      Object.assign(settings, JSON.parse((storage && storage.getItem(SETTINGS_KEY)) || '{}'));
    } catch (e) {
      /* corrupt settings: defaults */
    }
    // Follow the system "reduce motion" setting until the player picks for themselves.
    if (!settings.reduceFxSet && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      settings.reduceFx = true;
    }
    function saveSettings() {
      try {
        if (storage) storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch (e) {
        /* storage full or blocked */
      }
    }
    const QUALITY_ORDER = ['auto', 'sharp', 'fast'];
    function applySettings() {
      if (music && music.setVolume) music.setVolume(settings.musicVol / 100);
      if (sfx.setVolume) sfx.setVolume(settings.sfxVol / 100);
      if (renderer && renderer.setQuality) renderer.setQuality(settings.quality);
      game.reduceFx = !!settings.reduceFx;
      $('vol-music').value = settings.musicVol;
      $('vol-sfx').value = settings.sfxVol;
      $('btn-set-quality').textContent = `GRAPHICS: ${settings.quality.toUpperCase()}`;
      $('btn-set-reducefx').textContent = `REDUCE FLASHING: ${settings.reduceFx ? 'ON' : 'OFF'}`;
    }
    $('vol-music').addEventListener('input', (e) => {
      settings.musicVol = Number(e.target.value);
      applySettings();
      saveSettings();
    });
    $('vol-sfx').addEventListener('input', (e) => {
      settings.sfxVol = Number(e.target.value);
      applySettings();
      saveSettings();
    });
    $('vol-sfx').addEventListener('change', () => {
      if (typeof sfx.seed === 'function') sfx.seed(); // preview the new level
    });
    $('btn-set-quality').addEventListener('click', (e) => {
      e.currentTarget.blur();
      settings.quality = QUALITY_ORDER[(QUALITY_ORDER.indexOf(settings.quality) + 1) % QUALITY_ORDER.length];
      applySettings();
      saveSettings();
    });
    $('btn-set-reducefx').addEventListener('click', (e) => {
      e.currentTarget.blur();
      settings.reduceFx = !settings.reduceFx;
      settings.reduceFxSet = true;
      applySettings();
      saveSettings();
    });
    applySettings();

    // ---------------------------------------------------------------- tutorial
    const tutorial = global.GameTutorial ? new global.GameTutorial.Tutorial(storage) : null;
    const tutorialHint = $('tutorial-hint');
    let lastHint = null;
    let inputDevice = 'keys';
    window.addEventListener('keydown', (e) => {
      if (e.isTrusted) inputDevice = 'keys';
    });
    window.addEventListener('touchstart', () => (inputDevice = 'touch'), { passive: true });
    function updateTutorial(dt) {
      const device = document.body.classList.contains('touch') && inputDevice !== 'pad' ? 'touch' : inputDevice;
      const hint = tutorial ? tutorial.update(game, dt, device) : null;
      const text = hint ? hint.text : null;
      if (text === lastHint) return;
      lastHint = text;
      tutorialHint.classList.toggle('hidden', !text);
      if (text) {
        tutorialHint.textContent = text;
        tutorialHint.classList.remove('pop');
        void tutorialHint.offsetWidth;
        tutorialHint.classList.add('pop');
      }
    }
    $('btn-set-tutorial').addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (!tutorial) return;
      tutorial.reset();
      e.currentTarget.textContent = 'TUTORIAL ON NEXT RUN';
      setTimeout(() => (e.currentTarget.textContent = 'REPLAY TUTORIAL'), 1800);
    });

    // ---------------------------------------------------------------- gamepad
    const pad = global.GamePad
      ? global.GamePad.create((type, code) => {
          inputDevice = 'pad';
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
        })
      : null;

    // ---------------------------------------------------------------- credits
    const buildMeta = document.querySelector('meta[name="build"]');
    const buildId = buildMeta ? buildMeta.content : 'dev';
    $('build-version').textContent = buildId === 'BUILD_ID' ? 'dev' : buildId;

    // ---------------------------------------------------------------- main menu
    const menuItems = Array.from(document.querySelectorAll('#main-menu .menu-item'));
    let menuIndex = 0;
    function selectMenu(i) {
      menuIndex = (i + menuItems.length) % menuItems.length;
      menuItems.forEach((m, k) => m.classList.toggle('selected', k === menuIndex));
    }
    function activateMenu(item) {
      const what = item.dataset.menu;
      if (what === 'start') openCharSelect();
      else if (what === 'achievements') openAchievements(titleScreen);
      else if (what === 'records') openRecords(titleScreen);
      else if (what === 'howto') openPanel($('howto-screen'), titleScreen);
      else if (what === 'credits') openPanel($('credits-screen'), titleScreen);
      else if (what === 'settings') {
        syncPauseButtons();
        syncTouchButtons();
        openPanel($('settings-screen'), titleScreen);
      }
    }
    menuItems.forEach((m, k) => {
      m.addEventListener('mouseenter', () => selectMenu(k));
      m.addEventListener('click', () => {
        m.blur();
        selectMenu(k);
        activateMenu(m);
      });
    });

    function refreshTitle() {
      titleBest.textContent = `BEST: ${bestText(game.getBest())}`;
      const badge = $('menu-ach-count');
      if (badge && game.achievements && global.GameAchievements) {
        badge.textContent = `${game.achievements.count()}/${global.GameAchievements.LIST.length}`;
      }
    }
    refreshTitle();

    // ---------------------------------------------------------------- touch mode
    function syncTouchButtons() {
      const mode = touch ? touch.getMode() : 'auto';
      for (const b of touchButtons) if (b) b.textContent = `TOUCH: ${mode.toUpperCase()}`;
    }
    for (const b of touchButtons) {
      if (!b) continue;
      b.addEventListener('click', () => {
        b.blur();
        if (!touch) return;
        const order = ['auto', 'on', 'off'];
        touch.setMode(order[(order.indexOf(touch.getMode()) + 1) % order.length]);
        syncTouchButtons();
      });
    }
    syncTouchButtons();
    $('btn-pause-ach').addEventListener('click', (e) => {
      e.currentTarget.blur();
      openAchievements(pauseScreen);
    });

    game.state = 'title';
    titleBest.textContent = `BEST: ${bestText(game.getBest())}`;
    updateHUD();

    // ---------------------------------------------------------------- input
    const keysDown = new Set();
    const pressed = { jump: false, peck: false, kick: false, shoot: false, dash: false, down: false };
    const JUMP = ['Space'];
    const UP = ['KeyW', 'ArrowUp']; // hold to aim the egg blaster up
    const PECK = ['KeyJ', 'KeyZ'];
    const KICK = ['KeyK', 'KeyX'];
    const SHOOT = ['KeyL', 'KeyC'];
    const DASH = ['ShiftLeft', 'ShiftRight'];
    const DOWN = ['KeyS', 'ArrowDown'];
    const anyDown = (codes) => codes.some((c) => keysDown.has(c));

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (panelOpen === charScreen) {
        if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'Space', 'Enter', 'NumpadEnter'].includes(code)) e.preventDefault();
        if (code === 'ArrowLeft' || code === 'KeyA') selectChar(charIndex - 1);
        if (code === 'ArrowRight' || code === 'KeyD') selectChar(charIndex + 1);
        if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && !e.repeat) confirmChar();
        if (code === 'Escape' || code === 'Backspace') closePanel();
        return;
      }
      if (panelOpen) {
        if (code === 'Escape' || code === 'Enter' || code === 'Backspace') {
          e.preventDefault();
          closePanel();
        }
        return;
      }
      if (game.state === 'title' && !titleScreen.classList.contains('hidden')) {
        if (['ArrowUp', 'KeyW', 'ArrowDown', 'KeyS', 'Space', 'Enter', 'NumpadEnter'].includes(code)) e.preventDefault();
        if (code === 'ArrowUp' || code === 'KeyW') selectMenu(menuIndex - 1);
        if (code === 'ArrowDown' || code === 'KeyS') selectMenu(menuIndex + 1);
        if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && !e.repeat) activateMenu(menuItems[menuIndex]);
        if (code === 'KeyM') toggleMute();
        if (code === 'KeyN') toggleMusic();
        return;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
      if (!keysDown.has(code)) {
        if (JUMP.includes(code)) pressed.jump = true;
        if (PECK.includes(code)) pressed.peck = true;
        if (KICK.includes(code)) pressed.kick = true;
        if (SHOOT.includes(code)) pressed.shoot = true;
        if (DASH.includes(code)) pressed.dash = true;
        if (DOWN.includes(code)) pressed.down = true;

        if (code === 'Enter' || code === 'NumpadEnter') {
          if (game.state === 'title') openCharSelect();
          else if (game.state === 'won' || game.state === 'lost') continueAfterEnd();
        }
        if (code === 'KeyB' || code === 'Tab') {
          if (game.state === 'playing' || game.state === 'shop') toggleShop();
        }
        if (code === 'KeyE' && game.state === 'playing' && game.nearCoop) toggleShop();
        if (code === 'Escape' && game.state === 'shop') toggleShop();
        else if (code === 'Escape' || code === 'KeyP') togglePause();
        if (code === 'KeyM') toggleMute();
        if (code === 'KeyN') toggleMusic();
        if (code === 'KeyR' && ['playing', 'paused', 'won', 'lost'].includes(game.state)) restartRun();
      }
      keysDown.add(code);
    });

    window.addEventListener('keyup', (e) => keysDown.delete(e.code));
    window.addEventListener('blur', () => {
      keysDown.clear();
      pauseGame(); // auto-pause when the window loses focus
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseGame();
    });
    const clickBtn = (btn, fn) => {
      if (!btn) return;
      btn.addEventListener('click', () => {
        btn.blur();
        fn();
      });
    };
    clickBtn(btnResume, resumeGame);
    clickBtn(btnPauseMusic, toggleMusic);
    clickBtn(btnPauseSfx, toggleMute);
    clickBtn(btnPauseRestart, restartRun);
    clickBtn(btnPauseQuit, quitToTitle);

    contextPrompt.addEventListener('click', () => {
      if (game.state === 'playing' && game.nearCoop) toggleShop();
    });


    btnShop.addEventListener('click', () => {
      btnShop.blur();
      if (game.state === 'playing' || game.state === 'shop') toggleShop();
    });
    // The X in the shop header, or a tap on the dark area around the shop, closes it too.
    $('btn-shop-x').addEventListener('click', (e) => {
      e.currentTarget.blur();
      if (game.state === 'shop') toggleShop();
    });
    shopScreen.addEventListener('click', (e) => {
      if (e.target === shopScreen && game.state === 'shop') toggleShop();
    });
    btnCloseShop.addEventListener('click', () => {
      btnCloseShop.blur();
      if (game.state === 'shop') toggleShop();
    });
    btnMute.addEventListener('click', () => {
      btnMute.blur();
      toggleMute();
    });
    if (btnMusic) {
      btnMusic.addEventListener('click', () => {
        btnMusic.blur();
        toggleMusic();
      });
    }
    btnRestart.addEventListener('click', () => {
      btnRestart.blur();
      continueAfterEnd();
    });

    // ---------------------------------------------------------------- loop
    let lastTime = performance.now();
    // Average frame time over ~2s; lets the renderer step down on slow devices.
    let perfSum = 0;
    let perfFrames = 0;
    function trackPerformance(ms) {
      if (game.state !== 'playing' || document.hidden || ms > 250) return;
      perfSum += ms;
      perfFrames++;
      if (perfFrames < 120) return;
      if (renderer && renderer.reportFrameTime) renderer.reportFrameTime(perfSum / perfFrames);
      perfSum = 0;
      perfFrames = 0;
    }

    function frame(now) {
      if (crashed) return;
      try {
        step(now);
      } catch (err) {
        showCrash(err);
        return;
      }
      requestAnimationFrame(frame);
    }

    function step(now) {
      const dt = Math.max(0, (now - lastTime) / 1000);
      trackPerformance(now - lastTime);
      lastTime = now;
      if (pad) pad.poll(game.state);

      const input = {
        left: anyDown(['ArrowLeft', 'KeyA']),
        right: anyDown(['ArrowRight', 'KeyD']),
        down: anyDown(DOWN),
        up: anyDown(UP),
        downPressed: pressed.down,
        jumpHeld: anyDown(JUMP),
        jumpPressed: pressed.jump,
        peckPressed: pressed.peck,
        kickPressed: pressed.kick,
        shootPressed: pressed.shoot,
        shootHeld: anyDown(SHOOT),
        dashPressed: pressed.dash,
      };
      for (const k of Object.keys(pressed)) pressed[k] = false;

      if (game.state === 'title') {
        // Attract mode: drift the camera through the level behind the menu.
        game.time += dt;
        const maxX = Math.max(0, game.level.width * 16 - 480);
        game.camera.x += 26 * dt;
        if (game.camera.x > maxX) game.camera.x = 0;
      }
      game.update(dt, input);
      if (renderer) renderer.render(game);
      if (music) music.update(game);
      updateDynamicHUD();
      updateTutorial(dt);
      contextPrompt.classList.toggle('hidden', !(game.state === 'playing' && game.nearCoop));
      if (touch) touch.sync(game);
    }
    requestAnimationFrame(frame);
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
    else init();
    // Offline play and "Add to Home Screen" (only over https or localhost).
    if ('serviceWorker' in navigator && /^https:|^http:\/\/localhost/.test(location.href)) {
      window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
