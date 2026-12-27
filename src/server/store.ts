import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  Analysis,
  ChatMessage,
  InventoryItem,
  LibraryItem,
  Project,
  ProviderConfig,
  PurchaseCatalogItem,
  Revision,
  WorkspaceState,
} from '../engine/types';
import { buildDefaultCatalog, defaultInventory } from '../engine/catalog';
import { createProjectFromBlueprint } from '../engine/templates';
import { applyOperations, type Operation } from '../engine/operations';
import { appendPhysicalEvents, PhysicalJournalError, type PhysicalEventInput, type PhysicalEvent } from '../engine/physical';

const MAX_REVISIONS_PER_PROJECT = 40;
const MAX_CHAT_MESSAGES = 200;

export const DEFAULT_PROVIDER: ProviderConfig = {
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  maxOutputTokens: 1400,
  temperature: 0.2,
  enabled: true,
};

function nowIso(): string {
  return new Date().toISOString();
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

/** Round 3 seeded example: the same shed converted to an intermittently heated workshop with seeded envelope defects. */
function createWorkshopEnvelopeExample(now?: string): Project {
  const base = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Intermittently heated workshop shed — water, air & insulation', now });
  const ops: Operation[] = [
    { op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' },
    { op: 'setEnvelopeDefect', code: 'reverse-lap', active: true, layerId: 'roof-underlayment', note: 'Seeded: roof underlayment laps run uphill.' },
    { op: 'setEnvelopeDefect', code: 'blocked-drain', active: true, layerId: 'wall-drainage-gap', note: 'Seeded: base of rainscreen gap blocked.' },
    { op: 'setEnvelopeDefect', code: 'missing-corner-insulation', active: true, layerId: 'wall-cavity-insulation', note: 'Seeded: wall corner cavity left empty.' },
    { op: 'setEnvelopeDefect', code: 'discontinuous-air-layer', active: true, layerId: 'wall-air-barrier', note: 'Seeded: air barrier discontinuous at corner/top plate.' },
    { op: 'setEnvelopeDefect', code: 'closed-vent-path', active: true, layerId: 'roof-vent-path', note: 'Seeded: eave baffle blocked.' },
  ];
  const res = applyOperations(base, ops);
  res.project.lastChangeSummary = res.changes.slice(0, 12);
  return res.project;
}

function summaryFromAnalysis(a: Analysis) {
  return {
    errors: a.counts.errors,
    warnings: a.counts.warnings,
    purchaseSubtotal: a.totals.purchaseSubtotal,
    grandTotal: a.totals.grandTotal,
    sheetCuts: a.cutExceptions.totalFieldSheetCuts,
    sheetRips: a.cutExceptions.ripSheet,
  };
}

export interface CommitOptions {
  label?: string;
  summary?: string[];
  analysis?: Analysis;
  expectedBaseRevision?: number;
}

export class Store {
  readonly dataDir: string;
  readonly dataFile: string;
  readonly backupFile: string;
  readonly exportsDir: string;
  state: WorkspaceState;

  constructor(rootDir: string, opts: { dataDir?: string } = {}) {
    this.dataDir = opts.dataDir ?? process.env.BUILDWORKS_DATA_DIR ?? path.join(rootDir, 'data');
    this.dataFile = path.join(this.dataDir, 'buildworks.json');
    this.backupFile = path.join(this.dataDir, 'buildworks.backup.json');
    this.exportsDir = process.env.BUILDWORKS_EXPORTS_DIR ?? path.join(rootDir, 'exports');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.exportsDir, { recursive: true });
    this.state = this.load();
  }

  private seed(): WorkspaceState {
    const now = nowIso();
    const projects: Project[] = [];
    const seedSpecs: Array<{ bp: string; name?: string }> = [
      { bp: 'workbench.modular' },
      { bp: 'planter.box' },
      { bp: 'deckbox.outdoor' },
      { bp: 'shed.gable', name: 'Detached storage shed — Tennessee scenario' },
      { bp: 'storage.bin-rack' },
      { bp: 'garage.workshop' },
      { bp: 'garage.blank', name: 'Empty garage space' },
      { bp: 'garage.rolling-totes', name: 'Rolling workbench for six lidded totes' },
      { bp: 'detail.floor-buildup', name: 'Doorway floor buildup — what-if finishes' },
      { bp: 'connection.joist-hanger', name: 'Floor joist hanger detail — LUS26Z (verified schedule example)' },
    ];
    for (const spec of seedSpecs) {
      const p = createProjectFromBlueprint({ blueprintId: spec.bp, name: spec.name, now });
      projects.push(p);
    }
    projects.push(createWorkshopEnvelopeExample(now));
    const revisions: Revision[] = projects.map((p) => ({
      id: `rev_${p.id}_1`,
      projectId: p.id,
      revisionNumber: 1,
      createdAt: now,
      label: 'Initial blueprint',
      snapshot: clone(p),
      summary: ['Created from blueprint'],
    }));
    const shed = projects.find((p) => p.blueprintId === 'shed.gable');
    return {
      schemaVersion: 1,
      projects,
      inventory: defaultInventory(),
      library: [],
      catalog: buildDefaultCatalog(),
      revisions,
      redo: [],
      chat: [],
      provider: { ...DEFAULT_PROVIDER },
      journal: [],
      seededExamples: ['detail.floor-buildup', 'connection.joist-hanger', 'envelope.workshop'],
      activeProjectId: (shed ?? projects[0]).id,
      updatedAt: now,
    };
  }

  private load(): WorkspaceState {
    if (!fs.existsSync(this.dataFile)) {
      const s = this.seed();
      this.writeState(s);
      return s;
    }
    try {
      const raw = fs.readFileSync(this.dataFile, 'utf8');
      const parsed = JSON.parse(raw) as WorkspaceState;
      return this.migrate(parsed);
    } catch (err) {
      // Preserve a corrupt file, then attempt backup.
      const stamp = Date.now();
      try {
        fs.copyFileSync(this.dataFile, `${this.dataFile}.corrupt-${stamp}`);
      } catch {
        /* ignore */
      }
      if (fs.existsSync(this.backupFile)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(this.backupFile, 'utf8')) as WorkspaceState;
          const migrated = this.migrate(parsed);
          this.writeState(migrated);
          return migrated;
        } catch {
          /* fall through to seed */
        }
      }
      const seeded = this.seed();
      this.writeState(seeded);
      return seeded;
    }
  }

  private migrate(state: WorkspaceState): WorkspaceState {
    const defaults = {
      projects: [] as Project[],
      inventory: [] as InventoryItem[],
      library: [] as LibraryItem[],
      catalog: [] as PurchaseCatalogItem[],
      revisions: [] as Revision[],
      redo: [],
      chat: [] as ChatMessage[],
      provider: { ...DEFAULT_PROVIDER },
      journal: [] as PhysicalEvent[],
      seededExamples: [] as string[],
      activeProjectId: undefined,
      updatedAt: nowIso(),
    };
    const s: WorkspaceState = { ...defaults, ...state, schemaVersion: 1 };
    if (!Array.isArray(s.projects)) s.projects = [];
    if (!Array.isArray(s.inventory)) s.inventory = defaultInventory();
    if (!Array.isArray(s.library)) s.library = [];
    if (!Array.isArray(s.revisions)) s.revisions = [];
    if (!Array.isArray(s.redo)) s.redo = [];
    if (!Array.isArray(s.chat)) s.chat = [];
    if (!Array.isArray(s.catalog)) s.catalog = [];
    if (!Array.isArray(s.journal)) s.journal = [];
    if (!Array.isArray(s.seededExamples)) s.seededExamples = [];
    s.provider = { ...DEFAULT_PROVIDER, ...(s.provider ?? {}) };
    // Add new Round 2 example projects once when upgrading an existing workspace, without touching user projects.
    const round2Examples: Array<{ bp: string; name: string }> = [
      { bp: 'detail.floor-buildup', name: 'Doorway floor buildup — what-if finishes' },
      { bp: 'connection.joist-hanger', name: 'Floor joist hanger detail — LUS26Z (verified schedule example)' },
    ];
    for (const ex of round2Examples) {
      if (!s.seededExamples.includes(ex.bp) && !s.projects.some((p) => p.blueprintId === ex.bp)) {
        const p = createProjectFromBlueprint({ blueprintId: ex.bp, name: ex.name });
        s.projects.push(p);
        s.revisions.push({ id: `rev_${p.id}_1`, projectId: p.id, revisionNumber: 1, createdAt: p.createdAt, label: 'Created from blueprint (Round 2 example)', snapshot: clone(p), summary: ['Created from blueprint'] });
      }
      if (!s.seededExamples.includes(ex.bp)) s.seededExamples.push(ex.bp);
    }
    // Round 3: add the seeded workshop envelope example once when upgrading, without touching user projects.
    if (!s.seededExamples.includes('envelope.workshop') && !s.projects.some((p) => p.envelope?.use === 'intermittent-workshop')) {
      const p = createWorkshopEnvelopeExample();
      s.projects.push(p);
      s.revisions.push({ id: `rev_${p.id}_1`, projectId: p.id, revisionNumber: 1, createdAt: p.createdAt, label: 'Created from blueprint (Round 3 envelope example — seeded defects active)', snapshot: clone(p), summary: p.lastChangeSummary ?? ['Created from blueprint'] });
    }
    if (!s.seededExamples.includes('envelope.workshop')) s.seededExamples.push('envelope.workshop');
    // Merge in new default catalog entries without overwriting user edits.
    const existing = new Set(s.catalog.map((c) => c.itemKey));
    for (const item of buildDefaultCatalog()) if (!existing.has(item.itemKey)) s.catalog.push(item);
    if (!s.activeProjectId || !s.projects.some((p) => p.id === s.activeProjectId)) s.activeProjectId = s.projects[0]?.id;
    for (const p of s.projects) {
      p.progress ??= { completedSteps: [], shopping: {} };
      p.progress.completedSteps ??= [];
      p.progress.shopping ??= {};
      p.constraints ??= [];
      p.assumptions ??= [];
      p.unknowns ??= [];
      p.preferences.substitutes ??= {};
      if (p.schemaVersion !== 2) p.schemaVersion = 2;
    }
    return s;
  }

  private writeState(state: WorkspaceState): void {
    state.updatedAt = nowIso();
    const tmp = `${this.dataFile}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    if (fs.existsSync(this.dataFile)) {
      try {
        fs.copyFileSync(this.dataFile, this.backupFile);
      } catch {
        /* backup failure is non-fatal */
      }
    }
    fs.renameSync(tmp, this.dataFile);
  }

  save(): void {
    this.writeState(this.state);
  }

  getProject(id: string): Project | undefined {
    return this.state.projects.find((p) => p.id === id);
  }

  setActiveProject(id: string): void {
    if (!this.getProject(id)) throw new Error('Project not found.');
    this.state.activeProjectId = id;
    this.save();
  }

  listRevisions(projectId: string): Revision[] {
    return this.state.revisions.filter((r) => r.projectId === projectId).sort((a, b) => a.revisionNumber - b.revisionNumber);
  }

  private revisionRecord(project: Project, label: string, summary: string[], analysis?: Analysis): Revision {
    const rev: Revision = {
      id: `rev_${project.id}_${project.revisionNumber}_${crypto.randomBytes(3).toString('hex')}`,
      projectId: project.id,
      revisionNumber: project.revisionNumber,
      createdAt: nowIso(),
      label,
      snapshot: clone(project),
      summary: summary.slice(0, 12),
      analysisSummary: analysis ? summaryFromAnalysis(analysis) : undefined,
    };
    return rev;
  }

  addNewProject(project: Project, label = 'Created', analysis?: Analysis): Project {
    if (this.getProject(project.id)) throw new Error('Project id already exists.');
    const now = nowIso();
    const p = clone(project);
    p.createdAt ||= now;
    p.updatedAt = now;
    p.revisionNumber = 1;
    p.progress ??= { completedSteps: [], shopping: {} };
    this.state.projects.push(p);
    this.state.activeProjectId = p.id;
    this.state.revisions.push(this.revisionRecord(p, label, p.lastChangeSummary ?? ['Created'], analysis));
    this.save();
    return p;
  }

  /**
   * Commit an edited project as the next revision. `project.revisionNumber` is the base the
   * edit was derived from; the stored project gets max(existing revisions)+1.
   */
  commitProject(projectInput: Project, opts: CommitOptions = {}): { project: Project; revision: Revision } {
    const existing = this.getProject(projectInput.id);
    if (!existing) throw new Error('Project not found.');
    const revs = this.listRevisions(projectInput.id);
    const maxRev = Math.max(existing.revisionNumber, ...revs.map((r) => r.revisionNumber), 1);
    if (opts.expectedBaseRevision !== undefined && opts.expectedBaseRevision !== existing.revisionNumber) {
      throw new Error(`Revision conflict: edit was based on revision ${opts.expectedBaseRevision}, but the project is now at revision ${existing.revisionNumber}. Reload and reapply.`);
    }
    // Locking/unlocking is itself applied through typed operations; applyOperations enforces that ordinary edits are blocked while locked.
    const next = clone(projectInput);
    next.revisionNumber = maxRev + 1;
    next.updatedAt = nowIso();
    const idx = this.state.projects.findIndex((p) => p.id === next.id);
    this.state.projects[idx] = next;
    const rev = this.revisionRecord(next, opts.label ?? 'Revision', opts.summary ?? next.lastChangeSummary ?? ['Updated'], opts.analysis);
    this.state.revisions.push(rev);
    // Cap revisions per project, never removing the initial/latest silently except oldest beyond cap.
    const mine = this.state.revisions.filter((r) => r.projectId === next.id).sort((a, b) => a.revisionNumber - b.revisionNumber);
    if (mine.length > MAX_REVISIONS_PER_PROJECT) {
      const remove = new Set(mine.slice(0, mine.length - MAX_REVISIONS_PER_PROJECT).map((r) => r.id));
      this.state.revisions = this.state.revisions.filter((r) => !remove.has(r.id));
    }
    this.state.redo = (this.state.redo ?? []).filter((x) => x.projectId !== next.id);
    this.state.activeProjectId = next.id;
    this.save();
    return { project: next, revision: rev };
  }

  undo(projectId: string): { project?: Project; undoRevision?: number; message: string } {
    const existing = this.getProject(projectId);
    if (!existing) return { message: 'Project not found.' };
    if (existing.locked) return { message: 'Project is locked.' };
    const revs = this.listRevisions(projectId);
    if (revs.length <= 1) return { message: 'Nothing to undo — this is the first saved revision.' };
    const current = revs[revs.length - 1];
    const prev = revs[revs.length - 2];
    this.state.revisions = this.state.revisions.filter((r) => r.id !== current.id);
    this.state.redo = [...(this.state.redo ?? []), { projectId, revision: current }];
    const restored = clone(prev.snapshot);
    restored.revisionNumber = prev.revisionNumber;
    restored.updatedAt = nowIso();
    const idx = this.state.projects.findIndex((p) => p.id === projectId);
    this.state.projects[idx] = restored;
    this.save();
    return { project: restored, undoRevision: current.revisionNumber, message: `Undid revision ${current.revisionNumber}; restored revision ${prev.revisionNumber} ("${prev.label}").` };
  }

  redo(projectId: string): { project?: Project; message: string } {
    const stack = this.state.redo ?? [];
    const entry = [...stack].reverse().find((x) => x.projectId === projectId);
    if (!entry) return { message: 'Nothing to redo.' };
    const existing = this.getProject(projectId);
    if (!existing) return { message: 'Project not found.' };
    if (existing.locked) return { message: 'Project is locked.' };
    this.state.redo = stack.filter((x) => x !== entry);
    const restored = clone(entry.revision.snapshot);
    restored.updatedAt = nowIso();
    const idx = this.state.projects.findIndex((p) => p.id === projectId);
    this.state.projects[idx] = restored;
    this.state.revisions.push({ ...entry.revision, snapshot: clone(restored) });
    this.save();
    return { project: restored, message: `Redid revision ${restored.revisionNumber} ("${entry.revision.label}").` };
  }

  restoreRevision(projectId: string, revisionId: string, opts: { analysis?: Analysis } = {}): { project: Project; revision: Revision } {
    const existing = this.getProject(projectId);
    if (!existing) throw new Error('Project not found.');
    if (existing.locked) throw new Error('Project is locked.');
    const revs = this.listRevisions(projectId);
    const target = revs.find((r) => r.id === revisionId || String(r.revisionNumber) === String(revisionId));
    if (!target) throw new Error('Revision not found.');
    const restored = clone(target.snapshot);
    restored.revisionNumber = Math.max(existing.revisionNumber, ...revs.map((r) => r.revisionNumber)) + 1;
    restored.updatedAt = nowIso();
    restored.lastChangeSummary = [`Restored content from revision ${target.revisionNumber}`];
    const idx = this.state.projects.findIndex((p) => p.id === projectId);
    this.state.projects[idx] = restored;
    const rev = this.revisionRecord(restored, `Restored from rev ${target.revisionNumber}`, restored.lastChangeSummary, opts.analysis);
    this.state.revisions.push(rev);
    this.state.activeProjectId = projectId;
    this.save();
    return { project: restored, revision: rev };
  }

  forkProject(projectId: string, opts: { name?: string; revisionId?: string; analysis?: Analysis; newRevisionNumber?: number } = {}): { project: Project; revision: Revision } {
    const existing = this.getProject(projectId);
    if (!existing) throw new Error('Project not found.');
    let base = existing;
    const revs = this.listRevisions(projectId);
    if (opts.revisionId) {
      const target = revs.find((r) => r.id === opts.revisionId || String(r.revisionNumber) === String(opts.revisionId));
      if (!target) throw new Error('Revision not found.');
      base = target.snapshot;
    }
    const fork = clone(base);
    fork.id = `proj_${crypto.randomUUID().slice(0, 8)}`;
    fork.name = opts.name?.trim() || `${base.name} (fork)`;
    fork.createdAt = nowIso();
    fork.updatedAt = nowIso();
    fork.revisionNumber = 1;
    fork.locked = false;
    fork.forkedFrom = { projectId, revisionNumber: base.revisionNumber };
    fork.lastChangeSummary = [`Forked from "${base.name}" revision ${base.revisionNumber}`];
    this.state.projects.push(fork);
    const rev = this.revisionRecord(fork, `Forked from rev ${base.revisionNumber}`, fork.lastChangeSummary, opts.analysis);
    this.state.revisions.push(rev);
    this.state.activeProjectId = fork.id;
    this.save();
    return { project: fork, revision: rev };
  }

  deleteProject(projectId: string): void {
    const p = this.getProject(projectId);
    if (!p) throw new Error('Project not found.');
    if (p.locked) throw new Error('Project is locked. Unlock it before deleting.');
    this.state.projects = this.state.projects.filter((x) => x.id !== projectId);
    this.state.revisions = this.state.revisions.filter((r) => r.projectId !== projectId);
    this.state.redo = (this.state.redo ?? []).filter((x) => x.projectId !== projectId);
    if (this.state.activeProjectId === projectId) this.state.activeProjectId = this.state.projects[0]?.id;
    this.save();
  }

  /** Append validated physical events; duplicate sourceIds are ignored idempotently. */
  appendJournal(projectId: string, inputs: PhysicalEventInput[]): { events: PhysicalEvent[]; appended: PhysicalEvent[]; duplicates: PhysicalEventInput[] } {
    if (!this.getProject(projectId)) throw new PhysicalJournalError('Project not found.');
    const res = appendPhysicalEvents(this.state.journal ?? [], inputs.map((x) => ({ ...x, projectId })), { projectId });
    if (res.appended.length) {
      this.state.journal = [...(this.state.journal ?? []), ...res.appended];
      this.save();
    }
    return res;
  }

  journalFor(projectId: string): PhysicalEvent[] {
    return (this.state.journal ?? []).filter((e) => e.projectId === projectId).sort((a, b) => a.seq - b.seq);
  }

  setInventory(inventory: InventoryItem[]): InventoryItem[] {
    for (const it of inventory) {
      if (!Number.isFinite(it.qty) || it.qty < 0) throw new Error(`Inventory quantity for "${it.name}" must be zero or positive.`);
      if (!it.id) it.id = `inv_${crypto.randomUUID().slice(0, 8)}`;
    }
    this.state.inventory = clone(inventory);
    this.save();
    return this.state.inventory;
  }

  addLibrary(item: LibraryItem): LibraryItem {
    const it = clone(item);
    it.id = it.id || `lib_${crypto.randomUUID().slice(0, 8)}`;
    it.createdAt = it.createdAt || nowIso();
    this.state.library.push(it);
    this.save();
    return it;
  }

  deleteLibrary(id: string): void {
    this.state.library = this.state.library.filter((l) => l.id !== id);
    this.save();
  }

  upsertCatalog(item: PurchaseCatalogItem): PurchaseCatalogItem {
    if (!item.itemKey?.trim()) throw new Error('Catalog itemKey is required.');
    const it = clone(item);
    const idx = this.state.catalog.findIndex((c) => c.itemKey === it.itemKey);
    if (idx >= 0) this.state.catalog[idx] = { ...this.state.catalog[idx], ...it, source: 'edited' };
    else this.state.catalog.push({ ...it, source: 'imported' });
    this.save();
    return this.state.catalog.find((c) => c.itemKey === it.itemKey)!;
  }

  deleteCatalog(itemKey: string): void {
    this.state.catalog = this.state.catalog.filter((c) => c.itemKey !== itemKey);
    this.save();
  }

  setProvider(patch: Partial<ProviderConfig>): ProviderConfig {
    const p = { ...this.state.provider, ...patch };
    if (!p.baseUrl.startsWith('https://') && !p.baseUrl.startsWith('http://127.0.0.1') && !p.baseUrl.startsWith('http://localhost')) {
      throw new Error('Provider base URL must be https:// (or loopback http for a local compatible server).');
    }
    p.maxOutputTokens = Math.max(64, Math.min(8000, Number(p.maxOutputTokens) || 1400));
    p.temperature = Math.max(0, Math.min(1.5, Number(p.temperature) || 0.2));
    this.state.provider = p;
    this.save();
    return p;
  }

  addChatMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'>): ChatMessage {
    const m: ChatMessage = { ...msg, id: `msg_${crypto.randomUUID().slice(0, 8)}`, createdAt: nowIso() };
    this.state.chat.push(m);
    if (this.state.chat.length > MAX_CHAT_MESSAGES) this.state.chat = this.state.chat.slice(-MAX_CHAT_MESSAGES);
    this.save();
    return m;
  }

  clearChat(projectId?: string): void {
    this.state.chat = projectId ? this.state.chat.filter((m) => m.projectId !== projectId) : [];
    this.save();
  }
}

export { summaryFromAnalysis };
