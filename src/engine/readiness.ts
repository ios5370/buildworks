import type { Analysis, InventoryItem, Project, PurchaseCatalogItem, Scene, ValidationIssue } from './types';

export type ReadinessState = 'blocked' | 'unverified' | 'screened' | 'verified-within-scope' | 'not-applicable';
export interface ReadinessFinding {
  code: string;
  title: string;
  count: number;
  issues: Array<Pick<ValidationIssue, 'id' | 'severity' | 'message' | 'nodeId' | 'componentId' | 'rootNodeId' | 'motionId' | 'objectId' | 'data'>>;
}
export interface ReadinessRow {
  label: string;
  applicable: boolean;
  state: ReadinessState;
  reasons: string[];
  findings: ReadinessFinding[];
  scope: string;
}

/** A change-detection token, not a cryptographic signature or engineering approval. */
export function analysisInputFingerprint(project: Project, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): string {
  const text = JSON.stringify([project, inventory, catalog]);
  let a = 2166136261, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { const k = text.charCodeAt(i); a = Math.imul(a ^ k, 16777619); b = Math.imul(b ^ k, 2246822519); }
  return `bwi-${text.length}-${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}`;
}

/** Derived from the authoritative analysis, not from a packet audit or zero error count.
 * No physical sign-off or verified shopping release is implemented: a draft remains
 * available for comparisons even while ordering, fabrication or assembly is held. */
export function assessReadiness(project: Project, issues: ValidationIssue[], roof: Analysis['roof'], canDraft: boolean, scene: Scene, plan: Analysis['inventory'], tools: Analysis['toolReport']): ReadinessRow[] {
  const rows: ReadinessRow[] = [];
  const composed = scene.nodeSummaries.some(n => n.type === 'composed.assembly') || project.design.nodes.some(n => n.type === 'composed.assembly');
  const hasParts = scene.parts.length > 0;
  const hasWork = hasParts || scene.items.length > 0 || scene.steps.length > 0 || !!project.buildUp || project.design.nodes.length > 0;
  const building = !!roof || !!project.envelope || issues.some(i => i.category === 'code' && /^code\./.test(i.code));
  const unresolved = project.unknowns.filter(u => !u.resolved).map(u => `${u.label}${u.whyItMatters ? ` — ${u.whyItMatters}` : ''}`);
  const findings = issues.filter(i => i.severity === 'error' || i.severity === 'warning');
  const roofHeld = !!roof && !roof.readiness.ready;
  const roofBlockGroups = new Map<string, { code: string; messages: string[] }>();
  for (const b of roof?.readiness.blocks ?? []) {
    const group = roofBlockGroups.get(b.code) ?? { code: b.code, messages: [] };
    if (!group.messages.includes(b.message)) group.messages.push(b.message);
    roofBlockGroups.set(b.code, group);
  }
  const relevantRoofHolds = roofHeld ? roofBlockGroups.size
    ? [...roofBlockGroups.values()].map(g => g.messages.length === 1 ? g.messages[0] : `${g.code}: ${g.messages.length} unresolved roof findings (open measured details).`)
    : ['Roof readiness is unresolved; review the roof joint and seam backing before cutting or ordering.'] : [];
  const roofDetails: ReadinessFinding[] = [...roofBlockGroups.values()].map(g => ({ code: g.code, title: 'Roof readiness hold', count: g.messages.length,
    issues: g.messages.map((message, i) => ({ id: `readiness-${g.code}-${i}`, severity: 'warning', message })) }));
  const groups = (hits: ValidationIssue[]): ReadinessFinding[] => {
    const byCode = new Map<string, ReadinessFinding>();
    for (const i of hits) {
      const g = byCode.get(i.code) ?? { code: i.code, title: i.title, count: 0, issues: [] };
      g.count++;
      g.issues.push({ id: i.id, severity: i.severity, message: i.message, nodeId: i.nodeId, componentId: i.componentId, rootNodeId: i.rootNodeId, motionId: i.motionId, objectId: i.objectId, data: i.data });
      byCode.set(i.code, g);
    }
    return [...byCode.values()];
  };
  const row = (label: string, applies: boolean, match: (i: ValidationIssue) => boolean, missing: string[], scope: string, screened = false, blocked = false, verified = false) => {
    const hits = findings.filter(match);
    const applicable = applies || hits.length > 0;
    const grouped = groups(hits);
    const reasons = applicable ? [...new Set([...grouped.map(g => `${g.title}${g.count > 1 ? ` (${g.count} findings)` : ''}`), ...missing])] : [];
    const state: ReadinessState = !applicable ? 'not-applicable' : blocked || hits.some(i => i.severity === 'error') ? 'blocked'
      : reasons.length ? 'unverified' : verified ? 'verified-within-scope' : screened ? 'screened' : 'unverified';
    const details = ['Fit', 'Cutting', 'Assembly', 'Shopping'].includes(label) ? [...grouped, ...roofDetails.filter(g => !grouped.some(x => x.code === g.code && g.issues.every(i => x.issues.some(j => i.message === j.message))))] : grouped;
    rows.push({label, applicable, state, reasons, findings: details, scope});
  };
  const anyError = findings.some(i => i.severity === 'error');
  const obliqueContact = findings.some(i => i.code === 'composed.oblique-contact');
  const physicalHold = roofHeld || obliqueContact;
  const isAssembly = (i: ValidationIssue) => i.category === 'assembly' || /drill|hardware|install|connection|seam-backing|oblique-contact/.test(i.code);
  row('Fit', hasWork, i => i.category === 'geometry' || i.category === 'clearance' && !/drill|motion|sequen/.test(i.code), relevantRoofHolds,
    'Modeled dimensions and interference only; verify site and actual pieces.', scene.solids.length > 0, physicalHold);
  row('Cutting', hasParts, i => i.category === 'inventory' || i.category === 'tools' || i.category === 'constraint' && /cut|rip|tool/i.test(i.code),
    [...relevantRoofHolds, ...(plan.unmakeable.length ? [`${plan.unmakeable.length} part(s) have no feasible stock allocation.`] : []), ...(tools.missing.length ? [`Confirm or obtain required tools: ${tools.missing.join(', ')}.`] : [])],
    'Stock/kerf/cut order screening, not a physical fabrication release.', hasParts, physicalHold || plan.unmakeable.length > 0 || tools.missing.length > 0);
  row('Assembly', hasWork, isAssembly, [...relevantRoofHolds, ...(composed ? ['Confirm actual mounting hardware, fasteners and access at each installation step.'] : [])],
    'Modeled steps and access only; manufacturer instructions and physical supports remain separate.', scene.steps.length > 0, physicalHold);
  row('Operation', scene.motions.length > 0, i => i.category === 'clearance' && /motion|door|drawer|operate|sequen|sweep|extraction/i.test(i.code) || i.category === 'ergonomic' || /stability|tip-over/.test(i.code),
    scene.motions.length ? ['Verify real product travel, removal paths, stops, support and stability throughout operation.'] : [],
    'Sampled mechanism/clearance checks are not a proof of continuous travel or safe loads.', scene.motions.length > 0);
  const buys = plan.purchases.filter(p => p.packsToBuy > 0);
  const missingProduct = buys.filter(p => !p.sourceUrl || !p.productNumber || !p.priceVerifiedAt).length;
  const missingPrice = buys.filter(p => p.unitPrice === null || p.priceConfidence !== 'verified').length;
  const unconfirmedStock = buys.filter(p => p.availability !== 'in-stock' || !p.availabilityCheckedAt || !p.store).length;
  const unavailable = buys.filter(p => p.availability === 'unavailable' || project.progress.shopping[p.requestedKey]?.unavailable).length;
  const shoppingApplicable = buys.length > 0 || plan.unmakeable.length > 0 || hasWork && (anyError || physicalHold);
  row('Shopping', shoppingApplicable, i => i.category === 'shopping' || /hardware|placeholder|budget-exceeded/.test(i.code),
    [...unresolved, ...relevantRoofHolds, ...(anyError ? ['Model has unresolved errors; draft quantities are not an approved order.'] : []), ...(!canDraft ? ['No complete quantity basis yet.'] : []),
      ...(missingProduct ? [`${missingProduct} purchase line(s) need current product identity/listing evidence.`] : []), ...(missingPrice ? [`${missingPrice} purchase line(s) have an unknown or non-verified price.`] : []), ...(unconfirmedStock ? [`${unconfirmedStock} purchase line(s) need selected-store stock confirmation.`] : []), ...(unavailable ? [`${unavailable} purchase line(s) are marked unavailable.`] : []),
      ...(shoppingApplicable ? ['Reconcile all applicable physical, product, cut and tool holds before ordering; this is a shopping draft.'] : [])],
    'Purchase quantities are computational planning results; there is no verified shopping release.', false, shoppingApplicable && (anyError || physicalHold || unavailable > 0 || tools.missing.length > 0 || plan.unmakeable.length > 0));
  row('Structure and site', hasWork, i => i.category === 'structural' || i.category === 'safety' || i.category === 'code' || i.category === 'envelope',
    [...unresolved, ...(hasWork ? ['Load capacity, support and anchorage require review within the actual project scope.'] : []), ...(building ? ['Confirm applicable local requirements, site loads, water paths and connections.'] : [])],
    'Selected engineering/environment screening only; no professional approval is issued.', issues.some(i => i.category === 'structural' && i.severity === 'pass'));
  // Exact arithmetic can be verified within this limited scope without awarding physical release.
  const incomplete = plan.unmakeable.length > 0 || findings.some(i => i.category === 'inventory' && i.severity === 'error');
  row('Quantity accounting', hasParts || scene.items.length > 0, i => i.category === 'inventory' && i.severity === 'error', [],
    'Computed allocation quantities reconcile to the model; this is not product qualification or a separate packet audit.', false, incomplete, !incomplete);
  rows.push({label: 'Build release', applicable: hasWork, state: hasWork ? 'blocked' : 'not-applicable', reasons: hasWork ? ['Planning draft only. No construction or fabrication release is issued.'] : [], findings: [], scope: 'An independent packet audit does not authorize construction.'});
  return rows;
}

export function releaseSummary(analysis: Pick<Analysis, 'readiness' | 'deliverables'>): string {
  const rows = analysis.readiness ?? [];
  const open = rows.filter(r => r.applicable !== false && (r.state === 'blocked' || r.state === 'unverified'));
  const labels = open.map(r => `${r.label}: ${r.state}`).join('; ');
  return `PLANNING DRAFT — NO VERIFIED SHOPPING OR FABRICATION RELEASE. ${labels ? `Applicable holds/review: ${labels}.` : 'Review coverage has not been established.'}`;
}
