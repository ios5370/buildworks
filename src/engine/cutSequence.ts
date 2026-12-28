/**
 * Round 4: physical sheet cutting order (guillotine plan).
 *
 * The allocator places parts on sheets with a free-rectangle (MaxRects-style) packer. A placement
 * that fits inside the stock rectangle is not automatically producible on a panel saw: every cut
 * before the final trim must run straight across the remaining piece from edge to edge. This module
 * derives a separate physical cut sequence from the actual rectangle geometry:
 *
 *  - full straight "split" cuts that separate groups of parts without crossing any part interior;
 *  - "trim" cuts along a part edge that bring an isolated piece to its finished size;
 *  - kerf bands are removed from the remaining piece on every cut;
 *  - factory edges are only retained where a part actually touches the stock edge;
 *  - when the placement layout is interlocked (not guillotine-cuttable), an alternative arrangement
 *    of the same parts on the same stock is searched and returned when one exists.
 *
 * Placement/cut indices remain the allocator's fabrication order. This plan is independent and is
 * shown separately. It is a geometric saw-feasibility screen, not a machine program: blade width,
 * saw table support, grain direction and operator setup still follow the shop's equipment.
 */
import type { CutBin, GuillotineAlternative, GuillotineCutStep, GuillotinePlan, GuillotineRegion, SheetPlacement } from './types';

const EPS = 1e-5;
const TOL = 1e-4;

function r4(n: number): number { return Math.round(n * 10000) / 10000; }
function region(x: number, y: number, w: number, h: number): GuillotineRegion { return { x: r4(x), y: r4(y), w: r4(w), h: r4(h) }; }
function sameRegion(a: GuillotineRegion, b: GuillotineRegion): boolean {
  return Math.abs(a.x - b.x) < TOL && Math.abs(a.y - b.y) < TOL && Math.abs(a.w - b.w) < TOL && Math.abs(a.h - b.h) < TOL;
}
function fmtDims(r: GuillotineRegion): string { return `${r.w.toFixed(2)} x ${r.h.toFixed(2)} in`; }
function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort(); const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

interface Box { id: string; x: number; y: number; w: number; h: number; }

function factoryEdgesFor(p: Box, stockW: number, stockL: number): string[] {
  const out: string[] = [];
  if (p.x <= EPS) out.push('left edge (x=0)');
  if (p.y <= EPS) out.push('front edge (y=0)');
  if (p.x + p.w >= stockW - EPS) out.push('right edge');
  if (p.y + p.h >= stockL - EPS) out.push('back edge');
  return out;
}

function makeStep(partial: Omit<GuillotineCutStep, 'order'>): GuillotineCutStep {
  return { order: 0, ...partial };
}

/**
 * Trim an isolated piece inside a remaining region to its exact finished rectangle. Each trim cut
 * removes a kerf band and leaves a waste strip on the trimmed side. Returns false when the region
 * cannot yield the piece with the configured kerf.
 */
function addTrimCuts(regionBefore: GuillotineRegion, piece: Box, stockW: number, stockL: number, kerf: number, out: GuillotineCutStep[]): boolean {
  const id = piece.id;
  let cur: GuillotineRegion = { ...regionBefore };
  const steps: GuillotineCutStep[] = [];
  const add = (axis: 'vertical' | 'horizontal', cutStart: number, afterA: GuillotineRegion, afterB: GuillotineRegion | undefined, note: string): void => {
    const a = region(afterA.x, afterA.y, afterA.w, afterA.h);
    const b = afterB && afterB.w > EPS && afterB.h > EPS ? region(afterB.x, afterB.y, afterB.w, afterB.h) : undefined;
    steps.push(makeStep({
      kind: 'trim', axis, cutStartIn: r4(cutStart), kerfIn: r4(kerf),
      regionBefore: { ...cur }, regionAfterA: a, ...(b ? { regionAfterB: b } : {}),
      pieceIdsA: [id], pieceIdsB: [], note,
    }));
  };
  // Left trim (waste strip on the low-x side, kerf immediately before the piece's left edge).
  if (piece.x > cur.x + TOL) {
    const gap = piece.x - cur.x;
    if (gap < kerf - TOL) return false;
    const cutStart = piece.x - kerf;
    const waste = region(cur.x, cur.y, cutStart - cur.x, cur.h);
    const keep = region(piece.x, cur.y, cur.x + cur.w - piece.x, cur.h);
    add('vertical', cutStart, keep, waste, `trim waste from left edge: kerf band x=${cutStart.toFixed(3)}..${piece.x.toFixed(3)} in`);
    cur = keep;
  }
  // Front trim (waste strip on the low-y side).
  if (piece.y > cur.y + TOL) {
    const gap = piece.y - cur.y;
    if (gap < kerf - TOL) return false;
    const cutStart = piece.y - kerf;
    const waste = region(cur.x, cur.y, cur.w, cutStart - cur.y);
    const keep = region(cur.x, piece.y, cur.w, cur.y + cur.h - piece.y);
    add('horizontal', cutStart, keep, waste, `trim waste from front edge: kerf band y=${cutStart.toFixed(3)}..${piece.y.toFixed(3)} in`);
    cur = keep;
  }
  // Right trim (waste strip beyond the piece's right edge).
  const rightGap = (cur.x + cur.w) - (piece.x + piece.w);
  if (rightGap > TOL) {
    if (rightGap < kerf - TOL) return false;
    const cutStart = piece.x + piece.w;
    const keep = region(cur.x, cur.y, cutStart - cur.x, cur.h);
    const waste = region(cutStart + kerf, cur.y, cur.x + cur.w - (cutStart + kerf), cur.h);
    add('vertical', cutStart, keep, waste, `trim piece to width ${piece.w.toFixed(3)} in: kerf band x=${cutStart.toFixed(3)}..${(cutStart + kerf).toFixed(3)} in`);
    cur = keep;
  }
  // Back trim (waste strip beyond the piece's back edge).
  const backGap = (cur.y + cur.h) - (piece.y + piece.h);
  if (backGap > TOL) {
    if (backGap < kerf - TOL) return false;
    const cutStart = piece.y + piece.h;
    const keep = region(cur.x, cur.y, cur.w, cutStart - cur.y);
    const waste = region(cur.x, cutStart + kerf, cur.w, cur.y + cur.h - (cutStart + kerf));
    add('horizontal', cutStart, keep, waste, `trim piece to length ${piece.h.toFixed(3)} in: kerf band y=${cutStart.toFixed(3)}..${(cutStart + kerf).toFixed(3)} in`);
    cur = keep;
  }
  if (Math.abs(cur.x - piece.x) > TOL || Math.abs(cur.y - piece.y) > TOL || Math.abs(cur.w - piece.w) > TOL || Math.abs(cur.h - piece.h) > TOL) return false;
  // Mark the last trim step as the one that isolates the exact finished piece.
  if (steps.length > 0) steps[steps.length - 1].isolates = id;
  // Stock edge note belongs to the caller's factoryEdges map; add a reminder only when the piece is full-size in both axes.
  if (steps.length === 0) return true;
  const factory = factoryEdgesFor(piece, stockW, stockL);
  steps[steps.length - 1].note += factory.length ? `; retains factory ${factory.join(', ')}` : '; no factory edges retained';
  out.push(...steps);
  return true;
}

interface SplitCandidate {
  axis: 'vertical' | 'horizontal';
  cutAt: number;
  low: Box[];
  high: Box[];
}

/** Find all full-length straight cuts across `region` that separate some pieces without crossing a piece interior. */
function firstSplitCandidates(regionBefore: GuillotineRegion, boxes: Box[], kerf: number): SplitCandidate[] {
  const cands: SplitCandidate[] = [];
  const seen = new Set<string>();
  for (const axis of ['vertical', 'horizontal'] as const) {
    const startKey = axis === 'vertical' ? 'x' : 'y';
    const sizeKey = axis === 'vertical' ? 'w' : 'h';
    const regStart = regionBefore[startKey];
    const regEnd = regStart + regionBefore[sizeKey];
    const coords = new Set<number>();
    for (const b of boxes) {
      coords.add(r4(b[startKey] + b[sizeKey])); // low-side edge
      coords.add(r4(b[startKey] - kerf)); // high-side edge minus kerf
    }
    for (const cutAt of [...coords].sort((a, b) => a - b)) {
      if (cutAt < regStart - TOL || cutAt + kerf > regEnd + TOL) continue;
      const low: Box[] = []; const high: Box[] = []; let straddle = false;
      for (const b of boxes) {
        const bStart = b[startKey]; const bEnd = bStart + b[sizeKey];
        if (bEnd <= cutAt + TOL) low.push(b);
        else if (bStart >= cutAt + kerf - TOL) high.push(b);
        else { straddle = true; break; }
      }
      if (straddle || low.length === 0 || high.length === 0) continue;
      // Ensure the resulting sub-regions actually contain every assigned piece and are non-empty.
      const lowStart = regStart, lowEnd = cutAt;
      const highStart = cutAt + kerf, highEnd = regEnd;
      if (lowEnd - lowStart <= TOL || highEnd - highStart <= TOL) continue;
      const lowOk = low.every((b) => b[startKey] >= lowStart - TOL && b[startKey] + b[sizeKey] <= lowEnd + TOL);
      const highOk = high.every((b) => b[startKey] >= highStart - TOL && b[startKey] + b[sizeKey] <= highEnd + TOL);
      if (!lowOk || !highOk) continue;
      const key = `${axis}:${cutAt.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cands.push({ axis, cutAt, low, high });
    }
  }
  // Prefer cuts that split off a small group first (few easy steps early), vertical before horizontal, then low coordinate.
  cands.sort((a, b) => {
    const aSmall = Math.min(a.low.length, a.high.length), bSmall = Math.min(b.low.length, b.high.length);
    if (aSmall !== bSmall) return aSmall - bSmall;
    if (a.axis !== b.axis) return a.axis === 'vertical' ? -1 : 1;
    return a.cutAt - b.cutAt;
  });
  return cands;
}

function solveRegion(regionBefore: GuillotineRegion, boxes: Box[], stockW: number, stockL: number, kerf: number, out: GuillotineCutStep[], depth = 0): boolean {
  if (boxes.length === 0) return true;
  if (boxes.length === 1) return addTrimCuts(regionBefore, boxes[0], stockW, stockL, kerf, out);
  if (depth > 80) return false;
  const cands = firstSplitCandidates(regionBefore, boxes, kerf);
  for (const c of cands) {
    const lowRegion = c.axis === 'vertical'
      ? region(regionBefore.x, regionBefore.y, c.cutAt - regionBefore.x, regionBefore.h)
      : region(regionBefore.x, regionBefore.y, regionBefore.w, c.cutAt - regionBefore.y);
    const highRegion = c.axis === 'vertical'
      ? region(c.cutAt + kerf, regionBefore.y, regionBefore.x + regionBefore.w - (c.cutAt + kerf), regionBefore.h)
      : region(regionBefore.x, c.cutAt + kerf, regionBefore.w, regionBefore.y + regionBefore.h - (c.cutAt + kerf));
    const startLen = out.length;
    const splitStep = makeStep({
      kind: 'split', axis: c.axis, cutStartIn: r4(c.cutAt), kerfIn: r4(kerf),
      regionBefore: { ...regionBefore }, regionAfterA: lowRegion, regionAfterB: highRegion,
      pieceIdsA: c.low.map((b) => b.id), pieceIdsB: c.high.map((b) => b.id),
      note: `${c.axis === 'vertical' ? 'rip' : 'crosscut'} full ${fmtDims(regionBefore)} piece at ${c.axis === 'vertical' ? 'x' : 'y'}=${c.cutAt.toFixed(3)} in (kerf ${kerf.toFixed(3)} in): removes ${c.low.length} piece(s) side ${fmtDims(lowRegion)} and ${c.high.length} piece(s) side ${fmtDims(highRegion)}`,
    });
    if (solveRegion(lowRegion, c.low, stockW, stockL, kerf, out, depth + 1) && solveRegion(highRegion, c.high, stockW, stockL, kerf, out, depth + 1)) {
      out.splice(startLen, 0, splitStep);
      return true;
    }
    out.length = startLen;
  }
  return false;
}

function buildFactoryEdges(boxes: Box[], stockW: number, stockL: number): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const b of boxes) out[b.id] = factoryEdgesFor(b, stockW, stockL);
  return out;
}

/** Pieces that cross every candidate full-length boundary line (the physical blockers of a first cut). */
function findBlockers(boxes: Box[], stockW: number, stockL: number): string[] {
  const blockers = new Set<string>();
  for (const axis of ['vertical', 'horizontal'] as const) {
    const sizeKey = axis === 'vertical' ? 'w' : 'h';
    const extent = axis === 'vertical' ? stockW : stockL;
    const lines = new Set<number>();
    for (const b of boxes) {
      if (b.x > EPS && b.x < stockW - EPS) lines.add(r4(b.x));
      if (b.y > EPS && b.y < stockL - EPS) lines.add(r4(b.y));
      const end = axis === 'vertical' ? b.x + b.w : b.y + b.h;
      if (end > EPS && end < extent - EPS) lines.add(r4(end));
    }
    for (const line of lines) {
      for (const b of boxes) {
        const start = axis === 'vertical' ? b.x : b.y;
        const end = start + b[sizeKey];
        if (line > start + TOL && line < end - TOL) blockers.add(b.id);
      }
    }
  }
  return [...blockers];
}

/**
 * Derive a full-straight-cut sequence for the given placement rectangles on one sheet.
 * The returned plan is pure geometry and does not depend on the allocator.
 */
export function planSheetGuillotine(stock: { widthIn: number; lengthIn: number }, placements: Array<Pick<SheetPlacement, 'itemId' | 'x' | 'y' | 'w' | 'h'>>, kerf: number, source: GuillotinePlan['source'] = 'current-layout'): GuillotinePlan {
  const W = stock.widthIn, L = stock.lengthIn, k = Math.max(0, kerf);
  const boxes: Box[] = placements.map((p, i) => ({ id: p.itemId || `piece-${i + 1}`, x: p.x, y: p.y, w: p.w, h: p.h }));
  const base: GuillotinePlan = {
    feasible: false, source, stockWidthIn: r4(W), stockLengthIn: r4(L), kerfIn: r4(k), cuts: [],
    pieceCount: boxes.length, trimCutCount: 0, splitCutCount: 0, factoryEdges: buildFactoryEdges(boxes, W, L), leftoverRegions: [],
    note: '',
  };
  // Basic geometry sanity: every placement inside the sheet and no two placements overlapping.
  for (const b of boxes) {
    if (b.x < -TOL || b.y < -TOL || b.x + b.w > W + TOL || b.y + b.h > L + TOL || b.w <= 0 || b.h <= 0) {
      return { ...base, reason: `Placement ${b.id} lies outside the ${W.toFixed(2)} x ${L.toFixed(2)} in sheet or has non-positive size.`, blockingPieceIds: [b.id], note: 'Layout is not a valid cutting geometry.' };
    }
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.x < b.x + b.w - TOL && a.x + a.w > b.x + TOL && a.y < b.y + b.h - TOL && a.y + a.h > b.y + TOL) {
      return { ...base, reason: `Pieces ${a.id} and ${b.id} overlap on the sheet.`, blockingPieceIds: [a.id, b.id], note: 'Layout is not a valid cutting geometry.' };
    }
  }
  const full = region(0, 0, W, L);
  const cuts: GuillotineCutStep[] = [];
  const ok = boxes.length === 0 || solveRegion(full, boxes, W, L, k, cuts);
  if (!ok) {
    return {
      ...base,
      reason: 'No full-length straight cut can be made without cutting through a piece (the placement is interlocked / non-guillotine). Re-arrange the pieces or split the layout across sheets before cutting.',
      blockingPieceIds: findBlockers(boxes, W, L),
      note: 'Placement fits on the sheet but is NOT producible by the current full-straight-cut sequence.',
    };
  }
  cuts.forEach((c, i) => { c.order = i + 1; });
  const splits = cuts.filter((c) => c.kind === 'split').length;
  const trims = cuts.filter((c) => c.kind === 'trim').length;
  const leftovers: GuillotineRegion[] = [];
  for (const c of cuts) if (c.kind === 'trim' && c.regionAfterB) leftovers.push(c.regionAfterB);
  return {
    ...base,
    feasible: true,
    cuts,
    splitCutCount: splits,
    trimCutCount: trims,
    leftoverRegions: leftovers,
    note: `${cuts.length} full straight cut(s): ${splits} separating cut(s), ${trims} trim cut(s). Fence positions are measured from the factory left (x=0) and front (y=0) edges; every cut removes a ${k.toFixed(3)} in kerf band. Confirm blade width, support and grain before cutting.`,
  };
}

/**
 * Independent replay of a guillotine plan against the stock and placements. Every cut must apply to
 * one active remaining piece, span it fully, avoid every part interior, consume the stated kerf band
 * and yield exactly the reported sub-regions. At the end every part must be isolated at its exact
 * finished rectangle and every part covered once.
 */
export function verifyGuillotinePlan(stock: { widthIn: number; lengthIn: number }, placements: Array<Pick<SheetPlacement, 'itemId' | 'x' | 'y' | 'w' | 'h'>>, plan: GuillotinePlan): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!plan.feasible) return { ok: false, errors: [plan.reason ?? 'Plan is marked infeasible.'] };
  const boxes = new Map<string, Box>();
  placements.forEach((p, i) => boxes.set(p.itemId || `piece-${i + 1}`, { id: p.itemId || `piece-${i + 1}`, x: p.x, y: p.y, w: p.w, h: p.h }));
  const k = plan.kerfIn;
  interface Active { region: GuillotineRegion; pieceIds: string[]; }
  let active: Active[] = [{ region: region(0, 0, stock.widthIn, stock.lengthIn), pieceIds: [...boxes.keys()] }];
  const seenPieces = new Set<string>();
  for (const step of plan.cuts) {
    const idx = active.findIndex((a) => sameRegion(a.region, step.regionBefore) && sameIds(a.pieceIds, [...step.pieceIdsA, ...step.pieceIdsB]));
    if (idx < 0) { errors.push(`Cut ${step.order}: region ${fmtDims(step.regionBefore)} with pieces [${[...step.pieceIdsA, ...step.pieceIdsB].join(', ')}] is not an active remaining piece.`); continue; }
    const cur = active[idx];
    const reg = cur.region;
    const axis = step.axis;
    const startKey = axis === 'vertical' ? 'x' : 'y';
    const sizeKey = axis === 'vertical' ? 'w' : 'h';
    const bandStart = step.cutStartIn, bandEnd = step.cutStartIn + k;
    if (Math.abs(step.kerfIn - k) > TOL) errors.push(`Cut ${step.order}: kerf ${step.kerfIn} differs from plan kerf ${k}.`);
    if (bandStart < reg[startKey] - TOL || bandEnd > reg[startKey] + reg[sizeKey] + TOL) { errors.push(`Cut ${step.order}: kerf band ${bandStart.toFixed(3)}..${bandEnd.toFixed(3)} is outside the remaining piece ${fmtDims(reg)}.`); continue; }
    const low: GuillotineRegion = axis === 'vertical' ? region(reg.x, reg.y, bandStart - reg.x, reg.h) : region(reg.x, reg.y, reg.w, bandStart - reg.y);
    const high: GuillotineRegion = axis === 'vertical' ? region(bandEnd, reg.y, reg.x + reg.w - bandEnd, reg.h) : region(reg.x, bandEnd, reg.w, reg.y + reg.h - bandEnd);
    const a = step.regionAfterA, b = step.regionAfterB;
    const aIsLow = sameRegion(a, low), aIsHigh = sameRegion(a, high);
    const bIsLow = !!b && sameRegion(b, low), bIsHigh = !!b && sameRegion(b, high);
    let partitionOk = false;
    if (aIsLow && (!b || bIsHigh)) partitionOk = true;
    if (aIsHigh && (!b || bIsLow)) partitionOk = true;
    if (!partitionOk) errors.push(`Cut ${step.order}: reported sub-regions do not partition the remaining piece around the kerf band.`);
    if (step.kind === 'split' && (!step.regionAfterB || step.pieceIdsA.length === 0 || step.pieceIdsB.length === 0)) errors.push(`Cut ${step.order}: split cut needs pieces on both sides.`);
    if (step.kind === 'trim' && step.pieceIdsA.length !== 1) errors.push(`Cut ${step.order}: trim cut must leave exactly one piece on the kept side.`);
    const checkSide = (side: GuillotineRegion | undefined, ids: string[], label: string) => {
      for (const id of ids) {
        const p = boxes.get(id);
        if (!p) { errors.push(`Cut ${step.order}: unknown piece id ${id}.`); continue; }
        if (!side) { errors.push(`Cut ${step.order}: piece ${id} has no ${label} region.`); continue; }
        const inside = p.x >= side.x - TOL && p.y >= side.y - TOL && p.x + p.w <= side.x + side.w + TOL && p.y + p.h <= side.y + side.h + TOL;
        if (!inside) errors.push(`Cut ${step.order}: piece ${id} does not fit inside its ${label} region.`);
        const crosses = axis === 'vertical' ? (p.x < bandEnd - TOL && p.x + p.w > bandStart + TOL) : (p.y < bandEnd - TOL && p.y + p.h > bandStart + TOL);
        if (crosses) errors.push(`Cut ${step.order}: the kerf band cuts through piece ${id}.`);
      }
    };
    checkSide(step.regionAfterA, step.pieceIdsA, 'kept');
    checkSide(step.regionAfterB, step.pieceIdsB, 'other');
    for (const id of cur.pieceIds) {
      if (!step.pieceIdsA.includes(id) && !step.pieceIdsB.includes(id)) errors.push(`Cut ${step.order}: piece ${id} disappears from the remaining piece.`);
      if (step.pieceIdsA.includes(id) && step.pieceIdsB.includes(id)) errors.push(`Cut ${step.order}: piece ${id} is reported on both sides.`);
    }
    // Replace active with the resulting regions that still contain pieces.
    const next: Active[] = [];
    if (step.pieceIdsA.length > 0 && a.w > EPS && a.h > EPS) next.push({ region: a, pieceIds: [...step.pieceIdsA] });
    if (b && step.pieceIdsB.length > 0 && b.w > EPS && b.h > EPS) next.push({ region: b, pieceIds: [...step.pieceIdsB] });
    active.splice(idx, 1, ...next);
    if (step.isolates) seenPieces.add(step.isolates);
  }
  // Final state: every active region must be exactly one piece, and every piece must be covered once.
  const covered = new Set<string>();
  for (const a of active) {
    if (a.pieceIds.length !== 1) { errors.push(`After the last cut, remaining piece ${fmtDims(a.region)} still contains ${a.pieceIds.length} parts (${a.pieceIds.join(', ')}).`); continue; }
    const id = a.pieceIds[0]; const p = boxes.get(id)!;
    covered.add(id);
    const exact = Math.abs(a.region.x - p.x) < TOL && Math.abs(a.region.y - p.y) < TOL && Math.abs(a.region.w - p.w) < TOL && Math.abs(a.region.h - p.h) < TOL;
    if (!exact) errors.push(`Piece ${id} is not isolated at its finished size: remaining ${fmtDims(a.region)} vs piece ${p.w.toFixed(3)} x ${p.h.toFixed(3)} in.`);
  }
  for (const id of boxes.keys()) if (!covered.has(id)) errors.push(`Piece ${id} was not produced by the sequence.`);
  return { ok: errors.length === 0, errors };
}

export interface GuillotinePieceInput {
  itemId: string;
  partId: string;
  label: string;
  componentName: string;
  w: number;
  h: number;
  cutOps: SheetPlacement['cutOps'];
  /** Whether the finished part may be rotated on the sheet (false for grain-locked parts). */
  canRotate?: boolean;
  /** When a no-rip/factory orientation is already feasible, preserve that actual rotation during repair. */
  fixedRotation?: boolean;
}

interface FreeRect { x: number; y: number; w: number; h: number; }

/**
 * Search for an alternative arrangement of the same parts on the same stock that IS guillotine-cuttable.
 * Uses a recursive free-rectangle split packer, so every produced layout is slicing by construction;
 * the result is then replayed through planSheetGuillotine + verifyGuillotinePlan before returning.
 */
export function findGuillotineArrangement(stock: { widthIn: number; lengthIn: number }, pieces: GuillotinePieceInput[], kerf: number, opts?: { nodeLimit?: number }): { placements: SheetPlacement[]; plan: GuillotinePlan } | null {
  const W = stock.widthIn, L = stock.lengthIn, k = Math.max(0, kerf);
  const nodeLimit = opts?.nodeLimit ?? 40000;
  const order = pieces.map((p, i) => ({ p, i }));
  order.sort((a, b) => (b.p.w * b.p.h) - (a.p.w * a.p.h) || (b.p.w - a.p.w) || (b.p.h - a.p.h) || a.i - b.i);
  const sorted = order.map((o) => o.p);
  const orientationsFor = (piece: GuillotinePieceInput): Array<{ w:number; h:number; rotated:boolean }> => {
    if (piece.fixedRotation === true) return [{w:piece.h,h:piece.w,rotated:true}];
    const ans=[{w:piece.w,h:piece.h,rotated:false}];
    if(piece.fixedRotation!==false && piece.canRotate!==false && Math.abs(piece.w-piece.h)>TOL) ans.push({w:piece.h,h:piece.w,rotated:true});
    return ans;
  };
  let nodes = 0;
  const eff = (w: number, h: number): { w: number; h: number } => ({ w: w + (w < W - 1e-4 ? k : 0), h: h + (h < L - 1e-4 ? k : 0) });
  const fits = (r: FreeRect, w: number, h: number): boolean => { const e = eff(w, h); return e.w <= r.w + TOL && e.h <= r.h + TOL; };

  interface Placed { piece: GuillotinePieceInput; x: number; y: number; w: number; h: number; rotated: boolean; }

  function search(index: number, free: FreeRect[], placed: Placed[]): Placed[] | null {
    if (index >= sorted.length) return placed;
    if (++nodes > nodeLimit) return null;
    const piece = sorted[index];
    // Try free rectangles in a stable order (lowest y then x, then smallest area).
    const rects = free.map((r, idx) => ({ r, idx })).sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x || (a.r.w * a.r.h) - (b.r.w * b.r.h));
    const orientations=orientationsFor(piece);
    for (const { r, idx } of rects) {
      for (const o of orientations) {
        if (!fits(r, o.w, o.h)) continue;
        const e = eff(o.w, o.h);
        const remaining = free.filter((_, i) => i !== idx);
        // Two guillotine split orders for the unused part of this free rectangle.
        const splitVariants: FreeRect[][] = [];
        const rightA: FreeRect = { x: r.x + e.w, y: r.y, w: r.w - e.w, h: r.h };
        const bottomA: FreeRect = { x: r.x, y: r.y + e.h, w: e.w, h: r.h - e.h };
        splitVariants.push([rightA, bottomA]);
        const bottomB: FreeRect = { x: r.x, y: r.y + e.h, w: r.w, h: r.h - e.h };
        const rightB: FreeRect = { x: r.x + e.w, y: r.y, w: r.w - e.w, h: e.h };
        splitVariants.push([bottomB, rightB]);
        for (const children of splitVariants) {
          const nextFree = [...remaining, ...children.filter((c) => c.w > 0.01 && c.h > 0.01)];
          // Quick prune: every remaining piece must still fit some free rectangle in at least one allowed orientation.
          let possible = true;
          for (let j = index + 1; j < sorted.length && possible; j++) {
            const q = sorted[j];
            const ors=orientationsFor(q);
            if (!nextFree.some((fr) => ors.some(({w,h}) => fits(fr, w, h)))) possible = false;
          }
          if (!possible) continue;
          const res = search(index + 1, nextFree, [...placed, { piece, x: r.x, y: r.y, w: o.w, h: o.h, rotated: o.rotated }]);
          if (res) return res;
          if (nodes > nodeLimit) return null;
        }
      }
    }
    return null;
  }

  const found = search(0, [{ x: 0, y: 0, w: W, h: L }], []);
  if (!found) return null;
  const placements: SheetPlacement[] = found.map((f) => ({
    itemId: f.piece.itemId, partId: f.piece.partId, label: f.piece.label, componentName: f.piece.componentName,
    x: r4(f.x), y: r4(f.y), w: r4(f.w), h: r4(f.h), rotated: f.rotated, cutOps: f.piece.cutOps,
  }));
  const plan = planSheetGuillotine(stock, placements, k, 'alternative-layout');
  if (!plan.feasible) return null;
  const check = verifyGuillotinePlan(stock, placements, plan);
  if (!check.ok) return null;
  return { placements, plan };
}

type CutPlanPart = { id: string; canRotate?: boolean; grain?: string; stock?: {strengthAxis?: string} };
type RepackPolicy = { preserveNoRip?: boolean; canMove?: (piece:SheetPlacement, from:CutBin, to:CutBin)=>boolean };
function pieceInput(bin:CutBin,p:SheetPlacement,parts:CutPlanPart[],policy:RepackPolicy):GuillotinePieceInput{
  const part=parts.find(x=>x.id===p.partId);
  const allowRotate=part ? part.canRotate!==false && part.grain!=='length' && part.grain!=='width' && part.stock?.strengthAxis!=='length' && part.stock?.strengthAxis!=='width' : true;
  return { itemId:p.itemId,partId:p.partId,label:p.label,componentName:p.componentName,w:p.rotated?p.h:p.w,h:p.rotated?p.w:p.h,cutOps:p.cutOps,
    canRotate:allowRotate,fixedRotation:policy.preserveNoRip && Math.abs(p.w-bin.width)<=TOL ? p.rotated : undefined};
}
/** Exact physical/profile identity for a repack across stock. Differently
 * certified stock may both fit geometrically, but swapping a cut between
 * them without a full qualification check is not allowed. */
function equivalentStock(a:CutBin,b:CutBin):boolean{
  return Math.abs(a.width-b.width)<=TOL && Math.abs(a.length-b.length)<=TOL && Math.abs(Number(a.thickness??0)-Number(b.thickness??0))<=TOL
    && ['material','grade','treatment','exposure','species','strengthAxis'].every(k=>String(a[k as keyof CutBin]??'').trim().toLowerCase()===String(b[k as keyof CutBin]??'').trim().toLowerCase());
}
/** Round 6: move one placement from a blocked sheet to another compatible sheet copy, re-packing both guillotine-cuttable. */
function reallocateBlockedSheets(sheetBins: CutBin[], parts: CutPlanPart[], kerf: number, policy: RepackPolicy): void {
  const piecesFor = (bin: CutBin, subset?: SheetPlacement[]): GuillotinePieceInput[] => (subset ?? bin.placements).map(p=>pieceInput(bin,p,parts,policy));
  const recompute = (bin: CutBin) => { bin.usedArea = bin.placements.reduce((sum, p) => sum + p.w * p.h, 0); bin.yieldPct = bin.totalArea > 0 ? (bin.usedArea / bin.totalArea) * 100 : 0; };
  let movedAny = false;
  for (const src of sheetBins) {
    if (src.kind !== 'sheet' || !src.cutPlan || src.cutPlan.feasible) continue;
    const srcBeforeIds = src.placements.map((p) => p.itemId);
    const candidates = sheetBins.filter((t) => t !== src && t.kind === 'sheet' && t.cutPlan?.feasible && equivalentStock(t,src) && t.placements.length > 0)
      .sort((a, b) => (a.usedArea / a.totalArea) - (b.usedArea / b.totalArea));
    let assigned = false;
    // Try smallest pieces first (least disruptive to the target sheet), then original order.
    const indices = src.placements.map((_, i) => i).sort((a, b) => (src.placements[a].w * src.placements[a].h) - (src.placements[b].w * src.placements[b].h));
    for (const idx of indices) {
      const moving = src.placements[idx];
      const remaining = src.placements.filter((_, i) => i !== idx);
      if (remaining.length === 0) continue;
      const stock = { widthIn: src.width, lengthIn: src.length };
      const remPieces = piecesFor(src, remaining);
      const remAlt = findGuillotineArrangement(stock, remPieces, kerf);
      if (!remAlt) continue;
      for (const dst of candidates) {
        if(policy.canMove && !policy.canMove(moving,src,dst)) continue;
        const combinedPieces = [...piecesFor(dst), ...piecesFor(src, [moving])];
        if (combinedPieces.reduce((sum, p) => sum + p.w * p.h, 0) > dst.width * dst.length * 0.985) continue;
        const dstStock = { widthIn: dst.width, lengthIn: dst.length };
        const dstAlt = findGuillotineArrangement(dstStock, combinedPieces, kerf);
        if (!dstAlt) continue;
        const fromBeforePlacements = src.placements.length, toBeforePlacements = dst.placements.length;
        const record = { movedItemId: moving.itemId, movedPartId: moving.partId, movedLabel: moving.label, fromBinId: src.id, toBinId: dst.id, fromStockId: src.stockId, toStockId: dst.stockId, fromBeforePlacements, fromAfterPlacements: remaining.length, toBeforePlacements, toAfterPlacements: combinedPieces.length, note: `Cross-sheet reassignment: moved "${moving.label}" (${moving.partId}) from sheet ${src.id} / ${src.stockId ?? ''} to ${dst.id} / ${dst.stockId ?? ''}; both sheets re-packed and verified guillotine-cuttable by full straight cuts. Equivalent actual dimensions, material and declared stock qualification; purchase count unchanged unless a previously emptied sheet was removed (not done here).` };
        src.placements = remAlt.placements; src.cutPlan = { ...remAlt.plan, source: 'alternative-layout', crossSheet: record, note: record.note + ' Source sheet now has ' + remaining.length + ' piece(s). ' + remAlt.plan.note };
        dst.placements = dstAlt.placements; dst.cutPlan = { ...(dst.cutPlan as any), ...dstAlt.plan, source: 'alternative-layout', crossSheet: { ...record, note: record.note + ` Target sheet now has ${combinedPieces.length} piece(s).` }, note: record.note + ` Target sheet now has ${combinedPieces.length} piece(s). ` + dstAlt.plan.note };
        recompute(src); recompute(dst);
        movedAny = true; assigned = true; break;
      }
      if (assigned) break;
    }
    void srcBeforeIds;
  }
  void movedAny;
}

/** Attach cutPlan/cutAlternative to every sheet bin in a computed inventory plan (mutates nothing else). */
export function attachSheetCutPlans(sheetBins: CutBin[], parts: CutPlanPart[], kerf: number, policy: RepackPolicy = {}): void {
  for (const bin of sheetBins) {
    if (bin.kind !== 'sheet') continue;
    const stock = { widthIn: bin.width, lengthIn: bin.length };
    const plan = planSheetGuillotine(stock, bin.placements, kerf, 'current-layout');
    bin.cutPlan = plan;
    delete bin.cutAlternative;
    if (!plan.feasible && bin.placements.length > 1) {
      const pieces = bin.placements.map(p=>pieceInput(bin,p,parts,policy));
      const alt = findGuillotineArrangement(stock, pieces, kerf);
      if (alt) {
        // Adopt the guillotine-cuttable arrangement for this same stock copy. Counts, parts and stock
        // identity are unchanged; only x/y/rotation positions on the sheet move so the layout can
        // actually be produced by full straight cuts. The plan records that it was re-arranged.
        bin.placements = alt.placements;
        bin.cutPlan = {
          ...alt.plan,
          note: `Allocator placement was interlocked (not producible by full straight cuts); re-arranged to the same ${pieces.length} pieces on the same ${bin.width.toFixed(2)} x ${bin.length.toFixed(2)} in stock, respecting grain-locked orientation. ${alt.plan.note}`,
        };
      }
    }
  }
  // Round 6: resolve sheets that remain blocked by moving one piece to another compatible sheet copy.
  reallocateBlockedSheets(sheetBins, parts, kerf, policy);
}

export type { GuillotineAlternative, GuillotinePlan };
