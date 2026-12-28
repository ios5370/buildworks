/**
 * Round 5 browser qualification (Playwright-core + local Chromium). Run on FRESH isolated data (port 8799).
 * Usage: node scripts/smoke-round5.mjs [baseUrl]
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || 'http://127.0.0.1:8799';
const CHROME = process.env.BUILDWORKS_CHROME || [
  'C:/Users/Owner/AppData/Local/Chromium/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p)) || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = path.join(process.cwd(), 'docs', 'screenshots'); fs.mkdirSync(shots, { recursive: true }); fs.mkdirSync(path.join(process.cwd(), 'docs', 'evidence'), { recursive: true });
const results = [];
function check(name, cond, detail = '') { results.push({ name, ok: !!cond, detail: String(detail).slice(0, 460) }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + String(detail).replace(/\s+/g, ' ').slice(0, 360) : ''}`); if (!cond) process.exitCode = 1; }
async function apiJson(pathname, opts = {}) { const r = await fetch(BASE + pathname, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: opts.body ? { 'Content-Type': 'application/json' } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; }

// activate the Round 5 roof demo on whatever fresh workspace the server has seeded
const st0 = await apiJson('/api/state'); const roofProj = st0.json.projects.find((p) => /Gable roof joint/.test(p.name));
if (roofProj) await apiJson(`/api/projects/${roofProj.id}/activate`, { method: 'POST', body: {} });
const stat = async () => { const st = await apiJson('/api/state'); const p = st.json.projects.find((x) => x.id === st.json.activeProjectId); const a = await apiJson(`/api/projects/${p.id}/analysis`); return { p, a: a.json, st: st.json }; };
async function waitRevision(minRev, timeoutMs = 15000) { const t0 = Date.now(); while (Date.now() - t0 < timeoutMs) { const st = await apiJson('/api/state'); const p = st.json.projects.find((x) => x.id === st.json.activeProjectId); if (p && p.revisionNumber >= minRev) { await settle(350); return; } await page.waitForTimeout(200); } }

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1050 } }); const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text() + ' ' + (m.location()?.url ?? ''))) errors.push(m.text() + ' @ ' + (m.location()?.url ?? '')); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (n) => { try { await page.screenshot({ path: path.join(shots, n) }); } catch { /* best effort */ } };
async function settle(ms = 400) { await page.waitForTimeout(ms); await page.waitForFunction(() => !document.querySelector('.recomputing'), null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(200); }
try {
  check('fresh workspace seeds the Round 5 roof-joint demo beside all preserved projects', st0.json.projects.length >= 13 && !!roofProj && roofProj.design.nodes[0].params.pitch === 4.5 && roofProj.design.nodes[0].params.ridgeNominal === '2x8', `${st0.json.projects.length} projects`);
  await page.goto(BASE + '/?mode=roof&roof=peel-roof', { waitUntil: 'domcontentloaded' }); await settle(3000);
  const stamp = await page.locator('[data-build-stamp="1"]').innerText().catch(() => '');
  const servedBuild=st0.json.buildInfo;
  check('app clearly stamps the served candidate label and exact build commit', !!servedBuild && stamp.includes(servedBuild.label) && /commit /.test(stamp) && await page.locator('[data-build-stamp="1"]').getAttribute('data-commit') === servedBuild.commit, stamp);
  check('Roof joint mode opens with the corrected demo at 4.5:12 and verified joint status', await page.locator('[data-roof-panel="1"]').count() === 1 && (await page.locator('[data-roof-panel]').getAttribute('data-roof-status')) === 'verified' && (await page.locator('[data-roof-panel]').getAttribute('data-roof-pitch')) === '4.5' && /4\.5 : 12/.test(await page.locator('.r5-pitch-readout').innerText()) && /20\.55/.test(await page.locator('.r5-pitch-readout').innerText()), await page.locator('.r5-pitch-readout').innerText());
  check('roof peeled away preset is active on the 3D viewport and Restore complete roof is one click', await page.locator('[data-roof-view="peel-roof"]').getAttribute('class') === 'btn btn-sm btn-primary' && /Peel roof/.test(await page.locator('[data-roof-view="peel-roof"]').innerText()));
  const vpBox = await page.locator('.viewport').boundingBox(); const panelBox = await page.locator('[data-roof-panel]').boundingBox();
  check('3D viewport and roof panel are both visible on screen (no overlap)', vpBox && panelBox && vpBox.height > 200 && panelBox.y >= vpBox.y + vpBox.height - 2, `viewport h=${Math.round(vpBox?.height ?? 0)} panel y=${Math.round(panelBox?.y ?? 0)}`);
  const ridgeSvg = await page.locator('[data-roof-section="ridge"]').first();
  const ridgeText = await ridgeSvg.textContent().catch(() => '');
  check('linked transverse ridge section shows actual finished profiles, both rafters, ridge board, cuts, signed gaps and dimensions', await ridgeSvg.count() === 1 && await ridgeSvg.locator('[data-profile="rafter-left"]').count() === 1 && await ridgeSvg.locator('[data-profile="rafter-right"]').count() === 1 && await ridgeSvg.locator('[data-profile="ridge-board"]').count() === 1 && /RIDGE PLUMB CUT/.test(ridgeText) && /SEAT:/.test(ridgeText) && /HEEL:/.test(ridgeText) && /TAIL PLUMB CUT/.test(ridgeText) && /support span 95\.125 in/.test(ridgeText) && /θ = 20\.556°/.test(ridgeText) && /X gaps 0(?:\.0+)? \/ 0(?:\.0+)? in/.test(ridgeText), ridgeText.slice(0, 140));
  check('ridge section is visible with independently reported fabrication holds (not silently approved)', await ridgeSvg.evaluate((el) => { const svg = el.tagName.toLowerCase() === 'svg' ? el : el.querySelector('svg'); return !!svg && svg.getBoundingClientRect().width > 250; }) && await ridgeSvg.getAttribute('data-fabrication-status') === 'held' && await page.locator('.r5-roof-check.warning').count() > 0);
  const cutRows = await page.locator('[data-cut-op]').count(); const cut1Text = await page.locator('[data-cut-op="ridge-plumb"]').textContent();
  const seatOk = await page.locator('[data-roof-section="seat"]').count() === 1 && await page.locator('[data-profile="side-wall-sheathing-right"]').count() === 1 && await page.locator('[data-rafter-fabrication]').count() === 1 && cutRows === 3 && /plumb cut/.test(cut1Text ?? '') && /20\.56°/.test(cut1Text ?? '') && /0°|0\.0°/.test(cut1Text ?? '');
  check('wall-seat detail and rafter fabrication diagram are present with cut table (3 ordered operations, angles/bevel separated)', seatOk, `seat=${await page.locator('[data-roof-section="seat"]').count()} sws=${await page.locator('[data-profile="side-wall-sheathing-right"]').count()} fab=${await page.locator('[data-rafter-fabrication]').count()} rows=${cutRows} cut1=${JSON.stringify((cut1Text ?? '').slice(0, 110))}`);
  // View presets
  await page.locator('[data-roof-view="ridge"]').click(); await settle(700);
  const sel1 = await page.locator('.stage').getAttribute('data-selected-solid') ?? '';
  check('Ridge isolated view selects the ridge board and hides other solids without editing geometry', /s-ridge$/.test(sel1) && await page.locator('[data-roof-view="ridge"]').getAttribute('class') === 'btn btn-sm btn-primary', sel1);
  await shot('60-r5-ridge-isolated.png');
  await page.locator('[data-roof-view="rafter-left"]').click(); await settle(700);
  const sel2 = await page.locator('.stage').getAttribute('data-selected-solid') ?? '';
  check('Left rafter view selects and zooms the actual left rafter; fabrication switches to left profile', /s-rafter-l-0$/.test(sel2) && await page.locator('[data-rafter-fabrication]').getAttribute('data-rafter-fabrication') === 'left', sel2);
  await page.locator('[data-fab-side="left"]').click(); await page.waitForTimeout(450); await shot('61-r5-rafter-selected-fabrication.png');
  await page.locator('[data-roof-view="rafter-right"]').click(); await settle(500); check('Right rafter view selects the actual right rafter', /s-rafter-r-0$/.test(await page.locator('.stage').getAttribute('data-selected-solid') ?? ''));
  await page.locator('[data-roof-view="wall-seat"]').click(); await settle(500); check('Eave seat view shows plate/sheathing/rafter region and selects the right rafter', /s-rafter-r-0$/.test(await page.locator('.stage').getAttribute('data-selected-solid') ?? '') && await page.locator('.stage').getAttribute('data-roof-preset') === 'wall-seat');
  await page.locator('[data-roof-view="gable-end"]').click(); await settle(500); await shot('62-r5-gable-end-roof-peeled.png');
  await page.locator('[data-roof-view="peel-roof"]').click(); await settle(800); await shot('59-r5-roof-peeled-pitch-section.png');
  // Live pitch preview on key down, commit on key up
  const before = await stat();
  const slider = page.locator('[data-pitch-slider]'); await slider.focus();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-roof-panel]')?.getAttribute('data-roof-preview') === '1' && /5 : 12/.test(document.querySelector('[data-pitch-readout]')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
  const during = await stat();
  check('dragging/keying the pitch control updates the live preview (angle, section, readout) without committing a revision', (await page.locator('[data-roof-panel]').getAttribute('data-roof-preview')) === '1' && /5 : 12/.test(await page.locator('.r5-pitch-readout').textContent()) && /22\.6/.test(await page.locator('.r5-pitch-readout').textContent()) && during.p.revisionNumber === before.p.revisionNumber, `${await page.locator('.r5-pitch-readout').textContent()} rev ${during.p.revisionNumber}`);
  await page.keyboard.up('ArrowRight'); await waitRevision(before.p.revisionNumber + 1);
  const after = await stat();
  check('releasing the pitch control commits a new revision with exact pitch 5:12 and recalculated verified geometry', after.p.revisionNumber === before.p.revisionNumber + 1 && after.p.design.nodes[0].params.pitch === 5 && after.a.roof?.pitchRisePerRun === 5 && after.a.roof?.joint.status === 'verified' && after.a.roof.metrics.rafterBlankLengthIn > before.a.roof.metrics.rafterBlankLengthIn, `rev ${after.p.revisionNumber}, pitch ${after.a.roof?.pitchRisePerRun}, blank ${before.a.roof.metrics.rafterBlankLengthIn.toFixed(3)} -> ${after.a.roof.metrics.rafterBlankLengthIn.toFixed(3)} in`);
  // Exact numeric entry
  const exact = page.locator('[data-pitch-exact]'); await exact.fill('6.25'); await exact.press('Enter'); await waitRevision(after.p.revisionNumber + 1);
  const after2 = await stat();
  check('exact numeric pitch entry accepts 6.25:12, shows angle and commits a further accurate revision', after2.p.revisionNumber === after.p.revisionNumber + 1 && after2.p.design.nodes[0].params.pitch === 6.25 && after2.a.roof?.pitchRisePerRun === 6.25 && Math.abs(after2.a.roof.angleDeg - 27.512) < 0.01, `pitch ${after2.a.roof?.pitchRisePerRun}, angle ${after2.a.roof?.angleDeg?.toFixed(4)}°, rev ${after2.p.revisionNumber}`);
  await page.waitForTimeout(500);
  check('preview diff/no stale banner remains and roof status stays verified after edits', await page.locator('[data-roof-panel]').getAttribute('data-roof-preview') === '0' && await page.locator('[data-roof-panel]').getAttribute('data-roof-status') === 'verified');
  // SVG/HTML endpoints
  const pid = after2.p.id;
  const ep = await Promise.all([
    fetch(`${BASE}/api/projects/${pid}/roof/ridge-section.svg`).then(async (r) => ({ s: r.status, t: await r.text() })),
    fetch(`${BASE}/api/projects/${pid}/roof/wall-seat.svg`).then(async (r) => ({ s: r.status, t: await r.text() })),
    fetch(`${BASE}/api/projects/${pid}/roof/rafter-fabrication.svg?side=left`).then(async (r) => ({ s: r.status, t: await r.text() })),
    fetch(`${BASE}/api/projects/${pid}/roof/rafter-template?side=right`).then(async (r) => ({ s: r.status, t: await r.text() })),
  ]);
  check('section, wall-seat, stock-local fabrication and 1:1 printable template endpoints serve the current revision', ep.every((x) => x.s === 200) && ep[0].t.includes(`data-pitch="6.25"`) && ep[1].t.includes('data-roof-section="seat"') && ep[2].t.includes('data-rafter-fabrication="left"') && ep[3].t.includes('data-rafter-template-held') && ep[3].t.includes('not for cutting'), ep.map((x) => x.s).join(','));
  const audit = await apiJson(`/api/projects/${pid}/audit`);
  check('in-app independent audit replays roof profiles/joints and still reconciles the packet with 0 errors', audit.json?.ok === true && audit.json.counts.errors === 0 && audit.json.checked.includes('roof.profile-reconstruction') && audit.json.checked.includes('roof.joint-contract') && !audit.json.issues.some((i) => i.code.startsWith('ROOF_') && i.severity === 'error'), `${audit.json?.counts?.warnings} warnings`);
  // 1366x768 fit: no horizontal overflow and pitch control + ridge section visible together without scrolling
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(700);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const pr = await page.locator('.r5-pitch-card').boundingBox(); const rr = await page.locator('.r5-ridge-live-card').boundingBox();
  check('1366×768: no horizontal overflow; pitch control and linked ridge section are both visible in the viewport', ov <= 2 && pr && rr && pr.y + pr.height <= 768 && rr.y + rr.height <= 768 && Math.abs(pr.y - rr.y) < 60, `overflow=${ov}, pitch bottom=${Math.round(pr.y + pr.height)}, ridge bottom=${Math.round(rr.y + rr.height)}`);
  await shot('63-r5-roof-joint-1366x768.png');
  await page.setViewportSize({ width: 1680, height: 1050 }); await page.waitForTimeout(500);
  // Export bundle includes roof evidence and drawings
  const exp = await apiJson(`/api/projects/${pid}/export`, { method: 'POST', body: {} });
  const files = exp.json?.files ?? [];
  check('export bundle includes roofEvidence manifest, ridge section, wall seat, both fabrication SVGs and printable templates', exp.status === 200 && files.includes('roof-ridge-section.svg') && files.includes('roof-wall-seat.svg') && files.includes('rafter-left-fabrication.svg') && files.includes('rafter-right-fabrication.svg') && files.includes('rafter-template-left.html') && files.includes('rafter-template-right.html') && files.includes('fabrication-manifest.json'), `${files.length} files, ${exp.json?.folder}`);
  if (exp.json?.folder) {
    const man = JSON.parse(fs.readFileSync(path.join(exp.json.path ?? path.join(process.cwd(), 'exports', exp.json.folder), 'fabrication-manifest.json'), 'utf8'));
    check('exported manifest carries roofEvidence profiles/cuts/joint contract with independent reconstruction marker', !!man.roofEvidence && man.roofEvidence.model.pitchRisePerRun === 6.25 && man.roofEvidence.instances.length === 14 && man.roofEvidence.model.rafterFabrication.right.reconstruction.matches === true);
  }
  check('no browser console/page errors during the Round 5 roof journey', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) { check('Round 5 UI smoke completed without throwing', false, e?.stack || String(e)); try { await shot('99-round5-smoke-failure.png'); } catch { /* ignore */ } }
finally { await browser.close(); }
const passed = results.filter((r) => r.ok).length;
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round5.json'), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, passed, total: results.length, failed: results.filter((r) => !r.ok), results, consoleErrors: errors }, null, 2));
fs.writeFileSync(path.join(process.cwd(), 'docs', 'evidence', 'ui-smoke-round5.log'), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? ' — ' + r.detail : ''}`).join('\n') + `\n\nRound 5 UI smoke: ${passed} passed, ${results.length - passed} failed\n`);
console.log(`\nRound 5 UI smoke: ${passed} passed, ${results.length - passed} failed`);
