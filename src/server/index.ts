import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import type { Analysis, LibraryItem, Project, PurchaseCatalogItem } from '../engine/types';
import { analyzeProject } from '../engine/analyze';
import { analysisInputFingerprint, releaseSummary } from '../engine/readiness';
import { applyOperations, OperationError, type Operation } from '../engine/operations';
import { createEmptyProject, createProjectFromBlueprint } from '../engine/templates';
import { createLibrarySnapshot } from '../engine/library';
import { buildPrintHtml, buildReportMarkdown, cutListCsv, cutMapCsv, shoppingChecklistMarkdown, shoppingCsv, buildObj } from '../engine/reports';
import { renderCutMapsSvg, renderDrawingsHtml, renderPlanSvg } from '../engine/drawings';
import { diffStates } from '../engine/diff';
import { createExportBundle } from './exports';
import { buildPortableChecklistHtml, shoppingFingerprint } from '../engine/portableChecklist';
import { Store } from './store';
import { handleChatMessage } from './chat';
import { providerStatus, testProviderConnection, configureStoredProviderKey } from './provider';
import { readStoredProviderKey, saveStoredProviderKey, clearStoredProviderKey } from './credentials';
import { computePreview, generateAlternatives } from '../engine/alternatives';
import { buildPhysicalLedger, planShortCutRecovery, acceptRecoveryOption, physicalSummary, PhysicalJournalError, appendPhysicalEvents, type PhysicalEventInput } from '../engine/physical';
import { buildFabricationManifest, manifestSummaryText } from '../engine/fabricationManifest';
import { auditFabricationPacket } from '../audit/fabricationAudit';
import { renderCutLabelsHtml, renderFloorLayoutTiledHtml, renderCutWorkflowHtml } from '../engine/printables';
import { renderRidgeSectionSvg, renderWallSeatSvg, renderRafterFabricationSvg, renderRafterTemplateHtml } from '../engine/roofDrawings';
import { answerProjectQuestion } from '../engine/qa';
import crypto from 'node:crypto';

const APP_VERSION = '1.0.0';

function safeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'project';
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function createApp(store: Store) {
  configureStoredProviderKey(() => readStoredProviderKey(store.dataDir));
  const BUILD_INFO = {
  label: process.env.BUILDWORKS_BUILD_LABEL || 'Round 7 candidate (local build)',
  commit: process.env.BUILDWORKS_COMMIT || 'working-tree',
  round: Number(process.env.BUILDWORKS_ROUND || 7),
};
const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Loopback/origin protections: only same-origin browser requests from this loopback app are accepted for mutations.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      try {
        const u = new URL(origin);
        const host = req.headers.host ?? '';
        if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname) || u.host !== host) {
          res.status(403).json({ error: 'Cross-origin mutation rejected.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Invalid Origin header.' });
        return;
      }
    }
    next();
  });

  // Non-committing previews live only in this server process; commit is revision-checked and explicit.
  const previews = new Map<string, { token: string; projectId: string; baseRevision: number; baseInputFingerprint: string; label: string; project: Project; analysis: Analysis; changes: string[]; diff: ReturnType<typeof diffStates>; createdAt: string }>();
  const previewCtx = () => ({ library: store.state.library, catalog: catalog(), inventory: inventory() });
  const ledgerFor = (p: Project, a: Analysis) => buildPhysicalLedger(p, a, store.state.inventory, store.journalFor(p.id), store.state.journal ?? []);

  const inventory = () => store.state.inventory;
  const catalog = () => store.state.catalog;
  const analyze = (p: Project): Analysis => analyzeProject(p, inventory(), catalog());
// Analysis memo keyed by project revision + inventory/catalog content. Shed candidate search is
// expensive; repeated operation/preview/diff calls on the same frozen inputs reuse the result.
const analysisMemo = new Map<string, Analysis>();
// Bind to the actual model as well as revision and sourcing inputs; two previews can share a timestamp.
function inputBinding(p: Project): string { return analysisInputFingerprint(p, inventory(), catalog()); }
function analyzeKey(p: Project): string { return crypto.createHash('sha256').update(JSON.stringify([BUILD_INFO.round, p, inventory(), catalog()])).digest('hex'); }
function cachedAnalyze(p: Project): Analysis { const k = analyzeKey(p); const hit = analysisMemo.get(k); if (hit) return hit; const a = analyze(p); analysisMemo.set(k, a); if (analysisMemo.size > 24) { const first = analysisMemo.keys().next().value; if (first) analysisMemo.delete(first); } return a; }
  const getProjectOr404 = (req: Request, res: Response): Project | undefined => {
    const p = store.getProject(String(req.params.id));
    if (!p) {
      res.status(404).json({ error: 'Project not found.' });
      return undefined;
    }
    return p;
  };
  // Optional token preserves CLI/older API callers, while the live UI always supplies it.
  const requireCurrentAnalysisInput = (req: Request, res: Response, p: Project): boolean => {
    const expected = req.body?.expectedInputFingerprint ?? req.query.inputFingerprint;
    if (expected !== undefined && String(expected) !== inputBinding(p)) {
      res.status(409).json({ error: 'Displayed design, catalog or inventory is stale. Refresh the workspace and retry; no changes or frozen evidence were created.' });
      return false;
    }
    const revision = req.body?.expectedRevision ?? req.query.revision;
    if (revision !== undefined && Number(revision) !== p.revisionNumber) {
      res.status(409).json({ error: 'Displayed project revision is stale. Refresh the workspace and retry.' });
      return false;
    }
    return true;
  };


  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'BuildWorks', version: APP_VERSION, time: new Date().toISOString(), activeProjectId: store.state.activeProjectId, dataFile: store.dataFile, build: BUILD_INFO });
  });

  app.get('/api/state', (_req, res) => {
    res.json({ ...store.state, provider: providerStatus(store.state.provider), buildInfo: BUILD_INFO });
  });

  app.get('/api/provider/status', (_req, res) => res.json(providerStatus(store.state.provider)));
  app.put('/api/provider', (req, res, next) => {
    try {
      const body = req.body ?? {};
      const patch: Record<string, unknown> = {};
      for (const k of ['provider', 'baseUrl', 'model', 'maxOutputTokens', 'temperature', 'enabled'] as const) {
        if (k in body) patch[k] = body[k];
      }
      if (patch.provider && !['deepseek', 'openai-compatible'].includes(String(patch.provider))) throw new Error('Provider must be "deepseek" or "openai-compatible".');
      if (patch.baseUrl !== undefined && typeof patch.baseUrl !== 'string') throw new Error('Base URL must be text.');
      if (patch.model !== undefined && (typeof patch.model !== 'string' || !patch.model.trim())) throw new Error('Model must be non-empty text.');
      store.setProvider(patch as never);
      res.json(providerStatus(store.state.provider));
    } catch (e) {
      next(e);
    }
  });
  app.post('/api/provider/test', async (_req, res) => {
    res.json(await testProviderConnection(store.state.provider));
  });

  // Round 5: backend-only credential entry. The key is encrypted with Windows DPAPI in the ignored runtime data folder;
  // it is never returned, logged, stored in workspace state or sent to browser storage.
  app.put('/api/provider/credential', (req, res, next) => {
    try {
      const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
      if (!apiKey) throw new Error('API key cannot be empty.');
      saveStoredProviderKey(store.dataDir, apiKey);
      res.json({ ...providerStatus(store.state.provider), storedCredential: true, message: 'API key stored backend-only (Windows DPAPI, current user). Value never returned to the browser.' });
    } catch (e) { next(e); }
  });
  app.delete('/api/provider/credential', (_req, res, next) => {
    try {
      const removed = clearStoredProviderKey(store.dataDir);
      res.json({ ...providerStatus(store.state.provider), removed: removed.removed });
    } catch (e) { next(e); }
  });

  app.post('/api/projects', (req, res, next) => {
    try {
      const { blueprintId, name, category, empty } = req.body ?? {};
      if (!empty && !blueprintId) throw new Error('blueprintId or empty:true is required.');
      const project = empty ? createEmptyProject({ name: typeof name === 'string' ? name : undefined }) : createProjectFromBlueprint({ blueprintId: String(blueprintId), name: typeof name === 'string' ? name : undefined, category: typeof category === 'string' ? category : undefined });
      const stored = store.addNewProject(project, 'Created from blueprint');
      res.status(201).json({ project: stored, analysis: cachedAnalyze(stored) });
    } catch (e) {
      next(e);
    }
  });

  app.put('/api/projects/:id', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      if (p.locked) throw new Error('Project is locked. Unlock it before saving edits.');
      const patch = req.body?.project;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Direct save requires a project object.');
      const baseRev = Number(req.body?.baseRevision ?? patch.revisionNumber);
      if (baseRev !== p.revisionNumber) { res.status(409).json({ error: 'Direct save requires the current base revision. Reload and retry.' }); return; }
      if (patch.id !== undefined && patch.id !== p.id || patch.schemaVersion !== undefined && patch.schemaVersion !== p.schemaVersion) throw new Error('Direct save cannot change project identity or schema version.');
      const nextProject = { ...p, ...patch, id: p.id, schemaVersion: p.schemaVersion, revisionNumber: p.revisionNumber, locked: false };
      if (!nextProject.design || !Array.isArray(nextProject.design.nodes)) throw new Error('Invalid project design payload.');
      const analysis = cachedAnalyze(nextProject);
      const fatal = analysis.issues.find(i => i.severity === 'error' && /^(composed\.invalid|composed\.untracked|composed\.stock|composed\.unknown)/.test(i.code));
      if (analysis.scene.errors.length || fatal) throw new Error(`Invalid imported model: ${fatal?.message ?? analysis.scene.errors[0].message}`);
      const committed = store.commitProject(nextProject, { expectedBaseRevision: p.revisionNumber, label: 'Direct save', summary: ['Saved project edits'], analysis });
      res.json({ project: committed.project, revision: committed.revision, analysis: { ...analysis, revisionNumber: committed.project.revisionNumber, inputFingerprint: inputBinding(committed.project) } });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/activate', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      store.setActiveProject(p.id);
      res.json({ ok: true, activeProjectId: p.id });
    } catch (e) {
      next(e);
    }
  });

  app.delete('/api/projects/:id', (req, res, next) => {
    try {
      store.deleteProject(String(req.params.id));
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/operations', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const ops = req.body?.operations as Operation[];
      if (!Array.isArray(ops)) throw new Error('operations must be an array.');
      const baseRev = req.body?.baseRevision !== undefined ? Number(req.body.baseRevision) : p.revisionNumber;
      const applied = applyOperations(p, ops, { library: store.state.library, catalog: catalog(), inventory: inventory() });
      const nextAnalysis = cachedAnalyze(applied.project);
      const prevAnalysis = cachedAnalyze(p);
      const committed = store.commitProject({ ...applied.project, lastChangeSummary: applied.changes }, { expectedBaseRevision: baseRev, label: req.body?.label || 'Structured edit', summary: applied.changes, analysis: nextAnalysis });
      const finalAnalysis = { ...nextAnalysis, revisionNumber: committed.project.revisionNumber, inputFingerprint: inputBinding(committed.project) };
      analysisMemo.set(analyzeKey(committed.project), finalAnalysis);
      const diff = diffStates({ project: p, analysis: prevAnalysis }, { project: committed.project, analysis: finalAnalysis });
      res.json({ project: committed.project, revision: committed.revision, analysis: finalAnalysis, changes: applied.changes, added: applied.added, diff });
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------- Round 2: preview, alternatives, Q&A
  app.post('/api/projects/:id/preview', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const ops = req.body?.operations as Operation[];
      if (!Array.isArray(ops)) throw new Error('operations must be an array.');
      const baseRev = req.body?.baseRevision !== undefined ? Number(req.body.baseRevision) : p.revisionNumber;
      if (baseRev !== p.revisionNumber) throw new Error(`Preview base revision ${baseRev} is stale; project is at revision ${p.revisionNumber}. Reload the preview from current state.`);
      const prev = cachedAnalyze(p);
      let preview;
    try { preview = computePreview(p, prev, ops, previewCtx()); }
    catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = err instanceof RangeError || /invalid|range|roof needs more|no supported/i.test(msg) ? 422 : 400;
      res.status(status).json({ error: `Preview validation failed: ${msg}`, validation: { code: 'PREVIEW_GEOMETRY_INVALID', severity: 'error', message: msg }, projectUnchanged: true });
      return;
    }
      const token = `pv_${crypto.randomUUID().slice(0, 10)}`;
      const label = String(req.body?.label || 'What-if preview');
      const rec = { token, projectId: p.id, baseRevision: p.revisionNumber, baseInputFingerprint: inputBinding(p), label, project: preview.project, analysis: preview.analysis, changes: preview.changes, diff: preview.diff, createdAt: new Date().toISOString() };
      previews.set(token, rec);
      res.status(201).json({ token, projectId: p.id, baseRevision: p.revisionNumber, label, createdAt: rec.createdAt, changes: preview.changes, diff: preview.diff, project: preview.project, analysis: preview.analysis, committed: false });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/preview/:token', (req, res, next) => {
    try {
      const rec = previews.get(String(req.params.token));
      if (!rec || rec.projectId !== req.params.id) throw new Error('Preview not found or expired.');
      res.json({ ...rec, committed: false });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/preview/:token/commit', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const rec = previews.get(String(req.params.token));
      if (!rec || rec.projectId !== p.id) throw new Error('Preview not found or expired. Create it again before committing.');
      if (p.revisionNumber !== rec.baseRevision) throw new Error(`Preview conflict: it was based on revision ${rec.baseRevision}, but the project is now at revision ${p.revisionNumber}. Nothing was committed; discard and preview again.`);
      if (inputBinding(p) !== rec.baseInputFingerprint) throw new Error('Preview inputs changed: project/catalog/inventory differs from the displayed preview. Nothing was committed; discard and preview again.');
      const prev = cachedAnalyze(p);
      const committed = store.commitProject({ ...rec.project, lastChangeSummary: rec.changes }, { expectedBaseRevision: rec.baseRevision, label: rec.label, summary: rec.changes, analysis: rec.analysis });
      const analysis = cachedAnalyze(committed.project);
      const diff = diffStates({ project: p, analysis: prev }, { project: committed.project, analysis });
      previews.delete(rec.token);
      res.json({ project: committed.project, revision: committed.revision, analysis, changes: rec.changes, diff, committed: true, token: rec.token });
    } catch (e) {
      next(e);
    }
  });

  app.delete('/api/projects/:id/preview/:token', (req, res, next) => {
    try {
      const rec = previews.get(String(req.params.token));
      if (rec && rec.projectId === req.params.id) previews.delete(rec.token);
      res.json({ ok: true, cancelled: !!rec });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/alternatives', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const a = cachedAnalyze(p);
      const alts = generateAlternatives(p, a, store.state.inventory, catalog()).map(({ preview, analysis, diff, ...rest }) => rest);
      res.json({ revisionNumber: p.revisionNumber, alternatives: alts, note: 'Alternatives are non-committing previews unless committed explicitly. Known checkout deltas exclude unknown-price lines; unknown prices never win as free.' });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/ask', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const a = cachedAnalyze(p);
      const question = String(req.body?.question ?? '');
      const ctx = { selectedPartId: req.body?.selectedPartId, selectedSolidId: req.body?.selectedSolidId, purchaseKey: req.body?.purchaseKey };
      const answer = answerProjectQuestion(p, a, question, ctx);
      res.json({ ...answer, revisionNumber: p.revisionNumber });
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------- Round 2: physical journal & recovery
  app.get('/api/projects/:id/physical', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const a = cachedAnalyze(p);
      const ledger = ledgerFor(p, a);
      res.json({ projectId: p.id, revisionNumber: p.revisionNumber, journal: store.journalFor(p.id), ledger, summary: physicalSummary(ledger, p.id) });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/journal', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const raw = req.body?.events ?? (req.body?.event ? [req.body.event] : undefined);
      if (!Array.isArray(raw) || raw.length === 0) throw new Error('Provide one or more physical events.');
      const inputs = raw.map((e: PhysicalEventInput) => ({ ...e, projectId: p.id }));
      const result = store.appendJournal(p.id, inputs);
      const a = cachedAnalyze(p);
      const ledger = ledgerFor(p, a);
      res.status(201).json({ appended: result.appended, duplicates: result.duplicates, journal: store.journalFor(p.id), ledger, summary: physicalSummary(ledger, p.id), message: `${result.appended.length} physical event(s) recorded${result.duplicates.length ? `; ${result.duplicates.length} duplicate import(s) ignored` : ''}. Design revisions were not changed.` });
    } catch (e) {
      if (e instanceof PhysicalJournalError) res.status(400).json({ error: e.message });
      else next(e);
    }
  });

  app.get('/api/projects/:id/journal/recovery/:shortEventId', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const a = cachedAnalyze(p);
      const plan = planShortCutRecovery(p, a, store.journalFor(p.id), String(req.params.shortEventId), store.state.inventory, catalog(), store.state.journal ?? []);
      res.json({ plan, revisionNumber: p.revisionNumber });
    } catch (e) {
      if (e instanceof PhysicalJournalError) res.status(400).json({ error: e.message });
      else next(e);
    }
  });

  app.post('/api/projects/:id/journal/recovery/:shortEventId', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const a = cachedAnalyze(p);
      const ledger = ledgerFor(p, a);
      const allEvents = [...(store.state.journal ?? [])];
      const plan = planShortCutRecovery(p, a, store.journalFor(p.id), String(req.params.shortEventId), store.state.inventory, catalog(), store.state.journal ?? []);
      if (plan.alreadyRecovered) throw new PhysicalJournalError('This short cut already has a recorded recovery.');
      const optionId = req.body?.optionId ? String(req.body.optionId) : plan.recommendedOptionId;
      if (!optionId) throw new PhysicalJournalError('No feasible recovery option is available.');
      const opt = plan.options.find((o) => o.id === optionId);
      if (!opt) throw new PhysicalJournalError('Recovery option not found.');
      if (!opt.feasible) throw new PhysicalJournalError('That recovery option is not feasible.');
      const evInput: PhysicalEventInput = {
        projectId: p.id,
        kind: 'recover',
        partId: plan.partId,
        unitId: plan.unitId,
        assetId: opt.assetId,
        inventoryId: opt.inventoryId,
        qty: 1,
        note: req.body?.note ? String(req.body.note) : `Recovery selected: ${opt.label}`,
        sourceId: req.body?.sourceId ? String(req.body.sourceId) : undefined,
        payload: { shortEventId: plan.shortEventId, optionKind: opt.kind, optionId: opt.id, assetId: opt.assetId, inventoryId: opt.inventoryId, catalogKey: opt.catalogKey, extraPurchase: opt.kind === 'additional-purchase', extraPurchaseCost: opt.cost, extraPurchaseUnknownPrice: opt.unknownPrice, shortRequirement: plan.required },
      };
      const result = store.appendJournal(p.id, [evInput]);
      const newAnalysis = cachedAnalyze(p);
      const newLedger = ledgerFor(p, newAnalysis);
      res.status(201).json({ appended: result.appended, duplicates: result.duplicates, journal: store.journalFor(p.id), ledger: newLedger, summary: physicalSummary(newLedger, p.id), plan, message: `Recovery recorded: ${opt.label}. ${opt.kind === 'additional-purchase' ? 'This is an extra purchase plan — buy and record the part when acquired.' : 'The selected physical stock/offcut is now consumed and cannot be used twice.'}` });
    } catch (e) {
      if (e instanceof PhysicalJournalError) res.status(400).json({ error: e.message });
      else next(e);
    }
  });

  // Idempotent offline shopping-tick reconciliation (by fingerprint/source id, not a new revision if already applied).
  app.post('/api/projects/:id/shopping/reconcile', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const ticks = req.body?.ticks;
      if (!ticks || typeof ticks !== 'object') throw new Error('Ticks object is required.');
      const fingerprint = String(req.body?.sourceId ?? req.body?.fingerprint ?? crypto.createHash('sha256').update(JSON.stringify(ticks)).digest('hex').slice(0, 16));
      if ((p.progress.appliedTickImports ?? []).includes(fingerprint)) {
        res.json({ project: p, analysis: cachedAnalyze(p), duplicate: true, applied: 0, message: `Tick import ${fingerprint} was already reconciled; nothing changed and no new revision was created.`, fingerprint });
        return;
      }
      const prev = cachedAnalyze(p);
      const ops: Operation[] = [{ op: 'reconcileShoppingTicks', ticks: ticks as Record<string, any>, fingerprint }];
      const applied = applyOperations(p, ops, { library: store.state.library, catalog: catalog(), inventory: inventory() });
      const nextAnalysis = cachedAnalyze(applied.project);
      const committed = store.commitProject({ ...applied.project, lastChangeSummary: applied.changes }, { expectedBaseRevision: p.revisionNumber, label: 'Reconcile offline shopping ticks', summary: applied.changes, analysis: nextAnalysis });
      const analysis = cachedAnalyze(committed.project);
      res.json({ project: committed.project, revision: committed.revision, analysis, diff: diffStates({ project: p, analysis: prev }, { project: committed.project, analysis }), duplicate: false, applied: Object.keys(ticks).length, message: `Reconciled ${Object.keys(ticks).length} tick(s) as revision ${committed.revision.revisionNumber}; idempotency fingerprint ${fingerprint}. Design, quantities and inventory unchanged.`, fingerprint });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/undo', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const before = { project: p, analysis: cachedAnalyze(p) };
      const result = store.undo(p.id);
      if (!result.project) {
        res.status(400).json({ error: result.message });
        return;
      }
      const analysis = cachedAnalyze(result.project);
      res.json({ project: result.project, analysis, message: result.message, diff: diffStates(before, { project: result.project, analysis }) });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/redo', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const before = { project: p, analysis: cachedAnalyze(p) };
      const result = store.redo(p.id);
      if (!result.project) {
        res.status(400).json({ error: result.message });
        return;
      }
      const analysis = cachedAnalyze(result.project);
      res.json({ project: result.project, analysis, message: result.message, diff: diffStates(before, { project: result.project, analysis }) });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/revisions', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const revs = store.listRevisions(p.id).map((r) => ({ id: r.id, revisionNumber: r.revisionNumber, createdAt: r.createdAt, label: r.label, summary: r.summary, analysisSummary: r.analysisSummary, isCurrent: r.revisionNumber === p.revisionNumber }));
      res.json({ revisions: revs, redo: (store.state.redo ?? []).filter((x) => x.projectId === p.id).map((x) => ({ revisionNumber: x.revision.revisionNumber, label: x.revision.label })) });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/revisions/:rev/restore', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const before = { project: p, analysis: cachedAnalyze(p) };
      const target = store.listRevisions(p.id).find((r) => r.id === req.params.rev);
      if (!target) throw new Error('Revision not found.');
      // Restoring previews validation then commits the new revision.
      const restoredAnalysis = cachedAnalyze(target.snapshot);
      const restored = store.restoreRevision(p.id, String(req.params.rev), { analysis: restoredAnalysis });
      const analysis = cachedAnalyze(restored.project);
      res.json({ project: restored.project, revision: restored.revision, analysis, diff: diffStates(before, { project: restored.project, analysis }) });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/fork', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const revId = req.body?.revisionId ? String(req.body.revisionId) : undefined;
      const target = revId ? store.listRevisions(p.id).find((r) => r.id === revId || String(r.revisionNumber) === revId) : store.listRevisions(p.id).find((r) => r.revisionNumber === p.revisionNumber);
      if (revId && !target) throw new Error('Revision not found.');
      const base = target?.snapshot ?? p;
      const analysis = cachedAnalyze(base);
      const fork = store.forkProject(p.id, { name: req.body?.name, revisionId: revId, analysis });
      const forkAnalysis = cachedAnalyze(fork.project);
      res.status(201).json({ project: fork.project, revision: fork.revision, analysis: forkAnalysis, message: `Forked "${p.name}" into "${fork.project.name}".` });
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------- Round 4: in-app independent fabrication audit
  app.get('/api/projects/:id/analysis-context', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res); if (!p) return;
      res.json({ projectId: p.id, revisionNumber: p.revisionNumber, inputFingerprint: inputBinding(p) });
    } catch (e) { next(e); }
  });

  app.get('/api/projects/:id/audit', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const a = cachedAnalyze(p);
      const manifest = buildFabricationManifest(p, a);
      const result = auditFabricationPacket({ manifest, projectJson: { project: p }, shoppingCsv: shoppingCsv(p, a) });
      res.json({ ...result, revisionNumber: p.revisionNumber, manifestSummary: manifestSummaryText(manifest), projectId: p.id, inputFingerprint: inputBinding(p), scope: 'committed-packet-only', readiness: a.readiness, release: { canReleaseShopping: false, canReleaseFabrication: false } });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/audit/correct-preview', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      if (!requireCurrentAnalysisInput(req, res, p)) return;
      const a = cachedAnalyze(p);
      const manifest = buildFabricationManifest(p, a);
      const audit = auditFabricationPacket({ manifest, projectJson: { project: p }, shoppingCsv: shoppingCsv(p, a) });
      const issue = audit.issues.find((i) => i.code === req.body?.code && (!req.body?.unitId || i.unitId === req.body.unitId) && (!req.body?.affected || i.affected === req.body.affected));
      if (!issue) { res.json({ supported: false, message: 'The live committed packet no longer reports that issue; re-run the audit before applying a correction.' }); return; }
      // Narrow, explicit correction planning. Unsupported issue classes return a precise unsupported result; they are never auto-"fixed".
      const env = p.envelope;
      if (env && (issue.code === 'MISSING_WATERPROOFING_ACCESSORY' || issue.code === 'MISSING_REQUIRED_OBLIGATION')) {
        const text = `${issue.affected ?? ''} ${issue.title} ${issue.message}`;
        const keyMatch = /(flashing-roll-4in|drip-edge-10ft|wrb-housewrap-3x100|pond-liner-45mil-8x10|overflow-bulkhead-kit)/.exec(text);
        const key = keyMatch?.[1];
        if (key) {
          const existing = env.requiredAccessories ?? [];
          const merged = existing.some((x) => x.key === key) ? existing : [...existing, { key, qty: 1, reason: `Restored from audit finding ${issue.code}: ${issue.title}` }];
          const ops = [{ op: 'setEnvelope', patch: { requiredAccessories: merged } }];
          res.json({ supported: true, operations: ops, label: `Audit correction preview — restore required accessory ${key}`, summary: `Adds required accessory ${key} to the envelope takeoff. Preview shows cost, cut/purchase diff and any remaining non-accessory findings; nothing is committed until you click Commit preview.` });
          return;
        }
      }
      if (issue.code === 'QUALIFICATION_EVIDENCE_MISSING' || issue.code === 'MATERIAL_QUALIFICATION_FAILED') {
        res.json({ supported: false, message: 'The packet cannot invent a grade, span rating or treatment. Replace the product with documented compliant stock/catalog evidence, then re-export; no automatic corrected revision is offered.' });
        return;
      }
      res.json({ supported: false, message: `No automatic correction is implemented for ${issue.code}. The frozen packet is unchanged; edit the underlying project or source data and re-export a corrected revision.` });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/analysis', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      res.json(cachedAnalyze(p));
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/chat', async (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const message = String(req.body?.message ?? '');
      const result = await handleChatMessage(store, p.id, message);
      res.json(result);
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/chat', async (req, res, next) => {
    try {
      const result = await handleChatMessage(store, req.body?.projectId ? String(req.body.projectId) : undefined, String(req.body?.message ?? ''));
      res.json(result);
    } catch (e) {
      next(e);
    }
  });

  app.delete('/api/projects/:id/chat', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      store.clearChat(p.id);
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Library
  app.post('/api/projects/:id/library', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const nodeIds = Array.isArray(req.body?.nodeIds) ? req.body.nodeIds.map(String) : [];
      const name = String(req.body?.name ?? '').trim();
      if (!nodeIds.length) throw new Error('Select at least one top-level module/assembly to save.');
      if (!name) throw new Error('Assembly name is required.');
      const analysis = cachedAnalyze(p);
      const snapshot = createLibrarySnapshot(p, analysis, { name, description: req.body?.description ? String(req.body.description) : undefined, tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined, nodeIds });
      const stored = store.addLibrary(snapshot);
      res.status(201).json({ item: stored, message: `Saved reusable assembly "${stored.name}" (${stored.dims.width.toFixed(1)} x ${stored.dims.depth.toFixed(1)} x ${stored.dims.height.toFixed(1)} in, ${stored.weightLb.toFixed(1)} lb).` });
    } catch (e) {
      next(e);
    }
  });

  app.delete('/api/library/:id', (req, res, next) => {
    try {
      store.deleteLibrary(String(req.params.id));
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Inventory and catalog
  app.put('/api/inventory', (req, res, next) => {
    try {
      const inv = req.body?.inventory;
      if (!Array.isArray(inv)) throw new Error('inventory must be an array.');
      const saved = store.setInventory(inv);
      res.json({ inventory: saved });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/apply-inventory', (req, res, next) => {
    try {
      const p = getProjectOr404(req, res);
      if (!p) return;
      const analysis = cachedAnalyze(p);
      if (analysis.counts.errors > 0) throw new Error('Resolve red validation errors before deducting stock from inventory.');
      if (analysis.inventory.unmakeable.length) throw new Error('Cannot deduct inventory while parts are unmakeable.');
      const updated = inventory().map((it) => ({ ...it, qty: Math.max(0, analysis.inventory.inventoryRemaining[it.id] ?? it.qty) }));
      store.setInventory(updated);
      res.json({ inventory: store.state.inventory, analysis: cachedAnalyze(p), message: 'Deducted sheets/boards and hardware used by this revision from shop inventory. Cut-offs are not added back automatically; add usable offcuts as new stock rows if you want them counted.' });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/catalog', (req, res, next) => {
    try {
      const item = req.body?.item as PurchaseCatalogItem;
      if (!item || typeof item !== 'object' || !item.itemKey) throw new Error('Catalog item is required.');
      const saved = store.upsertCatalog({
        ...item,
        price: item.price === null || item.price === undefined || !Number.isFinite(Number(item.price)) ? null : Number(item.price),
        priceConfidence: item.priceConfidence ?? (item.price === null || item.price === undefined ? 'unknown' : 'estimate'),
        availability: item.availability ?? 'unknown',
        supplier: item.supplier || 'Manual entry',
        department: item.department || 'Other',
        unit: item.unit || (item.kind === 'sheet' ? 'sheet' : item.kind === 'linear' ? 'board' : 'each'),
        packQty: Math.max(1, Number(item.packQty) || 1),
        kind: item.kind || 'item',
        name: item.name || item.itemKey,
      });
      res.json({ item: saved });
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/catalog/import', (req, res, next) => {
    try {
      const items = req.body?.items as PurchaseCatalogItem[];
      if (!Array.isArray(items) || !items.length) throw new Error('No catalog rows supplied.');
      let n = 0;
      for (const it of items.slice(0, 500)) {
        if (!it?.itemKey) continue;
        store.upsertCatalog({ ...it, kind: it.kind || 'item', name: it.name || it.itemKey });
        n++;
      }
      res.json({ imported: n, catalog: store.state.catalog });
    } catch (e) {
      next(e);
    }
  });

  app.delete('/api/catalog/:itemKey', (req, res, next) => {
    try {
      store.deleteCatalog(String(req.params.itemKey));
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Exports / reports (all generated from the current persisted project and a fresh analysis)
  const revAnalysis = (req: Request, res: Response): { p: Project; a: Analysis } | undefined => {
    const p = getProjectOr404(req, res);
    if (!p || !requireCurrentAnalysisInput(req, res, p)) return undefined;
    return { p, a: cachedAnalyze(p) };
  };

  app.get('/api/projects/:id/report.md', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/markdown; charset=utf-8').setHeader('Content-Disposition', `inline; filename="${safeName(r.p.name)}-r${r.p.revisionNumber}-report.md"`);
      const ld = ledgerFor(r.p, r.a);
      res.send(buildReportMarkdown(r.p, r.a, { physicalSummary: physicalSummary(ld, r.p.id) }));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/checklist.md', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/markdown; charset=utf-8').send(shoppingChecklistMarkdown(r.p, r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/cutlist.csv', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/csv; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="${safeName(r.p.name)}-r${r.p.revisionNumber}-cutlist.csv"`);
      res.send('\uFEFF' + cutListCsv(r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/shopping.csv', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/csv; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="${safeName(r.p.name)}-r${r.p.revisionNumber}-shopping.csv"`);
      res.send('\uFEFF' + shoppingCsv(r.p, r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/cutmap.csv', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/csv; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="${safeName(r.p.name)}-r${r.p.revisionNumber}-cutmap.csv"`);
      res.send('\uFEFF' + cutMapCsv(r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/drawings', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/html; charset=utf-8').send(renderDrawingsHtml(r.p, r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/labels', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/html; charset=utf-8').send(renderCutLabelsHtml(r.p, r.a));
    } catch (e) { next(e); }
  });

  app.get('/api/projects/:id/floor-layout/tiled', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/html; charset=utf-8').send(renderFloorLayoutTiledHtml(r.p, r.a));
    } catch (e) { next(e); }
  });

  app.get('/api/projects/:id/cut-workflow', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/html; charset=utf-8').send(renderCutWorkflowHtml(r.p, r.a));
    } catch (e) { next(e); }
  });

  app.get('/api/projects/:id/roof/ridge-section.svg', (req, res, next) => {
    try { const r = revAnalysis(req, res); if (!r) return; res.type('image/svg+xml; charset=utf-8').send(renderRidgeSectionSvg(r.p, r.a, { selectedSide: req.query.side === 'left' ? 'left' : req.query.side === 'right' ? 'right' : null })); } catch (e) { next(e); }
  });
  app.get('/api/projects/:id/roof/wall-seat.svg', (req, res, next) => {
    try { const r = revAnalysis(req, res); if (!r) return; res.type('image/svg+xml; charset=utf-8').send(renderWallSeatSvg(r.p, r.a)); } catch (e) { next(e); }
  });
  app.get('/api/projects/:id/roof/rafter-fabrication.svg', (req, res, next) => {
    try { const r = revAnalysis(req, res); if (!r) return; res.type('image/svg+xml; charset=utf-8').send(renderRafterFabricationSvg(r.p, r.a, req.query.side === 'left' ? 'left' : 'right')); } catch (e) { next(e); }
  });
  app.get('/api/projects/:id/roof/rafter-template', (req, res, next) => {
    try { const r = revAnalysis(req, res); if (!r) return; res.type('text/html; charset=utf-8').send(renderRafterTemplateHtml(r.p, r.a, req.query.side === 'left' ? 'left' : 'right')); } catch (e) { next(e); }
  });

  app.get('/api/projects/:id/print', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      const drawings = buildPrintHtml(r.p, r.a);
      // Wrap drawings with an auto-print helper while keeping the drawing set styling intact.
      const printBtn = `<div style="position:fixed;right:18px;top:14px;z-index:9;font-family:Segoe UI,Arial,sans-serif"><button onclick="window.print()" style="background:#18222f;color:#fff;border:0;border-radius:6px;padding:9px 14px;font-weight:700;cursor:pointer">Print / Save PDF</button></div>`;
      const withPrint = drawings.replace('</body>', `${printBtn}</body>`);
      res.type('text/html; charset=utf-8').send(withPrint);
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/plan.svg', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('image/svg+xml; charset=utf-8').send(renderPlanSvg(r.p, r.a, { width: 1200 }));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/cutmaps.svg', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('image/svg+xml; charset=utf-8').send(renderCutMapsSvg(r.p, r.a));
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/projects/:id/checklist-portable', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      res.type('text/html; charset=utf-8').send(buildPortableChecklistHtml(r.p, r.a));
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/shopping/freeze', (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      const { p, a } = r;
      const dir = path.join(store.dataDir, 'shopping-revisions');
      fs.mkdirSync(dir, { recursive: true });
      const fingerprint = shoppingFingerprint(p, a);
      const base = `shopping-${safeName(p.name)}-r${p.revisionNumber}-${stamp()}-${crypto.randomUUID().slice(0, 8)}`;
      const frozenAt = new Date().toISOString();
      const snapshot = {
        format: 'buildworks-frozen-shopping-revision', state: 'draft-held', canReleaseShopping: false, canReleaseFabrication: false, readiness: a.readiness, inputFingerprint: inputBinding(p), releaseNotice: releaseSummary(a), frozenAt, fingerprint, projectId: p.id, projectName: p.name, revisionNumber: p.revisionNumber,
        store: p.preferences.store, lines: a.inventory.purchases, totals: a.inventory.totals, stockUsage: a.inventory.stockUsage,
        progress: p.progress.shopping, toolsMissing: a.toolReport.required.filter((x) => !x.owned), constraints: p.constraints, unknowns: p.unknowns.map((u) => ({ label: u.label, resolved: !!u.resolved })),
      };
      fs.writeFileSync(path.join(dir, `${base}.json`), JSON.stringify(snapshot, null, 2), 'utf8');
      fs.writeFileSync(path.join(dir, `${base}.html`), buildPortableChecklistHtml(p, a, { frozen: true, frozenAt, fingerprint }), 'utf8');
      res.json({ folder: 'shopping-revisions', base, fingerprint, state: 'draft-held', canReleaseShopping: false, canReleaseFabrication: false, readiness: a.readiness, inputFingerprint: inputBinding(p), revisionNumber: p.revisionNumber, frozenAt, path: dir, jsonFile: `${base}.json`, htmlFile: `${base}.html`, lines: a.inventory.purchases.length, totals: a.inventory.totals });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/shopping-revisions/:file', (req, res, next) => {
    try {
      const file = String(req.params.file).replace(/[\\/]/g, '_');
      if (!/^shopping-[a-z0-9-]+\.(json|html)$/.test(file)) throw new Error('Invalid frozen checklist filename.');
      const full = path.resolve(store.dataDir, 'shopping-revisions', file);
      if (!full.startsWith(path.resolve(store.dataDir, 'shopping-revisions') + path.sep) || !fs.existsSync(full)) throw new Error('Frozen checklist not found.');
      if (file.endsWith('.html')) res.type('text/html; charset=utf-8').send(fs.readFileSync(full, 'utf8'));
      else res.type('application/json; charset=utf-8').send(fs.readFileSync(full, 'utf8'));
    } catch (e) {
      next(e);
    }
  });

  app.post('/api/projects/:id/export', async (req, res, next) => {
    try {
      const r = revAnalysis(req, res);
      if (!r) return;
      const ld = ledgerFor(r.p, r.a);
      const bundle = await createExportBundle(r.p, r.a, store.exportsDir, { physical: { journal: store.journalFor(r.p.id), ledger: ld, summary: physicalSummary(ld, r.p.id) } });
      res.json(bundle);
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/exports', (_req, res, next) => {
    try {
      const entries = fs.readdirSync(store.exportsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => {
        const full = path.join(store.exportsDir, e.name);
        const stat = fs.statSync(full);
        const zipName = `${e.name}.zip`;
        const zipPath = path.join(store.exportsDir, zipName);
        return { folder: e.name, createdAt: stat.mtime.toISOString(), zip: fs.existsSync(zipPath) ? zipName : null, zipBytes: fs.existsSync(zipPath) ? fs.statSync(zipPath).size : 0, files: fs.readdirSync(full) };
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.json({ exportsDir: store.exportsDir, exports: entries });
    } catch (e) {
      next(e);
    }
  });

  const safeExportDir = (folder: string): string => {
    const clean = folder.replace(/[\\/]/g, '_');
    const dir = path.resolve(store.exportsDir, clean);
    if (!dir.startsWith(path.resolve(store.exportsDir) + path.sep)) throw new Error('Invalid export folder.');
    return dir;
  };

  app.post('/api/exports/:folder/open', (req, res, next) => {
    try {
      const dir = safeExportDir(String(req.params.folder));
      if (!fs.existsSync(dir)) throw new Error('Export folder not found.');
      if (process.platform === 'win32') {
        const child = spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' });
        child.unref();
      } else if (process.platform === 'darwin') {
        const child = spawn('open', [dir], { detached: true, stdio: 'ignore' });
        child.unref();
      } else {
        const child = spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' });
        child.unref();
      }
      res.json({ ok: true, path: dir });
    } catch (e) {
      next(e);
    }
  });

  app.get('/api/exports/:file', (req, res, next) => {
    try {
      const file = String(req.params.file).replace(/[\\/]/g, '_');
      if (!file.endsWith('.zip')) throw new Error('Only .zip downloads are served here.');
      const full = path.resolve(store.exportsDir, file);
      if (!full.startsWith(path.resolve(store.exportsDir) + path.sep) || !fs.existsSync(full)) throw new Error('Export not found.');
      res.download(full, file);
    } catch (e) {
      next(e);
    }
  });

  // Agent instructions for external coding agents
  app.get('/api/agent/instructions', (_req, res) => {
    const candidates = [path.join(process.cwd(), 'AGENT_INSTRUCTIONS.md'), path.join(process.cwd(), 'docs', 'AGENT_INSTRUCTIONS.md')];
    const found = candidates.find((f) => fs.existsSync(f));
    const text = found ? fs.readFileSync(found, 'utf8') : 'Agent instructions file not found. Use `npm run bw -- --help` and GET /api/state.';
    res.type('text/markdown; charset=utf-8').send(text);
  });

  // Static frontend (production build). In dev, Vite serves the frontend and proxies /api.
  const webDir = path.join(process.cwd(), 'dist', 'web');
  if (fs.existsSync(path.join(webDir, 'index.html'))) {
    app.use(express.static(webDir, { index: false, maxAge: 0 }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDir, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.type('text/plain').send('BuildWorks API is running. Frontend build not found at dist/web — run "npm run build" or "npm run dev".'));
  }

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof OperationError ? 400 : err instanceof SyntaxError ? 400 : 500;
    const message = err instanceof Error ? err.message : String(err);
    if (status >= 500) console.error('[api error]', message);
    res.status(status).json({ error: message, ...(err instanceof OperationError ? { operationIndex: err.index, operation: err.operation } : {}) });
  });

  return app;
}

function findPort(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', () => {
      srv.close();
      resolve(findPort(port + 1));
    });
    srv.once('listening', () => srv.close(() => resolve(port)));
    srv.listen(port, '127.0.0.1');
  });
}

export async function startServer() {
  const rootDir = process.env.BUILDWORKS_ROOT || process.cwd();
  const store = new Store(rootDir);
  const app = createApp(store);
  const basePort = Number(process.env.PORT || 8787);
  const port = await findPort(basePort);
  const server = app.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log(`[BuildWorks] running at ${url}`);
    console.log(`[BuildWorks] data: ${store.dataFile}`);
    console.log(`[BuildWorks] exports: ${store.exportsDir}`);
    try {
      fs.mkdirSync(path.join(rootDir, 'data'), { recursive: true });
      fs.writeFileSync(path.join(rootDir, 'data', 'server-url.txt'), url, 'utf8');
    } catch {
      /* ignore */
    }
  });
  server.on('error', (err) => {
    console.error('[BuildWorks] server error:', err);
  });
  const shutdown = (signal: string) => {
    console.log(`[BuildWorks] ${signal} received — shutting down gracefully.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2500).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return { server, store, port, url: `http://127.0.0.1:${port}` };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('src', 'server', 'index.ts'));
if (isMain) {
  startServer().catch((err) => {
    console.error('[BuildWorks] failed to start:', err);
    process.exit(1);
  });
}
