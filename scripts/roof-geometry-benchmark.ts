/**
 * Round 5 geometry kernel benchmark — native TypeScript planar polygon clipping + extrusion vs
 * three-bvh-csg (MIT, three-mesh-bvh based mesh CSG). Run with: npx tsx scripts/roof-geometry-benchmark.ts
 * Historical results are summarized in docs/TIMELINE.md; this is a bounded comparison, not a general CSG verdict.
 */
import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import polygonClipping from 'polygon-clipping';
import { computeRoofModel } from '../src/engine/roofGeometry';

type Pt = [number, number];
const close = (p: Pt[]) => [...p, p[0]];
const area = (p: Pt[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };
const extrudeShape = (p: Pt[], depth: number): THREE.BufferGeometry => { const s = new THREE.Shape(); p.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, steps: 1 }); g.translate(0, 0, -depth / 2); return g; };
const extrudedVolume = (p: Pt[], t: number) => area(p) * t;

function meshStats(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position');
  let vol = 0;
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
  const edges = new Map<string, number>();
  for (let i = 0; i < pos.count; i += 3) {
    const a = [pos.getX(i), pos.getY(i), pos.getZ(i)], b = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)], c = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)];
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const ks = [key(i), key(i + 1), key(i + 2)];
    for (let e = 0; e < 3; e++) { const k = [ks[e], ks[(e + 1) % 3]].sort().join('|'); edges.set(k, (edges.get(k) ?? 0) + 1); }
  }
  let boundary = 0, nonManifold = 0;
  for (const n of edges.values()) { if (n === 1) boundary++; else if (n > 2) nonManifold++; }
  return { triangles: pos.count / 3, volume: Math.abs(vol), boundaryEdges: boundary, nonManifoldEdges: nonManifold };
}

function bench(name: string, nativePoly: () => { poly: Pt[] | null; t: number }, csg: () => { geo: THREE.BufferGeometry; t: number }, analyticVolume: number, iterations = 30) {
  const t0 = performance.now(); let res: { poly: Pt[] | null; t: number } = { poly: null, t: 0 };
  for (let i = 0; i < iterations; i++) res = nativePoly();
  const nativeMs = (performance.now() - t0) / iterations;
  const c0 = performance.now(); let cres: { geo: THREE.BufferGeometry; t: number } = { geo: new THREE.BufferGeometry(), t: 0 };
  for (let i = 0; i < iterations; i++) cres = csg();
  const csgMs = (performance.now() - c0) / iterations;
  const nv = (res as any).vol !== undefined ? (res as any).vol : (res.poly ? extrudedVolume(res.poly, 1.5) : NaN);
  void nv;
  const st = meshStats(cres.geo);
  return { name, analyticVolume: +analyticVolume.toFixed(4), nativeVolume: +nv.toFixed(4), nativeVolumeErrorPct: +((Math.abs(nv - analyticVolume) / analyticVolume) * 100).toFixed(6), csgVolume: +st.volume.toFixed(4), csgVolumeErrorPct: +((Math.abs(st.volume - analyticVolume) / analyticVolume) * 100).toFixed(4), nativeMs: +nativeMs.toFixed(4), csgMs: +csgMs.toFixed(3), csgTriangles: st.triangles, csgBoundaryEdges: st.boundaryEdges, csgNonManifoldEdges: st.nonManifoldEdges, nativeVerts: res.poly?.length ?? 0 };
}

const results: any[] = [];
// 1) Concave birdsmouth-style triangular notch in a 60 x 5.5 x 1.5 rafter blank
{
  const blank: Pt[] = [[0, 0], [60, 0], [60, 5.5], [0, 5.5]];
  const notch: Pt[] = [[44, 5.5], [47, 4.2], [50, 5.5]];
  const nat = () => { const t0 = performance.now(); const out: any = polygonClipping.difference([close(blank)], [close(notch)]); const poly = out[0][0].slice(0, -1) as Pt[]; return { poly, t: performance.now() - t0 }; };
  const ev = new Evaluator();
  const cs = () => { const t0 = performance.now(); const a = new Brush(extrudeShape(blank, 1.5)); a.updateMatrixWorld(); const b = new Brush(extrudeShape(notch, 1.5)); b.updateMatrixWorld(); const g = ev.evaluate(a, b, SUBTRACTION).geometry; return { geo: g, t: performance.now() - t0 }; };
  results.push(bench('concave seat/heel notch', nat, cs, (area(blank) - area(notch)) * 1.5));
}
// 2) Through-holes: 24 x 12 x 1.5 plate with four 1.0 in radius (16-gon) holes
{
  const blank: Pt[] = [[0, 0], [24, 0], [24, 12], [0, 12]];
  const circle = (cx: number, cy: number, r: number, n = 16): Pt[] => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)] as Pt);
  const holes = [[6, 4], [18, 4], [6, 8], [18, 8]].map(([x, y]) => circle(x, y, 1));
  const nat = () => { const t0 = performance.now(); let out: any = [close(blank)]; for (const h of holes) out = polygonClipping.difference(out as any, [close(h)] as any); const ring = out[0][0]; let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; let ar = Math.abs(a) / 2; for (let h = 1; h < out[0].length; h++) { const hr = out[0][h]; let ha = 0; for (let i = 0; i < hr.length - 1; i++) ha += hr[i][0] * hr[i + 1][1] - hr[i + 1][0] * hr[i][1]; ar -= Math.abs(ha) / 2; } return { poly: null, vol: ar * 1.5, t: performance.now() - t0 }; };
  const ev = new Evaluator();
  const cs = () => { const t0 = performance.now(); let a = new Brush(extrudeShape(blank, 1.5)); a.updateMatrixWorld(); for (const h of holes) { const b = new Brush(extrudeShape(h, 1.5)); b.updateMatrixWorld(); const r = ev.evaluate(a, b, SUBTRACTION); a = new Brush(r.geometry); a.updateMatrixWorld(); } return { geo: a.geometry, t: performance.now() - t0 }; };
  results.push(bench('through-hole plate (4 holes)', nat, cs, (area(blank) - holes.reduce((s, h) => s + area(h), 0)) * 1.5));
}
// 3) Angled compound end cut (triangular waste across the end)
{
  const blank: Pt[] = [[0, 0], [60, 0], [60, 5.5], [0, 5.5]];
  const waste: Pt[] = [[56, 0], [60, 0], [60, 5.5]];
  const nat = () => { const t0 = performance.now(); const out: any = polygonClipping.difference([close(blank)], [close(waste)]); const poly = out[0][0].slice(0, -1) as Pt[]; return { poly, t: performance.now() - t0 }; };
  const ev = new Evaluator();
  const cs = () => { const t0 = performance.now(); const a = new Brush(extrudeShape(blank, 1.5)); a.updateMatrixWorld(); const b = new Brush(extrudeShape(waste, 1.5)); b.updateMatrixWorld(); const g = ev.evaluate(a, b, SUBTRACTION).geometry; return { geo: g, t: performance.now() - t0 }; };
  results.push(bench('angled end cut', nat, cs, (area(blank) - area(waste)) * 1.5));
}
// 4) Production rafter blank minus ordered cuts (10 iterations — native ordered cut plan)
{
  const m = computeRoofModel({ W: 96, D: 96, frameW: 95.125, frameD: 95.125, floorTop: 9.75, wallTop: 105.75, pitchPer12: 4.5, rafterNominal: '2x6', rafterDepthIn: 5.5, rafterThicknessIn: 1.5, ridgeNominal: '2x8', ridgeDepthIn: 7.25, ridgeThicknessIn: 1.5, sheathingThicknessIn: 0.4375, sideOverhangIn: 12, roofDeckDepthIn: 96, rafterSpacingIn: 16, sawKerfIn: 0.125 });
  const fab = m.rafterFabrication.right;
  const blank = fab.blank.polygon; const cuts = fab.cuts;
  const nat = () => { const t0 = performance.now(); let cur: any = [close(blank)]; for (const c of cuts) if (c.wastePolygon.length) cur = polygonClipping.difference(cur as any, [close(c.wastePolygon)] as any); const poly = cur[0][0].slice(0, -1) as Pt[]; return { poly, t: performance.now() - t0 }; };
  const cs = () => { const t0 = performance.now(); const ev = new Evaluator(); let a = new Brush(extrudeShape(blank, 1.5)); a.updateMatrixWorld(); for (const c of cuts) if (c.wastePolygon.length) { const b = new Brush(extrudeShape(c.wastePolygon, 1.5)); b.updateMatrixWorld(); const r = ev.evaluate(a, b, SUBTRACTION); a = new Brush(r.geometry); a.updateMatrixWorld(); } return { geo: a.geometry, t: performance.now() - t0 }; };
  const r = bench('production rafter (ridge plumb + tail plumb + birdsmouth notch)', nat, cs, fab.stockProfile ? Math.abs((() => { let a = 0; for (let i = 0; i < fab.stockProfile.length; i++) { const p = fab.stockProfile[i], q = fab.stockProfile[(i + 1) % fab.stockProfile.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; })()) * 1.5 : 0, 10);
  r.nativeReconstructionMatches = fab.reconstruction.matches;
  results.push(r);
}
console.log(JSON.stringify({ ranAt: new Date().toISOString(), node: process.version, platform: process.platform, packages: { 'polygon-clipping': '0.15.7 (MIT)', 'three-bvh-csg': '0.0.19 (MIT)', three: '0.188.0' }, results }, null, 2));
