import type { Analysis, DiffSummary, Project, ValidationIssue } from './types';
import { resolvedParams } from './components';

export interface RevisionLike {
  project: Project;
  analysis?: Analysis;
}

function fmt(v: unknown): string {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (v === undefined || v === null) return '—';
  if (typeof v === 'object') {
    const text=JSON.stringify(v);
    return text.length>180 ? text.slice(0,177)+'…' : text;
  }
  return String(v).length>180 ? String(v).slice(0,177)+'…' : String(v);
}

function comparePrimitives(old:unknown, next:unknown, name:string, out:string[]):void {
  const before=Array.isArray(old)?old:[], after=Array.isArray(next)?next:[];
  const p=new Map(before.map((v:any)=>[String(v.id),v])), n=new Map(after.map((v:any)=>[String(v.id),v]));
  const updates:string[]=[];
  for(const [id,v] of n){const prior=p.get(id);if(!prior){updates.push(`Added "${name}" part "${v.name??id}" (${v.kind??'part'})`);continue;}
    const keys=new Set([...Object.keys(prior),...Object.keys(v)]);
    for(const k of keys) if(k!=='id'&&JSON.stringify(prior[k])!==JSON.stringify(v[k])) updates.push(`"${name}" / "${v.name??id}" ${k}: ${fmt(prior[k])} → ${fmt(v[k])}`);
  }
  for(const [id,v] of p) if(!n.has(id)) updates.push(`Removed "${name}" part "${v.name??id}"`);
  if(before.map((v:any)=>v.id).join('|')!==after.map((v:any)=>v.id).join('|')&&before.length===after.length&&before.every((v:any)=>n.has(String(v.id)))) updates.push(`Reordered "${name}" parts (installation order rechecked).`);
  out.push(...updates.slice(0,24));if(updates.length>24)out.push(`${updates.length-24} additional composed-part changes; review the expanded part/assembly list.`);
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const issueKey=(i:ValidationIssue)=>JSON.stringify([i.code,i.category,i.nodeId??'',i.componentId??'',i.rootNodeId??'',i.motionId??'',i.objectId??'',i.ruleId??'',i.title]);
function issueGroups(issues:ValidationIssue[]):Map<string,ValidationIssue[]> {
  const groups=new Map<string,ValidationIssue[]>();
  for(const i of issues){const key=issueKey(i);const list=groups.get(key)??[];list.push(i);groups.set(key,list);}
  return groups;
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
        if(k==='primitives'&&!same(a[k],b[k])) { comparePrimitives(a[k],b[k],node.name,diff.geometry); continue; }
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
    const keys: Array<keyof typeof o> = ['name', 'width', 'depth', 'height', 'x', 'z', 'y', 'rotY','clearance','referenceOnly','meta'];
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
    const keys = Array.from(new Set([...Object.keys(p.shed),...Object.keys(n.shed)])) as Array<keyof Project['shed']>;
    for (const k of keys) if (JSON.stringify(p.shed[k]) !== JSON.stringify(n.shed[k])) diff.constraints.push(`Shed rule ${k}: ${fmt(p.shed[k])} → ${fmt(n.shed[k])}`);
  }
  if (JSON.stringify(p.loads) !== JSON.stringify(n.loads)) {
    for (const k of Object.keys(n.loads) as Array<keyof Project['loads']>) if (p.loads[k] !== n.loads[k]) diff.constraints.push(`Load ${k}: ${fmt(p.loads[k])} → ${fmt(n.loads[k])} ${/Psf/.test(k) ? 'psf' : 'lb'}`);
  }
  for(const field of ['transport','buildUp','connections','envelope','materialOverrides'] as const) if(!same(p[field],n[field])) diff.constraints.push(`${field}: ${fmt(p[field])} → ${fmt(n[field])} (review details in the corresponding panel)`);
  if(p.notes!==n.notes) diff.geometry.push(`Project notes changed: ${fmt(p.notes)} → ${fmt(n.notes)}`);
  if(!same(p.unknowns,n.unknowns)) { const old=new Map(p.unknowns.map(u=>[u.id,u])); for(const u of n.unknowns){const prev=old.get(u.id);if(!prev)diff.constraints.push(`Evidence needed: ${u.label}`);else if(!same(prev,u))diff.constraints.push(`Evidence "${u.label}": ${prev.resolved?'marked resolved':'open'} → ${u.resolved?'marked resolved':'open'}`);} }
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
    if(pa.scene.solids.length!==na.scene.solids.length||pa.scene.motions.length!==na.scene.motions.length) diff.geometry.push(`Solid count: ${pa.scene.solids.length} → ${na.scene.solids.length}; moving envelopes: ${pa.scene.motions.length} → ${na.scene.motions.length}`);
    const pc = pa.inventory.totals;
    const nc = na.inventory.totals;
    const missing=(a:Analysis)=>a.inventory.purchases.filter(l=>l.packsToBuy>0&&l.unitPrice==null).length;
    const pm=missing(pa),nm=missing(na);
    const partial=pm>0||nm>0||pa.inventory.unmakeable.length>0||na.inventory.unmakeable.length>0;
    if(pc.purchaseSubtotal!==nc.purchaseSubtotal||pm!==nm) diff.cost.push(`Purchase subtotal: $${pc.purchaseSubtotal.toFixed(2)} → $${nc.purchaseSubtotal.toFixed(2)} (${signed(nc.purchaseSubtotal - pc.purchaseSubtotal)})`);
    if(pc.grandTotal!==nc.grandTotal||pm!==nm) diff.cost.push(`${partial?'Known priced subtotal (incomplete; not checkout)':'Estimated checkout (with contingency/tax)'}: $${pc.grandTotal.toFixed(2)} → $${nc.grandTotal.toFixed(2)} (${signed(nc.grandTotal - pc.grandTotal)})`);
    if(!same([pc.partsCount,pc.sheetYieldPct,pc.cashSavings,pa.inventory.sheetBins.length,pa.inventory.linearBins.length,pa.inventory.purchaseComparison],[nc.partsCount,nc.sheetYieldPct,nc.cashSavings,na.inventory.sheetBins.length,na.inventory.linearBins.length,na.inventory.purchaseComparison])) diff.cost.push(`Parts: ${pc.partsCount} → ${nc.partsCount}; sheets used/bought: ${pa.inventory.sheetBins.length} → ${na.inventory.sheetBins.length}; boards: ${pa.inventory.linearBins.length} → ${na.inventory.linearBins.length}; sheet yield ${pc.sheetYieldPct.toFixed(1)}% → ${nc.sheetYieldPct.toFixed(1)}%; stock savings ${pa.inventory.purchaseComparison?.complete===false?'unknown':'$'+pc.cashSavings.toFixed(2)} → ${na.inventory.purchaseComparison?.complete===false?'unknown':'$'+nc.cashSavings.toFixed(2)}`);
    if(!same([pa.cutExceptions.totalFieldSheetCuts,pa.cutExceptions.ripSheet,pa.cutExceptions.fullPanelIntact,pa.cutExceptions.diagonalSheet,pa.cutExceptions.fullPanelWithCutout],[na.cutExceptions.totalFieldSheetCuts,na.cutExceptions.ripSheet,na.cutExceptions.fullPanelIntact,na.cutExceptions.diagonalSheet,na.cutExceptions.fullPanelWithCutout])) diff.cuts.push(`Field-cut sheet parts: ${pa.cutExceptions.totalFieldSheetCuts} → ${na.cutExceptions.totalFieldSheetCuts}; sheet rips: ${pa.cutExceptions.ripSheet} → ${na.cutExceptions.ripSheet}; intact sheets: ${pa.cutExceptions.fullPanelIntact} → ${na.cutExceptions.fullPanelIntact}; diagonal cuts: ${pa.cutExceptions.diagonalSheet} → ${na.cutExceptions.diagonalSheet}; opening cutouts/full-panel cutouts: ${pa.cutExceptions.fullPanelWithCutout} → ${na.cutExceptions.fullPanelWithCutout}`);
    if (JSON.stringify(pa.cutExceptions.partsRequiringSheetCut) !== JSON.stringify(na.cutExceptions.partsRequiringSheetCut)) {
      const addedCuts = na.cutExceptions.byPart.filter((x) => x.requiresSheetCut && !pa.cutExceptions.byPart.some((y) => y.partId === x.partId && y.cutOps.join(',') === x.cutOps.join(',')));
      const removedCuts = pa.cutExceptions.byPart.filter((x) => x.requiresSheetCut && !na.cutExceptions.byPart.some((y) => y.partId === x.partId && y.cutOps.join(',') === x.cutOps.join(',')));
      if (addedCuts.length) diff.cuts.push(`New sheet-cut exceptions: ${addedCuts.slice(0, 6).map((x) => `${x.label} [${x.cutOps.join('+')}] x${x.qty}`).join('; ')}`);
      if (removedCuts.length) diff.cuts.push(`Sheet-cut exceptions removed: ${removedCuts.slice(0, 6).map((x) => `${x.label} [${x.cutOps.join('+')}]`).join('; ')}`);
    }
    const prevParts=new Map(pa.scene.parts.map(p=>[p.id,p]));
    const nextParts=new Map(na.scene.parts.map(p=>[p.id,p]));
    const partDiff:string[]=[];
    for(const [id,part] of nextParts){const prior=prevParts.get(id);if(!prior)partDiff.push(`New cut part: ${part.description} × ${part.qty}`);else if(!same([prior.stock,prior.qty,prior.cutOps],[part.stock,part.qty,part.cutOps]))partDiff.push(`${part.description}: stock ${fmt(prior.stock)} ×${prior.qty} → ${fmt(part.stock)} ×${part.qty}`);}
    for(const [id,part] of prevParts)if(!nextParts.has(id))partDiff.push(`Removed cut part: ${part.description}`);
    diff.cuts.push(...partDiff.slice(0,12));if(partDiff.length>12)diff.cuts.push(`${partDiff.length-12} additional changed cut parts; review the full cut list.`);
    const prevBuy=new Map(pa.inventory.purchases.map(l=>[l.requestedKey,l]));
    const nextBuy=new Map(na.inventory.purchases.map(l=>[l.requestedKey,l]));
    const buyDiff:string[]=[];
    for(const [k,line] of nextBuy){const old=prevBuy.get(k);if(!old)buyDiff.push(`New shopping line ${line.name}: ${line.packsToBuy} package(s), price ${line.unitPrice==null?'unknown':'$'+line.unitPrice.toFixed(2)}`);
      else if(!same([old.catalogKey,old.packsToBuy,old.unitPrice,old.availability],[line.catalogKey,line.packsToBuy,line.unitPrice,line.availability]))buyDiff.push(`${line.name}: ${old.packsToBuy} → ${line.packsToBuy} package(s); source ${old.catalogKey} → ${line.catalogKey}; price ${old.unitPrice==null?'unknown':'$'+old.unitPrice.toFixed(2)} → ${line.unitPrice==null?'unknown':'$'+line.unitPrice.toFixed(2)}`);}
    for(const [k,line] of prevBuy)if(!nextBuy.has(k))buyDiff.push(`Removed shopping line: ${line.name}`);
    diff.cost.push(...buyDiff.slice(0,12));if(buyDiff.length>12)diff.cost.push(`${buyDiff.length-12} additional shopping-line changes; review full shopping draft.`);
    if (pa.toolReport.missing.join(',') !== na.toolReport.missing.join(',')) diff.tools.push(`Missing tools: [${pa.toolReport.missing.join(', ')}] → [${na.toolReport.missing.join(', ')}]`);
    if (pa.toolReport.outsourcedCuts.length !== na.toolReport.outsourcedCuts.length) diff.tools.push(`Cuts needing outsourcing: ${pa.toolReport.outsourcedCuts.length} → ${na.toolReport.outsourcedCuts.length}`);
    if(!same(pa.counts,na.counts)) diff.checks.push(`Checks: errors ${pa.counts.errors} → ${na.counts.errors}, warnings ${pa.counts.warnings} → ${na.counts.warnings}, passes ${pa.counts.passes} → ${na.counts.passes}, info ${pa.counts.infos} → ${na.counts.infos}`);
    // Generated issue IDs may shift when findings are inserted. Compare semantic target/group,
    // not array-position IDs; unchanged warnings must not appear accidentally resolved.
    const pErr=issueGroups(pa.issues), nErr=issueGroups(na.issues);
    for(const [key,entries] of nErr){
      const active=entries.filter(i=>i.severity==='error'||i.severity==='warning');
      if(!active.length)continue;
      const old=pErr.get(key)?.filter(i=>i.severity==='error'||i.severity==='warning')??[];
      const sig=(items:ValidationIssue[])=>items.map(i=>[i.severity,i.message]).sort();
      if(!same(sig(old),sig(active)))diff.checks.push(`${old.length?'UPDATED':'NEW'} ${active[0].severity}: ${active[0].title}${active.length>1?' ('+active.length+' findings)':''}`);
    }
    for(const [key,entries] of pErr){
      const active=entries.filter(i=>i.severity==='error'||i.severity==='warning');
      if(active.length&&!nErr.get(key)?.some(i=>i.severity==='error'||i.severity==='warning'))diff.checks.push(`NO LONGER REPORTED in current model: ${active[0].title} (not a physical approval)`);
    }
    // Shed search deltas
    const ps = pa.shed;
    const ns = na.shed;
    if (ps && ns) {
      if(!same([ps.status,ps.candidates.length,ps.candidates[0]?.score.fieldCuts],[ns.status,ns.candidates.length,ns.candidates[0]?.score.fieldCuts])) diff.checks.push(`Shed search: status ${ps.status} → ${ns.status}; feasible candidates ${ps.candidates.length} → ${ns.candidates.length}; best cuts ${ps.candidates[0]?.score.fieldCuts ?? '—'} → ${ns.candidates[0]?.score.fieldCuts ?? '—'}`);
      if(!same(ps.candidates[0]?.score,ns.candidates[0]?.score)||ps.candidates[0]?.label!==ns.candidates[0]?.label) diff.cost.push(`Shed best feasible candidate: ${ns.candidates[0] ? `${ns.candidates[0].label} (cuts ${ns.candidates[0].score.fieldCuts}, rips ${ns.candidates[0].score.sheetRips}, ${ns.candidates[0].score.costComplete===false?'known incomplete subtotal':'estimated checkout'} $${ns.candidates[0].score.purchaseCost.toFixed(2)}, area ${ns.candidates[0].score.usableAreaSqFt} sq ft)` : 'none (infeasible under current hard rules)'}`);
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
