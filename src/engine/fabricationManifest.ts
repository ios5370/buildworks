/**
 * Machine-readable fabrication manifest exported with every packet.
 *
 * The manifest is deliberately explicit: physical supply copies, demand cut units, cut
 * geometry/allowances, unit→solid links, hardware and independent-obligation accessories.
 * The separately runnable fabrication auditor reads this manifest + project.json + shopping.csv
 * WITHOUT the live database or allocation helpers and reconstructs supply/demand itself.
 */
import type { Analysis, GuillotinePlan, Project, SheetStockSpec, Solid } from './types';
import type { RoofModel } from './roofGeometry';
import { rotateY as rotateYVec } from './geometry';
import { buildPartUnitMappings, unitIdFor } from './unitMapping';
import { derivePartQualification, evaluateDemandQualification, linearStockCompatibility, sheetStockCompatibility, type DemandQualification } from './stockCompatibility';
import { shoppingCsv } from './reports';

export const FABRICATION_MANIFEST_FORMAT = 'buildworks-fabrication-manifest';
export const FABRICATION_MANIFEST_VERSION = 2;

export interface ManifestStock {
  stockId: string;
  binId: string;
  source: 'inventory' | 'purchase';
  kind: 'sheet' | 'linear';
  name: string;
  material: string;
  thicknessIn: number;
  nominal?: string;
  widthIn: number;
  lengthIn: number;
  usableWidthIn: number;
  usableLengthIn: number;
  grade?: string;
  treatment?: string;
  exposure?: string;
  species?: string;
  strengthAxis?: string;
  lot?: string;
  parentStockId?: string;
  offcut?: boolean;
  copyIndex?: number;
  purchaseKey?: string;
  initialQty: number;
  usedQty: number;
  /** Remaining physical quantity after this packet's planned consumption (0..initialQty). */
  remainingQty?: number;
  leftoverLengthIn?: number;
  yieldPct: number;
  resaw?: { tool: string; kerfIn: number; sourceSectionIn: [number, number]; targetSectionIn: [number, number]; note: string };
}

export interface ManifestDemandUnit {
  unitId: string;
  partId: string;
  labelCode: string;
  qtyIndex: number;
  description: string;
  componentName: string;
  stock: {
    kind: 'sheet' | 'linear';
    material: string;
    thickness?: number;
    nominal?: string;
    width: number;
    length: number;
    grade?: string;
    treatment?: string;
    exposure?: string;
    species?: string;
    strengthAxis?: string;
  };
  purchaseKey: string;
  cutOps: string[];
  qty: number;
  canRotate?: boolean;
  note?: string;
  /** Expected solid id when the mapping is deterministic; null when ambiguous/unplaced. */
  expectedSolidId: string | null;
  relatedSolidIds: string[];
  linkMethod: string;
  /** Round 4 (v2): derived material/member qualification requirements and verification against the assigned stock. */
  qualification?: DemandQualification;
  assignedStockId?: string;
}

export interface ManifestCut {
  cutId: string;
  unitId: string;
  partId: string;
  labelCode: string;
  localLabel: string;
  stockId: string;
  binId: string;
  source: 'inventory' | 'purchase';
  kind: 'sheet' | 'linear';
  cutOrder: number;
  cutOps: string[];
  /** Sheet placement in stock coordinates (factory corner x,y), oriented w/h. */
  xIn?: number;
  yIn?: number;
  widthIn: number;
  heightIn: number;
  rotated?: boolean;
  /** Linear cut: finished length and start position along the stock after end trim. */
  lengthIn?: number;
  positionAlongIn?: number;
  trimIn: number;
  kerfIn: number;
  exactFactoryFit?: boolean;
  dimensions: { widthIn: number; lengthIn: number; thicknessIn?: number };
}

export interface ManifestGeometry {
  solidId: string;
  name: string;
  role: string;
  shape: string;
  center: [number, number, number];
  size: [number, number, number];
  rotX: number;
  rotY: number;
  rotZ: number;
  partIds: string[];
  visualOnly: boolean;
  materialId?: string;
  axisAligned: boolean;
  /** Round 5: finished planar profile for shape 'prism' (relative to solid center, extruded through size[2] along local Z). */
  profile?: Array<[number, number]>;
  /** Round 4 (v2): owning component/root for independent assembly-connectivity checks. */
  componentId?: string;
  rootNodeId?: string;
  weightLb?: number;
  layer?: string;
  permitContact?: boolean;
}

export interface ManifestHardware {
  itemKey: string;
  name: string;
  qtyNeeded: number;
  stockUsed: number;
  ownedApplied?: number;
  buyQty: number;
  packQty: number;
  packsToBuy: number;
  unitsBought: number;
  unitPrice: number | null;
  extended: number | null;
  suppliedParts: string[];
  moduleNames: string[];
}

export interface ManifestSheetCutPlan {
  stockId: string;
  binId: string;
  plan: GuillotinePlan;
}

export interface ManifestRoofEvidence {
  format: 'buildworks-roof-evidence';
  version: 1;
  /** Round 7: actual per-occurrence stock/cut/solid identity and explicit fabrication hold. */
  occurrenceContract?: 2;
  fabricationHold?: { held: boolean; codes: string[] };
  /** Authoritative roof joint/fabrication model emitted by the generator. The auditor independently replays blank + ordered cuts and joint contracts from this data. */
  model: RoofModel;
  instances: Array<{ solidId: string; partId: string; unitId?: string; side: 'left' | 'right'; index: number; zIn: number; localCenter: [number, number, number]; worldCenter: [number, number, number] }>;
  /** Round 6: one entry per actual ridge ply (single 1.5 in board or two separate 1.5 in plies). ridgeSolid retained for older readers. */
  ridgeSolids?: Array<{ solidId: string; ply: number; partId: string; unitId?: string; localCenter: [number, number, number]; worldCenter: [number, number, number]; size: [number, number, number]; rotY: number }>;
  ridgeSolid?: { solidId: string; localCenter: [number, number, number]; worldCenter: [number, number, number]; size: [number, number, number]; rotY: number };
  /** Round 6: individual sheathing panel occurrences and open seams. */
  panels?: Array<{ solidId: string; side: 'left' | 'right'; index: number; partId: string; unitId?: string; localCenter: [number, number, number]; worldCenter: [number, number, number]; size: [number, number, number]; rotY: number; zStartIn?: number; zEndIn?: number }>;
  seams?: Array<{ side: 'left' | 'right'; index: number; zIn: number; gapIn: number; lowerPanelSolidId: string; upperPanelSolidId: string }>;
  /** Round 6: installed-contact verification performed on emitted scene geometry at analysis time. */
  installedCheck?: { ok: boolean; status: string; checkedRafters: number; checkedRidgePlies: number; maxFaceGapIn: number; minContactAreaSqIn: number; issues: string[] };
}

export interface FabricationManifest {
  format: typeof FABRICATION_MANIFEST_FORMAT;
  version: 1 | 2;
  generatedAt: string;
  units: { length: 'inch'; mass: 'lb'; angle: 'deg'; area: 'sq-in'; volume: 'cu-in' };
  project: { id: string; name: string; revisionNumber: number; category: string; blueprintId: string; locked: boolean };
  preferences: { kerfIn: number; trimAllowanceIn: number };
  revisionFingerprint: string;
  /** Round 4 (v2): independent hash of the exact shopping.csv text exported with this packet (stale-combination binding). */
  shoppingCsvFingerprint?: string;
  /** Round 4 (v2): physical full-straight-cut (guillotine) plans derived from sheet placements, separate from allocator cutOrder. */
  sheetCutPlans?: ManifestSheetCutPlan[];
  /** Round 5: gable roof evidence — profiles, stock-local ordered cuts, joint contract and rafter instances. */
  roofEvidence?: ManifestRoofEvidence;
  /** Round 4 (v2): summary of material qualification evidence for this packet. */
  qualificationSummary?: { verified: number; incomplete: number; notRequired: number; blocking: number; missingEvidence: number; items: Array<{ unitId: string; partId: string; label: string; status: string; blocking: string[]; missing: Array<{ field: string; required: string; blocking: boolean }> }> };
  summary: {
    demandUnits: number;
    cuts: number;
    stockCopies: number;
    purchaseStockCopies: number;
    inventoryStockCopies: number;
    hardwareLines: number;
    purchaseLines: number;
    steps: number;
    solids: number;
    accessories: number;
  };
  stocks: ManifestStock[];
  demands: ManifestDemandUnit[];
  cuts: ManifestCut[];
  geometry: ManifestGeometry[];
  hardware: ManifestHardware[];
  /** Steps with hardware and part dependencies; used to catch orphan hardware and missing obligations. */
  steps: Array<{ stepId: string; title: string; dependsOn: string[]; partIds: string[]; hardware: string[]; partUnitIds: string[] }>;
  /** Accessories that are independent obligations (waterproofing etc.). Removing them from the manifest is an audit error. */
  accessories: Array<{ key: string; qty: number; required: boolean; reason: string; source: 'derived-item-regex' | 'envelope-obligation' }>;
  /** Independent findings already known at export time. Auditor reports them; it never repairs them. */
  knownLimits: string[];
  unmakeable: Array<{ partId: string; description: string; reason: string }>;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return '{' + Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}';
}

/** Pure deterministic FNV-1a x2 fingerprint (no node crypto, works in browser and CLI). */
export function fingerprintText(text: string): string {
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function fingerprintProject(project: Project): string {
  return fingerprintText(stableStringify(project));
}

function rotIsAxisAligned(deg: number): boolean {
  const m = Math.abs(deg) % 90;
  return m < 1e-6 || Math.abs(m - 90) < 1e-6;
}

function geometryFromSolid(s: Solid): ManifestGeometry {
  return {
    solidId: s.id, name: s.name, role: s.role, shape: s.shape,
    center: [s.center[0], s.center[1], s.center[2]],
    size: [s.size[0], s.size[1], s.size[2]],
    rotX: s.rotX, rotY: s.rotY, rotZ: s.rotZ,
    partIds: [...s.partIds],
    ...(s.materialId ? { materialId: s.materialId } : {}),
    visualOnly: s.visualOnly,
    axisAligned: rotIsAxisAligned(s.rotX) && rotIsAxisAligned(s.rotY) && rotIsAxisAligned(s.rotZ),
    ...(s.profile ? { profile: s.profile.map((p) => [p[0], p[1]] as [number, number]) } : {}),
    componentId: s.componentId, rootNodeId: s.rootNodeId, weightLb: s.weightLb, layer: s.layer, permitContact: s.permitContact,
  };
}

export function buildFabricationManifest(project: Project, analysis: Analysis): FabricationManifest {
  const kerf = Math.max(0, project.preferences.kerfIn ?? 0.125);
  const trim = Math.max(0, project.preferences.trimAllowanceIn ?? 0);
  const labels: Record<string, string> = {};
  const sortedParts = [...analysis.scene.parts].sort((a, b) => a.componentName.localeCompare(b.componentName) || a.description.localeCompare(b.description) || a.id.localeCompare(b.id));
  sortedParts.forEach((p, i) => { labels[p.id] = `P${String(i + 1).padStart(3, '0')}`; });
  const mappings = buildPartUnitMappings(analysis);
  const partById = new Map(analysis.scene.parts.map((p) => [p.id, p]));

  const stocks: ManifestStock[] = [];
  for (const bin of [...analysis.inventory.sheetBins, ...analysis.inventory.linearBins]) {
    if (bin.kind === 'sheet' && bin.placements.length === 0) continue;
    if (bin.kind === 'linear' && bin.cuts.length === 0) continue;
    stocks.push({
      stockId: bin.stockId ?? bin.id, binId: bin.id, source: bin.source, kind: bin.kind,
      name: bin.label.replace(/^(Stock|Purchase): /, ''),
      material: bin.material, thicknessIn: bin.thickness ?? 0, nominal: bin.nominal,
      widthIn: bin.width, lengthIn: bin.length, usableWidthIn: bin.actualWidth ?? bin.width, usableLengthIn: bin.actualLength ?? bin.length,
      grade: bin.grade, treatment: bin.treatment, exposure: bin.exposure, species: bin.species, strengthAxis: (bin as any).strengthAxis,
      lot: bin.lot, parentStockId: bin.parentStockId, offcut: bin.offcut, copyIndex: bin.copyIndex,
      purchaseKey: bin.purchaseKey, initialQty: 1, usedQty: 1,
      leftoverLengthIn: bin.leftoverLength, yieldPct: bin.yieldPct, resaw: bin.resaw, remainingQty: 0,
    });
  }
  const stockByBin = new Map(stocks.map((s) => [s.binId, s]));

  const physicalSheetOps = new Map(analysis.inventory.sheetBins.flatMap(b=>b.placements.map(p=>[p.itemId,p.cutOps] as const)));
  const demands: ManifestDemandUnit[] = [];
  for (const part of sortedParts) {
    const qty = Math.max(0, Math.round(part.qty));
    const m = mappings[part.id];
    for (let k = 1; k <= qty; k++) {
      const unitId = unitIdFor(part.id, k);
      const solid = m?.method === 'deterministic-order' ? m.unitToSolid[unitId]?.[0] ?? null : null;
      demands.push({
        unitId, partId: part.id, labelCode: labels[part.id] ?? 'P???', qtyIndex: k,
        description: part.description, componentName: part.componentName,
        stock: {
          kind: part.stock.kind, material: part.stock.material,
          thickness: part.stock.kind === 'sheet' ? part.stock.thickness : part.stock.thickness,
          nominal: part.stock.kind === 'linear' ? part.stock.nominal : undefined,
          width: part.stock.width, length: part.stock.length,
          grade: part.stock.grade, treatment: part.stock.treatment, exposure: part.stock.exposure, species: part.stock.species, strengthAxis: part.stock.strengthAxis,
        },
        purchaseKey: part.purchaseKey, cutOps: physicalSheetOps.get(unitId) ?? (part.cutOps?.length ? [...part.cutOps] : part.stock.kind === 'sheet' ? ['none'] : ['crosscut']),
        qty, canRotate: part.canRotate, note: part.note,
        expectedSolidId: solid, relatedSolidIds: m?.relatedSolidIds ?? [], linkMethod: m?.method ?? 'unknown',
      });
    }
  }

  const cuts: ManifestCut[] = [];
  for (const bin of analysis.inventory.sheetBins) {
    const stock = stockByBin.get(bin.id);
    if (!stock) continue;
    let order = 0;
    for (const p of bin.placements) {
      order += 1;
      const part = partById.get(p.partId);
      cuts.push({
        cutId: `${p.itemId}@${bin.stockId ?? bin.id}`, unitId: p.itemId, partId: p.partId, labelCode: labels[p.partId] ?? 'P???', localLabel: `${labels[p.partId] ?? 'P???'}-${p.itemId.split('#').pop()}`,
        stockId: stock.stockId, binId: bin.id, source: bin.source, kind: 'sheet', cutOrder: order,
        cutOps: [...p.cutOps],
        xIn: p.x, yIn: p.y, widthIn: p.w, heightIn: p.h, rotated: p.rotated,
        trimIn: trim, kerfIn: kerf,
        dimensions: { widthIn: part?.stock.kind === 'sheet' ? part.stock.width : Math.min(p.w, p.h), lengthIn: part?.stock.kind === 'sheet' ? part.stock.length : Math.max(p.w, p.h), thicknessIn: part?.stock.thickness },
      });
    }
  }
  for (const bin of analysis.inventory.linearBins) {
    const stock = stockByBin.get(bin.id);
    if (!stock) continue;
    let order = 0, pos = 0;
    for (const c of bin.cuts) {
      order += 1;
      const part = partById.get(c.partId);
      const exact = order === 1 && trim <= 1e-9 && Math.abs(c.length - stock.lengthIn) <= 1e-4;
      const consumed = exact ? c.length : c.length + trim + kerf;
      cuts.push({
        cutId: `${c.itemId}@${stock.stockId}`, unitId: c.itemId, partId: c.partId, labelCode: labels[c.partId] ?? 'P???', localLabel: `${labels[c.partId] ?? 'P???'}-${c.itemId.split('#').pop()}`,
        stockId: stock.stockId, binId: bin.id, source: bin.source, kind: 'linear', cutOrder: order,
        cutOps: part?.cutOps?.length ? [...part.cutOps] : ['crosscut'],
        lengthIn: c.length, positionAlongIn: pos + (exact ? 0 : trim), widthIn: stock.widthIn, heightIn: c.length,
        trimIn: trim, kerfIn: kerf, exactFactoryFit: exact,
        dimensions: { widthIn: part?.stock.width ?? stock.widthIn, lengthIn: c.length, thicknessIn: part?.stock.thickness ?? stock.thicknessIn },
      });
      pos += consumed;
    }
  }

  // Round 4 (v2): attach each demand unit to its assigned physical stock and evaluate derived/explicit qualification.
  const cutByUnit = new Map(cuts.map((c) => [c.unitId, c]));
  const stockById = new Map(stocks.map((s) => [s.stockId, s]));
  const reqByPart = new Map<string, ReturnType<typeof derivePartQualification>>();
  const qualItems: NonNullable<FabricationManifest['qualificationSummary']>['items'] = [];
  for (const d of demands) {
    const part = partById.get(d.partId);
    const c = cutByUnit.get(d.unitId);
    const assigned = c ? stockById.get(c.stockId) : undefined;
    d.assignedStockId = assigned?.stockId;
    let pre = part ? reqByPart.get(part.id) : undefined;
    if (!pre && part) { pre = derivePartQualification(project, part); reqByPart.set(part.id, pre); }
    if (pre) {
      d.qualification = evaluateDemandQualification(pre, assigned ? { material: assigned.material, name: assigned.name, grade: assigned.grade, treatment: assigned.treatment, exposure: assigned.exposure, species: assigned.species, strengthAxis: assigned.strengthAxis } : { material: d.stock.material, name: d.description, grade: d.stock.grade, treatment: d.stock.treatment, exposure: d.stock.exposure, species: d.stock.species, strengthAxis: d.stock.strengthAxis });
      if (d.qualification.status === 'incomplete') qualItems.push({ unitId: d.unitId, partId: d.partId, label: `${d.labelCode}-${d.qtyIndex}`, status: d.qualification.status, blocking: [...d.qualification.blocking], missing: d.qualification.missing.map((m) => ({ field: m.field, required: m.required, blocking: m.blocking })) });
    }
  }
  const qualificationSummary: NonNullable<FabricationManifest['qualificationSummary']> = {
    verified: demands.filter((d) => d.qualification?.status === 'verified').length,
    incomplete: demands.filter((d) => d.qualification?.status === 'incomplete').length,
    notRequired: demands.filter((d) => d.qualification?.status === 'not-required').length,
    blocking: demands.filter((d) => (d.qualification?.blocking.length ?? 0) > 0).length,
    missingEvidence: demands.filter((d) => (d.qualification?.missing.length ?? 0) > 0).length,
    items: qualItems,
  };

  const hardware: ManifestHardware[] = analysis.inventory.purchases.filter((p) => p.kind === 'item').map((p) => ({
    itemKey: p.requestedKey, name: p.name, qtyNeeded: p.qtyNeeded, stockUsed: p.stockUsed, ownedApplied: p.ownedApplied,
    buyQty: Math.max(0, p.shortfall), packQty: p.packQty, packsToBuy: p.packsToBuy, unitsBought: p.unitsBought, unitPrice: p.unitPrice, extended: p.extended,
    suppliedParts: p.suppliedParts.map((s) => s.label), moduleNames: [...p.moduleNames],
  }));
  // Item requirements that are fully covered by shop stock or owned quantities do not appear in purchases; include them as zero-buy hardware lines.
  const hwMap = new Map(hardware.map((h) => [h.itemKey, h]));
  for (const r of analysis.inventory.itemRequirements) {
    if (hwMap.has(r.itemKey)) continue;
    hwMap.set(r.itemKey, {
      itemKey: r.itemKey, name: r.name, qtyNeeded: r.qtyNeeded, stockUsed: r.stockUsed, ownedApplied: r.ownedApplied, buyQty: r.buyQty,
      packQty: 1, packsToBuy: 0, unitsBought: 0, unitPrice: null, extended: 0, suppliedParts: [...r.suppliedParts], moduleNames: [...r.moduleNames],
    });
  }
  const hardwareAll = Array.from(hwMap.values());

  const steps = analysis.scene.steps.map((st) => ({
    stepId: st.id, title: st.title, dependsOn: [...(st.dependsOn ?? [])], partIds: [...st.partIds], hardware: [...(st.hardware ?? [])],
    partUnitIds: st.partIds.flatMap((pid) => { const qty = Math.round(partById.get(pid)?.qty ?? 0); return Array.from({ length: qty }, (_, i) => unitIdFor(pid, i + 1)); }),
  }));

  const accessoryRegex = /drip-edge|underlayment|caulk|flashing|membrane|tape|sealant|drain|wrb|weather/i;
  const accessories: FabricationManifest['accessories'] = [];
  for (const h of hardwareAll) {
    if (!accessoryRegex.test(h.itemKey)) continue;
    accessories.push({ key: h.itemKey, qty: h.qtyNeeded, required: true, reason: `Required accessory class detected from item key "${h.itemKey}" (water management / envelope continuity).`, source: 'derived-item-regex' });
  }
  // Additional explicit obligations from the envelope/water engine (if present on analysis).
  const envOblig = (analysis as Analysis & { envelope?: { accessories?: Array<{ key: string; qty: number; reason: string }> } }).envelope?.accessories ?? [];
  for (const o of envOblig) {
    if (!accessories.some((a) => a.key === o.key)) accessories.push({ key: o.key, qty: o.qty, required: true, reason: o.reason, source: 'envelope-obligation' });
  }

  const geometry = analysis.scene.solids.map(geometryFromSolid);
  const purchaseStockCopies = stocks.filter((s) => s.source === 'purchase').length;
  const inventoryStockCopies = stocks.filter((s) => s.source === 'inventory').length;
  const roofModel = analysis.roof;
  const roofRoot = project.design.nodes.find(n => n.type === 'shed.gable')?.id;
  const roofSolids = roofRoot ? analysis.scene.solids.filter(s => s.rootNodeId === roofRoot) : analysis.scene.solids;
  const nodePlacementFor = (solid: { rootNodeId?: string }) => project.design.nodes.find((n) => n.id === solid.rootNodeId)?.placement ?? { x: 0, y: 0, z: 0, rotY: 0 };
  const localCenterOf = (solid: { center: [number, number, number]; rootNodeId?: string }): [number, number, number] => {
    const pl = nodePlacementFor(solid);
    const r = rotateYVec([solid.center[0] - pl.x, solid.center[1] - pl.y, solid.center[2] - pl.z], -(pl.rotY ?? 0));
    return [r[0], r[1], r[2]];
  };
  const roofInstances = roofSolids.filter((s) => s.role === 'rafter' && /s-rafter-[lr]-\d+$/.test(s.id)).map((s) => {
    const m = /s-rafter-([lr])-(\d+)$/.exec(s.id)!;
    const lc = localCenterOf(s);
    return { solidId: s.id, partId: s.partIds[0] ?? '', side: (m[1] === 'l' ? 'left' : 'right') as 'left' | 'right', index: Number(m[2]), zIn: lc[2], localCenter: lc, worldCenter: [s.center[0], s.center[1], s.center[2]] as [number, number, number] };
  });
  const ridgeSolids = roofSolids.filter((s) => /s-ridge(-ply-2)?$/.test(s.id));
  const ridgeSolidObj = ridgeSolids[0];
  const unitMappings = buildPartUnitMappings(analysis);
  const unitForSolid = (solid: Solid): string | undefined => {
    const partId = solid.partIds[0];
    if (!partId) return undefined;
    const m = unitMappings[partId];
    if (!m || m.method !== 'deterministic-order') return undefined;
    for (const [unitId, ids] of Object.entries(m.unitToSolid)) if (ids.includes(solid.id)) return unitId;
    return undefined;
  };
  const ridgeSolidsEv = ridgeSolids.map((s, i) => ({ solidId: s.id, ply: i + 1, partId: s.partIds[0] ?? '', ...(unitForSolid(s) ? { unitId: unitForSolid(s) } : {}), localCenter: localCenterOf(s), worldCenter: [s.center[0], s.center[1], s.center[2]] as [number, number, number], size: [s.size[0], s.size[1], s.size[2]] as [number, number, number], rotY: s.rotY }));
  const panelObjs = roofSolids.filter((s) => s.role === 'roof' && /Roof sheathing/i.test(s.name) && /s-roof-(left|right)(-panel-\d+)?$/.test(s.id)).map((s) => {
    const m = /s-roof-(left|right)(?:-panel-(\d+))?$/.exec(s.id)!;
    const index = m[2] ? Number(m[2]) - 1 : 0;
    const lc = localCenterOf(s); const half = s.size[2] / 2;
    return { solidId: s.id, side: m[1] as 'left' | 'right', index, partId: s.partIds[0] ?? '', ...(unitForSolid(s) ? { unitId: unitForSolid(s) } : {}), localCenter: lc, worldCenter: [s.center[0], s.center[1], s.center[2]] as [number, number, number], size: [s.size[0], s.size[1], s.size[2]] as [number, number, number], rotY: s.rotY, zStartIn: lc[2] - half, zEndIn: lc[2] + half };
  });
  const seamsEv: NonNullable<ManifestRoofEvidence['seams']> = [];
  for (const side of ['left', 'right'] as const) {
    const ps = panelObjs.filter((p) => p.side === side).sort((a, b) => a.index - b.index);
    for (let i = 0; i + 1 < ps.length; i++) seamsEv.push({ side, index: i, zIn: ((ps[i].zEndIn ?? 0) + (ps[i + 1].zStartIn ?? 0)) / 2, gapIn: (ps[i + 1].zStartIn ?? 0) - (ps[i].zEndIn ?? 0), lowerPanelSolidId: ps[i].solidId, upperPanelSolidId: ps[i + 1].solidId });
  }
  const roofEvidence: ManifestRoofEvidence | undefined = roofModel ? {
    format: 'buildworks-roof-evidence', version: 1, occurrenceContract: 2, model: roofModel,
    fabricationHold: { held: !roofModel.readiness.ready, codes: [...new Set(roofModel.readiness.blocks.map(b => b.code))] },
    instances: roofInstances.map(inst => {
      const solid = roofSolids.find(s => s.id === inst.solidId);
      const unitId = solid ? unitForSolid(solid) : undefined;
      return { ...inst, ...(unitId ? { unitId } : {}) };
    }),
    ...(ridgeSolidsEv.length ? { ridgeSolids: ridgeSolidsEv } : {}),
    ...(ridgeSolidObj ? { ridgeSolid: { solidId: ridgeSolidObj.id, localCenter: localCenterOf(ridgeSolidObj), worldCenter: [ridgeSolidObj.center[0], ridgeSolidObj.center[1], ridgeSolidObj.center[2]] as [number, number, number], size: [ridgeSolidObj.size[0], ridgeSolidObj.size[1], ridgeSolidObj.size[2]] as [number, number, number], rotY: ridgeSolidObj.rotY } } : {}),
    ...(panelObjs.length ? { panels: panelObjs } : {}),
    ...(seamsEv.length ? { seams: seamsEv } : {}),
    ...((roofModel as any).installedCheck ? { installedCheck: (roofModel as any).installedCheck } : {}),
  } : undefined;
  return {
    format: FABRICATION_MANIFEST_FORMAT, version: FABRICATION_MANIFEST_VERSION, generatedAt: new Date().toISOString(),
    units: { length: 'inch', mass: 'lb', angle: 'deg', area: 'sq-in', volume: 'cu-in' },
    project: { id: project.id, name: project.name, revisionNumber: project.revisionNumber, category: project.category, blueprintId: project.blueprintId, locked: project.locked },
    preferences: { kerfIn: kerf, trimAllowanceIn: trim },
    revisionFingerprint: fingerprintProject(project),
    shoppingCsvFingerprint: fingerprintText(shoppingCsv(project, analysis)),
    sheetCutPlans: analysis.inventory.sheetBins.filter((b) => b.cutPlan).map((b) => ({ stockId: b.stockId ?? b.id, binId: b.id, plan: b.cutPlan! })),
    ...(roofEvidence ? { roofEvidence } : {}),
    qualificationSummary,
    summary: {
      demandUnits: demands.length, cuts: cuts.length, stockCopies: stocks.length, purchaseStockCopies, inventoryStockCopies,
      hardwareLines: hardwareAll.length, purchaseLines: hardwareAll.filter((h) => h.packsToBuy > 0).length, steps: steps.length, solids: geometry.length, accessories: accessories.length,
    },
    stocks, demands, cuts, geometry, hardware: hardwareAll, steps, accessories,
    knownLimits: [
      'Planning model only — not sealed engineering or a construction approval.',
      'Cut order (cutOrder) remains the allocator placement order. sheetCutPlans carries a separate full-straight-cut (guillotine) geometry screen with kerf bands, trim cuts and retained factory edges; saw table support, blade condition and operator setup are verified separately.',
      'Hardware quantities are retail pack quantities derived from itemRequirements; connection schedules remain scope-limited.',
      'Prices/stock are estimates or dated listing snapshots unless explicitly verified; no live store availability.',
    ],
    unmakeable: analysis.inventory.unmakeable.map((u) => ({ ...u })),
  };
}

/** Convenience helper used by tests and the UI: small human summary of the manifest. */
export function manifestSummaryText(m: FabricationManifest): string {
  return `${m.summary.demandUnits} cut units · ${m.summary.cuts} cuts · ${m.summary.inventoryStockCopies} shop-stock + ${m.summary.purchaseStockCopies} purchased stock copies · ${m.summary.purchaseLines} purchase lines · ${m.summary.hardwareLines} hardware lines · fingerprint ${m.revisionFingerprint}`;
}

export { linearStockCompatibility, sheetStockCompatibility };
export type { SheetStockSpec };
