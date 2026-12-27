import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone } from './helpers';
import type { ParamField } from './fields';

export const TABLE_FIELDS: ParamField[] = [
  { key: 'width', label: 'Table length', type: 'number', unit: 'in', min: 30, max: 120, step: 1, group: 'Dimensions', help: 'The 3/4 in glue-up top is span-checked for the project work-surface load. Longer spans need thicker stock or less load.' },
  { key: 'depth', label: 'Table depth', type: 'number', unit: 'in', min: 18, max: 48, step: 1, group: 'Dimensions', help: 'Top is glued up from 1 x 4 boards (3.5 in actual width). Depths in 3.5 in increments avoid ripping the last board.' },
  { key: 'height', label: 'Finished height', type: 'number', unit: 'in', min: 24, max: 42, step: 0.5, group: 'Dimensions' },
  { key: 'lowerStretcher', label: 'Add lower stretchers', type: 'boolean', group: 'Options' },
  { key: 'apronNominal', label: 'Apron stock', type: 'select', options: [{ value: '1x4', label: '1 x 4 (3.5 in actual height)' }, { value: '1x3', label: '1 x 3 (2.5 in actual height)' }], group: 'Options' },
];

export function buildTable(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const W = b.num(params, 'width', 48, 30, 120);
  const D = b.num(params, 'depth', 28, 18, 48);
  const H = b.num(params, 'height', 30, 24, 42);
  const lowerStretcher = b.bool(params, 'lowerStretcher', false);
  const apronNominal = b.str(params, 'apronNominal', '1x4', ['1x4', '1x3'] as const);
  const apronH = apronNominal === '1x4' ? 3.5 : 2.5;
  const topT = 0.75;
  const legS = 1.5;
  const p = (s: string) => `table-${s}`;
  const halfW = W / 2;
  const halfD = D / 2;
  const legH = H - topT;
  const apronTopY = H - topT;
  const apronY0 = apronTopY - apronH;

  const boards = Math.ceil(D / 3.5 - 1e-9);
  const needsRip = boards * 3.5 > D + 0.01;
  const topPart = b.linearPart(`${ctx.componentName} top glue-up boards (1x4)`, 'lumber', '1x4', W, boards, {
    id: p('top-boards'),
    installStepId: p('top'),
    cutOps: needsRip ? ['crosscut', 'rip'] : ['crosscut'],
    requiresTools: needsRip ? ['table-saw'] : [],
    note: needsRip ? `Edge-glue ${boards} boards (nominal 3.5 in each) and rip the last board to reach ${D.toFixed(3)} in overall depth.` : `Edge-glue ${boards} boards (3.5 in actual each) to reach ${D.toFixed(3)} in.`,
    solidIds: ['s-top'],
  });
  const legPart = b.linearPart(`${ctx.componentName} legs (2x2)`, 'lumber', '2x2', legH, 4, {
    id: p('legs'),
    installStepId: p('frame'),
    solidIds: ['s-leg-0', 's-leg-1', 's-leg-2', 's-leg-3'],
  });
  const longApronLen = W - 2 * legS;
  const shortApronLen = Math.max(6, D - 2 * legS);
  const apronLongPart = b.linearPart(`${ctx.componentName} long aprons (${apronNominal})`, 'lumber', apronNominal, longApronLen, 2, {
    id: p('aprons-long'),
    installStepId: p('frame'),
    solidIds: ['s-apron-front', 's-apron-back'],
  });
  const apronShortPart = b.linearPart(`${ctx.componentName} short aprons (${apronNominal})`, 'lumber', apronNominal, shortApronLen, 2, {
    id: p('aprons-short'),
    installStepId: p('frame'),
    solidIds: ['s-apron-left', 's-apron-right'],
  });

  b.addStep({
    id: p('top'),
    title: 'Glue up tabletop',
    instruction: `Joint and edge-glue ${boards} 1x4 boards into a ${W.toFixed(3)} x ${D.toFixed(3)} in top. Use cauls or clamps to keep it flat, then scrape/sand the glue lines. ${needsRip ? `The last board requires a longitudinal rip to final width — this needs a table saw or track saw (or have the supplier rip it).` : 'No rip is required at this depth.'}`,
    tools: needsRip ? ['table-saw', 'clamps', 'sander', 'square'] : ['clamps', 'sander', 'square'],
    hardware: ['wood-glue-16oz'],
    partIds: [topPart],
    checkMeasurement: `Top flat within 1/16 in; overall ${W.toFixed(3)} x ${D.toFixed(3)} in; thickness ${topT} in.`,
    caution: needsRip ? 'Ripping the final board requires a rip-capable saw. The Tools status flags this until the cut is outsourced or a suitable saw is available.' : undefined,
  });
  const frameStep = b.addStep({
    id: p('frame'),
    title: 'Build table base',
    instruction: `Cut legs, aprons${lowerStretcher ? ' and lower stretchers' : ''}. Attach aprons between the legs with pocket screws or dowels, keeping the top of the aprons flush at ${apronTopY.toFixed(3)} in. Check square and no racking.`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps', 'pocket-hole-jig'],
    hardware: ['pocket-hole-screws-100', 'wood-glue-16oz'],
    partIds: [legPart, apronLongPart, apronShortPart],
    checkMeasurement: `Leg footprint ${W.toFixed(2)} x ${D.toFixed(2)} in; base square; apron top flush within 1/32 in.`,
  });
  b.addStep({
    id: p('attach-top'),
    title: 'Attach top to base',
    instruction: 'Fasten the top from inside the aprons with figure-eight fasteners or slotted holes to allow seasonal wood movement. Center the top with equal overhang on all sides, then finish.',
    tools: ['drill-driver', 'tape-measure', 'sander'],
    hardware: ['pocket-hole-screws-100'],
    partIds: [topPart],
    dependsOn: [p('top'), frameStep],
    checkMeasurement: 'Equal overhang at both ends and sides; table sits flat without rocking.',
  });

  // Solids
  b.addSolid({ id: p('s-top'), name: 'Glued-up tabletop', role: 'top', center: [0, H - topT / 2, 0], size: [W, topT, D], materialId: 'lumber', partIds: [topPart] });
  const legXs = [-halfW + legS / 2, halfW - legS / 2];
  const legZs = [-halfD + legS / 2, halfD - legS / 2];
  let li = 0;
  for (const lx of legXs) for (const lz of legZs) {
    b.addSolid({ id: p(`s-leg-${li}`), name: 'Table leg', role: 'frame', center: [lx, legH / 2, lz], size: [legS, legH, legS], materialId: 'lumber', partIds: [legPart] });
    li++;
  }
  const apYc = apronY0 + apronH / 2;
  b.addSolid({ id: p('s-apron-front'), name: 'Front apron', role: 'frame', center: [0, apYc, -halfD + legS / 2], size: [longApronLen, apronH, 0.75], materialId: 'lumber', partIds: [apronLongPart] });
  b.addSolid({ id: p('s-apron-back'), name: 'Back apron', role: 'frame', center: [0, apYc, halfD - legS / 2], size: [longApronLen, apronH, 0.75], materialId: 'lumber', partIds: [apronLongPart] });
  b.addSolid({ id: p('s-apron-left'), name: 'Left end apron', role: 'frame', center: [-halfW + legS / 2, apYc, 0], size: [0.75, apronH, shortApronLen], materialId: 'lumber', partIds: [apronShortPart] });
  b.addSolid({ id: p('s-apron-right'), name: 'Right end apron', role: 'frame', center: [halfW - legS / 2, apYc, 0], size: [0.75, apronH, shortApronLen], materialId: 'lumber', partIds: [apronShortPart] });

  const headerParts = [legPart, apronLongPart, apronShortPart];
  if (lowerStretcher) {
    const len = W - 2 * legS;
    const stPart = b.linearPart(`${ctx.componentName} lower stretchers (1x4)`, 'lumber', '1x4', len, 2, { id: p('stretchers'), installStepId: p('frame') });
    const sy = 10;
    b.addSolid({ id: p('s-stretcher-front'), name: 'Front lower stretcher', role: 'frame', center: [0, sy, -halfD + legS / 2], size: [len, 3.5, 0.75], materialId: 'lumber', partIds: [stPart] });
    b.addSolid({ id: p('s-stretcher-back'), name: 'Back lower stretcher', role: 'frame', center: [0, sy, halfD - legS / 2], size: [len, 3.5, 0.75], materialId: 'lumber', partIds: [stPart] });
    headerParts.push(stPart);
  }

  b.addModel({
    kind: 'work-surface',
    id: p('top-model'),
    name: 'Tabletop',
    spanIn: longApronLen,
    depthIn: D,
    thicknessIn: topT,
    material: 'lumber',
    loadLb: b.project.loads.topLoadLb,
    pointLoad: true,
    limitDivisor: 300,
    warningDivisor: 360,
    ergonomic: false,
    heightIn: H,
    depthInReach: D,
  });

  addAccessZone(b, p('m-access'), 'Seating / access zone', `Required ${b.project.ergonomics.workZoneDepthIn} in deep clearance along the seating side`, -halfW, halfW, 0.05, H, -halfD, b.project.ergonomics.workZoneDepthIn);

  b.addStep({
    id: p('finish'),
    title: 'Final check and finish',
    instruction: 'Sand through progressive grits, ease edges, and apply a finish on all faces to balance moisture movement. Confirm the table does not rock and that the top overhang is even.',
    tools: ['sander', 'tape-measure'],
    hardware: [],
    partIds: [],
    dependsOn: [p('attach-top')],
    reviewPoint: true,
  });

  return b.result();
}
