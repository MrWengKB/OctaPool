// OctaPool — Canvas rendering (cached wooden table, phenolic balls, aiming, VFX)
import {
  R, BALL_R, RAIL, POCKET_GAP, MAX_DRAG, VIEW_HALF, APOTHEM, FALL_TIME,
  BALL_COLOR, BALL_HI, STRIPE, ODD_RING, EVEN_RING,
  verts, outerVerts, pockets, walls, edgeNormals,
  octPath, validPocketFor, rng
} from './config.js';
import { S, view, labelRot } from './state.js';
import { predict, aimVector } from './physics.js';

let tableCache = null;
let tableCacheKey = '';

export function invalidateTableCache() { tableCacheKey = ''; }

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
  octPath(g, verts.map(v => ({ x: v.x * 0.78, y: v.y * 0.78 })));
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
    g.save();
    g.beginPath();
    g.arc(p.x, p.y, pr + 3.5, p.a - Math.PI * 0.62, p.a + Math.PI * 0.62);
    const bg = g.createLinearGradient(p.x - p.uy * pr, p.y + p.ux * pr, p.x + p.uy * pr, p.y - p.ux * pr);
    bg.addColorStop(0, '#7d5324'); bg.addColorStop(0.35, '#f0ce84'); bg.addColorStop(0.65, '#c29245'); bg.addColorStop(1, '#6a4319');
    g.strokeStyle = bg; g.lineWidth = 5.5; g.lineCap = 'round'; g.stroke();
    g.restore();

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

    const bx = p.x + p.ux * (POCKET_GAP + 24), by = p.y + p.uy * (POCKET_GAP + 24);
    g.save();
    g.translate(bx, by);
    if (S.mode === 'face') g.rotate(Math.atan2(-p.uy, -p.ux) - Math.PI / 2 + Math.PI);
    g.beginPath(); g.arc(0, 2, 22.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,.48)'; g.fill();
    g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2);
    g.fillStyle = BALL_COLOR[p.n]; g.fill();
    g.lineWidth = 3.6; g.strokeStyle = p.n % 2 ? ODD_RING : EVEN_RING; g.stroke();
    g.beginPath(); g.arc(0, 0, 13.8, 0, Math.PI * 2); g.fillStyle = '#fffdf7'; g.fill();
    g.fillStyle = '#111'; g.font = '800 20.5px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(p.n), 0, 1);
    g.restore();
  }
  return c;
}

function drawBall(g, x, y, id, rot, scale = 1, alpha = 1, shadow = true) {
  const r = BALL_R * scale;
  g.save();
  g.globalAlpha = alpha;
  if (shadow) {
    const ox = 2.5 + x * 0.015, oy = 4.5 + y * 0.015;
    let sg = g.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r * 1.28);
    sg.addColorStop(0, 'rgba(12,5,1,.48)'); sg.addColorStop(0.65, 'rgba(12,5,1,.18)'); sg.addColorStop(1, 'rgba(12,5,1,0)');
    g.fillStyle = sg; g.beginPath(); g.arc(x + ox, y + oy, r * 1.28, 0, Math.PI * 2); g.fill();
    sg = g.createRadialGradient(x + 0.8, y + 1.4, r * 0.4, x + 0.8, y + 1.4, r * 1.04);
    sg.addColorStop(0, 'rgba(0,0,0,.35)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg; g.beginPath(); g.arc(x + 0.8, y + 1.4, r * 1.04, 0, Math.PI * 2); g.fill();
  }
  g.translate(x, y);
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
    const bh = r * 0.56;
    g.fillStyle = STRIPE[id];
    g.fillRect(-r, -bh, 2 * r, bh * 2);
    g.fillStyle = 'rgba(242,206,128,.92)';
    g.fillRect(-r, -bh - 1.5, 2 * r, 2);
    g.fillRect(-r, bh - 0.5, 2 * r, 2);
  }
  g.beginPath(); g.arc(0, 0, r * 0.54, 0, Math.PI * 2);
  g.fillStyle = '#fffdf7'; g.fill();
  if (typeof id === 'string') {
    g.strokeStyle = 'rgba(218,175,88,.85)'; g.lineWidth = 1.6; g.stroke();
  }
  g.fillStyle = typeof id === 'string' ? STRIPE[id] : '#141210';
  g.font = `800 ${Math.round(r * 0.74)}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(id), 0, r * 0.05);
  g.restore();

  let sh = g.createRadialGradient(-r * 0.15, -r * 0.18, r * 0.38, 0, 0, r);
  sh.addColorStop(0, 'rgba(0,0,0,0)');
  sh.addColorStop(0.75, 'rgba(0,0,0,.16)');
  sh.addColorStop(1, 'rgba(0,0,0,.48)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

  sh = g.createRadialGradient(r * 0.42, r * 0.46, 0, r * 0.42, r * 0.46, r * 0.72);
  sh.addColorStop(0, 'rgba(255,198,132,.26)');
  sh.addColorStop(1, 'rgba(255,198,132,0)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

  sh = g.createRadialGradient(-r * 0.36, -r * 0.4, 0, -r * 0.36, -r * 0.4, r * 0.52);
  sh.addColorStop(0, 'rgba(255,255,255,.92)');
  sh.addColorStop(0.28, 'rgba(255,255,255,.36)');
  sh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();

  g.beginPath(); g.arc(0, 0, r - 0.4, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 0.8; g.stroke();
  g.restore();
}

function drawAim(g) {
  const a = S.aim, v = aimVector();
  if (!a || !v) return;
  const b = a.ball;
  const hit = v.power > 0 ? predict(b, v.dx, v.dy) : null;
  const focusBall = hit && hit.type === 'ball' ? hit.o : b;
  const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.008);
  g.save();
  for (const p of pockets) {
    if (!validPocketFor(focusBall.id, p.n)) continue;
    const bx = p.x + p.ux * (POCKET_GAP + 24), by = p.y + p.uy * (POCKET_GAP + 24);
    const glow = typeof focusBall.id === 'string' ? STRIPE[focusBall.id] : '#f5d27a';
    g.beginPath(); g.arc(p.x, p.y, POCKET_GAP + 4, 0, Math.PI * 2);
    g.strokeStyle = glow; g.globalAlpha = 0.25 + 0.35 * pulse; g.lineWidth = 4.5; g.stroke();
    g.beginPath(); g.arc(bx, by, 26 + 3 * pulse, 0, Math.PI * 2);
    g.strokeStyle = glow; g.globalAlpha = 0.4 + 0.45 * pulse; g.lineWidth = 3.2; g.stroke();
  }
  g.globalAlpha = 1;

  g.beginPath(); g.arc(b.x, b.y, BALL_R + 6, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,244,218,.35)'; g.lineWidth = 3; g.stroke();
  if (v.power <= 0) {
    g.fillStyle = 'rgba(255,244,220,.9)'; g.font = '700 14px system-ui'; g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
    g.fillText('drag back to aim', b.x, b.y - BALL_R - 16);
    g.restore(); return;
  }

  const pColor = `hsl(${118 - 118 * v.power},88%,56%)`;
  const pullLen = Math.min(v.len, v.effMaxDrag || MAX_DRAG);
  const hx = b.x - v.dx * pullLen, hy = b.y - v.dy * pullLen;
  const bandG = g.createLinearGradient(b.x, b.y, hx, hy);
  bandG.addColorStop(0, 'rgba(255,245,220,.15)');
  bandG.addColorStop(1, pColor);
  g.strokeStyle = bandG; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(b.x - v.dx * (BALL_R + 6), b.y - v.dy * (BALL_R + 6)); g.lineTo(hx, hy); g.stroke();
  g.beginPath(); g.arc(hx, hy, 5.5, 0, Math.PI * 2);
  g.fillStyle = pColor; g.fill();
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke();

  g.beginPath(); g.arc(b.x, b.y, BALL_R + 6, -Math.PI / 2, -Math.PI / 2 + v.power * Math.PI * 2);
  g.strokeStyle = pColor; g.lineWidth = 4.5; g.lineCap = 'round'; g.stroke();

  const ex = hit ? hit.x : b.x + v.dx * 1200, ey = hit ? hit.y : b.y + v.dy * 1200;
  g.strokeStyle = 'rgba(255,252,240,.82)'; g.lineWidth = 2.4; g.setLineDash([8, 6]);
  g.beginPath(); g.moveTo(b.x + v.dx * BALL_R, b.y + v.dy * BALL_R); g.lineTo(ex, ey); g.stroke();
  g.setLineDash([]);
  if (hit) {
    if (hit.type === 'pocket') {
      const ok = validPocketFor(b.id, hit.p.n);
      g.beginPath(); g.arc(hit.p.x, hit.p.y, POCKET_GAP + 4, 0, Math.PI * 2);
      g.strokeStyle = ok ? '#7dffa0' : '#ff5252'; g.lineWidth = 3.5; g.stroke();
      g.fillStyle = ok ? '#9bffb8' : '#ff7070'; g.font = '800 13px system-ui'; g.textAlign = 'center';
      g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 4;
      const lbl = ok ? `DIRECT +${Math.ceil(hit.p.n / 2)}` : 'FOUL';
      g.fillText(lbl, hit.p.x - hit.p.ux * 54, hit.p.y - hit.p.uy * 54 + 4);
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

export function draw(canvas, ctx) {
  const { dpr, scale, cx, cy } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!S.mode) return;
  const key = `${canvas.width}x${canvas.height}:${S.mode}`;
  if (key !== tableCacheKey) { tableCache = buildTable(); tableCacheKey = key; }
  ctx.drawImage(tableCache, Math.round(cx * dpr - tableCache.width / 2), Math.round(cy * dpr - tableCache.height / 2));
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * cx, dpr * cy);

  const rot = labelRot();

  // impact ripples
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

  // falling balls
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
    ctx.fillText('Press any ball, drag back, release to shoot', 0, 205);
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
