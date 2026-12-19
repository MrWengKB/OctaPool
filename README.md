# OctaPool
A new type of pool! Cue-less billiards on a polished wooden octagon with eight numbered nets.

**Play:** https://octapool.mrwengkb.com

- Shoot **any** ball (press, drag back, release) — only balls it knocks in score.
- Ball `N` → net `N` = **+N**; `O` in odd nets / `E` in even nets = **+net #**.
- Wrong net or a direct striker pot = **−⌈M/2⌉**. The final ball must bank off a wall.
- Single player time & score attack (local personal bests), or two players: Pass-and-Play or Face-to-Face.

Pure HTML5 Canvas + vanilla JS, custom 2D physics (fixed 480 Hz sub-stepping). See [the GDD](octapool_game_design_document.md).
