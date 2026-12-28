import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Store } from '../src/server/store';
import { handleChatMessage } from '../src/server/chat';
import { createExportBundle } from '../src/server/exports';
import { createApp } from '../src/server/index';
import { analyzeProject } from '../src/engine/analyze';
import { applyOperations } from '../src/engine/operations';
import { buildDefaultCatalog } from '../src/engine/catalog';
import { providerStatus, testProviderConnection } from '../src/server/provider';
import { auditPlan } from '../src/engine/inventory';

const PRIMARY_PROMPT = `I want a simple detached storage shed in Tennessee, using materials I can buy at my local Lowe's. I want it designed for code compliance and structural review. I have a small circular saw and can crosscut 2×4s. I don't have a table saw. No ripping sheet goods. Ideally leave every 4×8 sheet completely intact, accounting for corners, overlaps, expansion gaps, the door, floor and roof. Size is flexible. Show what I can build and what compromises would help. Include everything I need to buy in one trip.`;
const FOLLOWUP_RESIZE = 'Make it two feet longer, retain the no-rip rule and show only what changed.';
const FOLLOWUP_BAN = 'Ban every sheet cut, including door cutouts.';

let tmpRoot = '';
let store: Store;
let exportsDir = '';
let projectId = '';

beforeAll(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-test-'));
  exportsDir = path.join(tmpRoot, 'exports');
  store = new Store(tmpRoot, { dataDir: path.join(tmpRoot, 'data') });
  const shed = store.state.projects.find((p) => p.blueprintId === 'shed.gable')!;
  projectId = shed.id;
});

afterAll(() => {
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('primary acceptance flow — Tennessee shed prompt, revisions, infeasibility and explicit relaxation', () => {
  it('runs the exact first prompt with the honest local parser and produces a traced draft package', async () => {
    const res = await handleChatMessage(store, projectId, PRIMARY_PROMPT);
    expect(res.mode).toBe('local-parser');
    expect(res.changed).toBe(true);
    expect(res.project!.revisionNumber).toBe(2);
    expect(res.project!.design.nodes[0].type).toBe('shed.gable');
    const a = res.analysis!;
    expect(a.counts.errors).toBe(0);
    expect(a.shed?.status).toBe('feasible');
    expect(a.shed!.candidates.length).toBeGreaterThan(3);
    const best = a.shed!.candidates[0];
    expect(best.score.sheetRips).toBe(0);
    expect(best.score.fieldCuts).toBeGreaterThan(0); // zero sheet cuts not silently claimed
    expect(a.shed!.relaxations.some((r) => /minimum field sheet cuts/i.test(r.change) && /minimum 2 opening cutout/.test(r.quantified) && /4 diagonal gable/.test(r.quantified))).toBe(true);
    expect(res.assistantMessage.content).toMatch(/Tennessee is not treated as a town/i);
    expect(res.assistantMessage.content).toMatch(/INFEASIBLE|not achievable|FEASIBLE/i);
    expect(a.statuses.find((s) => s.id === 'availability')!.state).toBe('unresolved');
    expect(a.statuses.find((s) => s.id === 'code')!.state).toBe('unresolved');
    expect(a.statuses.find((s) => s.id === 'geometry')!.state).toBe('warn'); // Round 6: open-seam panel span/seam-backing findings are honest geometry warnings, not hidden passes
    expect(a.issues.some((i) => i.severity === 'warning' && (i.code === 'roof.seam-backing' || i.code === 'roof.deck-excess' || i.code === 'roof.deck-short'))).toBe(true);
    expect(a.statuses.find((s) => s.id === 'structural')!.state).toBe('warn'); // honest new warning: 2x4 ridge face depth is short of the 2x4 rafter plumb face at 3:12
    expect(a.issues.some((i) => i.code === 'roof.ridge-face-insufficient' && i.severity === 'warning')).toBe(true);
    expect(a.deliverables.canShop).toBe(true);
    expect(a.deliverables.engineeringReview).toBe('draft-for-review');
    expect(a.deliverables.canConstruct).toBe(false);
    // 8x8 shed chosen with 2x4 rafters (auto-selected) and only prompt-owned tools listed
    expect(res.project!.design.nodes[0].params.width).toBe(96);
    expect(res.project!.design.nodes[0].params.depth).toBe(96);
    expect(res.project!.tools.owned).toEqual(['tape-measure', 'circular-saw', 'drill-driver', 'square']);
    expect(a.toolReport.missing).toContain('jigsaw');
    expect(res.project!.site.jurisdictionResolved).toBe(false);
    expect(res.project!.site.municipality).toBe('');
    expect(a.shed!.rejected.some((r) => /no-rip rule violated/.test(r.reasons.join(' ')))).toBe(true);
    expect(a.shed!.rejected.some((r) => /Panel coverage/.test(r.reasons.join(' ')) && /Height shortfall/.test(r.reasons.join(' ')))).toBe(true);
  });

  it('runs “Make it two feet longer, retain the no-rip rule and show only what changed.” with real recomputation and labeled infeasibility', async () => {
    const beforeStore = new Store(tmpRoot, { dataDir: path.join(tmpRoot, 'data') });
    const before = beforeStore.getProject(projectId)!;
    const res = await handleChatMessage(store, projectId, FOLLOWUP_RESIZE);
    expect(res.changed).toBe(true);
    expect(res.project!.revisionNumber).toBe(before.revisionNumber + 1);
    expect(res.project!.design.nodes[0].placement.x).toBe(120);
    expect(Number(res.project!.design.nodes[0].params.depth)).toBe(120);
    expect(res.showOnlyChanged).toBe(true);
    expect(res.project!.shed.noRips).toBe(true);
    expect(res.assistantMessage.content).toMatch(/Only what changed/);
    expect(res.assistantMessage.content).toMatch(/depth: 96 → 120 in/);
    const a = res.analysis!;
    // 8x10 has 120 in side walls: full-width 47.875 OSB strips leave a 24 in filler that must be ripped → specific infeasibility
    expect(a.issues.some((i) => i.code === 'constraint.no-rips-violated' && i.severity === 'error')).toBe(true);
    expect(a.cutExceptions.ripSheet).toBeGreaterThan(0);
    // Solver still finds other no-rip candidates in bounds, but the current canvas design is not silently accepted
    expect(a.shed!.candidates.every((c) => c.score.sheetRips === 0)).toBe(true);
    expect(res.assistantMessage.content).toMatch(/not compliant with its own rules/i);
  });

  it('supports undo, redo, save and reopen persistence', async () => {
    const undoRes = await handleChatMessage(store, projectId, 'undo');
    expect(undoRes.changed).toBe(true);
    expect(Number(undoRes.project!.design.nodes[0].params.depth)).toBe(96);
    expect(undoRes.analysis!.counts.errors).toBe(0);
    const redoRes = await handleChatMessage(store, projectId, 'redo');
    expect(Number(redoRes.project!.design.nodes[0].params.depth)).toBe(120);
    // Reopen fresh store from disk and verify persistence of project, chat, revisions, redo stack
    const reopened = new Store(tmpRoot, { dataDir: path.join(tmpRoot, 'data') });
    const rp = reopened.getProject(projectId)!;
    expect(Number(rp.design.nodes[0].params.depth)).toBe(120);
    expect(reopened.listRevisions(projectId).length).toBeGreaterThanOrEqual(3);
    expect(reopened.state.chat.some((m) => /two feet longer|show only what changed/i.test(m.content))).toBe(true);
    // restore older revision creates a new revision, then fork it
    const revs = reopened.listRevisions(projectId);
    const initial = revs[0];
    const restored = reopened.restoreRevision(projectId, initial.id);
    expect(restored.project.revisionNumber).toBe(Math.max(...revs.map((r) => r.revisionNumber)) + 1);
    expect(Number(restored.project.design.nodes[0].params.depth)).toBe(96);
    const fork = reopened.forkProject(projectId, { name: 'Shed fork test' });
    expect(fork.project.id).not.toBe(projectId);
    expect(fork.project.forkedFrom?.projectId).toBe(projectId);
    // The reopened writer now owns the newer durable state. Never let the stale original
    // Store overwrite its restored/forked revisions. Continue through the verified reopened Store.
    expect(() => store.restoreRevision(projectId, store.listRevisions(projectId)[0].id)).toThrow(/changed on disk/);
    store = reopened;
    expect(store.getProject(fork.project.id)).toBeDefined();
  });

  it('runs “Ban every sheet cut, including door cutouts.”, preserves hard infeasibility, and only relaxes after explicit acceptance', async () => {
    // bring the main store to the 8x10 state again if needed
    let p = store.getProject(projectId)!;
    if (Number(p.design.nodes[0].params.depth) !== 120) {
      const out = applyOperations(p, [{ op: 'adjustShedSize', deltaDepth: 24 }]);
      p = store.commitProject(out.project, { summary: out.changes, label: 'Setup 8x10', analysis: analyzeProject(out.project, store.state.inventory, store.state.catalog) }).project;
    }
    const res = await handleChatMessage(store, projectId, FOLLOWUP_BAN);
    expect(res.changed).toBe(true);
    expect(res.project!.shed.sheetCutPolicy).toBe('hard-zero');
    const a = res.analysis!;
    expect(a.shed!.status).toBe('infeasible');
    expect(a.shed!.candidates).toHaveLength(0);
    expect(a.issues.some((i) => i.code === 'constraint.zero-sheet-cuts-violated')).toBe(true);
    expect(a.issues.some((i) => i.code === 'constraint.no-rips-violated')).toBe(true);
    const rel = a.shed!.relaxations.find((r) => /Relax "Ban every sheet cut"/.test(r.change));
    expect(rel).toBeTruthy();
    expect(rel!.quantified).toMatch(/Would make \d+ candidate\(s\) feasible/);
    expect(rel!.quantified).toMatch(/fewest sheet cuts = 10 sheet part/);
    expect(res.assistantMessage.content).toMatch(/INFEASIBLE/);
    expect(res.assistantMessage.content).toMatch(/relaxed silently/i);
    // Explicit acceptance of the specified relaxation: back to 8x8 + prefer-zero with no-rips retained
    const cand8x8 = (await import('../src/engine/shedSearch')).searchShedCandidates({ ...res.project!, shed: { ...res.project!.shed, sheetCutPolicy: 'prefer-zero' } }, store.state.inventory, store.state.catalog).candidates.find((c) => c.widthIn === 96 && c.depthIn === 96 && c.floorSystem === 'framed')!;
    let out = applyOperations(res.project!, [{ op: 'acceptRelaxation', key: 'sheet-cut-policy', value: 'prefer-zero', label: 'Accept 10 minimum field sheet cuts; keep no-rips' }, { op: 'applyShedCandidate', params: cand8x8.params }]);
    // acceptRelaxation's setShedConstraints patch keeps noRips as-is; applyShedCandidate does not alter constraints
    const a2 = analyzeProject(out.project, store.state.inventory, store.state.catalog);
    expect(out.project.shed.noRips).toBe(true);
    expect(out.project.shed.sheetCutPolicy).toBe('prefer-zero');
    expect(out.project.shed.acceptedRelaxations.some((x) => /relax zero-sheet-cut/i.test(x))).toBe(true);
    expect(a2.counts.errors).toBe(0);
    expect(a2.shed?.status).toBe('feasible');
    expect(a2.cutExceptions.totalFieldSheetCuts).toBe(10);
    expect(a2.cutExceptions.ripSheet).toBe(0);
    expect(auditPlan(a2.inventory).ok).toBe(true);
    const committed = store.commitProject(out.project, { summary: out.changes, label: 'Accepted relaxation + best candidate', analysis: a2 });
    // export bundle from the accepted revision
    const bundle = await createExportBundle(committed.project, analyzeProject(committed.project, store.state.inventory, store.state.catalog), exportsDir);
    expect(bundle.files).toEqual(expect.arrayContaining(['project.json', 'report.md', 'shopping-checklist.md', 'cutlist.csv', 'shopping.csv', 'cut-map.csv', 'drawings.html', 'print.html', 'model.obj', 'plan.svg', 'cut-maps.svg', 'README.txt']));
    expect(fs.existsSync(path.join(exportsDir, bundle.zip))).toBe(true);
    expect(fs.statSync(path.join(exportsDir, bundle.zip)).size).toBeGreaterThan(20000);
    // ---- Independently reconstruct allocations and quantities from exported records ----
    const cutCsv = fs.readFileSync(path.join(bundle.path, 'cutlist.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const headers = cutCsv[0].split(',');
    const rows = cutCsv.slice(1).map((line) => {
      // CSV fields in cut list contain commas inside quotes; use a tiny parser
      const out: string[] = []; let cur = ''; let q = false;
      for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
      out.push(cur); return Object.fromEntries(headers.map((h, i) => [h, out[i]]));
    });
    const csvQty = rows.reduce((s, r) => s + Number(r.qty), 0);
    expect(csvQty).toBe(a2.inventory.totals.partsCount);
    for (const r of rows) expect(Number(r.from_stock) + Number(r.from_purchase)).toBeLessThanOrEqual(Number(r.qty));
    const mapCsv = fs.readFileSync(path.join(bundle.path, 'cut-map.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const parseCsvLine = (line: string): string[] => { const out: string[] = []; let cur = ''; let q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
    const mapHeaders = parseCsvLine(mapCsv[0]);
    const placedIds = mapCsv.slice(1).map((l) => parseCsvLine(l)[mapHeaders.indexOf('cut_unit_id')]);
    expect(placedIds.length).toBe(a2.inventory.totals.partsCount);
    expect(new Set(placedIds).size).toBe(placedIds.length);
    const shopCsv = fs.readFileSync(path.join(bundle.path, 'shopping.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const shopRows = shopCsv.slice(1).map((line) => { const out: string[] = []; let cur = ''; let q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return Object.fromEntries(shopCsv[0].replace(/^\uFEFF/, '').split(',').map((h, i) => [h, out[i]])); });
    const csvPricedSubtotal = shopRows.reduce((s, r) => s + (r.extended === '' || r.extended === undefined ? 0 : Number(r.extended)), 0);
    expect(csvPricedSubtotal).toBeCloseTo(a2.inventory.totals.purchaseSubtotal, 2);
    const report = fs.readFileSync(path.join(bundle.path, 'report.md'), 'utf8');
    expect(report).toMatch(/DRAFT — NOT FOR CONSTRUCTION/);
    expect(report).toMatch(/Tennessee State Fire Marshal/);
    expect(report).toMatch(/Single-slope|single-slope|gable roofs only/);
    expect(report).toMatch(/Local availability|not live-checked|No live stock availability/i);
    expect(fs.readFileSync(path.join(bundle.path, 'shopping-checklist.md'), 'utf8')).toMatch(/Lumber & Building Materials/);
    expect(fs.readFileSync(path.join(bundle.path, 'drawings.html'), 'utf8')).toMatch(/Dimensioned plan/);
    expect(fs.readFileSync(path.join(bundle.path, 'model.obj'), 'utf8')).toMatch(/^v /m);
    // project.json round-trips and preserves constraints
    const pj = JSON.parse(fs.readFileSync(path.join(bundle.path, 'project.json'), 'utf8'));
    expect(pj.project.design.nodes[0].params.width).toBe(96);
    expect(pj.project.shed.noRips).toBe(true);
    expect(pj.analysisDigest.counts.errors).toBe(0);
  });
});

describe('HTTP API, security and failure handling', () => {
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let base = '';
  let apiTmp = '';
  let apiStore: Store;
  beforeAll(async () => {
    apiTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-api-'));
    apiStore = new Store(apiTmp, { dataDir: path.join(apiTmp, 'data') });
    const app = createApp(apiStore);
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    const addr = server.address() as AddressInfo;
    base = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try { fs.rmSync(apiTmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('serves health/state, creates and edits projects, and blocks cross-origin mutation', async () => {
    const health = await (await fetch(`${base}/api/health`)).json();
    expect(health.ok).toBe(true);
    const state = await (await fetch(`${base}/api/state`)).json();
    expect(state.projects.length).toBeGreaterThanOrEqual(6);
    expect(state.provider).not.toHaveProperty('key');
    const created = await (await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blueprintId: 'planter.box', name: 'API Test Planter' }) })).json();
    expect(created.project.name).toBe('API Test Planter');
    expect(created.analysis.counts.errors).toBe(0);
    const op = await (await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setNodeParam', nodeId: created.project.design.nodes[0].id, key: 'length', value: 60 }], label: 'Longer planter' }) })).json();
    expect(op.project.revisionNumber).toBe(2);
    expect(op.analysis.counts.errors).toBe(0);
    expect(op.changes[0]).toMatch(/length → 60/);
    // lock blocks edits, unlock allowed
    const locked = await (await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setLocked', locked: true }] }) })).json();
    const blockedRes = await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'rename', name: 'Hacked' }] }) });
    expect(blockedRes.status).toBe(400);
    const unlocked = await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setLocked', locked: false }] }) });
    expect(unlocked.status).toBe(200);
    // cross-origin mutation rejected
    const evil = await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ operations: [{ op: 'rename', name: 'Evil' }] }) });
    expect(evil.status).toBe(403);
    // invalid operation gives structured 400, no partial change
    const bad = await fetch(`${base}/api/projects/${created.project.id}/operations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: [{ op: 'setLoads', patch: { topLoadLb: -10 } }] }) });
    expect(bad.status).toBe(400);
    const after = await (await fetch(`${base}/api/projects/${created.project.id}/analysis`)).json();
    expect(after.counts.errors).toBe(0);
    void locked; void op;
  });

  it('exposes report, drawings, export bundle, exports listing and 404s', async () => {
    const state = await (await fetch(`${base}/api/state`)).json();
    const pid = state.activeProjectId;
    const report = await fetch(`${base}/api/projects/${pid}/report.md`);
    expect(report.status).toBe(200);
    expect(await report.text()).toMatch(/BuildWorks report/);
    const drawings = await fetch(`${base}/api/projects/${pid}/drawings`);
    expect(drawings.status).toBe(200);
    expect(await drawings.text()).toMatch(/PLAN|Plan/);
    const exp = await (await fetch(`${base}/api/projects/${pid}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    expect(exp.folder).toBeTruthy();
    expect(exp.files).toContain('report.md');
    const list = await (await fetch(`${base}/api/exports`)).json();
    expect(list.exports.some((e: any) => e.folder === exp.folder)).toBe(true);
    const zip = await fetch(`${base}/api/exports/${encodeURIComponent(exp.zip)}`);
    expect(zip.status).toBe(200);
    expect(Number(zip.headers.get('content-length'))).toBeGreaterThan(10000);
    const missing = await fetch(`${base}/api/projects/does-not-exist/analysis`);
    expect(missing.status).toBe(404);
    expect((await fetch(`${base}/api/exports/..%2F..%2Fsecret.zip`)).status).not.toBe(200);
  });

  it('handles missing API key and provider errors clearly, without exposing the key or pretending to be live AI', async () => {
    const saved = { d: process.env.DEEPSEEK_API_KEY, b: process.env.BUILDWORKS_API_KEY, o: process.env.OPENAI_API_KEY };
    try {
      delete process.env.DEEPSEEK_API_KEY; delete process.env.BUILDWORKS_API_KEY; delete process.env.OPENAI_API_KEY;
      const cfg = { ...apiStore.state.provider };
      const st = providerStatus(cfg);
      expect(st.hasKey).toBe(false);
      expect(st.note).toMatch(/No provider API key detected/);
      const test = await testProviderConnection(cfg);
      expect(test.ok).toBe(false);
      expect(test.message).toMatch(/No provider API key detected/);
      process.env.DEEPSEEK_API_KEY = 'sk-test-secret-should-never-appear';
      expect(providerStatus(cfg).hasKey).toBe(true);
      expect(JSON.stringify(providerStatus(cfg))).not.toContain('sk-test-secret');
      const badCfg = { ...cfg, baseUrl: 'http://127.0.0.1:9', enabled: true, model: 'fake-model' };
      process.env.BUILDWORKS_API_KEY = 'synthetic-local-only-provider-failure';
      const errTest = await testProviderConnection(badCfg);
      expect(errTest.ok).toBe(false);
      expect(errTest.message).toMatch(/Network\/provider error|HTTP|timed out/i);
      expect(errTest.message).not.toContain('sk-test-secret');
      // provider error path through API chat: should return an explicit provider-error message (no silent local fallback)
      apiStore.setProvider({ ...badCfg });
      const pid = apiStore.state.activeProjectId!;
      const before = apiStore.getProject(pid)!.revisionNumber;
      const res: any = await (await fetch(`${base}/api/projects/${pid}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Make it wider' }) })).json();
      expect(res.mode).toBe('provider');
      expect(res.changed).toBe(false);
      expect(res.assistantMessage.error).toBe(true);
      expect(res.assistantMessage.content).toMatch(/Live provider request failed/i);
      expect(res.assistantMessage.content).not.toContain('sk-test-secret');
      expect(apiStore.getProject(pid)!.revisionNumber).toBe(before); // no changes
      // Disabling the provider falls back to the local parser, clearly labeled
      apiStore.setProvider({ ...badCfg, enabled: false });
      const local: any = await (await fetch(`${base}/api/projects/${pid}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Make it wider' }) })).json();
      expect(local.mode).toBe('local-parser');
      expect(local.changed).toBe(true);
    } finally {
      if (saved.d === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = saved.d;
      if (saved.b === undefined) delete process.env.BUILDWORKS_API_KEY; else process.env.BUILDWORKS_API_KEY = saved.b;
      if (saved.o === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved.o;
    }
  });

  it('exports real verified-identity catalog entries with unknown price, never fabricated numbers', () => {
    const catalog = buildDefaultCatalog();
    const v = catalog.find((c) => c.itemKey === 'lumber-2x4-96-lowes-verified')!;
    expect(v.productNumber).toBe('1000028713');
    expect(v.price).toBeNull();
    expect(v.priceConfidence).toBe('unknown');
    expect(v.availability).toBe('unknown');
    expect(v.sourceUrl).toContain('lowes.com/pd/');
    const osb = catalog.find((c) => c.itemKey === 'sheet-osb-7-16')!;
    expect(osb.actualWidth).toBe(47.875);
    expect(osb.availabilityCheckedAt).toBeNull();
    expect(osb.priceConfidence).toBe('estimate');
  });
});
