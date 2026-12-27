import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone } from './helpers';
import type { ParamField } from './fields';

export const PLANTER_FIELDS: ParamField[] = [
  { key: 'length', label: 'Overall length', type: 'number', unit: 'in', min: 24, max: 144, step: 1, group: 'Dimensions' },
  { key: 'width', label: 'Overall width', type: 'number', unit: 'in', min: 12, max: 48, step: 1, group: 'Dimensions' },
  { key: 'height', label: 'Overall height', type: 'number', unit: 'in', min: 10, max: 48, step: 1, group: 'Dimensions' },
  { key: 'slatNominal', label: 'Cedar slat size', type: 'select', options: [{ value: '1x6', label: '1 x 6 (5.5 in face)' }, { value: '1x4', label: '1 x 4 (3.5 in face)' }], group: 'Construction' },
  { key: 'fillType', label: 'Interior fill', type: 'select', options: [{ value: 'soil', label: 'Drainage gravel + soil / mix' }, { value: 'none', label: 'Empty (plants in pots)' }], group: 'Growing medium' },
  { key: 'soilDensityLbFt3', label: 'Wet soil / mix density', type: 'number', unit: 'lb/cu ft', min: 30, max: 130, step: 5, group: 'Growing medium', help: 'Saturated garden soil is often ~90–110 lb/cu ft; wet potting mix ~50–70. Use a conservative value.' },
  { key: 'gravelLayerIn', label: 'Drainage gravel layer', type: 'number', unit: 'in', min: 0, max: 5, step: 0.5, group: 'Growing medium' },
  { key: 'liner', label: 'Food-safe / geotextile liner', type: 'boolean', group: 'Growing medium' },
];

export function buildPlanter(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  // Frame/slat/bottom fasteners named by the assembly steps must be real demand lines.
  b.addItem({ itemKey: 'exterior-screws-5lb', qty: 1, description: `Exterior coated screws (5 lb box planning allowance) for ${ctx.componentName} walls and bottom slats`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'exterior-glue-16oz', qty: 1, description: `Exterior waterproof wood glue for ${ctx.componentName} joints`, moduleId: ctx.componentId });
  const L = b.num(params, 'length', 48, 24, 144);
  const Wd = b.num(params, 'width', 18, 12, 48);
  const H = b.num(params, 'height', 20, 10, 48);
  const slatNominal = b.str(params, 'slatNominal', '1x6', ['1x6', '1x4'] as const);
  const fillType = b.str(params, 'fillType', 'soil', ['soil', 'none'] as const);
  const soilDensity = b.num(params, 'soilDensityLbFt3', 80, 30, 130);
  const gravelLayerIn = b.num(params, 'gravelLayerIn', 2, 0, 5);
  const liner = b.bool(params, 'liner', true);
  const p = (s: string) => `planter-${s}`;
  const halfL = L / 2;
  const halfW = Wd / 2;
  const slatT = 0.75;
  const slatH = slatNominal === '1x6' ? 5.5 : 3.5;
  const gap = 0.25;
  const post = 1.5;
  let rows = Math.max(1, Math.floor((H + gap) / (slatH + gap)));
  while (rows > 1 && rows * slatH + (rows - 1) * gap > H - 0.5) rows--;
  const totalSlatH = rows * slatH + (rows - 1) * gap;
  const startY = Math.max(0.25, (H - totalSlatH) / 2);
  const sideSlatLen = Wd - 2 * slatT;
  const bottomCount = Math.max(2, Math.ceil((L - 2 * slatT) / 4.0));

  const postPart = b.linearPart(`${ctx.componentName} corner posts (2x2 cedar)`, 'cedar', '2x2', H, 4, {
    id: p('posts'),
    installStepId: p('walls'),
  });
  const fbPart = b.linearPart(`${ctx.componentName} front/back slats (${slatNominal} cedar)`, 'cedar', slatNominal, L, 2 * rows, {
    id: p('slats-fb'),
    installStepId: p('walls'),
  });
  const sidePart = b.linearPart(`${ctx.componentName} side slats (${slatNominal} cedar)`, 'cedar', slatNominal, sideSlatLen, 2 * rows, {
    id: p('slats-sides'),
    installStepId: p('walls'),
  });
  const bottomPart = b.linearPart(`${ctx.componentName} bottom slats (1x4 cedar)`, 'cedar', '1x4', sideSlatLen, bottomCount, {
    id: p('bottom-slats'),
    installStepId: p('bottom'),
  });

  const wallsStep = b.addStep({
    id: p('walls'),
    title: 'Assemble planter walls',
    instruction: `Cut four 2x2 corner posts to ${H.toFixed(3)} in. Fasten ${rows} ${slatNominal} slat rows on each face with exterior screws, leaving an 1/8 in gap between boards for drainage/expansion. Front/back slats run full length ${L.toFixed(3)} in; side slats run ${sideSlatLen.toFixed(3)} in between them.`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps', 'tape-measure'],
    hardware: ['exterior-screws-5lb', 'exterior-glue-16oz'],
    partIds: [postPart, fbPart, sidePart],
    checkMeasurement: `Outside footprint ${L.toFixed(3)} x ${Wd.toFixed(3)} in, height ${H.toFixed(3)} in; posts plumb; diagonal equal within 1/8 in.`,
  });
  const bottomStep = b.addStep({
    id: p('bottom'),
    title: 'Install bottom slats',
    instruction: `Space ${bottomCount} 1x4 cedar slats across the bottom with roughly 1/2–3/4 in drainage gaps. Fasten to the corner posts/cleats at a level height of 2 in above the base.`,
    tools: ['circular-saw', 'drill-driver', 'tape-measure', 'level'],
    hardware: ['exterior-screws-5lb'],
    partIds: [bottomPart],
    dependsOn: [wallsStep],
    checkMeasurement: `Bottom slats level at 2.00 in; gaps clear for drainage.`,
  });

  // Posts and slats
  const postX = halfL - slatT - post / 2;
  const postZ = halfW - slatT - post / 2;
  let pi = 0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.addSolid({
        id: p(`s-post-${pi++}`),
        name: 'Corner post',
        role: 'frame',
        center: [sx * postX, H / 2, sz * postZ],
        size: [post, H, post],
        materialId: 'cedar',
        partIds: [postPart],
      });
    }
  }
  for (let r = 0; r < rows; r++) {
    const yc = startY + slatH / 2 + r * (slatH + gap);
    b.addSolid({ id: p(`s-slat-front-${r}`), name: `Front slat ${r + 1}`, role: 'panel', center: [0, yc, -halfW + slatT / 2], size: [L, slatH, slatT], materialId: 'cedar', partIds: [fbPart] });
    b.addSolid({ id: p(`s-slat-back-${r}`), name: `Back slat ${r + 1}`, role: 'panel', center: [0, yc, halfW - slatT / 2], size: [L, slatH, slatT], materialId: 'cedar', partIds: [fbPart] });
    b.addSolid({ id: p(`s-slat-left-${r}`), name: `Left slat ${r + 1}`, role: 'panel', center: [-halfL + slatT / 2, yc, 0], size: [slatT, slatH, sideSlatLen], materialId: 'cedar', partIds: [sidePart] });
    b.addSolid({ id: p(`s-slat-right-${r}`), name: `Right slat ${r + 1}`, role: 'panel', center: [halfL - slatT / 2, yc, 0], size: [slatT, slatH, sideSlatLen], materialId: 'cedar', partIds: [sidePart] });
  }
  // bottom slats
  const innerLen = L - 2 * slatT;
  for (let i = 0; i < bottomCount; i++) {
    const cx = bottomCount === 1 ? 0 : -innerLen / 2 + 1.75 + (i * (innerLen - 3.5)) / (bottomCount - 1);
    b.addSolid({
      id: p(`s-bottom-${i}`),
      name: `Bottom slat ${i + 1}`,
      role: 'shelf',
      center: [cx, 1.625, 0],
      size: [3.5, 0.75, sideSlatLen],
      materialId: 'cedar',
      partIds: [bottomPart],
    });
  }

  // Growing medium
  const bottomTop = 2.0;
  const rim = 1.5;
  const soilInset = 0.3;
  const mediumW = L - 2 * slatT - 2 * soilInset;
  const mediumD = Wd - 2 * slatT - 2 * soilInset;
  const mediumArea = mediumW * mediumD;
  const totalFillH = Math.max(0, H - rim - bottomTop);
  let soilVolCf = 0;
  let gravelVolCf = 0;
  let soilWeight = 0;
  let gravelWeight = 0;
  if (fillType === 'soil' && totalFillH > 0.5) {
    const gravelT = Math.min(gravelLayerIn, totalFillH * 0.45);
    const soilT = totalFillH - gravelT;
    gravelVolCf = (mediumArea * gravelT) / 1728;
    soilVolCf = (mediumArea * soilT) / 1728;
    soilWeight = soilVolCf * soilDensity;
    gravelWeight = gravelVolCf * 95; // lb/cf loose gravel planning value
    if (gravelT > 0) {
      b.addSolid({
        id: p('s-gravel'),
        name: 'Drainage gravel layer',
        role: 'gravel',
        center: [0, bottomTop + gravelT / 2, 0],
        size: [mediumW, gravelT, mediumD],
        color: '#8b8b84',
        weightLb: gravelWeight,
        partIds: [],
      });
    }
    if (soilT > 0) {
      b.addSolid({
        id: p('s-soil'),
        name: 'Growing medium (saturated design weight)',
        role: 'soil',
        center: [0, bottomTop + gravelT + soilT / 2, 0],
        size: [mediumW, soilT, mediumD],
        color: '#5b4534',
        weightLb: soilWeight,
        partIds: [],
      });
    }
    b.addItem({ itemKey: 'drainage-gravel-0.5cf', qty: Math.ceil((gravelVolCf - 1e-9) / 0.5), description: `Drainage gravel for ${ctx.componentName}`, moduleId: ctx.componentId });
    b.addItem({ itemKey: 'potting-mix-2cf', qty: Math.ceil((soilVolCf - 1e-9) / 2.0), description: `Growing medium for ${ctx.componentName}`, moduleId: ctx.componentId });
  }
  if (liner) {
    b.addItem({ itemKey: 'planter-liner-roll', qty: 1, description: `Porous liner for ${ctx.componentName}`, moduleId: ctx.componentId });
  }
  const fillStep = b.addStep({
    id: p('fill'),
    title: 'Line, drain and fill',
    instruction: liner
      ? `Line the interior with porous geotextile/landscape fabric (not plastic) so soil stays in while water drains. Add ${gravelLayerIn.toFixed(1)} in of drainage gravel, then fill with growing medium leaving about ${rim.toFixed(1)} in of rim freeboard. Water thoroughly and top up settled mix.`
      : `Add ${gravelLayerIn.toFixed(1)} in of drainage gravel, then fill with growing medium leaving about ${rim.toFixed(1)} in of rim freeboard. Water thoroughly and top up settled mix.`,
    tools: ['tape-measure', 'utility-knife', 'wheelbarrow or tarp'],
    hardware: [...(liner ? ['planter-liner-roll'] : []), 'potting-mix-2cf', 'drainage-gravel-0.5cf'],
    partIds: [],
    dependsOn: [bottomStep],
    checkMeasurement: `Soil surface about ${(H - rim).toFixed(1)} in above floor; drainage holes/slats open; wet soil weight ${soilWeight.toFixed(0)} lb (design value).`,
  });

  if (fillType === 'soil' && soilVolCf > 0) {
    b.check(
      'planter.fill',
      'pass',
      'structural',
      'Planter fill and wet weight',
      `${soilVolCf.toFixed(2)} cu ft of growing medium (${soilWeight.toFixed(0)} lb at ${soilDensity} lb/cu ft) + ${gravelVolCf.toFixed(2)} cu ft gravel (${gravelWeight.toFixed(0)} lb). Structure adds ${b.solids.filter((s) => s.role !== 'soil' && s.role !== 'gravel').reduce((a, s) => a + (s.weightLb ?? 0), 0).toFixed(0)} lb.`,
      { soilCuFt: +soilVolCf.toFixed(2), soilWeightLb: +soilWeight.toFixed(0), gravelCuFt: +gravelVolCf.toFixed(2), gravelWeightLb: +gravelWeight.toFixed(0) },
    );
  }

  addAccessZone(b, p('m-access'), 'Gardening access zone', `Required ${b.project.ergonomics.workZoneDepthIn} in deep working clearance along the front of the planter`, -halfL, halfL, 0.05, H, -halfW, b.project.ergonomics.workZoneDepthIn);

  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  b.addModel({
    kind: 'bearing',
    id: p('bearing-model'),
    name: 'Planter loaded weight',
    weightLb: selfWeight,
    footprintSqFt: (L * Wd) / 144,
    note: 'Includes saturated growing medium and gravel at the density entered.',
  });

  b.addStep({
    id: p('finish'),
    title: 'Final check — planter',
    instruction: 'Inspect slat gaps and drainage, confirm all fasteners are exterior-rated and not protruding into the root zone, and check the loaded planter is stable on a level, structurally adequate surface.',
    tools: ['tape-measure', 'level'],
    hardware: [],
    partIds: [],
    dependsOn: [fillStep],
    reviewPoint: true,
  });

  return b.result();
}
