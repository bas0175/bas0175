// Builds a horizontal world (the east road or the deep ways) in 3D from v31's own level data.
// Gameplay pieces (floors, ledges, pillars, shelves, rocks) sit on the play plane z = 0 exactly where v31 has them;
// everything else (back walls, roof, depth, light) is scenery.
import * as THREE from 'three';
import { C, GROUND, makeWorld, addLight, trackGlow } from './core.js';
import { makeNoise, mulberry32, smooth, lerp, clamp } from './util.js';
import { loftRock, rectOutline, boxUV } from './rockgen.js';
import { TEX, mergeSafe, cutStoneMat, caveRockMat, glowTex, BUMP, MASONRY, masonryMat, rockMat, darkRockMat, worldUVBox, rockGeo, driftPoints, glowShader, canvasTex, inscribe } from './materials.js';
import { buildGrove } from './grove.js';

const Y = y => GROUND - y;

export function buildHorizontal(name, D, X) {
  const w = makeWorld(name, y => GROUND - y), G = w.group, N = makeNoise(name === 'east' ? 4242 : 2424), R = mulberry32(name === 'east' ? 77 : 88);
  const W = D.W, X0 = -500, X1 = W + 500;
  const caves = D.caves || [], grove = D.grove;
  const caveK = x => { let k = 0; for (const [a, b] of caves) k = Math.max(k, smooth(a - 160, a + 120, x) * (1 - smooth(b - 120, b + 160, x))); return k; };
  const groveK = x => grove ? smooth(grove.a - 120, grove.a + 260, x) * (1 - smooth(grove.b - 220, grove.b + 260, x)) : 0;
  // the rooms behind doorways (the outpost's and the Assembly's): scenery keeps out of them
  const inRoom = (x, z) => z < -150 && [...(X.east && X.east.halls || []), ...(X.east && X.east.arches || [])].some(([a, w]) => x > a - 60 && x < a + w + 60);
  const hallK = x => [...(X.east && X.east.halls || []), ...(X.east && X.east.arches || [])].reduce((k, [a, w]) => Math.max(k, smooth(a - 140, a + 10, x) * (1 - smooth(a + w - 10, a + w + 140, x))), 0);
  const depth = x => lerp(lerp(560, 330, caveK(x)), 1050, groveK(x));
  const roof = x => lerp(lerp(400, 355, caveK(x)), 900, groveK(x)) + N(x * .004, 3, 1) * 30;
  w.roof = roof; w.depth = depth;
  // stretches of wall kept plain (no inscriptions): the bell gate, and the Assembly gate where the call is sung
  // the deep ways: the further in, the fewer inscriptions; normal again toward either end
  const insK = x => X.east ? 1 : 1 - .97 * smooth(.06, .44, Math.min(x, W - x) / W);
  const isPlain = x => !!X.east && [X.east.bellZone, X.east.gateZone].some(z => z && x > z[0] && x < z[1]);

  // ---------- floors and the gaps between them ----------
  const floors = D.floors.slice().sort((a, b) => a[0] - b[0]);
  const gaps = []; for (let i = 0; i < floors.length - 1; i++) if (floors[i + 1][0] > floors[i][1] + 2) gaps.push([floors[i][1], floors[i + 1][0], i]);
  const lipW = z => .1 + .9 * smooth(30, 170, Math.abs(z - 10));
  const lip = (g, z, side) => (side ? g[1] : g[0]) + (N(z * .011, g[2] * 3.1 + side * 7, 7.7) * 60 + N(z * .05, g[2] * 1.3 + side, 2.2) * 12) * lipW(z);
  const lipAt = lip;
  const gapsNear = x => gaps.filter(g => x > g[0] - 120 && x < g[1] + 120);
  const isFloorX = x => floors.some(([a, b]) => x >= a && x <= b);

  // ---------- the cave shell: floor toward the camera, back wall, roof ----------
  {
    const xs = []; for (let x = X0; x <= X1; x += 18) xs.push(x);
    for (const g of gaps) for (let x = g[0] - 90; x <= g[1] + 90; x += 6) xs.push(x);
    xs.sort((a, b) => a - b);
    const ROWS = 84, pos = [], col = [], uv = [], idx = [];
    const tmpN = new THREE.Vector2();
    for (const x of xs) {
      const Dd = depth(x) + 460 * hallK(x), Hh = roof(x), F = 520, ck = caveK(x);   // deeper behind the Assembly's halls, so they have room to run back
      const pts = [[F, 0], [140, 0], [0, 0], [-.35 * Dd, 0], [-.62 * Dd, .015 * Hh], [-.86 * Dd, .1 * Hh], [-1 * Dd, .38 * Hh], [-.97 * Dd, .68 * Hh], [-.78 * Dd, .92 * Hh], [-.4 * Dd, 1.0 * Hh], [.1 * Dd, .99 * Hh], [F + 200, .93 * Hh]];
      const P = new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal').getSpacedPoints(ROWS - 1);
      const near = gapsNear(x); let acc = 0;
      for (let j = 0; j < ROWS; j++) {
        const p = P[j], q = P[Math.min(ROWS - 1, j + 1)], o = P[Math.max(0, j - 1)];
        tmpN.set(-(q.z - o.z), q.y - o.y).normalize();
        const isFloor = p.y < 2;
        const strip = isFloor ? smooth(70, 260, Math.abs(p.z - 10)) : 1;
        const amp = isFloor ? 24 * strip : lerp(90, 60, p.y / Hh) * (1 + ck * .4);
        const d = N.fbm(x * .0035, p.y * .004, p.z * .004, 5) * amp * 2 + (isFloor ? 0 : Math.abs(N(x * .011, p.y * .011, p.z * .011)) * -40);
        let y = p.y + tmpN.y * d, z = p.z + tmpN.x * d, dep = 0;
        if (isFloor) {
          let dIn = -1e9; for (const g of near) dIn = Math.max(dIn, Math.min(x - lip(g, z, 0), lip(g, z, 1) - x));
          if (dIn > 0) { dep = Math.min(1400, dIn * 7 + dIn * dIn * .09); y = -dep + N(x * .03, z * .03, dep * .01) * 40 * smooth(0, 25, dIn); z += N(x * .02, dep * .01, 5) * 30 * smooth(0, 40, dIn); }
          else if (dIn > -28) y -= (1 + dIn / 28) * 14 * Math.abs(N(x * .08, z * .08, 1));
          else y = Math.max(y, -40);
        }
        if (j > 0) acc += Math.hypot(P[j].y - P[j - 1].y, P[j].z - P[j - 1].z);
        pos.push(x, y, z); uv.push(x / 240, acc / 240);
        const shade = .55 + .45 * clamp(.5 + N.fbm(x * .002 + 50, p.y * .002, p.z * .002, 3), 0, 1);
        const c = new THREE.Color().setRGB(.16 * shade, .205 * shade, .25 * shade).multiplyScalar((1 - ck * .3) * 1.7);
        if (isFloor) c.multiplyScalar(.82 * Math.exp(-dep / 380));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ROWS - 1; j++) { const a = i * ROWS + j, b = a + ROWS; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    G.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.shell, roughness: .93, bumpMap: TEX.shellBump, bumpScale: 3, side: THREE.DoubleSide })));
  }

  // ---------- masonry back walls where people have built (outside the caves and the chamber) ----------
  {
    const geos = [[], [], []];
    // openings in the Assembly's wall: doorways into halls that run back out of sight, and a high gallery
    const E0 = X.east || {}, openings = [...(E0.halls || []).map(([x, w, h]) => ({ x, w, y0: 0, y1: h, hall: true })),
      ...(E0.gallery ? [{ x: E0.gallery[0], w: E0.gallery[1], y0: E0.gallery[2], y1: E0.gallery[2] + E0.gallery[3] }] : [])];
    for (let x = X0; x < X1;) {
      let cw = 80 + R() * 200;
      const at = openings.find(o => Math.abs(x - o.x) < .5), cut = openings.find(o => x < o.x - .5 && x + cw > o.x);
      if (at) cw = at.w; else if (cut) cw = cut.x - x;
      const cx = x + cw / 2; x += cw;
      if (caveK(cx) > .4 || groveK(cx) > .05) continue;
      const zb = -.58 * depth(cx) - R() * 20, top = roof(cx) * .97;
      if (at) at.zb = zb;
      for (let y = 0; y < top;) {
        if (at && y >= at.y0 - .5 && y < at.y1) { y = at.y1; continue; }
        let bh = Math.min(top - y, 50 + R() * 170); if (at && y < at.y0) bh = Math.min(bh, at.y0 - y); if (bh < 20 && !(at && y + bh >= at.y0 - .5)) break;
        const g = worldUVBox(cw - 3, bh - 3, 40 + R() * 30); g.translate(cx, y + bh / 2, zb + (R() - .5) * 14);
        const plain = isPlain(cx);
        const k = !plain && R() < .176 * insK(cx) && bh > 60 && cw > 90 ? 2 : R() < .5 ? 0 : 1; geos[k].push(g); y += bh;
      }
    }
    geos.forEach((list, k) => { if (list.length) G.add(new THREE.Mesh(mergeSafe(list), masonryMat(k, 0xc3d2dc))); });
    // behind each doorway, a hall: floor, walls and roof running back into the dark, a dim lamp far down it;
    // behind the gallery, a shallow room with its own faint light. Framed with pilasters and a lintel.
    const inner = [], frame = [], lampOrb = new THREE.MeshStandardMaterial({ color: 0xfff1da, emissive: 0xffd9a8, emissiveIntensity: 1.6, roughness: .4 });
    openings.forEach((o, i) => {
      if (o.zb == null) return;
      const L = o.hall ? 560 : 150, cx = o.x + o.w / 2, z0 = o.zb, h = o.y1 - o.y0;
      const box = (w, hh, d, x, y, z, list = inner) => { const g = worldUVBox(w, hh, d); g.translate(x, y, z); list.push(g); };
      box(o.w + 60, 8, L, cx, o.y0 - 4, z0 - L / 2);                       // floor
      box(30, h + 40, L, o.x - 15, o.y0 + h / 2, z0 - L / 2); box(30, h + 40, L, o.x + o.w + 15, o.y0 + h / 2, z0 - L / 2);   // walls
      box(o.w + 60, 30, L, cx, o.y1 + 15, z0 - L / 2);                     // roof
      box(o.w + 60, h + 40, 30, cx, o.y0 + h / 2, z0 - L - 15);            // the far end
      if (o.hall) { box(o.w * .5, h * .7, 12, o.x + o.w * .25, o.y0 + h * .35, z0 - L * .55);   // a side door partway down, half in shadow
        [-1, 1].forEach(sd => { const c = new THREE.CylinderGeometry(11, 13, h, 12); c.translate(sd < 0 ? o.x - 8 : o.x + o.w + 8, h / 2, z0 + 26); frame.push(c); }); }
      box(o.w + 56, 30, 70, cx, o.y1 + 15, z0 + 22, frame);                // lintel
      if (!o.hall) box(o.w + 40, 12, 60, cx, o.y0 + 6, z0 + 20, frame);   // the gallery's sill
      const ly = o.y0 + Math.min(h - 30, 120), lz = z0 - L * .7, lx = o.x + o.w - 16;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 12), lampOrb); orb.position.set(lx, ly, lz); G.add(orb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd7a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8 })); glow.position.set(lx, ly, lz + 4); glow.scale.set(26, 26, 1); G.add(glow);
      addLight(w, { kind: 'point', x: lx - 20, y: ly, z: lz + 20, color: 0xffa860, dist: o.hall ? 420 : 220, decay: 1.4, weight: .9, I: t => (o.hall ? 300 : 160) * (.9 + .1 * Math.sin(t * 2.3 + i)) });
    });
    if (inner.length) { G.add(new THREE.Mesh(mergeSafe(inner), masonryMat(0, 0x8a98a4))); G.add(new THREE.Mesh(mergeSafe(frame), masonryMat(1, 0xb4c2cc))); }
  }

  // ---------- gameplay pieces on the play plane ----------
  const mergeAdd = (list, mat, def) => { if (list.length) { const m = new THREE.Mesh(mergeSafe(list, def), mat); G.add(m); return m; } };
  // Blocks on the play plane (cut stone on the road, raw rock in the caves) all come from rectangles; each one gets its
  // own shape around its unchanged walking surface: sides cut in at different slants, a chipped corner now and then,
  // its own depth, roundness and tint, sometimes two stacked courses, loose stones at the foot.
  let ruinNext = false;
  const variedOutline = (x, bot, w, h, r) => {
    const top = bot + h, ins = Math.min(w * .12, 4 + r() * 10), big = ruinNext ? 2.2 : 1, chip = (ruinNext || r() < .45) ? (4 + r() * 7) * big : 0, chipR = r() < .45 ? (4 + r() * 7) * big : 0, pts = []; ruinNext = false;
    if (chip) pts.push({ x: x + chip, y: top, top: true }, { x: x + r() * 2, y: top - chip, top: false }); else pts.push({ x, y: top, top: true });
    const n = 1 + Math.floor(r() * 2); for (let i = 1; i <= n; i++) pts.push({ x: x + r() * ins, y: top - h * i / (n + 1), top: false });
    pts.push({ x: x + r() * ins, y: bot, top: false }, { x: x + w - r() * ins, y: bot, top: false });
    for (let i = n; i >= 1; i--) pts.push({ x: x + w - r() * ins, y: top - h * i / (n + 1), top: false });
    if (chipR) pts.push({ x: x + w - r() * 2, y: top - chipR, top: false }, { x: x + w - chipR, y: top, top: true }); else pts.push({ x: x + w, y: top, top: true });
    return pts;
  };
  const tint = (hex, r, k = .14) => { const c = new THREE.Color(hex), f = 1 + (r() - .5) * 2 * k; c.r *= f * (1 + (r() - .5) * .06); c.g *= f; c.b *= f * (1 + (r() - .5) * .06); return c.getHex(); };
  const pebbles = [];
  const footStones = (x, w, r) => { const n = r() < .6 ? 1 + Math.floor(r() * 4) : 0; for (let i = 0; i < n; i++) { const sz = 4 + r() * 9, g = rockGeo(sz * (1 + r() * .6), sz * (.5 + r() * .4), sz, 2000 + Math.floor(r() * 1e5)); g.translate(x + (r() < .5 ? -r() * 14 : w + r() * 14), 0, -14 - r() * 30); pebbles.push(g); } };
  // Runs of blocks standing side by side on the ground (the deep ways' steps) are one set; each set gets a treatment:
  // 0 cut stone (the default below), 1 one weathered rock shaped like stairs, 2 a ruin (heavy chips, a fallen slab, rubble).
  const groups = arr => { const g = [], used = new Set(), byX = arr.map((b, i) => ({ b, i })).sort((p, q) => p.b.x - q.b.x);
    let cur = null; for (const e of byX) { const onGround = Math.abs(e.b.y + e.b.h - 440) < 2;
      if (cur && onGround && Math.abs(e.b.x - (cur[cur.length - 1].b.x + cur[cur.length - 1].b.w)) < 2) cur.push(e); else { if (cur && cur.length > 1) g.push(cur); cur = onGround ? [e] : null; } }
    if (cur && cur.length > 1) g.push(cur); return g; };
  const stairOutline = set => { const pts = [{ x: set[0].b.x + 4, y: 0, top: false }];
    set.forEach(({ b }, j) => { const t = Y(b.y), x0 = b.x, x1 = b.x + b.w;
      if (j === 0) pts.push({ x: x0, y: t * .55, top: false }); else pts.push({ x: x0, y: Y(set[j - 1].b.y), top: false }, { x: x0, y: t, top: false });
      pts.push({ x: x0 + 1, y: t, top: true }, { x: x1 - 1, y: t, top: true }); });
    const last = set[set.length - 1].b; pts.push({ x: last.x + last.w, y: Y(last.y) * .6, top: false }, { x: last.x + last.w - 6, y: 0, top: false }); return pts; };
  const styled = new Map(), monoliths = [], slabs = [];
  const setStyle = (arr, seed) => groups(arr).forEach((set, gi) => { const st = (gi + seed) % 3; set.forEach(e => styled.set(e.b, st));
    if (st === 1) { const r = mulberry32(9100 + seed * 13 + gi); monoliths.push(loftRock(stairOutline(set), -170 - r() * 80, 6, { amp: 9 + r() * 5, freq: .022 + r() * .012, bevel: 40 + r() * 20, corner: 18 + r() * 14, seed: 950 + seed * 10 + gi, colTop: tint(0xb2c4d2, r), colSide: tint(0x5a6e7c, r, .18) }));
      footStones(set[0].b.x, 0, r); const last = set[set.length - 1].b; footStones(last.x + last.w, 0, r); }
    if (st === 2) { const r = mulberry32(9500 + seed * 13 + gi), b = set[Math.floor(r() * set.length)].b, side = r() < .5 ? -1 : 1, len = 60 + r() * 50;
      const g = worldUVBox(len, 12 + r() * 8, 40 + r() * 20); g.rotateZ(side * (.35 + r() * .3)); g.translate(side < 0 ? set[0].b.x - len * .3 : set[set.length - 1].b.x + set[set.length - 1].b.w + len * .3, len * .22, -70 - r() * 40); slabs.push(g);
      for (let k = 0; k < 3; k++) footStones(set[0].b.x + r() * 200, 0, r); } });
  // ledges: cut stone blocks
  {
    const list = [];
    setStyle(D.ledges, 0);
    D.ledges.forEach((l, k) => {
      if (styled.get(l) === 1) return;   // part of a rock staircase
      const r = mulberry32(7100 + k * 31), bot = Y(l.y + l.h), z0 = -130 - r() * 90, ruin = styled.get(l) === 2;
      const o = { amp: (ruin ? 7 : 3) + r() * 4, freq: .03 + r() * .03, bevel: 18 + r() * 26, corner: (ruin ? 2 : 6) + r() * 12, seed: 40 + k, ruin, colTop: tint(0xffffff, r, .08), colSide: tint(0xb4c2cc, r), colBottom: 0x55636d };
      if (!ruin && l.h > 50 && r() < .5) {   // two courses: a lower stone set slightly in, the upper one carrying the walking surface
        const split = l.h * (.4 + r() * .2);
        list.push(loftRock(variedOutline(l.x + 3 + r() * 6, bot, l.w - 6 - r() * 10, split - 1.5, r).map(p => ({ ...p, top: false })), z0 + 10, 2, { ...o, seed: 70 + k, colTop: o.colSide }));
        list.push(loftRock(variedOutline(l.x, bot + split, l.w, l.h - split, r), z0, 6, o));
      } else { ruinNext = ruin; list.push(loftRock(variedOutline(l.x, bot, l.w, l.h, r), z0, 6, o)); }
      if (Math.abs(bot) < 2) footStones(l.x, l.w, r);
    });
    mergeAdd(list, cutStoneMat);
  }
  // pillars: old columns of stacked drums on the road, raw rock in the caves
  {
    const cols = [], rocks = [];
    D.pillars.forEach((k, i) => {
      const r = mulberry32(4000 + i), top = Y(k.y), bot = -760, cx = k.x + k.w / 2;
      if (caveK(cx) > .5) { rocks.push(loftRock(rectOutline(k.x, bot, k.w, top - bot), -150, 6, { amp: 9, bevel: 40, corner: 22, seed: 500 + i })); return; }
      for (let y = top; y > bot;) {
        const dh = 40 + r() * 34, first = y === top;
        const g = new THREE.CylinderGeometry(k.w / 2 - (first ? 1 : r() * 2), k.w / 2 - r() * 2, first ? dh : dh - 1.5, 14, 1); g.rotateY(r() * 6);
        if (first) { const p = g.attributes.position; for (let v = 0; v < p.count; v++) if (p.getY(v) > 0 && r() < .45) p.setY(v, p.getY(v) - 3 - r() * 8); g.computeVertexNormals(); }   // a broken top
        g.translate(cx + (r() - .5) * 3, y - dh / 2, -k.w / 2 + 2); cols.push(g); y -= dh;
      }
    });
    mergeAdd(cols, masonryMat(1, 0xd4e0e8)); mergeAdd(rocks, caveRockMat, [.36, .43, .49]);
  }
  // shelves jutting from the chasm walls
  {
    const list = D.plats.filter(q => !q.mush).map((q, k) => {
      const out = [{ x: q.x, y: Y(q.y), top: true }, { x: q.x + q.w, y: Y(q.y), top: true }];
      for (let j = 1; j < 10; j++) { const u = j / 10; out.push({ x: q.x + q.w * (1 - u), y: Y(q.y) - 6 - 42 * Math.pow(Math.sin(Math.PI * u), .8) }); }
      return loftRock(out, -170, 6, { amp: 8, bevel: 40, corner: 16, seed: 60 + k });
    });
    mergeAdd(list, caveRockMat, [.36, .43, .49]);
  }
  // boulders, rock slabs, stalagmites, low roofs, waystones
  {
    const rocks = [], dark = [];
    D.rocks.forEach((k, i) => { const g = rockGeo(k.w * .55, k.h, 46, 30 + i); g.translate(k.x + k.w / 2, Y(k.y + k.h), -40); rocks.push(g); });
    setStyle(D.caverocks, 1);
    D.caverocks.forEach((k, i) => { if (styled.get(k) === 1) return; const r = mulberry32(8300 + i * 17), top = Y(k.y), bot = Y(k.y + k.h); ruinNext = styled.get(k) === 2;
      rocks.push(loftRock(variedOutline(k.x, bot, k.w, top - bot, r), -150 - r() * 110, 6, { amp: 7 + r() * 7, freq: .025 + r() * .02, bevel: 34 + r() * 30, corner: 14 + r() * 18, seed: 600 + i, colTop: tint(0xb2c4d2, r), colSide: tint(0x5a6e7c, r, .18) }));
      if (Math.abs(bot) < 2) footStones(k.x, k.w, r); });
    D.stalag.forEach((k, i) => { const pts = []; for (let j = 0; j <= 10; j++) { const u = j / 10; pts.push(new THREE.Vector2((k.w / 2 + 5) * Math.pow(1 - u, .8) * (1 + .1 * Math.sin(u * 9 + i)), u * k.h)); }
      const g = new THREE.LatheGeometry(pts, 10); g.translate(k.x + k.w / 2, Y(k.y + k.h), -4); rocks.push(g); });
    D.lowceil.forEach((k, i) => { const top = roof(k.x + k.w / 2) + 30, bot = Y(k.y + k.h), out = rectOutline(k.x - 20, bot, k.w + 40, top - bot).map(p => ({ ...p, top: false }));
      dark.push(loftRock(out, -260, 8, { amp: 14, bevel: 50, corner: 24, seed: 700 + i, colTop: 0x3a4854, colSide: 0x3a4854, colBottom: 0x5a6c78 })); });
    (D.waystones || []).forEach((ws, i) => [[0, 0, 22, 14], [3, -12, 16, 12], [6, -22, 10, 10]].forEach(([dx, dy, ww, hh], j) => { const g = rockGeo(ww / 2, hh, ww / 2, 800 + i * 3 + j, false); g.scale(1, .5, 1); g.translate(ws.x + dx, Y(GROUND + dy - hh / 2), -30); rocks.push(g); }));
    mergeAdd(rocks, caveRockMat, [.36, .43, .49]); mergeAdd(dark, caveRockMat, [.25, .3, .34]);
    mergeAdd(pebbles, rockMat);   // loose stones at the foot of the blocks
    mergeAdd(monoliths, caveRockMat, [.36, .43, .49]); mergeAdd(slabs, masonryMat(1, 0xa8b6c0));
  }
  // end walls (the world stops in rock)
  { const a = rockGeo(300, 900, 900, 91, false); a.translate(-320, 200, -200); const b = rockGeo(300, 900, 900, 92, false); b.translate(W + 300, 200, -200); mergeAdd([a, b], darkRockMat); }

  // ---------- scenery: stalactites, boulders and stalagmites further back ----------
  {
    const cone = new THREE.ConeGeometry(1, 1, 7, 3); cone.translate(0, .5, 0);
    const n = Math.round((X1 - X0) / 18), im = new THREE.InstancedMesh(cone, rockMat, n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(); let k = 0;
    const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), fgList = [];
    for (let i = 0; i < n; i++) {
      const x = X0 + R() * (X1 - X0), up = R() < .4, Dd = depth(x), ck = caveK(x);
      if (groveK(x) > .3 || (!up && R() > .12 + ck * .83)) continue;   // stalactites mostly in the caves; the built halls stay clean
      const z = up ? -200 - R() * Dd * .6 : 60 - R() * Dd * .8;
      if (up && !isFloorX(x)) continue;
      const h = up ? 30 + R() * 130 : (40 + R() * 150) * (1 + ck * .6), r = h * (.12 + R() * .1);
      if (up) { p.set(x, -4, z); q.identity(); } else { p.set(x, roof(x) * (z < -.6 * Dd ? .93 : 1) + 12, z); q.copy(flip); }
      s.set(r, h, r);
      if (!up && z > -280 && roof(x) - h < 330) {   // long enough to reach the play area: in front of her (foreground) or pushed well back
        if (R() < .35) { p.z = 70 + R() * 160; M.compose(p, q, s); fgList.push(M.clone()); continue; }
        p.z = -300 - R() * Dd * .4;
      }
      if (inRoom(p.x, p.z)) continue;
      M.compose(p, q, s); im.setMatrixAt(k++, M);
    }
    im.count = k; G.add(im);
    if (fgList.length) { const fim = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: 0x1b252d, roughness: .95, flatShading: true }), fgList.length); fgList.forEach((m, i) => fim.setMatrixAt(i, m)); w.fg.add(fim); }
    const boul = [];
    for (let i = 0; i < (X1 - X0) / 90; i++) { const x = X0 + R() * (X1 - X0); if (!isFloorX(x) || groveK(x) > .3) continue; const sz = 18 + R() * 60, g = rockGeo(sz * (1 + R()), sz * (.6 + R()), sz, 900 + i); const bz = -150 - R() * depth(x) * .6; if (inRoom(x, bz - sz)) continue; g.translate(x, -5, bz); boul.push(g); }
    mergeAdd(boul, rockMat);
  }

  // ---------- east: the outpost, the gates and the Assembly ----------
  if (X.east) {
    const E = X.east, list = [], ins = [];
    // the outpost's dwelling wall, with arched doorways
    { // the wall itself: one slab with the doorways and a few small windows cut through it
      const WIN = [[228, 40, 50], [430, 34, 44], [828, 40, 50], [1010, 36, 46]];   // x, width, height (sills at 250)
      const WX1 = 1130;   // the building ends short of the crevice (it opens at 1150)
      const wall = new THREE.Shape(); wall.moveTo(-200, 0); wall.lineTo(WX1, 0); wall.lineTo(WX1, 400); wall.lineTo(-200, 400); wall.closePath();
      E.arches.forEach(([x, aw]) => { const hh = 110, top = hh + aw * .45, h = new THREE.Path(); h.moveTo(x, 0); h.lineTo(x + aw, 0); h.lineTo(x + aw, hh); h.quadraticCurveTo(x + aw, top, x + aw / 2, top); h.quadraticCurveTo(x, top, x, hh); h.closePath(); wall.holes.push(h); });
      WIN.forEach(([x, ww, wh]) => { const h = new THREE.Path(); h.moveTo(x, 250); h.lineTo(x + ww, 250); h.lineTo(x + ww, 250 + wh - ww / 2); h.quadraticCurveTo(x + ww, 250 + wh, x + ww / 2, 250 + wh); h.quadraticCurveTo(x, 250 + wh, x, 250 + wh - ww / 2); h.closePath(); wall.holes.push(h); });
      const wg = new THREE.ExtrudeGeometry(wall, { depth: 60, bevelEnabled: false, curveSegments: 10 }); wg.translate(0, 0, -230);
      { const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 160, uv.getY(i) / 160); }
      list.push(wg);
      const frameMat = masonryMat(1, 0xc8d4dc), oldFrameMat = masonryMat(1, 0x6f7c86), inner = [], lampOrb = new THREE.MeshStandardMaterial({ color: 0xfff1da, emissive: 0xffd9a8, emissiveIntensity: 1.5, roughness: .4 });
      const box = (w2, h2, d2, x, y, z) => { const g = worldUVBox(w2, h2, d2); g.translate(x, y, z); inner.push(g); };
      // behind each doorway, rooms running back into the rock: a passage, a side door, and in two of them a lamp
      E.arches.forEach(([x, aw], i) => {
        const hh = 110, top = hh + aw * .45, L = [300, 240, 330][i % 3], z0 = -230, cx = x + aw / 2;
        if (i === 0 && E.deepDoor) {   // the old door to the deep ways: no room behind it, a stair going down into the dark
          const D2 = 640; box(30, top + 260, D2, x - 15, (top - 220) / 2, z0 - D2 / 2); box(30, top + 260, D2, x + aw + 15, (top - 220) / 2, z0 - D2 / 2); box(aw + 60, 30, D2, cx, top + 25, z0 - D2 / 2);
          for (let k = 0; k < 12; k++) box(aw + 30, 12, 54, cx, -6 - k * 20, z0 - 27 - k * 52);
          addLight(w, { kind: 'point', x: cx, y: -60, z: z0 - 260, color: 0x6fa8c8, dist: 520, decay: 1.4, weight: .8, I: () => 1600 });
          return; }
        box(aw + 60, 8, L, cx, -4, z0 - L / 2); box(30, top + 40, L, x - 15, (top + 40) / 2, z0 - L / 2); box(30, top + 40, L, x + aw + 15, (top + 40) / 2, z0 - L / 2);
        box(aw + 60, 30, L, cx, top + 25, z0 - L / 2); box(aw + 60, top + 40, 30, cx, (top + 40) / 2, z0 - L - 15);
        box(aw * .45, hh * .9, 12, x + aw * (i % 2 ? .75 : .25), hh * .45, z0 - L * .6);   // a doorway further in, half in shadow
        if (i !== 1) {
          const lx = x + aw * (i ? .2 : .8), ly = 92, lz = z0 - L * .45;
          const orb = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 12), lampOrb); orb.position.set(lx, ly, lz); G.add(orb);
          const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd7a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8 })); glow.position.set(lx, ly, lz + 4); glow.scale.set(28, 28, 1); G.add(glow);
          addLight(w, { kind: 'point', x: lx, y: ly, z: lz + 30, color: 0xffa860, dist: 380, decay: 1.4, weight: .9, I: (t, o) => 280 * (1 + 2.4 * (o.homeGlow || 0)) * (.92 + .08 * Math.sin(t * 2.1 + i)) });
        }
      });
      // behind the windows, a warm room light
      WIN.forEach(([x, ww, wh], i) => { const gl = new THREE.Mesh(new THREE.PlaneGeometry(ww * 2.4, wh * 1.8), new THREE.MeshBasicMaterial({ map: glowTex, color: i % 2 ? 0xffc890 : 0xffb070, transparent: true, opacity: i === 2 ? .35 : .7, blending: THREE.AdditiveBlending, depthWrite: false }));
        gl.position.set(x + ww / 2, 250 + wh / 2, -246); G.add(gl); const op = gl.material.opacity; w.updates.push((t, o) => { const g = o.homeGlow || 0; gl.material.opacity = Math.min(1, op * (1 + 2.5 * g)); gl.scale.setScalar(1 + .35 * g); });
        box(ww + 40, wh + 40, 10, x + ww / 2, 250 + wh / 2, -262); });   // the room's back wall, close behind
      G.add(new THREE.Mesh(mergeSafe(inner), masonryMat(0, 0x8a98a4)));
      E.arches.forEach(([x, aw]) => { const s = new THREE.Shape(), hh = 110, top = hh + aw * .45; s.moveTo(0, 0); s.lineTo(0, hh); s.quadraticCurveTo(0, top, aw / 2, top); s.quadraticCurveTo(aw, top, aw, hh); s.lineTo(aw, 0); s.closePath();
        const path = new THREE.CurvePath(); path.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, hh, 0))); path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, hh, 0), new THREE.Vector3(0, top, 0), new THREE.Vector3(aw / 2, top, 0))); path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(aw / 2, top, 0), new THREE.Vector3(aw, top, 0), new THREE.Vector3(aw, hh, 0))); path.add(new THREE.LineCurve3(new THREE.Vector3(aw, hh, 0), new THREE.Vector3(aw, 0, 0)));
        const old = E.deepDoor && x === E.arches[0][0];
        const f = new THREE.Mesh(new THREE.TubeGeometry(path, 40, old ? 8 : 7, 6), old ? oldFrameMat : frameMat); f.position.set(x, 0, -166); G.add(f);
        if (old) {   // age: a worn, darker frame, chunks broken out of it lying at its foot, the wall stained around it
          const p = f.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const n = N(p.getX(k) * .08, p.getY(k) * .08, 6); if (n > .25) p.setXYZ(k, p.getX(k) * .97, p.getY(k), p.getZ(k) - n * 6); } f.geometry.computeVertexNormals();
          const R3 = mulberry32(919), bits = [];
          for (let k = 0; k < 7; k++) { const g = worldUVBox(8 + R3() * 14, 6 + R3() * 10, 8 + R3() * 12); g.rotateY(R3() * 3); g.rotateZ((R3() - .5) * .8); g.translate(x - 20 + R3() * (aw + 40), 4, -150 + R3() * 50); bits.push(g); }
          G.add(new THREE.Mesh(mergeSafe(bits), oldFrameMat));
          const stain = new THREE.Mesh(new THREE.PlaneGeometry(aw + 120, top + 90), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: .55, depthWrite: false })); stain.position.set(x + aw / 2, top / 2 + 10, -168); G.add(stain); } });
      const sh = worldUVBox(80, 10, 50); sh.translate(E.shelfX, Y(334), -40); list.push(sh); }
    // inscription walls behind the bell gate and the Assembly gate
    const panelTex = (w2, h2) => { const t = new THREE.TextureLoader().load(TEX.INS_URL); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w2 / 300, h2 / 340); t.anisotropy = 8; return t; };
    E.walls.forEach(([x, ww], wi) => { const g = worldUVBox(ww, 420, 50); g.translate(x + ww / 2, 210, -175); list.push(g); if (isPlain(x + 10)) return;   // the walls at the bell gate and the Assembly gate stay plain, so the bells, the call and their lines read
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ww - 20, 140), new THREE.MeshStandardMaterial({ map: panelTex(ww - 20, 140), roughness: .85, emissive: 0x6fa0bc, emissiveMap: panelTex(ww - 20, 140), emissiveIntensity: .1 })); m.position.set(x + ww / 2, Y(171), -148); G.add(m); });
    if (E.gateInscr && !isPlain(E.gateInscr[0] + E.gateInscr[1] / 2)) { const [x, ww] = E.gateInscr; const m = new THREE.Mesh(new THREE.PlaneGeometry(ww, 150), new THREE.MeshStandardMaterial({ map: panelTex(ww, 150), roughness: .85 })); m.position.set(x + ww / 2, Y(345), -148); G.add(m); }
    // lintels over the doors, the altar
    E.lintels.forEach(([cx, y], i) => { const top = roof(cx) + 40, g = worldUVBox(90, top - Y(y), 150); g.translate(cx, (top + Y(y)) / 2, -40); (isPlain(cx) ? list : ins).push(g); });
    { const a = E.altar, g = worldUVBox(a.w, a.h, 70); g.translate(a.x + a.w / 2 - a.w / 2, Y(a.y + a.h / 2), -10); ins.push(g); }
    mergeAdd(list, masonryMat(0, 0xaebdc8)); mergeAdd(ins, masonryMat(2, 0xc0ccd5));
    // the cave-in (third cycle): a pile of fallen boulders from floor to roof that shuts the road, and once the
    // party has cleared it, broken stones pushed to the sides. v31 says which shows (o.rubble: 2 pile, 1 cleared, 0 none).
    if (E.rubble) {
      const RB = E.rubble, Rr = mulberry32(4690), cx = RB.x + RB.w / 2, top = roof(cx) + 10;
      const boulder = (w2, h2, d2, x, y, z, seed) => { const g = rockGeo(w2, h2, d2, seed, false); g.rotateY(Rr() * 6); g.rotateX((Rr() - .5) * .6); g.translate(x, y, z);
        const p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
        for (let i = 0; i < p.count; i++) { const u = clamp((p.getY(i) - y + h2) / (2 * h2), 0, 1); col.setRGB(.2, .25, .29).lerp(new THREE.Color(.5, .58, .64), u).multiplyScalar(.85 + Rr() * .3); c.set([col.r, col.g, col.b], i * 3); }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)); boxUV(g, 120); return g; };
      const pile = [], left = [];
      for (let i = 0; i < 70; i++) {                     // the pile: big stones low, smaller ones wedged up to the roof
        const u = Rr(), y = Math.pow(u, 1.3) * top, r = lerp(46, 16, y / top) * (.7 + Rr() * .6);
        const z = -260 + Rr() * 340, x = cx + (Rr() - .5) * (RB.w + 140) * (1 - .35 * y / top);
        pile.push(boulder(r * (1 + Rr() * .5), r * (.7 + Rr() * .4), r * (1 + Rr() * .4), x, Math.max(r * .4, y), z, 900 + i));
      }
      for (let i = 0; i < 22; i++) {                     // cleared: broken stones heaped at the sides and against the wall
        const side = Rr() < .5 ? -1 : 1, r = 8 + Rr() * 18, x = cx + side * (RB.w / 2 + 30 + Rr() * 110), z = -240 + Rr() * 200;
        left.push(boulder(r * 1.3, r * .7, r, x, r * .3, z, 1000 + i));
      }
      for (let i = 0; i < 8; i++) { const r = 5 + Rr() * 8; left.push(boulder(r * 1.2, r * .6, r, cx + (Rr() - .5) * RB.w, r * .2, -60 + Rr() * 40, 1100 + i)); }   // grit left on the road
      const pileM = new THREE.Mesh(mergeSafe(pile), caveRockMat), leftM = new THREE.Mesh(mergeSafe(left), caveRockMat);
      G.add(pileM, leftM); pileM.visible = leftM.visible = false;
      w.updates.push((t, o) => { pileM.visible = o.rubble === 2; leftM.visible = o.rubble === 1; });
    }
  }

  // ---------- the outpost's stream (v31 drawWater): it rises a little each cycle ----------
  if (X.east && X.east.stream) {
    const [a, b] = X.east.stream, len = b - a;
    const wm = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uLen: { value: len } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `varying vec2 vUv;uniform float uTime,uLen;float h(float x){return fract(sin(x*91.3)*47453.1);}
        void main(){float x=vUv.x*uLen,y=vUv.y;float lane=floor(y*12.0);float sp=36.0+h(lane)*30.0;
        float s=fract((x-uTime*sp)/(30.0+h(lane+2.0)*40.0)+h(lane+5.0));float glint=smoothstep(0.0,0.03,s)*smoothstep(0.12,0.035,s)*step(0.35,h(lane+9.0+floor((x-uTime*sp)/80.0)));
        float edge=smoothstep(0.0,0.18,y)*smoothstep(1.0,0.82,y);vec3 c=mix(vec3(0.03,0.05,0.07),vec3(0.10,0.17,0.22),y)+vec3(0.75,0.86,0.92)*glint*0.55*edge;
        gl_FragColor=vec4(c,0.92*edge+0.05);}` });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(len, 1), wm); water.rotation.x = -Math.PI / 2; water.position.set(a + len / 2, 1.2, 46); G.add(water);
    const cg = worldUVBox(len + 10, 6, 8); cg.translate(a + len / 2, 2, 22); mergeAdd([cg], masonryMat(0, 0xc8d4dc));
    const cb = worldUVBox(len + 10, 6, 8); cb.translate(a + len / 2, 2, 70); const curbB = new THREE.Mesh(cb, masonryMat(0, 0xc8d4dc)); G.add(curbB);
    {   // the spill: a curtain of water over the crevice lip, falling into the dark
      const fm = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec2 vUv;varying vec3 vP;uniform float uTime;float h(float x){return fract(sin(x*91.3)*47453.1);}
          void main(){float e=smoothstep(0.0,0.2,vUv.x)*smoothstep(1.0,0.8,vUv.x);float col=floor(vUv.x*10.0);float s=fract(vP.y*0.008+uTime*(1.6+h(col)*0.7)+h(col+3.0));
          float streak=smoothstep(0.0,0.08,s)*smoothstep(0.35,0.1,s);float fade=smoothstep(-700.0,-120.0,vP.y);gl_FragColor=vec4(vec3(0.72,0.88,0.95)*e*(0.3+0.85*streak)*fade,1.0);}` });
      const gS = gaps.find(g => Math.abs(g[0] - b) < 20), lip = gS ? Math.max(lipAt(gS, 32, 0), lipAt(gS, 60, 0)) : b, curtain = new THREE.PlaneGeometry(1, 720, 1, 24); curtain.translate(0, -360, 0);
      const front = new THREE.Mesh(curtain, fm); front.position.set(lip + 12, 2, 32); front.scale.x = 36; G.add(front);
      const side = new THREE.Mesh(curtain, fm); side.rotation.y = Math.PI / 2; side.position.set(lip + 4, 2, 60); side.scale.x = 80; G.add(side);
      const lipGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xbfe3f0, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
      lipGlow.rotation.x = -Math.PI / 2; lipGlow.position.set(lip - 6, 2, 60); lipGlow.scale.set(40, 90, 1); G.add(lipGlow);
      w.updates.push(t => { fm.uniforms.uTime.value = t; });
      addLight(w, { kind: 'point', x: lip + 10, y: -40, z: 90, color: 0x9cc8dc, dist: 360, decay: 1.4, weight: .4, I: () => 220 });
    }
    {   // its source: a fall from the dark of the roof into a stone basin behind the path; the water runs under a
        // slab where she walks and comes out as the stream. The fall stands behind her, so she passes in front of it.
      const fx = a - 34, zf = -78, top = roof(fx) + 10;   // left of the shelf and its marks, so nothing crosses the fall
      const fm = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec2 vUv;varying vec3 vP;uniform float uTime;float h(float x){return fract(sin(x*91.3)*47453.1);}
          void main(){float e=smoothstep(0.0,0.22,vUv.x)*smoothstep(1.0,0.78,vUv.x);float col=floor(vUv.x*12.0);float sp=1.5+h(col)*0.8;
          float s=fract(vP.y*0.006+uTime*sp+h(col+3.0));float streak=smoothstep(0.0,0.08,s)*smoothstep(0.35,0.1,s);
          float foot=1.0+0.6*smoothstep(60.0,0.0,vP.y);float a=e*(0.08+0.4*streak*(0.5+0.5*h(col+7.0)))*foot;gl_FragColor=vec4(vec3(0.72,0.88,0.95)*a,1.0);}` });
      const fallG = new THREE.PlaneGeometry(30, top, 1, 24); fallG.translate(fx, top / 2, zf);
      G.add(new THREE.Mesh(fallG, fm)); const back = fallG.clone(); back.translate(0, 0, -8); back.scale(.8, 1, 1); back.translate(fx * .2, 0, 0); G.add(new THREE.Mesh(back, fm));
      // the basin: a stone rim around dark water, foam where the fall lands
      const rim = [], bx0 = fx - 46, bx1 = fx + 50, bz0 = zf - 34, bz1 = -6;
      const box = (w2, h2, d2, x, y, z) => { const g = worldUVBox(w2, h2, d2); g.translate(x, y, z); rim.push(g); };
      box(bx1 - bx0 + 16, 10, 8, (bx0 + bx1) / 2, 5, bz0 - 4); box(8, 10, bz1 - bz0, bx0 - 4, 5, (bz0 + bz1) / 2); box(8, 10, bz1 - bz0, bx1 + 4, 5, (bz0 + bz1) / 2);
      box(bx1 - bx0 + 16, 6, 34, (bx0 + bx1) / 2, 3, 8);   // the slab over the culvert, level with the path
      mergeAdd(rim, masonryMat(1, 0xb4c2cc));
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(bx1 - bx0, bz1 - bz0), new THREE.MeshStandardMaterial({ color: 0x0d1b24, roughness: .15, metalness: .3 }));
      pool.rotation.x = -Math.PI / 2; pool.position.set((bx0 + bx1) / 2, 2, (bz0 + bz1) / 2); G.add(pool);
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xd8eef8, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
      foam.rotation.x = -Math.PI / 2; foam.position.set(fx, 3, zf + 4); foam.scale.set(70, 44, 1); G.add(foam);
      const mist = driftPoints(Array.from({ length: 30 }, () => ({ x: fx + (R() - .5) * 70, u: R(), z: zf + (R() - .5) * 50, ph: R() * 6, sp: .05 + R() * .05, s: 10 + R() * 14, a: .5 })), { color: [.75, .88, .95], y0: 0, y1: 70, sway: 18, alpha: .14 });
      trackGlow(mist.material); G.add(mist);
      w.updates.push(t => { fm.uniforms.uTime.value = t; foam.material.opacity = .45 + .12 * Math.sin(t * 5.3) * Math.sin(t * 2.1); });
      addLight(w, { kind: 'point', x: fx, y: 60, z: zf + 50, color: 0x9cc8dc, dist: 380, decay: 1.4, weight: .5, I: () => 240 });
    }
    w.updates.push((t, o) => { wm.uniforms.uTime.value = t; const width = 70 + 14 * (o.loop || 1); water.scale.y = width; water.position.z = 25 + width / 2; curbB.position.z = 25 + width - 70; });
  }

  // ---------- lamps: warm globes on stone posts ----------
  {
    const orbMat = new THREE.MeshStandardMaterial({ color: 0xfff1da, emissive: 0xffd9a8, emissiveIntensity: 2.2, roughness: .4 });
    const posts = [], flames = [];
    D.lamps.forEach((lx, i) => {
      const g = worldUVBox(18, 108, 18); g.translate(lx, 54, -60); posts.push(g);
      const cap = worldUVBox(26, 8, 26); cap.translate(lx, 110, -60); posts.push(cap);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 14), orbMat); orb.position.set(lx, Y(318), -60); G.add(orb);
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd7a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); f.position.set(lx, Y(318), -50); f.scale.set(30, 30, 1); G.add(f); flames.push({ f, i });
      const fl = (t) => .85 + .15 * Math.sin(t * 3.1 + i * 1.7) * Math.sin(t * 1.3 + i);
      const home = X.east && lx < 1150; addLight(w, { kind: 'point', x: lx, y: Y(318), z: -10, color: 0xffa860, dist: 380, decay: 1.35, weight: 1.4, I: (t, o) => 420 * fl(t) * (home ? 1 + 2 * (o.homeGlow || 0) : 1) });
    });
    if (posts.length) mergeAdd(posts, masonryMat(1, 0x8fa0ac));
    w.updates.push(t => flames.forEach(({ f, i }) => { const k = .85 + .15 * Math.sin(t * 3.1 + i * 1.7) * Math.sin(t * 1.3 + i); f.material.opacity = k; f.scale.setScalar(26 + 5 * k); }));
  }

  // ---------- light wells: openings in the roof, cold light to the floor ----------
  {
    const beamMat = (fadeLow = 1e-4) => new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 }, uTime: { value: 0 }, uFadeLow: { value: fadeLow } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'varying vec2 vUv;uniform float uI,uTime,uFadeLow;void main(){float e=smoothstep(0.0,0.5,vUv.x)*smoothstep(1.0,0.5,vUv.x);float v=smoothstep(0.0,uFadeLow,vUv.y)*mix(0.3,1.0,pow(vUv.y,0.8));float f=0.85+0.15*sin(uTime*0.7+vUv.x*9.0);gl_FragColor=vec4(vec3(0.66,0.82,0.9)*e*e*v*f*0.11*uI,1.0);}' });
    // where a well's light lands: the highest play surface under it (floor, shelf, pillar, ledge, rock). Over a chasm with
    // nothing beneath, the beam carries on down into the dark and fades, with no pool.
    const landing = x => {
      let best = null;
      const take = (y, a, b) => { if (best === null || y > best.y) best = { y, half: Math.min(x - a, b - x) }; };
      for (const [a, b] of floors) if (x >= a + 4 && x <= b - 4) take(0, a, b);
      for (const q of D.plats) if (!q.mush && x >= q.x + 4 && x <= q.x + q.w - 4) take(Y(q.y), q.x, q.x + q.w);
      for (const o of [...D.pillars, ...D.ledges, ...(D.rocks || []), ...(D.caverocks || []), ...(D.stalag || [])])
        if (o.y > 150 && x >= o.x + 4 && x <= o.x + o.w - 4) take(Y(o.y), o.x, o.x + o.w);
      return best;
    };
    const CHASM = -420;
    (D.shafts || []).forEach((s, i) => {
      const land = landing(s.x), base = land ? land.y : CHASM;
      const top = roof(s.x) + 10, len = top - base, z = -60, m = beamMat(land ? 1e-4 : .55), cyl = new THREE.CylinderGeometry(s.top / 2, s.bot / 2 * 1.2 * (land ? 1 : 1.25), len, 24, 1, true); cyl.translate(0, len / 2, 0);
      const beam = new THREE.Mesh(cyl, m); beam.position.set(s.x, base, z); G.add(beam);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0xe4f6fc, transparent: true })); hole.rotation.x = Math.PI / 2; hole.scale.set(s.top / 2, s.top / 2 * (s.id === 'oculus' ? 1 : .7), 1); hole.position.set(s.x, top - 2, z); G.add(hole);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xd8f0fa, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const pr = s.id === 'oculus' ? (X.east ? X.east.circle.r * 2.2 : s.bot * 1.5) : s.bot * 1.4; const pw = land ? Math.min(pr, land.half * 2.2) : pr; pool.rotation.x = -Math.PI / 2; pool.scale.set(pw, pw * .8, 1); pool.position.set(s.x, base + 1.5, z + 30); pool.visible = !!land; G.add(pool);
      const motes = driftPoints(Array.from({ length: 22 }, () => ({ x: s.x + (R() - .5) * s.bot * .6, u: R(), z: z + (R() - .5) * s.bot * .4, ph: R() * 6, sp: .015 + R() * .02, s: 1.4 + R() * 1.4, a: .7 })), { color: [.85, .94, .98], y0: base, y1: top, sway: 6, rise: false, alpha: .55 });
      trackGlow(motes.material); G.add(motes);
      w.updates.push((t, o) => { const I = o.shaftI ? o.shaftI[i] ?? s.base : s.base; m.uniforms.uI.value = I; m.uniforms.uTime.value = t; hole.material.opacity = .45 + .55 * I; pool.material.opacity = .55 * I; motes.material.uniforms.uAlpha.value = .55 * I; });
      if (s.id === 'oculus') {   // the Assembly's hanging orb lamp over the rite (from the reference painting)
        const oy = top - 150, orbM = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, emissive: 0xfff2dc, emissiveIntensity: 1, roughness: .3 });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(24, 28, 20), orbM); orb.position.set(s.x, oy, z); G.add(orb);
        const metal = new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: .5, metalness: .6 });
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, top - oy - 24, 6), metal); rod.position.set(s.x, (top + oy + 24) / 2, z); G.add(rod);
        [0, Math.PI / 2].forEach(r => { const ring = new THREE.Mesh(new THREE.TorusGeometry(24.6, .9, 6, 40), metal); ring.rotation.y = r; ring.position.copy(orb.position); G.add(ring); });
        const eq = new THREE.Mesh(new THREE.TorusGeometry(24.6, .9, 6, 40), metal); eq.rotation.x = Math.PI / 2; eq.position.copy(orb.position); G.add(eq);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff0d8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); halo.position.copy(orb.position); halo.scale.set(150, 150, 1); G.add(halo);
        w.updates.push((t, o) => { const I = o.shaftI ? o.shaftI[i] ?? s.base : s.base; orbM.emissiveIntensity = .4 + 2.4 * I; halo.material.opacity = .25 + .7 * I; });
        addLight(w, { kind: 'point', x: s.x, y: oy, z: z + 40, color: 0xfff0dc, dist: 700, decay: 1.2, weight: 3, I: (t, o) => 600 + 2200 * (o.shaftI ? o.shaftI[i] ?? s.base : s.base) });
      }
      addLight(w, { kind: 'spot', x: s.x, y: top, z, ty: base, color: 0xcfe3ee, dist: top * 2.2, decay: 1.5, angle: Math.atan2(s.bot * .9, top), weight: 1, I: (t, o) => 3.2e4 * (o.shaftI ? o.shaftI[i] ?? s.base : s.base) });
    });
  }

  // ---------- waterfalls, from the roof to the floor or down into a chasm ----------
  {
    const fallMat = () => new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `varying vec2 vUv;varying vec3 vP;uniform float uTime;float h(float x){return fract(sin(x*91.3)*47453.1);}
        void main(){float e=smoothstep(0.0,0.25,vUv.x)*smoothstep(1.0,0.75,vUv.x);float col=floor(vUv.x*14.0);float sp=1.4+h(col)*0.8;
        float s=fract(vP.y*0.006+uTime*sp+h(col+3.0));float streak=smoothstep(0.0,0.08,s)*smoothstep(0.35,0.1,s);
        float a=e*(0.10+0.55*streak*(0.5+0.5*h(col+7.0)));gl_FragColor=vec4(vec3(0.72,0.88,0.95)*a,1.0);}` });
    (D.waterfalls || []).filter(wf => !wf.spill).forEach(wf => {
      const cx = wf.x + wf.w / 2, onFloor = isFloorX(cx), top = roof(cx) + 10, bot = onFloor ? 0 : -900, m = fallMat();
      const g = new THREE.PlaneGeometry(wf.w * 1.15, top - bot, 1, 20); g.translate(cx, (top + bot) / 2, -24);
      const curtain = new THREE.Mesh(g, m); G.add(curtain);
      const bg = new THREE.PlaneGeometry(wf.w * .92, top - bot, 1, 20); bg.translate(cx, (top + bot) / 2, -34); G.add(new THREE.Mesh(bg, m));
      const mist = driftPoints(Array.from({ length: 28 }, () => ({ x: cx + (R() - .5) * wf.w * 2.2, u: R(), z: -24 + (R() - .5) * 70, ph: R() * 6, sp: .05 + R() * .05, s: 12 + R() * 16, a: .5 })), { color: [.7, .85, .92], y0: onFloor ? -6 : -500, y1: onFloor ? 60 : 40, sway: 20, alpha: .13 });
      trackGlow(mist.material); G.add(mist);
      w.updates.push(t => { m.uniforms.uTime.value = t; });
      addLight(w, { kind: 'point', x: cx, y: onFloor ? 40 : 120, z: 40, color: 0x9cc8dc, dist: 380, decay: 1.4, weight: .4, I: () => 260 });
    });
  }

  // ---------- crystals in the caves: half buried in the back wall, glowing out of rock sockets ----------
  {
    const cg = [], sockets = [], glow = []; w.crystals = [];
    (D.crystals || []).forEach((c, i) => {
      const r = mulberry32(1200 + i), Yc = Y(c.y), z = -.9 * depth(c.x) + 26 + r() * 20;
      w.crystals[i] = new THREE.Vector3(c.x, Yc, z);
      const sk = rockGeo(22 + r() * 10, 14 + r() * 8, 18, 1300 + i, false); sk.translate(c.x, Yc - 4, z - 6); sockets.push(sk);
      for (let k = 0; k < 5; k++) {   // crystals growing out of the socket, leaning out toward the room
        const hh = 8 + r() * 14, g = new THREE.ConeGeometry(2.2 + r() * 1.8, hh * 2.2, 5); g.translate(0, hh * .9, 0);
        g.rotateX(.5 + r() * .7); g.rotateZ((r() - .5) * 1.4); g.translate(c.x + (r() - .5) * 26, Yc + (r() - .5) * 12, z + 6 + r() * 6); cg.push(g);
      }
      const s2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x96e1f0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s2.position.set(c.x, Yc + 4, z + 14); s2.scale.set(54, 54, 1); G.add(s2); glow.push({ s: s2, i });
      addLight(w, { kind: 'point', x: c.x, y: Yc + 6, z: z + 50, color: 0x8fdcef, dist: 300, decay: 1.4, weight: .5, I: t => 200 * (.6 + .3 * Math.sin(t * 1.6 + i)) });
    });
    if (cg.length) { G.add(new THREE.Mesh(mergeSafe(cg), new THREE.MeshStandardMaterial({ color: 0xbff0fa, emissive: 0x7fd8ee, emissiveIntensity: 1.3, roughness: .25 }))); mergeAdd(sockets, caveRockMat, [.3, .36, .42]); }
    w.updates.push(t => glow.forEach(({ s: sp, i }) => { sp.material.opacity = .4 + .25 * Math.sin(t * 1.6 + i); }));
  }

  // ---------- mist low in the chasms, dust in the air ----------
  {
    const items = [];
    for (const g of gaps) for (let k = 0; k < Math.max(4, (g[1] - g[0]) / 12); k++) items.push({ x: g[0] + 10 + R() * (g[1] - g[0] - 20), u: R(), z: 300 - R() * 600, ph: R() * 6, sp: .02 + R() * .03, s: 10 + R() * 18, a: .6 });
    if (items.length) { const m = driftPoints(items, { color: [.45, .6, .72], y0: -620, y1: 10, sway: 16, alpha: .12 }); trackGlow(m.material); G.add(m); }
    const dust = []; for (let k = 0; k < (X1 - X0) / 14; k++) { const x = X0 + R() * (X1 - X0); if (groveK(x) > .3) continue; dust.push({ x, u: R(), z: 200 - R() * depth(x) * .8, ph: R() * 6, sp: .004 + R() * .006, s: 1 + R() * 1.2, a: .35 }); }
    const dm = driftPoints(dust, { color: [.7, .8, .88], y0: 0, y1: 380, sway: 18, alpha: .3 }); trackGlow(dm.material); G.add(dm);
  }

  // the light she carries home: v31 sends its place each frame as o.carry
  { const L = { kind: 'point', x: -1e6, y: 0, z: 40, color: 0xffb86a, dist: 560, decay: 1.25, weight: 6, I: (t, o) => o.carry ? 900 * (.94 + .06 * Math.sin(t * 2.3)) : 0 };
    addLight(w, L); const Lc = w.lights[w.lights.length - 1];
    w.updates.push((t, o) => { if (o.carry) { Lc.x = o.carry.x; Lc.y = w.mapY(o.carry.y); } }); }
  // the spirit cat's light (a test; v31 sends its place each frame as o.cat)
  { const L = { kind: 'point', x: -1e6, y: 0, z: 34, color: 0x8f82ff, dist: 420, decay: 1.3, weight: 4, I: (t, o) => o.cat ? 520 * o.cat.a * (.92 + .08 * Math.sin(t * 3.1)) : 0 };
    addLight(w, L); const Lr = w.lights[w.lights.length - 1];
    w.updates.push((t, o) => { if (o.cat) { Lr.x = o.cat.x; Lr.y = w.mapY(o.cat.y - 16); } }); }
  if (grove) buildGrove(w, D, X, { roof, depth, R });
  return w;
}
