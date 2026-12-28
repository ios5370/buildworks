# START HERE — BuildWorks

## Launch

Double-click **`BuildWorks.cmd`** in the repository folder (or the **BuildWorks** shortcut on your Desktop; **`Start BuildWorks.cmd`** also works when opened from Explorer — avoid typing `cmd /c Start BuildWorks.cmd`, because `start` is a cmd builtin).

> Note: earlier the launcher scripts contained a UTF-8 em dash that Windows PowerShell 5.1 misread, breaking parsing; they are now ASCII-only and tested. `BuildWorks.cmd` is the unambiguous double-click/command alias.

- It checks for an already-running BuildWorks instance first and simply reopens it (no duplicate servers).
- Otherwise it installs pinned dependencies if needed, builds if needed, starts one loopback-only server (`127.0.0.1`, starting at port 8787 and moving to the next free port if occupied), waits for `/api/health`, and opens your browser.
- **`Stop BuildWorks.cmd`** stops the server cleanly; projects, inventory, library, chat and revisions are saved.
- **`Repair BuildWorks.cmd`** runs `npm ci`, rebuilds, reruns the automated tests, and restarts.
- Logs: `logs/server.out.log`, `logs/server.err.log`. Data: `data/buildworks.json` (+ `.backup.json`).
- **Running indicator:** while the server runs, a small **BuildWorks is running** status window stays in the taskbar plus a tray icon (double-click to reopen, right-click to stop); closing it stops the server. `Stop BuildWorks.cmd` stops the server and all indicators.

The final Round 5 candidate is running at **http://127.0.0.1:8788/?mode=roof&roof=peel-roof** (build label **Round 5 candidate**, commit = branch `round-5` HEAD) on an **isolated migrated copy** of the workspace: 13 projects (the 12 preserved projects + the new roof demo), active **Gable roof joint — 8×8 shed, 4.5:12, 2×6 rafters on 2×8 ridge, rev 1, verified**. **Whenever BuildWorks is running, you can see it:** a small status window stays in the taskbar (and a tray icon is present) showing `BuildWorks server is running`, the URL, PID and uptime, with **Open BuildWorks**, **Hide to tray** and **Stop server & close**. Clicking the window's X or running `Stop BuildWorks.cmd` stops the server; if the server exits, the indicator removes itself automatically. Only this one server is running (8787 and 8899 are free). The original live data at `data/buildworks.json` (12 projects; shed rev 11, workshop rev 2, physical-wall rev 1/2) was not modified. The matching **Round 4 comparison** remains available from branch `round-4` / worktree `%TEMP%\opencode\bw-r4-baseline` (not left running; launch commands in `docs/round-5/report.md` §11).

## Round 6 quick tour - start here

Open **http://127.0.0.1:8789** (Round 6 candidate; Round 5 remains at http://127.0.0.1:8788). Active project: **Novel rolling workbench - 6 measured totes** (composed from an empty project with typed primitives): 6 measured totes, removable saw insert, hinged bay door with two pull-out drawers, folding wing, casters + leveling feet, parked car envelope. Validation shows 0 errors / 3 honest warnings (intermediate door/drawer interference, planning-reference hardware, synthetic slope leveling) and Audit shows 0 errors / 0 warnings.

- Project list also has **Gable roof joint - 8x8 shed** (single 1.5 in ridge; joint verified, build held for panel span/seam readiness with exact-span options) and **Gable roof joint - built-up double ridge (on hold)** (two 1.5 in plies; release held pending connection schedule), plus the held-back wall-mounted lumber rack (arm 3 modified).
- In Roof joint mode scroll to **Roof panels, seams, overhang and build readiness** for span equation, options and preview/accept; the topbar shows the immutable project name and a separate live dimension summary. Evidence and limits: `docs/round-6/report.md`.

## Round 5 quick tour - start here

Open **http://127.0.0.1:8788/?mode=roof&roof=peel-roof** (or press **Roof joint** on the active **Gable roof joint — 8×8 shed, 4.5:12, 2×6 rafters on 2×8 ridge** project).

- **What changed:** the two owner-reported defects are fixed at the geometry source. The peeled 3D view shows a real vertical 2×8 ridge board between 2×6 rafters whose plumb cuts stop on its opposite faces; the birdsmouth seat/heel sits on the plate; the roof sheathing/covering are square-cut prisms; the gable pentagon follows the roof underside; the side-wall sheathing top is trimmed to the rafter underside (no square corner poking past the eave). Press **Restore complete roof** or any inspect view (Ridge isolated, Left/Right rafter, Eave seat, Gable end) to look around without editing the model.
- **Pitch slider / exact entry:** drag the slider (or hold an arrow key) — the readout, linked transverse ridge section, wall-seat detail, cut lengths and 3D preview update **live without committing** (`Preview` badge). Release (or press Enter in the exact box) to commit a new revision with exact rise/12. Selection and camera stay put.
- **Linked drawings and fabrication:** the right column shows the actual finished transverse ridge section (profiles, cuts, signed gaps, support span, dimensions) and the wall-seat detail. Below, the rafter fabrication card has three ordered cuts (ridge plumb, birdsmouth seat+heel, tail), long/short points, stations, kerf, miter vs blade bevel, tool/field checks, **Open SVG** and **Download 1:1 template** (verify the 6 in calibration bar at 100% print scale).
- **Inspector states:** the cards read verified only when the joint contract passes. Legacy sheds with same-size ridges show an honest `roof.ridge-face-insufficient` warning; a 12:12 2×6 on 2×8 build shows the steep-pitch face limit rather than silently clamping. Choosing a non-ridge-board method labels it unsupported.
- **Audit:** open **Audit** on the roof demo to see the independent roof replay checks (`roof.profile-reconstruction`, `roof.joint-contract`) beside the existing packet checks — 0 errors, qualification warnings only. Audit PASS is packet/geometry reconciliation, not construction approval.
- **Evidence:** `docs/round-5/evidence/` has camera-matched before (Round 4 engine) / after (Round 5 engine) images for both owner screenshots plus inspection views and a pitch-sweep contact sheet. `docs/round-5/report.md` has the root-cause table, benchmark, fixtures, verification and limits.
- **Provider key (optional):** the provider modal now has a backend-only password field stored with Windows DPAPI for the current user. No live provider response is claimed without a key; the key-free local parser and structured editor remain fully usable.

## Round 4 quick tour - start here

Open **Workshop wall — physical envelope diagnosis & repair** (active on the live build). It opens on the **Floor Layout** with one active task with a linked 3D split area; the minimap stays collapsed until you zoom (or pin it), and the Floor Layout ↔ 3D separator is draggable.

- **Diagnosed rev 1 beside repaired rev 2:** in **Revisions** (or History), switch between "Diagnosed physical defect geometry (preset defect flags off)" and "Repaired physical envelope comparison". Rev 1 has **no preset defect switches active**; all findings come from the physical rectangles (missing 24×48 in corner insulation = 1,152 sq in missing; trim blocking 8 in of the weep band; 4 sq in unsealed pipe penetration; roof underlayment lap lower-over-upper; eave passage pinched to 34 of 48 in open). Rev 2 fixes each by moving/adding/sealing real geometry and leaves only the 36×48 in window-opening review obligations (source `unsupported`, review-required - never an approval).
- **Water & Heat:** the physical envelope panel shows wall-elevation SVGs with insulation pieces, gaps (red hatch), the intentional window opening (blue, excluded from net area), unsealed air gap (purple) and obstruction (amber), measured net/installed/missing areas, blocked weep width and source badges. The same overlays appear in 3D and Plan. Move the obstruction out of the band or restore the insulation piece (via the project data/operations) and the finding disappears without editing any checkbox.
- **Audit mode:** click **Audit** to run the independent auditor on the committed packet in-app. See readiness wording, five packet categories + **NOT ESTABLISHED** code/engineering/physics card, the 27 checks exercised and limits. Click a `QUALIFICATION_EVIDENCE_MISSING` finding to select its exact part/unit/stock, read the measured discrepancy and try **Preview corrected revision** - evidence for OSB span rating cannot be invented, so the auditor refuses explicitly and commits nothing.
- **Cut & Buy → Cut list:** see the separate **physical sheet cutting order (guillotine)** summary and per-sheet split/trim cuts with fence positions/kerf/factory edges, plus links to printable **cut labels**, **tiled pages** and **phone cut workflow**. On the workbench / garage-workshop projects one sheet is honestly flagged as not producible by full straight cuts as allocated; most interlocked sheets were auto-rearranged to cuttable layouts on the same stock.
- **Topbar price:** shows **Est. $…** with an explicit unpriced count if any - a planning subtotal, not a checkout guarantee.
- **Unseen garage brief:** use the key-free local parser chat with the prompt in `docs/round-4/examples/bench-unseen-brief.md` (or read the saved example) to see the created garage fixture + explicit open unknowns. No live AI provider is configured.
- **Honest limits:** audit PASS means packet arithmetic/links/spatial/qualification/cut-plan checks reconcile - not construction authorization. Live AI, live store stock/pricing, code/site/engineering, window/deck/CMU/ICF full engines, manufacturer hinge/slide kinematics, and the rolling-bench unsupported features (mismatched bins fit, removable tool insert, hinged wing, door-hidden drawer, biggest-bin removal with car parked) remain unverified/unsupported. See `docs/round-4/report.md` and `rule-coverage.md`.

## Round 3 quick tour

Open **Intermittently heated workshop shed — water, air & insulation**. It opens on the **Floor Layout** with the **linked 3D view** side by side and the inspector collapsed.

- **Floor Layout:** one true-scale picture of every assigned material—sheets, boards, trim, doors, individual cut pieces (`P###-n`) and a clearly marked NOT-TO-SCALE strip for packages/hardware. Use **Fit all**, wheel zoom at cursor, drag pan, minimap, search (“drip edge”, “P017-1”) and filter chips. Click a cut piece to select its exact unit, stock copy, operation and linked solid; click a stock outline to select all pieces from that copy. Enter your real garage/driveway width/depth to see the multi-batch warning. Download the same scene as **SVG / PNG / PDF**; the full export bundle also contains `floor-layout.svg` and `fabrication-manifest.json`.
- **Linked 3D / outlines:** every modeled solid has a fine black outline so butt joints are legible. Toggle **3D** in the Floor toolbar for side-by-side; use **Inspect & layers** to hide/peel roof finish, dim, isolate, lock, zoom, or restore named views. Hiding never changes costs/checks; hidden roof finish still appears in **Validation**.
- **Water & Heat:** open the tab to see seeded defects (reverse lap, blocked drain, missing corner insulation, discontinuous air barrier, closed vent path), parallel-path wall/roof/floor R/U, dew-point screening, routes/exits and missing inputs. Untick **missing corner insulation** to repair only that defect and watch wall whole R rise; click **Preview 2 in wall foam** to preview thicker EPS, added basket line and jamb/flashing/roof-edge adjustments, then **Discard preview**.
- **Planter / deck box:** open **Cedar slat planter box → Water & Heat → Planter → free-draining**, then **Water-retaining reservoir** (and self-watering) to compare reservoir, wet load, overflow, liner/overflow items; tick clogged overflow/leak near wood. Open **Outdoor storage bench → Water & Heat → Deck box → rain-shedding**, then try retained water to see it blocked.
- **Buildup example:** open **Doorway floor buildup — what-if finishes**; it now opens on the computed dimensioned section instead of an empty room. **View 3D room** is one click away.
- **Independent audit:** `npm run audit:fabrication -- exports/<export-folder>` reads only the exported packet and prints PASS/FAIL with affected part/unit/stock details. Published example: `docs/round-3/examples/`.
- **Honest limits:** water/thermal are screening only (not fluid/hygrothermal simulation, code approval or sealed engineering); site grade/discharge, product data and local code stay unknown; live AI/retailer stock still unverified; manufacturer hardware/deck/window/CMU engines remain unsupported. See `docs/round-3/rule-coverage.md`.

## Round 2.2 quick tour

- **Palette** (inspector tab): search “cinderblock” or “178 cm”; drag a tote or figure onto **Plan view** or the **3D viewport**, or click **Place**. Open **Empty garage space** for a clean sandbox. Figures/vehicles/stock/masonry references never add purchases.
- **BOM view** (results tab, workbench): click a labeled segment (e.g., `P017-1`) to highlight the actual solids in 3D and open the part trace; click a board in 3D to highlight its BOM rows; inspect dashed cuts, kerf, trim, retained edges, remnants, timeline and the **Exploded** slider.
- **Operate** (workbench/cabinet/tote bay/enclosure/shed): choose a drawer/door/tote, scrub or Play slowly, Hold at max safe, or hold a second motion. This changes the pose only; no revision/quantities change.
- **Build log** (shed): record a cut-short, try reallocation/minimum buy, record a salvaged offcut and a measurement; physical journal is independent of design undo.
- **Connections** (Floor joist hanger detail): verified LUS26Z SD schedule, card, exact takeoff; **Compare** for nail-vs-screw preview/discard/commit.
- **Build-up** (Doorway floor buildup): 1.625→1.875 in, fixed-door interference 1/16, lock conflict, boundary-stop/trim/thinner-layer options; **Compare** previews.

## What to try first

0. **Recurring garage journey (revision 2):** open **Rolling workbench for six lidded totes** → Conversation → paste the garage prompt in `docs/JOURNEYS.md` Journey A. The local parser creates the labeled synthetic fixture (92.5 in wide, 36 in requested height, 3×2 tote bay, 4.5 in owned casters, replaceable hardboard top, clamp overhang, one drawer, parked car + wall obstruction). Expect 1 real error: 6 lidded totes do not fit at 36 in (5.875 in short); nothing is shrunk. Use the suggestion buttons in order: “Leave the top height alone, use the taller casters I already own, and show what stops fitting.” → “Set height to 43” (0 errors, 6 tote pull-out envelopes) → “Move the drawer to the other end.” (TD → DT) → “Put two copies into my garage, flip one, and let me change just the left one.” → “set the left one height to 42”. In the small fixture two copies show real car/wall collisions; `tests/v2.test.ts` also proves clean placement in a larger empty garage.
0b. **Store straight-cut tradeoff in the shed:** after the shed prompt and resize follow-up (8×10, no-rips, 2 rip parts flagged), say **“Actually I can have the store make two straight cuts. Is that worth it?”** → 8×10 becomes feasible with 2 rip parts explicitly outsourced, a $10 supplier-cut fee line, 14 remaining field-cut sheet parts; the 8×8 option stays top-ranked. Say **“No store cuts”** (or undo) to restore the original no-rip failure.
0c. **Portable shopping checklist & freeze:** Results → Purchases → **Portable phone/offline checklist** (self-contained HTML, ticks stored offline, Export ticks JSON), **Freeze shopping revision** (immutable HTML+JSON with revision/fingerprint in `data/shopping-revisions/`), **Reconcile ticks JSON** (applies offline ticks as a new revision without changing quantities/design).

1. **Modular workbench** (sidebar): orbit/zoom the 3D view; click any board/drawer/door/shelf. The **Board** inspector shows world size, weight, part ID, cut operations, stock/buy split, the stock sheet or purchased sheet that supplies it (click it to see all sibling parts), and the step that installs it. Try changing **Bay layout** (`DOC` = drawer bank, open bay, door bay; use `D`/`C`/`B`/`O`), worktop height (to trigger ergonomic guidance), casters, or loads.
2. **Object-driven design:** **Needs → Objects** (or inspector **Objects** tab) → quick-add a rolling tool chest, water heater or custom object; edit measured dimensions, product link, placement and required clearances. Move modules or objects to see collisions and keep-clear intrusions flagged. Removing the object restores a clean plan.
3. **Integrated storage & removable containers:** open **Removable-bin storage rack** or set the workbench layout to include `B` bays. Each bin has its own pull-out envelope. Open the **Stock plan** tab to inspect sheet/board cutting maps.
4. **Primary shed prompt:** open the **Detached storage shed — Tennessee scenario** project, click **Conversation**, and paste the exact prompt from the assignment. With no API key the Conversation panel clearly labels itself **Key-free limited local keyword parser** and parses it locally. You will see:
   - hard no-rip rule, soft zero-sheet-cut preference, prompt tool profile, local jurisdiction intentionally unknown;
   - bounded candidate search: feasible zero-rip options, no zero-sheet-cut option, rejected reasons, and quantified relaxations;
   - **Shed solver** tab with ranked feasible candidates, objective winners, apply buttons and relaxation cards.
5. **Follow-ups** (buttons appear above the chat input after the shed prompt):
   - `Make it two feet longer, retain the no-rip rule and show only what changed.` → real recomputation to 8×10, no-rip retained, current 8×10 specifically flagged (24 in filler strips on side walls would need rips), diff-only response.
   - `Ban every sheet cut, including door cutouts.` → **INFEASIBLE**, no candidates, explicit violations and a quantified relaxation. Nothing is relaxed until you click **Review & accept…** and confirm, or explicitly choose a relaxation.
   - `undo` / `redo` in the chat (or topbar arrows) move the revision stack; **Revisions** tab restores as a new revision or forks any revision.
6. **Reusable assemblies:** in the workbench project, Design tab → **Save to library**. Open the library page, choose **Empty garage space** as the current project, and click **Insert into current design**; adjust X/Z/rotation in Design. The same workbench snapshot can be placed inside the shed on its floor (`y = 9.75 in`, near the back wall) with rips allowed for that combined build.
7. **One-trip checklist:** **Results → Purchases**. Check items owned/packed, mark unavailable, choose a substitution from **Substitute…** (capacity/fit/cost/cuts rerun), trace a line back to its parts, review missing-price/estimate/stock-freshness warnings, transport notes, and **Apply usage to inventory** when you accept a cut plan. **Shop inventory**, **Purchase catalog** (edit/import CSV) and **Exports & reports** are in the sidebar.

## Conversation provider setup (optional)

The app is fully usable without any AI key. To use open-ended live conversation:

1. Set an environment variable **outside the project** before launching BuildWorks:
   - `DEEPSEEK_API_KEY` (default provider, official OpenAI-compatible endpoint `https://api.deepseek.com`, model `deepseek-chat`), or
   - `BUILDWORKS_API_KEY` / `OPENAI_API_KEY` for another compatible endpoint.
   Example (PowerShell, current user session): `[Environment]::SetEnvironmentVariable('DEEPSEEK_API_KEY', 'your-key-here', 'User')`, then restart BuildWorks. A chat subscription is not an API key, and API usage may be billed by your provider.
2. In **Conversation → Settings**, set base URL, model, max output tokens, temperature and whether the live provider is enabled; **Test connection** checks the endpoint/model and reports clear errors.
3. The key is read only on the server by presence; it is never sent to the browser, written to project data, or logged. If the provider errors, the chat bubble is explicitly marked as a live-provider error and **no local fallback is disguised as a model reply**. Disable the provider toggle to use the local parser.
4. Only a compact project digest and your message are sent to the configured provider. Tools are validated typed operations (`src/engine/operations.ts`); the model cannot run arbitrary code.

## Connecting an existing coding agent

- Read **`AGENT_INSTRUCTIONS.md`**. Two equivalent entry points share the same operations/analysis:
  - **CLI:** `npm run bw -- help` (or `npx tsx src/cli/index.ts`). Every command supports `--json`; `--data-dir <dir>` isolates a sandbox. Examples:
    - `npm run bw -- show active --json`
    - `npm run bw -- chat active "Make it two feet longer, retain the no-rip rule and show only what changed." --local --json`
    - `npm run bw -- apply <projectId> --ops '[{"op":"setLoads","patch":{"topLoadLb":400}}]' --json`
    - `npm run bw -- candidate / export / validate / revisions`
  - **HTTP API** on the running loopback server (`GET /api/health`, `/api/state`, `/api/agent/instructions`, `POST /api/projects/:id/operations`, `/chat`, `/export`, etc.). Mutations from a browser cross-origin context are rejected; same-origin loopback requests only.
- An agent should read `show`, apply typed JSON operations, rerun `validate`, and export a bundle rather than editing `data/buildworks.json` directly.

## Changing store, prices, products and tools

- **Store:** Needs → Budget, store & stock preferences → *Preferred store*. The default is a clearly marked placeholder; enter your Lowe's store.
- **Catalog:** Sidebar → **Purchase catalog**. Edit prices, links, product numbers, pack sizes, capacity, actual sheet dimensions, availability and price confidence; add custom items; **Import CSV** for spreadsheet round-tripping. Sample estimates, verified product identities with unknown price, and manual edits are visually separated. Setting a price does not fake live stock; availability remains “unknown” until you check it.
- **Inventory:** Sidebar → **Shop inventory**. Edit sheet actual widths/lengths/thicknesses, lumber lengths/counts, hardware quantities, replacement values and locations; add stock from the catalog. Inventory is shared by projects but deducted only via **Apply usage to inventory**.
- **Tools:** Needs → **Tools owned**. Two quick buttons reset to a typical home shop or to the shed prompt's tool set (small circular saw, drill/driver, tape, square; no table saw). `requireOwnedTools` makes missing tools a hard solver rejection; otherwise missing tools are warnings with borrow/rent/acquire guidance.

## Recovering a project / updating safely

- Every committed edit is a revision. Open **Results → Revisions** to restore an older revision as a new revision, or fork it into a separate project. **Lock** prevents edits/deletion until unlocked. `data/buildworks.backup.json` holds the previous save; if `buildworks.json` is corrupt, BuildWorks preserves it as `.corrupt-<timestamp>` and tries the backup.
- To update dependencies: edit `package.json` deliberately, run `npm install` to refresh the lockfile, then **`Repair BuildWorks.cmd`** (reinstalls via `npm ci`, rebuilds, runs tests). Keep Node 20+; the tested version is Node 26.13.1.
- Nothing outside this folder is modified except an optional desktop shortcut you create yourself. Stop the server before copying/moving the folder.

## Supported today vs not yet

Supported: workbench, planters, deck box/storage bench, gable shed scenario, table, shelving/bin rack, base/wall cabinets, tool wall, equipment enclosure, garage/residential composition, inventory/catalog/library, conversation (local parser; provider implementation), CLI, exports/drawings.

Not yet: single-slope shed roofs, freestanding decks, ICF structures, houses, live retailer stock/price API, automatic offcut inventory return, certified guillotine cut sequence, sealed engineering or permit approval. See `REMAINING-WORK.md`.
