// The sphere room: a prototype puzzle space for the deep ways (standalone, not in the game).
// She walks east along a passage and drops into a great round chamber, as if into a sphere entered two thirds of the way up.
// The way on is a passage high on the far side, out of reach. Stomping (S) or calling (E) shakes the boulders wedged in the
// roof; each time they sag a little and dust falls. On the third or fourth time they come down and pile into steps on the
// far side, and she climbs them, jumps, and pulls herself up into the passage out.
// Gameplay is 2D (x right, y down, as in the game); the 3D view only draws it. Movement numbers match the game.
import * as THREE from 'three';
import SHEET_URL from '../../../game25d/assets/veyra-sheet.png';
import SHEET from '../../../game25d/assets/veyra-sheet.json';

const W = 960, H = 540;
const RUN = 237, JUMP = 760, GRAV = 1800, TERM = 1420;
// the chamber: a sphere seen in section
const CX = 700, CY = 420, R = 380;
const LIP_Y = CY - R / 3;                                   // the passages meet the sphere two thirds of the way up
const XL = CX - Math.sqrt(R * R - (LIP_Y - CY) ** 2);       // where the way in ends (about 342)
const XR = CX + Math.sqrt(R * R - (LIP_Y - CY) ** 2);       // where the way out begins (about 1058)
const PASS_CEIL = LIP_Y - 150;                              // the passages are 150 high
const WORLD = [-260, 1700];
const STEPS = [{ x0: 740, x1: 860, top: 690 }, { x0: 868, x1: 972, top: 570 }, { x0: 978, x1: 1046, top: 430 }];   // where the fallen boulders come to rest: steps up to the way out

const bowl = x => Math.abs(x - CX) < R ? CY + Math.sqrt(R * R - (x - CX) ** 2) : 9999;
const sphereCeil = x => Math.abs(x - CX) < R ? CY - Math.sqrt(R * R - (x - CX) ** 2) : -9999;

const S = { mode: 'title', shakes: 0, needed: 3 + (Math.random() < .5 ? 1 : 0), fallen: false, fallAt: 0, lastShake: -9, hint: '', hintUntil: 0, inside: false, out: false, shake: 0, t0: 0, idleHintAt: 0 };
const P = { x: 40, y: LIP_Y - 84, w: 26, h: 84, vx: 0, vy: 0, onGround: true, face: 1, walkT: 0, takeoffAt: -9, landAt: -9, buf: 0, coyote: 0, cut: false, mantle: null, stomp: 0, call: 0, idleI: 0, idleNext: 0, lastStep: null };
const keys = { left: false, right: false, jump: false };
let jumpQueued = false;

// ---------- the ground ----------
function settledSteps() { return S.fallen ? boulders.filter(b => b.step && b.settled).map(b => b.step) : []; }
function ground(x) {
  let g = 9999;
  if (x < XL) g = Math.min(g, LIP_Y);
  if (x > XR) g = Math.min(g, LIP_Y);
  g = Math.min(g, bowl(x));
  for (const s of settledSteps()) if (x >= s.x0 && x <= s.x1) g = Math.min(g, s.top);
  return g;
}
function ceiling(x) {
  if (x < XL - 10 || x > XR + 10) return PASS_CEIL;
  if ((x > XL - 10 && x < XL + 170) || (x > XR - 170 && x < XR + 10)) return Math.min(PASS_CEIL, sphereCeil(x));   // the mouths of the two passages are cut into the sphere
  return sphereCeil(x);
}
const slopeAt = x => Math.abs(ground(x) - bowl(x)) < .5 && Math.abs(x - CX) < R - 6 ? (bowl(x + 4) - bowl(x - 4)) / 8 : 0;   // only the curved floor of the sphere can be too steep; steps and passages are level

// ---------- sound (synthesized placeholders) ----------
const A = {
  ctx: null, out: null, rev: null,
  init() { if (this.ctx) { this.ctx.resume(); return; } const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.out = c.createGain(); this.out.gain.value = .8; this.out.connect(c.destination);
    const len = c.sampleRate * 4.5, ir = c.createBuffer(2, len, c.sampleRate);   // a big round room: a long, dark tail
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    const cv = c.createConvolver(); cv.buffer = ir; this.rev = c.createGain(); this.rev.gain.value = .45; this.rev.connect(cv); cv.connect(this.out); },
  bus(level, wet = .5) { const g = this.ctx.createGain(); g.gain.value = level; g.connect(this.out); const s = this.ctx.createGain(); s.gain.value = wet; g.connect(s); s.connect(this.rev); return g; },
  tone(dest, t, f, dur, a = 1, type = 'sine', fEnd = null) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .05); },
  noise(dest, t, dur, freq, q, a = 1, fEnd = null) { const c = this.ctx, n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = b; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); if (fEnd) f.frequency.exponentialRampToValueAtTime(fEnd, t + dur); f.Q.value = q; const g = c.createGain();
    g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); n.connect(f); f.connect(g); g.connect(dest); n.start(t); },
  fire(name) { if (!this.ctx) return; const t = this.ctx.currentTime;
    if (name === 'step') { const o = this.bus(.05, .2); this.noise(o, t, .06, 900, 1); }
    else if (name === 'jump') { const o = this.bus(.04, .2); this.noise(o, t, .12, 1600, 1, 1, 600); }
    else if (name === 'land') { const o = this.bus(.12, .35); this.noise(o, t, .18, 500, 1); this.tone(o, t, 90, .2, .6); }
    else if (name === 'drop') { const o = this.bus(.2, .5); this.noise(o, t, .5, 420, 1); this.tone(o, t, 70, .5, .8); }
    else if (name === 'stomp') { const o = this.bus(.35, .7); this.tone(o, t, 62, .7, 1, 'sine', 38); this.noise(o, t, .35, 380, 1.2, .9); }
    else if (name === 'call') {   // her voice: an open vowel on A4, formants over a sawtooth, a little vibrato, and the room's echo
      const c = this.ctx, o = this.bus(.12, .9), src = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain(), env = c.createGain();
      src.type = 'sawtooth'; src.frequency.value = 440; vib.frequency.value = 5.2; vg.gain.value = 6; vib.connect(vg); vg.connect(src.frequency);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + .12); env.gain.setValueAtTime(1, t + .9); env.gain.exponentialRampToValueAtTime(.0001, t + 1.5);
      [[800, 8, 1], [1150, 9, .55], [2900, 10, .25]].forEach(([f, q, a]) => { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const g = c.createGain(); g.gain.value = a * 3; src.connect(bp); bp.connect(g); g.connect(env); });
      env.connect(o); src.start(t); vib.start(t); src.stop(t + 1.6); vib.stop(t + 1.6);
      [.42, .84].forEach((d, i) => { const e = c.createDelay(); e.delayTime.value = d; const g = c.createGain(); g.gain.value = .35 / (i + 1); env.connect(e); e.connect(g); g.connect(o); }); }
    else if (name === 'groan') { const o = this.bus(.22, .8); this.noise(o, t, 1.6, 220, 2, .9, 120); this.tone(o, t, 48, 1.6, .5, 'triangle', 44); for (let k = 0; k < 6; k++) this.noise(o, t + .2 + Math.random(), .05, 3000, 1, .25); }
    else if (name === 'collapse') { const o = this.bus(.45, .8); this.noise(o, t, 3.2, 600, 1, 1, 90); this.tone(o, t, 40, 3, .9, 'sine', 30); }
    else if (name === 'crash') { const o = this.bus(.35, .7); this.noise(o, t, .7, 900, 1, 1, 150); this.tone(o, t, 55 + Math.random() * 20, .6, .9); }
    else if (name === 'grab') { const o = this.bus(.06, .3); this.noise(o, t, .1, 1400, 1); }
    else if (name === 'up') { const o = this.bus(.06, .3); this.noise(o, t, .2, 900, 1); }
    else if (name === 'out') { const o = this.bus(.08, .9); [0, 3, 7, 12].forEach((s, i) => this.tone(o, t + i * .18, 220 * Math.pow(2, s / 12), 2.4, .5)); } },
};

// ---------- 3D ----------
const glc = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020406); scene.fog = new THREE.Fog(0x020406, 900, 2200);
const FOV = 38, DIST = (H / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));   // the play plane z = 0 lines up pixel for pixel with the 2D canvas
const camera = new THREE.PerspectiveCamera(FOV, W / H, 10, 5000);
const Y = y => -y;
function rnd(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w); }
const fbm = (x, y, z) => noise3(x, y, z) * .55 + noise3(x * 2.1, y * 2.1, z * 2.1) * .3 + noise3(x * 4.3, y * 4.3, z * 4.3) * .15;
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, flatShading: false });
function tint(geo, base, vari, seed) { const p = geo.attributes.position, col = []; for (let i = 0; i < p.count; i++) { const n = fbm(p.getX(i) * .01 + seed, p.getY(i) * .01, p.getZ(i) * .01); const k = .65 + .7 * n; col.push(base[0] * k + vari * (n - .5), base[1] * k + vari * (n - .5), base[2] * k + vari * (n - .5)); } geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }

// the back half of the sphere, seen from inside, its surface roughened
{ const g = new THREE.SphereGeometry(R + 6, 96, 64, Math.PI, Math.PI); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)), n = fbm(v.x * .012 + 4, v.y * .012, v.z * .012); v.multiplyScalar(1 + (n - .5) * .09); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); tint(g, [.2, .25, .29], .12, 1);
  const m = new THREE.Mesh(g, rockMat.clone()); m.material.side = THREE.BackSide; m.position.set(CX, Y(CY), 0); scene.add(m);
}
// the rock around the chamber, toward the camera: one opening, the sphere and both passages traced as a single outline
{ const sh = new THREE.Shape(), X0 = WORLD[0] - 600, X1 = WORLD[1] + 600; sh.moveTo(X0, Y(-600)); sh.lineTo(X1, Y(-600)); sh.lineTo(X1, Y(1400)); sh.lineTo(X0, Y(1400)); sh.closePath();
  const ang = (x, y) => Math.atan2(Y(y) - Y(CY), x - CX), xTop = r => CX + Math.sqrt(R * R - (PASS_CEIL - CY) ** 2) * r;
  const h = new THREE.Path(); h.moveTo(X0 + 100, Y(LIP_Y)); h.lineTo(XL, Y(LIP_Y));
  h.absarc(CX, Y(CY), R, ang(XL, LIP_Y), ang(XR, LIP_Y) + Math.PI * 2, false);                  // down and round the bottom
  h.lineTo(X1 - 100, Y(LIP_Y)); h.lineTo(X1 - 100, Y(PASS_CEIL)); h.lineTo(xTop(1), Y(PASS_CEIL));
  h.absarc(CX, Y(CY), R, ang(xTop(1), PASS_CEIL), ang(xTop(-1), PASS_CEIL), false);            // over the top
  h.lineTo(X0 + 100, Y(PASS_CEIL)); h.closePath(); sh.holes.push(h);
  const g = new THREE.ShapeGeometry(sh, 64); tint(g, [.035, .045, .055], .04, 7); const m = new THREE.Mesh(g, rockMat.clone()); m.position.z = 40; scene.add(m); }
// the two passages: floor, roof and back wall running into the dark
function passage(a, b) { const len = b - a, mid = (a + b) / 2;
  const box = (w, h, d, x, y, z, base) => { const g = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w / 40)), 4, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = fbm(p.getX(i) * .02 + x * .01, p.getY(i) * .02, p.getZ(i) * .02); p.setY(i, p.getY(i) + (n - .5) * 10); } g.computeVertexNormals(); tint(g, base, .08, x); const m = new THREE.Mesh(g, rockMat.clone()); m.position.set(x, y, z); scene.add(m); };
  box(len, 400, 260, mid, Y(LIP_Y + 200), -90, [.2, .24, .27]); box(len, 300, 260, mid, Y(PASS_CEIL - 150), -90, [.13, .16, .18]); box(len, 170, 30, mid, Y(LIP_Y - 75), -215, [.11, .14, .16]); }
passage(WORLD[0] - 300, XL); passage(XR, WORLD[1] + 300);
// boulders wedged in the roof
const boulders = [];
{ const R2 = rnd(41);
  const mk = (x, y, rx, ry, step, target) => { const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)), n = fbm(v.x * 1.6 + x, v.y * 1.6, v.z * 1.6), f = fbm(v.x * 5 + x, v.y * 5, v.z * 5); v.multiplyScalar(.78 + n * .34 + f * .1); if (v.y > .55) v.y = .55 + (v.y - .55) * .35; p.setXYZ(i, v.x, v.y, v.z); }
    g.scale(rx, ry, rx * .9); g.computeVertexNormals(); tint(g, [.27, .3, .32], .14, x); const m = new THREE.Mesh(g, rockMat.clone()); scene.add(m);
    const b = { x, y, y0: y, rx, ry, step, target, mesh: m, vy: 0, settled: false, delay: 0, sag: 0, rot: (R2() - .5) * .6, bounce: 0 }; boulders.push(b); return b; };
  // the three that become steps; their resting places are fixed so the climb always works
  STEPS.forEach((s, i) => { const w = s.x1 - s.x0, rx = w / 2 + 6, rest = bowl((s.x0 + s.x1) / 2), ry = (rest - s.top) / 2 + 10, xr = 790 + i * 95;
    mk(xr, sphereCeil(xr) + ry * .55, rx, ry, s, { x: (s.x0 + s.x1) / 2, y: s.top + ry - 4 }); });
  // two more that land loose on the floor
  [[690, 46, 640], [610, 38, 600]].forEach(([x, r, xr]) => mk(xr, sphereCeil(xr) + r * .6, r, r * .8, null, { x, y: bowl(x) - r * .7 }));
  // rubble that comes down with them and settles between and below the steps
  for (let i = 0; i < 9; i++) { const x = 760 + R2() * 290, r = 16 + R2() * 22, xr = 700 + R2() * 340; mk(xr, sphereCeil(xr) + r * .5, r, r * .75, null, { x, y: Math.min(bowl(x), ...STEPS.filter(q => x > q.x0 - 10 && x < q.x1 + 10).map(q => q.top + 60)) - r * .4 }); } }
// light: a crack in the roof above the boulders, the passages' cold breath, a faint fill
scene.add(new THREE.HemisphereLight(0x7f9fb3, 0x10161b, .7));
{ const l = new THREE.PointLight(0x8fb4c8, 1.1e4, 900, 1.3); l.position.set(CX, Y(CY + 120), 160); scene.add(l); }   // a cold glow low in the chamber, so its curve reads
const crack = new THREE.SpotLight(0xcfe3ee, 9e4, 1400, .42, .7, 1.6); crack.position.set(880, Y(-260), 120); crack.target.position.set(860, Y(300), 0); scene.add(crack, crack.target);
const shaftMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'varying vec2 vUv;void main(){float e=smoothstep(0.0,0.5,vUv.x)*smoothstep(1.0,0.5,vUv.x);float v=smoothstep(0.0,0.6,vUv.y);gl_FragColor=vec4(vec3(0.66,0.82,0.9)*e*e*v*0.07,1.0);}' });
{ const g = new THREE.CylinderGeometry(30, 150, 760, 24, 1, true); g.translate(0, -380, 0); const m = new THREE.Mesh(g, shaftMat); m.position.set(880, Y(-40), -60); m.rotation.z = .04; scene.add(m); }
[[WORLD[0] + 80, 0x9cc8dc], [WORLD[1] - 120, 0x9cc8dc]].forEach(([x, c]) => { const l = new THREE.PointLight(c, 1.4e4, 700, 1.4); l.position.set(x, Y(LIP_Y - 80), -60); scene.add(l); });
const glowLight = new THREE.PointLight(0xffd2a0, 0, 500, 1.4); scene.add(glowLight);   // the way out warms when she reaches it
// dust: points that fall from the roof when the boulders shift
const DUST_N = 400, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST_N * 3), dust = [];
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dustMat = new THREE.PointsMaterial({ color: 0xc9d6dd, size: 3, transparent: true, opacity: .75, depthWrite: false }); scene.add(new THREE.Points(dustGeo, dustMat));
for (let i = 0; i < DUST_N; i++) { dust.push({ live: false, x: 0, y: 0, z: 0, vy: 0, vx: 0 }); dustPos[i * 3 + 1] = 99999; }
function spawnDust(n, x0, x1) { let k = 0; for (const d of dust) { if (k >= n) break; if (d.live) continue; const x = x0 + Math.random() * (x1 - x0); Object.assign(d, { live: true, x, y: sphereCeil(x) + 10 + Math.random() * 20, z: (Math.random() - .5) * 160, vy: 20 + Math.random() * 60, vx: (Math.random() - .5) * 14 }); k++; } }

// ---------- 2D: Veyra, drawn over the 3D view ----------
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const SHEET_IMG = new Image(); SHEET_IMG.src = SHEET_URL;
const STEP_T = .18;
function frameFor(t) { const p = P, M = SHEET;
  if (p.stomp > 0) return M.jump[10];
  if (!p.onGround) { const J = M.jump, tk = t - p.takeoffAt; let i; if (tk < .05) i = 0; else if (tk < .11) i = 1; else if (p.vy < -450) i = 2; else if (p.vy < -250) i = 3; else if (p.vy < -100) i = 4; else if (p.vy < 0) i = 5; else if (p.vy < 400) i = 6; else i = 8; return J[i]; }
  if (t - p.landAt < .08) return M.jump[10]; if (t - p.landAt < .2) return M.jump[11];
  if (Math.abs(p.vx) > 30) return M.run4[Math.floor(p.walkT * 2 / STEP_T) % 4];
  if (t > p.idleNext) { p.idleI = Math.max(0, Math.min(M.idle.length - 1, p.idleI + (Math.random() < .5 ? -1 : 1))); p.idleNext = t + 4.5 + Math.random(); }
  return M.idle[p.idleI]; }
function drawVeyra(t, cx, cy) { if (!SHEET_IMG.complete) return; const p = P;
  if (p.mantle) { const m = p.mantle, C = SHEET.climb, i = Math.min(C.length - 1, Math.floor(m.k * C.length)), [sx, sy, w, h, acx, , ay] = C[i], ctrX = m.edge + m.side * (-12 + 35 * m.k);
    ctx.save(); ctx.translate(ctrX - cx, m.top - cy); ctx.scale(m.side * .5, .5); ctx.drawImage(SHEET_IMG, sx, sy, w, h, -acx, -ay, w, h); ctx.restore(); return; }
  const [sx, sy, w, h, ax] = frameFor(t); ctx.save(); ctx.translate(p.x + p.w / 2 - cx, p.y + p.h - cy); ctx.scale(p.face * .5, .5); ctx.drawImage(SHEET_IMG, sx, sy, w, h, -ax, -h + 2, w, h); ctx.restore();
  if (p.call > 0) { const k = 1 - p.call / 1.4; ctx.save(); ctx.strokeStyle = `rgba(220,235,245,${.35 * (1 - k)})`; ctx.lineWidth = 1.2; for (let r = 0; r < 3; r++) { const rr = 18 + (k + r * .3) % 1 * 140; ctx.beginPath(); ctx.arc(p.x + p.w / 2 + p.face * 6 - cx, p.y + 14 - cy, rr, -.9, .9); ctx.stroke(); } ctx.restore(); } }

// ---------- movement (the game's numbers, on curved ground) ----------
function move(dt, t) {
  const p = P;
  if (p.mantle) { const m = p.mantle; m.k += dt / .95; if (m.k >= 1) { p.x = m.fx; p.y = m.fy; p.mantle = null; p.onGround = true; p.vx = p.vy = 0; A.fire('up'); } return; }
  if (p.stomp > 0) { p.stomp -= dt; p.vx = 0; }
  if (p.call > 0) p.call -= dt;
  const frozen = p.stomp > 0 || S.mode !== 'play';
  let ax = frozen ? 0 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const cx0 = p.x + p.w / 2, sl = p.onGround ? slopeAt(cx0) : 0, steep = Math.abs(sl) > 1.05;
  if (steep) { const down = Math.sign(sl); if (ax && ax !== down) ax = 0; }   // too steep to climb: she slides down
  if (ax) p.face = ax;
  const target = steep ? Math.sign(sl) * Math.max(RUN * .9, Math.abs(p.vx)) : ax * RUN;
  p.vx += (target - p.vx) * Math.min(1, dt * (p.onGround ? (steep ? 6 : 16) : 7));
  if (jumpQueued) { p.buf = .13; jumpQueued = false; }
  p.buf -= dt; p.coyote -= dt;
  if (!frozen && !steep && p.buf > 0 && (p.onGround || p.coyote > 0)) { p.vy = -JUMP; p.onGround = false; p.coyote = 0; p.buf = 0; p.cut = false; p.takeoffAt = t; A.fire('jump'); }
  if (!p.onGround && !keys.jump && p.vy < -250 && !p.cut) { p.vy *= .55; p.cut = true; }
  // across
  const nx = p.x + p.vx * dt, feet = p.y + p.h, ahead = nx + p.w / 2 + Math.sign(p.vx) * p.w / 2;
  if (p.vx && ground(ahead) < feet - 42 && !(p.onGround && ground(ahead) > feet - 42)) p.vx = 0; else p.x = nx;   // a wall or a high step stops her
  p.x = Math.max(WORLD[0] + 10, Math.min(WORLD[1] - 40, p.x));
  const cx = p.x + p.w / 2, g = ground(cx);
  if (p.onGround) {
    if (g >= feet - 42 && g <= feet + 34) p.y = g - p.h;   // follow the ground up and down the curve
    else if (g > feet + 34) { p.onGround = false; p.coyote = .1; }
  }
  if (!p.onGround) {
    p.vy = Math.min(p.vy + GRAV * dt, TERM); const prev = p.y + p.h; p.y += p.vy * dt;
    const c = ceiling(cx); if (p.y < c) { p.y = c; if (p.vy < 0) p.vy = 0; }
    if (p.y + p.h >= g && prev <= g + 30) { const v = p.vy; p.y = g - p.h; p.vy = 0; p.onGround = true; p.landAt = t; if (v > 280) A.fire(v > 900 ? 'drop' : 'land'); if (v > 900) S.shake = Math.max(S.shake, .25); }
    // catch a lip and pull up (as in the shaft): the two passage floors
    if (!p.onGround && p.vy > -320) for (const L of [{ x: XR, y: LIP_Y, side: 1 }, { x: XL, y: LIP_Y, side: -1 }]) {
      if (!(L.y > p.y - 46 && L.y < p.y + 64 && L.y < p.y + p.h - 24)) continue;
      if (L.side > 0 && p.face > 0 && L.x >= p.x + p.w - 10 && L.x <= p.x + p.w + 22) { p.mantle = { k: 0, side: 1, edge: L.x, top: L.y, fx: L.x + 10, fy: L.y - p.h }; break; }
      if (L.side < 0 && p.face < 0 && L.x <= p.x + 10 && L.x >= p.x - 22) { p.mantle = { k: 0, side: -1, edge: L.x, top: L.y, fx: L.x - 10 - p.w, fy: L.y - p.h }; break; }
    }
    if (p.mantle) { p.vx = p.vy = 0; A.fire('grab'); }
  }
  if (p.onGround && Math.abs(p.vx) > 30) { p.walkT += dt * Math.abs(p.vx) / RUN; const st = Math.floor(p.walkT / STEP_T); if (st !== p.lastStep) { p.lastStep = st; A.fire('step'); } }
}

// ---------- the puzzle ----------
function rattle(how) {
  const t = now(); if (!S.inside || S.fallen || t - S.lastShake < 1.1) return;
  S.lastShake = t; S.shakes++; S.shake = Math.max(S.shake, how === 'stomp' ? .35 : .2);
  if (S.shakes >= S.needed) { S.fallen = true; S.fallAt = t; boulders.forEach((b, i) => { b.delay = t + .9 + i * .28; }); setTimeout(() => A.fire('collapse'), 350); spawnDust(160, 600, 1060); hint('', 0); log('collapse', { after: S.shakes }); return; }
  boulders.forEach(b => { b.sag += 9 + Math.random() * 5; b.wobble = t; }); setTimeout(() => A.fire('groan'), 220); spawnDust(40 + 30 * S.shakes, 640, 1040); log('sag', { shakes: S.shakes });
  if (S.shakes === 1) hint('Something shifts, high in the roof.', 4);
}
function updateBoulders(dt, t) {
  for (const b of boulders) {
    if (!S.fallen) { const w = b.wobble ? Math.max(0, 1 - (t - b.wobble) / 1.4) : 0; b.y = b.y0 + b.sag; b.mesh.position.set(b.x + Math.sin(t * 30) * 2.5 * w, Y(b.y), -30); b.mesh.rotation.set(0, 0, b.rot + Math.sin(t * 25) * .03 * w); continue; }
    if (t < b.delay || b.settled) { if (b.settled) b.mesh.position.set(b.target.x, Y(b.target.y), -30); else b.mesh.position.set(b.x + Math.sin(t * 40) * 3, Y(b.y), -30); continue; }
    b.vy += GRAV * .9 * dt; b.y += b.vy * dt; b.x += (b.target.x - b.x) * Math.min(1, dt * 1.6); b.mesh.rotation.z += dt * b.rot * 3;
    if (b.y >= b.target.y) { if (b.bounce < 1 && b.vy > 300) { b.y = b.target.y; b.vy = -b.vy * .22; b.bounce++; A.fire('crash'); S.shake = Math.max(S.shake, .45); spawnDust(25, b.target.x - 60, b.target.x + 60); }
      else { b.y = b.target.y; b.x = b.target.x; b.vy = 0; b.settled = true; b.mesh.rotation.z = b.rot;
        if (b.step) { const s = b.step, cx = P.x + P.w / 2; if (P.onGround && cx >= s.x0 && cx <= s.x1 && P.y + P.h > s.top) P.y = s.top - P.h; }   // she ends up on it, never inside it
        if (boulders.every(q => q.settled)) { hint('The fallen stone makes a way up.', 5); log('steps', {}); } } }
    b.mesh.position.set(b.x, Y(b.y), -30);
  }
}

// ---------- loop ----------
let last = performance.now(), camX = 0, camY = LIP_Y - 300, zoom = 1;   // camX/camY: the world point at the top left of the screen at zoom 1; zoom < 1 pulls the camera back
const now = () => performance.now() / 1000, lerp = (a, b, t) => a + (b - a) * t, clamp01 = v => Math.max(0, Math.min(1, v));
const LOG = []; function log(ev, d) { LOG.push({ t: +(now() - S.t0).toFixed(2), ev, ...d }); }
function hint(text, dur) { S.hint = text; S.hintUntil = now() + dur; }
function update(dt) {
  const t = now(); move(dt, t);
  const cx = P.x + P.w / 2;
  if (!S.inside && cx > XL + 4 && P.y + P.h > LIP_Y + 20) { S.inside = true; S.idleHintAt = t + 14; log('fell', {}); setTimeout(() => hint('The way you came is far above. Another opening, high on the far side.', 6), 1400); }
  if (S.inside && !S.fallen && t > S.idleHintAt && S.shakes === 0) { hint('The chamber is very still. Stomp (S), or call out (E).', 6); S.idleHintAt = t + 30; }
  if (!S.out && cx > XR + 160 && P.y + P.h <= LIP_Y + 2) { S.out = true; A.fire('out'); hint('Out. (R to try it again)', 30); log('out', { shakes: S.shakes }); }
  updateBoulders(dt, t);
  for (let i = 0; i < DUST_N; i++) { const d = dust[i]; if (!d.live) continue; d.vy += 120 * dt; d.y += d.vy * dt; d.x += d.vx * dt; if (d.y > bowl(d.x)) d.live = false; dustPos[i * 3] = d.live ? d.x : 0; dustPos[i * 3 + 1] = d.live ? Y(d.y) : 99999; dustPos[i * 3 + 2] = d.z; }
  dustGeo.attributes.position.needsUpdate = true;
  S.shake = Math.max(0, S.shake - dt);
  // in the passages the camera follows her closely; inside the sphere it pulls back so the whole chamber, roof and all, is in view
  const inRoom = cx > XL + 4 && cx < XR - 4 && P.y + P.h > LIP_Y + 4 || P.mantle;
  const zt = inRoom ? .6 : 1; zoom += (zt - zoom) * Math.min(1, dt * 1.6);
  const vw = W / zoom, vh = H / zoom, fx = cx - vw * (P.face > 0 ? .42 : .58), fy = (P.mantle ? P.mantle.top : P.y + P.h) - vh * .62;
  const rx = CX - vw / 2 + (cx - CX) * .15, ry = CY - vh / 2 + 20, k = clamp01((1 - zoom) / .4);
  const tx = lerp(fx, rx, k), ty = lerp(fy, ry, k);
  camX += (tx - camX) * Math.min(1, dt * 3); camY += (ty - camY) * Math.min(1, dt * 3);
  glowLight.position.set(XR + 120, Y(LIP_Y - 60), 20); glowLight.intensity = S.fallen ? 6000 : 0;
}
function render(t) {
  const sh = S.shake > 0 ? S.shake * 14 : 0, ox = (Math.random() - .5) * sh, oy = (Math.random() - .5) * sh;
  const mx = camX + W / zoom / 2 + ox, my = camY + H / zoom / 2 + oy;   // the world point at the centre of the screen
  camera.position.set(mx, Y(my), DIST / zoom); camera.lookAt(mx, Y(my), 0); renderer.render(scene, camera);
  ctx.clearRect(0, 0, W, H); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); drawVeyra(t, mx, my); ctx.restore();
  const v = ctx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const h = document.getElementById('hint'), txt = t < S.hintUntil ? S.hint : ''; if (h.textContent !== txt) h.textContent = txt;
}
function frame(ts) { const dt = Math.min(.033, (ts - last) / 1000); last = ts; if (S.mode === 'play') update(dt); render(now()); requestAnimationFrame(frame); }
requestAnimationFrame(frame);

function reset() {
  Object.assign(S, { mode: 'play', shakes: 0, needed: 3 + (Math.random() < .5 ? 1 : 0), fallen: false, lastShake: -9, inside: false, out: false, shake: 0, t0: now(), hint: '', hintUntil: 0 });
  Object.assign(P, { x: 40, y: LIP_Y - 84, vx: 0, vy: 0, onGround: true, face: 1, mantle: null, stomp: 0, call: 0 });
  boulders.forEach(b => Object.assign(b, { x: b.x0, y: b.y0, sag: 0, vy: 0, settled: false, bounce: 0, wobble: 0 }));
  dust.forEach(d => d.live = false); hint('A passage east. Something opens ahead.', 5); log('start', { needed: S.needed });
}
boulders.forEach(b => b.x0 = b.x);
document.getElementById('go').onclick = () => { A.init(); document.getElementById('title').hidden = true; reset(); };
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', KeyW: 'jump', ArrowUp: 'jump' };
addEventListener('keydown', e => {
  if (S.mode === 'title') { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); document.getElementById('go').click(); } return; }
  const k = KEYMAP[e.code]; if (k) { e.preventDefault(); if (k === 'jump' && !keys.jump) jumpQueued = true; keys[k] = true; return; }
  if ((e.code === 'KeyS' || e.code === 'ArrowDown') && !e.repeat) { e.preventDefault(); if (P.onGround && !P.mantle && P.stomp <= 0) { P.stomp = .38; A.fire('stomp'); S.shake = Math.max(S.shake, .18); rattle('stomp'); } }
  if (e.code === 'KeyE' && !e.repeat) { e.preventDefault(); if (P.call <= 0 && !P.mantle) { P.call = 1.4; A.fire('call'); rattle('call'); } }
  if (e.code === 'KeyR' && !e.repeat) reset();
});
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { keys.left = keys.right = keys.jump = false; });
window.__room = { S, P, keys, boulders, ground, reset, rattle, LOG, XL, XR, LIP_Y, STEPS, get jumpQueued() { return jumpQueued; }, set jumpQueued(v) { jumpQueued = v; } };
