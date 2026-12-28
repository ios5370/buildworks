/**
 * Solid section caps for the interactive cutaway and printed drawings.
 * Sections are computed from the same evaluated solids as the 3D view; visual caps never
 * feed back into collision, stock or takeoff geometry. Hollow/cavity voids are kept open.
 */
import type { Scene, Solid, Vec3 } from './types';
import { rotateYXZ } from './geometry';

export type SectionPlane = 'horizontal' | 'verticalX';

export interface SectionPolygon {
  solidId: string;
  componentId: string;
  name: string;
  role: Solid['role'];
  color: string;
  materialId?: string;
  outer: Array<[number, number]>;
  holes: Array<Array<[number, number]>>;
  plane: SectionPlane;
  coord: number;
  /** approximate only where the solid shape is curved or rotated */
  approximate?: string;
}

const BOX_EDGES: Array<[number, number]> = (() => {
  // Corner index bits: x (bit0), y (bit1), z (bit2) with -1 for 0 and +1 for 1.
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) for (let b = 0; b < 3; b++) { const j = i | (1 << b); if (j !== i) edges.push([i, j]); }
  return edges;
})();

function boxVertices(s: Solid): Vec3[] {
  const out: Vec3[] = [];
  const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  for (let i = 0; i < 8; i++) {
    const lx = (i & 1 ? 1 : -1) * hx;
    const ly = (i & 2 ? 1 : -1) * hy;
    const lz = (i & 4 ? 1 : -1) * hz;
    const r = s.rotX || s.rotZ ? rotateYXZ([lx, ly, lz], s.rotX, s.rotY, s.rotZ) : [lx * Math.cos(s.rotY * Math.PI / 180) + lz * Math.sin(s.rotY * Math.PI / 180), ly, -lx * Math.sin(s.rotY * Math.PI / 180) + lz * Math.cos(s.rotY * Math.PI / 180)];
    out.push([s.center[0] + r[0], s.center[1] + r[1], s.center[2] + r[2]]);
  }
  return out;
}

function gableGeometry(s: Solid): { verts: Vec3[]; edges: Array<[number, number]> } {
  const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  // Triangular prism: base at local y=-hy, apex at +hy, extruded ±hz.
  const local: Vec3[] = [[-hx, -hy, -hz], [hx, -hy, -hz], [0, hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [0, hy, hz]];
  const verts = local.map((p) => {
    const r = rotateYXZ(p, s.rotX, s.rotY, s.rotZ);
    return [s.center[0] + r[0], s.center[1] + r[1], s.center[2] + r[2]] as Vec3;
  });
  const edges: Array<[number, number]> = [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]];
  return { verts, edges };
}

function prismGeometry(s: Solid): { verts: Vec3[]; edges: Array<[number, number]> } {
  const prof = s.profile ?? [];
  const hz = s.size[2] / 2;
  const n = prof.length;
  const verts: Vec3[] = [];
  for (const z of [-hz, hz]) for (const [x, y] of prof) {
    const p = rotateYXZ([x, y, z], s.rotX, s.rotY, s.rotZ);
    verts.push([s.center[0] + p[0], s.center[1] + p[1], s.center[2] + p[2]]);
  }
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    edges.push([i, (i + 1) % n], [n + i, n + ((i + 1) % n)], [i, n + i]);
  }
  return { verts, edges };
}

function cylVertices(s: Solid, n = 24): { verts: Vec3[]; edges: Array<[number, number]> } {
  const r = s.size[0] / 2;
  const hy = s.size[1] / 2;
  const verts: Vec3[] = [];
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lx = Math.cos(a) * r;
      const lz = Math.sin(a) * r;
      const ly = ring ? hy : -hy;
      const p = rotateYXZ([lx, ly, lz], s.rotX, s.rotY, s.rotZ);
      verts.push([s.center[0] + p[0], s.center[1] + p[1], s.center[2] + p[2]]);
    }
  }
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    edges.push([i, (i + 1) % n], [n + i, n + ((i + 1) % n)], [i, n + i]);
  }
  return { verts, edges };
}

function hull2D(points: Array<[number, number]>): Array<[number, number]> {
  const pts = points.map((p) => [p[0], p[1]] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) lower.pop();
    lower.push(p);
  }
  const upper: Array<[number, number]> = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  const hull = lower.concat(upper);
  // remove near-duplicate closing points
  const out: Array<[number, number]> = [];
  for (const p of hull) if (!out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6)) out.push(p);
  return out;
}

function project(p: Vec3, plane: SectionPlane): [number, number] {
  // horizontal: (x, z) with z up on paper; verticalX: (-z, y) so local shape maps to world with +90° Y rotation.
  return plane === 'horizontal' ? [p[0], p[2]] : [-p[2], p[1]];
}

function planeCoord(p: Vec3, plane: SectionPlane): number {
  return plane === 'horizontal' ? p[1] : p[0];
}

function rectFromCenter(cx: number, cz: number, w: number, d: number): Array<[number, number]> {
  return [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]];
}

/**
 * Compute filled section polygons for one plane. A plane coincident with a solid face produces no cap
 * (zero-thickness sliver); every solid that is genuinely cut contributes a filled outer boundary.
 */
export function sectionAt(scene: Scene, plane: SectionPlane, coord: number): SectionPolygon[] {
  const out: SectionPolygon[] = [];
  const eps = 1e-5;
  for (const s of scene.solids) {
    if (s.visualOnly) continue;
    let verts: Vec3[]; let edges: Array<[number, number]>; let approximate: string | undefined;
    if (s.shape === 'gable') { const g = gableGeometry(s); verts = g.verts; edges = g.edges; approximate = 'gable triangular prism cross-section'; }
    else if (s.shape === 'prism') { const g = prismGeometry(s); verts = g.verts; edges = g.edges; approximate = 'prism profile cross-section (convex hull of cut points; approximate for concave notch/void)'; }
    else if (s.shape === 'cylinder') { const c = cylVertices(s); verts = c.verts; edges = c.edges; approximate = '24-sided cylinder approximation'; }
    else { verts = boxVertices(s); edges = BOX_EDGES; if (s.rotX || s.rotZ) approximate = 'rotated box exact convex-hull section'; }
    const vals = verts.map((v) => planeCoord(v, plane));
    const min = Math.min(...vals), max = Math.max(...vals);
    if (!(coord > min + eps && coord < max - eps)) continue; // not cut strictly inside (coincident faces skipped)
    const pts2: Array<[number, number]> = [];
    for (const [i, j] of edges) {
      const va = vals[i] - coord, vb = vals[j] - coord;
      if ((va < -eps && vb > eps) || (va > eps && vb < -eps) || Math.abs(va) <= eps || Math.abs(vb) <= eps) {
        const t = Math.abs(va) <= eps ? 0 : Math.abs(vb) <= eps ? 1 : va / (va - vb);
        const p: Vec3 = [verts[i][0] + (verts[j][0] - verts[i][0]) * t, verts[i][1] + (verts[j][1] - verts[i][1]) * t, verts[i][2] + (verts[j][2] - verts[i][2]) * t];
        pts2.push(project(p, plane));
      }
    }
    const outer = hull2D(pts2);
    if (outer.length < 3) continue;
    const holes: Array<Array<[number, number]>> = [];
    // Optional explicit rectangular cavities/voids (axis-aligned model-space voids). They stay open in the cap.
    if (s.voids?.length) {
      for (const vd of s.voids) {
        if (plane === 'horizontal') {
          if (coord > vd.center[1] - vd.size[1] / 2 + eps && coord < vd.center[1] + vd.size[1] / 2 - eps) {
            holes.push(rectFromCenter(vd.center[0], vd.center[2], vd.size[0], vd.size[2]));
          }
        } else if (coord > vd.center[0] - vd.size[0] / 2 + eps && coord < vd.center[0] + vd.size[0] / 2 - eps) {
          holes.push(rectFromCenter(-vd.center[2], vd.center[1], vd.size[2], vd.size[1]));
        }
      }
    }
    out.push({ solidId: s.id, componentId: s.componentId, name: s.name, role: s.role, color: s.color, materialId: s.materialId, outer, holes, plane, coord, approximate });
  }
  // Deterministic order largest area first so smaller caps are not hidden by fill order in 2D prints.
  out.sort((a, b) => Math.abs(polyArea(b.outer)) - Math.abs(polyArea(a.outer)) || a.solidId.localeCompare(b.solidId));
  return out;
}

export function polyArea(poly: Array<[number, number]>): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

export function polygonCentroid(poly: Array<[number, number]>): [number, number] {
  let cx = 0, cy = 0;
  for (const p of poly) { cx += p[0]; cy += p[1]; }
  return [cx / Math.max(1, poly.length), cy / Math.max(1, poly.length)];
}

export function sectionAtY(scene: Scene, y: number): SectionPolygon[] { return sectionAt(scene, 'horizontal', y); }
export function sectionAtX(scene: Scene, x: number): SectionPolygon[] { return sectionAt(scene, 'verticalX', x); }

/** Shared SVG path data for a polygon with holes (evenodd fill keeps cavities open). */
export function sectionPathData(poly: SectionPolygon): string {
  const ring = (pts: Array<[number, number]>) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(' ') + ' Z';
  return [ring(poly.outer), ...poly.holes.map(ring)].join(' ');
}
