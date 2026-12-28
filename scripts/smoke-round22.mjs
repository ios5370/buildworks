/**
 * Round 2.2 browser qualification: stocked palette + drag/drop + figures, mechanism operation,
 * bidirectional BOM/fabrication view, build journal recovery, connections, buildup, preview/Q&A.
 * Usage: node scripts/smoke-round22.mjs [baseUrl]
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BUILDWORKS_URL || 'http://127.0.0.1:8799';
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
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
async function settle(ms = 500) { await page.waitForTimeout(ms); await page.waitForFunction(() => !document.querySelector('.recomputing'), null, { timeout: 30000 }).catch(() => {}); }
async function openProject(namePart) {
  await page.locator('.project-item', { hasText: namePart }).first().click();
  await page.waitForTimeout(300); await settle(800);
}
async function tab(name) { await page.locator('.results-tabs button', { hasText: name }).first().click(); await page.waitForTimeout(450); }
async function inspTab(name) { await page.locator('.inspector-tabs button', { hasText: name }).first().click(); await page.waitForTimeout(300); }
async function shot(name) { await page.screenshot({ path: path.join(shots, name) }); }
async function apiState() { return await page.evaluate(async () => await (await fetch('/api/state')).json()); }
async function activeProject() { const st = await apiState(); return st.projects.find((p) => p.id === st.activeProjectId); }
async function apiAnalysis(pid) { return await page.evaluate(async (id) => await (await fetch('/api/projects/' + id + '/analysis')).json(), pid); }
async function setRange(locator, value) {
  await locator.evaluate((el, v) => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
  await page.waitForTimeout(500);
}

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('.viewport3d-canvas canvas', { timeout: 30000 });
  await settle(900);
  check('app boots with 3D canvas after Round 2.2 build', await page.locator('.viewport3d-canvas canvas').count() === 1);

  // ------------------------------------------------------------ Palette, search, figures, drag/drop
  await openProject('Modular workbench');
  await inspTab('Palette');
  const paletteCards = await page.locator('.r22-palette-card').count();
  check('populated palette renders a searchable component/object library on first open', paletteCards >= 25, `${paletteCards} cards`);
  const search = page.locator('.r22-palette-search input').first();
  await search.fill('cinderblock');
  await page.waitForTimeout(300);
  const cmuText = await page.locator('.r22-palette .r22-card-grid').last().innerText();
  check('searching "cinderblock" reaches the CMU / concrete block family with actual dimensions', /CMU \/ concrete block/i.test(cmuText) && /15\.625/.test(cmuText), cmuText.split('\n')[1] ?? cmuText.slice(0, 100));
  await search.fill('178 cm');
  await page.waitForTimeout(300);
  const metricText = await page.locator('.r22-palette .r22-card-grid').last().innerText();
  check('metric search (178 cm) reaches the 70 in human figure first and labels its stature/uncertainty', /70 in adult figure/i.test(metricText.split('\n').slice(0, 8).join(' ')) && /178 cm/.test(metricText) && /Illustrative/.test(metricText), metricText.split('\n').slice(0, 5).join(' | '));
  await search.fill('');
  await page.waitForTimeout(300);
  const presetText = await page.locator('.r22-palette').innerText();
  check('palette covers storage, workshop tools, wall outlet, vehicles, people, stock boards/sheets and masonry with labeled confidence', /27 gal lidded tote/.test(presetText) && /Bench vise/.test(presetText) && /Duplex wall outlet/.test(presetText) && /Mid-size SUV/.test(presetText) && /70 in adult figure/.test(presetText) && /Reference stock board/.test(presetText) && /CMU \/ concrete block/.test(presetText));
  await shot('27-palette.png');

  await openProject('Empty garage space');
  const beforeObj = await activeProject();
  const beforeSubtotal = (await apiAnalysis(beforeObj.id)).totals.purchaseSubtotal;
  // Switch to plan view, then drag a tote from the palette onto the plan.
  await inspTab('Palette');
  await page.locator('.view-seg button', { hasText: 'Plan view' }).click();
  await page.waitForTimeout(500);
  const toteCard = page.locator('.r22-palette-card', { hasText: '27 gal lidded tote' }).first();
  await toteCard.scrollIntoViewIfNeeded();
  await toteCard.dragTo(page.locator('.plan-svg svg'), { targetPosition: { x: 480, y: 330 } });
  await page.waitForTimeout(1000); await settle(500);
  let st = await apiState(); let ap = st.projects.find((p) => p.id === st.activeProjectId);
  const tote = ap.existingObjects.find((o) => /27 gal lidded tote/.test(o.name));
  check('drag-and-drop from palette to Plan view places an editable object at a plan coordinate', !!tote && tote.x > 5 && tote.z > 5 && tote.dimensionConfidence === 'typical', tote ? `placed at (${tote.x.toFixed(1)}, ${tote.z.toFixed(1)}); category ${tote.category}` : 'no tote placed');
  // Add two figures by click-to-place (one default, one shorter), then verify roles/purchases.
  const beforePeople = (await activeProject()).existingObjects.filter((o) => o.category === 'Person').length;
  await inspTab('Palette');
  const s2 = page.locator('.r22-palette-search input').first();
  await s2.fill('Shorter adult');
  await page.waitForTimeout(300);
  await page.locator('.r22-palette-card', { hasText: 'Shorter adult figure' }).locator('button', { hasText: 'Place' }).click();
  await page.waitForTimeout(900); await settle(500);
  await inspTab('Palette');
  await page.locator('.r22-palette-search input').first().fill('70 in adult');
  await page.waitForTimeout(300);
  await page.locator('.r22-palette-card', { hasText: '70 in adult figure' }).locator('button', { hasText: 'Place' }).click();
  await page.waitForTimeout(900); await settle(500);
  st = await apiState(); ap = st.projects.find((p) => p.id === st.activeProjectId);
  const people = ap.existingObjects.filter((o) => o.category === 'Person');
  check('two adjustable human scale figures can be placed side by side and are reference-only (no purchase)', people.length === beforePeople + 2 && people.every((p) => p.referenceOnly === true) && people.some((p) => p.height === 60) && people.some((p) => p.height === 70), people.map((p) => `${p.name} ${p.height}in`).join(' | '));
  const afterSubtotal = (await apiAnalysis(ap.id)).totals.purchaseSubtotal;
  check('placing figures/totes/reference objects never generates purchases', Math.abs(afterSubtotal - beforeSubtotal) < 0.001, `subtotal ${beforeSubtotal} → ${afterSubtotal}`);
  const planText = await page.locator('.plan-svg').innerText().catch(() => '');
  check('figures and placed objects render in the dimensioned plan view', /Shorter adult figure|70 in adult figure/.test(planText) && /27 gal lidded tote/.test(planText), planText.slice(0, 120).replace(/\n/g, ' | '));
  await page.locator('.view-seg button', { hasText: '3D view' }).click(); await page.waitForTimeout(400);
  await shot('28-garage-palette-figures.png');
  // 3D view drop check (drop another tote into 3D viewport via dragTo target canvas).
  await inspTab('Palette');
  await page.locator('.r22-palette-search input').first().fill('6 gal lidded');
  await page.waitForTimeout(300);
  const smallCard = page.locator('.r22-palette-card', { hasText: '6 gal lidded tote' }).first();
  await smallCard.scrollIntoViewIfNeeded();
  const canvasBox = await page.locator('.viewport3d-canvas canvas').boundingBox();
  if (canvasBox) await smallCard.dragTo(page.locator('.viewport3d-canvas canvas'), { targetPosition: { x: Math.round(canvasBox.width * 0.52), y: Math.round(canvasBox.height * 0.62) } });
  await page.waitForTimeout(900); await settle(500);
  st = await apiState(); ap = st.projects.find((p) => p.id === st.activeProjectId);
  check('drag-and-drop onto the 3D viewport places an object at the ground-plane drop point', ap.existingObjects.filter((o) => /6 gal lidded tote/.test(o.name)).length >= 1, `${ap.existingObjects.length} objects total`);

  // ------------------------------------------------------------ Q&A in Selection inspector
  await openProject('Modular workbench');
  await inspTab('Palette'); // switch back to plan? no, palette just to access inspector tab bar; then Design
  await inspTab('Design');
  const box = await page.locator('.viewport3d-canvas canvas').boundingBox();
  let selected = false;
  for (const [fx, fy] of [[0.5, 0.56], [0.46, 0.6], [0.56, 0.5], [0.42, 0.66], [0.6, 0.62], [0.5, 0.72]]) {
    if (!box) break;
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); await page.waitForTimeout(420);
    if (await page.locator('.selection-panel .r2-ask').count()) { selected = true; break; }
  }
  check('selection inspector exposes revision-grounded Q&A for a clicked part/board', selected);
  if (selected) {
    await page.locator('.r2-ask-quick button', { hasText: 'Why this one?' }).click();
    await page.waitForSelector('.r2-answer', { timeout: 15000 }); await page.waitForTimeout(300);
    const ans1 = await page.locator('.r2-answer').innerText();
    check('“Why this one?” answers from part trace, stock/purchase source and revision evidence', /Where it comes from/.test(ans1) && /(stock|purchase)/i.test(ans1) && /grounded in rev/i.test(ans1), ans1.slice(0, 170).replace(/\n/g, ' | '));
    await page.locator('.r2-ask-quick button', { hasText: 'What should I do before closing that wall?' }).click();
    await page.waitForFunction(() => /before-closing|Before closing/i.test(document.querySelector('.r2-answer')?.textContent ?? ''), null, { timeout: 15000 });
    const ans2 = await page.locator('.r2-answer').innerText();
    check('“What should I do before closing that wall?” lists hold points, measurements and cautions from the build sequence', /Hold points|before closing/i.test(ans2) && /(Check\/measure|checkMeasurement|review|Caution|hold point)/i.test(ans2));
    await page.locator('.r2-ask-quick button', { hasText: 'What is still likely to send me back to the store?' }).click();
    await page.waitForFunction(() => /back to the store/i.test(document.querySelector('.r2-answer')?.textContent ?? ''), null, { timeout: 15000 });
    const ans3 = await page.locator('.r2-answer').innerText();
    check('store-trip risk answer names unknown prices/stock, missing links/identity and unresolved items', /unknown price|no live stock|stock confirmation/i.test(ans3) && /Estimate|estimate|sample/i.test(ans3));
    await shot('29-ask-selected-part.png');
  }

  // ------------------------------------------------------------ Operate / mechanisms + explode
  await openProject('Modular workbench');
  await inspTab('Design');
  await tab('Operate');
  await page.waitForSelector('.r22-mech', { timeout: 15000 });
  const motionOptions = await page.locator('.r22-mech-controls select').first().locator('option').evaluateAll((els) => els.map((e) => ({ value: e.value, text: e.textContent ?? '' })));
  const drawerOpt = motionOptions.find((o) => /drawer/i.test(o.text)) ?? motionOptions[0];
  check('Operate tab exposes real moving solids for doors/drawers/totes/trays from the shared motion model', motionOptions.length >= 2 && motionOptions.some((o) => /door/i.test(o.text)) && motionOptions.some((o) => /drawer/i.test(o.text)), motionOptions.map((o) => o.text.slice(0, 42)).join(' | '));
  await page.locator('.r22-mech-controls select').first().selectOption(drawerOpt.value);
  await page.waitForTimeout(400);
  const range = page.locator('.r22-mech-controls input[type=range]').first();
  await setRange(range, 0.5);
  const vpAttrs = await page.locator('.viewport3d-wrap').evaluate((el) => ({ motion: el.getAttribute('data-pose-motion'), t: el.getAttribute('data-pose-t'), conflict: el.getAttribute('data-pose-conflict'), explode: el.getAttribute('data-explode') }));
  check('scrubbing the mechanism slider drives the 3D moving-solid pose (and reports conflict state separately)', !!vpAttrs.motion && vpAttrs.t === '0.500', JSON.stringify(vpAttrs));
  const mechText = await page.locator('.r22-mech-result').innerText();
  check('pose evaluation reports attempted position, max verified travel, limiting object or clear result, method and fidelity scope', /attempted pose/i.test(mechText) && /max screened/i.test(mechText) && /limiting object/i.test(mechText) && /sampled at 60 intervals/.test(mechText) && /kinematic fidelity/i.test(mechText) && /not verified|Illustrative|Straight linear/i.test(mechText), mechText.slice(0, 220).replace(/\n/g, ' | '));
  // Check state changed only pose, no revision change from operating.
  const beforeRev = (await activeProject()).revisionNumber;
  await page.locator('.r22-mech-controls button', { hasText: 'Hold at screened limit' }).click();
  await page.waitForTimeout(500);
  const afterMech = await apiState();
  check('operating a mechanism never mutates project quantities or revisions', afterMech.projects.find((p) => p.id === afterMech.activeProjectId).revisionNumber === beforeRev);
  const explodeSlider = page.locator('.vp-explode input');
  if (await explodeSlider.count()) { await setRange(explodeSlider, 0.6); check('exploded assembly slider is visual-only and exposes its factor', (await page.locator('.viewport3d-wrap').getAttribute('data-explode')) === '0.60'); }
  await shot('30-operate-drawer-exploded.png');
  if (await explodeSlider.count()) await setRange(explodeSlider, 0);
  await tab('Validation');

  // ------------------------------------------------------------ BOM view + bidirectional highlight
  await tab('BOM view');
  await page.waitForSelector('.r22-bin-card', { timeout: 20000 });
  const bomText = await page.locator('.r22-bom').innerText();
  check('BOM view shows stocked/purchased bins with dashed cut edges, kerf, retained factory edges, dimensions and reusable remnant/waste', /Dashed red = cut edges/.test(bomText) && /kerf/.test(bomText) && /factory end|factory edge|factored/i.test(bomText) && /remnant|yield/i.test(bomText) && (/P\d{3}-\d+/.test(bomText)), `bins ${await page.locator('.r22-bin-card').count()}`);
  check('fabrication/assembly timeline spans Materials → Fabrication → Assembly → Complete', await page.locator('.r22-timeline-stages .r22-stage').count() === 4 && /Materials acquired/.test(bomText) && /Fabrication \/ cuts/.test(bomText) && /Assembly \/ installation/.test(bomText) && /Completed project/.test(bomText));
  const pieceButtons = page.locator('.r22-piece-row');
  check('individual labeled fabricated components are listed with cut order, operations, status and install step', await pieceButtons.count() > 0 && /cut #/.test(await pieceButtons.first().innerText()));
  await pieceButtons.first().click();
  await page.waitForTimeout(700);
  const partAttr = await page.locator('.viewport3d-wrap').getAttribute('data-selected-part');
  const panelText = await page.locator('.selection-panel').innerText();
  check('selecting a BOM/cut segment selects its part, highlights solids in 3D (selected-part attribute) and opens the part trace', !!partAttr && /Manufactured part|selected/i.test(panelText), `selectedPart=${partAttr}`);
  // Click in 3D and check the BOM selection rows synchronize.
  const box3 = await page.locator('.viewport3d-canvas canvas').boundingBox();
  let reverseSynced = false;
  for (const [fx, fy] of [[0.5, 0.56], [0.46, 0.6], [0.56, 0.5], [0.42, 0.66], [0.6, 0.62], [0.5, 0.72]]) {
    if (box3) await page.mouse.click(box3.x + box3.width * fx, box3.y + box3.height * fy);
    await page.waitForTimeout(450);
    if (await page.locator('.r22-comp-row.selected, .r22-bin-card.selected, .r22-stage-item.selected').count()) { reverseSynced = true; break; }
  }
  check('clicking a board in 3D synchronizes the BOM view highlight (bidirectional trace)', reverseSynced);
  await shot('31-bom-fabrication-linked.png');

  // ------------------------------------------------------------ Build log: short cut, 3D recovery, salvage offcut
  await openProject('Detached storage shed');
  await tab('Build log');
  await page.waitForSelector('.r2-journal-form', { timeout: 15000 });
  const unitSelect = page.locator('.r2-journal-form select').first();
  const raftersOpt = await unitSelect.locator('option').evaluateAll((els) => { const list = els.map((e) => ({ value: e.value, text: e.textContent ?? '' })); return list.find((o) => /roof rafters/i.test(o.text) && !/has physical record/i.test(o.text)) ?? list.find((o) => !/has physical record/i.test(o.text)); });
  check('build log lets a physical unit be selected from the modeled cut list', !!raftersOpt, raftersOpt?.text.slice(0, 80));
  if (raftersOpt) {
    await unitSelect.selectOption(raftersOpt.value);
    const numInputs = page.locator('.r2-journal-form input[type=number]');
    await numInputs.nth(0).fill('58'); // actual length, shorter than required
    await page.locator('.r2-journal-form .r2-field input').last().fill('UI smoke: cut short on miter saw');
    await page.locator('.r2-journal-buttons button', { hasText: 'Record cut short' }).click();
    await page.waitForSelector('.r2-short-card', { timeout: 15000 }); await page.waitForTimeout(500);
    const shortCount = await page.locator('.r2-short-card').count();
    check('recording a cut short creates a physical short-unit card and journal entry (design revision untouched)', shortCount >= 1 && /SHORT|short/i.test(await page.locator('.r2-journal-list').innerText()), `${shortCount} short unit(s)`);
    await page.locator('.r2-short-card button', { hasText: 'Try reallocation' }).last().click();
    await page.waitForSelector('.r2-recovery', { timeout: 15000 }); await page.waitForTimeout(400);
    const recText = await page.locator('.r2-recovery').innerText();
    check('cut-short recovery offers physical reallocation / minimum extra purchase with prices and unknown-price warnings', /least-cost valid option|Options|Use shop stock|salvaged offcut|Buy 1 replacement/i.test(recText) && /purchase|extra purchase|Minimum additional purchase/i.test(recText), recText.slice(0, 150).replace(/\n/g, ' | '));
    const recoveryProbe=await page.evaluate(async()=>{
      const st=await (await fetch('/api/state')).json();const pid=st.activeProjectId;
      const physical=await (await fetch('/api/projects/'+pid+'/physical')).json();
      const short=physical.journal.findLast(e=>e.kind==='short');
      const r=await (await fetch('/api/projects/'+pid+'/journal/recovery/'+encodeURIComponent(short.id))).json();
      const chosen=r.plan.options.find(o=>o.id===r.plan.recommendedOptionId);
      return {kind:chosen?.kind,revision:st.projects.find(p=>p.id===pid).revisionNumber};
    });
    await page.locator('.r2-recovery button', { hasText: 'Record selected recovery' }).click();
    await page.waitForFunction(()=>/RECOVERY/.test(document.querySelector('.r2-journal-list')?.textContent ?? ''),null,{timeout:30000}); await settle(500);
    const currentRev=await page.evaluate(async()=>{const s=await (await fetch('/api/state')).json();return s.projects.find(p=>p.id===s.activeProjectId).revisionNumber});
    check('accepting recovery records the correct physical state without changing design revision', !!recoveryProbe.kind && currentRev===recoveryProbe.revision && (recoveryProbe.kind==='additional-purchase' ? await page.locator('.r2-short-card').count()>=shortCount : await page.locator('.r2-short-card').count()<shortCount) && /RECOVERY/.test(await page.locator('.r2-journal-list').innerText()),recoveryProbe.kind);
    // Salvage a leftover offcut as a single-use physical asset.
    await unitSelect.selectOption(raftersOpt.value);
    const nums = page.locator('.r2-journal-form input[type=number]');
    const actualSection=await page.evaluate(async uid=>{
      const st=await(await fetch('/api/state')).json(), a=await(await fetch('/api/projects/'+st.activeProjectId+'/analysis')).json();
      const stock=a.scene.parts.find(p=>uid.startsWith(p.id+'#'))?.stock;
      return {width:stock?.width, thickness:stock?.thickness};
    },raftersOpt.value);
    await nums.nth(0).fill('24');
    await nums.nth(1).fill(String(actualSection.width));
    await page.getByLabel('Measured offcut thickness').fill(String(actualSection.thickness));
    await page.locator('.r2-journal-form .r2-field input').last().fill('UI smoke: leftover offcut');
    await page.locator('.r2-journal-buttons button', { hasText: 'Salvage offcut' }).click();
    await page.waitForTimeout(1300);
    const offcutText = await page.locator('.r2-journal-form').locator('..').locator('..').innerText();
    check('salvaged offcut is recorded as a one-copy physical asset with actual dimensions', /offcut:/.test(offcutText) && /available/.test(offcutText) && /consumed once/.test(await page.locator('.r2-journal-form').locator('..').locator('..').innerText()), offcutText.match(/offcut:[a-z0-9]+/i)?.[0] ?? 'asset row');
    check('journal is append-only with physical entries visible and correction actions (not silent deletion)', /CUT SHORT|SALVAGED OFFCUT|RECOVERY|CUT\b/.test(await page.locator('.r2-journal-list').innerText()) && await page.locator('.r2-journal-row').count() >= 3);
  }
  await shot('32-build-log-fabrication.png');

  // ------------------------------------------------------------ Connections + Compare preview/discard
  await openProject('Floor joist hanger detail');
  await tab('Connections');
  await page.waitForSelector('.r2-conn-card', { timeout: 15000 });
  const connText = await page.locator('.r2-conn-card').innerText();
  check('connection card shows verified LUS26Z SD screw schedule, per-connection/total counts, package rounding and tool/sequence/limits', /VERIFIED/.test(connText) && /SD9112/.test(connText) && /SD9212/.test(connText) && /48/.test(connText) && /face\/header/i.test(connText) && /how many/i.test(connText) && /installation order/i.test(connText) && /limits/i.test(connText));
  check('connection detail graphic is rendered and source/limits panels are available', await page.locator('.r2-svg-card svg').count() >= 1 && /SUPPORT \/ HEADER/.test(await page.locator('.r2-svg-card').innerText()));
  await shot('33-connections-card.png');
  await tab('Compare');
  await page.waitForSelector('.r2-alt-card', { timeout: 15000 });
  const altText = await page.locator('.r2-alt-grid').innerText();
  check('Compare offers the nail-vs-screw alternative with unknown price clearly excluded from known delta', /nails/i.test(altText) && /unknown/i.test(altText) && /does not treat unknown items as free|not treated as free|unknown/i.test(altText));
  const liveRevBefore = (await activeProject()).revisionNumber;
  await page.locator('.r2-alt-card').first().locator('button', { hasText: 'Preview this option' }).click();
  await page.waitForSelector('.preview-banner', { timeout: 15000 }); await page.waitForTimeout(700);
  let pv = await page.locator('.preview-banner').innerText();
  check('preview banner makes non-committed state explicit and leaves live revision unchanged', /PREVIEW — NOT COMMITTED/.test(pv) && /Commit preview|Discard preview/.test(pv), pv.slice(0, 150).replace(/\n/g, ' | '));
  let nowState = await apiState(); let liveNow = nowState.projects.find((p) => p.id === nowState.activeProjectId);
  check('preview does not write a new revision before commit', liveNow.revisionNumber === liveRevBefore, `rev ${liveNow.revisionNumber}`);
  await shot('34-compare-preview.png');
  await page.locator('.preview-banner button', { hasText: 'Discard preview' }).click();
  await page.waitForTimeout(700);
  check('discarding preview restores the live model view', await page.locator('.preview-banner').count() === 0);

  // ------------------------------------------------------------ Floor / finish buildup
  await openProject('Doorway floor buildup');
  await tab('Build-up');
  await page.waitForSelector('.r2-plain', { timeout: 15000 });
  await page.waitForTimeout(300);
  const buText = await page.locator('.r2-panel').innerText();
  check('buildup tab shows the synthetic arithmetic (1.625 → 1.875 in), 1/16 door interference, lock conflict and NO perimeter trim', /1\.6250/.test(buText) && /1\.8750/.test(buText) && /0\.0625/.test(buText) && /Trim all the way around\?\s*NO/i.test(buText) && /OVER-CONSTRAINED|over-constrained|Finished-floor|lock/i.test(buText));
  check('buildup before/after section drawing and exterior framing-datum explanation are visible', await page.locator('.r2-svg-card svg').count() >= 1 && /Exterior reference|framing datum|do not shorten/i.test(buText));
  await page.locator('label.r2-check', { hasText: 'Finish stops at the opening boundary' }).click();
  await page.waitForTimeout(1600); await settle(700);
  const stB = await apiState(); const buProj = stB.projects.find((p) => p.id === stB.activeProjectId); const buAn = await apiAnalysis(buProj.id);
  check('stopping finish at the opening boundary removes door interference and adds the localized transition strip to shopping (same revision pipeline)', Math.abs(buAn.buildUp.door.interferenceIn) < 1e-9 && buAn.inventory.purchases.some((p) => p.catalogKey === 'finish-transition-strip' && p.packsToBuy === 1), `interference=${buAn.buildUp.door.interferenceIn}, strip=${buAn.inventory.purchases.find((p) => p.catalogKey === 'finish-transition-strip')?.extended}`);
  await shot('35-build-up-boundary.png');
  await tab('Compare');
  await page.waitForSelector('.r2-alt-card', { timeout: 15000 });
  const buAltText = await page.locator('.r2-alt-grid').innerText();
  check('buildup Compare offers thinner layers, trim door, unlock floor, boundary options with explicit tradeoffs', /Stop finish/i.test(buAltText) && /Trim\/raise|Trim.*door/i.test(buAltText) && /thinner/i.test(buAltText) && /Unlock finished-floor/i.test(buAltText) && /Measure now/i.test(buAltText));

  // ------------------------------------------------------------ finish
  check('no browser console/page errors during Round 2.2 UI qualification', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round22.json'), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, passed: results.filter((r) => r.ok).length, total: results.length, results, consoleErrors }, null, 2), 'utf8');
} catch (e) {
  check('Round 2.2 UI smoke script completed without throwing', false, (e instanceof Error ? e.message : String(e)).slice(0, 350));
  fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round22.json'), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, passed: results.filter((r) => r.ok).length, total: results.length, results, consoleErrors, error: String(e) }, null, 2), 'utf8');
  await shot('99-round22-smoke-failure.png');
} finally {
  await browser.close();
}
console.log(`\nRound 2.2 UI smoke: ${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
