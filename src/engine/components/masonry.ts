import type { BuildResult, Vec3 } from '../types';
import { Builder, type GenContext } from './helpers';
import type { ParamField } from './fields';

/** Dimensions only; this is not a locally selected product or structural design. */
export const CMU_SOURCE = 'https://basalite.com/resources/washington-oregon-concrete-products-catalog/#page=33';
export const CMU_JOINT = .375;
export const CMU_MODULE = 8;
export const CMU_WIDTH = 7.625;
export const CMU_FULL = 'basalite-cmu-8x8x16';
export const CMU_HALF = 'basalite-cmu-8x8x8';
export const MASONRY_FIELDS: ParamField[] = [
  {key:'length',label:'Main wall nominal run',unit:'in',type:'number',min:32,max:384,step:8,group:'Modular dimensions'},
  {key:'returnLength',label:'Return wall nominal run (0 = straight wall)',unit:'in',type:'number',min:0,max:384,step:8,group:'Modular dimensions'},
  {key:'courses',label:'8-inch nominal courses',type:'number',min:1,max:24,step:1,group:'Modular dimensions'},
  {key:'opening',label:'Reserve an opening in main wall',type:'boolean',group:'Opening (no lintel design)'},
  {key:'openingOffset',label:'Opening start from main wall left end',unit:'in',type:'number',min:16,max:352,step:8,group:'Opening (no lintel design)'},
  {key:'openingWidth',label:'Nominal opening width',unit:'in',type:'number',min:8,max:352,step:8,group:'Opening (no lintel design)'},
  {key:'openingLowerCourse',label:'Whole courses below opening',type:'number',min:0,max:23,step:1,group:'Opening (no lintel design)'},
  {key:'openingCourses',label:'Opening height in whole courses',type:'number',min:1,max:24,step:1,group:'Opening (no lintel design)'},
];
export const MASONRY_DEFAULTS = {length:96,returnLength:64,courses:12,opening:true,openingOffset:32,openingWidth:32,openingLowerCourse:4,openingCourses:5};
export type MasonryBlock={course:number;wall:'main'|'return';start:number;modules:1|2;center:Vec3;size:Vec3};
export type MasonryPlan={length:number;returnLength:number;courses:number;blocks:MasonryBlock[];full:number;half:number;opening?:{start:number;width:number;lower:number;height:number};};
export function planMasonry(params:Record<string,unknown>):{plan?:MasonryPlan;error?:string} {
  const num=(key:keyof typeof MASONRY_DEFAULTS)=>{
    const n=params[key]??MASONRY_DEFAULTS[key];
    return typeof n==='number'?n:typeof n==='string' && n.trim()!==''?Number(n):NaN;
  };
  const length=num('length'), returnLength=num('returnLength'), courses=num('courses');
  const isMod=(v:number,min:number,max:number)=>Number.isInteger(v)&&v>=min&&v<=max&&v%CMU_MODULE===0;
  if(!isMod(length,32,384)||(returnLength!==0&&!isMod(returnLength,24,384))||
    !Number.isInteger(courses)||courses<1||courses>24) return {error:'Use a main run of 32–384 in and return of 0 or 24–384 in in 8-in increments, with 1–24 whole courses. Dimensions are not silently rounded or cut.'};
  const enabled=params.opening??MASONRY_DEFAULTS.opening;
  if (enabled!==true&&enabled!==false) return {error:'Opening must be explicitly enabled or disabled.'};
  let opening:MasonryPlan['opening'];
  if(enabled){
    const start=num('openingOffset'), width=num('openingWidth'),lower=num('openingLowerCourse'),height=num('openingCourses');
    if(!isMod(start,16,352)||!isMod(width,8,352)||start+width>length-8||
      !Number.isInteger(lower)||lower<0||!Number.isInteger(height)||height<1||lower+height>courses){
      return {error:'Opening must use whole 8-in modules, leave at least 16 in at the corner and 8 in at the far end, and fit within the specified course count. These geometric bounds are not structural acceptance.'};
    }
    opening={start,width,lower,height};
  }
  const blocks:MasonryBlock[]=[];
  const x0=-length/2, z0=-(returnLength||CMU_MODULE)/2;
  // Module reference begins at each exterior run datum and ends with one
  // unfilled joint allowance. Actual physical block extents exclude joints.
  const segment=(course:number,wall:'main'|'return',a:number,end:number,phase:number)=>{
    for(let pos=a;pos<end;){
      const modules:1|2=pos%16!==phase||pos+16>end?1:2;
      const len=modules*8-CMU_JOINT;
      const y=course*8+CMU_WIDTH/2;
      const center:Vec3=wall==='main'?[x0+pos+len/2,y,z0+CMU_WIDTH/2]:[x0+CMU_WIDTH/2,y,z0+pos+len/2];
      const size:Vec3=wall==='main'?[len,CMU_WIDTH,CMU_WIDTH]:[CMU_WIDTH,CMU_WIDTH,len];
      blocks.push({course,wall,start:pos,modules,center,size});
      pos+=modules*8;
    }
  };
  for(let c=0;c<courses;c++){
    const odd=c%2===1;
    const mainStart=returnLength&&odd?8:0;
    const phase=odd?8:0;
    if(opening&&c>=opening.lower&&c<opening.lower+opening.height){
      segment(c,'main',mainStart,opening.start,phase);
      segment(c,'main',opening.start+opening.width,length,phase);
    }else segment(c,'main',mainStart,length,phase);
    if(returnLength)segment(c,'return',odd?0:8,returnLength,odd?0:8);
  }
  const full=blocks.filter(b=>b.modules===2).length;
  return {plan:{length,returnLength,courses,blocks,full,half:blocks.length-full,opening}};
}

export function buildMasonry(params:Record<string,unknown>,ctx:GenContext):BuildResult {
  const b=new Builder(ctx);
  const {plan,error}=planMasonry(params);
  if(!plan){
    b.check('masonry.modular-fit','error','geometry','Masonry module dimensions unresolved',error??'Invalid layout.');
    return b.result();
  }
  const {blocks,full,half,opening,length,returnLength,courses}=plan;
  const totalWeight=full*40+half*22;
  for(const [i,block] of blocks.entries()){
    const whole=block.modules===2;
    b.addSolid({id:'cmu-unit-'+i,name:`Course ${block.course+1} • ${block.wall} • ${whole?'full':'half'} CMU (hollow-unit outer envelope)`,
      role:'structure',color:'#9e9e99',center:block.center,size:block.size,weightLb:whole?40:22,partIds:[]});
  }
  if(full)b.addItem({id:'cmu-full-units',itemKey:CMU_FULL,qty:full,description:'Documented full 8-in nominal CMU, unit count; corner/jamb end configuration still to select.'});
  if(half)b.addItem({id:'cmu-half-units',itemKey:CMU_HALF,qty:half,description:'Documented manufactured half units; no site cuts assumed or counted.'});
  b.check('masonry.course-takeoff','info','geometry','Modular CMU planning quantity',
    'Individual hollow-unit outer envelopes are separated by 3/8-in nominal mortar joint gaps. Inner cores, face-shell bedding and mortar geometry are not dimensioned by this reference; empty joint gaps are not structural void calculations.',
    {source:CMU_SOURCE,fullUnits:full,halfUnits:half,totalUnits:blocks.length,unitWeightLb:totalWeight,nominalMainRunIn:length,nominalReturnRunIn:returnLength,nominalHeightIn:courses*8,actualUnitStackHeightIn:courses*8-CMU_JOINT,openingAreaNominalSqFt:opening?opening.width*opening.height*8/144:0});
  if(opening){
    const top=opening.lower+opening.height;
    b.check('masonry.opening-support','error','structural','Opening support not designed',
      top<courses?'Upper course envelopes above the opening are a quantity reservation, NOT a supported lintel or arch. A designed opening support, jamb reinforcement and masonry unit selection are required; quantities will change.':'Top-open opening is only a quantity reservation. Verify jambs, nearby wall stability and opening support before construction.',
      {nominalWidthIn:opening.width,nominalHeightIn:opening.height*8,coursesAbove:courses-top});
  }
  b.check('masonry.engineering-hold','error','structural','Masonry takeoff only — structural design held',
    'No load capacity, foundation, reinforcement, grout, lintel, bond beam, movement joints, corner/end unit profile, below-grade waterproofing, drainage or applicable jurisdiction has been verified. Mortar, grout and reinforcement quantity/price are unresolved, not zero; displayed weight is manufacturer reference unit weight alone.');
  b.addStep({id:'cmu-review',title:'Review masonry layout and complete the design',instruction:'Treat the labeled courses and full/half unit counts as a modular planning reservation. Select actual local units including correct corner and jamb details. Resolve footing, mortar, reinforcement, grout, supports, waterproofing and site requirements before handling or construction.',partIds:[],tools:[],hardware:[...(full?[CMU_FULL]:[]),...(half?[CMU_HALF]:[])],reviewPoint:true,checkMeasurement:`Nominal ${length} × ${returnLength||8} in plan, ${courses} courses; ${full} full and ${half} half outer-envelope units.`,caution:'Construction hold: no approval or completed structural assembly instruction.'});
  return b.result();
}
