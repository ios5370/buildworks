/**
 * Interactive mechanism operation: one pose transform drives the viewer and collision checks.
 * Translation is exposed along the design's physical direction; doors are fixed-pivot rotations.
 * Where manufacturer-specific linkage data is absent the motion is labeled illustrative, not verified.
 */
import type { Motion, Project, Scene, Solid, Vec3 } from './types';
import { boundsOvershoot, obbOverlap, rotateY, rotateYXZ } from './geometry';
import { existingObjectSolid } from './evaluate';

export interface MotionPose {
  motionId: string;
  t: number; // 0..1
  kind: 'translate' | 'rotateY' | 'rotateAxis' | 'none';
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

export const isRotating = (m: Pick<Motion, 'poseKind'>): boolean => m.poseKind === 'rotateY' || m.poseKind === 'rotateAxis';

export function motionMax(m: Motion): number {
  if (isRotating(m)) return Math.max(0, m.maxAngleDeg ?? m.angleDeg ?? 0);
  if (m.poseKind === 'translate') return Math.max(0, m.maxTravelIn ?? m.travelIn ?? 0);
  return 0;
}

export function poseOf(m: Motion, t: number): MotionPose {
  const tt = Math.max(0, Math.min(1, t));
  if (isRotating(m)) { const a = motionMax(m) * tt; return { motionId: m.id, t: tt, kind: m.poseKind === 'rotateAxis' ? 'rotateAxis' : 'rotateY', travelIn: 0, angleDeg: a, label: `${a.toFixed(1)}°` }; }
  if (m.poseKind === 'translate') { const d = motionMax(m) * tt; return { motionId: m.id, t: tt, kind: 'translate', travelIn: d, angleDeg: 0, label: `${d.toFixed(2)} in` }; }
  return { motionId: m.id, t: tt, kind: 'none', travelIn: 0, angleDeg: 0, label: 'static / envelope only' };
}

/** Rodrigues rotation around a measured, fixed axis. No linkage or load rating is implied. */
export function rotateAroundAxis(v: Vec3, axis: Vec3, degrees: number): Vec3 {
  const length = Math.hypot(...axis);
  if (!Number.isFinite(length) || length < 1e-9 || !Number.isFinite(degrees)) throw new Error('Invalid fixed motion axis or angle');
  const [x,y,z] = axis.map(n => n / length);
  const [a,b,c] = v, t = degrees * Math.PI / 180, co = Math.cos(t), si = Math.sin(t);
  const dot = x*a + y*b + z*c;
  return [a*co+(y*c-z*b)*si+x*dot*(1-co), b*co+(z*a-x*c)*si+y*dot*(1-co), c*co+(x*b-y*a)*si+z*dot*(1-co)];
}
/** Inverse of the renderer's YXZ convention, including the singular pole.
 * Reconstruct orientation from actual rotated local basis vectors, rather than
 * adding an Euler angle about the wrong frame. */
function eulerYXZFromBasis(ex: Vec3, ey: Vec3, ez: Vec3): {rotX:number;rotY:number;rotZ:number} {
  const x=Math.asin(Math.max(-1,Math.min(1,-ez[1])));
  const y=Math.abs(ez[1])<0.9999999?Math.atan2(ez[0],ez[2]):Math.atan2(-ex[2],ex[0]);
  const z=Math.abs(ez[1])<0.9999999?Math.atan2(ex[1],ey[1]):0;
  const k=180/Math.PI; return {rotX:x*k,rotY:y*k,rotZ:z*k};
}

/** Transform one solid by a motion pose. */
export function poseSolid(s: Solid, m: Motion, t: number): Solid {
  if (!m.movingSolidIds?.includes(s.id)) return s;
  if (!Number.isFinite(t)) throw Error('Motion pose must be a finite fraction.');
  const tt = Math.max(0, Math.min(1, t));
  if (m.poseKind === 'translate') {
    if(!m.directionWorld||!m.directionWorld.every(Number.isFinite)||Math.hypot(...m.directionWorld)<1e-9)throw Error('Translation requires a valid movement direction.');
    const d = motionMax(m) * tt / Math.hypot(...m.directionWorld);
    return { ...s, center: [s.center[0] + m.directionWorld[0] * d, s.center[1] + m.directionWorld[1] * d, s.center[2] + m.directionWorld[2] * d] as Vec3 };
  }
  if (m.poseKind === 'rotateY') {
    if(!m.pivotWorld||!m.pivotWorld.every(Number.isFinite))throw Error('Rotation requires a finite pivot.');
    const a = motionMax(m) * tt * (m.hingeSign ?? 1);
    const rel: Vec3 = [s.center[0] - m.pivotWorld[0], s.center[1] - m.pivotWorld[1], s.center[2] - m.pivotWorld[2]];
    const r = rotateY(rel, a);
    return { ...s, center: [m.pivotWorld[0] + r[0], m.pivotWorld[1] + r[1], m.pivotWorld[2] + r[2]] as Vec3, rotY: s.rotY + a };
  }
  if (m.poseKind === 'rotateAxis') {
    if (!m.pivotWorld || !m.pivotAxisWorld || !m.pivotWorld.every(Number.isFinite) || !m.pivotAxisWorld.every(Number.isFinite) || Math.hypot(...m.pivotAxisWorld)<1e-9) throw new Error('Fixed-axis motion is missing a valid pivot/axis');
    if (tt === 0) return s;
    const angle=motionMax(m)*tt*(m.hingeSign ?? 1);
    const pivot=m.pivotWorld, axis=m.pivotAxisWorld;
    const rel:Vec3=[s.center[0]-pivot[0],s.center[1]-pivot[1],s.center[2]-pivot[2]];
    const r=rotateAroundAxis(rel,axis,angle);
    const basis=(v:Vec3)=>rotateAroundAxis(rotateYXZ(v,s.rotX??0,s.rotY??0,s.rotZ??0),axis,angle);
    return {...s,center:[pivot[0]+r[0],pivot[1]+r[1],pivot[2]+r[2]],...eulerYXZFromBasis(basis([1,0,0]),basis([0,1,0]),basis([0,0,1]))};
  }
  return s;
}

/** Apply one pose (or multiple simultaneous motions) to the scene's solids for rendering/collision. */
export function poseScene(scene: Scene, poses: Array<{ motionId: string; t: number }>): Solid[] {
  let solids = scene.solids;
  const posedIds=new Set<string>();
  for (const p of poses) {
    const m = requirePoseMotion(scene,p.motionId);
    if(!Number.isFinite(p.t)||p.t<0||p.t>1)throw Error('Motion pose must be a finite fraction from zero to one.');
    for(const id of m.movingSolidIds){
      if(posedIds.has(id))throw Error('Two simultaneous motions share a moving solid; linked-motion kinematics are not modeled.');
      posedIds.add(id);
    }
    solids = solids.map((s) => poseSolid(s, m, p.t));
  }
  return solids;
}

function requirePoseMotion(scene:Scene,id:string):Motion{
  const found=scene.motions.filter(m=>m.id===id);
  if(found.length!==1)throw Error(`Motion "${id}" is missing or ambiguous in this revision.`);
  const m=found[0];
  if(!Array.isArray(m.movingSolidIds)||!m.movingSolidIds.length||new Set(m.movingSolidIds).size!==m.movingSolidIds.length||
     m.movingSolidIds.some(id=>!scene.solids.some(s=>s.id===id&&!s.visualOnly))||
     !['translate','rotateY','rotateAxis'].includes(m.poseKind??'none')||
     !Number.isFinite(motionMax(m))||motionMax(m)<=0){
    throw Error(`Motion "${m.name}" has no complete physical moving-solid definition; a pose cannot be screened.`);
  }
  return m;
}

/** Detailed collision check for a pose (or two simultaneous motions). Does not include the broad motion envelope checks. */
export function evaluateMotionPose(project: Project, scene: Scene, motionId: string, t: number, opts: { otherMotionId?: string; otherT?: number; eps?: number } = {}): PoseEvaluation {
  const m=requirePoseMotion(scene,motionId);
  if(!Number.isFinite(t)||t<0||t>1)throw Error('Motion pose must be a finite fraction from zero to one.');
  const eps = opts.eps ?? 0.06;
  if(!Number.isFinite(eps)||eps<0)throw Error('Contact threshold must be finite and nonnegative.');
  const movingMap = new Map<string, Solid>();
  const primaryIds = new Set<string>();
  const otherIds = new Set<string>();
  // Track each actual moving solid, not only its component. Two motions may
  // not drive the same solid without an explicit linked kinematic model.
  for (const s of scene.solids) {
    if (m.movingSolidIds.includes(s.id)) { movingMap.set(s.id, poseSolid(s, m, t)); primaryIds.add(s.id); }
  }
  let otherM: Motion | undefined;
  if (opts.otherMotionId) {
    otherM=requirePoseMotion(scene,opts.otherMotionId);
    const ot=opts.otherT??t;
    if(!Number.isFinite(ot)||ot<0||ot>1)throw Error('Other motion pose must be a finite fraction from zero to one.');
    if(otherM.movingSolidIds.some(id=>primaryIds.has(id)))throw Error('Two simultaneous motions share a moving solid; linked-motion kinematics are not modeled.');
    for(const s of scene.solids)if(otherM.movingSolidIds.includes(s.id)){movingMap.set(s.id,poseSolid(s,otherM,ot));otherIds.add(s.id);}
  }
  const movingIds = new Set(movingMap.keys());
  // Static solids: all non-moving module solids plus other solids in the same component not belonging to these motions.
  const staticSolids = scene.solids.filter((s) => !movingIds.has(s.id) && !s.visualOnly);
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
  const resolution = 0; // one pose; no path resolution can be inferred
  const uncertainty = 'One 3D SAT pose checked; travel path not verified. A separate range scan is sampled at 60 intervals by default.';
  return {
    motionId, name: m.name, otherMotionId: opts.otherMotionId, t: Math.max(0, Math.min(1, t)), pose, clear: uniq.length === 0, strikes: uniq,
    method: '3D separating-axis test per posed solid against all static module solids, non-reference existing objects and room boundaries. Does not include envelope-only access zones.',
    resolution, uncertaintyLabel: uncertainty,
    fidelity: m.fidelity ?? 'Envelope-only motion; no separate moving solid transforms are defined for this item (pose view not available).',
    maxVerifiedT: 0, maxVerifiedTravelIn: 0, maxVerifiedAngleDeg: 0,
    limitingReason: uniq.length?'Contact found at this pose; starting travel range has not been scanned.':'No contact found at this pose; starting travel range has not been scanned.',
  };
}

/** Find the largest verified fraction before first contact (0..1) and report exact limiting object/reason. */
export function findMaxVerifiedPose(project: Project, scene: Scene, motionId: string, opts: { steps?: number; otherMotionId?: string; otherT?: number; eps?: number } = {}): PoseEvaluation {
  const m=requirePoseMotion(scene,motionId);
  const N = opts.steps ?? 60;
  if(!Number.isInteger(N)||N<1||N>1000)throw Error('Range scan intervals/steps must be an integer from 1 to 1000.');
  const relation=opts.otherMotionId?(opts.otherT===undefined?' The other motion was swept at the same pose fraction.':` The other motion was held at t=${opts.otherT}.`):'';
  const evalAt=(t:number)=>evaluateMotionPose(project,scene,motionId,t,{eps:opts.eps,otherMotionId:opts.otherMotionId,otherT:opts.otherT});
  // Always scan from t=0 upward. A clear full-travel endpoint does NOT prove intermediate poses are clear
  // (e.g., a mid-swing obstacle hit only around 45 degrees). Non-monotonic paths are handled by first-failure scan.
  const initial=evalAt(0);
  if(!initial.clear) return {...initial,clear:false,maxVerifiedT:0,maxVerifiedTravelIn:0,maxVerifiedAngleDeg:0,firstContact:initial.strikes[0],limitingObject:initial.strikes[0]?.otherName,limitingReason:'Contact already present at the starting pose. Correct the closed geometry before relying on travel screening.'+relation};
  let failT = -1;
  let failEv: PoseEvaluation | null = null;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const ev = evalAt(t);
    if (!ev.clear) { failT = t; failEv = ev; break; }
  }
  if (failT < 0) {
    const full = evalAt(1);
    return { ...full, resolution:1/N, maxVerifiedT: 1, maxVerifiedTravelIn: m.poseKind === 'translate' ? motionMax(m) : 0, maxVerifiedAngleDeg: isRotating(m) ? motionMax(m) : 0, firstContact: undefined, uncertaintyLabel:`sampled at ${N} intervals (t resolution ${(1/N).toFixed(4)}, including t=0); exact 3D SAT per pose, not a continuous proof.`+relation, limitingReason:`No contact detected through the full modeled travel at the sampled poses (${N} intervals). Hardware stops and unmodeled objects still govern.`+relation };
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
    resolution:1/N,
    clear: false, // full modeled travel is not clear; maxVerified* is the safe limit found before first contact
    strikes: failE.strikes,
    maxVerifiedT: lo,
    maxVerifiedTravelIn: pose.travelIn,
    maxVerifiedAngleDeg: pose.angleDeg,
    firstContact: firstStrike ? { ...firstStrike, atT: hi, atTravelIn: poseOf(m, hi).travelIn, atAngleDeg: poseOf(m, hi).angleDeg } : undefined,
    limitingObject: firstStrike?.otherName,
    limitingReason: firstStrike ? `First contact at t=${hi.toFixed(4)} (${poseOf(m, hi).label}) with ${firstStrike.otherName}: ${firstStrike.message}` : 'Contact detected; limiting object could not be isolated.',
    uncertaintyLabel: `sampled at ${N} intervals + 6 bisection refinement steps; located first contact in [${lo.toFixed(4)}, ${hi.toFixed(4)}] t (≈ ${(motionMax(m) * (hi - lo)).toFixed(2)} ${isRotating(m) ? 'deg' : 'in'} bracket). Exact 3D SAT per pose. Non-monotonic paths are scanned from t=0 upward.`+relation,
  };
}

/** Sequence helper: check whether opening the door first permits a drawer/tote pull-out and removal. */
export function evaluateSequencedAccess(project: Project, scene: Scene, primaryMotionId: string, doorMotionId?: string): { stages: Array<{ name: string; motionId: string; t: number; result: PoseEvaluation }>; sequenceExists: boolean; note: string } {
  const stages: Array<{ name: string; motionId: string; t: number; result: PoseEvaluation }> = [];
  if (doorMotionId) {
    const door = findMaxVerifiedPose(project, scene, doorMotionId);
    stages.push({ name: 'Open door (or hold at max verified angle)', motionId: doorMotionId, t: 1, result: door });
    // A clear endpoint is not a clear path. Hold the door at its full
    // screened pose and check the entire primary path, including t=0.
    let cross = evaluateMotionPose(project, scene, primaryMotionId, 0, { otherMotionId: doorMotionId, otherT: 1 });
    if (door.clear) for (let step=1;step<=60 && cross.clear;step++) {
      cross=evaluateMotionPose(project,scene,primaryMotionId,step/60,{otherMotionId:doorMotionId,otherT:1});
    }
    stages.push({ name: cross.clear?'Pull out with door held open (60 samples)':'First sampled contact with door held open', motionId: primaryMotionId, t: cross.t, result: cross });
    const ok = door.clear && cross.clear;
    return { stages, sequenceExists: ok, note: ok ? 'Door-first sequence is clear in sampled poses; confirm hand access and that the user actually opens the door first (no automatic interlock is invented).' : 'Door-first sequence still has a contact or limited opening in sampled poses; try a different hinge side, filler or pull-out.' };
  }
  const one = findMaxVerifiedPose(project, scene, primaryMotionId);
  stages.push({ name: 'Full modeled travel', motionId: primaryMotionId, t: 1, result: one });
  return { stages, sequenceExists: one.clear, note: one.limitingReason };
}
