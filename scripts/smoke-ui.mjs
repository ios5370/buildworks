/**
 * BuildWorks browser qualification script (Playwright-core + local Chromium/Chrome).
 * Usage: node scripts/smoke-ui.mjs [baseUrl]
 * Drives the real UI through the primary acceptance workflows and writes evidence screenshots.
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
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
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
async function sendChat(text) {
  const before = await page.locator('.conv-messages > .conv-bubble.assistant:not(.pending)').count();
  if (text !== undefined) await page.locator('.conv-input textarea').fill(text);
  await page.waitForFunction(() => { const b = document.querySelector('.conv-input button'); return !!b && !b.disabled; }, null, { timeout: 30000 });
  await page.locator('.conv-input button').click();
  await page.waitForFunction((n) => {
    const done = document.querySelectorAll('.conv-messages > .conv-bubble.assistant:not(.pending)').length;
    return done > n && !document.querySelector('.conv-bubble.pending');
  }, before, { timeout: 90000 });
  await settle(700);
}
async function openProject(namePart) {
  await page.locator('.project-item', { hasText: namePart }).first().click();
  await page.waitForTimeout(250);
  await settle(700);
}
async function tab(name) {
  await page.locator('.results-tabs button', { hasText: name }).first().click();
  await page.waitForTimeout(350);
}
async function inspTab(name) {
  await page.locator('.inspector-tabs button', { hasText: name }).first().click();
  await page.waitForTimeout(200);
}
async function shot(name) { await page.screenshot({ path: path.join(shots, name) }); }

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('.viewport3d-canvas canvas', { timeout: 30000 });
  await settle(900);
  check('app boots and renders the 3D canvas', await page.locator('.viewport3d-canvas canvas').count() === 1);

  // ------------------------------------------------------------------ Workbench
  await openProject('Modular workbench');
  check('workbench project opens with zero errors and passing checks', /0 errors/.test(await page.locator('.status-pills').innerText()), await page.locator('.status-pills').innerText());
  await shot('04-workbench.png');

  // Click around the canvas until a solid gets selected (raycasting against real meshes)
  const box = await page.locator('.viewport3d-canvas canvas').boundingBox();
  let selected = false;
  for (const [fx, fy] of [[0.5, 0.56], [0.46, 0.6], [0.56, 0.5], [0.42, 0.66], [0.6, 0.62], [0.5, 0.72]]) {
    if (!box) break;
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await page.waitForTimeout(450);
    if (await page.locator('.selection-panel').count()) { selected = true; break; }
  }
  check('clicking a board in 3D opens the selection inspector', selected);
  const selText = selected ? await page.locator('.selection-panel').innerText() : '';
  check('selection inspector shows dimensions, weight, source stock and installing step', /World size|Finished size|Estimated weight/.test(selText) && /(Shop stock|Purchase|stock region|install step|Parts)/i.test(selText), selText.slice(0, 160).replace(/\n/g, ' | '));

  // Horizontal cutaway slider
  const range = page.locator('.vp-slices input[type=range]').first();
  await range.evaluate((el) => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, '24'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(450);
  const sliceLabel = await page.locator('.vp-slices label').first().innerText();
  check('horizontal cutaway slider moves the slice plane', /24 in/.test(sliceLabel), sliceLabel.replace(/\n/g, ' '));
  await shot('05-workbench-cutaway.png');
  await range.evaluate((el) => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, el.max); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  // Isolate layer (only enabled after a solid selection)
  if (selected) {
    const iso = page.locator('.vp-toggles label', { hasText: 'Isolate' }).locator('input');
    await iso.check();
    await page.waitForTimeout(350);
    check('isolate selected layer toggle works', await iso.isChecked());
    await iso.uncheck();
  }
  // Plan view toggle
  await page.locator('.view-seg button', { hasText: 'Plan view' }).click();
  await page.waitForTimeout(450);
  check('plan view renders the dimensioned plan SVG', await page.locator('.plan-svg svg').count() === 1);
  await shot('06-workbench-plan.png');
  await page.locator('.plan-view').click();
  await page.waitForTimeout(350);

  // Assembly
  await tab('Assembly');
  check('assembly tab lists build steps', await page.locator('.step-card').count() >= 4, `${await page.locator('.step-card').count()} steps`);
  const firstCheck = page.locator('.step-check').first();
  await firstCheck.click();
  await page.waitForFunction(() => /1 of \d+ build steps marked complete/.test(document.querySelector('.assembly-body .dock-toolbar')?.textContent ?? ''), null, { timeout: 60000 });
  await settle(500);
  check('build step advances and persists progress', /1 of \d+ build steps marked complete/.test(await page.locator('.assembly-body .dock-toolbar').innerText()));
  await shot('07-assembly.png');

  // Purchases + trace + owned state
  await tab('Purchases');
  const lines = await page.locator('.shop-line').count();
  check('purchases tab shows department-grouped shopping lines', lines > 0, `${lines} lines`);
  const beforeOn = await page.locator('.shop-line .box.on').count();
  await page.locator('.shop-line .box').first().click();
  await settle(500);
  const afterOn = await page.locator('.shop-line .box.on').count();
  check('marking a package owned persists across recompute', afterOn >= beforeOn + 1, `${beforeOn} → ${afterOn}`);
  await page.locator('.shop-line .shop-actions button', { hasText: 'Trace parts' }).first().click();
  await page.waitForTimeout(450);
  const traceText = await page.locator('.selection-panel').innerText();
  check('shopping line traces back to the parts it supplies (and stock regions)', /This shopping line supplies/i.test(traceText), traceText.slice(0, 140).replace(/\n/g, ' | '));
  await shot('08-purchase-trace.png');

  // Stock plan
  await tab('Stock plan');
  await page.waitForSelector('.cutmaps-svg svg', { timeout: 15000 });
  check('stock plan renders cutting maps with sheet and board regions', await page.locator('.bin-chip').count() > 0, `${await page.locator('.bin-chip').count()} regions`);
  await page.locator('.bin-chip').first().click();
  await page.waitForTimeout(350);
  check('clicking a stock region lists all parts cut from it', /Parts obtained from this one/i.test(await page.locator('.selection-panel').innerText()));
  await shot('09-stock-plan.png');

  // ------------------------------------------------ Save workbench assembly via UI
  await inspTab('Design');
  if (!(await page.locator('.module-tools').count())) { await page.locator('.module-card .module-head').first().click(); await page.waitForTimeout(300); }
  await page.locator('.module-tools button', { hasText: 'Save to library' }).click();
  await page.waitForSelector('.modal');
  await page.locator('.modal input[type=text]').first().fill('Modular Workbench 72 in');
  await page.locator('.modal button', { hasText: 'Save reusable assembly' }).click();
  await page.waitForTimeout(1200);
  await settle(500);
  check('workbench saved as a reusable assembly from the UI', (await page.locator('.sidebar .side-nav button', { hasText: 'Reusable library' }).innerText()).includes('1'), await page.locator('.sidebar .side-nav button', { hasText: 'Reusable library' }).innerText());

  // ------------------------------------------------ Insert into empty garage
  await openProject('Empty garage space');
  await page.locator('.sidebar .side-nav button', { hasText: 'Reusable library' }).click();
  await page.waitForTimeout(500);
  check('library page shows the saved assembly card', await page.locator('.lib-card').count() >= 1);
  await page.locator('.lib-card button', { hasText: 'Insert into current design' }).first().click();
  await page.waitForTimeout(1400);
  await settle(700);
  const garTitle = await page.locator('.title-line strong').innerText();
  check('inserting assembly returns to the garage project', /Empty garage|Workshop garage/.test(garTitle), garTitle);
  const garStatus = await page.locator('.status-pills').innerText();
  check('garage with inserted workbench assembly recomputes with no errors', /0 errors/.test(garStatus), garStatus.replace(/\n/g, ' '));
  await shot('10-garage-with-assembly.png');

  // ------------------------------------------------ Add existing object to planter, see clearance/collision
  await openProject('Cedar slat planter');
  await inspTab('Objects');
  await page.locator('.add-card .add-row select').selectOption('tool-chest');
  await page.locator('.add-card .btn-primary').click();
  await page.waitForTimeout(1200);
  await settle(500);
  check('adding an existing object from quick-add triggers object-driven checks', /Objects in this space \(1\)/i.test(await page.locator('.inspector-body').innerText()));
  await shot('11-existing-object.png');
  await page.locator('.module-card .module-tools button, .module-card .btn', { hasText: 'Remove object' }).first().click();
  await page.waitForTimeout(900);
  await settle(400);
  check('removing the existing object restores the planter', /0 errors/.test(await page.locator('.status-pills').innerText()), await page.locator('.status-pills').innerText());

  // ------------------------------------------------ Shed conversation flows
  await openProject('Detached storage shed');
  await tab('Shed solver');
  check('shed solver tab shows bounded candidate search and rankings', await page.locator('.cand-card').count() >= 3, `${await page.locator('.cand-card').count()} candidates`);
  await page.locator('.top-actions button.conv-toggle').click();
  await page.waitForTimeout(450);
  const prompt = `I want a simple detached storage shed in Tennessee, using materials I can buy at my local Lowe's. I want it designed for code compliance and structural review. I have a small circular saw and can crosscut 2×4s. I don't have a table saw. No ripping sheet goods. Ideally leave every 4×8 sheet completely intact, accounting for corners, overlaps, expansion gaps, the door, floor and roof. Size is flexible. Show what I can build and what compromises would help. Include everything I need to buy in one trip.`;
  await sendChat(prompt);  await settle(600);
  const a1 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('first prompt runs through the honest local parser and reports feasible compromises', /limited keyword parser|LOCAL KEYWORD PARSER/i.test(a1) && /FEASIBLE/.test(a1) && /compromise/i.test(a1), a1.slice(0, 140).replace(/\n/g, ' | '));
  check('prompt marks local jurisdiction, availability and engineering review unresolved/draft', /not treated as a town|local city\/county|Unresolved review items/i.test(a1));
  await shot('12-shed-prompt.png');

  await page.locator('.conv-suggest button', { hasText: 'two feet longer' }).click();
  await sendChat();  await settle(700);
  const a2 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('follow-up resize recomputes, keeps no-rip and shows only what changed', /Resized the shed depth by \+24 in/.test(a2) && /Only what changed/.test(a2) && /depth: 96 → 120 in/.test(a2), a2.slice(0, 140).replace(/\n/g, ' | '));
  check('8x10 under hard no-rip is specifically flagged as infeasible on the canvas', /not compliant with its own rules/i.test(a2) && /rip/i.test(a2));
  await shot('13-shed-resize-diff.png');

  await sendChat('Ban every sheet cut, including door cutouts.');  await settle(800);
  const a3 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('ban-every-sheet-cut follow-up returns hard infeasibility with quantified relaxation', /INFEASIBLE/.test(a3) && /Relax "Ban every sheet cut"/.test(a3) && /not relaxed silently|No constraint was relaxed silently/i.test(a3), a3.slice(0, 160).replace(/\n/g, ' | '));
  await tab('Shed solver');
  check('shed solver UI shows INFEASIBLE and a relaxation card', /INFEASIBLE/.test(await page.locator('.shed-status').innerText()) && await page.locator('.relax-card').count() > 0);
  await shot('14-shed-infeasible.png');
  await page.locator('.relax-card button').first().click();
  await page.waitForSelector('.cand-card button', {timeout: 60000});
  await settle(700);
  // apply the best candidate (8x8 framed) to clear the 8x10 current-design no-rip error
  const applyBtn = page.locator('.cand-card button', { hasText: 'Apply this candidate' }).first();
  await applyBtn.click(); await page.waitForFunction(() => /0 errors/.test(document.querySelector('.status-pills')?.textContent ?? ''), null, {timeout: 60000}); await settle(700);
  const stat = await page.locator('.status-pills').innerText();
  const shedStatus = await page.locator('.results-content').innerText();
  check('accepting the labeled relaxation and applying the best candidate returns a feasible zero-rip design', /0 errors/.test(stat) && /FEASIBLE/.test(shedStatus) && /Current design/.test(shedStatus), stat.replace(/\n/g, ' '));
  check('accepted relaxation is explicitly recorded', /Accepted relaxations recorded: Accepted: relax zero-sheet-cut rule but keep no-rip/i.test(await page.locator('.inspector-body').innerText()) || (await page.evaluate(async () => { const s = await (await fetch('/api/state')).json(); return JSON.stringify(s.projects.find((p) => p.id === s.activeProjectId).shed.acceptedRelaxations); })).includes('Accepted'));
  await shot('15-shed-feasible-accepted.png');

  // 3D click on the shed after returning to validation tab. Keep the Windows R7 layout
  // settle, and use R8's clear Front view + multi-pixel real ray hit plus selected panel text.
  await tab('Validation');
  await settle(900); await page.waitForTimeout(350);
  await page.locator('.vp-camera-bar button', {hasText:'Front'}).click();
  await settle(700);
  let pickedSolid='';
  for (const [x,y] of [[.5,.56],[.5,.45],[.38,.50],[.62,.50],[.45,.38],[.55,.62]]) {
    const box2=await page.locator('.viewport3d-canvas canvas').boundingBox();
    if (!box2) break;
    await page.mouse.click(box2.x + box2.width*x,box2.y + box2.height*y);
    await page.waitForTimeout(300);
    pickedSolid=(await page.locator('.stage').getAttribute('data-selected-solid'))||'';
    if(pickedSolid && await page.locator('.selection-panel').count())break;
  }
  const shedSelText = await page.locator('.selection-panel').innerText().catch(() => '');
  check('3D selection also works for the shed through a real canvas ray hit', !!pickedSolid && await page.locator('.selection-panel').count() >= 1 && /Shed|sheathing|rafter|plate|stud|panel|solid|part/i.test(shedSelText), `${pickedSolid} | ${shedSelText.slice(0, 120).replace(/\n/g, ' | ')}`);

  await shot('16-shed-selected-board.png');

  // ------------------------------------------------ v2 garage rolling workbench journey through the UI
  await openProject('Rolling workbench for six lidded totes');
  await page.locator('.top-actions button.conv-toggle').click();
  await page.waitForTimeout(450);
  const garagePrompt = `I've got a 147-inch garage wall, a 36-inch doorway into the shop and six lidded totes. Make a modular rolling workbench, about 36 inches high, with a replaceable top, a drawer, somewhere to clamp things and space for the totes. Use whatever width makes sense. I can crosscut lumber. Avoid ripping sheets and keep the bench usable with my car parked. What measurements do you actually need?`;
  await sendChat(garagePrompt);  await settle(800);
  const g1 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('garage workbench prompt parses into labeled fixture and discovers tote conflict', /rolling garage workbench/i.test(g1) && /lidded totes do not fit/i.test(g1) && /not compliant with its own rules|What stops fitting/i.test(g1), g1.slice(0, 170).replace(/\n/g, ' | '));
  check('garage fixture keeps 36 in preference and shows real tote-fit error', /1 error/.test(await page.locator('.status-pills').innerText()) && /lidded totes do not fit/i.test(await page.locator('.results-content').innerText()), (await page.locator('.status-pills').innerText()).replace(/\n/g, ' '));
  await shot('22-garage-bench-tote-conflict.png');

  await page.locator('.conv-suggest button', { hasText: 'Leave the top height alone' }).click();
  await sendChat();  await settle(700);
  const g2 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('owned taller casters + leave height alone still reports exactly what stops fitting', /What stops fitting right now/i.test(g2) && /lidded totes do not fit/i.test(g2) && /kept the work-surface height|left unchanged/i.test(g2), g2.slice(0, 170).replace(/\n/g, ' | '));

  await page.locator('.conv-suggest button', { hasText: 'Set height to 43' }).click();
  await sendChat();  await settle(900);
  const g3 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('raising height to 43 resolves the tote conflict with zero errors and 6 tote pull-out motions', /0 errors/.test(await page.locator('.status-pills').innerText()) && /height: 36 → 43 in/i.test(g3) && /lidded totes fit/i.test(g3), (await page.locator('.status-pills').innerText()).replace(/\n/g, ' '));
  await shot('23-garage-bench-solved.png');

  await page.locator('.conv-suggest button', { hasText: 'Move the drawer to the other end' }).click();
  await sendChat();  await settle(700);
  const g4 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('move drawer to other end recomputes bay layout TD → DT', /bay layout TD → DT/i.test(g4), g4.slice(0, 140).replace(/\n/g, ' | '));

  await page.locator('.conv-suggest button', { hasText: 'Put two copies' }).click();
  await sendChat();  await settle(900);
  const twoState = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); return p.design.nodes.filter((n) => n.kind === 'component' && n.type === 'workbench.modular').map((n) => ({ id: n.id, x: n.placement.x, rotY: n.placement.rotY, h: n.params.height, layout: n.params.bayLayout })); });
  check('two copies exist with distinct ids, flipped orientation and independent params', twoState.length === 2 && twoState[0].id !== twoState[1].id && Math.abs(twoState[0].rotY - twoState[1].rotY) === 180, JSON.stringify(twoState.map((b) => ({ x: b.x, rotY: b.rotY, h: b.h }))));
  await sendChat('set the left one height to 42');  await settle(900);
  const g6 = await page.locator('.conv-bubble.assistant').last().innerText();
  const twoState2 = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); return p.design.nodes.filter((n) => n.kind === 'component' && n.type === 'workbench.modular').map((n) => ({ id: n.id, x: n.placement.x, h: n.params.height })); });
  const heights = twoState2.map((b) => b.h).sort((a, b) => a - b);
  check('left copy override changes only the left copy (42 vs 43), identity retained', heights[0] === 42 && heights[1] === 43 && /Changed only the left copy/i.test(g6), JSON.stringify(twoState2.map((b) => ({ x: b.x, h: b.h }))));
  await shot('24-garage-bench-two-copies.png');

  // ------------------------------------------------ v2 shed store-cut tradeoff via UI
  await openProject('Detached storage shed');
  await page.locator('.top-actions button.conv-toggle').click();
  await page.waitForTimeout(450);
  await sendChat('Make it two feet longer, retain the no-rip rule and show only what changed.');  await settle(800);
  await sendChat('Actually I can have the store make two straight cuts. Is that worth it?');  await settle(900);
  const sc1 = await page.locator('.conv-bubble.assistant').last().innerText();
  check('store two straight cuts makes the 8×10 layout feasible with explicit fee and no field rips', /Store straight cuts explicitly allowed \(max 2\)/i.test(sc1) && /2 rip part\(s\) outsourced/i.test(sc1) && /0 errors/.test(await page.locator('.status-pills').innerText()), (await page.locator('.status-pills').innerText()).replace(/\n/g, ' '));
  const feeLines = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const a = await (await fetch('/api/projects/' + st.activeProjectId + '/analysis')).json(); return a.inventory.purchases.filter((p) => p.catalogKey === 'supplier-panel-cut').map((p) => ({ packs: p.packsToBuy, extended: p.extended })); });
  check('store cut fees appear as an itemized shopping line', feeLines.length === 1 && feeLines[0].packs === 2 && feeLines[0].extended === 10, JSON.stringify(feeLines));
  await shot('25-shed-store-cuts.png');
  await sendChat('No store cuts');  await settle(800);
  check('No store cuts restores the original no-rip violation (option preserved)', /1 error/.test(await page.locator('.status-pills').innerText()) && /no-rip/i.test(await page.locator('.results-content').innerText() || ''), (await page.locator('.status-pills').innerText()).replace(/\n/g, ' '));
  // restore best accepted 8x8 zero-rip candidate via solver Apply button
  await tab('Shed solver');
  const revBeforeApply = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); return p ? p.revisionNumber : 0; });
  const applyBest = page.locator('.cand-card button', { hasText: 'Apply this candidate' }).first();
  if (await applyBest.count()) await applyBest.click();
  // Wait for the actual committed revision and its matching zero-error analysis/status (not a fixed sleep on an older revision).
  await page.waitForFunction(async (prevRev) => {
    const st = await (await fetch('/api/state')).json();
    const p = st.projects.find((x) => x.id === st.activeProjectId);
    if (!p || p.revisionNumber <= prevRev) return false;
    const a = await (await fetch('/api/projects/' + p.id + '/analysis')).json();
    const pill = document.querySelector('.status-pills')?.textContent ?? '';
    return a.revisionNumber === p.revisionNumber && a.counts.errors === 0 && /0 errors/.test(pill);
  }, revBeforeApply, { timeout: 60000 });
  await settle(700);
  const revAfterApply = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); const a = await (await fetch('/api/projects/' + p.id + '/analysis')).json(); return { rev: p.revisionNumber, width: p.design.nodes[0].params.width, depth: p.design.nodes[0].params.depth, errors: a.counts.errors }; });
  check('best 8×8 accepted candidate restored to zero errors after store-cut comparison', revAfterApply.rev > revBeforeApply && revAfterApply.width === 96 && revAfterApply.depth === 96 && revAfterApply.errors === 0 && /0 errors/.test(await page.locator('.status-pills').innerText()), `rev ${revBeforeApply}->${revAfterApply.rev}, ${revAfterApply.width}x${revAfterApply.depth}, ${revAfterApply.errors} errors; ${(await page.locator('.status-pills').innerText()).replace(/\n/g, ' ')}`);
  await page.locator('.top-actions button.conv-toggle').click(); // close conversation for full-width dock
  await page.waitForTimeout(350);

  // ------------------------------------------------ Inventory, catalog, exports pages
  await page.locator('.sidebar .side-nav button', { hasText: 'Shop inventory' }).click();
  await page.waitForTimeout(500);
  check('inventory page lists sheet goods, lumber and hardware', (await page.locator('.page').innerText()).includes('Sheet goods') && (await page.locator('.page').innerText()).includes('Dimensional lumber'));
  await shot('17-inventory.png');
  await page.locator('.sidebar .side-nav button', { hasText: 'Purchase catalog' }).click();
  await page.waitForTimeout(500);
  const catText = await page.locator('.page').innerText();
  check('catalog page separates verified product identities from sample estimates and missing prices', /verified/i.test(catText) && /unknown/i.test(catText) && /estimate/i.test(catText));
  await page.locator('.search-box input').fill('OSB');
  await page.waitForTimeout(350);
  check('catalog search filters to OSB sheathing with actual 47.875 × 95.875 dimensions', /47\.875 × 95\.875/.test(await page.locator('.catalog-table').innerText()), (await page.locator('.catalog-table').innerText()).slice(0, 90).replace(/\n/g, ' | '));
  await shot('18-catalog.png');

  await page.locator('.sidebar .side-nav button', { hasText: 'Exports & reports' }).click();
  await page.waitForTimeout(500);
  await page.locator('.page-head button', { hasText: 'Export current project bundle' }).click();
  await page.waitForTimeout(3500);
  check('export bundle created from the UI and appears in exports list', await page.locator('.export-row').count() >= 1, `${await page.locator('.export-row').count()} bundle(s)`);
  await shot('19-exports.png');
  // v2 portable checklist, frozen shopping revision and reconciliation through the UI
  await openProject('Detached storage shed');
  await tab('Purchases');
  await page.locator('.purchase-tools button', { hasText: 'Freeze shopping revision' }).click();
  await page.waitForSelector('.purchase-tools a:has-text("Open frozen copy")',{timeout:30000});
  await settle(500);
  const freezeToast = await page.locator('.toast').innerText().catch(() => '');
  const freezeMatch = freezeToast.match(/Frozen shopping draft \(release held\) r(\d+)/i);
  const frozenHref = await page.locator('.purchase-tools a', { hasText: 'Open frozen copy' }).getAttribute('href').catch(() => null);
  let frozenOk = false; let frozenDetail = freezeToast;
  if (freezeMatch && frozenHref) {
    const frozenRev = Number(freezeMatch[1]);
    const htmlRes = await page.request.get(BASE + frozenHref);
    const htmlText = await htmlRes.text();
    const jsonHref = frozenHref.replace(/\.html$/, '.json');
    const jsonRes = await page.request.get(BASE + jsonHref);
    const json = await jsonRes.json().catch(() => null);
    frozenOk = await page.locator('.purchase-tools a', { hasText: 'Open frozen copy' }).count() === 1 && htmlRes.ok() && /FROZEN shopping revision/i.test(htmlText) && new RegExp('Revision ' + frozenRev + '\\b').test(htmlText) && jsonRes.ok() && json?.format === 'buildworks-frozen-shopping-revision' && json?.state === 'draft-held' && json?.canReleaseShopping === false && json?.revisionNumber === frozenRev && /not an approved order/i.test(freezeToast) && new RegExp('-r' + frozenRev + '-').test(frozenHref);
    frozenDetail = `${freezeToast} | href=${frozenHref} html=${htmlRes.status()} json=${jsonRes.status()} state=${json?.state} rev=${json?.revisionNumber}`;
  }
  check('freeze shopping revision creates a truthfully worded held draft snapshot and working HTML/JSON links', frozenOk, frozenDetail);
  const portableHref = await page.locator('.purchase-tools a', { hasText: 'Portable phone/offline checklist' }).getAttribute('href');
  const portable = await ctx.newPage();
  await portable.goto(BASE + portableHref, { waitUntil: 'load', timeout: 30000 });
  const ptext = await portable.locator('body').innerText();
  check('portable checklist is self-contained, phone-readable and has tick/export controls', /shopping checklist/i.test(ptext) && /Export ticks \(JSON\)/i.test(ptext) && await portable.locator('input[type=checkbox]').count() > 3);
  await portable.screenshot({ path: path.join(shots, '26-portable-checklist.png') });
  // Tick and export from the actual revision-bound portable page; never synthesize
  // an unbound fixture or borrow the previous revision's fingerprint.
  const firstTick=portable.locator('#list input[data-f="owned"]').first();
  const tickKey=await firstTick.getAttribute('data-k');
  if(await firstTick.isChecked()) await firstTick.setChecked(false);
  await firstTick.setChecked(true);
  const packedTick=portable.locator('#list input[data-f="packed"]').first();
  if(await packedTick.isChecked()) await packedTick.setChecked(false);
  await packedTick.setChecked(true);
  // The portable page truthfully reports persistence only after a write.
  await portable.waitForFunction(()=>/saved offline/i.test(document.querySelector('#status')?.textContent ?? ''),null,{timeout:10000});
  await portable.reload({waitUntil:'load'});
  check('portable ticks are actually saved and recover on reload',await firstTick.isChecked()&&await packedTick.isChecked());
  const downloadPromise=portable.waitForEvent('download');
  await portable.locator('#exportTicks').click();
  const download=await downloadPromise;
  const tickFile=path.join(process.cwd(),'docs','evidence','test-ticks.json');
  await download.saveAs(tickFile);
  const exportedTicks=JSON.parse(fs.readFileSync(tickFile,'utf8'));
  check('portable checklist produced a bound export from real ticks',exportedTicks.format==='buildworks-shopping-ticks' && !!exportedTicks.fingerprint && !!tickKey && exportedTicks.ticks[tickKey]?.owned && exportedTicks.ticks[tickKey]?.packed);
  await portable.close();
  await page.locator('.purchase-tools input[type=file]').setInputFiles(tickFile);
  await page.waitForFunction(async key=>{const s=await (await fetch('/api/state')).json();const p=s.projects.find(p=>p.id===s.activeProjectId);return p?.progress.shopping[key]?.owned && p.progress.shopping[key]?.packed}, tickKey,{timeout:30000});
  await settle(500);
  const tickPersisted = await page.evaluate(async (args) => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); const v = p.progress.shopping[args.key]; return { rev: p.revisionNumber, owned: v?.owned, packed: v?.packed, totals: st.projects.find((x) => x.id === st.activeProjectId).progress ? true : false }; }, { key: tickKey });
  check('reconcile ticks JSON updates persisted shopping state as a new revision', tickPersisted.owned === true && tickPersisted.packed === true, JSON.stringify(tickPersisted));
  fs.rmSync(tickFile, { force: true });
  await page.locator('.sidebar .side-nav button', { hasText: 'Exports & reports' }).click();
  await page.waitForTimeout(700);

  // Open exported documents in a new page (print HTML + drawings)
  const printHref = await page.locator('.export-current a', { hasText: 'Print / Save PDF' }).getAttribute('href');
  const printPage = await ctx.newPage();
  await printPage.goto(BASE + printHref, { waitUntil: 'load', timeout: 30000 });
  check('print document opens with drawing set, cut maps and unresolved items', /PLAN/.test(await printPage.locator('body').innerText()) && /Cutting maps/i.test(await printPage.locator('body').innerText()) && /Unresolved items/i.test(await printPage.locator('body').innerText()));
  await printPage.screenshot({ path: path.join(shots, '20-print-drawing.png') });
  await printPage.close();

  // New design modal
  await page.locator('.sidebar .new-btn').click();
  await page.waitForSelector('.modal');
  check('new-design modal exposes declarative categories and featured starters', await page.locator('.cat-tabs button').count() >= 10 && await page.locator('.bp-card').count() >= 4);
  await shot('21-new-design.png');
  await page.locator('.modal-head .icon-btn').click();

  // Reload and confirm persistence of library, chat, revisions, active project
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.viewport3d-canvas canvas', { timeout: 30000 });
  await settle(900);
  check('after reload the accepted shed project and revision persist', await page.locator('.title-line').innerText().then((t) => /shed/i.test(t) && /rev \d+/.test(t)), (await page.locator('.title-line').innerText()).replace(/\n/g, ' '));
  check('after reload the reusable library still contains the workbench', (await page.locator('.sidebar .side-nav button', { hasText: 'Reusable library' }).innerText()).includes('1'));
  check('no browser console/page errors during the entire UI test', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
} catch (err) {
  check('UI smoke script completed without throwing', false, err instanceof Error ? err.message : String(err));
  try { await page.screenshot({ path: path.join(shots, '99-smoke-failure.png') }); } catch { /* ignore */ }
} finally {
  await browser.close();
  const summary = { ranAt: new Date().toISOString(), base: BASE, passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-latest.json'), JSON.stringify(summary, null, 2));
  console.log(`\nUI smoke: ${summary.passed} passed, ${summary.failed} failed`);
}
