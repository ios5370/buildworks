/**
 * Round 6: analysis for composed assemblies (motions, sequenced access, tote fit, fixed height, slope/leveling,
 * hardware planning status and drill approach/installation-order access).
 * Deterministic screening only; not sealed engineering, manufacturer drilling approval or code compliance.
 */
import type { Analysis, Project, Scene, ValidationIssue } from './types';
import { findMaxVerifiedPose, evaluateMotionPose, evaluateSequencedAccess } from './mechanisms';
import { resolvePrimitiveGeometry } from './components/composedGeometry';

type Any = any;
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const constraint = (project: Project, key: string): Any => project.constraints.find((c) => c.key === key)?.value;
const push = (out: ValidationIssue[], code: string, severity: ValidationIssue['severity'], category: ValidationIssue['category'], title: string, message: string, data?: Any) => { out.push({ id: `composed-${code}-${out.length}`, code, severity, category, title, message, ...(data ? { data } : {}) } as ValidationIssue); };

function rotateYLocal(p: [number, number, number], deg: number): [number, number, number] { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; }

export function evaluateComposedAssemblies(project: Project, scene: Scene): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodes = project.design.nodes.filter((n) => n.type === 'composed.assembly');
  if (!nodes.length) return issues;
  const cat = (n: Any): Any[] => (Array.isArray(n.params?.primitives) ? n.params.primitives : []);
  const compIds = nodes.map((n) => n.id);
  const compSolids = (nodeId: string) => scene.solids.filter((s) => s.rootNodeId === nodeId);
  const compMotions = (nodeId: string) => scene.motions.filter((m) => m.rootNodeId === nodeId);
  const nodePlacement = (nodeId: string) => project.design.nodes.find((n) => n.id === nodeId)?.placement ?? { x: 0, y: 0, z: 0, rotY: 0 };

  for (const node of nodes) {
    const prims = cat(node);
    const solids = compSolids(node.id);
    const motions = compMotions(node.id);
    const pl = nodePlacement(node.id);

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
        if ((m.kind === 'drawer' || m.kind === 'slide') && doorMotions.length) {
          for (const dm of doorMotions) {
            try {
              const seq = evaluateSequencedAccess(project, scene, m.id, dm.id);
              if (seq.sequenceExists) {
                sequencedOk = true; seqDoorId = dm.id;
                push(issues, 'composed.sequenced-access-ok', 'pass', 'clearance', 'Door-first sequence permits drawer travel', `${m.name} is blocked while ${dm.name} is closed (intermediate collision), but the door-first sequence opens ${dm.name} then pulls the drawer clear in sampled poses. ${seq.note}`, { motionId: m.id, doorMotionId: dm.id });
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

    // 2) Door + drawer together (simultaneous pose) and sequenced access
    const door = motions.find((m) => (m.kind === 'door' || m.kind === 'access') && !/wing/i.test(m.name)) ?? motions.find((m) => m.kind === 'door' || m.kind === 'access');
    const drawer = motions.find((m) => m.kind === 'drawer' || m.kind === 'slide');
    if (door && drawer) {
      try {
        let firstHit: { t: number; pose: any } | null = null;
        for (const t of [0.25, 0.5, 0.75, 1]) {
          const together = evaluateMotionPose(project, scene, drawer.id, t, { otherMotionId: door.id, otherT: t, eps: 0.06 });
          if (!together.clear) { firstHit = { t, pose: together }; break; }
        }
        if (firstHit) {
          const st = firstHit.pose.strikes[0];
          push(issues, 'composed.motion-interference', 'warning', 'clearance', 'Door and drawer collide at an intermediate simultaneous pose', `${drawer.name} + ${door.name} at intermediate simultaneous pose t=${firstHit.t} for both motions: ${st ? st.message : 'contact detected'}. Provide sequencing/interlock guidance or reposition; do not assume both move together safely. Sample t=1 alone is not proof of clear intermediate motion.`, { drawerMotionId: drawer.id, doorMotionId: door.id, atT: firstHit.t, strike: st ? { moving: st.movingName, other: st.otherName, depthIn: st.depthIn } : null });
        } else {
          push(issues, 'composed.motion-joint-clear', 'pass', 'clearance', 'Door and drawer clear together across sampled simultaneous poses', `${door.name} and ${drawer.name} are clear at simultaneous t=0.25, 0.5, 0.75 and 1 in the sampled 3D SAT pose check.`, { drawerMotionId: drawer.id, doorMotionId: door.id });
        }
      } catch (e: any) { push(issues, 'composed.motion-unverified', 'warning', 'clearance', 'Combined door/drawer pose could not be evaluated', String(e?.message ?? e)); }
    }

    // 3) Distinct measured lidded totes / bins: fit within top/footprint and no bin-bin overlap
    const bins = prims.filter((p) => p.role === 'bin' || /tote|bin/i.test(String(p.name ?? '')) && p.kind === 'reference');
    if (bins.length) {
      const geo = resolvePrimitiveGeometry(prims);
      const binBoxes = geo.filter((g) => bins.some((b) => g.primId === b.id)).flatMap((g) => g.instances.map((inst) => ({ primId: g.primId, name: g.name, center: inst.center, size: inst.size })));
      const names = new Set(binBoxes.map((b) => b.name)); const dims = new Set(binBoxes.map((b) => b.size.map((x) => x.toFixed(3)).join('x')));
      if (binBoxes.length < bins.length) push(issues, 'composed.bin-missing', 'error', 'geometry', 'A measured tote/bin reference is missing geometry', `Expected ${bins.length} bin reference(s), resolved ${binBoxes.length}.`);
      let overlaps = 0; const pairMsgs: string[] = [];
      for (let i = 0; i < binBoxes.length; i++) for (let j = i + 1; j < binBoxes.length; j++) {
        const a = binBoxes[i], b = binBoxes[j];
        const ov = [0, 1, 2].map((k) => Math.min(a.center[k] + a.size[k] / 2, b.center[k] + b.size[k] / 2) - Math.max(a.center[k] - a.size[k] / 2, b.center[k] - b.size[k] / 2));
        if (ov.every((x) => x > 0.05)) { overlaps++; pairMsgs.push(`${a.name} vs ${b.name} overlap ${ov.map((x) => x.toFixed(2)).join(' x ')} in`); }
      }
      if (overlaps) push(issues, 'composed.bin-overlap', 'error', 'geometry', 'Tote/bin references overlap', `${overlaps} overlapping pair(s): ${pairMsgs.slice(0, 4).join('; ')}. Adjust measured positions/bay sizes; overlapping totes cannot be extracted or serviced independently.`, { overlaps });
      else push(issues, 'composed.bin-fit', 'pass', 'geometry', 'Distinct measured totes fit without overlap', `${binBoxes.length} bin reference(s) resolved with ${names.size} distinct identities and ${dims.size} distinct size set(s); no pairwise overlap in the modeled positions. Verify lid lips, handles and actual measured dimensions before building bays.`, { bins: binBoxes.length, distinctSizes: dims.size });
    }

    // 4) Fixed finished working height + slope/leveling vs rolling states
    const topSolids = solids.filter((s) => s.role === 'top' || s.role === 'countertop');
    if (topSolids.length) {
      const topY = Math.max(...topSolids.map((s) => s.center[1] + s.size[1] / 2)) - pl.y;
      const target = constraint(project, 'workingHeightIn');
      if (target !== undefined && Number.isFinite(Number(target))) {
        const diff = topY - Number(target);
        if (Math.abs(diff) > 0.06) push(issues, 'composed.height-mismatch', 'error', 'geometry', 'Finished working height differs from the fixed requirement', `Modeled top surface at ${topY.toFixed(3)} in above the node base vs required ${Number(target).toFixed(3)} in (difference ${diff.toFixed(3)} in). Adjust frame/top/leveling geometry; do not silently change the requirement.`, { modeledTopY: +topY.toFixed(3), requiredWorkingHeightIn: Number(target), differenceIn: +diff.toFixed(3) });
        else push(issues, 'composed.height-ok', 'pass', 'geometry', 'Finished working height matches the fixed requirement', `Modeled top surface ${topY.toFixed(3)} in vs required ${Number(target).toFixed(3)} in (difference ${diff.toFixed(3)} in).`, { modeledTopY: +topY.toFixed(3), requiredWorkingHeightIn: Number(target) });
      }
      const slopePct = Number(constraint(project, 'floorSlopePct') ?? 0);
      if (Number.isFinite(slopePct) && slopePct > 0) {
        const topMinX = Math.min(...topSolids.map((s) => s.center[0] - s.size[0] / 2)), topMaxX = Math.max(...topSolids.map((s) => s.center[0] + s.size[0] / 2));
        const topWidth = topMaxX - topMinX;
        const crossSlopeDelta = topWidth * slopePct / 100;
        const leveling = prims.some((p) => /level/i.test(String(p.itemKey ?? '')) || /leveling/i.test(String(p.name ?? '')));
        const casters = prims.some((p) => /caster/i.test(String(p.itemKey ?? '')) || /caster/i.test(String(p.name ?? '')));
        const range = Number(constraint(project, 'levelingRangeIn') ?? 0);
        if (!leveling) push(issues, 'composed.slope-missing-leveling', 'error', 'geometry', 'Sloped floor requires adjustable leveling supports', `Floor slope ${slopePct}% across ${topWidth.toFixed(2)} in top width needs ${crossSlopeDelta.toFixed(3)} in side-to-side leveling adjustment; no leveling foot primitive is modeled.`, { slopePct, crossSlopeDeltaIn: +crossSlopeDelta.toFixed(3) });
        else if (Number.isFinite(range) && range > 0 && crossSlopeDelta > range + 1e-6) push(issues, 'composed.slope-leveling-range', 'error', 'geometry', 'Leveling adjustment exceeds the modeled adjustment range', `Required ${crossSlopeDelta.toFixed(3)} in across the slope exceeds modeled leveling range ${range.toFixed(3)} in. Use a larger range/adjust layout; rolling on the slope is not a level working state.`, { requiredAdjustmentIn: +crossSlopeDelta.toFixed(3), levelingRangeIn: range });
        else push(issues, 'composed.slope-leveling', 'warning', 'geometry', 'Sloped-floor leveling requirement computed - verify measured slope and product range', `Slope ${slopePct}% across ${topWidth.toFixed(2)} in requires ${crossSlopeDelta.toFixed(3)} in side-to-side leveling adjustment${range > 0 ? ` (modeled range ${range.toFixed(3)} in)` : ' (leveling product range not yet verified)'}${casters ? '; rolling state is for repositioning only - lock casters and engage leveling feet before work' : ''}. Measured/synthetic slope must be confirmed on site.`, { slopePct, crossSlopeDeltaIn: +crossSlopeDelta.toFixed(3), levelingRangeIn: range || null, rollingMode: casters });
      }
    }

    // 5) Hardware planning status + motion hardware presence
    const bought = prims.filter((p) => p.kind === 'bought');
    const planningKeys = new Set<string>();
    for (const p of bought) {
      const k = String(p.itemKey ?? '');
      if (/blum|side-mount-runner|leveling-foot|drawer-slide/i.test(k)) planningKeys.add(k);
      if (p.group) { /* grouped hardware validated below */ }
    }
    if (planningKeys.size) push(issues, 'composed.hardware-planning-reference', 'warning', 'code', 'Hardware entries are planning references, not verified current manufacturer instructions', `Selected hardware (${[...planningKeys].join(', ')}) carries planning-reference limits/notes only. Verify current manufacturer installation instructions, drilling/mounting positions, clearances, load/cycle ratings, door weights and local requirements before machining, ordering or claiming fit. No manufacturer approval is claimed.`, { itemKeys: [...planningKeys].join(',') });
    for (const m of motions) {
      if (m.kind === 'drawer' || m.kind === 'slide') {
        const grp = motions.length ? String(m.id).replace(/^.*cmp-motion-/, '') : '';
        const hardware = bought.some((p) => p.group && grp.endsWith(String(p.group)) && /slide|runner|tandem/i.test(String(p.itemKey ?? '')));
        if (!hardware) push(issues, 'composed.motion-hardware-missing', 'error', 'geometry', 'Drawer motion has no paired runner/slide hardware', `${m.name} needs a listed side-mount/undermount runner or slide pair associated with its group; motion hardware is not invented.`, { motionId: m.id });
      }
      if (m.kind === 'door' || m.kind === 'access') {
        const grp = String(m.id).replace(/^.*cmp-motion-/, '');
        const hardware = bought.some((p) => p.group && grp.endsWith(String(p.group)) && /hinge|blum-clip-top/i.test(String(p.itemKey ?? '') + ' ' + String(p.name ?? '')));
        if (!hardware) push(issues, 'composed.motion-hardware-missing', 'error', 'geometry', 'Door/wing motion has no hinge hardware', `${m.name} needs listed hinge hardware associated with its group; motion hardware is not invented.`, { motionId: m.id });
      }
    }

    // 6) Drill approach with two tool profiles (equal reach, different body size) and installation-order resolution
    const profiles = constraint(project, 'drillAccessProfiles');
    const toolProfiles: Array<{ name: string; reachIn: number; bodyLengthIn: number; bodyHeightIn: number; bodyWidthIn?: number }> = Array.isArray(profiles) && profiles.length
      ? profiles.map((x: any) => ({ name: String(x.name), reachIn: num(x.reachIn, 3), bodyLengthIn: num(x.bodyLengthIn, 6), bodyHeightIn: num(x.bodyHeightIn, 4), bodyWidthIn: num(x.bodyWidthIn, x.bodyHeightIn ?? 4) }))
      : [];
    const mountPrims = bought.filter((p) => Array.isArray(p.mountPointIn));
    if (mountPrims.length && toolProfiles.length) {
      const geo = resolvePrimitiveGeometry(prims);
      const orderOf = new Map<string, number>();
      prims.forEach((p, i) => orderOf.set(String(p.id), p.installOrder ?? i));
      const solidInfo = (s: any) => { const prim = prims.find((p) => s.id.includes(String(p.id))); return { order: prim ? (prim.installOrder ?? 0) : 0, primId: prim?.id ?? null }; };
      const summary: string[] = []; let blockedCount = 0;
      for (const hp of mountPrims) {
        const mp = hp.mountPointIn as [number, number, number]; const axRaw = (hp.drillAxis ?? [0, 0, 1]) as [number, number, number];
        const rp = rotateYLocal(mp, pl.rotY ?? 0); const wp: [number, number, number] = [pl.x + rp[0], pl.y + rp[1], pl.z + rp[2]];
        const rax = rotateYLocal(axRaw, pl.rotY ?? 0); const alen = Math.hypot(...rax) || 1; const ax: [number, number, number] = [rax[0] / alen, rax[1] / alen, rax[2] / alen];
        const hOrder = hp.installOrder ?? prims.indexOf(hp);
        const results: Array<{ tool: string; ok: boolean; blocker?: string }> = [];
        for (const tp of toolProfiles) {
          const total = Math.max(tp.reachIn, 0) + Math.max(tp.bodyLengthIn, 0);
          const cx = wp[0] + ax[0] * total / 2, cy = wp[1] + ax[1] * total / 2, cz = wp[2] + ax[2] * total / 2;
          const halfW = (tp.bodyWidthIn ?? tp.bodyHeightIn) / 2, halfH = tp.bodyHeightIn / 2;
          const req = { min: [cx - Math.abs(ax[0]) * total / 2 - (ax[0] ? 0.01 : halfW), cy - Math.abs(ax[1]) * total / 2 - (ax[1] ? 0.01 : halfH), cz - Math.abs(ax[2]) * total / 2 - (ax[2] ? 0.01 : halfW)], max: [cx + Math.abs(ax[0]) * total / 2 + (ax[0] ? 0.01 : halfW), cy + Math.abs(ax[1]) * total / 2 + (ax[1] ? 0.01 : halfH), cz + Math.abs(ax[2]) * total / 2 + (ax[2] ? 0.01 : halfW)] };
          let blocker: string | null = null;
          for (const s of solids) {
            if (s.visualOnly) continue;
            const info = solidInfo(s);
            // Only solids already installed before this hardware step obstruct the approach. Same-group moving parts are assumed removable/at hand.
            if (info.order >= hOrder) continue;
            if (hp.group && info.primId && prims.find((p) => p.id === info.primId)?.group === hp.group) continue;
            if (s.rotY && Math.abs(s.rotY - (pl.rotY ?? 0)) > 0.1) continue; // skip rotated mock; conservative note below
            const bmin = [s.center[0] - s.size[0] / 2, s.center[1] - s.size[1] / 2, s.center[2] - s.size[2] / 2];
            const bmax = [s.center[0] + s.size[0] / 2, s.center[1] + s.size[1] / 2, s.center[2] + s.size[2] / 2];
            const overlap = req.min.every((v, k) => bmax[k] > v + 0.02) && req.max.every((v, k) => bmin[k] < v - 0.02);
            if (overlap) { blocker = s.name; break; }
          }
          results.push({ tool: tp.name, ok: !blocker, ...(blocker ? { blocker } : {}) });
        }
        const anyBlocked = results.some((r) => !r.ok), anyOk = results.some((r) => r.ok);
        if (anyBlocked) {
          blockedCount++;
          const blockedTools = results.filter((r) => !r.ok).map((r) => `${r.tool} blocked by ${r.blocker}`).join('; ');
          const okTools = results.filter((r) => r.ok).map((r) => r.tool).join(', ');
          push(issues, anyOk ? 'composed.drill-access-tool-dependent' : 'composed.drill-access-blocked', anyOk ? 'warning' : 'error', 'clearance', anyOk ? 'Drill access depends on which tool is used' : 'Drill approach is blocked at the modeled installation step', `${hp.name || hp.itemKey} at mount (${mp.map((v) => v.toFixed(2)).join(', ')}) with install order ${hOrder}: ${blockedTools}${okTools ? `; clear with ${okTools}` : ''}. Equal reach does not mean equal body clearance. Change the installation order (install this hardware before the enclosing member), use a compact tool/right-angle or offset attachment, or provide a drilled access opening.${hp.mountNote ? ` Note: ${hp.mountNote}` : ''}`, { hardware: hp.name ?? hp.itemId ?? hp.id, results: results as any, installOrder: hOrder });
        } else {
          summary.push(`${hp.name || hp.itemKey}: clear for ${results.map((r) => r.tool).join(' & ')}`);
        }
      }
      if (summary.length && !blockedCount) push(issues, 'composed.drill-access-clear', 'pass', 'clearance', 'Drill approach is clear for both modeled tools at the installation step', `${summary.join('; ')}. Screened as an AABB tool-envelope sweep (bit near mount, body extending along the drill axis); real chuck, battery, hand, screw placement and withdrawal still require shop verification.`, { profiles: toolProfiles.map((t) => t.name).join(', ') });
      push(issues, 'composed.drill-access-uncertainty', 'info', 'clearance', 'Drill approach check scope', 'AABB screening of two tool profiles (reach, body length, body height/width) along the declared drill axis at the modeled installation order. Hand, wrist, battery orientation, trigger clearance, screw length/chuck and withdrawal path are approximated, not measured. Rotated non-node solids are skipped and flagged as uncertainty.', { profileCount: toolProfiles.length });
    }
    void compIds;
  }
  return issues;
}
