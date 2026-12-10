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

  function init() {
    const canvas = document.getElementById('game');
    if (!canvas) return;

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
    const btnStart = $('btn-start');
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
      lastScore = -1;
      updateHUD();
    }

    function bossFightActive() {
      const b = game.boss;
      return !!b && (b.state === 'intro' || b.state === 'fight' || b.state === 'dying');
    }

    // ---------------------------------------------------------------- pause
    function syncPauseButtons() {
      if (btnPauseMusic) btnPauseMusic.textContent = music && music.muted ? 'MUSIC: OFF' : 'MUSIC: ON';
      if (btnPauseSfx) btnPauseSfx.textContent = sfx.muted ? 'SFX: OFF' : 'SFX: ON';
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
      titleBest.textContent = `BEST: ${bestText(game.getBest())}`;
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

    // ---------------------------------------------------------------- achievements
    const toastQueue = [];
    let toastBusy = false;
    function nextToast() {
      if (toastBusy || !toastQueue.length) return;
      const a = toastQueue.shift();
      toastBusy = true;
      $('ach-toast-icon').textContent = a.icon;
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
        nextToast();
      });
    }
    const flushAchievements = () => game.achievements && game.achievements.flush();
    window.addEventListener('pagehide', flushAchievements);
    document.addEventListener('visibilitychange', flushAchievements);
    setInterval(flushAchievements, 5000);

    let achReturn = null; // overlay to show again when closing
    function openAchievements(from) {
      if (!game.achievements) return;
      achReturn = from;
      if (from) from.classList.add('hidden');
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
      achScreen.classList.remove('hidden');
    }
    function closeAchievements() {
      achScreen.classList.add('hidden');
      if (achReturn) achReturn.classList.remove('hidden');
      achReturn = null;
    }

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
    $('btn-achievements').addEventListener('click', (e) => {
      e.currentTarget.blur();
      openAchievements(titleScreen);
    });
    $('btn-pause-ach').addEventListener('click', (e) => {
      e.currentTarget.blur();
      openAchievements(pauseScreen);
    });
    $('btn-ach-close').addEventListener('click', (e) => {
      e.currentTarget.blur();
      closeAchievements();
    });
    game.state = 'title';
    titleBest.textContent = `BEST: ${bestText(game.getBest())}`;
    updateHUD();

    // ---------------------------------------------------------------- input
    const keysDown = new Set();
    const pressed = { jump: false, peck: false, kick: false, shoot: false, dash: false, down: false };
    const JUMP = ['Space', 'KeyW', 'ArrowUp'];
    const PECK = ['KeyJ', 'KeyZ'];
    const KICK = ['KeyK', 'KeyX'];
    const SHOOT = ['KeyL', 'KeyC'];
    const DASH = ['ShiftLeft', 'ShiftRight'];
    const DOWN = ['KeyS', 'ArrowDown'];
    const anyDown = (codes) => codes.some((c) => keysDown.has(c));

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (!achScreen.classList.contains('hidden')) {
        if (code === 'Escape' || code === 'Enter') closeAchievements();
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
          if (game.state === 'title') startGame();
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

    btnStart.addEventListener('click', () => {
      btnStart.blur();
      startGame();
    });
    btnShop.addEventListener('click', () => {
      btnShop.blur();
      if (game.state === 'playing' || game.state === 'shop') toggleShop();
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
    function frame(now) {
      const dt = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;

      const input = {
        left: anyDown(['ArrowLeft', 'KeyA']),
        right: anyDown(['ArrowRight', 'KeyD']),
        down: anyDown(DOWN),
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

      game.update(dt, input);
      if (renderer) {
        try {
          renderer.render(game);
        } catch (err) {
          console.error(err);
        }
      }
      if (music) music.update(game);
      updateDynamicHUD();
      contextPrompt.classList.toggle('hidden', !(game.state === 'playing' && game.nearCoop));
      if (touch) touch.sync(game);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
