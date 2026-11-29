# Fliprock Isles

A first-person voxel sandbox in the browser, small enough to load in a second: a green meadow island
adrift over a bright sea of cloud, an upside-down sky island hanging above it, and six glowing
skyshards to gather. The twist is gravity. Press **G** and it turns over — you fall upward, land on
the sky island's flat underside, and the camera rolls a half turn so its ceiling becomes your floor.
Three shards wait in the meadow and three hang above the clouds, so finishing a run means flipping.

Everything is generated at load: terrain, trees, flowers, shards, sky, textures and sound. There are
no image, model or audio files in the repo, and the page makes no network requests at runtime —
three.js is vendored under `game/vendor/`.

Bounty page: <https://make.fun/bounty/make-minecraft-01>

## Play

```bash
node serve.ts
```

Open <http://127.0.0.1:8080>, press **Play**, and click the world once to capture the mouse.

| Control | Action |
| --- | --- |
| `W` `A` `S` `D` | walk, relative to where you are looking — even upside-down |
| `Shift` | sprint |
| `Space` | jump, off whichever surface is under your feet |
| `G` (or `F`) | flip gravity |
| Left mouse | break the block under the crosshair |
| Right mouse | place the selected block against the face you are aiming at |
| `1`–`6` / wheel | loam, basalt, sand, plank, skywood log, emberstone |
| `M` | mute |
| `Esc` | release the mouse |

The keyboard is optional for the twist: ember rings set into the meadow flip you skyward, and cyan
rings in the sky island's ceiling drop you home again. Falling between the isles, or drifting up past
the sky, ends the run; the clock ends it too.

## What is in it

- **Two islands, one grid.** A 112 × 96 × 112 voxel world in 16-wide chunks, hidden faces culled,
  per-vertex ambient occlusion baked into the merged geometry, so a whole isle draws in a few dozen
  calls.
- **The flip.** Gravity, movement and camera turn over together: the view rolls, the eye slides to
  the other end of the body, strafing mirrors, and the field of view punches out for a moment.
- **Six skyshards.** Three on ember-lit plinths in the meadow; three under the sky island, each with
  a glowing vein in the ceiling above it. They bob, glint, cast light and throw sparks when taken.
- **A world you can edit.** Every block breaks and places; sand is loose and falls the way gravity
  currently points; the block in view is outlined.
- **A run with an end.** Clock, score, time bonus, and three ways to lose. The clock turns red and
  ticks with thirty seconds left.

## Rendering the screenshots

`shots.json` lists four staged scenes reached by a query string such as `?shot=build&seed=7`. In a
staged run the game steps a fixed number of frames and then freezes, setting `window.__shotReady`, so
a headless browser can capture a settled frame.

| File | Scene |
| --- | --- |
| `screenshots/1-start.jpg` | the title card over the isles |
| `screenshots/2-play.jpg` | walking the sky island's ceiling, gravity up |
| `screenshots/3-build.jpg` | a stepped build raised on the meadow, seen level |
| `screenshots/4-end.jpg` | the win card after all six shards |

## Two probes, one lesson

`World.surfaceY` answers "what is the topmost solid block in this column?" — the right question on
the meadow, and the wrong one anywhere under the sky island, whose rocky crown floats thirty blocks
above the grass. Anything that has to stand on the **meadow** — shard plinths, flip pads, the staged
build — asks `World.meadowTop`, which scans only the band the meadow lives in and cannot see the
island overhead. `World.goodMeadowSite` then refuses any column with sky island above it.

The build scene goes a step further: `pickBuildSite` searches the level, open meadow south of spawn
for a patch of ground with no island overhead, clears the canopies around it, and raises its ziggurat
on `meadowTop`. The camera then stands thirteen blocks back on that same lawn and looks across the
grass at the structure, so the pitch stays near a tenth of a radian instead of tipping almost
straight up at a sky slab.

## Layout

```
game/index.html          the page, the HUD markup, the title and end cards
game/src/main.js         bootstrap and the frame loop
game/src/game.js         state machine, input handling, shards, pads, scoring
game/src/world.js        island generation, chunk meshing, loose sand, shard and pad placement
game/src/chunkmesher.js  one chunk to merged vertex-coloured geometry
game/src/player.js       box physics, gravity flip, camera roll, voxel raycast
game/src/sky.js          sky dome, sun, clouds, cloud sea, lake, lighting
game/src/textures.js     the painted block atlas and every sprite
game/src/particles.js    motes, chips, glints, confetti, light shafts
game/src/hud.js          HUD and screen wiring
game/src/input.js        keyboard, mouse and pointer lock
game/src/audio.js        Web Audio effects, synthesised at play time
game/src/shots.js        the four staged screenshots
game/src/config.js       every tuning number
game/src/rng.js          seeded random and value noise
game/vendor/             three.js (module build and its core, untouched)
```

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

Entered on [make.fun](https://make.fun/?ref=x8k5ave2&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash prizes

<!-- Authored in this session. -->
<!-- R2 retry: re-authored by Freebuff session 12. -->
