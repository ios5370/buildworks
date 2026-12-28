/**
 * BuildWorks domain model.
 *
 * Units convention (the single authoritative model):
 *   length  -> inches (exact floating point, never rounded before fit checks)
 *   mass    -> pounds (lb)
 *   force   -> lbf
 *   angles  -> degrees for authored values, radians for math helpers
 *   money   -> USD
 *
 * Nominal lumber sizes are separated from actual (surfaced) dimensions in the catalog.
 * Panels track nominal and actual width/length so undersized panels are caught.
 */

import type { RoofModel } from './roofGeometry';

export type ID = string;
export type Vec3 = [number, number, number]; // [x, y, z]
export type Severity = 'error' | 'warning' | 'info' | 'pass';
export type IssueCategory =
  | 'geometry'
  | 'clearance'
  | 'structural'
  | 'ergonomic'
  | 'safety'
  | 'inventory'
  | 'shopping'
  | 'code'
  | 'tools'
  | 'constraint'
  | 'assembly'
  | 'envelope';

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export interface Placement {
  x: number; // centre x from room left/back-left origin
  y: number; // base elevation above floor
  z: number; // centre z from room back-left origin (z increases toward back wall)
  rotY: number; // degrees, positive rotates local +X toward world -Z (Three.js convention)
}

export interface AssemblySnapshot {
  sourceProjectId: string;
  sourceProjectName: string;
  sourceCategory: string;
  nodes: DesignNode[];
  notes?: string;
}

export interface DesignNode {
  id: ID;
  kind: 'component' | 'assembly';
  /** component type id, or the library item id for assembly nodes */
  type: string;
  name: string;
  placement: Placement;
  params: Record<string, unknown>;
  /** self-contained reusable assembly snapshot (assemblies only) */
  assembly?: AssemblySnapshot;
}

export interface Space {
  width: number;
  depth: number;
  height: number;
  label?: string;
}

export interface Ergonomics {
  userHeightIn: number;
  primaryTask: 'precision' | 'general' | 'heavy' | 'seated' | 'gardening';
  workZoneDepthIn: number;
  dominantHand: 'left' | 'right';
}

export interface Loads {
  topLoadLb: number;
  shelfLoadLb: number;
  drawerLoadLb: number;
  storageLoadLb: number;
  enclosureEquipmentLb: number;
  wallLoadLb: number;
  roofLiveLoadPsf: number;
  floorLiveLoadPsf: number;
  maxBearingPsf: number;
}

export interface Preferences {
  currency: 'USD';
  budget: number;
  kerfIn: number;
  trimAllowanceIn: number;
  useInventory: boolean;
  contingencyPct: number;
  taxRatePct: number;
  store: string;
  units: 'imperial' | 'metric';
  /** substitutions: requested catalog itemKey -> chosen alternative catalog itemKey */
  substitutes: Record<string, string>;
}

export interface ClearanceSpec {
  front: number;
  back: number;
  left: number;
  right: number;
  top: number;
}

export interface ExistingObject {
  id: ID;
  name: string;
  category: string;
  productUrl?: string;
  width: number;
  depth: number;
  height: number;
  x: number;
  z: number;
  y: number;
  rotY: number;
  clearance: ClearanceSpec;
  notes?: string;
  color?: string;
  /** Round 2.2: reference objects/figures never become physical construction collisions or purchases; they still occupy space and block access/motion. */
  referenceOnly?: boolean;
  /** already owned / planning reference (never purchased automatically) */
  owned?: boolean;
  /** provenance/confidence of the dimensions: verified product, typical, measured by user, or custom */
  dimensionConfidence?: 'verified' | 'typical' | 'measured' | 'custom';
  source?: string;
  version?: string;
  /** extra preset metadata (material profile/length, figure pose/eye height etc.) */
  meta?: Record<string, string | number | boolean>;
}

export interface SiteInfo {
  state: string;
  municipality: string;
  county: string;
  jurisdictionResolved: boolean;
  notes?: string;
}

/** A constraint is explicit, preserved across revisions, and editable. */
export interface ConstraintItem {
  id: ID;
  kind: 'hard' | 'preference';
  key: string;
  label: string;
  value: unknown;
  unit?: string;
  source: 'user' | 'prompt' | 'scenario' | 'system';
  note?: string;
}

export interface AssumptionItem {
  id: ID;
  key: string;
  label: string;
  value: string;
  reason: string;
}

export interface UnknownItem {
  id: ID;
  key: string;
  label: string;
  whyItMatters: string;
  resolution: string;
  resolved?: boolean;
}

export interface ToolProfile {
  owned: string[]; // tool ids from TOOL_CATALOG
  notes?: string;
}

export interface ShedDesignConstraints {
  /** hard: reject candidates needing any sheet rip */
  noRips: boolean;
  /** 'allow' | 'prefer-zero' | 'hard-zero' */
  sheetCutPolicy: 'allow' | 'prefer-zero' | 'hard-zero';
  /** hard: reject if any cut needs table saw / track saw not owned */
  requireOwnedTools: boolean;
  minFloorAreaSqFt: number;
  maxFloorAreaSqFt: number;
  minDoorWidthIn: number;
  minDoorHeightIn: number;
  maxWidthIn: number;
  maxDepthIn: number;
  maxHeightIn: number;
  roofStyles: Array<'gable' | 'shed'>;
  wallHeightsIn: number[];
  footprints: Array<{ width: number; depth: number }>;
  allowSupplierCuts: boolean;
  /** maximum number of rip parts that may be explicitly outsourced to the store panel saw */
  maxSupplierCuts: number;
  /** optional: explicitly accept a relaxation of a constraint (recorded) */
  acceptedRelaxations: string[];
}

export interface ShoppingProgress {
  owned?: boolean;
  /** explicitly owned quantity in sellable units; reduces the quantity to buy when set */
  ownedQty?: number;
  packed?: boolean;
  substituted?: boolean;
  unavailable?: boolean;
  note?: string;
}

export interface ProjectProgress {
  completedSteps: ID[];
  shopping: Record<string, ShoppingProgress>;
  /** idempotency fingerprints of offline tick files already reconciled */
  appliedTickImports?: string[];
}

export interface TransportConfig {
  doorwayWidthIn: number;
  doorwayHeightIn: number;
  maxLiftLb?: number;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Round 2: finish / floor buildup, opening clearance, connections
// ---------------------------------------------------------------------------

export interface FloorBuildUpLayer {
  id: ID;
  name: string;
  material: string;
  thicknessIn: number;
  /** compressible finish layers (carpet/pad) do not provide structural support */
  compressible?: boolean;
  source: 'baseline' | 'catalog' | 'field' | 'assumed' | 'store-substitution';
  productKey?: string;
  notes?: string;
  /** explicit evidence label, e.g. measured field thickness or catalog item */
  evidence?: string;
}


// ---------------------------------------------------------------------------
// Round 3: building envelope, water management, insulation and containment
// ---------------------------------------------------------------------------

export type EnvelopeSystem = 'wall' | 'roof' | 'floor' | 'container';
export type EnvelopeRole =
  | 'structure'
  | 'sheathing'
  | 'wrb'
  | 'drainage-plane'
  | 'air-barrier'
  | 'vapor-control'
  | 'insulation'
  | 'continuous-insulation'
  | 'cladding'
  | 'interior-finish'
  | 'roof-covering'
  | 'underlayment'
  | 'flashing'
  | 'vent-path'
  | 'capillary-break'
  | 'other';

export interface EnvelopeLayer {
  id: string;
  name: string;
  system: EnvelopeSystem;
  /** order from EXTERIOR (0) to INTERIOR (last) for wall/roof; floor is top (interior finish) to bottom (exterior/crawlspace) unless flip note says otherwise */
  material: string;
  thicknessIn: number;
  /** rated thermal resistance per inch, R-value per inch (0 for membranes/air barriers where no R is credited) */
  rPerIn: number;
  /** vapor permeability in perms; null/undefined = unknown (blocks verified drying/vapor claims) */
  perms?: number | null;
  role: EnvelopeRole;
  /** occupies the framing cavity: evaluated by area-weighted parallel path rather than series average */
  cavity?: boolean;
  /** layer is physically present. false represents a real removal (changes quantities/findings); UI hiding does NOT change this. */
  present: boolean;
  /** installed continuity/coverage of the intended area, percent (100 = fully continuous) */
  coveragePct?: number;
  /** framing fraction for cavity layers, e.g. 0.15 for 2x4 studs at 16 in o.c. */
  framingFraction?: number;
  /** optional catalog item + coverage for layers that have purchased material (drives shopping deltas) */
  purchaseKey?: string;
  coverageSqFt?: number;
  /** waste/lap factor applied to purchased coverage (e.g., 1.15 for laps/returns) */
  wasteFactor?: number;
  /** optional exterior/interior side marker for dew-point screening */
  side?: 'exterior' | 'interior';
  source: 'catalog' | 'field' | 'assumption' | 'research';
  notes?: string;
}

export type EnvelopeDefectCode =
  | 'reverse-lap'
  | 'blocked-drain'
  | 'missing-corner-insulation'
  | 'discontinuous-air-layer'
  | 'closed-vent-path'
  | 'missing-head-flashing'
  | 'blocked-weep'
  | 'missing-wrb'
  | 'exposed-end-grain';

export interface EnvelopeDefect {
  code: EnvelopeDefectCode;
  active: boolean;
  layerId?: string;
  note?: string;
}

export interface PlanterWaterConfig {
  mode: 'free-draining' | 'water-retaining' | 'self-watering';
  /** overflow elevation above planter floor (in) */
  overflowHeightIn?: number;
  /** reservoir depth below growing medium for self-watering (in) */
  reservoirDepthIn?: number;
  /** freeboard from rim to design water/soil surface (in) */
  freeboardIn?: number;
  /** true = impermeable liner; false = porous geotextile only */
  impermeableLiner?: boolean;
  overflowBlocked?: boolean;
  leakNearWood?: boolean;
}

// Round 4: geometry-derived physical envelope model (no preset defect switches required)
export interface PhysicalWall {
  id: string;
  name: string;
  /** wall plane runs along X (axis 'x') or Z (axis 'z'); local x = along wall, y = up */
  axis: 'x' | 'z';
  lengthIn: number;
  heightIn: number;
  /** origin of wall local (0,0) in world inches; local x runs +X or +Z, y runs +Y */
  origin: [number, number, number];
  /** drainage/weep band height at wall base (in) */
  weepBandHeightIn?: number;
  notes?: string;
}

export interface PhysicalOpening {
  id: string;
  wallId: string;
  label: string;
  kind: 'window' | 'door' | 'intentional-opening';
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
  /** window/door openings are intentional and excluded from net insulation/air-barrier area; any product/framing limits remain review items */
  intentional?: boolean;
  /** true when the window/door assembly is assumed sealed/air-barrier integrated; false leaves an explicit gap */
  sealed?: boolean;
}

export interface InsulationPiece {
  id: string;
  wallId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
  label?: string;
  thicknessIn?: number;
}

export interface DrainageObstruction {
  id: string;
  wallId: string;
  xIn: number;
  /** bottom elevation above wall base (default 0) */
  yIn?: number;
  widthIn: number;
  heightIn: number;
  kind: 'trim' | 'siding' | 'caulk' | 'debris' | 'other';
  note?: string;
}

export interface AirBarrierPenetration {
  id: string;
  wallId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
  label?: string;
  /** intentional sealed penetration (e.g., flashed service sleeve) does not create a gap */
  sealed?: boolean;
  note?: string;
}

export interface PhysicalLapCourse {
  id: string;
  system: 'roof' | 'wall';
  label: string;
  wallId?: string;
  lowerEdgeIn: number;
  upperEdgeIn: number;
  lapIn: number;
  requiredLapIn: number;
  /** how the upper course relates to the lower course: shedding laps require upper-over-lower; lower-over-upper is a reverse lap */
  order: 'upper-over-lower' | 'lower-over-upper';
}

export interface EavePassage {
  id: string;
  name: string;
  requiredOpenWidthIn: number;
  obstructions: Array<{ id: string; xIn: number; widthIn: number; note?: string }>;
}

export interface EnvelopePhysicalModel {
  walls: PhysicalWall[];
  openings?: PhysicalOpening[];
  insulationPieces?: InsulationPiece[];
  drainageObstructions?: DrainageObstruction[];
  airBarrierPenetrations?: AirBarrierPenetration[];
  laps?: PhysicalLapCourse[];
  eavePassages?: EavePassage[];
}

export interface PhysicalEnvelopeFinding {
  id: string;
  code: string;
  severity: Severity;
  wallId?: string;
  label: string;
  message: string;
  source: 'inferred' | 'measured' | 'user-reported' | 'scenario-only' | 'unsupported';
  measured?: Record<string, unknown>;
  overlayIds?: string[];
}

export interface PhysicalEnvelopeOverlay {
  id: string;
  kind: 'insulation-gap' | 'blocked-drain' | 'reverse-lap' | 'air-gap' | 'eave-pinch' | 'window-opening' | 'insulation-piece';
  label: string;
  center: [number, number, number];
  size: [number, number, number];
  color: string;
}

export interface PhysicalEnvelopeResult {
  present: boolean;
  walls: Array<{
    id: string; name: string; grossAreaSqIn: number; openingAreaSqIn: number; netAreaSqIn: number;
    installedAreaSqIn: number; missingAreaSqIn: number; coveragePct: number;
    gaps: Array<{ xIn: number; yIn: number; widthIn: number; heightIn: number; areaSqIn: number }>;
    blockedDrainWidthIn: number; blockedDrainAreaSqIn: number;
    unsealedAirAreaSqIn: number; airGaps: Array<{ xIn: number; yIn: number; widthIn: number; heightIn: number; areaSqIn: number; label: string }>;
    openings: Array<{ id: string; label: string; kind: string; areaSqIn: number; framingObligations: string[]; weatherObligations: string[]; status: 'review-required' | 'unsupported' }>;
  }>;
  findings: PhysicalEnvelopeFinding[];
  overlays: PhysicalEnvelopeOverlay[];
  eave: Array<{ id: string; name: string; requiredOpenWidthIn: number; blockedWidthIn: number; openWidthIn: number; blockedSegments: Array<{ startIn: number; endIn: number; note?: string }> }>;
  laps: Array<{ id: string; label: string; system: string; lapIn: number; requiredLapIn: number; order: string; status: 'pass' | 'reverse-lap' | 'lap-short' }>;
}

export interface EnvelopeConfig {
  /** how the structure is actually used; drives whether insulation/vapor control is appropriate */
  use: 'unconditioned-shed' | 'intermittent-workshop' | 'conditioned-workshop' | 'outdoor-box' | 'planter' | 'interior-bench' | 'custom';
  conditioned: boolean;
  climateZone?: string;
  interiorTempF?: number;
  exteriorTempF?: number;
  interiorRhPct?: number;
  exteriorRhPct?: number;
  /** roof/attic ventilation approach: 'unvented' requires explicit engineering review */
  roofVentilation?: 'vented-baffle' | 'attic-vented' | 'unvented';
  wallPressureTreatment?: 'drained-ventilated' | 'drained-not-ventilated' | 'none';
  /** visible preliminary assumptions offered when inputs are missing */
  assumptions: string[];
  layers: EnvelopeLayer[];
  defects: EnvelopeDefect[];
  /** Round 4: physical wall/insulation/drainage/lap/eave geometry; findings derive from this, not defect switches. */
  physical?: EnvelopePhysicalModel;
  planter?: PlanterWaterConfig;
  /** accessories/materials that must survive into the packet (waterproofing, flashing, WRB tape, vents) */
  requiredAccessories?: Array<{ key: string; qty: number; reason: string }>;
  notes?: string;
}

export interface EnvelopeLayerResult {
  layerId: string;
  name: string;
  system: EnvelopeSystem;
  role: EnvelopeRole;
  material: string;
  thicknessIn: number;
  rValue: number;
  perms: number | null;
  present: boolean;
  cavity: boolean;
  coveragePct: number;
  framingFraction?: number;
  purchaseKey?: string;
  quantity?: number;
  source: EnvelopeLayer['source'];
  notes: string[];
}

export interface EnvelopeSystemResult {
  system: 'wall' | 'roof' | 'floor';
  label: string;
  layers: EnvelopeLayerResult[];
  continuousR: number;
  centerOfCavityR: number; // clear-cavity series R (not directly comparable to whole assembly)
  framePathR: number;
  clearPathR: number;
  missingPathR: number;
  framingFraction: number;
  cavityCoverage: number;
  uClear: number;
  uFrame: number;
  uMissing: number;
  areaWeightedU: number;
  wholeAssemblyR: number;
  framingSharePct: number;
  condensingSurfaceTempF: number | null;
  interiorDewPointF: number | null;
  condensingRisk: 'likely' | 'possible' | 'unlikely' | 'unknown';
  vaporControlLayer?: string;
  vaporControlPerms?: number | null;
  dryingAssessment: string;
  thicknessIn: number;
  messages: string[];
  unsupported: string[];
}

export interface EnvelopeRouteStep {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'unresolved' | 'na';
  detail: string;
}

export interface EnvelopeWaterRoute {
  id: string;
  system: 'roof' | 'wall' | 'opening' | 'foundation' | 'vapor-air' | 'container';
  name: string;
  medium: 'bulk-water' | 'vapor' | 'air' | 'mixed';
  steps: EnvelopeRouteStep[];
  exit: string;
  status: 'pass' | 'warn' | 'fail' | 'unresolved';
  issueCodes: string[];
}

export interface PlanterWaterResult {
  applicable: boolean;
  componentName?: string;
  kind?: 'planter' | 'deck-box';
  mode: PlanterWaterConfig['mode'];
  grossVolumeCuFt: number;
  mediumVolumeCuFt: number;
  netReservoirGal: number;
  waterRetainedGal: number;
  wetMediaLb: number;
  gravelLb: number;
  waterLb: number;
  totalWetLb: number;
  structureWeightLb: number;
  totalLoadedLb: number;
  mediumDepthIn: number;
  reservoirDepthIn: number;
  overflowHeightIn: number;
  freeboardIn: number;
  topOfOverflowAboveFloorIn: number;
  wetZone: string;
  liner: string;
  drainageAreaSqIn: number;
  cloggedOverflowIssue: boolean;
  leakNearWoodIssue: boolean;
  compatibility: string;
  messages: string[];
  issues: Array<{ code: string; severity: Severity; title: string; message: string; detail?: Record<string, string | number | boolean | null> }>;
  basketDelta: Array<{ itemKey: string; qty: number; reason: string }>;
  comparisons: Array<{ mode: PlanterWaterConfig['mode']; label: string; netReservoirGal: number; totalWetLb: number; suitable: string; warnings: string }>;
}

export interface EnvelopeAnalysis {
  configured: boolean;
  use: EnvelopeConfig['use'];
  conditioned: boolean;
  assumptions: string[];
  missingInputs: string[];
  systems: EnvelopeSystemResult[];
  routes: EnvelopeWaterRoute[];
  physical?: PhysicalEnvelopeResult;
  planter?: PlanterWaterResult;
  thermalSummary: {
    wholeEnvelopeAreaWeightedU?: number;
    wholeEnvelopeAreaWeightedR?: number;
    interiorTempF: number | null;
    exteriorTempF: number | null;
    interiorRhPct: number | null;
    interiorDewPointF: number | null;
    limits: string[];
    vaporControlAssessment: string;
  };
  accessories: Array<{ key: string; qty: number; reason: string; present: boolean; generated: boolean }>;
  issues: ValidationIssue[];
  status: 'ok' | 'needs-review' | 'fail';
  plainLanguage: string;
}

export interface FloorBuildUpConfig {
  enabled: boolean;
  /** ordered bottom-to-top layers above the structural framing datum (includes structural subfloor) */
  layers: FloorBuildUpLayer[];
  baselineLayers: FloorBuildUpLayer[];
  locks: {
    baseDatum: 'fixed' | 'free';
    finishedFloor: 'fixed' | 'free';
    targetFinishedIn?: number;
  };
  opening: {
    name: string;
    /** gap under the door at the baseline arrangement (bottom of door above finished floor) */
    initialGapIn: number;
    doorBottomFixed: boolean;
    /** finish stops at the threshold/opening boundary instead of running under the door */
    finishStopsAtBoundary: boolean;
    swingInward: boolean;
    thresholdStepIn?: number;
    codeMaxStepIn?: number;
  };
  exterior?: {
    name: string;
    /** exterior panel or trim is referenced to unchanged framing rather than the finished floor */
    framingUnchanged: boolean;
    /** panel top edge height above framing datum before/after; unchanged if referenced to framing */
    panelReference: 'framing' | 'finished-floor';
    panelTopAboveFramingIn: number;
    panelNote?: string;
  };
  /** what-if transport mode: apply these changes without committing to verify interference/suitability */
  experiment?: {
    label?: string;
    catalogOnly?: boolean;
  };
}

export interface BuildUpLayerResult extends FloorBuildUpLayer {
  index: number;
  bottomIn: number;
  topIn: number;
}

export type DecisionStatus = 'verified' | 'failed' | 'unresolved' | 'unsupported' | 'inapplicable';

export interface BuildUpDoorResult {
  status: DecisionStatus;
  initialGapIn: number;
  gapAfterIn: number;
  /** positive means the new floor interferes with the fixed door bottom under the rigid-envelope model */
  interferenceIn: number;
  trimHeightNeededIn: number | null;
  boundaryGapAfterIn: number;
  boundaryInterferenceIn: number;
  message: string;
  boundaryMessage: string;
  moistureSuitability: string;
}

export interface BuildUpFix {
  id: string;
  label: string;
  description: string;
  deltaIn: number;
  feasible: boolean;
  requires?: string;
  costImpact?: string;
}

export interface BuildUpEvaluation {
  projectId: string;
  revisionNumber: number;
  layers: BuildUpLayerResult[];
  baselineLayers: BuildUpLayerResult[];
  totalIn: number;
  baselineTotalIn: number;
  deltaIn: number;
  compressibleTotalIn: number;
  structuralSupportIn: number;
  finishedElevationStatus: DecisionStatus;
  baseDatumStatus: DecisionStatus;
  conflicts: string[];
  door: BuildUpDoorResult;
  exterior: {
    status: DecisionStatus;
    deltaIn: number;
    message: string;
    requiredTrimIn: number;
  };
  affected: {
    openingName: string;
    trimAtOpeningIn: number | null;
    panelTrimIn: number;
    perimeterTrimAround: boolean;
    scope: string;
  };
  fixes: BuildUpFix[];
  plainLanguage: string;
  issues: ValidationIssue[];
}

export interface MaterialOverride {
  id: ID;
  /** design layer the override applies to, e.g. 'shed.sheathing' | 'workbench.worktop' | 'buildUp.layer:<id>' */
  target: string;
  name: string;
  material?: string;
  thicknessIn?: number;
  actualWidthIn?: number;
  actualLengthIn?: number;
  productKey?: string;
  source: 'catalog' | 'field' | 'store-substitution' | 'user';
  evidence?: string;
}

export interface ConnectionMember {
  role: 'carried' | 'support';
  nominal: string;
  actualThicknessIn: number;
  actualWidthIn: number;
  species: 'DF' | 'SP' | 'SPF' | 'HF' | 'other';
  grade?: string;
  treated?: boolean;
  moisture?: 'dry' | 'wet-service' | 'unknown';
  plies?: number;
}

export interface ConnectionFastenerChoice {
  model: string;
  kind: 'nail' | 'screw' | 'other';
  diameterIn?: number;
  lengthIn?: number;
  coating?: string;
  qty?: number;
}

export interface ConnectionIntent {
  id: ID;
  name: string;
  kind: 'joist-hanger' | 'direct-bearing' | 'toe-nail' | 'other';
  productKey?: string;
  schedulePreference?: 'nails' | 'screws' | 'auto';
  members: { carried: ConnectionMember; support: ConnectionMember };
  geometry: {
    spanIn: number;
    spacingIn: number;
    bearingIn?: number;
    installation?: 'face-mount-to-header' | 'other';
    carriedMemberEnds?: number;
  };
  demand: {
    floorLivePsf?: number;
    deadPsf?: number;
    floorLb?: number;
    snowLb?: number;
    roofLb?: number;
    upliftLb?: number;
    source: string;
  };
  environment: 'interior-dry' | 'exterior-treated' | 'coastal' | 'unknown';
  supportConfig?: 'double-ply' | 'single-ply' | 'unknown';
  fasteners?: {
    face?: Partial<ConnectionFastenerChoice>;
    joist?: Partial<ConnectionFastenerChoice>;
    mixed?: boolean;
  };
  notes?: string;
}

export interface ConnectionCheck {
  id: string;
  status: DecisionStatus;
  title: string;
  detail: string;
  consequence?: string;
  sourceIds: string[];
}

export interface ConnectionTakeoffCount {
  group: 'face' | 'joist';
  model: string;
  spec: string;
  qtyPerConnection: number;
  connectionCount: number;
  totalQty: number;
  unit: string;
}

export interface ConnectionPackageLine {
  catalogKey: string;
  model: string;
  label: string;
  unitsNeeded: number;
  packQty: number;
  packs: number;
  unitPrice: number | null;
  extended: number | null;
  priceConfidence: string;
  unknownPrice: boolean;
}

export interface ConnectionEvaluation {
  id: ID;
  name: string;
  productModel?: string;
  status: DecisionStatus;
  scheduleId?: string;
  scheduleLabel?: string;
  demandBasis?: string;
  demandLb?: number;
  capacityLb?: number;
  utilizationPct?: number;
  carriedFormatted?: string;
  supportFormatted?: string;
  checks: ConnectionCheck[];
  takeoff: ConnectionTakeoffCount[];
  packages: ConnectionPackageLine[];
  tools: string[];
  card: {
    whatGoesWhere: string;
    howMany: string;
    tool: string;
    sequence: string;
    why: string;
    limits: string;
  };
  sources: string[];
}

export interface Project {
  id: ID;
  schemaVersion: 2;
  name: string;
  description: string;
  category: string;
  blueprintId: string;
  createdAt: string;
  updatedAt: string;
  revisionNumber: number;
  locked: boolean;
  forkedFrom?: { projectId: ID; revisionNumber: number };
  space: Space;
  ergonomics: Ergonomics;
  loads: Loads;
  preferences: Preferences;
  design: { nodes: DesignNode[] };
  existingObjects: ExistingObject[];
  site: SiteInfo;
  tools: ToolProfile;
  transport?: TransportConfig;
  /** Round 2: layered floor/finish buildup with fixed-height checks and opening interference. */
  buildUp?: FloorBuildUpConfig;
  /** Round 2: connection intents independent of product choice. */
  connections?: ConnectionIntent[];
  /** Round 2: explicit sheet-goods product overrides (thickness/actual dimensions). */
  materialOverrides?: MaterialOverride[];
  /** Round 3: building-envelope use, layers, water management and insulation configuration. */
  envelope?: EnvelopeConfig;
  shed: ShedDesignConstraints;
  constraints: ConstraintItem[];
  assumptions: AssumptionItem[];
  unknowns: UnknownItem[];
  notes: string;
  progress: ProjectProgress;
  /** Non-fatal provenance of the most recent conversational or CLI revision. */
  lastChangeSummary?: string[];
}

// ---------------------------------------------------------------------------
// Catalog & inventory
// ---------------------------------------------------------------------------

export type SheetMaterial =
  | 'plywood'
  | 'plywood-ext'
  | 'osb'
  | 'mdf'
  | 'melamine'
  | 'hardboard';

export type LinearMaterial = 'lumber' | 'treated-lumber' | 'cedar';

export interface StockQualification {
  /** Required/supplied grade or rating. Unknown required properties block verified allocation. */
  grade?: string;
  /** Required/supplied treatment or exposure rating, e.g. ground-contact. */
  treatment?: string;
  /** Required/supplied exposure/service condition. */
  exposure?: string;
  /** Species or product family where relevant. */
  species?: string;
  /** Sheet strength axis / face grain where relevant ('none' = no directional requirement). */
  strengthAxis?: 'length' | 'width' | 'none';
}

export interface SheetStockSpec extends StockQualification {
  kind: 'sheet';
  material: SheetMaterial;
  /** nominal thickness in inches, e.g. 0.75 for 3/4 */
  thickness: number;
  /** nominal width/length in inches */
  nominalWidth: number;
  nominalLength: number;
  /** actual measured dimensions (may be undersized, e.g. 47.875 x 95.875) */
  actualWidth: number;
  actualLength: number;
}

export interface LinearStockSpec extends StockQualification {
  kind: 'linear';
  material: LinearMaterial;
  /** nominal trade size, e.g. "2x4" */
  nominal: string;
  /** actual cross section after surfacing */
  thickness: number; // smaller cross-section dimension
  width: number; // larger cross-section dimension
  length: number;
}

export interface InventorySheetItem extends SheetStockSpec {
  id: ID;
  kind: 'sheet';
  name: string;
  itemKey: string;
  qty: number;
  unitCost: number;
  location?: string;
  notes?: string;
  offcut?: boolean;
  /** Original stock piece id when this is a measured remnant/offcut. */
  parentStockId?: string;
}

export interface InventoryLinearItem extends LinearStockSpec {
  id: ID;
  kind: 'linear';
  name: string;
  itemKey: string;
  qty: number;
  unitCost: number;
  location?: string;
  notes?: string;
  offcut?: boolean;
  /** Original stock piece id when this is a measured remnant/offcut. */
  parentStockId?: string;
}

export interface InventoryItemRecord {
  id: ID;
  kind: 'item';
  name: string;
  itemKey: string;
  qty: number;
  unit: string;
  unitCost: number;
  location?: string;
  notes?: string;
}

export type InventoryItem = InventorySheetItem | InventoryLinearItem | InventoryItemRecord;

/** Catalog identity and compatibility for a modeled motion hardware selection. A family
 * match is an ordering/dependency screen; never a drilling, load or fit approval. */
export interface MotionHardwareSpec {
  role: 'hinge' | 'runner' | 'mounting-plate' | 'locking-device' | 'fastener' | 'leveling-foot' | 'caster';
  family: string;
  /** Sellable-unit semantics. A pair is two components, not a pack of two pairs. */
  sellUnit: 'each' | 'pair' | 'set';
  handedness: 'universal' | 'left' | 'right' | 'left-right';
  nominalLengthIn?: number;
  plateHeightMm?: number;
  evidence: 'planning-reference' | 'manufacturer-identity';
  document?: { url: string; title: string; page: string; retrievedAt: string; model: string; scope: string };
  /** Exact required family and role, per sellable unit. No generic screw can satisfy a family. */
  requires?: Array<{
    role: MotionHardwareSpec['role']; family: string; sellUnit: MotionHardwareSpec['sellUnit'];
    handedness: MotionHardwareSpec['handedness']; qtyPerUnit: number;
  }>;
}

export interface PurchaseCatalogItem {
  itemKey: string;
  kind: 'sheet' | 'linear' | 'item';
  name: string;
  department: string;
  supplier: string;
  retailer?: string;
  store?: string;
  productNumber?: string;
  sourceUrl?: string;
  price: number | null;
  priceConfidence: 'verified' | 'observed' | 'estimate' | 'unknown';
  priceVerifiedAt?: string | null;
  availability: 'in-stock' | 'limited' | 'unknown' | 'unavailable';
  availabilityCheckedAt?: string | null;
  /** package count: number of sellable units per package */
  packQty: number;
  packLabel?: string;
  unit: string;
  /** sheet / linear specs */
  material?: SheetMaterial | LinearMaterial;
  thickness?: number;
  nominal?: string;
  width?: number;
  length?: number;
  actualWidth?: number;
  actualLength?: number;
  nominalWidth?: number;
  nominalLength?: number;
  /** Supplied thickness when it differs from the nominal/modeled thickness (optional, verify against listing). */
  actualThickness?: number;
  /** hardware / coverage metadata */
  motionHardware?: MotionHardwareSpec;
  coverageSqFt?: number;
  weightLb?: number;
  capacityLb?: number;
  casterHeightIn?: number;
  wheelDiameterIn?: number;
  substitutionGroup?: string;
  grade?: string;
  treatment?: string;
  exposure?: string;
  species?: string;
  strengthAxis?: 'length' | 'width' | 'none';
  notes?: string;
  source?: 'sample' | 'imported' | 'edited';
  variantOf?: string;
}

export interface ToolCatalogItem {
  id: string;
  name: string;
  capability: string;
  typicalUse: string;
  ownedByDefault?: boolean;
}

// ---------------------------------------------------------------------------
// Component generator output (local coordinates, centred X/Z at footprint centre)
// ---------------------------------------------------------------------------

export interface LocalSolid {
  id: string;
  name: string;
  role:
    | 'structure'
    | 'top'
    | 'frame'
    | 'panel'
    | 'sheathing'
    | 'stud'
    | 'plate'
    | 'joist'
    | 'skid'
    | 'rafter'
    | 'roof'
    | 'gable'
    | 'floor'
    | 'front'
    | 'side'
    | 'back'
    | 'shelf'
    | 'drawer'
    | 'door'
    | 'lid'
    | 'caster'
    | 'bin'
    | 'soil'
    | 'gravel'
    | 'vent'
    | 'cleat'
    | 'countertop'
    | 'trim'
    | 'decor';
  shape: 'box' | 'cylinder' | 'gable' | 'prism';
  /** Round 5: for shape 'prism', a closed simple XY profile (relative to solid.center) extruded symmetrically through size[2] along local Z. */
  profile?: Array<[number, number]>;
  center: Vec3;
  size: Vec3; // [widthX, heightY, depthZ]
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  color?: string;
  materialId?: string;
  densityLbIn3?: number;
  weightLb?: number;
  opacity?: number;
  /** local part ids represented by this solid */
  partIds?: string[];
  /** visual-only solids are rendered but excluded from collision and bounds checks */
  visualOnly?: boolean;
  /** excluded from solid collision (permitted contact / internal interface) */
  permitContact?: boolean;
  /** optional internal cavities/voids (axis-aligned model-space boxes) kept open in section caps */
  voids?: Array<{ center: Vec3; size: Vec3; label?: string }>;
}

export interface LocalBox {
  center: Vec3;
  size: Vec3;
}

export interface LocalMotion {
  id: string;
  kind: 'drawer' | 'door' | 'lid' | 'container' | 'caster' | 'access' | 'slide';
  name: string;
  description: string;
  travelIn?: number;
  angleDeg?: number;
  /** local AABBs for the full swept / required clearance volume */
  envelopes: LocalBox[];
  /** Round 2.2: real moving parts driven by one transform for viewer + collision checker */
  movingSolidIds?: string[];
  /** translation direction in local coordinates (unit vector) */
  directionLocal?: Vec3;
  /** max translation for interactive operation (defaults to travelIn) */
  maxTravelIn?: number;
  /** fixed-pivot rotation hinge in local coordinates */
  pivotLocal?: Vec3;
  /** Fixed rotation axis in component-local coordinates; absent means legacy yaw. */
  pivotAxisLocal?: Vec3;
  hingeSign?: 1 | -1;
  maxAngleDeg?: number;
  poseKind?: 'translate' | 'rotateY' | 'rotateAxis' | 'none';
  /** note on kinematic fidelity (e.g., illustrative fixed-pivot vs manufacturer linkage) */
  fidelity?: string;
}

export type CutClass =
  | 'none'
  | 'crosscut'
  | 'rip'
  | 'diagonal'
  | 'notch'
  | 'hole'
  | 'opening-cutout';

export interface LocalPart {
  id: string;
  description: string;
  qty: number;
  stock: (
    | {
        kind: 'sheet';
        material: SheetMaterial;
        thickness: number;
        width: number;
        length: number;
      }
    | {
        kind: 'linear';
        material: LinearMaterial;
        nominal: string;
        thickness: number;
        width: number;
        length: number;
      }
  ) & StockQualification;
  purchaseKey: string;
  canRotate?: boolean;
  grain?: 'length' | 'width' | 'none';
  /** declared cutting operations needed to make this part from its stock item */
  cutOps?: CutClass[];
  /** optional notes such as triangle cut from rectangular blank */
  note?: string;
  /** installation step this part belongs to */
  installStepId?: string;
  /** hard to cut (e.g. needs table saw) */
  requiresTools?: string[];
  /** solid geometry ids this part shows up in (local visual ids) */
  solidIds?: string[];
  /** part spans an opening from this panel; linked cutout op */
  sourcedFromPanel?: boolean;
  /** explicit permission to obtain this linear part by resawing a larger cross-section; never implied */
  allowResaw?: { tool: string; kerfIn?: number; note?: string };
}

export interface LocalItemReq {
  id: string;
  itemKey: string;
  qty: number;
  description: string;
  moduleId?: string;
  /** 'each' | 'pair' | 'set' | 'bag' | 'bundle' | 'roll' | 'box' | 'tube' */
  purpose?: string;
}

export interface LocalCheck {
  code: string;
  severity: Severity;
  category: IssueCategory;
  title: string;
  message: string;
  data?: Record<string, string | number | boolean | null>;
}

// ---------------------------------------------------------------------------
// Engineering / validation models emitted by generators
// ---------------------------------------------------------------------------

export interface WorkSurfaceModel {
  kind: 'work-surface';
  id: string;
  name: string;
  spanIn: number; // support span
  depthIn: number; // section width perpendicular to span
  thicknessIn: number;
  material: 'plywood' | 'mdf' | 'osb' | 'lumber' | 'cedar';
  loadLb: number;
  pointLoad: boolean;
  limitDivisor: number;
  warningDivisor?: number;
  ergonomic?: boolean;
  heightIn?: number;
  depthInReach?: number;
  kneeProvided?: boolean;
  kneeWidthIn?: number;
  kneeHeightIn?: number;
  label?: string;
}

export interface ShelfModel {
  kind: 'shelf';
  id: string;
  name: string;
  spanIn: number;
  depthIn: number;
  thicknessIn: number;
  material: 'plywood' | 'mdf' | 'osb' | 'lumber' | 'cedar';
  loadLb: number;
  limitDivisor: number;
}

export interface CasterModel {
  kind: 'casters';
  id: string;
  name: string;
  casterKey: string; // catalog itemKey requested
  count: number;
  selfWeightLb: number;
  liveLoadLb: number;
  dynamicFactor: number;
}

export interface DrawerModel {
  kind: 'drawer-slides';
  id: string;
  name: string;
  slideKey: string;
  count: number;
  loadLb: number;
  safetyFactor: number;
}

export interface RoofRafterModel {
  kind: 'roof-rafters';
  id: string;
  name: string;
  horizontalSpanIn: number;
  pitchRisePerRun: number;
  spacingIn: number;
  nominal: string;
  liveLoadPsf: number;
  deadLoadPsf: number;
  limitDivisor: number;
}

export interface FloorJoistModel {
  kind: 'floor-joists';
  id: string;
  name: string;
  spanIn: number;
  spacingIn: number;
  nominal: string;
  liveLoadPsf: number;
  deadLoadPsf: number;
  limitDivisor: number;
}

export interface BearingModel {
  kind: 'bearing';
  id: string;
  name: string;
  weightLb: number;
  footprintSqFt: number;
  /** optional explicit limit, otherwise project.loads.maxBearingPsf */
  limitPsf?: number;
  note?: string;
}

export interface WallMountModel {
  kind: 'wall-mount';
  id: string;
  name: string;
  weightLb: number;
  fastenerCount: number;
  capacityEachLb: number;
  anchored: boolean;
  safetyFactor: number;
  note?: string;
}

export interface AntiTipModel {
  kind: 'antitip';
  id: string;
  name: string;
  required: boolean;
  anchored: boolean;
  heightIn: number;
  depthIn: number;
}

export interface DoorAccessModel {
  kind: 'door-access';
  id: string;
  name: string;
  clearWidthIn: number;
  clearHeightIn: number;
  minWidthIn: number;
  minHeightIn: number;
}

export interface PanelCoverageModel {
  kind: 'panel-coverage';
  id: string;
  name: string;
  layer: 'floor' | 'wall' | 'roof' | 'gable';
  requiredWidthIn: number;
  requiredHeightIn: number;
  panelWidthIn: number;
  panelLengthIn: number;
  panelCount: number;
  /** width of a final ripped filler strip, if one is used (edge coverage allowance) */
  fillerWidthIn?: number;
  seamGapIn: number;
  cornerOverlapIn: number;
  /** 'horizontal' | 'vertical' | 'mixed' */
  orientation: 'horizontal' | 'vertical' | 'mixed';
  backedEdges: boolean;
}

export interface TransportModel {
  kind: 'transport';
  id: string;
  name: string;
  widthIn: number;
  depthIn: number;
  heightIn: number;
  doorwayWidthIn: number;
  doorwayHeightIn: number;
  note?: string;
}

export interface InfoModel {
  kind: 'info';
  id: string;
  code: string;
  severity: Severity;
  category: IssueCategory;
  title: string;
  message: string;
  data?: Record<string, string | number | boolean | null>;
}

export type Model =
  | WorkSurfaceModel
  | ShelfModel
  | CasterModel
  | DrawerModel
  | RoofRafterModel
  | FloorJoistModel
  | BearingModel
  | WallMountModel
  | AntiTipModel
  | DoorAccessModel
  | PanelCoverageModel
  | TransportModel
  | InfoModel;

export interface BuildStep {
  id: string;
  title: string;
  instruction: string;
  tools: string[];
  hardware: string[];
  partIds: string[]; // local part ids
  checkMeasurement?: string;
  dependsOn?: string[];
  reviewPoint?: boolean;
  temporarySupport?: string;
  caution?: string;
}

export interface BuildResult {
  solids: LocalSolid[];
  motions: LocalMotion[];
  parts: LocalPart[];
  items: LocalItemReq[];
  models: Model[];
  steps: BuildStep[];
  checks: LocalCheck[];
  /** overall footprint hint in local coordinates (centred on origin), including motion if desired */
  meta?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Evaluated scene
// ---------------------------------------------------------------------------

export interface Solid {
  id: string;
  componentId: string;
  componentName: string;
  rootNodeId: string;
  name: string;
  role: LocalSolid['role'];
  shape: LocalSolid['shape'];
  center: Vec3;
  size: Vec3;
  rotX: number;
  rotY: number;
  rotZ: number;
  color: string;
  materialId?: string;
  opacity: number;
  weightLb: number;
  partIds: string[]; // full part ids
  visualOnly: boolean;
  permitContact: boolean;
  layer?: string;
  /** Round 5: closed XY profile for shape 'prism' (relative to solid.center), extruded through size[2] along local Z. */
  profile?: Array<[number, number]>;
  /** optional internal cavities/voids (axis-aligned model-space boxes) kept open in section caps */
  voids?: Array<{ center: Vec3; size: Vec3; label?: string }>;
}

export interface Motion {
  id: string;
  componentId: string;
  componentName: string;
  rootNodeId: string;
  kind: LocalMotion['kind'];
  name: string;
  fullName: string;
  description: string;
  travelIn?: number;
  angleDeg?: number;
  envelopes: Array<{ center: Vec3; size: Vec3; rotY: number }>;
  movingSolidIds: string[];
  directionWorld?: Vec3;
  maxTravelIn?: number;
  pivotWorld?: Vec3;
  pivotAxisWorld?: Vec3;
  hingeSign?: 1 | -1;
  maxAngleDeg?: number;
  poseKind?: 'translate' | 'rotateY' | 'rotateAxis' | 'none';
  fidelity?: string;
}

export interface PartReq extends Omit<LocalPart, 'id' | 'installStepId'> {
  id: string; // `${componentId}:${localId}`
  localId: string;
  componentId: string;
  componentName: string;
  rootNodeId: string;
  installStepId?: string; // full step id
}

export interface ItemReq extends LocalItemReq {
  id: string;
  componentId: string;
  componentName: string;
  rootNodeId: string;
}

export interface StepReq extends BuildStep {
  id: string;
  localId: string;
  componentId: string;
  componentName: string;
  rootNodeId: string;
  partIds: string[];
  hardwareItemKeys: string[];
}

type EvaluateModel<T> = T extends Model ? T & { componentId: string; componentName: string; rootNodeId: string; fullId: string } : never;
export type EvaluatedModel = EvaluateModel<Model>;

export interface NodeSummary {
  rootNodeId: string;
  componentId: string;
  componentName: string;
  type: string;
  kind: 'component' | 'assembly';
  isAssemblyChild: boolean;
  bounds: { min: Vec3; max: Vec3 };
  weightLb: number;
  solidCount: number;
  motionCount: number;
}

export interface Scene {
  solids: Solid[];
  motions: Motion[];
  parts: PartReq[];
  items: ItemReq[];
  steps: StepReq[];
  models: EvaluatedModel[];
  nodeSummaries: NodeSummary[];
  generatorChecks: Array<LocalCheck & { componentId: string; componentName: string; rootNodeId: string }>;
  existingSolids: Solid[];
  bounds: { min: Vec3; max: Vec3 } | null;
  errors: Array<{ nodeId?: string; message: string }>;
}

// ---------------------------------------------------------------------------
// Validation, stock allocation, analysis
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  id: string;
  code: string;
  severity: Severity;
  category: IssueCategory;
  title: string;
  message: string;
  nodeId?: string;
  componentId?: string;
  rootNodeId?: string;
  motionId?: string;
  objectId?: string;
  ruleId?: string;
  data?: Record<string, string | number | boolean | null>;
}

export type StatusState = 'pass' | 'warn' | 'fail' | 'unresolved' | 'na';

export interface StatusItem {
  id:
    | 'geometry'
    | 'stock'
    | 'shopping'
    | 'availability'
    | 'structural'
    | 'code'
    | 'tools'
    | 'buildUp'
    | 'connections'
    | 'envelope';
  label: string;
  state: StatusState;
  summary: string;
  details: string[];
}

export interface SheetPlacement {
  itemId: string; // expanded cut unit id, e.g. `${partId}#1`
  partId: string;
  label: string;
  componentName: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  cutOps: CutClass[];
}

export interface LinearCut {
  itemId: string;
  partId: string;
  label: string;
  componentName: string;
  length: number;
}

export interface GuillotineRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One physical full straight cut across the remaining piece. Coordinates are inches from the stock's top-left (factory edges at x=0, y=0). */
export interface GuillotineCutStep {
  order: number;
  kind: 'split' | 'trim';
  axis: 'vertical' | 'horizontal';
  /** Low-coordinate edge of the saw kerf band. Vertical: x span [cutStartIn, cutStartIn + kerfIn]; horizontal: y span. */
  cutStartIn: number;
  kerfIn: number;
  regionBefore: GuillotineRegion;
  regionAfterA: GuillotineRegion;
  regionAfterB?: GuillotineRegion;
  pieceIdsA: string[];
  pieceIdsB: string[];
  /** Piece isolated exactly by a trim cut, if any. */
  isolates?: string;
  note: string;
}

export interface GuillotinePlan {
  feasible: boolean;
  source: 'current-layout' | 'alternative-layout';
  stockWidthIn: number;
  stockLengthIn: number;
  kerfIn: number;
  cuts: GuillotineCutStep[];
  pieceCount: number;
  trimCutCount: number;
  splitCutCount: number;
  factoryEdges: Record<string, string[]>;
  leftoverRegions: GuillotineRegion[];
  reason?: string;
  blockingPieceIds?: string[];
  /** Round 6: cross-sheet reassignment record when one piece moved between stock copies to make both sheets guillotine-cuttable. */
  crossSheet?: { movedItemId: string; movedPartId: string; movedLabel: string; fromBinId: string; toBinId: string; fromStockId?: string; toStockId?: string; fromBeforePlacements: number; fromAfterPlacements: number; toBeforePlacements: number; toAfterPlacements: number; note: string };
  note: string;
}

export interface GuillotineAlternative {
  placements: SheetPlacement[];
  plan: GuillotinePlan;
  label: string;
  note: string;
}

export interface CutBin {
  id: string;
  source: 'inventory' | 'purchase';
  inventoryId?: string;
  purchaseKey?: string;
  /** Stable physical stock identifier: inventory item id + copy, or purchase itemKey + copy. */
  stockId?: string;
  /** Lot/product identity (inventory itemKey or catalog product number). */
  lot?: string;
  /** 1-based copy index within the inventory or purchase lot. */
  copyIndex?: number;
  parentStockId?: string;
  offcut?: boolean;
  grade?: string;
  treatment?: string;
  species?: string;
  exposure?: string;
  /** Actual supplied directional axis (normalized from catalog / measured stock). */
  strengthAxis?: 'length' | 'width' | 'none';
  label: string;
  kind: 'sheet' | 'linear';
  material: string;
  thickness?: number;
  nominal?: string;
  width: number;
  length: number;
  placements: SheetPlacement[];
  cuts: LinearCut[];
  /** Round 4: physical full-straight-cut (guillotine) sequence derived from the actual placements; independent of placement/cut indices. */
  cutPlan?: GuillotinePlan;
  /** Feasible re-arrangement of the same pieces on the same stock when the placement layout is not guillotine-cuttable. */
  cutAlternative?: GuillotineAlternative;
  usedArea: number;
  totalArea: number;
  yieldPct: number;
  leftoverLength?: number;
  leftoverRemarks?: string;
  actualWidth?: number;
  actualLength?: number;
  /** Explicit larger-profile transformation used for this stock piece (never implied). */
  resaw?: { tool: string; kerfIn: number; sourceSectionIn: [number, number]; targetSectionIn: [number, number]; note: string };
}

export interface CutListRow {
  partId: string;
  componentName: string;
  description: string;
  kind: 'sheet' | 'linear';
  material: string;
  thickness?: number;
  nominal?: string;
  width: number;
  length: number;
  qty: number;
  cutOps: CutClass[];
  purchaseKey: string;
  fromStock: number;
  fromPurchase: number;
  bins: string[];
  note?: string;
}

export interface PurchaseLine {
  itemKey: string;
  requestedKey: string;
  catalogKey: string;
  name: string;
  kind: 'sheet' | 'linear' | 'item';
  department: string;
  supplier: string;
  sourceUrl?: string;
  productNumber?: string;
  store?: string;
  packQty: number;
  packLabel?: string;
  unit: string;
  qtyNeeded: number;
  stockUsed: number;
  ownedApplied?: number;
  shortfall: number;
  packsToBuy: number;
  unitsBought: number;
  unitPrice: number | null;
  extended: number | null;
  priceConfidence: string;
  priceVerifiedAt?: string | null;
  availability: string;
  availabilityCheckedAt?: string | null;
  substitution?: { requestedKey: string; catalogKey: string; requestedName: string };
  suppliedParts: Array<{ partId: string; label: string; qty: number }>;
  moduleNames: string[];
  notes?: string[];
}

export interface StockUsageLine {
  inventoryId: string;
  name: string;
  kind: 'sheet' | 'linear' | 'item';
  unit: string;
  usedQty: number;
  beforeQty: number;
  afterQty: number;
  unitValue: number;
  valueUsed: number;
  usedBy: Array<{ partId?: string; itemKey?: string; label: string; qty: number }>;
}

export interface InventoryPlan {
  sheetBins: CutBin[];
  linearBins: CutBin[];
  cutList: CutListRow[];
  purchases: PurchaseLine[];
  stockUsage: StockUsageLine[];
  inventoryRemaining: Record<string, number>;
  /** Cheap/incompatible stock that was deliberately skipped, with the reason. */
  allocationRejections?: Array<{ stockId: string; name: string; kind: 'sheet' | 'linear' | 'purchase-bin'; reason: string; partIds: string[] }>;
  unmakeable: Array<{ partId: string; description: string; reason: string }>;
  /** Hypothetical all-new vs actual checkout is exact only when both baskets are complete and priced. */
  purchaseComparison?: { complete: boolean; reasons: string[] };
  itemRequirements: Array<{
    itemKey: string;
    name: string;
    qtyNeeded: number;
    stockUsed: number;
    ownedApplied?: number;
    buyQty: number;
    unit: string;
    moduleNames: string[];
    suppliedParts: string[];
  }>;
  totals: {
    purchaseSubtotal: number;
    stockValueUsed: number;
    materialsSubtotal: number;
    contingency: number;
    tax: number;
    grandTotal: number;
    allNewCost: number;
    cashSavings: number;
    budget: number;
    budgetRemaining: number;
    sheetYieldPct: number;
    linearYieldPct: number;
    partsCount: number;
    cutCount: number;
  };
}

export interface CutExceptionCounts {
  fullPanelIntact: number;
  fullPanelWithCutout: number;
  crosscutSheet: number;
  ripSheet: number;
  diagonalSheet: number;
  notchSheet: number;
  holeSheet: number;
  linearCuts: number;
  totalFieldSheetCuts: number;
  partsRequiringRip: string[];
  partsRequiringSheetCut: string[];
  partsRequiringOutsource: string[];
  byPart: Array<{
    partId: string;
    label: string;
    qty: number;
    cutOps: CutClass[];
    requiresRip: boolean;
    requiresSheetCut: boolean;
  }>;
}

export interface ShedCandidateSummary {
  id: string;
  label: string;
  widthIn: number;
  depthIn: number;
  wallHeightIn: number;
  roofStyle: 'gable' | 'shed';
  pitch: number;
  floorAreaSqFt: number;
  source: 'framed' | 'slab';
  feasible: boolean;
  hardViolations: string[];
  softViolations: string[];
  score: { fieldCuts: number; purchaseCost: number; costComplete?: boolean; unknownPriceLines?: number; usableAreaSqFt: number; sheetSheets: number; sheetRips: number; outsourcedCuts?: number };
  cutExceptions: CutExceptionCounts;
  notes: string[];
  params: Record<string, unknown>;
  floorSystem?: string;
  roofSystem?: string;
  ranked?: number;
}

export interface ShedSearchResult {
  constraints: ShedDesignConstraints;
  status: 'feasible' | 'infeasible' | 'partial';
  message: string;
  bounds: { footprints: number; wallHeights: number; roofStyles: number; maxCandidates: number };
  evaluated: number;
  rejected: Array<{ label: string; reasons: string[] }>;
  candidates: ShedCandidateSummary[];
  feasibleRankings: {
    fewestFieldCuts?: string;
    lowestPurchaseCost?: string;
    greatestUsableArea?: string;
  };
  relaxations: Array<{ change: string; description: string; wouldAllow: string[]; quantified: string }>;
  searchMode: 'enumerated' | 'bounded-pruned';
  optimalityClaim: string;
}

export interface DiffSummary {
  fromRevision?: number;
  toRevision: number;
  geometry: string[];
  cost: string[];
  cuts: string[];
  tools: string[];
  checks: string[];
  constraints: string[];
}

export interface Analysis {
  projectId: string;
  revisionNumber: number;
  generatedAt: string;
  scene: Scene;
  issues: ValidationIssue[];
  counts: { errors: number; warnings: number; passes: number; infos: number };
  statuses: StatusItem[];
  inventory: InventoryPlan;
  cutExceptions: CutExceptionCounts;
  shed?: ShedSearchResult;
  buildUp?: BuildUpEvaluation;
  /** Round 3: water management, insulation and containment analysis (undefined when not configured). */
  envelope?: EnvelopeAnalysis;
  /** Round 5: derived gable-roof geometry/fabrication/joint model (undefined when no shed roof). */
  roof?: RoofModel;
  connections?: ConnectionEvaluation[];
  toolReport: {
    owned: string[];
    required: Array<{ toolId: string; reason: string; count: number; owned: boolean; optional?: boolean }>;
    missing: string[];
    outsourcedCuts: string[];
  };
  totals: {
    estimatedWeightLb: number;
    floorAreaSqFt: number;
    moduleCount: number;
    partCount: number;
    sheetCount: number;
    purchaseSubtotal: number;
    grandTotal: number;
    budget: number;
    budgetRemaining: number;
    allNewCost: number;
    cashSavings: number;
  };
  readiness?: import('./readiness').ReadinessRow[];
  /** Binding to exact model, inventory and catalog input snapshot. */
  inputFingerprint?: string;
  deliverables: {
    canView: boolean;
    /** Compatibility alias: quantities for a draft, not approved to order. */
    canShop: boolean;
    canDraftShopping: boolean;
    canReleaseShopping: boolean;
    canReleaseFabrication: boolean;
    engineeringReview: 'not-ready' | 'draft-for-review' | 'reviewed';
    canConstruct: boolean;
    headline: string;
  };
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

export interface LibraryItem {
  id: ID;
  name: string;
  description: string;
  category: string;
  tags: string[];
  sourceProjectId?: string;
  sourceProjectName?: string;
  nodes: DesignNode[];
  dims: { width: number; depth: number; height: number };
  weightLb: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Workspace state (server persistence)
// ---------------------------------------------------------------------------

export interface Revision {
  id: ID;
  projectId: ID;
  revisionNumber: number;
  createdAt: string;
  label: string;
  snapshot: Project; // project without history embedded
  summary: string[];
  analysisSummary?: {
    errors: number;
    warnings: number;
    purchaseSubtotal: number;
    grandTotal: number;
    sheetCuts: number;
    sheetRips: number;
  };
}

export interface ProviderConfig {
  provider: 'deepseek' | 'openai-compatible';
  baseUrl: string;
  model: string;
  maxOutputTokens: number;
  temperature: number;
  enabled: boolean;
}

export interface ChatMessage {
  id: ID;
  /** Optional idempotent client intent binding, persisted with the message/revision. */
  requestId?: string;
  requestBaseProjectId?: ID;
  requestResultRevision?: number;
  projectId?: ID;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  mode?: 'local-parser' | 'provider';
  toolTrace?: Array<{ tool: string; ok: boolean; summary: string }>;
  /** Round 5: which provider interface/model handled a live provider request (never credentials). */
  providerLabel?: string;
  error?: boolean;
}

export interface WorkspaceState {
  schemaVersion: 1;
  projects: Project[];
  inventory: InventoryItem[];
  library: LibraryItem[];
  catalog: PurchaseCatalogItem[];
  revisions: Revision[];
  /** undone revisions available for redo (workspace-level stack) */
  redo?: Array<{ projectId: ID; revision: Revision }>;
  chat: ChatMessage[];
  provider: ProviderConfig;
  activeProjectId?: string;
  /** durable append-only physical event journal (workspace-wide, project-scoped) */
  journal?: import('./physical').PhysicalEvent[];
  /** Durable deliberate bulk deductions; physical inventory does not roll back with an unrelated design revision. */
  inventoryDeductions?: Array<{projectId: ID; revisionNumber:number; inputFingerprint:string; at:string; rows:Array<{id:ID;before:number;after:number}>}>;
  /** one-time migration marker for example projects seeded in an upgrade */
  seededExamples?: string[];
  updatedAt: string;
}
