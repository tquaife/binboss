# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

binBoss is an HTML5 arcade game, originally retro 8-bit in style: the player manages the crew of a bin lorry collecting rubbish. `DEMO.md` is the spec and the source of truth for game rules. The demo milestone in it is implemented.

## Status and decisions not in DEMO.md

- The demo is done (December 2026). The user is play-testing it and will come back with edits. Expect changes to tuning or feel, so ask about anything unclear before reworking the mechanics.
- Decisions made where `DEMO.md` was silent. Confirm before changing them:
  - The lorry waits at the exit (`holdBack`) until every worker is back on board, then drives off and the round ends with a results screen.
  - Workers can be sent out during the "READY!" countdown at the start, because the lorry is stationary then.
  - Extras that weren't asked for: the HUD, the best score (kept only for the session), the results rating, the bin markers, the tipping progress bar and the sound.
- The loops map, junctions and indicators (December 2026) were specified by the user in chat, not in `DEMO.md`:
  - The arrow keys work the lorry's indicators, meaning the **driver's** left and right. At a junction the lorry turns the indicated way if it can, otherwise goes straight on; if neither is possible it waits. The indicator goes off after a turn. Corners need no indicator.
  - The map is picked on the title screen. Crew walk along the streets, and "nearest bin" means the shortest walk.
  - Assumptions told to the user, who didn't object: the same arrow again cancels the indicator; an indicator that can't be used stays on for the next junction; waiting at a junction counts as stopped, so crew can work; the lorry never U-turns or leaves by the entrance; the round still ends at the exit even with full bins left.
  - `CROSSROADS`, the last map, was designed by Claude at the user's request: a 3×3 grid with a crossroads in the middle. The exit is at the top right, and driving without ever indicating ends up waiting there rather than leaving.
  - Extras: `ESC` on the results screen returns to the title, and each map has its own best score.
- **Cul-de-sacs** (December 2026) were asked for by the user in chat: the road ends in a circle and, unless stopped, the lorry turns round and comes back out. The `CUL-DE-SACS` map is a straight road with two on the left and one on the right; it is in free play and is campaign level 2.
  - Claude's choices: the lorry goes round clockwise, as in Britain; turning into one needs the indicator, like any junction, and so does leaving it for the main road; an indicator set in the circle stays on for that junction; the level's fee and shift came from the balance bot.
- **Campaign** (December 2026, first version). The user agreed this design in chat:
  - Each level: hire one lorry and one to four crew, play the map, get a pay slip (fee − hire − missed bins − overtime), and profit goes into savings. Crew differ in walking speed, range and tipping time; lorries differ in speed.
  - Range only limits which bins a worker sets out for. They always come back, however far away the lorry is.
  - Overtime after the shift rather than a hard stop; no replaying levels for money; permanent upgrades are for later; the old game stays as free play.
  - Savings never drop below zero and the cheapest team is always affordable (the council advances the fee), so there are no dead ends.
  - Claude added the rule that the council only pays if three quarters of the bins are emptied (`PASS_SHARE`), because otherwise driving straight through made a profit. The user was told, but hasn't play-tested it.
  - The aim of the balance is that no one team is best on every level. After changing any stat, price, fee or shift, run the balance bot. The bot's times are stretched by `PACE`, set to 1.5 from the first play-tests (one campaign each by two players): refine it as more files arrive.
  - Lorry prices were cut from £40/50/60 to £40/44/48 after that play-test, with the user's agreement. The lorry only drives for 15 to 27 seconds of a level, so speed saves little and the dear lorries never paid off.
  - The fees for levels 2 and 3 were raised from £125 and £150 to £140 and £175 after the user's own play-test, with their agreement, because levels 1 to 3 all paid about the same. The two players averaged about 1.35 and 1.5 times the bot's best time, so `PACE` stayed at 1.5.
- **Play-test files** (December 2026): the user asked for campaign stats to be saved to a new file each time, without any option or mention in the game. After every campaign level, `savePlaytest` downloads `binboss-<date>-<time>-level<n>.json` (contents: `playtestReport`), only when the page is opened from disk (`file:`). The user moves them into `playtests/`. Use them to refine `PACE` and check prices, fees and shifts; each file records the prices it was played with.
- **Pay slip tip** (December 2026, asked for by the user): one line naming the biggest avoidable cost (`payTip`): bins short of being paid, overtime, missed bins, or a team dearer than the time left over suggests.
- **Random bins** (December 2026, asked for by the user): which houses put bins out is picked afresh each round (`binSpots`). Claude kept the number of bins per map fixed, so fees, `PASS_SHARE` and best scores stay comparable. The tests and the balance bot use the standard layout; play-test files record the `binSeed`.
- **Pause penalty** (December 2026, asked for by the user): pressing the number of a worker who is outside makes them stand still for a second (`PAUSE_TIME`) with an exclamation mark overhead, to discourage hammering the keys. Claude's choices: it applies in every mode, whether or not the lorry is moving; it also halts tipping; pressing again restarts the second; play-test files count it (`timesPaused`).
- **Recycling day** (December 2026, asked for by the user): the houses that would have had bins put out 1, 2 or 3 green bags with black handles instead. A worker carries at most two (`MAX_BAGS`), from different houses if in range; loading times are unaffected. The empty bags go back to their own houses; they look full while carried and flat once put down. It happens at random in the campaign and is chosen in free play.
  - Claude's choices: one tipping time per trip, for one bag or two; empty bags go back to the nearest of their houses first; both bags are chosen when the worker is sent (`chooseBags`), the second within range of the lorry and at most `NEXT_HOUSE` px from the first house, so unlimited walkers don't trek across the map; two workers can share a pile.
  - The shift is 30 seconds longer on recycling days, 20 on level 4 (`extra` in `LEVELS`, applied by `todaysLevel`), agreed by the user, because returning the bags makes trips longer and the bot's best teams ran into overtime.
  - Also Claude's: bags per map are fixed (39, 60, 66, 54); scores, fines and `PASS_SHARE` count bags; which campaign levels are recycling days is settled when the campaign starts and saved (`campaign.days`), so retrying or reloading doesn't change it. One random level always is (agreed by the user, after a run of campaigns without any), and each of the others has a 1 in 5 chance (`RECYCLING_CHANCE`); the hire screen announces it; in free play up/down on the title screen switches, with separate best scores.
- The user asked for a more detailed, less retro look with the original graphics kept as a **hidden option**. `G` switches between them. Don't mention the key on screen, in `index.html` or on the title screen.
- **Touch controls** (December 2026) for an Android tablet. The keyboard controls stay.
  - The user chose: hold to stop; crew buttons on the left and stop and indicators on the right, in landscape; normal-sized buttons.
  - Claude's choices: the buttons appear on a touch-first device or at the first touch, and go away when a laptop's keyboard is used; several fingers can hold STOP; menu buttons ignore taps for 0.6 seconds after the screen changes, so tapping away at the end of a level doesn't skip the pay slip; the game pauses if the page is left or the tablet is held upright; play-test files record `controls`.
  - First tried on the real tablet on 23 December 2026, through the website: "looking pretty good".
- **Website** (December 2026): the game is served by GitHub Pages at https://tquaife.github.io/binboss/ from `main` of the **public** repo `tquaife/binboss`. Every push to `main` updates it a minute or two later, and browsers may keep the old copy for about 10 minutes.
  - Commit and push only when the user asks. Pushes use a deploy key for this repo alone, set in this clone's `core.sshCommand`; don't use the user's other SSH keys.
  - Everything tracked here is public: keep personal details out of files, commit messages and play-test data.
  - Play-test files are only saved from `file:` pages, so games on the website don't make any.
  - **Offered, waiting for the user:** making it installable on the tablet (web app manifest, icon, service worker), for its own icon, full screen, landscape and offline play.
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
- **Check the balance** (about two minutes; plays all 168 teams on every campaign level with a bot):
  ```
  python3 tests/balance.py
  ```
  Add level numbers to check only those (`tests/balance.py 2 3`). `--recycling` plays them as recycling days, which takes longer. `--raw out` also saves every run to `out.json`, for trying other fees or shifts without replaying. The bot compares teams; it doesn't predict a person's score.
- **See the game:** `--screenshot=out.png --window-size=1000,8000` on the same URL renders the PASS list plus canvas snapshots taken mid-test. On `index.html` it renders the title screen.

## Architecture

All game code is in `game.js`, a single IIFE. `index.html` only hosts the `<canvas id="game">` and loads it.

- **Resolution:** all drawing uses logical 320×256 units. The top 16px is the HUD. The 320×240 map below it is drawn with `ctx.translate(0, HUD_H)`, so map coordinates start at 0 under the HUD. The canvas is `res` times larger in the modern skin (`fit` matches it to the screen) and exactly 320×256, scaled by whole numbers, in the classic one.
- **Maps:** each entry in `MAPS` goes through `buildMap`. It is a network of named `nodes` joined by straight, axis-aligned `roads`, plus road widths, houses, dashes and scenery. The lorry starts at node `in` and the round ends at `out`. Two roads at a node make a corner, three or more a junction, and one (other than `in` and `out`) the centre of a cul-de-sac's turning circle, collected in `map.bulbs`. Roads, pavements and give-way lines are drawn from the network, so a new map only needs a new entry.
- **Route:** `G.route` (`newRoute`) is the polyline driven so far plus the current road, and it grows at each node. The lorry's position is one number, `lorry.s` (distance along the route), and `route.pointAt(s)` gives the point and heading. There is one segment per road; the segment leaving a cul-de-sac starts with the curved `turnRound` path. Crew get on and off at `dockPoint(id)`, a spot `DOCK_BACK` px behind the lorry with a small sideways offset for each worker. It is recomputed every frame because the lorry can move.
- **Junctions:** `waysOn` lists the possible exits as left/right/straight, `nextNode` applies the indicator rules, and `driveLorry` moves the lorry. With no way chosen it waits at the give-way line (`lorry.waiting`), or in the middle of the junction if the indicator was cancelled after the line.
- **Walking:** `map.nav(a, b)` returns the shortest walk that stays on roads and pavements (`dist` and `pts`), bending only at the inside corners of the streets, including where a road meets a turning circle. Bins must stand on the pavement or crew can't route to them.
- **Simulation:** `update(dt)` runs at a fixed `STEP = 1/60` from the requestAnimationFrame accumulator. It is deterministic, which is what lets `tests/sim.html` step it directly. Setting `window.BINBOSS_TEST = true` before loading `game.js` stops the main loop and the sound. `window.BinBoss` exposes the state and hooks (`G`, `MAPS`, `keys`, `indicate`, `chooseMap`, `update`, `dispatch`, `dockPoint`, `render`, ...).
- **Crew state machine** (`updateWorker`): `aboard → toBin → pickup → toLorry → returnBin → putdown → toHome → aboard`. Emptying the bin (in `toLorry`, timed by `w.progress`) and getting back on (`toHome`) only advance when `lorry.stopped` is true. Otherwise the worker keeps walking after the dock point. Every worker must be slower than every lorry, because that is the core tension of the game.
- **Choosing a bin** (`dispatch`): (`nearestBin`) the nearest bin to the worker's dock point, by walking distance and within their range, that is `full` and has no `claimedBy`. The claim is released at `putdown`, so two workers never target the same bin.
- **Bags:** on a recycling day (`G.recycling`) each bag is its own entry in `G.bins`, and a worker's load is `w.bags`, with `w.bin` the one they are walking to. The states are `toBin → pickup` (again for a second house) `→ toLorry → returnBin → putdown` (again for a second house) `→ toHome → aboard`.
- **Lorry rules:** Space held means stopped, and so does the countdown at the start (`ready`). The lorry also holds `map.holdBack` px before `out` while any crew are outside. The round ends when it reaches `out`.
- **Campaign:** `LORRIES`, `CREW` and `LEVELS` hold all the numbers, and `settle` works out a pay slip. `campaign` (level, savings, best, last team) is saved in `localStorage`, except in tests. `G.mode` goes `title → hire → play → payslip`; free play goes `title → play → over`. In a campaign level `G.level` and `G.team` are set, and each worker carries their own `speed`, `range` and `tip`. Free play uses `FREE_WORKER` and `LORRY_SPEED`.
- **Touch:** `buildPads` makes two columns of HTML buttons beside the canvas (styles in `index.html`), and `syncPads`, called from `render`, matches them to the game. `touch` says whether they are showing; on-screen prompts depend on it. Keyboard and buttons share `proceed`, `goBack`, `indicate` and `dispatch`. `fit` leaves room for the columns, and must size from `documentElement.clientWidth`, not `innerWidth`, which grows on mobile when the page is too wide.
- **Skins:** `modern` (default) and `classic` are objects with the same methods (`background`, `lorry`, `bin`, `worker`, `badge`, `progress`, `hudBar`, `panel`, `plate`, `text`, `textWidth`, `snap`). `setSkin` picks one, and the shared code (`drawBins`, `drawWorkers`, `drawHud`, the panels) calls `skin.*`. Skins only draw: they must not affect the simulation. Anything new on screen needs both.
- **Graphics:** everything is drawn in code, with no image assets. Static scenery is rendered once per map and skin to an offscreen canvas (`map.backgrounds`). Roof colours (classic) and the standard bin layout come from a fixed seed per map with `rng`. In the modern skin each house's style, colours and garden come from a seed based on its position, so moving a house changes its look.
- **Classic skin:** sprites are string grids drawn with `drawSprite` and a palette, and text uses the built-in bitmap font (`FONT`, 5px tall, mostly 3px wide). Add a glyph there before using a new character. The modern skin squeezes its text to the bitmap font's width, so layouts work in both.
- **Sound:** short square-wave beeps through WebAudio (`sfx`). `M` mutes them.
