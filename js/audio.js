// OctaPool — procedural WebAudio sound effects
import { S } from './state.js';

let actx = null;
const lastSnd = {};

export function ensureAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { actx = null; }
  }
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
  o.start(now);
  o.stop(now + dur + 0.02);
}

export function snd(kind, intensity = 1) {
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
    case 'good':
      tone('triangle', 880, 880, 0.18, 0.12);
      tone('triangle', 1320, 1320, 0.18, 0.2, 0.09);
      break;
    case 'bad': tone('sawtooth', 210, 110, 0.14, 0.28); break;
    case 'shot': tone('sine', 900, 500, 0.2 * v, 0.05); break;
  }
}
