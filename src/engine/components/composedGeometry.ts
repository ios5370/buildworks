/** Pure geometry resolver shared by the composed generator and composed analysis (no React/Builder state). */
import type { Vec3 } from '../types';
import { nominalSection, RAFTER_SECTIONS } from '../catalog';
import type { ComposedPrimitive } from './composed';

export type ResolvedInstance = { instId: string; center: Vec3; size: Vec3 };
export type ResolvedPrimitive = { primId: string; name: string; kind: string; baseCenter: Vec3 | null; size: Vec3 | null; instances: ResolvedInstance[]; error?: string };

function nominalActual(nominal: string) {
  if (RAFTER_SECTIONS[nominal]) return { thickness: RAFTER_SECTIONS[nominal].thickness, width: RAFTER_SECTIONS[nominal].width };
  try { const s = nominalSection(nominal); return { thickness: s.thickness, width: s.width }; } catch { return null; }
}
export function derivedPrimitiveSize(p: ComposedPrimitive): Vec3 | null {
  if (p.sizeIn) { const s = p.sizeIn; const a = [Number(s[0]), Number(s[1]), Number(s[2])] as Vec3; return a.every((x) => Number.isFinite(x) && x > 0) ? a : null; }
  if (p.kind === 'board') {
    const sec = nominalActual(String(p.nominal ?? '')); const L = Number(p.lengthIn);
    if (!sec || !Number.isFinite(L) || L <= 0) return null;
    const axis = p.lengthAxis ?? 'x'; const t = sec.thickness, w = sec.width;
    return axis === 'x' ? [L, w, t] : axis === 'y' ? [t, L, w] : [t, w, L];
  }
  if (p.kind === 'panel') {
    const L = Number(p.lengthIn), W = Number(p.widthIn), T = Number(p.thicknessIn ?? 0.75);
    if (![L, W, T].every((x) => Number.isFinite(x) && x > 0)) return null;
    const axis = p.lengthAxis ?? 'x';
    return axis === 'x' ? [L, T, W] : axis === 'y' ? [T, L, W] : [T, W, L];
  }
  return null;
}
function axisVec(axis: 'x' | 'y' | 'z'): Vec3 { return axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1]; }
export function resolvePrimitiveGeometry(prims: ComposedPrimitive[]): ResolvedPrimitive[] {
  const byId = new Map<string, ComposedPrimitive>();
  for (const p of prims) if (p && p.id && !byId.has(p.id)) byId.set(p.id, p);
  const cache = new Map<string, { center: Vec3 | null; size: Vec3 | null; error?: string }>();
  const resolving = new Set<string>();
  const resolveOne = (pr: ComposedPrimitive): { center: Vec3 | null; size: Vec3 | null; error?: string } => {
    if (cache.has(pr.id)) return cache.get(pr.id)!;
    const size = derivedPrimitiveSize(pr);
    if (pr.kind === 'bought') { const r = { center: null, size: null }; cache.set(pr.id, r); return r; }
    if (!size) { const r = { center: null, size: null, error: `Primitive ${pr.id} has invalid dimensions` }; cache.set(pr.id, r); return r; }
    let center: Vec3 = (pr.centerIn ?? [0, 0, 0]) as Vec3;
    if (pr.attach) {
      if (resolving.has(pr.id)) return { center: null, size: null, error: `Attachment cycle at ${pr.id}` };
      const target = byId.get(pr.attach.to);
      if (!target) return { center: null, size: null, error: `Attachment target "${pr.attach.to}" not found for ${pr.id}` };
      resolving.add(pr.id);
      const tb = resolveOne(target);
      resolving.delete(pr.id);
      if (!tb.center || !tb.size) return { center: null, size: null, error: tb.error ?? `Attachment target ${target.id} has no solid` };
      const tc = tb.center, ts = tb.size;
      const off = pr.attach.offsetIn ?? [0, 0, 0];
      let fx = tc[0], fy = tc[1], fz = tc[2];
      const face = pr.attach.face;
      if (face === 'top') fy = tc[1] + ts[1] / 2 + size[1] / 2 + Number(off[1] ?? 0);
      else if (face === 'bottom') fy = tc[1] - ts[1] / 2 - size[1] / 2 + Number(off[1] ?? 0);
      else if (face === 'right') fx = tc[0] + ts[0] / 2 + size[0] / 2 + Number(off[0] ?? 0);
      else if (face === 'left') fx = tc[0] - ts[0] / 2 - size[0] / 2 + Number(off[0] ?? 0);
      else if (face === 'back') fz = tc[2] + ts[2] / 2 + size[2] / 2 + Number(off[2] ?? 0);
      else if (face === 'front') fz = tc[2] - ts[2] / 2 - size[2] / 2 + Number(off[2] ?? 0);
      // Tangential offsets default to face centre; explicit non-normal offsets are added.
      if (face === 'top' || face === 'bottom') { fx += Number(off[0] ?? 0); fz += Number(off[2] ?? 0); }
      else if (face === 'left' || face === 'right') { fy += Number(off[1] ?? 0); fz += Number(off[2] ?? 0); }
      else { fx += Number(off[0] ?? 0); fy += Number(off[1] ?? 0); }
      center = [fx, fy, fz];
    }
    cache.set(pr.id, { center, size });
    return { center, size };
  };
  const out: ResolvedPrimitive[] = [];
  for (const pr of prims) {
    const r = resolveOne(pr);
    const instances: ResolvedInstance[] = [];
    if (r.center && r.size) {
      const count = pr.pattern && Number.isFinite(Number(pr.pattern.count)) ? Math.max(1, Math.min(200, Math.round(Number(pr.pattern.count)))) : 1;
      const pitch = Number(pr.pattern?.pitchIn ?? 0); const av = axisVec(pr.pattern?.axis ?? 'x');
      for (let k = 0; k < count; k++) instances.push({ instId: k === 0 ? pr.id : `${pr.id}-${k + 1}`, center: [r.center[0] + av[0] * pitch * k, r.center[1] + av[1] * pitch * k, r.center[2] + av[2] * pitch * k], size: r.size });
    }
    out.push({ primId: pr.id, name: pr.name || pr.id, kind: pr.kind, baseCenter: r.center, size: r.size, instances, ...(r.error ? { error: r.error } : {}) });
  }
  return out;
}
