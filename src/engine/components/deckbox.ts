import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone, boxFromExtents } from './helpers';
import type { ParamField } from './fields';
import { CASTER_PARAM_OPTIONS, casterMeta } from '../catalog';

export const DECKBOX_FIELDS: ParamField[] = [
  { key: 'length', label: 'Overall length', type: 'number', unit: 'in', min: 30, max: 96, step: 1, group: 'Dimensions' },
  { key: 'depth', label: 'Body depth', type: 'number', unit: 'in', min: 16, max: 36, step: 1, group: 'Dimensions' },
  { key: 'height', label: 'Closed height (incl. lid)', type: 'number', unit: 'in', min: 14, max: 36, step: 0.5, group: 'Dimensions' },
  { key: 'slatNominal', label: 'Cedar slat size', type: 'select', options: [{ value: '1x6', label: '1 x 6 (5.5 in face)' }, { value: '1x4', label: '1 x 4 (3.5 in face)' }], group: 'Construction' },
  { key: 'lidType', label: 'Lid type', type: 'select', options: [{ value: 'hinged-back', label: 'Hinged at back' }, { value: 'lift-off', label: 'Lift-off lid' }], group: 'Lid & access' },
  { key: 'lidOpenAngle', label: 'Hinge opening angle (hinged lid)', type: 'number', unit: 'deg', min: 80, max: 110, step: 5, group: 'Lid & access' },
  { key: 'lidOverhang', label: 'Lid front/side overhang', type: 'number', unit: 'in', min: 0, max: 2, step: 0.25, group: 'Lid & access' },
  { key: 'lidStay', label: 'Add lid support stays', type: 'boolean', group: 'Lid & access' },
  { key: 'casterType', label: 'Mobility', type: 'select', options: CASTER_PARAM_OPTIONS, group: 'Mobility' },
];

export function buildDeckBox(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  // Assembly steps name exterior screws and waterproof glue; include them as real demand lines.
  b.addItem({ itemKey: 'exterior-screws-5lb', qty: 1, description: `Exterior coated screws (5 lb box planning allowance) for ${ctx.componentName} body, lid battens and hardware`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'exterior-glue-16oz', qty: 1, description: `Exterior waterproof wood glue for ${ctx.componentName} joints and lid battens`, moduleId: ctx.componentId });
  const L = b.num(params, 'length', 48, 30, 96);
  const D = b.num(params, 'depth', 22, 16, 36);
  const H = b.num(params, 'height', 20, 14, 36);
  const slatNominal = b.str(params, 'slatNominal', '1x6', ['1x6', '1x4'] as const);
  const lidType = b.str(params, 'lidType', 'hinged-back', ['hinged-back', 'lift-off'] as const);
  const openAngle = b.num(params, 'lidOpenAngle', 95, 80, 110);
  const lidOverhang = b.num(params, 'lidOverhang', 0.5, 0, 2);
  const lidStay = b.bool(params, 'lidStay', true);
  const caster = casterMeta(b.str(params, 'casterType', 'none', ['none', '3in', '4in', '5in-heavy', '4.5in-owned'] as const));
  const lift = caster?.mountingHeightIn ?? 0;
  const p = (s: string) => `deckbox-${s}`;

  const halfL = L / 2;
  const halfD = D / 2;
  const slatT = 0.75;
  const slatH = slatNominal === '1x6' ? 5.5 : 3.5;
  const gap = 0.25;
  const post = 1.5;
  const lidTTotal = 1.5; // 3/4 lid panel + 3/4 cedar edge battens
  const bodyH = H - lift - lidTTotal;
  if (bodyH < 8) {
    b.check('deckbox.too-short', 'warning', 'geometry', 'Deck box body too short', 'Closed height minus lid and casters leaves less than 8 in of body depth.');
  }
  let rows = Math.max(1, Math.floor((bodyH + gap) / (slatH + gap)));
  while (rows > 1 && rows * slatH + (rows - 1) * gap > bodyH - 0.25) rows--;
  const totalSlatH = rows * slatH + (rows - 1) * gap;
  const startY = lift + Math.max(0.25, (bodyH - totalSlatH) / 2);
  const sideSlatLen = D - 2 * slatT;
  const lidW = L + 2 * lidOverhang;
  const lidD = D + lidOverhang;
  const lidBackZ = halfD;
  const lidBaseY = lift + bodyH;

  // Parts
  const postPart = b.linearPart(`${ctx.componentName} corner posts (2x2 cedar)`, 'cedar', '2x2', bodyH, 4, { id: p('posts'), installStepId: p('walls') });
  const fbPart = b.linearPart(`${ctx.componentName} front/back slats (${slatNominal} cedar)`, 'cedar', slatNominal, L, 2 * rows, { id: p('slats-fb'), installStepId: p('walls') });
  const sidePart = b.linearPart(`${ctx.componentName} side slats (${slatNominal} cedar)`, 'cedar', slatNominal, sideSlatLen, 2 * rows, { id: p('slats-sides'), installStepId: p('walls') });
  const bottomPart = b.sheetPart(`${ctx.componentName} bottom panel`, 'plywood-ext', 0.75, L - 2 * slatT - 0.1, D - 2 * slatT - 0.1, 1, { id: p('bottom'), installStepId: p('bottom') });
  const lidPart = b.sheetPart(`${ctx.componentName} lid panel`, 'plywood-ext', 0.75, lidW, lidD, 1, { id: p('lid'), cutOps: ['crosscut', 'rip'], installStepId: p('lid') });
  const trimLongPart = b.linearPart(`${ctx.componentName} lid edge battens (1x4 cedar)`, 'cedar', '1x4', lidW, 2, { id: p('lid-trim-long'), installStepId: p('lid') });
  const trimShortPart = b.linearPart(`${ctx.componentName} lid end battens (1x4 cedar)`, 'cedar', '1x4', Math.max(4, lidD - 7.0), 2, { id: p('lid-trim-short'), installStepId: p('lid') });

  // Steps
  const wallsStep = b.addStep({
    id: p('walls'),
    title: 'Assemble deck box body',
    instruction: `Cut four 2x2 cedar posts to ${bodyH.toFixed(3)} in. Fasten ${rows} ${slatNominal} slat rows with 1/8 in gaps, front/back slats overlapping the post ends (full ${L.toFixed(3)} in length) and side slats fitted between them (${sideSlatLen.toFixed(3)} in). Keep the body square.`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps', 'tape-measure'],
    hardware: ['exterior-screws-5lb', 'exterior-glue-16oz'],
    partIds: [postPart, fbPart, sidePart],
    checkMeasurement: `Body ${L.toFixed(3)} x ${D.toFixed(3)} in; diagonals equal within 1/8 in; posts start at ${lift.toFixed(2)} in (top of casters).`,
  });
  const bottomStep = b.addStep({
    id: p('bottom'),
    title: 'Fit bottom panel and interior floor',
    instruction: `Set the 3/4 in exterior plywood bottom on cleats inside the posts so its top surface is at ${(lift + 1.5).toFixed(2)} in above the floor. Fasten through the sides; seal cut edges.`,
    tools: ['circular-saw', 'drill-driver', 'tape-measure', 'level'],
    hardware: ['exterior-screws-5lb', 'exterior-glue-16oz'],
    partIds: [bottomPart],
    dependsOn: [wallsStep],
    checkMeasurement: `Interior clear depth approx. ${(D - 2 * slatT).toFixed(2)} in, length ${(L - 2 * slatT).toFixed(2)} in, floor top ${(lift + 1.5).toFixed(2)} in.`,
  });
  const lidStep = b.addStep({
    id: p('lid'),
    title: `Build and fit ${lidType === 'hinged-back' ? 'hinged' : 'lift-off'} lid`,
    instruction: `Cut exterior plywood lid at ${lidW.toFixed(3)} x ${lidD.toFixed(3)} in. Fasten cedar 1x4 edge battens on top (overhang the front edge to shed water) and seal all edges. ${lidType === 'hinged-back' ? `Install hinges at the back and ${lidStay ? 'lid support stays' : 'a prop stick'} so the lid opens ${openAngle} deg without racking.` : 'Fit two utility pulls and add rubber bumpers so the lid stays centered.'}`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps', 'sander'],
    hardware: ['exterior-screws-5lb', 'exterior-glue-16oz', 'utility-hinge-pair', 'utility-pull', 'hasp-latch', ...(lidType === 'hinged-back' && lidStay ? ['lid-stay-pair'] : [])],
    partIds: [lidPart, trimLongPart, trimShortPart],
    dependsOn: [wallsStep],
    checkMeasurement: `Closed lid top ${H.toFixed(2)} in above floor; 1/8–1/4 in reveal/clearance at body; full open swing clear of wall/ceiling.`,
  });

  // Solids: body
  const postX = halfL - slatT - post / 2;
  const postZ = halfD - slatT - post / 2;
  let pi = 0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.addSolid({ id: p(`s-post-${pi++}`), name: 'Corner post', role: 'frame', center: [sx * postX, lift + bodyH / 2, sz * postZ], size: [post, bodyH, post], materialId: 'cedar', partIds: [postPart] });
    }
  }
  for (let r = 0; r < rows; r++) {
    const yc = startY + slatH / 2 + r * (slatH + gap);
    b.addSolid({ id: p(`s-slat-front-${r}`), name: `Front slat ${r + 1}`, role: 'panel', center: [0, yc, -halfD + slatT / 2], size: [L, slatH, slatT], materialId: 'cedar', partIds: [fbPart] });
    b.addSolid({ id: p(`s-slat-back-${r}`), name: `Back slat ${r + 1}`, role: 'panel', center: [0, yc, halfD - slatT / 2], size: [L, slatH, slatT], materialId: 'cedar', partIds: [fbPart] });
    b.addSolid({ id: p(`s-slat-left-${r}`), name: `Left slat ${r + 1}`, role: 'panel', center: [-halfL + slatT / 2, yc, 0], size: [slatT, slatH, sideSlatLen], materialId: 'cedar', partIds: [sidePart] });
    b.addSolid({ id: p(`s-slat-right-${r}`), name: `Right slat ${r + 1}`, role: 'panel', center: [halfL - slatT / 2, yc, 0], size: [slatT, slatH, sideSlatLen], materialId: 'cedar', partIds: [sidePart] });
  }
  b.addSolid({
    id: p('s-bottom'),
    name: 'Bottom panel',
    role: 'floor',
    center: [0, lift + 1.125, 0],
    size: [L - 2 * slatT - 0.1, 0.75, D - 2 * slatT - 0.1],
    materialId: 'plywood-ext',
    partIds: [bottomPart],
  });

  // Lid solids
  const lidXc = 0;
  const lidZc = lidBackZ - lidD / 2;
  b.addSolid({
    id: p('s-lid'),
    name: 'Lid panel',
    role: 'lid',
    center: [lidXc, lidBaseY + 0.375, lidZc],
    size: [lidW, 0.75, lidD],
    materialId: 'plywood-ext',
    partIds: [lidPart],
  });
  // top battens
  const trimY = lidBaseY + 0.75 + 0.375;
  b.addSolid({ id: p('s-trim-front'), name: 'Lid front batten', role: 'trim', center: [0, trimY, lidBackZ - lidD + 1.75], size: [lidW, 0.75, 3.5], materialId: 'cedar', partIds: [trimLongPart] });
  b.addSolid({ id: p('s-trim-back'), name: 'Lid back batten', role: 'trim', center: [0, trimY, lidBackZ - 1.75], size: [lidW, 0.75, 3.5], materialId: 'cedar', partIds: [trimLongPart] });
  const shortLen = Math.max(4, lidD - 7.0);
  b.addSolid({ id: p('s-trim-left'), name: 'Lid left batten', role: 'trim', center: [-lidW / 2 + 1.75, trimY, lidZc], size: [3.5, 0.75, shortLen], materialId: 'cedar', partIds: [trimShortPart] });
  b.addSolid({ id: p('s-trim-right'), name: 'Lid right batten', role: 'trim', center: [lidW / 2 - 1.75, trimY, lidZc], size: [3.5, 0.75, shortLen], materialId: 'cedar', partIds: [trimShortPart] });
  // pulls / hinges small decor solids
  b.addSolid({ id: p('s-pull-front'), name: 'Front utility pull', role: 'decor', center: [0, lift + bodyH * 0.62, -halfD - 0.6], size: [5, 0.7, 1.0], color: '#3d424a', weightLb: 0.35, partIds: [] });
  b.addSolid({ id: p('s-hasp'), name: 'Hasp latch', role: 'decor', center: [0, lidBaseY - 0.1, -halfD - 0.55], size: [2.5, 2.0, 0.35], color: '#9b8b63', weightLb: 0.4, partIds: [] });

  // Lid motion
  if (lidType === 'hinged-back') {
    const a = (openAngle * Math.PI) / 180;
    const margin = 1.0;
    const backReach = Math.max(0, -lidD * Math.cos(a));
    const x0 = -lidW / 2 - margin;
    const x1 = lidW / 2 + margin;
    const z0 = lidBackZ - lidD - margin;
    const z1 = lidBackZ + backReach + margin;
    const y0 = lidBaseY - 0.25;
    const y1 = lidBaseY + lidD + 0.75 * margin + 0.5;
    b.addMotion({
      id: p('m-lid'),
      kind: 'lid',
      name: 'Hinged lid',
      description: `Lid opens ${openAngle} deg about the back edge; requires clear headroom and rear clearance`,
      angleDeg: openAngle,
      travelIn: lidD,
      envelopes: [{ center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0] }],
    });
  } else {
    b.addMotion({
      id: p('m-lid'),
      kind: 'lid',
      name: 'Lift-off lid',
      description: 'Lid lifts straight up 18 in and then must clear the body footprint',
      travelIn: 18,
      envelopes: [boxFromExtents(-lidW / 2 - 0.5, lidW / 2 + 0.5, lidBaseY - 0.1, H + 18, lidBackZ - lidD - 0.5, lidBackZ + 0.5)],
    });
  }

  // Hinges/stays/pulls/hasp items
  b.addItem({ itemKey: 'utility-pull', qty: 2, description: `Side/front utility pulls for ${ctx.componentName}`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'hasp-latch', qty: 1, description: `Hasp latch for ${ctx.componentName}`, moduleId: ctx.componentId });
  if (lidType === 'hinged-back') {
    b.addItem({ itemKey: 'utility-hinge-pair', qty: 1, description: `Lid hinges for ${ctx.componentName}`, moduleId: ctx.componentId });
    if (lidStay) b.addItem({ itemKey: 'lid-stay-pair', qty: 1, description: `Lid support stays for ${ctx.componentName}`, moduleId: ctx.componentId });
  }

  // Casters
  if (caster) {
    const positions: Array<[number, number]> = [
      [-halfL + 2.2, -halfD + 2.2],
      [halfL - 2.2, -halfD + 2.2],
      [-halfL + 2.2, halfD - 2.2],
      [halfL - 2.2, halfD - 2.2],
    ];
    b.addItem({ itemKey: caster.key, qty: 1, description: `Caster set for ${ctx.componentName}`, moduleId: ctx.componentId });
    const swivel = caster.wheelDiameterIn + 2.0;
    positions.forEach(([x, z], i) => {
      b.addSolid({ id: p(`s-caster-${i}`), name: `Caster ${i + 1}`, role: 'caster', shape: 'cylinder', center: [x, lift / 2, z], size: [caster.wheelDiameterIn, lift, caster.wheelDiameterIn], weightLb: caster.weightLb, partIds: [] });
      b.addMotion({ id: p(`m-caster-${i}`), kind: 'caster', name: `Caster ${i + 1} swivel`, description: `Swivel clearance ${swivel.toFixed(1)} in square`, envelopes: [boxFromExtents(x - swivel / 2, x + swivel / 2, 0.02, lift, z - swivel / 2, z + swivel / 2)] });
    });
    b.addStep({
      id: p('casters'),
      title: 'Mount deck box casters',
      instruction: 'Through-bolt the four casters to corner blocking or a plywood base frame (do not rely on screws into cedar end grain). Lock casters when the box is used as a seat.',
      tools: ['drill-driver', 'wrench', 'level'],
      hardware: [caster.key],
      partIds: [],
      dependsOn: [bottomStep],
      checkMeasurement: 'All casters contact the floor; lock levers accessible; swivel clear.',
    });
  }

  // Access zone (front, seat height + lid opening handled separately)
  addAccessZone(b, p('m-access'), 'Front access zone', `Required ${b.project.ergonomics.workZoneDepthIn} in deep access in front of the deck box`, -halfL, halfL, 0.05, H, -halfD - lidOverhang, b.project.ergonomics.workZoneDepthIn);

  // Models
  b.addModel({
    kind: 'work-surface',
    id: p('lid-model'),
    name: 'Lid (seat) load',
    spanIn: lidD,
    depthIn: lidW,
    thicknessIn: 0.75,
    material: 'plywood',
    loadLb: b.project.loads.topLoadLb,
    pointLoad: true,
    limitDivisor: 300,
    warningDivisor: 360,
    ergonomic: false,
    label: 'lid',
  });
  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const live = b.project.loads.storageLoadLb;
  if (caster) {
    b.addModel({
      kind: 'casters',
      id: p('caster-model'),
      name: 'Caster set',
      casterKey: caster.key,
      count: 4,
      selfWeightLb: selfWeight,
      liveLoadLb: live + b.project.loads.topLoadLb * 0.5,
      dynamicFactor: 1.5,
    });
  }
  b.addModel({
    kind: 'bearing',
    id: p('bearing-model'),
    name: 'Deck box loaded weight',
    weightLb: selfWeight + live,
    footprintSqFt: (L * D) / 144,
    note: `Includes ${live} lb stored contents allowance; add seat load if used as a bench.`,
  });

  b.addStep({
    id: p('finish'),
    title: 'Final check — deck box',
    instruction: 'Operate the lid through its full arc, confirm stays/hinges are secure, check the lid drains away from the opening, and seal all end grain and cut edges with exterior finish. Keep the hasp aligned.',
    tools: ['tape-measure', 'sander', 'level'],
    hardware: [],
    partIds: [],
    dependsOn: [lidStep],
    reviewPoint: true,
  });

  return b.result();
}
