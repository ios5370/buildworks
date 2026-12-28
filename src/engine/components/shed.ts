import type { BuildResult, CutClass } from '../types';
import { Builder, GenContext, addAccessZone, boxFromExtents, doorSweepEnvelope, defaultSheetOps } from './helpers';
import type { ParamField } from './fields';
import { RAFTER_SECTIONS, sheetSpec, nominalSection } from '../catalog';
import { computeRoofModel, roofDeckDepthFor, polyBBox, type RoofGeometryInput, type RafterSeatDetail, type TailCutType, type RoofAssemblyMethod, type RoofSeamSupport } from '../roofGeometry';
import { clamp } from '../units';
import { planShedRearWindow, addShedWindowFraming, addWindowSheathing, addShedWindowFinish } from './shedWindow';

export const SHED_FIELDS: ParamField[] = [
  { key: 'width', label: 'Outer width', type: 'number', unit: 'in', min: 72, max: 192, step: 1, group: 'Footprint & height' },
  { key: 'depth', label: 'Outer depth', type: 'number', unit: 'in', min: 72, max: 192, step: 1, group: 'Footprint & height' },
  { key: 'wallHeight', label: 'Wall height (floor to top plate)', type: 'number', unit: 'in', min: 72, max: 120, step: 1, group: 'Footprint & height', help: 'Must fit the door + jack/rough opening + header + top plates. 96 in is typical for an 80 in door.' },
  { key: 'pitch', label: 'Roof pitch (rise per 12 run)', type: 'number', unit: 'in/12 in', min: 0.5, max: 12, step: 0.5, group: 'Roof', help: 'Exact rise per 12 units run, e.g. 4.5 means 4.5 in rise per 12 in run (4.5:12). The Roof joint panel also has a live pitch slider and section.' },
  { key: 'roofStyle', label: 'Roof style', type: 'select', options: [{ value: 'gable', label: 'Gable (ridge front-to-back)' }], group: 'Roof' },
  { key: 'roofAssembly', label: 'Roof construction method', type: 'select', options: [{ value: 'ridge-board', label: 'Vertical ridge board (verified geometry)' }, { value: 'structural-ridge-beam', label: 'Structural ridge beam (UNSUPPORTED - engineered design required)' }, { value: 'rafter-pair-direct', label: 'Paired rafters meeting directly (UNSUPPORTED detail)' }, { value: 'beam-supported', label: 'Rafters above a beam (UNSUPPORTED)' }, { value: 'engineered-truss', label: 'Engineered truss (UNSUPPORTED)' }], group: 'Roof', help: 'Selecting another method produces an explicit unsupported error; it does not silently keep the ridge-board joint.' },
  { key: 'rafterNominal', label: 'Rafter size', type: 'select', options: [{ value: '2x4', label: '2 x 4' }, { value: '2x6', label: '2 x 6' }, { value: '2x8', label: '2 x 8' }, { value: '2x10', label: '2 x 10' }], group: 'Roof' },
  { key: 'ridgeNominal', label: 'Ridge board size', type: 'select', options: [{ value: '2x4', label: '2 x 4 (3.5 in deep)' }, { value: '2x6', label: '2 x 6 (5.5 in deep)' }, { value: '2x8', label: '2 x 8 (7.25 in deep)' }, { value: '2x10', label: '2 x 10 (9.25 in deep)' }], group: 'Roof', help: 'Ridge face depth must cover the rafter plumb face; a short face is flagged, not hidden.' },
  { key: 'ridgeThickness', label: 'Ridge board thickness (actual)', type: 'number', unit: 'in', min: 1.5, max: 3, step: 1.5, group: 'Roof', help: '1.5 in single board or 3.0 in built-up; shifts rafter plumb-cut planes and shortening stations.' },
  { key: 'rafterSeat', label: 'Rafter support detail', type: 'select', options: [{ value: 'birdsmouth', label: 'Birdsmouth seat + heel notch on plate top (derived)' }, { value: 'unnotched', label: 'Unnotched / hanger bearing (UNRESOLVED without listed hanger)' }], group: 'Roof' },
  { key: 'tailCut', label: 'Rafter tail cut', type: 'select', options: [{ value: 'plumb', label: 'Plumb tail cut (vertical fascia face)' }, { value: 'square', label: 'Square tail cut (perpendicular to rafter edges)' }], group: 'Roof' },
  { key: 'rafterSpacing', label: 'Rafter spacing', type: 'number', unit: 'in o.c.', min: 12, max: 24, step: 4, group: 'Roof' },
  { key: 'roofSeamSupport', label: 'Panel seam support layout', type: 'select', options: [{value:'regular',label:'Regular rafter stations (check seam backing)'},{value:'align-seams',label:'Align paired rafters to panel seams'}], group: 'Roof', help: 'Explicit redesign: materialize actual rafters at supportable seams and recalculate spacing, stock and fastening allowances. Unsupported seams remain held.' },
  { key: 'roofOverhangSide', label: 'Eave overhang (each side)', type: 'number', unit: 'in', min: 0, max: 24, step: 1, group: 'Roof' },
  { key: 'roofOverhangEnd', label: 'Rake overhang target (front/back)', type: 'number', unit: 'in', min: 0, max: 36, step: 0.25, group: 'Roof', help: 'Requested projection per gable; open-seam panel span may differ from the target and is reported explicitly before acceptance. 0 requests a flush gable. Larger values may force a rip or add a full-width strip overhang.' },
  { key: 'floorSystem', label: 'Foundation / floor', type: 'select', options: [{ value: 'framed', label: 'Framed wood floor on skids' }, { value: 'slab', label: 'Concrete slab on grade (conceptual)' }], group: 'Floor & framing' },
  { key: 'joistNominal', label: 'Floor joist size', type: 'select', options: [{ value: '2x6', label: '2 x 6' }, { value: '2x8', label: '2 x 8' }, { value: '2x10', label: '2 x 10' }, { value: '2x12', label: '2 x 12' }], group: 'Floor & framing' },
  { key: 'joistSpacing', label: 'Floor joist spacing', type: 'number', unit: 'in o.c.', min: 12, max: 24, step: 4, group: 'Floor & framing' },
  { key: 'studSpacing', label: 'Wall stud spacing', type: 'number', unit: 'in o.c.', min: 12, max: 24, step: 4, group: 'Floor & framing' },
  { key: 'doorWidth', label: 'Door width', type: 'number', unit: 'in', min: 30, max: 48, step: 1, group: 'Door' },
  { key: 'doorHeight', label: 'Door height', type: 'number', unit: 'in', min: 72, max: 84, step: 1, group: 'Door' },
  { key: 'doorOffset', label: 'Door center offset from middle', type: 'number', unit: 'in', min: -60, max: 60, step: 1, group: 'Door' },
  { key: 'doorHingeSide', label: 'Door hinge side (viewed from outside)', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }], group: 'Door' },
  { key: 'doorSwingAngle', label: 'Door opening angle', type: 'number', unit: 'deg', min: 85, max: 110, step: 5, group: 'Door' },
  { key: 'windowProduct', label: 'Rear wall window (documented size, installation held)', type:'select', options:[{value:'none',label:'No rear window'},{value:'andersen-100-sh-2030',label:'Andersen 100 single-hung 2030 (24 × 36 in minimum R.O.)'},{value:'andersen-100-sh-3030',label:'Andersen 100 single-hung 3030 (36 × 36 in minimum R.O.)'}],group:'Rear window' },
  { key: 'windowOffsetIn', label: 'Window center offset from middle', type:'number', unit:'in', min:-90,max:90,step:1,group:'Rear window' },
  { key: 'windowSillIn', label: 'Rough sill above floor', type:'number',unit:'in',min:12,max:60,step:.25,group:'Rear window' },
  { key: 'windowAllowanceIn',label:'Additional rough opening width and height (per product detail)',type:'number',unit:'in',min:0,max:2,step:.125,group:'Rear window' },
  { key:'windowHeaderNominal',label:'Provisional header section (load review required)',type:'select',options:[{value:'2x6',label:'Double 2x6 (NOT load verified)'},{value:'2x8',label:'Double 2x8 (NOT load verified)'},{value:'2x10',label:'Double 2x10 (NOT load verified)'}],group:'Rear window' },
];

const T_DECK = 0.75;
const GAP = 0.125;
const PANEL_TOL = 0.875; // corner/trim allowance for actual undersized 4x8 sheathing

interface SplitPiece {
  w: number;
  l: number;
}

/** Guillotine sheet split: strips across width (≤48), segments along length (≤96). */
export function splitSheetRect(width: number, length: number, maxW = 48, maxL = 96): SplitPiece[] {
  const widths: number[] = [];
  let remW = width;
  while (remW > 1e-6) {
    const w = Math.min(maxW, remW);
    widths.push(w);
    remW -= w;
  }
  const lengths: number[] = [];
  let remL = length;
  while (remL > 1e-6) {
    const l = Math.min(maxL, remL);
    lengths.push(l);
    remL -= l;
  }
  const pieces: SplitPiece[] = [];
  for (const w of widths) for (const l of lengths) pieces.push({ w, l });
  return pieces;
}

export function wallPanelPlan(requiredWidth: number, fullW: number, gap = GAP, tol = PANEL_TOL) {
  let nFull = 0;
  for (let n = 1; n <= 6; n++) {
    const total = n * fullW + (n - 1) * gap;
    if (total <= requiredWidth + tol + 1e-6) nFull = n;
  }
  if (nFull === 0) nFull = 1;
  let coverage = nFull * fullW + (nFull - 1) * gap;
  let fillerWidth = 0;
  if (coverage < requiredWidth - tol) {
    const remainder = requiredWidth - coverage;
    fillerWidth = Math.max(0, remainder - gap);
    coverage += gap + fillerWidth;
  }
  return { nFull, fillerWidth, coverage };
}

function linearPositions(start: number, end: number, spacing: number): number[] {
  const out: number[] = [start];
  for (let x = start + spacing; x < end - 1.0; x += spacing) out.push(x);
  if (end - out[out.length - 1] > 1.0) out.push(end);
  return out;
}

/** Planning fastener count for a rectangular sheathed panel: edge/perimeter @6 in o.c., field @12 in o.c. (conservative, not a sealed schedule). */
function sheathingFasteners(wIn: number, hIn: number): number {
  const edgeBandArea = wIn * hIn - Math.max(0, wIn - 12) * Math.max(0, hIn - 12);
  const perimeter = 2 * (wIn + hIn);
  return Math.ceil(perimeter / 6 + edgeBandArea / 72 + Math.max(0, wIn - 12) * Math.max(0, hIn - 12) / 144);
}

function triangleFasteners(baseIn: number, riseIn: number): number {
  const side = Math.hypot(baseIn / 2, riseIn);
  const perimeter = baseIn + 2 * side;
  const area = 0.5 * baseIn * riseIn;
  return Math.ceil(perimeter / 6 + area / 144);
}

export function buildShed(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const W = b.num(params, 'width', 96, 72, 192);
  const D = b.num(params, 'depth', 96, 72, 192);
  const wallHeight = b.num(params, 'wallHeight', 96, 72, 120);
  const pitchPer12 = clamp(b.num(params, 'pitch', 3, 0.5, 12), 0.5, 12);
  const pitch = pitchPer12 / 12;
  const roofStyle = b.str(params, 'roofStyle', 'gable', ['gable'] as const);
  const rafterNominal = b.str(params, 'rafterNominal', '2x6', ['2x4', '2x6', '2x8', '2x10'] as const);
  const roofAssembly = b.str(params, 'roofAssembly', 'ridge-board', ['ridge-board', 'structural-ridge-beam', 'rafter-pair-direct', 'beam-supported', 'engineered-truss'] as const) as RoofAssemblyMethod;
  const ridgeNominal = b.str(params, 'ridgeNominal', rafterNominal, ['2x4', '2x6', '2x8', '2x10'] as const);
  const ridgeThickness = b.num(params, 'ridgeThickness', 1.5, 1.5, 3);
  const rafterSeat = b.str(params, 'rafterSeat', 'birdsmouth', ['birdsmouth', 'unnotched'] as const) as RafterSeatDetail;
  const tailCut = b.str(params, 'tailCut', 'plumb', ['plumb', 'square'] as const) as TailCutType;
  const rafterSpacing = b.num(params, 'rafterSpacing', 16, 12, 24);
  const roofSeamSupport = b.str(params, 'roofSeamSupport', 'regular', ['regular', 'align-seams'] as const) as RoofSeamSupport;
  const ovSide = b.num(params, 'roofOverhangSide', 12, 0, 24);
  const ovEndTarget = b.num(params, 'roofOverhangEnd', 0, 0, 36);
  const floorSystem = b.str(params, 'floorSystem', 'framed', ['framed', 'slab'] as const);
  const joistNominal = b.str(params, 'joistNominal', '2x6', ['2x6', '2x8', '2x10', '2x12'] as const);
  const joistSpacing = b.num(params, 'joistSpacing', 16, 12, 24);
  const studSpacing = b.num(params, 'studSpacing', 16, 12, 24);
  const doorWidth = b.num(params, 'doorWidth', 36, 30, 48);
  const doorHeight = b.num(params, 'doorHeight', 80, 72, 84);
  const doorOffsetRaw = b.num(params, 'doorOffset', 0, -60, 60);
  const doorHingeSide = b.str(params, 'doorHingeSide', 'left', ['left', 'right'] as const);
  const doorAngle = b.num(params, 'doorSwingAngle', 95, 85, 110);
  const p = (s: string) => `shed-${s}`;
  const ctxName = ctx.componentName;

  // Material dependency: sheathing thickness/actual panel size comes from the typed sheet spec,
  // optionally overridden by a catalog edit, field measurement or store substitution.
  const osbOverride = (ctx.project.materialOverrides ?? []).find((o) => o.target === 'shed.sheathing');
  const baseOsbSpec = sheetSpec('osb', 0.4375);
  const ovThickness = osbOverride?.thicknessIn ?? baseOsbSpec.thickness;
  const autoOsbSpec = sheetSpec((osbOverride?.material as 'osb' | undefined) ?? 'osb', ovThickness);
  const osb = {
    ...autoOsbSpec,
    thickness: ovThickness,
    actualWidth: osbOverride?.actualWidthIn ?? autoOsbSpec.actualWidth,
    actualLength: osbOverride?.actualLengthIn ?? autoOsbSpec.actualLength,
    purchaseKey: osbOverride?.productKey ?? autoOsbSpec.purchaseKey,
  };
  const T_SHEATH = osb.thickness;
  if (osbOverride) {
    b.check(
      'shed.sheathing-override',
      'info',
      'inventory',
      'Sheathing material override is active',
      `Shed sheathing uses ${osbOverride.source.replace('-', ' ')} override: ${ovThickness.toFixed(4)} in modeled thickness, actual panel ${osb.actualWidth.toFixed(3)} x ${osb.actualLength.toFixed(3)} in, purchase item "${osb.purchaseKey}". Frame outside dimensions, panel coverage, cut list, stock, pricing, steps and drawings recompute from this spec. Confirm the product's thickness/span rating and recheck fastener schedules; a different panel is not a thickness-only swap.`,
      { thicknessIn: ovThickness, actualWidthIn: osb.actualWidth, actualLengthIn: osb.actualLength, source: osbOverride.source, productKey: osb.purchaseKey },
    );
  }

  const frameW = W - 2 * T_SHEATH;
  const frameD = D - 2 * T_SHEATH;
  const roughHalf = doorWidth / 2 + 1.0;
  const doorOffset = clamp(doorOffsetRaw, -(frameW / 2 - roughHalf - 8), frameW / 2 - roughHalf - 8);
  if (Math.abs(doorOffset - doorOffsetRaw) > 0.01) {
    b.check('shed.door-offset-clamped', 'warning', 'geometry', 'Door offset adjusted', `Door center offset clamped to ${doorOffset.toFixed(2)} in so the rough opening fits inside the front wall.`);
  }
  const dX0 = doorOffset - roughHalf;
  const dX1 = doorOffset + roughHalf;
  const doorTop = doorHeight; // above finished floor

  // -------------------------------------------------------------------------
  // Floor system
  // -------------------------------------------------------------------------
  let floorTop: number;
  const floorParts: string[] = [];
  const floorStepId = p('floor');
  let skidCount = 0;
  let skidSpacing = 0;
  let deckFastenerCount = 0;
  let deckPanelPieceCount = 0;
  let joistSkidConnections = 0;
  const joistSec = nominalSection(joistNominal);
  const joistH = joistSec.width;
  let floorDeckPartIds: string[] = [];

  if (floorSystem === 'framed') {
    const skidH = 3.5;
    skidCount = Math.min(6, Math.max(2, Math.ceil(W / 48) + 1));
    skidSpacing = (W - 3.5) / (skidCount - 1);
    const skidPart = b.linearPart(`${ctxName} 4x4 floor skids`, 'treated-lumber', '4x4', D, skidCount, { id: p('skids'), installStepId: floorStepId, solidIds: [] });
    floorParts.push(skidPart);
    for (let i = 0; i < skidCount; i++) {
      const x = -W / 2 + 1.75 + i * skidSpacing;
      b.addSolid({
        id: p(`s-skid-${i}`),
        name: `Floor skid ${i + 1}`,
        role: 'skid',
        center: [x, skidH / 2, 0],
        size: [3.5, skidH, D],
        materialId: 'treated-lumber',
        partIds: [skidPart],
      });
    }
    const jPos = linearPositions(-D / 2 + 0.75, D / 2 - 0.75, joistSpacing);
    const joistPart = b.linearPart(`${ctxName} floor joists (${joistNominal})`, 'lumber', joistNominal, W, jPos.length, { id: p('joists'), installStepId: floorStepId });
    floorParts.push(joistPart);
    const joistY = skidH + joistH / 2;
    jPos.forEach((z, i) => {
      b.addSolid({
        id: p(`s-joist-${i}`),
        name: `Floor joist ${i + 1}`,
        role: 'joist',
        center: [0, joistY, z],
        size: [W, joistH, joistSec.thickness],
        materialId: 'lumber',
        partIds: [joistPart],
      });
    });
    floorTop = skidH + joistH + T_DECK;
    // Plywood deck split into strip-based rectangular pieces (≤48 wide, ≤96 long)
    const pieces = splitSheetRect(W, D, 48, 96);
    const groups = new Map<string, { w: number; l: number; qty: number }>();
    for (const pc of pieces) {
      const key = `${pc.w.toFixed(4)}x${pc.l.toFixed(4)}`;
      const g = groups.get(key);
      if (g) g.qty++;
      else groups.set(key, { w: pc.w, l: pc.l, qty: 1 });
    }
    // Deck fastening takeoff: each panel is screwed to every joist it crosses; perimeter lines @6 in o.c., interior lines @12 in o.c.
    joistSkidConnections = jPos.length * skidCount;
    for (const [, g] of groups) {
      deckPanelPieceCount += g.qty;
      const edgeLines = Math.min(2, jPos.length);
      const interiorLines = Math.max(0, jPos.length - edgeLines);
      const perPiece = edgeLines * Math.ceil(g.w / 6) + interiorLines * Math.ceil(g.w / 12);
      deckFastenerCount += perPiece * g.qty;
    }
    for (const [key, g] of groups) {
      const ops = defaultSheetOps(g.w, g.l, 'plywood', T_DECK);
      const pid = b.sheetPart(
        `${ctxName} floor deck panel ${fmtDim(g.w)} x ${fmtDim(g.l)}`,
        'plywood',
        T_DECK,
        g.w,
        g.l,
        g.qty,
        { id: p(`deck-${key}`), installStepId: floorStepId, cutOps: ops, canRotate: false, note: ops.includes('rip') ? 'Requires a longitudinal rip in the sheet.' : undefined },
      );
      floorParts.push(pid);
      floorDeckPartIds.push(pid);
    }
    b.addSolid({
      id: p('s-deck'),
      name: 'Floor deck',
      role: 'floor',
      center: [0, floorTop - T_DECK / 2, 0],
      size: [W, T_DECK, D],
      materialId: 'plywood',
      partIds: floorDeckPartIds,
    });
    b.addStep({
      id: floorStepId,
      title: 'Set out and build framed floor',
      instruction: `Level ${skidCount} 4x4 treated skids on compacted, drained gravel or solid blocking. Cut ${jPos.length} ${joistNominal} joists to ${W.toFixed(3)} in and fasten at ${joistSpacing} in on center, then lay the ${T_DECK} in plywood deck with 1/8 in panel gaps and fasten to every joist. ${groups.size ? `Deck panel pieces are listed in the cut list (check the Cut plan for sheet nesting).` : ''}`,
      tools: ['circular-saw', 'drill-driver', 'tape-measure', 'level', 'square', 'hammer', 'sawhorses'],
      hardware: ['exterior-screws-5lb', 'structural-screws-50'],
      partIds: floorParts,
      checkMeasurement: `Floor footprint ${W.toFixed(3)} x ${D.toFixed(3)} in; perimeter joists level within 1/8 in; deck top at ${floorTop.toFixed(3)} in above grade datum.`,
      caution: 'The grade datum (y = 0) is the top of the support surface under skids. Confirm local frost depth, drainage, and skid bearing before building.',
    });
    b.addModel({
      kind: 'floor-joists',
      id: p('floor-joists-model'),
      name: 'Floor joists',
      spanIn: skidSpacing,
      spacingIn: joistSpacing,
      nominal: joistNominal,
      liveLoadPsf: b.project.loads.floorLiveLoadPsf,
      deadLoadPsf: 10,
      limitDivisor: 360,
    });
  } else {
    // Concrete slab on grade (conceptual)
    const slabT = 4;
    const baseT = 4;
    floorTop = slabT;
    const concreteCf = (W * D * slabT) / 1728;
    const baseCf = (W * D * baseT) / 1728;
    b.addItem({ itemKey: 'concrete-mix-80lb', qty: Math.ceil(concreteCf / 0.6), description: `Concrete mix for ${ctxName} slab (${concreteCf.toFixed(1)} cu ft)`, moduleId: ctx.componentId });
    b.addItem({ itemKey: 'paver-base-0.5cf', qty: Math.ceil(baseCf / 0.5), description: `Compacted base for ${ctxName} slab`, moduleId: ctx.componentId });
    b.addSolid({
      id: p('s-slab'),
      name: 'Concrete slab (4 in conceptual)',
      role: 'floor',
      center: [0, slabT / 2, 0],
      size: [W, slabT, D],
      color: '#9d9d99',
      weightLb: concreteCf * 145,
      partIds: [],
    });
    b.addStep({
      id: floorStepId,
      title: 'Prepare base and place concrete slab (conceptual)',
      instruction: `Excavate and compact a level ${baseT} in base extending beyond the slab, install forms and any required reinforcement/vapor retarder, and place a nominal ${slabT} in slab with a troweled level top at the datum. Anchor the treated sill/bottom plates to the slab with approved anchors per local code.`,
      tools: ['tape-measure', 'level', 'square', 'float', 'concrete tools or hired crew', 'hammer drill'],
      hardware: ['concrete-mix-80lb', 'paver-base-0.5cf', 'structural-screws-50'],
      partIds: [],
      checkMeasurement: `Slab ${W.toFixed(2)} x ${D.toFixed(2)} in, level within 1/8 in over 10 ft, top at datum y = 0.`,
      reviewPoint: true,
      caution: `Conceptual slab only: ${concreteCf.toFixed(2)} cu ft (about ${(concreteCf / 27).toFixed(2)} cu yd) of concrete. Frost depth, reinforcement, vapor barrier, anchorage, and slab thickness must be confirmed for the actual site. Bag counts assume 0.6 cu ft yield per 80 lb bag.`,
    });
    b.check(
      'shed.slab-assumptions',
      'warning',
      'code',
      'Slab foundation requires local review',
      'The slab-on-grade option is conceptual. Frost-protected depth, reinforcement, vapor retarder, anchorage, drainage, and inspection requirements must be confirmed with the local building authority. No slab check implies approval.',
      { slabThicknessIn: slabT, concreteCuFt: +concreteCf.toFixed(2) },
    );
  }

  const wallTop = floorTop + wallHeight;
  const wallBottomTop = floorTop + 1.5;
  const studTop = wallTop - 3.0;
  const studH = studTop - wallBottomTop;

  if (studTop - (floorTop + doorTop + 5.5) < 0.01) {
    b.check(
      'shed.door-header-clash',
      'error',
      'geometry',
      'Door header does not fit under top plates',
      `Wall height ${wallHeight.toFixed(1)} in cannot fit a ${doorHeight} in door + ${5.5} in double 2x6 header + plates. Increase wall height to at least ${(doorTop + 1.5 + 5.5 + 3.0).toFixed(1)} in (e.g. 96 in).`,
      { wallHeight, doorHeight, requiredWallHeight: doorTop + 1.5 + 5.5 + 3.0 },
    );
  }
  if (pitch < 2 / 12) {
    b.check('shed.roof-pitch-low', 'warning', 'code', 'Low roof pitch', `Pitch ${(pitch * 12).toFixed(1)}:12 is below the typical 2:12 minimum for asphalt shingles. Use a roofing system approved for low slopes or increase pitch.`, { pitch: +(pitch * 12).toFixed(2) });
  }

  // -------------------------------------------------------------------------
  // Wall framing
  // -------------------------------------------------------------------------
  const fbPositions = linearPositions(-frameW / 2 + 0.75, frameW / 2 - 0.75, studSpacing);
  const inDoorZone = (x: number) => x > dX0 - 3.0 && x < dX1 + 3.0;
  const frontRegular = fbPositions.filter((x) => !inDoorZone(x));
  const windowPlanResult = planShedRearWindow(params, frameW, floorTop, studTop, fbPositions);
  const rearWindow = windowPlanResult.plan;
  if (windowPlanResult.error) b.check('shed.window-fit','error','geometry','Rear window opening cannot be modeled',windowPlanResult.error);
  const backRegular = rearWindow?.regularXs ?? fbPositions;
  const sidePositionsAll = linearPositions(-frameD / 2 + 0.75, frameD / 2 - 0.75, studSpacing);
  const sideRegular = sidePositionsAll.filter((z) => Math.abs(z - (-frameD / 2 + 0.75)) > 2.2 && Math.abs(z - (frameD / 2 - 0.75)) > 2.2);
  const jackH = Math.max(1, doorTop - 1.5);
  const headerH = 5.5;
  const headerTop = floorTop + doorTop + headerH;
  const crippleH = studTop - headerTop;
  const cripplePositions = crippleH > 1.0 ? fbPositions.filter((x) => x > dX0 + 1.0 && x < dX1 - 1.0) : [];
  const kingCount = 4;
  const fullStudCount = frontRegular.length + backRegular.length + 2 * sideRegular.length + kingCount;
  const headerLen = 2 * roughHalf + 3.0;
  const sidePlateLen = frameD - 7.0;
  const frontLeftLen = dX0 - (-frameW / 2);
  const frontRightLen = frameW / 2 - dX1;

  // Plates
  const bottomBackPart = b.linearPart(`${ctxName} treated bottom plate — back`, 'treated-lumber', '2x4', frameW, 1, { id: p('plate-bottom-back'), installStepId: p('walls') });
  const bottomSidesPart = b.linearPart(`${ctxName} treated bottom plate — sides`, 'treated-lumber', '2x4', sidePlateLen, 2, { id: p('plate-bottom-sides'), installStepId: p('walls') });
  const bottomFrontLParts = frontLeftLen > 0.5 ? [b.linearPart(`${ctxName} treated bottom plate — front left of door`, 'treated-lumber', '2x4', frontLeftLen, 1, { id: p('plate-bottom-front-l'), installStepId: p('walls') })] : [];
  const bottomFrontRParts = frontRightLen > 0.5 ? [b.linearPart(`${ctxName} treated bottom plate — front right of door`, 'treated-lumber', '2x4', frontRightLen, 1, { id: p('plate-bottom-front-r'), installStepId: p('walls') })] : [];
  const topFBPart = b.linearPart(`${ctxName} double top plate — front/back`, 'lumber', '2x4', frameW, 4, { id: p('plate-top-fb'), installStepId: p('walls') });
  const topSidePart = b.linearPart(`${ctxName} double top plate — sides`, 'lumber', '2x4', sidePlateLen, 4, { id: p('plate-top-sides'), installStepId: p('walls') });
  // Studs
  const fullStudPart = b.linearPart(`${ctxName} full-height wall studs & kings (2x4)`, 'lumber', '2x4', studH, fullStudCount, { id: p('studs-full'), installStepId: p('walls') });
  const jackPart = b.linearPart(`${ctxName} door jack studs (2x4)`, 'lumber', '2x4', jackH, 2, { id: p('studs-jacks'), installStepId: p('walls') });
  const cripplePart = cripplePositions.length ? b.linearPart(`${ctxName} cripple studs above door header (2x4)`, 'lumber', '2x4', crippleH, cripplePositions.length, { id: p('studs-cripples'), installStepId: p('walls') }) : undefined;
  const headerPart = b.linearPart(`${ctxName} door header — double 2x6`, 'lumber', '2x6', headerLen, 2, { id: p('door-header'), installStepId: p('walls') });

  const windowFramingParts = rearWindow ? addShedWindowFraming(b, rearWindow, wallBottomTop, studTop, frameD / 2 - 1.75) : [];
  const wallPartIds = [bottomBackPart, bottomSidesPart, ...bottomFrontLParts, ...bottomFrontRParts, topFBPart, topSidePart, fullStudPart, jackPart, ...(cripplePart ? [cripplePart] : []), headerPart, ...windowFramingParts];

  // Step
  const wallsStep = b.addStep({
    id: p('walls'),
    title: 'Frame shed walls',
    instruction: `Snap chalk lines on the deck for the ${frameW.toFixed(3)} x ${frameD.toFixed(3)} in frame. Assemble four walls flat: treated bottom plates, double top plates, studs at ${studSpacing} in o.c.; frame the ${doorWidth} x ${doorHeight} in door rough opening with king and jack studs and a double 2x6 header. Raise and brace walls plumb, square, and with matching diagonals. Fasten bottom plates to the floor/deck.${rearWindow ? ' Rear window framing is included as draft stock only; resolve header load, bracing and opening support before assembly.' : ''}`,
    tools: ['circular-saw', 'drill-driver', 'hammer', 'square', 'level', 'tape-measure', 'chalk line', 'ladder', 'sawhorses'],
    hardware: ['structural-screws-50', 'exterior-screws-5lb', 'wood-glue-16oz', 'framing-nails-16d-1lb'],
    partIds: wallPartIds,
    dependsOn: [floorStepId],
    checkMeasurement: `Frame outside ${frameW.toFixed(3)} x ${frameD.toFixed(3)} in; walls plumb within 1/8 in; top plates level within 1/4 in across diagonals; rough opening width ${(2 * roughHalf).toFixed(2)} in x height ${doorTop.toFixed(2)} in.`,
    caution: 'Plates must be straight and not cupped. Use approved connectors/anchors at bottom plates; follow local high-wind and uplift requirements.',
    temporarySupport: 'Brace each wall with at least two diagonal braces before releasing it.',
  });

  const addLumber = (id: string, name: string, role: BuildResult['solids'][number]['role'], xc: number, yc: number, zc: number, sx: number, sy: number, sz: number, materialId: string, partIds: string[]) => {
    b.addSolid({ id, name, role, center: [xc, yc, zc], size: [sx, sy, sz], materialId, partIds });
  };

  const addPrismSolid = (id: string, name: string, role: BuildResult['solids'][number]['role'], poly: Array<[number, number]>, zc: number, thicknessZ: number, materialId: string | undefined, partIds: string[], extra: Record<string, unknown> = {}) => {
    const bb = polyBBox(poly);
    const profile = poly.map(([x, y]) => [x - bb.cx, y - bb.cy] as [number, number]);
    b.addSolid({ id, name, role, shape: 'prism', profile, center: [bb.cx, bb.cy, zc], size: [bb.w, bb.h, thicknessZ], materialId, partIds, ...extra } as any);
  };

  const zFrontStud = -frameD / 2 + 1.75;
  const zBackStud = frameD / 2 - 1.75;
  const xSideStud = frameW / 2 - 1.75;

  // Bottom plates
  addLumber(p('s-bp-back'), 'Back bottom plate', 'plate', 0, floorTop + 0.75, zBackStud, frameW, 1.5, 3.5, 'treated-lumber', [bottomBackPart]);
  addLumber(p('s-bp-front-l'), 'Front bottom plate (left of door)', 'plate', (-frameW / 2 + dX0) / 2, floorTop + 0.75, zFrontStud, Math.max(0.1, frontLeftLen), 1.5, 3.5, 'treated-lumber', bottomFrontLParts);
  addLumber(p('s-bp-front-r'), 'Front bottom plate (right of door)', 'plate', (dX1 + frameW / 2) / 2, floorTop + 0.75, zFrontStud, Math.max(0.1, frontRightLen), 1.5, 3.5, 'treated-lumber', bottomFrontRParts);
  addLumber(p('s-bp-left'), 'Left bottom plate', 'plate', -xSideStud, floorTop + 0.75, 0, 3.5, 1.5, sidePlateLen, 'treated-lumber', [bottomSidesPart]);
  addLumber(p('s-bp-right'), 'Right bottom plate', 'plate', xSideStud, floorTop + 0.75, 0, 3.5, 1.5, sidePlateLen, 'treated-lumber', [bottomSidesPart]);
  // Top plates (double)
  for (let layer = 0; layer < 2; layer++) {
    const yc = wallTop - 3.0 + 0.75 + layer * 1.5;
    addLumber(p(`s-tp-front-${layer}`), 'Front top plate', 'plate', 0, yc, zFrontStud, frameW, 1.5, 3.5, 'lumber', [topFBPart]);
    addLumber(p(`s-tp-back-${layer}`), 'Back top plate', 'plate', 0, yc, zBackStud, frameW, 1.5, 3.5, 'lumber', [topFBPart]);
    addLumber(p(`s-tp-left-${layer}`), 'Left top plate', 'plate', -xSideStud, yc, 0, 3.5, 1.5, sidePlateLen, 'lumber', [topSidePart]);
    addLumber(p(`s-tp-right-${layer}`), 'Right top plate', 'plate', xSideStud, yc, 0, 3.5, 1.5, sidePlateLen, 'lumber', [topSidePart]);
  }
  // Studs (regular)
  frontRegular.forEach((x, i) => addLumber(p(`s-stud-front-${i}`), 'Front wall stud', 'stud', x, wallBottomTop + studH / 2, zFrontStud, 1.5, studH, 3.5, 'lumber', [fullStudPart]));
  backRegular.forEach((x, i) => addLumber(p(`s-stud-back-${i}`), 'Back wall stud', 'stud', x, wallBottomTop + studH / 2, zBackStud, 1.5, studH, 3.5, 'lumber', [fullStudPart]));
  sideRegular.forEach((z, i) => {
    addLumber(p(`s-stud-left-${i}`), 'Left wall stud', 'stud', -xSideStud, wallBottomTop + studH / 2, z, 3.5, studH, 1.5, 'lumber', [fullStudPart]);
    addLumber(p(`s-stud-right-${i}`), 'Right wall stud', 'stud', xSideStud, wallBottomTop + studH / 2, z, 3.5, studH, 1.5, 'lumber', [fullStudPart]);
  });
  // Door king studs, jacks, header, cripples
  const kingXs = [dX0 - 2.25, dX1 + 2.25];
  kingXs.forEach((x, i) => addLumber(p(`s-king-${i}`), 'Door king stud', 'stud', x, wallBottomTop + studH / 2, zFrontStud, 1.5, studH, 3.5, 'lumber', [fullStudPart]));
  addLumber(p('s-jack-l'), 'Door jack stud left', 'stud', dX0 - 0.75, wallBottomTop + jackH / 2, zFrontStud, 1.5, jackH, 3.5, 'lumber', [jackPart]);
  addLumber(p('s-jack-r'), 'Door jack stud right', 'stud', dX1 + 0.75, wallBottomTop + jackH / 2, zFrontStud, 1.5, jackH, 3.5, 'lumber', [jackPart]);
  addLumber(p('s-header-0'), 'Door header ply 1', 'stud', doorOffset, floorTop + doorTop + headerH / 2, zFrontStud - 0.75, headerLen, headerH, 1.5, 'lumber', [headerPart]);
  addLumber(p('s-header-1'), 'Door header ply 2', 'stud', doorOffset, floorTop + doorTop + headerH / 2, zFrontStud + 0.75, headerLen, headerH, 1.5, 'lumber', [headerPart]);
  cripplePositions.forEach((x, i) => addLumber(p(`s-cripple-${i}`), 'Cripple stud above header', 'stud', x, headerTop + crippleH / 2, zFrontStud, 1.5, crippleH, 3.5, 'lumber', [cripplePart!]));

  // -------------------------------------------------------------------------
  // Wall sheathing (panel planning with actual 47-7/8 x 95-7/8 OSB)
  // -------------------------------------------------------------------------
  const fullW = osb.actualWidth;
  const fullL = osb.actualLength;
  // Round 5: one authoritative roof joint model (planes, finished rafter profiles, fabrication cuts, joint contract).
  const rafterSec = RAFTER_SECTIONS[rafterNominal] ?? RAFTER_SECTIONS['2x6'];
  const ridgeSec = RAFTER_SECTIONS[ridgeNominal] ?? rafterSec;
  const roofDeckInfo = roofDeckDepthFor(D + 2 * ovEndTarget, fullW, D);
  const actualRoofDepth = roofDeckInfo.actualRoofDepth;
  const nStrips = roofDeckInfo.nStrips;
  const actualRakeOverhang = roofDeckInfo.rakeOverhang;
  const roof = computeRoofModel({
    W, D, frameW, frameD, floorTop, wallTop, pitchPer12,
    rafterNominal, rafterDepthIn: rafterSec.width, rafterThicknessIn: 1.5,
    ridgeNominal, ridgeDepthIn: ridgeSec.width, ridgeThicknessIn: ridgeThickness,
    sheathingThicknessIn: T_SHEATH, sideOverhangIn: ovSide, roofDeckDepthIn: actualRoofDepth, rafterSpacingIn: rafterSpacing,
    roofAssembly, rafterSeat, tailCut, roofSeamSupport, sheathingCoverThicknessIn: 0.12,
    requestedEndOverhangIn: ovEndTarget, roofPanelWidthIn: fullW, roofPanelGapIn: GAP,
    sawKerfIn: Math.max(0, ctx.project.preferences.kerfIn ?? 0.125), trimAllowanceIn: Math.max(0, ctx.project.preferences.trimAllowanceIn ?? 0),
  });
  const wallSheathingPartIds: string[] = [];
  let wallSheathingFastenerCount = 0;
  let gableSheathingFastenerCount = 0;

  const planWall = (key: string, label: string, requiredWidth: number, requiredHeight: number, wallDoor?: { x0: number; x1: number }) => {
    const plan = wallPanelPlan(requiredWidth, fullW, GAP, PANEL_TOL);
    const pieceH = Math.min(requiredHeight, fullL);
    const groups = new Map<string, { w: number; h: number; ops: CutClass[]; qty: number; cutout: boolean }>();
    const addGroup = (w: number, cutout: boolean, isFiller: boolean) => {
      const ops: CutClass[] = [];
      if (Math.abs(pieceH - fullL) > 0.01) ops.push('crosscut');
      if (isFiller) ops.push('rip');
      if (cutout) ops.push('opening-cutout');
      if (ops.length === 0) ops.push('none');
      const gk = `${w.toFixed(4)}|${ops.join(',')}`;
      const g = groups.get(gk);
      if (g) g.qty++;
      else groups.set(gk, { w, h: pieceH, ops, qty: 1, cutout });
    };
    const xStart = -requiredWidth / 2;
    for (let i = 0; i < plan.nFull; i++) {
      const px0 = xStart + i * (fullW + GAP);
      const px1 = px0 + fullW;
      const cutout = !!wallDoor && !(px1 <= wallDoor.x0 || px0 >= wallDoor.x1);
      addGroup(fullW, cutout, false);
    }
    if (plan.fillerWidth > 0.01) {
      const px0 = xStart + plan.nFull * (fullW + GAP);
      const px1 = px0 + plan.fillerWidth;
      const cutout = !!wallDoor && !(px1 <= wallDoor.x0 || px0 >= wallDoor.x1);
      addGroup(plan.fillerWidth, cutout, true);
    }
    for (const [, g] of groups) {
      wallSheathingFastenerCount += sheathingFasteners(g.w, g.h) * g.qty;
      const noteParts: string[] = [];
      if (g.cutout) noteParts.push('Cut the door rough opening out of this full-width panel (opening cutout).');
      if (g.ops.includes('rip')) noteParts.push('Longitudinal rip required to make this narrower filler strip.');
      const pid = b.sheetPart(`${ctxName} ${label} sheathing ${fmtDim(g.w)} x ${fmtDim(g.h)}`, 'osb', T_SHEATH, g.w, g.h, g.qty, {
        id: p(`sheath-${key}-${wallSheathingPartIds.length}`),
        installStepId: p('sheathing'),
        cutOps: g.ops,
        note: noteParts.join(' ') || undefined,
        canRotate: false,
        requiresTools: g.ops.includes('rip') ? ['table-saw'] : undefined,
      });
      wallSheathingPartIds.push(pid);
    }
    b.addModel({
      kind: 'panel-coverage',
      id: p(`coverage-${key}`),
      name: `${label} sheathing coverage`,
      layer: 'wall',
      requiredWidthIn: requiredWidth,
      requiredHeightIn: requiredHeight,
      panelWidthIn: fullW,
      panelLengthIn: fullL,
      panelCount: plan.nFull,
      fillerWidthIn: plan.fillerWidth > 0.01 ? plan.fillerWidth : undefined,
      seamGapIn: GAP,
      cornerOverlapIn: PANEL_TOL,
      orientation: 'vertical',
      backedEdges: true,
    });
    return { plan, pieceH };
  };

  const frontCovW = W - 2 * T_SHEATH;
  const planFront = planWall('front', 'front wall', frontCovW, wallHeight, { x0: dX0, x1: dX1 });
  if (rearWindow) {
    const windowSheathing = addWindowSheathing(b, rearWindow,
      { width:frontCovW,floorTop,wallTop,z:D/2-T_SHEATH/2 },
      { width:fullW,length:fullL,thickness:T_SHEATH,material:autoOsbSpec.material,purchaseKey:osb.purchaseKey });
    wallSheathingPartIds.push(...windowSheathing.parts);
    wallSheathingFastenerCount += windowSheathing.fasteners;
  } else planWall('back', 'back wall', frontCovW, wallHeight);
  const planLeft = planWall('left', 'left wall', D, wallHeight);
  const planRight = planWall('right', 'right wall', D, wallHeight);

  // Sheathing visual solids (envelope rectangles, split around the door on the front wall)
  const ySheathC = floorTop + wallHeight / 2;
  const frontX0 = -frontCovW / 2;
  const frontX1 = frontCovW / 2;
  const legacyWallSheathingParts = wallSheathingPartIds.filter(id => !id.startsWith('shed-window-sheathing-'));
  const frontSheathParts = legacyWallSheathingParts.slice(0, 6);
  // left and right of door
  if (dX0 > frontX0 + 0.05) {
    b.addSolid({ id: p('s-sheath-front-l'), name: 'Front wall sheathing (left of door)', role: 'sheathing', center: [(frontX0 + dX0) / 2, ySheathC, -D / 2 + T_SHEATH / 2], size: [dX0 - frontX0, wallHeight, T_SHEATH], materialId: 'osb', partIds: frontSheathParts });
  }
  if (frontX1 > dX1 + 0.05) {
    b.addSolid({ id: p('s-sheath-front-r'), name: 'Front wall sheathing (right of door)', role: 'sheathing', center: [(dX1 + frontX1) / 2, ySheathC, -D / 2 + T_SHEATH / 2], size: [frontX1 - dX1, wallHeight, T_SHEATH], materialId: 'osb', partIds: frontSheathParts });
  }
  const headerBandH = Math.max(0, wallHeight - doorTop);
  if (headerBandH > 0.05) {
    b.addSolid({ id: p('s-sheath-front-h'), name: 'Front wall sheathing (above door)', role: 'sheathing', center: [doorOffset, floorTop + doorTop + headerBandH / 2, -D / 2 + T_SHEATH / 2], size: [dX1 - dX0, headerBandH, T_SHEATH], materialId: 'osb', partIds: frontSheathParts });
  }
  if (!rearWindow) b.addSolid({ id: p('s-sheath-back'), name: 'Back wall sheathing', role: 'sheathing', center: [0, ySheathC, D / 2 - T_SHEATH / 2], size: [frontCovW, wallHeight, T_SHEATH], materialId: 'osb', partIds: wallSheathingPartIds });
  addPrismSolid(p('s-sheath-left'), 'Left wall sheathing', 'sheathing', roof.sideWallSheathing.left, 0, D, 'osb', legacyWallSheathingParts);
  addPrismSolid(p('s-sheath-right'), 'Right wall sheathing', 'sheathing', roof.sideWallSheathing.right, 0, D, 'osb', legacyWallSheathingParts);

  b.addStep({
    id: p('sheathing'),
    title: 'Install wall sheathing',
    instruction: `Fasten ${T_SHEATH.toFixed(4)} in OSB sheathing with the long edge vertical (if wall height ≤ ${fullL.toFixed(3)} in) or full intact panels on 96 in walls. Keep 1/8 in gaps between panels and at openings; fasten perimeter edges at 6 in o.c. and field edges at 12 in o.c. per the panel manufacturer. Cut the door rough opening only after panels are fastened and checked for square. Actual panel size is ${fullW.toFixed(3)} x ${fullL.toFixed(3)} in (undersized for spacing) — do not assume nominal 48 x 96 coverage.`,
    tools: ['circular-saw', 'drill-driver', 'tape-measure', 'square', 'level', 'jigsaw', 'ladder', 'clamps'],
    hardware: ['exterior-screws-5lb', 'structural-screws-50', 'sheathing-nails-8d-1lb'],
    partIds: wallSheathingPartIds,
    dependsOn: [wallsStep],
    checkMeasurement: 'Sheathing seams fall on framing (studs/plates/blocking), 1/8 in panel gaps, no unsupported panel edges, door opening aligned with rough framing.',
    reviewPoint: true,
    caution: 'OSB sheathing is not a finished exterior wall alone. Weather-resistive barrier, flashing, siding/trim, and corner closures are required for a complete weather-tight assembly and are allowances to finish.',
  });

  // -------------------------------------------------------------------------
  // Gables
  // -------------------------------------------------------------------------
  const gableRise = roof.gable.heightIn;
  const gablePlan = wallPanelPlan(frameW, fullW, GAP, PANEL_TOL);
  const gableParts: string[] = [];
  const gGroups = new Map<string, { w: number; ops: CutClass[]; qty: number }>();
  const addGGroup = (w: number, isFiller: boolean) => {
    const ops: CutClass[] = ['crosscut', 'diagonal'];
    if (isFiller) ops.unshift('rip');
    const key = `${w.toFixed(4)}|${ops.join(',')}`;
    const g = gGroups.get(key);
    if (g) g.qty += 2;
    else gGroups.set(key, { w, ops, qty: 2 });
  };
  for (let i = 0; i < gablePlan.nFull; i++) addGGroup(fullW, false);
  if (gablePlan.fillerWidth > 0.01) addGGroup(gablePlan.fillerWidth, true);
  for (const [key, g] of gGroups) {
    gableSheathingFastenerCount += triangleFasteners(g.w, gableRise) * g.qty;
    const pid = b.sheetPart(
      `${ctxName} gable sheathing blank ${fmtDim(g.w)} x ${fmtDim(gableRise)} (trim to gable pentagon)`,
      'osb',
      T_SHEATH,
      g.w,
      gableRise,
      g.qty,
      {
        id: p(`gable-blank-${gableParts.length}`),
        installStepId: p('gables'),
        cutOps: g.ops,
        note: 'Rectangular blank cut from OSB, then trimmed to the gable pentagon following the roof underside plane (base plus heel-height side strips and sloped top edges). Trim offcut may be usable elsewhere.',
        canRotate: false,
        requiresTools: g.ops.includes('rip') ? ['table-saw'] : undefined,
      },
    );
    gableParts.push(pid);
  }
  b.addModel({
    kind: 'panel-coverage',
    id: p('coverage-gable'),
    name: 'Gable sheathing coverage',
    layer: 'gable',
    requiredWidthIn: frameW,
    requiredHeightIn: gableRise,
    panelWidthIn: fullW,
    panelLengthIn: fullL,
    panelCount: gablePlan.nFull,
    fillerWidthIn: gablePlan.fillerWidth > 0.01 ? gablePlan.fillerWidth : undefined,
    seamGapIn: GAP,
    cornerOverlapIn: PANEL_TOL,
    orientation: 'vertical',
    backedEdges: true,
  });
  for (const sz of [-1, 1]) {
    addPrismSolid(p(`s-gable-${sz < 0 ? 'front' : 'back'}`), sz < 0 ? 'Front gable infill' : 'Back gable infill', 'gable', roof.gable.polygon, sz * (D / 2 - T_SHEATH / 2), T_SHEATH, 'osb', gableParts);
  }
  b.addStep({
    id: p('gables'),
    title: 'Sheathe gable ends',
    instruction: `Cut two ${frameW.toFixed(3)} in wide x ${gableRise.toFixed(3)} in tall gable shapes (pentagon: base at the top plate, vertical heel strip up to the roof underside at each side, then the two sloped roof-underside edges to the peak) from the listed OSB blanks, or measure each gable in place and transfer the angle. Fasten to the end studs and top plate with 1/8 in edge setbacks.`,
    tools: ['circular-saw', 'jigsaw', 'drill-driver', 'tape-measure', 'square', 'level'],
    hardware: ['exterior-screws-5lb', 'sheathing-nails-8d-1lb'],
    partIds: gableParts,
    dependsOn: [wallsStep],
    checkMeasurement: `Gable peak centered at ridge (x = 0), roof-underside peak ${roof.metrics.ridgeApexTopY.toFixed(3)} in above floor datum; gable base at wallTop ${wallTop.toFixed(3)} in; both gables match the roof underside plane.`,
  });

  // -------------------------------------------------------------------------
  // Roof framing & sheathing — one finished profile per member (Round 5)
  // -------------------------------------------------------------------------
  const slopeLen = roof.sheathing.slopeLengthIn;
  const runOut = roof.datums.eaveOuterXIn;
  const eaveOuterX = runOut;
  const roofArea = roof.metrics.roofAreaSqFt;
  const roofRafterCount = roof.rafter.count;
  const rafterPositions = roof.rafter.positionsZIn;
  const stripCoverage = roofDeckInfo.actualRoofDepth;
  const desiredDepth = D + 2 * ovEndTarget;
  void stripCoverage; void desiredDepth; void eaveOuterX; void roofStyle; void pitch;
  const roofPanelPart = b.sheetPart(
    `${ctxName} roof sheathing panel ${fmtDim(slopeLen)} (slope) x ${fmtDim(fullW)} (along ridge)`,
    'osb',
    T_SHEATH,
    slopeLen,
    fullW,
    2 * nStrips,
    {
      id: p('roof-panels'),
      installStepId: p('roof'),
      cutOps: slopeLen > fullL + 0.01 ? ['crosscut', 'rip'] : ['crosscut'],
      canRotate: true,
      note: `Full-width roof strips (${fullW.toFixed(3)} in) crosscut square to ${slopeLen.toFixed(3)} in slope length${actualRakeOverhang > 0.05 ? `; sheathing runs ${actualRakeOverhang.toFixed(2)} in past each gable (no rip)` : ''}. Ends are square-cut perpendicular to the roof plane and stop at the ridge gap (${roof.sheathing.ridgeGapIn.toFixed(3)} in underside).`,
      requiresTools: slopeLen > fullL + 0.01 ? ['table-saw'] : undefined,
    },
  );
  const fabric = roof.rafterFabrication.right;
  const rafterPart = b.linearPart(`${ctxName} roof rafters (${rafterNominal})`, 'lumber', rafterNominal, roof.metrics.rafterBlankLengthIn, roof.metrics.rafterQty, {
    id: p('rafters'), installStepId: p('roof'),
    cutOps: rafterSeat === 'birdsmouth' ? ['crosscut', 'notch'] : ['crosscut'],
    note: `Finished profile from blank: ridge plumb cut ${fabric.cuts.find((c) => c.id === 'ridge-plumb')?.angleFromSquareDeg.toFixed(2)}° from square, tail ${tailCut} cut, ${rafterSeat === 'birdsmouth' ? `birdsmouth seat bearing ${roof.seat.bearingWidthIn.toFixed(3)} in / heel` : 'unnotched (bearing unresolved)'}. Blank envelope ${roof.metrics.rafterBlankLengthIn.toFixed(3)} in; cut stations/cuts are in the Roof joint panel and manifest roofEvidence.`,
  });
  const singleRidge = Math.abs(ridgeThickness - 1.5) < 1e-9;
  const doubleRidge = Math.abs(ridgeThickness - 3) < 1e-9;
  const plyCount = doubleRidge ? 2 : 1;
  const ridgePartIds: string[] = [];
  if (singleRidge) {
    ridgePartIds.push(b.linearPart(`${ctxName} ridge board (${ridgeNominal}, 1.5 in actual)`, 'lumber', ridgeNominal, roof.metrics.ridgeLengthIn, 1, { id: p('ridge-ply-1'), installStepId: p('roof'), cutOps: ['crosscut'], note: 'Single 1.5 in ridge board; connection schedule and uplift path remain unresolved in the review packet.' }));
  } else if (doubleRidge) {
    ridgePartIds.push(b.linearPart(`${ctxName} ridge ply 1 (1.5 in, on hold - connection unresolved) (${ridgeNominal})`, 'lumber', ridgeNominal, roof.metrics.ridgeLengthIn, 1, { id: p('ridge-ply-1'), installStepId: p('roof'), cutOps: ['crosscut'], note: 'Built-up ridge: ply 1 of 2, 1.5 in each. Connection schedule/approval unresolved; ordering and fabrication are held.' }));
    ridgePartIds.push(b.linearPart(`${ctxName} ridge ply 2 (1.5 in, on hold - connection unresolved) (${ridgeNominal})`, 'lumber', ridgeNominal, roof.metrics.ridgeLengthIn, 1, { id: p('ridge-ply-2'), installStepId: p('roof'), cutOps: ['crosscut'], note: 'Built-up ridge: ply 2 of 2, 1.5 in each. Connection schedule/approval unresolved; ordering and fabrication are held.' }));
  }
  // Unsupported intermediate thicknesses (e.g. 2 or 2.5 in) never create an orderable part; the placeholder is diagnostic only.

  // Finished rafter prisms: installed profile extruded through actual 1.5 in width at each rafter station.
  rafterPositions.forEach((z, i) => {
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? 'left' : 'right';
      addPrismSolid(p(`s-rafter-${sx < 0 ? 'l' : 'r'}-${i}`), `Roof rafter ${side} ${i + 1}`, 'rafter', roof.installed[side], z, 1.5, 'lumber', [rafterPart]);
    }
  });
  const plyWidth = singleRidge || doubleRidge ? 1.5 : roof.ridge.thicknessIn / plyCount;
  for (let ply = 0; ply < plyCount; ply++) {
    const isPlaceholder = !singleRidge && !doubleRidge;
    b.addSolid({
      id: p(ply === 0 ? 's-ridge' : 's-ridge-ply-2'),
      name: isPlaceholder ? 'Ridge placeholder (unsupported thickness - do not order)' : plyCount === 1 ? 'Ridge board' : `Ridge ply ${ply + 1} (on hold)`,
      role: 'rafter',
      center: [(ply - (plyCount - 1) / 2) * plyWidth, (roof.ridge.topY + roof.ridge.bottomY) / 2, 0],
      size: [plyWidth, roof.ridge.depthIn, roof.ridge.lengthIn],
      materialId: 'lumber',
      partIds: isPlaceholder ? [] : [ridgePartIds[ply]],
    });
  }
  for (const sx of [-1, 1]) {
    const name = sx < 0 ? 'left' : 'right';
    roofDeckInfo.panelCenters.forEach((zc, i) => {
      const id = i === 0 ? `s-roof-${name}` : `s-roof-${name}-panel-${i + 1}`;
      addPrismSolid(p(id), `Roof sheathing (${name} slope, panel ${i + 1})`, 'roof', roof.sheathing[name].polygon, zc, fullW, 'osb', [roofPanelPart]);
    });
    addPrismSolid(p(`s-covering-${name}`), `Roof covering (${name} slope, shingle allowance)`, 'roof', roof.covering[name].polygon, 0, actualRoofDepth, undefined, [], { color: '#626870', weightLb: (roofArea / 2) * 2.6, opacity: 0.96 });
  }
  // Roof-specific checks from the authoritative joint model (insufficient ridge face, bearing, notch, assembly, profiles).
  for (const c of roof.checks) b.check(c.code, c.severity, c.category, c.title, c.message, c.data ?? undefined);
  void roofArea;

  // Roofing items
  const roofAreaWithWaste = roofArea * 1.1;
  const shingleBundles = Math.ceil(roofAreaWithWaste / 33.3);
  const feltRolls = Math.ceil(roofAreaWithWaste / 400);
  const dripEdgeLen = 2 * actualRoofDepth + 4 * slopeLen;
  const dripSticks = Math.ceil(dripEdgeLen / 120);
  b.addItem({ itemKey: 'architectural-shingles-bundle', qty: shingleBundles, description: `Architectural shingles for ${ctxName} (${roofArea.toFixed(1)} sq ft + 10%)`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'roofing-underlayment-roll', qty: feltRolls, description: `Roofing underlayment for ${ctxName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'drip-edge-10ft', qty: dripSticks, description: `Drip edge for ${ctxName} (${dripEdgeLen.toFixed(0)} in)`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'exterior-caulk-tube', qty: 2, description: `Exterior sealant for ${ctxName}`, moduleId: ctx.componentId });
  // Wall/trim assembly adhesive referenced by the wall step (previously listed as hardware without a matching demand line).
  b.addItem({ itemKey: 'wood-glue-16oz', qty: 1, description: `Exterior-rated wood glue / adhesive for ${ctxName} wall plates and trim (confirm exterior rating)`, moduleId: ctx.componentId });

  // -------------------------------------------------------------------------
  // Explicit fastener / connection takeoff (Round 2)
  // Previously the shopping list had no framing, sheathing or roofing fasteners.
  // Counts below are tied to modeled crossings/panel dimensions and converted to
  // retail boxes with stated planning assumptions. They are NOT a sealed nailing schedule.
  // -------------------------------------------------------------------------
  const roofSheathingFastenerCount = 2 * nStrips * sheathingFasteners(slopeLen, fullW);
  const totalSheathingFasteners = wallSheathingFastenerCount + gableSheathingFastenerCount + roofSheathingFastenerCount;
  const sheathingBoxes = Math.ceil(totalSheathingFasteners / 90);
  if (sheathingBoxes > 0) {
    b.addItem({
      itemKey: 'sheathing-nails-8d-1lb',
      qty: sheathingBoxes,
      description: `Sheathing nails (8d ring-shank, 1 lb ≈ 90): ${totalSheathingFasteners} planned fasteners for wall/gable/roof panels (wall ${wallSheathingFastenerCount}, gables ${gableSheathingFastenerCount}, roof ${roofSheathingFastenerCount}; perimeter @6 in, field @12 in o.c. planning allowances). Confirm panel manufacturer schedule and local code; screws/ring-shank and coating must suit exposure.`,
      moduleId: ctx.componentId,
    });
  }
  const shingleNailCount = Math.ceil(shingleBundles * 27 * 4 * 1.10);
  const roofingNailBoxes = Math.ceil(shingleNailCount / 150);
  if (roofingNailBoxes > 0) {
    b.addItem({
      itemKey: 'roofing-nails-1lb',
      qty: roofingNailBoxes,
      description: `Roofing nails (1 lb ≈ 150): ${shingleNailCount} planned nails = ${shingleBundles} bundle(s) × ~27 shingles/bundle × 4 nails + 10% starter/ridge allowance. Confirm shingle manufacturer nail length, placement and high-wind count; roofing nails are not a substitute for the sheathing fasteners below.`,
      moduleId: ctx.componentId,
    });
  }
  // Floor deck fasteners: exterior construction screws at deck-to-joist crossings.
  const deckScrewBoxes = deckFastenerCount > 0 ? Math.ceil(deckFastenerCount / 350) : 0; // 5 lb box ≈ 350 exterior 2-1/2 in screws (planning assumption)
  if (deckScrewBoxes > 0) {
    b.addItem({
      itemKey: 'exterior-screws-5lb',
      qty: deckScrewBoxes,
      description: `Exterior coated construction screws, 5 lb box (≈350 screws planning): ${deckFastenerCount} planned deck-to-joist fasteners (${deckPanelPieceCount} deck piece(s); perimeter lines @6 in, interior joist lines @12 in o.c.). Confirm screw length so it does not protrude, coating compatible with treated lumber/connectors, and local code.`,
      moduleId: ctx.componentId,
    });
  }
  // Floor joist-to-skid structural screws: 2 per crossing (toe-held). This is an explicit planning detail, not a hanger schedule.
  if (floorSystem === 'framed' && joistSkidConnections > 0) {
    const structuralScrewCount = joistSkidConnections * 2;
    const structuralScrewBoxes = Math.ceil(structuralScrewCount / 50);
    b.addItem({
      itemKey: 'structural-screws-50',
      qty: structuralScrewBoxes,
      description: `Structural / ledger screws, 50 ct (planning): ${structuralScrewCount} screws = ${joistSkidConnections} floor-joist × skid crossings × 2 screws. Confirm screw length (joist 2x6 over skid) and that structural screws plus toenail/skid detail are accepted for the modeled floor; joist-to-skid connections are not a LUS26Z face-hanger application.`,
      moduleId: ctx.componentId,
    });
  }
  // Wall framing nails (16d): studs @2 ends, plate laps/corners, plate-to-deck.
  const studNailCount = (fullStudCount + 2 + cripplePositions.length) * 2;
  const plateLapCount = 8; // four walls × two top-plate lap/corner joints
  const plateNailCount = plateLapCount * 6 + Math.ceil((2 * frameW + 2 * frameD) / 16);
  const headerNailCount = 8;
  const framing16Count = studNailCount + plateNailCount + headerNailCount;
  const framing16Boxes = Math.ceil(framing16Count / 50); // 16d common ≈ 50/lb (planning assumption)
  if (framing16Boxes > 0) {
    b.addItem({
      itemKey: 'framing-nails-16d-1lb',
      qty: framing16Boxes,
      description: `16d common framing nails, 1 lb (≈50 nails planning): ${framing16Count} planned nails for wall framing (${studNailCount} stud/king/jack ends + ${plateNailCount} plate laps/corners/perimeter + ${headerNailCount} header). Planning allowance — confirm local nailing and engineer/connector requirements before framing.`,
      moduleId: ctx.componentId,
    });
  }
  // Roof framing nails (10d) + an explicit unresolved connector note for ridge/plate uplift.
  // Count each physical rafter end once: 2 rafters per bay × roofRafterCount positions, each rafter
  // has 2 ends (plate + ridge), and the provisional planning arithmetic uses 2 nails per end.
  const roofRafterPieces = 2 * roofRafterCount;
  const rafterEndCount = 2 * roofRafterPieces;
  const rafterNailCount = 2 * rafterEndCount; // 2 nails per rafter end (provisional planning arithmetic only)
  const framing10Boxes = Math.ceil(rafterNailCount / 65); // 10d common ≈ 65/lb (planning assumption)
  if (framing10Boxes > 0) {
    b.addItem({
      itemKey: 'framing-nails-10d-1lb',
      qty: framing10Boxes,
      description: `10d common nails, 1 lb (≈65 nails planning, PROVISIONAL): ${rafterNailCount} planned nails for ${roofRafterPieces} rafters × 2 ends = ${rafterEndCount} rafter ends at plates/ridge (2 per end). This is a synthetic two-per-end allowance, NOT a manufacturer or code nailing schedule. Uplift connectors (e.g., listed ties/hangers) and local high-wind requirements are UNRESOLVED.`,
      moduleId: ctx.componentId,
    });
  }
  b.check(
    'shed.fastener-takeoff',
    'warning',
    'code',
    'Fastener takeoff is a planning allowance — connection schedule and uplift path unresolved',
    `Shopping now includes explicit fasteners: ${sheathingBoxes} lb-box(es) sheathing nails (${totalSheathingFasteners} planned), ${roofingNailBoxes} lb-box(es) roofing nails (${shingleNailCount} planned), ${deckScrewBoxes} box(es) 5 lb exterior deck screws (${deckFastenerCount} planned), ${Math.ceil((joistSkidConnections * 2) / 50)} box(es) structural screws (${joistSkidConnections * 2} planned), ${framing16Boxes} lb-box(es) 16d framing nails (${framing16Count} planned) and ${framing10Boxes} lb-box(es) 10d nails (${rafterNailCount} planned). Quantities assume 6 in perimeter / 12 in field sheathing spacing and stated nails-per-pound. These are not engineered connector schedules: ridge/rafter-to-plate uplift connectors, bottom-plate anchor bolts, and continuous load path remain UNRESOLVED and must be selected for the site/wind exposure.`,
    { sheathingFasteners: totalSheathingFasteners, sheathingBoxes, roofingNails: shingleNailCount, roofingNailBoxes, deckFasteners: deckFastenerCount, deckScrewBoxes, structuralScrews: joistSkidConnections * 2, structuralScrewBoxes: Math.ceil((joistSkidConnections * 2) / 50), framing16: framing16Count, framing16Boxes, framing10: rafterNailCount, framing10Boxes, roofRafterPieces, rafterEndCount, framing10Status: 'provisional' },
  );

  const roofStep = b.addStep({
    id: p('roof'),
    title: 'Build gable roof framing, sheathing and covering',
    instruction: !roof.readiness.ready ? 'HOLD roof fabrication. These are draft quantities only. Resolve: ' + roof.readiness.blocks.map(r => r.message).join(' ') : `Cut ${roof.metrics.rafterQty} rafters from ${rafterNominal} blanks ${roof.metrics.rafterBlankLengthIn.toFixed(3)} in long (finished profile: ridge plumb cut ${roof.rafterFabrication.right.cuts.find((c) => c.id === 'ridge-plumb')?.angleFromSquareDeg.toFixed(2)}° from square, tail cut ${tailCut}, ${rafterSeat === 'birdsmouth' ? `birdsmouth seat bearing ${roof.seat.bearingWidthIn.toFixed(3)} in / heel` : 'UNNOTCHED bearing — unresolved without a listed hanger'}). Left and right rafters terminate on opposite faces of the ${ridgeNominal} ridge board (${ridgeThickness.toFixed(2)} in actual thick, top flush with rafter tops at the board faces); never run a rafter through the board. Install the ridge board on temporary props, then rafters at the modeled stations (maximum ${rafterSpacing} in on center) with a ridge/rafter connector at each rafter. Sheathe each slope with ${nStrips} full-width OSB strips (square-cut ends, slope length ${slopeLen.toFixed(3)} in) stopping at the ridge gap, keeping panel gaps. Cover with underlayment, drip edge, and architectural shingles in accordance with the shingle manufacturer's installation instructions for a ${pitchPer12.toFixed(1)}:12 slope.`,
    tools: ['circular-saw', 'drill-driver', 'hammer', 'tape-measure', 'square', 'level', 'ladder', 'chalk line', 'sawhorses', 'caulk-gun'],
    hardware: ['structural-screws-50', 'exterior-screws-5lb', 'architectural-shingles-bundle', 'roofing-underlayment-roll', 'drip-edge-10ft', 'exterior-caulk-tube', 'framing-nails-10d-1lb', 'sheathing-nails-8d-1lb', 'roofing-nails-1lb'],
    partIds: [roofPanelPart, rafterPart, ...ridgePartIds],
    dependsOn: [p('sheathing'), p('gables')],
    checkMeasurement: `Ridge centered over footprint; ridge top ${roof.ridge.topY.toFixed(3)} in, ridge bottom ${roof.ridge.bottomY.toFixed(3)} in; rafter blank ${roof.metrics.rafterBlankLengthIn.toFixed(3)} in; ridge face contact ${(roof.ridge.contactRatio * 100).toFixed(1)}% of plumb face; sheathing slope length ${slopeLen.toFixed(3)} in; sheathing extends ${ovSide.toFixed(1)} in past wall sheathing at eave; rake overhang ${actualRakeOverhang.toFixed(2)} in each gable; roof area approx. ${roofArea.toFixed(1)} sq ft.`,
    temporarySupport: 'Support the ridge board with props before placing rafters.',
    reviewPoint: true,
    caution: 'Roofing is not weather-tight until underlayment, drip edge, flashing, and shingles are installed per manufacturer. Ridge vent/ventilation, ice barrier (where required), and eave/rake details must be confirmed for the site.',
  });
  b.addModel({
    kind: 'roof-rafters',
    id: p('roof-rafters-model'),
    name: 'Roof rafters',
    horizontalSpanIn: roof.rafter.horizontalSpanIn,
    pitchRisePerRun: pitch,
    spacingIn: rafterSpacing,
    nominal: rafterNominal,
    liveLoadPsf: b.project.loads.roofLiveLoadPsf,
    deadLoadPsf: 12,
    limitDivisor: 180,
  });
  b.check(
    'shed.roof-plan',
    'info',
    'geometry',
    'Roof panel layout',
    `OSB roof sheathing uses ${2 * nStrips} full-width strips (${nStrips} per slope) crosscut to ${slopeLen.toFixed(2)} in. Roof depth sheathing ${actualRoofDepth.toFixed(2)} in vs. footprint ${D.toFixed(2)} in gives ${actualRakeOverhang.toFixed(2)} in rake overhang per gable. Roof area ${roofArea.toFixed(1)} sq ft; allowance uses +10%: ${shingleBundles} bundles and ${feltRolls} roll(s) of underlayment.`,
    { nStrips, slopeLen: +slopeLen.toFixed(2), actualRoofDepth: +actualRoofDepth.toFixed(2), rakeOverhangPerGable: +actualRakeOverhang.toFixed(2), shingleBundles, roofAreaSqFt: +roofArea.toFixed(1), rafterBlankIn: +roof.metrics.rafterBlankLengthIn.toFixed(3), ridgeTopIn: +roof.ridge.topY.toFixed(3), ridgeContactRatio: +roof.ridge.contactRatio.toFixed(4) },
  );

  // -------------------------------------------------------------------------
  // Door (purchased slab/prehung, not cut from sheet goods)
  // -------------------------------------------------------------------------
  const hingeLeft = doorHingeSide === 'left';
  const doorThick = 1.75;
  const doorZ0 = -D / 2 - doorThick;
  const doorZ1 = -D / 2;
  b.addItem({ itemKey: 'exterior-door-36x80', qty: 1, description: `${doorWidth} x ${doorHeight} in exterior shed door for ${ctxName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'utility-hinge-pair', qty: 1, description: `Exterior door hinges for ${ctxName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'hasp-latch', qty: 1, description: `Door hasp/latch for ${ctxName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'utility-pull', qty: 1, description: `Door pull for ${ctxName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'flashing-roll-4in', qty: 1, description: `Flashing tape / sill protection allowance for ${ctxName}`, moduleId: ctx.componentId });

  // Finished door casing is 1x2 nominal (actual 0.75 x 1.5 in) and matches the modelled trim solids
  // and cut lengths exactly: jambs flank the opening without intruding on clear width; the head
  // spans across both jambs (doorWidth + 2 x 1.5 in).
  const TRIM_W = 1.5;
  const jambPart = b.linearPart(`${ctxName} door side trim / jamb boards (1x2)`, 'lumber', '1x2', doorHeight, 2, { id: p('door-jambs'), installStepId: p('door') });
  const headTrimPart = b.linearPart(`${ctxName} door head trim (1x2)`, 'lumber', '1x2', doorWidth + 2 * TRIM_W, 1, { id: p('door-head-trim'), installStepId: p('door') });
  b.addSolid({ id: p('s-door'), name: 'Exterior shed door', role: 'door', center: [doorOffset, floorTop + doorHeight / 2, (doorZ0 + doorZ1) / 2], size: [doorWidth, doorHeight, doorThick], color: '#b78454', weightLb: 52, partIds: [] });
  for (const sx of [-1, 1]) {
    b.addSolid({ id: p(`s-door-jamb-${sx < 0 ? 'l' : 'r'}`), name: 'Door side trim', role: 'trim', center: [doorOffset + sx * (doorWidth / 2 + TRIM_W / 2), floorTop + doorHeight / 2, -D / 2 - 0.375], size: [TRIM_W, doorHeight, 0.75], color: '#e2d8c6', weightLb: 1.7, partIds: [jambPart] });
  }
  b.addSolid({ id: p('s-door-head'), name: 'Door head trim', role: 'trim', center: [doorOffset, floorTop + doorHeight + TRIM_W / 2, -D / 2 - 0.375], size: [doorWidth + 2 * TRIM_W, TRIM_W, 0.75], color: '#e2d8c6', weightLb: 1.1, partIds: [headTrimPart] });
  const hingeX = hingeLeft ? doorOffset - doorWidth / 2 : doorOffset + doorWidth / 2;
  const dir: 1 | -1 = hingeLeft ? 1 : -1;
  b.addMotion({
    id: p('m-door'),
    kind: 'door',
    name: 'Shed door swing',
    description: `Hinged ${doorHingeSide}, swings ${doorAngle} deg outward`,
    angleDeg: doorAngle,
    travelIn: doorWidth,
    envelopes: [doorSweepEnvelope({ hingeX, dir, width: doorWidth, depthThickness: doorThick, y0: floorTop + 0.05, y1: floorTop + doorHeight, hingeZ: -D / 2, angleDeg: doorAngle, margin: 0.75 })],
    movingSolidIds: [p('s-door')],
    pivotLocal: [hingeX, floorTop, doorZ0], hingeSign: hingeLeft ? 1 : -1, maxAngleDeg: doorAngle, poseKind: 'rotateY',
    fidelity: 'Illustrative fixed-pivot rotation of the door slab about the hinge side; hinge hardware, stop and real weatherstrip contact are not separately modeled.',
  });
  const doorStep = b.addStep({
    id: p('door'),
    title: 'Install shed door, trim and flashing',
    instruction: `Check the rough opening is plumb, square, and ${(2 * roughHalf).toFixed(2)} x ${doorTop.toFixed(2)} in. Set the purchased ${doorWidth} x ${doorHeight} in door${doorWidth === 36 && doorHeight === 80 ? ' (catalog item is 36 x 80)' : ''} with the specified handing; shim hinges, leaving even reveals, and fasten the jamb through shims into framing. Flash the head and jambs, fit the 1x2 trim (actual 0.75 x 1.5 in) around the opening without intruding on the clear width, and install the pull, hasp and exterior latch. Confirm the door swings ${doorAngle} deg outward without binding.`,
    tools: ['drill-driver', 'level', 'square', 'tape-measure', 'caulk-gun', 'jigsaw'],
    hardware: ['exterior-door-36x80', 'utility-hinge-pair', 'hasp-latch', 'utility-pull', 'flashing-roll-4in', 'exterior-caulk-tube'],
    partIds: [jambPart, headTrimPart],
    dependsOn: [p('sheathing')],
    checkMeasurement: `Door clear opening at least ${b.project.shed.minDoorWidthIn} in wide x ${doorHeight} in high; reveals even; door self-closes/latches; outward swing clear of stored objects.`,
    caution: 'Catalog door is a 36 x 80 sample item. If you change the door size, select a matching product and confirm the rough opening and header. Local wind/uplift requirements for door anchorage remain unresolved.',
  });

  if (rearWindow) addShedWindowFinish(b, rearWindow, D);

  addAccessZone(b, p('m-access'), 'Door approach clearance', 'Required 36 in deep clear landing/approach outside the shed door', doorOffset - doorWidth / 2 - 4, doorOffset + doorWidth / 2 + 4, floorTop + 0.05, floorTop + doorHeight, doorZ0, 36);

  b.addModel({
    kind: 'door-access',
    id: p('door-model'),
    name: 'Shed door clear opening',
    clearWidthIn: doorWidth,
    clearHeightIn: doorHeight,
    minWidthIn: b.project.shed.minDoorWidthIn,
    minHeightIn: 76,
  });

  // -------------------------------------------------------------------------
  // Bearing, weight, checks
  // -------------------------------------------------------------------------
  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const bearingArea = floorSystem === 'framed' ? (skidCount * 3.5 * D) / 144 : (W * D) / 144;
  b.addModel({
    kind: 'bearing',
    id: p('bearing-model'),
    name: floorSystem === 'framed' ? 'Shed floor load on skids' : 'Shed slab bearing on soil',
    weightLb: selfWeight,
    footprintSqFt: bearingArea,
    limitPsf: floorSystem === 'framed' ? 2000 : 2000,
    note: floorSystem === 'framed' ? 'Assumes skids bear on firm, drained soil/gravel with allowable bearing 2000 psf (planning value). Confirm site soils.' : 'Gross average bearing pressure only. Slab design and frost depth are not checked.',
  });

  b.check(
    'shed.model-scope',
    'info',
    'code',
    'Shed model scope',
    'This is a prescriptive-planning 3D model: floor, wall and roof framing, sheathing, door swing, and gravity load checks are modeled. Wind uplift, seismic, continuous load path connectors, site drainage, frost depth, flashing details, ventilation, exterior siding/trim, and local amendments are not fully engineered. Keep the engineering and jurisdictional statuses separate.',
  );

  // Finish step
  b.addStep({
    id: p('finish'),
    title: 'Final envelope, ventilation and inspection review',
    instruction: 'Walk the full envelope: flash and seal all penetrations, verify roof covering and drip edge, install gable/eave ventilation and any exterior finish/siding per the selected system. Confirm wall bracing/connectors, anchor bolts at plates, and door operation. Call for required inspections before covering work where applicable. Keep a copy of this report for the reviewer.',
    tools: ['tape-measure', 'level', 'ladder', 'caulk-gun'],
    hardware: [],
    partIds: [],
    dependsOn: [roofStep, doorStep],
    reviewPoint: true,
    checkMeasurement: 'Punch list complete; no unresolved structural or jurisdictional items are marked ready.',
  });

  void planFront; void planLeft; void planRight; void roofStyle;
  return b.result();
}

function fmtDim(v: number): string {
  return (Math.round(v * 1000) / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}
