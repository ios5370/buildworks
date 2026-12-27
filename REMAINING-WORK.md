# Remaining work / prioritized backlog

**Revision-2 brief update:** the garage rolling-tote workbench journey (fit conflict at 36 in, owned 4.5 in casters, replaceable top, clamp overhang, drawer end swap, duplicate/flip with independent overrides, transport-doorway check), explicit store straight-cut tradeoff, portable/frozen checklist + tick reconciliation, issue-focus 3D, 23/32 thickness range test, pack-size/availability substitution, stale revision rejection and corrupt-backup recovery are implemented and exercised. The items below remain genuinely incomplete.

Genuinely incomplete or unimplemented items. The application is usable today for the tested scope; do not describe these as done.

## P1 — Highest impact gaps from the revision-2 day-in-the-life brief

0. **Physical event journal + cut-short workflow (largest gap).** No append-only journal for bought/cut/damaged/returned/installed items, no physical-actual tracking per cut unit, no cut-short reallocation/“minimum additional purchase” workflow, no shared-leftover double-count guard across projects, no as-built installed-dimension/unused-fastener/scrap capture. Design undo currently only moves design revisions (so it never reverses physical events simply because none are recorded yet).
0b. **What-if preview / cancellable jobs.** Edits commit directly as revisions (with undo/redo); there is no non-committing preview branch or server-side cancellation token. Shed search is bounded (~0.25 s) and synchronous, so latency is small, but cancellation is not implemented.
0c. **Sheet-goods thickness substitution propagation.** Inventory actual dimensions and item/hardware substitutions rerun allocation/capacity/cost/cut checks, but changing a sheet-good catalog thickness/actual size does not regenerate component part dimensions automatically; mismatched stock is ignored and the allocator buys the requested thickness or reports unmakeable parts. Needs a generator-level product-spec override path with revalidation.
0d. **Roof-edge layer detail / field-measured-differs-from-plan.** Roof/seam detail checks (flashing, drip edge, trims, ridge/eave, ventilation) are takeoff/notes only; no field-measured-as-built geometry reconciliation.

## P1b — Engineering depth / trust

1. **Live provider success path test.** Provider tool loop (`src/server/provider.ts`, `src/server/chat.ts`) is implemented and error paths are tested, but no paid API key was available, so no live model/tool-call round-trip was executed. Add a mock OpenAI-compatible server test (including tool_calls, invalid JSON args, round-limit, and change validation) and, when a key is present, one minimal real connection test.
2. **Shed roof systems:** add single-slope (mono-pitch) roofs as a distinct declarative option with its own framing/sheathing/coverage checks, then extend the solver. Currently gable only. Slab is conceptual and needs frost/reinforcement/vapor/anchorage knowledge rules.
3. **Connections & lateral design:** prescriptive connector schedule (hurricane ties, anchor bolts, header hangers, sheathing nailing), continuous load path, wind uplift, seismic, bracing and eave/rake details; roof ventilation/ice barrier and exterior weather barrier/siding/flashing layer modeling. Currently flagged unresolved only.
4. **Deeper site/code knowledge:** structured jurisdiction profiles with official-source tracking and versioned local amendments; user-entered design criteria (wind/snow/seismic/soil/frost) and unresolved-check checklist exports for the local official/engineer.
5. **Catalog verification workflow:** live/periodic price & stock checks via permitted retailer interfaces or assisted import; price timestamp staleness rules per line; store selection by ZIP/store number; tax/delivery/fees.

## P2 — Construction planning features

6. **More families as declarative knowledge:** freestanding decks (footings, ledger, joists, decking, guard/stair rules), ICF wall courses/corners/openings/quantities, house concept envelope; generator storage is partially covered by the enclosure/quick-add object, but operating-vs-storage safety rules need explicit workflows.
7. **Cut maps:** true guillotine cut-sequence planner with factory-edge labels and offcut identification/auto-return to inventory; optional supplier-cut outsourcing entries affecting parts and shopping; 1D optimal/near-optimal cut ordering (FFD is deterministic heuristic).
8. **Reusable assemblies:** library item update propagation/versioning, instance replacement, ungroup/explode and nested editing; currently snapshots are inserted independent copies.
9. **Plan/elevation drawings:** interactive selection in plan view; detail/section callouts; step-linked dimension leaders; SVG text size polishing; PDF direct generation (print/Save PDF works through browser).
10. **3D:** better geometry for sloped slabs/roof planes in OBJ (currently boxes with rotated bounding approximation), edge lines/contact shadows polish, hidden/isolated persistent layers, roof/door open-state animation, richer procedural materials.
11. **Workbench/cabinet details:** face-frame vs frameless option, drawer joinery specifics (dados/box joints), toe-kick/leveler/cleat detailing, cut-list edge-banding allowances, grain-direction layout and sheet overlay constraints.

## P3 — UX / platform

12. **Responsive/touch polish** for small laptop screens; conversation panel overlay behavior under 1220 px; keyboard navigation/accessibility audit (focus trap in modals, ARIA labels for icon buttons, color contrast).
13. **Revision storage scaling:** cap is 40 full snapshots per project; move to SQLite/delta storage for large histories. Workspace JSON is fine for typical homeshop use but not multi-user.
14. **Catalog CSV import mapping UI** (currently documented column names only), inventory offcut entry shortcut, bulk price update, and search filters.
15. **Project/workspace import** UI (export exists; import of `project.json` should validate/merge and create a new project).
16. **Windows packaging/shortcut installer** (current launchers are PowerShell + .cmd; optional shortcut created manually), code signing for distributed binaries.
17. **Localization/units:** metric display toggle exists in type/helpers but UI forms are inches-first; add dual-unit field entry/display and locale formatting.
