# Game Design Document (GDD): OctaPool

## 1. High Concept
**OctaPool** is a physics-based billiards puzzle/arcade game played on a regular **octagonal table** with eight corner pockets numbered **1–8**. Built with a **smoothly polished wooden surface and walls**, it features **no cue ball**: players shoot any ball on the table—either directly into its matching pocket for half points (rounded up) or indirectly via caroms and chain reactions for full points. Chaining consecutive legal pots builds a **combo bonus**, while mismatched-net drops carry a ceiling-rounded half-value penalty.

---

## 2. Core Table & Components

### Table Geometry
* **Shape:** Regular octagon with 8 equal flat wooden rails (walls) and 8 corner pockets (nets).
* **Pocket Layout:** Pockets are numbered **1 through 8** clockwise around the octagon.
* **Pocket Design:** Wide enough for forgiving bank shots at medium speed, with slight rounded jaw corners to encourage natural carom rebounds along the 135° interior angles.

### Ball Set (10 Balls Total)
* **Numbered Balls (1–8):** Each corresponds strictly to its matching pocket (`1` → Net `1`, ..., `8` → Net `8`).
* **O Ball (Odd Wildcard):** Valid in any odd-numbered net (**1, 3, 5, 7**).
* **E Ball (Even Wildcard):** Valid in any even-numbered net (**2, 4, 6, 8**).
* **No Cue Ball:** Every remaining ball on the table can act as the "striker" ball for the current shot.

---

## 3. Rules & Shot Mechanics

### Standard Play
1. On any turn, the player selects **any ball currently on the table** to shoot (pull-back slingshot or drag).
2. The chosen ball is the **striker**; all other balls are potential **target balls**.
3. **Direct Pot (Legal, Half Points):** You may shoot the striker ball directly into its matching net (straight in or off walls without touching another ball). It is legal and scores **half of the net number, rounded up (`+⌈N/2⌉`)**.
4. **Indirect Pot (Full Points):** Any target ball knocked into its matching net—or the striker ball after first making contact with at least one other ball (**striker rebound**)—scores the **full net number (`+N`)**.
5. **Wall-First Shots Are Legal:** The striker ball may bounce off one or more wooden walls before hitting another ball or dropping into a matching net.
6. **Only Illegal Pot (Wrong Net):** The **only** illegal pot is any ball entering a **mismatched net** (wrong number, `O` into an even net, or `E` into an odd net). It incurs the wrong-net penalty (`−⌈M/2⌉`) and resets the player's combo.
7. **No-Contact Penalty:** If the striker ball comes to rest without touching any other ball, any wall, or any net, the player incurs a penalty of **half the striker ball's number, rounded up (`−⌈N/2⌉`)**, or **`−4`** for **`O`** and **`E`** balls (and combo resets).
8. **Final Ball:** With no special wall-bounce requirement, the final remaining ball can simply be potted directly into its matching net for **`+⌈N/2⌉`** (plus any active combo bonus).

### Combo System
* Scoring consecutively without a dry shot (miss) or wrong-net foul builds an **N-combo**.
* An **N-combo** adds a bonus of **`+(N − 1)`** to that pot's score:
  * 1st score: **+0** bonus (`1×`)
  * 2nd consecutive score: **+1** bonus (`2×`)
  * 3rd consecutive score: **+2** bonus (`3×`)
  * …Nth consecutive score: **+(N − 1)** bonus (`N×`)
* Multiple legal pots in the same shot each increment the combo in order.
* A **wrong-net foul** resets the combo to `0` immediately; a **miss** (a shot with zero legal pots) or a turn ending with any foul resets the combo to `0` when the turn resolves.

### Aiming & Controls
* **Mouse / Touch:** Click/tap and hold any ball → drag backward to set power and aim angle → release to shoot.
* **Aim Preview Line:** Dashed trajectory for the striker ball with a ghost-ball impact indicator on the first ball or wall it will hit. Aiming directly into a pocket highlights it green (`DIRECT +⌈N/2⌉`) if it matches, or red (`FOUL`) if mismatched.

---

## 4. Scoring System

| Event | Net Condition | Base Score | Example |
| :--- | :--- | :--- | :--- |
| **Indirect Pot (1–8)** | Ball `N` enters Net `N` (struck indirectly or striker rebound) | **+ N** | Ball 6 in Net 6 → **+6** |
| **Indirect Pot (O)** | Ball `O` enters Odd Net (1, 3, 5, 7) indirectly | **+ Net #** | Ball O in Net 7 → **+7** |
| **Indirect Pot (E)** | Ball `E` enters Even Net (2, 4, 6, 8) indirectly | **+ Net #** | Ball E in Net 8 → **+8** |
| **Direct Pot (1–8 / O / E)** | Striker enters its own matching Net `N` without hitting another ball | **+ ⌈ N / 2 ⌉** | Ball 5 direct into Net 5 → **+3**; Ball 6 direct into Net 6 → **+3** |
| **N-Combo Bonus** | Nth consecutive legal pot (no miss or foul in between) | **+ (N − 1)** | 2nd pot **+1**, 3rd pot **+2**, 4th pot **+3** |
| **Wrong Net (1–8)** | Ball `N` enters Net `M` (where `M ≠ N`) | **− ⌈ M / 2 ⌉** | Ball 3 in Net 5 → −⌈2.5⌉ = **−3** (resets combo) |
| **Wrong Net (O)** | Ball `O` enters Even Net `M` | **− ⌈ M / 2 ⌉** | Ball O in Net 4 → −⌈2.0⌉ = **−2** (resets combo) |
| **Wrong Net (E)** | Ball `E` enters Odd Net `M` | **− ⌈ M / 2 ⌉** | Ball E in Net 7 → −⌈3.5⌉ = **−4** (resets combo) |
| **No-Contact Shot (1–8)** | Striker `N` touches no ball, wall, or net | **− ⌈ N / 2 ⌉** | Shoot Ball 5, touches nothing → **−3** (resets combo) |
| **No-Contact Shot (O / E)** | Striker `O` or `E` touches no ball, wall, or net | **− 4** | Shoot Ball O, touches nothing → **−4** (resets combo) |

* **Score Floor:** Score is clamped at **`0`** minimum (`score = Math.max(0, score + delta)`). No negative scores.
* **Theoretical Maximum Score:** `51` base (`1+2+3+4+5+6+7+8 + 7(O) + 8(E)`) + `45` combo bonus (`0+1+2+3+4+5+6+7+8+9` for a 10-combo) = **`96`** points.

---

## 5. Game Loop & End Conditions

1. **Opening Rack:** All 10 balls start in a symmetrical cluster at the center of the octagon.
2. **Turn Resolution:**
   * Wait until all moving balls drop below the velocity stop threshold (complete rest).
   * Evaluate every ball netted during that turn:
     * Apply valid score additions or wrong-net deductions immediately with floating `+N` / `-M` feedback over the pocket.
     * Netted balls stay off the table.
3. **Game End:** The match ends once all **10 balls** have been netted (either legally or via wrong-net penalty).

### Optional Toggle: "Respawn Foul Balls"
For players who want every single ball available to be pocketed properly.
* **Setting:** An ON/OFF toggle on the main menu (default **OFF**), remembered in the browser. It applies to all modes (Single Player and both Two-Player layouts). It is locked in when a game starts; changing it mid-game takes effect from the next game.
* **Foul Ball:** Any ball potted into a mismatched (wrong) net.
* **Penalty Still Applies:** The `−⌈M/2⌉` deduction, combo reset, and (in Two-Player) turn switch happen exactly as in standard rules.
* **Respawn Timing:** Foul balls stay off the table until the turn resolves (all balls at rest). They then reappear together, with a short fade-in.
* **Respawn Placement:**
  * **1 foul ball:** placed on the **centre** of the table.
  * **2 foul balls:** placed on **both sides of the centre**, side by side horizontally.
  * **3+ foul balls:** placed evenly in a **circle around the centre**, with the radius sized so the balls don't overlap.
  * **Occupied spot:** resting balls on the table are never moved. For **1** foul ball, if the centre is occupied it goes to the **nearest free spot** to the centre. For **2+** foul balls, the formation first tries rotating slightly or expanding its radius around the centre so the symmetric pair or circle clears any resting balls inside or on the ring; if the middle is too crowded for a clean ring, each ball falls back to the **nearest free spot** to its target.
* **Game End (Toggle ON):** The game ends only when **all 10 balls have been potted legally**. Fouled balls keep returning until potted into matching nets.
* **Leaderboards:** Single Player personal bests are kept **separately** for Standard and Respawn runs, so the two rule sets aren't mixed in one ranking.

---

## 6. Physics & Visual Spec (For Implementation)

* **Engine / Stack:** HTML5 Canvas + vanilla JavaScript custom 2D circle-to-circle / circle-to-segment collision math (or `Matter.js` with zero gravity and fixed sub-stepping).
* **Surface Material:** Smoothly polished wood for **both the playing surface and all 8 walls**.
* **Tuned Physics Parameters (Low-Damping Profile):**
  * **Linear damping / surface friction:** Very low (substantially lower than felt pool cloth) so balls glide longer, sustain momentum across multi-wall rebounds, and make 2–3 wall bank shots viable.
  * **Wall restitution (bounciness):** High (`~0.88–0.94`) to reflect hard polished wood collisions—crisp, lively rebounds with minimal energy loss.
  * **Ball-ball restitution:** High (`~0.94–0.97`) for sharp elastic energy transfer.
  * **Sub-stepping:** Fixed-timestep sub-stepping (4–8 sub-steps per frame) to prevent fast balls from tunneling through walls or each other.
  * **Pocket capture radius:** Slightly larger than ball radius (`~1.4×`) for reliable corner drops.
  * **Rest threshold:** Low stop threshold with gentle final-roll friction at very low speeds so shots settle cleanly without creeping endlessly.
* **Visuals:** Warm lacquered wood grain table and beveled wooden octagon walls, crisp specular highlights, soft contact shadows, high-contrast numbered balls `1–8`, and distinctly styled wildcard balls **`O`** and **`E`**.

---

## 7. Game Modes

### Single Player Mode (Time & Score Attack)
* **Objective:** Pot all 10 balls while maximizing score (up to **96**) and minimizing total completion time.
* **Timer:** Starts on the player's **first shot release**, pauses when the menu is open or the tab is hidden, and stops when the final (10th) ball is potted legally.
* **Personal Best Ranking:** Saved locally in the browser (`localStorage`).
  * **Primary Sort:** Higher Score (`0–96`).
  * **Tie-Breaker:** Faster Completion Time (e.g., `72 pts in 01:18.4` beats `72 pts in 01:24.9`).
  * **UI Display:** Top 5–10 personal best runs showing Rank, Score, Time, Shots Taken, and Date.

### Two-Player Mode (Competitive)
Players choose between two local layout options before starting:
* **Pass-and-Play (Shared Orientation):** Both players view the octagon from the same side and pass the device/mouse when turns switch.
* **Across-the-Screen (Tabletop Face-to-Face):** Designed for tablets/phones placed flat between two players. The HUD/turn indicator splits to opposite edges (Player 1 bottom, Player 2 top—rotated 180°), so each player reads their score, active status, and pocket numbers comfortably from their side without flipping the device.

**Turn-Switching Rules:**
* A player **keeps their turn** as long as they legally pot at least one ball with **no penalty** on that shot.
* The turn **switches to the opponent** at the end of the turn (once all balls stop moving) if **either** condition occurs:
  1. **No ball was potted** on the shot, **or**
  2. The player incurred **any wrong-net penalty**—*even if they also legally potted another ball on the same shot*.
* **Match End & Winner:** The match ends once all 10 balls are netted. Higher score wins (tie-breaker: fewer penalties committed, or higher number of legal pots).