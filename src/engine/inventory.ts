import type {
  CutBin,
  CutListRow,
  InventoryItem,
  InventoryLinearItem,
  InventoryPlan,
  InventorySheetItem,
  ItemReq,
  LinearCut,
  PartReq,
  Project,
  PurchaseCatalogItem,
  PurchaseLine,
  Scene,
  SheetPlacement,
  StockUsageLine,
} from './types';
import { sheetCutOps } from './validators';
import { blockingRequirements, derivePartQualification, effectiveStockQualification, linearStockCompatibility, sheetStockCompatibility } from './stockCompatibility';

const EPS = 1e-6;

export interface CatalogResolver {
  catalog: Map<string, PurchaseCatalogItem>;
  get(requestedKey: string): PurchaseCatalogItem | undefined;
}

export function makeCatalogResolver(catalog: PurchaseCatalogItem[], substitutes: Record<string, string> = {}): CatalogResolver {
  const map = new Map(catalog.map((c) => [c.itemKey, c]));
  return {
    catalog: map,
    get(requestedKey: string) {
      const alt = substitutes[requestedKey];
      return (alt ? map.get(alt) : undefined) ?? map.get(requestedKey);
    },
  };
}

interface UnitPart {
  part: PartReq;
  itemId: string;
  qtyIndex: number;
}

function expandUnitParts(parts: PartReq[]): UnitPart[] {
  const out: UnitPart[] = [];
  for (const part of parts) {
    const n = Math.max(0, Math.round(part.qty));
    for (let k = 0; k < n; k++) out.push({ part, itemId: `${part.id}#${k + 1}`, qtyIndex: k + 1 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sheet goods: MaxRects packing with kerf, inventory first, purchase sheets opened on demand
// ---------------------------------------------------------------------------

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface InternalSheetBin extends CutBin {
  free: Rect[];
  used?: boolean;
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
}

function contains(outer: Rect, inner: Rect): boolean {
  return outer.x <= inner.x + EPS && outer.y <= inner.y + EPS && outer.x + outer.w >= inner.x + inner.w - EPS && outer.y + outer.h >= inner.y + inner.h - EPS;
}

function splitFreeRects(free: Rect[], used: Rect): Rect[] {
  const out: Rect[] = [];
  for (const f of free) {
    if (!rectsIntersect(f, used)) {
      out.push(f);
      continue;
    }
    if (used.x > f.x + EPS) out.push({ x: f.x, y: f.y, w: used.x - f.x, h: f.h });
    if (used.x + used.w < f.x + f.w - EPS) out.push({ x: used.x + used.w, y: f.y, w: f.x + f.w - (used.x + used.w), h: f.h });
    if (used.y > f.y + EPS) out.push({ x: f.x, y: f.y, w: f.w, h: used.y - f.y });
    if (used.y + used.h < f.y + f.h - EPS) out.push({ x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - (used.y + used.h) });
  }
  const pruned = out.filter((r) => r.w > 0.01 && r.h > 0.01);
  return pruned.filter((r, i) => !pruned.some((o, j) => j !== i && contains(o, r) && (!contains(r, o) || j < i)));
}

function tryFitInBin(bin: InternalSheetBin, w: number, h: number, canRotate: boolean, kerf: number): { freeIndex: number; effW: number; effH: number; rotated: boolean; x: number; y: number; score: number } | null {
  const orientations: Array<{ w: number; h: number; rotated: boolean }> = [{ w, h, rotated: false }];
  if (canRotate && Math.abs(w - h) > EPS) orientations.push({ w: h, h: w, rotated: true });
  let best: { freeIndex: number; effW: number; effH: number; rotated: boolean; x: number; y: number; score: number } | null = null;
  for (let i = 0; i < bin.free.length; i++) {
    const f = bin.free[i];
    for (const o of orientations) {
      // Kerf is added only on sides that are actually cut (piece smaller than factory sheet in that direction).
      const effW = o.w + (o.w < bin.width - 1e-4 ? kerf : 0);
      const effH = o.h + (o.h < bin.length - 1e-4 ? kerf : 0);
      if (effW > f.w + EPS || effH > f.h + EPS) continue;
      const leftoverW = f.w - effW;
      const leftoverH = f.h - effH;
      const shortSide = Math.min(leftoverW, leftoverH);
      const longSide = Math.max(leftoverW, leftoverH);
      const score = shortSide * 1000 + longSide;
      if (!best || score < best.score - EPS) best = { freeIndex: i, effW, effH, rotated: o.rotated, x: f.x, y: f.y, score };
    }
  }
  return best;
}

function makeSheetBinFromInventory(item: InventorySheetItem, copyIndex: number): InternalSheetBin {
  const width = Math.min(item.actualWidth, item.actualLength);
  const length = Math.max(item.actualWidth, item.actualLength);
  return {
    id: `bin-inv-${item.id}-${copyIndex}`,
    source: 'inventory',
    inventoryId: item.id,
    stockId: `${item.id}#${copyIndex}`,
    lot: item.itemKey,
    copyIndex,
    parentStockId: item.parentStockId ?? item.id,
    offcut: item.offcut,
    ...effectiveStockQualification({ material: item.material, name: item.name, grade: item.grade, treatment: item.treatment, exposure: item.exposure, species: item.species }),
    label: `Stock: ${item.name}${item.location ? ` (${item.location})` : ''} #${copyIndex}`,
    kind: 'sheet',
    material: item.material,
    thickness: item.thickness,
    width,
    length,
    placements: [],
    cuts: [],
    usedArea: 0,
    totalArea: width * length,
    yieldPct: 0,
    free: [{ x: 0, y: 0, w: width, h: length }],
    actualWidth: item.actualWidth,
    actualLength: item.actualLength,
    used: false,
  };
}

function makeSheetBinFromPurchase(cat: PurchaseCatalogItem, requestedKey: string, idx: number, fallback: { material: string; thickness: number }): InternalSheetBin {
  const w = cat.actualWidth ?? cat.width ?? cat.nominalWidth ?? 48;
  const l = cat.actualLength ?? cat.length ?? cat.nominalLength ?? 96;
  const width = Math.min(w, l);
  const length = Math.max(w, l);
  return {
    id: `bin-buy-${cat.itemKey}-${idx}`,
    source: 'purchase',
    purchaseKey: cat.itemKey,
    stockId: `purchase:${cat.itemKey}#${idx}`,
    lot: cat.productNumber ?? cat.itemKey,
    copyIndex: idx,
    ...effectiveStockQualification({ material: String(cat.material ?? fallback.material), name: cat.name, grade: cat.grade, treatment: cat.treatment, exposure: cat.exposure, species: cat.species, strengthAxis: cat.strengthAxis }),
    label: `Purchase: ${cat.name} #${idx}`,
    kind: 'sheet',
    material: String(cat.material ?? fallback.material),
    thickness: cat.actualThickness ?? cat.thickness ?? fallback.thickness,
    width,
    length,
    placements: [],
    cuts: [],
    usedArea: 0,
    totalArea: width * length,
    yieldPct: 0,
    free: [{ x: 0, y: 0, w: width, h: length }],
    actualWidth: w,
    actualLength: l,
    used: false,
  };
}

// ---------------------------------------------------------------------------
// Linear goods: first-fit-decreasing into inventory boards, then purchased boards
// ---------------------------------------------------------------------------

interface InternalLinearBin extends CutBin {
  remaining: number;
  initial: number;
  purchaseRequestedKey?: string;
  used?: boolean;
}

function makeLinearBinFromInventory(item: InventoryLinearItem, idx: number): InternalLinearBin {
  return {
    id: `lbin-inv-${item.id}-${idx}`,
    source: 'inventory',
    inventoryId: item.id,
    stockId: `${item.id}#${idx}`,
    lot: item.itemKey,
    copyIndex: idx,
    parentStockId: item.parentStockId ?? item.id,
    offcut: item.offcut,
    ...effectiveStockQualification({ material: item.material, name: item.name, grade: item.grade, treatment: item.treatment, exposure: item.exposure, species: item.species }),
    label: `Stock: ${item.name}${item.location ? ` (${item.location})` : ''} #${idx}`,
    kind: 'linear',
    material: item.material,
    nominal: item.nominal,
    width: item.width,
    thickness: item.thickness,
    length: item.length,
    placements: [],
    cuts: [],
    usedArea: 0,
    totalArea: item.length,
    yieldPct: 0,
    remaining: item.length,
    initial: item.length,
    leftoverLength: item.length,
    used: false,
  };
}

function makeLinearBinFromPurchase(cat: PurchaseCatalogItem, requestedKey: string, idx: number, fallback: { material: string; nominal: string; width: number; thickness: number }): InternalLinearBin {
  const parsed = Number(requestedKey.split('-').pop());
  const length = cat.actualLength ?? cat.length ?? (Number.isFinite(parsed) && parsed > 0 ? parsed : 96);
  return {
    id: `lbin-buy-${cat.itemKey}-${idx}`,
    source: 'purchase',
    purchaseKey: cat.itemKey,
    purchaseRequestedKey: requestedKey,
    stockId: `purchase:${cat.itemKey}#${idx}`,
    lot: cat.productNumber ?? cat.itemKey,
    copyIndex: idx,
    ...effectiveStockQualification({ material: String(cat.material ?? fallback.material), name: cat.name, grade: cat.grade, treatment: cat.treatment, exposure: cat.exposure, species: cat.species, strengthAxis: cat.strengthAxis }),
    label: `Purchase: ${cat.name} #${idx}`,
    kind: 'linear',
    material: String(cat.material ?? fallback.material),
    nominal: String(cat.nominal ?? fallback.nominal),
    width: cat.width ?? fallback.width,
    thickness: cat.actualThickness ?? cat.thickness ?? fallback.thickness,
    length,
    placements: [],
    cuts: [],
    usedArea: 0,
    totalArea: length,
    yieldPct: 0,
    remaining: length,
    initial: length,
    leftoverLength: length,
    used: false,
  };
}

function linearCutCost(partLength: number, remaining: number, boardLength: number, trimAllowance: number, kerf: number): number {
  // A part that equals the full usable board length uses the factory ends as-is: no trim and no saw cut.
  if (trimAllowance <= EPS && Math.abs(partLength - boardLength) <= 1e-4 && Math.abs(remaining - boardLength) <= 1e-4) return partLength;
  return partLength + trimAllowance + kerf;
}

// ---------------------------------------------------------------------------
// Core allocation
// ---------------------------------------------------------------------------

interface CoreResult {
  sheetBins: CutBin[];
  linearBins: CutBin[];
  cutList: CutListRow[];
  purchases: PurchaseLine[];
  stockUsage: StockUsageLine[];
  inventoryRemaining: Record<string, number>;
  allocationRejections: NonNullable<InventoryPlan['allocationRejections']>;
  unmakeable: Array<{ partId: string; description: string; reason: string }>;
  itemRequirements: InventoryPlan['itemRequirements'];
  counts: { partsCount: number; cutCount: number };
  subtotal: number;
  missingPriceItems: string[];
}

function allocateCore(scene: Scene, project: Project, inventory: InventoryItem[], resolver: CatalogResolver, useInventory: boolean): CoreResult {
  const kerf = Math.max(0, project.preferences.kerfIn ?? 0.125);
  const trim = Math.max(0, project.preferences.trimAllowanceIn ?? 0);
  const inv = useInventory ? inventory : [];
  const invRemaining: Record<string, number> = {};
  for (const it of inventory) invRemaining[it.id] = it.qty;
  const unitParts = expandUnitParts(scene.parts);
  const sheetUnits = unitParts.filter((u) => u.part.stock.kind === 'sheet');
  const linearUnits = unitParts.filter((u) => u.part.stock.kind === 'linear');
  const unmakeable: CoreResult['unmakeable'] = [];
  const rejectionMap = new Map<string, NonNullable<InventoryPlan['allocationRejections']>[number]>();
  const noteRejection = (stockId: string, name: string, kind: 'sheet' | 'linear' | 'purchase-bin', reason: string, partId: string) => {
    const key = `${stockId}|${reason}`;
    const ex = rejectionMap.get(key);
    if (ex) { if (!ex.partIds.includes(partId)) ex.partIds.push(partId); }
    else rejectionMap.set(key, { stockId, name, kind, reason, partIds: [partId] });
  };
  // Compatibility depends only on the part definition and the fixed stock copy, not on the
  // cut-unit ordinal: cache it so repeated units (e.g. 40 studs) do not recompute the same gate.
  const sheetCompatCache = new Map<string, ReturnType<typeof sheetStockCompatibility>>();
  const linearCompatCache = new Map<string, ReturnType<typeof linearStockCompatibility>>();

  // ---------- Sheet packing ----------
  const sheetBins: InternalSheetBin[] = [];
  const sortedSheets = [...sheetUnits].sort((a, b) => {
    const aa = (a.part.stock.kind === 'sheet' ? a.part.stock.width * a.part.stock.length : 0) - (b.part.stock.kind === 'sheet' ? b.part.stock.width * b.part.stock.length : 0);
    // also prefer grain-locked parts first when equal area
    return Math.abs(aa) > EPS ? -aa : (a.part.canRotate === false ? -1 : 0) - (b.part.canRotate === false ? -1 : 0);
  });

  // Prepare inventory sheet bins (prefer smaller sheets first as they are less versatile? keep input order)
  for (const item of inv) {
    if (item.kind !== 'sheet' || item.qty <= 0) continue;
    const copies = Math.floor(item.qty);
    for (let k = 0; k < copies; k++) sheetBins.push(makeSheetBinFromInventory(item, k + 1));
  }

  const recordedPurchaseKeys = new Map<string, number>(); // `${requestedKey}::${catalogKey}` -> count
  const sheetUnitSource = new Map<string, { bin: InternalSheetBin }>();
  let sheetPurchaseCounter = 0;

  for (const unit of sortedSheets) {
    const st = unit.part.stock;
    if (st.kind !== 'sheet') continue;
    const reqQual = blockingRequirements(derivePartQualification(project, unit.part));
    const stReq = { ...st, ...reqQual } as typeof st;
    const canRotate = unit.part.canRotate !== false && unit.part.grain !== 'length' && unit.part.grain !== 'width';
    // Try existing bins: score penalty for purchase bins so inventory is always used first.
    let chosen: { bin: InternalSheetBin; fit: ReturnType<typeof tryFitInBin> } | null = null;
    for (const bin of sheetBins) {
      // Compatibility is checked before any optimization/scoring. An inventory copy is never
      // "used up" by its first placement: one physical sheet can supply several parts until its
      // free geometry is exhausted.
      const ckey = `${unit.part.id}|${bin.id}|${canRotate ? 'r' : 'f'}`;
      let compat = sheetCompatCache.get(ckey);
      if (!compat) {
        compat = sheetStockCompatibility(
          { ...stReq },
          { material: bin.material, thickness: bin.thickness ?? 0, binWidth: bin.width, binLength: bin.length, grade: bin.grade, treatment: bin.treatment, exposure: bin.exposure, species: bin.species },
          canRotate,
        );
        sheetCompatCache.set(ckey, compat);
      }
      if (!compat.ok) {
        if (bin.source === 'inventory') noteRejection(bin.stockId ?? bin.id, bin.label, 'sheet', compat.reasons.join('; '), unit.itemId);
        else noteRejection(bin.stockId ?? bin.id, bin.label, 'purchase-bin', compat.reasons.join('; '), unit.itemId);
        continue;
      }
      const fit = tryFitInBin(bin, st.width, st.length, canRotate, kerf);
      if (!fit) continue;
      const adjustedScore = fit.score + (bin.source === 'purchase' ? 1e7 : 0);
      const chosenScore = chosen && chosen.fit ? chosen.fit.score + (chosen.bin.source === 'purchase' ? 1e7 : 0) : Infinity;
      if (!chosen || adjustedScore < chosenScore - EPS) chosen = { bin, fit };
    }
    let newBin: InternalSheetBin | null = null;
    if (!chosen) {
      // Open a purchased sheet bin from catalog
      const cat = resolver.get(unit.part.purchaseKey);
      if (!cat) {
        unmakeable.push({ partId: unit.part.id, description: `${unit.part.description} (${unit.part.componentName})`, reason: `No stock sheet fits and catalog item "${unit.part.purchaseKey}" is missing.` });
        continue;
      }
      const idx = (recordedPurchaseKeys.get(`${unit.part.purchaseKey}::${cat.itemKey}`) ?? 0) + 1;
      newBin = makeSheetBinFromPurchase(cat, unit.part.purchaseKey, idx, { material: st.material, thickness: st.thickness });
      // Even a first purchase must match the requested section/thickness/rating and fit.
      const supplied = sheetStockCompatibility(
        { ...stReq },
        { material: newBin.material, thickness: newBin.thickness ?? 0, binWidth: newBin.width, binLength: newBin.length, grade: newBin.grade, treatment: newBin.treatment, exposure: newBin.exposure, species: newBin.species },
        canRotate,
      );
      const fit = supplied.ok ? tryFitInBin(newBin, st.width, st.length, canRotate, kerf) : null;
      if (!fit) {
        const why = supplied.ok ? `Part ${st.width.toFixed(3)} x ${st.length.toFixed(3)} in cannot fit on a ${newBin.width.toFixed(3)} x ${newBin.length.toFixed(3)} in sheet (${cat.name})${canRotate ? '' : ' with grain-locked orientation'}.` : `Purchase item "${cat.name}" is not compatible with the requested part: ${supplied.reasons.join('; ')}.`;
        unmakeable.push({ partId: unit.part.id, description: `${unit.part.description} (${unit.part.componentName})`, reason: why });
        continue;
      }
      sheetBins.push(newBin);
      chosen = { bin: newBin, fit };
      recordedPurchaseKeys.set(`${unit.part.purchaseKey}::${cat.itemKey}`, idx);
    }
    const bin = chosen.bin;
    const fit = chosen.fit!;
    // Split free rects around used effective rect
    const used: Rect = { x: fit.x, y: fit.y, w: fit.effW, h: fit.effH };
    bin.free = splitFreeRects(bin.free, used);
    const placement: SheetPlacement = {
      itemId: unit.itemId,
      partId: unit.part.id,
      label: unit.part.description,
      componentName: unit.part.componentName,
      x: fit.x,
      y: fit.y,
      w: fit.rotated ? st.length : st.width,
      h: fit.rotated ? st.width : st.length,
      rotated: fit.rotated,
      cutOps: sheetCutOps(unit.part),
    };
    bin.placements.push(placement);
    bin.usedArea += st.width * st.length;
    // Consume exactly one physical sheet copy when this bin is first opened; further parts cut
    // from the same sheet do not consume (or block) another copy.
    if (bin.source === 'inventory' && !bin.used) {
      bin.used = true;
      invRemaining[bin.inventoryId!] = Math.max(0, (invRemaining[bin.inventoryId!] ?? 0) - 1);
    }
    sheetUnitSource.set(unit.itemId, { bin });
  }
  for (const b of sheetBins) b.yieldPct = b.totalArea > 0 ? (b.usedArea / b.totalArea) * 100 : 0;

  // ---------- Linear packing ----------
  const linearBins: InternalLinearBin[] = [];
  for (const item of inv) {
    if (item.kind !== 'linear' || item.qty <= 0) continue;
    const copies = Math.floor(item.qty);
    for (let k = 0; k < copies; k++) linearBins.push(makeLinearBinFromInventory(item, k + 1));
  }
  const sortedLinear = [...linearUnits].sort((a, b) => {
    const la = a.part.stock.kind === 'linear' ? a.part.stock.length : 0;
    const lb = b.part.stock.kind === 'linear' ? b.part.stock.length : 0;
    return lb - la;
  });
  const linearUnitSource = new Map<string, { bin: InternalLinearBin }>();
  const linearPurchaseCounts = new Map<string, number>();

  for (const unit of sortedLinear) {
    const st = unit.part.stock;
    if (st.kind !== 'linear') continue;
    const reqQual = blockingRequirements(derivePartQualification(project, unit.part));
    const stReq = { ...st, ...reqQual } as typeof st;
    let chosen: { bin: InternalLinearBin; cost: number; leftover: number; transform?: NonNullable<InternalLinearBin['resaw']> } | null = null;
    for (const bin of linearBins) {
      // Compatibility before best-fit scoring. A purchase bin left open by an earlier part is
      // checked here too, so it can never silently supply a different section/material/grade.
      const ckey = `${unit.part.id}|${bin.id}`;
      let compat = linearCompatCache.get(ckey);
      if (!compat) {
        compat = linearStockCompatibility(
          { material: stReq.material, thickness: stReq.thickness, width: stReq.width, length: stReq.length, grade: stReq.grade, treatment: stReq.treatment, exposure: stReq.exposure, species: stReq.species },
          { material: bin.material, thickness: bin.thickness ?? 0, width: bin.width, length: bin.length, grade: bin.grade, treatment: bin.treatment, exposure: bin.exposure, species: bin.species },
          unit.part.allowResaw,
        );
        linearCompatCache.set(ckey, compat);
      }
      if (!compat.ok) {
        noteRejection(bin.stockId ?? bin.id, bin.label, bin.source === 'inventory' ? 'linear' : 'purchase-bin', compat.reasons.join('; '), unit.itemId);
        continue;
      }
      // If this bin already carries a resaw transform for another part, only accept an identical requirement.
      if (bin.resaw && (!compat.transform || bin.resaw.targetSectionIn[0] !== compat.transform.targetSectionIn.thickness || bin.resaw.targetSectionIn[1] !== compat.transform.targetSectionIn.width)) continue;
      const cost = linearCutCost(st.length, bin.remaining, bin.initial, trim, kerf);
      if (cost > bin.remaining + EPS) continue;
      const leftover = bin.remaining - cost;
      const penalty = bin.source === 'purchase' ? 1e7 : 0;
      const score = penalty + leftover; // best fit: smallest remaining after cut, inventory strongly preferred
      const chosenScore = chosen ? (chosen.bin.source === 'purchase' ? 1e7 : 0) + chosen.leftover : Infinity;
      if (!chosen || score < chosenScore - EPS) {
        const t = compat.transform;
        chosen = { bin, cost, leftover, transform: t ? { tool: t.tool, kerfIn: t.kerfIn, sourceSectionIn: [t.sourceSectionIn.thickness, t.sourceSectionIn.width], targetSectionIn: [t.targetSectionIn.thickness, t.targetSectionIn.width], note: t.note } : undefined };
      }
    }
    if (!chosen) {
      const cat = resolver.get(unit.part.purchaseKey);
      if (!cat) {
        unmakeable.push({ partId: unit.part.id, description: `${unit.part.description} (${unit.part.componentName})`, reason: `No stock board fits and catalog item "${unit.part.purchaseKey}" is missing.` });
        continue;
      }
      const idx = (linearPurchaseCounts.get(`${unit.part.purchaseKey}::${cat.itemKey}`) ?? 0) + 1;
      const newBin = makeLinearBinFromPurchase(cat, unit.part.purchaseKey, idx, { material: st.material, nominal: st.nominal, width: st.width, thickness: st.thickness });
      // Verify the actual supplied section, grade, treatment and length even on a first purchase.
      const supplied = linearStockCompatibility(
        { material: stReq.material, thickness: stReq.thickness, width: stReq.width, length: stReq.length, grade: stReq.grade, treatment: stReq.treatment, exposure: stReq.exposure, species: stReq.species },
        { material: newBin.material, thickness: newBin.thickness ?? 0, width: newBin.width, length: newBin.length, grade: newBin.grade, treatment: newBin.treatment, exposure: newBin.exposure, species: newBin.species },
        unit.part.allowResaw,
      );
      const cost = supplied.ok ? linearCutCost(st.length, newBin.remaining, newBin.initial, trim, kerf) : Infinity;
      if (!supplied.ok || cost > newBin.remaining + EPS) {
        const why = !supplied.ok
          ? `Purchase item "${cat.name}" is not compatible with the requested part: ${supplied.reasons.join('; ')}.`
          : `Required length ${st.length.toFixed(3)} in (+ trim/kerf) exceeds purchased board length ${newBin.initial.toFixed(2)} in (${cat.name}).`;
        unmakeable.push({ partId: unit.part.id, description: `${unit.part.description} (${unit.part.componentName})`, reason: why });
        continue;
      }
      const t = supplied.transform;
      if (t) newBin.resaw = { tool: t.tool, kerfIn: t.kerfIn, sourceSectionIn: [t.sourceSectionIn.thickness, t.sourceSectionIn.width], targetSectionIn: [t.targetSectionIn.thickness, t.targetSectionIn.width], note: t.note };
      linearBins.push(newBin);
      linearPurchaseCounts.set(`${unit.part.purchaseKey}::${cat.itemKey}`, idx);
      chosen = { bin: newBin, cost, leftover: newBin.remaining - cost, transform: newBin.resaw };
    }
    const bin = chosen.bin;
    if (chosen.transform && !bin.resaw) bin.resaw = chosen.transform;
    bin.remaining -= chosen.cost;
    const cut: LinearCut = { itemId: unit.itemId, partId: unit.part.id, label: unit.part.description, componentName: unit.part.componentName, length: st.length };
    bin.cuts.push(cut);
    bin.usedArea += st.length;
    // One physical board is consumed when its first cut is placed; later cuts from the same
    // board reuse that same copy. Unused inventory boards stay in inventory and never appear
    // as phantom bins in the BOM/floor layout.
    if (bin.source === 'inventory' && !bin.used) {
      bin.used = true;
      invRemaining[bin.inventoryId!] = Math.max(0, (invRemaining[bin.inventoryId!] ?? 0) - 1);
    }
    linearUnitSource.set(unit.itemId, { bin });
  }
  for (const b of linearBins) {
    b.leftoverLength = Math.max(0, b.remaining);
    b.yieldPct = b.totalArea > 0 ? (b.usedArea / b.totalArea) * 100 : 0;
  }

  // ---------- Cut list ----------
  const unitSourceByPart = new Map<string, Array<{ source: 'inventory' | 'purchase'; binId: string }>>();
  sheetUnits.forEach((u) => {
    const src = sheetUnitSource.get(u.itemId);
    if (!src) return;
    const arr = unitSourceByPart.get(u.part.id) ?? [];
    arr.push({ source: src.bin.source, binId: src.bin.id });
    unitSourceByPart.set(u.part.id, arr);
  });
  linearUnits.forEach((u) => {
    const src = linearUnitSource.get(u.itemId);
    if (!src) return;
    const arr = unitSourceByPart.get(u.part.id) ?? [];
    arr.push({ source: src.bin.source, binId: src.bin.id });
    unitSourceByPart.set(u.part.id, arr);
  });
  const cutList: CutListRow[] = scene.parts.map((part) => {
    const n = Math.max(0, Math.round(part.qty));
    const src = unitSourceByPart.get(part.id) ?? [];
    const fromStock = src.filter((s) => s.source === 'inventory').length;
    const fromPurchase = src.filter((s) => s.source === 'purchase').length;
    const st = part.stock;
    return {
      partId: part.id,
      componentName: part.componentName,
      description: part.description,
      kind: st.kind,
      material: st.material,
      thickness: st.kind === 'sheet' ? st.thickness : undefined,
      nominal: st.kind === 'linear' ? st.nominal : undefined,
      width: st.kind === 'sheet' ? st.width : st.width,
      length: st.length,
      qty: n,
      cutOps: sheetCutOps(part),
      purchaseKey: part.purchaseKey,
      fromStock,
      fromPurchase,
      bins: Array.from(new Set(src.map((s) => s.binId))),
      note: part.note,
    };
  });

  // ---------- Purchases & stock usage from bins ----------
  const purchaseMap = new Map<string, PurchaseLine>();
  const stockUsageMap = new Map<string, StockUsageLine>();
  const ensurePurchase = (requestedKey: string, cat: PurchaseCatalogItem): PurchaseLine => {
    const mapKey = `${requestedKey}::${cat.itemKey}`;
    let line = purchaseMap.get(mapKey);
    if (!line) {
      line = {
        itemKey: cat.itemKey,
        requestedKey,
        catalogKey: cat.itemKey,
        name: cat.name,
        kind: cat.kind,
        department: cat.department,
        supplier: cat.supplier,
        sourceUrl: cat.sourceUrl,
        productNumber: cat.productNumber,
        store: cat.store,
        packQty: Math.max(1, cat.packQty || 1),
        packLabel: cat.packLabel,
        unit: cat.unit,
        qtyNeeded: 0,
        stockUsed: 0,
        shortfall: 0,
        packsToBuy: 0,
        unitsBought: 0,
        unitPrice: cat.price,
        extended: null,
        priceConfidence: cat.priceConfidence,
        priceVerifiedAt: cat.priceVerifiedAt,
        availability: cat.availability,
        availabilityCheckedAt: cat.availabilityCheckedAt,
        suppliedParts: [],
        moduleNames: [],
        substitution: requestedKey !== cat.itemKey ? { requestedKey, catalogKey: cat.itemKey, requestedName: requestedKey } : undefined,
        notes: cat.notes ? [cat.notes] : [],
      };
      purchaseMap.set(mapKey, line);
    }
    return line;
  };
  const addSupplied = (line: PurchaseLine, partId: string, label: string, qty: number, componentName?: string) => {
    const existing = line.suppliedParts.find((p) => p.partId === partId && p.label === label);
    if (existing) existing.qty += qty;
    else line.suppliedParts.push({ partId, label, qty });
    if (componentName && !line.moduleNames.includes(componentName)) line.moduleNames.push(componentName);
  };
  const ensureUsage = (invId: string, name: string, kind: 'sheet' | 'linear' | 'item', unit: string, unitValue: number, beforeQty: number): StockUsageLine => {
    let u = stockUsageMap.get(invId);
    if (!u) {
      u = { inventoryId: invId, name, kind, unit, usedQty: 0, beforeQty, afterQty: beforeQty, unitValue, valueUsed: 0, usedBy: [] };
      stockUsageMap.set(invId, u);
    }
    return u;
  };

  for (const bin of sheetBins) {
    if (bin.placements.length === 0) continue; // do not bill/use preallocated stock that supplied nothing
    if (bin.source === 'purchase') {
      // find the requested key for this bin by matching purchaseKey and recorded key via bin label map; store requestedKey on bin id relation
      const requestedKey = [...sheetUnitSource.values()].find((s) => s.bin === bin)?.bin.purchaseKey ?? bin.purchaseKey!;
      // resolve requested key: purchase bin id uses catalog key; find unit whose purchaseKey resolves to this catalog key and source bin = this bin
      let reqKey = requestedKey;
      for (const u of sheetUnits) {
        const src = sheetUnitSource.get(u.itemId);
        if (src && src.bin === bin) {
          reqKey = u.part.purchaseKey;
          break;
        }
      }
      const cat = resolver.get(reqKey);
      if (!cat) continue;
      const line = ensurePurchase(reqKey, cat);
      line.qtyNeeded += 1;
      line.shortfall += 1;
      line.moduleNames.length = line.moduleNames.length; // no-op
      for (const pl of bin.placements) addSupplied(line, pl.partId, pl.label, 1, pl.componentName);
    } else if (bin.inventoryId) {
      const item = inventory.find((i) => i.id === bin.inventoryId) as InventorySheetItem | undefined;
      if (!item) continue;
      const usage = ensureUsage(item.id, item.name, 'sheet', 'sheet', item.unitCost, item.qty);
      usage.usedQty += 1;
      for (const pl of bin.placements) {
        const ex = usage.usedBy.find((u) => u.partId === pl.partId && u.label === pl.label);
        if (ex) ex.qty += 1;
        else usage.usedBy.push({ partId: pl.partId, label: `${pl.label} (${pl.componentName})`, qty: 1 });
      }
    }
  }
  for (const bin of linearBins) {
    if (bin.cuts.length === 0) continue; // do not bill/use preallocated stock that supplied nothing
    if (bin.source === 'purchase') {
      let reqKey = bin.purchaseRequestedKey ?? bin.purchaseKey!;
      for (const u of linearUnits) {
        const src = linearUnitSource.get(u.itemId);
        if (src && src.bin === bin) {
          reqKey = u.part.purchaseKey;
          break;
        }
      }
      const cat = resolver.get(reqKey);
      if (!cat) continue;
      const line = ensurePurchase(reqKey, cat);
      line.qtyNeeded += 1;
      line.shortfall += 1;
      for (const c of bin.cuts) addSupplied(line, c.partId, c.label, 1, c.componentName);
    } else if (bin.inventoryId) {
      const item = inventory.find((i) => i.id === bin.inventoryId) as InventoryLinearItem | undefined;
      if (!item) continue;
      const usage = ensureUsage(item.id, item.name, 'linear', 'board', item.unitCost, item.qty);
      usage.usedQty += 1;
      for (const c of bin.cuts) {
        const ex = usage.usedBy.find((u) => u.partId === c.partId && u.label === c.label);
        if (ex) ex.qty += 1;
        else usage.usedBy.push({ partId: c.partId, label: `${c.label} (${c.componentName})`, qty: 1 });
      }
    }
  }

  // ---------- Items / hardware ----------
  const itemGroups = new Map<string, { reqs: ItemReq[]; qtyNeeded: number }>();
  for (const req of scene.items) {
    const g = itemGroups.get(req.itemKey) ?? { reqs: [], qtyNeeded: 0 };
    g.reqs.push(req);
    g.qtyNeeded += req.qty;
    itemGroups.set(req.itemKey, g);
  }
  const itemRequirements: InventoryPlan['itemRequirements'] = [];
  for (const [requestedKey, group] of itemGroups) {
    const cat = resolver.get(requestedKey);
    const qtyNeeded = group.qtyNeeded;
    let remainingNeed = qtyNeeded;
    // matching inventory items by requested key or resolved catalog key
    const stockCandidates = inv.filter((it) => it.kind === 'item' && (it.itemKey === requestedKey || (cat && it.itemKey === cat.itemKey)));
    for (const si of stockCandidates) {
      if (remainingNeed <= EPS) break;
      const avail = invRemaining[si.id] ?? 0;
      const use = Math.min(avail, remainingNeed);
      if (use > EPS) {
        invRemaining[si.id] = avail - use;
        const usage = ensureUsage(si.id, si.name, 'item', si.kind === 'item' ? si.unit : 'each', si.unitCost, inventory.find((x) => x.id === si.id)?.qty ?? avail);
        usage.usedQty += use;
        for (const r of group.reqs) {
          usage.usedBy.push({ itemKey: r.itemKey, label: r.description, qty: r.qty * (use / Math.max(qtyNeeded, EPS)) });
        }
        remainingNeed -= use;
      }
    }
    const stockUsed = qtyNeeded - remainingNeed;
    // Explicitly owned quantity (in sellable units) is verified at home before buying; it reduces the shortfall,
    // while a boolean checklist `owned` tick alone does not change quantities.
    const ownedRaw = project.progress?.shopping?.[requestedKey]?.ownedQty ?? (cat ? project.progress?.shopping?.[cat.itemKey]?.ownedQty : undefined);
    const ownedApplied = Math.max(0, Math.min(remainingNeed, Number.isFinite(Number(ownedRaw)) ? Number(ownedRaw) : 0));
    remainingNeed -= ownedApplied;
    const suppliedParts = group.reqs.map((r) => ({ partId: `item:${r.itemKey}:${r.description}`, label: `${r.description} (${r.componentName})`, qty: r.qty }));
    itemRequirements.push({
      itemKey: requestedKey,
      name: cat?.name ?? `${requestedKey} (catalog item missing)`,
      qtyNeeded,
      stockUsed,
      ownedApplied,
      buyQty: remainingNeed,
      unit: cat?.unit ?? 'each',
      moduleNames: Array.from(new Set(group.reqs.map((r) => r.componentName))),
      suppliedParts: suppliedParts.map((s) => s.label),
    });
    if (remainingNeed > EPS) {
      if (!cat) {
        unmakeable.push({ partId: `item:${requestedKey}`, description: `${requestedKey} (${group.reqs.map((r) => r.description).join('; ')})`, reason: `Catalog item "${requestedKey}" is missing; cannot price or purchase.` });
        continue;
      }
      const line = ensurePurchase(requestedKey, cat);
      line.qtyNeeded += qtyNeeded;
      line.stockUsed += stockUsed;
      line.ownedApplied = (line.ownedApplied ?? 0) + ownedApplied;
      line.shortfall += remainingNeed;
      for (const s of suppliedParts) addSupplied(line, s.partId, s.label, s.qty);
      for (const cn of new Set(group.reqs.map((r) => r.componentName))) if (!line.moduleNames.includes(cn)) line.moduleNames.push(cn);
    }
  }

  // Finalize purchase lines
  const purchases: PurchaseLine[] = [];
  for (const line of purchaseMap.values()) {
    const packs = Math.max(0, Math.ceil((line.shortfall - EPS) / line.packQty));
    line.packsToBuy = packs;
    line.unitsBought = packs * line.packQty;
    line.extended = line.unitPrice !== null ? Math.round(packs * line.unitPrice * 100) / 100 : null;
    if (line.qtyNeeded <= EPS) continue;
    purchases.push(line);
  }
  purchases.sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));

  const stockUsage: StockUsageLine[] = Array.from(stockUsageMap.values()).map((u) => ({
    ...u,
    usedQty: Math.round(u.usedQty * 1000) / 1000,
    afterQty: Math.max(0, Math.round(((invRemaining[u.inventoryId] ?? u.beforeQty) + EPS) * 1000) / 1000),
    valueUsed: Math.round(u.usedQty * u.unitValue * 100) / 100,
  }));
  stockUsage.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

  const invRemFull: Record<string, number> = {};
  for (const it of inventory) invRemFull[it.id] = invRemaining[it.id] ?? it.qty;

  const subtotal = purchases.reduce((s, p) => s + (p.extended ?? 0), 0);
  const missingPriceItems = purchases.filter((p) => p.unitPrice === null).map((p) => p.name);
  const allBins = [...sheetBins, ...linearBins];
  const counts = {
    partsCount: unitParts.length,
    cutCount: allBins.reduce((s, b) => s + (b.placements.length + b.cuts.length), 0),
  };

  const usedSheetBins = sheetBins.filter((b) => b.placements.length > 0);
  const usedLinearBins = linearBins.filter((b) => b.cuts.length > 0);
  return {
    sheetBins: usedSheetBins.map(({ free, used, ...rest }) => ({ ...rest, placements: [...rest.placements].sort((a, b) => a.y - b.y || a.x - b.x) })),
    linearBins: usedLinearBins.map(({ remaining, initial, purchaseRequestedKey, used, ...rest }) => ({ ...rest, cuts: [...rest.cuts] })),
    cutList,
    purchases,
    stockUsage,
    inventoryRemaining: invRemFull,
    allocationRejections: Array.from(rejectionMap.values()),
    unmakeable,
    itemRequirements,
    counts,
    subtotal,
    missingPriceItems,
  };
}

export function optimizeInventory(scene: Scene, project: Project, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): InventoryPlan {
  const resolver = makeCatalogResolver(catalog, project.preferences.substitutes ?? {});
  const useInventory = project.preferences.useInventory !== false;
  const actual = allocateCore(scene, project, inventory, resolver, useInventory);
  const baseline = allocateCore(scene, project, [], resolver, false);

  const stockValueUsed = actual.stockUsage.reduce((s, u) => s + u.valueUsed, 0);
  const purchaseSubtotal = actual.subtotal;
  const materialsSubtotal = purchaseSubtotal + stockValueUsed;
  const contingency = (purchaseSubtotal * (project.preferences.contingencyPct ?? 0)) / 100;
  const tax = (purchaseSubtotal * (project.preferences.taxRatePct ?? 0)) / 100;
  const grandTotal = purchaseSubtotal + contingency + tax;
  const budget = project.preferences.budget ?? 0;
  const allNewGrand = baseline.subtotal * (1 + (project.preferences.contingencyPct ?? 0) / 100 + (project.preferences.taxRatePct ?? 0) / 100);
  const sheetBins = actual.sheetBins;
  const linearBins = actual.linearBins;
  const sheetArea = sheetBins.reduce((s, b) => s + b.totalArea, 0);
  const sheetUsed = sheetBins.reduce((s, b) => s + b.usedArea, 0);
  const linearLen = linearBins.reduce((s, b) => s + b.totalArea, 0);
  const linearUsed = linearBins.reduce((s, b) => s + b.usedArea, 0);

  return {
    sheetBins,
    linearBins,
    cutList: actual.cutList,
    purchases: actual.purchases,
    stockUsage: actual.stockUsage,
    inventoryRemaining: actual.inventoryRemaining,
    allocationRejections: actual.allocationRejections,
    unmakeable: mergeUnmakeable(actual.unmakeable, baseline.unmakeable),
    itemRequirements: actual.itemRequirements,
    totals: {
      purchaseSubtotal: round2(purchaseSubtotal),
      stockValueUsed: round2(stockValueUsed),
      materialsSubtotal: round2(materialsSubtotal),
      contingency: round2(contingency),
      tax: round2(tax),
      grandTotal: round2(grandTotal),
      allNewCost: round2(allNewGrand),
      cashSavings: round2(allNewGrand - grandTotal),
      budget: round2(budget),
      budgetRemaining: round2(budget - grandTotal),
      sheetYieldPct: sheetArea > 0 ? round2((sheetUsed / sheetArea) * 100) : 0,
      linearYieldPct: linearLen > 0 ? round2((linearUsed / linearLen) * 100) : 0,
      partsCount: actual.counts.partsCount,
      cutCount: actual.counts.cutCount,
    },
  };
}

function mergeUnmakeable(a: Array<{ partId: string; description: string; reason: string }>, b: Array<{ partId: string; description: string; reason: string }>) {
  const map = new Map<string, { partId: string; description: string; reason: string }>();
  for (const x of [...a, ...b]) map.set(`${x.partId}|${x.reason}`, x);
  return Array.from(map.values());
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Independent recomputation / audit helpers (used by qualification and reports)
// ---------------------------------------------------------------------------

export function auditPlan(plan: InventoryPlan): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const sheetPlacements = new Map<string, { bin: CutBin; pl: SheetPlacement }[]>();
  let lastCounter: Record<string, number> = {};
  const usedBins = new Map<string, number>();
  for (const bin of plan.sheetBins) {
    if (usedBins.has(bin.id)) errors.push(`Duplicate bin id ${bin.id}`);
    usedBins.set(bin.id, 1);
    for (const pl of bin.placements) {
      if (pl.x < -EPS || pl.y < -EPS || pl.x + pl.w > bin.width + 1e-4 || pl.y + pl.h > bin.length + 1e-4) {
        errors.push(`Placement ${pl.itemId} in ${bin.id} lies outside stock sheet (${pl.x},${pl.y},${pl.w},${pl.h} vs ${bin.width}x${bin.length}).`);
      }
      const arr = sheetPlacements.get(bin.id) ?? [];
      arr.push({ bin, pl });
      sheetPlacements.set(bin.id, arr);
    }
    const pls = bin.placements;
    for (let i = 0; i < pls.length; i++) {
      for (let j = i + 1; j < pls.length; j++) {
        const a = pls[i];
        const b = pls[j];
        if (a.x < b.x + b.w - 0.001 && a.x + a.w > b.x + 0.001 && a.y < b.y + b.h - 0.001 && a.y + a.h > b.y + 0.001) {
          errors.push(`Overlap in ${bin.id}: ${a.itemId} overlaps ${b.itemId}.`);
        }
      }
    }
  }
  // Every cut-list unit must be placed exactly once (or flagged unmakeable)
  const placed = new Map<string, number>();
  for (const bin of plan.sheetBins) for (const pl of bin.placements) placed.set(pl.itemId, (placed.get(pl.itemId) ?? 0) + 1);
  for (const bin of plan.linearBins) for (const c of bin.cuts) placed.set(c.itemId, (placed.get(c.itemId) ?? 0) + 1);
  let expected = 0;
  for (const row of plan.cutList) {
    expected += row.qty;
    if (row.fromStock + row.fromPurchase > row.qty) errors.push(`Cut list row ${row.description} allocated ${row.fromStock + row.fromPurchase} > qty ${row.qty}.`);
  }
  const unmade = new Set(plan.unmakeable.map((u) => u.partId));
  for (const [itemId, count] of placed) {
    if (count !== 1) errors.push(`Cut unit ${itemId} placed ${count} times.`);
    const pid = itemId.split('#')[0];
    if (unmade.has(pid)) errors.push(`Unit ${itemId} was placed even though its part is flagged unmakeable.`);
  }
  const totalPlaced = Array.from(placed.values()).reduce((a, c) => a + c, 0);
  if (totalPlaced + plan.unmakeable.reduce((s, u) => s + 1, 0) < expected) {
    errors.push(`Only ${totalPlaced} cut units placed for ${expected} required parts; check missing/zero-qty parts.`);
  }
  for (const bin of plan.linearBins) {
    let remain = bin.length;
    for (const c of bin.cuts) remain -= c.length; // kerf/trim not included in stored cut lengths, remainder stored separately
    if (bin.leftoverLength !== undefined && (bin.leftoverLength < -EPS || bin.leftoverLength > bin.length + EPS)) errors.push(`Linear bin ${bin.id} has invalid leftover ${bin.leftoverLength}.`);
    if (Math.abs(bin.yieldPct - (bin.totalArea > 0 ? (bin.usedArea / bin.totalArea) * 100 : 0)) > 0.01) errors.push(`Linear bin ${bin.id} yield mismatch.`);
  }
  // Purchases aggregate check
  for (const p of plan.purchases) {
    const expectedPacks = Math.ceil((p.shortfall - EPS) / p.packQty);
    if (p.packsToBuy !== expectedPacks) errors.push(`Purchase ${p.name}: packs ${p.packsToBuy} != expected ${expectedPacks} (shortfall ${p.shortfall}, pack ${p.packQty}).`);
    if (p.extended !== null && p.unitPrice !== null && Math.abs(p.extended - p.packsToBuy * p.unitPrice) > 0.02) errors.push(`Purchase ${p.name}: extended price mismatch.`);
  }
  // duplicate cut unit ids
  const ids = new Set<string>();
  for (const bin of plan.sheetBins) for (const pl of bin.placements) { if (ids.has(pl.itemId)) errors.push(`Duplicate cut unit ${pl.itemId}`); ids.add(pl.itemId); }
  for (const bin of plan.linearBins) for (const c of bin.cuts) { if (ids.has(c.itemId)) errors.push(`Duplicate cut unit ${c.itemId}`); ids.add(c.itemId); }
  lastCounter = {};
  return { ok: errors.length === 0, errors };
}
