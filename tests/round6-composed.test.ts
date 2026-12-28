import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createEmptyProject, createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { auditFabricationPacket } from '../src/audit/fabricationAudit';
import { shoppingCsv } from '../src/engine/reports';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), p), 'utf8'));
function packetOf(p: any) { const a = analyzeWithoutSearch(p, INV, CAT); const manifest = buildFabricationManifest(p, a); return { p, a, manifest }; }
function benchProject() {
  let p: any = createEmptyProject({ name: 'Novel rolling workbench - 6 measured totes' });
  p = applyOperations(p, readJson('docs/round-6/examples/novel-bench-setup-ops.json')).project;
  const nodeId = p.design.nodes[0].id;
  const primOps = readJson('docs/round-6/examples/novel-bench-primitives.template.json').map((primitive: any) => ({ op: 'addComposedPrimitive', nodeId, primitive }));
  p = applyOperations(p, primOps).project;
  const setup2 = JSON.parse(JSON.stringify(readJson('docs/round-6/examples/novel-bench-setup2.template.json')).replaceAll('__NODE__', nodeId));
  p = applyOperations(p, setup2).project;
  return { p, nodeId };
}
function rackProject() {
  let p: any = createEmptyProject({ name: 'Held-back design: wall-mounted lumber rack' });
  const tpl = readJson('docs/round-6/examples/heldback-rack-setup.template.json');
  const pre = tpl.filter((o: any) => ['setSpace', 'setTools', 'addComponent'].includes(o.op));
  p = applyOperations(p, pre).project;
  const nodeId = p.design.nodes[0].id;
  const rest = tpl.filter((o: any) => !['setSpace', 'setTools', 'addComponent'].includes(o.op)).map((o: any) => JSON.parse(JSON.stringify(o).replaceAll('__NODE__', nodeId)));
  p = applyOperations(p, rest).project;
  return { p, nodeId };
}

describe('Round 6 - typed composed assembly primitives (no whole-prompt preset)', () => {
  it('validates primitives through typed operations: rejects unknown fields, bad dimensions, self/cycle attachment and missing target', () => {
    let p: any = createEmptyProject({ name: 'validation' });
    p = applyOperations(p, [{ op: 'addComponent', type: 'composed.assembly', name: 'Test', placement: { x: 60, y: 0, z: 60, rotY: 0 } }]).project;
    const nodeId = p.design.nodes[0].id;
    const add = (primitive: any) => applyOperations(p, [{ op: 'addComposedPrimitive', nodeId, primitive } as any]).project;
    p = add({ id: 'base', name: 'Base', kind: 'board', nominal: '2x4', lengthIn: 36, centerIn: [0, 24, 0] });
    expect(() => add({ id: 'bad1', name: 'Bad', kind: 'board', nominal: '2x4', lengthIn: 12, arbitraryCode: 'rm -rf' })).toThrow(/Unknown composed primitive field/);
    expect(() => add({ id: 'bad2', name: 'Bad', kind: 'board', nominal: '2x4', lengthIn: -3 })).toThrow(/greater than zero/);
    expect(() => add({ id: 'bad3', name: 'Bad', kind: 'panel', thicknessIn: 0.75, lengthIn: 10, widthIn: 10, attach: { to: 'missing', face: 'top' } })).toThrow(/not found/);
    expect(() => add({ id: 'bad4', name: 'Bad', kind: 'board', nominal: '2x4', lengthIn: 12, attach: { to: 'bad4', face: 'top' } })).toThrow(/itself/);
    expect(() => add({ id: 'bad5', name: 'Bad', kind: 'bought', itemKey: '' })).toThrow(/itemKey/);
    const child = applyOperations(p, [{ op: 'addComposedPrimitive', nodeId, primitive: { id: 'leg', name: 'Leg', kind: 'board', nominal: '2x4', lengthIn: 24, attach: { to: 'base', face: 'top' } } } as any]).project;
    expect(() => applyOperations(child, [{ op: 'updateComposedPrimitive', nodeId, primitiveId: 'base', patch: { attach: { to: 'leg', face: 'top' } } } as any])).toThrow(/cycle/i);
    const ph = add({ id: 'ph', name: 'Placeholder tote', kind: 'reference', role: 'bin', sizeIn: [12, 12, 12], centerIn: [0, 30, 0], placeholder: true });
    const a: any = analyzeWithoutSearch(ph, INV, CAT);
    expect(a.issues.some((i: any) => i.code === 'composed.placeholder' && i.severity === 'error')).toBe(true);
  });
  it('builds the novel non-template rolling workbench with six distinct totes, real parts/hardware/motions and clean fabrication audit', () => {
    const { p } = benchProject();
    const pk = packetOf(p); const a: any = pk.a;
    expect(a.counts.errors).toBe(0);
    const codes = new Set(a.issues.map((i: any) => i.code));
    for (const c of ['composed.motion-clear', 'composed.sequenced-access-ok', 'composed.drill-access-clear', 'composed.bin-fit', 'composed.height-ok', 'composed.slope-leveling', 'composed.hardware-planning-reference']) expect(codes.has(c), c).toBe(true);
    const bins = a.scene.solids.filter((s: any) => /^Tote \d measured/.test(s.name));
    expect(bins.length).toBe(6); expect(new Set(bins.map((b: any) => b.name)).size).toBe(6); expect(new Set(bins.map((b: any) => b.size.join('x'))).size).toBe(6);
    const itemKeys = a.scene.items.map((i: any) => i.itemKey);
    expect(itemKeys).toEqual(expect.arrayContaining(['blum-clip-top-155-71b7550', 'blum-tandem-563h-18', 'side-mount-runner-18', 'caster-4in-swivel-lock', 'leveling-foot-set4']));
    expect(p.existingObjects.some((o: any) => /Parked car/.test(o.name))).toBe(true);
    expect(p.unknowns.length).toBeGreaterThanOrEqual(4);
    // Parts are real fabrication items, not visual-only references.
    const partDescs = a.scene.parts.map((x: any) => x.description);
    expect(partDescs.some((x: string) => /Leg 1/.test(x))).toBe(true); expect(partDescs.some((x: string) => /Drawer 1 front/.test(x))).toBe(true); expect(partDescs.some((x: string) => /Top panel - tote bay/.test(x))).toBe(true);
    expect(a.scene.parts.every((x: any) => !/Tote \d measured/.test(x.description))).toBe(true); // measured totes are references, not fabricated/purchased
    const audit = auditFabricationPacket({ manifest: pk.manifest, projectJson: { project: p }, shoppingCsv: shoppingCsv(p, a) } as any);
    expect(audit.ok).toBe(true); expect(audit.counts.errors).toBe(0); expect(audit.counts.warnings).toBe(0);
  });
  it('detects drill access tool-dependence with equal reach/different body size, resolved by installation order', () => {
    const { p, nodeId } = benchProject();
    const before: any = analyzeWithoutSearch(p, INV, CAT);
    expect(before.issues.some((i: any) => i.code === 'composed.drill-access-clear')).toBe(true);
    const late = applyOperations(p, [{ op: 'updateComposedPrimitive', nodeId, primitiveId: 'hinge-set', patch: { installOrder: 50 } } as any]).project;
    const aLate: any = analyzeWithoutSearch(late, INV, CAT);
    const dep = aLate.issues.find((i: any) => i.code === 'composed.drill-access-tool-dependent');
    expect(dep, aLate.issues.filter((i: any) => i.code.startsWith('composed.drill')).map((i: any) => i.message).join(' | ')).toBeTruthy();
    expect(dep.message).toMatch(/large 18V hammer driver blocked by Top strip/); expect(dep.message).toMatch(/compact 12V driver/); expect(dep.message).toMatch(/install order 50/i);
    const fixed = applyOperations(late, [{ op: 'updateComposedPrimitive', nodeId, primitiveId: 'hinge-set', patch: { installOrder: 30 } } as any]).project;
    const aFix: any = analyzeWithoutSearch(fixed, INV, CAT);
    expect(aFix.issues.some((i: any) => i.code === 'composed.drill-access-clear')).toBe(true);
    expect(aFix.issues.some((i: any) => i.code === 'composed.drill-access-tool-dependent' || i.code === 'composed.drill-access-blocked')).toBe(false);
  });
  it('shows intermediate simultaneous door/drawer interference, sequenced access, and blocks tote extraction when the parked car/obstacle is in the path', () => {
    const { p } = benchProject();
    const a: any = analyzeWithoutSearch(p, INV, CAT);
    expect(a.issues.some((i: any) => i.code === 'composed.motion-interference' && /intermediate simultaneous pose/.test(i.message))).toBe(true);
    expect(a.issues.filter((i: any) => i.code === 'composed.sequenced-access-ok').length).toBeGreaterThanOrEqual(1);
    const car = p.existingObjects[0];
    const blocked = applyOperations(p, [{ op: 'updateExistingObject', objectId: car.id, patch: { x: 166, z: 235, width: 10, depth: 6, height: 20 } } as any]).project;
    const ab: any = analyzeWithoutSearch(blocked, INV, CAT);
    const hit = ab.issues.find((i: any) => i.code === 'composed.motion-blocked' && /Tote 3 measured/.test(i.message));
    expect(hit, ab.issues.filter((i: any) => i.code.startsWith('composed.motion')).map((i: any) => i.message.slice(0, 120)).join(' | ')).toBeTruthy();
    expect(hit.message).toMatch(/Tote 3 measured|Parked car|blocked/i);
  });
});

describe('Round 6 - held-back novel non-roof/non-workbench request and one repeated component change', () => {
  it('builds a wall-mounted lumber rack without source edits, then changes only arm 3 through a typed update and persists through BOM/cut list/audit', () => {
    const { p: before, nodeId } = rackProject();
    const pb = packetOf(before); const ab: any = pb.a;
    expect(ab.counts.errors).toBe(0); expect(ab.counts.warnings).toBe(0);
    const armsBefore = ab.scene.parts.filter((x: any) => /Rack arm/.test(x.description));
    expect(armsBefore.length).toBe(5); expect(armsBefore.every((x: any) => x.stock.length === 18)).toBe(true);
    const auditBefore = auditFabricationPacket({ manifest: pb.manifest, projectJson: { project: before }, shoppingCsv: '' } as any);
    expect(auditBefore.ok).toBe(true); expect(auditBefore.counts.errors).toBe(0);
    const after = applyOperations(before, [{ op: 'updateComposedPrimitive', nodeId, primitiveId: 'arm-3', patch: { lengthIn: 24 } } as any]).project;
    const pa = packetOf(after); const aa: any = pa.a;
    expect(aa.counts.errors).toBe(0);
    const armsAfter = aa.scene.parts.filter((x: any) => /Rack arm/.test(x.description));
    expect(armsAfter.map((x: any) => x.stock.length)).toEqual([18, 18, 24, 18, 18]);
    expect(armsAfter.filter((x: any) => x.stock.length !== 18).length).toBe(1);
    // Solid geometry and manifest cuts move with the same individual instance.
    const arm3 = aa.scene.solids.find((s: any) => /Rack arm 3/.test(s.name)); const arm2 = aa.scene.solids.find((s: any) => /Rack arm 2/.test(s.name));
    expect(arm3.size[2]).toBeCloseTo(24, 4); expect(arm2.size[2]).toBeCloseTo(18, 4);
    expect(arm3.center[2]).toBeCloseTo(arm2.center[2] - 3, 4); // still attached to the cleat front face
    const auditAfter = auditFabricationPacket({ manifest: pa.manifest, projectJson: { project: after }, shoppingCsv: '' } as any);
    expect(auditAfter.ok).toBe(true); expect(auditAfter.counts.errors).toBe(0);
    const changedCuts = pa.manifest.cuts.filter((c: any) => c.kind === 'linear').filter((c: any) => { const b = pb.manifest.cuts.find((x: any) => x.unitId === c.unitId); return b && Math.abs(Number(b.lengthIn) - Number(c.lengthIn)) > 1e-6; });
    expect(changedCuts.length).toBe(1); expect(changedCuts[0].partId).toMatch(/arm-3$/);
  });
});

describe('Round 6 - executable cross-sheet guillotine reassignment for previously blocked sheets', () => {
  it('resolves both former blocked seeded sheets by moving one piece between compatible sheet copies with recorded IDs and passing audit', () => {
    for (const bp of ['workbench.modular', 'garage.workshop'] as const) {
      const p = createProjectFromBlueprint({ blueprintId: bp });
      const pk = packetOf(p);
      const bins = pk.a.inventory.sheetBins.filter((b: any) => b.kind === 'sheet');
      expect(bins.every((b: any) => b.cutPlan?.feasible), `${bp}: ${bins.filter((b: any) => !b.cutPlan?.feasible).map((b: any) => b.id).join(',')}`).toBe(true);
      const recs = bins.map((b: any) => b.cutPlan?.crossSheet).filter(Boolean);
      expect(recs.length, bp).toBeGreaterThanOrEqual(1);
      expect(recs[0].movedItemId).toMatch(/#\d+$/); expect(recs[0].fromBinId).not.toBe(recs[0].toBinId); expect(recs[0].fromStockId).not.toBe(recs[0].toStockId);
      const audit = auditFabricationPacket({ manifest: pk.manifest, projectJson: { project: p }, shoppingCsv: '' } as any);
      expect(audit.ok).toBe(true); expect(audit.counts.errors).toBe(0);
      expect(audit.issues.some((i: any) => i.code === 'CUT_SEQUENCE_NOT_GUILLOTINE')).toBe(false);
    }
  });
});
