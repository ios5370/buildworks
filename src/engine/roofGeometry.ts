/**
 * Round 5 — authoritative gable-roof joint geometry.
 *
 * One set of planes/edges produces the installed solids, the section/profile diagrams, the
 * stock-local rafter cuts, the BOM blank length and the manifest evidence used by the standalone
 * auditor. Rafters are finished planar profiles extruded through their actual 1.5 in width:
 *   - plumb cut at the ridge board face (left/right rafters terminate on opposite board faces);
 *   - plumb or square tail cut at the eave;
 *   - optional birdsmouth seat/heel notch on the wall top plate (derived, not invented on every detail);
 *   - roof sheathing and covering start at the ridge gap plane and sit on the rafter top plane;
 *   - gable sheathing is a pentagon following the roof underside plane;
 *   - side-wall sheathing top edge is fitted to the rafter underside outside the plate so it no longer
 *     pokes past the sloped roof interface.
 *
 * Sign/datum conventions (component-local coordinates, inches):
 *   x = across the ridge (ridge centerline at x=0, +x to the right / east)
 *   y = up from the floor datum (floorTop/0; wallTop is top of the double top plate)
 *   z = along the ridge (front at -D/2, back at +D/2)
 *   support line = outer face of each side wall frame at x = ±S/2, S = frameW
 *   roof reference plane = top edge/top face of the rafters; for a birdsmouth rafter the bottom
 *     edge crosses the seat plane at the inner bearing edge, so the tail bottom dips below wallTop
 *     outside the plate; the side-wall sheathing top is cut to that underside.
 */
import polygonClipping from 'polygon-clipping';
import { RAFTER_SECTIONS, nominalSection, sheetSpec, buildDefaultCatalog } from './catalog';

export type Pt = [number, number];

const EPS = 1e-6;

export function polyArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
export function polyCentroid(poly: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length]; const f = p[0] * q[1] - q[0] * p[1]; a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-12) return [poly[0]?.[0] ?? 0, poly[0]?.[1] ?? 0];
  return [cx / (3 * a), cy / (3 * a)];
}
export function ensureCCW(poly: Pt[]): Pt[] { return polyArea(poly) < 0 ? [...poly].reverse() : [...poly]; }
export function polyBBox(poly: Pt[]): { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number; cx: number; cy: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
function closeRing(poly: Pt[]): Pt[] { if (poly.length === 0) return []; const out = poly.map((p) => [p[0], p[1]] as Pt); const f = out[0], l = out[out.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) > 1e-9) out.push([f[0], f[1]]); return out; }
function openRing(ring: number[][]): Pt[] { const out = ring.map((p) => [Number(p[0]), Number(p[1])] as Pt); if (out.length > 1) { const f = out[0], l = out[out.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) out.pop(); } return out; }
function ringAreaClosed(ring: number[][]): number { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; }
function multiPolyArea(mp: any): number {
  let total = 0;
  for (const poly of mp ?? []) { if (!Array.isArray(poly) || !poly.length) continue; total += Math.abs(ringAreaClosed(poly[0])); for (let h = 1; h < poly.length; h++) total -= Math.abs(ringAreaClosed(poly[h])); }
  return Math.max(0, total);
}
/** Exact intersection area of two simple polygons in the same plane (polygon-clipping, MIT). */
export function intersectionArea(a: Pt[], b: Pt[]): number {
  if (a.length < 3 || b.length < 3) return 0;
  try { return multiPolyArea(polygonClipping.intersection([closeRing(a)] as any, [closeRing(b)] as any)); } catch { return NaN; }
}
export function xorArea(a: Pt[], b: Pt[]): number {
  if (a.length < 3 || b.length < 3) return NaN;
  try { return multiPolyArea(polygonClipping.xor([closeRing(a)] as any, [closeRing(b)] as any)); } catch { return NaN; }
}
/** Subtract a waste polygon from a stock polygon. Returns the largest outer ring plus whether the result is a single valid region. */
export function differencePolygon(subject: Pt[], clip: Pt[]): { polygon: Pt[] | null; multi: boolean; error?: string } {
  if (!clip.length || Math.abs(polyArea(clip)) < 1e-10) return { polygon: subject, multi: false };
  try {
    const res = polygonClipping.difference([closeRing(subject)] as any, [closeRing(clip)] as any) as any;
    const polys = (res ?? []).filter((p: any) => Array.isArray(p) && p.length);
    if (!polys.length) return { polygon: null, multi: false, error: 'Cut removed the whole piece.' };
    if (polys.length > 1) {
      // Choose the largest positive ring; multiple pieces means the cut split the piece (reported).
      let best: any = null, bestA = -1;
      for (const p of polys) { const a = Math.abs(ringAreaClosed(p[0])); if (a > bestA) { best = p; bestA = a; } }
      return { polygon: best ? openRing(best[0]) : null, multi: true };
    }
    if (polys[0].length > 1) return { polygon: openRing(polys[0][0]), multi: false, error: 'Cut left an internal void/hole in the stock profile.' };
    return { polygon: openRing(polys[0][0]), multi: false };
  } catch (e) {
    return { polygon: null, multi: false, error: `Polygon boolean failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export type RoofAssemblyMethod = 'ridge-board' | 'structural-ridge-beam' | 'rafter-pair-direct' | 'beam-supported' | 'engineered-truss';
export type RafterSeatDetail = 'birdsmouth' | 'unnotched';
export type TailCutType = 'plumb' | 'square';
export type RoofSeamSupport = 'regular' | 'align-seams';

export interface RoofGeometryInput {
  W: number; D: number; frameW: number; frameD: number;
  floorTop: number; wallTop: number;
  pitchPer12: number; // rise per 12 run (e.g. 4.5)
  rafterNominal: string; rafterDepthIn: number; rafterThicknessIn: number;
  ridgeNominal: string; ridgeDepthIn: number; ridgeThicknessIn: number;
  sheathingThicknessIn: number; sideOverhangIn: number; roofDeckDepthIn: number; rafterSpacingIn: number;
  roofAssembly?: RoofAssemblyMethod;
  rafterSeat?: RafterSeatDetail;
  tailCut?: TailCutType;
  plateWidthIn?: number; maxNotchFraction?: number; minBearingIn?: number;
  ridgeGapIn?: number; sheathingCoverThicknessIn?: number;
  sawKerfIn?: number; trimAllowanceIn?: number;
  /** Round 6: panel span/overhang semantics. requestedEndOverhangIn is the user's requested per-gable projection. */
  requestedEndOverhangIn?: number; roofPanelWidthIn?: number; roofPanelGapIn?: number;
  /** Explicit redesign: framing stations move to support full-width panel seams. */
  roofSeamSupport?: RoofSeamSupport;
}

export interface RoofDeckOption {
  id: string; label: string; nStrips: number; panelsTotal: number; spanIn: number; projectionPerEndIn: number; deltaPerEndIn: number;
  exact: boolean; addedPanels: number; removedPanels: number; sheetCostDeltaEstimate: number | null; cutNote: string; toolingNote: string;
  constraintNote: string; requiresExplicitAcceptance: boolean; available: boolean; recommended?: boolean;
}
export interface RoofDeckModel {
  panelWidthIn: number; gapIn: number; nStrips: number; panelsTotal: number; wallDepthIn: number; requestedPerEndIn: number; targetDepthIn: number;
  actualRoofDepthIn: number; achievedPerEndIn: number; extraBeyondTargetPerEndIn: number; deltaPerEndIn: number; spanEquation: string;
  panelCentersZIn: number[]; seamPositionsZIn: number[]; seamSupport: RoofSeamSupport;
  /** Actual centers supporting both panel edges; null means a reviewed support is still required. */
  seamBacking: Array<{ seamZIn: number; nearestRafterZIn: number; offsetIn: number; allowedOffsetIn: number; supportedByRafter: boolean }>;
  panelMaterialAreaSqIn: number; coveredPlanAreaSqIn: number; seamGapAreaSqIn: number;
  options: RoofDeckOption[];
}
export interface RoofReadiness {
  ready: boolean; geometricStatus: RoofModel['joint']['status'];
  blocks: Array<{ code: string; message: string }>;
  note: string;
}

export interface StockCutLine {
  id: string; label: string; p1: Pt; p2: Pt;
  angleFromGrainDeg: number;
  angleFromSquareDeg: number;
  bladeBevelDeg: number;
  tool: string;
  through: boolean;
  fieldMeasure?: string;
}
export interface StockCutOp {
  order: number;
  id: string;
  kind: 'ridge-plumb' | 'tail-plumb' | 'tail-square' | 'birdsmouth-notch';
  label: string;
  wastePolygon: Pt[];
  cutLines: StockCutLine[];
  angleFromSquareDeg: number;
  angleFromGrainDeg: number;
  bladeBevelDeg: number;
  includedAngleDeg?: number;
  tool: string;
  throughCut: boolean;
  kerfIn: number;
  removedAreaSqIn: number;
  note: string;
  fieldMeasure?: string;
}
export interface StationPoint { id: string; label: string; uIn: number; vIn: number; note: string }
export interface RafterFabrication {
  handedness: 'left' | 'right';
  stockProfile: Pt[];
  blank: { polygon: Pt[]; lengthIn: number; depthIn: number; thicknessIn: number };
  cuts: StockCutOp[];
  longPoint: { uIn: number; vIn: number; label: string };
  shortPoint: { uIn: number; vIn: number; label: string };
  stations: StationPoint[];
  referenceEdgeNote: string;
  retainedSideNote: string;
  sawKerfIn: number;
  stockAllowanceIn: number;
  fieldMeasureNotes: string[];
  toolCaveats: string[];
  reconstruction: { polygon: Pt[]; matches: boolean; xorAreaSqIn: number; error?: string };
}

export interface RoofCheck { code: string; severity: 'error' | 'warning' | 'info' | 'pass'; category: 'geometry' | 'structural' | 'code' | 'tools'; title: string; message: string; data?: Record<string, string | number | boolean | null> }

export interface RoofModel {
  assembly: RoofAssemblyMethod;
  assemblySupported: boolean;
  assemblyMessage: string;
  pitchRisePerRun: number;
  angleDeg: number;
  pitchRatio: number;
  roofDeckDepthIn: number;
  buildingDepthIn: number;
  datums: {
    supportSpanIn: number; supportLineLeftX: number; supportLineRightX: number; ridgeCenterX: number;
    wallTopY: number; floorTopY: number; plateWidthIn: number; plateOuterFaceX: number;
    roofReferencePlane: string; roofReferencePlaneDescription: string;
    rafterTopPlaneApexY: number; eaveOuterXIn: number; eaveOverhangFromWallSheathingIn: number;
  };
  rafter: {
    nominal: string; depthIn: number; thicknessIn: number; verticalDepthIn: number; plumbFaceLengthIn: number;
    horizontalSpanIn: number; slopeReferenceLengthIn: number; stationDifferenceIn: number;
    count: number; positionsZIn: number[]; spacingIn: number;
  };
  ridge: {
    nominal: string; thicknessIn: number; depthIn: number; topY: number; bottomY: number; faceXIn: number; lengthIn: number;
    contactDepthIn: number; requiredFaceDepthIn: number; faceDeficitIn: number; contactRatio: number;
  };
  seat: {
    detail: RafterSeatDetail; plateWidthIn: number; bearingWidthIn: number; requiredBearingIn: number; bearingOk: boolean;
    notchDepthPerpIn: number; notchDepthVerticalIn: number; notchFraction: number; maxNotchFraction: number; notchOk: boolean;
    heelHeightVerticalIn: number; notchAreaSqIn: number; seatPlaneY: number;
  };
  sheathing: {
    thicknessIn: number; ridgeGapIn: number; left: { polygon: Pt[]; slopeLengthIn: number; areaSqIn: number };
    right: { polygon: Pt[]; slopeLengthIn: number; areaSqIn: number };
    eavePlumbCutXIn: number; ridgePlumbCutXIn: number; slopeLengthIn: number;
  };
  covering: { thicknessIn: number; left: { polygon: Pt[] }; right: { polygon: Pt[] } };
  gable: { polygon: Pt[]; heightIn: number; blankWidthIn: number; blankHeightIn: number; areaSqIn: number };
  sideWallSheathing: { left: Pt[]; right: Pt[]; topTrimNote: string };
  /** Installed rafter polygons in component-local XY (same finished shapes as the extruded solids). */
  installed: { left: Pt[]; right: Pt[] };
  rafterFabrication: { left: RafterFabrication; right: RafterFabrication };
  ridgePolygon: Pt[];
  joint: {
    rafterRafterGapIn: number;
    leftContactDepthIn: number; rightContactDepthIn: number; requiredContactDepthIn: number; contactRatio: number;
    rafterRidgeOverlapAreaLeftSqIn: number; rafterRidgeOverlapAreaRightSqIn: number;
    rafterRafterOverlapAreaSqIn: number; rafterSheathingOverlapAreaLeftSqIn: number; rafterSheathingOverlapAreaRightSqIn: number;
    sheathingSheathingOverlapAreaSqIn: number; gableSheathingOverlapAreaSqIn: number; wallSheathingRafterOverlapAreaSqIn: number;
    rafterPlateOverlapAreaSqIn: number; plateBearingWidthIn: number;
    status: 'verified' | 'verified-with-warning' | 'unsupported' | 'failed';
    signedGaps: Array<{ interface: string; signedGapIn: number; note: string }>;
  };
  metrics: {
    ridgeApexTopY: number; totalRiseAboveWallTopIn: number; eaveTopY: number; eaveBottomY: number;
    rafterBlankLengthIn: number; rafterQty: number; roofAreaSqFt: number; sheathingSlopeLengthIn: number;
    ridgeLengthIn: number; gableHeightIn: number; totalRidgeTopY: number;
  };
  /** Round 6: explicit panel/overhang accounting and exact-span alternatives. */
  deck: RoofDeckModel;
  /** Round 6: build readiness is separate from the geometric joint result. */
  readiness: RoofReadiness;
  checks: RoofCheck[];
}

function angleMetrics(p1: Pt, p2: Pt): { fromGrain: number; fromSquare: number; dirDeg: number } {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
  const fromGrain = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
  return { fromGrain, fromSquare: 90 - fromGrain, dirDeg: Math.atan2(dy, dx) * 180 / Math.PI };
}

/** Build the stock-local cut plan and finished profile for one rafter handedness from installed key points. */
function buildRafterFabrication(args: {
  side: 'left' | 'right';
  installedPoly: Pt[];
  toStock: (p: Pt) => Pt;
  world: { ridgeTop: Pt; ridgeBottom: Pt; tailTop: Pt; tailBottom: Pt; seatInner?: Pt; seatOuter?: Pt; heelBottom?: Pt };
  rafterDepthIn: number; rafterThicknessIn: number; kerfIn: number; trimAllowanceIn: number;
  tailCut: TailCutType; seatDetail: RafterSeatDetail; pitchDeg: number; nominal: string;
  eaveX: number; ridgeFaceX: number; wallTop: number; bearingWidthIn: number; plateWidthIn: number;
}): RafterFabrication {
  const { side, installedPoly, toStock, world, rafterDepthIn: D, rafterThicknessIn, kerfIn, trimAllowanceIn } = args;
  const tanA = Math.tan(args.pitchDeg * Math.PI / 180);
  const snap = (p: Pt): Pt => { const sx = Math.round(p[0] * 1e8) / 1e8, sy = Math.round(p[1] * 1e8) / 1e8; return [Math.abs(sx) < 1e-7 ? 0 : sx, Math.abs(sy) < 1e-7 ? 0 : Math.abs(sy - D) < 1e-7 ? D : sy]; };
  const stockProfile = ensureCCW(installedPoly.map((p) => snap(toStock(p))));
  const st = {
    ridgeTop: snap(toStock(world.ridgeTop)), ridgeBottom: snap(toStock(world.ridgeBottom)), tailTop: snap(toStock(world.tailTop)), tailBottom: snap(toStock(world.tailBottom)),
    seatInner: world.seatInner ? snap(toStock(world.seatInner)) : undefined, seatOuter: world.seatOuter ? snap(toStock(world.seatOuter)) : undefined, heelBottom: world.heelBottom ? snap(toStock(world.heelBottom)) : undefined,
  };
  const uTopTail = st.tailTop[0];
  const L = args.tailCut === 'plumb' ? uTopTail + D * tanA : uTopTail;
  const blankPoly = ensureCCW([[0, 0], [L, 0], [L, D], [0, D]]);
  const cuts: StockCutOp[] = [];
  const pushOp = (op: Omit<StockCutOp, 'order' | 'removedAreaSqIn'>): void => {
    cuts.push({ ...op, order: cuts.length + 1, removedAreaSqIn: Math.abs(polyArea(op.wastePolygon)) });
  };
  // 1) Ridge-end plumb cut: vertical in world, angle from square = pitch angle.
  {
    const p1: Pt = [0, 0]; const p2: Pt = [st.ridgeBottom[0], D];
    const waste: Pt[] = [[0, 0], [0, D], [p2[0], D]];
    const am = angleMetrics(p1, p2);
    const cl: StockCutLine = { id: 'ridge-plumb', label: 'Ridge plumb cut (top face long point at u=0)', p1, p2, angleFromGrainDeg: +am.fromGrain.toFixed(4), angleFromSquareDeg: +am.fromSquare.toFixed(4), bladeBevelDeg: 0, tool: `Circular saw with speed square (miter ${am.fromSquare.toFixed(2)}° from square, blade bevel 0°) or miter saw`, through: true, fieldMeasure: 'Confirm pitch angle on the roof; mark TOP face and ridge end.' };
    pushOp({ id: 'ridge-plumb', kind: 'ridge-plumb', label: 'Ridge-end plumb cut', wastePolygon: waste, cutLines: [cl], angleFromSquareDeg: cl.angleFromSquareDeg, angleFromGrainDeg: cl.angleFromGrainDeg, bladeBevelDeg: 0, tool: cl.tool, throughCut: true, kerfIn, note: `Cut the ridge plumb face at ${am.fromSquare.toFixed(3)}° from square (${am.fromGrain.toFixed(3)}° from the top edge/grain), blade bevel 0°. Kerf lies in the triangular waste; the long point is the top-face corner at ridge end (u=0).`, fieldMeasure: cl.fieldMeasure });
  }
  // 2) Tail end: plumb cut (long bottom point) or square cut (factory/trim end).
  if (args.tailCut === 'plumb') {
    const p1: Pt = [uTopTail, 0]; const p2: Pt = [L, D];
    const waste: Pt[] = [[uTopTail, 0], [L, 0], [L, D]];
    const am = angleMetrics(p1, p2);
    const cl: StockCutLine = { id: 'tail-plumb', label: 'Eave tail plumb cut (bottom face long point)', p1, p2, angleFromGrainDeg: +am.fromGrain.toFixed(4), angleFromSquareDeg: +am.fromSquare.toFixed(4), bladeBevelDeg: 0, tool: `Circular saw with speed square (miter ${am.fromSquare.toFixed(2)}° from square, blade bevel 0°)`, through: true, fieldMeasure: 'Mark from the eave end using the same TOP face; double-check overhang horizontally.' };
    pushOp({ id: 'tail-plumb', kind: 'tail-plumb', label: 'Eave tail plumb cut', wastePolygon: waste, cutLines: [cl], angleFromSquareDeg: cl.angleFromSquareDeg, angleFromGrainDeg: cl.angleFromGrainDeg, bladeBevelDeg: 0, tool: cl.tool, throughCut: true, kerfIn, note: `Vertical plumb tail face at ${am.fromSquare.toFixed(3)}° from square; bottom corner is the tail long point (u=${L.toFixed(3)}), top corner short point (u=${uTopTail.toFixed(3)}). Kerf is in the top-right waste wedge.`, fieldMeasure: cl.fieldMeasure });
  } else {
    const p1: Pt = [uTopTail, 0]; const p2: Pt = [uTopTail, D];
    const cl: StockCutLine = { id: 'tail-square', label: 'Eave tail square cut (perpendicular to rafter edges)', p1, p2, angleFromGrainDeg: 90, angleFromSquareDeg: 0, bladeBevelDeg: 0, tool: 'Circular saw with speed square at 0° from square (blade bevel 0°); factory square end may be retained if undamaged', through: true, fieldMeasure: 'Verify factory end is square and unbruised; otherwise trim to the marked square line.' };
    pushOp({ id: 'tail-square', kind: 'tail-square', label: 'Eave tail square cut', wastePolygon: [], cutLines: [cl], angleFromSquareDeg: 0, angleFromGrainDeg: 90, bladeBevelDeg: 0, tool: cl.tool, throughCut: true, kerfIn, note: `Square tail cut: top and bottom corners both at u=${uTopTail.toFixed(3)}; blank length is ${L.toFixed(3)} in (no plumb-tail extension).`, fieldMeasure: cl.fieldMeasure });
  }
  // 3) Birdsmouth seat + heel notch (one localized notch operation; two cut lines).
  if (args.seatDetail === 'birdsmouth' && st.seatInner && st.seatOuter && st.heelBottom) {
    const A = st.seatInner, B = st.seatOuter, C = st.heelBottom;
    const waste = ensureCCW([A, B, C]);
    const seatLineP1 = A, seatLineP2 = B;
    const heelLineP1 = B, heelLineP2 = C;
    const seatAm = angleMetrics(seatLineP1, seatLineP2);
    const heelAm = angleMetrics(heelLineP1, heelLineP2);
    const d1 = [seatLineP2[0] - seatLineP1[0], seatLineP2[1] - seatLineP1[1]];
    const d2 = [heelLineP2[0] - heelLineP1[0], heelLineP2[1] - heelLineP1[1]];
    const dot = d1[0] * d2[0] + d1[1] * d2[1]; const mag = Math.hypot(d1[0], d1[1]) * Math.hypot(d2[0], d2[1]);
    const included = Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180 / Math.PI;
    const seatCl: StockCutLine = { id: 'seat-cut', label: 'Seat cut (horizontal bearing on top plate when installed)', p1: seatLineP1, p2: seatLineP2, angleFromGrainDeg: +seatAm.fromGrain.toFixed(4), angleFromSquareDeg: +seatAm.fromSquare.toFixed(4), bladeBevelDeg: 0, tool: 'Circular saw set for stopped plunge depth (or jigsaw/coping saw/chisel); blade bevel 0° — verify actual saw depth capacity', through: false, fieldMeasure: `Bearing width ${args.bearingWidthIn.toFixed(3)} in on the ${args.plateWidthIn.toFixed(2)} in plate top; stop at the heel line — do not over-cut past the inner corner.` };
    const heelCl: StockCutLine = { id: 'heel-cut', label: 'Heel cut (plumb at outside plate face)', p1: heelLineP1, p2: heelLineP2, angleFromGrainDeg: +heelAm.fromGrain.toFixed(4), angleFromSquareDeg: +heelAm.fromSquare.toFixed(4), bladeBevelDeg: 0, tool: 'Same saw/jigsaw as seat cut; cut to the seat intersection', through: false, fieldMeasure: 'Check notch perpendicular depth against the 1/4-depth planning limit; stop at the inner corner.' };
    pushOp({ id: 'birdsmouth-notch', kind: 'birdsmouth-notch', label: 'Birdsmouth seat + heel notch', wastePolygon: waste, cutLines: [seatCl, heelCl], angleFromSquareDeg: seatCl.angleFromSquareDeg, angleFromGrainDeg: seatCl.angleFromGrainDeg, bladeBevelDeg: 0, includedAngleDeg: +included.toFixed(4), tool: seatCl.tool, throughCut: false, kerfIn, note: `Localized notch (NOT a through cut): seat cut ${seatAm.fromGrain.toFixed(3)}° from grain / ${seatAm.fromSquare.toFixed(3)}° from square; heel cut ${heelAm.fromGrain.toFixed(3)}° from grain / ${heelAm.fromSquare.toFixed(3)}° from square; included angle ${included.toFixed(3)}°. Removes ${Math.abs(polyArea(waste)).toFixed(3)} sq in section. Blade bevel 0° (both cut faces are perpendicular to the wide face).`, fieldMeasure: seatCl.fieldMeasure });
  }
  // Replay blank -> cuts -> finished profile (same ordered operations exposed to the auditor).
  let cur: Pt[] = blankPoly;
  let reconError: string | undefined; let multi = false;
  for (const c of cuts) {
    if (!c.wastePolygon.length || Math.abs(polyArea(c.wastePolygon)) < 1e-10) continue;
    const r = differencePolygon(cur, c.wastePolygon);
    if (!r.polygon) { reconError = `${c.id}: ${r.error ?? 'cut failed'}`; cur = []; break; }
    if (r.multi) multi = true;
    cur = ensureCCW(r.polygon);
  }
  const xa = cur.length ? xorArea(cur, stockProfile) : NaN;
  const matches = !!cur.length && Number.isFinite(xa) && xa < 1e-4 && !multi;
  // long/short points
  const longPoint = { uIn: L, vIn: D, label: 'Tail bottom long point (u=max along grain)' };
  const shortPoint = { uIn: args.tailCut === 'plumb' ? uTopTail : uTopTail, vIn: args.tailCut === 'plumb' ? 0 : D, label: args.tailCut === 'plumb' ? 'Tail top short point' : 'Square tail end (same station top/bottom)' };
  const stations: StationPoint[] = [
    { id: 'ridge-long', label: 'Ridge long point (top face)', uIn: 0, vIn: 0, note: 'Reference zero; top edge/face.' },
    { id: 'ridge-short', label: 'Ridge short point (bottom face)', uIn: st.ridgeBottom[0], vIn: D, note: `Station difference along grain = ${st.ridgeBottom[0].toFixed(3)} in (${D}·tanθ).` },
    ...(args.seatDetail === 'birdsmouth' && st.seatInner && st.seatOuter && st.heelBottom ? [
      { id: 'seat-inner', label: 'Seat inner end (bottom edge crosses plate top)', uIn: st.seatInner[0], vIn: D, note: `Start of horizontal seat; bearing width ${args.bearingWidthIn.toFixed(3)} in.` },
      { id: 'seat-outer', label: 'Heel upper corner (outside plate face)', uIn: st.seatOuter[0], vIn: st.seatOuter[1], note: 'Seat / heel intersection; do not cut past.' },
      { id: 'heel-bottom', label: 'Tail bottom at outside plate face', uIn: st.heelBottom[0], vIn: D, note: 'Tail underside at heel; side-wall sheathing top is fitted below this line.' },
    ] : []),
    { id: 'tail-top', label: 'Tail top corner', uIn: uTopTail, vIn: 0, note: 'Top edge eave end.' },
    { id: 'tail-bottom', label: 'Tail bottom corner', uIn: L, vIn: D, note: 'Bottom edge eave end of blank envelope.' },
  ];
  const fieldMeasureNotes = [
    'Confirm actual rafter depth/thickness and crown (crown up on roof); this stock profile is cut on the TOP face.',
    'Verify roof pitch on site before setting miter angles; a pitch change recalculates all stations.',
    args.seatDetail === 'birdsmouth' ? `Verify plate width (${args.plateWidthIn.toFixed(2)} in) and seat bearing (${args.bearingWidthIn.toFixed(3)} in); stop notch at the inner corner; field-check notch depth and section loss.` : 'Unnotched bearing has line contact only; a listed hanger/engineered seat is required and NOT modeled here.',
    `Check tail overhang horizontally from the wall face; ${args.tailCut === 'plumb' ? 'plumb tail cut gives a vertical fascia face' : 'square tail cut is perpendicular to the rafter edges'}.`,
    `Blade loss: allow ${kerfIn.toFixed(3)} in kerf in waste plus ${trimAllowanceIn.toFixed(3)} in trim allowance when selecting a rough board; never cut into the kept side of a marked line.`,
  ];
  const toolCaveats = [
    'Circular saw can make the two angled crosscuts (miter from square = pitch angle, blade bevel 0°) if the shoe/guide is set carefully and the blade depth/reach covers the 1.5 in board.',
    'The birdsmouth is a localized stopped cut: verify circular-saw plunge depth/clearance or use a jigsaw/coping saw/hand saw and chisel the corner. Do not over-cut past the heel intersection.',
    'A table saw or compound miter saw makes repeatable cuts if available; no table saw is assumed.',
    'Blade bevels shown are 0° because the cut faces are perpendicular to the wide face; this differs from the miter/guide angle shown separately.',
  ];
  return {
    handedness: side, stockProfile, blank: { polygon: blankPoly, lengthIn: L, depthIn: D, thicknessIn: rafterThicknessIn }, cuts,
    longPoint, shortPoint, stations, referenceEdgeNote: 'TOP edge/face of rafter is the roof reference plane; v is measured downward from the top face; u runs along grain from the ridge-end top long point toward the eave.',
    retainedSideNote: 'Kept side of each cut is the rafter body; all kerf and triangular waste lie on the offcut side of the marked line. Crown up when installing.',
    sawKerfIn: kerfIn, stockAllowanceIn: +(trimAllowanceIn + kerfIn).toFixed(4), fieldMeasureNotes, toolCaveats,
    reconstruction: { polygon: cur, matches, xorAreaSqIn: Number.isFinite(xa) ? +xa.toFixed(6) : NaN, ...(reconError ? { error: reconError } : {}), ...(multi ? { error: 'Cut split the profile into multiple pieces.' } : {}) },
  };
}

let osbPriceCache: number | null | undefined;
function getOsbSamplePrice(): number | null {
  if (osbPriceCache !== undefined) return osbPriceCache;
  try {
    const osbItem = buildDefaultCatalog().find((c) => c.itemKey === 'sheet-osb-7-16') as any;
    const p0 = osbItem?.unitPrice ?? osbItem?.price ?? osbItem?.samplePrice;
    osbPriceCache = Number.isFinite(Number(p0)) ? Number(p0) : null;
  } catch { osbPriceCache = null; }
  return osbPriceCache ?? null;
}

let ridgeCatalog: ReturnType<typeof buildDefaultCatalog> | undefined;
/** Dimensional screening only, against actual section and length data in the built-in catalog.
 * A sample catalog record is not evidence of available, graded or approved stock. */
export function getRidgeStockCandidate(requiredFace: number, requiredBlankLength: number) {
  const entries = (ridgeCatalog ??= buildDefaultCatalog()).filter(c =>
    c.kind === 'linear' && c.material === 'lumber' && c.nominal && Object.prototype.hasOwnProperty.call(RAFTER_SECTIONS, c.nominal)
    && (c.actualThickness ?? c.thickness) === 1.5
    && Number(c.width) >= requiredFace - 1e-9 && Number(c.length) >= requiredBlankLength - 1e-9);
  entries.sort((a, b) => Number(a.width) - Number(b.width) || Number(a.length) - Number(b.length));
  const c = entries[0];
  return c ? { nominal: c.nominal!, stockKey: c.itemKey, depthIn: Number(c.width), stockLengthIn: Number(c.length) } : null;
}

/** Compute the complete roof model from explicit input. Pure/deterministic; no UI/viewer state. */
export function computeRoofModel(inp: RoofGeometryInput): RoofModel {
  // Fail before polygon operations or unbounded allocations on malformed imported geometry.
  for (const [label, value] of Object.entries({
    W: inp.W, D: inp.D, frameW: inp.frameW, frameD: inp.frameD, pitchPer12: inp.pitchPer12,
    rafterDepth: inp.rafterDepthIn, rafterThickness: inp.rafterThicknessIn, ridgeDepth: inp.ridgeDepthIn,
    ridgeThickness: inp.ridgeThicknessIn, sheathingThickness: inp.sheathingThicknessIn,
    deckDepth: inp.roofDeckDepthIn, rafterSpacing: inp.rafterSpacingIn,
  })) if (!Number.isFinite(value) || value <= 0) throw new RangeError('Invalid roof ' + label);
  if (![inp.floorTop, inp.wallTop, inp.sideOverhangIn].every(Number.isFinite)
      || inp.wallTop <= inp.floorTop || inp.sideOverhangIn < 0 || inp.frameW > inp.W || inp.frameD > inp.D)
    throw new RangeError('Invalid roof extent or datum');
  const panelWidth = inp.roofPanelWidthIn ?? ROOF_SHEET_WIDTH_IN;
  const panelGap = inp.roofPanelGapIn ?? ROOF_PANEL_GAP_IN;
  if (!Number.isFinite(panelWidth) || panelWidth <= 0 || !Number.isFinite(panelGap) || panelGap < 0)
    throw new RangeError('Invalid roof panel dimensions or open seam width');
  const nStrips = Math.max(1, Math.round((inp.roofDeckDepthIn + panelGap) / (panelWidth + panelGap)));
  if (nStrips > 12) throw new RangeError('Roof needs more than 12 full strips per slope');
  // The physical span is the sum of individual panel widths and open gaps. Never use a rounded
  // requested envelope as evidence of actual material (including old direct callers of this function).
  const panelCentersZ = Array.from({ length: nStrips }, (_, i) => (i - (nStrips - 1) / 2) * (panelWidth + panelGap));
  const seamPositionsZ = panelCentersZ.slice(0, -1).map((z, i) => (z + panelCentersZ[i + 1]) / 2);
  const seamSupport = inp.roofSeamSupport ?? 'regular';
  if (seamSupport !== 'regular' && seamSupport !== 'align-seams') throw new RangeError('Invalid roof seam support mode');
  const assembly = inp.roofAssembly ?? 'ridge-board';
  const assemblySupported = assembly === 'ridge-board';
  const pitchPer12 = inp.pitchPer12;
  const m = pitchPer12 / 12;
  const angle = Math.atan(m);
  const angleDeg = angle * 180 / Math.PI;
  const cosA = Math.cos(angle), sinA = Math.sin(angle), tanA = Math.tan(angle);
  const S = inp.frameW, halfS = S / 2;
  const wallTop = inp.wallTop;
  const D = inp.rafterDepthIn;
  const Dv = D / cosA;
  const T_S = inp.sheathingThicknessIn;
  const ridgeThickness = inp.ridgeThicknessIn;
  const ridgeFaceX = ridgeThickness / 2;
  const ridgeDepth = inp.ridgeDepthIn;
  const ridgeLengthNeeded = Math.max(1, inp.D - 2 * T_S);
  const seatDetail = inp.rafterSeat ?? 'birdsmouth';
  const tailCut = inp.tailCut ?? 'plumb';
  const plateWidth = inp.plateWidthIn ?? 3.5;
  const maxNotchFraction = inp.maxNotchFraction ?? 0.25;
  const minBearing = inp.minBearingIn ?? 1.5;
  const ridgeGap = inp.ridgeGapIn ?? 0.125;
  const coverT = inp.sheathingCoverThicknessIn ?? 0.12;
  const kerfIn = inp.sawKerfIn ?? 0.125;
  const trimAllowance = inp.trimAllowanceIn ?? 0;
  const W = inp.W;

  // Seat/bearing derivation. Notch depth is measured perpendicular to the rafter long edges.
  let bearingWidth = 0;
  if (seatDetail === 'birdsmouth') {
    const maxPerp = D * maxNotchFraction;
    bearingWidth = Math.min(plateWidth, maxPerp / Math.max(sinA, 1e-6));
    // Keep the bearing inside the plate and before the ridge face.
    bearingWidth = Math.max(0, Math.min(bearingWidth, halfS - ridgeFaceX - 0.25));
  }
  const notchDepthPerp = seatDetail === 'birdsmouth' ? bearingWidth * sinA : 0;
  const notchDepthVertical = seatDetail === 'birdsmouth' ? bearingWidth * tanA : 0;

  // Bottom/top rafter planes for the right slope (mirror x for left).
  const bottomLineY = (x: number): number => seatDetail === 'birdsmouth'
    ? wallTop + (halfS - bearingWidth - x) * m
    : wallTop + (halfS - x) * m;
  const topLineY = (x: number): number => bottomLineY(x) + Dv;
  const ridgeTopY = topLineY(ridgeFaceX);
  const ridgeBottomY = ridgeTopY - ridgeDepth;
  const ridgeApexTopY = topLineY(0);
  const eaveX = W / 2 + inp.sideOverhangIn;
  const roofDeckDepth = nStrips * panelWidth + (nStrips - 1) * panelGap;

  // Installed rafter polygons (right slope, then mirror x for left).
  const right: Pt[] = [];
  right.push([ridgeFaceX, topLineY(ridgeFaceX)]); // ridge top
  let tailTop: Pt; let tailBottom: Pt;
  if (tailCut === 'square') {
    tailTop = [eaveX, topLineY(eaveX)];
    tailBottom = [eaveX - D * sinA, topLineY(eaveX) - D * cosA];
  } else {
    tailTop = [eaveX, topLineY(eaveX)];
    tailBottom = [eaveX, bottomLineY(eaveX)];
  }
  right.push(tailTop, tailBottom);
  let seatInner: Pt | undefined, seatOuter: Pt | undefined, heelBottom: Pt | undefined;
  if (seatDetail === 'birdsmouth') {
    heelBottom = [halfS, bottomLineY(halfS)]; // [S/2, wallTop - B*tan]
    seatOuter = [halfS, wallTop];
    seatInner = [halfS - bearingWidth, wallTop];
    right.push(heelBottom, seatOuter, seatInner, [ridgeFaceX, bottomLineY(ridgeFaceX)]);
  } else {
    right.push([ridgeFaceX, bottomLineY(ridgeFaceX)]);
  }
  const rightPoly = ensureCCW(right);
  const leftPoly = ensureCCW(rightPoly.map(([x, y]) => [-x, y] as Pt));
  const ridgePoly = ensureCCW([[-ridgeFaceX, ridgeBottomY], [ridgeFaceX, ridgeBottomY], [ridgeFaceX, ridgeTopY], [-ridgeFaceX, ridgeTopY]]);

  // Roof sheathing/covering: SQUARE-cut panels (ends perpendicular to the roof plane, as cut on a
  // 4x8 sheet); bottom sits on the rafter top plane. A ridge gap separates the underside corners;
  // because the end faces are square the gap widens toward the top (ridge cap/vent detail).
  const startR = ridgeGap / 2;
  const ridgeGapTop = ridgeGap + 2 * T_S * sinA;
  const sheathRight: Pt[] = ensureCCW([
    [startR, topLineY(startR)],
    [eaveX, topLineY(eaveX)],
    [eaveX + T_S * sinA, topLineY(eaveX) + T_S * cosA],
    [startR + T_S * sinA, topLineY(startR) + T_S * cosA],
  ]);
  const sheathLeft: Pt[] = ensureCCW(sheathRight.map(([x, y]) => [-x, y] as Pt));
  const sTopRidge = sheathRight[3]; const sTopEave = sheathRight[2];
  const coverRight: Pt[] = ensureCCW([
    sTopRidge,
    sTopEave,
    [sTopEave[0] + coverT * sinA, sTopEave[1] + coverT * cosA],
    [sTopRidge[0] + coverT * sinA, sTopRidge[1] + coverT * cosA],
  ]);
  const coverLeft: Pt[] = ensureCCW(coverRight.map(([x, y]) => [-x, y] as Pt));
  const slopePanelLength = (eaveX - startR) / cosA; // along slope from ridge-underside gap to eave underside corner

  // Gable sheathing pentagon (base at wallTop across frameW, sides up to roof underside, peak on roof plane).
  const gableTopSideY = topLineY(halfS);
  const gablePoly: Pt[] = ensureCCW([
    [-halfS, wallTop], [halfS, wallTop], [halfS, gableTopSideY], [0, ridgeApexTopY], [-halfS, gableTopSideY],
  ]);

  // Side-wall sheathing top trimmed to the rafter underside plane over its thickness.
  const sideSheathRight: Pt[] = ensureCCW([
    [halfS, inp.floorTop], [W / 2, inp.floorTop], [W / 2, bottomLineY(W / 2)], [halfS, bottomLineY(halfS)],
  ]);
  const sideSheathLeft: Pt[] = ensureCCW(sideSheathRight.map(([x, y]) => [-x, y] as Pt));

  // Stock-local basis for fabrication (identical profile for left/right when measured from ridge long point toward eave on top face).
  const O: Pt = [ridgeFaceX, topLineY(ridgeFaceX)];
  const toStockR = (p: Pt): Pt => { const dx = p[0] - O[0], dy = p[1] - O[1]; return [dx * cosA + dy * (-sinA), dx * (-sinA) + dy * (-cosA)]; };
  // Left: mirror installed points into right-basis? Compute with left origin/basis and verify equality.
  const OL: Pt = [-ridgeFaceX, topLineY(ridgeFaceX)];
  const toStockL = (p: Pt): Pt => { const dx = p[0] - OL[0], dy = p[1] - OL[1]; return [dx * (-cosA) + dy * (-sinA), dx * sinA + dy * (-cosA)]; };
  const mir = (p: Pt): Pt => [-p[0], p[1]];
  const fabWorldRight = { ridgeTop: [ridgeFaceX, topLineY(ridgeFaceX)] as Pt, ridgeBottom: [ridgeFaceX, bottomLineY(ridgeFaceX)] as Pt, tailTop, tailBottom, seatInner, seatOuter, heelBottom };
  const fabWorldLeft = { ridgeTop: mir(fabWorldRight.ridgeTop), ridgeBottom: mir(fabWorldRight.ridgeBottom), tailTop: mir(tailTop), tailBottom: mir(tailBottom), seatInner: seatInner ? mir(seatInner) : undefined, seatOuter: seatOuter ? mir(seatOuter) : undefined, heelBottom: heelBottom ? mir(heelBottom) : undefined };
  const fabArgs = { rafterDepthIn: D, rafterThicknessIn: inp.rafterThicknessIn, kerfIn, trimAllowanceIn: trimAllowance, tailCut, seatDetail, pitchDeg: angleDeg, nominal: inp.rafterNominal, eaveX, ridgeFaceX, wallTop, bearingWidthIn: bearingWidth, plateWidthIn: plateWidth };
  const fabRight = buildRafterFabrication({ ...fabArgs, side: 'right', installedPoly: rightPoly, toStock: toStockR, world: fabWorldRight });
  const fabLeft = buildRafterFabrication({ ...fabArgs, side: 'left', installedPoly: leftPoly, toStock: toStockL, world: fabWorldLeft });

  // Rafter positions along z: inside gable sheathing inner faces, end rafters at 0.75 in centers from inner gable face.
  const innerGableZ = inp.D / 2 - T_S;
  const rafterThicknessZ = inp.rafterThicknessIn;
  const zStart = -innerGableZ + rafterThicknessZ / 2;
  const zEnd = innerGableZ - rafterThicknessZ / 2;
  const regularPositions = rafterStations(zStart, zEnd, rafterThicknessZ, inp.rafterSpacingIn);
  const zPositions = seamSupport === 'align-seams'
    ? seamAlignedRafterStations(zStart, zEnd, rafterThicknessZ, inp.rafterSpacingIn, seamPositionsZ, panelGap)
    : regularPositions;
  const ridgeLength = Math.max(1, inp.D - 2 * T_S);
  const ridgeBottomFinal = ridgeTopY - ridgeDepth;
  void ridgeBottomFinal;

  // Joint metrics.
  const contactDepth = Math.max(0, Math.min(Dv, ridgeDepth));
  const requiredFace = Dv;
  const faceDeficit = Math.max(0, requiredFace - ridgeDepth);
  const contactRatio = requiredFace > 0 ? Math.min(1, contactDepth / requiredFace) : 1;
  const overlapRR = intersectionArea(rightPoly, ridgePoly);
  const overlapRL = intersectionArea(leftPoly, ridgePoly);
  const overlapRLR = intersectionArea(leftPoly, rightPoly);
  const overlapRSheathR = intersectionArea(rightPoly, sheathRight);
  const overlapRSheathL = intersectionArea(leftPoly, sheathLeft);
  const overlapSheathSheath = intersectionArea(sheathLeft, sheathRight);
  // Gable at front/back: compare its XY polygon against sheathing; z overlaps the roof deck but XY should only touch the underside plane.
  const overlapGableSheath = intersectionArea(gablePoly, sheathRight) + intersectionArea(gablePoly, sheathLeft);
  const overlapWallSheathRafter = intersectionArea(sideSheathRight, rightPoly) + intersectionArea(sideSheathLeft, leftPoly);
  // Plate top band at right support: plate spans x in [halfS-3.5, halfS], y in [wallTop-1.5, wallTop]; overlap should be zero at seat.
  const plateBandRight: Pt[] = [[halfS - plateWidth, wallTop - 1.5], [halfS, wallTop - 1.5], [halfS, wallTop], [halfS - plateWidth, wallTop]];
  const overlapPlateRafter = intersectionArea(plateBandRight, rightPoly);
  const rafterRafterGap = Math.min(...rightPoly.map(p => p[0])) - Math.max(...leftPoly.map(p => p[0]));
  const bearingOk = seatDetail === 'birdsmouth' && bearingWidth >= minBearing - 1e-6;
  const notchOk = seatDetail !== 'birdsmouth' || notchDepthPerp <= D * maxNotchFraction + 1e-6;

  // Checks.
  const checks: RoofCheck[] = [];
  if (ridgeThickness !== 1.5) checks.push({
    code: ridgeThickness === 3 ? 'roof.ridge-connection-unresolved' : 'roof.ridge-product-unsupported',
    severity: 'error', category: 'structural', title: 'Ridge assembly on hold',
    message: ridgeThickness === 3 ? 'Two 1.5 in plies modeled. Connection schedule, approval and multi-ply audit remain unresolved.'
      : 'No matching ridge product. Use a supported actual thickness before ordering or cutting.'
  });
  if (seatDetail === 'birdsmouth' && tailBottom[0] <= halfS + 1e-8) checks.push({
    code: 'roof.tail-heel-conflict', severity: 'error', category: 'geometry', title: 'Tail cut reaches the seat heel',
    message: `Tail bottom must clear the heel. Signed clearance ${(tailBottom[0] - halfS).toFixed(5)} in. Increase the side projection or change the tail cut.`
  });
  if (!assemblySupported) checks.push({ code: 'roof.assembly-unsupported', severity: 'error', category: 'structural', title: 'Roof assembly type is not modeled', message: `Selected roof construction method "${assembly}" is not solved by this generator. Only a vertical ridge board with rafters terminating on opposite faces is geometrically verified. No verified joint is claimed for ${assembly}; switch to ridge-board or obtain an engineered detail.`, data: { assembly } });
  if (seatDetail === 'birdsmouth') {
    if (!bearingOk) checks.push({ code: 'roof.bearing-insufficient', severity: 'error', category: 'structural', title: 'Rafter seat bearing is insufficient', message: `Derived seat bearing width ${bearingWidth.toFixed(3)} in is below the ${minBearing.toFixed(2)} in planning minimum (plate width ${plateWidth.toFixed(2)} in, pitch ${pitchPer12.toFixed(2)}:12). Use a deeper rafter, an engineered seat/hanger or a different detail; the model does not hide the short bearing.`, data: { bearingWidthIn: +bearingWidth.toFixed(4), requiredBearingIn: minBearing, plateWidthIn: plateWidth } });
  } else {
    checks.push({ code: 'roof.bearing-insufficient', severity: 'error', category: 'structural', title: 'Unnotched rafter has no verified bearing seat', message: 'Unnotched detail places the rafter bottom through the outer plate corner only (line contact, zero bearing area). A listed hanger/engineered seat or birdsmouth detail is required; the connection is NOT modeled.', data: { bearingWidthIn: 0, requiredBearingIn: minBearing } });
  }
  if (!notchOk) checks.push({ code: 'roof.notch-too-deep', severity: 'error', category: 'structural', title: 'Birdsmouth notch exceeds section-loss limit', message: `Notch depth ${notchDepthPerp.toFixed(3)} in perpendicular exceeds the ${(maxNotchFraction * 100).toFixed(0)}% rafter-depth planning limit (${(D * maxNotchFraction).toFixed(3)} in). Select a different support detail; the model does not carve further away.`, data: { notchDepthPerpIn: +notchDepthPerp.toFixed(4), maxNotchDepthIn: +(D * maxNotchFraction).toFixed(4) } });
  if (faceDeficit > 1e-5) {
    const sev: RoofCheck['severity'] = contactRatio < 0.5 ? 'error' : 'warning';
    const candidate = getRidgeStockCandidate(requiredFace, ridgeLengthNeeded + kerfIn + trimAllowance);
    const candidateText = candidate
      ? ` Preview ridgeNominal=${candidate.nominal}: actual ${candidate.depthIn} in face and ${candidate.stockLengthIn} in catalog blank cover the modeled face and length. This is dimensional fit, not a verified grade, price, availability or engineered connection.`
      : ' No matching single-board catalog blank covers both face and length; obtain a reviewed detail.';
    checks.push({ code: 'roof.ridge-face-insufficient', severity: sev, category: 'structural', title: 'Ridge board face depth is less than the rafter plumb face', message: `Ridge ${inp.ridgeNominal} face depth ${ridgeDepth.toFixed(3)} in vs required rafter plumb-face depth ${requiredFace.toFixed(3)} in: contact ${contactDepth.toFixed(3)} in (${(contactRatio * 100).toFixed(1)}%), deficit ${faceDeficit.toFixed(3)} in at pitch ${pitchPer12.toFixed(2)}:12. Ordering and roof fabrication held; the member selection is not changed silently.` + candidateText, data: { ridgeDepthIn: +ridgeDepth.toFixed(4), requiredFaceDepthIn: +requiredFace.toFixed(4), contactDepthIn: +contactDepth.toFixed(4), deficitIn: +faceDeficit.toFixed(4), contactRatio: +contactRatio.toFixed(4), severity: sev, ...(candidate ? { suggestedNominal: candidate.nominal, suggestedStockKey: candidate.stockKey, suggestedStockLengthIn: candidate.stockLengthIn, suggestedActualDepthIn: candidate.depthIn } : {}) } });
  }
  const ridgeGapCheck: RoofCheck = { code: 'roof.ridge-gap', severity: 'info', category: 'geometry', title: 'Roof deck ridge gap (square-cut panels)', message: `Left/right roof sheathing panels are square-cut perpendicular to the roof plane; underside edges stop ${ridgeGap.toFixed(3)} in apart at x=±${(ridgeGap / 2).toFixed(3)} in and the top edges are ${ridgeGapTop.toFixed(3)} in apart at x=±${((ridgeGap + 2 * T_S * sinA) / 2).toFixed(3)} in. Ridge board top is flush with rafter tops at the board faces. Confirm ridge vent/closure detail at this gap.`, data: { ridgeGapIn: ridgeGap, ridgeGapTopIn: +ridgeGapTop.toFixed(4), panelEndCut: 'square' } };
  checks.push(ridgeGapCheck);

  const overlapCheckData = { rrL: +overlapRL.toFixed(5), rrR: +overlapRR.toFixed(5), rafterPair: +overlapRLR.toFixed(5), sheathPair: +overlapSheathSheath.toFixed(5), rafterSheath: +(overlapRSheathR + overlapRSheathL).toFixed(5), gableSheath: +overlapGableSheath.toFixed(5), wallSheathRafter: +overlapWallSheathRafter.toFixed(5), plateRafter: +overlapPlateRafter.toFixed(5) };
  const overlapMax = Math.max(overlapRL, overlapRR, overlapRLR, overlapRSheathR, overlapRSheathL, overlapSheathSheath, overlapGableSheath, overlapWallSheathRafter, overlapPlateRafter);
  if (!Number.isFinite(overlapMax) || overlapMax > 1e-3) {
    checks.push({ code: 'roof.joint-overlap', severity: 'error', category: 'geometry', title: 'Roof joint profile overlap detected', message: `Finished roof profiles show overlap area (sq in): rafter/ridge L=${overlapRL.toFixed(4)} R=${overlapRR.toFixed(4)}, rafter/rafter=${overlapRLR.toFixed(4)}, rafter/sheathing=${(overlapRSheathR + overlapRSheathL).toFixed(4)}, sheathing L/R=${overlapSheathSheath.toFixed(4)}, gable/sheathing=${overlapGableSheath.toFixed(4)}, wall sheathing/rafter=${overlapWallSheathRafter.toFixed(4)}, plate/rafter=${overlapPlateRafter.toFixed(4)}.`, data: overlapCheckData });
  }
  if (!fabRight.reconstruction.matches || !fabLeft.reconstruction.matches) {
    checks.push({ code: 'roof.fabrication-profile-mismatch', severity: 'error', category: 'geometry', title: 'Rafter cut plan does not reproduce the finished profile', message: `Stock-local ordered cuts replay differs from the installed rafter profile: right xor=${fabRight.reconstruction.xorAreaSqIn} (${fabRight.reconstruction.error ?? 'ok'}), left xor=${fabLeft.reconstruction.xorAreaSqIn} (${fabLeft.reconstruction.error ?? 'ok'}).`, data: { rightXor: fabRight.reconstruction.xorAreaSqIn, leftXor: fabLeft.reconstruction.xorAreaSqIn } });
  }
  // Left/right stock profiles must agree for a symmetric gable; mismatch would signal a handedness/reference error.
  const stockXor = xorArea(fabLeft.stockProfile, fabRight.stockProfile);
  if (!Number.isFinite(stockXor) || stockXor > 1e-4) {
    checks.push({ code: 'roof.handedness-mismatch', severity: 'error', category: 'geometry', title: 'Left/right stock cut profiles disagree', message: `Left and right rafter stock-local profiles differ by ${Number.isFinite(stockXor) ? stockXor.toFixed(4) : 'NaN'} sq in; check handedness and top-face reference.`, data: { xorAreaSqIn: stockXor } });
  }

  // Round 6: panel span, overhang accounting, seams and exact-span options (all derived from explicit dimensions).
  const requestedPerEnd = Number.isFinite(Number(inp.requestedEndOverhangIn)) ? Number(inp.requestedEndOverhangIn) : (inp.roofDeckDepthIn - inp.D) / 2;
  const targetDepth = inp.D + 2 * requestedPerEnd;
  const achievedPerEnd = (roofDeckDepth - inp.D) / 2;
  const deltaPerEnd = (roofDeckDepth - targetDepth) / 2;
  const seamBacking = seamPositionsZ.map((seamZ) => {
    let nearest = zPositions[0] ?? 0, best = Infinity;
    for (const rz of zPositions) { const d = Math.abs(rz - seamZ); if (d < best) { best = d; nearest = rz; } }
    const allowed = inp.rafterThicknessIn / 2 - panelGap / 2;
    return { seamZIn: +seamZ.toFixed(6), nearestRafterZIn: +nearest.toFixed(6), offsetIn: +(seamZ - nearest).toFixed(6), allowedOffsetIn: +allowed.toFixed(6), supportedByRafter: best <= allowed + 1e-9 };
  });
  const unsupportedSeams = seamBacking.filter((x) => !x.supportedByRafter);
  if (unsupportedSeams.length) {
    const first = unsupportedSeams[0];
    const need = Math.abs(first.offsetIn) - first.allowedOffsetIn;
    checks.push({
      code: 'roof.seam-backing', severity: 'warning', category: 'structural', title: 'Panel seam not backed by a rafter',
      message: `${unsupportedSeams.length} of ${seamBacking.length} roof panel seam(s) have no rafter directly under both panel edges. First seam z=${first.seamZIn.toFixed(4)} in; nearest rafter center z=${first.nearestRafterZIn.toFixed(4)} in (offset ${Math.abs(first.offsetIn).toFixed(4)} in vs allowed ${first.allowedOffsetIn.toFixed(4)} in; short by ${need.toFixed(4)} in). Use the explicit seam-aligned rafter layout where possible, or obtain a reviewed edge support detail; the spacing limit alone does not prove panel edge support.`,
      data: { seamCount: seamBacking.length, unsupportedSeams: unsupportedSeams.length, firstSeamZIn: first.seamZIn, nearestRafterZIn: first.nearestRafterZIn, offsetIn: first.offsetIn, allowedOffsetIn: first.allowedOffsetIn, shortByIn: +need.toFixed(4) },
    });
  }
  const deckDeviation = Math.abs(deltaPerEnd) > 1e-8;
  if (deckDeviation) {
    const short = deltaPerEnd < 0;
    checks.push({
      code: short ? 'roof.deck-short' : 'roof.deck-excess', severity: 'warning', category: 'geometry',
      title: short ? 'Roof panels are shorter than the requested target' : 'Roof panels exceed the requested target',
      message: `Requested ${requestedPerEnd.toFixed(4)} in projection per gable (target roof depth ${targetDepth.toFixed(4)} in). ${nStrips} full-width panel(s) at ${panelWidth.toFixed(4)} in with ${nStrips - 1} open ${panelGap.toFixed(3)} in seam(s) span ${roofDeckDepth.toFixed(4)} in: achieved projection ${achievedPerEnd.toFixed(4)} in per gable (${short ? 'inset' : 'extra'} ${Math.abs(deltaPerEnd).toFixed(4)} in per gable). This is a physical deviation, not an automatic approval or code failure. Preview and explicitly accept an alternative (change projection/depth, add/trim panels, or confirm edge support/blocking) before fabrication.`,
      data: { requestedPerEndIn: +requestedPerEnd.toFixed(4), achievedPerEndIn: +achievedPerEnd.toFixed(4), deltaPerEndIn: +deltaPerEnd.toFixed(4), actualRoofDepthIn: +roofDeckDepth.toFixed(4), targetDepthIn: +targetDepth.toFixed(4), nStrips, panelWidthIn: panelWidth, gapIn: panelGap },
    });
  }
  // Compare nearby exact-span options with cost/cut/tooling/constraint notes (sample catalog price labelled as estimate).
  const osbPrice: number | null = getOsbSamplePrice();
  const optionBase = (n: number, id: string, label: string, extra: Partial<RoofDeckOption> = {}): RoofDeckOption => {
    const span = n * panelWidth + (n - 1) * panelGap;
    const proj = (span - inp.D) / 2;
    const delta = (span - targetDepth) / 2;
    const added = Math.max(0, n - nStrips), removed = Math.max(0, nStrips - n);
    const sheetDelta = added - removed;
    return {
      id, label, nStrips: n, panelsTotal: 2 * n, spanIn: +span.toFixed(6), projectionPerEndIn: +proj.toFixed(6), deltaPerEndIn: +delta.toFixed(6), exact: Math.abs(delta) < 1e-8,
      addedPanels: added * 2, removedPanels: removed * 2, sheetCostDeltaEstimate: osbPrice === null ? null : +(sheetDelta * 2 * osbPrice).toFixed(2),
      cutNote: 'All panels square-cut across slope; no extra cut beyond the normal panel crosscut.', toolingNote: 'Circular saw + straightedge/sawhorses (existing panel cut).',
      constraintNote: 'Full-width panels only; no rips or stretching.', requiresExplicitAcceptance: true, available: true, ...extra,
    };
  };
  const deckOptions: RoofDeckOption[] = [];
  if (nStrips > 1) deckOptions.push(optionBase(nStrips - 1, 'remove-one', `Use ${nStrips - 1} panel(s) per slope (${nStrips - 1} x ${panelWidth.toFixed(3)} in + gaps)`));
  if (nStrips < 12) deckOptions.push(optionBase(nStrips + 1, 'add-one', `Add one panel per slope (${nStrips + 1} panels)`));
  if (nStrips < 12 && nStrips + 2 <= 12) deckOptions.push(optionBase(nStrips + 2, 'add-two', `Add two panels per slope (${nStrips + 2} panels)`));
  if (achievedPerEnd >= 0) {
    const exactReq = achievedPerEnd;
    const exactTarget = inp.D + 2 * exactReq;
    const exactDelta = (roofDeckDepth - exactTarget) / 2;
    deckOptions.push({
      id: 'accept-projection', label: `Keep ${nStrips} panels and set requested projection to ${exactReq.toFixed(4)} in per gable (explicit redesign)`,
      nStrips, panelsTotal: 2 * nStrips, spanIn: +roofDeckDepth.toFixed(6), projectionPerEndIn: +achievedPerEnd.toFixed(6), deltaPerEndIn: +exactDelta.toFixed(6), exact: Math.abs(exactDelta) < 1e-8,
      addedPanels: 0, removedPanels: 0, sheetCostDeltaEstimate: 0, cutNote: 'Same panel cuts; change the requested roofOverhangEnd parameter explicitly to this value.',
      toolingNote: 'No extra tooling.', constraintNote: 'Changes the requested overhang/projection only; verify footprint clearance and edge support.', requiresExplicitAcceptance: true, available: true,
    });
  }
  if (nStrips >= 1 && deltaPerEnd > 1e-8) {
    const trimPerSide = 2 * deltaPerEnd;
    deckOptions.push({
      id: 'trim-edge-panels', label: `Trim gable-edge panel width by ${trimPerSide.toFixed(4)} in total (${deltaPerEnd.toFixed(4)} in per slope) to hit ${requestedPerEnd.toFixed(4)} in projection`,
      nStrips, panelsTotal: 2 * nStrips, spanIn: +targetDepth.toFixed(6), projectionPerEndIn: +requestedPerEnd.toFixed(6), deltaPerEndIn: 0, exact: true,
      addedPanels: 0, removedPanels: 0, sheetCostDeltaEstimate: 0, cutNote: `Requires a longitudinal trim/rip of ${trimPerSide.toFixed(4)} in total across the two gable-edge panels (or supplier straight cuts); panel factory edges lost on trimmed edges.`,
      toolingNote: 'Table saw/track saw or store panel saw; circular saw freehand is not an accepted precision rip.', constraintNote: 'Trimmed panel edge must land on framing/blocking; verify edge support.', requiresExplicitAcceptance: true, available: true,
    });
  }
  if (deltaPerEnd < -1e-8) {
    deckOptions.push({
      id: 'reduce-depth', label: `Reduce wall depth to ${roofDeckDepth.toFixed(4)} in with zero end overhang (only if the footprint boundary is not hard)`,
      nStrips, panelsTotal: 2 * nStrips, spanIn: +roofDeckDepth.toFixed(6), projectionPerEndIn: 0, deltaPerEndIn: 0, exact: true,
      addedPanels: 0, removedPanels: 0, sheetCostDeltaEstimate: 0, cutNote: 'No extra roof cuts; changes the building footprint/depth and all wall, floor and foundation quantities.',
      toolingNote: 'No extra tooling.', constraintNote: 'Requires explicit redesign and confirmation that reducing wall depth does not conflict with a hard footprint boundary; not applied silently.', requiresExplicitAcceptance: true, available: true,
    });
  }
  deckOptions.push({
    id: 'accept-current', label: `Accept current span ${roofDeckDepth.toFixed(4)} in (${achievedPerEnd.toFixed(4)} in per gable) and verify edge support/trim detail`,
    nStrips, panelsTotal: 2 * nStrips, spanIn: +roofDeckDepth.toFixed(6), projectionPerEndIn: +achievedPerEnd.toFixed(6), deltaPerEndIn: +deltaPerEnd.toFixed(6), exact: Math.abs(deltaPerEnd) < 1e-8,
    addedPanels: 0, removedPanels: 0, sheetCostDeltaEstimate: 0, cutNote: 'No extra panel cuts; confirm gable edge inset/projection is closed/supported by gable trim or blocking per product edge detail.',
    toolingNote: 'No extra tooling.', constraintNote: deckDeviation ? 'Deviates from the requested projection; requires explicit acceptance and edge-detail verification; do not treat as automatically approved.' : 'Matches requested projection.', requiresExplicitAcceptance: true, available: true,
  });
  const deckCostOption = deckOptions.find((o) => o.exact);
  if (deckCostOption) deckCostOption.recommended = false;

  // Other roof-edge/finish details may not be inferred from a geometric fit. Positive gable
  // projection extends outside the wall framing; no outriggers/fly rafters are modeled here.
  if (achievedPerEnd > 1e-8) checks.push({
    code: 'roof.gable-edge-support', severity: 'warning', category: 'structural',
    title: 'Gable roof projection support is unresolved',
    message: `Roof panels project ${achievedPerEnd.toFixed(4)} in beyond each wall. No fly rafter/outrigger load path or fastening detail is modeled. Review a supported rake projection before ordering or cutting.`,
    data: { projectionIn: achievedPerEnd, supportedByModel: false },
  });
  const geometricChecks = checks.filter((c) => !['roof.seam-backing', 'roof.deck-short', 'roof.deck-excess', 'roof.gable-edge-support'].includes(c.code));
  const hasError = geometricChecks.some((c) => c.severity === 'error');
  const hasWarn = geometricChecks.some((c) => c.severity === 'warning');
  const status: RoofModel['joint']['status'] = !assemblySupported ? 'unsupported' : hasError ? 'failed' : hasWarn ? 'verified-with-warning' : 'verified';
  const readinessBlocks: Array<{ code: string; message: string }> = [];
  for (const c of checks) if (c.severity === 'error' || ['roof.ridge-face-insufficient', 'roof.gable-edge-support'].includes(c.code)) readinessBlocks.push({ code: c.code, message: c.message });
  if (deckDeviation) readinessBlocks.push({ code: deltaPerEnd < 0 ? 'roof.deck-short' : 'roof.deck-excess', message: `Panel span deviation ${deltaPerEnd.toFixed(4)} in per gable is unresolved; choose and explicitly accept an option before ordering or cutting.` });
  if (unsupportedSeams.length) readinessBlocks.push({ code: 'roof.seam-backing', message: `${unsupportedSeams.length} panel seam(s) lack rafter backing; add blocking, adjust layout, or obtain a reviewed edge detail.` });
  const readiness: RoofReadiness = {
    ready: readinessBlocks.length === 0 && status !== 'failed' && status !== 'unsupported',
    geometricStatus: status,
    blocks: readinessBlocks,
    note: readinessBlocks.length === 0 ? 'Geometry, panel extent and seam backing are resolved for this scope; engineering/code/site approvals remain separate.' : 'Fabrication/ordering is held by the listed items. The geometric profile result is reported separately and no placeholder purchase is permitted.',
  };
  const roofAreaSqIn = 2 * slopePanelLength * roofDeckDepth;
  const gableHeight = ridgeApexTopY - wallTop;
  const blankLength = fabRight.blank.lengthIn;
  const qty = 2 * zPositions.length;
  const signedGaps: RoofModel['joint']['signedGaps'] = [
    { interface: 'Left rafter plumb face ↔ ridge board left face', signedGapIn: Math.min(...ridgePoly.map(p => p[0])) - Math.max(...leftPoly.map(p => p[0])), note: 'Profile X separation only. Installed contact requires a separate check.' },
    { interface: 'Right rafter plumb face ↔ ridge board right face', signedGapIn: Math.min(...rightPoly.map(p => p[0])) - Math.max(...ridgePoly.map(p => p[0])), note: 'Profile X separation only. Installed contact requires a separate check.' },
    { interface: 'Opposing rafters across ridge', signedGapIn: rafterRafterGap, note: 'Separated by the vertical ridge board thickness; no direct rafter-rafter contact.' },
    { interface: 'Roof sheathing left ↔ right at ridge gap (underside)', signedGapIn: ridgeGap, note: `Square-cut panel ends perpendicular to the roof plane; underside gap ${ridgeGap.toFixed(3)} in, top gap ${ridgeGapTop.toFixed(3)} in.` },
    { interface: 'Roof sheathing bottom ↔ rafter top plane', signedGapIn: 0, note: 'Design intent only. Contact along the rafter top plane (edge contact, no penetration).' },
    { interface: 'Gable sheathing top ↔ roof underside plane', signedGapIn: 0, note: 'Design intent only. Pentagon top edges follow roof underside; gable sits inside roof depth.' },
    { interface: 'Side-wall sheathing top ↔ rafter tail underside', signedGapIn: 0, note: 'Design intent only. Top edge trimmed to underside outside the plate; no square corner past the sloped interface.' },
    { interface: 'Rafter seat ↔ top-plate top', signedGapIn: 0, note: seatDetail === 'birdsmouth' ? `Design intent only. Horizontal seat bearing ${bearingWidth.toFixed(3)} in on plate top.` : 'NO verified bearing seat — line contact only.' },
  ];

  return {
    assembly, assemblySupported, assemblyMessage: assemblySupported ? 'Vertical ridge board: left/right rafters terminate on opposite faces of the board; finished profiles extruded through the actual rafter width.' : `Assembly "${assembly}" is unsupported by this geometry generator; only ridge-board is verified.`,
    pitchRisePerRun: pitchPer12, angleDeg, pitchRatio: m,
    roofDeckDepthIn: roofDeckDepth, buildingDepthIn: inp.D,
    datums: {
      supportSpanIn: S, supportLineLeftX: -halfS, supportLineRightX: halfS, ridgeCenterX: 0,
      wallTopY: wallTop, floorTopY: inp.floorTop, plateWidthIn: plateWidth, plateOuterFaceX: halfS,
      roofReferencePlane: 'Top face/top edge line of rafters',
      roofReferencePlaneDescription: seatDetail === 'birdsmouth'
        ? `Right slope top line y = ${ridgeApexTopY.toFixed(4)} − x·${m.toFixed(6)} (mirrored left); at ridge board face x=±${ridgeFaceX.toFixed(3)} top y=${ridgeTopY.toFixed(4)}; bottom edge crosses seat plane y=${wallTop.toFixed(3)} at x=±${(halfS - bearingWidth).toFixed(4)}.`
        : `Right slope top line y = ${ridgeApexTopY.toFixed(4)} − x·${m.toFixed(6)} (mirrored left); bottom line passes through plate outer top corner (±${halfS.toFixed(4)}, ${wallTop.toFixed(4)}).`,
      rafterTopPlaneApexY: ridgeApexTopY, eaveOuterXIn: eaveX, eaveOverhangFromWallSheathingIn: inp.sideOverhangIn,
    },
    rafter: {
      nominal: inp.rafterNominal, depthIn: D, thicknessIn: inp.rafterThicknessIn, verticalDepthIn: Dv, plumbFaceLengthIn: Dv,
      horizontalSpanIn: halfS - ridgeFaceX, slopeReferenceLengthIn: (halfS - ridgeFaceX) / cosA, stationDifferenceIn: D * tanA,
      count: zPositions.length, positionsZIn: zPositions, spacingIn: inp.rafterSpacingIn,
    },
    ridge: {
      nominal: inp.ridgeNominal, thicknessIn: ridgeThickness, depthIn: ridgeDepth, topY: ridgeTopY, bottomY: ridgeBottomY, faceXIn: ridgeFaceX, lengthIn: ridgeLength,
      contactDepthIn: contactDepth, requiredFaceDepthIn: requiredFace, faceDeficitIn: faceDeficit, contactRatio,
    },
    seat: {
      detail: seatDetail, plateWidthIn: plateWidth, bearingWidthIn: bearingWidth, requiredBearingIn: minBearing, bearingOk,
      notchDepthPerpIn: notchDepthPerp, notchDepthVerticalIn: notchDepthVertical, notchFraction: notchDepthPerp / D, maxNotchFraction, notchOk,
      heelHeightVerticalIn: topLineY(halfS) - wallTop, notchAreaSqIn: 0.5 * bearingWidth * (bearingWidth * m), seatPlaneY: wallTop,
    },
    sheathing: {
      thicknessIn: T_S, ridgeGapIn: ridgeGap, left: { polygon: sheathLeft, slopeLengthIn: slopePanelLength, areaSqIn: slopePanelLength * roofDeckDepth }, right: { polygon: sheathRight, slopeLengthIn: slopePanelLength, areaSqIn: slopePanelLength * roofDeckDepth },
      eavePlumbCutXIn: eaveX, ridgePlumbCutXIn: startR, slopeLengthIn: slopePanelLength,
    },
    covering: { thicknessIn: coverT, left: { polygon: coverLeft }, right: { polygon: coverRight } },
    gable: { polygon: gablePoly, heightIn: gableHeight, blankWidthIn: S, blankHeightIn: gableHeight, areaSqIn: Math.abs(polyArea(gablePoly)) },
    sideWallSheathing: { left: sideSheathLeft, right: sideSheathRight, topTrimNote: `Side-wall sheathing top edge is fitted to the rafter underside plane outside the plate: right top from (${halfS.toFixed(3)}, ${bottomLineY(halfS).toFixed(4)}) to (${(W / 2).toFixed(3)}, ${bottomLineY(W / 2).toFixed(4)}).` },
    installed: { left: leftPoly, right: rightPoly },
    rafterFabrication: { left: fabLeft, right: fabRight },
    ridgePolygon: ridgePoly,
    deck: {
      panelWidthIn: panelWidth, gapIn: panelGap, nStrips, panelsTotal: 2 * nStrips, wallDepthIn: inp.D, requestedPerEndIn: +requestedPerEnd.toFixed(6),
      targetDepthIn: +targetDepth.toFixed(6), actualRoofDepthIn: roofDeckDepth, achievedPerEndIn: +achievedPerEnd.toFixed(6),
      extraBeyondTargetPerEndIn: +deltaPerEnd.toFixed(6), deltaPerEndIn: +deltaPerEnd.toFixed(6),
      spanEquation: `${nStrips} x ${panelWidth.toFixed(4)} in + ${nStrips - 1} x ${panelGap.toFixed(4)} in open seam(s) = ${roofDeckDepth.toFixed(4)} in`,
      panelCentersZIn: panelCentersZ, seamPositionsZIn: seamPositionsZ, seamSupport, seamBacking,
      panelMaterialAreaSqIn: +(2 * nStrips * panelWidth * slopePanelLength).toFixed(4), coveredPlanAreaSqIn: +(2 * slopePanelLength * roofDeckDepth).toFixed(4),
      seamGapAreaSqIn: +(2 * slopePanelLength * (nStrips - 1) * panelGap).toFixed(4), options: deckOptions,
    },
    readiness,
    joint: {
      rafterRafterGapIn: rafterRafterGap, leftContactDepthIn: contactDepth, rightContactDepthIn: contactDepth, requiredContactDepthIn: requiredFace, contactRatio,
      rafterRidgeOverlapAreaLeftSqIn: overlapRL, rafterRidgeOverlapAreaRightSqIn: overlapRR, rafterRafterOverlapAreaSqIn: overlapRLR,
      rafterSheathingOverlapAreaLeftSqIn: overlapRSheathL, rafterSheathingOverlapAreaRightSqIn: overlapRSheathR,
      sheathingSheathingOverlapAreaSqIn: overlapSheathSheath, gableSheathingOverlapAreaSqIn: overlapGableSheath,
      wallSheathingRafterOverlapAreaSqIn: overlapWallSheathRafter, rafterPlateOverlapAreaSqIn: overlapPlateRafter, plateBearingWidthIn: bearingWidth,
      status, signedGaps,
    },
    metrics: {
      ridgeApexTopY, totalRiseAboveWallTopIn: ridgeApexTopY - wallTop, eaveTopY: topLineY(eaveX), eaveBottomY: bottomLineY(eaveX),
      rafterBlankLengthIn: blankLength, rafterQty: qty, roofAreaSqFt: roofAreaSqIn / 144, sheathingSlopeLengthIn: slopePanelLength,
      ridgeLengthIn: ridgeLength, gableHeightIn: gableHeight, totalRidgeTopY: ridgeTopY,
    },
    checks,
  };
}

// ---------------------------------------------------------------------------
// Independent geometric reference fixture (pure geometry regression; not a building prescription).
// 96 in support-line span centered at x=0, vertical board 1.5 in thick, depth 5.5 perpendicular,
// no overhang, no seat notch, no trim/stock allowance. Right top reference line y=(48−x)·p/12.
// ---------------------------------------------------------------------------
export interface ReferenceRafterResult {
  pitch: number; thetaDeg: number; riseToBoardFaceIn: number; referenceEdgeIn: number; plumbFaceIn: number; stationDifferenceIn: number;
  right: Pt[]; left: Pt[]; board: Pt[]; heightAboveSupport: number; topEdgeReference: string;
}
export function referenceRafterPair(pitchPer12: number, opts: { supportSpanIn?: number; ridgeThicknessIn?: number; depthIn?: number } = {}): ReferenceRafterResult {
  const S = opts.supportSpanIn ?? 96; const boardT = opts.ridgeThicknessIn ?? 1.5; const depth = opts.depthIn ?? 5.5;
  const m = pitchPer12 / 12; const theta = Math.atan(m); const cos = Math.cos(theta);
  const half = S / 2; const face = boardT / 2;
  const topAt = (x: number) => (half - x) * m; // right reference line
  const vertDepth = depth / cos;
  // Right rafter: vertical cuts at board face x=+face and reference station x=+half.
  const right: Pt[] = ensureCCW([
    [face, topAt(face)], [half, topAt(half)], [half, topAt(half) - vertDepth], [face, topAt(face) - vertDepth],
  ]);
  const left: Pt[] = ensureCCW(right.map(([x, y]) => [-x, y] as Pt));
  const board: Pt[] = ensureCCW([[-face, -vertDepth], [face, -vertDepth], [face, topAt(face)], [-face, topAt(face)]]);
  return {
    pitch: pitchPer12, thetaDeg: theta * 180 / Math.PI,
    riseToBoardFaceIn: topAt(face), referenceEdgeIn: (half - face) * Math.sqrt(1 + m * m), plumbFaceIn: depth * Math.sqrt(1 + m * m), stationDifferenceIn: depth * m,
    right, left, board, heightAboveSupport: topAt(0), topEdgeReference: 'top rafter reference line y=(S/2 − x)·p/12 on right; vertical plumb cuts at board faces x=±boardT/2 and reference stations x=±S/2',
  };
}

// ---------------------------------------------------------------------------
// Helpers used by the shed generator and analyzeCore to derive the same input.
// ---------------------------------------------------------------------------
export function shedSheathingSpec(project: { materialOverrides?: Array<{ target: string; thicknessIn?: number; material?: string; actualWidthIn?: number; actualLengthIn?: number }> }) {
  const ov = (project.materialOverrides ?? []).find((o) => o.target === 'shed.sheathing');
  const base = sheetSpec('osb', 0.4375);
  const thickness = ov?.thicknessIn ?? base.thickness;
  const auto = sheetSpec((ov?.material as 'osb' | undefined) ?? 'osb', thickness);
  return { ...auto, thickness, actualWidth: ov?.actualWidthIn ?? auto.actualWidth, actualLength: ov?.actualLengthIn ?? auto.actualLength };
}
export const ROOF_SHEET_WIDTH_IN = 47.875;
export const ROOF_PANEL_GAP_IN = 0.125;
export const ROOF_PANEL_TOL_IN = 0.875;
/** Keep both end rafters flush. Preserve the regular grid until the final bays. */
export function rafterStations(start: number, end: number, thickness: number, spacing: number): number[] {
  const span = end - start;
  if (![start, end, span, thickness, spacing].every(Number.isFinite) ||
      thickness <= 0 || spacing < thickness || span < 0) throw new RangeError('Invalid rafter spacing, thickness or span');
  if (span === 0) return [start];
  const bays = Math.ceil(span / spacing);
  if (bays > 100000 || bays * thickness > span) throw new RangeError('No supported non-overlapping rafter layout');
  const result = [start];
  for (let i = 1; i < bays; i++) {
    const regular = start + i * spacing;
    // Share a short remainder across the last bays instead of crowding the end pair.
    if (end - regular < (bays - i) * thickness) {
      const anchor = result[i - 1];
      for (let k = i; k < bays; k++) result.push(anchor + (end - anchor) * (k - i + 1) / (bays - i + 1));
      break;
    }
    result.push(regular);
  }
  result.push(end);
  return result;
}

/**
 * Explicit seam alignment is a real change to the paired rafters, not a virtual backing flag.
 * Keep flush end rafters. Use feasible seam centers as intermediate anchors, and solve each
 * interval independently to respect spacing and physical member width. Seams outside the
 * wall framing or too close to another anchor stay held by the ordinary support check.
 */
export function seamAlignedRafterStations(start: number, end: number, thickness: number, spacing: number, seams: number[], panelGap: number): number[] {
  const base = rafterStations(start, end, thickness, spacing);
  if (panelGap >= thickness || !seams.length) return base;
  const allowed = (thickness - panelGap) / 2;
  const anchors = [start, end];
  for (const seam of [...seams].sort((a, b) => a - b)) {
    if (!Number.isFinite(seam) || anchors.some(z => Math.abs(z - seam) <= allowed + 1e-9)) continue;
    if (seam <= start || seam >= end || anchors.some(z => Math.abs(z - seam) < thickness - 1e-9)) continue;
    anchors.push(seam);
  }
  anchors.sort((a, b) => a - b);
  const out = [anchors[0]];
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    const bays = Math.ceil((b - a) / spacing);
    if (bays < 1 || bays * thickness > b - a + 1e-9) return base;
    // Equal intervals on each anchored bay avoid the last pair being crowded together.
    for (let k = 1; k <= bays; k++) out.push(k === bays ? b : a + (b - a) * k / bays);
  }
  return out;
}

/** Open seams add span. The planning tolerance selects a candidate only, never adds material. */
export function roofDeckDepthFor(depth: number, actualWidth = ROOF_SHEET_WIDTH_IN, wallDepth = depth) {
  if (![depth, actualWidth, wallDepth].every(Number.isFinite) || actualWidth <= 0 || wallDepth <= 0 || depth < wallDepth)
    throw new RangeError('Invalid roof target, wall depth or sheet width');
  const gap = ROOF_PANEL_GAP_IN;
  const nStrips = Math.max(1, Math.ceil((depth - ROOF_PANEL_TOL_IN + gap) / (actualWidth + gap)));
  if (nStrips > 12) throw new RangeError('Roof needs more than 12 full strips per slope');
  const actualRoofDepth = nStrips * actualWidth + (nStrips - 1) * gap;
  const panelCenters = Array.from({ length: nStrips }, (_, i) => (i - (nStrips - 1) / 2) * (actualWidth + gap));
  return { nStrips, actualRoofDepth, panelCenters, gap, wallDepth, targetDepth: depth,
    requestedPerEnd: (depth - wallDepth) / 2, rakeOverhang: (actualRoofDepth - wallDepth) / 2,
    deltaPerEnd: (actualRoofDepth - depth) / 2 };
}

export interface ShedRoofParamsLike { [k: string]: unknown }
/** Shared derivation from a shed.gable node's params + project material override to RoofGeometryInput. */
export function roofInputFromShedParams(params: Record<string, unknown>, project: { materialOverrides?: Array<{ target: string; thicknessIn?: number; material?: string; actualWidthIn?: number; actualLengthIn?: number }> }, floorTop: number, wallTop: number, frameW: number, frameD: number): RoofGeometryInput {
  const num = (k: string, def: number) => { const n = typeof params[k] === 'number' ? params[k] as number : Number(params[k]); return Number.isFinite(n) ? n : def; };
  const str = (k: string, def: string) => (typeof params[k] === 'string' && params[k] ? String(params[k]) : def);
  const W = num('width', 96), D = num('depth', 96);
  const pitchPer12 = num('pitch', 3);
  const rafterNominal = str('rafterNominal', '2x6');
  const rafterSec = RAFTER_SECTIONS[rafterNominal] ?? RAFTER_SECTIONS['2x6'];
  const ridgeNominal = str('ridgeNominal', rafterNominal);
  const ridgeSec = RAFTER_SECTIONS[ridgeNominal] ?? rafterSec;
  const ridgeThickness = num('ridgeThickness', 1.5);
  const sheathing = shedSheathingSpec(project);
  const ovEndTarget = num('roofOverhangEnd', 0);
  const desiredDepth = D + 2 * ovEndTarget;
  const deck = roofDeckDepthFor(desiredDepth, sheathing.actualWidth, D);
  return {
    W, D, frameW, frameD, floorTop, wallTop, pitchPer12,
    rafterNominal, rafterDepthIn: rafterSec.width, rafterThicknessIn: 1.5,
    ridgeNominal, ridgeDepthIn: ridgeSec.width, ridgeThicknessIn: ridgeThickness,
    sheathingThicknessIn: sheathing.thickness, sideOverhangIn: num('roofOverhangSide', 12), roofDeckDepthIn: deck.actualRoofDepth, rafterSpacingIn: num('rafterSpacing', 16),
    requestedEndOverhangIn: ovEndTarget, roofPanelWidthIn: sheathing.actualWidth, roofPanelGapIn: ROOF_PANEL_GAP_IN,
    roofAssembly: str('roofAssembly', 'ridge-board') as RoofAssemblyMethod,
    roofSeamSupport: str('roofSeamSupport', 'regular') as RoofSeamSupport,
    rafterSeat: str('rafterSeat', 'birdsmouth') as RafterSeatDetail,
    tailCut: str('tailCut', 'plumb') as TailCutType,
    sheathingCoverThicknessIn: 0.12,
    sawKerfIn: typeof project === 'object' && project && 'preferences' in project ? Math.max(0, Number((project as any).preferences?.kerfIn ?? 0.125)) : 0.125,
    trimAllowanceIn: typeof project === 'object' && project && 'preferences' in project ? Math.max(0, Number((project as any).preferences?.trimAllowanceIn ?? 0)) : 0,
  };
}

/** Derive the roof model for a project with a shed.gable node (used by analysis/UI/drawings/audit evidence). */
export function roofModelForProject(project: any): RoofModel | undefined {
  const node = project?.design?.nodes?.find((n: any) => n.kind === 'component' && n.type === 'shed.gable');
  if (!node) return undefined;
  const p = { ...(node.params ?? {}) } as Record<string, unknown>;
  const sheathing = shedSheathingSpec(project);
  const T = sheathing.thickness;
  const W = Number.isFinite(Number(p.width)) ? Number(p.width) : 96;
  const D = Number.isFinite(Number(p.depth)) ? Number(p.depth) : 96;
  const wallHeight = Number.isFinite(Number(p.wallHeight)) ? Number(p.wallHeight) : 96;
  const floorSystem = typeof p.floorSystem === 'string' ? p.floorSystem : 'framed';
  // Must match buildShed floorTop derivation.
  const joistNominal = typeof p.joistNominal === 'string' ? p.joistNominal : '2x6';
  const floorTop = floorSystem === 'slab' ? 4.0 : 3.5 + nominalSection(joistNominal).width + 0.75;
  const frameW = W - 2 * T; const frameD = D - 2 * T; const wallTop = floorTop + wallHeight;
  return computeRoofModel(roofInputFromShedParams(p, project, floorTop, wallTop, frameW, frameD));
}

/** Ear-clipping triangulation of a simple polygon (returns vertex index triples, CCW). */
export function triangulatePolygon(input: Pt[]): Array<[number, number, number]> {
  const poly = ensureCCW(input);
  const n = poly.length; if (n < 3) return [];
  const idx: number[] = poly.map((_, i) => i);
  const out: Array<[number, number, number]> = [];
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const pointInTri = (p: Pt, a: Pt, b: Pt, c: Pt) => {
    const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p);
    return d1 >= -1e-9 && d2 >= -1e-9 && d3 >= -1e-9;
  };
  let guard = 0;
  while (idx.length > 3 && guard < 10000) {
    guard++;
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (cross(a, b, c) <= 1e-10) continue;
      let ear = true;
      for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (pointInTri(poly[j], a, b, c)) { ear = false; break; } }
      if (!ear) continue;
      out.push([ia, ib, ic]); idx.splice(k, 1); clipped = true; break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  else if (idx.length > 3) { for (let i = 1; i < idx.length - 1; i++) out.push([idx[0], idx[i], idx[i + 1]]); }
  return out;
}
