# Game Design Document (GDD): OctaPool

## 1. High Concept
**OctaPool** is a physics-based billiards puzzle/arcade game played on a regular **octagonal table** with eight corner pockets numbered **1–8**. Built with a **smoothly polished wooden surface and walls**, it features **no cue ball**: players shoot any ball into another to trigger indirect caroms and combos. Matching balls to their numbered pockets—or routing the wildcard **O (Odd)** and **E (Even)** balls into high-value pockets—builds the score, while wrong-pocket drops carry a ceiling-rounded half-value penalty.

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

### Standard Play (2+ Balls Remaining)
1. On any turn, the player selects **any ball currently on the table** to shoot (pull-back slingshot or drag).
2. The chosen ball is the **striker**; all other balls are potential **target balls**.
3. **Indirect-Hit Rule:** You **cannot** directly pot the ball you shoot. A legal pot only counts if the target ball was struck **indirectly** (hit by the striker ball or part of a chain reaction).
4. **Wall-First Shots Are Legal:** The striker ball may bounce off one or more wooden walls *before* making contact with a target ball (cushion caroms / kick shots).
5. **Illegal Pot:** If the striker ball enters a pocket directly—either straight in or after bouncing off walls without hitting another ball first—it counts as an illegal pot and triggers the wrong-net penalty (`−⌈M/2⌉`).
6. **Striker Rebound Pot:** If the striker ball first makes contact with at least one other ball and *then* drops into a net (e.g., it caroms off a target ball into a pocket), it is **not** an illegal pot. It is scored normally like any other ball: **+N / + Net #** if it enters a matching net, or the wrong-net penalty **−⌈M/2⌉** if it enters a non-matching net.

### Final Ball Exception (1 Ball Remaining)
* This is the **only** exception to the indirect-hit rule.
* The final remaining ball may be shot directly, **provided it bounces off at least one wall** before entering a net.
* Potting the final ball straight in without a wall bounce is an **illegal pot** and triggers the penalty (`−⌈M/2⌉`).

### Aiming & Controls
* **Mouse / Touch:** Click/tap and hold any ball → drag backward to set power and aim angle → release to shoot.
* **Aim Preview Line:** Short dashed trajectory for the striker ball and a subtle ghost-ball impact indicator on the first ball or wall it will hit.

---

## 4. Scoring System

| Event | Net Condition | Score Change | Example |
| :--- | :--- | :--- | :--- |
| **Valid Pot (1–8)** | Ball `N` enters Net `N` | **+ N** | Ball 6 in Net 6 → **+6** |
| **Valid Pot (O)** | Ball `O` enters Odd Net (1, 3, 5, 7) | **+ Net #** | Ball O in Net 7 → **+7** (max) |
| **Valid Pot (E)** | Ball `E` enters Even Net (2, 4, 6, 8) | **+ Net #** | Ball E in Net 8 → **+8** (max) |
| **Wrong Net (1–8)** | Ball `N` enters Net `M` (where `M ≠ N`) | **− ⌈ M / 2 ⌉** | Ball 3 in Net 5 → −⌈2.5⌉ = **−3** |
| **Wrong Net (O)** | Ball `O` enters Even Net `M` | **− ⌈ M / 2 ⌉** | Ball O in Net 4 → −⌈2.0⌉ = **−2** |
| **Wrong Net (E)** | Ball `E` enters Odd Net `M` | **− ⌈ M / 2 ⌉** | Ball E in Net 7 → −⌈3.5⌉ = **−4** |
| **Illegal Pot (Direct Striker / No Wall on Last Ball)** | Shot ball enters Net `M` illegally | **− ⌈ M / 2 ⌉** | Treated as a wrong-net foul |
| **Striker Rebound Pot** | Shot ball hits another ball first, then enters Net `M` | Scored normally (valid **+** or wrong-net **−⌈M/2⌉**) | Ball 4 shot, caroms off Ball 2 into Net 4 → **+4** |

* **Score Floor:** Score is clamped at **`0`** minimum (`score = Math.max(0, score + delta)`). No negative scores.
* **Theoretical Maximum Score:** `1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 7 (O) + 8 (E) = 51` points.

---

## 5. Game Loop & End Conditions

1. **Opening Rack:** All 10 balls start in a symmetrical cluster at the center of the octagon.
2. **Turn Resolution:**
   * Wait until all moving balls drop below the velocity stop threshold (complete rest).
   * Evaluate every ball netted during that turn:
     * Apply valid score additions or wrong-net deductions immediately with floating `+N` / `-M` feedback over the pocket.
     * Netted balls stay off the table.
3. **Game End:** The match ends once all **10 balls** have been netted (either legally or via penalty). There is no dead-end state at 1 ball remaining thanks to the mandatory wall-bounce rule.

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
* **Objective:** Pot all 10 balls while maximizing score (up to **51**) and minimizing total completion time.
* **Timer:** Starts on the player's **first shot release** and stops when the final (10th) ball comes to rest in a pocket.
* **Personal Best Ranking:** Saved locally in the browser (`localStorage`).
  * **Primary Sort:** Higher Score (`0–51`).
  * **Tie-Breaker:** Faster Completion Time (e.g., `51 pts in 01:18.4` beats `51 pts in 01:24.9`).
  * **UI Display:** Top 5–10 personal best runs showing Rank, Score, Time, Shots Taken, and Date.

### Two-Player Mode (Competitive)
Players choose between two local layout options before starting:
* **Pass-and-Play (Shared Orientation):** Both players view the octagon from the same side and pass the device/mouse when turns switch.
* **Across-the-Screen (Tabletop Face-to-Face):** Designed for tablets/phones placed flat between two players. The HUD/turn indicator splits to opposite edges (Player 1 bottom, Player 2 top—rotated 180°), so each player reads their score, active status, and pocket numbers comfortably from their side without flipping the device.

**Turn-Switching Rules:**
* A player **keeps their turn** as long as they legally pot at least one ball with **no penalty** on that shot.
* The turn **switches to the opponent** at the end of the turn (once all balls stop moving) if **either** condition occurs:
  1. **No ball was potted** on the shot, **or**
  2. The player incurred **any penalty** (wrong net pot, direct striker pot, or potting the final ball without a wall bounce)—*even if they also legally potted another ball on the same shot*.
* **Match End & Winner:** The match ends once all 10 balls are netted. Higher score wins (tie-breaker: fewer penalties committed, or higher number of legal pots).