/**
 * Connection library — v1: Simpson Strong-Tie LUS26Z face-mount joist hanger.
 *
 * Every positive load claim is tied to a dated source record below. Retail offers are
 * store-listing snapshots, not live stock or checkout confirmations. Unverified
 * substitutions, mixed schedules and changed supporting members are never allowed
 * to inherit a pass from the base schedule.
 */
import type {
  Analysis,
  ConnectionCheck,
  ConnectionEvaluation,
  ConnectionFastenerChoice,
  ConnectionIntent,
  ConnectionMember,
  ConnectionPackageLine,
  ConnectionTakeoffCount,
  DecisionStatus,
  Project,
  PurchaseCatalogItem,
} from './types';

export interface ConnectionRuleSource {
  id: string;
  title: string;
  issuer: string;
  url: string;
  retrieved: string;
  edition?: string;
  location?: string;
  usedFor: string;
  limits: string;
}

/** Rule/source register. Keep this list tight: only sources actually consulted for this library. */
export const CONNECTION_SOURCES: ConnectionRuleSource[] = [
  {
    id: 'simpson-lus-product',
    title: 'LUS — Light-Capacity U-Shaped Hanger with Double-Shear Nailing (product page & load table)',
    issuer: 'Simpson Strong-Tie',
    url: 'https://www.strongtie.com/facemounthangersssl_solidsawnlumberconnector/lus_hanger/p/lus',
    retrieved: '2026-12-27',
    edition: 'Current web product page (retrieved via search/index snapshot; page is dynamically rendered)',
    location: 'LUS26 nail and SD screw tables; single-ply carrying member footnote',
    usedFor: 'LUS26 geometry (18 ga, 1-9/16 W × 4-3/4 H × 1-3/4 seat), screw schedule (4) SD9112 face + (4) SD9212 joist and related notes; corroborates nail schedule.',
    limits: 'Web page content can change without notice; fetched HTML was script-rendered. Values used here were independently cross-checked against the catalog PDF and ESR-3096 snippets. Confirm the printed connector box/installation guide before installation.',
  },
  {
    id: 'simpson-face-load-pdf',
    title: 'Face-Mount Hangers — Solid Sawn Lumber (DF/SP and SPF/HF load tables)',
    issuer: 'Simpson Strong-Tie',
    url: 'https://cdn.shopify.com/s/files/1/0277/8644/4936/files/Face_Mount_hanger_-_Solid_Sawn_Nominal_load_tables.pdf',
    retrieved: '2026-12-27',
    edition: 'Retrieved PDF excerpt (10 pages; footnotes reference catalog p. 112, copyright/supersession year not printed on excerpt)',
    location: 'LUS Hanger, 2x6 & 2x8 sections, LUS26 row; last page footnotes 1–5',
    usedFor: 'Nail schedule values: (4) 0.148×3 in face/header + (4) 0.148×3 in joist. DF/SP allowable uplift 1,165 lb, floor 865 lb, snow 990 lb, roof 1,060 lb; SPF/HF uplift 1,000 lb, floor 745 lb, snow 850 lb, roof 910 lb. Dimensions 18 ga, 1-9/16, 4-3/4, 1-3/4.',
    limits: 'Excerpt is undated; footnotes require filling all round holes for the tabulated loads (triangular holes are for maximum-nailing values). Confirm this table is still current against the connector package/current catalog. Latest web page snippet shows roof 1,070 lb for nails (10 lb difference) — we use the lower PDF value.',
  },
  {
    id: 'esr-3096',
    title: 'ICC-ES Evaluation Report ESR-3096 — Simpson Strong-Tie Connectors Using SD-Series Screws',
    issuer: 'ICC Evaluation Service',
    url: 'https://icc-es.org/wp-content/uploads/report-directory/ESR-3096.pdf',
    retrieved: '2026-12-27',
    edition: 'Report as posted at icc-es.org (25 pages; revision date not read reliably from the image-heavy PDF)',
    location: 'LUS26 row',
    usedFor: 'Conservative screw schedule check: 4-SD9112 face + 4-SD9212 joist, DF/SP uplift 1,180 lb, floor 990 lb, snow 1,140 lb, roof 1,240 lb; also lists 4-SD9212/4-SD9212 (1,110/1,270/1,385) and 4-SD10212/4-SD10212 (1,205/1,385/1,505) higher options.',
    limits: 'Server-hosted PDF could not be parsed fully in this run; values were read from indexed text extracts of the report and cross-checked across multiple search snippets. The live Simpson screw table reports higher floor/snow/roof values for the 4-SD9112/4-SD9212 combination; we deliberately use the lower ESR-3096 values. Confirm the report revision and the exact #9 screw table on the current report before relying on higher values. This library does not approve the higher #10 SD10212 option.',
  },
  {
    id: 'simpson-holes-note',
    title: 'Connector Holes and Specified Fastener Types (technical note)',
    issuer: 'Simpson Strong-Tie',
    url: 'https://www.strongtie.com/products/connectors/wood-construction-connectors/technical-notes/connector-holes-fastener-types',
    retrieved: '2026-12-27 (page returned script shell; indexed text used)',
    usedFor: 'Only specified fastener types/sizes may be used for published loads; substituting different nails/screws requires evidence. Filling all round holes gives tabulated minimum-nailing load; optional holes are not assumed filled.',
    limits: 'Technical note page body is dynamically rendered; content is cited from indexed title/snippet and corroborated by catalog footnotes. Do not apply to connectors not listed.',
  },
  {
    id: 'simpson-sd-approved',
    title: 'Connectors Approved for Use with the Strong-Drive SD Connector Screw',
    issuer: 'Simpson Strong-Tie',
    url: 'https://www.strongtie.com/products/fastening-systems/technical-notes/sd-connector-screw-approved-connectors',
    retrieved: '2026-12-27 (page returned script shell; indexed text used)',
    usedFor: 'SD Connector screw (SD9/SD10 family) is the only screw approved as an alternate to nails with listed connectors; LUS26 is listed with face/joist SD screw groups. Non-SD screws, mixed schedules and nail/screw swaps are not permitted by this library.',
    limits: 'The page body is rendered dynamically; the indexed technical-note wording and the ESR-3096 LUS26 row were used. The note contains adjustment factors for #10 vs #9 screws that must not be applied blindly.',
  },
  {
    id: 'simpson-corrosion',
    title: 'Guidelines for Selecting Materials & Coatings / corrosion-resistant connectors',
    issuer: 'Simpson Strong-Tie',
    url: 'https://www.strongtie.com/products/connectors/wood-construction-connectors/technical-notes/corrosion-info/materials-and-coatings',
    retrieved: '2026-12-27 (page returned script shell; indexed text used)',
    usedFor: 'ZMAX (G185) is an increased-zinc coating for treated-wood/exterior exposure; fasteners in contact must be corrosion-compatible. This library requires HDG/ZMAX/stainless fasteners for the ZMAX nail schedule and rejects uncoated/electro-galvanized fasteners.',
    limits: 'Exposure categories (interior vs exterior vs coastal) need local judgement/manufacturer guidance. Coastal or unknown exposure is left unresolved. No coating substitution is approved here beyond listed conservative classes.',
  },
  {
    id: 'simpson-sd-product',
    title: 'Strong-Drive SD CONNECTOR Screw product information',
    issuer: 'Simpson Strong-Tie',
    url: 'https://www.strongtie.com/strongdrive_exteriorwoodscrews/sd_screw/p/strong-drive-sd-connector-screw',
    retrieved: '2026-12-27 (search/index snapshot)',
    usedFor: 'Recognition that the #9 and #10 SD connector screws are specifically designed as structural connector substitutes for specified nails; 1/4 in hex drive and 100-piece retail packs.',
    limits: 'Product page not fetched in full; pack counts and pricing come from retailer listing snapshots. Do not treat this as a fastener schedule.',
  },
  {
    id: 'retail-hd-lus26z',
    title: 'Home Depot listing — Simpson Strong-Tie LUS26Z (Internet #100375105, Model LUS26Z, Store SKU 865827)',
    issuer: 'The Home Depot',
    url: 'https://www.homedepot.com/p/Simpson-Strong-Tie-LUS-ZMAX-Galvanized-Face-Mount-Joist-Hanger-for-2x6-Nominal-Lumber-LUS26Z/100375105',
    retrieved: '2026-12-27 (dirlisting/browse-card snippets; direct page returned HTTP 403)',
    usedFor: 'Exact model/identity at Home Depot, package quantity 1, and an observed browse-card price snapshot of $1.07 each.',
    limits: 'Listing snapshot only; local store price and stock were not retrieved. Direct product page blocked automated fetch. Price is NOT checkout-verified.',
  },
  {
    id: 'retail-lowes-lus26z',
    title: "Lowe's listing — Simpson Strong-Tie LUS Single 2-in x 6-in 18-Gauge ZMAX face-mount joist hanger (Item #95991 / item 1203779, Model LUS26Z)",
    issuer: "Lowe's",
    url: 'https://www.lowes.com/pd/Simpson-Strong-Tie-LUS26Z-Double-Shear-Hanger-Z-Max/1203779',
    retrieved: '2026-12-27 (indexed product/store-page snippet; direct page returned HTTP 403)',
    usedFor: 'Exact model/identity at Lowe\'s and an observed store-page snippet price of $1.98 each.',
    limits: 'Listing snapshot only; local store price/stock not retrieved. Direct page blocked automated fetch. Price is NOT checkout-verified.',
  },
  {
    id: 'retail-hd-sd9112',
    title: 'Home Depot listing — Simpson Strong-Tie SD9112R100 #9 × 1-1/2 in. Strong-Drive SD Connector Screw (100-Pack)',
    issuer: 'The Home Depot',
    url: 'https://www.homedepot.com/p/Simpson-Strong-Tie-9-x-1-1-2-in-1-4-Hex-Drive-Strong-Drive-SD-Connector-Screw-100-Pack-SD9112R100/202071152',
    retrieved: '2026-12-27 (browse-card/listing snippets; direct page returned HTTP 403)',
    usedFor: 'Exact model SD9112R100, pack quantity 100, observed listing price snapshot $15.78/package (other snippets showed $14.97–$15.90).',
    limits: 'Conflicting snippets within the same retrieval; we record the higher $15.78 and mark it observed, not verified. Local stock/price unknown. Lowe\'s carries the same 100-pack under item 3242494 with price not captured.',
  },
  {
    id: 'retail-hd-sd9212',
    title: 'Home Depot listing — Simpson Strong-Tie SD9212R100-R #9 × 2-1/2 in. SD Structural-Connector Screw (100-Pack)',
    issuer: 'The Home Depot',
    url: 'https://www.homedepot.com/p/Simpson-Strong-Tie-Strong-Drive-9-x-2-1-2-in-SD-Structural-Connector-Screw-100-Pack-SD9212R100-R/206101818',
    retrieved: '2026-12-27 (browse-card/listing snippets; direct page returned HTTP 403)',
    usedFor: 'Exact model SD9212R100-R, pack quantity 100, observed listing price snapshot $21.58/package (other snippets showed $15.63–$24.60).',
    limits: 'Conflicting snippets within the same retrieval; we record the higher $21.58 and mark it observed, not verified. Lowe\'s carries 100-pack item 1002681476 with price not captured. Local stock unknown.',
  },
  {
    id: 'retail-simpson-nails',
    title: 'Simpson Strong-Tie N10DHDG-R 10d × 1-1/2 in. HDG connector nails (1 lb, approx. 120 nails)',
    issuer: 'Retailer/distributor listings (Fleet Farm, Fitch Lumber, McCoy\'s, etc.) via search index',
    url: 'https://www.strongtie.com/products/fasteners/connector-nails',
    retrieved: '2026-12-27 (indexed listings; Simpson page not fetched)',
    usedFor: 'Pack/identity cue for 10d × 1-1/2 HDG connector nails (N10DHDG-R, 1 lb ≈ 120 nails) and 10d × 3 HDG connector nails (1 lb ≈ 65 nails).',
    limits: 'No Lowe\'s/Home Depot offer identity/price was confirmed; catalog price is left unknown and the model/pack count is an estimate pending label verification. Do not use penny designation alone as equivalence.',
  },
];

export interface ConnectorFastenerSpec {
  model: string;
  display: string;
  kind: 'nail' | 'screw';
  diameterIn: number | null;
  lengthIn: number;
  qty: number;
  coatingClass: 'hdg' | 'sd-mech-galv';
  catalogKey: string;
  unit: string;
}

export interface ConnectorSchedule {
  id: string;
  label: string;
  fastenerType: 'nails' | 'screws';
  supportConfig: 'double-ply' | 'single-ply';
  face: ConnectorFastenerSpec;
  joist: ConnectorFastenerSpec;
  factor: number;
  loads: Record<'DF' | 'SPF', { upliftLb: number; floorLb: number; snowLb: number; roofLb: number }>;
  sourceIds: string[];
  notes: string[];
}

export interface ConnectorProduct {
  productKey: string;
  model: string;
  family: string;
  manufacturer: string;
  description: string;
  finish: string;
  gauge: number;
  dimensionsIn: { width: number; height: number; seatDepth: number };
  nominalCarriedSizes: string[];
  requiredRoundHoles: { face: number; joist: number };
  optionalHoles: string;
  schedules: ConnectorSchedule[];
  catalogKey: string;
  tools: string[];
  sourceIds: string[];
  limits: string[];
}


export const CONNECTOR_PRODUCTS: Record<string, ConnectorProduct> = {
  LUS26Z: {
    productKey: 'LUS26Z',
    model: 'LUS26Z',
    family: 'LUS (LUS26)',
    manufacturer: 'Simpson Strong-Tie',
    description: 'Light-capacity U-shaped double-shear face-mount joist hanger for 2x6 nominal solid-sawn lumber (also listed in the 2x8 table).',
    finish: 'ZMAX (G185) galvanized steel',
    gauge: 18,
    dimensionsIn: { width: 1.5625, height: 4.75, seatDepth: 1.75 },
    nominalCarriedSizes: ['2x6'],
    requiredRoundHoles: { face: 4, joist: 4 },
    optionalHoles: 'Triangular/optional holes are for maximum-nailing loads; the tabulated minimum-nailing loads used here assume all round holes are filled and optional holes left open unless the load table footnote says otherwise.',
    catalogKey: 'simpson-lus26z-each',
    tools: ['Drill/driver or impact driver with 1/4 in hex bit for SD screws', 'Hammer and nail set for the nail option', 'Tape measure, pencil, square', 'Reciprocating/jigsaw or handsaw only if trimming non-rated blocking outside the connector (never cut/bend the hanger)'],
    sourceIds: ['simpson-lus-product', 'simpson-face-load-pdf', 'esr-3096', 'simpson-holes-note', 'simpson-sd-approved', 'simpson-corrosion', 'simpson-sd-product', 'retail-hd-lus26z', 'retail-lowes-lus26z', 'retail-hd-sd9112', 'retail-hd-sd9212', 'retail-simpson-nails'],
    limits: [
      'Do not bend, cut or remove hanger tabs; use an appropriate connector if the geometry does not fit.',
      'Loads below are allowable (ASD) tabulated values at the table load duration; do not mix with LRFD factored demand without the proper conversion and designer review.',
      'The project demand must be established separately; a catalog capacity is not a project approval.',
      'This library does not evaluate wind uplift, continuous load path, cross-grain bending, truss chord tension, seismic detailing or local code compliance.',
      'Single-ply 2x carrying members use the specific nail schedule and 0.77 load reduction; no screw schedule is approved for single-ply carrying members here.',
    ],
    schedules: [
      {
        id: 'lus26z-nails-double-ply',
        label: 'Nails — double 2x carrying member (standard tabulated nail schedule)',
        fastenerType: 'nails',
        supportConfig: 'double-ply',
        face: { model: '10d-common-0.148x3', display: '(4) 0.148 in × 3 in common nails — face/header', kind: 'nail', diameterIn: 0.148, lengthIn: 3, qty: 4, coatingClass: 'hdg', catalogKey: 'simpson-n10d3hdg-65', unit: 'nail' },
        joist: { model: '10d-common-0.148x3', display: '(4) 0.148 in × 3 in common nails — joist (double-shear)', kind: 'nail', diameterIn: 0.148, lengthIn: 3, qty: 4, coatingClass: 'hdg', catalogKey: 'simpson-n10d3hdg-65', unit: 'nail' },
        factor: 1,
        loads: {
          DF: { upliftLb: 1165, floorLb: 865, snowLb: 990, roofLb: 1060 },
          SPF: { upliftLb: 1000, floorLb: 745, snowLb: 850, roofLb: 910 },
        },
        sourceIds: ['simpson-face-load-pdf', 'simpson-lus-product', 'simpson-holes-note', 'simpson-corrosion', 'retail-simpson-nails'],
        notes: [
          'Nail values are from the downloaded face-mount solid-sawn load-table PDF. The current web table snippet showed roof 1,070 lb vs 1,060 lb in the PDF; the lower PDF value is used.',
          'Use HDG/ZMAX or stainless nails compatible with ZMAX/treated wood; drywall, bright, uncoated or electro-galvanized nails do not inherit the schedule.',
        ],
      },
      {
        id: 'lus26z-nails-single-ply',
        label: 'Nails — single-ply 2x carrying member (0.77 × table, shorter face nails)',
        fastenerType: 'nails',
        supportConfig: 'single-ply',
        face: { model: '10d-0.148x1.5', display: '(4) 0.148 in × 1-1/2 in nails — face/header (single-ply carrying member)', kind: 'nail', diameterIn: 0.148, lengthIn: 1.5, qty: 4, coatingClass: 'hdg', catalogKey: 'simpson-n10d15hdg-120', unit: 'nail' },
        joist: { model: '10d-common-0.148x3', display: '(4) 0.148 in × 3 in common nails — joist (double-shear)', kind: 'nail', diameterIn: 0.148, lengthIn: 3, qty: 4, coatingClass: 'hdg', catalogKey: 'simpson-n10d3hdg-65', unit: 'nail' },
        factor: 0.77,
        loads: {
          // Base tabulated loads; the single-ply 0.77 factor is applied once in evaluation.
          DF: { upliftLb: 1165, floorLb: 865, snowLb: 990, roofLb: 1060 },
          SPF: { upliftLb: 1000, floorLb: 745, snowLb: 850, roofLb: 910 },
        },
        sourceIds: ['simpson-lus-product', 'simpson-face-load-pdf', 'simpson-holes-note', 'simpson-corrosion'],
        notes: [
          'Single-ply 2x carrying member: use 0.148 in × 1-1/2 in nails in the header and 0.148 in × 3 in nails in the joist; reduce the tabulated resistance to 0.77 of table values (when 0.148×3 in nails are specified).',
          'No screw schedule is approved here for a single-ply carrying member.',
        ],
      },
      {
        id: 'lus26z-screws-double-ply',
        label: 'SD Connector screws #9 — double 2x carrying member (conservative ESR-3096 values)',
        fastenerType: 'screws',
        supportConfig: 'double-ply',
        face: { model: 'SD9112', display: '(4) #9 × 1-1/2 in Strong-Drive SD Connector screws (SD9112) — face/header', kind: 'screw', diameterIn: null, lengthIn: 1.5, qty: 4, coatingClass: 'sd-mech-galv', catalogKey: 'simpson-sd9112r100', unit: 'screw' },
        joist: { model: 'SD9212', display: '(4) #9 × 2-1/2 in Strong-Drive SD Connector screws (SD9212) — joist', kind: 'screw', diameterIn: null, lengthIn: 2.5, qty: 4, coatingClass: 'sd-mech-galv', catalogKey: 'simpson-sd9212r100', unit: 'screw' },
        factor: 1,
        loads: {
          DF: { upliftLb: 1180, floorLb: 990, snowLb: 1140, roofLb: 1240 },
          // SPF/HF screw values were not resolved conservatively in this run; mark unresolved rather than guess.
          SPF: { upliftLb: NaN, floorLb: NaN, snowLb: NaN, roofLb: NaN },
        },
        sourceIds: ['esr-3096', 'simpson-lus-product', 'simpson-sd-approved', 'simpson-corrosion', 'retail-hd-sd9112', 'retail-hd-sd9212'],
        notes: [
          'Conservative #9 screw row: 4-SD9112 face + 4-SD9212 joist; ESR-3096 values 1,180 uplift / 990 floor / 1,140 snow / 1,240 roof. The live Simpson web table snippet shows 1,105 / 1,270 / 1,380 for the same fastener combination; we do not use the higher values until the current report/table conflict is resolved with the printed manufacturer document.',
          'SD Connector screws are the only screws approved as alternate to nails with listed connectors. Generic wood screws, deck screws, structural screws of another model, mixed nail/screw groups or a different diameter/length do not inherit this schedule.',
          'Do not use #10 SD10212 values here; that is a separate row (1,205 / 1,385 / 1,505 in ESR-3096 snippets) and is outside this verified schedule.',
        ],
      },
    ],
  },
};

/** Catalog items for connections and build-up accessories. Identities/prices are labeled snapshots or samples. */
export function connectionCatalogItems(): PurchaseCatalogItem[] {
  const now = '2026-12-27';
  return [
    {
      itemKey: 'simpson-lus26z-each',
      kind: 'item',
      name: 'Simpson Strong-Tie LUS26Z 2x6 ZMAX face-mount joist hanger (each)',
      department: 'Hardware',
      supplier: 'Home Depot — observed listing snapshot',
      retailer: 'Home Depot',
      store: 'Not selected',
      productNumber: '100375105',
      sourceUrl: 'https://www.homedepot.com/p/Simpson-Strong-Tie-LUS-ZMAX-Galvanized-Face-Mount-Joist-Hanger-for-2x6-Nominal-Lumber-LUS26Z/100375105',
      price: 1.07,
      priceConfidence: 'observed',
      priceVerifiedAt: now,
      availability: 'unknown',
      availabilityCheckedAt: null,
      packQty: 1,
      packLabel: 'each',
      unit: 'hanger',
      capacityLb: undefined,
      notes: [
        'Exact model LUS26Z, Home Depot Internet #100375105 / Store SKU 865827, pack qty 1. Price is an observed browse-card snapshot ($1.07), not a checkout quote; local store stock unknown.',
        "Lowe's exact model LUS26Z, item 1203779 (Item #95991), observed listing snippet $1.98 each; direct page fetch returned 403. Price not checkout-verified.",
        'Connection/product limits are evaluated in the connection library; this shopping line does not approve the connection.',
      ].join(' '),
      source: 'sample',
    },
    {
      itemKey: 'simpson-sd9112r100',
      kind: 'item',
      name: 'Simpson Strong-Tie SD9112R100 #9 × 1-1/2 in SD Connector screws (100-pack)',
      department: 'Hardware',
      supplier: 'Home Depot — observed listing snapshot',
      retailer: 'Home Depot',
      store: 'Not selected',
      productNumber: '202071152',
      sourceUrl: 'https://www.homedepot.com/p/Simpson-Strong-Tie-9-x-1-1-2-in-1-4-Hex-Drive-Strong-Drive-SD-Connector-Screw-100-Pack-SD9112R100/202071152',
      price: 15.78,
      priceConfidence: 'observed',
      priceVerifiedAt: now,
      availability: 'unknown',
      packQty: 100,
      packLabel: 'box of 100',
      unit: 'screw',
      notes: [
        'Exact model SD9112R100, pack 100. Observed browse-card snapshot $15.78; other snippets showed $14.97–$15.90. Not checkout-verified. Lowe\'s item 3242494 has the same 100-pack; price not captured.',
        'Only for approved connectors/schedules; not a generic wood screw substitution.',
      ].join(' '),
      source: 'sample',
    },
    {
      itemKey: 'simpson-sd9212r100',
      kind: 'item',
      name: 'Simpson Strong-Tie SD9212R100-R #9 × 2-1/2 in SD Connector screws (100-pack)',
      department: 'Hardware',
      supplier: 'Home Depot — observed listing snapshot',
      retailer: 'Home Depot',
      store: 'Not selected',
      productNumber: '206101818',
      sourceUrl: 'https://www.homedepot.com/p/Simpson-Strong-Tie-Strong-Drive-9-x-2-1-2-in-SD-Structural-Connector-Screw-100-Pack-SD9212R100-R/206101818',
      price: 21.58,
      priceConfidence: 'observed',
      priceVerifiedAt: now,
      availability: 'unknown',
      packQty: 100,
      packLabel: 'box of 100',
      unit: 'screw',
      notes: [
        'Exact model SD9212R100-R, pack 100. Observed browse-card snapshot $21.58; other snippets showed $15.63–$24.60. Not checkout-verified. Lowe\'s 100-pack item 1002681476 price not captured.',
      ].join(' '),
      source: 'sample',
    },
    {
      itemKey: 'simpson-n10d15hdg-120',
      kind: 'item',
      name: 'Simpson N10DHDG-R 10d × 1-1/2 in HDG connector nails (1 lb, approx. 120 nails)',
      department: 'Hardware',
      supplier: 'Manual verification required',
      productNumber: 'N10DHDG-R',
      price: null,
      priceConfidence: 'unknown',
      availability: 'unknown',
      packQty: 120,
      packLabel: '1 lb box (approx. 120)',
      unit: 'nail',
      notes: [
        'Pack count/identity from indexed retailer listings (N10DHDG-R, 1 lb ≈ 120 nails); no Lowe\'s/Home Depot offer or current price confirmed. Price left unknown (never treated as free). Confirm label and hot-dip galvanized coating before purchase.',
      ].join(' '),
      source: 'sample',
    },
    {
      itemKey: 'simpson-n10d3hdg-65',
      kind: 'item',
      name: 'Simpson 10d × 3 in HDG connector nails (1 lb, approx. 65 nails)',
      department: 'Hardware',
      supplier: 'Manual verification required',
      productNumber: 'N10DHDG-R / 10DHDG (confirm length suffix)',
      price: null,
      priceConfidence: 'unknown',
      availability: 'unknown',
      packQty: 65,
      packLabel: '1 lb box (approx. 65)',
      unit: 'nail',
      notes: [
        'Approx. 65 nails/lb and HDG connector nail identity from indexed retailer/distributor listings; exact manufacturer length suffix, store offer and current price not confirmed. Price left unknown. Confirm 0.148 in × 3 in HDG common connector nails — do not substitute 10d × 1-1/2 in or bright nails.',
      ].join(' '),
      source: 'sample',
    },
    {
      itemKey: 'finish-transition-strip',
      kind: 'item',
      name: 'Floor transition / threshold reducer strip (36 in, sample estimate)',
      department: 'Flooring',
      supplier: "Lowe's - sample estimate",
      price: 18.98,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: 'each',
      unit: 'each',
      notes: 'Sample planning estimate for a local transition at an opening when finish stops at a doorway boundary. Select the profile for the actual floor height difference and confirm finish/threshold manufacturer compatibility.',
      source: 'sample',
    },
    {
      itemKey: 'floor-patch-screws-1lb',
      kind: 'item',
      name: 'Flooring underlayment / substrate screws, 1 lb (sample estimate)',
      department: 'Hardware',
      supplier: "Lowe's - sample estimate",
      price: 9.48,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: '1 lb box',
      unit: 'box',
      notes: 'Sample planning allowance for fastening an added plywood/underlayment layer; confirm length so screws do not protrude through the subfloor, and follow finish manufacturer requirements.',
      source: 'sample',
    },
    {
      itemKey: 'framing-nails-16d-1lb',
      kind: 'item',
      name: '16d common framing nails, 1 lb (sample estimate, approx. 50 nails)',
      department: 'Hardware',
      supplier: "Lowe's - sample estimate",
      price: 8.98,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: '1 lb box',
      unit: 'box',
      notes: 'Sample planning estimate for hand-driven framing takeoff. Counts are planning allowances tied to modeled connections/steps, not a sealed connector schedule. Confirm local framing nailing, connector manufacturer schedules and nail type/coating.',
      source: 'sample',
    },
    {
      itemKey: 'framing-nails-10d-1lb',
      kind: 'item',
      name: '10d common nails, 1 lb (sample estimate, approx. 65 nails)',
      department: 'Hardware',
      supplier: "Lowe's - sample estimate",
      price: 8.98,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: '1 lb box',
      unit: 'box',
      notes: 'Sample planning estimate for sheathing/deck blocking where a connector schedule does not govern. Confirm sheathing manufacturer nailing, edge/field spacing and code requirements.',
      source: 'sample',
    },
    {
      itemKey: 'sheathing-nails-8d-1lb',
      kind: 'item',
      name: '8d ring-shank sheathing nails, 1 lb (sample estimate, approx. 90 nails)',
      department: 'Hardware',
      supplier: "Lowe's - sample estimate",
      price: 9.48,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: '1 lb box',
      unit: 'box',
      notes: 'Sample planning allowance computed from modeled wall/roof sheathing perimeter at 6 in o.c. and field at 12 in o.c. Confirm the actual panel manufacturer schedule and local code; screws may be required for some assemblies. Galvanized coating appropriate to exposure.',
      source: 'sample',
    },
    {
      itemKey: 'roofing-nails-1lb',
      kind: 'item',
      name: 'Roofing nails, 1 lb (sample estimate, approx. 150 nails)',
      department: 'Roofing',
      supplier: "Lowe's - sample estimate",
      price: 8.48,
      priceConfidence: 'estimate',
      availability: 'unknown',
      packQty: 1,
      packLabel: '1 lb box',
      unit: 'box',
      notes: 'Sample planning allowance based on 4 nails per shingle and bundle coverage. Confirm shingle manufacturer nail length, placement, count and high-wind requirements; starter/ridge coverage is an allowance, not a sealed roof schedule.',
      source: 'sample',
    },
  ];
}

export function sourceById(id: string): ConnectionRuleSource | undefined {
  return CONNECTION_SOURCES.find((s) => s.id === id);
}

function fmtIn(n: number): string {
  return `${(Math.round(n * 1000) / 1000).toFixed(3)} in`;
}

function memberSummary(m: ConnectionMember): string {
  return `${m.nominal} ${m.role} (${fmtIn(m.actualThicknessIn)} × ${fmtIn(m.actualWidthIn)}, ${m.species}${m.plies ? `, ${m.plies} ply` : ''}${m.treated ? ', treated' : ''})`;
}

function sameNominal(m: ConnectionMember, nominal: string): boolean {
  return m.nominal.replace(/\s+/g, '').toLowerCase() === nominal.toLowerCase();
}

/** Demand reaction for a simple one-way member. */
export function connectionDemandFor(intent: ConnectionIntent): { floorLb?: number; basis: string } {
  const d = intent.demand;
  if (d.floorLb !== undefined && Number.isFinite(d.floorLb)) {
    return { floorLb: d.floorLb, basis: `User/project-specified floor reaction ${d.floorLb.toFixed(1)} lb (${d.source})` };
  }
  if (d.floorLivePsf !== undefined && intent.geometry.spacingIn > 0 && intent.geometry.spanIn > 0) {
    const dead = d.deadPsf ?? 0;
    const tribWidthFt = intent.geometry.spacingIn / 12;
    const total = (d.floorLivePsf + dead) * tribWidthFt * (intent.geometry.spanIn / 12);
    return {
      floorLb: total,
      basis: `Simple one-way reaction: (${d.floorLivePsf} psf live + ${dead} psf dead) × ${tribWidthFt.toFixed(4)} ft tributary width × ${(intent.geometry.spanIn / 12).toFixed(3)} ft span = ${total.toFixed(1)} lb (${d.source})`,
    };
  }
  return { basis: `No numeric floor reaction could be derived (${d.source || 'no source'}); demand unresolved.` };
}

function normalizeFastener(input: Partial<ConnectionFastenerChoice> | undefined, spec: ConnectorFastenerSpec, group: 'face' | 'joist'): ConnectionCheck {
  const src = spec.catalogKey === 'simpson-sd9112r100' || spec.catalogKey === 'simpson-sd9212r100' ? ['esr-3096', 'simpson-sd-approved', 'simpson-lus-product'] : ['simpson-face-load-pdf', 'simpson-holes-note'];
  const base = { id: `fastener-${group}`, sourceIds: src };
  if (!input) {
    return { ...base, status: 'verified', title: `${group === 'face' ? 'Face/header' : 'Joist'} fasteners match the selected schedule`, detail: `No override supplied; schedule calls for ${spec.display}.` };
  }
  const problems: string[] = [];
  const kind = input.kind ?? spec.kind;
  if (kind !== spec.kind) problems.push(`type ${kind} ≠ required ${spec.kind}`);
  const model = (input.model ?? '').trim();
  if (model) {
    const isSD = spec.kind === 'screw' && /^SD9(112|212)(-R100)?$/i.test(model.replace(/\s+/g, ''));
    const isNail = spec.kind === 'nail' && /^(10d|0\.148)/i.test(model);
    if (spec.kind === 'screw' && !isSD) problems.push(`model "${model}" is not the exact SD Connector screw ${spec.model}`);
    if (spec.kind === 'nail' && (!isNail || /bright|drywall|electro|galv(?!.*(hdg|hot|zmax))/i.test(input.coating ?? '') && !/^(10d|0\.148)/i.test(model))) problems.push(`model "${model}" is not the specified 10d common connector nail`);
    if (spec.kind === 'nail' && isNail) {
      // A 10d label alone is not enough; check the actual length below. Model mismatch is captured by length.
      if (!/^(10d|0\.148)/i.test(model)) problems.push(`model "${model}" is not the specified nail`);
    }
  }
  if (input.lengthIn !== undefined && Math.abs(input.lengthIn - spec.lengthIn) > 1e-6) problems.push(`length ${input.lengthIn} in ≠ required ${spec.lengthIn} in`);
  if (input.diameterIn !== undefined && spec.diameterIn !== null && Math.abs(input.diameterIn - spec.diameterIn) > 0.002) problems.push(`diameter ${input.diameterIn} in ≠ required ${spec.diameterIn} in`);
  if (input.qty !== undefined && Math.round(input.qty) !== spec.qty) problems.push(`count ${input.qty} ≠ required ${spec.qty}`);
  if (input.coating !== undefined) {
    const c = input.coating.toLowerCase();
    if (spec.coatingClass === 'hdg') {
      if (!/hdg|hot[- ]?dip|zmax|g185|stainless/.test(c)) problems.push(`coating "${input.coating}" is not hot-dip galvanized / ZMAX / stainless required with ZMAX connector`);
    } else if (!/sd|mech|double[- ]?barrier|zmax|stainless/.test(c)) {
      problems.push(`coating "${input.coating}" is not the SD connector screw coating or stainless`);
    }
  }
  if (!problems.length && !model && input.lengthIn === undefined && input.qty === undefined) {
    return { ...base, status: 'unresolved', title: `${group === 'face' ? 'Face/header' : 'Joist'} fastener override lacks enough identity evidence`, detail: `A partial override was supplied without model, length/count; cannot confirm it matches ${spec.display}. Supply the full model/size/count/coating or remove the override.` };
  }
  if (problems.length) {
    return { ...base, status: 'failed', title: `Wrong ${group === 'face' ? 'face/header' : 'joist'} fastener — schedule does not apply`, detail: `Required: ${spec.display}. Supplied: ${input.model ?? input.kind ?? 'unspecified'}${input.lengthIn !== undefined ? `, length ${input.lengthIn} in` : ''}${input.diameterIn !== undefined ? `, dia ${input.diameterIn} in` : ''}${input.qty !== undefined ? `, qty ${input.qty}` : ''}${input.coating ? `, coating ${input.coating}` : ''}. Problems: ${problems.join('; ')}. Same length, "structural" marketing, "galvanized" or penny designation alone is never equivalence.`, consequence: 'Using an unlisted fastener can reduce the connection below the assumed capacity; do not install until the exact listed fastener is purchased or a qualified designer approves a tested alternate.' };
  }
  return { ...base, status: 'verified', title: `${group === 'face' ? 'Face/header' : 'joist'} fasteners match the selected schedule`, detail: `Supplied ${model || spec.model}, ${input.lengthIn ?? spec.lengthIn} in, qty ${input.qty ?? spec.qty}, coating accepted (${input.coating ?? 'schedule default'}). Matches ${spec.display}.` };
}

function chooseSchedule(product: ConnectorProduct, intent: ConnectionIntent): ConnectorSchedule {
  const pref = intent.schedulePreference ?? 'auto';
  const support = intent.supportConfig ?? (intent.members.support.plies && intent.members.support.plies >= 2 ? 'double-ply' : /single/i.test(intent.members.support.role) ? 'single-ply' : 'double-ply');
  if (pref === 'nails') return product.schedules.find((s) => s.fastenerType === 'nails' && s.supportConfig === support) ?? product.schedules[0];
  if (pref === 'screws') return product.schedules.find((s) => s.fastenerType === 'screws' && s.supportConfig === support) ?? product.schedules.find((s) => s.fastenerType === 'screws')!;
  if (support === 'single-ply') return product.schedules.find((s) => s.supportConfig === 'single-ply')!;
  return product.schedules.find((s) => s.fastenerType === 'nails' && s.supportConfig === 'double-ply')!;
}

/** Evaluate connection intents against the connection library. */
export function evaluateConnections(project: Project, catalog: PurchaseCatalogItem[]): ConnectionEvaluation[] {
  const intents = project.connections ?? [];
  const evals: ConnectionEvaluation[] = [];
  for (const intent of intents) {
    const product = intent.productKey ? CONNECTOR_PRODUCTS[intent.productKey] : intent.kind === 'joist-hanger' ? CONNECTOR_PRODUCTS.LUS26Z : undefined;
    const carried = intent.members.carried;
    const support = intent.members.support;
    const checks: ConnectionCheck[] = [];
    const src = (...ids: string[]): string[] => ids;
    if (intent.kind !== 'joist-hanger' || !product) {
      checks.push({ id: 'scope', status: 'unsupported', title: 'No verified connection library rule for this intent', detail: `Intent kind "${intent.kind}" or product "${intent.productKey ?? '(none)'}" is not implemented. Use direct-bearing / prescriptive framing verification by a qualified person; this connection is not approved by BuildWorks.`, consequence: 'Unimplemented connection checks are never passes.', sourceIds: [] });
      evals.push(baseUnsupported(intent, checks));
      continue;
    }
    const count = Math.max(1, Math.round(intent.geometry.carriedMemberEnds ?? 1));
    const cfgSupport = intent.supportConfig ?? 'double-ply';
    let schedule = chooseSchedule(product, intent);
    // If an explicit screw preference is combined with single-ply support, no schedule exists: mark unresolved.
    if ((intent.schedulePreference ?? 'auto') === 'screws' && cfgSupport === 'single-ply') {
      schedule = product.schedules.find((s) => s.fastenerType === 'screws')!;
    }
    const env = intent.environment;
    const species = carried.species === 'DF' || carried.species === 'SP' ? 'DF' : carried.species === 'SPF' || carried.species === 'HF' ? 'SPF' : 'other';
    const sourceMain = schedule.sourceIds;

    // 1. Product applicability, carried member geometry.
    let geometryOk = true;
    const geoProblems: string[] = [];
    if (!product.nominalCarriedSizes.includes(carried.nominal.replace(/\s+/g, '').toLowerCase())) { geometryOk = false; geoProblems.push(`carried member "${carried.nominal}" is not in the ${product.model} listed size(s) ${product.nominalCarriedSizes.join(', ')}`); }
    if (Math.abs(carried.actualThicknessIn - 1.5) > 0.05) { geometryOk = false; geoProblems.push(`carried member actual thickness ${carried.actualThicknessIn} in ≠ nominal 2x (1.5 in)`); }
    if (carried.actualWidthIn < 5.25) { geometryOk = false; geoProblems.push(`carried member actual width ${carried.actualWidthIn} in is below 2x6 (5.5 in nominal actual)`); }
    if ((intent.geometry.bearingIn ?? 0) + 1e-6 < product.dimensionsIn.seatDepth - 0.25) { geometryOk = false; geoProblems.push(`seat bearing ${intent.geometry.bearingIn ?? 0} in is less than the ${product.dimensionsIn.seatDepth} in hanger seat`); }
    checks.push({
      id: 'geometry',
      status: geometryOk ? 'verified' : 'failed',
      title: geometryOk ? 'Hanger geometry, seat and carried member match LUS26Z' : 'Hanger does not fit the carried member / bearing as modeled',
      detail: geometryOk
        ? `${product.model} is 1-9/16 in wide × 4-3/4 in high with a 1-3/4 in seat; carried member ${memberSummary(carried)} fits with ${(intent.geometry.bearingIn ?? product.dimensionsIn.seatDepth).toFixed(3)} in bearing. Support member: ${memberSummary(support)}.`
        : `${geoProblems.join('; ')}. Use the correct hanger size or restore the member/bearing; do not bend, cut or remove hanger tabs.`,
      consequence: geometryOk ? undefined : 'A hanger forced onto the wrong member or bearing cannot be assumed to carry the tabulated load.',
      sourceIds: src('simpson-lus-product', 'simpson-face-load-pdf', 'retail-hd-lus26z'),
    });

    // 2. Species basis.
    if (species === 'other') {
      checks.push({ id: 'species', status: 'unresolved', title: 'Lumber species/grade basis not established', detail: `Species "${carried.species}" is not DF/SP or SPF/HF. The tabulated loads are group-specific; an engineer must map the actual species/grade before using the table.`, sourceIds: sourceMain });
    }

    // 3. Supporting member configuration / schedule compatibility.
    const supportOk = !(schedule.fastenerType === 'screws' && cfgSupport === 'single-ply');
    checks.push({
      id: 'support-config',
      status: supportOk ? 'verified' : 'unresolved',
      title: supportOk ? `Schedule applies to modeled supporting member (${cfgSupport})` : 'No approved screw schedule for a single-ply 2x carrying member',
      detail: supportOk
        ? cfgSupport === 'single-ply'
          ? 'Supporting member is modeled as a single-ply 2x carrying member. Selected nail schedule uses 0.148×1-1/2 in face nails, 0.148×3 in joist nails and the 0.77 table reduction.'
          : 'Supporting member is modeled as a double 2x carrying member; standard tabulated schedule applies.'
        : 'Simpson\'s product note gives a specific shorter-nail and 0.77 reduction path for single-ply 2x carrying members with nails. No equivalent SD screw schedule was verified in this library for a single-ply carrying member. Use the nail schedule, add a second ply/double the carrying member, or obtain a project-specific connector design.',
      consequence: supportOk ? undefined : 'A screw schedule copied from the double-ply table does not apply to a single-ply header; the changed supporting member must be rechecked.',
      sourceIds: src('simpson-lus-product', 'simpson-face-load-pdf', 'esr-3096'),
    });

    // 4. Fastener schedule checks (wrong fastener, mix, coating, diameter, length, count).
    const f = intent.fasteners;
    const mixed = !!f?.mixed;
    if (mixed) {
      checks.push({ id: 'mix', status: 'failed', title: 'Mixed nail/screw or mixed fastener schedule not permitted', detail: 'Mixed nail/screw or mixed fastener schedule not permitted. The intent supplies a mixed schedule. The published LUS26Z schedules use one fastener type; fastener values may not be combined or multiplied across groups. Choose the nail schedule or the SD screw schedule as a whole.', consequence: 'Unverified mixed schedules do not inherit a pass.', sourceIds: src('simpson-holes-note', 'simpson-sd-approved', 'esr-3096') });
    } else {
      checks.push({ id: 'mix', status: 'verified', title: 'Single fastener schedule (no mixing)', detail: `All four face and four joist fasteners use ${schedule.fastenerType === 'nails' ? 'the nail' : 'the SD Connector screw'} schedule: ${schedule.label}. Optional holes are not counted as filled.`, sourceIds: src('simpson-holes-note', 'esr-3096') });
    }
    const faceCheck = normalizeFastener(f?.face, schedule.face, 'face');
    const joistCheck = normalizeFastener(f?.joist, schedule.joist, 'joist');
    checks.push({ ...faceCheck, sourceIds: [...new Set([...faceCheck.sourceIds, ...sourceMain])] });
    checks.push({ ...joistCheck, sourceIds: [...new Set([...joistCheck.sourceIds, ...sourceMain])] });
    // Swapped group check is naturally caught by expected model/length; add explicit check when face looks like joist.
    if (f?.face?.lengthIn !== undefined && f.face.lengthIn !== schedule.face.lengthIn && f?.joist?.lengthIn !== schedule.joist.lengthIn) {
      checks.push({ id: 'swapped-groups', status: 'failed', title: 'Face and joist fastener groups appear swapped', detail: `Face/header requires ${schedule.face.lengthIn} in (${schedule.face.model}); joist requires ${schedule.joist.lengthIn} in (${schedule.joist.model}). Supplied face ${f?.face?.lengthIn ?? '?'} in and joist ${f?.joist?.lengthIn ?? '?'} in. Do not swap groups.`, sourceIds: src('simpson-holes-note', 'simpson-lus-product') });
    }

    // 5. Corrosion / exposure.
    let corrosionStatus: DecisionStatus = 'verified';
    let corrosionDetail = '';
    if (env === 'coastal') { corrosionStatus = 'unresolved'; corrosionDetail = 'Coastal/high-exposure environment: ZMAX G185 or SD mechanical galvanized fasteners may not be sufficient; stainless or another manufacturer-reviewed system may be required. Leaving unresolved.'; }
    else if (env === 'unknown') { corrosionStatus = 'unresolved'; corrosionDetail = 'Exposure is unknown. Confirm interior-dry vs exterior/treated/wet service before selecting coating; ZMAX connector plus compatible fasteners is assumed only for ordinary exterior/treated use.'; }
    else if (env === 'exterior-treated') { corrosionDetail = 'Exterior/treated exposure: LUS26Z ZMAX (G185) plus HDG/ZMAX nails or SD connector screws is a compatible pairing under the manufacturer coating guidance; field-cut/damaged coating and coastal exposure need judgment.'; }
    else { corrosionDetail = 'Interior-dry exposure: ZMAX connector and the listed fastener coatings are acceptable for the modeled service condition; avoid contact with incompatible metals or unlisted coatings.'; }
    checks.push({ id: 'corrosion', status: corrosionStatus, title: corrosionStatus === 'verified' ? 'Corrosion compatibility within ordinary exposure scope' : 'Corrosion/exposure compatibility unresolved', detail: corrosionDetail, sourceIds: src('simpson-corrosion', 'retail-hd-lus26z', 'simpson-sd-approved') });

    // 6. Demand vs capacity.
    const demand = connectionDemandFor(intent);
    const loads = species === 'other' ? null : schedule.loads[species];
    const basis = demand.basis;
    let demandStatus: DecisionStatus = 'verified';
    let governingUtil: number | undefined;
    const demandPairs: Array<{ key: 'floor' | 'snow' | 'roof' | 'uplift'; label: string; demandLb?: number; capLb?: number; rawCap?: number }> = [
      { key: 'floor', label: 'Floor (100)', demandLb: demand.floorLb, rawCap: loads?.floorLb },
      { key: 'snow', label: 'Snow (115)', demandLb: intent.demand.snowLb, rawCap: loads?.snowLb },
      { key: 'roof', label: 'Roof (125)', demandLb: intent.demand.roofLb, rawCap: loads?.roofLb },
      { key: 'uplift', label: 'Uplift (160)', demandLb: intent.demand.upliftLb, rawCap: loads?.upliftLb },
    ];
    if (!demand.floorLb && intent.demand.snowLb === undefined && intent.demand.roofLb === undefined && intent.demand.upliftLb === undefined) {
      demandStatus = 'unresolved';
      checks.push({ id: 'demand', status: 'unresolved', title: 'Connection demand not established', detail: `${basis} A catalog capacity does not validate the project load. Supply floor/snow/roof/uplift demand with its basis.`, sourceIds: src('simpson-lus-product', 'esr-3096') });
    } else if (species === 'other' || !loads) {
      demandStatus = 'unresolved';
      checks.push({ id: 'demand', status: 'unresolved', title: 'Demand/capacity comparison not established', detail: `${basis} Capacity table is species-specific and the species/grade was not mapped.`, sourceIds: sourceMain });
    } else {
      let anyOver = false;
      let anyNaN = false;
      const details: string[] = [];
      for (const d of demandPairs) {
        if (d.demandLb === undefined) continue;
        const cap = d.rawCap !== undefined ? d.rawCap * schedule.factor : undefined;
        if (cap === undefined || !Number.isFinite(cap)) { anyNaN = true; details.push(`${d.label}: demand ${d.demandLb.toFixed(1)} lb — capacity not established for this species/schedule`); continue; }
        d.capLb = cap;
        const util = d.demandLb / cap;
        if (Number.isFinite(util)) governingUtil = Math.max(governingUtil ?? 0, util);
        if (d.demandLb > cap + 1e-6) anyOver = true;
        details.push(`${d.label}: demand ${d.demandLb.toFixed(1)} lb vs allowable ${cap.toFixed(1)} lb${schedule.factor !== 1 ? ` (${schedule.factor} × ${d.rawCap!.toFixed(0)} table)` : ''} = ${(util * 100).toFixed(1)}% utilized ${d.demandLb > cap ? '— OVER' : '— within tabulated allowable'}`);
      }
      if (anyOver) { demandStatus = 'failed'; }
      else if (anyNaN) { demandStatus = 'unresolved'; }
      checks.push({
        id: 'demand',
        status: demandStatus,
        title: demandStatus === 'failed' ? 'Project demand exceeds the tabulated allowable' : demandStatus === 'unresolved' ? 'Demand/capacity comparison incomplete' : 'Project demand within tabulated allowable (limited load cases checked)',
        detail: `${basis}. ${species === 'SPF' ? 'Using SPF/HF table column' : 'Using DF/SP table column'}. ${details.join('; ')}.${schedule.fastenerType === 'screws' ? ' Conservative ESR-3096 #9 screw values used; higher live-table values are not used.' : ''} This checks only the supplied load cases; unlisted load cases (e.g., uplift, wind, seismic, cross-grain bending) remain unresolved.`,
        consequence: demandStatus === 'failed' ? 'Do not use this schedule at this demand; upsize the hanger/fastener system or reduce the span/tributary load with a qualified designer.' : demandStatus === 'unresolved' ? 'Do not treat missing load cases as passing.' : undefined,
        sourceIds: sourceMain,
      });
    }

    // 7. Load basis sanity: if demand source explicitly says LRFD/factored, don't compare directly to allowable.
    if (/lrfd|factored/i.test(intent.demand.source)) {
      demandStatus = 'unresolved';
      checks.push({ id: 'load-basis', status: 'unresolved', title: 'Factored/LRFD demand mixed with allowable table', detail: 'The demand source mentions LRFD/factored loads, while the tabulated connector loads used here are allowable (ASD). Do not compare them directly; convert with the correct load combination or obtain a designer-reviewed schedule.', sourceIds: src('simpson-face-load-pdf', 'esr-3096') });
    }

    // 8. Takeoff, packages, card.
    const takeoff: ConnectionTakeoffCount[] = [
      { group: 'face', model: schedule.face.model, spec: schedule.face.display, qtyPerConnection: schedule.face.qty, connectionCount: count, totalQty: schedule.face.qty * count, unit: schedule.face.unit },
      { group: 'joist', model: schedule.joist.model, spec: schedule.joist.display, qtyPerConnection: schedule.joist.qty, connectionCount: count, totalQty: schedule.joist.qty * count, unit: schedule.joist.unit },
    ];
    const packages: ConnectionPackageLine[] = [];
    // Combine identical retail items across face/joist groups before rounding to packs. Example: the nail
    // schedule uses the same 1 lb nail box on both groups; separate rounding would over-count packs vs the cart.
    const packGroups = new Map<string, { model: string; units: number }>();
    packGroups.set(product.catalogKey, { model: product.model, units: count });
    for (const [spec, totalQty] of [[schedule.face, takeoff[0].totalQty], [schedule.joist, takeoff[1].totalQty]] as Array<[ConnectorFastenerSpec, number]>) {
      const g = packGroups.get(spec.catalogKey);
      if (g) g.units += totalQty;
      else packGroups.set(spec.catalogKey, { model: spec.model, units: totalQty });
    }
    for (const [catalogKey, g] of packGroups) {
      const cat = catalog.find((c) => c.itemKey === catalogKey);
      const packQty = Math.max(1, cat?.packQty ?? 1);
      const packs = Math.ceil(g.units / packQty);
      const unitPrice = cat && cat.price !== null && Number.isFinite(cat.price) ? cat.price : null;
      packages.push({ catalogKey, model: g.model, label: cat?.name ?? catalogKey, unitsNeeded: g.units, packQty, packs, unitPrice, extended: unitPrice !== null ? unitPrice * packs : null, priceConfidence: cat?.priceConfidence ?? 'unknown', unknownPrice: unitPrice === null });
    }

    const countsText = `${count} hanger${count === 1 ? '' : 's'} × (${schedule.face.qty} face/header + ${schedule.joist.qty} joist fasteners) = ${takeoff[0].totalQty} ${schedule.face.unit}${takeoff[0].totalQty === 1 ? '' : 's'} face side (${schedule.face.model}) + ${takeoff[1].totalQty} ${schedule.joist.unit}${takeoff[1].totalQty === 1 ? '' : 's'} joist side (${schedule.joist.model}).`;
    const card = {
      whatGoesWhere: `${product.model} ${product.finish} hanger seated under the end of each ${carried.nominal} carried member, face nailed to the supporting ${support.nominal} (${cfgSupport === 'single-ply' ? 'single-ply' : 'double-ply'} as modeled). Fill every round face/header hole (${schedule.face.qty}) and every round joist hole (${schedule.joist.qty}); leave optional triangular holes open unless a higher tabulated load is specifically verified. Do not bend/remove tabs.`,
      howMany: countsText,
      tool: schedule.fastenerType === 'screws' ? 'Impact driver or drill/driver with 1/4 in hex bit for the SD Connector screws; driver bit is typically included/listed. No predrilling required by the product listing. Do not use an unlisted bit/screw.' : 'Hammer sized for the nails and a nail set; hold the hanger tight to the header and drive nails full length straight. Do not substitute a nail gun or shorter nail without written approval.',
      sequence: '1) Confirm carried member end is square, correct depth and full 1-3/4 in seat bearing. 2) Hold/seat hanger on the supporting member layout line with the top flange/seat aligned. 3) Fasten face/header round holes first (4 per hanger). 4) Seat the joist fully in the hanger and drive the 4 joist round holes (double-shear). 5) Check hanger tight, no gap/twist, all specified holes filled, tabs intact. 6) Inspect before sheathing/covering or loading.',
      why: schedule.fastenerType === 'nails'
        ? `The nail schedule is the published tabulated LUS26 option (${schedule.label}); DF/SP floor capacity ${(loads?.floorLb ?? NaN).toFixed(0)} lb, uplift ${(loads?.upliftLb ?? NaN).toFixed(0)} lb. Demand checked against allowable values; load-duration and species basis must match the table.`
        : `The SD screw option replaces nails only as a complete listed system (${schedule.label}); conservative ESR-3096 #9 values used (floor ${loads?.floorLb ?? 'n/a'} lb, uplift ${loads?.upliftLb ?? 'n/a'} lb). A generic screw of the same length is not equivalent.`,
      limits: `${product.limits.join(' ')} ${schedule.notes.join(' ')}`,
    };

    // Overall status.
    const status: DecisionStatus = checks.some((c) => c.status === 'failed') ? 'failed' : checks.some((c) => c.status === 'unresolved' || c.status === 'unsupported') ? 'unresolved' : 'verified';
    const demandVal = demand.floorLb;
    evals.push({
      id: intent.id,
      name: intent.name,
      productModel: product.model,
      status,
      scheduleId: schedule.id,
      scheduleLabel: schedule.label,
      demandBasis: basis,
      demandLb: demandVal !== undefined ? Math.round(demandVal * 10) / 10 : undefined,
      capacityLb: loads?.floorLb !== undefined ? Math.round(loads.floorLb * schedule.factor * 10) / 10 : undefined,
      utilizationPct: governingUtil !== undefined ? Math.round(governingUtil * 1000) / 10 : undefined,
      carriedFormatted: memberSummary(carried),
      supportFormatted: memberSummary(support),
      checks,
      takeoff,
      packages,
      tools: product.tools,
      card,
      sources: [...new Set([...checks.flatMap((c) => c.sourceIds), ...product.sourceIds])],
    });
  }
  return evals;
}

function baseUnsupported(intent: ConnectionIntent, checks: ConnectionCheck[]): ConnectionEvaluation {
  return {
    id: intent.id,
    name: intent.name,
    productModel: intent.productKey,
    status: 'unsupported',
    checks,
    takeoff: [],
    packages: [],
    tools: [],
    card: { whatGoesWhere: 'Not evaluated by the connection library.', howMany: 'Not computed.', tool: 'Not specified.', sequence: 'Do not install based on this card. Obtain a project-specific detail.', why: 'No verified rule for this connection intent.', limits: 'Unsupported connection intents are never passes.' },
    sources: [],
  };
}

/** Connection intent derived from the accepted shed scenario for framing-only planning checks (not a hanger). */
export function connectionRequirementItems(evals: ConnectionEvaluation[]): Array<{ itemKey: string; qty: number; description: string }> {
  const out: Array<{ itemKey: string; qty: number; description: string }> = [];
  const add = (itemKey: string, qty: number, description: string) => {
    if (qty <= 0) return;
    const found = out.find((x) => x.itemKey === itemKey);
    if (found) found.qty += qty;
    else out.push({ itemKey, qty, description });
  };
  for (const ev of evals) {
    if (ev.status === 'unsupported') continue;
    for (const p of ev.packages) {
      if (p.unknownPrice || p.packs <= 0) add(p.catalogKey, p.unitsNeeded, `${ev.name} — ${p.label}`);
      else add(p.catalogKey, p.unitsNeeded, `${ev.name} — ${p.label}`);
    }
    // The loop above uses unitsNeeded; the catalog packQty rounds to packs. Avoid double adding.
  }
  // Deduplicate identical itemKey/qty? Merged above.
  return out;
}

/** Convert connection evaluations into validation issues for the shared analysis. */
export function connectionIssues(evals: ConnectionEvaluation[]): Array<{
  id: string; code: string; severity: 'error' | 'warning' | 'pass' | 'info'; category: 'structural' | 'code' | 'shopping'; title: string; message: string; nodeId?: string; data?: Record<string, string | number | boolean | null>;
}> {
  const issues: Array<{ id: string; code: string; severity: 'error' | 'warning' | 'pass' | 'info'; category: 'structural' | 'code' | 'shopping'; title: string; message: string; nodeId?: string; data?: Record<string, string | number | boolean | null> }> = [];
  for (const ev of evals) {
    if (ev.status === 'verified') {
      issues.push({
        id: `conn:${ev.id}:ok`,
        code: 'connection.schedule-verified',
        severity: 'pass',
        category: 'structural',
        title: `Connection verified within scope — ${ev.name} (${ev.productModel ?? 'n/a'})`,
        message: `${ev.scheduleLabel ?? ''}. ${ev.demandBasis ?? ''}. ${ev.takeoff.map((t) => `${t.totalQty} ${t.unit} ${t.model} (${t.group})`).join('; ')}. ${ev.card.howMany} Review the connection card for tool, sequence and limits.`,
        data: { product: ev.productModel ?? '', schedule: ev.scheduleId ?? '', demandLb: ev.demandLb ?? 0, capacityLb: ev.capacityLb ?? 0, utilizationPct: ev.utilizationPct ?? 0 },
      });
    } else {
      const failed = ev.checks.filter((c) => c.status === 'failed');
      const unresolved = ev.checks.filter((c) => c.status === 'unresolved' || c.status === 'unsupported');
      const top = failed[0] ?? unresolved[0];
      issues.push({
        id: `conn:${ev.id}:${ev.status}`,
        code: ev.status === 'failed' ? 'connection.schedule-failed' : ev.status === 'unsupported' ? 'connection.unsupported' : 'connection.unresolved',
        severity: ev.status === 'failed' ? 'error' : 'warning',
        category: 'structural',
        title: `Connection ${ev.status.toUpperCase()} — ${ev.name} (${ev.productModel ?? 'n/a'})`,
        message: `${ev.scheduleLabel ? `Schedule considered: ${ev.scheduleLabel}. ` : ''}${top ? `${top.title}: ${top.detail}` : 'Not verified.'} ${failed.length + unresolved.length > 1 ? `(${failed.length} failed, ${unresolved.length} unresolved checks.)` : ''} One unresolved connector stays visible even if every other check passes.`,
        data: { product: ev.productModel ?? '', schedule: ev.scheduleId ?? '', failedChecks: failed.length, unresolvedChecks: unresolved.length },
      });
    }
    for (const p of ev.packages) {
      if (p.unknownPrice) {
        issues.push({
          id: `conn:${ev.id}:price:${p.catalogKey}`,
          code: 'connection.price-unknown',
          severity: 'warning',
          category: 'shopping',
          title: `Connection hardware price unknown — ${p.model}`,
          message: `${p.label}: ${p.packs} pack(s) required (${p.unitsNeeded} units, pack qty ${p.packQty}); price unknown. It is excluded from known totals and never treated as free. Confirm exact model/coating and local price.`,
        });
      }
    }
  }
  return issues;
}

export function connectionSourceDigest(): Array<{ id: string; title: string; issuer: string; url: string; retrieved: string; edition?: string; location?: string; limits: string }> {
  return CONNECTION_SOURCES.map((s) => ({ id: s.id, title: s.title, issuer: s.issuer, url: s.url, retrieved: s.retrieved, edition: s.edition, location: s.location, limits: s.limits }));
}

export function connectionAnalysisSummary(evals: ConnectionEvaluation[] | undefined): string {
  if (!evals?.length) return '';
  const verified = evals.filter((e) => e.status === 'verified').length;
  const failed = evals.filter((e) => e.status === 'failed').length;
  const unresolved = evals.filter((e) => e.status === 'unresolved' || e.status === 'unsupported').length;
  return `${verified} verified, ${failed} failed, ${unresolved} unresolved`;
}
