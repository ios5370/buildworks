import type { Analysis, DesignNode, LibraryItem, Project } from './types';
import { newId } from './evaluate';
import { cloneNodesWithNewIds } from './evaluate';
import { getBlueprint, createProjectFromBlueprint } from './templates';

export interface LibrarySnapshotInput {
  name: string;
  description?: string;
  tags?: string[];
  nodeIds: string[];
}

/**
 * Turn one or more top-level design nodes into a reusable, self-contained assembly snapshot.
 * The snapshot origin is normalized to the centre of its footprint at floor/elevation datum zero,
 * so it can be inserted into any larger project at a chosen (x, z, rotY).
 */
export function createLibrarySnapshot(project: Project, analysis: Analysis, input: LibrarySnapshotInput): LibraryItem {
  const ids = new Set(input.nodeIds);
  const nodes = project.design.nodes.filter((n) => ids.has(n.id));
  if (!nodes.length) throw new Error('Select at least one valid design node to save as a reusable assembly.');
  if (nodes.length !== ids.size) throw new Error('One or more selected nodes no longer exist in the project.');
  const relevant = analysis.scene.solids.filter((s) => ids.has(s.rootNodeId));
  if (!relevant.length) throw new Error('The selected nodes have no evaluated geometry to save.');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of relevant) {
    // Use actual solid extents (accounting for yaw and pitched roof rotation).
    const corners = solidCornersSafe(s);
    for (const c of corners) {
      minX = Math.min(minX, c[0]);
      maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]);
      maxY = Math.max(maxY, c[1]);
      minZ = Math.min(minZ, c[2]);
      maxZ = Math.max(maxZ, c[2]);
    }
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const dY = minY;
  const cloned = nodes.map((n) => ({
    ...structuredClone(n),
    placement: {
      ...n.placement,
      x: round3(n.placement.x - cx),
      y: round3(n.placement.y - dY),
      z: round3(n.placement.z - cz),
    },
  }));
  const weightLb = Math.round(relevant.reduce((a, s) => a + s.weightLb, 0) * 10) / 10;
  return {
    id: newId('lib'),
    name: input.name.trim() || nodes.map((n) => n.name).join(' + '),
    description: input.description?.trim() || `Reusable assembly saved from "${project.name}" — ${nodes.map((n) => n.name).join(', ')}.`,
    category: project.category,
    tags: input.tags ?? [project.category, ...new Set(nodes.map((n) => (n.type || '').split('.')[0]))],
    sourceProjectId: project.id,
    sourceProjectName: project.name,
    nodes: cloned,
    dims: {
      width: round3(maxX - minX),
      depth: round3(maxZ - minZ),
      height: round3(maxY - minY),
    },
    weightLb,
    createdAt: new Date().toISOString(),
  };
}

function solidCornersSafe(s: Analysis['scene']['solids'][number]): Array<[number, number, number]> {
  const [cx, cy, cz] = s.center;
  const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  const rx = ((s.rotX ?? 0) * Math.PI) / 180;
  const ry = ((s.rotY ?? 0) * Math.PI) / 180;
  const rz = ((s.rotZ ?? 0) * Math.PI) / 180;
  const out: Array<[number, number, number]> = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    let x = sx * hx, y = sy * hy, z = sz * hz;
    // Rz
    let nx = x * Math.cos(rz) - y * Math.sin(rz);
    let ny = x * Math.sin(rz) + y * Math.cos(rz);
    x = nx; y = ny;
    // Rx
    ny = y * Math.cos(rx) - z * Math.sin(rx);
    let nz = y * Math.sin(rx) + z * Math.cos(rx);
    y = ny; z = nz;
    // Ry
    nx = x * Math.cos(ry) + z * Math.sin(ry);
    nz = -x * Math.sin(ry) + z * Math.cos(ry);
    x = nx; z = nz;
    out.push([cx + x, cy + y, cz + z]);
  }
  return out;
}

/** Instantiate a library snapshot as an embedded assembly node with fresh stable ids. */
export function instantiateLibraryItem(lib: LibraryItem, placement: { x: number; z: number; y?: number; rotY?: number }, name?: string): DesignNode {
  if (!lib.nodes?.length) throw new Error(`Reusable assembly "${lib.name}" is empty.`);
  return {
    id: newId('n'),
    kind: 'assembly',
    type: lib.id,
    name: name?.trim() || lib.name,
    placement: { x: placement.x, y: placement.y ?? 0, z: placement.z, rotY: placement.rotY ?? 0 },
    params: {},
    assembly: {
      sourceProjectId: lib.sourceProjectId ?? '',
      sourceProjectName: lib.sourceProjectName ?? 'Unknown source',
      sourceCategory: lib.category,
      nodes: cloneNodesWithNewIds(lib.nodes),
      notes: lib.description,
    },
  };
}

/** Build a temporary project containing a saved assembly in a clear box for independent checks/export. */
export function testLibraryItem(lib: LibraryItem): Project {
  const p = createProjectFromBlueprint({ blueprintId: 'custom.blank', name: `Library test — ${lib.name}`, category: lib.category });
  p.space = { width: Math.max(144, lib.dims.width + 72), depth: Math.max(120, lib.dims.depth + 80), height: Math.max(96, lib.dims.height + 24) };
  p.design.nodes = [instantiateLibraryItem(lib, { x: p.space.width / 2, z: p.space.depth - 44 - lib.dims.depth / 2 })];
  return p;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export { getBlueprint };
