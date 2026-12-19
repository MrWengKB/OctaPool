// OctaPool — localStorage persistence for leaderboards & preferences
import { BESTS_KEY, BESTS_KEY_RESPAWN, bestsKey, fmtTime } from './config.js';
import { S } from './state.js';

export function loadBests(respawn) {
  try { return JSON.parse(localStorage.getItem(bestsKey(respawn))) || []; }
  catch { return []; }
}

export function saveBest(entry, respawn) {
  const list = loadBests(respawn);
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.time - b.time);
  const top = list.slice(0, 10);
  localStorage.setItem(bestsKey(respawn), JSON.stringify(top));
  return top.indexOf(entry) === -1 ? -1 : top.findIndex(e => e.id === entry.id);
}

export function bestsTable(highlightId, respawn) {
  const list = loadBests(respawn);
  if (!list.length) return '<p class="empty">No runs yet. Pot all 10 balls to set a record!</p>';
  return '<table class="bests"><tr><th>#</th><th>Score</th><th>Time</th><th>Shots</th><th>Date</th></tr>' +
    list.map((e, i) =>
      `<tr class="${e.id === highlightId ? 'new' : ''}"><td>${i + 1}</td><td>${e.score}</td><td>${fmtTime(e.time)}</td><td>${e.shots}</td><td>${new Date(e.date).toLocaleDateString()}</td></tr>`
    ).join('') +
    '</table>';
}

export function clearAllBests() {
  localStorage.removeItem(BESTS_KEY);
  localStorage.removeItem(BESTS_KEY_RESPAWN);
}

export function toggleMuted() {
  S.muted = !S.muted;
  localStorage.setItem('octapool.muted', S.muted ? '1' : '0');
}

export function toggleRespawnPref() {
  S.respawnPref = !S.respawnPref;
  localStorage.setItem('octapool.respawn', S.respawnPref ? '1' : '0');
}
