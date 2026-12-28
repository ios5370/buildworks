/**
 * Revision-grounded question answering for selected parts and physical/trip questions.
 * Deterministic, key-free, and evidence based: it never invents a live price, stock level or approval.
 */
import { releaseSummary } from './readiness';
import type { Analysis, ConnectionEvaluation, PartReq, Project, PurchaseLine, ValidationIssue } from './types';
import { MATERIAL_PROPS } from './catalog';

export interface QaContext {
  selectedPartId?: string;
  selectedSolidId?: string;
  purchaseKey?: string;
}

export interface QaAnswer {
  answered: boolean;
  intent: string;
  answer: string;
  partId?: string;
  purchaseKey?: string;
  sources: string[];
  suggestedOps?: Array<Record<string, unknown>>;
  evidence?: Record<string, string | number | boolean | null>;
}

function fmt(n: number, digits = 3): string {
  return (Math.round(n * 10 ** digits) / 10 ** digits).toFixed(digits).replace(/\.?0+$/, '') || '0';
}

function findPart(question: string, analysis: Analysis, ctx: QaContext): PartReq | undefined {
  if (ctx.selectedPartId) {
    const p = analysis.scene.parts.find((x) => x.id === ctx.selectedPartId);
    if (p) return p;
  }
  if (ctx.selectedSolidId) {
    const s = analysis.scene.solids.find((x) => x.id === ctx.selectedSolidId);
    if (s?.partIds?.length) {
      const p = analysis.scene.parts.find((x) => x.id === s.partIds[0]);
      if (p) return p;
    }
  }
  // Match meaningful tokens from the question against part description / component.
  const stop = new Set(['why', 'this', 'one', 'that', 'part', 'board', 'piece', 'can', 'use', 'instead', 'what', 'about', 'the', 'for', 'with', 'should', 'before', 'could', 'would', 'make', 'made', 'from', 'does', 'this', 'does', 'have', 'need', 'and', 'are', 'you', 'your', 'likely', 'send', 'back', 'store', 'still', 'already', 'own', 'these', 'screws']);
  const tokens = question.toLowerCase().match(/[a-z0-9/.-]{3,}/g)?.filter((w) => !stop.has(w)) ?? [];
  if (!tokens.length) return undefined;
  let best: { p: PartReq; score: number } | undefined;
  for (const p of analysis.scene.parts) {
    const hay = `${p.description} ${p.componentName} ${p.stock.kind === 'linear' ? p.stock.nominal : ''} ${p.stock.material}`.toLowerCase();
    const score = tokens.reduce((s, t) => s + (hay.includes(t) ? (hay.includes(` ${t}`) || hay.startsWith(t) ? 2 : 1) : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { p, score };
  }
  return best && best.score >= 2 ? best.p : undefined;
}

function findPurchase(question: string, analysis: Analysis, ctx: QaContext): PurchaseLine | undefined {
  if (ctx.purchaseKey) {
    const p = analysis.inventory.purchases.find((x) => x.requestedKey === ctx.purchaseKey || x.catalogKey === ctx.purchaseKey);
    if (p) return p;
  }
  const q = question.toLowerCase();
  const groups: Array<[RegExp, RegExp]> = [
    [/screw|sd9|sd10|connector screw/, /screw|sd9112|sd9212|structural|exterior/],
    [/nail|10d|16d|8d|roofing nail/, /nail|n10|10d|16d|8d/],
    [/slide/, /slide/],
    [/hinge/, /hinge/],
    [/pull|handle/, /pull|handle/],
    [/glue/, /glue/],
    [/caster|wheel/, /caster/],
    [/hanger|lus26/, /hanger|lus26/],
    [/transition|threshold/, /transition|threshold/],
  ];
  let key: RegExp | undefined;
  for (const [ask, item] of groups) if (ask.test(q)) { key = item; break; }
  if (!key) return undefined;
  const lines = analysis.inventory.purchases.filter((p) => key!.test(`${p.name} ${p.catalogKey} ${p.productNumber ?? ''}`.toLowerCase()));
  return lines[0];
}

function partWhyAnswer(part: PartReq, project: Project, analysis: Analysis): QaAnswer {
  const row = analysis.inventory.cutList.find((r) => r.partId === part.id);
  const bins = [
    ...analysis.inventory.sheetBins.filter((b) => b.placements.some((pl) => pl.partId === part.id)),
    ...analysis.inventory.linearBins.filter((b) => b.cuts.some((c) => c.partId === part.id)),
  ];
  const step = part.installStepId ? analysis.scene.steps.find((s) => s.id === part.installStepId) : undefined;
  const solids = analysis.scene.solids.filter((s) => s.partIds.includes(part.id));
  const binText = bins.length
    ? bins.map((b) => `${b.source === 'inventory' ? 'shop stock' : 'purchased'} ${b.label} (${b.kind === 'sheet' ? `${fmt(b.width, 2)} × ${fmt(b.length, 2)} in` : `${fmt(b.length, 0)} in board`})`).join('; ')
    : 'no allocated region (unplaced or extra)';
  const stock = part.stock;
  const size = stock.kind === 'sheet' ? `${fmt(stock.width, 3)} × ${fmt(stock.length, 3)} × ${fmt(stock.thickness, 4)} in ${stock.material}` : `${stock.nominal} ${stock.material}, ${fmt(stock.length, 3)} in long (actual section ${fmt(stock.thickness, 3)} × ${fmt(stock.width, 3)} in)`;
  const lines: string[] = [];
  lines.push(`**${part.description}** in “${part.componentName}” is a quantity-${Math.round(part.qty)} part, finished size ${size}.`);
  lines.push(`• **Where it comes from:** ${binText}. Cut list source: ${row ? `${row.fromStock} from stock, ${row.fromPurchase} purchased` : 'not listed'}; operations: ${(row?.cutOps ?? part.cutOps ?? []).join(', ') || 'none'}. It is used by ${solids.length} modeled solid${solids.length === 1 ? '' : 's'}${solids.length ? ` (${solids.slice(0, 3).map((s) => s.name).join(', ')}${solids.length > 3 ? '…' : ''})` : ''}.`);
  if (step) lines.push(`• **When/why it is installed:** step “${step.title}”${step.reviewPoint ? ' (review/hold point)' : ''}. ${step.checkMeasurement ? `Check: ${step.checkMeasurement}` : ''}`);
  if (part.note) lines.push(`• **Part note:** ${part.note}`);
  const relatedIssues = analysis.issues.filter((i) => (i.nodeId && i.nodeId === part.rootNodeId) || (i.componentId && i.componentId === part.componentId)).filter((i) => i.severity !== 'pass').slice(0, 3);
  if (relatedIssues.length) lines.push(`• **Current revision findings for this module:** ${relatedIssues.map((i) => `${i.title} — ${i.message.slice(0, 150)}`).join(' | ')}`);
  const mat = MATERIAL_PROPS[stock.material];
  if (mat) lines.push(`• **Why this material/thickness:** the generator selected ${stock.material} at ${fmt(stock.kind === 'sheet' ? stock.thickness : stock.thickness, 4)} in from the ${part.componentName} design rules and catalog; planning properties used for checks: E = ${mat.E.toLocaleString()} psi, Fb = ${mat.Fb.toLocaleString()} psi, density ${mat.density} lb/in³. These are planning values, not a product-specific grade/span rating.`);
  lines.push(`• If you change its material, thickness or size, the generator/checks must be rerun; use “Can I use this instead?” or preview a material override — do not silently substitute by thickness alone.`);
  return {
    answered: true,
    intent: 'why-this-part',
    partId: part.id,
    answer: lines.join('\n'),
    sources: ['current project revision', 'analysis.inventory.cutList', 'analysis.scene.parts', 'analysis.scene.steps', 'analysis.issues'],
    evidence: { partId: part.id, description: part.description, componentName: part.componentName, qty: part.qty, stockKind: stock.kind, material: stock.material, thicknessIn: stock.kind === 'sheet' ? stock.thickness : stock.thickness, lengthIn: stock.length, bins: bins.length, revisionNumber: project.revisionNumber },
  };
}

function substituteAnswer(question: string, part: PartReq | undefined, purchase: PurchaseLine | undefined, project: Project, analysis: Analysis): QaAnswer {
  const q = question.toLowerCase();
  const materialMention = ['mdf', 'osb', 'plywood', 'melamine', 'particleboard', 'hardboard', 'cedar', 'treated'].find((m) => new RegExp(`\\b${m}\\b`).test(q));
  const thicknessMatch = q.match(/(\d+\/\d+|\d+\.\d+|\d+)\s*(?:in|inch)?/);
  const parseThickness = (s: string | undefined): number | undefined => {
    if (!s) return undefined;
    if (s.includes('/')) { const [a, b] = s.split('/').map(Number); return b ? a / b : undefined; }
    const n = Number(s); return Number.isFinite(n) && n > 0 && n < 3 ? n : undefined;
  };
  const askedThickness = thicknessMatch && /in|inch|plywood|osb|mdf|hardboard|underlay|sheet|ply/.test(q) ? parseThickness(thicknessMatch[1]) : undefined;

  if (purchase) {
    const key = purchase.requestedKey;
    const candidates = analysis.inventory.purchases.filter((p) => p.requestedKey !== key && p.kind === purchase.kind).slice(0, 8);
    const connected = analysis.connections?.some((c) => c.packages.some((pk) => pk.catalogKey === purchase.catalogKey));
    const lines: string[] = [];
    lines.push(`**Can you use something else for ${purchase.name}?** This line needs ${purchase.qtyNeeded} ${purchase.unit}${purchase.qtyNeeded === 1 ? '' : 's'} (shortfall ${purchase.shortfall}; buy ${purchase.packsToBuy} × ${purchase.packLabel ?? purchase.unit}, pack qty ${purchase.packQty}).`);
    if (connected) {
      lines.push(`• **This is a scheduled connection fastener.** Only the exact model, diameter/length, head/drive and coating listed in the connection card may be substituted. Generic screws of the same length, deck/structural screws, a different penny size, mixed nail/screw groups, shorter/shank variants, electro-galvanized or stainless variants do NOT inherit the pass unless the manufacturer's exact approved schedule and coating say so. Open the Connections tab for the exact schedule; a substitution requires a new connection evaluation.`);
      return { answered: true, intent: 'substitute-hardware', purchaseKey: key, answer: lines.join('\n'), sources: ['analysis.connections', 'connection library source register'], evidence: { requestedKey: key, packQty: purchase.packQty, shortfall: purchase.shortfall } };
    }
    lines.push(`• **Compatible alternatives already in this project/catalog:** ${candidates.length ? candidates.slice(0, 5).map((c) => `${c.name} (${c.substitution ? 'already substituted' : `${c.packsToBuy} × ${c.packLabel ?? c.unit}, ${c.unitPrice === null ? 'price UNKNOWN' : `$${(c.unitPrice * c.packsToBuy).toFixed(2)} observed/estimated`}`})`).join('; ') : 'none obvious — check the Catalog or add the exact product you want to compare.'}`);
    lines.push(`• **Do not substitute by label alone:** match exact product identity, pack count (a 100-pack vs 50-pack changes the price per screw and leftover count), dimensions, load/capacity class, finish/coating, and hardware mounting pattern. If you mark this line unavailable in Purchases, the app reruns package rounding, price and any linked fit/capacity checks with the chosen substitute; generic “same size” substitutes are not accepted for connection hardware.`);
    return { answered: true, intent: 'substitute-hardware', purchaseKey: key, answer: lines.join('\n'), sources: ['analysis.inventory.purchases', 'catalog'], evidence: { requestedKey: key, packQty: purchase.packQty, alternatives: candidates.length } };
  }

  if (!part) {
    const buAns = buildupQuestionAnswer(project, analysis, question);
    if (buAns) return { ...buAns, intent: 'substitute-buildup-layers', partId: undefined };
    return { answered: true, intent: 'substitute-needs-context', answer: 'Select a part, board or shopping line first (or name it, e.g., “the roof sheathing” or “the 10d nails”), then ask “Can I use this instead?”. A substitution is only answerable against the exact current part/product: material, actual thickness, span/grade, exposure and connection compatibility all matter. Generic “same thickness” swaps are not enough.', sources: ['analysis.scene.parts'] };
  }
  const st = part.stock;
  const thickness = st.kind === 'sheet' ? st.thickness : st.thickness;
  const lines: string[] = [];
  lines.push(`**Can “${part.description}” (${part.componentName}) be substituted?** Current part: ${st.kind === 'sheet' ? `${fmt(st.width, 3)} × ${fmt(st.length, 3)} × ${fmt(st.thickness, 4)} in ${st.material}` : `${st.nominal} ${st.material}, ${fmt(st.length, 3)} in long`}, qty ${Math.round(part.qty)}.`);
  const structuralRoles = new Set(['top', 'shelf', 'frame', 'structure', 'sheathing', 'stud', 'plate', 'joist', 'skid', 'rafter', 'roof', 'gable', 'floor', 'drawer', 'door', 'lid']);
  const solids = analysis.scene.solids.filter((s) => s.partIds.includes(part.id));
  const structural = solids.some((s) => structuralRoles.has(s.role)) || /leg|apron|joist|rafter|stud|plate|sheath|deck|top layer|shelf|side|bottom|panel/i.test(part.description);
  if (materialMention && materialMention !== st.material && !(materialMention === 'treated' && st.material === 'treated-lumber')) {
    lines.push(`• **${materialMention.toUpperCase()} is not a drop-in substitute for ${st.material} just because it is the same thickness.** ${structural ? 'This part carries load or defines the structure/exterior envelope.' : 'This part still depends on the modeled material properties.'} MDF/particleboard are not exterior/structural sheathing; OSB is not a finish-grade plywood substitute for every use; plywood and OSB have different span ratings, edge swelling, fastener hold and exposure tolerances. The generator and load/coverage checks must be rerun with the actual product's grade/span/exposure, not only thickness.`);
    lines.push(`• **What would make it acceptable:** the exact product data (grade/span rating, thickness tolerance, exposure/treated rating, compatible finish/fasteners) plus an explicit material override/recheck in the design; if this is a structural or rated assembly, a qualified designer/manufacturer confirmation is required. However, the dimensional experiment can still be previewed without committing.`);
  } else if (askedThickness !== undefined && Math.abs(askedThickness - thickness) > 0.005) {
    lines.push(`• **Thickness differs:** requested ${fmt(askedThickness, 4)} in vs current ${fmt(thickness, 4)} in (${askedThickness > thickness ? 'thicker' : 'thinner'} by ${fmt(Math.abs(askedThickness - thickness), 4)} in). ${structural ? 'For load-bearing/structural or fitted parts this changes geometry (stack height, joints, panel edges, door/opening clearance), stock allocation, fasteners and possibly capacity.' : 'This changes the assembled thickness and stock matching.'} The catalog allocator will NOT reinterpret a different-thickness sheet as the specified part; it either buys the specified thickness or flags an unmakeable part.`);
    lines.push(`• **Practical path:** preview a material override or change the design parameter, then check geometry, door/opening clearance, loads, cut lists and shopping before committing. If this is shed sheathing, the override path is supported (Options: 15/32 OSB HD 202084681 actual 0.451 in or 1/2 OSB Lowe's 3602810 actual 0.483 in); replacing 7/16 with thicker sheathing changes frame/outside dimensions, panel gaps/coverage and connector/fastener checks — it is not just a price swap.`);
  } else if (materialMention === st.material || (askedThickness !== undefined && Math.abs(askedThickness - thickness) <= 0.005)) {
    lines.push(`• **Same nominal material/thickness is necessary but not sufficient.** Confirm actual panel size (for example OSB may be 47-7/8 × 95-7/8 in rather than 48 × 96 in), grade/span rating, exposure/treated rating, tolerance and grain/orientation. For hardware, exact model/pack count matters.`);
    lines.push(`• In Purchases, use the substitute selector for catalog items; the app reruns pack rounding, cost, availability and linked checks. For a sheet thickness you measured differently, enter it as a field measurement/material override so it reaches geometry, quantities, pricing and drawings — do not edit generated outputs by hand.`);
  } else {
    lines.push(`• **No specific alternate product detected in the question.** Tell me the material/product and thickness (e.g., “1/2 in OSB” or “23/32 plywood”) or pick a catalog item in Purchases. I will compare material suitability, actual thickness/dimensions, exposure/grade, geometry/load effects and price — not just nominal size.`);
    lines.push(`• **Generic rule:** this part is ${structural ? 'load/envelope-relevant' : 'a fitted part'}; a substitute must match actual dimensions, material grade/exposure, fastener/connection compatibility and the checks that consume the part. MDF, OSB, particleboard and plywood are not interchangeable by thickness alone.`);
  }
  return { answered: true, intent: 'substitute-part', partId: part.id, answer: lines.join('\n'), sources: ['analysis.scene.parts', 'catalog.MATERIAL_PROPS', 'analysis.inventory.cutList'], evidence: { partId: part.id, currentMaterial: st.material, currentThicknessIn: thickness, askedMaterial: materialMention ?? '', askedThicknessIn: askedThickness ?? null, structural } };
}

function ownedHardwareAnswer(question: string, purchase: PurchaseLine | undefined, project: Project, analysis: Analysis): QaAnswer {
  if (!purchase) {
    return { answered: true, intent: 'owned-hardware-no-line', answer: 'I could not match “these screws/hardware” to a current shopping line. Open Purchases and click the line (or select the part and name the hardware), then ask again. Owning a partial box affects package rounding and leftover count, not just cash: record the exact quantity you have.', sources: ['analysis.inventory.purchases'] };
  }
  const q = question.toLowerCase();
  const qtyMatch = q.match(/(?:own|have|got|already)\s+(?:about\s+|around\s+)?(\d+(?:\.\d+)?)/) ?? q.match(/(\d+(?:\.\d+)?)\s*(?:of them|screws|nails|pairs|sets|boxes|units)/);
  const fullLineUnits = purchase.shortfall;
  const available = qtyMatch ? Number(qtyMatch[1]) : fullLineUnits;
  const ownedQty = Math.max(0, Math.min(available, fullLineUnits));
  const remaining = Math.max(0, purchase.shortfall - ownedQty);
  const newPacks = Math.max(0, Math.ceil((remaining - 1e-6) / Math.max(1, purchase.packQty)));
  const packsSaved = purchase.packsToBuy - newPacks;
  const subtotalSaved = purchase.unitPrice !== null ? Math.round(packsSaved * purchase.unitPrice * 100) / 100 : null;
  const grandSaved = subtotalSaved !== null ? Math.round(subtotalSaved * (1 + (project.preferences.contingencyPct ?? 0) / 100 + (project.preferences.taxRatePct ?? 0) / 100) * 100) / 100 : null;
  const lines: string[] = [];
  lines.push(`**What if you already own these?** Shopping line **${purchase.name}** needs ${purchase.qtyNeeded} ${purchase.unit}${purchase.qtyNeeded === 1 ? '' : 's'} total; ${purchase.stockUsed} already comes from shop stock, shortfall ${purchase.shortfall}. Currently buying ${purchase.packsToBuy} × ${purchase.packLabel ?? purchase.unit} (pack qty ${purchase.packQty}) at ${purchase.unitPrice === null ? 'UNKNOWN price' : `$${purchase.unitPrice.toFixed(2)} each`}.`);
  if (purchase.unitPrice === null) {
    lines.push(`• **Price unknown:** ${purchase.name} is missing a price, so owning it cannot produce a trustworthy dollar saving yet. It is excluded from known totals and is never treated as free. Confirm the exact product/price (or update Catalog) for ${packsSaved} pack(s) you would avoid.`);
  } else {
    lines.push(`• **Hypothetical if you own ${fmt(ownedQty, 2)} ${purchase.unit}${ownedQty === 1 ? '' : 's'}:** shortfall becomes ${fmt(remaining, 2)}; packs to buy ${purchase.packsToBuy} → ${newPacks}; you avoid ${packsSaved} pack(s) = **$${(subtotalSaved ?? 0).toFixed(2)}** purchase subtotal and about **$${(grandSaved ?? 0).toFixed(2)}** checkout including contingency/tax. Leftover units after the job: ${Math.max(0, newPacks * purchase.packQty - remaining)}.`);
  }
  lines.push(`• **Conditions:** this only applies to the exact compatible item (model, length/size, coating/capacity and condition). Do not count the same owned box twice or count loose screws that are the wrong length/type; connection fasteners must match the schedule. If you own only part of the need, packages still round up. Physically verify the count before counting on it.`);
  lines.push(`• **How to record it:** in Purchases set “Owned units” on this line. A checkbox tick alone is only a shopping marker and does not reduce quantities; the numeric owned quantity is what reduces the shortfall and recomputes pack rounding, totals and lists.`);
  return {
    answered: true,
    intent: 'owned-hardware-what-if',
    purchaseKey: purchase.requestedKey,
    answer: lines.join('\n'),
    sources: ['analysis.inventory.purchases', 'analysis.inventory.itemRequirements', 'project.preferences'],
    suggestedOps: purchase.unitPrice !== null || remaining < purchase.shortfall ? [{ op: 'setShoppingState', itemKey: purchase.requestedKey, patch: { ownedQty } }] : undefined,
    evidence: { requestedKey: purchase.requestedKey, shortfall: purchase.shortfall, packQty: purchase.packQty, packsBefore: purchase.packsToBuy, packsAfter: newPacks, ownedQty, subtotalSaved, grandSaved },
  };
}

function beforeClosingAnswer(question: string, part: PartReq | undefined, analysis: Analysis): QaAnswer {
  const steps = analysis.scene.steps;
  const step = part?.installStepId ? steps.find((s) => s.id === part.installStepId) : undefined;
  const reviews = steps.filter((s) => s.reviewPoint || s.caution || s.checkMeasurement);
  const lines: string[] = [];
  if (step && part) lines.push(`**Before closing up around “${part.description}” in ${part.componentName}:** its install step is “${step.title}”. ${step.checkMeasurement ? `Check/measure: ${step.checkMeasurement}` : ''} ${step.caution ? `Caution: ${step.caution}` : ''}`);
  lines.push('**Hold points and things to verify before covering (from the current revision):**');
  const picked = [step, ...reviews.filter((s) => s.id !== step?.id)].filter(Boolean).slice(0, 8) as typeof steps;
  for (const s of picked) {
    lines.push(`• **${s.title}** — ${s.checkMeasurement ?? s.caution ?? s.instruction.slice(0, 220)}`);
  }
  const conn = analysis.connections ?? [];
  if (conn.length) {
    lines.push('**Connection hold points:**');
    for (const c of conn) lines.push(`• ${c.name}: ${c.status.toUpperCase()} — ${c.card.sequence} ${c.card.limits.slice(0, 240)}`);
  }
  const unresolved = analysis.issues.filter((i) => i.category === 'code' || i.severity === 'warning').slice(0, 5);
  if (unresolved.length) lines.push(`**Still unresolved/warnings that covering would hide:** ${unresolved.map((i) => i.title).join('; ')}.`);
  if (analysis.buildUp) lines.push(`**Floor/door buildup:** ${analysis.buildUp.plainLanguage} ${analysis.buildUp.door.moistureSuitability}`);
  lines.push('Photograph the open cavity, fasteners and measurements before closing; if the next step would hide them, measure now rather than discovering it after the panels are on.');
  return { answered: true, intent: 'before-closing', answer: lines.join('\n'), partId: part?.id, sources: ['analysis.scene.steps', 'analysis.issues', 'analysis.connections', 'analysis.buildUp'] };
}

function storeTripAnswer(project: Project, analysis: Analysis): QaAnswer {
  const lines: string[] = [];
  lines.push('**What is still likely to send you back to the store (current revision):**');
  const purchases = analysis.inventory.purchases;
  const missingPrice = purchases.filter((p) => p.unitPrice === null);
  const unconfirmed = purchases.filter((p) => !p.availabilityCheckedAt);
  const estimates = purchases.filter((p) => p.priceConfidence === 'estimate');
  const unavailable = purchases.filter((p) => p.availability === 'unavailable' || project.progress.shopping[p.requestedKey]?.unavailable);
  const est = estimates.reduce((s, p) => s + (p.extended ?? 0), 0);
  lines.push(`• **Prices/stock:** ${missingPrice.length} line(s) have unknown price${missingPrice.length ? ` (${missingPrice.slice(0, 4).map((p) => p.name).join('; ')}${missingPrice.length > 4 ? '…' : ''})` : ''}; ${unconfirmed.length} of ${purchases.length} line(s) have no live stock confirmation; ${estimates.length} line(s) use sample estimates worth $${est.toFixed(2)}. No live retailer stock is queried, so confirm pickup availability before leaving.`);
  if (unavailable.length) lines.push(`• **Marked unavailable/substituted:** ${unavailable.map((p) => `${p.name}${p.substitution ? ' → substituted' : ' (no substitute chosen yet)'}`).join('; ')}. Pick and verify a compatible substitute before travel.`);
  const missingPk = purchases.filter((p) => !p.productNumber);
  if (missingPk.length) lines.push(`• **Exact product identity not confirmed:** ${missingPk.slice(0, 5).map((p) => p.name).join('; ')}${missingPk.length > 5 ? '…' : ''} (${missingPk.length} lines). Warehouse staff may hand you a similar-looking but different pack/length/grade; take a photo of the label/spec.`);
  if (project.unknowns.some((u) => !u.resolved)) lines.push(`• **Unresolved choices that can change the order:** ${project.unknowns.filter((u) => !u.resolved).slice(0, 6).map((u) => u.label).join('; ')}. Some of these change products or permit requirements, not just quantities.`);
  const toolMissing = analysis.toolReport.missing;
  if (toolMissing.length) lines.push(`• **Tools not owned:** ${toolMissing.join(', ')}. Decide borrow/rent/buy or explicitly outsource the cuts before the trip; a missing rip-capable saw can prevent field cuts.`);
  if (analysis.connections?.some((c) => c.packages.some((p) => p.unknownPrice))) lines.push('• **Connection hardware with unknown price:** confirm exact Simpson SD/nail models, pack counts and coating; generic screws of the same length are not an approved substitute.');
  if (Object.values(project.progress.shopping).some((s) => s.owned)) lines.push('• **Checklist “owned” ticks** are reminders only; they do not reduce quantities or prove the item is physically in hand. Verify counts/sizes before you leave.');
  lines.push('**Reduce the return-trip risk:** call or click-and-collect first, verify exact model/pack/actual dimensions at the counter, buy the calculated packs (not “about the same”), and keep this checklist with the cut list and receipt.');
  return { answered: true, intent: 'store-trip-risk', answer: lines.join('\n'), sources: ['analysis.inventory.purchases', 'project.unknowns', 'analysis.toolReport', 'project.progress.shopping'], evidence: { purchaseLines: purchases.length, unknownPrice: missingPrice.length, stockUnconfirmed: unconfirmed.length, sampleEstimateLines: estimates.length, unavailable: unavailable.length, missingProductNumber: missingPk.length } };
}


function buildupQuestionAnswer(project: Project, analysis: Analysis, question: string): QaAnswer | null {
  const b = analysis.buildUp;
  if (!b) return null;
  const q = question.toLowerCase();
  if (!/(trim|panel|all the way around|door|carpet|underlay|plywood|floor|thick|buildup|build-up|threshold|transition|perimeter|1\/2|3\/8|1\/4|1\/8)/i.test(q)) return null;
  const bu = project.buildUp!;
  const lines: string[] = [];
  lines.push(`**${b.plainLanguage}**`);
  lines.push(`• **Layer math:** baseline ${b.baselineTotalIn.toFixed(4)} in → current ${b.totalIn.toFixed(4)} in (${b.deltaIn >= 0 ? '+' : ''}${b.deltaIn.toFixed(4)} in) above the fixed framing datum: ${b.layers.map((l) => `${l.name} ${l.thicknessIn.toFixed(4)} in [${l.source}]`).join(' + ')}. Compressible finish ${b.compressibleTotalIn.toFixed(4)} in; structural support ${b.structuralSupportIn.toFixed(4)} in.`);
  lines.push(`• **Trim all the way around?** NO. ${b.affected.scope} ${b.deltaIn > 1e-6 ? `Only the localized opening/threshold (${b.deltaIn.toFixed(4)} in high) plus the perimeter transition at adjacent finishes is affected.` : 'No trim is required from the thickness change.'}`);
  lines.push(`• **Exterior sheathing:** ${b.exterior.status.toUpperCase()} — ${b.exterior.message}`);
  lines.push(`• **Door can still open?** Door under rigid-envelope model: **${b.door.status.toUpperCase()}**. Initial gap ${b.door.initialGapIn.toFixed(4)} in; after current buildup gap ${b.door.gapAfterIn.toFixed(4)} in; interference ${b.door.interferenceIn.toFixed(4)} in${b.door.trimHeightNeededIn !== null ? `; trim/raise door bottom ${b.door.trimHeightNeededIn.toFixed(4)} in OR stop finish at opening` : ''}. ${b.door.boundaryMessage} A dimensional clearance does not confirm the door swings without binding against floor finish, weatherstrip or a warped slab — dry-fit and check full swing.`);
  if (bu.locks.finishedFloor === 'fixed' && b.finishedElevationStatus === 'failed') lines.push(`• **Lock conflict:** ${b.conflicts.join(' ')} You cannot hold both the fixed base datum and the locked finished floor at ${(bu.locks.targetFinishedIn ?? b.baselineTotalIn).toFixed(4)} in while thickening layers. Options: unlock finished floor, use a thinner layer, or stop finish at the opening (still requires unlocking if the room floor rises).`);
  lines.push(`• **Moisture/product suitability (separate from dimensions):** ${b.door.moistureSuitability}`);
  if (/\b(1\/2|3\/8|1\/4|1\/8|5\/8|3\/4)\b/.test(q) || /plywood|underlay|carpet/.test(q)) lines.push('• **Changing a product/thickness:** use the Build-up tab to enter a catalog thickness, a field measurement or a store substitution; all recompute the total, interference, trim, prices, report and section drawings. Do not edit generated outputs. Preview the options in Compare (stop finish at opening, trim door, unlock floor, thinner compatible layers) and commit only after checking the product data. Never plane/rip a structural panel to fake a thinner product.');
  if (b.fixes.length) lines.push(`• **Practical ways forward:** ${b.fixes.map((f) => f.label).join('; ')}. Preview them in Compare; nothing changes until you commit.`);
  return {
    answered: true,
    intent: 'buildup-trim-and-door',
    answer: lines.join('\n'),
    sources: ['analysis.buildUp', 'project.buildUp layers', 'analysis.issues'],
    evidence: { baselineTotalIn: b.baselineTotalIn, totalIn: b.totalIn, deltaIn: b.deltaIn, gapAfterIn: b.door.gapAfterIn, interferenceIn: b.door.interferenceIn, exteriorStatus: b.exterior.status, finishedFloorLock: b.finishedElevationStatus, perimeterTrimAround: b.affected.perimeterTrimAround, revisionNumber: project.revisionNumber },
  };
}
function measurementsAnswer(project: Project, analysis: Analysis): QaAnswer {
  const lines: string[] = ['**Measurements that actually matter before committing (current revision):**'];
  for (const u of project.unknowns.filter((x) => !x.resolved).slice(0, 10)) lines.push(`• **${u.label}** — why: ${u.whyItMatters} What to do: ${u.resolution}`);
  if (analysis.buildUp) {
    lines.push('• **Floor layers:** measure each installed layer thickness and the door bottom gap at three points; catalog/assumed thickness is not a field measurement. Check the door manufacturer trim allowance before cutting.');
  }
  if (analysis.connections?.length) {
    lines.push('• **Connection bay:** actual carried/support member thickness/width, species stamp/grade, moisture/treated status and tributary width/span; hanger demand depends on these. Compare the exact fastener label/model/coating.');
  }
  if (project.design.nodes.some((n) => n.type === 'workbench.modular')) lines.push('• **Totes/casters/doorway:** actual tote width/depth/height including lid lips and loaded weight, caster mounting height/plate/rating and doorway turning route are more important than nominal labels.');
  if (project.design.nodes.some((n) => n.type === 'shed.gable')) lines.push('• **Shed site:** footprint and diagonal, pad level, door approach/swing, roof overhang/eave, available vehicle/transport and local wind/snow/seismic/soil design values. Do not order final roof/door/siding products until the local jurisdiction and site inputs are confirmed.');
  return { answered: true, intent: 'measurements', answer: lines.join('\n'), sources: ['project.unknowns', 'project.assumptions', 'analysis.buildUp', 'analysis.connections'] };
}

/** Main entry point for revision-grounded Q&A. */
function answerProjectQuestionCore(project: Project, analysis: Analysis, question: string, ctx: QaContext = {}): QaAnswer {
  const q = question.trim();
  const lower = q.toLowerCase();
  if (/\b(ready|release|approval|approve|safe)\b.*\b(buy|order|shop|build|cut|fabricate|assemble|construct)|\b(buy|order|shop|build|cut|fabricate|assemble|construct)\b.*\b(ready|release|approval|approve|safe)\b|\b(what|which).*hold/i.test(lower)) {
    const rows = (analysis.readiness ?? []).filter(r => r.applicable && (r.state === 'blocked' || r.state === 'unverified'));
    return { answered: true, intent: 'readiness', answer: ['**No verified release.**', ...rows.map(r => `• ${r.label} (${r.state}): ${r.reasons.join(' ')}`)].join('\n'), sources: ['analysis.readiness', 'analysis.deliverables'] };
  }
  const part = findPart(q, analysis, ctx);
  const purchase = findPurchase(q, analysis, ctx);

  if (!q) return { answered: false, intent: 'empty', answer: '', sources: [] };
  const buildupAsked = analysis.buildUp && /(trim|all the way around|panels?|open the door|door still|floor|plywood|underlayment|carpet|thick|threshold|transition)/i.test(lower) && !/(send|back to the store|extra trip|why this|already own|what measurements)/i.test(lower);
  if (buildupAsked) { const ba = buildupQuestionAnswer(project, analysis, q); if (ba) return ba; }
  if (/(what|which).*(measure|dimensions?|numbers?).*(need|should|now|take|get)|what measurements do you (actually )?need|what should i measure/i.test(lower)) return measurementsAnswer(project, analysis);
  if (/before (i |we )?(close|cover|drywall|sheath|sheet|button)|before closing|closing (that|this|the) wall|cover (it|that) up|what.*check.*before/i.test(lower)) return beforeClosingAnswer(q, part, analysis);
  if (/(send|sent|take|bring|drive).*(back|out).*(store|shop|supply)|extra trip|another trip|return trip|what.*still.*(store|buy|trip)|what.*likely.*store|what.*forget|what.*missing.*buy|still need.*buy/i.test(lower)) return storeTripAnswer(project, analysis);
  if (/(what if|if).*(already|i) (own|have|got)|already own (these|those|the|them)|i own (these|those|the|them)|already have (these|those|the|them).*(screw|nail|hardware)/i.test(lower)) return ownedHardwareAnswer(q, purchase, project, analysis);
  if (/(why (this|that|this one|that one|these)|why.*(part|board|material|thickness)|why did you (choose|pick|use)|explain (this|that) (part|board|choice))/i.test(lower)) {
    if (part) return partWhyAnswer(part, project, analysis);
    if (purchase) {
      return {
        answered: true, intent: 'why-this-purchase', purchaseKey: purchase.requestedKey,
        answer: `**Why ${purchase.name}?** The current revision needs ${purchase.qtyNeeded} ${purchase.unit}${purchase.qtyNeeded === 1 ? '' : 's'} (shortfall ${purchase.shortfall}; ${purchase.stockUsed} from stock; buy ${purchase.packsToBuy} × ${purchase.packLabel ?? purchase.unit}). It supplies: ${purchase.suppliedParts.map((s) => `${s.label} ×${s.qty}`).join('; ') || 'not traced'}. Source: ${purchase.supplier}${purchase.productNumber ? ` #${purchase.productNumber}` : ''}; price ${purchase.unitPrice === null ? 'UNKNOWN' : `$${purchase.unitPrice.toFixed(2)} (${purchase.priceConfidence})`}. ${purchase.notes?.join(' ') ?? ''} If the pack size or product changes, quantities, cost and any linked fit/capacity checks rerun; this line does not approve a connection by itself.`,
        sources: ['analysis.inventory.purchases', 'analysis.inventory.cutList'],
      };
    }
    return { answered: true, intent: 'why-needs-context', answer: 'Select the exact board/part (click it in 3D or pick it in Cut list) or the shopping line, then ask “Why this one?”. I can then trace its size, stock/purchase source, cut operations, installing step and related checks from this revision — but I will not guess which part you mean.', sources: ['analysis.scene.parts'] };
  }
  if (/(can i|could i|may i|is it (ok|okay|safe)|would it work|what about).*(use|substitute|swap|replace|instead)|use .* instead|substitute|swap .* for|replace .* with|change .* to (1\/2|3\/8|23\/32|mdf|osb|plywood)/i.test(lower)) return substituteAnswer(q, part, purchase, project, analysis);

  return { answered: false, intent: 'unhandled', answer: '', sources: [] };
}

export function answerProjectQuestion(project: Project, analysis: Analysis, question: string, ctx: QaContext = {}): QaAnswer {
  const result = answerProjectQuestionCore(project, analysis, question, ctx);
  return result.answered ? { ...result, answer: `${result.answer}\n\n${releaseSummary(analysis)}`, sources: [...new Set([...result.sources, 'analysis.readiness'])] } : result;
}

/** Build context for a UI selection. */
export function qaContextFromSelection(selection: { kind: string; id: string } | null | undefined): QaContext {
  if (!selection) return {};
  if (selection.kind === 'part') return { selectedPartId: selection.id };
  if (selection.kind === 'solid') return { selectedSolidId: selection.id };
  if (selection.kind === 'purchase') return { purchaseKey: selection.id };
  return {};
}

export function issuesForPart(analysis: Analysis, partId: string): ValidationIssue[] {
  const part = analysis.scene.parts.find((p) => p.id === partId);
  if (!part) return [];
  return analysis.issues.filter((i) => i.componentId === part.componentId || i.nodeId === part.rootNodeId);
}
