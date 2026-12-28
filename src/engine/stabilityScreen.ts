/** R7: geometric quasi-static stability screening for declared support and payload cases.
 * It is NOT a structural rating, proof of caster braking or a transport approval.
 * The support contacts and loads must be explicitly supplied; no hardware rating is invented.
 */
import type {Project,Scene,ValidationIssue,Vec3} from './types';
import {poseScene} from './mechanisms';
import {rotateY} from './geometry';
type P2=[number,number];
type Load={label:string;weightLb:number;pointIn:Vec3};
type Case={nodeId:string;label:string;supportPointsIn:P2[];floorSlopePct:P2;payloads:Load[];poses?:{motionId:string;t:number}[];minimumMarginIn?:number};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const vec=(x:unknown,n:number):x is number[]=>Array.isArray(x)&&x.length===n&&x.every(finite);
const cross=(a:P2,b:P2,c:P2)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function supportHull(points:P2[]):P2[]{
 const p=[...new Map(points.map(x=>[x.join(','),x])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 if(p.length<3)return [];
 const half=(v:P2[])=>{const h:P2[]=[];for(const pt of v){while(h.length>=2&&cross(h[h.length-2],h[h.length-1],pt)<=1e-9)h.pop();h.push(pt);}return h;};
 const a=half(p),b=half([...p].reverse());const h=[...a.slice(0,-1),...b.slice(0,-1)];return h.length>=3?h:[];
}
/** Signed minimum horizontal edge-distance: negative means projection is outside. */
export function supportMargin(h:P2[],point:P2):number{
 if(h.length<3)return -Infinity;
 return Math.min(...h.map((a,i)=>{const b=h[(i+1)%h.length];return cross(a,b,point)/Math.hypot(b[0]-a[0],b[1]-a[1]);}));
}
function parse(raw:unknown):Case{
 if(!raw||typeof raw!=='object')throw Error('Provide a named support case.');
 const a=raw as Partial<Case>;
 if(typeof a.nodeId!=='string'||!a.nodeId||typeof a.label!=='string'||!a.label.trim())throw Error('Provide exact assembly identity and a case label.');
 if(!Array.isArray(a.supportPointsIn)||a.supportPointsIn.length<3||a.supportPointsIn.length>24||!a.supportPointsIn.every(p=>vec(p,2))||supportHull(a.supportPointsIn).length<3)throw Error('Provide at least three non-collinear measured support contacts.');
 if(!vec(a.floorSlopePct,2)||a.floorSlopePct.some(v=>Math.abs(v)>30))throw Error('Provide bounded slope components or explicit [0,0] for a level case.');
 if(!Array.isArray(a.payloads)||a.payloads.length>80||!a.payloads.every(l=>l&&typeof l.label==='string'&&l.label.trim()&&finite(l.weightLb)&&l.weightLb>0&&vec(l.pointIn,3)&&l.pointIn[1]>=0))throw Error('Provide explicit positive payload masses and local coordinates (empty array only for unloaded case).');
 if(a.poses!==undefined&&(!Array.isArray(a.poses)||a.poses.length>16||a.poses.some(p=>!p||typeof p.motionId!=='string'||!finite(p.t)||p.t<0||p.t>1)||new Set(a.poses.map(p=>p.motionId)).size!==a.poses.length))throw Error('Provide exact, unique motion IDs and fractions in [0,1].');
 if(a.minimumMarginIn!==undefined&&(!finite(a.minimumMarginIn)||a.minimumMarginIn<0))throw Error('Minimum margin must be non-negative.');
 return a as Case;
}
export function evaluateSupportStability(project:Project,scene:Scene):ValidationIssue[]{
 const constraints=project.constraints.filter(c=>c.key==='supportStabilityCases');
 if(!constraints.length)return [];
 const out:ValidationIssue[]=[];
 const push=(i:number,code:string,severity:ValidationIssue['severity'],title:string,message:string,data?:ValidationIssue['data'],nodeId?:string)=>out.push({id:'stability-'+i,code,severity,category:'structural',title,message,data,nodeId});
 if(constraints.length!==1||!Array.isArray(constraints[0].value)||(constraints[0].value as unknown[]).length>24||!(constraints[0].value as unknown[]).length){
  push(0,'stability.unverified','warning','Support stability unverified','Provide one bounded explicit list of measured contact and load cases. No stability approval.');return out;
 }
 for(const [i,raw] of (constraints[0].value as unknown[]).entries()){
  try{
   const c=parse(raw),node=project.design.nodes.find(n=>n.id===c.nodeId);
   if(!node)throw Error('Support case references a missing assembly.');
   const own=scene.solids.filter(s=>s.rootNodeId===c.nodeId&&!s.visualOnly);
   if(!own.length)throw Error('Assembly has no physical solids.');
   const motionIds=new Set(scene.motions.filter(m=>m.rootNodeId===c.nodeId).map(m=>m.id));
   if(c.poses?.some(m=>!motionIds.has(m.motionId)))throw Error('A load case references a missing or foreign motion.');
   const moved=poseScene(scene,c.poses??[]).filter(s=>s.rootNodeId===c.nodeId&&!s.visualOnly);
   const unknownMass=moved.filter(s=>!finite(s.weightLb)||s.weightLb<=0);
   const local=(p:Vec3):Vec3=>rotateY([p[0]-node.placement.x,p[1]-node.placement.y,p[2]-node.placement.z],-node.placement.rotY);
   let mass=0,moment:Vec3=[0,0,0];
   for(const m of [...moved.filter(s=>finite(s.weightLb)&&s.weightLb>0).map(s=>({weightLb:s.weightLb,pointIn:local(s.center)})),...c.payloads]){
    mass+=m.weightLb;for(let j=0;j<3;j++)moment[j]+=m.weightLb*m.pointIn[j];
   }
   if(!Number.isFinite(mass)||mass<=0||!moment.every(Number.isFinite))throw Error('The case has no finite mass/moment estimate.');
   const com=moment.map(x=>x/mass) as Vec3;
   // Slope interpreted as local tangent lean components. A leveled work
   // case explicitly uses zero slope; wheel-plane rolling uses measured
   // two-axis slope. This rigid-body approximation is deliberately labelled.
   const projection:P2=[com[0]-com[1]*c.floorSlopePct[0]/100,com[2]-com[1]*c.floorSlopePct[1]/100];
   const hull=supportHull(c.supportPointsIn),margin=supportMargin(hull,projection),min=c.minimumMarginIn??0;
   const bad=margin<min+1e-9;
   const message=`${c.label}: estimated mass ${mass.toFixed(2)} lb, gravity projection [${projection.map(x=>x.toFixed(2)).join(', ')}] in, signed support-edge margin ${margin.toFixed(3)} in (required screen ≥ ${min.toFixed(3)} in). ${unknownMass.length?'Unknown mass on '+unknownMass.length+' modeled solid(s); ':''}Rigid static screen only; no proof of brakes, floor strength, dynamic loads, fastener/wing capacity or safe transport.`;
   push(i,bad?'stability.outside-margin':'stability.screened',bad?'warning':'info',bad?'Support stability screen holds':'Declared support stability case screened',message,{marginIn:margin,requiredMarginIn:min,totalEstimatedLb:mass,unknownSolidMasses:unknownMass.length,caseLabel:c.label},c.nodeId);
   if(unknownMass.length)push(i+100,'stability.unverified','warning','Unmodeled mass in support stability case','Mass of one or more reference or physical solids is not known. Explicit payload assumptions and measured assembly mass are required; no stability release.',{caseLabel:c.label,unknownSolidMasses:unknownMass.length},c.nodeId);
  }catch(error){push(i,'stability.unverified','warning','Support stability case unverified',String(error instanceof Error?error.message:error)+' No stability release.');}
 }
 return out;
}
