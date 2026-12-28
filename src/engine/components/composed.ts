/**
 * Round 6: generic composed assembly generator.
 * Builds stock-aware parts, solids, hardware items, motions and installation steps from validated typed primitives.
 * Primitives are added/edited only through typed operations (addComposedPrimitive / updateComposedPrimitive /
 * removeComposedPrimitive / reorderComposedPrimitive); no arbitrary code or hand-authored project JSON is needed.
 */
import type { BuildResult, LocalSolid, LinearMaterial, SheetMaterial, StockQualification, Vec3 } from '../types';
import { Builder, type GenContext } from './helpers';
import { rotateY } from '../geometry';
import { resolvePrimitiveGeometry, primitiveStockDimensions, primitiveMaterial, instanceConflict, locatePrimitiveInstance, canonicalNominal } from './composedGeometry';
import type { ParamField } from './fields';

export type PrimitiveKind = 'board' | 'panel' | 'bought' | 'reference';
export interface ComposedMotionSpec {
  kind: 'drawer' | 'door' | 'slide' | 'container' | 'access';
  name?: string; travelIn?: number; direction?: [number, number, number];
  pivotOffsetIn?: [number, number, number]; pivotAxisIn?: Vec3; angleDeg?: number; hingeSign?: 1 | -1; note?: string;
}
export interface ComposedPrimitive {
  id: string; name: string; kind: PrimitiveKind;
  /** board: nominal lumber section (e.g. 2x4) + lengthIn + lengthAxis; panel: material + thicknessIn + lengthIn + widthIn + lengthAxis(optional) */
  nominal?: string; material?: string; thicknessIn?: number; lengthIn?: number; widthIn?: number;
  /** explicit solid bounds [x,y,z] in inches; must agree with declared stock and axes */
  sizeIn?: [number, number, number];
  lengthAxis?: 'x' | 'y' | 'z';
  thicknessAxis?: 'x'|'y'|'z'; orientation?: 'flat'|'edge'; grain?: 'length'|'width'|'none'; canRotate?: boolean; stockQualification?: StockQualification;
  /** center relative to the component origin; ignored when attach is present */
  centerIn?: [number, number, number];
  rotY?: number;
  role?: LocalSolid['role'];
  group?: string;
  attach?: { to: string; instance?: number; face: 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right'; offsetIn?: [number, number, number] };
  pattern?: { axis: 'x' | 'y' | 'z'; count: number; pitchIn: number };
  part?: boolean; partNote?: string; cutOps?: string[];
  itemKey?: string; qty?: number; unit?: string;
  /** hardware mounting/access metadata for drill-approach screening (local inches; axis points from mount toward driver body) */
  mountPointIn?: [number, number, number]; drillAxis?: [number, number, number]; mountNote?: string;
  fastenerLengthIn?: number; fastenerHeadDiameterIn?: number; mountTarget?: string;
  motion?: ComposedMotionSpec;
  placeholder?: boolean; notes?: string; visualOnly?: boolean; permitContact?: boolean; color?: string; weightLb?: number;
  installOrder?: number;
}

export const COMPOSED_FIELDS: ParamField[] = [];

export function buildComposed(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  const p = (s: string) => `cmp-${s}`;
  const primsRaw = Array.isArray(params.primitives) ? (params.primitives as ComposedPrimitive[]) : [];
  if (!primsRaw.length) {
    b.check('composed.empty', 'warning', 'geometry', 'Composed assembly is empty', 'Add validated primitives (boards, panels, hardware, references) through typed operations. Nothing is purchased or fabricated until primitives exist.');
    return b.result();
  }
  const conflict = instanceConflict(primsRaw);
  if (conflict) {
    b.check('composed.invalid-instance', 'error', 'geometry', 'Invalid composed assembly definition', conflict);
    return b.result();
  }
  // The generator and fit checks must resolve every chained attachment identically.
  const resolved = new Map(resolvePrimitiveGeometry(primsRaw).map(r => [r.primId, r]));
  for (const pr of primsRaw) {
    const r = resolved.get(pr.id);
    if (r?.contactNote) b.check('composed.oblique-contact', 'warning','geometry','Full face bearing unverified',r.contactNote,{primitiveId:pr.id});
    if (r?.error) b.check('composed.invalid-primitive', 'error', 'geometry', 'Invalid composed primitive', r.error, { primitiveId: pr.id });
    if (pr.placeholder) b.check('composed.placeholder', 'error', 'geometry', 'Placeholder blocks readiness', pr.name, { primitiveId: pr.id });
    if (pr.permitContact) b.check('composed.contact-bypass','error','geometry','Unqualified contact exemption cannot waive a collision',`${pr.name}: legacy permitContact is not a pair-specific modeled joint. This solid remains included in fit, collision and motion checks; resolve the actual geometry or remove the exemption.`,{primitiveId:pr.id});
    if ((pr.kind === 'panel' || pr.kind === 'board') && (pr.part === false || pr.visualOnly))
      b.check('composed.untracked', 'error', 'geometry', 'Physical member excluded from fabrication or collisions', pr.name, { primitiveId: pr.id });
  }

  // Build parts, solids, items, motions and steps in installOrder.
  // Stable topological order: a child cannot be installed before the solid it attaches to.
  const pending = [...primsRaw].sort((a,c)=>(a.installOrder??0)-(c.installOrder??0));
  const ordered:ComposedPrimitive[]=[];
  while(pending.length){
    const parentOf=(pr:ComposedPrimitive)=>pr.attach?locatePrimitiveInstance(primsRaw,pr.attach.to,pr.attach.instance)?.primitive.id:pr.mountTarget?locatePrimitiveInstance(primsRaw,pr.mountTarget)?.primitive.id:null;
    const index=pending.findIndex(pr=>!pending.some(other=>other.id===parentOf(pr)));
    if(index<0){ ordered.push(...pending);break; }
    ordered.push(...pending.splice(index,1));
  }
  const solidIdsByGroup = new Map<string, string[]>();
  const solidIdsByPrim = new Map<string, string[]>();
  const motionByGroup = new Map<string, ComposedMotionSpec>();
  for (const pr of ordered) {
    const r = resolved.get(pr.id); if(r?.error)continue; if (!r || !r.instances.length) {
      if (pr.kind === 'bought') {
        const qty = Math.max(0, Math.min(999, Math.round(Number(pr.qty ?? 1))));
        if (!pr.itemKey) { b.check('composed.missing-item', 'error', 'geometry', 'Purchased primitive has no catalog item', `${pr.name || pr.id} is a bought primitive without itemKey.`, { primitiveId: pr.id }); continue; }
        b.addItem({ itemKey: pr.itemKey, qty, description: pr.name || pr.itemKey, moduleId: ctx.componentId });
        b.addStep({ id: p(`step-${pr.id}`), title: `Install ${pr.name || pr.itemKey}`, instruction: pr.notes || `Install ${qty} x ${pr.name || pr.itemKey}. Verify manufacturer instructions and actual product before ordering.`, tools: pr.cutOps ?? ['drill-driver', 'tape-measure'], hardware: [pr.itemKey], partIds: [], dependsOn: pr.mountTarget ? (()=>{const t=locatePrimitiveInstance(primsRaw,pr.mountTarget)?.primitive;return t&&(t.kind==='board'||t.kind==='panel')&&t.part!==false?[p(`step-${t.id}`)]:[];})() : [], checkMeasurement: 'Confirm product identity, pack quantity, mounting positions and fastener schedule.', caution: 'Planning item only; confirm current manufacturer instructions and local requirements.' });
      }
      continue;
    }
    const baseName = pr.name || pr.id;
    const role: LocalSolid['role'] = (pr.role as LocalSolid['role']) ?? (pr.kind === 'panel' ? 'panel' : pr.kind === 'board' ? 'frame' : 'bin');
    const isReference = pr.kind === 'reference';
    const makeParts = !isReference && pr.kind !== 'bought' && pr.part !== false;
    const count = r.instances.length;
    const partIds: string[] = [];
    for (let k = 0; k < count; k++) {
      const inst = r.instances[k];
      const suffix = count > 1 ? ` (${k + 1} of ${count})` : '';
      let partId: string | undefined;
      if (makeParts) {
        const d=primitiveStockDimensions(pr);
        if(!d){ b.check('composed.stock-mismatch','error','geometry','Physical member does not match declared stock/axes',baseName,{primitiveId:pr.id});continue; }
        if (pr.kind === 'board') {
          partId=b.linearPart(`${baseName}${suffix}`,primitiveMaterial(pr) as LinearMaterial,canonicalNominal(String(pr.nominal))!,d.length,1,{id:p(`part-${inst.instId}`),installStepId:p(`step-${pr.id}`),cutOps:(pr.cutOps??['crosscut']) as any,note:pr.partNote});
        }else if (pr.kind === 'panel') {
          const grain=pr.grain??pr.stockQualification?.strengthAxis??'none';
          partId=b.sheetPart(`${baseName}${suffix}`,primitiveMaterial(pr) as SheetMaterial,d.thickness,d.width,d.length,1,{id:p(`part-${inst.instId}`),installStepId:p(`step-${pr.id}`),cutOps:(pr.cutOps??['crosscut']) as any,grain,canRotate:grain==='none'&&pr.canRotate!==false,note:pr.partNote});
        }
      }
      if (partId) {
        const part=b.parts.find(x=>x.id===partId);
        if(part){
          Object.assign(part.stock,pr.stockQualification??{});
          if(pr.kind==='panel'&&pr.grain&&pr.grain!=='none')part.stock.strengthAxis=pr.grain;
        }
        partIds.push(partId);
      }
      const sid = b.addSolid({
        id: p(`s-${inst.instId}`), name: `${baseName}${suffix}`, role, center: inst.center, size: inst.size,
        materialId: primitiveMaterial(pr)??undefined,
        partIds: partId ? [partId] : [], ...(inst.rotY ? { rotY: inst.rotY } : {}), ...(pr.visualOnly ? { visualOnly: true } : {}), /* No user-supplied blanket contact exemption. */ ...(pr.color ? { color: pr.color } : {}), ...(pr.weightLb !== undefined ? { weightLb: pr.weightLb } : {}),
      });
      const arr = solidIdsByPrim.get(pr.id) ?? []; arr.push(sid); solidIdsByPrim.set(pr.id, arr);
      if (pr.group) { const g = solidIdsByGroup.get(pr.group) ?? []; g.push(sid); solidIdsByGroup.set(pr.group, g); }
    }
    if (makeParts && partIds.length) {
      b.addStep({ id: p(`step-${pr.id}`), title: `Fabricate and install ${baseName}`, instruction: pr.notes || `Cut ${partIds.length} ${pr.kind === 'board' ? `${pr.nominal} board length(s)` : `${pr.material ?? 'plywood'} panel(s)`} to the modeled dimensions and install at the attached/typed position. Verify dimensions against the measured space and manufacturer hardware instructions before cutting.`, tools: pr.cutOps ?? ['circular-saw', 'tape-measure', 'square', 'drill-driver'], hardware: [], partIds, dependsOn: pr.attach ? (()=>{const target=locatePrimitiveInstance(primsRaw,pr.attach.to,pr.attach.instance)?.primitive;return target && (target.kind==='board'||target.kind==='panel')&&target.part!==false?[p(`step-${target.id}`)]:[];})() : [], checkMeasurement: `Install ${partIds.length} component(s) at the modeled positions; verify square, level, clearances and attachment to supports.`, caution: 'Planning geometry only; verify loads, connections, supports and local code before construction.' });
    }
    if (pr.motion && !motionByGroup.has(pr.group ?? pr.id)) motionByGroup.set(pr.group ?? pr.id, pr.motion);
  }
  // Motions (group-based so door leaf+frame or drawer box+front move together).
  for (const [group, spec] of motionByGroup) {
    const moving = solidIdsByGroup.get(group) ?? solidIdsByPrim.get(group) ?? [];
    if (!moving.length) continue;
    const boxes = moving.map((id) => b.solids.find((s) => s.id === id)!).filter(Boolean);
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for(const s of boxes) for(const dx of [-1,1]) for(const dy of [-1,1]) for(const dz of [-1,1]){
      const off=rotateY([s.size[0]*dx/2,s.size[1]*dy/2,s.size[2]*dz/2],s.rotY??0);
      for(let a=0;a<3;a++){const q=s.center[a]+off[a];min[a]=Math.min(min[a],q);max[a]=Math.max(max[a],q);}
    }
    const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const travel = Number(spec.travelIn ?? 0), angle = Number(spec.angleDeg ?? 0);
    let envCenter: Vec3 = [...center]; let envSize: Vec3 = [...size];
    const base: any = { id: p(`motion-${group}`), kind: spec.kind, name: spec.name || `${group} motion`, description: spec.note || (spec.kind === 'drawer' || spec.kind === 'slide' ? `Travel ${travel} in` : spec.kind === 'container' ? `Lift-out ${travel || 'vertical'} clearance` : `Hinged swing ${angle} deg`), envelopes: [], movingSolidIds: moving };
    if (spec.kind === 'drawer' || spec.kind === 'slide' || spec.kind === 'container') {
      const rawDir = (spec.direction ?? (spec.kind === 'container' ? [0, 1, 0] : [0, 0, -1])) as Vec3;
      const norm=Math.hypot(...rawDir);
      const dir=rawDir.map(n=>n/norm) as Vec3;
      base.travelIn = Math.max(0, travel); base.maxTravelIn = Math.max(0, travel); base.directionLocal = dir;
      const envSize: Vec3 = [size[0] + Math.abs(dir[0]) * travel, size[1] + Math.abs(dir[1]) * travel, size[2] + Math.abs(dir[2]) * travel];
      const envCenter: Vec3 = [center[0] + dir[0] * travel / 2, center[1] + dir[1] * travel / 2, center[2] + dir[2] * travel / 2];
      base.envelopes = [{ center: envCenter, size: envSize }];
    } else if (spec.kind === 'door' || spec.kind === 'access') {
      const piv = spec.pivotOffsetIn ?? [size[0] / 2, 0, size[2] / 2]; const pivot: Vec3 = [center[0] + piv[0], center[1] + piv[1], center[2] + piv[2]];
      base.pivotLocal = pivot; base.poseKind=spec.pivotAxisIn?'rotateAxis':'rotateY';
      if(spec.pivotAxisIn){
        const norm=Math.hypot(...spec.pivotAxisIn);
        if(!Number.isFinite(norm)||norm<1e-9){b.check('composed.invalid-motion','error','geometry','Invalid pivot axis','Pivot axis must be finite and nonzero.');continue;}
        base.pivotAxisLocal=spec.pivotAxisIn.map(n=>n/norm);
      }
      base.hingeSign = spec.hingeSign ?? 1; base.maxAngleDeg = Math.max(0, angle); base.angleDeg = Math.max(0, angle);
      // Outer radius is measured from the actual pivot to the farthest bounding
      // corner. A pivot offset outside the group must not under-report sweep.
      const r=Math.hypot(Math.max(Math.abs(min[0]-pivot[0]),Math.abs(max[0]-pivot[0])),Math.max(Math.abs(min[2]-pivot[2]),Math.abs(max[2]-pivot[2])));
      const envCenter: Vec3 = [pivot[0], center[1], pivot[2]];
      if(spec.pivotAxisIn){
        const radii=[0,1,2].map(a=>Math.max(Math.abs(min[a]-pivot[a]),Math.abs(max[a]-pivot[a])));
        const radius=Math.hypot(...radii);
        base.envelopes=[{center:pivot,size:[2*radius,2*radius,2*radius]}];
        base.description+=' · broad spherical bound; sampled poses required for clearance.';
      }else base.envelopes = [{ center: envCenter, size: [2 * r, size[1], 2 * r] }];
    }
    b.addMotion(base);
  }
  // Purchased hardware already has a dedicated installation step. A
  // mechanism check is not a second install: verify only after the group
  // fabrication and hardware steps (including their own dependencies).
  for (const g of motionByGroup.keys()) {
    const groupMembers=ordered.filter(x=>(x.group??x.id)===g);
    const hardware=groupMembers.filter(x=>x.kind==='bought'&&x.itemKey);
    if (!hardware.length) continue;
    const dependencies=groupMembers.map(x=>p(`step-${x.id}`)).filter(id=>b.steps.some(s=>s.id===id));
    const primWithMotion=groupMembers.find(x=>x.motion);
    b.addStep({ id: p(`verify-motion-${g}`), title: `Verify motion and adjustments for ${g}`, instruction: `After the members and hardware are installed, test and adjust the movement. ${primWithMotion?.motion?.note || 'Confirm manufacturer mounting positions, limits and fastener schedule.'}`, tools: ['drill-driver', 'tape-measure', 'square'], hardware: [], partIds: [], dependsOn: dependencies, checkMeasurement: 'Operate unloaded through the full range, verify no binding or unintended contact, and confirm hardware ratings against actual product data.', caution: 'Motion approximation may not reflect manufacturer kinematics; verify product instructions and access before assembly.' });
  }
  b.check('composed.scope', 'info', 'geometry', 'Composed assembly scope', 'Composed assemblies flow through typed primitives to stock allocation, parts, solids, motions, steps, BOM, exports and the fabrication auditor. Supports, loads, hardware-specific drilling and code compliance remain subject to separate engineering checks; placeholder primitives block readiness.', { primitives: primsRaw.length });
  return b.result();
}
