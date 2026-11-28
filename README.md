# Fliprock Isles

A small first-person voxel world in the browser: a meadow island adrift over a bright sea of cloud,
an upside-down sky island hanging overhead, and six glowing skyshards to gather. The twist is
gravity — press **F** and it turns over, so the sky island's flat underside becomes the floor you
walk on. Break blocks, build with them, jump, fall, and try not to drift off the edge.

Everything is generated at load time from a fixed seed: the terrain, the trees, the flowers, the
crystals, the cloud sheets, and every texture in the block atlas. There are no image, model or audio
files, and nothing is fetched over the network except the vendored three.js build.

## Play

```bash
node serve.ts
```

Then open <http://127.0.0.1:8080>. Click **Play**, then click the world once to capture the mouse.

| Control | Action |
| --- | --- |
| `W` `A` `S` `D` | walk (relative to where you look, even upside-down) |
| `Shift` | sprint |
| `Space` | jump — off whichever surface is under your feet |
| `F` | flip gravity |
| Left mouse | break the block under the crosshair |
| Right mouse | place the selected block against the face you are aiming at |
| `1`–`6` / wheel | choose a block: loam, basalt, sand, plank, skywood log, emberstone |
| `M` | mute |
| `Esc` | release the mouse |

## What is in it

- **Two islands, one grid.** A 112 × 96 × 112 voxel world, meshed in 16-wide chunks with hidden
  faces culled and per-vertex ambient occlusion baked into the merged geometry.
- **The flip.** Gravity, the controls and the camera all turn over together: the view rolls a half
  turn, the eye slides to the other end of the body, the crosshair math keeps working, and the
  field of view punches out for a moment so the turn is felt as well as seen.
- **Six skyshards.** Three sit on ember-lit plinths in the meadow, three hang beneath the sky
  island with a glowing vein in the ceiling above each one. They bob, glint, cast light and throw a
  ring of sparks when collected.
- **A world you can edit.** Every block can be broken and rebuilt; sand is loose and falls the way
  gravity currently points, and the block under the crosshair is outlined while you aim.
- **A run with an end.** A clock and a score, a time bonus at the finish, and two honest ways to
  lose: fall between the isles, or drift up past the sky.

## Layout

```
game/index.html        the page, the HUD markup, the title and end cards
game/src/main.js       bootstrap and the frame loop
game/src/game.js       state machine, input handling, crystals, scoring
game/src/world.js      island generation, chunk meshing, loose sand, crystal placement
game/src/chunkmesher.js  one chunk to merged vertex-coloured geometry
game/src/player.js     box physics, gravity flip, camera roll, voxel raycast
game/src/sky.js        sky dome, sun, clouds, cloud sea, lake, lighting
game/src/textures.js   the painted block atlas and every sprite
game/src/particles.js  motes, chips, glints, confetti, light shafts
game/src/hud.js        HUD and screen wiring
game/src/input.js      keyboard, mouse and pointer lock
game/src/audio.js      Web Audio effects, synthesised at play time
game/src/shots.js      the four staged screenshots
game/src/config.js     every tuning number
game/src/rng.js        seeded random and value noise
game/vendor/           three.js r187 (module build + its core, untouched)
```

## Screenshots

`shots.json` lists four staged scenes, each reached by a query string such as
`?shot=play&seed=7`. They exist so the entry can be rendered headlessly and reviewed without a
human at the keyboard.

| File | Scene |
| --- | --- |
| `screenshots/1-start.jpg` | the title card over the isles |
| `screenshots/2-play.jpg` | walking the sky island's ceiling, gravity up |
| `screenshots/3-build.jpg` | a stepped build raised on the meadow |
| `screenshots/4-end.jpg` | the win card after all six shards |

## Hand-in

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with the
vendored make.fun library, using the gate's caps.

## Badges

![make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)
![rank](https://make.fun/badge/make-minecraft-01/chelineseseairdrop/fliprock-isles/rank.svg)
![reward](https://make.fun/badge/make-minecraft-01/chelineseseairdrop/fliprock-isles/reward.svg)

Entered on [make.fun](https://make.fun/?ref=x8k5ave2&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards

<!-- Authored in this session. -->
