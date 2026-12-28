# Round 6 fixtures, numeric results and reproduction data

## Roof patch probe/sweep (unmodified Round 5 before edits; patched tree after)
- Before: n=4800, crossed b=205, acceptedBad=0, maxDelta=1.42e-14, maxLengthError=5.0e-9, unverified=3014. Deck targets 0/1/6/12: reported extra 0/22.6875/17.6875/11.6875; physical from wall 0/23.6875/23.6875/23.6875; span 95.875/143.875/143.875/143.875; old model 96/143.375/143.375/143.375.
- After: same crossing/length/face metrics; span equation matches physical span; `check.mjs` PASS 3,076 panel layouts, 12,292 rafter layouts, invalid-input RangeErrors, ridge holds, tail-heel conflict.
- Panel layouts: 47.75/47.875/48/48.0625 in widths, targets 96 + i/16 up to +15 in; centers first/last flush, adjacent gap 0.125, projection = requested + delta. Rafter stations spacing 12/16/19.2/24, depths 48..240 in; flush ends, 1.5 in <= gap <= spacing.
- Readiness thresholds: 2 panels 95.875 (96 target inset 0.0625/gable); 3 panels 143.875 (projection 23.9375/gable, 11.9375 beyond 12 request); 12-panel cap beyond 12 strips -> RangeError.

## Ridge materials
- 1.5 in single board: one linear part qty 1, one solid width 1.5 in centered, one unit/cut/stock; 4.5:12 2x6/2x8 contact 5.874/5.874, 100%; audit 0 roof errors (seam warning/readiness hold at 96 in depth).
- 3.0 in built-up double: two 1.5 in solids at x=-0.75/+0.75, two separate linear parts qty 1 each, two units/cuts/stocks; model error `roof.ridge-connection-unresolved`; joint failed; readiness hold; audit error `ROOF_RIDGE_CONNECTION_UNRESOLVED` (refuses to certify).
- 2/2.5 in placeholder: one diagnostic solid with no partIds, no part, no cut, no 2x8 purchase; error `roof.ridge-product-unsupported`; audit `ROOF_RIDGE_PRODUCT_UNSUPPORTED`.

## Installed contact tamper cases (tests/round6.test.ts)
Clean 4.5:12 2x6 on 2x8: 14 rafters checked, min installed contact area 8.811 sq in (required 5.874 in depth x 1.5 in width); 30° Y-rotation + translation control passes. Mutations detected: middle rafter X +0.125 -> ROOF_JOINT_GAP; final rafter +0.2 -> ROOF_JOINT_GAP; ridge X +0.12 -> ROOF_RIDGE_SHIFTED; end rafter Z -0.75 -> ROOF_JOINT_CONTACT_PARTIAL; rafter Y -2 -> ROOF_PHANTOM_BEARING; rafter rotX 5 -> ROOF_INSTALLED_CONTACT_UNVERIFIED; remove rafter solid -> ROOF_PROFILE_MISMATCH; live `verifyInstalledRoofContact` flips failed for shifted rafter.

## Novel rolling workbench example (labeled synthetic measurements)
Space 320×320×120 in; bench at (160, 0, 260). Top 96×24 in, 0.75 in plywood panels with removable insert opening 14×14 at x=24..38,z=-7..7; working surface 38.5 in; legs 2x4 at x=±45,z=±10.25; shelves 61×16.9×0.75 at y top 6.0 and 21.75; divider 0.75 thick at x=17.5; door 26×31×0.75 hinged right at x=44; drawer 1 24×11 front, bottom/sides/back 0.5 in, under-mount runner; drawer 2 24×10 front + bottom, side-mount runner; wing 24×20×0.75 at x=-72.5..-48.5, pivot x=-48.5,z=10; casters 4×5 in mounting height; leveling feet range 1.5 in; synthetic slope 1.25% (1.200 in across 96 in); six totes (width × height × depth): T1 18.5×12×13.25, T2 16×10.5×12, T3 20×11.25×14, T4 14.5×9.5×10.75, T5 17.25×10.5×12.5, T6 15.75×11×11.5 in.
- Baseline analysis: 0 errors / 3 warnings; passes motion/sequenced/drill/bin-fit/height.
- Hardware items: blum-clip-top-155-71b7550 ×2, blum-tandem-563h-18 ×1, side-mount-runner-18 ×1, utility-hinge-pair ×2, caster-4in-swivel-lock ×1, leveling-foot-set4 ×1, structural screws ×1.
- Drill profiles: compact 12V reach 2.5 + body 3.0 in; large 18V reach 2.5 + body 7.5 in. When hinge installOrder 30 (< top 40), both clear; installOrder 50 makes large blocked by top-right-front strip and compact clear (tool-dependent warning); restoring 30 clears.
- Purchases (sample estimates): default shop inventory $142.91, 5 lines, 7 packs; empty shop inventory shows remaining purchase lines/delta in `transcripts/novel-bench-variants.txt`.

## Held-back wall-mounted lumber rack
Space 180×120×110; cleat 2x4×72 at y=60; 5 arms 2x4×18 attached to cleat front face at x=-28,-14,0,14,28; update arm 3 lengthIn 24 only -> cut list 18,18,24,18,18 in; cleat 72 unchanged; audit PASS 0/0 before and after.

## Cross-sheet guillotine results
- Workbench: sheet copy `bin-inv-inv_1_…-2` moved `node_…:bay1-drawer-front#1` to purchase plywood 3/4 sheet copy 1; both feasible; all 5 sheet bins feasible.
- Garage-workshop: purchase sheet copy 2 moved `node_…:bay3-door#1` to purchase sheet copy 5; both feasible; all 10 sheet bins feasible; no `CUT_SEQUENCE_NOT_GUILLOTINE` warnings.
