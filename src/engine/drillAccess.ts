/** Deterministic drill access screening of distinct tool envelopes. All
 * dimensions are measured inputs, not assumed catalog approval. */
import type { ComposedPrimitive } from './components/composed';
import { resolvePrimitiveGeometry } from './components/composedGeometry';
import { applyTransform, boundsOvershoot, obbOverlap, rotateY, rotateYXZ, type OBBInput, type Transform } from './geometry';
import type { Project, Scene, Solid, ValidationIssue, Vec3 } from './types';

type Finding = Omit<ValidationIssue, 'id'>;
type Tool = {
  name: string; reachIn: number; bodyLengthIn: number; bodyHeightIn: number; bodyWidthIn: number;
  bitDiameterIn?: number; chuckDiameterIn?: number; chuckLengthIn?: number;
  extensionLengthIn?: number; extensionDiameterIn?: number;
  /** Auxiliary box size in tool coordinates; offset is from the start of the body. */
  batteryPresent?: boolean; batterySizeIn?: Vec3; batteryOffsetIn?: Vec3;
  handSizeIn?: Vec3; handOffsetIn?: Vec3; bothHandsRequired?: boolean;
  withdrawalIn?: number;
};
type Box = { stage: string; box: OBBInput };
type Blocker = { stage: string; name: string; id: string; depthIn: number; order?: number };
type Attempt = { tool: string; blocked: boolean; unverified: string[]; blocker?: Blocker; clearHands?: string[]; blockers?: Blocker[] };
const pos = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const triple = (v: unknown, positive = false): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(positive ? pos : finite);
const validBox = (s: Solid) => triple(s.center) && triple(s.size, true) && [s.rotX, s.rotY, s.rotZ].every(finite);
const present = (x: unknown): boolean => x !== undefined;
const issue = (code: string, severity: Finding['severity'], title: string, message: string, data?: Finding['data']): Finding => ({ code, severity, category: 'clearance', title, message, ...(data ? { data } : {}) });

function validTools(raw: unknown): raw is Tool[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) return false;
  return raw.every(t => t && typeof t.name === 'string' && t.name.trim() && [t.reachIn, t.bodyLengthIn, t.bodyHeightIn, t.bodyWidthIn ?? t.bodyHeightIn].every(pos)
    && [t.bitDiameterIn, t.chuckDiameterIn, t.chuckLengthIn, t.extensionDiameterIn].every(v => !present(v) || pos(v))
    && [t.extensionLengthIn, t.withdrawalIn].every(v => !present(v) || (finite(v) && v >= 0))
    && [t.batterySizeIn, t.handSizeIn].every(v => !present(v) || triple(v, true))
    && [t.batteryOffsetIn, t.handOffsetIn].every(v => !present(v) || triple(v))
    && [t.batteryPresent, t.bothHandsRequired].every(v => !present(v) || typeof v === 'boolean'));
}

/** Make local +Z point exactly from the mounting point toward the driver's body.
 * The box orientation follows the existing renderer/3D SAT YXZ convention. */
function orientedBox(wp: Vec3, ax: Vec3, yaw: number, center: Vec3, size: Vec3): OBBInput {
  const rx = -Math.atan2(ax[1], Math.hypot(ax[0], ax[2])) * 180 / Math.PI;
  const ry = Math.hypot(ax[0], ax[2]) < 1e-9 ? yaw : Math.atan2(ax[0], ax[2]) * 180 / Math.PI;
  const offset = rotateYXZ(center, rx, ry, 0);
  return { center: [wp[0] + offset[0], wp[1] + offset[1], wp[2] + offset[2]], size, rotX: rx, rotY: ry };
}

/** Verify the declared mount point touches the exact substrate face, and
 * the approach vector points into free space rather than through that solid. */
function substrateFace(s: Solid, point: Vec3, axis: Vec3): boolean {
  const delta: Vec3 = [point[0]-s.center[0], point[1]-s.center[1], point[2]-s.center[2]];
  const basis = ([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).map(v => rotateYXZ(v, s.rotX, s.rotY, s.rotZ));
  const dot = (a: Vec3,b: Vec3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const local = basis.map(v => dot(delta,v)), epsilon = 1e-5;
  if (local.some((v,i) => Math.abs(v) > s.size[i]/2 + epsilon)) return false;
  return local.some((v,i) => Math.abs(Math.abs(v)-s.size[i]/2) <= epsilon && dot(axis,basis[i])*Math.sign(v)>epsilon);
}

function toolBoxes(wp: Vec3, ax: Vec3, yaw: number, profile: Tool, mount: ComposedPrimitive) {
  const fixed: Box[] = [], left: Box[] = [], right: Box[] = [], unknown: string[] = [];
  const width = profile.bodyWidthIn ?? profile.bodyHeightIn;
  if (!present(profile.bodyWidthIn)) unknown.push('measured body width');
  if (present(profile.extensionDiameterIn) && !pos(profile.extensionLengthIn)) unknown.push('extension diameter is given without a positive extension length');
  const withdrawal = profile.withdrawalIn ?? 0;
  if (!pos(withdrawal)) unknown.push('measured withdrawal stroke');
  const add = (dest: Box[], stage: string, center: Vec3, size: Vec3, sweep = true) => {
    dest.push({ stage, box: orientedBox(wp, ax, yaw, center, size) });
    // Straight withdrawal/approach sweep: exact swept volume for this aligned
    // translating box. Not a proof of an arbitrary wrist/cable maneuver.
    if (sweep && withdrawal > 0) dest.push({ stage: `${stage} straight withdrawal/approach`, box: orientedBox(wp, ax, yaw, [center[0], center[1], center[2] + withdrawal / 2], [size[0], size[1], size[2] + withdrawal]) });
  };
  const length = profile.reachIn;
  const extension = profile.extensionLengthIn ?? 0;
  if (!pos(profile.bitDiameterIn) || !pos(profile.chuckDiameterIn) || !pos(profile.chuckLengthIn) || (extension > 0 && !pos(profile.extensionDiameterIn))) {
    unknown.push('measured bit/chuck/extension geometry');
    // Legacy profiles lacked a measured bit/chuck diameter. Preserve their
    // conservative full-width screening rather than invent a narrow bit.
    const total = length + extension + profile.bodyLengthIn + (profile.chuckLengthIn ?? 0);
    add(fixed, 'legacy conservative tool reach/body', [0, 0, total / 2], [width, profile.bodyHeightIn, total]);
  } else {
    const bit = profile.bitDiameterIn, chuckDia = profile.chuckDiameterIn, chuckLength = profile.chuckLengthIn;
    add(fixed, 'bit', [0, 0, length / 2], [bit, bit, length]);
    if (extension > 0) add(fixed, 'bit extension', [0, 0, length + extension / 2], [profile.extensionDiameterIn!, profile.extensionDiameterIn!, extension]);
    const chuck = length + extension;
    add(fixed, 'chuck', [0, 0, chuck + chuckLength / 2], [chuckDia, chuckDia, chuckLength]);
    const body = chuck + chuckLength;
    add(fixed, 'body', [0, 0, body + profile.bodyLengthIn / 2], [width, profile.bodyHeightIn, profile.bodyLengthIn]);
  }
  const bodyStart = length + extension + (profile.chuckLengthIn ?? 0);
  if (profile.batteryPresent === false) { if (profile.batterySizeIn || profile.batteryOffsetIn) unknown.push('contradictory battery-presence declaration'); }
  else if (triple(profile.batterySizeIn, true) && triple(profile.batteryOffsetIn)) {
    const q = profile.batteryOffsetIn; add(fixed, 'battery', [q[0], q[1], bodyStart + q[2]], profile.batterySizeIn);
  } else unknown.push('measured battery geometry or explicit battery absent');
  if (triple(profile.handSizeIn, true) && triple(profile.handOffsetIn)) {
    const q = profile.handOffsetIn, hand = profile.handSizeIn;
    add(left, 'left hand', [-Math.abs(q[0]), q[1], bodyStart + q[2]], hand);
    add(right, 'right hand', [Math.abs(q[0]), q[1], bodyStart + q[2]], hand);
  } else unknown.push('measured hand/wrist envelopes');
  if (profile.bothHandsRequired === undefined) unknown.push('whether a supporting second hand is required');
  if (pos(mount.fastenerLengthIn) && pos(mount.fastenerHeadDiameterIn)) {
    // A full-head-width conservative insertion cylinder bounding box from tip
    // to mount. The actual penetration / pilot hole in the substrate is separate.
    add(fixed, 'fastener insertion', [0, 0, mount.fastenerLengthIn / 2], [mount.fastenerHeadDiameterIn, mount.fastenerHeadDiameterIn, mount.fastenerLengthIn], false);
  } else unknown.push('fastener length/head and insertion geometry');
  return { fixed, left, right, unknown };
}

export function screenDrillAccess(project: Project, scene: Scene, componentId: string, prims: ComposedPrimitive[], xf: Transform, mountRequiredIds: ReadonlySet<string> = new Set()): Finding[] {
  const mounts = prims.filter(p => p.kind === 'bought' && (present(p.mountPointIn) || present(p.drillAxis) || present(p.mountTarget) || mountRequiredIds.has(p.id)));
  if (!mounts.length) return [];
  const output: Finding[] = [];
  const raw = project.constraints.find(c => c.key === 'drillAccessProfiles')?.value;
  if (!validTools(raw)) return [issue('composed.drill-unknown', 'warning', 'Drill access unresolved', 'Provide whole, finite, positive measured tool dimensions. Missing, malformed or contradictory tool profiles cannot establish clearance.', { componentId })];
  const tools = raw;
  const primitiveOf = new Map<string, ComposedPrimitive>();
  const instanceOf = new Map<string, Solid>();
  const bySolidId = new Map(scene.solids.map(s => [s.id, s]));
  let geometryUnverified = bySolidId.size !== scene.solids.length || scene.errors.length > 0 || scene.generatorChecks.some(g => g.severity === 'error' && /invalid-primitive|invalid-instance|untracked|stock-mismatch|placeholder/.test(g.code));
  let resolved: ReturnType<typeof resolvePrimitiveGeometry> = [];
  try { resolved = resolvePrimitiveGeometry(prims); } catch { geometryUnverified = true; }
  for (const g of resolved) {
    const p = prims.find(x => x.id === g.primId);
    if (g.error || !p) { geometryUnverified = true; continue; }
    for (const i of g.instances) {
      const id = `${componentId}:cmp-s-${i.instId}`; const solid = bySolidId.get(id);
      if (!solid) { geometryUnverified = true; continue; }
      primitiveOf.set(id, p); instanceOf.set(i.instId, solid);
    }
  }
  const order = (p: ComposedPrimitive) => finite(p.installOrder) ? p.installOrder : 0;
  const steps = new Map(scene.steps.map((s, i) => [s.id, i]));
  const stepsById = new Map(scene.steps.map(s => [s.id,s]));
  const ancestors = (id: string, seen = new Set<string>()) => {
    for (const dep of stepsById.get(id)?.dependsOn ?? []) if (!seen.has(dep)) { seen.add(dep); ancestors(dep, seen); }
    return seen;
  };
  const allSolids = [...scene.solids, ...scene.existingSolids];
  if (allSolids.some(s => !validBox(s)) || ![project.space.width, project.space.depth, project.space.height].every(pos)) geometryUnverified = true;
  const safeSolids = allSolids.filter(validBox);
  // Even a reference-only existing object is an obstacle. UI-hidden or
  // visual-only geometry is not proof of physical removal.
  const dataSummary: string[] = [];
  let blockedMounts = 0, fullyScreened = 0, partiallyScreened = 0;
  for (const mount of mounts) {
    const mp = mount.mountPointIn, direction = mount.drillAxis;
    const ident = { componentId, primitiveId: mount.id, mountTarget: mount.mountTarget ?? null, installOrder: order(mount) };
    if (!triple(mp) || !triple(direction) || Math.hypot(...direction) < 1e-9 || (present(mount.installOrder) && !finite(mount.installOrder))) {
      output.push(issue('composed.drill-unknown', 'warning', 'Mount geometry unresolved', `${mount.name}: a finite mounting point, nonzero drill axis and finite install order are required.`, ident));
      partiallyScreened++; continue;
    }
    const wp = applyTransform(xf, mp), a = rotateY(direction, xf.rotY), length = Math.hypot(...a), ax: Vec3 = [a[0] / length, a[1] / length, a[2] / length];
    const hOrder = order(mount), mountPos = steps.get(`${componentId}:cmp-step-${mount.id}`);
    const targetSolid = mount.mountTarget ? instanceOf.get(mount.mountTarget) : undefined;
    const targetPrimitive = targetSolid ? primitiveOf.get(targetSolid.id) : undefined;
    const targetOrder = targetPrimitive ? order(targetPrimitive) : undefined;
    const targetPos = targetPrimitive ? steps.get(`${componentId}:cmp-step-${targetPrimitive.id}`) : undefined;
    const targetAvailable = !!targetPrimitive && targetOrder! <= hOrder && targetPrimitive.kind !== 'reference' && targetPos !== undefined && mountPos !== undefined && targetPos < mountPos;
    const requiredSteps = ancestors(`${componentId}:cmp-step-${mount.id}`);
    if (targetPrimitive) {
      const targetStep = `${componentId}:cmp-step-${targetPrimitive.id}`;
      requiredSteps.add(targetStep); ancestors(targetStep, requiredSteps);
    }
    const targetFace = !!targetSolid && targetSolid.shape === 'box' && validBox(targetSolid) && substrateFace(targetSolid, wp, ax);
    const additionalUnknown: string[] = [];
    if (!targetSolid) additionalUnknown.push('exact mounting substrate/instance');
    else {
      if (!targetAvailable) additionalUnknown.push('mounting substrate before hardware in actual step list');
      if (!targetFace) additionalUnknown.push('mount point on declared substrate face with outward approach');
    }
    if (geometryUnverified) additionalUnknown.push('unresolved obstacle or scene geometry');
    if (mount.placeholder) additionalUnknown.push('physical identity of placeholder hardware');
    // Positive direction points outward from the modeled mount; keep target
    // itself in the collision set. An exact face touch is permitted by SAT
    // epsilon, but penetration is not a valid clearance exemption.
    const presentAt = (s: Solid, candidate: number, verifyCurrentSteps: boolean) => {
      if (s.id === targetSolid?.id) return true;
      const p = primitiveOf.get(s.id);
      if (!p) return true; // other assemblies, installed obstacles, unknown objects
      if (order(p) <= candidate) return true; // equal-order counts as present
      const stepId = `${componentId}:cmp-step-${p.id}`;
      if (requiredSteps.has(stepId)) return true;
      const sPos = steps.get(stepId);
      // A reference or untracked physical item has no actual installation
      // step. A numerical order alone is not evidence it can be absent.
      if (sPos === undefined) return true;
      return verifyCurrentSteps && sPos !== undefined && mountPos !== undefined && sPos < mountPos;
    };
    const evaluate = (profile: Tool, candidate: number, verifyCurrentSteps: boolean): Attempt => {
      const envelopes = toolBoxes(wp, ax, xf.rotY, profile, mount);
      const check = (boxes: Box[]): Blocker[] => {
        const blockers: Blocker[] = [];
        for (const { stage, box } of boxes) {
          if ([project.space.width, project.space.depth, project.space.height].every(pos)) {
            const walls = boundsOvershoot(box, project.space, 1e-6);
            if (!walls.inside) blockers.push({ stage, id: 'space-boundary', name: walls.sides.join(', '), depthIn: walls.overshoot });
          }
          for (const s of safeSolids) {
            if (!presentAt(s, candidate, verifyCurrentSteps)) continue;
            const overlap = obbOverlap(box, s, 1e-6);
            if (overlap.overlaps) blockers.push({ stage, id: s.id, name: s.name, depthIn: overlap.depth, ...(primitiveOf.get(s.id) ? { order: order(primitiveOf.get(s.id)!) } : {}) });
          }
        }
        return blockers;
      };
      const fixed = check(envelopes.fixed), left = check(envelopes.left), right = check(envelopes.right);
      const clearHands = [...(envelopes.left.length && !left.length ? ['left'] : []), ...(envelopes.right.length && !right.length ? ['right'] : [])];
      const handsBlocked = !!(envelopes.left.length && envelopes.right.length) && (profile.bothHandsRequired ? !!(left.length || right.length) : !!(left.length && right.length));
      const blockers = [...fixed, ...(handsBlocked ? [...left, ...right] : [])];
      return { tool: profile.name, blocked: blockers.length > 0, ...(blockers.length ? { blocker: blockers[0], blockers } : {}), unverified: [...envelopes.unknown, ...additionalUnknown], clearHands };
    };
    const results = tools.map(t => evaluate(t, hOrder, true));
    const anyBlocked = results.some(r => r.blocked), anyClear = results.some(r => !r.blocked);
    const blockedTools = results.filter(r => r.blocked).map(r => `${r.tool} blocked by ${r.blocker!.name} (${r.blocker!.stage}, ${r.blocker!.depthIn.toFixed(3)} in SAT overlap, id ${r.blocker!.id})`).join('; ');
    const clean = results.filter(r => !r.blocked);
    const cleanNames = clean.map(r => `${r.tool}${r.clearHands?.length ? ` (${r.clearHands.join('/')} hand)` : ''}`).join(', ');
    if (anyBlocked) {
      blockedMounts++;
      // Recommend an earlier, preview-only order only when every modeled
      // obstruction can be delayed within this same component and the exact
      // substrate is already installed. The actual typed operation changes
      // the real step list; no silent mutation or bypass of dependencies.
      const candidates = [...new Set(results.flatMap(r => r.blockers ?? []).filter(b => { const p = primitiveOf.get(b.id); return b.order !== undefined && b.id !== targetSolid?.id && !!p && steps.has(`${componentId}:cmp-step-${p.id}`); }).map(b => b.order! - 1))].sort((x, y) => y - x);
      let revised: number | undefined;
      if (targetAvailable && targetFace && !geometryUnverified) for (const next of candidates) {
        if (next >= hOrder || next < targetOrder! || !Number.isFinite(next)) continue;
        if (tools.some(t => !evaluate(t, next, false).blocked)) { revised = next; break; }
      }
      const suggestion = revised === undefined ? 'Review an earlier installation sequence, smaller measured tool or alternate approach; no feasible order is established without mounting dependencies.'
        : `Preview mount installOrder ${revised} (currently ${hOrder}); the selected substrate is already present and the modeled approach has an available tool at that order. Apply/recalculate through typed operations and verify the actual step list before machining.`;
      const first = results.find(r => r.blocked)!.blocker!;
      output.push(issue(anyClear ? 'composed.drill-access-tool-dependent' : 'composed.drill-access-blocked', anyClear ? 'warning' : 'error', anyClear ? 'Drill access depends on tool geometry' : 'Drill approach blocked at modeled installation step', `${mount.name} at mount (${mp.map(v => v.toFixed(2)).join(', ')}) with install order ${hOrder}: ${blockedTools}${cleanNames ? `; modeled boxes clear with ${cleanNames}` : ''}. ${suggestion}${mount.mountNote ? ` Note: ${mount.mountNote}` : ''}`, { ...ident, hardware: mount.name, blockerId: first.id, blockingStage: first.stage, overlapIn: first.depthIn, resultDetails: JSON.stringify(results), ...(revised !== undefined ? { suggestedInstallOrder: revised, previewOperation: JSON.stringify({ op: 'updateComposedPrimitive', nodeId: componentId, primitiveId: mount.id, patch: { installOrder: revised } }) } : {}) }));
    } else {
      dataSummary.push(`${mount.name}: modeled boxes clear for ${cleanNames}`);
      if (results.every(r => !r.unverified.length)) fullyScreened++; else partiallyScreened++;
    }
    const unknown = [...new Set(results.flatMap(r => r.unverified))];
    if (unknown.length) output.push(issue('composed.drill-unknown', 'warning', 'Drill screening incomplete', `${mount.name}: missing ${unknown.join(', ')}. No full clearance claim. Review hand/wrist posture, fastener penetration and support, cables and physical obstacles before work.`, { ...ident, unknown: unknown.join(', ') }));
  }
  if (dataSummary.length && !blockedMounts) output.push(issue('composed.drill-access-clear', partiallyScreened ? 'info' : 'pass', partiallyScreened ? 'Modeled drill boxes clear; scope incomplete' : 'Measured drill boxes clear in the modeled straight approach', `${dataSummary.join('; ')}. Screened within modeled box geometry and declared sequence only; not a guarantee of safe drilling.`, { componentId, fullyScreened, partiallyScreened }));
  output.push(issue('composed.drill-access-uncertainty', 'info', 'Scope of drill approach screening', 'Individually sized bit, extension, chuck, body, battery, mirrored hand envelopes, straight withdrawal sweep and fastener insertion are checked when measured. Legacy inputs without those dimensions use conservative whole-tool screening and explicitly remain unverified. Equal-order members, other assemblies, existing objects and workspace boundaries count as present. Box screening cannot establish substrate/fastener strength, wrist/cable movement, arbitrary approach or missing site obstacles.', { componentId, profileCount: tools.length }));
  return output;
}
