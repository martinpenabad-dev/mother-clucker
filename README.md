# Cluck & Dash

A run-and-gun pixel-art platformer in the style of classic arcade shooters. You play a commando chicken fighting through procedurally generated warzones to secure the Golden Egg. Collect seeds, buy new combat skills at the Supply Depot, crack open mystery boxes for power-ups, and see how many missions you can clear in one run.

Plain HTML, CSS and JavaScript. No build step, no dependencies.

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

Sound and music start after your first click or key press (browsers block audio until then). Press **M** to mute sound effects and **N** to mute music.

## Controls

| Action | Keys |
|---|---|
| Move | `A` `D` / `←` `→` |
| Jump (Double Flap in the air, once unlocked) | `Space` / `W` / `↑` |
| Glide (unlock) | Hold jump while falling |
| Shoot egg blaster | `L` / `C` |
| Beak Peck (unlock) | `J` / `Z` |
| Talon Kick (unlock) | `K` / `X` |
| Combat Dash (unlock) | `Shift` |
| Ground Pound (unlock) | `S` / `↓` in the air |
| Drop through platform | `S` / `↓` on a platform |
| Supply Depot (shop) | `B` / `Tab`, or `E` next to a depot hut |
| Next mission / start | `Enter` |
| Pause menu | `Esc` / `P` (also pauses automatically when you switch windows) |
| Restart run | `R` |
| Mute sound effects / music | `M` / `N` |

## How to play

- **Seeds** are the currency. Spend them at the Supply Depot on permanent **skills** (Glide, Peck, Kick, Dash, Double Flap, Ground Pound) or on **supplies** (armor plates, rations, heart containers).
- **Mystery boxes** (`?`) open when you hit them from below, shoot them, or attack them. They drop armor, hearts, a heavy machine gun, spread shot, a shield or a seed magnet.
- **Armor** absorbs a hit before you lose a heart. It shows as a helmet on your chicken.
- **Enemies fight back.** Watch for the red `!`, which means an attack is coming. Beetle tanks fire shells, rat soldiers shoot aimed bullets, crows drop bombs, and armored crabs charge. Armored crabs deflect eggs, so use Kick or Ground Pound on them.
- Every level is **procedurally generated** and can always be finished without any skills. Skills open bonus routes and hidden stashes.
- **Every 3rd mission ends in a boss fight.** The arena seals behind you and **Big Cheese**, a rat general's cheese-turret tank, attacks with lobbed cannon barrages, machine-gun sweeps and ramming charges (jump over it or dash through). Below half health it gets enraged and faster. Each boss has more health than the last, the Golden Egg only drops once it's destroyed, and the shop is closed during the fight.
- Reach the **Golden Egg** to clear a mission. The next one is harder, and you keep your seeds, skills and armor. Your best mission and score are saved in your browser.

## Development

Requires [Node.js](https://nodejs.org/) 18+ (only for running the tests).

```bash
node --test tests/level.test.js tests/game.test.js tests/music.test.js
```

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
| `js/music.js` | Adaptive soundtrack, synthesized live: title, depot and three mission themes plus jingles; gets more intense in combat |
| `js/main.js` | Browser bootstrap: input, HUD, shop, game loop |
| `tests/` | `node:test` suites for the level generator and the engine |
