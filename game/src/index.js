// window.World3D: the 3D view v31 calls into. v31 passes its own level data; this builds and draws the world behind its canvas.
import * as THREE from 'three';
import { C, init, resize, frame, quality } from './core.js';
import { buildHorizontal } from './horizontal.js';
import { buildVertical } from './vertical.js';
import { buildHouse } from './house.js';
import { buildSphere } from './sphere.js';

window.World3D = {
  init(canvas, fgCanvas) { try { init(canvas, fgCanvas); return true; } catch (e) { console.error('3D unavailable', e); return false; } },
  ready: () => !!C.renderer,
  load(name, D, X) { if (C.renderer && !C.worlds[name]) buildHorizontal(name, D, X); },
  loadVertical(name, S) { if (C.renderer && !C.worlds[name]) (name === 'sphere' ? buildSphere : buildVertical)(name, S, name); },
  loadHouse(name, opts) { if (C.renderer && !C.worlds[name]) buildHouse(name, opts); },
  frame, resize, quality,
  // where a crystal appears on screen (v31 coordinates), so v31's cave darkness opens around it
  crystalScreen(world, i) { const w = C.worlds[world], v = w && w.crystals && w.crystals[i]; if (!v || !C.camera) return null; const p = v.clone().project(C.camera); return [(p.x + 1) * 480, (1 - p.y) * 270]; },
  // where a point in the 3D scene appears on screen, and how large things are there relative to the play plane
  project(x, y, z) { if (!C.camera) return null; const a = new THREE.Vector3(x, y, z).project(C.camera), b = new THREE.Vector3(x, y + 10, z).project(C.camera);
    return [(a.x + 1) * 480, (1 - a.y) * 270, Math.abs(b.y - a.y) * 270 / 10]; },
  setEnabled(on) { C.enabled = on; },
};
