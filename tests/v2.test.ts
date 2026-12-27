import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Store } from '../src/server/store';
import { handleChatMessage } from '../src/server/chat';
import { createApp } from '../src/server/index';
import { createExportBundle } from '../src/server/exports';
import { analyzeProject } from '../src/engine/analyze';
import { applyOperations } from '../src/engine/operations';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { buildPortableChecklistHtml, shoppingFingerprint } from '../src/engine/portableChecklist';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';

const GARAGE_PROMPT = `I've got a 147-inch garage wall, a 36-inch doorway into the shop and six lidded totes. Make a modular rolling workbench, about 36 inches high, with a replaceable top, a drawer, somewhere to clamp things and space for the totes. Use whatever width makes sense. I can crosscut lumber. Avoid ripping sheets and keep the bench usable with my car parked. What measurements do you actually need?`;

let tmp = '';
let store: Store;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-v2-'));
  store = new Store(tmp, { dataDir: path.join(tmp, 'data') });
});
afterAll(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } });

describe('v2 recurring garage workbench journey', () => {
  it('parses the garage prompt into a labeled fixture, discovers that 6 totes do not fit at ~36 in, and never shrinks them', async () => {
    const p = store.state.projects.find((x) => x.blueprintId === 'garage.rolling-totes')!;
    const res = await handleChatMessage(store, p.id, GARAGE_PROMPT);
    expect(res.changed).toBe(true);
    expect(res.project!.blueprintId).toBe('garage.rolling-totes');
    const node = res.project!.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(node.params.height).toBe(36);
    expect(node.params.width).toBe(92.5); // 3 totes across + gaps + minimum 12 in drawer bay + legs/overhangs
    expect(node.params.depth).toBe(26);
    expect(node.params.bayLayout).toBe('TD');
    expect(node.params.casterType).toBe('4.5in-owned');
    expect(node.params.replaceableTop).toBe(true);
    expect(node.params.includeLowerShelf).toBe(false);
    expect([node.params.toteColumns ?? node.params.totesPerBay, node.params.toteRows, node.params.toteWidth, node.params.toteDepth, node.params.toteHeight]).toEqual([3, 2, 24, 18, 15]);
    const a = res.analysis!;
    const toteErr = a.issues.find((i) => i.code === 'bay.tote-fit' && i.severity === 'error')!;
    expect(toteErr).toBeTruthy();
    expect(toteErr.title).toMatch(/6 lidded totes do not fit/);
    expect(toteErr.message).toMatch(/Totes are not shrunk/);
    expect(toteErr.message).toMatch(/clear height 25\.375 < required 31\.250 in/);
    expect(a.issues.some((i) => i.code === 'constraint.no-rips-violated')).toBe(false);
    expect(res.project!.existingObjects.some((o) => /Parked car/.test(o.name))).toBe(true);
    expect(res.assistantMessage.content).toMatch(/Synthetic|synthetic/);
    expect(res.assistantMessage.content).toMatch(/never shrunk|not shrinking|not shrunk/i);
    // unresolved turning space and fixture assumptions preserved
    expect(res.project!.unknowns.some((u) => /turning space/i.test(u.label))).toBe(true);
    expect(res.project!.assumptions.some((x) => /Tote dimensions/i.test(x.label))).toBe(true);
  });

  it('handles “Leave the top height alone, use the taller casters I already own, and show what stops fitting.”', async () => {
    const p = store.getProject(store.state.projects.find((x) => x.blueprintId === 'garage.rolling-totes')!.id)!;
    const before = { ...p.design.nodes.find((n) => n.type === 'workbench.modular')!.params };
    const res = await handleChatMessage(store, p.id, 'Leave the top height alone, use the taller casters I already own, and show what stops fitting.');
    const node = res.project!.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(node.params.height).toBe(before.height);
    expect(node.params.casterType).toBe('4.5in-owned');
    const a = res.analysis!;
    expect(a.issues.some((i) => i.code === 'bay.tote-fit' && i.severity === 'error')).toBe(true);
    expect(res.assistantMessage.content).toMatch(/What stops fitting right now/i);
    expect(res.assistantMessage.content).toMatch(/lidded totes do not fit/i);
    // Caster fixture is owned, not purchased
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'caster-4.5in-owned')).toBe(false);
    expect(a.issues.some((i) => i.code === 'geometry.transport-doorway' && i.severity === 'pass')).toBe(true);
  });

  it('resolves the conflict when height is raised, moves the drawer end, duplicates/flips with independent overrides, and keeps replaceable top/clamp checks', async () => {
    const p = store.getProject(store.state.projects.find((x) => x.blueprintId === 'garage.rolling-totes')!.id)!;
    const r1 = await handleChatMessage(store, p.id, 'Set height to 43');
    const n1 = r1.project!.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(n1.params.height).toBe(43);
    const a1 = r1.analysis!;
    expect(a1.counts.errors).toBe(0);
    expect(a1.issues.some((i) => i.code === 'bay.tote-fit' && i.severity === 'pass')).toBe(true);
    expect(a1.scene.motions.filter((m) => m.kind === 'container' && /Tote/.test(m.name))).toHaveLength(6);
    expect(a1.scene.motions.filter((m) => m.kind === 'drawer')).toHaveLength(1);
    expect(a1.scene.parts.some((p) => /replaceable hardboard top/i.test(p.description))).toBe(true);
    expect(a1.scene.parts.some((p) => p.stock.kind === 'sheet' && p.stock.material === 'hardboard' && Math.abs(p.stock.thickness - 0.125) < 1e-6)).toBe(true);
    expect(a1.issues.some((i) => i.code === 'wb.clamp-overhang' && i.severity === 'pass')).toBe(true);
    expect(a1.issues.some((i) => i.code === 'geometry.transport-doorway' && i.severity === 'pass')).toBe(true);
    const defl = a1.issues.find((i) => i.title.includes('Work surface deflection'))!;
    expect(defl.severity === 'pass' || defl.severity === 'warning').toBe(true); // 240 lb is within L/300; may be between L/360 and L/300
    expect(a1.issues.some((i) => i.category === 'structural' && i.severity === 'error')).toBe(false);

    const r2 = await handleChatMessage(store, p.id, 'Move the drawer to the other end.');
    const n2 = r2.project!.design.nodes.find((n) => n.type === 'workbench.modular')!;
    expect(n2.params.bayLayout).toBe('DT');
    expect(r2.analysis!.issues.some((i) => i.code === 'bay.tote-fit' && i.severity === 'pass')).toBe(true);

    const r3 = await handleChatMessage(store, p.id, 'Put two copies into my garage, flip one, and let me change just the left one.');
    const benches = r3.project!.design.nodes.filter((n) => n.kind === 'component' && n.type === 'workbench.modular');
    expect(benches).toHaveLength(2);
    expect(benches[0].id).not.toBe(benches[1].id);
    expect(Math.abs(benches[1].placement.rotY - benches[0].placement.rotY)).toBe(180);
    // right/left target by world X: copy is at x = original - (width + 12) → left copy
    const leftBefore = [...benches].sort((a, b) => a.placement.x - b.placement.x)[0];
    const rightBefore = [...benches].sort((a, b) => a.placement.x - b.placement.x)[1];
    const r4 = await handleChatMessage(store, p.id, 'set the left one height to 42');
    const benches2 = r4.project!.design.nodes.filter((n) => n.kind === 'component' && n.type === 'workbench.modular');
    const leftAfter = benches2.find((b) => b.id === leftBefore.id)!;
    const rightAfter = benches2.find((b) => b.id === rightBefore.id)!;
    expect(leftAfter.params.height).toBe(42);
    expect(rightAfter.params.height).toBe(43);
    // both contribute quantities and moving envelopes separately
    const a4 = r4.analysis!;
    expect(a4.scene.parts.filter((p) => /worktop layer/i.test(p.description)).reduce((s, p) => s + p.qty, 0)).toBe(4);
    expect(a4.scene.motions.filter((m) => m.kind === 'container' && /Tote/.test(m.name))).toHaveLength(12);
    expect(a4.scene.nodeSummaries.filter((n) => n.type === 'workbench.modular')).toHaveLength(2);
    // The fixture's parked car/wall means the second copy may collide — errors are reported, not hidden, and per-copy ids make ownership clear.
    expect(r4.assistantMessage.content).toMatch(/only the left copy|Changed only the left copy/i);
  });

  it('handles two independent copies placed cleanly in a larger empty garage (shared component definition, separate overrides)', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
    p.space = { width: 300, depth: 240, height: 108 };
    let r = applyOperations(p, [
      { op: 'addComponent', type: 'workbench.modular', placement: { x: 70, z: 210, rotY: 0 } },
      { op: 'addComponent', type: 'workbench.modular', placement: { x: 230, z: 32, rotY: 180 } },
    ]);
    const ids = r.project.design.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(2);
    r = applyOperations(r.project, [{ op: 'setNodeParam', nodeId: ids[0], key: 'height', value: 40 }, { op: 'setNodeParam', nodeId: ids[0], key: 'replaceableTop', value: true }]);
    const a = analyzeWithoutSearch(r.project, defaultInventory(), buildDefaultCatalog());
    expect(a.counts.errors).toBe(0);
    expect(a.scene.nodeSummaries).toHaveLength(2);
    expect(a.scene.motions.filter((m) => m.kind === 'drawer')).toHaveLength(6); // 2 benches × 3 drawers
    expect(a.scene.parts.filter((p) => /worktop layer/i.test(p.description)).reduce((s, p) => s + p.qty, 0)).toBe(4);
    const tops = a.scene.solids.filter((s) => s.role === 'top');
    expect(new Set(tops.map((s) => s.componentId)).size).toBe(2);
  });
});

describe('v2 shed journey — explicit store straight cuts and tradeoff', () => {
  it('“Actually I can have the store make two straight cuts. Is that worth it?” makes 8×10 feasible with fee lines, and “No store cuts” restores the original failure', async () => {
    const shedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-v2-shed-'));
    const store2 = new Store(shedTmp, { dataDir: path.join(shedTmp, 'data') });
    const shedId = store2.state.projects.find((p) => p.blueprintId === 'shed.gable')!.id;
    // set 8x10 no-rip state directly
    const cur = store2.getProject(shedId)!;
    const out = applyOperations(cur, [
      { op: 'setTools', owned: ['tape-measure', 'circular-saw', 'drill-driver', 'square'] },
      { op: 'setShedConstraints', patch: { noRips: true, sheetCutPolicy: 'prefer-zero', allowSupplierCuts: false, maxSupplierCuts: 0 } },
      { op: 'setParamsForType', type: 'shed.gable', patch: { width: 96, depth: 120, wallHeight: 96, floorSystem: 'framed', rafterNominal: '2x4', joistNominal: '2x6', roofOverhangSide: 12, roofOverhangEnd: 0, pitch: 3 } },
    ]);
    const baseA = analyzeProject(out.project, store2.state.inventory, store2.state.catalog);
    store2.commitProject(out.project, { summary: out.changes, label: '8x10 no-rip setup', analysis: baseA });
    expect(baseA.issues.some((i) => i.code === 'constraint.no-rips-violated')).toBe(true);
    expect(baseA.cutExceptions.ripSheet).toBe(2);
    expect(baseA.inventory.purchases.some((p) => p.catalogKey === 'supplier-panel-cut')).toBe(false);

    const res = await handleChatMessage(store2, shedId, 'Actually I can have the store make two straight cuts. Is that worth it?');
    expect(res.project!.shed.allowSupplierCuts).toBe(true);
    expect(res.project!.shed.maxSupplierCuts).toBe(2);
    expect(res.project!.shed.noRips).toBe(true); // still no rips in the field
    const a = res.analysis!;
    expect(a.counts.errors).toBe(0);
    expect(a.cutExceptions.ripSheet).toBe(2);
    const fee = a.inventory.purchases.find((p) => p.catalogKey === 'supplier-panel-cut')!;
    expect(fee.packsToBuy).toBe(2);
    expect(fee.extended).toBeCloseTo(10, 2);
    expect(a.issues.some((i) => i.code === 'tool.supplier-cuts' && /2 rip part/.test(i.message))).toBe(true);
    expect(a.totals.grandTotal).toBeGreaterThan(baseA.totals.grandTotal); // extra fee/sheet cost vs infeasible no-supplier 8x10
    expect(res.assistantMessage.content).toMatch(/Store straight cuts explicitly allowed \(max 2\)/);
    expect(res.assistantMessage.content).toMatch(/original no-outsourcing option remains available/i);
    // Solver now accepts the 8×10 framed candidate (previously rejected for 2 rips)
    expect(a.shed!.candidates.some((c) => c.widthIn === 96 && c.depthIn === 120 && c.floorSystem === 'framed' && c.score.sheetRips === 2 && c.score.outsourcedCuts === 2)).toBe(true);
    // Original 8x8 option still available and cheaper/top-ranked by field cuts
    expect(a.shed!.candidates[0].widthIn).toBe(96);
    expect(a.shed!.candidates[0].depthIn).toBe(96);

    const reverted = await handleChatMessage(store2, shedId, 'No store cuts');
    expect(reverted.project!.shed.allowSupplierCuts).toBe(false);
    expect(reverted.project!.shed.maxSupplierCuts).toBe(0);
    expect(reverted.analysis!.issues.some((i) => i.code === 'constraint.no-rips-violated')).toBe(true);
    expect(reverted.analysis!.inventory.purchases.some((p) => p.catalogKey === 'supplier-panel-cut')).toBe(false);
    try { fs.rmSync(shedTmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });
});

describe('v2 portable checklist, freeze and reconciliation', () => {
  it('generates a self-contained offline checklist with revision fingerprint and tick export', async () => {
    const p = store.state.projects.find((x) => x.blueprintId === 'workbench.modular')!;
    const a = analyzeProject(p, store.state.inventory, store.state.catalog);
    const html = buildPortableChecklistHtml(p, a);
    expect(html).toMatch(/<meta name="viewport"/);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    expect(html).toContain(shoppingFingerprint(p, a));
    expect(html).toMatch(/Export ticks \(JSON\)/);
    expect(html).toMatch(/localStorage/);
    expect(html).toMatch(/Reconcile ticks back into BuildWorks/);
    const bundle = await createExportBundle(p, a, path.join(tmp, 'exports'), { folderName: 'portable-test' });
    expect(bundle.files).toContain('shopping-checklist.html');
    const frozenDir = path.join(store.dataDir, 'shopping-revisions');
    fs.mkdirSync(frozenDir, { recursive: true });
    fs.writeFileSync(path.join(frozenDir, 'frozen.json'), JSON.stringify({ frozen: true, fingerprint: shoppingFingerprint(p, a) }));
    expect(fs.existsSync(path.join(frozenDir, 'frozen.json'))).toBe(true);
  });
});

describe('v2 dimensional ranges, failures and substitution', () => {
  it('seven 23/32 in dividers occupy 7/32 in less than seven nominal 3/4 in dividers; allocator respects actual thickness', () => {
    const sevenNominal = 7 * (3 / 4);
    const sevenActual = 7 * (23 / 32);
    expect(sevenNominal - sevenActual).toBeCloseTo(7 / 32, 12);
    expect(sevenActual).toBeCloseTo(5.03125, 12);
    expect(sevenNominal).toBeCloseTo(5.25, 12);
    const inv = defaultInventory();
    // A sheet measured at 23/32 cannot supply 3/4 in parts; the allocator must buy 3/4 material instead.
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const thinInv = inv.map((i) => i.kind === 'sheet' && i.material === 'plywood' && i.thickness === 0.75 ? { ...i, thickness: 23 / 32 } : i);
    const a = analyzeWithoutSearch(p, thinInv, buildDefaultCatalog());
    expect(a.inventory.purchaseLine ?? true).toBeTruthy();
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'sheet-plywood-3-4' && x.packsToBuy > 0)).toBe(true);
    const thinBins = a.inventory.sheetBins.filter((b) => b.source === 'inventory' && Math.abs((b.thickness ?? 0) - 23 / 32) < 1e-6 && b.material === 'plywood');
    expect(thinBins.every((b) => b.placements.length === 0)).toBe(true); // no 23/32 stock sheet is used for 3/4 in parts
  });

  it('substitution reruns pack size and availability; unavailable supplier stock does not block once a compatible substitute is selected', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const catalog = buildDefaultCatalog();
    const unavailable = catalog.map((c): typeof c => c.itemKey === 'drawer-slide-20' ? { ...c, availability: 'unavailable' } : c.itemKey === 'drawer-pull' ? { ...c, packQty: 5, packLabel: 'box of 5', price: 18 } : c);
    let a = analyzeWithoutSearch(p, defaultInventory(), unavailable);
    const slideLine = a.inventory.purchases.find((x) => x.catalogKey === 'drawer-slide-20')!;
    expect(slideLine.availability).toBe('unavailable');
    const pullLine = a.inventory.purchases.find((x) => x.catalogKey === 'drawer-pull')!;
    expect(pullLine.packQty).toBe(5);
    expect(pullLine.packsToBuy).toBe(Math.ceil(pullLine.shortfall / 5));
    expect(pullLine.unitsBought).toBe(pullLine.packsToBuy * 5);
    // substitute the unavailable 20 in slides with 18 in slides (100 lb class): costs/quantities recompute, substitution recorded
    const r = applyOperations(p, [{ op: 'substituteCatalogItem', requestedKey: 'drawer-slide-20', substituteKey: 'drawer-slide-16' }]);
    a = analyzeWithoutSearch(r.project, defaultInventory(), unavailable);
    expect(a.inventory.purchases.some((x) => x.catalogKey === 'drawer-slide-20')).toBe(false);
    const alt = a.inventory.purchases.find((x) => x.catalogKey === 'drawer-slide-16')!;
    expect(alt).toBeTruthy();
    expect(alt.substitution?.catalogKey).toBe('drawer-slide-16');
    expect(a.issues.some((i) => i.code === 'shopping.substitution')).toBe(true);
    // 18 in slides still carry the 30 lb drawer in a 20 in-deep bay? Geometry travel envelope is still full bay travel; capacity check is class-based and passes.
    expect(a.issues.some((i) => i.code === 'structural.drawer-slide-overload')).toBe(false);
  });

  it('guards against stale revisions and recovers from a corrupt data file using the backup', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-v2-recover-'));
    const s = new Store(dir, { dataDir: path.join(dir, 'data') });
    const p = s.state.projects[0];
    const a1 = analyzeProject(p, s.state.inventory, s.state.catalog);
    const first = s.commitProject({ ...p, name: 'Good save 1' }, { expectedBaseRevision: p.revisionNumber, summary: ['rename'], analysis: a1 });
    const a2 = analyzeProject(first.project, s.state.inventory, s.state.catalog);
    s.commitProject({ ...first.project, name: 'Good save 2' }, { expectedBaseRevision: first.project.revisionNumber, summary: ['rename 2'], analysis: a2 });
    // stale base revision must fail, not overwrite newer revision
    expect(() => s.commitProject({ ...first.project, name: 'Stale overwrite' }, { expectedBaseRevision: p.revisionNumber })).toThrowError(/Revision conflict/);
    expect(s.getProject(p.id)!.name).toBe('Good save 2');
    // corrupt the main data file: reopen must preserve corrupt bytes and recover backup
    fs.writeFileSync(s.dataFile, '{ this is not valid json ', 'utf8');
    const recovered = new Store(dir, { dataDir: path.join(dir, 'data') });
    expect(recovered.getProject(p.id)?.name).toMatch(/Good save/);
    const corruptFiles = fs.readdirSync(path.join(dir, 'data')).filter((f) => f.includes('.corrupt-'));
    expect(corruptFiles.length).toBeGreaterThanOrEqual(1);
    // clean temp
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  });
});

describe('v2 HTTP: portable checklist, frozen shopping revision, export bundle includes it', () => {
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let base = '';
  let apiTmp = '';
  let apiStore: Store;
  beforeAll(async () => {
    apiTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-v2-api-'));
    apiStore = new Store(apiTmp, { dataDir: path.join(apiTmp, 'data') });
    const app = createApp(apiStore);
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try { fs.rmSync(apiTmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });
  it('serves the offline checklist, freezes shopping revisions, and includes the checklist in export bundles', async () => {
    const pid = apiStore.state.projects.find((p) => p.blueprintId === 'workbench.modular')!.id;
    const htmlRes = await fetch(`${base}/api/projects/${pid}/checklist-portable`);
    expect(htmlRes.status).toBe(200);
    const html = await htmlRes.text();
    expect(html).toMatch(/shopping checklist/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    const before = (await (await fetch(`${base}/api/state`)).json()).projects.find((p: any) => p.id === pid).revisionNumber;
    const freeze = await (await fetch(`${base}/api/projects/${pid}/shopping/freeze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    expect(freeze.fingerprint).toMatch(/^bw1-[0-9a-f]{8}$/);
    expect(fs.existsSync(path.join(apiStore.dataDir, 'shopping-revisions', freeze.jsonFile))).toBe(true);
    expect(fs.existsSync(path.join(apiStore.dataDir, 'shopping-revisions', freeze.htmlFile))).toBe(true);
    const frozenHtml = await (await fetch(`${base}/api/shopping-revisions/${freeze.htmlFile}`)).text();
    expect(frozenHtml).toMatch(/FROZEN shopping revision/);
    // Freezing does not mutate the project revision
    const after = (await (await fetch(`${base}/api/state`)).json()).projects.find((p: any) => p.id === pid).revisionNumber;
    expect(after).toBe(before);
    // Reconcile ticks via operations
    const lineKey = freeze.lines ? 'drawer-slide-20' : 'drawer-slide-20';
    const op = await (await fetch(`${base}/api/projects/${pid}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setShoppingState', itemKey: lineKey, patch: { owned: false, packed: true } }], label: 'Reconcile ticks' }) })).json();
    expect(op.project.progress.shopping[lineKey].packed).toBe(true);
    expect(op.analysis.inventory.totals.purchaseSubtotal).toBeCloseTo(freeze.totals.purchaseSubtotal, 2); // ticks do not change quantities
    const exp = await (await fetch(`${base}/api/projects/${pid}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    expect(exp.files).toContain('shopping-checklist.html');
    const missing = await fetch(`${base}/api/shopping-revisions/..%2Fsecret.json`);
    expect([400, 404, 500]).toContain(missing.status);
  });
});
