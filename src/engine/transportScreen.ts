/** R7: screen an actual posed assembly through a rectangular measured opening.
 * Not a proof of a continuous maneuver, ramp, latch, operator or loaded transport.
 */
import type {Project,Scene,ValidationIssue,Vec3} from './types';
import {poseScene} from './mechanisms';
import {solidCorners,rotateY} from './geometry';
const number=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
export function evaluateTransportOpening(project:Project,scene:Scene):ValidationIssue[]{
 const lists=project.constraints.filter(c=>c.key==='transportOpeningCases');
 if(!lists.length)return [];
 const issues:ValidationIssue[]=[];
 const issue=(id:string,code:string,severity:ValidationIssue['severity'],message:string,data?:ValidationIssue['data'],nodeId?:string)=>issues.push({id,code,severity,category:'clearance',title:code==='transport.screened'?'Doorway size screened':code==='transport.blocked'?'Doorway size prevents modeled transport':'Doorway transport unverified',message,data,nodeId});
 if(lists.length!==1||!Array.isArray(lists[0].value)||!lists[0].value.length||lists[0].value.length>24){issue('transport-invalid','transport.unverified','warning','Supply one bounded list of measured opening cases.');return issues;}
 for(const [i,raw] of lists[0].value.entries()){
  const id='transport-'+i;
  try{
   if(!raw||typeof raw!=='object')throw Error('Invalid opening case');
   const c=raw as Record<string,unknown>;
   if(typeof c.label!=='string'||!c.label.trim()||typeof c.nodeId!=='string')throw Error('Name the opening and exact assembly.');
   if(![c.widthIn,c.heightIn,c.clearanceIn,c.openingYawDeg].every(number)||Number(c.widthIn)<=0||Number(c.heightIn)<=0||Number(c.clearanceIn)<0)throw Error('Provide actual opening width, height, clearance allowance and yaw.');
   const poses=c.poses??[];
   if(!Array.isArray(poses)||poses.length>16||poses.some(p=>!p||typeof p.motionId!=='string'||!number(p.t)||p.t<0||p.t>1)||new Set(poses.map(p=>p.motionId)).size!==poses.length)throw Error('Provide unique exact transport poses.');
   const mIds=new Set(scene.motions.filter(m=>m.rootNodeId===c.nodeId).map(m=>m.id));
   if(poses.some(p=>!mIds.has(p.motionId)))throw Error('Transport pose is missing or belongs to another assembly.');
   const own=poseScene(scene,poses).filter(s=>s.rootNodeId===c.nodeId&&!s.visualOnly);
   if(!own.length)throw Error('Assembly has no physical geometry.');
   let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
   // Transform actual posed local solid corners into the measured opening basis.
   for(const s of own)for(const p of solidCorners(s)){
    const q=rotateY(p as Vec3,-Number(c.openingYawDeg));
    minX=Math.min(minX,q[0]);maxX=Math.max(maxX,q[0]);minY=Math.min(minY,q[1]);maxY=Math.max(maxY,q[1]);
   }
   const width=maxX-minX,height=maxY-minY,allow=Number(c.clearanceIn);
   if(!Number.isFinite(width)||!Number.isFinite(height))throw Error('Geometry is not finite.');
   const gapW=Number(c.widthIn)-width-2*allow,gapH=Number(c.heightIn)-height-2*allow;
   const blocked=gapW<0||gapH<0;
   issue(id,blocked?'transport.blocked':'transport.screened',blocked?'warning':'info',`${c.label}: posed assembly envelope ${width.toFixed(3)} × ${height.toFixed(3)} in; measured opening ${c.widthIn} × ${c.heightIn} in; remaining clearance after ${allow} in each-side allowance: ${gapW.toFixed(3)} × ${gapH.toFixed(3)} in. Rectangular opening fit only; turns, thresholds, caster swivel, operator/car/wall path and locking need separate checks.`,{posedWidthIn:width,posedHeightIn:height,widthMarginIn:gapW,heightMarginIn:gapH,caseLabel:c.label},c.nodeId);
  }catch(e){issue(id,'transport.unverified','warning',String(e instanceof Error?e.message:e)+' No transport release.');}
 }
 return issues;
}
