import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Store } from '../src/server/store';
import { createApp } from '../src/server/index';
import { createExportBundle } from '../src/server/exports';
import { createEmptyProject, createProjectFromBlueprint } from '../src/engine/templates';
import { buildDefaultCatalog, defaultInventory } from '../src/engine/catalog';
import { analyzeProject } from '../src/engine/analyze';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { analysisInputFingerprint, releaseSummary } from '../src/engine/readiness';
import { buildObj, buildPrintHtml, buildProjectJson, buildReportMarkdown, shoppingChecklistMarkdown, cutListCsv, cutMapCsv, shoppingCsv } from '../src/engine/reports';
import { renderCutLabelsHtml, renderCutWorkflowHtml, renderFloorLayoutTiledHtml } from '../src/engine/printables';
import { buildPortableChecklistHtml, shoppingFingerprint } from '../src/engine/portableChecklist';
import { renderPlanSvg } from '../src/engine/drawings';
import { answerProjectQuestion } from '../src/engine/qa';

const notice = /NO VERIFIED SHOPPING OR FABRICATION RELEASE/;

describe('Round 7 readiness and evidence boundaries', () => {
  it('reports applicability honestly and permits only scoped arithmetic verification, not fabrication approval', () => {
    const inventory = defaultInventory(), catalog = buildDefaultCatalog();
    const empty = analyzeWithoutSearch(createEmptyProject(), inventory, catalog);
    expect(empty.readiness.find(r => r.label === 'Operation')?.state).toBe('not-applicable');
    expect(empty.deliverables.canReleaseShopping).toBe(false);
    expect(empty.deliverables.canReleaseFabrication).toBe(false);
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Draft shed' });
    const a = analyzeWithoutSearch(p, inventory, catalog);
    expect(a.roof?.readiness.ready).toBe(false);
    expect(a.inventory.cutList.length).toBeGreaterThan(0);
    expect(a.inventory.purchases.length).toBeGreaterThan(0);
    expect(a.deliverables.canDraftShopping).toBe(true);
    expect(a.deliverables.canReleaseShopping).toBe(false);
    expect(a.deliverables.canReleaseFabrication).toBe(false);
    for (const label of ['Fit', 'Cutting', 'Assembly', 'Shopping']) {
      const row = a.readiness.find(x => x.label === label)!;
      expect(row.applicable, label).toBe(true);
      expect(row.state, label).toBe('blocked');
      expect(row.reasons.length, label).toBeGreaterThan(0);
    }
    expect(releaseSummary(a)).toMatch(notice);
  });

  it('retains every draft quantity and material row, propagates held status through all print/export formats and AI', async () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular', name: 'Readiness draft' });
    const a = analyzeProject(p, defaultInventory(), buildDefaultCatalog());
    expect(a.inputFingerprint).toBeTruthy();
    expect(a.inventory.cutList.length).toBeGreaterThan(0);
    for (const body of [
      buildReportMarkdown(p,a), shoppingChecklistMarkdown(p,a), buildPrintHtml(p,a), buildObj(p,a),
      renderCutLabelsHtml(p,a), renderCutWorkflowHtml(p,a), renderFloorLayoutTiledHtml(p,a),
      buildPortableChecklistHtml(p,a,{frozen:true}), renderPlanSvg(p,a),
    ]) expect(body).toMatch(notice);
    expect(cutListCsv(a).split('\r\n').length).toBe(a.inventory.cutList.length + 1);
    expect(cutListCsv(a)).toContain('DRAFT - NO FABRICATION RELEASE');
    expect(cutMapCsv(a)).toContain('DRAFT - NO FABRICATION RELEASE');
    expect(shoppingCsv(p,a)).toContain('DRAFT - NO SHOPPING RELEASE');
    const json = JSON.parse(buildProjectJson(p,a));
    expect(json.analysisDigest.readiness).toEqual(a.readiness);
    expect(json.analysisDigest.inputFingerprint).toBe(a.inputFingerprint);
    expect(answerProjectQuestion(p,a,'Is this ready to buy or fabricate?').answer).toMatch(notice);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'bw-r7-export-'));
    try {
      const bundle = await createExportBundle(p,a,dir,{folderName:'readiness'});
      expect(fs.readFileSync(path.join(bundle.path,'README.txt'),'utf8')).toMatch(notice);
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  });

  it('rejects stale audit, preview commit, print, save, and freeze evidence when source or sourcing changes', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'bw-r7-evidence-'));
    const store = new Store(tmp,{dataDir:path.join(tmp,'data')});
    const p = store.state.projects.find(x=>x.blueprintId==='workbench.modular')!;
    const app = createApp(store);
    const server = app.listen(0,'127.0.0.1');
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/projects/${p.id}`;
    const jsonReq = (route:string,method:string,body:unknown)=>fetch(base+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const ctx = async () => (await fetch(base+'/analysis-context')).json() as Promise<{ revisionNumber:number,inputFingerprint:string }>;
    const params = (c:Awaited<ReturnType<typeof ctx>>) => ({ expectedRevision:c.revisionNumber, expectedInputFingerprint:c.inputFingerprint });
    const query = (c:Awaited<ReturnType<typeof ctx>>) => `?revision=${c.revisionNumber}&inputFingerprint=${encodeURIComponent(c.inputFingerprint)}`;
    try {
      const old = await ctx();
      const actual = await (await fetch(base+'/analysis')).json();
      expect(actual.inputFingerprint).toBe(old.inputFingerprint);
      const f = await jsonReq('/shopping/freeze','POST',params(old));
      expect(f.ok).toBe(true);
      const freeze = await f.json();
      expect(freeze.state).toBe('draft-held');
      expect(freeze.canReleaseShopping).toBe(false);
      const frozenPath = path.join(store.dataDir,'shopping-revisions',freeze.jsonFile);
      const oldFrozen = fs.readFileSync(frozenPath,'utf8');
      const stored = JSON.parse(oldFrozen);
      expect(stored.inputFingerprint).toBe(old.inputFingerprint);
      expect(stored.canReleaseFabrication).toBe(false);
      const audit = await (await fetch(base+'/audit'+query(old))).json();
      expect(audit.scope).toBe('committed-packet-only');
      expect(audit.release.canReleaseFabrication).toBe(false);
      expect(audit.inputFingerprint).toBe(old.inputFingerprint);
      const pr = await jsonReq('/preview','POST',{...params(old), operations:[{op:'rename',name:'Preview name only'}]});
      const preview = await pr.json();
      expect(pr.status, JSON.stringify(preview).slice(0,500)).toBe(201);
      expect(preview.committed).toBe(false);
      expect(preview.analysis.inputFingerprint).not.toBe(old.inputFingerprint);
      // An ordinary catalogue edit changes sourcing evidence without touching the project revision.
      store.state.catalog[0] = {...store.state.catalog[0], name:store.state.catalog[0].name+' changed'};
      const changed = await ctx();
      expect(changed.revisionNumber).toBe(old.revisionNumber);
      expect(changed.inputFingerprint).not.toBe(old.inputFingerprint);
      expect((await fetch(base+'/audit'+query(old))).status).toBe(409);
      expect((await fetch(base+'/labels'+query(old))).status).toBe(409);
      expect((await jsonReq('/shopping/freeze','POST',params(old))).status).toBe(409);
      expect((await jsonReq('/preview/'+preview.token+'/commit','POST',{})).ok).toBe(false);
      expect((await jsonReq('','PUT',{baseRevision:p.revisionNumber-1,project:{name:'Stale save'}})).status).toBe(409);
      expect((await jsonReq('','PUT',{baseRevision:p.revisionNumber,project:{design:{nodes:null}}})).ok).toBe(false);
      expect((await ctx()).revisionNumber).toBe(old.revisionNumber);
      const second = await (await jsonReq('/shopping/freeze','POST',params(changed))).json();
      expect(second.jsonFile).not.toBe(freeze.jsonFile);
      expect(second.inputFingerprint).toBe(changed.inputFingerprint);
      expect(fs.readFileSync(frozenPath,'utf8')).toBe(oldFrozen);
      expect(analysisInputFingerprint({...p,name:p.name+' edited'},store.state.inventory,store.state.catalog)).not.toBe(changed.inputFingerprint);
      expect(shoppingFingerprint(p,actual)).not.toBe(shoppingFingerprint(p, await (await fetch(base+'/analysis')).json()));
    } finally { await new Promise<void>(resolve=>server.close(()=>resolve())); fs.rmSync(tmp,{recursive:true,force:true}); }
  }, 45000);
});
