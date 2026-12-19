// OctaPool — 2D physics solver, rules/scoring, respawn formations, and aim raycast
import {
  DEG, BALL_R, POCKET_GAP, CAPTURE_R, WALL_E, BALL_E, LIN_DAMP,
  ROLL_DECEL, SLOW_SPEED, SLOW_DECEL, MAX_SPEED, MAX_DRAG, MIN_DRAG,
  APOTHEM, pockets, walls, edgeNormals, closestOnSeg, shuffle
} from './config.js';
import { S, remaining, pendingRespawns, toast } from './state.js';
import { snd } from './audio.js';

let hooks = { onHUD: () => {}, onEnd: () => {} };
export function setPhysicsHooks(h) { hooks = { ...hooks, ...h }; }

export function rack() {
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
  const wild = shuffle(['O', 'E']);
  const balls = [];
  const mk = (id, x, y) => ({ id, x, y, vx: 0, vy: 0, on: true, fall: null });
  balls.push(mk(wild[0], -BALL_R * 1.03, 0));
  balls.push(mk(wild[1], BALL_R * 1.03, 0));
  const ringR = BALL_R * 3.18;
  for (let i = 0; i < 8; i++) {
    const a = i * 45 * DEG;
    balls.push(mk(nums[i], Math.cos(a) * ringR, Math.sin(a) * ringR));
  }
  return balls;
}

function onBallHit(a, b, speed) {
  const sh = S.shot;
  if (sh && (a === sh.striker || b === sh.striker)) sh.hitBall = true;
  if (speed > 90 && S.impacts.length < 24) {
    S.impacts.push({
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      r0: 4, r1: 14 + Math.min(20, speed / 35),
      color: '255,248,225', t: 0, life: 0.24
    });
  }
  snd('ball', speed / 700);
}

function onWallHit(b, speed, cx, cy) {
  const sh = S.shot;
  if (sh && b === sh.striker && speed > 2) sh.wallHits++;
  if (speed > 100 && S.impacts.length < 24) {
    S.impacts.push({
      x: cx, y: cy,
      r0: 4, r1: 12 + Math.min(18, speed / 40),
      color: '255,212,140', t: 0, life: 0.26
    });
  }
  snd('wall', speed / 900);
}

export function physicsStep(dt) {
  const bs = S.balls.filter(b => b.on);
  for (const b of bs) { b.x += b.vx * dt; b.y += b.vy * dt; }

  // ball-ball collisions
  const minD = 2 * BALL_R, minD2 = minD * minD;
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i];
    for (let j = i + 1; j < bs.length; j++) {
      const b = bs[j];
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 >= minD2) continue;
      const d = Math.sqrt(d2) || 1e-6;
      const nx = d2 ? dx / d : 1, ny = d2 ? dy / d : 0;
      const overlap = (minD - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const jImp = -(1 + BALL_E) * rv / 2;
        a.vx -= jImp * nx; a.vy -= jImp * ny;
        b.vx += jImp * nx; b.vy += jImp * ny;
        onBallHit(a, b, -rv);
      }
    }
  }

  // walls (segments with rounded jaw ends)
  for (const b of bs) {
    for (const w of walls) {
      const c = closestOnSeg(w, b.x, b.y);
      const dx = b.x - c.x, dy = b.y - c.y, d2 = dx * dx + dy * dy;
      if (d2 >= BALL_R * BALL_R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      b.x += nx * (BALL_R - d); b.y += ny * (BALL_R - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + WALL_E) * vn * nx;
        b.vy -= (1 + WALL_E) * vn * ny;
        onWallHit(b, -vn, c.x, c.y);
      }
    }
  }

  // friction: low linear damping + light rolling friction, firmer at crawl speed
  for (const b of bs) {
    const s = Math.hypot(b.vx, b.vy);
    if (s === 0) continue;
    const dec = ROLL_DECEL + (s < SLOW_SPEED ? SLOW_DECEL : 0);
    const ns = s * (1 - LIN_DAMP * dt) - dec * dt;
    if (ns <= 0) { b.vx = b.vy = 0; } else { b.vx *= ns / s; b.vy *= ns / s; }
  }

  // pockets + escape safety net
  for (const b of bs) {
    if (!b.on) continue;
    let potted = false;
    for (const p of pockets) {
      if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < CAPTURE_R * CAPTURE_R) {
        potBall(b, p);
        potted = true;
        break;
      }
    }
    if (potted) continue;
    for (const n of edgeNormals) {
      if (b.x * n.x + b.y * n.y > APOTHEM + BALL_R * 1.6) {
        let best = pockets[0], bd = Infinity;
        for (const p of pockets) {
          const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
          if (d < bd) { bd = d; best = p; }
        }
        potBall(b, best);
        break;
      }
    }
  }
}

export function potBall(b, p) {
  b.on = false;
  b.fall = { p, x0: b.x, y0: b.y, t: 0 };
  b.vx = b.vy = 0;
  const sh = S.shot, n = p.n;
  let illegal = null;
  if (sh && b === sh.striker) {
    if (sh.startCount <= 1) { if (sh.wallHits < 1) illegal = 'No wall bounce!'; }
    else if (!sh.hitBall) illegal = 'Direct pot!';
  }
  let delta, valid = false, note = '';
  const pen = -Math.ceil(n / 2);
  if (illegal) { delta = pen; note = illegal; }
  else if (typeof b.id === 'number') {
    if (b.id === n) { delta = n; valid = true; } else { delta = pen; note = 'Wrong net'; }
  } else if (b.id === 'O') {
    if (n % 2 === 1) { delta = n; valid = true; note = 'Odd wildcard'; } else { delta = pen; note = 'O needs odd net'; }
  } else {
    if (n % 2 === 0) { delta = n; valid = true; note = 'Even wildcard'; } else { delta = pen; note = 'E needs even net'; }
  }
  const who = sh ? sh.player : S.cur;
  const pl = S.players[who];
  pl.score = Math.max(0, pl.score + delta);
  if (valid) { pl.legalPots++; if (sh) sh.legalPots++; } else { pl.penalties++; if (sh) sh.penalties++; }
  S.floaters.push({
    x: p.x - p.ux * 62, y: p.y - p.uy * 62,
    text: (delta > 0 ? '+' : '−') + Math.abs(delta), sub: note,
    color: valid ? '#7dffa0' : '#ff6b6b', t: 0, life: 1.8,
    rot: S.mode === 'face' && who === 1 ? Math.PI : 0
  });
  S.impacts.push({
    x: p.x, y: p.y, r0: POCKET_GAP * 0.7, r1: POCKET_GAP * 1.55,
    color: valid ? '125,255,160' : '255,107,107', t: 0, life: 0.45
  });
  snd('pocket');
  setTimeout(() => snd(valid ? 'good' : 'bad'), 120);
  if (!valid && S.respawn) {
    b.respawnPending = true;
    if (note) S.floaters[S.floaters.length - 1].sub = note + ' · respawns';
  }
  if (remaining() === 0 && !pendingRespawns() && !S.tEnd) S.tEnd = performance.now();
  hooks.onHUD();
}

export function shoot(b, vx, vy) {
  if (!S.tStart) S.tStart = performance.now();
  S.shots++;
  S.players[S.cur].shots++;
  S.shot = { striker: b, startCount: remaining(), hitBall: false, wallHits: 0, legalPots: 0, penalties: 0, player: S.cur };
  b.vx = vx; b.vy = vy;
  S.phase = 'moving';
  S.toasts = [];
  snd('shot', Math.hypot(vx, vy) / MAX_SPEED + 0.2);
  hooks.onHUD();
}

// ---- optional rule: Respawn Foul Balls ----
function spotFree(x, y) {
  if (Math.hypot(x, y) > APOTHEM - BALL_R * 2) return false;
  const m2 = (2 * BALL_R + 2) ** 2;
  return S.balls.every(o => !o.on || (o.x - x) ** 2 + (o.y - y) ** 2 >= m2);
}

function nearestFreeSpot(x, y) {
  if (spotFree(x, y)) return { x, y };
  for (let rad = 3; rad < APOTHEM; rad += 3) {
    const n = Math.max(24, Math.round(rad / 2));
    const a0 = Math.atan2(y, x);
    for (let k = 0; k < n; k++) {
      const a = a0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (2 * Math.PI / n);
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (spotFree(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}

function findRingFormation(n, baseR) {
  const step = (2 * Math.PI) / n;
  const baseAng = n === 2 ? Math.PI : -Math.PI / 2;
  const rotSteps = [0, 1, -1, 2, -2, 3, -3, 4];
  const maxR = Math.min(baseR + BALL_R * 5, APOTHEM - BALL_R * 2);
  for (let rad = baseR; rad <= maxR; rad += 4) {
    for (const rs of rotSteps) {
      const a0 = baseAng + (rs * step) / 8;
      const pts = [];
      let ok = true;
      for (let i = 0; i < n; i++) {
        const a = a0 + i * step;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        if (!spotFree(px, py)) { ok = false; break; }
        pts.push({ x: px, y: py });
      }
      if (ok) return pts;
    }
  }
  return null;
}

function respawnFouls() {
  const list = S.balls.filter(b => b.respawnPending);
  const n = list.length;
  if (!n) return;
  const gap = BALL_R * 1.15;
  const ringR = n <= 2 ? gap : gap / Math.sin(Math.PI / n);
  const ringPts = n >= 2 ? findRingFormation(n, ringR) : null;
  list.forEach((b, i) => {
    let p;
    if (ringPts) {
      p = ringPts[i];
    } else {
      let tx = 0, ty = 0;
      if (n === 2) tx = i === 0 ? -gap : gap;
      else if (n > 2) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; tx = Math.cos(a) * ringR; ty = Math.sin(a) * ringR; }
      p = nearestFreeSpot(tx, ty);
    }
    b.x = p.x; b.y = p.y; b.vx = b.vy = 0;
    b.on = true; b.fall = null; b.respawnPending = false; b.spawnT = 0;
  });
  snd('shot', 0.4);
  toast(n === 1 ? 'Foul ball respawned at centre' : `${n} foul balls respawned`, S.cur, 1.6, 40);
}

export function resolveTurn() {
  const sh = S.shot;
  S.shot = null;
  S.phase = 'ready';
  if (S.respawn) respawnFouls();
  if (remaining() === 0) { hooks.onEnd(); return; }
  if (S.mode !== 'single' && sh) {
    if (sh.legalPots > 0 && sh.penalties === 0) toast('Clean pot — shoot again!', S.cur);
    else { S.cur = 1 - S.cur; toast(`Player ${S.cur + 1}'s turn`, S.cur); }
  }
  if (remaining() === 1) toast('Final ball — bank it off a wall!', S.cur, 2.6, 60);
  hooks.onHUD();
}

// ---- aim prediction ----
export function predict(b, dx, dy) {
  const others = S.balls.filter(o => o.on && o !== b);
  const md2 = 4 * BALL_R * BALL_R, br2 = BALL_R * BALL_R, cr2 = CAPTURE_R * CAPTURE_R;
  for (let t = 0; t < 1200; t += 2) {
    const x = b.x + dx * t, y = b.y + dy * t;
    for (const o of others) if ((o.x - x) ** 2 + (o.y - y) ** 2 < md2) return { type: 'ball', x, y, o };
    for (const p of pockets) if ((p.x - x) ** 2 + (p.y - y) ** 2 < cr2) return { type: 'pocket', x, y, p };
    for (const w of walls) {
      const c = closestOnSeg(w, x, y);
      const d2 = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d2 < br2) { const d = Math.sqrt(d2) || 1; return { type: 'wall', x, y, nx: (x - c.x) / d, ny: (y - c.y) / d }; }
    }
  }
  return null;
}

export function aimVector() {
  const a = S.aim;
  if (!a) return null;
  const dx = a.ball.x - a.px, dy = a.ball.y - a.py, len = Math.hypot(dx, dy);
  if (len < MIN_DRAG) return { len, power: 0 };
  const power = Math.min(len, MAX_DRAG) / MAX_DRAG;
  return { dx: dx / len, dy: dy / len, len, power };
}
