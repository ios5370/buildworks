import { describe, expect, it } from 'vitest';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeProject } from '../src/engine/analyze';
import { applyOperations } from '../src/engine/operations';
import { buildDeck, DECK_DEFAULTS } from '../src/engine/components/deck';
import { cutListCsv, shoppingCsv } from '../src/engine/reports';

describe('Round 7 deck support concept',()=>{
  it('regenerates actual solid and stock identities with identical deck surface when switching support concept',()=>{
    const p=createProjectFromBlueprint({blueprintId:'deck.framed'});
    const node=p.design.nodes.find(n=>n.type==='deck.framed')!;
    const catalog=buildDefaultCatalog();
    const a=analyzeProject(p,[],catalog);
    const attached=applyOperations(p,[{op:'setNodeParam',nodeId:node.id,key:'support',value:'attached'}]).project;
    const b=analyzeProject(attached,[],catalog);
    const surface=(s:typeof a)=>s.scene.solids.filter(x=>/^Deck board /.test(x.name)).map(x=>({center:x.center,size:x.size}));
    expect(surface(a)).toEqual(surface(b));
    expect(surface(a)).toHaveLength(17);
    expect(surface(a)[0].size).toEqual([120,1.5,5.5]);
    const count=(s:typeof a,needle:RegExp)=>s.scene.solids.filter(x=>needle.test(x.name)).length;
    expect(count(a,/independent post/)).toBe(6);
    expect(count(b,/independent post/)).toBe(3);
    expect(count(a,/beam ply/)).toBe(4);
    expect(count(b,/beam ply/)).toBe(2);
    expect(count(a,/House ledger/)).toBe(0);
    expect(count(b,/House ledger/)).toBe(1);
    expect(p.site).toEqual(attached.site);
    expect(a.issues.find(x=>x.code==='deck.connection-schedule')?.data?.ledgerJoistSeats).toBe(0);
    expect(b.issues.find(x=>x.code==='deck.connection-schedule')?.data?.ledgerJoistSeats).toBe(9);
    for(const design of [a,b]){
      expect(design.scene.errors).toHaveLength(0);
      expect(design.inventory.unmakeable).toHaveLength(0);
      expect(design.inventory.cutList.find(r=>r.nominal==='6x6')?.width).toBe(5.5);
      expect(design.scene.parts.length).toBe(design.scene.solids.length);
      expect(design.scene.parts.every(x=>x.stock.kind==='linear' && x.stock.material==='treated-lumber')).toBe(true);
      expect(design.inventory.purchases.some(x=>x.requestedKey.includes('6x6') && x.unitPrice===null)).toBe(true);
      expect(design.deliverables.canDraftShopping).toBe(true);
      expect(design.deliverables.canReleaseShopping).toBe(false);
      expect(design.deliverables.canReleaseFabrication).toBe(false);
      expect(design.readiness.find(x=>x.label==='Structure and site')?.state).toBe('unverified');
      expect(cutListCsv(design)).toContain('DRAFT - NO FABRICATION RELEASE');
    }
    expect(shoppingCsv(p,a)).toContain('6x6');
    const all=a.scene.solids;
    const bottoms=all.filter(x=>/independent post/.test(x.name));
    const beams=all.filter(x=>/beam ply/.test(x.name));
    for(const post of bottoms){
      expect(beams.some(beam=>Math.abs(beam.center[1]-beam.size[1]/2 - (post.center[1]+post.size[1]/2))<1e-8 && Math.abs(beam.center[2]-post.center[2])<post.size[2]/2)).toBe(true);
    }
  });
  it('rejects unsupported dimensions and malformed support choices, without silently generating another deck',()=>{
    const p=createProjectFromBlueprint({blueprintId:'deck.framed'});
    const ctx={project:p,componentId:'test',rootNodeId:'test',componentName:'deck'};
    for(const patch of [{boardCount:11.5},{width:1000},{height:NaN},{support:'magic'},{postCount:0,postsPerBeam:0}]){
      const r=buildDeck({...DECK_DEFAULTS,...patch},ctx);
      expect(r.solids).toHaveLength(0);
      expect(r.parts).toHaveLength(0);
      expect(r.checks.some(c=>c.code==='deck.invalid'&&c.severity==='error')).toBe(true);
    }
    const r=buildDeck({...DECK_DEFAULTS,boardCount:24,boardGap:0.375,width:140,height:26,postsPerBeam:4},ctx);
    expect(r.solids.length).toBeGreaterThan(0);
    expect(r.solids.every(x=>x.size.every(v=>v>0))).toBe(true);
    expect(r.parts.every(x=>x.qty===1)).toBe(true);
  });
});
