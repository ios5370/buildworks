import { Readiness } from './Readiness';
import { DesignGuide, type GuideDestination } from './DesignGuide';
import { analysisInputFingerprint } from '../engine/readiness';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Plus, Hammer, Boxes, Table2, Leaf, Archive, Warehouse, Cpu, Wrench, Home, Package, Library as LibraryIcon, FolderOutput,
  MessageSquare, Undo2, Redo2, Lock, LockOpen, GitFork, Download, Printer, Trash2, Copy, X, Check, AlertTriangle, Info,
  CheckCircle2, ExternalLink, RefreshCw, Send, Settings, Search, Ruler, Weight, Layers, ShoppingCart, ListChecks, ChevronDown,
  ChevronRight, Pencil, Eye, MapPin, Play, FileText, Save, ShieldAlert, CircleDollarSign, Loader2, SlidersHorizontal, Upload,
  FolderOpen, DollarSign, ClipboardList, ArrowRight, BadgeCheck, RotateCcw, Sparkles, TriangleAlert, PanelLeft, PanelRight, Menu, Droplets, LayoutGrid,
} from 'lucide-react';
import type { Analysis, DesignNode, ExistingObject, InventoryItem, LibraryItem, Project, PurchaseCatalogItem, ValidationIssue } from '../engine/types';
import { BLUEPRINTS, CATEGORIES, categoryName, getCategory, type BlueprintDefinition } from '../engine/templates';
import { COMPONENTS, getComponent, resolvedParams, type ComponentDefinition, type ParamField } from '../engine/components';
import { formatFtIn, formatInchesSmart, formatMoney, formatWeight } from '../engine/units';
import { EXISTING_OBJECT_PRESETS, TOOL_CATALOG, toolName } from '../engine/catalog';
import { renderPlanSvg, renderCutMapsSvg, renderFloorBuildupSvg } from '../engine/drawings';
import { api, ApiError } from './api';
import Viewport3D from './Viewport3D';
import { AskBox, BuildupPanel, BuildLogPanel, ComparePanel, ConnectionsPanel } from './Round2Panels';
import { BomViewPanel, MechanismsPanel, PalettePanel, type PalettePayload } from './Round22Panels';
import { AuditPanel, EnvelopePanel, FloorLayoutPanel, LayerTreePanel, type LayerViewState } from './Round3Panels';
import { RoofJointPanel, computeRoofPresetView, boundsForSolids, type RoofViewPreset } from './Round5Panels';
import { buildLayerModel, buildLayerRenderState, type LayerGroupBy } from '../engine/layers';
import { buildPartUnitMappings, partIdFromUnit, solidsForUnit } from '../engine/unitMapping';
import { buildBomModel } from '../engine/bomView';
import { evaluateMotionPose } from '../engine/mechanisms';

// ---------------------------------------------------------------------------
// Types, icons, helpers
// ---------------------------------------------------------------------------
type View = 'project' | 'inventory' | 'catalog' | 'library' | 'exports';
type InspectorTab = 'guide' | 'design' | 'palette' | 'requirements' | 'objects' | 'layers' | 'library' | 'selection';
type ResultsTab = 'validation' | 'bom' | 'cutlist' | 'purchases' | 'stock' | 'assembly' | 'operate' | 'envelope' | 'roof' | 'audit' | 'shed' | 'connections' | 'buildup' | 'buildlog' | 'compare' | 'revisions';
type Selection = { kind: 'solid' | 'part' | 'purchase' | 'bin' | 'unit'; id: string; unitIds?: string[]; stockId?: string } | null;
const EMPTY_LAYER_STATE: LayerViewState = { hidden: [], opacity: {}, locked: [], isolate: null };
function uiGet<T>(key: string, fallback: T): T { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } }
function uiSet(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } }
type ModalState =
  | null
  | { type: 'new' }
  | { type: 'add-component' }
  | { type: 'save-assembly'; nodeId?: string }
  | { type: 'provider' }
  | { type: 'add-inventory' }
  | { type: 'edit-catalog'; item?: PurchaseCatalogItem }
  | { type: 'edit-inventory'; item: InventoryItem };

const ICONS: Record<string, any> = { hammer: Hammer, flower: Leaf, planter: Leaf, deckbox: Archive, outdoor: Archive, warehouse: Warehouse, shed: Warehouse, table: Table2, shelves: Boxes, cabinet: Boxes, bins: Package, toolwall: Wrench, enclosure: Cpu, garage: Home, home: Home, plus: Plus, storage: Package, furniture: Table2, layers: Layers };

function BpIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  const C = ICONS[icon] ?? Boxes;
  return <C size={size} />;
}

const fmt = (v: number) => formatFtIn(v);
const money = (v: number | null | undefined) => formatMoney(v);
const r2 = (v: number) => Math.round(v * 100) / 100;

function statusClass(state: string) {
  return state === 'pass' ? 'st-pass' : state === 'warn' ? 'st-warn' : state === 'fail' ? 'st-fail' : state === 'unresolved' ? 'st-unres' : 'st-na';
}

function sevIcon(sev: string) {
  if (sev === 'error') return <AlertTriangle size={15} />;
  if (sev === 'warning') return <TriangleAlert size={15} />;
  if (sev === 'pass') return <CheckCircle2 size={15} />;
  return <Info size={15} />;
}

function inlineMd(text: string, keyBase = ''): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={`${keyBase}b${i}`}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`')) return <code key={`${keyBase}c${i}`}>{p.slice(1, -1)}</code>;
    return <span key={`${keyBase}t${i}`}>{p}</span>;
  });
}

function MarkdownLite({ text }: { text: string }) {
  const lines = String(text ?? '').split('\n');
  return (
    <div className="md-lite">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="md-gap" />;
        if (line.startsWith('### ')) return <h5 key={i}>{inlineMd(line.slice(4), String(i))}</h5>;
        if (line.startsWith('## ')) return <h4 key={i}>{inlineMd(line.slice(3), String(i))}</h4>;
        if (line.startsWith('# ')) return <h3 key={i}>{inlineMd(line.slice(2), String(i))}</h3>;
        if (line.startsWith('• ') || line.startsWith('- ')) return <div key={i} className="md-li">{inlineMd(line.slice(2), String(i))}</div>;
        if (line.startsWith('> ')) return <blockquote key={i}>{inlineMd(line.slice(2), String(i))}</blockquote>;
        return <p key={i}>{inlineMd(line, String(i))}</p>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form primitives
// ---------------------------------------------------------------------------
function NumberField({ label, value, unit, min, max, step, onCommit, help, className, live }: { label: string; value: number; unit?: string; min?: number; max?: number; step?: number; onCommit: (n: number) => void; help?: string; className?: string; live?: boolean }) {
  const [text, setText] = useState(String(value));
  const [error, setError] = useState('');
  useEffect(() => { setText(String(value)); setError(''); }, [value]);
  const validate = (raw: string) => {
    const n = Number(raw);
    return raw.trim() !== '' && Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max);
  };
  const commit = () => {
    if (!validate(text)) {
      setError(`Enter a finite number${min !== undefined ? ` ≥ ${min}` : ''}${max !== undefined ? ` ≤ ${max}` : ''}; the saved value is unchanged.`);
      setText(String(value)); return;
    }
    const n = Number(text);
    setError('');
    setText(String(value));
    if (Math.abs(n - value) > 1e-9 && !live) onCommit(n);
  };
  return (
    <label className={`field ${className ?? ''}`}>
      <span>{label}</span>
      <div className="input-unit">
        <input type="number" value={text} min={min} max={max} step={step ?? (Number.isInteger(step ?? 1) ? 1 : 0.1)} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError(''); if (live && validate(e.target.value)) onCommit(Number(e.target.value)); }} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { setText(String(value)); setError(''); } }} />
        {unit && <em>{unit}</em>}
      </div>
      {error && <small className="field-error" role="status">{error}</small>}
      {help && <small>{help}</small>}
    </label>
  );
}

function TextField({ label, value, onCommit, help, placeholder, className, live }: { label: string; value: string; onCommit: (v: string) => void; help?: string; placeholder?: string; className?: string; live?: boolean }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <label className={`field ${className ?? ''}`}>
      <span>{label}</span>
      <input type="text" value={text} placeholder={placeholder} onChange={(e) => { setText(e.target.value); if (live) onCommit(e.target.value); }} onBlur={() => { if (!live && text !== (value ?? '')) onCommit(text); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      {help && <small>{help}</small>}
    </label>
  );
}

function SelectField({ label, value, options, onChange, help, className }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; help?: string; className?: string }) {
  return (
    <label className={`field ${className ?? ''}`}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {help && <small>{help}</small>}
    </label>
  );
}

function Toggle({ label, checked, onChange, help }: { label: string; checked: boolean; onChange: (v: boolean) => void; help?: string }) {
  return (
    <label className="toggle-field" title={help}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" />
      <span>{label}</span>
    </label>
  );
}

function Section({ title, icon, defaultOpen = true, children, right }: { title: string; icon?: ReactNode; defaultOpen?: boolean; children: ReactNode; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="section">
      <div className="section-head">
        <button className="section-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{icon}<span>{title}</span></button>
        {right}
      </div>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const modal = modalRef.current;
    const tabbables = () => Array.from(modal?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]') ?? []).filter(el=>!!el.getClientRects().length);
    (tabbables()[0] ?? modal)?.focus();
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab' && modal) {
        const list = tabbables(); const first = list[0], last = list[list.length-1];
        if (!first) { e.preventDefault(); modal.focus(); }
        else if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', h, true);
    return () => { window.removeEventListener('keydown', h, true); if (previous?.isConnected) previous.focus(); };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={modalRef} tabIndex={-1}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function ParamForm({ def, params, onSet }: { def: ComponentDefinition; params: Record<string, unknown>; onSet: (key: string, value: unknown) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, ParamField[]>();
    for (const f of def.fields) {
      const g = f.group ?? 'Options';
      const arr = map.get(g) ?? [];
      arr.push(f);
      map.set(g, arr);
    }
    return Array.from(map.entries());
  }, [def]);
  return (
    <div className="param-form">
      {groups.map(([group, fields]) => (
        <div key={group} className="param-group">
          <div className="param-group-title">{group}</div>
          <div className="grid-2">
            {fields.map((f) => {
              const val = params[f.key];
              if (f.type === 'number') return <NumberField key={f.key} label={f.label} value={Number(val ?? 0)} unit={f.unit} min={f.min} max={f.max} step={f.step} help={f.help} onCommit={(n) => onSet(f.key, n)} />;
              if (f.type === 'select') return <SelectField key={f.key} label={f.label} value={String(val ?? f.options?.[0]?.value ?? '')} options={f.options ?? []} help={f.help} onChange={(v) => onSet(f.key, v)} />;
              if (f.type === 'boolean') return <div key={f.key} className="field boolean-field"><span>{f.label}</span><Toggle label={val ? 'Yes' : 'No'} checked={!!val} onChange={(v) => onSet(f.key, v)} help={f.help} /></div>;
              return <TextField key={f.key} label={f.label} value={String(val ?? '')} help={f.help} onCommit={(v) => onSet(f.key, v)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CatalogAvatar({ icon, size = 36 }: { icon: string; size?: number }) {
  return <span className="bp-icon" style={{ width: size, height: size }}><BpIcon icon={icon} size={Math.round(size * 0.52)} /></span>;
}

// ---------------------------------------------------------------------------
// Sidebar & topbar
// ---------------------------------------------------------------------------
function Sidebar({ state, activeId, view, onSelectProject, onView, onNew, activeAnalysis }: { state: any; activeId?: string; view: View; onSelectProject: (id: string) => void; onView: (v: View) => void; onNew: () => void; activeAnalysis: Analysis | null }) {
  const projects: Project[] = state.projects;
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><Layers size={20} /></div>
        <div><div className="brand-name">BuildWorks</div><div className="brand-sub">Construction planning workbench</div></div>
      </div>
      <button className="btn btn-primary btn-block new-btn" onClick={onNew}><Plus size={16} /> New design</button>
      <div className="sidebar-scroll">
        <div className="side-label">Projects <span>{projects.length}</span></div>
        <div className="project-list">
          {projects.map((p) => {
            const cat = getCategory(p.category);
            const active = view === 'project' && p.id === activeId;
            const badge = active && activeAnalysis ? (activeAnalysis.counts.errors ? 'dot-err' : activeAnalysis.counts.warnings ? 'dot-warn' : 'dot-ok') : '';
            return (
              <button key={p.id} className={`project-item ${active ? 'active' : ''}`} onClick={() => onSelectProject(p.id)}>
                <CatalogAvatar icon={cat?.icon ?? 'plus'} size={30} />
                <span className="project-text"><strong>{p.name}</strong><small>{cat?.name ?? p.category}{p.locked ? ' · locked' : ''} · r{p.revisionNumber}</small></span>
                <span className={`status-dot ${badge}`} />
              </button>
            );
          })}
        </div>
        <div className="side-label">Workspace</div>
        <nav className="side-nav">
          <button className={view === 'inventory' ? 'active' : ''} onClick={() => onView('inventory')}><Boxes size={16} /> Shop inventory <span>{state.inventory.reduce((s: number, i: any) => s + (i.kind === 'item' ? 0 : i.qty), 0)}</span></button>
          <button className={view === 'catalog' ? 'active' : ''} onClick={() => onView('catalog')}><ShoppingCart size={16} /> Purchase catalog <span>{state.catalog.length}</span></button>
          <button className={view === 'library' ? 'active' : ''} onClick={() => onView('library')}><LibraryIcon size={16} /> Reusable library <span>{state.library.length}</span></button>
          <button className={view === 'exports' ? 'active' : ''} onClick={() => onView('exports')}><FolderOutput size={16} /> Exports &amp; reports</button>
        </nav>
      </div>
      <div className="sidebar-foot">
        <div className="foot-line"><BadgeCheck size={14} /> Local-first · loopback only</div>
        <div className="foot-line dim">Prices are sample estimates unless marked verified. No live stock lookup.</div>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Selection inspector
// ---------------------------------------------------------------------------
function SelectionInspector({ selection, project, analysis, onSelect, setInspectorTab, setResultsTab, setSelectedSolid, projectProgress, runOps, toast }: { selection: Selection; project: Project; analysis: Analysis; onSelect: (s: Selection) => void; setInspectorTab: (t: InspectorTab) => void; setResultsTab: (t: ResultsTab) => void; setSelectedSolid: (id: string | null) => void; projectProgress: Project['progress']; runOps?: (ops: any[], label?: string) => Promise<any>; toast?: (m: string, k?: string) => void }) {
  if (!selection) return <div className="empty-note">Click a board or part in the 3D view, cut list, stock plan or shopping list to inspect its dimensions, source stock sheet/board, sibling parts and installing step.</div>;
  const askCtx = selection.kind === 'part' ? { selectedPartId: selection.id } : selection.kind === 'unit' ? { selectedPartId: partIdFromUnit(selection.id) } : selection.kind === 'solid' ? { selectedSolidId: selection.id } : selection.kind === 'purchase' ? { purchaseKey: selection.id } : {};
  const ask = <AskBox projectId={project.id} context={askCtx} runOps={runOps} toast={toast} compact />;
  const { scene, inventory } = analysis;
  const partRow = (pid: string) => inventory.cutList.find((r) => r.partId === pid);
  const stepsForPart = (pid: string) => scene.steps.filter((s) => s.partIds.includes(pid));
  const binsForPart = (pid: string) => [...inventory.sheetBins, ...inventory.linearBins].filter((b) => b.placements.some((p) => p.partId === pid) || b.cuts.some((c) => c.partId === pid));

  const PartCard = ({ pid }: { pid: string }) => {
    const part = scene.parts.find((p) => p.id === pid);
    const row = partRow(pid);
    if (!part) return null;
    const bins = binsForPart(pid);
    const steps = stepsForPart(pid);
    const solids = scene.solids.filter((s) => s.partIds.includes(pid));
    return (
      <div className="sel-card">
        <div className="sel-title"><Ruler size={15} /><strong>{part.description}</strong></div>
        <div className="kv"><span>Part ID</span><code>{part.localId}</code></div>
        <div className="kv"><span>Module</span><span>{part.componentName}</span></div>
        <div className="kv"><span>Quantity</span><span>{part.qty}</span></div>
        <div className="kv"><span>Stock</span><span>{part.stock.kind === 'sheet' ? `${part.stock.material} ${part.stock.thickness} in sheet` : `${part.stock.material} ${part.stock.nominal} board`}</span></div>
        <div className="kv"><span>Finished size</span><span>{formatInchesSmart(part.stock.width, 8)} × {formatInchesSmart(part.stock.length, 8)}{part.stock.kind === 'sheet' ? '' : ' long'}</span></div>
        <div className="kv"><span>Cut operations</span><span className="ops">{row?.cutOps.map((o) => <em key={o} className={`op op-${o}`}>{o}</em>)}</span></div>
        <div className="kv"><span>Allocation</span><span>{row ? `${row.fromStock} from shop stock, ${row.fromPurchase} to purchase` : '—'}</span></div>
        {part.note && <div className="sel-note">{part.note}</div>}
        <div className="sel-sub">Came from stock region(s)</div>
        {bins.length === 0 && <div className="empty-note small">No stock region (part cannot be placed — see inventory error).</div>}
        {bins.map((b) => (
          <button key={b.id} className="link-card" onClick={() => onSelect({ kind: 'bin', id: b.id })}>
            <strong>{b.source === 'inventory' ? 'Shop stock' : 'Purchase'}: {b.label.replace(/^(Stock|Purchase): /, '')}</strong>
            <small>{b.kind === 'sheet' ? `${b.width.toFixed(3)} × ${b.length.toFixed(3)} in sheet` : `${b.length.toFixed(2)} in board`} · yield {b.yieldPct.toFixed(1)}% · click to see sibling parts cut from this stock item</small>
          </button>
        ))}
        {bins.some((b) => b.source === 'inventory') && <div className="sel-note good">Still in shop stock? “{bins.find((b) => b.source === 'inventory')?.label.replace(/^Stock: /, '')}”</div>}
        <div className="sel-sub">Step that installs this part</div>
        {steps.length === 0 && <div className="empty-note small">No install step linked.</div>}
        {steps.map((s) => (
          <button key={s.id} className="link-card" onClick={() => { setResultsTab('assembly'); }}>
            <strong>{s.title}</strong><small>{s.componentName}{s.checkMeasurement ? ` · Check: ${s.checkMeasurement}` : ''}</small>
          </button>
        ))}
        {solids.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => { setSelectedSolid(solids[0].id); onSelect({ kind: 'solid', id: solids[0].id }); }}><Eye size={14} /> Highlight in 3D</button>}
      </div>
    );
  };

  if (selection.kind === 'solid') {
    const s = scene.solids.find((x) => x.id === selection.id);
    if (!s) return <div className="empty-note">Selected board no longer exists in this revision. Choose another part in 3D or return to Design.</div>;
    return (
      <div className="selection-panel">
        <div className="sel-hero" style={{ borderLeftColor: s.color }}>
          <div><strong>{s.name}</strong><small>{s.componentName}</small></div>
          <button className="icon-btn" aria-label="Clear selected solid" onClick={() => { onSelect(null); setSelectedSolid(null); }}><X size={15} /></button>
        </div>
        <div className="kv"><span>World size (W × H × D)</span><span>{s.size.map((v) => formatInchesSmart(v, 8)).join(' × ')}</span></div>
        <div className="kv"><span>Centre (x, y, z)</span><span>{s.center.map((v) => r2(v).toFixed(2)).join(', ')} in</span></div>
        <div className="kv"><span>Layer / role</span><span>{s.role}</span></div>
        <div className="kv"><span>Estimated weight</span><span>{formatWeight(s.weightLb)}</span></div>
        <div className="kv"><span>Material / finish</span><span>{s.materialId ?? 'purchased / mixed'} <i className="swatch" style={{ background: s.color }} /></span></div>
        {s.partIds.length === 0 && <div className="sel-note">This solid is a purchased assembly, finish layer or visual element without a manufactured cut part. See the module's shopping lines and build steps.</div>}
        {s.partIds.map((pid) => <PartCard key={pid} pid={pid} />)}
        {ask}
      </div>
    );
  }
  if (selection.kind === 'unit') {
    const unitIds = selection.unitIds?.length ? selection.unitIds : [selection.id];
    const bom = buildBomModel(project, analysis, null);
    const allSegs = bom.bins.flatMap((b) => b.segments);
    const segs = unitIds.map((u) => allSegs.find((x) => x.unitId === u)).filter(Boolean) as typeof allSegs;
    if (!segs.length) return <div className="empty-note">Selected cut unit no longer exists in this revision (stock may have been reallocated or the revision changed). Select the piece again in Floor Layout, BOM view or 3D.</div>;
    const first = segs[0];
    return (
      <div className="selection-panel" data-selected-unit-ids={unitIds.join(',')}>
        <div className="sel-hero"><div><strong>{segs.length > 1 ? `${segs.length} selected pieces from one stock copy` : `Selected cut piece ${first.localLabel}`}</strong><small>{segs.length > 1 ? first.binLabel.replace(/^(Stock|Purchase): /, '') : `${first.description} · unit ${first.unitId}`}</small></div><button className="icon-btn" onClick={() => onSelect(null)}><X size={15} /></button></div>
        {segs.map((seg) => (
          <div key={seg.unitId} className="sel-card" data-segment-unit={seg.unitId}>
            <div className="sel-title"><Ruler size={15} /><strong>{seg.localLabel} · {seg.description}</strong></div>
            <div className="kv"><span>Cut unit (stable ID)</span><code>{seg.unitId}</code></div>
            <div className="kv"><span>Stock copy</span><span>{seg.binLabel.replace(/^(Stock|Purchase): /, '')}{seg.stockId ? ` · stockId ${seg.stockId}` : ''}</span></div>
            <div className="kv"><span>Stock dimensions</span><span>{seg.stockKind === 'sheet' ? `${formatInchesSmart(seg.stockDims.widthIn, 8)} × ${formatInchesSmart(seg.stockDims.lengthIn, 8)} in sheet, ${seg.stockDims.thicknessIn ?? '?'} in` : `${seg.stockDims.nominal ?? ''} ${seg.stockDims.thicknessIn ?? '?'} × ${seg.stockDims.widthIn} in × ${seg.stockDims.lengthIn} in`}</span></div>
            <div className="kv"><span>Finished piece</span><span>{formatInchesSmart(seg.widthIn, 8)} × {formatInchesSmart(seg.heightIn, 8)} in{seg.lengthIn !== undefined ? ` (${formatInchesSmart(seg.lengthIn, 8)} long)` : ''}</span></div>
            <div className="kv"><span>Placement / operation</span><span>{seg.stockKind === 'sheet' ? `at x=${(seg.xIn ?? 0).toFixed(2)}, y=${(seg.yIn ?? 0).toFixed(2)}${seg.rotated ? ' · rotated 90°' : ''}` : `starts +${(seg.positionAlongIn ?? 0).toFixed(3)} in along board`} · cut #{seg.cutOrder} · {seg.cutOps.join('+')}</span></div>
            <div className="kv"><span>Retained factory edge(s)</span><span>{seg.retainedFactoryEdges.join('; ')}</span></div>
            <div className="kv"><span>Physical status</span><span>{seg.physicalStatus} · journal events {seg.physicalEventIds.length}</span></div>
            <div className="kv"><span>Linked 3D solid</span><span>{seg.solidIds.length ? seg.solidIds.join(', ') : 'none'} <span className={`tag ${seg.linkMethod === 'deterministic-order' ? 'good' : 'subtle'}`}>{seg.linkMethod}</span></span></div>
            <div className="sel-note">{seg.linkNote}</div>
            <div className="kv"><span>Install step</span><span>{seg.stepTitle ?? 'no linked step'}</span></div>
            <div className="kv"><span>Hardware at step</span><span>{seg.hardwares.length ? seg.hardwares.join(', ') : 'none listed'}</span></div>
          </div>
        ))}
        {selection.stockId && <button className="btn btn-ghost btn-sm" onClick={() => { setResultsTab('bom'); }}><Layers size={14} /> Open BOM view for all pieces on this stock</button>}
        {ask}
      </div>
    );
  }
  if (selection.kind === 'part') {
    return (
      <div className="selection-panel">
        <div className="sel-hero"><div><strong>Manufactured part</strong><small>from the cut list</small></div><button className="icon-btn" onClick={() => onSelect(null)}><X size={15} /></button></div>
        <PartCard pid={selection.id} />
        {ask}
      </div>
    );
  }
  if (selection.kind === 'bin') {
    const bin = [...inventory.sheetBins, ...inventory.linearBins].find((b) => b.id === selection.id);
    if (!bin) return <div className="empty-note">Stock region no longer exists.</div>;
    const placements = bin.kind === 'sheet' ? bin.placements : bin.cuts;
    return (
      <div className="selection-panel">
        <div className="sel-hero"><div><strong>{bin.label}</strong><small>{bin.source === 'inventory' ? 'Shop inventory (not yet deducted until you apply usage)' : 'To purchase'} · {bin.kind === 'sheet' ? `${bin.width.toFixed(3)} × ${bin.length.toFixed(3)} in` : `${bin.length.toFixed(2)} in`}</small></div><button className="icon-btn" onClick={() => onSelect(null)}><X size={15} /></button></div>
        <div className="kv"><span>Yield</span><span>{bin.yieldPct.toFixed(1)}%</span></div>
        {bin.leftoverLength !== undefined && <div className="kv"><span>Leftover length</span><span>{bin.leftoverLength.toFixed(3)} in</span></div>}
        <div className="sel-sub">Parts obtained from this one {bin.kind === 'sheet' ? 'sheet' : 'board'} ({placements.length})</div>
        {placements.map((p) => (
          <button key={p.partId + ('itemId' in p ? p.itemId : '')} className="link-card" onClick={() => onSelect({ kind: 'part', id: p.partId })}>
            <strong>{p.label}</strong>
            <small>{'w' in p ? `${formatInchesSmart(p.w, 8)} × ${formatInchesSmart(p.h, 8)} at x=${p.x.toFixed(2)}, y=${p.y.toFixed(2)}${p.rotated ? ' (rotated)' : ''} · ${p.cutOps.join('+')}` : `${formatInchesSmart(p.length, 8)} cut · ${p.componentName}`}</small>
          </button>
        ))}
        {bin.kind === 'sheet' && <div className="sel-note">The uncolored area on the cut map is leftover. Verify cut order from factory edges before removing offcuts; cuts are numbered in placement order.</div>}
        <button className="btn btn-ghost btn-sm" onClick={() => setResultsTab('stock')}><Layers size={14} /> Open stock plan</button>
        {ask}
      </div>
    );
  }
  if (selection.kind === 'purchase') {
    const line = inventory.purchases.find((p) => p.requestedKey === selection.id || p.catalogKey === selection.id);
    if (!line) return <div className="empty-note">This shopping line is no longer needed in the current revision.</div>;
    const prog = projectProgress.shopping[line.requestedKey] ?? {};
    const partIds = Array.from(new Set(line.suppliedParts.map((s) => s.partId).filter((id) => !id.startsWith('item:'))));
    return (
      <div className="selection-panel">
        <div className="sel-hero"><div><strong>{line.name}</strong><small>{line.packsToBuy} × {line.packLabel ?? line.unit} to buy · {line.department}</small></div><button className="icon-btn" onClick={() => onSelect(null)}><X size={15} /></button></div>
        <div className="kv"><span>Price</span><span>{money(line.unitPrice)} each · {line.priceConfidence}{line.extended !== null ? ` · ext. ${money(line.extended)}` : ' · price unknown'}</span></div>
        <div className="kv"><span>Supplier / product</span><span>{line.supplier}{line.productNumber ? ` · #${line.productNumber}` : ' · product # not confirmed'}</span></div>
        <div className="kv"><span>Availability</span><span>{line.availability}{line.availabilityCheckedAt ? ` (checked ${line.availabilityCheckedAt})` : ' (not live-checked)'}</span></div>
        {line.sourceUrl && <a className="ext-link" href={line.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open product / store link</a>}
        {line.suppliedParts.length > 0 && (
          <>
            <div className="sel-sub">This shopping line supplies</div>
            {line.suppliedParts.map((s) => s.partId.startsWith('item:') ? (
              <div key={s.partId + s.label} className="link-card static"><strong>{s.label}</strong><small>hardware / consumable ×{s.qty}</small></div>
            ) : (
              <button key={s.partId + s.label} className="link-card" onClick={() => onSelect({ kind: 'part', id: s.partId })}>
                <strong>{s.label} ×{s.qty}</strong><small>Click to trace to its cut part, stock region and install step</small>
              </button>
            ))}
          </>
        )}
        {partIds.length > 0 && (
          <>
            <div className="sel-sub">Cutting plan from this purchase</div>
            {partIds.map((pid) => {
              const bins = binsForPart(pid).filter((b) => b.source === 'purchase');
              return bins.map((b) => <button key={b.id} className="link-card" onClick={() => onSelect({ kind: 'bin', id: b.id })}><strong>{b.label.replace(/^Purchase: /, '')}</strong><small>Yield {b.yieldPct.toFixed(1)}% · click to see every part cut from it</small></button>);
            })}
          </>
        )}
        {line.notes?.length ? <div className="sel-note">{line.notes.join(' ')}</div> : null}
        <div className="sel-sub">Checklist</div>
        <div className="chip-row">
          <button className={`chip ${prog.owned ? 'on' : ''}`} onClick={() => onSelect({ kind: 'purchase', id: line.requestedKey })} disabled title="Use the Purchases tab checkboxes to persist owned/packed states">owned: {prog.owned ? 'yes' : 'no'}</button>
          <span className="muted">Use the checkboxes in Results → Purchases to persist owned, packed, unavailable or substituted state.</span>
        </div>
        {ask}
      </div>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Inspector tabs
// ---------------------------------------------------------------------------
function DesignTab({ project, analysis, selectedNodeId, setSelectedNodeId, runOps, onOpenAdd, onOpenSave, onInsertLibrary, onSelectSolid, onFocusNode, library }: any) {
  const nodes: DesignNode[] = project.design.nodes;
  const node = nodes.find((n) => n.id === selectedNodeId);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const commitPlacement = (n: DesignNode, patch: Record<string, number>) => runOps([{ op: 'setNodePlacement', nodeId: n.id, patch }], 'Move component');
  const onSet = (n: DesignNode, key: string, value: unknown) => runOps([{ op: 'setNodeParam', nodeId: n.id, key, value }], `Edit ${key}`);
  return (
    <div className="inspector-body">
      <div className="stat-strip">
        <div><span>Space</span><strong>{fmt(project.space.width)} × {fmt(project.space.depth)}</strong><small>{project.space.height.toFixed(0)} in high{project.space.label ? ` · ${project.space.label}` : ''}</small></div>
        <div><span>Model</span><strong>{(analysis.totals.estimatedWeightLb / 1).toFixed(0)} lb</strong><small>{analysis.scene.nodeSummaries.length} module(s) · {analysis.inventory.totals.partsCount} cut parts</small></div>
      </div>
      <div className="row-between">
        <div className="side-label in-panel">Modules on canvas</div>
        <div className="btn-row"><button className="btn btn-ghost btn-sm" onClick={onOpenAdd}><Plus size={14} /> Add component</button></div>
      </div>
      <div className="module-list">
        {nodes.length === 0 && <div className="empty-note">This space is empty. Click <b>Add component</b> to place a workbench, cabinet, shelving unit, planter, enclosure or other module, or insert a saved assembly from the Reusable Library tab.</div>}
        {nodes.map((n) => {
          const def = n.kind === 'component' ? getComponent(n.type) : undefined;
          const isSel = n.id === selectedNodeId;
          const params = n.kind === 'component' ? resolvedParams(n) : {};
          const summary = n.kind === 'assembly' ? `Reusable assembly · ${n.assembly?.nodes.length ?? 0} nested module(s)` : def ? paramSummary(n.type, params) : n.type;
          return (
            <div key={n.id} className={`module-card ${isSel ? 'selected' : ''}`}>
              <button className="module-head" onClick={() => setSelectedNodeId(isSel ? null : n.id)}>
                <CatalogAvatar icon={def?.icon ?? 'library'} size={30} />
                <span className="module-title">
                  {renamingId === n.id ? (
                    <input autoFocus className="inline-input" value={renameText} onClick={(e) => e.stopPropagation()} onChange={(e) => setRenameText(e.target.value)} onBlur={() => { if (renameText.trim() && renameText !== n.name) runOps([{ op: 'renameNode', nodeId: n.id, name: renameText.trim() }], 'Rename'); setRenamingId(null); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenamingId(null); }} />
                  ) : <strong>{n.name}</strong>}
                  <small>{summary}</small>
                </span>
                {isSel ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              {isSel && (
                <div className="module-body">
                  <div className="module-tools">
                    <button className="btn btn-ghost btn-sm" onClick={() => onFocusNode(n.id)} title="Focus this module in the 3D view"><Search size={13} /> Focus</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => { setRenamingId(n.id); setRenameText(n.name); }}><Pencil size={13} /> Rename</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => runOps([{ op: 'duplicateNode', nodeId: n.id, dx: 10, dz: 0 }], 'Duplicate')}><Copy size={13} /> Duplicate</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => onOpenSave(n.id)}><Save size={13} /> Save to library</button>
                    <button className="btn btn-ghost btn-sm danger" onClick={() => { if (window.confirm(`Remove "${n.name}" from this project?`)) runOps([{ op: 'removeNode', nodeId: n.id }], 'Remove component'); }}><Trash2 size={13} /> Remove</button>
                  </div>
                  <div className="placement-grid">
                    <NumberField label="Centre X" unit="in" value={n.placement.x} step={0.5} onCommit={(v) => commitPlacement(n, { x: v })} />
                    <NumberField label="Centre Z" unit="in" value={n.placement.z} step={0.5} onCommit={(v) => commitPlacement(n, { z: v })} />
                    <NumberField label="Base height Y" unit="in" value={n.placement.y} step={0.5} onCommit={(v) => commitPlacement(n, { y: v })} />
                    <SelectField label="Rotation" value={String(n.placement.rotY)} options={[{ value: '0', label: '0° (faces front)' }, { value: '90', label: '90°' }, { value: '180', label: '180°' }, { value: '270', label: '270°' }, ...([0, 90, 180, 270].includes(n.placement.rotY) ? [] : [{ value: String(n.placement.rotY), label: `${n.placement.rotY}°` }])]} onChange={(v) => commitPlacement(n, { rotY: Number(v) })} />
                  </div>
                  <div className="hint-line">X/Z are the footprint centre from the room's back-left origin (X → right, Z → toward back wall). At 0° the front faces the front edge (bottom of the plan).</div>
                  {n.kind === 'assembly' ? (
                    <div className="assembly-note">
                      <strong>Reusable assembly snapshot</strong>
                      <p>Saved from <b>{n.assembly?.sourceProjectName}</b>. It carries its own embedded geometry, parts, steps, clearances and cut data. It is checked for collisions against other top-level components and existing objects, and its parts flow into the same shopping list. To change a child module, edit and re-save the source design, then insert the updated assembly (or remove this snapshot and insert the new one).</p>
                      <div className="chip-row">{n.assembly?.nodes.map((c) => <span key={c.id} className="tag">{c.name}</span>)}</div>
                    </div>
                  ) : def ? (
                    <ParamForm def={def} params={params} onSet={(k, v) => onSet(n, k, v)} />
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="info-callout"><Info size={15} /><div>All modules share one engine. Changing a number recomputes geometry, moving clearances, load checks, stock allocation, purchases and tool requirements for this revision.</div></div>
      {library.length > 0 && (
        <Section title={`Reusable assemblies (${library.length})`} icon={<LibraryIcon size={15} />} defaultOpen={false}>
          {library.map((l: LibraryItem) => (
            <div key={l.id} className="lib-row">
              <div><strong>{l.name}</strong><small>{l.dims.width.toFixed(0)} × {l.dims.depth.toFixed(0)} × {l.dims.height.toFixed(0)} in · {l.weightLb.toFixed(0)} lb · from {l.sourceProjectName}</small></div>
              <button className="btn btn-ghost btn-sm" onClick={() => onInsertLibrary(l)}><Plus size={13} /> Insert</button>
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

function paramSummary(type: string, p: Record<string, any>): string {
  switch (type) {
    case 'workbench.modular': return `${p.width}×${p.depth}×${p.height} in · bays ${p.bayLayout} · ${p.casterType === 'none' ? 'fixed feet' : p.casterType + ' casters'}`;
    case 'cabinet.modular': return `${p.mount} · ${p.width}×${p.depth}×${p.height} in · bays ${p.bayLayout}`;
    case 'shelving.unit': return `${p.width}×${p.depth}×${p.height} in · ${p.shelfCount} levels${p.binsPerShelf ? ` · ${p.binsPerShelf} bins/level` : ''}`;
    case 'planter.box': return `${p.length}×${p.width}×${p.height} in · ${p.slatNominal} cedar · ${p.fillType === 'soil' ? 'soil filled' : 'empty'}`;
    case 'deckbox.outdoor': return `${p.length}×${p.depth}×${p.height} in · ${p.lidType} lid · ${p.casterType === 'none' ? 'fixed' : p.casterType + ' casters'}`;
    case 'shed.gable': return `${p.width/12}×${p.depth/12} ft · ${p.wallHeight} in walls · ${p.floorSystem} floor · ${p.pitch}:12 gable`;
    case 'enclosure.electronics': return `${p.width}×${p.depth}×${p.height} in · ${p.closure} · ${p.ventCount} vents`;
    case 'toolwall.cleat': return `${p.width}×${p.height} in · ${p.cleatRows} French cleat rows`;
    case 'table.simple': return `${p.width}×${p.depth}×${p.height} in · ${p.apronNominal} aprons`;
    default: return type;
  }
}

function RequirementsTab({ project, analysis, runOps, toast }: { project: Project; analysis: Analysis; runOps: (ops: any[], label?: string) => Promise<any>; toast: (msg: string, kind?: string) => void }) {
  const hasShed = project.design.nodes.some((n) => n.type === 'shed.gable');
  const p = project;
  const set = (op: string, patchKey: string, patch: any) => runOps([{ op, [patchKey]: patch }]);
  const [newLabel, setNewLabel] = useState(''); const [newValue, setNewValue] = useState(''); const [newKind, setNewKind] = useState<'preference' | 'hard'>('preference');
  const addConstraint = () => {
    if (!newLabel.trim()) return;
    runOps([{ op: 'addConstraint', constraint: { kind: newKind, key: 'custom-' + Date.now(), label: newLabel.trim(), value: newValue.trim(), source: 'user' } }], 'Add constraint');
    setNewLabel(''); setNewValue('');
  };
  return (
    <div className="inspector-body">
      <Section title="Available space" icon={<Ruler size={15} />}>
        <div className="grid-3">
          <NumberField label="Width (X)" unit="in" value={p.space.width} min={6} max={2000} onCommit={(v) => set('setSpace', 'patch', { width: v })} />
          <NumberField label="Depth (Z)" unit="in" value={p.space.depth} min={6} max={2000} onCommit={(v) => set('setSpace', 'patch', { depth: v })} />
          <NumberField label="Height (Y)" unit="in" value={p.space.height} min={6} max={1000} onCommit={(v) => set('setSpace', 'patch', { height: v })} />
        </div>
        <TextField label="Space label" value={p.space.label ?? ''} onCommit={(v) => set('setSpace', 'patch', { label: v })} />
      </Section>
      <Section title="Doorway & transport" icon={<ArrowRight size={15} />} defaultOpen={false}>
        <div className="grid-2">
          <NumberField label="Doorway clear width" unit="in" value={p.transport?.doorwayWidthIn ?? 36} min={12} max={240} onCommit={(v) => set('setTransport', 'patch', { doorwayWidthIn: v })} />
          <NumberField label="Doorway clear height" unit="in" value={p.transport?.doorwayHeightIn ?? 80} min={24} max={240} onCommit={(v) => set('setTransport', 'patch', { doorwayHeightIn: v })} />
        </div>
        <TextField label="Route / turning-space notes" value={p.transport?.notes ?? ''} onCommit={(v) => set('setTransport', 'patch', { notes: v })} />
        <div className="hint-line">Checked separately from fit at the destination: can the assembled module roll/pass straight through this opening, or must it be carried in modularly and assembled in place? Turning space and route obstructions are not checked automatically — keep them as an open measurement.</div>
      </Section>
      <Section title="Ergonomics" icon={<Ruler size={15} />}>
        <div className="grid-2">
          <NumberField label="Your height" unit="in" value={p.ergonomics.userHeightIn} min={40} max={90} onCommit={(v) => set('setErgonomics', 'patch', { userHeightIn: v })} />
          <SelectField label="Primary task" value={p.ergonomics.primaryTask} options={[{ value: 'general', label: 'General assembly / woodworking' }, { value: 'precision', label: 'Precision / light assembly' }, { value: 'heavy', label: 'Heavy work' }, { value: 'seated', label: 'Seated desk work (needs open bay)' }, { value: 'gardening', label: 'Gardening / repotting' }]} onChange={(v) => set('setErgonomics', 'patch', { primaryTask: v })} />
          <NumberField label="Clear work-zone depth in front" unit="in" value={p.ergonomics.workZoneDepthIn} min={0} max={120} onCommit={(v) => set('setErgonomics', 'patch', { workZoneDepthIn: v })} />
          <SelectField label="Dominant hand" value={p.ergonomics.dominantHand} options={[{ value: 'right', label: 'Right' }, { value: 'left', label: 'Left' }]} onChange={(v) => set('setErgonomics', 'patch', { dominantHand: v })} />
        </div>
        <div className="hint-line">Height is compared with planning ranges from your height and task; work-zone depth is the required clear standing area in front of benches, cabinets, shelving and planters.</div>
      </Section>
      <Section title="Intended loads" icon={<Weight size={15} />} defaultOpen={false}>
        <div className="grid-3">
          <NumberField label="Work surface" unit="lb" value={p.loads.topLoadLb} min={0} onCommit={(v) => set('setLoads', 'patch', { topLoadLb: v })} />
          <NumberField label="Per shelf" unit="lb" value={p.loads.shelfLoadLb} min={0} onCommit={(v) => set('setLoads', 'patch', { shelfLoadLb: v })} />
          <NumberField label="Per drawer" unit="lb" value={p.loads.drawerLoadLb} min={0} onCommit={(v) => set('setLoads', 'patch', { drawerLoadLb: v })} />
          <NumberField label="Stored contents" unit="lb" value={p.loads.storageLoadLb} min={0} onCommit={(v) => set('setLoads', 'patch', { storageLoadLb: v })} />
          <NumberField label="Equipment load" unit="lb" value={p.loads.enclosureEquipmentLb} min={0} onCommit={(v) => set('setLoads', 'patch', { enclosureEquipmentLb: v })} />
          <NumberField label="Wall hanging load" unit="lb" value={p.loads.wallLoadLb} min={0} onCommit={(v) => set('setLoads', 'patch', { wallLoadLb: v })} />
          <NumberField label="Roof live load" unit="psf" value={p.loads.roofLiveLoadPsf} min={0} onCommit={(v) => set('setLoads', 'patch', { roofLiveLoadPsf: v })} />
          <NumberField label="Floor live load" unit="psf" value={p.loads.floorLiveLoadPsf} min={0} onCommit={(v) => set('setLoads', 'patch', { floorLiveLoadPsf: v })} />
          <NumberField label="Support bearing limit" unit="psf" value={p.loads.maxBearingPsf} min={0} onCommit={(v) => set('setLoads', 'patch', { maxBearingPsf: v })} help="~150 psf patio/ground; 40–50 psf elevated deck" />
        </div>
      </Section>
      <Section title="Budget, store & stock preferences" icon={<CircleDollarSign size={15} />} defaultOpen={false}>
        <div className="grid-2">
          <NumberField label="Budget (store checkout)" unit="$" value={p.preferences.budget} min={0} step={25} onCommit={(v) => set('setPreferences', 'patch', { budget: v })} />
          <TextField label="Preferred store" value={p.preferences.store} onCommit={(v) => set('setPreferences', 'patch', { store: v })} />
          <NumberField label="Saw kerf" unit="in" value={p.preferences.kerfIn} min={0} max={1} step={0.0625} onCommit={(v) => set('setPreferences', 'patch', { kerfIn: v })} />
          <NumberField label="Trim allowance per linear cut" unit="in" value={p.preferences.trimAllowanceIn} min={0} max={4} step={0.125} onCommit={(v) => set('setPreferences', 'patch', { trimAllowanceIn: v })} help="0 = usable square factory ends; 0.25 = field squaring allowance" />
          <NumberField label="Contingency" unit="%" value={p.preferences.contingencyPct} min={0} max={100} step={1} onCommit={(v) => set('setPreferences', 'patch', { contingencyPct: v })} />
          <NumberField label="Sales tax placeholder" unit="%" value={p.preferences.taxRatePct} min={0} max={30} step={0.25} onCommit={(v) => set('setPreferences', 'patch', { taxRatePct: v })} help="Set your local combined rate; default 0% is an explicit assumption." />
        </div>
        <Toggle label="Use shop inventory first (recommended)" checked={p.preferences.useInventory} onChange={(v) => set('setPreferences', 'patch', { useInventory: v })} />
      </Section>
      <Section title="Site & jurisdiction" icon={<MapPin size={15} />} defaultOpen={false}>
        <div className="grid-2">
          <TextField label="State" value={p.site.state} onCommit={(v) => set('setSite', 'patch', { state: v })} />
          <TextField label="City / town" value={p.site.municipality} placeholder="Unknown — enter to resolve" onCommit={(v) => set('setSite', 'patch', { municipality: v })} />
          <TextField label="County" value={p.site.county} placeholder="Unknown — enter to resolve" onCommit={(v) => set('setSite', 'patch', { county: v })} />
          <div className="field"><span>Review status</span><div className="site-status">{p.site.jurisdictionResolved ? 'Jurisdiction entered — local review still required' : 'Unresolved — not inferred from state'}</div></div>
        </div>
        <div className="hint-line">Tennessee statewide adoption context is recorded in the report sources, but permit exemptions, zoning, site loads and inspections are local. Entering a city/county does not auto-approve anything.</div>
      </Section>
      <Section title="Tools owned" icon={<Wrench size={15} />} defaultOpen={false}>
        <div className="tools-grid">
          {TOOL_CATALOG.map((t) => {
            const owned = p.tools.owned.includes(t.id);
            return <label key={t.id} className={`tool-check ${owned ? 'on' : ''}`} title={`${t.capability} — ${t.typicalUse}`}><input type="checkbox" checked={owned} onChange={(e) => { const next = e.target.checked ? [...p.tools.owned, t.id] : p.tools.owned.filter((x) => x !== t.id); runOps([{ op: 'setTools', owned: next }], 'Tools owned'); }} /><span>{t.name}</span></label>;
          })}
        </div>
        <div className="btn-row"><button className="btn btn-ghost btn-sm" onClick={() => runOps([{ op: 'setTools' }], 'Reset tools')}>Reset to typical shop tools</button><button className="btn btn-ghost btn-sm" onClick={() => runOps([{ op: 'setTools', owned: ['tape-measure', 'circular-saw', 'drill-driver', 'square'], notes: 'Shed prompt tool set: small circular saw, crosscut 2x4s, no table saw' }], 'Shed prompt tools')}>Prompt tool set (circular saw only)</button></div>
        {p.tools.notes && <div className="sel-note">{p.tools.notes}</div>}
      </Section>
      {hasShed && (
        <Section title="Shed hard rules & candidate-search bounds" icon={<Warehouse size={15} />}>
          <div className="grid-2">
            <div className="field"><span>No-rip sheet-goods rule</span><Toggle label={p.shed.noRips ? 'HARD ON — no sheet rips' : 'Off'} checked={p.shed.noRips} onChange={(v) => runOps([{ op: 'setConstraintByKey', key: 'noRips', value: v }], 'No-rip rule')} /></div>
            <SelectField label="Sheet-cut policy" value={p.shed.sheetCutPolicy} options={[{ value: 'prefer-zero', label: 'Prefer zero sheet cuts (soft)' }, { value: 'allow', label: 'Allow counted sheet cuts' }, { value: 'hard-zero', label: 'HARD BAN every sheet cut' }]} onChange={(v) => runOps([{ op: 'setConstraintByKey', key: 'sheetCutPolicy', value: v }], 'Sheet-cut policy')} />
            <div className="field"><span>Store / supplier straight cuts</span><Toggle label={p.shed.allowSupplierCuts ? `Allowed, max ${p.shed.maxSupplierCuts} rip part(s)` : 'Off (no outsourced sheet rips)'} checked={!!p.shed.allowSupplierCuts} onChange={(v) => runOps([{ op: 'setShedConstraints', patch: { allowSupplierCuts: v, maxSupplierCuts: v ? Math.max(1, p.shed.maxSupplierCuts || 2) : 0 } }], 'Store cuts')} /></div>
            <NumberField label="Max outsourced straight cuts (rip parts)" value={p.shed.maxSupplierCuts ?? 0} min={0} max={20} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { allowSupplierCuts: v > 0, maxSupplierCuts: v } }], 'Max supplier cuts')} help="Explicit store panel-saw cuts; each adds a supplier-cut fee line and does not waive no-rips for field cuts." />
            <div className="field"><span>Only-owned-tools rule</span><Toggle label={p.shed.requireOwnedTools ? 'HARD ON' : 'Off (missing tools are warnings)'} checked={p.shed.requireOwnedTools} onChange={(v) => runOps([{ op: 'setShedConstraints', patch: { requireOwnedTools: v } }], 'Tool constraint')} /></div>
            <div className="field"><span>Search status</span><div className="site-status">{analysis.shed ? `${analysis.shed.status.toUpperCase()} · ${analysis.shed.candidates.length} feasible / ${analysis.shed.evaluated} evaluated` : '—'}</div></div>
            <NumberField label="Min usable floor area" unit="sq ft" value={p.shed.minFloorAreaSqFt} min={0} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { minFloorAreaSqFt: v, maxFloorAreaSqFt: Math.max(v, p.shed.maxFloorAreaSqFt) } }], 'Min floor area')} />
            <NumberField label="Max usable floor area" unit="sq ft" value={p.shed.maxFloorAreaSqFt} min={p.shed.minFloorAreaSqFt} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { maxFloorAreaSqFt: v } }], 'Max floor area')} />
            <NumberField label="Min door clear width" unit="in" value={p.shed.minDoorWidthIn} min={12} max={96} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { minDoorWidthIn: v } }], 'Min door width')} />
            <NumberField label="Search max width" unit="in" value={p.shed.maxWidthIn} min={48} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { maxWidthIn: v } }], 'Max width')} />
            <NumberField label="Search max depth" unit="in" value={p.shed.maxDepthIn} min={48} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { maxDepthIn: v } }], 'Max depth')} />
            <NumberField label="Search max height" unit="in" value={p.shed.maxHeightIn} min={48} onCommit={(v) => runOps([{ op: 'setShedConstraints', patch: { maxHeightIn: v } }], 'Max height')} />
          </div>
          <div className="hint-line">Candidate set: {p.shed.footprints.length} footprints × wall heights [{p.shed.wallHeightsIn.join(', ')}] in × gable roof × framed/slab floors. Search mode: {analysis.shed?.searchMode}; {analysis.shed?.optimalityClaim}</div>
          {p.shed.acceptedRelaxations?.length ? <div className="sel-note">Accepted relaxations recorded: {p.shed.acceptedRelaxations.join(' · ')}</div> : null}
        </Section>
      )}
      <Section title={`Constraints (${p.constraints.length})`} icon={<ListChecks size={15} />} defaultOpen={false}>
        {p.constraints.map((c) => (
          <div key={c.id} className={`constraint-chip ${c.kind}`}>
            <button className="ck" title="Toggle hard / preference" onClick={() => runOps([{ op: 'updateConstraint', id: c.id, patch: { kind: c.kind === 'hard' ? 'preference' : 'hard' } }], 'Constraint kind')}>{c.kind === 'hard' ? 'HARD' : 'PREF'}</button>
            <div><strong>{c.label}</strong><small>{typeof c.value === 'object' ? JSON.stringify(c.value) : String(c.value)}{c.unit ? ' ' + c.unit : ''}{c.note ? ` — ${c.note}` : ''}</small></div>
            <button className="icon-btn" onClick={() => runOps([{ op: 'removeConstraint', id: c.id }], 'Remove constraint')}><X size={13} /></button>
          </div>
        ))}
        <div className="add-row">
          <select value={newKind} onChange={(e) => setNewKind(e.target.value as any)}><option value="preference">Preference</option><option value="hard">Hard</option></select>
          <input placeholder="Constraint label" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
          <input placeholder="Value" value={newValue} onChange={(e) => setNewValue(e.target.value)} />
          <button className="btn btn-ghost btn-sm" onClick={addConstraint}><Plus size={13} /> Add</button>
        </div>
        <div className="hint-line">Hard operative rules (no-rips, sheet-cut policy, area bounds, tools, loads) are enforced by the typed fields and solver above. Constraint chips are your preserved record; removing a chip does not silently relax an operative rule.</div>
      </Section>
      <Section title={`Assumptions (${p.assumptions.length})`} icon={<Info size={15} />} defaultOpen={false}>
        {p.assumptions.map((a) => (
          <div key={a.id} className="assumption-row"><strong>{a.label}</strong><TextField label="" value={a.value} onCommit={(v) => runOps([{ op: 'updateAssumption', id: a.id, patch: { value: v } }], 'Edit assumption')} /><small>{a.reason}</small></div>
        ))}
      </Section>
      <Section title={`Unresolved / unknowns (${p.unknowns.filter((u) => !u.resolved).length} open)`} icon={<ShieldAlert size={15} />}>
        {p.unknowns.map((u) => (
          <div key={u.id} className={`unknown-row ${u.resolved ? 'resolved' : ''}`}>
            <div className="row-between"><strong>{u.resolved ? '✓ ' : '○ '}{u.label}</strong><button className="btn btn-ghost btn-sm" onClick={() => runOps([{ op: 'updateUnknown', id: u.id, patch: { resolved: !u.resolved } }], 'Resolve unknown')}>{u.resolved ? 'Reopen' : 'Mark resolved'}</button></div>
            <small>{u.whyItMatters}</small>
            <TextField label="Resolution / evidence" value={u.resolution} onCommit={(v) => runOps([{ op: 'updateUnknown', id: u.id, patch: { resolution: v } }], 'Edit resolution')} />
          </div>
        ))}
      </Section>
      <div className="info-callout"><Info size={15} /><div>Only critical missing inputs (local jurisdiction, site loads, final products) remain open. Continuing is allowed with these clearly labeled assumptions; construction-ready status stays withheld.</div></div>
      <button className="btn btn-ghost btn-sm" onClick={() => toast('Assumptions and unknowns are saved on every field edit; export a bundle to carry them into reports and drawings.', 'info')}>How are these saved?</button>
    </div>
  );
}

function ObjectsTab({ project, runOps, selectedObjectId, setSelectedObjectId }: { project: Project; runOps: (ops: any[], label?: string) => Promise<any>; selectedObjectId: string | null; setSelectedObjectId: (id: string | null) => void }) {
  const objs = project.existingObjects;
  const sel = objs.find((o) => o.id === selectedObjectId) ?? null;
  const [preset, setPreset] = useState(EXISTING_OBJECT_PRESETS[0].key);
  const [newObjName, setNewObjName] = useState('');
  const addPreset = async () => {
    const res = await runOps([{ op: 'addExistingObject', preset, x: project.space.width / 2, z: project.space.depth / 2 }], 'Add existing object');
    if (res?.added?.objectId) setSelectedObjectId(res.added.objectId);
  };
  const addCustom = async () => {
    const res = await runOps([{ op: 'addExistingObject', object: { name: newObjName.trim() || 'Existing object', category: 'Other', width: 24, depth: 24, height: 36, x: project.space.width / 2, z: project.space.depth / 2, y: 0, rotY: 0, clearance: { front: 24, back: 0, left: 0, right: 0, top: 0 } } }], 'Add existing object');
    if (res?.added?.objectId) setSelectedObjectId(res.added.objectId);
    setNewObjName('');
  };
  const upd = (o: ExistingObject, patch: Record<string, unknown>) => runOps([{ op: 'updateExistingObject', objectId: o.id, patch }], 'Edit existing object');
  return (
    <div className="inspector-body">
      <div className="info-callout"><Info size={15} /><div>Design <b>around</b> what is already there. Add real objects with product links, measured dimensions, position, elevation and required service clearances. Modules are checked against both the object and its keep-clear zones.</div></div>
      <div className="add-card">
        <div className="side-label in-panel">Quick-add an existing object</div>
        <div className="add-row">
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>{EXISTING_OBJECT_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name} — {p.width}×{p.depth}×{p.height} in</option>)}</select>
          <button className="btn btn-primary btn-sm" onClick={addPreset}><Plus size={13} /> Add</button>
        </div>
        <div className="add-row">
          <input placeholder="Or a custom object name…" value={newObjName} onChange={(e) => setNewObjName(e.target.value)} />
          <button className="btn btn-ghost btn-sm" onClick={addCustom}><Plus size={13} /> Add blank</button>
        </div>
      </div>
      <div className="side-label in-panel">Objects in this space ({objs.length})</div>
      {objs.length === 0 && <div className="empty-note">No existing objects yet. Add a rolling tool chest, water heater, generator (shut-down storage layout), bicycle, vehicle, sink or table and move modules around it. Overlaps and keep-clear intrusions turn red.</div>}
      {objs.map((o) => (
        <div key={o.id} className={`module-card ${selectedObjectId === o.id ? 'selected' : ''}`}>
          <button className="module-head" onClick={() => setSelectedObjectId(selectedObjectId === o.id ? null : o.id)}>
            <CatalogAvatar icon="plus" size={30} />
            <span className="module-title"><strong>{o.name}</strong><small>{o.width}×{o.depth}×{o.height} in at ({r2(o.x)}, {r2(o.z)}) · clearance F{o.clearance.front}/B{o.clearance.back}/L{o.clearance.left}/R{o.clearance.right}/T{o.clearance.top}</small></span>
            {selectedObjectId === o.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          {selectedObjectId === o.id && (
            <div className="module-body">
              <div className="grid-2">
                <TextField label="Name" value={o.name} onCommit={(v) => upd(o, { name: v })} />
                <TextField label="Category" value={o.category} onCommit={(v) => upd(o, { category: v })} />
              </div>
              <TextField label="Product / receipt link" value={o.productUrl ?? ''} placeholder="https://…" onCommit={(v) => upd(o, { productUrl: v })} help="Paste the retailer or manufacturer link so you can reorder or replace the exact item." />
              <div className="subhead">Measured dimensions & placement</div>
              <div className="grid-3">
                <NumberField label="Width (X)" unit="in" value={o.width} min={0.5} onCommit={(v) => upd(o, { width: v })} />
                <NumberField label="Depth (Z, front→back)" unit="in" value={o.depth} min={0.5} onCommit={(v) => upd(o, { depth: v })} />
                <NumberField label="Height" unit="in" value={o.height} min={0.5} onCommit={(v) => upd(o, { height: v })} />
                <NumberField label="Centre X" unit="in" value={o.x} onCommit={(v) => upd(o, { x: v })} />
                <NumberField label="Centre Z" unit="in" value={o.z} onCommit={(v) => upd(o, { z: v })} />
                <NumberField label="Elevation Y (floor = 0)" unit="in" value={o.y} min={0} onCommit={(v) => upd(o, { y: v })} />
                <SelectField label="Rotation" value={String(o.rotY)} options={[0, 90, 180, 270].map((a) => ({ value: String(a), label: `${a}°` }))} onChange={(v) => upd(o, { rotY: Number(v) })} />
              </div>
              <div className="subhead">Required clearances (kept empty of modules)</div>
              <div className="grid-3">
                <NumberField label="Front" unit="in" value={o.clearance.front} min={0} onCommit={(v) => upd(o, { clearance: { ...o.clearance, front: v } })} />
                <NumberField label="Back" unit="in" value={o.clearance.back} min={0} onCommit={(v) => upd(o, { clearance: { ...o.clearance, back: v } })} />
                <NumberField label="Left" unit="in" value={o.clearance.left} min={0} onCommit={(v) => upd(o, { clearance: { ...o.clearance, left: v } })} />
                <NumberField label="Right" unit="in" value={o.clearance.right} min={0} onCommit={(v) => upd(o, { clearance: { ...o.clearance, right: v } })} />
                <NumberField label="Top" unit="in" value={o.clearance.top} min={0} onCommit={(v) => upd(o, { clearance: { ...o.clearance, top: v } })} />
              </div>
              <TextField label="Notes / product details" value={o.notes ?? ''} onCommit={(v) => upd(o, { notes: v })} />
              <div className="btn-row">
                <button className="btn btn-ghost btn-sm" onClick={() => { runOps([{ op: 'duplicateNode', nodeId: '__none__' }]).catch(() => {}); }} style={{ display: 'none' }}>hidden</button>
                <button className="btn btn-ghost btn-sm danger" onClick={() => { runOps([{ op: 'removeExistingObject', objectId: o.id }], 'Remove existing object'); setSelectedObjectId(null); }}><Trash2 size={13} /> Remove object</button>
              </div>
              {o.productUrl && <a className="ext-link" href={o.productUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open product link</a>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Results dock
// ---------------------------------------------------------------------------
function CutListTab({ project, analysis, onSelectPart, previewing = false }: { project: Project; analysis: Analysis; onSelectPart: (id: string) => void; previewing?: boolean }) {
  const rows = analysis.inventory.cutList;
  const [kind, setKind] = useState<'all' | 'sheet' | 'linear'>('all');
  const [module, setModule] = useState('all');
  const modules = Array.from(new Set(rows.map((r) => r.componentName)));
  const filtered = rows.filter((r) => (kind === 'all' || r.kind === kind) && (module === 'all' || r.componentName === module));
  const sheetBins = analysis.inventory.sheetBins;
  const guillotineFeasible = sheetBins.filter((b) => b.cutPlan?.feasible).length;
  const guillotineBlocked = sheetBins.filter((b) => b.cutPlan && !b.cutPlan.feasible);
  const rearrangedSheets = sheetBins.filter((b) => b.cutPlan?.source === 'alternative-layout').length;
  return (
    <div className="dock-body">
      <Readiness analysis={analysis} />
      <div className="dock-toolbar">
        <div className="seg">{(['all', 'sheet', 'linear'] as const).map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'all' ? 'All parts' : k === 'sheet' ? 'Sheet goods' : 'Dimensional lumber'}</button>)}</div>
        <select value={module} onChange={(e) => setModule(e.target.value)}><option value="all">All modules</option>{modules.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        <span className="muted">{filtered.reduce((s, r) => s + r.qty, 0)} part units · {filtered.length} rows · {analysis.cutExceptions.totalFieldSheetCuts} field sheet cut(s), {analysis.cutExceptions.ripSheet} rip(s)</span>
        <span className="flex-spacer" />
        {previewing && <small>PREVIEW — commit or discard before exporting cut instructions.</small>}
        {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/labels?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? "")}`} target="_blank" rel="noreferrer" title="Printable cut labels for every cut unit"><Download size={13} /> Cut labels</a>}
        {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/cut-workflow?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? "")}`} target="_blank" rel="noreferrer" title="Phone-friendly guillotine cut order and unit checklist"><Download size={13} /> Phone cut workflow</a>}
        {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/floor-layout/tiled?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? "")}`} target="_blank" rel="noreferrer" title="Tiled letter pages of the master floor layout"><Download size={13} /> Tiled pages</a>}
        {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/cutlist.csv?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? "")}`}><Download size={13} /> CSV</a>}
      </div>
      {kind !== 'linear' && <details className="r4-guillotine-summary" open data-guillotine-sheets={sheetBins.length} data-guillotine-feasible={guillotineFeasible} data-guillotine-blocked={guillotineBlocked.length}>
        <summary><b>Physical sheet cutting order (full straight cuts / guillotine): {guillotineFeasible} of {sheetBins.length} sheet(s) producible by full straight cuts</b>{rearrangedSheets > 0 ? <span className="pill subtle"> {rearrangedSheets} re-arranged from interlocked placement</span> : null}{guillotineBlocked.length > 0 ? <span className="pill warn"> {guillotineBlocked.length} blocked as allocated</span> : <span className="pill good"> all clear</span>}</summary>
        <p className="muted small">Placement/cut numbers are the allocator order. This plan is derived from the actual rectangles: each cut runs edge-to-edge across the remaining piece, removes a kerf band, and trims pieces to finished size. Factory edges are retained only where a piece touches the stock edge. Saw support, blade condition and grain still require shop verification.</p>
        {guillotineBlocked.map((b) => <div key={b.id} className="r4-guillotine-bad" data-guillotine-blocked={b.stockId ?? b.id}><b>{b.label}: not producible as placed.</b> {b.cutPlan!.reason} {b.cutPlan!.blockingPieceIds?.length ? `Blocking piece IDs: ${b.cutPlan!.blockingPieceIds.join(', ')}.` : ''} No same-sheet full-straight-cut alternative was found; move one of those pieces to another sheet or re-arrange manually.</div>)}
        <div className="r4-guillotine-sheets">{sheetBins.filter((b) => b.cutPlan).map((b) => <details key={b.id} className="r4-guillotine-sheet" data-guillotine-stock={b.stockId ?? b.id}>
          <summary><b>{b.label}</b> - <span className={`pill ${b.cutPlan!.feasible ? 'good' : 'warn'}`}>{b.cutPlan!.feasible ? `${b.cutPlan!.cuts.length} full straight cut(s)` : 'blocked'}</span>{b.cutPlan!.source === 'alternative-layout' ? <span className="pill subtle"> re-arranged to cuttable layout</span> : null}<small> {b.placements.length} piece(s) on {b.width.toFixed(2)} x {b.length.toFixed(2)} in</small></summary>
          {b.cutPlan!.feasible ? <><ol className="r4-guillotine-steps">{b.cutPlan!.cuts.map((c) => <li key={c.order} data-guillotine-step={c.order}><b>#{c.order} {c.kind === 'trim' ? 'Trim' : (c.axis === 'vertical' ? 'Rip' : 'Crosscut')} at {c.axis === 'vertical' ? 'x' : 'y'} = {c.cutStartIn.toFixed(3)} in</b> <span className={`pill ${c.kind === 'trim' ? 'subtle' : 'warn'}`}>{c.kind}</span><small>{c.note}</small></li>)}</ol><p className="muted small">{b.cutPlan!.note}</p></> : <p className="r4-guillotine-bad">{b.cutPlan!.reason}</p>}
        </details>)}</div>
      </details>}
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Module</th><th>Part / description</th><th>Stock</th><th>Finished size</th><th>Qty</th><th>Cut ops</th><th>Source</th><th>Stock region</th></tr></thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.partId} className="clickable" onClick={() => onSelectPart(r.partId)}>
                <td>{r.componentName}</td>
                <td><strong>{r.description}</strong>{r.note && <small className="cell-note">{r.note}</small>}</td>
                <td>{r.kind === 'sheet' ? `${r.material} ${formatInchesSmart(r.thickness ?? 0, 8)}` : `${r.material} ${r.nominal}`}</td>
                <td>{formatInchesSmart(r.width, 8)} × {formatInchesSmart(r.length, 8)}{r.kind === 'linear' ? ' L' : ''}</td>
                <td className="num">{r.qty}</td>
                <td><span className="ops">{r.cutOps.map((o) => <em key={o} className={`op op-${o}`}>{o}</em>)}</span></td>
                <td>{r.fromStock > 0 && <span className="pill stock">{r.fromStock} stock</span>}{r.fromPurchase > 0 && <span className="pill buy">{r.fromPurchase} buy</span>}{r.fromStock + r.fromPurchase < r.qty && <span className="pill err">unplaced</span>}</td>
                <td><small>{r.bins.map((b) => b.replace(/^bin-inv-|^bin-buy-|^lbin-inv-|^lbin-buy-/, '')).join(', ').slice(0, 42)}</small></td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={8} className="empty-cell">No cut parts for this filter.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PurchasesTab({ project, analysis, catalog, runOps, onSelectPurchase, onApplyInventory, onReconcile, toast, previewing = false, applyingInventory = false }: { project: Project; analysis: Analysis; catalog: PurchaseCatalogItem[]; runOps: (ops: any[], label?: string) => Promise<any>; onSelectPurchase: (key: string) => void; onApplyInventory: () => Promise<void>; onReconcile: (ticks: Record<string, any>) => Promise<any>; toast: (m: string, k?: string) => void; previewing?: boolean; applyingInventory?: boolean }) {
  const plan = analysis.inventory; const t = plan.totals;
  const missingTools = analysis.toolReport.required.filter((r) => !r.owned);
  const tickFileRef = useRef<HTMLInputElement>(null);
  const [frozen, setFrozen] = useState<{ href: string; binding: string; rev: number } | null>(null);
  const frozenHtml = !previewing && frozen?.binding === analysis.inputFingerprint && frozen?.rev === project.revisionNumber ? frozen?.href : null;
  useEffect(()=> { setFrozen(null); }, [project.id, project.revisionNumber, analysis.inputFingerprint, previewing]);
  const freezeShopping = async () => {
    try {
      const r = await api(`/api/projects/${project.id}/shopping/freeze`, { method: 'POST', body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: analysis.inputFingerprint } });
      if (r.inputFingerprint === analysis.inputFingerprint && r.revisionNumber === project.revisionNumber) setFrozen({ href: `/api/shopping-revisions/${r.htmlFile}`, binding: r.inputFingerprint, rev: r.revisionNumber });
      toast(`Frozen shopping draft (release held) r${r.revisionNumber} (${r.lines} lines, fingerprint ${r.fingerprint}). Saved HTML+JSON under data/shopping-revisions; not an approved order.`, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const reconcileTicks = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.format !== 'buildworks-shopping-ticks' || typeof data.ticks !== 'object' || data.ticks === null || Array.isArray(data.ticks)) throw new Error('Choose a BuildWorks shopping checklist ticks export.');
      if (data.projectId !== project.id) throw new Error('This checklist belongs to another project. Open that project and retry; nothing was applied.');
      if (!Number.isInteger(data.revisionNumber) || data.revisionNumber < 1 || typeof data.fingerprint !== 'string' || !data.fingerprint.trim()) throw new Error('The file is missing its revision or checklist fingerprint. Export a current portable checklist and record the ticks on it. Nothing was imported.');
      const entries = Object.entries(data.ticks as Record<string, unknown>);
      if (!entries.length) throw new Error('No ticked lines found in file.');
      if (entries.some(([,v])=>!v || typeof v !== 'object' || Array.isArray(v))) throw new Error('A ticked line has an invalid shape.');
      // Forward the binding intact. The server determines whether this exact file is a prior
      // idempotent import or belongs to stale model/catalog/inventory inputs.
      const res = await onReconcile({ format: data.format, projectId: data.projectId, revisionNumber: data.revisionNumber, fingerprint: data.fingerprint, ticks: data.ticks });
      toast(res.duplicate ? res.message : `${res.message}${data.fingerprint ? ` (checklist design fingerprint ${data.fingerprint})` : ''}`, res.duplicate ? 'info' : 'ok');
    } catch (e) { toast(`Could not reconcile ticks: ${(e as Error).message}`, 'err'); }
  };
  const substituteOptions = (line: (typeof plan.purchases)[number]) => {
    const orig = catalog.find((c) => c.itemKey === line.requestedKey) ?? catalog.find((c) => c.itemKey === line.catalogKey);
    const group = orig?.substitutionGroup;
    const cands = catalog.filter((c) => c.itemKey !== line.catalogKey && (group ? c.substitutionGroup === group : c.kind === line.kind && (c.kind === 'sheet' ? c.material === orig?.material && c.thickness === orig?.thickness : c.kind === 'linear' ? c.material === orig?.material && c.nominal === orig?.nominal : false)));
    return cands.slice(0, 14);
  };
  return (
    <div className="dock-body">
      <Readiness analysis={analysis} />
      <div className="dock-toolbar purchase-tools">
        {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/checklist-portable?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? '')}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Portable phone/offline checklist</a>}
        <button className="btn btn-ghost btn-sm" disabled={previewing || !analysis.inputFingerprint} onClick={() => void freezeShopping()}><Save size={13} /> Freeze shopping revision (draft)</button>
        {frozenHtml && <a className="btn btn-ghost btn-sm" href={frozenHtml} target="_blank" rel="noreferrer"><FileText size={13} /> Open frozen copy</a>}
        <button className="btn btn-ghost btn-sm" disabled={previewing} onClick={() => tickFileRef.current?.click()}><Upload size={13} /> Reconcile ticks JSON</button>
        <input ref={tickFileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void reconcileTicks(f); e.target.value = ''; }} />
        <span className="muted">Freeze a named draft for review; no verified shopping release is implied. Commit or discard previews before freezing or reconciling actual ticks.</span>
      </div>
      <div className="metric-row">
        <div className="metric"><span>Priced subtotal</span><strong>{money(t.purchaseSubtotal)}</strong><small>{plan.purchases.filter((p) => p.unitPrice === null).length ? `${plan.purchases.filter((p) => p.unitPrice === null).length} unknown-price line(s) excluded` : 'all lines priced'}</small></div>
        <div className="metric"><span>Contingency {project.preferences.contingencyPct}%</span><strong>{money(t.contingency)}</strong><small>configurable allowance</small></div>
        <div className="metric"><span>Tax {project.preferences.taxRatePct}%</span><strong>{money(t.tax)}</strong><small>placeholder rate — set yours</small></div>
        <div className="metric primary"><span>Estimated checkout</span><strong>{money(t.grandTotal)}</strong><small>priced lines only; verify quotes</small></div>
        <div className="metric"><span>Budget remaining</span><strong className={t.budgetRemaining < 0 ? 'neg' : ''}>{money(t.budgetRemaining)}</strong><small>vs {money(t.budget)}</small></div>
        <div className="metric" title={plan.purchaseComparison && !plan.purchaseComparison.complete ? plan.purchaseComparison.reasons.join("\n") : undefined}><span>Cash comparison</span>{plan.purchaseComparison && !plan.purchaseComparison.complete ? <><strong>Incomplete</strong><small>Price or allocation unknown; total savings not established.</small></> : <><strong className="pos">{money(t.cashSavings)}</strong><small>estimated cash saved via stock · stock value used {money(t.stockValueUsed)}</small></>}</div>
      </div>
      <div className="predeparture">
        <div><ShieldAlert size={16} /><strong>Pre-departure summary</strong></div>
        <ul>
          <li>{plan.purchases.filter((p) => p.unitPrice === null).length} line(s) missing a price; {plan.purchases.filter((p) => p.priceConfidence !== 'verified').length} use sample estimates (not live quotes).</li>
          <li>Availability is <b>not live-checked</b> for {plan.purchases.filter((p) => !p.availabilityCheckedAt).length} line(s) — confirm stock at your store before travel.</li>
          <li>Transport: {(t.purchaseSubtotal, '')}{plan.purchases.some((p) => p.kind === 'sheet') ? '4×8 sheets require truck/trailer or delivery. ' : ''}{plan.purchases.some((p) => p.kind === 'linear' && Number(p.requestedKey.split('-').pop()) > 96) ? `Longest lumber is ${Math.max(0, ...plan.purchases.filter((p) => p.kind === 'linear').map((p) => Number(p.requestedKey.split('-').pop()) || 0)) / 12} ft. ` : ''}Heavy items: sheets, shingles, concrete, door. Bring help/straps.</li>
          <li>Extra-trip risk: do not substitute sheets/boards with different actual dimensions or thickness without rerunning the cut/allocation check. All changes are recomputed automatically after a substitution.</li>
        </ul>
      </div>
      <div className="side-label in-panel">Store checklist — grouped by department ({plan.purchases.length} lines)</div>
      {plan.purchases.length === 0 && <div className="empty-note good">No purchase lines estimated in this draft. Inspect stock allocation and unpriced/missing items; verify physical quantities before cutting.</div>}
      {Array.from(new Set(plan.purchases.map((p) => p.department))).map((dept) => (
        <div key={dept} className="dept-block">
          <div className="dept-title"><ShoppingCart size={14} /> {dept}</div>
          {plan.purchases.filter((p) => p.department === dept).map((p) => {
            const prog = project.progress.shopping[p.requestedKey] ?? {};
            return (
              <div key={p.requestedKey} className={`shop-line ${prog.unavailable ? 'unavailable' : ''}`}>
                <div className="shop-check">
                  <button className={`box ${prog.owned ? 'on' : ''}`} title="Mark owned / already have" onClick={() => runOps([{ op: 'setShoppingState', itemKey: p.requestedKey, patch: { owned: !prog.owned } }], 'Checklist owned')}>{prog.owned && <Check size={13} />}</button>
                  <button className={`box ${prog.packed ? 'on' : ''}`} title="Mark packed / loaded" onClick={() => runOps([{ op: 'setShoppingState', itemKey: p.requestedKey, patch: { packed: !prog.packed } }], 'Checklist packed')}>{prog.packed && <Check size={13} />}</button>
                </div>
                <div className="shop-main" onClick={() => onSelectPurchase(p.requestedKey)}>
                  <div className="shop-title"><strong>{p.packsToBuy} x {p.name}</strong>{p.priceConfidence === 'observed' && <span className="pill obs">observed listing — not checkout-verified</span>}{p.priceConfidence === 'estimate' && <span className="pill est">estimate</span>}{p.priceConfidence === 'verified' && <span className="pill stock">verified price</span>}{p.priceConfidence === 'unknown' && <span className="pill err">price unknown</span>}{p.substitution && <span className="pill sub">substituted</span>}{p.availability === 'unknown' && <span className="pill warn">stock unconfirmed</span>}</div>
                  <div className="shop-meta">Need {p.qtyNeeded} {p.unit}{p.qtyNeeded === 1 ? '' : 's'}{p.stockUsed > 0 ? ` · ${p.stockUsed} from stock` : ''}{(p.ownedApplied ?? 0) > 0 ? ` · ${p.ownedApplied} owned qty applied` : ''} · pack qty {p.packQty} ({p.packLabel ?? p.unit}) · unit {money(p.unitPrice)} · ext. <b>{p.extended === null ? 'PRICE UNKNOWN' : money(p.extended)}</b> · {p.productNumber ? `#${p.productNumber}` : 'product # not confirmed'} · avail. {p.availability}</div>
                  <div className="shop-meta dim">Supplies: {p.suppliedParts.map((s) => `${s.label} ×${s.qty}`).join('; ')}</div>
                </div>
                <div className="shop-actions">
                  {p.sourceUrl && <a className="icon-btn" href={p.sourceUrl} target="_blank" rel="noreferrer" title="Open product search / store link"><ExternalLink size={15} /></a>}
                  <label className="mini-check" title="Mark store unavailable — plan a substitute"><input type="checkbox" checked={!!prog.unavailable} onChange={(e) => runOps([{ op: 'setShoppingState', itemKey: p.requestedKey, patch: { unavailable: e.target.checked } }], 'Availability mark')} /> unavail.</label>
                  <select className="sub-select" title="Substitute another catalog item; fit, capacity, cost and cut checks rerun automatically" value={project.preferences.substitutes?.[p.requestedKey] ?? ''} onChange={(e) => runOps([{ op: 'substituteCatalogItem', requestedKey: p.requestedKey, substituteKey: e.target.value || null }], 'Substitute catalog item')}>
                    <option value="">Substitute…</option>
                    {substituteOptions(p).map((c) => <option key={c.itemKey} value={c.itemKey}>{c.name} — {c.price === null ? 'price ?' : money(c.price)} ({c.priceConfidence})</option>)}
                  </select>
                  <label className="owned-qty" title="Units you already own (in the line's need units). Numeric owned quantity reduces the shortfall and pack rounding; a checkbox tick alone does not."><span>Owned units</span><input type="number" min="0" step="1" placeholder="0" defaultValue={prog.ownedQty ?? ''} key={`${p.requestedKey}-${prog.ownedQty ?? 0}`} onBlur={(e) => { const v = Math.max(0, Number(e.target.value) || 0); if (v !== (prog.ownedQty ?? 0)) void runOps([{ op: 'setShoppingState', itemKey: p.requestedKey, patch: { ownedQty: v } }], 'Record owned quantity'); }} /></label>
                  <button className="btn btn-ghost btn-sm" onClick={() => onSelectPurchase(p.requestedKey)}><Search size={13} /> Trace parts</button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div className="two-col">
        <div>
          <div className="side-label in-panel">Tools owned (not purchased)</div>
          <div className="chip-row">{analysis.toolReport.owned.map((t) => <span key={t} className="tag good">{toolName(t)}</span>)}{analysis.toolReport.owned.length === 0 && <span className="muted">none listed</span>}</div>
          {missingTools.length > 0 && <><div className="side-label in-panel">Borrow / rent / acquire {analysis.toolReport.outsourcedCuts.length ? '· outsourced cuts listed' : ''}</div>{missingTools.map((m) => <div key={m.toolId} className="tool-need"><strong>{toolName(m.toolId)}</strong><small>{m.reason} ({m.count} reference{m.count === 1 ? '' : 's'})</small></div>)}</>}
          {analysis.toolReport.outsourcedCuts.length > 0 && <div className="sel-note">Outsourced cuts: {analysis.toolReport.outsourcedCuts.join('; ')}</div>}
        </div>
        <div>
          <div className="row-between"><div className="side-label in-panel">Inventory consumed ({plan.stockUsage.length})</div><button className="btn btn-ghost btn-sm" onClick={onApplyInventory} disabled={previewing || applyingInventory || !analysis.inputFingerprint}><ClipboardList size={13} /> {applyingInventory ? 'Recording allocation…' : 'Apply usage to inventory (deduct stock)'}</button></div>
          {plan.stockUsage.length === 0 && <div className="empty-note small">No shop inventory used in this revision.</div>}
          {plan.stockUsage.map((u) => <div key={u.inventoryId} className="usage-row"><strong>{u.name}</strong><span>{u.usedQty} of {u.beforeQty} {u.unit}{u.usedQty === 1 ? '' : 's'} → {u.afterQty} left · {money(u.valueUsed)}</span><small>{u.usedBy.map((x) => `${x.label} ×${x.qty}`).join('; ')}</small></div>)}
          <div className="hint-line">Apply usage only when you accept this cut plan. Leftover offcuts are not added back automatically — add usable offcuts as new stock rows if you want them counted. Applying usage recomputes the next revision against the reduced stock.</div>
        </div>
      </div>
    </div>
  );
}

function StockTab({ project, analysis, onSelectBin, selectedBinId }: { project: Project; analysis: Analysis; onSelectBin: (id: string) => void; selectedBinId: string | null }) {
  const bins = [...analysis.inventory.sheetBins, ...analysis.inventory.linearBins];
  const svg = useMemo(() => renderCutMapsSvg(project, analysis), [project, analysis]);
  return (
    <div className="dock-body stock-body">
      <div className="dock-toolbar">
        <span className="muted">Sheet yield <b>{analysis.inventory.totals.sheetYieldPct.toFixed(1)}%</b> · linear yield <b>{analysis.inventory.totals.linearYieldPct.toFixed(1)}%</b> · {analysis.inventory.sheetBins.length} sheet region(s) + {analysis.inventory.linearBins.length} board region(s) · kerf {project.preferences.kerfIn} in · trim {project.preferences.trimAllowanceIn} in</span>
        <span className="flex-spacer" /><span className="muted">Click a region chip or a board in 3D to inspect its cut plan and sibling parts</span>
      </div>
      <div className="bin-chips">
        {bins.map((b) => <button key={b.id} className={`bin-chip ${selectedBinId === b.id ? 'on' : ''} ${b.source}`} onClick={() => onSelectBin(b.id)}>{b.source === 'inventory' ? 'STOCK' : 'BUY'} · {b.kind === 'sheet' ? `${b.width.toFixed(2)}×${b.length.toFixed(2)}` : `${b.length.toFixed(0)} in`} · {b.yieldPct.toFixed(0)}%</button>)}
        {bins.length === 0 && <span className="muted">No stock regions yet.</span>}
      </div>
      <div className="cutmaps-scroll"><div className="cutmaps-svg" dangerouslySetInnerHTML={{ __html: svg }} /></div>
    </div>
  );
}

function AssemblyTab({ project, analysis, runOps, onSelectPart }: { project: Project; analysis: Analysis; runOps: (ops: any[], label?: string) => Promise<any>; onSelectPart: (id: string) => void }) {
  const done = new Set(project.progress.completedSteps);
  const steps = analysis.scene.steps;
  const completed = steps.filter((s) => done.has(s.id)).length;
  return (
    <div className="dock-body assembly-body">
      <div className="dock-toolbar"><span className="muted"><b>{completed}</b> of {steps.length} build steps marked complete · hold points with a shield require verification before covering or loading</span><div className="progressbar"><span style={{ width: `${steps.length ? (completed / steps.length) * 100 : 0}%` }} /></div></div>
      <div className="step-list">
        {steps.map((s, i) => {
          const isDone = done.has(s.id);
          return (
            <div key={s.id} className={`step-card ${isDone ? 'done' : ''}`}>
              <button className={`step-check ${isDone ? 'on' : ''}`} onClick={() => runOps([{ op: 'setStepComplete', stepId: s.id, complete: !isDone }], isDone ? 'Reopen step' : 'Complete step')}>{isDone && <Check size={14} />}</button>
              <div className="step-main">
                <div className="step-title"><span className="step-num">{i + 1}</span><strong>{s.title}</strong>{s.reviewPoint && <span className="pill review"><ShieldAlert size={11} /> review point</span>}{s.temporarySupport && <span className="pill warn">temporary support</span>}<span className="tag subtle">{s.componentName}</span></div>
                <p>{s.instruction}</p>
                {s.partIds.length > 0 && <div className="step-line"><span>Parts:</span> {s.partIds.map((pid) => { const part = analysis.scene.parts.find((p) => p.id === pid); return <button key={pid} className="part-link" onClick={() => onSelectPart(pid)} title={part?.description}>{part?.description ?? pid.split(':').slice(-1)[0]}</button>; })}</div>}
                {s.tools.length > 0 && <div className="step-line"><span>Tools:</span> {s.tools.join(', ')}</div>}
                {s.hardware.length > 0 && <div className="step-line"><span>Hardware:</span> {s.hardware.join(', ')}</div>}
                {s.dependsOn && s.dependsOn.length > 0 && <div className="step-line"><span>After:</span> {s.dependsOn.map((d) => steps.find((x) => x.id === d)?.title ?? d).join(' · ')}</div>}
                {s.checkMeasurement && <div className="step-check-line"><Ruler size={13} /> <span>{s.checkMeasurement}</span></div>}
                {s.caution && <div className="step-caution"><AlertTriangle size={13} /> {s.caution}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ShedTab({ project, analysis, runOps, toast }: { project: Project; analysis: Analysis; runOps: (ops: any[], label?: string) => Promise<any>; toast: (m: string, k?: string) => void }) {
  const s = analysis.shed;
  if (!s) return <div className="dock-body"><div className="empty-note">No shed structure in this project. Add a shed or open the shed scenario project.</div></div>;
  const c = project.design.nodes.find((n) => n.type === 'shed.gable');
  const runApply = async (cand: any) => {
    const res = await runOps([{ op: 'applyShedCandidate', params: cand.params }], `Apply shed candidate ${cand.widthIn / 12}×${cand.depthIn / 12}`);
    if (res) toast(`Applied candidate: ${cand.label}`, 'ok');
  };
  const runRelax = async (r: any) => {
    if (r.change.startsWith('Relax "Ban every sheet cut"')) {
      if (!window.confirm('Allow the listed unavoidable field cuts while retaining the hard no-rip policy? This records a deliberate relaxation.')) return;
      await runOps([{ op: 'acceptRelaxation', key: 'sheet-cut-policy', value: 'prefer-zero', label: 'Relax hard zero sheet cuts to fewest field cuts, keep no-rips' }], 'Accept relaxation');
    } else if (r.change.startsWith('Allow sheet rips')) {
      const ok = window.confirm('This relaxes the hard no-rip rule and requires a table saw/track saw or outsourcing. Accept and rerun?');
      if (ok) await runOps([{ op: 'acceptRelaxation', key: 'no-rips', label: 'Allow sheet rips; missing rip-capable tools still require acquisition or outsourcing' }], 'Accept relaxation');
    } else if (r.change.startsWith('Borrow/rent')) {
      if (!window.confirm('Allow borrowing, renting or acquiring the required tools. This does not add any tools to your owned inventory. Continue?')) return;
      await runOps([{ op: 'acceptRelaxation', key: 'owned-tools', label: 'Borrow/rent/acquire missing tools for this build' }], 'Accept relaxation');
    } else if (r.change.startsWith('Lower the minimum')) {
      const m = r.quantified.match(/up to ([\d.]+) sq ft/); if (!m || !Number.isFinite(Number(m[1]))) {toast('No valid quantified minimum was returned. Review the requirement directly; nothing changed.','err');return;} const val = Number(m[1]);
      const ok = window.confirm(`Lower the minimum usable floor area from ${project.shed.minFloorAreaSqFt} to ${val} sq ft? This is recorded as an explicit relaxation.`);
      if (ok) await runOps([{ op: 'acceptRelaxation', key: 'min-area', value: val, label: `Lower minimum usable area to ${val} sq ft` }], 'Accept relaxation');
    } else if (r.change.startsWith('Accept the minimum field sheet cuts')) {
      toast('The current prefer-fewest-cuts policy already permits the listed field cuts. Review the indicated candidate and apply it explicitly. No rules changed.', 'info');
    } else {
      toast('This suggestion has no supported direct action. Review the requirements manually; nothing was changed.', 'info');
    }
  };
  const curParams = c ? resolvedParams(c) : null;
  return (
    <div className="dock-body shed-body">
      <div className={`shed-status ${s.status}`}>
        <div className="shed-status-head">{s.status === 'feasible' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<strong>Bounded solver: {s.status.toUpperCase()}</strong><span>{s.bounds.footprints} footprints × {s.bounds.wallHeights} wall heights × {s.bounds.roofStyles} roof styles × 2 floor systems · {s.evaluated} evaluated · {s.candidates.length} feasible · {s.rejected.length} rejected</span></div>
        <p>{s.message}</p>
        <p className="muted small">Hard rules: no sheet rips = {s.constraints.noRips ? 'ON' : 'off'}; sheet-cut policy = <b>{s.constraints.sheetCutPolicy}</b>; only-owned-tools = {s.constraints.requireOwnedTools ? 'ON' : 'off'}; area {s.constraints.minFloorAreaSqFt}–{s.constraints.maxFloorAreaSqFt} sq ft; door ≥ {s.constraints.minDoorWidthIn} in. {s.optimalityClaim}</p>
      </div>
      <div className="cand-grid">
        {s.candidates.map((cand) => {
          const isCurrent = !!(curParams && Number(curParams.width) === cand.widthIn && Number(curParams.depth) === cand.depthIn && Number(curParams.wallHeight) === cand.wallHeightIn && String(curParams.floorSystem ?? 'framed') === (cand.floorSystem ?? 'framed'));
          const badges = [s.feasibleRankings.fewestFieldCuts === cand.id && 'Fewest field cuts', cand.score.costComplete !== false && s.feasibleRankings.lowestPurchaseCost === cand.id && 'Lowest priced basket estimate', s.feasibleRankings.greatestUsableArea === cand.id && 'Greatest area'].filter(Boolean);
          return (
            <div key={cand.id} className={`cand-card ${isCurrent ? 'current' : ''}`}>
              <div className="cand-head"><span className="cand-rank">#{cand.ranked}</span><strong>{cand.label}</strong></div>
              <div className="cand-badges">{isCurrent && <span className="pill stock">on canvas</span>}{badges.map((b) => <span key={b as string} className="pill obj"><BadgeCheck size={11} /> {b}</span>)}</div>
              <div className="cand-metrics"><div><span>Field-cut sheet parts</span><b>{cand.score.fieldCuts}</b></div><div><span>Sheet rips</span><b>{cand.score.sheetRips}</b></div><div><span>{cand.score.costComplete===false?'Known subtotal':'Checkout est.'}</span><b>{money(cand.score.purchaseCost)}</b>{cand.score.costComplete===false && <small>{cand.score.unknownPriceLines ? `${cand.score.unknownPriceLines} unpriced line(s)` : 'Allocation or cost incomplete'}</small>}</div><div><span>Floor area</span><b>{cand.score.usableAreaSqFt} sq ft</b></div></div>
              <div className="cand-notes">{cand.softViolations.map((n, i) => <div key={i} className="soft">{n}</div>)}{cand.notes.slice(0, 2).map((n, i) => <div key={i}>{n}</div>)}</div>
              <button className="btn btn-primary btn-sm" disabled={isCurrent} onClick={() => runApply(cand)}>{isCurrent ? 'Current design' : 'Apply this candidate'}</button>
            </div>
          );
        })}
      </div>
      {s.relaxations.length > 0 && (
        <div className="relax-block">
          <div className="side-label in-panel"><TriangleAlert size={14} /> Quantified compromises / relaxations — nothing is applied silently</div>
          {s.relaxations.map((r) => (
            <div key={r.change} className="relax-card">
              <div><strong>{r.change}</strong><p>{r.description}</p><small>{r.quantified}</small><div className="relax-allow">Would allow: {(r.wouldAllow || []).join(', ') || '—'}</div></div>
              <button className="btn btn-ghost btn-sm" onClick={() => runRelax(r)}>Review &amp; accept…</button>
            </div>
          ))}
        </div>
      )}
      <details className="rejected-block">
        <summary>Rejected candidates and exact reasons ({s.rejected.length}) — no hard violation was silently accepted</summary>
        <div className="rejected-list">{s.rejected.map((r, i) => <div key={i}><strong>{r.label}</strong><ul>{r.reasons.map((x, j) => <li key={j}>{x}</li>)}</ul></div>)}</div>
      </details>
    </div>
  );
}

function RevisionsTab({ revisions, redo, onCreateFork, onRestore, project }: { revisions: any[]; redo: any[]; onCreateFork: (revId?: string) => void; onRestore: (revId: string) => void; project: Project }) {
  return (
    <div className="dock-body revisions-body">
      <div className="dock-toolbar"><span className="muted">Every committed edit creates an immutable revision snapshot. Undo/redo moves the stack; restore creates a new revision from old content; fork starts a new project from any revision.</span></div>
      <div className="rev-list">
        {[...revisions].reverse().map((r) => (
          <div key={r.id} className={`rev-row ${r.isCurrent ? 'current' : ''}`}>
            <div className="rev-num">r{r.revisionNumber}</div>
            <div className="rev-main"><strong>{r.label}{r.isCurrent ? ' · current' : ''}</strong><small>{new Date(r.createdAt).toLocaleString()} · {r.analysisSummary ? `${r.analysisSummary.errors} err, ${r.analysisSummary.warnings} warn, checkout $${r.analysisSummary.grandTotal.toFixed(2)}, sheet cuts ${r.analysisSummary.sheetCuts} (rips ${r.analysisSummary.sheetRips})` : 'no analysis stored'}</small><div className="chip-row">{r.summary.slice(0, 4).map((s: string, i: number) => <span key={i} className="tag subtle">{s.length > 68 ? s.slice(0, 67) + '…' : s}</span>)}</div></div>
            <div className="rev-actions">
              {!r.isCurrent && <button className="btn btn-ghost btn-sm" onClick={() => onRestore(r.id)}><RotateCcw size={13} /> Restore as new</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => onCreateFork(r.id)}><GitFork size={13} /> Fork</button>
            </div>
          </div>
        ))}
      </div>
      {redo.length > 0 && <div className="sel-note">Redo stack: {redo.map((r) => `r${r.revisionNumber} (${r.label})`).join(', ')} — use the Redo button.</div>}
      <div className="hint-line">Current project: {project.name} · rev {project.revisionNumber}. Locked projects cannot be edited, restored, forked into edits or deleted.</div>
    </div>
  );
}

function ValidationTab({ analysis, filter, setFilter, onFocusIssue, noComponents=false }: { analysis: Analysis; filter: string; setFilter: (f: string) => void; onFocusIssue?: (i: ValidationIssue) => void; noComponents?: boolean }) {
  const f = filter;
  const list = analysis.issues.filter((i) => (!noComponents || i.severity !== 'pass') && (f === 'all' ? true : f === 'issues' ? i.severity === 'error' || i.severity === 'warning' : i.severity === f));
  const btn = (key: string, label: string, n: number) => <button className={f === key ? 'on' : ''} onClick={() => setFilter(key)}>{label} <span>{n}</span></button>;
  return (
    <div className="dock-body validation-body">
      {noComponents?<div className="info-callout"><Info size={16}/><div><strong>No modeled components to review yet.</strong><p>Start with measured space and add a component. Material, structural and assembly readiness checks are not established for an empty design.</p></div></div>:<><Readiness analysis={analysis} onFocusIssue={onFocusIssue} />
      <div className="status-grid">
        {analysis.statuses.map((st) => (
          <div key={st.id} className={`status-card ${statusClass(st.state)}`} title={st.details.join('\n')}>
            <div className="status-top"><span>{st.label}</span><b>{st.state === 'na' ? 'N/A' : st.state.toUpperCase()}</b></div>
            <div className="status-sum">{st.summary}</div>
            <div className="status-det">{st.details.filter(Boolean).slice(0, 2).map((d, i) => <div key={i}>{d}</div>)}</div>
          </div>
        ))}
      </div></>}
      <div className="dock-toolbar">
        <div className="seg">{btn('issues', 'Issues', analysis.counts.errors + analysis.counts.warnings)}{btn('all', 'All', analysis.issues.length)}{btn('error', 'Errors', analysis.counts.errors)}{btn('warning', 'Warnings', analysis.counts.warnings)}{!noComponents && btn('pass', 'Passing', analysis.counts.passes)}{btn('info', 'Info', analysis.counts.infos)}</div>
        <span className="flex-spacer" /><span className="muted">BuildWorks never shows one green badge that hides unknowns. Review each independent status.</span>
      </div>
      <div className="issue-list">
        {list.map((i) => (
          <div key={i.id} className={`issue-card sev-${i.severity}`}>
            <div className="issue-icon">{sevIcon(i.severity)}</div>
            <div className="issue-main"><div className="issue-title"><strong>{i.title}</strong><span className="tag subtle">{i.category}</span><code>{i.code}</code>{onFocusIssue && i.componentId && <button className="btn btn-ghost btn-sm focus-issue-btn" onClick={() => onFocusIssue(i)}><Eye size={12} /> Focus in 3D</button>}</div><p>{i.message}</p>{i.data && Object.keys(i.data).length > 0 && <details className="issue-data"><summary>Calculation data</summary><pre>{JSON.stringify(i.data, null, 2)}</pre></details>}</div>
          </div>
        ))}
        {list.length === 0 && <div className="empty-note good">No items in this filter.</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversation panel
// ---------------------------------------------------------------------------
function ConversationPanel({ project, state, provider, onClose, onSend, onOpenSettings, sending, input, setInput, onClear }: { project: Project; state: any; provider: any; onClose: () => void; onSend: (text: string) => Promise<void>; onOpenSettings: () => void; sending: boolean; input: string; setInput: (v: string) => void; onClear: () => void }) {
  const msgs = (state.chat ?? []).filter((m: any) => m.projectId === project.id);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length, sending]);
  const suggestions = project.design.nodes.some((n) => n.type === 'shed.gable') ? [
    'Make it two feet longer, retain the no-rip rule and show only what changed.',
    'Ban every sheet cut, including door cutouts.',
    'Actually I can have the store make two straight cuts. Is that worth it?',
    'No store cuts',
  ] : project.blueprintId === 'garage.rolling-totes' ? [
    'Leave the top height alone, use the taller casters I already own, and show what stops fitting.',
    'Set height to 43',
    'Move the drawer to the other end.',
    'Put two copies into my garage, flip one, and let me change just the left one.',
  ] : ['Set top load to 400 lb', 'Add 4 in casters', 'Make it one foot wider', 'Bay layout DOCB'];
  const blockedProvider = !!provider.configurationBlocked && !!provider.enabled;
  const modeLabel = blockedProvider ? 'Provider configuration needs attention' : provider.hasKey && provider.enabled ? `Live provider: ${provider.model}` : provider.hasKey && !provider.enabled ? 'Provider configured but disabled → local parser' : 'Key-free limited local parser';
  const providerWorks = provider.hasKey && provider.enabled && !blockedProvider;
  return (
    <aside className="conversation">
      <div className="conv-head">
        <div><strong><MessageSquare size={15} /> Conversation</strong><small className={providerWorks ? 'mode-live' : 'mode-local'}>{providerWorks ? <Sparkles size={12} /> : <Info size={12} />} {modeLabel}</small></div>
        <div className="btn-row"><button className="icon-btn" title="Conversation settings" onClick={onOpenSettings}><Settings size={16} /></button><button className="icon-btn" title="Close conversation" onClick={onClose}><X size={17} /></button></div>
      </div>
      <div className="conv-note">{blockedProvider ? <><strong>Conversation is paused.</strong> {provider.note} <button className="link-btn" onClick={onOpenSettings}>Review provider settings</button>. Disable the provider explicitly to use the local parser.</> : providerWorks ? 'Live AI provider configured. Each reply is labeled “provider”. Tool calls are validated by the engine. No API key is ever sent to the browser.' : provider.hasKey && !provider.enabled ? 'An API key is present, but the provider toggle is off — using the deterministic local parser.' : 'No AI key detected. This panel uses a limited keyword parser with no network call. Nothing here is a canned model reply. Configure a DeepSeek-compatible provider for open-ended chat.'}</div>
      <div className="conv-messages">
        {msgs.length === 0 && (
          <div className="conv-welcome">
            <div className="conv-bubble assistant"><div className="bubble-meta">BuildWorks · {providerWorks ? 'provider ready' : 'local parser'}</div><p>Describe a project or revision in plain English. Start with “What if…” or “Preview…” to compare a proposed change before committing when the request is supported. Follow-ups such as “make it two feet longer, retain the no-rip rule and show only what changed” and “ban every sheet cut, including door cutouts” recompute the model, cuts, shopping list and solver.</p></div>
          </div>
        )}
        {msgs.map((m: any) => (
          <div key={m.id} className={`conv-bubble ${m.role} ${m.error ? 'error' : ''}`}>
            <div className="bubble-meta">{m.role === 'user' ? 'You' : m.mode === 'provider' ? `BuildWorks · ${m.providerLabel ?? 'live provider'}${m.error ? ' error' : ''}` : `BuildWorks · local keyword parser${m.error ? ' error' : ''}`} <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
            {m.toolTrace?.length > 0 && <div className="bubble-trace">{m.toolTrace.map((t: any, i: number) => <span key={i} className={t.ok ? 'ok' : 'bad'} title={t.summary}>{t.tool}</span>)}</div>}
            {m.role === 'assistant' ? <MarkdownLite text={m.content} /> : <p>{m.content}</p>}
          </div>
        ))}
        {sending && <div className="conv-bubble assistant pending"><Loader2 size={14} className="spin" /> Computing new revision, constraints, cuts, shopping and solver…</div>}
        <div ref={endRef} />
      </div>
      <div className="conv-suggest">{suggestions.map((s) => <button key={s} onClick={() => setInput(s)} disabled={sending}>{s}</button>)}</div>
      <div className="conv-input"><textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask for a change… (Enter to send, Shift+Enter new line)" rows={3} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (input.trim() && !sending && !blockedProvider) void onSend(input); } }} /><button className="btn btn-primary" disabled={sending || blockedProvider || !input.trim()} onClick={() => void onSend(input)}>{sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Send</button></div>
      <div className="conv-foot"><span>Project-scoped thread · {msgs.length} message(s)</span><button className="link-btn" onClick={onClear} disabled={sending}>Clear thread</button></div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Workspace pages
// ---------------------------------------------------------------------------
function PageHead({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) {
  return <div className="page-head"><div><h2>{title}</h2><p>{sub}</p></div><div className="btn-row">{actions}</div></div>;
}

function InventoryPage({ state, refresh, toast, onOpenModal }: { state: any; refresh: () => Promise<void>; toast: (m: string, k?: string) => void; onOpenModal: (m: ModalState) => void }) {
  const inv: InventoryItem[] = state.inventory;
  const sheets = inv.filter((i) => i.kind === 'sheet') as any[];
  const linear = inv.filter((i) => i.kind === 'linear') as any[];
  const items = inv.filter((i) => i.kind === 'item') as any[];
  const save = async (next: InventoryItem[], msg: string) => { try { await api('/api/inventory', { method: 'PUT', body: { inventory: next } }); await refresh(); toast(msg, 'ok'); } catch (e) { toast((e as Error).message, 'err'); } };
  const updQty = (id: string, qty: number) => save(inv.map((i) => i.id === id ? { ...i, qty: Math.max(0, qty) } : i), 'Inventory quantity updated');
  const totalVal = inv.reduce((s, i: any) => s + (i.qty || 0) * (i.unitCost || 0), 0);
  return (
    <div className="page">
      <PageHead title="Shop inventory" sub={`What you already own. Stock is allocated automatically before anything is purchased. Replacement value ${money(totalVal)}.`} actions={<><button className="btn btn-ghost" onClick={() => window.open('/api/state', '_blank')} style={{ display: 'none' }}>hidden</button><button className="btn btn-primary" onClick={() => onOpenModal({ type: 'add-inventory' })}><Plus size={15} /> Add stock from catalog</button></>} />
      <div className="info-callout"><Info size={15} /><div>Each project independently computes against this shared inventory. Stock is only deducted when you press <b>Apply usage to inventory</b> in a project's Purchases tab. Actual sheet dimensions are editable so undersized panels (e.g. OSB 47-7/8 × 95-7/8 in) are modeled correctly.</div></div>
      <Section title={`Sheet goods (${sheets.length} lines · ${sheets.reduce((s, i) => s + i.qty, 0)} sheets)`} icon={<Layers size={15} />}>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Name / material</th><th>Thickness (actual)</th><th>Actual W × L (in)</th><th>Nominal</th><th>Qty</th><th>Unit value</th><th>Location</th><th></th></tr></thead><tbody>
          {sheets.map((i) => <tr key={i.id}><td><strong>{i.name}</strong><small className="cell-note">{i.itemKey}{i.notes ? ' · ' + i.notes : ''}</small></td><td>{i.material} {formatInchesSmart(i.thickness, 8)}</td><td>{i.actualWidth} × {i.actualLength}</td><td>{i.nominalWidth} × {i.nominalLength}</td><td><QtyInline value={i.qty} onChange={(v) => updQty(i.id, v)} /></td><td>{money(i.unitCost)}</td><td>{i.location ?? '—'}</td><td><button className="icon-btn" title="Remove line" onClick={() => save(inv.filter((x) => x.id !== i.id), 'Removed inventory line')}><Trash2 size={15} /></button></td></tr>)}
          {sheets.length === 0 && <tr><td colSpan={8} className="empty-cell">No sheet goods in inventory.</td></tr>}
        </tbody></table></div>
      </Section>
      <Section title={`Dimensional lumber (${linear.length} lines · ${linear.reduce((s, i) => s + i.qty, 0)} boards)`} icon={<Ruler size={15} />}>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Material / nominal</th><th>Actual section (in)</th><th>Length (in)</th><th>Qty</th><th>Unit value</th><th>Location</th><th></th></tr></thead><tbody>
          {linear.map((i) => <tr key={i.id}><td><strong>{i.name}</strong><small className="cell-note">{i.itemKey}</small></td><td>{i.material} {i.nominal}</td><td>{i.thickness} × {i.width}</td><td>{i.length} ({r2(i.length / 12)} ft)</td><td><QtyInline value={i.qty} onChange={(v) => updQty(i.id, v)} /></td><td>{money(i.unitCost)}</td><td>{i.location ?? '—'}</td><td><button className="icon-btn" title="Remove line" onClick={() => save(inv.filter((x) => x.id !== i.id), 'Removed inventory line')}><Trash2 size={15} /></button></td></tr>)}
          {linear.length === 0 && <tr><td colSpan={8} className="empty-cell">No dimensional lumber in inventory.</td></tr>}
        </tbody></table></div>
      </Section>
      <Section title={`Hardware, supplies & consumables (${items.length} lines)`} icon={<Package size={15} />}>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Item key</th><th>Qty</th><th>Unit</th><th>Unit value</th><th>Location</th><th></th></tr></thead><tbody>
          {items.map((i) => <tr key={i.id}><td><strong>{i.name}</strong></td><td><code>{i.itemKey}</code></td><td><QtyInline value={i.qty} onChange={(v) => updQty(i.id, v)} step={1} /></td><td>{i.unit}</td><td>{money(i.unitCost)}</td><td>{i.location ?? '—'}</td><td><button className="icon-btn" title="Remove line" onClick={() => save(inv.filter((x) => x.id !== i.id), 'Removed inventory line')}><Trash2 size={15} /></button></td></tr>)}
          {items.length === 0 && <tr><td colSpan={7} className="empty-cell">No hardware or supplies in inventory.</td></tr>}
        </tbody></table></div>
      </Section>
    </div>
  );
}

function QtyInline({ value, onChange, step = 1 }: { value: number; onChange: (v: number) => void; step?: number }) {
  const [t, setT] = useState(String(value));
  useEffect(() => setT(String(value)), [value]);
  return <input className="qty-input" type="number" min={0} step={step} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = Number(t); if (Number.isFinite(n) && n !== value) onChange(n); else setT(String(value)); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

function CatalogPage({ state, refresh, toast, onOpenModal }: { state: any; refresh: () => Promise<void>; toast: (m: string, k?: string) => void; onOpenModal: (m: ModalState) => void }) {
  const [q, setQ] = useState(''); const [kind, setKind] = useState('all');
  const all: PurchaseCatalogItem[] = state.catalog;
  const list = all.filter((c) => (kind === 'all' || c.kind === kind) && (!q.trim() || `${c.name} ${c.itemKey} ${c.material ?? ''} ${c.nominal ?? ''} ${c.productNumber ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const del = async (key: string) => { if (!window.confirm(`Delete catalog item "${key}"? Components requesting it would show missing-catalog errors until restored or substituted.`)) return; try { await api(`/api/catalog/${encodeURIComponent(key)}`, { method: 'DELETE' }); await refresh(); toast('Catalog item deleted', 'ok'); } catch (e) { toast((e as Error).message, 'err'); } };
  return (
    <div className="page">
      <PageHead title="Purchase catalog" sub="Editable local catalog. Sample estimates, verified product identities and manual entries are labeled separately. No live retailer availability is claimed." actions={<><button className="btn btn-ghost" onClick={() => onOpenModal({ type: 'edit-catalog' })}><Plus size={15} /> Add custom item</button></>} />
      <div className="dock-toolbar sticky-tools"><div className="search-box"><Search size={15} /><input placeholder="Search name, item key, material, nominal or product #…" value={q} onChange={(e) => setQ(e.target.value)} /></div><div className="seg">{['all', 'sheet', 'linear', 'item'].map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'item' ? 'Hardware / items' : k}</button>)}</div><span className="muted">{list.length} of {all.length} items</span></div>
      <div className="info-callout"><Info size={15} /><div><b>Verified vs estimated:</b> rows marked <em>verified</em> have a verified price/date; <em>verified identity</em> means the product URL/dimensions were checked but price/stock were not captured; <em>estimate</em> is a sample planning price. Stale prices should be confirmed at your store. To import a spreadsheet, export any CSV, edit rows in Excel, and use the <b>Import CSV</b> control below (columns: itemKey, name, kind, department, supplier, price, unit, packQty, sourceUrl, productNumber, availability, notes).</div></div>
      <div className="table-wrap catalog-table"><table className="data-table"><thead><tr><th>Item</th><th>Kind</th><th>Dimensions / pack</th><th>Supplier / product</th><th>Price</th><th>Confidence / freshness</th><th>Availability</th><th>Actions</th></tr></thead><tbody>
        {list.map((c) => (
          <tr key={c.itemKey}>
            <td><strong>{c.name}</strong><small className="cell-note"><code>{c.itemKey}</code>{c.source === 'sample' ? ' · sample' : c.source === 'imported' ? ' · imported' : ' · edited/manual'}</small></td>
            <td>{c.kind}{c.material ? ` · ${c.material}` : ''}{c.nominal ? ` ${c.nominal}` : ''}</td>
            <td>{c.kind === 'sheet' ? `${c.actualWidth ?? c.width ?? 48} × ${c.actualLength ?? c.length ?? 96} in actual (nominal ${c.nominalWidth ?? 48} × ${c.nominalLength ?? 96})` : c.kind === 'linear' ? `${c.width ?? ''} × ${c.thickness ?? ''} × ${c.length ?? ''} in · pack ${c.packQty}` : `unit: ${c.unit} · pack ${c.packQty}${c.capacityLb ? ` · cap ${c.capacityLb} lb` : ''}`}</td>
            <td>{c.supplier}{c.productNumber ? <small className="cell-note">#{c.productNumber}</small> : <small className="cell-note warn-text">product # missing</small>}{c.sourceUrl && <a className="ext-link" href={c.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={12} /> link</a>}</td>
            <td>{c.price === null ? <span className="pill err">unknown</span> : money(c.price)}</td>
            <td><span className={`pill ${c.priceConfidence === 'verified' ? 'stock' : c.priceConfidence === 'estimate' ? 'est' : 'err'}`}>{c.priceConfidence}</span><small className="cell-note">{c.priceVerifiedAt ? `verified ${c.priceVerifiedAt}` : 'not verified live'}</small></td>
            <td><span className={`pill ${c.availability === 'in-stock' ? 'stock' : c.availability === 'unavailable' ? 'err' : 'warn'}`}>{c.availability}</span>{c.availabilityCheckedAt && <small className="cell-note">{c.availabilityCheckedAt}</small>}</td>
            <td><div className="btn-row"><button className="icon-btn" title="Edit catalog item" onClick={() => onOpenModal({ type: 'edit-catalog', item: c })}><Pencil size={15} /></button><button className="icon-btn" title="Delete catalog item" onClick={() => del(c.itemKey)}><Trash2 size={15} /></button></div></td>
          </tr>
        ))}
      </tbody></table></div>
      <CsvImport onImport={async (items) => { try { const res = await api('/api/catalog/import', { body: { items } }); await refresh(); toast(`Imported/updated ${res.imported} catalog row(s)`, 'ok'); } catch (e) { toast((e as Error).message, 'err'); } }} />
      <div className="hint-line">Product links are opened in a new tab. Treat retailer pages as untrusted data; never paste credentials or payment details into catalog notes. Edit prices, links, pack sizes, capacity and actual dimensions here — all projects recompute against the updated catalog.</div>
    </div>
  );
}

function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; }
    else if (ch !== '\r') cur += ch;
  }
  row.push(cur); if (row.some((x) => x.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

function CsvImport({ onImport }: { onImport: (items: any[]) => Promise<void> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const handle = async (file: File) => {
    const text = await file.text();
    const rows = parseCsv(text);
    const items = rows.filter((r) => r.itemKey).map((r) => {
      const kind = (['sheet', 'linear', 'item'].includes(r.kind) ? r.kind : 'item') as PurchaseCatalogItem['kind'];
      const numOrNull = (v: string) => v === '' || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null;
      const base: any = { itemKey: r.itemKey, kind, name: r.name || r.itemKey, department: r.department || 'Other', supplier: r.supplier || 'Imported', price: numOrNull(r.price), unit: r.unit || (kind === 'sheet' ? 'sheet' : kind === 'linear' ? 'board' : 'each'), packQty: Math.max(1, numOrNull(r.packQty) ?? 1), sourceUrl: r.sourceUrl || undefined, productNumber: r.productNumber || undefined, availability: (r.availability as any) || 'unknown', notes: r.notes || 'Imported from CSV — confirm details', material: r.material || undefined, thickness: numOrNull(r.thickness) ?? undefined, nominal: r.nominal || undefined, actualWidth: numOrNull(r.actualWidth) ?? undefined, actualLength: numOrNull(r.actualLength) ?? undefined, width: numOrNull(r.width) ?? undefined, length: numOrNull(r.length) ?? undefined, priceConfidence: r.priceConfidence || (numOrNull(r.price) === null ? 'unknown' : 'estimate'), source: 'imported' };
      if (kind === 'linear' && base.width === undefined) { base.thickness = base.thickness ?? 1.5; base.width = base.width ?? 3.5; base.length = base.length ?? 96; }
      if (kind === 'sheet' && base.actualWidth === undefined) { base.actualWidth = base.actualWidth ?? 48; base.actualLength = base.actualLength ?? 96; base.width = base.width ?? 48; base.length = base.length ?? 96; base.thickness = base.thickness ?? 0.75; }
      return base;
    });
    if (!items.length) return;
    await onImport(items);
  };
  return <div className="csv-import"><Upload size={14} /><span>Spreadsheet import (CSV):</span><input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void handle(f); e.target.value = ''; }} /><button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>Choose CSV file…</button><span className="muted">Rows with itemKey are upserted into the catalog.</span></div>;
}

function LibraryPage({ state, activeProject, insertLibrary, refresh, toast, onOpenSave }: { state: any; activeProject?: Project; insertLibrary: (lib: LibraryItem) => Promise<void>; refresh: () => Promise<void>; toast: (m: string, k?: string) => void; onOpenSave: () => void }) {
  const library: LibraryItem[] = state.library;
  const del = async (l: LibraryItem) => { if (!window.confirm(`Delete reusable assembly "${l.name}" from the library? Existing inserted snapshots in projects are not affected.`)) return; try { await api(`/api/library/${l.id}`, { method: 'DELETE' }); await refresh(); toast('Reusable assembly deleted', 'ok'); } catch (e) { toast((e as Error).message, 'err'); } };
  return (
    <div className="page">
      <PageHead title="Reusable assemblies" sub="Save a designed workbench, cabinet, shelving unit, enclosure, table or group of modules, then insert it into any garage, shed, residential or custom project. Snapshots are self-contained." actions={activeProject ? <button className="btn btn-primary" onClick={onOpenSave}><Save size={15} /> Save module from current project</button> : undefined} />
      <div className="info-callout"><Info size={15} /><div>How reuse works: in a project's <b>Design</b> tab, select a module and click <b>Save to library</b>. Then use <b>Insert assembly</b> on any other project. The assembly carries its own modules, cut parts, steps, moving envelopes and loads; the target project re-runs collision, clearance, structural checks, stock allocation and shopping with everything combined.</div></div>
      {library.length === 0 && <div className="empty-note big">No reusable assemblies yet. Open the Modular Workbench project, select a module, and click <b>Save to library</b>; then open a garage, shed or residential project and insert it. Try the workflow in the acceptance suite: workbench → garage, and workbench → shed.</div>}
      <div className="lib-grid">
        {library.map((l) => (
          <div key={l.id} className="lib-card">
            <div className="lib-card-head"><CatalogAvatar icon={getCategory(l.category)?.icon ?? 'library'} size={38} /><div><strong>{l.name}</strong><small>{l.dims.width.toFixed(1)} W × {l.dims.depth.toFixed(1)} D × {l.dims.height.toFixed(1)} H in · {l.weightLb.toFixed(1)} lb · {l.nodes.length} module(s)</small></div></div>
            <p>{l.description}</p>
            <div className="chip-row"><span className="tag subtle">{categoryName(l.category)}</span>{l.tags.slice(0, 4).map((t) => <span key={t} className="tag subtle">#{t}</span>)}</div>
            <div className="lib-source">Source: {l.sourceProjectName ?? '—'} · saved {new Date(l.createdAt).toLocaleString()}</div>
            <div className="lib-modules">{l.nodes.map((n) => <div key={n.id}><span>{n.kind === 'assembly' ? '↳ ' : '• '}{n.name}</span><small>{n.kind === 'component' ? n.type : 'nested assembly'}</small></div>)}</div>
            <div className="btn-row"><button className="btn btn-primary btn-sm" onClick={() => void insertLibrary(l)} disabled={!activeProject}><Plus size={14} /> Insert into current design</button><button className="btn btn-ghost btn-sm danger" onClick={() => void del(l)}><Trash2 size={14} /> Delete</button></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ExportsPage({ state, activeProject, onCreateExport, exporting, onOpenFolder, toast }: { state: any; activeProject?: Project; onCreateExport: () => Promise<void>; exporting: boolean; onOpenFolder: (folder: string) => Promise<void>; toast: (m: string, k?: string) => void }) {
  const [exportsList, setExportsList] = useState<any[]>([]);
  const load = useCallback(async () => { try { const r = await api('/api/exports'); setExportsList(r.exports); } catch (e) { toast((e as Error).message, 'err'); } }, [toast]);
  useEffect(() => { void load(); }, [load, exporting]);
  return (
    <div className="page">
      <PageHead title="Exports & reports" sub="Every export is revision-stamped and generated from one consistent analysis: reports, shopping checklist, cut list, cut maps, drawings, OBJ and editable JSON, bundled in a folder + ZIP." actions={activeProject ? <button className="btn btn-primary" onClick={() => void onCreateExport()} disabled={exporting}>{exporting ? <Loader2 size={15} className="spin" /> : <FolderOutput size={15} />} Export current project bundle</button> : undefined} />
      {activeProject && (
        <div className="export-current">
          <div><strong>Current project: {activeProject.name} · revision {activeProject.revisionNumber}</strong><small>Quick single-file links (open in a new tab or print):</small></div>
          <div className="btn-row">
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/report.md`} target="_blank" rel="noreferrer"><FileText size={14} /> Report (Markdown)</a>
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/checklist.md`} target="_blank" rel="noreferrer"><ListChecks size={14} /> Shopping checklist</a>
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/cutlist.csv`}><Download size={14} /> Cut list CSV</a>
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/shopping.csv`}><Download size={14} /> Shopping CSV</a>
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/cutmap.csv`}><Download size={14} /> Cut map CSV</a>
            <a className="btn btn-ghost btn-sm" href={`/api/projects/${activeProject.id}/drawings`} target="_blank" rel="noreferrer"><Eye size={14} /> Drawings &amp; elevations</a>
            <a className="btn btn-primary btn-sm" href={`/api/projects/${activeProject.id}/print`} target="_blank" rel="noreferrer"><Printer size={14} /> Print / Save PDF</a>
          </div>
        </div>
      )}
      <div className="side-label in-panel">Export bundles ({exportsList.length})</div>
      {exportsList.length === 0 && <div className="empty-note big">No bundles exported yet. Click <b>Export current project bundle</b> to create a revision-stamped folder containing project.json, report.md, shopping-checklist.md, cutlist.csv, shopping.csv, cut-map.csv, drawings.html, print.html, SVGs, model.obj and a ZIP archive.</div>}
      <div className="export-list">
        {exportsList.map((ex) => (
          <div key={ex.folder} className="export-row">
            <div className="export-main"><FolderOutput size={18} /><div><strong>{ex.folder}</strong><small>{new Date(ex.createdAt).toLocaleString()} · {ex.files.length} files · ZIP {ex.zipBytes ? `${(ex.zipBytes / 1024).toFixed(1)} KB` : 'not built'}</small><div className="chip-row">{ex.files.map((f: string) => <span key={f} className="tag subtle">{f}</span>)}</div></div></div>
            <div className="btn-row">
              <button className="btn btn-ghost btn-sm" onClick={() => void onOpenFolder(ex.folder)}><FolderOpen size={14} /> Open folder</button>
              {ex.zip && <a className="btn btn-primary btn-sm" href={`/api/exports/${encodeURIComponent(ex.zip)}`}><Download size={14} /> ZIP</a>}
              <a className="btn btn-ghost btn-sm" href={`/api/exports/${encodeURIComponent(ex.zip || '')}`} style={{ display: 'none' }}>hidden</a>
            </div>
          </div>
        ))}
      </div>
      <div className="info-callout"><Info size={15} /><div>Exports are DRAFT planning documents unless a qualified reviewer signs off. Each bundle includes assumptions, unresolved items, validation findings, source links and the same revision number across 3D, drawings, cut list and shopping list. Re-export after any change; older exports keep their revision stamp so stale outputs are obvious.</div></div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modals content
// ---------------------------------------------------------------------------
function NewDesignModal({ onClose, onCreate }: { onClose: () => void; onCreate: (bp: BlueprintDefinition | null, name?: string) => Promise<void> }) {
  const [cat, setCat] = useState<string>('featured');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState<string | null>(null);
  const featured = BLUEPRINTS.filter((b) => b.featured);
  const category = getCategory(cat);
  const list = cat === 'featured' ? featured : BLUEPRINTS.filter((b) => category?.blueprintIds.includes(b.id) || b.category === cat);
  const unique = Array.from(new Map(list.map((b) => [b.id, b])).values());
  const [createError, setCreateError] = useState('');
  const go = async (bp: BlueprintDefinition | null) => { setCreating(bp?.id ?? 'empty'); setCreateError(''); try { await onCreate(bp, name.trim() || undefined); onClose(); } catch(e) { setCreateError((e as Error).message); } finally { setCreating(null); } };
  return (
    <Modal title="Start a new design" onClose={onClose} wide>
      <div className="new-top"><label className="field"><span>Project name (optional — defaults to the blueprint name)</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Garage workbench wall" /></label></div>
      <div className="new-guide-start"><MapPin size={25}/><div><strong>Have your own idea?</strong><p>Start with a blank space, set measurements, then add components or saved assemblies. No example geometry is added.</p></div><button className="btn btn-ghost" disabled={!!creating} onClick={()=>void go(null)}>{creating === 'empty' ? 'Creating…' : 'Start blank'} <ArrowRight size={14}/></button></div>
      {createError && <div className="field-error" role="alert">{createError}</div>}
      <div className="cat-tabs">
        <button className={cat === 'featured' ? 'on' : ''} onClick={() => setCat('featured')}><Sparkles size={15} /> Popular starting points</button>
        {CATEGORIES.map((c) => <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}><BpIcon icon={c.icon} size={15} /> {c.name}</button>)}
      </div>
      <p className="cat-blurb">{cat === 'featured' ? 'Choose a design close to what you want. Change its dimensions, add features and check clearances before making a shopping draft.' : category?.blurb}</p>
      <div className="bp-grid">
        {unique.map((bp) => (
          <div key={bp.id} className="bp-card">
            <div className="bp-card-head"><CatalogAvatar icon={bp.icon} size={40} /><div><strong>{bp.name}</strong><small>{bp.tagline}</small></div></div>
            <p>{bp.description}</p>
            <div className="bp-foot"><span className="tag subtle">{categoryName(bp.category)}</span><button className="btn btn-primary btn-sm" onClick={() => void go(bp)} disabled={!!creating}>{creating === bp.id ? <Loader2 size={14} className="spin" /> : <ArrowRight size={14} />} Create design</button></div>
          </div>
        ))}
      </div>
      <div className="hint-line">These are editable starting points, not approved construction plans. The guided workflow opens first; you can reach all the usual Design and inspection tools at any time.</div>
    </Modal>
  );
}

function ProviderModal({ provider, onClose, refresh, toast }: { provider: any; onClose: () => void; refresh: () => Promise<void>; toast: (m: string, k?: string) => void }) {
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl); const [model, setModel] = useState(provider.model); const [maxTokens, setMaxTokens] = useState(provider.maxOutputTokens); const [temp, setTemp] = useState(provider.temperature); const [enabled, setEnabled] = useState(provider.enabled); const [prov, setProv] = useState(provider.provider); const [testing, setTesting] = useState(false); const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [apiKey, setApiKey] = useState(''); const [credBusy, setCredBusy] = useState(false);
  const persistSettings = async () => {
    await api('/api/provider', { method: 'PUT', body: { baseUrl, model, maxOutputTokens: Number(maxTokens), temperature: Number(temp), enabled, provider: prov } });
  };
  const persistKey = async () => {
    const key = apiKey.trim();
    if (!key) return;
    // The backend binds a stored key to the selected provider origin. Save that
    // origin first so a key cannot be written while the prior provider is active.
    const response = await api('/api/provider/credential', { method: 'PUT', body: { apiKey: key, baseUrl } });
    setApiKey('');
    toast(response.message || 'API key stored backend-only.', 'ok');
  };
  const saveKey = async () => { if (!apiKey.trim()) return; setCredBusy(true); try { await persistSettings(); await persistKey(); await refresh(); } catch (e) { toast((e as Error).message, 'err'); } finally { setCredBusy(false); } };
  const removeKey = async () => { setCredBusy(true); try { await api('/api/provider/credential', { method: 'DELETE' }); await refresh(); toast('Stored provider credential removed from the backend.', 'ok'); } catch (e) { toast((e as Error).message, 'err'); } finally { setCredBusy(false); } };
  const save = async () => { setCredBusy(true); try { await persistSettings(); await persistKey(); await refresh(); toast('Provider settings saved', 'ok'); } catch (e) { toast((e as Error).message, 'err'); } finally { setCredBusy(false); } };
  const test = async () => { setTesting(true); setCredBusy(true); setTestResult(null); try { await persistSettings(); await persistKey(); await refresh(); const r = await api('/api/provider/test', { method: 'POST', body: {} }); setTestResult(r); } catch (e) { setTestResult({ ok: false, message: (e as Error).message }); } finally { setTesting(false); setCredBusy(false); } };
  return (
    <Modal title="Conversation & model provider settings" onClose={onClose}>
      <div className={`provider-status ${provider.hasKey ? 'ok' : 'missing'}`}>{provider.hasKey ? <CheckCircle2 size={16} /> : <Info size={16} />}<div><strong>{provider.hasKey ? 'API key detected' : 'No API key detected'}</strong><p>{provider.note}</p></div></div>
      <div className="info-callout"><ShieldAlert size={15} /><div>The key is resolved on the server from <code>DEEPSEEK_API_KEY</code> / <code>BUILDWORKS_API_KEY</code> / <code>OPENAI_API_KEY</code> first, then from a backend-only Windows DPAPI credential file in the ignored runtime data folder (<code>data/provider-credential.dpapi</code>, current Windows user). The value is never returned to the browser, stored in project data/browser storage or logged. A chat subscription is not an API key. No key configured? The key-free local parser remains available and clearly labelled.</div></div>
      <div className="field provider-key-field"><span>Enter provider API key (backend-only storage)</span><div className="btn-row"><input type="password" autoComplete="off" spellCheck={false} placeholder={provider.hasKey ? 'Key present — enter a new key to replace' : 'Paste API key (never shown again)'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} data-provider-key-input="1" /><button className="btn btn-ghost btn-sm" onClick={() => void saveKey()} disabled={credBusy || !apiKey.trim()}>{credBusy ? <Loader2 size={14} className="spin" /> : <ShieldAlert size={14} />} Save key on backend</button>{provider.keySource && /DPAPI|stored/i.test(provider.keySource) ? <button className="btn btn-ghost btn-sm" onClick={() => void removeKey()} disabled={credBusy}>Remove stored key</button> : null}</div><small className="muted">The key travels once over loopback HTTPS-less local connection to the local backend process, is encrypted with Windows DPAPI for this user, and is never echoed. Environment keys take precedence.</small></div>
      <div className="grid-2">
        <SelectField label="Provider interface" value={prov} options={[{ value: 'deepseek', label: 'DeepSeek (OpenAI-compatible API)' }, { value: 'openai-compatible', label: 'Other OpenAI-compatible endpoint' }]} onChange={setProv} />
        <TextField label="Base URL" value={baseUrl} onCommit={setBaseUrl} help="DeepSeek official: https://api.deepseek.com" />
        <TextField label="Model" value={model} onCommit={setModel} help="e.g. deepseek-chat (confirm current model names in provider docs)" />
        <NumberField label="Max output tokens per reply" value={Number(maxTokens)} min={64} max={8000} onCommit={(v) => setMaxTokens(v)} help="Cost/runaway control" />
        <NumberField label="Temperature" value={Number(temp)} min={0} max={1.5} step={0.1} onCommit={(v) => setTemp(v)} />
        <div className="field"><span>Use live provider when key exists</span><Toggle label={enabled ? 'Provider enabled' : 'Disabled — always use local parser'} checked={enabled} onChange={setEnabled} /></div>
      </div>
      <div className="btn-row"><button className="btn btn-primary" onClick={() => void save()} disabled={credBusy || testing}>Save settings</button><button className="btn btn-ghost" onClick={() => void test()} disabled={testing || credBusy}>{testing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Test connection</button></div>
      {testResult && <div className={`test-result ${testResult.ok ? 'ok' : 'err'}`}>{testResult.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}<div>{testResult.message}</div></div>}
      <div className="hint-line">Without a key, the local keyword parser handles: shed prompt, resizing, no-rip/sheet-cut rules, loads, widths/depths/heights, casters, bay layout, budget, undo/redo. It labels itself honestly and makes no changes when it does not understand.</div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// App root
// ---------------------------------------------------------------------------
export default function App() {
  const [state, setState] = useState<any>(null);
  const [provider, setProvider] = useState<any>(null);
  const [activeId, setActiveIdState] = useState<string | undefined>(undefined);
  const activeIdRef = useRef<string | undefined>(undefined);
  const setActiveId = useCallback((id: string | undefined) => { activeIdRef.current=id; setActiveIdState(id); }, []);
  const mutationRef=useRef(false);
  const [mutationPending,setMutationPending] = useState(false);
  const beginMutation=()=>{ if(mutationRef.current) return false; mutationRef.current=true;setMutationPending(true);return true; };
  const endMutation=()=>{mutationRef.current=false;setMutationPending(false);};
  const [view, setView] = useState<View>('project');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [computing, setComputing] = useState(false);
  const [analysisError,setAnalysisError]=useState<string | null>(null);
  const [analysisRetry,setAnalysisRetry]=useState(0);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('design');
  const [resultsTab, setResultsTab] = useState<ResultsTab>(() => { try { return new URLSearchParams(window.location.search).get('mode') === 'roof' ? 'roof' : 'validation'; } catch { return 'validation'; } });
  const [roofHiddenIds, setRoofHiddenIds] = useState<string[]>([]);
  const [roofViewPreset, setRoofViewPreset] = useState<RoofViewPreset>('complete');
  const pitchSeqRef = useRef(0);
  const previewSeqRef = useRef(0);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [selectedSolidId, setSelectedSolidId] = useState<string | null>(null);
  const [showConversation, setShowConversation] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatRequestRef=useRef<{projectId:string;message:string;requestId:string}|null>(null);
  const [showClearances, setShowClearances] = useState(true);
  const [xray, setXray] = useState(false);
  const [isolate, setIsolate] = useState(false);
  const [clipY, setClipY] = useState(9999);
  const [clipX, setClipX] = useState(9999);
  const [stageMode, setStageMode] = useState<'3d' | 'plan' | 'floor' | 'detail'>('3d');
  const [layerState, setLayerState] = useState<LayerViewState>(EMPTY_LAYER_STATE);
  const [layerGroupBy, setLayerGroupBy] = useState<LayerGroupBy>('system');
  const [zoomRequest, setZoomRequest] = useState<{ center: [number, number, number]; span: number; nonce: number } | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 820);
  const guidedNewProject = useRef<string | null>(null);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [compactPane,setCompactPane]=useState<'guide'|'canvas'|'results'>('canvas');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [projectActionsOpen,setProjectActionsOpen]=useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [toastState, setToastState] = useState<{ id: number; msg: string; kind: string } | null>(null);
  const [validationFilter, setValidationFilter] = useState('issues');
  const [revisions, setRevisions] = useState<any[]>([]);
  const [redoStack, setRedoStack] = useState<any[]>([]);
  const [exporting, setExporting] = useState(false);
  const [applyingInventory, setApplyingInventory] = useState(false);
  const [preview, setPreview] = useState<{ token: string; project: Project; analysis: Analysis; label: string; baseRevision: number; changes: string[]; diff: any } | null>(null);
  const [explode, setExplode] = useState(0);
  const [mechanismPose, setMechanismPose] = useState<{ motionId: string; t: number; otherMotionId?: string; otherT?: number } | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);

  const toast = useCallback((msg: string, kind = 'info') => {
    setToastState({ id: Date.now(), msg, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), kind === 'err' ? 8000 : 5200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await api('/api/state');
      setProvider(s.provider);
      setState(s);
      if (!activeIdRef.current || !s.projects.some((p: Project) => p.id === activeIdRef.current)) setActiveId(s.activeProjectId ?? s.projects[0]?.id);
      setBootError(null);
    } catch (e) {
      setBootError((e as Error).message);
    }
  }, [setActiveId]);

  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const project: Project | undefined = state?.projects.find((p: Project) => p.id === activeId);
  const currentBinding = useMemo(() => project && state ? analysisInputFingerprint(project, state.inventory, state.catalog) : null, [project, state?.inventory, state?.catalog]);
  const freshAnalysis = analysis && project && analysis.projectId === project.id && analysis.revisionNumber === project.revisionNumber && analysis.inputFingerprint === currentBinding ? analysis : null;
  const viewProject: Project | undefined = preview?.project ?? project;
  const viewAnalysis: Analysis | null = preview?.analysis ?? freshAnalysis;
  const layerModel = useMemo(() => viewProject && viewAnalysis ? buildLayerModel(viewProject, viewAnalysis, layerGroupBy) : null, [viewProject, viewAnalysis, layerGroupBy]);
  const layerRender = useMemo(() => layerModel ? buildLayerRenderState(layerModel, layerState) : { hiddenSolidIds: [], hiddenExistingIds: [], opacityBySolid: {}, hiddenCount: 0 }, [layerModel, layerState]);
  const unitSolidIds = useMemo(() => {
    if (!viewAnalysis || selection?.kind !== 'unit') return [] as string[];
    const maps = buildPartUnitMappings(viewAnalysis);
    const ids = selection.unitIds?.length ? selection.unitIds : [selection.id];
    return Array.from(new Set(ids.flatMap((uid) => solidsForUnit(maps, uid).solidIds)));
  }, [viewAnalysis, selection]);
  const bomSelectedPartIds = useMemo(() => {
    if (!viewAnalysis || !selection) return [] as string[];
    if (selection.kind === 'part') return [selection.id];
    if (selection.kind === 'solid') return viewAnalysis.scene.solids.find((x) => x.id === selection.id)?.partIds ?? [];
    if (selection.kind === 'unit') { const ids = selection.unitIds?.length ? selection.unitIds : [selection.id]; return Array.from(new Set(ids.map((u) => partIdFromUnit(u)))); }
    return [] as string[];
  }, [viewAnalysis, selection]);
  const selectedLayerSolidIds = useMemo(() => selection?.kind === 'unit' ? unitSolidIds : selection?.kind === 'solid' && selectedSolidId ? [selectedSolidId] : [], [selection, unitSolidIds, selectedSolidId]);
  const planRevealIds = useMemo(() => Array.from(new Set([...(unitSolidIds ?? []), ...(selectedSolidId ? [selectedSolidId] : [])])), [unitSolidIds, selectedSolidId]);

  // The backend owns canonical analysis. Do not re-run expensive layout,
  // packing or candidate searches synchronously on the browser rendering thread.
  useEffect(() => {
    setAnalysisError(null);
    if (!project || !currentBinding || freshAnalysis) {setComputing(false);return;}
    let cancelled=false;
    setComputing(true);
    void api(`/api/projects/${project.id}/analysis`).then((next: Analysis) => {
      if (cancelled) return;
      if (next.projectId !== project.id || next.revisionNumber !== project.revisionNumber || next.inputFingerprint !== currentBinding) {
        setAnalysisError('Workspace changed before its analysis returned. Refresh the workspace and retry.');
        return;
      }
      setAnalysis(next);
    }).catch((e) => {if(!cancelled) setAnalysisError((e as Error).message);})
      .finally(()=>{if(!cancelled)setComputing(false);});
    return ()=>{cancelled=true;};
  }, [project?.id, project?.revisionNumber, currentBinding, !!freshAnalysis, analysisRetry]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset project-scoped UI on project switch; restore saved viewing state for that project.
  useEffect(() => {
    if (!project) return;
    setSelectedNodeId(project.design.nodes[0]?.id ?? null);
    setSelectedObjectId(project.existingObjects[0]?.id ?? null);
    setSelection(null); setSelectedSolidId(null);
    const isGuidedNew = guidedNewProject.current === project.id;
    setInspectorTab(isGuidedNew ? 'guide' : 'design'); setCompactPane(isGuidedNew?'guide':'canvas'); setResultsTab('validation'); setValidationFilter('issues');
    if (isGuidedNew) guidedNewProject.current = null;
    setShowConversation(false); setChatInput(''); chatRequestRef.current=null;
    setClipY(project.space.height + 1); setClipX(project.space.width + 1);
    ++previewSeqRef.current; ++pitchSeqRef.current;
    setPreview(null); setExplode(0); setMechanismPose(null);
    setRoofHiddenIds([]); setRoofViewPreset('complete');
    // Round 3: restore visual-only layer state and group-by for this project; default analytical
    // buildup details and the seeded workshop envelope example to their meaningful stage.
    const savedLayers = uiGet<LayerViewState>(`bw-layers-${project.id}`, EMPTY_LAYER_STATE);
    setLayerState({ hidden: savedLayers.hidden ?? [], opacity: savedLayers.opacity ?? {}, locked: savedLayers.locked ?? [], isolate: null });
    setLayerGroupBy(uiGet<LayerGroupBy>(`bw-layergroup-${project.id}`, 'system'));
    setLayersOpen(false); setZoomRequest(null);
    const savedStage = uiGet<string>(`bw-stagemode-${project.id}`, '');
    const defaultFloor = project.envelope?.use === 'intermittent-workshop' && !savedStage;
    if (['3d', 'plan', 'floor', 'detail'].includes(savedStage)) setStageMode(savedStage as any);
    else if (project.buildUp?.enabled) setStageMode('detail');
    else if (project.envelope?.use === 'intermittent-workshop') setStageMode('floor');
    else setStageMode('3d');
    // Spacious primary canvas for the one-picture floor overview: hide the inspector by default there
    // (topbar toggle or Design/Inspect modes bring it back). Other projects keep the inspector open.
    setInspectorCollapsed(isGuidedNew ? false : defaultFloor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  // Persist visual-only layer settings and stage mode per project. They are never sent to the analysis API.
  useEffect(() => { if (project?.id) uiSet(`bw-layers-${project.id}`, { hidden: layerState.hidden, opacity: layerState.opacity, locked: layerState.locked }); }, [layerState, project?.id]);
  useEffect(() => { if (project?.id) uiSet(`bw-layergroup-${project.id}`, layerGroupBy); }, [layerGroupBy, project?.id]);
  useEffect(() => { if (project?.id && stageMode) uiSet(`bw-stagemode-${project.id}`, stageMode); }, [stageMode, project?.id]);
  // Round 5: deep-link demo/inspection views (?mode=roof&roof=peel-roof) after the project analysis is ready.
  useEffect(() => {
    if (!project || !freshAnalysis?.roof) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('mode') !== 'roof') return;
    const preset = ((sp.get('roof') as RoofViewPreset | null) ?? 'peel-roof');
    const solids = freshAnalysis.scene.solids;
    const view = computeRoofPresetView(solids, preset);
    const zb = boundsForSolids(view.focus.length ? view.focus : solids, 1.2);
    setResultsTab('roof'); setRoofHiddenIds(view.hidden); setRoofViewPreset(preset); setStageMode('3d'); setInspectorCollapsed(true);
    if (view.selectSolidId) { setSelectedSolidId(view.selectSolidId); setSelection({ kind: 'solid', id: view.selectSolidId }); }
    if (zb) setZoomRequest({ ...zb, nonce: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, !!freshAnalysis?.roof]);

  // Keyboard: Escape steps back predictably (menu/drawer → selection → conversation); Alt+Shift layer shortcuts are viewing-only.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === 'Escape') {
        if (toolsOpen) { setToolsOpen(false); return; }
        if (layersOpen) { setLayersOpen(false); return; }
        if (selection) { setSelection(null); setSelectedSolidId(null); return; }
        if (showConversation) { setShowConversation(false); return; }
        return;
      }
      if (e.altKey && e.shiftKey && layerModel) {
        const k = e.key.toLowerCase();
        if (!['h', 's', 'i', 'a', 'r'].includes(k)) return;
        e.preventDefault();
        const hiddenNow = new Set(layerState.hidden);
        const lockedNow = new Set(layerState.locked);
        const leafParent = new Map<string, string>();
        for (const g of layerModel.nodes) for (const c of g.children) leafParent.set(c.id, g.id);
        const isLeafHidden = (gid: string, cid: string) => hiddenNow.has(gid) || hiddenNow.has(cid);
        const isLocked = (gid: string, cid?: string) => lockedNow.has(gid) || (!!cid && lockedNow.has(cid));
        const selectedLeafIds = new Set<string>();
        for (const g of layerModel.nodes) for (const c of g.children) if (c.solidIds.some((id) => selectedLayerSolidIds.includes(id))) selectedLeafIds.add(c.id);
        if (k === 'h') {
          if (!selectedLeafIds.size) { toast('Select a solid first, then Alt+Shift+H hides it (viewing only; checks and costs unchanged).', 'info'); return; }
          const next = new Set(hiddenNow); for (const cid of selectedLeafIds) { const gid = leafParent.get(cid)!; if (!isLocked(gid, cid)) next.add(cid); }
          setLayerState((st) => ({ ...st, hidden: Array.from(next), isolate: null }));
          toast(`Hid ${selectedLeafIds.size} selected layer row(s) visually. Hidden solids still count in checks, water, insulation, cost and checks.`, 'info');
        } else if (k === 's') {
          if (!selectedLeafIds.size) { toast('Select a solid first, then Alt+Shift+S shows only its layer row.', 'info'); return; }
          const next: string[] = [];
          for (const g of layerModel.nodes) { if (g.analyticOnly) continue; for (const c of g.children) if (!selectedLeafIds.has(c.id) && !isLocked(g.id, c.id)) next.push(c.id); }
          setLayerState((st) => ({ ...st, hidden: next, isolate: null }));
          toast('Showing only the selected layer row; all other unlocked rows hidden visually. Nothing deleted; totals unchanged.', 'info');
        } else if (k === 'i') {
          const next: string[] = [];
          for (const g of layerModel.nodes) { if (g.analyticOnly) continue; for (const c of g.children) if (!isLocked(g.id, c.id) && !isLeafHidden(g.id, c.id)) next.push(c.id); }
          setLayerState((st) => ({ ...st, hidden: next, isolate: null }));
        } else if (k === 'a') {
          setLayerState((st) => ({ ...st, hidden: [], isolate: null }));
          toast('Show all layers (visual only).', 'info');
        } else if (k === 'r') {
          window.dispatchEvent(new Event('bw-restore-layer-view'));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toolsOpen, layersOpen, selection, showConversation, layerModel, layerState, selectedLayerSolidIds, toast]);

  // Load revisions when the revisions tab is visible or revision changes
  useEffect(() => {
    if (!project || resultsTab !== 'revisions') return;
    api(`/api/projects/${project.id}/revisions`).then((r) => { setRevisions(r.revisions); setRedoStack(r.redo ?? []); }).catch(() => undefined);
  }, [project?.id, project?.revisionNumber, resultsTab]);

  const selectProject = (id: string) => {
    if (mutationRef.current || chatSending) { toast('Finish the current saving or conversation action before switching projects.', 'info'); return; }
    if (project && id !== project.id && preview) {
      if (!window.confirm('Switch projects and discard the uncommitted preview? The saved revision will not change.')) return;
      ++previewSeqRef.current; ++pitchSeqRef.current;
      void api(`/api/projects/${project.id}/preview/${preview.token}`, { method: 'DELETE' }).catch(()=>undefined);
    }
    setActiveId(id); setView('project');
    // On phone widths the project navigation is an overlay drawer: selecting a project closes it so the workspace is reachable.
    if (typeof window !== 'undefined' && window.innerWidth <= 820) setSidebarCollapsed(true);
    api(`/api/projects/${id}/activate`, { method: 'POST', body: {} }).catch(() => undefined);
  };

  const updateProjectInState = (next: Project, nextAnalysis?: Analysis | null) => {
    setState((prev: any) => prev ? { ...prev, projects: prev.projects.map((p: Project) => p.id === next.id ? next : p) } : prev);
    // The request may have completed after the operator navigated to another project.
    if (activeIdRef.current === next.id && nextAnalysis) setAnalysis(nextAnalysis);
  };

  const runOps = useCallback(async (ops: any[], label = 'Edit'): Promise<any | null> => {
    if (!project) return null;
    if (preview) { toast('You are previewing a non-committed option. Commit or discard the preview before editing the live revision.', 'info'); return null; }
    if (!beginMutation()) { toast('A change is still saving. Wait and retry the edit.', 'info'); return null; }
    try {
      const res = await api(`/api/projects/${project.id}/operations`, { body: { operations: ops, label, baseRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      updateProjectInState(res.project, res.analysis);
      if (res.added?.nodeId && activeIdRef.current === project.id) setSelectedNodeId(res.added.nodeId);
      if (res.changes?.length) toast(res.changes[0] + (res.changes.length > 1 ? ` (+${res.changes.length - 1} more)` : ''), 'ok');
      return res;
    } catch (e) {
      toast((e as Error).message, 'err');
      return null;
    } finally { endMutation(); }
  }, [project, toast, preview, currentBinding]);

  const undo = async () => {
    if (!project) return;
    if (preview) { toast('Commit or discard the preview before changing revisions.', 'info'); return; }
    if (!freshAnalysis || !beginMutation()) {toast('Wait for the current revision action.', 'info'); return;}
    try { const res = await api(`/api/projects/${project.id}/undo`, { method: 'POST', body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } }); updateProjectInState(res.project, res.analysis); setSelection(null); setSelectedSolidId(null); toast(res.message, 'ok'); } catch (e) { toast((e as Error).message, 'info'); } finally {endMutation();}
  };
  const redo = async () => {
    if (!project) return;
    if (preview) { toast('Commit or discard the preview before changing revisions.', 'info'); return; }
    if (!freshAnalysis || !beginMutation()) {toast('Wait for the current revision action.', 'info'); return;}
    try { const res = await api(`/api/projects/${project.id}/redo`, { method: 'POST', body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } }); updateProjectInState(res.project, res.analysis); setSelection(null); setSelectedSolidId(null); toast(res.message, 'ok'); } catch (e) { toast((e as Error).message, 'info'); } finally {endMutation();}
  };

  const createProject = async (bp: BlueprintDefinition | null, name?: string) => {
    try {
      const res = await api('/api/projects', { body: bp ? { blueprintId: bp.id, name } : { empty: true, name } });
      guidedNewProject.current = res.project.id;
      await refresh();
      setActiveId(res.project.id); setView('project');
      setAnalysis(res.analysis);
      toast(`Created "${res.project.name}"${bp ? ` from ${bp.name}` : " as a blank space"}. Start with your measured brief.`, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); throw e; }
  };

  const forkProject = async (revisionId?: string) => {
    if (!project) return;
    try {
      const res = await api(`/api/projects/${project.id}/fork`, { body: { revisionId } });
      await refresh();
      setActiveId(res.project.id); setView('project'); setAnalysis(res.analysis);
      toast(res.message, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); }
  };

  const restoreRevision = async (revId: string) => {
    if (!project) return;
    if (preview) { toast('Commit or discard the preview before changing revisions.', 'info'); return; }
    try {
      const res = await api(`/api/projects/${project.id}/revisions/${encodeURIComponent(revId)}/restore`, { body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      updateProjectInState(res.project, res.analysis);
      toast(`Restored revision content as new revision ${res.project.revisionNumber}.`, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); }
  };

  const startPreview = useCallback(async (ops: any[], label: string) => {
    if (!project) return;
    if (preview) { toast('Commit or discard the current preview before making another.', 'info'); return; }
    if (!beginMutation()) { toast('A change is still saving. Wait and retry.', 'info'); return; }
    const seq = ++previewSeqRef.current;
    try {
      const res = await api(`/api/projects/${project.id}/preview`, { body: { operations: ops, label, baseRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      if (activeIdRef.current !== project.id || seq !== previewSeqRef.current) {
        await api(`/api/projects/${project.id}/preview/${res.token}`, {method:'DELETE'}).catch(()=>undefined);
        return;
      }
      setPreview({ token: res.token, project: res.project, analysis: res.analysis, label: res.label, baseRevision: res.baseRevision, changes: res.changes, diff: res.diff });
      setSelection(null); setSelectedSolidId(null); setShowConversation(false); setModal(null); setMechanismPose(null);
      toast(`Previewing "${res.label}" based on revision ${res.baseRevision}. Nothing is committed yet — inspect the full 3D/analysis/compare, then Commit preview or Discard.`, 'info');
    } catch (e) { if(activeIdRef.current === project.id && seq === previewSeqRef.current) { setPreview(null); toast(`Preview failed: ${(e as Error).message}`, 'err'); } } finally {endMutation();}
  }, [project, toast, currentBinding, preview]);

  const discardPreview = useCallback(async () => {
    if (!preview || !project || mutationRef.current) return;
    ++previewSeqRef.current;
    try { await api(`/api/projects/${project.id}/preview/${preview.token}`, { method: 'DELETE' }); } catch { /* preview may have expired */ }
    setPreview(null); setSelection(null); setSelectedSolidId(null); setMechanismPose(null);
    toast('Preview discarded. The live project and its revision are unchanged.', 'info');
  }, [preview, project, toast]);

  const commitPreview = useCallback(async () => {
    if (!preview || !project) return;
    if (!beginMutation()) { toast('Saving the previous action; wait before committing.', 'info'); return; }
    try {
      const res = await api(`/api/projects/${project.id}/preview/${preview.token}/commit`, { body: {} });
      setPreview(null); setSelection(null); setSelectedSolidId(null); setMechanismPose(null);
      updateProjectInState(res.project, res.analysis);
      toast(`Committed preview as revision ${res.project.revisionNumber} ("${res.label}") with ${res.changes?.length ?? 0} change(s). Undo is available from the revision stack.`, 'ok');
      await refresh();
    } catch (e) { toast(`Could not commit preview: ${(e as Error).message}. Reload the current revision before retrying if necessary.`, 'err'); } finally { endMutation(); }
  }, [preview, project, toast, refresh]);

  // Round 5: live pitch preview on drag; release commits a fresh preview directly (preserves selection/camera/peel view).
  const previewPitchValue = useCallback(async (value: number, release: boolean) => {
    if (release) return; // release uses commitPitchValue
    if (!project) return;
    const node = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
    if (!node) return;
    const seq = ++pitchSeqRef.current;
    try {
      const res = await api(`/api/projects/${project.id}/preview`, { body: { operations: [{ op: 'setNodeParam', nodeId: node.id, key: 'pitch', value }], label: `Roof pitch ${value}:12`, baseRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      if (seq !== pitchSeqRef.current) return; // a newer drag or commit superseded this response
      setPreview({ token: res.token, project: res.project, analysis: res.analysis, label: res.label, baseRevision: res.baseRevision, changes: res.changes, diff: res.diff });
      setShowConversation(false); setModal(null);
    } catch (e) { setPreview(null); toast(`Roof pitch preview failed: ${(e as Error).message}. Previous accepted revision kept; invalid preview cleared.`, 'err'); }
  }, [project, toast, currentBinding]);
  const commitPitchValue = useCallback(async (value: number) => {
    if (!project) return;
    const node = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
    if (!node) return;
    const current = Number((node.params as any)?.pitch ?? 3);
    ++pitchSeqRef.current; // invalidate any in-flight drag preview
    if (Math.abs(value - current) < 1e-9) {
      if (preview) { try { await api(`/api/projects/${project.id}/preview/${preview.token}`, { method: 'DELETE' }); } catch { /* ignore */ } setPreview(null); }
      toast('Roof pitch unchanged; preview discarded.', 'info');
      return;
    }
    try {
      const res = await api(`/api/projects/${project.id}/preview`, { body: { operations: [{ op: 'setNodeParam', nodeId: node.id, key: 'pitch', value }], label: `Roof pitch ${value}:12`, baseRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      const cres = await api(`/api/projects/${project.id}/preview/${res.token}/commit`, { body: {} });
      setPreview(null);
      updateProjectInState(cres.project, cres.analysis);
      toast(`Committed roof pitch ${value}:12 as revision ${cres.project.revisionNumber}. Geometry, sections, cut list, evidence and auditor checks recalculated.`, 'ok');
      await refresh();
    } catch (e) { toast(`Roof pitch commit failed: ${(e as Error).message}. Previous accepted geometry kept.`, 'err'); }
  }, [project, preview, toast, refresh, currentBinding]);

  const reconcileTicks = useCallback(async (envelope: Record<string, any>) => {
    if (!project) throw new Error('No project selected.');
    const res = await api(`/api/projects/${project.id}/shopping/reconcile`, { body: envelope });
    if (!res.duplicate) updateProjectInState(res.project, res.analysis);
    return res;
  }, [project]);

  const handleSendChat = async (text: string) => {
    const msg = text.trim();
    if (!msg || chatSending || !project) return;
    if (!freshAnalysis?.inputFingerprint) {toast('Wait for the current committed analysis before sending.', 'info');return;}
    if (preview) { toast('A preview is active. Commit or discard it before continuing the conversation.', 'info'); return; }
    if (!beginMutation()) {toast('Wait for the current revision action before sending.', 'info');return;}
    setChatSending(true);
    try {
    if (chatRequestRef.current?.projectId!==project.id || chatRequestRef.current.message!==msg) {
      chatRequestRef.current={projectId:project.id,message:msg,requestId:typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')};
    }
    const requestId=chatRequestRef.current.requestId;
      const res = await api(`/api/projects/${project.id}/chat`, { body: { message: msg, requestId, expectedRevision: project.revisionNumber, expectedInputFingerprint: freshAnalysis.inputFingerprint }, });
      if (res.project) {
        setState((prev: any) => prev ? { ...prev, projects: prev.projects.map((p: Project) => p.id === res.project.id ? res.project : p), activeProjectId: res.project.id, chat: [...(prev.chat ?? []).filter((m: any) => m.id !== res.userMessage.id && m.id !== res.assistantMessage.id), res.userMessage, res.assistantMessage] } : prev);
        if (activeIdRef.current === project.id) {
          if (res.project.id !== project.id) {setActiveId(res.project.id);setView('project');}
          if (res.analysis) setAnalysis(res.analysis);
          setSelectedSolidId(null); setSelection(null);
        }
      }
      if (res.preview) {
        const proposal = res.preview;
        // A hypothetical chat is a genuine server-side staged model, not a
        // committed conversation edit. Never apply it on a different project.
        if (activeIdRef.current === project.id && proposal.project?.id === project.id && proposal.token) {
          setPreview({token:proposal.token,project:proposal.project,analysis:proposal.analysis,label:proposal.label,baseRevision:proposal.baseRevision,changes:proposal.changes ?? [],diff:proposal.diff});
          setShowConversation(false);setSelection(null);setSelectedSolidId(null);setMechanismPose(null);
          toast('Conversation produced a proposal, not a saved edit. Inspect it, then commit or discard.', 'info');
        } else if(proposal.token) {
          await api(`/api/projects/${project.id}/preview/${proposal.token}`,{method:'DELETE'}).catch(()=>undefined);
          toast('Proposal discarded because the active project changed.', 'info');
        }
      }
      if (res.duplicate && !res.preview) toast(res.message || 'This request was already recorded. Current saved revision restored without applying another edit.', 'info');
      chatRequestRef.current=null;setChatInput('');
    } catch (e) {
      const definitive=e instanceof ApiError && [400,401,403,404,422].includes(e.status);
      if(definitive)chatRequestRef.current=null;
      toast(`Conversation error: ${(e as Error).message}. ${definitive?'Correct the issue and review the saved revision before sending again.':'Review the refreshed saved revision before retrying this same message; it will reuse the same request identity.'}`, 'err');
    } finally {
      setChatSending(false);
      try { const s = await api('/api/state'); setState(s); setProvider(s.provider); } catch { /* ignore */ } finally { endMutation(); }
    }
  };

  const insertLibrary = async (lib: LibraryItem) => {
    setView('project');
    const res = await runOps([{ op: 'insertAssemblyById', libraryItemId: lib.id }], `Insert reusable assembly "${lib.name}"`);
    if (res) {
      setInspectorTab('design');
      toast(`Inserted "${lib.name}". Adjust its X/Z/rotation in the Design tab; any overlap or clearance issue is flagged immediately.`, 'info');
    }
  };

  const openGuideDestination = (destination: GuideDestination) => {
    if (['design','requirements','objects','palette'].includes(destination)) {
      setCompactPane('guide');
      setInspectorTab(destination as InspectorTab);
      setInspectorCollapsed(false);
      if (destination === 'design') setStageMode('3d');
    } else {
      setCompactPane('results');
      setResultsTab(destination as ResultsTab);
      setValidationFilter('issues');
      // Keep the guide visually reachable; on small screens collapse it to reveal the result.
      if (typeof window !== 'undefined' && window.innerWidth <= 900) setInspectorCollapsed(true);
    }
    setShowConversation(false);
    setToolsOpen(false);
  };
  const openSaveAssembly = (nodeId?: string) => setModal({ type: 'save-assembly', nodeId: nodeId ?? selectedNodeId ?? undefined });

  const placeFromPalette = useCallback(async (payload: PalettePayload, x?: number, z?: number) => {
    if (!project) return;
    if (preview) { toast('You are previewing a non-committed option. Commit or discard it before placing new items.', 'info'); return; }
    const sp = project.space;
    const fallbackX = sp.width / 2 + ((project.existingObjects.length % 4) - 1.5) * 10;
    const fallbackZ = sp.depth / 2 + ((project.design.nodes.length % 3) - 1) * 12;
    const px = Math.max(2, Math.min(sp.width - 2, x ?? fallbackX));
    const pz = Math.max(1, Math.min(sp.depth - 2, z ?? Math.max(1, sp.depth - 30)));
    let ops: any[]; let label: string;
    if (payload.kind === 'object') { ops = [{ op: 'addExistingObject', preset: payload.key, x: px, z: pz }]; label = `Place palette object ${payload.key}`; }
    else if (payload.kind === 'component') { ops = [{ op: 'addComponent', type: payload.type, placement: { x: px, z: pz } }]; label = `Place module ${payload.type}`; }
    else { ops = [{ op: 'insertAssemblyById', libraryItemId: payload.libraryItemId, x: px, z: pz }]; label = 'Place saved assembly'; }
    const res = await runOps(ops, label);
    if (res) {
      if (payload.kind === 'object') { setInspectorTab('objects'); if (res.added?.objectId) setSelectedObjectId(res.added.objectId); toast(`Placed reference object at (${px.toFixed(1)}, ${pz.toFixed(1)}) in. Edit measured dimensions in Objects; reference figures/materials are never added to purchases.`, 'ok'); }
      else if (payload.kind === 'component') { setInspectorTab('design'); }
      else { setInspectorTab('design'); }
    }
  }, [project, preview, runOps, toast]);

  const onPlanDrop = async (e: React.DragEvent) => {
    if (!project || preview) return;
    const payloadRaw = e.dataTransfer.getData('application/x-buildworks-palette');
    if (!payloadRaw) return;
    e.preventDefault();
    let payload: PalettePayload; try { payload = JSON.parse(payloadRaw); } catch { return; }
    const holder = e.currentTarget.querySelector('.plan-svg svg') as SVGSVGElement | null;
    if (!holder) { await placeFromPalette(payload); return; }
    const rect = holder.getBoundingClientRect();
    const sp = project.space; const W = 1200, left = 74, right = 34, top = 66, bottom = 64; const innerW = W - left - right; const maxH = 760;
    const scale = Math.min(innerW / Math.max(sp.width, 1), (maxH - top - bottom) / Math.max(sp.depth, 1));
    const sw = sp.width * scale, sh = sp.depth * scale; const H = Math.ceil(top + sh + bottom); const ox = left + (innerW - sw) / 2, oy = top;
    const lx = ((e.clientX - rect.left) / rect.width) * W;
    const ly = ((e.clientY - rect.top) / rect.height) * H;
    const x = (lx - ox) / scale; const z = sp.depth - (ly - oy) / scale;
    await placeFromPalette(payload, Math.round(x * 4) / 4, Math.round(z * 4) / 4);
  };

  const onPaletteDrop3D = useCallback((payload: string, x: number, z: number) => {
    try { void placeFromPalette(JSON.parse(payload), Math.round(x * 4) / 4, Math.round(z * 4) / 4); } catch { toast('Could not read the dropped palette item.', 'err'); }
  }, [placeFromPalette, toast]);

  const createExport = async () => {
    if (!project) return;
    if (preview) { toast('Export uses the committed revision. Commit or discard the preview first.', 'info'); return; }
    if (!freshAnalysis?.inputFingerprint || mutationRef.current) {toast('Wait for the current committed analysis before exporting.', 'info');return;}
    setExporting(true);
    try {
      const res = await api(`/api/projects/${project.id}/export`, { method: 'POST', body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: currentBinding } });
      toast(`Exported bundle ${res.folder} (${res.files.length} files, ZIP ${(res.sizeBytes / 1024).toFixed(1)} KB).`, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); } finally { setExporting(false); }
  };

  const applyInventory = async () => {
    if (!project) return;
    if (preview) { toast('Commit or discard the preview before deducting inventory.', 'info'); return; }
    if (!freshAnalysis?.inputFingerprint || applyingInventory || mutationRef.current) { toast('Wait for the current committed analysis and retry.', 'info'); return; }
    if (!window.confirm(`Record the modeled shop-stock allocation for revision ${project.revisionNumber}? This deliberately deducts the assigned stock from inventory. It does not record actual physical cuts, authorize buying/building, or confirm part installation. Repeated application of the same design will not deduct twice. Verify physical stock first. Undoing a design revision does not automatically restore inventory.`)) return;
    if (!beginMutation()) return;
    setApplyingInventory(true);
    try {
      const res = await api(`/api/projects/${project.id}/apply-inventory`, { method: 'POST', body: { expectedRevision: project.revisionNumber, expectedInputFingerprint: freshAnalysis.inputFingerprint } });
      await refresh();
      if (res.analysis && activeIdRef.current === project.id) setAnalysis(res.analysis);
      toast(res.message, 'ok');
    } catch (e) { toast((e as Error).message, 'err'); } finally { setApplyingInventory(false); endMutation(); }
  };

  const selectSolid = (id: string | null) => { setSelectedSolidId(id); if (id) { setSelection({ kind: 'solid', id }); setInspectorTab('selection'); setInspectorCollapsed(false); setCompactPane('guide'); } else if (selection?.kind === 'solid') { setSelection(null); setInspectorTab('design'); } };
  const selectPart = (id: string) => {
    setSelection({ kind: 'part', id });
    const sol = viewAnalysis?.scene.solids.find((s) => s.partIds.includes(id));
    setSelectedSolidId(sol?.id ?? null);
    setInspectorTab('selection'); setInspectorCollapsed(false); setCompactPane('guide');
  };
  const selectUnit = (unitId: string) => {
    setSelectedSolidId(null);
    setSelection({ kind: 'unit', id: unitId, unitIds: [unitId] });
    setInspectorTab('selection'); setInspectorCollapsed(false); setCompactPane('guide');
  };
  const selectStock = (stockId: string, unitIds: string[], partIds: string[]) => {
    setSelectedSolidId(null);
    setSelection({ kind: 'unit', id: unitIds[0] ?? stockId, unitIds, stockId });
    setInspectorTab('selection');
    toast(`Selected the whole stock copy (${unitIds.length} cut piece(s); ${partIds.length} part definition(s)). Every descendant piece, its stock outline and linked 3D solids are highlighted. Click a single piece to narrow to just that piece.`, 'info');
  };
  const selectPurchase = (key: string) => { setSelectedSolidId(null);setSelection({ kind: 'purchase', id: key }); setInspectorTab('selection');setInspectorCollapsed(false);setCompactPane('guide'); };
  const selectBin = (id: string) => { setSelectedSolidId(null);setSelection({ kind: 'bin', id }); setInspectorTab('selection');setInspectorCollapsed(false);setCompactPane('guide'); };
  const zoomLayer = (bounds: { center: [number, number, number]; span: number } | undefined) => { if (!bounds) return; setZoomRequest({ ...bounds, nonce: Date.now() }); setStageMode('3d'); setCompactPane('canvas'); toast('Zoomed 3D view to the chosen layer/solid. Use Fit in the viewport to return to the whole model.', 'info'); };
  const toggleLayers = () => setLayersOpen((v) => !v);

  const focusIssue = (iss: ValidationIssue) => {
    const aa = viewAnalysis;
    if (!aa) return;
    const m = iss.motionId ? aa.scene.motions.find((x) => x.id === iss.motionId) : undefined;
    const cid = iss.componentId ?? m?.componentId;
    const isMatch = (x: typeof aa.scene.solids[number]) => !!(cid && x.componentId === cid || iss.rootNodeId && x.rootNodeId === iss.rootNodeId || iss.nodeId && x.rootNodeId === iss.nodeId);
    const sol = aa.scene.solids.find(x => isMatch(x) && !x.visualOnly) ?? aa.scene.solids.find(isMatch);
    if (sol) {
      selectSolid(sol.id);
      setIsolate(true);
      setStageMode('3d'); setCompactPane('canvas');
      setShowConversation(false);
      toast('Focused and isolated the affected layer in 3D. The issue text gives the measured gap/value, required value and consequence; uncheck Isolate selected layer to see everything again.', 'info');
    } else {
      toast('This issue is not tied to a selectable solid (for example a project-level cost or code item).', 'info');
    }
  };

  if (bootError) return <div className="boot-error"><AlertTriangle size={28} /><h2>BuildWorks could not reach its local API</h2><p>{bootError}</p><p>Start the app with <code>Start BuildWorks.cmd</code> or <code>npm start</code>, then reload.</p></div>;
  if (!state || !provider) return <div className="boot-loading"><Loader2 size={28} className="spin" /><h2>BuildWorks</h2><p>Loading workspace, inventory, catalog and library…</p></div>;

  const dp: Project | undefined = preview?.project ?? project;
  const a = preview?.analysis ?? freshAnalysis;
  const hasShed = !!dp?.design.nodes.some((n) => n.type === 'shed.gable');
  const counts = a?.counts;
  const poseConflictNow = (() => { if (!mechanismPose || !dp || !a) return false; try { return !evaluateMotionPose(dp, a.scene, mechanismPose.motionId, mechanismPose.t, mechanismPose.otherMotionId ? { otherMotionId: mechanismPose.otherMotionId, otherT: mechanismPose.otherT } : {}).clear; } catch { return false; } })();
  const journalCount = (state.journal ?? []).filter((e: any) => e.projectId === dp?.id).length;
  const modalNodeForSave = modal?.type === 'save-assembly' ? (project?.design.nodes.find((n) => n.id === modal.nodeId) ?? null) : null;
  const applyRoofPreset = (preset: RoofViewPreset) => {
    const solids = a?.scene.solids ?? [];
    if (!solids.length) return;
    const view = computeRoofPresetView(solids, preset);
    setRoofHiddenIds(view.hidden); setRoofViewPreset(preset);
    setIsolate(false); setClipY((dp?.space.height ?? 144) + 1); setClipX((dp?.space.width ?? 240) + 1);
    setStageMode('3d'); setInspectorCollapsed(true); setShowConversation(false);
    if (view.selectSolidId) { setSelectedSolidId(view.selectSolidId); setSelection({ kind: 'solid', id: view.selectSolidId }); setInspectorTab('selection'); } else { setSelectedSolidId(null); if (selection?.kind === 'solid') setSelection(null); }
    const zb = boundsForSolids(view.focus.length ? view.focus : solids, preset === 'complete' ? 1.35 : 1.18);
    if (zb) setZoomRequest({ center: zb.center, span: zb.span, nonce: Date.now() });
  };
  const effectiveHiddenSolidIds = Array.from(new Set([...(layerRender.hiddenSolidIds ?? []), ...roofHiddenIds]));

  return (
    <div className={`app ${sidebarCollapsed ? 'sidebar-collapsed' : ''} tools-open-${toolsOpen ? '1' : '0'}`}>
      <Sidebar state={state} activeId={activeId} view={view} onSelectProject={selectProject} onView={(v) => setView(v)} onNew={() => setModal({ type: 'new' })} activeAnalysis={a} />
      <main className="main">
        {toastState && <div className={`toast toast-inline toast-${toastState.kind}`} key={toastState.id} role="status">{toastState.kind === 'err' ? <AlertTriangle size={16} /> : toastState.kind === 'ok' ? <CheckCircle2 size={16} /> : <Info size={16} />}<span>{toastState.msg}</span><button className="icon-btn" onClick={() => setToastState(null)} title="Dismiss message"><X size={14} /></button></div>}
        {view === 'project' && dp && (
          <>
            <header className="topbar">
              <div className="top-project">
                <button className="icon-btn collapse-btn" title={sidebarCollapsed ? 'Show project sidebar' : 'Hide project sidebar (more canvas)'} onClick={() => setSidebarCollapsed((v) => !v)}><PanelLeft size={17} /></button>
                <CatalogAvatar icon={getCategory(dp.category)?.icon ?? 'plus'} size={36} />
                <div className="top-title">
                  <div className="title-line"><strong>{dp.name}</strong>{(() => { if (!a) return null; const r = a.roof; const sh = dp.design.nodes.find((n) => n.type === 'shed.gable'); if (r && sh) { const p: any = sh.params ?? {}; return <span className="tag live-dim-summary" data-live-dim-summary="1" title="Live dimensions from the displayed revision/preview (the project name is an immutable user label)">{Number(p.width ?? 96) / 12}×{Number(p.depth ?? 96) / 12} ft · {Number(r.pitchRisePerRun).toFixed(3)}:12 ({r.angleDeg.toFixed(3)}°) · {r.rafter.nominal} rafters on {r.ridge.nominal} ridge · walls {Number(p.wallHeight ?? 96)} in{preview ? ' · PREVIEW' : ''}</span>; } if (sh) { const p: any = sh.params ?? {}; return <span className="tag live-dim-summary" data-live-dim-summary="1">{Number(p.width ?? 0)} × {Number(p.depth ?? 0)} × {Number(p.wallHeight ?? 0)} in</span>; } return null; })()}<span className="tag subtle">{categoryName(dp.category)}</span><span className="tag subtle">rev {dp.revisionNumber}</span>{dp.locked && <span className="tag lock"><Lock size={11} /> locked</span>}{dp.forkedFrom && <span className="tag subtle">fork</span>}{mutationPending && <span className="recomputing" role="status">Saving…</span>}{computing && <span className="recomputing"><Loader2 size={12} className="spin" /> recomputing…</span>}</div>
                  <div className="status-pills">
                    {(state as any).buildInfo && <span className="tag build-stamp" data-build-stamp="1" title={`${(state as any).buildInfo.label} · commit ${(state as any).buildInfo.commit} · ${window.location.origin}`} data-commit={(state as any).buildInfo.commit}>{(state as any).buildInfo.label} · commit {String((state as any).buildInfo.commit).slice(0,12)}</span>}
                    {counts && !dp.design.nodes.length && !dp.buildUp ? <span className="status-pill warn">No modeled components</span> : counts && <><span className={`status-pill ${counts.errors ? 'bad' : 'ok'}`}><AlertTriangle size={12} /> {counts.errors} error{counts.errors === 1 ? '' : 's'}</span><span className={`status-pill ${counts.warnings ? 'warn' : 'ok'}`}><TriangleAlert size={12} /> {counts.warnings} warning{counts.warnings === 1 ? '' : 's'}</span><span className="status-pill ok"><CheckCircle2 size={12} /> {counts.passes} pass</span></>}
                    <button className="link-btn primary" title="Estimated subtotal including configured contingency/tax. Prices are sample estimates/dated snapshots unless marked verified; unpriced lines are excluded and still need confirmation — not a checkout guarantee." onClick={() => { setResultsTab('purchases'); setShowConversation(false); setCompactPane('results'); }}><ShoppingCart size={12} /> {a ? `Est. ${money(a.totals.grandTotal)} · ${a.inventory.purchases.length} line${a.inventory.purchases.length === 1 ? '' : 's'}${a.inventory.purchases.some((p) => p.unitPrice === null) ? ` · ${a.inventory.purchases.filter((p) => p.unitPrice === null).length} unpriced` : ''}` : '…'}</button>
                  </div>
                </div>
              </div>
              <div className="top-actions">
                <div className="btn-group">
                  <button className="icon-btn" title="Undo (revision stack)" onClick={() => void undo()}><Undo2 size={17} /></button>
                  <button className="icon-btn" title="Redo" onClick={() => void redo()}><Redo2 size={17} /></button>
                </div>
                <div className="project-actions-compact">
                  <button className="btn btn-ghost btn-sm" aria-expanded={projectActionsOpen} aria-controls="project-extra-actions" onClick={()=>setProjectActionsOpen(v=>!v)}>Project <ChevronDown size={12}/></button>
                </div>
                <div id="project-extra-actions" className={`project-extra-actions ${projectActionsOpen?'open':''}`} onClick={()=>setProjectActionsOpen(false)} onKeyDown={e=>{if(e.key==='Escape')setProjectActionsOpen(false);}}>
                <button className="btn btn-ghost btn-sm" title={dp.locked ? 'Unlock project' : 'Lock project against edits'} onClick={() => runOps([{ op: 'setLocked', locked: !dp.locked }], dp.locked ? 'Unlock' : 'Lock')}>{dp.locked ? <Lock size={14} /> : <LockOpen size={14} />} {dp.locked ? 'Unlock' : 'Lock'}</button>
                <button className="btn btn-ghost btn-sm" title="Fork this project" onClick={() => void forkProject()}><GitFork size={14} /> Fork</button>
                <button className="btn btn-ghost btn-sm" title="Print drawings from the committed planning draft" disabled={!!preview || !a?.inputFingerprint} onClick={() => window.open(`/api/projects/${dp.id}/print?revision=${dp.revisionNumber}&inputFingerprint=${encodeURIComponent(a?.inputFingerprint ?? '')}`, '_blank')}><Printer size={14} /> Print</button>
                <button className="btn btn-ghost btn-sm" title="Export complete revision-stamped bundle" onClick={() => void createExport()} disabled={exporting || !!preview || !freshAnalysis?.inputFingerprint || mutationPending}>{exporting ? <Loader2 size={14} className="spin" /> : <FolderOutput size={14} />} Export bundle</button>
                <button className="icon-btn collapse-btn" title={inspectorCollapsed ? 'Show inspector' : 'Hide inspector (more canvas)'} onClick={() => setInspectorCollapsed((v) => !v)}><PanelRight size={17} /></button>
                </div>
                <button className={`btn btn-sm ${showConversation ? 'btn-primary' : 'btn-ghost'} conv-toggle`} onClick={() => setShowConversation(!showConversation)}><MessageSquare size={15} /> Conversation <span className={`mode-dot ${provider.hasKey && provider.enabled && !provider.configurationBlocked ? 'live' : 'local'}`} /></button>
              </div>
            </header>
            <div className="mode-bar" role="toolbar" aria-label="Task modes and tools">
              <div className="mode-group">
                <span className="mode-label">Mode</span>
                <button className={`mode-btn guide-mode-tab ${inspectorTab === 'guide' && !inspectorCollapsed ? 'on' : ''}`} onClick={() => { setInspectorTab('guide'); setInspectorCollapsed(false); setCompactPane('guide'); setToolsOpen(false); setShowConversation(false); if(window.innerWidth<=820)setSidebarCollapsed(true); }}><Sparkles size={14}/> Guide</button>
                <button className={`mode-btn ${inspectorTab === 'design' && resultsTab === 'validation' && stageMode === '3d' ? 'on' : ''}`} onClick={() => { setInspectorTab('design'); setResultsTab('validation'); setStageMode('3d'); setInspectorCollapsed(false); setCompactPane('guide'); setToolsOpen(false); }}><SlidersHorizontal size={14} /> Design</button>
                <button className={`mode-btn ${inspectorTab === 'layers' ? 'on' : ''}`} onClick={() => { setInspectorTab('layers'); setResultsTab('validation'); setInspectorCollapsed(false); setCompactPane('guide'); setToolsOpen(false); }}><Layers size={14} /> Inspect &amp; layers</button>
                <button className={`mode-btn ${stageMode === 'floor' ? 'on' : ''}`} onClick={() => { setStageMode('floor'); setInspectorCollapsed(true); setCompactPane('canvas'); setToolsOpen(false); }}><LayoutGrid size={14} /> Floor Layout</button>
                <button className={`mode-btn ${['bom', 'cutlist', 'purchases', 'stock'].includes(resultsTab) ? 'on' : ''}`} onClick={() => { setInspectorTab('design'); setResultsTab('bom'); setStageMode('3d'); setInspectorCollapsed(true); setCompactPane('results'); setToolsOpen(false); }}><ShoppingCart size={14} /> Cut &amp; Buy</button>
                <button className={`mode-btn ${['assembly', 'buildlog'].includes(resultsTab) ? 'on' : ''}`} onClick={() => { setInspectorTab('design'); setResultsTab('assembly'); setStageMode('3d'); setInspectorCollapsed(true); setCompactPane('results'); setToolsOpen(false); }}><Hammer size={14} /> Build</button>
                <button className={`mode-btn ${resultsTab === 'envelope' ? 'on' : ''}`} disabled={!a?.envelope} title={a?.envelope ? 'Water and heat checks' : 'This model has no computed envelope'} onClick={() => { setInspectorTab('design'); setResultsTab('envelope'); setStageMode('3d'); setInspectorCollapsed(true); setCompactPane('results'); setToolsOpen(false); }}><Droplets size={14} /> Water &amp; Heat</button>
                <button className={`mode-btn ${resultsTab === 'roof' ? 'on' : ''}`} disabled={!a?.roof} title={a?.roof ? 'Inspect the roof joint' : 'This model has no computed roof joint'} data-roof-mode-btn="1" onClick={() => { setInspectorTab('design'); setResultsTab('roof'); setStageMode('3d'); setInspectorCollapsed(true); setCompactPane('results'); setToolsOpen(false); }}><Ruler size={14} /> Roof joint</button>
                <button className={`mode-btn ${resultsTab === 'audit' ? 'on' : ''}`} onClick={() => { setResultsTab('audit'); setStageMode('3d'); setInspectorCollapsed(true); setCompactPane('results'); setToolsOpen(false); }}><BadgeCheck size={14} /> Audit</button>
                <button className={`mode-btn ${stageMode === 'detail' ? 'on' : ''}`} onClick={() => { if (project?.blueprintId === 'detail.floor-buildup' || project?.buildUp?.enabled) { setStageMode('detail'); setResultsTab('buildup'); setCompactPane('canvas'); setToolsOpen(false); } else { setInspectorTab('layers'); setInspectorCollapsed(false); setCompactPane('guide'); setToolsOpen(false); } }}><Ruler size={14} /> Section</button>
              </div>
              <span className="flex-spacer" />
              <div className="all-tools-wrap">
                <button className={`btn btn-ghost btn-sm ${toolsOpen ? 'btn-primary' : ''}`} aria-haspopup="menu" aria-expanded={toolsOpen} onClick={() => setToolsOpen((v) => !v)}><Menu size={14} /> All tools <ChevronDown size={12} /></button>
                {toolsOpen && (
                  <div className="all-tools-menu" role="menu" aria-label="All tools">
                    <div className="tools-col"><span className="side-label in-panel">Inspector</span>
                      {([['guide', 'Guided design'], ['design', 'Design parameters'], ['layers', 'Inspect & layers'], ['palette', 'Palette & library objects'], ['requirements', 'Needs & constraints'], ['objects', 'Existing objects & figures'], ['library', 'Reusable assemblies']] as Array<[InspectorTab, string]>).map(([id, label]) => <button key={id} role="menuitem" className={inspectorTab === id ? 'on' : ''} onClick={() => { setInspectorTab(id); setInspectorCollapsed(false); setCompactPane('guide'); setToolsOpen(false); }}>{label}</button>)}
                      <span className="side-label in-panel">Stage</span>
                      {([['3d', '3D view'], ['plan', 'Plan view'], ['floor', 'Floor Layout (all materials)'], ...(dp.buildUp ? [['detail', 'Buildup section detail'] as [string, string]] : [])] as Array<[string, string]>).map(([id, label]) => <button key={id} role="menuitem" className={stageMode === id ? 'on' : ''} onClick={() => { setStageMode(id as any); setCompactPane('canvas'); setToolsOpen(false); }}>{label}</button>)}
                    </div>
                    <div className="tools-col"><span className="side-label in-panel">Results &amp; verification</span>
                      {([['validation', 'Validation & issues'], ['bom', 'BOM view & cut diagrams'], ['cutlist', 'Cut list'], ['purchases', 'Purchases & checklist'], ['stock', 'Stock plan'], ['assembly', 'Assembly steps'], ['envelope', 'Water, air & insulation'], ['roof', 'Roof joint & rafter fabrication'], ['audit', 'Independent packet audit'], ['operate', 'Operate mechanisms'], ...(hasShed ? [['shed', 'Shed solver'] as [ResultsTab, string]] : []), ...(a?.connections?.length ? [['connections', 'Connections & fasteners'] as [ResultsTab, string]] : []), ...(a?.buildUp ? [['buildup', 'Floor buildup'] as [ResultsTab, string]] : []), ['buildlog', 'Build log & recovery'], ['compare', 'Compare & preview'], ['revisions', 'Revisions & history']] as Array<[ResultsTab, string]>).map(([id, label]) => <button key={id} role="menuitem" className={resultsTab === id ? 'on' : ''} onClick={() => { setResultsTab(id); setCompactPane('results'); setToolsOpen(false); }}>{label}</button>)}
                    </div>
                  </div>
                )}
              </div>
            </div>
            {preview && (
              <div className="preview-banner" role="status">
                <div className="preview-left"><span className="pill preview-pill">PREVIEW — NOT COMMITTED</span><div><strong>{preview.label}</strong><small>based on rev {preview.baseRevision} · {preview.changes.length} change(s) · live revision stays {project?.revisionNumber} until you commit</small></div></div>
                <div className="preview-changes">{preview.changes.slice(0, 4).map((c: string, i: number) => <span key={i} className="tag subtle">{c}</span>)}</div>
                <div className="btn-row"><button className="btn btn-primary btn-sm" onClick={() => void commitPreview()} disabled={mutationPending}>Commit preview as new revision</button><button className="btn btn-ghost btn-sm" onClick={() => void discardPreview()} disabled={mutationPending}>Discard preview</button></div>
              </div>
            )}
            <nav className="compact-pane-nav" aria-label="Workspace views">
              <button className={compactPane==='guide'?'on':''} onClick={()=>{setCompactPane('guide');setInspectorCollapsed(false);setInspectorTab('guide');}}>Guide</button>
              <button className={compactPane==='canvas'?'on':''} onClick={()=>{setCompactPane('canvas');setStageMode('3d');}}>3D view</button>
              <button className={compactPane==='results'?'on':''} onClick={()=>setCompactPane('results')}>Results</button>
            </nav>
            <div className={`workspace compact-${compactPane} ${inspectorCollapsed ? 'inspector-collapsed' : ''}`}>
              <section className="inspector">
                <div className="inspector-tabs">
                  {([['guide', 'Guide', <Sparkles key="ig" size={14}/>], ['design', 'Design', <SlidersHorizontal key="i" size={14} />], ['layers', 'Layers', <Layers key="i" size={14} />], ['palette', 'Palette', <Boxes key="i" size={14} />], ['requirements', 'Needs', <Ruler key="i" size={14} />], ['objects', 'Objects', <Boxes key="i" size={14} />], ['library', 'Library', <LibraryIcon key="i" size={14} />], ...(selection ? [['selection', 'Board', <Eye key="i" size={14} />]] : [])] as Array<[InspectorTab, string, ReactNode]>).map(([id, label, icon]) => (
                    <button key={id} className={inspectorTab === id ? 'on' : ''} onClick={() => setInspectorTab(id)}>{icon}{label}{id === 'objects' && dp.existingObjects.length > 0 && <em>{dp.existingObjects.length}</em>}{id === 'layers' && layerRender.hiddenCount > 0 && <em>{layerRender.hiddenCount} hidden</em>}</button>
                  ))}
                </div>
                <div className="inspector-scroll">
                  {!a ? <div className="empty-note big"><Loader2 className="spin" size={18} /> Computing geometry, clearances, stock plan and checks…</div> : (
                    <>
                      {inspectorTab === 'guide' && project && <DesignGuide key={`${project.id}-${project.revisionNumber}`} project={project} analysis={a} onPreview={startPreview} onOpen={openGuideDestination} onAdd={()=>setModal({type:'add-component'})} onConversation={prompt=>{if(chatRequestRef.current && prompt.trim()!==chatRequestRef.current.message)chatRequestRef.current=null;setChatInput(prompt); setShowConversation(true);}} onFocus={focusIssue} previewing={!!preview} busy={computing || chatSending || mutationPending} />}
                      {inspectorTab === 'design' && <DesignTab project={dp} analysis={a} selectedNodeId={selectedNodeId} setSelectedNodeId={setSelectedNodeId} runOps={runOps} onOpenAdd={() => setModal({ type: 'add-component' })} onOpenSave={(id?: string) => openSaveAssembly(id)} onInsertLibrary={insertLibrary} onFocusNode={(id: string) => zoomLayer(boundsForSolids(a.scene.solids.filter(s => s.rootNodeId === id)) ?? undefined)} library={state.library} />}
                      {inspectorTab === 'layers' && <LayerTreePanel project={dp} analysis={a} layerState={layerState} setLayerState={setLayerState} groupBy={layerGroupBy} setGroupBy={setLayerGroupBy} onZoom={zoomLayer} selectedSolidIds={selectedLayerSolidIds} onRevealSelection={() => { if (selectedLayerSolidIds.length) { setStageMode('3d'); toast(`Revealed ${selectedLayerSolidIds.length} selected solid(s) temporarily; dismiss the selection to restore the prior hidden state. Hidden solids still count in checks and quantities.`, 'info'); } else toast('Select a solid in 3D, Floor Layout, BOM or Cut list first.', 'info'); }} />}
                      {inspectorTab === 'palette' && <PalettePanel project={dp} analysis={a} state={state} onPlace={placeFromPalette} toast={toast} />}
                      {inspectorTab === 'requirements' && <RequirementsTab project={dp} analysis={a} runOps={runOps} toast={toast} />}
                      {inspectorTab === 'objects' && <ObjectsTab project={dp} runOps={runOps} selectedObjectId={selectedObjectId} setSelectedObjectId={setSelectedObjectId} />}
                      {inspectorTab === 'library' && (
                        <div className="inspector-body">
                          <div className="info-callout"><Info size={15} /><div>Save the selected module (or multiple selected modules) as a reusable assembly. Any project can then insert it — workbench → garage, shelving → shed, cabinet + bench → residential room.</div></div>
                          <div className="btn-row"><button className="btn btn-primary" onClick={() => openSaveAssembly()} disabled={!dp.design.nodes.length}><Save size={15} /> Save selected module as reusable assembly</button></div>
                          <div className="side-label in-panel">Reusable assemblies ({state.library.length})</div>
                          {state.library.length === 0 && <div className="empty-note">No saved assemblies yet. Select a module in Design, click <b>Save to library</b>, and it appears here and on the Reusable Library page.</div>}
                          {state.library.map((l: LibraryItem) => <div key={l.id} className="lib-row"><div><strong>{l.name}</strong><small>{l.dims.width.toFixed(1)} × {l.dims.depth.toFixed(1)} × {l.dims.height.toFixed(1)} in · {l.weightLb.toFixed(0)} lb · from {l.sourceProjectName}</small></div><button className="btn btn-ghost btn-sm" onClick={() => void insertLibrary(l)}><Plus size={13} /> Insert</button></div>)}
                          <div className="hint-line">Inserted assemblies are snapshots with fresh IDs, embedded geometry, parts, steps and clearances. They contribute to the same cut list, stock plan, shopping list and checks as native components.</div>
                        </div>
                      )}
                      {inspectorTab === 'selection' && <SelectionInspector selection={selection} project={dp} analysis={a} onSelect={setSelection} setInspectorTab={setInspectorTab} setResultsTab={(t) => setResultsTab(t)} setSelectedSolid={setSelectedSolidId} projectProgress={dp.progress} runOps={runOps} toast={toast} />}
                    </>
                  )}
                </div>
              </section>
              <section className={`stage ${stageMode === 'floor' ? 'floor-mode' : ''} ${resultsTab === 'roof' ? 'roof-mode' : ''}`} data-selected-solid={selectedSolidId ?? ''} data-roof-preset={roofViewPreset}>
                <div className="stage-bar">
                  <div className="seg view-seg"><button className={stageMode === '3d' ? 'on' : ''} onClick={() => setStageMode('3d')}><Boxes size={14} /> 3D view</button><button className={stageMode === 'plan' ? 'on' : ''} onClick={() => setStageMode('plan')}><MapPin size={14} /> Plan view</button><button className={stageMode === 'floor' ? 'on' : ''} onClick={() => { setStageMode('floor'); setInspectorCollapsed(true); setCompactPane('canvas'); }}><LayoutGrid size={14} /> Floor Layout</button>{dp.buildUp && <button className={stageMode === 'detail' ? 'on' : ''} onClick={() => setStageMode('detail')}><Ruler size={14} /> Section detail</button>}<button className={`view-action ${layersOpen ? 'on' : ''}`} onClick={() => setLayersOpen((v) => !v)} title="Open visual layer controls without leaving the stage"><Layers size={14} /> Layers{layerRender.hiddenCount > 0 ? ` (${layerRender.hiddenCount} hidden)` : ''}</button></div>
                  {a && <div className="stage-info"><span><Ruler size={13} /> Space {fmt(dp.space.width)} × {fmt(dp.space.depth)} × {fmt(dp.space.height)}</span><span><Weight size={13} /> {formatWeight(a.totals.estimatedWeightLb)}</span><span><Layers size={13} /> {a.scene.solids.length} solids</span><button className="link-btn" onClick={() => { setResultsTab('revisions'); }}><RotateCcw size={12} /> rev {dp.revisionNumber} history</button></div>}
                </div>
                <div className={`viewport mode-${stageMode}`}>
                  {!a ? <div className="vp-loading">{analysisError?<><AlertTriangle size={24}/><strong>Current analysis unavailable</strong><div>{analysisError}</div><button className="btn btn-primary" onClick={async()=>{await refresh();setAnalysisRetry(n=>n+1);}}>Refresh and retry</button></>:<><Loader2 size={28} className="spin" /><div>Building geometry, running clearance/load checks, packing stock and searching candidates…</div></>}</div> : (
                    <>
                      {stageMode === '3d' && (
                        <Viewport3D project={dp} analysis={a} selectedSolidId={selectedSolidId} selectedPartId={selection?.kind === 'part' ? selection.id : null} selectedUnitSolidIds={unitSolidIds} selectedPartContext={selection?.kind === 'unit' ? partIdFromUnit(selection.id) : null} hiddenSolidIds={effectiveHiddenSolidIds} opacityBySolid={layerRender.opacityBySolid} zoomRequest={zoomRequest} pose={mechanismPose} poseConflict={poseConflictNow} explode={explode} setExplode={setExplode} onPaletteDrop={onPaletteDrop3D} onSelectSolid={selectSolid} showClearances={showClearances} xray={xray} isolate={isolate} clipX={clipX} clipY={clipY} setShowClearances={setShowClearances} setXray={setXray} setIsolate={setIsolate} setClipX={setClipX} setClipY={setClipY} />
                      )}
                      {stageMode === 'plan' && (
                        <div className="plan-view" onClick={() => setStageMode('3d')} onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-buildworks-palette')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={(e) => { e.stopPropagation(); void onPlanDrop(e); }} title="Drop palette cards here to place at the pointer; click to return to 3D"><div className="plan-svg" dangerouslySetInnerHTML={{ __html: renderPlanSvg(dp!, a, { width: 1200, hiddenSolidIds: effectiveHiddenSolidIds, hiddenExistingIds: layerRender.hiddenExistingIds, opacityBySolid: layerRender.opacityBySolid, revealSolidIds: planRevealIds }) }} /></div>
                      )}
                      {stageMode === 'floor' && (
                        <FloorLayoutPanel key={`${dp.id}-${dp.revisionNumber}`} project={dp} analysis={a} previewing={!!preview} inventory={state.inventory} selectedUnitIds={selection?.kind === 'unit' ? (selection.unitIds?.length ? selection.unitIds : [selection.id]) : []} selectedSolidId={selection?.kind === 'solid' ? selectedSolidId : null} selectedPartId={selection?.kind === 'part' ? selection.id : null} onSelectUnit={selectUnit} onSelectStock={selectStock} onSelectPurchase={selectPurchase} toast={toast} defaultSplit={dp.envelope?.use === 'intermittent-workshop'} render3D={() => (
                          <Viewport3D project={dp} analysis={a} selectedSolidId={selectedSolidId} selectedPartId={selection?.kind === 'part' ? selection.id : null} selectedUnitSolidIds={unitSolidIds} selectedPartContext={selection?.kind === 'unit' ? partIdFromUnit(selection.id) : null} hiddenSolidIds={effectiveHiddenSolidIds} opacityBySolid={layerRender.opacityBySolid} zoomRequest={zoomRequest} pose={mechanismPose} poseConflict={poseConflictNow} explode={explode} setExplode={setExplode} onPaletteDrop={onPaletteDrop3D} onSelectSolid={selectSolid} showClearances={showClearances} xray={xray} isolate={isolate} clipX={clipX} clipY={clipY} setShowClearances={setShowClearances} setXray={setXray} setIsolate={setIsolate} setClipX={setClipX} setClipY={setClipY} />
                        )} />
                      )}
                      {stageMode === 'detail' && (
                        dp.buildUp && a.buildUp ? <div className="detail-view"><div className="detail-view-head"><div><strong>Dimensioned doorway buildup section — this is the computed result</strong><small>The analytical example has no 3D solids, so this real section replaces the empty-room viewport. Whole-room 3D is still one click away; use Build-up for locks, alternatives and edits.</small></div><div className="btn-row"><button className="btn btn-primary btn-sm" onClick={() => setResultsTab('buildup')}>Open Build-up controls</button><button className="btn btn-ghost btn-sm" onClick={() => setStageMode('3d')}>View 3D room</button></div></div><div className="detail-view-svg" dangerouslySetInnerHTML={{ __html: renderFloorBuildupSvg(dp, a) }} /></div> : <div className="empty-note big">This project has no computed buildup section. Use 3D, Plan or Floor Layout.</div>
                      )}
                    </>
                  )}
                  {layersOpen && a && (
                    <div className="stage-layers-drawer" role="dialog" aria-label="Layer visibility">
                      <div className="stage-drawer-head"><strong><Layers size={14} /> Layers — viewing only</strong><button className="icon-btn" title="Close layer drawer (Esc)" onClick={() => setLayersOpen(false)}><X size={15} /></button></div>
                      <LayerTreePanel project={dp} analysis={a} layerState={layerState} setLayerState={setLayerState} groupBy={layerGroupBy} setGroupBy={setLayerGroupBy} onZoom={(b) => { zoomLayer(b); setLayersOpen(false); }} selectedSolidIds={selectedLayerSolidIds} onRevealSelection={() => { setStageMode('3d'); toast('Selected solids are revealed temporarily; deselect to restore visibility.', 'info'); }} />
                    </div>
                  )}
                </div>
                <div className="results-dock">
                  <div className="results-tabs">
                    {([['validation', 'Validation', <ShieldAlert key="i" size={14} />, a ? a.counts.errors + a.counts.warnings : 0], ['bom', 'BOM view', <Layers key="i" size={14} />, a ? a.inventory.sheetBins.length + a.inventory.linearBins.length : 0], ['cutlist', 'Cut list', <ListChecks key="i" size={14} />, a?.inventory.totals.partsCount ?? 0], ['purchases', 'Purchases', <ShoppingCart key="i" size={14} />, a?.inventory.purchases.length ?? 0], ['stock', 'Stock plan', <Layers key="i" size={14} />, a ? a.inventory.sheetBins.length + a.inventory.linearBins.length : 0], ['assembly', 'Assembly', <ClipboardList key="i" size={14} />, a?.scene.steps.length ?? 0], ['operate', 'Operate', <Play key="i" size={14} />, a ? a.scene.motions.filter((m) => m.movingSolidIds?.length > 0 && (m.poseKind === 'translate' || m.poseKind === 'rotateY' || m.poseKind === 'rotateAxis')).length : 0], ...(a?.roof ? [['roof', 'Roof joint', <Ruler key="i" size={14} />, a.issues.filter((i) => /^roof\./.test(i.code) && i.severity === 'error').length] as [ResultsTab, string, ReactNode, number]] : []),
                    ...(a?.envelope ? [['envelope', 'Water & Heat', <Droplets key="i" size={14} />, a.envelope.issues.filter((i) => i.severity === 'error').length] as [ResultsTab, string, ReactNode, number]] : []), ['audit', 'Audit', <BadgeCheck key="i" size={14} />, 0], ...(hasShed ? [['shed', 'Shed solver', <Warehouse key="i" size={14} />, a?.shed?.candidates.length ?? 0] as [ResultsTab, string, ReactNode, number]] : []), ...(a?.connections?.length ? [['connections', 'Connections', <Wrench key="i" size={14} />, a.connections.length] as [ResultsTab, string, ReactNode, number]] : []), ...(a?.buildUp ? [['buildup', 'Build-up', <Layers key="i" size={14} />, 1] as [ResultsTab, string, ReactNode, number]] : []), ['buildlog', 'Build log', <ClipboardList key="i" size={14} />, journalCount], ['compare', 'Compare', <Sparkles key="i" size={14} />, 0], ['revisions', 'Revisions', <RotateCcw key="i" size={14} />, dp.revisionNumber]] as Array<[ResultsTab, string, ReactNode, number]>).map(([id, label, icon, count]) => (
                      <button key={id} className={resultsTab === id ? 'on' : ''} onClick={() => setResultsTab(id)}>{icon}<span>{label}</span><em className={id === 'validation' && a && a.counts.errors > 0 ? 'err' : ''}>{count}</em></button>
                    ))}
                    <span className="flex-spacer" />
                    {a && <button className="btn btn-ghost btn-sm deliverables-btn" title={a.deliverables.headline} onClick={() => toast(`${a.deliverables.headline} Suitable for: viewing=${a.deliverables.canView ? 'yes' : 'no'}, shopping draft=${a.deliverables.canDraftShopping ? 'yes' : 'no'}, verified shopping release=NO, fabrication release=NO, engineering review=${a.deliverables.engineeringReview}, construction=NO.`, 'info')}><Info size={13} /> Draft — not construction-ready</button>}
                  </div>
                  <div className="results-content">
                    {!a ? <div className="empty-note">Analysis pending…</div> : (
                      <>
                        {resultsTab === 'validation' && <ValidationTab analysis={a} filter={validationFilter} setFilter={setValidationFilter} onFocusIssue={focusIssue} noComponents={!dp.design.nodes.length&&!dp.buildUp} />}
                        {resultsTab === 'bom' && <BomViewPanel project={dp} analysis={a} selectedPartIds={bomSelectedPartIds} selectedUnitId={selection?.kind === 'unit' && !selection.stockId ? selection.id : null} onSelectPart={selectPart} onSelectUnit={(seg) => selectUnit(seg.unitId)} onOpenStock={() => setResultsTab('stock')} toast={toast} />}
                        {resultsTab === 'operate' && <MechanismsPanel project={dp} analysis={a} pose={mechanismPose} setPose={setMechanismPose} toast={toast} />}
                        {resultsTab === 'envelope' && <EnvelopePanel project={dp} analysis={a} runOps={runOps} startPreview={startPreview} toast={toast} />}
                        {resultsTab === 'roof' && <RoofJointPanel project={project!} analysis={freshAnalysis ?? a!} preview={preview} activePreset={roofViewPreset} onPreviewPitch={previewPitchValue} onCommitPitch={commitPitchValue} onDiscardPreview={discardPreview} onOps={runOps} onPreview={startPreview} onViewPreset={(preset) => applyRoofPreset(preset)} onSelectSide={(side, zoomRafter) => { if (zoomRafter) applyRoofPreset(side === 'left' ? 'rafter-left' : 'rafter-right'); }} toast={toast} />}
                        {resultsTab === 'audit' && <AuditPanel project={dp} analysis={a} previewing={!!preview} onFocusIssue={focusIssue} onSelectUnit={(id) => { selectUnit(id); setInspectorCollapsed(false); }} onSelectPart={(id) => { selectPart(id); setInspectorCollapsed(false); }} onPreview={startPreview} toast={toast} />}
                        {resultsTab === 'cutlist' && <CutListTab project={dp} analysis={a} previewing={!!preview} onSelectPart={selectPart} />}
                        {resultsTab === 'purchases' && <PurchasesTab project={dp} analysis={a} previewing={!!preview} catalog={state.catalog} runOps={runOps} onSelectPurchase={selectPurchase} onApplyInventory={applyInventory} onReconcile={reconcileTicks} applyingInventory={applyingInventory} toast={toast} />}
                        {resultsTab === 'stock' && <StockTab project={dp} analysis={a} onSelectBin={selectBin} selectedBinId={selection?.kind === 'bin' ? selection.id : null} />}
                        {resultsTab === 'assembly' && <AssemblyTab project={dp} analysis={a} runOps={runOps} onSelectPart={selectPart} />}
                        {resultsTab === 'shed' && <ShedTab project={dp} analysis={a} runOps={runOps} toast={toast} />}
                        {resultsTab === 'connections' && <ConnectionsPanel project={dp} analysis={a} onPreview={startPreview} toast={toast} />}
                        {resultsTab === 'buildup' && <BuildupPanel project={dp} analysis={a} runOps={runOps} toast={toast} />}
                        {resultsTab === 'buildlog' && <BuildLogPanel project={dp} analysis={a} onChanged={() => { void refresh(); }} toast={toast} />}
                        {resultsTab === 'compare' && <ComparePanel project={dp} analysis={a} onPreview={startPreview} toast={toast} />}
                        {resultsTab === 'revisions' && <RevisionsTab revisions={revisions} redo={redoStack} project={dp} onCreateFork={(rev) => void forkProject(rev)} onRestore={(rev) => void restoreRevision(rev)} />}
                      </>
                    )}
                  </div>
                </div>
              </section>
              {showConversation && !preview && (
                <ConversationPanel project={dp} state={state} provider={provider} onClose={() => setShowConversation(false)} onSend={handleSendChat} onOpenSettings={() => setModal({ type: 'provider' })} sending={chatSending} input={chatInput} setInput={text=>{if(chatRequestRef.current && text.trim()!==chatRequestRef.current.message)chatRequestRef.current=null;setChatInput(text);}} onClear={() => { if(window.confirm('Clear this project’s conversation history? Saved design revisions will remain.')) api(`/api/projects/${dp.id}/chat`, {method:'DELETE'}).then(()=>refresh()).catch(e=>toast((e as Error).message,'err')); }} />
              )}
            </div>
          </>
        )}
        {view === 'project' && !dp && <div className="empty-page"><h2>No project selected</h2><p>Create a new design to get started.</p><button className="btn btn-primary" onClick={() => setModal({ type: 'new' })}><Plus size={15} /> New design</button></div>}
        {view === 'inventory' && <InventoryPage state={state} refresh={refresh} toast={toast} onOpenModal={setModal} />}
        {view === 'catalog' && <CatalogPage state={state} refresh={refresh} toast={toast} onOpenModal={setModal} />}
        {view === 'library' && <LibraryPage state={state} activeProject={dp} insertLibrary={insertLibrary} refresh={refresh} toast={toast} onOpenSave={() => openSaveAssembly()} />}
        {view === 'exports' && <ExportsPage state={state} activeProject={preview ? undefined : project} onCreateExport={createExport} exporting={exporting} onOpenFolder={async (folder) => { try { await api(`/api/exports/${encodeURIComponent(folder)}/open`, { method: 'POST', body: {} }); } catch (e) { toast((e as Error).message, 'err'); } }} toast={toast} />}
      </main>

      {modal?.type === 'new' && <NewDesignModal onClose={() => setModal(null)} onCreate={createProject} />}
      {modal?.type === 'add-component' && dp && (
        <Modal title="Add a component — same engine for every category" onClose={() => setModal(null)} wide>
          <div className="add-comp-grid">
            {COMPONENTS.map((c) => (
              <button key={c.type} className="add-comp-card" disabled={dp.locked} onClick={async () => { const res = await runOps([{ op: 'addComponent', type: c.type }], `Add ${c.label}`); if (res) setModal(null); }}>
                <CatalogAvatar icon={c.icon} size={36} /><div><strong>{c.label}</strong><small>{c.family}</small><p>{c.description}</p></div><Plus size={16} />
              </button>
            ))}
          </div>
          <div className="hint-line">Components are placed at the space centre (wall-mounted tool walls at 48 in above the floor). Use the Design tab to set X/Z/elevation and parameters. Adding a second shed is blocked; duplicate other modules freely.</div>
        </Modal>
      )}
      {modal?.type === 'save-assembly' && dp && (
        <SaveAssemblyModal project={dp} analysis={a} initialNodeId={modal.nodeId} onClose={() => setModal(null)} onSaved={async (msg) => { await refresh(); setModal(null); toast(msg, 'ok'); setInspectorTab('library'); if (view === 'project') { /* keep */ } }} />
      )}
      {modal?.type === 'provider' && <ProviderModal provider={provider} onClose={() => setModal(null)} refresh={refresh} toast={toast} />}
      {modal?.type === 'add-inventory' && <AddInventoryModal state={state} onClose={() => setModal(null)} onAdded={async () => { await refresh(); toast('Stock added to inventory', 'ok'); }} />}
      {modal?.type === 'edit-catalog' && <CatalogEditModal item={modal.item} onClose={() => setModal(null)} onSaved={async () => { await refresh(); setModal(null); toast('Catalog item saved', 'ok'); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// More modal content
// ---------------------------------------------------------------------------
function SaveAssemblyModal({ project, analysis, initialNodeId, onClose, onSaved }: { project: Project; analysis: Analysis | null; initialNodeId?: string; onClose: () => void; onSaved: (msg: string) => Promise<void> }) {
  const [selected, setSelected] = useState<string[]>(initialNodeId ? [initialNodeId] : project.design.nodes[0] ? [project.design.nodes[0].id] : []);
  const [name, setName] = useState(initialNodeId ? project.design.nodes.find((n) => n.id === initialNodeId)?.name ?? '' : project.design.nodes[0]?.name ?? '');
  const [desc, setDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (id: string) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
  const save = async () => {
    setErr(null);
    if (!selected.length) { setErr('Select at least one top-level module.'); return; }
    if (!name.trim()) { setErr('Give the reusable assembly a name.'); return; }
    setSaving(true);
    try {
      const res = await api(`/api/projects/${project.id}/library`, { body: { nodeIds: selected, name: name.trim(), description: desc.trim() || undefined } });
      await onSaved(res.message);
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal title="Save as reusable assembly" onClose={onClose}>
      {!analysis && <div className="empty-note">Analysis must finish before saving an assembly snapshot.</div>}
      <div className="info-callout"><Info size={15} /><div>The snapshot captures the selected top-level modules with their geometry, parts, steps, moving envelopes and loads, normalized to their own footprint centre. Insert it into any larger project later; it is re-evaluated and collision/clearance/structural/stock checks run with everything combined.</div></div>
      <div className="side-label in-panel">Choose module(s) to include</div>
      <div className="pick-list">
        {project.design.nodes.map((n) => (
          <label key={n.id} className={`pick-row ${selected.includes(n.id) ? 'on' : ''}`}><input type="checkbox" checked={selected.includes(n.id)} onChange={() => toggle(n.id)} /><CatalogAvatar icon={n.kind === 'assembly' ? 'library' : getComponent(n.type)?.icon ?? 'plus'} size={28} /><div><strong>{n.name}</strong><small>{n.kind === 'assembly' ? `Reusable assembly snapshot (${n.assembly?.nodes.length ?? 0} nested modules)` : getComponent(n.type)?.label ?? n.type}</small></div></label>
        ))}
        {project.design.nodes.length === 0 && <div className="empty-note">This project has no modules to save.</div>}
      </div>
      <label className="field"><span>Reusable assembly name</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Modular workbench 72 in with drawers + cabinet" /></label>
      <label className="field"><span>Description / notes (optional)</span><textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Intended use, assembly notes, revision context…" /></label>
      <div className="hint-line">{selected.length} module(s) selected. Selected module(s): {project.design.nodes.filter((n) => selected.includes(n.id)).map((n) => n.name).join(' + ') || '—'}.</div>
      {err && <div className="test-result err"><AlertTriangle size={15} /><div>{err}</div></div>}
      <div className="btn-row"><button className="btn btn-primary" onClick={() => void save()} disabled={saving || !analysis}>{saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save reusable assembly</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

function AddInventoryModal({ state, onClose, onAdded }: { state: any; onClose: () => void; onAdded: () => Promise<void> }) {
  const [key, setKey] = useState(state.catalog.find((c: any) => c.kind === 'sheet')?.itemKey ?? state.catalog[0]?.itemKey ?? '');
  const [qty, setQty] = useState('1'); const [cost, setCost] = useState(''); const [loc, setLoc] = useState(''); const [err, setErr] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  const item = state.catalog.find((c: any) => c.itemKey === key);
  const add = async () => {
    setErr(null);
    if (!item) { setErr('Choose a catalog item.'); return; }
    if (!Number.isFinite(Number(qty)) || Number(qty) < 0) { setErr('Quantity must be zero or positive.'); return; }
    setSaving(true);
    try {
      const base: any = { id: `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, kind: item.kind, itemKey: item.kind === 'item' ? item.itemKey : (item.variantOf ?? item.itemKey), name: item.name, qty: Number(qty), unitCost: cost.trim() !== '' ? Number(cost) : item.price ?? 0, location: loc.trim() || undefined };
      if (item.kind === 'sheet') Object.assign(base, { material: item.material, thickness: item.thickness, nominalWidth: item.nominalWidth ?? item.width ?? 48, nominalLength: item.nominalLength ?? item.length ?? 96, actualWidth: item.actualWidth ?? item.width ?? 48, actualLength: item.actualLength ?? item.length ?? 96 });
      if (item.kind === 'linear') Object.assign(base, { material: item.material, nominal: item.nominal, thickness: item.thickness, width: item.width, length: item.length });
      if (item.kind === 'item') Object.assign(base, { unit: item.unit });
      const next = [...state.inventory, base];
      await api('/api/inventory', { method: 'PUT', body: { inventory: next } });
      await onAdded(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal title="Add stock from purchase catalog" onClose={onClose}>
      <div className="info-callout"><Info size={15} /><div>Pick an item you already own. You can then adjust the quantity, measured actual dimensions and replacement value in the inventory table. “Add from catalog” creates stock with the catalog's dimensions; edit actual width/length if your panels are undersized or cut down.</div></div>
      <SelectField label="Catalog item" value={key} options={state.catalog.map((c: any) => ({ value: c.itemKey, label: `${c.kind.toUpperCase()} · ${c.name}` }))} onChange={setKey} />
      {item && <div className="sel-note">{item.kind === 'sheet' ? `Actual ${item.actualWidth ?? item.width} × ${item.actualLength ?? item.length} in, ${item.material} ${item.thickness} in thick` : item.kind === 'linear' ? `${item.material} ${item.nominal}, ${item.width}×${item.thickness}×${item.length} in` : `${item.unit} · ${item.name}`} · reference price {money(item.price)} ({item.priceConfidence})</div>}
      <div className="grid-3">
        <label className="field"><span>Quantity</span><input type="number" min={0} value={qty} onChange={(e) => setQty(e.target.value)} /></label>
        <label className="field"><span>Unit replacement value ($)</span><input type="number" min={0} step="0.01" value={cost} placeholder={item?.price !== null && item?.price !== undefined ? String(item.price) : 'unknown'} onChange={(e) => setCost(e.target.value)} /></label>
        <label className="field"><span>Location</span><input type="text" value={loc} placeholder="Rack A / Bin H-12" onChange={(e) => setLoc(e.target.value)} /></label>
      </div>
      {err && <div className="test-result err"><AlertTriangle size={15} /><div>{err}</div></div>}
      <div className="btn-row"><button className="btn btn-primary" onClick={() => void add()} disabled={saving}>{saving ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Add to shop inventory</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

function CatalogEditModal({ item, onClose, onSaved }: { item?: PurchaseCatalogItem; onClose: () => void; onSaved: () => Promise<void> }) {
  const blank: PurchaseCatalogItem = { itemKey: '', kind: 'item', name: '', department: 'Hardware', supplier: 'Manual entry', sourceUrl: '', productNumber: '', price: null, priceConfidence: 'unknown', priceVerifiedAt: null, availability: 'unknown', availabilityCheckedAt: null, packQty: 1, packLabel: 'each', unit: 'each', capacityLb: 0, notes: 'Manual catalog entry — verify details' };
  const [f, setF] = useState<PurchaseCatalogItem>({ ...blank, ...(item ?? {}) });
  const [err, setErr] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  const set = (patch: Partial<PurchaseCatalogItem>) => setF((x) => ({ ...x, ...patch }));
  const save = async () => {
    setErr(null);
    if (!f.itemKey.trim()) { setErr('Item key is required (letters, digits, dashes).'); return; }
    if (!f.name.trim()) { setErr('Name is required.'); return; }
    if (f.price !== null && f.price !== undefined && (!Number.isFinite(Number(f.price)) || Number(f.price) < 0)) { setErr('Price must be zero or positive, or blank for unknown.'); return; }
    if (!/^https?:\/\//i.test(f.sourceUrl ?? '') && (f.sourceUrl ?? '').trim() !== '') { setErr('Source URL must start with http:// or https://.'); return; }
    setSaving(true);
    try {
      const body: any = { ...f, itemKey: f.itemKey.trim(), price: f.price === null || (f.price as any) === '' ? null : Number(f.price), packQty: Math.max(1, Number(f.packQty) || 1), capacityLb: f.capacityLb ? Number(f.capacityLb) : undefined, thickness: f.thickness ? Number(f.thickness) : undefined, length: f.length ? Number(f.length) : undefined, width: f.width ? Number(f.width) : undefined, actualWidth: f.actualWidth ? Number(f.actualWidth) : undefined, actualLength: f.actualLength ? Number(f.actualLength) : undefined, nominalWidth: f.nominalWidth ? Number(f.nominalWidth) : undefined, nominalLength: f.nominalLength ? Number(f.nominalLength) : undefined, availabilityCheckedAt: f.availability !== 'unknown' ? new Date().toISOString() : f.availabilityCheckedAt ?? null };
      if (body.price !== null && body.priceConfidence === 'unknown') body.priceConfidence = 'estimate';
      await api('/api/catalog', { body: { item: body } });
      await onSaved();
    } catch (e) { setErr((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal title={item ? `Edit catalog item — ${item.name}` : 'Add custom catalog item'} onClose={onClose}>
      <div className="info-callout"><Info size={15} /><div>Manual edits are marked “edited” and never claim live verification. Prices you enter are treated as your own estimates unless you mark them “verified” after checking the store; setting a price never changes availability automatically. Changing dimensions/thickness/capacity here reruns every project's fit, allocation, and capacity checks.</div></div>
      <div className="grid-2">
        <TextField live label="Item key (stable identifier used by components)" value={f.itemKey} onCommit={(v) => set({ itemKey: v })} />
        <SelectField label="Kind" value={f.kind} options={[{ value: 'item', label: 'Hardware / consumable / item' }, { value: 'sheet', label: 'Sheet goods' }, { value: 'linear', label: 'Dimensional lumber' }]} onChange={(v) => set({ kind: v as any })} />
        <TextField live label="Name" value={f.name} onCommit={(v) => set({ name: v })} />
        <TextField live label="Department (store checklist grouping)" value={f.department} onCommit={(v) => set({ department: v })} />
        <TextField live label="Supplier" value={f.supplier} onCommit={(v) => set({ supplier: v })} />
        <TextField live label="Store" value={f.store ?? ''} placeholder="Store / market" onCommit={(v) => set({ store: v })} />
        <TextField live label="Product number" value={f.productNumber ?? ''} onCommit={(v) => set({ productNumber: v })} help="Leave blank if not confirmed — flagged in shopping completeness" />
        <TextField live label="Source URL" value={f.sourceUrl ?? ''} onCommit={(v) => set({ sourceUrl: v })} />
        <TextField live label="Price (USD, blank = unknown)" value={f.price === null || f.price === undefined ? '' : String(f.price)} onCommit={(v) => set({ price: v.trim() === '' ? null : Number(v) })} />
        <SelectField label="Price confidence" value={f.priceConfidence} options={[{ value: 'unknown', label: 'Unknown' }, { value: 'estimate', label: 'Estimate / sample / manual estimate' }, { value: 'verified', label: 'Verified from store/source' }]} onChange={(v) => set({ priceConfidence: v as any, priceVerifiedAt: v === 'verified' ? new Date().toISOString().slice(0, 10) : f.priceVerifiedAt ?? null })} />
        <SelectField label="Availability" value={f.availability} options={[{ value: 'unknown', label: 'Unknown — needs confirmation' }, { value: 'in-stock', label: 'Checked: in stock' }, { value: 'limited', label: 'Checked: limited' }, { value: 'unavailable', label: 'Checked: unavailable' }]} onChange={(v) => set({ availability: v as any })} />
        <TextField live label="Unit" value={f.unit} onCommit={(v) => set({ unit: v })} />
        <NumberField live label="Pack quantity" value={f.packQty} min={1} onCommit={(v) => set({ packQty: v })} />
        <TextField live label="Pack label" value={f.packLabel ?? ''} onCommit={(v) => set({ packLabel: v })} />
        <NumberField live label="Load capacity" unit="lb" value={f.capacityLb ?? 0} min={0} onCommit={(v) => set({ capacityLb: v || undefined })} />
        {f.kind === 'sheet' && <>
          <TextField live label="Sheet material key" value={String(f.material ?? 'plywood')} onCommit={(v) => set({ material: v as any })} help="plywood, plywood-ext, osb, mdf, melamine, hardboard" />
          <NumberField live label="Thickness (actual, in)" value={f.thickness ?? 0.75} min={0} step={0.0625} onCommit={(v) => set({ thickness: v })} />
          <NumberField live label="Nominal width" value={f.nominalWidth ?? f.width ?? 48} onCommit={(v) => set({ nominalWidth: v, width: v })} />
          <NumberField live label="Nominal length" value={f.nominalLength ?? f.length ?? 96} onCommit={(v) => set({ nominalLength: v, length: v })} />
          <NumberField live label="Actual width" value={f.actualWidth ?? f.nominalWidth ?? f.width ?? 48} onCommit={(v) => set({ actualWidth: v })} help="Measured or published panel size" />
          <NumberField live label="Actual length" value={f.actualLength ?? f.nominalLength ?? f.length ?? 96} onCommit={(v) => set({ actualLength: v })} />
        </>}
        {f.kind === 'linear' && <>
          <TextField live label="Material key" value={String(f.material ?? 'lumber')} onCommit={(v) => set({ material: v as any })} help="lumber, treated-lumber, cedar" />
          <TextField live label="Nominal trade size" value={f.nominal ?? '2x4'} onCommit={(v) => set({ nominal: v })} />
          <NumberField live label="Actual thickness" value={f.thickness ?? 1.5} step={0.25} onCommit={(v) => set({ thickness: v })} />
          <NumberField live label="Actual width" value={f.width ?? 3.5} step={0.25} onCommit={(v) => set({ width: v })} />
          <NumberField live label="Length" unit="in" value={f.length ?? 96} min={1} onCommit={(v) => set({ length: v })} />
        </>}
        <SelectField label="Substitution group (optional)" value={f.substitutionGroup ?? ''} options={[{ value: '', label: '— none —' }, ...Array.from(new Set([f.substitutionGroup, 'drawer-slide', 'caster-set', 'drawer-pull', 'cabinet-hinge', 'utility-hinge', 'utility-pull', 'lumber-2x4-96', 'shed-door'].filter(Boolean))).map((g) => ({ value: g as string, label: g as string }))]} onChange={(v) => set({ substitutionGroup: v || undefined })} />
      </div>
      <label className="field"><span>Notes / coverage / grade / treatment / exposure</span><textarea rows={2} value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></label>
      {err && <div className="test-result err"><AlertTriangle size={15} /><div>{err}</div></div>}
      <div className="btn-row"><button className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save catalog item</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}
