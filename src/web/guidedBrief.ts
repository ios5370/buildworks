import type { Analysis, Project, ValidationIssue } from '../engine/types';
import type { Operation } from '../engine/operations';

/** Tape-measure inputs are converted to the engine's inches only at explicit review.
 * No expressions, signs, ambiguous decimal commas or incomplete fractions. */
export function parseMeasurement(text: string): number | null {
  let t = text.trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  if (!t) return null;
  const amount = (s: string) => {
    s = s.trim();
    const m = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) {
      const whole = Number(m[1] || 0), numerator = Number(m[2]), denominator = Number(m[3]);
      if (!(denominator > 0) || (m[1] && numerator >= denominator)) return NaN;
      return whole + numerator / denominator;
    }
    return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
  };
  // A feet-and-inches reading, e.g. 6' 2 1/4".
  const tape = /^(\d+)\s*(?:'|ft|feet)\s*(.*?)\s*(?:("|in|inches?))?$/.exec(t);
  if (tape) {
    const tail = tape[2].trim();
    const inches = tail ? amount(tail) : 0;
    const v = Number(tape[1]) * 12 + inches;
    return Number.isFinite(v) && inches < 12 ? v : null;
  }
  const match = /^(.*?)\s*(mm|cm|m|ft|feet|inches?|in|")?$/.exec(t);
  if (!match) return null;
  const n = amount(match[1]);
  const unit = match[2] ?? 'in';
  const result = n * (unit === 'mm' ? 1 / 25.4 : unit === 'cm' ? 1 / 2.54 : unit === 'm' ? 100 / 2.54 : unit === 'ft' || unit === 'feet' ? 12 : 1);
  return Number.isFinite(result) ? result : null;
}

export interface GuidedBriefDraft {
  width: string;
  depth: string;
  height: string;
  spaceLabel: string;
  budget: string;
  task: Project['ergonomics']['primaryTask'];
  userHeight: string;
  workZone: string;
  transport: boolean;
  doorWidth: string;
  doorHeight: string;
  owned: string[];
  noRips: boolean;
  ownedOnly: boolean;
  useInventory: boolean;
}

export function briefFromProject(p: Project): GuidedBriefDraft {
  return {
    width: String(p.space.width), depth: String(p.space.depth), height: String(p.space.height), spaceLabel: p.space.label ?? '',
    budget: String(p.preferences.budget), task: p.ergonomics.primaryTask, userHeight: String(p.ergonomics.userHeightIn),
    workZone: String(p.ergonomics.workZoneDepthIn), transport: !!p.transport, doorWidth: p.transport ? String(p.transport.doorwayWidthIn) : '',
    doorHeight: p.transport ? String(p.transport.doorwayHeightIn) : '', owned: [...p.tools.owned], noRips: p.shed.noRips,
    ownedOnly: p.shed.requireOwnedTools, useInventory: p.preferences.useInventory,
  };
}

/** Generate only intentionally changed fields, keeping all other design/constraints/inputs. */
export function buildBriefOperations(p: Project, draft: GuidedBriefDraft): { operations: Operation[]; errors: Record<string, string> } {
  const operations: Operation[] = [], errors: Record<string, string> = {};
  const inch = (key: keyof GuidedBriefDraft, label: string, min: number, max: number) => {
    const v = parseMeasurement(String(draft[key]));
    if (v === null || v < min || v > max) { errors[key] = `${label}: enter a measurement between ${min} and ${max} in.`; return null; }
    return v;
  };
  const width = inch('width', 'Width', 6, 2000), depth = inch('depth', 'Depth', 6, 2000), height = inch('height', 'Height', 6, 1000);
  const usr = inch('userHeight', 'Your height', 40, 90), zone = inch('workZone', 'Working clearance', 0, 120);
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-8;
  const space: Partial<Project['space']> = {};
  if (width !== null && !same(width, p.space.width)) space.width = width;
  if (depth !== null && !same(depth, p.space.depth)) space.depth = depth;
  if (height !== null && !same(height, p.space.height)) space.height = height;
  if (draft.spaceLabel !== (p.space.label ?? '')) space.label = draft.spaceLabel;
  if (Object.keys(space).length) operations.push({ op: 'setSpace', patch: space });
  const e: Partial<Project['ergonomics']> = {};
  if (usr !== null && !same(usr, p.ergonomics.userHeightIn)) e.userHeightIn = usr;
  if (zone !== null && !same(zone, p.ergonomics.workZoneDepthIn)) e.workZoneDepthIn = zone;
  if (draft.task !== p.ergonomics.primaryTask) e.primaryTask = draft.task;
  if (Object.keys(e).length) operations.push({ op: 'setErgonomics', patch: e });
  const prefs: Partial<Project['preferences']> = {};
  const budget = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(draft.budget.trim()) ? Number(draft.budget) : NaN;
  if (!Number.isFinite(budget) || budget < 0 || budget > 100000000) errors.budget = 'Enter a non-negative dollar budget; use 0 if there is no budget.';
  else if (!same(budget, p.preferences.budget)) prefs.budget = budget;
  if (draft.useInventory !== p.preferences.useInventory) prefs.useInventory = draft.useInventory;
  if (Object.keys(prefs).length) operations.push({ op: 'setPreferences', patch: prefs });
  if (draft.transport) {
    const dw = inch('doorWidth', 'Doorway width', 12, 240), dh = inch('doorHeight', 'Doorway height', 24, 240);
    if (dw !== null && dh !== null && (!p.transport || !same(dw, p.transport.doorwayWidthIn) || !same(dh, p.transport.doorwayHeightIn))) {
      operations.push({ op: 'setTransport', patch: { doorwayWidthIn: dw, doorwayHeightIn: dh } });
    }
  }
  // Existing transport configuration is retained unless edited, rather than silently disabling a check.
  if (p.transport && !draft.transport) errors.transport = 'An existing doorway check must be retained. Edit its measurements, or use the full Needs editor.';
  if (draft.owned.length !== p.tools.owned.length || draft.owned.some(id => !p.tools.owned.includes(id))) operations.push({ op: 'setTools', owned: [...draft.owned] });
  if (draft.noRips !== p.shed.noRips) operations.push({ op: 'setConstraintByKey', key: 'noRips', value: draft.noRips });
  if (draft.ownedOnly !== p.shed.requireOwnedTools) operations.push({ op: 'setShedConstraints', patch: { requireOwnedTools: draft.ownedOnly } });
  return { operations: Object.keys(errors).length ? [] : operations, errors };
}

export interface GuideFindingGroup { issue: ValidationIssue; count: number }
export function guideFindings(a: Analysis): GuideFindingGroup[] {
  const groups = new Map<string, GuideFindingGroup>();
  for (const issue of a.issues.filter(i => i.severity === 'error' || i.severity === 'warning')) {
    const key = `${issue.severity}\0${issue.code}\0${issue.title}`;
    const old = groups.get(key);
    if (old) old.count++;
    else groups.set(key, { issue, count: 1 });
  }
  return [...groups.values()].sort((l, r) => Number(r.issue.severity === 'error') - Number(l.issue.severity === 'error'));
}
