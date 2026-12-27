/**
 * Physical stock compatibility gate.
 *
 * Allocation may only use a board/sheet after compatibility is proved. Cheap stock that is a
 * different material, thickness/profile, length, grade, treatment, exposure or strength axis is
 * rejected with a reason. A larger cross-section is never silently ripped/planed: it is accepted
 * only when the part explicitly permits an achievable resaw and the kerf loss is accounted for.
 */
import type { SheetStockSpec, StockQualification } from './types';

const EPS = 0.005; // inches: distinguishes real thickness differences (e.g. 7/16 vs 15/32 = 0.03125 in)

export interface StockTransform {
  kind: 'resaw';
  tool: string;
  kerfIn: number;
  sourceSectionIn: { thickness: number; width: number };
  targetSectionIn: { thickness: number; width: number };
  widthLossIn: number;
  thicknessLossIn: number;
  note: string;
}

export interface ResawPermission {
  tool: string;
  kerfIn?: number;
  note?: string;
}

export interface CompatibilityResult {
  ok: boolean;
  reasons: string[];
  transform?: StockTransform;
}

export interface LinearLike extends StockQualification {
  material: string;
  thickness: number;
  width: number;
  length: number;
}

export interface SheetLike extends StockQualification {
  material: string;
  thickness: number;
  actualWidth?: number;
  actualLength?: number;
  nominalWidth?: number;
  nominalLength?: number;
}

function norm(v: string | undefined): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim().toLowerCase().replace(/\s+/g, ' ');
  return s === '' ? undefined : s;
}

function qualificationReasons(req: StockQualification, stock: StockQualification, label: string): string[] {
  const reasons: string[] = [];
  const props: Array<[keyof StockQualification, string]> = [
    ['grade', 'grade/rating'],
    ['treatment', 'treatment'],
    ['exposure', 'exposure/service'],
    ['species', 'species'],
    ['strengthAxis', 'strength axis'],
  ];
  for (const [key, name] of props) {
    const r = norm(req[key] as string | undefined);
    if (!r) continue; // no requirement stated by the part
    const s = norm(stock[key] as string | undefined);
    if (!s) {
      reasons.push(`${label} does not establish the required ${name} "${req[key]}"; unknown required properties block verified allocation`);
    } else if (s !== r) {
      reasons.push(`${label} ${name} "${stock[key]}" differs from required "${req[key]}"`);
    }
  }
  return reasons;
}

/** Compare a required linear stock spec with a candidate board (inventory stock or purchase bin). */
export function linearStockCompatibility(req: LinearLike, stock: LinearLike, permission?: ResawPermission): CompatibilityResult {
  const reasons: string[] = [];
  const label = `${stock.material} ${fmt(stock.thickness)} x ${fmt(stock.width)} x ${fmt(stock.length)} in`;
  if (norm(req.material) !== norm(stock.material)) {
    reasons.push(`material mismatch: required ${req.material}, candidate is ${stock.material}`);
  }
  const reqT = Math.min(req.thickness, req.width), reqW = Math.max(req.thickness, req.width);
  const stT = Math.min(stock.thickness, stock.width), stW = Math.max(stock.thickness, stock.width);
  let transform: StockTransform | undefined;
  if (stT < reqT - EPS || stW < reqW - EPS) {
    reasons.push(`cross-section ${fmt(stT)} x ${fmt(stW)} in is smaller than required ${fmt(reqT)} x ${fmt(reqW)} in`);
  } else if (Math.abs(stT - reqT) > EPS || Math.abs(stW - reqW) > EPS) {
    const kerf = Math.max(0, permission?.kerfIn ?? 0.125);
    const reducesT = stT > reqT + EPS;
    const reducesW = stW > reqW + EPS;
    const tool = norm(permission?.tool);
    const feasible = !!tool && (!reducesT || stT >= reqT + kerf + 0.25) && (!reducesW || stW >= reqW + kerf + 0.25);
    if (permission && feasible) {
      transform = {
        kind: 'resaw',
        tool: permission.tool,
        kerfIn: kerf,
        sourceSectionIn: { thickness: stT, width: stW },
        targetSectionIn: { thickness: reqT, width: reqW },
        widthLossIn: Math.max(0, stW - reqW),
        thicknessLossIn: Math.max(0, stT - reqT),
        note: permission.note ?? `Explicit resaw with ${permission.tool}; ${(reducesT ? 1 : 0) + (reducesW ? 1 : 0)} rip cut(s), kerf ${kerf} in; excess section becomes waste/remnant and is not silently reusable as full stock. Grade/treatment of the resawn face must be verified.`,
      };
    } else if (permission && !tool) {
      reasons.push(`larger cross-section ${fmt(stT)} x ${fmt(stW)} in requires an explicit resaw tool, but none was named`);
    } else if (permission) {
      reasons.push(`larger cross-section ${fmt(stT)} x ${fmt(stW)} in cannot be resawn to ${fmt(reqT)} x ${fmt(reqW)} in with ${kerf} in kerf per cut plus remaining material`);
    } else {
      reasons.push(`larger profile ${fmt(stT)} x ${fmt(stW)} in cannot silently replace ${fmt(reqT)} x ${fmt(reqW)} in; an explicit permitted resaw transformation (tool, kerf and remnant plan) is required and is not enabled for this part`);
    }
  }
  if (stock.length + EPS < req.length) {
    reasons.push(`length ${fmt(stock.length)} in is shorter than required ${fmt(req.length)} in`);
  }
  reasons.push(...qualificationReasons(req, stock, label));
  return { ok: reasons.length === 0, reasons, transform };
}

/** Compare a required sheet part with a candidate sheet stock bin (actual dimensions and thickness). */
export function sheetStockCompatibility(
  req: { material: string; thickness: number; width: number; length: number } & StockQualification,
  stock: SheetLike & { binWidth: number; binLength: number },
  canRotate: boolean,
): CompatibilityResult {
  const reasons: string[] = [];
  const label = `${stock.material} ${fmt(stock.thickness)} in sheet (${fmt(stock.binWidth)} x ${fmt(stock.binLength)} in usable)`;
  if (norm(req.material) !== norm(stock.material)) {
    reasons.push(`sheet material mismatch: required ${req.material}, candidate is ${stock.material}`);
  }
  if (Math.abs(stock.thickness - req.thickness) > EPS) {
    // Real dimensional mismatch (e.g. nominal 7/16 vs 15/32): do not hide under a loose tolerance.
    const any = stock as unknown as Record<string, unknown>;
    const actualThickness = typeof any.actualThickness === 'number' ? ` (supplied actual ${fmt(any.actualThickness)} in)` : '';
    reasons.push(`thickness ${fmt(stock.thickness)} in${actualThickness} differs from required ${fmt(req.thickness)} in`);
  }
  const fitsFlat = req.width <= stock.binWidth + EPS && req.length <= stock.binLength + EPS;
  const fitsRotated = canRotate && req.length <= stock.binWidth + EPS && req.width <= stock.binLength + EPS;
  if (!fitsFlat && !fitsRotated) {
    reasons.push(`part ${fmt(req.width)} x ${fmt(req.length)} in does not fit ${fmt(stock.binWidth)} x ${fmt(stock.binLength)} in stock${canRotate ? '' : ' with grain-locked orientation (rotation not allowed)'}`);
  }
  reasons.push(...qualificationReasons(req, stock, label));
  return { ok: reasons.length === 0, reasons };
}

/** Human-readable diagnosis of why candidate stock cannot supply a part (also used in reports). */
export function stockRejectionText(partLabel: string, reasons: string[]): string {
  return `${partLabel}: ${reasons.join('; ')}`;
}

/** Public helper for tests/report: parse a nominal trade section string like "2x4" or "4x4". */
export function parseNominalSection(nominal: string): { thickness: number; width: number } | null {
  const m = /^\s*(\d+)\s*x\s*(\d+)\s*$/i.exec(nominal);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return null;
  return { thickness: Math.min(a, b), width: Math.max(a, b) };
}

export function sheetSpecLike(s: SheetStockSpec): SheetLike {
  return { material: s.material, thickness: s.thickness, actualWidth: s.actualWidth, actualLength: s.actualLength, nominalWidth: s.nominalWidth, nominalLength: s.nominalLength };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}
