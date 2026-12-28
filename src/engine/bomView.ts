import type { Analysis, CutBin, GuillotinePlan, PartReq, Project } from './types';
import type { PhysicalLedger } from './physical';
import { buildPartUnitMappings, unitIndexFromUnit, type PartUnitMapping } from './unitMapping';

export interface BomCutLine {
  id: string;
  kind: 'trim' | 'kerf' | 'cut' | 'leftover';
  startIn: number;
  endIn: number;
  label: string;
}

export interface BomSegment {
  itemId: string;
  unitId: string;
  partId: string;
  localLabel: string;
  labelCode: string;
  description: string;
  componentName: string;
  stepId?: string;
  stepTitle?: string;
  hardwares: string[];
  binId: string;
  binLabel: string;
  stockId?: string;
  binSource: 'inventory' | 'purchase';
  stockKind: 'sheet' | 'linear';
  stockDims: { widthIn: number; lengthIn: number; thicknessIn?: number; nominal?: string; material: string };
  /** placement in sheet bin (x,y,w,h) or linear position along stock length */
  xIn?: number;
  yIn?: number;
  widthIn: number;
  heightIn: number;
  lengthIn?: number;
  positionAlongIn?: number;
  rotated?: boolean;
  cutOps: string[];
  cutOrder: number;
  retainedFactoryEdges: string[];
  kerfIn: number;
  physicalStatus: string;
  physicalEventIds: string[];
  /** Actual modelled solid ids for this exact cut unit (not merely the shared part definition). */
  solidIds: string[];
  linkMethod: PartUnitMapping['method'] | 'unknown';
  linkNote: string;
}

export interface BomBin {
  id: string;
  stockId?: string;
  lot?: string;
  parentStockId?: string;
  offcut?: boolean;
  label: string;
  source: 'inventory' | 'purchase';
  kind: 'sheet' | 'linear';
  material: string;
  thicknessIn?: number;
  nominal?: string;
  widthIn: number;
  lengthIn: number;
  yieldPct: number;
  leftoverLengthIn?: number;
  segments: BomSegment[];
  cutLines: BomCutLine[];
  /** Round 4: physical full-straight-cut plan derived from these placements, separate from cutOrder. */
  cutPlan?: GuillotinePlan;
  trimAllowanceIn: number;
  kerfIn: number;
  wasteNote: string;
}

export interface BomTrace {
  partId: string;
  labelCode: string;
  description: string;
  componentName: string;
  partQty: number;
  unitIds: string[];
  unitLabels: string[];
  binIds: string[];
  solidIds: string[];
  stepIds: string[];
  stepTitles: string[];
  itemKeys: string[];
  physicalStatuses: string[];
}

export interface BomModel {
  projectId: string;
  revisionNumber: number;
  bins: BomBin[];
  traces: Record<string, BomTrace>;
  labels: Record<string, string>;
  totalBins: number;
  totalPhysicalUnits: number;
  purchaseBins: number;
  stockBins: number;
  unitMappings: Record<string, PartUnitMapping>;
}

function stepHardware(analysis: Analysis, partId: string): { stepId?: string; stepTitle?: string; hardwares: string[] } {
  const step = analysis.scene.steps.find((s) => s.partIds.includes(partId));
  return { stepId: step?.id, stepTitle: step?.title, hardwares: step?.hardware ?? [] };
}

function expandPartIds(part: PartReq, analysis: Analysis, ledger: PhysicalLedger | null): Array<{ unitId: string; status: string; events: string[]; index: number }> {
  const qty = Math.max(0, Math.round(part.qty));
  const out: Array<{ unitId: string; status: string; events: string[]; index: number }> = [];
  for (let k = 1; k <= qty; k++) {
    const unitId = `${part.id}#${k}`;
    const u = ledger?.units.find((x) => x.unitId === unitId);
    out.push({ unitId, status: u?.status ?? 'pending', events: u?.events ?? [], index: k });
  }
  return out;
}

/** Build the BOM/fabrication view model with stable part labels and persistent unit traceability. */
export function buildBomModel(project: Project, analysis: Analysis, ledger: PhysicalLedger | null = null): BomModel {
  const labels: Record<string, string> = {};
  const traces: Record<string, BomTrace> = {};
  const partById = new Map(analysis.scene.parts.map((p) => [p.id, p]));
  const sortedParts = [...analysis.scene.parts].sort((a, b) => a.componentName.localeCompare(b.componentName) || a.description.localeCompare(b.description) || a.id.localeCompare(b.id));
  sortedParts.forEach((p, i) => { labels[p.id] = `P${String(i + 1).padStart(3, '0')}`; });
  // assign unit labels in placement order later; but build initial per-part trace.
  const binById = new Map<string, BomBin>();
  const allBins: CutBin[] = [...analysis.inventory.sheetBins, ...analysis.inventory.linearBins];
  const kerf = project.preferences.kerfIn ?? 0.125;
  const trim = project.preferences.trimAllowanceIn ?? 0;

  // Use the allocator/physical-journal unit id (`${partId}#k`) directly. Unit labels P###-k use
  // the same k, so a selection survives reload, reallocation and journal reconciliation.
  const mappings = buildPartUnitMappings(analysis);
  const unitLink = (unitId: string) => {
    const partId = unitId.slice(0, unitId.lastIndexOf('#'));
    const m = mappings[partId];
    const solidIds = m?.unitToSolid[unitId] ?? m?.relatedSolidIds ?? [];
    return { solidIds, linkMethod: m?.method ?? 'unknown' as const, linkNote: m?.note ?? 'No mapping.' };
  };

  for (const bin of allBins) {
    const segments: BomSegment[] = [];
    const cutLines: BomCutLine[] = [];
    let order = 0;
    if (bin.kind === 'sheet') {
      for (const p of bin.placements) {
        const part = partById.get(p.partId);
        const labelCode = labels[p.partId] ?? 'P???';
        const unitId = p.itemId;
        const idx = unitIndexFromUnit(unitId);
        const link = unitLink(unitId);
        const hw = stepHardware(analysis, p.partId);
        const u = ledger?.units.find((x) => x.unitId === unitId);
        order += 1;
        const edges: string[] = [];
        if (p.x <= 0.001) edges.push('left factory edge');
        if (p.y <= 0.001) edges.push('front/bottom factory edge');
        if (p.x + p.w >= bin.width - 0.01) edges.push('right factory edge');
        if (p.y + p.h >= bin.length - 0.01) edges.push('far factory edge');
        segments.push({
          itemId: p.itemId, unitId, partId: p.partId, localLabel: `${labelCode}-${idx}`, labelCode,
          description: p.label, componentName: p.componentName, stepId: hw.stepId, stepTitle: hw.stepTitle, hardwares: hw.hardwares,
          binId: bin.id, binLabel: bin.label, stockId: bin.stockId, binSource: bin.source, stockKind: 'sheet',
          stockDims: { widthIn: bin.width, lengthIn: bin.length, thicknessIn: bin.thickness, material: bin.material },
          xIn: p.x, yIn: p.y, widthIn: p.w, heightIn: p.h, rotated: p.rotated,
          cutOps: part ? (p.cutOps?.length ? p.cutOps : ['none']) : p.cutOps,
          cutOrder: order, retainedFactoryEdges: edges.length ? edges : ['no factory edge retained (interior piece — establish a reference edge)'], kerfIn: kerf,
          physicalStatus: u?.status ?? 'pending', physicalEventIds: u?.events ?? [],
          solidIds: link.solidIds, linkMethod: link.linkMethod, linkNote: link.linkNote,
        });
        // Dashed cut lines around parts that need cuts (not intact full-factory panels), spanning the bin for clarity.
        if (p.cutOps.some((c) => c !== 'none')) {
          if (p.x > 0.01) cutLines.push({ id: `v-${p.itemId}-${order}-l`, kind: 'cut', startIn: p.x, endIn: p.x, label: `cut edge ${p.x.toFixed(2)} in` });
          if (p.x + p.w < bin.width - 0.01) cutLines.push({ id: `v-${p.itemId}-${order}-r`, kind: 'cut', startIn: p.x + p.w, endIn: p.x + p.w, label: `cut edge ${(p.x + p.w).toFixed(2)} in` });
          if (p.y > 0.01) cutLines.push({ id: `h-${p.itemId}-${order}-b`, kind: 'cut', startIn: p.y, endIn: p.y, label: `cut edge ${p.y.toFixed(2)} in` });
          if (p.y + p.h < bin.length - 0.01) cutLines.push({ id: `h-${p.itemId}-${order}-t`, kind: 'cut', startIn: p.y + p.h, endIn: p.y + p.h, label: `cut edge ${(p.y + p.h).toFixed(2)} in` });
        }
      }
    } else {
      let pos = 0;
      for (const c of bin.cuts) {
        const part = partById.get(c.partId);
        const labelCode = labels[c.partId] ?? 'P???';
        const unitId = c.itemId;
        const idx = unitIndexFromUnit(unitId);
        const link = unitLink(unitId);
        const hw = stepHardware(analysis, c.partId);
        const u = ledger?.units.find((x) => x.unitId === unitId);
        order += 1;
        // First piece exactly matching full board uses factory ends (no trim/kerf); otherwise assume trim+kerf before next piece.
        const exactFull = order === 1 && trim <= 1e-9 && Math.abs(c.length - bin.length) <= 1e-4;
        const consumedStart = pos;
        const trimStart = exactFull ? 0 : trim;
        const cutStart = consumedStart + trimStart;
        if (trimStart > 1e-6) cutLines.push({ id: `trim-${c.itemId}-${order}`, kind: 'trim', startIn: consumedStart, endIn: consumedStart + trimStart, label: `end trim ${trimStart.toFixed(3)} in` });
        const pieceEnd = Math.min(bin.length, cutStart + c.length);
        segments.push({
          itemId: c.itemId, unitId, partId: c.partId, localLabel: `${labelCode}-${idx}`, labelCode,
          description: c.label, componentName: c.componentName, stepId: hw.stepId, stepTitle: hw.stepTitle, hardwares: hw.hardwares,
          binId: bin.id, binLabel: bin.label, stockId: bin.stockId, binSource: bin.source, stockKind: 'linear',
          stockDims: { widthIn: bin.width, lengthIn: bin.length, thicknessIn: bin.thickness, nominal: bin.nominal, material: bin.material },
          xIn: cutStart, yIn: undefined, widthIn: bin.width, heightIn: c.length, lengthIn: c.length, positionAlongIn: cutStart,
          cutOps: part?.cutOps?.length ? part.cutOps : ['crosscut'], cutOrder: order,
          retainedFactoryEdges: order === 1 ? ['factory start end retained at head (trim if squaring)'] : ['cut end from previous piece'],
          kerfIn: kerf, physicalStatus: u?.status ?? 'pending', physicalEventIds: u?.events ?? [],
          solidIds: link.solidIds, linkMethod: link.linkMethod, linkNote: link.linkNote,
        });
        const kerfStart = pieceEnd;
        const kerfEnd = Math.min(bin.length, pieceEnd + (exactFull ? 0 : kerf));
        if (kerfEnd - kerfStart > 1e-6) cutLines.push({ id: `kerf-${c.itemId}-${order}`, kind: 'kerf', startIn: kerfStart, endIn: kerfEnd, label: `kerf ${(kerfEnd - kerfStart).toFixed(3)} in (blade width)` });
        pos = kerfEnd;
      }
      const leftover = bin.leftoverLength ?? Math.max(0, bin.length - pos);
      const leftoverStart = Math.max(0, bin.length - leftover);
      if (leftover > 0.01) cutLines.push({ id: `leftover-${bin.id}`, kind: 'leftover', startIn: leftoverStart, endIn: bin.length, label: `reusable remainder ${leftover.toFixed(2)} in — measure before reuse` });
    }
    // Sort cut lines for display and dedupe exact duplicates from shared edges.
    const seen = new Set<string>();
    const dedupedLines = cutLines.filter((l) => { const k = `${l.kind}:${l.startIn.toFixed(3)}:${l.endIn.toFixed(3)}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const bomBin: BomBin = {
      id: bin.id, stockId: bin.stockId, lot: bin.lot, parentStockId: bin.parentStockId, offcut: bin.offcut, label: bin.label, source: bin.source, kind: bin.kind, material: bin.material, thicknessIn: bin.thickness, nominal: bin.nominal,
      widthIn: bin.width, lengthIn: bin.length, yieldPct: bin.yieldPct, leftoverLengthIn: bin.leftoverLength, segments, cutLines: dedupedLines, cutPlan: bin.cutPlan,
      trimAllowanceIn: trim, kerfIn: kerf,
      wasteNote: bin.kind === 'sheet'
        ? `Unlabeled area is unused sheet (yield ${bin.yieldPct.toFixed(1)}%). Dashed lines are cut edges; kerf ${kerf} in is allowed at each cut. Retain a factory edge wherever stated; measure the real offcut before saving it as reusable stock.`
        : `Pieces are laid end-to-end in cut order with ${trim} in end trim and ${kerf} in kerf between cuts. Remainder: ${(bin.leftoverLength ?? 0).toFixed(3)} in. Verify grain, defects and straightness before reusing.`,
    };
    binById.set(bin.id, bomBin);
  }

  // Build per-part trace across every view.
  for (const part of sortedParts) {
    const units = expandPartIds(part, analysis, ledger);
    // Assign unit labels in the same sequence used by bins; for unplaced units fall back to numeric index.
    const placed = [...binById.values()].flatMap((b) => b.segments).filter((s) => s.partId === part.id);
    const unitIds = placed.length ? placed.map((s) => s.unitId) : units.map((u) => u.unitId);
    const unitLabels = placed.length ? placed.map((s) => s.localLabel) : units.map((u) => `${labels[part.id]}-${u.index} (unplaced)`);
    const bins = [...new Set(placed.map((s) => s.binId))];
    const solidIds = (mappings[part.id]?.relatedSolidIds ?? analysis.scene.solids.filter((s) => s.partIds.includes(part.id)).map((s) => s.id)).slice();
    const steps = analysis.scene.steps.filter((s) => s.partIds.includes(part.id));
    const itemKeys = Array.from(new Set(steps.flatMap((s) => s.hardware))); // all hardware keys named by the linking install step(s)
    traces[part.id] = {
      partId: part.id, labelCode: labels[part.id], description: part.description, componentName: part.componentName, partQty: Math.round(part.qty),
      unitIds, unitLabels, binIds: bins, solidIds, stepIds: steps.map((s) => s.id), stepTitles: steps.map((s) => s.title), itemKeys,
      physicalStatuses: units.map((u) => u.status),
    };
  }

  return {
    projectId: project.id, revisionNumber: project.revisionNumber, bins: Array.from(binById.values()), traces, labels,
    totalBins: allBins.length,
    totalPhysicalUnits: analysis.scene.parts.reduce((s, p) => s + Math.max(0, Math.round(p.qty)), 0),
    purchaseBins: allBins.filter((b) => b.source === 'purchase').length,
    stockBins: allBins.filter((b) => b.source === 'inventory').length,
    unitMappings: mappings,
  };
}

export interface AssemblyTimelineStage {
  id: 'materials' | 'fabrication' | 'assembly' | 'complete';
  label: string;
  state: 'done' | 'active' | 'pending' | 'blocked';
  summary: string;
  items: Array<{ id: string; label: string; state: 'done' | 'active' | 'pending' | 'blocked'; detail: string; partId?: string; binId?: string; unitId?: string }>;
}

/** Timeline from purchased/stock materials → fabrication cuts → assembly steps → complete project. */
export function buildAssemblyTimeline(project: Project, analysis: Analysis, ledger: PhysicalLedger | null, bom: BomModel): AssemblyTimelineStage[] {
  const allCuts = bom.bins.flatMap((b) => b.segments);
  const cutDone = allCuts.filter((s) => ['cut', 'installed', 'recovered'].includes(s.physicalStatus)).length;
  const cutShort = allCuts.filter((s) => s.physicalStatus === 'short').length;
  const steps = analysis.scene.steps;
  const done = new Set(project.progress.completedSteps);
  const stepsDone = steps.filter((s) => done.has(s.id)).length;
  const materials: AssemblyTimelineStage = {
    id: 'materials', label: '1 · Materials acquired', state: 'done',
    summary: `${bom.totalBins} stock/purchase source(s): ${analysis.inventory.purchases.length} purchase line(s), ${analysis.inventory.stockUsage.length} shop-stock line(s). ${analysis.inventory.purchases.some((p) => p.availability === 'unknown') ? 'Store stock is not live-confirmed.' : ''}`,
    items: [
      ...analysis.inventory.purchases.map((p) => ({ id: `buy:${p.requestedKey}`, label: `${p.packsToBuy} × ${p.name}`, state: 'active' as const, detail: `${p.priceConfidence === 'verified' ? 'verified' : p.priceConfidence} price ${p.unitPrice === null ? 'UNKNOWN' : `$${p.unitPrice.toFixed(2)}`} · availability ${p.availability} · supplies ${p.suppliedParts.length} part entr${p.suppliedParts.length === 1 ? 'y' : 'ies'}` })),
      ...analysis.inventory.stockUsage.map((u) => ({ id: `stock:${u.inventoryId}`, label: `${u.name} — use ${u.usedQty} ${u.unit}`, state: 'done' as const, detail: `Shop stock ${u.beforeQty} → ${u.afterQty} (only after applying usage / physical journal) · value $${u.valueUsed.toFixed(2)}` })),
    ],
  };
  const fabrication: AssemblyTimelineStage = {
    id: 'fabrication', label: '2 · Fabrication / cuts', state: cutShort > 0 ? 'blocked' : cutDone >= allCuts.length && allCuts.length > 0 ? 'done' : 'active',
    summary: `${cutDone} of ${allCuts.length} physical cut units recorded cut/installed${cutShort ? ` · ${cutShort} short/damaged needing recovery` : ''}. Design cut list has ${analysis.inventory.totals.cutCount} cut placements.`,
    items: allCuts.map((s) => ({ id: s.unitId, label: `${s.localLabel} · ${s.description} — ${s.componentName}`, state: s.physicalStatus === 'short' || s.physicalStatus === 'damaged' ? 'blocked' : ['cut', 'installed', 'recovered'].includes(s.physicalStatus) ? 'done' : 'pending', detail: `From ${s.binSource === 'purchase' ? 'purchased' : 'shop stock'}: ${s.binLabel.replace(/^(Purchase|Stock): /, '')} · order #${s.cutOrder} · ${s.cutOps.join('+')}${s.positionAlongIn !== undefined ? ` · starts at ${s.positionAlongIn.toFixed(2)} in` : ` · at (${s.xIn?.toFixed(2)}, ${s.yIn?.toFixed(2)}) in`} · physical: ${s.physicalStatus}`, partId: s.partId, binId: s.binId, unitId: s.unitId })),
  };
  const assembledUnits = allCuts.filter((s) => s.physicalStatus === 'installed').length;
  const assembly: AssemblyTimelineStage = {
    id: 'assembly', label: '3 · Assembly / installation', state: stepsDone >= steps.length && steps.length > 0 ? 'done' : 'active',
    summary: `${stepsDone} of ${steps.length} build steps marked complete; ${assembledUnits} cut unit(s) recorded installed in the physical journal. Completed checkboxes are not the same as recorded physical cuts.`,
    items: steps.map((s) => ({ id: s.id, label: s.title, state: done.has(s.id) ? 'done' : 'pending', detail: `${s.componentName} · parts ${s.partIds.length} · hardware ${s.hardware.join(', ') || 'none'}${s.reviewPoint ? ' · REVIEW/HOLD POINT' : ''}${s.checkMeasurement ? ` · check: ${s.checkMeasurement}` : ''}` })),
  };
  const complete: AssemblyTimelineStage = {
    id: 'complete', label: '4 · Completed project', state: stepsDone >= steps.length && steps.length > 0 && (ledger?.totals.installed ?? 0) > 0 ? 'done' : 'pending',
    summary: 'Construction-ready is withheld. Completion here means the physical journal and build steps are recorded, not that local code, site or engineering review is approved.',
    items: [
      { id: 'journal-cut', label: `${ledger?.totals.cut ?? 0} cut units recorded`, state: (ledger?.totals.cut ?? 0) > 0 ? 'done' : 'pending', detail: `Short ${ledger?.totals.short ?? 0}, installed ${ledger?.totals.installed ?? 0}, pending modeled units ${ledger?.totals.pending ?? 0}.` },
      { id: 'review', label: 'Unresolved review items remain open', state: 'blocked', detail: 'Local jurisdiction, site loads, product suitability and connection/uplift review cannot be auto-approved by software.' },
    ],
  };
  return [materials, fabrication, assembly, complete];
}
