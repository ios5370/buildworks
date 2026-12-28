import { releaseSummary } from './readiness';
import type { Analysis, Project } from './types';
import { formatMoney } from './units';

// Catalog URLs may be pasted/imported. Offline checklists must not embed
// script/data/file links or credential-bearing URLs from a catalog row.
export function safeProductUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Deterministic short fingerprint for the inputs that determine shopping lines. */
export function shoppingFingerprint(project: Project, analysis: Analysis): string {
  const payload = JSON.stringify({
    rev: project.revisionNumber,
    inputFingerprint: analysis.inputFingerprint ?? null,
    design: project.design,
    constraints: project.constraints,
    unknowns: project.unknowns,
    store: project.preferences.store,
    inventory: project.preferences.useInventory ? 'use' : 'ignore',
    kerf: project.preferences.kerfIn,
    trim: project.preferences.trimAllowanceIn,
    budget: project.preferences.budget,
    contingency: project.preferences.contingencyPct,
    tax: project.preferences.taxRatePct,
    substitutes: project.preferences.substitutes ?? {},
    purchases: analysis.inventory.purchases,
    readiness: analysis.readiness,
    requirements: analysis.inventory.itemRequirements,
    cutList: analysis.inventory.cutList,
    totals: analysis.inventory.totals,
  });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `bw1-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Self-contained, phone-readable, offline shopping checklist.
 * No external CSS/JS/fonts/network; ticks persist in localStorage and can be exported
 * as JSON for reconciliation back into the project's revisioned shopping state.
 */
export function buildPortableChecklistHtml(project: Project, analysis: Analysis, opts: { frozen?: boolean; frozenAt?: string; fingerprint?: string } = {}): string {
  const plan = analysis.inventory;
  const t = plan.totals;
  const fp = opts.fingerprint ?? shoppingFingerprint(project, analysis);
  const lines = plan.purchases.map((p) => {
    const prog = project.progress.shopping[p.requestedKey] ?? {};
    return {
      requestedKey: p.requestedKey, catalogKey: p.catalogKey, name: p.name, department: p.department, packsToBuy: p.packsToBuy, packLabel: p.packLabel ?? p.unit, packQty: p.packQty, unit: p.unit, qtyNeeded: p.qtyNeeded, stockUsed: p.stockUsed, ownedApplied: p.ownedApplied ?? 0, shortfall: p.shortfall, unitsBought: p.unitsBought,
      unitPrice: p.unitPrice, extended: p.extended, priceConfidence: p.priceConfidence, availability: p.availability, availabilityCheckedAt: p.availabilityCheckedAt ?? null,
      sourceUrl: safeProductUrl(p.sourceUrl), productNumber: p.productNumber ?? null, supplier: p.supplier, suppliedParts: p.suppliedParts.map((s) => `${s.label} x${s.qty}`), notes: p.notes ?? [], substitution: p.substitution ? `${p.substitution.requestedKey} -> ${p.substitution.catalogKey}` : null,
      tick: { owned: !!prog.owned, packed: !!prog.packed, unavailable: !!prog.unavailable },
    };
  });
  const toolsMissing = analysis.toolReport.required.filter((r) => !r.owned).map((r) => ({ name: r.toolId, reason: r.reason }));
  const missingPrice = plan.purchases.filter((p) => p.unitPrice === null || !Number.isFinite(p.unitPrice)).length;
  const unverified = plan.purchases.filter((p) => p.priceConfidence !== 'verified').length;
  const unconfirmed = plan.purchases.filter((p) => p.availability === 'unknown' || !p.availabilityCheckedAt).length;
  const data = {
    projectId: project.id, projectName: project.name, revisionNumber: project.revisionNumber, frozen: !!opts.frozen, frozenAt: opts.frozenAt ?? new Date().toISOString(), fingerprint: fp,
    release: { draft: true, canReleaseShopping: false, canReleaseFabrication: false, readiness: analysis.readiness, inputFingerprint: analysis.inputFingerprint },
    store: project.preferences.store, lines, totals: t, toolsMissing, stockUsage: plan.stockUsage.map((u) => ({ name: u.name, used: u.usedQty, unit: u.unit, remainingAfter: u.afterQty })), notes: { missingPrice, unverified, unconfirmed, contingencyPct: project.preferences.contingencyPct, taxRatePct: project.preferences.taxRatePct },
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>BuildWorks shopping checklist — ${esc(project.name)} r${project.revisionNumber}</title>
<style>
:root{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#17222f;background:#eef1f4}
*{box-sizing:border-box}body{margin:0;padding:12px;font-size:15px}main{max-width:760px;margin:0 auto}
header{background:#172331;color:#fff;padding:16px;border-radius:12px 12px 0 0}h1{font-size:20px;margin:0 0 4px}header p{margin:2px 0;font-size:12.5px;color:#c7d4e2}
.draft{display:inline-block;background:#7a2e12;color:#fff;border-radius:5px;padding:2px 7px;font-size:11px;font-weight:700;letter-spacing:.04em}
.panel{background:#fff;padding:12px 14px;border-left:1px solid #d5dce5;border-right:1px solid #d5dce5}.panel:last-child{border-bottom:1px solid #d5dce5;border-radius:0 0 12px 12px}
.metrics{display:grid;grid-template-columns:1fr 1fr;gap:8px}.metric{background:#f4f6f9;border-radius:8px;padding:8px}.metric span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:#5b6b7f;font-weight:700}.metric b{font-size:17px}
.warnbox{background:#fff5db;border:1px solid #efd28a;border-radius:8px;padding:8px 10px;font-size:12.5px;margin:7px 0 0;color:#69460f}.good{background:#e9f7f4;border-color:#a7d8d0;color:#0e5c55}
.dept{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#52667d;margin:14px 0 6px;border-bottom:2px solid #dbe3ec;padding-bottom:4px}
.line{border:1px solid #d9e0e8;border-radius:10px;padding:9px 10px;margin-bottom:8px;background:#fff}.line.out{background:#fff7f6;border-color:#eab5ae}
.line-head{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:4px}.chk{display:inline-flex;gap:5px;align-items:center;font-size:12.5px;font-weight:650;color:#314459}.chk input{width:20px;height:20px;accent-color:#0f766e}.chk.warn input{accent-color:#b42318}
.line h3{font-size:15px;margin:3px 0}.meta{margin:2px 0;font-size:12.5px;line-height:1.4;color:#405269}.meta.small{font-size:11px;color:#64748b}a{color:#1d4ed8;word-break:break-word}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}button.btn{border:1px solid #c7d2df;background:#fff;border-radius:8px;padding:8px 11px;font-weight:700;font-size:13px}button.primary{background:#d96b2b;border-color:#b4531b;color:#fff}
details{margin-top:8px}summary{cursor:pointer;font-weight:650;font-size:12.5px}ul{margin:6px 0;padding-left:19px}li{margin:3px 0;font-size:12.5px}.tiny{font-size:11px;color:#64748b}.status{font-size:12px;color:#0f5c55;font-weight:650;margin-top:4px}
@media print{body{background:#fff;padding:0}main{max-width:none}.actions,header .no-print{display:none}header{border-radius:0}.panel{border:0;padding:6px 0}.line{break-inside:avoid}input[type=checkbox]{-webkit-appearance:none;appearance:none;width:14px;height:14px;border:1.5px solid #333;border-radius:2px}input[type=checkbox]:checked::after{content:"X";font-size:12px;line-height:12px;font-weight:800;margin-left:1px}.chk{font-size:11px}}
</style></head><body><main>
<header><h1>${esc(project.name)} — shopping checklist</h1><p>Revision ${project.revisionNumber} · ${opts.frozen ? 'FROZEN shopping revision' : 'live draft checklist'} · fingerprint ${esc(fp)}${opts.frozenAt ? ' · frozen ' + esc(opts.frozenAt) : ''}</p><p><span class="draft">DRAFT — NOT CONSTRUCTION-APPROVED</span> · Store: ${esc(project.preferences.store)} · No live stock guarantee</p></header>
<section class="panel">
  <p class="warnbox" data-release="held"><strong>${esc(releaseSummary(analysis))}</strong></p>
  <p>${esc(analysis.deliverables.headline)}</p>
  <details><summary>Before buying or cutting · review holds</summary>${(analysis.readiness ?? []).map(r => `<p><b>${esc(r.label)} · ${esc(r.state)}</b> ${esc(r.reasons.join(' '))} ${esc(r.scope)}${r.findings.length ? `<br>${r.findings.map(g => `<b>${esc(g.code)}</b>: ${g.issues.map(i => esc(i.message)).join(' · ')}`).join('<br>')}` : ''}</p>`).join('')}</details>
  <div class="metrics">
    <div class="metric"><span>Priced subtotal</span><b>${formatMoney(t.purchaseSubtotal)}</b></div>
    <div class="metric"><span>${missingPrice || plan.unmakeable.length ? 'Known prices only · estimated checkout' : 'Est. checkout (incl. contingency + tax)'}</span><b>${formatMoney(t.grandTotal)}</b></div>
    <div class="metric"><span>Budget remaining</span><b>${missingPrice || plan.unmakeable.length ? 'Unresolved' : formatMoney(t.budgetRemaining)}</b></div>
    <div class="metric"><span>Stock savings comparison</span><b>${plan.purchaseComparison && !plan.purchaseComparison.complete ? 'Incomplete' : formatMoney(t.cashSavings)}</b></div>
  </div>
  ${plan.purchaseComparison && !plan.purchaseComparison.complete ? '<p class="tiny">' + esc(plan.purchaseComparison.reasons.join(' ')) + '</p>' : ''}
  <p class="tiny">A shopping tick is a reminder, not quantity confirmation. Have the right amount, product and actual dimensions before packing or replacing anything. Export ticks to reconcile in BuildWorks.</p>
  <div id="progressSummary" class="warnbox" aria-live="polite"></div>
  <div class="warnbox">${missingPrice} line(s) missing a price; ${unverified} line(s) use sample/manual estimates rather than verified prices; ${unconfirmed} line(s) have NOT been live-checked for stock. Confirm at the store before travel. Contingency ${project.preferences.contingencyPct}% and tax ${project.preferences.taxRatePct}% are shown separately.</div>
  <div class="actions no-print"><button class="btn" onclick="window.print()">Print / Save PDF</button><button class="btn primary" id="exportTicks">Export ticks (JSON)</button><button class="btn" id="resetTicks">Reset local ticks</button></div>
  <div class="status" id="status" role="status">Ticks are local to this device and revision. Export them before closing.</div>
  <div class="tiny">Transport: sheets need a truck/trailer or delivery; check longest/heaviest items and bring help. Extra-trip risk: do not substitute sheet/board thickness or actual size without rerunning the cut check. This file works offline; nothing is sent anywhere.</div>
</section>
<section class="panel" id="list"></section>
<section class="panel">
  <details><summary>Tools to borrow / rent / acquire (or outsource)</summary><ul>${toolsMissing.map((t) => `<li><b>${esc(t.name)}</b> — ${esc(t.reason)}</li>`).join('') || '<li>All referenced tools are marked owned.</li>'}</ul></details>
  <details><summary>Stock being consumed from shop inventory (not purchased)</summary><ul>${data.stockUsage.map((u) => `<li>${esc(u.name)} — ${u.used} ${esc(u.unit)}${u.used === 1 ? '' : 's'} used, ${u.remainingAfter} left</li>`).join('') || '<li>No shop stock consumed on this revision.</li>'}</ul></details>
  <details><summary>Reconcile ticks back into BuildWorks</summary><p class="tiny">Tap <b>Export ticks (JSON)</b>, then in BuildWorks → Results → Purchases use <b>Reconcile ticks JSON</b> and choose that file. Ticks update the project's shopping state as a new revision; the design, quantities and inventory are not changed by ticking.<br>${opts.frozen ? 'This is a frozen shopping revision: check the fingerprint and revision in BuildWorks before relying on it. Re-export/re-freeze after changing the design.' : 'For a stable shopping trip, use “Freeze shopping revision” in BuildWorks first.'}</p></details>
</section>
</main>
<script>
const DATA = ${json};
const TICKS_KEY = 'bw-checklist-' + DATA.projectId + '-r' + DATA.revisionNumber + '-' + DATA.fingerprint;
const raw = DATA.lines;
const DEPTS = [];
for (const l of raw) if (!DEPTS.includes(l.department)) DEPTS.push(l.department);
function esc(s){return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const FIELDS = ['owned','packed','unavailable'];
const KEYS = new Set(raw.map(l => l.requestedKey));
const emptyTicks = () => Object.create(null);
function cleanTicks(value){
  const out=emptyTicks();
  if (!value || typeof value!=='object' || Array.isArray(value)) return out;
  for (const [k,v] of Object.entries(value)) {
    if (!KEYS.has(k) || !v || typeof v!=='object' || Array.isArray(v)) continue;
    const row=emptyTicks();
    for (const f of FIELDS) if(typeof v[f]==='boolean') row[f]=v[f];
    if(Object.keys(row).length) out[k]=row;
  }
  return out;
}
let storageReady = true;
function loadTicks(){
  try { return cleanTicks(JSON.parse(localStorage.getItem(TICKS_KEY) || '{}')); }
  catch(e){ storageReady=false; return emptyTicks(); }
}
let ticks = loadTicks();
function setStatus(message){ document.getElementById('status').textContent=message; }
function render(){
  const list = document.getElementById('list'); list.innerHTML = '';
  const current = raw.map(l=>Object.assign({},l.tick||{},ticks[l.requestedKey]||{}));
  document.getElementById('progressSummary').textContent = raw.length + ' purchase line(s) · ' + current.filter(t=>t.packed).length + ' packed reminder(s) · ' + current.filter(t=>t.unavailable).length + ' unavailable reminder(s). Check sellable quantities before departure.';
  for (const dept of DEPTS) {
    const h = document.createElement('div'); h.className = 'dept'; h.textContent = dept; list.appendChild(h);
    for (const l of raw.filter(x => x.department === dept)) {
      const t = Object.assign({}, l.tick || {}, ticks[l.requestedKey] || {});
      const el = document.createElement('article'); el.className = 'line' + (t.unavailable ? ' out' : '');
      const meta = esc(l.packLabel) + ' · package price ' + (l.unitPrice === null ? 'PRICE UNKNOWN' : '$' + Number(l.unitPrice).toFixed(2)) + ' (' + esc(l.priceConfidence) + ') · ext. ' + (l.extended === null ? 'UNKNOWN' : '$' + Number(l.extended).toFixed(2)) + ' · availability ' + esc(l.availability) + (l.availabilityCheckedAt ? ' (checked ' + esc(l.availabilityCheckedAt) + ')' : ' — confirm at store');
      el.innerHTML = '<div class="line-head">' +
        '<label class="chk"><input type="checkbox" data-k="' + esc(l.requestedKey) + '" data-f="owned" ' + (t.owned ? 'checked' : '') + '><span>Have it</span></label>' +
        '<label class="chk"><input type="checkbox" data-k="' + esc(l.requestedKey) + '" data-f="packed" ' + (t.packed ? 'checked' : '') + '><span>Packed</span></label>' +
        '<label class="chk warn"><input type="checkbox" data-k="' + esc(l.requestedKey) + '" data-f="unavailable" ' + (t.unavailable ? 'checked' : '') + '><span>Store out</span></label></div>' +
        '<h3>' + esc(l.packsToBuy) + ' package(s) × ' + esc(l.name) + '</h3>' +
        '<p class="meta">Need ' + esc(l.qtyNeeded) + ' ' + esc(l.unit) + ' · ' + esc(l.shortfall) + ' to source after measured stock / explicitly owned quantity · ' + esc(l.unitsBought) + ' supplied by ' + esc(l.packsToBuy) + ' package(s) of ' + esc(l.packQty) + '.</p>' +
        '<p class="meta">' + meta + '</p>' +
        '<p class="meta">' + esc(l.supplier) + (l.productNumber ? ' · #' + esc(l.productNumber) : ' · product # TBC') + (l.sourceUrl ? ' · <a href="' + esc(l.sourceUrl) + '" target="_blank" rel="noopener noreferrer">product / store link</a>' : '') + '</p>' +
        '<p class="meta"><b>Supplies:</b> ' + esc(l.suppliedParts.join('; ')) + '</p>' +
        (l.substitution ? '<p class="warnbox">Substitution active: ' + esc(l.substitution) + ' — fit/capacity/cost/cuts rerun for this revision.</p>' : '') +
        (l.notes.length ? '<p class="meta small">' + esc(l.notes.join(' ')) + '</p>' : '');
      list.appendChild(el);
    }
  }
}
document.getElementById('list').addEventListener('change', (e) => {
  const inp = e.target; if (!inp.matches('input[type=checkbox][data-k]')) return;
  const k = inp.getAttribute('data-k'), f = inp.getAttribute('data-f');
  if (!KEYS.has(k) || !FIELDS.includes(f)) return;
  ticks[k] = Object.assign(emptyTicks(), ticks[k] || {}, { [f]: inp.checked });
  try { localStorage.setItem(TICKS_KEY, JSON.stringify(ticks)); storageReady=true; }
  catch(err) { storageReady=false; }
  setStatus(storageReady ? 'Saved offline for this revision (' + new Date().toLocaleTimeString() + ').' : 'This browser could not save locally. Export ticks now before closing or reloading.');
  // Keep keyboard focus on the checkbox rather than destroying the focused
  // control during a wholesale render rebuild.
  render();
  const focused=[...document.querySelectorAll('#list input[data-k]')].find(el=>el.getAttribute('data-k')===k && el.getAttribute('data-f')===f);
  focused?.focus({preventScroll:true});
});
document.getElementById('resetTicks').addEventListener('click', () => {
  if (confirm('Reset ticks to the revision defaults saved in this file?')) {
    ticks=emptyTicks();
    try { localStorage.removeItem(TICKS_KEY); storageReady=true; } catch(e){storageReady=false;}
    render(); setStatus(storageReady ? 'Local tick changes cleared; revision defaults restored.' : 'Current display reset; saved changes could not be removed. Export or use another browser before closing.');
  }
});
document.getElementById('exportTicks').addEventListener('click', () => {
  const out = { format: 'buildworks-shopping-ticks', projectId: DATA.projectId, projectName: DATA.projectName, revisionNumber: DATA.revisionNumber, fingerprint: DATA.fingerprint, frozen: DATA.frozen, exportedAt: new Date().toISOString(), ticks:cleanTicks(ticks) };
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'buildworks-ticks-' + DATA.projectId + '-r' + DATA.revisionNumber + '.json'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  document.getElementById('status').textContent = 'Ticks JSON downloaded. Bring it back to BuildWorks → Purchases → Reconcile ticks JSON.';
});
render();
if(!storageReady) setStatus('Saved tick state could not be read. Export changes before leaving this page.');
</script></body></html>`;
}
