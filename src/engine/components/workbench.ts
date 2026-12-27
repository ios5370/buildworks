import type { BuildResult } from '../types';
import { addAccessZone, addBayInsert, Builder, GenContext, boxFromExtents } from './helpers';
import type { ParamField } from './fields';
import { CASTER_PARAM_OPTIONS, STORAGE_BIN_DIMS, casterMeta, nominalSection } from '../catalog';
import { clamp } from '../units';

export const WORKBENCH_FIELDS: ParamField[] = [
  { key: 'width', label: 'Overall width', type: 'number', unit: 'in', min: 36, max: 240, step: 1, group: 'Dimensions' },
  { key: 'depth', label: 'Overall depth', type: 'number', unit: 'in', min: 18, max: 48, step: 1, group: 'Dimensions' },
  { key: 'height', label: 'Work surface height', type: 'number', unit: 'in', min: 26, max: 48, step: 0.5, group: 'Dimensions', help: 'Floor to top surface. Checked against your ergonomic task range.' },
  { key: 'frontOverhang', label: 'Worktop front overhang', type: 'number', unit: 'in', min: 0, max: 4, step: 0.25, group: 'Dimensions' },
  { key: 'sideOverhang', label: 'Worktop side overhang (each side)', type: 'number', unit: 'in', min: 0, max: 4, step: 0.25, group: 'Dimensions' },

  { key: 'bayLayout', label: 'Bay layout', type: 'text', group: 'Integrated storage', help: 'One letter per bay: D = drawer bank, C = cabinet doors, B = removable bins, O = open knee/chair bay. Example: DOC.' },
  { key: 'drawersPerBank', label: 'Drawers per D bay', type: 'number', min: 1, max: 5, step: 1, group: 'Integrated storage' },
  { key: 'doorsPerBay', label: 'Doors per C bay', type: 'select', options: [{ value: '1', label: '1 door' }, { value: '2', label: '2 doors (side-by-side)' }], group: 'Integrated storage' },
  { key: 'hingeSide', label: 'Single door hinge side', type: 'select', options: [{ value: 'left', label: 'Hinged left' }, { value: 'right', label: 'Hinged right' }], group: 'Integrated storage' },
  { key: 'shelvesPerDoorBay', label: 'Adjustable shelves per C bay', type: 'number', min: 0, max: 5, step: 1, group: 'Integrated storage' },
  { key: 'binsPerBay', label: 'Removable bins per B bay', type: 'number', min: 1, max: 5, step: 1, group: 'Integrated storage' },
  { key: 'doorOpenAngle', label: 'Door opening angle', type: 'number', unit: 'deg', min: 80, max: 120, step: 5, group: 'Integrated storage' },
  { key: 'caseMaterial', label: 'Storage carcase material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'melamine', label: '3/4 in melamine' }, { value: 'mdf', label: '3/4 in MDF (painted)' }], group: 'Integrated storage' },
  { key: 'frontMaterial', label: 'Drawer / door front material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'melamine', label: '3/4 in melamine' }, { value: 'mdf', label: '3/4 in MDF (painted)' }], group: 'Integrated storage' },

  { key: 'frameNominal', label: 'Frame lumber', type: 'select', options: [{ value: '2x4', label: '2 x 4 legs (1.5 x 3.5 actual)' }, { value: '4x4', label: '4 x 4 legs (3.5 x 3.5 actual)' }], group: 'Frame & top' },
  { key: 'worktopMaterial', label: 'Worktop sheet material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood layers' }, { value: 'mdf', label: '3/4 in MDF layers' }], group: 'Frame & top' },
  { key: 'worktopLayers', label: 'Laminated worktop layers', type: 'number', min: 1, max: 3, step: 1, group: 'Frame & top', help: 'Each layer is 3/4 in. Two layers give a 1-1/2 in top.' },
  { key: 'includeLowerShelf', label: 'Lower storage shelf', type: 'boolean', group: 'Frame & top' },
  { key: 'replaceableTop', label: 'Replaceable 1/8 in hardboard wear top', type: 'boolean', group: 'Frame & top', help: 'Adds a screw-fastened hardboard layer over the structural plywood top; replace it without rebuilding the top.' },
  { key: 'casterType', label: 'Mobility', type: 'select', options: CASTER_PARAM_OPTIONS, group: 'Mobility' },
  { key: 'toteRows', label: 'Tote bay rows high (T bays)', type: 'number', min: 1, max: 3, step: 1, group: 'Tote storage (T bays)' },
  { key: 'totesPerBay', label: 'Totes across per T bay', type: 'number', min: 1, max: 4, step: 1, group: 'Tote storage (T bays)' },
  { key: 'toteWidth', label: 'Tote width (incl. lid lips)', type: 'number', unit: 'in', min: 8, max: 36, step: 0.5, group: 'Tote storage (T bays)' },
  { key: 'toteDepth', label: 'Tote depth (incl. lid lips)', type: 'number', unit: 'in', min: 8, max: 30, step: 0.5, group: 'Tote storage (T bays)' },
  { key: 'toteHeight', label: 'Tote height (incl. lid lips)', type: 'number', unit: 'in', min: 5, max: 24, step: 0.5, group: 'Tote storage (T bays)' },
  { key: 'toteHandleAllowance', label: 'Hand-grip clearance in front of tote', type: 'number', unit: 'in', min: 1, max: 8, step: 0.5, group: 'Tote storage (T bays)' },
];

const BAY_WEIGHTS: Record<string, number> = { O: 2.0, C: 1.18, D: 1.05, B: 1.05 };

export function buildWorkbench(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  // Glue and pocket-hole screws named by the frame, top and drawer-front steps are real demand
  // lines (covered once from shop stock by default; previously steps referenced hardware that had no demand).
  b.addItem({ itemKey: 'wood-glue-16oz', qty: 1, description: `Wood glue for ${ctx.componentName} frame, worktop lamination and drawer assembly`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'pocket-hole-screws-100', qty: 1, description: `Pocket-hole screws (100 ct) for ${ctx.componentName} frame, aprons and drawer fronts`, moduleId: ctx.componentId });
  const W = b.num(params, 'width', 72, 36, 240);
  const D = b.num(params, 'depth', 24, 18, 48);
  const H = b.num(params, 'height', 36.5, 26, 48);
  const frontOverhang = b.num(params, 'frontOverhang', 1.5, 0, 4);
  const sideOverhang = clamp(b.num(params, 'sideOverhang', 0.75, 0, 4), 0, Math.min(4, W / 2 - 16));
  const layers = b.int(params, 'worktopLayers', 2, 1, 3);
  const replaceableTop = b.bool(params, 'replaceableTop', false);
  const replT = replaceableTop ? 0.125 : 0;
  const structuralTopT = layers * 0.75;
  const topT = structuralTopT + replT;
  const worktopMaterial = b.str(params, 'worktopMaterial', 'plywood', ['plywood', 'mdf'] as const);
  const caseMaterial = b.str(params, 'caseMaterial', 'plywood', ['plywood', 'melamine', 'mdf'] as const);
  const frontMaterial = b.str(params, 'frontMaterial', 'plywood', ['plywood', 'melamine', 'mdf'] as const);
  const frameNominal = b.str(params, 'frameNominal', '2x4', ['2x4', '4x4'] as const);
  const sec = nominalSection(frameNominal);
  const legW = sec.thickness;
  const legD = sec.width;
  const apronH = 1.5; // 2x4 on edge: 3.5 tall
  const apronT = 3.5;
  const casterMetaObj = casterMeta(b.str(params, 'casterType', 'none', ['none', '3in', '4in', '5in-heavy', '4.5in-owned'] as const));
  const lift = casterMetaObj?.mountingHeightIn ?? 0;
  const frameMaterial = 'lumber' as const;
  const p = (s: string) => `wb-${s}`;
  const ctxPrefix = ctx.componentName;
  void ctxPrefix;

  if (H - topT - apronH < 18) {
    b.check('wb.too-short', 'warning', 'geometry', 'Workbench too short', 'Height minus worktop and apron leaves very little storage height.');
  }

  const halfW = W / 2;
  const halfD = D / 2;
  const baseLeft = -halfW + sideOverhang;
  const baseRight = halfW - sideOverhang;
  const baseW = baseRight - baseLeft;
  if (baseW < 24) {
    b.check('wb.base-too-narrow', 'error', 'geometry', 'Workbench base too narrow', 'Side overhangs leave less than 24 in for the frame. Reduce side overhang.');
  }
  const baseFront = -halfD + frontOverhang;
  const baseBack = halfD;
  const baseTop = H - topT;
  const baseD = baseBack - baseFront;
  const innerW = baseW - 2 * legW;

  // -------------------------------------------------------------------------
  // Frame step and members
  // -------------------------------------------------------------------------
  const legH = Math.max(6, baseTop - lift);
  const legPart = b.linearPart(`${ctx.componentName} legs (${frameNominal})`, frameMaterial, frameNominal, legH, 4, {
    id: p('legs'),
    installStepId: p('frame'),
    solidIds: ['s-leg-fl', 's-leg-fr', 's-leg-bl', 's-leg-br'],
  });
  const apronPart = b.linearPart(`${ctx.componentName} front/back aprons`, frameMaterial, frameNominal, innerW, 2, {
    id: p('aprons'),
    installStepId: p('frame'),
    cutOps: ['crosscut'],
  });
  const railPart = b.linearPart(`${ctx.componentName} lower front/back stretchers`, frameMaterial, frameNominal, innerW, 2, {
    id: p('lower-rails'),
    installStepId: p('frame'),
    cutOps: ['crosscut'],
  });

  const frameStep = b.addStep({
    id: p('frame'),
    title: 'Build workbench frame',
    instruction: `Cut four ${frameNominal} legs to ${legH.toFixed(3)} in and the aprons/lower stretchers as listed. Attach the upper aprons flush with the leg tops, then the lower stretchers. Check the frame is square and level before adding storage.`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps', 'level'],
    hardware: ['pocket-hole-screws-100', 'wood-glue-16oz'],
    partIds: [legPart, apronPart, railPart],
    checkMeasurement: `Frame width ${baseW.toFixed(3)} in, depth ${baseD.toFixed(3)} in; front-to-back and corner-to-corner diagonals equal within 1/16 in.`,
  });

  const legDefs: Array<[string, number, number]> = [
    ['s-leg-fl', baseLeft + legW / 2, baseFront + legD / 2],
    ['s-leg-fr', baseRight - legW / 2, baseFront + legD / 2],
    ['s-leg-bl', baseLeft + legW / 2, baseBack - legD / 2],
    ['s-leg-br', baseRight - legW / 2, baseBack - legD / 2],
  ];
  for (const [id, x, z] of legDefs) {
    b.addSolid({
      id,
      name: 'Workbench leg',
      role: 'frame',
      center: [x, lift + legH / 2, z],
      size: [legW, legH, legD],
      materialId: frameMaterial,
      partIds: [legPart],
    });
  }
  // Upper aprons (between legs)
  b.addSolid({
    id: p('s-apron-front'),
    name: 'Front apron',
    role: 'frame',
    center: [0, baseTop - apronH / 2, baseFront + apronT / 2],
    size: [innerW, apronH, apronT],
    materialId: frameMaterial,
    partIds: [apronPart],
  });
  b.addSolid({
    id: p('s-apron-back'),
    name: 'Back apron',
    role: 'frame',
    center: [0, baseTop - apronH / 2, baseBack - apronT / 2],
    size: [innerW, apronH, apronT],
    materialId: frameMaterial,
    partIds: [apronPart],
  });
  // Lower stretchers
  const railH = 1.5;
  b.addSolid({
    id: p('s-rail-front'),
    name: 'Lower front stretcher',
    role: 'frame',
    center: [0, lift + railH / 2, baseFront + legD / 2],
    size: [innerW, railH, legD],
    materialId: frameMaterial,
    partIds: [railPart],
  });
  b.addSolid({
    id: p('s-rail-back'),
    name: 'Lower back stretcher',
    role: 'frame',
    center: [0, lift + railH / 2, baseBack - legD / 2],
    size: [innerW, railH, legD],
    materialId: frameMaterial,
    partIds: [railPart],
  });

  // -------------------------------------------------------------------------
  // Layout & storage bays
  // -------------------------------------------------------------------------
  const includeLowerShelf = b.bool(params, 'includeLowerShelf', true);
  const bayFloorY = lift + railH + (includeLowerShelf ? 0.75 : 0);
  const bayTopY = baseTop - apronH;
  const bayFrontZ = baseFront + 0.25;
  const bayBackZ = baseBack - 0.25;
  const bayDepth = bayBackZ - bayFrontZ;
  const maxBays = Math.max(1, Math.floor(innerW / 8));
  let layout = String(params.bayLayout ?? 'DOC').toUpperCase().replace(/[^DCOBT]/g, '');
  if (!layout) layout = 'O';
  if (layout.length > 6) layout = layout.slice(0, 6);
  if (layout.length > maxBays) {
    b.check('wb.bay-layout-truncated', 'warning', 'geometry', 'Too many bays for width', `Bay layout "${layout}" needs more than 8 in per bay. Only the first ${maxBays} bay(s) were built; widen the bench or remove a bay.`);
    layout = layout.slice(0, maxBays);
  }
  const symbols = layout.split('');
  const toteCols = b.int(params, 'totesPerBay', 3, 1, 4);
  const toteRows = b.int(params, 'toteRows', 2, 1, 3);
  const toteWidth = b.num(params, 'toteWidth', 24, 8, 36);
  const toteDepth = b.num(params, 'toteDepth', 18, 8, 30);
  const toteHeight = b.num(params, 'toteHeight', 15, 5, 24);
  const toteHandle = b.num(params, 'toteHandleAllowance', 3, 1, 8);
  const toteReqExteriorWidth = toteCols * toteWidth + (toteCols - 1) * 0.75 + 1.0 + 1.5; // margins + carcase sides + inter-tote gaps
  const gapAllowance = 0; // bays are adjacent carcases sharing a boundary plane
  const usableInner = innerW - gapAllowance * (symbols.length - 1);
  const bayWidths: number[] = symbols.map(() => 0);
  const tIdx = symbols.map((sym, i) => (sym === 'T' ? i : -1)).filter((i) => i >= 0);
  const nonTIdx = symbols.map((sym, i) => (sym === 'T' ? -1 : i)).filter((i) => i >= 0);
  if (tIdx.length && nonTIdx.length === 0) {
    tIdx.forEach((i) => (bayWidths[i] = usableInner / tIdx.length));
  } else if (tIdx.length && usableInner - tIdx.length * toteReqExteriorWidth >= nonTIdx.length * 8 - 1e-6) {
    tIdx.forEach((i) => (bayWidths[i] = toteReqExteriorWidth));
    const rem = usableInner - tIdx.length * toteReqExteriorWidth;
    const wsum = nonTIdx.reduce((a, i) => a + (BAY_WEIGHTS[symbols[i]] ?? 1), 0);
    nonTIdx.forEach((i) => (bayWidths[i] = (rem * (BAY_WEIGHTS[symbols[i]] ?? 1)) / wsum));
  } else {
    const wsum = nonTIdx.reduce((a, i) => a + (BAY_WEIGHTS[symbols[i]] ?? 1), 0) + tIdx.length * toteReqExteriorWidth;
    symbols.forEach((sym, i) => {
      const w = sym === 'T' ? toteReqExteriorWidth : BAY_WEIGHTS[sym] ?? 1;
      bayWidths[i] = (usableInner * w) / wsum;
    });
  }
  let cursor = baseLeft + legW;
  let openBayWidth = 0;
  let openBayIndex = -1;
  const bayMotionIds: string[] = [];
  let toteSlots = 0;
  symbols.forEach((sym, idx) => {
    const bw = bayWidths[idx];
    const x0 = cursor;
    const x1 = cursor + bw;
    cursor = x1;
    const label = `Bay ${idx + 1} (${sym === 'D' ? 'drawers' : sym === 'C' ? 'doors' : sym === 'B' ? 'bins' : sym === 'T' ? 'totes' : 'open'})`;
    if (sym === 'O') {
      openBayWidth = Math.max(openBayWidth, bw);
      if (openBayIndex < 0) openBayIndex = idx;
      return;
    }
    const res = addBayInsert(b, {
      x0,
      x1,
      y0: bayFloorY,
      y1: bayTopY,
      zFront: bayFrontZ,
      zBack: bayBackZ,
      type: sym as 'D' | 'C' | 'B' | 'T',
      label,
      bayIndex: idx + 1,
      caseMaterial,
      frontMaterial,
      thickness: 0.75,
      frontThickness: 0.75,
      drawerCount: b.int(params, 'drawersPerBank', 3, 1, 5),
      doorCount: String(params.doorsPerBay ?? '1') === '2' ? 2 : 1,
      hingeSide: b.str(params, 'hingeSide', 'left', ['left', 'right'] as const),
      shelfCount: b.int(params, 'shelvesPerDoorBay', 1, 0, 5),
      binsPerBay: b.int(params, 'binsPerBay', 3, 1, 5),
      doorOpenAngle: b.num(params, 'doorOpenAngle', 100, 80, 120),
      binItemKey: 'storage-bin-medium',
      binDims: STORAGE_BIN_DIMS,
      tote: sym === 'T' ? { cols: toteCols, rows: toteRows, width: toteWidth, depth: toteDepth, height: toteHeight, handleAllowance: toteHandle } : undefined,
    });
    if (sym === 'T') toteSlots += res.toteCount ?? 0;
    bayMotionIds.push(...res.motionIds);
  });

  // -------------------------------------------------------------------------
  // Worktop
  // -------------------------------------------------------------------------
  const layerT = 0.75;
  const topPart = b.sheetPart(`${ctx.componentName} worktop layer`, worktopMaterial, layerT, W, D, layers, {
    id: p('worktop'),
    installStepId: p('top'),
    solidIds: ['s-top-0'],
  });
  let replPart: string | undefined;
  const topHardware = ['wood-glue-16oz', 'pocket-hole-screws-100'];
  if (replaceableTop) {
    b.addItem({ itemKey: 'exterior-screws-5lb', qty: 1, description: `Exterior coated screws (5 lb box planning allowance) for countersunk fastening of the replaceable hardboard wear top (${ctx.componentName})`, moduleId: ctx.componentId });
    replPart = b.sheetPart(`${ctx.componentName} replaceable hardboard top`, 'hardboard', 0.125, W, D, 1, {
      id: p('replaceable-top'),
      installStepId: p('replace-top'),
      note: 'Replaceable sacrificial wear surface: countersunk screws only, no glue; replace when worn without rebuilding the structural top.',
    });
    topHardware.push('exterior-screws-5lb');
  }
  const topPartIds = replPart ? [topPart, replPart] : [topPart];
  const topStep = b.addStep({
    id: p('top'),
    title: 'Laminate and attach worktop',
    instruction: `Cut ${layers} structural worktop layer${layers > 1 ? 's' : ''} at ${W.toFixed(3)} x ${D.toFixed(3)} in. Glue and screw the layers together with edges flush, then fasten the top to the frame with clearance for seasonal movement. Sand and finish all faces.${replaceableTop ? ' Leave the hardboard wear layer for the next step.' : ''}`,
    tools: ['circular-saw', 'straight-edge', 'drill-driver', 'clamps', 'sander', 'square'],
    hardware: ['wood-glue-16oz', 'pocket-hole-screws-100'],
    partIds: [topPart],
    dependsOn: [frameStep],
    checkMeasurement: `Structural top is ${(H - replT).toFixed(3)} in above floor${replaceableTop ? ` (finished top ${H.toFixed(3)} in after the 1/8 in replaceable layer)` : ` (finished top ${H.toFixed(3)} in)`}; front overhang ${frontOverhang.toFixed(3)} in, side overhang ${sideOverhang.toFixed(3)} in; no rock.`,
  });
  let replaceStep: string | undefined;
  if (replPart) {
    replaceStep = b.addStep({
      id: p('replace-top'),
      title: 'Fit replaceable hardboard wear top',
      instruction: `Cut the 1/8 in hardboard to ${W.toFixed(3)} x ${D.toFixed(3)} in and fasten it with countersunk screws only (no glue) so it can be replaced without damaging the structural top. Keep screw heads flush; the edge overhang is intentionally usable for clamps.`,
      tools: ['circular-saw', 'straight-edge', 'drill-driver', 'sander', 'square'],
      hardware: ['pocket-hole-screws-100', 'exterior-screws-5lb'],
      partIds: [replPart],
      dependsOn: [topStep],
      checkMeasurement: 'Screw heads flush or slightly recessed; hardboard tight and flat; top height measured to the finished hardboard surface.',
      reviewPoint: true,
    });
  }
  for (let i = 0; i < layers; i++) {
    b.addSolid({
      id: p(`s-top-${i}`),
      name: `Worktop layer ${i + 1}`,
      role: 'top',
      center: [0, H - topT + layerT / 2 + i * layerT, 0],
      size: [W, layerT, D],
      materialId: worktopMaterial,
      partIds: [topPart],
    });
  }
  if (replPart) {
    b.addSolid({
      id: p('s-top-replaceable'),
      name: 'Replaceable hardboard wear top',
      role: 'top',
      center: [0, H - replT / 2, 0],
      size: [W, replT, D],
      materialId: 'hardboard',
      color: '#8f6b47',
      partIds: [replPart],
    });
  }
  if (frontOverhang >= 1.5) {
    b.check('wb.clamp-overhang', 'pass', 'ergonomic', 'Clamp access at top edge', `Front overhang ${frontOverhang.toFixed(2)} in (>= 1.5 in) gives F-clamps / edge clamps a place to bite along the front edge; side overhang ${sideOverhang.toFixed(2)} in.`, { frontOverhangIn: frontOverhang, sideOverhangIn: sideOverhang });
  } else {
    b.check('wb.clamp-overhang', 'warning', 'ergonomic', 'Little clamp overhang at top edge', `Front overhang ${frontOverhang.toFixed(2)} in is below the 1.5 in planning recommendation for F-clamps / edge clamps. Increase front overhang (or use bench-dog / vise clamping) if you need edge clamping.`, { frontOverhangIn: frontOverhang });
  }

  // Lower shelf
  if (includeLowerShelf) {
    const shelfPart = b.sheetPart(`${ctx.componentName} lower shelf`, 'plywood', 0.75, innerW, bayDepth, 1, {
      id: p('lower-shelf'),
      installStepId: p('lower-shelf'),
      solidIds: ['s-lower-shelf'],
    });
    const lowerShelfY = lift + railH;
    b.addSolid({
      id: p('s-lower-shelf'),
      name: 'Lower shelf',
      role: 'shelf',
      center: [0, lowerShelfY + 0.375, (bayFrontZ + bayBackZ) / 2],
      size: [innerW, 0.75, bayDepth],
      materialId: 'plywood',
      partIds: [shelfPart],
    });
    b.addStep({
      id: p('lower-shelf'),
      title: 'Fit lower shelf',
      instruction: `Cut the lower shelf ${innerW.toFixed(3)} x ${bayDepth.toFixed(3)} in and fasten it to the front and back lower stretchers (add cleats at the ends if desired).`,
      tools: ['circular-saw', 'drill-driver', 'tape-measure'],
      hardware: ['pocket-hole-screws-100'],
      partIds: [shelfPart],
      dependsOn: [frameStep],
      checkMeasurement: `Shelf sits level at ${(lowerShelfY + 0.75).toFixed(2)} in above floor.`,
    });
    b.addModel({
      kind: 'shelf',
      id: p('lower-shelf-model'),
      name: 'Lower shelf',
      spanIn: innerW,
      depthIn: bayDepth,
      thicknessIn: 0.75,
      material: 'plywood',
      loadLb: b.project.loads.shelfLoadLb,
      limitDivisor: 200,
    });
  }

  // -------------------------------------------------------------------------
  // Casters
  // -------------------------------------------------------------------------
  if (casterMetaObj) {
    const meta = casterMetaObj;
    const casterPositions: Array<[number, number]> = [
      [baseLeft + legW / 2, baseFront + legD / 2],
      [baseRight - legW / 2, baseFront + legD / 2],
      [baseLeft + legW / 2, baseBack - legD / 2],
      [baseRight - legW / 2, baseBack - legD / 2],
    ];
    b.addItem({ itemKey: meta.key, qty: 1, description: `Caster set (4) for ${ctx.componentName}`, moduleId: ctx.componentId });
    const swivel = meta.wheelDiameterIn + 2.0;
    casterPositions.forEach(([x, z], i) => {
      b.addSolid({
        id: p(`s-caster-${i}`),
        name: `Caster ${i + 1}`,
        role: 'caster',
        shape: 'cylinder',
        center: [x, lift / 2, z],
        size: [meta.wheelDiameterIn, lift, meta.wheelDiameterIn],
        color: '#333840',
        weightLb: meta.weightLb,
        partIds: [],
      });
      b.addMotion({
        id: p(`m-caster-${i}`),
        kind: 'caster',
        name: `Caster ${i + 1} swivel`,
        description: `Swivel envelope ${swivel.toFixed(1)} in square around caster`,
        envelopes: [boxFromExtents(x - swivel / 2, x + swivel / 2, 0.02, lift, z - swivel / 2, z + swivel / 2)],
      });
    });
    b.addStep({
      id: p('casters'),
      title: 'Mount casters',
      instruction: `Bolt the four casters through the leg/frame mounting points (use blocking or a mounting plate sized for the caster plate so the 2x4 leg has adequate bearing). Lock casters while building. Confirm swivel clearance on all four corners.`,
      tools: ['drill-driver', 'wrench', 'level', 'tape-measure'],
      hardware: [meta.key],
      partIds: [],
      dependsOn: [frameStep],
      checkMeasurement: 'All four casters contact the floor; frame level; swivel envelope clear of walls and stored objects.',
      caution: 'Caster rating assumes four casters share the load. Re-check capacity if the bench is moved over thresholds or loaded unevenly.',
    });
  }

  // Access zone in front
  const zoneDepth = b.project.ergonomics.workZoneDepthIn;
  addAccessZone(b, p('m-workzone'), 'Work zone in front', `Required ${zoneDepth} in deep standing/working clearance across the front of the bench`, -W / 2, W / 2, 0.05, H, -halfD, zoneDepth);

  // -------------------------------------------------------------------------
  // Models
  // -------------------------------------------------------------------------
  b.addModel({
    kind: 'work-surface',
    id: p('top-model'),
    name: 'Worktop',
    spanIn: innerW,
    depthIn: D,
    thicknessIn: structuralTopT,
    material: worktopMaterial,
    loadLb: b.project.loads.topLoadLb,
    pointLoad: true,
    limitDivisor: 300,
    warningDivisor: 360,
    ergonomic: true,
    heightIn: H,
    depthInReach: D,
    kneeProvided: openBayWidth >= 24,
    kneeWidthIn: openBayWidth,
    kneeHeightIn: bayTopY,
  });

  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const shelfCount = b.models.filter((m) => m.kind === 'shelf' && m.name !== 'Lower shelf').length;
  const drawerCount = symbols.filter((s) => s === 'D').length * b.int(params, 'drawersPerBank', 3, 1, 5);
  const binCount = symbols.filter((s) => s === 'B').length * b.int(params, 'binsPerBay', 3, 1, 5);
  const liveLoad =
    b.project.loads.topLoadLb +
    (includeLowerShelf ? b.project.loads.shelfLoadLb : 0) +
    shelfCount * b.project.loads.shelfLoadLb * 0.75 +
    drawerCount * b.project.loads.drawerLoadLb +
    binCount * STORAGE_BIN_DIMS.weightLb * 2 +
    toteSlots * 5; // empty tote shell planning weight (contents are user-loaded)

  if (casterMetaObj) {
    b.addModel({
      kind: 'casters',
      id: p('caster-model'),
      name: 'Caster set',
      casterKey: casterMetaObj.key,
      count: 4,
      selfWeightLb: selfWeight,
      liveLoadLb: liveLoad,
      dynamicFactor: 1.5,
    });
  }
  const footprintSqFt = (W * D) / 144;
  if (footprintSqFt > 0) {
    b.addModel({
      kind: 'bearing',
      id: p('bearing-model'),
      name: 'Workbench floor loading',
      weightLb: selfWeight + (includeLowerShelf ? b.project.loads.shelfLoadLb : 0),
      footprintSqFt,
      note: 'Static bench weight + lower shelf allowance; casters concentrate load at four points.',
    });
  }

  const door = b.project.transport ?? { doorwayWidthIn: 36, doorwayHeightIn: 80, notes: '' };
  b.addModel({
    kind: 'transport',
    id: p('transport-model'),
    name: 'Transport through doorway',
    widthIn: W,
    depthIn: D,
    heightIn: H,
    doorwayWidthIn: door.doorwayWidthIn,
    doorwayHeightIn: door.doorwayHeightIn,
    note: door.notes || 'Rolling/transport check only; turning space at the doorway and along the route is unknown and must be measured.',
  });
  b.addStep({
    id: p('finish'),
    title: 'Final check and finish',
    instruction: 'Confirm all moving components (drawers, doors, bins, casters) operate through their full travel. Sand edges, ease sharp corners, apply finish compatible with the intended use, and label the bench with its load limits.',
    tools: ['sander', 'tape-measure'],
    hardware: [],
    partIds: [],
    checkMeasurement: `Top load ${b.project.loads.topLoadLb} lb, shelf load ${b.project.loads.shelfLoadLb} lb, drawer load ${b.project.loads.drawerLoadLb} lb — see validation results.`,
    dependsOn: [replaceStep ?? topStep],
    reviewPoint: true,
  });

  return b.result();
}
