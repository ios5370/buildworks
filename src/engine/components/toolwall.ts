import type { BuildResult } from '../types';
import { Builder, GenContext, addAccessZone } from './helpers';
import type { ParamField } from './fields';

export const TOOLWALL_FIELDS: ParamField[] = [
  { key: 'width', label: 'Panel width', type: 'number', unit: 'in', min: 24, max: 96, step: 1, group: 'Dimensions' },
  { key: 'height', label: 'Panel height', type: 'number', unit: 'in', min: 18, max: 60, step: 1, group: 'Dimensions' },
  { key: 'panelMaterial', label: 'Panel material', type: 'select', options: [{ value: 'plywood', label: '3/4 in plywood' }, { value: 'mdf', label: '3/4 in MDF (painted)' }, { value: 'melamine', label: '3/4 in melamine' }], group: 'Construction' },
  { key: 'cleatRows', label: 'Front French-cleat rows', type: 'number', min: 2, max: 7, step: 1, group: 'Construction' },
  { key: 'standoffIn', label: 'Standoff from wall (wall cleat depth)', type: 'number', unit: 'in', min: 0.75, max: 3, step: 0.25, group: 'Construction' },
  { key: 'wallAnchor', label: 'Fasten wall cleats to studs', type: 'boolean', group: 'Safety' },
];

export function buildToolwall(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const W = b.num(params, 'width', 48, 24, 96);
  const H = b.num(params, 'height', 36, 18, 60);
  const panelMat = b.str(params, 'panelMaterial', 'plywood', ['plywood', 'mdf', 'melamine'] as const);
  const cleatRows = b.int(params, 'cleatRows', 5, 2, 7);
  const standoff = b.num(params, 'standoffIn', 0.75, 0.75, 3);
  const anchored = b.bool(params, 'wallAnchor', true);
  const p = (s: string) => `toolwall-${s}`;
  const tP = 0.75;
  const tC = 0.75;
  const D = standoff + tP + tC;
  const zPanel = -D / 2 + tC + tP / 2;
  const zWallCleat = D / 2 - standoff / 2;
  const zFrontCleat = -D / 2 + tC / 2;

  const panelPart = b.sheetPart(`${ctx.componentName} tool board`, panelMat, tP, W, H, 1, { id: p('panel'), installStepId: p('panel'), grain: 'length' });
  const wallCleatLen = W - 2;
  const wallCleatPart = b.linearPart(`${ctx.componentName} wall cleats (1x4)`, 'lumber', '1x4', wallCleatLen, 2, { id: p('wall-cleats'), installStepId: p('hang') });
  const frontCleatPart = b.linearPart(`${ctx.componentName} front French cleats (1x4)`, 'lumber', '1x4', W, cleatRows, { id: p('front-cleats'), installStepId: p('cleats') });
  b.addItem({ itemKey: 'structural-screws-50', qty: 1, description: `Wall-fastening screws for ${ctx.componentName}`, moduleId: ctx.componentId });

  const hangStep = b.addStep({
    id: p('hang'),
    title: 'Locate studs and mount wall cleats',
    instruction: anchored
      ? `Mark stud centers. Level and fasten the two horizontal 1x4 wall cleats (${wallCleatLen.toFixed(2)} in long) through the wall surface into studs at every crossing with structural screws. Add blocking if a cleat does not cross enough studs.`
      : `Do not load this panel until wall cleats are fastened into studs or approved blocking.`,
    tools: ['drill-driver', 'level', 'stud-finder', 'tape-measure'],
    hardware: ['structural-screws-50'],
    partIds: [wallCleatPart],
    checkMeasurement: 'Both wall cleats level; screw pattern hits studs at maximum 16 in on center; pull-test each cleat by hand before loading.',
    reviewPoint: true,
    caution: anchored ? undefined : 'Wall anchoring is disabled — validation will fail the wall-mount check.',
  });
  const panelStep = b.addStep({
    id: p('panel'),
    title: 'Hang tool board',
    instruction: `Cut the ${panelMat} panel to ${W.toFixed(3)} x ${H.toFixed(3)} in. With help, hold it against the wall cleats, shim level, and fasten through the panel into the cleats.`,
    tools: ['circular-saw', 'drill-driver', 'level', 'square', 'clamps'],
    hardware: ['structural-screws-50'],
    partIds: [panelPart],
    dependsOn: [hangStep],
    checkMeasurement: 'Panel level and flat; top edge at placement height + panel height; all fasteners seated.',
  });
  const cleatStep = b.addStep({
    id: p('cleats'),
    title: 'Fit front French cleats',
    instruction: `Rip or select 1x4 strips (3.5 in actual face) and fasten ${cleatRows} horizontal cleats to the panel face, level and evenly spaced. Use exterior glue and screws; these carry hanging tools and bins.`,
    tools: ['circular-saw', 'drill-driver', 'level', 'tape-measure', 'clamps'],
    hardware: ['structural-screws-50', 'wood-glue-16oz'],
    partIds: [frontCleatPart],
    dependsOn: [panelStep],
    checkMeasurement: `Cleat rows at ${cleatSpacing(H, cleatRows).toFixed(2)} in on center; every cleat level.`,
  });

  // Solids
  b.addSolid({ id: p('s-panel'), name: 'Tool board panel', role: 'panel', center: [0, H / 2, zPanel], size: [W, H, tP], materialId: panelMat, partIds: [panelPart] });
  for (const [i, f] of [0.22, 0.78].entries()) {
    b.addSolid({ id: p(`s-wall-cleat-${i}`), name: `Wall cleat ${i + 1}`, role: 'cleat', center: [0, H * f, zWallCleat], size: [wallCleatLen, 3.5, standoff], materialId: 'lumber', partIds: [wallCleatPart] });
  }
  const spacing = cleatSpacing(H, cleatRows);
  for (let i = 0; i < cleatRows; i++) {
    const y = H / 2 + (i - (cleatRows - 1) / 2) * spacing;
    b.addSolid({ id: p(`s-front-cleat-${i}`), name: `Front French cleat ${i + 1}`, role: 'cleat', center: [0, y, zFrontCleat], size: [W, 3.5, tC], materialId: 'lumber', partIds: [frontCleatPart] });
  }

  addAccessZone(b, p('m-access'), 'Tool access zone', 'Required 24 in deep standing/access clearance in front of the tool wall', -W / 2, W / 2, 0.05, H, -D / 2, Math.min(24, b.project.ergonomics.workZoneDepthIn));

  const selfWeight = b.solids.reduce((s, x) => s + (x.weightLb ?? 0), 0);
  const fasteners = 2 * (Math.floor(wallCleatLen / 16) + 2);
  b.addModel({
    kind: 'wall-mount',
    id: p('wall-model'),
    name: 'French-cleat wall mounting',
    weightLb: selfWeight + b.project.loads.wallLoadLb,
    fastenerCount: fasteners,
    capacityEachLb: 80,
    anchored,
    safetyFactor: 1.5,
    note: `Includes ${b.project.loads.wallLoadLb} lb of hanging tools/load. Assumes fasteners into wall studs or solid blocking, not drywall alone.`,
  });

  b.addStep({
    id: p('finish'),
    title: 'Final check — tool wall',
    instruction: 'Distribute hanging tools evenly, keep heavy items low and close to the wall, confirm no cleat screws loosen under load, and check that the panel clears bench-height items in front.',
    tools: ['level', 'tape-measure'],
    hardware: [],
    partIds: [],
    dependsOn: [cleatStep],
    reviewPoint: true,
  });

  return b.result();
}

function cleatSpacing(H: number, rows: number): number {
  return Math.max(5.0, (H - 8) / Math.max(1, rows - 1));
}
