# OctaPool
**A new type of pool!** Cue-less billiards on a polished wooden octagon with eight numbered nets.

🎱 **Play now:** https://octapool.mrwengkb.com

There is no cue ball. Shoot **any** ball on the table—pot it directly into its matching net for half points, or use caroms and chain reactions to pot balls indirectly for full points and build combos.

---

## Features
- **Octagonal wooden table:** eight equal rails and eight corner nets numbered 1–8 clockwise. The playing surface is polished, low-friction wood, so balls glide far and 2–3 wall bank shots really work.
- **10 balls:** numbered balls 1–8, plus two wildcards: **O** (Odd) and **E** (Even).
- **Slingshot aiming:** press any ball, drag back to set aim and power, release to shoot. A dashed line shows the path, a ghost ball marks the first impact, and the target ball's direction is previewed. Aiming directly at a pocket highlights **DIRECT +⌈N/2⌉** for a matching net or **FOUL** for a mismatched net.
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
2. **Direct pot (half points):** shooting the striker directly into its matching net (without hitting another ball) is legal and scores **+⌈N/2⌉** (half the net number, rounded up).
3. **Indirect pot (full points):** any ball knocked in by another ball—or the striker itself after bouncing off another ball (**striker rebound**)—scores the full **+N** when it enters a matching net.
4. **Only illegal pot — wrong net:** potting any ball into a mismatched net **M** incurs a **−⌈M/2⌉** penalty and resets your combo.
5. **No-contact penalty:** if the striker stops without touching any other ball, wall, or net, you lose **−⌈N/2⌉** (half the striker's number, rounded up), or **−4** for **O** / **E**.

### Scoring & Combos
| Event | Score |
| :--- | :--- |
| Indirect pot: Ball **N** into net **N** | **+N** |
| Indirect pot: **O** into any odd net (1, 3, 5, 7) | **+net number** |
| Indirect pot: **E** into any even net (2, 4, 6, 8) | **+net number** |
| Direct pot into matching net **N** (1–8, O, or E) | **+⌈N/2⌉** |
| **N-combo** (Nth consecutive legal pot) | **+(N−1)** bonus (2nd +1, 3rd +2, 4th +3…) |
| Wrong net **M** (only illegal pot) | **−⌈M/2⌉** (resets combo) |
| No-contact shot (touches no ball, wall, or net) | **−⌈N/2⌉** (or **−4** for **O** / **E**, resets combo) |

- Missing a shot (no legal pot) or committing a wrong-net foul resets your combo to **0**.
- The score never goes below **0**.
- The maximum score is **96** (51 base + 45 combo bonus for a 10-combo).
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
