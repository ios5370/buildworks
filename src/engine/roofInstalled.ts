/**
 * Round 6: live installed-contact verification over the actual emitted scene solids.
 * Independent of the audit copy (auditor keeps its own implementation so it stays standalone).
 * Checks every rafter against actual ridge ply boxes: face gap/penetration, contact depth, Z overlap,
 * bearing area, orientation and volume overlap. Hidden/clipped view state is irrelevant: checks run on
 * geometry, never on visibility. Rotated assemblies about Y are reversed into component-local coordinates;
 * out-of-plane rotations are reported unverified instead of assumed passing.
 */
import type { Solid } from './types';
import { intersectionArea, xorArea, type Pt, type RoofModel } from './roofGeometry';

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
function rectPoly(cx: number, cy: number, w: number, h: number): Pt[] {
  return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
}
function angleDifference(a: number, b: number): number { return Math.abs(((a - b + 180) % 360 + 360) % 360 - 180); }

export function verifyInstalledRoofContact(roof: RoofModel, solids: Solid[], placement: { x?: number; y?: number; z?: number; rotY?: number }, rootNodeId?: string): InstalledRoofCheck {
  const px = Number(placement.x ?? 0), py = Number(placement.y ?? 0), pz = Number(placement.z ?? 0), rot = Number(placement.rotY ?? 0);
  const issues: string[] = [];
  // Numeric tolerance is for floating-point transforms only; no rounded dimensional acceptance.
  const tol = 1e-5;
  let maxFaceGap = 0, minArea = Infinity, checked = 0;
  let unverified = false;
  const local = (s: Solid): { lc: [number, number, number]; poly: Pt[] } | null => {
    if (![...s.center, ...s.size, s.rotX ?? 0, s.rotY ?? 0, s.rotZ ?? 0].every(Number.isFinite)
      || s.size.some(n => n <= 0)
      || angleDifference(s.rotX ?? 0, 0) > tol || angleDifference(s.rotZ ?? 0, 0) > tol || angleDifference(s.rotY ?? 0, rot) > tol) return null;
    const rel: [number, number, number] = [s.center[0] - px, s.center[1] - py, s.center[2] - pz];
    const lc = rotateYLocal(rel, -rot);
    const poly: Pt[] = s.shape === 'box' ? rectPoly(lc[0], lc[1], s.size[0], s.size[1])
      : (s.profile ?? []).map(([x, y]) => [lc[0] + x, lc[1] + y] as Pt);
    return { lc, poly };
  };
  const scope = rootNodeId === undefined ? solids : solids.filter(s => s.rootNodeId === rootNodeId);
  const ridgeSolids = scope.filter((s) => /s-ridge(-ply-2)?$/.test(s.id));
  const rafterSolids = scope.filter((s) => /s-rafter-[lr]-\d+$/.test(s.id));
  const expectedPlies = Math.abs(roof.ridge.thicknessIn - 3) < tol ? 2 : 1;
  const supported = Math.abs(roof.ridge.thicknessIn - 1.5) < tol || expectedPlies === 2;
  if (!supported) issues.push('Selected ridge thickness is not supported product geometry.');
  if (ridgeSolids.length !== expectedPlies) issues.push(`Expected ${expectedPlies} ridge solid(s) for thickness ${roof.ridge.thicknessIn} in, found ${ridgeSolids.length}.`);
  if (rafterSolids.length !== roof.rafter.positionsZIn.length * 2)
    issues.push(`Expected ${roof.rafter.positionsZIn.length * 2} rafter solids at the declared stations; found ${rafterSolids.length}.`);
  const ridgePly = ridgeSolids.map(s => {
    const d = local(s);
    const plyIndex = /s-ridge-ply-2$/.test(s.id) ? 2 : 1;
    if (!d || s.shape !== 'box') { issues.push(`${s.name}: ridge ply orientation/shape unverified.`); unverified = true; return null; }
    const expectedX = expectedPlies === 2 ? (plyIndex === 1 ? -0.75 : 0.75) : 0;
    const expectedY = (roof.ridge.topY + roof.ridge.bottomY) / 2;
    if (Math.abs(d.lc[0] - expectedX) > tol || Math.abs(d.lc[1] - expectedY) > tol || Math.abs(d.lc[2]) > tol
       || Math.abs(s.size[0] - roof.ridge.thicknessIn / expectedPlies) > tol
       || Math.abs(s.size[1] - roof.ridge.depthIn) > tol || Math.abs(s.size[2] - roof.ridge.lengthIn) > tol) {
      issues.push(`${s.name}: ridge ply is shifted or has incorrect dimensions at the joint datum (actual center ${d.lc.map(n => n.toFixed(4)).join(', ')}, size ${s.size.map(n => n.toFixed(4)).join(' × ')} in).`);
    }
    return { s, ...d, i: plyIndex };
  }).filter((r): r is NonNullable<typeof r> => !!r);
  if (new Set(ridgePly.map(r => r.i)).size !== ridgePly.length) issues.push('Duplicate ridge ply index in emitted solids.');
  const reqFace = roof.rafter.plumbFaceLengthIn;
  const seen = new Set<string>();
  for (const s of rafterSolids) {
    const match = /s-rafter-([lr])-(\d+)$/.exec(s.id)!;
    const side: 'left' | 'right' = match[1] === 'l' ? 'left' : 'right';
    const index = Number(match[2]);
    if (seen.has(side + ':' + index)) issues.push(`${s.name}: duplicate rafter station identity.`);
    seen.add(side + ':' + index);
    const d = local(s);
    if (!d) { issues.push(`${s.name}: orientation/datum unverified.`); unverified = true; continue; }
    if (s.shape !== 'prism' || !s.profile || s.profile.length < 3 || !d.poly.flat().every(Number.isFinite)) { issues.push(`${s.name}: finished profile missing or invalid.`); continue; }
    checked++;
    if (index < 0 || index >= roof.rafter.positionsZIn.length || Math.abs(d.lc[2] - roof.rafter.positionsZIn[index]) > tol
       || Math.abs(s.size[2] - roof.rafter.thicknessIn) > tol)
      issues.push(`${s.name}: rafter z station or physical width disagrees with the modeled occurrence.`);
    const xarea = xorArea(d.poly, roof.installed[side]);
    if (!Number.isFinite(xarea) || xarea > 1e-3) issues.push(`${s.name}: actual XY profile changed (xor area ${xarea.toFixed(5)} sq in).`);
    // The outside ply alone provides that slope's face. Never combine the two plies' Y or Z envelopes.
    const ply = ridgePly.find(r => r.i === (side === 'right' && expectedPlies === 2 ? 2 : 1));
    if (!ply) { issues.push(`${s.name}: matching physical ridge face is missing.`); continue; }
    const z0 = d.lc[2] - s.size[2] / 2, z1 = d.lc[2] + s.size[2] / 2;
    const overlapZ = Math.max(0, Math.min(z1, ply.lc[2] + ply.s.size[2] / 2) - Math.max(z0, ply.lc[2] - ply.s.size[2] / 2));
    const actualFaceX = ply.lc[0] + (side === 'left' ? -1 : 1) * ply.s.size[0] / 2;
    const extremeX = side === 'left' ? Math.max(...d.poly.map(p => p[0])) : Math.min(...d.poly.map(p => p[0]));
    const gap = side === 'left' ? actualFaceX - extremeX : extremeX - actualFaceX;
    maxFaceGap = Math.max(maxFaceGap, Math.abs(gap));
    if (Math.abs(gap) > tol)
      issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): face ${gap > 0 ? 'gap short of' : 'penetrates'} ridge face x=${actualFaceX.toFixed(4)} by ${Math.abs(gap).toFixed(4)} in.`);
    const ys: number[] = [];
    for (let i = 0; i < d.poly.length; i++) {
      const a = d.poly[i], b = d.poly[(i + 1) % d.poly.length];
      const da = a[0] - actualFaceX, db = b[0] - actualFaceX;
      if (Math.abs(da) <= tol) ys.push(a[1]);
      if (Math.abs(db) <= tol) ys.push(b[1]);
      if (Math.abs(da) > tol && Math.abs(db) > tol && da * db < 0) { const t = da / (da - db); ys.push(a[1] + t * (b[1] - a[1])); }
    }
    const ridgeY0 = ply.lc[1] - ply.s.size[1] / 2, ridgeY1 = ply.lc[1] + ply.s.size[1] / 2;
    const depth = ys.length ? Math.max(0, Math.min(Math.max(...ys), ridgeY1) - Math.max(Math.min(...ys), ridgeY0)) : 0;
    minArea = Math.min(minArea, depth * overlapZ);
    if (overlapZ < s.size[2] - tol) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): partial Z overlap ${overlapZ.toFixed(4)} in of ${s.size[2].toFixed(4)} in.`);
    if (depth <= tol) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): no bearing depth on ridge face.`);
    else if (depth < reqFace - tol) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): contact depth ${depth.toFixed(3)} in below required face ${reqFace.toFixed(3)} in (${(depth * overlapZ).toFixed(3)} sq in bearing area).`);
    for (const rp of ridgePly) {
      const ov = Math.max(0, Math.min(z1, rp.lc[2] + rp.s.size[2] / 2) - Math.max(z0, rp.lc[2] - rp.s.size[2] / 2));
      const vol = intersectionArea(d.poly, rp.poly) * ov;
      if (!Number.isFinite(vol) || vol > 1e-4) issues.push(`${s.name} (z=${d.lc[2].toFixed(3)}): penetrates ridge ply ${rp.i} or overlap could not be evaluated (${vol.toFixed(5)} cu in).`);
    }
  }
  const ok = issues.length === 0;
  return { ok, status: ok ? 'verified' : unverified ? 'unverified' : 'failed', checkedRafters: checked, checkedRidgePlies: ridgePly.length, maxFaceGapIn: maxFaceGap, minContactAreaSqIn: Number.isFinite(minArea) ? minArea : 0, issues };
}
