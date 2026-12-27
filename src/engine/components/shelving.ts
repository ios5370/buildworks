import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone, boxFromExtents } from './helpers';
import type { ParamField } from './fields';
import { CASTER_PARAM_OPTIONS, STORAGE_BIN_DIMS, casterMeta } from '../catalog';

export const SHELVING_FIELDS: ParamField[] = [
  { key: 'width', label: 'Overall width', type: 'number', unit: 'in', min: 18, max: 144, step: 1, group: 'Dimensions' },
  { key: 'depth', label: 'Overall depth', type: 'number', unit: 'in', min: 10, max: 30, step: 0.5, group: 'Dimensions' },
  { key: 'height', label: 'Overall height', type: 'number', unit: 'in', min: 18, max: 108, step: 1, group: 'Dimensions' },
  { key: 'shelfCount', label: 'Horizontal shelf levels (incl. top & bottom)', type: 'number', min: 2, max: 10, step: 1, group: 'Shelves & storage' },
  { key: 'material', label: 'Carcase & shelf material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'melamine', label: '3/4 in melamine' }, { value: 'mdf', label: '3/4 in MDF (painted)' }], group: 'Shelves & storage' },
  { key: 'toeKickHeight', label: 'Toe kick height', type: 'number', unit: 'in', min: 0, max: 8, step: 0.5, group: 'Shelves & storage' },
  { key: 'binsPerShelf', label: 'Removable bins per usable shelf', type: 'number', min: 0, max: 5, step: 1, group: 'Shelves & storage', help: '0 = no bins. Bins are purchased items and are checked for straight pull-out clearance.' },
  { key: 'casterType', label: 'Mobility', type: 'select', options: CASTER_PARAM_OPTIONS, group: 'Mobility' },
  { key: 'wallAnchor', label: 'Anchor to wall (anti-tip)', type: 'boolean', group: 'Safety' },
];

export function buildShelving(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  // Consumables/hardware named by the assembly steps are real demand lines (previously orphan references).
  b.addItem({ itemKey: 'wood-glue-16oz', qty: 1, description: `Wood glue for ${ctx.componentName} sides, back and shelves`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'pocket-hole-screws-100', qty: 1, description: `Pocket-hole screws (100 ct) for ${ctx.componentName} joinery`, moduleId: ctx.componentId });
  b.addItem({ itemKey: 'shelf-pins-4pk', qty: 1, description: `Shelf pins (4-pack) for adjustable shelves in ${ctx.componentName}`, moduleId: ctx.componentId });
  const W = b.num(params, 'width', 48, 18, 144);
  const D = b.num(params, 'depth', 18, 10, 30);
  const H = b.num(params, 'height', 72, 18, 108);
  const shelfCount = b.int(params, 'shelfCount', 5, 2, 10);
  const material = b.str(params, 'material', 'plywood', ['plywood', 'melamine', 'mdf'] as const);
  const toeKick = b.num(params, 'toeKickHeight', 4, 0, 8);
  const binsPerShelf = b.int(params, 'binsPerShelf', 0, 0, 5);
  const wallAnchor = b.bool(params, 'wallAnchor', true);
  const caster = casterMeta(b.str(params, 'casterType', 'none', ['none', '3in', '4in', '5in-heavy', '4.5in-owned'] as const));
  const lift = caster?.mountingHeightIn ?? 0;
  const t = 0.75;
  const backT = 0.25;
  const halfW = W / 2;
  const halfD = D / 2;
  const p = (s: string) => `shelf-${s}`;
  const innerW = W - 2 * t;
  const sideDepth = D;
  const shelfD = D - backT - 0.25;

  const topY = lift + H;
  const bottomY = lift + toeKick;

  // Parts
  const sidePart = b.sheetPart(`${ctx.componentName} side panel`, material, t, sideDepth, H, 2, {
    id: p('sides'),
    installStepId: p('carcase'),
    solidIds: ['s-side-l', 's-side-r'],
  });
  const backPart = b.sheetPart(`${ctx.componentName} back panel`, 'plywood', backT, innerW, H, 1, {
    id: p('back'),
    installStepId: p('back'),
    solidIds: ['s-back'],
  });
  const shelfPart = b.sheetPart(`${ctx.componentName} shelf / top / bottom`, material, t, innerW, shelfD, shelfCount, {
    id: p('shelves'),
    installStepId: p('shelves'),
    canRotate: true,
  });
  const toePart = toeKick > 0
    ? b.sheetPart(`${ctx.componentName} toe kick`, material, 0.75, innerW, toeKick, 1, { id: p('toe'), grain: 'length' })
    : undefined;

  // Solids — sides and back
  for (const [id, x] of [['s-side-l', -halfW + t / 2], ['s-side-r', halfW - t / 2]] as Array<[string, number]>) {
    b.addSolid({
      id,
      name: x < 0 ? 'Left side' : 'Right side',
      role: 'structure',
      center: [x, lift + H / 2, 0],
      size: [t, H, sideDepth],
      materialId: material,
      partIds: [sidePart],
    });
  }
  b.addSolid({
    id: p('s-back'),
    name: 'Back panel',
    role: 'back',
    center: [0, lift + H / 2, halfD - backT / 2],
    size: [innerW, H, backT],
    materialId: 'plywood',
    partIds: [backPart],
  });
  if (toePart) {
    b.addSolid({
      id: p('s-toe'),
      name: 'Recessed toe kick',
      role: 'panel',
      center: [0, lift + toeKick / 2, -halfD + 2.5],
      size: [innerW, toeKick, 0.75],
      materialId: material,
      partIds: [toePart],
    });
  }

  // Step 1: carcase + back
  const carcaseStep = b.addStep({
    id: p('carcase'),
    title: 'Assemble shelving sides and back',
    instruction: `Cut both side panels at ${H.toFixed(3)} x ${sideDepth.toFixed(3)} in. Stand them parallel and attach the back panel and bottom/top panels; check the carcase is square before locking joints.`,
    tools: ['circular-saw', 'straight-edge', 'drill-driver', 'square', 'clamps'],
    hardware: ['pocket-hole-screws-100', 'wood-glue-16oz'],
    partIds: [sidePart, shelfPart, backPart],
    checkMeasurement: `Outside width ${W.toFixed(3)} in, depth ${D.toFixed(3)} in; carcase square (diagonals equal).`,
  });
  if (toePart) {
    b.addStep({
      id: p('toe'),
      title: 'Fit recessed toe kick',
      instruction: `Fasten the toe kick board behind the front edge at the ${toeKick.toFixed(2)} in height shown.`,
      tools: ['drill-driver', 'tape-measure'],
      hardware: ['pocket-hole-screws-100'],
      partIds: [toePart],
      dependsOn: [carcaseStep],
    });
  }

  // Shelves geometry
  const bottomCenterY = bottomY + t / 2;
  const topCenterY = topY - t / 2;
  const shelfFrontZ = -halfD + 0.25;
  const shelfBackZ = halfD - backT;
  const shelfCenterZ = (shelfFrontZ + shelfBackZ) / 2;
  b.addSolid({
    id: p('s-level-0'),
    name: 'Bottom shelf',
    role: 'shelf',
    center: [0, bottomCenterY, shelfCenterZ],
    size: [innerW, t, shelfD],
    materialId: material,
    partIds: [shelfPart],
  });
  b.addSolid({
    id: p('s-level-top'),
    name: 'Top panel',
    role: 'shelf',
    center: [0, topCenterY, shelfCenterZ],
    size: [innerW, t, shelfD],
    materialId: material,
    partIds: [shelfPart],
  });
  const nAdj = shelfCount - 2;
  const bottomSurf = bottomY + t;
  const topBottom = topY - t;
  const shelfPositions: Array<{ level: number; centerY: number; topSurface: number; clearHeight: number; solidId: string }> = [];
  let clearGap = topBottom - bottomSurf;
  if (nAdj > 0) {
    clearGap = (topBottom - bottomSurf - nAdj * t) / (nAdj + 1);
    if (clearGap < 3) {
      b.check('shelf.level-spacing', 'warning', 'geometry', 'Shelf levels very tight', 'Requested shelf count leaves less than 3 in clear between levels.');
    }
    for (let j = 1; j <= nAdj; j++) {
      const yBottom = bottomSurf + j * clearGap + (j - 1) * t;
      const yCenter = yBottom + t / 2;
      const sid = p(`s-level-${j}`);
      b.addSolid({
        id: sid,
        name: `Adjustable shelf ${j}`,
        role: 'shelf',
        center: [0, yCenter, shelfCenterZ],
        size: [innerW, t, shelfD],
        materialId: material,
        partIds: [shelfPart],
      });
      shelfPositions.push({ level: j, centerY: yCenter, topSurface: yBottom + t, clearHeight: clearGap, solidId: sid });
    }
  }
  shelfPositions.unshift({ level: 0, centerY: bottomCenterY, topSurface: bottomSurf, clearHeight: nAdj > 0 ? clearGap : topBottom - bottomSurf, solidId: p('s-level-0') });
  shelfPositions.push({ level: shelfCount - 1, centerY: topCenterY, topSurface: topY + 0.0001, clearHeight: 0, solidId: p('s-level-top') });

  const shelfStep = b.addStep({
    id: p('shelves'),
    title: 'Install shelves and check load rating',
    instruction: `Fit ${nAdj} adjustable shelf${nAdj === 1 ? '' : 'ves'} (add pin holes or cleats at the spacing shown). Each shelf is ${innerW.toFixed(3)} x ${shelfD.toFixed(3)} in. Verify each shelf carries the intended ${b.project.loads.shelfLoadLb} lb without objectionable sag.`,
    tools: ['circular-saw', 'drill-driver', 'tape-measure', 'level', 'square'],
    hardware: ['shelf-pins-4pk', 'pocket-hole-screws-100'],
    partIds: [shelfPart],
    dependsOn: [carcaseStep],
    checkMeasurement: `Clear spacing between shelves ${clearGap.toFixed(2)} in; shelf deflection checked for ${b.project.loads.shelfLoadLb} lb uniform load.`,
  });

  // Shelf models for every level
  shelfPositions.forEach((sp, i) => {
    const names = i === 0 ? 'Bottom shelf' : i === shelfPositions.length - 1 ? 'Top panel (top storage surface)' : `Shelf level ${sp.level + 1}`;
    b.addModel({
      kind: 'shelf',
      id: p(`model-level-${i}`),
      name: names,
      spanIn: innerW,
      depthIn: shelfD,
      thicknessIn: t,
      material: material === 'mdf' || material === 'melamine' ? 'mdf' : 'plywood',
      loadLb: b.project.loads.shelfLoadLb,
      limitDivisor: 200,
    });
  });

  // Removable bins
  let binCount = 0;
  if (binsPerShelf > 0) {
    const usable = shelfPositions.filter((sp) => sp.level < shelfCount - 1);
    const slotW = innerW / binsPerShelf;
    if (slotW < 8.5) {
      b.check('shelf.bins-too-narrow', 'warning', 'geometry', 'Bins too narrow', `At ${binsPerShelf} bins across a ${innerW.toFixed(1)} in opening each slot is ${slotW.toFixed(1)} in; reduce bins per shelf or widen the unit.`);
    }
    b.addItem({ itemKey: 'storage-bin-medium', qty: usable.length * binsPerShelf, description: `Removable storage bins for ${ctx.componentName}`, moduleId: ctx.componentId });
    const frontZ = shelfFrontZ + 0.1;
    for (const sp of usable) {
      const binH = Math.max(2.5, Math.min(sp.clearHeight - 1.25, STORAGE_BIN_DIMS.height));
      const binD = Math.max(3, Math.min(shelfD - 1.0, STORAGE_BIN_DIMS.depth));
      const binW = Math.max(3, Math.min(slotW - 1.0, STORAGE_BIN_DIMS.width));
      for (let i = 0; i < binsPerShelf; i++) {
        const cx = -innerW / 2 + slotW * (i + 0.5);
        const cz = frontZ + binD / 2;
        b.addSolid({
          id: p(`s-bin-${sp.level}-${i}`),
          name: `Removable bin — level ${sp.level + 1}, position ${i + 1}`,
          role: 'bin',
          center: [cx, sp.topSurface + 0.05 + binH / 2, cz],
          size: [binW, binH, binD],
          color: '#4f86c6',
          opacity: 0.86,
          weightLb: STORAGE_BIN_DIMS.weightLb,
          partIds: [],
        });
        const travel = binD + 1.0;
        b.addMotion({
          id: p(`m-bin-${sp.level}-${i}`),
          kind: 'container',
          name: `Removable bin L${sp.level + 1}-${i + 1}`,
          description: `Straight pull-out, bin ${binD.toFixed(2)} in deep + 1 in finger clearance`,
          travelIn: travel,
          envelopes: [boxFromExtents(-innerW / 2 + slotW * i + 0.15, -innerW / 2 + slotW * (i + 1) - 0.15, sp.topSurface + 0.05, sp.topSurface + Math.max(sp.clearHeight, binH + 0.5), frontZ - travel, frontZ + 0.2)],
        });
        binCount++;
      }
    }
    b.addStep({
      id: p('bins'),
      title: 'Load removable bins and check pull-out',
      instruction: `Place ${binsPerShelf} bin${binsPerShelf > 1 ? 's' : ''} on each usable shelf (${usable.length} levels). Pull each bin straight out through its full travel and confirm it clears the shelf above and anything in front of the unit.`,
      tools: ['tape-measure'],
      hardware: ['storage-bin-medium'],
      partIds: [],
      dependsOn: [shelfStep],
      checkMeasurement: 'Every bin slides out without lifting or binding; full extension clear.',
    });
  }

  // Casters
  if (caster) {
    const positions: Array<[number, number]> = [
      [-halfW + 2.2, -halfD + 2.2],
      [halfW - 2.2, -halfD + 2.2],
      [-halfW + 2.2, halfD - 2.2],
      [halfW - 2.2, halfD - 2.2],
    ];
    b.addItem({ itemKey: caster.key, qty: 1, description: `Caster set for ${ctx.componentName}`, moduleId: ctx.componentId });
    const swivel = caster.wheelDiameterIn + 2.0;
    positions.forEach(([x, z], i) => {
      b.addSolid({
        id: p(`s-caster-${i}`),
        name: `Caster ${i + 1}`,
        role: 'caster',
        shape: 'cylinder',
        center: [x, lift / 2, z],
        size: [caster.wheelDiameterIn, lift, caster.wheelDiameterIn],
        weightLb: caster.weightLb,
        partIds: [],
      });
      b.addMotion({
        id: p(`m-caster-${i}`),
        kind: 'caster',
        name: `Caster ${i + 1} swivel`,
        description: `Swivel clearance ${swivel.toFixed(1)} in square`,
        envelopes: [boxFromExtents(x - swivel / 2, x + swivel / 2, 0.02, lift, z - swivel / 2, z + swivel / 2)],
      });
    });
    b.addStep({
      id: p('casters'),
      title: 'Mount casters',
      instruction: 'Reinforce the base corners for the caster plates, bolt on all four casters, and lock them during loading. Check swivel clearance all around.',
      tools: ['drill-driver', 'wrench', 'level'],
      hardware: [caster.key],
      partIds: [],
      checkMeasurement: 'Unit stands level on all four casters; caster swivel clear.',
      dependsOn: [carcaseStep],
    });
  }

  // Anti-tip anchoring
  const required = H >= 48 || H > 2.6 * D;
  if (wallAnchor) {
    b.addItem({ itemKey: 'anti-tip-kit', qty: 1, description: `Anti-tip wall anchor for ${ctx.componentName}`, moduleId: ctx.componentId });
  }
  b.addModel({
    kind: 'antitip',
    id: p('antitip-model'),
    name: 'Tip-over restraint',
    required,
    anchored: wallAnchor,
    heightIn: H,
    depthIn: D,
  });
  b.addStep({
    id: p('anchor'),
    title: required ? 'Anchor unit to wall' : 'Position unit and check stability',
    instruction: required
      ? 'Locate wall studs and fasten the anti-tip brackets/straps to both the unit and wall framing before loading shelves. This is required for tall or deep shelving.'
      : 'Set the unit in place, level it, and anchor to the wall if children, pets, or uneven floors are a concern.',
    tools: ['drill-driver', 'level', 'stud-finder'],
    hardware: wallAnchor ? ['anti-tip-kit'] : [],
    partIds: [],
    dependsOn: [shelfStep],
    reviewPoint: true,
    checkMeasurement: 'Unit plumb and restrained; no tipping when a loaded shelf is pulled forward.',
  });

  addAccessZone(b, p('m-access'), 'Access zone in front', `Required ${b.project.ergonomics.workZoneDepthIn} in deep access in front of shelving`, -halfW, halfW, 0.05, topY, -halfD, b.project.ergonomics.workZoneDepthIn);

  // Structural models
  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const liveLoad = shelfCount * b.project.loads.shelfLoadLb + binCount * STORAGE_BIN_DIMS.weightLb * 2;
  if (caster) {
    b.addModel({
      kind: 'casters',
      id: p('caster-model'),
      name: 'Caster set',
      casterKey: caster.key,
      count: 4,
      selfWeightLb: selfWeight,
      liveLoadLb: liveLoad,
      dynamicFactor: 1.5,
    });
  }
  b.addModel({
    kind: 'bearing',
    id: p('bearing-model'),
    name: 'Shelving floor loading',
    weightLb: selfWeight + shelfCount * b.project.loads.shelfLoadLb,
    footprintSqFt: (W * D) / 144,
  });

  b.addStep({
    id: p('finish'),
    title: 'Final check — shelving',
    instruction: 'Check all fasteners, confirm shelf supports are engaged, verify wall anchoring, and load from the bottom up. Keep heavy items on lower shelves.',
    tools: ['tape-measure', 'level'],
    hardware: [],
    partIds: [],
    dependsOn: [shelfStep],
    reviewPoint: true,
  });

  return b.result();
}
