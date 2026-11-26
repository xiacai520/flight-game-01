# Sky Courier — Aurora Run

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/xiacai520/flight-game-01/rank.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/xiacai520/flight-game-01/reward.svg)](https://make.fun/c/best-flight-game-20261126-0057)

A complete, original 2D flight game that plays offline in a desktop browser
from its own static files. Pilot the little prop plane **Kestrel** on a
three-route courier run across the Aurora Valley: thread glowing rings,
collect fuel, dodge storm cells and birds, and bring her home through the
golden gate.

## How to play

Open `game/index.html` in desktop Chrome (or serve the `game/` folder with
any static server — `node serve.ts` serves it at http://localhost:8080).

| Key | Action |
| --- | --- |
| ← / → or A / D | Bank and turn (heading) |
| ↑ / ↓ or W / S | Climb / descend (altitude) |
| Shift | Throttle boost (burns extra fuel) |
| P | Pause |
| M | Mute sound |
| Enter | Start / restart |

Mouse: click the buttons on the title and game-over screens.

## The flight

- **Rings** — fly through each glowing ring to score. Chain rings without a
  miss to build a combo multiplier (up to ×5).
- **Fuel** — the tank drains as you fly and faster on boost. Grab floating
  fuel canisters; run dry and the engine quits — glide, or go down.
- **Hazards** — storm cells throw lightning and birds cross the route.
  A hit costs a life and shakes the airframe. Three lives per run.
- **Routes** — three routes, each longer and rougher than the last. Finish a
  route through its golden gate to bank a fuel and lives bonus. Clear all
  three to complete the campaign.

The HUD shows altitude, speed and heading on live tapes and a compass strip,
plus a fuel gauge, lives, score, combo and an artificial horizon — all lit
instruments, no flat text dump.

## Tech

- Plain canvas 2D, no libraries, no build step, no network requests.
  Every file the game loads lives under `game/`.
- Deterministic seeded level generation (`src/random.js`): the same route
  number always builds the same route.
- Sound is synthesised WebAudio bleeps (`src/audio.js`); no audio files.
- `main.ts` (Node 22, standard library only) copies `game/` and
  `screenshots/` to `/output` and writes `/output/dossier.json` with the
  vendored make.fun library.

## Layout

- `game/index.html` — page shell, loads the modules
- `game/src/config.js` — tuning constants
- `game/src/random.js` — seeded RNG
- `game/src/input.js` — keyboard and mouse state
- `game/src/audio.js` — WebAudio sound effects
- `game/src/level.js` — route generation (rings, fuel, storms, birds, terrain)
- `game/src/plane.js` — flight model (altitude, speed, heading, fuel, lives)
- `game/src/render.js` — canvas drawing: sky, terrain, runway, rings, plane, HUD
- `game/src/game.js` — state machine, loop, collisions, scoring
- `game/src/shots.js` — screenshot presets (`?shot=start|play|end`) and soak test (`?soak=seconds`)
- `game/src/main.js` — bootstrap
- `screenshots/` — real renders of the game running in headless Chromium

## License

MIT — see [LICENSE](LICENSE).
