'use strict';
/* OctaPool — cue-less billiards on a polished wooden octagon.
 * Vanilla JS + Canvas, custom 2D physics with fixed sub-stepping. */
(() => {
  // ---------------------------------------------------------------- constants
  const DEG = Math.PI / 180;
  const R = 400;                       // playing surface circumradius (logical units)
  const BALL_R = 21;
  const RAIL = 72;                     // rail thickness
  const POCKET_GAP = BALL_R * 1.72;    // wall truncation from vertex => pocket mouth
  const CAPTURE_R = BALL_R * 1.48;     // pocket capture radius
  const WALL_E = 0.91;                 // polished wood rail restitution
  const BALL_E = 0.96;                 // ball-ball restitution
  const LIN_DAMP = 0.42;               // very low linear damping (1/s)
  const ROLL_DECEL = 18;               // constant rolling friction (u/s^2)
  const SLOW_SPEED = 28, SLOW_DECEL = 60; // gentle final-roll friction
  const STOP_SPEED = 3.5;
  const PHYS_DT = 1 / 480;             // 8 sub-steps per 60 Hz frame
  const MAX_SPEED = 1480, MAX_DRAG = 185, MIN_DRAG = 14;
  const VIEW_HALF = 494;
  const APOTHEM = R * Math.cos(22.5 * DEG);
  const OUTER_R = R + RAIL / Math.cos(22.5 * DEG);
  const FALL_TIME = 0.28;

  const BALL_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 'O', 'E'];
  const BALL_COLOR = {
    1: '#f5c518', 2: '#1f55d6', 3: '#dc2b2b', 4: '#7330a3', 5: '#f78208',
    6: '#1a943e', 7: '#961e24', 8: '#1c1b1d', O: '#f7f0de', E: '#f7f0de'
  };
  const BALL_HI = {
    1: '#ffe66d', 2: '#5a8cff', 3: '#ff6b63', 4: '#ad6be0', 5: '#ffb65c',
    6: '#4fd175', 7: '#d44b52', 8: '#4c4b52', O: '#fffdf7', E: '#fffdf7'
  };
  const STRIPE = { O: '#e03e74', E: '#15a8b8' };
  const ODD_RING = '#f0558b', EVEN_RING = '#28cddc';

  // ---------------------------------------------------------------- geometry
  const verts = [], outerVerts = [], pockets = [], walls = [], edgeNormals = [];
  for (let k = 0; k < 8; k++) {
    const a = (-112.5 + 45 * k) * DEG;   // pocket 1 top-left, numbered clockwise
    const ux = Math.cos(a), uy = Math.sin(a);
    verts.push({ x: R * ux, y: R * uy });
    outerVerts.push({ x: OUTER_R * ux, y: OUTER_R * uy });
    pockets.push({ n: k + 1, x: R * ux, y: R * uy, ux, uy, a });
  }
  for (let k = 0; k < 8; k++) {
    const A = verts[k], B = verts[(k + 1) % 8];
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    const dx = (B.x - A.x) / len, dy = (B.y - A.y) / len;
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, ml = Math.hypot(mx, my);
    edgeNormals.push({ x: mx / ml, y: my / ml, ang: Math.atan2(dy, dx) });
    walls.push({
      ax: A.x + dx * POCKET_GAP, ay: A.y + dy * POCKET_GAP,
      bx: B.x - dx * POCKET_GAP, by: B.y - dy * POCKET_GAP
    });
  }
  function closestOnSeg(w, x, y) {
    const ex = w.bx - w.ax, ey = w.by - w.ay;
    let t = ((x - w.ax) * ex + (y - w.ay) * ey) / (ex * ex + ey * ey);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return { x: w.ax + ex * t, y: w.ay + ey * t };
  }

  // ---------------------------------------------------------------- state
  const S = {
    mode: null,          // 'single' | 'pass' | 'face'
    phase: 'menu',       // 'menu' | 'ready' | 'moving' | 'over'
    balls: [], players: [], cur: 0, shots: 0,
    tStart: 0, tEnd: 0, shot: null, aim: null,
    floaters: [], toasts: [], impacts: [], lastRank: -1,
    muted: localStorage.getItem('octapool.muted') === '1',
    respawnPref: localStorage.getItem('octapool.respawn') === '1', // menu toggle (persisted)
    respawn: false                                                 // locked in per game
  };
  const BESTS_KEY = 'octapool.bests.v1';
  const BESTS_KEY_RESPAWN = 'octapool.bests.respawn.v1';
  const bestsKey = respawn => (respawn ? BESTS_KEY_RESPAWN : BESTS_KEY);

  // ---------------------------------------------------------------- DOM / canvas
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');
  const hudTop = document.getElementById('hudTop');
  const hudBottom = document.getElementById('hudBottom');
  const overlay = document.getElementById('overlay');
  const view = { w: 0, h: 0, dpr: 1, scale: 1, cx: 0, cy: 0 };
  let tableCache = null, tableCacheKey = '';

  function resize() {
    const r = stage.getBoundingClientRect();
    view.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    view.w = r.width; view.h = r.height;
    canvas.width = Math.round(r.width * view.dpr);
    canvas.height = Math.round(r.height * view.dpr);
    view.scale = Math.max(0.1, Math.min(r.width, r.height) / (2 * VIEW_HALF));
    view.cx = r.width / 2; view.cy = r.height / 2;
    tableCacheKey = '';
  }
  window.addEventListener('resize', () => requestAnimationFrame(resize));
  if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(stage);

  // ---------------------------------------------------------------- utils
  function rng(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function fmtTime(ms) {
    const t = Math.max(0, ms) / 1000;
    const m = Math.floor(t / 60), s = t - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  }
  const remaining = () => S.balls.filter(b => b.on).length;
  const labelRot = () => (S.mode === 'face' && S.cur === 1 ? Math.PI : 0);
  function octPath(g, pts) {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
  }

  // ---------------------------------------------------------------- audio
  let actx = null;
  const lastSnd = {};
  function ensureAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function tone(type, f0, f1, vol, dur, delay = 0) {
    const now = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(f1, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    o.connect(g).connect(actx.destination);
    o.start(now); o.stop(now + dur + 0.02);
  }
  function snd(kind, intensity = 1) {
    if (S.muted || !actx) return;
    const now = actx.currentTime;
    if (lastSnd[kind] && now - lastSnd[kind] < 0.03) return;
    lastSnd[kind] = now;
    const v = Math.min(1, intensity);
    if (v < 0.03) return;
    switch (kind) {
      case 'ball': tone('sine', 2600, 1300, 0.28 * v, 0.06); break;
      case 'wall': tone('triangle', 340, 150, 0.32 * v, 0.1); break;
      case 'pocket': tone('sine', 240, 70, 0.4, 0.3); break;
      case 'good': tone('triangle', 880, 880, 0.18, 0.12); tone('triangle', 1320, 1320, 0.18, 0.2, 0.09); break;
      case 'bad': tone('sawtooth', 210, 110, 0.14, 0.28); break;
      case 'shot': tone('sine', 900, 500, 0.2 * v, 0.05); break;
    }
  }

  // ---------------------------------------------------------------- game setup
  function rack() {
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

  function startGame(mode) {
    S.mode = mode || S.mode;
    S.balls = rack();
    const np = S.mode === 'single' ? 1 : 2;
    S.players = Array.from({ length: np }, () => ({ score: 0, penalties: 0, legalPots: 0, shots: 0 }));
    S.cur = 0; S.shots = 0; S.tStart = 0; S.tEnd = 0;
    S.shot = null; S.aim = null; S.floaters = []; S.toasts = []; S.impacts = []; S.lastRank = -1;
    S.phase = 'ready';
    S.inGame = true;
    S.respawn = S.respawnPref;
    tableCacheKey = '';
    hideOverlay();
    renderHUD();
    requestAnimationFrame(resize);
    if (S.mode !== 'single') toast('Player 1 to shoot', 0);
  }

  // ---------------------------------------------------------------- physics
  function onBallHit(a, b, speed) {
    const sh = S.shot;
    if (sh && (a === sh.striker || b === sh.striker)) sh.hitBall = true;
    if (speed > 90 && S.impacts.length < 24) {
      S.impacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r0: 4, r1: 14 + Math.min(20, speed / 35), color: '255,248,225', t: 0, life: 0.24 });
    }
    snd('ball', speed / 700);
  }
  function onWallHit(b, speed, cx, cy) {
    const sh = S.shot;
    if (sh && b === sh.striker && speed > 2) sh.wallHits++;
    if (speed > 100 && S.impacts.length < 24) {
      S.impacts.push({ x: cx, y: cy, r0: 4, r1: 12 + Math.min(18, speed / 40), color: '255,212,140', t: 0, life: 0.26 });
    }
    snd('wall', speed / 900);
  }

  function physicsStep(dt) {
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
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < CAPTURE_R * CAPTURE_R) { potBall(b, p); potted = true; break; }
      }
      if (potted) continue;
      for (const n of edgeNormals) {
        if (b.x * n.x + b.y * n.y > APOTHEM + BALL_R * 1.6) {
          let best = pockets[0], bd = Infinity;
          for (const p of pockets) { const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2; if (d < bd) { bd = d; best = p; } }
          potBall(b, best);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- rules / scoring
  function potBall(b, p) {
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
    S.impacts.push({ x: p.x, y: p.y, r0: POCKET_GAP * 0.7, r1: POCKET_GAP * 1.55, color: valid ? '125,255,160' : '255,107,107', t: 0, life: 0.45 });
    snd('pocket');
    setTimeout(() => snd(valid ? 'good' : 'bad'), 120);
    if (!valid && S.respawn) { b.respawnPending = true; if (note) S.floaters[S.floaters.length - 1].sub = note + ' · respawns'; }
    if (remaining() === 0 && !pendingRespawns() && !S.tEnd) S.tEnd = performance.now();
    renderHUD();
  }

  function shoot(b, vx, vy) {
    if (!S.tStart) S.tStart = performance.now();
    S.shots++;
    S.players[S.cur].shots++;
    S.shot = { striker: b, startCount: remaining(), hitBall: false, wallHits: 0, legalPots: 0, penalties: 0, player: S.cur };
    b.vx = vx; b.vy = vy;
    S.phase = 'moving';
    S.toasts = [];
    snd('shot', Math.hypot(vx, vy) / MAX_SPEED + 0.2);
    renderHUD();
  }

  // ---- optional rule: Respawn Foul Balls ----
  const pendingRespawns = () => S.balls.some(b => b.respawnPending);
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
    // Try keeping the whole symmetric pair / circle intact around (0, 0),
    // rotating slightly or expanding radius to clear any resting balls near centre.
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
    // formation: 1 = centre, 2 = either side of centre, 3+ = circle around centre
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

  function resolveTurn() {
    const sh = S.shot;
    S.shot = null;
    S.phase = 'ready';
    if (S.respawn) respawnFouls();
    if (remaining() === 0) { endGame(); return; }
    if (S.mode !== 'single' && sh) {
      if (sh.legalPots > 0 && sh.penalties === 0) toast('Clean pot — shoot again!', S.cur);
      else { S.cur = 1 - S.cur; toast(`Player ${S.cur + 1}'s turn`, S.cur); }
    }
    if (remaining() === 1) toast('Final ball — bank it off a wall!', S.cur, 2.6, 60);
    renderHUD();
  }

  function endGame() {
    S.phase = 'over';
    renderHUD();
    setTimeout(showOver, 900);
  }

  // ---------------------------------------------------------------- bests
  function loadBests(respawn) {
    try { return JSON.parse(localStorage.getItem(bestsKey(respawn))) || []; } catch (e) { return []; }
  }
  function saveBest(entry, respawn) {
    const list = loadBests(respawn);
    list.push(entry);
    list.sort((a, b) => b.score - a.score || a.time - b.time);
    const top = list.slice(0, 10);
    localStorage.setItem(bestsKey(respawn), JSON.stringify(top));
    return top.indexOf(entry) === -1 ? -1 : top.findIndex(e => e.id === entry.id);
  }
  function bestsTable(highlightId, respawn) {
    const list = loadBests(respawn);
    if (!list.length) return '<p class="empty">No runs yet. Pot all 10 balls to set a record!</p>';
    return '<table class="bests"><tr><th>#</th><th>Score</th><th>Time</th><th>Shots</th><th>Date</th></tr>' +
      list.map((e, i) => `<tr class="${e.id === highlightId ? 'new' : ''}"><td>${i + 1}</td><td>${e.score}</td><td>${fmtTime(e.time)}</td><td>${e.shots}</td><td>${new Date(e.date).toLocaleDateString()}</td></tr>`).join('') +
      '</table>';
  }

  // ---------------------------------------------------------------- overlay
  function renderBestsPanel() {
    document.getElementById('bestsBody').innerHTML =
      '<h3 class="lbhead">Standard</h3>' + bestsTable(null, false) +
      '<h3 class="lbhead">Respawn Foul Balls</h3>' + bestsTable(null, true);
  }
  function renderRespawnToggle() {
    const t = document.getElementById('respawnToggle');
    if (!t) return;
    t.classList.toggle('on', S.respawnPref);
    t.querySelector('.state').textContent = S.respawnPref ? 'ON' : 'OFF';
  }
  function showPanel(id) {
    overlay.classList.remove('hidden');
    const rb = document.getElementById('resumeBtn');
    if (rb) rb.style.display = S.inGame && S.phase !== 'over' ? '' : 'none';
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('show', p.id === id));
  }
  function hideOverlay() { overlay.classList.add('hidden'); }
  let panelBack = 'pMenu';

  function showOver() {
    const body = document.getElementById('overBody');
    if (S.mode === 'single') {
      const p = S.players[0];
      const time = (S.tEnd || performance.now()) - S.tStart;
      const entry = { id: Date.now() + Math.random(), score: p.score, time, shots: S.shots, date: Date.now() };
      const rank = saveBest(entry, S.respawn);
      body.innerHTML = `<h2>Table Cleared!</h2>
        <div class="result">
          <div class="bigscore">${p.score}<span style="font-size:22px;color:var(--muted)"> / 51</span></div>
          ${rank >= 0 ? `<div><span class="badge">${rank === 0 ? '🏆 New personal best!' : 'Personal best #' + (rank + 1)}</span></div>` : ''}
          <div class="line"><span>Time</span><b>${fmtTime(time)}</b></div>
          <div class="line"><span>Shots</span><b>${S.shots}</b></div>
          <div class="line"><span>Legal pots</span><b>${p.legalPots}</b></div>
          <div class="line"><span>Penalties</span><b>${p.penalties}</b></div>
        </div>
        <h3 class="lbhead">${S.respawn ? 'Respawn Foul Balls' : 'Standard'} leaderboard</h3>
        ${bestsTable(entry.id, S.respawn)}`;
    } else {
      const [a, b] = S.players;
      let w = -1, why = '';
      if (a.score !== b.score) w = a.score > b.score ? 0 : 1;
      else if (a.penalties !== b.penalties) { w = a.penalties < b.penalties ? 0 : 1; why = 'Tie-break: fewer penalties'; }
      else if (a.legalPots !== b.legalPots) { w = a.legalPots > b.legalPots ? 0 : 1; why = 'Tie-break: more legal pots'; }
      body.innerHTML = `<h2>${w < 0 ? "It's a draw!" : `Player ${w + 1} wins!`}</h2>
        ${S.respawn ? '<div><span class="badge">↺ Respawn Foul Balls</span></div>' : ''}
        ${why ? `<div><span class="badge">${why}</span></div>` : ''}
        <div class="result">
          <div class="line"><span></span><b>P1 &nbsp;·&nbsp; P2</b></div>
          <div class="line"><span>Score</span><b>${a.score} &nbsp;·&nbsp; ${b.score}</b></div>
          <div class="line"><span>Legal pots</span><b>${a.legalPots} &nbsp;·&nbsp; ${b.legalPots}</b></div>
          <div class="line"><span>Penalties</span><b>${a.penalties} &nbsp;·&nbsp; ${b.penalties}</b></div>
          <div class="line"><span>Shots</span><b>${a.shots} &nbsp;·&nbsp; ${b.shots}</b></div>
        </div>`;
    }
    showPanel('pOver');
  }

  // ---------------------------------------------------------------- HUD
  function trackerHTML() {
    return '<div class="tracker">' + BALL_IDS.map(id => {
      const b = S.balls.find(x => x.id === id);
      const gone = !b || !b.on;
      const wild = typeof id === 'string';
      return `<span class="mini ${wild ? 'wild' : ''} ${gone ? 'gone' : ''}" style="--c:${BALL_COLOR[id]};${wild ? '--s:' + STRIPE[id] : ''}"><span>${id}</span></span>`;
    }).join('') + '</div>';
  }
  const SVG = {
    restart: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    volOn: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>'
  };
  const btnsHTML = () => `${S.respawn ? '<span class="modetag" title="Respawn Foul Balls is on">↺ Respawn</span>' : ''}<div class="btns"><button data-act="restart" title="Restart">${SVG.restart}</button><button data-act="menu" title="Menu">${SVG.menu}</button><button data-act="mute" title="Sound">${S.muted ? SVG.volOff : SVG.volOn}</button></div>`;
  function pbox(i, wide) {
    const p = S.players[i], active = S.cur === i && S.phase !== 'over';
    const status = S.phase === 'over' ? 'FINISHED' : active ? (S.phase === 'moving' ? 'SHOOTING…' : 'YOUR TURN') : 'WAITING';
    if (wide) {
      return `<div class="pbox wide ${active ? 'active' : ''}"><div><label>Player ${i + 1}</label><b>${p.score}</b></div><div><span class="status">${status}</span><small>${p.legalPots} pots · ${p.penalties} fouls</small></div></div>`;
    }
    return `<div class="pbox ${active ? 'active' : ''}"><label>Player ${i + 1}</label><b>${p.score}</b><small>${p.penalties} fouls</small></div>`;
  }
  function renderHUD() {
    if (!S.mode || S.phase === 'menu') { hudTop.innerHTML = ''; hudBottom.innerHTML = ''; hudTop.classList.remove('flip'); return; }
    if (S.mode === 'single') {
      hudTop.classList.remove('flip');
      hudTop.innerHTML = `<div class="stat"><label>Score</label><b>${S.players[0].score}</b></div>
        <div class="stat"><label>Time</label><b id="hTime">${fmtTime(curTime())}</b></div>
        <div class="stat"><label>Shots</label><b>${S.shots}</b></div>${trackerHTML()}${btnsHTML()}`;
      hudBottom.innerHTML = '';
    } else if (S.mode === 'pass') {
      hudTop.classList.remove('flip');
      hudTop.innerHTML = pbox(0) + trackerHTML() + pbox(1) + btnsHTML();
      hudBottom.innerHTML = '';
    } else {
      hudTop.classList.add('flip');
      hudTop.innerHTML = pbox(1, true) + trackerHTML() + btnsHTML();
      hudBottom.innerHTML = pbox(0, true) + trackerHTML() + btnsHTML();
    }
  }
  const curTime = () => (S.tStart ? (S.tEnd || performance.now()) - S.tStart : 0);

  // ---------------------------------------------------------------- toasts / floaters
  function toast(text, player = 0, life = 1.8, dy = 0) {
    S.toasts.push({ text, t: 0, life, dy, rot: S.mode === 'face' && player === 1 ? Math.PI : 0 });
  }

  // ---------------------------------------------------------------- table rendering (cached)
  function paintWood(g, x0, y0, w, h, base, line, rand, lines) {
    g.fillStyle = base;
    g.fillRect(x0, y0, w, h);
    for (let i = 0; i < lines / 6; i++) {
      g.fillStyle = `rgba(${line},${0.025 + rand() * 0.06})`;
      g.fillRect(x0, y0 + rand() * h, w, 6 + rand() * 36);
    }
    for (let i = 0; i < lines; i++) {
      const y = y0 + rand() * h, amp = 1.5 + rand() * 7, f = 0.004 + rand() * 0.012, ph = rand() * 6.28;
      g.strokeStyle = `rgba(${line},${0.05 + rand() * 0.17})`;
      g.lineWidth = 0.4 + rand() * 1.5;
      g.beginPath();
      for (let x = x0; x <= x0 + w; x += 8) {
        const yy = y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.3 + ph * 2) * amp * 0.3;
        if (x === x0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
  }

  function buildTable() {
    const px = view.scale * view.dpr;
    const size = Math.ceil(2 * VIEW_HALF * px);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.setTransform(px, 0, 0, px, size / 2, size / 2);
    const rand = rng(8);

    // deep ambient drop shadow under the whole table
    g.save();
    g.shadowColor = 'rgba(0,0,0,.78)'; g.shadowBlur = 46 * px; g.shadowOffsetY = 16 * px;
    octPath(g, outerVerts); g.fillStyle = '#2d1508'; g.fill();
    g.restore();

    // rails: rich walnut grain running along each rail + sculpted bevel
    for (let k = 0; k < 8; k++) {
      const A = verts[k], B = verts[(k + 1) % 8], OA = outerVerts[k], OB = outerVerts[(k + 1) % 8];
      const n = edgeNormals[k];
      g.save();
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(OB.x, OB.y); g.lineTo(OA.x, OA.y); g.closePath();
      g.clip();
      g.save();
      g.rotate(n.ang);
      paintWood(g, -440, -520, 880, 1040, '#5a2c14', '22,8,2', rand, 180);
      g.restore();
      const ix = n.x * APOTHEM, iy = n.y * APOTHEM;
      const grad = g.createLinearGradient(ix, iy, ix + n.x * RAIL, iy + n.y * RAIL);
      grad.addColorStop(0, 'rgba(255,228,185,.34)');
      grad.addColorStop(0.14, 'rgba(255,220,170,.08)');
      grad.addColorStop(0.5, 'rgba(255,215,165,.12)');
      grad.addColorStop(0.84, 'rgba(0,0,0,.16)');
      grad.addColorStop(1, 'rgba(0,0,0,.52)');
      g.fillStyle = grad; g.fillRect(-520, -520, 1040, 1040);
      g.restore();
      // mitre joint seam
      g.strokeStyle = 'rgba(15,6,1,.65)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(OA.x, OA.y); g.stroke();
      // brass-rimmed mother-of-pearl sight diamonds
      for (const t of [0.3, 0.5, 0.7]) {
        const dx = A.x + (B.x - A.x) * t + n.x * RAIL * 0.5, dy = A.y + (B.y - A.y) * t + n.y * RAIL * 0.5;
        g.save(); g.translate(dx, dy); g.rotate(n.ang);
        g.beginPath(); g.moveTo(-6, 0); g.lineTo(0, -3.2); g.lineTo(6, 0); g.lineTo(0, 3.2); g.closePath();
        const dg = g.createLinearGradient(-6, -3, 6, 3);
        dg.addColorStop(0, '#fffaf0'); dg.addColorStop(0.5, '#e8d4ad'); dg.addColorStop(1, '#b69462');
        g.fillStyle = dg; g.fill();
        g.strokeStyle = 'rgba(40,18,4,.5)'; g.lineWidth = 0.7; g.stroke();
        g.restore();
      }
    }
    // outer bevel trim
    octPath(g, outerVerts);
    g.strokeStyle = 'rgba(255,218,162,.28)'; g.lineWidth = 2.2; g.stroke();

    // playing surface: warm lacquered honey-walnut wood
    g.save();
    octPath(g, verts); g.clip();
    paintWood(g, -R, -R, 2 * R, 2 * R, '#c07e42', '92,40,10', rand, 320);

    // subtle inlaid marquetry: faint radial pocket lines, inner octagon border, brass center medallion
    g.strokeStyle = 'rgba(72,32,8,.16)'; g.lineWidth = 1;
    for (const p of pockets) {
      g.beginPath(); g.moveTo(p.ux * 78, p.uy * 78); g.lineTo(p.ux * (R - 55), p.uy * (R - 55)); g.stroke();
    }
    const innerOct = verts.map(v => ({ x: v.x * 0.78, y: v.y * 0.78 }));
    octPath(g, innerOct);
    g.strokeStyle = 'rgba(255,226,170,.16)'; g.lineWidth = 1.5; g.stroke();
    octPath(g, verts.map(v => ({ x: v.x * 0.79, y: v.y * 0.79 })));
    g.strokeStyle = 'rgba(60,24,6,.16)'; g.lineWidth = 1; g.stroke();

    // center medallion (frames the opening rack & respawn zone)
    g.beginPath(); g.arc(0, 0, BALL_R * 3.18, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,230,180,.15)'; g.lineWidth = 1.2; g.stroke();
    g.beginPath(); g.arc(0, 0, BALL_R * 1.15, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,230,180,.22)'; g.lineWidth = 1.2; g.stroke();
    g.beginPath(); g.arc(0, 0, 4.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,236,195,.55)'; g.fill();
    g.strokeStyle = 'rgba(70,30,8,.45)'; g.lineWidth = 1; g.stroke();

    // overhead pool-lamp lacquer sheen + warm depth vignette
    let rg = g.createRadialGradient(-R * 0.18, -R * 0.24, 15, -R * 0.08, -R * 0.1, R * 1.05);
    rg.addColorStop(0, 'rgba(255,246,225,.26)');
    rg.addColorStop(0.45, 'rgba(255,236,205,.07)');
    rg.addColorStop(1, 'rgba(255,236,205,0)');
    g.fillStyle = rg; g.fillRect(-R, -R, 2 * R, 2 * R);

    rg = g.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
    rg.addColorStop(0, 'rgba(35,12,0,0)');
    rg.addColorStop(1, 'rgba(35,12,0,.36)');
    g.fillStyle = rg; g.fillRect(-R, -R, 2 * R, 2 * R);

    // cast inner shadow from all 8 raised wooden rails onto the playing surface
    for (let k = 0; k < 8; k++) {
      const n = edgeNormals[k];
      const ex = n.x * APOTHEM, ey = n.y * APOTHEM;
      const sg = g.createLinearGradient(ex, ey, ex - n.x * 26, ey - n.y * 26);
      sg.addColorStop(0, 'rgba(18,7,2,.46)');
      sg.addColorStop(0.45, 'rgba(18,7,2,.14)');
      sg.addColorStop(1, 'rgba(18,7,2,0)');
      g.fillStyle = sg;
      g.fillRect(-R, -R, 2 * R, 2 * R);
    }
    g.restore();

    // sculpted wooden cushion lips (rounded jaws from round line caps)
    g.lineCap = 'round';
    for (const w of walls) {
      g.beginPath(); g.moveTo(w.ax, w.ay); g.lineTo(w.bx, w.by);
      g.strokeStyle = '#240f04'; g.lineWidth = 8.5; g.stroke();
      g.strokeStyle = '#cf9354'; g.lineWidth = 4.2; g.stroke();
      g.strokeStyle = 'rgba(255,242,216,.68)'; g.lineWidth = 1.2; g.stroke();
    }

    // pockets with brushed-brass outer collars & larger recessed number medallions
    for (const p of pockets) {
      const pr = POCKET_GAP + 1;
      // brushed-brass collar arc on the rail side
      g.save();
      g.beginPath();
      g.arc(p.x, p.y, pr + 3.5, p.a - Math.PI * 0.62, p.a + Math.PI * 0.62);
      const bg = g.createLinearGradient(p.x - p.uy * pr, p.y + p.ux * pr, p.x + p.uy * pr, p.y - p.ux * pr);
      bg.addColorStop(0, '#7d5324'); bg.addColorStop(0.35, '#f0ce84'); bg.addColorStop(0.65, '#c29245'); bg.addColorStop(1, '#6a4319');
      g.strokeStyle = bg; g.lineWidth = 5.5; g.lineCap = 'round'; g.stroke();
      g.restore();

      // deep pocket well + woven net crosshatch
      g.save();
      g.beginPath(); g.arc(p.x, p.y, pr, 0, Math.PI * 2);
      const hg = g.createRadialGradient(p.x - p.ux * 4, p.y - p.uy * 4, 2, p.x, p.y, pr);
      hg.addColorStop(0, '#000'); hg.addColorStop(0.68, '#0b0502'); hg.addColorStop(1, '#2a1408');
      g.fillStyle = hg; g.fill();
      g.clip();
      g.strokeStyle = 'rgba(235,212,175,.14)'; g.lineWidth = 0.85;
      for (let i = -pr; i <= pr; i += 6) {
        g.beginPath(); g.moveTo(p.x + i - pr, p.y - pr); g.lineTo(p.x + i + pr, p.y + pr); g.stroke();
        g.beginPath(); g.moveTo(p.x + i + pr, p.y - pr); g.lineTo(p.x + i - pr, p.y + pr); g.stroke();
      }
      g.restore();
      g.beginPath(); g.arc(p.x, p.y, pr, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(0,0,0,.72)'; g.lineWidth = 2.2; g.stroke();

      // recessed number medallion on the rail corner
      const bx = p.x + p.ux * (POCKET_GAP + 18), by = p.y + p.uy * (POCKET_GAP + 18);
      g.save();
      g.translate(bx, by);
      if (S.mode === 'face') g.rotate(Math.atan2(-p.uy, -p.ux) - Math.PI / 2 + Math.PI);
      g.beginPath(); g.arc(0, 1.5, 16, 0, Math.PI * 2);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fill();
      g.beginPath(); g.arc(0, 0, 15.5, 0, Math.PI * 2);
      g.fillStyle = BALL_COLOR[p.n]; g.fill();
      g.lineWidth = 3; g.strokeStyle = p.n % 2 ? ODD_RING : EVEN_RING; g.stroke();
      g.beginPath(); g.arc(0, 0, 9.2, 0, Math.PI * 2); g.fillStyle = '#fffdf7'; g.fill();
      g.fillStyle = '#111'; g.font = '800 13.5px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(p.n), 0, 0.8);
      g.restore();
    }
    return c;
  }

  // ---------------------------------------------------------------- ball rendering
  function drawBall(g, x, y, id, rot, scale = 1, alpha = 1, shadow = true) {
    const r = BALL_R * scale;
    g.save();
    g.globalAlpha = alpha;
    if (shadow) {
      // directional shadow cast from overhead table lamp + tight contact AO shadow
      const ox = 2.5 + x * 0.015, oy = 4.5 + y * 0.015;
      let sg = g.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r * 1.28);
      sg.addColorStop(0, 'rgba(12,5,1,.48)'); sg.addColorStop(0.65, 'rgba(12,5,1,.18)'); sg.addColorStop(1, 'rgba(12,5,1,0)');
      g.fillStyle = sg; g.beginPath(); g.arc(x + ox, y + oy, r * 1.28, 0, Math.PI * 2); g.fill();
      sg = g.createRadialGradient(x + 0.8, y + 1.4, r * 0.4, x + 0.8, y + 1.4, r * 1.04);
      sg.addColorStop(0, 'rgba(0,0,0,.35)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sg; g.beginPath(); g.arc(x + 0.8, y + 1.4, r * 1.04, 0, Math.PI * 2); g.fill();
    }
    g.translate(x, y);
    // rich 3D spherical base gradient
    const baseG = g.createRadialGradient(-r * 0.34, -r * 0.36, r * 0.08, 0, 0, r * 1.05);
    baseG.addColorStop(0, BALL_HI[id]);
    baseG.addColorStop(0.52, BALL_COLOR[id]);
    baseG.addColorStop(1, BALL_COLOR[id]);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = baseG; g.fill();

    g.save();
    g.clip();
    g.rotate(rot);
    if (typeof id === 'string') {
      // gold-trimmed jewel band for O and E wildcards
      const bh = r * 0.56;
      g.fillStyle = STRIPE[id];
      g.fillRect(-r, -bh, 2 * r, bh * 2);
      g.fillStyle = 'rgba(242,206,128,.92)';
      g.fillRect(-r, -bh - 1.5, 2 * r, 2);
      g.fillRect(-r, bh - 0.5, 2 * r, 2);
    }
    // center number medallion
    g.beginPath(); g.arc(0, 0, r * 0.5, 0, Math.PI * 2);
    g.fillStyle = '#fffdf7'; g.fill();
    if (typeof id === 'string') {
      g.strokeStyle = 'rgba(218,175,88,.85)'; g.lineWidth = 1.4; g.stroke();
    }
    g.fillStyle = typeof id === 'string' ? STRIPE[id] : '#141210';
    g.font = `800 ${Math.round(r * 0.68)}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(id), 0, r * 0.05);
    g.restore();

    // spherical limb darkening
    let sh = g.createRadialGradient(-r * 0.15, -r * 0.18, r * 0.38, 0, 0, r);
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(0.75, 'rgba(0,0,0,.16)');
    sh.addColorStop(1, 'rgba(0,0,0,.48)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

    // warm wooden table bounce light on the bottom-right rim
    sh = g.createRadialGradient(r * 0.42, r * 0.46, 0, r * 0.42, r * 0.46, r * 0.72);
    sh.addColorStop(0, 'rgba(255,198,132,.26)');
    sh.addColorStop(1, 'rgba(255,198,132,0)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

    // layered phenolic-resin specular highlight
    sh = g.createRadialGradient(-r * 0.36, -r * 0.4, 0, -r * 0.36, -r * 0.4, r * 0.52);
    sh.addColorStop(0, 'rgba(255,255,255,.92)');
    sh.addColorStop(0.28, 'rgba(255,255,255,.36)');
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

    // crisp subtle rim definition
    g.beginPath(); g.arc(0, 0, r - 0.4, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 0.8; g.stroke();
    g.restore();
  }

  // ---------------------------------------------------------------- aim prediction
  function predict(b, dx, dy) {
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

  function aimVector() {
    const a = S.aim;
    if (!a) return null;
    const dx = a.ball.x - a.px, dy = a.ball.y - a.py, len = Math.hypot(dx, dy);
    if (len < MIN_DRAG) return { len, power: 0 };
    const power = Math.min(len, MAX_DRAG) / MAX_DRAG;
    return { dx: dx / len, dy: dy / len, len, power };
  }

  function validPocketFor(id, n) {
    return typeof id === 'number' ? id === n : id === 'O' ? n % 2 === 1 : n % 2 === 0;
  }

  function drawAim(g) {
    const a = S.aim, v = aimVector();
    if (!a || !v) return;
    const b = a.ball;
    const hit = v.power > 0 ? predict(b, v.dx, v.dy) : null;
    // Highlight valid pocket(s): for the target ball if aiming at one, otherwise the striker
    const focusBall = hit && hit.type === 'ball' ? hit.o : b;
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.008);
    g.save();
    for (const p of pockets) {
      if (!validPocketFor(focusBall.id, p.n)) continue;
      const bx = p.x + p.ux * (POCKET_GAP + 18), by = p.y + p.uy * (POCKET_GAP + 18);
      const glow = typeof focusBall.id === 'string' ? STRIPE[focusBall.id] : '#f5d27a';
      g.beginPath(); g.arc(p.x, p.y, POCKET_GAP + 4, 0, Math.PI * 2);
      g.strokeStyle = glow; g.globalAlpha = 0.25 + 0.35 * pulse; g.lineWidth = 4; g.stroke();
      g.beginPath(); g.arc(bx, by, 19 + 2.5 * pulse, 0, Math.PI * 2);
      g.strokeStyle = glow; g.globalAlpha = 0.4 + 0.45 * pulse; g.lineWidth = 2.8; g.stroke();
    }
    g.globalAlpha = 1;

    // selection halo
    g.beginPath(); g.arc(b.x, b.y, BALL_R + 6, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,244,218,.35)'; g.lineWidth = 3; g.stroke();
    if (v.power <= 0) {
      g.fillStyle = 'rgba(255,244,220,.9)'; g.font = '700 14px system-ui'; g.textAlign = 'center';
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
      g.fillText('drag back to aim', b.x, b.y - BALL_R - 16);
      g.restore(); return;
    }

    const pColor = `hsl(${118 - 118 * v.power},88%,56%)`;
    // tapered pull-back band + glowing handle
    const pullLen = Math.min(v.len, MAX_DRAG);
    const hx = b.x - v.dx * pullLen, hy = b.y - v.dy * pullLen;
    const bandG = g.createLinearGradient(b.x, b.y, hx, hy);
    bandG.addColorStop(0, 'rgba(255,245,220,.15)');
    bandG.addColorStop(1, pColor);
    g.strokeStyle = bandG; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(b.x - v.dx * (BALL_R + 6), b.y - v.dy * (BALL_R + 6)); g.lineTo(hx, hy); g.stroke();
    g.beginPath(); g.arc(hx, hy, 5.5, 0, Math.PI * 2);
    g.fillStyle = pColor; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke();

    // power ring around striker
    g.beginPath(); g.arc(b.x, b.y, BALL_R + 6, -Math.PI / 2, -Math.PI / 2 + v.power * Math.PI * 2);
    g.strokeStyle = pColor; g.lineWidth = 4.5; g.lineCap = 'round'; g.stroke();

    // aim trajectory
    const ex = hit ? hit.x : b.x + v.dx * 1200, ey = hit ? hit.y : b.y + v.dy * 1200;
    g.strokeStyle = 'rgba(255,252,240,.82)'; g.lineWidth = 2.4; g.setLineDash([8, 6]);
    g.beginPath(); g.moveTo(b.x + v.dx * BALL_R, b.y + v.dy * BALL_R); g.lineTo(ex, ey); g.stroke();
    g.setLineDash([]);
    if (hit) {
      if (hit.type === 'pocket') {
        g.beginPath(); g.arc(hit.p.x, hit.p.y, POCKET_GAP + 4, 0, Math.PI * 2);
        g.strokeStyle = '#ff5252'; g.lineWidth = 3.5; g.stroke();
        g.fillStyle = '#ff7070'; g.font = '800 13px system-ui'; g.textAlign = 'center';
        g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 4;
        g.fillText('FOUL', hit.p.x - hit.p.ux * 50, hit.p.y - hit.p.uy * 50 + 4);
      } else {
        g.beginPath(); g.arc(hit.x, hit.y, BALL_R, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,.14)'; g.fill();
        g.strokeStyle = 'rgba(255,255,255,.72)'; g.lineWidth = 1.8; g.stroke();
        g.beginPath(); g.arc(hit.x, hit.y, 2.5, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
        let rx, ry, ox, oy, L;
        if (hit.type === 'ball') {
          const tx = hit.o.x - hit.x, ty = hit.o.y - hit.y, tl = Math.hypot(tx, ty) || 1;
          rx = tx / tl; ry = ty / tl; ox = hit.o.x; oy = hit.o.y; L = 55 + 125 * v.power;
          g.strokeStyle = 'rgba(255,232,140,.92)';
        } else {
          const dot = v.dx * hit.nx + v.dy * hit.ny;
          rx = v.dx - 2 * dot * hit.nx; ry = v.dy - 2 * dot * hit.ny; ox = hit.x; oy = hit.y; L = 50 + 95 * v.power;
          g.strokeStyle = 'rgba(255,255,255,.55)';
        }
        g.lineWidth = 2.4; g.setLineDash([5, 5]);
        g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + rx * L, oy + ry * L); g.stroke();
        g.setLineDash([]);
      }
    }
    g.restore();
  }

  // ---------------------------------------------------------------- main draw
  function draw() {
    const { dpr, scale, cx, cy } = view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!S.mode) return;
    const key = `${canvas.width}x${canvas.height}:${S.mode}`;
    if (key !== tableCacheKey) { tableCache = buildTable(); tableCacheKey = key; }
    ctx.drawImage(tableCache, Math.round(cx * dpr - tableCache.width / 2), Math.round(cy * dpr - tableCache.height / 2));
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * cx, dpr * cy);

    const rot = labelRot();
    // impact ripples (under balls)
    for (const im of S.impacts) {
      const k = im.t / im.life;
      const r = im.r0 + (im.r1 - im.r0) * (1 - (1 - k) * (1 - k));
      ctx.save();
      ctx.beginPath(); ctx.arc(im.x, im.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${im.color},${0.65 * (1 - k)})`;
      ctx.lineWidth = 2.6 * (1 - k * 0.6);
      ctx.stroke();
      ctx.restore();
    }

    // falling balls (under the rest)
    for (const b of S.balls) {
      if (!b.fall || b.fall.t >= FALL_TIME) continue;
      const k = b.fall.t / FALL_TIME, e = k * k;
      const x = b.fall.x0 + (b.fall.p.x - b.fall.x0) * e, y = b.fall.y0 + (b.fall.p.y - b.fall.y0) * e;
      drawBall(ctx, x, y, b.id, rot, 1 - 0.45 * k, 1 - 0.8 * k, false);
    }
    for (const b of S.balls) {
      if (!b.on) continue;
      if (b.spawnT !== undefined && b.spawnT < 0.4) {
        const k = b.spawnT / 0.4;
        ctx.save();
        ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R * (1 + 1.6 * k), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,236,170,${0.8 * (1 - k)})`; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
        drawBall(ctx, b.x, b.y, b.id, rot, 0.4 + 0.6 * k, 0.3 + 0.7 * k);
      } else drawBall(ctx, b.x, b.y, b.id, rot);
    }

    if (S.phase === 'ready') drawAim(ctx);

    // first-shot hint
    if (S.phase === 'ready' && S.shots === 0 && !S.aim) {
      ctx.save();
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(255,245,225,.85)'; ctx.font = '600 17px system-ui'; ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6;
      ctx.fillText('Press any ball, drag back, release to shoot', 0, 178);
      ctx.restore();
    }

    // floaters
    for (const f of S.floaters) {
      const k = f.t / f.life;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.translate(0, -k * 34);
      ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      const s = k < 0.12 ? 0.6 + k / 0.12 * 0.5 : 1.1 - Math.min(0.1, (k - 0.12));
      ctx.scale(s, s);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '900 30px system-ui';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      if (f.sub) {
        ctx.font = '700 12px system-ui';
        ctx.lineWidth = 3; ctx.strokeText(f.sub, 0, 22);
        ctx.fillStyle = '#fff3dd'; ctx.fillText(f.sub, 0, 22);
      }
      ctx.restore();
    }

    // toasts
    S.toasts.forEach((t, i) => {
      const k = t.t / t.life;
      ctx.save();
      ctx.rotate(t.rot);
      ctx.globalAlpha = k < 0.1 ? k / 0.1 : k > 0.8 ? (1 - k) / 0.2 : 1;
      ctx.font = '800 22px system-ui';
      const w = ctx.measureText(t.text).width + 36, y = -205 + t.dy + i * 4;
      ctx.fillStyle = 'rgba(20,10,4,.78)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, y - 20, w, 40, 20); else ctx.rect(-w / 2, y - 20, w, 40);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,194,122,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#f6e3bd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.text, 0, y + 1);
      ctx.restore();
    });
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.phase === 'moving') {
      acc += dt;
      let steps = 0;
      while (acc >= PHYS_DT && steps < 40) { physicsStep(PHYS_DT); acc -= PHYS_DT; steps++; }
      if (steps >= 40) acc = 0;
      for (const b of S.balls) if (b.on && Math.hypot(b.vx, b.vy) < STOP_SPEED) b.vx = b.vy = 0;
    } else acc = 0;
    let falling = false;
    for (const b of S.balls) if (b.fall && b.fall.t < FALL_TIME) { b.fall.t += dt; falling = true; }
    for (const b of S.balls) if (b.spawnT !== undefined && b.spawnT < 0.4) b.spawnT += dt;
    if (S.phase === 'moving' && !falling && S.balls.every(b => !b.on || (b.vx === 0 && b.vy === 0))) resolveTurn();
    for (const f of S.floaters) f.t += dt;
    S.floaters = S.floaters.filter(f => f.t < f.life);
    for (const t of S.toasts) t.t += dt;
    S.toasts = S.toasts.filter(t => t.t < t.life);
    for (const im of S.impacts) im.t += dt;
    S.impacts = S.impacts.filter(im => im.t < im.life);
    draw();
    if (S.mode === 'single' && S.tStart) {
      const el = document.getElementById('hTime');
      if (el) el.textContent = fmtTime(curTime());
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- input
  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.cx) / view.scale, y: (e.clientY - r.top - view.cy) / view.scale };
  }
  canvas.addEventListener('pointerdown', e => {
    ensureAudio();
    if (S.phase !== 'ready' || S.aim) return;
    const p = toLogical(e);
    let best = null, bd = (BALL_R * 2.3) ** 2;
    for (const b of S.balls) {
      if (!b.on) continue;
      const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return;
    S.aim = { ball: best, px: p.x, py: p.y, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (!S.aim || e.pointerId !== S.aim.id) return;
    const p = toLogical(e);
    S.aim.px = p.x; S.aim.py = p.y;
  });
  canvas.addEventListener('pointerup', e => {
    if (!S.aim || e.pointerId !== S.aim.id) return;
    const p = toLogical(e);
    S.aim.px = p.x; S.aim.py = p.y;
    const v = aimVector(), b = S.aim.ball;
    S.aim = null;
    if (!v || v.power <= 0 || S.phase !== 'ready') return;
    const speed = MAX_SPEED * Math.pow(v.power, 1.15);
    shoot(b, v.dx * speed, v.dy * speed);
  });
  canvas.addEventListener('pointercancel', () => { S.aim = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    ensureAudio();
    const act = btn.dataset.act;
    switch (act) {
      case 'single': startGame('single'); break;
      case 'twop': showPanel('pTwo'); break;
      case 'pass': startGame('pass'); break;
      case 'face': startGame('face'); break;
      case 'bests': panelBack = 'pMenu'; renderBestsPanel(); showPanel('pBests'); break;
      case 'respawn':
        S.respawnPref = !S.respawnPref;
        localStorage.setItem('octapool.respawn', S.respawnPref ? '1' : '0');
        renderRespawnToggle();
        break;
      case 'rules': showPanel('pRules'); break;
      case 'back': showPanel('pMenu'); break;
      case 'resume': hideOverlay(); break;
      case 'clearbests':
        if (confirm('Clear all personal bests?')) { localStorage.removeItem(BESTS_KEY); localStorage.removeItem(BESTS_KEY_RESPAWN); renderBestsPanel(); }
        break;
      case 'again': case 'restart': startGame(); break;
      case 'menu':
        S.aim = null;
        showPanel('pMenu');
        break;
      case 'mute':
        S.muted = !S.muted;
        localStorage.setItem('octapool.muted', S.muted ? '1' : '0');
        renderHUD();
        break;
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.aim) S.aim = null;
  });

  // ---------------------------------------------------------------- boot
  // show a demo rack behind the menu
  S.mode = 'single';
  S.balls = rack();
  S.players = [{ score: 0, penalties: 0, legalPots: 0, shots: 0 }];
  S.phase = 'menu';
  resize();
  showPanel('pMenu');
  renderRespawnToggle();
  requestAnimationFrame(frame);
})();
