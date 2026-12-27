export interface OfficialSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  retrieved: string;
  usedFor: string;
  limits: string;
}

/** Sources consulted for the Tennessee shed scenario. Re-check before relying on them. */
export const OFFICIAL_SOURCES: OfficialSource[] = [
  {
    id: 'tn-sfmo-codes',
    title: "Tennessee State Fire Marshal's Office Currently Adopted Codes",
    publisher: 'Tennessee Department of Commerce & Insurance',
    url: 'https://tn.gov/commerce/fire/codes-enforcement/history.html',
    retrieved: '2026-12-27',
    usedFor: 'Statewide code adoption context: IRC 2018 edition with amendments (effective 7/16/2020) and IBC 2021 (effective 4/17/2025) among other codes.',
    limits: 'Adoption summary only. Local governments that enforce their own codes or opt out may differ. No code text or local amendment is quoted or interpreted here.',
  },
  {
    id: 'tn-sfmo-residential',
    title: 'Residential Permits',
    publisher: 'Tennessee Department of Commerce & Insurance, State Fire Marshal\'s Office',
    url: 'https://tn.gov/commerce/fire/residential-permits.html',
    retrieved: '2026-12-27',
    usedFor: 'States that the 2018 IRC and 2018 IECC are adopted and that a state residential building permit is not required for detached garages, sheds, barns or other detached structures not used for living purposes; also explains local enforcement / opt-out.',
    limits: 'This state-permit statement is not a local zoning or permit determination and does not address local codes, setbacks, HOAs or inspection requirements.',
  },
  {
    id: 'irc-r105-2',
    title: 'IRC Section R105.2 permit-exemption baseline (one-story detached accessory structures ≤ 200 sq ft)',
    publisher: 'International Code Council model code, referenced by local adoption pages (e.g. Madison County, TN)',
    url: 'https://madisoncountytn.gov/573/Permit-Exemptions',
    retrieved: '2026-12-27',
    usedFor: 'Labeled scenario search bound of 64–200 sq ft footprint, based on the common model-code exemption size for one-story detached accessory structures.',
    limits: 'Not a determination for the user\'s jurisdiction. Local thresholds, amendments, setbacks, height limits and use restrictions vary and must be confirmed with the local building and zoning offices.',
  },
  {
    id: 'lp-osb',
    title: 'LP OSB Sheathing — product panel size 47-7/8 x 95-7/8 in',
    publisher: 'LP Building Solutions',
    url: 'http://lpcorp.com/products/panels/lp-osb-sheathing',
    retrieved: '2026-12-27 (via search result snippet)',
    usedFor: 'Modeling actual undersized OSB sheathing panels (1/8 in under nominal 4 x 8) in wall/roof/gable coverage and sheet layouts.',
    limits: 'Generic product-family data. The specific panel you buy may differ; confirm actual size and span rating on the product label.',
  },
  {
    id: 'lowes-2x4-treated',
    title: "Top Choice #2 Prime Pressure Treated Lumber 2 x 4 x 8 ft — Lowe's item 50200683",
    publisher: "Lowe's",
    url: 'https://www.lowes.com/pd/Top-Choice-2-Prime-Pressure-Treated-Lumber-Common-2-x-4-x-8-Actual-1-5-in-x-3-5-in-x-96-in/50200683',
    retrieved: '2026-12-27 (search/index result; price and availability not captured)',
    usedFor: 'Verified product identity and actual surfaced dimensions (1.5 x 3.5 x 96 in) for an alternative treated 2x4 catalog entry. Price and stock remain unknown.',
    limits: 'Price and store stock were not retrieved. No live availability is claimed.',
  },
  {
    id: 'lowes-2x4',
    title: "2 in x 4 in x 8 ft lumber (actual 1.5 x 3.5 x 8 ft) — Lowe's item 1000028713",
    publisher: "Lowe's",
    url: 'https://www.lowes.com/pd/Common-2-in-x-4-in-x-8-ft-Actual-1-5-in-x-3-5-in-x-8-ft-Lumber/1000028713',
    retrieved: '2026-12-27 (search/index result; price and availability not captured)',
    usedFor: 'Verified product identity and actual dimensions for an alternative 2x4 catalog entry. Price and stock remain unknown.',
    limits: 'Price and store stock were not retrieved. No live availability is claimed.',
  },
];

export const SCENARIO_BOUNDS_NOTE =
  'Search bounds are a scenario assumption for this test, not a statement of Tennessee or local law. The local building and zoning authority must confirm permit requirements, setbacks, height limits, inspections and applicable code editions.';
