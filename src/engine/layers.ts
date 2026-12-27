/**
 * Searchable layer/visibility tree model.
 *
 * Visibility, opacity, isolate and lock are VIEWING tools only: the authoritative analysis,
 * quantities, water routes and thermal results never read this tree. Complete exports always
 * contain every layer; a saved visual preset cannot suppress required content or warnings.
 */
import type { Analysis, ExistingObject, Project, Solid } from './types';

export type LayerGroupBy = 'system' | 'assembly' | 'material' | 'location';

export interface LayerNode {
  id: string;
  kind: 'group' | 'solid' | 'existing' | 'analytic';
  label: string;
  sublabel: string;
  groupBy?: LayerGroupBy;
  /** Solid ids controlled by this row. */
  solidIds: string[];
  /** Existing-object ids controlled by this row (drawn in 3D/Plan from existingSolids). */
  existingIds: string[];
  /** Optional place to zoom (center/size) in model units. */
  bounds?: { center: [number, number, number]; span: number };
  children: LayerNode[];
  /** Analytic-only rows (envelope layers) have no 3D solid/visibility effect. */
  analyticOnly?: boolean;
  /** Pattern/role hint for accessible non-color distinction. */
  pattern?: string;
}

export interface LayerModel {
  groupBy: LayerGroupBy;
  nodes: LayerNode[];
  totalSolids: number;
  totalExisting: number;
  analyticCount: number;
}

function solidGroupBySystem(s: Solid): { key: string; label: string; sub: string; pattern: string } {
  if (s.role === 'roof') {
    return /covering|shingle|finish/i.test(s.name)
      ? { key: 'roof-finish', label: 'Roof finish / covering', sub: 'Peel-away finish layer', pattern: 'diagonal' }
      : { key: 'roof-deck', label: 'Roof sheathing & underlayment deck', sub: 'Deck / sheathing', pattern: 'dots' };
  }
  if (s.role === 'sheathing' || s.role === 'gable') return { key: 'wall-sheathing', label: 'Wall & gable sheathing', sub: 'Structural sheathing', pattern: 'dots' };
  if (['rafter', 'stud', 'plate', 'joist', 'skid', 'structure', 'frame', 'cleat'].includes(s.role)) return { key: 'framing', label: 'Framing & structure', sub: 'Frame members', pattern: 'cross' };
  if (['door', 'drawer', 'bin', 'caster', 'lid', 'vent'].includes(s.role)) return { key: 'openings', label: 'Doors, drawers, bins & moving parts', sub: 'Movable / hardware-bearing', pattern: 'rings' };
  if (['soil', 'gravel'].includes(s.role)) return { key: 'contents', label: 'Contents, soil & loads', sub: 'Fill / load solids', pattern: 'waves' };
  if (['top', 'countertop', 'trim'].includes(s.role)) return { key: 'finishes', label: 'Work surfaces, trim & interior finishes', sub: 'Finish surfaces', pattern: 'solid' };
  return { key: 'carcass', label: 'Panels, shelves & box parts', sub: 'Carcass / panels', pattern: 'solid' };
}

function solidGroupByLocation(s: Solid): { key: string; label: string } {
  if (['joist', 'skid', 'floor', 'caster'].includes(s.role) || (s.center[1] < 12 && s.role !== 'soil' && s.role !== 'gravel')) return { key: 'floor-base', label: 'Floor & base' };
  if (['roof', 'rafter', 'gable'].includes(s.role) || s.center[1] > 70) return { key: 'top-roof', label: 'Top & roof' };
  return { key: 'walls-mid', label: 'Walls, back & middle zone' };
}

function solidMaterial(s: Solid): { key: string; label: string } {
  const m = s.materialId;
  if (!m) return { key: 'other', label: 'Other / mixed material' };
  const map: Record<string, string> = {
    lumber: 'Lumber', 'treated-lumber': 'Pressure-treated lumber', cedar: 'Cedar', plywood: 'Plywood', 'plywood-ext': 'Exterior plywood', osb: 'OSB sheathing', mdf: 'MDF', melamine: 'Melamine', hardboard: 'Hardboard', steel: 'Steel', rubber: 'Rubber / caster', soil: 'Growing medium', gravel: 'Gravel',
  };
  return { key: m, label: map[m] ?? m };
}

function boundsOf(solids: Solid[]): { center: [number, number, number]; span: number } | undefined {
  if (!solids.length) return undefined;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const s of solids) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], s.center[k] - s.size[k] / 2); max[k] = Math.max(max[k], s.center[k] + s.size[k] / 2); }
  return { center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], span: Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 12) };
}

export function classifySolidForLayers(s: Solid, groupBy: LayerGroupBy): { key: string; label: string; sub: string; pattern: string } {
  if (groupBy === 'assembly') return { key: s.componentId || 'assembly', label: s.componentName || 'Assembly', sub: 'Assembly', pattern: 'solid' };
  if (groupBy === 'material') { const m = solidMaterial(s); return { key: m.key, label: m.label, sub: 'Material', pattern: 'dots' }; }
  if (groupBy === 'location') { const l = solidGroupByLocation(s); return { key: l.key, label: l.label, sub: 'Location / zone', pattern: 'solid' }; }
  return solidGroupBySystem(s);
}

/** Build the expandable layer tree; every scene solid appears exactly once. */
export function buildLayerModel(project: Project, analysis: Analysis, groupBy: LayerGroupBy = 'system'): LayerModel {
  const groups = new Map<string, { key: string; label: string; sub: string; pattern: string; solids: Solid[] }>();
  for (const s of analysis.scene.solids) {
    const c = classifySolidForLayers(s, groupBy);
    const g = groups.get(c.key) ?? { key: c.key, label: c.label, sub: c.sub, pattern: c.pattern, solids: [] };
    g.solids.push(s); groups.set(c.key, g);
  }
  const nodes: LayerNode[] = [];
  for (const g of groups.values()) {
    const children: LayerNode[] = g.solids.map((s) => ({
      id: `solid:${s.id}`, kind: 'solid' as const, label: s.name, sublabel: `${s.role}${s.materialId ? ` · ${s.materialId}` : ''} · ${s.size.map((v) => Math.round(v * 10) / 10).join(' × ')} in`,
      solidIds: [s.id], existingIds: [], bounds: boundsOf([s]), children: [], pattern: g.pattern,
    }));
    children.sort((a, b) => a.label.localeCompare(b.label));
    nodes.push({ id: `grp:${g.key}`, kind: 'group', label: g.label, sublabel: `${g.solids.length} solid${g.solids.length === 1 ? '' : 's'} · ${g.sub}`, solidIds: g.solids.map((s) => s.id), existingIds: [], bounds: boundsOf(g.solids), children, pattern: g.pattern });
  }
  // Existing objects / people grouped for scene context.
  const existingGroups: Array<{ key: string; label: string; match: (o: ExistingObject) => boolean }> = [
    { key: 'existing-people', label: 'People & scale figures', match: (o) => o.category === 'Person' || /figure|adult|person/i.test(o.category) },
    { key: 'existing-vehicles', label: 'Vehicles & large obstructions', match: (o) => o.category === 'Vehicle' },
    { key: 'existing-reference', label: 'Reference objects, tools, stock & masonry', match: (o) => o.category !== 'Person' && o.category !== 'Vehicle' },
  ];
  for (const eg of existingGroups) {
    const objs = project.existingObjects.filter(eg.match);
    if (!objs.length) continue;
    const exSolids = analysis.scene.existingSolids.filter((s) => objs.some((o) => Math.abs(o.x - s.center[0]) < 0.01 && Math.abs(o.z - s.center[2]) < 0.01 && Math.abs(o.height - s.size[1]) < 0.01 && Math.abs(o.width - s.size[0]) < 0.01));
    const children: LayerNode[] = objs.map((o) => ({
      id: `existing:${o.id}`, kind: 'existing' as const, label: o.name, sublabel: `${o.category} · ${o.width} × ${o.depth} × ${o.height} in${o.referenceOnly ? ' · reference only (no purchase)' : ''}`,
      solidIds: exSolids.filter((s) => Math.abs(o.x - s.center[0]) < 0.01 && Math.abs(o.z - s.center[2]) < 0.01 && Math.abs(o.height - s.size[1]) < 0.01 && Math.abs(o.width - s.size[0]) < 0.01).map((s) => s.id),
      existingIds: [o.id], bounds: { center: [o.x, o.y + o.height / 2, o.z], span: Math.max(o.width, o.depth, o.height, 12) }, children: [],
    }));
    nodes.push({ id: `grp:${eg.key}`, kind: 'group', label: eg.label, sublabel: `${objs.length} object${objs.length === 1 ? '' : 's'} · scene context (never purchased)`, solidIds: exSolids.map((s) => s.id), existingIds: objs.map((o) => o.id), bounds: boundsOf(exSolids), children });
  }
  // Envelope analytic layers (no solid geometry => visibility toggle is disabled, shown as analytic-only).
  const analytic: LayerNode[] = (project.envelope?.layers ?? []).filter((l) => l.present).map((l) => ({
    id: `analytic:${l.id}`, kind: 'analytic' as const, label: l.name, sublabel: `${l.system} · ${l.role} · ${l.thicknessIn} in${l.present ? '' : ' · REMOVED'} · no separate 3D solid — visibility does not change analysis; use Water/Insulation panel for real removal`,
    solidIds: [], existingIds: [], children: [], analyticOnly: true, pattern: l.role,
  }));
  if (analytic.length) nodes.push({ id: 'grp:analytic-envelope', kind: 'group', label: 'Envelope layers (analytic — no separate 3D solid)', sublabel: `${analytic.length} layer(s) · viewing tool only · complete packet still includes required content`, solidIds: [], existingIds: [], children: analytic, analyticOnly: true });
  return { groupBy, nodes, totalSolids: analysis.scene.solids.length, totalExisting: project.existingObjects.length, analyticCount: analytic.length };
}

/** Resolve which scene/existing solid ids are hidden from a set of hidden node ids (groups or leaves). */
export function hiddenIdsFromNodes(model: LayerModel, hiddenNodeIds: Set<string>): { solidIds: string[]; existingIds: string[] } {
  const solidIds = new Set<string>(), existingIds = new Set<string>();
  const addNode = (n: LayerNode) => { n.solidIds.forEach((id) => solidIds.add(id)); n.existingIds.forEach((id) => existingIds.add(id)); };
  for (const n of model.nodes) {
    if (hiddenNodeIds.has(n.id)) addNode(n);
    for (const c of n.children) if (hiddenNodeIds.has(c.id)) addNode(c);
  }
  return { solidIds: Array.from(solidIds), existingIds: Array.from(existingIds) };
}

/** Search layer rows by name, role, material, component or stock/piece id. */
export function searchLayerModel(model: LayerModel, query: string): Set<string> {
  const q = query.trim().toLowerCase();
  const out = new Set<string>();
  if (!q) return out;
  for (const n of model.nodes) {
    const hitGroup = `${n.label} ${n.sublabel}`.toLowerCase().includes(q);
    for (const c of n.children) if (hitGroup || `${c.label} ${c.sublabel}`.toLowerCase().includes(q)) out.add(c.id);
    if (hitGroup) out.add(n.id);
  }
  return out;
}


/** Apply group/leaf opacity (clamped 0.02..1) to every controlled solid id. */
export function buildLayerRenderState(model: LayerModel, state: { hidden: string[]; opacity: Record<string, number>; locked?: string[] }): { hiddenSolidIds: string[]; hiddenExistingIds: string[]; opacityBySolid: Record<string, number>; hiddenCount: number } {
  const hidden = new Set(state.hidden ?? []);
  const hiddenSolid = new Set<string>(), hiddenExisting = new Set<string>();
  const opacity: Record<string, number> = {};
  const opacityFor = (node: LayerNode) => Math.max(0.02, Math.min(1, state.opacity?.[node.id] ?? 1));
  for (const g of model.nodes) {
    const go = opacityFor(g);
    const gHidden = hidden.has(g.id);
    if (gHidden) { g.solidIds.forEach((id) => hiddenSolid.add(id)); g.existingIds.forEach((id) => hiddenExisting.add(id)); }
    for (const id of g.solidIds) opacity[id] = go;
    for (const c of g.children) {
      const co = opacityFor(c);
      const ch = gHidden || hidden.has(c.id);
      if (ch) { c.solidIds.forEach((id) => hiddenSolid.add(id)); c.existingIds.forEach((id) => hiddenExisting.add(id)); }
      for (const id of c.solidIds) opacity[id] = Math.max(0.02, Math.min(1, go * co));
    }
  }
  return { hiddenSolidIds: Array.from(hiddenSolid), hiddenExistingIds: Array.from(hiddenExisting), opacityBySolid: opacity, hiddenCount: hiddenSolid.size + hiddenExisting.size };
}

/** Expand a hidden-node set to include descendant rows so "restore previous" can be exact. */
export function captureHiddenSnapshot(state: { hidden: string[]; opacity: Record<string, number>; locked: string[] }): { hidden: string[]; opacity: Record<string, number>; locked: string[] } {
  return { hidden: [...state.hidden], opacity: { ...state.opacity }, locked: [...state.locked] };
}
