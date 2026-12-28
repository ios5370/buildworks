import type { BuildResult, Project } from '../types';
import type { GenContext } from './helpers';
import type { ParamField } from './fields';
export type { ParamField } from './fields';
import { WORKBENCH_FIELDS, buildWorkbench } from './workbench';
import { CABINET_FIELDS, buildCabinet } from './cabinet';
import { SHELVING_FIELDS, buildShelving } from './shelving';
import { TABLE_FIELDS, buildTable } from './table';
import { PLANTER_FIELDS, buildPlanter } from './planter';
import { DECKBOX_FIELDS, buildDeckBox } from './deckbox';
import { DECK_DEFAULTS, DECK_FIELDS, buildDeck } from './deck';
import { SHED_FIELDS, buildShed } from './shed';
import { ENCLOSURE_FIELDS, buildEnclosure } from './enclosure';
import { TOOLWALL_FIELDS, buildToolwall } from './toolwall';
import { ICF_FIELDS, ICF_DEFAULTS, buildIcf } from './icf';
import { MASONRY_FIELDS, MASONRY_DEFAULTS, buildMasonry } from './masonry';
import { COMPOSED_FIELDS, buildComposed } from './composed';

export interface ComponentDefinition {
  type: string;
  label: string;
  /** short family label used in menus/library categories */
  family: string;
  description: string;
  icon: string;
  fields: ParamField[];
  defaults: Record<string, unknown>;
  /** default placement when added to an existing project */
  defaultPlacement?: { y?: number; zNearBack?: boolean };
  /** wall-mounted components use placement.y as bottom elevation */
  wallMounted?: boolean;
  build: (params: Record<string, unknown>, ctx: GenContext) => BuildResult;
}

export const COMPONENTS: ComponentDefinition[] = [
  {
    type: 'workbench.modular',
    label: 'Modular workbench with integrated storage',
    family: 'Workbench',
    description: 'Timber frame, laminated plywood/MDF worktop, and modular D/C/B/O bays for drawers, doors, removable bins or clear knee space. Checks worktop deflection, ergonomics, drawer slides, casters and moving clearances.',
    icon: 'hammer',
    fields: WORKBENCH_FIELDS,
    defaults: {
      width: 72,
      depth: 24,
      height: 36.5,
      frontOverhang: 1.5,
      sideOverhang: 0.75,
      bayLayout: 'DOC',
      drawersPerBank: 3,
      doorsPerBay: '1',
      hingeSide: 'left',
      shelvesPerDoorBay: 1,
      binsPerBay: 3,
      doorOpenAngle: 100,
      caseMaterial: 'plywood',
      frontMaterial: 'plywood',
      frameNominal: '2x4',
      worktopMaterial: 'plywood',
      worktopLayers: 2,
      includeLowerShelf: true,
      replaceableTop: false,
      casterType: 'none',
      toteRows: 2,
      totesPerBay: 3,
      toteWidth: 24,
      toteDepth: 18,
      toteHeight: 15,
      toteHandleAllowance: 3,
    },
    build: buildWorkbench,
  },
  {
    type: 'cabinet.modular',
    label: 'Modular base / wall cabinet',
    family: 'Cabinetry',
    description: 'Joined frameless cabinet bays with your choice of drawers, doors and removable bins. Base cabinets add a countertop and toe kick; wall cabinets add hanging cleats and a wall-mount check.',
    icon: 'cabinet',
    fields: CABINET_FIELDS,
    defaults: {
      mount: 'base',
      width: 30,
      depth: 24,
      height: 30.5,
      bayLayout: 'DC',
      drawersPerBank: 1,
      doorsPerBay: '1',
      hingeSide: 'left',
      shelvesPerDoorBay: 1,
      binsPerBay: 2,
      doorOpenAngle: 100,
      caseMaterial: 'plywood',
      frontMaterial: 'plywood',
      toeKickHeight: 4,
      countertop: true,
      countertopLayers: 2,
      ergonomicCheck: false,
      wallAnchor: true,
    },
    build: buildCabinet,
  },
  {
    type: 'shelving.unit',
    label: 'Shelving unit / bookcase rack',
    family: 'Shelving & storage',
    description: 'Plywood/melamine/MDF carcase with adjustable shelves, optional toe kick, removable bins, casters and wall anti-tip anchoring. Reusable as a garage, shed, pantry or workshop module.',
    icon: 'shelves',
    fields: SHELVING_FIELDS,
    defaults: {
      width: 48,
      depth: 18,
      height: 72,
      shelfCount: 5,
      material: 'plywood',
      toeKickHeight: 4,
      binsPerShelf: 0,
      casterType: 'none',
      wallAnchor: true,
    },
    build: buildShelving,
  },
  {
    type: 'table.simple',
    label: 'Glue-up table / desk',
    family: 'Furniture',
    description: 'Edge-glued 1x4 top (rips flagged only when the depth needs a partial board), 2x2 legs and apron frame. Reusable dining, kitchen or utility table.',
    icon: 'table',
    fields: TABLE_FIELDS,
    defaults: { width: 48, depth: 28, height: 30, lowerStretcher: false, apronNominal: '1x4' },
    build: buildTable,
  },
  {
    type: 'planter.box',
    label: 'Cedar slat planter box',
    family: 'Planters & garden',
    description: 'Cedar slat planter with 2x2 posts, drainage slats, gravel layer, liner and soil. Computes saturated soil weight, bag counts and loaded bearing pressure.',
    icon: 'flower',
    fields: PLANTER_FIELDS,
    defaults: { length: 48, width: 18, height: 20, slatNominal: '1x6', fillType: 'soil', soilDensityLbFt3: 80, gravelLayerIn: 2, liner: true },
    build: buildPlanter,
  },
  {
    type: 'deckbox.outdoor',
    label: 'Outdoor storage bench / deck box',
    family: 'Storage & outdoor',
    description: 'Cedar slat deck box with exterior plywood lid, hinged or lift-off, optional lid stays and casters. Checks lid swing/headroom, seat load, contents weight and caster capacity.',
    icon: 'deckbox',
    fields: DECKBOX_FIELDS,
    defaults: { length: 48, depth: 22, height: 20, slatNominal: '1x6', lidType: 'hinged-back', lidOpenAngle: 95, lidOverhang: 0.5, lidStay: true, casterType: 'none' },
    build: buildDeckBox,
  },
  {
    type: 'deck.framed',
    label: 'Framed deck (attached / independent concept)',
    family: 'Outdoor structures',
    description: 'Single-level planning comparison of house ledger support versus independent beams and posts with exact boards and framing takeoff. Site, connector products, loads, guard/stair and footing approvals remain held.',
    icon: 'deckbox',
    fields: DECK_FIELDS,
    defaults: DECK_DEFAULTS,
    build: buildDeck,
  },
  {
    type: 'shed.gable',
    label: 'Detached gable storage shed',
    family: 'Sheds & structures',
    description: 'Framed or slab floor, 2x4 walls with door opening, gable roof with engineered-planning rafter checks, OSB sheathing with actual panel sizing, purchased door, roofing takeoff and wall-panel coverage. The main system candidate search varies its parameters.',
    icon: 'warehouse',
    fields: SHED_FIELDS,
    defaults: {
      width: 96,
      depth: 96,
      wallHeight: 96,
      pitch: 3,
      roofStyle: 'gable',
      rafterNominal: '2x6',
      rafterSpacing: 16,
      roofOverhangSide: 12,
      roofOverhangEnd: 0,
      floorSystem: 'framed',
      joistNominal: '2x6',
      joistSpacing: 16,
      studSpacing: 16,
      doorWidth: 36,
      doorHeight: 80,
      doorOffset: 0,
      doorHingeSide: 'left',
      doorSwingAngle: 95,
      windowProduct: 'none',
      windowOffsetIn: 0,
      windowSillIn: 32,
      windowAllowanceIn: 0,
      windowHeaderNominal: '2x6',
    },
    build: buildShed,
  },
  {
    type: 'enclosure.electronics',
    label: 'Custom equipment enclosure',
    family: 'Equipment enclosures',
    description: 'Carcase with hinged door, removable front panel or lift-off lid, removable equipment tray, passive vents and optional casters. Intended for shut-down, cooled equipment storage only unless separately engineered.',
    icon: 'enclosure',
    fields: ENCLOSURE_FIELDS,
    defaults: { width: 20, depth: 16, height: 12, material: 'plywood', closure: 'hinged-door', removableTray: true, ventCount: 2, handle: true, casterType: 'none' },
    build: buildEnclosure,
  },
  {
    type: 'toolwall.cleat',
    label: 'French-cleat tool wall',
    family: 'Workshop infrastructure',
    description: 'Wall-mounted tool board with wall cleats and front French-cleat rows. Checks wall-fastener capacity, stud anchoring and front access clearance.',
    icon: 'toolwall',
    fields: TOOLWALL_FIELDS,
    defaults: { width: 48, height: 36, panelMaterial: 'plywood', cleatRows: 5, standoffIn: 0.75, wallAnchor: true },
    defaultPlacement: { y: 48 },
    wallMounted: true,
    build: buildToolwall,
  },
  {
    type: 'masonry.icf',
    label: 'ICF wall courses (planning only)',
    family: 'Sheds & structures',
    description: 'Editable 6-in concrete core, foam form courses, alternating corner forms and reserved opening. Full donor cuts and geometric core volume; structural and installation design held.',
    icon: 'warehouse',
    fields: ICF_FIELDS,
    defaults: ICF_DEFAULTS,
    build: buildIcf,
  },
  {
    type: 'masonry.cmu',
    label: 'CMU wall courses (planning only)',
    family: 'Sheds & structures',
    description: 'Editable 8-in modular main wall, return corner, and opening. Separate full/half hollow-unit envelope count; reinforcement, mortar, supports and code review held.',
    icon: 'warehouse',
    fields: MASONRY_FIELDS,
    defaults: MASONRY_DEFAULTS,
    build: buildMasonry,
  },
  {
    type: 'composed.assembly',
    label: 'Composed assembly (typed primitives)',
    family: 'Composed assemblies',
    description: 'Generic validated primitive composer: boards, panels, purchased hardware, reference objects with attachments, patterns, motions and installation order. Built and edited only through typed primitive operations; no preset matches a whole prompt.',
    icon: 'hammer',
    fields: COMPOSED_FIELDS,
    defaults: { primitives: [] },
    build: buildComposed,
  },
];

export function getComponent(type: string): ComponentDefinition | undefined {
  return COMPONENTS.find((c) => c.type === type);
}

export function defaultsFor(type: string): Record<string, unknown> {
  // Nested defaults (e.g. composed primitive arrays) are instance-owned, never shared.
  return structuredClone(getComponent(type)?.defaults ?? {});
}

export function resolvedParams(node: { type: string; params: Record<string, unknown> }): Record<string, unknown> {
  return { ...defaultsFor(node.type), ...(node.params ?? {}) };
}

export function componentFields(type: string): ParamField[] {
  return getComponent(type)?.fields ?? [];
}

export { wallPanelPlan } from './shed';
export { splitSheetRect } from './shed';
export type { GenContext } from './helpers';
export type { Project };

export { defaultSheetOps } from './helpers';
