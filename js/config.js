// OctaPool — constants, table geometry, and pure utilities

export const DEG = Math.PI / 180;
export const R = 400;                       // playing surface circumradius (logical units)
export const BALL_R = 30;
export const RAIL = 84;                     // rail thickness
export const POCKET_GAP = BALL_R * 1.4;     // wall truncation from vertex => pocket mouth
export const CAPTURE_R = BALL_R * 1.2;      // pocket capture radius
export const WALL_E = 0.91;                 // polished wood rail restitution
export const BALL_E = 0.96;                 // ball-ball restitution
export const LIN_DAMP = 0.42;               // very low linear damping (1/s)
export const ROLL_DECEL = 18;               // constant rolling friction (u/s^2)
export const SLOW_SPEED = 28;
export const SLOW_DECEL = 60;               // gentle final-roll friction
export const STOP_SPEED = 3.5;
export const PHYS_DT = 1 / 480;             // 8 sub-steps per 60 Hz frame
export const MAX_SPEED = 1520;
export const MAX_DRAG = 190;
export const MIN_DRAG = 14;
export const VIEW_HALF = 508;
export const APOTHEM = R * Math.cos(22.5 * DEG);
export const OUTER_R = R + RAIL / Math.cos(22.5 * DEG);
export const FALL_TIME = 0.28;

export const BALL_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 'O', 'E'];
export const BALL_COLOR = {
  1: '#f5c518', 2: '#1f55d6', 3: '#dc2b2b', 4: '#7330a3', 5: '#f78208',
  6: '#1a943e', 7: '#961e24', 8: '#1c1b1d', O: '#f7f0de', E: '#f7f0de'
};
export const BALL_HI = {
  1: '#ffe66d', 2: '#5a8cff', 3: '#ff6b63', 4: '#ad6be0', 5: '#ffb65c',
  6: '#4fd175', 7: '#d44b52', 8: '#4c4b52', O: '#fffdf7', E: '#fffdf7'
};
export const STRIPE = { O: '#e03e74', E: '#15a8b8' };
export const ODD_RING = '#f0558b';
export const EVEN_RING = '#28cddc';

export const BESTS_KEY = 'octapool.bests.v1';
export const BESTS_KEY_RESPAWN = 'octapool.bests.respawn.v1';
export const bestsKey = respawn => (respawn ? BESTS_KEY_RESPAWN : BESTS_KEY);

export const SVG = {
  restart: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  volOn: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  volOff: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>'
};

// Regular octagon geometry (flat top, pocket 1 top-left, clockwise 1..8)
export const verts = [];
export const outerVerts = [];
export const pockets = [];
export const walls = [];
export const edgeNormals = [];

for (let k = 0; k < 8; k++) {
  const a = (-112.5 + 45 * k) * DEG;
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

export function closestOnSeg(w, x, y) {
  const ex = w.bx - w.ax, ey = w.by - w.ay;
  let t = ((x - w.ax) * ex + (y - w.ay) * ey) / (ex * ex + ey * ey);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: w.ax + ex * t, y: w.ay + ey * t };
}

export function octPath(g, pts) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
}

export function validPocketFor(id, n) {
  return typeof id === 'number' ? id === n : id === 'O' ? n % 2 === 1 : n % 2 === 0;
}

export function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function fmtTime(ms) {
  const t = Math.max(0, ms) / 1000;
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}
