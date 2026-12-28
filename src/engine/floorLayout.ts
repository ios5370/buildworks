import { releaseSummary } from './readiness';
/**
 * Master Floor Layout — one deterministic, true-scale, top-down picture of ALL assigned physical
 * materials for a project revision.
 *
 * The layout derives only from the authoritative analysis/BOM. It lays out every used stock copy
 * (boards parallel in rows, sheets flat), separately labels purchased vs shop-stock vs trim/short
 * stock, shows every individual cut piece with its stock/segment/parent part identity, and places
 * unmeasured purchases/hardware in a clearly marked NOT-TO-SCALE strip. Staging-batch assessment
 * uses the measured footprint only. Nothing here mutates allocation or cut geometry.
 */
import type { Analysis, CutBin, InventoryItem, Project, SheetPlacement } from './types';
import { buildBomModel, type BomBin, type BomCutLine, type BomSegment } from './bomView';
import { fingerprintProject } from './fabricationManifest';

export type FloorItemKind = 'sheet' | 'linear' | 'door' | 'package';
export type FloorZoneKind = 'sheets' | 'boards' | 'trim' | 'doors' | 'unscaled';

export interface FloorBoxAllocation { label: string; qty: number }

export interface FloorPiece {
  id: string;
  unitId: string;
  partId: string;
  label: string;
  description: string;
  componentName: string;
  /** local stock coordinates in inches (factory top-left origin) */
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  cutOps: string[];
  status: string;
  supplierCut: boolean;
  solidIds: string[];
  linkMethod: string;
  cutOrder: number;
  dims: string;
}

export interface FloorCutLine {
  id: string;
  kind: BomCutLine['kind'];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
}

export interface FloorItem {
  id: string;
  kind: FloorItemKind;
  zoneId: string;
  source: 'inventory' | 'purchase' | 'owned' | 'stock-item';
  /** True-scale measured footprint in the drawing. False for the unscaled package strip. */
  scaled: boolean;
  /** position in layout inches (world coordinates, y downward) */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  sublabel: string;
  subLabelShort?: string;
  stockId?: string;
  binId?: string;
  purchaseKey?: string;
  itemKey?: string;
  packIndex?: number;
  packCount?: number;
  packQty?: number;
  unit?: string;
  quantity?: number;
  pieces: FloorPiece[];
  cutLines: FloorCutLine[];
  allocations: FloorBoxAllocation[];
  leftoverIn?: number;
  resaw?: { tool: string; kerfIn: number; note: string };
  supplierCut: boolean;
  notes: string[];
}

export interface FloorZone {
  id: string;
  title: string;
  subtitle: string;
  kind: FloorZoneKind;
  source: 'inventory' | 'purchase' | 'owned' | 'stock-item' | 'mixed';
  scaled: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  itemIds: string[];
}

export interface UnusedInventoryLine {
  id: string;
  name: string;
  kind: string;
  remainingQty: number;
  location?: string;
  note: string;
}

export interface StagingAssessment {
  stageWidthIn: number;
  stageDepthIn: number;
  measuredWidthIn: number;
  measuredDepthIn: number;
  measuredAreaSqFt: number;
  stageAreaSqFt: number;
  fits: boolean;
  batchesAtLeast: number;
  message: string;
}

export interface FloorLayout {
  format: 'buildworks-floor-layout';
  version: 1;
  projectId: string;
  projectName: string;
  revisionNumber: number;
  generatedAt: string;
  fingerprint: string;
  units: 'inch';
  oneTrueScale: true;
  maxRowWidthIn: number;
  /** Measured physical staging footprint (excludes the explicitly unscaled strip). */
  measured: { widthIn: number; heightIn: number; areaSqFt: number };
  total: { widthIn: number; heightIn: number };
  zones: FloorZone[];
  items: FloorItem[];
  measuredItems: FloorItem[];
  unscaledItems: FloorItem[];
  counts: { totalItems: number; measuredItems: number; unscaledItems: number; stockCopies: number; purchasedStockCopies: number; shopStockCopies: number; cutPieces: number; packages: number; supplierCutPieces: number; doors: number };
  unusedInventory: UnusedInventoryLine[];
  legend: string[];
  verification: string[];
  readinessNotice?: string;
}

const PIECE_COLORS = ['#d9b37c', '#b9c9a6', '#c8b3d9', '#9ec5d6', '#e0b48f', '#a7c4bc', '#d6c38f', '#c4a6a6'];
function colorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return PIECE_COLORS[h % PIECE_COLORS.length];
}
const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '') || '0';

function cutLineToLocal(bin: BomBin, c: BomCutLine): FloorCutLine | null {
  if (bin.kind === 'sheet') {
    let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
    if (c.id.startsWith('v-')) { x1 = x2 = c.startIn; y1 = 0; y2 = bin.lengthIn; }
    else if (c.id.startsWith('h-')) { y1 = y2 = c.startIn; x1 = 0; x2 = bin.widthIn; }
    else return null;
    return { id: `sheet:${bin.id}:${c.id}`, kind: c.kind, x1, y1, x2, y2, label: c.label };
  }
  // Linear cut lines carry ranges along stock length (x); draw across the board face.
  return { id: `linear:${bin.id}:${c.id}`, kind: c.kind, x1: c.startIn, y1: 0, x2: c.endIn, y2: bin.widthIn, label: c.label };
}

function pieceFromSegment(bin: BomBin, seg: BomSegment, supplierCutParts: Set<string>): FloorPiece {
  const isSheet = bin.kind === 'sheet';
  const x = isSheet ? (seg.xIn ?? 0) : (seg.positionAlongIn ?? 0);
  const y = isSheet ? (seg.yIn ?? 0) : 0;
  const w = isSheet ? seg.widthIn : (seg.lengthIn ?? seg.heightIn);
  const h = isSheet ? seg.heightIn : bin.widthIn;
  return {
    id: seg.unitId, unitId: seg.unitId, partId: seg.partId, label: seg.localLabel, description: seg.description, componentName: seg.componentName,
    x, y, w, h, rotated: !!seg.rotated, cutOps: [...seg.cutOps], status: seg.physicalStatus,
    supplierCut: supplierCutParts.has(seg.partId) || seg.cutOps.some((o) => /outsourc|supplier/i.test(o)),
    solidIds: [...seg.solidIds], linkMethod: seg.linkMethod, cutOrder: seg.cutOrder,
    dims: isSheet ? `${fmt(seg.widthIn, 2)} × ${fmt(seg.heightIn, 2)} in` : `${fmt(seg.lengthIn ?? 0, 2)} in`,
  };
}

function shortName(name: string, max = 46): string {
  return name.length > max ? name.slice(0, max - 1).trimEnd() + '…' : name;
}

function packAllocations(packs: number, packQty: number, supplied: Array<{ label: string; qty: number }>): FloorBoxAllocation[][] {
  const boxes: FloorBoxAllocation[][] = Array.from({ length: packs }, () => []);
  if (packs <= 0) return boxes;
  // Split supplied unit counts into boxes sequentially. The total units may differ from shortfall when
  // shop stock covered part of the line; labels remain allocations of the same purchased line.
  const flat: string[] = [];
  for (const sp of supplied) {
    const n = Math.max(0, Math.round(sp.qty));
    for (let i = 0; i < n; i++) flat.push(sp.label);
  }
  const capacity = Math.max(packs, packs * Math.max(1, packQty));
  // Spread the actual supplied units across the boxes (at most packQty each); if fewer units than
  // box capacity, first boxes get the units and remaining boxes carry "spare / overage".
  let cursor = 0;
  for (let b = 0; b < packs; b++) {
    const end = Math.min(flat.length, cursor + Math.max(1, packQty));
    const slice = flat.slice(cursor, end);
    cursor = end;
    const map = new Map<string, number>();
    for (const l of slice) map.set(l, (map.get(l) ?? 0) + 1);
    for (const [label, qty] of map) boxes[b].push({ label, qty });
    if (b === packs - 1 && flat.length < capacity) {
      boxes[b].push({ label: 'spare / overage units (not tied to a specific cut)', qty: capacity - flat.length });
    }
  }
  return boxes;
}

function parseDoorFootprint(itemKey: string, name: string): { widthIn: number; lengthIn: number; heightIn?: number } | null {
  if (!/door/i.test(itemKey) && !/door/i.test(name)) return null;
  const m = /(\d+)\s*(?:in)?\s*x\s*(\d+)/i.exec(itemKey) ?? /(\d+)\s*(?:in)?\s*x\s*(\d+)/i.exec(name);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  if (!(a >= 12 && a <= 96 && b >= 12 && b <= 120)) return null;
  return { widthIn: Math.min(a, b), lengthIn: Math.max(a, b), heightIn: 1.75 };
}

interface DraftItem extends Omit<FloorItem, 'x' | 'y' | 'zoneId'> { zoneKey: string; }

/** Build the deterministic master floor layout. */
export function buildFloorLayout(project: Project, analysis: Analysis, inventory: InventoryItem[] = [], opts: { maxRowWidthIn?: number } = {}): FloorLayout {
  const maxRowWidthIn = Math.max(144, opts.maxRowWidthIn ?? 600); // 50 ft row width keeps the overview closer to square for large whole-shed jobs; measured items still use one true scale
  const bom = buildBomModel(project, analysis, null);
  const supplierCutParts = new Set(analysis.cutExceptions.partsRequiringOutsource);
  const drafts: DraftItem[] = [];

  // 1. Every used stock copy, split by source/kind. Unused preallocated copies are absent from bom.bins.
  for (const bin of bom.bins) {
    const segments = bin.segments;
    const pieces = segments.map((s) => pieceFromSegment(bin, s, supplierCutParts));
    const cutLines = bin.cutLines.map((c) => cutLineToLocal(bin, c)).filter((x): x is FloorCutLine => !!x);
    const isSheet = bin.kind === 'sheet';
    const trimZone = !isSheet && (bin.lengthIn <= 48 || bin.widthIn <= 1.5);
    const zoneKey = isSheet ? `sheets-${bin.source}` : trimZone ? `trim-${bin.source}` : `boards-${bin.source}`;
    const label = bin.label.replace(/^(Stock|Purchase): /, '');
    const sub = isSheet
      ? `${fmt(bin.widthIn, 3)} × ${fmt(bin.lengthIn, 3)} in sheet · ${fmt(bin.thicknessIn ?? 0, 4)} in ${bin.material}`
      : `${fmt(bin.lengthIn, 2)} in · ${fmt(bin.thicknessIn ?? 0, 3)} × ${fmt(bin.widthIn, 2)} in ${bin.nominal ? `${bin.nominal} ` : ''}${bin.material}`;
    const notes: string[] = [];
    if (isSheet && segments.length === 0) notes.push('No pieces placed on this sheet.');
    drafts.push({
      id: `stock:${bin.id}`, kind: isSheet ? 'sheet' : 'linear', zoneKey, source: bin.source, scaled: true,
      w: isSheet ? bin.widthIn : bin.lengthIn, h: isSheet ? bin.lengthIn : bin.widthIn,
      label, sublabel: sub, subLabelShort: isSheet ? `${fmt(bin.widthIn, 3)}×${fmt(bin.lengthIn, 3)}×${fmt(bin.thicknessIn ?? 0, 3)} in` : `${fmt(bin.lengthIn, 0)} in ${bin.nominal ?? ''} ${fmt(bin.thicknessIn ?? 0, 2)}×${fmt(bin.widthIn, 2)} in`,
      stockId: bin.stockId ?? bin.id, binId: bin.id,
      pieces, cutLines, allocations: [], leftoverIn: bin.leftoverLengthIn, supplierCut: pieces.some((p) => p.supplierCut), notes,
    });
  }

  // 2. Item purchases: measured doors, unmeasured hardware/accessory boxes, and stock/owned hardware.
  const itemReqs = new Map(analysis.inventory.itemRequirements.map((r) => [r.itemKey, r]));
  const purchaseByKey = new Map(analysis.inventory.purchases.filter((p) => p.kind === 'item').map((p) => [p.requestedKey, p]));
  for (const p of analysis.inventory.purchases.filter((x) => x.kind === 'item')) {
    if (p.packsToBuy <= 0) continue;
    const packs = p.packsToBuy;
    const boxesAlloc = packAllocations(packs, p.packQty, p.suppliedParts);
    const door = parseDoorFootprint(p.requestedKey, p.name);
    for (let b = 1; b <= packs; b++) {
      const allocations = boxesAlloc[b - 1] ?? [];
      if (door) {
        drafts.push({
          id: `door:${p.requestedKey}#${b}`, kind: 'door', zoneKey: 'doors-purchase', source: 'purchase', scaled: true,
          w: door.widthIn, h: door.lengthIn, label: `Door / large purchase #${b}`, sublabel: shortName(p.name, 64),
          itemKey: p.requestedKey, purchaseKey: p.requestedKey, packIndex: b, packCount: packs, packQty: p.packQty, unit: p.unit,
          pieces: [], cutLines: [], allocations, supplierCut: false, notes: ['Laid flat in plan for staging only; door is a purchased assembly, not a cut part.'],
        });
      } else {
        drafts.push({
          id: `pkg:${p.requestedKey}#${b}`, kind: 'package', zoneKey: 'unscaled-packages', source: 'purchase', scaled: false,
          w: 18, h: 13, label: `${shortName(p.name, 40)} · pack ${b}/${packs}`, sublabel: `${p.packQty} ${p.unit}${p.packQty === 1 ? '' : 's'}/pack · ${allocations.length ? `${allocations.reduce((s, a) => s + a.qty, 0)} unit allocation(s)` : 'allocation not tied to one cut'}`,
          itemKey: p.requestedKey, purchaseKey: p.requestedKey, packIndex: b, packCount: packs, packQty: p.packQty, unit: p.unit, quantity: p.packQty,
          pieces: [], cutLines: [], allocations, supplierCut: false, notes: ['Package footprint is not measured; icon is in the NOT-TO-SCALE strip. Quantities/allocations are real.'],
        });
      }
    }
  }
  for (const r of analysis.inventory.itemRequirements) {
    if (r.buyQty > 1e-6 || purchaseByKey.has(r.itemKey)) continue;
    const used = r.stockUsed + (r.ownedApplied ?? 0);
    if (used <= 0) continue;
    const source = r.stockUsed > 0 ? 'stock-item' : 'owned';
    const allocations = packAllocations(1, Math.max(1, Math.ceil(used)), r.suppliedParts.map((label) => ({ label, qty: 1 })))[0] ?? [];
    drafts.push({
      id: `pkg-owned:${r.itemKey}`, kind: 'package', zoneKey: 'unscaled-owned', source: 'owned', scaled: false,
      w: 18, h: 13, label: `${shortName(r.name, 40)} · no buy`, sublabel: `${fmt(r.qtyNeeded, 2)} needed · ${fmt(r.stockUsed, 2)} from shop stock${(r.ownedApplied ?? 0) > 0 ? ` + ${fmt(r.ownedApplied ?? 0, 2)} owned` : ''}`,
      itemKey: r.itemKey, packIndex: 1, packCount: 1, packQty: 1, unit: r.unit, quantity: used,
      pieces: [], cutLines: [], allocations, supplierCut: false, notes: ['Already covered by shop stock/owned quantity; no purchase. Icon is unscaled.'],
    });
  }

  // Deterministic order within kinds.
  const kindRank: Record<FloorItemKind, number> = { sheet: 0, linear: 1, door: 2, package: 3 };
  drafts.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || b.w - a.w || a.label.localeCompare(b.label) || a.id.localeCompare(b.id));

  // Zone definitions in drawing order.
  const zoneDefs: Array<{ key: string; id: string; title: string; subtitle: string; kind: FloorZoneKind; source: FloorZone['source']; scaled: boolean }> = [
    { key: 'sheets-inventory', id: 'zone-sheets-inventory', title: 'SHOP STOCK — sheet goods', subtitle: 'Already owned; each sheet drawn once at actual usable size. Unused household sheets are listed separately, not mixed into this picture.', kind: 'sheets', source: 'inventory', scaled: true },
    { key: 'sheets-purchase', id: 'zone-sheets-purchase', title: 'PURCHASED — sheet goods', subtitle: 'Buy list; each physical purchased sheet is its own outline with factory size intact.', kind: 'sheets', source: 'purchase', scaled: true },
    { key: 'boards-inventory', id: 'zone-boards-inventory', title: 'SHOP STOCK — boards', subtitle: 'Boards laid parallel in rows; actual surfaced width shown; factory edges solid, cuts dashed.', kind: 'boards', source: 'inventory', scaled: true },
    { key: 'boards-purchase', id: 'zone-boards-purchase', title: 'PURCHASED — boards', subtitle: 'Each purchased board is one physical copy; quantities are not collapsed into badges.', kind: 'boards', source: 'purchase', scaled: true },
    { key: 'trim-inventory', id: 'zone-trim-inventory', title: 'SHOP STOCK — trim, short & narrow stock', subtitle: 'Trim and narrow stock kept in a separate measured zone. Same true scale as every measured item.', kind: 'trim', source: 'inventory', scaled: true },
    { key: 'trim-purchase', id: 'zone-trim-purchase', title: 'PURCHASED — trim, short & narrow stock', subtitle: 'Separate from framing boards; same true scale.', kind: 'trim', source: 'purchase', scaled: true },
    { key: 'doors-purchase', id: 'zone-doors-purchase', title: 'PURCHASED — doors & large measured assemblies', subtitle: 'Laid flat for staging. These are purchased assemblies, not cut parts.', kind: 'doors', source: 'purchase', scaled: true },
    { key: 'unscaled-packages', id: 'zone-unscaled-packages', title: 'NOT TO SCALE — purchased hardware, connectors, fasteners & accessories', subtitle: 'Icons show actual boxes/packages, quantities and allocations. Footprints are NOT measured and are excluded from staging area arithmetic.', kind: 'unscaled', source: 'purchase', scaled: false },
    { key: 'unscaled-owned', id: 'zone-unscaled-owned', title: 'NOT TO SCALE — hardware already covered by shop stock / owned quantity (no buy)', subtitle: 'No purchase needed. Icons are unscaled; quantities come from the same item requirements.', kind: 'unscaled', source: 'mixed', scaled: false },
  ];

  const padX = 5, padTop = 17, gapX = 6, gapY = 6;
  const zones: FloorZone[] = [];
  const placedItems: FloorItem[] = [];
  let cursorY = 0;
  for (const zd of zoneDefs) {
    const list = drafts.filter((d) => d.zoneKey === zd.key);
    if (list.length === 0) continue;
    const zone: FloorZone = { id: zd.id, title: zd.title, subtitle: zd.subtitle, kind: zd.kind, source: zd.source, scaled: zd.scaled, x: 0, y: cursorY, w: maxRowWidthIn, h: padTop, itemIds: [] };
    let rowX = padX, rowY = cursorY + padTop, rowH = 0;
    for (const d of list) {
      if (rowX > padX && rowX + d.w > maxRowWidthIn - padX + 0.001) { rowX = padX; rowY += rowH + gapY; rowH = 0; }
      const { zoneKey: _zk, ...rest } = d;
      const item: FloorItem = { ...rest, zoneId: zone.id, x: rowX, y: rowY };
      placedItems.push(item);
      zone.itemIds.push(item.id);
      rowX += d.w + gapX;
      rowH = Math.max(rowH, d.h);
    }
    zone.h = (rowY + rowH + 5) - cursorY;
    zones.push(zone);
    cursorY += zone.h + 12;
  }

  const measuredItems = placedItems.filter((i) => i.scaled);
  const unscaledItems = placedItems.filter((i) => !i.scaled);
  const measuredW = measuredItems.length ? Math.max(...measuredItems.map((i) => i.x + i.w)) : 0;
  const measuredH = measuredItems.length ? Math.max(...measuredItems.map((i) => i.y + i.h)) : 0;
  // Make sure every measured zone ends above the unscaled strip (zone cursor order guarantees it).
  const totalW = Math.max(maxRowWidthIn, ...zones.map((z) => z.w));
  const totalH = Math.max(cursorY - 12, ...placedItems.map((i) => i.y + i.h));

  // Unused household inventory (never drawn as assigned material). Uses remaining quantity after allocation.
  const unusedInventory: UnusedInventoryLine[] = [];
  for (const inv of inventory) {
    const rem = analysis.inventory.inventoryRemaining[inv.id] ?? inv.qty;
    if (rem > 1e-6) {
      unusedInventory.push({ id: inv.id, name: inv.name, kind: inv.kind, remainingQty: Math.round(rem * 1000) / 1000, location: inv.location, note: 'Unused household inventory — not reserved, assigned or consumed by this project.' });
    }
  }

  const cutPieces = placedItems.flatMap((i) => i.pieces);
  const counts = {
    totalItems: placedItems.length, measuredItems: measuredItems.length, unscaledItems: unscaledItems.length,
    stockCopies: placedItems.filter((i) => i.kind === 'sheet' || i.kind === 'linear').length,
    purchasedStockCopies: placedItems.filter((i) => (i.kind === 'sheet' || i.kind === 'linear') && i.source === 'purchase').length,
    shopStockCopies: placedItems.filter((i) => (i.kind === 'sheet' || i.kind === 'linear') && i.source === 'inventory').length,
    cutPieces: cutPieces.length, packages: placedItems.filter((i) => i.kind === 'package').length,
    supplierCutPieces: cutPieces.filter((p) => p.supplierCut).length, doors: placedItems.filter((i) => i.kind === 'door').length,
  };

  const legend = [
    'Thick dark outline = physical factory stock / sheet or board boundary (intact).',
    'Dashed red = cut line; pale red band = blade kerf; amber = end trim/squaring allowance; hatched area = unused remainder/offcut.',
    'Solid colored blocks = individual cut pieces labelled P###-n (stock ID + segment ID + parent part name in label/title).',
    'Every measured sheet, board, trim piece and door is drawn at ONE true scale on the same floor. NOTHING in the green-bordered unscaled strip is drawn to scale.',
    'Packages in the unscaled strip are individual boxes/bags/rolls; select one to see its real quantities and allocations.',
  ];
  const verification = [
    'DRAFT — planning view, not a construction approval.',
    'Deterministic layout from the same revision allocation shown in the BOM view, cut list and 3D model; hiding or moving cards on screen never edits cut geometry.',
    `Revision ${project.revisionNumber} · fingerprint ${fingerprintProject(project)} · all assigned physical stock copies included exactly once.`,
  ];
  return {
    format: 'buildworks-floor-layout', version: 1, projectId: project.id, projectName: project.name, revisionNumber: project.revisionNumber,
    generatedAt: new Date().toISOString(), fingerprint: fingerprintProject(project), readinessNotice: releaseSummary(analysis), units: 'inch', oneTrueScale: true, maxRowWidthIn,
    measured: { widthIn: measuredW, heightIn: measuredH, areaSqFt: (measuredW * measuredH) / 144 },
    total: { widthIn: totalW, heightIn: totalH }, zones, items: placedItems, measuredItems, unscaledItems, counts, unusedInventory, legend, verification,
  };
}

/** Estimate whether all MEASURED items fit the user's actual garage/driveway in one staging batch. */
export function assessStaging(layout: FloorLayout, stageWidthIn: number, stageDepthIn: number): StagingAssessment {
  const w = Math.max(1, stageWidthIn), d = Math.max(1, stageDepthIn);
  const mw = layout.measured.widthIn, md = layout.measured.heightIn;
  const fits = mw <= w + 1e-6 && md <= d + 1e-6;
  const area = Math.max(1, (mw * md) / 144), stageArea = (w * d) / 144;
  // Shelf layout uses rows; a conservative lower bound on staging batches accounts for both
  // bounding dimensions and area (while allowing ~85% usable floor after walkways).
  const batchesAtLeast = fits ? 1 : Math.max(Math.ceil(mw / w), Math.ceil(md / d), Math.ceil(area / (stageArea * 0.85)));
  const message = fits
    ? `All measured materials fit inside ${fmt(w / 12, 2)} × ${fmt(d / 12, 2)} ft in one staging batch with the remainder of the floor left for walking/assembly.`
    : `Measured materials span ${fmt(mw / 12, 2)} × ${fmt(md / 12, 2)} ft and use ${fmt(area, 1)} sq ft. Inside ${fmt(w / 12, 2)} × ${fmt(d / 12, 2)} ft you need at least ${batchesAtLeast} staging batch(es) — buy/collect in waves or make more floor available. The one-picture overview above still shows everything.`;
  return { stageWidthIn: w, stageDepthIn: d, measuredWidthIn: mw, measuredDepthIn: md, measuredAreaSqFt: area, stageAreaSqFt: stageArea, fits, batchesAtLeast, message };
}

export interface FloorSvgOptions {
  scalePxPerIn?: number;
  widthPx?: number;
  showTitles?: boolean;
}

/** Pixel dimensions of the standalone floor-layout SVG for the chosen scale (shared by exporter + zoom/minimap UI). */
export function floorLayoutSvgDims(layout: FloorLayout, opts: FloorSvgOptions = {}): { width: number; height: number; scale: number; margin: number; headerH: number; legendH: number; footerH: number } {
  const scale = opts.scalePxPerIn ?? 4.2;
  const margin = 34, headerH = 92, legendH = 86, footerH = 30;
  return {
    width: Math.ceil(margin * 2 + layout.total.widthIn * scale),
    height: Math.ceil(margin + headerH + layout.total.heightIn * scale + legendH + footerH),
    scale, margin, headerH, legendH, footerH,
  };
}

/** Render the exact same floor layout as ONE standalone scalable SVG (master drawing, never paginated). */
export function renderFloorLayoutSvg(layout: FloorLayout, opts: FloorSvgOptions = {}): string {
  const dims = floorLayoutSvgDims(layout, opts);
  const { scale, margin, headerH, legendH, footerH, width: W, height: H } = dims;
  const px = (x: number) => margin + x * scale;
  const py = (y: number) => margin + headerH + y * scale;
  const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, Helvetica, sans-serif" role="img" aria-label="Master floor layout — one true scale picture of all assigned materials" data-format="buildworks-floor-layout" data-revision="${layout.revisionNumber}" data-fingerprint="${esc(layout.fingerprint)}" data-measured-items="${layout.counts.measuredItems}" data-unscaled-items="${layout.counts.unscaledItems}" data-total-items="${layout.counts.totalItems}">`);
  out.push(`<title>BuildWorks master floor layout — ${esc(layout.projectName)} rev ${layout.revisionNumber}</title>`);
  out.push(`<desc>One true-scale top-down drawing of every assigned physical material for revision ${layout.revisionNumber}. Unscaled package strip is explicitly marked. ${esc(layout.readinessNotice ?? "Draft — no fabrication or verified shopping release.")}</desc>`);
  out.push(`<defs>
    <pattern id="ll-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#64748b" stroke-width="1.5" opacity="0.55"/></pattern>
    <pattern id="ll-grid" width="${12 * scale}" height="${12 * scale}" patternUnits="userSpaceOnUse"><path d="M ${12 * scale} 0 L 0 0 0 ${12 * scale}" fill="none" stroke="#e2e8f0" stroke-width="0.6"/></pattern>
  </defs>`);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="${margin}" y="30" font-size="21" font-weight="800" fill="#0f172a">${esc(layout.projectName)} — MASTER FLOOR LAYOUT (all assigned materials)</text>`);
  out.push(`<text x="${margin}" y="50" font-size="12" fill="#475569">Revision ${layout.revisionNumber} · fingerprint ${esc(layout.fingerprint)} · Units: inches · ONE true scale (1 in = ${scale} px) · Measured footprint ${fmt(layout.measured.widthIn / 12, 2)} × ${fmt(layout.measured.heightIn / 12, 2)} ft · DRAFT — not construction-ready; no fabrication release</text>`);
  out.push(`<text x="${margin}" y="68" font-size="11" fill="#475569">${layout.counts.measuredItems} measured item(s) (${layout.counts.shopStockCopies} shop-stock + ${layout.counts.purchasedStockCopies} purchased stock copies, ${layout.counts.doors} door/assembly, ${layout.counts.cutPieces} cut pieces) · ${layout.counts.unscaledItems} unscaled package icon(s) · all active materials included exactly once</text>`);
  out.push(`<rect x="${margin}" y="${margin + headerH}" width="${layout.total.widthIn * scale}" height="${layout.measured.heightIn * scale}" fill="url(#ll-grid)" stroke="#cbd5e1" stroke-width="1"/>`);
  // Zones
  for (const z of layout.zones) {
    out.push(`<g data-zone="${esc(z.id)}" data-zone-kind="${z.kind}" data-scaled="${z.scaled ? '1' : '0'}">`);
    out.push(`<rect x="${px(z.x)}" y="${py(z.y)}" width="${z.w * scale}" height="${z.h * scale}" rx="5" fill="${z.scaled ? '#ffffff' : '#f1f5f9'}" fill-opacity="${z.scaled ? 0.72 : 0.95}" stroke="${z.scaled ? '#94a3b8' : '#166534'}" stroke-width="${z.scaled ? 1.1 : 2}" ${z.scaled ? '' : 'stroke-dasharray="8 5"'}/>`);
    out.push(`<text x="${px(z.x) + 6}" y="${py(z.y) + 13}" font-size="11.5" font-weight="800" fill="${z.scaled ? '#0f172a' : '#166534'}">${esc(z.title)} — ${z.itemIds.length} item(s)</text>`);
    out.push(`<text x="${px(z.x) + 6}" y="${py(z.y) + 25}" font-size="8.8" fill="#475569">${esc(z.subtitle)}</text>`);
    out.push('</g>');
  }
  // Item rendering
  for (const item of layout.items) {
    const ix = px(item.x), iy = py(item.y), iw = item.w * scale, ih = item.h * scale;
    out.push(`<g class="ll-item" data-floor-item="${esc(item.id)}" data-item-kind="${item.kind}" data-item-source="${item.source}" data-scaled="${item.scaled ? '1' : '0'}" data-zone="${esc(item.zoneId)}" ${item.stockId ? `data-floor-stock="${esc(item.stockId)}"` : ''} ${item.itemKey ? `data-hardware-key="${esc(item.itemKey)}"` : ''}>`);
    out.push(`<title>${esc(item.label)} — ${esc(item.sublabel)}${item.stockId ? ` · stockId ${esc(item.stockId)}` : ''}</title>`);
    if (item.kind === 'sheet' || item.kind === 'linear') {
      const isSheet = item.kind === 'sheet';
      // Stock outline; unscaled areas hatched.
      out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="${item.kind === 'sheet' ? '#f4efe4' : '#f4efe4'}" stroke="#0b0f14" stroke-width="2"/>`);
      if (isSheet) out.push(`<rect x="${ix + 1}" y="${iy + 1}" width="${Math.max(0, iw - 2)}" height="${Math.max(0, ih - 2)}" fill="url(#ll-hatch)"/>`);
      else if (item.leftoverIn && item.leftoverIn > 0.01) {
        const lx = ix + (item.w - item.leftoverIn) * scale;
        out.push(`<rect x="${lx}" y="${iy + 1}" width="${Math.max(0, item.leftoverIn * scale - 2)}" height="${Math.max(0, ih - 2)}" fill="url(#ll-hatch)" stroke="#64748b" stroke-width="0.7" stroke-dasharray="3 2"/>`);
      }
      // Cut lines (drawn above pieces)
      for (const cl of item.cutLines) {
        if (cl.kind === 'cut') {
          out.push(`<line data-cut-kind="cut" x1="${ix + cl.x1 * scale}" y1="${iy + cl.y1 * scale}" x2="${ix + cl.x2 * scale}" y2="${iy + cl.y2 * scale}" stroke="#b91c1c" stroke-width="1.2" stroke-dasharray="5 3"/>`);
        } else if (cl.kind === 'kerf' || cl.kind === 'trim') {
          out.push(`<rect data-cut-kind="${cl.kind}" x="${ix + Math.min(cl.x1, cl.x2) * scale}" y="${iy + (cl.kind === 'kerf' ? -2 : 0)}" width="${Math.max(1.2, Math.abs(cl.x2 - cl.x1) * scale)}" height="${cl.kind === 'kerf' ? ih + 4 : ih}" fill="${cl.kind === 'kerf' ? '#b91c1c' : '#f59e0b'}" opacity="0.55"/>`);
        } else if (cl.kind === 'leftover') {
          const lx = ix + Math.min(cl.x1, cl.x2) * scale;
          out.push(`<line data-cut-kind="leftover" x1="${lx}" y1="${iy}" x2="${lx}" y2="${iy + ih}" stroke="#475569" stroke-width="1" stroke-dasharray="4 3"/>`);
        }
      }
      // Pieces
      for (const p of item.pieces) {
        const pxs = ix + p.x * scale, pys = iy + p.y * scale, pws = p.w * scale, phs = p.h * scale;
        out.push(`<g data-floor-unit="${esc(p.unitId)}" data-part-id="${esc(p.partId)}" data-piece-label="${esc(p.label)}" data-link-method="${esc(p.linkMethod)}" data-supplier-cut="${p.supplierCut ? '1' : '0'}">`);
        out.push(`<title>${esc(p.label)} · ${esc(p.description)} · ${esc(p.dims)} · ${p.cutOps.join('+')} · ${esc(p.status)} · source stock ${esc(item.stockId ?? '')} · unit ${esc(p.unitId)}</title>`);
        out.push(`<rect x="${pxs}" y="${pys}" width="${Math.max(0.8, pws)}" height="${Math.max(0.8, phs)}" fill="${colorFor(p.partId)}" fill-opacity="${p.status === 'installed' ? 0.62 : 0.9}" stroke="#111111" stroke-width="${isSheet ? 0.9 : 1.1}"/>`);
        if (p.status === 'short' || p.status === 'damaged') out.push(`<rect x="${pxs}" y="${pys}" width="${Math.max(0.8, pws)}" height="${Math.max(0.8, phs)}" fill="none" stroke="#b91c1c" stroke-width="1.6" stroke-dasharray="2 2"/>`);
        if (isSheet) {
          const centerX = pxs + pws / 2;
          const codeSize = Math.min(13, Math.max(8.5, Math.min(pws / 6.2, phs / 5)));
          if (pws >= 24 && phs >= 13) {
            out.push(`<text x="${centerX}" y="${pys + phs / 2 - (phs > 44 ? 6 : 0)}" text-anchor="middle" font-size="${codeSize.toFixed(1)}" font-weight="800" fill="#111827">${esc(p.label)}</text>`);
            if (phs > 44 && pws > 50) {
              out.push(`<text x="${centerX}" y="${pys + phs / 2 + 8}" text-anchor="middle" font-size="8.8" fill="#1f2937">${esc(p.dims)}</text>`);
              out.push(`<text x="${centerX}" y="${pys + phs / 2 + 20}" text-anchor="middle" font-size="8" fill="#334155">${esc(p.cutOps.join('+'))} · #${p.cutOrder}</text>`);
            }
          }
          if (p.rotated) out.push(`<text x="${pxs + pws - 4}" y="${pys + 10}" text-anchor="end" font-size="7.5" fill="#334155">rot90</text>`);
          if (p.supplierCut) out.push(`<text x="${pxs + 4}" y="${pys + phs - 5}" font-size="7.5" font-weight="700" fill="#7c2d12">SUPPLIER CUT</text>`);
        } else {
          // Boards: keep labels legible without overlapping the narrow strip; small pieces get callout codes above the board.
          const centerX = pxs + pws / 2;
          if (pws >= 30) {
            out.push(`<text x="${centerX}" y="${pys + phs / 2 + 3.2}" text-anchor="middle" font-size="${Math.min(10.5, Math.max(7.5, phs * 0.56)).toFixed(1)}" font-weight="800" fill="#111827">${esc(p.label)}</text>`);
          } else {
            const ly = iy - 15;
            out.push(`<line x1="${centerX}" y1="${ly + 2}" x2="${centerX}" y2="${pys}" stroke="#334155" stroke-width="0.7"/>`);
            out.push(`<text x="${centerX}" y="${ly}" text-anchor="middle" font-size="7.2" font-weight="800" fill="#111827">${esc(p.label)}</text>`);
          }
          if (pws >= 150) out.push(`<text x="${centerX}" y="${pys + phs / 2 + 13}" text-anchor="middle" font-size="7.2" fill="#334155">${esc(p.dims)} · #${p.cutOrder}</text>`);
        }
        out.push('</g>');
      }
      // Stock label + overall dimension. Put it above the stock where possible, otherwise inside top-left.
      const sLabelY = iy - 4;
      out.push(`<text x="${ix}" y="${sLabelY}" font-size="8.8" font-weight="700" fill="#0f172a">${esc(shortName(item.label, 52))} · ${esc(item.subLabelShort ?? item.sublabel)}</text>`);
      // Dimension arrow along bottom/right in px.
      if (isSheet) {
        out.push(`<line x1="${ix}" y1="${iy + ih + 8}" x2="${ix + iw}" y2="${iy + ih + 8}" stroke="#334155" stroke-width="0.8"/><text x="${ix + iw / 2}" y="${iy + ih + 17}" text-anchor="middle" font-size="8" fill="#334155">${fmt(item.w, 3)} in W × ${fmt(item.h, 2)} in L</text>`);
      } else {
        out.push(`<text x="${ix + iw}" y="${iy + ih + 10}" text-anchor="end" font-size="7.5" fill="#334155">${fmt(item.w, 2)} in long${item.leftoverIn !== undefined && item.leftoverIn > 0.01 ? ` · ${fmt(item.leftoverIn, 2)} in remainder` : ''}</text>`);
      }
      out.push(`<rect data-stock-outline="1" x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="none" stroke="#0b0f14" stroke-width="1.5" pointer-events="none"/>`);
    } else if (item.kind === 'door') {
      out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="3" fill="#c9a27e" stroke="#0b0f14" stroke-width="2"/>`);
      out.push(`<rect x="${ix + 7}" y="${iy + 7}" width="${Math.max(2, iw - 14)}" height="${Math.max(2, ih - 14)}" fill="none" stroke="#5b4631" stroke-width="1.2"/>`);
      out.push(`<circle cx="${ix + iw - 14}" cy="${iy + ih / 2}" r="3.2" fill="#334155"/>`);
      out.push(`<text x="${ix + iw / 2}" y="${iy + ih / 2 - 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#111827">DOOR / ASSEMBLY #${item.packIndex ?? 1}</text>`);
      out.push(`<text x="${ix + iw / 2}" y="${iy + ih / 2 + 11}" text-anchor="middle" font-size="8.5" fill="#1f2937">${esc(shortName(item.sublabel, 42))}</text>`);
      out.push(`<text x="${ix + iw / 2}" y="${iy + ih / 2 + 24}" text-anchor="middle" font-size="8" fill="#334155">${fmt(item.w, 1)} × ${fmt(item.h, 1)} in (laid flat) · pack ${item.packIndex}/${item.packCount}</text>`);
      if (item.packIndex === 1) for (const a of item.allocations) out.push(`<text x="${ix + 8}" y="${iy + ih - 10}" font-size="7.2" fill="#334155">${esc(shortName(a.label, 58))} ×${a.qty}</text>`);
      out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="none" stroke="#0b0f14" stroke-width="1.5"/>`);
    } else {
      // Unscaled package icon — deliberately fixed-size, flagged NOT TO SCALE.
      const boxStroke = item.source === 'purchase' ? '#0b0f14' : '#166534';
      out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="4" fill="${item.source === 'purchase' ? '#eef2ff' : '#ecfdf5'}" stroke="${boxStroke}" stroke-width="1.8"/>`);
      out.push(`<line x1="${ix + 6}" y1="${iy + 13}" x2="${ix + 22}" y2="${iy + 13}" stroke="${boxStroke}" stroke-width="1.4"/><line x1="${ix + 6}" y1="${iy + 9}" x2="${ix + 22}" y2="${iy + 9}" stroke="${boxStroke}" stroke-width="1.4"/><line x1="${ix + 14}" y1="${iy + 5}" x2="${ix + 14}" y2="${iy + 17}" stroke="${boxStroke}" stroke-width="1.4"/>`);
      out.push(`<text x="${ix + 27}" y="${iy + 14}" font-size="7.6" font-weight="800" fill="${boxStroke}">${item.source === 'purchase' ? `PACK ${item.packIndex}/${item.packCount}` : item.source === 'owned' ? 'OWNED' : 'STOCK'} · NOT TO SCALE</text>`);
      // word-wrap label to 2 lines
      const maxChars = 34;
      const words = shortName(item.label.replace(/^.*· /, ''), 68).split(' ');
      let l1 = '', l2 = '';
      for (const w of words) { if ((l1 + ' ' + w).trim().length <= maxChars) l1 = (l1 + ' ' + w).trim(); else l2 = (l2 + ' ' + w).trim(); }
      out.push(`<text x="${ix + 6}" y="${iy + 27}" font-size="7.6" font-weight="700" fill="#111827">${esc(l1 || shortName(item.label, maxChars))}</text>`);
      if (l2) out.push(`<text x="${ix + 6}" y="${iy + 36}" font-size="7.4" fill="#111827">${esc(shortName(l2, maxChars + 8))}</text>`);
      out.push(`<text x="${ix + 6}" y="${iy + 47}" font-size="7" fill="#334155">${esc(shortName(item.sublabel, 50))}</text>`);
      if (item.allocations.length) out.push(`<text x="${ix + 6}" y="${iy + 56}" font-size="6.6" fill="#475569">${esc(shortName(item.allocations.map((a) => `${a.label.split('(')[0].trim()} ×${a.qty}`).join(' · '), 64))}</text>`);
      out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="none" stroke="${boxStroke}" stroke-width="1.4" stroke-dasharray="2 2"/>`);
    }
    out.push('</g>');
  }
  // Legend & verification footer below the drawing.
  const ly = margin + headerH + layout.total.heightIn * scale + 12;
  out.push(`<g data-role="legend"><rect x="${margin}" y="${ly}" width="${W - 2 * margin}" height="${legendH - 6}" rx="5" fill="#ffffff" stroke="#cbd5e1"/>`);
  layout.legend.forEach((l, i) => {
    const cx = margin + 10 + (i % 2) * ((W - 2 * margin) / 2), cy = ly + 15 + Math.floor(i / 2) * 15;
    out.push(`<text x="${cx}" y="${cy}" font-size="9.4" fill="#1f2937">• ${esc(l)}</text>`);
  });
  out.push('</g>');
  layout.verification.forEach((v, i) => out.push(`<text x="${margin}" y="${ly + legendH + 4 + i * 12}" font-size="8.8" fill="#475569">${esc(v)}</text>`));
  out.push('</svg>');
  return out.join('\n');
}
