import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Analysis, ConnectionIntent, Project, Scene, Solid } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { analyzeProject } from '../src/engine/analyze';
import { applyOperations } from '../src/engine/operations';
import { evaluateConnections, CONNECTION_SOURCES } from '../src/engine/connections';
import { generateAlternatives, computePreview } from '../src/engine/alternatives';
import { evaluateBuildUp } from '../src/engine/buildUp';
import { renderDrawingsHtml, renderFloorBuildupSvg, renderConnectionsSvg, renderSectionCapsSvg } from '../src/engine/drawings';
import { buildReportMarkdown, shoppingCsv } from '../src/engine/reports';
import { appendPhysicalEvents, buildPhysicalLedger, planShortCutRecovery, acceptRecoveryOption, PhysicalJournalError, physicalSummary, type PhysicalEvent } from '../src/engine/physical';
import { sectionAtX, sectionAtY, sectionPathData, polyArea } from '../src/engine/sections';
import { evaluateScene } from '../src/engine/evaluate';
import { validateClearances } from '../src/engine/clearances';
import { answerProjectQuestion } from '../src/engine/qa';
import { Store } from '../src/server/store';
import { createApp } from '../src/server/index';
import { createExportBundle } from '../src/server/exports';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function connectionProject(intent: ConnectionIntent, catalog = CAT, inventory = INV): { project: Project; analysis: Analysis } {
  const project = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
  project.connections = [clone(intent)];
  const analysis = analyzeWithoutSearch(project, inventory, catalog);
  return { project, analysis };
}

function seedHangerIntent(): ConnectionIntent {
  return clone(createProjectFromBlueprint({ blueprintId: 'connection.joist-hanger' }).connections![0]);
}

function partNamed(analysis: Analysis, re: RegExp) {
  const p = analysis.scene.parts.find((x) => re.test(x.description) && !/gable|blank|roof/i.test(x.description)) ?? analysis.scene.parts.find((x) => re.test(x.description));
  if (!p) throw new Error(`Part not found: ${re}`);
  return p;
}

describe('Round 2 connections — exact schedules, refusal of unsafe substitutions, pack rounding', () => {
  it('verifies the seeded LUS26Z example with exact counts, observed-price labels and documented sources', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'connection.joist-hanger' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const ev = a.connections![0];
    expect(a.counts.errors).toBe(0);
    expect(ev.status).toBe('verified');
    expect(ev.scheduleId).toBe('lus26z-screws-double-ply');
    expect(ev.demandLb).toBeCloseTo(533.3, 1); // independently: (40 + 10) psf × 16/12 ft × 8 ft
    expect(ev.capacityLb).toBe(990); // conservative ESR-3096 #9 screw floor value
    expect(ev.utilizationPct).toBeCloseTo(53.9, 1);
    expect(ev.takeoff.find((t) => t.group === 'face')!.totalQty).toBe(48); // 12 hangers × 4
    expect(ev.takeoff.find((t) => t.group === 'joist')!.totalQty).toBe(48);
    const pk = Object.fromEntries(ev.packages.map((x) => [x.catalogKey, x]));
    expect(pk['simpson-lus26z-each']).toMatchObject({ unitsNeeded: 12, packs: 12, priceConfidence: 'observed', unknownPrice: false });
    expect(pk['simpson-lus26z-each'].extended).toBeCloseTo(12 * 1.07, 2);
    expect(pk['simpson-sd9112r100']).toMatchObject({ unitsNeeded: 48, packQty: 100, packs: 1, extended: 15.78 });
    expect(pk['simpson-sd9212r100']).toMatchObject({ unitsNeeded: 48, packQty: 100, packs: 1, extended: 21.58 });
    expect(a.totals.purchaseSubtotal).toBeCloseTo(50.2, 2);
    // Both retailer identities are preserved in the catalog source register (Lowe's offer is an observed snippet, not live).
    const lus = CAT.find((c) => c.itemKey === 'simpson-lus26z-each')!;
    expect(lus.productNumber).toBe('100375105');
    expect(lus.notes).toMatch(/1203779/);
    expect(lus.sourceUrl).toMatch(/homedepot\.com/);
    expect(CONNECTION_SOURCES.some((s) => s.url.includes('strongtie.com') && s.url.includes('lus'))).toBe(true);
    expect(CONNECTION_SOURCES.some((s) => s.url.includes('ESR-3096.pdf'))).toBe(true);
    expect(CONNECTION_SOURCES.some((s) => s.url.includes('1203779'))).toBe(true);
    // Simplified graphic and card exist.
    expect(renderConnectionsSvg(a)).toMatch(/SUPPORT \/ HEADER/);
    expect(renderConnectionsSvg(a)).toMatch(/Face\/header group/);
  });

  it('refuses a same-length generic screw, wrong diameter/length nail, swapped groups, mixed schedules and incompatible coating', () => {
    const base = seedHangerIntent();
    const cases: Array<{ name: string; mut: (i: ConnectionIntent) => void; check: RegExp }> = [
      { name: 'generic same-length screw', mut: (i) => { i.fasteners = { joist: { model: 'DeckPlus 2-1/2 in structural screw', kind: 'screw', lengthIn: 2.5, coating: 'SD mechanical galvanized' } }; }, check: /not the exact SD Connector screw/ },
      { name: 'wrong diameter nail', mut: (i) => { i.schedulePreference = 'nails'; i.fasteners = { face: { model: '10d-common', kind: 'nail', diameterIn: 0.131, lengthIn: 3, coating: 'HDG' } }; }, check: /diameter 0\.131 in/ },
      { name: 'wrong length nail in joist', mut: (i) => { i.schedulePreference = 'nails'; i.fasteners = { joist: { model: '10d-common', kind: 'nail', diameterIn: 0.148, lengthIn: 1.5, coating: 'HDG' } }; }, check: /length 1\.5 in/ },
      { name: 'swapped face/joist SD screw groups', mut: (i) => { i.fasteners = { face: { model: 'SD9212', kind: 'screw', lengthIn: 2.5, coating: 'SD mechanical galvanized' }, joist: { model: 'SD9112', kind: 'screw', lengthIn: 1.5, coating: 'SD mechanical galvanized' } }; }, check: /length 2\.5 in|length 1\.5 in/ },
      { name: 'mixed nail and screw schedule', mut: (i) => { i.fasteners = { mixed: true }; }, check: /Mixed nail\/screw/ },
      { name: 'electro-galvanized nail coating', mut: (i) => { i.schedulePreference = 'nails'; i.fasteners = { face: { model: '10d-common', kind: 'nail', diameterIn: 0.148, lengthIn: 3, coating: 'electro-galvanized' } }; }, check: /not hot-dip galvanized/ },
    ];
    for (const c of cases) {
      const intent = clone(base);
      c.mut(intent);
      const { analysis } = connectionProject(intent);
      const ev = analysis.connections![0];
      expect(ev.status, c.name).toBe('failed');
      expect(ev.checks.some((x) => x.status === 'failed' && c.check.test(x.detail)), c.name).toBe(true);
      expect(analysis.counts.errors, c.name).toBeGreaterThanOrEqual(1);
      expect(analysis.issues.some((i) => i.code === 'connection.schedule-failed' && i.severity === 'error'), c.name).toBe(true);
    }
  });

  it('rechecks a changed supporting member: single-ply nail schedule uses shorter face nails and 0.77 capacity; screws become unresolved', () => {
    const base = seedHangerIntent();
    const singleNails = clone(base);
    singleNails.schedulePreference = 'nails';
    singleNails.supportConfig = 'single-ply';
    singleNails.members.support.actualThicknessIn = 1.5;
    singleNails.members.support.plies = 1;
    let r = connectionProject(singleNails);
    let ev = r.analysis.connections![0];
    expect(ev.status).toBe('verified');
    expect(ev.scheduleId).toBe('lus26z-nails-single-ply');
    expect(ev.capacityLb).toBeCloseTo(865 * 0.77, 1); // 666.05 lb
    expect(ev.takeoff.find((t) => t.group === 'face')!.model).toBe('10d-0.148x1.5');
    expect(ev.takeoff.find((t) => t.group === 'joist')!.model).toBe('10d-common-0.148x3');
    // Same demand now uses 80% of the reduced capacity, still within it.
    expect(ev.utilizationPct).toBeCloseTo((533.3 / (865 * 0.77)) * 100, 0);
    // Over-demand fails at the reduced capacity.
    const heavy = clone(singleNails);
    heavy.demand = { floorLb: 700, source: 'User-entered 700 lb reaction' };
    ev = connectionProject(heavy).analysis.connections![0];
    expect(ev.status).toBe('failed');
    expect(ev.checks.find((x) => x.id === 'demand')!.detail).toMatch(/OVER/);
    // Screw schedule with single-ply support is explicitly unresolved, not inherited from the double-ply table.
    const singleScrews = clone(base);
    singleScrews.supportConfig = 'single-ply';
    singleScrews.members.support.actualThicknessIn = 1.5;
    singleScrews.members.support.plies = 1;
    ev = connectionProject(singleScrews).analysis.connections![0];
    expect(ev.status).toBe('unresolved');
    expect(ev.checks.find((x) => x.id === 'support-config')!.status).toBe('unresolved');
    // Coastal exposure leaves corrosion unresolved; one unresolved connector keeps the overall status unresolved.
    const coastal = clone(base);
    coastal.environment = 'coastal';
    ev = connectionProject(coastal).analysis.connections![0];
    expect(ev.status).toBe('unresolved');
    expect(ev.checks.find((x) => x.id === 'corrosion')!.status).toBe('unresolved');
  });

  it('rounds retail packs once at boundaries and counts inventory/kit contributions only once', () => {
    const base = seedHangerIntent();
    const at = (count: number, inv = INV, cat = CAT) => { const i = clone(base); i.geometry.carriedMemberEnds = count; return connectionProject(i, cat, inv).analysis; };
    const a25 = at(25);
    const p25 = Object.fromEntries(a25.connections![0].packages.map((x) => [x.catalogKey, x]));
    expect(p25['simpson-lus26z-each']).toMatchObject({ unitsNeeded: 25, packs: 25 });
    expect(p25['simpson-sd9112r100']).toMatchObject({ unitsNeeded: 100, packs: 1 });
    expect(p25['simpson-sd9212r100']).toMatchObject({ unitsNeeded: 100, packs: 1 });
    const a26 = at(26);
    const p26 = Object.fromEntries(a26.connections![0].packages.map((x) => [x.catalogKey, x]));
    expect(p26['simpson-sd9112r100']).toMatchObject({ unitsNeeded: 104, packs: 2, extended: 31.56 });
    expect(p26['simpson-sd9212r100']).toMatchObject({ unitsNeeded: 104, packs: 2, extended: 43.16 });
    // One extra connection adds 1 hanger + 2 boxes (one per screw type) and changes the cash total.
    expect(a26.totals.purchaseSubtotal - a25.totals.purchaseSubtotal).toBeCloseTo(1.07 + 15.78 + 21.58, 2);
    // Nails: both groups use the same 1 lb box; 25 connections = 200 nails -> ceil(200/65)=4 boxes (not 2+2 mismatch).
    const nails = clone(base); nails.geometry.carriedMemberEnds = 25; nails.schedulePreference = 'nails';
    const an = connectionProject(nails).analysis;
    const nailPkg = an.connections![0].packages.find((x) => x.catalogKey === 'simpson-n10d3hdg-65')!;
    expect(nailPkg.unitsNeeded).toBe(200);
    expect(nailPkg.packs).toBe(Math.ceil(200 / 65));
    expect(an.inventory.itemRequirements.find((x) => x.itemKey === 'simpson-n10d3hdg-65')!.qtyNeeded).toBe(200);
    // Add 30 loose joist screws to shop stock: stock is applied once; the pack shortfall and package count reflect the remainder.
    const inv2 = [...INV, { id: 'inv_sd9212', kind: 'item' as const, itemKey: 'simpson-sd9212r100', name: 'SD9212 shop stock', qty: 30, unit: 'screw', unitCost: 0.2 }];
    const a26Stock = at(26, inv2);
    const p26s = Object.fromEntries(a26Stock.connections![0].packages.map((x) => [x.catalogKey, x]));
    expect(p26s['simpson-sd9212r100'].packs).toBe(2); // public takeoff shows 104 needed -> 2 packs
    const req = a26Stock.inventory.itemRequirements.find((x) => x.itemKey === 'simpson-sd9212r100')!;
    expect(req.stockUsed).toBe(30);
    expect(req.buyQty).toBe(74);
    const line = a26Stock.inventory.purchases.find((x) => x.catalogKey === 'simpson-sd9212r100')!;
    expect(line.shortfall).toBe(74);
    expect(line.packsToBuy).toBe(1); // cart buys one 100-pack for the 74 shortfall; stock counted once
    expect(a26Stock.inventory.stockUsage.filter((u) => u.inventoryId === 'inv_sd9212')).toHaveLength(1);
    expect(a26Stock.inventory.stockUsage.find((u) => u.inventoryId === 'inv_sd9212')!.usedQty).toBe(30);
  });

  it('economic comparison never treats unknown price as free and changes with real price input', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'connection.joist-hanger' });
    let a = analyzeProject(p, INV, CAT);
    let alts = generateAlternatives(p, a, INV, CAT);
    const nailsAlt = alts.find((x) => x.id.includes('-nails'))!;
    expect(nailsAlt).toBeTruthy();
    expect(nailsAlt.comparison.errors).toBe(0);
    expect(nailsAlt.comparison.unknownPriceLines).toBeGreaterThanOrEqual(1);
    expect(nailsAlt.comparison.unknownDelta).toBe(true);
    expect(nailsAlt.comparison.checkoutComplete).toBe(false);
    // Negative known delta exists only because the unknown nail price is excluded; it must not be presented as a saving.
    expect(nailsAlt.comparison.knownDelta).toBeLessThan(0);
    expect(nailsAlt.comparison.unknownPriceLines).toBe(1);
    // Enter a real low nail price: now the nail option is genuinely cheaper and complete.
    const cheapNails = CAT.map((c) => c.itemKey === 'simpson-n10d3hdg-65' ? { ...c, price: 2.0, priceConfidence: 'estimate' as const } : c);
    a = analyzeWithoutSearch(p, INV, cheapNails);
    alts = generateAlternatives(p, a, INV, cheapNails);
    const cheapAlt = alts.find((x) => x.id.includes('-nails'))!;
    expect(cheapAlt.comparison.unknownPriceLines).toBe(0);
    expect(cheapAlt.comparison.checkoutComplete).toBe(true);
    expect(cheapAlt.comparison.knownDelta).toBeLessThan(0);
    // Raise the nail box price above the screw option: ranking loses on cost, not on unknown data.
    const dearNails = CAT.map((c) => c.itemKey === 'simpson-n10d3hdg-65' ? { ...c, price: 60, priceConfidence: 'estimate' as const } : c);
    a = analyzeWithoutSearch(p, INV, dearNails);
    alts = generateAlternatives(p, a, INV, dearNails);
    const dearAlt = alts.find((x) => x.id.includes('-nails'))!;
    expect(dearAlt.comparison.checkoutComplete).toBe(true);
    expect(dearAlt.comparison.knownDelta).toBeGreaterThan(0);
    // Why the cheaper option lost / won is explicit in the comparison and unchanged geometry.
    expect(dearAlt.tradeoffs.unchanged.join(' ')).toMatch(/Connection geometry/);
  });
});

describe('Round 2 floor buildup — arithmetic, locks, door, exterior datum, propagation', () => {
  it('reproduces the synthetic arithmetic fixture: +1/8 for plywood alone, +1/4 for both layers, 1/16 door interference', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    let a = analyzeWithoutSearch(p, INV, CAT);
    expect(a.buildUp!.baselineTotalIn).toBeCloseTo(1.625, 10);
    expect(a.buildUp!.totalIn).toBeCloseTo(1.875, 10);
    expect(a.buildUp!.deltaIn).toBeCloseTo(0.25, 10);
    expect(a.buildUp!.door.initialGapIn).toBeCloseTo(0.1875, 10);
    expect(a.buildUp!.door.gapAfterIn).toBeCloseTo(-0.0625, 10);
    expect(a.buildUp!.door.interferenceIn).toBeCloseTo(0.0625, 10);
    expect(a.buildUp!.finishedElevationStatus).toBe('failed');
    expect(a.buildUp!.exterior.status).toBe('verified');
    expect(a.buildUp!.exterior.deltaIn).toBe(0);
    expect(a.buildUp!.exterior.message).toMatch(/Do not shorten the panel/);
    expect(a.buildUp!.affected.perimeterTrimAround).toBe(false);
    // Plywood only (underlayment back at 1/8): total 1.75, rise 1/8, gap still +1/16 so no interference.
    const p1 = clone(p);
    p1.buildUp!.layers = p1.buildUp!.layers.map((l) => l.id === 'bu-underlay' ? { ...l, thicknessIn: 0.125 } : l);
    const b1 = evaluateBuildUp(p1)!;
    expect(b1.baselineTotalIn).toBeCloseTo(1.625, 10);
    expect(b1.totalIn).toBeCloseTo(1.75, 10);
    expect(b1.deltaIn).toBeCloseTo(0.125, 10);
    expect(b1.door.gapAfterIn).toBeCloseTo(0.0625, 10);
    expect(b1.door.interferenceIn).toBe(0);
    // Both layers (fixture): +1/4 and 1/16 interference. Totals are independently computed sums.
    expect(0.75 + 0.5 + 0.25 + 0.375).toBeCloseTo(1.875, 10);
    expect(1.875 - 1.625).toBeCloseTo(0.25, 10);
    expect(0.25 - 0.1875).toBeCloseTo(0.0625, 10);
  });

  it('locks behave honestly: fixed base + locked finished floor conflicts; unlock resolves; compressible carpet alone cannot be structure', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    let a = analyzeWithoutSearch(p, INV, CAT);
    expect(a.issues.some((i) => i.code === 'buildup.lock-conflict' && i.severity === 'error')).toBe(true);
    expect(a.buildUp!.conflicts.join(' ')).toMatch(/Base datum is fixed AND finished floor is locked/);
    // Unlock floor: lock conflict disappears, door interference remains.
    let r = applyOperations(p, [{ op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }]);
    a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.buildUp!.finishedElevationStatus).toBe('verified');
    expect(a.buildUp!.conflicts).toHaveLength(0);
    expect(a.issues.some((i) => i.code === 'buildup.lock-conflict')).toBe(false);
    expect(a.buildUp!.door.status).toBe('failed');
    // Boundary finish + unlock: 0 errors; exterior stays framing-referenced; door gap preserved at 3/16.
    r = applyOperations(p, [{ op: 'setBuildUpOpening', patch: { finishStopsAtBoundary: true } }, { op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }]);
    a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.counts.errors).toBe(0);
    expect(a.buildUp!.door.interferenceIn).toBe(0);
    expect(a.buildUp!.door.gapAfterIn).toBeCloseTo(0.1875, 10);
    expect(a.buildUp!.exterior.deltaIn).toBe(0);
    // Compressible-only support is an error.
    const p2 = clone(p);
    p2.buildUp!.layers = p2.buildUp!.layers.map((l) => ['bu-subfloor', 'bu-ply', 'bu-underlay'].includes(l.id) ? { ...l, thicknessIn: 0 } : l);
    a = analyzeWithoutSearch(p2, INV, CAT);
    expect(a.buildUp!.structuralSupportIn).toBe(0);
    expect(a.issues.some((i) => i.code === 'buildup.compressible-only-support' && i.severity === 'error')).toBe(true);
  });

  it('propagates catalog, field-measured and store-substitution thickness edits to geometry math, quantities, pricing, report and drawings', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    const r = applyOperations(p, [
      { op: 'setBuildUpLayerThickness', layerId: 'bu-ply', thicknessIn: 0.5, source: 'field', evidence: 'measured 0.500 in with calipers' },
      { op: 'setBuildUpLayerThickness', layerId: 'bu-underlay', thicknessIn: 0.25, source: 'catalog', evidence: 'catalog 1/4 in underlayment' },
      { op: 'setBuildUpLayerThickness', layerId: 'bu-carpet', thicknessIn: 0.375, source: 'store-substitution', evidence: 'store sample 3/8 in carpet, installed thickness still assumed' },
    ]);
    const a = analyzeWithoutSearch(r.project, INV, CAT);
    const b = a.buildUp!;
    expect(b.layers.find((l) => l.id === 'bu-ply')!.source).toBe('field');
    expect(b.layers.find((l) => l.id === 'bu-underlay')!.source).toBe('catalog');
    expect(b.layers.find((l) => l.id === 'bu-carpet')!.source).toBe('store-substitution');
    // Quantities/pricing: added floor layers trigger a fastener allowance and, with boundary finish, a transition strip.
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'floor-patch-screws-1lb' && x.packsToBuy === 1)).toBe(true);
    const boundary = applyOperations(r.project, [{ op: 'setBuildUpOpening', patch: { finishStopsAtBoundary: true } }, { op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }]);
    const ab = analyzeWithoutSearch(boundary.project, INV, CAT);
    const strip = ab.inventory.purchases.find((x) => x.catalogKey === 'finish-transition-strip');
    expect(strip).toBeTruthy();
    expect(strip!.packsToBuy).toBe(1);
    expect(strip!.extended).toBeCloseTo(18.98, 2);
    expect(ab.counts.errors).toBe(0);
    // Report carries all three evidence sources, the layer arithmetic, the NO answer and both alternatives.
    const rep = buildReportMarkdown(boundary.project, ab);
    expect(rep).toMatch(/Floor \/ finish buildup, locks and opening clearance/);
    expect(rep).toMatch(/field — measured 0\.500 in/);
    expect(rep).toMatch(/store-substitution — store sample/);
    expect(rep).toMatch(/trim all the way around = \*\*NO\*\*/);
    expect(rep).toMatch(/Stop finish at the .* boundary|Trim or raise/);
    expect(rep).toMatch(/carpet|Carpet suitability is unresolved/);
    expect(rep).toMatch(/Exterior sheathing stays referenced to framing/);
    expect(rep).toMatch(/finish-transition-strip|transition \/ threshold reducer/);
    // Drawings/print include before/after sections, signed dimensions, reference lines and the localized fix.
    const html = renderDrawingsHtml(boundary.project, ab);
    expect(html).toMatch(/Floor \/ finish buildup section/);
    expect(html).toMatch(/BEFORE — baseline 1\.625 in/);
    expect(html).toMatch(/AFTER — current 1\.875 in/);
    expect(html).toMatch(/base framing datum 0\.000/);
    expect(html).toMatch(/\+0\.2500/);
    expect(html).toMatch(/finish stops at opening/);
    expect(html).toMatch(/locked target 1\.6250/);
    expect(renderFloorBuildupSvg(boundary.project, ab)).toMatch(/finish stops at opening/);
    expect(renderFloorBuildupSvg(p, analyzeWithoutSearch(p, INV, CAT))).toMatch(/interference 0\.0625 in/);
    // shopping.csv includes both purchase and stock-covered rows and reconciles priced subtotal.
    const csv = shoppingCsv(boundary.project, ab);
    expect(csv).toMatch(/finish-transition-strip/);
    expect(csv).toMatch(/floor-patch-screws-1lb/);
    expect(csv).toMatch(/sourcing/);
    expect(ab.inventory.purchases.find((x) => x.catalogKey === 'finish-transition-strip')!.unitPrice).not.toBeNull();
  });

  it('changes door/exterior reference behavior with explicit alternatives and preserves the unresolved moisture decision', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    let r = applyOperations(p, [{ op: 'setBuildUpOpening', patch: { doorBottomFixed: false } }, { op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }]);
    let a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.buildUp!.door.status).toBe('verified');
    expect(a.buildUp!.door.interferenceIn).toBe(0);
    expect(a.buildUp!.door.trimHeightNeededIn).toBeCloseTo(0.25, 10);
    expect(a.counts.errors).toBe(0);
    expect(a.buildUp!.door.moistureSuitability).toMatch(/UNRESOLVED/);
    expect(a.issues.some((i) => i.code === 'buildup.finish-suitability' && i.severity === 'warning')).toBe(true);
    // Switching exterior panel reference to finished floor makes the 1/4 in height trim explicit, not silent.
    r = applyOperations(r.project, [{ op: 'setBuildUpExterior', patch: { panelReference: 'finished-floor' } }]);
    a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.buildUp!.exterior.status).toBe('unresolved');
    expect(a.buildUp!.exterior.deltaIn).toBeCloseTo(0.25, 10);
    expect(a.buildUp!.exterior.requiredTrimIn).toBeCloseTo(0.25, 10);
    expect(a.buildUp!.exterior.message).toMatch(/height trim/);
    expect(a.issues.some((i) => i.code === 'buildup.exterior-panel-trim')).toBe(true);
    // Deep alternatives preview resolves both the lock and door without committing.
    const p0 = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    const a0 = analyzeProject(p0, INV, CAT);
    const beforeRev = p0.revisionNumber;
    const alts = generateAlternatives(p0, a0, INV, CAT);
    const combo = alts.find((x) => x.id === 'buildup-boundary-unlock')!;
    expect(combo).toBeTruthy();
    expect(combo.comparison.errors).toBe(0);
    expect(combo.analysis.buildUp!.door.interferenceIn).toBe(0);
    expect(combo.analysis.buildUp!.finishedElevationStatus).toBe('verified');
    expect(combo.analysis.inventory.purchases.some((x) => x.catalogKey === 'finish-transition-strip')).toBe(true);
    expect(combo.comparison.knownDelta).toBeGreaterThan(0);
    // Thinner-layer alternative holds the floor lock and is error-free.
    const thin = alts.find((x) => x.id === 'buildup-thin-layer')!;
    expect(thin.comparison.errors).toBe(0);
    expect(thin.analysis.buildUp!.totalIn).toBeCloseTo(1.625, 10);
    // Previews did not mutate the source project or make revisions.
    expect(p0.revisionNumber).toBe(beforeRev);
    expect(p0.buildUp!.opening.finishStopsAtBoundary).toBe(false);
    expect(p0.buildUp!.layers.find((l) => l.id === 'bu-ply')!.thicknessIn).toBe(0.5);
  });
});

describe('Round 2 physical journal — append-only, idempotent, cut-short recovery, offcut conservation', () => {
  it('records a short cut, ignores duplicate import, consumes a salvaged offcut once, and reports minimum extra purchase', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const emptyInv: typeof INV = [];
    const a = analyzeWithoutSearch(p, emptyInv, CAT);
    const rafters = a.scene.parts.find((x) => /roof rafters/i.test(x.description))!;
    const unitId = `${rafters.id}#1`;
    // Salvage a 70 in offcut from 2x4 stock first (single-copy physical asset with explicit actual dimensions).
    let res = appendPhysicalEvents([], [{ projectId: p.id, kind: 'salvage', assetId: 'offcut-rafters-1', actualLengthIn: 70, note: 'Leftover 2x4 from another job', payload: { material: 'lumber', nominal: '2x6', kind: 'linear' } }], { projectId: p.id, now: '2026-12-27T10:00:00Z' });
    let events: PhysicalEvent[] = res.events;
    // Short cut of a 61.8466 in rafter at 58 in. Duplicate phone/import entry with same sourceId is ignored.
    const inputs = [{ projectId: p.id, kind: 'short' as const, unitId, partId: rafters.id, actualLengthIn: 58, note: 'Cut 1 in short at the miter saw', sourceId: 'shop-phone-event-1', payload: { material: 'lumber', nominal: '2x6', kind: 'linear', requiredLengthIn: rafters.stock.length, requiredWidthIn: rafters.stock.width } }];
    res = appendPhysicalEvents(events, inputs, { projectId: p.id });
    expect(res.appended).toHaveLength(1);
    events = res.events;
    const shortEv = res.appended[0];
    const dup = appendPhysicalEvents(events, inputs, { projectId: p.id });
    expect(dup.appended).toHaveLength(0);
    expect(dup.duplicates).toHaveLength(1);
    expect(dup.events).toHaveLength(events.length);
    let ledger = buildPhysicalLedger(p, a, emptyInv, events);
    expect(ledger.shortUnits).toHaveLength(1);
    expect(ledger.offcuts[0]).toMatchObject({ assetId: 'offcut-rafters-1', remainingQty: 1, quantity: 1 });
    // Recovery plan: uses the unconsumed 70 in offcut first ($0), does not need an extra purchase.
    let plan = planShortCutRecovery(p, a, events, shortEv.id, emptyInv, CAT);
    expect(plan.alreadyRecovered).toBe(false);
    expect(plan.options[0]).toMatchObject({ kind: 'salvaged-offcut', assetId: 'offcut-rafters-1', cost: 0 });
    expect(plan.recommendedOptionId).toBe('offcut:offcut-rafters-1');
    expect(plan.minimumExtraPurchase).toMatchObject({ qty: 1, catalogKey: 'lumber-2x6-96', cost: 7.5, unknownPrice: false });
    // Accept recovery: offcut is consumed exactly once; a second recovery is refused.
    res = acceptRecoveryOption(events, p, a, shortEv.id, plan.recommendedOptionId!, emptyInv, CAT);
    events = res.events;
    ledger = buildPhysicalLedger(p, a, emptyInv, events);
    expect(ledger.offcuts[0].remainingQty).toBe(0);
    expect(ledger.offcuts[0].consumedBy).toHaveLength(1);
    expect(ledger.shortUnits).toHaveLength(0);
    expect(ledger.totals.short).toBe(0);
    const secondPlan = planShortCutRecovery(p, a, events, shortEv.id, emptyInv, CAT);
    expect(secondPlan.alreadyRecovered).toBe(true);
    expect(secondPlan.options).toHaveLength(0);
    expect(() => acceptRecoveryOption(events, p, a, shortEv.id, `offcut:offcut-rafters-1`, emptyInv, CAT)).toThrow(PhysicalJournalError);
    // A second short cut cannot reuse the already-consumed offcut; it gets a different recommended option (additional purchase here).
    const unit2 = `${rafters.id}#2`;
    const r2 = appendPhysicalEvents(events, [{ projectId: p.id, kind: 'short', unitId: unit2, partId: rafters.id, actualLengthIn: 59, payload: { material: 'lumber', nominal: '2x6', kind: 'linear', requiredLengthIn: rafters.stock.length, requiredWidthIn: rafters.stock.width } }], { projectId: p.id });
    const plan2 = planShortCutRecovery(p, a, r2.events, r2.appended[0].id, emptyInv, CAT);
    expect(plan2.options.some((o) => o.kind === 'salvaged-offcut')).toBe(false);
    expect(plan2.recommendedOptionId).toMatch(/^buy:/);
    expect(plan2.minimumExtraPurchase).toMatchObject({ catalogKey: 'lumber-2x6-96', cost: 7.5 });
    // The same physical offcut cannot be salvaged twice under the same asset id — append is rejected, not just ignored.
    expect(() => appendPhysicalEvents(events, [{ projectId: p.id, kind: 'salvage', assetId: 'offcut-rafters-1', actualLengthIn: 70, payload: { material: 'lumber', nominal: '2x6' } }], { projectId: p.id })).toThrow(PhysicalJournalError);
    // A second distinct offcut asset id is allowed and kept separate.
    const secondOffcut = appendPhysicalEvents(events, [{ projectId: p.id, kind: 'salvage', assetId: 'offcut-rafters-2', actualLengthIn: 45, payload: { material: 'lumber', nominal: '2x6' } }], { projectId: p.id });
    expect(buildPhysicalLedger(p, a, emptyInv, secondOffcut.events).offcuts.filter((o) => o.assetId.startsWith('offcut-rafters-')).length).toBe(2);
    // Compensating correction reverses the first short event without deleting history; short count and consumed offcut follow effective events.
    const corr = appendPhysicalEvents(events, [{ projectId: p.id, kind: 'correct', reversesEventId: shortEv.id, note: 'Entered on wrong unit' }], { projectId: p.id });
    const ledgerCorrected = buildPhysicalLedger(p, a, emptyInv, corr.events);
    expect(corr.events.length).toBe(events.length + 1);
    expect(ledgerCorrected.correctedEventIds).toContain(shortEv.id);
    expect(ledgerCorrected.shortUnits).toHaveLength(0);
    // Measure/as-built event survives and appears in the summary.
    const m = appendPhysicalEvents(events, [{ projectId: p.id, kind: 'measure', partId: rafters.id, actualLengthIn: 61.75, note: 'Actual ridge check', payload: { name: 'Installed rafter length', location: 'Front bay' } }], { projectId: p.id });
    const ml = buildPhysicalLedger(p, a, emptyInv, m.events);
    expect(ml.measures[0]).toMatchObject({ name: 'Installed rafter length', actualLengthIn: 61.75, location: 'Front bay' });
    expect(physicalSummary(ml, p.id).join('\n')).toMatch(/Installed rafter length = 61\.750 in/);
  });

  it('keeps physical history independent of design undo/redo and across restart/export', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-r2-journal-'));
    const store = new Store(tmp, { dataDir: path.join(tmp, 'data') });
    const p = store.state.projects.find((x) => x.blueprintId === 'shed.gable')!;
    const a = analyzeProject(p, store.state.inventory, store.state.catalog);
    const part = partNamed(a, /door header/i);
    store.appendJournal(p.id, [{ projectId: p.id, kind: 'cut', unitId: `${part.id}#1`, partId: part.id, actualLengthIn: part.stock.length, sourceId: 'cut-1' }]);
    store.appendJournal(p.id, [{ projectId: p.id, kind: 'short', unitId: `${part.id}#2`, partId: part.id, actualLengthIn: 30, sourceId: 'short-1', payload: { material: part.stock.material, nominal: part.stock.nominal, kind: 'linear', requiredLengthIn: part.stock.length, requiredWidthIn: part.stock.width } }]);
    const before = store.journalFor(p.id).length;
    expect(before).toBe(2);
    // Design undo/redo must not alter journal entries.
    store.undo(p.id); store.redo(p.id);
    expect(store.journalFor(p.id).length).toBe(before);
    // Restart reopens the append-only journal and preserves physical conservation fields.
    const reopened = new Store(tmp, { dataDir: path.join(tmp, 'data') });
    expect(reopened.journalFor(p.id).length).toBe(before);
    const ledger = buildPhysicalLedger(reopened.getProject(p.id)!, a, reopened.state.inventory, reopened.journalFor(p.id));
    expect(ledger.totals.short).toBe(1);
    // Export bundle contains physical journal/ledger, report summary and report sections for new features.
    const bundle = await createExportBundle(reopened.getProject(p.id)!, a, path.join(tmp, 'exports'), { physical: { journal: reopened.journalFor(p.id), ledger, summary: physicalSummary(ledger, p.id) } });
    expect(bundle.files).toContain('physical-journal.json');
    const pj = JSON.parse(fs.readFileSync(path.join(bundle.path, 'physical-journal.json'), 'utf8'));
    expect(pj.journal).toHaveLength(2);
    expect(pj.ledger.totals.short).toBe(1);
    const report = fs.readFileSync(path.join(bundle.path, 'report.md'), 'utf8');
    expect(report).toMatch(/Physical journal \/ as-built record/);
    expect(report).toMatch(/SHORT:/);
    expect(report).toMatch(/Material sourcing ledger/);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });
});

describe('Round 2 inspection — section caps, voids, internal clashes, casters, mid-swing', () => {
  function fakeScene(project: Project): Scene {
    return clone(evaluateScene(project));
  }
  function solid(over: Partial<Solid>): Solid {
    return {
      id: 'test:box', componentId: 'test', componentName: 'Test', rootNodeId: 'test', name: 'Test box', role: 'frame', shape: 'box', center: [10, 10, 10], size: [4, 2, 6], rotX: 0, rotY: 0, rotZ: 0, color: '#cda772', opacity: 1, weightLb: 1, partIds: [], visualOnly: false, permitContact: false, ...over,
    };
  }

  it('computes filled section caps, skips coincident faces, handles rotation/gable/cylinder and keeps declared voids open', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
    const base = fakeScene(p);
    base.solids.push(solid({}));
    base.solids.push(solid({ id: 'test:void', center: [20, 10, 10], size: [4, 2, 6], voids: [{ center: [20, 10, 10], size: [2, 2, 2], label: 'hollow core' }] }));
    base.solids.push(solid({ id: 'test:rot', center: [30, 10, 10], size: [4, 2, 2], rotY: 45 }));
    let caps = sectionAtY(base, 10);
    const box = caps.find((c) => c.solidId === 'test:box')!;
    expect(box.outer).toHaveLength(4);
    expect(Math.abs(polyArea(box.outer))).toBeCloseTo(4 * 6, 6); // x width 4 × z depth 6
    const hollow = caps.find((c) => c.solidId === 'test:void')!;
    expect(hollow.holes).toHaveLength(1);
    expect(Math.abs(polyArea(hollow.holes[0]))).toBeCloseTo(4, 6);
    expect(sectionPathData(hollow).match(/M/g)?.length).toBe(2); // outer + hole, evenodd fill keeps cavity open
    const rot = caps.find((c) => c.solidId === 'test:rot')!;
    expect(Math.abs(polyArea(rot.outer))).toBeCloseTo(4 * 2, 5); // yaw-only rotation preserves horizontal area 8
    // Coincident top face (y = 11) produces no cap for the first box; a cut just below does.
    caps = sectionAtY(base, 11);
    expect(caps.some((c) => c.solidId === 'test:box')).toBe(false);
    expect(sectionAtY(base, 10.999).some((c) => c.solidId === 'test:box')).toBe(true);
    // Vertical X cut through the same box and hollow void.
    const vx = sectionAtX(base, 20);
    const hv = vx.find((c) => c.solidId === 'test:void')!;
    expect(Math.abs(polyArea(hv.outer))).toBeCloseTo(2 * 6, 6); // y height 2 × z depth 6
    expect(Math.abs(polyArea(hv.holes[0]))).toBeCloseTo(2 * 2, 6); // y height 2 × z hole depth 2
    // Gable triangular prism: at mid-height the triangular section width is half the base, extruded through depth.
    const gp = fakeScene(p);
    gp.solids.push(solid({ id: 'test:gable', shape: 'gable', center: [0, 5, 0], size: [8, 4, 2] }));
    const g = sectionAtY(gp, 5).find((c) => c.solidId === 'test:gable')!;
    expect(Math.abs(polyArea(g.outer))).toBeCloseTo(4 * 2, 5); // triangular section width 4 at mid-height × depth 2 = 8
    // Cylinder cap approximated with 24 sides.
    const cp = fakeScene(p);
    cp.solids.push(solid({ id: 'test:cyl', shape: 'cylinder', center: [0, 5, 0], size: [4, 6, 4] }));
    const c = sectionAtY(cp, 5).find((x) => x.solidId === 'test:cyl')!;
    expect(c.outer.length).toBeGreaterThanOrEqual(12);
    expect(Math.abs(polyArea(c.outer))).toBeGreaterThan(Math.PI * 4 * 0.97);
    expect(Math.abs(polyArea(c.outer))).toBeLessThan(Math.PI * 4 * 1.01);
    // Print section caps + drawing sheet contain caps and the caveat.
    const wb = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const wa = analyzeWithoutSearch(wb, INV, CAT);
    const svg = renderSectionCapsSvg(wb, wa, { plane: 'horizontal' });
    expect(svg).toMatch(/Solid section caps/);
    expect(svg).toMatch(/fill-rule="evenodd"/);
    expect(renderDrawingsHtml(wb, wa)).toMatch(/Solid section caps — horizontal/);
    expect(renderDrawingsHtml(wb, wa)).toMatch(/Holes shown are declared model voids/);
  });

  it('reports a seeded internal clash, keeps explicit allowed joints allowed, and no longer skips casters or mid-swing strikes', () => {
    // Allowed modeled joints: deckbox corner post/bottom and planter post/medium; enclosure tray bug was fixed.
    for (const bp of ['deckbox.outdoor', 'planter.box', 'enclosure.electronics']) {
      const p = createProjectFromBlueprint({ blueprintId: bp });
      const a = analyzeWithoutSearch(p, INV, CAT);
      expect(a.issues.filter((i) => i.code === 'space.internal-solid-clash'), bp).toHaveLength(0);
    }
    // Seeded defect on a disposable copy: inject another enclosure tray at the old z=0.25 that penetrated the back panel by 0.25 in.
    const enc = createProjectFromBlueprint({ blueprintId: 'enclosure.electronics' });
    const scene = fakeScene(enc);
    const tray = scene.solids.find((s) => s.name === 'Equipment tray')!;
    scene.solids.push({ ...clone(tray), id: 'defect:tray', name: 'Defect tray (old z=0.25)' , center: [tray.center[0], tray.center[1], tray.center[2] + 0.5] });
    const defects = validateClearances(enc, scene).filter((i) => i.code === 'space.internal-solid-clash');
    expect(defects.length).toBeGreaterThanOrEqual(1);
    expect(defects[0].message).toMatch(/overlaps "Equipment tray"|overlaps "Defect tray/);
    expect(defects[0].severity).toBe('error');
    // Casters are no longer skipped: an existing object placed at a caster location registers a module collision.
    const wb = applyOperations(createProjectFromBlueprint({ blueprintId: 'workbench.modular' }), [{ op: 'setParamsForType', type: 'workbench.modular', patch: { casterType: '4in' } }]).project;
    const wa = analyzeWithoutSearch(wb, INV, CAT);
    const caster = wa.scene.solids.find((s) => s.role === 'caster')!;
    const defectProject = clone(wb);
    defectProject.existingObjects.push({ id: 'obj-caster-block', name: 'Caster obstruction block', category: 'Test', width: 3, depth: 3, height: 26, x: caster.center[0], z: caster.center[2], y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } });
    const da = analyzeWithoutSearch(defectProject, INV, CAT);
    expect(da.issues.some((i) => i.code === 'space.object-collision' && i.severity === 'error' && /collides with existing "Caster obstruction block"/.test(i.title))).toBe(true);
    // Mid-swing strike: an object inside the outward door swing envelope, away from the closed door, blocks the door motion.
    const shed = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const sa = analyzeWithoutSearch(shed, INV, CAT);
    const doorMotion = sa.scene.motions.find((m) => m.kind === 'door')!;
    const env = doorMotion.envelopes[0];
    const obstacleZ = env.center[2] - env.size[2] * 0.1;
    const swingObstacle = clone(shed);
    swingObstacle.existingObjects.push({ id: 'obj-swing', name: 'Stored wheelbarrow in door swing', category: 'Test', width: 10, depth: 6, height: 24, x: env.center[0], z: obstacleZ, y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } });
    const sda = analyzeWithoutSearch(swingObstacle, INV, CAT);
    expect(sda.issues.some((i) => i.code === 'clearance.door-blocked' && /Stored wheelbarrow/.test(i.title))).toBe(true);
    // Endpoints check: the closed door solid itself does not overlap the obstacle (motion swing is what hits it).
    const doorSolid = sa.scene.solids.find((s) => s.role === 'door')!;
    const closedOverlap = sda.issues.some((i) => i.code === 'space.object-collision' && /Stored wheelbarrow/.test(i.title));
    expect(closedOverlap).toBe(false);
    expect(Math.abs(obstacleZ - doorSolid.center[2])).toBeGreaterThan(10);
  });
});

describe('Round 2 accepted shed — explicit fasteners, stock reconciliation, material override', () => {
  it('includes explicit framing/sheathing/roofing/deck fasteners and reconciles stock-covered decking/skids without double counting', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const reqKeys = new Set(a.inventory.itemRequirements.map((x) => x.itemKey));
    for (const k of ['framing-nails-16d-1lb', 'framing-nails-10d-1lb', 'sheathing-nails-8d-1lb', 'roofing-nails-1lb', 'exterior-screws-5lb', 'structural-screws-50']) expect(reqKeys.has(k), k).toBe(true);
    // Each added item is tied to modeled geometry and carries an explicit count in its supplied-parts descriptions.
    const req = (k: string) => a.inventory.itemRequirements.find((x) => x.itemKey === k)!;
    expect(req('sheathing-nails-8d-1lb').qtyNeeded).toBeGreaterThan(0);
    expect(req('roofing-nails-1lb').qtyNeeded).toBeGreaterThan(0);
    expect(req('structural-screws-50').qtyNeeded).toBe(Math.ceil((3 * 7 * 2) / 50)); // 42 modeled screws -> 1 box of 50
    expect(req('structural-screws-50').buyQty).toBe(1);
    expect(req('structural-screws-50').suppliedParts.join(' ')).toMatch(/42 screws = 21 floor-joist × skid crossings × 2/);
    expect(req('framing-nails-16d-1lb').qtyNeeded).toBeGreaterThan(0);
    expect(req('framing-nails-10d-1lb').qtyNeeded).toBeGreaterThan(0);
    // The fastener planning warning keeps connector/uplift review unresolved instead of declaring the build complete.
    expect(a.issues.some((i) => i.code === 'shed.fastener-takeoff' && i.severity === 'warning' && /UNRESOLVED/.test(i.message))).toBe(true);
    // Round 3 corrected physical allocation: the default shop stock has two treated 4x4 x 8 ft boards,
    // but a 96 in skid plus 0.25 in end trim and 0.125 in kerf needs 96.375 in, so those boards cannot
    // supply it. The old 2-stock result came from regular 2x4 x 10 ft stock being misallocated as 4x4.
    // All three 4x4 x 10 ft skids are therefore bought; two floor deck panels still come from stock.
    const skid = a.inventory.cutList.find((r) => /4x4 floor skids/i.test(r.description))!;
    expect(skid.qty).toBe(3);
    expect(skid.fromStock).toBe(0);
    expect(skid.fromPurchase).toBe(3);
    const deck = a.inventory.cutList.find((r) => /floor deck panel/i.test(r.description))!;
    expect(deck.qty).toBe(2);
    expect(deck.fromStock).toBe(2);
    expect(deck.fromPurchase).toBe(0);
    // shopping.csv lists stock-covered deck panels and stock/owned-covered hardware with zero buy, plus all purchased fasteners.
    const csv = shoppingCsv(p, a);
    expect(csv).toMatch(/floor deck panel/);
    expect(csv).toMatch(/stock-covered part \(no buy\)/);
    expect(csv).toMatch(/sheathing-nails-8d-1lb/);
    expect(csv).toMatch(/roofing-nails-1lb/);
    expect(csv).toMatch(/framing-nails-16d-1lb/);
    expect(csv).toMatch(/framing-nails-10d-1lb/);
    expect(csv).toMatch(/exterior-screws-5lb/);
    expect(csv).toMatch(/structural-screws-50/);
    const report = buildReportMarkdown(p, a);
    expect(report).toMatch(/Material sourcing ledger/);
    expect(report).toMatch(/Stock-covered parts that need no purchase/);
    expect(report).toMatch(/roof sheathing panel/);
    expect(report).toMatch(/floor deck panel/);
    // No duplicate purchase line for the same catalog key, and every added fastener item has a single requirement.
    const keys = a.inventory.purchases.map((x) => x.requestedKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('propagates a catalog/field sheathing override through thickness, layout, purchasing, checks, report and drawings', () => {
    const base = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    let r = applyOperations(base, [{ op: 'setMaterialOverride', override: { id: 'ov-osb-15-32', target: 'shed.sheathing', name: '15/32 OSB sheathing (HD 202084681)', material: 'osb', thicknessIn: 0.46875, actualWidthIn: 47.875, actualLengthIn: 95.875, productKey: 'sheet-osb-15-32', source: 'catalog', evidence: 'Home Depot 202084681 actual 0.451 x 47.875 x 95.875 in; model uses nominal 15/32 thickness' } }]);
    let a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.scene.parts.some((x) => x.stock.kind === 'sheet' && x.stock.material === 'osb' && Math.abs(x.stock.thickness - 0.46875) < 1e-9)).toBe(true);
    expect(a.scene.parts.some((x) => /wall sheathing/i.test(x.description) && x.stock.kind === 'sheet' && Math.abs(x.stock.thickness - 0.4375) < 1e-9)).toBe(false);
    expect(a.issues.some((i) => i.code === 'shed.sheathing-override' && i.message.includes('0.4688') && i.message.includes('sheet-osb-15-32'))).toBe(true);
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'sheet-osb-15-32')).toBe(true);
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'sheet-osb-7-16')).toBe(false);
    expect(a.counts.errors).toBe(0);
    // Geometry is recomputed: frame width = outer width − 2 × sheathing thickness; roof strip thickness/positions follow.
    const roofPanel = a.scene.parts.find((x) => /roof sheathing panel/i.test(x.description))!;
    expect(roofPanel.stock.kind === 'sheet' && roofPanel.stock.thickness).toBeCloseTo(0.46875, 9);
    const leftSheath = a.scene.solids.find((s) => s.name === 'Left wall sheathing')!;
    expect(leftSheath.size[0]).toBeCloseTo(0.46875, 9); // thickness propagates into wall solids; outside W stays 96
    const baseA = analyzeWithoutSearch(base, INV, CAT);
    const baseLeft = baseA.scene.solids.find((s) => s.name === 'Left wall sheathing')!;
    expect(baseLeft.size[0]).toBeCloseTo(0.4375, 9);
    expect(leftSheath.center[0] - baseLeft.center[0]).toBeCloseTo((0.46875 - 0.4375) / 2, 6); // +1/64 in per face; outer face stays at room edge
    const baseFrameW = 96 - 2 * 0.4375;
    const newFrameW = 96 - 2 * 0.46875;
    expect(baseFrameW - newFrameW).toBeCloseTo(0.0625, 9); // 1/16 in narrower frame with 1/32 in thicker sheathing each side
    // Drawings and report include the override effect (sheathing thickness/actual panel).
    expect(renderDrawingsHtml(r.project, a)).toMatch(/Cutting maps &amp; stock plan/); // still renders cutting maps
    expect(renderDrawingsHtml(r.project, a)).toMatch(/Solid section caps/);
    expect(buildReportMarkdown(r.project, a)).toMatch(/Sheathing material override is active/);
    r = applyOperations(r.project, [{ op: 'removeMaterialOverride', overrideId: 'ov-osb-15-32' }]);
    a = analyzeWithoutSearch(r.project, INV, CAT);
    expect(a.scene.parts.some((x) => x.stock.kind === 'sheet' && x.stock.material === 'osb' && Math.abs(x.stock.thickness - 0.4375) < 1e-9)).toBe(true);
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'sheet-osb-7-16')).toBe(true);
    // A different-thickness sheet on hand is never silently reinterpreted as the specified sheathing.
    const inv2 = INV.map((i) => i.kind === 'sheet' && i.material === 'osb' ? { ...i, thickness: 0.5 } : i);
    a = analyzeWithoutSearch(base, inv2, CAT);
    expect(a.inventory.sheetBins.filter((b) => b.source === 'inventory' && b.material === 'osb' && b.placements.length > 0)).toHaveLength(0);
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'sheet-osb-7-16')).toBe(true);
  });
});

describe('Round 2 revision-grounded Q&A and preview API', () => {
  it('answers part, substitution, owned-hardware, closing and store-trip questions from revision evidence', () => {
    const shed = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const sa = analyzeWithoutSearch(shed, INV, CAT);
    const rafter = partNamed(sa, /roof rafters/i);
    let ans = answerProjectQuestion(shed, sa, 'Why this one?', { selectedPartId: rafter.id });
    expect(ans.answered).toBe(true);
    expect(ans.intent).toBe('why-this-part');
    expect(ans.answer).toMatch(/roof rafters/i);
    expect(ans.answer).toMatch(/shop stock|purchased/);
    expect(ans.answer).toMatch(/planning properties|cut list source|Where it comes from/);
    ans = answerProjectQuestion(shed, sa, 'Can I use MDF instead?', { selectedPartId: rafter.id });
    expect(ans.answered).toBe(true);
    expect(ans.answer).toMatch(/not a drop-in substitute for lumber|MDF.*not.*drop-in/i);
    expect(ans.answer).toMatch(/structural|load/i);
    ans = answerProjectQuestion(shed, sa, 'What should I do before closing that wall?', { selectedPartId: rafter.id });
    expect(ans.intent).toBe('before-closing');
    expect(ans.answer).toMatch(/hold points|Check\/measure|Caution/i);
    expect(ans.answer).toMatch(/sheathing|framing|review/i);
    ans = answerProjectQuestion(shed, sa, 'What is still likely to send me back to the store?');
    expect(ans.intent).toBe('store-trip-risk');
    expect(ans.answer).toMatch(/stock confirmation|No live retailer stock|sample estimates/);
    expect(ans.answer).toMatch(/Prices\/stock/);
    ans = answerProjectQuestion(shed, sa, 'What measurements do you actually need?');
    expect(ans.intent).toBe('measurements');
    expect(ans.answer).toMatch(/Measurements that actually matter/);
    // Owned hardware: hypothetical shows exact pack/cost math and only suggests an explicit owned quantity.
    const connProject = createProjectFromBlueprint({ blueprintId: 'connection.joist-hanger' });
    const ca = analyzeWithoutSearch(connProject, INV, CAT);
    ans = answerProjectQuestion(connProject, ca, 'What if I already own these screws?', { purchaseKey: 'simpson-sd9112r100' });
    expect(ans.intent).toBe('owned-hardware-what-if');
    expect(ans.answer).toMatch(/Hypothetical if you own 48 screws/);
    expect(ans.answer).toMatch(/packs to buy 1.*0/s);
    expect(ans.answer).toMatch(/\$15\.78\*\* purchase subtotal/);
    expect(ans.suggestedOps).toEqual([{ op: 'setShoppingState', itemKey: 'simpson-sd9112r100', patch: { ownedQty: 48 } }]);
    // Applying owned quantity reduces purchases and changes cash totals, while pack/need trace remains.
    const applied = applyOperations(connProject, ans.suggestedOps as any[]);
    const aa = analyzeWithoutSearch(applied.project, INV, CAT);
    expect(aa.inventory.purchases.some((x) => x.catalogKey === 'simpson-sd9112r100')).toBe(false);
    expect(aa.totals.purchaseSubtotal).toBeCloseTo(50.2 - 15.78, 2);
    expect(aa.inventory.itemRequirements.find((x) => x.itemKey === 'simpson-sd9112r100')!.ownedApplied).toBe(48);
    // Connection fastener substitution is refused as generic equivalence.
    ans = answerProjectQuestion(connProject, ca, 'Can I use these screws instead?', { purchaseKey: 'simpson-sd9212r100' });
    expect(ans.intent).toBe('substitute-hardware');
    expect(ans.answer).toMatch(/Only the exact model/);
    expect(ans.answer).toMatch(/do NOT inherit the pass|does NOT inherit/);
    // Floor-buildup follow-up question: trim-all-around / door answer comes from layer/door math.
    const bu = createProjectFromBlueprint({ blueprintId: 'detail.floor-buildup' });
    const ba = analyzeWithoutSearch(bu, INV, CAT);
    ans = answerProjectQuestion(bu, ba, 'Do I really need to trim panels all the way around? Can I still open the door?');
    expect(ans.answered).toBe(true);
    expect(ans.intent).toBe('buildup-trim-and-door');
    expect(ans.answer).toMatch(/Trim all the way around\?\*\* NO\./);
    expect(ans.answer).toMatch(/1\/16|0\.0625/);
    expect(ans.answer).toMatch(/gap.*-0\.0625|interference 0\.0625/);
    expect(ans.answer).toMatch(/Exterior sheathing.*VERIFIED|not shortened|do not shorten/i);
    expect(ans.answer).toMatch(/UNRESOLVED/);
    // Anything outside the grounded patterns declines rather than inventing.
    ans = answerProjectQuestion(shed, sa, 'Will the inspector in town approve this?');
    expect(ans.answered).toBe(false);
  });

  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let base = '';
  let apiTmp = '';
  let apiStore: Store;
  beforeAll(async () => {
    apiTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-r2-api-'));
    apiStore = new Store(apiTmp, { dataDir: path.join(apiTmp, 'data') });
    const app = createApp(apiStore);
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try { fs.rmSync(apiTmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('preview hold/commit/discard/stale-conflict, alternatives, ask, idempotent tick reconcile, journal API and export', async () => {
    const st0 = await (await fetch(`${base}/api/state`)).json();
    const connP = st0.projects.find((p: Project) => p.blueprintId === 'connection.joist-hanger');
    // Alternatives endpoint returns the nail/screw economic comparison with unknown-price flag.
    const altsRes = await (await fetch(`${base}/api/projects/${connP.id}/alternatives`)).json();
    const nailAlt = altsRes.alternatives.find((x: any) => x.id.includes('-nails'));
    expect(nailAlt).toBeTruthy();
    expect(nailAlt.comparison.unknownPriceLines).toBe(1);
    expect(nailAlt.comparison.unknownDelta).toBe(true);
    // Preview does not commit; discard leaves the live revision untouched.
    const preview = await (await fetch(`${base}/api/projects/${connP.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: nailAlt.operations, label: 'Try nail schedule' }) })).json();
    expect(preview.committed).toBe(false);
    expect(preview.token).toMatch(/^pv_/);
    expect(preview.analysis.counts.errors).toBe(0);
    expect(preview.project.connections[0].schedulePreference).toBe('nails');
    let live = (await (await fetch(`${base}/api/state`)).json()).projects.find((p: Project) => p.id === connP.id);
    expect(live.revisionNumber).toBe(connP.revisionNumber);
    expect(live.connections[0].schedulePreference).toBe('screws');
    const del = await (await fetch(`${base}/api/projects/${connP.id}/preview/${preview.token}`, { method: 'DELETE' })).json();
    expect(del.cancelled).toBe(true);
    // Preview then commit creates exactly one new revision.
    const pv2 = await (await fetch(`${base}/api/projects/${connP.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: nailAlt.operations, label: 'Switch to nail schedule' }) })).json();
    const commit = await (await fetch(`${base}/api/projects/${connP.id}/preview/${pv2.token}/commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    expect(commit.committed).toBe(true);
    expect(commit.project.revisionNumber).toBe(connP.revisionNumber + 1);
    expect(commit.project.connections[0].schedulePreference).toBe('nails');
    expect(commit.analysis.connections[0].status).toBe('verified');
    // Stale preview: make a new preview, advance the project by another op, then commit must fail without overwriting.
    const pv3 = await (await fetch(`${base}/api/projects/${connP.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'removeConnectionIntent', intentId: commit.project.connections[0].id }], label: 'Remove connection' }) })).json();
    const pv4 = await (await fetch(`${base}/api/projects/${connP.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setNotes', notes: 'Advanced while pv3 open' }], label: 'Advance note' }) })).json();
    await fetch(`${base}/api/projects/${connP.id}/preview/${pv4.token}/commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const stale = await fetch(`${base}/api/projects/${connP.id}/preview/${pv3.token}/commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(stale.status).toBeGreaterThanOrEqual(400);
    live = (await (await fetch(`${base}/api/state`)).json()).projects.find((p: Project) => p.id === connP.id);
    expect(live.connections).toHaveLength(1); // stale preview did not remove it
    // Idempotent tick reconciliation: first import creates a revision, exact duplicate does not.
    const wb = st0.projects.find((p: Project) => p.blueprintId === 'workbench.modular');
    const ticks = { 'drawer-slide-20': { owned: false, packed: true, unavailable: false } };
    const rec1 = await (await fetch(`${base}/api/projects/${wb.id}/shopping/reconcile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticks }) })).json();
    expect(rec1.duplicate).toBe(false);
    expect(rec1.project.progress.shopping['drawer-slide-20'].packed).toBe(true);
    const revAfter1 = rec1.project.revisionNumber;
    const rec2 = await (await fetch(`${base}/api/projects/${wb.id}/shopping/reconcile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticks }) })).json();
    expect(rec2.duplicate).toBe(true);
    expect(rec2.project.revisionNumber).toBe(revAfter1);
    // Journal API: duplicate source id, short-cut recovery, correction; design revision unchanged.
    const shed = st0.projects.find((p: Project) => p.blueprintId === 'shed.gable');
    const shedA = await (await fetch(`${base}/api/projects/${shed.id}/analysis`)).json();
    const part = shedA.scene.parts.find((p: any) => /roof rafters/i.test(p.description));
    const evBody = { events: [{ kind: 'short', unitId: `${part.id}#1`, partId: part.id, actualLengthIn: 58, sourceId: 'api-short-1', payload: { material: part.stock.material, nominal: part.stock.nominal, kind: 'linear', requiredLengthIn: part.stock.length, requiredWidthIn: part.stock.width } }] };
    const j1 = await (await fetch(`${base}/api/projects/${shed.id}/journal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(evBody) })).json();
    expect(j1.appended).toHaveLength(1);
    const shortId = j1.appended[0].id;
    const jDup = await (await fetch(`${base}/api/projects/${shed.id}/journal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(evBody) })).json();
    expect(jDup.appended).toHaveLength(0);
    expect(jDup.duplicates).toHaveLength(1);
    const plan = await (await fetch(`${base}/api/projects/${shed.id}/journal/recovery/${shortId}`)).json();
    expect(plan.plan.recommendedOptionId).toBeTruthy();
    const rec = await (await fetch(`${base}/api/projects/${shed.id}/journal/recovery/${shortId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })).json();
    expect(rec.appended[0].kind).toBe('recover');
    expect(rec.ledger.shortUnits).toHaveLength(0);
    const again = await fetch(`${base}/api/projects/${shed.id}/journal/recovery/${shortId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
    expect(again.status).toBe(400);
    const phys = await (await fetch(`${base}/api/projects/${shed.id}/physical`)).json();
    expect(phys.ledger.totals.short).toBe(0);
    expect(phys.journal).toHaveLength(2);
    // Ask endpoint.
    const ask = await (await fetch(`${base}/api/projects/${connP.id}/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'Can I use these screws instead?', purchaseKey: 'simpson-n10d3hdg-65' }) })).json();
    expect(ask.intent).toBe('substitute-hardware');
    expect(ask.answer).toMatch(/scheduled connection fastener/i);
    expect(ask.revisionNumber).toBe(live.revisionNumber);
    // Export includes physical journal file and report sections.
    const exp = await (await fetch(`${base}/api/projects/${shed.id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    expect(exp.files).toContain('physical-journal.json');
    const rep = await (await fetch(`${base}/api/projects/${shed.id}/report.md`)).text();
    expect(rep).toMatch(/Physical journal \/ as-built record/);
    expect(rep).toMatch(/Sheathing nails|sheathing nails/);
    const csvRes = await fetch(`${base}/api/projects/${shed.id}/shopping.csv`);
    const csv = await csvRes.text();
    expect(csv).toMatch(/sourcing/);
    expect(csv).toMatch(/stock-covered part \(no buy\)/);
  });
});
