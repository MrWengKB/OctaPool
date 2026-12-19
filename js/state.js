// OctaPool — shared mutable game & viewport state

export const S = {
  mode: null,          // 'single' | 'pass' | 'face'
  phase: 'menu',       // 'menu' | 'ready' | 'moving' | 'over'
  inGame: false,
  balls: [],
  players: [],
  cur: 0,
  shots: 0,
  tStart: 0,
  tEnd: 0,
  shot: null,
  aim: null,
  floaters: [],
  toasts: [],
  impacts: [],
  lastRank: -1,
  muted: localStorage.getItem('octapool.muted') === '1',
  respawnPref: localStorage.getItem('octapool.respawn') === '1',
  respawn: false
};

export const view = { w: 0, h: 0, dpr: 1, scale: 1, cx: 0, cy: 0 };

export const remaining = () => S.balls.filter(b => b.on).length;
export const pendingRespawns = () => S.balls.some(b => b.respawnPending);
export const curTime = () => (S.tStart ? (S.tEnd || performance.now()) - S.tStart : 0);
export const labelRot = () => (S.mode === 'face' && S.cur === 1 ? Math.PI : 0);

export function toast(text, player = 0, life = 1.8, dy = 0) {
  S.toasts.push({ text, t: 0, life, dy, rot: S.mode === 'face' && player === 1 ? Math.PI : 0 });
}
