import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, BadgeCheck, Boxes, CheckCircle2, ChevronDown, ChevronRight, Circle, Clock, Layers, Loader2, Pause, Play,
  Ruler, Save, Search, Star, TriangleAlert, Wrench,
} from 'lucide-react';
import type { Analysis, Motion, Project } from '../engine/types';
import { EXISTING_OBJECT_PRESETS, searchObjectPresets, toolName, type ExistingObjectPreset } from '../engine/catalog';
import { COMPONENTS, getComponent } from '../engine/components';
import { buildBomModel, buildAssemblyTimeline, type BomBin, type BomModel, type BomSegment } from '../engine/bomView';
import type { PhysicalLedger } from '../engine/physical';
import { evaluateMotionPose, findMaxVerifiedPose, motionMax, poseOf, type PoseEvaluation } from '../engine/mechanisms';
import { api } from './api';

const fmt = (n: number, d = 3) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '') || '0';

function storageGet<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
function storageSet(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } }

// ---------------------------------------------------------------------------
// Palette: searchable, favorites, recent, my belongings, drag source
// ---------------------------------------------------------------------------
export type PalettePayload =
  | { kind: 'object'; key: string }
  | { kind: 'component'; type: string }
  | { kind: 'assembly'; libraryItemId: string };

export function PalettePanel({ project, analysis, state, onPlace, toast }: { project: Project; analysis: Analysis; state: any; onPlace: (payload: PalettePayload, x?: number, z?: number) => Promise<void>; toast: (m: string, k?: string) => void }) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [onlyFav, setOnlyFav] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => storageGet('bw-palette-favorites', ['tote-27gal', 'person-70', 'stock-2x4-96-flat', 'bench-vise']));
  const [recent, setRecent] = useState<string[]>(() => storageGet('bw-palette-recent', []));
  const addRecent = (key: string) => { const next = [key, ...recent.filter((x) => x !== key)].slice(0, 8); setRecent(next); storageSet('bw-palette-recent', next); };
  const toggleFav = (key: string) => { const next = favs.includes(key) ? favs.filter((x) => x !== key) : [...favs, key]; setFavs(next); storageSet('bw-palette-favorites', next); };
  const cats = ['All', 'Favorites', 'Recent', 'My belongings', ...Array.from(new Set(EXISTING_OBJECT_PRESETS.map((p) => p.category)))];
  const presetPool = useMemo(() => {
    let list = searchObjectPresets(query);
    if (cat === 'Favorites') list = list.filter((p) => favs.includes(p.key));
    else if (cat === 'Recent') list = recent.map((k) => EXISTING_OBJECT_PRESETS.find((p) => p.key === k)).filter(Boolean) as ExistingObjectPreset[];
    else if (cat === 'My belongings') list = list.filter((p) => p.owned);
    else if (cat !== 'All') list = list.filter((p) => p.category === cat);
    return list;
  }, [query, cat, favs, recent]);
  const componentPool = useMemo(() => {
    if (cat !== 'All' && cat !== 'Modules' && cat !== 'Favorites') return [];
    const q = query.trim().toLowerCase();
    return COMPONENTS.filter((c) => (!q || `${c.label} ${c.family} ${c.description}`.toLowerCase().includes(q))).slice(0, cat === 'All' && !q ? 6 : 24);
  }, [query, cat]);
  const assemblyPool = state.library ?? [];
  const dragStart = (e: React.DragEvent, payload: PalettePayload, key: string) => {
    e.dataTransfer.setData('application/x-buildworks-palette', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
    addRecent(key);
  };
  const place = async (payload: PalettePayload, key: string) => { addRecent(key); await onPlace(payload); };
  const dims = (p: ExistingObjectPreset) => `${fmt(p.width, 2)} × ${fmt(p.depth, 2)} × ${fmt(p.height, 2)} in`;
  return (
    <div className="inspector-body r22-palette">
      <div className="r22-palette-head">
        <div className="r22-palette-search"><Search size={14} /><input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: cinderblock, CMU, tote, vise, 2x4, 60 cm, plywood…" /></div>
        <div className="r22-palette-cats">{cats.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}{c === 'Favorites' ? ` (${favs.length})` : c === 'Recent' ? ` (${recent.length})` : ''}</button>)}</div>
        <div className="r22-palette-note"><InfoIcon /> Drag a card onto the <b>Plan view</b> or the <b>3D viewport</b> to place at the pointer; or click <b>Place</b>. Locked walls/projects block placement. Reference figures and stock pieces never become purchases.</div>
      </div>
      {componentPool.length > 0 && (
        <div className="r22-palette-section">
          <div className="side-label in-panel">Parametric modules — drag or click to add</div>
          <div className="r22-card-grid">
            {componentPool.map((c) => {
              const def = getComponent(c.type);
              return (
                <div key={c.type} className="r22-palette-card module" draggable onDragStart={(e) => dragStart(e, { kind: 'component', type: c.type }, `mod:${c.type}`)}>
                  <div className="r22-card-icon"><Boxes size={18} /></div>
                  <div className="r22-card-main"><strong>{c.label}</strong><small>{c.family}</small><p>{def?.description?.slice(0, 120)}</p></div>
                  <button className="btn btn-ghost btn-sm" disabled={project.locked} onClick={() => void place({ kind: 'component', type: c.type }, `mod:${c.type}`)}>Place</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {assemblyPool.length > 0 && (cat === 'All' || cat === 'Modules') && (
        <div className="r22-palette-section">
          <div className="side-label in-panel">Saved assemblies</div>
          <div className="r22-card-grid">
            {assemblyPool.map((l: any) => (
              <div key={l.id} className="r22-palette-card assembly" draggable onDragStart={(e) => dragStart(e, { kind: 'assembly', libraryItemId: l.id }, `asm:${l.id}`)}>
                <div className="r22-card-icon"><Star size={18} /></div>
                <div className="r22-card-main"><strong>{l.name}</strong><small>{fmt(l.dims.width, 1)} × {fmt(l.dims.depth, 1)} × {fmt(l.dims.height, 1)} in · {l.nodes.length} module(s)</small><p>Reusable assembly snapshot from {l.sourceProjectName}</p></div>
                <button className="btn btn-ghost btn-sm" disabled={project.locked} onClick={() => void place({ kind: 'assembly', libraryItemId: l.id }, `asm:${l.id}`)}>Place</button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="r22-palette-section">
        <div className="side-label in-panel">Objects, materials, people &amp; masonry — {presetPool.length} item(s) {query ? `matching “${query}”` : ''}</div>
        {presetPool.length === 0 && <div className="empty-note small">No match. Try “CMU”, “cinderblock”, “tote”, “vise”, “outlet”, “person”, “2x4”, or a metric size like “60 cm”.</div>}
        <div className="r22-card-grid">
          {presetPool.map((p) => (
            <div key={p.key} className={`r22-palette-card ${p.category === 'Person' ? 'person' : p.referenceOnly ? 'reference' : p.category === 'Stock material' ? 'stock' : ''}`} draggable onDragStart={(e) => dragStart(e, { kind: 'object', key: p.key }, p.key)} title={p.notes}>
              <button className={`r22-fav ${favs.includes(p.key) ? 'on' : ''}`} title="Favorite" onClick={() => toggleFav(p.key)}><Star size={13} /></button>
              <div className="r22-card-icon">{p.category === 'Person' ? '🧍' : p.category === 'Vehicle' ? '🚗' : p.category === 'Stock material' ? '▬' : p.category === 'Masonry' ? '▦' : p.category === 'Structure' ? '▥' : p.category === 'Tools & equipment' ? '🔧' : p.category === 'Electrical' ? '⏻' : '▣'}</div>
              <div className="r22-card-main">
                <strong>{p.name}</strong>
                <small>{dims(p)}{p.elevation ? ` · at ${p.elevation} in high` : ''}</small>
                {p.aliases?.length ? <small className="r22-aliases">Also: {p.aliases.slice(0, 5).join(', ')}</small> : null}
                <div className="r22-card-tags">{p.category !== 'Storage' && <span className="tag subtle">{p.category}</span>}{p.owned && <span className="tag good">my belongings / owned</span>}{p.referenceOnly && <span className="tag subtle">reference / no purchase</span>}{p.dimensionConfidence && <span className={`tag ${p.dimensionConfidence === 'verified' ? 'good' : 'subtle'}`}>{p.dimensionConfidence}</span>}</div>
                <p>{p.notes}</p>
              </div>
              <button className="btn btn-ghost btn-sm" disabled={project.locked} onClick={() => void place({ kind: 'object', key: p.key }, p.key)}>Place</button>
            </div>
          ))}
        </div>
      </div>
      <div className="hint-line">Search understands synonyms (cinderblock / CMU / concrete block), metric hints (e.g. 60 cm) and category aliases. Presets are clearly labeled typical/representative; edit dimensions from actual measurements in <b>Objects</b>. Drag/drop creates one undoable typed operation.</div>
    </div>
  );
}
function InfoIcon() { return <span className="r22-info">i</span>; }

// ---------------------------------------------------------------------------
// BOM visual + cutting diagrams + fabrication/assembly timeline (bidirectional)
// ---------------------------------------------------------------------------
const SEG_COLORS = ['#d9b37c', '#b9c9a6', '#c8b3d9', '#9ec5d6', '#e0b48f', '#a7c4bc', '#d6c38f', '#c4a6a6'];
function hashIdx(s: string, n: number) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h % n; }

export function BomViewPanel({ project, analysis, selectedPartIds, selectedUnitId = null, onSelectPart, onSelectUnit, onOpenStock, toast }: { project: Project; analysis: Analysis; selectedPartIds: string[]; selectedUnitId?: string | null; onSelectPart: (partId: string) => void; onSelectUnit?: (seg: BomSegment) => void; onOpenStock: () => void; toast: (m: string, k?: string) => void }) {
  const [ledger, setLedger] = useState<PhysicalLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'purchase' | 'stock' | 'selected'>('all');
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [compQuery, setCompQuery] = useState('');
  const load = async () => {
    setLoading(true);
    try { const res = await api(`/api/projects/${project.id}/physical`); setLedger(res.ledger ?? null); } catch { /* keep visual BOM even if journal endpoint fails */ } finally { setLoading(false); }
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project.id]);
  const bom = useMemo(() => buildBomModel(project, analysis, ledger), [project, analysis, ledger]);
  const timeline = useMemo(() => buildAssemblyTimeline(project, analysis, ledger, bom), [project, analysis, ledger, bom]);
  const sel = new Set(selectedPartIds);
  const isPicked = (s: BomSegment) => selectedUnitId ? s.unitId === selectedUnitId : sel.has(s.partId);
  const bins = bom.bins.filter((b) => filter === 'all' ? true : filter === 'selected' ? b.segments.some(isPicked) : b.source === filter);
  const allSegments = bom.bins.flatMap((b) => b.segments);
  const selectedSegments = allSegments.filter(isPicked);
  const segmentsFiltered = allSegments.filter((s) => !compQuery.trim() || `${s.localLabel} ${s.description} ${s.componentName} ${s.physicalStatus}`.toLowerCase().includes(compQuery.toLowerCase()));
  const selectSeg = (seg: BomSegment) => {
    if (onSelectUnit) onSelectUnit(seg); else onSelectPart(seg.partId);
    toast(`Selected ${seg.localLabel} (${seg.unitId.split('#').pop()}) · ${seg.description} — ${seg.linkMethod === 'deterministic-order' ? `highlights solid ${seg.solidIds[0] ?? '—'} in 3D` : seg.linkMethod === 'ambiguous' ? 'related solids highlighted (one-to-one mapping unproven)' : 'no linked solid'}. Source: ${seg.binLabel.replace(/^(Purchase|Stock): /, '')}.`, 'info');
  };
  const stageIcon = (state: string) => state === 'done' ? <CheckCircle2 size={14} /> : state === 'blocked' ? <AlertTriangle size={14} /> : state === 'active' ? <Clock size={14} /> : <Circle size={14} />;
  return (
    <div className="dock-body r22-bom">
      <div className="dock-toolbar">
        <div><strong><Layers size={14} /> BOM view — purchased &amp; stock materials → cuts → labeled components → installed 3D structure</strong><div className="muted small">Every diagram derives from the same revision stock allocation and physical journal. Click any labeled segment or component to highlight its physical solids in 3D; click a board in 3D to highlight its BOM segments. Dashed = cut edges/kerf, solid border = retained stock edge, hatch = reusable remnant/waste.</div></div>
        <span className="flex-spacer" />
        <div className="seg">{(['all', 'purchase', 'stock', 'selected'] as const).map((f) => <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f === 'all' ? 'All stock' : f === 'purchase' ? 'Purchased' : f === 'stock' ? 'Shop stock' : `Selected${selectedSegments.length ? ` (${selectedSegments.length})` : ''}`}</button>)}</div>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>{loading ? <Loader2 size={13} className="spin" /> : <Clock size={13} />} Refresh journal</button>
        <button className="btn btn-ghost btn-sm" onClick={onOpenStock}>Open stock plan maps</button>
      </div>
      <div className="metric-row">
        <div className="metric"><span>Sheet + board regions</span><strong>{bom.totalBins}</strong><small>{bom.purchaseBins} purchased · {bom.stockBins} shop stock</small></div>
        <div className="metric"><span>Fabricated units</span><strong>{bom.totalPhysicalUnits}</strong><small>{allSegments.length} placed segments in bins</small></div>
        <div className="metric"><span>Selected piece</span><strong>{selectedSegments[0]?.localLabel ?? (selectedPartIds.length ? (bom.traces[selectedPartIds[0]]?.labelCode ?? '—') : '—')}</strong><small>{selectedSegments[0] ? `${selectedSegments[0].description} · ${selectedSegments[0].linkMethod}` : selectedPartIds.length ? (bom.traces[selectedPartIds[0]]?.description ?? 'not placed') : 'click a segment, list row or 3D board'}</small></div>
        <div className="metric"><span>Physical progress</span><strong>{ledger ? `${ledger.totals.cut + ledger.totals.installed}/${ledger.totals.totalUnits}` : '—'}</strong><small>cut/installed of modeled units{ledger?.totals.short ? ` · ${ledger.totals.short} short` : ''}</small></div>
        <div className="metric"><span>Kerf / trim</span><strong>{project.preferences.kerfIn} in</strong><small>kerf · {project.preferences.trimAllowanceIn} in end trim</small></div>
        <div className="metric"><span>Waste/remnant</span><strong>{analysis.inventory.totals.sheetYieldPct.toFixed(1)}%</strong><small>sheet yield (not a saving until salvaged/measured)</small></div>
      </div>

      <div className={`r22-timeline ${timelineOpen ? '' : 'collapsed'}`}>
        <button className="r22-timeline-head" onClick={() => setTimelineOpen(!timelineOpen)}>{timelineOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<strong><Clock size={14} /> Interactive assembly timeline</strong><span className="muted">Materials → Fabrication → Assembly → Complete · click units/parts to highlight 3D</span></button>
        {timelineOpen && <div className="r22-timeline-stages">
          {timeline.map((st) => (
            <div key={st.id} className={`r22-stage state-${st.state}`}>
              <div className="r22-stage-head"><span>{stageIcon(st.state)}</span><strong>{st.label}</strong><span className="pill subtle">{st.state}</span><small>{st.summary}</small></div>
              <div className="r22-stage-items">
                {st.items.slice(0, 24).map((it) => {
                  const seg = it.partId ? allSegments.find((s) => s.partId === it.partId && (!it.unitId || s.unitId === it.unitId)) : undefined;
                  return <button key={it.id} className={`r22-stage-item state-${it.state} ${seg ? isPicked(seg) : !!it.partId && sel.has(it.partId) ? 'selected' : ''}`} disabled={!it.partId} onClick={() => { if (seg && onSelectUnit) selectSeg(seg); else if (it.partId) onSelectPart(it.partId); }} title={it.detail}><span>{stageIcon(it.state)}</span><div><b>{it.label}</b><small>{it.detail}</small></div></button>;
                })}
                {st.items.length > 24 && <div className="muted small">+ {st.items.length - 24} more item(s) — filter in the component list or Bins below.</div>}
              </div>
            </div>
          ))}
        </div>}
      </div>

      <div className="r22-bom-layout">
        <div className="r22-bins">
          {bins.length === 0 && <div className="empty-note">No stock/purchase regions match this filter. Purchase sheet goods/boards or adjust inventory to see cut layouts.</div>}
          {bins.map((bin) => <BomBinCard key={bin.id} project={project} bin={bin} selectedPartIds={sel} selectedUnitId={selectedUnitId} allSegments={allSegments} onSelectSeg={selectSeg} />)}
        </div>
        <aside className="r22-components">
          <div className="side-label in-panel">Fabricated components &amp; labels ({segmentsFiltered.length})</div>
          <div className="r22-palette-search small"><Search size={13} /><input type="text" placeholder="Filter labels, parts, status…" value={compQuery} onChange={(e) => setCompQuery(e.target.value)} /></div>
          <div className="r22-comp-list">
            {segmentsFiltered.map((s) => (
              <button key={s.unitId} className={`r22-comp-row ${isPicked(s) ? 'selected' : ''} status-${s.physicalStatus}`} onClick={() => selectSeg(s)}>
                <span className="r22-comp-label">{s.localLabel}</span>
                <div><strong>{s.description}</strong><small>{s.componentName} · {fmt(s.widthIn, 2)} × {fmt(s.heightIn, 2)} in · cut #{s.cutOrder} · {s.cutOps.join('+')}</small><small>{s.physicalStatus === 'pending' ? 'not fabricated (journal)' : `physical: ${s.physicalStatus}`}{s.stepTitle ? ` · install: ${s.stepTitle}` : ''}</small></div>
              </button>
            ))}
            {segmentsFiltered.length === 0 && <div className="empty-note small">No component segments match. Place a sheet/board or clear the filter.</div>}
          </div>
          <div className="r22-mapping-note"><b>Hardware / installation links:</b> {selectedSegments.length ? selectedSegments.slice(0, 2).map((s) => <div key={s.unitId}><code>{s.localLabel}</code> → {s.stepTitle ?? 'no linked step'}{s.hardwares.length ? ` · hardware: ${s.hardwares.map((h) => h).join(', ')}` : ' · no hardware listed'}</div>) : <span className="muted">Select a segment to see its step, hardware, step/install order, bin and physical events. Every link comes from the same part ID in the project model.</span>}</div>
        </aside>
      </div>
      <div className="hint-line">Traceability: label <code>P###-n</code> = part code + physical cut unit index; the same <code>partId#n</code> id is used by the physical journal. When the number of cut units equals the modelled solids for a part, unit k highlights only its own solid (for example one worktop layer, not its identical sibling). Where counts differ the selection is marked <b>related only</b> and never guesses a one-to-one map. Design revisions regenerate these links; physical fabrications remain in the journal.</div>
    </div>
  );
}

function BomBinCard({ project, bin, selectedPartIds, selectedUnitId, allSegments, onSelectSeg }: { project: Project; bin: BomBin; selectedPartIds: Set<string>; selectedUnitId: string | null; allSegments: BomSegment[]; onSelectSeg: (s: BomSegment) => void }) {
  const picked = (s: BomSegment) => selectedUnitId ? s.unitId === selectedUnitId : selectedPartIds.has(s.partId);
  const isSheet = bin.kind === 'sheet';
  const maxW = isSheet ? 470 : 620;
  const scale = isSheet ? Math.min(maxW / Math.max(bin.widthIn, 1), 300 / Math.max(bin.lengthIn, 1)) : Math.min(maxW / Math.max(bin.lengthIn, 1), 520 / Math.max(bin.lengthIn, 1));
  const padL = 44, padT = 26, padR = 24, padB = 42;
  const dw = isSheet ? bin.widthIn * scale : bin.lengthIn * scale;
  const dh = isSheet ? bin.lengthIn * scale : 54;
  const W = Math.ceil(padL + dw + padR), H = Math.ceil(padT + dh + padB);
  const selectedHere = bin.segments.some(picked);
  return (
    <div className={`r22-bin-card ${bin.source} ${selectedHere ? 'selected' : ''}`}>
      <div className="r22-bin-head">
        <div><span className={`pill ${bin.source === 'purchase' ? 'buy' : 'stock'}`}>{bin.source === 'purchase' ? 'PURCHASED' : 'SHOP STOCK'}</span><strong>{bin.label.replace(/^(Purchase|Stock): /, '')}</strong></div>
        <div className="r22-bin-meta">{bin.kind === 'sheet' ? `${fmt(bin.widthIn, 3)} × ${fmt(bin.lengthIn, 3)} in sheet` : `${fmt(bin.lengthIn, 2)} in board`} · {bin.material}{bin.thicknessIn !== undefined ? ` ${fmt(bin.thicknessIn, 4)} in` : bin.nominal ? ` ${bin.nominal}` : ''} · yield {bin.yieldPct.toFixed(1)}%{bin.leftoverLengthIn !== undefined ? ` · remainder ${fmt(bin.leftoverLengthIn, 3)} in` : ''}</div>
      </div>
      <div className="r22-bin-body">
        <div className="r22-diagram-wrap">
          {isSheet ? (
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label={`Cutting layout ${bin.label}`}>
              <defs><pattern id={`hatch-${bin.id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#9aa5b1" stroke-width="1.4" opacity="0.45" /></pattern></defs>
              <text x={padL} y={16} font-size="10.5" fill="#526070">Sheet stock {fmt(bin.widthIn, 3)} W (X) × {fmt(bin.lengthIn, 3)} L (Z) · kerf {bin.kerfIn} in · top/left start at factory corner</text>
              <rect x={padL} y={padT} width={dw} height={dh} fill={`url(#hatch-${bin.id})`} stroke="#1f2937" strokeWidth="2" />
              {/* retained stock edges: solid thick edges where no cut line lies on that boundary */}
              {!bin.cutLines.some((l) => l.kind === 'cut' && Math.abs(l.startIn - 0) < 0.01) && <line x1={padL} y1={padT} x2={padL} y2={padT + dh} stroke="#166534" strokeWidth="3" />}
              {!bin.cutLines.some((l) => l.kind === 'cut' && Math.abs(l.startIn - 0) < 0.01) && <line x1={padL} y1={padT} x2={padL + dw} y2={padT} stroke="#166534" strokeWidth="3" />}
              {bin.segments.map((s) => {
                const x = padL + (s.xIn ?? 0) * scale, y = padT + (s.yIn ?? 0) * scale, w = s.widthIn * scale, h = s.heightIn * scale;
                const isSel = picked(s);
                const fill = SEG_COLORS[hashIdx(s.partId, SEG_COLORS.length)];
                return (
                  <g key={s.unitId} className="r22-seg" onClick={() => onSelectSeg(s)} style={{ cursor: 'pointer' }}>
                    <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={isSel ? 0.95 : 0.8} stroke={isSel ? '#b45309' : '#111111'} strokeWidth={isSel ? 3.2 : 1.1} strokeDasharray="none" />
                    <text x={x + w / 2} y={y + h / 2 - 3} textAnchor="middle" fontSize={Math.min(12, Math.max(8, w / 5))} fontWeight="800" fill="#17202a">{s.localLabel}</text>
                    {h > 28 && <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" fontSize="8.6" fill="#1f2937">{fmt(s.widthIn, 2)} × {fmt(s.heightIn, 2)} in</text>}
                    {h > 44 && <text x={x + w / 2} y={y + h / 2 + 21} textAnchor="middle" fontSize="7.8" fill="#334155">{s.cutOps.join('+')} · {s.physicalStatus}</text>}
                    {s.rotated && <text x={x + w - 5} y={y + 10} textAnchor="end" fontSize="7.5" fill="#475569">rot</text>}
                  </g>
                );
              })}
              {/* dashed cut lines */}
              {bin.cutLines.filter((l) => l.kind === 'cut').map((l) => l.startIn !== undefined && l.endIn === l.startIn && l.id.includes('-l') || l.id.includes('-r') ? null : null)}
              {bin.cutLines.filter((l) => l.kind === 'cut').map((l, i) => {
                const vertical = l.id.includes('-b') || l.id.includes('-l') || l.id.startsWith('v-');
                const horiz = l.id.includes('-t') || l.id.includes('-r') || l.id.startsWith('h-');
                if ((l.id.startsWith('v-') || l.id.startsWith('h-')) && l.startIn === l.endIn) {
                  // support older cutLine shape (start=end position) as well as range shape
                  const pos = l.startIn;
                  return l.id.startsWith('v-')
                    ? <line key={`${l.id}-${i}`} x1={padL + pos * scale} y1={padT} x2={padL + pos * scale} y2={padT + dh} stroke="#b91c1c" strokeWidth="1.2" strokeDasharray="5 3" />
                    : <line key={`${l.id}-${i}`} x1={padL} y1={padT + pos * scale} x2={padL + dw} y2={padT + pos * scale} stroke="#b91c1c" strokeWidth="1.2" strokeDasharray="5 3" />;
                }
                if (vertical && horiz) return null;
                return null;
              })}
              {/* dimension arrows for bin sizes */}
              <line x1={padL} y1={padT + dh + 14} x2={padL + dw} y2={padT + dh + 14} stroke="#475569" strokeWidth="0.8" />
              <text x={padL + dw / 2} y={padT + dh + 26} textAnchor="middle" fontSize="9.5" fill="#334155">{fmt(bin.widthIn, 3)} in actual width (X)</text>
              <text x={padL - 7} y={padT + dh / 2} textAnchor="middle" fontSize="9" fill="#334155" transform={`rotate(-90 ${padL - 7} ${padT + dh / 2})`}>{fmt(bin.lengthIn, 2)} in length (Z)</text>
              <text x={padL} y={H - 5} fontSize="8.6" fill="#64748b">Dashed red = cut edges · green border = retained factory edge · hatch = unused / remnant sheet · each piece label is clickable</text>
            </svg>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label={`Cutting layout ${bin.label}`}>
              <defs><pattern id={`hatchL-${bin.id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa5b1" stroke-width="1.2" opacity="0.45" /></pattern></defs>
              <text x={padL} y={15} font-size="10.5" fill="#526070">Board stock {fmt(bin.lengthIn, 2)} in long · {fmt(bin.thicknessIn ?? 0, 3)} × {fmt(bin.widthIn, 2)} in section{bin.nominal ? ` · nominal ${bin.nominal}` : ''} · left end = factory start edge</text>
              <rect x={padL} y={padT} width={dw} height={dh} fill={`url(#hatchL-${bin.id})`} stroke="#1f2937" strokeWidth="2" />
              <line x1={padL} y1={padT} x2={padL} y2={padT + dh} stroke="#166534" strokeWidth="4" />
              <text x={padL + 4} y={padT + dh + 12} fontSize="8" fill="#166534">factory end (retained at head)</text>
              {bin.segments.map((s) => {
                const x = padL + (s.positionAlongIn ?? 0) * scale, w = Math.max(1, (s.lengthIn ?? 0) * scale);
                const isSel = picked(s);
                const fill = SEG_COLORS[hashIdx(s.partId, SEG_COLORS.length)];
                return (
                  <g key={s.unitId} className="r22-seg" onClick={() => onSelectSeg(s)} style={{ cursor: 'pointer' }}>
                    <rect x={x} y={padT} width={w} height={dh} fill={fill} fillOpacity={isSel ? 0.97 : 0.82} stroke={isSel ? '#b45309' : '#111111'} strokeWidth={isSel ? 3 : 1.1} />
                    <text x={x + w / 2} y={padT + 18} textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#17202a">{s.localLabel}</text>
                    <text x={x + w / 2} y={padT + 31} textAnchor="middle" fontSize="8.6" fill="#1f2937">{fmt(s.lengthIn ?? 0, 2)} in</text>
                    <text x={x + w / 2} y={padT + 43} textAnchor="middle" fontSize="7.8" fill="#334155">#{s.cutOrder} · {s.cutOps.join('+')} · {s.physicalStatus}</text>
                  </g>
                );
              })}
              {bin.cutLines.map((l) => {
                if (l.kind === 'kerf') return <rect key={l.id} x={padL + l.startIn * scale} y={padT - 4} width={Math.max(1.5, (l.endIn - l.startIn) * scale)} height={dh + 8} fill="#b91c1c" opacity="0.55"><title>{l.label}</title></rect>;
                if (l.kind === 'trim') return <rect key={l.id} x={padL + l.startIn * scale} y={padT} width={Math.max(1.5, (l.endIn - l.startIn) * scale)} height={dh} fill="#f59e0b" opacity="0.55"><title>{l.label}</title></rect>;
                if (l.kind === 'leftover') return <g key={l.id}><line x1={padL + l.startIn * scale} y1={padT} x2={padL + l.startIn * scale} y2={padT + dh} stroke="#334155" strokeWidth="1.5" strokeDasharray="5 3" /><text x={padL + (l.startIn + l.endIn) / 2 * scale} y={padT + dh / 2 + 3} textAnchor="middle" fontSize="9" fill="#475569">remnant {fmt(l.endIn - l.startIn, 2)} in</text></g>;
                return null;
              })}
              <line x1={padL} y1={padT + dh + 22} x2={padL + dw} y2={padT + dh + 22} stroke="#475569" strokeWidth="0.8" />
              <text x={padL + dw / 2} y={padT + dh + 34} textAnchor="middle" fontSize="9.5" fill="#334155">{fmt(bin.lengthIn, 2)} in purchased length · amber = end trim {bin.trimAllowanceIn} in · red = kerf {bin.kerfIn} in · dashed = cut/remnant boundary</text>
            </svg>
          )}
        </div>
        <div className="r22-bin-side">
          <div className="side-label in-panel">Cut sequence / pieces</div>
          {bin.segments.length === 0 && <div className="empty-note small">No pieces placed on this stock item.</div>}
          {[...bin.segments].sort((a, b) => a.cutOrder - b.cutOrder).map((s) => (
            <button key={s.unitId} className={`r22-piece-row ${picked(s) ? 'selected' : ''} status-${s.physicalStatus}`} onClick={() => onSelectSeg(s)}>
              <span className="r22-comp-label">{s.localLabel}</span>
              <div><strong>{s.description}</strong><small>{fmt(s.widthIn, 2)} × {fmt(s.heightIn, 2)} in · cut #{s.cutOrder} · {s.cutOps.join('+')}</small><small>{s.physicalStatus === 'pending' ? 'not yet fabricated' : `physical: ${s.physicalStatus}`} · {s.stepTitle ?? 'no linked step'}</small></div>
            </button>
          ))}
          <details className="r22-cut-details"><summary>Cut lines, retained edges &amp; remnant rules ({bin.cutLines.length})</summary>
            <ul>
              {bin.segments.map((s) => <li key={s.unitId}><b>{s.localLabel}</b>: {s.retainedFactoryEdges.join('; ')}. {s.rotated ? 'Rotated 90° on sheet.' : ''} Grain/exposure: confirm actual sheet face and strength axis before cutting.</li>)}
              {bin.cutLines.filter((l) => l.kind !== 'cut').map((l) => <li key={l.id}>{l.label}</li>)}
            </ul>
            <p className="muted small">{bin.wasteNote} Cut edges are drawn dashed; the numbered labels follow allocator placement order (cutOrder). The separate physical full-straight-cut sequence is below - use it, not placement numbers, to set up the saw.</p>
          </details>
            {bin.cutPlan && (
            <details className="r22-cut-details" open data-guillotine-plan={bin.cutPlan.feasible ? 'feasible' : 'infeasible'}>
              <summary><b>Physical sheet cutting order (full straight cuts): {bin.cutPlan.feasible ? `${bin.cutPlan.cuts.length} cut(s)` : 'NOT producible as placed'}</b></summary>
              {!bin.cutPlan.feasible ? (
                <p className="r4-guillotine-bad"><b>This placement packs on the sheet but cannot be produced by the current sequence of full straight cuts.</b> {bin.cutPlan.reason} {bin.cutPlan.blockingPieceIds?.length ? `Blocking piece IDs: ${bin.cutPlan.blockingPieceIds.join(', ')}.` : ''} Move one of those pieces to another sheet or re-arrange them; the allocator cut # labels are not a saw sequence.</p>
              ) : (
                <>
                  <ol className="r4-guillotine-steps">
                    {bin.cutPlan.cuts.map((c) => (
                      <li key={c.order} data-guillotine-step={c.order}>
                        <b>#{c.order} {c.kind === 'trim' ? 'Trim' : (c.axis === 'vertical' ? 'Rip' : 'Crosscut')} at {c.axis === 'vertical' ? 'x' : 'y'} = {c.cutStartIn.toFixed(3)} in</b>
                        <span className={`pill ${c.kind === 'trim' ? 'subtle' : 'warn'}`}>{c.kind}</span>
                        <small>{c.note}</small>
                      </li>
                    ))}
                    {bin.cutPlan.cuts.length === 0 && <li>Full-sheet intact piece - no cuts required.</li>}
                  </ol>
                  <p className="muted small">{bin.cutPlan.note} {bin.cutPlan.source === 'alternative-layout' ? 'This arrangement was re-arranged from an interlocked allocator placement.' : ''}</p>
                  {bin.cutPlan.leftoverRegions.length > 0 && <p className="muted small">Waste/remnant strips produced by trim cuts: {bin.cutPlan.leftoverRegions.map((r) => `${r.w.toFixed(2)} x ${r.h.toFixed(2)} in`).join(', ')}. No offcut is reusable stock until measured and salvaged in the journal.</p>}
                </>
              )}
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Interactive mechanism operation
// ---------------------------------------------------------------------------
export function MechanismsPanel({ project, analysis, pose, setPose, toast }: { project: Project; analysis: Analysis; pose: { motionId: string; t: number; otherMotionId?: string; otherT?: number } | null; setPose: (p: { motionId: string; t: number; otherMotionId?: string; otherT?: number } | null) => void; toast: (m: string, k?: string) => void }) {
  const usable = useMemo(() => analysis.scene.motions.filter((m) => (m.poseKind === 'translate' || m.poseKind === 'rotateY' || m.poseKind === 'rotateAxis') && m.movingSolidIds.length > 0), [analysis]);
  const [primaryId, setPrimaryId] = useState<string>(usable[0]?.id ?? '');
  const [otherId, setOtherId] = useState<string>('');
  const [maxInfo, setMaxInfo] = useState<PoseEvaluation | null>(null);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<any>(null);
  useEffect(() => {
    if (!usable.length) { setPrimaryId(''); return; }
    if (!usable.some((m) => m.id === primaryId)) setPrimaryId(usable[0].id);
    if (otherId && !usable.some((m) => m.id === otherId)) setOtherId('');
  }, [usable, primaryId, otherId]);
  const primary = usable.find((m) => m.id === primaryId) ?? null;
  const other = usable.find((m) => m.id === otherId) ?? null;
  const t = pose?.motionId === primaryId ? pose.t : 0;
  const otherT = pose?.otherMotionId === otherId ? (pose.otherT ?? 0) : 0;
  const update = (patch: Partial<{ t: number; otherT: number; primaryId: string; otherId: string }>) => {
    const pid = patch.primaryId ?? primaryId;
    const oid = patch.otherId !== undefined ? patch.otherId : otherId;
    if (!pid) return;
    setPose({ motionId: pid, t: Math.max(0, Math.min(1, patch.t ?? t)), ...(oid ? { otherMotionId: oid, otherT: Math.max(0, Math.min(1, patch.otherT ?? otherT)) } : {}) });
  };
  // Keep App pose in sync when primary/other changes.
  useEffect(() => { if (primaryId) setPose({ motionId: primaryId, t, ...(otherId ? { otherMotionId: otherId, otherT } : {}) }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [primaryId, otherId]);
  const evalNow = useMemo(() => {
    if (!primary) return null;
    try { return evaluateMotionPose(project, analysis.scene, primary.id, t, other ? { otherMotionId: other.id, otherT } : {}); } catch { return null; }
  }, [project, analysis, primary, other, t, otherT]);
  const fullRange = useMemo(() => {
    if (!primary) return null;
    try {
      const a = findMaxVerifiedPose(project, analysis.scene, primary.id);
      const b = other ? findMaxVerifiedPose(project, analysis.scene, primary.id, { otherMotionId: other.id, otherT }) : null;
      return { alone: a, withOther: b };
    } catch { return null; }
  }, [project, analysis, primary, other, otherT]);
  const maxSafe = other ? (fullRange?.withOther?.maxVerifiedT ?? 0) : (fullRange?.alone?.maxVerifiedT ?? 0);
  const play = () => {
    if (!primary) return;
    if (playing) { setPlaying(false); if (timer.current) clearInterval(timer.current); return; }
    setPlaying(true);
    let cur = 0;
    update({ t: 0 });
    timer.current = setInterval(() => {
      cur += 0.02;
      if (cur >= Math.max(0.0001, maxSafe)) { cur = maxSafe; update({ t: cur }); setPlaying(false); if (timer.current) clearInterval(timer.current); if (maxSafe < 0.999) toast(`Stopped at first verified contact (${(maxSafe * 100).toFixed(1)}% of modeled travel). See limiting object below.`, 'info'); }
      else update({ t: cur });
    }, 40);
  };
  useEffect(() => { if (timer.current) clearInterval(timer.current); setPlaying(false); return () => { if (timer.current) clearInterval(timer.current); }; }, [primaryId, otherId, otherT, project.id, project.revisionNumber]);
  const reset = () => { setPlaying(false); if (timer.current) clearInterval(timer.current); if (primaryId) update({ t: 0, otherT: 0 }); };
  const primaryMeta = primary ? poseOf(primary, t) : null;
  if (!usable.length) return <div className="dock-body"><div className="empty-note">This project has no animatable moving parts. Open a workbench/cabinet/tote bay, enclosure, or shed project — doors, drawers, bins, totes and removable trays with modeled moving solids are listed here. Envelope-only access zones still appear in validation/plan but are not animated.</div></div>;
  return (
    <div className="dock-body r22-mech">
      <div className="dock-toolbar"><div><strong><Wrench size={14} /> Operate the thing — try doors, drawers, totes, bins and trays before promising they fit</strong><div className="muted small">One pose transform drives the 3D viewer (moving solids) and the collision check at every pose. Design/saved pose are separate and inspecting motion never changes quantities. Stop at first contact; a slider beyond the verified limit is an explicitly diagnostic attempted motion.</div></div></div>
      <div className="r22-mech-grid">
        <div className="r22-mech-controls">
          <label>Primary motion
            <select value={primaryId} onChange={(e) => { setPlaying(false); setPrimaryId(e.target.value); setMaxInfo(null); }}>
              {usable.map((m) => <option key={m.id} value={m.id}>{m.componentName} — {m.name} ({m.kind}{(m.poseKind === 'rotateY' || m.poseKind === 'rotateAxis') ? `, max ${fmt(motionMax(m), 1)}°` : `, max ${fmt(motionMax(m), 2)} in`})</option>)}
            </select>
          </label>
          {primary && (
            <>
              <div className="r22-slider-row"><span>Position</span><input type="range" min="0" max="1" step="0.005" value={t} onChange={(e) => { setPlaying(false); update({ t: Number(e.target.value) }); }} /><b>{primaryMeta?.label}</b></div>
              <div className="r22-slider-row"><span>Verified safe</span><input type="range" min="0" max="1" step="0.005" value={maxSafe} disabled readOnly /><b>{(maxSafe * 100).toFixed(0)}%</b></div>
              <div className="btn-row">
                <button className="btn btn-primary btn-sm" onClick={play}>{playing ? <Pause size={13} /> : <Play size={13} />} {playing ? 'Pause' : 'Play slowly'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setPlaying(false); update({ t: maxSafe }); }}>Hold at screened limit ({(primary.poseKind === 'rotateY' || primary.poseKind === 'rotateAxis') ? `${(maxSafe * motionMax(primary)).toFixed(1)}°` : `${(maxSafe * motionMax(primary)).toFixed(2)} in`})</button>
                <button className="btn btn-ghost btn-sm" onClick={reset}>Reset to closed/start</button>
              </div>
              <div className="r22-pose-line"><span className="pill subtle">{primary.componentName}</span><b>{primary.name}</b><span>{primary.description}</span></div>
              <label>Hold a second motion at a chosen pose (e.g., door angle while pulling a drawer/tote)
                <select value={otherId} onChange={(e) => { setPlaying(false); setOtherId(e.target.value); }}>
                  <option value="">None (primary motion alone)</option>
                  {usable.filter((m) => m.id !== primaryId).map((m) => <option key={m.id} value={m.id}>{m.componentName} — {m.name}</option>)}
                </select>
              </label>
              {other && (
                <>
                  <div className="r22-slider-row"><span>Held pose</span><input type="range" min="0" max="1" step="0.005" value={otherT} onChange={(e) => update({ otherT: Number(e.target.value) })} /><b>{poseOf(other, otherT).label}</b></div>
                  <div className="muted small">Simultaneous-pose check uses the primary at its slider pose and <b>{other.name}</b> held at {poseOf(other, otherT).label}. Neither motion is forced to be monotonic; rescan from start for each held pose.</div>
                </>
              )}
            </>
          )}
        </div>
        <div className="r22-mech-result">
          {evalNow && (
            <>
              <div className={`r22-status-box ${evalNow.clear ? 'good' : 'bad'}`}>
                <strong>{evalNow.clear ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} {evalNow.clear ? 'Pose is clear in sampled check' : `Pose blocked — diagnostic attempted motion (${evalNow.strikes.length} contact${evalNow.strikes.length === 1 ? '' : 's'})`}</strong>
                <p>Attempted pose: <b>{evalNow.pose.label}</b> ({(evalNow.pose.kind === 'rotateY' || evalNow.pose.kind === 'rotateAxis') ? 'fixed-pivot rotation' : 'linear translation'}). {evalNow.clear ? 'No contact with static module solids, non-reference existing objects or room boundaries at this pose.' : evalNow.strikes.slice(0, 3).map((s) => s.message).join(' ')}</p>
                {!evalNow.clear && <p className="muted small">Normal operation would stop before this pose. Use Reset / Hold at screened limit; intervene (open door, move object, add filler/wider clearance) or choose another remedy.</p>}
              </div>
              <div className="r22-mech-metrics">
                <div><span>Max screened {(primary?.poseKind === 'rotateY' || primary?.poseKind === 'rotateAxis') ? 'angle' : 'travel'}</span><b>{primary ? ((primary.poseKind === 'rotateY' || primary.poseKind === 'rotateAxis') ? `${(maxSafe * motionMax(primary)).toFixed(1)}° of ${fmt(motionMax(primary), 1)}°` : `${(maxSafe * motionMax(primary)).toFixed(2)} of ${fmt(motionMax(primary), 2)} in`) : '—'}</b><small>{(other ? fullRange?.withOther : fullRange?.alone)?.uncertaintyLabel ?? 'Travel scan unavailable.'}</small></div>
                <div><span>Limiting object / reason</span><b>{fullRange ? (other ? fullRange.withOther?.limitingObject ?? 'none in sampled range' : fullRange.alone.limitingObject ?? 'none in sampled range') : '—'}</b><small>{other ? fullRange?.withOther?.limitingReason : fullRange?.alone.limitingReason}</small></div>
                <div><span>Check method</span><b>3D SAT per posed solid</b><small>{evalNow.method} · {evalNow.uncertaintyLabel}</small></div>
                <div><span>Kinematic fidelity</span><b>Scope-limited</b><small>{primary?.fidelity}</small></div>
              </div>
              {fullRange && (
                <details className="r22-cut-details" open>
                  <summary>Pose trace / first contact details</summary>
                  <ul>
                    <li><b>Primary alone:</b> max verified t = {fullRange.alone.maxVerifiedT.toFixed(4)} ({fullRange.alone.maxVerifiedT * motionMax(primary!) >= 0 ? poseOf(primary!, fullRange.alone.maxVerifiedT).label : ''}); {fullRange.alone.clear ? 'clear through full modeled travel (sampled).' : fullRange.alone.limitingReason}</li>
                    {fullRange.withOther && <li><b>With {other?.name} held at {poseOf(other!, otherT).label}:</b> max verified t = {fullRange.withOther.maxVerifiedT.toFixed(4)}; {fullRange.withOther.clear ? 'clear through full modeled travel (sampled).' : fullRange.withOther.limitingReason}</li>}
                    {evalNow.strikes.map((s, i) => <li key={i}>Contact: {s.message} (moving solid {s.movingSolidId.split(':').slice(-1)[0]})</li>)}
                    <li>Intermediate contacts are found by scanning from t=0 upward at 60 intervals + six bisection steps — endpoints being clear does not prove the path clear. This does not verify tool access, human hand clearance, hardware stops or manufacturer hinge/slide kinematics; see fidelity note.</li>
                  </ul>
                </details>
              )}
            </>
          )}
          {!evalNow && <div className="empty-note small">Select a mechanism with modeled moving solids.</div>}
        </div>
      </div>
      <div className="hint-line">Inspection changes the 3D pose only; the design model, cut list, shopping and physical journal are untouched. A real cabinet door/e.g. Blum hinge or TANDEM slide is not verified by this fixed-pivot/linear proxy — use the manufacturer's installation instructions and a physical mockup before drilling. No automatic mechanical interlock is invented: a door-first sequence is a user action.</div>
    </div>
  );
}
