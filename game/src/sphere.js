// The sphere room (deep ways): a great round chamber cut into the rock, entered two thirds of the way up by an old
// bridge that has fallen. v31 holds the gameplay (SPHERE in pilgrimage.html); this draws it with the caves' own rock,
// mapped with Y = -y. Each frame v31 sends the boulders' places as o.sphere.
import * as THREE from 'three';
import { makeWorld, addLight, trackGlow } from './core.js';
import { makeNoise, mulberry32, clamp } from './util.js';
import { mergeSafe, caveRockMat, cutStoneMat, worldUVBox, glowTex } from './materials.js';

export function buildSphere(name, S) {
  const w = makeWorld(name, y => -y), G = w.group, N = makeNoise(6262), R = mulberry32(62);
  const { CX, CY, R: RAD, RY, LIP_Y, XL, XR, PASS_CEIL, X0, X1, BRIDGE_L, BRIDGE_R } = S;
  w.ambient = .8; w.keyI = .35;
  const Y = y => -y;
  // the caves' rock: vertex colours for tone (cold slate, darker low down) under the rock texture, UVs laid out in world units
  const rockTone = (x, y, z, k = 1) => { const f = clamp((y - (CY - RY)) / (2 * RY), 0, 1), n = .85 + .3 * (N.fbm(x * .006, y * .006, z * .006, 4) * .5 + .5);
    return new THREE.Color().setRGB(.26, .32, .37).lerp(new THREE.Color(.09, .12, .15), f).multiplyScalar(k * n); };
  function dress(g, k = 1, uvAxis = 'xy') { const p = g.attributes.position, col = [], uv = [];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = -p.getY(i), z = p.getZ(i), c = rockTone(x, y, z, k); col.push(c.r, c.g, c.b);
      uv.push(uvAxis === 'xz' ? x / 160 : (x + z * .6) / 160, uvAxis === 'xz' ? z / 160 : (-y + z * .3) / 160); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }

  // the back half of the sphere, seen from inside, roughened, with ledges of strata running round it
  { const g = new THREE.SphereGeometry(RAD + 6, 120, 80, Math.PI, Math.PI), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)); const n = N.fbm(v.x * .01, v.y * .01, v.z * .01, 5), strata = Math.sin(v.y * .09 + N(v.x * .01, v.z * .01, 3) * 2) * .012;
      v.multiplyScalar(1 + n * .07 + strata); p.setXYZ(i, v.x + CX, v.y * RY / RAD - CY, v.z); }   // an ellipsoid: as wide and deep as before, less tall
    g.computeVertexNormals(); dress(g, 1);
    const m = new THREE.Mesh(g, caveRockMat.clone()); m.material.side = THREE.BackSide; G.add(m); }
  // the rock toward the camera: one opening traced round the sphere and both passages
  { const sh = new THREE.Shape(), A = X0 - 700, B = X1 + 700; sh.moveTo(A, Y(-700)); sh.lineTo(B, Y(-700)); sh.lineTo(B, Y(1500)); sh.lineTo(A, Y(1500)); sh.closePath();
    const ang = (x, y) => Math.atan2((Y(y) - Y(CY)) / RY, (x - CX) / RAD), xt = s => CX + s * RAD * Math.sqrt(1 - ((PASS_CEIL - CY) / RY) ** 2);
    const h = new THREE.Path(); h.moveTo(A + 100, Y(LIP_Y)); h.lineTo(XL, Y(LIP_Y)); h.absellipse(CX, Y(CY), RAD, RY, ang(XL, LIP_Y), ang(XR, LIP_Y) + Math.PI * 2, false);
    h.lineTo(B - 100, Y(LIP_Y)); h.lineTo(B - 100, Y(PASS_CEIL)); h.lineTo(xt(1), Y(PASS_CEIL)); h.absellipse(CX, Y(CY), RAD, RY, ang(xt(1), PASS_CEIL), ang(xt(-1), PASS_CEIL), false);
    h.lineTo(A + 100, Y(PASS_CEIL)); h.closePath(); sh.holes.push(h);
    const g = new THREE.ShapeGeometry(sh, 64), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 40 + N(p.getX(i) * .01, p.getY(i) * .01, 2) * 12);
    g.computeVertexNormals(); dress(g, .45); G.add(new THREE.Mesh(g, caveRockMat)); }
  // the passages in and out: floor, roof and back wall running into the dark, rough-surfaced
  { const list = [], box = (bw, bh, bd, x, y, z, k) => { const g = worldUVBox(bw, bh, bd), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + N(p.getX(i) * .02 + x * .01, p.getZ(i) * .02, 4) * 8);
      g.translate(x, y, z); g.computeVertexNormals(); const t = dress(g.index ? g.toNonIndexed() : g, k); list.push(t); };
    for (const [a, b] of [[X0 - 400, XL], [XR, X1 + 400]]) { const len = b - a, mid = (a + b) / 2;
      box(len, 400, 300, mid, Y(LIP_Y + 200), -110, .8); box(len, 300, 300, mid, Y(PASS_CEIL - 150), -110, .55); box(len, PASS_CEIL - LIP_Y + 300, 40, mid, Y((LIP_Y + PASS_CEIL) / 2), -250, .5); }
    G.add(new THREE.Mesh(mergeSafe(list), caveRockMat)); }
  // the old bridge: cut-stone stubs on either side, their ends broken off; the rest lies in pieces on the floor
  { const list = [], deck = 28, DZ = 120;
    const stub = (a, b, endLeft) => { const len = b - a, g = worldUVBox(len, deck, DZ); g.translate((a + b) / 2, Y(LIP_Y + deck / 2), -10);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), atEnd = endLeft ? x < a + 2 : x > b - 2; if (atEnd) p.setX(i, x + (endLeft ? 1 : -1) * (R() * 26)); }   // ragged broken end
      g.computeVertexNormals(); list.push(g);
      for (let k = 0; k < 3; k++) { const pw = 16 + R() * 14, g2 = worldUVBox(pw, deck + 10, 14); g2.translate(endLeft ? a + 8 + k * 22 : b - 8 - k * 22, Y(LIP_Y - 6), -10 + DZ / 2 - 6); list.push(g2);   // a low parapet, broken
        const g3 = worldUVBox(pw, deck + 10, 14); g3.translate(endLeft ? a + 8 + k * 22 : b - 8 - k * 22, Y(LIP_Y - 6), -10 - DZ / 2 + 6); list.push(g3); }
      const corbel = worldUVBox(46, 60, DZ - 10); corbel.translate(endLeft ? b - 23 : a + 23, Y(LIP_Y + deck + 30), -10); list.push(corbel); };
    stub(BRIDGE_L[0], BRIDGE_L[1], false); stub(BRIDGE_R[0], BRIDGE_R[1], true);
    // fallen sections of the deck, broken and tilted on the floor (set back, so they read as scenery, not footing)
    for (let k = 0; k < 6; k++) { const x = CX - 420 + k * 160 + R() * 40, len = 50 + R() * 70, g = worldUVBox(len, deck, 40 + R() * 50);
      g.rotateZ((R() - .5) * 1.1); g.rotateY((R() - .5) * .6); const fy = S.bowl(x) - 12; g.translate(x, Y(fy), -170 - R() * 120); list.push(g); }
    list.forEach((g, gi) => { const p = g.attributes.position, col = []; for (let i = 0; i < p.count; i++) { const n = .8 + .25 * (N.fbm(p.getX(i) * .02, p.getY(i) * .02, p.getZ(i) * .02 + gi, 3) * .5 + .5); col.push(.62 * n, .68 * n, .72 * n); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); });
    const m = new THREE.Mesh(mergeSafe(list), cutStoneMat); G.add(m); }
  // loose rock on the floor of the bowl
  { const list = []; for (let i = 0; i < 30; i++) { const x = CX - RAD * .7 + R() * RAD * 1.4, sz = 6 + R() * 20, z = -40 - R() * 300, fy = CY + RY * Math.sqrt(Math.max(0, 1 - ((x - CX) / RAD) ** 2 - (z / RAD) ** 2 * .4));
      const g = new THREE.IcosahedronGeometry(sz, 1); g.scale(1 + R(), .55 + R() * .3, 1); g.translate(x, Y(fy) + sz * .2, z); list.push(dress(g.toNonIndexed(), .8)); }
    G.add(new THREE.Mesh(mergeSafe(list), caveRockMat)); }

  // the boulders (moved each frame from v31's state)
  const meshes = S.boulders.map((b, i) => { const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.set(p.getX(k), p.getY(k), p.getZ(k)); const n = N.fbm(v.x * 1.4 + i * 3, v.y * 1.4, v.z * 1.4, 4), f = N(v.x * 5 + i, v.y * 5, v.z * 5, 2);
      v.multiplyScalar(.82 + n * .3 + f * .06); if (v.y > .55) v.y = .55 + (v.y - .55) * .35; p.setXYZ(k, v.x * b.rx, v.y * b.ry, v.z * b.rx * .9); }
    g.computeVertexNormals(); const t = g.toNonIndexed(); const pp = t.attributes.position, col = [], uv = [];
    for (let k = 0; k < pp.count; k++) { const n = .8 + .3 * (N.fbm(pp.getX(k) * .03 + i, pp.getY(k) * .03, pp.getZ(k) * .03, 3) * .5 + .5); col.push(.46 * n, .47 * n, .46 * n); uv.push((pp.getX(k) + pp.getZ(k) * .7) / 120 + i, pp.getY(k) / 120); }
    t.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(t, caveRockMat); m.position.set(b.x0, Y(b.y0), -30); G.add(m); return m; });
  w.updates.push((t, o) => { const st = o.sphere; if (!st) return; st.boulders.forEach((b, i) => { const m = meshes[i]; if (m) { m.position.set(b.mx, Y(b.my), -30); m.rotation.set(0, 0, b.rz || 0); } }); });

  // light: a crack in the roof above the boulders, a soft beam through it, the passages' cold breath, a low glow in the bowl
  addLight(w, { kind: 'spot', x: S.crackX, y: Y(CY - RY - 200), z: 120, ty: Y(CY - 60), color: 0xcfe3ee, dist: 1500, decay: 1.4, angle: .42, weight: 3, I: () => 9e4 });
  { const g = new THREE.CylinderGeometry(30, 210, 1200, 24, 1, true); g.translate(0, -600, 0);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'varying vec2 vUv;void main(){float e=smoothstep(0.0,0.5,vUv.x)*smoothstep(1.0,0.5,vUv.x);float v=smoothstep(0.0,0.6,vUv.y);gl_FragColor=vec4(vec3(0.66,0.82,0.9)*e*e*v*0.08,1.0);}' });
    const m = new THREE.Mesh(g, mat); m.position.set(S.crackX, Y(CY - RY - 20), -80); m.rotation.z = .03; G.add(m); }
  addLight(w, { kind: 'point', x: CX, y: Y(CY + 150), z: 180, color: 0x8fb4c8, dist: 1500, decay: 1.2, weight: 2, I: () => 9000 });
  [X0 + 120, X1 - 120].forEach(x => addLight(w, { kind: 'point', x, y: Y(LIP_Y - 80), z: -60, color: 0x9cc8dc, dist: 700, decay: 1.4, weight: 1.5, I: () => 9000 }));
  return w;
}
