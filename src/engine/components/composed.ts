/**
 * Round 6: generic composed assembly generator.
 * Builds stock-aware parts, solids, hardware items, motions and installation steps from validated typed primitives.
 * Primitives are added/edited only through typed operations (addComposedPrimitive / updateComposedPrimitive /
 * removeComposedPrimitive / reorderComposedPrimitive); no arbitrary code or hand-authored project JSON is needed.
 */
import type { BuildResult, LocalSolid, Vec3 } from '../types';
import { Builder, type GenContext } from './helpers';
import { nominalSection, RAFTER_SECTIONS, MATERIAL_PROPS } from '../catalog';
import type { ParamField } from './fields';

export type PrimitiveKind = 'board' | 'panel' | 'bought' | 'reference';
export interface ComposedMotionSpec {
  kind: 'drawer' | 'door' | 'slide' | 'container' | 'access';
  name?: string; travelIn?: number; direction?: [number, number, number];
  pivotOffsetIn?: [number, number, number]; angleDeg?: number; hingeSign?: 1 | -1; note?: string;
}
export interface ComposedPrimitive {
  id: string; name: string; kind: PrimitiveKind;
  /** board: nominal lumber section (e.g. 2x4) + lengthIn + lengthAxis; panel: material + thicknessIn + lengthIn + widthIn + lengthAxis(optional) */
  nominal?: string; material?: string; thicknessIn?: number; lengthIn?: number; widthIn?: number;
  /** explicit solid bounds [x,y,z] in inches (overrides derived size) */
  sizeIn?: [number, number, number];
  lengthAxis?: 'x' | 'y' | 'z';
  /** center relative to the component origin; ignored when attach is present */
  centerIn?: [number, number, number];
  rotY?: number;
  role?: LocalSolid['role'];
  group?: string;
  attach?: { to: string; face: 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right'; offsetIn?: [number, number, number] };
  pattern?: { axis: 'x' | 'y' | 'z'; count: number; pitchIn: number };
  part?: boolean; partNote?: string; cutOps?: string[];
  itemKey?: string; qty?: number; unit?: string;
  /** hardware mounting/access metadata for drill-approach screening (local inches; axis points from mount toward driver body) */
  mountPointIn?: [number, number, number]; drillAxis?: [number, number, number]; mountNote?: string;
  motion?: ComposedMotionSpec;
  placeholder?: boolean; notes?: string; visualOnly?: boolean; permitContact?: boolean; color?: string; weightLb?: number;
  installOrder?: number;
}

export const COMPOSED_FIELDS: ParamField[] = [];

type Box = { center: Vec3; size: Vec3 };

function nominalActual(nominal: string): { thickness: number; width: number } | null {
  if (RAFTER_SECTIONS[nominal]) return { thickness: RAFTER_SECTIONS[nominal].thickness, width: RAFTER_SECTIONS[nominal].width };
  try { const s = nominalSection(nominal); return { thickness: s.thickness, width: s.width }; } catch { return null; }
}
function derivedSize(p: ComposedPrimitive): Vec3 | null {
  if (p.sizeIn) { const s = p.sizeIn; return [Number(s[0]), Number(s[1]), Number(s[2])]; }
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
function faceCenter(target: Box, face: string): Vec3 {
  const [x, y, z] = target.center; const [sx, sy, sz] = target.size;
  switch (face) {
    case 'top': return [x, y + sy / 2, z];
    case 'bottom': return [x, y - sy / 2, z];
    case 'left': return [x - sx / 2, y, z];
    case 'right': return [x + sx / 2, y, z];
    case 'front': return [x, y, z - sz / 2];
    default: return [x, y, z + sz / 2];
  }
}
function axisVec(axis: 'x' | 'y' | 'z'): Vec3 { return axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1]; }

export function buildComposed(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const p = (s: string) => `cmp-${s}`;
  const primsRaw = Array.isArray(params.primitives) ? (params.primitives as ComposedPrimitive[]) : [];
  if (!primsRaw.length) {
    b.check('composed.empty', 'warning', 'geometry', 'Composed assembly is empty', 'Add validated primitives (boards, panels, hardware, references) through typed operations. Nothing is purchased or fabricated until primitives exist.');
    return b.result();
  }
  const primById = new Map<string, ComposedPrimitive>();
  for (const pr of primsRaw) if (pr && pr.id && !primById.has(pr.id)) primById.set(pr.id, pr);

  // Resolve base center/size for one primitive (attach resolves recursively to the target's primary instance).
  const resolving = new Set<string>();
  const resolveBase = (pr: ComposedPrimitive): { box: Box | null; error?: string } => {
    const size = derivedSize(pr);
    if (pr.kind === 'bought') return { box: null };
    if (pr.kind === 'reference') {
      if (!size) return { box: null, error: 'Reference primitive needs sizeIn' };
      const c = (pr.centerIn ?? [0, 0, 0]) as Vec3; return { box: { center: c, size } };
    }
    if (!size) return { box: null, error: `Primitive ${pr.id} has invalid dimensions` };
    if (pr.attach) {
      if (resolving.has(pr.id)) return { box: null, error: `Attachment cycle at ${pr.id}` };
      const target = primById.get(pr.attach.to);
      if (!target) return { box: null, error: `Attachment target "${pr.attach.to}" not found for ${pr.id}` };
      resolving.add(pr.id);
      const tb = resolveBase(target);
      resolving.delete(pr.id);
      if (!tb.box) return { box: null, error: tb.error ?? `Attachment target ${target.id} has no solid` };
      const fc = faceCenter(tb.box, pr.attach.face);
      const off = pr.attach.offsetIn ?? [0, 0, 0];
      const axis = pr.attach.face === 'left' || pr.attach.face === 'right' ? 'x' : pr.attach.face === 'front' || pr.attach.face === 'back' ? 'z' : 'y';
      const halfTarget = (axis === 'x' ? tb.box.size[0] : axis === 'y' ? tb.box.size[1] : tb.box.size[2]) / 2;
      const halfChild = (axis === 'x' ? size[0] : axis === 'y' ? size[1] : size[2]) / 2;
      const sign = pr.attach.face === 'top' || pr.attach.face === 'right' || pr.attach.face === 'back' ? 1 : -1;
      const c: Vec3 = [fc[0] + Number(off[0] ?? 0), fc[1] + Number(off[1] ?? 0), fc[2] + Number(off[2] ?? 0)];
      if (axis === 'x') c[0] = fc[0] + sign * (halfChild + halfTarget) + Number(off[0] ?? 0);
      else if (axis === 'y') c[1] = fc[1] + sign * (halfChild + halfTarget) + Number(off[1] ?? 0);
      else c[2] = fc[2] + sign * (halfChild + halfTarget) + Number(off[2] ?? 0);
      return { box: { center: c, size } };
    }
    const c = (pr.centerIn ?? [0, 0, 0]) as Vec3;
    return { box: { center: c, size } };
  };

  const resolved = new Map<string, { box: Box | null; instances: Array<{ instId: string; center: Vec3; size: Vec3 }> }>();
  for (const pr of primsRaw) {
    const r = resolveBase(pr);
    if (r.error) { b.check('composed.invalid-primitive', 'error', 'geometry', 'Invalid composed primitive', `${pr.name || pr.id}: ${r.error}`, { primitiveId: pr.id }); resolved.set(pr.id, { box: null, instances: [] }); continue; }
    if (!r.box) { resolved.set(pr.id, { box: null, instances: [] }); continue; }
    const count = pr.pattern && Number.isFinite(Number(pr.pattern.count)) ? Math.max(1, Math.min(200, Math.round(Number(pr.pattern.count)))) : 1;
    const pitch = Number(pr.pattern?.pitchIn ?? 0); const av = axisVec(pr.pattern?.axis ?? 'x');
    const instances: Array<{ instId: string; center: Vec3; size: Vec3 }> = [];
    for (let k = 0; k < count; k++) {
      const instId = k === 0 ? pr.id : `${pr.id}-${k + 1}`;
      const center: Vec3 = [r.box.center[0] + av[0] * pitch * k, r.box.center[1] + av[1] * pitch * k, r.box.center[2] + av[2] * pitch * k];
      instances.push({ instId, center, size: r.box.size });
    }
    if (pr.placeholder) b.check('composed.placeholder', 'error', 'geometry', 'Placeholder component blocks readiness', `${pr.name || pr.id} is marked placeholder; replace with measured dimensions before fabrication, purchasing or construction readiness.`, { primitiveId: pr.id });
    resolved.set(pr.id, { box: r.box, instances });
  }

  // Build parts, solids, items, motions and steps in installOrder.
  const ordered = [...primsRaw].sort((a, c) => (a.installOrder ?? 0) - (c.installOrder ?? 0));
  const solidIdsByGroup = new Map<string, string[]>();
  const solidIdsByPrim = new Map<string, string[]>();
  const motionByGroup = new Map<string, ComposedMotionSpec>();
  for (const pr of ordered) {
    const r = resolved.get(pr.id); if (!r || !r.instances.length) {
      if (pr.kind === 'bought') {
        const qty = Math.max(0, Math.min(999, Math.round(Number(pr.qty ?? 1))));
        if (!pr.itemKey) { b.check('composed.missing-item', 'error', 'geometry', 'Purchased primitive has no catalog item', `${pr.name || pr.id} is a bought primitive without itemKey.`, { primitiveId: pr.id }); continue; }
        b.addItem({ itemKey: pr.itemKey, qty, description: pr.name || pr.itemKey, moduleId: ctx.componentId });
        b.addStep({ id: p(`step-${pr.id}`), title: `Install ${pr.name || pr.itemKey}`, instruction: pr.notes || `Install ${qty} x ${pr.name || pr.itemKey}. Verify manufacturer instructions and actual product before ordering.`, tools: pr.cutOps ?? ['drill-driver', 'tape-measure'], hardware: [pr.itemKey], partIds: [], dependsOn: [], checkMeasurement: 'Confirm product identity, pack quantity, mounting positions and fastener schedule.', caution: 'Planning item only; confirm current manufacturer instructions and local requirements.' });
      }
      continue;
    }
    const baseName = pr.name || pr.id;
    const role: LocalSolid['role'] = (pr.role as LocalSolid['role']) ?? (pr.kind === 'panel' ? 'panel' : pr.kind === 'board' ? 'frame' : 'bin');
    const isReference = pr.kind === 'reference';
    const makeParts = !isReference && pr.kind !== 'bought' && pr.part !== false;
    const count = r.instances.length;
    const partIds: string[] = [];
    for (let k = 0; k < count; k++) {
      const inst = r.instances[k];
      const suffix = count > 1 ? ` (${k + 1} of ${count})` : '';
      let partId: string | undefined;
      if (makeParts) {
        if (pr.kind === 'board') {
          const axis = pr.lengthAxis ?? 'x'; const sec = nominalActual(String(pr.nominal ?? ''));
          const L = axis === 'x' ? inst.size[0] : axis === 'y' ? inst.size[1] : inst.size[2];
          if (!sec || !(L > 0)) { b.check('composed.invalid-primitive', 'error', 'geometry', 'Board primitive has invalid stock section or length', `${baseName}: nominal=${String(pr.nominal)} length=${L}.`, { primitiveId: pr.id }); continue; }
          partId = b.linearPart(`${baseName}${suffix}`, (pr.material as any) ?? 'lumber', String(pr.nominal), L, 1, { id: p(`part-${inst.instId}`), installStepId: p(`step-${pr.id}`), cutOps: (pr.cutOps ?? ['crosscut']) as any, note: pr.partNote, requiresTools: pr.partNote ? undefined : undefined });
        } else if (pr.kind === 'panel') {
          const axis = pr.lengthAxis ?? 'x';
          let L: number, W: number, T: number;
          if (pr.sizeIn) {
            const d = [...inst.size].sort((a, b) => b - a);
            L = d[0]; W = d[1]; T = d[2];
          } else {
            L = axis === 'x' ? inst.size[0] : axis === 'z' ? inst.size[2] : inst.size[1];
            W = axis === 'y' ? inst.size[2] : inst.size[2];
            T = pr.thicknessIn ?? (axis === 'x' ? inst.size[1] : inst.size[0]);
          }
          const mat = (pr.material as any) ?? 'plywood';
          if (!(L > 0) || !(W > 0) || !(T > 0)) { b.check('composed.invalid-primitive', 'error', 'geometry', 'Panel primitive has invalid dimensions', `${baseName}: L=${L} W=${W} T=${T}.`, { primitiveId: pr.id }); continue; }
          partId = b.sheetPart(`${baseName}${suffix}`, mat, T, L, W, 1, { id: p(`part-${inst.instId}`), installStepId: p(`step-${pr.id}`), cutOps: (pr.cutOps ?? ['crosscut']) as any, canRotate: true, note: pr.partNote });
        }
      }
      if (partId) partIds.push(partId);
      const sid = b.addSolid({
        id: p(`s-${inst.instId}`), name: `${baseName}${suffix}`, role, center: inst.center, size: inst.size,
        materialId: pr.material && MATERIAL_PROPS[pr.material] ? pr.material : pr.kind === 'board' ? 'lumber' : pr.kind === 'panel' ? (pr.material ?? 'plywood') : undefined,
        partIds: partId ? [partId] : [], ...(pr.rotY ? { rotY: pr.rotY } : {}), ...(pr.visualOnly ? { visualOnly: true } : {}), ...(pr.permitContact !== undefined ? { permitContact: pr.permitContact } : {}), ...(pr.color ? { color: pr.color } : {}), ...(pr.weightLb !== undefined ? { weightLb: pr.weightLb } : {}),
      });
      const arr = solidIdsByPrim.get(pr.id) ?? []; arr.push(sid); solidIdsByPrim.set(pr.id, arr);
      if (pr.group) { const g = solidIdsByGroup.get(pr.group) ?? []; g.push(sid); solidIdsByGroup.set(pr.group, g); }
    }
    if (makeParts && partIds.length) {
      b.addStep({ id: p(`step-${pr.id}`), title: `Fabricate and install ${baseName}`, instruction: pr.notes || `Cut ${partIds.length} ${pr.kind === 'board' ? `${pr.nominal} board length(s)` : `${pr.material ?? 'plywood'} panel(s)`} to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.`, tools: pr.cutOps ?? ['circular-saw', 'tape-measure', 'square', 'drill-driver'], hardware: [], partIds, dependsOn: [], checkMeasurement: `Install ${partIds.length} component(s) at the modeled positions; verify square, level, clearances and attachment to supports.`, caution: 'Planning geometry only; verify loads, connections, supports and local code before construction.' });
    }
    if (pr.motion) motionByGroup.set(pr.group ?? pr.id, pr.motion);
  }
  // Motions (group-based so door leaf+frame or drawer box+front move together).
  for (const [group, spec] of motionByGroup) {
    const moving = solidIdsByGroup.get(group) ?? solidIdsByPrim.get(group) ?? [];
    if (!moving.length) continue;
    const boxes = moving.map((id) => b.solids.find((s) => s.id === id)!).filter(Boolean);
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const s of boxes) for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], s.center[a] - s.size[a] / 2); max[a] = Math.max(max[a], s.center[a] + s.size[a] / 2); }
    const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const travel = Number(spec.travelIn ?? 0), angle = Number(spec.angleDeg ?? 0);
    let envCenter: Vec3 = [...center]; let envSize: Vec3 = [...size];
    const base: any = { id: p(`motion-${group}`), kind: spec.kind, name: spec.name || `${group} motion`, description: spec.note || (spec.kind === 'drawer' || spec.kind === 'slide' ? `Travel ${travel} in` : spec.kind === 'container' ? `Lift-out ${travel || 'vertical'} clearance` : `Hinged swing ${angle} deg`), envelopes: [], movingSolidIds: moving };
    if (spec.kind === 'drawer' || spec.kind === 'slide' || spec.kind === 'container') {
      const dir = (spec.direction ?? (spec.kind === 'container' ? [0, 1, 0] : [0, 0, -1])) as Vec3;
      base.travelIn = Math.max(0, travel); base.maxTravelIn = Math.max(0, travel); base.directionLocal = dir;
      const envSize: Vec3 = [size[0] + Math.abs(dir[0]) * travel, size[1] + Math.abs(dir[1]) * travel, size[2] + Math.abs(dir[2]) * travel];
      const envCenter: Vec3 = [center[0] + dir[0] * travel / 2, center[1] + dir[1] * travel / 2, center[2] + dir[2] * travel / 2];
      base.envelopes = [{ center: envCenter, size: envSize }];
    } else if (spec.kind === 'door' || spec.kind === 'access') {
      const piv = spec.pivotOffsetIn ?? [size[0] / 2, 0, size[2] / 2]; const pivot: Vec3 = [center[0] + piv[0], center[1] + piv[1], center[2] + piv[2]];
      base.pivotLocal = pivot; base.hingeSign = spec.hingeSign ?? 1; base.maxAngleDeg = Math.max(0, angle); base.angleDeg = Math.max(0, angle);
      const r = Math.max(size[0], size[2]); const envCenter: Vec3 = [pivot[0], center[1], pivot[2]];
      base.envelopes = [{ center: envCenter, size: [2 * r, size[1], 2 * r] }];
    }
    b.addMotion(base);
  }
  // One installation step for motion hardware if referenced.
  const installedMotionGroups = new Set(motionByGroup.keys());
  for (const g of installedMotionGroups) {
    const stepId = p(`step-motion-${g}`);
    const primWithMotion = ordered.find((x) => (x.group ?? x.id) === g && x.motion);
    const hardware = ordered.filter((x) => x.kind === 'bought' && x.group === g && x.itemKey).map((x) => x.itemKey!);
    if (hardware.length) b.addStep({ id: stepId, title: `Install motion hardware for ${g}`, instruction: primWithMotion?.motion?.note || `Install and adjust hardware for ${g}. Confirm manufacturer drilling, mounting positions, limits and fastener schedule.`, tools: ['drill-driver', 'tape-measure', 'square'], hardware, partIds: [], dependsOn: [], checkMeasurement: 'Operate through the full range and verify no binding or unintended contact; confirm hardware ratings against actual product data.', caution: 'Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.' });
  }
  b.check('composed.scope', 'info', 'geometry', 'Composed assembly scope', 'Composed assemblies flow through typed primitives to stock allocation, parts, solids, motions, steps, BOM, exports and the fabrication auditor. Supports, loads, hardware-specific drilling and code compliance remain subject to separate engineering checks; placeholder primitives block readiness.', { primitives: primsRaw.length });
  return b.result();
}
