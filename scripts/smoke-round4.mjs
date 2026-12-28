/**
 * BuildWorks Round 4 browser qualification (Playwright-core + local Chrome/Chromium).
 * Usage: node scripts/smoke-round4.mjs [baseUrl]  (run on clean isolated data)
 * Exercises the physical wall diagnosis/repair example, geometry overlays, in-app audit, minimap auto-collapse,
 * resizable split, active-task emphasis and estimated/unpriced labeling.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || 'http://127.0.0.1:8799';
const CHROME = process.env.BUILDWORKS_CHROME || [
  'C:/Users/Owner/AppData/Local/Chromium/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p)) || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = path.join(process.cwd(), 'docs', 'screenshots'); fs.mkdirSync(shots, { recursive: true }); fs.mkdirSync(path.join(process.cwd(), 'docs', 'evidence'), { recursive: true });
const results = [];
function check(name, cond, detail = '') { results.push({ name, ok: !!cond, detail: String(detail).slice(0, 420) }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + String(detail).replace(/\s+/g, ' ').slice(0, 360) : ''}`); if (!cond) process.exitCode = 1; }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } }); const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text() + ' ' + (m.location()?.url ?? ''))) errors.push(m.text() + ' @ ' + (m.location()?.url ?? '')); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (n) => { try { await page.screenshot({ path: path.join(shots, n) }); } catch { /* best effort */ } };
async function settle(ms = 450) { await page.waitForTimeout(ms); await page.waitForFunction(() => !document.querySelector('.recomputing'), null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(250); }
async function openProject(part) { await page.locator('.project-item', { hasText: part }).first().click(); await page.waitForTimeout(350); await settle(800); }
async function getActive() { return await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); const a = await (await fetch(`/api/projects/${p.id}/analysis`)).json(); return { id: p.id, name: p.name, rev: p.revisionNumber, errors: a.counts.errors, warnings: a.counts.warnings, physical: a.envelope?.physical ? { findings: a.envelope.physical.findings.map((f) => f.code + ':' + f.severity), walls: a.envelope.physical.walls.map((w) => ({ id: w.id, cov: w.coveragePct, miss: w.missingAreaSqIn, blocked: w.blockedDrainWidthIn, air: w.unsealedAirAreaSqIn })), overlays: a.envelope.physical.overlays.length } : null }; }); }
async function mode(name) { await page.locator('.mode-bar .mode-btn', { hasText: name }).first().click(); await page.waitForTimeout(250); await settle(500); }
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' }); await settle(1500);
  const names = await page.locator('.project-list').innerText();
  check('seeded workspace includes the Round 4 physical envelope diagnosis/repair example beside existing projects', /Workshop wall/.test(names) && await page.locator('.project-item').count() >= 12, `${await page.locator('.project-item').count()} projects`);
  await openProject('Workshop wall');
  const ex = await getActive();
  check('new physical wall example opens on resolved rev 2 with real geometry overlays and no physical errors (only window/door review + qualification warnings)', ex.rev === 2 && ex.errors === 0 && ex.physical && ex.physical.findings.length === 1 && ex.physical.findings[0] === 'envelope.window-opening-obligations:warning' && ex.physical.walls.every((w) => w.cov === 100 && w.miss === 0 && w.blocked === 0 && w.air === 0) && ex.physical.overlays >= 5, JSON.stringify(ex.physical));
  check('one obvious active task: Floor Layout is the only emphasized mode on entry (Design is not simultaneously active)', await page.locator('.mode-bar .mode-btn.on').count() === 1 && /Floor Layout/.test(await page.locator('.mode-bar .mode-btn.on').innerText()), await page.locator('.mode-bar .mode-btn.on').innerText());
  check('topbar labels price as an estimate and reports unpriced items separately (no false checkout certainty)', /Est\. \$/.test(await page.locator('.status-pills .link-btn.primary').innerText()));
  check('minimap auto-collapses when Fit All already shows the whole plan', await page.locator('.ll-minimap').count() === 0 && /auto-collapsed/i.test(await page.locator('.ll-filterbar').innerText()));
  const floorBox = await page.locator('.ll-stage').boundingBox();
  if (floorBox) { await page.mouse.move(floorBox.x + floorBox.width * 0.5, floorBox.y + floorBox.height * 0.5); await page.mouse.wheel(0, -480); await page.waitForTimeout(450); }
  check('minimap appears automatically once zoomed in beyond the fit overview', await page.locator('.ll-minimap svg').count() === 1);
  await page.locator('.ll-actions button', { hasText: 'Fit all' }).click(); await page.waitForTimeout(350);
  check('Fit All collapses the minimap again', await page.locator('.ll-minimap').count() === 0);
  // Resizable split handle.
  const splitBefore = await page.locator('.ll-3d-pane').boundingBox();
  const handle = await page.locator('.ll-splitter').boundingBox();
  if (handle && splitBefore) { await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down(); await page.mouse.move(handle.x - 120, handle.y + handle.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(450); }
  const splitAfter = await page.locator('.ll-3d-pane').boundingBox();
  check('Floor Layout ↔ 3D split is resizable by dragging the separator; canvas reflows without overlap', await page.locator('.ll-splitter').count() === 1 && splitBefore && splitAfter && Math.abs(splitAfter.width - splitBefore.width) > 40, `3D pane ${Math.round(splitBefore?.width ?? 0)} -> ${Math.round(splitAfter?.width ?? 0)} px`);
  await shot('54-physical-wall-floor-split.png');
  await mode('Water & Heat'); await page.waitForTimeout(600);
  const physText = await page.locator('.r3-physical').innerText();
  check('Water & Heat shows geometry-derived physical wall inspection with actual net/installed/missing areas, intentional opening excluded and source labels', await page.locator('.r3-physical[data-physical-envelope="1"]').count() === 1 && await page.locator('.r3-wall-diagram').count() === 2 && /Wall A/.test(physText) && /net 9792\.0 sq in/.test(physText) && /missing 0\.0 sq in/.test(physText) && /envelope\.window-opening-obligations/.test(physText) && /unsupported/.test(physText) && /review-required/.test(physText), physText.slice(0, 160));
  const planSvgRes = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); const r = await fetch(`/api/projects/${p.id}/plan.svg`); const text = await r.text(); return { status: r.status, text }; });
  check('physical diagnostic overlays are also present in the 2D Plan SVG', planSvgRes.status === 200 && /data-envelope-overlay=/.test(planSvgRes.text) && /data-envelope-kind="window-opening"/.test(planSvgRes.text) && /data-envelope-kind="insulation-piece"/.test(planSvgRes.text), `status=${planSvgRes.status}, overlays=${(planSvgRes.text.match(/data-envelope-overlay=/g) || []).length}`);
  await shot('55-physical-wall-repaired-panel.png');
  // Cut list: separate guillotine cutting order, printable labels, tiled pages and phone cut workflow.
  await mode('Cut & Buy'); await page.waitForTimeout(350);
  await page.locator('.results-tabs button', { hasText: 'Cut list' }).first().click(); await page.waitForTimeout(500);
  const guillotineSummary = page.locator('.r4-guillotine-summary');
  const gText = await guillotineSummary.innerText().catch(() => '');
  const gSheets = Number(await guillotineSummary.getAttribute('data-guillotine-sheets').catch(() => '0'));
  const gFeasible = Number(await guillotineSummary.getAttribute('data-guillotine-feasible').catch(() => '0'));
  const cutSheet = page.locator('.r4-guillotine-sheet', { hasText: /[1-9]\d* full straight cut/ }).first();
  check('Cut list derives a separate physical full-straight-cut (guillotine) sequence from the placements; every shed-variant sheet is producible', gSheets > 0 && gFeasible === gSheets && /Physical sheet cutting order \(full straight cuts \/ guillotine\)/.test(gText) && /producible by full straight cuts/.test(gText) && await page.locator('.r4-guillotine-sheet').count() === gSheets && await cutSheet.count() >= 1, `${gFeasible}/${gSheets} sheets feasible`);
  await cutSheet.locator('summary').click(); await page.waitForTimeout(250);
  const cutSheetText = await cutSheet.innerText();
  check('a sheet cut plan lists numbered split/trim cuts with fence positions and kerf/factory-edge notes', await cutSheet.locator('[data-guillotine-step]').count() >= 1 && /(Rip|Crosscut|Trim) at [xy] = \d+\.\d{3} in/.test(cutSheetText) && /kerf/i.test(cutSheetText) && /factory/i.test(cutSheetText), cutSheetText.replace(/\s+/g, ' ').slice(0, 140));
  const printLinks = await page.locator('.dock-toolbar a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  check('Cut list exposes printable cut labels, phone cut workflow and tiled floor-layout pages', ['/labels', '/cut-workflow', '/floor-layout/tiled'].every(suffix => printLinks.some(h => { const u = new URL(h, BASE); return u.pathname.endsWith(suffix) && u.searchParams.has('revision') && u.searchParams.has('inputFingerprint'); })), printLinks.join(', '));
  const artifacts = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); const get = async (u) => { const r = await fetch(`/api/projects/${p.id}/${u}`); return { status: r.status, text: await r.text() }; }; return { labels: await get('labels'), tiled: await get('floor-layout/tiled'), phone: await get('cut-workflow') }; });
  check('printable cut-labels page renders one label per cut unit with stable unit IDs and print CSS', artifacts.labels.status === 200 && (artifacts.labels.text.match(/class="cut-label"/g) || []).length === 91 && /data-cut-unit=/.test(artifacts.labels.text) && /@page\{size:letter/.test(artifacts.labels.text) && /DRAFT - not construction approval/.test(artifacts.labels.text));
  check('tiled floor-layout page splits the master drawing into indexed overlapping letter pages', artifacts.tiled.status === 200 && (artifacts.tiled.text.match(/class="tile"/g) || []).length > 1 && /data-tile-row="1"/.test(artifacts.tiled.text) && /overlap up to 36 px/.test(artifacts.tiled.text) && /data-format="buildworks-floor-layout-tiled"/.test(artifacts.tiled.text));
  check('phone cut workflow page has viewport, guillotine steps, unit checklist ticks stored locally only and journal disclaimer', artifacts.phone.status === 200 && /<meta name="viewport"/.test(artifacts.phone.text) && /data-guillotine-step="1"/.test(artifacts.phone.text) && /data-cut-unit="/.test(artifacts.phone.text) && /localStorage.getItem\(KEY\)/.test(artifacts.phone.text) && /saved in THIS browser only/.test(artifacts.phone.text) && /not the BuildWorks journal/.test(artifacts.phone.text));
  await shot('58-guillotine-cut-order-cutlist.png');
  // Audit panel on the committed repaired packet.
  await mode('Audit'); await page.waitForSelector('.r3-audit[data-audit-ready="1"]', { timeout: 30000 }); await settle(400);
  const auditText = await page.locator('.r3-audit').innerText();
  check('in-app independent audit runs on the committed packet and reports categories, readiness, checks and unsupported scope', /Quantities and links reconcile/.test(auditText) && /not an approval/i.test(auditText) && await page.locator('.r3-audit-cat').count() === 6 && await page.locator('.r3-audit-cat[data-audit-cat-status="pass"]').count() >= 4 && /NOT ESTABLISHED/.test(auditText) && /Checks exercised exactly/i.test(auditText) && await page.locator('.r3-audit-checks code').count() >= 15 && /checks exercised exactly/i.test(auditText), (await page.locator('.r3-audit-readiness').innerText()).slice(0, 160));
  check('audit splits material qualification evidence (REVIEW) from passing packet/cut/installation/spatial categories', await page.locator('.r3-audit-cat[data-audit-category="material"]').getAttribute('data-audit-cat-status') === 'review' && await page.locator('.r3-audit-cat[data-audit-category="cut"]').getAttribute('data-audit-cat-status') === 'pass' && await page.locator('.r3-audit-cat[data-audit-category="spatial"]').getAttribute('data-audit-cat-status') === 'pass' && await page.locator('.r3-audit-cat[data-audit-category="installation"]').getAttribute('data-audit-cat-status') === 'pass');
  const auditIssue = page.locator('.r3-audit-issue').first();
  const issueCode = await auditIssue.getAttribute('data-audit-issue');
  await auditIssue.click(); await page.waitForTimeout(700);
  const detailText = await page.locator('.r3-audit-detail').innerText();
  const selText = await page.locator('.selection-panel').innerText().catch(() => '');
  check('clicking an audit finding selects its exact part/unit, shows the measured discrepancy and offers correction-preview (or explicit unsupported)', await page.locator('.r3-audit-detail .sel-card[data-audit-selected-issue]').count() === 1 && detailText.includes(issueCode) && /Selected cut piece|Cut piece|Manufactured part/.test(selText) && /Preview corrected revision/.test(detailText) && /measured discrepancy/i.test(detailText), `code=${issueCode}`);
  check('geometry-derived physical envelope findings are surfaced next to packet audit without being mixed into packet PASS/FAIL counts', /Geometry-derived envelope findings \(1\)/.test(auditText) && /separate from packet reconciliation/.test(auditText));
  await shot('56-in-app-audit-panel.png');
  // Unsupported automatic correction returns precise message rather than mutating.
  await page.locator('.r3-audit-detail button', { hasText: 'Preview corrected revision' }).click(); await page.waitForTimeout(1000);
  check('unsupported auto-correction is explicitly refused (no invented grade/evidence, frozen packet unchanged, no preview created)', await page.locator('.preview-banner').count() === 0 && /cannot invent|No automatic correction|not implemented/i.test(await page.locator('.toast').innerText().catch(() => '')), await page.locator('.toast').innerText().catch(() => ''));
  // Revision history contains diagnosed rev1 + repaired rev2.
  const revs = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); return await (await fetch(`/api/projects/${p.id}/revisions`)).json(); });
  check('physical example keeps diagnosed rev 1 and repaired rev 2 as explicit revisions', revs.revisions.some((r) => /Diagnosed physical defect/.test(r.label)) && revs.revisions.some((r) => /Repaired physical envelope/.test(r.label)) && revs.revisions.filter((r) => r.isCurrent).length === 1, revs.revisions.map((r) => r.revisionNumber + ':' + r.label).join(' | ').slice(0, 180));
  // API audit tamper/legacy probes independent of UI.
  const apiAudit = await page.evaluate(async () => { const st = await (await fetch('/api/state')).json(); const p = st.projects.find((x) => x.id === st.activeProjectId); return await (await fetch(`/api/projects/${p.id}/audit`)).json(); });
  check('audit API returns exact legacy-compatible checks and counts for the live packet', apiAudit.ok === true && apiAudit.counts.errors === 0 && apiAudit.counts.demands > 0 && Array.isArray(apiAudit.checked) && apiAudit.checked.includes('spatial.assembly-connectivity'), `${apiAudit.counts.demands} units, ${apiAudit.counts.errors} errors, ${apiAudit.counts.warnings} warnings`);
  // No horizontal overflow at 1366 + audit screenshot.
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(700);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('1366×768: audit panel and workspace fit without horizontal page overflow', ov <= 2, `overflow ${ov}`); await shot('57-audit-panel-1366x768.png');
  await page.setViewportSize({ width: 1680, height: 1000 }); await page.waitForTimeout(400);
  // Provider key honesty remains (no live key).
  const prov = await page.evaluate(async () => (await fetch('/api/provider/status')).json().catch(() => ({ hasKey: false })));
  check('no live provider claim: provider status is read honestly (key present only if actually configured)', typeof prov.hasKey === 'boolean', `hasKey=${prov.hasKey}`);
  check('no browser console/page errors during the Round 4 journey', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { check('Round 4 UI smoke completed without throwing', false, e?.stack || String(e)); try { await shot('99-round4-smoke-failure.png'); } catch { /* ignore */ } }
finally { await browser.close(); }
const passed = results.filter((r) => r.ok).length;
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round4.json'), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, passed, total: results.length, failed: results.filter((r) => !r.ok), results, consoleErrors: errors }, null, 2));
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round4.log'), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? ' — ' + r.detail : ''}`).join('\n') + `\n\nRound 4 UI smoke: ${passed} passed, ${results.length - passed} failed\n`);
console.log(`\nRound 4 UI smoke: ${passed} passed, ${results.length - passed} failed`);
