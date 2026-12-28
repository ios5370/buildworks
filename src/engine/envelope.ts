/**
 * Round 3 building envelope, water management, insulation and containment engine.
 *
 * Scope and honesty:
 *  - Geometry-based water-route screening and steady-state / area-weighted parallel-path thermal
 *    screening only. This is NOT a hygrothermal simulation, fluid test, code compliance or sealed
 *    engineering. Unknown inputs remain explicit and unsupported cases are marked unresolved.
 *  - Area-weighted parallel heat-flow paths are used instead of averaging R-values:
 *      U = f_frame / R_framePath + (1 - f_frame) * [coverage / R_clearPath + (1 - coverage) / R_missingPath]
 *    Center-of-cavity R is reported separately and never presented as whole-assembly R.
 *  - Layers with `present:false` are physically removed: they stop contributing R/quantities and
 *    trigger different findings. UI layer visibility is a separate visual tool and never calls this.
 */
import type {
  Analysis,
  EnvelopeAnalysis,
  EnvelopeConfig,
  EnvelopeDefect,
  EnvelopeDefectCode,
  EnvelopeLayer,
  EnvelopeRouteStep,
  EnvelopeSystem,
  EnvelopeSystemResult,
  EnvelopeWaterRoute,
  ItemReq,
  PhysicalEnvelopeFinding,
  PhysicalEnvelopeOverlay,
  PhysicalEnvelopeResult,
  PhysicalOpening,
  PlanterWaterConfig,
  PlanterWaterResult,
  Project,
  Scene,
  Severity,
  ValidationIssue,
} from './types';

const R_WOOD = 1.25; // R per inch, softwood framing/siding planning value
const R_EMPTY_CAVITY = 0.9; // air-only empty cavity planning value per cavity layer (not credited as insulation)
const LABEL: Record<'wall' | 'roof' | 'floor', string> = { wall: 'Walls', roof: 'Roof / ceiling', floor: 'Floor over crawlspace' };

function layer(partial: Partial<EnvelopeLayer> & Pick<EnvelopeLayer, 'id' | 'name' | 'system' | 'material' | 'thicknessIn' | 'rPerIn' | 'role'>): EnvelopeLayer {
  return { present: true, coveragePct: 100, source: 'assumption', side: partial.system === 'wall' || partial.system === 'roof' ? 'exterior' : undefined, ...partial } as EnvelopeLayer;
}

/** Layer stack templates for the workshop envelope. Existing structural sheathing/deck/roofing are NOT purchased again. */
function workshopLayers(use: 'intermittent-workshop' | 'conditioned-workshop' | 'unconditioned-shed'): EnvelopeLayer[] {
  const insulated = use !== 'unconditioned-shed';
  const wall: EnvelopeLayer[] = [
    layer({ id: 'wall-siding', name: 'Exterior lap siding / cladding (ventilated rainscreen finish)', system: 'wall', material: 'wood lap siding', thicknessIn: 0.75, rPerIn: R_WOOD, perms: 3.0, role: 'cladding', present: use !== 'unconditioned-shed', purchaseKey: 'exterior-siding-panel-32sf', coverageSqFt: 32, wasteFactor: 1.12, source: 'catalog', notes: 'Planning allowance for a ventilated wood-lap rainscreen; confirm actual cladding product, fastener and WRB compatibility.' }),
    layer({ id: 'wall-wrb', name: 'Weather-resistive barrier / drainage plane', system: 'wall', material: 'spun-bond housewrap', thicknessIn: 0.02, rPerIn: 0, perms: 5.0, role: 'wrb', purchaseKey: 'wrb-housewrap-3x100', coverageSqFt: 300, wasteFactor: 1.15, source: 'catalog', notes: 'WRB is the wall drainage plane, NOT the roof underlayment and NOT window head flashing. Laps must shed downward over flashing.' }),
    layer({ id: 'wall-drainage-gap', name: 'Drained & ventilated air gap (rainscreen)', system: 'wall', material: 'ventilated air space', thicknessIn: 0.375, rPerIn: 0, perms: 50, role: 'drainage-plane', source: 'assumption', notes: 'No R-value credited for the air gap. Bottom and top must remain open/weeped; blocked drains trap water.' }),
    layer({ id: 'wall-sheathing', name: 'Existing 7/16 in OSB wall sheathing (structure)', system: 'wall', material: 'OSB', thicknessIn: 0.4375, rPerIn: 1.37, perms: 2.0, role: 'sheathing', source: 'catalog', notes: 'Already part of the shed wall takeoff; not purchased again as an envelope layer.' }),
  ];
  if (insulated) {
    wall.push(
      layer({ id: 'wall-cavity-insulation', name: 'Mineral-wool cavity insulation, 3.5 in (2x4 cavity)', system: 'wall', material: 'mineral wool batt R-15', thicknessIn: 3.5, rPerIn: 4.2, perms: 50, role: 'insulation', cavity: true, framingFraction: 0.15, purchaseKey: 'mineral-wool-r15-batt', coverageSqFt: 88.1, wasteFactor: 1.08, source: 'catalog', notes: 'Parallel-path model: 15% framing fraction for 2x4 studs/plates/corners at 16 in o.c. is an explicit assumption; confirm actual framing fraction and full cavity fill.' }),
      layer({ id: 'wall-air-barrier', name: 'Interior air barrier & vapor-retarding membrane', system: 'wall', material: 'variable-permeance membrane (Class II screening value)', thicknessIn: 0.006, rPerIn: 0, perms: 1.0, role: 'air-barrier', purchaseKey: 'air-barrier-membrane-400sf', coverageSqFt: 400, wasteFactor: 1.18, source: 'assumption', notes: 'No single vapor barrier is prescribed for every climate; this is a preliminary Class II screening layer. Continuity at corners, top plates, openings and penetrations must be verified.' }),
      layer({ id: 'wall-interior-finish', name: 'Interior 1/2 in plywood wall finish', system: 'wall', material: 'plywood', thicknessIn: 0.5, rPerIn: 1.25, perms: 1.0, role: 'interior-finish', purchaseKey: 'interior-plywood-panel-32sf', coverageSqFt: 32, wasteFactor: 1.1, source: 'catalog', notes: 'Alternative interior finish may be used; heavier finishes add dead load and may change fire/thermal assumptions.' }),
    );
  }
  const roof: EnvelopeLayer[] = [
    layer({ id: 'roof-covering', name: 'Asphalt shingle roof covering', system: 'roof', material: 'architectural shingles', thicknessIn: 0.25, rPerIn: 0.8, perms: 0.4, role: 'roof-covering', source: 'catalog', notes: 'Existing roof covering allowance; not purchased again. First line of rain shedding, not the waterproofing plane alone.' }),
    layer({ id: 'roof-underlayment', name: 'Roofing underlayment', system: 'roof', material: 'roofing felt / synthetic underlayment', thicknessIn: 0.04, rPerIn: 0, perms: 0.6, role: 'underlayment', source: 'catalog', notes: 'Existing shed allowance. Secondary drainage plane under shingles; laps must run shingle-fashion down-slope.' }),
    layer({ id: 'roof-vent-path', name: 'Ventilated roof cavity air path above insulation (baffle)', system: 'roof', material: 'vented air channel', thicknessIn: 1.5, rPerIn: 0, perms: 50, role: 'vent-path', source: 'assumption', notes: 'Ventilation path; no R-value credited. Needs continuous baffle from eave to ridge and open eave/ridge vents; blocked path traps heat/moisture.' }),
    layer({ id: 'roof-deck', name: 'Existing 7/16 in OSB roof sheathing / ceiling deck', system: 'roof', material: 'OSB', thicknessIn: 0.4375, rPerIn: 1.37, perms: 2.0, role: 'sheathing', source: 'catalog', notes: 'Existing shed roof sheathing; not purchased again.' }),
  ];
  if (insulated) {
    roof.push(
      layer({ id: 'roof-cavity-insulation', name: 'Mineral-wool cavity insulation, 5.5 in (2x6 rafter cavity)', system: 'roof', material: 'mineral wool batt R-23', thicknessIn: 5.5, rPerIn: 4.18, perms: 50, role: 'insulation', cavity: true, framingFraction: 0.12, purchaseKey: 'mineral-wool-r23-batt', coverageSqFt: 88.1, wasteFactor: 1.1, source: 'catalog', notes: 'Parallel-path model with 12% rafter framing fraction (2x6 @ 16 in o.c. is about 9.4%; 12% is a conservative assumption including blocking/ridge).' }),
      layer({ id: 'roof-air-barrier', name: 'Interior ceiling air barrier & vapor-retarding membrane', system: 'roof', material: 'variable-permeance membrane (Class II screening value)', thicknessIn: 0.006, rPerIn: 0, perms: 1.0, role: 'air-barrier', purchaseKey: 'air-barrier-membrane-400sf', coverageSqFt: 400, wasteFactor: 1.18, source: 'assumption', notes: 'Rated assembly approach must be confirmed for the selected vented or unvented roof; this screening value does not establish code compliance.' }),
      layer({ id: 'roof-interior-finish', name: 'Interior 1/2 in plywood ceiling finish', system: 'roof', material: 'plywood', thicknessIn: 0.5, rPerIn: 1.25, perms: 1.0, role: 'interior-finish', purchaseKey: 'interior-plywood-panel-32sf', coverageSqFt: 32, wasteFactor: 1.12, source: 'catalog', notes: 'Mechanical fastening/fire rating of ceiling finish not verified.' }),
    );
  }
  const floor: EnvelopeLayer[] = [
    layer({ id: 'floor-deck', name: 'Existing 7/16 in OSB floor deck / subfloor', system: 'floor', material: 'OSB', thicknessIn: 0.4375, rPerIn: 1.37, perms: 2.0, role: 'sheathing', side: 'interior', source: 'catalog', notes: 'Existing shed floor deck; not purchased again. Finish flooring is a separate Round 2 floor-buildup decision.' }),
  ];
  if (insulated) {
    floor.push(
      layer({ id: 'floor-cavity-insulation', name: 'Mineral-wool floor insulation, 5.5 in (2x6 joist cavity)', system: 'floor', material: 'mineral wool batt R-23', thicknessIn: 5.5, rPerIn: 4.18, perms: 50, role: 'insulation', cavity: true, framingFraction: 0.13, purchaseKey: 'mineral-wool-r23-batt', coverageSqFt: 88.1, wasteFactor: 1.1, source: 'catalog', notes: '13% floor framing fraction assumption including rim/blocking. Under-floor air barrier must be continuous and protected.' }),
      layer({ id: 'floor-air-barrier', name: 'Under-floor air barrier / ground-cover membrane', system: 'floor', material: 'reinforced under-floor membrane', thicknessIn: 0.006, rPerIn: 0, perms: 0.5, role: 'air-barrier', side: 'exterior', purchaseKey: 'air-barrier-membrane-400sf', coverageSqFt: 400, wasteFactor: 1.15, source: 'assumption', notes: 'Cold-side low-permeance layer contributes to a low-drying assembly; confirm with a hygrothermal/assembly review.' }),
      layer({ id: 'floor-crawlspace-vent', name: 'Ventilated crawlspace air path below floor', system: 'floor', material: 'vented crawlspace', thicknessIn: 12, rPerIn: 0, perms: 50, role: 'vent-path', side: 'exterior', source: 'assumption', notes: 'Crawlspace ventilation/open area and ground vapor control are not verified by this simple layer.' }),
    );
  }
  return [...wall, ...roof, ...floor];
}

export type EnvelopePresetKey = 'shed-unconditioned' | 'shed-intermittent-workshop' | 'shed-conditioned-workshop' | 'planter-free-draining' | 'planter-water-retaining' | 'planter-self-watering' | 'deck-box-weather';

/** Build a complete envelope configuration for a common use case. Never mutates the project. */
export function buildEnvelopePreset(project: Project, preset: EnvelopePresetKey, now = new Date().toISOString()): EnvelopeConfig {
  const base = {
    assumptions: [] as string[],
    defects: [] as EnvelopeDefect[],
    notes: `Preset "${preset}" created ${now}; assumptions are visible and must be confirmed for the actual site and products.`,
  };
  if (preset === 'shed-unconditioned' || preset === 'shed-intermittent-workshop' || preset === 'shed-conditioned-workshop') {
    const unconditioned = preset === 'shed-unconditioned';
    const conditioned = preset === 'shed-conditioned-workshop';
    const use = unconditioned ? 'unconditioned-shed' : 'intermittent-workshop';
    return {
      ...base, use, conditioned: !unconditioned,
      climateZone: unconditioned ? 'Site climate zone not entered (unconditioned)' : '4A (preliminary assumption — confirm with local data)',
      interiorTempF: unconditioned ? undefined : 68,
      exteriorTempF: 24,
      interiorRhPct: unconditioned ? undefined : 40,
      exteriorRhPct: 70,
      roofVentilation: 'vented-baffle',
      wallPressureTreatment: 'drained-ventilated',
      layers: workshopLayers(use as 'intermittent-workshop' | 'unconditioned-shed').map((l) => conditioned && l.id === 'wall-cavity-insulation' ? { ...l, name: 'Mineral-wool cavity insulation, 3.5 in + conditioned-space air sealing', notes: `${l.notes ?? ''} Conditioned-space use adds tighter air-sealing and ventilation requirements not verified by this layer model.` } : l),
      defects: [],
      requiredAccessories: unconditioned ? [
        { key: 'flashing-roll-4in', qty: 1, reason: 'Door head/jamb flashing and sill protection strip.' },
        { key: 'drip-edge-10ft', qty: 1, reason: 'Roof eave/rake drip edge (distinct from window/door head flashing).' },
      ] : [
        { key: 'flashing-roll-4in', qty: 1, reason: 'Door/window head, jamb and sill flashing strip. Head flashing is separate from roof drip edge.' },
        { key: 'drip-edge-10ft', qty: 1, reason: 'Roof eave/rake drip edge with underlayment over the drip-edge flange.' },
      ],
      assumptions: unconditioned ? [
        'Use: unconditioned storage shed. No insulation or interior vapor-control layer is specified.',
        'Exterior design temperature 24°F is a placeholder for water/condensation screening only; no interior conditioning.',
        'WRB, ventilated rainscreen gap and roof ventilation are modeled; local wind-driven rain exposure is not quantified.',
      ] : [
        'Use: intermittently heated workshop (not continuously conditioned).',
        'Preliminary interior 68°F / 40% RH and exterior 24°F are placeholders until site climate data are entered.',
        'Framing fractions: wall 15%, roof 12%, floor 13% — explicit assumptions, not measured takeoff.',
        'Baffled vented roof cavity and drained/ventilated wall rainscreen are assumed; unvented assemblies require separate review.',
      ],
      unknownInputs: ['Local adopted code edition/amendments', 'Actual climate zone and design temperatures', 'Wind-driven rain exposure and grade/drainage details', 'Product-specific permeance and installation instructions', 'Final interior finish/fire rating and mechanical ventilation'],
    } as EnvelopeConfig & { unknownInputs: string[] };
  }
  const commonAssumptions = [
    'Container water balance uses interior dimensions minus modeled medium and reservoir; media/liner safety for intended contents is not established.',
    'Moisture suitability of cedar and any lining system for long-term wet service must be confirmed against product instructions.',
  ];
  if (preset.startsWith('planter-')) {
    const mode: PlanterWaterConfig['mode'] = preset === 'planter-free-draining' ? 'free-draining' : preset === 'planter-water-retaining' ? 'water-retaining' : 'self-watering';
    return {
      ...base, use: 'planter', conditioned: false, climateZone: 'Outdoor exposed',
      layers: [], defects: [],
      planter: {
        mode, impermeableLiner: mode !== 'free-draining', overflowHeightIn: mode === 'self-watering' ? 7 : mode === 'water-retaining' ? 9 : undefined,
        reservoirDepthIn: mode === 'self-watering' ? 4 : undefined, freeboardIn: 1.5, overflowBlocked: false, leakNearWood: false,
      },
      requiredAccessories: mode === 'free-draining' ? [{ key: 'planter-liner-roll', qty: 1, reason: 'Porous geotextile liner keeps soil in while water drains.' }] : [
        { key: 'pond-liner-45mil-8x10', qty: 1, reason: 'Impermeable liner for intentional water retention; seams and penetrations must be detailed.' },
        { key: 'overflow-bulkhead-kit', qty: 1, reason: 'Overflow outlet must be open and below the liner termination; a clogged overflow must have a visible fail-safe route.' },
      ],
      assumptions: commonAssumptions,
      notes: `Planter water mode: ${mode}. Intentional retention vs accidental leakage is explicit.`,
    } as EnvelopeConfig;
  }
  // deck-box-weather: rain shedding, water retention is undesirable
  return {
    ...base, use: 'outdoor-box', conditioned: false, climateZone: 'Outdoor exposed', layers: [], defects: [],
    planter: { mode: 'free-draining', impermeableLiner: false, freeboardIn: 0, overflowBlocked: false, leakNearWood: false },
    requiredAccessories: [{ key: 'exterior-caulk-tube', qty: 1, reason: 'Seal lid penetrations/hardware; do not rely on a deck box as waterproof or submersible.' }],
    assumptions: ['Deck box is rain-shedding only; retained water inside a storage box is undesirable and not designed for.'], notes: 'Rain shed, not waterproof/submersible. Contents must be protected from condensation and wind-driven rain.',
  } as EnvelopeConfig;
}

/** Approximate surface areas (sq ft) from the authoritative scene for layer quantity takeoff. */
export function envelopeAreas(project: Project, scene: Scene): { wallSqFt: number; roofSqFt: number; floorSqFt: number; source: string } {
  let wallSqIn = 0, roofSqIn = 0;
  for (const s of scene.solids) {
    if (s.visualOnly) continue;
    const [a, b, c] = [...s.size].sort((x, y) => y - x); // largest two = face area
    if (s.role === 'sheathing' && !/roof/i.test(s.name)) wallSqIn += a * b;
    if (s.role === 'gable' && s.shape === 'gable') wallSqIn += 0; // gable infill is already part of modeled wall area conservatively omitted
    if (s.role === 'roof' && /sheathing|deck|panel/i.test(s.name) && !/covering/i.test(s.name)) roofSqIn += a * b;
  }
  const shedNode = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
  let floorSqIn = 0;
  if (shedNode) {
    const w = Number(shedNode.params.width ?? 96), d = Number(shedNode.params.depth ?? 96);
    if (w > 0 && d > 0) floorSqIn = w * d;
  }
  if (floorSqIn <= 0) {
    for (const ns of scene.nodeSummaries) {
      if (ns.type === 'assembly') continue;
      const fw = ns.bounds.max[0] - ns.bounds.min[0], fd = ns.bounds.max[2] - ns.bounds.min[2];
      if (fw > 0 && fd > 0) floorSqIn += fw * fd;
    }
  }
  if (floorSqIn <= 0) floorSqIn = Math.max(1, project.space.width * project.space.depth);
  const wallSqFt = wallSqIn > 0 ? wallSqIn / 144 : 0;
  const roofSqFt = roofSqIn > 0 ? roofSqIn / 144 : 0;
  return {
    wallSqFt: round2(wallSqFt), roofSqFt: round2(roofSqFt), floorSqFt: round2(floorSqIn / 144),
    source: wallSqIn > 0 ? 'summed from modeled wall/roof sheathing face areas; floor from footprint' : 'projected footprint fallback (no wall/roof sheathing solids found)',
  };
}

function round2(n: number): number { return Math.round(n * 100) / 100; }
function r3(n: number): number { return Math.round(n * 1000) / 1000; }

function roundRectArea(w: number, d: number, t: number): { innerW: number; innerD: number } {
  return { innerW: Math.max(0, w - 2 * t), innerD: Math.max(0, d - 2 * t) };
}

/** Extra item requirements generated by envelope layers, accessories and container modes (purchases only). */
export function envelopeExtraItems(project: Project, scene: Scene): { items: ItemReq[]; reasons: string[] } {
  const cfg = project.envelope;
  if (!cfg) return { items: [], reasons: [] };
  const areas = envelopeAreas(project, scene);
  const items: ItemReq[] = [];
  const reasons: string[] = [];
  const areaFor = (system: EnvelopeSystem) => system === 'wall' ? areas.wallSqFt : system === 'roof' ? areas.roofSqFt : system === 'floor' ? areas.floorSqFt : 0;
  for (const l of cfg.layers) {
    if (!l.present || !l.purchaseKey || !(l.coverageSqFt && l.coverageSqFt > 0)) continue;
    const area = areaFor(l.system);
    if (area <= 0) continue;
    const qty = Math.max(1, Math.ceil((area * (l.wasteFactor ?? 1.1) - 1e-9) / l.coverageSqFt));
    items.push({
      id: `env:${l.id}`, itemKey: l.purchaseKey, qty,
      description: `Envelope layer "${l.name}" — ${area.toFixed(1)} sq ft × ${(l.wasteFactor ?? 1.1).toFixed(2)} waste/laps ÷ ${l.coverageSqFt} sq ft per unit = ${qty} unit(s). Confirm product coverage, seams/tape and substrate compatibility.`,
      componentId: 'envelope', componentName: 'Building envelope', rootNodeId: 'envelope',
    });
    reasons.push(`${l.name}: ${qty} × ${l.purchaseKey}`);
  }
  const existingByKey = new Map<string, number>();
  for (const it of scene.items) existingByKey.set(it.itemKey, (existingByKey.get(it.itemKey) ?? 0) + it.qty);
  for (const acc of cfg.requiredAccessories ?? []) {
    if (!acc.key || acc.qty <= 0) continue;
    const have = existingByKey.get(acc.key) ?? 0;
    if (have >= acc.qty) continue;
    const need = acc.qty - have;
    items.push({ id: `env-acc:${acc.key}`, itemKey: acc.key, qty: need, description: `Required water-management accessory: ${acc.key} — ${acc.reason}`, componentId: 'envelope', componentName: 'Building envelope', rootNodeId: 'envelope' });
    reasons.push(`Accessory ${acc.key} × ${need} (${acc.reason})`);
  }
  if (cfg.use === 'planter' && cfg.planter) {
    const mode = cfg.planter.mode;
    if (mode !== 'free-draining') {
      const add = (key: string, qty: number, desc: string) => { items.push({ id: `planter:${mode}:${key}`, itemKey: key, qty, description: desc, componentId: 'envelope', componentName: 'Planter water management', rootNodeId: 'envelope' }); reasons.push(`Planter ${mode}: ${key} × ${qty}`); };
      add('pond-liner-45mil-8x10', 1, `Impermeable 45 mil pond liner for intentional ${mode} reservoir — seams, corners and penetrations must be folded/flashed; confirm fish/edible-plant suitability.`);
      add('overflow-bulkhead-kit', 1, `Overflow bulkhead/outlet for intentional ${mode} reservoir — set overflow elevation below rim and keep an open fail-safe path.`);
      if (mode === 'self-watering') add('planter-reservoir-fabric-roll', 1, 'Capillary wick/reservoir separation fabric for self-watering planter; confirm wicking performance and root-zone aeration.');
    }
  }
  return { items, reasons };
}

function dewPointF(tempF: number, rhPct: number): number {
  const t = ((tempF - 32) * 5) / 9, rh = Math.max(1, Math.min(100, rhPct));
  const a = 17.625, b = 243.04;
  const gamma = Math.log(rh / 100) + (a * t) / (b + t);
  const dpC = (b * gamma) / (a - gamma);
  return dpC * 9 / 5 + 32;
}

function defectActive(cfg: EnvelopeConfig, code: EnvelopeDefectCode): EnvelopeDefect {
  return cfg.defects.find((d) => d.code === code && d.active) ?? { code, active: false };
}
function hasDefect(cfg: EnvelopeConfig, code: EnvelopeDefectCode): boolean {
  return !!defectActive(cfg, code).active;
}
function layerIds(cfg: EnvelopeConfig, system: EnvelopeSystem, role?: EnvelopeLayer['role']): EnvelopeLayer[] {
  return cfg.layers.filter((l) => l.system === system && (!role || l.role === role));
}
function hasPresent(cfg: EnvelopeConfig, system: EnvelopeSystem, role: EnvelopeLayer['role']): boolean {
  return cfg.layers.some((l) => l.system === system && l.role === role && l.present);
}

/** Compute one system's series/parallel thermal path, coverage penalties, condensation screening and thickness. */
function evaluateSystem(cfg: EnvelopeConfig, system: 'wall' | 'roof' | 'floor', areas: { wallSqFt: number; roofSqFt: number; floorSqFt: number }): EnvelopeSystemResult {
  const all = cfg.layers.filter((l) => l.system === system);
  const present = all.filter((l) => l.present);
  const area = system === 'wall' ? areas.wallSqFt : system === 'roof' ? areas.roofSqFt : areas.floorSqFt;
  const messages: string[] = [];
  const unsupported: string[] = [];
  const missingCorner = defectActive(cfg, 'missing-corner-insulation');
  const airDisc = defectActive(cfg, 'discontinuous-air-layer');
  const results = all.map((l) => {
    const rValue = l.present ? l.thicknessIn * l.rPerIn : 0;
    let coverage = l.coveragePct ?? 100;
    if (missingCorner.active && l.role === 'insulation' && l.cavity && (!missingCorner.layerId || missingCorner.layerId === l.id)) coverage = Math.min(coverage, 74);
    if (airDisc.active && l.role === 'air-barrier' && (!airDisc.layerId || airDisc.layerId === l.id)) coverage = Math.min(coverage, 85);
    if (!l.present) coverage = 0;
    const notes: string[] = [];
    if (l.perms === null || l.perms === undefined) notes.push('Vapor permeability unknown — drying/vapor claims remain unresolved.');
    if (l.source === 'assumption') notes.push('Assumption/planning value, not product-verified.');
    if ((l.role === 'wrb' || l.role === 'underlayment') && !l.present) notes.push('Layer physically removed — drainage plane discontinuous.');
    const quantity = l.present && l.purchaseKey && l.coverageSqFt ? Math.max(1, Math.ceil((area * (l.wasteFactor ?? 1.1) - 1e-9) / l.coverageSqFt)) : undefined;
    return {
      layerId: l.id, name: l.name, system: l.system, role: l.role, material: l.material, thicknessIn: l.thicknessIn,
      rValue: r3(rValue), perms: l.perms ?? null, present: l.present, cavity: !!l.cavity, coveragePct: coverage,
      framingFraction: l.framingFraction, purchaseKey: l.purchaseKey, quantity, source: l.source, notes,
    };
  });
  // Series base: all present non-cavity layers. Cavity framing path replaces cavity insulation with wood framing R.
  const seriesBase = present.filter((l) => !l.cavity).reduce((s, l) => s + l.thicknessIn * l.rPerIn, 0);
  const cavityLayers = present.filter((l) => l.cavity);
  const clearCavityR = cavityLayers.reduce((s, l) => s + l.thicknessIn * l.rPerIn, 0);
  const frameCavityR = cavityLayers.reduce((s, l) => s + l.thicknessIn * R_WOOD, 0);
  const emptyCavityR = cavityLayers.reduce((s, l) => s + Math.max(R_EMPTY_CAVITY, l.thicknessIn * R_WOOD), 0);
  const clearPathR = Math.max(0.001, seriesBase + clearCavityR);
  const framePathR = Math.max(0.001, seriesBase + frameCavityR);
  const missingPathR = Math.max(0.001, seriesBase + emptyCavityR);
  const continuousR = seriesBase;
  const fFrame = cavityLayers.length ? Math.max(0, Math.min(0.5, cavityLayers[0].framingFraction ?? 0.15)) : 0;
  // Cavity coverage: worst installed coverage among present cavity layers (a missing corner in any layer breaks the clear path there).
  const cavityCoverage = cavityLayers.length ? Math.min(...cavityLayers.map((l) => {
    let c = l.coveragePct ?? 100;
    if (missingCorner.active && (!missingCorner.layerId || missingCorner.layerId === l.id)) c = Math.min(c, 74);
    return c / 100;
  })) : 1;
  const uClear = 1 / clearPathR, uFrame = 1 / framePathR, uMissing = 1 / missingPathR;
  const areaWeightedU = uFrame * fFrame + (1 - fFrame) * (cavityCoverage * uClear + (1 - cavityCoverage) * uMissing);
  const wholeAssemblyR = 1 / Math.max(1e-9, areaWeightedU);
  const thicknessIn = present.reduce((s, l) => s + l.thicknessIn, 0);
  // Interior/exterior direction: wall/roof list is exterior→interior; floor template is interior→exterior (deck first) in our template.
  const insideOrder: EnvelopeLayer[] = system === 'floor' ? [...present] : [...present].reverse();
  const indoor = cfg.conditioned && cfg.interiorTempF !== undefined && cfg.interiorRhPct !== undefined;
  const interiorDewPoint = indoor ? dewPointF(cfg.interiorTempF!, cfg.interiorRhPct!) : null;
  let condensingTemp: number | null = null;
  let condensingRisk: EnvelopeSystemResult['condensingRisk'] = 'unknown';
  let vaporControlLayer: string | undefined;
  let vaporControlPerms: number | null | undefined;
  const interiorVaporLayers = insideOrder.filter((l) => ['vapor-control', 'air-barrier'].includes(l.role) || (l.role === 'interior-finish' && (l.perms ?? 20) <= 1));
  // Determine the controlling interior-side vapor retarder/air barrier (the most interior low-perm layer, else air barrier).
  const vc = interiorVaporLayers.find((l) => l.role === 'vapor-control') ?? insideOrder.find((l) => l.role === 'air-barrier') ?? insideOrder.find((l) => l.role === 'vapor-control');
  if (vc) { vaporControlLayer = vc.name; vaporControlPerms = vc.perms ?? null; }
  if (indoor && cfg.exteriorTempF !== undefined && interiorDewPoint !== null) {
    const tIn = cfg.interiorTempF!, tOut = cfg.exteriorTempF!;
    if (clearPathR > 0.01) {
      // Cold-side surface of the innermost cavity insulation (or the first structural layer when no cavity) along the clear path.
      const cavityFromInside = [...insideOrder].filter((l) => l.cavity);
      let rFromInside = 0;
      const rInFilm = 0.68;
      const totalR = clearPathR + rInFilm + 0.17;
      if (cavityFromInside.length) {
        const lastCavity = cavityFromInside[cavityFromInside.length - 1];
        for (const l of insideOrder) {
          if (l.cavity) rFromInside += l.thicknessIn * l.rPerIn;
          else rFromInside += l.thicknessIn * l.rPerIn;
          if (l.id === lastCavity.id) break;
        }
      } else {
        // No cavity: use the first layer on the exterior side of the interior finish/air barrier.
        const firstStructural = insideOrder.find((l) => l.role === 'sheathing' || l.role === 'structure');
        for (const l of insideOrder) {
          if (l.id === firstStructural?.id) { rFromInside += l.thicknessIn * l.rPerIn * 0.5; break; }
          rFromInside += l.thicknessIn * l.rPerIn;
        }
      }
      const rCond = rInFilm + rFromInside;
      condensingTemp = tIn - (rCond / totalR) * (tIn - tOut);
      condensingTemp = Math.round(condensingTemp * 10) / 10;
      const vcPerms = vaporControlPerms ?? null;
      if (vcPerms === null) condensingRisk = 'unknown';
      else if (condensingTemp < interiorDewPoint - 1) condensingRisk = vcPerms > 1 ? 'likely' : (vcPerms <= 0.5 ? 'possible' : 'possible');
      else condensingRisk = 'unlikely';
    }
  }
  // Drying / double-retarder assessment. "Interior" and "exterior" sides are split at the cavity layers
  // (inside the cavity = interior side; outside the cavity = exterior side); with no cavity the boundary
  // is the middle of the stack. A vented roof cavity is treated as a separate drying path only when the
  // continuous vent layer is present and not blocked.
  const lowPermLayers = present.filter((l) => l.perms !== null && l.perms !== undefined && l.perms <= 1.0);
  const cavityIdx = insideOrder.map((l, i) => l.cavity ? i : -1).filter((i) => i >= 0);
  const firstCav = cavityIdx.length ? Math.min(...cavityIdx) : Math.floor(insideOrder.length / 2);
  const lastCav = cavityIdx.length ? Math.max(...cavityIdx) : Math.floor(insideOrder.length / 2);
  const interiorLow = lowPermLayers.filter((l) => insideOrder.indexOf(l) < firstCav);
  const exteriorLow = lowPermLayers.filter((l) => insideOrder.indexOf(l) > lastCav);
  const unknownPerm = present.filter((l) => l.perms === null || l.perms === undefined);
  const roofVentedPath = system === 'roof' && (cfg.roofVentilation ?? 'unvented') !== 'unvented' && present.some((l) => l.role === 'vent-path') && !defectActive(cfg, 'closed-vent-path').active;
  let dryingAssessment: string;
  if (!present.length) dryingAssessment = 'No envelope layers are configured for this system.';
  else if (unknownPerm.length) dryingAssessment = `Unresolved: ${unknownPerm.length} present layer(s) have unknown vapor permeability (${unknownPerm.map((l) => l.name).slice(0, 3).join('; ')}). Drying direction cannot be verified.`;
  else if (roofVentedPath) dryingAssessment = `Ventilated roof cavity path is present (eave → baffle → ridge), which is the modeled drying route; shingles and underlayment are low-permeance on the exterior side (${exteriorLow.map((l) => l.name).join(', ') || 'none'}). This relies on the vent path staying open and is not a hygrothermal calculation.`;
  else if (interiorLow.length && exteriorLow.length) dryingAssessment = `Low-drying assembly risk: low-permeance layers exist on BOTH sides (interior: ${interiorLow.map((l) => l.name).join(', ')}; exterior: ${exteriorLow.map((l) => l.name).join(', ')}). Moisture cannot readily dry either way; obtain a hygrothermal/assembly review before adding a second vapor retarder.`;
  else if (interiorLow.length) dryingAssessment = `Interior-side vapor/air control present (${interiorLow.map((l) => l.name).join(', ')}); outward drying is the modeled direction. This is a screening statement only — air leakage and reservoir cladding can reverse the drying need.`;
  else if (exteriorLow.length) dryingAssessment = `Exterior-side low-permeance layer(s) present (${exteriorLow.map((l) => l.name).join(', ')}); inward drying must be evaluated and interior vapor retarders avoided unless analyzed.`;
  else dryingAssessment = present.some((l) => l.cavity) ? 'No low-permeance vapor retarder detected on either side; assembly is relatively vapor-open, so air sealing and bulk-water control carry the moisture safety. Confirm product permeance.' : 'No cavity insulation; condensation/drying concern is limited to surface condensation and bulk water.';
  // Messages / unsupported
  if (cfg.use !== 'unconditioned-shed' && cfg.conditioned) {
    if (!present.some((l) => l.role === 'air-barrier')) {
      messages.push('No continuous air barrier layer is present. Insulation performance assumes air sealing; without it, the area-weighted R is only a nominal material estimate.');
    }
    if (missingCorner.active) messages.push('Missing corner/edge insulation is active: cavity coverage reduced to 74% in the parallel-path calculation. The clear-cavity centre R is not what the whole assembly achieves.');
    if (airDisc.active) messages.push('Discontinuous air layer is active: air-barrier coverage reduced to 85%. Air leakage bypasses insulation and invalidates nominal R assumptions; credit is not taken for air sealing.');
    if (condensingRisk === 'likely' || condensingRisk === 'possible') {
      messages.push(`Basic dew-point screening: the condensing surface is estimated at ${condensingTemp?.toFixed(1)}°F versus interior dew point ${interiorDewPoint?.toFixed(1)}°F (${condensingRisk.toUpperCase()}). This is a screening flag, not a prediction of condensation, mold or rot.`);
    } else if (condensingRisk === 'unknown') {
      messages.push('Steady-state dew-point screening is UNRESOLVED (missing interior/exterior temperature, RH, vapor-control permeability, or no thermal layers).');
    }
    if (system === 'roof') {
      const vent = cfg.roofVentilation ?? 'unvented';
      const ventPresent = present.some((l) => l.role === 'vent-path');
      const ventBlocked = defectActive(cfg, 'closed-vent-path');
      if (ventBlocked.active) messages.push('Closed ventilation path is active: the roof cavity cannot dry/vent as assumed; the assembly is flagged and vented-roof R assumptions are not verified.');
      else if (vent === 'unvented' && cavityLayers.length) { messages.push('Unvented roof cavity with insulation is UNRESOLVED: unvented assemblies require a rated assembly/condensation review; this model does not qualify one.'); unsupported.push('Unvented insulated roof assembly'); }
      else if (vent !== 'unvented' && !ventPresent) { messages.push('Roof ventilation is declared but no continuous vent path layer is present; the vented-roof assumption is not met.'); }
    }
    if (system === 'floor' && !present.some((l) => l.role === 'vent-path') && cavityLayers.length) {
      messages.push('Floor cavity is insulated but no crawlspace ventilation/conditioning path is modeled; confirm crawlspace moisture control and under-floor air barrier.');
    }
  }
  if (system === 'wall') {
    const fin = present.find((l) => l.id === 'wall-interior-finish');
    const cont = present.find((l) => l.role === 'continuous-insulation');
    if (fin && area > 0) messages.push(`Interior finish adds dead load (about ${(area * (fin.thicknessIn) / 12 * 0.5).toFixed(0)} lb at ~0.5 lb/sq ft per 1/2 in plywood; planning approximation) and reduces room clear dimensions; structure and fire rating not re-engineered here.`);
    if (cont && cont.thicknessIn > 0) messages.push(`Exterior continuous insulation ${cont.thicknessIn.toFixed(2)} in thick shifts the cladding/opening plane outward: door/window jamb extensions, head flashing, sill pan, WRB integration, corner boards and trim depth must accommodate +${cont.thicknessIn.toFixed(2)} in; confirm actual rough-opening and cladding details.`);
  }
  if (system === 'roof') {
    const cont = present.find((l) => l.role === 'continuous-insulation');
    if (cont && cont.thicknessIn > 0) messages.push(`Roof continuous insulation ${cont.thicknessIn.toFixed(2)} in thick raises the roof plane and eave/rake edge: drip edge, fascia/gable trim, vent openings, fasteners and roof-to-wall/flashing transitions must be extended/adjusted by about +${cont.thicknessIn.toFixed(2)} in.`);
  }
  return {
    system, label: LABEL[system], layers: results, continuousR: r3(continuousR), centerOfCavityR: r3(clearPathR), framePathR: r3(framePathR), clearPathR: r3(clearPathR), missingPathR: r3(missingPathR),
    framingFraction: fFrame, cavityCoverage, uClear: r3(uClear * 1000) / 1000, uFrame: r3(uFrame * 1000) / 1000, uMissing: r3(uMissing * 1000) / 1000,
    areaWeightedU: Math.round(areaWeightedU * 10000) / 10000, wholeAssemblyR: Math.round(wholeAssemblyR * 100) / 100,
    framingSharePct: r3(fFrame * 100), condensingSurfaceTempF: condensingTemp, interiorDewPointF: interiorDewPoint !== null ? Math.round(interiorDewPoint * 10) / 10 : null,
    condensingRisk, vaporControlLayer, vaporControlPerms, dryingAssessment, thicknessIn: r3(thicknessIn), messages, unsupported,
  };
}

function aggregateRisk(risks: EnvelopeSystemResult['condensingRisk'][]): EnvelopeSystemResult['condensingRisk'] {
  if (risks.includes('likely')) return 'likely'; if (risks.includes('possible')) return 'possible'; if (risks.includes('unlikely')) return 'unlikely'; return 'unknown';
}

// ---------------------------------------------------------------------------
// Round 4: geometry-derived physical envelope diagnostics (no preset switches required)
// ---------------------------------------------------------------------------
interface R2 { x: number; y: number; w: number; h: number }
function clipRect(r: R2, w: number, h: number): R2 | null {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(w, r.x + r.w), y1 = Math.min(h, r.y + r.h);
  return x1 - x0 > 1e-9 && y1 - y0 > 1e-9 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** Exact union area of axis-aligned rectangles clipped to wall bounds. */
function unionArea(rects: R2[], w: number, h: number): number {
  const clipped = rects.map((r) => clipRect(r, w, h)).filter(Boolean) as R2[];
  if (!clipped.length) return 0;
  const xs = Array.from(new Set([0, w, ...clipped.flatMap((r) => [r.x, r.x + r.w])])).sort((a, b) => a - b);
  const ys = Array.from(new Set([0, h, ...clipped.flatMap((r) => [r.y, r.y + r.h])])).sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (clipped.some((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h)) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
  }
  return area;
}
/** Uncovered region of wall minus openings minus installed pieces, decomposed into exact grid rectangles. */
function uncoveredRects(w: number, h: number, openings: R2[], pieces: R2[]): R2[] {
  const xs = Array.from(new Set([0, w, ...openings.flatMap((r) => [r.x, r.x + r.w]), ...pieces.flatMap((r) => [r.x, r.x + r.w])].filter((v) => v >= -1e-9 && v <= w + 1e-9))).sort((a, b) => a - b);
  const ys = Array.from(new Set([0, h, ...openings.flatMap((r) => [r.y, r.y + r.h]), ...pieces.flatMap((r) => [r.y, r.y + r.h])].filter((v) => v >= -1e-9 && v <= h + 1e-9))).sort((a, b) => a - b);
  const cells: R2[] = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const cw = xs[i + 1] - xs[i], ch = ys[j + 1] - ys[j]; if (cw < 1e-7 || ch < 1e-7) continue;
    const cx = xs[i] + cw / 2, cy = ys[j] + ch / 2;
    if (openings.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) continue;
    if (pieces.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) continue;
    cells.push({ x: xs[i], y: ys[j], w: cw, h: ch });
  }
  // Merge horizontally adjacent cells sharing the same y band, then vertically when x/w match.
  cells.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: R2[] = [];
  for (const c of cells) { const last = rows[rows.length - 1]; if (last && Math.abs(last.y - c.y) < 1e-6 && Math.abs((last.x + last.w) - c.x) < 1e-6) last.w += c.w; else rows.push({ ...c }); }
  const merged: R2[] = [];
  for (const r of rows) { const up = merged.find((m) => Math.abs(m.x - r.x) < 1e-6 && Math.abs(m.w - r.w) < 1e-6 && Math.abs((m.y + m.h) - r.y) < 1e-6); if (up) up.h += r.h; else merged.push({ ...r }); }
  return merged.sort((a, b) => b.w * b.h - a.w * a.h);
}
function intervalsUnion(intervals: Array<[number, number]>, min: number, max: number): Array<[number, number]> {
  const clipped = intervals.map(([a, b]) => [Math.max(min, Math.min(a, b)), Math.min(max, Math.max(a, b))] as [number, number]).filter(([a, b]) => b - a > 1e-6).sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const iv of clipped) { const last = out[out.length - 1]; if (last && iv[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], iv[1]); else out.push([...iv] as [number, number]); }
  return out;
}

/** Derive insulation gaps, blocked drains, reverse laps, air gaps, eave pinch, opening obligations and overlays from geometry. */
export function evaluatePhysicalEnvelope(cfg: EnvelopeConfig): PhysicalEnvelopeResult {
  const phys = cfg.physical;
  const empty: PhysicalEnvelopeResult = { present: false, walls: [], findings: [], overlays: [], eave: [], laps: [] };
  if (!phys || !Array.isArray(phys.walls)) return empty;
  const findings: PhysicalEnvelopeFinding[] = [];
  const overlays: PhysicalEnvelopeOverlay[] = [];
  const wallsOut: PhysicalEnvelopeResult['walls'] = [];
  const pushOverlay = (wallId: string, base: PhysicalEnvelopeOverlay, wall: { axis: 'x' | 'z'; origin: [number, number, number] }, r: R2, thickness = 2) => {
    if (wall.axis === 'x') base.center = [wall.origin[0] + r.x + r.w / 2, wall.origin[1] + r.y + r.h / 2, wall.origin[2]];
    else base.center = [wall.origin[0], wall.origin[1] + r.y + r.h / 2, wall.origin[2] + r.x + r.w / 2];
    base.size = wall.axis === 'x' ? [r.w, r.h, thickness] : [thickness, r.h, r.w];
    overlays.push(base);
  };
  for (const wall of phys.walls) {
    const W = Math.max(0, wall.lengthIn), H = Math.max(0, wall.heightIn);
    const openings = (phys.openings ?? []).filter((o) => o.wallId === wall.id);
    const openingRects: R2[] = [];
    for (const o of openings) { const c = clipRect({ x: o.xIn, y: o.yIn, w: o.widthIn, h: o.heightIn }, W, H); if (c) openingRects.push(c); }
    const gross = W * H;
    const openingArea = unionArea(openingRects, W, H);
    const net = Math.max(0, gross - openingArea);
    const piecesRaw = (phys.insulationPieces ?? []).filter((p) => p.wallId === wall.id);
    const pieces: R2[] = [];
    for (const p of piecesRaw) {
      // Insulation is clipped to the net wall (it may not count inside intentional openings).
      const c = clipRect({ x: p.xIn, y: p.yIn, w: p.widthIn, h: p.heightIn }, W, H);
      if (!c) continue;
      // subtract overlap with openings by splitting crudely through grid subtraction: keep full rect, coverage uses uncoveredRects which subtracts openings; area formula below uses net-based grid.
      pieces.push(c);
      pushOverlay(wall.id, { id: `piece:${wall.id}:${p.id}`, kind: 'insulation-piece', label: `${p.label ?? 'Insulation piece'} — ${(p.widthIn * p.heightIn / 144).toFixed(2)} sq ft`, center: [0, 0, 0], size: [0, 0, 0], color: '#0f766e' }, wall, c, 1.5);
    }
    // Installed area must not count piece area inside openings: compute covered net cells using grid.
    const gaps = uncoveredRects(W, H, openingRects, pieces);
    const missingArea = gaps.reduce((s, r) => s + r.w * r.h, 0);
    const installedArea = Math.max(0, net - missingArea);
    const coveragePct = net > 0 ? (installedArea / net) * 100 : 100;
    // Drainage/weep band at wall base: physical obstructions block it when their y-interval overlaps the band.
    const band = Math.max(0, wall.weepBandHeightIn ?? 0.5);
    const drainIntervals: Array<[number, number]> = [];
    const drainRects: R2[] = [];
    for (const ob of (phys.drainageObstructions ?? []).filter((o) => o.wallId === wall.id)) {
      const oy = Math.max(0, ob.yIn ?? 0); const overlap = Math.max(0, Math.min(oy + ob.heightIn, band) - oy);
      if (overlap <= 1e-6) continue;
      const c = clipRect({ x: ob.xIn, y: oy, w: ob.widthIn, h: Math.min(overlap, ob.heightIn) }, W, H);
      if (!c) continue;
      drainIntervals.push([c.x, c.x + c.w]); drainRects.push(c);
    }
    const drainUnion = intervalsUnion(drainIntervals, 0, W);
    const blockedDrainWidth = drainUnion.reduce((s, [a, b]) => s + (b - a), 0);
    const blockedDrainArea = drainRects.reduce((s, r) => s + r.w * r.h, 0);
    // Unsealed air-barrier penetrations (sealed/intentional window contracts excluded).
    const airPens = (phys.airBarrierPenetrations ?? []).filter((p) => p.wallId === wall.id && !p.sealed);
    const airRects: R2[] = [];
    const airLabels: string[] = [];
    for (const p of airPens) { const c = clipRect({ x: p.xIn, y: p.yIn, w: p.widthIn, h: p.heightIn }, W, H); if (c && !openingRects.some((o) => c.x >= o.x - 1e-6 && c.x + c.w <= o.x + o.w + 1e-6 && c.y >= o.y - 1e-6 && c.y + c.h <= o.y + o.h + 1e-6)) { airRects.push(c); airLabels.push(p.label ?? p.id); } }
    const airArea = airRects.reduce((s, r) => s + r.w * r.h, 0);
    const openingsOut = openings.map((o: PhysicalOpening) => {
      const c = clipRect({ x: o.xIn, y: o.yIn, w: o.widthIn, h: o.heightIn }, W, H);
      return {
        id: o.id, label: o.label, kind: o.kind, areaSqIn: c ? c.w * c.h : 0,
        framingObligations: ['Double header / king & jack studs / cripple support sized for actual opening and load (span/code edition not verified here)', 'Rough opening width/height per window/door manufacturer instructions (product evidence required)', 'Jack/king stud and header-to-plate connection schedule (unresolved)'],
        weatherObligations: ['Sloped head flashing over WRB with end dams and cladding integration', 'Jamb flashing / WRB returns on both sides', 'Sill pan with end dams, slope and drained exits; capillary break at threshold', 'Flashing tape/sealant compatible with WRB and opening flange per product instructions'],
        status: 'review-required' as const,
      };
    });
    wallsOut.push({
      id: wall.id, name: wall.name, grossAreaSqIn: gross, openingAreaSqIn: openingArea, netAreaSqIn: net, installedAreaSqIn: installedArea, missingAreaSqIn: missingArea, coveragePct,
      gaps: gaps.map((g) => ({ xIn: g.x, yIn: g.y, widthIn: g.w, heightIn: g.h, areaSqIn: g.w * g.h })),
      blockedDrainWidthIn: blockedDrainWidth, blockedDrainAreaSqIn: blockedDrainArea, unsealedAirAreaSqIn: airArea,
      airGaps: airRects.map((r, i) => ({ xIn: r.x, yIn: r.y, widthIn: r.w, heightIn: r.h, areaSqIn: r.w * r.h, label: airLabels[i] })), openings: openingsOut,
    });
    // Findings with measured geometry details and visible overlays.
    if (net > 0 && missingArea > 0.5) {
      const gapIds: string[] = [];
      for (let i = 0; i < gaps.length; i++) {
        const g = gaps[i]; const id = `gap:${wall.id}:${i}`; gapIds.push(id);
        pushOverlay(wall.id, { id, kind: 'insulation-gap', label: `Missing insulation ${(g.w * g.h).toFixed(1)} sq in at x=${g.x.toFixed(1)}..${(g.x + g.w).toFixed(1)}, y=${g.y.toFixed(1)}..${(g.y + g.h).toFixed(1)} in (${wall.name})`, center: [0, 0, 0], size: [0, 0, 0], color: '#dc2626' }, wall, g);
      }
      const topGaps = gaps.slice(0, 4).map((g) => `[x ${g.x.toFixed(1)}..${(g.x + g.w).toFixed(1)}, y ${g.y.toFixed(1)}..${(g.y + g.h).toFixed(1)} in, ${(g.w * g.h).toFixed(1)} sq in]`).join('; ');
      findings.push({ id: `insulation-gap:${wall.id}`, code: 'envelope.insulation-gap', severity: 'warning', wallId: wall.id, label: `${wall.name}: insulation coverage ${coveragePct.toFixed(1)}% — ${(missingArea / 144).toFixed(3)} sq ft missing`, message: `Geometry check of ${wall.name}: gross ${gross.toFixed(1)} sq in, intentional openings ${openingArea.toFixed(1)} sq in, net area ${net.toFixed(1)} sq in. Installed pieces cover ${installedArea.toFixed(1)} sq in; ${missingArea.toFixed(1)} sq in (${(missingArea / 144).toFixed(3)} sq ft) is uncovered (${gaps.length} gap region${gaps.length === 1 ? '' : 's'}: ${topGaps}). Derived from actual piece/opening rectangles, not a defect switch.`, source: 'inferred', measured: { wallId: wall.id, grossAreaSqIn: Math.round(gross * 100) / 100, openingAreaSqIn: Math.round(openingArea * 100) / 100, netAreaSqIn: Math.round(net * 100) / 100, installedAreaSqIn: Math.round(installedArea * 100) / 100, missingAreaSqIn: Math.round(missingArea * 100) / 100, coveragePct: Math.round(coveragePct * 100) / 100, gapCount: gaps.length, gapRects: gaps.slice(0, 8).map((g) => ({ xIn: +g.x.toFixed(2), yIn: +g.y.toFixed(2), widthIn: +g.w.toFixed(2), heightIn: +g.h.toFixed(2), areaSqIn: +(g.w * g.h).toFixed(2) })) }, overlayIds: gapIds });
    }
    if (blockedDrainWidth > 0.05) {
      const drainIds: string[] = [];
      drainRects.forEach((r, i) => { const id = `drain:${wall.id}:${i}`; drainIds.push(id); pushOverlay(wall.id, { id, kind: 'blocked-drain', label: `Blocked weep/drainage band ${r.w.toFixed(1)} in wide at x=${r.x.toFixed(1)}..${(r.x + r.w).toFixed(1)} in (${wall.name})`, center: [0, 0, 0], size: [0, 0, 0], color: '#b45309' }, wall, r); });
      findings.push({ id: `blocked-drain:${wall.id}`, code: 'envelope.blocked-drain', severity: 'error', wallId: wall.id, label: `${wall.name}: blocked wall drainage/weep band — ${blockedDrainWidth.toFixed(2)} in blocked`, message: `Physical obstructions overlap the ${band.toFixed(2)} in drainage/weep band at the base of ${wall.name}: ${blockedDrainWidth.toFixed(2)} in of wall width and ${blockedDrainArea.toFixed(2)} sq in are blocked (segments ${drainUnion.map(([a, b]) => `${a.toFixed(1)}..${b.toFixed(1)} in`).join(', ')}). Water behind cladding cannot exit through the blocked band. Move/remove the obstruction to resolve; no defect checkbox is involved.`, source: 'inferred', measured: { wallId: wall.id, weepBandHeightIn: band, blockedWidthIn: Math.round(blockedDrainWidth * 100) / 100, blockedAreaSqIn: Math.round(blockedDrainArea * 100) / 100, segments: drainUnion.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]) }, overlayIds: drainIds });
    }
    if (airArea > 0.05) {
      const airIds: string[] = [];
      airRects.forEach((r, i) => { const id = `air:${wall.id}:${i}`; airIds.push(id); pushOverlay(wall.id, { id, kind: 'air-gap', label: `Unsealed air-barrier gap ${(r.w * r.h).toFixed(1)} sq in at x=${r.x.toFixed(1)}, y=${r.y.toFixed(1)} in (${airLabels[i]})`, center: [0, 0, 0], size: [0, 0, 0], color: '#7c3aed' }, wall, r); });
      findings.push({ id: `air-gap:${wall.id}`, code: 'envelope.air-layer-discontinuity', severity: 'warning', wallId: wall.id, label: `${wall.name}: air barrier interrupted at ${airRects.length} unsealed penetration(s) — ${airArea.toFixed(1)} sq in open`, message: `Physical air-barrier penetrations in ${wall.name} leave ${airArea.toFixed(1)} sq in unsealed (${airRects.map((r, i) => `${airLabels[i]} at x=${r.x.toFixed(1)}, y=${r.y.toFixed(1)} in, ${(r.w * r.h).toFixed(1)} sq in`).join('; ')}). Seal or flash the penetration; the intentional window/door openings are excluded separately.`, source: 'inferred', measured: { wallId: wall.id, unsealedAreaSqIn: Math.round(airArea * 100) / 100, penetrationCount: airRects.length }, overlayIds: airIds });
    }
    for (const o of openingsOut) {
      if (o.kind === 'window' || o.kind === 'door') {
        findings.push({ id: `opening-obligation:${o.id}`, code: 'envelope.window-opening-obligations', severity: 'warning', wallId: wall.id, label: `${o.label}: opening obligations need review (${o.kind})`, message: `Opening "${o.label}" (${o.areaSqIn.toFixed(1)} sq in) is excluded from net insulation area. Framing/header/jack/cripple and weather obligations are NOT verified by geometry: ${o.framingObligations.join('; ')}. Weather: ${o.weatherObligations.join('; ')}. Confirm current manufacturer instructions and local adopted code; source leads only.`, source: 'unsupported', measured: { wallId: wall.id, openingId: o.id, kind: o.kind, areaSqIn: o.areaSqIn, framingVerified: false, weatherVerified: false } });
        if (o.areaSqIn > 0) { const op = openings.find((x) => x.id === o.id); const c = op ? clipRect({ x: op.xIn, y: op.yIn, w: op.widthIn, h: op.heightIn }, W, H) : null; if (c) pushOverlay(wall.id, { id: `opening:${o.id}`, kind: 'window-opening', label: `${o.label} — intentional opening; framing/weatherproofing obligations review-required`, center: [0, 0, 0], size: [0, 0, 0], color: '#2563eb' }, wall, c, 1.5); }
      }
    }
  }
  // Laps (reverse/lap length) from physical course geometry/order.
  const lapsOut: PhysicalEnvelopeResult['laps'] = [];
  for (const lap of phys.laps ?? []) {
    const reverse = lap.order !== 'upper-over-lower';
    const short = !reverse && lap.lapIn < lap.requiredLapIn - 0.01;
    const status = reverse ? 'reverse-lap' : short ? 'lap-short' : 'pass';
    lapsOut.push({ id: lap.id, label: lap.label, system: lap.system, lapIn: lap.lapIn, requiredLapIn: lap.requiredLapIn, order: lap.order, status });
    if (reverse) findings.push({ id: `lap-reverse:${lap.id}`, code: 'envelope.reverse-lap', severity: 'error', wallId: lap.wallId, label: `${lap.label}: reverse lap (${lap.order})`, message: `Lap course "${lap.label}" (${lap.system}) is installed lower-over-upper: the upper course edge (${lap.upperEdgeIn} in) is behind the lower course (${lap.lowerEdgeIn} in), directing water behind the underlayment/drainage plane. Re-lap upper-over-lower with overlap ${lap.lapIn} in (required ${lap.requiredLapIn} in).`, source: 'inferred', measured: { lapId: lap.id, system: lap.system, lowerEdgeIn: lap.lowerEdgeIn, upperEdgeIn: lap.upperEdgeIn, lapIn: lap.lapIn, requiredLapIn: lap.requiredLapIn, order: lap.order } });
    else if (short) findings.push({ id: `lap-short:${lap.id}`, code: 'envelope.lap-short', severity: 'warning', wallId: lap.wallId, label: `${lap.label}: lap ${lap.lapIn.toFixed(2)} in is below required ${lap.requiredLapIn.toFixed(2)} in`, message: `Lap course "${lap.label}" (${lap.system}) overlaps only ${lap.lapIn.toFixed(2)} in versus the required ${lap.requiredLapIn.toFixed(2)} in. Increase overlap or verify product-specific lap requirements.`, source: 'inferred', measured: { lapId: lap.id, lapIn: lap.lapIn, requiredLapIn: lap.requiredLapIn } });
  }
  // Eave ventilation passage width/obstructions from physical intervals.
  const eaveOut: PhysicalEnvelopeResult['eave'] = [];
  for (const ev of phys.eavePassages ?? []) {
    const req = Math.max(0, ev.requiredOpenWidthIn);
    const union = intervalsUnion((ev.obstructions ?? []).map((o) => [o.xIn, o.xIn + o.widthIn] as [number, number]), 0, req);
    const blocked = union.reduce((s, [a, b]) => s + (b - a), 0);
    const open = Math.max(0, req - blocked);
    const blockedSegments = union.map(([a, b]) => ({ startIn: +a.toFixed(2), endIn: +b.toFixed(2), note: (ev.obstructions ?? []).find((o) => o.xIn < b && o.xIn + o.widthIn > a)?.note }));
    eaveOut.push({ id: ev.id, name: ev.name, requiredOpenWidthIn: req, blockedWidthIn: blocked, openWidthIn: open, blockedSegments });
    if (open < req - 0.05) {
      findings.push({ id: `eave:${ev.id}`, code: `envelope.${open <= 1e-6 ? 'closed' : 'pinched'}-vent-path`, severity: 'error', label: `${ev.name}: eave ventilation passage ${open <= 1e-6 ? 'fully blocked' : 'pinched'} — ${open.toFixed(2)} of ${req.toFixed(2)} in open`, message: `Physical obstructions block ${blocked.toFixed(2)} in of the ${req.toFixed(2)} in required eave ventilation passage "${ev.name}" (open ${open.toFixed(2)} in; blocked segments ${blockedSegments.map((s) => `${s.startIn}..${s.endIn} in`).join(', ')}). Move/remove the obstruction to restore the passage; no preset switch is involved.`, source: 'inferred', measured: { eaveId: ev.id, requiredOpenWidthIn: req, blockedWidthIn: +blocked.toFixed(2), openWidthIn: +open.toFixed(2), blockedSegments } });
    }
  }
  return { present: true, walls: wallsOut, findings, overlays, eave: eaveOut, laps: lapsOut };
}

/** Analyze planter / deck-box water containment modes using actual module params. */
function evaluateContainer(project: Project, scene: Scene, cfg: EnvelopeConfig | undefined): PlanterWaterResult | undefined {
  const planterNode = project.design.nodes.find((n) => n.kind === 'component' && (n.type === 'planter.box' || n.type === 'deckbox.outdoor'));
  const kind: 'planter' | 'deck-box' | undefined = planterNode?.type === 'planter.box' ? 'planter' : planterNode?.type === 'deckbox.outdoor' ? 'deck-box' : undefined;
  if (!kind && !cfg?.planter) return undefined;
  if (!planterNode && !cfg?.planter) return undefined;
  const p = planterNode?.params ?? {};
  const L = Number(p.length ?? 48), W = Number(p.width ?? p.depth ?? 18), H = Number(p.height ?? 18);
  const slatNominal = String(p.slatNominal ?? (kind === 'deck-box' ? '1x4' : '1x6'));
  const slatT = slatNominal === '1x6' ? 0.75 : 0.75; // cedar 1x thickness in both modeled components
  const slatH = slatNominal === '1x4' ? 3.5 : 5.5;
  const gap = kind === 'deck-box' ? 0.25 : 1.0; // planning: small drainage gap between slats
  const pc: PlanterWaterConfig = cfg?.planter ?? { mode: 'free-draining', freeboardIn: 1.5, overflowBlocked: false, leakNearWood: false };
  const mode = pc.mode;
  const bottomTop = kind === 'deck-box' ? 1.25 : 2.0;
  const rim = kind === 'deck-box' ? 0.5 : 1.5;
  const inset = 0.3;
  const innerL = Math.max(0, L - 2 * slatT - 2 * inset), innerW = Math.max(0, W - 2 * slatT - 2 * inset);
  const mediumArea = innerL * innerW;
  const totalFillH = Math.max(0, H - rim - bottomTop);
  const freeboard = Math.max(0, Math.min(H / 3, pc.freeboardIn ?? (kind === 'deck-box' ? 0 : 1.5)));
  const fillH = Math.max(0, totalFillH - freeboard);
  const soilDensity = Number(p.soilDensityLbFt3 ?? (kind === 'deck-box' ? 0 : 95));
  const gravelLayerIn = Number(p.gravelLayerIn ?? (kind === 'deck-box' ? 0 : 2));
  // Mode geometry:
  //  - free-draining: water percolates through; only a small capillary/normal moisture content remains (10% of medium volume) and no standing reservoir is counted.
  //  - water-retaining: intentional standing water up to overflow elevation; medium sits in a liner; reservoir = gross water volume below overflow minus medium/gravel displacement? We model a dedicated bottom reservoir depth = overflow - mediumDepth (minimum 0) or just volume below medium if overflow above. Simpler and transparent:
  //      overflow elevation above floor = overflowHeightIn; medium occupies from bottomTop to bottomTop + mediumDepth; water fills voids below overflow minus media/gravel displacement (explicit display).
  //  - self-watering: dedicated bottom reservoir of reservoirDepthIn (below a false floor/gravel), medium above; reservoir net water volume = inner area * reservoirDepth minus 12% displacement by wick/fabric and gravel.
  const grossCf = (mediumArea * Math.max(0, H - bottomTop)) / 1728;
  let mediumDepthIn = 0, reservoirDepthIn = 0, overflowHeightIn = 0, mediumVolCf = 0, reservoirCf = 0, retainedCf = 0;
  let gravelVolCf = 0, gravelLb = 0, wetMediaLb = 0, waterRetainedGal = 0;
  let topOfOverflowAboveFloorIn = 0;
  const messages: string[] = [];
  const issues: PlanterWaterResult['issues'] = [];
  const addIssue = (code: string, severity: Severity, title: string, message: string, detail?: Record<string, string | number | boolean | null>) => {
    issues.push({ code, severity, title, message, detail });
  };
  if (kind === 'deck-box' && mode !== 'free-draining') {
    addIssue('box.retained-water-undesirable', 'error', 'Retained water is not appropriate for a storage deck box', `This deck box is modeled in "${mode}" mode. A storage box must shed rain and ventilate; intentional standing water or an impermeable liner traps moisture against cedar and stored contents. Use rain-shedding/free-draining mode instead.`);
  }
  if (mode === 'free-draining') {
    mediumDepthIn = Math.max(0, fillH - Math.min(gravelLayerIn, fillH * 0.45));
    gravelVolCf = (mediumArea * Math.min(gravelLayerIn, fillH * 0.45)) / 1728;
    mediumVolCf = (mediumArea * mediumDepthIn) / 1728;
    // 10% of medium volume as normal moisture content (planning allowance; not a reservoir).
    retainedCf = mediumVolCf * 0.10;
    waterRetainedGal = retainedCf * 7.48052;
    wetMediaLb = mediumVolCf * soilDensity;
    gravelLb = gravelVolCf * 95;
    messages.push(`${kind === 'deck-box' ? 'Deck box' : 'Planter'} is FREE-DRAINING: water exits through open bottom/slat gaps and joints. No standing reservoir is counted; normal medium moisture is counted as only 10% of medium volume (${waterRetainedGal.toFixed(1)} gal equivalent).`);
    if (kind === 'planter' && !cfg) messages.push('Mode defaulted to free-draining; choose retained/self-watering to compare intentionally retained water. Select the Envelope/Water panel preset to make a mode explicit.');
    if (kind === 'deck-box') messages.push('Rain shedding relies on lid slope/overhang and open base; this is not waterproof or submersible. Keep contents in weatherproof bins and confirm lid drip lip/gasket details.');
  } else if (mode === 'water-retaining') {
    overflowHeightIn = Math.max(1, Math.min(H - rim, pc.overflowHeightIn ?? (H * 0.6)));
    reservoirDepthIn = Math.max(0, Math.min(overflowHeightIn - 0.5, Math.max(0, Number(pc.reservoirDepthIn ?? overflowHeightIn * 0.35))));
    const mediumSpace = Math.max(0.5, overflowHeightIn - reservoirDepthIn);
    mediumDepthIn = Math.min(mediumSpace, Math.max(0, totalFillH - reservoirDepthIn));
    mediumVolCf = (mediumArea * mediumDepthIn) / 1728;
    gravelVolCf = (mediumArea * Math.min(gravelLayerIn, Math.max(0, mediumSpace - mediumDepthIn))) / 1728;
    const rawResCf = (mediumArea * reservoirDepthIn) / 1728;
    reservoirCf = Math.max(0, rawResCf * 0.88); // 12% displacement by fabric/wick/folded liner & drainage gravel (explicit assumption)
    retainedCf = mediumVolCf * 0.45 + reservoirCf; // saturated medium screening (45% of medium volume) + standing reservoir
    waterRetainedGal = retainedCf * 7.48052;
    wetMediaLb = mediumVolCf * soilDensity;
    gravelLb = gravelVolCf * 95;
    topOfOverflowAboveFloorIn = bottomTop + Math.min(H - bottomTop - rim, overflowHeightIn);
    messages.push(`WATER-RETAINING mode: intentional reservoir depth ${reservoirDepthIn.toFixed(2)} in, overflow elevation ${topOfOverflowAboveFloorIn.toFixed(2)} in above planter floor (${freeboard.toFixed(2)} in below rim). Net standing reservoir ≈ ${(reservoirCf * 7.48052).toFixed(1)} gal after 12% displacement; saturated medium adds ≈ ${(mediumVolCf * 0.45 * 7.48052).toFixed(1)} gal equivalent. Overflow must stay open and discharge away from wood.`);
    if (kind === 'planter' && pc.overflowBlocked) {
      addIssue('planter.reservoir-clogged-overflow', 'error', 'Blocked overflow in a water-retaining planter', `The overflow at ${topOfOverflowAboveFloorIn.toFixed(2)} in is blocked. With no open overflow, rain or watering fills above the design freeboard, saturates the medium and can overflow the rim / leak near wood. Provide a secondary screened overflow or fail-safe path below the rim.`, { overflowHeightAboveFloorIn: topOfOverflowAboveFloorIn, freeboardIn: freeboard });
    } else if (kind === 'planter') {
      addIssue('planter.reservoir-overflow-check', 'warning', 'Overflow elevation and discharge must be verified on the real planter', `Design overflow top is ${topOfOverflowAboveFloorIn.toFixed(2)} in above planter floor with ${freeboard.toFixed(2)} in freeboard. Confirm the bulkhead/through-wall fitting seals to the liner and discharges onto a safe surface, not along cedar grain or the planter base.`);
    }
  } else {
    // self-watering
    reservoirDepthIn = Math.max(1, Math.min(H - rim - 4, pc.reservoirDepthIn ?? 4));
    overflowHeightIn = Math.max(reservoirDepthIn + 0.5, Math.min(H - rim - 1, pc.overflowHeightIn ?? reservoirDepthIn + 3));
    const fillTop = Math.max(0, fillH);
    mediumDepthIn = Math.max(1, fillTop - reservoirDepthIn);
    const rawResCf = (mediumArea * reservoirDepthIn) / 1728;
    reservoirCf = Math.max(0, rawResCf * 0.88);
    mediumVolCf = (mediumArea * mediumDepthIn) / 1728;
    gravelVolCf = (mediumArea * Math.max(0, Math.min(1.5, fillTop - reservoirDepthIn - mediumDepthIn))) / 1728;
    retainedCf = reservoirCf + mediumVolCf * 0.35;
    waterRetainedGal = retainedCf * 7.48052;
    wetMediaLb = mediumVolCf * soilDensity;
    gravelLb = gravelVolCf * 95;
    topOfOverflowAboveFloorIn = bottomTop + Math.min(H - bottomTop - rim, overflowHeightIn);
    messages.push(`SELF-WATERING mode: dedicated bottom reservoir ${reservoirDepthIn.toFixed(2)} in deep (net ≈ ${(reservoirCf * 7.48052).toFixed(1)} gal after 12% wick/displacement), fill overflow/tube top at ${topOfOverflowAboveFloorIn.toFixed(2)} in above planter floor, medium depth ${mediumDepthIn.toFixed(2)} in. Capillary wicking, aeration and root-zone moisture must be verified for the chosen medium; retained water adds ${((retainedCf) * 8.34).toFixed(0)} lb to the loaded planter.`);
    if (pc.overflowBlocked) addIssue('planter.reservoir-clogged-overflow', 'error', 'Blocked overflow / fill tube in a self-watering planter', `The overflow/fill path at ${topOfOverflowAboveFloorIn.toFixed(2)} in is blocked. Water cannot escape; the reservoir can back up into the root zone and saturate the medium. Clear the overflow tube and add a screened secondary path.`, { overflowHeightAboveFloorIn: topOfOverflowAboveFloorIn });
    else addIssue('planter.reservoir-overflow-check', 'warning', 'Self-watering reservoir level and overflow must be verified', `Reservoir water surface is below the growing medium and the overflow/fill tube tops out at ${topOfOverflowAboveFloorIn.toFixed(2)} in above planter floor. Confirm the reservoir actually holds water, the overflow is open, and the wicking fabric reaches the medium.`);
  }
  const leakNearWood = !!pc.leakNearWood && (mode !== 'free-draining');
  if (leakNearWood) addIssue('planter.leak-near-wood', 'error', 'Reservoir leakage path near unprotected cedar', 'The liner/overflow is modeled leaking near wood framing or slats. Cedar is not a waterproof reservoir wall; a leak keeps the wood above safe moisture limits and promotes rot/fastener corrosion. Repair/contain the liner and route overflow clear of wood.', { mode });
  if (kind === 'planter' && mode !== 'free-draining' && !(pc.impermeableLiner ?? true)) addIssue('planter.liner-suitability', 'error', 'Intentional reservoir without an impermeable liner', 'Water-retaining/self-watering modes require an impermeable, properly seamed and protected liner. A porous geotextile liner alone will not hold the reservoir.', { mode });
  if (kind === 'planter') addIssue('planter.contents-suitability-unresolved', 'warning', 'Plant/contents suitability and liner safety are unresolved', 'Intended plants, edible/food-contact requirements, liner material safety (UV/root/fish/edible), and fertilizer/soil chemistry are not specified. Confirm suitability before relying on this water design.');
  // drainage openings estimate for free-draining: bottom gaps between bottom slats (planter) or base gaps (deck box)
  const bottomCount = Math.max(1, Math.floor((L - 3) / 6));
  const drainageAreaSqIn = kind === 'planter' ? bottomCount * innerW * Math.max(0.2, gap) : innerL * innerW * 0.02; // deck box base ventilation allowance 2% of interior footprint
  const structureWeightLb = Math.round(scene.solids.filter((s) => s.role !== 'soil' && s.role !== 'gravel').reduce((sum, s) => sum + (s.weightLb ?? 0), 0) * 10) / 10;
  const waterLb = Math.round((mode === 'free-draining' ? retainedCf * 8.34 : retainedCf * 8.34) * 10) / 10;
  const totalWetLb = Math.round((structureWeightLb + wetMediaLb + gravelLb + waterLb) * 10) / 10;
  const liner = mode === 'free-draining'
    ? (kind === 'deck-box' ? 'No liner; open base/vent gaps and weatherproof contents bins' : 'Porous geotextile/landscape fabric (keeps medium, passes water)')
    : (pc.impermeableLiner ?? true ? 'Impermeable 45 mil liner with protected seams, folded corners and sealed overflow penetration' : 'MISSING/UNSUITABLE porous liner — will not retain water');
  const wetZone = mode === 'free-draining' ? 'Transient wetted root zone only; no designed standing water' : mode === 'water-retaining' ? `Intentional reservoir in the bottom ${reservoirDepthIn.toFixed(2)} in and saturated root zone; overflow at ${topOfOverflowAboveFloorIn.toFixed(2)} in` : `Sealed bottom reservoir (${reservoirDepthIn.toFixed(2)} in) below wicking interface; overflow/fill at ${topOfOverflowAboveFloorIn.toFixed(2)} in`;
  const comparisons: PlanterWaterResult['comparisons'] = (['free-draining', 'water-retaining', 'self-watering'] as const).map((m) => {
    if (mode === m) return { mode: m, label: m.replace('-', ' '), netReservoirGal: +(reservoirCf * 7.48052).toFixed(1), totalWetLb, suitable: kind === 'deck-box' ? 'NOT recommended for a storage box' : 'Compare soil-moisture needs and overflow/discharge', warnings: issues.filter((i) => i.severity === 'error').map((i) => i.title).join('; ') || messages[0] };
    // Quick alternate-mode estimate at the same interior geometry.
    const altResDepth = m === 'self-watering' ? Math.min(4, Math.max(1, H - 10)) : m === 'water-retaining' ? Math.min(Math.max(2, H * 0.3), H - 8) : 0;
    const altMedium = m === 'free-draining' ? Math.max(0, fillH - gravelLayerIn) : Math.max(1, fillH - altResDepth);
    const altMedVol = (mediumArea * altMedium) / 1728;
    const altResCf = m === 'free-draining' ? 0 : (mediumArea * altResDepth) / 1728 * 0.88;
    const altRet = altResCf + altMedVol * (m === 'free-draining' ? 0.10 : m === 'water-retaining' ? 0.45 : 0.35);
    const altWet = Math.round((structureWeightLb + altMedVol * soilDensity + gravelLb + altRet * 8.34) * 10) / 10;
    return {
      mode: m, label: m.replace('-', ' '), netReservoirGal: +(altResCf * 7.48052).toFixed(1), totalWetLb: altWet,
      suitable: kind === 'deck-box' && m !== 'free-draining' ? 'NOT appropriate: retained water/liner in a storage box' : m === 'free-draining' ? 'Best for rain-exposed planters / deck boxes; free drainage + open overflow/fail-safe' : 'Needs impermeable liner, open overflow, suitable plants and load check',
      warnings: kind === 'deck-box' && m !== 'free-draining' ? 'Retained water + cedar + stored contents = moisture/rot risk' : m === 'water-retaining' ? 'Wet load increases; blocked overflow/leak near wood must be prevented' : m === 'self-watering' ? 'Wicking/aeration and reservoir water quality need verification' : 'Water exits onto surface below; erosion/splash and dry-out must be managed',
    };
  });
  return {
    applicable: true, componentName: planterNode?.name ?? 'Container', kind, mode, grossVolumeCuFt: round2(grossCf), mediumVolumeCuFt: round2(mediumVolCf), netReservoirGal: Math.round(reservoirCf * 7.48052 * 10) / 10,
    waterRetainedGal: Math.round(waterRetainedGal * 10) / 10, wetMediaLb: Math.round(wetMediaLb * 10) / 10, gravelLb: Math.round(gravelLb * 10) / 10, waterLb,
    totalWetLb, structureWeightLb, totalLoadedLb: totalWetLb, mediumDepthIn: round2(mediumDepthIn), reservoirDepthIn: round2(reservoirDepthIn),
    overflowHeightIn: round2(overflowHeightIn), freeboardIn: round2(freeboard), topOfOverflowAboveFloorIn: round2(topOfOverflowAboveFloorIn), wetZone, liner, drainageAreaSqIn: round2(drainageAreaSqIn),
    cloggedOverflowIssue: !!pc.overflowBlocked && mode !== 'free-draining', leakNearWoodIssue: leakNearWood, compatibility: kind === 'deck-box' ? (mode === 'free-draining' ? 'Rain-shedding/free-draining only; not waterproof or submersible' : 'INCOMPATIBLE: retained water in a storage box') : mode === 'water-retaining' ? 'Requires impermeable liner, overflow and plant selection that tolerates wet/dry cycles' : mode === 'self-watering' ? 'Requires sealed reservoir, reliable wick and aeration; confirm plants/liner suitability' : 'Requires open drainage and well-draining medium; confirm plant/liner suitability',
    messages, issues, basketDelta: (cfg?.requiredAccessories ?? []).concat(cfg?.planter && cfg.planter.mode !== 'free-draining' ? [{ key: 'pond-liner-45mil-8x10', qty: 1, reason: 'impermeable reservoir liner' }, { key: 'overflow-bulkhead-kit', qty: 1, reason: 'overflow outlet' }] : []).map((a) => ({ itemKey: a.key, qty: a.qty, reason: a.reason })),
    comparisons,
  };
}

/** Evaluate envelope + container water/thermal screening from the authoritative project and scene. */
export function evaluateEnvelope(project: Project, scene: Scene): EnvelopeAnalysis | undefined {
  const cfg = project.envelope;
  const planter = evaluateContainer(project, scene, cfg);
  if (!cfg && !planter) return undefined;
  const physical = cfg ? evaluatePhysicalEnvelope(cfg) : undefined;
  const areas = envelopeAreas(project, scene);
  const systems: EnvelopeSystemResult[] = cfg ? (['wall', 'roof', 'floor'] as const).map((s) => evaluateSystem(cfg, s, areas)).filter((s) => s.layers.length > 0) : [];
  const issues: ValidationIssue[] = [];
  const add = (code: string, severity: Severity, title: string, message: string, data?: Record<string, string | number | boolean | null>) => {
    issues.push({ id: `env:${code}:${issues.length}`, code, severity, category: 'envelope', title, message, data });
  };
  if (physical?.present) {
    for (const f of physical.findings) {
      issues.push({ id: `env-phys:${f.id}`, code: f.code, severity: f.severity, category: 'envelope', title: f.label, message: `[Derived from geometry — source: ${f.source}] ${f.message}`, data: { ...(f.measured as Record<string, any>), findingId: f.id, wallId: f.wallId ?? null, source: f.source, evidenceClass: f.source, derivedFrom: 'physical-geometry' } });
    }
  }
  const routes: EnvelopeWaterRoute[] = [];
  const cfgUse = cfg?.use ?? (planter ? 'planter' : 'custom');
  const unconditioned = cfgUse === 'unconditioned-shed';
  const containerUse = cfgUse === 'planter' || cfgUse === 'outdoor-box';
  if (cfg && !containerUse) {
    const revLap = defectActive(cfg, 'reverse-lap');
    const blockedDrain = defectActive(cfg, 'blocked-drain');
    const blockedWeep = defectActive(cfg, 'blocked-weep');
    const missingHead = defectActive(cfg, 'missing-head-flashing');
    const missingWrb = defectActive(cfg, 'missing-wrb');
    const closedVent = defectActive(cfg, 'closed-vent-path');
    const exposedEnd = defectActive(cfg, 'exposed-end-grain');
    const physBlocked = physical?.findings.some((f) => f.code === 'envelope.blocked-drain') ?? false;
    const physRevRoof = physical?.laps.some((l) => l.system === 'roof' && l.status === 'reverse-lap') ?? false;
    const physRevWall = physical?.laps.some((l) => l.system === 'wall' && l.status === 'reverse-lap') ?? false;
    const physEaveBlocked = physical?.findings.some((f) => f.code === 'envelope.closed-vent-path' || f.code === 'envelope.pinched-vent-path') ?? false;
    const physAirGap = physical?.findings.some((f) => f.code === 'envelope.air-layer-discontinuity') ?? false;
    const wallPresent = cfg.layers.some((l) => l.system === 'wall' && l.present);
    const roofPresent = cfg.layers.some((l) => l.system === 'roof' && l.present);
    const hasRoofItems = scene.items.some((i) => /drip-edge/.test(i.itemKey)) || cfg.requiredAccessories?.some((a) => /drip-edge/.test(a.key));
    const hasWrbLayer = hasPresent(cfg, 'wall', 'wrb');
    const reqAccessory = (key: string) => scene.items.some((i) => i.itemKey === key) || (cfg.requiredAccessories ?? []).some((a) => a.key === key);
    // ROOF route
    if (roofPresent) {
      const steps: EnvelopeRouteStep[] = [];
      steps.push({ id: 'roof-covering', label: 'Roof covering sheds rain to eaves', status: cfg.layers.some((l) => l.system === 'roof' && l.role === 'roof-covering' && l.present) ? 'pass' : 'fail', detail: 'Shingles are the primary rain-shedding surface; they are not a standalone waterproofing plane.' });
      const under = cfg.layers.find((l) => l.system === 'roof' && l.role === 'underlayment');
      steps.push({ id: 'roof-underlayment', label: 'Underlayment catches wind-driven/backed-up water', status: (revLap.active && (!revLap.layerId || revLap.layerId === under?.id)) || physRevRoof ? 'fail' : under?.present ? 'pass' : 'warn', detail: revLap.active && (!revLap.layerId || revLap.layerId === under?.id) ? 'REVERSE LAP: underlayment/roofing laps run uphill, directing water under the layer below instead of to the eave.' : physRevRoof ? 'REVERSE LAP (physical course geometry): a roof lap course is installed lower-over-upper; water is directed behind the layer below.' : under?.present ? 'Laps must run shingle-fashion down-slope; roof drip edge goes under underlayment at eave.' : 'No underlayment layer is present/purchased; roof deck alone is not a secondary drainage plane.' });
      steps.push({ id: 'roof-deck', label: 'Roof deck supports and separates drainage plane', status: hasPresent(cfg, 'roof', 'sheathing') || hasPresent(cfg, 'roof', 'structure') ? 'pass' : 'warn', detail: 'Existing OSB roof sheathing; keep dry and ventilated.' });
      steps.push({ id: 'roof-eave', label: 'Drip edge discharges to eave/gutter and away from wall', status: missingHead && missingHead.layerId === 'roof-drip-edge' ? 'fail' : hasRoofItems ? 'pass' : 'warn', detail: hasRoofItems ? 'Drip edge allowance is in the takeoff; discharge/gutter/ground splash path is NOT proven — grade and site discharge unknown.' : 'No roof drip edge line found; add eave/rake edge metal and a discharge path.' });
      steps.push({ id: 'roof-vent', label: 'Roof cavity ventilation/drying path', status: closedVent.active || physEaveBlocked ? 'fail' : (cfg.roofVentilation ?? 'unvented') === 'vented-baffle' && hasPresent(cfg, 'roof', 'vent-path') ? 'pass' : 'unresolved', detail: closedVent.active ? 'CLOSED VENTILATION PATH: eave/ridge air path is obstructed; trapped heat and moisture cannot dry the roof cavity.' : physEaveBlocked ? 'EAVE PASSAGE PINCHED/BLOCKED from physical obstructions (measured open width below required); roof cavity cannot ventilate/dry as assumed.' : (cfg.roofVentilation ?? 'unvented') === 'unvented' ? 'Unvented roof cavity: no ventilation/drying path; unsupported without a rated assembly review.' : 'Baffled vented path assumed; confirm continuous baffle, eave/ridge vents and insulation baffle clearance.' });
      steps.push({ id: 'roof-findings', label: 'Reverse-lap defect', status: revLap.active ? 'fail' : 'pass', detail: revLap.active ? 'Reverse lap active on roof/underlayment; repair by re-lapping downhill.' : 'No reverse lap reported.' });
      const status = routeStatus(steps);
      routes.push({ id: 'route-roof', system: 'roof', name: 'Roof covering → underlayment → drip edge → eave discharge', medium: 'bulk-water', steps: steps.filter((s) => s.id !== 'roof-findings'), exit: 'Eave drip edge to gutter/ground — grade, gutter capacity and site discharge UNKNOWN (not invented).', status, issueCodes: steps.filter((s) => s.status === 'fail' || s.status === 'unresolved').map((s) => `route-roof:${s.id}`) });
      if (revLap.active) add('envelope.reverse-lap', 'error', 'Roof underlayment/flashing laps run the wrong way (reverse lap)', 'Roof underlayment is modeled with a reverse lap: water is directed under the membrane instead of downhill to the eave. Re-lap shingle-fashion (upper courses over lower courses; flashings over underlayment at walls/penetrations) and re-inspect before covering.', { route: 'roof' });
      if (closedVent.active) add('envelope.closed-vent-path', 'error', 'Roof ventilation path is closed/obstructed', 'The vented roof cavity air path (eave → baffle → ridge) is blocked at the insulation/eave interface. Heat and moisture cannot escape; the roof deck can stay wet and the vented-cavity R assumption is not valid. Restore a continuous baffled path and open eave/ridge vents.', { route: 'roof' });
      if ((cfg.roofVentilation ?? 'unvented') === 'unvented' && cfg.layers.some((l) => l.system === 'roof' && l.cavity && l.present)) add('envelope.unvented-roof-unresolved', 'warning', 'Unvented insulated roof assembly is unresolved', 'The roof cavity is insulated with roof ventilation set to unvented. This model does not qualify an unvented roof assembly; obtain a rated assembly/condensation review or restore a verified vented approach.', { route: 'roof' });
    }
    // WALL route
    if (wallPresent) {
      const steps: EnvelopeRouteStep[] = [];
      const cladding = hasPresent(cfg, 'wall', 'cladding');
      steps.push({ id: 'wall-cladding', label: 'Exterior cladding sheds rain and protects WRB', status: cladding ? 'pass' : 'warn', detail: cladding ? 'Ventilated lap siding over a drained gap; keep 1/4–3/8 in clear gap and open bottom/top.' : 'No exterior cladding layer is present; WRB is temporarily exposed (UV/tear risk) and wind-driven rain can reach the drainage plane directly.' });
      const wrbLayer = cfg.layers.find((l) => l.system === 'wall' && l.role === 'wrb');
      const wrbFail = missingWrb.active || !wrbLayer || !wrbLayer.present;
      steps.push({ id: 'wall-wrb', label: 'Weather-resistive barrier / drainage plane', status: wrbFail || physRevWall ? 'fail' : revLap.active && (!revLap.layerId || revLap.layerId === wrbLayer?.id) ? 'fail' : 'pass', detail: wrbFail ? 'WRB is missing or physically removed: bulk water reaches OSB sheathing and framing directly.' : physRevWall ? 'REVERSE LAP (physical course geometry): a wall WRB lap course is installed lower-over-upper, trapping water behind the WRB.' : revLap.active && (!revLap.layerId || revLap.layerId === wrbLayer?.id) ? 'REVERSE LAP: WRB laps run uphill, trapping water behind the WRB instead of shedding over the next course/flashing.' : 'WRB is the wall drainage plane; laps must shed down over flashings and terminate at the foundation drainage plane.' });
      const gap = hasPresent(cfg, 'wall', 'drainage-plane');
      steps.push({ id: 'wall-drainage-gap', label: 'Drained & ventilated gap behind cladding', status: blockedDrain.active || blockedWeep.active || physBlocked ? 'fail' : gap ? 'pass' : 'warn', detail: blockedDrain.active || blockedWeep.active ? 'BLOCKED DRAIN/WEEP: the bottom of the rainscreen is blocked (siding, caulk, sill or debris). Water collecting behind the cladding cannot exit; reverse the blockage, clear weep paths and keep the gap open at bottom and top.' : physBlocked ? 'BLOCKED DRAIN/WEEP (physical obstruction intersects the wall-base drainage band): measured blocked width/area reported by the geometry check.' : gap ? 'Air gap behind cladding allows drainage and back-ventilation; keep bottom/top open.' : 'No drained gap layer: cladding may trap water against the WRB.' });
      steps.push({ id: 'wall-sheathing', label: 'Sheathing continuous behind WRB; end grain protected', status: exposedEnd.active ? 'warn' : hasPresent(cfg, 'wall', 'sheathing') ? 'pass' : 'warn', detail: exposedEnd.active ? 'EXPOSED END GRAIN: cut sheathing/trim/siding ends are not sealed or held clear of splash/ground; end grain absorbs water readily. Prime/seal cuts and keep clearance.' : 'Sheathing sits behind the WRB; cut edges and bottom plates still need clearance/sealing.' });
      steps.push({ id: 'wall-foundation', label: 'Wall drainage transitions to foundation drainage', status: 'unresolved', detail: 'Grade, footing/foundation waterproofing, drain tile and splash discharge are NOT entered. The WRB cannot be credited with a proven exit below; confirm site grade, foundation drainage and capillary break.' });
      const status = routeStatus(steps);
      routes.push({ id: 'route-wall', system: 'wall', name: 'Cladding → WRB/drainage plane → rainscreen gap → foundation transition', medium: 'bulk-water', steps, exit: 'Wall base/foundation discharge — grade, soils, groundwater and footing drainage UNKNOWN.', status, issueCodes: steps.filter((s) => s.status === 'fail' || s.status === 'unresolved').map((s) => `route-wall:${s.id}`) });
      if (wrbFail) add('envelope.wrb-missing', 'error', 'Wall weather-resistive barrier is missing or physically removed', 'No present WRB/drainage-plane layer remains on the exterior wall. OSB sheathing and framing are directly exposed to bulk water. Restore the WRB, integrate it with roof/door flashings and keep the drainage gap open.', { route: 'wall' });
      if (revLap.active && (!revLap.layerId || revLap.layerId === wrbLayer?.id)) add('envelope.reverse-lap-wall', 'error', 'Wall WRB laps run the wrong way (reverse lap)', 'Weather-resistive barrier laps are modeled uphill/reversed. Water is directed behind the WRB and into sheathing instead of out over the flashing. Re-lap upper courses over lower courses and integrate head flashings over the WRB.', { route: 'wall' });
      if (blockedDrain.active || blockedWeep.active) add('envelope.blocked-drain', 'error', 'Blocked wall drainage / weep path', 'The base of the wall drainage gap or weep path is blocked. Water behind the cladding has no exit and can back up above the flashing/WRB termination, wetting sheathing and framing. Clear the gap at sill/foundation, restore open weeps and keep cladding clear of grade.', { route: 'wall' });
      if (exposedEnd.active) add('envelope.exposed-end-grain', 'warning', 'Exposed wood end grain at a wet zone', 'Cut ends of siding/trim/sheathing are modeled exposed to rain/splash without sealing or clearance. End grain absorbs water and is the first place rot starts. Prime/seal field cuts and hold wood clear of grade/roof splash.', { route: 'wall' });
    }
    // OPENING route
    if (cfg.layers.length) {
      const openingKnown = project.design.nodes.some((n) => /shed|deckbox|cabinet|planter/.test(n.type)) || true;
      const steps: EnvelopeRouteStep[] = [];
      const roofDripOnly = !reqAccessory('flashing-roll-4in') && hasRoofItems;
      steps.push({ id: 'opening-head', label: 'Head flashing over window/door head, integrated over WRB', status: missingHead.active ? 'fail' : reqAccessory('flashing-roll-4in') ? 'pass' : 'unresolved', detail: missingHead.active ? 'MISSING HEAD FLASHING: water running down the WRB reaches the door/window head with no cap flashing; it can enter behind the WRB/jamb. Install a sloped head flashing with end dams over the WRB and under the cladding. Roof drip edge is NOT a substitute.' : reqAccessory('flashing-roll-4in') ? 'Head/sill flashing strip is in the takeoff. Do not confuse roof drip edge with door/window head flashing; confirm product and end dams.' : 'No door/window head flashing accessory found; opening flashing details are unresolved.' });
      steps.push({ id: 'opening-jamb', label: 'Jamb flashing & WRB returns at opening sides', status: missingHead.active ? 'warn' : 'unresolved', detail: 'Jamb flashing and WRB return details depend on the chosen door/window product and cladding; generic strip allowance exists but product-specific flange integration is not verified.' });
      steps.push({ id: 'opening-sill', label: 'Sill pan/drainage & capillary break at threshold', status: blockedDrain.active ? 'fail' : 'unresolved', detail: blockedDrain.active ? 'Sill/drain path shares the blocked drainage defect; trapped water can back up at the sill and wet framing.' : 'Door sill flashing strip is allowed; sill pan end dams, slope, weeps and threshold capillary break must be confirmed for the selected door.' });
      steps.push({ id: 'opening-roof-edge', label: 'Roof drip edge is separate from opening head flashing', status: roofDripOnly ? 'warn' : 'pass', detail: roofDripOnly ? 'A roof drip edge exists but no separate opening head flashing allowance was found; they are different components and cannot be substituted.' : 'Roof drip edge and door/window head flashing are tracked as distinct functions.' });
      const status = routeStatus(steps);
      routes.push({ id: 'route-opening', system: 'opening', name: 'Door/window head → jambs → sill/pan → exterior', medium: 'bulk-water', steps, exit: 'Sill/threshold discharge to exterior splash zone — product-specific detailing must be verified.', status, issueCodes: steps.filter((s) => s.status === 'fail' || s.status === 'unresolved').map((s) => `route-opening:${s.id}`) });
      if (missingHead.active) add('envelope.missing-head-flashing', 'error', 'Door/opening head flashing is missing', 'No sloped head flashing is modeled over the exterior door/window opening. Water running down the WRB or cladding reaches the head joint and can enter behind the WRB/jamb. Install a head flashing with end dams lapped over the WRB and under the cladding. Do not substitute roof drip edge.', { route: 'opening' });
    }
    // FOUNDATION route
    if (cfg.layers.length) {
      const steps: EnvelopeRouteStep[] = [
        { id: 'foundation-exit', label: 'Grade slopes away and wall/footing drainage discharges safely', status: 'unresolved', detail: 'Grade elevation, soil permeability, frost depth, footing drain and splash path are NOT entered. No safe discharge route is invented.' },
        { id: 'foundation-capillary', label: 'Capillary break / sill separation at wall base', status: hasPresent(cfg, 'wall', 'capillary-break') ? 'pass' : 'unresolved', detail: hasPresent(cfg, 'wall', 'capillary-break') ? 'Capillary-break layer present; confirm material and continuity.' : 'No capillary-break layer on this wall; confirm sill/base detail and moisture barrier over exposed soil.' },
      ];
      routes.push({ id: 'route-foundation', system: 'foundation', name: 'Wall base / floor edge → grade → footing or slab drainage', medium: 'bulk-water', steps, exit: 'Ground surface / footing drain — UNKNOWN. Local site drainage and frost must be confirmed.', status: 'unresolved', issueCodes: ['route-foundation:foundation-exit'] });
      if (!unconditioned && !containerUse) add('envelope.site-drainage-unknown', 'warning', 'Site grade, ground conditions and discharge path are unresolved', 'No site grade, soil, groundwater, frost or gutter/downspout discharge information is entered. Wall/roof water is traced only to plausible exits; a safe discharge path is NOT established. Confirm site drainage and keep roof/wall discharge away from the foundation.', { route: 'foundation' });
    }
    // AIR BARRIER route (physical penetrations; intentional sealed window/door openings excluded separately)
    if (physical?.present) {
      const wallWithGap = physical.walls.find((w) => w.unsealedAirAreaSqIn > 0.05);
      const asteps: EnvelopeRouteStep[] = [
        { id: 'air-wall-layer', label: 'Wall air barrier continuity at penetrations', status: wallWithGap ? 'warn' : 'pass', detail: wallWithGap ? `Unsealed physical penetrations leave ${wallWithGap.unsealedAirAreaSqIn.toFixed(1)} sq in of air-barrier gap in ${wallWithGap.name}; seal/flash them and re-check.` : 'No unsealed physical penetrations found; intentional sealed openings are excluded and product sealing remains unverified.' },
        { id: 'air-intentional-openings', label: 'Window/door openings sealed per product instructions', status: physical.walls.some((w) => w.openings.some((o) => o.kind === 'window' || o.kind === 'door')) ? 'unresolved' : 'na', detail: physical.walls.some((w) => w.openings.some((o) => o.kind === 'window' || o.kind === 'door')) ? 'Opening framing, rough-opening size, head/sill flashing and air-seal details are review obligations, not verified by this model.' : 'No window/door openings in the physical wall model.' },
      ];
      routes.push({ id: 'route-air-barrier', system: 'vapor-air', name: 'Air barrier continuity — wall penetrations and openings', medium: 'air', steps: asteps, exit: 'Interior/exterior air-leakage path — no blower-door test or air-leakage rate is modeled.', status: asteps.some((s) => s.status === 'warn') ? 'warn' : asteps.some((s) => s.status === 'unresolved') ? 'unresolved' : 'pass', issueCodes: wallWithGap ? ['envelope.air-layer-discontinuity'] : [] });
    }

    // THERMAL issues
    if (!unconditioned && cfg.layers.length) {
      const wall = systems.find((s) => s.system === 'wall');
      const roof = systems.find((s) => s.system === 'roof');
      if (hasDefect(cfg, 'missing-corner-insulation')) add('envelope.missing-corner-insulation', 'warning', 'Missing corner/edge insulation reduces effective R', `Cavity insulation coverage is modeled at 74% due to missing corner/edge pieces${defectActive(cfg, 'missing-corner-insulation')?.layerId ? ` (${defectActive(cfg, 'missing-corner-insulation')?.layerId})` : ''}. Parallel-path whole-assembly R is ${wall?.wholeAssemblyR.toFixed(2) ?? '?'} vs center-of-cavity ${wall?.centerOfCavityR.toFixed(2) ?? '?'} — the clear-cavity number is not what the wall delivers. Install full-width corner/edge pieces with no compressed gaps.`, { wallWholeR: wall?.wholeAssemblyR ?? null, wallCenterR: wall?.centerOfCavityR ?? null, coveragePct: 74 });
      if (hasDefect(cfg, 'discontinuous-air-layer')) add('envelope.air-layer-discontinuity', 'warning', 'Air barrier is discontinuous at corners/seams/penetrations', `The air-barrier/air-control layer is modeled at 85% continuity. Air leakage bypasses insulation, carries moist indoor air into the cavity and invalidates nominal R-value/condensation assumptions. Seal corners, top plates, rim, openings and service penetrations; this model takes no credit for air sealing while the gap remains.`, { wallWholeR: wall?.wholeAssemblyR ?? null, roofWholeR: roof?.wholeAssemblyR ?? null });
      for (const s of systems) {
        if (s.condensingRisk === 'likely' || s.condensingRisk === 'possible') add('envelope.dewpoint-screening', 'warning', `${s.label}: steady-state dew-point screening flags ${s.condensingRisk} condensation potential`, `${s.label}: estimated condensing-surface temperature ${s.condensingSurfaceTempF?.toFixed(1)}°F is below the interior dew point ${s.interiorDewPointF?.toFixed(1)}°F (interior ${cfg.interiorTempF}°F / ${cfg.interiorRhPct}% RH, exterior ${cfg.exteriorTempF}°F). This is a basic screening flag, NOT proof of condensation, mold or rot; drying, air leakage, thermal bridges and real weather are not simulated.`, { system: s.system, condensingSurfaceTempF: s.condensingSurfaceTempF, interiorDewPointF: s.interiorDewPointF, risk: s.condensingRisk });
        else if (s.condensingRisk === 'unknown') add('envelope.dewpoint-screening-unknown', 'warning', `${s.label}: condensation screening is unresolved`, `${s.label}: missing interior/exterior design temperatures, indoor RH, vapor-control permeability or insulation thickness. No condensation conclusion is claimed. Enter assumptions or obtain a hygrothermal review.`, { system: s.system });
        if (/Low-drying assembly risk/i.test(s.dryingAssessment)) add('envelope.low-drying-assembly', 'warning', `${s.label}: low-drying assembly risk (vapor retarders on both sides)`, s.dryingAssessment, { system: s.system });
        if (s.unsupported.length) for (const u of s.unsupported) add('envelope.unsupported-assembly', 'warning', `${s.label}: unsupported assembly check`, `${u} is outside this screening model. No code approval or condensation immunity is claimed.`, { system: s.system });
      }
      const cav = cfg.layers.filter((l) => l.cavity && l.present);
      if (cav.length && !cfg.conditioned && cfg.use !== 'unconditioned-shed') add('envelope.conditioning-unconfirmed', 'warning', 'Conditioning/use schedule is not confirmed', 'Insulation is present but the structure is not marked as conditioned. Confirm intended heating/cooling schedule; intermittent heating can drive moisture inward and changes the drying direction.');
      for (const s of systems) if (s.messages.some((m) => /continuous insulation/i.test(m))) add('envelope.opening-or-edge-adjustment', 'warning', `${s.label}: thicker continuous insulation changes opening/edge details`, s.messages.filter((m) => /continuous insulation/i.test(m)).join(' '), { system: s.system });
      const allMessages = systems.flatMap((s) => s.messages).filter((m) => /dead load|No continuous air barrier|Roof ventilation is declared|Floor cavity is insulated/i.test(m));
      if (allMessages.length) add('envelope.assembly-caveats', 'warning', 'Envelope assembly caveats need review', allMessages.join(' '));
    }
    if (unconditioned) {
      add('envelope.unconditioned-no-insulation', 'info', 'Unconditioned storage shed: no insulation or interior vapor barrier is specified', 'Use is unconditioned storage. Adding insulation, a vapor barrier or interior finish would change the moisture/thermal behavior and should be an explicit design change. Bulk-water drainage (roof, WRB, flashing, drainage gap) still applies.');
    }
  }
  // Planter / container issues
  if (planter) {
    for (const pi of planter.issues) add(pi.code, pi.severity, pi.title, pi.message, pi.detail);
    if (planter.kind === 'deck-box' && planter.mode === 'free-draining') {
      add('box.rain-shedding-not-waterproof', 'warning', 'Deck box is rain-shedding, not waterproof or submersible', 'Lid slope/overhang, drip lip, seams, hinge penetrations and gasket compression are not verified by this model. Wind-driven rain and condensation can wet contents; store items in weatherproof bins, raise the base off grade and confirm the real lid/gasket/vent details. Retained-water/self-watering modes are blocked for a storage box.', { route: 'container' });
    }
    routes.push({
      id: 'route-container', system: 'container', name: planter.kind === 'deck-box' ? 'Lid/rain shedding → interior storage (retained water undesirable)' : `Planter water management (${planter.mode})`,
      medium: 'bulk-water',
      steps: (planter.kind === 'deck-box'
        ? [
            { id: 'box-lid', label: 'Lid sheds rain away from box interior', status: 'unresolved', detail: 'Lid slope, overhang/drip lip, seams, hinge penetrations and gasket compression must be checked for the real product; a deck box is rain-shedding, not waterproof or submersible.' },
            { id: 'box-base', label: 'Base ventilation and raised base keep water away from stored contents', status: 'pass', detail: 'Open base/raised plinth and vent gaps let incidental water escape; keep contents in weatherproof bins.' },
            { id: 'box-retained', label: 'No intentional retained water', status: planter.mode === 'free-draining' ? 'pass' : 'fail', detail: planter.mode === 'free-draining' ? 'Mode is free-draining/rain-shedding; any standing water inside is a defect to drain.' : 'Retained water/impermeable liner is active in a storage box — remove it; it traps moisture against cedar and contents.' },
          ]
        : [
            { id: 'planter-wet-zone', label: 'Intended wet zone and liner', status: planter.liner.startsWith('MISSING') ? 'fail' : planter.mode === 'free-draining' ? 'pass' : 'warn', detail: `${planter.wetZone}. Liner: ${planter.liner}. Confirm liner/root/edible safety.` },
            { id: 'planter-overflow', label: 'Overflow elevation and fail-safe path', status: planter.cloggedOverflowIssue || planter.leakNearWoodIssue ? 'fail' : planter.mode === 'free-draining' ? 'pass' : 'warn', detail: planter.mode === 'free-draining' ? 'No designed standing water; open bottom/slat gaps provide drainage (about ' + planter.drainageAreaSqIn.toFixed(1) + ' sq in nominal). Keep gaps clear of soil/roots/debris.' : `Overflow top at ${planter.topOfOverflowAboveFloorIn.toFixed(2)} in above floor, ${planter.freeboardIn.toFixed(2)} in freeboard. ${planter.cloggedOverflowIssue ? 'BLOCKED overflow — water can back up into medium/over rim.' : 'Keep overflow open and screened; verify discharge away from wood.'}` },
            { id: 'planter-compat', label: 'Wood/liner/contents compatibility', status: planter.leakNearWoodIssue ? 'fail' : 'unresolved', detail: planter.leakNearWoodIssue ? 'Leak near wood: cedar stays wet and is not a waterproof wall.' : `Compatibility: ${planter.compatibility}. Contents/liner suitability is unresolved.` },
            { id: 'planter-load', label: 'Wet load affects basket/bench and structure', status: 'warn', detail: `Total loaded weight ≈ ${planter.totalLoadedLb.toFixed(0)} lb = structure ${planter.structureWeightLb.toFixed(0)} + wet medium ${planter.wetMediaLb.toFixed(0)} + gravel ${planter.gravelLb.toFixed(0)} + retained water ${planter.waterLb.toFixed(0)} lb. Capacity/bearing of the real support must be confirmed; water capacity does not prove structural adequacy.` },
          ]) as EnvelopeRouteStep[],
      exit: planter.kind === 'deck-box' ? 'Exterior splash/ground — keep clear of contents and wood; grade unknown.' : planter.mode === 'free-draining' ? 'Drains to ground/surface below — splash/erosion and dry-out must be managed.' : 'Overflow outlet to a safe surface clear of wood/foundation — discharge destination and grade UNKNOWN.',
      status: planter.issues.some((i) => i.severity === 'error') ? 'fail' : planter.issues.some((i) => i.severity === 'warning') ? 'warn' : 'unresolved',
      issueCodes: planter.issues.map((i) => i.code),
    });
  }
  // Accessory presence list
  const itemQty = new Map<string, number>();
  for (const it of scene.items) itemQty.set(it.itemKey, (itemQty.get(it.itemKey) ?? 0) + it.qty);
  const accessories: EnvelopeAnalysis['accessories'] = [];
  for (const acc of cfg?.requiredAccessories ?? []) accessories.push({ key: acc.key, qty: acc.qty, reason: acc.reason, present: (itemQty.get(acc.key) ?? 0) >= acc.qty, generated: true });
  for (const acc of planter?.basketDelta ?? []) if (!accessories.some((a) => a.key === acc.itemKey)) accessories.push({ key: acc.itemKey, qty: acc.qty, reason: acc.reason, present: (itemQty.get(acc.itemKey) ?? 0) >= acc.qty, generated: true });
  // Thermal summary
  const weighted = systems.filter((s) => s.wholeAssemblyR > 0 && s.layers.some((l) => l.present));
  const totalU = weighted.reduce((sum, s) => sum + s.areaWeightedU * (s.system === 'wall' ? areas.wallSqFt : s.system === 'roof' ? areas.roofSqFt : areas.floorSqFt), 0);
  const totalArea = weighted.reduce((sum, s) => sum + (s.system === 'wall' ? areas.wallSqFt : s.system === 'roof' ? areas.roofSqFt : areas.floorSqFt), 0);
  const overallU = totalArea > 0 ? totalU / totalArea : undefined;
  if (overallU !== undefined) {
    // Explicitly area-weighted across envelope surfaces (NOT an average of R-values).
    add('envelope.thermal-screening', 'pass', 'Envelope thermal screening calculated with area-weighted parallel paths', `Whole modeled envelope area-weighted U ≈ ${overallU.toFixed(4)} Btu/(h·ft²·°F), effective R ≈ ${(1 / overallU).toFixed(2)} (walls + roof + floor over ${totalArea.toFixed(0)} sq ft modeled surfaces). This is a preliminary screening estimate, not a rated assembly, energy code compliance or load calculation.`, { envelopeU: Math.round(overallU * 10000) / 10000, envelopeR: Math.round((1 / overallU) * 100) / 100, modeledAreaSqFt: Math.round(totalArea * 10) / 10 });
  }
  const missingInputs: string[] = [];
  if (cfg && !containerUse) {
    if (!cfg.climateZone) missingInputs.push('Climate zone');
    if (cfg.conditioned && (cfg.interiorTempF === undefined || cfg.interiorRhPct === undefined)) missingInputs.push('Interior design temperature and indoor RH');
    if (cfg.exteriorTempF === undefined) missingInputs.push('Exterior design temperature');
    missingInputs.push('Site grade, soils, frost depth and roof/wall discharge destination');
    missingInputs.push('Product-specific permeance, seam/tape and installation instructions');
    if (cfg.conditioned) missingInputs.push('Mechanical ventilation / occupancy schedule');
  } else if (planter) {
    missingInputs.push('Intended plants/contents and liner safety', 'Actual support/bench capacity and level surface', 'Overflow/discharge destination and slope');
  }
  const errCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;
  const status: EnvelopeAnalysis['status'] = errCount > 0 ? 'fail' : warnCount > 0 || missingInputs.length > 0 ? 'needs-review' : 'ok';
  const plainLanguage = planter
    ? `${planter.componentName ?? 'Container'} water mode: ${planter.mode.replace('-', ' ')}. Net reservoir ≈ ${planter.netReservoirGal.toFixed(1)} gal, total loaded ≈ ${planter.totalWetLb.toFixed(0)} lb (structure + wet media + gravel + retained water). Overflow top ≈ ${planter.topOfOverflowAboveFloorIn.toFixed(2)} in above floor with ${planter.freeboardIn.toFixed(2)} in freeboard. ${planter.messages[0] ?? ''}`
    : `Use: ${cfgUse.replace(/-/g, ' ')} (${cfg?.conditioned ? 'conditioned/intermittently conditioned' : 'unconditioned'}). ${systems.map((s) => `${s.label}: whole-assembly R ≈ ${s.wholeAssemblyR.toFixed(1)} (clear-cavity R ${s.centerOfCavityR.toFixed(1)}, framing path R ${s.framePathR.toFixed(1)}; cavity coverage ${(s.cavityCoverage * 100).toFixed(0)}%)`).join(' · ')}. ${errCount ? `${errCount} defect(s) fail. ` : ''}Water is traced to plausible exits only; grade/site discharge and product instructions remain unknown. Not a fluid simulation or hygrothermal rating.`;
  const limits = [
    'Basic steady-state dew-point screening only — not a hygrothermal simulation and no condensation/mold immunity is claimed.',
    'Air leakage, thermal bridging beyond the stated framing fraction, real weather, solar gain, wind-washing and intermittent heating dynamics are not simulated.',
    'Water routing is geometry/defect screening, not a hydraulic model or watertightness test.',
    'No local code approval, rated-assembly listing or sealed engineering is provided.',
  ];
  return {
    configured: !!cfg, use: cfgUse, conditioned: !!cfg?.conditioned, assumptions: [...(cfg?.assumptions ?? []), `Surface areas: wall ${areas.wallSqFt.toFixed(1)} sq ft, roof ${areas.roofSqFt.toFixed(1)} sq ft, floor ${areas.floorSqFt.toFixed(1)} sq ft (${areas.source}).`],
    missingInputs, systems, routes, physical: physical?.present ? physical : undefined, planter,
    thermalSummary: {
      wholeEnvelopeAreaWeightedU: overallU !== undefined ? Math.round(overallU * 10000) / 10000 : undefined,
      wholeEnvelopeAreaWeightedR: overallU !== undefined ? Math.round((1 / overallU) * 100) / 100 : undefined,
      interiorTempF: cfg?.interiorTempF ?? null, exteriorTempF: cfg?.exteriorTempF ?? null, interiorRhPct: cfg?.interiorRhPct ?? null,
      interiorDewPointF: cfg?.conditioned && cfg.interiorTempF !== undefined && cfg.interiorRhPct !== undefined ? Math.round(dewPointF(cfg.interiorTempF, cfg.interiorRhPct) * 10) / 10 : null,
      limits,
      vaporControlAssessment: systems.map((s) => `${s.label}: ${s.dryingAssessment}`).join(' ') || (planter ? 'Not a thermal assembly; container moisture notes apply.' : 'Not evaluated.'),
    },
    accessories, issues, status, plainLanguage,
  };
}

function routeStatus(steps: EnvelopeRouteStep[]): EnvelopeWaterRoute['status'] {
  if (steps.some((s) => s.status === 'fail')) return 'fail';
  if (steps.some((s) => s.status === 'warn')) return 'warn';
  if (steps.some((s) => s.status === 'unresolved')) return 'unresolved';
  return 'pass';
}

/** Resolve the actual preset to apply for known projects; convenience for UI/server. */
export function recommendedEnvelopePreset(project: Project): EnvelopePresetKey {
  if (project.blueprintId.startsWith('planter')) return 'planter-free-draining';
  if (project.blueprintId.startsWith('deckbox')) return 'deck-box-weather';
  if (project.design.nodes.some((n) => n.type === 'shed.gable')) return 'shed-intermittent-workshop';
  return 'shed-unconditioned';
}

/** Plain-language water and heat comparison rows across the three container modes (for UI/tests). */
export function containerComparison(project: Project, scene: Scene, base?: EnvelopeConfig): PlanterWaterResult[] {
  const out: PlanterWaterResult[] = [];
  for (const mode of ['free-draining', 'water-retaining', 'self-watering'] as const) {
    const cfg: EnvelopeConfig = { ...(base ?? buildEnvelopePreset(project, 'planter-free-draining')), planter: { ...(base?.planter ?? {}), mode }, use: base?.use ?? (project.blueprintId.startsWith('deckbox') ? 'outdoor-box' : 'planter') };
    const copy: Project = { ...project, envelope: cfg };
    const r = evaluateContainer(copy, scene, cfg);
    if (r) out.push(r);
  }
  return out;
}

export type { EnvelopeAnalysis };
