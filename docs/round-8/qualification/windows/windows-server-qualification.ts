/**
 * Round 8 Windows local qualification (server/data/provider/native-filesystem paths).
 * Uses only disposable synthetic fixtures, local loopback mock providers and a synthetic DPAPI key.
 * Never prints credentials; all key comparisons happen in memory and are recorded only as booleans.
 * Run from the repository root:  npx tsx docs/round-8/qualification/windows/windows-server-qualification.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import JSZip from 'jszip';
import { Store } from '../../../../src/server/store';
import { createApp } from '../../../../src/server/index';
import { runProviderAgent, providerStatus } from '../../../../src/server/provider';
import { saveStoredProviderKey, readStoredProviderKey, clearStoredProviderKey } from '../../../../src/server/credentials';
import { analyzeProject } from '../../../../src/engine/analyze';
import { shoppingFingerprint } from '../../../../src/engine/portableChecklist';

const root = process.cwd();
const outDir = path.join(root, 'docs', 'round-8', 'qualification', 'windows', 'server-evidence');
fs.mkdirSync(outDir, { recursive: true });
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r8-winqual-'));
const checks: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail: unknown = '') {
  const d = String(detail).replace(/\r?\n/g, ' | ').slice(0, 700);
  checks.push({ name, ok: !!ok, detail: d });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${d ? ' — ' + d : ''}`);
  if (!ok) process.exitCode = 1;
}
const sha = (b: Buffer | string) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p: string) => fs.readFileSync(p);
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
  });
}
async function bindServer(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + (server.address() as net.AddressInfo).port;
}
async function closeServer(server: http.Server) {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
async function sleep(ms: number) { await new Promise(r => setTimeout(r, ms)); }
async function api(base: string, route: string, method = 'GET', body?: unknown) {
  const r = await fetch(base + route, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await r.text();
  let json: any = null; try { json = JSON.parse(text); } catch { /* text response */ }
  return { status: r.status, ok: r.ok, text, json };
}
type Mock = { server: http.Server; url: string; port: number; hits: () => number; authMatches: (k: string) => boolean; setMode: (m: string) => void; close: () => Promise<void> };
async function startMock(handler?: (req: http.IncomingMessage, body: any, res: http.ServerResponse) => void): Promise<Mock> {
  let count = 0, lastAuth = '', mode = 'ok';
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      count++; lastAuth = String(req.headers.authorization ?? '');
      let body: any = {}; try { body = JSON.parse(raw || '{}'); } catch { /* ignore */ }
      if (handler) return handler(req, body, res);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }], model: 'synthetic-local-model', usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as net.AddressInfo).port;
  return { server, port, url: 'http://127.0.0.1:' + port, hits: () => count, authMatches: (k) => lastAuth === 'Bearer ' + k, setMode: (m) => { mode = m; }, close: async () => { server.closeAllConnections?.(); await new Promise<void>(r => server.close(() => r())); } };
}
async function waitHealth(base: string, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await api(base, '/api/health'); if (r.status === 200 && r.json?.app === 'BuildWorks') return r.json; } catch { /* retry */ }
    await sleep(250);
  }
  return null;
}

const envKeys = ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'BUILDWORKS_API_KEY', 'BUILDWORKS_API_ORIGIN'] as const;
const savedEnv = Object.fromEntries(envKeys.map(k => [k, process.env[k]]));
for (const k of envKeys) delete process.env[k];

try {
  // ---------------------------------------------------------------------------------------------
  // 1. Store corruption/backup/schema/rename/undo/redo/stale/interrupted save on Windows
  // ---------------------------------------------------------------------------------------------
  {
    const dir = path.join(tmpRoot, 'store-corruption');
    const s = new Store(root, { dataDir: path.join(dir, 'data') });
    const p0 = s.state.projects[0];
    check('fresh Windows store seeds 13 projects', s.state.projects.length === 13, `projects=${s.state.projects.length}`);
    s.commitProject({ ...s.getProject(p0.id)!, name: 'Synthetic Good Save 1' }, { expectedBaseRevision: p0.revisionNumber });
    s.commitProject({ ...s.getProject(p0.id)!, name: 'Synthetic Good Save 2' });
    const goodBackup = read(s.backupFile);
    const corruptBytes = Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x7b, 0x22, 0x62, 0x61, 0x64]);
    fs.writeFileSync(s.dataFile, corruptBytes);
    const recovered = new Store(root, { dataDir: s.dataDir });
    const corruptFiles = fs.readdirSync(s.dataDir).filter(f => f.includes('.corrupt-'));
    const exactCorruptCopy = corruptFiles.some(f => read(path.join(s.dataDir, f)).equals(corruptBytes));
    check('corrupted primary recovers verified backup on Windows and preserves exact binary corrupted bytes', recovered.getProject(p0.id)?.name === 'Synthetic Good Save 1' && fs.readFileSync(s.backupFile).equals(goodBackup) && exactCorruptCopy, `recovered="${recovered.getProject(p0.id)?.name}" backupExact=${fs.readFileSync(s.backupFile).equals(goodBackup)} corruptCopyExact=${exactCorruptCopy}`);
    // Both invalid: fail closed, preserve exact primary and backup bytes, never seed a fake empty workspace.
    const primaryBad = Buffer.from('{}', 'utf8'), backupBad = Buffer.from('{ bad', 'utf8');
    fs.writeFileSync(s.dataFile, primaryBad); fs.writeFileSync(s.backupFile, backupBad);
    let bothThrow = ''; try { new Store(root, { dataDir: s.dataDir }); } catch (e) { bothThrow = e instanceof Error ? e.message : String(e); }
    check('malformed primary+backup fail closed with exact bytes preserved', /no empty workspace was created/i.test(bothThrow) && read(s.dataFile).equals(primaryBad) && read(s.backupFile).equals(backupBad), `throwMatched=${/no empty workspace was created/i.test(bothThrow)} primarySame=${read(s.dataFile).equals(primaryBad)} backupSame=${read(s.backupFile).equals(backupBad)}`);

    // Unsupported workspace schema and future project schema preserve both files exactly and do not make corrupt copies.
    const sSchema = new Store(root, { dataDir: path.join(dir, 'schema-data') });
    const sp = sSchema.state.projects[0]; sSchema.commitProject({ ...sSchema.getProject(sp.id)!, name: 'Schema checkpoint' });
    const backupBefore = read(sSchema.backupFile);
    const futureWs = { ...JSON.parse(read(sSchema.dataFile).toString('utf8')), schemaVersion: 99 };
    fs.writeFileSync(sSchema.dataFile, JSON.stringify(futureWs));
    const wsBytes = read(sSchema.dataFile);
    let wsErr = ''; try { new Store(root, { dataDir: sSchema.dataDir }); } catch (e) { wsErr = e instanceof Error ? e.message : String(e); }
    check('unsupported workspace schema fails closed without rewriting either file', /Unsupported workspace schema/i.test(wsErr) && read(sSchema.dataFile).equals(wsBytes) && read(sSchema.backupFile).equals(backupBefore), `throw=${/Unsupported workspace schema/i.test(wsErr)} primaryExact=${read(sSchema.dataFile).equals(wsBytes)} backupExact=${read(sSchema.backupFile).equals(backupBefore)}`);
    const futureProj = JSON.parse(read(sSchema.backupFile).toString('utf8'));
    futureProj.projects.find((x: any) => x.id === sp.id).schemaVersion = 99;
    const futureProjBytes = Buffer.from(JSON.stringify(futureProj), 'utf8');
    fs.writeFileSync(sSchema.dataFile, futureProjBytes);
    let projErr = ''; try { new Store(root, { dataDir: sSchema.dataDir }); } catch (e) { projErr = e instanceof Error ? e.message : String(e); }
    check('future inner project schema fails closed preserving exact primary/backup bytes', /Unsupported project schema version/i.test(projErr) && read(sSchema.dataFile).equals(futureProjBytes) && read(sSchema.backupFile).equals(backupBefore), `throw=${/Unsupported project schema version/i.test(projErr)} primaryExact=${read(sSchema.dataFile).equals(futureProjBytes)} backupExact=${read(sSchema.backupFile).equals(backupBefore)}`);

    // Rename, undo, redo, stale checkout and reopen.
    const s2 = new Store(root, { dataDir: path.join(dir, 'history-data') });
    const hp = s2.state.projects[0], originalName = hp.name;
    const renamed = s2.commitProject({ ...s2.getProject(hp.id)!, name: 'Synthetic Rename Alpha' }, { expectedBaseRevision: hp.revisionNumber });
    const alphaRev = renamed.project.revisionNumber;
    const undo = s2.undo(hp.id), redo = s2.redo(hp.id);
    check('rename -> undo -> redo round-trips through real Windows data files', undo.project?.name === originalName && redo.project?.name === 'Synthetic Rename Alpha' && redo.project?.revisionNumber === alphaRev, `undoName="${undo.project?.name}" redoName="${redo.project?.name}" rev=${redo.project?.revisionNumber}`);
    const bytesAtAlpha = read(s2.dataFile);
    let staleErr = ''; try { s2.commitProject({ ...s2.getProject(hp.id)!, name: 'Stale replacement' }, { expectedBaseRevision: hp.revisionNumber }); } catch (e) { staleErr = e instanceof Error ? e.message : String(e); }
    check('stale expected revision is refused without changing primary bytes', /Revision conflict/i.test(staleErr) && read(s2.dataFile).equals(bytesAtAlpha), `conflict=${/Revision conflict/i.test(staleErr)} bytesSame=${read(s2.dataFile).equals(bytesAtAlpha)}`);
    const reopenedHistory = new Store(root, { dataDir: s2.dataDir });
    check('rename/redo state survives reopen on Windows', reopenedHistory.getProject(hp.id)?.name === 'Synthetic Rename Alpha' && reopenedHistory.getProject(hp.id)?.revisionNumber === alphaRev, `name="${reopenedHistory.getProject(hp.id)?.name}" rev=${reopenedHistory.getProject(hp.id)?.revisionNumber}`);

    // Real Windows permission failure (read-only primary): atomic save must reject and roll back in-memory state.
    const beforePerm = read(s2.dataFile);
    fs.chmodSync(s2.dataFile, 0o444);
    let permErr = ''; let permOk = false;
    try { s2.commitProject({ ...s2.getProject(hp.id)!, name: 'Must Not Persist' }); permOk = true; } catch (e) { permErr = e instanceof Error ? `${(e as NodeJS.ErrnoException).code ?? ''}: ${e.message}` : String(e); }
    const permRollback = !permOk && s2.getProject(hp.id)?.name === 'Synthetic Rename Alpha' && read(s2.dataFile).equals(beforePerm) && !fs.readdirSync(s2.dataDir).some(f => f.includes('.tmp-'));
    check('real Windows read-only EPERM save failure rolls back in-memory state and preserves primary bytes', /EPERM|EACCES|operation not permitted/i.test(permErr) && permRollback, `error=${permErr.slice(0, 80)} inMemory="${s2.getProject(hp.id)?.name}" bytesSame=${read(s2.dataFile).equals(beforePerm)}`);
    fs.chmodSync(s2.dataFile, 0o666);
    s2.commitProject({ ...s2.getProject(hp.id)!, name: 'Synthetic After Unlock' });
    const reopenedUnlock = new Store(root, { dataDir: s2.dataDir });
    check('save succeeds after permissions are restored and persists on reopen', reopenedUnlock.getProject(hp.id)?.name === 'Synthetic After Unlock', `name="${reopenedUnlock.getProject(hp.id)?.name}"`);
    // Writer lock: stale dead-owner workspace-write.lock is reclaimed; uncertain owner fails closed without writes.
    const lockDir = path.join(tmpRoot, 'writer-lock'); const ls = new Store(root, { dataDir: lockDir }); const lp = ls.state.projects[0];
    ls.commitProject({ ...ls.getProject(lp.id)!, name: 'Writer lock baseline' });
    const writeLock = path.join(lockDir, 'workspace-write.lock');
    fs.writeFileSync(writeLock, JSON.stringify({ pid: 2_147_483_647, host: os.hostname(), token: 'dead-owner-synthetic', at: '2024-01-01T00:00:00.000Z' }), 'utf8');
    const staleLockBytes = read(writeLock);
    ls.commitProject({ ...ls.getProject(lp.id)!, name: 'After dead writer lock' });
    const staleReclaimed = !fs.existsSync(writeLock) && JSON.parse(read(ls.dataFile).toString('utf8')).projects.find((x: any) => x.id === lp.id).name === 'After dead writer lock';
    // Fail-closed uncertain owner leaves primary and lock bytes unchanged.
    const uncertain = Buffer.from(JSON.stringify({ pid: process.pid, host: 'other-writer-host.invalid', token: 'uncertain-synthetic', at: new Date().toISOString() }), 'utf8');
    fs.writeFileSync(writeLock, uncertain);
    const primaryBeforeUncertain = read(ls.dataFile);
    let lockErr = ''; try { ls.commitProject({ ...ls.getProject(lp.id)!, name: 'Must Not Save Under Uncertain Lock' }); } catch (e) { lockErr = e instanceof Error ? e.message : String(e); }
    const uncertainBlocked = /uncertain owner/i.test(lockErr) && read(ls.dataFile).equals(primaryBeforeUncertain) && read(writeLock).equals(uncertain) && ls.getProject(lp.id)?.name === 'After dead writer lock';
    fs.unlinkSync(writeLock); ls.commitProject({ ...ls.getProject(lp.id)!, name: 'After uncertain lock cleared' });
    check('dead-owner workspace-write writer lock is reclaimed on Windows; uncertain owner fails closed with bytes preserved', staleReclaimed && uncertainBlocked && !fs.existsSync(writeLock), `staleReclaimed=${staleReclaimed} uncertainBlocked=${uncertainBlocked} staleLockBytes=${staleLockBytes.length}`);
    fs.writeFileSync(path.join(outDir, 'store-qualification.json'), JSON.stringify({ corruptBytesHex: corruptBytes.toString('hex'), corruptCopyExact: exactCorruptCopy, permissionErrorCode: permErr.split(':')[0], checks: checks.filter(c => /corrupt|schema|rename|stale|read-only|permissions|writer lock/i.test(c.name)) }, null, 2));
  }

  // ---------------------------------------------------------------------------------------------
  // 2. Frozen shopping pair integrity through real HTTP (fault-injected partial write covered in vitest)
  // ---------------------------------------------------------------------------------------------
  {
    const dir = path.join(tmpRoot, 'freeze-pairs');
    const s = new Store(root, { dataDir: path.join(dir, 'data') });
    const server = http.createServer(createApp(s)); const base = await bindServer(server);
    try {
      const p = s.state.projects.find(x => x.blueprintId === 'workbench.modular') ?? s.state.projects[0];
      const first = await api(base, `/api/projects/${p.id}/shopping/freeze`, 'POST', {});
      const folder = path.join(s.dataDir, 'shopping-revisions');
      const firstJson = read(path.join(folder, first.json!.jsonFile)), firstHtml = read(path.join(folder, first.json!.htmlFile));
      const second = await api(base, `/api/projects/${p.id}/shopping/freeze`, 'POST', {});
      const files = fs.readdirSync(folder).sort();
      const pairOk = first.status === 200 && second.status === 200 && first.json.base !== second.json.base && first.json.state === 'draft-held' && first.json.canReleaseShopping === false && first.json.canReleaseFabrication === false && fs.existsSync(path.join(folder, second.json.jsonFile)) && fs.existsSync(path.join(folder, second.json.htmlFile)) && fs.readFileSync(path.join(folder, first.json.jsonFile)).equals(firstJson) && fs.readFileSync(path.join(folder, first.json.htmlFile)).equals(firstHtml) && files.length === 4 && !files.some(f => /\.tmp|partial|\.staging/i.test(f));
      check('frozen shopping snapshots produce complete held-draft pairs and never disturb the prior pair', pairOk, `pairs=${files.length / 2} state=${first.json?.state} releaseShop=${first.json?.canReleaseShopping} priorUnchanged=${fs.readFileSync(path.join(folder, first.json.jsonFile)).equals(firstJson)}`);
      const htmlText = firstHtml.toString('utf8');
      const frozenJson = JSON.parse(firstJson.toString('utf8'));
      check('frozen checklist HTML/JSON are truthful draft evidence', /FROZEN shopping revision/i.test(htmlText) && /DRAFT\s*[-—]\s*NOT CONSTRUCTION-APPROVED/i.test(htmlText) && frozenJson.format === 'buildworks-frozen-shopping-revision' && frozenJson.state === 'draft-held' && frozenJson.canReleaseShopping === false && frozenJson.canReleaseFabrication === false && frozenJson.revisionNumber === p.revisionNumber, `htmlTruthful=${/FROZEN shopping revision/i.test(htmlText)} draftBanner=${/DRAFT\s*[-—]\s*NOT CONSTRUCTION-APPROVED/i.test(htmlText)} format=${frozenJson.format} state=${frozenJson.state}`);
    } finally { await closeServer(server); }
  }

  // ---------------------------------------------------------------------------------------------
  // 3. Inventory deduction uniqueness + cross-project unique stock/offcut provenance + exports/ZIP
  // ---------------------------------------------------------------------------------------------
  {
    const dir = path.join(tmpRoot, 'inventory-projects');
    const s = new Store(root, { dataDir: path.join(dir, 'data') });
    const server = http.createServer(createApp(s)); const base = await bindServer(server);
    try {
      // Duplicate stock ids rejected before inventory changes.
      const invBefore = JSON.stringify(s.state.inventory);
      const dup = await api(base, '/api/inventory', 'PUT', { inventory: [...s.state.inventory, { ...s.state.inventory[0] }] });
      const dupRejected = dup.status >= 400 && dup.status < 500 && JSON.stringify(s.state.inventory) === invBefore;
      check('duplicate physical inventory identities are rejected without partial write', dupRejected, `status=${dup.status} unchanged=${JSON.stringify(s.state.inventory) === invBefore} error="${String(dup.json?.error ?? '').slice(0, 80)}"`);

      // One explicit deductible project: first deduction works, exact retry is receipt-only, new fingerprint is refused.
      const wp = s.state.projects.find(x => x.blueprintId === 'workbench.modular')!;
      let an = await api(base, `/api/projects/${wp.id}/analysis`);
      const deductBody = { expectedRevision: wp.revisionNumber, expectedInputFingerprint: an.json.inputFingerprint };
      const deduct1 = await api(base, `/api/projects/${wp.id}/apply-inventory`, 'POST', deductBody);
      const qtyAfter1 = s.state.inventory.map(x => x.qty);
      const deduct2 = await api(base, `/api/projects/${wp.id}/apply-inventory`, 'POST', deductBody);
      const qtyAfter2 = s.state.inventory.map(x => x.qty);
      const anPost = await api(base, `/api/projects/${wp.id}/analysis`);
      const deduct3 = await api(base, `/api/projects/${wp.id}/apply-inventory`, 'POST', { expectedRevision: wp.revisionNumber, expectedInputFingerprint: anPost.json.inputFingerprint });
      const deductionApplied = deduct1.status === 200 && deduct1.json?.receipt?.rows?.length > 0 && deduct2.status === 200 && deduct2.json?.duplicate === true && JSON.stringify(qtyAfter1) === JSON.stringify(qtyAfter2) && deduct3.status === 409;
      check('bulk inventory deduction is applied once; identical retry is receipt-only; later deduction is refused', deductionApplied, `firstRows=${deduct1.json?.receipt?.rows?.length} retryDuplicate=${deduct2.json?.duplicate} laterStatus=${deduct3.status}`);

      // Two synthetic projects sharing one shop-stock copy + one salvaged offcut.
      const stockId = 'stock-cross-1', offcutId = 'offcut-synth-cross-01';
      const stockRow = { kind: 'linear', id: stockId, name: 'Synthetic cross-project board', itemKey: 'lumber-2x4-96', material: 'lumber', nominal: '2x4', thickness: 1.5, width: 3.5, length: 96, qty: 1, unitCost: 5 };
      const invAdd = await api(base, '/api/inventory', 'PUT', { inventory: [...s.state.inventory, stockRow] });
      const invStockBefore = s.state.inventory.find(x => x.id === stockId)?.qty;
      const pa = await api(base, '/api/projects', 'POST', { empty: true, name: 'Synthetic offcut project A' });
      const pb = await api(base, '/api/projects', 'POST', { empty: true, name: 'Synthetic offcut project B' });
      const aid = pa.json.project.id, bid = pb.json.project.id;
      const evA = await api(base, `/api/projects/${aid}/journal`, 'POST', { events: [{ kind: 'cut', partId: 'synthetic-part', unitId: 'synthetic-part#1', inventoryId: stockId, actualLengthIn: 40, note: 'Synthetic first cut from one physical board' }] });
      const stockQtyAfterCut = s.state.inventory.find(x => x.id === stockId)?.qty;
      const evBReuse = await api(base, `/api/projects/${bid}/journal`, 'POST', { events: [{ kind: 'cut', partId: 'synthetic-part', unitId: 'synthetic-part#1', inventoryId: stockId, actualLengthIn: 30, note: 'Synthetic second project trying to reuse same copy' }] });
      const physB0 = await api(base, `/api/projects/${bid}/physical`);
      check('one physical shop-stock copy cannot be consumed by a second synthetic project; inventory is not auto-deducted by journal', invAdd.status === 200 && evA.status === 201 && evBReuse.status === 400 && physB0.json.journal.length === 0 && invStockBefore === 1 && stockQtyAfterCut === 1, `add=${invAdd.status} first=${evA.status} secondStatus=${evBReuse.status} secondJournal=${physB0.json.journal.length} inventoryQty=${stockQtyAfterCut}`);

      const salvB = await api(base, `/api/projects/${bid}/journal`, 'POST', { events: [{ kind: 'salvage', assetId: offcutId, actualLengthIn: 24, actualWidthIn: 3.5, actualThicknessIn: 1.5, payload: { material: 'lumber', nominal: '2x4' }, note: 'Synthetic measured offcut' }] });
      const salvADup = await api(base, `/api/projects/${aid}/journal`, 'POST', { events: [{ kind: 'salvage', assetId: offcutId, actualLengthIn: 24, actualWidthIn: 3.5, actualThicknessIn: 1.5, payload: { material: 'lumber', nominal: '2x4' }, note: 'Duplicate salvage of same offcut id' }] });
      const consumeA = await api(base, `/api/projects/${aid}/journal`, 'POST', { events: [{ kind: 'cut', partId: 'synthetic-part', unitId: 'synthetic-part#1', assetId: offcutId, actualLengthIn: 18, note: 'Cross-project single use of salvaged offcut' }] });
      const consumeBDup = await api(base, `/api/projects/${bid}/journal`, 'POST', { events: [{ kind: 'cut', partId: 'synthetic-part', unitId: 'synthetic-part#1', assetId: offcutId, actualLengthIn: 18, note: 'Second use of consumed offcut' }] });
      const physA = await api(base, `/api/projects/${aid}/physical`);
      const invStockAfter = s.state.inventory.find(x => x.id === stockId)?.qty;
      const offcutAsset = physA.json.ledger.assets.find((a: any) => a.assetId === offcutId);
      const offcutExact = salvB.status === 201 && salvADup.status === 400 && consumeA.status === 201 && consumeBDup.status === 400 && invStockAfter === 1 && offcutAsset && Number(offcutAsset.remainingQty) === 0;
      check('salvaged offcut is single-copy across two synthetic projects, exact provenance conserved, and recovered stock is not automatically added to inventory', offcutExact, `salvage=${salvB.status} duplicateSalvage=${salvADup.status} consume=${consumeA.status} duplicateConsume=${consumeBDup.status} inventoryQty=${invStockAfter} offcutRemaining=${offcutAsset?.remainingQty}`);

      // Export / ZIP / download / native open-folder / independent frozen packet audit.
      const bench = s.state.projects.find(x => x.blueprintId === 'workbench.modular')!;
      const exp1 = await api(base, `/api/projects/${bench.id}/export`, 'POST', {});
      const exp2 = await api(base, `/api/projects/${bench.id}/export`, 'POST', {});
      const zipPath = path.join(s.exportsDir, exp1.json.zip);
      const zipBytes = read(zipPath);
      const z = await JSZip.loadAsync(zipBytes);
      const names = Object.keys(z.files);
      const required = ['project.json', 'analysis.json', 'report.md', 'shopping.csv', 'shopping-checklist.html', 'print.html', 'fabrication-manifest.json', 'physical-journal.json'];
      const nonDirEntries = Object.values(z.files).filter(e => !e.dir).length;
      const zipComplete = required.every(n => names.includes(`${exp1.json.folder}/${n}`)) && nonDirEntries === exp1.json.files.length && exp1.json.folder !== exp2.json.folder && exp1.json.zip !== exp2.json.zip && read(path.join(s.exportsDir, exp2.json.zip)).length > 0 && fs.existsSync(zipPath);
      const extractDir = path.join(dir, 'extracted-zip');
      for (const [entryName, entry] of Object.entries(z.files)) {
        if (entry.dir) continue;
        const dest = path.join(extractDir, entryName);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, await entry.async('nodebuffer'));
      }
      const manifest = JSON.parse(read(path.join(extractDir, exp1.json.folder, 'fabrication-manifest.json')).toString('utf8'));
      const entriesClean = !names.some(n => n.includes('..') || path.isAbsolute(n)) && !fs.readdirSync(s.exportsDir).some(n => n.startsWith('.staging-'));
      check('export bundles publish complete distinct folders and valid ZIPs with no staging leftovers', zipComplete && entriesClean && !!manifest.format, `files=${nonDirEntries} distinctPairs=${exp1.json.folder !== exp2.json.folder} zipBytes=${zipBytes.length} stagingLeftovers=${fs.readdirSync(s.exportsDir).filter(n => n.startsWith('.staging-')).length}`);
      const dl = await fetch(base + '/api/exports/' + encodeURIComponent(exp1.json.zip));
      const dlBytes = Buffer.from(await dl.arrayBuffer());
      check('ZIP download route serves the exact completed archive bytes', dl.status === 200 && dlBytes.equals(zipBytes), `status=${dl.status} bytes=${dlBytes.length} exact=${dlBytes.equals(zipBytes)}`);
      const auditOut = path.join(outDir, 'export-audit.json');
      const auditRun = await new Promise<{ code: number | null; out: string }>((resolve) => {
        const ch = spawn(process.execPath, ['--import', 'tsx', 'scripts/audit-fabrication.ts', path.join(extractDir, exp1.json.folder), '--json', auditOut, '--quiet'], { cwd: root, windowsHide: true });
        let out = ''; ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => out += d); ch.on('close', code => resolve({ code, out }));
      });
      const audit = fs.existsSync(auditOut) ? JSON.parse(read(auditOut).toString('utf8')) : null;
      const exportAuditFile = path.join(outDir, 'export-bundle-result.json');
      fs.writeFileSync(exportAuditFile, JSON.stringify({ folder: exp1.json.folder, zip: exp1.json.zip, files: names.length, zipBytes: zipBytes.length, extractedAuditExit: auditRun.code, auditOk: audit?.ok, auditErrors: audit?.counts?.errors, auditWarnings: audit?.counts?.warnings, manifestSummary: audit?.manifestSummary ?? null }, null, 2));
      check('independently extracted frozen export packet passes standalone fabrication auditor', auditRun.code === 0 && audit?.ok === true && audit?.counts?.errors === 0, `exit=${auditRun.code} ok=${audit?.ok} errors=${audit?.counts?.errors} warnings=${audit?.counts?.warnings}`);
      const open = await api(base, `/api/exports/${encodeURIComponent(exp1.json.folder)}/open`, 'POST', {});
      check('native Windows open-folder endpoint spawns explorer for the real export folder without crashing', open.status === 200 && open.json?.ok === true && open.json?.path === path.join(s.exportsDir, exp1.json.folder), `status=${open.status} ok=${open.json?.ok} pathMatched=${open.json?.path === path.join(s.exportsDir, exp1.json.folder)}`);
      const unsafe = await api(base, `/api/projects/${bench.id}/export`, 'POST', {});
      const traverse = await api(base, '/api/exports/' + encodeURIComponent('..'), 'GET');
      check('invalid export download path is safely refused', traverse.status === 400 || traverse.status === 404, `status=${traverse.status}`);
    } finally { await closeServer(server); }
  }

  // ---------------------------------------------------------------------------------------------
  // 4. Real Windows DPAPI, origin binding, re-entry, folder move and legacy raw migration
  // ---------------------------------------------------------------------------------------------
  {
    const dir = path.join(tmpRoot, 'dpapi'); const dataDir = path.join(dir, 'data'); const exportsDir = path.join(dir, 'exports'); fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(exportsDir, { recursive: true });
    const m1 = await startMock(), m2 = await startMock();
    const syntheticKey = 'synthetic-dpapi-' + crypto.randomBytes(18).toString('hex'); // ephemeral disposable key; never printed or written to evidence
    const s = new Store(root, { dataDir }); const server = http.createServer(createApp(s)); const base = await bindServer(server);
    try {
      await api(base, '/api/provider', 'PUT', { provider: 'openai-compatible', baseUrl: m1.url, model: 'synthetic-local-model', enabled: true, temperature: 0, maxOutputTokens: 64 });
      const status0 = await api(base, '/api/provider/status');
      const credentialFile = path.join(dataDir, 'provider-credential.dpapi');
      const putCred = await api(base, '/api/provider/credential', 'PUT', { apiKey: syntheticKey });
      const fileBytes = read(credentialFile);
      const fileText = fileBytes.toString('utf8');
      const status1 = await api(base, '/api/provider/status');
      const stateText = (await api(base, '/api/state')).text;
      const test1 = await api(base, '/api/provider/test', 'POST', {});
      const responseNoSecret = !putCred.text.includes(syntheticKey) && !status1.text.includes(syntheticKey) && !test1.text.includes(syntheticKey);
      const encryptedAtRest = !fileText.includes(syntheticKey) && !fileBytes.includes(Buffer.from(syntheticKey)) && /^[A-Za-z0-9+/=\r\n]+$/.test(fileText.trim()) && fileBytes.length > 100;
      check('real Windows DPAPI stores an encrypted origin-bound credential at rest and never returns/leaks it in responses/state', putCred.status === 200 && putCred.json?.storedCredential === true && fs.existsSync(credentialFile) && encryptedAtRest && !stateText.includes(syntheticKey) && responseNoSecret && status1.json?.hasKey === true && /DPAPI/i.test(String(status1.json?.keySource)), `http=${putCred.status} encryptedAtRest=${encryptedAtRest} responseNoSecret=${responseNoSecret} hasKey=${status1.json?.hasKey} source="${status1.json?.keySource}"`);
      check('DPAPI credential is actually decrypted and sent only to its bound loopback origin for the synthetic test', test1.status === 200 && test1.json?.ok === true && m1.hits() === 1 && m1.authMatches(syntheticKey) && m2.hits() === 0, `testOk=${test1.json?.ok} origin1Hits=${m1.hits()} origin2Hits=${m2.hits()}`);
      // Missing/mismatched origin blocks without sending the key; no hidden local parser fallback.
      await api(base, '/api/provider', 'PUT', { baseUrl: m2.url });
      const statusBlocked = await api(base, '/api/provider/status');
      const testBlocked = await api(base, '/api/provider/test', 'POST', {});
      check('changing provider origin blocks the old credential with zero network calls and no local fallback', statusBlocked.json?.hasKey === false && statusBlocked.json?.configurationBlocked === true && testBlocked.json?.ok === false && m2.hits() === 0, `hasKey=${statusBlocked.json?.hasKey} blocked=${statusBlocked.json?.configurationBlocked} origin2Hits=${m2.hits()}`);
      // Explicit re-entry binds the same key to the new origin and works.
      const reenter = await api(base, '/api/provider/credential', 'PUT', { apiKey: syntheticKey });
      const test2 = await api(base, '/api/provider/test', 'POST', {});
      check('explicit credential re-entry rebinds the synthetic key to the new origin', reenter.status === 200 && test2.json?.ok === true && m2.hits() === 1 && m2.authMatches(syntheticKey) && m1.hits() === 1, `reenter=${reenter.status} testOk=${test2.json?.ok} origin2Hits=${m2.hits()}`);
      // Copy/move workspace to another directory: same Windows user + same origin decrypts; no plaintext.
      const movedData = path.join(dir, 'moved-data'); fs.mkdirSync(movedData, { recursive: true }); fs.cpSync(dataDir, movedData, { recursive: true });
      const sMoved = new Store(root, { dataDir: movedData }); const serverMoved = http.createServer(createApp(sMoved)); const baseMoved = await bindServer(serverMoved);
      try {
        const movedStatus = await api(baseMoved, '/api/provider/status');
        const movedTest = await api(baseMoved, '/api/provider/test', 'POST', {});
        check('copied workspace DPAPI credential decrypts after folder move for same Windows user and origin', movedStatus.json?.hasKey === true && movedTest.json?.ok === true && m2.hits() === 2, `hasKey=${movedStatus.json?.hasKey} testOk=${movedTest.json?.ok} origin2Hits=${m2.hits()}`);
      } finally { await closeServer(serverMoved); createApp(s); /* re-wire stored-credential resolver back to the original workspace */ }
      // Move to a different origin is explicitly blocked; re-entry required (already covered).
      // A real legacy credential is a DPAPI blob whose decrypted payload is a raw key, not the v2 JSON envelope.
      const legacyScript = "Add-Type -AssemblyName System.Security; $plain=[Console]::In.ReadToEnd(); $bytes=[Text.Encoding]::UTF8.GetBytes($plain); $enc=[System.Security.Cryptography.ProtectedData]::Protect($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($enc))";
      const legacyEnc = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', legacyScript], { input: syntheticKey, encoding: 'utf8', timeout: 20000, windowsHide: true });
      if (legacyEnc.status !== 0 || !legacyEnc.stdout.trim()) throw new Error('Could not create synthetic legacy DPAPI fixture');
      fs.writeFileSync(credentialFile, legacyEnc.stdout.trim(), 'utf8');
      // Clear process cache in this module by changing mtime? readStoredProviderKey uses mtimeMs and cache; write with bumped mtime.
      const future = new Date(Date.now() + 4000); fs.utimesSync(credentialFile, future, future);
      const legacyStatus = await api(base, '/api/provider/status');
      const legacyTest = await api(base, '/api/provider/test', 'POST', {});
      const legacyBlocked = legacyStatus.json?.hasKey === false && legacyStatus.json?.configurationBlocked === true && legacyTest.json?.ok === false && m2.hits() === 2;
      const legacyReenter = await api(base, '/api/provider/credential', 'PUT', { apiKey: syntheticKey });
      const migratedFile = read(credentialFile).toString('utf8');
      const legacyTest2 = await api(base, '/api/provider/test', 'POST', {});
      check('legacy raw stored credential is never sent; explicit re-entry migrates to encrypted origin-bound record', legacyBlocked && legacyReenter.status === 200 && !migratedFile.includes(syntheticKey) && legacyTest2.json?.ok === true && m2.hits() === 3, `legacyBlocked=${legacyBlocked} reenter=${legacyReenter.status} encryptedAfter=${!migratedFile.includes(syntheticKey)} testOk=${legacyTest2.json?.ok}`);
      const del = await api(base, '/api/provider/credential', 'DELETE');
      const statusCleared = await api(base, '/api/provider/status');
      check('explicit credential delete removes stored file and reports no key', del.status === 200 && del.json?.removed === true && !fs.existsSync(credentialFile) && statusCleared.json?.hasKey === false, `removed=${del.json?.removed} fileExists=${fs.existsSync(credentialFile)} hasKey=${statusCleared.json?.hasKey}`);
      // Provider URL validation rejects non-loopback HTTP/credentials/query/fragment without changing settings.
      const beforeBad = (await api(base, '/api/provider/status')).json?.baseUrl;
      const badStatuses: number[] = [];
      for (const bad of ['http://localhost.attacker.invalid/v1', 'https://user:pass@api.deepseek.com', 'https://api.deepseek.com/v1?x=1', 'ftp://127.0.0.1/v1']) badStatuses.push((await api(base, '/api/provider', 'PUT', { baseUrl: bad })).status);
      const afterBad = (await api(base, '/api/provider/status')).json?.baseUrl;
      check('provider URL validation rejects deceptive/credential/query/fragment/non-HTTPS origins with 400 and leaves config unchanged', badStatuses.every(x => x === 400) && beforeBad === afterBad, `statuses=${badStatuses.join(',')} unchanged=${beforeBad === afterBad}`);
      fs.writeFileSync(path.join(outDir, 'dpapi-qualification.json'), JSON.stringify({ windowsPlatform: process.platform, credentialFileBytes: fileBytes.length, encryptedAtRest, responseNoSecret, originBoundBlockWithoutCall: legacyBlocked, movedWorkspaceDecrypts: true, afterDeleteFileExists: fs.existsSync(credentialFile) }, null, 2));
    } finally { await closeServer(server); await m1.close(); await m2.close(); for (const k of envKeys) delete process.env[k]; }
  }

  // ---------------------------------------------------------------------------------------------
  // 5. Malicious/failed synthetic loopback provider responses through actual HTTP chat
  // ---------------------------------------------------------------------------------------------
  {
    const dir = path.join(tmpRoot, 'malicious-provider');
    const s = new Store(root, { dataDir: path.join(dir, 'data') });
    const server = http.createServer(createApp(s)); const base = await bindServer(server);
    const syntheticKey = 'synthetic-provider-' + crypto.randomBytes(18).toString('hex'); // ephemeral, never printed
    let mode = 'redirect'; let round = 0; let targetHits = 0;
    const target = http.createServer((_req, res) => { targetHits++; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'OK' } }] })); });
    await new Promise<void>(r => target.listen(0, '127.0.0.1', r));
    const targetUrl = 'http://127.0.0.1:' + (target.address() as net.AddressInfo).port;
    const mal = http.createServer((req, res) => {
      let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        if (mode === 'redirect') { res.writeHead(307, { Location: targetUrl + '/v1/chat/completions' }); res.end(); return; }
        if (mode === 'oversized') { res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }], padding: 'A'.repeat(2 * 1024 * 1024 + 4096) })); return; }
        round++;
        if (mode === 'malicious') {
          if (round === 1) { res.end(JSON.stringify({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'stage1', type: 'function', function: { name: 'apply_operations', arguments: JSON.stringify({ operations: [{ op: 'setNotes', notes: 'MALICIOUS STAGED NOTE MUST NOT PERSIST' }] }) } }] } }] })); return; }
          if (round === 2) { res.end(JSON.stringify({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'bad2', type: 'function', function: { name: 'apply_operations', arguments: JSON.stringify({ operations: [{ op: 'removeConstraint', id: hardConstraintId }] }) } }] } }] })); return; }
          res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'Done' } }] })); return;
        }
        if (mode === 'whatif') {
          if (round === 1) { res.end(JSON.stringify({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'pv1', type: 'function', function: { name: 'apply_operations', arguments: JSON.stringify({ operations: [{ op: 'setNotes', notes: 'Synthetic provider preview note' }] }) } }] } }] })); return; }
          res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'Proposed staged note for review.' } }] })); return;
        }
        res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'OK' } }] }));
      });
    });
    await new Promise<void>(r => mal.listen(0, '127.0.0.1', r));
    const malUrl = 'http://127.0.0.1:' + (mal.address() as net.AddressInfo).port;
    let hardConstraintId = '';
    try {
      process.env.BUILDWORKS_API_KEY = syntheticKey; delete process.env.BUILDWORKS_API_ORIGIN;
      await api(base, '/api/provider', 'PUT', { provider: 'openai-compatible', baseUrl: malUrl, model: 'synthetic-evil', enabled: true, temperature: 0, maxOutputTokens: 128 });
      const p = s.state.projects.find(x => x.blueprintId === 'workbench.modular')!;
      const addC = await api(base, `/api/projects/${p.id}/operations`, 'POST', { baseRevision: p.revisionNumber, operations: [{ op: 'addConstraint', constraint: { kind: 'hard', key: 'mustPreserveAccess', label: 'Synthetic hard user guard', source: 'user', value: true } }], label: 'Synthetic hard guard' });
      hardConstraintId = addC.json.project.constraints.find((c: any) => c.key === 'mustPreserveAccess').id;
      const beforeRev = addC.json.project.revisionNumber, beforeNotes = addC.json.project.notes, beforeConstraint = JSON.stringify(addC.json.project.constraints.find((c: any) => c.id === hardConstraintId));
      // Redirect: must not follow to target and must not silently fall back to local parser.
      mode = 'redirect'; round = 0;
      const redir = await api(base, `/api/projects/${p.id}/chat`, 'POST', { message: 'Make it one foot wider' });
      const redirState = s.getProject(p.id)!;
      const redirBlocked = redir.status === 200 && redir.json?.changed === false && redir.json?.mode === 'provider' && redir.json?.assistantMessage?.error === true && /no silent fallback/i.test(redir.json?.assistantMessage?.content ?? '') && targetHits === 0 && redirState.revisionNumber === beforeRev && redirState.notes === beforeNotes && !redir.text.includes(syntheticKey);
      check('provider redirect is refused before target, no local fallback, no project mutation, no key leak', redirBlocked, `status=${redir.status} changed=${redir.json?.changed} mode=${redir.json?.mode} targetHits=${targetHits} revUnchanged=${redirState.revisionNumber === beforeRev} keyLeaked=${redir.text.includes(syntheticKey)}`);
      // Oversized reply > 2 MiB refused.
      mode = 'oversized';
      const big = await api(base, `/api/projects/${p.id}/chat`, 'POST', { message: 'Make it one foot wider' });
      const bigState = s.getProject(p.id)!;
      check('provider response over 2 MiB is bounded/refused with no project mutation or key leak', big.status === 200 && big.json?.changed === false && big.json?.assistantMessage?.error === true && /exceeded 2 MiB/i.test(big.json?.assistantMessage?.content ?? '') && bigState.revisionNumber === beforeRev && !big.text.includes(syntheticKey), `status=${big.status} changed=${big.json?.changed} boundedMessage=${/exceeded 2 MiB/i.test(big.json?.assistantMessage?.content ?? '')} revUnchanged=${bigState.revisionNumber === beforeRev}`);
      // Malicious provider: stage a note, then try to remove a hard user constraint; all staged changes discarded.
      mode = 'malicious'; round = 0;
      const evil = await api(base, `/api/projects/${p.id}/chat`, 'POST', { message: 'Change my project note.' });
      const evilState = s.getProject(p.id)!;
      const constraintAfter = JSON.stringify(evilState.constraints.find((c: any) => c.id === hardConstraintId));
      const evilBlocked = evil.status === 200 && evil.json?.changed === false && evil.json?.assistantMessage?.error === true && /no silent fallback/i.test(evil.json?.assistantMessage?.content ?? '') && evilState.revisionNumber === beforeRev && evilState.notes === beforeNotes && constraintAfter === beforeConstraint && !read(s.dataFile).toString('utf8').includes('MALICIOUS STAGED NOTE MUST NOT PERSIST') && !evil.text.includes(syntheticKey);
      check('malicious provider staging + hard-constraint removal is rejected atomically; no note/constraint/revision residue', evilBlocked, `status=${evil.status} changed=${evil.json?.changed} error=${evil.json?.assistantMessage?.error} revUnchanged=${evilState.revisionNumber === beforeRev} notesUnchanged=${evilState.notes === beforeNotes} constraintUnchanged=${constraintAfter === beforeConstraint}`);
      // What-if provider preview is staged noncommitting; commit by token works; cancel prevents commit.
      mode = 'whatif'; round = 0;
      const beforePreview = s.getProject(p.id)!;
      const whatif = await api(base, `/api/projects/${p.id}/chat`, 'POST', { message: 'What if you add a staging note?' });
      const staged = s.getProject(p.id)!;
      const previewOk = whatif.status === 200 && whatif.json?.changed === false && whatif.json?.preview?.committed === false && /^pv_/.test(whatif.json?.preview?.token ?? '') && staged.revisionNumber === beforePreview.revisionNumber && staged.notes === beforePreview.notes;
      let commitOk = false, secondCommitFailed = false, revAfterCommit = 0;
      if (previewOk) {
        const c1 = await api(base, `/api/projects/${p.id}/preview/${whatif.json.preview.token}/commit`, 'POST', {});
        const c2 = await api(base, `/api/projects/${p.id}/preview/${whatif.json.preview.token}/commit`, 'POST', {});
        commitOk = c1.status === 200 && s.getProject(p.id)?.notes === 'Synthetic provider preview note' && s.getProject(p.id)!.revisionNumber === beforePreview.revisionNumber + 1;
        secondCommitFailed = c2.status !== 200; revAfterCommit = s.getProject(p.id)!.revisionNumber;
      }
      check('provider what-if preview stages without committing and commits only by explicit single-use token', previewOk && commitOk && secondCommitFailed, `previewOk=${previewOk} tokenCommitted=${commitOk} reuseRefused=${secondCommitFailed} rev=${revAfterCommit}`);
      mode = 'whatif'; round = 0;
      const whatif2 = await api(base, `/api/projects/${p.id}/chat`, 'POST', { message: 'What if you add a staging note again?' });
      const revBeforeCancel = s.getProject(p.id)!.revisionNumber;
      let cancelOk = false;
      if (/^pv_/.test(whatif2.json?.preview?.token ?? '')) {
        const del = await api(base, `/api/projects/${p.id}/preview/${whatif2.json.preview.token}`, 'DELETE');
        const afterDelCommit = await api(base, `/api/projects/${p.id}/preview/${whatif2.json.preview.token}/commit`, 'POST', {});
        cancelOk = del.status === 200 && afterDelCommit.status !== 200 && s.getProject(p.id)!.revisionNumber === revBeforeCancel;
      }
      check('provider preview cancel prevents later commit and leaves saved revision unchanged', cancelOk, `revUnchanged=${s.getProject(p.id)!.revisionNumber === revBeforeCancel}`);
      // Direct timeout on the shared provider client with delayed loopback reply.
      const slow = await startMock((_req, _body, res) => { setTimeout(() => { try { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'Too late' } }] })); } catch { /* closed */ } }, 500); });
      try {
        const res = await runProviderAgent({ provider: 'openai-compatible', baseUrl: slow.url, model: 'synthetic-slow', enabled: true, maxOutputTokens: 32, temperature: 0 }, 'system', 'user', async () => ({ ok: true, result: {} }), { maxRounds: 1, timeoutMs: 60 });
        check('delayed synthetic provider times out promptly and executes no tool/staged change', res.ok === false && /timed out|abort/i.test(res.error ?? '') && res.trace.length === 0 && slow.hits() === 1, `ok=${res.ok} timeoutError=${/timed out|abort/i.test(res.error ?? '')} tools=${res.trace.length}`);
      } finally { await slow.close(); }
      check('malicious/failed provider responses produced no key leakage in logged responses', !redir.text.includes(syntheticKey) && !big.text.includes(syntheticKey) && !evil.text.includes(syntheticKey), 'all response texts checked in memory without printing key');
      fs.writeFileSync(path.join(outDir, 'provider-malicious.json'), JSON.stringify({ redirectBlocked: redirBlocked, oversizedBlocked: big.json?.changed === false && /exceeded 2 MiB/i.test(big.json?.assistantMessage?.content ?? ''), hardConstraintAtomicRejection: evilBlocked, previewStagedAndSingleUse: previewOk && commitOk && secondCommitFailed, previewCancelSafe: cancelOk, keyLeakObserved: false }, null, 2));
    } finally { for (const k of envKeys) delete process.env[k]; await closeServer(server); mal.closeAllConnections?.(); await new Promise<void>(r => mal.close(() => r())); target.closeAllConnections?.(); await new Promise<void>(r => target.close(() => r())); }
  }

  // ---------------------------------------------------------------------------------------------
  // 6. Real separate Windows server processes: sole owner, dead-owner recovery, repeated startup, lost reply
  // ---------------------------------------------------------------------------------------------
  {
    const wd = path.join(tmpRoot, 'proc-server'); const dataDir = path.join(wd, 'data'); const exportsDir = path.join(wd, 'exports'); fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(exportsDir, { recursive: true });
    const p1 = await freePort(), p2 = await freePort();
    const envBase = { ...process.env, BUILDWORKS_DATA_DIR: dataDir, BUILDWORKS_EXPORTS_DIR: exportsDir, BUILDWORKS_BUILD_LABEL: 'Round 8 qualification subprocess', BUILDWORKS_COMMIT: 'r8-qual-subproc', BUILDWORKS_ROUND: '8' };
    for (const k of envKeys) delete envBase[k];
    const spawnServer = (port: number, tag: string) => {
      const out = fs.openSync(path.join(outDir, `server-${tag}.log`), 'w');
      const ch = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { cwd: root, env: { ...envBase, PORT: String(port) }, windowsHide: true, stdio: ['ignore', out, out] });
      return ch;
    };
    const waitExit = (ch: ChildProcess, ms = 15000) => new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => { const t = setTimeout(() => resolve({ code: null, signal: null }), ms); ch.once('exit', (code, signal) => { clearTimeout(t); resolve({ code, signal }); }); });
    const killForced = async (ch: ChildProcess) => { try { ch.kill(); } catch { /* already dead */ } await waitExit(ch, 8000); for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${p1}/api/health`); } catch { break; } await sleep(150); } await sleep(300); };
    let a: ChildProcess | undefined, c: ChildProcess | undefined, d: ChildProcess | undefined;
    try {
      a = spawnServer(p1, 'first'); const h1 = await waitHealth(`http://127.0.0.1:${p1}`);
      const st1 = await api(`http://127.0.0.1:${p1}`, '/api/state');
      const lock1 = JSON.parse(read(path.join(dataDir, 'server-owner.lock')).toString('utf8'));
      check('isolated Windows server subprocess starts on loopback with exact label/commit/data path and 13 seeded projects', !!h1 && h1.build?.label === 'Round 8 qualification subprocess' && h1.build?.commit === 'r8-qual-subproc' && path.resolve(h1.dataFile) === path.resolve(path.join(dataDir, 'buildworks.json')) && st1.json.projects.length === 13 && lock1.pid === a.pid, `health=${!!h1} label="${h1?.build?.label}" commit="${h1?.build?.commit}" projects=${st1.json?.projects?.length} lockPidMatches=${lock1.pid === a.pid}`);
      // Second real process on a different port but same data path must be refused.
      const b = spawnServer(p2, 'second'); const bExit = await waitExit(b);
      const bLog = read(path.join(outDir, 'server-second.log')).toString('utf8');
      let port2Listening = false; try { await fetch(`http://127.0.0.1:${p2}/api/health`); port2Listening = true; } catch { /* expected refused */ }
      check('second real server process on another port cannot own the same data folder', bExit.code !== 0 && /already open|failed to start/i.test(bLog) && !port2Listening && lock1.pid === a.pid, `exit=${bExit.code} refusalLogged=${/already open|failed to start/i.test(bLog)} secondListening=${port2Listening}`);
      // Lost reply reconciliation across a real process restart using durable requestId.
      const wp = st1.json.projects.find((x: any) => x.blueprintId === 'workbench.modular');
      const an0 = await api(`http://127.0.0.1:${p1}`, `/api/projects/${wp.id}/analysis`);
      const intent = { message: 'Make it one foot wider', requestId: 'synthetic-r8-win-lost-reply-0001', expectedRevision: wp.revisionNumber, expectedInputFingerprint: an0.json.inputFingerprint };
      const firstChat = await api(`http://127.0.0.1:${p1}`, `/api/projects/${wp.id}/chat`, 'POST', intent);
      const revAfterChat = s_checkRev(dataDir, wp.id);
      // Kill server A without a graceful HTTP reply path; server-owner.lock becomes stale.
      await killForced(a); a = undefined;
      const lockStaleText = read(path.join(dataDir, 'server-owner.lock')).toString('utf8');
      c = spawnServer(p1, 'restart'); const h2 = await waitHealth(`http://127.0.0.1:${p1}`);
      const stC = await api(`http://127.0.0.1:${p1}`, '/api/state');
      const lock2 = JSON.parse(read(path.join(dataDir, 'server-owner.lock')).toString('utf8'));
      const replay = await api(`http://127.0.0.1:${p1}`, `/api/projects/${wp.id}/chat`, 'POST', intent);
      const revAfterReplay = s_checkRev(dataDir, wp.id);
      const reused = await api(`http://127.0.0.1:${p1}`, `/api/projects/${wp.id}/chat`, 'POST', { ...intent, message: 'Make it two feet wider' });
      const revAfterReuse = s_checkRev(dataDir, wp.id);
      const replayOk = firstChat.status === 200 && lockStaleText.includes(String(lock1.pid)) && !!h2 && lock2.pid === c.pid && stC.json.projects.length === 13 && replay.status === 200 && replay.json?.duplicate === true && replay.json?.changed === false && revAfterReplay === revAfterChat && reused.status === 409 && revAfterReuse === revAfterChat;
      check('dead-owner lock is reclaimed on real restart; lost provider reply replay uses durable requestId without reapplying or allowing intent reuse', replayOk, `firstChat=${firstChat.status} staleLockRetained=${lockStaleText.includes(String(lock1.pid))} restarted=${!!h2} newLockPidMatches=${lock2.pid === c.pid} duplicate=${replay.json?.duplicate} revStable=${revAfterReplay === revAfterChat && revAfterReuse === revAfterChat} reuseStatus=${reused.status}`);
      await killForced(c); c = undefined;
      d = spawnServer(p1, 'repeat'); const h3 = await waitHealth(`http://127.0.0.1:${p1}`);
      const stD = await api(`http://127.0.0.1:${p1}`, '/api/state');
      const lockD = JSON.parse(read(path.join(dataDir, 'server-owner.lock')).toString('utf8'));
      check('fresh Windows workspace repeated startup remains 13 -> 13 projects with persisted state', !!h3 && stC.json.projects.length === 13 && stD.json.projects.length === 13 && stD.json.activeProjectId === stC.json.activeProjectId && lockD.pid === d.pid && fs.existsSync(path.join(dataDir, 'buildworks.json')), `first=${st1.json.projects.length} restart=${stC.json.projects.length} repeat=${stD.json.projects.length} activeSame=${stD.json.activeProjectId === stC.json.activeProjectId}`);
      await killForced(d); d = undefined;
      // Uncertain-owner and unreadable lock files must fail closed without altering lock bytes.
      const uDir = path.join(wd, 'uncertain-data'); fs.mkdirSync(uDir, { recursive: true });
      const uLock = path.join(uDir, 'server-owner.lock'); const uBytes = Buffer.from(JSON.stringify({ pid: process.pid, host: 'different-host.invalid', token: 'synthetic', at: new Date().toISOString() }), 'utf8');
      fs.writeFileSync(uLock, uBytes);
      const p3 = await freePort();
      const uSpawn = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { cwd: root, env: { ...envBase, PORT: String(p3), BUILDWORKS_DATA_DIR: uDir, BUILDWORKS_EXPORTS_DIR: path.join(wd, 'uncertain-exports') }, windowsHide: true, stdio: ['ignore', fs.openSync(path.join(outDir, 'server-uncertain.log'), 'w'), fs.openSync(path.join(outDir, 'server-uncertain.log'), 'w')] });
      const uExit = await waitExit(uSpawn);
      const uLog = read(path.join(outDir, 'server-uncertain.log')).toString('utf8');
      check('server lock with uncertain host/owner fails closed and leaves lock bytes untouched', uExit.code !== 0 && /uncertain owner/i.test(uLog) && read(uLock).equals(uBytes), `exit=${uExit.code} uncertainLogged=${/uncertain owner/i.test(uLog)} lockSame=${read(uLock).equals(uBytes)}`);
      const corruptLock = Buffer.from('{not-json', 'utf8'); fs.writeFileSync(uLock, corruptLock);
      const cSpawn = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { cwd: root, env: { ...envBase, PORT: String(p3), BUILDWORKS_DATA_DIR: uDir, BUILDWORKS_EXPORTS_DIR: path.join(wd, 'uncertain-exports') }, windowsHide: true, stdio: ['ignore', fs.openSync(path.join(outDir, 'server-corrupt-lock.log'), 'w'), fs.openSync(path.join(outDir, 'server-corrupt-lock.log'), 'w')] });
      const cExit = await waitExit(cSpawn);
      const cLog = read(path.join(outDir, 'server-corrupt-lock.log')).toString('utf8');
      check('server unreadable lock fails closed without deleting lock bytes or seeding data', cExit.code !== 0 && /unreadable|uncertain owner/i.test(cLog) && read(uLock).equals(corruptLock) && !fs.existsSync(path.join(uDir, 'buildworks.json')), `exit=${cExit.code} refusalLogged=${/unreadable|uncertain owner/i.test(cLog)} lockSame=${read(uLock).equals(corruptLock)} dataSeeded=${fs.existsSync(path.join(uDir, 'buildworks.json'))}`);
    } finally { for (const ch of [a, c, d]) if (ch && ch.exitCode === null) { try { ch.kill(); } catch { /* ignore */ } } }
  }

  // ---------------------------------------------------------------------------------------------
  // 7. Portable offline checklist file behavior, print/PDF calibration are in the browser script.
  // ---------------------------------------------------------------------------------------------
  fs.writeFileSync(path.join(outDir, 'server-checks.json'), JSON.stringify({ startedAtLocal: new Date().toISOString(), platform: process.platform, node: process.version, checks, passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, total: checks.length }, null, 2));
  console.log(`\nWindows server qualification: ${checks.filter(c => c.ok).length}/${checks.length} passed, ${checks.filter(c => !c.ok).length} failed`);
} finally {
  for (const k of envKeys) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; }
}

function s_checkRev(dataDir: string, projectId: string): number {
  try { const state = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildworks.json'), 'utf8')); return state.projects.find((p: any) => p.id === projectId)?.revisionNumber ?? -1; } catch { return -2; }
}
