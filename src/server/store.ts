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
    // Round 4: add the geometry-derived physical envelope example once (diagnosed rev 1 + repaired rev 2) without touching user projects.
    if (!s.seededExamples.includes('envelope.physical-wall')) {
      const physEx = createPhysicalEnvelopeExample();
      s.projects.push(physEx.repaired);
      s.revisions.push({ id: `rev_${physEx.initial.id}_1`, projectId: physEx.initial.id, revisionNumber: 1, createdAt: physEx.initial.createdAt, label: 'Diagnosed physical defect geometry (preset defect flags off)', snapshot: clone(physEx.initial), summary: physEx.initial.lastChangeSummary ?? [] });
      s.revisions.push({ id: `rev_${physEx.repaired.id}_2`, projectId: physEx.repaired.id, revisionNumber: 2, createdAt: physEx.repaired.updatedAt, label: 'Repaired physical envelope comparison', snapshot: clone(physEx.repaired), summary: physEx.repaired.lastChangeSummary ?? [] });
      s.seededExamples.push('envelope.physical-wall');
    }
    // Round 5: add the corrected roof-joint demo project once (no changes to user projects or accepted revisions).
    for (const pr of s.projects) {
      // Round 6: generated roof demo name becomes immutable; live dimensions are shown separately. User renames are preserved.
      if (/^Gable roof joint\s*[-\u2014]\s*8[x\u00d7]8 shed\b/i.test(pr.name)) pr.name = 'Gable roof joint - 8x8 shed';
    }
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
