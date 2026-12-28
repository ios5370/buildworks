/**
 * Physical event journal, ledger and cut-short recovery.
 *
 * Design revisions are intentionally separate from physical reality:
 *  - a design undo never undoes a cut, a short board, a purchase or an installed part;
 *  - corrections are compensating entries (`correct` referencing an earlier event);
 *  - imports are idempotent by `sourceId`;
 *  - salvaged offcuts become single-copy physical assets and can be consumed only once.
 */
import type { Analysis, InventoryItem, Project, PurchaseCatalogItem } from './types';
import { newId } from './evaluate';

export type PhysicalEventKind =
  | 'acquire'
  | 'cut'
  | 'short'
  | 'install'
  | 'damage'
  | 'return'
  | 'salvage'
  | 'measure'
  | 'correct'
  | 'recover';

export interface PhysicalEvent {
  id: string;
  seq: number;
  projectId: string;
  at: string;
  kind: PhysicalEventKind;
  sourceId?: string;
  reversesEventId?: string;
  partId?: string;
  unitId?: string;
  assetId?: string;
  inventoryId?: string;
  actualLengthIn?: number;
  actualWidthIn?: number;
  actualThicknessIn?: number;
  actualHeightIn?: number;
  qty?: number;
  note?: string;
  payload?: Record<string, unknown>;
}

export type PhysicalEventInput = Omit<PhysicalEvent, 'id' | 'seq' | 'at'> & { at?: string };

export interface PhysicalAsset {
  assetId: string;
  kind: 'inventory' | 'purchase' | 'offcut';
  label: string;
  material?: string;
  thicknessIn?: number;
  nominal?: string;
  lengthIn?: number;
  widthIn?: number;
  thicknessInSpec?: number;
  quantity: number;
  remainingQty: number;
  consumedBy: string[];
  sourceEventId?: string;
  inventoryId?: string;
  unitCost?: number;
  notes?: string;
  /** Round 4: project whose journal salvaged this offcut (cross-project once-only carry). */
  originProjectId?: string;
}

export interface PhysicalUnitState {
  unitId: string;
  partId: string;
  description: string;
  componentName: string;
  status: 'pending' | 'cut' | 'short' | 'installed' | 'damaged' | 'returned' | 'recovered';
  events: string[];
  actualLengthIn?: number;
  actualWidthIn?: number;
  note?: string;
}

export interface PhysicalLedger {
  projectId: string;
  eventCount: number;
  effectiveEventCount: number;
  correctedEventIds: string[];
  units: PhysicalUnitState[];
  assets: PhysicalAsset[];
  offcuts: PhysicalAsset[];
  shortUnits: PhysicalUnitState[];
  installedUnits: PhysicalUnitState[];
  measures: Array<{ eventId: string; at: string; name: string; partId?: string; location?: string; actualLengthIn?: number; actualWidthIn?: number; actualHeightIn?: number; note?: string }>;
  totals: { totalUnits: number; cut: number; short: number; installed: number; pending: number; offcutsAvailable: number };
}

export class PhysicalJournalError extends Error {}

function num(v: unknown, label: string, opts: { allowZero?: boolean; max?: number } = {}): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new PhysicalJournalError(`${label} must be a finite number.`);
  if (opts.allowZero ? n < 0 : n <= 0) throw new PhysicalJournalError(`${label} must be ${opts.allowZero ? 'zero or positive' : 'positive'}.`);
  if (opts.max !== undefined && n > opts.max) throw new PhysicalJournalError(`${label} must be at most ${opts.max}.`);
  return n;
}

const KINDS: PhysicalEventKind[] = ['acquire', 'cut', 'short', 'install', 'damage', 'return', 'salvage', 'measure', 'correct', 'recover'];

/** Validate and append events. Duplicate `sourceId` imports are ignored idempotently. */
export function appendPhysicalEvents(
  existing: PhysicalEvent[],
  inputs: PhysicalEventInput[],
  opts: { projectId: string; now?: string } = { projectId: '' },
): { events: PhysicalEvent[]; appended: PhysicalEvent[]; duplicates: PhysicalEventInput[] } {
  if (!Array.isArray(inputs) || inputs.length === 0) throw new PhysicalJournalError('At least one physical event is required.');
  const projectId = opts.projectId || inputs[0].projectId;
  if (!projectId) throw new PhysicalJournalError('A project id is required.');
  const events = existing.map((e) => ({ ...e }));
  const seenSource = new Set(events.filter((e) => e.projectId === projectId && e.sourceId).map((e) => e.sourceId!));
  const appended: PhysicalEvent[] = [];
  const duplicates: PhysicalEventInput[] = [];
  let seq = events.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  const batchSource = new Set<string>();
  const now = opts.now ?? new Date().toISOString();
  for (const raw of inputs) {
    const input: PhysicalEventInput = { ...raw, projectId: raw.projectId || projectId };
    if (!KINDS.includes(input.kind)) throw new PhysicalJournalError(`Unknown physical event kind "${String(input.kind)}".`);
    if (input.sourceId) {
      if (seenSource.has(input.sourceId) || batchSource.has(input.sourceId)) {
        duplicates.push(input);
        continue;
      }
      batchSource.add(input.sourceId);
    }
    if (input.kind === 'correct') {
      const target = events.find((e) => e.id === input.reversesEventId && e.projectId === input.projectId);
      if (!target) throw new PhysicalJournalError(`Correction target "${input.reversesEventId ?? ''}" was not found in this project's journal.`);
      if (target.kind === 'correct') throw new PhysicalJournalError('A correction entry cannot itself be corrected; append a new entry for the intended physical action instead.');
      const already = events.some((e) => e.kind === 'correct' && e.reversesEventId === target.id && !events.some((c) => c.kind === 'correct' && c.reversesEventId === e.id));
      if (already) throw new PhysicalJournalError(`Event "${target.id}" is already corrected.`);
    }
    for (const key of ['actualLengthIn', 'actualWidthIn', 'actualThicknessIn', 'actualHeightIn'] as const) {
      if (input[key] !== undefined) input[key] = num(input[key], key, { max: 1000 });
    }
    if (input.qty !== undefined) input.qty = num(input.qty, 'Quantity', { max: 1e6 });
    if ((input.kind === 'cut' || input.kind === 'short') && !input.partId && !input.unitId) {
      throw new PhysicalJournalError(`A ${input.kind} event must identify a partId or unitId.`);
    }
    if (input.kind === 'short' && input.actualLengthIn === undefined && input.actualWidthIn === undefined) {
      throw new PhysicalJournalError('A short/damaged cut must record the actual length or width that came out short.');
    }
    if (input.kind === 'salvage' && input.actualLengthIn === undefined && input.actualWidthIn === undefined) {
      throw new PhysicalJournalError('A salvaged offcut needs at least one actual dimension.');
    }
    if (input.kind === 'salvage') {
      const explicitAssetId = input.assetId || (typeof input.payload?.assetId === 'string' ? input.payload.assetId : undefined);
      if (explicitAssetId) {
        // Check against currently effective salvage entries (ignore corrected entries).
        const correctedNow = new Set(events.filter((e) => e.kind === 'correct' && e.reversesEventId).map((e) => e.reversesEventId));
        const exists = events.some((e) => e.kind === 'salvage' && !correctedNow.has(e.id) && e.projectId === input.projectId && (e.assetId || (typeof e.payload?.assetId === 'string' ? e.payload.assetId : undefined) || `offcut:${e.id}`) === explicitAssetId);
        if (exists) throw new PhysicalJournalError(`Offcut asset "${explicitAssetId}" already exists; the same physical offcut cannot be salvaged twice.`);
      }
    }
    seq += 1;
    const ev: PhysicalEvent = { ...input, id: newId('pe'), seq, projectId: input.projectId, at: input.at ?? now };
    events.push(ev);
    appended.push(ev);
  }
  return { events, appended, duplicates };
}

export function effectiveEvents(events: PhysicalEvent[], projectId?: string): PhysicalEvent[] {
  const scoped = projectId ? events.filter((e) => e.projectId === projectId) : events;
  const corrected = new Set<string>();
  for (const e of scoped) if (e.kind === 'correct' && e.reversesEventId) corrected.add(e.reversesEventId);
  return scoped.filter((e) => !corrected.has(e.id)).sort((a, b) => a.seq - b.seq);
}

function assetMatchesSpec(asset: PhysicalAsset, spec: { kind: 'sheet' | 'linear'; material: string; thickness?: number; nominal?: string }): boolean {
  if (asset.material !== spec.material) return false;
  if (spec.kind === 'sheet') {
    if (!(asset.lengthIn && asset.widthIn)) return false;
    if (asset.thicknessInSpec !== undefined && Math.abs(asset.thicknessInSpec - (spec.thickness ?? 0)) > 0.009) return false;
    return asset.quantity > 0;
  }
  return asset.nominal === spec.nominal && !!asset.lengthIn;
}

function assetFits(asset: PhysicalAsset, spec: { kind: 'sheet' | 'linear'; widthIn: number; lengthIn: number }, kerf: number): boolean {
  if (spec.kind === 'linear') return !!asset.lengthIn && asset.lengthIn + 1e-6 >= spec.lengthIn + kerf;
  const aw = asset.widthIn ?? 0;
  const al = asset.lengthIn ?? 0;
  const fits = (a: number, b: number) => (a + 1e-6 >= spec.lengthIn + kerf * 2 && b + 1e-6 >= spec.widthIn + kerf * 2);
  return fits(al, aw) || fits(aw, al);
}

/**
 * Replay the journal into a physical ledger.
 * `assets` starts with inventory copies that have NOT been consumed by effective `recover`/`cut`
 * events that point at a stock asset. Salavage events create one-copy offcut assets.
 */
export function buildPhysicalLedger(project: Project, analysis: Analysis | null, inventory: InventoryItem[], events: PhysicalEvent[], otherEvents: PhysicalEvent[] = []): PhysicalLedger {
  const projectId = project.id;
  const all = events.filter((e) => e.projectId === projectId).sort((a, b) => a.seq - b.seq);
  const corrected = new Set<string>();
  for (const e of all) if (e.kind === 'correct' && e.reversesEventId) corrected.add(e.reversesEventId);
  const effective = all.filter((e) => !corrected.has(e.id));
  // Round 4: other projects effective journal events. Salvaged offcuts are global physical assets:
  // an offcut salvaged in project A can be consumed once by a recovery in project B, and consumption
  // anywhere in the journal is visible everywhere (including after restart).
  const foreignAll = otherEvents.filter((e) => e.projectId !== projectId).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const foreignCorrected = new Set<string>();
  for (const e of foreignAll) if (e.kind === 'correct' && e.reversesEventId) foreignCorrected.add(e.reversesEventId);
  const foreignEffective = foreignAll.filter((e) => !foreignCorrected.has(e.id));
  const allEffective = [...effective, ...foreignEffective];
  const kerf = Math.max(0, project.preferences.kerfIn ?? 0.125);

  // Inventory assets. Each sellable unit is an individual asset so it can be consumed at most once.
  const assets: PhysicalAsset[] = [];
  for (const it of inventory) {
    const qty = Math.floor(Number(it.qty) || 0);
    for (let k = 1; k <= qty; k++) {
      assets.push({
        assetId: `inv:${it.id}#${k}`,
        kind: 'inventory',
        label: `${it.name} #${k}${it.location ? ` (${it.location})` : ''}`,
        material: it.kind === 'item' ? undefined : it.material,
        thicknessIn: it.kind === 'sheet' ? it.thickness : undefined,
        thicknessInSpec: it.kind === 'sheet' ? it.thickness : undefined,
        nominal: it.kind === 'linear' ? it.nominal : undefined,
        lengthIn: it.kind === 'sheet' ? Math.max(it.actualWidth, it.actualLength) : it.kind === 'linear' ? it.length : undefined,
        widthIn: it.kind === 'sheet' ? Math.min(it.actualWidth, it.actualLength) : it.kind === 'linear' ? it.width : undefined,
        quantity: 1,
        remainingQty: 1,
        consumedBy: [],
        inventoryId: it.id,
        unitCost: it.unitCost,
        notes: it.kind === 'item' ? `Hardware/supply item (${it.unit})` : undefined,
      });
    }
  }
  // Index inventory ids for consumption lookup.
  const invAssetById = new Map<string, PhysicalAsset[]>();
  for (const a of assets) if (a.inventoryId) invAssetById.set(a.inventoryId, [...(invAssetById.get(a.inventoryId) ?? []), a]);

  // Salvaged offcuts become new single-copy physical assets (own and foreign journals; globally unique assetId).
  for (const e of allEffective) {
    if (e.kind !== 'salvage') continue;
    const p = e.payload ?? {};
    const assetId = e.assetId || (typeof p.assetId === 'string' && p.assetId) || `offcut:${e.id}`;
    if (assets.some((a) => a.assetId === assetId)) throw new PhysicalJournalError(`Offcut asset "${assetId}" already exists; the same physical offcut cannot be salvaged twice.`);
    const len = e.actualLengthIn ?? (typeof p.actualLengthIn === 'number' ? p.actualLengthIn : undefined);
    const wid = e.actualWidthIn ?? (typeof p.actualWidthIn === 'number' ? p.actualWidthIn : undefined);
    if (p.sourceEventId !== undefined) {
      // Source-event linkage is optional, but if a source cut event is given, only one salvage per source cut piece across the whole journal.
      const source = allEffective.find((x) => x.id === p.sourceEventId);
      if (source) {
        const prior = allEffective.filter((x) => x.kind === 'salvage' && x.id !== e.id && x.payload?.sourceEventId === source.id);
        if (prior.length > 0) throw new PhysicalJournalError(`The remainder from cut event "${source.id}" was already salvaged as an offcut.`);
      }
    }
    assets.push({
      assetId,
      kind: 'offcut',
      label: e.note || `Salvaged offcut ${String(p.material ?? 'stock')} ${len?.toFixed(2) ?? '?'} x ${wid?.toFixed(2) ?? '?'} in`,
      material: typeof p.material === 'string' ? p.material : undefined,
      thicknessInSpec: typeof p.thicknessIn === 'number' ? p.thicknessIn : undefined,
      thicknessIn: typeof p.thicknessIn === 'number' ? p.thicknessIn : undefined,
      nominal: typeof p.nominal === 'string' ? p.nominal : undefined,
      lengthIn: len ?? wid,
      widthIn: len !== undefined && wid !== undefined ? wid : undefined,
      quantity: 1,
      remainingQty: 1,
      consumedBy: [],
      sourceEventId: e.id,
      originProjectId: e.projectId,
      notes: `Salvaged ${e.at.slice(0, 10)}${e.partId ? ` from ${e.partId}` : ''}${e.projectId !== projectId ? ` in project ${e.projectId} (carried offcut - usable once)` : ''}`,
    });
  }

  // Consume assets referenced by effective recover/cut events. Offcut assets are global physical pieces:
  // consumption in any project counts once. Inventory copies are consumed only by their own project's events.
  for (const e of allEffective) {
    if (e.kind !== 'recover' && e.kind !== 'cut') continue;
    const assetId = e.assetId || (typeof e.payload?.assetId === 'string' ? e.payload.assetId : undefined);
    const ownEvent = e.projectId === projectId;
    const offcut = assetId ? assets.find((a) => a.assetId === assetId && a.kind === 'offcut') : undefined;
    if (offcut) {
      if (offcut.remainingQty <= 0) throw new PhysicalJournalError(`Asset "${offcut.assetId}" has already been consumed by event "${offcut.consumedBy[0] ?? '?'}"; the same piece cannot be used twice.`);
      offcut.remainingQty -= 1;
      offcut.consumedBy.push(e.id);
      continue;
    }
    if (!ownEvent) continue;
    let asset = assetId ? assets.find((a) => a.assetId === assetId && a.kind !== 'offcut') : undefined;
    if (!asset && e.inventoryId) {
      const pool = invAssetById.get(e.inventoryId) ?? [];
      asset = pool.find((a) => a.remainingQty > 0);
    }
    if (asset) {
      if (asset.remainingQty <= 0) throw new PhysicalJournalError(`Asset "${asset.assetId}" has already been consumed by event "${asset.consumedBy[0] ?? '?'}"; the same piece cannot be used twice.`);
      asset.remainingQty -= 1;
      asset.consumedBy.push(e.id);
    }
  }

  // Unit states.
  const units: PhysicalUnitState[] = [];
  const unitById = new Map<string, PhysicalUnitState>();
  const ensureUnit = (partId: string, unitId?: string): PhysicalUnitState => {
    const part = analysis?.scene.parts.find((p) => p.id === partId);
    const qty = Math.max(1, Math.round(part?.qty ?? 1));
    let uid = unitId;
    if (!uid) {
      // pick the first unit without a physical record
      for (let k = 1; k <= qty; k++) {
        const c = `${partId}#${k}`;
        if (!unitById.has(c)) { uid = c; break; }
      }
      uid = uid ?? `${partId}#1`;
    }
    let u = unitById.get(uid);
    if (!u) {
      u = {
        unitId: uid,
        partId,
        description: part?.description ?? uid.split(':').slice(-1)[0],
        componentName: part?.componentName ?? '',
        status: 'pending',
        events: [],
      };
      unitById.set(uid, u);
      units.push(u);
    }
    return u;
  };
  if (analysis) {
    for (const part of analysis.scene.parts) {
      const qty = Math.max(0, Math.round(part.qty));
      for (let k = 1; k <= qty; k++) ensureUnit(part.id, `${part.id}#${k}`);
    }
  }
  const measures: PhysicalLedger['measures'] = [];
  for (const e of effective) {
    if (e.kind === 'measure') {
      const p = e.payload ?? {};
      measures.push({
        eventId: e.id,
        at: e.at,
        name: typeof p.name === 'string' ? p.name : e.note || 'As-built measurement',
        partId: e.partId,
        location: typeof p.location === 'string' ? p.location : undefined,
        actualLengthIn: e.actualLengthIn,
        actualWidthIn: e.actualWidthIn,
        actualHeightIn: e.actualHeightIn,
        note: e.note,
      });
      continue;
    }
    if (!['cut', 'short', 'install', 'damage', 'return', 'recover'].includes(e.kind)) continue;
    const unitRef = e.unitId || e.partId;
    if (!unitRef) continue;
    const partId = e.partId || e.unitId!.split('#')[0];
    const u = ensureUnit(partId, e.unitId || undefined);
    u.events.push(e.id);
    if (e.actualLengthIn !== undefined) u.actualLengthIn = e.actualLengthIn;
    if (e.actualWidthIn !== undefined) u.actualWidthIn = e.actualWidthIn;
    if (e.note) u.note = e.note;
    if (e.kind === 'cut') u.status = 'cut';
    else if (e.kind === 'short') u.status = 'short';
    else if (e.kind === 'install') u.status = 'installed';
    else if (e.kind === 'damage') u.status = 'damaged';
    else if (e.kind === 'return') u.status = 'returned';
    else if (e.kind === 'recover') u.status = 'recovered';
  }
  const effectiveIds = new Set(effective.map((e) => e.id));
  for (const u of units) u.events = u.events.filter((id) => effectiveIds.has(id));
  const offcutAssets = assets.filter((a) => a.kind === 'offcut');
  return {
    projectId,
    eventCount: all.length,
    effectiveEventCount: effective.length,
    correctedEventIds: Array.from(corrected),
    units,
    assets,
    offcuts: offcutAssets,
    shortUnits: units.filter((u) => u.status === 'short'),
    installedUnits: units.filter((u) => u.status === 'installed'),
    measures,
    totals: {
      totalUnits: units.length,
      cut: units.filter((u) => u.status === 'cut').length,
      short: units.filter((u) => u.status === 'short').length,
      installed: units.filter((u) => u.status === 'installed').length,
      pending: units.filter((u) => u.status === 'pending').length,
      offcutsAvailable: offcutAssets.filter((a) => a.remainingQty > 0).length,
    },
  };
}

export interface RecoveryOption {
  id: string;
  kind: 'salvaged-offcut' | 'shop-stock' | 'additional-purchase';
  label: string;
  detail: string;
  assetId?: string;
  inventoryId?: string;
  catalogKey?: string;
  qtyToBuy: number;
  cost: number | null;
  priceConfidence: string;
  unknownPrice: boolean;
  feasible: boolean;
  warning?: string;
}

export interface ShortCutRecovery {
  shortEventId: string;
  unitId?: string;
  partId?: string;
  description: string;
  required: { kind: 'sheet' | 'linear'; material: string; thickness?: number; nominal?: string; widthIn: number; lengthIn: number };
  actual: { lengthIn?: number; widthIn?: number };
  alreadyRecovered: boolean;
  options: RecoveryOption[];
  recommendedOptionId?: string;
  minimumExtraPurchase: { qty: number; catalogKey?: string; name: string; cost: number | null; unknownPrice: boolean } | null;
  notes: string[];
}

/**
 * Find the least-cost physically valid way to replace a cut that came out short.
 * Uses only unconsumed salvaged offcuts / unconsumed shop stock, then a minimum additional purchase.
 * An unknown price is never treated as free and never outranks a known lower-cost option.
 */
export function planShortCutRecovery(
  project: Project,
  analysis: Analysis,
  events: PhysicalEvent[],
  shortEventId: string,
  inventory: InventoryItem[],
  catalog: PurchaseCatalogItem[],
  otherEvents: PhysicalEvent[] = [],
): ShortCutRecovery {
  const ledger = buildPhysicalLedger(project, analysis, inventory, events, otherEvents);
  const all = effectiveEvents(events, project.id);
  const short = all.find((e) => e.id === shortEventId);
  if (!short || short.kind !== 'short') throw new PhysicalJournalError('A short-cut event is required for recovery planning.');
  const partId = short.partId || short.unitId?.split('#')[0] || '';
  const part = analysis.scene.parts.find((p) => p.id === partId);
  const alreadyRecovered = all.some((e) =>
    (e.kind === 'recover' || e.kind === 'cut' || e.kind === 'install') &&
    ((e.payload?.shortEventId === shortEventId) || (short.unitId && e.unitId === short.unitId && e.id !== short.id)),
  );
  const kerf = Math.max(0, project.preferences.kerfIn ?? 0.125);
  const trim = Math.max(0, project.preferences.trimAllowanceIn ?? 0);
  const p = short.payload ?? {};
  const kind = part?.stock.kind ?? (p.kind === 'linear' ? 'linear' : 'sheet');
  const material = part?.stock.material ?? String(p.material ?? '');
  const thickness = part?.stock.kind === 'sheet' ? part.stock.thickness : typeof p.thicknessIn === 'number' ? p.thicknessIn : undefined;
  const nominal = part?.stock.kind === 'linear' ? part.stock.nominal : typeof p.nominal === 'string' ? p.nominal : undefined;
  const required = {
    kind: kind as 'sheet' | 'linear',
    material,
    thickness,
    nominal,
    widthIn: part?.stock.width ?? (typeof p.requiredWidthIn === 'number' ? p.requiredWidthIn : 0),
    lengthIn: part?.stock.length ?? (typeof p.requiredLengthIn === 'number' ? p.requiredLengthIn : short.actualLengthIn ?? 0),
  };
  const notes: string[] = [];
  const options: RecoveryOption[] = [];
  if (alreadyRecovered) notes.push('This short unit already has a recorded recovery, re-cut or installation event; no second material is allocated.');
  else {
    // 1. Salvaged offcuts available in this project's journal (globally guarded by unique asset ids).
    for (const a of ledger.offcuts) {
      const foreign = !!a.originProjectId && a.originProjectId !== project.id;
      if (a.remainingQty <= 0 || !assetMatchesSpec(a, required) || !assetFits(a, required, kerf)) continue;
      options.push({
        id: `offcut:${a.assetId}`,
        kind: 'salvaged-offcut',
        label: `Use salvaged offcut ${a.assetId}${foreign ? ' (carried from another project)' : ''}`,
        detail: `${a.label}; ${a.widthIn?.toFixed(2) ?? '?'} × ${a.lengthIn?.toFixed(2) ?? '?'} in available${foreign ? `; salvaged in project ${a.originProjectId} and not yet consumed anywhere. Carrying it here consumes it exactly once across all projects` : ''}. Consumes this offcut exactly once.`,
        assetId: a.assetId,
        qtyToBuy: 0,
        cost: 0,
        priceConfidence: 'n/a',
        unknownPrice: false,
        feasible: true,
      });
    }
    // 2. Unconsumed shop stock copies.
    for (const a of ledger.assets) {
      if (a.kind !== 'inventory' || a.remainingQty <= 0) continue;
      if (a.material !== required.material) continue;
      const sizeOk = required.kind === 'linear'
        ? (a.nominal === required.nominal && (a.lengthIn ?? 0) + 1e-6 >= required.lengthIn + trim + kerf)
        : (required.thickness !== undefined && a.thicknessInSpec !== undefined && Math.abs(a.thicknessInSpec - required.thickness) <= 0.009 && (a.widthIn ?? 0) + 1e-6 >= required.widthIn + kerf * 2 && (a.lengthIn ?? 0) + 1e-6 >= required.lengthIn + kerf * 2)
          || (required.thickness !== undefined && a.thicknessInSpec !== undefined && Math.abs(a.thicknessInSpec - required.thickness) <= 0.009 && (a.widthIn ?? 0) + 1e-6 >= required.lengthIn + kerf * 2 && (a.lengthIn ?? 0) + 1e-6 >= required.widthIn + kerf * 2);
      if (!sizeOk) continue;
      options.push({
        id: `stock:${a.assetId}`,
        kind: 'shop-stock',
        label: `Use shop stock: ${a.label}`,
        detail: required.kind === 'linear'
          ? `${a.lengthIn?.toFixed(0)} in board covers the ${required.lengthIn.toFixed(3)} in part plus ${trim} in trim and ${kerf} in kerf. Replacement consumes this one stock board.`
          : `${a.widthIn?.toFixed(2)} × ${a.lengthIn?.toFixed(2)} in sheet covers the ${required.widthIn.toFixed(3)} × ${required.lengthIn.toFixed(3)} in part. Replacement consumes this one stock sheet.`,
        assetId: a.assetId,
        inventoryId: a.inventoryId,
        qtyToBuy: 0,
        cost: 0,
        priceConfidence: 'n/a',
        unknownPrice: false,
        feasible: true,
      });
    }
    // 3. Minimum additional purchase. Use the part purchase key (or same spec catalog match).
    let catalogKey: string | undefined;
    if (part) catalogKey = part.purchaseKey;
    if (!catalogKey) {
      const found = catalog.find((c) =>
        (required.kind === 'linear' && c.kind === 'linear' && c.material === required.material && c.nominal === required.nominal) ||
        (required.kind === 'sheet' && c.kind === 'sheet' && c.material === required.material && Math.abs((c.thickness ?? 0) - (required.thickness ?? 0)) <= 0.009));
      catalogKey = found?.itemKey;
    }
    const cat = catalogKey ? catalog.find((c) => c.itemKey === catalogKey) : undefined;
    const unitPrice = cat && cat.price !== null && cat.price !== undefined && Number.isFinite(cat.price) ? cat.price : null;
    const cost = unitPrice !== null ? unitPrice * Math.max(1, cat?.packQty ?? 1) : null;
    options.push({
      id: `buy:${catalogKey ?? 'unknown'}`,
      kind: 'additional-purchase',
      label: `Buy 1 replacement ${cat?.name ?? `${required.material} ${required.nominal ?? required.thickness ?? ''}`}${(cat?.packQty ?? 1) > 1 ? ` (pack of ${cat!.packQty})` : ''}`,
      detail: cat
        ? `Minimum additional purchase: 1 × ${cat.name} at ${unitPrice === null ? 'unknown price' : `$${cost!.toFixed(2)}`} (${cat.priceConfidence}). ${part?.purchaseKey && cat.itemKey === part.purchaseKey ? '' : 'Catalog item inferred from material and nominal/thickness.'} Stock at your store is not checked.`
        : 'No matching catalog item found; add the exact replacement product to the catalog before buying.',
      catalogKey,
      qtyToBuy: 1,
      cost,
      priceConfidence: cat?.priceConfidence ?? 'unknown',
      unknownPrice: unitPrice === null,
      feasible: !!cat,
      warning: unitPrice === null ? 'Price unknown — not treated as free.' : undefined,
    });
    notes.push('A replacement option is a plan only until a `recover`/`cut` event records it. Short units remain short after any design undo.');
    notes.push(`Minimum additional purchase assumes one replacement for this unit; combine multiple shorts before buying to share a pack.`);
  }
  const rank = (o: RecoveryOption) => (o.unknownPrice ? 1_000_000_000 : o.cost ?? 1_000_000_000) + (o.kind === 'additional-purchase' ? 0.5 : 0);
  options.sort((a, b) => Number(b.feasible) - Number(a.feasible) || rank(a) - rank(b));
  const rec = options.find((o) => o.feasible);
  const purchase = options.find((o) => o.kind === 'additional-purchase');
  return {
    shortEventId,
    unitId: short.unitId,
    partId: short.partId,
    description: part?.description ?? `Part ${short.partId ?? short.unitId ?? '(unknown)'}`,
    required,
    actual: { lengthIn: short.actualLengthIn, widthIn: short.actualWidthIn },
    alreadyRecovered,
    options,
    recommendedOptionId: rec?.id,
    minimumExtraPurchase: purchase ? { qty: purchase.qtyToBuy, catalogKey: purchase.catalogKey, name: purchase.label, cost: purchase.cost, unknownPrice: purchase.unknownPrice } : null,
    notes,
  };
}

/** Apply a chosen recovery option as an append-only event (stock/offcut consumed at most once; purchase recorded). */
export function acceptRecoveryOption(
  events: PhysicalEvent[],
  project: Project,
  analysis: Analysis,
  shortEventId: string,
  optionId: string,
  inventory: InventoryItem[],
  catalog: PurchaseCatalogItem[],
  opts: { sourceId?: string; note?: string; otherEvents?: PhysicalEvent[] } = {},
): { events: PhysicalEvent[]; appended: PhysicalEvent[]; plan: ShortCutRecovery } {
  const plan = planShortCutRecovery(project, analysis, events, shortEventId, inventory, catalog, opts.otherEvents ?? []);
  if (plan.alreadyRecovered) throw new PhysicalJournalError('This short cut already has a recorded recovery.');
  const opt = plan.options.find((o) => o.id === optionId);
  if (!opt) throw new PhysicalJournalError('Recovery option not found.');
  if (!opt.feasible) throw new PhysicalJournalError('That recovery option is not feasible (missing catalog item).');
  const short = events.find((e) => e.id === shortEventId);
  if (!short) throw new PhysicalJournalError('Short-cut event not found.');
  const payload: Record<string, unknown> = {
    shortEventId,
    optionKind: opt.kind,
    shortRequirement: plan.required,
    assetId: opt.assetId,
    inventoryId: opt.inventoryId,
    catalogKey: opt.catalogKey,
    extraPurchase: opt.kind === 'additional-purchase',
    extraPurchaseCost: opt.cost,
    extraPurchaseUnknownPrice: opt.unknownPrice,
  };
  const res = appendPhysicalEvents(events, [{
    projectId: project.id,
    kind: 'recover',
    partId: short.partId,
    unitId: short.unitId,
    assetId: opt.assetId,
    inventoryId: opt.inventoryId,
    qty: 1,
    note: opts.note || `Recovery selected: ${opt.label}`,
    sourceId: opts.sourceId,
    payload,
  }], { projectId: project.id });
  return { events: res.events, appended: res.appended, plan };
}

/** Compact as-built / physical summary for reports and exports. */
export function physicalSummary(ledger: PhysicalLedger, projectId: string): string[] {
  const lines: string[] = [];
  lines.push(`- Physical journal entries: ${ledger.eventCount} (${ledger.effectiveEventCount} effective, ${ledger.correctedEventIds.length} corrected).`);
  lines.push(`- Cut units recorded: ${ledger.totals.cut} cut, ${ledger.totals.short} short/damaged, ${ledger.totals.installed} installed, ${ledger.totals.pending} pending of ${ledger.totals.totalUnits}.`);
  lines.push(`- Salvaged offcuts available: ${ledger.totals.offcutsAvailable}.`);
  for (const u of ledger.shortUnits) lines.push(`  - SHORT: ${u.description} (${u.unitId})${u.actualLengthIn !== undefined ? ` — actual length ${u.actualLengthIn.toFixed(3)} in` : ''}${u.actualWidthIn !== undefined ? ` — actual width ${u.actualWidthIn.toFixed(3)} in` : ''}`);
  for (const m of ledger.measures) lines.push(`  - Measured: ${m.name}${m.actualLengthIn !== undefined ? ` = ${m.actualLengthIn.toFixed(3)} in` : ''}${m.note ? ` — ${m.note}` : ''}`);
  lines.push(`- Journal entries remain effective regardless of design undo/redo; corrections are compensating entries and imports are idempotent by source id.`);
  return lines;
}
