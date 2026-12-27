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
  const purchaseKey = SHEET_KEYS[key as keyof typeof SHEET_KEYS] ?? 'sheet-plywood-3-4';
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
        items.push(linearItem(material as LinearMaterial, nominal, len, Math.round(base * factor * 100) / 100));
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
        notes: `${SAMPLES}. Verify load class, side-mount/undermount type and cabinet depth before buying.`,
      }),
    );
  }
  items.push(
    item('drawer-pull', 'Drawer pull, 3 in center-to-center', 'Hardware', 'each', 5.5, { substitutionGroup: 'drawer-pull' }),
    item('cabinet-hinge-pair', 'Soft-close overlay cabinet hinge pair', 'Hardware', 'pair', 11.5, { substitutionGroup: 'cabinet-hinge' }),
    item('utility-hinge-pair', 'Exterior utility hinge pair', 'Hardware', 'pair', 8.5, { substitutionGroup: 'utility-hinge' }),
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
      capacityLb: 220,
      casterHeightIn: 4.0,
      wheelDiameterIn: 3.0,
      weightLb: 10.4,
      substitutionGroup: 'caster-set',
    }),
    item('caster-4in-swivel-lock', '4 in swivel locking caster set (4 casters, 330 lb each)', 'Hardware', 'set', 39.98, {
      capacityLb: 330,
      casterHeightIn: 5.0,
      wheelDiameterIn: 4.0,
      weightLb: 13.6,
      substitutionGroup: 'caster-set',
    }),
    item('caster-5in-heavy', '5 in heavy-duty swivel locking caster set (4 casters, 500 lb each)', 'Hardware', 'set', 74.0, {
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
    item('concrete-mix-80lb', 'Concrete mix, 80 lb bag (approx. 0.6 cu ft yield)', 'Building Materials', 'bag', 6.98, {
      notes: `${SAMPLES}. Bag yield is approximate; follow bag instructions and local slab/footing requirements. Ready-mix delivery may be more practical for larger slabs.`,
    }),
    item('paver-base-0.5cf', 'Paver base / compacted gravel, 0.5 cu ft bag', 'Building Materials', 'bag', 5.48, { notes: 'Sample estimate for a 4 in compacted base.' }),
    item('flashing-roll-4in', '4 in x 50 ft self-adhesive flashing tape', 'Building Materials', 'roll', 21.98, { notes: 'Sill sealer / flashing allowance.' }),
    item('supplier-panel-cut', "Store panel-saw straight cut (explicit outsourced cut allowance)", 'Lumber & Building Materials', 'cut', 5.0, {
      notes: 'Assumption: $5 per straight cut and availability of a store panel-saw service must be confirmed with your local Lowe\'s. Used only when supplier cuts are explicitly allowed; counted separately from field cuts.',
      sourceUrl: undefined,
    }),
    item('caster-4.5in-owned', '4.5 in casters already owned (garage journey fixture — not for purchase)', 'Hardware', 'set', 0.0, {
      capacityLb: 350,
      casterHeightIn: 4.5,
      wheelDiameterIn: 3.5,
      weightLb: 11.2,
      supplier: 'Already owned (synthetic journey fixture)',
      availability: 'in-stock',
      notes: 'Synthetic fixture representing casters the user already owns; mounting height 4.5 in, 350 lb each. Not a real product and not for purchase.',
      sourceUrl: undefined,
    }),
  );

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
    y: 0,
    rotY: 0,
    clearance: { ...preset.clearance },
    notes: preset.notes,
  };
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
