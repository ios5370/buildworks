/**
 * Round 8 Windows browser/local-file qualification.
 * Runs against an already-started isolated server (base URL in argv[2]) with synthetic data.
 * Exercises real Chromium at multiple sizes, compact sidebar, roof 1366x768, keyboard/modal focus,
 * accessible-name heuristic, CDP page scale 1.25, touch phone/tablet, offline HTML file ticks across
 * close/reopen, failed local storage, stale/duplicate reconciliation, and actual PDF generation.
 * Usage: node docs/round-8/qualification/windows/windows-browser-audit.mjs http://127.0.0.1:8792
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const base = process.argv[2] || 'http://127.0.0.1:8792';
const CHROME = process.env.BUILDWORKS_CHROME || 'C:/Users/Owner/AppData/Local/Chromium/Application/chrome.exe';
const outDir = path.resolve('docs', 'round-8', 'qualification', 'windows', 'browser-evidence');
const shots = path.join(outDir, 'screenshots');
const offlineDir = path.join(outDir, 'offline-checklists');
fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(offlineDir, { recursive: true });
const ev = { startedAt: new Date().toISOString(), base, checks: {} };
const failures = [];
function check(name, ok, detail = '') {
  ev.checks[name] = { ok: !!ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) };
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).replace(/\s+/g, ' ').slice(0, 420) : ''}`);
  if (!ok) failures.push(name);
}
async function api(route, method = 'GET', body) {
  const r = await fetch(base + route, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* text */ }
  return { status: r.status, ok: r.ok, text, json };
}
async function waitReady(page, timeout = 30000) {
  await page.waitForFunction(() => !!document.querySelector('.status-pills .status-pill') && !document.querySelector('.recomputing') && !document.querySelector('.vp-loading'), null, { timeout }).catch(() => {});
  await page.waitForTimeout(450);
}
async function pageMetrics(page) {
  return await page.evaluate(() => {
    const bar = document.querySelector('.topbar')?.getBoundingClientRect();
    const pills = document.querySelector('.status-pills')?.getBoundingClientRect();
    const sidebar = document.querySelector('.sidebar');
    const canvas = document.querySelector('.viewport3d-canvas canvas')?.getBoundingClientRect();
    return {
      innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio,
      scale: window.visualViewport?.scale, visualWidth: window.visualViewport?.width,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflow: document.body.scrollWidth - window.innerWidth,
      headerContained: !!bar && !!pills && pills.bottom <= bar.bottom + 2 && bar.right <= window.innerWidth + 1,
      sidebarDisplay: sidebar ? getComputedStyle(sidebar).display : null,
      sidebarCollapsed: !!document.querySelector('.app.sidebar-collapsed'),
      sidebarWidth: sidebar && getComputedStyle(sidebar).display !== 'none' ? sidebar.getBoundingClientRect().width : 0,
      canvas: canvas ? { x: canvas.x, y: canvas.y, width: canvas.width, height: canvas.height } : null,
    };
  });
}
async function openWorkbench(browser, viewport = { width: 1366, height: 768 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, ...extra });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
  page.on('dialog', d => d.accept());
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' }); await waitReady(page);
  return { ctx, page, errors };
}

let browser;
try {
  // Activate seeded workbench for the main desktop walkthrough.
  const st0 = await api('/api/state');
  const workbench = st0.json.projects.find(p => p.blueprintId === 'workbench.modular');
  const roofProject = st0.json.projects.find(p => /Gable roof joint/i.test(p.name) && !/built-up/i.test(p.name)) || st0.json.projects.find(p => p.blueprintId === 'shed.gable');
  ev.identity = { freshProjectCount: st0.json.projects.length, workbenchId: workbench?.id, workbenchName: workbench?.name, roofId: roofProject?.id, roofName: roofProject?.name };
  check('isolated browser audit starts on a fresh 13-project workspace', st0.json.projects.length === 13 && !!workbench && !!roofProject, `projects=${st0.json.projects.length} workbench=${workbench?.name} roof=${roofProject?.name}`);
  await api(`/api/projects/${workbench.id}/activate`, 'POST', {});

  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

  // -------------------------------------------------------------------------------------------
  // 1. 1920x1080, 1366x768, narrow laptop + Guide walkthrough / expert access
  // -------------------------------------------------------------------------------------------
  {
    const { ctx, page, errors } = await openWorkbench(browser, { width: 1920, height: 1080 });
    await page.setViewportSize({ width: 1920, height: 1080 }); await waitReady(page);
    const m1920 = await pageMetrics(page);
    await page.screenshot({ path: path.join(shots, '80-r8-workbench-1920x1080.png') });
    check('1920x1080 desktop workspace has no horizontal overflow, real canvas, visible sidebar and contained header', m1920.overflow <= 1 && m1920.canvas && m1920.canvas.width > 500 && m1920.canvas.height > 250 && m1920.sidebarWidth >= 180 && m1920.headerContained, JSON.stringify(m1920));
    // Guide is optional on an existing project and explains known/unknown, tools, rules, materials and next step without hiding Design.
    await page.setViewportSize({ width: 1366, height: 768 }); await waitReady(page);
    const guideTab = page.locator('.mode-bar .guide-mode-tab');
    check('existing project exposes optional Guide beside ordinary Design controls', await guideTab.count() === 1 && await page.locator('.mode-group button', { hasText: 'Design' }).count() === 1);
    await guideTab.click(); await page.waitForSelector('.design-guide'); await waitReady(page);
    const guideText = await page.locator('.design-guide').innerText();
    await page.screenshot({ path: path.join(shots, '82-r8-guide-1366x768.png') });
    const guideDetails = await page.evaluate(() => {
      const summaries = [...document.querySelectorAll('.design-guide .guide-group > summary')].map(x => x.textContent.replace(/\s+/g, ' ').trim());
      const tools = document.querySelectorAll('.guide-tools input[type=checkbox]').length;
      const hasNoRips = /No field ripping of sheet goods \(hard rule\)/i.test(document.querySelector('.design-guide')?.textContent ?? '');
      const hasOwnedOnly = /Require owned tools only \(hard rule\)/i.test(document.querySelector('.design-guide')?.textContent ?? '');
      const draft = /Planning draft/i.test(document.querySelector('.guide-draft')?.textContent ?? '');
      const next = document.querySelector('.guide-next')?.textContent ?? '';
      return { summaries, tools, hasNoRips, hasOwnedOnly, draft, next: next.replace(/\s+/g, ' ').trim().slice(0, 220) };
    });
    check('Guide presents measured limits, tools/hard rules, fit/unknowns, shopping and build sequence with honest draft status', guideDetails.summaries.length >= 5 && guideDetails.tools >= 3 && guideDetails.hasNoRips && guideDetails.hasOwnedOnly && guideDetails.draft && /Revision|Live revision/.test(guideText), JSON.stringify(guideDetails));
    // Open Tools & cutting rules details and inspect actual checkboxes work.
    await page.locator('.design-guide .guide-inner summary', { hasText: 'Tools & cutting rules' }).click();
    const ruleVisible = await page.locator('.design-guide .guide-tools').isVisible() && await page.locator('.design-guide label', { hasText: 'No field ripping of sheet goods' }).isVisible();
    check('Guide tools/cutting rules disclosure reveals real checkboxes and independent hard rules', ruleVisible, 'tools/rules controls visible');
    // Expert panels remain reachable after Guide handoff.
    await page.locator('.mode-group button', { hasText: 'Design' }).first().click(); await waitReady(page);
    const expertTabs = await page.locator('.inspector-tabs button').allInnerTexts();
    check('expert Design inspector remains available after leaving Guide', expertTabs.some(x => /Design/i.test(x)) && await page.locator('.results-tabs button').count() >= 6, expertTabs.join(', '));

    // 1366x768 default workbench, sidebar collapse/open, no overflow.
    await page.setViewportSize({ width: 1366, height: 768 }); await waitReady(page);
    const m1366 = await pageMetrics(page);
    await page.screenshot({ path: path.join(shots, '81-r8-workbench-1366x768.png') });
    check('1366x768 workspace fits without horizontal overflow and keeps canvas + header usable', m1366.overflow <= 1 && m1366.headerContained && m1366.canvas && m1366.canvas.width > 300 && m1366.canvas.height > 180, JSON.stringify(m1366));
    let collapseOk = false, expandOk = false;
    const hideBtn = page.locator('button[title="Hide project sidebar (more canvas)"]');
    if (await hideBtn.count()) {
      const before = await pageMetrics(page);
      await hideBtn.click(); await page.waitForTimeout(500);
      const hidden = await pageMetrics(page);
      collapseOk = hidden.sidebarCollapsed && hidden.sidebarWidth === 0 && hidden.canvas && before.canvas && hidden.canvas.width > before.canvas.width && hidden.overflow <= 1;
      const showBtn = page.locator('button[title="Show project sidebar"]');
      if (await showBtn.count()) { await showBtn.click(); await page.waitForTimeout(500); const shown = await pageMetrics(page); expandOk = !shown.sidebarCollapsed && shown.sidebarWidth > 150 && shown.overflow <= 1; }
    }
    check('compact sidebar can collapse to enlarge canvas and reopen at 1366x768', collapseOk && expandOk, `collapse=${collapseOk} expand=${expandOk}`);

    // Narrow laptop / 125%-equivalent size (1093x614) with Guide visible.
    await page.locator('.mode-bar .guide-mode-tab').click(); await page.waitForSelector('.design-guide'); await waitReady(page);
    await page.setViewportSize({ width: 1093, height: 614 }); await waitReady(page);
    const m1093 = await pageMetrics(page);
    await page.screenshot({ path: path.join(shots, '83-r8-guide-125pct-equivalent.png') });
    check('1093x614 narrow/125%-equivalent viewport keeps Guide reachable with zero horizontal overflow', m1093.overflow <= 1 && await page.locator('.design-guide').isVisible() && await page.locator('.design-guide').boundingBox().then(b => !!b && b.width > 200), JSON.stringify(m1093));
    check('desktop browser journey produced no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // -------------------------------------------------------------------------------------------
  // 2. Roof at 1366x768: controls + linked ridge section both visible; local Windows CSS fix intact
  // -------------------------------------------------------------------------------------------
  {
    await api(`/api/projects/${roofProject.id}/activate`, 'POST', {});
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage(); const errors = [];
    page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
    await page.goto(base + '/?mode=roof&roof=peel-roof', { waitUntil: 'domcontentloaded' }); await waitReady(page);
    await page.waitForSelector('[data-roof-panel]', { timeout: 30000 });
    const boxes = await page.evaluate(() => {
      const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, right: b.right, visible: cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 }; };
      const ridgeSvg = document.querySelector('[data-roof-section="ridge"]'); const svgR = ridgeSvg?.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, pitch: r('.r5-pitch-card'), ridge: r('.r5-ridge-live-card'), panel: r('[data-roof-panel]'), stage: r('.stage.roof-mode'), ridgeSvgH: svgR?.height ?? 0, slider: r('[data-pitch-slider]'), exact: r('[data-pitch-exact]'), text: (document.querySelector('[data-roof-panel]')?.textContent ?? '').slice(0, 220) };
    });
    await page.screenshot({ path: path.join(shots, '88-r8-roof-1366x768.png') });
    const roofFits = boxes.overflow <= 2 && boxes.pitch?.visible && boxes.ridge?.visible && boxes.pitch.bottom <= 768 && boxes.ridge.bottom <= 768 && boxes.ridgeSvgH > 80 && boxes.slider?.visible && boxes.exact?.visible && Math.abs(boxes.pitch.y - boxes.ridge.y) < 60;
    check('1366x768 roof view keeps pitch/exact controls and linked ridge detail simultaneously visible (Windows R7 CSS correction preserved)', roofFits, JSON.stringify(boxes));
    check('roof view had no console/page errors after R8 integration', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // -------------------------------------------------------------------------------------------
  // 3. Actual page scale 1.25 via CDP + deviceScaleFactor 1.25 context
  // -------------------------------------------------------------------------------------------
  {
    const { ctx, page, errors } = await openWorkbench(browser, { width: 1366, height: 768 });
    const before = await pageMetrics(page);
    let zoom = { attempted: true };
    try {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.25 });
      await page.waitForTimeout(500);
      const after = await pageMetrics(page);
      await page.screenshot({ path: path.join(shots, '89-r8-cdp-page-scale-125.png') });
      zoom = { before, after, verified: Math.abs((after.scale ?? 1) - 1.25) < 0.02 && after.overflow <= 1 && after.headerContained };
    } catch (e) { zoom.error = String(e?.message ?? e); zoom.verified = false; }
    check('CDP actual page scale 1.25 verified with rendered layout still contained and no horizontal overflow', zoom.verified === true, JSON.stringify(zoom));
    check('scale test had no console/page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();

    const ctx125 = await browser.newContext({ viewport: { width: 1093, height: 614 }, deviceScaleFactor: 1.25 });
    const p125 = await ctx125.newPage(); const err125 = []; p125.on('pageerror', e => err125.push(e.message));
    await p125.goto(base + '/', { waitUntil: 'domcontentloaded' }); await waitReady(p125);
    const m125 = await pageMetrics(p125);
    await p125.screenshot({ path: path.join(shots, '83b-r8-dpr125-1093x614.png') });
    check('Windows-125%-equivalent CSS viewport (1093x614) with deviceScaleFactor 1.25 has zero horizontal overflow', m125.overflow <= 1 && Math.abs(m125.dpr - 1.25) < 0.02 && m125.headerContained, JSON.stringify(m125));
    await ctx125.close();
  }

  // -------------------------------------------------------------------------------------------
  // 4. Keyboard tab order, focus-visible, modal focus trap/Escape/return, accessible-name heuristic
  // -------------------------------------------------------------------------------------------
  {
    const { ctx, page, errors } = await openWorkbench(browser, { width: 1366, height: 768 });
    await page.keyboard.press('Tab');
    const tabs = [];
    for (let i = 0; i < 12; i++) {
      if (i > 0) await page.keyboard.press('Tab');
      tabs.push(await page.evaluate(() => { const a = document.activeElement; if (!a) return null; const cs = getComputedStyle(a); return { tag: a.tagName, text: (a.innerText || a.getAttribute('aria-label') || a.getAttribute('title') || a.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth }; }));
    }
    const reachable = tabs.filter(Boolean); const named = reachable.filter(x => x.text.length > 0); const outlined = reachable.filter(x => x.outlineStyle !== 'none' && parseFloat(x.outlineWidth || '0') > 0);
    check('keyboard Tab traverses real named controls with a visible focus outline', reachable.length >= 10 && named.length >= 9 && outlined.length >= 5, JSON.stringify({ tabs: reachable.slice(0, 6), outlined: outlined.length }));
    // Accessible-name heuristic on interactive controls.
    const names = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button,input,select,textarea,[role="button"]')];
      const missing = []; let total = 0;
      for (const el of controls) {
        if (el.disabled || el.closest('[hidden]')) continue; total++;
        let name = (el.getAttribute('aria-label') || '').trim();
        if (!name && el.getAttribute('aria-labelledby')) { const l = document.getElementById(el.getAttribute('aria-labelledby')); name = l?.textContent?.trim() || ''; }
        if (!name) name = (el.getAttribute('title') || '').trim();
        if (!name) {
          if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') name = (el.innerText || el.textContent || '').trim();
          else { const id = el.id; const lab = id ? document.querySelector('label[for="' + id + '"]') : null; name = (lab?.textContent || el.closest('label')?.textContent || el.getAttribute('placeholder') || '').trim(); }
        }
        if (!name) missing.push({ tag: el.tagName, id: el.id || null, cls: String(el.className || '').slice(0, 40) });
      }
      return { checked: total, missingCount: missing.length, missing: missing.slice(0, 12), liveRegions: document.querySelectorAll('[aria-live]').length, headings: [...document.querySelectorAll('h1,h2,h3')].slice(0, 8).map(x => x.textContent.trim().slice(0, 50)) };
    });
    check('accessible-name heuristic finds no unnamed interactive controls on workbench/Guide workspace', names.missingCount === 0 && names.checked > 50, JSON.stringify(names));
    // Modal: Tab remains inside, Escape closes, focus returns to trigger.
    const newBtn = page.locator('.sidebar .new-btn'); await newBtn.focus(); await newBtn.click(); await page.waitForSelector('.modal');
    let trapped = true; const modalTabs = [];
    for (let i = 0; i < 14; i++) { await page.keyboard.press('Tab'); const info = await page.evaluate(() => { const a = document.activeElement; return { inside: !!a && !!a.closest('.modal'), tag: a?.tagName, name: (a?.innerText || a?.getAttribute('aria-label') || a?.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 40) }; }); modalTabs.push(info); if (!info.inside) trapped = false; }
    await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached', timeout: 10000 }).catch(() => {});
    const afterEsc = await page.evaluate(() => ({ modal: !!document.querySelector('.modal'), active: (document.activeElement?.innerText || document.activeElement?.getAttribute('title') || '').trim().slice(0, 60), activeClass: String(document.activeElement?.className || '').slice(0, 60) }));
    const focusReturned = !afterEsc.modal && /New design|new-btn/i.test(afterEsc.active + ' ' + afterEsc.activeClass);
    check('new-design modal traps Tab, closes on Escape and returns focus to its trigger', trapped && focusReturned, JSON.stringify({ trapped, focusReturned, afterEsc, modalTabs: modalTabs.slice(0, 4) }));
    check('keyboard/modal audit had no console/page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }

  // -------------------------------------------------------------------------------------------
  // 5. Tablet 768x1024 + phone 390x844 touch compact sidebar open/select/collapse + phone focus panes
  // -------------------------------------------------------------------------------------------
  {
    const tabletCtx = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
    const tp = await tabletCtx.newPage(); const terr = []; tp.on('pageerror', e => terr.push(e.message));
    await tp.goto(base + '/', { waitUntil: 'domcontentloaded' }); await waitReady(tp);
    const t0 = await pageMetrics(tp);
    let tOpen = false, tSelect = false, tCollapsed = false;
    if (t0.sidebarCollapsed) {
      await tp.locator('button[title="Show project sidebar"]').click(); await tp.waitForTimeout(400);
      tOpen = await tp.locator('.sidebar').isVisible();
      await tp.locator('.project-item', { hasText: 'Modular workbench' }).first().click(); await tp.waitForTimeout(900); await waitReady(tp);
      const t1 = await pageMetrics(tp); tCollapsed = t1.sidebarCollapsed && t1.sidebarWidth === 0; tSelect = true;
    }
    await tp.screenshot({ path: path.join(shots, '84-r8-tablet-768x1024.png') });
    const tEnd = await pageMetrics(tp);
    check('768x1024 tablet starts with compact sidebar collapsed, opens, selects real project and auto-collapses with no overflow', t0.sidebarCollapsed && tOpen && tSelect && tCollapsed && tEnd.overflow <= 1 && terr.length === 0, JSON.stringify({ t0, tOpen, tSelect, tCollapsed, tEnd, errors: terr.slice(0, 2) }));
    await tabletCtx.close();

    const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pp = await phoneCtx.newPage(); const perr = []; pp.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) perr.push(m.text()); }); pp.on('pageerror', e => perr.push('PAGEERR ' + e.message));
    await pp.goto(base + '/', { waitUntil: 'domcontentloaded' }); await waitReady(pp);
    const p0 = await pageMetrics(pp);
    let pOpen = false, pSelect = false, pCollapsed = false, tapped = false;
    if (p0.sidebarCollapsed) {
      await pp.locator('button[title="Show project sidebar"]').tap(); await pp.waitForTimeout(450);
      pOpen = await pp.locator('.sidebar').isVisible();
      const target = pp.locator('.project-item', { hasText: 'Modular workbench' }).first();
      await target.tap(); tapped = true; await pp.waitForTimeout(900); await waitReady(pp);
      const p1 = await pageMetrics(pp); pCollapsed = p1.sidebarCollapsed && p1.sidebarWidth === 0;
      pSelect = tapped;
    }
    await pp.screenshot({ path: path.join(shots, '85-r8-phone-workspace.png') });
    // Guide / 3D / Results focus strip on phone.
    await pp.locator('.compact-pane-nav button', { hasText: 'Guide' }).tap(); await pp.waitForSelector('.design-guide'); await waitReady(pp);
    await pp.screenshot({ path: path.join(shots, '86-r8-phone-guide.png') });
    const guideVisible = await pp.locator('.design-guide').isVisible();
    await pp.locator('.compact-pane-nav button', { hasText: '3D view' }).tap(); await pp.waitForTimeout(700);
    const cbox = await pp.locator('.viewport3d-canvas canvas').boundingBox();
    await pp.screenshot({ path: path.join(shots, '87-r8-phone-canvas.png') });
    await pp.locator('.compact-pane-nav button', { hasText: 'Results' }).tap(); await pp.waitForTimeout(500);
    const resultsVisible = await pp.locator('.results-dock').isVisible();
    const revBefore = await pp.evaluate(async () => { const s = await (await fetch('/api/state')).json(); return s.projects.find(p => p.id === s.activeProjectId)?.revisionNumber; });
    await pp.locator('.compact-pane-nav button', { hasText: 'Guide' }).tap(); await pp.waitForSelector('.design-guide'); await pp.waitForTimeout(400);
    const revAfter = await pp.evaluate(async () => { const s = await (await fetch('/api/state')).json(); return s.projects.find(p => p.id === s.activeProjectId)?.revisionNumber; });
    const pEnd = await pageMetrics(pp);
    check('phone 390x844 touch opens/selects/collapses compact sidebar and uses Guide/3D/Results focus without overflow or revision change', p0.sidebarCollapsed && pOpen && tapped && pCollapsed && guideVisible && cbox && cbox.width >= 320 && cbox.height >= 230 && resultsVisible && revBefore === revAfter && pEnd.overflow <= 1 && pEnd.headerContained && perr.length === 0, JSON.stringify({ p0Collapsed: p0.sidebarCollapsed, pOpen, tapped, pCollapsed, guideVisible, canvas: cbox, resultsVisible, revBefore, revAfter, overflow: pEnd.overflow, headerContained: pEnd.headerContained, errors: perr.slice(0, 3) }));
    await phoneCtx.close();
  }

  // -------------------------------------------------------------------------------------------
  // 6. Offline HTML file: real save persistence across close/reopen, export ticks, duplicate/stale reconcile,
  //    and failed local storage.
  // -------------------------------------------------------------------------------------------
  {
    const target = await api('/api/state');
    const pid = workbench.id; await api(`/api/projects/${pid}/activate`, 'POST', {});
    const beforeProj = (await api(`/api/projects/${pid}/analysis`)).json;
    const freeze = await api(`/api/projects/${pid}/shopping/freeze`, 'POST', {});
    const htmlRes = await api('/api/shopping-revisions/' + encodeURIComponent(freeze.json.htmlFile));
    const offlineFile = path.join(offlineDir, freeze.json.htmlFile);
    fs.writeFileSync(offlineFile, htmlRes.text, 'utf8');
    const fileUrl = 'file:///' + offlineFile.replace(/\\/g, '/');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-r8-offline-profile-'));
    const exportedTicksPath = path.join(outDir, 'exported-ticks.json');
    let firstCtx, reopenedCtx;
    try {
      firstCtx = await chromium.launchPersistentContext(profile, { executablePath: CHROME, headless: true, args: ['--no-sandbox'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true });
      await firstCtx.setOffline(true);
      const p = await firstCtx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept(true));
      await p.goto(fileUrl, { waitUntil: 'load' });
      const bodyText = await p.locator('body').innerText();
      const initialStatus = await p.locator('#status').innerText();
      const boxes = p.locator('#list input[data-f="owned"]');
      const count = await boxes.count();
      check('exported frozen shopping HTML opens directly from local file offline with no server and self-contained controls', /shopping checklist/i.test(bodyText) && /FROZEN shopping revision/i.test(bodyText) && /Export ticks \(JSON\)/i.test(bodyText) && count > 1 && /Ticks are local to this device/i.test(initialStatus) && !/Saved offline/.test(initialStatus) && errs.length === 0, `boxes=${count} initialStatus="${initialStatus}" offline=true`);
      const owned = p.locator('#list input[data-f="owned"]').first(), packed = p.locator('#list input[data-f="packed"]').first();
      const key = await owned.getAttribute('data-k');
      if (await owned.isChecked()) await owned.uncheck(); await owned.check();
      if (await packed.isChecked()) await packed.uncheck(); await packed.check();
      await p.waitForFunction(() => /saved offline/i.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: 10000 });
      const savedStatus = await p.locator('#status').innerText();
      await p.screenshot({ path: path.join(shots, '87b-r8-offline-checklist-phone.png') });
      const layout = await pageMetrics(p);
      check('offline HTML tick actually saves in browser storage, shows truthful saved status, and phone layout has zero overflow', /saved offline for this revision/i.test(savedStatus) && layout.overflow <= 1, `status="${savedStatus}" overflow=${layout.overflow}`);
      await firstCtx.close(); firstCtx = null;
      // Reopen the same browser profile offline: ticks must survive.
      reopenedCtx = await chromium.launchPersistentContext(profile, { executablePath: CHROME, headless: true, args: ['--no-sandbox'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true });
      await reopenedCtx.setOffline(true);
      const p2 = await reopenedCtx.newPage(); p2.on('dialog', d => d.accept(true));
      await p2.goto(fileUrl, { waitUntil: 'load' });
      const persisted = await p2.locator('#list input[data-k="' + key + '"][data-f="owned"]').isChecked() && await p2.locator('#list input[data-k="' + key + '"][data-f="packed"]').isChecked();
      check('offline file tick state persists across full browser close/reopen without any network/app server', persisted === true, `key=${key} persisted=${persisted}`);
      const [dl] = await Promise.all([p2.waitForEvent('download'), p2.locator('#exportTicks').click()]);
      await dl.saveAs(exportedTicksPath);
      const exported = JSON.parse(fs.readFileSync(exportedTicksPath, 'utf8'));
      const exportBound = exported.format === 'buildworks-shopping-ticks' && exported.projectId === pid && exported.revisionNumber === freeze.json.revisionNumber && exported.fingerprint === freeze.json.fingerprint && exported.frozen === true && exported.ticks[key]?.owned === true && exported.ticks[key]?.packed === true;
      check('offline Export ticks downloads revision/fingerprint-bound JSON from actual checked state', exportBound, `format=${exported.format} rev=${exported.revisionNumber} fp=${exported.fingerprint} keyPresent=${!!exported.ticks[key]}`);
      await reopenedCtx.close(); reopenedCtx = null;
      // Reconcile once, exact retry duplicate, stale revision refused, real UI state updated.
      const rev0 = freeze.json.revisionNumber;
      const r1 = await api(`/api/projects/${pid}/shopping/reconcile`, 'POST', exported);
      const rev1 = r1.status === 200 ? r1.json?.project?.revisionNumber : -1;
      const r2 = await api(`/api/projects/${pid}/shopping/reconcile`, 'POST', exported);
      const qty = (await api(`/api/projects/${pid}/analysis`)).json;
      const stale = { ...exported, revisionNumber: exported.revisionNumber + 1 };
      const rs = await api(`/api/projects/${pid}/shopping/reconcile`, 'POST', stale);
      const revAfterStale = (await api('/api/state')).json.projects.find(x => x.id === pid).revisionNumber;
      const tickState = (await api('/api/state')).json.projects.find(x => x.id === pid).progress.shopping[key];
      check('offline ticks reconcile once into shopping state; exact retry duplicate; stale revision refused without applying', r1.status === 200 && r1.json?.duplicate === false && rev1 === rev0 + 1 && r2.status === 200 && r2.json?.duplicate === true && rs.status === 409 && revAfterStale === rev1 && tickState?.owned === true && tickState?.packed === true, `first=${r1.status} rev=${rev0}->${rev1} retryDup=${r2.json?.duplicate} staleStatus=${rs.status} revStable=${revAfterStale === rev1}`);
      // Failed local storage: read throws -> explicit warning; click cannot save -> warning to export now; export still works.
      const failCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
      const fp = await failCtx.newPage(); await fp.addInitScript(() => { Storage.prototype.getItem = function () { throw new DOMException('blocked', 'SecurityError'); }; Storage.prototype.setItem = function () { throw new DOMException('quota', 'QuotaExceededError'); }; });
      await fp.goto(fileUrl, { waitUntil: 'load' });
      const failInit = await fp.locator('#status').innerText();
      const fbox = fp.locator('#list input[data-f="packed"]').first(); const fkey = await fbox.getAttribute('data-k');
      if (await fbox.isChecked()) await fbox.uncheck(); await fbox.check();
      const failAfter = await fp.locator('#status').innerText();
      const failDownload = path.join(outDir, 'exported-ticks-failed-storage.json');
      const [dlFail] = await Promise.all([fp.waitForEvent('download'), fp.locator('#exportTicks').click()]);
      await dlFail.saveAs(failDownload);
      const failExported = JSON.parse(fs.readFileSync(failDownload, 'utf8'));
      check('failed local storage reports explicit warning rather than false saved state and still exports current ticks', /could not be read|could not save/i.test(failInit) && /could not save locally/i.test(failAfter) && failExported.ticks[fkey]?.packed === true && typeof failExported.fingerprint === 'string', `initialWarning=${/could not be read|could not save/i.test(failInit)} afterWarning=${/could not save locally/i.test(failAfter)} exportedKey=${!!failExported.ticks[fkey]}`);
      await failCtx.close();
      ev.offline = { file: path.relative(process.cwd(), offlineFile), frozenBase: freeze.json.base, key, savedStatus, persisted, exportedTicksPath: path.relative(process.cwd(), exportedTicksPath), reconcile: { firstStatus: r1.status, rev0, rev1, retryDuplicate: r2.json?.duplicate, staleStatus: rs.status, revAfterStale }, failedStorageWarning: failAfter };
    } finally { try { await firstCtx?.close(); } catch { /* ignore */ } try { await reopenedCtx?.close(); } catch { /* ignore */ } fs.rmSync(profile, { recursive: true, force: true }); }
  }

  // -------------------------------------------------------------------------------------------
  // 7. Real Chromium PDF generation + print CSS calibration check (physical ruler print remains HOLD)
  // -------------------------------------------------------------------------------------------
  {
    await api(`/api/projects/${roofProject.id}/activate`, 'POST', {});
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage(); const errors = [];
    page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
    // 1:1 rafter template is currently HELD by modeled roof deck/seam findings: the held notice must propagate,
    // and no calibration bar/cutting template may be offered.
    await page.goto(base + `/api/projects/${roofProject.id}/roof/rafter-template?side=right`, { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' }); await page.waitForTimeout(350);
    const templateHeld = await page.evaluate(() => ({ heldAttr: document.body.getAttribute('data-rafter-template-held'), text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 240), calibBars: document.querySelectorAll('.calib .bar').length, svgTemplates: document.querySelectorAll('svg.template').length }));
    const templateHeldOk = templateHeld.heldAttr === 'right' && /Rafter template held/i.test(templateHeld.text) && /not for cutting/i.test(templateHeld.text) && templateHeld.calibBars === 0 && templateHeld.svgTemplates === 0;
    const templatePdf = path.join(outDir, 'rafter-template-held.pdf');
    await page.pdf({ path: templatePdf, printBackground: true, preferCSSPageSize: true });
    await page.emulateMedia({ media: 'screen' }); await page.screenshot({ path: path.join(shots, '90-r8-rafter-template-held.png'), fullPage: false });
    // Physical-size print calibration on real cut labels: CSS absolute inches must equal 96 CSS px/in under print media;
    // generated Letter PDF pages must have 612x792 pt MediaBox (8.5x11 in at 72 pt/in).
    const labelsPage = await ctx.newPage(); const lerr = []; labelsPage.on('pageerror', e => lerr.push(e.message));
    await labelsPage.goto(base + `/api/projects/${roofProject.id}/labels`, { waitUntil: 'load' });
    await labelsPage.emulateMedia({ media: 'print' }); await labelsPage.waitForTimeout(350);
    const cal = await labelsPage.evaluate(() => {
      const card = document.querySelector('.cut-label'); const tb = document.querySelector('.toolbar'); const r = card?.getBoundingClientRect();
      return { cardCount: document.querySelectorAll('.cut-label').length, cardWidth: r?.width, cardHeight: r?.height, expectedWidth: 3.55 * 96, expectedHeight: 1.02 * 96, toolbarDisplay: tb ? getComputedStyle(tb).display : null, release: document.querySelector('[data-release]')?.getAttribute('data-release') ?? null };
    });
    const labelsCalibrated = cal.cardCount >= 1 && Math.abs(cal.cardWidth - cal.expectedWidth) < 0.8 && Math.abs(cal.cardHeight - cal.expectedHeight) < 0.8 && cal.toolbarDisplay === 'none';
    const labelsPdf = path.join(outDir, 'cut-labels.pdf');
    await labelsPage.pdf({ path: labelsPdf, printBackground: true, preferCSSPageSize: true });
    // Main print drawing set.
    const printPage = await ctx.newPage(); const perr = []; printPage.on('pageerror', e => perr.push(e.message));
    await printPage.goto(base + `/api/projects/${roofProject.id}/print`, { waitUntil: 'load' });
    const printPdf = path.join(outDir, 'drawing-set-print.pdf');
    await printPage.pdf({ path: printPdf, printBackground: true, preferCSSPageSize: true });
    const pdfInfo = (file) => {
      const b = fs.readFileSync(file); const s = b.toString('latin1');
      const boxes = [...s.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map(m => [Number(m[1]), Number(m[2])]);
      const pages = (s.match(/\/Type\s*\/Page\b/g) || []).length;
      return { bytes: b.length, header: s.slice(0, 8), pages, mediaBoxes: [...new Set(boxes.map(x => x.join('x')))].slice(0, 4), rawPageCountRegex: pages };
    };
    const tPdf = pdfInfo(templatePdf), lPdf = pdfInfo(labelsPdf), pPdf = pdfInfo(printPdf);
    const printPageBox = await printPage.evaluate(() => ({ title: document.title, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, pageCountText: document.querySelectorAll('.sheet').length, hasCalibration: /calibration/i.test(document.body.innerText) }));
    check('roof holds propagate into the 1:1 rafter template: held notice/PDF generated, no calibration bar or cut template offered', templateHeldOk && tPdf.header.startsWith('%PDF-') && tPdf.pages >= 1 && tPdf.bytes > 1000, JSON.stringify({ templateHeld, templatePdf: tPdf }));
    check('cut-label print CSS maps absolute inches at 96 px/in (3.55 x 1.02 in cards) and hides print toolbar', labelsCalibrated, JSON.stringify(cal));
    check('real Windows Chromium generated valid Letter/landscape PDFs for cut labels and drawing set with expected MediaBoxes/pages', lPdf.header.startsWith('%PDF-') && lPdf.pages >= 1 && lPdf.mediaBoxes.some(b => b === '612x792') && lPdf.bytes > 1000 && pPdf.header.startsWith('%PDF-') && pPdf.pages >= 1 && pPdf.mediaBoxes.some(b => /^(612x792|792x612)$/.test(b)) && pPdf.bytes > 10000 && lerr.length === 0 && perr.length === 0, JSON.stringify({ labels: lPdf, drawingSet: pPdf, printPageBox, errors: [...lerr, ...perr].slice(0, 2) }));
    ev.pdf = { templateHeld: { ...templateHeld, ...tPdf, file: path.relative(process.cwd(), templatePdf) }, cutLabels: { ...lPdf, calibration: cal, file: path.relative(process.cwd(), labelsPdf) }, drawingSet: { ...pPdf, file: path.relative(process.cwd(), printPdf) }, physicalPrinterRuler: 'HOLD — no physical printer/ruler measurement in this automated Windows session' };
    await ctx.close();
  }

  ev.finishedAt = new Date().toISOString();
  ev.passed = Object.values(ev.checks).filter(x => x.ok).length;
  ev.failed = failures;
  fs.writeFileSync(path.join(outDir, 'browser-audit.json'), JSON.stringify(ev, null, 2));
  console.log(`\nWindows browser audit: ${ev.passed}/${Object.keys(ev.checks).length} checks passed; failed=${failures.length ? failures.join(', ') : 'none'}`);
  if (failures.length) process.exitCode = 1;
} catch (e) {
  ev.fatal = e?.stack || String(e); ev.failed = failures;
  try { fs.writeFileSync(path.join(outDir, 'browser-audit.json'), JSON.stringify(ev, null, 2)); } catch { /* ignore */ }
  console.error('BROWSER AUDIT FATAL', e);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch { /* ignore */ }
}
