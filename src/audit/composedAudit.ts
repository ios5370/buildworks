/** Independent scoped replay for a frozen composed design. This reader uses the
 * catalog's nominal-section data, but never invokes the component generator,
 * attachment resolver, allocator or live scene. It checks ordered local axes,
 * actual world poses, occurrence identity, and the installation records that
 * must survive export, including groups nested inside reusable assemblies. */
import type { FabricationManifest, ManifestDemandUnit } from '../engine/fabricationManifest';
import type { AuditIssue } from './fabricationAudit';
import {NOMINAL_SECTIONS,RAFTER_SECTIONS,EXISTING_OBJECT_PRESETS} from '../engine/catalog';
type V=[number,number,number];
type Xf={center:V;yaw:number};
const TOL=.006;
const axes=['x','y','z'];
const zero:V=[0,0,0];
const numeric=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const positive=(n:unknown):n is number=>numeric(n)&&n>0;
const v3=(n:unknown):n is V=>Array.isArray(n)&&n.length===3&&n.every(numeric);
const plus=(a:V,b:V)=>a.map((v,i)=>v+b[i]) as V;
const scale=(a:V,f:number)=>a.map(v=>v*f) as V;
const norm=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const rotate=(a:V,y:number):V=>{const t=y*Math.PI/180;return [a[0]*Math.cos(t)+a[2]*Math.sin(t),a[1],-a[0]*Math.sin(t)+a[2]*Math.cos(t)];};
const unit=(i:number):V=>[Number(i===0),Number(i===1),Number(i===2)];
const near=(x:unknown,y:number,tol=TOL)=>numeric(x)&&Math.abs(x-y)<=tol;
const same=(a:unknown,b:V)=>v3(a)&&a.every((v,i)=>near(v,b[i]));
const yawNear=(a:unknown,b:number)=>numeric(a)&&Math.abs(((a-b+180)%360+360)%360-180)<=TOL;
const has=(obj:object,key:string)=>Object.prototype.hasOwnProperty.call(obj,key);
type Stock={kind:'linear'|'sheet';size:V;length:number;width:number;thickness:number;nominal?:string;material:string;axis?:string};
type Expected={id:string;center:V;size:V;yaw:number;stock?:Stock;primitive:any};
const face:Record<string,[number,number]>={left:[0,-1],right:[0,1],bottom:[1,-1],top:[1,1],front:[2,-1],back:[2,1]};

function normalizedNominal(value:unknown):string {
 let n=String(value??'').toLowerCase().trim();
 if(has(NOMINAL_SECTIONS,n)||has(RAFTER_SECTIONS,n))return n;
 const aliases=new Set(EXISTING_OBJECT_PRESETS.filter(p=>p.meta?.kind==='stock'&&(p.key.toLowerCase()===n||p.aliases?.some(a=>a.toLowerCase()===n))).map(p=>String(p.meta?.profile)).filter(p=>has(NOMINAL_SECTIONS,p)));
 if(aliases.size===1)n=[...aliases][0];else throw Error('Unknown frozen board section.');
 return n;
}
function stockSize(p:any):Stock {
 const {kind,sizeIn:s,lengthIn:l,widthIn:w}=p;
 const a=p.lengthAxis===undefined?0:axes.indexOf(p.lengthAxis);
 if(a<0||(p.thicknessAxis!==undefined&&!axes.includes(p.thicknessAxis))||(s!==undefined&&!v3(s)))throw Error('Invalid local stock axis or size.');
 const axis=p.grain&&p.grain!=='none'?p.grain:p.stockQualification?.strengthAxis;
 const make=(length:number,width:number,thickness:number,li:number,ti:number,nominal?:string):Stock=>{
   if(li===ti||![length,width,thickness].every(positive))throw Error('Missing or conflicting local stock dimensions.');
   const dim=([...zero] as V);dim[li]=length;dim[ti]=thickness;dim[3-li-ti]=width;
   if(s!==undefined&&!same(s,dim))throw Error('Explicit local size does not agree with frozen axes and stock dimensions.');
   return {kind:kind==='board'?'linear':'sheet',size:dim,length,width,thickness,nominal,material:p.material??(kind==='board'?'lumber':'plywood'),axis};
 };
 if(kind==='board'){
   const nominal=normalizedNominal(p.nominal);
   const sec=NOMINAL_SECTIONS[nominal]??RAFTER_SECTIONS[nominal];
   const standard=a===0?2:0, alternate=3-a-standard;
   const ti=p.thicknessAxis!==undefined?axes.indexOf(p.thicknessAxis):p.orientation==='flat'?alternate:standard;
   try{return make(l,sec.width,sec.thickness,a,ti,nominal);}
   catch(e){if(s===undefined||p.thicknessAxis!==undefined||p.orientation!==undefined)throw e;return make(l,sec.width,sec.thickness,a,alternate,nominal);}
 }
 const thick=p.thicknessIn??.75;
 if(!positive(thick))throw Error('Frozen panel thickness missing.');
 let ti=p.thicknessAxis!==undefined?axes.indexOf(p.thicknessAxis):-1, li=a;
 if(s){
   if(ti===-1){
     const candidate=[0,1,2].filter(i=>near(s[i],thick,1e-7)&&axes[i]!==p.lengthAxis);
     if(candidate.length!==1)throw Error('Explicit panel thickness axis ambiguous.');
     ti=candidate[0];
   }
   if(!near(s[ti],thick,1e-7))throw Error('Panel thickness does not match the named axis.');
   const planar=[0,1,2].filter(i=>i!==ti);
   if(p.lengthAxis===undefined){
     if(l!==undefined){li=planar.find(i=>near(s[i],l,1e-7))??-1;if(li<0)throw Error('Frozen panel length does not match known axes.');}
     else li=s[planar[1]]>s[planar[0]]?planar[1]:planar[0];
   }
   const actual=make(s[li],s[3-li-ti],thick,li,ti);
   if(l!==undefined&&!near(l,actual.length,1e-7)||w!==undefined&&!near(w,actual.width,1e-7))throw Error('Declared panel plan dimensions disagree with explicit size.');
   return actual;
 }
 if(ti===-1)ti=p.orientation==='flat'?1:p.orientation==='edge'?(li===0?2:0):(li===0?1:0);
 return make(l,w,thick,li,ti);
}
function occurrenceId(id:string,index:number){return index===1?id:`${id}-${index}`;}
function replay(primit:any[]):Map<string,Expected>{
 const resolved=new Map<string,Expected>(),base=new Map<string,Expected[]>(),visiting=new Set<string>(),owners=new Map<string,{p:any;index:number}>();
 for(const p of primit){
   if(!p||typeof p.id!=='string'||!p.id)throw Error('Invalid primitive identity.');
   const count=p.pattern?.count??1;
   if(!Number.isInteger(count)||count<1||count>200)throw Error('Invalid pattern count.');
   for(let k=1;k<=count;k++){const id=occurrenceId(p.id,k);if(owners.has(id))throw Error(`Ambiguous occurrence id ${id}.`);owners.set(id,{p,index:k});}
 }
 function get(p:any):Expected[]{
   if(base.has(p.id))return base.get(p.id)!;
   if(visiting.has(p.id))throw Error(`Attachment dependency cycle for ${p.id}.`);
   visiting.add(p.id);
   if(p.kind==='bought'){base.set(p.id,[]);visiting.delete(p.id);return [];}
   if(!['board','panel','reference'].includes(p.kind))throw Error('Unknown frozen primitive kind.');
   const stock=p.kind==='reference'?undefined:stockSize(p);
   const size=stock?.size??p.sizeIn;if(!v3(size)||!size.every(positive))throw Error(`Invalid frozen dimensions for ${p.id}.`);
   let center=p.centerIn??zero, yaw=p.rotY??0;
   if(!v3(center)||!numeric(yaw))throw Error(`Invalid frozen placement for ${p.id}.`);
   if(p.attach){
     const a=p.attach,target=owners.get(a.instance===undefined?a.to:occurrenceId(a.to,a.instance));
     if(!target||!has(face,a.face)||a.instance!==undefined&&target.p.id!==a.to)throw Error(`Missing/invalid attachment target for ${p.id}.`);
     if(a.instance===undefined&&target.p.id===a.to&&(target.p.pattern?.count??1)>1)throw Error(`Ambiguous patterned target for ${p.id}.`);
     const t=get(target.p)[target.index-1];if(!t)throw Error('Attachment target has no physical geometry.');
     yaw=p.rotY??t.yaw;
     const [k,sign]=face[a.face],normal=rotate(scale(unit(k),sign),t.yaw);
     const half=size.reduce((s,n,i)=>s+Math.abs(norm(rotate(unit(i),yaw),normal))*n/2,0);
     const off=a.offsetIn??zero;if(!v3(off))throw Error('Invalid attachment offset.');
     center=plus(plus(t.center,scale(normal,t.size[k]/2+half)),rotate(off,t.yaw));
   }
   const count=p.pattern?.count??1, pitch=p.pattern?.pitchIn??0, pa=axes.indexOf(p.pattern?.axis??'x');
   if(pa<0||!numeric(pitch)||pitch<0||(count>1&&pitch===0))throw Error('Invalid frozen pattern spacing.');
   const out=Array.from({length:count},(_,i)=>({id:occurrenceId(p.id,i+1),center:plus(center,scale(unit(pa),i*pitch)),size,yaw,stock,primitive:p}));
   for(const o of out)resolved.set(o.id,o);
   base.set(p.id,out);visiting.delete(p.id);return out;
 }
 for(const p of primit)get(p);
 return resolved;
}

/** Findings compare the frozen project to manifest, not merely adjacent files
 * against each other. Structural/fastener approvals remain out of scope. */
export function auditComposedAssemblyRecords(project:any,m:FabricationManifest):{issues:AuditIssue[];checked:number}{
 const issues:AuditIssue[]=[];
 const report=(code:string,title:string,message:string,affected:string,partId?:string)=>issues.push({code,title,message,affected,partId,severity:'error',fixHint:'Inspect this frozen primitive and re-export the corrected revision.'});
 const allIds=new Set<string>();
 const purchased=new Map<string,number>();
 let checked=0;
 const visit=(nodes:any[],xf:Xf={center:zero,yaw:0},root?:string,depth=0)=>{
   if(!Array.isArray(nodes)||depth>8){report('COMPOSED_HIERARCHY_INVALID','Frozen hierarchy cannot be replayed','Missing assembly nodes or depth exceeds supported hierarchy.',root??'design');return;}
   for(const n of nodes){
     if(!n||typeof n.id!=='string'||!n.id){report('COMPOSED_NODE_ID_INVALID','Frozen node has no stable identity','The source hierarchy contains a missing or malformed node.',root??'design');continue;}
     const rootId=root??n.id;
     if(allIds.has(n.id)){report('COMPOSED_NODE_ID_DUPLICATE','Duplicate design identity',`Frozen hierarchy contains duplicate node id ${n.id}.`,rootId);continue;}allIds.add(n.id);
     const pl=n.placement??{x:0,y:0,z:0,rotY:0},lc=[pl.x,pl.y,pl.z];
     if(!v3(lc)||!numeric(pl.rotY)){report('COMPOSED_PLACEMENT_INVALID','Invalid design placement','Cannot independently reconstruct world pose with malformed placement.',n.id);continue;}
     const next={center:plus(xf.center,rotate(lc,xf.yaw)),yaw:xf.yaw+pl.rotY};
     if(n.kind==='assembly'){visit(n.assembly?.nodes,next,rootId,depth+1);continue;}
     if(n.type!=='composed.assembly')continue;
     checked++;
     const prims=n.params?.primitives;
     if(!Array.isArray(prims)){report('COMPOSED_SOURCE_INVALID','Frozen composition invalid','Missing primitive definitions in frozen design.',n.id);continue;}
     const nodeId=n.id as string;
     const solids=m.geometry.filter(g=>g.solidId.startsWith(nodeId+':cmp-s-'));
     const demands=m.demands.filter(d=>d.partId.startsWith(nodeId+':cmp-part-'));
     const steps=m.steps.filter(s=>s.stepId.startsWith(nodeId+':cmp-step-'));
     try{
       const expected=replay(prims);
       const expectedSolidIds=new Set<string>(), expectedPartIds=new Set<string>();
       for(const o of expected.values()){
         const p=o.primitive,solidId=nodeId+':cmp-s-'+o.id,partId=nodeId+':cmp-part-'+o.id;
         expectedSolidIds.add(solidId);
         const g=solids.find(g=>g.solidId===solidId),center=plus(next.center,rotate(o.center,next.yaw)),yaw=next.yaw+o.yaw;
         if(!g)report('COMPOSED_SOLID_MISSING','Frozen primitive missing from packet',`Project requires occurrence ${o.id}; packet lacks its modeled solid.`,solidId,partId);
         else if(g.shape!=='box'||!same(g.center,center)||!same(g.size,o.size)||!yawNear(g.rotY,yaw)||!near(g.rotX,0)||!near(g.rotZ,0)||g.visualOnly!==!!p.visualOnly||
           g.permitContact===true||g.rootNodeId!==rootId||g.componentId!==nodeId){
           report('COMPOSED_POSE_MISMATCH','Ordered geometry axes or attachment position disagree with source',`${o.id}: frozen center [${center.map(v=>v.toFixed(3))}], size [${o.size}], yaw ${yaw.toFixed(2)}°; exported [${g.center}], [${g.size}], yaw ${g.rotY}°. Check identity, local axes, rotations and collision flags.`,solidId,partId);
         }
         if(o.stock){
           if(p.part===false||p.visualOnly||p.permitContact)report('COMPOSED_PHYSICAL_MEMBER_EXCLUDED','Physical primitive has an invalid exclusion','Physical board/panel cannot waive demand or collision checks in a fabrication packet.',solidId,partId);
           expectedPartIds.add(partId);
           const dd=demands.filter(d=>d.partId===partId);
           const sec=o.stock;
           const matches=(d:ManifestDemandUnit)=>d.qty===1&&d.qtyIndex===1&&d.expectedSolidId===solidId&&d.stock.kind===sec.kind&&d.stock.material===sec.material&&
              near(d.stock.length,sec.length)&&near(d.stock.width,sec.width)&&near(d.stock.thickness,sec.thickness)&&(!sec.nominal||d.stock.nominal===sec.nominal)&&
              (!sec.axis||sec.axis==='none'||d.stock.strengthAxis===sec.axis)&&
              !(sec.kind==='sheet'&&(p.canRotate===false||!!sec.axis&&sec.axis!=='none')&&d.canRotate!==false);
           if(dd.length!==1||!matches(dd[0])||!g||g.partIds.length!==1||g.partIds[0]!==partId)
             report('COMPOSED_DEMAND_MISMATCH','Expected one tracked cut unit with exact stock orientation',`${o.id}: ${sec.kind} demand ${sec.width} × ${sec.length} × ${sec.thickness} in; found ${dd.length} matching part record(s), linked solid must be exact.`,solidId,partId);
         }else if(g?.partIds.length)report('COMPOSED_REFERENCE_DEMAND','Reference geometry has an unexpected cut demand','A reference is not a fabricated board/panel.',solidId);
       }
       for(const g of solids)if(!expectedSolidIds.has(g.solidId))report('COMPOSED_SOLID_EXTRA','Unexpected composed geometry','Solid does not exist in the frozen composed primitive definitions.',g.solidId);
       for(const d of demands)if(!expectedPartIds.has(d.partId))report('COMPOSED_DEMAND_EXTRA','Unexpected composed cut demand','Demand does not exist in the frozen composed primitive definitions.',d.partId,d.partId);
       for(const p of prims){
         if(p.kind==='bought'){
           const qty=p.qty??1,key=p.itemKey;
           if(typeof key!=='string'||!positive(qty)||!Number.isInteger(qty))report('COMPOSED_HARDWARE_INVALID','Invalid frozen purchased item','Expected an exact catalog identity and whole quantity.',p.id);
           else{
             purchased.set(key,(purchased.get(key)??0)+qty);
             const st=steps.find(s=>s.stepId===nodeId+':cmp-step-'+p.id);
             if(!st?.hardware.includes(key))report('COMPOSED_HARDWARE_STEP_MISSING','Purchased primitive lacks installation record',`${p.id} requires ${qty} × ${key} and its own installation step.`,p.id);
           }
         }
         if(!p.attach&&!p.mountTarget)continue;
         if(p.kind==='reference')continue;
         const ref=p.attach?(p.attach.instance===undefined?p.attach.to:occurrenceId(p.attach.to,p.attach.instance)):p.mountTarget;
         const parent=expected.get(ref)?.primitive;
         if(parent&&(parent.kind==='panel'||parent.kind==='board')&&parent.part!==false){
           const child=steps.find(s=>s.stepId===nodeId+':cmp-step-'+p.id),dependency=nodeId+':cmp-step-'+parent.id;
           if(!child?.dependsOn.includes(dependency))report('COMPOSED_ATTACHMENT_STEP_MISSING','Installation sequence omits actual supporting member',`${p.id} attaches or mounts to ${parent.id}, but the exported step lacks that prerequisite.`,p.id);
         }
       }
     }catch(e){report('COMPOSED_SOURCE_INVALID','Cannot independently reconstruct composed design',String(e instanceof Error?e.message:e),n.id);}
   }
 };
 visit(project?.design?.nodes??[]);
 for(const [key,qty] of purchased){const line=m.hardware.find(h=>h.itemKey===key);if(!line||line.qtyNeeded+TOL<qty)report('COMPOSED_HARDWARE_MISSING','Frozen purchased hardware quantity not represented',`Composed primitives alone require ${qty} × ${key}; packet reports ${line?.qtyNeeded??0}.`,key);}
 return {issues,checked};
}
