// OctaPool — Node unit tests for rules, scoring, respawn, timer, analytic aim, and collisions
import test from 'node:test';
import assert from 'node:assert/strict';

import { BALL_R, MAX_DRAG, PHYS_DT, pockets, APOTHEM } from '../js/config.js';
import { S, view, remaining, startTimer, pauseTimer, stopTimer, resetTimer, curTime } from '../js/state.js';
import { setPhysicsHooks, rack, physicsStep, potBall, shoot, resolveTurn, predict, aimVector } from '../js/physics.js';

function resetGame({ mode = 'single', respawn = false, balls = null } = {}) {
  S.mode = mode;
  S.phase = 'ready';
  S.inGame = true;
  S.respawn = respawn;
  S.cur = 0;
  S.shots = 0;
  resetTimer();
  S.shot = null;
  S.aim = null;
  S.floaters = [];
  S.toasts = [];
  S.impacts = [];
  S.players = Array.from({ length: mode === 'single' ? 1 : 2 }, () => ({
    score: 0, penalties: 0, legalPots: 0, shots: 0, combo: 0, maxCombo: 0
  }));
  S.balls = balls || rack();
  setPhysicsHooks({ onHUD: () => {}, onEnd: () => {} });
}

const mkBall = (id, x, y) => ({ id, x, y, vx: 0, vy: 0, on: true, fall: null });

test('rack produces 10 non-overlapping balls inside the octagon', () => {
  const balls = rack();
  assert.equal(balls.length, 10);
  for (let i = 0; i < balls.length; i++) {
    assert.ok(Math.hypot(balls[i].x, balls[i].y) < APOTHEM - BALL_R);
    for (let j = i + 1; j < balls.length; j++) {
      const d = Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y);
      assert.ok(d >= 2 * BALL_R - 0.01, `overlap between ${balls[i].id} and ${balls[j].id}: ${d}`);
    }
  }
});

test('scoring: indirect pot full score, combo bonus, and wrong-net penalty', () => {
  const b3 = mkBall(3, 0, 0);
  const b5 = mkBall(5, 100, 0);
  const bO = mkBall('O', -100, 0);
  const bE = mkBall('E', 0, 100);
  resetGame({ balls: [b3, b5, bO, bE] });

  shoot(b3, 100, 0);
  // 1st score: non-striker 5 into net 5 => +5 (+0 combo) = 5
  potBall(b5, pockets[4]);
  assert.equal(S.players[0].score, 5);
  assert.equal(S.players[0].combo, 1);
  assert.equal(S.players[0].legalPots, 1);

  // 2nd consecutive score: wildcard O into odd net 7 => +7 +1 combo = +8 (total 13)
  potBall(bO, pockets[6]);
  assert.equal(S.players[0].score, 13);
  assert.equal(S.players[0].combo, 2);
  assert.equal(S.players[0].legalPots, 2);

  // Wrong net: wildcard E into odd net 3 => penalty -ceil(3/2) = -2 (total 11), combo resets to 0
  potBall(bE, pockets[2]);
  assert.equal(S.players[0].score, 11);
  assert.equal(S.players[0].combo, 0);
  assert.equal(S.players[0].maxCombo, 2);
  assert.equal(S.players[0].penalties, 1);
});

test('direct pot scores half rounded up; striker rebound scores full', () => {
  const b5 = mkBall(5, 0, 0);
  const b6 = mkBall(6, 100, 0);
  const b2 = mkBall(2, -100, 0);
  resetGame({ balls: [b5, b6, b2] });

  // Direct pot ball 5 into net 5 => +ceil(5/2) = +3 (legal, 1-combo)
  shoot(b5, 100, 0);
  potBall(b5, pockets[4]);
  assert.equal(S.players[0].score, 3);
  assert.equal(S.players[0].penalties, 0);
  assert.equal(S.players[0].combo, 1);
  resolveTurn();

  // Direct pot ball 6 into net 6 immediately after => +ceil(6/2) + 1 (2-combo) = +4 (total 7)
  shoot(b6, 100, 0);
  potBall(b6, pockets[5]);
  assert.equal(S.players[0].score, 7);
  assert.equal(S.players[0].combo, 2);
  resolveTurn();

  // Striker rebound: shoot ball 2, hits another ball first, drops into net 2 => full +2 + 2 (3-combo) = +4 (total 11)
  const b2b = mkBall(2, 0, 0);
  const b4b = mkBall(4, 100, 0);
  S.balls = [b2b, b4b];
  shoot(b2b, 100, 0);
  S.shot.hitBall = true;
  potBall(b2b, pockets[1]);
  assert.equal(S.players[0].score, 11);
  assert.equal(S.players[0].combo, 3);
  assert.equal(S.players[0].maxCombo, 3);
});

test('final ball direct pot is legal (no wall bounce required) and wrong net is only foul', () => {
  const b7 = mkBall(7, 0, 0);
  resetGame({ balls: [b7] });

  // Direct pot final ball 7 into net 7 without wall hit => legal +ceil(7/2) = +4
  shoot(b7, 100, 0);
  potBall(b7, pockets[6]);
  assert.equal(S.players[0].score, 4);
  assert.equal(S.players[0].legalPots, 1);
  assert.equal(S.players[0].penalties, 0);

  // Wrong net on final ball => foul -ceil(8/2) = -4
  const b7b = mkBall(7, 0, 0);
  resetGame({ balls: [b7b] });
  S.players[0].score = 10;
  shoot(b7b, 100, 0);
  potBall(b7b, pockets[7]);
  assert.equal(S.players[0].score, 6);
  assert.equal(S.players[0].penalties, 1);
});

test('combo resets on dry shot (miss) and carries over on consecutive scoring shots', () => {
  const b1 = mkBall(1, 0, 0);
  const b2 = mkBall(2, 100, 0);
  const b4 = mkBall(4, -100, 0);
  const b8 = mkBall(8, 0, 100);
  resetGame({ balls: [b1, b2, b4, b8] });

  // Shot 1: direct pot 1 into net 1 => +1 (combo 1)
  shoot(b1, 100, 0);
  potBall(b1, pockets[0]);
  resolveTurn();
  assert.equal(S.players[0].combo, 1);

  // Shot 2: dry miss that touches a wall (no pots, no no-contact foul) => combo resets to 0
  shoot(b2, 10, 0);
  S.shot.wallHits = 1;
  resolveTurn();
  assert.equal(S.players[0].combo, 0);
  assert.equal(S.players[0].score, 1);

  // Shot 3: direct pot 4 into net 4 => +2 (+0 bonus since combo reset) => total 3
  shoot(b4, 100, 0);
  potBall(b4, pockets[3]);
  resolveTurn();
  assert.equal(S.players[0].score, 3);
  assert.equal(S.players[0].combo, 1);
});

test('no-contact penalty deducts ceil(N/2) for numbered balls and -4 for O/E', () => {
  const b5 = mkBall(5, 0, 0);
  const b4 = mkBall(4, 100, 0);
  const bO = mkBall('O', -100, 0);
  const bE = mkBall('E', 0, 100);
  resetGame({ balls: [b5, b4, bO, bE] });
  S.players[0].score = 20;

  // Ball 5 touches nothing => -ceil(5/2) = -3 (score 17)
  shoot(b5, 10, 0);
  resolveTurn();
  assert.equal(S.players[0].score, 17);
  assert.equal(S.players[0].penalties, 1);

  // Ball 4 touches nothing => -ceil(4/2) = -2 (score 15)
  shoot(b4, 10, 0);
  resolveTurn();
  assert.equal(S.players[0].score, 15);
  assert.equal(S.players[0].penalties, 2);

  // Ball O touches nothing => -4 (score 11)
  shoot(bO, 10, 0);
  resolveTurn();
  assert.equal(S.players[0].score, 11);
  assert.equal(S.players[0].penalties, 3);

  // Ball E touches nothing => -4 (score 7)
  shoot(bE, 10, 0);
  resolveTurn();
  assert.equal(S.players[0].score, 7);
  assert.equal(S.players[0].penalties, 4);

  // Touching a wall or another ball avoids the no-contact penalty
  shoot(b5, 10, 0);
  S.shot.wallHits = 1;
  resolveTurn();
  assert.equal(S.players[0].score, 7);
  assert.equal(S.players[0].penalties, 4);

  shoot(b5, 10, 0);
  S.shot.hitBall = true;
  resolveTurn();
  assert.equal(S.players[0].score, 7);
  assert.equal(S.players[0].penalties, 4);
});

test('two-player turn switching: keep turn on clean pot, switch on miss or wrong-net foul', () => {
  const b1 = mkBall(1, 0, 0);
  const b2 = mkBall(2, 100, 0);
  const b3 = mkBall(3, -100, 0);
  const b4 = mkBall(4, 0, 100);
  resetGame({ mode: 'pass', balls: [b1, b2, b3, b4] });

  // Clean pot => P1 keeps turn and combo
  shoot(b1, 100, 0);
  potBall(b2, pockets[1]);
  resolveTurn();
  assert.equal(S.cur, 0);
  assert.equal(S.players[0].combo, 1);

  // Miss => switches to P2 and P1 combo resets
  shoot(b1, 10, 0);
  resolveTurn();
  assert.equal(S.cur, 1);
  assert.equal(S.players[0].combo, 0);

  // Clean pot + wrong-net foul in same shot => switches back to P1 and P2 combo resets
  shoot(b1, 100, 0);
  potBall(b3, pockets[2]); // legal +3
  potBall(b1, pockets[7]); // wrong net foul (ball 1 in net 8)
  resolveTurn();
  assert.equal(S.cur, 0);
  assert.equal(S.players[1].combo, 0);
});

test('respawn foul balls: fouled balls return without overlapping resting balls', () => {
  const blocker = mkBall(4, 0, 0);
  const b1 = mkBall(1, 120, 0);
  const b2 = mkBall(2, -120, 0);
  const b3 = mkBall(3, 0, 120);
  resetGame({ respawn: true, balls: [blocker, b1, b2, b3] });

  shoot(b1, 100, 0);
  potBall(b2, pockets[0]); // wrong net -> respawns
  potBall(b3, pockets[0]); // wrong net -> respawns
  assert.equal(remaining(), 2);

  let ended = false;
  setPhysicsHooks({ onHUD: () => {}, onEnd: () => { ended = true; } });
  resolveTurn();

  assert.equal(ended, false);
  assert.equal(remaining(), 4);
  // Check no overlap with resting blocker or with each other
  const active = S.balls.filter(b => b.on);
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const d = Math.hypot(active[i].x - active[j].x, active[i].y - active[j].y);
      assert.ok(d >= 2 * BALL_R, `respawn overlap: ${d}`);
    }
  }
});

test('pauseable timer stops accumulating while paused', async () => {
  resetGame();
  assert.equal(curTime(), 0);
  startTimer();
  await new Promise(r => setTimeout(r, 35));
  pauseTimer();
  const pausedAt = curTime();
  assert.ok(pausedAt >= 25);
  await new Promise(r => setTimeout(r, 40));
  assert.equal(curTime(), pausedAt);
  stopTimer();
  startTimer(); // cannot restart once stopped
  assert.equal(curTime(), pausedAt);
});

test('analytic predict hits ball, pocket, and wall accurately', () => {
  const striker = mkBall(1, 0, 0);
  const target = mkBall(2, 160, 0);
  resetGame({ balls: [striker, target] });

  // Shoot right into target at x=160 -> exact contact center at x = 160 - 2*BALL_R
  const hitBall = predict(striker, 1, 0);
  assert.equal(hitBall.type, 'ball');
  assert.equal(hitBall.o, target);
  assert.ok(Math.abs(hitBall.x - (160 - 2 * BALL_R)) < 1e-6);
  assert.ok(Math.abs(hitBall.y) < 1e-6);

  // Shoot straight up into flat top wall -> contact at y = -(APOTHEM - BALL_R)
  const hitWall = predict(striker, 0, -1);
  assert.equal(hitWall.type, 'wall');
  assert.ok(Math.abs(hitWall.y - -(APOTHEM - BALL_R)) < 1e-6);
  assert.ok(Math.abs(hitWall.nx) < 1e-6 && Math.abs(hitWall.ny - 1) < 1e-6);

  // Shoot straight at pocket 1
  const p = pockets[0];
  const hitPocket = predict(striker, p.ux, p.uy);
  assert.equal(hitPocket.type, 'pocket');
  assert.equal(hitPocket.p, p);
});

test('edge-drag assist scales effective max drag near screen edge', () => {
  // Portrait viewport: horizontal edges are tight at +/-508
  view.w = 400; view.h = 600; view.scale = 400 / 1016; view.cx = 200; view.cy = 300;
  const edgeBall = mkBall(1, 340, 0);
  resetGame({ balls: [edgeBall] });

  // Pull straight right toward right screen edge (~152 logical units available < MAX_DRAG 190)
  S.aim = { ball: edgeBall, px: 470, py: 0, id: 1 };
  const v = aimVector();
  assert.ok(v.effMaxDrag < MAX_DRAG, `expected effMaxDrag < ${MAX_DRAG}, got ${v.effMaxDrag}`);
  assert.ok(v.power > 130 / MAX_DRAG, 'power should be boosted near screen edge');

  // Reset view
  view.w = 0; view.h = 0;
});

test('multi-pass collision relaxation keeps tight 3-ball cluster non-overlapping', () => {
  const b1 = mkBall(1, -2 * BALL_R - 4, 0);
  const b2 = mkBall(2, 0, 0);
  const b3 = mkBall(3, 2 * BALL_R + 0.5, 0);
  resetGame({ balls: [b1, b2, b3] });
  b1.vx = 1200;

  for (let i = 0; i < 12; i++) physicsStep(PHYS_DT);

  assert.ok(b3.vx > 500, 'momentum should transfer cleanly through b2 to b3');
  const active = S.balls.filter(b => b.on);
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const d = Math.hypot(active[i].x - active[j].x, active[i].y - active[j].y);
      assert.ok(d >= 2 * BALL_R - 0.5, `excessive overlap: ${d}`);
    }
  }
});
