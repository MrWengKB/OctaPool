// OctaPool — entry point: canvas sizing, animation loop, input, and PWA registration
import { BALL_R, STOP_SPEED, PHYS_DT, MAX_SPEED, VIEW_HALF, FALL_TIME, fmtTime } from './config.js';
import { S, view, curTime, startTimer, pauseTimer } from './state.js';
import { ensureAudio } from './audio.js';
import { clearAllBests, toggleMuted, toggleRespawnPref } from './storage.js';
import { setPhysicsHooks, rack, physicsStep, shoot, resolveTurn, aimVector } from './physics.js';
import { draw, invalidateTableCache } from './render.js';
import { setUIHooks, renderHUD, renderBestsPanel, renderRespawnToggle, showPanel, hideOverlay, isOverlayHidden, startGame, endGame } from './ui.js';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');

let dirty = true;
let lastTimeText = '';
export function markDirty() { dirty = true; }

function resize() {
  const r = stage.getBoundingClientRect();
  view.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  view.w = r.width; view.h = r.height;
  canvas.width = Math.round(r.width * view.dpr);
  canvas.height = Math.round(r.height * view.dpr);
  view.scale = Math.max(0.1, Math.min(r.width, r.height) / (2 * VIEW_HALF));
  view.cx = r.width / 2; view.cy = r.height / 2;
  invalidateTableCache();
  dirty = true;
}

window.addEventListener('resize', () => requestAnimationFrame(resize));
if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(stage);

setPhysicsHooks({ onHUD: renderHUD, onEnd: endGame });
setUIHooks({ onResize: resize, onDirty: markDirty });

// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const wasMoving = S.phase === 'moving';
  if (wasMoving) {
    acc += dt;
    let steps = 0;
    while (acc >= PHYS_DT && steps < 40) { physicsStep(PHYS_DT); acc -= PHYS_DT; steps++; }
    if (steps >= 40) acc = 0;
    for (const b of S.balls) if (b.on && Math.hypot(b.vx, b.vy) < STOP_SPEED) b.vx = b.vy = 0;
  } else acc = 0;

  let falling = false;
  for (const b of S.balls) if (b.fall && b.fall.t < FALL_TIME) { b.fall.t += dt; falling = true; }
  let spawning = false;
  for (const b of S.balls) if (b.spawnT !== undefined && b.spawnT < 0.4) { b.spawnT += dt; spawning = true; }
  if (S.phase === 'moving' && !falling && S.balls.every(b => !b.on || (b.vx === 0 && b.vy === 0))) {
    resolveTurn();
    dirty = true;
  }

  const hadVfx = S.floaters.length > 0 || S.toasts.length > 0 || S.impacts.length > 0;
  for (const f of S.floaters) f.t += dt;
  S.floaters = S.floaters.filter(f => f.t < f.life);
  for (const t of S.toasts) t.t += dt;
  S.toasts = S.toasts.filter(t => t.t < t.life);
  for (const im of S.impacts) im.t += dt;
  S.impacts = S.impacts.filter(im => im.t < im.life);

  if (dirty || wasMoving || falling || spawning || S.aim || hadVfx) {
    draw(canvas, ctx);
    dirty = false;
  }

  if (S.mode === 'single' && (S.tResume || S.tElapsed)) {
    const text = fmtTime(curTime());
    if (text !== lastTimeText) {
      const el = document.getElementById('hTime');
      if (el) { el.textContent = text; lastTimeText = text; }
    }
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
  dirty = true;
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});

canvas.addEventListener('pointermove', e => {
  if (!S.aim || e.pointerId !== S.aim.id) return;
  const p = toLogical(e);
  S.aim.px = p.x; S.aim.py = p.y;
  dirty = true;
});

canvas.addEventListener('pointerup', e => {
  if (!S.aim || e.pointerId !== S.aim.id) return;
  const p = toLogical(e);
  S.aim.px = p.x; S.aim.py = p.y;
  const v = aimVector(), b = S.aim.ball;
  S.aim = null;
  dirty = true;
  if (!v || v.power <= 0 || S.phase !== 'ready') return;
  const speed = MAX_SPEED * Math.pow(v.power, 1.15);
  shoot(b, v.dx * speed, v.dy * speed);
});

canvas.addEventListener('pointercancel', () => { S.aim = null; dirty = true; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

document.addEventListener('click', e => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  ensureAudio();
  switch (btn.dataset.act) {
    case 'single': startGame('single'); break;
    case 'twop': showPanel('pTwo'); break;
    case 'pass': startGame('pass'); break;
    case 'face': startGame('face'); break;
    case 'bests': renderBestsPanel(); showPanel('pBests'); break;
    case 'respawn': toggleRespawnPref(); renderRespawnToggle(); break;
    case 'rules': showPanel('pRules'); break;
    case 'back': showPanel('pMenu'); break;
    case 'resume': hideOverlay(); break;
    case 'clearbests':
      if (confirm('Clear all personal bests?')) { clearAllBests(); renderBestsPanel(); }
      break;
    case 'again': case 'restart': startGame(); break;
    case 'menu': S.aim = null; dirty = true; showPanel('pMenu'); break;
    case 'mute': toggleMuted(); renderHUD(); break;
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.aim) { S.aim = null; dirty = true; }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (S.inGame && !S.tDone) pauseTimer();
  } else if (S.inGame && S.shots > 0 && !S.tDone && isOverlayHidden()) {
    startTimer();
  }
});

// ---------------------------------------------------------------- PWA
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ---------------------------------------------------------------- boot
S.mode = 'single';
S.balls = rack();
S.players = [{ score: 0, penalties: 0, legalPots: 0, shots: 0, combo: 0, maxCombo: 0 }];
S.phase = 'menu';
resize();
showPanel('pMenu');
renderRespawnToggle();
requestAnimationFrame(frame);
