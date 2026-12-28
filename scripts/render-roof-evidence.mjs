/**
 * Round 5 visual evidence renderer: renders the ACTUAL solid list exported by analysis for the same
 * fixture before (Round 4 code) and after (Round 5 code) with identical camera/lights, plus the
 * required inspection views. Uses three.js in the browser (same geometry conventions as Viewport3D:
 * box, gable, prism profile extruded through width, fine black EdgesGeometry outlines).
 *
 * Usage: node scripts/render-roof-evidence.mjs [outDir]
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(root, 'docs', 'round-5', 'evidence'));
fs.mkdirSync(outDir, { recursive: true });
const fixturesDir = path.join(root, 'docs', 'round-5', 'fixtures');
const beforePath = path.join(fixturesDir, 'owner-fixture-r4-analysis.json');
const afterPath = path.join(fixturesDir, 'owner-fixture-r5-analysis.json');
const CHROME = process.env.BUILDWORKS_CHROME || [
  'C:/Users/Owner/AppData/Local/Chromium/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find((p) => fs.existsSync(p)) || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#eef1f4;overflow:hidden}canvas{display:block}</style></head><body>
<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#eef1f4');
const hemi = new THREE.HemisphereLight(0xffffff, 0x8d99a6, 1.15); scene.add(hemi);
const dir = new THREE.DirectionalLight(0xffffff, 1.15); dir.position.set(120, 220, 160); scene.add(dir);
const dir2 = new THREE.DirectionalLight(0xffffff, 0.45); dir2.position.set(-160, 90, -120); scene.add(dir2);
let camera;
function makeGable(w,h,d){ const s=new THREE.Shape(); s.moveTo(-w/2,-h/2); s.lineTo(w/2,-h/2); s.lineTo(0,h/2); s.closePath(); const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,steps:1}); g.translate(0,0,-d/2); g.computeVertexNormals(); return g; }
function makePrism(profile,d){ const s=new THREE.Shape(); profile.forEach(([x,y],i)=> i? s.lineTo(x,y): s.moveTo(x,y)); s.closePath(); const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,steps:1}); g.translate(0,0,-d/2); g.computeVertexNormals(); return g; }
window.renderView = (data, view, opts={}) => {
  while(scene.children.length>3 || (scene.children.length===3 && scene.children.some(c=>c.type==='Group'))){ const c=scene.children.find(x=>x.type==='Group'); if(!c) break; scene.remove(c); c.traverse(o=>{ if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); }); }
  const group = new THREE.Group(); group.name='model';
  const hidden = new Set(opts.hiddenSolidIds||[]); const only = opts.onlyIds ? new Set(opts.onlyIds) : null;
  for (const s of data.solids) {
    if (s.visualOnly || hidden.has(s.id)) continue; if (only && !only.has(s.id)) continue;
    let geo;
    if (s.shape==='cylinder') geo=new THREE.CylinderGeometry(s.size[0]/2,s.size[0]/2,s.size[1],24);
    else if (s.shape==='gable') geo=makeGable(s.size[0],s.size[1],s.size[2]);
    else if (s.shape==='prism' && s.profile && s.profile.length>=3) geo=makePrism(s.profile,s.size[2]);
    else geo=new THREE.BoxGeometry(s.size[0],s.size[1],s.size[2]);
    const mat=new THREE.MeshStandardMaterial({ color:new THREE.Color(s.color), roughness: s.role==='roof'?0.88:0.74, metalness:0.02, transparent:(s.opacity??1)<0.999, opacity:s.opacity??1, depthWrite:(s.opacity??1)>0.9, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
    const mesh=new THREE.Mesh(geo,mat); mesh.position.set(...s.center); mesh.rotation.order='YXZ'; mesh.rotation.set((s.rotX||0)*Math.PI/180,(s.rotY||0)*Math.PI/180,(s.rotZ||0)*Math.PI/180); group.add(mesh);
    const edge=new THREE.LineSegments(new THREE.EdgesGeometry(geo,35), new THREE.LineBasicMaterial({ color:0x0b0f14 })); edge.position.copy(mesh.position); edge.rotation.copy(mesh.rotation); group.add(edge);
  }
  scene.add(group);
  const W=opts.width||1339, H=opts.height||507; renderer.setSize(W,H,false); renderer.domElement.style.width=W+'px'; renderer.domElement.style.height=H+'px';
  const aspect=W/H; const V=opts.camera;
  if (V.type==='ortho') { const hh=V.height/2, hw=hh*aspect; camera=new THREE.OrthographicCamera(-hw,hw,hh,-hh,0.1,4000); } else { camera=new THREE.PerspectiveCamera(V.fov||32,aspect,0.1,4000); }
  camera.position.set(...V.pos); camera.up.set(0,1,0); camera.lookAt(...V.target); if (V.zoom) camera.zoom=V.zoom; camera.updateProjectionMatrix();
  renderer.render(scene,camera); return true;
};
window.__ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return; }
  if (u.pathname === '/three.module.js' || u.pathname === '/three.core.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); res.end(fs.readFileSync(path.join(root, 'node_modules', 'three', 'build', u.pathname.slice(1)))); return; }
  if (u.pathname === '/before.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(fs.readFileSync(beforePath)); return; }
  if (u.pathname === '/after.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(fs.readFileSync(afterPath)); return; }
  res.writeHead(404); res.end('not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1339, height: 507 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 300)));
page.on('requestfailed', (r) => console.log('REQFAIL', r.url(), r.failure()?.errorText));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
const before = await (await fetch(`http://127.0.0.1:${port}/before.json`)).json();
const after = await (await fetch(`http://127.0.0.1:${port}/after.json`)).json();
// Camera presets (world inches). Before/after use identical cameras for camera-matched comparison.
const ridgeBefore = before.solids.find((s) => /s-rafter-r-0$/.test(s.id));
const ridgeAfter = after.solids.find((s) => /s-ridge$/.test(s.id));
const P = after.placement, params = after.projectParams;
const world = (x, y, z) => [P.x + x, P.y + y, P.z + z];
const views = [
  // Owner screenshot 1 analog: square wall-sheathing top corner under the sloped eave/roof interface (right wall outer face).
  { name: 'owner1_eave_corner', w: 1339, h: 507, cam: { type: 'perspective', fov: 10, pos: world(74, 100.5, -88), target: world(47.85, 104.1, -47.9) } },
  { name: 'owner1_eave_corner_wide', w: 1339, h: 700, cam: { type: 'perspective', fov: 16, pos: world(95, 112, -120), target: world(46, 99, -38) } },
  // Owner screenshot 2 analog: gable peak / ridge from close front-above looking at intersecting rafter ends and ridge board (roof peeled away as well as complete roof).
  { name: 'owner2_ridge_crossing', w: 939, h: 406, cam: { type: 'ortho', height: 24, pos: world(0, 111.2, -300), target: world(0, 111.2, -48) } },
  { name: 'owner2_ridge_crossing_peeled', w: 939, h: 406, cam: { type: 'ortho', height: 24, pos: world(0, 111.2, -300), target: world(0, 111.2, -48) }, peeled: true },
  // Required full + inspection views (after and before where meaningful)
  { name: 'full_iso', w: 1200, h: 800, both: true, cam: { type: 'perspective', fov: 28, pos: world(170, 145, -210), target: world(0, 65, 0) } },
  { name: 'front_ortho', w: 1200, h: 800, both: true, cam: { type: 'ortho', height: 185, pos: world(0, 70, -320), target: world(0, 70, 0) } },
  { name: 'roof_peeled_iso', w: 1200, h: 800, cam: { type: 'perspective', fov: 28, pos: world(165, 160, -195), target: world(0, 80, 0) }, peeled: true },
  { name: 'ridge_isolated', w: 1200, h: 800, cam: { type: 'perspective', fov: 20, pos: world(38, 142, -82), target: world(0, 118, -44) }, only: /s-ridge$|s-rafter-[lr]-0$/ },
  { name: 'rafter_left_isolated', w: 1000, h: 700, cam: { type: 'perspective', fov: 30, pos: world(-95, 150, -115), target: world(-25, 112, -47.2) }, only: /s-rafter-l-0$|s-ridge$/ },
  { name: 'rafter_right_isolated', w: 1000, h: 700, cam: { type: 'perspective', fov: 30, pos: world(95, 150, -115), target: world(25, 112, -47.2) }, only: /s-rafter-r-0$|s-ridge$/ },
  { name: 'eave_seat_iso', w: 1000, h: 700, cam: { type: 'perspective', fov: 16, pos: world(86, 118, -80), target: world(50, 102.5, -45) }, only: /s-rafter-r-0$|Right top plate|Right wall sheathing|Roof sheathing \(right slope\)|Roof covering \(right slope\)/ },
  { name: 'gable_end', w: 1000, h: 700, cam: { type: 'ortho', height: 68, pos: world(0, 102, -300), target: world(0, 102, 0) }, only: /gable infill|Roof sheathing|Roof covering|s-rafter-[lr]-0$|sheathing/ },
];
const results = [];
for (const v of views) {
  const variants = v.both ? ['before', 'after'] : ['before', 'after'];
  for (const variant of variants) {
    if (variant === 'before' && !v.both && !/^owner|front_ortho/.test(v.name)) continue; // before needed for both owner shots + full/front controls
    const data = variant === 'before' ? before : after;
    let opts = { width: v.w, height: v.h, camera: v.cam };
    if (v.peeled) opts.hiddenSolidIds = data.solids.filter((s) => s.role === 'roof').map((s) => s.id);
    if (v.only) opts.onlyIds = data.solids.filter((s) => v.only.test(s.name)).map((s) => s.id);
    await page.setViewportSize({ width: v.w, height: v.h });
    await page.evaluate(({ data, view, opts }) => window.renderView(data, view, opts), { data, view: v.name, opts });
    await page.waitForTimeout(120);
    const file = path.join(outDir, `${v.name}-${variant}.png`);
    await page.locator('canvas').screenshot({ path: file });
    results.push({ view: v.name, variant, file: path.relative(root, file), width: v.w, height: v.h });
  }
}
await browser.close();
server.close();
fs.writeFileSync(path.join(outDir, 'render-index.json'), JSON.stringify({ renderedAt: new Date().toISOString(), fixture: 'owner-fixture 8x8 shed 3:12 2x4 rafters (synthetic same-parameter fixture)', results }, null, 2));
console.log('rendered', results.length, 'images to', outDir);
