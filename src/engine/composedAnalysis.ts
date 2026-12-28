/**
 * Round 6: analysis for composed assemblies (motions, sequenced access, tote fit, fixed height, slope/leveling,
 * hardware planning status and drill approach/installation-order access).
 * Deterministic screening only; not sealed engineering, manufacturer drilling approval or code compliance.
 */
import type { DesignNode, Project, PurchaseCatalogItem, Scene, ValidationIssue } from './types';
import type { ComposedPrimitive } from './components/composed';
import { buildDefaultCatalog } from './catalog';
import { screenMotionHardware } from './composedHardware';
import { screenDrillAccess } from './drillAccess';
import { findMaxVerifiedPose, evaluateMotionPose, evaluateSequencedAccess } from './mechanisms';
import { resolvePrimitiveGeometry } from './components/composedGeometry';

import { composeTransform, IDENTITY_XF, solidAABB, solidCorners, obbOverlap, type Transform } from './geometry';
type Any = any;
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const constraint = (project: Project, key: string): Any => project.constraints.find((c) => c.key === key)?.value;
const push = (out: ValidationIssue[], code: string, severity: ValidationIssue['severity'], category: ValidationIssue['category'], title: string, message: string, data?: Any) => { out.push({ id: `composed-${code}-${out.length}`, code, severity, category, title, message, ...(data ? { data } : {}) } as ValidationIssue); };

/** Collect nested composed nodes in their actual parent-local placement frames. */
function collectComposed(nodes: DesignNode[], parent = IDENTITY_XF, rootId?: string, depth = 0): Array<{node: DesignNode; xf: Transform; root: string}> {
  if (depth > 8 || !Array.isArray(nodes)) return [];
  const out: Array<{node: DesignNode; xf: Transform; root: string}> = [];
  for (const node of nodes) {
    if(!node||typeof node.id!=='string')continue;
    const xf = composeTransform(parent, node.placement ?? {x:0,y:0,z:0,rotY:0});
    const root = rootId ?? node.id;
    if (node.kind === 'assembly' && Array.isArray(node.assembly?.nodes)) out.push(...collectComposed(node.assembly!.nodes, xf, root, depth + 1));
    else if (node.type === 'composed.assembly') out.push({node, xf, root});
  }
  return out;
}

export function evaluateComposedAssemblies(project: Project, scene: Scene, catalog: PurchaseCatalogItem[] = buildDefaultCatalog()): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodes = collectComposed(project.design.nodes);
  if (!nodes.length) return issues;
  const substitutes = project.preferences.substitutes ?? {};
  for (const {node, xf, root} of nodes) {
    const issueStart = issues.length;
    const rawPrims = Array.isArray(node.params?.primitives) ? node.params.primitives : [];
    const prims = rawPrims.filter(p => p && typeof p === 'object' && typeof p.id === 'string') as ComposedPrimitive[];
    if (prims.length !== rawPrims.length) push(issues, 'composed.geometry-unknown', 'warning', 'geometry', 'Unknown primitive geometry', 'Malformed composed primitive entries cannot establish clearance or hardware readiness.');
    const solids = scene.solids.filter(s => s.componentId === node.id && s.rootNodeId === root);
    const motions = scene.motions.filter(m => m.componentId === node.id && m.rootNodeId === root);
    const pl = {x:xf.dx,y:xf.dy,z:xf.dz,rotY:xf.rotY};

    // 1) Motion collisions / limits and uncertainty (sampled + bisection as implemented in mechanisms.ts)
    const motionSummaries: string[] = [];
    let uncertain = '';
    for (const m of motions) {
      if (!m.movingSolidIds || !m.movingSolidIds.length) continue;
      let res: Any;
      try { res = findMaxVerifiedPose(project, scene, m.id, { steps: 30, eps: 0.06 }); } catch (e: any) { push(issues, 'composed.motion-unverified', 'warning', 'clearance', 'Motion could not be evaluated', `${m.name}: ${e?.message ?? String(e)}`, { motionId: m.id }); continue; }
      uncertain = res.uncertaintyLabel || uncertain;
      if (!res.clear) {
        const fc = res.firstContact;
        // A drawer behind a closed hinged door is an intentional interlock: evaluate the door-first sequence instead of failing blindly.
        const doorMotions = motions.filter((d) => (d.kind === 'door' || d.kind === 'access') && d.id !== m.id);
        let sequencedOk = false; let seqDoorId: string | undefined;
        if ((m.kind === 'drawer' || m.kind === 'slide' || m.kind === 'container') && doorMotions.length) {
          for (const dm of doorMotions) {
            try {
              const seq = evaluateSequencedAccess(project, scene, m.id, dm.id);
              if (seq.sequenceExists) {
                sequencedOk = true; seqDoorId = dm.id;
                push(issues, 'composed.sequenced-access-ok', 'pass', 'clearance', 'Door-first sequence permits pull-out travel', `${m.name} is blocked while ${dm.name} is closed (intermediate collision), but the door-first sequence opens ${dm.name} then pulls the drawer clear in sampled poses. ${seq.note}`, { motionId: m.id, doorMotionId: dm.id });
                motionSummaries.push(`${m.name}: clear only after opening ${dm.name} first`);
                break;
              }
            } catch { /* try next door motion */ }
          }
        }
        if (!sequencedOk) {
          push(issues, 'composed.motion-blocked', 'error', 'clearance', 'Motion is blocked before full travel', `${m.name} (${m.kind}) stops at t=${num(res.maxVerifiedT).toFixed(3)} (${fc?.atTravelIn !== undefined ? `${num(fc.atTravelIn).toFixed(2)} in travel` : fc?.atAngleDeg !== undefined ? `${num(fc.atAngleDeg).toFixed(1)} deg` : 'limited pose'}): ${res.limitingReason}`, { motionId: m.id, maxVerifiedT: res.maxVerifiedT, maxVerifiedTravelIn: res.maxVerifiedTravelIn, maxVerifiedAngleDeg: res.maxVerifiedAngleDeg, blockingObject: res.limitingObject ?? null });
        }
      } else {
        motionSummaries.push(`${m.name}: clear through modeled travel ${m.travelIn !== undefined ? `${num(m.travelIn).toFixed(2)} in` : m.angleDeg !== undefined ? `${num(m.angleDeg).toFixed(1)} deg` : ''}`.trim());
      }
    }
    if (motions.length) {
      push(issues, 'composed.motion-uncertainty', 'info', 'clearance', 'Motion checks are sampled approximations', `${motions.length} motion(s) checked from t=0 upward. ${uncertain || 'Sampled pose checks with 3D SAT; not a continuous proof.'} Manufacturer hinge/runner kinematics, stops, deflection and operator hand access remain separate.`, { motionCount: motions.length });
      if (motionSummaries.length) push(issues, 'composed.motion-clear', 'pass', 'clearance', 'Modeled motion travel is clear', motionSummaries.join('; '), { clearCount: motionSummaries.length });
    }

    // 2) Screen all modeled door/slide combinations, not just the first
    // convenient pair. This is deliberately bounded and disclosed; matching
    // pose fractions do not prove arbitrary independent motion schedules.
    const doors= motions.filter(m=>m.kind==='door'||m.kind==='access');
    const drawers=motions.filter(m=>m.kind==='drawer'||m.kind==='slide'||m.kind==='container');
    const totalPairs=doors.length*drawers.length;
    const budget=64;
    let screened=0;
    outer: for(const door of doors) for(const drawer of drawers) {
      if(screened>=budget)break outer;
      screened++;
      try {
        let firstHit: { t: number; pose: any } | null = null;
        for (const t of [0,0.25, 0.5, 0.75, 1]) {
          const together = evaluateMotionPose(project, scene, drawer.id, t, { otherMotionId: door.id, otherT: t, eps: 0.06 });
          if (!together.clear) { firstHit = { t, pose: together }; break; }
        }
        if (firstHit) {
          const st = firstHit.pose.strikes[0];
          const when=firstHit.t===0?'closed simultaneous pose':firstHit.t===1?'fully open simultaneous pose':'intermediate simultaneous pose';
          push(issues, 'composed.motion-interference', 'warning', 'clearance', `Door and pull-out collide at ${when}`, `${drawer.name} + ${door.name} at ${when} t=${firstHit.t} for both motions: ${st ? st.message : 'contact detected'}. Provide sequencing/interlock guidance or reposition; do not assume both move together safely. Sample t=1 alone is not proof of clear intermediate motion.`, { drawerMotionId: drawer.id, doorMotionId: door.id, atT: firstHit.t, strike: st ? { moving: st.movingName, other: st.otherName, depthIn: st.depthIn } : null });
        } else {
          push(issues, 'composed.motion-joint-clear', 'pass', 'clearance', 'Door and pull-out clear at sampled simultaneous poses', `${door.name} and ${drawer.name} are clear at matching fractions t=0, 0.25, 0.5, 0.75 and 1. Different timing or multiple moving groups still need a separately checked sequence.`, { drawerMotionId: drawer.id, doorMotionId: door.id });
        }
      } catch (e: any) { push(issues, 'composed.motion-unverified', 'warning', 'clearance', 'Combined door/pull-out pose could not be evaluated', String(e?.message ?? e),{drawerMotionId:drawer.id,doorMotionId:door.id}); }
    }
    if(screened<totalPairs)push(issues,'composed.motion-unverified','warning','clearance','Some simultaneous combinations are not checked',`Automatic pair screening is bounded to ${budget} combinations; ${totalPairs-screened} of ${totalPairs} door/pull-out combinations were not automatically sampled. Inspect each remaining pair and actual timing before use.`,{screened,totalPairs});

    // 3) Distinct measured lidded totes / bins: fit within top/footprint and no bin-bin overlap
    const bins = prims.filter((p) => p.role === 'bin' || /tote|bin/i.test(String(p.name ?? '')) && p.kind === 'reference');
    if (bins.length) {
      const geo = resolvePrimitiveGeometry(prims);
      const binBoxes = geo.filter((g) => bins.some((b) => g.primId === b.id)).flatMap((g) => g.instances.map((inst) => ({ primId: g.primId, name: g.name, center: inst.center, size: inst.size, rotY: inst.rotY })));
      const names = new Set(binBoxes.map((b) => b.name)); const dims = new Set(binBoxes.map((b) => b.size.map((x) => x.toFixed(3)).join('x')));
      if (binBoxes.length < bins.length) push(issues, 'composed.bin-missing', 'error', 'geometry', 'A measured tote/bin reference is missing geometry', `Expected ${bins.length} bin reference(s), resolved ${binBoxes.length}.`);
      let overlaps = 0; const pairMsgs: string[] = [];
      for (let i = 0; i < binBoxes.length; i++) for (let j = i + 1; j < binBoxes.length; j++) {
        const a = binBoxes[i], b = binBoxes[j];
        const ov = obbOverlap(a,b,0.05);
        if (ov.overlaps) { overlaps++; pairMsgs.push(`${a.name} vs ${b.name}: approximately ${ov.depth.toFixed(2)} in minimum SAT-axis penetration`); }
      }
      if (overlaps) push(issues, 'composed.bin-overlap', 'error', 'geometry', 'Tote/bin references overlap', `${overlaps} overlapping pair(s): ${pairMsgs.slice(0, 4).join('; ')}. Adjust measured positions/bay sizes; overlapping totes cannot be extracted or serviced independently.`, { overlaps });
      else push(issues, 'composed.bin-fit', 'pass', 'geometry', 'Tote boxes do not overlap each other', `${binBoxes.length} bin reference(s) resolved with ${names.size} distinct identities and ${dims.size} distinct size set(s); no pairwise overlap in the modeled positions. Verify lid lips, handles and actual measured dimensions before building bays.`, { bins: binBoxes.length, distinctSizes: dims.size });
    }

    // 4) Fixed finished working height + slope/leveling vs rolling states
    const topSolids = solids.filter((s) => s.role === 'top' || s.role === 'countertop');
    if (topSolids.length) {
      const topY = Math.max(...topSolids.map(s => solidAABB(s).max[1])) - pl.y;
      const target = constraint(project, 'workingHeightIn');
      if (target !== undefined && Number.isFinite(Number(target))) {
        const diff = topY - Number(target);
        if (Math.abs(diff) > 0.06) push(issues, 'composed.height-mismatch', 'error', 'geometry', 'Finished working height differs from the fixed requirement', `Modeled top surface at ${topY.toFixed(3)} in above the node base vs required ${Number(target).toFixed(3)} in (difference ${diff.toFixed(3)} in). Adjust frame/top/leveling geometry; do not silently change the requirement.`, { modeledTopY: +topY.toFixed(3), requiredWorkingHeightIn: Number(target), differenceIn: +diff.toFixed(3) });
        else push(issues, 'composed.height-ok', 'pass', 'geometry', 'Finished working height matches the fixed requirement', `Modeled top surface ${topY.toFixed(3)} in vs required ${Number(target).toFixed(3)} in (difference ${diff.toFixed(3)} in).`, { modeledTopY: +topY.toFixed(3), requiredWorkingHeightIn: Number(target) });
      }
      const slopeXRaw = constraint(project, 'floorSlopeXPct') ?? constraint(project, 'floorSlopePct') ?? 0;
      const slopeZRaw = constraint(project, 'floorSlopeZPct') ?? 0;
      const slopeX = Number(slopeXRaw), slopeZ = Number(slopeZRaw);
      if (!Number.isFinite(slopeX) || !Number.isFinite(slopeZ)) push(issues, 'composed.slope-unverified', 'warning', 'geometry', 'Floor slopes unresolved', 'Both floor axes require finite measured slopes; leveling cannot be inferred.');
      else if (Math.abs(slopeX) > 0 || Math.abs(slopeZ) > 0) {
        // A linear floor plane: range at all transformed footprint corners,
        // not merely width times one positive slope. Top footprint is a
        // conservative planning envelope, not measured foot contact geometry.
        const heights = topSolids.flatMap(s => solidCorners(s).map(v => (v[0]*slopeX+v[2]*slopeZ)/100));
        const crossSlopeDelta = Math.max(...heights)-Math.min(...heights);
        const hasRole = (role: 'leveling-foot' | 'caster') => prims.some(p => {
          if (p.kind !== 'bought' || p.placeholder || !Number.isInteger(p.qty ?? 1) || (p.qty ?? 1) < 1 || !p.itemKey) return false;
          const k = substitutes[p.itemKey] ?? p.itemKey;
          const items = catalog.filter(c => c.itemKey === k);
          return items.length === 1 && items[0].motionHardware?.role === role && (!p.unit || p.unit === items[0].unit);
        });
        const leveling = hasRole('leveling-foot'), casters = hasRole('caster');
        const range = Number(constraint(project, 'levelingRangeIn') ?? 0);
        const data = { slopePct: slopeX, slopeXPct: slopeX, slopeZPct: slopeZ, crossSlopeDeltaIn: +crossSlopeDelta.toFixed(3) };
        const slopeText = `Floor-plane slope X ${slopeX}%, Z ${slopeZ}% across the modeled top footprint requires ${crossSlopeDelta.toFixed(3)} in leveling range`;
        if (!leveling) push(issues, 'composed.slope-missing-leveling', 'error', 'geometry', 'Sloped floor requires adjustable leveling supports', `${slopeText}; no catalog leveling-foot family is specified.`, data);
        else if (Number.isFinite(range) && range > 0 && crossSlopeDelta > range + 1e-6) push(issues, 'composed.slope-leveling-range', 'error', 'geometry', 'Leveling adjustment exceeds the modeled adjustment range', `${slopeText}, over the declared ${range.toFixed(3)} in range. Adjust support layout/product; measure actual foot locations before work.`, { ...data, requiredAdjustmentIn: +crossSlopeDelta.toFixed(3), levelingRangeIn: range });
        else push(issues, 'composed.slope-leveling', 'warning', 'geometry', 'Sloped-floor leveling requirement computed — verify measured slope and product range', `${slopeText}${range > 0 ? ` (declared ${range.toFixed(3)} in)` : ' (product range unresolved)'}${casters ? '; rolling state is repositioning only — secure casters and obtain stable foot support before work' : ''}. Actual foot contact geometry, brake reach, caster sweep, load/capacity and stability remain unverified.`, { ...data, levelingRangeIn: range || null, rollingMode: casters });
      }
    }

    // 5) Exact catalog motion hardware identity and dependency screen; 6) segmented drill access.
    const mountRequiredIds = new Set(prims.filter(p => p.kind === 'bought' && !!p.itemKey && catalog.some(c => (c.itemKey === p.itemKey || c.itemKey === substitutes[p.itemKey!]) && !!c.motionHardware && ['hinge','runner','mounting-plate','locking-device','caster','leveling-foot'].includes(c.motionHardware.role))).map(p=>p.id));
    for (const finding of [...screenMotionHardware(prims, motions, node.id, catalog, substitutes), ...screenDrillAccess(project, scene, node.id, prims, xf, mountRequiredIds)]) {
      issues.push({ id: `composed-${finding.code}-${issues.length}`, ...finding });
    }
    for (const issue of issues.slice(issueStart)) {
      issue.nodeId = root;
      issue.componentId = node.id;
      issue.rootNodeId = root;
    }
  }
  return issues;
}
