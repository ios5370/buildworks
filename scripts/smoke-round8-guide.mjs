import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const base=process.argv[2] || 'http://127.0.0.1:8808';
const output=process.env.BUILDWORKS_GUIDE_EVIDENCE || path.resolve('docs','round-8','guide-evidence');
fs.mkdirSync(output,{recursive:true});
const report=[];
const check=(title,ok,detail='') => {report.push({title,ok:!!ok,detail});console.log(`${ok?'PASS':'FAIL'} ${title}${detail?' — '+detail:''}`);if(!ok)process.exitCode=1};
const browser=await chromium.launch({executablePath:process.env.BUILDWORKS_CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:1366,height:768},acceptDownloads:true});
const page=await ctx.newPage(), errors=[];
page.on('pageerror', e=>errors.push(e.message));
page.on('dialog',d=>d.accept());
const readState=()=>page.evaluate(async()=>{const s=await (await fetch('/api/state')).json();return {s,p:s.projects.find(p=>p.id===s.activeProjectId)}});
const capture=async(name)=>{await page.screenshot({path:path.join(output,name+'.png')})};
const waitGuide=()=>page.waitForSelector('.design-guide',{timeout:30000});
const waitReady=()=>page.waitForFunction(()=>!document.querySelector('.recomputing')&&!document.querySelector('.vp-loading')&&!!document.querySelector('.status-pills .status-pill'),null,{timeout:45000});
const waitRev=async(n)=>{await page.waitForFunction(async n=>{const s=await (await fetch('/api/state')).json();return s.projects.find(p=>p.id===s.activeProjectId)?.revisionNumber===n},n,{timeout:45000});await waitReady()};
try {
  await page.goto(base,{waitUntil:'networkidle'});await waitReady();
  check('existing project offers a Guide while retaining ordinary Design controls',await page.locator('.mode-bar .guide-mode-tab').count()===1 && await page.locator('.mode-group button',{hasText:'Design'}).count()===1);
  await page.locator('.sidebar .new-btn').click();await page.waitForSelector('.modal');
  check('new design offers a genuinely blank starter and editable familiar templates',await page.locator('.new-guide-start').count()===1&&await page.locator('.bp-card').count()>=4);
  await page.locator('.new-top input').fill('R8 guided novice workshop');await page.locator('.new-guide-start button').click();await waitGuide();await waitReady();
  let {p}=await readState();const baseRev=p.revisionNumber;
  check('blank project has no components and opens the guided brief',p.blueprintId==='empty'&&p.design.nodes.length===0&&await page.locator('.guide-next').innerText().then(s=>s.includes('Measure your space first')));
  check('empty projects do not display misleading all-clear structural or purchase status cards',await page.locator('.validation-body .status-grid').count()===0&&await page.locator('.validation-body').innerText().then(t=>t.includes('No modeled components to review yet')));
  await capture('01-blank-guide');
  await page.locator('#guide-width').fill('');await page.locator('.guide-group button',{hasText:'Preview measured brief'}).click();
  check('blank measurement rejected with explanatory message',await page.locator('#guide-width-error').count()===1 && (await readState()).p.revisionNumber===baseRev && await page.locator('.preview-banner').count()===0);
  await page.locator('#guide-width').fill('12 ft');await page.locator('#guide-depth').fill('3000 mm');await page.locator('#guide-height').fill('8 ft');await page.locator('#guide-budget').fill('350');
  await page.locator('.guide-group button',{hasText:'Preview measured brief'}).click();await page.waitForSelector('.preview-banner',{timeout:30000});
  check('preview is explicit and does not change the live revision', (await readState()).p.revisionNumber===baseRev && await page.locator('.preview-banner').innerText().then(x=>x.includes('NOT COMMITTED')));
  await capture('02-brief-preview');
  await page.locator('.preview-banner button',{hasText:'Discard preview'}).click();await page.waitForSelector('.preview-banner',{state:'detached',timeout:30000});
  check('discard keeps the live project and measured fields available for correction',(await readState()).p.space.width!==144 && await page.locator('#guide-width').inputValue()==='12 ft');
  await page.locator('.guide-group button',{hasText:'Preview measured brief'}).click();await page.waitForSelector('.preview-banner',{timeout:30000});
  await page.locator('.preview-banner button',{hasText:'Commit preview'}).click();await waitRev(baseRev+1);
  p=(await readState()).p;
  check('commit creates exactly one revision with precise converted dimensions and budget',p.space.width===144&&Math.abs(p.space.depth-3000/25.4)<1e-8&&p.space.height===96&&p.preferences.budget===350,JSON.stringify(p.space));
  await page.locator('.guide-next button').click();await page.waitForSelector('.add-comp-grid');await page.locator('.add-comp-card',{hasText:'Modular workbench'}).first().click();await waitRev(baseRev+2);
  p=(await readState()).p;
  check('guided add uses the real component operation and derived geometry',p.design.nodes.some(n=>n.type==='workbench.modular')&&await page.locator('.viewport3d-wrap').getAttribute('data-outlined-solids').then(v=>Number(v)>0));
  await page.locator('.guide-mode-tab').click();await waitGuide();await page.locator('.guide-group summary',{hasText:'Shape the design'}).click();await page.locator('.guide-group button',{hasText:'Edit dimensions'}).click();
  check('guide hands off to editable design controls',await page.locator('.module-card').count()>0&&await page.locator('.inspector-tabs button.on').innerText().then(x=>/Design/.test(x)));
  await page.locator('.vp-camera-bar button',{hasText:'Find part'}).click();await page.waitForSelector('.vp-part-picker');const pick=page.locator('.vp-part-choice').first();const picked=(await pick.locator('strong').innerText()).trim();await pick.click();await page.waitForSelector('.selection-panel');
  check('keyboard-friendly part finder selects an actual solid in the inspector',await page.locator('.selection-panel').innerText().then(x=>x.includes(picked))&&await page.locator('.stage').getAttribute('data-selected-solid').then(x=>!!x));
  await capture('03-selected-part');
  await page.locator('.guide-mode-tab').click();await waitGuide();await page.locator('.guide-group summary',{hasText:'Shape the design'}).click();await page.locator('.guide-group button',{hasText:'Add existing objects'}).click();
  await page.locator('.add-card .add-row select').first().selectOption({index:0});await page.locator('.add-card .add-row button',{hasText:'Add'}).first().click();await waitRev(baseRev+3);
  p=(await readState()).p;check('existing obstacle is a separate real model input',p.existingObjects.length===1);
  await page.locator('.top-actions button[title="Undo (revision stack)"]').click();await page.waitForFunction(async()=>{const s=await (await fetch('/api/state')).json();return s.projects.find(p=>p.id===s.activeProjectId)?.existingObjects.length===0},null,{timeout:30000});await waitReady();
  check('undo restores the prior modeled state rather than a mock display',(await readState()).p.existingObjects.length===0);
  await page.locator('.top-actions button[title="Redo"]').click();await page.waitForFunction(async()=>{const s=await (await fetch('/api/state')).json();return s.projects.find(p=>p.id===s.activeProjectId)?.existingObjects.length===1},null,{timeout:30000});await waitReady();
  check('redo restores the obstacle and corresponding analysis',(await readState()).p.existingObjects.length===1);
  await page.locator('.guide-mode-tab').click();await waitGuide();await page.locator('.guide-group summary',{hasText:'Materials & shopping'}).click();await page.locator('.guide-group button',{hasText:'Shopping checklist'}).click();
  check('shopping opens the real draft and leaves readiness visible',await page.locator('.purchase-tools').count()===1&&await page.locator('.results-tabs button.on').innerText().then(x=>x.includes('Purchases')));
  await capture('04-shopping-draft');
  await page.locator('.guide-mode-tab').click();await waitGuide();
  await page.setViewportSize({width:1093,height:614});await page.waitForTimeout(800);
  const laptop=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,guide:!!document.querySelector('.design-guide')?.getClientRects().length}));
  check('125%-equivalent viewport keeps guide reachable without document overflow',laptop.scroll<=laptop.viewport+1&&laptop.guide,JSON.stringify(laptop));
  await capture('05-guide-laptop');
  await page.setViewportSize({width:390,height:844});await page.reload({waitUntil:'networkidle'});await waitReady();
  await page.locator('.guide-mode-tab').click();await waitGuide();
  const mobile=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,guide:!!document.querySelector('.design-guide')?.getClientRects().length,sidebar:getComputedStyle(document.querySelector('.sidebar')).display}));
  check('phone viewport has usable guide and no stuck sidebar or horizontal document overflow',mobile.scroll<=mobile.viewport+1&&mobile.guide&&mobile.sidebar==='none',JSON.stringify(mobile));
  await capture('06-guide-phone');
  await page.locator('.project-actions-compact button').click();
  check('phone project menu keeps print/fork/export actions reachable without clipping',await page.locator('#project-extra-actions').isVisible()&&await page.locator('#project-extra-actions button[title="Fork this project"]').isVisible()&&await page.locator('#project-extra-actions button[title="Export complete revision-stamped bundle"]').isVisible());
  await page.locator('.project-actions-compact button').click();

  await page.locator('.compact-pane-nav button',{hasText:'3D view'}).click();
  await page.waitForTimeout(600);
  const canvas=await page.locator('.viewport3d-canvas canvas').boundingBox();
  check('phone focus switches to a usable real 3D canvas',!!canvas&&canvas.width>=320&&canvas.height>=230,JSON.stringify(canvas));
  await capture('06a-phone-canvas');
  await page.locator('.compact-pane-nav button',{hasText:'Results'}).click();
  check('phone can focus results without scrolling through the canvas',await page.locator('.results-dock').isVisible()&&!(await page.locator('.viewport').isVisible()));
  await page.locator('.compact-pane-nav button',{hasText:'Guide'}).click();await waitGuide();
  check('phone returns to guide without changing the revision',(await readState()).p.existingObjects.length===1&&await page.locator('.design-guide').isVisible());
  // Exercise the actual noncommitting conversation route rather than a UI-only mock.
  await page.setViewportSize({width:1366,height:768});
  if ((await page.locator('.sidebar').count())===0 || !(await page.locator('.sidebar').isVisible())) {
    await page.locator('button[title="Show project sidebar"]').click();
  }
  await page.locator('.project-item',{hasText:'Detached storage shed'}).first().click();await waitReady();
  const before=(await readState()).p;
  const beforeDepth=before.design.nodes.find(n=>n.type==='shed.gable').params.depth;
  await page.locator('.conv-toggle').click();
  await page.locator('.conv-input textarea').fill('What if make it two feet longer, retain no-rip rule and show only what changed?');
  await page.locator('.conv-input button').click();
  await page.waitForSelector('.preview-banner',{timeout:60000});
  const previewState=(await readState()).p;
  check('explicit what-if chat is staged without editing the saved project',previewState.id===before.id&&previewState.revisionNumber===before.revisionNumber&&previewState.design.nodes.find(n=>n.type==='shed.gable').params.depth===beforeDepth&&await page.locator('.preview-banner').innerText().then(t=>t.includes('NOT COMMITTED')));
  await capture('07-chat-proposal');
  const previewText=await page.locator('[data-live-dim-summary]').innerText();
  check('chat proposal shows real staged geometry wider than the original depth',previewText.includes('PREVIEW')&&previewText.includes('×'+((beforeDepth+24)/12)+' ft'),previewText);
  await page.locator('.preview-banner button',{hasText:'Discard preview'}).click();await page.waitForSelector('.preview-banner',{state:'detached',timeout:30000});await waitReady();
  check('discard hypothetical leaves independent original geometry unchanged',(await readState()).p.design.nodes.find(n=>n.type==='shed.gable').params.depth===beforeDepth);
  // Simulate a lost connection without allowing the first request to reach the
  // isolated backend; user retry must preserve the exact same intent identity.
  const attempts=[];
  await page.route('**/api/projects/*/chat',async route=>{
    const data=route.request().postDataJSON();
    attempts.push(data);
    if(attempts.length===1) await route.abort('connectionreset');
    else await route.continue();
  });
  await page.locator('.conv-toggle').click();
  const retryText='What if make it two feet longer, retain no-rip rule and show only what changed?';
  await page.locator('.conv-input textarea').fill(retryText);
  await page.locator('.conv-input button').click();
  await page.waitForFunction(()=>document.querySelector('.toast')?.textContent?.includes('Review the refreshed saved revision'),null,{timeout:30000});
  await page.waitForFunction(()=>!document.querySelector('.conv-input button')?.disabled,null,{timeout:30000});
  check('failed chat keeps the exact pending user intent',await page.locator('.conv-input textarea').inputValue()===retryText && attempts.length===1);
  await page.locator('.conv-input button').click();await page.waitForSelector('.preview-banner',{timeout:60000});
  check('deliberate retry reuses UUID and exact bound revision',attempts.length===2&&/^[0-9a-f-]{36}$/i.test(attempts[0].requestId)&&attempts[0].requestId===attempts[1].requestId&&attempts[0].expectedRevision===attempts[1].expectedRevision&&attempts[0].expectedInputFingerprint===attempts[1].expectedInputFingerprint,JSON.stringify(attempts.map(x=>({id:x.requestId,rev:x.expectedRevision}))));
  await page.unroute('**/api/projects/*/chat');
  await page.locator('.preview-banner button',{hasText:'Discard preview'}).click();await page.waitForSelector('.preview-banner',{state:'detached',timeout:30000});


  check('no browser page errors',errors.length===0,errors.join('; '));
}catch(e){check('guided browser journey completed',false,e.stack||String(e));await capture('failure').catch(()=>{});}
finally{fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));await browser.close();}
