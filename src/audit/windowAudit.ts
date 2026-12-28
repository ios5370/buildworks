/** Independent installed-opening check, using frozen project values and actual
 * manifest solids. No calls into the design generator. Scope is one direct
 * rear-wall window per shed; nested/unrecognized window contexts hold review. */
import type { ManifestGeometry, ManifestHardware } from '../engine/fabricationManifest';
import type { AuditIssue } from './fabricationAudit';

const TOL=.005;
const near=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<=TOL;
const yawNear=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(((a-b+180)%360+360)%360-180)<=TOL;
type V=[number,number,number];

export function auditInstalledRearWindows(project:any, geometry:ManifestGeometry[], hardware:ManifestHardware[]):AuditIssue[] {
 const found:AuditIssue[]=[];
 const add=(code:string,title:string,message:string,affected:string,severity:AuditIssue['severity']='error')=>found.push({code,title,message,affected,severity});
 const windows=(Array.isArray(project?.design?.nodes)?project.design.nodes:[])
   .filter((n:any)=>n?.kind==='component'&&n.type==='shed.gable'&&n.params?.windowProduct&&n.params.windowProduct!=='none');
 const counts:Record<string,number>={};
 for(const node of windows){
  const p=node.params, key=p.windowProduct;
  const minW=key==='andersen-100-sh-2030'?24:key==='andersen-100-sh-3030'?36:NaN;
  const headerH=p.windowHeaderNominal===undefined||p.windowHeaderNominal==='2x6'?5.5:p.windowHeaderNominal==='2x8'?7.25:p.windowHeaderNominal==='2x10'?9.25:NaN;
  const extra=p.windowAllowanceIn??0, center=p.windowOffsetIn??0,sill=p.windowSillIn??32;
  if (!Number.isFinite(minW)||!Number.isFinite(headerH)||typeof extra!=='number'||!Number.isFinite(extra)||extra<0||extra>2||
     typeof center!=='number'||!Number.isFinite(center)||typeof sill!=='number'||!Number.isFinite(sill)){
   add('WINDOW_PRODUCT_OR_RO','Invalid or unsupported window definition','Frozen product size/rough opening or provisional header input is invalid.',node.id);continue;
  }
  counts[key]=(counts[key]??0)+1;
  const items=geometry.filter(g=>g.componentId===node.id || String(g.solidId).startsWith(node.id+':'));
  const pl=node.placement??{x:0,y:0,z:0,rotY:0}, theta=(Number(pl.rotY??0))*Math.PI/180, c=Math.cos(theta), s=Math.sin(theta);
  const local=(g:ManifestGeometry):V=>{
   const x=g.center[0]-Number(pl.x??0),z=g.center[2]-Number(pl.z??0);
   return [x*c-z*s,g.center[1]-Number(pl.y??0),x*s+z*c];
  };
  const member=(name:string)=>items.find(g=>g.solidId.endsWith(':shed-s-'+name));
  const bottom=member('bp-back');
  if(!bottom){add('WINDOW_DATUM_MISSING','Rear wall datum missing','No rear bottom plate to verify the opening relative to installed framing.',node.id);continue}
  const floor=local(bottom)[1]-bottom.size[1]/2, z=local(bottom)[2];
  const width=minW+extra,height=36+extra,x0=center-width/2,x1=center+width/2,y0=floor+sill,y1=y0+height;
  const studTop=floor+Number(p.wallHeight??96)-3,fullH=studTop-floor-1.5;
  const compare=(name:string,wanted:V,dim:V,visual=false)=>{
   const g=member('window-'+name);
   if(!g){add('WINDOW_MEMBER_MISSING','Window framing or reference member missing','Expected '+name+' for frozen rear opening.',node.id);return}
   const cp=local(g);
   if(!wanted.every((v,i)=>near(cp[i],v))||!dim.every((v,i)=>near(g.size[i],v))||
      !near(g.rotX??0,0)||!near(g.rotZ??0,0)||!yawNear(g.rotY??0,Number(pl.rotY??0))||g.visualOnly!==visual){
     add('WINDOW_MEMBER_MISMATCH','Window member does not match frozen rough opening',
       name+' actual center/size ['+cp.join(', ')+'] / ['+g.size.join(', ')+'] vs expected ['+wanted.join(', ')+'] / ['+dim.join(', ')+'].',g.solidId);
   }
  };
  for(const [side,kx,jx] of [['left',x0-2.25,x0-.75],['right',x1+2.25,x1+.75]] as const){
   compare('king-'+side,[kx,floor+1.5+fullH/2,z],[1.5,fullH,3.5]);
   compare('jack-'+side,[jx,(floor+1.5+y1)/2,z],[1.5,y1-floor-1.5,3.5]);
  }
  compare('sill',[center,y0-.75,z],[width,1.5,3.5]);
  compare('header-0',[center,y1+headerH/2,z-1],[width+3,headerH,1.5]);
  compare('header-1',[center,y1+headerH/2,z+1],[width+3,headerH,1.5]);
  compare('header-spacer',[center,y1+headerH/2,z],[width+3,headerH,.5]);
  compare('product-reference',[center,(y0+y1)/2,Number(p.depth??96)/2],[minW-.5,35.5,.0625],true);
  // Every member in the rear-wall opening's installation slab is tested.
  // The product itself is intentionally a visual-only sizing reference.
  const overlaps=(a0:number,a1:number,b0:number,b1:number)=>Math.min(a1,b1)-Math.max(a0,b0)>TOL;
  for(const g of items){
   if(g.visualOnly||!['stud','plate','sheathing'].includes(g.role))continue;
   const cc=local(g);
   // Only the actual rear wall slab, ending at outer wall face; roof and side walls are outside this box.
   if(!overlaps(cc[2]-g.size[2]/2,cc[2]+g.size[2]/2,z-1.75,Number(p.depth??96)/2))continue;
   if(!overlaps(cc[0]-g.size[0]/2,cc[0]+g.size[0]/2,x0,x1)||!overlaps(cc[1]-g.size[1]/2,cc[1]+g.size[1]/2,y0,y1))continue;
   // Existing shed left/right sheathing are prisms extruded through depth,
   // with their X extents at the two sides; a valid central rear opening
   // never intersects them. Non-axis-aligned members cannot silently pass.
   if(!near(g.rotX??0,0)||!near(g.rotZ??0,0)||!yawNear(g.rotY??0,Number(pl.rotY??0))) {
    add('WINDOW_CLEARANCE_UNVERIFIED','Rotated solid intersects window inspection slab','Window aperture check cannot establish clearance for rotated member '+g.name+'.',g.solidId);
   }else add('WINDOW_OPENING_BLOCKED','Actual framing or sheathing occupies window rough opening','Solid '+g.name+' intrudes into the intended rear window aperture.',g.solidId);
  }
  if(member('sheath-back')) add('WINDOW_OPENING_BLOCKED','Uncut rear wall persists','A full rear sheathing solid is present with the requested window.',node.id);
  const panels=items.filter(g=>g.solidId.includes(':shed-s-window-sheathing-')&&!g.visualOnly);
  if(panels.length<4) add('WINDOW_SHEATHING_MISSING','Rear window panel geometry missing','Expected independent sheathing rectangles around the opening.',node.id);
  // Audit net panel area and reject sizable deleted material. Small edge/gap
  // allowance is separate, not mistaken for a missing structural member.
  const t=project.materialOverrides?.find((o:any)=>o.target==='shed.sheathing')?.thicknessIn??.4375;
  const net=(Number(p.width??96)-2*t)*Number(p.wallHeight??96)-width*height;
  const area=panels.reduce((sum,g)=>sum+g.size[0]*g.size[1],0);
  if(!Number.isFinite(area)||area>net+TOL||net-area>Math.max(net*.02,16)){
   add('WINDOW_PANEL_AREA','Rear window sheathing area inconsistent','Installed rectangles total '+area.toFixed(3)+' sq in vs net wall '+net.toFixed(3)+' sq in; allowance for explicit seams must not hide missing panels or overlaps.',node.id);
  }
  add('WINDOW_INSTALLATION_UNVERIFIED','Window installation, support and weather detail not established',
   'Frozen window sizing/framing and aperture were screened geometrically only. Header/bracing/loads, flange depth, anchorage, sill drainage, flashing and exact fasteners are unresolved.',node.id,'warning');
 }
 for(const [key,count] of Object.entries(counts)){
  const q=hardware.filter(h=>h.itemKey===key).reduce((n,h)=>n+h.qtyNeeded,0);
  if(q!==count) add('WINDOW_PRODUCT_LINE','Window shopping identity/quantity mismatch','Frozen project requests '+count+' × '+key+', manifest needs '+q+'. Replacement products require an opening re-evaluation.',key);
 }
 if(geometry.some(g=>g.solidId.includes(':shed-s-window-')&&!windows.some((w:any)=>g.componentId===w.id||g.solidId.startsWith(w.id+':')))){
  add('WINDOW_NESTED_UNVERIFIED','Window context not independently reconstructed','Nested or unassociated window geometry cannot be independently checked by this direct-placement auditor. Do not release the window installation.', 'Nested or unassociated window','warning');
 }
 return found;
}
