// OctaPool — HUD, overlay panels, game-over screen, and game lifecycle
import { BALL_IDS, BALL_COLOR, STRIPE, SVG, fmtTime } from './config.js';
import { S, curTime, startTimer, pauseTimer, resetTimer, toast } from './state.js';
import { saveBest, bestsTable } from './storage.js';
import { rack } from './physics.js';
import { invalidateTableCache } from './render.js';

const hudTop = document.getElementById('hudTop');
const hudBottom = document.getElementById('hudBottom');
const overlay = document.getElementById('overlay');

let onResize = () => {};
let onDirty = () => {};
export function setUIHooks(h) {
  if (h.onResize) onResize = h.onResize;
  if (h.onDirty) onDirty = h.onDirty;
}

export function renderBestsPanel() {
  document.getElementById('bestsBody').innerHTML =
    '<h3 class="lbhead">Standard</h3>' + bestsTable(null, false) +
    '<h3 class="lbhead">Respawn Foul Balls</h3>' + bestsTable(null, true);
}

export function renderRespawnToggle() {
  const t = document.getElementById('respawnToggle');
  if (!t) return;
  t.classList.toggle('on', S.respawnPref);
  t.querySelector('.state').textContent = S.respawnPref ? 'ON' : 'OFF';
}

export function showPanel(id) {
  if (S.inGame && !S.tDone) pauseTimer();
  overlay.classList.remove('hidden');
  const rb = document.getElementById('resumeBtn');
  if (rb) rb.style.display = S.inGame && S.phase !== 'over' ? '' : 'none';
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('show', p.id === id));
}

export function hideOverlay() {
  overlay.classList.add('hidden');
  if (S.inGame && S.shots > 0 && !S.tDone) startTimer();
  onDirty();
}

export function isOverlayHidden() {
  return overlay.classList.contains('hidden');
}

export function showOver() {
  const body = document.getElementById('overBody');
  if (S.mode === 'single') {
    const p = S.players[0];
    const time = curTime();
    const entry = { id: Date.now() + Math.random(), score: p.score, time, shots: S.shots, date: Date.now() };
    const rank = saveBest(entry, S.respawn);
    body.innerHTML = `<h2>Table Cleared!</h2>
      <div class="result">
        <div class="bigscore">${p.score}<span style="font-size:22px;color:var(--muted)"> / 96</span></div>
        ${rank >= 0 ? `<div><span class="badge">${rank === 0 ? '🏆 New personal best!' : 'Personal best #' + (rank + 1)}</span></div>` : ''}
        <div class="line"><span>Time</span><b>${fmtTime(time)}</b></div>
        <div class="line"><span>Shots</span><b>${S.shots}</b></div>
        <div class="line"><span>Legal pots</span><b>${p.legalPots}</b></div>
        <div class="line"><span>Best combo</span><b>${p.maxCombo || 0}×</b></div>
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
        <div class="line"><span>Best combo</span><b>${a.maxCombo || 0}× &nbsp;·&nbsp; ${b.maxCombo || 0}×</b></div>
        <div class="line"><span>Penalties</span><b>${a.penalties} &nbsp;·&nbsp; ${b.penalties}</b></div>
        <div class="line"><span>Shots</span><b>${a.shots} &nbsp;·&nbsp; ${b.shots}</b></div>
      </div>`;
  }
  showPanel('pOver');
}

function trackerHTML() {
  return '<div class="tracker">' + BALL_IDS.map(id => {
    const b = S.balls.find(x => x.id === id);
    const gone = !b || !b.on;
    const wild = typeof id === 'string';
    return `<span class="mini ${wild ? 'wild' : ''} ${gone ? 'gone' : ''}" style="--c:${BALL_COLOR[id]};${wild ? '--s:' + STRIPE[id] : ''}"><span>${id}</span></span>`;
  }).join('') + '</div>';
}

function btnsHTML() {
  return `${S.respawn ? '<span class="modetag" title="Respawn Foul Balls is on">↺ Respawn</span>' : ''}<div class="btns"><button data-act="restart" title="Restart">${SVG.restart}</button><button data-act="menu" title="Menu">${SVG.menu}</button><button data-act="mute" title="Sound">${S.muted ? SVG.volOff : SVG.volOn}</button></div>`;
}

function pbox(i, wide) {
  const p = S.players[i], active = S.cur === i && S.phase !== 'over';
  const status = S.phase === 'over' ? 'FINISHED' : active ? (S.phase === 'moving' ? 'SHOOTING…' : 'YOUR TURN') : 'WAITING';
  const combo = p.combo >= 2 ? ` · 🔥${p.combo}×` : '';
  if (wide) {
    return `<div class="pbox wide ${active ? 'active' : ''}"><div><label>Player ${i + 1}</label><b>${p.score}</b></div><div><span class="status">${status}</span><small>${p.legalPots} pots · ${p.penalties} fouls${combo}</small></div></div>`;
  }
  return `<div class="pbox ${active ? 'active' : ''}"><label>Player ${i + 1}</label><b>${p.score}</b><small>${p.penalties} fouls${combo}</small></div>`;
}

export function renderHUD() {
  if (!S.mode || S.phase === 'menu') {
    hudTop.innerHTML = '';
    hudBottom.innerHTML = '';
    hudTop.classList.remove('flip');
    return;
  }
  if (S.mode === 'single') {
    const p = S.players[0];
    hudTop.classList.remove('flip');
    hudTop.innerHTML = `<div class="stat"><label>Score</label><b>${p.score}</b></div>
      ${p.combo >= 2 ? `<div class="stat combo"><label>Combo</label><b>${p.combo}×</b></div>` : ''}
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

export function startGame(mode) {
  S.mode = mode || S.mode;
  S.balls = rack();
  const np = S.mode === 'single' ? 1 : 2;
  S.players = Array.from({ length: np }, () => ({ score: 0, penalties: 0, legalPots: 0, shots: 0, combo: 0, maxCombo: 0 }));
  S.cur = 0; S.shots = 0; resetTimer();
  S.shot = null; S.aim = null; S.floaters = []; S.toasts = []; S.impacts = []; S.lastRank = -1;
  S.phase = 'ready';
  S.inGame = true;
  S.respawn = S.respawnPref;
  invalidateTableCache();
  hideOverlay();
  renderHUD();
  onDirty();
  requestAnimationFrame(onResize);
  if (S.mode !== 'single') toast('Player 1 to shoot', 0);
}

export function endGame() {
  S.phase = 'over';
  renderHUD();
  onDirty();
  setTimeout(showOver, 900);
}
