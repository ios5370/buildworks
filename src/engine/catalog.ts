import type {
  ExistingObject,
  InventoryItem,
  LinearMaterial,
  LinearStockSpec,
  PurchaseCatalogItem,
  SheetMaterial,
  SheetStockSpec,
  ToolCatalogItem,
} from './types';
import { connectionCatalogItems } from './connections';

// ---------------------------------------------------------------------------
// Material properties, colors, weights
// ---------------------------------------------------------------------------

export interface MaterialProps {
  /** modulus of elasticity, psi (conservative planning values) */
  E: number;
  /** allowable bending stress, psi (conservative planning value) */
  Fb: number;
  /** density, lb/in^3 */
  density: number;
  /** visual color */
  color: string;
  label: string;
}

export const MATERIAL_PROPS: Record<string, MaterialProps> = {
  plywood: { E: 1_800_000, Fb: 1_500, density: 0.0203, color: '#d9b37c', label: 'Plywood' },
  'plywood-ext': { E: 1_700_000, Fb: 1_400, density: 0.021, color: '#c99b61', label: 'Exterior plywood' },
  osb: { E: 1_400_000, Fb: 1_200, density: 0.0255, color: '#c8a36b', label: 'OSB sheathing' },
  mdf: { E: 550_000, Fb: 700, density: 0.028, color: '#cdb08a', label: 'MDF' },
  melamine: { E: 600_000, Fb: 800, density: 0.026, color: '#eeeae2', label: 'Melamine' },
  hardboard: { E: 500_000, Fb: 600, density: 0.03, color: '#b08a5a', label: 'Hardboard' },
  lumber: { E: 1_600_000, Fb: 1_100, density: 0.022, color: '#d7aa6c', label: 'Softwood lumber' },
  'treated-lumber': { E: 1_600_000, Fb: 1_050, density: 0.024, color: '#b7a06a', label: 'Pressure-treated lumber' },
  cedar: { E: 1_100_000, Fb: 900, density: 0.019, color: '#c98b5b', label: 'Cedar' },
};

export const ROLE_COLORS: Record<string, string> = {
  structure: '#cda772',
  top: '#d7a265',
  frame: '#c79b62',
  panel: '#d9b682',
  sheathing: '#c8a36b',
  stud: '#e0bb82',
  plate: '#caa063',
  joist: '#bc9158',
  skid: '#a88c5e',
  rafter: '#c39a61',
  roof: '#8b8f95',
  gable: '#c8a36b',
  floor: '#c8a36b',
  front: '#c68f52',
  side: '#cda772',
  back: '#b98b58',
  shelf: '#d2aa74',
  drawer: '#bf874d',
  door: '#c28d52',
  lid: '#c6945b',
  caster: '#363b44',
  bin: '#4f86c6',
  soil: '#5b4534',
  gravel: '#8b8b84',
  vent: '#2b3038',
  cleat: '#b9854d',
  countertop: '#b8824d',
  trim: '#e6dfd2',
  decor: '#6f7b88',
};

// ---------------------------------------------------------------------------
// Sheet & linear stock specifications (nominal vs actual)
// ---------------------------------------------------------------------------

export const SHEET_KEYS = {
  'plywood:0.75': 'sheet-plywood-3-4',
  'plywood:0.5': 'sheet-plywood-1-2',
  'plywood:0.25': 'sheet-plywood-1-4',
  'plywood-ext:0.75': 'sheet-plywood-ext-3-4',
  'osb:0.4375': 'sheet-osb-7-16',
  'osb:0.46875': 'sheet-osb-15-32',
  'osb:0.5': 'sheet-osb-1-2',
  'mdf:0.75': 'sheet-mdf-3-4',
  'melamine:0.75': 'sheet-melamine-3-4',
  'hardboard:0.125': 'sheet-hardboard-1-8',
} as const;

export const SHEET_SPECS: Record<string, SheetStockSpec & { purchaseKey: string; label: string }> = {
  'plywood:0.75': {
    kind: 'sheet',
    material: 'plywood',
    thickness: 0.75,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-plywood-3-4',
    label: '3/4 in plywood, 4 x 8',
  },
  'plywood:0.5': {
    kind: 'sheet',
    material: 'plywood',
    thickness: 0.5,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-plywood-1-2',
    label: '1/2 in plywood, 4 x 8',
  },
  'plywood:0.25': {
    kind: 'sheet',
    material: 'plywood',
    thickness: 0.25,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-plywood-1-4',
    label: '1/4 in plywood, 4 x 8',
  },
  'plywood-ext:0.75': {
    kind: 'sheet',
    material: 'plywood-ext',
    thickness: 0.75,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-plywood-ext-3-4',
    label: '3/4 in exterior plywood, 4 x 8',
  },
  'osb:0.4375': {
    kind: 'sheet',
    material: 'osb',
    thickness: 0.4375,
    nominalWidth: 48,
    nominalLength: 96,
    // LP OSB Sheathing is listed at 47-7/8 x 95-7/8 (sized 1/8 in under nominal).
    actualWidth: 47.875,
    actualLength: 95.875,
    purchaseKey: 'sheet-osb-7-16',
    label: '7/16 in OSB sheathing, 4 x 8',
  },
  'osb:0.46875': {
    kind: 'sheet',
    material: 'osb',
    thickness: 0.46875,
    nominalWidth: 48,
    nominalLength: 96,
    // Home Depot 15/32 OSB listing (202084681): actual 0.451 in thick, 47.875 x 95.875 in.
    actualWidth: 47.875,
    actualLength: 95.875,
    purchaseKey: 'sheet-osb-15-32',
    label: '15/32 in OSB sheathing, 4 x 8',
  },
  'osb:0.5': {
    kind: 'sheet',
    material: 'osb',
    thickness: 0.5,
    nominalWidth: 48,
    nominalLength: 96,
    // Lowe's 1/2-in OSB listing (3602810) reports actual 0.483 in thick, 47.875 x 95.875 in.
    actualWidth: 47.875,
    actualLength: 95.875,
    purchaseKey: 'sheet-osb-1-2',
    label: '1/2 in OSB sheathing, 4 x 8',
  },
  'mdf:0.75': {
    kind: 'sheet',
    material: 'mdf',
    thickness: 0.75,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-mdf-3-4',
    label: '3/4 in MDF, 4 x 8',
  },
  'melamine:0.75': {
    kind: 'sheet',
    material: 'melamine',
    thickness: 0.75,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-melamine-3-4',
    label: '3/4 in melamine, 4 x 8',
  },
  'hardboard:0.125': {
    kind: 'sheet',
    material: 'hardboard',
    thickness: 0.125,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey: 'sheet-hardboard-1-8',
    label: '1/8 in hardboard, 4 x 8',
  },
};

export function sheetSpec(material: SheetMaterial, thickness: number): SheetStockSpec & { purchaseKey: string; label: string } {
  const key = `${material}:${thickness}`;
  const found = SHEET_SPECS[key];
  if (found) return found;
  const purchaseKey = SHEET_KEYS[key as keyof typeof SHEET_KEYS] ?? `sheet-${material}-${String(thickness).replace('.', '-')}`;
  return {
    kind: 'sheet',
    material,
    thickness,
    nominalWidth: 48,
    nominalLength: 96,
    actualWidth: 48,
    actualLength: 96,
    purchaseKey,
    label: `${thickness} in ${material}`,
  };
}

export function sheetPurchaseKey(material: SheetMaterial, thickness: number): string {
  return sheetSpec(material, thickness).purchaseKey;
}

export interface LinearSpec extends LinearStockSpec {
  purchaseKey: string;
  label: string;
}

/** Actual surfaced cross sections keyed by material + nominal trade size. */
export const NOMINAL_SECTIONS: Record<string, { thickness: number; width: number }> = {
  '1x2': { thickness: 0.75, width: 1.5 },
  '1x3': { thickness: 0.75, width: 2.5 },
  '1x4': { thickness: 0.75, width: 3.5 },
  '1x6': { thickness: 0.75, width: 5.5 },
  '2x2': { thickness: 1.5, width: 1.5 },
  '2x3': { thickness: 1.5, width: 2.5 },
  '2x4': { thickness: 1.5, width: 3.5 },
  '2x6': { thickness: 1.5, width: 5.5 },
  '2x8': { thickness: 1.5, width: 7.25 },
  '2x10': { thickness: 1.5, width: 9.25 },
  '2x12': { thickness: 1.5, width: 11.25 },
  '4x4': { thickness: 3.5, width: 3.5 },
  '6x6': { thickness: 5.5, width: 5.5 },
};

export const LINEAR_LENGTHS_BY_MATERIAL: Record<LinearMaterial, Record<string, number[]>> = {
  lumber: {
    '1x2': [96],
    '1x3': [96],
    '1x4': [96, 120],
    '1x6': [96, 120],
    '2x2': [96],
    '2x3': [96],
    '2x4': [96, 120, 144, 192],
    '2x6': [96, 120, 144, 192],
    '2x8': [96, 120, 144],
    '2x10': [96, 120, 144],
    '2x12': [96, 120, 144],
    '4x4': [96],
  },
  'treated-lumber': {
    '2x4': [96, 120, 144, 192],
    '2x6': [96, 120, 144, 192],
    '2x8': [96, 120, 144, 192],
    '2x10': [96, 120, 144, 192],
    '6x6': [96, 120, 144],
    '4x4': [96, 120, 144, 192],
  },
  cedar: {
    '1x4': [96],
    '1x6': [96],
    '2x2': [96],
    '2x4': [96],
  },
};

export function linearPurchaseKey(material: LinearMaterial, nominal: string, requiredLength: number): string {
  const lengths = LINEAR_LENGTHS_BY_MATERIAL[material]?.[nominal] ?? [96];
  const chosen = lengths.find((l) => l >= requiredLength - 1e-6) ?? lengths[lengths.length - 1];
  return `${material}-${nominal}-${chosen}`;
}

export function linearSpec(material: LinearMaterial, nominal: string, requiredLength: number): LinearSpec {
  const sec = NOMINAL_SECTIONS[nominal] ?? { thickness: 1.5, width: 3.5 };
  const key = linearPurchaseKey(material, nominal, requiredLength);
  const len = Number(key.split('-').pop());
  return {
    kind: 'linear',
    material,
    nominal,
    thickness: sec.thickness,
    width: sec.width,
    length: requiredLength,
    purchaseKey: key,
    label: `${material === 'cedar' ? 'Cedar' : material === 'treated-lumber' ? 'Treated' : 'Lumber'} ${nominal} x ${len} in`,
  };
}

export function nominalSection(nominal: string): { thickness: number; width: number } {
  return NOMINAL_SECTIONS[nominal] ?? { thickness: 1.5, width: 3.5 };
}

// ---------------------------------------------------------------------------
// Hardware / casters / slides helpers
// ---------------------------------------------------------------------------

export interface CasterMeta {
  key: string;
  label: string;
  /** per caster load rating, lb */
  capacityEachLb: number;
  mountingHeightIn: number;
  wheelDiameterIn: number;
  weightLb: number;
}

export const CASTER_OPTIONS: Record<string, CasterMeta> = {
  '3in': {
    key: 'caster-3in-swivel-lock',
    label: '3 in swivel locking caster set (4)',
    capacityEachLb: 220,
    mountingHeightIn: 4.0,
    wheelDiameterIn: 3.0,
    weightLb: 2.6,
  },
  '4in': {
    key: 'caster-4in-swivel-lock',
    label: '4 in swivel locking caster set (4)',
    capacityEachLb: 330,
    mountingHeightIn: 5.0,
    wheelDiameterIn: 4.0,
    weightLb: 3.4,
  },
  '5in-heavy': {
    key: 'caster-5in-heavy',
    label: '5 in heavy-duty locking caster set (4)',
    capacityEachLb: 500,
    mountingHeightIn: 6.5,
    wheelDiameterIn: 5.0,
    weightLb: 5.2,
  },
  '4.5in-owned': {
    key: 'caster-4.5in-owned',
    label: '4.5 in casters already owned (garage journey fixture)',
    capacityEachLb: 350,
    mountingHeightIn: 4.5,
    wheelDiameterIn: 3.5,
    weightLb: 2.8,
  },
};

export const CASTER_PARAM_OPTIONS = [
  { value: 'none', label: 'No casters (fixed feet)' },
  { value: '3in', label: '3 in swivel locking casters (220 lb each)' },
  { value: '4in', label: '4 in swivel locking casters (330 lb each)' },
  { value: '5in-heavy', label: '5 in heavy-duty locking casters (500 lb each)' },
  { value: '4.5in-owned', label: '4.5 in casters already owned (350 lb each; fixture, not purchased)' },
];

export function casterMeta(param: unknown): CasterMeta | null {
  if (typeof param !== 'string' || param === 'none') return null;
  return CASTER_OPTIONS[param] ?? null;
}

export const SLIDE_LENGTHS = [10, 12, 14, 16, 18, 20, 22];
export function slideKey(length: number): string {
  return `drawer-slide-${length}`;
}
export function pickSlideLength(interiorDepthIn: number): number {
  let chosen = SLIDE_LENGTHS[0];
  for (const l of SLIDE_LENGTHS) {
    if (l <= interiorDepthIn - 0.5 + 1e-6) chosen = l;
  }
  return chosen;
}

export const STORAGE_BIN_DIMS = { width: 16.5, depth: 11.75, height: 7.0, weightLb: 2.2 };

// ---------------------------------------------------------------------------
// Purchase catalog (sample estimates are explicitly marked; never live stock)
// ---------------------------------------------------------------------------

const VERIFIED_DATE = '2026-12-27';
const SEARCH = (q: string) => `https://www.lowes.com/search?searchTerm=${encodeURIComponent(q)}`;
const LOWES_SAMPLE = "Lowe's — sample estimate";
const SAMPLES = 'Sample catalog estimate (not live stock)';
const BLUM_HINGE_DOC = 'https://d2.blum.com/services/BEC003/concealedhinges_ep_dok_bus_%24sen-us_%24aof_%24v18.pdf';
const BLUM_RUNNER_DOC = 'https://d2.blum.com/services/BEC003/tdm563h_ma_dok_bus_%24sen-us_%24aof_%24v4.pdf';
const BLUM_LOCK_DOC = 'https://d2.blum.com/services/BEC003/tdmbmn_ep_dok_bus_%24sen-us_%24aof_%24v15.pdf';

function sheetItem(
  itemKey: string,
  name: string,
  material: SheetMaterial,
  thickness: number,
  nominalWidth: number,
  nominalLength: number,
  actualWidth: number,
  actualLength: number,
  price: number,
  searchTerm: string,
  extra: Partial<PurchaseCatalogItem> = {},
): PurchaseCatalogItem {
  return {
    itemKey,
    kind: 'sheet',
    name,
    department: 'Lumber & Building Materials',
    supplier: LOWES_SAMPLE,
    retailer: "Lowe's",
    store: 'Your local Lowe\'s (set in Preferences)',
    sourceUrl: SEARCH(searchTerm),
    price,
    priceConfidence: 'estimate',
    priceVerifiedAt: null,
    availability: 'unknown',
    availabilityCheckedAt: null,
    packQty: 1,
    packLabel: 'sheet',
    unit: 'sheet',
    material,
    thickness,
    nominalWidth,
    nominalLength,
    width: nominalWidth,
    length: nominalLength,
    actualWidth,
    actualLength,
    source: 'sample',
    notes: SAMPLES,
    ...extra,
  };
}

function linearItem(
  material: LinearMaterial,
  nominal: string,
  length: number,
  price: number,
  extra: Partial<PurchaseCatalogItem> = {},
): PurchaseCatalogItem {
  const sec = nominalSection(nominal);
  const matLabel = material === 'cedar' ? 'cedar' : material === 'treated-lumber' ? 'ground-contact pressure-treated' : 'lumber';
  const feet = length / 12;
  return {
    itemKey: `${material}-${nominal}-${length}`,
    kind: 'linear',
    name: `${nominal} x ${feet} ft ${matLabel}`,
    department: 'Lumber & Building Materials',
    supplier: LOWES_SAMPLE,
    retailer: "Lowe's",
    store: 'Your local Lowe\'s (set in Preferences)',
    sourceUrl: SEARCH(`${nominal}x${feet} ${material === 'treated-lumber' ? 'pressure treated ' : ''}${material === 'cedar' ? 'cedar ' : ''}lumber`),
    price,
    priceConfidence: 'estimate',
    priceVerifiedAt: null,
    availability: 'unknown',
    availabilityCheckedAt: null,
    packQty: 1,
    packLabel: 'board',
    unit: 'board',
    material,
    nominal,
    thickness: sec.thickness,
    width: sec.width,
    length,
    source: 'sample',
    notes: SAMPLES,
    ...extra,
  };
}

function item(
  itemKey: string,
  name: string,
  department: string,
  unit: string,
  price: number | null,
  extra: Partial<PurchaseCatalogItem> = {},
): PurchaseCatalogItem {
  return {
    itemKey,
    kind: 'item',
    name,
    department,
    supplier: LOWES_SAMPLE,
    retailer: "Lowe's",
    store: 'Your local Lowe\'s (set in Preferences)',
    sourceUrl: SEARCH(name),
    price,
    priceConfidence: price === null ? 'unknown' : 'estimate',
    priceVerifiedAt: null,
    availability: 'unknown',
    availabilityCheckedAt: null,
    packQty: 1,
    packLabel: unit,
    unit,
    source: 'sample',
    notes: SAMPLES,
    ...extra,
  };
}

export function buildDefaultCatalog(): PurchaseCatalogItem[] {
  const items: PurchaseCatalogItem[] = [];
  // Sheet goods
  items.push(
    sheetItem('sheet-plywood-3-4', '3/4 in x 4 ft x 8 ft sanded plywood', 'plywood', 0.75, 48, 96, 48, 96, 58.0, '3/4 4x8 sanded plywood'),
    sheetItem('sheet-plywood-1-2', '1/2 in x 4 ft x 8 ft plywood', 'plywood', 0.5, 48, 96, 48, 96, 46.0, '1/2 4x8 plywood'),
    sheetItem('sheet-plywood-1-4', '1/4 in x 4 ft x 8 ft plywood', 'plywood', 0.25, 48, 96, 48, 96, 28.0, '1/4 4x8 plywood'),
    sheetItem('sheet-plywood-ext-3-4', '3/4 in x 4 ft x 8 ft exterior plywood', 'plywood-ext', 0.75, 48, 96, 48, 96, 72.0, '3/4 4x8 exterior plywood'),
    sheetItem(
      'sheet-osb-7-16',
      '7/16 in x 4 ft x 8 ft OSB sheathing',
      'osb',
      0.4375,
      48,
      96,
      47.875,
      95.875,
      19.5,
      '7/16 4x8 OSB sheathing',
      {
        notes:
          'Sample estimate. Nominal 4x8; actual panel size modeled as 47-7/8 x 95-7/8 per LP OSB Sheathing published panel size (sized 1/8 in under nominal for spacing). Confirm the exact product you buy.',
        grade: 'Sheathing span rating (confirm panel rating for application)',
        exposure: 'Exterior above grade / protected per manufacturer',
      },
    ),
    sheetItem(
      'sheet-osb-15-32',
      '15/32 in x 4 ft x 8 ft OSB sheathing (actual 0.451 x 47.875 x 95.875 in)',
      'osb',
      0.46875,
      48,
      96,
      47.875,
      95.875,
      21.5,
      '15/32 4x8 OSB sheathing',
      {
        notes:
          'Identity and actual size checked against Home Depot listing 202084681 (15/32 in. OSB Sheathing, Actual 0.451 in x 47-7/8 in x 95-7/8 in) on 2026-12-27 via search/index snapshot; price shown $21.50 is a sample planning estimate, NOT a verified checkout price. Local stock unknown.',
        productNumber: '202084681',
        sourceUrl:
          'https://www.homedepot.com/p/15-32-in-OSB-Sheathing-Common-15-32-in-x-4-ft-x-8-ft-Actual-0-451-in-x-47-875-in-x-95-875-in-512977/202084681',
        supplier: 'Home Depot (identity verified via listing snapshot; price is estimate)',
        priceConfidence: 'estimate',
        grade: 'OSB sheathing (confirm span rating for wall/roof application)',
        exposure: 'Exterior above grade / protected per manufacturer',
      },
    ),
    sheetItem(
      'sheet-osb-1-2',
      "1/2 in x 4 ft x 8 ft OSB sheathing (Lowe's listing actual 0.483 x 47.875 x 95.875 in)",
      'osb',
      0.5,
      48,
      96,
      47.875,
      95.875,
      23.5,
      '1/2 4x8 OSB sheathing',
      {
        notes:
          "Modeled nominal thickness is 1/2 in; Lowe's listing 3602810 (LP OSB Sheathing 1/2 CAT PS2-10) snippet reports actual 0.483 x 47-7/8 x 95-7/8 in. Price $23.50 is a sample planning estimate, NOT verified; local stock unknown. Thickness difference 0.017 in is real — confirm the exact panel and recheck connections/fasteners when substituting.",
        productNumber: '3602810',
        sourceUrl: 'https://www.lowes.com/pd/OSB-Sheathing-1-2-CAT-PS2-10-OSB-Sheathing-Application-as-4-x-8/3602810',
        supplier: "Lowe's (identity via listing snippet; price is estimate)",
        priceConfidence: 'estimate',
        grade: 'OSB sheathing PS2-10 (confirm span rating/application)',
        exposure: 'Exterior above grade / protected per manufacturer',
      },
    ),
    sheetItem('sheet-mdf-3-4', '3/4 in x 4 ft x 8 ft MDF', 'mdf', 0.75, 48, 96, 48, 96, 44.0, '3/4 4x8 MDF'),
    sheetItem('sheet-melamine-3-4', '3/4 in x 4 ft x 8 ft melamine', 'melamine', 0.75, 48, 96, 48, 96, 62.0, '3/4 4x8 melamine'),
    sheetItem('sheet-hardboard-1-8', '1/8 in x 4 ft x 8 ft hardboard', 'hardboard', 0.125, 48, 96, 48, 96, 12.0, '1/8 4x8 hardboard'),
  );

  // Dimensional lumber: estimates for planning
  const lumberPrices: Record<string, Record<string, number>> = {
    lumber: { '1x4': 8.2, '1x6': 12.5, '2x2': 3.45, '2x4': 4.25, '2x6': 7.5, '2x8': 11.5, '2x10': 17.5, '2x12': 24.0, '4x4': 14.5 },
    'treated-lumber': { '2x4': 5.95, '2x6': 9.75, '4x4': 17.95 },
    cedar: { '1x4': 14.0, '1x6': 21.0, '2x2': 9.5, '2x4': 15.0 },
  };
  for (const [material, byNominal] of Object.entries(lumberPrices)) {
    for (const [nominal, lengths] of Object.entries(LINEAR_LENGTHS_BY_MATERIAL[material as LinearMaterial])) {
      const base = byNominal[nominal] ?? 6;
      for (const len of lengths) {
        const factor = len === 96 ? 1 : len === 120 ? 1.42 : len === 144 ? 1.78 : 2.55;
        items.push(linearItem(material as LinearMaterial, nominal, len, Math.round(base * factor * 100) / 100, material === 'treated-lumber' && ['2x8','2x10','6x6'].includes(nominal) ? { price:null, priceConfidence:'unknown', grade:'Unverified — confirm exact grade and species', notes:'Planning stock size only; not a verified listing or availability.' } : {}));
      }
    }
  }

  // Real, verified-identity product entries (price/availability unknown unless checked live).
  items.push(
    linearItem('treated-lumber', '2x4', 96, 5.95, {
      itemKey: 'treated-2x4-96-verified',
      name: "Top Choice #2 Prime Pressure Treated Lumber 2 x 4 x 8 ft (actual 1.5 x 3.5 x 96 in)",
      supplier: "Lowe's (product identity verified; price not captured)",
      store: "Lowe's (store availability varies)",
      productNumber: '50200683',
      sourceUrl:
        'https://www.lowes.com/pd/Top-Choice-2-Prime-Pressure-Treated-Lumber-Common-2-x-4-x-8-Actual-1-5-in-x-3-5-in-x-96-in/50200683',
      price: null,
      priceConfidence: 'unknown',
      priceVerifiedAt: null,
      availability: 'unknown',
      availabilityCheckedAt: null,
      treatment: 'Pressure treated (confirm ground-contact rating for intended use)',
      exposure: 'Exterior / ground contact — confirm end use',
      grade: '#2 Prime',
      source: 'edited',
      substitutionGroup: 'lumber-2x4-96',
      notes: `Identity and actual dimensions checked against Lowe's product page on ${VERIFIED_DATE}. Price and store stock were not available in the retrieved page and remain unknown.`,
    }),
    linearItem('lumber', '2x4', 96, 4.25, {
      itemKey: 'lumber-2x4-96-lowes-verified',
      name: "2 in x 4 in x 8 ft lumber (actual 1.5 x 3.5 x 96 in)",
      supplier: "Lowe's (product identity verified; price not captured)",
      store: "Lowe's (store availability varies)",
      productNumber: '1000028713',
      sourceUrl: 'https://www.lowes.com/pd/Common-2-in-x-4-in-x-8-ft-Actual-1-5-in-x-3-5-in-x-8-ft-Lumber/1000028713',
      price: null,
      priceConfidence: 'unknown',
      priceVerifiedAt: null,
      availability: 'unknown',
      availabilityCheckedAt: null,
      grade: 'Stud / common (confirm grade)',
      source: 'edited',
      substitutionGroup: 'lumber-2x4-96',
      notes: `Product identity and actual dimensions checked against Lowe's product page on ${VERIFIED_DATE}. Price and store stock remain unknown.`,
    }),
  );

  // Drawer slides — sample estimates, full-extension ball bearing pairs
  const slidePrices: Record<number, number> = { 10: 13.98, 12: 14.98, 14: 15.98, 16: 16.98, 18: 17.98, 20: 19.48, 22: 20.98 };
  for (const l of SLIDE_LENGTHS) {
    items.push(
      item(`drawer-slide-${l}`, `${l} in full-extension ball-bearing drawer slide pair (100 lb class)`, 'Hardware', 'pair', slidePrices[l], {
        capacityLb: 100,
        substitutionGroup: 'drawer-slide',
        motionHardware: { role: 'runner', family: 'generic-ball-bearing-slide', sellUnit: 'pair', handedness: 'left-right', nominalLengthIn: l, evidence: 'planning-reference' },
        notes: `${SAMPLES}. Verify load class, side-mount/undermount type and cabinet depth before buying.`,
      }),
    );
  }
  items.push(
    item('drawer-pull', 'Drawer pull, 3 in center-to-center', 'Hardware', 'each', 5.5, { substitutionGroup: 'drawer-pull' }),
    item('cabinet-hinge-pair', 'Soft-close overlay cabinet hinge pair', 'Hardware', 'pair', 11.5, { substitutionGroup: 'cabinet-hinge', motionHardware: { role: 'hinge', family: 'generic-overlay-hinge', sellUnit: 'pair', handedness: 'universal', evidence: 'planning-reference' } }),
    item('blum-clip-top-155-71b7550', 'Blum CLIP top BLUMOTION 155 deg concealed hinge 71B7550 (planning reference pair)', 'Hardware', 'pair', 16.98, {
      substitutionGroup: 'cabinet-hinge',
      productNumber: '71B7550',
      motionHardware: { role: 'hinge', family: 'blum-clip-top-155', sellUnit: 'pair', handedness: 'universal', evidence: 'manufacturer-identity',
        document: { url: BLUM_HINGE_DOC + '#page=13', title: 'Blum Concealed Hinges (US, 2025, v18)', page: '13', retrievedAt: '2026-12-28', model: '71B7550', scope: 'Identity, zero protrusion / mounting plate family only. Configuration and hole schedule not approved.' },
        requires: [{ role: 'mounting-plate', family: 'blum-clip-top-155', sellUnit: 'each', handedness: 'universal', qtyPerUnit: 2 }] },
      notes: 'PLANNING REFERENCE ONLY - values summarized as 155 deg opening, concealed 35 mm cup, overlay mounting; sample estimate. Current manufacturer installation instructions, drilling pattern, door thickness/weight limits, overlay table and fastener schedule have NOT been verified in this build. Verify the actual product label/instructions before drilling, ordering or claiming fit.',
    }),
    item('side-mount-runner-18', '18 in side-mount ball-bearing drawer runner pair, 100 lb class (planning reference)', 'Hardware', 'pair', 17.98, {
      capacityLb: 100,
      substitutionGroup: 'drawer-slide',
      motionHardware: { role: 'runner', family: 'generic-side-mount-18', sellUnit: 'pair', handedness: 'left-right', nominalLengthIn: 18, evidence: 'planning-reference' },
      notes: 'PLANNING REFERENCE ONLY - 18 in nominal length, side-mount, 100 lb class full-extension claim summarized from generic listings; sample estimate. Verify current manufacturer instructions, screw pattern, side clearance (typically 1/2 in each side class), travel and load/cycle ratings before machining or ordering.',
    }),
    item('blum-tandem-563h-18', 'Blum TANDEM 563H 18 in full-extension undermount runner pair, 100 lb class (planning reference)', 'Hardware', 'pair', 42.0, {
      capacityLb: 100,
      substitutionGroup: 'drawer-slide',
      productNumber: '563H4570B',
      motionHardware: { role: 'runner', family: 'blum-tandem-563h', sellUnit: 'pair', handedness: 'left-right', nominalLengthIn: 18, evidence: 'manufacturer-identity',
        document: { url: BLUM_RUNNER_DOC + '#page=4', title: 'TANDEM plus BLUMOTION 563H/563 US installation instructions (v4, ©2016)', page: '4', retrievedAt: '2026-12-28', model: '563H4570B', scope: 'Runner identity, frameless mounting and distinct left/right locking devices; actual cabinet substrate, hole schedule and clearance remain unverified.' },
        requires: [{ role: 'locking-device', family: 'blum-tandem-563h', sellUnit: 'each', handedness: 'left', qtyPerUnit: 1 }, { role: 'locking-device', family: 'blum-tandem-563h', sellUnit: 'each', handedness: 'right', qtyPerUnit: 1 }] },
      notes: 'PLANNING REFERENCE ONLY - 18 in nominal length, undermount, 100 lb class full-extension reference; sample estimate. Current manufacturer instructions, locking-device drilling positions, drawer bottom groove/notch dimensions, side clearance and load/cycle ratings have NOT been verified in this build. Verify before machining or ordering.',
    }),
    item('blum-clip-plate-173h7100', 'Blum CLIP 0 mm cam-adjustable wing mounting plate 173H7100 (each)', 'Hardware', 'each', null, {
      productNumber: '173H7100', sourceUrl: BLUM_HINGE_DOC + '#page=49',
      motionHardware: { role: 'mounting-plate', family: 'blum-clip-top-155', sellUnit: 'each', handedness: 'universal', plateHeightMm: 0, evidence: 'manufacturer-identity',
        document: { url: BLUM_HINGE_DOC + '#page=49', title: 'Blum Concealed Hinges (US, 2025, v18)', page: '49', retrievedAt: '2026-12-28', model: '173H7100', scope: 'Catalog plate identity only; actual overlay, setback and screw selection remain held.' } },
      notes: 'Manufacturer catalog identity, not a verified retailer pack or price. Confirm exact overlay/plate height, substrate and mounting instructions before ordering or drilling.',
    }),
    ...(['left', 'right'] as const).map(handedness => {
      const model = handedness === 'left' ? 'T51.1801L' : 'T51.1801R';
      return item(`blum-tandem-lock-${handedness}`, `Blum TANDEM 563 standard locking device ${model} (each)`, 'Hardware', 'each', null, {
        productNumber: model, sourceUrl: BLUM_LOCK_DOC + '#page=29',
        motionHardware: { role: 'locking-device', family: 'blum-tandem-563h', sellUnit: 'each', handedness, evidence: 'manufacturer-identity',
          document: { url: BLUM_LOCK_DOC + '#page=29', title: 'Blum TANDEM plus BLUMOTION (US, v15)', page: '29', retrievedAt: '2026-12-28', model, scope: 'Standard left/right locking-device identity; cabinet fit and full fastening specification not verified.' } },
        notes: 'Manufacturer catalog identity only; price and local availability unknown. Confirm actual fit and complementary runner/locking device.',
      });
    }),
    item('leveling-foot-set4', 'Adjustable leveling feet / glides, set of 4 (planning reference, approx. 1 in adjust range)', 'Hardware', 'set', 18.98, {
      capacityLb: 250,
      motionHardware: { role: 'leveling-foot', family: 'generic-adjustable-foot', sellUnit: 'set', handedness: 'universal', evidence: 'planning-reference' },
      notes: 'PLANNING REFERENCE ONLY - sample estimate for four adjustable feet/glides; actual thread, base diameter, adjustment range and load rating must be confirmed against the product purchased and the measured floor slope.',
    }),
    item('utility-hinge-pair', 'Exterior utility hinge pair', 'Hardware', 'pair', 8.5, { substitutionGroup: 'utility-hinge', motionHardware: { role: 'hinge', family: 'generic-utility-hinge', sellUnit: 'pair', handedness: 'universal', evidence: 'planning-reference' } }),
    item('lid-stay-pair', 'Lid support stay pair', 'Hardware', 'pair', 16.0),
    item('hasp-latch', 'Zinc hasp latch', 'Hardware', 'each', 9.5),
    item('utility-pull', 'Utility handle, 4 in', 'Hardware', 'each', 6.5, { substitutionGroup: 'utility-pull' }),
    item('shelf-pins-4pk', 'Shelf pins, 4-pack', 'Hardware', 'pack', 3.25),
    item('storage-bin-medium', 'Medium removable storage bin (approx. 16.5 x 11.75 x 7 in)', 'Storage & Organization', 'each', 8.98, {
      weightLb: STORAGE_BIN_DIMS.weightLb,
      capacityLb: 20,
      notes: `${SAMPLES}. Bin size is adjusted to fit the bay; confirm actual bin dimensions before buying.`,
    }),
    item('caster-3in-swivel-lock', '3 in swivel locking caster set (4 casters, 220 lb each)', 'Hardware', 'set', 27.98, {
      motionHardware: { role: 'caster', family: 'generic-caster-set-3in', sellUnit: 'set', handedness: 'universal', evidence: 'planning-reference' },
      capacityLb: 220,
      casterHeightIn: 4.0,
      wheelDiameterIn: 3.0,
      weightLb: 10.4,
      substitutionGroup: 'caster-set',
    }),
    item('caster-4in-swivel-lock', '4 in swivel locking caster set (4 casters, 330 lb each)', 'Hardware', 'set', 39.98, {
      motionHardware: { role: 'caster', family: 'generic-caster-set-4in', sellUnit: 'set', handedness: 'universal', evidence: 'planning-reference' },
      capacityLb: 330,
      casterHeightIn: 5.0,
      wheelDiameterIn: 4.0,
      weightLb: 13.6,
      substitutionGroup: 'caster-set',
    }),
    item('caster-5in-heavy', '5 in heavy-duty swivel locking caster set (4 casters, 500 lb each)', 'Hardware', 'set', 74.0, {
      motionHardware: { role: 'caster', family: 'generic-caster-set-5in', sellUnit: 'set', handedness: 'universal', evidence: 'planning-reference' },
      capacityLb: 500,
      casterHeightIn: 6.5,
      wheelDiameterIn: 5.0,
      weightLb: 20.8,
      substitutionGroup: 'caster-set',
    }),
    item('pocket-hole-screws-100', 'Pocket-hole screws, 100 ct (1-1/4 in)', 'Hardware', 'box', 24.98),
    item('wood-glue-16oz', 'Interior wood glue, 16 oz', 'Hardware', 'bottle', 5.98),
    item('exterior-glue-16oz', 'Exterior waterproof wood glue, 16 oz', 'Hardware', 'bottle', 8.98),
    item('exterior-screws-5lb', 'Exterior coated construction screws, 5 lb box (1-5/8 in and 2-1/2 in as listed)', 'Hardware', 'box', 39.98, {
      notes: `${SAMPLES}. Verify length, coating and head type for each connection.`,
    }),
    item('structural-screws-50', 'Structural / ledger screws, 50 ct (length per connection)', 'Hardware', 'box', 18.5),
    item('anti-tip-kit', 'Anti-tip furniture wall anchor kit', 'Hardware', 'kit', 8.98),
    item('planter-liner-roll', 'Non-woven geotextile / planter liner roll', 'Lawn & Garden', 'roll', 14.98),
    item('potting-mix-2cf', 'Potting mix, 2 cu ft bag', 'Lawn & Garden', 'bag', 13.98, { coverageSqFt: 2, notes: '2 cu ft bag; estimate.' }),
    item('drainage-gravel-0.5cf', 'Drainage gravel, 0.5 cu ft bag', 'Lawn & Garden', 'bag', 5.48, { notes: '0.5 cu ft bag; estimate.' }),
    item('roofing-underlayment-roll', 'Roofing underlayment / felt, 1 roll (approx. 400 sq ft cover)', 'Building Materials', 'roll', 34.98, {
      coverageSqFt: 400,
    }),
    item('architectural-shingles-bundle', 'Architectural shingles, 1 bundle (approx. 33.3 sq ft cover)', 'Building Materials', 'bundle', 38.0, {
      coverageSqFt: 33.3,
      notes: 'Bundle count is computed with waste and rounded up. Confirm shingle line coverage and starter/ridge requirements.',
    }),
    item('drip-edge-10ft', 'Drip edge, 10 ft stick', 'Building Materials', 'each', 12.0),
    item('exterior-caulk-tube', 'Exterior paintable sealant, 10 oz tube', 'Paint', 'tube', 8.98),
    item('vent-louver-2in', '2 in round louvered vent (optional vent insert)', 'Hardware', 'each', 5.98),
    item('exterior-door-36x80', '36 x 80 in exterior shed door (slab or prehung — confirm handing and jamb)', 'Doors & Windows', 'each', 229.0, {
      substitutionGroup: 'shed-door',
      notes: `${SAMPLES}. Confirm rough opening, handing, threshold/flashing and local wind-rated door requirements. Door is purchased, not cut from sheet goods.`,
    }),
    item('andersen-100-sh-2030', 'Andersen 100 Series single-hung window 2030 (size reference; frame option not selected)', 'Doors & Windows', 'each', null, {
      supplier: 'Andersen Windows (manufacturer sizing reference)', retailer: undefined, store: undefined,
      sourceUrl: 'https://www.andersenwindows.com/-/media/Project/AndersenCorporation/AndersenWindows/AndersenWindows/files/technical-docs/sizing/sizing-windows--100series-hung.pdf',
      notes: '2024–25 sizing guide pp. 1, 3, retrieved 2026-12-28. Frame 23.5 × 35.5 in, min RO 24 × 36 in for flange frame configurations. No exact SKU/finish/glazing, store listing, price, availability, fastener or application approval verified. No substitute without opening review.',
    }),
    item('andersen-100-sh-3030', 'Andersen 100 Series single-hung window 3030 (size reference; frame option not selected)', 'Doors & Windows', 'each', null, {
      supplier: 'Andersen Windows (manufacturer sizing reference)', retailer: undefined, store: undefined,
      sourceUrl: 'https://www.andersenwindows.com/-/media/Project/AndersenCorporation/AndersenWindows/AndersenWindows/files/technical-docs/sizing/sizing-windows--100series-hung.pdf',
      notes: '2024–25 sizing guide pp. 1, 3, retrieved 2026-12-28. Frame 35.5 × 35.5 in, min RO 36 × 36 in for flange frame configurations. No exact SKU/finish/glazing, store listing, price, availability, fastener or application approval verified. No substitute without opening review.',
    }),
    item('fox-icf-6-straight', 'Fox Blocks 6-in core straight form (size reference)', 'Building Materials', 'each', null, {
      supplier:'Fox Blocks (manufacturer reference)', retailer:undefined, store:undefined,
      sourceUrl:'https://www.foxblocks.com/products/series', notes:'Manufacturer series page retrieved 2026-12-28. Form width 11.25 in, length 48 in, nominal course 16 in. Price, stock, closure, tie details and field cuts unresolved.',
    }),
    item('fox-icf-6-corner', 'Fox Blocks 6-in core 90-degree corner form (size reference)', 'Building Materials', 'each', null, {
      supplier:'Fox Blocks (manufacturer reference)', retailer:undefined, store:undefined,
      sourceUrl:'https://www.foxblocks.com/products/series', notes:'Manufacturer series page retrieved 2026-12-28. 38 in long leg, 22 in return, form width 11.25 in. Confirm selected corner orientation, exact SKU, price and stock; no capacity asserted.',
    }),
    item('basalite-cmu-8x8x16', 'Basalite 8 x 8 x 16 nominal standard hollow CMU (size reference)', 'Building Materials', 'each', null, {
      supplier: 'Basalite (manufacturer size reference)', retailer: undefined, store: undefined,
      sourceUrl: 'https://basalite.com/resources/washington-oregon-concrete-products-catalog/#page=33',
      weightLb:40, notes: '2025 WA/OR catalog pp. 62–63: 15.625 × 7.625 × 7.625 in actual; nominal 40 lb/unit. Regional availability, exact local SKU, end detail, price and site suitability unverified.',
    }),
    item('basalite-cmu-8x8x8', 'Basalite 8 x 8 x 8 nominal half hollow CMU (size reference)', 'Building Materials', 'each', null, {
      supplier: 'Basalite (manufacturer size reference)', retailer: undefined, store: undefined,
      sourceUrl: 'https://basalite.com/resources/washington-oregon-concrete-products-catalog/#page=33',
      weightLb:22, notes: '2025 WA/OR catalog pp. 62–63: 7.625 × 7.625 × 7.625 in actual; nominal 22 lb/unit. Regional availability, exact local SKU, end detail, price and site suitability unverified.',
    }),
    item('concrete-mix-80lb', 'Concrete mix, 80 lb bag (approx. 0.6 cu ft yield)', 'Building Materials', 'bag', 6.98, {
      notes: `${SAMPLES}. Bag yield is approximate; follow bag instructions and local slab/footing requirements. Ready-mix delivery may be more practical for larger slabs.`,
    }),
    item('paver-base-0.5cf', 'Paver base / compacted gravel, 0.5 cu ft bag', 'Building Materials', 'bag', 5.48, { notes: 'Sample estimate for a 4 in compacted base.' }),
    item('flashing-roll-4in', '4 in x 50 ft self-adhesive flashing tape', 'Building Materials', 'roll', 21.98, { notes: 'Sill sealer / flashing allowance.' }),
    item('supplier-panel-cut', "Store panel-saw straight cut (explicit outsourced cut allowance)", 'Lumber & Building Materials', 'cut', 5.0, {
      notes: 'Assumption: $5 per straight cut and availability of a store panel-saw service must be confirmed with your local Lowe\'s. Used only when supplier cuts are explicitly allowed; counted separately from field cuts.',
      sourceUrl: undefined,
    }),
    item('caster-4.5in-owned', '4.5 in casters already owned (garage journey fixture — not for purchase)', 'Hardware', 'set', null, {
      motionHardware: { role: 'caster', family: 'synthetic-owned-caster-set', sellUnit: 'set', handedness: 'universal', evidence: 'planning-reference' },
      capacityLb: 350,
      casterHeightIn: 4.5,
      wheelDiameterIn: 3.5,
      weightLb: 11.2,
      supplier: 'Already owned (synthetic journey fixture)',
      availability: 'unavailable',
      notes: 'Synthetic fixture representing casters the user already owns; mounting height 4.5 in, 350 lb each. Not a real product and not for purchase.',
      sourceUrl: undefined,
    }),
    // Round 3 envelope, water-management and insulation planning items (sample estimates only; confirm exact products/coverage/permeance).
    item('exterior-siding-panel-32sf', 'Exterior lap siding allowance, 32 sq ft cover per bundled panel/kit (estimate)', 'Building Materials', 'bundle', 42.0, { coverageSqFt: 32, notes: `${SAMPLES}. Not a specific product or fire/weather rating. Confirm cladding product, WRB compatibility, fastener schedule and clearances.` }),
    item('wrb-housewrap-3x100', 'Weather-resistive barrier / housewrap roll, 3 ft x 100 ft (300 sq ft nominal)', 'Building Materials', 'roll', 39.98, { coverageSqFt: 300, notes: `${SAMPLES}. 300 sq ft nominal; laps, cap treatment and tape reduce net coverage (waste factor applied). Not roof underlayment and not window head flashing.` }),
    item('mineral-wool-r15-batt', 'Mineral-wool batt insulation, R-15, 3.5 in thick (approx. 88 sq ft bag)', 'Building Materials', 'bag', 68.0, { coverageSqFt: 88.1, notes: `${SAMPLES}. R-15 cavity insulation planning value for 2x4 wall; confirm manufacturer coverage, friction fit, fire/exposure limits and local code.` }),
    item('mineral-wool-r23-batt', 'Mineral-wool batt insulation, R-23, 5.5 in thick (approx. 88 sq ft bag)', 'Building Materials', 'bag', 82.0, { coverageSqFt: 88.1, notes: `${SAMPLES}. R-23 cavity insulation planning value for 2x6 roof/floor; confirm product data and vented/unvented assembly listing.` }),
    item('air-barrier-membrane-400sf', 'Air-barrier / vapor-retarding membrane roll, approx. 400 sq ft nominal', 'Building Materials', 'roll', 95.0, { coverageSqFt: 400, notes: `${SAMPLES}. Variable-permeance/Class II screening allowance only; no single vapor barrier suits every climate. Confirm product permeance, seam tape and continuity details.` }),
    item('interior-plywood-panel-32sf', 'Interior 1/2 in plywood wall/ceiling finish panel, 32 sq ft (4 x 8 ft nominal)', 'Lumber & Building Materials', 'sheet', 36.0, { coverageSqFt: 32, notes: `${SAMPLES}. Finish panel planning allowance; adds dead load and may affect fire rating. Not pre-cut by this envelope line item.` }),
    item('drywall-1-2-4x8', '1/2 in drywall panel, 4 x 8 ft (32 sq ft)', 'Building Materials', 'sheet', 16.5, { coverageSqFt: 32, notes: `${SAMPLES}. Alternative interior finish; confirm fire rating, fastener and finish requirements.` }),
    item('eps-rigid-1in-4x8', 'Rigid EPS foam board, 1 in x 4 x 8 ft (32 sq ft, R-4 nominal)', 'Building Materials', 'sheet', 24.0, { coverageSqFt: 32, notes: `${SAMPLES}. Continuous insulation planning allowance; confirm product R-value, permeance, thermal barrier/ignition and fastening requirements.` }),
    item('eps-rigid-2in-4x8', 'Rigid EPS foam board, 2 in x 4 x 8 ft (32 sq ft, R-8 nominal)', 'Building Materials', 'sheet', 41.0, { coverageSqFt: 32, notes: `${SAMPLES}. Continuous insulation planning allowance; thicker exterior foam shifts openings/cladding and requires jamb extensions and flashing adjustments.` }),
    item('pond-liner-45mil-8x10', '45 mil EPDM pond liner, 8 x 10 ft (80 sq ft)', 'Lawn & Garden', 'each', 75.0, { coverageSqFt: 80, notes: `${SAMPLES}. Impermeable reservoir liner allowance; confirm material safety for intended plants/edible use, folds, seams and protection from punctures.` }),
    item('overflow-bulkhead-kit', 'Reservoir overflow bulkhead / through-wall outlet kit', 'Lawn & Garden', 'kit', 18.0, { notes: `${SAMPLES}. Confirm sealing to the liner, open fail-safe overflow elevation and discharge away from wood/foundation.` }),
    item('planter-reservoir-fabric-roll', 'Capillary wick / reservoir separation fabric roll', 'Lawn & Garden', 'roll', 22.0, { notes: `${SAMPLES}. Self-watering planter wicking allowance; verify wicking performance, aeration and root-zone suitability.` }),
  );

  // Round 2 connection library, fastener takeoff and floor-transition items.
  for (const it of connectionCatalogItems()) items.push(it);

  // Deduplicate by itemKey (real verified overrides appended later win).
  const map = new Map<string, PurchaseCatalogItem>();
  for (const it of items) map.set(it.itemKey, it);
  return Array.from(map.values());
}

export function catalogByKey(catalog: PurchaseCatalogItem[]): Map<string, PurchaseCatalogItem> {
  return new Map(catalog.map((c) => [c.itemKey, c]));
}

export function resolveCatalogItem(catalog: Map<string, PurchaseCatalogItem>, requestedKey: string, substitutes?: Record<string, string>): PurchaseCatalogItem | undefined {
  const alt = substitutes?.[requestedKey];
  return (alt ? catalog.get(alt) : undefined) ?? catalog.get(requestedKey);
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

export const TOOL_CATALOG: ToolCatalogItem[] = [
  { id: 'tape-measure', name: 'Tape measure & pencil', capability: 'Layout and check measurements', typicalUse: 'Every step', ownedByDefault: true },
  { id: 'circular-saw', name: 'Circular saw', capability: 'Crosscut lumber and sheet goods with a straight edge; bevel cuts', typicalUse: 'Plates, studs, sheathing crosscuts', ownedByDefault: true },
  { id: 'jigsaw', name: 'Jigsaw', capability: 'Curved and opening cutouts in sheet goods', typicalUse: 'Door openings, ventilation cutouts', ownedByDefault: true },
  { id: 'table-saw', name: 'Table saw', capability: 'Rip sheet goods and lumber accurately', typicalUse: 'Ripping panels to width', ownedByDefault: false },
  { id: 'track-saw', name: 'Track saw / rip guide', capability: 'Guided ripping and crosscutting of sheet goods', typicalUse: 'Ripping panels when no table saw is available', ownedByDefault: false },
  { id: 'miter-saw', name: 'Miter saw', capability: 'Repeatable square crosscuts of dimensional lumber', typicalUse: 'Studs, plates, rafters', ownedByDefault: true },
  { id: 'drill-driver', name: 'Drill/driver', capability: 'Drilling and driving screws', typicalUse: 'Every connection', ownedByDefault: true },
  { id: 'impact-driver', name: 'Impact driver', capability: 'High-torque driving of structural and exterior screws', typicalUse: 'Framing and sheathing', ownedByDefault: true },
  { id: 'pocket-hole-jig', name: 'Pocket-hole jig', capability: 'Angled pocket joints in lumber and panels', typicalUse: 'Face frames, aprons, carcass joinery', ownedByDefault: true },
  { id: 'clamps', name: 'Bar clamps / spring clamps (4+)', capability: 'Holding parts during assembly and glue-up', typicalUse: 'Carcass, doors, glue-ups', ownedByDefault: true },
  { id: 'square', name: 'Framing square / speed square', capability: 'Square layout and checking', typicalUse: 'Framing, layout', ownedByDefault: true },
  { id: 'level', name: 'Spirit level (2 ft)', capability: 'Plumb and level checks', typicalUse: 'Sheds, shelving, wall cabinets', ownedByDefault: true },
  { id: 'sander', name: 'Random-orbit sander', capability: 'Surface prep and edge easing', typicalUse: 'Finish prep', ownedByDefault: true },
  { id: 'nailer', name: 'Brad nailer (optional)', capability: 'Fast trim and thin panels', typicalUse: 'Trim and sheathing (screws may substitute)', ownedByDefault: false },
  { id: 'foam-board', name: 'Rigid foam board (cutting surface)', capability: 'Supports sheet goods for circular-saw crosscuts', typicalUse: 'Cutting sheet goods on the ground', ownedByDefault: false },
  { id: 'sawhorses', name: 'Sawhorses (2)', capability: 'Supporting lumber and panels while cutting', typicalUse: 'Cutting and assembly', ownedByDefault: true },
  { id: 'ladder', name: 'Step ladder', capability: 'Safe access to roof and upper framing', typicalUse: 'Shed roof and wall sheathing', ownedByDefault: true },
  { id: 'caulk-gun', name: 'Caulk gun', capability: 'Applying sealant and adhesive', typicalUse: 'Exterior sealing', ownedByDefault: true },
];

export const DEFAULT_TOOL_IDS = TOOL_CATALOG.filter((t) => t.ownedByDefault).map((t) => t.id);
export const SHED_PROMPT_TOOL_IDS = ['tape-measure', 'circular-saw', 'drill-driver', 'square'];

export function toolName(id: string): string {
  return TOOL_CATALOG.find((t) => t.id === id)?.name ?? id;
}

// ---------------------------------------------------------------------------
// Existing-object quick-add presets
// ---------------------------------------------------------------------------

const zeroClear = { front: 0, back: 0, left: 0, right: 0, top: 0 };

export interface ExistingObjectPreset {
  key: string;
  name: string;
  category: string;
  width: number;
  depth: number;
  height: number;
  clearance: { front: number; back: number; left: number; right: number; top: number };
  notes?: string;
  /** base elevation above floor (for wall-mounted items, figures, etc.) */
  elevation?: number;
  aliases?: string[];
  referenceOnly?: boolean;
  owned?: boolean;
  dimensionConfidence?: 'verified' | 'typical' | 'measured' | 'custom';
  source?: string;
  color?: string;
  meta?: Record<string, string | number | boolean>;
}

export const EXISTING_OBJECT_PRESETS: ExistingObjectPreset[] = [
  {
    key: 'tool-chest',
    name: 'Rolling tool chest',
    category: 'Tools & equipment',
    width: 41,
    depth: 18,
    height: 37,
    clearance: { ...zeroClear, front: 30, left: 6, right: 6 },
    notes: 'Layout dimensions from a typical 41 in rolling chest — measure yours.',
  },
  {
    key: 'water-heater',
    name: 'Water heater (50 gal)',
    category: 'Appliance',
    width: 22,
    depth: 22,
    height: 60,
    clearance: { front: 36, back: 2, left: 2, right: 2, top: 12 },
    notes: 'Clearances are example planning values — verify manufacturer instructions and code.',
  },
  {
    key: 'furnace',
    name: 'Garage furnace / air handler',
    category: 'Appliance',
    width: 24,
    depth: 28,
    height: 60,
    clearance: { front: 36, back: 6, left: 6, right: 6, top: 6 },
    notes: 'Service clearances are examples — verify manufacturer label.',
  },
  {
    key: 'bicycle',
    name: 'Bicycle',
    category: 'Vehicle',
    width: 68,
    depth: 22,
    height: 42,
    clearance: { ...zeroClear, front: 24, left: 12, right: 12 },
  },
  {
    key: 'car',
    name: 'Compact car',
    category: 'Vehicle',
    width: 70,
    depth: 180,
    height: 57,
    clearance: { front: 36, back: 24, left: 30, right: 30, top: 24 },
    notes: 'Leave door-opening and walk-around space.',
  },
  {
    key: 'utility-sink',
    name: 'Utility sink',
    category: 'Plumbing',
    width: 24,
    depth: 22,
    height: 34,
    clearance: { ...zeroClear, front: 24 },
  },
  {
    key: 'existing-table',
    name: 'Existing work table',
    category: 'Furniture',
    width: 60,
    depth: 30,
    height: 30,
    clearance: { ...zeroClear, front: 30 },
  },
  {
    key: 'generator',
    name: 'Portable generator',
    category: 'Equipment',
    width: 27,
    depth: 21,
    height: 24,
    clearance: { front: 36, back: 60, left: 36, right: 36, top: 60 },
    notes: 'Shut-down, cooled storage layout only. Operating clearances and exhaust safety require the manufacturer manual; never infer permission for enclosed operation.',
  },
  {
    key: 'lawn-mower',
    name: 'Walk-behind lawn mower',
    category: 'Equipment',
    width: 24,
    depth: 36,
    height: 42,
    clearance: { ...zeroClear, front: 24, left: 12, right: 12 },
  },

  // ---------------------------------------------------------------------
  // Round 2.2: stocked interactive workshop — storage, workshop, site, vehicles, people, stock, masonry
  // All dimensions are representative planning values unless explicitly verified; users can measure/edit.
  // ---------------------------------------------------------------------
  { key: 'tote-27gal', name: '27 gal lidded tote (approx. 30 x 18 x 15 in)', category: 'Storage', width: 30, depth: 18, height: 15, clearance: { ...zeroClear, front: 18 }, aliases: ['storage tote', 'bin', 'lidded tote', 'tote'], owned: true, dimensionConfidence: 'typical', notes: 'Representative tapered tote with lid lips and handles — measure yours including lid and loaded weight. Never infer fit from gallon capacity.', meta: { liters: 102, kind: 'lidded tote', hasLid: true, handAllowanceIn: 3 } },
  { key: 'tote-12gal', name: '12 gal lidded tote (approx. 20 x 14 x 11 in)', category: 'Storage', width: 20, depth: 14, height: 11, clearance: { ...zeroClear, front: 14 }, aliases: ['tote', 'storage tote', 'lidded tote'], owned: true, dimensionConfidence: 'typical', notes: 'Representative lidded tote; measure actual lid lip/handle geometry.', meta: { liters: 45, kind: 'lidded tote', hasLid: true, handAllowanceIn: 3 } },
  { key: 'tote-6gal', name: '6 gal lidded tote (approx. 17 x 12 x 9 in)', category: 'Storage', width: 17, depth: 12, height: 9, clearance: { ...zeroClear, front: 12 }, aliases: ['tote', 'small tote', 'lidded tote'], owned: true, dimensionConfidence: 'typical', notes: 'Representative small tote; measure actual lid and loaded weight.', meta: { liters: 23, kind: 'lidded tote', hasLid: true, handAllowanceIn: 3 } },
  { key: 'bucket-5gal', name: '5 gal bucket (approx. 12 dia x 14.5 in)', category: 'Storage', width: 12, depth: 12, height: 14.5, clearance: { ...zeroClear, front: 8 }, aliases: ['bucket', 'pail'], owned: true, dimensionConfidence: 'typical', notes: 'Representative 5 gal bucket with handle; width/depth are equal envelope.' },
  { key: 'tool-case', name: 'Hard tool case (approx. 22 x 12 x 12 in)', category: 'Tools & equipment', width: 22, depth: 12, height: 12, clearance: { ...zeroClear, front: 12 }, aliases: ['toolbox', 'tool case'], owned: true, dimensionConfidence: 'typical' },
  { key: 'drawer-organizer', name: 'Stackable drawer organizer (16 x 11 x 4 in)', category: 'Storage', width: 16, depth: 11, height: 4, clearance: { ...zeroClear, front: 10 }, aliases: ['organizer', 'parts organizer', 'small drawers'], owned: true, dimensionConfidence: 'typical' },
  { key: 'rolling-stool', name: 'Rolling workshop stool (approx. 18 dia x 24 in)', category: 'Furniture', width: 18, depth: 18, height: 24, clearance: { ...zeroClear, front: 12, back: 12, left: 12, right: 12 }, aliases: ['stool', 'shop stool', 'rolling stool'], owned: true, dimensionConfidence: 'typical', notes: 'Representative rolling stool; seat/back envelope. Confirm working clearances and lock wheels when using as a step.' },
  { key: 'table-saw', name: 'Contractor table saw with fence (approx. 28 x 36 x 14 in table)', category: 'Tools & equipment', width: 28, depth: 36, height: 14, elevation: 20, clearance: { front: 96, back: 48, left: 24, right: 24, top: 24 }, aliases: ['saw', 'table saw', 'contractor saw'], owned: true, dimensionConfidence: 'typical', notes: 'Envelope is the saw table only at approximate working height; clearances represent infeed/outfeed/side feed. Measure your actual saw, fence rails and outfeed support; not a machine-guarding or electrical review.', meta: { tool: 'table-saw', feedClearanceFrontIn: 96 } },
  { key: 'miter-saw', name: 'Compound miter saw station (approx. 24 x 28 x 22 in)', category: 'Tools & equipment', width: 24, depth: 28, height: 22, elevation: 24, clearance: { front: 24, back: 24, left: 36, right: 36, top: 24 }, aliases: ['chop saw', 'miter saw', 'saw'], owned: true, dimensionConfidence: 'typical', notes: 'Representative saw body; side clearances allow long stock and blade head swing. Measure actual saw, stand and material lengths.' },
  { key: 'circular-saw', name: 'Circular saw (approx. 12 x 10 x 10 in)', category: 'Tools & equipment', width: 12, depth: 10, height: 10, clearance: { ...zeroClear, front: 24, left: 6, right: 6, top: 12 }, aliases: ['skillsaw', 'saw'], owned: true, dimensionConfidence: 'typical', notes: 'Representative hand-held circular saw envelope for storage/layout; cutting guide and cord/battery clearance are not modeled.' },
  { key: 'cordless-drill', name: 'Cordless drill/driver (approx. 8 x 3 x 9 in)', category: 'Tools & equipment', width: 8, depth: 3, height: 9, clearance: { ...zeroClear, front: 6, top: 6 }, aliases: ['drill', 'driver', 'impact driver'], owned: true, dimensionConfidence: 'typical', notes: 'Small tool envelope; tool-body/battery access for driving screws is a separate 2.2 inspection requirement and is not yet modeled in depth.' },
  { key: 'bar-clamp-36', name: '36 in bar clamp (approx. 40 x 6 x 2 in)', category: 'Tools & equipment', width: 40, depth: 6, height: 2, clearance: { ...zeroClear, front: 6, left: 6, right: 6 }, aliases: ['clamp', 'bar clamp', 'F-clamp'], owned: true, dimensionConfidence: 'typical' },
  { key: 'bench-vise', name: 'Bench vise (approx. 12 x 8 x 8 in, jaw 4 in)', category: 'Tools & equipment', width: 12, depth: 8, height: 8, elevation: 34.5, clearance: { ...zeroClear, front: 18, left: 12, right: 12 }, aliases: ['vise', 'vice', 'bench vise'], owned: true, dimensionConfidence: 'typical', notes: 'Representative bench vise mounted near a 36 in bench top; confirm actual jaw height, handle swing and overhang. Shorter users need the jaw/handle within comfortable working range — verify individual reach; stature alone does not verify safe use.', meta: { mounting: 'bench-top', jawWidthIn: 4 } },
  { key: 'wall-outlet', name: 'Duplex wall outlet / receptacle (4.5 x 0.25 x 4.5 in face plate)', category: 'Electrical', width: 4.5, depth: 0.25, height: 4.5, elevation: 18, clearance: { ...zeroClear, front: 3 }, aliases: ['outlet', 'receptacle', 'socket', 'power point'], owned: true, dimensionConfidence: 'typical', notes: 'Typical 4.5 in face plate at ~18 in above floor — measure the actual outlet height and keep it accessible; do not cover or block. No electrical code compliance is implied.', meta: { mounting: 'wall', typicalHeightIn: 18 } },
  { key: 'wall-return', name: 'Wall return / pilaster (6 x 48 x 96 in)', category: 'Structure', width: 6, depth: 48, height: 96, clearance: { ...zeroClear }, referenceOnly: false, dimensionConfidence: 'typical', notes: 'Editable obstruction representing a wall return or pilaster — measure the real return and note any pipes/outlets.' },
  { key: 'entry-step', name: 'Entry step / curb (48 x 12 x 7.5 in)', category: 'Structure', width: 48, depth: 12, height: 7.5, clearance: { ...zeroClear, front: 12 }, dimensionConfidence: 'typical', notes: 'Representative single step; confirm rise/run, landing and local stair/guard rules.' },
  { key: 'open-doorway-clearance', name: 'Interior doorway clearance zone (36 x 3 x 81 in)', category: 'Structure', width: 36, depth: 3, height: 81, clearance: { ...zeroClear, front: 36, back: 36 }, referenceOnly: true, dimensionConfidence: 'typical', notes: 'Keep-clear opening + 36 in approach both sides; typical interior door clear width is less than nominal. Measure actual clear opening and door swing.', meta: { kind: 'clearance-zone' } },
  { key: 'ceiling-obstruction', name: 'Ceiling / overhead obstruction (48 x 24 x 12 in)', category: 'Structure', width: 48, depth: 24, height: 12, elevation: 84, clearance: { ...zeroClear, top: 6, front: 6, back: 6, left: 6, right: 6 }, dimensionConfidence: 'typical', notes: 'Overhead obstruction (duct, beam, garage-door track) at 84 in — measure actual underside height and extents.' },
  { key: 'utility-pipe-4in', name: '4 in utility pipe / duct (4 x 4 x 96 in)', category: 'Structure', width: 4, depth: 4, height: 96, clearance: { ...zeroClear, front: 4, back: 4, left: 4, right: 4 }, dimensionConfidence: 'typical', notes: 'Representative vertical pipe/duct obstruction; measure actual diameter and offsets.' },
  { key: 'suv', name: 'Mid-size SUV parked envelope (76 x 192 x 72 in)', category: 'Vehicle', width: 76, depth: 192, height: 72, clearance: { front: 36, back: 24, left: 30, right: 30, top: 24 }, dimensionConfidence: 'typical', notes: 'Parked vehicle envelope including mirrors/roof approx.; measure your vehicle and leave door/walk space. Reference/owned vehicle — never purchased.', meta: { vehicle: true } },
  { key: 'pickup-truck', name: 'Full-size pickup parked envelope (80 x 228 x 76 in)', category: 'Vehicle', width: 80, depth: 228, height: 76, clearance: { front: 36, back: 24, left: 30, right: 30, top: 24 }, dimensionConfidence: 'typical', notes: 'Parked pickup envelope approx. with mirrors; measure your truck. Reference/owned vehicle — never purchased.', meta: { vehicle: true } },
  { key: 'person-60', name: 'Shorter adult figure — 60 in (5 ft 0 in)', category: 'Person', width: 20, depth: 12, height: 60, clearance: { ...zeroClear, front: 24, back: 12, left: 12, right: 12 }, referenceOnly: true, owned: true, aliases: ['human', 'person', 'figure', 'shorter person', '62 inch', '157 cm'], dimensionConfidence: 'typical', notes: 'Illustrative clothed adult envelope, 60 in stature. Ergonomic planning proxies: eye ≈ 0.935 H = 56.1 in; elbow ≈ 0.62 H = 37.2 in; comfortable reach ≈ 0.44 H + 4 = 30.4 in. Stature alone cannot verify reach, strength or safe ergonomics — use measured personal heights.', meta: { kind: 'figure', statureIn: 60, eyeHeightIn: 56.1, elbowHeightIn: 37.2, reachIn: 30.4, pose: 'standing' } },
  { key: 'person-64', name: 'Adult figure — 64 in (5 ft 4 in)', category: 'Person', width: 20, depth: 12, height: 64, clearance: { ...zeroClear, front: 24, back: 12, left: 12, right: 12 }, referenceOnly: true, owned: true, aliases: ['human', 'person', 'figure', '163 cm'], dimensionConfidence: 'typical', notes: 'Illustrative clothed adult envelope, 64 in stature. Eye ≈ 59.8 in; elbow ≈ 39.7 in; comfortable reach ≈ 32.2 in. Use measured heights for actual ergonomic decisions.', meta: { kind: 'figure', statureIn: 64, eyeHeightIn: 59.8, elbowHeightIn: 39.7, reachIn: 32.2, pose: 'standing' } },
  { key: 'person-70', name: '70 in adult figure (5 ft 10 in) — illustrative default', category: 'Person', width: 20, depth: 12, height: 70, clearance: { ...zeroClear, front: 24, back: 12, left: 12, right: 12 }, referenceOnly: true, owned: true, aliases: ['human', 'person', 'figure', '178 cm', 'adult'], dimensionConfidence: 'typical', notes: 'Illustrative clothed adult envelope, 70 in stature (not a code or ergonomic certification). Eye ≈ 65.5 in; elbow ≈ 43.4 in; comfortable reach ≈ 34.8 in. Editable height; use measured personal heights.', meta: { kind: 'figure', statureIn: 70, eyeHeightIn: 65.5, elbowHeightIn: 43.4, reachIn: 34.8, pose: 'standing' } },
  { key: 'person-76', name: 'Tall adult figure — 76 in (6 ft 4 in)', category: 'Person', width: 21, depth: 13, height: 76, clearance: { ...zeroClear, front: 24, back: 12, left: 12, right: 12 }, referenceOnly: true, owned: true, aliases: ['human', 'person', 'figure', '193 cm'], dimensionConfidence: 'typical', notes: 'Illustrative clothed adult envelope, 76 in stature. Eye ≈ 71.1 in; elbow ≈ 47.1 in; comfortable reach ≈ 37.4 in. Check overhead/head clearance and bending posture separately.', meta: { kind: 'figure', statureIn: 76, eyeHeightIn: 71.1, elbowHeightIn: 47.1, reachIn: 37.4, pose: 'standing' } },
  { key: 'stock-2x4-96-flat', name: '2x4 x 8 ft board — flat (96 x 3.5 x 1.5 in)', category: 'Stock material', width: 96, depth: 3.5, height: 1.5, clearance: { ...zeroClear }, aliases: ['2x4', 'stud', 'lumber', 'board', '240 cm'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference stock board lying flat — actual 1.5 x 3.5 x 96 in; confirm grade/species/straightness. Drag onto the workspace to plan layout; use Cut to length in the Objects tab. Stock pieces here are planning references and are not added to purchases automatically.', meta: { kind: 'stock', profile: '2x4', lengthIn: 96, orientation: 'flat' } },
  { key: 'stock-2x4-96-edge', name: '2x4 x 8 ft board — on edge (96 x 1.5 x 3.5 in)', category: 'Stock material', width: 96, depth: 1.5, height: 3.5, clearance: { ...zeroClear }, aliases: ['2x4', 'stud', 'lumber', 'board', '240 cm'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference stock board on edge (actual 1.5 x 3.5 x 96 in).', meta: { kind: 'stock', profile: '2x4', lengthIn: 96, orientation: 'edge' } },
  { key: 'stock-2x4-120-flat', name: '2x4 x 10 ft board — flat (120 x 3.5 x 1.5 in)', category: 'Stock material', width: 120, depth: 3.5, height: 1.5, clearance: { ...zeroClear }, aliases: ['2x4', 'lumber', 'board', '10 ft', '305 cm'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference 2x4 x 10 ft board; confirm actual length and end condition.', meta: { kind: 'stock', profile: '2x4', lengthIn: 120, orientation: 'flat' } },
  { key: 'stock-2x6-96-flat', name: '2x6 x 8 ft board — flat (96 x 5.5 x 1.5 in)', category: 'Stock material', width: 96, depth: 5.5, height: 1.5, clearance: { ...zeroClear }, aliases: ['2x6', 'lumber', 'board', '240 cm'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference 2x6 x 8 ft board (actual 1.5 x 5.5 x 96 in).', meta: { kind: 'stock', profile: '2x6', lengthIn: 96, orientation: 'flat' } },
  { key: 'stock-ply-3-4', name: '3/4 in plywood sheet (96 x 48 x 0.75 in)', category: 'Stock material', width: 96, depth: 48, height: 0.75, clearance: { ...zeroClear }, aliases: ['plywood', 'sheet', '4x8', '2440 mm'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference 3/4 in sheet stock — nominal 4 x 8 ft; actual size/grade must be measured (some panels are undersized).', meta: { kind: 'stock', profile: 'plywood-3/4', orientation: 'flat' } },
  { key: 'stock-osb-7-16', name: '7/16 in OSB sheathing (95.875 x 47.875 x 0.4375 in actual)', category: 'Stock material', width: 95.875, depth: 47.875, height: 0.4375, clearance: { ...zeroClear }, aliases: ['osb', 'sheathing', 'panel', '4x8'], owned: true, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Reference OSB panel using published 47-7/8 x 95-7/8 actual size; confirm product span rating and actual size.', meta: { kind: 'stock', profile: 'osb-7/16', orientation: 'flat' } },
  { key: 'cmu-8x8x16', name: 'CMU / concrete block, 8 x 8 x 16 nominal (actual 15.625 x 7.625 x 7.625 in)', category: 'Masonry', width: 15.625, depth: 7.625, height: 7.625, clearance: { ...zeroClear }, aliases: ['cinderblock', 'cinder block', 'CMU', 'concrete block', 'concrete masonry unit', 'block', '20 cm'], owned: false, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Representative two-core hollow 8x8x16 CMU (actual 15-5/8 x 7-5/8 x 7-5/8 in nominal 3/8 in joints). A reference object only — NOT a wall takeoff, grout/reinforcement design or structural approval. Confirm regional actual dimensions and local listing; mortar/dry-stack systems differ.', meta: { kind: 'masonry', nominal: '8x8x16', hollowCores: 2, system: 'CMU (confirm mortar vs dry-stack)' } },
  { key: 'cmu-half-8x8x8', name: 'CMU half block, 8 x 8 x 8 nominal (actual ~7.625 x 7.625 x 7.625 in)', category: 'Masonry', width: 7.625, depth: 7.625, height: 7.625, clearance: { ...zeroClear }, aliases: ['half block', 'half cinderblock', 'CMU', 'concrete block'], owned: false, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Representative half/fractional CMU reference; exact regional width and availability vary (some historical listings are discontinued — check current offers). Not a takeoff or structural approval.', meta: { kind: 'masonry', nominal: '8x8x8 half', hollowCores: 1, system: 'CMU' } },
  { key: 'cmu-cap-8x16', name: 'CMU cap block, 8 x 16 nominal (actual ~15.625 x 7.625 x 3.75 in)', category: 'Masonry', width: 15.625, depth: 7.625, height: 3.75, clearance: { ...zeroClear }, aliases: ['cap block', 'CMU cap', 'concrete cap'], owned: false, dimensionConfidence: 'typical', referenceOnly: true, notes: 'Representative cap block reference; verify profile, overhang and manufacturer before use.', meta: { kind: 'masonry', nominal: 'cap', system: 'CMU' } },
];

export function existingObjectFromPreset(preset: ExistingObjectPreset, x: number, z: number, index: number): ExistingObject {
  return {
    id: `obj_${Date.now().toString(36)}_${index}`,
    name: preset.name,
    category: preset.category,
    width: preset.width,
    depth: preset.depth,
    height: preset.height,
    x,
    z,
    y: preset.elevation ?? 0,
    rotY: 0,
    clearance: { ...preset.clearance },
    notes: preset.notes,
    referenceOnly: preset.referenceOnly,
    owned: preset.owned,
    dimensionConfidence: preset.dimensionConfidence ?? 'typical',
    source: preset.source ?? 'BuildWorks representative preset — confirm dimensions',
    version: '2026-12-27',
    color: preset.color,
    meta: preset.meta,
  };
}

/** Searchable palette rows (aliases + metric/imperial terms) derived from the object presets, best matches first. */
export function searchObjectPresets(query: string): ExistingObjectPreset[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...EXISTING_OBJECT_PRESETS];
  const tokens = q.split(/\s+/).filter(Boolean);
  const cm = q.match(/(\d+(?:\.\d+)?)\s*(?:cm|mm|m)\b/);
  const metricHint = cm && /cm|mm|\bm\b/.test(q) ? Number(cm[1]) : undefined;
  const scored = EXISTING_OBJECT_PRESETS.map((p) => {
    const aliases = (p.aliases ?? []).join(' ').toLowerCase();
    const hay = `${p.key} ${p.name} ${p.category} ${aliases} ${p.width} ${p.depth} ${p.height} ${p.notes ?? ''} ${JSON.stringify(p.meta ?? {})}`.toLowerCase();
    let score = 0;
    if (aliases.includes(q) || p.key.toLowerCase() === q) score += 30;
    if (p.name.toLowerCase().includes(q)) score += 20;
    if (tokens.every((t) => hay.includes(t))) score += tokens.reduce((a, t) => a + (p.name.toLowerCase().includes(t) ? 6 : aliases.includes(t) ? 4 : 1), 0);
    if (/^(cinder|concrete)\s*block|^cmu$/.test(q) && /cmu|cinder|concrete block/.test(hay)) score += 25;
    if (metricHint !== undefined) {
      const inches = metricHint / 2.54;
      if (aliases.includes(q.replace(/\s+/g, ' '))) score += 22;
      else {
        const diffs = [Math.abs(inches - p.width), Math.abs(inches - p.depth), Math.abs(inches - p.height)].sort((a, b) => a - b);
        // 1 in tolerance for typical metric rounding; exact alias hits rank first.
        if (diffs[0] <= 1.0) score += 8 - diffs[0] * 4;
      }
    }
    return { p, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.p);
}

// ---------------------------------------------------------------------------
// Starter shop inventory (editable; every project computes against this)
// ---------------------------------------------------------------------------

let invSeq = 0;
function invId(prefix: string): string {
  invSeq += 1;
  return `${prefix}_${invSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function defaultInventory(): InventoryItem[] {
  invSeq = 0;
  const list: InventoryItem[] = [];
  const addSheet = (material: SheetMaterial, thickness: number, qty: number, unitCost: number, location: string, nameSuffix = '') => {
    const spec = sheetSpec(material, thickness);
    list.push({
      id: invId('inv'),
      kind: 'sheet',
      itemKey: spec.purchaseKey,
      name: `${spec.label}${nameSuffix}`,
      material,
      thickness,
      nominalWidth: spec.nominalWidth,
      nominalLength: spec.nominalLength,
      actualWidth: spec.actualWidth,
      actualLength: spec.actualLength,
      qty,
      unitCost,
      location,
      notes: material === 'osb' ? 'Actual size 47-7/8 x 95-7/8 in (sized for spacing).' : undefined,
    });
  };
  const addLinear = (material: LinearMaterial, nominal: string, length: number, qty: number, unitCost: number, location: string) => {
    const sec = nominalSection(nominal);
    list.push({
      id: invId('inv'),
      kind: 'linear',
      itemKey: `${material}-${nominal}-${length}`,
      name: `${material === 'cedar' ? 'Cedar' : material === 'treated-lumber' ? 'Treated' : 'Lumber'} ${nominal} x ${length / 12} ft`,
      material,
      nominal,
      thickness: sec.thickness,
      width: sec.width,
      length,
      qty,
      unitCost,
      location,
    });
  };
  const addItem = (itemKey: string, name: string, qty: number, unit: string, unitCost: number, location: string) => {
    list.push({ id: invId('inv'), kind: 'item', itemKey, name, qty, unit, unitCost, location });
  };

  // Sheet goods
  addSheet('plywood', 0.75, 2, 58, 'Rack A');
  addSheet('plywood', 0.5, 1, 46, 'Rack A');
  addSheet('plywood', 0.25, 1, 28, 'Rack A');
  addSheet('plywood-ext', 0.75, 1, 72, 'Rack A');
  addSheet('osb', 0.4375, 1, 19.5, 'Rack B');

  // Dimensional lumber
  addLinear('lumber', '2x4', 96, 6, 4.25, 'Rack C');
  addLinear('lumber', '2x4', 120, 2, 6.5, 'Rack C');
  addLinear('lumber', '2x6', 96, 2, 7.5, 'Rack C');
  addLinear('lumber', '2x2', 96, 4, 3.45, 'Rack C');
  addLinear('lumber', '1x4', 96, 2, 8.2, 'Rack C');
  addLinear('lumber', '1x6', 96, 1, 12.5, 'Rack C');
  addLinear('treated-lumber', '4x4', 96, 2, 17.95, 'Outdoor rack');
  addLinear('cedar', '1x6', 96, 6, 21.0, 'Rack D');
  addLinear('cedar', '1x4', 96, 4, 14.0, 'Rack D');
  addLinear('cedar', '2x2', 96, 2, 9.5, 'Rack D');

  // Hardware & supplies
  addItem('drawer-slide-20', '20 in drawer slide pair', 2, 'pair', 19.48, 'Bin H-12');
  addItem('drawer-slide-18', '18 in drawer slide pair', 3, 'pair', 17.98, 'Bin H-12');
  addItem('cabinet-hinge-pair', 'Soft-close cabinet hinge pair', 2, 'pair', 11.5, 'Bin H-14');
  addItem('caster-4in-swivel-lock', '4 in swivel locking caster set', 1, 'set', 39.98, 'Shelf H-3');
  addItem('caster-4.5in-owned', '4.5 in casters already owned (fixture)', 1, 'set', 0, 'Already installed / owned');
  addItem('storage-bin-medium', 'Medium removable storage bin', 2, 'each', 8.98, 'Shelf S-2');
  addItem('pocket-hole-screws-100', 'Pocket-hole screws, 100 ct', 1, 'box', 24.98, 'Bin H-20');
  addItem('exterior-screws-5lb', 'Exterior construction screws, 5 lb', 1, 'box', 39.98, 'Bin H-21');
  addItem('wood-glue-16oz', 'Interior wood glue, 16 oz', 1, 'bottle', 5.98, 'Bin H-22');
  addItem('planter-liner-roll', 'Planter liner roll', 1, 'roll', 14.98, 'Garden shelf');
  addItem('potting-mix-2cf', 'Potting mix, 2 cu ft bag', 1, 'bag', 13.98, 'Garden shelf');
  return list;
}

// ---------------------------------------------------------------------------
// Roof / framing span tables (planning values)
// ---------------------------------------------------------------------------

export const RAFTER_SECTIONS: Record<string, { thickness: number; width: number }> = {
  '2x4': { thickness: 1.5, width: 3.5 },
  '2x6': { thickness: 1.5, width: 5.5 },
  '2x8': { thickness: 1.5, width: 7.25 },
  '2x10': { thickness: 1.5, width: 9.25 },
  '2x12': { thickness: 1.5, width: 11.25 },
};

export function defaultSheetPurchase(material: SheetMaterial, thickness: number, catalog: Map<string, PurchaseCatalogItem>): PurchaseCatalogItem | undefined {
  return catalog.get(sheetPurchaseKey(material, thickness));
}
