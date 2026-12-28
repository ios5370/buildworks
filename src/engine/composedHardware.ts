/** Typed motion hardware screening. Labels and item-key spelling are never evidence. */
import type { ComposedPrimitive } from './components/composed';
import type { Motion, MotionHardwareSpec, PurchaseCatalogItem, ValidationIssue } from './types';

type Pick = { primitive: ComposedPrimitive; item: PurchaseCatalogItem; spec: MotionHardwareSpec; qty: number; group?: string };
type Finding = Omit<ValidationIssue, 'id'>;
const error = (code: string, title: string, message: string, data?: Finding['data']): Finding => ({ code, title, message, category: 'geometry', severity: 'error', ...(data ? { data } : {}) });
const review = (code: string, title: string, message: string, data?: Finding['data']): Finding => ({ code, title, message, category: 'code', severity: 'warning', ...(data ? { data } : {}) });
const specKey = (s: MotionHardwareSpec) => JSON.stringify([s.role, s.family, s.sellUnit, s.handedness, s.nominalLengthIn ?? null, s.plateHeightMm ?? null]);
const reqKey = (r: NonNullable<MotionHardwareSpec['requires']>[number]) => JSON.stringify([r.role, r.family, r.sellUnit, r.handedness]);
const depKeys = (s: MotionHardwareSpec) => (s.requires ?? []).map(r => `${reqKey(r)}:${r.qtyPerUnit}`).sort().join('|');
const roles: MotionHardwareSpec['role'][] = ['hinge','runner','mounting-plate','locking-device','fastener','leveling-foot','caster'];
const units: MotionHardwareSpec['sellUnit'][] = ['each','pair','set'];
const hands: MotionHardwareSpec['handedness'][] = ['universal','left','right','left-right'];
function validMetadata(item: PurchaseCatalogItem, spec: MotionHardwareSpec): boolean {
  if (!spec || typeof spec.family !== 'string' || !spec.family.trim() || !roles.includes(spec.role) || !units.includes(spec.sellUnit) || spec.sellUnit !== item.unit || !hands.includes(spec.handedness)) return false;
  if (item.kind !== 'item' || !Number.isInteger(item.packQty) || item.packQty < 1 || !['planning-reference','manufacturer-identity'].includes(spec.evidence)) return false;
  if (spec.nominalLengthIn !== undefined && (!Number.isFinite(spec.nominalLengthIn) || spec.nominalLengthIn <= 0)) return false;
  if (spec.plateHeightMm !== undefined && (!Number.isFinite(spec.plateHeightMm) || spec.plateHeightMm < 0)) return false;
  if (spec.handedness === 'left-right' && spec.sellUnit !== 'pair') return false;
  if (spec.sellUnit === 'pair' && (spec.handedness === 'left' || spec.handedness === 'right')) return false;
  if (spec.evidence === 'manufacturer-identity' && (!spec.document || spec.document.model !== item.productNumber || !/^https:\/\//.test(spec.document.url) || !spec.document.title || !spec.document.page || !spec.document.retrievedAt || !spec.document.scope)) return false;
  if (spec.requires !== undefined && !Array.isArray(spec.requires)) return false;
  return !(spec.requires ?? []).some(r => !r || !roles.includes(r.role) || !units.includes(r.sellUnit) || !hands.includes(r.handedness) || typeof r.family !== 'string' || !r.family.trim() || !Number.isInteger(r.qtyPerUnit) || r.qtyPerUnit <= 0);
}

/** Compatibility is deliberately strict: a different family, handedness, length,
 * unit or dependency set requires redesign, not just relabeling a basket row.
 * Exact manufacturer-identity replacements must preserve the model identity. */
function compatibleSubstitute(a: PurchaseCatalogItem, b: PurchaseCatalogItem): boolean {
  const x = a.motionHardware, y = b.motionHardware;
  if (!x || !y || !validMetadata(a, x) || !validMetadata(b, y)) return false;
  if (specKey(x) !== specKey(y) || depKeys(x) !== depKeys(y)) return false;
  if (x.evidence === 'manufacturer-identity') return y.evidence === 'manufacturer-identity' && !!a.productNumber && a.productNumber === b.productNumber;
  return !!a.substitutionGroup && a.substitutionGroup === b.substitutionGroup;
}

export function screenMotionHardware(primitives: ComposedPrimitive[], motions: Motion[], componentId: string, catalog: PurchaseCatalogItem[], substitutes: Record<string, string>): Finding[] {
  const out: Finding[] = [], picks: Pick[] = [];
  const byKey = new Map<string, PurchaseCatalogItem>();
  const ambiguous = new Set<string>();
  for (const item of catalog) { if (byKey.has(item.itemKey)) ambiguous.add(item.itemKey); else byKey.set(item.itemKey, item); }
  for (const p of primitives.filter(x => x.kind === 'bought')) {
    if (p.placeholder) continue;
    const requestedKey = p.itemKey ?? '';
    const selectedKey = substitutes[requestedKey] ?? requestedKey;
    const requested = byKey.get(requestedKey), item = byKey.get(selectedKey);
    const qty = p.qty ?? 1;
    const identity = { primitiveId: p.id, group: p.group ?? null, requestedKey, selectedKey };
    // Don't silently fall back to the requested item when an explicit substitution is invalid.
    if (!requested || !item || ambiguous.has(requestedKey) || ambiguous.has(selectedKey) || item.kind !== 'item') {
      out.push(error('composed.hardware-identity-invalid', 'Purchased hardware identity unresolved', `${p.name}: exact catalog item ${requestedKey || '(missing key)'}${selectedKey !== requestedKey ? ` substituted by ${selectedKey}` : ''} is not uniquely available as a purchased item.`, identity));
      continue;
    }
    if (!Number.isInteger(qty) || qty <= 0 || qty > 999 || (p.unit !== undefined && p.unit !== item.unit) || requested.unit !== item.unit) {
      out.push(error('composed.hardware-quantity-invalid', 'Hardware quantity or sellable unit mismatch', `${p.name}: requested ${String(qty)} ${p.unit ?? requested.unit}; catalog unit is ${item.unit}. Use an explicit whole number of catalog sellable units (each, pair or set). A pair is not an each or a retailer pack.`, identity));
      continue;
    }
    if (selectedKey !== requestedKey && (requested.motionHardware || item.motionHardware) && !compatibleSubstitute(requested, item)) {
      out.push(error('composed.hardware-substitute-incompatible', 'Motion hardware substitution is incompatible', `${p.name}: ${requestedKey} → ${selectedKey} changes or lacks the verified identity/family/handedness/length/unit/dependency relationship. Select the original or remodel the assembly. A matching price, label or generic substitution group is insufficient.`, identity));
      continue;
    }
    const spec = item.motionHardware;
    if (!spec) continue; // A purchased screw, handle, etc. is not a hinge or runner by name.
    if (!validMetadata(item, spec)) {
      out.push(error('composed.hardware-metadata-invalid', 'Motion hardware metadata does not match the catalog unit', `${p.name}: ${item.itemKey} has invalid family, hand, dependency or pack metadata.`, identity));
      continue;
    }
    picks.push({ primitive: p, item, spec, qty, ...(p.group !== undefined ? { group: p.group } : {}) });
  }
  const prefix = `${componentId}:cmp-motion-`;
  for (const m of motions) {
    const role: MotionHardwareSpec['role'] | undefined = m.kind === 'drawer' || m.kind === 'slide' ? 'runner' : m.kind === 'door' || m.kind === 'access' ? 'hinge' : undefined;
    if (!role) continue;
    const group = m.id.startsWith(prefix) ? m.id.slice(prefix.length) : undefined;
    const sameGroup = picks.filter(p => p.group === group && !!group);
    // Every paired device belongs to exactly one explicit motion group. Separate
    // left/right devices qualify only with matching family and nominal length.
    const families = new Map<string, Pick[]>();
    for (const p of sameGroup.filter(p => p.spec.role === role)) {
      const key = JSON.stringify([p.spec.family, p.spec.nominalLengthIn ?? null]);
      const values = families.get(key) ?? []; values.push(p); families.set(key, values);
    }
    const complete = [...families.values()].filter(f => {
      if (role === 'hinge') return f.filter(p => p.spec.handedness === 'universal').reduce((n, p) => n + p.qty * (p.spec.sellUnit === 'pair' ? 2 : p.spec.sellUnit === 'each' ? 1 : 0), 0) >= 2;
      const paired = f.filter(p => p.spec.sellUnit === 'pair' && p.spec.handedness === 'left-right').reduce((n, p) => n + p.qty, 0);
      const handed = (side: 'left' | 'right') => f.filter(p => p.spec.sellUnit === 'each' && p.spec.handedness === side).reduce((n, p) => n + p.qty, 0);
      return paired + Math.min(handed('left'), handed('right')) >= 1;
    });
    const details = { motionId: m.id, group: group ?? null };
    if (complete.length !== 1 || families.size !== 1) {
      out.push(error('composed.motion-hardware-missing', role === 'runner' ? 'Drawer motion lacks one compatible runner pair' : 'Door/wing motion lacks one compatible hinge set', `${m.name} needs one explicit ${role === 'runner' ? 'left/right runner pair' : 'two-universal-hinge family'} for exact group '${group ?? '(unresolved)'}'. Mixed families/lengths or wrong-handed and insufficient sellable units do not qualify. Names are not identity.`, details));
      continue;
    }
    // Aggregate dependency demand per family/role/unit/hand within the exact
    // group. Multiple primary picks cannot reuse the same single accessory.
    const needs = new Map<string, { spec: NonNullable<MotionHardwareSpec['requires']>[number]; qty: number }>();
    for (const p of complete[0]) for (const dep of p.spec.requires ?? []) {
      const key = reqKey(dep); const previous = needs.get(key);
      needs.set(key, { spec: dep, qty: (previous?.qty ?? 0) + dep.qtyPerUnit * p.qty });
    }
    const gaps: string[] = [];
    for (const { spec: d, qty } of needs.values()) {
      const count = sameGroup.filter(p => p.spec.role === d.role && p.spec.family === d.family && p.spec.sellUnit === d.sellUnit && p.spec.handedness === d.handedness).reduce((n, p) => n + p.qty, 0);
      if (count < qty) gaps.push(`${d.family} ${d.role} (${d.handedness}): ${count}/${qty} ${d.sellUnit}`);
    }
    if (gaps.length) out.push(review('composed.hardware-dependency-unresolved', 'Motion hardware accessory schedule incomplete', `${m.name}: ${gaps.join('; ')}. These are separate catalog requirements; choose the actual compatible plate/locking device and fasteners before purchase or machining.`, details));
  }
  if (picks.length) out.push(review('composed.hardware-planning-reference', 'Motion hardware is not a verified mounting and load schedule', `Catalog family identities (${[...new Set(picks.map(p => p.item.itemKey))].join(', ')}) screen count and compatibility only. Verify complete current mounting instructions, drilling positions/setback/overlay, fastener substrate and count, load limits, travel and stops before use. Manufacturer catalog identity is not an approved installation.`, { componentId }));
  return out;
}
