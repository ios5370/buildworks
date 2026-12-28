import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, ExternalLink, FileText, Info, Layers,
  Loader2, Play, RefreshCw, Ruler, Save, ShieldAlert, ShoppingCart, TriangleAlert, Upload, Wrench,
} from 'lucide-react';
import type { Analysis, BuildUpEvaluation, ConnectionEvaluation, FloorBuildUpLayer, Project } from '../engine/types';
import { renderConnectionsSvg, renderFloorBuildupSvg } from '../engine/drawings';
import type { AlternativeResult } from '../engine/alternatives';
import type { PhysicalAsset, PhysicalEvent, PhysicalLedger, ShortCutRecovery } from '../engine/physical';
import { api } from './api';

const money = (v: number | null | undefined) => v === null || v === undefined ? 'UNKNOWN' : `$${v.toFixed(2)}`;
const fmt = (n: number, d = 3) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '') || '0';

function LiteText({ text }: { text: string }) {
  return (
    <div className="r2-answer-text">
      {text.split('\n').filter(Boolean).map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return <p key={i}>{parts.map((p, j) => p.startsWith('**') && p.endsWith('**') ? <strong key={j}>{p.slice(2, -2)}</strong> : <span key={j}>{p}</span>)}</p>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Selected-part Q&A
// ---------------------------------------------------------------------------
export function AskBox({ projectId, context, runOps, toast, compact }: { projectId: string; context: { selectedPartId?: string; selectedSolidId?: string; purchaseKey?: string }; runOps?: (ops: any[], label?: string) => Promise<any>; toast?: (m: string, k?: string) => void; compact?: boolean }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const ask = async (q: string) => {
    const text = q.trim();
    if (!text) return;
    setLoading(true);
    try {
      const res = await api(`/api/projects/${projectId}/ask`, { body: { question: text, ...context } });
      setAnswer(res);
      if (!res.answered) setAnswer({ ...res, answer: 'I could not ground that question in this revision. Select the exact part or shopping line, or ask one of: “Why this one?”, “Can I use this instead?”, “What if I already own these screws?”, “What should I do before closing that wall?”, “What is still likely to send me back to the store?”, “What measurements do you actually need?”.' });
    } catch (e) {
      setAnswer({ answered: false, answer: `Question failed: ${(e as Error).message}` });
    } finally {
      setLoading(false);
    }
  };
  const quick = context.purchaseKey
    ? ['Why this one?', 'Can I use this instead?', 'What if I already own these screws?', 'What is still likely to send me back to the store?']
    : ['Why this one?', 'Can I use this instead?', 'What should I do before closing that wall?', 'What is still likely to send me back to the store?', 'What measurements do you actually need?'];
  const applySuggested = async () => {
    if (!answer?.suggestedOps?.length || !runOps) return;
    const res = await runOps(answer.suggestedOps, 'Apply Q&A suggestion');
    if (res) { toast?.('Applied the suggested owned-quantity change; totals and pack rounding recomputed.', 'ok'); setAnswer(null); }
  };
  return (
    <div className={`r2-ask ${compact ? 'compact' : ''}`}>
      <div className="r2-ask-head"><strong><Info size={13} /> Ask about this from the current revision</strong><span className="muted">evidence-based · no live stock or AI claimed</span></div>
      <div className="r2-ask-quick">
        {quick.map((q) => <button key={q} className="chip" disabled={loading} onClick={() => { setQuestion(q); void ask(q); }}>{q}</button>)}
      </div>
      <div className="r2-ask-input">
        <input type="text" placeholder="e.g., Can I use 1/2 in OSB instead? What if I already own these screws?" value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void ask(question); }} />
        <button className="btn btn-primary btn-sm" disabled={loading || !question.trim()} onClick={() => void ask(question)}>{loading ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Ask</button>
      </div>
      {answer && (
        <div className="r2-answer">
          <div className="r2-answer-meta"><span className={`pill ${answer.answered ? 'stock' : 'warn'}`}>{answer.answered ? answer.intent : 'needs context'}</span><span className="muted">grounded in rev {answer.revisionNumber ?? '?'}</span>{answer.sources?.length > 0 && <span className="muted">sources: {answer.sources.join(', ')}</span>}</div>
          <LiteText text={answer.answer} />
          {answer.evidence && <details className="issue-data"><summary>Evidence data</summary><pre>{JSON.stringify(answer.evidence, null, 2)}</pre></details>}
          {answer.suggestedOps?.length > 0 && runOps && <button className="btn btn-primary btn-sm" onClick={() => void applySuggested()}><CheckCircle2 size={13} /> Apply suggested owned quantity</button>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compare / alternatives / preview
// ---------------------------------------------------------------------------
export function ComparePanel({ project, analysis, onPreview, toast }: { project: Project; analysis: Analysis; onPreview: (ops: any[], label: string) => Promise<void>; toast: (m: string, k?: string) => void }) {
  const [alts, setAlts] = useState<AlternativeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = async () => {
    setLoading(true); setError(null);
    try {
      const res = await api(`/api/projects/${project.id}/alternatives`);
      setAlts(res.alternatives ?? []);
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project.id, project.revisionNumber]);
  const preview = async (a: AlternativeResult) => {
    setBusyId(a.id);
    try { await onPreview(a.operations, a.commitLabel); } finally { setBusyId(null); }
  };
  return (
    <div className="dock-body r2-panel">
      <div className="dock-toolbar">
        <div><strong><BadgeCheck size={14} /> Meaningful alternatives — same engine, full recompute, nothing committed until you click Preview → Commit</strong><div className="muted small">Every card applies typed operations to a clone, reruns geometry/cut/stock/shopping/checks and compares against rev {project.revisionNumber}. A rejected cheaper option loses for a stated reason. Unknown price lines are excluded from known deltas and never win as free.</div></div>
        <span className="flex-spacer" /><button className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>{loading ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Refresh</button>
      </div>
      {error && <div className="test-result err"><AlertTriangle size={15} /><div>{error}</div></div>}
      {!loading && !error && alts.length === 0 && <div className="empty-note">No generated alternatives for this revision. Try a shed project, workbench, connection detail or floor-buildup example; you can still preview manual edits from edits or chat with a provider.</div>}
      <div className="r2-alt-grid">
        {alts.map((a) => {
          const c = a.comparison;
          const unknown = c.unknownPriceLines > 0 || c.unknownDelta;
          const deltaLabel = unknown ? `known delta ${c.knownDelta >= 0 ? '+' : ''}${money(c.knownDelta)}` : `${c.knownDelta >= 0 ? '+' : ''}${money(c.knownDelta)} checkout vs current`;
          return (
            <div key={a.id} className={`r2-alt-card ${a.recommended ? 'recommended' : ''} ${c.errors > 0 ? 'has-errors' : ''}`}>
              <div className="r2-alt-head">
                <div><span className="tag subtle">{a.category}</span>{a.recommended && <span className="pill obj"><BadgeCheck size={11} /> recommended to inspect</span>}{c.errors > 0 && <span className="pill err">{c.errors} error{c.errors === 1 ? '' : 's'}</span>}{c.errors === 0 && <span className="pill stock">0 errors</span>}</div>
                <strong>{a.title}</strong>
                <p>{a.summary}</p>
              </div>
              <div className="r2-alt-metrics">
                <div><span>Checkout (known)</span><b>{money(c.grandTotal)}</b></div>
                <div><span>Delta</span><b className={unknown ? 'warn-text' : c.knownDelta < 0 ? 'pos' : ''}>{deltaLabel}</b></div>
                <div><span>Unknown-price lines</span><b>{c.unknownPriceLines}</b></div>
                <div><span>Field sheet cuts / rips</span><b>{c.fieldSheetCuts} / {c.sheetRips}</b></div>
                <div><span>Warnings</span><b>{c.warnings}</b></div>
              </div>
              {unknown && <div className="r2-warn"><TriangleAlert size={13} /> One or more lines have unknown price. The known delta is partial only and does not treat unknown items as free or cheap; confirm prices before choosing economically.</div>}
              {a.changes.length > 0 && <div className="r2-changes"><span className="muted">What changes:</span> {a.changes.slice(0, 4).map((x, i) => <span key={i} className="tag subtle">{x}</span>)}</div>}
              <div className="r2-tradeoffs">
                {a.tradeoffs.unchanged.length > 0 && <div><b>Unchanged</b><ul>{a.tradeoffs.unchanged.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
                {a.tradeoffs.harder.length > 0 && <div><b>Becomes harder</b><ul>{a.tradeoffs.harder.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
                {a.tradeoffs.measureNow.length > 0 && <div><b>Measure now</b><ul>{a.tradeoffs.measureNow.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
                {a.tradeoffs.irreversibleNext.length > 0 && <div><b>Next irreversible step</b><ul>{a.tradeoffs.irreversibleNext.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
              </div>
              {a.notes.length > 0 && <div className="r2-alt-notes">{a.notes.filter(Boolean).map((n, i) => <div key={i}>• {n}</div>)}</div>}
              <div className="btn-row"><button className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => void preview(a)}>{busyId === a.id ? <Loader2 size={13} className="spin" /> : <EyeIcon />} Preview this option</button></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EyeIcon() { return <span className="r2-eye">◉</span>; }

// ---------------------------------------------------------------------------
// Connection library panel
// ---------------------------------------------------------------------------
export function ConnectionsPanel({ project, analysis, onPreview, toast }: { project: Project; analysis: Analysis; onPreview: (ops: any[], label: string) => Promise<void>; toast: (m: string, k?: string) => void }) {
  const evals = analysis.connections ?? [];
  const svg = useMemo(() => renderConnectionsSvg(analysis), [analysis]);
  if (!evals.length) return <div className="dock-body"><div className="empty-note">No connection intents in this project. Open <b>Floor joist hanger detail — LUS26Z</b> to see the connection library, schedule comparisons, connection card and exact fastener takeoff.</div></div>;
  return (
    <div className="dock-body r2-panel">
      <div className="dock-toolbar"><div><strong><Wrench size={14} /> Connection library — scope-limited schedules, exact fasteners, no length-only equivalence</strong><div className="muted small">One unresolved connector stays visible even if everything else passes. Demand is independent of product choice. A catalog capacity is never a project approval; retail prices are observed listing snapshots, not live stock.</div></div></div>
      {svg && <div className="r2-svg-card" dangerouslySetInnerHTML={{ __html: svg }} />}
      <div className="r2-conn-list">
        {evals.map((ev) => <ConnectionCard key={ev.id} ev={ev} />)}
      </div>
      <div className="hint-line">Source conflicts are resolved conservatively in the library: nail values use the downloaded PDF (roof 1,060 lb DF/SP rather than a 1,070 lb web snippet); #9 SD screws use ESR-3096 floor 990 / snow 1,140 / roof 1,240 / uplift 1,180 lb rather than higher web values. Higher #10 SD10212 values are excluded. Confirm the printed connector installation guide and current evaluation report before fabrication.</div>
    </div>
  );
}

function ConnectionCard({ ev }: { ev: ConnectionEvaluation }) {
  const [openSources, setOpenSources] = useState(false);
  const [openDetail, setOpenDetail] = useState(true);
  return (
    <div className={`r2-conn-card st-${ev.status === 'verified' ? 'pass' : ev.status === 'failed' ? 'fail' : 'warn'}`}>
      <div className="r2-conn-head">
        <div><strong>{ev.name}</strong><span className="muted small"> · {ev.productModel ?? 'no product'} · {ev.scheduleLabel ?? 'no applicable schedule'}</span></div>
        <span className={`pill ${ev.status === 'verified' ? 'stock' : ev.status === 'failed' ? 'err' : 'warn'}`}>{ev.status.toUpperCase()}</span>
      </div>
      <div className="r2-alt-metrics">
        <div><span>Governing demand</span><b>{ev.demandLb !== undefined ? `${ev.demandLb.toFixed(1)} lb` : 'not established'}</b></div>
        <div><span>Tabulated allowable</span><b>{ev.capacityLb !== undefined ? `${ev.capacityLb.toFixed(1)} lb` : 'not established'}</b></div>
        <div><span>Utilization</span><b>{ev.utilizationPct !== undefined ? `${ev.utilizationPct.toFixed(1)}%` : '—'}</b></div>
        <div><span>Hangers</span><b>{ev.takeoff[0]?.connectionCount ?? 0}</b></div>
      </div>
      <div className="r2-conn-members"><span><b>Carried:</b> {ev.carriedFormatted ?? '—'}</span><span><b>Support:</b> {ev.supportFormatted ?? '—'}</span></div>
      <div className="r2-conn-card-body">
        <div><b>What goes where</b><p>{ev.card.whatGoesWhere}</p></div>
        <div><b>How many</b><p>{ev.card.howMany}</p></div>
        <div><b>Tool / bit</b><p>{ev.card.tool}</p></div>
        <div><b>Installation order &amp; inspection (before what)</b><p>{ev.card.sequence}</p></div>
        <div><b>Why / load basis</b><p>{ev.card.why}</p></div>
        <div><b>Limits / forbidden substitutions</b><p>{ev.card.limits}</p></div>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpenDetail(!openDetail)}>{openDetail ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Checks ({ev.checks.length}) &amp; takeoff</button>
      {openDetail && (
        <div className="r2-conn-detail">
          <table className="data-table compact"><thead><tr><th>Status</th><th>Check</th><th>Evidence / calculation</th></tr></thead><tbody>
            {ev.checks.map((c) => <tr key={c.id}><td><span className={`pill ${c.status === 'verified' ? 'stock' : c.status === 'failed' ? 'err' : 'warn'}`}>{c.status}</span></td><td><b>{c.title}</b></td><td>{c.detail}{c.consequence && <div className="r2-consequence"><b>Consequence:</b> {c.consequence}</div>}</td></tr>)}
          </tbody></table>
          <div className="two-col">
            <div>
              <div className="side-label in-panel">Fastener takeoff (per connection → total)</div>
              {ev.takeoff.map((t, i) => <div key={i} className="usage-row"><strong>{t.group} — {t.model}</strong><span>{t.qtyPerConnection} × {t.connectionCount} = <b>{t.totalQty} {t.unit}{t.totalQty === 1 ? '' : 's'}</b></span><small>{t.spec}</small></div>)}
            </div>
            <div>
              <div className="side-label in-panel">Retail pack rounding (listing snapshots / unknown)</div>
              {ev.packages.map((p) => <div key={p.catalogKey} className="usage-row"><strong>{p.packs} × {p.label}</strong><span>{p.unitsNeeded} units needed · pack {p.packQty} · {money(p.unitPrice)} each ({p.priceConfidence}) · ext. <b>{p.unknownPrice ? 'UNKNOWN (not free)' : money(p.extended)}</b></span><small>catalog key: {p.catalogKey}</small></div>)}
            </div>
          </div>
        </div>
      )}
      <button className="btn btn-ghost btn-sm" onClick={() => setOpenSources(!openSources)}>{openSources ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Sources consulted ({ev.sources.length})</button>
      {openSources && <div className="r2-sources"><ul>{ev.sources.map((s) => <li key={s}><code>{s}</code> — see report.md Connection library section for title, issuer, URL, retrieval date, edition/location, use and limits.</li>)}</ul></div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Floor / finish buildup panel
// ---------------------------------------------------------------------------
export function BuildupPanel({ project, analysis, runOps, toast }: { project: Project; analysis: Analysis; runOps: (ops: any[], label?: string) => Promise<any>; toast: (m: string, k?: string) => void }) {
  const b = analysis.buildUp;
  const bu = project.buildUp;
  if (!b || !bu) return <div className="dock-body"><div className="empty-note">No floor/finish buildup on this project. Open <b>Doorway floor buildup — what-if finishes</b> or add a build-up to test layer thickness, door interference and exterior references.</div></div>;
  const svg = renderFloorBuildupSvg(project, analysis);
  const setOpening = (patch: Record<string, unknown>) => runOps([{ op: 'setBuildUpOpening', patch }], 'Opening detail change');
  const setLocks = (patch: Record<string, unknown>) => runOps([{ op: 'setBuildUpLocks', patch }], 'Buildup lock change');
  return (
    <div className="dock-body r2-panel">
      <div className="dock-toolbar"><div><strong><Layers size={14} /> Floor / finish buildup — physical arithmetic before buying or cutting</strong><div className="muted small">Exact inches internally; catalog, field-measured and assumed layer evidence are kept distinct. Carpet/finish moisture suitability is evaluated separately and left unresolved.</div></div></div>
      <div className="r2-plain"><Info size={15} /><div>{b.plainLanguage}</div></div>
      <div className="metric-row">
        <div className="metric"><span>Baseline total</span><strong>{b.baselineTotalIn.toFixed(4)} in</strong><small>brief arithmetic fixture</small></div>
        <div className="metric"><span>Current total</span><strong>{b.totalIn.toFixed(4)} in</strong><small>{b.deltaIn >= 0 ? '+' : ''}{b.deltaIn.toFixed(4)} in vs baseline</small></div>
        <div className={`metric ${b.finishedElevationStatus === 'failed' ? 'bad' : ''}`}><span>Finished-floor lock</span><strong>{b.finishedElevationStatus.toUpperCase()}</strong><small>target {bu.locks.targetFinishedIn !== undefined ? `${bu.locks.targetFinishedIn.toFixed(4)} in` : 'not set'} ({bu.locks.finishedFloor})</small></div>
        <div className={`metric ${b.door.status === 'failed' ? 'bad' : 'good'}`}><span>Door gap / interference</span><strong>{b.door.gapAfterIn.toFixed(4)} in</strong><small>interference {b.door.interferenceIn.toFixed(4)} in · initial {b.door.initialGapIn.toFixed(4)} in</small></div>
        <div className="metric"><span>Exterior panel delta</span><strong>{b.exterior.deltaIn.toFixed(4)} in</strong><small>{b.exterior.status.toUpperCase()} · framing reference</small></div>
        <div className="metric"><span>Trim all the way around?</span><strong>NO</strong><small>{b.affected.scope}</small></div>
      </div>
      <div className="r2-two-col">
        <div>
          <div className="side-label in-panel">Layers (bottom → top) — edit thickness, mark evidence source</div>
          <table className="data-table compact">
            <thead><tr><th>Layer</th><th>Baseline</th><th>Current (in)</th><th>Source</th><th>Action</th></tr></thead>
            <tbody>
              {b.layers.map((l) => {
                const base = b.baselineLayers.find((x) => x.id === l.id);
                return <LayerEditor key={l.id} projectId={project.id} layer={l} baselineThickness={base?.thicknessIn} locked={project.locked} runOps={runOps} toast={toast} />;
              })}
            </tbody>
          </table>
          <div className="r2-fixes">
            {b.fixes.map((f) => <div key={f.id} className={`r2-fix ${f.feasible ? '' : 'infeasible'}`}><strong>{f.label}{f.feasible ? '' : ' — not feasible as modeled'}</strong><p>{f.description}</p><small>{f.requires ? `Requires: ${f.requires}. ` : ''}{f.costImpact ?? ''}</small></div>)}
          </div>
        </div>
        <div>
          <div className="side-label in-panel">Locks &amp; opening detail</div>
          <div className="r2-form-grid">
            <label>Finished-floor lock
              <select value={bu.locks.finishedFloor} onChange={(e) => void setLocks({ finishedFloor: e.target.value, ...(e.target.value === 'fixed' && bu.locks.targetFinishedIn === undefined ? { targetFinishedIn: b.totalIn } : {}) })}>
                <option value="fixed">fixed — hold target elevation</option><option value="free">free — accept changes</option>
              </select>
            </label>
            <label>Target finished floor (in above base datum)
              <input type="number" step="0.0625" defaultValue={bu.locks.targetFinishedIn ?? b.baselineTotalIn} key={`target-${bu.locks.targetFinishedIn}`} disabled={bu.locks.finishedFloor !== 'fixed'} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v - (bu.locks.targetFinishedIn ?? -1)) > 1e-9) void setLocks({ targetFinishedIn: v }); }} />
            </label>
            <label>Initial door gap (in)
              <input type="number" step="0.0625" defaultValue={bu.opening.initialGapIn} key={`gap-${bu.opening.initialGapIn}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v - bu.opening.initialGapIn) > 1e-9) void setOpening({ initialGapIn: v }); }} />
            </label>
            <label className="r2-check"><input type="checkbox" checked={bu.opening.doorBottomFixed} onChange={(e) => void setOpening({ doorBottomFixed: e.target.checked })} /> Door bottom stays fixed</label>
            <label className="r2-check"><input type="checkbox" checked={bu.opening.finishStopsAtBoundary} onChange={(e) => void setOpening({ finishStopsAtBoundary: e.target.checked })} /> Finish stops at the opening boundary (localized transition)</label>
            <label className="r2-check"><input type="checkbox" checked={bu.opening.swingInward} onChange={(e) => void setOpening({ swingInward: e.target.checked })} /> Door swings inward over this finish</label>
            <label>Exterior panel reference
              <select value={bu.exterior?.panelReference ?? 'framing'} onChange={(e) => runOps([{ op: 'setBuildUpExterior', patch: { panelReference: e.target.value } }], 'Exterior panel reference change')}>
                <option value="framing">framing datum (do not trim panels for interior buildup)</option><option value="finished-floor">finished floor (height trim would follow)</option>
              </select>
            </label>
            <label className="r2-check"><input type="checkbox" checked={bu.exterior?.framingUnchanged ?? true} onChange={(e) => runOps([{ op: 'setBuildUpExterior', patch: { framingUnchanged: e.target.checked } }], 'Framing unchanged toggle')} /> Framing reference stays unchanged</label>
          </div>
          <div className={`r2-status-box ${b.door.status === 'failed' ? 'bad' : 'good'}`}><strong>Door under rigid-envelope model: {b.door.status.toUpperCase()}</strong><p>{b.door.message}</p><p className="muted">{b.door.boundaryMessage}</p></div>
          <div className={`r2-status-box ${b.exterior.status === 'failed' ? 'bad' : b.exterior.status === 'verified' ? 'good' : 'warn'}`}><strong>Exterior reference: {b.exterior.status.toUpperCase()}</strong><p>{b.exterior.message}</p></div>
          <div className="r2-status-box warn"><strong>Finish/moisture suitability: UNRESOLVED (separate decision)</strong><p>{b.door.moistureSuitability}</p></div>
          {b.conflicts.length > 0 && <div className="r2-status-box bad"><strong>Over-constrained locks</strong>{b.conflicts.map((c, i) => <p key={i}>{c}</p>)}</div>}
          {bu.opening.thresholdStepIn !== undefined && bu.opening.codeMaxStepIn !== undefined && <div className="r2-status-box"><strong>Threshold step after buildup: {(bu.opening.thresholdStepIn + Math.max(0, b.deltaIn)).toFixed(3)} in</strong><p className="muted">Configured planning limit {bu.opening.codeMaxStepIn.toFixed(2)} in; confirm local code and threshold product.</p></div>}
        </div>
      </div>
      <div className="r2-svg-card" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="hint-line">To resolve and compare options, open <b>Compare</b>: stop finish at opening, trim door bottom, unlock floor, use thinner layers, or a combined boundary + unlock option. Catalog-only thickness edits, field measurements and store substitutions all update geometry arithmetic, quantities, prices, report sections and drawings when you enter them above or via material override preview.</div>
    </div>
  );
}

function LayerEditor({ projectId, layer, baselineThickness, locked, runOps, toast }: { projectId: string; layer: FloorBuildUpLayer; baselineThickness?: number; locked: boolean; runOps: (ops: any[], label?: string) => Promise<any>; toast: (m: string, k?: string) => void }) {
  const [thick, setThick] = useState(String(layer.thicknessIn));
  const [source, setSource] = useState<FloorBuildUpLayer['source']>(layer.source === 'baseline' ? 'catalog' : layer.source);
  const [evidence, setEvidence] = useState(layer.evidence ?? '');
  useEffect(() => { setThick(String(layer.thicknessIn)); setSource(layer.source === 'baseline' ? 'catalog' : layer.source); setEvidence(layer.evidence ?? ''); }, [layer.thicknessIn, layer.source, layer.evidence]);
  const apply = async () => {
    const v = Number(thick);
    if (!Number.isFinite(v) || v < 0) { toast('Layer thickness must be zero or positive.', 'err'); return; }
    await runOps([{ op: 'setBuildUpLayerThickness', layerId: layer.id, thicknessIn: v, source, evidence: evidence || undefined }], `Buildup layer ${layer.name}`);
  };
  return (
    <tr>
      <td><b>{layer.name}</b>{layer.compressible && <span className="pill warn" style={{ marginLeft: 5 }}>compressible</span>}<div className="muted small">{layer.productKey ?? layer.material}</div></td>
      <td>{baselineThickness !== undefined ? `${baselineThickness.toFixed(4)} in` : '—'}</td>
      <td><input className="r2-num" type="number" step="0.0625" min="0" value={thick} disabled={locked} onChange={(e) => setThick(e.target.value)} /></td>
      <td><select value={source} disabled={locked} onChange={(e) => setSource(e.target.value as FloorBuildUpLayer['source'])}><option value="catalog">catalog thickness</option><option value="field">field measurement</option><option value="store-substitution">store substitution</option><option value="assumed">assumed</option></select><input className="r2-evidence" type="text" placeholder="evidence label / product" value={evidence} disabled={locked} onChange={(e) => setEvidence(e.target.value)} /></td>
      <td><button className="btn btn-primary btn-sm" disabled={locked} onClick={() => void apply()}><Save size={12} /> Apply</button></td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Physical journal / build log
// ---------------------------------------------------------------------------
export function BuildLogPanel({ project, analysis, onChanged, toast }: { project: Project; analysis: Analysis; onChanged: () => void; toast: (m: string, k?: string) => void }) {
  const [journal, setJournal] = useState<PhysicalEvent[]>([]);
  const [ledger, setLedger] = useState<PhysicalLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [unitId, setUnitId] = useState('');
  const [actualLength, setActualLength] = useState('');
  const [actualWidth, setActualWidth] = useState('');
  const [actualHeight, setActualHeight] = useState('');
  const [actualThickness,setActualThickness] = useState('');
  const [measureName, setMeasureName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<ShortCutRecovery | null>(null);
  const [chosenOption, setChosenOption] = useState<string>('');

  const unitOptions = useMemo(() => {
    const out: Array<{ unitId: string; partId: string; label: string; qty: number; index: number; part: typeof analysis.scene.parts[number] }> = [];
    for (const p of analysis.scene.parts) {
      const qty = Math.max(1, Math.round(p.qty));
      const existing = new Set((ledger?.units ?? []).filter((u) => u.partId === p.id && u.status !== 'pending').map((u) => u.unitId));
      for (let k = 1; k <= Math.min(qty, 20); k++) {
        const uid = `${p.id}#${k}`;
        out.push({ unitId: uid, partId: p.id, label: `#${k} ${p.description} — ${p.componentName}${existing.has(uid) ? ' (has physical record)' : ''}`, qty, index: k, part: p });
      }
    }
    return out;
  }, [analysis, ledger]);
  useEffect(() => {
    if (!unitId && unitOptions.length) {
      const pending = (ledger?.units ?? []).find((u) => u.status === 'pending');
      setUnitId(pending?.unitId ?? unitOptions[0].unitId);
    }
  }, [unitOptions, unitId, ledger]);
  const selected = unitOptions.find((o) => o.unitId === unitId) ?? (ledger ? (() => { const u = ledger.units.find((x) => x.unitId === unitId); if (!u) return undefined; const part = analysis.scene.parts.find((p) => p.id === u.partId); return part ? { unitId, partId: u.partId, label: u.unitId, qty: Math.round(part.qty), index: 1, part } : undefined; })() : undefined);
  const refresh = async () => {
    setLoading(true);
    try {
      const res = await api(`/api/projects/${project.id}/physical`);
      setJournal(res.journal ?? []); setLedger(res.ledger ?? null);
    } catch (e) { toast((e as Error).message, 'err'); } finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project.id]);
  const postEvents = async (events: any[], msg: string) => {
    setBusy(true);
    try {
      const res = await api(`/api/projects/${project.id}/journal`, { body: { events } });
      toast(`${msg} ${res.message ?? ''}`, 'ok');
      await refresh(); onChanged();
      return res;
    } catch (e) { toast((e as Error).message, 'err'); return null; } finally { setBusy(false); }
  };
  const partPayload = () => {
    const p = selected?.part;
    if (!p) return {};
    return { material: p.stock.material, kind: p.stock.kind, thicknessIn: p.stock.kind === 'sheet' ? p.stock.thickness : undefined, nominal: p.stock.kind === 'linear' ? p.stock.nominal : undefined, requiredWidthIn: p.stock.width, requiredLengthIn: p.stock.length, requiredThicknessIn: p.stock.kind === 'sheet' ? p.stock.thickness : undefined };
  };
  const record = async (kind: PhysicalEvent['kind']) => {
    if (!selected) { toast('Select a cut unit first.', 'err'); return; }
    const len = actualLength.trim() !== '' ? Number(actualLength) : undefined;
    const wid = actualWidth.trim() !== '' ? Number(actualWidth) : undefined;
    const hgt = actualHeight.trim() !== '' ? Number(actualHeight) : undefined;
    const thick = actualThickness.trim() !== '' ? Number(actualThickness) : undefined;
    if ([len,wid,hgt,thick].some(v=>v!==undefined && (!Number.isFinite(v) || v<=0))) {toast('Measured dimensions must be positive finite numbers.', 'err');return;}
    if(kind==='salvage' && (len===undefined || wid===undefined || thick===undefined)){toast('Enter actual length, width and thickness of the salvaged piece. Do not use trade/nominal dimensions.', 'err');return;}
    if ((kind === 'short' || kind === 'salvage') && len === undefined && wid === undefined) { toast('Actual length or width is required for a short cut / salvaged offcut.', 'err'); return; }
    if (kind === 'measure' && !measureName.trim()) { toast('Give the measurement/as-built item a name.', 'err'); return; }
    const base: any = { projectId: project.id, kind, unitId: kind === 'measure' || kind === 'salvage' ? undefined : selected.unitId, partId: selected.partId, qty: 1, note: note.trim() || undefined };
    if (len !== undefined) base.actualLengthIn = len;
    if (wid !== undefined) base.actualWidthIn = wid;
    if (hgt !== undefined) base.actualHeightIn = hgt;
    if (thick !== undefined && kind==='salvage') base.actualThicknessIn = thick;
    if (kind === 'short' || kind === 'salvage' || kind === 'cut' || kind === 'measure') base.payload = { ...partPayload(), ...(kind === 'measure' ? { name: measureName.trim(), location: note.trim() || undefined } : {}) };
    const res = await postEvents([base], kind === 'short' ? 'Recorded short/damaged cut.' : kind === 'salvage' ? 'Salvaged offcut recorded as a single-use physical asset.' : kind === 'cut' ? 'Cut recorded.' : kind === 'install' ? 'Installed unit recorded.' : kind === 'measure' ? 'As-built measurement recorded.' : `Recorded ${kind}.`);
    if (res) { setNote(''); if (kind === 'salvage') { setActualLength(''); setActualWidth(''); setActualThickness(''); } }
  };
  const correctEvent = async (ev: PhysicalEvent) => {
    if (!window.confirm(`Append a compensating correction that reverses event #${ev.seq} (${ev.kind})? The original entry stays in the journal; design revisions are untouched.`)) return;
    await postEvents([{ projectId: project.id, kind: 'correct', reversesEventId: ev.id, note: `Correction of #${ev.seq}: ${note.trim() || 'entered by mistake'}` }], 'Correction appended.');
    setRecovery(null);
  };
  const planRecovery = async (shortEventId: string) => {
    setBusy(true);
    try {
      const res = await api(`/api/projects/${project.id}/journal/recovery/${encodeURIComponent(shortEventId)}`);
      setRecovery(res.plan); setChosenOption(res.plan.recommendedOptionId ?? '');
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const acceptRecovery = async () => {
    if (!recovery || !chosenOption) return;
    setBusy(true);
    try {
      const res = await api(`/api/projects/${project.id}/journal/recovery/${encodeURIComponent(recovery.shortEventId)}`, { body: { optionId: chosenOption } });
      toast(res.message, 'ok'); setRecovery(null); await refresh(); onChanged();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const kindLabel = (k: string, ev: PhysicalEvent) => k === 'short' ? 'CUT SHORT' : k === 'salvage' ? 'SALVAGED OFFCUT' : k === 'recover' ? 'RECOVERY' : k === 'correct' ? 'CORRECTION' : k.toUpperCase();
  return (
    <div className="dock-body r2-panel">
      <div className="dock-toolbar"><div><strong><ClipboardList size={14} /> Physical build journal — what actually happened, independent of design undo</strong><div className="muted small">Append-only events for cut / cut-short / installed / salvaged offcut / measured / corrections. A short board stays short when design revisions are undone. Corrections are compensating entries. Duplicate imports are ignored by source id.</div></div><span className="flex-spacer" /><button className="btn btn-ghost btn-sm" onClick={() => void refresh()} disabled={loading}>{loading ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Refresh journal</button></div>
      <div className="metric-row">
        <div className="metric"><span>Journal entries</span><strong>{ledger?.eventCount ?? 0}</strong><small>{ledger?.effectiveEventCount ?? 0} effective</small></div>
        <div className="metric"><span>Cut units</span><strong>{ledger?.totals.cut ?? 0}</strong><small>of {ledger?.totals.totalUnits ?? analysis.scene.parts.reduce((s, p) => s + Math.round(p.qty), 0)} modeled units</small></div>
        <div className={`metric ${(ledger?.totals.short ?? 0) > 0 ? 'bad' : ''}`}><span>Short / damaged</span><strong>{ledger?.totals.short ?? 0}</strong><small>needs recovery or scrap</small></div>
        <div className="metric"><span>Installed</span><strong>{ledger?.totals.installed ?? 0}</strong><small>as-built record</small></div>
        <div className="metric"><span>Salvaged offcuts available</span><strong>{ledger?.totals.offcutsAvailable ?? 0}</strong><small>single-use physical assets</small></div>
        <div className="metric"><span>Corrections</span><strong>{ledger?.correctedEventIds.length ?? 0}</strong><small>compensating entries</small></div>
      </div>
      <div className="r2-two-col">
        <div className="r2-journal-form">
          <div className="side-label in-panel">Record a physical event</div>
          <label className="r2-field">Cut unit / part
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {unitOptions.length === 0 && <option value="">No cut parts in this project</option>}
              {unitOptions.map((o) => <option key={o.unitId} value={o.unitId}>{o.label}</option>)}
            </select>
          </label>
          <div className="r2-form-grid">
            <label>Actual length (in)<input type="number" step="0.0625" value={actualLength} onChange={(e) => setActualLength(e.target.value)} placeholder={selected ? `required ${fmt(selected.part.stock.length)}` : 'in'} /></label>
            <label>Actual width (in, sheets/offcuts)<input type="number" step="0.0625" value={actualWidth} onChange={(e) => setActualWidth(e.target.value)} placeholder="optional" /></label>
            <label>As-built name (measurement only)<input type="text" value={measureName} onChange={(e) => setMeasureName(e.target.value)} placeholder="e.g., rough opening width" /></label>
            <label>Height (in, measurement only)<input type="number" step="0.0625" value={actualHeight} onChange={(e) => setActualHeight(e.target.value)} placeholder="optional" /></label>
            <label>Actual thickness (in, offcut)<input aria-label="Measured offcut thickness" type="number" min="0.001" step="any" value={actualThickness} onChange={e=>setActualThickness(e.target.value)} placeholder="required for salvage"/></label>
          </div>
          <label className="r2-field">Note / location / saw / reason<input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g., cut 1 in short on miter saw; left piece kept" /></label>
          <div className="r2-journal-buttons">
            <button className="btn btn-primary btn-sm" disabled={busy || !selected} onClick={() => void record('cut')}><CheckCircle2 size={13} /> Record cut (good)</button>
            <button className="btn btn-ghost btn-sm" disabled={busy || !selected} onClick={() => void record('short')}><TriangleAlert size={13} /> Record cut short</button>
            <button className="btn btn-ghost btn-sm" disabled={busy || !selected} onClick={() => void record('install')}><Save size={13} /> Mark installed</button>
            <button className="btn btn-ghost btn-sm" disabled={busy || !selected} onClick={() => void record('salvage')}><Layers size={13} /> Salvage offcut (actual dims)</button>
            <button className="btn btn-ghost btn-sm" disabled={busy || !selected} onClick={() => void record('measure')}><Ruler size={13} /> Record as-built measurement</button>
          </div>
          <div className="hint-line">Short cut requires actual length or width. Salvaging requires actual length, width and thickness; material and nominal identity come from the selected part. Confirm the saved piece matches that identity. This adds a single-copy offcut asset that can be consumed by at most one later recovery — the same offcut cannot be used twice. Measurement events are as-built notes and do not silently rewrite the design.</div>
          {recovery && (
            <div className="r2-recovery">
              <div className="r2-recovery-head"><strong><Wrench size={14} /> Recovery plan — {recovery.description}</strong><button className="icon-btn" onClick={() => setRecovery(null)}>×</button></div>
              <div className="muted small">Required: {recovery.required.kind} {recovery.required.material}{recovery.required.nominal ? ` ${recovery.required.nominal}` : recovery.required.thickness ? ` ${recovery.required.thickness} in` : ''} {fmt(recovery.required.widthIn)} × {fmt(recovery.required.lengthIn)} in. Actual from short event: {recovery.actual.lengthIn !== undefined ? `${fmt(recovery.actual.lengthIn)} in length` : ''}{recovery.actual.widthIn !== undefined ? `, ${fmt(recovery.actual.widthIn)} in width` : ''}.</div>
              {recovery.alreadyRecovered && <div className="r2-status-box good"><strong>Recovery already recorded</strong><p>A recovery plan, re-cut or install is recorded for this short unit. A purchase plan is not evidence of a replacement cut or installation; no second material is allocated.</p>{recovery.notes.map((n,i)=><small key={i}>{n}</small>)}</div>}
              {!recovery.alreadyRecovered && <>
                {recovery.options.map((o) => <label key={o.id} className={`r2-recovery-opt ${!o.feasible ? 'infeasible' : ''}`}><input type="radio" name="recovery-opt" checked={chosenOption === o.id} disabled={!o.feasible} onChange={() => setChosenOption(o.id)} /><div><strong>{o.label}{o.id === recovery.recommendedOptionId ? ' — least-cost valid option' : ''}</strong><p>{o.detail}</p>{o.warning && <small className="warn-text">{o.warning}</small>}</div></label>)}
                {recovery.notes.map((n, i) => <div key={i} className="muted small">• {n}</div>)}
                <button className="btn btn-primary btn-sm" disabled={busy || !chosenOption} onClick={() => void acceptRecovery()}><CheckCircle2 size={13} /> Record selected recovery (consume stock/offcut once or plan purchase)</button>
                {recovery.minimumExtraPurchase && <div className="r2-warn"><TriangleAlert size={13} /> Minimum additional purchase if no stock/offcut is valid: 1 × {recovery.minimumExtraPurchase.name} — {recovery.minimumExtraPurchase.unknownPrice ? 'price UNKNOWN (not treated as free)' : money(recovery.minimumExtraPurchase.cost)}. Combine multiple shorts before buying to share a pack.</div>}
              </>}
            </div>
          )}
        </div>
        <div>
          <div className="side-label in-panel">Short / damaged units needing a practical way forward ({ledger?.shortUnits.length ?? 0})</div>
          {(!ledger || ledger.shortUnits.length === 0) && <div className="empty-note small good">No short or damaged cuts recorded. Record a short cut on the left to test reallocation and minimum extra purchase.</div>}
          {ledger?.shortUnits.map((u) => (
            <div key={u.unitId} className="r2-short-card">
              <div><strong>{u.description}</strong><small>{u.componentName} · {u.unitId}{u.actualLengthIn !== undefined ? ` · actual ${fmt(u.actualLengthIn)} in` : ''}{u.actualWidthIn !== undefined ? ` × ${fmt(u.actualWidthIn)} in` : ''}{u.note ? ` · ${u.note}` : ''}</small></div>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void planRecovery(u.events[u.events.length - 1] ?? '')}><Wrench size={13} /> Try reallocation / minimum buy</button>
            </div>
          ))}
          <div className="side-label in-panel">Salvaged offcuts &amp; physical assets ({ledger?.offcuts.length ?? 0})</div>
          {(!ledger || ledger.offcuts.length === 0) && <div className="empty-note small">No salvaged offcuts yet. A salvaged offcut is a one-copy physical asset; it is consumed only once and never reused by a second recovery.</div>}
          {ledger?.offcuts.map((a: PhysicalAsset) => <div key={a.assetId} className="usage-row"><strong>{a.assetId} {a.remainingQty > 0 ? <span className="pill stock">available</span> : <span className="pill err">consumed once</span>}</strong><span>{(a.material ?? 'material?')}{a.nominal ? ` ${a.nominal}` : a.thicknessInSpec !== undefined ? ` ${a.thicknessInSpec} in` : ''} · {a.widthIn !== undefined && a.widthIn !== a.lengthIn ? `${fmt(a.widthIn, 2)} × ` : ''}{fmt(a.lengthIn ?? 0, 2)} in · {a.label}</span><small>{a.sourceEventId ? `salvage event ${a.sourceEventId}` : ''}{a.consumedBy.length ? ` · consumed by ${a.consumedBy.join(', ')}` : ''}</small></div>)}
          <div className="side-label in-panel">As-built measurements ({ledger?.measures.length ?? 0})</div>
          {(!ledger || ledger.measures.length === 0) && <div className="empty-note small">Record as-built measurements on the left. They stay with the physical journal for future fit/reuse and conflict checks.</div>}
          {ledger?.measures.map((m) => <div key={m.eventId} className="usage-row"><strong>{m.name}</strong><span>{m.actualLengthIn !== undefined ? `${fmt(m.actualLengthIn)} in` : ''}{m.actualWidthIn !== undefined ? ` × ${fmt(m.actualWidthIn)} in` : ''}{m.actualHeightIn !== undefined ? ` × ${fmt(m.actualHeightIn)} in` : ''}{m.location ? ` · ${m.location}` : ''}</span><small>{new Date(m.at).toLocaleString()}{m.note ? ` · ${m.note}` : ''}</small></div>)}
        </div>
      </div>
      <div className="side-label in-panel">Append-only journal ({journal.length} entries) — latest last</div>
      <div className="r2-journal-list">
        {journal.length === 0 && <div className="empty-note small">No physical events yet. Design undo/redo does not touch this journal.</div>}
        {journal.map((ev) => {
          const corrected = ledger?.correctedEventIds.includes(ev.id);
          const isRecoveryShort = ev.kind === 'short' && ledger?.shortUnits.some((u) => u.events.includes(ev.id));
          const unitDesc = ev.unitId ? (ledger?.units.find((u) => u.unitId === ev.unitId)?.description ?? ev.unitId) : ev.partId ? (analysis.scene.parts.find((p) => p.id === ev.partId)?.description ?? ev.partId) : '';
          return (
            <div key={ev.id} className={`r2-journal-row kind-${ev.kind} ${corrected ? 'corrected' : ''}`}>
              <div className="r2-journal-seq">#{ev.seq}</div>
              <div className="r2-journal-main">
                <div><span className={`pill ${ev.kind === 'short' || ev.kind === 'damage' ? 'err' : ev.kind === 'correct' ? 'warn' : ev.kind === 'salvage' || ev.kind === 'cut' || ev.kind === 'install' ? 'stock' : 'subtle'}`}>{kindLabel(ev.kind, ev)}</span>{corrected && <span className="pill warn">compensated</span>} <strong>{unitDesc || (typeof ev.payload?.name === 'string' ? ev.payload.name : ev.note || '')}</strong></div>
                <div className="muted small">{new Date(ev.at).toLocaleString()} · {ev.kind === 'measure' && typeof ev.payload?.name === 'string' ? `${ev.payload.name}: ` : ''}{ev.actualLengthIn !== undefined ? `${fmt(ev.actualLengthIn)} in` : ''}{ev.actualWidthIn !== undefined ? ` × ${fmt(ev.actualWidthIn)} in` : ''}{ev.actualHeightIn !== undefined ? ` × ${fmt(ev.actualHeightIn)} in` : ''}{ev.unitId ? ` · unit ${ev.unitId.split('#').slice(-1)[0]}` : ''}{ev.assetId ? ` · asset ${ev.assetId}` : ''}{ev.note ? ` · ${ev.note}` : ''}{ev.kind === 'recover' ? ' · stock/offcut consumed once; extra purchase recorded if applicable' : ''}{ev.kind === 'correct' ? ` · reverses event ${ev.reversesEventId}` : ''}</div>
              </div>
              <div className="r2-journal-actions">
                {isRecoveryShort && !corrected && <button className="btn btn-ghost btn-sm" onClick={() => void planRecovery(ev.id)}><Wrench size={12} /> Recovery</button>}
                {!corrected && ev.kind !== 'correct' && <button className="btn btn-ghost btn-sm" onClick={() => void correctEvent(ev)}>Correct (compensating)</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
