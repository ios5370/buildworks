import type { Analysis, DiffSummary, Project } from './types';
import { resolvedParams } from './components';

export interface RevisionLike {
  project: Project;
  analysis?: Analysis;
}

function fmt(v: unknown): string {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  return String(v);
}

/** Compare two project states and their analyses. Pure deterministic diff used by revisions/conversation/CLI. */
export function diffStates(prev: RevisionLike | undefined, next: RevisionLike): DiffSummary {
  const diff: DiffSummary = {
    fromRevision: prev?.project.revisionNumber,
    toRevision: next.project.revisionNumber,
    geometry: [],
    cost: [],
    cuts: [],
    tools: [],
    checks: [],
    constraints: [],
  };
  const p = prev?.project;
  const n = next.project;
  if (!p) {
    diff.geometry.push(`Initial revision: ${n.design.nodes.length} top-level node(s), space ${fmt(n.space.width)} x ${fmt(n.space.depth)} x ${fmt(n.space.height)} in.`);
    return diff;
  }
  // Header / space
  if (p.name !== n.name) diff.geometry.push(`Name: "${p.name}" → "${n.name}"`);
  if (p.space.width !== n.space.width || p.space.depth !== n.space.depth || p.space.height !== n.space.height) {
    diff.geometry.push(`Space: ${fmt(p.space.width)} x ${fmt(p.space.depth)} x ${fmt(p.space.height)} → ${fmt(n.space.width)} x ${fmt(n.space.depth)} x ${fmt(n.space.height)} in`);
  }
  // Nodes added/removed
  const pNodes = new Map(p.design.nodes.map((x) => [x.id, x]));
  const nNodes = new Map(n.design.nodes.map((x) => [x.id, x]));
  for (const [id, node] of nNodes) if (!pNodes.has(id)) diff.geometry.push(`Added ${node.kind === 'assembly' ? 'reusable assembly' : 'component'} "${node.name}"${node.kind === 'component' ? ` (${node.type})` : ''}`);
  for (const [id, node] of pNodes) if (!nNodes.has(id)) diff.geometry.push(`Removed "${node.name}"`);
  for (const [id, node] of nNodes) {
    const old = pNodes.get(id);
    if (!old) continue;
    if (old.name !== node.name) diff.geometry.push(`Renamed "${old.name}" → "${node.name}"`);
    if (old.kind === 'component' && node.kind === 'component') {
      const a = resolvedParams(old);
      const b = resolvedParams(node);
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) diff.geometry.push(`"${node.name}" ${k}: ${fmt(a[k])} → ${fmt(b[k])}${typeof b[k] === 'number' && /width|depth|height|length/.test(k) ? ' in' : ''}${typeof b[k] === 'number' && /LoadLb/.test(k) ? ' lb' : ''}`);
      }
    }
    const dp = node.placement;
    if (old.placement.x !== dp.x || old.placement.y !== dp.y || old.placement.z !== dp.z || old.placement.rotY !== dp.rotY) {
      diff.geometry.push(`"${node.name}" placement: (${fmt(old.placement.x)}, ${fmt(old.placement.y)}, ${fmt(old.placement.z)}) → (${fmt(dp.x)}, ${fmt(dp.y)}, ${fmt(dp.z)}), rotation ${fmt(old.placement.rotY)}° → ${fmt(dp.rotY)}°`);
    }
  }
  // Existing objects
  const pObj = new Map(p.existingObjects.map((o) => [o.id, o]));
  const nObj = new Map(n.existingObjects.map((o) => [o.id, o]));
  for (const [id, o] of nObj) if (!pObj.has(id)) diff.geometry.push(`Added existing object "${o.name}" (${fmt(o.width)} x ${fmt(o.depth)} x ${fmt(o.height)} in)`);
  for (const [id, o] of pObj) if (!nObj.has(id)) diff.geometry.push(`Removed existing object "${o.name}"`);
  for (const [id, o] of nObj) {
    const old = pObj.get(id);
    if (!old) continue;
    const keys: Array<keyof typeof o> = ['name', 'width', 'depth', 'height', 'x', 'z', 'y', 'rotY'];
    const changed = keys.filter((k) => JSON.stringify(old[k]) !== JSON.stringify(o[k]));
    if (changed.length) diff.geometry.push(`Existing "${o.name}": ${changed.map((k) => `${k} ${fmt(old[k])} → ${fmt(o[k])}`).join(', ')}`);
  }

  // Constraints / assumptions / site / tools
  const pCons = new Map(p.constraints.map((c) => [c.id, c]));
  const nCons = new Map(n.constraints.map((c) => [c.id, c]));
  for (const [id, c] of nCons) {
    const old = pCons.get(id);
    if (!old) diff.constraints.push(`Added ${c.kind} constraint "${c.label}" = ${fmt(c.value)}`);
    else if (JSON.stringify(old.value) !== JSON.stringify(c.value) || old.kind !== c.kind || old.label !== c.label) diff.constraints.push(`Constraint "${c.label}": ${fmt(old.value)} → ${fmt(c.value)}${old.kind !== c.kind ? ` (${old.kind} → ${c.kind})` : ''}`);
  }
  for (const [id, c] of pCons) if (!nCons.has(id)) diff.constraints.push(`Removed constraint "${c.label}"`);
  if (JSON.stringify(p.shed) !== JSON.stringify(n.shed)) {
    const keys: Array<keyof Project['shed']> = ['noRips', 'sheetCutPolicy', 'requireOwnedTools', 'minFloorAreaSqFt', 'maxFloorAreaSqFt', 'minDoorWidthIn', 'wallHeightsIn', 'footprints'];
    for (const k of keys) if (JSON.stringify(p.shed[k]) !== JSON.stringify(n.shed[k])) diff.constraints.push(`Shed rule ${k}: ${fmt(p.shed[k])} → ${fmt(n.shed[k])}`);
  }
  if (JSON.stringify(p.loads) !== JSON.stringify(n.loads)) {
    for (const k of Object.keys(n.loads) as Array<keyof Project['loads']>) if (p.loads[k] !== n.loads[k]) diff.constraints.push(`Load ${k}: ${fmt(p.loads[k])} → ${fmt(n.loads[k])} ${/Psf/.test(k) ? 'psf' : 'lb'}`);
  }
  if (JSON.stringify(p.ergonomics) !== JSON.stringify(n.ergonomics)) diff.constraints.push(`Ergonomics/task/zone changed: ${JSON.stringify(n.ergonomics)}`);
  if (p.site.state !== n.site.state || p.site.municipality !== n.site.municipality || p.site.county !== n.site.county || p.site.jurisdictionResolved !== n.site.jurisdictionResolved) diff.constraints.push(`Site: ${p.site.municipality || '?'}, ${p.site.county || '?'}, ${p.site.state} → ${n.site.municipality || '?'}, ${n.site.county || '?'}, ${n.site.state}`);
  if (JSON.stringify(p.tools.owned) !== JSON.stringify(n.tools.owned)) diff.tools.push(`Owned tools: +[${n.tools.owned.filter((t) => !p.tools.owned.includes(t)).join(', ')}] -[${p.tools.owned.filter((t) => !n.tools.owned.includes(t)).join(', ')}]`);
  if (JSON.stringify(p.preferences) !== JSON.stringify(n.preferences)) {
    for (const k of Object.keys(n.preferences) as Array<keyof Project['preferences']>) if (JSON.stringify(p.preferences[k]) !== JSON.stringify(n.preferences[k])) diff.cost.push(`Preference ${k}: ${fmt(p.preferences[k])} → ${fmt(n.preferences[k])}`);
  }

  // Analysis deltas
  const pa = prev?.analysis;
  const na = next.analysis;
  if (pa && na) {
    diff.geometry.push(`Solid count: ${pa.scene.solids.length} → ${na.scene.solids.length}; moving envelopes: ${pa.scene.motions.length} → ${na.scene.motions.length}`);
    const pc = pa.inventory.totals;
    const nc = na.inventory.totals;
    diff.cost.push(`Purchase subtotal: $${pc.purchaseSubtotal.toFixed(2)} → $${nc.purchaseSubtotal.toFixed(2)} (${signed(nc.purchaseSubtotal - pc.purchaseSubtotal)})`);
    diff.cost.push(`Estimated checkout (with contingency/tax): $${pc.grandTotal.toFixed(2)} → $${nc.grandTotal.toFixed(2)} (${signed(nc.grandTotal - pc.grandTotal)})`);
    diff.cost.push(`Parts: ${pc.partsCount} → ${nc.partsCount}; sheets used/bought: ${pa.inventory.sheetBins.length} → ${na.inventory.sheetBins.length}; boards: ${pa.inventory.linearBins.length} → ${na.inventory.linearBins.length}; sheet yield ${pc.sheetYieldPct.toFixed(1)}% → ${nc.sheetYieldPct.toFixed(1)}%; stock savings $${pc.cashSavings.toFixed(2)} → $${nc.cashSavings.toFixed(2)}`);
    diff.cuts.push(`Field-cut sheet parts: ${pa.cutExceptions.totalFieldSheetCuts} → ${na.cutExceptions.totalFieldSheetCuts}; sheet rips: ${pa.cutExceptions.ripSheet} → ${na.cutExceptions.ripSheet}; intact sheets: ${pa.cutExceptions.fullPanelIntact} → ${na.cutExceptions.fullPanelIntact}; diagonal cuts: ${pa.cutExceptions.diagonalSheet} → ${na.cutExceptions.diagonalSheet}; opening cutouts/full-panel cutouts: ${pa.cutExceptions.fullPanelWithCutout} → ${na.cutExceptions.fullPanelWithCutout}`);
    if (JSON.stringify(pa.cutExceptions.partsRequiringSheetCut) !== JSON.stringify(na.cutExceptions.partsRequiringSheetCut)) {
      const addedCuts = na.cutExceptions.byPart.filter((x) => x.requiresSheetCut && !pa.cutExceptions.byPart.some((y) => y.partId === x.partId && y.cutOps.join(',') === x.cutOps.join(',')));
      const removedCuts = pa.cutExceptions.byPart.filter((x) => x.requiresSheetCut && !na.cutExceptions.byPart.some((y) => y.partId === x.partId && y.cutOps.join(',') === x.cutOps.join(',')));
      if (addedCuts.length) diff.cuts.push(`New sheet-cut exceptions: ${addedCuts.slice(0, 6).map((x) => `${x.label} [${x.cutOps.join('+')}] x${x.qty}`).join('; ')}`);
      if (removedCuts.length) diff.cuts.push(`Sheet-cut exceptions removed: ${removedCuts.slice(0, 6).map((x) => `${x.label} [${x.cutOps.join('+')}]`).join('; ')}`);
    }
    if (pa.toolReport.missing.join(',') !== na.toolReport.missing.join(',')) diff.tools.push(`Missing tools: [${pa.toolReport.missing.join(', ')}] → [${na.toolReport.missing.join(', ')}]`);
    if (pa.toolReport.outsourcedCuts.length !== na.toolReport.outsourcedCuts.length) diff.tools.push(`Cuts needing outsourcing: ${pa.toolReport.outsourcedCuts.length} → ${na.toolReport.outsourcedCuts.length}`);
    diff.checks.push(`Checks: errors ${pa.counts.errors} → ${na.counts.errors}, warnings ${pa.counts.warnings} → ${na.counts.warnings}, passes ${pa.counts.passes} → ${na.counts.passes}, info ${pa.counts.infos} → ${na.counts.infos}`);
    const pErr = new Map(pa.issues.map((i) => [i.id, i]));
    const nErr = new Map(na.issues.map((i) => [i.id, i]));
    for (const [id, i] of nErr) {
      if (i.severity !== 'error' && i.severity !== 'warning') continue;
      const old = pErr.get(id);
      if (!old || old.severity !== i.severity || old.message !== i.message) {
        const change = !old ? 'NEW' : old.severity !== i.severity ? `${old.severity.toUpperCase()} → ${i.severity.toUpperCase()}` : 'UPDATED';
        diff.checks.push(`${change} ${i.severity}: ${i.title}`);
      }
    }
    for (const [id, i] of pErr) {
      if ((i.severity === 'error' || i.severity === 'warning') && !nErr.has(id)) diff.checks.push(`RESOLVED ${i.severity}: ${i.title}`);
    }
    // Shed search deltas
    const ps = pa.shed;
    const ns = na.shed;
    if (ps && ns) {
      diff.checks.push(`Shed search: status ${ps.status} → ${ns.status}; feasible candidates ${ps.candidates.length} → ${ns.candidates.length}; best cuts ${ps.candidates[0]?.score.fieldCuts ?? '—'} → ${ns.candidates[0]?.score.fieldCuts ?? '—'}`);
      diff.cost.push(`Shed best feasible candidate: ${ns.candidates[0] ? `${ns.candidates[0].label} (cuts ${ns.candidates[0].score.fieldCuts}, rips ${ns.candidates[0].score.sheetRips}, checkout $${ns.candidates[0].score.purchaseCost.toFixed(2)}, area ${ns.candidates[0].score.usableAreaSqFt} sq ft)` : 'none (infeasible under current hard rules)'}`);
      const pRel = new Set(ps.relaxations.map((r) => r.change));
      for (const r of ns.relaxations) if (!pRel.has(r.change)) diff.checks.push(`New quantified relaxation: ${r.change} — ${r.quantified}`);
    } else if (ns && !ps) {
      diff.checks.push(`Shed search added: ${ns.status}, ${ns.candidates.length} feasible candidate(s).`);
    }
  }
  return diff;
}

export function formatDiff(diff: DiffSummary, onlyChanged = true): string {
  const lines: string[] = [];
  const sec = (title: string, items: string[]) => {
    const filtered = onlyChanged ? items.filter((x) => !/^Solid count:/.test(x) || /→/.test(x)) : items;
    if (!filtered.length) return;
    lines.push(`**${title}**`);
    for (const item of filtered) lines.push(`• ${item}`);
  };
  sec('Geometry & inputs', diff.geometry);
  sec('Constraints & site', diff.constraints);
  sec('Cost & material', diff.cost);
  sec('Cuts & stock', diff.cuts);
  sec('Tools', diff.tools);
  sec('Checks', diff.checks);
  return lines.length ? lines.join('\n') : 'No effective change.';
}

function signed(n: number): string {
  return `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
}
