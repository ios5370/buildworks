import type {
  AssumptionItem,
  ConstraintItem,
  DesignNode,
  Ergonomics,
  ExistingObject,
  Loads,
  Preferences,
  Project,
  ShedDesignConstraints,
  SiteInfo,
  ToolProfile,
  FloorBuildUpConfig,
  ConnectionIntent,
  MaterialOverride,
} from './types';
import { DEFAULT_TOOL_IDS, SHED_PROMPT_TOOL_IDS } from './catalog';
import { newId } from './evaluate';
import { DEFAULT_FLOOR_BUILDUP, cloneBuildUp } from './buildUp';

export interface CategoryDef {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  blueprintIds: string[];
}

export interface ProjectDraft {
  name: string;
  description: string;
  category: string;
  blueprintId: string;
  space: Project['space'];
  ergonomics: Ergonomics;
  loads: Loads;
  preferences: Preferences;
  design: { nodes: DesignNode[] };
  existingObjects: Project['existingObjects'];
  site: SiteInfo;
  tools: ToolProfile;
  transport?: Project['transport'];
  shed: ShedDesignConstraints;
  constraints: ConstraintItem[];
  assumptions: AssumptionItem[];
  unknowns: Project['unknowns'];
  notes: string;
  buildUp?: FloorBuildUpConfig;
  connections?: ConnectionIntent[];
  materialOverrides?: MaterialOverride[];
}

export interface BlueprintDefinition {
  id: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  icon: string;
  featured?: boolean;
  build: () => ProjectDraft;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

export function defaultLoads(overrides: Partial<Loads> = {}): Loads {
  return {
    topLoadLb: 300,
    shelfLoadLb: 75,
    drawerLoadLb: 30,
    storageLoadLb: 100,
    enclosureEquipmentLb: 35,
    wallLoadLb: 50,
    roofLiveLoadPsf: 20,
    floorLiveLoadPsf: 40,
    maxBearingPsf: 150,
    ...overrides,
  };
}

export function defaultPreferences(overrides: Partial<Preferences> = {}): Preferences {
  return {
    currency: 'USD',
    budget: 600,
    kerfIn: 0.125,
    trimAllowanceIn: 0.25,
    useInventory: true,
    contingencyPct: 10,
    taxRatePct: 0,
    store: "Lowe's — set your local store",
    units: 'imperial',
    substitutes: {},
    ...overrides,
  };
}

export function defaultErgonomics(overrides: Partial<Ergonomics> = {}): Ergonomics {
  return { userHeightIn: 70, primaryTask: 'general', workZoneDepthIn: 30, dominantHand: 'right', ...overrides };
}

export function defaultShedConstraints(overrides: Partial<ShedDesignConstraints> = {}): ShedDesignConstraints {
  return {
    // These constraints are opt-in for non-shed projects; the shed scenario enables noRips and prefer-zero explicitly.
    noRips: false,
    sheetCutPolicy: 'allow',
    requireOwnedTools: false,
    minFloorAreaSqFt: 64,
    maxFloorAreaSqFt: 200,
    minDoorWidthIn: 32,
    minDoorHeightIn: 76,
    maxWidthIn: 192,
    maxDepthIn: 192,
    maxHeightIn: 144,
    roofStyles: ['gable'],
    wallHeightsIn: [96, 108],
    footprints: [
      { width: 96, depth: 96 },
      { width: 96, depth: 120 },
      { width: 96, depth: 144 },
      { width: 96, depth: 192 },
      { width: 108, depth: 144 },
      { width: 120, depth: 120 },
      { width: 120, depth: 144 },
      { width: 120, depth: 192 },
      { width: 132, depth: 144 },
      { width: 144, depth: 96 },
      { width: 144, depth: 120 },
      { width: 144, depth: 144 },
      { width: 144, depth: 192 },
      { width: 192, depth: 96 },
      { width: 192, depth: 120 },
      { width: 192, depth: 144 },
    ],
    allowSupplierCuts: false,
    maxSupplierCuts: 0,
    acceptedRelaxations: [],
    ...overrides,
  };
}

function cons(id: string, kind: ConstraintItem['kind'], key: string, label: string, value: unknown, unit?: string, note?: string, source: ConstraintItem['source'] = 'scenario'): ConstraintItem {
  return { id, kind, key, label, value, unit, note, source };
}

function assumption(key: string, label: string, value: string, reason: string): AssumptionItem {
  return { id: `asm-${key}`, key, label, value, reason };
}

function unknown(key: string, label: string, whyItMatters: string, resolution: string) {
  return { id: `unk-${key}`, key, label, whyItMatters, resolution };
}

const COMMON_ASSUMPTIONS = (): AssumptionItem[] => [
  assumption('dimensions-inches', 'Working dimensions', 'Inches, pounds and degrees internally; metric input is converted on entry', 'One consistent engine unit avoids rounding errors before fit checks.'),
  assumption('planning-values', 'Engineering values', 'Conservative planning properties and load assumptions are listed in the validation report; no sealed engineering', 'The application is a planning tool, not a substitute for a licensed engineer.'),
  assumption('prices-sample', 'Prices and stock', 'Catalog prices are labeled sample estimates unless marked verified; live store stock is not queried', 'No public retailer inventory API is used; confirm before travel.'),
];

const COMMON_UNKNOWNS = () => [
  unknown('local-prices', 'Exact local prices, pack sizes and stock', 'Totals and package rounding can change between markets and weeks.', 'Confirm each shopping line at your selected store or update the catalog.'),
  unknown('finish-system', 'Finish / coating system', 'Finish choice affects weather protection, maintenance and cost but not the structural geometry.', 'Select products compatible with the material and exposure before building.'),
];

const SHED_UNKNOWNS = () => [
  unknown('jurisdiction', 'City/town and county having jurisdiction', 'Permit exemptions, zoning setbacks, adopted amendments, inspections and site loads depend on the local jurisdiction, not just the state.', 'Enter the municipality and county, check the local building department and zoning rules, and confirm whether a permit or sealed review is required.'),
  unknown('site-loads', 'Site wind, snow, seismic, exposure and soil conditions', 'Tennessee has statewide adopted codes but site-specific wind/snow/seismic values, soil bearing and drainage control foundation and connection design.', 'Provide the site address to a qualified designer/official and confirm design values, uplift/uplift connectors, drainage and frost depth.'),
  unknown('permit-zoning', 'Permit exemption and zoning setbacks', 'A 200 sq ft threshold is a common IRC R105.2 exemption, but local amendments, HOAs, setbacks, height limits and use restrictions may override it.', 'Ask the local building department and zoning office in writing before ordering or building.'),
  unknown('exterior-envelope', 'Weather-resistive barrier, siding, flashing, ventilation and door/window selections', 'The model includes sheathing and a sample door/roof allowance, not a complete weather-tight exterior system or final roof/door product selection.', 'Select an approved wall/roof assembly, flashing and ventilation details for the site; update catalog items and re-run validation.'),
  unknown('retail-stock', 'Lowe\'s store inventory and current prices', 'Catalog lines are sample estimates or verified product identities without live stock or captured price.', 'Confirm stock/price at your local Lowe\'s or via Lowe\'s site/app before making the trip.'),
];

function node(type: string, name: string, params: Record<string, unknown>, placement: { x: number; y?: number; z: number; rotY?: number }, idPrefix = 'node'): DesignNode {
  return {
    id: newId(idPrefix),
    kind: 'component',
    type,
    name,
    placement: { x: placement.x, y: placement.y ?? 0, z: placement.z, rotY: placement.rotY ?? 0 },
    params: structuredClone(params),
  };
}

function draft(partial: Partial<ProjectDraft> & Pick<ProjectDraft, 'name' | 'category' | 'blueprintId' | 'description' | 'space' | 'design'>): ProjectDraft {
  return {
    ergonomics: defaultErgonomics(),
    loads: defaultLoads(),
    preferences: defaultPreferences(),
    existingObjects: [],
    site: { state: 'Tennessee', municipality: '', county: '', jurisdictionResolved: false, notes: '' },
    tools: { owned: [...DEFAULT_TOOL_IDS] },
    transport: { doorwayWidthIn: 36, doorwayHeightIn: 80, maxLiftLb: 50, notes: 'Assumed 36 x 80 in doorway; turning space and route are not checked.' },
    shed: defaultShedConstraints(),
    constraints: [],
    assumptions: COMMON_ASSUMPTIONS(),
    unknowns: COMMON_UNKNOWNS(),
    notes: '',
    ...partial,
  };
}

// ---------------------------------------------------------------------------
// Blueprints
// ---------------------------------------------------------------------------

export const BLUEPRINTS: BlueprintDefinition[] = [
  {
    id: 'workbench.modular',
    name: 'Modular workbench with integrated storage',
    category: 'workbench',
    icon: 'hammer',
    featured: true,
    tagline: '72 in bench • drawer bank • open knee bay • cabinet',
    description:
      'A 72 x 24 in timber-frame workbench with a laminated plywood top, a three-drawer bank, an open bay and a door cabinet with an adjustable shelf. Change width, height, bay layout, materials, casters and loads; clearances, cut list, stock use and structural checks recompute instantly.',
    build: () =>
      draft({
        name: 'Modular workbench with integrated storage',
        category: 'workbench',
        blueprintId: 'workbench.modular',
        description: 'Primary acceptance test: modular workbench with integrated storage, reusable as a garage, workshop or shed assembly.',
        space: { width: 168, depth: 120, height: 108, label: 'Workshop bay — 14 x 10 ft pad' },
        loads: defaultLoads({ topLoadLb: 300, shelfLoadLb: 75, drawerLoadLb: 30, storageLoadLb: 100, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 650, store: "Lowe's — set your local store" }),
        design: { nodes: [node('workbench.modular', 'Modular Workbench', {}, { x: 84, z: 108 })] },
        constraints: [
          cons('c-top', 'preference', 'ergonomicTask', 'Ergonomic task', 'general', undefined, 'Work surface height checked against the preferred task range.'),
          cons('c-topload', 'preference', 'topLoadLb', 'Intended worktop load', 300, 'lb', undefined, 'user'),
        ],
        notes: 'Try changing the bay layout string (D=drawers, C=doors, B=removable bins, O=open). Save the workbench to the library, then insert it into a garage, shed or residential project.',
      }),
  },
  {
    id: 'planter.box',
    name: 'Cedar slat planter box',
    category: 'planter',
    icon: 'flower',
    featured: true,
    tagline: '48 x 18 x 20 in • cedar slats • wet soil load',
    description:
      'A 48 x 18 x 20 in cedar slat planter on 2x2 posts with a slatted bottom, gravel drainage layer, porous liner and growing medium. Computes soil volume, bag counts, saturated soil weight and support pressure.',
    build: () =>
      draft({
        name: 'Cedar slat planter box',
        category: 'planter',
        blueprintId: 'planter.box',
        description: 'Primary acceptance test: cedar planter with drainage, liner and wet-soil load calculation.',
        space: { width: 96, depth: 84, height: 96, label: 'Patio / garden pad — 8 x 7 ft' },
        ergonomics: defaultErgonomics({ workZoneDepthIn: 24, primaryTask: 'gardening' }),
        loads: defaultLoads({ topLoadLb: 100, shelfLoadLb: 50, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 450 }),
        design: { nodes: [node('planter.box', 'Cedar Planter', {}, { x: 48, z: 61 })] },
        constraints: [
          cons('c-soil', 'preference', 'soilDensityLbFt3', 'Wet soil density', 80, 'lb/cu ft', 'Conservative saturated planning value; verify your mix.'),
          cons('c-bearing', 'preference', 'maxBearingPsf', 'Support surface bearing limit', 150, 'psf', 'Patio/ground planning value. Lower this to 40–50 psf for an elevated deck.'),
        ],
        notes: 'Wet soil dominates the load. If this sits on an elevated deck, lower maxBearingPsf to the deck\'s live-load allowance and re-run.',
      }),
  },
  {
    id: 'deckbox.outdoor',
    name: 'Outdoor storage bench / deck box',
    category: 'outdoor',
    icon: 'deckbox',
    featured: true,
    tagline: '48 x 22 x 20 in • hinged lid • seat load',
    description:
      'A cedar slat deck box and bench with an exterior plywood lid, cedar lid battens, hinges, stays, hasp and optional casters. Checks lid swing/headroom, seat load on the lid, stored contents weight and caster capacity.',
    build: () =>
      draft({
        name: 'Outdoor storage bench / deck box',
        category: 'outdoor',
        blueprintId: 'deckbox.outdoor',
        description: 'Primary acceptance test: freestanding cedar deck box / storage bench with moving-lid clearance.',
        space: { width: 108, depth: 90, height: 96, label: 'Deck pad — 9 x 7.5 ft' },
        ergonomics: defaultErgonomics({ workZoneDepthIn: 24 }),
        loads: defaultLoads({ topLoadLb: 250, shelfLoadLb: 50, storageLoadLb: 100, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 450 }),
        design: { nodes: [node('deckbox.outdoor', 'Cedar Deck Box', {}, { x: 54, z: 74 })] },
        constraints: [
          cons('c-lid', 'preference', 'lidOpening', 'Lid opening angle', 95, 'deg', 'Hinged at the back; leave rear and headroom clearance.'),
          cons('c-storage', 'preference', 'storageLoadLb', 'Stored contents allowance', 100, 'lb', undefined, 'user'),
        ],
        notes: 'The lid opens up and back. Move the box away from walls or lower the opening angle if the clearance check turns red. Switch to lift-off lid or casters to compare tradeoffs.',
      }),
  },
  {
    id: 'deck.framed',
    name: 'Attached vs freestanding deck concept',
    category: 'shed',
    icon: 'deckbox',
    tagline: 'Same footprint · separate support concepts · approval held',
    description: 'Editable single-level deck geometry and wood stock comparison. Switch Support concept to compare house ledger versus independent beams; never a permit or fabrication packet.',
    build: () => draft({
      name: 'Deck support comparison — Tennessee scenario',
      category: 'shed', blueprintId: 'deck.framed',
      description: 'Compare the same finished footprint and site with attached ledger vs independent beams. No approved loads, connections, foundation, stairs or guards modeled.',
      space: { width:240, depth:240, height:132, label:'Illustrative deck site — not measured' },
      design: { nodes:[node('deck.framed','Framed deck',{support:'freestanding'},{x:120,z:144})] },
      site: { state:'Tennessee', municipality:'',county:'',jurisdictionResolved:false,notes:'Illustrative project. Confirm applicable local authority and adopted code before construction.' },
      unknowns: [...COMMON_UNKNOWNS(),
        unknown('deck-site','Actual site and dwelling construction','Ground conditions, wall substrate, drainage and adopted local requirements control attachment and foundation options.','Obtain site and local jurisdiction information.'),
        unknown('deck-loads','Approved load and connector schedule','No actual species/grade, load values, connector SKUs, fastener combinations or uplift/lateral design have been selected.','Obtain site-specific qualified design and manufacturer instructions before purchase.'),
        unknown('deck-foundation','Footings, stairs, guards and access','The modeled wood skeleton does not include these essential systems.','Design and include these in the final approved construction and quantity packet.')],
      notes:'Use the structured component editor to change support mode, width, height, full-width board count, gap, joist spacing and post count. Compare resulting model, quantities and unresolved connection positions; no actual connector or footing approval.'
    }),
  },
  {
    id: 'shed.gable',
    name: 'Detached gable storage shed',
    category: 'shed',
    icon: 'warehouse',
    featured: true,
    tagline: 'TN scenario • no-rip hard rule • candidate search',
    description:
      'The primary system test: detached wood-frame storage shed for a Tennessee scenario. The bounded solver searches footprints, wall heights and framed/slab floor options; hard constraints reject violations before three ranked objectives are reported. Defaults encode a hard no-rip sheet-goods rule, a soft preference for zero sheet cuts, and only the tools in the prompt.',
    build: () => {
      const W = 96;
      const D = 96;
      return draft({
        name: 'Detached storage shed — Tennessee scenario',
        category: 'shed',
        blueprintId: 'shed.gable',
        description: 'Main acceptance case: detached storage shed planned for a Tennessee scenario with materials from Lowe\'s. Local jurisdiction, site loads and review remain unresolved.',
        space: { width: 240, depth: 240, height: 144, label: 'Available level pad — 20 x 20 ft (scenario)' },
        ergonomics: defaultErgonomics({ workZoneDepthIn: 36 }),
        loads: defaultLoads({ roofLiveLoadPsf: 20, floorLiveLoadPsf: 40, topLoadLb: 200, shelfLoadLb: 75, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 1800, trimAllowanceIn: 0.25, contingencyPct: 10, taxRatePct: 0, store: "Lowe's — set your local store" }),
        tools: { owned: [...SHED_PROMPT_TOOL_IDS], notes: 'Prompt: small circular saw, can crosscut 2x4s, no table saw, no ripping sheet goods.' },
        design: { nodes: [node('shed.gable', 'Storage Shed', { width: W, depth: D, wallHeight: 96, pitch: 3, floorSystem: 'framed', roofOverhangEnd: 0 }, { x: 120, z: 192 })] },
        shed: defaultShedConstraints({ noRips: true, sheetCutPolicy: 'prefer-zero' }),
        site: { state: 'Tennessee', municipality: '', county: '', jurisdictionResolved: false, notes: 'State inferred from prompt; municipality/county must not be inferred.' },
        constraints: [
          cons('c-norips', 'hard', 'noRips', 'Never rip sheet goods', true, undefined, 'No table saw and no ripping sheet goods. A 96 in cut that narrows a panel is still a rip.', 'prompt'),
          cons('c-zerocuts', 'preference', 'sheetCutPolicy', 'Prefer every 4x8 sheet left completely intact', 'prefer-zero', undefined, 'Ideally zero sheet cuts; crosscuts, diagonals, opening cutouts and rips are counted separately.', 'prompt'),
          cons('c-store', 'preference', 'store', 'Shop at local Lowe\'s', "Lowe's", undefined, 'Prices/stock are sample estimates until confirmed at the selected store.', 'prompt'),
          cons('c-code', 'hard', 'codeReview', 'Design for code compliance and structural review', true, undefined, 'A draft package for review — never a substitute for the local authority or a qualified engineer.', 'prompt'),
          cons('c-tools', 'hard', 'ownedTools', 'Owned tools: small circular saw, crosscut 2x4s', SHED_PROMPT_TOOL_IDS.join(','), undefined, 'No table saw; no sheet rips. Other tools are flagged as acquire/borrow/rent.', 'prompt'),
          cons('c-minsize', 'preference', 'minFloorAreaSqFt', 'Minimum usable floor area', 64, 'sq ft', 'Scenario assumption so cost minimization cannot choose a useless tiny shed.', 'scenario'),
          cons('c-door', 'hard', 'doorClear', 'Usable door at least 32 in clear', 32, 'in', 'Scenario assumption; confirm final door product and rough opening.', 'scenario'),
        ],
        assumptions: [
          assumption('scenario-jurisdiction', 'Jurisdiction for this test', 'Tennessee statewide 2018 IRC context; no city/county assumed', 'The prompt says Tennessee. State code adoption can be cited, but permit exemptions, amendments and site loads are local.'),
          assumption('scenario-pad', 'Available pad', 'Level 20 x 20 ft pad with 12 ft available height; door-side approach kept clear', 'Gives the solver room to compare 8x8 through 12x16-ish footprints and keeps door/lid clearances inside the workspace.'),
          assumption('scenario-area', 'Search area bounds', '64 sq ft minimum, 200 sq ft maximum footprint', 'Common IRC R105.2 accessory-structure exemption threshold is used only as a labeled scenario bound; it is not a permit determination.'),
          assumption('scenario-structure', 'Loads and roof', '20 psf roof live load, 40 psf floor live load, 10 psf roof dead allowance, 12 psf floor dead, 3:12 gable roof, 16 in o.c. framing, wall heights 96 or 108 in', 'Conservative planning values for a draft review. Site-specific wind, snow, seismic, uplift and connections remain unresolved.'),
          assumption('scenario-tools', 'Tools available', 'Circular saw (crosscut capability), drill/driver, tape measure and square', 'From prompt: small circular saw, can crosscut 2x4s, no table saw. Other tools are reported as needed.'),
          assumption('scenario-sheathing', 'Sheathing product actual size', 'OSB sheathing nominal 4x8 modeled at actual 47-7/8 x 95-7/8 in; plywood deck at 48 x 96 in', 'LP OSB Sheathing published size is 47-7/8 x 95-7/8 in (sized for spacing). Actual thickness and panel rating of the purchased product must be confirmed.'),
          assumption('scenario-shopping', 'Shopping list', 'Sample catalog estimates, one store trip; tax rate 0% until changed; 10% contingency; local pickup', 'No store inventory or live pricing API is used; the list is editable and each line links to its source.'),
          ...COMMON_ASSUMPTIONS(),
        ],
        unknowns: [...SHED_UNKNOWNS(), ...COMMON_UNKNOWNS()],
        notes: 'Primary acceptance project. Paste the shed prompt into Conversation, then try follow-ups: "Make it two feet longer, retain the no-rip rule and show only what changed." and "Ban every sheet cut, including door cutouts."',
      });
    },
  },
  {
    id: 'masonry.icf',
    name: 'ICF modular wall and corner (planning only)',
    category: 'shed',
    icon: 'warehouse',
    tagline: 'Foam + concrete-core geometry • editable courses • opening',
    description: 'Model straight or L-shaped form reservations and geometric core quantity. No structural design or approved site cuts.',
    build: () => draft({
      name: 'ICF modular wall and corner (planning only)',
      category: 'shed',
      blueprintId: 'masonry.icf',
      description: 'Planning quantities of individual straight/corner form envelopes, separated EPS panels and concrete-core volumes. Cuts, buck, reinforcement, form bracing and waterproofing unresolved.',
      space: { width: 480, depth: 480, height: 208, label: 'Synthetic ICF planning area' },
      design: { nodes: [node('masonry.icf', 'Modular ICF wall', {}, { x: 240, z: 240 })] },
      notes: 'Planning hold only — no approved construction or pour.',
    }),
  },
  {
    id: 'masonry.cmu',
    name: 'CMU modular wall and corner (planning only)',
    category: 'shed',
    icon: 'warehouse',
    tagline: 'Actual full/half unit size • editable courses • opening',
    description: 'Plan a straight or L-shaped masonry wall using documented nominal module and actual block dimensions. Unit counts only, not a structural design.',
    build: () => draft({
      name: 'CMU modular wall and corner (planning only)',
      category: 'shed',
      blueprintId: 'masonry.cmu',
      description: 'Course and opening planning with hollow-unit outer envelopes. Lintel, corner/end selection, grout, reinforcement, mortar, foundation and waterproofing are unresolved.',
      space: { width: 480, depth: 480, height: 208, label: 'Synthetic masonry planning area' },
      design: { nodes: [node('masonry.cmu', 'Modular CMU wall', {}, { x: 240, z: 240 })] },
      notes: 'Planning hold only — no approved construction steps or load calculations.',
    }),
  },
  {
    id: 'table.simple',
    name: 'Glue-up table / desk',
    category: 'furniture',
    icon: 'table',
    tagline: '48 x 28 x 30 in • 1x4 top • 2x2 legs',
    description: 'A simple glue-up table with 1x4 top boards, 2x2 legs and an apron frame. Depths in 3.5 in increments avoid ripping the last top board; otherwise the rip is flagged with its tool requirement.',
    build: () =>
      draft({
        name: 'Glue-up table / desk',
        category: 'furniture',
        blueprintId: 'table.simple',
        description: 'Reusable table base for furniture projects; can be saved to the library and placed in larger residential designs.',
        space: { width: 120, depth: 96, height: 96, label: 'Dining / office bay — 10 x 8 ft' },
        loads: defaultLoads({ topLoadLb: 100, shelfLoadLb: 40, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 400 }),
        design: { nodes: [node('table.simple', 'Glue-up Table', {}, { x: 60, z: 78 })] },
        notes: 'The top uses 1x4 boards. Keep depth at a multiple of 3.5 in (28, 31.5, 35 in) to avoid a rip. Lengthening beyond roughly 52 in will flag the 3/4 in top deflection.',
      }),
  },
  {
    id: 'shelving.unit',
    name: 'Shelving unit / bookcase rack',
    category: 'shelving',
    icon: 'shelves',
    tagline: '48 x 18 x 72 in • 5 shelf levels • anti-tip',
    description: 'A tall plywood shelving unit with five levels, recessed toe kick, adjustable shelves and wall anti-tip anchoring. Optimizes each shelf against the intended load and is reusable in garages, sheds and homes.',
    build: () =>
      draft({
        name: 'Shelving unit / bookcase rack',
        category: 'shelving',
        blueprintId: 'shelving.unit',
        description: 'Reusable storage tower; save it to the library and insert it into a garage, shed or residential design.',
        space: { width: 120, depth: 96, height: 108, label: 'Wall bay — 10 x 8 ft' },
        loads: defaultLoads({ shelfLoadLb: 75, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 500 }),
        design: { nodes: [node('shelving.unit', 'Shelving Unit', {}, { x: 60, z: 85 })] },
        constraints: [cons('c-antitip', 'hard', 'wallAnchor', 'Anchor tall shelving to wall', true, undefined, 'Tall/deep shelving must be restrained against tip-over.')],
        notes: 'Disable wall anchoring to see the tip-over rule fire. Add removable bins per shelf for a tote rack.',
      }),
  },
  {
    id: 'cabinet.base',
    name: 'Base cabinet with countertop',
    category: 'cabinetry',
    icon: 'cabinet',
    tagline: '30 x 24 in • drawer over door • 36 in top',
    description: 'A frameless base cabinet with a drawer bank, door bay, adjustable shelf, toe kick, side-by-side joined carcases and a 1-1/2 in countertop. Reusable as a workshop, garage or kitchen module.',
    build: () =>
      draft({
        name: 'Base cabinet with countertop',
        category: 'cabinetry',
        blueprintId: 'cabinet.base',
        description: 'Reusable base cabinet module; save and insert into larger designs.',
        space: { width: 120, depth: 96, height: 108, label: 'Cabinet run bay — 10 x 8 ft' },
        loads: defaultLoads({ topLoadLb: 250, shelfLoadLb: 75, drawerLoadLb: 30, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 550 }),
        design: { nodes: [node('cabinet.modular', 'Base Cabinet', {}, { x: 60, z: 82 })] },
        notes: 'Set the overlay "counter height" check to compare against your ergonomic task preference. Door swing, access and shelf deflection are checked.',
      }),
  },
  {
    id: 'cabinet.wall',
    name: 'Wall cabinet with cleats',
    category: 'cabinetry',
    icon: 'cabinet',
    tagline: '36 x 12 x 30 in • two doors • wall anchored',
    description: 'A wall cabinet with two door bays, adjustable shelves, hanging cleats and a wall-fastener capacity check. Placement Y sets the bottom height (54 in default).',
    build: () =>
      draft({
        name: 'Wall cabinet with cleats',
        category: 'cabinetry',
        blueprintId: 'cabinet.wall',
        description: 'Reusable wall cabinet module; must be anchored to studs/blocking.',
        space: { width: 120, depth: 96, height: 108, label: 'Wall bay — 10 x 8 ft' },
        loads: defaultLoads({ shelfLoadLb: 50, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 500 }),
        design: { nodes: [node('cabinet.modular', 'Wall Cabinet', { mount: 'wall', width: 36, depth: 12, height: 30, bayLayout: 'CC', doorsPerBay: '2', drawersPerBank: 2, shelvesPerDoorBay: 1, toeKickHeight: 0, countertop: false, wallAnchor: true }, { x: 60, y: 54, z: 90 })] },
        constraints: [cons('c-wall', 'hard', 'wallAnchor', 'Anchor wall cabinet to studs', true, undefined, 'Wall cabinets must be anchored to studs or approved blocking before loading.')],
        notes: 'Turn off "Anchor wall cabinet to studs" to see the wall-mount and anti-tip checks fail. Changing mount type keeps placement Y unchanged, so adjust bottom height explicitly.',
      }),
  },
  {
    id: 'storage.bin-rack',
    name: 'Removable-bin storage rack',
    category: 'storage',
    icon: 'bins',
    tagline: '48 x 24 x 72 in • 4 levels x 3 bins • pull-out checks',
    description: 'A reusable shelving unit configured for removable storage bins on every usable shelf. Each bin gets a straight pull-out clearance check; tall-unit anti-tip anchoring and shelf deflection are enforced.',
    build: () => {
      const base = BLUEPRINTS.find((b) => b.id === 'shelving.unit')!.build();
      return {
        ...base,
        name: 'Removable-bin storage rack',
        category: 'storage',
        blueprintId: 'storage.bin-rack',
        description: 'Primary removable-container test: 4 shelf levels with 3 removable bins per level; each bin is checked for straight pull-out clearance.',
        space: { width: 132, depth: 110, height: 108, label: 'Storage bay — 11 x 9 ft' },
        preferences: defaultPreferences({ budget: 700 }),
        design: { nodes: [node('shelving.unit', 'Bin Storage Rack', { width: 48, depth: 24, height: 72, shelfCount: 4, binsPerShelf: 3, toeKickHeight: 4, wallAnchor: true, casterType: 'none' }, { x: 66, z: 96 })] },
        notes: 'Each bin motion is a separate clearance check. Pull-out envelopes also need clear space in front of the rack.',
      };
    },
  },
  {
    id: 'workshop.toolwall',
    name: 'French-cleat tool wall',
    category: 'workshop',
    icon: 'toolwall',
    tagline: '48 x 36 in • 5 cleat rows • wall capacity check',
    description: 'A wall-mounted plywood tool board with two wall cleats, five front French-cleat rows and a wall-fastener capacity check. Access clearance is checked in front.',
    build: () =>
      draft({
        name: 'French-cleat tool wall',
        category: 'workshop',
        blueprintId: 'workshop.toolwall',
        description: 'Workshop infrastructure module: hang it above a workbench or on a free wall; placement Y is the bottom height.',
        space: { width: 132, depth: 72, height: 108, label: 'Wall bay — 11 x 6 ft' },
        loads: defaultLoads({ wallLoadLb: 50, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 380 }),
        design: { nodes: [node('toolwall.cleat', 'Tool Wall', {}, { x: 66, y: 48, z: 70.875 })] },
        constraints: [cons('c-wall', 'hard', 'wallAnchor', 'Fasten wall cleats to studs', true, undefined, 'Tool wall must be anchored to wall studs or approved blocking.')],
        notes: 'Turn off "Fasten wall cleats to studs" to see the wall-mount check fail. Placement Y of 48 in puts the panel bottom at 48 in above the floor.',
      }),
  },
  {
    id: 'enclosure.electronics',
    name: 'Custom equipment enclosure',
    category: 'enclosures',
    icon: 'enclosure',
    tagline: '20 x 16 x 12 in • hinged door • removable tray',
    description: 'A small equipment enclosure with a hinged door, removable tray, passive vent cutouts and optional casters. Defaults to storage of a shut-down, cooled unit only; checks door swing, tray pull-out, tray load and casters.',
    build: () =>
      draft({
        name: 'Custom equipment enclosure',
        category: 'enclosures',
        blueprintId: 'enclosure.electronics',
        description: 'Reusable equipment enclosure for a cooled, shut-down unit. Switch closure to removable front or lift-off lid to compare access and clearance tradeoffs.',
        space: { width: 96, depth: 72, height: 96, label: 'Bench / floor bay — 8 x 6 ft' },
        ergonomics: defaultErgonomics({ workZoneDepthIn: 24 }),
        loads: defaultLoads({ enclosureEquipmentLb: 35, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 380 }),
        design: { nodes: [node('enclosure.electronics', 'Equipment Enclosure', {}, { x: 48, z: 62 })] },
        constraints: [cons('c-duty', 'hard', 'duty', 'Storage use only: shut-down, cooled equipment', true, undefined, 'No enclosed operation of generators, engines, heaters or other heat/emission sources without separate engineering and permitting.')],
        notes: 'Vents are layout allowances, not thermal analysis. For generator storage, keep the unit shut down and cooled; operating clearances and exhaust safety come from the manufacturer manual.',
      }),
  },
  {
    id: 'garage.rolling-totes',
    name: 'Rolling workbench for six lidded totes',
    category: 'garage',
    icon: 'hammer',
    featured: true,
    tagline: '147 in wall • 36 in doorway • six 24×18×15 totes • 4.5 in casters',
    description:
      'Recurring garage journey (synthetic fixture dimensions clearly labeled): rolling modular workbench on owned 4.5 in casters, replaceable hardboard top, clamp overhang, one deep drawer and a 3-across x 2-high tote bay. Starts at the requested ~36 in height where the totes will NOT fit; raise the height or use an adjacent module. Parked car and wall obstruction are existing objects; doorway transport is checked separately from destination fit.',
    build: () => {
      const obj = (name: string, category: string, width: number, depth: number, height: number, x: number, z: number, clearance: ExistingObject['clearance'], notes: string): ExistingObject => ({
        id: newId('obj'), name, category, width, depth, height, x, z, y: 0, rotY: 0, clearance, notes,
      });
      return draft({
        name: 'Rolling workbench for six lidded totes',
        category: 'garage',
        blueprintId: 'garage.rolling-totes',
        description: 'Garage journey fixture: 147 in wall run, 36 in doorway, six lidded totes 24 x 18 x 15 in (3 across x 2 high), 4.5 in owned casters, replaceable 1-1/2 in top, clamp overhang, one drawer, parked-car envelope and wall obstruction. Synthetic dimensions are assumptions until measured.',
        space: { width: 180, depth: 180, height: 108, label: 'Garage bay fixture — 180 x 180 in (synthetic)' },
        ergonomics: defaultErgonomics({ userHeightIn: 70, primaryTask: 'general', workZoneDepthIn: 30 }),
        loads: defaultLoads({ topLoadLb: 240, shelfLoadLb: 75, drawerLoadLb: 30, storageLoadLb: 80, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 900, store: "Lowe's — set your local store" }),
        tools: { owned: [...DEFAULT_TOOL_IDS] },
        transport: { doorwayWidthIn: 36, doorwayHeightIn: 80, maxLiftLb: 50, notes: '36 in doorway from prompt. Turning space at the doorway and along the route is unknown — measure before rolling the assembled bench.' },
        design: {
          nodes: [
            node(
              'workbench.modular',
              'Rolling Tote Workbench',
              {
                width: 96,
                depth: 26,
                height: 36.5,
                frontOverhang: 1.5,
                sideOverhang: 0.75,
                bayLayout: 'TD',
                drawersPerBank: 1,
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
                includeLowerShelf: false,
                replaceableTop: true,
                casterType: '4.5in-owned',
                toteRows: 2,
                totesPerBay: 3,
                toteWidth: 24,
                toteDepth: 18,
                toteHeight: 15,
                toteHandleAllowance: 3,
              },
              { x: 164, z: 75, rotY: 90 },
            ),
          ],
        },
        existingObjects: [
          obj('Parked car (adjustable envelope)', 'Vehicle', 70, 150, 57, 80, 90, { front: 0, back: 0, left: 0, right: 0, top: 0 }, 'SYNTHETIC fixture envelope — measure your actual car and adjust X/Z/size/rotation. Must remain adjustably parked while the bench stays usable.'),
          obj('Wall obstruction (shelf / post)', 'Structure', 20, 12, 40, 14, 162, { front: 12, back: 0, left: 0, right: 0, top: 0 }, 'SYNTHETIC wall obstruction occupying part of the 147 in garage wall run.'),
        ],
        constraints: [
          cons('c-wall', 'hard', 'wallRunIn', 'Garage wall run available', 147, 'in', 'Synthetic prompt measurement; the 96 in bench fits with room to spare.', 'prompt'),
          cons('c-door', 'hard', 'doorway', 'Doorway into shop', '36 x 80', 'in', 'Transport through the opening is checked separately from fit at the destination.', 'prompt'),
          cons('c-totes', 'hard', 'toteFixture', 'Six lidded totes (3 across x 2 high)', '24 x 18 x 15 in each', undefined, 'Synthetic fixture dimensions include lid lips; handles need 3 in grip clearance. Totes must not be shrunk silently.', 'scenario'),
          cons('c-height', 'preference', 'topHeight', 'Preferred work surface height', 36, 'in', 'Prompt says about 36 in; initial design uses 36.5 in. Verified conflict: 2 rows of 15 in totes cannot fit below it. Keep or change explicitly.', 'prompt'),
          cons('c-casters', 'preference', 'casters', '4-1/2 in installed casters already owned', 4.5, 'in', 'Synthetic fixture: 350 lb/caster, 4.5 in mounting height; no purchase needed.', 'scenario'),
          cons('c-top', 'preference', 'replaceableTop', 'Replaceable 1-1/2 in top', '2 x 3/4 in plywood + 1/8 in hardboard wear surface', undefined, 'Hardboard layer is screw-fastened for replacement; usable for clamping along the 1-1/2 in front overhang.', 'prompt'),
          cons('c-car', 'preference', 'parkedCar', 'Keep bench usable with car parked', true, undefined, 'Car is an existing-object envelope; access and tote pull-out zones are checked against it.', 'prompt'),
        ],
        assumptions: [
          assumption('fixture-wall', 'Garage wall run', '147 in available wall (synthetic fixture)', 'The prompt provides no room plan; wall run and wall obstruction are synthetic so layout/collision checks can run.'),
          assumption('fixture-totes', 'Tote dimensions', 'Six lidded totes, each 24 W x 18 D x 15 H in incl. lid lips, 3 across x 2 high, 3 in hand-grip clearance in front', 'Explicit synthetic fixture from the journey. They are storage containers the user already owns, not purchases; the app refuses to shrink them to fit.'),
          assumption('fixture-car', 'Parked car envelope', '70 W x 150 L x 57 H in, adjustable existing object placed at x=80, z=90', 'Synthetic parked-car envelope. Adjust it in Objects to match the actual vehicle; no clearance is assumed for doors opening unless you add it.'),
          assumption('fixture-casters', 'Owned casters', '4.5 in installed height, 350 lb each (set already owned, $0)', 'Synthetic fixture item in shop inventory so it is not purchased. Confirm capacity/mounting height on your actual casters.'),
          assumption('fixture-topload', 'Intended worktop load', '240 lb design load for the 96 in bench (estimated L/300 capacity about 252 lb with the 1.5 in structural top over a 91.5 in clear span)', 'Synthetic load assumption. A 300 lb centre load on this span would deflect about 0.36 in (L/252) and fail L/300; add a centre support or a thicker top if 300 lb is required.'),
          assumption('fixture-doorway', 'Doorway', '36 W x 80 H in doorway between garage and shop', 'From the prompt. Turning space and route are unknown; the transport check is a straight-assembly envelope check only.'),
          ...COMMON_ASSUMPTIONS(),
        ],
        unknowns: [
          unknown('turning-space', 'Turning space at the doorway and along the route', 'The assembled rolling bench passes the 36 x 80 in opening on paper, but you may not be able to turn it in the shop or aisle.', 'Measure doorway approach, corridor width and turning radius, or plan to carry modular bays/top through and assemble in place with a second person.'),
          unknown('real-room', 'Actual garage layout, floor slope and obstructions', 'Synthetic room, car and wall obstruction are used for the journey; real placement may differ.', 'Measure the garage, car envelope, door swing, outlet/heater locations and floor slope, then edit the space and existing objects.'),
          unknown('tote-handles', 'Exact tote handle/lid geometry and loaded weight', 'The 3 in grip allowance and 5 lb empty shell weight are planning assumptions; loaded totes add weight and hand space may differ.', 'Measure your totes and loaded weight; adjust tote dimensions and drawer/tote loads.'),
          ...COMMON_UNKNOWNS(),
        ],
        notes: 'Recurring garage journey fixture. At the initial 36.5 in height the 3-across x 2-high tote bay fails explicitly (requires 31.25 in clear interior height vs 25.875 in available with 4.5 in casters and no lower shelf). Do not shrink the totes. Try: "Leave the top height alone, use the taller casters I already own, and show what stops fitting." then set height to 42 or 43, "Move the drawer to the other end.", and "Set the left copy height to 43".',
      });
    },
  },
  {
    id: 'garage.workshop',
    name: 'Workshop garage starter',
    category: 'garage',
    icon: 'garage',
    tagline: '20 x 14 ft • bench + shelving + cabinet + tool wall',
    description: 'A larger garage layout already composing the modular workbench, shelving unit, base cabinet and tool wall. Insert saved reusable assemblies to extend it, or add existing objects such as a water heater or car to design around.',
    build: () =>
      draft({
        name: 'Workshop garage — starter layout',
        category: 'garage',
        blueprintId: 'garage.workshop',
        description: 'Composite workshop layout built from reusable modules. Add saved workbench/cabinet/shelving assemblies or existing objects.',
        space: { width: 240, depth: 168, height: 108, label: 'One-car garage bay — 20 x 14 ft' },
        loads: defaultLoads({ topLoadLb: 300, shelfLoadLb: 75, drawerLoadLb: 30, storageLoadLb: 80, maxBearingPsf: 150 }),
        preferences: defaultPreferences({ budget: 2200 }),
        design: {
          nodes: [
            node('workbench.modular', 'Workbench', { width: 72, depth: 24, height: 36.5, bayLayout: 'DOC' }, { x: 96, z: 156 }),
            node('cabinet.modular', 'Base Cabinet', { width: 30, depth: 24, height: 30.5, bayLayout: 'DC' }, { x: 30, z: 156 }),
            node('shelving.unit', 'Shelving Unit', {}, { x: 210, z: 159 }),
            node('toolwall.cleat', 'Tool Wall', {}, { x: 96, y: 48, z: 166.875 }),
          ],
        },
        notes: 'Spaces are intentionally tight against the back wall so clearance envelopes are meaningful. Insert a saved assembly (for example a copy of the workbench) and move it to the left wall, or add a vehicle as an existing object.',
      }),
  },
  {
    id: 'garage.blank',
    name: 'Empty garage space',
    category: 'garage',
    icon: 'garage',
    tagline: '20 x 14 ft blank bay • add components or saved assemblies',
    description: 'A clean 20 x 14 ft garage bay. Use "+ Add component" or "Insert assembly" to compose your own design from reusable workbench, cabinet, shelving, storage and tool-wall modules and design around existing objects.',
    build: () =>
      draft({
        name: 'Empty garage workshop',
        category: 'garage',
        blueprintId: 'garage.blank',
        description: 'Blank garage bay for composing reusable assemblies and designing around existing objects.',
        space: { width: 240, depth: 168, height: 108, label: 'Garage bay — 20 x 14 ft' },
        loads: defaultLoads({ storageLoadLb: 100 }),
        preferences: defaultPreferences({ budget: 2000 }),
        design: { nodes: [] },
        notes: 'Add a workbench, cabinet or shelving unit, or insert a saved assembly from the Reusable Library.',
      }),
  },
  {
    id: 'residential.room',
    name: 'Residential room / mudroom shell',
    category: 'residential',
    icon: 'home',
    tagline: '12 x 10 ft room • compose furniture & storage',
    description: 'A 12 x 10 ft room shell for residential fit-outs. Insert saved shelving, cabinets, desks or benches, add existing objects such as a water heater or window, and reuse the same clearance, stock and structural checks.',
    build: () =>
      draft({
        name: 'Residential room / mudroom',
        category: 'residential',
        blueprintId: 'residential.room',
        description: 'Blank residential room shell for composed furniture/storage designs.',
        space: { width: 144, depth: 120, height: 96, label: 'Residential room — 12 x 10 ft' },
        loads: defaultLoads({ shelfLoadLb: 60, topLoadLb: 150, storageLoadLb: 80, maxBearingPsf: 100 }),
        preferences: defaultPreferences({ budget: 1500 }),
        design: { nodes: [] },
        notes: 'Insert a saved shelving unit or base cabinet from the library. Optional concept families (decks, ICF structures, houses) are roadmap items, not implemented here.',
      }),
  },
  {
    id: 'custom.blank',
    name: 'Blank workspace',
    category: 'custom',
    icon: 'plus',
    tagline: 'Any footprint • any mix of components',
    description: 'An empty 12 x 10 ft workspace using the same general-purpose component engine. Every component, clearance rule, validator and stock allocator is available regardless of project category.',
    build: () =>
      draft({
        name: 'Custom workspace',
        category: 'custom',
        blueprintId: 'custom.blank',
        description: 'Blank workspace for any combination of modules.',
        space: { width: 144, depth: 120, height: 96, label: 'Available space — 12 x 10 ft' },
        loads: defaultLoads({}),
        preferences: defaultPreferences({ budget: 1000 }),
        design: { nodes: [] },
        notes: '',
      }),
  },
  {
    id: 'detail.floor-buildup',
    name: 'Doorway floor buildup — what-if finishes',
    category: 'residential',
    icon: 'layers',
    tagline: 'Layer math · fixed door interference · localized trim',
    description:
      'Synthetic dimensional exercise from the Round 2 brief. Base datum is fixed; structural subfloor 3/4 in, additional plywood 3/8 → 1/2 in, underlayment 1/8 → 1/4 in, carpet assumed 3/8 in. Finished floor total 1-5/8 → 1-7/8 in, door gap 3/16 in starts to interfere by 1/16 in. Preview stopping finish at the opening, trimming the door, unlocking the floor or using thinner layers. Carpet suitability remains UNRESOLVED and separate from the dimensional answer.',
    build: () => {
      const base = draft({
        name: 'Doorway floor buildup — what-if finishes',
        category: 'residential',
        blueprintId: 'detail.floor-buildup',
        description: 'Round 2 layered floor/finish buildup exercise (synthetic arithmetic fixture, not a construction detail).',
        space: { width: 144, depth: 120, height: 96, label: 'Interior room / doorway detail' },
        design: { nodes: [] },
        notes: 'Use the Build-up tab or Compare tab. Thickness edits, field measurements and catalog/store substitutions all recompute the total, door interference, exterior sheathing reference, quantities, prices, report and section drawing.',
      });
      base.buildUp = cloneBuildUp(DEFAULT_FLOOR_BUILDUP);
      base.shed = defaultShedConstraints({ noRips: false, sheetCutPolicy: 'allow', requireOwnedTools: false });
      base.assumptions = [
        ...base.assumptions,
        assumption('buildup-synthetic', 'Buildup layers', 'Synthetic arithmetic fixture: 3/4 subfloor + 3/8→1/2 plywood + 1/8→1/4 underlayment + 3/8 carpet; door gap 3/16 in; interior finish stops decision open', 'Independent arithmetic test from the brief; not a real product selection or site measurement.'),
        assumption('exterior-datum', 'Exterior sheathing reference', 'Exterior wall sheathing is referenced to unchanged framing, not the interior finished floor', 'Interior buildup must not blindly shorten exterior panels referenced to framing.'),
      ];
      base.unknowns = [
        ...base.unknowns,
        unknown('field-thickness', 'Actual installed thickness of each layer', 'Catalog nominal thickness can differ from the delivered product or compressed carpet thickness.', 'Measure each layer or enter the actual product thickness; field-measured values are flagged separately from catalog values.'),
        unknown('finish-suitability', 'Carpet/underlayment suitability for the room and moisture conditions', 'Thickness math does not prove a finish is appropriate for a laundry, bath, exterior or damp slab.', 'Confirm product-use restrictions, moisture/vapor conditions and underlayment requirements with the finish manufacturer.'),
        unknown('door-trim-limit', 'Door bottom trimming allowance or frame-raising feasibility', 'Trimming too much door or cutting a rated door can be unsafe or invalidate the product.', 'Check the door manufacturer label/allowance and hinge/header geometry before trimming.'),
      ];
      return base;
    },
  },
  {
    id: 'connection.joist-hanger',
    name: 'Floor joist hanger detail — LUS26Z (verified schedule example)',
    category: 'shed',
    icon: 'warehouse',
    tagline: '6 joists × 2 ends · DF/SP · SD screw schedule · exact fastener takeoff',
    description:
      'Traceable US connection example: twelve Simpson Strong-Tie LUS26Z ZMAX face-mount hangers on double 2x6 carrying members. Default uses the conservative ESR-3096 #9 SD9112/SD9212 schedule; the alternative compares the 10d nail schedule. 6 joists × 2 ends at 16 in o.c., 8 ft simple span, 40 psf live + 10 psf dead. Retail prices are listing snapshots, not live stock. All connection and demand checks are scope-limited, not a project engineering approval.',
    build: () => {
      const base = draft({
        name: 'Floor joist hanger detail — LUS26Z (verified schedule example)',
        category: 'shed',
        blueprintId: 'connection.joist-hanger',
        description: 'Traceable connection library example with exact retailer identities and independent demand/capacity checks.',
        space: { width: 144, depth: 120, height: 96, label: 'Framing bay reference (not a full floor model)' },
        design: { nodes: [] },
        loads: defaultLoads({ floorLiveLoadPsf: 40 }),
        preferences: defaultPreferences({ budget: 300, store: 'Home Depot — observed listing snapshot (not live)' }),
        notes: 'Connection demand is supplied for a simple one-way floor bay. Hanger product choice and schedule are evaluated separately from the demand; the nail and screw options are not equivalent. See Connections tab for the card and source register.',
      });
      base.connections = [{
        id: 'conn_lus26z_bay',
        name: 'Typical 2x6 floor joists to double 2x6 carrying member (12 hangers)',
        kind: 'joist-hanger',
        productKey: 'LUS26Z',
        schedulePreference: 'screws',
        members: {
          carried: { role: 'carried', nominal: '2x6', actualThicknessIn: 1.5, actualWidthIn: 5.5, species: 'DF', grade: 'joist grade — confirm', treated: false, moisture: 'unknown' },
          support: { role: 'support', nominal: '2x6', actualThicknessIn: 3.0, actualWidthIn: 5.5, species: 'DF', grade: 'double top/rim carrying member', plies: 2, treated: false, moisture: 'unknown' },
        },
        geometry: { spanIn: 96, spacingIn: 16, bearingIn: 1.75, installation: 'face-mount-to-header', carriedMemberEnds: 12 },
        demand: { floorLivePsf: 40, deadPsf: 10, source: 'Example bay: 40 psf floor live + 10 psf dead, 16 in tributary width, 8 ft simple span; confirm site loads and load path with a qualified designer' },
        environment: 'exterior-treated',
        supportConfig: 'double-ply',
        notes: '12 hanger count represents 6 joists × 2 ends. Demand is per hanger end reaction; verify actual joist reactions, species/grade and uplift path before construction.',
      }];
      base.assumptions = [
        ...base.assumptions,
        assumption('connection-scope', 'Connection library scope', 'Simple one-way floor reaction only; species DF/SP; double 2x6 carrying member; ordinary exterior/treated exposure; no uplift/wind/seismic/cross-grain check', 'The library verifies only the listed schedule inputs; unlisted load cases and site conditions remain unresolved.'),
        assumption('retail-snapshot', 'Retail listing prices', 'Prices are observed listing snapshots retrieved 2026-12-27, not checkout quotes; stock not queried', 'LUS26Z, SD9112R100 and SD9212R100-R identities were matched at Home Depot via listing snippets; local store availability is unknown.'),
      ];
      base.unknowns = [
        ...base.unknowns,
        unknown('connection-uplift', 'Uplift / lateral / continuous load path demand', 'A gravity-only hanger check does not establish wind uplift, seismic or lateral connector requirements.', 'Obtain site design criteria and a qualified connection schedule for the full load path.'),
        unknown('connection-species', 'Actual species/grade and moisture condition of the framing', 'Tabulated hanger loads are species-group specific; SPF/HF screw values were not conservatively resolved here.', 'Verify lumber stamps/species and design moisture condition; use DF/SP or obtain an engineer-approved schedule.'),
        unknown('store-stock', 'Exact local retailer price and stock for the hanger and fasteners', 'Listing snapshots differ and local stock is not live.', 'Confirm at the store or website before travel; package rounding may change with pack size.'),
      ];
      return base;
    },
  },
];

export const CATEGORIES: CategoryDef[] = [
  { id: 'workbench', name: 'Workbenches', icon: 'hammer', blurb: 'Modular benches with integrated storage and ergonomic checks.', blueprintIds: ['workbench.modular'] },
  { id: 'planter', name: 'Planters & Garden', icon: 'flower', blurb: 'Slat planters, raised beds and wet-soil loads.', blueprintIds: ['planter.box'] },
  { id: 'outdoor', name: 'Outdoor & Deck Boxes', icon: 'deckbox', blurb: 'Deck boxes, storage benches and outdoor storage.', blueprintIds: ['deckbox.outdoor', 'planter.box'] },
  { id: 'shed', name: 'Sheds & Structures', icon: 'warehouse', blurb: 'Candidate search for sheds and small structures.', blueprintIds: ['shed.gable', 'connection.joist-hanger', 'masonry.cmu', 'masonry.icf'] },
  { id: 'furniture', name: 'Furniture', icon: 'table', blurb: 'Tables, desks, shelving and case furniture.', blueprintIds: ['table.simple', 'shelving.unit', 'cabinet.base', 'workbench.modular'] },
  { id: 'cabinetry', name: 'Cabinetry', icon: 'cabinet', blurb: 'Base, wall and storage cabinets with doors, drawers and shelves.', blueprintIds: ['cabinet.base', 'cabinet.wall'] },
  { id: 'shelving', name: 'Shelving', icon: 'shelves', blurb: 'Shelving towers, racks and bookcases.', blueprintIds: ['shelving.unit', 'storage.bin-rack'] },
  { id: 'storage', name: 'Storage Systems', icon: 'bins', blurb: 'Removable bins, modular storage and organizers.', blueprintIds: ['storage.bin-rack', 'deckbox.outdoor', 'workbench.modular'] },
  { id: 'workshop', name: 'Workshop Infrastructure', icon: 'toolwall', blurb: 'Tool walls, benching and shop storage.', blueprintIds: ['workshop.toolwall', 'workbench.modular', 'storage.bin-rack'] },
  { id: 'enclosures', name: 'Equipment Enclosures', icon: 'enclosure', blurb: 'Vented enclosures for cooled, shut-down equipment.', blueprintIds: ['enclosure.electronics'] },
  { id: 'garage', name: 'Garages', icon: 'garage', blurb: 'Compose reusable assemblies into a garage bay.', blueprintIds: ['garage.rolling-totes', 'garage.workshop', 'garage.blank'] },
  { id: 'residential', name: 'Residential', icon: 'home', blurb: 'Room shells for composed residential fit-outs.', blueprintIds: ['residential.room', 'detail.floor-buildup', 'shelving.unit', 'cabinet.base'] },
  { id: 'custom', name: 'Custom / Blank', icon: 'plus', blurb: 'Any footprint, any supported component.', blueprintIds: ['custom.blank', 'garage.blank'] },
];

export function getBlueprint(id: string): BlueprintDefinition | undefined {
  return BLUEPRINTS.find((b) => b.id === id);
}

export function getCategory(id: string): CategoryDef | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function categoryName(id: string): string {
  return getCategory(id)?.name ?? id;
}

/** Create a fresh, versioned project from a blueprint. */
export function createEmptyProject(opts: { name?: string; now?: string } = {}): Project {
  const base = createProjectFromBlueprint({ blueprintId: 'table.simple', name: opts.name?.trim() || 'New design', now: opts.now });
  base.design = { nodes: [] };
  base.blueprintId = 'empty';
  base.category = 'custom';
  base.space = { width: 240, depth: 240, height: 120, label: 'Working area' };
  base.existingObjects = [];
  base.constraints = [];
  base.assumptions = [];
  base.unknowns = [];
  base.connections = [];
  base.buildUp = undefined;
  base.notes = 'Empty project - compose validated primitives through typed operations.';
  base.lastChangeSummary = ['Created empty project'];
  return base;
}

export function createProjectFromBlueprint(opts: { id?: string; blueprintId: string; name?: string; now?: string; category?: string }): Project {
  const bp = getBlueprint(opts.blueprintId);
  if (!bp) throw new Error(`Unknown blueprint "${opts.blueprintId}"`);
  const d = bp.build();
  const now = opts.now ?? new Date().toISOString();
  return {
    id: opts.id ?? newId('proj'),
    schemaVersion: 2,
    name: opts.name?.trim() || d.name,
    description: d.description,
    category: opts.category ?? d.category,
    blueprintId: d.blueprintId,
    createdAt: now,
    updatedAt: now,
    revisionNumber: 1,
    locked: false,
    space: d.space,
    ergonomics: d.ergonomics,
    loads: d.loads,
    preferences: d.preferences,
    design: d.design,
    existingObjects: d.existingObjects,
    site: d.site,
    tools: d.tools,
    transport: d.transport ?? { doorwayWidthIn: 36, doorwayHeightIn: 80, maxLiftLb: 50, notes: '' },
    shed: d.shed,
    constraints: d.constraints,
    assumptions: d.assumptions,
    unknowns: d.unknowns,
    notes: d.notes,
    buildUp: d.buildUp,
    connections: d.connections,
    materialOverrides: d.materialOverrides,
    progress: { completedSteps: [], shopping: {} },
    lastChangeSummary: ['Created from blueprint'],
  };
}
