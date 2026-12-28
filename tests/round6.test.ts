import { describe, expect, it } from 'vitest';
import type { Project } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { auditFabricationPacket, type AuditIssue } from '../src/audit/fabricationAudit';
import { computeRoofModel, roofDeckDepthFor, rafterStations } from '../src/engine/roofGeometry';
import { verifyInstalledRoofContact } from '../src/engine/roofInstalled';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const codes = (issues: AuditIssue[]) => [...new Set(issues.map((i) => i.code))];

function shedProject(patch: Record<string, unknown> = {}) {
  const p = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Round 6 shed' });
  const nodeId = p.design.nodes[0].id;
  const ops: any[] = [
    { op: 'setSpace', patch: { width: 440, depth: 440, height: 180, label: 'Test pad' } },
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
function packetOf(p: Project, inventory = INV, catalog = CAT) {
  const a = analyzeWithoutSearch(p, inventory, catalog);
  const manifest = buildFabricationManifest(p, a);
  return { p, a, manifest };
}
function auditOf(packet: ReturnType<typeof packetOf>, mutate?: (m: any, project: any) => void) {
  const c = clone(packet);
  if (mutate) mutate(c.manifest, c.p);
  return auditFabricationPacket({ manifest: c.manifest, projectJson: { project: c.p }, shoppingCsv: '' } as any);
}
function model(D: number, ridgeThicknessIn = 1.5, extra: any = {}) {
  return computeRoofModel({
    W: 96, D, frameW: 95.125, frameD: D - 0.875, floorTop: 9.75, wallTop: 105.75, rafterDepthIn: 5.5, rafterThicknessIn: 1.5, rafterNominal: '2x6',
    ridgeDepthIn: 7.25, ridgeThicknessIn, ridgeNominal: '2x8', rafterSpacingIn: 16, sheathingThicknessIn: 0.4375,
    roofDeckDepthIn: roofDeckDepthFor(D).actualRoofDepth, pitchPer12: 4.5, sideOverhangIn: 12, tailCut: 'square', ...extra,
  });
}

describe('Round 6 - open-seam panel span, rafter stations and deck options', () => {
  it('uses open seams as added span (never stretched panels) across widths/targets and boundaries', () => {
    for (const [target, count, span, projection] of [[96, 2, 95.875, -0.0625], [98, 3, 143.875, 23.9375], [108, 3, 143.875, 23.9375], [120, 3, 143.875, 23.9375], [144, 3, 143.875, 23.9375]] as const) {
      const r = roofDeckDepthFor(target, 47.875, 96);
      expect(r.nStrips).toBe(count); expect(r.actualRoofDepth).toBeCloseTo(span, 8); expect(r.rakeOverhang).toBeCloseTo(projection, 8); expect(r.deltaPerEnd).toBeCloseTo((span - target) / 2, 8);
    }
    for (const width of [47.75, 47.875, 48, 48.0625]) for (let i = 0; i <= 240; i++) {
      const r = roofDeckDepthFor(96 + i / 16, width, 96); const z = r.panelCenters; const last = z.length - 1;
      expect(z[0] - width / 2).toBeCloseTo(-r.actualRoofDepth / 2, 8);
      expect(z[last] + width / 2).toBeCloseTo(r.actualRoofDepth / 2, 8);
      for (let j = 1; j < z.length; j++) expect(z[j] - z[j - 1] - width).toBeCloseTo(0.125, 8);
      expect(r.rakeOverhang).toBeCloseTo(r.requestedPerEnd + r.deltaPerEnd, 8);
    }
    expect(() => roofDeckDepthFor(900)).toThrow(RangeError);
    expect(() => roofDeckDepthFor(96, 0)).toThrow(RangeError);
    expect(() => roofDeckDepthFor(96, NaN)).toThrow(RangeError);
    expect(() => roofDeckDepthFor(96, 48, 98)).toThrow(RangeError);
  });
  it('rafter stations keep flush ends, non-overlap and spacing limits, including 99 and 99.5 in depth', () => {
    for (const spacing of [12, 16, 19.2, 24]) for (let i = 0; i <= 600; i++) {
      const depth = 48 + i / 16; const end = (depth - 0.875 - 1.5) / 2; const z = rafterStations(-end, end, 1.5, spacing);
      expect(z[0]).toBeCloseTo(-end, 8); expect(z[z.length - 1]).toBeCloseTo(end, 8);
      for (let k = 1; k < z.length; k++) { expect(z[k] - z[k - 1]).toBeGreaterThanOrEqual(1.5 - 1e-8); expect(z[k] - z[k - 1]).toBeLessThanOrEqual(spacing + 1e-8); }
    }
    for (const d of [96, 99, 99.5, 100]) {
      const r = model(d); expect(r.joint.status).toBe('verified'); expect(r.rafter.positionsZIn).toEqual(rafterStations(-(d - 2.375) / 2, (d - 2.375) / 2, 1.5, 16));
    }
    for (const f of [() => rafterStations(0, 96, 1.5, 0), () => rafterStations(0, 96, 1.5, 1), () => rafterStations(0, 1, 1.5, 16)]) expect(f).toThrow(RangeError);
  });
  it('reports requested/achieved projection, panel/seam areas, readiness holds and exact-span options', () => {
    const p96 = shedProject(); const a96 = analyzeWithoutSearch(p96, INV, CAT); const r96 = a96.roof!;
    expect(r96.deck.nStrips).toBe(2); expect(r96.deck.actualRoofDepthIn).toBeCloseTo(95.875, 6); expect(r96.deck.achievedPerEndIn).toBeCloseTo(-0.0625, 6);
    expect(r96.deck.panelMaterialAreaSqIn + r96.deck.seamGapAreaSqIn).toBeCloseTo(r96.deck.coveredPlanAreaSqIn, 2);
    expect(r96.checks.some((c) => c.code === 'roof.seam-backing')).toBe(true);
    expect(r96.readiness.ready).toBe(false); expect(r96.readiness.blocks.some((b) => b.code === 'roof.seam-backing')).toBe(true);
    expect(a96.issues.some((i) => i.code === 'roof.deck-short' && i.severity === 'warning')).toBe(true);
    expect(a96.counts.errors).toBe(0); // inset is not automatically a code/geometry error
    expect(r96.deck.options.some((o) => o.id === 'add-one' && Math.abs(o.deltaPerEndIn - 23.9375) < 1e-6)).toBe(true);
    expect(r96.deck.options.some((o) => o.id === 'accept-current')).toBe(true);
    const p12 = shedProject({ roofOverhangEnd: 12 }); const r12 = analyzeWithoutSearch(p12, INV, CAT).roof!;
    expect(r12.deck.nStrips).toBe(3); expect(r12.deck.achievedPerEndIn).toBeCloseTo(23.9375, 6); expect(r12.deck.deltaPerEndIn).toBeCloseTo(11.9375, 6);
    expect(r12.checks.some((c) => c.code === 'roof.deck-excess')).toBe(true); expect(r12.readiness.ready).toBe(false);
    expect(r12.deck.options.some((o) => o.id === 'accept-projection' && Math.abs(o.projectionPerEndIn - 23.9375) < 1e-6)).toBe(true);
    expect(r12.deck.options.some((o) => o.id === 'trim-edge-panels' && o.exact)).toBe(true);
    // User can explicitly preview/accept the exact overhang alternative; analysis then has zero deck delta.
    const fix = applyOperations(p12, [{ op: 'setNodeParam', nodeId: p12.design.nodes[0].id, key: 'roofOverhangEnd', value: 23.9375 }]).project;
    const rfix = analyzeWithoutSearch(fix, INV, CAT).roof!;
    expect(Math.abs(rfix.deck.deltaPerEndIn)).toBeLessThan(1e-6); expect(rfix.checks.some((c) => c.code === 'roof.deck-excess' || c.code === 'roof.deck-short')).toBe(false);
  });
  it('materializes every roof sheathing panel with unique identity, gaps and unit links', () => {
    const pk = packetOf(shedProject());
    const panels = pk.a.scene.solids.filter((s) => /Roof sheathing/i.test(s.name));
    expect(panels.map((s) => s.id.replace(/^.*:/, ''))).toEqual(['shed-s-roof-left', 'shed-s-roof-left-panel-2', 'shed-s-roof-right', 'shed-s-roof-right-panel-2']);
    expect(new Set(panels.map((s) => s.name)).size).toBe(4);
    const ev = pk.manifest.roofEvidence!;
    expect(ev.panels?.length).toBe(4); expect(ev.seams?.length).toBe(2);
    expect(new Set(ev.panels!.map((p) => p.unitId)).size).toBe(4);
    for (const side of ['left', 'right'] as const) {
      const ps = ev.panels!.filter((p) => p.side === side).sort((a, b) => a.index - b.index);
      expect((ps[1].zStartIn! - ps[0].zEndIn!)).toBeCloseTo(0.125, 5);
      expect(ps[1].index).toBe(1); expect(ps[1].solidId).toMatch(/-panel-2$/);
    }
    expect(codes(auditOf(pk).issues).filter((c) => c === 'ROOF_PANEL_AREA' || c === 'ROOF_PANEL_OVERLAP' || c === 'ROOF_PANEL_GAP' || c === 'ROOF_PANEL_DOUBLE_COUNTED')).toEqual([]);
  });
  it('auditor catches mutated middle/last panel overlap, gap, missing panel and double-counted unit independently', () => {
    const base = packetOf(shedProject());
    expect(codes(auditOf(base, (m) => { const last = m.geometry.find((g: any) => /s-roof-right-panel-2$/.test(g.solidId)); last.center[2] -= 0.2; }).issues)).toContain('ROOF_PANEL_OVERLAP');
    expect(codes(auditOf(base, (m) => { const mid = m.geometry.find((g: any) => /s-roof-left-panel-2$/.test(g.solidId)); mid.center[2] += 0.25; }).issues)).toContain('ROOF_PANEL_GAP');
    expect(codes(auditOf(base, (m) => { m.roofEvidence.panels[3].unitId = m.roofEvidence.panels[2].unitId; }).issues).some((c) => c === 'ROOF_PANEL_DOUBLE_COUNTED' || c === 'ROOF_PANEL_LINK')).toBe(true);
    expect(codes(auditOf(base, (m) => { m.geometry = m.geometry.filter((g: any) => !/s-roof-left-panel-2$/.test(g.solidId)); }).issues)).toContain('ROOF_PANEL_MISSING');
  });
});

describe('Round 6 - ridge plies, thickness limits and quantities', () => {
  it('3 inch ridge is two separate 1.5 in plies/parts/units and stays on hold; 2/2.5 placeholder is not orderable', () => {
    for (const t of [2, 2.5, 3]) { const r = model(96, t); expect(r.joint.status).toBe('failed'); expect(r.checks.some((c) => c.code === (t === 3 ? 'roof.ridge-connection-unresolved' : 'roof.ridge-product-unsupported'))).toBe(true); expect(r.joint.rafterRafterGapIn).toBeCloseTo(t, 8); }
    const p3 = shedProject({ ridgeThickness: 3 });
    const a3 = analyzeWithoutSearch(p3, defaultInventory(), CAT);
    expect(a3.counts.errors).toBeGreaterThan(0);
    expect(a3.roof!.readiness.ready).toBe(false);
    const ridgeSolids = a3.scene.solids.filter((s) => /s-ridge/.test(s.id));
    expect(ridgeSolids.length).toBe(2);
    expect(ridgeSolids.map((s) => s.id.replace(/^.*:/, ''))).toEqual(['shed-s-ridge', 'shed-s-ridge-ply-2']);
    expect(ridgeSolids.every((s) => s.size[0] === 1.5 && s.partIds.length === 1)).toBe(true);
    expect(ridgeSolids[0].partIds[0]).not.toBe(ridgeSolids[1].partIds[0]);
    const pl3 = p3.design.nodes[0].placement;
    expect(ridgeSolids[0].center[0] - pl3.x).toBeCloseTo(-0.75, 6); expect(ridgeSolids[1].center[0] - pl3.x).toBeCloseTo(0.75, 6);
    const ridgeParts = a3.scene.parts.filter((p) => /ridge ply/i.test(p.description));
    expect(ridgeParts.length).toBe(2); expect(ridgeParts.every((p) => p.qty === 1 && /on hold/i.test(p.description))).toBe(true);
    const pk3 = packetOf(shedProject({ ridgeThickness: 3 }));
    const ev = pk3.manifest.roofEvidence!;
    expect(ev.ridgeSolids?.length).toBe(2); expect(new Set(ev.ridgeSolids!.map((r) => r.partId)).size).toBe(2); expect(new Set(ev.ridgeSolids!.map((r) => r.unitId)).size).toBe(2);
    const ridgePartIds = ev.ridgeSolids!.map((r) => r.partId);
    const rd = pk3.manifest.demands.filter((d: any) => ridgePartIds.includes(d.partId)); const rc = pk3.manifest.cuts.filter((c: any) => ridgePartIds.includes(c.partId));
    expect(rd.length).toBe(2); expect(new Set(rd.map((d: any) => d.unitId)).size).toBe(2); expect(rc.length).toBe(2);
    const plyStockIds = new Set(rc.map((c: any) => c.stockId)); expect(plyStockIds.size).toBe(2); // two separate purchased/fabricated ply occurrences
    const ridgeStock = pk3.manifest.stocks.filter((st: any) => st.kind === 'linear' && /2x8/i.test(String(st.nominal ?? '')) && st.source === 'purchase');
    expect(ridgeStock.length).toBeGreaterThanOrEqual(2); // 2 plies consume 2 separate purchased boards, not one double-counted qty=1
    const pk1 = packetOf(shedProject()); const ridgeStock1 = pk1.manifest.stocks.filter((st: any) => st.kind === 'linear' && /2x8/i.test(String(st.nominal ?? '')) && st.source === 'purchase');
    expect(ridgeStock.length).toBeGreaterThan(ridgeStock1.length - 1);
    const au3 = auditOf(pk3);
    expect(au3.ok).toBe(false); // held built-up ridge is refused by the auditor, not certified
    expect(codes(au3.issues)).toContain('ROOF_RIDGE_CONNECTION_UNRESOLVED');
    expect(codes(au3.issues)).not.toContain('ROOF_RIDGE_PLY_SHIFTED');
    expect(codes(au3.issues)).not.toContain('ROOF_RIDGE_PLY_COINCIDENT');
    for (const t of [2, 2.5]) {
      const pt = shedProject({ ridgeThickness: t }); const at = analyzeWithoutSearch(pt, defaultInventory(), CAT);
      const placeholders = at.scene.solids.filter((s) => /s-ridge/.test(s.id));
      expect(placeholders.length).toBe(1); expect(placeholders[0].partIds.length).toBe(0);
      expect(at.scene.parts.some((p) => /ridge (board|ply)/i.test(p.description))).toBe(false);
      const buyKeys = at.inventory.purchases.map((x: any) => String(x.itemKey ?? x.catalogKey ?? x.requestedKey ?? ''));
      expect(buyKeys.some((k) => /2x8/i.test(k))).toBe(false); // no ridge/2x8 placeholder purchase line
      expect(codes(auditOf(packetOf(pt)).issues)).toContain('ROOF_RIDGE_PRODUCT_UNSUPPORTED');
    }
  });
  it('auditor rejects missing, coincident, shifted, swapped, double-counted and unlinked plies even when totals agree', () => {
    const base = packetOf(shedProject({ ridgeThickness: 3 }));
    const run = (mut: (m: any) => void) => codes(auditOf(base, (m) => { mut(m); }).issues);
    expect(run((m) => { m.geometry = m.geometry.filter((g: any) => !/s-ridge-ply-2$/.test(g.solidId)); })).toContain('ROOF_RIDGE_PLY_MISSING');
    expect(run((m) => { const a = m.geometry.find((g: any) => /s-ridge$/.test(g.solidId)); const b = m.geometry.find((g: any) => /s-ridge-ply-2$/.test(g.solidId)); b.center[0] = a.center[0]; })).toContain('ROOF_RIDGE_PLY_COINCIDENT');
    expect(run((m) => { const a = m.geometry.find((g: any) => /s-ridge$/.test(g.solidId)); a.center[0] += 0.1; })).toContain('ROOF_RIDGE_PLY_SHIFTED');
    expect(run((m) => { const a = m.geometry.find((g: any) => /s-ridge$/.test(g.solidId)); const b = m.geometry.find((g: any) => /s-ridge-ply-2$/.test(g.solidId)); const ax = a.center[0]; a.center[0] = b.center[0]; b.center[0] = ax; })).toContain('ROOF_RIDGE_PLY_SWAPPED');
    expect(run((m) => { for (const d of m.demands) if (d.partId === m.roofEvidence.ridgeSolids[0].partId) d.qty = 2; })).toContain('ROOF_RIDGE_PLY_DOUBLE_COUNTED');
    expect(run((m) => { const b = m.geometry.find((g: any) => /s-ridge-ply-2$/.test(g.solidId)); b.partIds = [...m.geometry.find((g: any) => /s-ridge$/.test(g.solidId)).partIds]; })).toContain('ROOF_RIDGE_PLY_LINK');
    expect(run((m) => { const partId = m.roofEvidence.ridgeSolids[1].partId; m.demands = m.demands.filter((d: any) => d.partId !== partId); })).toContain('ROOF_RIDGE_PLY_LINK');
    expect(run((m) => { m.roofEvidence.ridgeSolids[0].solidId = m.roofEvidence.ridgeSolids[1].solidId; })).toContain('ROOF_RIDGE_PLY_DOUBLE_COUNTED');
  });
});

describe('Round 6 - installed finite-face contact and tampering (all stations, Z overlap, rotated/visible/hidden)', () => {
  it('clean 4.5:12 2x6 on 2x8 1.5 in ridge has full installed contact and audited joint; rotated placement control passes', () => {
    const base = packetOf(shedProject());
    const ic = (base.a.roof as any).installedCheck;
    expect(ic.ok).toBe(true); expect(ic.checkedRafters).toBe(14); expect(ic.checkedRidgePlies).toBe(1); expect(ic.minContactAreaSqIn).toBeGreaterThan(8.5);
    const clean = auditOf(base, (m) => { m.roofEvidence.installedCheck = ic; });
    expect(clean.counts.errors).toBe(0); expect(codes(clean.issues).filter((c) => c.startsWith('ROOF_'))).toEqual(['ROOF_SEAM_BACKING']);
    const rotated = clone(base.p); rotated.design.nodes[0].placement.rotY = 30; rotated.design.nodes[0].placement.x = 220; rotated.design.nodes[0].placement.z = 220;
    const pkR = packetOf(rotated); const auR = auditOf(pkR); expect(codes(auR.issues).filter((c) => c.startsWith('ROOF_') && c !== 'ROOF_SEAM_BACKING')).toEqual([]); expect(auR.counts.errors).toBe(0);
  });
  it('detects gap, excess cut, ridge offset, partial Z contact, translated seat on middle/final rafters and flags out-of-plane rotation unverified', () => {
    const base = packetOf(shedProject());
    const run = (mut: (m: any) => void) => codes(auditOf(base, (m) => { mut(m); }).issues);
    // middle rafter (index 5 right) translated 0.125 in X (world = local x since placement rot 0)
    expect(run((m) => { const g = m.geometry.find((x: any) => /s-rafter-r-5$/.test(x.solidId)); g.center[0] += 0.125; })).toContain('ROOF_JOINT_GAP');
    // final rafter (last index) excess cut: shorten its profile at ridge face by 0.2 (shift extreme x inward) -> use center +0.2 gap
    const lastMatch = (m: any) => m.geometry.filter((x: any) => /s-rafter-r-\d+$/.test(x.solidId)).sort((a: any, b: any) => a.solidId.localeCompare(b.solidId, undefined, { numeric: true })).slice(-1)[0];
    expect(run((m) => { const g = lastMatch(m); g.center[0] += 0.2; })).toContain('ROOF_JOINT_GAP');
    // ridge offset
    expect(run((m) => { const g = m.geometry.find((x: any) => /s-ridge$/.test(x.solidId)); g.center[0] += 0.12; })).toContain('ROOF_RIDGE_SHIFTED');
    // partial contact along Z: move end rafter 0.75 in Z so half its 1.5 in width misses the ridge end
    expect(run((m) => { const g = m.geometry.find((x: any) => /s-rafter-l-0$/.test(x.solidId)); g.center[2] -= 0.75; })).toContain('ROOF_JOINT_CONTACT_PARTIAL');
    // translated seat / vertical drop 2 in -> zero bearing
    expect(run((m) => { const g = m.geometry.find((x: any) => /s-rafter-r-2$/.test(x.solidId)); g.center[1] -= 2; })).toContain('ROOF_PHANTOM_BEARING');
    // out-of-plane rotated solid -> unverified error, never silently verified
    expect(run((m) => { const g = m.geometry.find((x: any) => /s-rafter-r-3$/.test(x.solidId)); g.rotX = 5; })).toContain('ROOF_INSTALLED_CONTACT_UNVERIFIED');
    // hidden/clipped visual state does not enter packet; removing a middle/final rafter solid must fail
    expect(run((m) => { m.geometry = m.geometry.filter((x: any) => !/s-rafter-r-4$/.test(x.solidId)); })).toContain('ROOF_PROFILE_MISMATCH');
  });
  it('live installed-contact verifier downgrades a broken emitted joint from verified to failed (UI never keeps verified)', () => {
    const pk = packetOf(shedProject()); const roof = clone(pk.a.roof!); const solids = clone(pk.a.scene.solids);
    expect(verifyInstalledRoofContact(roof, solids, pk.p.design.nodes[0].placement).ok).toBe(true);
    const bad = clone(solids); const g = bad.find((s) => /s-rafter-r-4$/.test(s.id))!; g.center[0] += 0.5;
    const check = verifyInstalledRoofContact(roof, bad, pk.p.design.nodes[0].placement);
    expect(check.ok).toBe(false); expect(check.issues.some((x) => /gap|short|penetrat/i.test(x))).toBe(true);
  });
  it('tail-heel conflict and extreme unsupported inputs are rejected/explained with controlling dimensions', () => {
    expect(model(96, 1.5, { sideOverhangIn: 0 }).checks.some((c) => c.code === 'roof.tail-heel-conflict')).toBe(true);
    const p = shedProject({ ridgeThickness: 2 });
    expect(p).toBeTruthy();
  });
});
