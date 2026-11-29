// Bundles the prototype into one self-contained HTML file (code, three.js and Veyra's sprite sheet inlined).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', loader: { '.png': 'dataurl', '.json': 'json' }, legalComments: 'none' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('index.html', 'utf8').replace('<script>/*__BUNDLE__*/</script>', () => `<script>${js}</script>`);
mkdirSync('dist', { recursive: true });
const name = 'dist/prototype-sphere-room.html'; writeFileSync(name, html);
console.log(`${name}  ${(html.length / 1024 / 1024).toFixed(2)} MB`);
