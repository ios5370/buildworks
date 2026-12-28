import type { LocalBox, Solid, Vec3 } from './types';
import { degToRad } from './units';

export interface Transform {
  dx: number;
  dy: number;
  dz: number;
  rotY: number; // degrees
}

export const IDENTITY_XF: Transform = { dx: 0, dy: 0, dz: 0, rotY: 0 };

/** Rotate a point about Y using the Three.js convention. */
export function rotateY(p: Vec3, deg: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const a = degToRad(deg);
  const c = Math.cos(a);
  const s = Math.sin(a);
  out[0] = p[0] * c + p[2] * s;
  out[1] = p[1];
  out[2] = -p[0] * s + p[2] * c;
  return out;
}

/** Three.js Euler order YXZ: R = Ry * Rx * Rz (local Z roll first, then X, then Y yaw). */
export function rotateYXZ(p: Vec3, rotX: number, rotY: number, rotZ: number): Vec3 {
  const ax = degToRad(rotX);
  const ay = degToRad(rotY);
  const az = degToRad(rotZ);
  let [x, y, z] = p;
  // Z
  if (az !== 0) {
    const c = Math.cos(az);
    const s = Math.sin(az);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  // X
  if (ax !== 0) {
    const c = Math.cos(ax);
    const s = Math.sin(ax);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  // Y
  if (ay !== 0) {
    const c = Math.cos(ay);
    const s = Math.sin(ay);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  return [x, y, z];
}

export function applyTransform(xf: Transform, p: Vec3): Vec3 {
  const r = rotateY(p, xf.rotY);
  return [r[0] + xf.dx, r[1] + xf.dy, r[2] + xf.dz];
}

export function composeTransform(parent: Transform, child: { x: number; y: number; z: number; rotY: number }): Transform {
  const r = rotateY([child.x, child.y, child.z], parent.rotY);
  return {
    dx: r[0] + parent.dx,
    dy: r[1] + parent.dy,
    dz: r[2] + parent.dz,
    rotY: parent.rotY + child.rotY,
  };
}

export function transformLocalBox(xf: Transform, box: LocalBox): { center: Vec3; size: Vec3; rotY: number } {
  const c = applyTransform(xf, box.center);
  return { center: c, size: [...box.size] as Vec3, rotY: xf.rotY };
}

export interface AABB {
  min: Vec3;
  max: Vec3;
}

const CORNER_SIGNS: Array<[number, number, number]> = [
  [-1, -1, -1],
  [1, -1, -1],
  [-1, 1, -1],
  [1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [-1, 1, 1],
  [1, 1, 1],
];

export function solidCorners(s: {
  center: Vec3;
  size: Vec3;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}): Vec3[] {
  const [cx, cy, cz] = s.center;
  const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  const rotX = s.rotX ?? 0;
  const rotY = s.rotY ?? 0;
  const rotZ = s.rotZ ?? 0;
  return CORNER_SIGNS.map(([sx, sy, sz]) => {
    const r = rotX === 0 && rotZ === 0 ? rotateY([sx * hx, sy * hy, sz * hz], rotY) : rotateYXZ([sx * hx, sy * hy, sz * hz], rotX, rotY, rotZ);
    return [cx + r[0], cy + r[1], cz + r[2]] as Vec3;
  });
}

export function solidAABB(s: {
  center: Vec3;
  size: Vec3;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}): AABB {
  if (!s.rotX && !s.rotZ) {
    // Fast exact path for yaw-only boxes.
    const a = degToRad(s.rotY ?? 0);
    const c = Math.abs(Math.cos(a));
    const sn = Math.abs(Math.sin(a));
    const hx = s.size[0] / 2;
    const hy = s.size[1] / 2;
    const hz = s.size[2] / 2;
    const ex = hx * c + hz * sn;
    const ez = hx * sn + hz * c;
    return {
      min: [s.center[0] - ex, s.center[1] - hy, s.center[2] - ez],
      max: [s.center[0] + ex, s.center[1] + hy, s.center[2] + ez],
    };
  }
  const pts = solidCorners(s);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    for (let i = 0; i < 3; i++) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  }
  return { min, max };
}

export function mergeAABBs(boxes: AABB[]): AABB | null {
  if (!boxes.length) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], b.min[i]);
      max[i] = Math.max(max[i], b.max[i]);
    }
  }
  return { min, max };
}

export function aabbOverlap(a: AABB, b: AABB, eps = 1e-6): { overlaps: boolean; depth: number } {
  let depth = Infinity;
  for (let i = 0; i < 3; i++) {
    const o = Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]);
    if (o <= eps) return { overlaps: false, depth: 0 };
    depth = Math.min(depth, o);
  }
  return { overlaps: true, depth };
}

export interface OBBInput {
  center: Vec3;
  size: Vec3;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}

/**
 * Overlap test with penetration depth for two oriented boxes (full 3D SAT).
 * All 15 separating axes are tested (3 face axes per box + 9 edge cross products),
 * so rotated, pitched, sloped and nested boxes are tested exactly for separation.
 * The returned depth is the minimum SAT-axis overlap: a conservative penetration
 * measure, exact for parallel boxes and a lower-bound separation distance for skew axes.
 */
export function obbOverlap(a: OBBInput, b: OBBInput, eps = 0.02): { overlaps: boolean; depth: number } {
  const aax = solidAABB(a);
  const bax = solidAABB(b);
  const quick = aabbOverlap(aax, bax, eps);
  if (!quick.overlaps) return { overlaps: false, depth: 0 };

  // Local unit axes in world coordinates (Three.js Euler order YXZ, matching renderer/evaluate).
  const axesOf = (o: OBBInput): [Vec3, Vec3, Vec3] => {
    const rx = o.rotX ?? 0;
    const ry = o.rotY ?? 0;
    const rz = o.rotZ ?? 0;
    if (rx === 0 && rz === 0) {
      return [rotateY([1, 0, 0], ry), [0, 1, 0], rotateY([0, 0, 1], ry)];
    }
    return [rotateYXZ([1, 0, 0], rx, ry, rz), rotateYXZ([0, 1, 0], rx, ry, rz), rotateYXZ([0, 0, 1], rx, ry, rz)];
  };
  const aAx = axesOf(a);
  const bAx = axesOf(b);
  const ah: Vec3 = [a.size[0] / 2, a.size[1] / 2, a.size[2] / 2];
  const bh: Vec3 = [b.size[0] / 2, b.size[1] / 2, b.size[2] / 2];
  const d: Vec3 = [b.center[0] - a.center[0], b.center[1] - a.center[1], b.center[2] - a.center[2]];
  const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u: Vec3, v: Vec3): Vec3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const norm = (u: Vec3): Vec3 | null => {
    const l = Math.hypot(u[0], u[1], u[2]);
    return l > 1e-9 ? [u[0] / l, u[1] / l, u[2] / l] : null;
  };
  const testAxes: Vec3[] = [];
  for (const ax of aAx) { const n = norm(ax); if (n) testAxes.push(n); }
  for (const ax of bAx) { const n = norm(ax); if (n) testAxes.push(n); }
  for (const aa of aAx) for (const bb of bAx) { const c = cross(aa, bb); const n = norm(c); if (n && Math.hypot(c[0], c[1], c[2]) > 1e-4) testAxes.push(n); }

  let minOverlap = Infinity;
  for (const ax of testAxes) {
    const ra = Math.abs(dot(ax, aAx[0])) * ah[0] + Math.abs(dot(ax, aAx[1])) * ah[1] + Math.abs(dot(ax, aAx[2])) * ah[2];
    const rb = Math.abs(dot(ax, bAx[0])) * bh[0] + Math.abs(dot(ax, bAx[1])) * bh[1] + Math.abs(dot(ax, bAx[2])) * bh[2];
    const overlap = ra + rb - Math.abs(dot(ax, d));
    if (overlap <= eps) return { overlaps: false, depth: 0 };
    if (overlap < minOverlap) minOverlap = overlap;
  }
  return { overlaps: true, depth: minOverlap };
}

export function boxCorners2D(center: Vec3, size: Vec3, rotY: number, y: number): Array<[number, number]> {
  const a = degToRad(rotY);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const hx = size[0] / 2;
  const hz = size[2] / 2;
  return [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ].map(([lx, lz]) => [center[0] + lx * c + lz * s, y + (-lx * s + lz * c)] as [number, number]);
}

/** Does a solid (yaw only) fit inside the room? Returns the worst overshoot in inches. */
export function boundsOvershoot(
  box: OBBInput,
  space: { width: number; depth: number; height: number },
  eps = 0.05,
): { inside: boolean; overshoot: number; sides: string[] } {
  const a = solidAABB(box);
  const sides: string[] = [];
  let over = 0;
  const add = (amount: number, side: string) => {
    if (amount > eps) {
      sides.push(side);
      over = Math.max(over, amount);
    }
  };
  add(-a.min[0], 'left wall');
  add(a.max[0] - space.width, 'right wall');
  add(-a.min[2], 'front edge');
  add(a.max[2] - space.depth, 'back wall');
  add(-a.min[1], 'floor');
  add(a.max[1] - space.height, 'ceiling');
  return { inside: sides.length === 0, overshoot: over, sides };
}

export function pointDistance2D(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Ray-casting point-in-polygon, used by the SVG plan view hit testing. */
export function pointInPolygon(pt: [number, number], poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** True if two planar rectangles overlap when one is axis-aligned in room space. */
export function solidPlanPolygon(s: Solid): Array<[number, number]> {
  return boxCorners2D(s.center, s.size, s.rotY, s.center[2]).map(([x, z]) => [x, z] as [number, number]);
}


/** Round 5: polygon (component/world XY) and Z extent for solids that are planar profiles extruded along Z (box, gable, prism) with rotX=rotY=0. */
export function zExtrudedPolygon(s: {
  shape?: string;
  profile?: Array<[number, number]>;
  center: Vec3;
  size: Vec3;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}): { polygon: Array<[number, number]>; z0: number; z1: number } | null {
  if (Math.abs(s.rotX ?? 0) > 1e-6 || Math.abs(s.rotY ?? 0) > 1e-6) return null;
  const w = s.size[0], h = s.size[1];
  let local: Array<[number, number]>;
  if (s.shape === 'prism') {
    if (!s.profile || s.profile.length < 3) return null;
    local = s.profile;
  } else if (s.shape === 'gable') {
    local = [[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]];
  } else if (!s.shape || s.shape === 'box') {
    local = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  } else return null;
  const a = ((s.rotZ ?? 0) * Math.PI) / 180; const c = Math.cos(a), sn = Math.sin(a);
  const polygon = local.map(([x, y]) => [s.center[0] + x * c - y * sn, s.center[1] + x * sn + y * c] as [number, number]);
  return { polygon, z0: s.center[2] - s.size[2] / 2, z1: s.center[2] + s.size[2] / 2 };
}

/** Round 5: vertices of a prism profile extruded through thickness for exports/sections (local coordinates relative to center, centered on z). */
export function prismVertices(s: { profile?: Array<[number, number]>; size: Vec3; rotX?: number; rotY?: number; rotZ?: number; center: Vec3 }): Vec3[] {
  if (!s.profile) return [];
  const out: Vec3[] = [];
  const hz = s.size[2] / 2;
  for (const z of [-hz, hz]) for (const [x, y] of s.profile) { const r = rotateYXZ([x, y, z], s.rotX ?? 0, s.rotY ?? 0, s.rotZ ?? 0); out.push([s.center[0] + r[0], s.center[1] + r[1], s.center[2] + r[2]]); }
  return out;
}
