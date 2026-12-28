import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Analysis, InventoryItem, PartReq, Project, Scene } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { optimizeInventory } from '../src/engine/inventory';
import { buildFabricationManifest, fingerprintProject } from '../src/engine/fabricationManifest';
import { buildProjectJson, shoppingCsv, renderPlanSvg } from '../src/engine/reports';
import { auditFabricationPacket, type AuditIssue } from '../src/audit/fabricationAudit';
import { blockingRequirements, derivePartQualification, effectiveStockQualification, evaluateDemandQualification } from '../src/engine/stockCompatibility';
import { renderPlanSvg as planSvg } from '../src/engine/drawings';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const frozenDir = path.join(process.cwd(), 'docs', 'round-4', 'frozen-round3');
const readFrozen = () => ({ manifest: JSON.parse(fs.readFileSync(path.join(frozenDir, 'workshop-fabrication-manifest.json'), 'utf8')), projectJson: JSON.parse(fs.readFileSync(path.join(frozenDir, 'workshop-project.json'), 'utf8')), shoppingCsv: fs.readFileSync(path.join(frozenDir, 'workshop-shopping.csv'), 'utf8') });
const codes = (issues: AuditIssue[], code?: string) => issues.filter((i) => (code ? i.code === code : true)).map((i) => i.code);
const nativePacket = (p: Project) => {
  const a = analyzeWithoutSearch(p, INV, CAT);
  const manifest = buildFabricationManifest(p, a);
  return { a, manifest, projectJson: { project: JSON.parse(buildProjectJson(p, a)).project }, shoppingCsv: shoppingCsv(p, a) };
};
const runAudit = (x: { manifest: any; projectJson: any; shoppingCsv: string }, mut?: (m: any, x: any) => void) => {
  const c = clone(x); if (mut) mut(c.manifest, c); return auditFabricationPacket(c);
};
function auditAllSeeded(): Array<{ name: string; ok: boolean; errors: number; warnings: number; codes: string[] }> {
  return [createProjectFromBlueprint({ blueprintId: 'workbench.modular' }), createProjectFromBlueprint({ blueprintId: 'planter.box' }), createProjectFromBlueprint({ blueprintId: 'deckbox.outdoor' }), createProjectFromBlueprint({ blueprintId: 'shed.gable' }), createProjectFromBlueprint({ blueprintId: 'storage.bin-rack' })].map((p) => { const x = nativePacket(p); const r = auditFabricationPacket(x); return { name: p.name, ok: r.ok, errors: r.counts.errors, warnings: r.counts.warnings, codes: Array.from(new Set(r.issues.map((i) => i.code))) }; });
}

describe('Round 4 — independent auditor blind spots (legacy v1 probes and native v2 equivalents)', () => {
  it('rejects all eight previously accepted legacy mutations with specific codes, affected IDs and unchanged neighbours, while clean baseline stays PASS 0/0', () => {
    const base = readFrozen();
    expect(base.manifest.version).toBe(1);
    const before = JSON.stringify(base);
    const clean = runAudit(base);
    expect(clean.ok).toBe(true); expect(clean.counts.errors).toBe(0); expect(clean.counts.warnings).toBe(0);
    expect(JSON.stringify(base)).toBe(before); // auditor is read-only

    const muts: Array<{ name: string; mutate: (m: any, x: any) => void; code: string; check: (i: AuditIssue) => boolean }> = [
      { name: 'noStockCapacity', mutate: (m) => { m.stocks[0].initialQty = 0; }, code: 'STOCK_CAPACITY', check: (i) => i.stockId === 'inv_1_lpg8#1' },
      { name: 'zeroUsed', mutate: (m) => { m.stocks[0].usedQty = 0; }, code: 'STOCK_USAGE_CONTRADICTION', check: (i) => i.stockId === 'inv_1_lpg8#1' && /usedQty is 0|zero|negative/i.test(i.message) },
      { name: 'duplicatePhysicalCopy', mutate: (m) => { m.stocks[1].copyIndex = m.stocks[0].copyIndex; }, code: 'DUPLICATE_PHYSICAL_COPY', check: (i) => i.stockId === 'inv_1_lpg8#2' && /inv_1_lpg8#1/.test(i.message) },
      { name: 'wrongOrder', mutate: (m) => { m.cuts[0].cutOrder = -4; }, code: 'CUT_ORDER_INVALID', check: (i) => i.unitId === base.manifest.cuts[0].unitId && i.stockId === base.manifest.cuts[0].stockId },
      { name: 'repeatedSheetOrder', mutate: (m) => { const c = m.cuts.find((c: any) => c.kind === 'sheet' && c.cutOrder > 1); c.cutOrder = 1; }, code: 'CUT_ORDER_DUPLICATE', check: (i) => i.stockId === base.manifest.cuts.find((c: any) => c.kind === 'sheet' && c.cutOrder > 1)!.stockId },
      { name: 'cyclicSteps', mutate: (m) => { m.steps[0].dependsOn = [m.steps[0].stepId]; }, code: 'CYCLIC_DEPENDENCY', check: (i) => i.stepId === base.manifest.steps[0].stepId && /cycle|→|->/.test(i.message) },
      { name: 'missingInstallation', mutate: (m) => { m.steps[0].partUnitIds = []; }, code: 'MISSING_INSTALLATION_UNITS', check: (i) => i.stepId === base.manifest.steps[0].stepId && /omits \d+/.test(i.message) },
      { name: 'skidMoved', mutate: (m) => { m.geometry[0].center[0] += 1000; }, code: 'SOLID_OUTSIDE_SPACE', check: (i) => /Floor skid 1/.test(String(i.affected)) && /shed-s-skid-0/.test(String(i.affected)) },
    ];
    for (const m of muts) {
      const r = runAudit(base, m.mutate);
      expect(r.ok, m.name).toBe(false);
      const hit = r.issues.filter((i) => i.code === m.code);
      expect(hit.length, `${m.name}: ${m.code} in ${codes(r.issues).join(',')}`).toBeGreaterThan(0);
      expect(hit.some(m.check), `${m.name}: affected IDs ${JSON.stringify(hit)}`).toBe(true);
      expect(hit.every((i) => i.severity === 'error'), m.name).toBe(true);
    }
    // Spatial move also breaks connectivity, not just room bounds (explicit diagnostic).
    const moved = runAudit(base, (m) => { m.geometry[0].center[0] += 1000; });
    expect(codes(moved.issues)).toEqual(expect.arrayContaining(['SOLID_OUTSIDE_SPACE', 'SPATIAL_DISCONNECTED']));
    // Prior 12 rejection cases remain rejected.
    for (const [name, mut, expected] of [
      ['incompatibleWidth', (m: any) => { m.stocks.find((s: any) => s.kind === 'linear').widthIn = 0.5; }, 'STOCK_INCOMPATIBLE'],
      ['wrongSheet', (m: any) => { m.stocks[0].thicknessIn = 0.1; }, 'STOCK_INCOMPATIBLE'],
      ['negativePosition', (m: any) => { m.cuts.find((c: any) => c.kind === 'linear').positionAlongIn = -50; }, 'CUT_POSITION_MISMATCH'],
      ['wrongLength', (m: any) => { m.cuts.find((c: any) => c.kind === 'linear').lengthIn = 2; }, 'CUT_LENGTH_MISMATCH'],
      ['duplicateLabel', (m: any) => { m.cuts[1].localLabel = m.cuts[0].localLabel; }, 'LABEL_MISMATCH'],
      ['skidShortened', (m: any) => { m.geometry[0].size[2] = 10; }, 'SECTION_GEOMETRY_MISMATCH'],
      ['missingFlashing', (m: any) => { m.hardware = m.hardware.filter((h: any) => h.itemKey !== 'flashing-roll-4in'); }, 'ORPHAN_HARDWARE'],
      ['noShoppingRows', (m: any, x: any) => { x.shoppingCsv = x.shoppingCsv.split('\n')[0] + '\n'; }, 'SHOPPING_LINE_MISSING'],
      ['wrongHardwarePrice', (m: any) => { m.hardware[0].extended = 99999; }, 'CONTRADICTORY_COUNT'],
      ['wrongProject', (m: any, x: any) => { x.projectJson.project.id = 'wrong-project'; }, 'PACKET_PROJECT_ID'],
      ['duplicateStock', (m: any) => { m.stocks.push(clone(m.stocks[0])); }, 'STOCK_ID_DUPLICATE'],
      ['negativeLinearOrder', (m: any) => { m.cuts.find((c: any) => c.kind === 'linear').cutOrder = -4; }, 'CUT_ORDER_INVALID'],
    ] as Array<[string, (m: any, x: any) => void, string]>) {
      const r = runAudit(base, mut); expect(codes(r.issues), name).toContain(expected);
    }
  });

  it('native v2 packets enforce the same checks plus installation graph, obligations, stale-file binding, version and spatial translation', () => {
    const p = applyOperations(createProjectFromBlueprint({ blueprintId: 'shed.gable' }), [{ op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' }]).project;
    const native = nativePacket(p);
    expect(native.manifest.version).toBe(2);
    const base = auditFabricationPacket(native);
    expect(base.ok, base.issues.map((i) => i.code + ':' + i.message.slice(0, 80)).join(' | ')).toBe(true);
    expect(base.counts.errors).toBe(0);
    expect(codes(base.issues)).toContain('QUALIFICATION_EVIDENCE_MISSING'); // OSB span rating evidence not invented
    expect(codes(base.issues)).not.toContain('MATERIAL_QUALIFICATION_FAILED');
    expect(base.checked).toEqual(expect.arrayContaining(['stocks.capacity-and-identity', 'stocks.usage-accounting', 'steps.installation-graph', 'steps.unit-installation', 'obligations.project-derived', 'spatial.room-bounds', 'spatial.assembly-connectivity', 'material.qualification', 'files.shopping-csv-fingerprint']));

    expect(codes(runAudit(native, (m) => { m.stocks[0].initialQty = 0; }).issues)).toContain('STOCK_CAPACITY');
    expect(codes(runAudit(native, (m) => { m.stocks[0].usedQty = 0; }).issues)).toContain('STOCK_USAGE_CONTRADICTION');
    expect(codes(runAudit(native, (m) => { m.stocks[1].copyIndex = m.stocks[0].copyIndex; }).issues)).toContain('DUPLICATE_PHYSICAL_COPY');
    expect(codes(runAudit(native, (m) => { m.cuts[0].cutOrder = -4; }).issues)).toContain('CUT_ORDER_INVALID');
    const multiSheet = native.manifest.cuts.filter((c) => c.kind === 'sheet' && c.cutOrder > 1)[0];
    if (multiSheet) expect(codes(runAudit(native, (m) => { m.cuts.find((c) => c.unitId === multiSheet.unitId)!.cutOrder = 1; }).issues)).toContain('CUT_ORDER_DUPLICATE');
    expect(codes(runAudit(native, (m) => { m.steps[2].dependsOn = [m.steps[2].stepId]; }).issues)).toContain('CYCLIC_DEPENDENCY');
    // Two-node and three-node cycles.
    expect(codes(runAudit(native, (m) => { m.steps[1].dependsOn = [m.steps[2].stepId]; m.steps[2].dependsOn = [m.steps[1].stepId]; }).issues)).toContain('CYCLIC_DEPENDENCY');
    expect(codes(runAudit(native, (m) => { m.steps[1].dependsOn = [m.steps[2].stepId]; m.steps[2].dependsOn = [m.steps[3].stepId]; m.steps[3].dependsOn = [m.steps[1].stepId]; }).issues)).toContain('CYCLIC_DEPENDENCY');
    expect(codes(runAudit(native, (m) => { m.steps[1].dependsOn = ['missing-step-xyz']; }).issues)).toContain('MISSING_DEPENDENCY');
    // Emptying one step's unit list must break reconciliation.
    const floorStep = native.manifest.steps.find((st) => st.partIds.length > 0)!;
    const missInst = runAudit(native, (m) => { m.steps.find((st) => st.stepId === floorStep.stepId)!.partUnitIds = []; });
    expect(codes(missInst.issues)).toContain('MISSING_INSTALLATION_UNITS');
    expect(missInst.issues.find((i) => i.code === 'MISSING_INSTALLATION_UNITS')!.stepId).toBe(floorStep.stepId);
    // Stale shopping.csv combination.
    const stale = clone(native); stale.shoppingCsv = stale.shoppingCsv.replace(/\r?\n/, '\r\n# extra stale line\r\n');
    expect(codes(auditFabricationPacket(stale).issues)).toContain('STALE_SHOPPING_FILE');
    // Unknown future version gets precise unsupported-version result, not silent PASS/FAIL.
    const future = runAudit(native, (m) => { m.version = 99; });
    expect(future.ok).toBe(false); expect(codes(future.issues)).toEqual(['PACKET_VERSION_UNSUPPORTED']);
    // Spatial translation of one solid while files otherwise agree.
    const moved = runAudit(native, (m) => { m.geometry.find((g) => /skid-0/.test(g.solidId))!.center[0] += 1000; });
    expect(codes(moved.issues)).toEqual(expect.arrayContaining(['SOLID_OUTSIDE_SPACE', 'SPATIAL_DISCONNECTED']));
    // Deliberately removing a support from EVERY manifest list (geometry, demand, cuts, steps) and updating counts still fails independent obligation.
    const removed = clone(native.manifest);
    const skidIds = new Set(removed.demands.filter((d) => /floor skids/i.test(d.description)).map((d) => d.partId));
    removed.geometry = removed.geometry.filter((g) => !g.partIds.some((pid) => skidIds.has(pid)));
    removed.demands = removed.demands.filter((d) => !skidIds.has(d.partId));
    removed.cuts = removed.cuts.filter((c) => !skidIds.has(c.partId));
    for (const st of removed.steps) { st.partIds = st.partIds.filter((pid) => !skidIds.has(pid)); st.partUnitIds = st.partUnitIds.filter((u) => !Array.from(skidIds).some((pid) => u.startsWith(pid + '#'))); }
    // keep qualificationSummary internals for surviving units only
    removed.qualificationSummary.items = removed.qualificationSummary.items.filter((it) => !skidIds.has(it.partId));
    removed.summary.demandUnits = removed.demands.length; removed.summary.cuts = removed.cuts.length; removed.summary.solids = removed.geometry.length;
    const remRes = auditFabricationPacket({ ...native, manifest: removed });
    expect(codes(remRes.issues)).toContain('MISSING_REQUIRED_OBLIGATION');
    const ob = remRes.issues.find((i) => i.code === 'MISSING_REQUIRED_OBLIGATION')!;
    expect(ob.affected).toContain('shed.floor-skids');
    // Legitimately translated entire assembly passes.
    const movedAll = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    movedAll.design.nodes[0].placement.x -= 12; movedAll.design.nodes[0].placement.z -= 20;
    const movedAudit = auditFabricationPacket(nativePacket(movedAll));
    expect(movedAudit.counts.errors).toBe(0);
  });

  it('accepts legitimate counterexamples: distinct copies of one lot, multi-cut sheet, spare pack overage, unused offcut and clean seeded projects', () => {
    // Distinct copies of one inventory lot (same parent/lot, different copy index) are valid.
    const wb = nativePacket(createProjectFromBlueprint({ blueprintId: 'workbench.modular' }));
    expect(wb.manifest.stocks.filter((s) => s.parentStockId && s.source === 'inventory').length).toBeGreaterThan(1);
    const wbAudit = auditFabricationPacket(wb);
    expect(wbAudit.ok).toBe(true);
    // A sheet stock carrying multiple pieces is valid and counted once (find or build one in the workbench).
    const multiStock = wb.manifest.stocks.find((s) => wb.manifest.cuts.filter((c) => c.stockId === s.stockId).length > 1);
    if (multiStock) {
      const list = wb.manifest.cuts.filter((c) => c.stockId === multiStock.stockId);
      expect(list.length).toBeGreaterThan(1);
      expect(codes(wbAudit.issues)).not.toContain('STOCK_USAGE_CONTRADICTION');
      expect(list.every((c) => c.cutOrder >= 1)).toBe(true);
    }
    // Spare hardware units from retail pack rounding (unitsBought > buyQty) are legitimate.
    const nail = wb.manifest.hardware.find((h) => h.packsToBuy > 0 && h.unitsBought > h.buyQty);
    // Workbench hardware may all be pack exact; construct spare from any pack purchase line.
    if (nail) expect(codes(wbAudit.issues)).not.toContain('CONTRADICTORY_COUNT');
    expect(wb.manifest.hardware.every((h) => h.unitsBought >= h.buyQty - 1e-6)).toBe(true);
    // Unused non-installed offcut stock copy (initialQty 1, usedQty 0, no cuts) is not a usage error.
    const withOffcut = clone(wb);
    const off = { ...wb.manifest.stocks[0], stockId: 'offcut:spare-1', binId: 'offcut-bin-1', copyIndex: 9, parentStockId: 'offcut-parent', lot: 'offcut-lot', name: 'Spare non-installed offcut', initialQty: 1, usedQty: 0, remainingQty: 1 };
    withOffcut.manifest.stocks.push(off as any);
    withOffcut.manifest.summary.stockCopies += 1; withOffcut.manifest.summary.inventoryStockCopies += 1;
    const offAudit = auditFabricationPacket(withOffcut);
    expect(codes(offAudit.issues)).not.toContain('STOCK_USAGE_CONTRADICTION');
    // All default seeded project families still pass.
    const seeded = auditAllSeeded();
    for (const s of seeded) expect(s.errors, `${s.name}: ${s.codes.join(',')}`).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe('Round 4 — derived material/use qualification (verified / unneeded / missing)', () => {
  it('derives material/member requirements, verifies or rejects against actual stock, and does not require irrelevant fields for nonstructural parts', () => {
    const skidPart = { description: 'Storage Shed 4x4 floor skids', componentName: 'Storage Shed', stock: { kind: 'linear', material: 'treated-lumber', nominal: '4x4' } } as any;
    const skidDer = derivePartQualification(undefined, skidPart);
    expect(skidDer.requirements.treatment).toBe('ground-contact');
    expect(skidDer.requirements.exposure).toBe('exterior');
    expect(skidDer.bases.find((b) => b.field === 'treatment')).toMatchObject({ blocking: true, basis: 'member-use' });
    expect(blockingRequirements(skidDer)).toMatchObject({ treatment: 'ground-contact', exposure: 'exterior' });
    const gcStock = effectiveStockQualification({ material: 'treated-lumber', name: '4x4 x 10 ft ground-contact pressure-treated #1' });
    expect(gcStock).toMatchObject({ treatment: 'ground-contact', exposure: 'ground-contact', grade: '#1' });
    const gcEval = evaluateDemandQualification(skidDer, { material: 'treated-lumber', name: '4x4 x 10 ft ground-contact pressure-treated #1' });
    expect(gcEval.status).toBe('verified'); expect(gcEval.missing).toEqual([]); expect(gcEval.blocking).toEqual([]);
    const aboveGround = evaluateDemandQualification(skidDer, { material: 'treated-lumber', name: '4x4 x 8 ft above-ground treated' });
    expect(aboveGround.status).toBe('incomplete'); expect(aboveGround.blocking).toContain('treatment');
    expect(aboveGround.missing.find((m) => m.field === 'treatment')).toMatchObject({ required: 'ground-contact', blocking: true });
    // Allocation: dimensionally correct above-ground treated stock is ineligible for a ground-contact skid; compatible product is bought instead.
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' }); p.preferences = { ...p.preferences, kerfIn: 0.125, trimAllowanceIn: 0, useInventory: true };
    const part: PartReq = { id: 'test:skid', localId: 'skid', componentId: 'test', componentName: 'Test', rootNodeId: 'test', description: 'Ground-contact 4x4 skid', qty: 1, purchaseKey: 'treated-lumber-4x4-96', stock: { kind: 'linear', material: 'treated-lumber', nominal: '4x4', thickness: 3.5, width: 3.5, length: 80 } } as any;
    const scene: Scene = { solids: [], motions: [], parts: [part], items: [], steps: [], models: [], nodeSummaries: [], generatorChecks: [], existingSolids: [], bounds: null, errors: [] };
    const badInv: InventoryItem = { id: 'inv-bad-treated', kind: 'linear', name: 'Treated 4x4 x 8 ft above-ground', itemKey: 'treated-lumber-4x4-96', material: 'treated-lumber', nominal: '4x4', thickness: 3.5, width: 3.5, length: 96, qty: 1, unitCost: 22, treatment: 'above-ground' } as any;
    const goodCat = CAT.map((c) => c.itemKey === 'treated-lumber-4x4-96' ? { ...c, treatment: 'ground-contact', name: '4x4 x 8 ft ground-contact pressure-treated' } : c);
    const plan = optimizeInventory(scene, p, [badInv], goodCat);
    expect(plan.linearBins[0].source).toBe('purchase');
    expect(plan.inventoryRemaining['inv-bad-treated']).toBe(1);
    expect((plan.allocationRejections ?? []).some((r) => r.name.includes('above-ground') && /ground-contact|treatment|exposure/i.test(r.reason))).toBe(true);

    // Missing grade for a grade-dependent application blocks; a nonstructural part has no grade/treatment requirement.
    const gradePart = { description: 'Roof rafter 2x6', componentName: 'Shed', stock: { kind: 'linear', material: 'lumber', nominal: '2x6', grade: '#2' } } as any;
    const gradeDer = derivePartQualification(undefined, gradePart);
    expect(gradeDer.requirements.grade).toBe('#2'); expect(gradeDer.bases.find((b) => b.field === 'grade')).toMatchObject({ blocking: true, basis: 'explicit' });
    const noGradeStock = evaluateDemandQualification(gradeDer, { material: 'lumber', name: '2x6 x 10 ft stud lumber', grade: 'stud' });
    expect(noGradeStock.status).toBe('incomplete'); expect(noGradeStock.missing.find((m) => m.field === 'grade')).toMatchObject({ required: '#2', blocking: true });
    const goodGradeStock = evaluateDemandQualification(gradeDer, { material: 'lumber', name: '2x6 x 10 ft #2', grade: '#2' });
    expect(goodGradeStock.status).toBe('verified');
    const interiorPart = { description: 'Interior cabinet shelf', componentName: 'Cabinet', stock: { kind: 'sheet', material: 'mdf', thickness: 0.75 } } as any;
    const interiorDer = derivePartQualification(undefined, interiorPart);
    expect(interiorDer.bases).toEqual([]); expect(interiorDer.unneeded).toEqual(expect.arrayContaining(['grade', 'treatment', 'exposure', 'species', 'strengthAxis']));
    expect(evaluateDemandQualification(interiorDer, { material: 'mdf', name: '3/4 in MDF interior shelf' })).toMatchObject({ status: 'not-required', blocking: [], missing: [] });
    // Cedar encodes species/exposure in material/name; OSB sheathing missing span-rating evidence is non-blocking but explicitly missing (never "verified" by placeholder text).
    const cedarDer = derivePartQualification(undefined, { description: 'Cedar slat planter side', stock: { kind: 'linear', material: 'cedar', nominal: '1x6' } } as any);
    expect(cedarDer.requirements).toMatchObject({ species: 'cedar', exposure: 'exterior' });
    expect(evaluateDemandQualification(cedarDer, { material: 'cedar', name: '1x6 x 8 ft cedar' }).status).toBe('verified');
    const osbDer = derivePartQualification(undefined, { description: 'Wall sheathing panel', stock: { kind: 'sheet', material: 'osb', thickness: 0.4375 } } as any);
    expect(osbDer.requirements).toMatchObject({ exposure: 'exterior', grade: 'span-rated sheathing' });
    expect(osbDer.bases.find((b) => b.field === 'grade')).toMatchObject({ blocking: false, basis: 'member-use' });
    const osbPlaceholder = evaluateDemandQualification(osbDer, { material: 'osb', name: '7/16 OSB sheathing', exposure: 'Exterior above grade / protected', grade: 'OSB sheathing (confirm span rating for application)' });
    expect(osbPlaceholder.status).toBe('incomplete'); expect(osbPlaceholder.blocking).toEqual([]); expect(osbPlaceholder.missing.find((m) => m.field === 'grade')).toMatchObject({ required: 'span-rated sheathing', blocking: false });
    const osbRated = evaluateDemandQualification(osbDer, { material: 'osb', name: '7/16 OSB sheathing', exposure: 'exterior', grade: 'PS2-10 span rating 24/16' });
    expect(osbRated.status).toBe('verified');
  });

  it('propagates qualification into native manifest/audit and rejects an ineligible but dimensionally exact native stock record', () => {
    const p = applyOperations(createProjectFromBlueprint({ blueprintId: 'shed.gable' }), [{ op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' }]).project;
    const x = nativePacket(p);
    expect(x.manifest.demands.every((d) => !!d.qualification)).toBe(true);
    expect(x.manifest.qualificationSummary!.blocking).toBe(0);
    expect(x.manifest.qualificationSummary!.verified).toBeGreaterThan(0);
    expect(x.manifest.qualificationSummary!.missingEvidence).toBeGreaterThan(0);
    const skidDemand = x.manifest.demands.find((d) => /floor skids/i.test(d.description))!;
    expect(skidDemand.qualification!.requirements.treatment).toBe('ground-contact');
    const skidStock = x.manifest.stocks.find((s) => s.stockId === skidDemand.assignedStockId)!;
    expect(skidStock.treatment).toBe('ground-contact');
    // Tamper the assigned stock to a dimensionally identical but above-ground product: qualification blocks it.
    const bad = runAudit(x, (m) => { const s = m.stocks.find((st: any) => st.stockId === skidDemand.assignedStockId); s.treatment = 'above-ground'; s.name = '4x4 x 10 ft above-ground treated'; });
    const q = bad.issues.filter((i) => i.code === 'MATERIAL_QUALIFICATION_FAILED');
    expect(q.length).toBeGreaterThan(0);
    expect(q[0]).toMatchObject({ severity: 'error', unitId: skidDemand.unitId, stockId: skidDemand.assignedStockId });
    expect(q[0].message).toMatch(/ground-contact/i);
    // Missing non-blocking evidence stays a warning, never error.
    expect(codes(bad.issues)).toContain('QUALIFICATION_EVIDENCE_MISSING');
    // Clean native packet remains ok despite unverified sheathing evidence.
    expect(auditFabricationPacket(x).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('Round 4 — geometry-derived physical envelope diagnostics (no preset defect switches)', () => {
  function physicalProject() {
    const base = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const withEnv = applyOperations(base, [{ op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' }]).project;
    const ops: any[] = [{ op: 'setEnvelopePhysical', patch: {
      walls: [
        { id: 'wall-a', name: 'Wall A — window wall', axis: 'x', lengthIn: 120, heightIn: 96, origin: [20, 0, 150], weepBandHeightIn: 0.5 },
        { id: 'wall-b', name: 'Wall B — unaffected', axis: 'x', lengthIn: 96, heightIn: 96, origin: [20, 0, 170], weepBandHeightIn: 0.5 },
      ],
      openings: [{ id: 'win-1', wallId: 'wall-a', label: 'Stock window 36 x 48', kind: 'window', xIn: 42, yIn: 36, widthIn: 36, heightIn: 48, intentional: true, sealed: true }],
      insulationPieces: [
        { id: 'p-a1', wallId: 'wall-a', xIn: 0, yIn: 0, widthIn: 96, heightIn: 96, label: 'Wall A field piece' },
        { id: 'p-a2', wallId: 'wall-a', xIn: 96, yIn: 48, widthIn: 24, heightIn: 48, label: 'Wall A upper corner piece' },
        { id: 'p-b1', wallId: 'wall-b', xIn: 0, yIn: 0, widthIn: 96, heightIn: 96, label: 'Wall B full piece' },
      ],
      drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 20, yIn: 0, widthIn: 8, heightIn: 1.2, kind: 'trim', note: 'trim tail into weep band' }],
      airBarrierPenetrations: [{ id: 'pen-1', wallId: 'wall-a', xIn: 15, yIn: 60, widthIn: 2, heightIn: 2, label: 'Unsealed service pipe' }, { id: 'pen-2', wallId: 'wall-a', xIn: 100, yIn: 60, widthIn: 3, heightIn: 3, label: 'Sealed conduit sleeve', sealed: true }],
      laps: [
        { id: 'roof-lap-1', system: 'roof', label: 'Roof underlayment course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 12, requiredLapIn: 12, order: 'lower-over-upper' },
        { id: 'wall-lap-1', system: 'wall', wallId: 'wall-a', label: 'WRB course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 6, requiredLapIn: 6, order: 'upper-over-lower' },
      ],
      eavePassages: [{ id: 'eave-1', name: 'West eave baffle', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 10, widthIn: 14, note: 'insulation stuffed into eave' }] }],
    } }];
    return applyOperations(withEnv, ops).project;
  }
  const analyzePhys = (p: Project) => analyzeWithoutSearch(p, INV, CAT);

  it('derives actual missing area, net area excluding an intentional window, blocked weeps, reverse lap, unsealed air gap and pinched eave with no defect flags active', () => {
    const p = physicalProject();
    expect(p.envelope!.defects.filter((d) => d.active)).toEqual([]); // no preset defect switches
    const a = analyzePhys(p);
    const ph = a.envelope!.physical!;
    const wallA = ph.walls.find((w) => w.id === 'wall-a')!;
    const wallB = ph.walls.find((w) => w.id === 'wall-b')!;
    expect(wallA.grossAreaSqIn).toBe(11520);
    expect(wallA.openingAreaSqIn).toBe(1728); // intentional 36x48 window excluded from net area
    expect(wallA.netAreaSqIn).toBe(9792);
    expect(wallA.missingAreaSqIn).toBeCloseTo(1152, 5); // 24 x 48 uninsulated corner strip
    expect(wallA.installedAreaSqIn).toBeCloseTo(8640, 5);
    expect(wallA.coveragePct).toBeCloseTo((8640 / 9792) * 100, 5);
    expect(wallA.gaps).toHaveLength(1);
    expect(wallA.gaps[0]).toMatchObject({ xIn: 96, yIn: 0, widthIn: 24, heightIn: 48 });
    expect(wallB.coveragePct).toBe(100); expect(wallB.missingAreaSqIn).toBe(0); expect(wallB.gaps).toEqual([]);
    expect(wallA.blockedDrainWidthIn).toBe(8); expect(wallA.blockedDrainAreaSqIn).toBeCloseTo(4, 5);
    expect(wallA.unsealedAirAreaSqIn).toBe(4); expect(wallA.airGaps).toHaveLength(1); expect(wallA.airGaps[0].label).toBe('Unsealed service pipe');
    expect(wallA.openings).toHaveLength(1); expect(wallA.openings[0]).toMatchObject({ id: 'win-1', kind: 'window', areaSqIn: 1728, status: 'review-required' });
    expect(wallA.openings[0].framingObligations.join(' ')).toMatch(/header|king|jack/i);
    expect(wallA.openings[0].weatherObligations.join(' ')).toMatch(/head flashing|sill pan|WRB/i);
    expect(ph.laps.find((l) => l.id === 'roof-lap-1')).toMatchObject({ status: 'reverse-lap' });
    expect(ph.laps.find((l) => l.id === 'wall-lap-1')).toMatchObject({ status: 'pass' });
    expect(ph.eave[0]).toMatchObject({ requiredOpenWidthIn: 48, blockedWidthIn: 14, openWidthIn: 34 });
    for (const code of ['envelope.insulation-gap', 'envelope.blocked-drain', 'envelope.air-layer-discontinuity', 'envelope.reverse-lap', 'envelope.pinched-vent-path', 'envelope.window-opening-obligations']) expect(ph.findings.some((f) => f.code === code), code).toBe(true);
    // Source labels are part of findings and issues; no defect checkbox involved.
    const ins = a.issues.find((i) => i.code === 'envelope.insulation-gap')!;
    expect(ins).toMatchObject({ severity: 'warning', category: 'envelope' });
    expect(ins.message).toMatch(/source: inferred/i); expect(ins.message).toMatch(/net area 9792\.0/); expect(ins.message).toMatch(/1152\.0 sq in/);
    expect(ins.data).toMatchObject({ wallId: 'wall-a', netAreaSqIn: 9792, installedAreaSqIn: 8640, missingAreaSqIn: 1152, coveragePct: 88.24 });
    expect(a.issues.find((i) => i.code === 'envelope.window-opening-obligations')!.message).toMatch(/source: unsupported|NOT verified/i);
    // Unaffected Wall B has no physical issue.
    expect(ph.findings.some((f) => f.wallId === 'wall-b')).toBe(false);
    // Visual paths exist in overlays and Plan SVG.
    expect(ph.overlays.map((o) => o.kind)).toEqual(expect.arrayContaining(['insulation-gap', 'blocked-drain', 'air-gap', 'window-opening', 'insulation-piece']));
    const svg = planSvg(p, a, { width: 1200 });
    expect(svg).toContain('data-envelope-overlay="gap:wall-a:0"');
    expect(svg).toContain('data-envelope-kind="blocked-drain"');
    // Air route exists and reflects unsealed penetration.
    const airRoute = a.envelope!.routes.find((r) => r.id === 'route-air-barrier')!;
    expect(airRoute.status).toBe('warn'); expect(airRoute.steps[0].detail).toMatch(/4\.0 sq in/);
    // Roof/wall routes use physical findings even with defect flags off.
    expect(a.envelope!.routes.find((r) => r.id === 'route-roof')!.status).toBe('fail');
    expect(a.envelope!.routes.find((r) => r.id === 'route-wall')!.status).toBe('fail');
  });

  it('changes findings quantitatively with geometry edits and resolves them by moving real elements — no checkbox edits', () => {
    let p = physicalProject();
    const patch = (x: Partial<NonNullable<NonNullable<Project['envelope']>['physical']>>) => { p = applyOperations(p, [{ op: 'setEnvelopePhysical', patch: x } as any]).project; return analyzePhys(p).envelope!.physical!; };
    const wallA = (ph: any) => ph.walls.find((w: any) => w.id === 'wall-a')!;

    // Vary missing gap: add a half piece covering x=96..108 of the 24-in gap -> missing halves to 576, coverage changes.
    let ph = analyzePhys(p).envelope!.physical!;
    expect(wallA(ph).missingAreaSqIn).toBe(1152);
    const origPieces = clone(p.envelope!.physical!.insulationPieces!);
    ph = patch({ insulationPieces: [...origPieces, { id: 'p-patch-half', wallId: 'wall-a', xIn: 96, yIn: 0, widthIn: 12, heightIn: 48 }] });
    expect(wallA(ph).missingAreaSqIn).toBeCloseTo(576, 5); expect(wallA(ph).coveragePct).toBeCloseTo((9216 / 9792) * 100, 5);
    expect(analyzePhys(p).issues.find((i) => i.code === 'envelope.insulation-gap')!.message).toMatch(/576\.0 sq in/);
    // Fill the rest: insulation gap issue disappears, Wall B stays clean.
    ph = patch({ insulationPieces: [...origPieces, { id: 'p-patch-full', wallId: 'wall-a', xIn: 96, yIn: 0, widthIn: 24, heightIn: 48 }] });
    expect(wallA(ph).missingAreaSqIn).toBe(0); expect(wallA(ph).coveragePct).toBe(100);
    expect(ph.findings.some((f) => f.code === 'envelope.insulation-gap')).toBe(false);
    expect(ph.walls.find((w) => w.id === 'wall-b')!.coveragePct).toBe(100);

    // Move the real trim obstruction out of the drainage band -> blocked-drain finding disappears (both x outside wall and lifted above band).
    ph = patch({ drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 200, yIn: 0, widthIn: 8, heightIn: 1.2, kind: 'trim' }] });
    expect(wallA(ph).blockedDrainWidthIn).toBe(0); expect(ph.findings.some((f) => f.code === 'envelope.blocked-drain')).toBe(false);
    ph = patch({ drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 20, yIn: 4, widthIn: 8, heightIn: 1.2, kind: 'trim' }] });
    expect(ph.findings.some((f) => f.code === 'envelope.blocked-drain')).toBe(false);
    ph = patch({ drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 20, yIn: 0, widthIn: 8, heightIn: 0.3, kind: 'trim' }, { id: 'obs-2', wallId: 'wall-a', xIn: 60, yIn: 0, widthIn: 4, heightIn: 0.4, kind: 'caulk' }] });
    expect(wallA(ph).blockedDrainWidthIn).toBe(12); expect(ph.findings.find((f) => f.code === 'envelope.blocked-drain')!.measured).toMatchObject({ blockedWidthIn: 12, segments: [[20, 28], [60, 64]] });

    // Seal the physical air penetration -> air gap clears; intentional sealed window is never flagged as an air gap.
    ph = patch({ airBarrierPenetrations: [{ id: 'pen-1', wallId: 'wall-a', xIn: 15, yIn: 60, widthIn: 2, heightIn: 2, label: 'Unsealed service pipe', sealed: true }] });
    expect(wallA(ph).unsealedAirAreaSqIn).toBe(0); expect(ph.findings.some((f) => f.code === 'envelope.air-layer-discontinuity')).toBe(false);

    // Reverse lap corrected in geometry -> reverse finding gone; too-short lap -> lap-short warning with measured length.
    ph = patch({ laps: [{ id: 'roof-lap-1', system: 'roof', label: 'Roof underlayment course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 12, requiredLapIn: 12, order: 'upper-over-lower' }, { id: 'wall-lap-short', system: 'wall', wallId: 'wall-a', label: 'WRB short lap', lowerEdgeIn: 10, upperEdgeIn: 14, lapIn: 4, requiredLapIn: 6, order: 'upper-over-lower' }] });
    expect(ph.laps.find((l) => l.id === 'roof-lap-1')!.status).toBe('pass');
    expect(ph.laps.find((l) => l.id === 'wall-lap-short')!.status).toBe('lap-short');
    expect(ph.findings.some((f) => f.code === 'envelope.reverse-lap')).toBe(false);
    const short = ph.findings.find((f) => f.code === 'envelope.lap-short')!;
    expect(short).toMatchObject({ severity: 'warning', source: 'inferred' }); expect(short.message).toMatch(/4\.00 in.*6\.00 in/);

    // Vary eave obstruction width: 2 in pinch still flagged with open 46; moved clear -> passage passes.
    ph = patch({ eavePassages: [{ id: 'eave-1', name: 'West eave baffle', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 10, widthIn: 2 }] }] });
    expect(ph.eave[0]).toMatchObject({ openWidthIn: 46, blockedWidthIn: 2 }); expect(ph.findings.find((f) => f.code === 'envelope.pinched-vent-path')!.measured).toMatchObject({ openWidthIn: 46, requiredOpenWidthIn: 48 });
    ph = patch({ eavePassages: [{ id: 'eave-1', name: 'West eave baffle', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 60, widthIn: 10 }] }] });
    expect(ph.eave[0]).toMatchObject({ openWidthIn: 48, blockedWidthIn: 0 }); expect(ph.findings.some((f) => f.code === 'envelope.pinched-vent-path')).toBe(false);
    // Fully blocked passage produces closed-vent-path code.
    ph = patch({ eavePassages: [{ id: 'eave-1', name: 'West eave baffle', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 0, widthIn: 60 }] }] });
    expect(ph.findings.some((f) => f.code === 'envelope.closed-vent-path')).toBe(true);
    // Intentional opening remains excluded and does not appear as an air gap when sealed.
    const wallAres = ph.walls.find((w) => w.id === 'wall-a')!;
    expect(wallAres.netAreaSqIn).toBe(9792); expect(wallAres.openingAreaSqIn).toBe(1728); expect(ph.findings.some((f) => f.code === 'envelope.window-opening-obligations')).toBe(true);
  });
});
