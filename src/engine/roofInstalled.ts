/**
 * Round 6: live installed-contact verification over the actual emitted scene solids.
 * Independent of the audit copy (auditor keeps its own implementation so it stays standalone).
 * Checks every rafter against actual ridge ply boxes: face gap/penetration, contact depth, Z overlap,
 * bearing area, orientation and volume overlap. Hidden/clipped view state is irrelevant: checks run on
 * geometry, never on visibility. Rotated assemblies about Y are reversed into component-local coordinates;
 * out-of-plane rotations are reported unverified instead of assumed passing.
 */
import type { Solid } from './types';
import { intersectionArea, type Pt, type RoofModel } from './roofGeometry';

export interface InstalledRoofCheck {
  ok: boolean;
  status: 'verified' | 'failed' | 'unverified';
  checkedRafters: number;
  checkedRidgePlies: number;
  maxFaceGapIn: number;
  minContactAreaSqIn: number;
  issues: string[];
}

function rotateYLocal(p: [number, number, number], deg: number): [number, number, number] {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
function polyAreaAbs(p: Pt[]): number {
  let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }
  return Math.abs(a) / 2;
}
function rectPoly(cx: number, cy: number, w: number, h: number): Pt[] {
  return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
}
/** Simple convex-polygon intersection area (enough for convex rafter profiles vs rectangular ridge plies). */
function convexIntersectionArea(a: Pt[], b: Pt[]): number {
  const clipEdge = (poly: Pt[], e1: Pt, e2: Pt): Pt[] => {
    const out: Pt[] = [];
    const side = (p: Pt) => (e2[0] - e1[0]) * (p[1] - e1[1]) - (e2[1] - e1[1]) * (p[0] - e1[0]);
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i], nxt = poly[(i + 1) % poly.length];
      const dc = side(cur), dn = side(nxt);
      if (dc >= -1e-9) out.push(cur);
      if ((dc > 1e-9 && dn < -1e-9) || (dc < -1e-9 && dn > 1e-9)) {
        const t = dc / (dc - dn); out.push([cur[0] + t * (nxt[0] - cur[0]), cur[1] + t * (nxt[1] - cur[1])]);
      }
    }
    return out;
  };
  // ensure CCW
  const area = (p: Pt[]) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; s += q[0] * r[1] - r[0] * q[1]; } return s / 2; };
  let subject = area(a) < 0 ? [...a].reverse() : a;
  const clip = area(b) < 0 ? [...b].reverse() : b;
  for (let i = 0; i < clip.length && subject.length; i++) subject = clipEdge(subject, clip[i], clip[(i + 1) % clip.length]);
  return subject.length >= 3 ? polyAreaAbs(subject) : 0;
}

export function verifyInstalledRoofContact(roof: RoofModel, solids: Solid[], placement: { x?: number; y?: number; z?: number; rotY?: number }): InstalledRoofCheck {
  const px = Number(placement.x ?? 0), py = Number(placement.y ?? 0), pz = Number(placement.z ?? 0), rot = Number(placement.rotY ?? 0);
  const local = (s: Solid): { lc: [number, number, number]; poly: Pt[] } | null => {
    if (Math.abs(s.rotX ?? 0) > 0.05 || Math.abs(s.rotZ ?? 0) > 0.05) return null;
    const rel: [number, number, number] = [s.center[0] - px, s.center[1] - py, s.center[2] - pz];
    const lc = rotateYLocal(rel, -rot);
    const poly: Pt[] = (s.profile ?? []).map(([x, y]) => [lc[0] + x, lc[1] + y] as Pt);
    return { lc, poly };
  };
  const ridgeSolids = solids.filter((s) => /s-ridge(-ply-2)?$/.test(s.id));
  const rafterSolids = solids.filter((s) => /s-rafter-[lr]-\d+$/.test(s.id));
  if (!ridgeSolids.length && !rafterSolids.length) return { ok: true, status: 'verified', checkedRafters: 0, checkedRidgePlies: 0, maxFaceGapIn: 0, minContactAreaSqIn: 0, issues: [] };
  const issues: string[] = [];
  if (!ridgeSolids.length) issues.push('Ridge board/ply solids are missing from emitted scene.');
  if (!rafterSolids.length) issues.push('Rafter instance solids are missing from emitted scene.');
  const ridgePly = ridgeSolids.map((s, i) => { const d = local(s); return d ? { s, ...d, i } : null; }).filter(Boolean) as Array<{ s: Solid; lc: [number, number, number]; poly: Pt[]; i: number }>;
  if (ridgePly.length !== ridgeSolids.length) issues.push('A ridge ply has out-of-plane rotation; installed contact cannot be verified.');
  const expectedPlies = Math.abs(roof.ridge.thicknessIn - 3) < 0.01 ? 2 : 1;
  if (ridgeSolids.length !== expectedPlies) issues.push(`Expected ${expectedPlies} ridge solid(s) for thickness ${roof.ridge.thicknessIn} in, found ${ridgeSolids.length}.`);
  const ridgeZ0 = Math.min(...ridgePly.map((r) => r.lc[2] - r.s.size[2] / 2));
  const ridgeZ1 = Math.max(...ridgePly.map((r) => r.lc[2] + r.s.size[2] / 2));
  const ridgeY0 = Math.min(...ridgePly.map((r) => r.lc[1] - r.s.size[1] / 2));
  const ridgeY1 = Math.max(...ridgePly.map((r) => r.lc[1] + r.s.size[1] / 2));
  const reqFace = roof.rafter.plumbFaceLengthIn;
  const tol = 0.03;
  let maxFaceGap = 0, minArea = Infinity, checked = 0;
  for (const s of rafterSolids) {
    const side: 'left' | 'right' = /s-rafter-l-/.test(s.id) ? 'left' : 'right';
    const d = local(s);
    if (!d) { issues.push(`${s.name}: out-of-plane rotation; installed contact unverified.`); continue; }
    if (!s.profile || s.profile.length < 3) { issues.push(`${s.name}: finished profile missing.`); continue; }
    checked++;
    const z0 = d.lc[2] - s.size[2] / 2, z1 = d.lc[2] + s.size[2] / 2;
    const overlapZ = Math.max(0, Math.min(z1, ridgeZ1) - Math.max(z0, ridgeZ0));
    const expectedFaceX = side === 'left' ? -roof.ridge.thicknessIn / 2 : roof.ridge.thicknessIn / 2;
    const extremeX = side === 'left' ? Math.max(...d.poly.map((p) => p[0])) : Math.min(...d.poly.map((p) => p[0]));
    const gap = side === 'left' ? expectedFaceX - extremeX : extremeX - expectedFaceX;
    if (Math.abs(gap) > tol) {
      maxFaceGap = Math.max(maxFaceGap, Math.abs(gap));
      issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): face ${gap > 0 ? `gap ${gap.toFixed(4)} in short of` : `penetrates`} ridge face x=${expectedFaceX.toFixed(3)} by ${Math.abs(gap).toFixed(4)} in.`);
    }
    const ys: number[] = [];
    for (let i = 0; i < d.poly.length; i++) {
      const a = d.poly[i], b = d.poly[(i + 1) % d.poly.length];
      const da = a[0] - expectedFaceX, db = b[0] - expectedFaceX;
      if (Math.abs(da) <= 1e-5) ys.push(a[1]);
      if (Math.abs(db) <= 1e-5) ys.push(b[1]);
      if (Math.abs(da) > 1e-5 && Math.abs(db) > 1e-5 && da * db < 0) { const t = da / (da - db); ys.push(a[1] + t * (b[1] - a[1])); }
    }
    const y0 = ys.length ? Math.min(...ys) : NaN, y1 = ys.length ? Math.max(...ys) : NaN;
    const depth = Number.isFinite(y0) ? Math.max(0, Math.min(y1, ridgeY1) - Math.max(y0, ridgeY0)) : 0;
    const area = depth * overlapZ;
    minArea = Math.min(minArea, area);
    if (overlapZ < s.size[2] - tol) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): partial Z overlap ${overlapZ.toFixed(4)} in of ${s.size[2].toFixed(3)} in.`);
    if (depth <= 0.02) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): zero bearing depth on ridge face.`);
    else if (depth < reqFace - 0.05) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): contact depth ${depth.toFixed(3)} in below required face ${reqFace.toFixed(3)} in (${(depth * overlapZ).toFixed(3)} sq in bearing area).`);
    for (const rp of ridgePly) {
      const ov = Math.max(0, Math.min(z1, rp.lc[2] + rp.s.size[2] / 2) - Math.max(z0, rp.lc[2] - rp.s.size[2] / 2));
      const vol = intersectionArea(d.poly, rp.poly) * ov;
      if (vol > 0.05) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): penetrates ridge ply ${rp.i + 1} by ${vol.toFixed(4)} cu in.`);
    }
  }
  const ok = issues.length === 0;
  return { ok, status: ok ? 'verified' : 'failed', checkedRafters: checked, checkedRidgePlies: ridgePly.length, maxFaceGapIn: +maxFaceGap.toFixed(6), minContactAreaSqIn: Number.isFinite(minArea) ? +minArea.toFixed(4) : 0, issues };
}
