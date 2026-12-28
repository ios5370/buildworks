import type {
  BuildResult,
  BuildStep,
  CutClass,
  LinearMaterial,
  LocalBox,
  LocalItemReq,
  LocalMotion,
  LocalPart,
  LocalSolid,
  Model,
  Project,
  SheetMaterial,
  Vec3,
} from '../types';
import { MATERIAL_PROPS, ROLE_COLORS, linearSpec, sheetSpec } from '../catalog';
import { clamp } from '../units';

export interface GenContext {
  componentId: string;
  componentName: string;
  rootNodeId: string;
  project: Project;
}

export class Builder {
  solids: LocalSolid[] = [];
  motions: LocalMotion[] = [];
  parts: LocalPart[] = [];
  items: LocalItemReq[] = [];
  models: Model[] = [];
  steps: BuildStep[] = [];
  checks: BuildResult['checks'] = [];
  private seq = 0;
  private readonly ids = new Set<string>();

  constructor(public ctx: GenContext) {}

  get project(): Project {
    return this.ctx.project;
  }

  uid(prefix: string): string {
    return `${prefix}-${++this.seq}`;
  }

  num(params: Record<string, unknown>, key: string, def: number, min = -Infinity, max = Infinity): number {
    const raw = params[key];
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    return clamp(Number.isFinite(n) ? n : def, min, max);
  }

  int(params: Record<string, unknown>, key: string, def: number, min = -Infinity, max = Infinity): number {
    return Math.round(this.num(params, key, def, min, max));
  }

  str<T extends string>(params: Record<string, unknown>, key: string, def: T, allowed: readonly T[]): T {
    const raw = params[key];
    return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : def;
  }

  bool(params: Record<string, unknown>, key: string, def: boolean): boolean {
    const raw = params[key];
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return def;
  }

  addSolid(input: Omit<LocalSolid, 'id' | 'shape'> & { id?: string; shape?: LocalSolid['shape'] }): string {
    const id = input.id ?? this.uid('s');
    const shape = input.shape ?? 'box';
    const density = input.densityLbIn3 ?? (input.materialId ? MATERIAL_PROPS[input.materialId]?.density : undefined);
    let weight = input.weightLb;
    if (weight === undefined) {
      const vol = input.size[0] * input.size[1] * input.size[2];
      let geomFactor = shape === 'gable' ? 0.5 : shape === 'cylinder' ? Math.PI / 4 : 1;
      if (shape === 'prism' && input.profile && input.profile.length >= 3) {
        let a2 = 0; for (let i = 0; i < input.profile.length; i++) { const q = input.profile[i], r = input.profile[(i + 1) % input.profile.length]; a2 += q[0] * r[1] - r[0] * q[1]; }
        const polyArea = Math.abs(a2) / 2;
        const bboxArea = Math.max(1e-9, input.size[0] * input.size[1]);
        geomFactor = Math.min(1, Math.max(0, polyArea / bboxArea));
      }
      weight = density ? vol * geomFactor * density : 0;
    }
    const color = input.color ?? ROLE_COLORS[input.role] ?? '#b9a27e';
    this.solids.push({
      ...input,
      id,
      shape,
      color,
      weightLb: weight,
      opacity: input.opacity ?? (input.role === 'bin' ? 0.82 : 1),
    });
    return id;
  }

  addPart(input: Omit<LocalPart, 'id'> & { id?: string }): string {
    const base = input.id ?? this.uid('p');
    let id = base;
    let n = 1;
    while (this.ids.has(id)) id = `${base}-${++n}`;
    this.ids.add(id);
    this.parts.push({ ...input, id });
    return id;
  }

  sheetPart(
    description: string,
    material: SheetMaterial,
    thickness: number,
    width: number,
    length: number,
    qty: number,
    opts: Partial<LocalPart> = {},
  ): string {
    const spec = sheetSpec(material, thickness);
    return this.addPart({
      description,
      qty,
      stock: { kind: 'sheet', material, thickness, width, length },
      purchaseKey: spec.purchaseKey,
      canRotate: opts.grain === 'length' || opts.grain === 'width' ? false : true,
      grain: 'none',
      cutOps: opts.cutOps ?? defaultSheetOps(width, length, material, thickness),
      ...opts,
    });
  }

  linearPart(
    description: string,
    material: LinearMaterial,
    nominal: string,
    length: number,
    qty: number,
    opts: Partial<LocalPart> = {},
  ): string {
    // Purchase a board long enough for the part PLUS the field trim allowance (if any).
    // Stock matching/packing uses the actual part length; the trim/kerf fit is applied by the allocator.
    const trim = Math.max(0, this.project?.preferences?.trimAllowanceIn ?? 0);
    const spec = linearSpec(material, nominal, length + trim);
    return this.addPart({
      description,
      qty,
      stock: { kind: 'linear', material, nominal, thickness: spec.thickness, width: spec.width, length },
      purchaseKey: spec.purchaseKey,
      canRotate: false,
      grain: 'length',
      cutOps: opts.cutOps ?? ['crosscut'],
      ...opts,
    });
  }

  addItem(input: Omit<LocalItemReq, 'id'> & { id?: string }): string {
    const id = input.id ?? this.uid('i');
    this.items.push({ ...input, id });
    return id;
  }

  addModel(model: Model): void {
    this.models.push(model);
  }

  addStep(step: Omit<BuildStep, 'id'> & { id?: string }): string {
    const id = step.id ?? this.uid('step');
    this.steps.push({ ...step, id });
    return id;
  }

  addMotion(motion: Omit<LocalMotion, 'id'> & { id?: string }): string {
    const id = motion.id ?? this.uid('m');
    this.motions.push({ ...motion, id });
    return id;
  }

  check(code: string, severity: BuildResult['checks'][number]['severity'], category: BuildResult['checks'][number]['category'], title: string, message: string, data?: Record<string, string | number | boolean | null>): void {
    this.checks.push({ code, severity, category, title, message, data });
  }

  result(): BuildResult {
    return {
      solids: this.solids,
      motions: this.motions,
      parts: this.parts,
      items: this.items,
      models: this.models,
      steps: this.steps,
      checks: this.checks,
    };
  }
}

/**
 * Default cut classification for a rectangular sheet part against its nominal factory sheet.
 * Actual panel sizes (e.g. OSB 47-7/8 x 95-7/8) are supplied by the stock spec when relevant.
 */
export function defaultSheetOps(width: number, length: number, material: SheetMaterial, thickness: number): CutClass[] {
  const spec = sheetSpec(material, thickness);
  const fullW = material === 'osb' ? spec.actualWidth : spec.nominalWidth;
  const fullL = material === 'osb' ? spec.actualLength : spec.nominalLength;
  const eps = 1e-3;
  // A factory sheet may be used in either orientation. Intact means the two sorted
  // dimensions equal the sorted factory dimensions.
  const pieceSorted = [Math.min(width, length), Math.max(width, length)];
  const sheetSorted = [Math.min(fullW, fullL), Math.max(fullW, fullL)];
  if (Math.abs(pieceSorted[0] - sheetSorted[0]) <= eps && Math.abs(pieceSorted[1] - sheetSorted[1]) <= eps) return ['none'];
  // A single crosscut keeps the sheet's full width (48 or 47.875 actual) and trims length only.
  const crosscutOnly =
    (Math.abs(width - fullW) <= eps && length <= fullL + eps) ||
    (Math.abs(length - fullW) <= eps && width <= fullL + eps);
  if (crosscutOnly) return ['crosscut'];
  return ['crosscut', 'rip'];
}

export function classWrap(width: number, length: number, material: SheetMaterial, thickness: number): 'full' | 'crosscut' | 'rip' | 'too-big' {
  const ops = defaultSheetOps(width, length, material, thickness);
  if (ops.includes('none')) return 'full';
  if (ops.includes('rip')) return 'rip';
  if (ops.includes('crosscut')) return 'crosscut';
  return 'too-big';
}

export function doorSweepEnvelope(args: {
  hingeX: number;
  dir: 1 | -1;
  width: number;
  depthThickness?: number;
  y0: number;
  y1: number;
  hingeZ: number;
  angleDeg?: number;
  margin?: number;
}): LocalBox {
  const { hingeX, dir, width, y0, y1, hingeZ, angleDeg = 100, margin = 0.5 } = args;
  const t = args.depthThickness ?? 0.75;
  const a = (angleDeg * Math.PI) / 180;
  const tipOpenX = hingeX + dir * width * Math.cos(a);
  const xs = [hingeX, hingeX + dir * width, tipOpenX];
  const xMin = Math.min(...xs) - margin - (dir < 0 ? t : 0);
  const xMax = Math.max(...xs) + margin + (dir > 0 ? t : 0);
  const zMin = hingeZ - width - margin;
  const zMax = hingeZ + t; // closed panel sits behind hinge plane
  return {
    center: [(xMin + xMax) / 2, (y0 + y1) / 2, (zMin + zMax) / 2],
    size: [xMax - xMin, y1 - y0 + 2 * margin * 0.25, zMax - zMin],
  };
}

export function expandBox(box: LocalBox, margin: number): LocalBox {
  return {
    center: [...box.center] as Vec3,
    size: [box.size[0] + 2 * margin, box.size[1] + 2 * margin, box.size[2] + 2 * margin],
  };
}

export function boxFromExtents(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): LocalBox {
  return {
    center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    size: [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)],
  };
}

export function boxOverlaps2D(a: { x: number; z: number; w: number; d: number }, b: { x: number; z: number; w: number; d: number }): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;
}

export function addAccessZone(b: Builder, id: string, name: string, description: string, x0: number, x1: number, y0: number, y1: number, zFront: number, depth: number): void {
  b.addMotion({
    id,
    kind: 'access',
    name,
    description,
    envelopes: [boxFromExtents(x0, x1, y0, y1, zFront - depth, zFront)],
  });
}

export interface BayInsertOptions {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  zFront: number;
  zBack: number;
  type: 'D' | 'C' | 'B' | 'T';
  label: string;
  bayIndex: number;
  caseMaterial: SheetMaterial;
  frontMaterial: SheetMaterial;
  thickness: number;
  frontThickness: number;
  drawerCount: number;
  doorCount: 1 | 2;
  hingeSide: 'left' | 'right';
  shelfCount: number;
  binsPerBay: number;
  doorOpenAngle: number;
  binItemKey: string;
  binDims: { width: number; depth: number; height: number; weightLb: number };
  forceSlideLength?: number;
  tote?: { cols: number; rows: number; width: number; depth: number; height: number; handleAllowance: number };
}

export interface BayInsertResult {
  firstStepId?: string;
  motionIds: string[];
  partIds: string[];
  doorCount: number;
  drawerCount: number;
  binCount: number;
  shelfCount: number;
  toteCount?: number;
}

/**
 * Shared modular storage insert builder used by the workbench and cabinetry.
 * It is the core of the general component architecture: one carcase/bay primitive
 * yields cutting parts, solids, motion clearance envelopes, hardware and load models.
 */
export function addBayInsert(b: Builder, o: BayInsertOptions): BayInsertResult {
  const t = o.thickness;
  const backT = 0.25;
  const gap = 0.125;
  const p = (s: string) => `bay${o.bayIndex}-${s}`;
  const out: BayInsertResult = { motionIds: [], partIds: [], doorCount: 0, drawerCount: 0, binCount: 0, shelfCount: 0 };
  const x0 = o.x0;
  const x1 = o.x1;
  const y0 = o.y0;
  const y1 = o.y1;
  const zF = o.zFront;
  const zB = o.zBack;
  if (x1 - x0 < 6 || y1 - y0 < 6 || zB - zF < 6) {
    b.check('bay.too-small', 'warning', 'geometry', `${o.label} skipped`, `${o.label} is too small to build (${(x1 - x0).toFixed(1)} x ${(y1 - y0).toFixed(1)} in). Widen the bay or reduce bay count.`);
    return out;
  }
  const ix0 = x0 + t;
  const ix1 = x1 - t;
  const iy0 = y0 + t;
  const iy1 = y1 - t;
  const izB = zB - backT;
  const wi = ix1 - ix0;
  const hi = iy1 - iy0;
  const id = zB - backT - zF;

  const sideDepth = izB - zF;
  const sidePart = b.sheetPart(`${o.label} carcase side`, o.caseMaterial, t, sideDepth, y1 - y0, 2, {
    id: p('carcase-side'),
    installStepId: p('carcase'),
  });
  const topBottomPart = b.sheetPart(`${o.label} carcase top/bottom`, o.caseMaterial, t, wi, sideDepth, 2, {
    id: p('carcase-top-bottom'),
    installStepId: p('carcase'),
  });
  const backPart = b.sheetPart(`${o.label} back panel`, 'plywood', backT, x1 - x0, y1 - y0, 1, {
    id: p('back'),
    installStepId: p('back'),
  });
  out.partIds.push(sidePart, topBottomPart, backPart);

  // Solid carcase
  b.addSolid({
    id: p('s-side-l'),
    name: `${o.label} left side`,
    role: 'structure',
    center: [x0 + t / 2, (y0 + y1) / 2, (zF + izB) / 2],
    size: [t, y1 - y0, sideDepth],
    materialId: o.caseMaterial,
    partIds: [sidePart],
  });
  b.addSolid({
    id: p('s-side-r'),
    name: `${o.label} right side`,
    role: 'structure',
    center: [x1 - t / 2, (y0 + y1) / 2, (zF + izB) / 2],
    size: [t, y1 - y0, sideDepth],
    materialId: o.caseMaterial,
    partIds: [sidePart],
  });
  b.addSolid({
    id: p('s-bottom'),
    name: `${o.label} bottom`,
    role: 'structure',
    center: [(ix0 + ix1) / 2, y0 + t / 2, (zF + izB) / 2],
    size: [wi, t, sideDepth],
    materialId: o.caseMaterial,
    partIds: [topBottomPart],
  });
  b.addSolid({
    id: p('s-top'),
    name: `${o.label} top`,
    role: 'structure',
    center: [(ix0 + ix1) / 2, y1 - t / 2, (zF + izB) / 2],
    size: [wi, t, sideDepth],
    materialId: o.caseMaterial,
    partIds: [topBottomPart],
  });
  b.addSolid({
    id: p('s-back'),
    name: `${o.label} back`,
    role: 'back',
    center: [(x0 + x1) / 2, (y0 + y1) / 2, zB - backT / 2],
    size: [x1 - x0, y1 - y0, backT],
    materialId: 'plywood',
    partIds: [backPart],
  });

  const carcaseStep = b.addStep({
    id: p('carcase'),
    title: `Assemble ${o.label} carcase`,
    instruction: `Cut the sides, top, bottom and 1/4 in back. Screw and glue the carcase square; check diagonals before attaching the back.`,
    tools: ['circular-saw', 'drill-driver', 'square', 'clamps'],
    hardware: ['pocket-hole-screws-100', 'wood-glue-16oz'],
    partIds: [sidePart, topBottomPart],
    checkMeasurement: `Outside width ${(x1 - x0).toFixed(3)} in, height ${(y1 - y0).toFixed(3)} in; diagonals equal within 1/16 in.`,
  });
  b.addStep({
    id: p('back'),
    title: `Attach back to ${o.label}`,
    instruction: `Square the carcase, then fasten the 1/4 in back panel. Confirm the back is flush and does not intrude into drawer or shelf clearances.`,
    tools: ['drill-driver', 'square'],
    hardware: ['pocket-hole-screws-100'],
    partIds: [backPart],
    dependsOn: [carcaseStep],
    checkMeasurement: 'Carcase remains square; back flush with rear edges.',
  });
  out.firstStepId = carcaseStep;

  const frontZ0 = zF - o.frontThickness;
  const frontZ1 = zF;

  if (o.type === 'D') {
    const n = Math.max(1, o.drawerCount);
    const frontH = (hi - gap * (n + 1)) / n;
    const frontW = wi - gap * 2;
    if (frontH < 2.6) {
      b.check('bay.drawer-too-short', 'warning', 'geometry', `${o.label} drawers too shallow`, `${o.label} requested ${n} drawers in ${hi.toFixed(1)} in of opening; reduce drawers per bank.`);
    }
    const slideLen = o.forceSlideLength ?? (() => {
      let chosen = 10;
      for (const l of [10, 12, 14, 16, 18, 20, 22]) if (l <= id - 0.5 + 1e-6) chosen = l;
      return chosen;
    })();
    if (slideLen > id + 0.01) {
      b.check('bay.slide-too-long', 'warning', 'geometry', `${o.label} slide depth exceeds bay`, `The shortest catalog slide (${slideLen} in) is deeper than the ${id.toFixed(2)} in interior bay depth. Increase cabinet depth.`);
    }
    const slide = `drawer-slide-${slideLen}`;
    const boxDepth = Math.max(4, Math.min(slideLen - 0.5, id - 0.25));
    const boxH = Math.max(2.5, Math.min(frontH - 1.9, 7.5));
    const boxOuterW = Math.max(4, wi - 1.25);
    const boxT = 0.5;
    const frontPart = b.sheetPart(`${o.label} drawer front`, o.frontMaterial, o.frontThickness, frontW, frontH, n, {
      id: p('drawer-front'),
      grain: 'length',
      installStepId: p('drawer-fronts'),
    });
    const boxSidePart = b.sheetPart(`${o.label} drawer box side`, 'plywood', 0.5, boxDepth, boxH, 2 * n, {
      id: p('drawer-side'),
      installStepId: p('drawers'),
    });
    const boxEndPart = b.sheetPart(`${o.label} drawer box front/back`, 'plywood', 0.5, boxOuterW - 2 * boxT, boxH, 2 * n, {
      id: p('drawer-end'),
      installStepId: p('drawers'),
    });
    // Drawer bottom matches the modelled solid exactly: it fits between the two 1/2 in box sides
    // (width = boxOuterW - 2 x boxT) and runs to 0.25 in of the box back (length = boxDepth - 0.25).
    const boxBottomPart = b.sheetPart(`${o.label} drawer bottom`, 'plywood', 0.25, boxOuterW - 2 * boxT, boxDepth - 0.25, n, {
      id: p('drawer-bottom'),
      installStepId: p('drawers'),
    });
    out.partIds.push(frontPart, boxSidePart, boxEndPart, boxBottomPart);
    b.addItem({ itemKey: slide, qty: n, description: `${slideLen} in drawer slide pair for ${o.label}`, moduleId: o.label });
    b.addItem({ itemKey: 'drawer-pull', qty: n, description: `Drawer pulls for ${o.label}`, moduleId: o.label });

    const travel = slideLen + 1.0;
    const drawerStep = b.addStep({
      id: p('drawers'),
      title: `Build and install ${n} drawer box${n > 1 ? 'es' : ''} — ${o.label}`,
      instruction: `Cut drawer sides, ends and 1/4 in bottoms from the cut list. Assemble boxes square, then mount the ${slideLen} in slide pairs level and parallel on both sides. Box depth is ${boxDepth.toFixed(2)} in; confirm slides are rated for the intended ${b.project.loads.drawerLoadLb} lb drawer load.`,
      tools: ['circular-saw', 'drill-driver', 'square', 'clamps'],
      hardware: [slide, 'wood-glue-16oz'],
      partIds: [boxSidePart, boxEndPart, boxBottomPart],
      dependsOn: [carcaseStep],
      checkMeasurement: `Slide pairs parallel within 1/16 in; drawer box square; slides fully extend ${slideLen} in.`,
    });
    const frontStep = b.addStep({
      id: p('drawer-fronts'),
      title: `Fit drawer fronts — ${o.label}`,
      instruction: `Attach the ${o.frontMaterial} fronts with 1/8 in reveals. Check each drawer opens fully without rubbing; adjust slides before final tightening.`,
      tools: ['drill-driver', 'square', 'tape-measure'],
      hardware: ['drawer-pull', 'pocket-hole-screws-100'],
      partIds: [frontPart],
      dependsOn: [drawerStep],
      checkMeasurement: 'Even 1/8 in reveals; drawer front moves ${frontW.toFixed(2)} x ${frontH.toFixed(2)} in opening.',
    });
    for (let k = 0; k < n; k++) {
      const yb = iy0 + gap + k * (frontH + gap);
      const yc = yb + frontH / 2;
      const xc = (ix0 + ix1) / 2;
      const sid = p(`s-drawer-${k}`);
      b.addSolid({
        id: sid,
        name: `${o.label} drawer ${k + 1} front`,
        role: 'drawer',
        center: [xc, yc, (frontZ0 + frontZ1) / 2],
        size: [frontW, frontH, o.frontThickness],
        materialId: o.frontMaterial,
        partIds: [frontPart],
      });
      const boxY0 = yb + 0.55;
      const boxZ0 = zF;
      const boxZ1 = Math.min(zF + boxDepth, izB);
      b.addSolid({
        id: p(`s-drawer-${k}-bottom`),
        name: `${o.label} drawer ${k + 1} bottom`,
        role: 'drawer',
        center: [xc, boxY0 + 0.125, (boxZ0 + boxZ1) / 2],
        size: [boxOuterW - 2 * boxT, 0.25, boxDepth - 0.25],
        materialId: 'plywood',
        partIds: [boxBottomPart],
      });
      b.addSolid({
        id: p(`s-drawer-${k}-left`),
        name: `${o.label} drawer ${k + 1} side L`,
        role: 'drawer',
        center: [xc - boxOuterW / 2 + boxT / 2, boxY0 + boxH / 2, (boxZ0 + boxZ1) / 2],
        size: [boxT, boxH, boxDepth],
        materialId: 'plywood',
        partIds: [boxSidePart],
      });
      b.addSolid({
        id: p(`s-drawer-${k}-right`),
        name: `${o.label} drawer ${k + 1} side R`,
        role: 'drawer',
        center: [xc + boxOuterW / 2 - boxT / 2, boxY0 + boxH / 2, (boxZ0 + boxZ1) / 2],
        size: [boxT, boxH, boxDepth],
        materialId: 'plywood',
        partIds: [boxSidePart],
      });
      const frontVisualLen = Math.min(0.35, slideLen * 0.05);
      b.addSolid({
        id: p(`s-drawer-${k}-pull`),
        name: `${o.label} drawer ${k + 1} pull`,
        role: 'decor',
        center: [xc, yc + frontH * 0.18, frontZ0 - 0.2],
        size: [Math.min(5, frontW * 0.35), 0.6, 0.4],
        color: '#3d424a',
        weightLb: 0.3,
        partIds: [frontPart],
      });
      void frontVisualLen;
      b.addMotion({
        id: p(`m-drawer-${k}`),
        kind: 'drawer',
        name: `Drawer ${k + 1}`,
        description: `Full-extension slide pull-out, ${slideLen} in slide + 1 in handle clearance`,
        travelIn: travel,
        envelopes: [boxFromExtents(ix0 + gap - 0.25, ix1 - gap + 0.25, yb - 0.2, yb + frontH + 0.2, zF - travel, zF + 0.1)],
        movingSolidIds: [sid, p(`s-drawer-${k}-bottom`), p(`s-drawer-${k}-left`), p(`s-drawer-${k}-right`), p(`s-drawer-${k}-pull`)],
        directionLocal: [0, 0, -1], poseKind: 'translate', maxTravelIn: slideLen,
        fidelity: 'Straight linear drawer + front + pull translation with generic full-extension travel; slide hardware parts are not separately animated. Verify actual slide travel/stop and mounting per product instructions.',
      });
      out.motionIds.push(p(`m-drawer-${k}`));
    }
    out.drawerCount = n;
    b.addModel({
      kind: 'drawer-slides',
      id: p('drawers-model'),
      name: `${o.label} drawer slides`,
      slideKey: slide,
      count: n,
      loadLb: b.project.loads.drawerLoadLb,
      safetyFactor: 1.25,
    });
  }

  if (o.type === 'C') {
    const n = o.doorCount === 2 ? 2 : 1;
    const doorW = (wi - gap * (n + 1)) / n;
    const doorH = hi - gap * 2;
    const doorPart = b.sheetPart(`${o.label} door`, o.frontMaterial, o.frontThickness, doorW, doorH, n, {
      id: p('door'),
      grain: 'length',
      installStepId: p('doors'),
    });
    out.partIds.push(doorPart);
    b.addItem({ itemKey: 'cabinet-hinge-pair', qty: n, description: `Overlay hinge pair for ${o.label}`, moduleId: o.label });
    b.addItem({ itemKey: 'drawer-pull', qty: n, description: `Door pull for ${o.label}`, moduleId: o.label });
    out.doorCount = n;

    const maxShelves = Math.max(0, Math.floor((hi - 2.5) / 4.0));
    const nShelves = Math.min(Math.max(0, o.shelfCount), maxShelves);
    if (o.shelfCount > maxShelves) {
      b.check('bay.shelves-truncated', 'info', 'geometry', `${o.label} shelves limited`, `${o.label} opening is ${hi.toFixed(1)} in high; ${o.shelfCount} shelves requested, ${maxShelves} fitted to keep usable spacing.`);
    }
    const shelfD = Math.max(4, id - 0.75);
    const shelfW = wi - 0.125;
    let shelfPart: string | undefined;
    if (nShelves > 0) {
      shelfPart = b.sheetPart(`${o.label} adjustable shelf`, o.caseMaterial, t, shelfW, shelfD, nShelves, {
        id: p('shelf'),
        installStepId: p('shelves'),
      });
      out.partIds.push(shelfPart);
      b.addItem({ itemKey: 'shelf-pins-4pk', qty: nShelves, description: `Shelf pins (4-pack) for ${o.label}`, moduleId: o.label });
    }
    for (let k = 0; k < n; k++) {
      const isLeftDoor = n === 2 ? k === 0 : o.hingeSide === 'left';
      const dx0 = ix0 + gap + k * (doorW + gap);
      const dx1 = dx0 + doorW;
      const xc = (dx0 + dx1) / 2;
      const yc = iy0 + gap + doorH / 2;
      b.addSolid({
        id: p(`s-door-${k}`),
        name: `${o.label} door ${k + 1}`,
        role: 'door',
        center: [xc, yc, (frontZ0 + frontZ1) / 2],
        size: [doorW, doorH, o.frontThickness],
        materialId: o.frontMaterial,
        partIds: [doorPart],
      });
      // pull near free edge
      const pullX = isLeftDoor ? dx1 - Math.min(2.5, doorW * 0.18) : dx0 + Math.min(2.5, doorW * 0.18);
      b.addSolid({
        id: p(`s-door-${k}-pull`),
        name: `${o.label} door ${k + 1} pull`,
        role: 'decor',
        center: [pullX, yc, frontZ0 - 0.22],
        size: [0.6, Math.min(5, doorH * 0.3), 0.45],
        color: '#3d424a',
        weightLb: 0.3,
        partIds: [doorPart],
      });
      const angle = o.doorOpenAngle;
      const hingeX = isLeftDoor ? dx0 : dx1;
      const dir: 1 | -1 = isLeftDoor ? 1 : -1;
      b.addMotion({
        id: p(`m-door-${k}`),
        kind: 'door',
        name: `Door ${k + 1} swing`,
        description: `Hinged ${isLeftDoor ? 'left' : 'right'}, opens ${angle} deg outward`,
        angleDeg: angle,
        travelIn: doorW,
        envelopes: [doorSweepEnvelope({ hingeX, dir, width: doorW, depthThickness: o.frontThickness, y0: iy0 + gap, y1: iy0 + gap + doorH, hingeZ: zF, angleDeg: angle, margin: 0.75 })],
        movingSolidIds: [p(`s-door-${k}`), p(`s-door-${k}-pull`)],
        pivotLocal: [hingeX, iy0 + gap, frontZ0], hingeSign: isLeftDoor ? 1 : -1, maxAngleDeg: angle, poseKind: 'rotateY',
        fidelity: 'Illustrative fixed-pivot door rotation (door slab + pull). Concealed hinge linkage, cup/plate geometry and manufacturer-specific motion are NOT verified by this model; use a physical mockup before drilling expensive panels.',
      });
      out.motionIds.push(p(`m-door-${k}`));
    }
    for (let k = 0; k < nShelves; k++) {
      const yCenter = iy0 + ((k + 1) * hi) / (nShelves + 1);
      const zStart = izB - 0.25 - shelfD;
      b.addSolid({
        id: p(`s-shelf-${k}`),
        name: `${o.label} shelf ${k + 1}`,
        role: 'shelf',
        center: [(ix0 + ix1) / 2, yCenter, zStart + shelfD / 2],
        size: [shelfW, t, shelfD],
        materialId: o.caseMaterial,
        partIds: shelfPart ? [shelfPart] : [],
      });
      b.addModel({
        kind: 'shelf',
        id: p(`shelf-model-${k}`),
        name: `${o.label} shelf ${k + 1}`,
        spanIn: wi,
        depthIn: shelfD,
        thicknessIn: t,
        material: o.caseMaterial === 'mdf' || o.caseMaterial === 'melamine' ? 'mdf' : 'plywood',
        loadLb: b.project.loads.shelfLoadLb,
        limitDivisor: 200,
      });
    }
    out.shelfCount = nShelves;

    const shelfStep = nShelves > 0
      ? b.addStep({
          id: p('shelves'),
          title: `Install adjustable shelves — ${o.label}`,
          instruction: `Drill shelf-pin rows (typically 32 mm / 1-1/4 in spacing) and fit ${nShelves} shelf${nShelves > 1 ? 'ves' : ''}. Confirm shelf depth clears the doors when closed.`,
          tools: ['drill-driver', 'tape-measure', 'square'],
          hardware: ['shelf-pins-4pk'],
          partIds: shelfPart ? [shelfPart] : [],
          dependsOn: [carcaseStep],
          checkMeasurement: `Shelf width ${(wi - 0.125).toFixed(3)} in in a ${wi.toFixed(3)} in opening; check shelf deflection under ${b.project.loads.shelfLoadLb} lb.`,
        })
      : undefined;
    const doorStep = b.addStep({
      id: p('doors'),
      title: `Hang doors — ${o.label}`,
      instruction: `Mount overlay hinges on the ${isLeftDoorConfigured(o) ? 'left/right as listed' : 'chosen side'} edges. Set 1/8 in reveals and check the ${angleText(o.doorOpenAngle)} swing clears nearby objects and walls. Fit pulls after final alignment.`,
      tools: ['drill-driver', 'square', 'tape-measure'],
      hardware: ['cabinet-hinge-pair', 'drawer-pull'],
      partIds: [doorPart],
      dependsOn: shelfStep ? [shelfStep] : [carcaseStep],
      checkMeasurement: `Door size ${doorW.toFixed(3)} x ${doorH.toFixed(3)} in; 1/8 in reveal; swing envelope clear.`,
    });
    void doorStep;
  }

  if (o.type === 'B') {
    const n = Math.max(1, o.binsPerBay);
    const levelH = hi / n;
    const shelfD = Math.max(4, id - 0.75);
    const shelfW = wi - 0.125;
    const binW = Math.max(3, Math.min(wi - 2.0, o.binDims.width));
    const binD = Math.max(3, Math.min(id - 2.0, o.binDims.depth));
    const binH = Math.max(2.5, Math.min(levelH - 1.25, o.binDims.height));
    const supportCount = Math.max(0, n - 1);
    let shelfPart: string | undefined;
    if (supportCount > 0) {
      shelfPart = b.sheetPart(`${o.label} bin support shelf`, o.caseMaterial, t, shelfW, shelfD, supportCount, {
        id: p('bin-support-shelf'),
        installStepId: p('bin-shelves'),
      });
      out.partIds.push(shelfPart);
      b.addItem({ itemKey: 'shelf-pins-4pk', qty: supportCount * 2, description: `Shelf pins (4-pack) for ${o.label} bin shelves`, moduleId: o.label });
    }
    b.addItem({ itemKey: o.binItemKey, qty: n, description: `Removable bin for ${o.label}`, moduleId: o.label });
    const travel = binD + 1.0;
    for (let k = 0; k < n; k++) {
      const levelBottom = iy0 + k * levelH;
      if (k > 0) {
        const yc = levelBottom - t / 2;
        b.addSolid({
          id: p(`s-bin-shelf-${k}`),
          name: `${o.label} bin shelf ${k}`,
          role: 'shelf',
          center: [(ix0 + ix1) / 2, yc, izB - 0.25 - shelfD / 2],
          size: [shelfW, t, shelfD],
          materialId: o.caseMaterial,
          partIds: shelfPart ? [shelfPart] : [],
        });
        b.addModel({
          kind: 'shelf',
          id: p(`bin-shelf-model-${k}`),
          name: `${o.label} bin shelf ${k + 1}`,
          spanIn: wi,
          depthIn: shelfD,
          thicknessIn: t,
          material: o.caseMaterial === 'mdf' || o.caseMaterial === 'melamine' ? 'mdf' : 'plywood',
          loadLb: b.project.loads.shelfLoadLb,
          limitDivisor: 200,
        });
      }
      const binFrontZ = zF - 0.35;
      const binCenterZ = binFrontZ + binD / 2;
      const binBottomY = k === 0 ? iy0 + 0.05 : levelBottom;
      const binCenterY = binBottomY + binH / 2 + 0.05;
      b.addSolid({
        id: p(`s-bin-${k}`),
        name: `${o.label} removable bin ${k + 1}`,
        role: 'bin',
        center: [(ix0 + ix1) / 2, binCenterY, binCenterZ],
        size: [binW, binH, binD],
        materialId: undefined,
        color: '#4f86c6',
        opacity: 0.86,
        weightLb: o.binDims.weightLb,
        partIds: [],
      });
      const travel = binD + 1.0;
      b.addMotion({
        id: p(`m-bin-${k}`),
        kind: 'container',
        name: `Removable bin ${k + 1}`,
        description: `Slide-out removable storage bin, ${binD.toFixed(2)} in deep + 1 in finger clearance`,
        travelIn: travel,
        envelopes: [boxFromExtents(ix0 + 0.1, ix1 - 0.1, levelBottom + 0.05, levelBottom + levelH - 0.05, binFrontZ - travel, binFrontZ + 0.25)],
        movingSolidIds: [p(`s-bin-${k}`)], directionLocal: [0, 0, -1], poseKind: 'translate', maxTravelIn: travel,
        fidelity: 'Straight pull-out of the purchased bin box (bin simplified as a box; finger undercut and withdrawal clearance are verified at the listed travel only).',
      });
      out.motionIds.push(p(`m-bin-${k}`));
    }
    out.binCount = n;
    const binStep = b.addStep({
      id: p('bin-shelves'),
      title: `Install bin supports — ${o.label}`,
      instruction: supportCount > 0
        ? `Fit ${supportCount} support shelf${supportCount > 1 ? 'ves' : ''} on pins or cleats at the spacing shown. Confirm each shelf is level before loading bins.`
        : `No intermediate bin shelves are required; the bottom panel supports the bin.`,
      tools: ['drill-driver', 'level', 'tape-measure'],
      hardware: supportCount > 0 ? ['shelf-pins-4pk'] : [],
      partIds: shelfPart ? [shelfPart] : [],
      dependsOn: [carcaseStep],
      checkMeasurement: `Clear level height ${levelH.toFixed(2)} in; bin front clears carcase by 0.35 in.`,
    });
    b.addStep({
      id: p('bins'),
      title: `Load removable bins — ${o.label}`,
      instruction: `Place the ${n} purchased removable bin${n > 1 ? 's' : ''} in the bay. Confirm each bin pulls straight out ${travel.toFixed(1)} in without hitting the bay above or nearby objects.`,
      tools: ['tape-measure'],
      hardware: [o.binItemKey],
      partIds: [],
      dependsOn: [binStep],
      checkMeasurement: `Bin centerline aligns with bay; full pull-out clearance ${travel.toFixed(1)} in.`,
    });
  }

  if (o.type === 'T' && o.tote) {
    const cfg = o.tote;
    const cols = Math.max(1, cfg.cols);
    const rows = Math.max(1, cfg.rows);
    const tw = cfg.width;
    const td = cfg.depth;
    const th = cfg.height;
    const gapX = 0.75;
    const marginX = 0.5;
    const grip = Math.max(1, cfg.handleAllowance);
    const reqW = cols * tw + (cols - 1) * gapX + 2 * marginX;
    const reqH = 0.25 + rows * th + (rows - 1) * t + 0.25;
    const reqD = td + 0.5;
    const fits = wi + 0.01 >= reqW && hi + 0.01 >= reqH && id + 0.01 >= reqD;
    if (!fits) {
      const shortfallParts: string[] = [];
      if (wi + 0.01 < reqW) shortfallParts.push(`width ${wi.toFixed(3)} < required ${reqW.toFixed(3)} in`);
      if (hi + 0.01 < reqH) shortfallParts.push(`clear height ${hi.toFixed(3)} < required ${reqH.toFixed(3)} in (${rows} rows x ${th} in + ${(rows - 1)} shelf(s) x ${t} in + 0.5 in top/bottom clearance)`);
      if (id + 0.01 < reqD) shortfallParts.push(`interior depth ${id.toFixed(3)} < required ${reqD.toFixed(3)} in`);
      b.check(
        'bay.tote-fit',
        'error',
        'geometry',
        `${o.label}: ${cols * rows} lidded totes do not fit`,
        `${o.label} cannot hold ${cols} across x ${rows} high totes of ${tw} x ${td} x ${th} in with ${grip} in hand-grip clearance. Available interior ${wi.toFixed(3)} W x ${hi.toFixed(3)} H x ${id.toFixed(3)} D in; shortfalls: ${shortfallParts.join('; ')}. Totes are not shrunk. Remedies: raise the work surface (or remove the lower shelf / reallocate a row), put totes in an adjacent module, or change the tote count/size explicitly.`,
        { cols, rows, toteWidthIn: tw, toteDepthIn: td, toteHeightIn: th, requiredWidthIn: +reqW.toFixed(3), requiredHeightIn: +reqH.toFixed(3), requiredDepthIn: +reqD.toFixed(3), availableWidthIn: +wi.toFixed(3), availableHeightIn: +hi.toFixed(3), availableDepthIn: +id.toFixed(3), handleAllowanceIn: grip },
      );
      return out;
    }
    const shelfD = Math.max(4, Math.min(id - 0.75, td + 0.25));
    const supportCount = rows - 1;
    let shelfPart: string | undefined;
    if (supportCount > 0) {
      shelfPart = b.sheetPart(`${o.label} tote shelf`, o.caseMaterial, t, wi - 0.125, shelfD, supportCount, {
        id: p('tote-shelf'),
        installStepId: p('tote-shelves'),
      });
      out.partIds.push(shelfPart);
      for (let r = 1; r <= supportCount; r++) {
        const yBottom = iy0 + 0.25 + r * th + (r - 1) * t;
        b.addSolid({
          id: p(`s-tote-shelf-${r}`),
          name: `${o.label} tote shelf ${r}`,
          role: 'shelf',
          center: [(ix0 + ix1) / 2, yBottom + t / 2, izB - 0.25 - shelfD / 2],
          size: [wi - 0.125, t, shelfD],
          materialId: o.caseMaterial,
          partIds: [shelfPart],
        });
        b.addModel({
          kind: 'shelf',
          id: p(`tote-shelf-model-${r}`),
          name: `${o.label} tote shelf ${r}`,
          spanIn: wi,
          depthIn: shelfD,
          thicknessIn: t,
          material: o.caseMaterial === 'mdf' || o.caseMaterial === 'melamine' ? 'mdf' : 'plywood',
          loadLb: b.project.loads.shelfLoadLb,
          limitDivisor: 200,
        });
      }
    }
    const frontZ = zF + 0.25;
    let count = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = ix0 + marginX + tw / 2 + c * (tw + gapX);
        const yBottom = iy0 + 0.25 + r * (th + t);
        const cz = frontZ + td / 2;
        b.addSolid({
          id: p(`s-tote-${r}-${c}`),
          name: `${o.label} lidded tote R${r + 1}C${c + 1}`,
          role: 'bin',
          center: [cx, yBottom + th / 2, cz],
          size: [tw, th, td],
          color: r % 2 === 0 ? '#2f7f8f' : '#3a8fa0',
          opacity: 0.88,
          weightLb: 5,
          partIds: [],
        });
        const travel = td + grip;
        b.addMotion({
          id: p(`m-tote-${r}-${c}`),
          kind: 'container',
          name: `Tote R${r + 1}C${c + 1}`,
          description: `Removable lidded tote ${tw} x ${td} x ${th} in, straight pull-out ${td.toFixed(2)} in + ${grip.toFixed(1)} in hand-grip clearance`,
          travelIn: travel,
          envelopes: [boxFromExtents(cx - tw / 2 - 0.25, cx + tw / 2 + 0.25, yBottom - 0.1, yBottom + th + 0.1, frontZ - td - grip, frontZ + 0.25)],
          movingSolidIds: [p(`s-tote-${r}-${c}`)], directionLocal: [0, 0, -1], poseKind: 'translate', maxTravelIn: travel,
          fidelity: 'Straight box translation of the tote proxy (lid lips/handle undercut are in the outer envelope only); tilt-out or lifting out is NOT verified.',
        });
        count++;
      }
    }
    out.toteCount = count;
    b.check(
      'bay.tote-fit',
      'pass',
      'geometry',
      `${o.label}: ${count} lidded totes fit`,
      `${cols} across x ${rows} high totes (${tw} x ${td} x ${th} in incl. lid lips) fit in ${wi.toFixed(3)} W x ${hi.toFixed(3)} H x ${id.toFixed(3)} D in clear interior; each pulls straight out ${(td + grip).toFixed(1)} in (${td} in deep + ${grip} in hand-grip clearance).`,
      { count, cols, rows, availableHeightIn: +hi.toFixed(3), requiredHeightIn: +reqH.toFixed(3), headroomIn: +(hi - reqH).toFixed(3), handleAllowanceIn: grip },
    );
    if (supportCount > 0) {
      b.addStep({
        id: p('tote-shelves'),
        title: `Fit tote shelf supports — ${o.label}`,
        instruction: `Fit ${supportCount} shelf${supportCount > 1 ? 'ves' : ''} at the modeled heights. Tote row clear height is ${th.toFixed(2)} in; confirm every tote slides in and out without binding before loading contents.`,
        tools: ['drill-driver', 'level', 'tape-measure', 'square'],
        hardware: ['shelf-pins-4pk'],
        partIds: shelfPart ? [shelfPart] : [],
        dependsOn: [carcaseStep],
        checkMeasurement: `Clear opening per tote ${tw.toFixed(2)} x ${th.toFixed(2)} in; ${cols} columns spaced ${gapX} in apart; top clearance ${(hi - (0.25 + rows * th + (rows - 1) * t)).toFixed(3)} in.`,
      });
    }
    b.addStep({
      id: p('totes'),
      title: `Load lidded totes and check extraction — ${o.label}`,
      instruction: `Place six lidded totes while empty. Pull each tote straight out through its full travel (${td.toFixed(2)} in + ${grip.toFixed(1)} in) and confirm ${grip.toFixed(1)} in hand-grip clearance plus clearance for your knuckles at full extension. In the final location, check the entire pull-out envelope in the clearance view; if the parked car or a wall blocks it, use the other end, rotate the bench, or relocate the bay.`,
      tools: ['tape-measure', 'level'],
      hardware: [],
      partIds: [],
      dependsOn: [supportCount > 0 ? p('tote-shelves') : carcaseStep],
      checkMeasurement: `Every tote pulls out ${td.toFixed(2)} in + ${grip.toFixed(1)} in grip space; lid lips and handles clear shelf above; no tote is forced or shrunk.`,
      reviewPoint: true,
    });
  }

  return out;
}

function isLeftDoorConfigured(o: BayInsertOptions): boolean {
  return o.doorCount === 2 || o.hingeSide === 'left';
}
function angleText(a: number): string {
  return `${a} deg`;
}
