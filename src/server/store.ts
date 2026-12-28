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
import { createRound6BenchExample, createRound6RackExample } from '../engine/round6Examples';
import { applyOperations, type Operation } from '../engine/operations';
import { providerOrigin } from './providerOrigin';
import { acquireLocalLock } from './fsLock';
import { appendPhysicalEvents, validatePhysicalJournal, PhysicalJournalError, type PhysicalEventInput, type PhysicalEvent } from '../engine/physical';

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

/** Round 7 catalog migration: enrich only exact untouched Round 6 sample
 * rows, never a user import, modified pack/name/product/price, or edited row.
 * Identity metadata is additive; a new family variant remains a separate row. */
export function mergeCatalogDefaults(existing: PurchaseCatalogItem[], defaults: PurchaseCatalogItem[]): PurchaseCatalogItem[] {
  const sameJson = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const aa = a as Record<string,unknown>, bb = b as Record<string,unknown>;
    const ak = Object.keys(aa).filter(k => aa[k] !== undefined).sort(), bk = Object.keys(bb).filter(k => bb[k] !== undefined).sort();
    return ak.length === bk.length && ak.every((k,i) => k === bk[i] && sameJson(aa[k],bb[k]));
  };
  const byKey = new Map(defaults.map(c => [c.itemKey,c]));
  const count = new Map<string,number>();
  for (const c of existing) count.set(c.itemKey,(count.get(c.itemKey) ?? 0)+1);
  const result = existing.map(c => {
    const next = byKey.get(c.itemKey);
    if (count.get(c.itemKey) !== 1 || c.motionHardware !== undefined || c.source !== 'sample' || !next?.motionHardware) return c;
    const legacy = clone(next);
    delete legacy.motionHardware;
    // These were sample-reference rows without a productNumber in Round 6.
    if (['blum-clip-top-155-71b7550','blum-tandem-563h-18'].includes(c.itemKey)) delete legacy.productNumber;
    if (!sameJson(c,legacy)) return c;
    return { ...c, motionHardware: clone(next.motionHardware), ...(c.productNumber === undefined && next.productNumber !== undefined ? {productNumber:next.productNumber} : {}) };
  });
  for (const next of defaults) if (!count.has(next.itemKey)) result.push(next);
  return result;
}

/** Round 5 seeded example: corrected gable roof joint (finished profiles, 4.5:12 pitch, 2x6 rafters on a 2x8 ridge board). */
function createRoofJointExample(now?: string): Project {
  const base = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Gable roof joint — 8×8 shed', now });
  const nodeId = base.design.nodes[0].id;
  const applied = applyOperations(base, [
    { op: 'setSpace', patch: { width: 240, depth: 240, height: 144, label: 'Available level pad — 20 x 20 ft (scenario)' } },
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
    { op: 'setNodeParam', nodeId, key: 'roofOverhangEnd', value: 0 },
    { op: 'setNodeParam', nodeId, key: 'rafterSpacing', value: 16 },
    { op: 'setNotes', notes: 'Round 5 roof-joint demo. Finished rafter profiles: ridge plumb cut against opposite faces of a 2x8 vertical ridge board, birdsmouth seat/heel notch on the double top plate, plumb tail cut, square-cut roof sheathing/covering stopping at the ridge gap, gable pentagon following the roof underside, side-wall sheathing top fitted to the rafter underside. Use the Roof joint mode for the live pitch control, transverse section, wall-seat detail and rafter fabrication plan. Geometry is planning/verification only; uplift connectors, code and site requirements remain unresolved.' },
  ]).project;
  applied.name = 'Gable roof joint — 8×8 shed';
  applied.revisionNumber = 1;
  applied.lastChangeSummary = [
    'Round 5 roof demo: vertical ridge board; left/right rafters terminate on opposite faces (no overlap).',
    'Finished rafter profiles: plumb ridge cut, birdsmouth seat/heel (2.73 in bearing at 4.5:12), plumb tail; blank = envelope from finished profile.',
    'Roof deck square-cut panels with ridge gap; gable pentagon; side-wall sheathing top fitted to rafter underside.',
  ];
  return applied;
}

/** Round 4 seeded example: geometry-derived physical envelope defects (no defect switches) and their repaired comparison. */
function createPhysicalEnvelopeExample(now?: string): { initial: Project; repaired: Project } {
  const base = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Workshop wall — physical envelope diagnosis & repair', now });
  const basePhysical = {
    walls: [
      { id: 'wall-a', name: 'Wall A — window & diagnostic wall', axis: 'x' as const, lengthIn: 120, heightIn: 96, origin: [20, 0, 125] as [number, number, number], weepBandHeightIn: 0.5 },
      { id: 'wall-b', name: 'Wall B — unaffected comparison', axis: 'x' as const, lengthIn: 96, heightIn: 96, origin: [20, 0, 140] as [number, number, number], weepBandHeightIn: 0.5 },
    ],
    openings: [{ id: 'win-1', wallId: 'wall-a', label: 'Stock window 36 × 48 in (framing/weatherproofing review required)', kind: 'window' as const, xIn: 42, yIn: 36, widthIn: 36, heightIn: 48, intentional: true, sealed: true }],
    insulationPieces: [
      { id: 'p-a1', wallId: 'wall-a', xIn: 0, yIn: 0, widthIn: 96, heightIn: 96, label: 'Wall A field insulation' },
      { id: 'p-a2', wallId: 'wall-a', xIn: 96, yIn: 48, widthIn: 24, heightIn: 48, label: 'Wall A upper corner insulation (lower 24×48 corner omitted)' },
      { id: 'p-b1', wallId: 'wall-b', xIn: 0, yIn: 0, widthIn: 96, heightIn: 96, label: 'Wall B full insulation' },
    ],
    drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 20, yIn: 0, widthIn: 8, heightIn: 1.2, kind: 'trim' as const, note: 'Trim tail projects 1.2 in into the 0.5 in weep band' }],
    airBarrierPenetrations: [{ id: 'pen-1', wallId: 'wall-a', xIn: 15, yIn: 60, widthIn: 2, heightIn: 2, label: 'Unsealed service pipe penetration' }],
    laps: [
      { id: 'roof-lap-1', system: 'roof' as const, label: 'Roof underlayment course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 12, requiredLapIn: 12, order: 'lower-over-upper' as const },
      { id: 'wall-lap-1', system: 'wall' as const, wallId: 'wall-a', label: 'WRB course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 6, requiredLapIn: 6, order: 'upper-over-lower' as const },
    ],
    eavePassages: [{ id: 'eave-1', name: 'West eave baffle passage', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 10, widthIn: 14, note: 'Insulation stuffed into eave inlet' }] }],
  };
  const seeded = applyOperations(base, [
    { op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' },
    { op: 'setEnvelopePhysical', patch: basePhysical as any },
  ]).project;
  seeded.lastChangeSummary = ['Seeded physical wall A/B geometry — no preset defect flags active', 'Derived: missing corner insulation 1152 sq in, blocked weep band 8 in, unsealed air penetration 4 sq in, roof reverse lap, eave passage pinched 34/48 in', 'Window opening obligations remain review-required'];
  const repairedPhysical = {
    ...basePhysical,
    insulationPieces: [...basePhysical.insulationPieces, { id: 'p-patch-full', wallId: 'wall-a', xIn: 96, yIn: 0, widthIn: 24, heightIn: 48, label: 'Added lower corner insulation piece 24×48 in' }],
    drainageObstructions: [{ id: 'obs-1', wallId: 'wall-a', xIn: 200, yIn: 0, widthIn: 8, heightIn: 1.2, kind: 'trim' as const, note: 'Moved clear of wall and weep band' }],
    airBarrierPenetrations: [{ id: 'pen-1', wallId: 'wall-a', xIn: 15, yIn: 60, widthIn: 2, heightIn: 2, label: 'Unsealed service pipe penetration', sealed: true }],
    laps: [
      { id: 'roof-lap-1', system: 'roof' as const, label: 'Roof underlayment course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 12, requiredLapIn: 12, order: 'upper-over-lower' as const },
      { id: 'wall-lap-1', system: 'wall' as const, wallId: 'wall-a', label: 'WRB course 2', lowerEdgeIn: 20, upperEdgeIn: 32, lapIn: 6, requiredLapIn: 6, order: 'upper-over-lower' as const },
    ],
    eavePassages: [{ id: 'eave-1', name: 'West eave baffle passage', requiredOpenWidthIn: 48, obstructions: [{ id: 'e1', xIn: 60, widthIn: 10, note: 'Moved clear of required 48 in passage' }] }],
  };
  const repaired = applyOperations(seeded, [{ op: 'setEnvelopePhysical', patch: repairedPhysical as any }]).project;
  repaired.revisionNumber = 2;
  repaired.lastChangeSummary = ['Repaired physical envelope: added 1152 sq in corner insulation, moved trim obstruction out of weep band, sealed 4 sq in air penetration, corrected roof lap order, opened eave passage to 48/48 in', 'Window framing/weatherproofing obligations remain review-required; no preset defect flag was edited'];
  return { initial: seeded, repaired };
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
  private durableState!: WorkspaceState;
  private diskDigest?: string;
  private transactionDepth = 0;
  private transactionDirty = false;

  constructor(rootDir: string, opts: { dataDir?: string } = {}) {
    this.dataDir = opts.dataDir ?? process.env.BUILDWORKS_DATA_DIR ?? path.join(rootDir, 'data');
    this.dataFile = path.join(this.dataDir, 'buildworks.json');
    this.backupFile = path.join(this.dataDir, 'buildworks.backup.json');
    this.exportsDir = process.env.BUILDWORKS_EXPORTS_DIR ?? path.join(rootDir, 'exports');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.exportsDir, { recursive: true });
    this.state = this.load();
    this.durableState = clone(this.state);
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
    const physEx = createPhysicalEnvelopeExample(now);
    projects.push(physEx.repaired);
    const roofEx = createRoofJointExample(now);
    projects.push(roofEx);
    const revisions: Revision[] = projects.filter((p) => p.id !== physEx.repaired.id).map((p) => ({
      id: `rev_${p.id}_1`,
      projectId: p.id,
      revisionNumber: 1,
      createdAt: now,
      label: 'Initial blueprint',
      snapshot: clone(p),
      summary: ['Created from blueprint'],
    }));
    // The physical-envelope example keeps its diagnosed-defect revision as the parent snapshot and repaired rev 2 as current.
    revisions.push({ id: `rev_${physEx.initial.id}_1`, projectId: physEx.initial.id, revisionNumber: 1, createdAt: now, label: 'Diagnosed physical defect geometry (preset defect flags off)', snapshot: clone(physEx.initial), summary: physEx.initial.lastChangeSummary ?? [] });
    revisions.push({ id: `rev_${physEx.repaired.id}_2`, projectId: physEx.repaired.id, revisionNumber: 2, createdAt: now, label: 'Repaired physical envelope comparison', snapshot: clone(physEx.repaired), summary: physEx.repaired.lastChangeSummary ?? [] });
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
      seededExamples: ['detail.floor-buildup', 'connection.joist-hanger', 'envelope.workshop', 'envelope.physical-wall', 'roof.ridge-joint', 'roof.ridge-joint-built-up', 'round6.novel-bench', 'round6.heldback-rack'],
      activeProjectId: (shed ?? projects[0]).id,
      updatedAt: now,
    };
  }

  private readState(file: string, captured?: Buffer): { state: WorkspaceState; raw: Buffer } {
    const raw = captured ?? fs.readFileSync(file);
    const parsed = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) as WorkspaceState;
    // A syntactically valid but malformed workspace must not masquerade as a new empty installation.
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects)) throw new Error('Workspace is missing its project catalogue.');
    if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== 1) throw new Error('Unsupported workspace schema version. Preserve this file and open it with the compatible BuildWorks version.');
    for (const k of ['inventory','library','catalog','revisions','redo','chat','journal'] as const) {
      if (parsed[k] !== undefined && !Array.isArray(parsed[k])) throw new Error(`Malformed workspace field: ${k}.`);
    }
    const ids = new Set<string>();
    const knownSchema=(p:Project)=>p.schemaVersion===undefined||Number(p.schemaVersion)===1||p.schemaVersion===2;
    for (const p of parsed.projects) {
      if(p&&!knownSchema(p))throw new Error('Unsupported project schema version. Preserve this workspace and open it with the compatible BuildWorks version.');
      if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) || !p.design || !Array.isArray(p.design.nodes) || !p.preferences || !Number.isSafeInteger(p.revisionNumber) || p.revisionNumber < 1) throw new Error('Workspace contains a malformed or duplicate project identity.');
      ids.add(p.id);
    }
    for(const r of [...(parsed.revisions??[]),...(parsed.redo??[]).map(x=>x.revision)]) if(r?.snapshot&&!knownSchema(r.snapshot)) throw new Error('Unsupported project schema version in retained history; workspace preserved.');
    return { state: parsed, raw };
  }

  private digest(raw: string | Buffer): string { return crypto.createHash('sha256').update(raw).digest('hex'); }

  private load(): WorkspaceState {
    const hasMain = fs.existsSync(this.dataFile);
    const hasBackup = fs.existsSync(this.backupFile);
    // Read the actual primary once; failure to read is not permission to replace it.
    const primaryRaw = hasMain ? fs.readFileSync(this.dataFile) : undefined;
    if (!hasMain && !hasBackup) {
      const s = this.migrate(this.seed());
      this.writeState(s, false);
      return s;
    }
    if (hasMain) {
      let loaded: ReturnType<Store['readState']> | undefined;
      try { loaded=this.readState(this.dataFile,primaryRaw); }
      catch (err) {
        if (err instanceof Error && /^Unsupported (workspace|project) schema version/.test(err.message)) throw err;
        try { fs.writeFileSync(`${this.dataFile}.corrupt-${Date.now()}-${crypto.randomUUID().slice(0,8)}`,primaryRaw!,{flag:'wx',mode:0o600}); }
        catch { throw new Error('Workspace could not be opened or safely preserved. No data were replaced. Restore a verified backup or check folder permissions.'); }
      }
      if (loaded) {
        this.diskDigest=this.digest(loaded.raw);
        const original=JSON.stringify(loaded.state);
        try {
          const migrated=this.migrate(loaded.state);
          // Persist additive upgrades once so generated example IDs and catalogue migrations are
          // stable across restarts; previous valid file is kept as the backup.
          if(JSON.stringify(migrated)!==original) this.writeState(migrated);
          return migrated;
        } catch(err) { throw new Error(`Workspace migration could not be completed. Existing primary data was not replaced by an empty workspace. ${err instanceof Error ? err.message : ''}`); }
      }
    }
    if (hasBackup) {
      try {
        const { state,raw:backupRaw } = this.readState(this.backupFile);
        const recovered = this.migrate(state);
        // The primary may be missing or corrupt. DO NOT replace the good backup with its bytes.
        this.writeState(recovered,false,{primary:primaryRaw===undefined?null:this.digest(primaryRaw),backup:this.digest(backupRaw)});
        return recovered;
      } catch (err) {
        throw new Error(`Workspace recovery failed. Primary and backup are preserved; no empty workspace was created. ${err instanceof Error ? err.message : ''}`);
      }
    }
    throw new Error('The workspace cannot be read and no verified backup exists. Original data preserved; recover a backup or choose a separate new data folder.');
  }

  private hydrateProject(p:Project):Project {
    if(p.schemaVersion!==undefined && Number(p.schemaVersion)!==1 && p.schemaVersion!==2) throw new Error('Unsupported project schema version. Do not downgrade this project.');
    p.progress ??= { completedSteps: [], shopping: {} };
    p.progress.completedSteps ??= []; p.progress.shopping ??= {};
    p.constraints ??= []; p.assumptions ??= []; p.unknowns ??= [];
    p.preferences.substitutes ??= {};
    p.schemaVersion=2;
    return p;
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
    const oldProvider=s.provider??DEFAULT_PROVIDER;
    s.provider = { provider:oldProvider.provider??DEFAULT_PROVIDER.provider,baseUrl:oldProvider.baseUrl??DEFAULT_PROVIDER.baseUrl,model:oldProvider.model??DEFAULT_PROVIDER.model,maxOutputTokens:oldProvider.maxOutputTokens??DEFAULT_PROVIDER.maxOutputTokens,temperature:oldProvider.temperature??DEFAULT_PROVIDER.temperature,enabled:oldProvider.enabled??DEFAULT_PROVIDER.enabled };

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
    // Round 4: add the geometry-derived physical envelope example once (diagnosed rev 1 + repaired rev 2) without touching user projects.
    if (!s.seededExamples.includes('envelope.physical-wall')) {
      const physEx = createPhysicalEnvelopeExample();
      s.projects.push(physEx.repaired);
      s.revisions.push({ id: `rev_${physEx.initial.id}_1`, projectId: physEx.initial.id, revisionNumber: 1, createdAt: physEx.initial.createdAt, label: 'Diagnosed physical defect geometry (preset defect flags off)', snapshot: clone(physEx.initial), summary: physEx.initial.lastChangeSummary ?? [] });
      s.revisions.push({ id: `rev_${physEx.repaired.id}_2`, projectId: physEx.repaired.id, revisionNumber: 2, createdAt: physEx.repaired.updatedAt, label: 'Repaired physical envelope comparison', snapshot: clone(physEx.repaired), summary: physEx.repaired.lastChangeSummary ?? [] });
      s.seededExamples.push('envelope.physical-wall');
    }
    // Round 5: add the corrected roof-joint demo project once (no changes to user projects or accepted revisions).
    if (!s.seededExamples.includes('roof.ridge-joint')) {
      const roofEx = createRoofJointExample();
      s.projects.push(roofEx);
      s.revisions.push({ id: `rev_${roofEx.id}_1`, projectId: roofEx.id, revisionNumber: 1, createdAt: roofEx.createdAt, label: 'Round 5 roof-joint demo — finished geometry', snapshot: clone(roofEx), summary: roofEx.lastChangeSummary ?? [] });
      s.seededExamples.push('roof.ridge-joint');
    }
    // Round 6: saved examples of the typed-primitive composition exercise (bench, held-back rack) and the second roof ridge variant.
    if (!s.seededExamples.includes('roof.ridge-joint-built-up')) {
      const built = createRoofJointExample();
      built.id = `proj_${crypto.randomBytes(4).toString('hex')}`;
      const appliedBuilt = applyOperations(built, [
        { op: 'setNodeParam', nodeId: built.design.nodes[0].id, key: 'ridgeThickness', value: 3 },
        { op: 'rename', name: 'Gable roof joint - built-up double ridge (on hold)' },
      ]).project;
      appliedBuilt.lastChangeSummary = ['Round 6 roof variant: two separate 1.5 in ridge plies; connection schedule unresolved (release held)'];
      s.projects.push(appliedBuilt);
      s.revisions.push({ id: `rev_${appliedBuilt.id}_1`, projectId: appliedBuilt.id, revisionNumber: 1, createdAt: appliedBuilt.createdAt, label: 'Round 6 roof variant — built-up double ridge on hold', snapshot: clone(appliedBuilt), summary: appliedBuilt.lastChangeSummary ?? [] });
      s.seededExamples.push('roof.ridge-joint-built-up');
    }
    if (!s.seededExamples.includes('round6.novel-bench') && !s.projects.some((p) => p.name === 'Novel rolling workbench - 6 measured totes')) {
      const bench = createRound6BenchExample();
      s.projects.push(bench);
      s.revisions.push({ id: `rev_${bench.id}_1`, projectId: bench.id, revisionNumber: 1, createdAt: bench.createdAt, label: 'Round 6 saved example — novel rolling workbench from typed primitives', snapshot: clone(bench), summary: bench.lastChangeSummary ?? [] });
      s.seededExamples.push('round6.novel-bench');
    }
    if (!s.seededExamples.includes('round6.heldback-rack') && !s.projects.some((p) => /^Held-back design: wall-mounted lumber rack/.test(p.name))) {
      const rack = createRound6RackExample();
      s.projects.push(rack);
      s.revisions.push({ id: `rev_${rack.id}_1`, projectId: rack.id, revisionNumber: 1, createdAt: rack.createdAt, label: 'Round 6 saved example — held-back rack (arm 3 modified)', snapshot: clone(rack), summary: rack.lastChangeSummary ?? [] });
      s.seededExamples.push('round6.heldback-rack');
    }
    // Merge new default catalog entries, and enrich only exact old sample rows.
    s.catalog = mergeCatalogDefaults(s.catalog, buildDefaultCatalog());
    if (!s.activeProjectId || !s.projects.some((p) => p.id === s.activeProjectId)) s.activeProjectId = s.projects[0]?.id;
    for(const p of s.projects) this.hydrateProject(p);
    return s;
  }

  private writeFileAtomically(file: string, data: string|Buffer): void {
    const tmp = `${file}.tmp-${process.pid}-${crypto.randomUUID().slice(0,8)}`;
    let fd: number | undefined;
    try {
      fd = fs.openSync(tmp, 'wx', 0o600);
      fs.writeFileSync(fd, data, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd); fd = undefined;
      fs.renameSync(tmp, file);
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch { /* best effort */ }
      try { fs.unlinkSync(tmp); } catch { /* renamed or unavailable */ }
    }
  }

  private writeState(state: WorkspaceState, preserveBackup = true, recovering?:{primary:string|null;backup:string}): void {
    const unlock=acquireLocalLock(path.join(this.dataDir,'workspace-write.lock'),'Workspace write');
    try {
    // Reject another process's intervening writes, even if revision numbers were reused after undo.
    const exists = fs.existsSync(this.dataFile);
    const raw = exists ? fs.readFileSync(this.dataFile) : undefined;
    if (recovering) {
      const primaryDigest=raw===undefined?null:this.digest(raw);
      const backupDigest=fs.existsSync(this.backupFile)?this.digest(fs.readFileSync(this.backupFile)):null;
      if(primaryDigest!==recovering.primary||backupDigest!==recovering.backup) throw new Error('Primary or backup changed during recovery. Reopen the newest workspace; no recovered stale copy was written.');
    }
    if (!recovering && this.diskDigest !== undefined && (raw === undefined || this.digest(raw) !== this.diskDigest)) {
      throw new Error('Workspace changed on disk by another process. Your edit was not saved; reopen this workspace before retrying.');
    }
    if (!recovering && this.diskDigest === undefined && exists) {
      throw new Error('Workspace was created by another process. Reopen rather than overwriting it.');
    }
    state.updatedAt = nowIso();
    const next = JSON.stringify(state, null, 2);
    if (preserveBackup && raw !== undefined) this.writeFileAtomically(this.backupFile, raw);
    this.writeFileAtomically(this.dataFile, next);
    this.diskDigest = this.digest(next);
    // Best-effort POSIX directory fsync; Windows does not expose fsync of a directory.
    if (process.platform !== 'win32') {
      try { const fd = fs.openSync(this.dataDir, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { /* unsupported filesystem */ }
    }
    } finally { unlock(); }
  }

  save(): void {
    if (this.transactionDepth) { this.transactionDirty = true; return; }
    try {
      this.writeState(this.state);
      this.durableState = clone(this.state);
    } catch (e) {
      this.state = clone(this.durableState);
      throw e;
    }
  }

  /** One synchronous durable save for a multi-step mutation. No network or other await inside. */
  runAtomic<T>(fn: () => T): T {
    if (this.transactionDepth) return fn();
    const previous = clone(this.state);
    this.transactionDepth = 1;
    this.transactionDirty = false;
    try {
      const result = fn();
      if (result && typeof (result as { then?: unknown }).then === 'function') throw new Error('Store transaction must be synchronous.');
      this.transactionDepth = 0;
      if (this.transactionDirty) this.save();
      return result;
    } catch (e) {
      this.state = previous;
      throw e;
    } finally {
      this.transactionDepth = 0;
      this.transactionDirty = false;
    }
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
    const maxRev = Math.max(existing.revisionNumber, ...revs.map((r) => r.revisionNumber), ...(this.state.redo??[]).filter(r=>r.projectId===existing.id).map(r=>r.revision.revisionNumber), 1);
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
    const restored = this.hydrateProject(clone(prev.snapshot));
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
    const restored = this.hydrateProject(clone(entry.revision.snapshot));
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
    const restored = this.hydrateProject(clone(target.snapshot));
    restored.revisionNumber = Math.max(existing.revisionNumber, ...revs.map((r) => r.revisionNumber), ...(this.state.redo??[]).filter(r=>r.projectId===projectId).map(r=>r.revision.revisionNumber)) + 1;
    restored.updatedAt = nowIso();
    restored.lastChangeSummary = [`Restored content from revision ${target.revisionNumber}`];
    const idx = this.state.projects.findIndex((p) => p.id === projectId);
    this.state.projects[idx] = restored;
    const rev = this.revisionRecord(restored, `Restored from rev ${target.revisionNumber}`, restored.lastChangeSummary, opts.analysis);
    this.state.revisions.push(rev);
    this.state.redo = (this.state.redo ?? []).filter(x => x.projectId !== projectId);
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
    const fork = this.hydrateProject(clone(base));
    fork.id = `proj_${crypto.randomUUID().slice(0, 8)}`;
    fork.name = opts.name?.trim() || `${base.name} (fork)`;
    fork.createdAt = nowIso();
    fork.updatedAt = nowIso();
    fork.revisionNumber = 1;
    fork.locked = false;
    fork.progress = { completedSteps: [], shopping: {} };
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
  appendJournal(projectId: string, inputs: PhysicalEventInput[], validate?: (prospective: PhysicalEvent[]) => void): { events: PhysicalEvent[]; appended: PhysicalEvent[]; duplicates: PhysicalEventInput[] } {
    if (!this.getProject(projectId)) throw new PhysicalJournalError('Project not found.');
    const res = appendPhysicalEvents(this.state.journal ?? [], inputs.map((x) => ({ ...x, projectId })), { projectId });
    if (res.appended.length) {
      const prospective = [...(this.state.journal ?? []), ...res.appended];
      validatePhysicalJournal(prospective, this.state.inventory, res.appended.map(e=>e.id));
      validate?.(prospective);
      this.state.journal = prospective;
      this.save();
    }
    return res;
  }

  journalFor(projectId: string): PhysicalEvent[] {
    return (this.state.journal ?? []).filter((e) => e.projectId === projectId).sort((a, b) => a.seq - b.seq);
  }

  setInventory(inventory: InventoryItem[]): InventoryItem[] {
    const next = clone(inventory);
    const ids = new Set<string>();
    for (const it of next) {
      if (!Number.isFinite(it.qty) || it.qty < 0) throw new Error(`Inventory quantity for "${it.name}" must be zero or positive.`);
      if (!it.id) it.id = `inv_${crypto.randomUUID().slice(0, 8)}`;
      if (ids.has(it.id)) throw new Error('Inventory rows must have unique physical stock identities.');
      ids.add(it.id);
      if (!it.name?.trim() || !it.itemKey?.trim() || !['item','sheet','linear'].includes(it.kind) || !Number.isFinite(it.unitCost) || it.unitCost < 0) throw new Error('Invalid inventory identity, kind or cost.');
      if (it.kind === 'sheet' && (![it.actualWidth,it.actualLength,it.thickness].every(v=>Number.isFinite(v)&&v>0))) throw new Error('Sheet inventory needs positive actual dimensions.');
      if (it.kind === 'linear' && (!Number.isFinite(it.length) || it.length<=0 || !it.nominal?.trim())) throw new Error('Linear inventory needs a positive stock length and nominal size.');
    }
    this.state.inventory = next;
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
    if (!item.itemKey?.trim() || ['__proto__','constructor','prototype'].includes(item.itemKey)) throw new Error('Valid catalog itemKey is required.');
    if (!['sheet','linear','item'].includes(item.kind) || !item.name?.trim()) throw new Error('Catalogue row needs a supported kind and name.');
    if (item.price !== undefined && item.price !== null && (!Number.isFinite(item.price)||item.price<0)) throw new Error('Price must be nonnegative or unknown.');
    if (item.packQty !== undefined && (!Number.isSafeInteger(item.packQty)||item.packQty<1)) throw new Error('Package quantity must be a positive whole count.');
    for (const k of ['width','length','thickness','actualWidth','actualLength','actualThickness','capacityLb','coverageSqFt'] as const) if (item[k] !== undefined && (!Number.isFinite(item[k])||Number(item[k])<=0)) throw new Error(`Invalid catalogue dimension or rating: ${k}.`);
    if (item.sourceUrl !== undefined && item.sourceUrl.trim()) {
      let url:URL; try {url=new URL(item.sourceUrl);} catch {throw new Error('Enter a valid product source URL.');}
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error('Product source must be a normal HTTP(S) URL without credentials.');
    }
    const it = clone(item);
    const idx = this.state.catalog.findIndex((c) => c.itemKey === it.itemKey);
    if (idx >= 0) this.state.catalog[idx] = { ...this.state.catalog[idx], ...it, source: 'edited' };
    else this.state.catalog.push({ ...it, department:it.department??'Other',supplier:it.supplier??'Manual entry',price:it.price??null,priceConfidence:it.priceConfidence??'unknown',availability:it.availability??'unknown',packQty:it.packQty??1,unit:it.unit??(it.kind==='linear'?'board':it.kind==='sheet'?'sheet':'each'), source:'imported' });
    this.save();
    return this.state.catalog.find((c) => c.itemKey === it.itemKey)!;
  }

  deleteCatalog(itemKey: string): void {
    this.state.catalog = this.state.catalog.filter((c) => c.itemKey !== itemKey);
    this.save();
  }

  setProvider(patch: Partial<ProviderConfig>): ProviderConfig {
    const cur=this.state.provider;
    const p: ProviderConfig = {provider:patch.provider??cur.provider,baseUrl:patch.baseUrl??cur.baseUrl,model:patch.model??cur.model,maxOutputTokens:patch.maxOutputTokens??cur.maxOutputTokens,temperature:patch.temperature??cur.temperature,enabled:patch.enabled??cur.enabled};
    providerOrigin(p.baseUrl);
    if (!['deepseek','openai-compatible'].includes(p.provider) || typeof p.model !== 'string' || !p.model.trim() || typeof p.enabled !== 'boolean') throw new Error('Invalid provider settings.');
    p.maxOutputTokens = Math.max(64, Math.min(8000, Math.round(Number.isFinite(Number(p.maxOutputTokens)) ? Number(p.maxOutputTokens) : 1400)));
    p.temperature = Math.max(0, Math.min(1.5, Number.isFinite(Number(p.temperature)) ? Number(p.temperature) : 0.2));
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
