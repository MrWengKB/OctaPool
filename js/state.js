// OctaPool — shared mutable game & viewport state

const readPref = k => {
  try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(k) === '1' : false; }
  catch { return false; }
};

export const S = {
  mode: null,          // 'single' | 'pass' | 'face'
  phase: 'menu',       // 'menu' | 'ready' | 'moving' | 'over'
  inGame: false,
  balls: [],
  players: [],
  cur: 0,
  shots: 0,
  tElapsed: 0,         // accumulated active play ms
  tResume: 0,          // performance.now() when timer is running, 0 when paused/stopped
  tDone: false,
  shot: null,
  aim: null,
  floaters: [],
  toasts: [],
  impacts: [],
  lastRank: -1,
  muted: readPref('octapool.muted'),
  respawnPref: readPref('octapool.respawn'),
  respawn: false
};

export const view = { w: 0, h: 0, dpr: 1, scale: 1, cx: 0, cy: 0 };

export const remaining = () => S.balls.filter(b => b.on).length;
export const pendingRespawns = () => S.balls.some(b => b.respawnPending);

export function startTimer() {
  if (!S.tDone && !S.tResume) S.tResume = performance.now();
}

export function pauseTimer() {
  if (S.tResume) {
    S.tElapsed += performance.now() - S.tResume;
    S.tResume = 0;
  }
}

export function stopTimer() {
  pauseTimer();
  S.tDone = true;
}

export function resetTimer() {
  S.tElapsed = 0;
  S.tResume = 0;
  S.tDone = false;
}

export const curTime = () => S.tElapsed + (S.tResume ? performance.now() - S.tResume : 0);
export const labelRot = () => (S.mode === 'face' && S.cur === 1 ? Math.PI : 0);

export function toast(text, player = 0, life = 1.8, dy = 0) {
  S.toasts.push({ text, t: 0, life, dy, rot: S.mode === 'face' && player === 1 ? Math.PI : 0 });
}
