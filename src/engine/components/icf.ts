import type { BuildResult, Vec3 } from '../types';
import { Builder,type GenContext } from './helpers';
import type { ParamField } from './fields';

export const ICF_SOURCE='https://www.foxblocks.com/products/series';
export const ICF_STRAIGHT='fox-icf-6-straight';
export const ICF_CORNER='fox-icf-6-corner';
const H=16, W=11.25, CORE=6, FOAM=(W-CORE)/2, FULL=48;
export const ICF_DEFAULTS={length:144,returnLength:96,courses:6,opening:true,openingOffset:64,openingWidth:32,openingLowerCourse:2,openingCourses:2};
export const ICF_FIELDS:ParamField[]=[
 {key:'length',label:'Main outside wall run',type:'number',unit:'in',min:48,max:384,step:1,group:'Form layout'},
 {key:'returnLength',label:'Outside return run (0 = straight)',type:'number',unit:'in',min:0,max:384,step:1,group:'Form layout'},
 {key:'courses',label:'16-in form courses',type:'number',min:1,max:12,step:1,group:'Form layout'},
 {key:'opening',label:'Reserve main-wall opening',type:'boolean',group:'Opening (support held)'},
 {key:'openingOffset',label:'Opening start from main wall left',unit:'in',type:'number',min:8,max:336,step:1,group:'Opening (support held)'},
 {key:'openingWidth',label:'Opening width',unit:'in',type:'number',min:8,max:320,step:1,group:'Opening (support held)'},
 {key:'openingLowerCourse',label:'Whole form courses below opening',type:'number',min:0,max:11,step:1,group:'Opening (support held)'},
 {key:'openingCourses',label:'Height in whole form courses',type:'number',min:1,max:12,step:1,group:'Opening (support held)'},
];
type Rect={x:number;z:number;w:number;d:number;material:'foam'|'core'};
type Form={course:number;kind:'straight'|'corner';length:number;returnLength?:number;rects:Rect[];cut:boolean;wall:'main'|'return'|'corner'};
type Plan={length:number;returnLength:number;courses:number;forms:Form[];straight:number;corner:number;cuts:number;wasteLength:number;coreCuYd:number;opening?:{start:number;width:number;lower:number;height:number}};
export function planIcf(params:Record<string,unknown>):{plan?:Plan;error?:string}{
 const n=(k:keyof typeof ICF_DEFAULTS)=>{const v=params[k]??ICF_DEFAULTS[k];return typeof v==='number'?v:typeof v==='string'&&v.trim()!==''?Number(v):NaN;};
 const length=n('length'),returnLength=n('returnLength'),courses=n('courses');
 const whole=(v:number,min:number,max:number)=>Number.isInteger(v)&&v>=min&&v<=max;
 if(!whole(length,48,384)||(returnLength!==0&&!whole(returnLength,48,384))||!whole(courses,1,12))return {error:'Use whole-inch 48–384 in main/return lengths (return 0 allowed) and 1–12 whole courses; dimensions not silently changed.'};
 const enabled=params.opening??ICF_DEFAULTS.opening;
 if(enabled!==true&&enabled!==false)return{error:'Opening must be explicitly enabled or disabled.'};
 let opening:Plan['opening'];
 if(enabled){
   const start=n('openingOffset'),width=n('openingWidth'),lower=n('openingLowerCourse'),height=n('openingCourses');
   if(!whole(start,returnLength?38:8,336)||!whole(width,8,320)||start+width>length-8||!whole(lower,0,11)||!whole(height,1,12)||lower+height>courses)
    return{error:'Opening must fit whole course height, remain beyond the maximum corner leg, and leave at least 8 in at far end. Geometry limits do not establish support or cut suitability.'};
   opening={start,width,lower,height};
 }
 const forms:Form[]=[];
 const fill=(course:number,wall:'main'|'return',a:number,end:number,seed:number)=>{
   // Deliberately reserve a new full donor for every partial piece. Do not
   // presume offcut reuse, tie spacing, an acceptable field cut or end closure.
   for(let pos=a;pos<end-1e-8;){
     const span=Math.min(pos===a?seed:FULL,end-pos);
     const rects:Rect[]=(['foam','core','foam'] as const).map((material,k)=>{
      const offset=[0,FOAM,FOAM+CORE][k],thick=[FOAM,CORE,FOAM][k];
      return wall==='main'?{x:pos,z:offset,w:span,d:thick,material}:{x:offset,z:pos,w:thick,d:span,material};
     });
     forms.push({course,kind:'straight',length:span,rects,cut:span<FULL,wall});pos+=span;
   }
 };
 for(let c=0;c<courses;c++){
   const odd=c%2===1,mainLeg=returnLength?(odd?22:38):0,returnLeg=returnLength?(odd?38:22):0;
   if(returnLength){
     // Both documented exterior legs are represented by continuous external
     // foam, concrete-core reservation and internal foam; corner cross-section
     // is idealized, actual ties and interlock geometry not verified.
     forms.push({course:c,kind:'corner',wall:'corner',length:mainLeg,returnLength:returnLeg,cut:false,rects:[
       {x:0,z:0,w:mainLeg,d:FOAM,material:'foam'},
       {x:0,z:FOAM,w:FOAM,d:returnLeg-FOAM,material:'foam'},
       {x:FOAM,z:FOAM,w:mainLeg-FOAM,d:CORE,material:'core'},
       {x:FOAM,z:FOAM+CORE,w:CORE,d:returnLeg-FOAM-CORE,material:'core'},
       {x:FOAM+CORE,z:FOAM+CORE,w:mainLeg-FOAM-CORE,d:FOAM,material:'foam'},
       {x:FOAM+CORE,z:W,w:FOAM,d:returnLeg-W,material:'foam'}
     ]});
   }
   const stagger=!returnLength&&odd?24:48;
   if(opening&&c>=opening.lower&&c<opening.lower+opening.height){
      fill(c,'main',mainLeg,opening.start,stagger);
      // phase follows same grid datum across the opening
      const next=opening.start+opening.width;
      const seed=FULL-((next-mainLeg+(FULL-stagger))%FULL);
      fill(c,'main',next,length,seed);
   }else fill(c,'main',mainLeg,length,stagger);
   if(returnLength)fill(c,'return',returnLeg,returnLength,48);
 }
 const straight=forms.filter(f=>f.kind==='straight'),corner=forms.length-straight.length,cuts=straight.filter(f=>f.cut);
 const coreCuYd=forms.flatMap(f=>f.rects).filter(r=>r.material==='core').reduce((v,r)=>v+r.w*r.d*H,0)/46656;
 return{plan:{length,returnLength,courses,forms,straight:straight.length,corner,cuts:cuts.length,wasteLength:cuts.reduce((v,f)=>v+48-f.length,0),coreCuYd,opening}};
}
export function buildIcf(params:Record<string,unknown>,ctx:GenContext):BuildResult{
 const b=new Builder(ctx),{plan,error}=planIcf(params);
 if(!plan){b.check('icf.fit','error','geometry','ICF layout unresolved',error??'Invalid layout.');return b.result();}
 const x0=-plan.length/2,z0=-(plan.returnLength||W)/2;
 for(const [i,f] of plan.forms.entries())for(const [j,r] of f.rects.entries()){
   const center:Vec3=[x0+r.x+r.w/2,f.course*H+H/2,z0+r.z+r.d/2];
   const size:Vec3=[r.w,H,r.d];
   const isCore=r.material==='core';
   b.addSolid({id:`icf-form-${i}-${j}`,name:`Course ${f.course+1} • ${f.kind} ${f.cut?'cut reservation ':''}${isCore?'concrete-core volume reservation':'idealized EPS panel'}`,role:'structure',center,size,color:isCore?'#95958f':'#efece3',
      opacity:isCore?.62:1,weightLb:isCore?r.w*r.d*H/1728*145:0,partIds:[]});
 }
 if(plan.straight)b.addItem({itemKey:ICF_STRAIGHT,qty:plan.straight,description:'Full straight form donors; every partial length gets a separate full donor. Cut placement and tie support not approved.'});
 if(plan.corner)b.addItem({itemKey:ICF_CORNER,qty:plan.corner,description:'6-in core 90° corner forms; alternating documented 38-in and 22-in leg orientation. Confirm actual corner form handedness.'});
 b.check('icf.geometry-quantity','info','geometry','Separate foam and concrete-core reservations',
   'External and internal foam panels and reserved concrete-core volume are modeled as distinct nonoverlapping regions; detailed ties, interlocks, underside profile and cut suitability are unresolved. Concrete mass uses illustrative 145 lb/ft³; form and reinforcement weight unverified and excluded.',
   {source:ICF_SOURCE,straightDonors:plan.straight,cornerUnits:plan.corner,partialFormReservations:plan.cuts,unusedDonorLengthIn:plan.wasteLength,concreteCoreCuYd:plan.coreCuYd,concreteCorePlanningMassLb:plan.coreCuYd*27*145});
 b.check('icf.engineering-hold','error','structural','ICF planning only — structural and installation design held',
   'No approved cut locations, tie spacing, form closures, footing, lintels, bracing, pour method, reinforcement, loads, concrete mix, below-grade waterproofing, drainage or code compliance. Core volume is geometric and excludes tie displacement, overage, pumping and waste. Form counts and cut reservations will change after selected product and details are resolved.');
 if(plan.opening)b.check('icf.opening-support','error','structural','Opening support and buck not designed','Reserved opening has no installed buck, temporary restraint, lintel or reinforcement. Material and concrete volume above it are conceptual and NOT supported construction.');
 b.addStep({id:'icf-review',title:'Review ICF form layout and complete design',instruction:'Review the draft course arrangement, partial-form donor reservations, concrete-core volume and product-specific corner forms. Establish approved cuts, ties, closures, bracing, reinforcement, buck, weatherproofing and pour details with qualified design/installation review.',partIds:[],hardware:[...(plan.straight?[ICF_STRAIGHT]:[]),...(plan.corner?[ICF_CORNER]:[])],tools:[],reviewPoint:true,
  checkMeasurement:`${plan.straight} straight donors, ${plan.corner} corner forms, ${plan.cuts} partial reservations; core ${plan.coreCuYd.toFixed(3)} yd³ (geometric).`,caution:'Construction hold — no approved pour or structural instructions.'});
 return b.result();
}
