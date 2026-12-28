import type { BuildResult } from '../types';
import { addAccessZone, addBayInsert, Builder, GenContext } from './helpers';
import type { ParamField } from './fields';
import { STORAGE_BIN_DIMS } from '../catalog';

export const CABINET_FIELDS: ParamField[] = [
  { key: 'mount', label: 'Cabinet type', type: 'select', options: [{ value: 'base', label: 'Base cabinet (floor standing)' }, { value: 'wall', label: 'Wall cabinet (hung on wall)' }], group: 'Dimensions' },
  { key: 'width', label: 'Overall width', type: 'number', unit: 'in', min: 12, max: 144, step: 1, group: 'Dimensions' },
  { key: 'depth', label: 'Carcase depth', type: 'number', unit: 'in', min: 8, max: 30, step: 0.5, group: 'Dimensions' },
  { key: 'height', label: 'Carcase height', type: 'number', unit: 'in', min: 12, max: 96, step: 0.5, group: 'Dimensions', help: 'For base cabinets this excludes toe kick and countertop. Placement Y sets the cabinet bottom above the floor (use 54 in for a typical wall cabinet).' },

  { key: 'bayLayout', label: 'Bay layout', type: 'text', group: 'Layout & storage', help: 'D = drawer bank, C = doors, B = removable bins, O = open. Example: DC for a drawer over a door.' },
  { key: 'drawersPerBank', label: 'Drawers per D bay', type: 'number', min: 1, max: 5, step: 1, group: 'Layout & storage' },
  { key: 'doorsPerBay', label: 'Doors per C bay', type: 'select', options: [{ value: '1', label: '1 door' }, { value: '2', label: '2 doors' }], group: 'Layout & storage' },
  { key: 'hingeSide', label: 'Single door hinge side', type: 'select', options: [{ value: 'left', label: 'Hinged left' }, { value: 'right', label: 'Hinged right' }], group: 'Layout & storage' },
  { key: 'shelvesPerDoorBay', label: 'Adjustable shelves per C bay', type: 'number', min: 0, max: 5, step: 1, group: 'Layout & storage' },
  { key: 'binsPerBay', label: 'Removable bins per B bay', type: 'number', min: 1, max: 5, step: 1, group: 'Layout & storage' },
  { key: 'doorOpenAngle', label: 'Door opening angle', type: 'number', unit: 'deg', min: 80, max: 120, step: 5, group: 'Layout & storage' },
  { key: 'caseMaterial', label: 'Carcase material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'melamine', label: '3/4 in melamine' }, { value: 'mdf', label: '3/4 in MDF (painted)' }], group: 'Materials & options' },
  { key: 'frontMaterial', label: 'Front material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'melamine', label: '3/4 in melamine' }, { value: 'mdf', label: '3/4 in MDF (painted)' }], group: 'Materials & options' },
  { key: 'toeKickHeight', label: 'Toe kick height (base)', type: 'number', unit: 'in', min: 0, max: 8, step: 0.5, group: 'Materials & options' },
  { key: 'countertop', label: 'Add laminate countertop (base)', type: 'boolean', group: 'Materials & options' },
  { key: 'countertopLayers', label: 'Countertop layers (3/4 in each)', type: 'number', min: 1, max: 3, step: 1, group: 'Materials & options' },
  { key: 'ergonomicCheck', label: 'Check counter height against ergonomics', type: 'boolean', group: 'Materials & options' },
  { key: 'wallAnchor', label: 'Anchor wall cabinet to studs', type: 'boolean', group: 'Materials & options', help: 'Never leave a wall cabinet unanchored.' },
];

export function buildCabinet(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const mount = b.str(params, 'mount', 'base', ['base', 'wall'] as const);
  const W = b.num(params, 'width', mount === 'base' ? 30 : 36, 12, 144);
  const D = b.num(params, 'depth', mount === 'base' ? 24 : 12, 8, 30);
  const Hc = b.num(params, 'height', mount === 'base' ? 30.5 : 30, 12, 96);
  const caseMaterial = b.str(params, 'caseMaterial', 'plywood', ['plywood', 'melamine', 'mdf'] as const);
  const frontMaterial = b.str(params, 'frontMaterial', 'plywood', ['plywood', 'melamine', 'mdf'] as const);
  const toeKick = mount === 'base' ? b.num(params, 'toeKickHeight', 4, 0, 8) : 0;
  const countertop = mount === 'base' && b.bool(params, 'countertop', true);
  const counterLayers = b.int(params, 'countertopLayers', 2, 1, 3);
  const counterT = counterLayers * 0.75;
  const halfW = W / 2;
  const halfD = D / 2;
  const p = (s: string) => `cab-${s}`;

  const t = 0.75;
  const backT = 0.25;
  const maxBays = Math.max(1, Math.floor((W - 1.5) / 8));
  let layout = String(params.bayLayout ?? (mount === 'base' ? 'DC' : 'CC')).toUpperCase().replace(/[^DCOB]/g, '');
  if (!layout) layout = 'C';
  if (layout.length > 4) layout = layout.slice(0, 4);
  if (layout.length > maxBays) {
    b.check('cab.bay-layout-truncated', 'warning', 'geometry', 'Too many cabinet bays', `Layout "${layout}" does not fit in ${W} in at 8 in minimum per bay; only ${maxBays} bay(s) built.`);
    layout = layout.slice(0, maxBays);
  }
  const symbols = layout.split('');
  const weights = symbols.map((s) => (s === 'O' ? 1.15 : 1));
  const totalW = weights.reduce((a, c) => a + c, 0);
  const innerW = W - 2; // fake interior target for bay region: bays span full width minus no outer sides (joined carcases)
  void innerW;
  // Joined bay carcases span the full carcase footprint. Small 0.05 side reveal at outer ends keeps doors inside overall width.
  const baySpan = W - 0.1;
  let cursor = -baySpan / 2;
  let motionIds: string[] = [];

  symbols.forEach((sym, idx) => {
    const bw = (baySpan * weights[idx]) / totalW;
    const x0 = cursor;
    const x1 = cursor + bw;
    cursor = x1;
    const label = `Cabinet bay ${idx + 1} (${sym === 'D' ? 'drawers' : sym === 'C' ? 'doors' : sym === 'B' ? 'bins' : 'open'})`;
    if (sym === 'O') return;
    const res = addBayInsert(b, {
      x0,
      x1,
      y0: toeKick,
      y1: toeKick + Hc,
      zFront: -halfD,
      zBack: halfD,
      type: sym as 'D' | 'C' | 'B',
      label,
      bayIndex: idx + 1,
      caseMaterial,
      frontMaterial,
      thickness: t,
      frontThickness: 0.75,
      drawerCount: b.int(params, 'drawersPerBank', mount === 'base' ? 1 : 2, 1, 5),
      doorCount: String(params.doorsPerBay ?? (mount === 'base' ? '1' : '2')) === '2' ? 2 : 1,
      hingeSide: b.str(params, 'hingeSide', 'left', ['left', 'right'] as const),
      shelfCount: b.int(params, 'shelvesPerDoorBay', 1, 0, 5),
      binsPerBay: b.int(params, 'binsPerBay', 2, 1, 5),
      doorOpenAngle: b.num(params, 'doorOpenAngle', 100, 80, 120),
      binItemKey: 'storage-bin-medium',
      binDims: STORAGE_BIN_DIMS,
    });
    motionIds = motionIds.concat(res.motionIds);
  });

  // Toe kick board
  if (mount === 'base' && toeKick > 0) {
    const tkPart = b.sheetPart(`${ctx.componentName} recessed toe kick board`, caseMaterial, 0.75, Math.max(4, W - 0.2), toeKick, 1, {
      id: p('toekick-part'),
      grain: 'length',
    });
    b.addSolid({
      id: p('s-toekick'),
      name: 'Recessed toe kick',
      role: 'panel',
      center: [0, toeKick / 2, -halfD + 2.5 + 0.375],
      size: [Math.max(4, W - 0.2), toeKick, 0.75],
      materialId: caseMaterial,
      partIds: [tkPart],
    });
    // The toe-kick board is named by its own installation step (previously it had no step claiming the part).
    const tkPrevStep = b.steps[b.steps.length - 1]?.id;
    b.addStep({
      id: p('toekick'),
      title: `Fit recessed toe kick - ${ctx.componentName}`,
      instruction: `Cut the toe kick board to ${Math.max(4, W - 0.2).toFixed(2)} x ${toeKick.toFixed(2)} in and fasten it behind the front edge at the toe-kick recess shown. Confirm clearance below doors/drawers.`,
      tools: ['circular-saw', 'drill-driver', 'tape-measure', 'square'],
      hardware: [], partIds: [tkPart], dependsOn: tkPrevStep ? [tkPrevStep] : [],
      checkMeasurement: `Toe kick height ${toeKick.toFixed(2)} in; recess uniform; no interference with drawers/doors.`,
    });
    // supporting cleats at the base sides/back (visual only, weight small)
    b.addSolid({
      id: p('s-base-back'),
      name: 'Base back rail',
      role: 'panel',
      center: [0, toeKick / 2, halfD - 0.25],
      size: [W - 0.1, toeKick, 0.5],
      materialId: caseMaterial,
      weightLb: 1.5,
      partIds: [],
    });
  }

  // Countertop
  if (countertop) {
    const topD = D + 1.0;
    const topZ = 0.5 - 0.5; // back flush at halfD, front at -halfD - 1 -> centre -0.5
    const topPart = b.sheetPart(`${ctx.componentName} countertop layer`, caseMaterial, 0.75, W, topD, counterLayers, {
      id: p('countertop'),
      installStepId: p('countertop'),
      canRotate: true,
    });
    const topY0 = toeKick + Hc;
    for (let i = 0; i < counterLayers; i++) {
      b.addSolid({
        id: p(`s-countertop-${i}`),
        name: `Countertop layer ${i + 1}`,
        role: 'countertop',
        center: [0, topY0 + 0.375 + i * 0.75, -0.5],
        size: [W, 0.75, topD],
        materialId: caseMaterial,
        partIds: [topPart],
      });
    }
    b.addStep({
      id: p('countertop'),
      title: `Laminate and attach cabinet countertop`,
      instruction: `Cut ${counterLayers} countertop layer${counterLayers > 1 ? 's' : ''} at ${W.toFixed(3)} x ${topD.toFixed(3)} in. Glue and screw layers flush, then fasten from inside the cabinet. Leave a 1 in front overhang as modeled.`,
      tools: ['circular-saw', 'straight-edge', 'drill-driver', 'clamps', 'sander'],
      hardware: ['wood-glue-16oz', 'pocket-hole-screws-100'],
      partIds: [topPart],
      checkMeasurement: `Finished counter height ${(topY0 + counterT).toFixed(2)} in; overhang 1 in at front, flush at back and ends.`,
    });
    b.addModel({
      kind: 'work-surface',
      id: p('counter-model'),
      name: 'Countertop',
      spanIn: W,
      depthIn: topD,
      thicknessIn: counterT,
      material: caseMaterial === 'mdf' || caseMaterial === 'melamine' ? 'mdf' : 'plywood',
      loadLb: b.project.loads.topLoadLb,
      pointLoad: true,
      limitDivisor: 300,
      warningDivisor: 360,
      ergonomic: b.bool(params, 'ergonomicCheck', false),
      heightIn: topY0 + counterT,
      depthInReach: topD,
    });
  }

  // Wall cabinet cleats + wall-mount model
  if (mount === 'wall') {
    const cleatLen = Math.max(8, W - 2);
    const cleatPart = b.linearPart(`${ctx.componentName} hanging cleats`, 'lumber', '1x4', cleatLen, 2, {
      id: p('cleats'),
      installStepId: p('hang'),
      solidIds: ['s-cleat-top', 's-cleat-bottom'],
    });
    b.addSolid({
      id: p('s-cleat-top'),
      name: 'Upper hanging cleat',
      role: 'cleat',
      center: [0, Hc - 4.0, halfD - 0.4],
      size: [cleatLen, 3.5, 0.75],
      materialId: 'lumber',
      partIds: [cleatPart],
    });
    b.addSolid({
      id: p('s-cleat-bottom'),
      name: 'Lower hanging cleat',
      role: 'cleat',
      center: [0, 4.0, halfD - 0.4],
      size: [cleatLen, 3.5, 0.75],
      materialId: 'lumber',
      partIds: [cleatPart],
    });
    const hangStep = b.addStep({
      id: p('hang'),
      title: 'Hang wall cabinet on cleats',
      instruction: `Locate wall studs and fasten the two 1x4 hanging cleats into framing (or use a cabinet hanging rail). Set the cabinet bottom at the placement height shown (Y = ${b.project ? '' : ''}see placement) and confirm it is level and fully anchored before loading.`,
      tools: ['drill-driver', 'level', 'stud-finder', 'tape-measure'],
      hardware: ['structural-screws-50'],
      partIds: [cleatPart],
      checkMeasurement: 'Cabinet level within 1/8 in across width; cleats fastened into studs at every marked location.',
      reviewPoint: true,
    });
    const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
    const shelves = b.models.filter((m) => m.kind === 'shelf').length;
    const fastenerCount = 2 * (Math.floor(cleatLen / 16) + 2);
    b.addModel({
      kind: 'wall-mount',
      id: p('wall-mount-model'),
      name: 'Wall cabinet mounting',
      weightLb: selfWeight + shelves * b.project.loads.shelfLoadLb,
      fastenerCount,
      capacityEachLb: 80,
      anchored: b.bool(params, 'wallAnchor', true),
      safetyFactor: 1.5,
      note: 'Assumes fasteners into studs/blocking; verify substrate and use manufacturer-rated cabinet screws.',
    });
    void hangStep;
    b.addStep({
      id: p('finish'),
      title: 'Final check — wall cabinet',
      instruction: 'Cycle every door/drawer, confirm hinges and pulls are tight, verify the cabinet is anchored, and confirm doors clear walls and nearby objects through the full swing.',
      tools: ['tape-measure', 'drill-driver'],
      hardware: [],
      partIds: [],
      checkMeasurement: `Shelf load ${b.project.loads.shelfLoadLb} lb per shelf; door swing clear.`,
      dependsOn: [hangStep],
      reviewPoint: true,
    });
  } else {
    b.addStep({
      id: p('finish'),
      title: 'Final check — base cabinet',
      instruction: 'Level the cabinet, shim under the base if needed, confirm every door/drawer operates freely, and seal the toe kick/floor junction if in a wet area.',
      tools: ['level', 'shims', 'tape-measure'],
      hardware: [],
      partIds: [],
      checkMeasurement: `Counter height and top load limits; moving clearances checked.`,
      reviewPoint: true,
    });
  }

  addAccessZone(b, p('m-access'), 'Access zone in front', `Required ${b.project.ergonomics.workZoneDepthIn} in deep access in front of the cabinet`, -halfW, halfW, mount === 'base' ? 0.05 : toeKick + 0.05, toeKick + Hc + (countertop ? counterT : 0), -halfD - (countertop ? 1 : 0), b.project.ergonomics.workZoneDepthIn);
  void motionIds;

  return b.result();
}
