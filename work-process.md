# OctaPool — Work Process & Technical Notes

How the game was built from the [GDD](octapool_game_design_document.md), with the implementation details, tuned values and deployment steps.

## 1. Stack & Files
No framework, no build step, no dependencies. Static files served by Caddy.

| File | Purpose |
| :--- | :--- |
| `index.html` | Page shell: PWA manifest & Apple touch icon tags, top/bottom HUD containers, canvas stage, overlay panels, ES module entry (`js/main.js`). |
| `style.css` | Walnut/brass theme, pill HUD layout (with `.flip` for rotated Face-to-Face HUD), overlay panels, responsive tweaks under 520 px. |
| `js/config.js` | Constants, colors, inline SVG icons, octagon geometry, and pure math/formatting utilities. |
| `js/state.js` | Shared mutable game state `S`, viewport `view`, pauseable timer helpers (`startTimer`, `pauseTimer`, `stopTimer`, `resetTimer`, `curTime`), and state helpers (`remaining`, `pendingRespawns`, `toast`). |
| `js/audio.js` | Procedural WebAudio sound effects with speed scaling and 30 ms per-channel throttling. |
| `js/storage.js` | `localStorage` persistence for Standard & Respawn leaderboards and mute/respawn preferences. |
| `js/physics.js` | Fixed-timestep 2D physics solver (with 3-pass collision relaxation), rules/scoring, Respawn Foul Balls ring/fallback placement, analytic aim raycast, and edge-drag assist. |
| `js/render.js` | Offscreen wooden table cache, phenolic-resin ball renderer, aiming overlay with target-net glow, impact ripples, floaters, and toasts. |
| `js/ui.js` | HUD rendering, overlay panels, game-over summary, and game lifecycle (`startGame`, `endGame`). |
| `js/main.js` | Canvas `resize()` + `ResizeObserver`, on-demand `requestAnimationFrame` loop, pointer/keyboard/visibility handlers, and service worker registration. |
| `tests/rules.test.mjs` | Zero-dependency Node unit test suite (`node --test`) covering scoring, striker/final-ball rules, turn switching, respawn placement, pauseable timer, analytic aim, edge-drag assist, and multi-ball collisions. |
| `manifest.webmanifest`, `sw.js`, `favicon.ico`, `favicon.png`, `apple-touch-icon.png`, `icon-*.png` | Progressive Web App manifest, network-first offline service worker (`ignoreSearch: true`), multi-size favicon, Apple touch icon (180×180), and Android/maskable PNG icons (192, 512) at the repo root. |

## 2. Coordinate System & Geometry
- Logical units are centred on the table at `(0,0)`. The playing octagon's circumradius is `R = 400`, so the apothem is `R·cos 22.5° ≈ 369.6`.
- The view scales to fit: `scale = min(stageW, stageH) / (2 × 508)`. Canvas pixels are multiplied by `devicePixelRatio` (capped at 2.5) for sharp rendering.
- The vertices sit at angles `−112.5° + 45°·k`, which gives a flat top edge. **Pocket `k+1` sits on vertex `k`**, numbered clockwise starting at the top-left.
- **Walls** are the 8 edges, shortened by `POCKET_GAP = 1.4 r` at each end. The gap between two shortened walls forms the pocket mouth. Collision is circle-vs-segment with closest-point clamping, so wall ends behave as round **jaw** points and produce natural rebounds around the 135° corners.
- **Pocket capture:** a ball is potted when its centre comes within `CAPTURE_R = 1.2 r` of the vertex.
- **Escape safety net:** if numerical error ever pushes a ball centre beyond `apothem + 1.6 r` along any edge normal, it is potted into the nearest pocket.
- Ball radius `r = 30`. Rail thickness is `84`, which leaves room for the large recessed pocket number medallions (`r = 22`).

## 3. Physics
Custom 2D solver with all balls treated as equal mass and zero gravity.

| Parameter | Value | GDD target |
| :--- | :--- | :--- |
| Fixed timestep | `1/480 s` (8 sub-steps per 60 Hz frame, accumulator-driven, max 40 steps/frame) | 4–8 sub-steps |
| Wall restitution | `0.91` | 0.88–0.94 |
| Ball-ball restitution | `0.96` | 0.94–0.97 |
| Linear damping | `0.42 /s` (multiplicative) | very low |
| Rolling friction | `18 u/s²` constant | — |
| Final-roll friction | extra `60 u/s²` below `28 u/s` | gentle settle |
| Stop threshold | `3.5 u/s` → velocity zeroed | low |
| Max shot speed | `1520 u/s` | — |

Order of each step: integrate positions → 3-pass collision relaxation (ball-ball + wall collisions, early-exiting when no contacts occur) → friction → pocket/escape checks.

- **Ball-ball collisions:** the overlap is split evenly between the two balls. If they are approaching (`rv < 0`), an impulse `j = −(1+e)·rv/2` is applied along the contact normal.
- **Wall collisions:** the ball is pushed out along the normal, and the normal velocity is reflected with the wall restitution value.
- **Tunnelling:** at max speed a ball moves about 2.9 units per step, well under `r`, so balls can't tunnel through walls or each other.
- **Glide distance:** a full-power shot travels about 3000 units before stopping (several banks); medium power travels about 1300.

## 4. Rules Engine
Each shot creates a record:
```js
{ striker, startCount, hitBall, wallHits, legalPots, penalties, player }
```
- `hitBall` is set when the striker touches any other ball.
- `wallHits` counts the striker's wall contacts (impact speed > 2).
- **Direct vs. indirect pots:**
  - A pot is **direct** when `b === sh.striker && !sh.hitBall`.
  - Any other pot (non-striker balls, or the striker after hitting another ball) is **indirect**.
  - The **only illegal pot** is a mismatched net (`!validPocketFor(b.id, n)`), which applies `−⌈n/2⌉` and resets `pl.combo = 0`.
  - On a matching net: base score is `⌈n/2⌉` (direct) or `n` (indirect).
- **Combo bonus:** each legal pot increments `pl.combo` (tracking `pl.maxCombo`) and adds `+(pl.combo - 1)` to that pot's score. A wrong-net foul resets `pl.combo = 0` immediately; a dry shot (`sh.legalPots === 0`) or any penalty on the shot resets `pl.combo = 0` in `resolveTurn()`. Max theoretical score is `51 + 45 = 96`.
- **Scoring happens at the moment a ball is potted:** the delta is applied with `max(0, score + delta)` and a floater is shown over the pocket (showing Direct / Odd / Even / combo bonus tags). Each pot updates either `legalPots` or `penalties` for both the shot and the player.
- **No-contact penalty:** in `resolveTurn()`, if `!sh.hitBall && sh.wallHits === 0 && sh.legalPots === 0 && sh.penalties === 0`, deduct `⌈N/2⌉` for numbered striker `N` or `4` for `O`/`E` (clamped at 0), increment `penalties`, show a red `"No contact"` floater over the striker, and play the foul sound.
- **Turn resolution:** this runs once every ball has stopped and every pocket-drop animation (0.28 s) has finished.
  - In two-player modes, the turn is kept only if `legalPots > 0 && penalties === 0`; otherwise it switches.
- **Timer:** starts on the first shot release, pauses automatically whenever the menu/overlay opens or the tab is backgrounded (`visibilitychange`), and stops permanently the moment the last ball is potted legally.

### Respawn Foul Balls (optional toggle)
- **Settings:**
  - `S.respawnPref` is the menu toggle, persisted in `localStorage['octapool.respawn']`.
  - `S.respawn` is copied from it in `startGame()`, so a change mid-game only applies from the next game.
- **Marking fouls:** in `potBall()`, any mismatched-net pot applies the penalty as normal, resets combo, and sets `b.respawnPending = true`. The floater note gets "· respawns" appended.
- **Respawning:** `resolveTurn()` calls `respawnFouls()` first, before the game-end check and turn switching. So with the toggle on, `remaining() === 0` only happens once every ball has been potted legally.
  - The timer also only stops when `remaining() === 0 && !pendingRespawns()`.
- **Formation** (`gap = 1.15 r`):
  - 1 ball goes to `(0,0)`.
  - 2 balls go to `(±gap, 0)`.
  - n ≥ 3 balls are evenly spaced on a circle starting at the top, radius `gap / sin(π/n)`, which keeps neighbouring centres `2.3 r` apart.
- **Occupied spots:** resting balls are never disturbed.
  - For 2+ balls, `findRingFormation()` first tries to keep the whole symmetric pair or circle intact around `(0,0)` by testing small rotations (`0, ±1/8, ±2/8, ±3/8, 4/8` of the angular step) and expanding the radius in 4-unit steps up to `baseR + 5r`, so a resting ball at the centre or inside the circle is cleanly straddled/surrounded.
  - For 1 ball, or if the middle is too crowded for a whole ring, `nearestFreeSpot()` searches outward from each ball's target in 3-unit rings. A spot is free if it's at least `2r+2` from every ball on the table (including balls respawned earlier in the same batch) and inside `apothem − 2r`.
- **Visual cue:** each respawned ball gets `spawnT = 0` and scales and fades in over 0.4 s with an expanding gold ring. A toast says "Foul ball respawned at centre" or "N foul balls respawned".
- **Leaderboards:** split into `octapool.bests.v1` (Standard) and `octapool.bests.respawn.v1` (Respawn). The Personal Bests panel shows both, and "Clear" wipes both.
- **HUD and results:** the HUD shows a "↺ Respawn" tag, and the game-over screen shows a badge when the toggle is on.

## 5. Rendering
- **Static table cache:** an offscreen canvas holds the table and is rebuilt only when the canvas size or game mode changes. It contains:
  - procedural wood grain (seeded LCG, sine-wave grain lines and broad bands), with grain on each rail rotated to run along that rail;
  - bevel gradients, mitre joints and inlaid diamond markers on the rails;
  - lacquer highlights and a vignette on the playing surface;
  - a two-tone cushion lip;
  - pocket holes with a net crosshatch;
  - pocket number badges in the matching ball colour, with a crimson ring for odd nets and a teal ring for even nets (matching the O/E stripes).
- **Balls** (drawn every frame):
  - soft radial contact shadow, base colour, white number disc;
  - a coloured band on the O and E balls;
  - edge darkening and a specular highlight.
  - Potted balls shrink and fade toward the pocket centre over 0.28 s.
- **Aim overlay:**
  - The prediction uses exact analytic raycasts up to 1200 units: ray-circle intersections against other balls (`2r`) and pockets (`CAPTURE_R`), plus ray-capsule intersections (two offset segments + two rounded jaw end-caps of radius `r`) against all 8 walls.
  - Ball hit: a ghost ball plus the target's direction line.
  - Wall hit: the exact reflected direction.
  - Pocket hit: a green **DIRECT +⌈N/2⌉** ring if the striker matches that pocket, or a red **FOUL** ring if mismatched.
  - A power ring around the striker shifts from green to red as power rises. Standard max drag is `190` logical units (`MAX_DRAG`), with **edge-drag assist** dynamically scaling the effective max drag down to the available screen margin when pulling a ball near a viewport edge. Speed is `1520 × power^1.15` for finer control at low power. Drags under 14 units cancel the shot.
- **On-demand rendering:** the `requestAnimationFrame` loop tracks a `dirty` flag and skips `draw()` whenever the table is idle (no moving/falling/spawning balls, no active aim, and no live floaters/toasts/ripples), keeping idle mobile GPU usage at zero.
- **Face-to-Face mode:**
  - Pocket badges rotate so their "up" points toward the table centre, so each player reads the numbers on their side.
  - Ball labels, floaters and toasts rotate 180° when it's Player 2's turn or Player 2 scored.
  - The top HUD uses `transform: rotate(180deg)`.

## 6. Input, Audio, Persistence
- **Input:**
  - Pointer Events with pointer capture, so mouse and touch share one code path.
  - Pressing selects the nearest ball within 2.3 r, which is touch-friendly.
  - `touch-action: none` on the canvas.
  - Escape cancels aiming.
- **Audio:** WebAudio synthesis, so there are no audio files.
  - Ball clicks, wall thuds, pocket drop, plus a good-pot chime or a foul buzz.
  - Volume scales with impact speed, and each sound type is throttled to one per 30 ms.
  - The AudioContext is unlocked on the first pointer or click.
  - The mute setting is stored in `localStorage['octapool.muted']`.
- **Personal bests:**
  - Stored in `localStorage['octapool.bests.v1']` as `{id, score, time, shots, date}`.
  - Sorted by score (descending), then time (ascending); only the top 10 are kept.
  - The new run is highlighted on the game-over screen.

## 7. Testing
- `node --test tests/rules.test.mjs` — zero-dependency unit test suite covering rack geometry, scoring, striker/final-ball rules, two-player turn switching, Respawn Foul Balls placement, pauseable timer, analytic aim raycast, edge-drag assist, and multi-pass collision relaxation.
- `node --check js/*.js sw.js` for syntax checks.
- Real browser interactive verification for touch/pointer feel and visual layout.

## 8. Deployment
Repo `~/GitHub-repos/OctaPool` → server folder `/var/www/mrwengkb/octapool/` → https://octapool.mrwengkb.com

1. `git add -A && git commit`
2. `rsync -avz --delete --chmod=D755,F644 --exclude='.git' ./ ubuntu@52.63.59.207:/var/www/mrwengkb/octapool/`
3. Only if the rsync succeeds: `git push origin main`
4. Verify: `curl -sI https://octapool.mrwengkb.com | head -n 1` should return `HTTP/2 200`.

The Caddyfile has an `octapool.mrwengkb.com` site block (`root * /var/www/mrwengkb/octapool`, `file_server`). The DNS is covered by the existing `*.mrwengkb.com` wildcard.

## 9. Changelog
- **v1.0:** first build from the GDD. Octagon table, cue-less physics, full scoring and foul rules, Single Player with personal bests, Pass-and-Play and Face-to-Face two-player modes.
- **v1.0.1:** clarified the striker-rebound rule in the GDD (§3.6 and the scoring table). Rewrote the README as a game introduction with features and rules. Added this document.
- **v1.1:** optional **Respawn Foul Balls** toggle (GDD §5). Fouled balls return to the centre, either side of it, or a circle around it, with a nearest-free-spot fallback. Separate Respawn leaderboard, HUD tag, fade-in animation.
- **v1.2:** visual polish pass. Increased ball radius (`15 → 21`) with proportional pocket mouths (`1.72 r`), capture radius (`1.48 r`), and rails (`72`); added 3D phenolic-resin ball shading with warm wood bounce light, overhead lamp shadows, and gold-trimmed `O`/`E` bands; added inner rail cast shadow, subtle brass marquetry + center medallion, brushed-brass pocket collars, larger recessed pocket medallions, pulsing target-pocket highlight while aiming, impact ripples, and a dark-walnut pill HUD with inline SVG icons.
- **v1.3:** split `game.js` into 8 native ES modules under `js/` (`config`, `state`, `audio`, `storage`, `physics`, `render`, `ui`, `main`); added `favicon.svg`, PWA `manifest.webmanifest`, offline `sw.js`, and generated `icons/` (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-512-maskable.png`).
- **v1.4:** pauseable single-player timer (menu overlay + `visibilitychange`), on-demand canvas rendering (`dirty` flag for idle battery savings), exact analytic aim raycast (ball/pocket/capsule-wall), 3-pass collision relaxation for tight clusters, edge-drag assist near viewport boundaries, Service Worker `ignoreSearch: true` offline matching (navigate-only index fallback), Node unit test suite (`tests/rules.test.mjs`), and updated `work-process.md` constants.
- **v1.5:** rule rebalance — direct striker pots into matching nets are now legal and score `+⌈N/2⌉` (half, rounded up); indirect pots (and striker rebounds) score full `+N`; mismatched net is now the only illegal pot (removed final-ball wall-bounce restriction); added `N`-combo streak bonus (`+(N−1)`), combo HUD/game-over display, green `DIRECT +N` aim preview, and max score `96`.
- **v1.5.1:** added no-contact penalty — if the striker stops without touching any other ball, wall, or net, deduct `⌈N/2⌉` (or `4` for `O`/`E`), increment penalties, and show a red `"No contact"` floater.
- **v1.5.2:** increased `BALL_R` (`26 → 30`), tightened `POCKET_GAP` (`1.62 r → 1.4 r`), and `CAPTURE_R` (`1.44 r → 1.2 r`).
