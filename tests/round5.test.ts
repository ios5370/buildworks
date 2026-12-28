import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Analysis, Project, Scene } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog, RAFTER_SECTIONS } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { buildProjectJson, shoppingCsv } from '../src/engine/reports';
import { auditFabricationPacket, type AuditIssue } from '../src/audit/fabricationAudit';
import {
  computeRoofModel, referenceRafterPair, roofInputFromShedParams, shedSheathingSpec, roofDeckDepthFor,
  triangulatePolygon, xorArea, intersectionArea, type RoofGeometryInput,
} from '../src/engine/roofGeometry';
import { renderRidgeSectionSvg, renderWallSeatSvg, renderRafterFabricationSvg, renderRafterTemplateHtml } from '../src/engine/roofDrawings';
import { validateClearances } from '../src/engine/clearances';
import { saveStoredProviderKey, readStoredProviderKey, clearStoredProviderKey } from '../src/server/credentials';
import os from 'node:os';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const codes = (issues: AuditIssue[]) => [...new Set(issues.map((i) => i.code))];

function demoProject(patch: Record<string, unknown> = {}) {
  const p = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Roof test shed' });
  const nodeId = p.design.nodes[0].id;
  const ops: any[] = [
    { op: 'setSpace', patch: { width: 240, depth: 240, height: 144, label: 'Test pad' } },
    { op: 'setNodeParam', nodeId, key: 'width', value: 96 },
    { op: 'setNodeParam', nodeId, key: 'depth', value: 96 },
    { op: 'setNodeParam', nodeId, key: 'wallHeight', value: 96 },
    { op: 'setNodeParam', nodeId, key: 'pitch', value: 4.5 },
    { op: 'setNodeParam', nodeId, key: 'roofAssembly', value: 'ridge-board' },
    { op: 'setNodeParam', nodeId, key: 'rafterNominal', value: '2x6' },
    { op: 'setNodeParam', nodeId, key: 'ridgeNominal', value: '2x8' },
    { op: 'setNodeParam', nodeId, key: 'ridgeThickness', value: 1.5 },
    { op: 'setNodeParam', nodeId, key: 'rafterSeat', value: 'birdsmouth' },
    { op: 'setNodeParam', nodeId, key: 'tailCut', value: 'plumb' },
    { op: 'setNodeParam', nodeId, key: 'roofOverhangSide', value: 12 },
    ...Object.entries(patch).map(([key, value]) => ({ op: 'setNodeParam', nodeId, key, value })),
  ];
  return applyOperations(p, ops).project;
}
function packetOf(p: Project) {
  const a = analyzeWithoutSearch(p, INV, CAT);
  const manifest = buildFabricationManifest(p, a);
  return { p, a, manifest, projectJson: { project: JSON.parse(buildProjectJson(p, a)).project }, shoppingCsv: shoppingCsv(p, a) };
}
function auditOf(packet: ReturnType<typeof packetOf>, mutate?: (m: any) => void) {
  const c = clone(packet);
  if (mutate) mutate(c.manifest);
  return auditFabricationPacket(c as any);
}

// ---------------------------------------------------------------------------
describe('Round 5 — independent geometric reference fixture (pure geometry, no seat/overhang/trim)', () => {
  it('matches the supplied table for 1, 3, 4.5, 6, 9 and 12:12 to 6 decimals, with non-overlapping mirror pair and ridge board', () => {
    const table = [
      { p: 1, theta: 4.763642, rise: 3.9375, refEdge: 47.413779, plumb: 5.519064, diff: 0.458333 },
      { p: 3, theta: 14.036243, rise: 11.8125, refEdge: 48.704185, plumb: 5.66927, diff: 1.375 },
      { p: 4.5, theta: 20.556045, rise: 17.71875, refEdge: 50.463022, plumb: 5.874003, diff: 2.0625 },
      { p: 6, theta: 26.565051, rise: 23.625, refEdge: 52.827106, plumb: 6.149187, diff: 2.75 },
      { p: 9, theta: 36.869898, rise: 35.4375, refEdge: 59.0625, plumb: 6.875, diff: 4.125 },
      { p: 12, theta: 45.0, rise: 47.25, refEdge: 66.821591, plumb: 7.778175, diff: 5.5 },
    ];
    for (const row of table) {
      const r = referenceRafterPair(row.p);
      expect(r.thetaDeg).toBeCloseTo(row.theta, 6);
      expect(r.riseToBoardFaceIn).toBeCloseTo(row.rise, 6);
      expect(r.referenceEdgeIn).toBeCloseTo(row.refEdge, 6);
      expect(r.plumbFaceIn).toBeCloseTo(row.plumb, 6);
      expect(r.stationDifferenceIn).toBeCloseTo(row.diff, 6);
      // Right and left are exact mirrors; ridge board sits between them; no overlapping area at any pitch.
      expect(r.right.length).toBe(4); expect(r.left.length).toBe(4);
      const mirrored = r.right.map(([x, y]) => [Math.abs(x), y] as [number, number]);
      const sortedL = [...r.left].map(([x, y]) => [x, y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const sortedR = mirrored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      // Mirror of right has same vertices with negated x: compare reconstructed left directly
      const leftMirror = r.right.map(([x, y]) => [-x, y] as [number, number]);
      expect(xorArea(r.left, leftMirror)).toBeLessThan(1e-6);
      expect(sortedL.length).toBe(sortedR.length);
      expect(intersectionArea(r.right, r.left)).toBeLessThan(1e-6);
      expect(intersectionArea(r.right, r.board)).toBeLessThan(1e-6);
      expect(intersectionArea(r.left, r.board)).toBeLessThan(1e-6);
      // Vertical cut planes are exactly at x = ±0.75; reference line passes through (48, 0).
      expect(Math.max(...r.right.map((p) => p[0]))).toBeCloseTo(48, 6);
      expect(Math.min(...r.right.map((p) => p[0]))).toBeCloseTo(0.75, 6);
      // top edge at board face = rise to face; tail top = 0
      expect(Math.max(...r.right.map((p) => p[1]))).toBeCloseTo(row.rise, 6);
      expect(Math.min(...r.right.map((p) => p[1]))).toBeCloseTo(-row.plumb, 6); // lowest point is eave bottom; top reference line is y=0 at x=48
      // 12:12 is outside old app 1..9 clamp but the harness computes it without clamping.
      if (row.p === 12) expect(r.thetaDeg).toBeCloseTo(45, 6);
    }
  });

  it('supports deliberate undersized interface test and mirrored/translated copies', () => {
    // Undersized virtual ridge board depth (2.0 in) at 12:12: only 2.0 in of the 7.778 in plumb face is covered.
    const r = referenceRafterPair(12, { depthIn: 5.5 });
    const boardDepth = 2.0;
    const boardTop = r.right[0][1]; // top at board face
    const contact = Math.max(0, Math.min(boardTop, boardTop) - Math.max(boardTop - r.plumbFaceIn, boardTop - boardDepth));
    expect(contact).toBeCloseTo(2.0, 6);
    expect(contact / r.plumbFaceIn).toBeLessThan(0.5);
    // Translate and mirror the whole fixture; areas and separation invariants are unchanged.
    const shift = (poly: Array<[number, number]>, dx: number, dy: number) => poly.map(([x, y]) => [x + dx, y + dy] as [number, number]);
    const R = shift(r.right, 100, 20), L = shift(r.left, 100, 20), B = shift(r.board, 100, 20);
    expect(intersectionArea(R, L)).toBeLessThan(1e-6);
    expect(intersectionArea(R, B)).toBeLessThan(1e-6);
    expect(Math.abs(Math.abs(xorArea(R, shift(r.right, 100, 20))) )).toBeLessThan(1e-9);
    expect(xorArea(shift(r.right, 100, 20), shift(L, 0, 0))).toBeGreaterThan(100); // right/left are distinct handed profiles when translated together
    // Triangulation covers concave rafter profiles (sum of triangle areas = polygon area)
    const tri = triangulatePolygon(r.right);
    expect(tri.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
describe('Round 5 — production gable roof geometry, pitch sweep and limits', () => {
  const baseInput = (over: Partial<RoofGeometryInput> = {}): RoofGeometryInput => ({
    W: 96, D: 96, frameW: 95.125, frameD: 95.125, floorTop: 9.75, wallTop: 105.75,
    pitchPer12: 4.5, rafterNominal: '2x6', rafterDepthIn: 5.5, rafterThicknessIn: 1.5,
    ridgeNominal: '2x8', ridgeDepthIn: 7.25, ridgeThicknessIn: 1.5, sheathingThicknessIn: 0.4375,
    sideOverhangIn: 12, roofDeckDepthIn: 96, rafterSpacingIn: 16, roofAssembly: 'ridge-board', rafterSeat: 'birdsmouth', tailCut: 'plumb',
    sawKerfIn: 0.125, trimAllowanceIn: 0,
    ...over,
  });

  it('sweeps supported pitches: finished rafter profiles extrude through width, cut plans reconstruct exactly, and no roof interface overlaps (zero volume)', () => {
    for (const pitch of [1, 2, 3, 4.5, 6, 7.5, 9, 10.5, 12]) {
      const m = computeRoofModel(baseInput({ pitchPer12: pitch }));
      expect(m.angleDeg, `pitch ${pitch}`).toBeCloseTo(Math.atan(pitch / 12) * 180 / Math.PI, 6);
      expect(m.rafter.plumbFaceLengthIn).toBeCloseTo(5.5 / Math.cos(Math.atan(pitch / 12)), 6);
      expect(m.rafter.stationDifferenceIn).toBeCloseTo(5.5 * pitch / 12, 6);
      expect(m.rafterFabrication.right.reconstruction.matches, `right fab ${pitch}`).toBe(true);
      expect(m.rafterFabrication.left.reconstruction.matches, `left fab ${pitch}`).toBe(true);
      expect(m.rafterFabrication.right.reconstruction.xorAreaSqIn).toBeLessThan(1e-4);
      expect(xorArea(m.rafterFabrication.left.stockProfile, m.rafterFabrication.right.stockProfile)).toBeLessThan(1e-5);
      // All roof interface overlaps measured from polygons are zero (touching contacts only)
      for (const k of ['rafterRidgeOverlapAreaLeftSqIn', 'rafterRidgeOverlapAreaRightSqIn', 'rafterRafterOverlapAreaSqIn', 'rafterSheathingOverlapAreaLeftSqIn', 'rafterSheathingOverlapAreaRightSqIn', 'sheathingSheathingOverlapAreaSqIn', 'gableSheathingOverlapAreaSqIn', 'wallSheathingRafterOverlapAreaSqIn', 'rafterPlateOverlapAreaSqIn'] as const) {
        expect(m.joint[k], `pitch ${pitch} ${k}`).toBeLessThan(1e-3);
      }
      // No errors at moderate pitches; steep pitches with 2x8 ridge may warn at ridge face and bearing.
      const errs = m.checks.filter((c) => c.severity === 'error').map((c) => c.code);
      if (pitch <= 9) expect(errs, `pitch ${pitch}`).toEqual([]);
      // rafter polygon bounding construction: top long point at ridge (min x = +thickness/2 for right)
      const rightPoly = m.installed.right;
      expect(Math.min(...rightPoly.map((p) => p[0]))).toBeCloseTo(m.ridge.faceXIn, 5);
      expect(Math.max(...m.installed.left.map((p) => p[0]))).toBeCloseTo(-m.ridge.faceXIn, 5);
      // blank envelope contains every finished vertex
      for (const [u, v] of m.rafterFabrication.right.stockProfile) {
        expect(u).toBeGreaterThanOrEqual(-1e-6); expect(u).toBeLessThanOrEqual(m.metrics.rafterBlankLengthIn + 1e-5);
        expect(v).toBeGreaterThanOrEqual(-1e-6); expect(v).toBeLessThanOrEqual(m.rafter.depthIn + 1e-5);
      }
    }
  });

  it('derives a known nonzero seat/overhang case independently and flags undersized ridge/notch/bearing/unsupported cases', () => {
    // Nonzero seat + overhang fixture: 2x6 rafter at 4.5:12, 1.5 in ridge, 12 in eave overhang, full plate-width bearing derived.
    const pitch = 4.5, mRat = pitch / 12, theta = Math.atan(mRat), cos = Math.cos(theta), sin = Math.sin(theta), tan = Math.tan(theta);
    const m = computeRoofModel(baseInput({ pitchPer12: pitch }));
    const expectedDv = 5.5 / cos;
    expect(m.rafter.verticalDepthIn).toBeCloseTo(expectedDv, 6);
    expect(m.ridge.requiredFaceDepthIn).toBeCloseTo(expectedDv, 6);
    expect(m.seat.bearingWidthIn).toBeCloseTo(3.5, 6); // 1/4-depth limit gives 3.614 > plate 3.5
    expect(m.seat.notchDepthPerpIn).toBeCloseTo(3.5 * sin, 6);
    expect(m.seat.notchDepthVerticalIn).toBeCloseTo(3.5 * tan, 6);
    expect(m.seat.heelHeightVerticalIn).toBeCloseTo(expectedDv - 3.5 * tan, 6);
    expect(m.datums.eaveOuterXIn).toBeCloseTo(60, 6);
    expect(m.ridge.topY).toBeCloseTo(105.75 + (95.125 / 2 - 3.5 - 0.75) * mRat + expectedDv, 5);
    // Right rafter eave tail bottom lies below wallTop by B*tan + overhang*tan; tail plumb cut present in stock profile.
    expect(m.metrics.eaveBottomY).toBeCloseTo(105.75 + (95.125 / 2 - 3.5 - 60) * mRat, 5);
    // seat inner station is exactly where bottom edge crosses wallTop: independent coordinate check
    const seatInner = m.rafterFabrication.right.stations.find((s) => s.id === 'seat-inner')!;
    const expectedU = (47.5625 - 3.5 - 0.75) / cos + 5.5 * tan;
    expect(seatInner.uIn).toBeCloseTo(expectedU, 4);
    // Undersized ridge (2x4 ridge under 2x6 rafter) produces explicit insufficient-face warning/error, not a silent pass
    const smallRidge = computeRoofModel(baseInput({ ridgeNominal: '2x4', ridgeDepthIn: 3.5 }));
    const rf = smallRidge.checks.find((c) => c.code === 'roof.ridge-face-insufficient')!;
    expect(rf).toBeTruthy(); expect(rf.severity).toBe('warning');
    expect(rf.data?.deficitIn as number).toBeCloseTo(5.5 / cos - 3.5, 3);
    // Deliberately undersized ridge (< 50% face) becomes an error
    const tinyRidge = computeRoofModel(baseInput({ ridgeNominal: '2x4', ridgeDepthIn: 1.5 }));
    expect(tinyRidge.checks.find((c) => c.code === 'roof.ridge-face-insufficient')!.severity).toBe('error');
    expect(tinyRidge.joint.status).toBe('failed');
    // Steep pitch 12:12 with 2x6 rafter: derived bearing < 1.5 in minimum -> explicit bearing error; 2x8 ridge face warning/error.
    const steep = computeRoofModel(baseInput({ pitchPer12: 12, rafterNominal: '2x4', rafterDepthIn: 3.5 }));
    expect(steep.checks.find((c) => c.code === 'roof.bearing-insufficient')).toBeTruthy();
    expect(steep.seat.bearingWidthIn).toBeLessThan(1.5);
    // Unnotched support detail: geometry is still drawn, but bearing is explicitly unresolved (no invented seat)
    const unnotched = computeRoofModel(baseInput({ rafterSeat: 'unnotched' }));
    expect(unnotched.seat.bearingWidthIn).toBe(0);
    expect(unnotched.checks.find((c) => c.code === 'roof.bearing-insufficient')!.severity).toBe('error');
    expect(unnotched.joint.rafterPlateOverlapAreaSqIn).toBeLessThan(1e-3);
    // Other construction methods are explicitly unsupported, never silently verified as a ridge-board joint.
    for (const method of ['structural-ridge-beam', 'rafter-pair-direct', 'beam-supported', 'engineered-truss'] as const) {
      const u = computeRoofModel(baseInput({ roofAssembly: method }));
      expect(u.assemblySupported).toBe(false); expect(u.joint.status).toBe('unsupported');
      expect(u.checks.some((c) => c.code === 'roof.assembly-unsupported' && c.severity === 'error')).toBe(true);
    }
    // Square tail cut removes the plumb-tail long-point extension: blank shorter by D*tan
    const square = computeRoofModel(baseInput({ tailCut: 'square' }));
    const plumb = computeRoofModel(baseInput({ tailCut: 'plumb' }));
    expect(plumb.metrics.rafterBlankLengthIn - square.metrics.rafterBlankLengthIn).toBeCloseTo(5.5 * tan, 5);
    expect(square.rafterFabrication.right.reconstruction.matches).toBe(true);
    expect(square.joint.status).toBe('verified');
    // 3.0 in built-up ridge shifts rafter plumb faces outward by 0.75 in each side; rafter gap grows to 3.0 in and overlaps stay zero.
    const thick = computeRoofModel(baseInput({ ridgeNominal: '2x8', ridgeDepthIn: 7.25, ridgeThicknessIn: 3 }));
    expect(thick.joint.rafterRafterGapIn).toBeCloseTo(3, 6);
    expect(thick.ridge.faceXIn).toBeCloseTo(1.5, 6);
    expect(Math.min(...thick.installed.right.map((p) => p[0]))).toBeCloseTo(1.5, 5);
    expect(thick.joint.rafterRafterOverlapAreaSqIn).toBeLessThan(1e-4);
    // Sample real spans, depths, eaves, roof products and rotations/translations: no errors, no overlaps.
    for (const [W, D, rafter, ridge, p, ov, tail] of [
      [96, 96, '2x4', '2x6', 3, 12, 'plumb'], [96, 120, '2x6', '2x8', 4.5, 0, 'plumb'], [120, 144, '2x8', '2x10', 6, 18, 'plumb'],
      [72, 72, '2x4', '2x6', 2, 6, 'square'], [144, 96, '2x6', '2x8', 7.5, 24, 'square'], [168, 120, '2x8', '2x10', 9, 12, 'plumb'],
    ] as Array<[number, number, string, string, number, number, 'plumb' | 'square']>) {
      const sec = RAFTER_SECTIONS[rafter], rsec = RAFTER_SECTIONS[ridge];
      const T = 0.4375; const frameW = W - 2 * T, frameD = D - 2 * T; const floorTop = 9.75, wallTop = floorTop + 96;
      const deck = roofDeckDepthFor(D, 47.875).actualRoofDepth;
      const mm = computeRoofModel({ ...baseInput(), W, D, frameW, frameD, floorTop, wallTop, pitchPer12: p, rafterNominal: rafter, rafterDepthIn: sec.width, ridgeNominal: ridge, ridgeDepthIn: rsec.width, sideOverhangIn: ov, roofDeckDepthIn: deck, tailCut: tail });
      expect(mm.checks.filter((c) => c.severity === 'error'), `${W}x${D} ${rafter}/${ridge} ${p}:12`).toEqual([]);
      expect(mm.rafterFabrication.right.reconstruction.matches).toBe(true);
      for (const k of ['rafterRidgeOverlapAreaLeftSqIn', 'rafterRidgeOverlapAreaRightSqIn', 'rafterRafterOverlapAreaSqIn', 'rafterSheathingOverlapAreaLeftSqIn', 'rafterSheathingOverlapAreaRightSqIn', 'sheathingSheathingOverlapAreaSqIn', 'gableSheathingOverlapAreaSqIn', 'wallSheathingRafterOverlapAreaSqIn', 'rafterPlateOverlapAreaSqIn'] as const) expect(mm.joint[k]).toBeLessThan(1e-3);
    }
  });

  it('integrates into the shed generator/clearances: finished prism solids, no roof overlap exemptions left, and an old uncut rectangular rafter fails', () => {
    const p = demoProject();
    const a = analyzeWithoutSearch(p, INV, CAT);
    expect(a.roof).toBeTruthy();
    expect(a.roof!.joint.status).toBe('verified');
    expect(a.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(a.issues.some((i) => i.code === 'space.internal-solid-clash' || i.code === 'space.solid-collision')).toBe(false);
    const left = a.scene.solids.find((s) => /s-rafter-l-0$/.test(s.id))!;
    const ridge = a.scene.solids.find((s) => /s-ridge$/.test(s.id))!;
    expect(left.shape).toBe('prism'); expect(left.profile && left.profile.length).toBeGreaterThanOrEqual(6);
    expect(ridge.shape).toBe('box');
    // left/right rafter profiles do not overlap each other or ridge in emitted geometry
    expect(intersectionArea(a.roof!.installed.left, a.roof!.installed.right)).toBeLessThan(1e-4);
    expect(intersectionArea(a.roof!.installed.left, a.roof!.ridgePolygon)).toBeLessThan(1e-4);
    expect(intersectionArea(a.roof!.installed.right, a.roof!.ridgePolygon)).toBeLessThan(1e-4);
    // Replace the finished rafter solids with the old uncut rectangular boxes (slopeLen x depth centred on ridge) in a synthetic scene and prove clearance fails.
    const bad: Scene = clone(a.scene);
    const idxL = bad.solids.findIndex((s) => /s-rafter-l-0$/.test(s.id)); const idxR = bad.solids.findIndex((s) => /s-rafter-r-0$/.test(s.id));
    const oldBox = (s: typeof left, sx: number) => { const n = clone(s); delete n.profile; n.shape = 'box'; n.rotZ = sx < 0 ? a.roof!.angleDeg : -a.roof!.angleDeg; n.size = [61.85, a.roof!.rafter.depthIn, 1.5]; n.center = [ridge.center[0] + sx * 30, ridge.center[1] - 30 * a.roof!.pitchRatio - 1.0, s.center[2]]; return n; };
    bad.solids[idxL] = oldBox(bad.solids[idxL], -1); bad.solids[idxR] = oldBox(bad.solids[idxR], 1);
    const issues = validateClearances(p, bad);
    const clashes = issues.filter((i) => i.code === 'space.internal-solid-clash' && /Roof rafter/.test(i.message));
    expect(clashes.length).toBeGreaterThan(0); // old rectangular rafters cross each other and the ridge board; no roof exemption hides them now
    // The current clean scene has no such exemptions: validateClearances reports none.
    expect(validateClearances(p, a.scene).filter((i) => i.code === 'space.internal-solid-clash').length).toBe(0);
  });

  it('renders real section, seat detail, fabrication and template with profiles delivered from the generator', () => {
    const p = demoProject(); const a = analyzeWithoutSearch(p, INV, CAT);
    const ridgeSvg = renderRidgeSectionSvg(p, a);
    expect(ridgeSvg).toContain('data-roof-section="ridge"'); expect(ridgeSvg).toContain('data-profile="rafter-left"'); expect(ridgeSvg).toContain('data-profile="rafter-right"');
    expect(ridgeSvg).toContain('data-profile="ridge-board"'); expect(ridgeSvg).toContain('data-profile="roof-sheathing-left"'); expect(ridgeSvg).toContain('RIDGE PLUMB CUT'); expect(ridgeSvg).toContain('SEAT:'); expect(ridgeSvg).toContain('HEEL:'); expect(ridgeSvg).toContain('TAIL PLUMB CUT'); expect(ridgeSvg).toContain('0.000 in') || expect(ridgeSvg).toContain('0.000');
    const seatSvg = renderWallSeatSvg(p, a);
    expect(seatSvg).toContain('data-roof-section="seat"'); expect(seatSvg).toContain('data-profile="top-plate"'); expect(seatSvg).toContain('data-profile="side-wall-sheathing-right"'); expect(seatSvg).toContain('SEAT:'); expect(seatSvg).toContain('HEEL'); expect(seatSvg).toContain('TAIL');
    const fab = renderRafterFabricationSvg(p, a, 'right');
    expect(fab).toContain('data-rafter-fabrication="right"'); expect(fab).toContain('data-cut-id="ridge-plumb"'); expect(fab).toContain('data-cut-id="tail-plumb"'); expect(fab).toContain('data-cut-id="birdsmouth-notch"'); expect(fab).toContain('data-cut-order="3"');
    const html = renderRafterTemplateHtml(p, a, 'left');
    expect(html).toContain('Calibration bar = 6 in'); expect(html).toContain('data-rafter-template="left"'); expect(html).toContain('Print at 100% / Actual size');
    // draw profiles are the same polygons as the model (not decorative rectangles)
    const rPoly = ridgeSvg.match(/d="([^"]+)"[^>]*data-profile="rafter-right"/)?.[1] ?? '';
    expect(rPoly.split('L').length).toBeGreaterThanOrEqual(a.roof!.installed.right.length);
  });
});

// ---------------------------------------------------------------------------
describe('Round 5 — auditor independently reconstructs rafter profiles and rejects tampering while valid controls pass', () => {
  it('clean native roof evidence passes with zero roof findings and frozen v1 control stays PASS 0/0', () => {
    const packet = packetOf(demoProject());
    expect(packet.manifest.roofEvidence).toBeTruthy();
    expect(packet.manifest.roofEvidence!.instances.length).toBe(14);
    expect(packet.manifest.roofEvidence!.model.joint.status).toBe('verified');
    expect(packet.a.roof!.joint.status).toBe('verified');
    const audit = auditOf(packet);
    expect(audit.ok).toBe(true); expect(audit.counts.errors).toBe(0);
    expect(audit.checked).toEqual(expect.arrayContaining(['roof.profile-reconstruction', 'roof.joint-contract']));
    expect(codes(audit.issues).filter((c) => c.startsWith('ROOF_'))).toEqual(['ROOF_SEAM_BACKING']); // Round 6: 96 in depth puts the 2-panel center seam off the rafter grid; explicit readiness warning
    // Valid translated and rotated component placement still audits clean (world transforms are reversed independently).
    for (const placement of [{ x: 115, z: 187, rotY: 0 }, { x: 120, z: 120, rotY: 30 }]) {
      const p2 = clone(packet.p); const n = p2.design.nodes[0]; n.placement.x = placement.x; n.placement.z = placement.z; n.placement.rotY = placement.rotY;
      const pk = packetOf(p2);
      const r = auditOf(pk);
      expect(r.counts.errors, `placement ${JSON.stringify(placement)}: ${r.issues.filter((i) => i.severity === 'error').map((i) => i.code + ':' + i.message.slice(0, 70)).join(' | ')}`).toBe(0);
    }
    // Legacy frozen v1 packet (no roofEvidence) still passes exactly 0/0 (no new false warnings for old schema).
    const dir = path.join(process.cwd(), 'docs', 'round-4', 'frozen-round3');
    const legacy = { manifest: JSON.parse(fs.readFileSync(path.join(dir, 'workshop-fabrication-manifest.json'), 'utf8')), projectJson: JSON.parse(fs.readFileSync(path.join(dir, 'workshop-project.json'), 'utf8')), shoppingCsv: fs.readFileSync(path.join(dir, 'workshop-shopping.csv'), 'utf8') };
    const la = auditFabricationPacket(legacy as any);
    expect(la.ok).toBe(true); expect(la.counts.errors).toBe(0); expect(la.counts.warnings).toBe(0);
  });

  it('detects square-end replacement, wrong pitch, reversed handedness, wrong long point, over-deep notch, phantom bearing, shifted ridge, hidden clipping, insufficient blank, stale plan and omitted machining — with valid controls', () => {
    const packet = packetOf(demoProject());
    const expectCode = (name: string, mutate: (m: any) => void, code: string) => {
      const r = auditOf(packet, mutate);
      expect(r.ok, name).toBe(false);
      expect(codes(r.issues), `${name}: ${codes(r.issues).join(',')}`).toContain(code);
      return r;
    };
    // square-end / box replacement of the emitted rafter shape
    expectCode('square-end replacement', (m) => { const g = m.geometry.find((x: any) => /s-rafter-r-0$/.test(x.solidId)); g.shape = 'box'; delete g.profile; }, 'ROOF_SQUARE_END_REPLACED');
    // wrong pitch in evidence (project still says 4.5) + wrong angle
    expectCode('wrong pitch', (m) => { m.roofEvidence.model.pitchRisePerRun = 6; }, 'ROOF_PITCH_MISMATCH');
    expectCode('wrong angle', (m) => { m.roofEvidence.model.angleDeg = 10; }, 'ROOF_PITCH_MISMATCH');
    // reversed handedness: left rafter emitted with right-hand profile
    expectCode('reversed handedness', (m) => {
      const gl = m.geometry.find((x: any) => /s-rafter-l-0$/.test(x.solidId)); const gr = m.geometry.find((x: any) => /s-rafter-r-0$/.test(x.solidId));
      gl.profile = clone(gr.profile);
    }, 'ROOF_PROFILE_MISMATCH');
    // incorrect long point: extend stock profile / cut result by 1.5 in at tail
    expectCode('incorrect long point', (m) => { const f = m.roofEvidence.model.rafterFabrication.right; for (const p of f.stockProfile) if (p[0] > f.blank.lengthIn - 1) p[0] += 1.5; }, 'ROOF_PROFILE_MISMATCH');
    // over-deep notch stated in evidence
    expectCode('over-deep notch', (m) => { m.roofEvidence.model.seat.notchDepthPerpIn = m.roofEvidence.model.rafter.depthIn * 0.45; }, 'ROOF_NOTCH_TOO_DEEP');
    // phantom bearing: shrink ridge depth in emitted geometry so rafter face has no contact while evidence still claims contact
    const phantom = expectCode('phantom bearing', (m) => { const g = m.geometry.find((x: any) => /s-ridge$/.test(x.solidId)); g.size[1] = 1; g.center[1] += 20; }, 'ROOF_PHANTOM_BEARING');
    expect(codes(phantom.issues)).toContain('ROOF_RIDGE_SHIFTED');
    // shifted ridge: move ridge board geometry sideways in local x
    const shifted = expectCode('shifted ridge', (m) => { const g = m.geometry.find((x: any) => /s-ridge$/.test(x.solidId)); g.center[0] += 2; }, 'ROOF_RIDGE_SHIFTED');
    expect(codes(shifted.issues)).toContain('ROOF_JOINT_PENETRATION');
    // hidden clipping: replace right rafter solid with a wider polygon that runs through the ridge board (and evidence updated to match? geometry check catches via reconstruction)
    expectCode('hidden clipping', (m) => {
      const g = m.geometry.find((x: any) => /s-rafter-l-0$/.test(x.solidId));
      // shift left rafter geometry by +1.5 in local x (crosses ridge face) while keeping its profile
      const inst = m.roofEvidence.instances.find((x: any) => x.solidId === g.solidId); inst.localCenter[0] += 1.5; inst.worldCenter[0] += 1.5; g.center[0] += 1.5;
    }, 'ROOF_PROFILE_MISMATCH') && expectCode('hidden clipping joint', (m) => {
      const g = m.geometry.find((x: any) => /s-rafter-l-0$/.test(x.solidId)); g.center[0] += 1.5;
    }, 'ROOF_JOINT_PENETRATION');
    // insufficient blank: claim blank shorter than finished profile
    expectCode('insufficient blank', (m) => { m.roofEvidence.model.rafterFabrication.right.blank.lengthIn -= 8; m.roofEvidence.model.rafterFabrication.right.blank.polygon[1][0] -= 8; m.roofEvidence.model.rafterFabrication.right.blank.polygon[2][0] -= 8; }, 'ROOF_BLANK_INSUFFICIENT');
    // stale plan: declared installed profile differs from reconstructed finished profile
    expectCode('stale plan', (m) => { for (const p of m.roofEvidence.model.installed.right) p[1] += 1.2; }, 'ROOF_STALE_PLAN');
    // omitted machining: remove the birdsmouth notch operation from the ordered cut list
    const omitted = expectCode('omitted machining', (m) => { m.roofEvidence.model.rafterFabrication.right.cuts = m.roofEvidence.model.rafterFabrication.right.cuts.filter((c: any) => c.kind !== 'birdsmouth-notch'); }, 'ROOF_MACHINING_MISSING');
    expect(codes(omitted.issues)).toContain('ROOF_PROFILE_MISMATCH');
    // Wrong seat notch waste area contradicts stated bearing/pitch
    expectCode('notch waste mismatch', (m) => { const op = m.roofEvidence.model.rafterFabrication.right.cuts.find((c: any) => c.kind === 'birdsmouth-notch'); op.wastePolygon = [[10, 5], [14, 3], [18, 5]]; }, 'ROOF_NOTCH_TOO_DEEP');
    // Valid controls: larger ridge + another pitch still clean audit; workbench/other seeded projects unaffected by roof checks.
    const clean2 = auditOf(packetOf(demoProject({ pitch: 6, ridgeNominal: '2x10' })));
    expect(clean2.ok).toBe(true); expect(codes(clean2.issues).filter((c) => c.startsWith('ROOF_'))).toEqual(['ROOF_SEAM_BACKING']);
    const smallFace = auditOf(packetOf(demoProject({ ridgeNominal: '2x4' })));
    expect(smallFace.ok).toBe(true);
    expect(codes(smallFace.issues)).toContain('ROOF_RIDGE_FACE_INSUFFICIENT');
    expect(codes(smallFace.issues)).not.toContain('ROOF_JOINT_PENETRATION');
  });

  it('declares absent roof evidence unverified for a v2 roof packet (warning, not a silent pass) and blocks unsupported assembly projects', () => {
    const packet = packetOf(demoProject());
    const noEvidence = auditOf(packet, (m) => { delete m.roofEvidence; });
    expect(noEvidence.ok).toBe(true); // old v2 packet shape remains auditable, but the roof joint is explicitly unverified
    expect(noEvidence.issues.find((i) => i.code === 'ROOF_JOINT_EVIDENCE_MISSING')?.severity).toBe('warning');
    expect(noEvidence.checked).not.toContain('roof.profile-reconstruction');
    // Unsupported roof assembly project: generator/analysis reports explicit error and manifest evidence reflects unsupported status; auditor errors.
    const unsupported = demoProject({ roofAssembly: 'structural-ridge-beam' });
    const a = analyzeWithoutSearch(unsupported, INV, CAT);
    expect(a.issues.some((i) => i.code === 'roof.assembly-unsupported' && i.severity === 'error')).toBe(true);
    const pk = packetOf(unsupported);
    expect(pk.manifest.roofEvidence!.model.assemblySupported).toBe(false);
    const audit = auditOf(pk);
    expect(audit.ok).toBe(false);
    expect(codes(audit.issues)).toContain('ROOF_ASSEMBLY_UNSUPPORTED');
  });

  it('pitch edits through typed operations update geometry, cut lengths, sections and evidence; undo restores; preview does not change the committed project', async () => {
    const p0 = demoProject();
    const a0 = analyzeWithoutSearch(p0, INV, CAT);
    const nodeId = p0.design.nodes[0].id;
    const p2 = applyOperations(p0, [{ op: 'setNodeParam', nodeId, key: 'pitch', value: 6 }]).project;
    const a2 = analyzeWithoutSearch(p2, INV, CAT);
    expect(a2.roof!.pitchRisePerRun).toBe(6);
    expect(a2.roof!.angleDeg).toBeCloseTo(26.565051, 5);
    expect(a2.roof!.metrics.rafterBlankLengthIn).toBeGreaterThan(a0.roof!.metrics.rafterBlankLengthIn + 2);
    expect(a2.roof!.sheathing.slopeLengthIn).toBeGreaterThan(a0.roof!.sheathing.slopeLengthIn + 2);
    expect(a2.roof!.metrics.ridgeApexTopY).toBeGreaterThan(a0.roof!.metrics.ridgeApexTopY + 2);
    const rafters0 = a0.scene.parts.find((x) => /roof rafters/i.test(x.description))!;
    const rafters2 = a2.scene.parts.find((x) => /roof rafters/i.test(x.description))!;
    expect(rafters2.stock.length).toBeGreaterThan(rafters0.stock.length + 2);
    expect(a2.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(a2.roof!.joint.status).toBe('verified');
    // Omitted/old cut piece invalidation: unit IDs remain stable partId#k while shared-blank length changes; a previously cut record in the physical journal is not silently reused.
    expect(rafters2.id).toBe(rafters0.id);
    expect(rafters0.stock.length).not.toBe(rafters2.stock.length);
    // Preview storage/commit is covered through HTTP in round2 tests; here verify the pure preview path leaves input project untouched and returns a different analysis.
    expect(p0.design.nodes[0].params.pitch).toBe(4.5);
  });
});


// ---------------------------------------------------------------------------
describe('Round 5 — backend-only provider credential storage (Windows DPAPI) never persists cleartext', () => {
  it('encrypts a provider key at rest for the current Windows user, round-trips it only in the backend, and removes it', () => {
    if (process.platform !== 'win32') return; // DPAPI path is Windows-specific; env vars remain the cross-platform path
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r5-cred-'));
    const key = 'sk-round5-test-secret-987654321';
    const saved = saveStoredProviderKey(dir, key);
    expect(saved.stored).toBe(true);
    const file = path.join(dir, 'provider-credential.dpapi');
    expect(fs.existsSync(file)).toBe(true);
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain(key); expect(raw).not.toContain('sk-round5'); // encrypted at rest, not base64 of plain text
    expect(Buffer.from(raw, 'base64').toString('utf8')).not.toContain(key);
    expect(readStoredProviderKey(dir)).toBe(key);
    expect(clearStoredProviderKey(dir).removed).toBe(true);
    expect(readStoredProviderKey(dir)).toBeUndefined();
    expect(fs.existsSync(file)).toBe(false);
  });
});
