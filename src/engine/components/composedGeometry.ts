/** Shared stock axes and attachment resolver. Geometry and fabrication never infer thickness by sorting dimensions. */
import type { Vec3 } from '../types';
import { NOMINAL_SECTIONS, RAFTER_SECTIONS, MATERIAL_PROPS, LINEAR_LENGTHS_BY_MATERIAL, EXISTING_OBJECT_PRESETS } from '../catalog';
import { rotateY } from '../geometry';
import type { ComposedPrimitive, ComposedMotionSpec } from './composed';

type Axis = 'x'|'y'|'z';
const axes: Axis[] = ['x','y','z'];
const axisIndex = (a: Axis) => axes.indexOf(a);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o,k);
const same = (a: number,b:number) => Math.abs(a-b) <= 1e-7;
const vec = (a: unknown): a is Vec3 => Array.isArray(a) && a.length===3 && a.every(v=>typeof v==='number' && Number.isFinite(v));
const positive = (v: unknown): v is number => typeof v==='number' && Number.isFinite(v) && v>0 && v<=600;
const dot = (a: Vec3,b: Vec3) => a.reduce((s,x,i)=>s+x*b[i],0);
const plus = (a:Vec3,b:Vec3):Vec3 => a.map((v,i)=>v+b[i]) as Vec3;
const scale = (a:Vec3,s:number):Vec3=>a.map(v=>v*s) as Vec3;
const axisVec = (a:Axis):Vec3 => axes.map(x=>x===a?1:0) as Vec3;
export type ResolvedInstance = { instId: string; center: Vec3; size: Vec3; rotY:number };
export type ResolvedPrimitive = { primId: string; name: string; kind: string; baseCenter: Vec3 | null; size: Vec3 | null; instances: ResolvedInstance[]; error?: string; contactNote?:string };

/** Exact catalog profile or explicit stock preset/alias that identifies one profile.
 * Generic aliases like "lumber" match multiple profiles and fail closed. */
export function canonicalNominal(nominal:string):string|null{
  const n=nominal.trim().toLowerCase();
  if(own(NOMINAL_SECTIONS,n)||own(RAFTER_SECTIONS,n))return n;
  const profiles=new Set(EXISTING_OBJECT_PRESETS.filter(p=>p.meta?.kind==='stock'&&
    (p.key.toLowerCase()===n||p.aliases?.some(a=>a.toLowerCase()===n)))
    .map(p=>String(p.meta?.profile)).filter(q=>own(NOMINAL_SECTIONS,q)));
  return profiles.size===1?[...profiles][0]:null;
}
export function nominalActual(nominal: string) {
  const n=canonicalNominal(nominal);
  if(!n)return null;
  return NOMINAL_SECTIONS[n]??RAFTER_SECTIONS[n]??null;
}
export function primitiveMaterial(p: ComposedPrimitive): string|null {
  const m=p.material ?? (p.kind==='board'?'lumber':p.kind==='panel'?'plywood':undefined);
  if (m===undefined) return null;
  if (!own(MATERIAL_PROPS,m)) return null;
  if (p.kind==='board') return own(LINEAR_LENGTHS_BY_MATERIAL,m) && own(LINEAR_LENGTHS_BY_MATERIAL[m as keyof typeof LINEAR_LENGTHS_BY_MATERIAL],canonicalNominal(String(p.nominal))??"") ? m:null;
  if(p.kind==='panel') return !own(LINEAR_LENGTHS_BY_MATERIAL,m) ? m:null;
  return m;
}

/** One physical motion has one unambiguous group definition. Repeated identical
 * declarations (e.g. when editing one instance of a pattern) remain legal. */
function motionDefinition(spec: ComposedMotionSpec): string {
  if (!spec || typeof spec!=='object'||Array.isArray(spec)) throw Error('Motion spec must be an object.');
  const allowed=['kind','name','travelIn','direction','pivotOffsetIn','pivotAxisIn','angleDeg','hingeSign','note'];
  if (Object.keys(spec).some(k=>!allowed.includes(k))) throw Error('Unknown motion specification field.');
  if (!['drawer','door','slide','container','access'].includes(spec.kind)) throw Error('Invalid motion kind.');
  const rotating=spec.kind==='door'||spec.kind==='access';
  const unit=(v:Vec3):Vec3=>{
    if(!vec(v)||!Number.isFinite(Math.hypot(...v))||Math.hypot(...v)<1e-9)throw Error('Invalid motion axis or direction.');
    return scale(v,1/Math.hypot(...v));
  };
  if (rotating) {
    if(typeof spec.angleDeg!=='number'||!Number.isFinite(spec.angleDeg)||spec.angleDeg<=0||spec.angleDeg>180) throw Error('Motion swing angle must be positive and at most 180 degrees.');
    if(spec.travelIn!==undefined||spec.direction!==undefined)throw Error('A swing motion uses angle and pivot, not a translation travel/direction.');
    if(spec.hingeSign!==undefined&&spec.hingeSign!==1&&spec.hingeSign!==-1)throw Error('Motion hingeSign must be 1 or -1; use the opposite sign to reverse the swing.');
    if(spec.pivotOffsetIn!==undefined&&!vec(spec.pivotOffsetIn))throw Error('Invalid motion pivot offset.');
    return JSON.stringify([spec.kind,spec.angleDeg,spec.pivotOffsetIn??null,unit(spec.pivotAxisIn??[0,1,0]),spec.hingeSign??1]);
  }
  if(typeof spec.travelIn!=='number'||!Number.isFinite(spec.travelIn)||spec.travelIn<=0||spec.travelIn>600)throw Error('Motion travel must be positive and at most 600 inches.');
  if(spec.angleDeg!==undefined||spec.pivotAxisIn!==undefined||spec.pivotOffsetIn!==undefined||spec.hingeSign!==undefined)throw Error('A translation motion uses travel and direction, not a swing angle/pivot.');
  return JSON.stringify([spec.kind,spec.travelIn,unit(spec.direction??(spec.kind==='container'?[0,1,0]:[0,0,-1]))]);
}

export function instanceConflict(prims: ComposedPrimitive[]): string | undefined {
  const seen = new Set<string>();
  const motionGroups=new Map<string,string>();
  for (const pr of prims) {
    if (!pr || typeof pr.id!=='string' || !/^[a-z][a-z0-9_-]{1,60}$/i.test(pr.id)) return 'Invalid primitive id';
    if(pr.group!==undefined&&(typeof pr.group!=='string'||!pr.group.trim()||pr.group.length>120))return 'Moving group must be a non-empty name.';
    if(pr.motion!==undefined){
      if(pr.kind==='bought'||pr.visualOnly)return 'Only physical solids can specify a moving group motion.';
      const group=pr.group??pr.id;
      let spec:string;
      try{spec=motionDefinition(pr.motion);}catch(e){return String((e as Error).message);}
      const previous=motionGroups.get(group);
      if(previous!==undefined&&previous!==spec)return `Conflicting motion definitions for group "${group}". Specify one physical motion, or separate the groups.`;
      motionGroups.set(group,spec);
    }
    const count = pr.pattern?.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 200) return 'Invalid pattern count';
    if(pr.pattern && (!axes.includes(pr.pattern.axis) || typeof pr.pattern.pitchIn!=='number' || !Number.isFinite(pr.pattern.pitchIn) || pr.pattern.pitchIn<0 || pr.pattern.pitchIn>600 || (count>1 && pr.pattern.pitchIn===0))) return 'Invalid pattern axis or spacing';
    if(pr.kind==='bought' && pr.pattern) return 'Purchased primitive cannot have pattern';
    for (let i = 1; i <= count; i++) {
      const key = instanceId(pr.id,i);
      if (seen.has(key)) return `Duplicate generated instance ID ${key}`;
      seen.add(key);
    }
  }
  for (const p of prims) {
    if(p.motion&&!p.group&&prims.some(other=>other.id!==p.id&&other.group===p.id)){
      return `Motion "${p.id}" conflicts with another named group. Assign the same group explicitly to move these solids together.`;
    }
  }
}
export function instanceId(id:string,i:number):string {return i===1?id:`${id}-${i}`;}
export function locatePrimitiveInstance(prims:ComposedPrimitive[], id:string, specific?:number): {primitive:ComposedPrimitive,index:number}|null {
  for(const primitive of prims){
    const n=primitive.pattern?.count??1;
    if(specific!==undefined){
      if(primitive.id===id && Number.isInteger(specific)&&specific>=1&&specific<=n)return {primitive,index:specific};
    }else for(let index=1;index<=n;index++)if(instanceId(primitive.id,index)===id)return {primitive,index};
  }
  return null;
}
type StockDims = {size:Vec3; length:number;width:number;thickness:number;lengthAxis:Axis;thicknessAxis:Axis; widthAxis:Axis};
function makeDims(length:number,width:number,thickness:number,la:Axis,ta:Axis):StockDims{
  const wa=axes.find(a=>a!==la&&a!==ta)!;
  const size=[0,0,0] as Vec3;
  size[axisIndex(la)]=length;size[axisIndex(wa)]=width;size[axisIndex(ta)]=thickness;
  return {size,length,width,thickness,lengthAxis:la,widthAxis:wa,thicknessAxis:ta};
}
export function primitiveStockDimensions(p:ComposedPrimitive):StockDims|null {
  if(!['board','panel'].includes(p.kind)||!primitiveMaterial(p)) return null;
  const q=p.stockQualification;
  if(q!==undefined){
    if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).some(k=>!['grade','treatment','exposure','species','strengthAxis'].includes(k)))return null;
    for(const k of ['grade','treatment','exposure','species'] as const)if(q[k]!==undefined&&(typeof q[k]!=='string'||!q[k]!.trim()||q[k]!.length>120))return null;
    if(q.strengthAxis!==undefined&&!['length','width','none'].includes(q.strengthAxis))return null;
    if(p.grain!==undefined&&q.strengthAxis!==undefined&&q.strengthAxis!==p.grain)return null;
    if(p.kind==='board'&&q.strengthAxis!==undefined&&q.strengthAxis!=='length')return null;
    if(p.kind==='panel'&&q.strengthAxis&&q.strengthAxis!=='none'&&p.canRotate===true)return null;
  }
  const s = p.sizeIn;
  if(s!==undefined && (!vec(s)||!s.every(positive))) return null;
  const la=p.lengthAxis??'x';
  if(!axes.includes(la)||p.thicknessAxis!==undefined&&!axes.includes(p.thicknessAxis))return null;
  if(p.kind==='board'){
    const sec=nominalActual(String(p.nominal??''));
    if(!sec||!positive(p.lengthIn))return null;
    // Original explicit axes preserved: edge on horizontal run, and X narrow on vertical/Z run.
    const legacyTa:Axis=la==='x'?'z':'x';
    const otherTa=axes.find(a=>a!==la&&a!==legacyTa)!;
    if(p.orientation!==undefined&&!['edge','flat'].includes(p.orientation))return null;
    if(p.grain!==undefined&&p.grain!=='length'||p.canRotate===true)return null;
    const orientationTa=p.orientation==='flat'?otherTa:legacyTa;
    if(p.orientation!==undefined&&p.thicknessAxis!==undefined&&p.thicknessAxis!==orientationTa)return null;
    const requestedTa=p.thicknessAxis??orientationTa;
    if(requestedTa===la)return null;
    if(p.thicknessIn!==undefined&&!same(p.thicknessIn,sec.thickness))return null;
    if(p.widthIn!==undefined&&!same(p.widthIn,sec.width))return null;
    const ds=makeDims(p.lengthIn,sec.width,sec.thickness,la,requestedTa);
    if(!s||s.every((n,i)=>same(n,ds.size[i])))return ds;
    // Legacy explicit size may describe the opposite face orientation, but only if orientation isn't contradictory.
    if(p.orientation===undefined&&p.thicknessAxis===undefined){
      const alt=makeDims(p.lengthIn,sec.width,sec.thickness,la,otherTa);
      if(s.every((n,i)=>same(n,alt.size[i])))return alt;
    }
    return null;
  }
  const t=p.thicknessIn??.75;
  if(!positive(t)||t>12)return null;
  if(p.grain!==undefined&&!['length','width','none'].includes(p.grain))return null;
  if(p.canRotate===true&&p.grain&&p.grain!=='none')return null;
  if(p.orientation!==undefined&&!['edge','flat'].includes(p.orientation))return null;
  const taDefault:Axis=p.orientation==='flat'?'y':p.orientation==='edge'?(la==='x'?'z':'x'):(la==='x'?'y':'x');
  if(s!==undefined){
    let ta=p.thicknessAxis;
    if(ta===undefined){
      const matches=axes.filter(a=>same(s[axisIndex(a)],t)&&a!==p.lengthAxis);
      // Must not infer thickness when a narrow strip has two thickness-sized axes.
      if(matches.length!==1)return null;
      ta=matches[0];
    }
    if(!same(s[axisIndex(ta)],t))return null;
    if(p.orientation==='flat'&&ta!=='y'||p.orientation==='edge'&&ta==='y')return null;
    let l=p.lengthAxis;
    if(l===undefined){
      const planar=axes.filter(a=>a!==ta);
      if(p.lengthIn!==undefined){
        const matches=planar.filter(a=>same(s[axisIndex(a)],p.lengthIn!));
        if(!matches.length || (matches.length>1 && (p.grain==='length'||p.grain==='width'||q?.strengthAxis==='length'||q?.strengthAxis==='width')))return null;
        l=matches[0];
      }else {
        // Legacy explicit rectangular panel: known thickness, choose the longer planar run only.
        // Explicit grain requires an explicit length axis so the material direction isn't guessed.
        if(p.grain==='length'||p.grain==='width'||q?.strengthAxis==='length'||q?.strengthAxis==='width')return null;
        l=planar[0]; if(s[axisIndex(planar[1])]>s[axisIndex(l)])l=planar[1];
      }
    }
    if(l===ta)return null;
    const wAxis=axes.find(a=>a!==l&&a!==ta)!;
    const length=s[axisIndex(l)],width=s[axisIndex(wAxis)];
    if(p.lengthIn!==undefined&&!same(p.lengthIn,length)||p.widthIn!==undefined&&!same(p.widthIn,width))return null;
    return makeDims(length,width,t,l,ta);
  }
  const ta=p.thicknessAxis??taDefault;
  if(p.orientation==='flat'&&ta!=='y'||p.orientation==='edge'&&ta==='y')return null;
  if(ta===la||!positive(p.lengthIn)||!positive(p.widthIn))return null;
  return makeDims(p.lengthIn,p.widthIn,t,la,ta);
}

export function derivedPrimitiveSize(p: ComposedPrimitive): Vec3 | null {
  if(p.kind==='board'||p.kind==='panel') return primitiveStockDimensions(p)?.size??null;
  if(p.kind==='reference'&&vec(p.sizeIn)&&p.sizeIn.every(positive))return p.sizeIn;
  return null;
}
const faces:Record<string,{axis:Axis,sign:number}>={top:{axis:'y',sign:1},bottom:{axis:'y',sign:-1},right:{axis:'x',sign:1},left:{axis:'x',sign:-1},back:{axis:'z',sign:1},front:{axis:'z',sign:-1}};

export function resolvePrimitiveGeometry(prims: ComposedPrimitive[]): ResolvedPrimitive[] {
  const conflict=instanceConflict(prims);
  if(conflict)return prims.filter(p=>p&&p.id).map(p=>({primId:p.id,name:p.name||p.id,kind:p.kind,baseCenter:null,size:null,instances:[],error:conflict}));
  const cache = new Map<string, ResolvedPrimitive>();
  const resolving = new Set<string>();
  const error=(pr:ComposedPrimitive,msg:string):ResolvedPrimitive=>({primId:pr.id,name:pr.name||pr.id,kind:pr.kind,baseCenter:null,size:null,instances:[],error:msg});
  const resolveOne = (pr: ComposedPrimitive): ResolvedPrimitive => {
    if (cache.has(pr.id)) return cache.get(pr.id)!;
    if(resolving.has(pr.id))return error(pr,`Attachment cycle at ${pr.id}`);
    resolving.add(pr.id);
    let result:ResolvedPrimitive;
    try {
      if(!['board','panel','bought','reference'].includes(pr.kind)||typeof pr.name!=='string'||!pr.name.trim())throw Error('Invalid primitive kind or name');
      if(pr.installOrder!==undefined&&!Number.isFinite(pr.installOrder))throw Error('Invalid installation order');
      for(const axis of [pr.drillAxis,pr.motion?.direction,pr.motion?.pivotAxisIn])if(axis!==undefined&&(!vec(axis)||Math.hypot(...axis)<1e-9))throw Error('Invalid or zero axis vector');
      if(pr.mountPointIn!==undefined&&!vec(pr.mountPointIn)||pr.motion?.pivotOffsetIn!==undefined&&!vec(pr.motion.pivotOffsetIn))throw Error('Invalid mounting or pivot point');
      if(pr.mountTarget!==undefined){
        const mount=locatePrimitiveInstance(prims,pr.mountTarget);
        if(!mount||mount.primitive.id===pr.id||mount.primitive.kind==='bought')throw Error('Mount target must name a different exact solid instance');
      }
      if(pr.motion&&(!['drawer','door','slide','container','access'].includes(pr.motion.kind)||pr.motion.travelIn!==undefined&&(!Number.isFinite(pr.motion.travelIn)||pr.motion.travelIn<0)||pr.motion.angleDeg!==undefined&&(!Number.isFinite(pr.motion.angleDeg)||pr.motion.angleDeg<0||pr.motion.angleDeg>180)))throw Error('Invalid motion specification');
      const size = derivedPrimitiveSize(pr);
      const base={primId:pr.id,name:pr.name||pr.id,kind:pr.kind,baseCenter:null,size:null,instances:[] as ResolvedInstance[]};
      if(pr.kind==='bought'){
        if(!pr.itemKey || !Number.isInteger(pr.qty??1)||(pr.qty??1)<1||(pr.qty??1)>999 || pr.attach || pr.pattern)
          result=error(pr,`Invalid purchased primitive ${pr.id}: itemKey and whole quantity required; no geometry attachments`);
        else result=base;
      }else if(!size || pr.material!==undefined&&!primitiveMaterial(pr)) result=error(pr,`Primitive ${pr.id} has invalid dimensions or stock material/nominal`);
      else if(pr.centerIn!==undefined&&!vec(pr.centerIn)||pr.rotY!==undefined&&!Number.isFinite(pr.rotY)) result=error(pr,`Primitive ${pr.id} has invalid pose`);
      else {
        let center=(pr.centerIn??[0,0,0]) as Vec3;
        let rotY=pr.rotY??0;
        let contactNote:string|undefined;
        if(pr.attach){
          const att=pr.attach;
          const target=locatePrimitiveInstance(prims,att.to,att.instance);
          if(!target)throw Error(`Attachment target "${att.to}" not found for ${pr.id}`);
          if(att.instance===undefined&&target.primitive.id===att.to&&(target.primitive.pattern?.count??1)>1)
            throw Error(`Attachment to patterned "${att.to}" is ambiguous: use generated instance ID or attach.instance`);
          if(!own(faces,att.face)||att.offsetIn!==undefined&&!vec(att.offsetIn))throw Error(`Invalid attachment face or offset for ${pr.id}`);
          const targetGeo=resolveOne(target.primitive);
          const ti=targetGeo.instances[target.index-1];
          if(!ti)throw Error(targetGeo.error??`Attachment target ${att.to} has no solid`);
          // No explicit child yaw means inherit the target local frame; an explicit
          // different yaw uses its exact OBB support radius along the target face normal.
          rotY=pr.rotY??ti.rotY;
          const f=faces[att.face], axis=axisVec(f.axis);
          const n=rotateY(scale(axis,f.sign),ti.rotY);
          const childAxes=axes.map(a=>rotateY(axisVec(a),rotY));
          const extent=childAxes.reduce((r,a,i)=>r+Math.abs(dot(n,a))*size[i]/2,0);
          center=plus(plus(ti.center,scale(n,ti.size[axisIndex(f.axis)]/2+extent)),rotateY(att.offsetIn??[0,0,0],ti.rotY));
          const normalIndex=childAxes.findIndex(a=>same(Math.abs(dot(n,a)),1));
          const offset=att.offsetIn??[0,0,0];
          if(Math.abs(offset[axisIndex(f.axis)])>1e-7)
            contactNote='Explicit normal offset separates or penetrates this plane; fit and fastening remain unverified.';
          else if(normalIndex<0){
            contactNote='Oblique child reaches target plane at an edge/corner; full bearing/fastening is unverified.';
          }else{
            // 2D separating-axis test on the actual two finite face rectangles.
            // No claim of bearing where the infinite planes touch but their faces do not.
            const tAxes=axes.filter(a=>a!==f.axis).map(a=>rotateY(axisVec(a),ti.rotY));
            const cAxes=childAxes.filter((_,i)=>i!==normalIndex);
            const tHalf=axes.filter(a=>a!==f.axis).map(a=>ti.size[axisIndex(a)]/2);
            const cHalf=size.filter((_,i)=>i!==normalIndex).map(v=>v/2);
            const rel=center.map((x,i)=>x-ti.center[i]) as Vec3;
            if([...tAxes,...cAxes].some(a=>{
              const rT=tAxes.reduce((r,t,i)=>r+Math.abs(dot(a,t))*tHalf[i],0);
              const rC=cAxes.reduce((r,t,i)=>r+Math.abs(dot(a,t))*cHalf[i],0);
              return rT+rC-Math.abs(dot(rel,a))<=1e-7;
            }))contactNote='Finite target and child faces have no positive-area overlap; support/fastening is unverified.';
          }
        }
        const count=pr.pattern?.count??1, pitch=pr.pattern?.pitchIn??0, av=axisVec(pr.pattern?.axis??'x');
        const instances=Array.from({length:count},(_,k)=>({instId:instanceId(pr.id,k+1),center:plus(center,scale(av,pitch*k)),size,rotY}));
        result={...base,baseCenter:center,size,instances,...(contactNote?{contactNote}:{})};
      }
    }catch(e){result=error(pr,String((e as Error).message??e));}
    finally{resolving.delete(pr.id);}
    cache.set(pr.id,result!);
    return result!;
  };
  return prims.map(resolveOne);
}
