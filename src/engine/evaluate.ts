import type {
  DesignNode,
  EvaluatedModel,
  ExistingObject,
  ItemReq,
  Model,
  NodeSummary,
  PartReq,
  Project,
  Scene,
  Solid,
  StepReq,
  Vec3,
} from './types';
import { getComponent, resolvedParams } from './components';
import type { GenContext } from './components/helpers';
import { IDENTITY_XF, type Transform, applyTransform, composeTransform, mergeAABBs, rotateY, solidAABB, transformLocalBox } from './geometry';

export function newId(prefix = 'id'): string {
  const c: Crypto | undefined = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID().slice(0, 8)}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

interface EvalCounters {
  solids: Solid[];
  motions: Scene['motions'];
  parts: PartReq[];
  items: ItemReq[];
  steps: StepReq[];
  models: EvaluatedModel[];
  genChecks: Scene['generatorChecks'];
  errors: Scene['errors'];
}

const MAX_ASSEMBLY_DEPTH = 8;

function evaluateNode(
  node: DesignNode,
  parentXf: Transform,
  rootNodeId: string,
  prefixName: string,
  depth: number,
  out: EvalCounters,
  seen: Set<string>,
): void {
  if (depth > MAX_ASSEMBLY_DEPTH) {
    out.errors.push({ nodeId: rootNodeId, message: `Assembly nesting exceeds ${MAX_ASSEMBLY_DEPTH} levels; evaluation stopped for "${node?.name??'unnamed node'}".` });
    return;
  }
  if (!node || typeof node.id!=='string'||!node.id) {
    out.errors.push({nodeId:rootNodeId,message:'A nested design node is missing a stable identity.'});return;
  }
  if (seen.has(node.id)) {
    out.errors.push({nodeId:rootNodeId,message:`Duplicate design node id "${node.id}" detected (${node.name}) in the design hierarchy.`});return;
  }
  seen.add(node.id);
  const placement = node.placement ?? { x: 0, y: 0, z: 0, rotY: 0 };
  if(![placement.x,placement.y,placement.z,placement.rotY].every(Number.isFinite)){
    out.errors.push({nodeId:rootNodeId,message:`Invalid placement of "${node.name}"; position and rotation must be finite numbers. Correct the imported measurement before evaluating geometry.`});return;
  }
  if (node.kind === 'assembly') {
    if (!node.assembly || !Array.isArray(node.assembly.nodes)) {
      out.errors.push({ nodeId: rootNodeId, message: `Reusable assembly "${node.name}" has no embedded snapshot data.` });
      return;
    }
    if (node.assembly.nodes.length === 0) {
      out.errors.push({ nodeId: rootNodeId, message: `Reusable assembly "${node.name}" is empty.` });
      return;
    }
    const asmXf = composeTransform(parentXf, placement);
    const namePrefix = prefixName ? `${prefixName} / ${node.name}` : node.name;
    for (const child of node.assembly.nodes) {
      evaluateNode(child, asmXf, rootNodeId, namePrefix, depth + 1, out, seen);
    }
    return;
  }

  const def = getComponent(node.type);
  const componentName = prefixName ? `${prefixName} / ${node.name}` : node.name;
  if (!def) {
    out.errors.push({ nodeId: rootNodeId, message: `Unknown component type "${node.type}" on "${node.name}".` });
    return;
  }
  const xf = composeTransform(parentXf, placement);
  const params = resolvedParams(node);
  const ctx: GenContext = { componentId: node.id, componentName, rootNodeId, project: {} as Project };
  void ctx;
  let result;
  try {
    result = def.build(params, { componentId: node.id, componentName, rootNodeId, project: currentProject! });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    out.errors.push({ nodeId: rootNodeId, message: `Generator error in "${componentName}" (${node.type}): ${msg}` });
    return;
  }
  const compId = node.id;

  // Solids
  for (const s of result.solids) {
    const c = applyTransform(xf, s.center);
    out.solids.push({
      id: `${compId}:${s.id}`,
      componentId: compId,
      componentName,
      rootNodeId,
      name: s.name,
      role: s.role,
      shape: s.shape,
      center: c,
      size: [...s.size] as Vec3,
      rotX: s.rotX ?? 0,
      rotY: (s.rotY ?? 0) + xf.rotY,
      rotZ: s.rotZ ?? 0,
      color: s.color ?? '#cda772',
      materialId: s.materialId,
      opacity: s.opacity ?? 1,
      weightLb: s.weightLb ?? 0,
      partIds: (s.partIds ?? []).map((pid) => `${compId}:${pid}`),
      visualOnly: !!s.visualOnly,
      permitContact: !!s.permitContact,
      ...(s.profile ? { profile: s.profile.map((p) => [p[0], p[1]] as [number, number]) } : {}),
      voids: s.voids?.map((v) => ({ ...v, center: applyTransform(xf, v.center), size: [...v.size] as Vec3 })),
    });
  }
  // Motions
  for (const m of result.motions) {
    out.motions.push({
      id: `${compId}:${m.id}`,
      componentId: compId,
      componentName,
      rootNodeId,
      kind: m.kind,
      name: m.name,
      fullName: `${componentName} — ${m.name}`,
      description: m.description,
      travelIn: m.travelIn,
      angleDeg: m.angleDeg,
      envelopes: m.envelopes.map((env) => transformLocalBox(xf, env)),
      movingSolidIds: (m.movingSolidIds ?? []).map((sid) => `${compId}:${sid}`),
      directionWorld: m.directionLocal ? rotateY(m.directionLocal, xf.rotY) : undefined,
      maxTravelIn: m.maxTravelIn ?? m.travelIn,
      pivotWorld: m.pivotLocal ? applyTransform(xf, m.pivotLocal) : undefined,
      pivotAxisWorld: m.pivotAxisLocal ? rotateY(m.pivotAxisLocal, xf.rotY) : undefined,
      hingeSign: m.hingeSign,
      maxAngleDeg: m.maxAngleDeg ?? m.angleDeg,
      poseKind: m.poseKind ?? (m.kind === 'drawer' || m.kind === 'container' || m.kind === 'slide' ? 'translate' : m.kind === 'door' ? 'rotateY' : 'none'),
      fidelity: m.fidelity,
    });
  }
  // Parts
  for (const p of result.parts) {
    const fullPartId = `${compId}:${p.id}`;
    const fullStepId = p.installStepId ? `${compId}:${p.installStepId}` : undefined;
    out.parts.push({
      ...p,
      id: fullPartId,
      localId: p.id,
      componentId: compId,
      componentName,
      rootNodeId,
      installStepId: fullStepId,
      stock: { ...p.stock },
    });
  }
  // Items
  for (const it of result.items) {
    out.items.push({
      ...it,
      id: `${compId}:${it.id}`,
      componentId: compId,
      componentName,
      rootNodeId,
    });
  }
  // Models
  for (const m of result.models) {
    out.models.push({ ...(m as Model), componentId: compId, componentName, rootNodeId, fullId: `${compId}:${(m as Model).id}` } as EvaluatedModel);
  }
  // Steps
  for (const st of result.steps) {
    out.steps.push({
      ...st,
      id: `${compId}:${st.id}`,
      localId: st.id,
      componentId: compId,
      componentName,
      rootNodeId,
      partIds: st.partIds.map((pid) => `${compId}:${pid}`),
      hardwareItemKeys: [...st.hardware],
      dependsOn: (st.dependsOn ?? []).map((d) => `${compId}:${d}`),
    });
  }
  // Generator checks
  for (const ck of result.checks) {
    out.genChecks.push({ ...ck, componentId: compId, componentName, rootNodeId });
  }
}

// The generator context needs the active project; evaluateScene sets this before evaluation (single-threaded engine).
let currentProject: Project | null = null;

export function existingObjectSolid(obj: ExistingObject): Solid {
  return {
    id: `existing:${obj.id}`,
    componentId: `existing:${obj.id}`,
    componentName: obj.name,
    rootNodeId: `existing:${obj.id}`,
    name: obj.name,
    role: 'decor',
    shape: 'box',
    center: [obj.x, obj.y + obj.height / 2, obj.z],
    size: [obj.width, obj.height, obj.depth],
    rotX: 0,
    rotY: obj.rotY,
    rotZ: 0,
    color: obj.color ?? '#d98b3a',
    opacity: 0.78,
    weightLb: 0,
    partIds: [],
    visualOnly: false,
    permitContact: false,
    layer: obj.category === 'Person' ? 'person' : obj.referenceOnly ? 'reference' : obj.category,
  };
}

export function evaluateScene(project: Project): Scene {
  const out: EvalCounters = { solids: [], motions: [], parts: [], items: [], steps: [], models: [], genChecks: [], errors: [] };
  currentProject = project;
  try {
    const nodes = project.design?.nodes ?? [];
    const seen = new Set<string>();
    for (const node of nodes) {
      if (!node || typeof node.id !== 'string' || !node.id) {
        out.errors.push({ message: `A design node named "${node?.name??'unnamed'}" is missing its stable id.` });
        continue;
      }
      evaluateNode(node, IDENTITY_XF, node.id, '', 0, out, seen);
    }
  } finally {
    currentProject = null;
  }

  const existingSolids = (project.existingObjects ?? []).map(existingObjectSolid);

  // Node summaries (top-level)
  const nodeSummaries: NodeSummary[] = [];
  const summarized=new Set<string>();
  for (const node of project.design?.nodes ?? []) {
    if(!node||typeof node.id!=='string'||!node.id||summarized.has(node.id))continue;
    summarized.add(node.id);
    const solids = out.solids.filter((s) => s.rootNodeId === node.id);
    const boxes = solids.map((s) => solidAABB(s));
    const bounds = mergeAABBs(boxes) ?? { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3 };
    nodeSummaries.push({
      rootNodeId: node.id,
      componentId: node.id,
      componentName: node.name,
      type: node.type,
      kind: node.kind,
      isAssemblyChild: false,
      bounds,
      weightLb: solids.reduce((a, s) => a + s.weightLb, 0),
      solidCount: solids.length,
      motionCount: out.motions.filter((m) => m.rootNodeId === node.id).length,
    });
  }

  const moduleBounds = mergeAABBs(out.solids.map((s) => solidAABB(s)));
  const scene: Scene = {
    solids: out.solids,
    motions: out.motions,
    parts: out.parts,
    items: out.items,
    steps: out.steps,
    models: out.models,
    nodeSummaries,
    generatorChecks: out.genChecks,
    existingSolids,
    bounds: moduleBounds,
    errors: out.errors,
  };
  return scene;
}

/** Utility used by library snapshots: recursively assign fresh ids to cloned nodes. */
export function cloneNodesWithNewIds(nodes: DesignNode[]): DesignNode[] {
  return nodes.map((n) => ({
    ...n,
    id: newId('n'),
    placement: { ...n.placement },
    params: structuredClone(n.params),
    assembly: n.assembly
      ? { ...structuredClone(n.assembly), nodes: cloneNodesWithNewIds(n.assembly.nodes) }
      : undefined,
  }));
}
