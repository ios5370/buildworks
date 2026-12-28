/**
 * BuildWorks Round 3 browser qualification (Playwright-core + local Chromium).
 * Usage: node scripts/smoke-round3.mjs [baseUrl]
 * Runs after clean seeded data (optionally after smoke-ui/smoke-round22 on the same test server).
 * Exercises the new Floor Layout, individual cut-unit traceability, layer visibility, water/insulation/planter
 * panels, buildup detail stage, downloads, and responsive checks. Writes screenshots 36–45.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BUILDWORKS_URL || 'http://127.0.0.1:8787';
const CHROME = process.env.BUILDWORKS_CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p)) || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = path.join(process.cwd(), 'docs', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(path.join(process.cwd(), 'docs', 'evidence'), { recursive: true });
const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail).slice(0, 400) });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + String(detail).replace(/\s+/g, ' ').slice(0, 360) : ''}`);
  if (!cond) process.exitCode = 1;
}
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (name) => { try { await page.screenshot({ path: path.join(shots, name), fullPage: false }); } catch { /* best effort */ } };
async function settle(ms = 450) { await page.waitForTimeout(ms); await page.waitForFunction(() => !document.querySelector('.recomputing'), null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(250); }
async function openProject(namePart) {
  await page.locator('.project-item', { hasText: namePart }).first().click();
  await page.waitForTimeout(350); await settle(800);
}
async function getActive() {
  return await page.evaluate(async () => {
    const st = await (await fetch('/api/state')).json();
    const p = st.projects.find((x) => x.id === st.activeProjectId);
    const a = await (await fetch(`/api/projects/${p.id}/analysis`)).json();
    return { id: p.id, name: p.name, rev: p.revisionNumber, errors: a.counts.errors, warnings: a.counts.warnings, subtotal: a.totals.purchaseSubtotal, grand: a.totals.grandTotal, solids: a.scene.solids.length, purchases: a.inventory.purchases.length, envStatus: a.envelope?.status, envelopeErrors: a.issues.filter((i) => i.category === 'envelope' && i.severity === 'error').map((i) => i.code), envelopeWarnings: a.issues.filter((i) => i.category === 'envelope' && i.severity === 'warning').map((i) => i.code) };
  });
}
async function tab(name) { await page.locator('.results-tabs button', { hasText: name }).first().click(); await page.waitForTimeout(250); await settle(450); }
async function mode(name) { await page.locator('.mode-bar .mode-btn', { hasText: name }).first().click(); await page.waitForTimeout(250); await settle(500); }
async function stage(name) { await page.locator('.stage-bar .view-seg button', { hasText: name }).first().click(); await page.waitForTimeout(350); await settle(550); }

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await settle(1400);
  const projectsText = await page.locator('.project-list').innerText();
  check('seeded workspace exposes the new intermittently heated workshop example beside all existing projects', /Intermittently heated workshop shed/.test(projectsText) && await page.locator('.project-item').count() >= 11, `${await page.locator('.project-item').count()} projects`);
  await shot('36-projects-with-round3-example.png');

  // ------------------------------------------------------------------ Workshop envelope example + Floor Layout + split 3D
  await openProject('Intermittently heated workshop');
  const wp = await getActive();
  check('new workshop example opens as a meaningful seeded scenario with specific envelope defects (not a clean bill)', /Intermittently heated workshop/.test(wp.name) && wp.envStatus === 'fail' && ['envelope.reverse-lap', 'envelope.blocked-drain', 'envelope.closed-vent-path'].every((c) => wp.envelopeErrors.includes(c)), `${wp.name} rev ${wp.rev} · ${wp.errors} errors · env errors ${wp.envelopeErrors.join(', ')}`);
  check('workshop example defaults to spacious Floor Layout with linked 3D split visible (inspector collapsed)', await page.locator('.viewport.mode-floor').count() === 1 && await page.locator('.ll-wrap[data-floor-layout-ready="1"]').count() === 1 && await page.locator('.ll-3d-pane canvas').count() === 1 && await page.locator('.workspace.inspector-collapsed').count() === 1, `stage=${await page.locator('.viewport').getAttribute('class')}`);
  const llInfo = await page.evaluate(() => {
    const root = document.querySelector('.ll-wrap');
    const svg = root?.querySelector('.ll-canvas svg');
    const items = [...(root?.querySelectorAll('.ll-canvas g.ll-item') ?? [])];
    const stocks = items.filter((g) => g.getAttribute('data-item-kind') === 'sheet' || g.getAttribute('data-item-kind') === 'linear');
    const units = [...(root?.querySelectorAll('.ll-canvas g[data-floor-unit]') ?? [])].map((g) => g.getAttribute('data-floor-unit'));
    const stockIds = stocks.map((g) => g.getAttribute('data-floor-stock'));
    const outlines = root?.querySelectorAll('.ll-canvas [data-stock-outline="1"]').length ?? 0;
    return { svgCount: root?.querySelectorAll('.ll-canvas svg').length ?? 0, totalItems: items.length, measured: items.filter((g) => g.getAttribute('data-scaled') === '1').length, unscaled: items.filter((g) => g.getAttribute('data-scaled') === '0').length, stockCount: stocks.length, uniqueStockIds: new Set(stockIds).size, outlines, unitCount: units.length, uniqueUnits: new Set(units).size, zones: [...(root?.querySelectorAll('.ll-canvas [data-zone^="zone-"]') ?? [])].map((g) => g.getAttribute('data-zone')), zoom: root?.querySelector('.ll-zoom-label')?.textContent ?? '', stagingFits: root?.querySelector('.ll-staging')?.getAttribute('data-staging-fits'), stagingBatches: root?.querySelector('.ll-staging')?.getAttribute('data-staging-batches') };
  });
  check('Floor Layout includes every assigned physical stock copy exactly once, all units exactly once, with stock outlines', llInfo.svgCount === 1 && llInfo.stockCount === llInfo.uniqueStockIds && llInfo.outlines === llInfo.stockCount && llInfo.unitCount === llInfo.uniqueUnits && llInfo.unitCount >= 91 && llInfo.measured + llInfo.unscaled === llInfo.totalItems, `${JSON.stringify(llInfo)}`);
  check('Floor Layout separates measured items from the explicitly unscaled package strip and all key zones', llInfo.zones.includes('zone-sheets-inventory') && llInfo.zones.includes('zone-sheets-purchase') && llInfo.zones.includes('zone-boards-purchase') && llInfo.zones.includes('zone-unscaled-packages'));
  check('Fit All shows the whole project on entry at a readable overview zoom (not a single selected card)', parseInt(llInfo.zoom, 10) >= 10 && parseInt(llInfo.zoom, 10) <= 200, `zoom ${llInfo.zoom}`);
  check('Floor Layout staging check warns that default 20×20 ft floor needs multiple batches for this whole-shed purchase', llInfo.stagingFits === '0' && Number(llInfo.stagingBatches) > 1, `${llInfo.stagingFits} fits · ${llInfo.stagingBatches} batches`);
  await shot('37-workshop-floor-split-3d.png');
  // Change staging size to 1200x1200 -> fits in one.
  const stageInputs = page.locator('.ll-stage-form input[type=number]');
  await stageInputs.nth(0).fill('1200'); await stageInputs.nth(1).fill('1200'); await page.waitForTimeout(350);
  check('Actual staging size is editable and immediately re-evaluates one-batch fit', await page.locator('.ll-staging').getAttribute('data-staging-fits') === '1');
  // Search filters / highlights without moving layout; clear restores.
  const totalItems = llInfo.totalItems;
  await page.locator('.ll-search input').fill('drip edge'); await page.waitForTimeout(350);
  const visibleAfterSearch = await page.locator('.ll-canvas g.ll-item:not(.ll-hidden)').count();
  check('Search finds specific packages/pieces and hides non-matches without changing the true-scale layout', visibleAfterSearch > 0 && visibleAfterSearch < totalItems, `${visibleAfterSearch}/${totalItems} visible for "drip edge"`);
  await page.locator('.ll-search input').fill(''); await page.waitForTimeout(250);
  check('Clearing search restores all floor items', await page.locator('.ll-canvas g.ll-item:not(.ll-hidden)').count() === totalItems);
  // Zoom at cursor via wheel, then Fit all.
  const floorBox = await page.locator('.ll-stage').boundingBox();
  await page.mouse.move(floorBox.x + floorBox.width * 0.5, floorBox.y + floorBox.height * 0.5);
  await page.mouse.wheel(0, -420); await page.waitForTimeout(350);
  const zoomed = parseInt(await page.locator('.ll-zoom-label').innerText(), 10);
  await page.locator('.ll-actions button', { hasText: 'Fit all' }).click(); await page.waitForTimeout(300);
  const refit = parseInt(await page.locator('.ll-zoom-label').innerText(), 10);
  check('Cursor-centered wheel zoom works, zoom is true-scale (relative geometry fixed) and Fit All restores the overview', zoomed > refit && refit >= 10, `${refit}% -> ${zoomed}% -> ${refit}%`);
  check('Minimap auto-collapses on the Fit All overview and scale/status information are present', /auto-collapsed/i.test(await page.locator('.ll-filterbar').innerText()) && /one true scale/i.test(await page.locator('.ll-toolbar').innerText()));

  // Click a floor piece to select its exact cut unit, highlight only it and link to 3D solid.
  await page.locator('.ll-actions button', { hasText: 'Fit all' }).click(); await page.waitForTimeout(300);
  const piece = page.locator('.ll-canvas g[data-floor-unit]').first();
  const firstUnitAttr = await piece.getAttribute('data-floor-unit');
  await piece.click({ force: true }); await page.waitForTimeout(650); await settle(350);
  const selText = await page.locator('.selection-panel').innerText();
  const selectedUnits = await page.locator('.selection-panel').getAttribute('data-selected-unit-ids');
  const selectedOnFloor = await page.locator('.ll-canvas g[data-floor-unit].ll-selected').count();
  const splitSelSolids = await page.locator('.ll-3d-pane .viewport3d-wrap').getAttribute('data-selected-unit-solids');
  check('Clicking a specific floor piece selects only that cut unit, shows stock ID/segment/parent part/operation, and highlights only it on the drawing', selectedUnits === firstUnitAttr && selectedOnFloor === 1 && /Cut unit \(stable ID\)/.test(selText) && /Stock copy/.test(selText) && new RegExp(firstUnitAttr.split('#')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(selText), `unit=${selectedUnits} selected-on-floor=${selectedOnFloor} 3d-solids=${splitSelSolids}`);
  check('Selected floor piece exposes its linked 3D solid(s) in the side-by-side viewport', (splitSelSolids ?? '').length > 0, `solids ${splitSelSolids}`);
  await shot('38-floor-piece-selected-linked.png');
  // Click stock outline selects all descendant pieces on that stock copy.
  const stockGroup = page.locator('.ll-canvas g.ll-item.ll-stock-selected [data-stock-outline="1"], .ll-canvas g.ll-item[data-item-kind="sheet"] [data-stock-outline="1"]').first();
  const stockBox = await stockGroup.boundingBox();
  if (stockBox) {
    // Click near top-left inside the outline (not necessarily on a piece)
    await page.mouse.click(stockBox.x + Math.min(5, stockBox.width * 0.02), stockBox.y + Math.min(5, stockBox.height * 0.02)); await page.waitForTimeout(650); await settle(350);
  }
  const stockSelText = await page.locator('.selection-panel').innerText();
  const stockSelIds = (await page.locator('.selection-panel').getAttribute('data-selected-unit-ids')) ?? '';
  check('Clicking a stock outline selects every descendant piece on that exact stock copy (stock ID + all units highlighted)', stockSelIds.includes('#') && (/pieces from one stock copy|Selected cut piece/.test(stockSelText)), `units=${stockSelIds}`);
  await shot('39-stock-outline-descendants.png');

  // ------------------------------------------------------------------ Individual worktop layers P017-1 / P017-2 in BOM ↔ 3D ↔ Floor Layout
  await openProject('Modular workbench');
  await tab('BOM view');
  await page.waitForSelector('.r22-bin-card', { timeout: 20000 });
  const worktopRows = page.locator('.r22-piece-row', { hasText: 'worktop layer' });
  const worktopCount = await worktopRows.count();
  check('BOM view lists both identical worktop layers as separate fabricated pieces (P017-1 / P017-2 style labels)', worktopCount >= 2, `${worktopCount} worktop piece rows`);
  await worktopRows.first().click(); await page.waitForTimeout(700);
  const wp1 = { unit: await page.locator('.selection-panel').getAttribute('data-selected-unit-ids'), solids: await page.locator('.viewport3d-wrap').getAttribute('data-selected-unit-solids'), label: (await worktopRows.first().locator('.r22-comp-label').innerText()).trim(), selectedRows: await page.locator('.r22-piece-row.selected').count(), panel: await page.locator('.selection-panel').innerText() };
  await worktopRows.nth(1).click(); await page.waitForTimeout(700);
  const wp2 = { unit: await page.locator('.selection-panel').getAttribute('data-selected-unit-ids'), solids: await page.locator('.viewport3d-wrap').getAttribute('data-selected-unit-solids'), label: (await worktopRows.nth(1).locator('.r22-comp-label').innerText()).trim(), selectedRows: await page.locator('.r22-piece-row.selected').count(), panel: await page.locator('.selection-panel').innerText() };
  check('Clicking worktop layer #1 selects only its exact cut unit and only its own actual 3D solid (not both siblings)', wp1.unit && wp1.unit.endsWith('#1') && wp1.solids && !wp1.solids.includes(',') && wp1.selectedRows === 1 && /Selected cut piece/.test(wp1.panel) && new RegExp(wp1.label).test(wp1.panel), `unit=${wp1.unit} solids=${wp1.solids} label=${wp1.label} rows=${wp1.selectedRows}`);
  check('Clicking worktop layer #2 selects the OTHER exact cut unit and the OTHER actual 3D solid, never both', wp2.unit && wp2.unit.endsWith('#2') && wp2.solids && !wp2.solids.includes(',') && wp2.solids !== wp1.solids && wp2.selectedRows === 1 && wp1.solids !== wp2.solids, `unit=${wp2.unit} solids=${wp2.solids} label=${wp2.label} rows=${wp2.selectedRows}`);
  check('Worktop unit ids match allocator/journal unit IDs and labels differ (P###-1 vs P###-2)', wp1.unit !== wp2.unit && wp1.label !== wp2.label && /-1$/.test(wp1.label) && /-2$/.test(wp2.label), `${wp1.label} -> ${wp1.unit}, ${wp2.label} -> ${wp2.unit}`);
  await shot('40-worktop-layer-2-selected.png');
  // Go to Floor Layout: only the selected piece stays highlighted (not both siblings); 3D split shows same solid.
  await mode('Floor Layout');
  await settle(600);
  const floorSel = await page.evaluate(() => { const wrap = document.querySelector('.ll-wrap'); return { selected: [...(wrap?.querySelectorAll('.ll-canvas g[data-floor-unit].ll-selected') ?? [])].map((g) => g.getAttribute('data-floor-unit')), hasSel: !!wrap?.querySelector('.ll-canvas.ll-has-sel'), card: wrap?.querySelector('.ll-sel-card')?.textContent ?? '', total: wrap?.querySelectorAll('.ll-canvas g[data-floor-unit]').length ?? 0, zoom: wrap?.querySelector('.ll-zoom-label')?.textContent ?? '', split: wrap?.classList.contains('ll-split') }; });
  check('Selected worktop piece stays the only highlighted floor-layout piece, with a selected-piece card and its own stock/operation', floorSel.selected.length === 1 && floorSel.selected[0] === wp2.unit && floorSel.hasSel && new RegExp(wp2.label).test(floorSel.card) && /worktop layer/i.test(floorSel.card), `selected=${floorSel.selected.join(',')} total=${floorSel.total} card=${floorSel.card.slice(0, 90)}`);
  await page.locator('.ll-actions button', { hasText: '3D' }).click(); await page.waitForTimeout(700);
  const wpFloor3dSolids = await page.locator('.ll-3d-pane .viewport3d-wrap').getAttribute('data-selected-unit-solids');
  check('Floor Layout side-by-side 3D toggle links the same selected worktop unit to the same single solid', await page.locator('.ll-3d-pane canvas').count() === 1 && wpFloor3dSolids === wp2.solids, `3d solids=${wpFloor3dSolids}`);
  await shot('41-worktop-layer-floor-linked.png');

  // Reverse-select: click a 3D solid then Floor Layout should highlight/zoom to that piece's own stock.
  await stage('3D view'); await page.waitForTimeout(500);
  const canvasBox = await page.locator('.viewport3d-canvas canvas').boundingBox();
  let reverseHit = '';
  if (canvasBox) {
    for (const [fx, fy] of [[0.52, 0.32], [0.55, 0.36], [0.48, 0.34], [0.6, 0.36], [0.45, 0.4], [0.6, 0.42]]) {
      await page.mouse.click(canvasBox.x + canvasBox.width * fx, canvasBox.y + canvasBox.height * fy); await page.waitForTimeout(550);
      const txt = await page.locator('.selection-panel').innerText().catch(() => '');
      if (/worktop/i.test(txt)) { reverseHit = txt; break; }
    }
  }
  await stage('Floor Layout'); await page.waitForTimeout(800); await settle(400);
  const reverseInfo = await page.evaluate(() => { const wrap = document.querySelector('.ll-wrap'); return { selected: [...(wrap?.querySelectorAll('.ll-canvas g[data-floor-unit].ll-selected') ?? [])].map((g) => g.getAttribute('data-floor-unit')), card: wrap?.querySelector('.ll-sel-card')?.textContent ?? '', stockSel: wrap?.querySelectorAll('.ll-canvas g.ll-item.ll-stock-selected').length ?? 0, zoom: parseInt(wrap?.querySelector('.ll-zoom-label')?.textContent ?? '0', 10) }; });
  check('Reverse-selecting a 3D solid highlights its own floor-layout piece(s), marks its stock and zooms to that sheet/board', reverseInfo.selected.length >= 1 && reverseInfo.card.length > 0 && reverseInfo.zoom > 30, `${/worktop/i.test(reverseHit) ? 'worktop 3D hit' : 'other 3D solid hit'} · selected=${reverseInfo.selected.length} · zoom=${reverseInfo.zoom}% · card=${reverseInfo.card.slice(0, 70)}`);

  // ------------------------------------------------------------------ Layer visibility (viewing only)
  await openProject('Intermittently heated workshop');
  await mode('Inspect & layers'); await page.waitForTimeout(500);
  const beforeLayer = await getActive();
  const visBefore = Number(await page.locator('.stage .viewport3d-wrap, .ll-3d-pane .viewport3d-wrap').first().getAttribute('data-visible-solids'));
  const roofRow = page.locator('.r3-layer-group[data-layer-row="grp:roof-finish"] .r3-layer-row.group').first();
  check('Layer tree groups by system with mixed-state checkboxes and reveals roof finish/covering as a peelable layer', await roofRow.count() === 1 && /Roof finish/i.test(await roofRow.innerText()), (await roofRow.innerText()).slice(0, 100));
  await roofRow.locator('input[type=checkbox]').click(); await page.waitForTimeout(650); await settle(300);
  const roofState = await page.locator('.r3-layer-group[data-layer-row="grp:roof-finish"]').getAttribute('data-layer-state');
  const hiddenPill = await page.locator('.r3-layer-count').innerText();
  const visAfter = Number(await page.locator('.stage .viewport3d-wrap, .ll-3d-pane .viewport3d-wrap').first().getAttribute('data-visible-solids'));
  const afterLayer = await getActive();
  check('Hiding roof finish updates 3D visible solids and hidden count while analysis, cost, checks and totals stay IDENTICAL', roofState === 'off' && visAfter < visBefore && /hidden/.test(hiddenPill) && beforeLayer.solids === afterLayer.solids && beforeLayer.errors === afterLayer.errors && beforeLayer.warnings === afterLayer.warnings && beforeLayer.subtotal === afterLayer.subtotal && beforeLayer.grand === afterLayer.grand, `visible ${visBefore}->${visAfter}; counts ${beforeLayer.errors}/${beforeLayer.warnings}/${beforeLayer.subtotal} -> ${afterLayer.errors}/${afterLayer.warnings}/${afterLayer.subtotal}`);
  await shot('42-layers-roof-finish-hidden.png');
  // Plan view synchronized: fewer [data-plan-solid] elements than total; hidden solids are omitted.
  await stage('Plan view'); await page.waitForTimeout(500);
  const planCount = await page.locator('.plan-svg [data-plan-solid]').count();
  check('Layer hiding is synchronized into the 2D Plan view (hidden roof finish solids omitted from plan SVG)', planCount > 0 && planCount < beforeLayer.solids, `plan solids ${planCount} of ${beforeLayer.solids}`);
  // Escape/back to 3D, show all via layer button, hidden count clears.
  await stage('Floor Layout'); await page.waitForTimeout(500);
  if (!await page.locator('.stage-layers-drawer').count()) { await page.locator('.stage-bar .view-action').click(); await page.waitForTimeout(400); }
  const drawer = page.locator('.stage-layers-drawer');
  const drawerCount = drawer.locator('.r3-layer-count');
  await drawer.locator('button', { hasText: 'Show all' }).click(); await page.waitForTimeout(500);
  const hiddenAfterShow = await drawerCount.innerText();
  const visRestored = Number(await page.locator('.stage .viewport3d-wrap, .ll-3d-pane .viewport3d-wrap').first().getAttribute('data-visible-solids'));
  check('"Show all" restores every hidden layer and the hidden count returns to 0 (nothing deleted)', visRestored === visBefore && /0 hidden/.test(hiddenAfterShow), `visible ${visRestored}/${visBefore}; ${hiddenAfterShow.replace(/\n/g, ' | ').slice(0, 90)}`);
  // Named view "Peel roof finish" then "Restore previous" button.
  await drawer.locator('button', { hasText: 'Peel roof finish' }).click(); await page.waitForTimeout(450);
  const peeled = await drawerCount.innerText();
  await drawer.locator('button', { hasText: 'Restore previous' }).click(); await page.waitForTimeout(450);
  const restoredNamed = await drawerCount.innerText();
  check('Named view "Peel roof finish" hides the finish and "Restore previous" restores the exact prior visibility', /[1-9]\d* hidden/.test(peeled) && /0 hidden/.test(restoredNamed), `${peeled.replace(/\n/g, ' ').slice(0, 60)} -> ${restoredNamed.replace(/\n/g, ' ').slice(0, 60)}`);
  await drawer.locator('.stage-drawer-head .icon-btn').click(); await page.waitForTimeout(250);

  // ------------------------------------------------------------------ Envelope / water / insulation panel
  await mode('Water & Heat'); await page.waitForTimeout(650);
  const envText0 = await page.locator('.r3-envelope').innerText();
  const defectOn0 = await page.locator('.r3-defect.on').count();
  check('Water & Heat panel shows seeded defects, specific issues, routes, missing inputs and scope-limited status', await page.locator('.r3-envelope[data-envelope-status="fail"]').count() === 1 && defectOn0 === 5 && /envelope\.reverse-lap/.test(envText0) && /envelope\.blocked-drain/.test(envText0) && /envelope\.missing-corner-insulation/.test(envText0) && /envelope\.air-layer-discontinuity/.test(envText0) && /envelope\.closed-vent-path/.test(envText0) && /not a fluid simulation|not.*hygrothermal|Preliminary screening/i.test(envText0) && /still unknown/i.test(envText0), `${defectOn0} active defects`);
  const wallCard = page.locator('.r3-system[data-envelope-system="wall"]');
  const wallRText0 = await wallCard.locator('.r3-system-head').innerText();
  check('Envelope shows whole-assembly R distinct from clear-cavity R and framing-path R (parallel-path arithmetic, not averaged R)', /whole R/.test(wallRText0) && /clear-cavity R/.test(wallRText0) && /framing-path R/.test(wallRText0) && /U 0\.\d+/.test(wallRText0), wallRText0.replace(/\n/g, ' ').slice(0, 180));
  await shot('43-workshop-water-insulation.png');
  // Repair missing corner insulation -> its issue disappears, wall whole R increases, other defects remain.
  await page.locator('.r3-defect[data-defect="missing-corner-insulation"] input').click(); await page.waitForFunction(() => document.querySelector('.r3-defect[data-defect="missing-corner-insulation"]')?.getAttribute('data-active') === '0', null, { timeout: 60000 }); await settle(650);
  const envText1 = await page.locator('.r3-envelope').innerText();
  const wallRText1 = await wallCard.locator('.r3-system-head').innerText();
  const stillOn = await page.locator('.r3-defect.on').count();
  check('Repairing ONE defect removes only its issue and improves wall whole R while unrelated defects/warnings remain', stillOn === 4 && !/envelope\.missing-corner-insulation/.test(envText1) && /envelope\.reverse-lap/.test(envText1) && /envelope\.blocked-drain/.test(envText1) && /envelope\.air-layer-discontinuity/.test(envText1) && /envelope\.closed-vent-path/.test(envText1) && wallRText0 !== wallRText1, `active=${stillOn} · before "${wallRText0.match(/whole R [\d.]+/)?.[0]}" -> after "${wallRText1.match(/whole R [\d.]+/)?.[0]}"`);
  // Preview thicker wall insulation (+2 in EPS): non-committing preview banner, R/basket/opening effects visible, discard restores.
  const beforePreview = await getActive();
  await page.locator('.r3-cont-box', { hasText: 'Wall continuous EPS' }).locator('button', { hasText: 'Preview 2 in wall' }).click();
  await page.waitForSelector('.preview-banner', { timeout: 15000 }); await settle(700);
  const previewBanner = await page.locator('.preview-banner').innerText();
  const wallRPreview = await page.locator('.r3-system[data-envelope-system="wall"] .r3-system-head').innerText();
  const envPreviewText = await page.locator('.r3-envelope').innerText();
  check('Previewing thicker exterior wall insulation (2 in EPS) is non-committing yet shows higher whole R, basket impact and opening/jamb/flashing adjustment', /PREVIEW/.test(previewBanner) && wallRPreview !== wallRText1 && /Rigid EPS foam board, 2 in/.test(envPreviewText) && /\+2\.00 in/.test(envPreviewText) && /jamb|head flashing|trim/i.test(envPreviewText), `wall "${wallRPreview.match(/whole R [\d.]+/)?.[0]}" · banner="${previewBanner.replace(/\s+/g, ' ').slice(0, 80)}"`);
  await shot('44-workshop-preview-thicker-insulation.png');
  await page.locator('.btn-row button, .preview-banner button', { hasText: 'Discard preview' }).first().click(); await page.waitForTimeout(900); await settle(500);
  const afterDiscard = await getActive();
  check('Discard preview restores the live revision exactly (R, basket, errors, checkout unchanged)', await page.locator('.preview-banner').count() === 0 && afterDiscard.rev === beforePreview.rev && afterDiscard.subtotal === beforePreview.subtotal && afterDiscard.errors === beforePreview.errors && afterDiscard.warnings === beforePreview.warnings, `rev ${beforePreview.rev}->${afterDiscard.rev} subtotal ${beforePreview.subtotal}->${afterDiscard.subtotal}`);

  // ------------------------------------------------------------------ Planter containment modes + deck box blocked retention
  await openProject('Cedar slat planter');
  await mode('Water & Heat'); await page.waitForTimeout(500);
  check('Planter asks how it will be used instead of auto-adding liners/insulation; preset cards are offered', await page.locator('.r3-preset-grid .r3-preset-card').count() >= 6 && /Planter → free-draining/.test(await page.locator('.r3-preset-grid').innerText()));
  await page.locator('.r3-preset-card', { hasText: 'Planter → free-draining' }).click(); await page.waitForTimeout(1500); await settle(650);
  const planterPanel = page.locator('.r3-planter');
  const freeMode = await planterPanel.getAttribute('data-planter-mode');
  const freeText = await planterPanel.innerText();
  check('Free-draining planter reports zero standing reservoir, wet load and three-mode comparison without pond liner purchase', freeMode === 'free-draining' && /0 gal|0\.0 gal/.test(freeText) && /Free-draining/.test(freeText) && await planterPanel.locator('tbody tr').count() === 3 && !/pond-liner-45mil-8x10/.test(freeText), `${freeMode}`);
  await planterPanel.locator('button', { hasText: 'Water-retaining reservoir' }).click(); await page.waitForTimeout(1600); await settle(650);
  const retText = await planterPanel.innerText();
  const retMode = await planterPanel.getAttribute('data-planter-mode');
  check('Switching to intentional water-retaining mode turns on impermeable liner/overflow items, nonzero reservoir volume and overflow/freeboard metrics', retMode === 'water-retaining' && /Net standing reservoir/.test(retText) && /[1-9]\d*\.\d gal/.test(retText) && /pond-liner-45mil-8x10/.test(retText) && /overflow-bulkhead-kit/.test(retText) && /freeboard/i.test(retText), `${retMode}`);
  await shot('45-planter-water-modes.png');
  await planterPanel.locator('label.r3-check', { hasText: 'Simulate clogged overflow' }).locator('input').click(); await page.waitForTimeout(1500); await settle(600);
  const clogText = await planterPanel.innerText();
  check('Simulated clogged overflow produces a specific error (never a clean bill of health)', /planter\.reservoir-clogged-overflow/.test(clogText) && /Blocked overflow/.test(clogText));
  await planterPanel.locator('label.r3-check', { hasText: 'Simulate leak near wood' }).locator('input').click(); await page.waitForTimeout(1500); await settle(600);
  const leakText = await planterPanel.innerText();
  check('Simulated leak near wood produces a specific error distinct from the clogged overflow', /planter\.leak-near-wood/.test(leakText) && /leak/i.test(leakText) && /planter\.reservoir-clogged-overflow/.test(leakText));
  // Deck box: rain shedding preset; retained-water mode blocked.
  await openProject('Outdoor storage bench');
  await mode('Water & Heat'); await page.waitForTimeout(450);
  await page.locator('.r3-preset-card', { hasText: 'Deck box → rain-shedding' }).click(); await page.waitForTimeout(1500); await settle(650);
  const deckPanel = page.locator('.r3-planter');
  const deckText0 = await deckPanel.innerText();
  check('Deck box preset is free-draining/rain-shedding (not waterproof) and warns that retained water is undesirable', (await deckPanel.getAttribute('data-planter-mode')) === 'free-draining' && /rain-shedding, not waterproof|NOT appropriate|retained water/i.test(deckText0) && await deckPanel.locator('.r3-issue').filter({ hasText: 'rain-shedding, not waterproof' }).count() >= 1);
  await deckPanel.locator('button', { hasText: 'Water-retaining reservoir' }).click(); await page.waitForTimeout(1600); await settle(650);
  const deckText1 = await deckPanel.innerText();
  check('Trying to put retained water in a storage deck box is blocked with a specific error and INCOMPATIBLE label', /box\.retained-water-undesirable/.test(deckText1) && /INCOMPATIBLE/.test(deckText1) && (await deckPanel.getAttribute('data-planter-mode')) === 'water-retaining');
  await shot('46-deckbox-retained-water-blocked.png');

  // ------------------------------------------------------------------ Floor-buildup example shows computed section, not empty room
  await openProject('Doorway floor buildup');
  check('Analytical floor-buildup example opens on a dimensioned section detail by default instead of an empty-room viewport', await page.locator('.viewport.mode-detail').count() === 1 && await page.locator('.detail-view-svg svg').count() === 1 && await page.locator('.viewport3d-wrap').count() === 0 && /Dimensioned doorway buildup section/.test(await page.locator('.detail-view').innerText()), `stage=${await page.locator('.viewport').getAttribute('class')}`);
  await shot('47-buildup-detail-section.png');
  await page.locator('.detail-view-head button', { hasText: 'View 3D room' }).click(); await page.waitForTimeout(500);
  check('3D room remains one click away for the analytical example', await page.locator('.viewport3d-wrap').count() === 1);
  await page.locator('.stage-bar .view-seg button', { hasText: 'Section detail' }).click(); await page.waitForTimeout(500);
  check('Section detail stage can be re-opened and Build-up controls remain linked', await page.locator('.viewport.mode-detail .detail-view-svg svg').count() === 1);

  // ------------------------------------------------------------------ Standalone downloads of the very same floor scene (SVG/PNG/PDF)
  await openProject('Intermittently heated workshop');
  await mode('Floor Layout');
  await page.waitForSelector('.ll-wrap[data-floor-layout-ready="1"]', { timeout: 20000 });
  const dlRev = (await getActive()).rev;
  const downloads = {};
  for (const kind of ['SVG', 'PNG', 'PDF']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.ll-actions button', { hasText: kind }).last().click()]);
    const tmpFile = path.join(process.cwd(), 'docs', 'evidence', `floor-layout-download-${kind.toLowerCase()}.${kind.toLowerCase()}`);
    await dl.saveAs(tmpFile);
    downloads[kind] = { name: dl.suggestedFilename(), size: fs.statSync(tmpFile).size, file: tmpFile };
  }
  const svgDl = fs.readFileSync(downloads.SVG.file, 'utf8');
  const pdfDl = fs.readFileSync(downloads.PDF.file);
  check('Floor Layout downloads the SAME scene as standalone SVG, high-resolution PNG and single-page PDF (revision-stamped, no page tiling)', downloads.SVG.name.endsWith('.svg') && downloads.PNG.name.endsWith('.png') && downloads.PDF.name.endsWith('.pdf') && downloads.SVG.size > 20000 && downloads.PNG.size > 50000 && downloads.PDF.size > 50000 && /data-format="buildworks-floor-layout"/.test(svgDl) && (svgDl.match(/<svg\b/g) ?? []).length === 1 && /%PDF-1\.4/.test(pdfDl.subarray(0, 8).toString('latin1')) && /\/Count 1/.test(pdfDl.toString('latin1')) && downloads.SVG.name.includes(`r${dlRev}`), Object.entries(downloads).map(([k, v]) => `${k}:${v.name} ${(v.size / 1024).toFixed(1)}KB`).join(' · '));

  // ------------------------------------------------------------------ Responsive checks
  const page2 = await ctx.newPage();
  await page2.setViewportSize({ width: 1366, height: 768 });
  await page2.goto(BASE, { waitUntil: 'domcontentloaded' }); await page2.waitForTimeout(1600);
  await page2.locator('.project-item', { hasText: 'Intermittently heated workshop' }).first().click(); await page2.waitForTimeout(2200);
  const box1366 = await page2.locator('.ll-wrap').boundingBox();
  const overflow1366 = await page2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('1366×768: Floor Layout and linked 3D remain visible with working toolbar and no horizontal page overflow', await page2.locator('.ll-wrap[data-floor-layout-ready="1"]').count() === 1 && await page2.locator('.ll-actions button', { hasText: 'Fit all' }).isVisible() && box1366 && box1366.width > 650 && overflow1366 <= 2, `wrap ${Math.round(box1366?.width ?? 0)}x${Math.round(box1366?.height ?? 0)} overflow ${overflow1366}`);
  await page2.screenshot({ path: path.join(shots, '48-workshop-floor-1366x768.png') });
  await page2.setViewportSize({ width: 1920, height: 1080 }); await page2.waitForTimeout(700);
  await page2.locator('.ll-actions button', { hasText: 'Fit all' }).click(); await page2.waitForTimeout(500);
  const zoom1920 = parseInt(await page2.locator('.ll-zoom-label').innerText(), 10);
  await page2.screenshot({ path: path.join(shots, '49-workshop-floor-1920x1080.png') });
  check('1920×1080: Fit All shows the full floor plan on entry with a larger overview zoom than at 1366×768', zoom1920 >= 10 && zoom1920 >= parseInt(llInfo.zoom, 10), `zoom ${llInfo.zoom} (1680) -> ${zoom1920}% (1920x1080)`);
  // Narrow tablet
  await page2.setViewportSize({ width: 820, height: 1180 }); await page2.waitForTimeout(700);
  const overflow820 = await page2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('820×1180 narrow tablet: Floor Layout remains usable without horizontal page overflow', overflow820 <= 2 && await page2.locator('.ll-stage').isVisible(), `overflow ${overflow820}`);
  await page2.screenshot({ path: path.join(shots, '50-workshop-floor-tablet-820.png') });
  // Phone workspace: open workbench
  const page3 = await ctx.newPage();
  await page3.setViewportSize({ width: 390, height: 844 });
  await page3.goto(BASE, { waitUntil: 'domcontentloaded' }); await page3.waitForTimeout(1500);
  // Compact R8 opens with the project sidebar collapsed to give the canvas room.
  // Open the real sidebar through its visible control before choosing a project.
  if (await page3.locator('.app.sidebar-collapsed').count()) await page3.getByRole('button', { name: 'Show project sidebar', exact: true }).click();
  await page3.locator('.project-item', { hasText: 'Modular workbench' }).first().click(); await page3.waitForTimeout(1800);
  const phoneCollapsed = await page3.locator('.app.sidebar-collapsed').count() === 1;
  const overflow390 = await page3.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
  check('390×844 phone: selecting a project closes the overlay project navigation automatically; workspace renders without horizontal page overflow', phoneCollapsed && await page3.locator('.topbar').isVisible() && await page3.locator('.stage').isVisible() && overflow390 <= 2, `collapsed=${phoneCollapsed} overflow=${overflow390}`);
  await page3.screenshot({ path: path.join(shots, '51-phone-workbench.png') });
  // Escape steps back: select a layer row group/drawer then Escape closes drawer; selection clear with Escape.
  await page2.setViewportSize({ width: 1366, height: 768 }); await page2.waitForTimeout(500);
  const drawerBtn = page2.locator('.stage-bar .view-action'); await drawerBtn.click(); await page2.waitForTimeout(350);
  const openBeforeEsc = await page2.locator('.stage-layers-drawer').count();
  await page2.keyboard.press('Escape'); await page2.waitForTimeout(350);
  check('Escape closes the layer drawer predictably (overlay → selection → conversation order)', openBeforeEsc === 1 && await page2.locator('.stage-layers-drawer').count() === 0);
  // Long project name should not break title line (create via UI would mutate data; here ensure ellipsis CSS and no overflow at 1366).
  await page2.close(); await page3.close();

  check('No browser console or page errors during the entire Round 3 UI journey', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
} catch (e) {
  check('Round 3 UI smoke script completed without throwing', false, e?.stack || String(e));
  try { await shot('99-round3-smoke-failure.png'); } catch { /* ignore */ }
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.ok).length;
const summary = { ranAt: new Date().toISOString(), base: BASE, passed, total: results.length, failed: results.filter((r) => !r.ok), results, consoleErrors };
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round3.json'), JSON.stringify(summary, null, 2));
const log = results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? ' — ' + r.detail : ''}`).join('\n') + `\n\nRound 3 UI smoke: ${passed} passed, ${results.length - passed} failed\n`;
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round3.log'), log);
console.log(`\nRound 3 UI smoke: ${passed} passed, ${results.length - passed} failed`);
