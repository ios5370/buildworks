import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone, boxFromExtents, doorSweepEnvelope } from './helpers';
import type { ParamField } from './fields';
import { CASTER_PARAM_OPTIONS, casterMeta } from '../catalog';

export const ENCLOSURE_FIELDS: ParamField[] = [
  { key: 'width', label: 'External width', type: 'number', unit: 'in', min: 10, max: 48, step: 0.5, group: 'Dimensions' },
  { key: 'depth', label: 'External depth', type: 'number', unit: 'in', min: 8, max: 36, step: 0.5, group: 'Dimensions' },
  { key: 'height', label: 'Body height (excl. wheels)', type: 'number', unit: 'in', min: 6, max: 36, step: 0.5, group: 'Dimensions' },
  { key: 'material', label: 'Panel material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'mdf', label: '3/4 in MDF (painted)' }, { value: 'melamine', label: '3/4 in melamine' }], group: 'Construction' },
  { key: 'closure', label: 'Closure type', type: 'select', options: [{ value: 'hinged-door', label: 'Hinged front door' }, { value: 'removable-front', label: 'Removable front panel' }, { value: 'removable-lid', label: 'Removable top lid' }], group: 'Closure & access' },
  { key: 'removableTray', label: 'Removable equipment tray', type: 'boolean', group: 'Closure & access' },
  { key: 'ventCount', label: 'Passive vent cutouts', type: 'number', min: 0, max: 4, step: 1, group: 'Closure & access' },
  { key: 'handle', label: 'Add handle / pull', type: 'boolean', group: 'Closure & access' },
  { key: 'casterType', label: 'Mobility', type: 'select', options: CASTER_PARAM_OPTIONS, group: 'Mobility' },
];

export function buildEnclosure(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const W = b.num(params, 'width', 20, 10, 48);
  const D = b.num(params, 'depth', 16, 8, 36);
  const H = b.num(params, 'height', 12, 6, 36);
  const material = b.str(params, 'material', 'plywood', ['plywood', 'mdf', 'melamine'] as const);
  const closure = b.str(params, 'closure', 'hinged-door', ['hinged-door', 'removable-front', 'removable-lid'] as const);
  const removableTray = b.bool(params, 'removableTray', true);
  const ventCount = b.int(params, 'ventCount', 2, 0, 4);
  const handle = b.bool(params, 'handle', true);
  const caster = casterMeta(b.str(params, 'casterType', 'none', ['none', '3in', '4in', '5in-heavy', '4.5in-owned'] as const));
  const lift = caster?.mountingHeightIn ?? 0;
  const t = 0.75;
  const backT = 0.5;
  const halfW = W / 2;
  const halfD = D / 2;
  const totalH = H + lift;
  const p = (s: string) => `enc-${s}`;
  const y0 = lift;
  const y1 = lift + H;
  const frontOverlayZ0 = -halfD - t;
  const frontOverlayZ1 = -halfD;

  if (closure !== 'removable-lid') {
    // bottom, top, sides, back; front closure overlays
    const topPart = b.sheetPart(`${ctx.componentName} top`, material, t, W, D, 1, { id: p('top'), cutOps: ventCount > 0 ? ['crosscut', 'hole'] : undefined, installStepId: p('box') });
    const bottomPart = b.sheetPart(`${ctx.componentName} bottom`, material, t, W, D, 1, { id: p('bottom'), installStepId: p('box') });
    const sidePart = b.sheetPart(`${ctx.componentName} side`, material, t, H - 2 * t, D, 2, { id: p('sides'), installStepId: p('box') });
    const backPart = b.sheetPart(`${ctx.componentName} back`, 'plywood', backT, W - 2 * t, H - 2 * t, 1, { id: p('back'), installStepId: p('box') });
    const closurePart = b.sheetPart(`${ctx.componentName} ${closure === 'hinged-door' ? 'door' : 'removable front panel'}`, material, t, W - 0.125, H - 0.125, 1, { id: p('front-closure'), installStepId: p('closure') });
    const sideOpsCut = ventCount > 0;

    const boxStep = b.addStep({
      id: p('box'),
      title: 'Assemble enclosure carcase',
      instruction: `Cut bottom, top, sides and back. Glue and screw the carcase square, keeping the back flush and the interior clear for the equipment tray. Sand interior edges.`,
      tools: ['circular-saw', 'drill-driver', 'square', 'clamps'],
      hardware: ['wood-glue-16oz', 'pocket-hole-screws-100'],
      partIds: [topPart, bottomPart, sidePart, backPart],
      checkMeasurement: `External ${W.toFixed(3)} x ${D.toFixed(3)} x ${H.toFixed(3)} in; diagonals equal within 1/16 in.`,
    });
    // solids
    b.addSolid({ id: p('s-bottom'), name: 'Bottom', role: 'structure', center: [0, y0 + t / 2, 0], size: [W, t, D], materialId: material, partIds: [bottomPart] });
    b.addSolid({ id: p('s-top'), name: 'Top', role: 'structure', center: [0, y1 - t / 2, 0], size: [W, t, D], materialId: material, partIds: [topPart] });
    b.addSolid({ id: p('s-side-l'), name: 'Left side', role: 'side', center: [-halfW + t / 2, lift + H / 2, 0], size: [t, H - 2 * t, D], materialId: material, partIds: [sidePart] });
    b.addSolid({ id: p('s-side-r'), name: 'Right side', role: 'side', center: [halfW - t / 2, lift + H / 2, 0], size: [t, H - 2 * t, D], materialId: material, partIds: [sidePart] });
    b.addSolid({ id: p('s-back'), name: 'Back panel', role: 'back', center: [0, lift + H / 2, halfD - backT / 2], size: [W - 2 * t, H - 2 * t, backT], materialId: 'plywood', partIds: [backPart] });
    b.addSolid({ id: p('s-closure'), name: closure === 'hinged-door' ? 'Front door' : 'Removable front panel', role: closure === 'hinged-door' ? 'door' : 'front', center: [0, lift + H / 2, (frontOverlayZ0 + frontOverlayZ1) / 2], size: [W - 0.125, H - 0.125, t], materialId: material, partIds: [closurePart] });
    void sideOpsCut;

    if (closure === 'hinged-door') {
      b.addItem({ itemKey: 'utility-hinge-pair', qty: 1, description: `Door hinges for ${ctx.componentName}`, moduleId: ctx.componentId });
      if (handle) b.addItem({ itemKey: 'utility-pull', qty: 1, description: `Door pull for ${ctx.componentName}`, moduleId: ctx.componentId });
      b.addMotion({
        id: p('m-door'),
        kind: 'door',
        name: 'Front door swing',
        description: 'Hinged left, opens 110 deg outward',
        angleDeg: 110,
        travelIn: W,
        envelopes: [doorSweepEnvelope({ hingeX: -halfW, dir: 1, width: W - 0.125, depthThickness: t, y0: lift + 0.0625, y1: lift + H - 0.0625, hingeZ: -halfD, angleDeg: 110, margin: 0.75 })],
      });
      b.addStep({
        id: p('closure'),
        title: 'Hang enclosure door',
        instruction: `Mount hinges on the left edge, set the door with even 1/16–1/8 in reveals, and fit the pull. Confirm the door opens 110 deg without binding, then add a magnetic catch or latch if transport will occur.`,
        tools: ['drill-driver', 'square', 'tape-measure'],
        hardware: ['utility-hinge-pair', ...(handle ? ['utility-pull'] : [])],
        partIds: [closurePart],
        dependsOn: [boxStep],
        checkMeasurement: 'Door opens fully; 1/16–1/8 in reveals; no sag.',
      });
    } else {
      if (handle) b.addItem({ itemKey: 'utility-pull', qty: 1, description: `Front panel pull for ${ctx.componentName}`, moduleId: ctx.componentId });
      const travel = 18;
      b.addMotion({
        id: p('m-front'),
        kind: 'slide',
        name: 'Removable front panel pull-off',
        description: `Panel pulls straight forward ${travel} in, then is lifted clear`,
        travelIn: travel,
        envelopes: [boxFromExtents(-halfW - 0.5, halfW + 0.5, lift - 0.25, lift + H + 0.25, frontOverlayZ0 - travel, frontOverlayZ1 + 0.25)],
      });
      b.addStep({
        id: p('closure'),
        title: 'Fit removable front panel',
        instruction: `Fit the removable front with locating cleats or captive thumbscrews and a pull. Confirm it seats flush and pulls straight off through ${travel} in of clear space.`,
        tools: ['drill-driver', 'tape-measure', 'square'],
        hardware: handle ? ['utility-pull'] : [],
        partIds: [closurePart],
        dependsOn: [boxStep],
        checkMeasurement: `Panel pulls straight off ${travel} in; no interference with tray or equipment.`,
      });
    }

    // Fixed or removable tray
    const trayT = 0.5;
    const trayW = W - 2 * t - 0.5;
    const trayD = D - backT - 0.5;
    const trayY = lift + t + 0.75;
    const trayPart = b.sheetPart(`${ctx.componentName} equipment tray`, 'plywood', trayT, trayW, trayD, 1, { id: p('tray'), installStepId: p('tray') });
    // Center the tray in the clear interior depth (front face -halfD to back panel inner face halfD - backT), leaving 0.25 in front/back clearance.
    b.addSolid({ id: p('s-tray'), name: 'Equipment tray', role: 'shelf', center: [0, trayY + trayT / 2, -backT / 2], size: [trayW, trayT, trayD], materialId: 'plywood', partIds: [trayPart] });
    b.addModel({
      kind: 'shelf',
      id: p('tray-model'),
      name: 'Equipment tray',
      spanIn: trayW,
      depthIn: trayD,
      thicknessIn: trayT,
      material: 'plywood',
      loadLb: b.project.loads.enclosureEquipmentLb,
      limitDivisor: 200,
    });
    if (removableTray) {
      const travel = trayD + 2.0;
      b.addMotion({
        id: p('m-tray'),
        kind: 'container',
        name: 'Removable equipment tray',
        description: `Tray slides straight out ${travel.toFixed(1)} in after front closure is opened/removed`,
        travelIn: travel,
        envelopes: [boxFromExtents(-trayW / 2 - 0.25, trayW / 2 + 0.25, trayY - 0.25, trayY + 1.5, -halfD - travel, -halfD + 0.5)],
        movingSolidIds: [p('s-tray')], directionLocal: [0, 0, -1], poseKind: 'translate', maxTravelIn: travel,
        fidelity: 'Straight translation of the tray shelf only; equipment and cables on the tray are not modeled and must be secured/removed by the user.',
      });
    }
    b.addStep({
      id: p('tray'),
      title: removableTray ? 'Fit removable equipment tray' : 'Install fixed equipment tray',
      instruction: removableTray
        ? `Fit the 1/2 in plywood tray on side cleats or slides so it can be pulled out after the front closure is open. Confirm the tray clears the back panel and carries ${b.project.loads.enclosureEquipmentLb} lb without binding.`
        : `Fasten the 1/2 in plywood tray on side cleats at the height shown. Check it carries ${b.project.loads.enclosureEquipmentLb} lb without objectionable sag.`,
      tools: ['circular-saw', 'drill-driver', 'tape-measure', 'square'],
      hardware: ['pocket-hole-screws-100'],
      partIds: [trayPart],
      dependsOn: [boxStep],
      checkMeasurement: `Tray load ${b.project.loads.enclosureEquipmentLb} lb; full pull-out clear when front is open.`,
    });
  } else {
    // Removable-lid variant: bottom, sides up to top, back, inset fixed front, overlay lid
    const bottomPart = b.sheetPart(`${ctx.componentName} bottom`, material, t, W, D, 1, { id: p('bottom'), installStepId: p('box') });
    const sidePart = b.sheetPart(`${ctx.componentName} side`, material, t, H - t, D, 2, { id: p('sides'), installStepId: p('box') });
    const backPart = b.sheetPart(`${ctx.componentName} back`, 'plywood', backT, W - 2 * t, H - 2 * t, 1, { id: p('back'), installStepId: p('box') });
    const frontPart = b.sheetPart(`${ctx.componentName} fixed front`, material, t, W - 2 * t, H - 2 * t, 1, { id: p('front'), installStepId: p('box') });
    const lidW = W + 0.5;
    const lidD = D + 0.5;
    const lidPart = b.sheetPart(`${ctx.componentName} removable lid`, material, t, lidW, lidD, 1, { id: p('lid'), cutOps: ventCount > 0 ? ['crosscut', 'rip', 'hole'] : ['crosscut', 'rip'], installStepId: p('lid') });

    const boxStep = b.addStep({
      id: p('box'),
      title: 'Assemble open-top enclosure carcase',
      instruction: `Cut bottom, sides, back and fixed front panel. Glue and screw the carcase square; the top edges of the sides and front must be flush and level to seat the removable lid.`,
      tools: ['circular-saw', 'drill-driver', 'square', 'clamps'],
      hardware: ['wood-glue-16oz', 'pocket-hole-screws-100'],
      partIds: [bottomPart, sidePart, backPart, frontPart],
      checkMeasurement: `External body ${W.toFixed(3)} x ${D.toFixed(3)} x ${(H - t).toFixed(3)} in; top edges flush and level.`,
    });
    b.addSolid({ id: p('s-bottom'), name: 'Bottom', role: 'structure', center: [0, y0 + t / 2, 0], size: [W, t, D], materialId: material, partIds: [bottomPart] });
    b.addSolid({ id: p('s-side-l'), name: 'Left side', role: 'side', center: [-halfW + t / 2, lift + (H - t) / 2 + t / 2, 0], size: [t, H - t, D], materialId: material, partIds: [sidePart] });
    b.addSolid({ id: p('s-side-r'), name: 'Right side', role: 'side', center: [halfW - t / 2, lift + (H - t) / 2 + t / 2, 0], size: [t, H - t, D], materialId: material, partIds: [sidePart] });
    b.addSolid({ id: p('s-back'), name: 'Back panel', role: 'back', center: [0, lift + H / 2, halfD - backT / 2], size: [W - 2 * t, H - 2 * t, backT], materialId: 'plywood', partIds: [backPart] });
    b.addSolid({ id: p('s-front'), name: 'Fixed front panel', role: 'front', center: [0, lift + H / 2, -halfD + t / 2], size: [W - 2 * t, H - 2 * t, t], materialId: material, partIds: [frontPart] });
    b.addSolid({ id: p('s-lid'), name: 'Removable lid', role: 'lid', center: [0, y1 - t / 2, 0], size: [lidW, t, lidD], materialId: material, partIds: [lidPart] });
    if (handle) b.addItem({ itemKey: 'utility-pull', qty: 1, description: `Lid pull for ${ctx.componentName}`, moduleId: ctx.componentId });
    const travel = 18;
    b.addMotion({
      id: p('m-lid'),
      kind: 'lid',
      name: 'Removable lid lift-off',
      description: `Lid lifts straight up ${travel} in then is set aside`,
      travelIn: travel,
      envelopes: [boxFromExtents(-lidW / 2 - 0.5, lidW / 2 + 0.5, y1 - t - 0.1, y1 + travel, -lidD / 2 - 0.5, lidD / 2 + 0.5)],
    });
    b.addStep({
      id: p('lid'),
      title: 'Fit removable lid',
      instruction: `Cut the lid with a 1/4 in overhang on all sides. Fit rubber bumpers/alignment cleats so the lid seats without sliding, and add a pull. Lift the lid straight up ${travel} in to remove it.`,
      tools: ['circular-saw', 'drill-driver', 'square', 'sander'],
      hardware: handle ? ['utility-pull'] : [],
      partIds: [lidPart],
      dependsOn: [boxStep],
      checkMeasurement: 'Lid sits flush, no rocking; lift-off clearance clear.',
    });

    const trayT = 0.5;
    const trayW = W - 2 * t - 0.5;
    const trayD = D - 2 * t - 0.5;
    const trayY = lift + t + 0.75;
    const trayPart = b.sheetPart(`${ctx.componentName} equipment tray`, 'plywood', trayT, trayW, trayD, 1, { id: p('tray'), installStepId: p('tray') });
    b.addSolid({ id: p('s-tray'), name: 'Equipment tray', role: 'shelf', center: [0, trayY + trayT / 2, 0], size: [trayW, trayT, trayD], materialId: 'plywood', partIds: [trayPart] });
    b.addModel({ kind: 'shelf', id: p('tray-model'), name: 'Equipment tray', spanIn: trayW, depthIn: trayD, thicknessIn: trayT, material: 'plywood', loadLb: b.project.loads.enclosureEquipmentLb, limitDivisor: 200 });
    b.addMotion({
      id: p('m-tray'),
      kind: 'container',
      name: 'Lift-out equipment tray',
      description: `Tray lifts out through the open top after the lid is removed (${travel} in vertical clearance)`,
      travelIn: travel,
      envelopes: [boxFromExtents(-trayW / 2 - 0.25, trayW / 2 + 0.25, trayY - 0.25, Math.max(y1, lift + H) + travel, -trayD / 2 - 0.25, trayD / 2 + 0.25)],
    });
    b.addStep({ id: p('tray'), title: 'Fit lift-out equipment tray', instruction: `Support the tray on side cleats so it can be lifted out after removing the lid. Check ${b.project.loads.enclosureEquipmentLb} lb equipment load without binding.`, tools: ['circular-saw', 'drill-driver', 'tape-measure', 'square'], hardware: ['pocket-hole-screws-100'], partIds: [trayPart], dependsOn: [p('lid')], checkMeasurement: `Tray load ${b.project.loads.enclosureEquipmentLb} lb; lift-out clear.` });
  }

  // Vents: visual slots on left/right sides alternating; ventCount cutouts
  if (ventCount > 0) {
    b.addItem({ itemKey: 'vent-louver-2in', qty: ventCount, description: `2 in vent inserts for ${ctx.componentName}`, moduleId: ctx.componentId });
    for (let i = 0; i < ventCount; i++) {
      const left = i % 2 === 0;
      const n = Math.floor(i / 2);
      const vx = left ? -halfW - 0.02 : halfW + 0.02;
      const vz = -halfD * 0.4 + n * 3.5;
      b.addSolid({
        id: p(`s-vent-${i}`),
        name: `Vent cutout ${i + 1}`,
        role: 'vent',
        center: [vx, lift + H * 0.62, vz],
        size: [0.08, 1.75, 3.0],
        color: '#262b31',
        weightLb: 0.1,
        partIds: [],
      });
    }
    b.check(
      'enclosure.vents',
      'pass',
      'safety',
      'Passive vents specified',
      `${ventCount} passive vent cutout(s) modeled on the sides. This is a layout allowance, not a thermal analysis: confirm the equipment manual's intake/exhaust area and clearance requirements before enclosing it.`,
      { ventCount },
    );
  }
  b.check(
    'enclosure.storage-only',
    'info',
    'safety',
    'Enclosure use assumption',
    'Planning assumption: enclosure stores a shut-down, cooled unit. Enclosing a running generator, engine, heater, battery charger, or other heat/emissions source is outside this design unless separately engineered and permitted.',
  );

  // Casters
  if (caster) {
    const positions: Array<[number, number]> = [
      [-halfW + 2.0, -halfD + 2.0],
      [halfW - 2.0, -halfD + 2.0],
      [-halfW + 2.0, halfD - 2.0],
      [halfW - 2.0, halfD - 2.0],
    ];
    b.addItem({ itemKey: caster.key, qty: 1, description: `Caster set for ${ctx.componentName}`, moduleId: ctx.componentId });
    const swivel = caster.wheelDiameterIn + 2.0;
    positions.forEach(([x, z], i) => {
      b.addSolid({ id: p(`s-caster-${i}`), name: `Caster ${i + 1}`, role: 'caster', shape: 'cylinder', center: [x, lift / 2, z], size: [caster.wheelDiameterIn, lift, caster.wheelDiameterIn], weightLb: caster.weightLb, partIds: [] });
      b.addMotion({ id: p(`m-caster-${i}`), kind: 'caster', name: `Caster ${i + 1} swivel`, description: `Swivel clearance ${swivel.toFixed(1)} in square`, envelopes: [boxFromExtents(x - swivel / 2, x + swivel / 2, 0.02, lift, z - swivel / 2, z + swivel / 2)] });
    });
    b.addStep({
      id: p('casters'),
      title: 'Mount casters and check stability',
      instruction: 'Through-bolt casters at the four corners (add corner blocking inside the base so the bottom panel takes the bolt load). Lock casters before pulling trays or opening doors.',
      tools: ['drill-driver', 'wrench', 'level', 'tape-measure'],
      hardware: [caster.key],
      partIds: [],
      reviewPoint: true,
      checkMeasurement: 'All four casters bear evenly; swivel and lock clear; no tip when front closure/tray is operated.',
    });
  }

  const zone = Math.max(24, Math.min(30, b.project.ergonomics.workZoneDepthIn));
  addAccessZone(b, p('m-access'), 'Service access zone', `Required ${zone} in deep equipment service/removal clearance in front`, -halfW - 0.5, halfW + 0.5, 0.05, totalH, -halfD - t, zone);
  b.addStep({
    id: p('finish'),
    title: 'Final check and commissioning',
    instruction: 'Confirm every closure, lid, tray and caster clears through full travel. Install vents and verify airflow path. Keep the duty label on the enclosure and confirm the equipment is shut down and cooled before closing it.',
    tools: ['tape-measure', 'sander', 'level'],
    hardware: [],
    partIds: [],
    reviewPoint: true,
  });

  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const equipmentLoad = b.project.loads.enclosureEquipmentLb;
  if (caster) {
    b.addModel({ kind: 'casters', id: p('caster-model'), name: 'Caster set', casterKey: caster.key, count: 4, selfWeightLb: selfWeight, liveLoadLb: equipmentLoad, dynamicFactor: 1.5 });
  }
  b.addModel({
    kind: 'bearing',
    id: p('bearing-model'),
    name: 'Enclosure loaded weight',
    weightLb: selfWeight + equipmentLoad,
    footprintSqFt: (W * D) / 144,
    note: `Includes ${equipmentLoad} lb equipment allowance.`,
  });

  return b.result();
}
