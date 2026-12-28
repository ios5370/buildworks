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
import { NOMINAL_SECTIONS } from './catalog';
import { makeCatalogResolver, stockProductProblem } from './inventory';
import { blockingRequirements, derivePartQualification, effectiveStockQualification, linearStockCompatibility, sheetStockCompatibility, type QualificationFields } from './stockCompatibility';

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

export interface PhysicalAsset extends QualificationFields {
  assetId: string;
  kind: 'inventory' | 'purchase' | 'offcut';
  label: string;
  material?: string;
  thicknessIn?: number;
  nominal?: string;
  lengthIn?: number;
  widthIn?: number;
  thicknessInSpec?: number;
  /** A measured linear cross-section is distinct from a measured surface length/width. */
  sectionWidthIn?: number;
  sectionThicknessIn?: number;
  sectionEvidence?: 'measured' | 'nominal-only';
  materialKind?: 'sheet' | 'linear' | 'item';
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

const unitPartId = (unitId: string) => unitId.replace(/#\d+$/, '');
const eventAssetId = (e: Pick<PhysicalEvent, 'assetId' | 'payload'>): string | undefined => {
  const fromPayload = typeof e.payload?.assetId === 'string' ? e.payload.assetId : undefined;
  if (e.assetId && fromPayload && fromPayload !== e.assetId) throw new PhysicalJournalError('Physical asset identity disagrees with the payload.');
  return e.assetId || fromPayload;
};
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.entries(v as Record<string,unknown>).filter(([,x])=>x !== undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x]) => JSON.stringify(k)+':'+stableJson(x)).join(',') + '}';
  return JSON.stringify(v) ?? 'null';
}
function eventSignature(e: PhysicalEventInput | PhysicalEvent): string {
  // Timestamp/id/sequence are provenance, not a second material consumption.
  const { id: _id, seq: _seq, at: _at, ...event } = e as PhysicalEvent;
  return stableJson(event);
}
function isAssetConsumption(e: PhysicalEvent): boolean {
  return ['recover','cut','short','damage','return'].includes(e.kind) && (!!eventAssetId(e) || !!e.inventoryId);
}
function sameUnitObservation(prev: PhysicalEvent, next: PhysicalEvent): boolean {
  // The short/damage/return entry may describe the result of a previously
  // recorded cut on that same physical unit. Do not consume the copy twice.
  return prev.projectId === next.projectId && !!prev.unitId && prev.unitId === next.unitId
    && ['short','damage','return'].includes(next.kind);
}
function journalAssetId(e: PhysicalEvent): string {
  return eventAssetId(e) || (e.kind === 'salvage' ? `offcut:${e.id}` : `acquired:${e.id}`);
}
function validateJournalRelationships(effective: PhysicalEvent[]): void {
  const assets = new Map<string, PhysicalEvent>();
  const cutSources = new Set<string>();
  const used = new Map<string, PhysicalEvent>();
  const byId = new Map(effective.map(e=>[e.id,e]));
  for (const e of effective) {
    if (e.kind === 'salvage' || e.kind === 'acquire') {
      // A single explicit salvage/acquire id denotes one actual piece, not a
      // batch of anonymous pieces. Acquisitions without a physical id remain
      // historical purchase observations, not inventory assets.
      if (e.kind === 'acquire' && !eventAssetId(e)) continue;
      const id = journalAssetId(e);
      if (id.startsWith('inv:')) throw new PhysicalJournalError('An acquired or salvaged asset cannot reuse a reserved inventory copy identity.');
      if (assets.has(id)) throw new PhysicalJournalError(`Physical asset "${id}" already exists in the journal; the same piece cannot be entered twice.`);
      assets.set(id,e);
      if (e.kind === 'salvage' && e.payload?.sourceEventId !== undefined) {
        const from = typeof e.payload.sourceEventId === 'string' ? byId.get(e.payload.sourceEventId) : undefined;
        if (!from || from.seq >= e.seq || !['cut','short'].includes(from.kind)) throw new PhysicalJournalError('A linked salvaged offcut needs an earlier effective cut/short source; correct dependent salvage entries first.');
        if (cutSources.has(from.id)) throw new PhysicalJournalError(`The remainder from cut event "${from.id}" was already salvaged as an offcut.`);
        cutSources.add(from.id);
      }
    }
    if (!isAssetConsumption(e)) continue;
    const id = eventAssetId(e);
    if (!id) continue;
    const prior=used.get(id);
    if (prior && !sameUnitObservation(prior,e)) throw new PhysicalJournalError(`Asset "${id}" has already been consumed by event "${prior.id}"; the same piece cannot be used twice.`);
    if (!prior) used.set(id,e);
  }
}

/** Validate and append events. Duplicate `sourceId` imports are ignored idempotently. */
export function appendPhysicalEvents(
  existing: PhysicalEvent[],
  inputs: PhysicalEventInput[],
  opts: { projectId: string; now?: string } = { projectId: '' },
): { events: PhysicalEvent[]; appended: PhysicalEvent[]; duplicates: PhysicalEventInput[] } {
  if (!Array.isArray(inputs) || inputs.length === 0) throw new PhysicalJournalError('At least one physical event is required.');
  const projectId = opts.projectId || inputs[0].projectId;
  if (!projectId) throw new PhysicalJournalError('A project id is required.');
  const events = structuredClone(existing);
  const seenSource = new Map(events.filter((e) => e.projectId === projectId && e.sourceId).map((e) => [e.sourceId!, eventSignature(e)]));
  const appended: PhysicalEvent[] = [];
  const duplicates: PhysicalEventInput[] = [];
  let seq = events.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  const now = opts.now ?? new Date().toISOString();
  for (const raw of inputs) {
    const input: PhysicalEventInput = structuredClone({ ...raw, projectId: raw.projectId || projectId });
    if (input.projectId !== projectId) throw new PhysicalJournalError('A journal entry must belong to this project.');
    if (!KINDS.includes(input.kind)) throw new PhysicalJournalError(`Unknown physical event kind "${String(input.kind)}".`);

    for (const key of ['actualLengthIn', 'actualWidthIn', 'actualThicknessIn', 'actualHeightIn'] as const) {
      if (input[key] !== undefined) input[key] = num(input[key], key, { max: 1000 });
    }
    if (input.qty !== undefined) input.qty = num(input.qty, 'Quantity', { max: 1e6 });
    if (input.sourceId) {
      const signature = eventSignature(input);
      if (seenSource.has(input.sourceId)) {
        if (seenSource.get(input.sourceId) !== signature) throw new PhysicalJournalError(`Source id "${input.sourceId}" is already used for a different physical event. Use a correction instead of changing an imported event.`);
        duplicates.push(input);
        continue;
      }
      seenSource.set(input.sourceId, signature);
    }
    if (input.partId && input.unitId && unitPartId(input.unitId) !== input.partId) throw new PhysicalJournalError('Cut unit identity disagrees with part identity.');
    if ((input.kind === 'salvage' || ((input.kind === 'cut' || input.kind === 'short' || input.kind === 'recover') && eventAssetId(input))) && input.qty !== undefined && input.qty !== 1) {
      throw new PhysicalJournalError('Record each physical stock copy or salvaged offcut separately (quantity 1).');
    }
    if (input.kind === 'correct') {
      const target = events.find((e) => e.id === input.reversesEventId && e.projectId === input.projectId);
      if (!target) throw new PhysicalJournalError(`Correction target "${input.reversesEventId ?? ''}" was not found in this project's journal.`);
      if (target.kind === 'correct') throw new PhysicalJournalError('A correction entry cannot itself be corrected; append a new entry for the intended physical action instead.');
      const already = events.some((e) => e.kind === 'correct' && e.reversesEventId === target.id && !events.some((c) => c.kind === 'correct' && c.reversesEventId === e.id));
      if (already) throw new PhysicalJournalError(`Event "${target.id}" is already corrected.`);
    }
    if ((input.kind === 'cut' || input.kind === 'short') && !input.partId && !input.unitId) {
      throw new PhysicalJournalError(`A ${input.kind} event must identify a partId or unitId.`);
    }
    if (input.kind === 'short' && input.actualLengthIn === undefined && input.actualWidthIn === undefined) {
      throw new PhysicalJournalError('A short/damaged cut must record the actual length or width that came out short.');
    }
    if (input.kind === 'salvage' && input.actualLengthIn === undefined && input.actualWidthIn === undefined) {
      throw new PhysicalJournalError('A salvaged offcut needs at least one actual dimension.');
    }
    seq += 1;
    const ev: PhysicalEvent = { ...input, id: newId('pe'), seq, projectId: input.projectId, at: input.at ?? now };
    events.push(ev);
    appended.push(ev);
  }
  validateJournalRelationships(effectiveEvents(events));
  return { events, appended, duplicates };
}

export function effectiveEvents(events: PhysicalEvent[], projectId?: string): PhysicalEvent[] {
  const scoped = projectId ? events.filter((e) => e.projectId === projectId) : events;
  const corrected = new Set<string>();
  for (const e of scoped) if (e.kind === 'correct' && e.reversesEventId) corrected.add(e.reversesEventId);
  return scoped.filter((e) => !corrected.has(e.id)).sort((a, b) => a.seq - b.seq);
}

const positiveMeasurement = (v:unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
const textValue = (v:unknown): string | undefined => typeof v === 'string' && v.trim() ? v : undefined;
function replayPhysicalAssets(inventory: InventoryItem[], allEffective: PhysicalEvent[], projectId?: string, strictNewIds?: ReadonlySet<string>): PhysicalAsset[] {
  validateJournalRelationships(allEffective);
  const assets: PhysicalAsset[]=[];
  const byId = new Map<string,PhysicalAsset>();
  const used = new Map<string,PhysicalEvent>();
  const inventoryPools = new Map<string, PhysicalAsset[]>();
  const add = (a:PhysicalAsset) => {
    if(byId.has(a.assetId)) throw new PhysicalJournalError(`Physical asset "${a.assetId}" is duplicated.`);
    assets.push(a); byId.set(a.assetId,a);
    if(a.inventoryId) { const pool=inventoryPools.get(a.inventoryId) ?? []; pool.push(a); inventoryPools.set(a.inventoryId,pool); }
  };
  // Inventory copies are global physical capacity. Raw hardware rows may
  // represent supplies; only actual measured board/sheet profiles may recover
  // cut parts.
  for (const it of inventory) for (let k=1; Number.isSafeInteger(it.qty) && it.qty<=100000 && k<=it.qty;k++) {
    const base:PhysicalAsset={assetId:`inv:${it.id}#${k}`,kind:'inventory',label:`${it.name} #${k}${it.location ? ` (${it.location})` : ''}`,materialKind:it.kind,
      quantity:1,remainingQty:1,consumedBy:[],inventoryId:it.id,unitCost:it.unitCost};
    if(it.kind==='sheet') Object.assign(base,effectiveStockQualification(it),{material:it.material,thicknessIn:it.thickness,thicknessInSpec:it.thickness,lengthIn:it.actualLength,widthIn:it.actualWidth});
    else if(it.kind==='linear') Object.assign(base,effectiveStockQualification(it),{material:it.material,nominal:it.nominal,lengthIn:it.length,widthIn:it.width,sectionWidthIn:it.width,sectionThicknessIn:it.thickness,sectionEvidence:'measured',thicknessInSpec:it.thickness});
    else base.notes=`Hardware/supply item (${it.unit})`;
    add(base);
  }
  for (const e of allEffective) {
    if (e.kind !== 'salvage' && e.kind !== 'acquire') continue;
    if (e.kind === 'acquire' && !eventAssetId(e)) continue;
    const p=e.payload ?? {};
    const assetId=journalAssetId(e);
    const len=positiveMeasurement(e.actualLengthIn ?? p.actualLengthIn);
    const wid=positiveMeasurement(e.actualWidthIn ?? p.actualWidthIn);
    const thickness=positiveMeasurement(e.actualThicknessIn ?? p.thicknessIn ?? p.actualThicknessIn);
    const nominal=textValue(p.nominal);
    const materialKind=p.kind==='sheet' || p.kind==='linear' ? p.kind : nominal ? 'linear' : wid && len ? 'sheet' : undefined;
    const standard=nominal ? NOMINAL_SECTIONS[nominal] : undefined;
    let sectionWidthIn: number | undefined, sectionThicknessIn: number | undefined;
    let sectionEvidence: PhysicalAsset['sectionEvidence'];
    if(materialKind==='linear') {
      if (thickness !== undefined && wid !== undefined) {
        sectionWidthIn=Math.max(thickness,wid); sectionThicknessIn=Math.min(thickness,wid); sectionEvidence='measured';
      } else if(standard && (wid===undefined || Math.abs(wid-standard.width)<0.005 || Math.abs(wid-standard.thickness)<0.005) && (thickness===undefined || Math.abs(thickness-standard.thickness)<0.005)) {
        // Legacy journals captured trade nominal and length only. Retain a
        // conditional planning option for a standard surfaced section, not a
        // claim the old piece's cross-section was measured.
        sectionWidthIn=standard.width; sectionThicknessIn=standard.thickness; sectionEvidence='nominal-only';
      }
    }
    const qualification=effectiveStockQualification({material:textValue(p.material),name:e.note,grade:textValue(p.grade),treatment:textValue(p.treatment),exposure:textValue(p.exposure),species:textValue(p.species),strengthAxis:textValue(p.strengthAxis)});
    add({ assetId, kind:e.kind==='salvage'?'offcut':'purchase', label:e.note || `${e.kind==='salvage' ? 'Salvaged' : 'Acquired'} ${String(p.material??'stock')} ${len?.toFixed(2)??'?'} x ${wid?.toFixed(2)??'?'} in`,
      material:textValue(p.material), materialKind, nominal, thicknessIn:thickness, thicknessInSpec:thickness,lengthIn:len,widthIn:wid,
      ...qualification,sectionWidthIn,sectionThicknessIn,sectionEvidence,quantity:1,remainingQty:1,consumedBy:[],sourceEventId:e.id,originProjectId:e.projectId,
      notes:`${e.kind==='salvage' ? 'Salvaged' : 'Acquired'} ${e.at.slice(0,10)}${projectId && e.projectId!==projectId ? ` in project ${e.projectId} (shared physical stock, usable once)` : ''}`});
  }
  for (const e of allEffective) {
    if(!isAssetConsumption(e)) continue;
    const id=eventAssetId(e);
    let asset=id ? byId.get(id) : undefined;
    if (!asset && !id && e.inventoryId) {
      const pool=inventoryPools.get(e.inventoryId);
      // A later observation of the same unit refers to its earlier allocated
      // physical copy, not a second available copy from this inventory row.
      asset=pool?.find(a=>{const prior=used.get(a.assetId);return prior && sameUnitObservation(prior,e);}) ?? pool?.find(a=>a.remainingQty>0);
    }
    if (asset?.sourceEventId) {
      const produced=allEffective.find(x=>x.id===asset!.sourceEventId);
      if(produced && produced.seq>=e.seq) throw new PhysicalJournalError(`Cannot consume asset "${asset.assetId}" before its acquisition/salvage.`);
    }
    if (!asset) {
      // Older journal observations may outlive a manually removed inventory
      // row. Preserve that history, but a new consumption must refer to
      // actual remaining stock. A missing explicit offcut cannot be fabricated.
      if (strictNewIds?.has(e.id) || (id && !id.startsWith('inv:'))) throw new PhysicalJournalError(`Physical asset "${id ?? e.inventoryId}" is unavailable or unknown. Choose a remaining stock copy or record the observation without allocating an asset.`);
      continue;
    }
    const prior=used.get(asset.assetId);
    if (asset.remainingQty<=0) {
      if(prior && sameUnitObservation(prior,e)) continue;
      throw new PhysicalJournalError(`Asset "${asset.assetId}" has already been consumed by event "${asset.consumedBy[0]??'?'}"; the same piece cannot be used twice.`);
    }
    asset.remainingQty=0; asset.consumedBy.push(e.id); used.set(asset.assetId,e);
  }
  return assets;
}

/** Prospective validation before a Store persists new journal rows. Unknown
 * historical inventory copies are tolerated after manual owner inventory
 * edits; new explicit allocations must exist and be globally unconsumed. */
export function validatePhysicalJournal(events: PhysicalEvent[], inventory: InventoryItem[], newEventIds?: readonly string[]): void {
  replayPhysicalAssets(inventory,effectiveEvents(events),undefined,new Set(newEventIds ?? events.map(e=>e.id)));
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
  // The physical shop inventory and salvaged assets are shared. Merge
  // caller's full journal and local entries by event identity, then replay
  // globally (including corrections) in sequence order.
  const combined = new Map(otherEvents.map(e=>[e.id,e]));
  for (const e of all) combined.set(e.id,e);
  const allEffective = effectiveEvents([...combined.values()]);
  const assets = replayPhysicalAssets(inventory, allEffective, projectId);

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
        if (!unitById.has(c) || unitById.get(c)!.events.length === 0) { uid = c; break; }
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
    const partId = e.partId || unitPartId(e.unitId!);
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
    else if (e.kind === 'recover') {
      // A shopping decision is not evidence that a replacement was acquired,
      // cut, or installed. Keep that short unit visible until actual work is recorded.
      if (e.payload?.extraPurchase === true || e.payload?.optionKind === 'additional-purchase') u.status = 'short';
      else u.status = 'recovered';
    }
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
    shortUnits: units.filter((u) => u.status === 'short' || u.status === 'damaged'),
    installedUnits: units.filter((u) => u.status === 'installed'),
    measures,
    totals: {
      totalUnits: units.length,
      cut: units.filter((u) => u.status === 'cut').length,
      short: units.filter((u) => u.status === 'short' || u.status === 'damaged').length,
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
  if (!short || !['short','damage'].includes(short.kind)) throw new PhysicalJournalError('A short/damaged-cut event is required for recovery planning.');
  const partId = short.partId || (short.unitId ? unitPartId(short.unitId) : '');
  const part = analysis.scene.parts.find((p) => p.id === partId);
  const alreadyRecovered = all.some((e) =>
    e.seq > short.seq && (e.kind === 'recover' || e.kind === 'cut' || e.kind === 'install') &&
    ((e.payload?.shortEventId === shortEventId) || (short.unitId && e.unitId === short.unitId && e.id !== short.id)),
  );
  const kerf = Math.max(0, project.preferences.kerfIn ?? 0.125);
  const trim = Math.max(0, project.preferences.trimAllowanceIn ?? 0);
  const p = short.payload ?? {};
  const kind = part?.stock.kind ?? (p.kind === 'linear' ? 'linear' : 'sheet');
  const material = part?.stock.material ?? String(p.material ?? '');
  const thickness = part ? part.stock.thickness : positiveMeasurement(p.requiredThicknessIn ?? p.thicknessIn);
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
  const axis = (v?: string): 'width' | 'length' | 'none' | undefined => v==='width'||v==='length'||v==='none' ? v : undefined;
  const rawQual = part ? blockingRequirements(derivePartQualification(project, part)) : {};
  const reqQual = { ...rawQual, strengthAxis: axis(rawQual.strengthAxis) };
  const canRotate = !!part && part.canRotate !== false && part.grain !== 'length' && part.grain !== 'width' && reqQual.strengthAxis !== 'length' && reqQual.strengthAxis !== 'width';
  const check = (candidate: { material?: string; materialKind?: string; thicknessInSpec?: number; widthIn?: number; lengthIn?: number; sectionThicknessIn?: number; sectionWidthIn?: number } & QualificationFields): string[] => {
    if (!part) return ['The recorded part is no longer in the current design. Restore/measure the part before planning a replacement.'];
    if(candidate.materialKind !== part.stock.kind) return ['Stock is not the required physical sheet/board type.'];
    if (part.stock.kind==='linear') {
      const result=linearStockCompatibility({...part.stock,...reqQual},{material:candidate.material??'',width:candidate.sectionWidthIn??0,thickness:candidate.sectionThicknessIn??0,length:candidate.lengthIn??0,grade:candidate.grade,treatment:candidate.treatment,exposure:candidate.exposure,species:candidate.species,strengthAxis:axis(candidate.strengthAxis)});
      const usable=candidate.lengthIn??0;
      const exact=trim<=1e-6 && Math.abs(usable-required.lengthIn)<=1e-6;
      if(usable+1e-6<required.lengthIn+(exact?0:trim+kerf)) result.reasons.push('Measured board cannot make the required length with trim and kerf.');
      return result.reasons;
    }
    const req={...part.stock,...reqQual};
    const result=sheetStockCompatibility(req,{material:candidate.material??'',thickness:candidate.thicknessInSpec??0,binWidth:candidate.widthIn??0,binLength:candidate.lengthIn??0,grade:candidate.grade,treatment:candidate.treatment,exposure:candidate.exposure,species:candidate.species,strengthAxis:axis(candidate.strengthAxis)},canRotate);
    const fits = (w:number,l:number) => w+(w<(candidate.widthIn??0)-1e-6?kerf:0)<=(candidate.widthIn??0)+1e-6 && l+(l<(candidate.lengthIn??0)-1e-6?kerf:0)<=(candidate.lengthIn??0)+1e-6;
    if(!fits(req.width,req.length) && !(canRotate && fits(req.length,req.width))) result.reasons.push('Measured sheet does not leave room for required cuts/kerf in the allowed orientation.');
    return result.reasons;
  };
  if (alreadyRecovered) notes.push('A recovery selection, re-cut or installation is already recorded after this short. A replacement shopping plan alone is not an actual completed cut. Correct the prior selection before allocating again.');
  else if (!part) notes.push('This part is absent from the current revision. Keep the original observation; restore or select the actual required part before allocating another piece.');
  else {
    if((typeof p.requiredLengthIn==='number' && Math.abs(p.requiredLengthIn-required.lengthIn)>1e-6)||(typeof p.requiredWidthIn==='number'&&Math.abs(p.requiredWidthIn-required.widthIn)>1e-6)) notes.push('The current part dimensions differ from the dimensions recorded with this event. Options use the current revision; confirm this is the intended replacement.');
    let blockedStock=0;
    for (const a of ledger.assets) {
      if(a.remainingQty<=0 || a.material!==required.material || a.materialKind!==required.kind) continue;
      const why=check(a);
      if(why.length){ blockedStock++; continue; }
      const foreign=!!a.originProjectId && a.originProjectId!==project.id;
      const assumed=a.sectionEvidence==='nominal-only';
      options.push({ id:`${a.kind==='offcut'?'offcut':'stock'}:${a.assetId}`,kind:a.kind==='offcut'?'salvaged-offcut':'shop-stock',
        label:a.kind==='offcut' ? `Use salvaged offcut ${a.assetId}${foreign?' (carried from another project)':''}` : `Use ${a.kind==='purchase'?'already acquired':'shop'} stock: ${a.label}`,
        detail:`${a.label}; ${a.widthIn?.toFixed(2)??'?'} × ${a.lengthIn?.toFixed(2)??'?'} in available. ${foreign ? `${a.kind==='offcut'?'Salvaged':'Acquired'} in project ${a.originProjectId}; not yet consumed anywhere. Shared physical stock: ` : ''}Consumes exactly one remaining copy after you choose recovery.`,assetId:a.assetId,inventoryId:a.inventoryId,qtyToBuy:0,cost:0,priceConfidence:'n/a',unknownPrice:false,feasible:true,
        warning:assumed?'Nominal-only historical section: verify actual cross-section before using; dimensions are modeled standard surfaced size, not a measurement.':undefined});
    }
    if(blockedStock) notes.push(`${blockedStock} candidate piece(s) excluded by actual profile, material qualification, grain, dimensions or kerf; incompatible stock is never treated as a replacement.`);
    const resolver=makeCatalogResolver(catalog,project.preferences.substitutes??{});
    const preferred=resolver.get(part.purchaseKey);
    // Report the exact resolved product first, even if infeasible. A missing
    // or incompatible product is not silently manufactured from a demand.
    const candidates=[...(preferred?[preferred]:[]),...catalog.filter(c=>c.itemKey!==preferred?.itemKey&&c.kind===required.kind&&c.material===required.material)];
    let compatibleCount=0;
    for (const cat of candidates) {
      const profileProblem=stockProductProblem(cat,required.kind);
      const stockQual=effectiveStockQualification(cat);
      const why=profileProblem?[profileProblem]:check({material:cat.material,materialKind:cat.kind,widthIn:cat.actualWidth??cat.width,lengthIn:cat.actualLength??cat.length,thicknessInSpec:cat.actualThickness??cat.thickness,sectionThicknessIn:cat.actualThickness??cat.thickness,sectionWidthIn:cat.width,...stockQual});
      if(cat.availability==='unavailable') why.push('Marked unavailable; confirm a different compatible item or update actual store availability.');
      if(why.length && cat.itemKey!==preferred?.itemKey) continue;
      if(!why.length && cat.itemKey!==preferred?.itemKey && ++compatibleCount>5) continue;
      const price=typeof cat.price==='number'&&Number.isFinite(cat.price)&&cat.price>=0?cat.price:null;
      options.push({id:`buy:${cat.itemKey}`,kind:'additional-purchase',label:`Buy 1 replacement package: ${cat.name}${cat.packQty>1?` (pack of ${cat.packQty})`:''}`,
        detail:why.length?why.join(' '):`One sellable package at ${price===null?'unknown price':`$${price.toFixed(2)}`} (${cat.priceConfidence}). Compatibility checked against actual catalog dimensions; store availability and product suitability require confirmation.`,
        catalogKey:cat.itemKey,qtyToBuy:1,cost:price,priceConfidence:cat.priceConfidence,unknownPrice:price===null,feasible:why.length===0,
        warning:why.length?why.join(' '):price===null?'Price unknown — not treated as free.':undefined});
    }
    if(!options.some(o=>o.kind==='additional-purchase')) options.push({id:'buy:unknown',kind:'additional-purchase',label:`Add a compatible replacement product: ${required.material}`,detail:'No matching compatible catalog item found; add actual stock dimensions and required product qualification before buying.',qtyToBuy:1,cost:null,priceConfidence:'unknown',unknownPrice:true,feasible:false});
    notes.push('A replacement option is a plan until you choose it. Buying a replacement is not proof it was acquired, cut or installed. Short observations remain in the journal after design undo.');
    notes.push('Recovery is a size/material screen for one usable piece, assuming square sound edges. Recheck factory edges, required special cuts, grain and physical condition before cutting.');
  }
  const rank = (o: RecoveryOption) => (o.unknownPrice ? 1_000_000_000 : o.cost ?? 1_000_000_000) + (o.kind === 'additional-purchase' ? 0.5 : 0);
  options.sort((a, b) => Number(b.feasible) - Number(a.feasible) || rank(a) - rank(b) || Number(b.kind === 'salvaged-offcut') - Number(a.kind === 'salvaged-offcut'));
  const rec = options.find((o) => o.feasible);
  const purchase = options.find((o) => o.kind === 'additional-purchase' && o.feasible);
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
  if (!opt.feasible) throw new PhysicalJournalError(`That recovery option is not feasible: ${opt.warning ?? opt.detail}`);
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
  validatePhysicalJournal([...new Map([...(opts.otherEvents ?? []).map(e=>[e.id,e] as const),...res.events.map(e=>[e.id,e] as const)]).values()],inventory,res.appended.map(e=>e.id));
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
