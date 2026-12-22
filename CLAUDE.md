# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

binBoss is a retro 8-bit style HTML5 arcade game: the player manages the crew of a bin lorry collecting rubbish. `TASK.md` is the spec and the source of truth for game rules. The demo milestone in it is implemented.

## Status and decisions not in TASK.md

- The demo is done (December 2026). The user is play-testing it and will come back with edits. Expect changes to tuning or feel, so ask about anything unclear before reworking the mechanics.
- Decisions made where `TASK.md` was silent. Confirm before changing them:
  - The lorry waits at the exit (`HOLD_S`) until every worker is back on board, then drives off and the round ends with a results screen.
  - Workers can be sent out during the "READY!" countdown at the start, because the lorry is stationary then.
  - Extras that weren't asked for: the HUD, the best score (kept only for the session), the results rating, the bin markers, the tipping progress bar and the sound.
- The current numbers: lorry 24 px/s, crew 20 px/s, pick-up 0.35s, tipping 0.9s, put-down 0.35s.
- A playable copy is a private Claude artifact (slug `7588bb6e-2434-4cfe-88ed-f2d0efcff200`), created from `index.html` and `game.js`. It doesn't update by itself: after changing the game, republish both files to that slug with `publish_files`, using `get_artifact` to get the current version. Keep the `claude:search` meta tag in `index.html` accurate when the game changes.

## Commands

There is no build step, package manager or server. The game is plain JavaScript on a 2D canvas.

- **Play:** open `index.html` in a browser.
- **Run the simulation tests** (headless Chrome; Node is not installed):
  ```
  google-chrome --headless --disable-gpu --no-sandbox --dump-dom "file://$PWD/tests/sim.html" | grep -E 'PASS|FAIL'
  ```
  Every line should be `PASS`. A thrown error shows up as `FAIL exception: ...`.
- **See the game:** `--screenshot=out.png --window-size=1000,2000` on the same URL renders the PASS list plus canvas snapshots taken mid-test. On `index.html` it renders the title screen.

## Architecture

All game code is in `game.js`, a single IIFE. `index.html` only hosts the `<canvas id="game">` and loads it.

- **Resolution:** a fixed logical 320×256 canvas, scaled up by whole numbers with CSS (`image-rendering: pixelated`). The top 16px is the HUD. The 320×240 map below it is drawn with `ctx.translate(0, HUD_H)`, so map coordinates start at 0 under the HUD.
- **Route:** the U-shaped street is a polyline built with `buildPath`. The lorry's whole position is one number, `lorry.s` (distance along the path), and `path.pointAt(s)` gives the point and heading. Crew get on and off at `dockPoint(id)`, a spot `DOCK_BACK` px behind the lorry with a small sideways offset for each worker. It is recomputed every frame because the lorry can move.
- **Simulation:** `update(dt)` runs at a fixed `STEP = 1/60` from the requestAnimationFrame accumulator. It is deterministic, which is what lets `tests/sim.html` step it directly. Setting `window.BINBOSS_TEST = true` before loading `game.js` stops the main loop and the sound. `window.BinBoss` exposes the state and hooks (`G`, `keys`, `update`, `dispatch`, `dockPoint`, `render`, ...).
- **Crew state machine** (`updateWorker`): `aboard → toBin → pickup → toLorry → returnBin → putdown → toHome → aboard`. Emptying the bin (in `toLorry`, timed by `w.progress`) and getting back on (`toHome`) only advance when `lorry.stopped` is true. Otherwise the worker keeps walking after the dock point. `WORKER_SPEED < LORRY_SPEED` must stay true, because that is the core tension of the game.
- **Choosing a bin** (`dispatch`): the nearest bin to the worker's dock point that is `full` and has no `claimedBy`. The claim is released at `putdown`, so two workers never target the same bin.
- **Lorry rules:** Space held means stopped, and so does the countdown at the start (`ready`). The lorry also holds at `HOLD_S` near the exit while any crew are outside. The round ends when `lorry.s >= path.total`.
- **Graphics:** everything is drawn in code, with no image assets. Static scenery (grass, roads, houses, park) is rendered once to an offscreen canvas by `renderBackground()`. Sprites are string grids drawn with `drawSprite` and a palette. Text uses the built-in bitmap font (`FONT`, 5px tall, mostly 3px wide; M, N and W are wider), so add a glyph there before using a new character. The map is generated from a fixed seed with `rng`, so the layout is the same every game.
- **Sound:** short square-wave beeps through WebAudio (`sfx`). `M` mutes them.
