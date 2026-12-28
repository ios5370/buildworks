import { instanceConflict, canonicalNominal, primitiveStockDimensions, primitiveMaterial, resolvePrimitiveGeometry, instanceId, locatePrimitiveInstance } from './components/composedGeometry';
import type { ComposedPrimitive } from './components/composed';
import { rotateY } from './geometry';
import type {
  AssumptionItem,
  ConnectionIntent,
  EnvelopeConfig,
  EnvelopeDefectCode,
  EnvelopeLayer,
  FloorBuildUpConfig,
  EnvelopePhysicalModel,
  FloorBuildUpLayer,
  MaterialOverride,
  ConstraintItem,
  DesignNode,
  ExistingObject,
  InventoryItem,
  LibraryItem,
  Placement,
  Project,
  PurchaseCatalogItem,
  ShoppingProgress,
  ShedDesignConstraints,
  UnknownItem,
} from './types';
import { COMPONENTS, defaultsFor, getComponent, resolvedParams } from './components';
import { newId } from './evaluate';
import { EXISTING_OBJECT_PRESETS, existingObjectFromPreset, DEFAULT_TOOL_IDS, TOOL_CATALOG } from './catalog';
import { instantiateLibraryItem } from './library';
import { followsAutomaticShedPlacement, recommendedShedPlacement } from './shedSearch';
import { buildEnvelopePreset, type EnvelopePresetKey } from './envelope';

export type Operation =
  | { op: 'rename'; name: string }
  | { op: 'setNotes'; notes: string }
  | { op: 'setSpace'; patch: Partial<Project['space']> }
  | { op: 'setErgonomics'; patch: Partial<Project['ergonomics']> }
  | { op: 'setLoads'; patch: Partial<Project['loads']> }
  | { op: 'setPreferences'; patch: Partial<Project['preferences']> }
  | { op: 'setSite'; patch: Partial<Project['site']> }
  | { op: 'setTools'; owned?: string[]; notes?: string }
  | { op: 'setShedConstraints'; patch: Partial<ShedDesignConstraints> }
  | { op: 'setTransport'; patch: Partial<NonNullable<Project['transport']>> }
  | { op: 'setLocked'; locked: boolean }
  | { op: 'setNodeParam'; nodeId: string; key: string; value: unknown }
  | { op: 'setParamsForType'; type: string; patch: Record<string, unknown> }
  | { op: 'setNodePlacement'; nodeId: string; patch: Partial<Placement> }
  | { op: 'renameNode'; nodeId: string; name: string }
  | { op: 'addComponent'; type: string; name?: string; params?: Record<string, unknown>; placement?: Partial<Placement> }
| { op: 'addComposedPrimitive'; nodeId: string; primitive: Record<string, unknown> }
| { op: 'updateComposedPrimitive'; nodeId: string; primitiveId: string; instance?: number; patch: Record<string, unknown> }
| { op: 'removeComposedPrimitive'; nodeId: string; primitiveId: string }
| { op: 'reorderComposedPrimitive'; nodeId: string; primitiveId: string; toIndex: number }
  | { op: 'removeNode'; nodeId: string }
  | { op: 'duplicateNode'; nodeId: string; dx?: number; dz?: number; dy?: number; rotYDeg?: number; name?: string }
  | { op: 'insertAssemblyById'; libraryItemId: string; x?: number; z?: number; y?: number; rotY?: number; name?: string }
  | { op: 'insertAssembly'; libraryItem: LibraryItem; x?: number; z?: number; y?: number; rotY?: number; name?: string }
  | { op: 'addExistingObject'; preset?: string; object?: Partial<ExistingObject>; x?: number; z?: number }
  | { op: 'updateExistingObject'; objectId: string; patch: Partial<ExistingObject> }
  | { op: 'removeExistingObject'; objectId: string }
  | { op: 'addConstraint'; constraint: Omit<ConstraintItem, 'id'> }
  | { op: 'updateConstraint'; id: string; patch: Partial<ConstraintItem> }
  | { op: 'removeConstraint'; id: string }
  | { op: 'updateAssumption'; id: string; patch: Partial<AssumptionItem> }
  | { op: 'addUnknown'; unknown: Omit<UnknownItem, 'id'> }
  | { op: 'updateUnknown'; id: string; patch: Partial<UnknownItem> }
  | { op: 'removeUnknown'; id: string }
  | { op: 'setStepComplete'; stepId: string; complete: boolean }
  | { op: 'setShoppingState'; itemKey: string; patch: ShoppingProgress }
  | { op: 'substituteCatalogItem'; requestedKey: string; substituteKey: string | null }
  | { op: 'applyShedCandidate'; params: Record<string, unknown>; name?: string }
  | { op: 'adjustShedSize'; deltaWidth?: number; deltaDepth?: number; deltaWallHeight?: number }
  | { op: 'acceptRelaxation'; key: 'sheet-cut-policy' | 'no-rips' | 'owned-tools' | 'min-area'; value?: number | string; label: string }
  | { op: 'setConstraintByKey'; key: string; value: unknown }
  | { op: 'setBuildUpOpening'; patch: Partial<NonNullable<Project['buildUp']>['opening']> }
  | { op: 'setBuildUpExterior'; patch: Partial<NonNullable<NonNullable<Project['buildUp']>['exterior']>> }
  | { op: 'setBuildUpLocks'; patch: Partial<NonNullable<Project['buildUp']>['locks']> }
  | { op: 'setBuildUpLayer'; layerId: string; patch: Partial<FloorBuildUpLayer> }
  | { op: 'setBuildUpLayerThickness'; layerId: string; thicknessIn: number; source?: FloorBuildUpLayer['source']; evidence?: string }
  | { op: 'setConnectionIntent'; intentId: string; patch: Partial<ConnectionIntent>; clearFasteners?: boolean }
  | { op: 'addConnectionIntent'; intent: ConnectionIntent }
  | { op: 'removeConnectionIntent'; intentId: string }
  | { op: 'setMaterialOverride'; override: MaterialOverride }
  | { op: 'removeMaterialOverride'; overrideId: string }
  | { op: 'reconcileShoppingTicks'; ticks: Record<string, ShoppingProgress>; fingerprint: string }
  | { op: 'applyEnvelopePreset'; preset: EnvelopePresetKey }
  | { op: 'setEnvelope'; patch: Partial<EnvelopeConfig> }
  | { op: 'updateEnvelopeLayer'; layerId: string; patch: Partial<EnvelopeLayer> }
  | { op: 'addEnvelopeLayer'; layer: EnvelopeLayer }
  | { op: 'removeEnvelopeLayer'; layerId: string }
  | { op: 'setEnvelopeDefect'; code: EnvelopeDefectCode; active: boolean; layerId?: string; note?: string }
  | { op: 'setPlanterWater'; patch: Partial<NonNullable<EnvelopeConfig['planter']>> }
  | { op: 'setContinuousInsulation'; system: 'wall' | 'roof'; thicknessIn: number; rPerIn?: number }
  | { op: 'setEnvelopePhysical'; patch: Partial<EnvelopePhysicalModel> }
  | { op: 'removeEnvelope' };

export interface OperationContext {
  library?: LibraryItem[];
  catalog?: PurchaseCatalogItem[];
  inventory?: InventoryItem[];
}

export interface OperationResult {
  project: Project;
  added?: { nodeId?: string; objectId?: string; libraryItemId?: string };
  changes: string[];
}

export class OperationError extends Error {
  constructor(message: string, public index: number, public operation: string) {
    super(message);
    this.name = 'OperationError';
  }
}

function num(v: unknown, label: string, opts: { min?: number; max?: number; allowZero?: boolean } = {}): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(`${label} must be a finite number.`);
  const min = opts.min ?? (opts.allowZero ? 0 : -Infinity);
  if (n < min - 1e-9) throw new Error(`${label} must be at least ${min}.`);
  if (opts.max !== undefined && n > opts.max + 1e-9) throw new Error(`${label} must be at most ${opts.max}.`);
  return n;
}

function positiveSpacePatch(patch: Partial<Project['space']>, cur: Project['space']) {
  const next = { ...cur, ...patch };
  next.width = num(next.width, 'Space width', { min: 6, max: 2000 });
  next.depth = num(next.depth, 'Space depth', { min: 6, max: 2000 });
  next.height = num(next.height, 'Space height', { min: 6, max: 1000 });
  return next;
}

function findNode(project: Project, nodeId: string): DesignNode {
  const n = project.design.nodes.find((x) => x.id === nodeId);
  if (!n) throw new Error(`Design node "${nodeId}" not found.`);
  return n;
}

function recomputeShedPlacement(project: Project, node: DesignNode) {
  if (node.type === 'shed.gable') {
    node.placement = recommendedShedPlacement(project,resolvedParams(node));
  }
}

const COMPOSED_KINDS = ['board', 'panel', 'bought', 'reference'];
const COMPOSED_KEYS = new Set(['id', 'name', 'kind', 'nominal', 'material', 'thicknessIn', 'lengthIn', 'widthIn', 'sizeIn', 'lengthAxis', 'thicknessAxis', 'orientation', 'grain', 'canRotate', 'stockQualification', 'centerIn', 'rotY', 'role', 'group', 'attach', 'pattern', 'part', 'partNote', 'cutOps', 'itemKey', 'qty', 'unit', 'motion', 'placeholder', 'notes', 'visualOnly', 'permitContact', 'color', 'weightLb', 'installOrder', 'mountPointIn', 'drillAxis', 'mountNote', 'fastenerLengthIn', 'fastenerHeadDiameterIn', 'mountTarget']);
function validateComposedPrimitive(node: DesignNode, input: Record<string, unknown>, opts: { existingId?: string; primitives?: any[] } = {}): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Composed primitive must be an object.');
  for (const k of Object.keys(input)) if (!COMPOSED_KEYS.has(k)) throw new Error(`Unknown composed primitive field "${k}".`);
  const out: Record<string, unknown> = structuredClone(input);
  if (opts.existingId) out.id = opts.existingId;
  if (out.id !== undefined && (typeof out.id !== 'string' || !/^[a-z][a-z0-9_-]{1,60}$/i.test(out.id))) throw new Error('Primitive id must be a short alphanumeric identifier.');
  if (typeof out.name !== 'string' || !out.name.trim()) throw new Error('Primitive name is required.');
  out.name = out.name.trim().slice(0, 120);
  if (!COMPOSED_KINDS.includes(String(out.kind))) throw new Error(`Primitive kind must be one of ${COMPOSED_KINDS.join(', ')}.`);
  const num = (v: unknown, label: string, o: { min?: number; max?: number; allowZero?: boolean } = {}) => {
    const n = (typeof v==='number'||typeof v==='string'&&v.trim())?Number(v):NaN;
    if (!Number.isFinite(n)) throw new Error(`${label} must be finite.`);
    if (o.allowZero ? n < 0 : n <= 0) throw new Error(`${label} must be ${o.allowZero ? 'zero or greater' : 'greater than zero'}.`);
    if (o.min !== undefined && n < o.min) throw new Error(`${label} must be at least ${o.min}.`);
    if (o.max !== undefined && n > o.max) throw new Error(`${label} must be at most ${o.max}.`);
    return n;
  };
  if (out.sizeIn !== undefined) {
    if (!Array.isArray(out.sizeIn) || out.sizeIn.length !== 3) throw new Error('sizeIn must be [x, y, z] inches.');
    out.sizeIn = out.sizeIn.map((v: any, i: number) => num(v, `sizeIn[${i}]`, { max: 600 }));
  }
  if (out.centerIn !== undefined) {
    if (!Array.isArray(out.centerIn) || out.centerIn.length !== 3) throw new Error('centerIn must be [x, y, z] inches.');
    out.centerIn = out.centerIn.map((v: any) => { const n = (typeof v==='number'||typeof v==='string'&&v.trim())?Number(v):NaN; if (!Number.isFinite(n)) throw new Error('centerIn must be finite.'); return n; });
  }
  if (out.rotY !== undefined) {
    if (out.rotY===null||!Number.isFinite(Number(out.rotY))) throw new Error('rotY must be finite degrees.');
    out.rotY=Number(out.rotY);
  }
  if (out.lengthAxis !== undefined && !['x', 'y', 'z'].includes(String(out.lengthAxis))) throw new Error('lengthAxis must be x, y or z.');
  if(out.thicknessAxis!==undefined&&!['x','y','z'].includes(String(out.thicknessAxis)))throw Error('thicknessAxis must be x, y or z.');
  if(out.orientation!==undefined&&!['flat','edge'].includes(String(out.orientation)))throw Error('orientation must be flat or edge.');
  if(out.grain!==undefined&&!['length','width','none'].includes(String(out.grain)))throw Error('grain must be length, width or none.');
  if(out.canRotate!==undefined&&typeof out.canRotate!=='boolean')throw Error('canRotate must be boolean.');
  if (out.kind === 'board') {
    if (typeof out.nominal !== 'string' || !out.nominal.trim()) throw new Error('Board primitive needs a nominal lumber section (e.g. 2x4).');
    const nominal=canonicalNominal(out.nominal);
    if(!nominal)throw new Error('Unknown nominal section. Select catalog stock.');
    out.nominal=nominal;
    out.lengthIn = num(out.lengthIn, 'lengthIn', { max: 600 });
  } else if (out.kind === 'panel') {
    if (!out.sizeIn||out.lengthIn!==undefined) out.lengthIn = num(out.lengthIn, 'lengthIn', { max: 600 });
    if (!out.sizeIn||out.widthIn!==undefined) out.widthIn = num(out.widthIn, 'widthIn', { max: 600 });
    out.thicknessIn = num(out.thicknessIn ?? 0.75, 'thicknessIn', { max: 12 });
  } else if (out.kind === 'bought') {
    if (typeof out.itemKey !== 'string' || !out.itemKey.trim()) throw new Error('Bought primitive needs itemKey.');
    out.qty = num(out.qty ?? 1, 'qty', { max: 999 });
    if (!Number.isInteger(out.qty) || out.pattern) throw new Error('Use whole purchased quantities and qty instead of a pattern.');
  } else {
    if (!out.sizeIn) { if (!out.lengthIn || !out.widthIn) throw new Error('Reference primitive needs sizeIn or lengthIn+widthIn.'); out.sizeIn = [num(out.lengthIn, 'lengthIn', { max: 600 }), 24, num(out.widthIn, 'widthIn', { max: 600 })]; }
  }
  if(out.kind==='board'){
    if(out.thicknessIn!==undefined)out.thicknessIn=num(out.thicknessIn,'thicknessIn',{max:12});
    if(out.widthIn!==undefined)out.widthIn=num(out.widthIn,'widthIn',{max:600});
  }
  if((out.kind==='board'||out.kind==='panel'||out.material!==undefined)&&!primitiveMaterial(out as unknown as ComposedPrimitive))
    throw Error('Unknown or incompatible stock material for primitive.');
  if((out.kind==='board'||out.kind==='panel')&&!primitiveStockDimensions(out as unknown as ComposedPrimitive))
    throw Error('Contradictory or ambiguous stock dimensions; specify length and thickness axes and actual stock.');
  if (out.attach !== undefined) {
    const a: any = out.attach; if (!a || typeof a !== 'object') throw new Error('attach must be an object.');
    if (typeof a.to !== 'string' || !['top', 'bottom', 'front', 'back', 'left', 'right'].includes(String(a.face))) throw new Error('attach needs target id and face top|bottom|front|back|left|right.');
    if (a.offsetIn !== undefined) { if (!Array.isArray(a.offsetIn) || a.offsetIn.length !== 3 || a.offsetIn.some((v: any) => v===null||!Number.isFinite(Number(v)))) throw new Error('attach.offsetIn must be [x,y,z] inches.');
      a.offsetIn=a.offsetIn.map(Number);
    }
    if(a.instance!==undefined&&(!Number.isInteger(a.instance)||a.instance<1||a.instance>200))throw Error('attach.instance must be a whole instance number.');
    if(Object.keys(a).some(k=>!['to','face','offsetIn','instance'].includes(k)))throw Error('Unknown attachment field.');
  }
  if (out.pattern !== undefined) {
    const pt: any = out.pattern; if (!pt || !['x', 'y', 'z'].includes(String(pt.axis))) throw new Error('pattern axis must be x, y or z.');
    if (!Number.isInteger(Number(pt.count)) || (Number(pt.count)>1 && Number(pt.pitchIn)===0)) throw new Error('Patterns require whole counts and nonzero spacing.');
    out.pattern = { axis: pt.axis, count: num(pt.count, 'pattern.count', { min: 1, max: 200 }), pitchIn: num(pt.pitchIn, 'pattern.pitchIn', { max: 600, allowZero: true }) };
  }
  if (out.motion !== undefined) {
    const mo: any = out.motion; if (!mo || !['drawer', 'door', 'slide', 'container', 'access'].includes(String(mo.kind))) throw new Error('motion.kind must be drawer|door|slide|container|access.');
    if (mo.travelIn !== undefined) mo.travelIn=num(mo.travelIn, 'motion.travelIn', { max: 600, allowZero: true });
    if (mo.angleDeg !== undefined) mo.angleDeg=num(mo.angleDeg, 'motion.angleDeg', { max: 180, allowZero: true });
    for(const k of ['direction','pivotOffsetIn','pivotAxisIn']){
      if(mo[k]===undefined)continue;
      if(!Array.isArray(mo[k])||mo[k].length!==3||mo[k].some((v:any)=>v===null||!Number.isFinite(Number(v))))throw Error('motion.'+k+' must be [x,y,z].');
      mo[k]=mo[k].map(Number);
      if(k!=='pivotOffsetIn'&&Math.hypot(...mo[k])<1e-9)throw Error('motion.'+k+' cannot be zero.');
      if(k==='pivotAxisIn'){const norm=Math.hypot(...mo[k]);mo[k]=mo[k].map((v:number)=>v/norm);}
    }
  }
  if (out.installOrder !== undefined && !Number.isFinite(Number(out.installOrder))) throw new Error('installOrder must be finite.');
  for (const k of ['mountPointIn', 'drillAxis'] as const) {
    if ((out as any)[k] !== undefined) {
      const v: any = (out as any)[k];
      if (!Array.isArray(v) || v.length !== 3 || v.some((x: any) => !Number.isFinite(Number(x)))) throw new Error(`${k} must be [x, y, z].`);
    }
  }
  if (out.drillAxis && Math.hypot(...(out.drillAxis as number[])) < 1e-9) throw new Error('A drill axis cannot be zero.');
  for (const k of ['mountPointIn', 'drillAxis'] as const) if (Array.isArray(out[k])) out[k] = out[k].map(Number);
  for(const k of ['fastenerLengthIn','fastenerHeadDiameterIn'])if(out[k]!==undefined)out[k]=num(out[k],k,{max:24});
  if(out.mountTarget!==undefined&&(typeof out.mountTarget!=='string'||!out.mountTarget.trim()))throw Error('mountTarget must name an exact solid instance.');
  if (out.installOrder !== undefined) out.installOrder = Number(out.installOrder);
  return out;
}
function composedNode(project: Project, nodeId: string): DesignNode {
  const n = findNode(project, nodeId);
  if (n.type !== 'composed.assembly') throw new Error(`Node ${nodeId} is not a composed.assembly.`);
  if (!Array.isArray(n.params.primitives)) n.params.primitives = [];
  return n;
}

/** Revalidate the whole small composition at its authoritative operation
 * boundary, including dependencies invalidated by changes to the parent. */
function assertComposedSet(prims:ComposedPrimitive[]):void{
  const conflict=instanceConflict(prims);
  if(conflict)throw Error(conflict);
  const invalid=resolvePrimitiveGeometry(prims).find(r=>r.error);
  if(invalid)throw Error(invalid.error);
}
/** Split only the selected repeated family into independent occurrences.
 * Preserve every generated ID and exact pose, and keep attached offsets
 * relative to the original supporting face rather than baking world poses. */
function splitComposedPattern(prims:ComposedPrimitive[], id:string):void{
  const idx=prims.findIndex(p=>p.id===id), parent=prims[idx];
  const count=parent?.pattern?.count??1;
  if(count<2)return;
  const geo=resolvePrimitiveGeometry(prims);
  const base=geo.find(r=>r.primId===id)!;
  if(base.error||base.instances.length!==count)throw Error(base.error??'Pattern has no resolved instances.');
  const replacements=base.instances.map((inst,k)=>{
    const copy:ComposedPrimitive=structuredClone(parent);
    if(parent.motion&&!parent.group)copy.group=parent.id;
    copy.id=inst.instId;copy.name=`${parent.name} (${k+1} of ${count})`;delete copy.pattern;
    if(copy.attach){
      const target=locatePrimitiveInstance(prims,copy.attach.to,copy.attach.instance)!;
      const tg=geo.find(r=>r.primId===target.primitive.id)?.instances[target.index-1];
      if(!tg)throw Error('Pattern attachment target unresolved.');
      const delta=inst.center.map((v,i)=>v-base.instances[0].center[i]) as [number,number,number];
      const local=rotateY(delta,-tg.rotY);
      copy.attach.offsetIn=local.map((v,i)=>v+(copy.attach!.offsetIn?.[i]??0)) as [number,number,number];
    }else copy.centerIn=inst.center;
    return copy;
  });
  prims.splice(idx,1,...replacements);
  for(const child of prims)if(child.attach?.to===id&&child.attach.instance!==undefined){
    child.attach.to=instanceId(id,child.attach.instance);delete child.attach.instance;
  }
}
/** Apply validated typed operations atomically to a deep clone of the project. */
export function applyOperations(projectInput: Project, ops: Operation[], ctx: OperationContext = {}): OperationResult {
  const project: Project = structuredClone(projectInput);
  const changes: string[] = [];
  let added: OperationResult['added'];
  if (project.locked && ops.some((o) => o.op !== 'setLocked')) {
    throw new OperationError('Project is locked. Unlock it before making changes.', 0, ops.find((o) => o.op !== 'setLocked')?.op ?? 'locked');
  }

  ops.forEach((operation, index) => {
    try {
      switch (operation.op) {
        case 'rename':
          if (!operation.name?.trim()) throw new Error('Project name cannot be empty.');
          project.name = operation.name.trim();
          changes.push(`Renamed project to "${project.name}"`);
          break;
        case 'setNotes':
          project.notes = String(operation.notes ?? '');
          changes.push('Updated project notes');
          break;
        case 'setSpace': {
          const before = project.space;
          const autoSheds=project.design.nodes.filter(n=>followsAutomaticShedPlacement(project,n));
          project.space = positiveSpacePatch(operation.patch, project.space);
          for (const n of autoSheds) recomputeShedPlacement(project, n);
          changes.push(`Space ${before.width}x${before.depth}x${before.height} → ${project.space.width}x${project.space.depth}x${project.space.height} in`);
          break;
        }
        case 'setErgonomics': {
          const e = { ...project.ergonomics, ...operation.patch };
          e.userHeightIn = num(e.userHeightIn, 'User height', { min: 40, max: 90 });
          e.workZoneDepthIn = num(e.workZoneDepthIn, 'Work zone depth', { min: 0, max: 120 });
          if (!['precision', 'general', 'heavy', 'seated', 'gardening'].includes(e.primaryTask)) throw new Error('Invalid ergonomic task.');
          project.ergonomics = e;
          changes.push(`Ergonomics: user ${e.userHeightIn} in, task ${e.primaryTask}, work zone ${e.workZoneDepthIn} in`);
          break;
        }
        case 'setLoads': {
          const l = { ...project.loads, ...operation.patch };
          for (const k of Object.keys(l) as Array<keyof Project['loads']>) l[k] = num(l[k], `Load "${k}"`, { allowZero: true, max: 100000 });
          project.loads = l;
          const changed = Object.keys(operation.patch).join(', ');
          changes.push(`Updated loads: ${changed}`);
          break;
        }
        case 'setPreferences': {
          const p = { ...project.preferences, ...operation.patch };
          p.budget = num(p.budget, 'Budget', { allowZero: true, max: 1e7 });
          p.kerfIn = num(p.kerfIn, 'Kerf', { allowZero: true, max: 1 });
          p.trimAllowanceIn = num(p.trimAllowanceIn, 'Trim allowance', { allowZero: true, max: 4 });
          p.contingencyPct = num(p.contingencyPct, 'Contingency %', { allowZero: true, max: 100 });
          p.taxRatePct = num(p.taxRatePct, 'Tax rate %', { allowZero: true, max: 30 });
          project.preferences = p;
          changes.push(`Preferences updated: ${Object.keys(operation.patch).join(', ')}`);
          break;
        }
        case 'setSite': {
          project.site = { ...project.site, ...operation.patch };
          const resolved = !!(project.site.municipality.trim() && project.site.county.trim());
          if (operation.patch.jurisdictionResolved === undefined) project.site.jurisdictionResolved = resolved;
          changes.push(`Site: ${project.site.municipality || '(city unknown)'}, ${project.site.county || '(county unknown)'}, ${project.site.state}`);
          break;
        }
        case 'setTools': {
          if (operation.owned) {
            const valid = new Set(TOOL_CATALOG.map((t) => t.id));
            const bad = operation.owned.filter((t) => !valid.has(t));
            if (bad.length) throw new Error(`Unknown tool id(s): ${bad.join(', ')}`);
            project.tools = { ...project.tools, owned: Array.from(new Set(operation.owned)) };
          } else if (operation.owned === undefined && operation.notes === undefined) {
            project.tools = { ...project.tools, owned: [...DEFAULT_TOOL_IDS] };
          }
          if (operation.notes !== undefined) project.tools.notes = operation.notes;
          changes.push(`Tools owned: ${project.tools.owned.join(', ') || 'none'}`);
          break;
        }
        case 'setShedConstraints': {
          const sc = { ...project.shed, ...operation.patch };
          sc.minFloorAreaSqFt = num(sc.minFloorAreaSqFt, 'Minimum floor area', { allowZero: true, max: 5000 });
          sc.maxFloorAreaSqFt = num(sc.maxFloorAreaSqFt, 'Maximum floor area', { min: sc.minFloorAreaSqFt, max: 100000 });
          sc.minDoorWidthIn = num(sc.minDoorWidthIn, 'Minimum door width', { min: 12, max: 96 });
          sc.maxSupplierCuts = num(sc.maxSupplierCuts ?? 0, 'Max supplier cuts', { allowZero: true, max: 20 });
          if (!sc.allowSupplierCuts) sc.maxSupplierCuts = Math.min(sc.maxSupplierCuts, 20);
          sc.maxWidthIn = num(sc.maxWidthIn, 'Max width', { min: 48, max: 600 });
          sc.maxDepthIn = num(sc.maxDepthIn, 'Max depth', { min: 48, max: 600 });
          if (sc.wallHeightsIn.length === 0) throw new Error('At least one wall height must be in the search set.');
          project.shed = sc;
          changes.push(`Design constraints updated: ${Object.keys(operation.patch).join(', ')}`);
          break;
        }
        case 'setTransport': {
          const cur = project.transport ?? { doorwayWidthIn: 36, doorwayHeightIn: 80, maxLiftLb: 50, notes: '' };
          const tr = { ...cur, ...operation.patch };
          tr.doorwayWidthIn = num(tr.doorwayWidthIn, 'Doorway width', { min: 12, max: 240 });
          tr.doorwayHeightIn = num(tr.doorwayHeightIn, 'Doorway height', { min: 24, max: 240 });
          if (tr.maxLiftLb !== undefined) tr.maxLiftLb = num(tr.maxLiftLb, 'Max lift', { allowZero: true, max: 1000 });
          project.transport = tr;
          changes.push(`Transport opening: ${tr.doorwayWidthIn} W x ${tr.doorwayHeightIn} H in`);
          break;
        }
        case 'setLocked':
          project.locked = !!operation.locked;
          changes.push(project.locked ? 'Locked project' : 'Unlocked project');
          break;
        case 'setNodeParam': {
          const n = findNode(project, operation.nodeId);
          const def = getComponent(n.type);
          if (!def) throw new Error(`Unknown component type "${n.type}".`);
          const field = def.fields.find((f) => f.key === operation.key);
          if (!field) throw new Error(`Unknown parameter "${operation.key}" for ${def.label}.`);
          let value = operation.value;
          if (field.type === 'number') {
            value = num(value, field.label, { min: field.min, max: field.max });
          } else if (field.type === 'boolean') {
            value = !!value;
          } else if (field.type === 'select') {
            if (!field.options?.some((o) => o.value === String(value))) throw new Error(`Invalid option for ${field.label}.`);
            value = String(value);
          } else if (field.type === 'text') {
            value = String(value ?? '');
          }
          const autoPlace=followsAutomaticShedPlacement(project,n);
          n.params = { ...defaultsFor(n.type), ...n.params, [operation.key]: value };
          if (autoPlace && ['width', 'depth','roofOverhangEnd', 'floorSystem', 'roofStyle'].includes(operation.key)) recomputeShedPlacement(project, n);
          changes.push(`${n.name}: ${field.label} → ${typeof value === 'boolean' ? (value ? 'on' : 'off') : value}${field.unit ? ' ' + field.unit : ''}`);
          break;
        }
        case 'setParamsForType': {
          const def = getComponent(operation.type);
          if (!def) throw new Error(`Unknown component type "${operation.type}".`);
          const n = project.design.nodes.find((x) => x.kind === 'component' && x.type === operation.type);
          if (!n) throw new Error(`No component of type "${operation.type}" is present in this project.`);
          const nextParams: Record<string, unknown> = { ...defaultsFor(n.type), ...n.params };
          for (const [key, raw] of Object.entries(operation.patch)) {
            const field = def.fields.find((f) => f.key === key);
            if (!field) throw new Error(`Unknown parameter "${key}" for ${def.label}.`);
            let value = raw;
            if (field.type === 'number') value = num(value, field.label, { min: field.min, max: field.max });
            else if (field.type === 'boolean') value = !!value;
            else if (field.type === 'select') {
              if (!field.options?.some((o) => o.value === String(value))) throw new Error(`Invalid option for ${field.label}.`);
              value = String(value);
            } else if (field.type === 'text') value = String(value ?? '');
            nextParams[key] = value;
          }
          const autoPlace=followsAutomaticShedPlacement(project,n);
          n.params = nextParams;
          if (autoPlace && Object.keys(operation.patch).some((k) => ['width', 'depth','roofOverhangEnd', 'floorSystem', 'roofStyle'].includes(k))) recomputeShedPlacement(project, n);
          changes.push(`${n.name}: updated ${Object.keys(operation.patch).join(', ')}`);
          break;
        }
        case 'setNodePlacement': {
          const n = findNode(project, operation.nodeId);
          const before = { ...n.placement };
          const pl = { ...n.placement, ...operation.patch };
          pl.x = num(pl.x, 'Placement X');
          pl.y = num(pl.y, 'Placement Y');
          pl.z = num(pl.z, 'Placement Z');
          pl.rotY = num(pl.rotY, 'Rotation', { allowZero: true });
          n.placement = pl;
          changes.push(`Moved "${n.name}" from (${before.x.toFixed(2)}, ${before.z.toFixed(2)}) to (${pl.x.toFixed(2)}, ${pl.z.toFixed(2)})${pl.rotY !== before.rotY ? `, rotated ${pl.rotY}°` : ''}`);
          break;
        }
        case 'renameNode': {
          const n = findNode(project, operation.nodeId);
          if (!operation.name?.trim()) throw new Error('Component name cannot be empty.');
          const old = n.name;
          n.name = operation.name.trim();
          changes.push(`Renamed "${old}" to "${n.name}"`);
          break;
        }
        case 'addComponent': {
          const def = getComponent(operation.type);
          if (!def) throw new Error(`Unknown component type "${operation.type}".`);
          if (operation.type === 'shed.gable' && project.design.nodes.some((n) => n.type === 'shed.gable')) throw new Error('Only one shed structure per project is supported.');
          const nodeId = newId('n');
          const count = project.design.nodes.length;
          const placement: Placement = {
            x: operation.placement?.x ?? project.space.width / 2,
            y: operation.placement?.y ?? def.defaultPlacement?.y ?? 0,
            z: operation.placement?.z ?? Math.min(project.space.depth - 24, project.space.depth / 2 + (count % 3) * 8),
            rotY: operation.placement?.rotY ?? 0,
          };
          const n: DesignNode = {
            id: nodeId,
            kind: 'component',
            type: operation.type,
            name: operation.name?.trim() || def.label,
            placement,
            params: { ...defaultsFor(operation.type), ...structuredClone(operation.params ?? {}) },
          };
          if(operation.type==='composed.assembly'&&Array.isArray(n.params.primitives)&&n.params.primitives.length){
            n.params.primitives=n.params.primitives.map(input=>validateComposedPrimitive(n,input as Record<string,unknown>));
            assertComposedSet(n.params.primitives as ComposedPrimitive[]);
          }
          if (operation.type === 'shed.gable' && operation.placement===undefined) recomputeShedPlacement(project, n);
          project.design.nodes.push(n);
          added = { nodeId };
          changes.push(`Added ${def.label} "${n.name}" at (${placement.x.toFixed(1)}, ${placement.z.toFixed(1)})`);
          break;
        }
        case 'addComposedPrimitive': {
          const n = composedNode(project, operation.nodeId);
          const prims = n.params.primitives as any[];
          const input = validateComposedPrimitive(n, operation.primitive);
          let id = String(input.id ?? '');
          if (!id) { let k = prims.length + 1; while (prims.some((x) => x.id === `p${k}`)) k++; id = `p${k}`; }
          if (prims.some((x) => x.id === id)) throw new Error(`Primitive id "${id}" already exists.`);
          input.id = id;
          const att: any=input.attach;
          if(att?.to===id)throw Error('Primitive cannot attach to itself.');
          prims.push(input);
          assertComposedSet(prims);
          changes.push(`Added composed primitive "${String(input.name)}" (${String(input.kind)})${input.attach ? ` attached ${String((input.attach as any).face)} of ${String((input.attach as any).to)}` : ''}`);
          break;
        }
        case 'updateComposedPrimitive': {
          const n = composedNode(project, operation.nodeId);
          const prims = n.params.primitives as any[];
          const found=locatePrimitiveInstance(prims,operation.primitiveId,operation.instance);
          if(!found)throw Error(`Composed primitive "${operation.primitiveId}" not found.`);
          const targetedId=instanceId(found.primitive.id,found.index);
          if((operation.instance!==undefined||operation.primitiveId!==found.primitive.id)&&found.primitive.pattern)
            splitComposedPattern(prims,found.primitive.id);
          const idx=prims.findIndex(x=>x.id===targetedId);
          if(idx<0)throw Error('Pattern instance resolution failed.');
          if(operation.patch&&('id' in operation.patch||'kind' in operation.patch)){
            if('id' in operation.patch&&operation.patch.id!==targetedId)throw Error('Primitive id cannot change; remove/add instead.');
            if('kind' in operation.patch&&operation.patch.kind!==prims[idx].kind)throw Error('Primitive kind cannot change; remove/add instead.');
          }
          const merged=validateComposedPrimitive(n,{...prims[idx],...operation.patch,id:prims[idx].id,kind:prims[idx].kind},{existingId:prims[idx].id});
          prims[idx]=merged;
          assertComposedSet(prims);
          changes.push(`Updated composed primitive "${String(merged.name)}" (${operation.primitiveId}): ${Object.keys(operation.patch ?? {}).join(', ')}`);
          break;
        }
        case 'removeComposedPrimitive': {
          const n = composedNode(project, operation.nodeId);
          const prims = n.params.primitives as any[];
          const target = prims.find((x) => x.id === operation.primitiveId);
          if (!target) throw new Error(`Composed primitive "${operation.primitiveId}" not found.`);
          if(prims.some(x=>x.attach&&locatePrimitiveInstance(prims,x.attach.to,x.attach.instance)?.primitive.id===operation.primitiveId))throw Error('Remove attached child primitives first.');
          if(prims.some(x=>x.mountTarget&&locatePrimitiveInstance(prims,x.mountTarget)?.primitive.id===operation.primitiveId))throw Error('Remove dependent mounting hardware first.');
          n.params.primitives = prims.filter((x) => x.id !== operation.primitiveId);
          assertComposedSet(n.params.primitives as ComposedPrimitive[]);
          changes.push(`Removed composed primitive "${String(target.name)}" (${operation.primitiveId})`);
          break;
        }
        case 'reorderComposedPrimitive': {
          const n = composedNode(project, operation.nodeId);
          const prims = n.params.primitives as any[];
          const idx = prims.findIndex((x) => x.id === operation.primitiveId);
          if (idx < 0) throw new Error(`Composed primitive "${operation.primitiveId}" not found.`);
          const target = Math.max(0, Math.min(prims.length - 1, Math.round(Number(operation.toIndex))));
          if (!Number.isFinite(target)) throw new Error('toIndex must be a finite integer.');
          const [item] = prims.splice(idx, 1); prims.splice(target, 0, item);
          changes.push(`Moved composed primitive "${String(item.name)}" from position ${idx + 1} to ${target + 1}`);
          break;
        }
        case 'removeNode': {
          const n = findNode(project, operation.nodeId);
          const remaining = project.design.nodes.filter((x) => x.id !== operation.nodeId);
          if (remaining.length === 0 && (operation as { allowEmpty?: boolean }).allowEmpty === false) throw new Error('At least one node must remain.');
          project.design.nodes = remaining;
          project.progress.completedSteps = project.progress.completedSteps.filter((s) => !s.startsWith(`${operation.nodeId}:`));
          changes.push(`Removed "${n.name}"`);
          break;
        }
        case 'duplicateNode': {
          const n = findNode(project, operation.nodeId);
          if (n.type === 'shed.gable') throw new Error('Only one shed structure per project is supported.');
          const clone: DesignNode = { ...structuredClone(n), id: newId('n'), name: operation.name?.trim() || `${n.name} copy`, placement: { ...n.placement, x: n.placement.x + (operation.dx ?? 12), z: n.placement.z + (operation.dz ?? 0), y: n.placement.y + (operation.dy ?? 0), rotY: n.placement.rotY + (operation.rotYDeg ?? 0) } };
          if (clone.kind === 'assembly') {
            clone.id = newId('n');
            // Re-clone library-like snapshot ids so collisions are not falsely reported as duplicate design ids.
            clone.assembly = clone.assembly ? { ...clone.assembly, nodes: cloneAssemblyNodes(clone.assembly.nodes) } : undefined;
          }
          project.design.nodes.push(clone);
          added = { nodeId: clone.id };
          changes.push(`Duplicated "${n.name}"`);
          break;
        }
        case 'insertAssemblyById':
        case 'insertAssembly': {
          const lib = operation.op === 'insertAssemblyById' ? ctx.library?.find((l) => l.id === operation.libraryItemId) : operation.libraryItem;
          if (!lib) throw new Error('Reusable assembly not found in library.');
          if (project.locked) throw new Error('Project is locked.');
          const x = operation.x ?? project.space.width / 2;
          const z = operation.z ?? Math.max(lib.dims.depth / 2 + 8, project.space.depth / 2);
          const node = instantiateLibraryItem(lib, { x, z, y: operation.y, rotY: operation.rotY }, operation.name);
          project.design.nodes.push(node);
          added = { nodeId: node.id, libraryItemId: lib.id };
          changes.push(`Inserted reusable assembly "${lib.name}" (${lib.dims.width} x ${lib.dims.depth} x ${lib.dims.height} in) at (${x.toFixed(1)}, ${z.toFixed(1)})`);
          break;
        }
        case 'addExistingObject': {
          let obj: ExistingObject;
          const preset = operation.preset ? EXISTING_OBJECT_PRESETS.find((p) => p.key === operation.preset) : undefined;
          if (preset) {
            obj = existingObjectFromPreset(preset, operation.x ?? project.space.width / 2, operation.z ?? project.space.depth / 2, project.existingObjects.length);
            if (operation.object) obj = { ...obj, ...operation.object, clearance: { ...obj.clearance, ...(operation.object.clearance ?? {}) } };
          } else if (operation.object) {
            const o = operation.object;
            obj = {
              id: newId('obj'),
              name: o.name?.trim() || 'Existing object',
              category: o.category || 'Other',
              productUrl: o.productUrl,
              width: num(o.width ?? 24, 'Object width', { min: 0.5, max: 600 }),
              depth: num(o.depth ?? 24, 'Object depth', { min: 0.5, max: 600 }),
              height: num(o.height ?? 36, 'Object height', { min: 0.5, max: 400 }),
              x: num(o.x ?? operation.x ?? project.space.width / 2, 'Object X'),
              z: num(o.z ?? operation.z ?? project.space.depth / 2, 'Object Z'),
              y: num(o.y ?? 0, 'Object elevation', { allowZero: true }),
              rotY: num(o.rotY ?? 0, 'Object rotation', { allowZero: true }),
              clearance: {
                front: num(o.clearance?.front ?? 0, 'Front clearance', { allowZero: true }),
                back: num(o.clearance?.back ?? 0, 'Back clearance', { allowZero: true }),
                left: num(o.clearance?.left ?? 0, 'Left clearance', { allowZero: true }),
                right: num(o.clearance?.right ?? 0, 'Right clearance', { allowZero: true }),
                top: num(o.clearance?.top ?? 0, 'Top clearance', { allowZero: true }),
              },
              notes: o.notes,
              color: o.color,
            };
          } else {
            throw new Error('Provide a preset key or existing-object fields.');
          }
          if (operation.x !== undefined) obj.x = operation.x;
          if (operation.z !== undefined) obj.z = operation.z;
          project.existingObjects.push(obj);
          added = { objectId: obj.id };
          changes.push(`Added existing object "${obj.name}" (${obj.width} x ${obj.depth} x ${obj.height} in)`);
          break;
        }
        case 'updateExistingObject': {
          const o = project.existingObjects.find((x) => x.id === operation.objectId);
          if (!o) throw new Error('Existing object not found.');
          const p = operation.patch;
          const next = { ...o, ...p, clearance: { ...o.clearance, ...(p.clearance ?? {}) } };
          next.width = num(next.width, 'Object width', { min: 0.5, max: 600 });
          next.depth = num(next.depth, 'Object depth', { min: 0.5, max: 600 });
          next.height = num(next.height, 'Object height', { min: 0.5, max: 400 });
          next.x = num(next.x, 'Object X');
          next.z = num(next.z, 'Object Z');
          next.y = num(next.y, 'Object elevation', { allowZero: true });
          next.rotY = num(next.rotY, 'Object rotation', { allowZero: true });
          for (const k of ['front', 'back', 'left', 'right', 'top'] as const) next.clearance[k] = num(next.clearance[k], `Clearance ${k}`, { allowZero: true });
          Object.assign(o, next);
          changes.push(`Updated existing object "${o.name}"`);
          break;
        }
        case 'removeExistingObject': {
          const o = project.existingObjects.find((x) => x.id === operation.objectId);
          if (!o) throw new Error('Existing object not found.');
          project.existingObjects = project.existingObjects.filter((x) => x.id !== operation.objectId);
          changes.push(`Removed existing object "${o.name}"`);
          break;
        }
        case 'addConstraint': {
          if (!operation.constraint.label?.trim() || !operation.constraint.key?.trim()) throw new Error('Constraint needs a key and label.');
          const c: ConstraintItem = { ...operation.constraint, id: newId('c') };
          project.constraints.push(c);
          changes.push(`Added ${c.kind} constraint: ${c.label}`);
          break;
        }
        case 'updateConstraint': {
          const c = project.constraints.find((x) => x.id === operation.id);
          if (!c) throw new Error('Constraint not found.');
          Object.assign(c, operation.patch);
          changes.push(`Updated ${c.kind} constraint: ${c.label}`);
          break;
        }
        case 'removeConstraint': {
          const c = project.constraints.find((x) => x.id === operation.id);
          if (!c) throw new Error('Constraint not found.');
          project.constraints = project.constraints.filter((x) => x.id !== operation.id);
          changes.push(`Removed constraint: ${c.label}`);
          break;
        }
        case 'updateAssumption': {
          const a = project.assumptions.find((x) => x.id === operation.id);
          if (!a) throw new Error('Assumption not found.');
          Object.assign(a, operation.patch);
          changes.push(`Edited assumption: ${a.label}`);
          break;
        }
        case 'addUnknown': {
          const rawU = operation.unknown;
          if (!rawU || !rawU.label?.trim()) throw new Error('Unknown item needs a label.');
          const u: UnknownItem = { id: newId('u'), key: rawU.key || newId('unknown'), label: rawU.label, whyItMatters: rawU.whyItMatters ?? '', resolution: rawU.resolution ?? '', resolved: !!rawU.resolved };
          project.unknowns.push(u);
          changes.push(`Added unresolved item: ${u.label}`);
          break;
        }
        case 'updateUnknown': {
          const u = project.unknowns.find((x) => x.id === operation.id);
          if (!u) throw new Error('Unknown item not found.');
          Object.assign(u, operation.patch);
          changes.push(`${operation.patch.resolved ? 'Resolved' : 'Updated'} unknown: ${u.label}`);
          break;
        }
        case 'removeUnknown': {
          project.unknowns = project.unknowns.filter((x) => x.id !== operation.id);
          changes.push('Removed unresolved item');
          break;
        }
        case 'setStepComplete': {
          const has = project.progress.completedSteps.includes(operation.stepId);
          if (operation.complete && !has) project.progress.completedSteps.push(operation.stepId);
          if (!operation.complete) project.progress.completedSteps = project.progress.completedSteps.filter((s) => s !== operation.stepId);
          changes.push(`${operation.complete ? 'Completed' : 'Reopened'} build step`);
          break;
        }
        case 'setShoppingState': {
          const cur = project.progress.shopping[operation.itemKey] ?? {};
          project.progress.shopping = { ...project.progress.shopping, [operation.itemKey]: { ...cur, ...operation.patch } };
          changes.push(`Shopping line updated (${Object.keys(operation.patch).join(', ')})`);
          break;
        }
        case 'substituteCatalogItem': {
          const subs = { ...(project.preferences.substitutes ?? {}) };
          if (operation.substituteKey) subs[operation.requestedKey] = operation.substituteKey;
          else delete subs[operation.requestedKey];
          project.preferences = { ...project.preferences, substitutes: subs };
          changes.push(operation.substituteKey ? `Substituted "${operation.substituteKey}" for "${operation.requestedKey}" — rechecking fit, capacity, cost and cuts` : `Removed substitution for "${operation.requestedKey}"`);
          break;
        }
        case 'applyShedCandidate': {
          const shed = project.design.nodes.find((n) => n.type === 'shed.gable');
          if (!shed) throw new Error('No shed structure found in project.');
          const autoPlace=followsAutomaticShedPlacement(project,shed);
          shed.params = { ...defaultsFor('shed.gable'), ...shed.params, ...operation.params };
          if (operation.name) shed.name = operation.name;
          if(autoPlace)recomputeShedPlacement(project, shed);
          changes.push(`Applied shed candidate: ${shed.params.width} x ${shed.params.depth} in, ${shed.params.wallHeight} in walls, ${shed.params.floorSystem} floor`);
          break;
        }
        case 'adjustShedSize': {
          const shed = project.design.nodes.find((n) => n.type === 'shed.gable');
          if (!shed) throw new Error('No shed structure found in project.');
          const cur = resolvedParams(shed);
          const newW = num(Number(cur.width ?? 96) + (operation.deltaWidth ?? 0), 'Shed width', { min: 72, max: 192 });
          const newD = num(Number(cur.depth ?? 96) + (operation.deltaDepth ?? 0), 'Shed depth', { min: 72, max: 192 });
          const newH = num(Number(cur.wallHeight ?? 96) + (operation.deltaWallHeight ?? 0), 'Wall height', { min: 72, max: 120 });
          const autoPlace=followsAutomaticShedPlacement(project,shed);
          shed.params = { ...cur, width: newW, depth: newD, wallHeight: newH };
          if(autoPlace)recomputeShedPlacement(project, shed);
          changes.push(`Resized shed: width ${cur.width} → ${newW} in, depth ${cur.depth} → ${newD} in${newH !== cur.wallHeight ? `, wall height ${cur.wallHeight} → ${newH} in` : ''}`);
          break;
        }
        case 'acceptRelaxation': {
          const sc = { ...project.shed };
          const tags = new Set(sc.acceptedRelaxations ?? []);
          if (operation.key === 'sheet-cut-policy') {
            if (operation.value === 'allow') sc.sheetCutPolicy = 'allow';
            else if (operation.value === 'prefer-zero') sc.sheetCutPolicy = 'prefer-zero';
            else throw new Error('Invalid sheet-cut policy relaxation value.');
            tags.add('Accepted: relax zero-sheet-cut rule but keep no-rip');
          } else if (operation.key === 'no-rips') {
            sc.noRips = false;
            tags.add('Accepted: allow sheet rips');
          } else if (operation.key === 'owned-tools') {
            sc.requireOwnedTools = false;
            // Allow obtaining missing tools without changing the user's actual inventory.
            tags.add('Accepted: borrow/rent/acquire missing tools');
          } else if (operation.key === 'min-area') {
            sc.minFloorAreaSqFt = num(operation.value, 'New minimum floor area', { allowZero: true, max: sc.maxFloorAreaSqFt });
            tags.add(`Accepted: lower minimum floor area to ${sc.minFloorAreaSqFt} sq ft`);
          } else throw new Error('Unknown relaxation rule.');
          sc.acceptedRelaxations = Array.from(tags);
          project.shed = sc;
          changes.push(`Accepted labeled relaxation — ${operation.label}`);
          for (const c of project.constraints) {
            if (operation.key === 'sheet-cut-policy' && c.key === 'sheetCutPolicy') c.value = sc.sheetCutPolicy;
            if (operation.key === 'no-rips' && c.key === 'noRips') c.value = sc.noRips;
            if (operation.key === 'min-area' && c.key === 'minFloorAreaSqFt') c.value = sc.minFloorAreaSqFt;
            if (operation.key === 'owned-tools' && c.key === 'requireOwnedTools') c.value = sc.requireOwnedTools;
          }
          break;
        }
        case 'setConstraintByKey': {
          const key = operation.key;
          const val = operation.value;
          if (key === 'noRips') {
            if(typeof val!=='boolean')throw new Error('Never rip sheet goods must be on or off.');
            project.shed = { ...project.shed, noRips: !!val };
            changes.push(`Constraint "never rip sheet goods" → ${val ? 'ON (hard)' : 'OFF'}`);
          } else if (key === 'sheetCutPolicy') {
            const allowed = ['allow', 'prefer-zero', 'hard-zero'];
            if (!allowed.includes(String(val))) throw new Error('Invalid sheet-cut policy.');
            project.shed = { ...project.shed, sheetCutPolicy: val as ShedDesignConstraints['sheetCutPolicy'] };
            changes.push(`Sheet-cut policy → ${String(val)}`);
          } else if (key === 'requireOwnedTools') {
            if(typeof val!=='boolean')throw new Error('Only owned tools must be on or off.');
            project.shed = { ...project.shed, requireOwnedTools: !!val };
            changes.push(`Hard "only owned tools" rule → ${val ? 'ON' : 'OFF'}`);
          } else if (key === 'sheetCutPolicyAllow') {
            project.shed = { ...project.shed, sheetCutPolicy: 'allow' };
            changes.push('Sheet-cut policy → allow (explicit)');
          } else {
            throw new Error(`Unsupported constraint key "${key}".`);
          }
          for (const c of project.constraints) if (c.key === key) c.value = project.shed[key as keyof ShedDesignConstraints] ?? val;
          break;
        }
        case 'setBuildUpOpening': {
          if (!project.buildUp) throw new Error('No floor/finish buildup exists on this project.');
          const o = { ...project.buildUp.opening, ...operation.patch };
          if (typeof o.name !== 'string' || !o.name.trim()) throw new Error('Opening name cannot be empty.');
          o.initialGapIn = num(o.initialGapIn, 'Initial door gap', { allowZero: true, max: 4 });
          if (o.thresholdStepIn !== undefined) o.thresholdStepIn = num(o.thresholdStepIn, 'Threshold step', { allowZero: true, max: 24 });
          if (o.codeMaxStepIn !== undefined) o.codeMaxStepIn = num(o.codeMaxStepIn, 'Code step limit', { min: 0.5, max: 24 });
          for (const k of ['doorBottomFixed', 'finishStopsAtBoundary', 'swingInward'] as const) if (k in operation.patch) o[k] = !!operation.patch[k];
          project.buildUp = { ...project.buildUp, opening: o };
          changes.push(`Opening detail updated: ${Object.keys(operation.patch).join(', ')}`);
          break;
        }
        case 'setBuildUpExterior': {
          if (!project.buildUp) throw new Error('No floor/finish buildup exists on this project.');
          const baseExt = project.buildUp.exterior ?? { name: 'Exterior wall sheathing', framingUnchanged: true, panelReference: 'framing' as const, panelTopAboveFramingIn: 96 };
          const e = { ...baseExt, ...operation.patch };
          if (!['framing', 'finished-floor'].includes(e.panelReference)) throw new Error('Exterior panel reference must be framing or finished-floor.');
          if (operation.patch.framingUnchanged !== undefined) e.framingUnchanged = !!operation.patch.framingUnchanged;
          if (operation.patch.panelTopAboveFramingIn !== undefined) e.panelTopAboveFramingIn = num(operation.patch.panelTopAboveFramingIn, 'Exterior panel top', { max: 1000 });
          project.buildUp = { ...project.buildUp, exterior: e };
          changes.push(`Exterior panel datum: ${e.name} referenced to ${e.panelReference}${e.panelReference === 'framing' ? `; framing unchanged = ${e.framingUnchanged}` : ''}`);
          break;
        }
        case 'setBuildUpLocks': {
          if (!project.buildUp) throw new Error('No floor/finish buildup exists on this project.');
          const l = { ...project.buildUp.locks, ...operation.patch };
          if (!['fixed', 'free'].includes(l.baseDatum)) throw new Error('Base datum lock must be fixed or free.');
          if (!['fixed', 'free'].includes(l.finishedFloor)) throw new Error('Finished-floor lock must be fixed or free.');
          if (l.targetFinishedIn !== undefined) l.targetFinishedIn = num(l.targetFinishedIn, 'Finished-floor target', { min: 0, max: 24 });
          if (l.finishedFloor === 'fixed' && l.targetFinishedIn === undefined) {
            l.targetFinishedIn = project.buildUp.layers.reduce((s, x) => s + (Number(x.thicknessIn) || 0), 0);
          }
          project.buildUp = { ...project.buildUp, locks: l };
          changes.push(`Buildup locks: base datum ${l.baseDatum}, finished floor ${l.finishedFloor}${l.targetFinishedIn !== undefined ? ` at ${l.targetFinishedIn} in` : ''}`);
          break;
        }
        case 'setBuildUpLayer':
        case 'setBuildUpLayerThickness': {
          if (!project.buildUp) throw new Error('No floor/finish buildup exists on this project.');
          const layer = project.buildUp.layers.find((x) => x.id === operation.layerId);
          if (!layer) throw new Error(`Buildup layer "${operation.layerId}" not found.`);
          const patch: Partial<FloorBuildUpLayer> = operation.op === 'setBuildUpLayer' ? operation.patch : { thicknessIn: operation.thicknessIn, source: operation.source ?? 'field', evidence: operation.evidence };
          const next: FloorBuildUpLayer = { ...layer, ...patch };
          if (patch.thicknessIn !== undefined || operation.op === 'setBuildUpLayerThickness') next.thicknessIn = num(next.thicknessIn, `${layer.name} thickness`, { min: 0, max: 24 });
          if(next.productKey==='')delete next.productKey;
          if (next.source && !['baseline', 'catalog', 'field', 'assumed', 'store-substitution'].includes(next.source)) throw new Error('Invalid layer evidence source.');
          if (next.name !== undefined && !String(next.name).trim()) throw new Error('Layer name cannot be empty.');
          const idx = project.buildUp.layers.findIndex((x) => x.id === layer.id);
          project.buildUp.layers[idx] = next;
          const srcLabel = operation.op === 'setBuildUpLayerThickness' ? ` (${next.source}${next.evidence ? `: ${next.evidence}` : ''})` : '';
          changes.push(`${next.name}: thickness ${layer.thicknessIn} → ${next.thicknessIn} in${srcLabel}`);
          break;
        }
        case 'setConnectionIntent': {
          const list = project.connections ?? [];
          const idx = list.findIndex((x) => x.id === operation.intentId);
          if (idx < 0) throw new Error(`Connection intent "${operation.intentId}" not found.`);
          const current = list[idx];
          const next: ConnectionIntent = { ...current, ...operation.patch, members: { ...current.members, ...(operation.patch.members ?? {}) }, geometry: { ...current.geometry, ...(operation.patch.geometry ?? {}) }, demand: { ...current.demand, ...(operation.patch.demand ?? {}) } };
          if (operation.clearFasteners === true || (operation.patch.fasteners === undefined && 'fasteners' in operation.patch)) delete (next as { fasteners?: unknown }).fasteners;
          else if (operation.patch.fasteners) next.fasteners = { ...(current.fasteners ?? {}), ...operation.patch.fasteners };
          if (!next.name?.trim()) throw new Error('Connection name cannot be empty.');
          if (next.schedulePreference && !['nails', 'screws', 'auto'].includes(next.schedulePreference)) throw new Error('Invalid schedule preference.');
          if (next.supportConfig && !['double-ply', 'single-ply', 'unknown'].includes(next.supportConfig)) throw new Error('Invalid support configuration.');
          project.connections = list.map((x, i) => i === idx ? next : x);
          changes.push(`Connection "${next.name}" updated (${Object.keys(operation.patch).join(', ')})`);
          break;
        }
        case 'addConnectionIntent': {
          const intent = structuredClone(operation.intent);
          if (!intent.id?.trim()) intent.id = newId('conn');
          if (!intent.name?.trim()) throw new Error('Connection name is required.');
          const list = project.connections ?? [];
          if (list.some((x) => x.id === intent.id)) throw new Error(`Connection intent "${intent.id}" already exists.`);
          project.connections = [...list, intent];
          changes.push(`Added connection intent "${intent.name}"`);
          break;
        }
        case 'removeConnectionIntent': {
          const list = project.connections ?? [];
          const found = list.find((x) => x.id === operation.intentId);
          if (!found) throw new Error('Connection intent not found.');
          project.connections = list.filter((x) => x.id !== operation.intentId);
          changes.push(`Removed connection intent "${found.name}"`);
          break;
        }
        case 'setMaterialOverride': {
          const ov = structuredClone(operation.override);
          if (!ov.target?.trim() || !ov.name?.trim()) throw new Error('Material override needs a target and name.');
          if (!ov.id) ov.id = newId('mat');
          if (ov.thicknessIn !== undefined) ov.thicknessIn = num(ov.thicknessIn, 'Override thickness', { max: 24 });
          if (ov.actualWidthIn !== undefined) ov.actualWidthIn = num(ov.actualWidthIn, 'Override actual width', { max: 1000 });
          if (ov.actualLengthIn !== undefined) ov.actualLengthIn = num(ov.actualLengthIn, 'Override actual length', { max: 1000 });
          if (!['catalog', 'field', 'store-substitution', 'user'].includes(ov.source)) throw new Error('Invalid override source.');
          const list = project.materialOverrides ?? [];
          const idx = list.findIndex((x) => x.id === ov.id || x.target === ov.target);
          project.materialOverrides = idx >= 0 ? list.map((x, i) => i === idx ? { ...ov, id: idx >= 0 ? list[idx].id : ov.id } : x) : [...list, ov];
          changes.push(`Material override (${ov.source}) for ${ov.target}: ${ov.material ?? ''}${ov.thicknessIn !== undefined ? ` ${ov.thicknessIn} in` : ''}${ov.actualWidthIn !== undefined || ov.actualLengthIn !== undefined ? ` actual ${ov.actualWidthIn ?? '?'} x ${ov.actualLengthIn ?? '?'} in` : ''}`);
          break;
        }
        case 'removeMaterialOverride': {
          const list = project.materialOverrides ?? [];
          const found = list.find((x) => x.id === operation.overrideId);
          if (!found) throw new Error('Material override not found.');
          project.materialOverrides = list.filter((x) => x.id !== operation.overrideId);
          changes.push(`Removed material override for ${found.target}`);
          break;
        }
        case 'reconcileShoppingTicks': {
          const fp = String(operation.fingerprint ?? '').trim();
          if (!fp) throw new Error('A tick-file fingerprint or source id is required for idempotent reconciliation.');
          const applied = new Set(project.progress.appliedTickImports ?? []);
          if (applied.has(fp)) { changes.push('Tick file already reconciled; no changes'); break; }
          let n = 0;
          const shopping = { ...project.progress.shopping };
          for (const [key, raw] of Object.entries(operation.ticks ?? {})) {
            if (!raw || typeof raw !== 'object') continue;
            const patch: ShoppingProgress = {};
            for (const k of ['owned', 'packed', 'substituted', 'unavailable'] as const) if (k in raw) patch[k] = !!(raw as Record<string, unknown>)[k];
            if (typeof (raw as Record<string, unknown>).note === 'string') patch.note = String((raw as Record<string, unknown>).note);
            if ((raw as Record<string, unknown>).ownedQty !== undefined) {
              const q = Number((raw as Record<string, unknown>).ownedQty);
              if (Number.isFinite(q) && q >= 0) patch.ownedQty = q;
            }
            shopping[key] = { ...(shopping[key] ?? {}), ...patch };
            n++;
          }
          applied.add(fp);
          project.progress = { ...project.progress, shopping, appliedTickImports: Array.from(applied) };
          changes.push(`Reconciled ${n} offline shopping tick(s) from ${fp.slice(0, 28)}${fp.length > 28 ? '…' : ''}`);
          break;
        }
        case 'applyEnvelopePreset': {
          const allowed: EnvelopePresetKey[] = ['shed-unconditioned', 'shed-intermittent-workshop', 'shed-conditioned-workshop', 'planter-free-draining', 'planter-water-retaining', 'planter-self-watering', 'deck-box-weather'];
          if (!allowed.includes(operation.preset)) throw new Error(`Unknown envelope preset "${operation.preset}".`);
          project.envelope = buildEnvelopePreset(project, operation.preset);
          changes.push(`Applied envelope/water preset "${operation.preset}" (${project.envelope.layers.length} layers; assumptions visible; preview before committing)`);
          break;
        }
        case 'setEnvelope': {
          const cur: EnvelopeConfig = project.envelope ? structuredClone(project.envelope) : buildEnvelopePreset(project, 'shed-unconditioned');
          const patch = operation.patch ?? {};
          if (patch.layers) {
            for (const l of patch.layers) validateEnvelopeLayer(l);
            cur.layers = structuredClone(patch.layers);
          }
          if (patch.defects) {
            for (const d of patch.defects) if (!d || !d.code) throw new Error('Envelope defect needs a code.');
            cur.defects = structuredClone(patch.defects);
          }
          if (patch.use) cur.use = patch.use;
          if (patch.conditioned !== undefined) cur.conditioned = !!patch.conditioned;
          if (patch.climateZone !== undefined) cur.climateZone = String(patch.climateZone);
          if (patch.interiorTempF !== undefined) cur.interiorTempF = num(patch.interiorTempF, 'Interior temperature', { min: -40, max: 130 });
          if (patch.exteriorTempF !== undefined) cur.exteriorTempF = num(patch.exteriorTempF, 'Exterior temperature', { min: -80, max: 150 });
          if (patch.interiorRhPct !== undefined) cur.interiorRhPct = num(patch.interiorRhPct, 'Interior RH', { min: 1, max: 100 });
          if (patch.exteriorRhPct !== undefined) cur.exteriorRhPct = num(patch.exteriorRhPct, 'Exterior RH', { min: 1, max: 100 });
          if (patch.roofVentilation !== undefined) cur.roofVentilation = patch.roofVentilation;
          if (patch.wallPressureTreatment !== undefined) cur.wallPressureTreatment = patch.wallPressureTreatment;
          if (patch.assumptions) cur.assumptions = patch.assumptions.map(String);
          if (patch.requiredAccessories) cur.requiredAccessories = structuredClone(patch.requiredAccessories);
          if (patch.planter) cur.planter = { ...(cur.planter ?? { mode: 'free-draining' }), ...patch.planter };
          if (patch.notes !== undefined) cur.notes = String(patch.notes);
          project.envelope = cur;
          changes.push('Updated envelope assumptions/configuration; water and thermal findings will be recalculated from the same model');
          break;
        }
        case 'updateEnvelopeLayer': {
          if (!project.envelope) throw new Error('No envelope configuration exists on this project. Apply a preset first.');
          const idx = project.envelope.layers.findIndex((l) => l.id === operation.layerId);
          if (idx < 0) throw new Error(`Envelope layer "${operation.layerId}" not found.`);
          const merged = { ...project.envelope.layers[idx], ...operation.patch, id: project.envelope.layers[idx].id };
          validateEnvelopeLayer(merged);
          project.envelope.layers[idx] = merged;
          const bits: string[] = [];
          if (operation.patch.present !== undefined) bits.push(merged.present ? 'present' : 'physically REMOVED');
          if (operation.patch.thicknessIn !== undefined) bits.push(`thickness ${merged.thicknessIn} in`);
          if (operation.patch.coveragePct !== undefined) bits.push(`coverage ${merged.coveragePct}%`);
          if (operation.patch.rPerIn !== undefined) bits.push(`R ${merged.rPerIn}/in`);
          if (operation.patch.perms !== undefined) bits.push(`perms ${merged.perms ?? 'unknown'}`);
          if (operation.patch.purchaseKey !== undefined) bits.push(`purchase ${merged.purchaseKey ?? 'none'}`);
          changes.push(`Envelope layer "${merged.name}" updated${bits.length ? `: ${bits.join(', ')}` : ''}`);
          break;
        }
        case 'addEnvelopeLayer': {
          const l = structuredClone(operation.layer);
          validateEnvelopeLayer(l);
          if (!project.envelope) project.envelope = { ...buildEnvelopePreset(project, project.blueprintId.startsWith('planter') ? 'planter-free-draining' : 'shed-unconditioned'), layers: [] };
          if (project.envelope.layers.some((x) => x.id === l.id)) throw new Error(`Envelope layer id "${l.id}" already exists.`);
          project.envelope.layers.push(l);
          changes.push(`Added envelope layer "${l.name}" (${l.system}, ${l.thicknessIn} in, ${l.role}, ${l.present ? 'present' : 'removed'})`);
          break;
        }
        case 'removeEnvelopeLayer': {
          if (!project.envelope) throw new Error('No envelope configuration exists on this project.');
          const found = project.envelope.layers.find((l) => l.id === operation.layerId);
          if (!found) throw new Error(`Envelope layer "${operation.layerId}" not found.`);
          project.envelope.layers = project.envelope.layers.filter((l) => l.id !== operation.layerId);
          project.envelope.defects = project.envelope.defects.map((d) => d.layerId === operation.layerId ? { ...d, active: false } : d);
          changes.push(`Removed envelope layer "${found.name}" from the configuration (use present=false for a physical-removal preview instead)`);
          break;
        }
        case 'setEnvelopeDefect': {
          if (!project.envelope) throw new Error('No envelope configuration exists on this project.');
          const allowedDefects: EnvelopeDefectCode[] = ['reverse-lap', 'blocked-drain', 'missing-corner-insulation', 'discontinuous-air-layer', 'closed-vent-path', 'missing-head-flashing', 'blocked-weep', 'missing-wrb', 'exposed-end-grain'];
          if (!allowedDefects.includes(operation.code)) throw new Error(`Unknown envelope defect code "${operation.code}".`);
          const list = [...project.envelope.defects];
          const idx = list.findIndex((d) => d.code === operation.code);
          const next = { code: operation.code, active: !!operation.active, layerId: operation.layerId ?? (idx >= 0 ? list[idx].layerId : undefined), note: operation.note ?? (idx >= 0 ? list[idx].note : undefined) };
          if (idx >= 0) list[idx] = next; else list.push(next);
          project.envelope.defects = list;
          changes.push(`Envelope defect "${operation.code}" ${next.active ? 'SEEDED/ACTIVE' : 'repaired/inactive'}${next.layerId ? ` on ${next.layerId}` : ''}`);
          break;
        }
        case 'setPlanterWater': {
          if (!project.envelope) project.envelope = buildEnvelopePreset(project, project.blueprintId.startsWith('deckbox') ? 'deck-box-weather' : 'planter-free-draining');
          const merged = { ...(project.envelope.planter ?? { mode: 'free-draining' }), ...operation.patch };
          if (!['free-draining', 'water-retaining', 'self-watering'].includes(merged.mode)) throw new Error('Planter water mode must be free-draining, water-retaining or self-watering.');
          for (const k of ['overflowHeightIn', 'reservoirDepthIn', 'freeboardIn'] as const) if (merged[k] !== undefined) (merged as any)[k] = num(merged[k], k, { min: 0, max: 60 });
          project.envelope.planter = merged;
          changes.push(`Planter/container water mode: ${merged.mode}${merged.impermeableLiner ? ' with impermeable liner' : ''}${merged.overflowBlocked ? ' (overflow BLOCKED)' : ''}${merged.leakNearWood ? ' (leak near wood)' : ''}`);
          break;
        }
        case 'setContinuousInsulation': {
          const system = operation.system;
          if (system !== 'wall' && system !== 'roof') throw new Error('Continuous insulation system must be wall or roof.');
          const thickness = num(operation.thicknessIn, 'Continuous insulation thickness', { min: 0, max: 6 });
          if (!project.envelope) throw new Error('Apply an envelope preset before adding continuous insulation.');
          const existingIdx = project.envelope.layers.findIndex((l) => l.system === system && l.role === 'continuous-insulation');
          if (thickness <= 1e-9) {
            project.envelope.layers = project.envelope.layers.filter((l) => !(l.system === system && l.role === 'continuous-insulation'));
            changes.push(`Removed continuous insulation from ${system}`);
            break;
          }
          const rPerIn = operation.rPerIn !== undefined ? num(operation.rPerIn, 'R per inch', { min: 0.5, max: 12 }) : 3.85;
          let purchaseKey = 'eps-rigid-1in-4x8';
          let coverage = 32;
          let unitNote = '1 in EPS board nominal';
          if (thickness > 1.25 && thickness <= 2.25) { purchaseKey = 'eps-rigid-2in-4x8'; unitNote = '2 in EPS board nominal'; }
          else if (thickness > 2.25) { purchaseKey = 'eps-rigid-2in-4x8'; unitNote = 'multiple 2 in EPS layers (quantity assumes 2-layer build-up; confirm fastening and code)'; }
          const layer: EnvelopeLayer = {
            id: `${system}-continuous-insulation`, name: `Exterior continuous EPS insulation, ${thickness} in (${unitNote})`, system, material: 'EPS rigid foam', thicknessIn: thickness, rPerIn, perms: 1.8, role: 'continuous-insulation', present: true, coveragePct: 100,
            purchaseKey: thickness <= 2.25 ? purchaseKey : purchaseKey, coverageSqFt: coverage, wasteFactor: thickness > 2.25 ? (1.1 * Math.ceil(thickness / 2)) : 1.1, source: 'catalog',
            notes: 'Exterior continuous insulation screening layer. Confirm product R-value, permeance, ignition/thermal barrier, fastening, and opening/cladding/eave detailing. Adding this layer shifts openings/cladding/roof edge by its thickness.',
          };
          if (existingIdx >= 0) project.envelope.layers[existingIdx] = layer;
          else {
            const sheathingIdx = project.envelope.layers.findIndex((l) => l.system === system && (l.role === 'sheathing' || l.role === 'structure'));
            const insertAt = sheathingIdx >= 0 ? sheathingIdx : project.envelope.layers.length;
            project.envelope.layers.splice(insertAt, 0, layer);
          }
          changes.push(`Continuous insulation on ${system} set to ${thickness} in EPS (R-${(thickness * rPerIn).toFixed(1)} nominal, ${purchaseKey}); opening/edge/cladding adjustments flagged`);
          break;
        }
        case 'setEnvelopePhysical': {
          if (!project.envelope) project.envelope = buildEnvelopePreset(project, project.blueprintId.startsWith('planter') ? 'planter-free-draining' : 'shed-unconditioned');
          const cur = project.envelope.physical ?? { walls: [] };
          const patch = operation.patch ?? {};
          if (patch.walls) {
            for (const w of patch.walls) {
              if (!w || !w.id || !w.name) throw new Error('Physical wall needs id and name.');
              if (!['x', 'z'].includes(w.axis)) throw new Error(`Wall ${w.id} axis must be x or z.`);
              w.lengthIn = num(w.lengthIn, 'Wall length', { min: 1, max: 2400 });
              w.heightIn = num(w.heightIn, 'Wall height', { min: 1, max: 1200 });
              if (!Array.isArray(w.origin) || w.origin.length !== 3) throw new Error(`Wall ${w.id} origin must be [x,y,z].`);
            }
          }
          for (const key of ['openings', 'insulationPieces', 'drainageObstructions', 'airBarrierPenetrations', 'laps', 'eavePassages'] as const) {
            const val = (patch as any)[key];
            if (val !== undefined) {
              if (!Array.isArray(val)) throw new Error(`Physical envelope ${key} must be an array.`);
              (cur as any)[key] = structuredClone(val);
            }
          }
          if (patch.walls) cur.walls = structuredClone(patch.walls);
          project.envelope.physical = cur;
          changes.push(`Physical envelope model updated (${cur.walls.length} wall(s), ${(cur.insulationPieces ?? []).length} insulation piece(s), ${(cur.drainageObstructions ?? []).length} drainage obstruction(s), ${(cur.airBarrierPenetrations ?? []).length} air penetration(s), ${(cur.laps ?? []).length} lap(s), ${(cur.eavePassages ?? []).length} eave passage(s))`);
          break;
        }
        case 'removeEnvelope': {
          if (!project.envelope) throw new Error('No envelope configuration to remove.');
          delete project.envelope;
          changes.push('Removed envelope/water configuration from the project');
          break;
        }
        default:
          throw new Error(`Unsupported operation "${(operation as { op: string }).op}".`);
      }
    } catch (err) {
      if (err instanceof OperationError) throw err;
      throw new OperationError(err instanceof Error ? err.message : String(err), index, operation.op);
    }
  });
  return { project, added, changes };
}

function validateEnvelopeLayer(l: EnvelopeLayer): void {
  if (!l || typeof l !== 'object') throw new Error('Envelope layer must be an object.');
  if (!l.id || !/^[a-zA-Z0-9_.:-]+$/.test(l.id)) throw new Error('Envelope layer id is missing or contains invalid characters.');
  if (!l.name || !String(l.name).trim()) throw new Error(`Envelope layer "${l.id}" needs a name.`);
  if (!['wall', 'roof', 'floor', 'container'].includes(l.system)) throw new Error(`Envelope layer "${l.id}" has an invalid system.`);
  if (!['structure', 'sheathing', 'wrb', 'drainage-plane', 'air-barrier', 'vapor-control', 'insulation', 'continuous-insulation', 'cladding', 'interior-finish', 'roof-covering', 'underlayment', 'flashing', 'vent-path', 'capillary-break', 'other'].includes(l.role)) throw new Error(`Envelope layer "${l.id}" has an invalid role.`);
  l.thicknessIn = num(l.thicknessIn, `${l.name} thickness`, { min: 0, max: 48 });
  l.rPerIn = num(l.rPerIn, `${l.name} R per inch`, { min: 0, max: 20 });
  if (l.perms !== undefined && l.perms !== null) l.perms = num(l.perms, `${l.name} vapor permeability`, { min: 0, max: 5000 });
  if (l.coveragePct !== undefined) l.coveragePct = num(l.coveragePct, `${l.name} coverage`, { min: 0, max: 100 });
  if (l.framingFraction !== undefined) l.framingFraction = num(l.framingFraction, `${l.name} framing fraction`, { min: 0, max: 0.6 });
  if (l.coverageSqFt !== undefined && l.coverageSqFt <= 0) throw new Error(`${l.name} coverageSqFt must be positive.`);
  if (l.wasteFactor !== undefined) l.wasteFactor = num(l.wasteFactor, `${l.name} waste factor`, { min: 1, max: 3 });
  if (l.purchaseKey !== undefined && l.purchaseKey !== null && !String(l.purchaseKey).trim()) throw new Error(`${l.name} purchaseKey must be non-empty when provided.`);
  if (typeof l.present !== 'boolean') throw new Error(`${l.name} present must be true or false.`);
}

function cloneAssemblyNodes(nodes: DesignNode[]): DesignNode[] {
  return nodes.map((n) => ({
    ...structuredClone(n),
    id: newId('n'),
    assembly: n.assembly ? { ...n.assembly, nodes: cloneAssemblyNodes(n.assembly.nodes) } : undefined,
  }));
}

export function componentList() {
  return COMPONENTS.map((c) => ({ type: c.type, label: c.label, family: c.family, description: c.description, icon: c.icon }));
}
