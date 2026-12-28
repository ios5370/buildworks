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
import { findGuillotineArrangement, planSheetGuillotine, verifyGuillotinePlan } from '../src/engine/cutSequence';
import { buildReportMarkdown } from '../src/engine/reports';
import { Store } from '../src/server/store';
import { planShortCutRecovery, buildPhysicalLedger } from '../src/engine/physical';
import http from 'node:http';
import { runProviderAgent, providerStatus, testProviderConnection } from '../src/server/provider';
import { handleChatMessage } from '../src/server/chat';
import { parseLocalInstruction } from '../src/engine/localParser';
import { renderCutLabelsHtml, renderFloorLayoutTiledHtml, renderCutWorkflowHtml } from '../src/engine/printables';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const frozenDir = path.join(process.cwd(), 'tests', 'fixtures', 'frozen-round3');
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


// ---------------------------------------------------------------------------
describe('Round 4 — physical sheet cutting order (guillotine) separate from placement indices', () => {
  it('rejects an interlocked pinwheel that packs the sheet, explains why, and finds a verified full-straight-cut alternative', () => {
    // 6x6 sheet fully tiled by five rectangles in a pinwheel: no full-length straight line avoids piece interiors.
    const stock = { widthIn: 6, lengthIn: 6 };
    const pinwheel = [
      { itemId: 'A', partId: 'A', label: 'A 4x2 top', componentName: 'T', x: 0, y: 0, w: 4, h: 2, cutOps: ['crosscut'] as any },
      { itemId: 'B', partId: 'B', label: 'B 2x4 right', componentName: 'T', x: 4, y: 0, w: 2, h: 4, cutOps: ['crosscut'] as any },
      { itemId: 'C', partId: 'C', label: 'C 4x2 bottom', componentName: 'T', x: 2, y: 4, w: 4, h: 2, cutOps: ['crosscut'] as any },
      { itemId: 'D', partId: 'D', label: 'D 2x4 left', componentName: 'T', x: 0, y: 2, w: 2, h: 4, cutOps: ['crosscut'] as any },
      { itemId: 'E', partId: 'E', label: 'E 2x2 center', componentName: 'T', x: 2, y: 2, w: 2, h: 2, cutOps: ['crosscut'] as any },
    ];
    // Sanity: the pinwheel really tiles the sheet (packs without overlap / gaps).
    expect(pinwheel.reduce((sum, p) => sum + p.w * p.h, 0)).toBe(36);
    const bad = planSheetGuillotine(stock, pinwheel, 0);
    expect(bad.feasible).toBe(false);
    expect(bad.cuts).toEqual([]);
    expect(bad.reason).toMatch(/full-length straight cut.*interlocked|non-guillotine/i);
    expect(bad.blockingPieceIds?.sort()).toEqual(['A', 'B', 'C', 'D']); // the four outer pieces straddle every candidate edge-to-edge line; E is the centre
    expect(verifyGuillotinePlan(stock, pinwheel, bad).ok).toBe(false);

    // Same five rectangles, same 6x6 sheet, rotation allowed: a guillotine-cuttable alternative exists.
    const alt = findGuillotineArrangement(stock, pinwheel.map((p) => ({ ...p, canRotate: true })), 0);
    expect(alt).not.toBeNull();
    expect(alt!.plan.feasible).toBe(true);
    expect(alt!.placements).toHaveLength(5);
    expect(alt!.plan.cuts.length).toBeGreaterThan(0);
    expect(alt!.plan.source).toBe('alternative-layout');
    const replay = verifyGuillotinePlan(stock, alt!.placements, alt!.plan);
    expect(replay, replay.errors.join(' | ')).toEqual({ ok: true, errors: [] });
    // Every cut spans the remaining piece: its kerf band lies inside regionBefore and no piece crosses it.
    for (const c of alt!.plan.cuts) {
      const start = c.axis === 'vertical' ? 'x' : 'y';
      const size = c.axis === 'vertical' ? 'w' : 'h';
      expect(c.kerfIn).toBe(0);
      expect(c.cutStartIn).toBeGreaterThanOrEqual(c.regionBefore[start] - 1e-4);
      expect(c.cutStartIn).toBeLessThanOrEqual(c.regionBefore[start] + c.regionBefore[size] + 1e-4);
      expect(c.pieceIdsA.length + c.pieceIdsB.length).toBeGreaterThan(0);
    }
    // Kerf and grain: the same fixture with a real blade width and a grain-locked piece still respects orientation.
    const kerfAlt = findGuillotineArrangement({ widthIn: 48, lengthIn: 96 }, [
      { itemId: 'g1', partId: 'g1', label: 'Long grain panel', componentName: 'T', w: 24, h: 72, cutOps: ['none'], canRotate: false },
      { itemId: 'g2', partId: 'g2', label: 'Fixed shelf', componentName: 'T', w: 21.75, h: 31.25, cutOps: ['crosscut'], canRotate: true },
      { itemId: 'g3', partId: 'g3', label: 'Fixed shelf 2', componentName: 'T', w: 21.75, h: 31.25, cutOps: ['crosscut'], canRotate: true },
    ], 0.125);
    expect(kerfAlt).not.toBeNull();
    const g1 = kerfAlt!.placements.find((p) => p.itemId === 'g1')!;
    expect(g1.rotated).toBe(false); // grain-locked: never rotated
    expect(kerfAlt!.placements.every((p) => p.x >= -1e-6 && p.y >= -1e-6 && p.x + p.w <= 48 + 1e-6 && p.y + p.h <= 96 + 1e-6)).toBe(true);
    expect(verifyGuillotinePlan({ widthIn: 48, lengthIn: 96 }, kerfAlt!.placements, kerfAlt!.plan).ok).toBe(true);

    // Independent verifier rejects tampered plans: skipped cut, moved cut position, and removed trim.
    const feasible = alt!.placements; const goodPlan = alt!.plan;
    expect(verifyGuillotinePlan(stock, feasible, { ...goodPlan, cuts: goodPlan.cuts.slice(1) }).ok).toBe(false);
    const tampered = clone(goodPlan); tampered.cuts[0].cutStartIn += 0.4;
    expect(verifyGuillotinePlan(stock, feasible, tampered).ok).toBe(false);
    const swapped = clone(goodPlan); [swapped.cuts[0], swapped.cuts[1]] = [swapped.cuts[1], swapped.cuts[0]];
    expect(verifyGuillotinePlan(stock, feasible, swapped).ok).toBe(false);
  });

  it('derives physical cut sequences for real seeded sheets, adopts guillotine alternatives on the same stock, and keeps allocator counts', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const bins = a.inventory.sheetBins;
    expect(bins.length).toBeGreaterThan(0);
    for (const b of bins) {
      expect(b.cutPlan, b.label).toBeTruthy();
      expect(b.cutPlan!.stockWidthIn).toBeCloseTo(b.width, 4);
      expect(b.cutPlan!.stockLengthIn).toBeCloseTo(b.length, 4);
      expect(b.cutPlan!.kerfIn).toBeCloseTo(p.preferences.kerfIn, 6);
      if (b.cutPlan!.feasible) {
        const v = verifyGuillotinePlan({ widthIn: b.width, lengthIn: b.length }, b.placements, b.cutPlan!);
        expect(v, `${b.label}: ${v.errors.join(' | ')}`).toEqual({ ok: true, errors: [] });
      }
    }
    // Shed sheets: every sheet is cuttable, including multi-piece sheets with split + trim / factory edges.
    expect(bins.every((b) => b.cutPlan!.feasible)).toBe(true);
    const multi = bins.find((b) => b.placements.length >= 3)!;
    expect(multi.cutPlan!.splitCutCount).toBeGreaterThan(0);
    expect(multi.cutPlan!.trimCutCount).toBeGreaterThan(0);
    expect(Object.values(multi.cutPlan!.factoryEdges).some((e) => e.length > 0)).toBe(true);
    // A piece placed at the interior has no factory edges; one flush to a stock edge retains it.
    const allEdges = multi.cutPlan!.factoryEdges;
    expect(Object.keys(allEdges).sort()).toEqual(multi.placements.map((pl) => pl.itemId).sort());
    const exactFlush = multi.placements.find((pl) => pl.x <= 1e-6 && pl.y <= 1e-6)!;
    if (exactFlush) expect(allEdges[exactFlush.itemId].join(' ')).toMatch(/left edge.*front edge/);

    // Workbench: some allocator placements were interlocked; those with a same-sheet alternative are re-arranged
    // and marked as such, counts remain unchanged, and any genuinely unresolvable sheet is reported honestly.
    const wb = analyzeWithoutSearch(createProjectFromBlueprint({ blueprintId: 'workbench.modular' }), INV, CAT);
    const wbBins = wb.inventory.sheetBins;
    expect(wbBins.some((b) => b.cutPlan!.source === 'alternative-layout' && b.cutPlan!.feasible)).toBe(true);
    expect(wbBins.filter((b) => !b.cutPlan!.feasible).length).toBeLessThanOrEqual(1);
    for (const b of wbBins.filter((x) => x.cutPlan!.feasible)) {
      expect(verifyGuillotinePlan({ widthIn: b.width, lengthIn: b.length }, b.placements, b.cutPlan!).ok, b.label).toBe(true);
    }
    const blocked = wbBins.find((b) => !b.cutPlan!.feasible);
    if (blocked) { expect(blocked.cutPlan!.blockingPieceIds?.length).toBeGreaterThan(0); expect(blocked.cutPlan!.reason).toMatch(/interlocked|non-guillotine/i); }
    // Same units and stock counts as placement-only allocation would produce (no silent extra sheet).
    expect(wbBins.reduce((n, b) => n + b.placements.length, 0)).toBe(wb.scene.parts.filter((x) => x.stock.kind === 'sheet').reduce((n, x) => n + x.qty, 0));

    // Native manifest binds the plan and the independent auditor replays it. Workbench's one unresolvable sheet is a warning, not an error.
    const packet = nativePacket(createProjectFromBlueprint({ blueprintId: 'workbench.modular' }));
    expect(packet.manifest.sheetCutPlans!.length).toBe(wbBins.length);
    const audit = auditFabricationPacket(packet);
    expect(audit.ok).toBe(true); expect(audit.counts.errors).toBe(0);
    // Round 6: the former interlocked workbench sheet is resolved by cross-sheet reassignment; no blocked sheet warning remains.
  expect(wbBins.every((b) => b.cutPlan!.feasible)).toBe(true);
  const cross = wbBins.filter((b) => b.cutPlan!.crossSheet);
  expect(cross.length).toBeGreaterThan(0); expect(cross[0].cutPlan!.crossSheet!.movedItemId).toMatch(/#\d+$/); expect(cross[0].cutPlan!.crossSheet!.fromBinId).not.toBe(cross[0].cutPlan!.crossSheet!.toBinId);
  expect(codes(audit.issues)).not.toContain('CUT_SEQUENCE_NOT_GUILLOTINE');
    expect(audit.issues.filter((i) => i.code === 'CUT_SEQUENCE_NOT_GUILLOTINE').every((i) => i.severity === 'warning' && !!i.stockId)).toBe(true);
    expect(audit.checked).toContain('cuts.guillotine-sequence');
    // Tamper: drop a step from a feasible multi-cut sheet plan -> auditor replay fails with exact stock/unit scope.
    const multiPlan = packet.manifest.sheetCutPlans!.find((sp) => sp.plan.feasible && sp.plan.cuts.length >= 2)!;
    const tampered = runAudit(packet, (m) => { const sp = m.sheetCutPlans.find((x: any) => x.stockId === multiPlan.stockId); sp.plan.cuts.shift(); });
    expect(codes(tampered.issues)).toContain('CUT_SEQUENCE_INVALID');
    expect(tampered.issues.find((i) => i.code === 'CUT_SEQUENCE_INVALID')!.stockId).toBe(multiPlan.stockId);
    // Tamper: declare an infeasible interlocked plan feasible with no cuts -> error, not warning.
    const infeasibleSp = packet.manifest.sheetCutPlans!.find((sp) => !sp.plan.feasible);
    if (infeasibleSp) {
      const faked = runAudit(packet, (m) => { const sp = m.sheetCutPlans.find((x: any) => x.stockId === infeasibleSp.stockId); sp.plan.feasible = true; });
      expect(codes(faked.issues)).toContain('CUT_SEQUENCE_INVALID');
      expect(faked.ok).toBe(false);
    }
    // Exported report states the physical cut plan separately from cutOrder.
    const md = buildReportMarkdown(createProjectFromBlueprint({ blueprintId: 'workbench.modular' }), wb);
    expect(md).toContain('Physical sheet cutting order (full straight cuts / guillotine) - separate from allocator cutOrder');
    expect(md).toMatch(/sheet stock copies producible by full straight cuts/);
    expect(md).toMatch(/Fence \/ cut at \(in\)/);
  });
});


// ---------------------------------------------------------------------------
describe('Round 4 — measured short cut and cross-project offcut carry (survives restart)', () => {
  it('records a short cut in project A, salvages the offcut, consumes it exactly once in project B, and reflects consumption after restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r4-offcut-'));
    const dataDir = path.join(dir, 'data');
    const store = new Store(dir, { dataDir });
    const projA = store.state.projects.find((p) => p.blueprintId === 'shed.gable')!;
    const projB = store.forkProject(projA.id, { name: 'Second shed — offcut recipient' }).project;
    const projC = store.forkProject(projA.id, { name: 'Third shed — control' }).project;
    const inv = store.state.inventory; const cat = CAT;
    const analysisA = analyzeWithoutSearch(projA, inv, cat); const analysisB = analyzeWithoutSearch(projB, inv, cat); const analysisC = analyzeWithoutSearch(projC, inv, cat);
    const rafterA = analysisA.scene.parts.find((p) => /roof rafters/i.test(p.description))!;
    const rafterB = analysisB.scene.parts.find((p) => /roof rafters/i.test(p.description))!;
    const rafterC = analysisC.scene.parts.find((p) => /roof rafters/i.test(p.description))!;

    // Project A: an actual cut came out short (58 in instead of the required rafter length); some usable offcut remains.
    const shortA = store.appendJournal(projA.id, [{ kind: 'short', partId: rafterA.id, unitId: `${rafterA.id}#1`, actualLengthIn: 58, note: 'Rafter cut 58 in — short of the required length', payload: { material: 'lumber', nominal: '2x6', kind: 'linear' } }]).appended[0];
    const salvageA = store.appendJournal(projA.id, [{ kind: 'salvage', assetId: 'offcut-shed-rafter-70', actualLengthIn: 70, actualWidthIn: 1.5, note: 'Measured 70 in leftover rafter offcut from the short cut', payload: { material: 'lumber', nominal: '2x6', kind: 'linear', sourceEventId: shortA.id } }]).appended[0];
    expect(salvageA.assetId).toBe('offcut-shed-rafter-70');

    // Project A's own journal sees the short cut and its salvaged offcut available.
    const ledgerA0 = buildPhysicalLedger(projA, analysisA, inv, store.journalFor(projA.id), store.state.journal);
    expect(ledgerA0.shortUnits.map((u) => u.unitId)).toContain(`${rafterA.id}#1`);
    expect(ledgerA0.offcuts.find((a) => a.assetId === 'offcut-shed-rafter-70')).toMatchObject({ remainingQty: 1, originProjectId: projA.id, lengthIn: 70 });

    // Project B: an actual short cut of its own. Recovery planning in B sees A's carried offcut (once-only) as the recommended zero-cost option.
    const shortB = store.appendJournal(projB.id, [{ kind: 'short', partId: rafterB.id, unitId: `${rafterB.id}#1`, actualLengthIn: 59, note: 'Rafter cut short in second project', payload: { material: 'lumber', nominal: '2x6', kind: 'linear' } }]).appended[0];
    const planB = planShortCutRecovery(projB, analysisB, store.journalFor(projB.id), shortB.id, inv, cat, store.state.journal);
    const carried = planB.options.find((o) => o.id === 'offcut:offcut-shed-rafter-70');
    expect(carried, JSON.stringify(planB.options.map((o) => o.id))).toBeTruthy();
    expect(carried).toMatchObject({ kind: 'salvaged-offcut', assetId: 'offcut-shed-rafter-70', cost: 0, feasible: true });
    expect(carried!.label).toMatch(/carried from another project/i);
    expect(carried!.detail).toMatch(/salvaged in project/i);
    expect(planB.recommendedOptionId).toBe('offcut:offcut-shed-rafter-70');
    // A second project control (C) with its own short cut also sees the offcut before it is consumed.
    const shortC = store.appendJournal(projC.id, [{ kind: 'short', partId: rafterC.id, unitId: `${rafterC.id}#1`, actualLengthIn: 59, note: 'Control short cut', payload: { material: 'lumber', nominal: '2x6', kind: 'linear' } }]).appended[0];
    expect(planShortCutRecovery(projC, analysisC, store.journalFor(projC.id), shortC.id, inv, cat, store.state.journal).options.some((o) => o.assetId === 'offcut-shed-rafter-70')).toBe(true);

    // Accept the carried offcut in B as a physical recovery event referencing A's offcut asset.
    const recoverB = store.appendJournal(projB.id, [{ kind: 'recover', partId: rafterB.id, unitId: `${rafterB.id}#1`, assetId: 'offcut-shed-rafter-70', qty: 1, note: 'Recovered short rafter using carried offcut from first shed', payload: { shortEventId: shortB.id, optionKind: 'salvaged-offcut', assetId: 'offcut-shed-rafter-70' } }]).appended[0];

    // Consumption is global and once-only: A's ledger shows its salvaged offcut consumed by B's recover event.
    const ledgerA1 = buildPhysicalLedger(projA, analysisA, inv, store.journalFor(projA.id), store.state.journal);
    const used = ledgerA1.offcuts.find((a) => a.assetId === 'offcut-shed-rafter-70')!;
    expect(used.remainingQty).toBe(0); expect(used.consumedBy).toEqual([recoverB.id]);
    expect(ledgerA1.totals.offcutsAvailable).toBe(0);
    const ledgerB1 = buildPhysicalLedger(projB, analysisB, inv, store.journalFor(projB.id), store.state.journal);
    expect(ledgerB1.offcuts.find((a) => a.assetId === 'offcut-shed-rafter-70')!.remainingQty).toBe(0);
    // B cannot use it twice; C's recovery plan no longer offers the consumed offcut.
    const planB2 = planShortCutRecovery(projB, analysisB, store.journalFor(projB.id), shortB.id, inv, cat, store.state.journal);
    expect(planB2.alreadyRecovered).toBe(true);
    expect(planB2.options.some((o) => o.assetId === 'offcut-shed-rafter-70')).toBe(false);
    const planC1 = planShortCutRecovery(projC, analysisC, store.journalFor(projC.id), shortC.id, inv, cat, store.state.journal);
    expect(planC1.options.some((o) => o.assetId === 'offcut-shed-rafter-70')).toBe(false);
    // Same design revision/totals for project A remain untouched by the physical journal.
    expect(store.getProject(projA.id)!.revisionNumber).toBe(projA.revisionNumber);
    expect(store.getProject(projB.id)!.revisionNumber).toBe(projB.revisionNumber);

    // Restart the store from disk: the journal, cross-project origin and consumption survive; no duplicate reuse is offered.
    const reopened = new Store(dir, { dataDir });
    expect(reopened.journalFor(projB.id).some((e) => e.id === recoverB.id)).toBe(true);
    const ledgerA2 = buildPhysicalLedger(reopened.getProject(projA.id)!, analysisA, reopened.state.inventory, reopened.journalFor(projA.id), reopened.state.journal);
    const afterRestart = ledgerA2.offcuts.find((a) => a.assetId === 'offcut-shed-rafter-70')!;
    expect(afterRestart.remainingQty).toBe(0); expect(afterRestart.consumedBy).toEqual([recoverB.id]); expect(afterRestart.originProjectId).toBe(projA.id);
    const planC2 = planShortCutRecovery(reopened.getProject(projC.id)!, analysisC, reopened.journalFor(projC.id), shortC.id, reopened.state.inventory, CAT, reopened.state.journal);
    expect(planC2.options.some((o) => o.assetId === 'offcut-shed-rafter-70')).toBe(false);
    expect(planC2.options.some((o) => o.id.startsWith('offcut:'))).toBe(false);
    // The recovered short unit in B carries its physical recovery status after restart.
    const ledgerB2 = buildPhysicalLedger(reopened.getProject(projB.id)!, analysisB, reopened.state.inventory, reopened.journalFor(projB.id), reopened.state.journal);
    expect(ledgerB2.units.find((u) => u.unitId === `${rafterB.id}#1`)!.status).toBe('recovered');
  });
});


// ---------------------------------------------------------------------------
// LOCAL SIMULATED (MOCK) OPENAI-COMPATIBLE PROVIDER — this is NOT a live LLM test.
describe('Round 4 — LOCAL SIMULATED provider: in-app tool loop, malformed output, round limit, timeout, errors and no silent fallback', () => {
  async function withMockServer(handlers: Array<(body: any, res: http.ServerResponse) => void>, fn: (baseUrl: string, requests: any[]) => Promise<void>) {
    const requests: any[] = [];
    let index = 0;
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        let body: any = {}; try { body = JSON.parse(raw); } catch { /* keep empty */ }
        requests.push({ url: req.url, auth: req.headers.authorization, body });
        const h = handlers[Math.min(index, handlers.length - 1)]; index += 1;
        if (h) h(body, res); else { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'No mock handler configured.' } })); }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address(); const port = typeof addr === 'object' && addr ? addr.port : 0;
    const oldKey = process.env.BUILDWORKS_API_KEY;
    process.env.BUILDWORKS_API_KEY = 'mock-secret-key-not-live';
    try { await fn(`http://127.0.0.1:${port}/v1`, requests); }
    finally {
      if (oldKey === undefined) delete process.env.BUILDWORKS_API_KEY; else process.env.BUILDWORKS_API_KEY = oldKey;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
  const json = (res: http.ServerResponse, obj: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const toolCall = (id: string, name: string, args: string) => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: args } }] } }], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } });
  const finalMsg = (content: string) => ({ choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 } });

  it('drives the real in-app chat tool loop against a local mock: tool call -> typed operation committed -> final reply; usage/trace recorded; labelled simulated', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r4-mockprov-'));
    const store = new Store(dir, { dataDir: path.join(dir, 'data') });
    store.setProvider({ enabled: true, provider: 'openai-compatible', baseUrl: 'http://127.0.0.1:1/v1', model: 'mock-model-1' });
    const project = store.state.projects.find((p) => p.blueprintId === 'workbench.modular')!;
    const beforeRev = project.revisionNumber;
    await withMockServer([
      (body, res) => { expect(Array.isArray(body.tools) && body.tools.length >= 6).toBe(true); expect(body.model).toBe('mock-model-1'); json(res, toolCall('call_1', 'get_project_state', '{}')); },
      (_body, res) => json(res, toolCall('call_2', 'apply_operations', JSON.stringify({ operations: [{ op: 'setNotes', notes: 'Mock-provider round-trip note (simulated, not a live model).' }] }))),
      (_body, res) => json(res, finalMsg('Updated the project notes through the simulated provider tool loop.')),
    ], async (baseUrl, requests) => {
      store.setProvider({ baseUrl });
      const status = providerStatus(store.state.provider);
      expect(status).toMatchObject({ hasKey: true, keySource: 'BUILDWORKS_API_KEY', enabled: true });
      expect(JSON.stringify(status)).not.toContain('mock-secret-key-not-live'); // key value never exposed
      const res = await handleChatMessage(store, project.id, 'Please jot down that the mock provider test ran.');
      expect(res.mode).toBe('provider'); expect(res.changed).toBe(true);
      const updated = store.getProject(project.id)!;
      expect(updated.notes).toContain('Mock-provider round-trip note (simulated, not a live model).');
      expect(updated.revisionNumber).toBe(beforeRev + 1);
      expect(res.assistantMessage.content).toMatch(/simulated provider tool loop/);
      expect(res.assistantMessage.mode).toBe('provider');
      expect(res.assistantMessage.toolTrace?.map((t) => `${t.tool}:${t.ok}`)).toEqual(['get_project_state:true', 'apply_operations:true']);
      expect(requests).toHaveLength(3);
      expect(requests[0].url).toBe('/v1/chat/completions');
      expect(requests[0].auth).toBe('Bearer mock-secret-key-not-live');
      // Round 2 and 3 requests must carry the prior assistant tool call + tool result back to the provider.
      expect(requests[1].body.messages.some((m: any) => m.role === 'tool' && m.tool_call_id === 'call_1' && /digest|analysis|counts/i.test(m.content))).toBe(true);
      expect(requests[2].body.messages.some((m: any) => m.role === 'tool' && m.tool_call_id === 'call_2' && /changes/.test(m.content))).toBe(true);
    });
  });

  it('handles malformed tool arguments and non-JSON responses without crashing or committing, and does not silently fall back to the local parser', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r4-mockprov-bad-'));
    const store = new Store(dir, { dataDir: path.join(dir, 'data') });
    const project = store.state.projects.find((p) => p.blueprintId === 'workbench.modular')!;
    const beforeRev = project.revisionNumber;
    // 1) Malformed arguments are a protocol failure; record exact failed tool and discard staging rather than inventing empty arguments.
    await withMockServer([
      (_b, res) => json(res, toolCall('call_bad_args', 'apply_operations', '{not valid json')),
      (_b, res) => json(res, finalMsg('The tool call had invalid arguments, so nothing changed.')),
    ], async (baseUrl) => {
      store.setProvider({ enabled: true, provider: 'openai-compatible', baseUrl, model: 'mock-model-1' });
      const res = await handleChatMessage(store, project.id, 'Try an edit.');
      expect(res.mode).toBe('provider'); expect(res.changed).toBe(false);
      expect(store.getProject(project.id)!.revisionNumber).toBe(beforeRev);
      expect(res.assistantMessage.toolTrace?.[0]).toMatchObject({ tool: 'apply_operations', ok: false });
      expect(res.assistantMessage.content).toMatch(/malformed tool arguments; no staged edits committed/i);
      expect(res.assistantMessage.error).toBe(true);
    });
    // 2) Invalid JSON body / HTTP 500 -> explicit provider failure, NO silent local-parser fallback and no revision change.
    await withMockServer([
      (_b, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('this is not json'); },
    ], async (baseUrl) => {
      store.setProvider({ enabled: true, provider: 'openai-compatible', baseUrl, model: 'mock-model-1' });
      const res = await handleChatMessage(store, project.id, 'Change the budget.');
      expect(res.mode).toBe('provider'); expect(res.changed).toBe(false);
      expect(res.assistantMessage.error).toBe(true);
      expect(res.assistantMessage.content).toMatch(/Live provider request failed/);
      expect(res.assistantMessage.content).toMatch(/no silent fallback occurred/);
      expect(res.assistantMessage.content).toMatch(/Provider returned non-JSON response/);
      expect(store.getProject(project.id)!.revisionNumber).toBe(beforeRev);
    });
    // 3) HTTP 401 with a secret-like token in the body is masked and surfaced.
    await withMockServer([
      (_b, res) => json(res, { error: { message: 'Invalid key sk-live-secret-123456 rejected' } }, 401),
    ], async (baseUrl) => {
      store.setProvider({ enabled: true, provider: 'openai-compatible', baseUrl, model: 'mock-model-1' });
      const res = await handleChatMessage(store, project.id, 'Anything.');
      expect(res.mode).toBe('provider'); expect(res.changed).toBe(false);
      expect(res.assistantMessage.content).toMatch(/HTTP 401/);
      expect(res.assistantMessage.content).toMatch(/sk-\*\*\*/);
      expect(res.assistantMessage.content).not.toContain('sk-live-secret-123456');
      expect(JSON.stringify(store.state.chat)).not.toContain('sk-live-secret-123456');
    });
  });

  it('stops at the tool-call round limit, surfaces request timeout, and reports disabled/missing-key states without calling the network', async () => {
    // Round limit: every response asks for another tool call; maxRounds=2 stops with explicit error and trace of 2 calls.
    const cfg = { provider: 'openai-compatible' as const, baseUrl: '', model: 'mock-model-1', maxOutputTokens: 64, temperature: 0, enabled: true };
    await withMockServer([
      (_b, res) => json(res, toolCall('loop_1', 'get_project_state', '{}')),
      (_b, res) => json(res, toolCall('loop_2', 'run_analysis', '{}')),
    ], async (baseUrl, requests) => {
      const executed: string[] = [];
      const run = await runProviderAgent({ ...cfg, baseUrl }, 'system', 'user', async (name) => { executed.push(name); return { ok: true, result: { counts: { errors: 0, warnings: 0 } } }; }, { maxRounds: 2 });
      expect(run.ok).toBe(false); expect(run.rounds).toBe(2);
      expect(run.error).toMatch(/Tool-call round limit reached/);
      expect(run.content).toMatch(/round limit/);
      expect(run.trace.map((t) => t.tool)).toEqual(['get_project_state', 'run_analysis']);
      expect(executed).toEqual(['get_project_state', 'run_analysis']);
      expect(requests).toHaveLength(2);
      expect(run.usage).toMatchObject({ prompt_tokens: 20, completion_tokens: 8, total_tokens: 28 });
    });
    // Timeout: server delays beyond timeoutMs -> aborted quickly, explicit timeout error, no hang.
    await withMockServer([
      (_b, res) => { setTimeout(() => { try { json(res, finalMsg('too late')); } catch { /* closed */ } }, 400); },
    ], async (baseUrl) => {
      const started = Date.now();
      const run = await runProviderAgent({ ...cfg, baseUrl }, 'system', 'user', async () => ({ ok: true, result: {} }), { timeoutMs: 40, maxRounds: 1 });
      expect(run.ok).toBe(false); expect(run.error).toMatch(/Request timed out/);
      expect(Date.now() - started).toBeLessThan(350);
    });
    // Missing key: no network request, clear status; disabled: explicit error.
    const saved = process.env.BUILDWORKS_API_KEY; delete process.env.BUILDWORKS_API_KEY; delete process.env.DEEPSEEK_API_KEY; delete process.env.OPENAI_API_KEY;
    try {
      const st = providerStatus(cfg);
      expect(st.hasKey).toBe(false);
      const noKey = await runProviderAgent({ ...cfg, baseUrl: 'http://127.0.0.1:9/v1' }, 's', 'u', async () => ({ ok: true, result: {} }));
      expect(noKey.ok).toBe(false); expect(noKey.error).toMatch(/No provider API key detected/);
      const conn = await testProviderConnection({ ...cfg, baseUrl: 'http://127.0.0.1:9/v1' });
      expect(conn.ok).toBe(false); expect(conn.message).toMatch(/No provider API key detected/);
    } finally {
      if (saved !== undefined) process.env.BUILDWORKS_API_KEY = saved;
    }
    process.env.BUILDWORKS_API_KEY = 'mock-secret-key-not-live';
    try {
      const disabled = await runProviderAgent({ ...cfg, baseUrl: 'http://127.0.0.1:9/v1', enabled: false }, 's', 'u', async () => ({ ok: true, result: {} }));
      expect(disabled.ok).toBe(false); expect(disabled.error).toMatch(/disabled/);
    } finally {
      if (saved === undefined) delete process.env.BUILDWORKS_API_KEY; else process.env.BUILDWORKS_API_KEY = saved;
    }
  });
});


// ---------------------------------------------------------------------------
// UNSEEN GARAGE BRIEF through the real in-app tool path (local keyword parser: NO live provider configured).
describe('Round 4 — unseen rolling-workbench brief through the real chat/tool path, plus a held-back variation after development', () => {
  const PROMPT = 'I have a sloping garage floor, a short wall return and six mismatched lidded bins. Design a rolling workbench with a removable tool insert, a hinged wing on one side and a drawer behind a door on the other. Keep the finished height fixed. I have a circular saw and a drill. Show the simplest option and what I save borrowing a better saw. Can I remove the biggest bin with the car parked?';
  const VARIATION = 'I have a level garage floor and a short wall return, five mismatched lidded bins (about 20 x 14 x 10 in each). Build a rolling workbench with a removable tool insert and a drawer behind a door. Keep the finished height fixed at 46 in. I have a circular saw and a drill and may borrow a track saw. Can I remove the largest bin with the car parked?';

  it('captures the constraints, applies the closest supported fixture in a new project, and preserves every unsupported requirement as a visible open unknown', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r4-unseen-'));
    const store = new Store(dir, { dataDir: path.join(dir, 'data') });
    const countBefore = store.state.projects.length;
    const res = await handleChatMessage(store, store.state.activeProjectId, PROMPT);
    expect(res.mode).toBe('local-parser'); expect(res.changed).toBe(true);
    expect(store.state.projects.length).toBe(countBefore + 1);
    const p = res.project!;
    expect(p.blueprintId).toBe('garage.rolling-totes');
    expect(p.name).toBe('Rolling workbench for six lidded totes'); // template name, not the wrongly hard-coded shed name
    expect(p.revisionNumber).toBe(2);
    const node = p.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(node.params).toMatchObject({ bayLayout: 'TD', height: 36.5, width: 93, replaceableTop: true, casterType: '4.5in-owned', toteRows: 2, totesPerBay: 3, toteWidth: 24, toteDepth: 18, toteHeight: 15 });
    expect(p.tools.owned).toEqual(['circular-saw', 'drill-driver']);
    const fixed = p.constraints.find((c) => c.key === 'finished-height-fixed')!;
    expect(fixed).toMatchObject({ kind: 'hard', value: 36.5, unit: 'in', source: 'prompt' });
    const keys = p.unknowns.map((u) => u.key);
    for (const k of ['sloping-garage-floor', 'short-wall-return', 'mismatched-lidded-bins', 'removable-tool-insert', 'hinged-wing', 'drawer-behind-door', 'finished-height-value', 'biggest-bin-removal']) expect(keys, k).toContain(k);
    const content = res.assistantMessage.content;
    expect(content).toMatch(/OPEN UNKNOWNS/);
    expect(content).toMatch(/Finished height: held fixed at 36\.5 in because no number was supplied/);
    expect(content).toMatch(/6 lidded bins.*ONE uniform tote\/bin size per bay.*PLACEHOLDER/);
    expect(content).toMatch(/drawer concealed BEHIND a door is NOT generated/i);
    expect(content).toMatch(/removable tool insert or the hinged wing/i);
    expect(content).toMatch(/Sloping floor \/ short wall return.*open unknowns/);
    expect(content).toMatch(/Tools recorded as owned: circular saw \+ drill only/);
    expect(content).toMatch(/Borrowing a table saw or track saw adds in-house rip capability/);
    expect(content).toMatch(/No live rental price is assumed, so no dollar saving is invented/);
    expect(content).toMatch(/Can I remove the biggest bin with the car parked\?" - NOT ESTABLISHED/);
    // Analysis is real: fixed placeholder height creates a visible, specific tote-fit error (not hidden), and tool report shows the saw/rip gap.
    const a = res.analysis!;
    const toteErr = a.issues.find((i) => i.code === 'bay.tote-fit')!;
    expect(toteErr).toMatchObject({ severity: 'error' });
    expect(toteErr.message).toMatch(/cannot hold 3 across x 2 high totes of 24 x 18 x 15 in/);
    expect(a.issues.find((i) => i.code === 'structural.work-surface-deflection-warning')).toBeTruthy();
    const missingTools = a.toolReport.required.filter((t) => !t.owned).map((t) => t.toolId);
    expect(missingTools).toEqual(expect.arrayContaining(['table-saw', 'square', 'clamps', 'level', 'tape-measure']));
    expect(a.toolReport.outsourcedCuts.length).toBeGreaterThan(0);
    expect(a.issues.some((i) => i.code === 'tool.outsourced-cuts' || i.code === 'tool.missing-not-owned')).toBe(true);
    // Every sheet is cuttable by full straight cuts and stock is makeable at the chosen 93 in width (fits 96 in sheet length).
    expect(a.inventory.unmakeable).toEqual([]);
    expect(a.inventory.sheetBins.every((b) => b.cutPlan?.feasible)).toBe(true);
    // The original tool path did not modify source or create hardcoded prompt behaviour: this is labelled as the limited local parser.
    expect(content).toMatch(/limited keyword parser/);
  });

  it('handles a held-back variation after development: measured height/tools/bin count flow into the fixed-height constraint, fixture and reports', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r4-variation-'));
    const store = new Store(dir, { dataDir: path.join(dir, 'data') });
    const res = await handleChatMessage(store, store.state.activeProjectId, VARIATION);
    expect(res.changed).toBe(true); expect(res.mode).toBe('local-parser');
    const p = res.project!;
    expect(p.blueprintId).toBe('garage.rolling-totes');
    const node = p.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(node.params).toMatchObject({ bayLayout: 'TD', height: 46, width: 84, toteWidth: 20, toteDepth: 14, toteHeight: 10 });
    expect(p.constraints.find((c) => c.key === 'finished-height-fixed')!.value).toBe(46);
    expect(p.tools.owned).toEqual(['circular-saw', 'drill-driver']);
    const keys = p.unknowns.map((u) => u.key);
    expect(keys).toContain('mismatched-lidded-bins');
    expect(keys).toContain('removable-tool-insert');
    expect(keys).toContain('drawer-behind-door');
    expect(keys).toContain('biggest-bin-removal');
    expect(keys).not.toContain('sloping-garage-floor');
    expect(keys).not.toContain('finished-height-value'); // the variation supplied 46 in
    const binUnknown = p.unknowns.find((u) => u.key === 'mismatched-lidded-bins')!;
    expect(binUnknown.label).toMatch(/^5 mismatched lidded bins/);
    expect(binUnknown.resolution).toMatch(/20 x 14 x 10 in/);
    const content = res.assistantMessage.content;
    expect(content).toMatch(/held fixed at 46 in \(from your prompt\)/);
    expect(content).toMatch(/5 lidded bins/);
    expect(content).toMatch(/4 across|3 across x 2 high/);
    // At 46 in the placeholder 2-high tote bay fits; the held-back request changes the outcome rather than echoing a fixed reply.
    const a = res.analysis!;
    expect(a.issues.some((i) => i.code === 'bay.tote-fit' && i.severity === 'error')).toBe(false);
    expect(a.issues.find((i) => i.code === 'bay.tote-fit')!.message).toMatch(/fit in .* in clear interior/);
    expect(a.inventory.unmakeable).toEqual([]);
    expect(a.issues.find((i) => i.code === 'tool.missing-not-owned')).toBeTruthy();
    // Second run on the same project is an in-place revision (no duplicate project created).
    const before = store.state.projects.length;
    const again = await handleChatMessage(store, p.id, 'Set height to 47');
    expect(again.changed).toBe(true); expect(store.state.projects.length).toBe(before);
    // The fixed-height constraint is unchanged by a plain height edit and remains visible for the user to resolve.
    expect(store.getProject(p.id)!.constraints.find((c) => c.key === 'finished-height-fixed')!.value).toBe(46);
    expect(store.getProject(p.id)!.design.nodes.find((n) => n.type === 'workbench.modular')!.params.height).toBe(47);
  });
});


// ---------------------------------------------------------------------------
describe('Round 4 — printable cut labels, tiled floor-layout pages and phone cut workflow', () => {
  it('generates print/phone artifacts from the same revision analysis: labels for every cut unit, overlapping tiled pages, and a phone page with guillotine order + local-only ticks', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const unitCount = a.inventory.sheetBins.reduce((n, b) => n + b.placements.length, 0) + a.inventory.linearBins.reduce((n, b) => n + b.cuts.length, 0);
    expect(unitCount).toBe(91);

    const labels = renderCutLabelsHtml(p, a);
    expect(labels).toContain('Cut labels - ' + p.name.replace(/&/g, '&amp;'));
    expect(labels).toContain('DRAFT - not construction approval');
    expect((labels.match(/class="cut-label"/g) || []).length).toBe(unitCount);
    expect(labels).toContain('data-cut-label="P001-1"');
    expect(labels).toMatch(/factory edge/);
    expect(labels).toContain('@page{size:letter');
    expect(labels).toContain('window.print()');
    // Spot-check a known sheet piece: finished size, stock copy and stable unit ID are present.
    const firstSheetUnit = a.inventory.sheetBins[0].placements[0];
    expect(labels).toContain(`data-cut-unit="${firstSheetUnit.itemId}"`);
    expect(labels).toContain(firstSheetUnit.itemId);
    expect(labels).toContain(`${Number(firstSheetUnit.w.toFixed(3))} x ${Number(firstSheetUnit.h.toFixed(3))} in`);

    const tiled = renderFloorLayoutTiledHtml(p, a);
    const tileCount = (tiled.match(/class="tile"/g) || []).length;
    expect(tileCount).toBeGreaterThan(1); // a shed master layout spans multiple letter pages
    expect(tiled).toMatch(/data-tile-row="1" data-tile-col="1" data-tile-page="1"/);
    expect(tiled).toContain(`page 1 of ${tileCount}`);
    expect(tiled).toContain('viewBox="');
    expect(tiled).toContain('overlap up to 36 px');
    expect(tiled).toContain('DRAFT');
    expect(tiled).toContain('page-break-after:always');
    expect(tiled).toContain('data-format="buildworks-floor-layout-tiled"');
    expect(tiled).toContain('data-source-fingerprint="');
    // Same master drawing content: the single-page SVG remains available and complete.
    expect(tiled).toMatch(/full single-page view remains the master floor-layout\.svg/i);

    const phone = renderCutWorkflowHtml(p, a);
    expect(phone).toContain('<meta name="viewport"');
    expect(phone).toContain('Phone cut workflow');
    expect(phone).toContain('DRAFT');
    expect(phone).toContain('saved in THIS browser only');
    expect(phone).toContain('not the BuildWorks journal');
    expect((phone.match(/data-cut-unit="/g) || []).length).toBe(unitCount);
    // Physical guillotine order for sheet stocks is present and uses steps (not placement numbers) as saw order.
    const multiCutBin = a.inventory.sheetBins.find((b) => b.cutPlan?.feasible && b.cutPlan.cuts.length >= 2)!;
    expect(multiCutBin).toBeTruthy();
    expect(phone).toContain(`data-guillotine-step="1"`);
    const step1 = multiCutBin.cutPlan!.cuts[0];
    expect(phone).toContain(`#1 ${step1.kind === 'trim' ? 'Trim' : step1.axis === 'vertical' ? 'Rip' : 'Crosscut'} at ${step1.axis === 'vertical' ? 'x' : 'y'} = ${step1.cutStartIn.toFixed(3)} in`);
    expect(phone).toContain('localStorage.getItem(KEY)');
    expect(phone).toContain('verify blade kerf');
    // Workbench with a blocked interlocked sheet shows the honest NOT-producible warning in the phone page too.
    const wb = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const wa = analyzeWithoutSearch(wb, INV, CAT);
    const wbPhone = renderCutWorkflowHtml(wb, wa);
    if (wa.inventory.sheetBins.some((b) => !b.cutPlan?.feasible)) expect(wbPhone).toContain('NOT producible by full straight cuts as placed');
    else expect(wbPhone).toContain('Physical full-straight-cut order');
  });
});
