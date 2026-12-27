/** Exact unit helpers. All engine lengths are inches. */

export const MM_PER_IN = 25.4;
export const CM_PER_IN = 2.54;
export const IN_PER_FT = 12;
export const LB_PER_KG = 2.20462262185;
export const SQIN_PER_SQFT = 144;
export const CUIN_PER_CF = 1728;

export function toInches(value: number, unit: 'in' | 'ft' | 'mm' | 'cm' | 'm'): number {
  switch (unit) {
    case 'in':
      return value;
    case 'ft':
      return value * IN_PER_FT;
    case 'mm':
      return value / MM_PER_IN;
    case 'cm':
      return value / CM_PER_IN;
    case 'm':
      return (value * 100) / CM_PER_IN;
  }
}

function parseFractionToken(tok: string): number {
  const t = tok.trim();
  if (!t) return 0;
  const mixed = t.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`Cannot parse number "${tok}"`);
  return n;
}

export interface ParsedLength {
  inches: number;
  sourceUnit: 'in' | 'ft' | 'mm' | 'cm' | 'm';
}

/**
 * Parse a human dimension: `36`, `36"`, `3'`, `3 ft`, `5' 6 1/2"`, `33 1/2`,
 * `900mm`, `120 cm`, `1.2 m`. A bare number is interpreted in `defaultUnit`.
 */
export function parseLength(input: string | number, defaultUnit: 'in' | 'ft' | 'mm' | 'cm' | 'm' = 'in'): ParsedLength {
  if (typeof input === 'number') return { inches: toInches(input, defaultUnit), sourceUnit: defaultUnit };
  let s = input.trim().toLowerCase().replace(/,/g, '');
  if (!s) throw new Error('Empty dimension');
  // Metric single unit
  const metric = s.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m)\b/);
  if (metric) {
    const unit = metric[2] as 'mm' | 'cm' | 'm';
    return { inches: toInches(Number(metric[1]), unit), sourceUnit: unit };
  }
  const hasFeet = /'|ft|foot|feet/.test(s);
  const hasInches = /"|in\b|inch/.test(s);
  if (hasFeet) {
    const cleaned = s.replace(/ft|foot|feet/g, "'").replace(/in\b|inch(es)?/g, '"');
    const parts = cleaned.split("'");
    let total = 0;
    const feet = parseFractionToken(parts[0]);
    total += feet * 12;
    if (parts[1]) {
      const inchPart = parts[1].replace(/["\s]/g, ' ').trim();
      if (inchPart) total += parseFractionToken(inchPart);
    }
    return { inches: total, sourceUnit: 'ft' };
  }
  // Explicit inch mark / word, otherwise bare assumed default unit
  if (hasInches || defaultUnit === 'in') {
    const cleaned = s.replace(/in\b|inch(es)?|["]/g, ' ').trim();
    return { inches: parseFractionToken(cleaned || '0'), sourceUnit: 'in' };
  }
  return { inches: toInches(parseFractionToken(s), defaultUnit), sourceUnit: defaultUnit };
}

export function parseLengthIn(input: string | number, fallback: number): number {
  try {
    const v = parseLength(input).inches;
    return Number.isFinite(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

export function formatFraction(value: number, denominator = 16): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs + 1e-9);
  let numer = Math.round((abs - whole) * denominator);
  let den = denominator;
  if (numer === 0) return `${sign}${whole}`;
  if (numer === den) return `${sign}${whole + 1}`;
  const g = gcd(numer, den);
  numer /= g;
  den /= g;
  return whole > 0 ? `${sign}${whole} ${numer}/${den}` : `${sign}${numer}/${den}`;
}

/** Format inches as architectural feet-inches, e.g. 92.625 -> `7 ft 8 5/8 in`. */
export function formatFtIn(inches: number, opts: { inchesLabel?: boolean; denom?: number; precision?: number } = {}): string {
  const denom = opts.denom ?? 16;
  if (!Number.isFinite(inches)) return '—';
  const neg = inches < 0;
  const abs = Math.abs(inches);
  const rounded = Math.round(abs * denom) / denom;
  if (opts.precision !== undefined) {
    // decimal precision variant
    const ft = Math.floor(abs / 12);
    const rem = abs - ft * 12;
    return `${neg ? '-' : ''}${ft > 0 ? `${ft} ft ` : ''}${rem.toFixed(opts.precision)} in`;
  }
  let ft = Math.floor(rounded / 12);
  let rem = rounded - ft * 12;
  if (rem >= 11.999999) {
    ft += 1;
    rem = 0;
  }
  const parts: string[] = [];
  if (ft > 0) parts.push(`${ft} ft`);
  if (rem > 0 || ft === 0) parts.push(`${formatFraction(rem, denom)} in`);
  return `${neg ? '-' : ''}${parts.join(' ')}`;
}

/** Compact inches, e.g. `33 1/2"` */
export function formatInches(inches: number, denom = 16): string {
  if (!Number.isFinite(inches)) return '—';
  return `${formatFraction(inches, denom)}"`;
}

/** Decimal-friendly short format used in forms: 92.625 -> 92 5/8" */
export function formatInchesSmart(inches: number, denom = 16): string {
  if (!Number.isFinite(inches)) return '—';
  const rounded = Math.round(inches * denom) / denom;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return `${Math.round(rounded)}"`;
  return `${formatFraction(rounded, denom)}"`;
}

export function formatMetric(inches: number, decimals = 1): string {
  return `${(inches * 25.4).toFixed(decimals)} mm`;
}

export function formatLength(inches: number, units: 'imperial' | 'metric' = 'imperial', opts: { feet?: boolean } = {}): string {
  if (units === 'metric') {
    if (Math.abs(inches) >= 36) return `${(inches * 25.4 / 1000).toFixed(2)} m`;
    return `${(inches * 25.4).toFixed(0)} mm`;
  }
  return opts.feet === false ? formatInchesSmart(inches) : formatFtIn(inches);
}

export function formatWeight(lb: number, units: 'imperial' | 'metric' = 'imperial'): string {
  if (!Number.isFinite(lb)) return '—';
  if (units === 'metric') return `${(lb / LB_PER_KG).toFixed(1)} kg`;
  return `${lb.toFixed(lb >= 100 ? 0 : 1)} lb`;
}

export function formatMoney(value: number | null | undefined, currency = 'USD'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Price unknown';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function sqft(sqIn: number): number {
  return sqIn / SQIN_PER_SQFT;
}

/** Eight-foot horizontal run at 3:12 slope -> 96 * sqrt(1 + (3/12)^2). */
export function slopeLength(horizontalRunIn: number, pitchRisePerRun: number): number {
  return horizontalRunIn * Math.hypot(1, pitchRisePerRun);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function roundUpTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.ceil((value - 1e-9) / step) * step;
}

export function roundTo(value: number, decimals = 3): number {
  const m = 10 ** decimals;
  return Math.round(value * m) / m;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}
