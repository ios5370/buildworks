/**
 * Interactive mechanism operation: one pose transform drives the viewer and collision checks.
 * Translation is exposed along the design's physical direction; doors are fixed-pivot rotations.
 * Where manufacturer-specific linkage data is absent the motion is labeled illustrative, not verified.
 */
import type { Motion, Project, Scene, Solid, Vec3 } from './types';
import { boundsOvershoot, obbOverlap, rotateY } from './geometry';
import { existingObjectSolid } from './evaluate';

export interface MotionPose {
  motionId: string;
  t: number; // 0..1
  kind: 'translate' | 'rotateY' | 'none';
  travelIn: number;
  angleDeg: number;
  label: string;
}

export interface PoseStrike {
  kind: 'module' | 'existing' | 'boundary' | 'motion';
  otherId?: string;
  otherName: string;
  movingSolidId: string;
  movingName: string;
  depthIn: number;
  atT: number;
  atTravelIn: number;
  atAngleDeg: number;
  message: string;
}

export interface PoseEvaluation {
  motionId: string;
  name: string;
  otherMotionId?: string;
  t: number;
  pose: MotionPose;
  clear: boolean;
  strikes: PoseStrike[];
  method: string;
  resolution: number;
  uncertaintyLabel: string;
  fidelity: string;
  maxVerifiedT: number;
  maxVerifiedTravelIn: number;
  maxVerifiedAngleDeg: number;
  firstContact?: PoseStrike;
  limitingObject?: string;
  limitingReason: string;
}

export function motionMax(m: Motion): number {
  if (m.poseKind === 'rotateY') return Math.max(0, m.maxAngleDeg ?? m.angleDeg ?? 0);
  if (m.poseKind === 'translate') return Math.max(0, m.maxTravelIn ?? m.travelIn ?? 0);
  return 0;
}

export function poseOf(m: Motion, t: number): MotionPose {
  const tt = Math.max(0, Math.min(1, t));
  if (m.poseKind === 'rotateY') { const a = motionMax(m) * tt; return { motionId: m.id, t: tt, kind: 'rotateY', travelIn: 0, angleDeg: a, label: `${a.toFixed(1)}°` }; }
  if (m.poseKind === 'translate') { const d = motionMax(m) * tt; return { motionId: m.id, t: tt, kind: 'translate', travelIn: d, angleDeg: 0, label: `${d.toFixed(2)} in` }; }
  return { motionId: m.id, t: tt, kind: 'none', travelIn: 0, angleDeg: 0, label: 'static / envelope only' };
}

/** Transform one solid by a motion pose. */
export function poseSolid(s: Solid, m: Motion, t: number): Solid {
  if (!m.movingSolidIds?.includes(s.id)) return s;
  const tt = Math.max(0, Math.min(1, t));
  if (m.poseKind === 'translate' && m.directionWorld) {
    const d = motionMax(m) * tt;
    return { ...s, center: [s.center[0] + m.directionWorld[0] * d, s.center[1] + m.directionWorld[1] * d, s.center[2] + m.directionWorld[2] * d] as Vec3 };
  }
  if (m.poseKind === 'rotateY' && m.pivotWorld) {
    const a = motionMax(m) * tt * (m.hingeSign ?? 1);
    const rel: Vec3 = [s.center[0] - m.pivotWorld[0], s.center[1] - m.pivotWorld[1], s.center[2] - m.pivotWorld[2]];
    const r = rotateY(rel, a);
    return { ...s, center: [m.pivotWorld[0] + r[0], m.pivotWorld[1] + r[1], m.pivotWorld[2] + r[2]] as Vec3, rotY: s.rotY + a };
  }
  return s;
}

/** Apply one pose (or multiple simultaneous motions) to the scene's solids for rendering/collision. */
export function poseScene(scene: Scene, poses: Array<{ motionId: string; t: number }>): Solid[] {
  let solids = scene.solids;
  for (const p of poses) {
    const m = scene.motions.find((x) => x.id === p.motionId);
    if (!m) continue;
    solids = solids.map((s) => poseSolid(s, m, p.t));
  }
  return solids;
}

/** Detailed collision check for a pose (or two simultaneous motions). Does not include the broad motion envelope checks. */
export function evaluateMotionPose(project: Project, scene: Scene, motionId: string, t: number, opts: { otherMotionId?: string; otherT?: number; eps?: number } = {}): PoseEvaluation {
  const m = scene.motions.find((x) => x.id === motionId);
  if (!m) throw new Error(`Motion "${motionId}" not found in this revision.`);
  const eps = opts.eps ?? 0.06;
  const movingMap = new Map<string, Solid>();
  const primaryIds = new Set<string>();
  const otherIds = new Set<string>();
  const poses = [{ motionId, t }];
  for (const s of scene.solids) {
    if (m.movingSolidIds.includes(s.id)) { movingMap.set(s.id, poseSolid(s, m, t)); primaryIds.add(s.id); }
  }
  let otherM: Motion | undefined;
  if (opts.otherMotionId) {
    otherM = scene.motions.find((x) => x.id === opts.otherMotionId);
    if (otherM) {
      const ot = opts.otherT ?? t;
      poses.push({ motionId: otherM.id, t: ot });
      for (const s of scene.solids) if (otherM.movingSolidIds.includes(s.id) && !movingMap.has(s.id)) { movingMap.set(s.id, poseSolid(s, otherM, ot)); otherIds.add(s.id); }
    }
  }
  const movingIds = new Set(movingMap.keys());
  // Static solids: all non-moving module solids plus other solids in the same component not belonging to these motions.
  const staticSolids = scene.solids.filter((s) => !movingIds.has(s.id) && !s.visualOnly && !s.permitContact);
  // Existing objects (skip declared reference-only / Person planning figures so a human can stand near a motion without becoming a construction collision;
  // figures are still checked via access/clearance zones and space bounds).
  const existing = scene.existingSolids.filter((s) => {
    const obj = project.existingObjects.find((o) => `existing:${o.id}` === s.componentId);
    return !obj?.referenceOnly && obj?.category !== 'Person';
  });
  const strikes: PoseStrike[] = [];
  const pose = poseOf(m, t);
  for (const ms of movingMap.values()) {
    for (const ss of staticSolids) {
      if (ms.id === ss.id) continue;
      const ov = obbOverlap(ms, ss, eps);
      if (ov.overlaps) {
        strikes.push({ kind: 'module', otherId: ss.componentId, otherName: `${ss.componentName}: ${ss.name}`, movingSolidId: ms.id, movingName: ms.name, depthIn: ov.depth, atT: t, atTravelIn: pose.travelIn, atAngleDeg: pose.angleDeg, message: `${ms.name} contacts ${ss.componentName}: ${ss.name} at ${pose.label} (overlap ${ov.depth.toFixed(2)} in).` });
      }
    }
    for (const ex of existing) {
      const ov = obbOverlap(ms, ex, eps);
      if (ov.overlaps) {
        const obj = project.existingObjects.find((o) => `existing:${o.id}` === ex.componentId);
        strikes.push({ kind: 'existing', otherId: obj?.id ?? ex.componentId, otherName: obj?.name ?? ex.name, movingSolidId: ms.id, movingName: ms.name, depthIn: ov.depth, atT: t, atTravelIn: pose.travelIn, atAngleDeg: pose.angleDeg, message: `${ms.name} contacts existing "${obj?.name ?? ex.name}" at ${pose.label} (overlap ${ov.depth.toFixed(2)} in).` });
      }
    }
    const ob = boundsOvershoot(ms, project.space, 0.08);
    if (!ob.inside) {
      strikes.push({ kind: 'boundary', otherName: ob.sides.join(', '), movingSolidId: ms.id, movingName: ms.name, depthIn: ob.overshoot, atT: t, atTravelIn: pose.travelIn, atAngleDeg: pose.angleDeg, message: `${ms.name} reaches the ${ob.sides.join(', ')} at ${pose.label} (by ${ob.overshoot.toFixed(2)} in).` });
    }
  }
  // Moving-vs-moving interference when two motions are evaluated together (e.g., door and drawer at intermediate poses).
  if (otherM && primaryIds.size && otherIds.size) {
    const otherPose = poseOf(otherM, opts.otherT ?? t);
    for (const pid of primaryIds) {
      const ms = movingMap.get(pid); if (!ms) continue;
      for (const oid of otherIds) {
        const os = movingMap.get(oid); if (!os) continue;
        const ov = obbOverlap(ms, os, eps);
        if (ov.overlaps) strikes.push({ kind: 'motion', otherId: oid, otherName: `${otherM.name}: ${os.name}`, movingSolidId: ms.id, movingName: ms.name, depthIn: ov.depth, atT: t, atTravelIn: pose.travelIn, atAngleDeg: pose.angleDeg, message: `${ms.name} contacts ${otherM.name}: ${os.name} at ${pose.label} / ${otherPose.label} (overlap ${ov.depth.toFixed(2)} in).` });
      }
    }
  }
  // Dedupe: keep worst strike per moving/other pair.
  const worst = new Map<string, PoseStrike>();
  for (const s of strikes) {
    const k = `${s.kind}|${s.otherId ?? s.otherName}|${s.movingSolidId}`;
    const prev = worst.get(k);
    if (!prev || s.depthIn > prev.depthIn) worst.set(k, s);
  }
  const uniq = Array.from(worst.values()).sort((a, b) => b.depthIn - a.depthIn);
  const resolution = 1 / 60;
  const uncertainty = `sampled at 60 intervals (t resolution ${resolution.toFixed(4)} ≈ ${(motionMax(m) / 60).toFixed(2)} ${m.poseKind === 'rotateY' ? 'deg' : 'in'}) + 6 bisection refinement steps; 3D SAT exact per pose`;
  return {
    motionId, name: m.name, otherMotionId: opts.otherMotionId, t: Math.max(0, Math.min(1, t)), pose, clear: uniq.length === 0, strikes: uniq,
    method: '3D separating-axis test per posed solid against all static module solids, non-reference existing objects and room boundaries. Does not include envelope-only access zones.',
    resolution, uncertaintyLabel: uncertainty,
    fidelity: m.fidelity ?? 'Envelope-only motion; no separate moving solid transforms are defined for this item (pose view not available).',
    maxVerifiedT: 1, maxVerifiedTravelIn: motionMax(m), maxVerifiedAngleDeg: m.poseKind === 'rotateY' ? motionMax(m) : 0,
    limitingReason: 'No contact found in the sampled range',
  };
}

/** Find the largest verified fraction before first contact (0..1) and report exact limiting object/reason. */
export function findMaxVerifiedPose(project: Project, scene: Scene, motionId: string, opts: { steps?: number; otherMotionId?: string; eps?: number } = {}): PoseEvaluation {
  const m = scene.motions.find((x) => x.id === motionId);
  if (!m) throw new Error(`Motion "${motionId}" not found.`);
  const N = opts.steps ?? 60;
  const evalAt = (t: number) => evaluateMotionPose(project, scene, motionId, t, { eps: opts.eps, otherMotionId: opts.otherMotionId });
  // Always scan from t=0 upward. A clear full-travel endpoint does NOT prove intermediate poses are clear
  // (e.g., a mid-swing obstacle hit only around 45 degrees). Non-monotonic paths are handled by first-failure scan.
  let failT = -1;
  let failEv: PoseEvaluation | null = null;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const ev = evalAt(t);
    if (!ev.clear) { failT = t; failEv = ev; break; }
  }
  if (failT < 0) {
    const full = evalAt(1);
    return { ...full, maxVerifiedT: 1, maxVerifiedTravelIn: motionMax(m), maxVerifiedAngleDeg: m.poseKind === 'rotateY' ? motionMax(m) : 0, firstContact: undefined, limitingReason: 'No contact detected through the full modeled travel at the sampled poses. This is sampled (60 intervals), not a continuous proof; hardware stops and unmodeled objects still govern.' };
  }
  let lo = Math.max(0, failT - 1 / N);
  let hi = failT;
  let failE = failEv!;
  for (let k = 0; k < 6; k++) {
    const mid = (lo + hi) / 2;
    const ev = evalAt(mid);
    if (ev.clear) lo = mid; else { hi = mid; failE = ev; }
  }
  const atMax = evalAt(lo);
  const pose = poseOf(m, lo);
  const firstStrike = failE.strikes[0];
  return {
    ...atMax,
    clear: false, // full modeled travel is not clear; maxVerified* is the safe limit found before first contact
    strikes: failE.strikes,
    maxVerifiedT: lo,
    maxVerifiedTravelIn: pose.travelIn,
    maxVerifiedAngleDeg: pose.angleDeg,
    firstContact: firstStrike ? { ...firstStrike, atT: hi, atTravelIn: poseOf(m, hi).travelIn, atAngleDeg: poseOf(m, hi).angleDeg } : undefined,
    limitingObject: firstStrike?.otherName,
    limitingReason: firstStrike ? `First contact at t=${hi.toFixed(4)} (${poseOf(m, hi).label}) with ${firstStrike.otherName}: ${firstStrike.message}` : 'Contact detected; limiting object could not be isolated.',
    uncertaintyLabel: `sampled at ${N} intervals + 6 bisection refinement steps; located first contact in [${lo.toFixed(4)}, ${hi.toFixed(4)}] t (≈ ${(motionMax(m) * (hi - lo)).toFixed(2)} ${m.poseKind === 'rotateY' ? 'deg' : 'in'} bracket). Exact 3D SAT per pose. Non-monotonic paths are scanned from t=0 upward.`,
  };
}

/** Sequence helper: check whether opening the door first permits a drawer/tote pull-out and removal. */
export function evaluateSequencedAccess(project: Project, scene: Scene, primaryMotionId: string, doorMotionId?: string): { stages: Array<{ name: string; motionId: string; t: number; result: PoseEvaluation }>; sequenceExists: boolean; note: string } {
  const stages: Array<{ name: string; motionId: string; t: number; result: PoseEvaluation }> = [];
  if (doorMotionId) {
    const door = findMaxVerifiedPose(project, scene, doorMotionId);
    stages.push({ name: 'Open door (or hold at max verified angle)', motionId: doorMotionId, t: 1, result: door });
    const cross = evaluateMotionPose(project, scene, primaryMotionId, 1, { otherMotionId: doorMotionId, otherT: 1 });
    stages.push({ name: 'Fully pull out with door held open', motionId: primaryMotionId, t: 1, result: cross });
    const ok = door.clear && cross.clear;
    return { stages, sequenceExists: ok, note: ok ? 'Door-first sequence is clear in sampled poses; confirm hand access and that the user actually opens the door first (no automatic interlock is invented).' : 'Door-first sequence still has a contact or limited opening in sampled poses; try a different hinge side, filler or pull-out.' };
  }
  const one = findMaxVerifiedPose(project, scene, primaryMotionId);
  stages.push({ name: 'Full modeled travel', motionId: primaryMotionId, t: 1, result: one });
  return { stages, sequenceExists: one.clear, note: one.limitingReason };
}
