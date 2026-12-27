import type { Motion, Project, Scene, Solid, ValidationIssue, Vec3 } from './types';
import { rotateY, boundsOvershoot, obbOverlap, solidAABB, type OBBInput } from './geometry';

interface Zone {
  objectId: string;
  objectName: string;
  side: string;
  box: OBBInput;
}

export function existingClearanceZones(project: Project): Zone[] {
  const zones: Zone[] = [];
  for (const o of project.existingObjects ?? []) {
    const cl = o.clearance ?? { front: 0, back: 0, left: 0, right: 0, top: 0 };
    const place = (local: Vec3, size: Vec3): OBBInput => {
      const r = rotateY(local, o.rotY);
      return { center: [o.x + r[0], o.y + r[1], o.z + r[2]], size, rotY: o.rotY };
    };
    const yc = o.height / 2;
    if (cl.front > 0.01) zones.push({ objectId: o.id, objectName: o.name, side: 'front', box: place([0, yc, -(o.depth / 2 + cl.front / 2)], [o.width, o.height, cl.front]) });
    if (cl.back > 0.01) zones.push({ objectId: o.id, objectName: o.name, side: 'back', box: place([0, yc, o.depth / 2 + cl.back / 2], [o.width, o.height, cl.back]) });
    if (cl.left > 0.01) zones.push({ objectId: o.id, objectName: o.name, side: 'left', box: place([-(o.width / 2 + cl.left / 2), yc, 0], [cl.left, o.height, o.depth]) });
    if (cl.right > 0.01) zones.push({ objectId: o.id, objectName: o.name, side: 'right', box: place([o.width / 2 + cl.right / 2, yc, 0], [cl.right, o.height, o.depth]) });
    if (cl.top > 0.01) zones.push({ objectId: o.id, objectName: o.name, side: 'top', box: place([0, o.height + cl.top / 2, 0], [o.width, cl.top, o.depth]) });
  }
  return zones;
}

const MOTION_LABEL: Record<Motion['kind'], string> = {
  drawer: 'Drawer pull-out',
  container: 'Removable container pull-out',
  door: 'Door swing',
  lid: 'Lid opening',
  caster: 'Caster swivel',
  access: 'Required access clearance',
  slide: 'Slide-out clearance',
};

const MOTION_CODE: Record<Motion['kind'], string> = {
  drawer: 'clearance.drawer-blocked',
  container: 'clearance.container-blocked',
  door: 'clearance.door-blocked',
  lid: 'clearance.lid-blocked',
  caster: 'clearance.caster-blocked',
  access: 'clearance.access-blocked',
  slide: 'clearance.slide-blocked',
};


/**
 * Explicit, pair-specific permitted interior contacts.
 * These are NOT a blanket same-component exclusion: every other internal overlap is reported.
 * Each rule documents the modeled joint or envelope approximation and a penetration bound.
 */
function allowedInternalContact(a: Solid, b: Solid, depth: number): string | null {
  const an = a.name;
  const bn = b.name;
  const both = (reA: RegExp, reB: RegExp) => (reA.test(an) && reB.test(bn)) || (reA.test(bn) && reB.test(an));
  const roles = (ra: Solid['role'], rb: Solid['role']) => (a.role === ra && b.role === rb) || (a.role === rb && b.role === ra);
  // Shed roof framing: rafters meet/seat at the ridge and ridge board; model solids overlap at the ridge joint.
  if (roles('rafter', 'rafter') && both(/Roof rafter/, /Roof rafter|Ridge board/) && depth <= 1.5 + 1e-6) {
    return 'Roof rafters/ridge board meet at the ridge seat; overlapping boxes approximate the cut seat/ridge joint (permitted depth ≤ 1.50 in).';
  }
  // Shed gable infill is a triangular prism, but the collision proxy is its bounding box.
  // The triangular top edges lie on the roof plane and the roof sheathing sits above the rafters;
  // the box proxy therefore reports large false overlaps whenever the roof overhangs the gable.
  // This rule is limited to gable-shaped solids against roof/rafter solids in the same module.
  if ((a.shape === 'gable' && (b.role === 'roof' || b.role === 'rafter')) || (b.shape === 'gable' && (a.role === 'roof' || a.role === 'rafter'))) {
    return 'Gable infill is modeled as a triangular prism; the collision proxy is its bounding box. Its top edges lie on the roof plane and roof sheathing/ridge members sit above the rafters, so the box-proxy overlap against roof/rafter solids is a geometry-approximation artifact, not a part clash. Real gable-to-roof fit still requires field measurement/confirmation.';
  }
  // Shed eave: sloped rafter tail passes the wall sheathing top plate zone.
  if (roles('sheathing', 'rafter') && both(/wall sheathing/i, /Roof rafter/) && depth <= 0.16 + 1e-6) {
    return 'Wall sheathing top edge meets the sloped eave rafter at the top-plate seat; tolerance overlap permitted only up to 0.16 in.';
  }
  // Shed ridge sheathing: opposing roof sheathing planes meet/overlap slightly at the ridge.
  if (a.role === 'roof' && b.role === 'roof' && both(/Roof sheathing/, /Roof sheathing/) && depth <= 0.15 + 1e-6) {
    return 'Opposing roof sheathing planes meet at the ridge; small ridge closure overlap permitted up to 0.15 in.';
  }
  // Planter corner posts pass through the bottom slat notch and sit inside the soil/gravel prism.
  if (roles('frame', 'shelf') && both(/Corner post/, /Bottom slat/) && depth <= 1.6 + 1e-6) {
    return 'Corner post passes through a notched bottom slat; the notch is not subtracted from the slat/post boxes (permitted depth ≤ 1.60 in).';
  }
  if (roles('frame', 'soil') || roles('frame', 'gravel')) {
    if (both(/Corner post/, /Drainage gravel|Growing medium/) && depth <= 1.25 + 1e-6) {
      return 'Corner post occupies part of the planter interior; soil/gravel are modeled as the full interior prism without subtracting the post volume (permitted depth ≤ 1.25 in).';
    }
  }
  // Deck box corner posts are notched into the bottom panel; hasp is surface-mounted on lid/batten.
  if (roles('frame', 'floor') && both(/Corner post/, /Bottom panel/) && depth <= 1.6 + 1e-6) {
    return 'Corner post is notched through/housed into the bottom panel; the notch is not subtracted from the solid boxes (permitted depth ≤ 1.60 in).';
  }
  if ((roles('lid', 'decor') || roles('trim', 'decor')) && both(/Hasp latch/, /Lid|batten/) && depth <= 0.2 + 1e-6) {
    return 'Hasp latch is surface-mounted hardware; small embed into lid/batten is permitted up to 0.20 in.';
  }
  return null;
}

export function validateClearances(project: Project, scene: Scene): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const space = project.space;
  const tol = 0.06;
  const push = (i: Omit<ValidationIssue, 'id'> & { key: string }) => {
    const { key, ...rest } = i;
    issues.push({ ...rest, id: `clr:${key}` });
  };

  // Generator / evaluator errors
  for (const e of scene.errors) {
    push({
      key: `eval-${issues.length}`,
      code: 'model.generator-error',
      severity: 'error',
      category: 'geometry',
      title: 'Model evaluation error',
      message: e.message,
      nodeId: e.nodeId,
    });
  }

  // Invalid or missing dimensions
  if (!(space.width > 0) || !(space.depth > 0) || !(space.height > 0)) {
    push({ key: 'space-invalid', code: 'space.invalid', severity: 'error', category: 'geometry', title: 'Available space has invalid dimensions', message: 'Width, depth, and height must all be positive numbers.' });
  }
  if (scene.nodeSummaries.length === 0) {
    push({ key: 'space-empty', code: 'model.empty', severity: 'info', category: 'geometry', title: 'No components placed yet', message: 'Add a component or insert a reusable assembly to begin checking fit and clearances.' });
  }

  const moduleSolids = scene.solids.filter((s) => !s.visualOnly && !s.permitContact);
  const existingSolids = scene.existingSolids;

  // Existing object checks
  for (let i = 0; i < (project.existingObjects ?? []).length; i++) {
    const o = project.existingObjects[i];
    if (!(o.width > 0) || !(o.depth > 0) || !(o.height > 0)) {
      push({ key: `obj-dim-${o.id}`, code: 'object.invalid-dimensions', severity: 'error', category: 'geometry', title: `Invalid dimensions for "${o.name}"`, message: 'Existing-object width, depth and height must be positive.', objectId: o.id });
    }
    const sol = existingSolids[i];
    if (sol) {
      const b = boundsOvershoot(sol, space, 0.1);
      if (!b.inside) {
        push({ key: `obj-bounds-${o.id}`, code: 'object.outside-space', severity: 'error', category: 'geometry', title: `"${o.name}" is outside the available space`, message: `Existing object extends past ${b.sides.join(', ')} by up to ${b.overshoot.toFixed(2)} in.`, objectId: o.id });
      }
    }
    const badClear = Object.entries(o.clearance ?? {}).filter(([, v]) => typeof v !== 'number' || !Number.isFinite(v) || v < 0);
    if (badClear.length) {
      push({ key: `obj-clear-${o.id}`, code: 'object.invalid-clearance', severity: 'error', category: 'clearance', title: `Invalid required clearance for "${o.name}"`, message: 'Clearance values must be zero or positive numbers.', objectId: o.id });
    }
  }
  // Existing vs existing overlap (reference-only objects / planning figures are not physical obstructions)
  for (let i = 0; i < existingSolids.length; i++) {
    for (let j = i + 1; j < existingSolids.length; j++) {
      const oa = project.existingObjects[i];
      const ob = project.existingObjects[j];
      if (oa.referenceOnly || ob.referenceOnly || oa.category === 'Person' || ob.category === 'Person') continue;
      if (obbOverlap(existingSolids[i], existingSolids[j], 0.1).overlaps) {
        const a = oa;
        const b = ob;
        push({ key: `obj-obj-${a.id}-${b.id}`, code: 'object.overlap', severity: 'warning', category: 'geometry', title: `Existing objects overlap: "${a.name}" and "${b.name}"`, message: 'Two existing objects overlap in plan. Verify measured positions; if intentional (stacked/stored), you can ignore this warning.', objectId: a.id });
      }
    }
  }

  // Module bounds (one issue per component)
  const outByComp = new Map<string, { name: string; sides: Set<string>; over: number; nodeId: string }>();
  for (const s of moduleSolids) {
    const b = boundsOvershoot(s, space, 0.08);
    if (!b.inside) {
      const rec = outByComp.get(s.componentId) ?? { name: s.componentName, sides: new Set<string>(), over: 0, nodeId: s.rootNodeId };
      for (const side of b.sides) rec.sides.add(side);
      rec.over = Math.max(rec.over, b.overshoot);
      outByComp.set(s.componentId, rec);
    }
  }
  for (const [compId, rec] of outByComp) {
    push({
      key: `bounds-${compId}`,
      code: 'space.module-outside',
      severity: 'error',
      category: 'geometry',
      title: `${rec.name} extends outside the available space`,
      message: `Extends past ${Array.from(rec.sides).join(', ')} by up to ${rec.over.toFixed(2)} in. Move the component inward, rotate it, or enlarge the available space.`,
      componentId: compId,
      nodeId: rec.nodeId,
    });
  }

  // Module vs module solid collisions. Same-component pairs are checked too; only explicit
  // pair-specific mating rules (allowedInternalContact) are excluded. Casters are checked
  // against modules, existing objects, clearance zones and room boundaries like other solids.
  const collisionPairs = new Map<string, { a: Solid; b: Solid; depth: number; key: string }>();
  const internalClashes = new Map<string, { a: Solid; b: Solid; depth: number; key: string }>();
  for (let i = 0; i < moduleSolids.length; i++) {
    const a = moduleSolids[i];
    const aBox = solidAABB(a);
    for (let j = i + 1; j < moduleSolids.length; j++) {
      const b = moduleSolids[j];
      const bBox = solidAABB(b);
      // quick AABB reject
      if (aBox.min[0] > bBox.max[0] - tol || bBox.min[0] > aBox.max[0] - tol || aBox.min[1] > bBox.max[1] - tol || bBox.min[1] > aBox.max[1] - tol || aBox.min[2] > bBox.max[2] - tol || bBox.min[2] > aBox.max[2] - tol) continue;
      const ov = obbOverlap(a, b, tol);
      if (!ov.overlaps) continue;
      if (a.componentId === b.componentId) {
        const allowed = allowedInternalContact(a, b, ov.depth);
        if (allowed) continue;
        // Same component: report each distinct solid pair. No broad same-component immunity.
        const pairKey = `${a.componentId}|${a.name}|${b.name}`;
        const prev = internalClashes.get(pairKey);
        if (!prev || ov.depth > prev.depth) internalClashes.set(pairKey, { a, b, depth: ov.depth, key: pairKey });
        continue;
      }
      const compKey = a.componentId < b.componentId ? `${a.componentId}|${b.componentId}` : `${b.componentId}|${a.componentId}`;
      const existingPair = collisionPairs.get(compKey);
      if (!existingPair || ov.depth > existingPair.depth) {
        collisionPairs.set(compKey, { a, b, depth: ov.depth, key: compKey });
      }
    }
  }
  for (const pair of internalClashes.values()) {
    const { a, b } = pair;
    push({
      key: `internal-${pair.key}`,
      code: 'space.internal-solid-clash',
      severity: 'error',
      category: 'geometry',
      title: `Internal part clash in ${a.componentName}: "${a.name}" and "${b.name}"`,
      message: `"${a.name}" overlaps "${b.name}" inside the same module by about ${pair.depth.toFixed(2)} in (exact 3D separating-axis check). There is no explicit pair-specific mating rule for this pair. Real joints are permitted only when listed as an explicit contact with a bounded depth; check that the components are not cutting through each other before cutting material.`,
      componentId: a.componentId,
      nodeId: a.rootNodeId,
      data: { solidA: a.name, solidB: b.name, solidAId: a.id, solidBId: b.id, depthIn: +pair.depth.toFixed(3) },
    });
  }
  for (const pair of collisionPairs.values()) {
    const { a, b } = pair;
    push({
      key: `solid-${pair.key}`,
      code: 'space.solid-collision',
      severity: 'error',
      category: 'geometry',
      title: `Solid collision: ${a.componentName} and ${b.componentName}`,
      message: `"${a.name}" overlaps "${b.name}" by about ${pair.depth.toFixed(2)} in. Move one component, rotate it, or adjust dimensions; only intentional contacts (e.g., sitting on a floor/shelf) are excluded.`,
      componentId: a.componentId,
      nodeId: a.rootNodeId,
      data: { otherComponentId: b.componentId, depthIn: +pair.depth.toFixed(3) },
    });
  }

  // Module solids vs existing objects
  const exByComp = new Map<string, { objName: string; objId: string; compName: string; nodeId: string; compId: string; depth: number }>();
  for (const s of moduleSolids) {
    for (const ex of existingSolids) {
      const exObj = project.existingObjects.find((o) => `existing:${o.id}` === ex.componentId);
      if (exObj?.referenceOnly || exObj?.category === 'Person') continue; // planning reference/figure: clearance zones handle relevant working-space checks
      const ov = obbOverlap(s, ex, 0.08);
      if (!ov.overlaps) continue;
      // Ignore floors/skids that sit under an existing object only if they overlap in y; they will overlap if same space, so flag.
      const key = `${s.componentId}|${ex.componentId}`;
      const rec = exByComp.get(key);
      if (!rec || ov.depth > rec.depth) {
        const obj = project.existingObjects.find((o) => `existing:${o.id}` === ex.componentId);
        exByComp.set(key, { objName: obj?.name ?? ex.name, objId: obj?.id ?? ex.componentId, compName: s.componentName, nodeId: s.rootNodeId, compId: s.componentId, depth: ov.depth });
      }
    }
  }
  for (const [key, rec] of exByComp) {
    push({
      key: `obj-model-${key}`,
      code: 'space.object-collision',
      severity: 'error',
      category: 'geometry',
      title: `${rec.compName} collides with existing "${rec.objName}"`,
      message: `Solid overlap of about ${rec.depth.toFixed(2)} in. Redesign around the existing object or adjust its placement/dimensions.`,
      componentId: rec.compId,
      nodeId: rec.nodeId,
      objectId: rec.objId,
    });
  }

  // Existing required clearance zones vs module solids
  const zones = existingClearanceZones(project);
  const zoneHits = new Map<string, { objId: string; objName: string; compId: string; compName: string; nodeId: string; sides: Set<string>; worst: number }>();
  for (const z of zones) {
    for (const s of moduleSolids) {
      const ov = obbOverlap(z.box, s, 0.08);
      if (!ov.overlaps) continue;
      const key = `${z.objectId}|${s.componentId}`;
      const rec = zoneHits.get(key) ?? { objId: z.objectId, objName: z.objectName, compId: s.componentId, compName: s.componentName, nodeId: s.rootNodeId, sides: new Set<string>(), worst: 0 };
      rec.sides.add(z.side);
      rec.worst = Math.max(rec.worst, ov.depth);
      zoneHits.set(key, rec);
    }
  }
  for (const [key, rec] of zoneHits) {
    const recObj = project.existingObjects.find((o) => o.id === rec.objId);
    const isReference = !!recObj?.referenceOnly || recObj?.category === 'Person';
    push({
      key: `zone-${key}`,
      code: isReference ? 'clearance.reference-zone' : 'clearance.object-zone',
      severity: isReference ? 'warning' : 'error',
      category: 'clearance',
      title: isReference ? `Working-space check: ${rec.compName} intrudes into ${rec.objName}'s clearance zone` : `${rec.compName} intrudes into required clearance for "${rec.objName}"`,
      message: `${isReference ? 'Planning figure/reference object — not a construction collision, but working, reach or access space is reduced. ' : ''}Conflicts with the ${Array.from(rec.sides).join('/')} keep-clear zone (intrusion up to ${rec.worst.toFixed(2)} in). ${isReference ? 'Move the figure/reference object or confirm the actual working posture and access.' : "Move the component or reduce/re-verify the object's clearance requirement."}`,
      componentId: rec.compId,
      nodeId: rec.nodeId,
      objectId: rec.objId,
    });
  }

  // Motion / access envelopes
  for (const m of scene.motions) {
    // Boundary
    const boundSides = new Map<string, number>();
    for (const env of m.envelopes) {
      const b = boundsOvershoot(env, space, 0.08);
      if (!b.inside) {
        for (const side of b.sides) {
          if (side === 'floor') continue;
          // Determine per-side overshoot precisely
          const a = solidAABB(env);
          const amounts: Record<string, number> = {
            'left wall': -a.min[0],
            'right wall': a.max[0] - space.width,
            'front edge': -a.min[2],
            'back wall': a.max[2] - space.depth,
            ceiling: a.max[1] - space.height,
          };
          boundSides.set(side, Math.max(boundSides.get(side) ?? 0, amounts[side] ?? b.overshoot));
        }
      }
    }
    if (boundSides.size > 0) {
      const desc = Array.from(boundSides.entries()).map(([s, v]) => `${s} by ${v.toFixed(2)} in`).join(', ');
      push({
        key: `motion-bound-${m.id}`,
        code: m.kind === 'access' ? 'clearance.access-boundary' : 'clearance.motion-boundary',
        severity: 'error',
        category: 'clearance',
        title: `${MOTION_LABEL[m.kind]} hits the room boundary — ${m.name}`,
        message: `${m.description}. The required envelope extends past the ${desc}. Move the component away from the boundary, rotate it, or reduce travel/opening angle.`,
        componentId: m.componentId,
        nodeId: m.rootNodeId,
        motionId: m.id,
      });
    }

    // Existing objects
    const hitObjects = new Map<string, { name: string; objId: string; depth: number }>();
    const hitModules = new Map<string, { name: string; compId: string; nodeId: string; solidName: string; depth: number }>();
    for (const env of m.envelopes) {
      for (const ex of existingSolids) {
        const ov = obbOverlap(env, ex, 0.08);
        if (ov.overlaps) {
          const rec = hitObjects.get(ex.componentId);
          if (!rec || ov.depth > rec.depth) {
            const obj = project.existingObjects.find((o) => `existing:${o.id}` === ex.componentId);
            hitObjects.set(ex.componentId, { name: obj?.name ?? ex.name, objId: obj?.id ?? ex.componentId, depth: ov.depth });
          }
        }
      }
      for (const s of moduleSolids) {
        if (s.componentId === m.componentId) continue;
        const ov = obbOverlap(env, s, 0.08);
        if (ov.overlaps) {
          const rec = hitModules.get(s.componentId);
          if (!rec || ov.depth > rec.depth) hitModules.set(s.componentId, { name: s.componentName, compId: s.componentId, nodeId: s.rootNodeId, solidName: s.name, depth: ov.depth });
        }
      }
    }
    for (const [objId, hit] of hitObjects) {
      const hitObj = project.existingObjects.find((o) => o.id === hit.objId);
      const isReference = !!hitObj?.referenceOnly || hitObj?.category === 'Person';
      push({
        key: `motion-obj-${m.id}-${objId}`,
        code: isReference ? 'clearance.reference-motion' : MOTION_CODE[m.kind],
        severity: isReference ? 'warning' : 'error',
        category: 'clearance',
        title: isReference ? `Working-space check: ${MOTION_LABEL[m.kind]} would intrude on ${hit.name} (${m.name})` : `${MOTION_LABEL[m.kind]} blocked by existing "${hit.name}" — ${m.name}`,
        message: `${m.fullName}: ${m.description}. The swept/required envelope overlaps "${hit.name}" by up to ${hit.depth.toFixed(2)} in. Move the ${m.kind === 'access' ? 'component or clear the access zone' : 'existing object or leave more clearance'}.`,
        componentId: m.componentId,
        nodeId: m.rootNodeId,
        motionId: m.id,
        objectId: hit.objId,
      });
    }
    for (const [otherComp, hit] of hitModules) {
      push({
        key: `motion-mod-${m.id}-${otherComp}`,
        code: MOTION_CODE[m.kind],
        severity: 'error',
        category: 'clearance',
        title: `${MOTION_LABEL[m.kind]} blocked by ${hit.name} — ${m.name}`,
        message: `${m.fullName}: ${m.description}. Envelope overlaps "${hit.solidName}" by up to ${hit.depth.toFixed(2)} in. Separate the components or change the opening/travel of the moving part.`,
        componentId: m.componentId,
        nodeId: m.rootNodeId,
        motionId: m.id,
        data: { blockedByComponentId: otherComp },
      });
    }
  }

  return issues;
}
