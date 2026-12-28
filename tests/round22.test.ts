import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Project } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog, EXISTING_OBJECT_PRESETS, existingObjectFromPreset, searchObjectPresets } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { evaluateMotionPose, findMaxVerifiedPose, poseOf, poseScene, poseSolid, motionMax } from '../src/engine/mechanisms';
import { buildBomModel, buildAssemblyTimeline } from '../src/engine/bomView';
import { appendPhysicalEvents, buildPhysicalLedger } from '../src/engine/physical';
import { Store } from '../src/server/store';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('Round 2.2 stocked palette, existing object roles and figures', () => {
  it('provides a populated searchable library with synonyms, metric hints, stock, workshop, vehicle, people and masonry families', () => {
    expect(EXISTING_OBJECT_PRESETS.length).toBeGreaterThanOrEqual(35);
    const cats = new Set(EXISTING_OBJECT_PRESETS.map((p) => p.category));
    for (const c of ['Storage', 'Tools & equipment', 'Electrical', 'Structure', 'Vehicle', 'Person', 'Stock material', 'Masonry']) expect(cats.has(c), c).toBe(true);
    // All presets have meaningful positive dimensions and explicit confidence/provenance labels.
    for (const p of EXISTING_OBJECT_PRESETS) {
      expect(p.width, p.key).toBeGreaterThan(0); expect(p.depth, p.key).toBeGreaterThan(0); expect(p.height, p.key).toBeGreaterThan(0);
      expect(['verified', 'typical', 'measured', 'custom']).toContain(p.dimensionConfidence ?? 'typical');
    }
    // Cinderblock / CMU / concrete block all reach the same family.
    for (const q of ['cinderblock', 'CMU', 'concrete block']) {
      const res = searchObjectPresets(q);
      expect(res.length, q).toBeGreaterThanOrEqual(1);
      expect(res[0].key, q).toBe('cmu-8x8x16');
      expect(res.some((p) => p.key === 'cmu-half-8x8x8')).toBe(true);
    }
    // Metric hint ranks the matching 70 in figure (178 cm) first; 60 cm search reaches ~24 in tote/objects by width.
    const metric = searchObjectPresets('178 cm');
    expect(metric[0].key).toBe('person-70');
    expect(metric[0].meta?.statureIn).toBe(70);
    expect(metric[0].meta?.eyeHeightIn).toBeCloseTo(65.5, 5);
    // Common vocabulary aliases.
    expect(searchObjectPresets('vice').some((p) => p.key === 'bench-vise')).toBe(true);
    expect(searchObjectPresets('outlet')[0].key).toBe('wall-outlet');
    expect(searchObjectPresets('tote')[0].key).toMatch(/^tote-/);
    expect(searchObjectPresets('2x4')[0].key).toMatch(/^stock-2x4/);
    // Stock material presets are reference-only planning boards, dimensions actual not nominal.
    const b = EXISTING_OBJECT_PRESETS.find((p) => p.key === 'stock-2x4-96-flat')!;
    expect([b.width, b.depth, b.height]).toEqual([96, 3.5, 1.5]);
    expect(b.referenceOnly).toBe(true);
    expect(b.meta?.kind).toBe('stock');
    const osb = EXISTING_OBJECT_PRESETS.find((p) => p.key === 'stock-osb-7-16')!;
    expect(osb.width).toBeCloseTo(95.875, 3);
    expect(osb.depth).toBeCloseTo(47.875, 3);
    expect(osb.height).toBeCloseTo(0.4375, 4);
    // CMU preset is explicitly a reference object, not a wall takeoff or structural approval.
    const cmu = EXISTING_OBJECT_PRESETS.find((p) => p.key === 'cmu-8x8x16')!;
    expect(cmu.notes).toMatch(/NOT a wall takeoff|not a takeoff|NOT a wall takeoff, grout/i);
    expect(cmu.referenceOnly).toBe(true);
  });

  it('preserves typed object fields through add/update/save, and reference figures/materials never become purchases or construction collisions', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const base = analyzeWithoutSearch(p, INV, CAT);
    const beforeSubtotal = base.totals.purchaseSubtotal;
    // Add a 70 in figure and a stock board via typed operations.
    let r = applyOperations(p, [
      { op: 'addExistingObject', preset: 'person-70', x: 84, z: 116 },
      { op: 'addExistingObject', preset: 'stock-2x4-96-flat', x: 30, z: 20 },
    ]);
    const person = r.project.existingObjects.find((o) => o.category === 'Person')!;
    expect(person).toMatchObject({ referenceOnly: true, owned: true, dimensionConfidence: 'typical', height: 70 });
    expect(person.meta).toMatchObject({ kind: 'figure', statureIn: 70, eyeHeightIn: 65.5, pose: 'standing' });
    expect(person.source).toMatch(/representative preset/i);
    expect(r.project.existingObjects.find((o) => o.category === 'Stock material')).toMatchObject({ referenceOnly: true, meta: { kind: 'stock', profile: '2x4', lengthIn: 96 } });
    // Editing measured height preserves referenceOnly/meta/source (instance overrides persist).
    r = applyOperations(r.project, [{ op: 'updateExistingObject', objectId: person.id, patch: { height: 64, x: 50, z: 100 } }]);
    const edited = r.project.existingObjects.find((o) => o.id === person.id)!;
    expect(edited.height).toBe(64);
    expect(edited.referenceOnly).toBe(true);
    expect(edited.meta?.statureIn).toBe(70); // original preset metadata retained; custom edit is a measured override
    let a = analyzeWithoutSearch(r.project, INV, CAT);
    // No purchase change from figures/stock reference; never a module collision error from a planning figure.
    expect(a.totals.purchaseSubtotal).toBeCloseTo(beforeSubtotal, 2);
    expect(a.issues.some((i) => i.code === 'space.object-collision' && /figure|adult|stock/i.test(i.title))).toBe(false);
    expect(a.issues.some((i) => i.severity === 'error' && /figure|adult/i.test(i.title))).toBe(false);
    // Place a person in the drawer travel path: this yields a working-space warning, not a construction error / blocked drawer error.
    const drawer = base.scene.motions.find((m) => m.kind === 'drawer')!;
    const env = drawer.envelopes[0];
    const p2 = clone(p);
    p2.existingObjects.push(existingObjectFromPreset(EXISTING_OBJECT_PRESETS.find((x) => x.key === 'person-70')!, env.center[0], env.center[2] - 2, 0));
    a = analyzeWithoutSearch(p2, INV, CAT);
    expect(a.issues.some((i) => i.code === 'clearance.reference-motion' && i.severity === 'warning')).toBe(true);
    expect(a.issues.some((i) => i.code === 'clearance.drawer-blocked' && /adult|figure/i.test(i.title))).toBe(false);
    expect(a.issues.some((i) => i.code === 'space.object-collision' && /adult|figure/i.test(i.title))).toBe(false);
    expect(a.totals.purchaseSubtotal).toBeCloseTo(beforeSubtotal, 2);
    // A non-reference existing object in the same place still produces real errors (roles are not conflated).
    const p3 = clone(p);
    p3.existingObjects.push({ id: 'obj-real', name: 'Real toolbox', category: 'Test', width: 12, depth: 12, height: 24, x: env.center[0], z: env.center[2], y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } });
    const a3 = analyzeWithoutSearch(p3, INV, CAT);
    expect(a3.issues.some((i) => i.severity === 'error' && /Real toolbox/.test(i.title))).toBe(true);
    // Save/reopen preserves object roles, metadata and instance override in the store.
    const tmpStoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r22-store-'));
    const store = new Store(tmpStoreDir, { dataDir: path.join(tmpStoreDir, 'data') });
    const proj = store.state.projects[0];
    const committed = store.commitProject({ ...r.project, id: proj.id }, { label: 'Palette test', expectedBaseRevision: proj.revisionNumber });
    const reopened = new Store(tmpStoreDir, { dataDir: path.join(tmpStoreDir, 'data') });
    const saved = reopened.getProject(proj.id)!.existingObjects.find((o) => o.category === 'Person')!;
    expect(saved.height).toBe(64);
    expect(saved.referenceOnly).toBe(true);
    expect(saved.meta?.kind).toBe('figure');
    expect(committed.project.existingObjects.length).toBe(r.project.existingObjects.length);
    fs.rmSync(tmpStoreDir, {recursive:true,force:true});
  });
});

describe('Round 2.2 interactive mechanisms — one pose transform drives viewer + collision', () => {
  it('animates drawer/hardware solids with one transform, reports degrees/travel, and validates travel without mutating design quantities', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const drawer = a.scene.motions.find((m) => m.kind === 'drawer' && m.movingSolidIds.length > 0)!;
    expect(drawer.poseKind).toBe('translate');
    expect(drawer.movingSolidIds.length).toBeGreaterThanOrEqual(5); // front, bottom, 2 sides, pull
    expect(drawer.directionWorld).toEqual([0, 0, -1]);
    const max = motionMax(drawer);
    expect(max).toBeGreaterThan(10);
    const pose = poseOf(drawer, 0.5);
    expect(pose.travelIn).toBeCloseTo(max / 2, 6);
    // Moving solids shift; static carcase side does not.
    const front = a.scene.solids.find((s) => s.id === drawer.movingSolidIds[0])!;
    const side = a.scene.solids.find((s) => s.componentId === drawer.componentId && !drawer.movingSolidIds.includes(s.id) && !s.visualOnly)!;
    expect(side).toBeTruthy();
    const posed = poseSolid(front, drawer, 0.5);
    expect(posed.center[2]).toBeCloseTo(front.center[2] - max / 2, 6);
    expect(posed.center[0]).toBe(front.center[0]);
    const posedScene = poseScene(a.scene, [{ motionId: drawer.id, t: 0.5 }]);
    expect(posedScene.find((s) => s.id === front.id)!.center[2]).toBeCloseTo(front.center[2] - max / 2, 6);
    expect(posedScene.find((s) => s.id === side.id)!.center).toEqual(side.center);
    const clear = evaluateMotionPose(p, a.scene, drawer.id, 0.5);
    expect(clear.clear).toBe(true);
    expect(clear.pose.kind).toBe('translate');
    expect(clear.uncertaintyLabel).toMatch(/sampled at 60 intervals/);
    const full = findMaxVerifiedPose(p, a.scene, drawer.id);
    expect(full.clear).toBe(true);
    expect(full.maxVerifiedT).toBe(1);
    const revBefore = p.revisionNumber;
    const partsBefore = JSON.stringify(a.scene.parts.map((x) => [x.id, x.qty]));
    void evaluateMotionPose(p, a.scene, drawer.id, 0.9);
    expect(p.revisionNumber).toBe(revBefore);
    expect(JSON.stringify(a.scene.parts.map((x) => [x.id, x.qty]))).toBe(partsBefore);
    // Envelope-only access motions remain not animated, and are labeled accordingly.
    const access = a.scene.motions.find((m) => m.kind === 'access');
    if (access) { expect(access.poseKind).toBe('none'); expect(access.movingSolidIds).toHaveLength(0); }
  });

  it('catches an intermediate mid-swing strike where both endpoints are clear, reports the limiting object and conservative resolution', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'cabinet.base' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const door = a.scene.motions.find((m) => m.kind === 'door' && m.movingSolidIds.length > 0)!;
    expect(door.pivotWorld).toBeTruthy();
    expect(door.movingSolidIds.length).toBe(2); // door slab + pull
    const W = door.travelIn ?? 12;
    const r = 0.75 * W * (door.hingeSign ?? 1);
    const rad = (45 * Math.PI) / 180;
    const ox = door.pivotWorld![0] + Math.cos(rad) * r;
    const oz = door.pivotWorld![2] - Math.sin(rad) * r;
    const p2 = clone(p);
    p2.existingObjects.push({ id: 'obj-mid', name: 'Mid-swing post', category: 'Test', width: 4, depth: 4, height: 24, x: ox, z: oz, y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } });
    const a2 = analyzeWithoutSearch(p2, INV, CAT);
    expect(evaluateMotionPose(p2, a2.scene, door.id, 0).clear).toBe(true);
    expect(evaluateMotionPose(p2, a2.scene, door.id, 1).clear).toBe(true); // endpoints would look clear!
    const mid = evaluateMotionPose(p2, a2.scene, door.id, 0.5);
    expect(mid.clear).toBe(false);
    expect(mid.strikes.some((s) => s.otherName === 'Mid-swing post' && s.kind === 'existing')).toBe(true);
    const max = findMaxVerifiedPose(p2, a2.scene, door.id, { steps: 60 });
    expect(max.maxVerifiedT).toBeGreaterThan(0.05);
    expect(max.maxVerifiedT).toBeLessThan(0.5); // stopped before the 45° obstacle
    expect(max.maxVerifiedAngleDeg).toBeCloseTo(max.maxVerifiedT * (door.maxAngleDeg ?? 100), 6);
    expect(max.limitingObject).toBe('Mid-swing post');
    expect(max.limitingReason).toMatch(/First contact at t=.*Mid-swing post/);
    expect(max.uncertaintyLabel).toMatch(/sampled at 60 intervals \+ 6 bisection/);
    // The same door with no post is clear through its modeled fixed-pivot travel (sampled).
    expect(findMaxVerifiedPose(p, a.scene, door.id).clear).toBe(true);
    // Simultaneous poses are supported (door held at one angle while another moving item is checked).
    const drawer = a.scene.motions.find((m) => m.kind === 'drawer' && m.movingSolidIds.length)!;
    const dual = evaluateMotionPose(p2, a2.scene, drawer.id, 0.4, { otherMotionId: door.id, otherT: 0.25 });
    expect(dual.otherMotionId).toBe(door.id);
    expect(dual.pose.travelIn).toBeCloseTo(motionMax(drawer) * 0.4, 6);
    expect(typeof dual.clear).toBe('boolean');
    // Fidelity is explicitly limited: illustrative fixed pivot, not manufacturer hinge linkage verification.
    expect(door.fidelity).toMatch(/Illustrative fixed-pivot|manufacturer-specific motion are NOT verified/i);
  });

  it('stops at room boundaries and detects caster swivel/real object collisions in the pose model', () => {
    // Workbench placed 1 in from the front boundary: drawer pull-out exceeds the room quickly.
    const p = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
    p.space = { width: 160, depth: 120, height: 96 };
    let r = applyOperations(p, [{ op: 'addComponent', type: 'workbench.modular', placement: { x: 80, z: 14, rotY: 0 } }]);
    const a = analyzeWithoutSearch(r.project, INV, CAT);
    const drawer = a.scene.motions.find((m) => m.kind === 'drawer' && m.movingSolidIds.length)!;
    const max = findMaxVerifiedPose(r.project, a.scene, drawer.id);
    expect(max.clear).toBe(false);
    expect(max.maxVerifiedT).toBeLessThan(0.2); // front edge is only ~2 in away; drawer front moves outward
    expect(max.strikes.some((s) => s.kind === 'boundary')).toBe(true);
    // A real physical existing object in the path is detected; a reference figure at the same place is a warning only.
    const clearProject = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const ca = analyzeWithoutSearch(clearProject, INV, CAT);
    const d2 = ca.scene.motions.find((m) => m.kind === 'drawer' && m.movingSolidIds.length)!;
    const env = d2.envelopes[0];
    const pObj = clone(clearProject);
    pObj.existingObjects.push({ id: 'obj-drawer-block', name: 'Tool chest in drawer path', category: 'Test', width: 8, depth: 6, height: 24, x: env.center[0], z: env.center[2], y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } });
    const oa = analyzeWithoutSearch(pObj, INV, CAT);
    const hit = evaluateMotionPose(pObj, oa.scene, d2.id, 0.5);
    expect(hit.clear).toBe(false);
    expect(hit.strikes.some((s) => s.kind === 'existing' && /Tool chest/.test(s.otherName))).toBe(true);
    const pFig = clone(clearProject);
    pFig.existingObjects.push({ ...existingObjectFromPreset(EXISTING_OBJECT_PRESETS.find((x) => x.key === 'person-70')!, env.center[0], env.center[2], 0) });
    const fa = analyzeWithoutSearch(pFig, INV, CAT);
    const figHit = evaluateMotionPose(pFig, fa.scene, d2.id, 0.5);
    expect(figHit.clear).toBe(true); // planning figures are not physical obstacles in pose collision; clearance zones report working-space warnings
    expect(fa.issues.some((i) => i.code === 'clearance.reference-motion' || i.code === 'clearance.reference-zone')).toBe(true);
  });
});

describe('Round 2.2 bidirectional BOM / fabrication / assembly traceability', () => {
  it('creates stable labels, unit IDs, cut sequences, retained edges, remnants and hardware/step links from the authoritative model', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const bom = buildBomModel(p, a, null);
    expect(bom.totalBins).toBe(a.inventory.sheetBins.length + a.inventory.linearBins.length);
    expect(bom.bins).toHaveLength(bom.totalBins);
    expect(Object.keys(bom.traces).length).toBe(a.scene.parts.length);
    // Stable labels P001.. and unit IDs partId#n in placement order.
    const labelSet = new Set(Object.values(bom.labels));
    expect(labelSet.size).toBe(a.scene.parts.length);
    expect(bom.labels[a.scene.parts[0].id]).toMatch(/^P\d{3}$/);
    const segs = bom.bins.flatMap((b) => b.segments);
    expect(segs.length).toBeGreaterThan(15);
    for (const s of segs) {
      expect(s.unitId).toMatch(/#\d+$/);
      expect(s.unitId.startsWith(s.partId + '#')).toBe(true);
      expect(s.localLabel).toMatch(/^P\d{3}-\d+$/);
      expect(s.cutOrder).toBeGreaterThanOrEqual(1);
      expect(s.stepTitle, `${s.unitId} step`).toBeTruthy();
      expect(s.retainedFactoryEdges.length).toBeGreaterThan(0);
      expect(typeof s.physicalStatus).toBe('string');
      expect(s.physicalStatus).toBe('pending');
    }
    // Sheet cutting diagrams carry dashed cut lines for pieces that are not intact full panels and factory edges on edge pieces.
    const sheet = bom.bins.find((b) => b.kind === 'sheet' && b.segments.some((s) => s.cutOps.some((c) => c !== 'none')))!;
    expect(sheet).toBeTruthy();
    expect(sheet.cutLines.some((l) => l.kind === 'cut')).toBe(true);
    expect(sheet.kerfIn).toBe(p.preferences.kerfIn);
    expect(sheet.trimAllowanceIn).toBe(p.preferences.trimAllowanceIn);
    const sheetCutPiece = sheet.segments.find((s) => s.cutOps.some((c) => c !== 'none'))!;
    expect(sheetCutPiece.xIn).toBeGreaterThanOrEqual(0);
    expect(sheetCutPiece.yIn).toBeGreaterThanOrEqual(0);
    expect(sheetCutPiece.widthIn).toBeGreaterThan(0);
    // Linear boards show order, end trim/kerf, remnant and position along the stock.
    const linear = bom.bins.find((b) => b.kind === 'linear' && b.segments.length > 0)!;
    expect(linear).toBeTruthy();
    const expectedHead = linear.segments[0].cutOps.includes('none') || (linear.segments[0].heightIn === linear.lengthIn && p.preferences.trimAllowanceIn === 0) ? 0 : p.preferences.trimAllowanceIn;
    expect(linear.segments[0].positionAlongIn).toBeCloseTo(expectedHead, 6); // end trim precedes the first field-cut piece
    expect(linear.segments.every((s, i) => i === 0 || (s.positionAlongIn ?? 0) >= (linear.segments[i - 1].positionAlongIn ?? 0))).toBe(true);
    expect(linear.cutLines.some((l) => l.kind === 'leftover' || l.kind === 'trim' || l.kind === 'kerf')).toBe(true);
    expect(linear.wasteNote).toMatch(/Remainder|verify|kerf/i);
    // Traceability from a part to bin, solid(s), step(s) and hardware; reverse link bin->part consistent.
    const worktopPart = a.scene.parts.find((x) => /worktop layer/i.test(x.description) && x.stock.kind === 'sheet')!;
    const tr = bom.traces[worktopPart.id];
    expect(tr.binIds.length).toBeGreaterThanOrEqual(1);
    expect(tr.solidIds.length).toBeGreaterThanOrEqual(1);
    expect(tr.stepIds.length).toBeGreaterThanOrEqual(1);
    expect(tr.itemKeys.length).toBeGreaterThanOrEqual(0);
    expect(Object.values(bom.traces).some((t) => t.itemKeys.includes('wood-glue-16oz') || t.itemKeys.includes('pocket-hole-screws-100'))).toBe(true);
    expect(tr.unitIds.length).toBe(Math.min(tr.unitIds.length, tr.partQty));
    for (const bid of tr.binIds) expect(bom.bins.find((b) => b.id === bid)!.segments.some((s) => s.partId === worktopPart.id)).toBe(true);
    // Every quoted cut-unit reference in bins matches the allocator's placements/cuts count.
    expect(segs.length).toBe(a.inventory.sheetBins.reduce((n, b) => n + b.placements.length, 0) + a.inventory.linearBins.reduce((n, b) => n + b.cuts.length, 0));
    // Legend/trace labels remain one-to-one with traces.
    const traceUnitIds = Object.values(bom.traces).flatMap((t) => t.unitIds);
    expect(traceUnitIds.length).toBe(segs.length); // all placed segments in the workbench fixture (no unplaced parts)
    void labelSet;
  });

  it('propagates physical journal status into BOM segments and the four-stage timeline, including short-cut recovery and installed tracking', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'planter.box' });
    let a = analyzeWithoutSearch(p, INV, CAT);
    let bom = buildBomModel(p, a, null);
    const seg0 = bom.bins.flatMap((b) => b.segments)[0];
    // Physical cut event for the first labeled unit.
    let ev = appendPhysicalEvents([], [
      { projectId: p.id, kind: 'cut', unitId: seg0.unitId, partId: seg0.partId, actualLengthIn: seg0.lengthIn ?? seg0.heightIn, note: 'cut at miter saw' },
      { projectId: p.id, kind: 'short', unitId: `${seg0.partId}#2`, partId: seg0.partId, actualLengthIn: 5, sourceId: 'short-timeline', payload: { material: 'plywood', thicknessIn: 0.75, kind: 'sheet', requiredWidthIn: seg0.widthIn, requiredLengthIn: seg0.heightIn, requiredThicknessIn: 0.75 } },
    ], { projectId: p.id });
    let ledger = buildPhysicalLedger(p, a, INV, ev.events);
    bom = buildBomModel(p, a, ledger);
    const segAfter = bom.bins.flatMap((b) => b.segments).find((s) => s.unitId === seg0.unitId)!;
    expect(segAfter.physicalStatus).toBe('cut');
    expect(segAfter.physicalEventIds.length).toBe(1);
    const shortSeg = bom.bins.flatMap((b) => b.segments).find((s) => s.unitId === `${seg0.partId}#2`);
    if (shortSeg) { expect(shortSeg.physicalStatus).toBe('short'); expect(bom.traces[seg0.partId].physicalStatuses).toContain('short'); }
    let timeline = buildAssemblyTimeline(p, a, ledger, bom);
    expect(timeline.map((s) => s.id)).toEqual(['materials', 'fabrication', 'assembly', 'complete']);
    const fab = timeline.find((s) => s.id === 'fabrication')!;
    expect(fab.summary).toMatch(/short\/damaged needing recovery/);
    expect(fab.state).toBe('blocked');
    expect(fab.items.some((i) => i.partId === seg0.partId && i.unitId === seg0.unitId && i.state === 'done')).toBe(true);
    expect(timeline.find((s) => s.id === 'materials')!.items.some((i) => /purchase|stock/i.test(i.id))).toBe(true);
    const assembly = timeline.find((s) => s.id === 'assembly')!;
    expect(assembly.items.length).toBe(a.scene.steps.length);
    expect(assembly.items[0].label).toBe(a.scene.steps[0].title);
    // Mark a step complete and an installed event: timeline reflects both; short unit still blocks until physically recovered.
    const r = applyOperations(p, [{ op: 'setStepComplete', stepId: a.scene.steps[0].id, complete: true }]);
    const p2 = r.project;
    ev = appendPhysicalEvents(ev.events, [{ projectId: p.id, kind: 'install', unitId: seg0.unitId, partId: seg0.partId, note: 'installed in module' }], { projectId: p.id });
    ledger = buildPhysicalLedger(p2, a, INV, ev.events);
    bom = buildBomModel(p2, a, ledger);
    expect(bom.bins.flatMap((b) => b.segments).find((s) => s.unitId === seg0.unitId)!.physicalStatus).toBe('installed');
    timeline = buildAssemblyTimeline(p2, a, ledger, bom);
    expect(timeline.find((s) => s.id === 'assembly')!.items[0].state).toBe('done');
    expect(timeline.find((s) => s.id === 'assembly')!.summary).toMatch(/1 of \d+ build steps/);
    expect(timeline.find((s) => s.id === 'assembly')!.summary).toMatch(/1 cut unit\(s\) recorded installed/);
    // Completed project stage withholds readiness and marks unresolved code review blocked, not passed.
    const complete = timeline.find((s) => s.id === 'complete')!;
    expect(complete.summary).toMatch(/Construction-ready is withheld/);
    expect(complete.items.some((i) => /Unresolved review items/.test(i.label) && i.state === 'blocked')).toBe(true);
  });
});
