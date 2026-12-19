# OctaPool
**A new type of pool!** Cue-less billiards on a polished wooden octagon with eight numbered nets.

🎱 **Play now:** https://octapool.mrwengkb.com

There is no cue ball. You shoot **any** ball on the table into the others, using caroms, chain reactions and wall banks to send each ball into its own numbered net.

---

## Features
- **Octagonal wooden table:** eight equal rails and eight corner nets numbered 1–8 clockwise. The playing surface is polished, low-friction wood, so balls glide far and 2–3 wall bank shots really work.
- **10 balls:** numbered balls 1–8, plus two wildcards: **O** (Odd) and **E** (Even).
- **Slingshot aiming:** press any ball, drag back to set aim and power, release to shoot. A dashed line shows the path, a ghost ball marks the first impact, and the target ball's direction is previewed. A pocket is flagged **FOUL** if the shot would drop straight in.
- **Floating score feedback:** +N / −M pops up over each net as balls drop.
- **Single Player (Time & Score Attack):** clear the table with the highest score in the fastest time. The top 10 personal bests are saved in your browser.
- **Two Players (local):**
  - **Pass-and-Play:** both players share one view and pass the device.
  - **Face-to-Face:** lay a tablet flat between you. Player 2's HUD is flipped to the top edge, and the net numbers face each player.
- **Optional ↺ Respawn Foul Balls toggle:** fouled balls return to the table, so every ball can be potted properly.
- Sound effects with a mute toggle. Works with mouse and touch on desktop, tablet and phone.

## Rules
### Shooting
1. On your turn, shoot **any ball** still on the table. That ball is the **striker**.
2. **Indirect pots only:** the striker can't be potted directly. Balls it knocks in, directly or through a chain reaction, are scored.
3. **Wall-first shots are legal:** the striker may bounce off walls before hitting another ball.
4. **Illegal pot:** if the striker drops in before touching any other ball, it's a foul.
5. **Striker rebound:** if the striker hits another ball first and *then* drops in, it is scored normally, like any other ball.
6. **Final ball:** when only one ball is left, you may shoot it directly, but it must **bounce off at least one wall** before dropping. Otherwise it's a foul.

### Scoring
| Event | Score |
| :--- | :--- |
| Ball **N** into net **N** | **+N** |
| **O** into any odd net (1, 3, 5, 7) | **+net number** |
| **E** into any even net (2, 4, 6, 8) | **+net number** |
| Any ball into a wrong net **M** | **−⌈M/2⌉** |
| Illegal pot into net **M** | **−⌈M/2⌉** |

- The score never goes below **0**.
- The maximum score is **51** (1+2+…+8, plus 7 for O and 8 for E).
- The game ends when all 10 balls are netted.

### Optional: ↺ Respawn Foul Balls
Turn this on from the main menu (it's off by default).
- A fouled ball still costs the penalty and still ends a two-player turn, but it returns to the table once all balls stop.
- **1** foul ball goes to the **centre**. **2** go **either side of the centre**. **3 or more** form a **circle around the centre**. If a spot is taken, the ball goes to the nearest free spot.
- The game ends only when **all 10 balls are potted legally**.
- Single Player keeps a separate leaderboard for Respawn runs.

### Single Player
The timer starts on your first shot and stops when the last ball drops. Runs are ranked by **higher score**, then **faster time**.

### Two Players
- You **keep shooting** while you legally pot at least one ball with **no penalty** on that shot.
- Your turn **passes** if you pot nothing, or if you commit any foul, even if you also potted a ball legally on the same shot.
- The higher score wins. Tie-breakers: fewer penalties, then more legal pots.

---

Design: [Game Design Document](octapool_game_design_document.md) · Technical notes: [work-process.md](work-process.md)
