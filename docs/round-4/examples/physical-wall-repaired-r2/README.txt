BuildWorks export — Workshop wall — physical envelope diagnosis & repair — revision 2
Generated: 2026-12-28T01:13:45.879Z
Status: DRAFT — not construction-ready. Local jurisdiction/site review and qualified engineering review remain unresolved.

Contents:
  project.json            editable, versioned project + analysis digest
  analysis.json           full computed analysis (geometry, checks, stock plan)
  report.md               complete draft report (assumptions, checks, solver, sources)
  shopping-checklist.md   printable one-trip checklist grouped by department
  shopping-checklist.html portable offline phone/print checklist with tick export for reconciliation
  cutlist.csv             all parts with source stock, cut ops and stock/buy split
  shopping.csv            itemized editable shopping lines with links and check states
  cut-map.csv             every cut unit placed on a stock sheet/board with coordinates
  drawings.html           dimensioned plan, four elevations and cut maps with scale bars
  print.html              drawing set with Print / Save PDF button
  cut-maps.svg / plan.svg vector assets
  floor-layout.svg        ONE true-scale master floor drawing of all assigned materials (unscaled package strip marked)
  floor-layout-tiled.html the same master floor layout tiled across overlapping letter pages with row/column index
  cut-labels.html         printable cut labels (one per cut unit: size, material, stock copy, cut ops, edges, step, unit ID)
  cut-workflow.html       phone-friendly cut workflow: guillotine cut order + tap-to-tick unit checklist (local browser storage only)
  fabrication-manifest.json typed supply/demand/cut/geometry/hardware manifest for the independent fabrication auditor
  model.obj               lightweight 3D geometry (box approximation, inches, Y-up)
  physical-journal.json   append-only physical events, short-cut/offcut/installed record and ledger (independent of design undo)

Independent fabrication audit (runs on this folder without the live database):
  npx tsx scripts/audit-fabrication.ts "<this folder>"

Caveats: prices are sample estimates unless the catalog marks them verified; live store stock is not queried.
The key-free local parser is not an AI model. See report.md for limitations, sources and unresolved review items.