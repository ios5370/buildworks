import { describe, expect, it } from 'vitest';
import { briefFromProject, buildBriefOperations, guideFindings, parseMeasurement } from '../src/web/guidedBrief';
import { createEmptyProject, createProjectFromBlueprint } from '../src/engine/templates';
import type { Analysis } from '../src/engine/types';

describe('guided brief uses validated tape measurements, not number coercion',()=>{
  it('parses mixed inch fractions, feet + inches, metric and decimals without rounding',()=>{
    expect(parseMeasurement('36 1/2')).toBe(36.5);
    expect(parseMeasurement('1/16')).toBe(0.0625);
    expect(parseMeasurement('6’ 2 1/4”')).toBe(74.25);
    expect(parseMeasurement('6.5 ft')).toBe(78);
    expect(parseMeasurement('900 mm')).toBeCloseTo(900/25.4,12);
    expect(parseMeasurement('.125 in')).toBe(.125);
    expect(parseMeasurement('2m')).toBeCloseTo(200/2.54,12);
  });
  it('rejects blank, incomplete and ambiguous input rather than silently coercing to zero',()=>{
    for(const s of ['', ' ', '3/0', '1 3/2', '6 ft 12 in', '1,25', '1e3', 'Infinity', '-1', 'abc','6 x 8']) expect(parseMeasurement(s)).toBeNull();
  });
  it('preserves all starter values without creating a fake edit',()=>{
    const p=createProjectFromBlueprint({blueprintId:'workbench.modular'});
    expect(buildBriefOperations(p,briefFromProject(p))).toEqual({operations:[],errors:{}});
  });
  it('generates only explicitly changed fields, grouped into typed operations',()=>{
    const p=createEmptyProject();
    const draft=briefFromProject(p);
    draft.width='12 ft'; draft.depth='3000 mm'; draft.budget='350'; draft.transport=true; draft.doorWidth='31 1/2';draft.doorHeight='78';
    const result=buildBriefOperations(p,draft);
    expect(result.errors).toEqual({});
    expect(result.operations).toHaveLength(3);
    expect(result.operations[0]).toEqual({op:'setSpace',patch:{width:144,depth:300/2.54}});
    expect(result.operations[1]).toEqual({op:'setPreferences',patch:{budget:350}});
    expect(result.operations[2]).toEqual({op:'setTransport',patch:{doorwayWidthIn:31.5,doorwayHeightIn:78}});
  });
  it('never returns a partial brief if another field is invalid',()=>{
    const p=createEmptyProject();
    const draft=briefFromProject(p);
    draft.width='';draft.budget='350';
    const result=buildBriefOperations(p,draft);
    expect(result.errors.width).toBeTruthy();
    expect(result.operations).toEqual([]);
  });
  it('requires real doorway dimensions when adding a check; existing checks cannot silently disappear',()=>{
    const p=createEmptyProject();
    p.transport=undefined;
    const draft=briefFromProject(p);draft.transport=true;
    expect(buildBriefOperations(p,draft).errors.doorWidth).toBeTruthy();
    p.transport={doorwayWidthIn:32,doorwayHeightIn:78,notes:'existing'};
    const d2=briefFromProject(p);d2.transport=false;
    expect(buildBriefOperations(p,d2).errors.transport).toBeTruthy();
  });
  it('groups duplicate findings without concealing error counts and ranks errors first',()=>{
    const a = {issues:[
      {id:'w1',severity:'warning',code:'same',title:'Check this'},
      {id:'w2',severity:'warning',code:'same',title:'Check this'},
      {id:'e1',severity:'error',code:'same',title:'Check this'},
      {id:'p',severity:'pass',code:'other',title:'Pass'},
    ]} as unknown as Analysis;
    expect(guideFindings(a).map(x=>[x.issue.id,x.count])).toEqual([['e1',1],['w1',2]]);
  });
});
