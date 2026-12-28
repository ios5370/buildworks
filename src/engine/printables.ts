/**
 * Round 4: printable cut labels, tiled floor-layout pages and a phone-friendly cut workflow page.
 * All three derive from the same revision analysis as the rest of the packet and are clearly marked DRAFT.
 * They are local print/phone helpers: ticking an item on the phone page is stored in that browser's
 * localStorage only and never replaces the append-only physical journal.
 */
import { releaseSummary } from './readiness';
import { shoppingFingerprint } from './portableChecklist';
import type { Analysis, Project } from './types';
import { buildFloorLayout, floorLayoutSvgDims, renderFloorLayoutSvg } from './floorLayout';

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number, d = 3) => Number(n.toFixed(d)).toString();

interface CutCard {
  unitId: string; localLabel: string; description: string; componentName: string;
  material: string; stockDesc: string; finished: string; cutOps: string; order: number;
  stockLabel: string; stockId: string; factoryEdges: string; stepTitle: string; stepId: string;
}

function partLabels(analysis: Analysis): Record<string, string> {
  const labels: Record<string, string> = {};
  const sorted = [...analysis.scene.parts].sort((a, b) => a.componentName.localeCompare(b.componentName) || a.description.localeCompare(b.description) || a.id.localeCompare(b.id));
  sorted.forEach((p, i) => { labels[p.id] = `P${String(i + 1).padStart(3, '0')}`; });
  return labels;
}

function collectCutCards(analysis: Analysis): CutCard[] {
  const labels = partLabels(analysis);
  const partById = new Map(analysis.scene.parts.map((p) => [p.id, p]));
  const cards: CutCard[] = [];
  const stepFor = (partId: string) => analysis.scene.steps.find((st) => st.partIds.includes(partId));
  for (const bin of analysis.inventory.sheetBins) {
    let order = 0;
    for (const p of bin.placements) {
      order += 1;
      const part = partById.get(p.partId);
      const step = stepFor(p.partId);
      const idx = p.itemId.split('#').pop() ?? String(order);
      const edges: string[] = [];
      if (p.x <= 1e-4) edges.push('left factory edge');
      if (p.y <= 1e-4) edges.push('front factory edge');
      if (p.x + p.w >= bin.width - 1e-3) edges.push('right factory edge');
      if (p.y + p.h >= bin.length - 1e-3) edges.push('back factory edge');
      cards.push({
        unitId: p.itemId, localLabel: `${labels[p.partId] ?? 'P???'}-${idx}`, description: p.label, componentName: p.componentName,
        material: `${bin.material}${bin.thickness ? ` ${fmt(bin.thickness, 4)} in` : ''}`,
        stockDesc: `${bin.label.replace(/^(Stock|Purchase): /, '')} (${bin.width.toFixed(2)} x ${bin.length.toFixed(2)} in)`,
        finished: `${fmt(p.w, 3)} x ${fmt(p.h, 3)} in${p.rotated ? ' (rotated 90° on sheet)' : ''}`,
        cutOps: (part?.cutOps?.length ? part.cutOps : p.cutOps).join('+') || 'none',
        order: p.itemId ? bin.placements.findIndex((x) => x.itemId === p.itemId) + 1 : order,
        stockLabel: bin.label, stockId: bin.stockId ?? bin.id, factoryEdges: edges.length ? edges.join('; ') : 'none - establish a reference edge',
        stepTitle: step?.title ?? '', stepId: step?.id ?? '',
      });
    }
  }
  for (const bin of analysis.inventory.linearBins) {
    bin.cuts.forEach((c, i) => {
      const part = partById.get(c.partId);
      const step = stepFor(c.partId);
      const idx = c.itemId.split('#').pop() ?? String(i + 1);
      cards.push({
        unitId: c.itemId, localLabel: `${labels[c.partId] ?? 'P???'}-${idx}`, description: c.label, componentName: c.componentName,
        material: `${bin.material}${bin.nominal ? ` ${bin.nominal}` : bin.thickness ? ` ${fmt(bin.thickness, 4)} in` : ''}`,
        stockDesc: `${bin.label.replace(/^(Stock|Purchase): /, '')} (${bin.width.toFixed(2)} x ${bin.length.toFixed(2)} in)`,
        finished: `${fmt(c.length, 3)} in long${part?.stock.kind === 'linear' ? ` x ${fmt(part.stock.width, 3)} in` : ''}`,
        cutOps: (part?.cutOps?.length ? part.cutOps : ['crosscut']).join('+'),
        order: i + 1, stockLabel: bin.label, stockId: bin.stockId ?? bin.id,
        factoryEdges: i === 0 ? 'first cut off the factory end (verify)' : 'verify remaining end grain/straightness',
        stepTitle: step?.title ?? '', stepId: step?.id ?? '',
      });
    });
  }
  return cards.sort((a, b) => a.localLabel.localeCompare(b.localLabel, undefined, { numeric: true }));
}

/** Printable cut labels: one label per cut unit (2-up, page-break safe), with unit ID, finished size, material, stock copy, cut ops, retained edges and linked step. */
export function renderCutLabelsHtml(project: Project, analysis: Analysis): string {
  const cards = collectCutCards(analysis);
  const labelHtml = cards.map((c) => `<div class="cut-label" data-cut-label="${esc(c.localLabel)}" data-cut-unit="${esc(c.unitId)}">
  <div class="cl-top"><strong>${esc(c.localLabel)}</strong><span>DRAFT · ${esc(c.cutOps)}</span></div>
  <div class="cl-desc">${esc(c.description)}</div>
  <div class="cl-dims">${esc(c.finished)} &middot; ${esc(c.material)}</div>
  <div class="cl-stock">${esc(c.stockDesc)}</div>
  <div class="cl-edges">Edges: ${esc(c.factoryEdges)}</div>
  <div class="cl-step">Step: ${esc(c.stepTitle || 'see assembly steps')}</div>
  <div class="cl-foot"><code>${esc(c.unitId)}</code><span>Measured &#9744; Cut &#9744; Checked &#9744;</span></div>
</div>`).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cut labels - ${esc(project.name)} rev ${project.revisionNumber}</title>
<style>
  body{font-family:"Segoe UI",Arial,sans-serif;color:#111827;margin:14px;background:#fff}
  h1{font-size:17px;margin:0 0 3px} .sub{font-size:11px;color:#475569;margin-bottom:10px}
  .toolbar{position:sticky;top:0;background:#fff;padding:6px 0 10px;z-index:2;border-bottom:1px solid #e2e8f0;margin-bottom:10px}
  .toolbar button{background:#18222f;color:#fff;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  .labels{display:grid;grid-template-columns:repeat(2,3.55in);gap:0.08in}
  .cut-label{box-sizing:border-box;height:1.02in;border:1px dashed #334155;border-radius:3px;padding:3px 5px;overflow:hidden;break-inside:avoid;page-break-inside:avoid;font-size:8.3pt;line-height:1.18}
  .cl-top{display:flex;justify-content:space-between;align-items:baseline}.cl-top strong{font-size:11pt}
  .cl-top span{font-size:7pt;border:1px solid #475569;border-radius:3px;padding:0 3px}
  .cl-desc{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cl-dims{font-weight:700}.cl-stock,.cl-edges,.cl-step{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#334155}
  .cl-foot{display:flex;justify-content:space-between;align-items:baseline;font-size:6.8pt;color:#475569}.cl-foot code{font-size:6.5pt}
  .empty{padding:14px;border:1px solid #cbd5e1;border-radius:6px}
  @media print{.toolbar{display:none} body{margin:0} .labels{gap:0.06in}}
  @page{size:letter;margin:0.35in}
</style></head><body>
<h1>Cut labels - ${esc(project.name)} - rev ${project.revisionNumber}</h1>
<div class="sub">DRAFT - not construction approval. ${esc(releaseSummary(analysis))} ${cards.length} cut unit label(s), ${fmt(project.preferences.kerfIn, 3)} in kerf. Verify measured piece, material, grade, factory edges and linked step before cutting. Label positions follow the allocator cut order; use the guillotine sheet plan for saw setup. The unit ID is the stable link to the 3D solid, stock copy and journal.</div>
<div class="toolbar"><button onclick="window.print()">Print / Save PDF labels</button></div>
${cards.length ? `<div class="labels">${labelHtml}</div>` : '<div class="empty">No cut units in this revision.</div>'}
</body></html>`;
}

/**
 * Tiled floor-layout pages: the single true-scale master drawing cut into overlapping letter-sized
 * tiles (viewBox crops of the same SVG) with row/column index and alignment note.
 */
export function renderFloorLayoutTiledHtml(project: Project, analysis: Analysis, opts: { tileWidthPx?: number; tileHeightPx?: number; overlapPx?: number } = {}): string {
  const layout = buildFloorLayout(project, analysis);
  const dims = floorLayoutSvgDims(layout);
  const svg = renderFloorLayoutSvg(layout);
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const tileW = opts.tileWidthPx ?? 1050;
  const tileH = opts.tileHeightPx ?? 850;
  const overlap = opts.overlapPx ?? 36;
  const cols = Math.max(1, Math.ceil(dims.width / tileW));
  const rows = Math.max(1, Math.ceil(dims.height / tileH));
  const tiles: string[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = Math.max(0, c * tileW - overlap);
    const y = Math.max(0, r * tileH - overlap);
    const w = Math.min(dims.width, (c + 1) * tileW + overlap) - x;
    const h = Math.min(dims.height, (r + 1) * tileH + overlap) - y;
    tiles.push(`<section class="tile" data-tile-row="${r + 1}" data-tile-col="${c + 1}" data-tile-page="${r * cols + c + 1}">
  <div class="tile-head">DRAFT · NO FABRICATION RELEASE &middot; Tile row ${r + 1} of ${rows} &middot; column ${c + 1} of ${cols} &middot; page ${r * cols + c + 1} of ${rows * cols} &middot; source region x=${fmt(x, 0)}..${fmt(x + w, 0)}, y=${fmt(y, 0)}..${fmt(y + h, 0)} px (overlap up to ${overlap} px — align grid/zone edges when taping pages together)</div>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(x, 2)} ${fmt(y, 2)} ${fmt(w, 2)} ${fmt(h, 2)}" width="100%" role="img" data-format="buildworks-floor-layout-tiled" data-source-fingerprint="${esc(layout.fingerprint)}" data-source-revision="${layout.revisionNumber}" aria-label="Floor layout tile row ${r + 1} column ${c + 1}">${inner}</svg>
</section>`);
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tiled floor layout - ${esc(project.name)} rev ${project.revisionNumber}</title>
<style>
  body{font-family:"Segoe UI",Arial,sans-serif;margin:12px;background:#fff;color:#0f172a}
  h1{font-size:16px;margin:0 0 2px} .sub{font-size:11px;color:#475569;margin-bottom:8px}
  .toolbar{position:sticky;top:0;background:#fff;padding:6px 0 9px;z-index:2;border-bottom:1px solid #e2e8f0;margin-bottom:8px}
  .toolbar button{background:#18222f;color:#fff;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  .tile{border:1px solid #94a3b8;border-radius:4px;margin:0 0 10px;padding:4px;break-after:page;page-break-after:always}
  .tile:last-child{break-after:auto;page-break-after:auto}
  .tile-head{font-size:9px;color:#475569;padding:2px 4px 4px}
  .tile svg{display:block;width:100%;height:auto;max-height:9.6in}
  @media print{.toolbar{display:none} body{margin:0} .tile{border:0;margin:0;padding:0} .tile-head{font-size:8px;padding:2px 6px} .tile svg{max-height:10.2in}}
  @page{size:letter;margin:0.3in}
</style></head><body>
<h1>Tiled floor layout - ${esc(project.name)} - rev ${project.revisionNumber}</h1>
<p class="sub" data-release="held"><b>${esc(releaseSummary(analysis))}</b></p>
<div class="sub">DRAFT. ${rows * cols} letter page(s) (${rows} row(s) x ${cols} column(s)) cropped from the ONE true-scale master floor layout (${fmt(dims.width, 0)} x ${fmt(dims.height, 0)} px; ${fmt(dims.scale, 3)} px/in); adjacent pages overlap up to ${overlap} px. Full single-page view remains the master floor-layout.svg / in-app Floor Layout. Print at 100% scale; scaling to fit invalidates the true-scale check (use the printed scale bar).</div>
<div class="toolbar"><button onclick="window.print()">Print / Save PDF tiled pages</button></div>
${tiles.join('\n')}
</body></html>`;
}

/**
 * Phone-friendly cut workflow: sheet stock sections with the physical guillotine cut order and tap-to-tick
 * cut-unit checklist stored in this browser only (explicitly not synced with the physical journal).
 */
export function renderCutWorkflowHtml(project: Project, analysis: Analysis): string {
  const cards = collectCutCards(analysis);
  const keyBase = `bw-cut-${project.id}-r${project.revisionNumber}-${shoppingFingerprint(project, analysis)}`;
  const sheetSections = analysis.inventory.sheetBins.map((bin) => {
    const plan = bin.cutPlan;
    const stockId = bin.stockId ?? bin.id;
    const unitCards = cards.filter((c) => c.stockId === stockId);
    const planHtml = plan?.feasible
      ? `<ol class="steps">${plan.cuts.map((c) => `<li data-guillotine-step="${c.order}"><label><input type="checkbox" data-key="${esc(keyBase)}:${esc(stockId)}:g${c.order}"> <b>#${c.order} ${c.kind === 'trim' ? 'Trim' : c.axis === 'vertical' ? 'Rip' : 'Crosscut'} at ${c.axis === 'vertical' ? 'x' : 'y'} = ${c.cutStartIn.toFixed(3)} in</b> <small>${esc(c.note)}</small></label></li>`).join('')}</ol>`
      : plan ? `<p class="bad">NOT producible by full straight cuts as placed: ${esc(plan.reason ?? '')} ${plan.blockingPieceIds?.length ? `Blocking pieces: ${esc(plan.blockingPieceIds.join(', '))}` : ''}</p>` : '';
    return `<section class="stock" data-stock-id="${esc(stockId)}">
  <h2>${esc(bin.label)} <small>${fmt(bin.width, 2)} x ${fmt(bin.length, 2)} in &middot; ${bin.placements.length} piece(s)</small></h2>
  <details ${plan?.feasible ? 'open' : 'open'}><summary>Physical full-straight-cut order (${plan?.feasible ? `${plan.cuts.length} cut(s)` : 'blocked'})</summary>${planHtml}${plan?.feasible && plan.cuts.length === 0 ? '<p>Full-sheet intact piece - no cuts required.</p>' : ''}</details>
  <div class="units">${unitCards.map((c) => `<label class="unit" data-cut-unit="${esc(c.unitId)}"><input type="checkbox" data-key="${esc(keyBase)}:${esc(c.unitId)}"><span><b>${esc(c.localLabel)}</b> &middot; ${esc(c.description)}<br><small>${esc(c.finished)} &middot; ${esc(c.material)} &middot; ${esc(c.cutOps)} &middot; edges: ${esc(c.factoryEdges)}${c.stepTitle ? ` &middot; install: ${esc(c.stepTitle)}` : ''}</small><br><code>${esc(c.unitId)}</code></span></label>`).join('')}</div>
</section>`;
  }).join('\n');
  const linearSections = analysis.inventory.linearBins.map((bin) => {
    const stockId = bin.stockId ?? bin.id;
    const unitCards = cards.filter((c) => c.stockId === stockId);
    return `<section class="stock" data-stock-id="${esc(stockId)}"><h2>${esc(bin.label)} <small>${fmt(bin.width, 2)} x ${fmt(bin.length, 2)} in &middot; ${bin.cuts.length} cut(s)</small></h2><div class="units">${unitCards.map((c) => `<label class="unit" data-cut-unit="${esc(c.unitId)}"><input type="checkbox" data-key="${esc(keyBase)}:${esc(c.unitId)}"><span><b>${esc(c.localLabel)}</b> &middot; ${esc(c.description)}<br><small>${esc(c.finished)} &middot; ${esc(c.material)} &middot; ${esc(c.cutOps)} &middot; ${esc(c.stepTitle ? `install: ${esc(c.stepTitle)}` : '')}</small><br><code>${esc(c.unitId)}</code></span></label>`).join('')}</div></section>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Phone cut workflow - ${esc(project.name)} rev ${project.revisionNumber}</title>
<style>
  :root{color-scheme:light} body{font-family:"Segoe UI",Arial,sans-serif;margin:0;padding:12px 12px 70px;background:#f8fafc;color:#0f172a;font-size:15px}
  h1{font-size:18px;margin:0 0 4px} .sub{font-size:12px;color:#475569;margin-bottom:10px;line-height:1.4}
  .banner{background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:10px}
  .stock{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:9px 10px;margin-bottom:10px}
  .stock h2{font-size:14px;margin:0 0 6px;line-height:1.3}.stock h2 small{font-weight:400;color:#64748b;font-size:11px}
  details{margin-bottom:6px} summary{cursor:pointer;font-weight:700;font-size:13px;padding:4px 0}
  .steps{margin:4px 0 4px 18px;padding:0;font-size:12.5px;line-height:1.4}.steps li{margin-bottom:5px}.steps label{display:flex;gap:6px;align-items:flex-start}.steps input{width:20px;height:20px;flex:0 0 auto;margin-top:1px}.steps small{display:block;color:#475569;font-size:11px}
  .units{display:flex;flex-direction:column;gap:6px}.unit{display:flex;gap:9px;align-items:flex-start;border:1px solid #e2e8f0;border-radius:8px;padding:7px 8px;background:#fcfdfe;line-height:1.35;font-size:13px}
  .unit input{width:22px;height:22px;flex:0 0 auto;margin-top:1px}.unit small{color:#475569;font-size:11px}.unit code{font-size:10px;color:#64748b;word-break:break-all}
  .unit.checked{background:#eefbf5;border-color:#5eead4}.unit.checked span{text-decoration:line-through;text-decoration-color:#0f766e55}
  .bad{background:#fff7f6;border-left:3px solid #b42318;padding:5px 8px;font-size:12.5px;border-radius:4px}
  .progress{position:fixed;left:0;right:0;bottom:0;background:#18222f;color:#fff;padding:10px 14px;font-size:13px;display:flex;justify-content:space-between;gap:8px;align-items:center}
  .progress button{background:#fff;color:#18222f;border:0;border-radius:6px;padding:6px 10px;font-weight:700;font-size:12px}
</style></head><body>
<h1>Phone cut workflow - ${esc(project.name)} - rev ${project.revisionNumber}</h1>
<p class="sub" data-release="held"><b>${esc(releaseSummary(analysis))}</b></p>
<div class="sub">DRAFT. One thumb-friendly list per stock copy: the physical full-straight-cut order comes first, then each cut unit with finished size, material, cut ops and linked install step. Ticks are saved in THIS browser only (${esc(keyBase)}); they are not the BuildWorks journal - record real cuts, shorts and installs in the app.</div>
<div class="banner"><b>Read before cutting:</b> measure the remaining piece before every cut; verify blade kerf ${fmt(project.preferences.kerfIn, 3)} in, factory edges and grain; stop and record a short cut in the journal instead of forcing a piece.</div>
${sheetSections}${linearSections || ''}
<div class="progress"><span id="progress-text">0 checked</span><button type="button" id="reset-ticks">Reset local ticks</button></div>
<script>
(function(){
  var KEY = ${JSON.stringify(keyBase)};
  var state = {};
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { state = {}; }
  var boxes = Array.prototype.slice.call(document.querySelectorAll('input[type=checkbox][data-key]'));
  function refresh(){
    var done = 0;
    boxes.forEach(function(cb){
      var unit = cb.closest('.unit'); if (unit) unit.classList.toggle('checked', cb.checked);
      if (cb.checked) done++;
    });
    document.getElementById('progress-text').textContent = done + ' of ' + boxes.length + ' checks ticked';
  }
  boxes.forEach(function(cb){
    cb.checked = !!state[cb.getAttribute('data-key')];
    cb.addEventListener('change', function(){
      state[cb.getAttribute('data-key')] = cb.checked;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
      refresh();
    });
  });
  document.getElementById('reset-ticks').addEventListener('click', function(){
    state = {}; boxes.forEach(function(cb){ cb.checked = false; }); try { localStorage.removeItem(KEY); } catch (e) {} refresh();
  });
  refresh();
})();
</script>
</body></html>`;
}
