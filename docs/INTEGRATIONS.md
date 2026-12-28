# Integrations & upstream review

Reviewed on 2026-12-27. Timeboxed survey only; no external repositories were cloned or executed. Metadata was checked through GitHub's public API and project READMEs. No prior description was assumed current.

## Runtime dependencies actually installed and exercised

| Package | Version range in package.json | License | Use / tested capability |
|---|---|---|---|
| react / react-dom | ^19.3.1 | MIT | UI; exercised in browser smoke |
| three | ^0.188.0 | MIT | 3D scene, OrbitControls, raycast selection, clipping planes; exercised in browser smoke |
| lucide-react | ^1.96.0 | ISC | UI icons; bundled in production build |
| express | ^5.3.0 | MIT | Loopback API; exercised by API tests and UI |
| jszip | ^3.10.2 | MIT (dual MIT/GPLv3) | Export ZIP bundle; exercised by tests/UI/CLI |
| vite / @vitejs/plugin-react | ^8.4.6 / ^6.4.0 | MIT | Frontend build; exercised by `npm run build` |
| typescript | pinned via npm install (5.9.x) | Apache-2.0 | `tsc -b` type-check/build |
| tsx | pinned via npm install | MIT | Server and CLI runtime |
| vitest | pinned via npm install | MIT | Unit/integration tests |
| playwright-core | pinned via npm install | Apache-2.0 | Browser automation using the machine's existing Chromium; not shipped to end users |

Exact resolved versions are pinned in `package-lock.json`. `npm audit` reported 0 vulnerabilities at install time. No system-wide installs, services, firewall changes or execution-policy changes were made.

## Priority leads

| Upstream | Checked facts (2026-12-27) | Tested here? | Decision / rationale |
|---|---|---|---|
| https://github.com/FMastro/woodsketch | Apache-2.0; Rust; release **v0.2.21** (published 2026-12-22); Windows x64 zip CLI, portable, installer and MCPB assets listed in release; README describes stock-aware modeling, templates, joinery, cut lists, cutting diagrams, shopping list, build sheets, WoodSketch CLI/agent interface. | **No** — CLI archive was not downloaded or run in this timebox. | Strong woodworking modeler, but its joinery/cutting model would be a second inconsistent model and heavy integration; no documented embeddable calculation API was verified. BuildWorks implements its own deterministic part/stock/clearance engine. Kept as a reference lead for future OpenSCAD/OBJ/Stock exchange. |
| https://github.com/ShopPrentice/shopprentice | MIT; Python; release **v0.8.0** (2026-12-24); asset is a `.skill`; README says the repo is a Fusion 360 skill driven by an agent writing Fusion Python scripts; hosted ShopPrentice Studio is separate. | No. | Hosted Studio and Fusion dependencies are outside a self-contained Windows local web app; MIT skill could inform future Fusion/MCP export only. Not adopted. |
| https://www.redxapps.com/shed-builder | Commercial web shed configurator (benchmark lead). | No; not accessed/tested. | No copying or dependency; used only as workflow benchmark category (configurator → plan/quote). |
| https://kumiki.build/ | Timber assembly benchmark lead. | No; not accessed/tested. | No dependency; noted for future joinery/assembly presentation ideas. |
| https://github.com/CadQuery/cadquery | Python; GitHub license API returned **NOASSERTION** (license file needs direct review); ~6.5k stars, active 2026-12-21. | No. | Not adopted; adds an external Python CAD runtime for precision B-rep not needed for rectangular framing/casework planning. |
| https://github.com/build123d/build123d (lead said gumyr) | Apache-2.0; Python; active 2026-12-27. | No. | Not adopted; same rationale as CadQuery. A future DXF/STEP exporter could target it. |
| https://github.com/google/or-tools | Apache-2.0; C++; active. | No. | Exact CP-SAT/linear optimization not required for current bounded casework/shed sizes; own deterministic MaxRects/FFD allocator is auditable and testable. Candidate for future cutting-stock optimality. |
| https://github.com/fontanf/packingsolver | MIT; C++; active. | No. | Not adopted in v1; own sheet allocator implemented and audited. Recorded as a future 2D/1D exact cutting-stock backend. |
| https://github.com/FreeCAD/FreeCAD | LGPL-2.1; C++; active. | No. | Optional future precision inspection/interop; no local installation or dependency. |
| https://github.com/neka-nat/freecad-mcp | MIT; Python; active. | No. | Optional FreeCAD-MCP interop; not enabled. |
| https://github.com/IfcOpenShell/IfcOpenShell | LGPL-3.0; C++; active. | No. | Optional future IFC/BIM export; not enabled. |

### WoodSketch priority-lead exercise status (honest)

- Inspected: latest release tag, published date, asset list, README claims for CLI/build sheets/cutting diagrams; version/license/Windows support as above.
- **Not performed:** downloading `woodsketch-cli-0.2.21-win-x64.zip`, executing it, or reconciling its output on Windows. Reason: timeboxed to focus on the required vertical slice and a single authoritative BuildWorks model; no WoodSketch capability is claimed to work here. This remains in `REMAINING-WORK.md` as an optional evaluation, not as a silent pass.

## Engineering references / values

- Building structural checks use textbook simply-supported beam deflection/bending formulas with conservative planning properties (plywood E=1.8×10⁶ psi, Fb=1500 psi; softwood lumber E=1.6×10⁶ psi, Fb=1100 psi; etc.). These are planning approximations, not code-tabulated design values.
- Default roof live 20 psf, floor live 40 psf, roof dead 12 psf, floor dead 10 psf, caster dynamic/uneven-load factor 1.5, drawer-slide safety factor 1.25, wall fastener planning capacity 80 lb each, beam deflection limits L/300 (warning L/360) for worktops, L/200 shelves, L/180 rafters, L/360 floor joists. Values are visible in code and reports.
- Ergonomic height/reach ranges are simple heuristics from user height and task, explicitly labeled planning guidance.

## Official / public sources consulted (also listed in reports)

| Source | URL | Retrieved | Used for | Limits |
|---|---|---|---|---|
| TN SFMO Currently Adopted Codes | https://tn.gov/commerce/fire/codes-enforcement/history.html | 2026-12-27 | IRC 2018 with amendments (effective 7/16/2020), IBC 2021 (effective 4/17/2025), etc. | Adoption summary only; local codes/amendments may differ; no code text interpreted. |
| TN SFMO Residential Permits | https://tn.gov/commerce/fire/residential-permits.html | 2026-12-27 | 2018 IRC/IECC adoption; state residential permit not required for detached sheds/barns/garages not used for living; local enforcement/opt-out. | Not a local permit or zoning determination. |
| Madison County, TN Permit Exemptions (IRC R105.2 baseline example) | https://madisoncountytn.gov/573/Permit-Exemptions | 2026-12-27 | Labeled scenario bound 64–200 sq ft footprint. | Example local page, not user's jurisdiction. |
| LP OSB Sheathing product page | http://lpcorp.com/products/panels/lp-osb-sheathing | 2026-12-27 (search result) | Actual panel size 47-7/8 × 95-7/8 in (sized under nominal 4×8 for spacing). | Product family data; confirm actual purchased panel. |
| Lowe's product 50200683 — Top Choice #2 Prime Pressure Treated 2×4×8 | https://www.lowes.com/pd/Top-Choice-2-Prime-Pressure-Treated-Lumber-Common-2-x-4-x-8-Actual-1-5-in-x-3-5-in-x-96-in/50200683 | 2026-12-27 (search/index result) | Verified product identity and actual 1.5 × 3.5 × 96 in dimensions for catalog alternative `treated-2x4-96-verified`. Price/availability not captured → null/unknown. | No live price/stock claim. |
| Lowe's product 1000028713 — 2×4×8 lumber | https://www.lowes.com/pd/Common-2-in-x-4-in-x-8-ft-Actual-1-5-in-x-3-5-in-x-8-ft-Lumber/1000028713 | 2026-12-27 (search/index result) | Verified product identity and actual 1.5 × 3.5 × 96 in dimensions for catalog alternative `lumber-2x4-96-lowes-verified`. Price/availability null/unknown. | No live price/stock claim. |

Retailer pages were not fully fetched due to bot/JS access limits; product identities/dimensions above come from search-index snippets and are labeled as verified identity only, with price/stock unresolved. Lowes.com search URLs in the sample catalog are deterministic search links, not fabricated product detail pages; product numbers are only populated for the two verified-identity items. Prices for other items are explicitly labeled **sample estimates** and must be confirmed. Live stock is never queried.

## Deliberate non-integrations

- No paid or private service is required. No scraping/bypassing retailer protections.
- No external AI call in default operation. Provider path is opt-in via env key.
- No browser CDN fonts/assets; UI works offline once built. Exported `drawings.html`/`print.html` are self-contained inline SVG/CSS.


## Revision 2 brief update (2026-12-27)

- No new runtime dependencies or external engines were added for revision 2. The existing pinned stack remains React 19, Three.js, Express 5, JSZip, Vite, Vitest, tsx, TypeScript, lucide-react, Playwright-core (dev only).
- **SketchUp route (optional per brief):** not implemented. Official Trimble SKP format SDK/terms were not reviewed or licensed, so no native SKP writer exists and no mesh is relabeled as SKP. Built-in 3D inspector, OBJ mesh export (box approximation, documented), SVG drawings, JSON project export and print HTML remain the supported interchange/viewing paths. External edits would be imported as a comparison branch in a future increment (not implemented).
- **WoodSketch priority lead:** still not executed/downloaded due timebox; no capability is claimed. Remaining in `REMAINING-WORK.md`.
- **Supplier panel-saw fee ($5/cut):** synthetic planning assumption for the store straight-cut workflow, clearly labeled in catalog/shopping notes and missing a product/source link (flagged as unresolved) until the user confirms their store's service terms/prices.
- **Garage fixture values:** synthetic and labeled in project constraints/assumptions; 4.5 in casters represented as an owned inventory fixture with $0 value and 350 lb planning capacity, not a real product.


## Round 2.2 evaluation log (2026-12-27)

- **No new runtime dependencies.** Existing pinned React 19, Three.js, Express 5, JSZip, Vite, Vitest, tsx, TypeScript, lucide-react, Playwright-core (dev) remain. No downloaded model/asset was added to the repository.
- **Sweet Home 3D models** (`sweethome3d.com/free-3d-models`): consulted via landing page/search; per-model Free Art License/CC-BY, default library GPL. Not downloaded/bundled; would need per-asset manifest/attribution/format/scale qualification. Our presets and procedural figures are original.
- **MakeHuman**: FAQ states core assets CC0 (application code AGPL; third-party assets vary). Not downloaded/bundled. Procedural scale figures used instead; not anatomically accurate; standing poses only.
- **morti-app / WardrobeConfigurator**: interaction-pattern leads only; no code copied, no license/derivative review done.
- **Fox Blocks ICF**: product/CAD/BIM pages consulted via search index; indexed straight block table lists 4 in (9.25 × 48 in) and 6 in (11.25 × 48 in, 5.33 sq ft, 0.099 cu yd). No ICF engine or assets adopted; any future implementation must verify current manufacturer cut sheets and cannot mix product lines.
- **Blum CLIP top BLUMOTION 155° / 71B7550 and TANDEM 563H**: official/brief leads and search snippets consulted; not adopted. Our Operate tab uses explicit illustrative fixed-pivot rotation / linear translation, not verified manufacturer linkage kinematics; label states this.
- **AWC DCA 6 (2015 IRC edition)**: indexed PDF URL consulted; edition-specific lead only, not implemented and not assumed to match local adopted code.
- **Andersen 113078**: lead recorded only; not used in any rule or detail.
- **Lowe's CMU items**: search index shows standard 8×8×16 cored block actual 7.625×7.625×15.625 in; item 3306748 half-block page is marked no longer sold. Presets label CMU as reference-only, not takeoff/structural approval; no live offer claims.
- **Other new files in docs/round-2/** record exact source retrieval limits, rule coverage, fixtures, export manifest and next-session instructions.


## Round 3 integration log (2026-12-27)

- **No new runtime dependencies** (no PDF/canvas/SVG rasterizer package). SVG→PNG/PDF uses the browser canvas and an original minimal single-JPEG-page PDF writer in `src/web/Round3Panels.tsx`; server bundle includes vector SVG only.
- **No external assets/models downloaded/bundled.** Water/thermal guidance URLs supplied in the assignment were recorded in `docs/round-3/source-register.md` as **unverified leads, not fetched this campaign**; no rule cites them as adopted code. All R-values, permeance values, framing fractions, coverage/waste factors, reservoir displacement/wet-load assumptions and new catalog prices are planning assumptions/sample estimates, not product data.
- **Existing records retained:** LUS26Z/ESR-3096 source register, retail snapshot limits, Blum/TANDEM/Fox Blocks/DCA 6/Andersen/Sweet Home 3D/MakeHuman leads unchanged; none upgraded to verified/manufacturer implementation.

## Round 5 integration log (2026-12-27/28)

- **New runtime dependency:** `polygon-clipping` 0.15.7 (MIT), used for exact planar polygon intersection/difference/union in `src/engine/roofGeometry.ts` and `src/audit/fabricationAudit.ts`. Installed from npm registry and pinned in `package-lock.json`; no network use at runtime. Licence read from installed package metadata.
- **New devDependency only:** `three-bvh-csg` 0.0.19 (MIT), used only by `scripts/roof-geometry-benchmark.ts`. Not imported by runtime code. Evaluated and rejected as the authoritative kernel because meshes showed boundary/non-manifold edges and were 4–90× slower on the bounded fixtures; see `docs/round-5/benchmark.md`.
- **No models/assets/data feeds added.** Existing three 0.188.0, React 19, Express 5, JSZip, lucide-react, Vite, Vitest, TypeScript, tsx, Playwright-core remain.
- **Windows DPAPI credential storage** (`src/server/credentials.ts`) uses the OS built-in `ProtectedData` (CurrentUser) through PowerShell; no third-party vault or network call. Stored key stays backend-only in ignored runtime data; env vars take precedence; non-Windows stored path errors explicitly. No live provider key was available, so live AI remains unexercised.
- **Earlier records retained:** Round 4/3/2 source registers remain in force; no previously recorded lead (BASC/DOE/BSESC/Tennessee FAQ, Blum, TANDEM, Fox Blocks, DCA 6, Andersen, Sweet Home 3D, MakeHuman, retailer snapshots) was upgraded to verified/adopted evidence in Round 5.


## Round 6 integration log (2026-12-27/28)

- **No new packages/assets.** Existing pinned dependencies remain; `polygon-clipping` (MIT) stays the only Round 5 runtime geometry addition and `three-bvh-csg` (MIT) dev benchmark only.
- **New catalog entries are planning references**, not verified product data: `blum-clip-top-155-71b7550` (Blum CLIP top 155° 71B7550 planning pair), `side-mount-runner-18`, `blum-tandem-563h-18` (Blum TANDEM 563H planning pair), `leveling-foot-set4`; sample prices only, with notes that current manufacturer instructions/drilling/load limits were not verified. No live retailer/rental/API data fetched.
- **Provided kit** (`BuildWorks-Round-6-Fixes.zip`) contained no third-party code beyond the owner-supplied patch/scripts; patch applied and corrected locally. No live hosted model was called.


## Windows Round 7 qualification note (2026-12-28)

No new dependencies or assets added by Windows qualification. Supplied round7-source.diff was applied to the actual Windows `round-7` worktree; the only new catalog/manufacturer references and source registers are those already supplied in docs/round-7 (roof, hardware/drill access, window/envelope, masonry, deck, retailer observations). Manufacturer documents were not re-fetched during Windows qualification; their claims remain planning references with explicit unresolved installation/load/code scope. Fresh `npm ci` used the supplied package-lock; Vite/tsx/Vitest/Playwright-core versions unchanged.


## Windows Round 8 qualification note (2026-12-28)

No new dependencies or external assets added during Windows integration (fresh `npm ci` used supplied package-lock; 151 packages). Round 8 source added its own guide UI/styles, durability/provider helpers and regression suites; Windows qualification added only local scripts/evidence and an HTTP 400 validation-status correction plus regression test. Synthetic loopback provider and disposable Windows DPAPI key were used locally; no hosted provider endpoint, real credential, purchase or external publishing was contacted.
