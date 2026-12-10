# Mother Clucker

A run-and-gun pixel-art platformer in the style of classic arcade shooters. You play a commando chicken fighting through procedurally generated warzones to secure the Golden Egg. Collect seeds, buy new combat skills at the Supply Depot, crack open mystery boxes for power-ups, and see how many missions you can clear in one run.

Plain HTML, CSS and JavaScript. No build step, no dependencies.

**Play it:** <https://martinpenabad-dev.github.io/mother-clucker/>

## Running the game

### Option 1: open the file
Double-click `index.html`, or drag it into Chrome, Edge or Firefox.

### Option 2: local web server (recommended)
Some browsers restrict pages opened from `file://`. A tiny local server avoids that:

```bash
# with Python 3
python -m http.server 8000

# or with Node.js
npx serve .
```

Then open <http://localhost:8000> (or the URL `npx serve` prints).

### Publishing
The game is deployed to GitHub Pages automatically by GitHub Actions (see **CI/CD** below). To host it somewhere else, upload `index.html`, `style.css`, `sw.js`, `manifest.webmanifest`, `js/` and `icons/` to any static host. Paths are relative, so a subfolder works too. Replace `BUILD_ID` in `index.html` and `sw.js` with a new value on each release so browsers fetch the new files.

**Install it like an app:** on a phone, use the browser's *Add to Home Screen*. It then opens fullscreen in landscape and works offline. This is also the only way to get fullscreen on iPhone.

Sound and music start after your first click or key press (browsers block audio until then). Press **M** to mute sound effects and **N** to mute music.

The soundtrack is a mission mixtape of seven original songs, synthesized live. Mission 1 always opens on the anthem, *Sandstorm Offensive*. After that, each run shuffles the rest, and every song plays once before any repeats. The mixtape includes a training-montage brass anthem (*Underdog Anthem*), a mountain-rescue epic with timpani (*Summit Fever*), a 5/4 spy caper (*Impossible Odds*) and an 80s synth action theme (*Neon Commando*). The song title pops up in the corner when it starts.

## Controls

| Action | Keys |
|---|---|
| Move | `A` `D` / `←` `→` |
| Jump (Double Flap in the air, once unlocked) | `Space` |
| Glide (unlock) | Hold jump while falling |
| Shoot egg blaster | `L` / `C` |
| Aim up | Hold `W` / `↑` while shooting |
| Beak Peck (unlock) | `J` / `Z` |
| Talon Kick (unlock) | `K` / `X` |
| Combat Dash (unlock) | `Shift` |
| Ground Pound (unlock) | `S` / `↓` in the air |
| Drop through platform | `S` / `↓` on a platform |
| Supply Depot (shop) | `B` / `Tab`, or `E` next to a depot hut |
| Main menu | `↑` `↓` to choose, `Enter` to select, `Esc` to go back |
| Next mission | `Enter` |
| Pause menu | `Esc` / `P` (also pauses automatically when you switch windows) |
| Restart run | `R` |
| Mute sound effects / music | `M` / `N` |

**Gamepads:** plug in any standard controller. Use the stick or d-pad to move, **A** to jump, **X** / **RB** / **RT** to shoot, **B** to peck, **Y** to kick, **LB** / **LT** to dash, **Start** to pause and **Back** for the shop. In menus, **A** confirms and **B** goes back.

**Settings** (from the title screen): music and sound on/off, volume sliders, graphics quality, *Reduce Flashing* and touch controls.
- **Graphics quality:** *Auto* lowers the resolution on slow devices, *Sharp* always uses full resolution and *Fast* is for old phones.
- **Reduce Flashing:** turns off full-screen flashes and calms the screen shake. It switches on automatically if your system asks for reduced motion.
- You can also replay the tutorial or reset progress.

**Phones and tablets:** on-screen controls appear automatically on touch screens. Left thumb: slide on the pad to run, push up to aim up, pull down to drop through platforms or ground-pound. Right thumb: JUMP, FIRE (hold for the heavy machine gun), DASH, PECK and KICK. The buttons below the game pause and go fullscreen. Play in landscape. Use the **TOUCH: AUTO / ON / OFF** button on the title screen or pause menu to force them on or off (for example on a touchscreen laptop).

## How to play

Your first mission walks you through the basics with a few hints.

- **Seeds** are the currency. Spend them at the Supply Depot on permanent **skills** (Glide, Peck, Kick, Dash, Double Flap, Ground Pound) or on **supplies** (armor plates, rations, heart containers).
- **Mystery boxes** (`?`) open when you hit them from below, shoot them, or attack them. They drop armor, hearts, a heavy machine gun, spread shot, a shield or a seed magnet.
- **Armor** absorbs a hit before you lose a heart. It shows as a helmet on your chicken.
- **Enemies fight back.** Watch for the red `!`, which means an attack is coming. Beetle tanks fire shells, rat soldiers shoot aimed bullets, crows drop bombs, and armored crabs charge. Armored crabs deflect eggs, so use Kick or Ground Pound on them.
- Every level is **procedurally generated** and can always be finished without any skills. Skills open bonus routes and hidden stashes.
- **Every 3rd mission ends in a boss fight.** The arena seals behind you and **Big Cheese**, a rat general's cheese-turret tank, attacks with lobbed cannon barrages, machine-gun sweeps and ramming charges (jump over it or dash through). Below half health it gets enraged and faster. Each boss has more health than the last, the Golden Egg only drops once it's destroyed, and the shop is closed during the fight.
- **Every mission rolls a variant** that changes its makeup: *Front Line*, *Crow Swarm*, *Armored Division*, *Rat Patrol*, *Gold Rush*, *Ambush Alley* or *Chick Rescue*. The theme (desert, dusk, night) also changes, and neither repeats two missions in a row.
- **Ambushes:** some stretches are traps. Shutters slam down on both sides and enemy waves parachute in. Clear every wave to reopen the way and earn a reward drop.
- **Rescue the chicks:** caged chicks are hidden around each level, some in bunkers, up on sky bridges or guarded by squads. Break the cage with any attack. The chick salutes and leaves a gift (seeds, a heart, armor or a power-up).
- **Random events** can strike mid-mission (never during ambushes or boss fights):
  - **Airstrike:** a bomber crosses the screen. Red markers show where its bombs land, and the bombs hurt enemies too.
  - **Supply drop:** a crate with a guaranteed power-up parachutes in ahead of you. Grab it before a thief crow carries it off, or shoot the crow so it drops the crate.
  - **Rat blimp:** drops rat paratroopers until you shoot it down for a shower of seeds.
  - **Gold Fever:** for 20 seconds every kill scores double and bursts into seeds.
- **Three playable chickens**, picked at the start of each run:
  - *Ricky the Rooster*, the all-rounder.
  - *Jenny the Henny*, fast and agile. She starts with Flap, fires faster and senses every caged chick, but has only 2 hearts and weaker eggs.
  - *Big Daddy*, the big black rooster tank. He has 5 hearts, huge eggs that crack armor, no knockback, smashes crates by running into them and starts with Ground Pound, but he's slower and jumps lower. He unlocks after you destroy Big Cheese for the first time.
- **Achievements** (24 of them, saved in your browser): *Exterminator* (kill 100 rats), *Watch Out For Birds* (shoot down 20 crows), *Mother Hen*, *Untouchable*, *Pop Goes The Blimp* and more. Open them from the title screen or the pause menu.
- **Mission rank:** clearing a mission grades you **S / A / B / C** on chicks rescued, enemies defeated, hits taken and time against par. Better ranks pay a bigger score bonus.
- Reach the **Golden Egg** to clear a mission. The next one is harder, and you keep your seeds, skills and armor. Your best mission and score are saved in your browser.

## Development

Requires [Node.js](https://nodejs.org/) 20+ (only for running the tests).

```bash
npm test
```

### CI/CD
`.github/workflows/ci.yml` runs on GitHub Actions:
- **On every pull request and push:** runs the tests, plus a larger level-generator fuzz run.
- **On a push to `main` that passes the tests:** stamps a build id into the page (cache busting) and deploys to GitHub Pages.

The `main` branch requires the **test** check to pass before a pull request can merge.

### Project layout

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page, HUD, menus |
| `js/level.js` | Procedural level generator, skill/shop data |
| `js/game.js` | Game engine: physics, combat, enemies, pickups (no DOM, runs in Node) |
| `js/render.js` | Canvas renderer: lighting, effects, animation |
| `js/sprites.js` | Pixel-art sprites defined as character grids |
| `js/scenery.js` | Pre-rendered backgrounds, tiles and props |
| `js/audio.js` | Synthesized sound effects (Web Audio) |
| `js/music.js` | Adaptive soundtrack, synthesized live: title, depot, boss and a seven-song mission playlist plus jingles; gets more intense in combat |
| `js/main.js` | Browser bootstrap: input, HUD, shop, menus, settings, crash screen, game loop |
| `js/tutorial.js` | First-mission hints |
| `js/gamepad.js` | Controller support (turns buttons into key presses) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable app and offline play |
| `.github/workflows/ci.yml` | Tests and deployment |
| `js/characters.js` | The playable chickens and their stats |
| `js/achievements.js` | Achievement list and lifetime stat tracker (saved in localStorage) |
| `js/touch.js` | On-screen touch controls (turned into the same key events the keyboard sends) |
| `tests/` | `node:test` suites for the level generator and the engine |
