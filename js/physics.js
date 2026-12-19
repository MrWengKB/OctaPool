// OctaPool — 2D physics solver, rules/scoring, respawn formations, and aim raycast
import {
  DEG, BALL_R, POCKET_GAP, CAPTURE_R, WALL_E, BALL_E, LIN_DAMP,
  ROLL_DECEL, SLOW_SPEED, SLOW_DECEL, MAX_SPEED, MAX_DRAG, MIN_DRAG,
  APOTHEM, pockets, walls, edgeNormals, closestOnSeg, validPocketFor, shuffle
} from './config.js';
import { S, view, remaining, pendingRespawns, startTimer, stopTimer, toast } from './state.js';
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
  if (sh && b === sh.striker) sh.wallHits++;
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

  // multi-pass collision relaxation (reduces overlap & improves multi-ball clusters)
  const minD = 2 * BALL_R, minD2 = minD * minD;
  const wallR2 = BALL_R * BALL_R;
  for (let iter = 0; iter < 3; iter++) {
    let any = false;
    // ball-ball collisions
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j];
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= minD2) continue;
        any = true;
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
        if (d2 >= wallR2 || d2 === 0) continue;
        any = true;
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
    if (!any) break;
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
  const direct = !!(sh && b === sh.striker && !sh.hitBall);
  const match = validPocketFor(b.id, n);
  const who = sh ? sh.player : S.cur;
  const pl = S.players[who];
  if (pl.combo === undefined) pl.combo = 0;
  if (pl.maxCombo === undefined) pl.maxCombo = 0;

  let delta, valid = false, note = '';
  const pen = -Math.ceil(n / 2);
  if (!match) {
    delta = pen;
    note = b.id === 'O' ? 'O needs odd net' : b.id === 'E' ? 'E needs even net' : 'Wrong net';
    pl.combo = 0;
  } else {
    valid = true;
    const base = direct ? Math.ceil(n / 2) : n;
    pl.combo++;
    if (pl.combo > pl.maxCombo) pl.maxCombo = pl.combo;
    const bonus = pl.combo - 1;
    delta = base + bonus;
    const parts = [];
    if (direct) parts.push('Direct');
    if (b.id === 'O') parts.push('Odd');
    else if (b.id === 'E') parts.push('Even');
    if (bonus > 0) parts.push(`${pl.combo}× combo +${bonus}`);
    note = parts.join(' · ');
  }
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
  if (remaining() === 0 && !pendingRespawns() && !S.tDone) stopTimer();
  hooks.onHUD();
}

export function shoot(b, vx, vy) {
  startTimer();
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
  if (sh) {
    const pl = S.players[sh.player];
    // No-contact penalty: striker touched no other ball, no wall, and no net
    if (!sh.hitBall && sh.wallHits === 0 && sh.legalPots === 0 && sh.penalties === 0) {
      const b = sh.striker;
      const pen = typeof b.id === 'number' ? -Math.ceil(b.id / 2) : -4;
      pl.score = Math.max(0, pl.score + pen);
      pl.penalties++;
      sh.penalties++;
      S.floaters.push({
        x: b.x, y: b.y - 18,
        text: '−' + Math.abs(pen), sub: 'No contact',
        color: '#ff6b6b', t: 0, life: 1.8,
        rot: S.mode === 'face' && sh.player === 1 ? Math.PI : 0
      });
      snd('bad');
    }
    if (sh.legalPots === 0 || sh.penalties > 0) pl.combo = 0;
  }
  if (S.respawn) respawnFouls();
  if (remaining() === 0) { hooks.onEnd(); return; }
  if (S.mode !== 'single' && sh) {
    if (sh.legalPots > 0 && sh.penalties === 0) toast('Clean pot — shoot again!', S.cur);
    else { S.cur = 1 - S.cur; toast(`Player ${S.cur + 1}'s turn`, S.cur); }
  }
  hooks.onHUD();
}

// ---- analytic aim prediction ----
function rayCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = cx - ox, fy = cy - oy;
  const proj = fx * dx + fy * dy;
  if (proj <= 0) return -1;
  const d2 = fx * fx + fy * fy - proj * proj;
  const r2 = r * r;
  if (d2 >= r2) return -1;
  const t = proj - Math.sqrt(r2 - d2);
  return t >= 0 ? t : -1;
}

export function predict(b, dx, dy) {
  const ox = b.x, oy = b.y;
  let bestT = 1200;
  let best = null;

  // 1. other balls (swept circle of radius 2*BALL_R)
  for (const o of S.balls) {
    if (!o.on || o === b) continue;
    const t = rayCircle(ox, oy, dx, dy, o.x, o.y, 2 * BALL_R);
    if (t >= 0 && t < bestT) {
      bestT = t;
      best = { type: 'ball', x: ox + dx * t, y: oy + dy * t, o };
    }
  }

  // 2. pockets (capture circle)
  for (const p of pockets) {
    const t = rayCircle(ox, oy, dx, dy, p.x, p.y, CAPTURE_R);
    if (t >= 0 && t < bestT) {
      bestT = t;
      best = { type: 'pocket', x: ox + dx * t, y: oy + dy * t, p };
    }
  }

  // 3. walls (capsule: two offset segments + two rounded jaw end-caps)
  for (const w of walls) {
    const ex = w.bx - w.ax, ey = w.by - w.ay;
    const len = Math.hypot(ex, ey);
    const tx = ex / len, ty = ey / len;
    // test both side normals of the segment
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      const nx = -ty * sgn, ny = tx * sgn;
      const dn = dx * nx + dy * ny;
      if (dn >= -1e-9) continue;
      const dist = (ox - w.ax) * nx + (oy - w.ay) * ny;
      const t = (BALL_R - dist) / dn;
      if (t >= 0 && t < bestT) {
        const hx = ox + dx * t, hy = oy + dy * t;
        const s = (hx - w.ax) * tx + (hy - w.ay) * ty;
        if (s >= 0 && s <= len) {
          bestT = t;
          best = { type: 'wall', x: hx, y: hy, nx, ny };
        }
      }
    }
    // rounded jaw endpoints
    for (const [cx, cy] of [[w.ax, w.ay], [w.bx, w.by]]) {
      const t = rayCircle(ox, oy, dx, dy, cx, cy, BALL_R);
      if (t >= 0 && t < bestT) {
        const hx = ox + dx * t, hy = oy + dy * t;
        const nd = Math.hypot(hx - cx, hy - cy) || 1;
        bestT = t;
        best = { type: 'wall', x: hx, y: hy, nx: (hx - cx) / nd, ny: (hy - cy) / nd };
      }
    }
  }

  return best;
}

function edgeDragLimit(bx, by, ux, uy) {
  if (!view.w || !view.h || !view.scale) return MAX_DRAG;
  const pad = 16;
  const minX = -view.cx / view.scale + pad;
  const maxX = (view.w - view.cx) / view.scale - pad;
  const minY = -view.cy / view.scale + pad;
  const maxY = (view.h - view.cy) / view.scale - pad;
  let avail = MAX_DRAG;
  if (ux > 1e-6) avail = Math.min(avail, (maxX - bx) / ux);
  else if (ux < -1e-6) avail = Math.min(avail, (minX - bx) / ux);
  if (uy > 1e-6) avail = Math.min(avail, (maxY - by) / uy);
  else if (uy < -1e-6) avail = Math.min(avail, (minY - by) / uy);
  return Math.max(BALL_R * 2.2, Math.min(MAX_DRAG, avail));
}

export function aimVector() {
  const a = S.aim;
  if (!a) return null;
  const dx = a.ball.x - a.px, dy = a.ball.y - a.py, len = Math.hypot(dx, dy);
  if (len < MIN_DRAG) return { len, power: 0, effMaxDrag: MAX_DRAG };
  const ndx = dx / len, ndy = dy / len;
  const effMaxDrag = edgeDragLimit(a.ball.x, a.ball.y, -ndx, -ndy);
  const power = Math.min(len, effMaxDrag) / effMaxDrag;
  return { dx: ndx, dy: ndy, len, power, effMaxDrag };
}
