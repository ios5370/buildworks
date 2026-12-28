import { releaseSummary } from './readiness';
import type { Analysis, Project, PurchaseLine, ValidationIssue } from './types';
import { triangulatePolygon } from './roofGeometry';
import { rotateYXZ as rotYXZ } from './geometry';
import { formatFtIn, formatInchesSmart, formatMoney, formatWeight } from './units';
import { OFFICIAL_SOURCES, SCENARIO_BOUNDS_NOTE } from './knowledge';
import { categoryName } from './templates';
import { renderCutMapsSvg, renderDrawingsHtml, renderPlanSvg } from './drawings';
import { CONNECTION_SOURCES } from './connections';

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v);
  if (typeof v !== 'number' && /^[\s\uFEFF]*[=+@-]/.test(s)) s = "'" + s; // Preserve untrusted text, never spreadsheet formulas
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function moneyOrUnknown(v: number | null | undefined): string {
  return v === null || v === undefined ? 'UNKNOWN' : formatMoney(v);
}

function statusLine(project: Project, analysis: Analysis): string[] {
  const d = analysis.deliverables;
  return [
    `**Viewing / interactive inspection:** ${d.canView ? 'ready — 3D model, plan, elevations and cut maps generated from the same revision.' : 'not ready — no geometry.'}`,
    `**Draft shopping quantities:** ${d.canDraftShopping ? 'available for comparison; not approved to order.' : 'no quantity basis yet.'}`,
    `**Verified shopping / fabrication release:** WITHHELD. ${releaseSummary(analysis)}`,
    `**Engineering review:** ${d.engineeringReview === 'draft-for-review' ? 'DRAFT ONLY for a qualified reviewer — implemented gravity checks pass/fail are shown separately; wind uplift, connections, site loads and sealed review are not done.' : 'not ready for review — resolve red errors.'}`,
    `**Construction:** NOT approved. Local jurisdiction/site review, exterior envelope details and (where applicable) qualified engineering sign-off remain required.`,
    `**Headline:** ${d.headline}`,
    ...(analysis.readiness ?? []).flatMap(r => [`- **${r.label} · ${r.state.toUpperCase()}** ${r.reasons.join(' ')} Scope: ${r.scope}`, ...r.findings.flatMap(g => g.issues.map(i => `  - ${g.code}: ${i.message}`))]),
  ];
}

function issuesMarkdown(issues: ValidationIssue[]): string[] {
  const out: string[] = [];
  const groups: Array<[string, ValidationIssue['severity'][]]> = [['Errors', ['error']], ['Warnings', ['warning']], ['Informational', ['info']], ['Passing checks', ['pass']]];
  for (const [title, sevs] of groups) {
    const list = issues.filter((i) => sevs.includes(i.severity));
    out.push(`### ${title} (${list.length})`, '');
    if (!list.length) {
      out.push('_None._', '');
      continue;
    }
    for (const i of list) {
      const tag = i.severity === 'pass' ? 'PASS' : i.severity === 'warning' ? 'WARN' : i.severity === 'error' ? 'ERROR' : 'INFO';
      out.push(`- **${tag} · ${i.category} · \`${i.code}\` — ${i.title}**  `);
      out.push(`  ${i.message}`);
    }
    out.push('');
  }
  return out;
}

function shedSearchMarkdown(project: Project, analysis: Analysis): string[] {
  const s = analysis.shed;
  if (!s) return [];
  const out: string[] = [];
  out.push('## Shed candidate search (bounded enumeration)', '');
  out.push(`- **Solver status:** ${s.status.toUpperCase()} — ${s.message}`);
  out.push(`- **Search mode:** ${s.searchMode}; **optimality claim:** ${s.optimalityClaim}`);
  out.push(`- **Search bounds:** ${s.bounds.footprints} footprints × ${s.bounds.wallHeights} wall heights × ${s.bounds.roofStyles} roof styles × 2 floor systems (framed / slab), capped at ${s.bounds.maxCandidates}; **evaluated:** ${s.evaluated}; feasible: **${s.candidates.length}**; rejected: **${s.rejected.length}** (reasons listed below).`);
  const c = s.constraints;
  out.push(`- **Hard rules:** no sheet rips = ${c.noRips ? 'ON' : 'off'}; sheet-cut policy = \`${c.sheetCutPolicy}\`; only-owned-tools = ${c.requireOwnedTools ? 'ON' : 'off'}; usable floor area ${c.minFloorAreaSqFt}–${c.maxFloorAreaSqFt} sq ft; door ≥ ${c.minDoorWidthIn} in wide; max footprint ${c.maxWidthIn} × ${c.maxDepthIn} in.`);
  if (c.acceptedRelaxations?.length) out.push(`- **Explicitly accepted relaxations:** ${c.acceptedRelaxations.join('; ')}`);
  out.push('');
  if (s.candidates.length) {
    out.push('### Feasible candidates (ranked by fewest field sheet cuts, then cost, then area)', '');
    out.push('| Rank | Candidate | Area sq ft | Field-cut sheet parts | Sheet rips | Checkout est. | Sheets | Notes |', '|---:|---|---:|---:|---:|---:|---:|---|');
    for (const cand of s.candidates.slice(0, 20)) {
      out.push(`| ${cand.ranked ?? ''} | ${cand.label} | ${cand.score.usableAreaSqFt} | ${cand.score.fieldCuts} | ${cand.score.sheetRips} | ${formatMoney(cand.score.purchaseCost)}${cand.score.costComplete===false ? " (known items only; incomplete)" : ""} | ${cand.score.sheetSheets} | ${cand.softViolations.join(' ') || cand.notes[0] || ''} |`);
    }
    out.push('');
    const name = (id?: string) => s.candidates.find((x) => x.id === id)?.label ?? '—';
    out.push('**Distinct objective winners (fewer than three if candidates coincide):**', '');
    out.push(`- Fewest field sheet cuts: ${name(s.feasibleRankings.fewestFieldCuts)}`);
    out.push(`- Lowest estimated checkout (fully priced baskets only): ${s.feasibleRankings.lowestPurchaseCost ? name(s.feasibleRankings.lowestPurchaseCost) : "unresolved — no fully priced feasible basket"}`);
    out.push(`- Greatest usable floor area within limits: ${name(s.feasibleRankings.greatestUsableArea)}`, '');
  } else {
    out.push('_No feasible candidate under the active hard rules._', '');
  }
  if (s.relaxations.length) {
    out.push('### Smallest known relaxations / compromises (not applied automatically)', '');
    for (const r of s.relaxations) {
      out.push(`- **${r.change}** — ${r.description}  `);
      out.push(`  - Quantified: ${r.quantified}`);
      out.push(`  - Would allow: ${r.wouldAllow.join(', ') || '—'}`);
    }
    out.push('');
  }
  if (s.rejected.length) {
    out.push('### Rejected candidates and reasons (first ' + Math.min(s.rejected.length, 40) + ' of ' + s.rejected.length + ')', '');
    for (const r of s.rejected.slice(0, 40)) out.push(`- **${r.label}** — ${r.reasons.join(' | ')}`);
    out.push('');
  }
  return out;
}

function cutListMarkdown(analysis: Analysis): string[] {
  const out: string[] = [];
  out.push('## Cut list (source parts for every manufactured piece)', '');
  out.push('| Part ID | Module | Description | Stock | Size (in) | Qty | Cut operations | From stock / buy | Stock IDs |', '|---|---|---|---|---|---:|---|---|---|');
  for (const r of analysis.inventory.cutList) {
    const size = r.kind === 'sheet' ? `${formatInchesSmart(r.width, 8)} × ${formatInchesSmart(r.length, 8)}` : `${r.nominal} × ${formatInchesSmart(r.length, 8)}`;
    out.push(`| \`${r.partId.split(':').slice(-1)[0]}\` (${r.partId.split(':')[0].slice(-8)}) | ${r.componentName} | ${r.description} | ${r.kind === 'sheet' ? `${r.material} ${r.thickness}"` : `${r.material} ${r.nominal}`} | ${size} | ${r.qty} | ${r.cutOps.join(', ')} | ${r.fromStock} / ${r.fromPurchase} | ${r.bins.join(', ')} |`);
  }
  out.push('');
  return out;
}

function purchasingMarkdown(project: Project, analysis: Analysis): string[] {
  const plan = analysis.inventory;
  const out: string[] = [];
  out.push('## One-trip shopping list (draft)', '');
  out.push(`Store preference: **${esc(project.preferences.store)}**. Supplier catalog entries default to Lowe's sample estimates. Contingency ${project.preferences.contingencyPct}% and tax ${project.preferences.taxRatePct}% are shown separately. **No live stock availability is claimed.**`, '');
  if (!plan.purchases.length) {
    out.push('**No purchases required** — current shop inventory covers every allocated part, hardware item and consumable. Verify quantities physically before starting.', '');
  } else {
    const byDept = new Map<string, PurchaseLine[]>();
    for (const p of plan.purchases) {
      const arr = byDept.get(p.department) ?? [];
      arr.push(p);
      byDept.set(p.department, arr);
    }
    for (const [dept, lines] of byDept) {
      out.push(`### ${dept}`, '');
      for (const p of lines) {
        const prog = project.progress.shopping[p.requestedKey] ?? project.progress.shopping[p.catalogKey] ?? {};
        const boxes = `${prog.owned ? '[x] owned' : '[ ] owned'} ${prog.packed ? '[x] packed' : '[ ] packed'}${prog.unavailable ? ' **[!] store unavailable**' : ''}${prog.substituted ? ' **[substituted]**' : ''}`;
        const extended = p.extended === null ? 'PRICE UNKNOWN' : formatMoney(p.extended);
        out.push(`- [ ] **${p.name}** — buy **${p.packsToBuy} × ${p.packLabel ?? p.unit}** (pack qty ${p.packQty}; ${p.unitsBought} ${p.unit}${p.unitsBought === 1 ? '' : 's'}), needed ${p.qtyNeeded} ${p.unit}${p.qtyNeeded === 1 ? '' : 's'}${p.stockUsed > 0 ? `, ${p.stockUsed} from stock` : ''}; unit price ${moneyOrUnknown(p.unitPrice)} (${p.priceConfidence}), extended **${extended}**.`);
        out.push(`  - Supplier: ${esc(p.supplier)}${p.productNumber ? ` · Product # ${esc(p.productNumber)}` : ' · Product # not confirmed'} · Availability: **${p.availability}**${p.availabilityCheckedAt ? ` (checked ${p.availabilityCheckedAt})` : ' (not live-checked)'}`);
        if (p.sourceUrl) out.push(`  - Link: ${p.sourceUrl}`);
        out.push(`  - Supplies: ${p.suppliedParts.map((s) => `${s.label} ×${s.qty}`).join('; ')}`);
        if (p.moduleNames.length) out.push(`  - Used by modules: ${p.moduleNames.join(', ')}`);
        if (p.substitution) out.push(`  - **Substitution active:** requested \`${p.substitution.requestedKey}\` → supplied \`${p.substitution.catalogKey}\`. Fit/capacity/cost/cut checks rerun.`);
        if (p.notes?.length) out.push(`  - Notes: ${p.notes.join(' ')}`);
        out.push(`  - Checklist: ${boxes} (persisted in project progress)`);
      }
      out.push('');
    }
  }
  // Tools to acquire
  const missing = analysis.toolReport.required.filter((r) => !r.owned);
  out.push('### Tools already owned (not purchased)', '');
  out.push(analysis.toolReport.owned.length ? analysis.toolReport.owned.map((t) => `\`${t}\``).join(', ') : '_None listed._', '');
  if (missing.length) {
    out.push('### Tools to borrow / rent / acquire (or outsource the related work)', '');
    for (const m of missing) out.push(`- **${m.toolId}** — ${m.reason} (${m.count} step/cut reference${m.count === 1 ? '' : 's'})`);
    out.push('');
  }
  if (analysis.toolReport.outsourcedCuts.length) {
    out.push('### Cuts requiring outsourcing with current tools', '');
    for (const c of analysis.toolReport.outsourcedCuts) out.push(`- ${c}`);
    out.push('');
  }
  // Totals
  const t = plan.totals;
  out.push('### Cost summary', '');
  out.push(`- Exact purchase subtotal (priced lines): **${formatMoney(t.purchaseSubtotal)}**${plan.purchases.some((p) => p.unitPrice === null) ? ' — excludes lines with unknown prices, which must be completed before relying on this total' : ''}`);
  out.push(`- Contingency (${project.preferences.contingencyPct}% of subtotal): ${formatMoney(t.contingency)}`);
  out.push(`- Estimated sales tax (${project.preferences.taxRatePct}% placeholder): ${formatMoney(t.tax)}`);
  out.push(`- **${plan.unmakeable.length || plan.purchases.some(p=>p.unitPrice===null) ? "Estimated checkout of known priced items (incomplete)" : "Estimated store checkout (cash)"}: ${formatMoney(t.grandTotal)}**`);
  out.push(`- Budget: ${formatMoney(t.budget)}; ${plan.unmakeable.length || plan.purchases.some(p=>p.unitPrice===null) ? "remaining budget unresolved (incomplete allocation/prices)" : `remaining: **${formatMoney(t.budgetRemaining)}**`}`);
  out.push(`- Value of shop stock consumed at replacement cost: ${formatMoney(t.stockValueUsed)} (not cash outlay)`);
  out.push(plan.purchaseComparison?.complete === false ? `- All-new comparison incomplete — ${plan.purchaseComparison.reasons.join("; ")}. Do not rely on a numeric savings estimate.` : `- Buying everything new instead would cost about ${formatMoney(t.allNewCost)}; **cash saved by using inventory: ${formatMoney(t.cashSavings)}**`);
  out.push(`- Inventory coverage: sheet yield ${t.sheetYieldPct.toFixed(1)}%, linear yield ${t.linearYieldPct.toFixed(1)}%; sheet regions ${plan.sheetBins.length}, linear regions ${plan.linearBins.length}.`, '');
  // Pre-departure
  const longest = Math.max(0, ...plan.linearBins.filter(b=>b.source==='purchase').map(b=>b.length));
  const transport: string[] = [];
  const boughtSheets = plan.sheetBins.filter(b=>b.source==='purchase');
  if (boughtSheets.length) transport.push(`Largest purchased sheet dimensions: \${Math.max(...boughtSheets.map(b=>b.width)).toFixed(3)} in wide, \${Math.max(...boughtSheets.map(b=>b.length)).toFixed(3)} in long (maximums may be different sheets). Confirm vehicle capacity, secure transport and weather protection or arrange delivery.`);
  if (longest > 96) transport.push(`Longest lumber item is ${longest / 12} ft (${longest} in) — confirm vehicle length/rack and flag any overhang.`);
  const heavy = plan.purchases.filter((p) => /shingle|concrete|sheet|plywood|OSB|door/i.test(p.name)).map((p) => `${p.name} ×${p.packsToBuy}`);
  if (heavy.length) transport.push(`Heavy/bulky items: ${heavy.slice(0, 5).join('; ')} — bring help or arrange delivery; check vehicle payload.`);
  out.push('### Pre-departure summary', '');
  out.push(`- Unresolved prices: ${plan.purchases.filter((p) => p.unitPrice === null).length} line(s). Estimated (not live verified) prices: ${plan.purchases.filter((p) => p.priceConfidence !== 'verified').length} line(s).`);
  out.push(`- Stock freshness: live availability not queried; ${plan.purchases.filter((p) => p.availability === 'unknown' || !p.availabilityCheckedAt).length} line(s) need store confirmation. Product identity without a price is labeled separately (see catalog entries verified 2026-12-27).`);
  out.push(`- Transport: ${transport.length ? transport.join(' ') : 'No special transport issue identified from the purchase lines.'}`);
  out.push(`- Extra-trip risks: substitute out-of-stock sheet/board products only after rerunning the cut check; verify actual sheet dimensions and thickness before cutting; confirm door handing/rough opening if a shed door is purchased.`, '');
  out.push('### Inventory used (deducted only when you explicitly apply usage)', '');
  if (!plan.stockUsage.length) out.push('_No shop inventory consumed._');
  for (const u of plan.stockUsage) out.push(`- ${u.name} — used ${u.usedQty} ${u.unit}${u.usedQty === 1 ? '' : 's'} of ${u.beforeQty} (${u.afterQty} left); value ${formatMoney(u.valueUsed)}; supplies: ${u.usedBy.map((x) => `${x.label} ×${x.qty}`).join('; ')}`);
  out.push('');
  return out;
}

function stepsMarkdown(project: Project, analysis: Analysis): string[] {
  const out: string[] = ['## Illustrated build sequence (instructional draft — verify against approved plans and manufacturer instructions)', ''];
  const done = new Set(project.progress.completedSteps);
  let n = 0;
  for (const s of analysis.scene.steps) {
    n++;
    out.push(`### ${n}. ${s.title} ${done.has(s.id) ? '✅ (marked complete)' : ''}`);
    out.push(`${s.instruction}`);
    out.push(`- **Module:** ${s.componentName}`);
    if (s.partIds.length) out.push(`- **Parts:** ${s.partIds.map((p) => `\`${p.split(':').slice(-1)[0]}\``).join(', ')}`);
    if (s.tools.length) out.push(`- **Tools:** ${s.tools.join(', ')}`);
    if (s.hardware.length) out.push(`- **Hardware / consumables:** ${s.hardware.join(', ')}`);
    if (s.dependsOn?.length) out.push(`- **Depends on steps:** ${s.dependsOn.map((d) => d.split(':').slice(-1)[0]).join(', ')}`);
    if (s.checkMeasurement) out.push(`- **Check measurement:** ${s.checkMeasurement}`);
    if (s.temporarySupport) out.push(`- **Temporary support:** ${s.temporarySupport}`);
    if (s.reviewPoint) out.push('- **Review / hold point:** do not cover or load until checked (qualified reviewer where required).');
    if (s.caution) out.push(`- **Caution:** ${s.caution}`);
    out.push('');
  }
  return out;
}


function buildUpMarkdown(project: Project, analysis: Analysis): string[] {
  const b = analysis.buildUp;
  if (!b) return [];
  const out: string[] = [];
  out.push('## Floor / finish buildup, locks and opening clearance', '');
  out.push(`**Plain-language answer:** ${b.plainLanguage}`, '');
  out.push(`- **Finished floor above base datum:** ${b.baselineTotalIn.toFixed(3)} → **${b.totalIn.toFixed(3)} in** (${b.deltaIn >= 0 ? '+' : ''}${b.deltaIn.toFixed(3)} in). Compressible finish ${b.compressibleTotalIn.toFixed(3)} in; structural support ${b.structuralSupportIn.toFixed(3)} in.`);
  out.push(`- **Lock states:** base datum = ${project.buildUp?.locks.baseDatum}; finished floor = ${project.buildUp?.locks.finishedFloor}${project.buildUp?.locks.targetFinishedIn !== undefined ? ` at ${project.buildUp.locks.targetFinishedIn.toFixed(3)} in` : ''}. Finished-floor lock evaluation: **${b.finishedElevationStatus.toUpperCase()}**${b.conflicts.length ? ` — ${b.conflicts.join(' ')}` : ''}.`);
  out.push(`- **Opening (${b.affected.openingName}):** ${b.door.status.toUpperCase()}. Initial gap ${b.door.initialGapIn.toFixed(4)} in; gap after ${b.door.gapAfterIn.toFixed(4)} in; interference **${b.door.interferenceIn.toFixed(4)} in**${b.door.trimHeightNeededIn !== null ? `; trim/raise needed ${b.door.trimHeightNeededIn.toFixed(4)} in` : ''}.`);
  out.push(`- **If finish stops at the opening boundary:** gap stays ${b.door.boundaryGapAfterIn.toFixed(4)} in; interference ${b.door.boundaryInterferenceIn.toFixed(4)} in. ${b.door.boundaryMessage}`);
  out.push(`- **Exterior datum (${b.exterior.status.toUpperCase()}):** ${b.exterior.message}`);
  out.push(`- **Trim scope:** ${b.affected.scope} Opening/threshold trim: ${b.affected.trimAtOpeningIn !== null ? `${b.affected.trimAtOpeningIn.toFixed(4)} in` : 'none'}; exterior panel height delta: ${b.affected.panelTrimIn.toFixed(4)} in; trim all the way around = **${b.affected.perimeterTrimAround ? 'YES' : 'NO'}**.`);
  out.push(`- **Finish suitability (separate from dimensions):** ${b.door.moistureSuitability}`);
  out.push('', '### Layer arithmetic (bottom → top)', '', '| Layer | Evidence/source | Baseline (in) | After (in) | Delta (in) | Bottom → top after (in) |', '|---|---|---:|---:|---:|---|');
  const byId = new Map(b.baselineLayers.map((l) => [l.id, l]));
  for (const l of b.layers) {
    const base = byId.get(l.id);
    out.push(`| ${l.name} | ${l.source}${l.evidence ? ` — ${l.evidence}` : ''}${l.compressible ? ' (compressible)' : ''} | ${base ? base.thicknessIn.toFixed(4) : '—'} | ${l.thicknessIn.toFixed(4)} | ${base ? (l.thicknessIn - base.thicknessIn).toFixed(4) : '—'} | ${l.bottomIn.toFixed(4)} → ${l.topIn.toFixed(4)} |`);
  }
  out.push(`| **Total** |  | **${b.baselineTotalIn.toFixed(4)}** | **${b.totalIn.toFixed(4)}** | **${b.deltaIn.toFixed(4)}** |  |`, '');
  if (b.fixes.length) {
    out.push('### Practical ways forward (preview before committing)', '');
    for (const f of b.fixes) out.push(`- **${f.label}**${f.feasible ? '' : ' — not feasible as modeled'}: ${f.description}${f.requires ? ` Requires: ${f.requires}.` : ''}${f.costImpact ? ` Cost: ${f.costImpact}.` : ''}`);
    out.push('');
  }
  out.push('_Exact section drawing with before/after reference lines is included in the drawing set / print HTML._', '');
  return out;
}

function envelopeMarkdown(project: Project, analysis: Analysis): string[] {
  const e = analysis.envelope;
  if (!e) return [];
  const out: string[] = ['## Water management, air, insulation and containment (screening only)', ''];
  out.push(`- **Intended use:** ${e.use} (${e.conditioned ? 'conditioned / intermittently conditioned' : 'unconditioned'}); status **${e.status}**. ${e.plainLanguage}`);
  out.push('- **Limits:** ' + e.thermalSummary.limits.join(' '));
  out.push('- **Assumptions:** ' + e.assumptions.join(' | '));
  out.push('- **Missing / unresolved inputs:** ' + (e.missingInputs.join('; ') || 'none listed') + '.');
  if (e.systems.length) {
    out.push('', '### Thermal screening by area-weighted parallel paths (never an average of R-values)', '');
    out.push('U_path and R are in h·ft²·°F/Btu (R) and Btu/(h·ft²·°F) (U). Whole-assembly R = 1/U; clear-cavity R is shown separately and is not the whole-assembly value.', '');
    out.push('| System | Whole R | Clear-cavity R | Framing-path R | Missing-insulation path R | U | Framing fraction | Cavity coverage | Condensing surface °F | Interior dew point °F | Risk |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
    for (const s of e.systems) out.push(`| ${s.label} | ${s.wholeAssemblyR.toFixed(2)} | ${s.centerOfCavityR.toFixed(2)} | ${s.framePathR.toFixed(2)} | ${s.missingPathR.toFixed(2)} | ${s.areaWeightedU.toFixed(4)} | ${s.framingSharePct.toFixed(1)}% | ${(s.cavityCoverage * 100).toFixed(0)}% | ${s.condensingSurfaceTempF ?? '-'} | ${s.interiorDewPointF ?? '-'} | ${s.condensingRisk} |`);
    for (const s of e.systems) {
      out.push('', `#### ${s.label} layers (listed exterior → interior for wall/roof; floor stack order in table below)`, '');
      out.push('| Layer | Role | Present | Thickness in | R | Perms | Coverage | Purchase quantity | Notes |', '|---|---|---|---:|---:|---:|---:|---|---|');
      for (const l of s.layers) out.push(`| ${l.name} | ${l.role}${l.cavity ? ' (cavity)' : ''} | ${l.present ? 'yes' : 'REMOVED'} | ${l.thicknessIn.toFixed(3)} | ${l.rValue.toFixed(2)} | ${l.perms === null ? 'UNKNOWN' : l.perms} | ${l.coveragePct.toFixed(0)}% | ${l.purchaseKey ? `${l.purchaseKey} × ${l.quantity ?? '?'}` : 'existing / none'} | ${l.notes.join(' ')} |`);
      out.push('', `- Drying / vapor: ${s.dryingAssessment}`);
      for (const m of s.messages) out.push(`- ${m}`);
      if (s.unsupported.length) out.push(`- Unsupported/unresolved: ${s.unsupported.join('; ')}`);
    }
  }
  if (e.routes.length) {
    out.push('', '### Traced water routes (geometry/defect screening — not fluid simulation or watertightness test)', '');
    for (const r of e.routes) {
      out.push(`#### ${r.name} — ${r.status.toUpperCase()}`, '');
      for (const st of r.steps) out.push(`- **${st.label}** — ${st.status.toUpperCase()}: ${st.detail}`);
      out.push(`- **Exit / unresolved destination:** ${r.exit}`, '');
    }
  }
  const p = e.planter;
  if (p) {
    out.push('', `### ${p.kind === 'deck-box' ? 'Deck box' : 'Planter'} containment modes — intentional water vs leakage`, '');
    out.push(`- **Active mode:** ${p.mode}; **gross interior volume:** ${p.grossVolumeCuFt.toFixed(2)} cu ft; **net standing reservoir:** ${p.netReservoirGal.toFixed(1)} gal; **retained-water equivalent:** ${p.waterRetainedGal.toFixed(1)} gal.`);
    out.push(`- **Overflow top above floor:** ${p.topOfOverflowAboveFloorIn.toFixed(2)} in; **freeboard below rim:** ${p.freeboardIn.toFixed(2)} in; **reservoir depth:** ${p.reservoirDepthIn.toFixed(2)} in; **medium depth:** ${p.mediumDepthIn.toFixed(2)} in.`);
    out.push(`- **Loaded weight (wet):** ${p.totalWetLb.toFixed(0)} lb = structure ${p.structureWeightLb.toFixed(0)} + wet medium ${p.wetMediaLb.toFixed(0)} + gravel ${p.gravelLb.toFixed(0)} + retained water ${p.waterLb.toFixed(0)} lb. Water capacity does not prove structural adequacy.`);
    out.push(`- **Wet zone:** ${p.wetZone}. **Liner:** ${p.liner}. **Compatibility:** ${p.compatibility}. **Nominal drainage/open area:** ${p.drainageAreaSqIn.toFixed(1)} sq in (geometry estimate only).`);
    out.push('', '| Comparison mode | Net reservoir gal | Wet load lb | Suitability / warning |', '|---|---:|---:|---|');
    for (const c of p.comparisons) out.push(`| ${c.label}${c.mode === p.mode ? ' (active)' : ''} | ${c.netReservoirGal.toFixed(1)} | ${c.totalWetLb.toFixed(0)} | ${c.suitable}. ${c.warnings} |`);
    for (const m of p.messages) out.push(`- ${m}`);
  }
  if (e.accessories.length) {
    out.push('', '### Required water-management / containment accessories', '');
    for (const a of e.accessories) out.push(`- ${a.present ? 'IN TAKEOFF' : 'MISSING'} — \`${a.key}\` × ${a.qty}: ${a.reason}`);
  }
  if (e.physical?.present) {
    const ph = e.physical;
    out.push('', '### Physical envelope inspection - findings derived from geometry (no preset defect switches)', '');
    out.push('Evidence classes: **inferred** = computed from wall/opening/insulation/obstruction/lap/eave rectangles; **unsupported** = obligation requiring product/site/code review (not established by geometry); **measured/user** = supplied observation. These checks are screening only - they are not a hydraulic, condensation, watertightness or code simulation.', '');
    out.push('| Wall | Gross sq in | Openings sq in (excluded) | Net sq in | Installed sq in | Missing sq in | Coverage % | Blocked weep width in | Unsealed air gap sq in |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const w of ph.walls) out.push(`| ${w.name} | ${w.grossAreaSqIn.toFixed(1)} | ${w.openingAreaSqIn.toFixed(1)} | ${w.netAreaSqIn.toFixed(1)} | ${w.installedAreaSqIn.toFixed(1)} | ${w.missingAreaSqIn.toFixed(1)} | ${w.coveragePct.toFixed(1)}% | ${w.blockedDrainWidthIn.toFixed(2)} | ${w.unsealedAirAreaSqIn.toFixed(2)} |`);
    if (ph.findings.length) {
      out.push('', '| Severity | Code | Source | Wall | Finding |', '|---|---|---|---|---|');
      for (const f of ph.findings) out.push(`| ${f.severity} | ${f.code} | ${f.source} | ${f.wallId ?? '-'} | ${f.message.replace(/\|/g, '/')} |`);
    } else {
      out.push('', '- No insulation gap, blocked weep, reverse lap, short lap, unsealed air penetration or pinched/closed eave passage was detected in the physical model. Window/door obligations below still require review if openings exist.');
    }
    if (ph.laps.length) { out.push('', '#### Lap courses', '', '| Lap course | System | Order | Lap in | Required in | Status |', '|---|---|---|---:|---:|---|'); for (const l of ph.laps) out.push(`| ${l.label} | ${l.system} | ${l.order} | ${l.lapIn} | ${l.requiredLapIn} | ${l.status} |`); }
    if (ph.eave.length) { out.push('', '#### Eave ventilation passages', '', '| Passage | Required open in | Blocked in | Open in | Blocked segments |', '|---|---:|---:|---:|---|'); for (const ev of ph.eave) out.push(`| ${ev.name} | ${ev.requiredOpenWidthIn.toFixed(2)} | ${ev.blockedWidthIn.toFixed(2)} | ${ev.openWidthIn.toFixed(2)} | ${ev.blockedSegments.map((sg) => `${sg.startIn}..${sg.endIn} in`).join(', ') || 'none'} |`); }
    const openingsAll = ph.walls.flatMap((w) => w.openings.filter((o) => o.kind === 'window' || o.kind === 'door').map((o) => ({ wall: w.name, o })));
    if (openingsAll.length) {
      out.push('', '#### Window / door opening obligations (review-required - geometry does not approve framing or weatherproofing)', '');
      for (const { wall, o } of openingsAll) out.push(`- **${wall} - ${o.label}** (${o.kind}, area ${o.areaSqIn.toFixed(1)} sq in excluded from net insulation): framing - ${o.framingObligations.join('; ')}; weatherproofing - ${o.weatherObligations.join('; ')}. Status: ${o.status}.`);
    }
  }
  out.push('');
  return out;
}

function connectionsMarkdown(project: Project, analysis: Analysis): string[] {
  const evals = analysis.connections ?? [];
  if (!evals.length) return [];
  const out: string[] = [];
  out.push('## Connection library — what goes where, how many, with which tool, before what, and why', '');
  out.push('Every check below is scoped. A missing/unresolved rule is never a pass; one unresolved connector stays visible even if all other checks pass. Tabulated capacities are allowable (ASD) values unless stated and never equal project approval.', '');
  for (const ev of evals) {
    out.push(`### ${ev.name} — **${ev.status.toUpperCase()}**`, '');
    out.push(`- **Product / schedule:** ${ev.productModel ?? 'no verified product'} — ${ev.scheduleLabel ?? 'no applicable schedule'}${ev.scheduleId ? ` (\`${ev.scheduleId}\`)` : ''}.`);
    out.push(`- **Members:** ${ev.carriedFormatted ?? '-'} carried; ${ev.supportFormatted ?? '-'} support.`);
    out.push(`- **Demand basis:** ${ev.demandBasis ?? 'not established'}.`);
    if (ev.demandLb !== undefined) out.push(`- **Demand / capacity / utilization (governing checked case):** ${ev.demandLb.toFixed(1)} lb vs ${ev.capacityLb !== undefined ? `${ev.capacityLb.toFixed(1)} lb` : 'not established'}${ev.utilizationPct !== undefined ? ` — ${ev.utilizationPct.toFixed(1)}%` : ''}.`);
    out.push('', '#### Checks', '', '| Status | Check | Evidence / calculation |', '|---|---|---|');
    for (const c of ev.checks) out.push(`| **${c.status.toUpperCase()}** | ${c.title} | ${c.detail.replace(/\|/g, '/')} |`);
    out.push('');
    out.push('#### Connection card', '');
    out.push(`- **What goes where:** ${ev.card.whatGoesWhere}`);
    out.push(`- **How many:** ${ev.card.howMany}`);
    out.push(`- **Tool:** ${ev.card.tool}`);
    out.push(`- **Before what / installation sequence & inspection:** ${ev.card.sequence}`);
    out.push(`- **Why / load basis:** ${ev.card.why}`);
    out.push(`- **Limits / substitutions:** ${ev.card.limits}`);
    if (ev.takeoff.length) {
      out.push('', '#### Fastener and hanger takeoff (per connection → total)', '', '| Group | Exact model | Spec | Per connection | Connections | Total |', '|---|---|---|---:|---:|---:|');
      for (const t of ev.takeoff) out.push(`| ${t.group} | ${t.model} | ${t.spec} | ${t.qtyPerConnection} | ${t.connectionCount} | ${t.totalQty} ${t.unit}${t.totalQty === 1 ? '' : 's'} |`);
    }
    if (ev.packages.length) {
      out.push('', '**Retail package rounding / observed-or-unknown pricing:**', '');
      for (const p of ev.packages) out.push(`- ${p.packs} × ${p.label} [${p.catalogKey}] — need ${p.unitsNeeded} units; pack qty ${p.packQty}; unit price ${p.unitPrice === null ? 'UNKNOWN' : `$${p.unitPrice.toFixed(2)}`} (${p.priceConfidence}); extended ${p.extended === null ? 'UNKNOWN — excluded from known totals, never treated as free' : `$${p.extended.toFixed(2)}`}.`);
    }
    out.push('', '**Tools / bits needed:** ' + ev.tools.join('; '), '');
    out.push('#### Sources consulted for this connection', '');
    for (const sid of ev.sources) {
      const src = CONNECTION_SOURCES.find((x) => x.id === sid);
      if (src) out.push(`- **${src.title}** — ${src.issuer}. Retrieved ${src.retrieved}${src.edition ? `; ${src.edition}` : ''}${src.location ? `; ${src.location}` : ''}. <${src.url}>  \n  Used for: ${src.usedFor}  \n  Limits: ${src.limits}`);
    }
    out.push('');
  }
  out.push('### Source/conflict register for the connection library', '');
  for (const src of CONNECTION_SOURCES) out.push(`- \`${src.id}\` — ${src.title}. ${src.issuer}. ${src.retrieved}. <${src.url}>`);
  out.push('', '**Resolved conflicts / conservative choices:** nail schedule uses the downloaded face-mount PDF (roof 1,060 lb DF/SP) rather than a 1,070 lb web snippet; #9 SD screw schedule uses ESR-3096 floor 990 / snow 1,140 / roof 1,240 / uplift 1,180 lb rather than higher live-web values (1,105 / 1,270 / 1,380). Higher #10 SD10212 values are excluded. Retail prices are observed listing snapshots, not checkout quotes; local store stock was not retrieved. No manufacturer acceptance is inferred from a similar part, length, penny size or generic "structural" label.', '');
  return out;
}

function sourcingLedgerMarkdown(analysis: Analysis): string[] {
  const out: string[] = ['### Material sourcing ledger (every cut part and hardware line resolves to stock, owned, or purchase)', ''];
  out.push('| Part / module | Description | Qty | Stock | Purchase | Purchase item / stock regions |', '|---|---|---:|---:|---:|---|');
  for (const r of analysis.inventory.cutList) {
    out.push(`| ${r.componentName} | ${r.description} | ${r.qty} | ${r.fromStock} | ${r.fromPurchase} | ${r.purchaseKey}; ${r.bins.slice(0, 2).join(', ')}${r.bins.length > 2 ? ` (+${r.bins.length - 2})` : ''} |`);
  }
  out.push('');
  out.push('| Hardware / item requirement | Needed | From stock | Owned qty applied | Still to buy | Unit | Supplies |', '|---|---:|---:|---:|---:|---|---|');
  for (const it of analysis.inventory.itemRequirements) out.push(`| ${it.name} | ${it.qtyNeeded} | ${it.stockUsed} | ${it.ownedApplied ?? 0} | ${it.buyQty} | ${it.unit} | ${it.suppliedParts.map((x) => x.slice(0, 80)).join('; ')} |`);
  const rejected = analysis.inventory.allocationRejections ?? [];
  if (rejected.length) {
    out.push('', '### Rejected / skipped stock — compatibility is checked BEFORE best-fit optimization', '');
    out.push('Cheap or tempting stock is deliberately rejected when material, actual section/thickness, length, grade, treatment, exposure or strength axis is incompatible. A larger profile is never silently ripped/planed; that requires an explicit resaw transformation with tool, kerf and remnant plan.', '');
    out.push('| Skipped stock copy | Kind | Reason | Affected cut units |', '|---|---|---|---|');
    for (const r of rejected.slice(0, 40)) out.push(`| ${r.name} (${r.stockId}) | ${r.kind} | ${r.reason} | ${r.partIds.length} unit(s) |`);
    if (rejected.length > 40) out.push(`| … ${rejected.length - 40} more rejected stock/part combinations | | See analysis.json allocationRejections | |`);
  }
  out.push('', '_Stock-covered parts that need no purchase (for example floor deck panels cut from shop plywood) are listed above and in the cut list. A single purchase line for 1 board/package can cover multiple units after shop stock is consumed (for example 3 skids = 2 from stock + 1 bought); read the Stock and Purchase columns together before assuming an omission._', '');
  return out;
}

function physicalMarkdown(summary?: string[]): string[] {
  if (!summary?.length) return [];
  return ['## Physical journal / as-built record (independent of design undo)', '', ...summary, ''];
}

function guillotineMarkdown(analysis: Analysis): string[] {
  const bins = analysis.inventory.sheetBins.filter((b) => b.cutPlan);
  if (!bins.length) return [];
  const out: string[] = ['### Physical sheet cutting order (full straight cuts / guillotine) - separate from allocator cutOrder', ''];
  out.push('Each plan is derived from the actual placed rectangles: cuts run straight across the remaining piece, each cut removes a kerf band, pieces are trimmed to finished size, and factory edges are only retained where a piece touches the stock edge. A placement that packs but is interlocked is reported as NOT producible; where a same-sheet guillotine-cuttable arrangement was found it was adopted and labelled re-arranged. This is a geometric saw-feasibility screen, not a machine program - confirm saw support, blade width and grain.', '');
  const feasible = bins.filter((b) => b.cutPlan!.feasible).length;
  out.push(`- Summary: **${feasible} of ${bins.length}** sheet stock copies producible by full straight cuts; ${bins.filter((b) => b.cutPlan!.source === 'alternative-layout').length} re-arranged from an interlocked allocator placement; ${bins.filter((b) => !b.cutPlan!.feasible).length} blocked as allocated.`, '');
  out.push('| Sheet stock | Pieces | Feasible | Arrangement | Cuts | Split | Trim | Note / reason |', '|---|---:|---|---|---:|---:|---:|---|');
  for (const b of bins) {
    const p = b.cutPlan!;
    out.push(`| ${b.label.replace(/\|/g, '/')} | ${b.placements.length} | ${p.feasible ? 'YES' : '**NO**'} | ${p.source === 'alternative-layout' ? 're-arranged' : 'original placement'} | ${p.cuts.length} | ${p.splitCutCount} | ${p.trimCutCount} | ${(p.feasible ? p.note : (p.reason ?? '')).replace(/\|/g, '/')} |`);
  }
  for (const b of bins) {
    const p = b.cutPlan!;
    out.push('', `#### ${b.label.replace(/\|/g, '/')} - ${p.feasible ? `${p.cuts.length} cut(s)` : 'NOT producible as placed'}`, '');
    if (!p.feasible) { out.push(`- ${p.reason ?? 'Layout is interlocked.'}${p.blockingPieceIds?.length ? ` Blocking piece IDs: ${p.blockingPieceIds.join(', ')}.` : ''}`); continue; }
    if (p.cuts.length === 0) { out.push('- Full-sheet intact piece - no cuts required.'); continue; }
    out.push('| # | Type | Axis | Fence / cut at (in) | Kerf (in) | Remaining piece before | Cut from | Note |', '|---:|---|---|---:|---:|---|---|---|');
    for (const c of p.cuts) out.push(`| ${c.order} | ${c.kind} | ${c.axis === 'vertical' ? 'rip (vertical)' : 'crosscut (horizontal)'} | ${c.cutStartIn.toFixed(3)} | ${c.kerfIn.toFixed(3)} | ${c.regionBefore.w.toFixed(2)} x ${c.regionBefore.h.toFixed(2)} at (${c.regionBefore.x.toFixed(2)}, ${c.regionBefore.y.toFixed(2)}) | ${c.axis === 'vertical' ? 'x' : 'y'} = ${c.cutStartIn.toFixed(3)} in from factory edge | ${c.note.replace(/\|/g, '/')} |`);
    const edges = Object.entries(p.factoryEdges).filter(([, v]) => v.length > 0).map(([k, v]) => `${k}: ${v.join(', ')}`);
    if (edges.length) out.push('', `- Retained factory edges: ${edges.join('; ')}.`);
    if (p.leftoverRegions.length) out.push(`- Trim waste / potential offcut strips: ${p.leftoverRegions.map((r) => `${r.w.toFixed(2)} x ${r.h.toFixed(2)} in`).join(', ')}. None is reusable stock until measured and salvaged in the journal.`);
  }
  out.push('');
  return out;
}

export function buildReportMarkdown(project: Project, analysis: Analysis, opts: { physicalSummary?: string[] } = {}): string {
  const out: string[] = [];
  out.push(`# BuildWorks report — ${project.name}`, '');
  out.push(`**Revision ${project.revisionNumber} · ${categoryName(project.category)} · generated ${new Date(analysis.generatedAt).toLocaleString()} · DRAFT — NOT FOR CONSTRUCTION**`, '');
  out.push(`> ${analysis.deliverables.headline}`, '');
  out.push('## What this package is suitable for', '', ...statusLine(project, analysis), '');
  out.push('## Independent project statuses', '', '| Status | State | Summary | Details |', '|---|---|---|---|');
  for (const st of analysis.statuses) out.push(`| ${st.label} | **${st.state.toUpperCase()}** | ${st.summary} | ${st.details.join(' ')} |`);
  out.push('');
  out.push('## Inputs, constraints and unresolved information', '');
  out.push(`- **Space:** ${formatFtIn(project.space.width)} × ${formatFtIn(project.space.depth)} × ${formatFtIn(project.space.height)} high (${project.space.width} × ${project.space.depth} × ${project.space.height} in).`);
  out.push(`- **Ergonomics:** user height ${project.ergonomics.userHeightIn} in; task ${project.ergonomics.primaryTask}; work-zone depth ${project.ergonomics.workZoneDepthIn} in; dominant hand ${project.ergonomics.dominantHand}.`);
  out.push(`- **Intended loads:** work surface ${project.loads.topLoadLb} lb; shelf ${project.loads.shelfLoadLb} lb; drawer ${project.loads.drawerLoadLb} lb; stored contents ${project.loads.storageLoadLb} lb; equipment ${project.loads.enclosureEquipmentLb} lb; wall hanging ${project.loads.wallLoadLb} lb; roof live ${project.loads.roofLiveLoadPsf} psf; floor live ${project.loads.floorLiveLoadPsf} psf; support bearing ${project.loads.maxBearingPsf} psf.`);
  out.push(`- **Tools marked owned:** ${project.tools.owned.join(', ') || 'none'}.`);
  out.push(`- **Site:** ${project.site.municipality || '(city/town unresolved)'}, ${project.site.county || '(county unresolved)'}, ${project.site.state}; jurisdiction resolved = ${project.site.jurisdictionResolved}.`, '');
  out.push('### Explicit constraints (preserved until edited)', '');
  if (!project.constraints.length) out.push('_No explicit constraint chips recorded._');
  for (const c of project.constraints) out.push(`- **${c.kind.toUpperCase()}** · ${c.label} = \`${typeof c.value === 'object' ? JSON.stringify(c.value) : String(c.value)}\`${c.unit ? ' ' + c.unit : ''} (source: ${c.source})${c.note ? ` — ${c.note}` : ''}`);
  out.push('', '### Assumptions', '');
  for (const a of project.assumptions) out.push(`- **${a.label}:** ${a.value} — _${a.reason}_`);
  out.push('', '### Unknowns / unresolved decisions', '');
  for (const u of project.unknowns) out.push(`- ${u.resolved ? '**[RESOLVED]**' : '**[OPEN]**'} **${u.label}** — ${u.whyItMatters} Resolution needed: ${u.resolution}`);
  out.push('');

  out.push('## Geometry, space and weights', '');
  out.push(`- Top-level modules/nodes: ${analysis.scene.nodeSummaries.length}; evaluated solids: ${analysis.scene.solids.length}; moving/access envelopes: ${analysis.scene.motions.length}; estimated modeled weight: ${formatWeight(analysis.totals.estimatedWeightLb)}; usable footprint (shed or modules): ${analysis.totals.floorAreaSqFt} sq ft.`);
  out.push(`- Evaluated overall extents: ${analysis.scene.bounds ? `x ${analysis.scene.bounds.min[0].toFixed(2)}–${analysis.scene.bounds.max[0].toFixed(2)}, y ${analysis.scene.bounds.min[1].toFixed(2)}–${analysis.scene.bounds.max[1].toFixed(2)}, z ${analysis.scene.bounds.min[2].toFixed(2)}–${analysis.scene.bounds.max[2].toFixed(2)} in` : '—'}.`);
  for (const ns of analysis.scene.nodeSummaries) out.push(`- **${ns.componentName}** (${ns.kind === 'assembly' ? `reusable assembly, ${ns.solidCount} solids` : ns.type}): footprint ${formatFtIn(ns.bounds.max[0] - ns.bounds.min[0])} × ${formatFtIn(ns.bounds.max[2] - ns.bounds.min[2])} × ${formatFtIn(ns.bounds.max[1] - ns.bounds.min[1])} high; weight ${formatWeight(ns.weightLb)}.`);
  if (project.existingObjects.length) {
    out.push('', '### Existing objects designed around', '');
    for (const o of project.existingObjects) out.push(`- **${o.name}** (${o.category}) — ${o.width} W × ${o.depth} D × ${o.height} H in at x=${o.x}, z=${o.z}, elevation ${o.y}, rotation ${o.rotY}°; required clearance F${o.clearance.front}/B${o.clearance.back}/L${o.clearance.left}/R${o.clearance.right}/T${o.clearance.top} in${o.productUrl ? `; product: ${o.productUrl}` : ''}${o.notes ? `; note: ${o.notes}` : ''}`);
  }
  out.push('');
  out.push(...shedSearchMarkdown(project, analysis));
  out.push(...buildUpMarkdown(project, analysis));
  out.push(...envelopeMarkdown(project, analysis));

  out.push('## Validation findings', '');
  out.push(`Counts: **${analysis.counts.errors} errors**, **${analysis.counts.warnings} warnings**, ${analysis.counts.passes} passing, ${analysis.counts.infos} informational.`, '');
  out.push(...issuesMarkdown(analysis.issues));
  out.push(...connectionsMarkdown(project, analysis));

  out.push('## Cutting exceptions and tool capability', '');
  const ce = analysis.cutExceptions;
  out.push(`- Full factory panels left intact: **${ce.fullPanelIntact}** panel part(s).`);
  out.push(`- Full factory panels needing only opening cutout(s): **${ce.fullPanelWithCutout}** part(s) (counted as sheet cuts).`);
  out.push(`- Sheet pieces requiring a crosscut only: ${ce.crosscutSheet}; requiring a longitudinal rip: **${ce.ripSheet}**; diagonal cuts: ${ce.diagonalSheet}; notch cuts: ${ce.notchSheet}; hole cuts: ${ce.holeSheet}.`);
  out.push(`- Total sheet part units requiring any field sheet cut: **${ce.totalFieldSheetCuts}**; linear board cut units: ${ce.linearCuts}.`);
  if (ce.partsRequiringRip.length) out.push(`- Parts requiring a rip: ${ce.partsRequiringRip.join('; ')}`);
  if (ce.byPart.filter((p) => p.requiresSheetCut).length) {
    out.push('', '| Sheet part requiring field cuts | Qty | Operations | Rip? |', '|---|---:|---|---|');
    for (const p of ce.byPart.filter((x) => x.requiresSheetCut)) out.push(`| ${p.label} | ${p.qty} | ${p.cutOps.join(', ')} | ${p.requiresRip ? 'YES' : 'no'} |`);
  }
  out.push('');
  out.push('### Tool requirements', '');
  for (const t of analysis.toolReport.required) out.push(`- ${t.owned ? '✅ owned' : '❌ not owned'} **${t.toolId}** — ${t.reason} (${t.count} reference${t.count === 1 ? '' : 's'})`);
  if (analysis.toolReport.outsourcedCuts.length) out.push(`- Outsourced cuts needed: ${analysis.toolReport.outsourcedCuts.join('; ')}`);
  out.push('');

  out.push(...cutListMarkdown(analysis));
  out.push(...guillotineMarkdown(analysis));
  out.push('### Stock / sheet allocation summary', '');
  for (const b of [...analysis.inventory.sheetBins, ...analysis.inventory.linearBins]) {
    out.push(`- **${b.label}** [${b.source}] — ${b.width.toFixed(3)} × ${b.length.toFixed(3)} in; used ${b.usedArea.toFixed(2)} of ${b.totalArea.toFixed(2)} ${b.kind === 'sheet' ? 'sq in' : 'in'} (${b.yieldPct.toFixed(1)}%)${b.leftoverLength !== undefined ? `; leftover length ${b.leftoverLength.toFixed(3)} in` : ''}; cut order: ${b.kind === 'sheet' ? b.placements.map((p, i) => `#${i + 1} ${p.label} [${p.w.toFixed(3)}×${p.h.toFixed(3)}]`).join('; ') : b.cuts.map((c, i) => `#${i + 1} ${c.label} ${c.length.toFixed(3)} in`).join('; ')}`);
  }
  out.push('');
  out.push(...sourcingLedgerMarkdown(analysis));
  out.push(...purchasingMarkdown(project, analysis));
  out.push(...stepsMarkdown(project, analysis));
  out.push(...physicalMarkdown(opts.physicalSummary));

  out.push('## Regulatory and source notes', '');
  out.push('These sources were consulted for context and are not a legal opinion, permit determination, or quotation from the adopted code:', '');
  for (const s of OFFICIAL_SOURCES) out.push(`- **${s.title}** — ${s.publisher}. Retrieved ${s.retrieved}. <${s.url}>  \n  Used for: ${s.usedFor}  \n  Limits: ${s.limits}`);
  out.push('', SCENARIO_BOUNDS_NOTE, '');
  out.push('## What a local official or qualified engineer still needs to confirm', '');
  const confirm = [
    'City/town and county having jurisdiction, applicable code edition/amendments, permit exemption and inspection requirements.',
    'Zoning setbacks, height/area limits, HOA covenants and intended use (occupied vs. storage; utility/generator operation is not covered).',
    'Site-specific wind, snow, seismic, exposure, soil bearing, drainage and frost depth; continuous load path, connectors, uplift/bracing and anchorage.',
    'Exterior weather barrier, flashing, siding/trim, roof covering/ventilation/ice barrier details, and final door/window product performance.',
    'Product substitutions with actual dimensions, thickness, span rating and load rating; capacity, fit, cost and cut allocation must be rerun after any change.',
    'For structures beyond prescriptive scope, sealed structural engineering and local plan review. This application does not stamp, certify or approve any design.',
  ];
  confirm.forEach((c, i) => out.push(`${i + 1}. ${c}`));
  out.push('');
  out.push('## Limitations and unchecked items', '');
  out.push('- Planning checks use conservative idealized beam deflection/bending, four-caster load sharing, slide class and wall-fastener capacity approximations. They do not replace connection design, lateral analysis, wind uplift, seismic, fatigue or fire review.');
  out.push('- The shed solver supports gable roofs only in this build; single-slope roofs, decks, ICF structures and houses are not implemented (roadmap items).');
  out.push('- Wall sheathing/siding corner and trim coverage tolerances (0.875 in scenario allowance) must be verified for final cladding/trim; OSB actual size is modeled as 47-7/8 × 95-7/8 in for spacing.');
  out.push('- Live retailer pricing and store stock are not available through this application; sample prices are estimates and verified product identities carry no captured price unless you enter one.');
  out.push('- Always follow tool manuals, material manufacturer instructions, local codes and safe work practices. Review hold points with a qualified person before covering or loading.');
  out.push('', `_End of report — rev ${project.revisionNumber} — BuildWorks_`, '');
  return out.join('\n');
}

export function shoppingChecklistMarkdown(project: Project, analysis: Analysis): string {
  const lines: string[] = [];
  lines.push(`# One-trip store checklist — ${project.name} (rev ${project.revisionNumber})`, '', `Store: ${project.preferences.store} · DRAFT — confirm prices and stock before travel.`, '');
  lines.push(...statusLine(project, analysis), '');
  const byDept = new Map<string, PurchaseLine[]>();
  for (const p of analysis.inventory.purchases) {
    const arr = byDept.get(p.department) ?? [];
    arr.push(p);
    byDept.set(p.department, arr);
  }
  if (!byDept.size) lines.push('**No purchase lines in the calculated draft.** Check unresolved allocation/quantity and physical holds; an empty list is not proof of a complete design.', '');
  for (const [dept, list] of byDept) {
    lines.push(`## ${dept}`, '');
    for (const p of list) {
      const prog = project.progress.shopping[p.requestedKey] ?? {};
      lines.push(`- [ ] ${p.packsToBuy} × ${p.name} — ${p.priceConfidence === 'verified' ? moneyOrUnknown(p.unitPrice) : `sample est. ${moneyOrUnknown(p.unitPrice)}`} each → ${moneyOrUnknown(p.extended)}${p.productNumber ? ` · #${p.productNumber}` : ' · product # TBC'}${p.sourceUrl ? ` · ${p.sourceUrl}` : ''}`);
      lines.push(`  - For: ${p.suppliedParts.map((s) => `${s.label} ×${s.qty}`).join('; ')}`);
      lines.push(`  - Status: ${prog.owned ? 'owned' : 'to buy'}, ${prog.packed ? 'packed' : 'not packed'}, ${prog.unavailable ? 'store unavailable' : `availability ${p.availability}`}${prog.substituted ? ', substituted' : ''}`);
    }
    lines.push('');
  }
  lines.push('## Totals', '');
  const t = analysis.inventory.totals;
  const incomplete = analysis.inventory.unmakeable.length > 0 || analysis.inventory.purchases.some(p=>p.unitPrice===null);
  lines.push(`- Priced subtotal: ${formatMoney(t.purchaseSubtotal)} (unknown-price lines excluded and flagged)`, `- Contingency: ${formatMoney(t.contingency)} · Tax placeholder: ${formatMoney(t.tax)}`, `- Estimated checkout of ${incomplete?'known items only':'all priced items'}: ${formatMoney(t.grandTotal)} · Budget remaining: ${incomplete?'unresolved until all items and prices are known':formatMoney(t.budgetRemaining)}`, '');
  lines.push('## Do not forget', '', '- Confirm live prices/stock at your store; sample estimates are not live quotes.', '- Heavy/bulky items: sheet goods, shingles, concrete, door. Bring help, straps and weather protection or arrange delivery.', '- Verify actual sheet/board dimensions and thickness before cutting. Do not substitute sheet goods without rerunning the cut check.', '');
  return lines.join('\n');
}

export function cutListCsv(analysis: Analysis): string {
  const header = ['part_id', 'module', 'description', 'stock_kind', 'material', 'thickness_in', 'nominal', 'width_in', 'length_in', 'qty', 'cut_ops', 'from_stock', 'from_purchase', 'purchase_key', 'stock_region_ids', 'notes', 'revision', 'release_status'];
  const rows = analysis.inventory.cutList.map((r) => [r.partId, r.componentName, r.description, r.kind, r.material, r.thickness ?? '', r.nominal ?? '', r.width, r.length, r.qty, r.cutOps.join('+'), r.fromStock, r.fromPurchase, r.purchaseKey, r.bins.join('|'), r.note ?? '', analysis.revisionNumber, 'DRAFT - NO FABRICATION RELEASE']);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function shoppingCsv(project: Project, analysis: Analysis): string {
  const header = ['department', 'item_key', 'requested_key', 'name', 'supplier', 'product_number', 'source_url', 'price_each', 'price_confidence', 'qty_needed', 'stock_used', 'own_shortfall_after_stock_owned', 'shortfall', 'pack_qty', 'packs_to_buy', 'units_bought', 'extended', 'availability', 'availability_checked', 'owned', 'packed', 'unavailable', 'substituted', 'modules', 'supplies_parts', 'notes', 'sourcing', 'revision', 'release_status'];
  const rows: unknown[][] = analysis.inventory.purchases.map((p) => {
    const prog = project.progress.shopping[p.requestedKey] ?? {};
    return [p.department, p.catalogKey, p.requestedKey, p.name, p.supplier, p.productNumber ?? '', p.sourceUrl ?? '', p.unitPrice ?? '', p.priceConfidence, p.qtyNeeded, p.stockUsed, p.ownedApplied ?? 0, p.shortfall, p.packQty, p.packsToBuy, p.unitsBought, p.extended ?? '', p.availability, p.availabilityCheckedAt ?? '', !!prog.owned, !!prog.packed, !!prog.unavailable, !!prog.substituted || !!p.substitution, p.moduleNames.join('; '), p.suppliedParts.map((s) => `${s.label} x${s.qty}`).join('; '), (p.notes ?? []).join(' '), p.substitution ? 'purchase (substituted)' : p.stockUsed > 0 ? 'purchase + shop stock' : 'purchase'];
  });
  // Stock-covered cut parts (for example floor deck panels cut from shop plywood) and fully stock/owned-covered
  // hardware are listed explicitly with zero packs and zero extended cost, so the exported shopping CSV reconciles
  // to what is actually in the BOM instead of looking as if those items were forgotten.
  for (const r of analysis.inventory.cutList) {
    if (r.fromPurchase !== 0 || r.fromStock <= 0) continue;
    rows.push(['Stock-covered material', r.purchaseKey, r.purchaseKey, `${r.description} (${r.componentName})`, 'Shop inventory', '', '', '', 'n/a', r.fromStock, r.fromStock, 0, 0, 1, 0, 0, 0, 'n/a', '', false, false, false, false, r.componentName, `${r.description} x${r.fromStock}`, `No purchase needed: ${r.fromStock} covered from shop stock region(s): ${r.bins.join(', ')}. ${r.note ?? ''}`.trim(), 'stock-covered part (no buy)']);
  }
  for (const it of analysis.inventory.itemRequirements) {
    if (it.buyQty > 1e-6) continue;
    if (it.stockUsed <= 0 && (it.ownedApplied ?? 0) <= 0) continue;
    rows.push(['Stock/owned-covered hardware', it.itemKey, it.itemKey, it.name, 'Shop inventory / owned', '', '', '', 'n/a', it.qtyNeeded, it.stockUsed, it.ownedApplied ?? 0, 0, 1, 0, 0, 0, 'n/a', '', false, false, false, false, it.moduleNames.join('; '), it.suppliedParts.join('; '), `No purchase needed: ${it.stockUsed} from shop stock${(it.ownedApplied ?? 0) > 0 ? ` and ${it.ownedApplied} from explicitly owned quantity` : ''}.`, 'stock/owned-covered hardware (no buy)']);
  }
  return [header, ...rows.map(r => [...r, project.revisionNumber, 'DRAFT - NO SHOPPING RELEASE'])].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function cutMapCsv(analysis: Analysis): string {
  const header = ['stock_region_id', 'source', 'stock_label', 'stock_kind', 'stock_width_in', 'stock_length_in', 'material', 'order', 'cut_unit_id', 'part_id', 'description', 'module', 'x_in', 'y_in', 'width_in', 'height_in', 'rotated', 'length_in', 'cut_ops', 'revision', 'release_status'];
  const rows: unknown[][] = [];
  for (const b of analysis.inventory.sheetBins) b.placements.forEach((p, i) => rows.push([b.id, b.source, b.label, 'sheet', b.width, b.length, b.material, i + 1, p.itemId, p.partId, p.label, p.componentName, p.x, p.y, p.w, p.h, p.rotated, '', p.cutOps.join('+')]));
  for (const b of analysis.inventory.linearBins) b.cuts.forEach((c, i) => rows.push([b.id, b.source, b.label, 'linear', '', b.length, b.material, i + 1, c.itemId, c.partId, c.label, c.componentName, '', '', '', '', '', c.length, '']));
  return [header, ...rows.map(r => [...r, analysis.revisionNumber, 'DRAFT - NO FABRICATION RELEASE'])].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function buildProjectJson(project: Project, analysis: Analysis): string {
  return JSON.stringify(
    {
      format: 'buildworks-project-export',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      project,
      analysisDigest: {
        revisionNumber: analysis.revisionNumber,
        generatedAt: analysis.generatedAt,
        counts: analysis.counts,
        statuses: analysis.statuses,
        deliverables: analysis.deliverables,
        readiness: analysis.readiness,
        inputFingerprint: analysis.inputFingerprint,
        totals: analysis.totals,
        cutExceptions: analysis.cutExceptions,
        toolReport: { ...analysis.toolReport, required: analysis.toolReport.required.filter((r) => !r.owned) },
        shed: analysis.shed ? { ...analysis.shed, candidates: analysis.shed.candidates.slice(0, 12), rejected: analysis.shed.rejected.slice(0, 20) } : undefined,
        buildUp: analysis.buildUp,
        envelope: analysis.envelope,
        connections: analysis.connections,
        issues: analysis.issues,
      },
    },
    null,
    2,
  );
}

/** Lightweight Wavefront OBJ export (boxes only; roof slabs use their rotated bounding boxes). */
export function buildObj(project: Project, analysis: Analysis): string {
  const lines: string[] = ['# BuildWorks OBJ export', `# project: ${project.name}`, `# revision: ${project.revisionNumber}`, `# ${releaseSummary(analysis)}`, '# units: inches; y-up; box approximations for rotated slabs and gables', 'o buildworks'];
  let vi = 1;
  const addBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY = 0, rotZ = 0) => {
    const a = (rotY * Math.PI) / 180, b = (rotZ * Math.PI) / 180;
    const pts: string[] = [];
    for (const ix of [-1, 1]) for (const iy of [-1, 1]) for (const iz of [-1, 1]) {
      let x = (ix * sx) / 2, y = (iy * sy) / 2, z = (iz * sz) / 2;
      const x1 = x * Math.cos(b) - y * Math.sin(b), y1 = x * Math.sin(b) + y * Math.cos(b);
      const x2 = x1 * Math.cos(a) + z * Math.sin(a), z2 = -x1 * Math.sin(a) + z * Math.cos(a);
      pts.push(`v ${(cx + x2).toFixed(3)} ${(cy + y1).toFixed(3)} ${(cz + z2).toFixed(3)}`);
    }
    lines.push(...pts);
    const faces = [[1, 2, 4, 3], [5, 7, 8, 6], [1, 5, 6, 2], [3, 4, 8, 7], [1, 3, 7, 5], [2, 6, 8, 4]];
    for (const f of faces) lines.push(`f ${f.map((n) => n + vi - 1).join(' ')}`);
    vi += 8;
  };
  for (const s of analysis.scene.solids) {
    if (s.visualOnly) continue;
    if (s.shape === 'prism' && s.profile && s.profile.length >= 3) {
      // Round 5: export the actual finished polygon extruded through the member width (not a box).
      const hz = s.size[2] / 2;
      const baseIdx = vi;
      const ringPts: Array<[number, number, number]> = [];
      for (const z of [-hz, hz]) for (const [lx, ly] of s.profile) {
        const r = rotYXZ([lx, ly, z], s.rotX || 0, s.rotY || 0, s.rotZ || 0);
        ringPts.push([s.center[0] + r[0], s.center[1] + r[1], s.center[2] + r[2]]);
      }
      for (const p of ringPts) lines.push(`v ${p[0].toFixed(4)} ${p[1].toFixed(4)} ${p[2].toFixed(4)}`);
      const n = s.profile.length;
      const tris = triangulatePolygon(s.profile);
      for (const [a, b, c] of tris) { lines.push(`f ${baseIdx + c + 1} ${baseIdx + b + 1} ${baseIdx + a + 1}`); lines.push(`f ${baseIdx + n + a + 1} ${baseIdx + n + b + 1} ${baseIdx + n + c + 1}`); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; lines.push(`f ${baseIdx + i + 1} ${baseIdx + j + 1} ${baseIdx + n + j + 1} ${baseIdx + n + i + 1}`); }
      vi += 2 * n;
      continue;
    }
    addBox(s.center[0], s.center[1], s.center[2], s.size[0], s.size[1], s.size[2], s.rotY, s.rotZ);
  }
  for (const s of analysis.scene.existingSolids) addBox(s.center[0], s.center[1], s.center[2], s.size[0], s.size[1], s.size[2], s.rotY);
  return lines.join('\n');
}

export function buildPrintHtml(project: Project, analysis: Analysis): string {
  const drawings = renderDrawingsHtml(project, analysis);
  return drawings;
}

export { renderCutMapsSvg, renderDrawingsHtml, renderPlanSvg, esc };
