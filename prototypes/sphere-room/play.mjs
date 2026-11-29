// Scripted playthrough of the sphere room on a virtual clock (steady 60 fps): node play.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await p.addInitScript(() => { let vt = 0, cb = null; performance.now = () => vt; window.requestAnimationFrame = f => { cb = f; return 1; };
  window.__step = n => { for (let i = 0; i < n; i++) { vt += 1000 / 60; const f = cb; cb = null; if (f) f(vt); } }; });
await p.goto('file://' + process.cwd() + '/dist/prototype-sphere-room.html'); await p.waitForTimeout(800);
await p.click('#go');
const R = (js, a) => p.evaluate(js, a), step = n => R(n => __step(n), n);
const st = () => R(() => { const { P, S } = __room; return { x: Math.round(P.x), feet: Math.round(P.y + P.h), g: P.onGround, m: !!P.mantle, inside: S.inside, shakes: S.shakes, fallen: S.fallen, out: S.out }; });
let n = 0; const shot = async tag => { await step(1); await p.locator('.stage').screenshot({ path: `shots/${String(n++).padStart(2,'0')}-${tag}.png` }); };
const hold = async (k, frames) => { await R(k => { __room.keys[k] = true; }, k); await step(frames); await R(k => { __room.keys[k] = false; }, k); };
const jump = async (dir, frames = 50) => { await R(d => { const r = __room; r.keys[d] = true; r.jumpQueued = true; r.keys.jump = true; }, dir); await step(frames); await R(d => { const r = __room; r.keys[d] = false; r.keys.jump = false; }, dir); };
await step(30); await shot('start');
await hold('right', 80); await shot('edge');
await hold('right', 40); await step(90); await shot('fallen-in'); console.log('in', JSON.stringify(await st()));
// walk to the middle, try a jump for the far side (it fails), then stomp
await hold('right', 30); await step(30); await shot('bottom');
for (let i = 0; i < 4 && !(await st()).fallen; i++) { await R(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }))); await step(10); if (i === 1) await shot('sag'); await step(70); console.log('stomp', i + 1, JSON.stringify(await st())); }
await step(40); await shot('falling'); await step(240); await shot('steps'); console.log('after fall', JSON.stringify(await st()), JSON.stringify(await R(() => __room.boulders.map(b => [Math.round(b.x), Math.round(b.y), b.settled]))));
// climb: to the left of the first step, then jump step to step, then for the lip
const goTo = async x => { for (let i = 0; i < 300; i++) { const s = await st(); const d = x - s.x; if (Math.abs(d) < 6) break; await R(k => { __room.keys.left = k < 0; __room.keys.right = k > 0; }, d); await step(2); } await R(() => { __room.keys.left = __room.keys.right = false; }); await step(10); };
await goTo(690); console.log('at foot', JSON.stringify(await st()));
await jump('right', 45); await step(20); console.log('step 1', JSON.stringify(await st()));
await goTo(845); await jump('right', 45); await step(20); console.log('step 2', JSON.stringify(await st())); await shot('climbing');
await goTo(950); await jump('right', 45); await step(20); console.log('step 3', JSON.stringify(await st()));
await goTo(1012); await jump('right', 40); await step(10); await shot('grab'); await step(70); console.log('lip', JSON.stringify(await st()));
await hold('right', 120); await step(30); await shot('out'); console.log('end', JSON.stringify(await st()));
console.log(JSON.stringify(await R(() => __room.LOG)));
console.log(errs.slice(0, 5).join('\n') || 'no errors');
await b.close();
