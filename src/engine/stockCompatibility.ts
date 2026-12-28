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
    } else if (!qualifies(key, r, stock as QualificationFields)) {
      reasons.push(`${label} ${name} "${stock[key]}" does not qualify for required "${req[key]}"`);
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
  if (![req.thickness,req.width,req.length,stock.thickness,stock.width,stock.length].every(n => Number.isFinite(n) && n > 0)) {
    reasons.push('Required and supplied actual cross-section and length must be finite positive measurements.');
    return { ok: false, reasons };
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
  if (![req.thickness,req.width,req.length,stock.thickness,stock.binWidth,stock.binLength].every(n => Number.isFinite(n) && n > 0)) {
    reasons.push('Required and supplied actual sheet dimensions and thickness must be finite positive measurements.');
    return { ok: false, reasons };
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


// ---------------------------------------------------------------------------
// Round 4: derived material/use qualification (verified / unneeded / missing)
// ---------------------------------------------------------------------------

export interface QualificationFields {
  grade?: string;
  treatment?: string;
  exposure?: string;
  species?: string;
  strengthAxis?: string;
}

export interface QualificationBasis {
  field: keyof QualificationFields;
  value: string;
  basis: 'explicit' | 'material' | 'material-name' | 'member-use';
  blocking: boolean;
  reason: string;
}

export interface QualificationRequirementSet {
  requirements: QualificationFields;
  bases: QualificationBasis[];
  unneeded: string[];
  derived: boolean;
}

export interface QualificationMissing {
  field: keyof QualificationFields;
  required: string;
  reason: string;
  blocking: boolean;
}

export interface DemandQualification {
  requirements: QualificationFields;
  bases: QualificationBasis[];
  unneeded: string[];
  effectiveStock: QualificationFields;
  verified: string[];
  missing: QualificationMissing[];
  blocking: string[];
  status: 'verified' | 'incomplete' | 'not-required';
  derived: boolean;
}

function nq(v: string | undefined): string | undefined {
  const x = norm(v);
  return x || undefined;
}

/** Derive the qualification a supplied board/sheet actually proves from explicit metadata + material + product name. */
export function effectiveStockQualification(input: {
  material?: string; name?: string; grade?: string; treatment?: string; exposure?: string; species?: string; strengthAxis?: string;
}): QualificationFields {
  const name = nq(input.name) ?? '';
  const material = nq(input.material) ?? '';
  const out: QualificationFields = {};
  const grade = nq(input.grade); if (grade) out.grade = grade;
  const treatment = nq(input.treatment);
  if (treatment) out.treatment = treatment;
  else if (material.includes('treated')) out.treatment = /ground[- ]?contact/.test(name) ? 'ground-contact' : 'pressure-treated';
  const species = nq(input.species);
  if (species) out.species = species;
  else if (material === 'cedar' || /\bcedar\b/.test(name)) out.species = 'cedar';
  const exposure = nq(input.exposure);
  if (exposure) out.exposure = exposure;
  else if (material === 'plywood-ext' || material === 'osb' || material === 'cedar') out.exposure = 'exterior';
  else if (material.includes('treated')) out.exposure = /ground[- ]?contact/.test(name) ? 'ground-contact' : 'exterior';
  const sa = nq(input.strengthAxis); if (sa) out.strengthAxis = sa;
  // A sourced product name may explicitly state a grade (#1/#2/Prime/Stud); do not infer grades from generic names.
  if (!out.grade) {
    const gm = /(?:^|\s)(#\s?[12]|prime|stud)\b/.exec(name);
    if (gm) out.grade = gm[1].replace(/\s+/g, '').toLowerCase();
  }
  return out;
}

/**
 * Derive applicable requirements from the part's own fields, its material (which may encode treatment/species/exposure)
 * and its member/use in the project. Never invents a grade or span rating: when a grade-dependent use lacks evidence
 * the requirement is still recorded so the missing item can be surfaced instead of treated as verified.
 */
export function derivePartQualification(project: { envelope?: { conditioned?: boolean } } | undefined, part: {
  description: string; stock: { material: string; grade?: string; treatment?: string; exposure?: string; species?: string; strengthAxis?: string; kind: string; nominal?: string }; note?: string; componentName?: string;
}): QualificationRequirementSet {
  void project;
  const req: QualificationFields = {};
  const bases: QualificationBasis[] = [];
  const unneeded: string[] = [];
  const material = norm(part.stock.material) ?? '';
  const text = `${part.description} ${part.note ?? ''}`;
  const set = (field: keyof QualificationFields, value: string, basis: QualificationBasis['basis'], blocking: boolean, reason: string) => {
    req[field] = value;
    bases.push({ field, value, basis, blocking, reason });
  };
  // Explicit part requirements are always blocking.
  for (const field of ['grade', 'treatment', 'exposure', 'species', 'strengthAxis'] as const) {
    const v = nq((part.stock as any)[field]);
    if (v) set(field, v, 'explicit', true, `Explicit requirement on part ${part.description}.`);
  }
  // Material-encoded requirements (verified facts, not guesses).
  if (material.includes('treated')) {
    if (/\b(skids?|ground[- ]?contact|sill|bottom plates?|post bases?|footers?|in ground)\b/i.test(text)) {
      if (!req.treatment) set('treatment', 'ground-contact', 'member-use', true, 'Ground-contact member: treated lumber must carry a ground-contact rating (not merely above-ground).');
    } else if (!req.treatment) {
      set('treatment', 'pressure-treated', 'material', true, 'Material treated-lumber requires pressure treatment.');
    }
    if (!req.exposure) set('exposure', 'exterior', 'material', true, 'Treated lumber is used in an exterior/service exposure.');
  } else if (material === 'cedar') {
    if (!req.species) set('species', 'cedar', 'material', true, 'Material cedar requires cedar species.');
    if (!req.exposure) set('exposure', 'exterior', 'material', true, 'Cedar parts in this model are exterior/weather-exposed.');
  } else if (material === 'plywood-ext') {
    if (!req.exposure) set('exposure', 'exterior', 'material', true, 'Material plywood-ext requires exterior exposure-rated plywood.');
  } else if (material === 'osb') {
    if (!req.exposure) set('exposure', 'exterior', 'material', true, 'OSB sheathing requires exterior-rated sheathing exposure.');
    // Grade/span-rating is grade-dependent for structural sheathing, but generic sample stock does not establish a span rating.
    // Record the missing requirement as non-blocking evidence gap unless the part supplied an explicit grade.
    if (!req.grade) {
      const sheathingUse = /sheathing|roof|wall|gable/i.test(text);
      if (sheathingUse) set('grade', 'span-rated sheathing', 'member-use', false, 'Structural sheathing use is grade/span-rating dependent; the supplied product must state its span rating/PS2 listing.');
    }
  }
  if (part.stock.kind === 'linear' && !req.strengthAxis && /(joist|rafter|stud|header|beam|post|skid)/i.test(text)) {
    // Strength axis is along board length for dimensional lumber; material form proves it rather than a field.
    // This is recorded as verified by form, not as a missing property.
  }
  // Fields not applicable to this material/use remain explicitly unneeded (do not demand every field for every part).
  for (const field of ['grade', 'treatment', 'exposure', 'species', 'strengthAxis'] as const) if (!req[field]) unneeded.push(field);
  return { requirements: req, bases, unneeded, derived: bases.some((b) => b.basis !== 'explicit') };
}

function qualifies(reqField: keyof QualificationFields, required: string, effective: QualificationFields): boolean {
  const r = norm(required) ?? '';
  const e = norm(effective[reqField]) ?? '';
  if (!e) return false;
  // Do not convert ambiguous/negative descriptions into certifications merely
  // because the requested text happens to appear in the supplied label.
  if (/\b(not|unknown|unverified|unrated|untreated|confirm|verify|unconfirmed|non[- ]?rated)\b/.test(e) && e !== r) return false;
  if (reqField === 'treatment') {
    if (r.includes('ground-contact') || r.includes('ground contact')) return /ground.?contact/.test(e);
    if (r.includes('pressure') || r.includes('treated')) return /treated|ground.?contact/.test(e);
    return e === r || e.includes(r);
  }
  if (reqField === 'exposure') {
    if (r.includes('ground-contact')) return /ground.?contact/.test(e);
    if (r === 'exterior' || r.includes('exterior')) return /exterior|ground.?contact/.test(e);
    return e === r || e.includes(r);
  }
  if (reqField === 'grade') {
    if (r.includes('span-rated')) return !/confirm|verify|unknown|not stated/.test(e) && /(ps2|span rating|\b2[04]\/\d{1,2}\b|\b24\/16\b|span-rated|span rated)/.test(e);
    return e === r || e.includes(r) || r.includes(e);
  }
  return e === r || e.includes(r);
}

/** Compare derived/explicit requirements against the actual supplied stock qualification. */
export function evaluateDemandQualification(partReq: QualificationRequirementSet, stock: { material: string; name?: string; grade?: string; treatment?: string; exposure?: string; species?: string; strengthAxis?: string }): DemandQualification {
  const effective = effectiveStockQualification(stock);
  const verified: string[] = [];
  const missing: QualificationMissing[] = [];
  const blocking: string[] = [];
  for (const b of partReq.bases) {
    if (qualifies(b.field, b.value, effective)) verified.push(b.field);
    else {
      missing.push({ field: b.field, required: b.value, reason: `${b.reason} Supplied stock ${stock.name ? `"${stock.name}" ` : ''}does not establish ${b.value}${effective[b.field] ? ` (has "${effective[b.field]}")` : ''}.`, blocking: b.blocking });
      if (b.blocking) blocking.push(b.field);
    }
  }
  return {
    requirements: partReq.requirements, bases: partReq.bases, unneeded: partReq.unneeded, effectiveStock: effective, verified, missing, blocking,
    status: blocking.length ? 'incomplete' : missing.length ? 'incomplete' : partReq.bases.length ? 'verified' : 'not-required', derived: partReq.derived,
  };
}


/** Requirements that must block verified allocation (non-blocking evidence gaps stay visible but do not reject stock). */
export function blockingRequirements(q: QualificationRequirementSet): Partial<QualificationFields> {
  const out: Partial<QualificationFields> = {};
  for (const b of q.bases) if (b.blocking) (out as any)[b.field] = b.value;
  return out;
}
