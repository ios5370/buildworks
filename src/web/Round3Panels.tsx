import { Readiness } from './Readiness';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Download, Expand, Footprints, Info, Layers, Maximize2, Minus, Plus, Ruler,
  Search, SplitSquareHorizontal, ThermometerSun, Droplets, Wind, X,
} from 'lucide-react';
import type { Analysis, EnvelopeConfig, EnvelopeDefectCode, EnvelopeLayer, InventoryItem, Project, ValidationIssue } from '../engine/types';
import { assessStaging, buildFloorLayout, floorLayoutSvgDims, renderFloorLayoutSvg, type FloorItem } from '../engine/floorLayout';
import type { EnvelopePresetKey } from '../engine/envelope';
import { api } from './api';
import { buildLayerModel, captureHiddenSnapshot, searchLayerModel, type LayerGroupBy, type LayerModel, type LayerNode } from '../engine/layers';

const nf = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '') || '0';
function storageGet<T>(k: string, fallback: T): T { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; } }
function storageSet(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 500);
}

/** Minimal single-page PDF embedding one JPEG image (no external dependency). */
function buildSinglePageJpegPdf(jpeg: Uint8Array, imgW: number, imgH: number, title: string): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let length = 0;
  const push = (u: Uint8Array | string) => { const b = typeof u === 'string' ? enc.encode(u) : u; parts.push(b); length += b.length; };
  const addObj = (body: string, stream?: Uint8Array) => {
    offsets.push(length);
    push(body + (stream ? `\nstream\n` : '\n'));
    if (stream) { push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  const pageW = Math.max(72, Math.round(imgW / 2)), pageH = Math.max(72, Math.round(imgH / 2)); // points at 144 dpi
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  addObj('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  addObj('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  addObj(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  addObj(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\n`, jpeg);
  const content = enc.encode(`q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`);
  addObj(`5 0 obj\n<< /Length ${content.length} >>\n`, content);
  const titleHex = 'FEFF' + Array.from(title).map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase();
  addObj(`6 0 obj\n<< /Title <${titleHex}> /Producer (BuildWorks) >>\nendobj\n`);
  const xrefPos = length;
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

// ---------------------------------------------------------------------------
// Floor Layout — one interactive true-scale master picture
// ---------------------------------------------------------------------------
export function FloorLayoutPanel({ project, analysis, inventory, selectedUnitIds, selectedSolidId, selectedPartId, onSelectUnit, onSelectStock, onSelectPurchase, toast, render3D, defaultSplit, previewing = false }: {
  project: Project; analysis: Analysis; inventory: InventoryItem[];
  selectedUnitIds: string[]; selectedSolidId: string | null; selectedPartId: string | null;
  onSelectUnit: (unitId: string) => void; onSelectStock: (stockId: string, unitIds: string[], partIds: string[]) => void; onSelectPurchase: (itemKey: string) => void;
  toast: (m: string, k?: string) => void; render3D?: () => React.ReactNode; defaultSplit?: boolean; previewing?: boolean;
}) {
  const layout = useMemo(() => buildFloorLayout(project, analysis, inventory), [project.id, project.revisionNumber, analysis, inventory]);
  const scale = 4.2;
  const dims = useMemo(() => floorLayoutSvgDims(layout, { scalePxPerIn: scale }), [layout]);
  const svg = useMemo(() => renderFloorLayoutSvg(layout, { scalePxPerIn: scale }), [layout]);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.5);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({ purchase: true, stock: true, doors: true, packages: true });
  const [split, setSplit] = useState(() => { const saved = storageGet<boolean | null>(`bw-floor-split-${project.id}`, null); return saved === null || saved === undefined ? !!defaultSplit : !!saved; });
  const [full, setFull] = useState(false);
  useEffect(() => { storageSet(`bw-floor-split-${project.id}`, split); }, [split, project.id]);
  const [minimapPinned, setMinimapPinned] = useState(false);
  const [fitZoom, setFitZoom] = useState(0.1);
  const [splitPct, setSplitPct] = useState(() => storageGet(`bw-floor-splitpct-${project.id}`, 42));
  const [selStock, setSelStock] = useState<string | null>(null);
  const [stage, setStage] = useState<{ w: number; d: number }>(() => storageGet(`bw-stage-${project.id}`, { w: 240, d: 240 }));
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; pointerId: number; target: Element | null } | null>(null);

  // Active units: explicit unit selection first; otherwise reverse-map a selected 3D solid/part to its exact cut unit(s).
  const allPieces = useMemo(() => layout.items.flatMap((it) => it.pieces.map((p) => ({ p, item: it }))), [layout]);
  const activeUnits = useMemo(() => {
    const explicit = new Set(selectedUnitIds);
    if (explicit.size) return allPieces.filter((x) => explicit.has(x.p.unitId));
    if (selectedSolidId) {
      const bySolid = allPieces.filter((x) => x.p.solidIds.includes(selectedSolidId));
      if (bySolid.length) return bySolid;
    }
    if (selectedPartId) return allPieces.filter((x) => x.p.partId === selectedPartId);
    return [];
  }, [allPieces, selectedUnitIds, selectedSolidId, selectedPartId]);
  const activeUnitSet = useMemo(() => new Set(activeUnits.map((u) => u.p.unitId)), [activeUnits]);
  const activeStockId = activeUnits.length && activeUnits.every((u) => u.item.id === activeUnits[0].item.id) ? activeUnits[0].item.id : null;

  const fitAll = useCallback(() => {
    const el = stageRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const z = Math.min((r.width - 16) / dims.width, (r.height - 16) / dims.height);
    const zz = Math.max(0.06, z);
    setFitZoom(zz);
    setZoom(zz);
    setPan({ x: (r.width - dims.width * zz) / 2, y: (r.height - dims.height * zz) / 2 });
  }, [dims.width, dims.height]);

  useLayoutEffect(() => { fitAll(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [layout.fingerprint, split, full]);
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const ro = new ResizeObserver(() => { /* keep current view on resize; Fit All is one click */ });
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    const el = stageRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = clientX - r.left, cy = clientY - r.top;
    setZoom((z) => {
      const nz = Math.max(0.04, Math.min(8, z * factor));
      setPan((p) => ({ x: cx - ((cx - p.x) / z) * nz, y: cy - ((cy - p.y) / z) * nz }));
      return nz;
    });
  }, []);

  const zoomCenter = (factor: number) => { const el = stageRef.current; if (!el) return; const r = el.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor); };

  const focusItem = useCallback((item: FloorItem, minZoom = 1.3) => {
    const el = stageRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const z = Math.max(minZoom, Math.min(3.2, Math.min((r.width - 40) / (item.w * dims.scale + 20), (r.height - 40) / (item.h * dims.scale + 20))));
    const cxp = dims.margin + (item.x + item.w / 2) * dims.scale, cyp = dims.margin + dims.headerH + (item.y + item.h / 2) * dims.scale;
    setZoom(z); setPan({ x: r.width / 2 - cxp * z, y: r.height / 2 - cyp * z });
  }, [dims]);

  // When a 3D solid / part is selected in reverse, zoom to its own stock sheet/board and operation.
  const prevReverseKey = useRef('');
  useEffect(() => {
    const key = `${selectedSolidId ?? ''}|${selectedPartId ?? ''}`;
    if (key === prevReverseKey.current) return;
    prevReverseKey.current = key;
    if ((selectedSolidId || selectedPartId) && activeUnits.length) {
      const first = activeUnits[0];
      focusItem(first.item);
      setSelStock(null);
    }
  }, [selectedSolidId, selectedPartId, activeUnits, focusItem]);

  // Apply selection/filter/search CSS classes to the engine-rendered SVG DOM.
  useEffect(() => {
    const root = canvasRef.current; if (!root) return;
    const svgEl = root.querySelector('svg'); if (!svgEl) return;
    // Put the selection state class on the .ll-canvas wrapper (CSS dims non-selected pieces via .ll-canvas.ll-has-sel).
    root.classList.toggle('ll-has-sel', activeUnitSet.size > 0);
    const q = query.trim().toLowerCase();
    let selectedStockBin: string | null = null;
    const piecesByItem = new Map<string, FloorItem>();
    const unitToItem = new Map<string, FloorItem>();
    for (const it of layout.items) {
      piecesByItem.set(it.id, it);
      for (const p of it.pieces) unitToItem.set(p.unitId, it);
    }
    if (activeUnits.length) {
      const it0 = activeUnits[0].item;
      selectedStockBin = it0.id;
    }
    if (selStock) selectedStockBin = selStock;
    root.querySelectorAll<SVGGElement>('g.ll-item').forEach((g) => {
      const itemId = g.getAttribute('data-floor-item') ?? '';
      const kind = g.getAttribute('data-item-kind') ?? '';
      const source = g.getAttribute('data-item-source') ?? '';
      const item = piecesByItem.get(itemId);
      let visible = true;
      if ((kind === 'sheet' || kind === 'linear' || kind === 'door') && source === 'purchase' && !filters.purchase) visible = false;
      if ((kind === 'sheet' || kind === 'linear') && source === 'inventory' && !filters.stock) visible = false;
      if (kind === 'door' && !filters.doors) visible = false;
      if (kind === 'package' && !filters.packages) visible = false;
      if (q) {
        const hay = `${item?.label ?? ''} ${item?.sublabel ?? ''} ${item?.stockId ?? ''} ${item?.itemKey ?? ''} ${item?.pieces.map((p) => `${p.label} ${p.description} ${p.unitId}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) visible = false;
      }
      g.classList.toggle('ll-hidden', !visible);
      g.classList.toggle('ll-stock-selected', !!selectedStockBin && itemId === selectedStockBin && item?.kind !== 'package');
      g.classList.toggle('ll-package-selected', !!item?.itemKey && selectedPartId === item.itemKey);
    });
    root.querySelectorAll<SVGGElement>('g[data-floor-unit]').forEach((g) => {
      const uid = g.getAttribute('data-floor-unit') ?? '';
      g.classList.toggle('ll-selected', activeUnitSet.has(uid));
      g.classList.toggle('ll-match', !!q && !!unitToItem.get(uid) && `${unitToItem.get(uid)!.label} ${unitToItem.get(uid)!.sublabel} ${unitToItem.get(uid)!.pieces.map((p) => `${p.label} ${p.description} ${p.unitId}`).join(' ')}`.toLowerCase().includes(q));
    });
  }, [svg, activeUnitSet, activeUnits, filters, query, selStock, selectedPartId, layout]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    // Pointer capture retargets later pointer events to the stage, so remember the real element under
    // the initial press for click selection (pieces, stock outlines, packages).
    dragRef.current = { x: e.clientX, y: e.clientY, tx: pan.x, ty: pan.y, moved: false, pointerId: e.pointerId, target: (e.target as Element | null) ?? null };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setPan({ x: d.tx + dx, y: d.ty + dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current; dragRef.current = null;
    if (!d || d.moved) return;
    const target = (d.target ?? (e.target as Element));
    if (!target || typeof (target as Element).closest !== 'function') return;
    const unitEl = target.closest('[data-floor-unit]');
    const itemEl = target.closest('[data-floor-item]');
    if (unitEl) {
      const uid = unitEl.getAttribute('data-floor-unit') ?? '';
      setSelStock(null);
      onSelectUnit(uid);
      return;
    }
    if (itemEl) {
      const item = layout.items.find((it) => it.id === itemEl.getAttribute('data-floor-item'));
      if (!item) return;
      if (item.kind === 'sheet' || item.kind === 'linear') {
        // Clicking the stock outline selects every physical descendant piece of that exact stock copy.
        const unitIds = item.pieces.map((p) => p.unitId).filter((id) => id && !id.startsWith('remnant') && !/^stock:/.test(id));
        const partIds = Array.from(new Set(item.pieces.map((p) => p.partId)));
        setSelStock(item.id);
        if (item.stockId) onSelectStock(item.stockId, unitIds, partIds);
      } else if (item.itemKey) {
        onSelectPurchase(item.itemKey);
      }
    } else {
      setSelStock(null);
    }
  };
  // Native non-passive wheel listener: React's synthetic onWheel is passive, so preventDefault there logs an error.
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const handler = (e: WheelEvent) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12); };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [zoomAt]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 60;
    if (e.key === '+' || e.key === '=') { zoomCenter(1.2); e.preventDefault(); }
    else if (e.key === '-') { zoomCenter(1 / 1.2); e.preventDefault(); }
    else if (e.key === '0') { fitAll(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { setPan((p) => ({ ...p, x: p.x + step })); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { setPan((p) => ({ ...p, x: p.x - step })); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setPan((p) => ({ ...p, y: p.y + step })); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { setPan((p) => ({ ...p, y: p.y - step })); e.preventDefault(); }
    else if (e.key === 'Escape' && full) { setFull(false); }
  };
  useEffect(() => {
    if (!full) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [full]);

  const assessment = useMemo(() => assessStaging(layout, stage.w, stage.d), [layout, stage.w, stage.d]);
  const setStageSize = (w: number, d: number) => { setStage({ w, d }); storageSet(`bw-stage-${project.id}`, { w, d }); };
  const fileBase = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project'}-r${project.revisionNumber}-floor-layout`;

  const exportSvg = () => { downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${fileBase}.svg`); toast(`Downloaded ${fileBase}.svg — same scene, standalone vector`, 'ok'); };
  const rasterize = async (): Promise<{ canvas: HTMLCanvasElement; imgW: number; imgH: number }> => {
    const baseW = dims.width, baseH = dims.height;
    const maxDim = 7000; // keeps browser canvas memory bounded while exceeding print resolution for ordinary jobs
    const ratio = Math.min(2, maxDim / Math.max(baseW, baseH), Math.sqrt(28_000_000 / (baseW * baseH)));
    const outW = Math.max(600, Math.round(baseW * ratio)), outH = Math.max(400, Math.round(baseH * ratio));
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image(); img.decoding = 'async';
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('Could not rasterize floor layout SVG.')); img.src = url; });
      const canvas = document.createElement('canvas'); canvas.width = outW; canvas.height = outH;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas 2D unavailable.');
      ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, 0, 0, outW, outH);
      return { canvas, imgW: outW, imgH: outH };
    } finally { URL.revokeObjectURL(url); }
  };
  const exportPng = async () => {
    try {
      const { canvas, imgW, imgH } = await rasterize();
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'));
      if (!blob) throw new Error('PNG encoding failed.');
      downloadBlob(blob, `${fileBase}.png`); toast(`Downloaded ${fileBase}.png (${imgW} × ${imgH} px, same scene)`, 'ok');
    } catch (e) { toast(`PNG export failed: ${(e as Error).message}`, 'err'); }
  };
  const exportPdf = async () => {
    try {
      const { canvas, imgW, imgH } = await rasterize();
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/jpeg', 0.92));
      if (!blob) throw new Error('JPEG encoding failed.');
      const pdf = buildSinglePageJpegPdf(new Uint8Array(await blob.arrayBuffer()), imgW, imgH, `${project.name} rev ${project.revisionNumber} master floor layout`);
      downloadBlob(pdf, `${fileBase}.pdf`); toast(`Downloaded ${fileBase}.pdf — single large-format page, same scene`, 'ok');
    } catch (e) { toast(`PDF export failed: ${(e as Error).message}`, 'err'); }
  };

  const mapW = 190, mapScale = mapW / dims.width, mapH = Math.max(60, Math.round(dims.height * mapScale));
  const stageRect = stageRef.current?.getBoundingClientRect();
  const viewInMap = stageRect ? { x: (-pan.x / zoom) * mapScale, y: (-pan.y / zoom) * mapScale, w: (stageRect.width / zoom) * mapScale, h: (stageRect.height / zoom) * mapScale } : null;
  const matchedCount = query.trim() ? allPieces.filter(({ p }) => `${p.label} ${p.description} ${p.unitId}`.toLowerCase().includes(query.trim().toLowerCase())).length : 0;
  // Minimap auto-collapses when everything is already visible (Fit All); it appears when zoomed in, or can be pinned.
  const showMinimap = minimapPinned || zoom > fitZoom * 1.05;
  const startSplitDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const host = (e.currentTarget as HTMLElement).parentElement; if (!host) return;
    const rect = host.getBoundingClientRect();
    const move = (ev: PointerEvent) => { const pct = Math.min(72, Math.max(24, ((rect.right - ev.clientX) / rect.width) * 100)); setSplitPct(Math.round(pct)); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setSplitPct((p) => { storageSet(`bw-floor-splitpct-${project.id}`, p); return p; }); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  return (
    <div className={`ll-wrap ${full ? 'll-fullscreen' : ''} ${split ? 'll-split' : ''}`} data-floor-layout-ready="1" data-floor-revision={layout.revisionNumber}>
      <div className="ll-toolbar">
        <div className="ll-title"><Layers size={15} /><strong>Floor Layout</strong><span className="pill subtle">ONE picture · one true scale</span><span className="muted small">rev {layout.revisionNumber} · {layout.counts.measuredItems} measured · {layout.counts.unscaledItems} unscaled icons</span></div>
        <div className="ll-search"><Search size={13} /><input type="text" placeholder="Search pieces, stock ID, part, package… (e.g. P017-1, worktop, drip edge)" value={query} onChange={(e) => setQuery(e.target.value)} />{query && <button className="icon-btn xs" onClick={() => setQuery('')} title="Clear search"><X size={12} /></button>}</div>
        <div className="ll-actions">
          <button className="btn btn-ghost btn-sm" onClick={fitAll} title="Fit all (keyboard 0)"><Maximize2 size={13} /> Fit all</button>
          <button className="icon-btn sm" onClick={() => zoomCenter(1.2)} title="Zoom in (+)"><Plus size={14} /></button>
          <button className="icon-btn sm" onClick={() => zoomCenter(1 / 1.2)} title="Zoom out (-)"><Minus size={14} /></button>
          <span className="ll-zoom-label" title="Always true scale: zooming never changes relative geometry">{Math.round(zoom * 100)}%</span>
          <button className={`btn btn-ghost btn-sm ${split ? 'on' : ''}`} onClick={() => setSplit((v) => !v)} title="Side-by-side 3D view"><SplitSquareHorizontal size={13} /> 3D</button>
          {!full ? <button className="icon-btn sm" onClick={() => setFull(true)} title="Full screen"><Expand size={14} /></button> : <button className="icon-btn sm" onClick={() => setFull(false)} title="Exit full screen (Esc)"><X size={14} /></button>}
          <button className="btn btn-ghost btn-sm" onClick={exportSvg} title="Download the same scene as one standalone SVG"><Download size={13} /> SVG</button>
          <button className="btn btn-ghost btn-sm" onClick={() => void exportPng()} title="Download a high-resolution PNG of the same scene"><Download size={13} /> PNG</button>
          <button className="btn btn-ghost btn-sm" onClick={() => void exportPdf()} title="Download a single large-format PDF page of the same scene"><Download size={13} /> PDF</button>
          {!previewing && <a className="btn btn-ghost btn-sm" href={`/api/projects/${project.id}/floor-layout/tiled?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(analysis.inputFingerprint ?? "")}`} target="_blank" rel="noreferrer" title="Print the same true-scale scene across overlapping letter pages"><Download size={13} /> Tiled pages</a>}
        </div>
      </div>
      <div className="ll-filterbar">
        <span className="muted small">Show:</span>
        <label className="ll-chip"><input type="checkbox" checked={filters.purchase} onChange={(e) => setFilters((f) => ({ ...f, purchase: e.target.checked }))} /> Purchased measured</label>
        <label className="ll-chip"><input type="checkbox" checked={filters.stock} onChange={(e) => setFilters((f) => ({ ...f, stock: e.target.checked }))} /> Shop stock</label>
        <label className="ll-chip"><input type="checkbox" checked={filters.doors} onChange={(e) => setFilters((f) => ({ ...f, doors: e.target.checked }))} /> Doors/assemblies</label>
        <label className="ll-chip"><input type="checkbox" checked={filters.packages} onChange={(e) => setFilters((f) => ({ ...f, packages: e.target.checked }))} /> Packages (unscaled strip)</label>
        {query && <span className="pill subtle">{matchedCount} piece match(es) for “{query}”</span>}
        {activeUnits.length > 0 && <span className="pill selected-pill">Selected: {activeUnits.slice(0, 4).map((u) => u.p.label).join(', ')}{activeUnits.length > 4 ? ` +${activeUnits.length - 4}` : ''} · related hardware/steps shown in 3D + Selection</span>}
        <span className="flex-spacer" />
        <label className="ll-chip" title="Auto-collapses when Fit All already shows everything; appears when zoomed in, or pin it here"><input type="checkbox" checked={minimapPinned} onChange={(e) => setMinimapPinned(e.target.checked)} /> Pin minimap {showMinimap ? '(visible)' : '(auto-collapsed)'}</label>
      </div>
      <div className="ll-body">
        <div className="ll-stage-wrap">
          <div ref={stageRef} className="ll-stage" tabIndex={0} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onKeyDown={onKeyDown} aria-label="Master floor layout canvas. Arrow keys pan, plus/minus zoom, 0 fits all. Click a cut piece to select it; click a stock outline to select all its pieces.">
            <div ref={canvasRef} className="ll-canvas" style={{ width: dims.width, height: dims.height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }} dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
          {showMinimap && (
            <div className="ll-minimap" style={{ width: mapW + 8 }} title="Minimap — click or drag to move the view">
              <svg width={mapW} height={mapH} viewBox={`0 0 ${dims.width} ${dims.height}`} onClick={(e) => { const el = stageRef.current; if (!el) return; const r = el.getBoundingClientRect(); const mr = e.currentTarget.getBoundingClientRect(); const mx = ((e.clientX - mr.left) / mr.width) * dims.width, my = ((e.clientY - mr.top) / mr.height) * dims.height; setPan({ x: r.width / 2 - mx * zoom, y: r.height / 2 - my * zoom }); }}>
                <rect x="0" y="0" width={dims.width} height={dims.height} fill="#fbfaf7" />
                {layout.zones.map((z) => <rect key={z.id} x={dims.margin + z.x * dims.scale} y={dims.margin + dims.headerH + z.y * dims.scale} width={z.w * dims.scale} height={z.h * dims.scale} fill={z.scaled ? '#e2e8f0' : '#dcfce7'} stroke="#94a3b8" strokeWidth="4" />)}
                {layout.measuredItems.map((it) => <rect key={it.id} x={dims.margin + it.x * dims.scale} y={dims.margin + dims.headerH + it.y * dims.scale} width={it.w * dims.scale} height={it.h * dims.scale} fill={it.source === 'inventory' ? '#86efac' : '#fdba74'} stroke="#475569" strokeWidth="2" />)}
                {viewInMap && <rect x={viewInMap.x} y={viewInMap.y} width={viewInMap.w} height={viewInMap.h} fill="rgba(37,99,235,0.12)" stroke="#2563eb" strokeWidth="10" />}
              </svg>
              <div className="ll-minimap-label">Minimap · click to move view</div>
            </div>
          )}
          {activeUnits.length > 0 && (
            <div className="ll-sel-card">
              <strong>{activeUnits[0].p.label} · {activeUnits[0].p.description}</strong>
              <small>{activeUnits[0].p.dims} · {activeUnits[0].p.cutOps.join('+')} · stock {activeUnits[0].item.stockId ?? activeUnits[0].item.id} · unit <code>{activeUnits[0].p.unitId}</code></small>
              <small>{activeUnits.length > 1 ? `${activeUnits.length} pieces selected from this stock copy / 3D selection. ` : ''}Solid link: {activeUnits[0].p.linkMethod === 'deterministic-order' ? activeUnits[0].p.solidIds[0] : activeUnits[0].p.linkMethod}.</small>
            </div>
          )}
        </div>
        {split && render3D && <div className="ll-splitter" onPointerDown={startSplitDrag} title="Drag to resize Floor Layout ↔ 3D split" role="separator" aria-orientation="vertical" aria-label="Resize Floor Layout and 3D split" />}
        {split && render3D && <div className="ll-3d-pane" style={{ flexBasis: `${splitPct}%` }} title="Linked 3D view — same revision">{render3D()}</div>}
      </div>
      <div className="ll-statusbar">
        <div className="ll-stage-form">
          <Footprints size={14} /><span>Actual staging floor:</span>
          <label>width <input type="number" min={24} max={2400} step={6} value={stage.w} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) setStageSize(v, stage.d); }} /> in</label>
          <label>depth <input type="number" min={24} max={2400} step={6} value={stage.d} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) setStageSize(stage.w, v); }} /> in</label>
          <span className="muted small">({nf(stage.w / 12, 1)} × {nf(stage.d / 12, 1)} ft)</span>
        </div>
        <div className={`ll-staging ${assessment.fits ? 'good' : 'bad'}`} data-staging-fits={assessment.fits ? '1' : '0'} data-staging-batches={assessment.batchesAtLeast}>
          {assessment.fits ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}<span>{assessment.message}</span>
        </div>
        <details className="ll-unused"><summary>Unused household inventory not assigned ({layout.unusedInventory.length} line{layout.unusedInventory.length === 1 ? '' : 's'})</summary>
          {layout.unusedInventory.length === 0 ? <small>All shop inventory is assigned/consumed by this revision (or inventory is empty).</small> : <ul>{layout.unusedInventory.slice(0, 12).map((u) => <li key={u.id}><b>{u.name}</b> — {nf(u.remainingQty, 2)} remaining{u.location ? ` at ${u.location}` : ''}; {u.note}</li>)}</ul>}
        </details>
        <div className="ll-tip muted small">Drag to pan · wheel zoom at cursor · keyboard +/−/0/arrows · click a piece for its exact 3D solid · click a stock outline for all descendants. Browser zoom is not the drawing scale — use the scale bar/ruler in the SVG and exported files.</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Envelope / water / insulation panel
// ---------------------------------------------------------------------------
const DEFECT_LABELS: Array<{ code: EnvelopeDefectCode; label: string; hint: string }> = [
  { code: 'reverse-lap', label: 'Reverse lap (underlayment / WRB / flashing)', hint: 'Laps run uphill — water is directed behind the layer.' },
  { code: 'blocked-drain', label: 'Blocked wall drain / weeps', hint: 'Base of rainscreen/drainage gap blocked; water backs up.' },
  { code: 'blocked-weep', label: 'Blocked weep path', hint: 'Opening/weep drainage blocked.' },
  { code: 'missing-head-flashing', label: 'Missing opening head flashing', hint: 'No sloped head flashing over door/window; roof drip edge is not a substitute.' },
  { code: 'missing-wrb', label: 'Missing / removed WRB', hint: 'Wall drainage plane absent.' },
  { code: 'exposed-end-grain', label: 'Exposed wood end grain', hint: 'Cut ends unsealed in wet zone.' },
  { code: 'missing-corner-insulation', label: 'Missing corner insulation', hint: 'Cavity coverage reduced at corners/edges.' },
  { code: 'discontinuous-air-layer', label: 'Discontinuous air barrier', hint: 'Air layer gaps at corners/seams/penetrations.' },
  { code: 'closed-vent-path', label: 'Closed roof ventilation path', hint: 'Baffle/eave path blocked; roof cavity cannot dry.' },
];
const PRESETS: Array<{ key: EnvelopePresetKey; label: string }> = [
  { key: 'shed-intermittent-workshop', label: 'Shed → intermittently heated workshop (insulated, vented, drained)' },
  { key: 'shed-conditioned-workshop', label: 'Shed → conditioned workshop (preliminary)' },
  { key: 'shed-unconditioned', label: 'Shed → unconditioned storage (no insulation/vapor barrier)' },
  { key: 'planter-free-draining', label: 'Planter → free-draining (open drainage)' },
  { key: 'planter-water-retaining', label: 'Planter → intentional water-retaining reservoir' },
  { key: 'planter-self-watering', label: 'Planter → self-watering reservoir' },
  { key: 'deck-box-weather', label: 'Deck box → rain-shedding (retained water undesirable)' },
];

function routePill(status: string) { return <span className={`pill ${status === 'pass' ? 'good' : status === 'fail' ? 'bad' : status === 'warn' ? 'warn' : 'subtle'}`}>{status.toUpperCase()}</span>; }


function PhysicalWallSvg({ wall, cfg, result }: { wall: NonNullable<EnvelopeConfig['physical']>['walls'][number]; cfg: EnvelopeConfig; result: NonNullable<Analysis['envelope']>['physical'] }) {
  const W = wall.lengthIn, H = wall.heightIn;
  const pxW = 420, px = (v: number) => (v / W) * pxW, py = (v: number) => (1 - v / H) * (pxW * H / W);
  const pxH = pxW * H / W;
  const wr = result?.walls.find((x) => x.id === wall.id);
  const openings = (cfg.physical?.openings ?? []).filter((o) => o.wallId === wall.id);
  const pieces = (cfg.physical?.insulationPieces ?? []).filter((p) => p.wallId === wall.id);
  const obs = (cfg.physical?.drainageObstructions ?? []).filter((o) => o.wallId === wall.id);
  const pens = (cfg.physical?.airBarrierPenetrations ?? []).filter((p) => p.wallId === wall.id && !p.sealed);
  const gaps = wr?.gaps ?? [];
  return (
    <div className="r3-wall-diagram" data-wall-id={wall.id} data-wall-coverage={wr ? wr.coveragePct.toFixed(1) : ''} data-wall-missing={wr ? wr.missingAreaSqIn.toFixed(1) : ''}>
      <div className="r3-wall-head"><b>{wall.name}</b><small>{W} × {H} in · net {wr?.netAreaSqIn.toFixed(1)} sq in · installed {wr?.installedAreaSqIn.toFixed(1)} sq in · missing {wr?.missingAreaSqIn.toFixed(1)} sq in ({wr ? (100 - wr.coveragePct).toFixed(1) : '0'}%)</small></div>
      <svg viewBox={`0 0 ${pxW} ${Math.max(80, pxH).toFixed(1)}`} width="100%" role="img" aria-label={`Wall elevation diagnostic ${wall.name}`}>
        <defs>
          <pattern id={`gaphatch-${wall.id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#dc2626" strokeWidth="1.8" /></pattern>
        </defs>
        <rect x="0" y="0" width={pxW} height={pxH} fill="#f8fafc" stroke="#111827" strokeWidth="2" />
        {pieces.map((p) => <rect key={p.id} x={px(p.xIn)} y={py(p.yIn + p.heightIn)} width={px(p.widthIn)} height={px(p.heightIn / W * W)} fill="#99f6e4" fillOpacity="0.7" stroke="#0f766e" strokeWidth="1" data-physical-piece={p.id}><title>{p.label ?? p.id} — {p.widthIn} × {p.heightIn} in</title></rect>)}
        {gaps.map((g, i) => <rect key={`gap-${i}`} x={px(g.xIn)} y={py(g.yIn + g.heightIn)} width={Math.max(2, px(g.widthIn))} height={Math.max(2, (g.heightIn / W) * pxW)} fill={`url(#gaphatch-${wall.id})`} stroke="#dc2626" strokeWidth="1.4" data-physical-gap={i}><title>Missing insulation at x={g.xIn.toFixed(1)}, y={g.yIn.toFixed(1)} in — {g.areaSqIn.toFixed(1)} sq in</title></rect>)}
        {openings.map((o) => <rect key={o.id} x={px(o.xIn)} y={py(o.yIn + o.heightIn)} width={px(o.widthIn)} height={Math.max(2, (o.heightIn / W) * pxW)} fill="#dbeafe" fillOpacity="0.9" stroke="#2563eb" strokeWidth="1.6" data-physical-opening={o.id}><title>{o.label} ({o.kind}) — intentional opening excluded from net insulation area; framing/weatherproofing review required</title></rect>)}
        {pens.map((p) => <rect key={p.id} x={px(p.xIn)} y={py(p.yIn + p.heightIn)} width={Math.max(3, px(p.widthIn))} height={Math.max(3, (p.heightIn / W) * pxW)} fill="#7c3aed" fillOpacity="0.75" stroke="#4c1d95" strokeWidth="1" data-physical-airgap={p.id}><title>{p.label ?? p.id} — unsealed air-barrier penetration</title></rect>)}
        {obs.map((o, i) => { const oy = o.yIn ?? 0; return <rect key={`obs-${i}`} x={px(o.xIn)} y={py(oy + o.heightIn)} width={Math.max(3, px(o.widthIn))} height={Math.max(2, (o.heightIn / W) * pxW)} fill="#f59e0b" fillOpacity="0.85" stroke="#92400e" strokeWidth="1" data-physical-obstruction={o.id}><title>{o.kind} obstruction blocking drainage/weep band at x={o.xIn}..{o.xIn + o.widthIn} in</title></rect>; })}
        <text x="4" y={pxH - 4} fontSize="9.5" fill="#475569">base / weep band {wall.weepBandHeightIn ?? 0.5} in · hatched red = missing insulation gap · blue = intentional opening</text>
      </svg>
    </div>
  );
}

export function EnvelopePanel({ project, analysis, runOps, startPreview, toast }: { project: Project; analysis: Analysis; runOps: (ops: any[], label?: string) => Promise<any>; startPreview: (ops: any[], label: string) => Promise<any>; toast: (m: string, k?: string) => void }) {
  const env = analysis.envelope;
  const cfg = project.envelope;
  const [preset, setPreset] = useState<EnvelopePresetKey>(() => (project.blueprintId.startsWith('planter') ? 'planter-free-draining' : project.blueprintId.startsWith('deckbox') ? 'deck-box-weather' : 'shed-intermittent-workshop'));
  const [temp, setTemp] = useState({ tin: String(cfg?.interiorTempF ?? 68), tout: String(cfg?.exteriorTempF ?? 24), rh: String(cfg?.interiorRhPct ?? 40), zone: cfg?.climateZone ?? '' });
  useEffect(() => { setTemp({ tin: String(cfg?.interiorTempF ?? 68), tout: String(cfg?.exteriorTempF ?? 24), rh: String(cfg?.interiorRhPct ?? 40), zone: cfg?.climateZone ?? '' }); }, [project.id, cfg?.interiorTempF, cfg?.exteriorTempF, cfg?.interiorRhPct, cfg?.climateZone]);
  const [contIns, setContIns] = useState({ wall: 0, roof: 0 });
  useEffect(() => {
    const w = cfg?.layers.find((l) => l.system === 'wall' && l.role === 'continuous-insulation');
    const r = cfg?.layers.find((l) => l.system === 'roof' && l.role === 'continuous-insulation');
    setContIns({ wall: w?.thicknessIn ?? 0, roof: r?.thicknessIn ?? 0 });
  }, [project.id, cfg?.layers]);

  if (!cfg || !env) {
    return (
      <div className="dock-body r3-envelope">
        <div className="dock-toolbar"><div><strong><Droplets size={14} /> Water, air &amp; insulation — tell BuildWorks how the structure will be used</strong><div className="muted small">No envelope assumptions exist for this project yet. Pick the intended use; nothing is insulated or lined automatically. Presets add visible preliminary assumptions you can edit or preview before committing.</div></div></div>
        <div className="r3-preset-grid">
          {PRESETS.map((p) => <button key={p.key} className="r3-preset-card" onClick={() => { setPreset(p.key); void runOps([{ op: 'applyEnvelopePreset', preset: p.key }], `Apply envelope/water preset: ${p.key}`); }}><strong>{p.label}</strong><small>{p.key}</small></button>)}
        </div>
        <div className="hint-line">Presets never claim code compliance or condensation immunity. A deck box stays rain-shedding; an unconditioned shed stays uninsulated unless you explicitly change its use. You can preview any preset non-committing and compare before deciding.</div>
      </div>
    );
  }
  const activeDefects = new Set(cfg.defects.filter((d) => d.active).map((d) => d.code));
  const envIssues = env.issues;
  const addDefect = (code: EnvelopeDefectCode, active: boolean, layerId?: string) => runOps([{ op: 'setEnvelopeDefect', code, active, layerId }], `${active ? 'Seed' : 'Repair'} envelope defect: ${code}`);
  const repairAll = () => runOps(cfg.defects.filter((d) => d.active).map((d) => ({ op: 'setEnvelopeDefect', code: d.code, active: false })), 'Repair all active envelope defects');
  const setUse = (patch: Partial<EnvelopeConfig>) => runOps([{ op: 'setEnvelope', patch }], 'Envelope use/assumption change');
  const toggleLayer = (l: EnvelopeLayer) => runOps([{ op: 'updateEnvelopeLayer', layerId: l.id, patch: { present: !l.present } }], `${l.present ? 'Physically remove' : 'Restore'} envelope layer: ${l.name}`);
  const applyCont = (system: 'wall' | 'roof', thicknessIn: number) => runOps([{ op: 'setContinuousInsulation', system, thicknessIn }], `Set ${system} continuous insulation to ${thicknessIn} in`);
  const previewCont = (system: 'wall' | 'roof', thicknessIn: number, label: string) => startPreview([{ op: 'setContinuousInsulation', system, thicknessIn }], label);
  const planter = env.planter;
  const allIssuesFor = (prefix: string) => envIssues.filter((i) => i.code.startsWith(prefix));
  return (
    <div className="dock-body r3-envelope" data-envelope-status={env.status}>
      <div className="dock-toolbar">
        <div><strong><Droplets size={14} /> Water, air &amp; insulation — follow every drop and heat path through the real assembly</strong><div className="muted small">{env.plainLanguage}</div></div>
        <span className="flex-spacer" />
        <span className={`pill ${env.status === 'fail' ? 'bad' : env.status === 'ok' ? 'good' : 'warn'}`}>{env.status === 'fail' ? 'DEFECTS ACTIVE' : env.status === 'ok' ? 'SCREENING PASS (scope limited)' : 'SCREENING / REVIEW'}</span>
        {cfg.defects.some((d) => d.active) && <button className="btn btn-ghost btn-sm" onClick={() => void repairAll()}>Repair all seeded defects</button>}
        <button className="btn btn-ghost btn-sm danger" onClick={() => { if (window.confirm('Remove the envelope/water configuration from this project? (Layers return to unconfigured state; the design geometry is unchanged.)')) void runOps([{ op: 'removeEnvelope' }], 'Remove envelope configuration'); }}>Remove config</button>
      </div>
      <div className="r3-assumption-banner"><Info size={15} /><div><b>Preliminary screening only:</b> steady-state dew-point + area-weighted parallel-path R/U + defect-based water routing. It is <b>not</b> a hygrothermal simulation, watertightness test, code approval or sealed engineering. Unknown inputs remain listed below.</div></div>
      <div className="r3-use-row">
        <label>Intended use
          <select value={cfg.use} onChange={(e) => { const v = e.target.value as EnvelopeConfig['use']; void setUse({ use: v, conditioned: v === 'intermittent-workshop' || v === 'conditioned-workshop' }); }}>
            <option value="unconditioned-shed">Unconditioned storage shed</option><option value="intermittent-workshop">Intermittently heated workshop</option><option value="conditioned-workshop">Continuously conditioned workshop</option><option value="planter">Planter</option><option value="outdoor-box">Outdoor deck box</option><option value="interior-bench">Interior bench</option><option value="custom">Custom / other</option>
          </select>
        </label>
        <label className="r3-check"><input type="checkbox" checked={cfg.conditioned} onChange={(e) => void setUse({ conditioned: e.target.checked })} /> Conditioned / intermittently conditioned space</label>
        <label>Climate zone <input type="text" value={temp.zone} placeholder="e.g. 4A — confirm locally" onChange={(e) => setTemp((t) => ({ ...t, zone: e.target.value }))} onBlur={() => { if (temp.zone !== (cfg.climateZone ?? '')) void setUse({ climateZone: temp.zone }); }} /></label>
        <label>Interior °F <input type="number" value={temp.tin} onChange={(e) => setTemp((t) => ({ ...t, tin: e.target.value }))} onBlur={() => { const v = Number(temp.tin); if (Number.isFinite(v) && v !== (cfg.interiorTempF ?? -999)) void setUse({ interiorTempF: v }); }} /></label>
        <label>Exterior °F <input type="number" value={temp.tout} onChange={(e) => setTemp((t) => ({ ...t, tout: e.target.value }))} onBlur={() => { const v = Number(temp.tout); if (Number.isFinite(v) && v !== (cfg.exteriorTempF ?? -999)) void setUse({ exteriorTempF: v }); }} /></label>
        <label>Interior RH % <input type="number" min={1} max={100} value={temp.rh} onChange={(e) => setTemp((t) => ({ ...t, rh: e.target.value }))} onBlur={() => { const v = Number(temp.rh); if (Number.isFinite(v) && v !== (cfg.interiorRhPct ?? -999)) void setUse({ interiorRhPct: v }); }} /></label>
        <label>Roof ventilation
          <select value={cfg.roofVentilation ?? 'unvented'} onChange={(e) => void setUse({ roofVentilation: e.target.value as EnvelopeConfig['roofVentilation'] })}>
            <option value="vented-baffle">Vented baffled cavity (eave → ridge)</option><option value="attic-vented">Vented attic approach</option><option value="unvented">Unvented — requires rated assembly review</option>
          </select>
        </label>
        <label>Preset <select value={preset} onChange={(e) => setPreset(e.target.value as EnvelopePresetKey)}>{PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <button className="btn btn-ghost btn-sm" onClick={() => void startPreview([{ op: 'applyEnvelopePreset', preset }], `Preview envelope preset: ${preset}`)}>Preview preset</button>
      </div>

      <div className="r3-env-metrics metric-row">
        <div className={`metric ${env.status === 'fail' ? 'bad' : ''}`}><span>Envelope issues</span><strong>{envIssues.filter((i) => i.severity === 'error').length} error / {envIssues.filter((i) => i.severity === 'warning').length} warn</strong><small>{envIssues.filter((i) => i.severity === 'pass').length} screening pass(es) within scope</small></div>
        <div className="metric"><span>Whole-envelope area-weighted R / U</span><strong>{env.thermalSummary.wholeEnvelopeAreaWeightedR !== undefined ? `R ${env.thermalSummary.wholeEnvelopeAreaWeightedR.toFixed(2)}` : '—'}</strong><small>U {env.thermalSummary.wholeEnvelopeAreaWeightedU?.toFixed(4) ?? '—'} Btu/(h·ft²·°F) · area-weighted parallel paths, NOT an average of R-values</small></div>
        <div className="metric"><span>Interior dew point</span><strong>{env.thermalSummary.interiorDewPointF !== null ? `${env.thermalSummary.interiorDewPointF.toFixed(1)} °F` : 'not applicable'}</strong><small>{cfg.interiorTempF !== undefined ? `${cfg.interiorTempF}°F / ${cfg.interiorRhPct ?? '?'}% RH inside · ${cfg.exteriorTempF ?? '?'}°F outside` : 'unconditioned / unknown inside'}</small></div>
        <div className="metric"><span>Water routes</span><strong>{env.routes.filter((r) => r.status === 'fail').length} fail · {env.routes.filter((r) => r.status === 'warn' || r.status === 'unresolved').length} review</strong><small>{env.routes.length} traced route(s); exits may remain unknown</small></div>
        <div className="metric"><span>Missing inputs</span><strong>{env.missingInputs.length}</strong><small>{env.missingInputs.slice(0, 2).join('; ')}{env.missingInputs.length > 2 ? '…' : ''}</small></div>
      </div>

      {planter && (
        <section className="r3-card r3-planter" data-planter-mode={planter.mode}>
          <div className="r3-card-head"><strong><Droplets size={15} /> {planter.kind === 'deck-box' ? 'Deck box' : 'Planter'} containment — intentional water vs accidental leakage</strong><span className="pill subtle">{planter.componentName}</span></div>
          <div className="btn-row">
            {(['free-draining', 'water-retaining', 'self-watering'] as const).map((m) => <button key={m} className={`btn btn-sm ${planter.mode === m ? 'btn-primary' : 'btn-ghost'}`} onClick={() => void runOps([{ op: 'setPlanterWater', patch: { mode: m, impermeableLiner: m !== 'free-draining' } }], `Planter water mode: ${m}`)}>{m === 'free-draining' ? 'Free-draining' : m === 'water-retaining' ? 'Water-retaining reservoir' : 'Self-watering reservoir'}</button>)}
            <label className="r3-check"><input type="checkbox" checked={!!cfg.planter?.overflowBlocked} onChange={(e) => void runOps([{ op: 'setPlanterWater', patch: { overflowBlocked: e.target.checked } }], 'Planter overflow blockage toggle')} /> Simulate clogged overflow</label>
            <label className="r3-check"><input type="checkbox" checked={!!cfg.planter?.leakNearWood} onChange={(e) => void runOps([{ op: 'setPlanterWater', patch: { leakNearWood: e.target.checked } }], 'Planter leak-near-wood toggle')} /> Simulate leak near wood</label>
            <label>Overflow top above floor (in) <input type="number" step="0.5" value={cfg.planter?.overflowHeightIn ?? planter.overflowHeightIn} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) void runOps([{ op: 'setPlanterWater', patch: { overflowHeightIn: v } }], 'Planter overflow height'); }} /></label>
            <label>Reservoir depth (in) <input type="number" step="0.5" value={cfg.planter?.reservoirDepthIn ?? planter.reservoirDepthIn} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) void runOps([{ op: 'setPlanterWater', patch: { reservoirDepthIn: v } }], 'Planter reservoir depth'); }} /></label>
          </div>
          <div className="metric-row">
            <div className="metric"><span>Mode</span><strong>{planter.mode.replace('-', ' ')}</strong><small>{planter.compatibility}</small></div>
            <div className="metric"><span>Net standing reservoir</span><strong>{planter.netReservoirGal.toFixed(1)} gal</strong><small>after 12% displacement assumption · total retained-water equiv. {planter.waterRetainedGal.toFixed(1)} gal</small></div>
            <div className="metric"><span>Overflow top / freeboard</span><strong>{planter.topOfOverflowAboveFloorIn.toFixed(2)} in</strong><small>{planter.freeboardIn.toFixed(2)} in freeboard below rim · reservoir depth {planter.reservoirDepthIn.toFixed(2)} in · medium {planter.mediumDepthIn.toFixed(2)} in</small></div>
            <div className={`metric ${planter.leakNearWoodIssue || planter.cloggedOverflowIssue || planter.issues.some((i) => i.severity === 'error') ? 'bad' : ''}`}><span>Loaded weight (wet)</span><strong>{planter.totalWetLb.toFixed(0)} lb</strong><small>structure {planter.structureWeightLb.toFixed(0)} + wet medium {planter.wetMediaLb.toFixed(0)} + gravel {planter.gravelLb.toFixed(0)} + retained water {planter.waterLb.toFixed(0)} lb</small></div>
            <div className="metric"><span>Wet zone / liner</span><strong>{planter.mode === 'free-draining' ? 'Transient only' : `Intentional (${planter.reservoirDepthIn.toFixed(1)} in)`}</strong><small>{planter.liner}</small></div>
          </div>
          <div className="r3-status-line"><b>Wet zone:</b> {planter.wetZone}. <b>Nominal drainage/open area:</b> {planter.drainageAreaSqIn.toFixed(1)} sq in (geometry estimate only — not tested flow).</div>
          <div className="r3-planter-grid">
            <div>
              <div className="side-label in-panel">Mode comparison at the same interior dimensions</div>
              <table className="data-table compact"><thead><tr><th>Mode</th><th>Net reservoir</th><th>Wet load</th><th>When appropriate / warning</th></tr></thead><tbody>
                {planter.comparisons.map((c) => <tr key={c.mode} className={c.mode === planter.mode ? 'row-on' : ''}><td><b>{c.label}</b></td><td>{c.netReservoirGal.toFixed(1)} gal</td><td>{c.totalWetLb.toFixed(0)} lb</td><td><small>{c.suitable}. {c.warnings}</small></td></tr>)}
              </tbody></table>
              <div className="hint-line">Intentional reservoir water is counted separately from transient moisture in the medium. Water volume is geometry × assumptions — it does not prove structural adequacy of the planter/bench. For a deck box, retained-water and self-watering modes are blocked.</div>
            </div>
            <div>
              <div className="side-label in-panel">Container findings &amp; basket delta</div>
              {allIssuesFor('planter.').length === 0 && allIssuesFor('box.').length === 0 && <div className="r3-status-box good">No container-specific failure active.</div>}
              {[...allIssuesFor('planter.'), ...allIssuesFor('box.')].map((i) => <div key={i.id} className={`r3-issue ${i.severity}`}><strong>{i.title}</strong> <code>{i.code}</code><p>{i.message}</p></div>)}
              {planter.basketDelta.length > 0 ? <ul className="r3-basket">{planter.basketDelta.map((b) => <li key={b.itemKey}><code>{b.itemKey}</code> × {b.qty} — {b.reason}</li>)}</ul> : <div className="muted small">Free-draining mode adds no reservoir liner/overflow items beyond the porous liner and growing medium already in the basket.</div>}
              {planter.messages.map((m, i) => <p key={i} className="r3-msg">{m}</p>)}
            </div>
          </div>
        </section>
      )}

      {env.physical?.present && (
        <section className="r3-card r3-physical" data-physical-envelope="1">
          <div className="r3-card-head"><strong><Ruler size={15} /> Physical envelope inspection — geometry-derived findings (no preset defect switches)</strong><span className="muted small">Derived from actual wall, opening, insulation-piece, obstruction, lap and eave rectangles. Evidence class is shown per finding: inferred-from-geometry, unsupported obligation, or measured/user input. Intentional window/door openings are excluded from net insulation area.</span></div>
          <div className="r3-physical-walls">{env.physical.walls.map((w) => <PhysicalWallSvg key={w.id} wall={cfg.physical!.walls.find((x) => x.id === w.id)!} cfg={cfg} result={env.physical} />)}</div>
          <div className="r3-physical-metrics metric-row">
            {env.physical.walls.map((w) => <div key={w.id} className={`metric ${w.missingAreaSqIn > 0.5 || w.blockedDrainWidthIn > 0.05 || w.unsealedAirAreaSqIn > 0.05 ? 'bad' : 'good'}`}><span>{w.name}</span><strong>{w.coveragePct.toFixed(1)}% insulated</strong><small>net {w.netAreaSqIn.toFixed(1)} sq in (openings {w.openingAreaSqIn.toFixed(1)}) · missing {w.missingAreaSqIn.toFixed(1)} sq in · blocked weeps {w.blockedDrainWidthIn.toFixed(2)} in · air gaps {w.unsealedAirAreaSqIn.toFixed(1)} sq in</small></div>)}
          </div>
          <div className="side-label in-panel">Geometry-derived findings &amp; obligations</div>
          {env.physical.findings.length === 0 && <div className="r3-status-box good">No insulation gap, blocked weep, reverse lap, unsealed air penetration or pinched eave passage detected in the physical model. Window/door obligations still need review if openings exist.</div>}
          {env.physical.findings.map((f) => <div key={f.id} className={`r3-issue ${f.severity}`} data-physical-finding={f.code}><strong>{f.label}</strong> <code>{f.code}</code> <span className={`tag ${f.source === 'inferred' ? 'subtle' : f.source === 'unsupported' ? 'lock' : 'good'}`}>{f.source}</span><p>{f.message}</p></div>)}
          {env.physical.laps.length > 0 && <table className="data-table compact"><thead><tr><th>Lap course</th><th>System</th><th>Order</th><th>Lap</th><th>Required</th><th>Status</th></tr></thead><tbody>{env.physical.laps.map((l) => <tr key={l.id}><td>{l.label}</td><td>{l.system}</td><td>{l.order}</td><td>{l.lapIn} in</td><td>{l.requiredLapIn} in</td><td><span className={`pill ${l.status === 'pass' ? 'good' : l.status === 'reverse-lap' ? 'bad' : 'warn'}`}>{l.status}</span></td></tr>)}</tbody></table>}
          {env.physical.eave.length > 0 && <table className="data-table compact"><thead><tr><th>Eave passage</th><th>Required open</th><th>Blocked</th><th>Open</th><th>Blocked segments</th></tr></thead><tbody>{env.physical.eave.map((e) => <tr key={e.id}><td>{e.name}</td><td>{e.requiredOpenWidthIn.toFixed(2)} in</td><td>{e.blockedWidthIn.toFixed(2)} in</td><td>{e.openWidthIn.toFixed(2)} in</td><td>{e.blockedSegments.map((sg) => `${sg.startIn}..${sg.endIn} in`).join(', ') || 'none'}</td></tr>)}</tbody></table>}
          {env.physical.walls.some((w) => w.openings.length > 0) && <><div className="side-label in-panel">Window / door opening obligations (review required — not approved by geometry)</div>{env.physical.walls.flatMap((w) => w.openings.filter((o) => o.kind === 'window' || o.kind === 'door').map((o) => <div key={o.id} className="r3-issue warning"><strong>{w.name} — {o.label}</strong> <span className="pill warn">review-required</span><p><b>Framing:</b> {o.framingObligations.join('; ')}. <b>Weatherproofing:</b> {o.weatherObligations.join('; ')}.</p></div>))}</>}
          <div className="hint-line">Red/amber/purple/blue overlays appear in 3D and Plan (and exported plan) at the same wall coordinates. Moving an obstruction out of the weep band or restoring a missing piece resolves the finding without editing any checkbox; window framing and weatherproofing remain review obligations, not sealed-code approval.</div>
        </section>
      )}

      {env.systems.length > 0 && (
        <>
          <section className="r3-card">
            <div className="r3-card-head"><strong><Layers size={15} /> Layer stacks &amp; insulation behavior — hide in the viewport vs physically remove here</strong><span className="muted small">Layer visibility (Layers panel) is a viewing tool and never changes these results. Unticking <b>Present</b> below is a real removal that changes R, quantities and findings.</span></div>
            <div className="r3-systems">
              {env.systems.map((s) => (
                <div key={s.system} className="r3-system" data-envelope-system={s.system}>
                  <div className="r3-system-head"><strong>{s.label}</strong><span className="pill subtle">whole R {s.wholeAssemblyR.toFixed(2)}</span><span className="pill subtle">clear-cavity R {s.centerOfCavityR.toFixed(2)}</span><span className="pill subtle">framing-path R {s.framePathR.toFixed(2)}</span><span className="pill subtle">U {s.areaWeightedU.toFixed(4)}</span><span className={`pill ${s.condensingRisk === 'unlikely' ? 'good' : s.condensingRisk === 'unknown' ? 'subtle' : 'warn'}`}>dew-point {s.condensingRisk}</span></div>
                  <div className="r3-system-sub">Area-weighted parallel paths: U = f_frame·U_frame + (1−f_frame)·[coverage·U_clear + (1−coverage)·U_missing]; f_frame {s.framingSharePct.toFixed(1)}%, cavity coverage {(s.cavityCoverage * 100).toFixed(0)}%. Condensing surface ≈ {s.condensingSurfaceTempF !== null ? `${s.condensingSurfaceTempF.toFixed(1)} °F` : '—'} vs interior dew point {s.interiorDewPointF !== null ? `${s.interiorDewPointF.toFixed(1)} °F` : '—'}. Vapor control: {s.vaporControlLayer ?? 'none identified'} ({s.vaporControlPerms !== null && s.vaporControlPerms !== undefined ? `${s.vaporControlPerms} perms` : 'permeance unknown'}). Total thickness {s.thicknessIn.toFixed(3)} in.</div>
                  <div className="r3-layer-table-wrap"><table className="data-table compact r3-layer-table">
                    <thead><tr><th>Present</th><th>Layer (exterior → interior; floor top → below)</th><th>Role</th><th>Thickness</th><th>R</th><th>Perms</th><th>Coverage</th><th>Purchase / qty</th></tr></thead>
                    <tbody>
                      {cfg.layers.filter((l) => l.system === s.system).map((l) => {
                        const r = s.layers.find((x) => x.layerId === l.id);
                        return (
                          <tr key={l.id} className={!l.present ? 'layer-removed' : ''} data-layer-id={l.id} data-layer-present={l.present ? '1' : '0'}>
                            <td><input type="checkbox" checked={l.present} onChange={() => void toggleLayer(l)} title="Untick to physically remove this layer (changes analysis/quantities); tick to restore" /></td>
                            <td><strong>{l.name}</strong><small>{l.material}{l.cavity ? ' · cavity (parallel path)' : ''} · {l.source}{l.notes ? ` · ${l.notes}` : ''}</small></td>
                            <td><span className={`tag ${l.cavity ? 'subtle' : l.role === 'air-barrier' || l.role === 'wrb' || l.role === 'underlayment' || l.role === 'roof-covering' || l.role === 'cladding' ? 'good' : 'subtle'}`}>{l.role}</span>{l.cavity && <span className="tag subtle">cavity</span>}</td>
                            <td>{l.thicknessIn.toFixed(3)} in</td><td>{r?.rValue.toFixed(2) ?? '—'}</td><td>{l.perms === null || l.perms === undefined ? <span className="pill warn">unknown</span> : `${l.perms}`}</td><td>{(r?.coveragePct ?? 0).toFixed(0)}%</td><td>{l.purchaseKey ? <><code>{l.purchaseKey}</code>{r?.quantity !== undefined ? <small>{r.quantity} unit(s)</small> : null}</> : <span className="muted small">existing / no separate buy</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table></div>
                  {s.messages.length > 0 && <ul className="r3-sys-msgs">{s.messages.map((m, i) => <li key={i}>{m}</li>)}</ul>}
                  <div className="r3-drying"><b>Drying / vapor:</b> {s.dryingAssessment}</div>
                </div>
              ))}
            </div>
          </section>

          <div className="r3-two-col">
            <section className="r3-card">
              <div className="r3-card-head"><strong><AlertTriangle size={15} /> Seeded &amp; detected defects — fix one, verify unrelated warnings remain</strong></div>
              <div className="r3-defect-grid">
                {DEFECT_LABELS.map((d) => {
                  const active = activeDefects.has(d.code);
                  const layerId = cfg.defects.find((x) => x.code === d.code)?.layerId;
                  const relevant = envIssues.filter((i) => i.code.includes(d.code.replace('blocked-drain', 'blocked-drain').replace('missing-corner-insulation', 'missing-corner-insulation').replace('discontinuous-air-layer', 'air-layer-discontinuity').replace('closed-vent-path', 'closed-vent-path').replace('missing-head-flashing', 'missing-head-flashing').replace('missing-wrb', 'wrb-missing').replace('reverse-lap', 'reverse-lap').replace('blocked-weep', 'blocked-drain').replace('exposed-end-grain', 'exposed-end-grain')));
                  return (
                    <div key={d.code} className={`r3-defect ${active ? 'on' : ''}`} data-defect={d.code} data-active={active ? '1' : '0'}>
                      <label><input type="checkbox" checked={active} onChange={(e) => void addDefect(d.code, e.target.checked, layerId)} /><b>{d.label}</b></label>
                      <small>{d.hint}{layerId ? ` Layer: ${layerId}.` : ''}</small>
                      {active && (relevant.length ? relevant.map((i) => <span key={i.id} className={`pill ${i.severity === 'error' ? 'bad' : 'warn'}`}>{i.severity}: {i.code}</span>) : <span className="pill subtle">No matching issue — check unsupported notes</span>)}
                    </div>
                  );
                })}
              </div>
              <div className="hint-line">Each seeded defect is stored in the project revision and produces a specific issue or explicit unresolved check — never a clean bill of health. Untick to repair; unrelated warnings/unknowns remain.</div>
            </section>

            <section className="r3-card">
              <div className="r3-card-head"><strong><ThermometerSun size={15} /> Substitute thicker exterior insulation — see exact opening, roof-edge &amp; basket effects</strong></div>
              <div className="r3-cont-grid">
                {(['wall', 'roof'] as const).map((sys) => (
                  <div key={sys} className="r3-cont-box">
                    <label>{sys === 'wall' ? 'Wall' : 'Roof'} continuous EPS thickness (in)
                      <input type="number" min={0} max={6} step={0.5} value={contIns[sys]} onChange={(e) => setContIns((c) => ({ ...c, [sys]: Number(e.target.value) }))} />
                    </label>
                    <div className="btn-row">
                      <button className="btn btn-primary btn-sm" onClick={() => void applyCont(sys, contIns[sys])}>Set {contIns[sys]} in</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void previewCont(sys, sys === 'wall' ? 2 : 1, `Preview ${sys} continuous EPS — ${sys === 'wall' ? 2 : 1} in`)}>Preview {sys === 'wall' ? '2 in wall' : '1 in roof'} foam</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => { setContIns((c) => ({ ...c, [sys]: 0 })); void applyCont(sys, 0); }}>Remove</button>
                    </div>
                    <small>Thicker exterior foam is a real physical change: it increases R and purchase quantity, shifts openings/cladding or roof edge outward, and requires jamb extensions, head flashing, sill pan, trim/fascia and drip-edge adjustments. Preview first to compare errors, R and shopping before committing.</small>
                  </div>
                ))}
              </div>
              <div className="side-label in-panel">Continuous-insulation effects currently reported</div>
              {envIssues.filter((i) => i.code === 'envelope.opening-or-edge-adjustment' || i.code === 'envelope.opening-depth' || /continuous insulation/i.test(i.message)).length === 0 ? <div className="muted small">No continuous insulation layer yet. Apply 1–2 in wall/roof EPS to see the exact added quantity and opening/edge adjustment notes.</div> : envIssues.filter((i) => /continuous insulation/i.test(i.message)).map((i) => <div key={i.id} className={`r3-issue ${i.severity}`}><strong>{i.title}</strong><p>{i.message}</p></div>)}
              <div className="side-label in-panel">Basket impact of envelope layers (same purchase plan)</div>
              <table className="data-table compact"><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Extended</th><th>Confidence</th></tr></thead><tbody>
                {analysis.inventory.purchases.filter((p) => cfg.layers.some((l) => l.purchaseKey === p.requestedKey) || /pond-liner|overflow-bulkhead|reservoir-fabric|flashing-roll|drip-edge|wrb-housewrap|mineral-wool|air-barrier-membrane|interior-plywood|exterior-siding/.test(p.requestedKey)).map((p) => <tr key={p.requestedKey}><td>{p.name}</td><td>{p.packsToBuy} × {p.packQty} {p.unit}{p.packsToBuy > 1 ? 's' : ''}</td><td>{p.unitPrice !== null ? `$${p.unitPrice.toFixed(2)}` : 'UNKNOWN'}</td><td>{p.extended !== null ? `$${p.extended.toFixed(2)}` : 'unknown'}</td><td><span className={`tag ${p.priceConfidence === 'verified' ? 'good' : 'subtle'}`}>{p.priceConfidence}</span></td></tr>)}
              </tbody></table>
              <div className="hint-line">Prices for new envelope/water items are sample estimates only, not live quotes. Ticking Present off removes that layer&apos;s quantity and changes R/findings — use Preview to compare before committing.</div>
            </section>
          </div>
        </>
      )}

      <section className="r3-card">
        <div className="r3-card-head"><strong><Droplets size={15} /> Water routes — trace a plausible path to an exit; unknowns stay unknown</strong><span className="muted small">Geometry-based defect screening, NOT a fluid simulation or watertightness test. Roof drip edge ≠ window/door head flashing.</span></div>
        <div className="r3-routes">
          {env.routes.map((route) => (
            <div key={route.id} className={`r3-route status-${route.status}`} data-route-id={route.id} data-route-status={route.status}>
              <div className="r3-route-head">{routePill(route.status)}<strong>{route.name}</strong><span className="tag subtle">{route.medium}</span></div>
              <div className="r3-route-steps">
                {route.steps.map((st) => <div key={st.id} className={`r3-route-step step-${st.status}`}><span className="step-dot" /><div><b>{st.label}</b> <span className={`pill ${st.status === 'pass' ? 'good' : st.status === 'fail' ? 'bad' : st.status === 'warn' ? 'warn' : 'subtle'}`}>{st.status}</span><p>{st.detail}</p></div></div>)}
              </div>
              <div className="r3-route-exit"><b>Exit:</b> {route.exit}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="r3-two-col">
        <section className="r3-card">
          <div className="r3-card-head"><strong>Assumptions (visible, editable via typed operations) &amp; missing inputs</strong></div>
          <ul className="r3-list">{env.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          <div className="side-label in-panel">Still unknown / unresolved</div>
          <ul className="r3-list warn-list">{env.missingInputs.map((m, i) => <li key={i}>{m}</li>)}</ul>
          <div className="side-label in-panel">Required accessories (waterproofing, flashing, ventilation, liners)</div>
          {env.accessories.length === 0 ? <div className="muted small">No accessories declared for this configuration.</div> : <ul className="r3-list">{env.accessories.map((a) => <li key={a.key}><span className={`pill ${a.present ? 'good' : 'bad'}`}>{a.present ? 'in takeoff' : 'MISSING'}</span> <code>{a.key}</code> × {a.qty} — {a.reason}</li>)}</ul>}
        </section>
        <section className="r3-card">
          <div className="r3-card-head"><strong>Model limits &amp; findings (same revision issues list)</strong></div>
          <ul className="r3-list">{env.thermalSummary.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <div className="side-label in-panel">Envelope findings</div>
          {envIssues.length === 0 && <div className="muted small">No envelope findings.</div>}
          {envIssues.slice().sort((a, b) => ({ error: 0, warning: 1, info: 2, pass: 3 } as any)[a.severity] - ({ error: 0, warning: 1, info: 2, pass: 3 } as any)[b.severity]).map((i) => <div key={i.id} className={`r3-issue ${i.severity}`}><strong>{i.title}</strong> <code>{i.code}</code><p>{i.message}</p></div>)}
        </section>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Layer visibility tree (viewing tool only)
// ---------------------------------------------------------------------------
export interface LayerViewState { hidden: string[]; opacity: Record<string, number>; locked: string[]; isolate?: string | null }

function triState(node: LayerNode, hidden: Set<string>): 'on' | 'off' | 'mixed' {
  const leaves = node.children.length ? node.children : [node];
  const flags = leaves.map((c) => hidden.has(c.id) || hidden.has(node.id));
  if (flags.every(Boolean)) return 'off';
  if (flags.some(Boolean)) return 'mixed';
  return 'on';
}

export function LayerTreePanel({ project, analysis, layerState, setLayerState, groupBy, setGroupBy, onZoom, selectedSolidIds, onRevealSelection }: {
  project: Project; analysis: Analysis;
  layerState: LayerViewState; setLayerState: (updater: (s: LayerViewState) => LayerViewState) => void;
  groupBy: LayerGroupBy; setGroupBy: (g: LayerGroupBy) => void;
  onZoom: (bounds: { center: [number, number, number]; span: number } | undefined) => void;
  selectedSolidIds: string[];
  onRevealSelection: () => void;
}) {
  const model = useMemo(() => buildLayerModel(project, analysis, groupBy), [project, analysis, groupBy]);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [views, setViews] = useState<Record<string, LayerViewState>>(() => storageGet(`bw-layer-views-${project.id}`, {}));
  const snapshotRef = useRef<LayerViewState | null>(null);
  const [undoAvail, setUndoAvail] = useState(false);
  const matches = useMemo(() => searchLayerModel(model, query), [model, query]);
  const hidden = new Set(layerState.hidden);
  const locked = new Set(layerState.locked);
  const leafIds = (n: LayerNode) => (n.children.length ? n.children.map((c) => c.id) : [n.id]);

  const snapshot = useCallback(() => { snapshotRef.current = captureHiddenSnapshot({ hidden: layerState.hidden, opacity: layerState.opacity, locked: layerState.locked }); setUndoAvail(true); }, [layerState]);
  const restorePrevious = useCallback(() => { if (!snapshotRef.current) { toastSafe(); return; } const snap = snapshotRef.current; setLayerState(() => ({ ...snap, isolate: null })); snapshotRef.current = null; setUndoAvail(false); }, [setLayerState]);
  const toastSafe = () => { /* visual-only restore has no saved snapshot yet */ };
  useEffect(() => {
    const h = () => { if (snapshotRef.current) { const snap = snapshotRef.current; setLayerState(() => ({ ...snap, isolate: null })); snapshotRef.current = null; setUndoAvail(false); } };
    window.addEventListener('bw-restore-layer-view', h);
    return () => window.removeEventListener('bw-restore-layer-view', h);
  }, [setLayerState]);

  const setHidden = (ids: string[], hide: boolean) => {
    setLayerState((s) => {
      const next = new Set(s.hidden);
      for (const id of ids) { if (hide) next.add(id); else next.delete(id); }
      return { ...s, hidden: Array.from(next), isolate: null };
    });
  };
  const toggleNode = (node: LayerNode, checked: boolean) => {
    if (locked.has(node.id) || node.analyticOnly) return;
    snapshot();
    const ids = [node.id, ...leafIds(node)];
    setHidden(ids, !checked);
  };
  const toggleLeaf = (group: LayerNode, leaf: LayerNode, checked: boolean) => {
    if (locked.has(group.id) || locked.has(leaf.id)) return;
    snapshot();
    // If the group itself was hidden, unhide the group and re-hide its other children as needed.
    setLayerState((s) => {
      const next = new Set(s.hidden);
      const wasGroupHidden = next.has(group.id);
      if (wasGroupHidden) { next.delete(group.id); for (const c of group.children) if (c.id !== leaf.id) next.add(c.id); }
      if (checked) next.delete(leaf.id); else next.add(leaf.id);
      return { ...s, hidden: Array.from(next), isolate: null };
    });
  };
  const setOpacity = (id: string, value: number) => setLayerState((s) => ({ ...s, opacity: { ...s.opacity, [id]: Math.max(0.02, Math.min(1, value)) } }));
  const toggleLock = (id: string) => setLayerState((s) => ({ ...s, locked: s.locked.includes(id) ? s.locked.filter((x) => x !== id) : [...s.locked, id] }));
  const setIsolate = (node: LayerNode) => {
    snapshot();
    setLayerState((s) => {
      if (s.isolate === node.id) return { ...s, hidden: [], isolate: null };
      // Isolate keeps this row visible and hides every other hideable row (locked rows stay visible).
      const keep = new Set([node.id, ...node.children.map((c) => c.id)]);
      const hide: string[] = [];
      for (const g of model.nodes) {
        if (locked.has(g.id)) continue;
        if (g.id === node.id) { for (const c of g.children) if (!keep.has(c.id) && !locked.has(c.id)) hide.push(c.id); continue; }
        if (!g.analyticOnly) hide.push(g.id);
      }
      return { ...s, hidden: hide, isolate: node.id };
    });
  };
  const hideSelected = () => {
    if (!selectedSolidIds.length) return;
    snapshot();
    const ids: string[] = [];
    for (const g of model.nodes) for (const c of g.children) if (c.solidIds.some((id) => selectedSolidIds.includes(id)) && !locked.has(c.id) && !locked.has(g.id)) ids.push(c.id);
    setHidden(ids, true);
  };
  const showOnlySelected = () => {
    if (!selectedSolidIds.length) return;
    snapshot();
    const keep = new Set<string>();
    for (const g of model.nodes) for (const c of g.children) if (c.solidIds.some((id) => selectedSolidIds.includes(id))) keep.add(c.id);
    const hide: string[] = [];
    for (const g of model.nodes) {
      if (g.analyticOnly || locked.has(g.id)) continue;
      for (const c of g.children) if (!keep.has(c.id) && !locked.has(c.id)) hide.push(c.id);
    }
    setLayerState((s) => ({ ...s, hidden: hide, isolate: null }));
  };
  const invertVisible = () => {
    snapshot();
    const next: string[] = [];
    for (const g of model.nodes) {
      if (g.analyticOnly || locked.has(g.id)) continue;
      if (!g.children.length) { if (!hidden.has(g.id)) next.push(g.id); continue; }
      for (const c of g.children) {
        if (locked.has(c.id)) continue;
        const isHidden = hidden.has(g.id) || hidden.has(c.id);
        if (!isHidden) next.push(c.id);
      }
    }
    setLayerState((s) => ({ ...s, hidden: next, isolate: null }));
  };
  const showAll = () => { snapshot(); setLayerState((s) => ({ ...s, hidden: [], isolate: null })); };
  const applyView = (v: LayerViewState) => { snapshot(); setLayerState(() => ({ hidden: [...v.hidden], opacity: { ...v.opacity }, locked: [...v.locked], isolate: null })); };
  const saveView = () => {
    const name = window.prompt('Save current layer visibility as a named view (viewing preset only — exports always remain complete):', `View ${Object.keys(views).length + 1}`);
    if (!name || !name.trim()) return;
    const next = { ...views, [name.trim()]: captureHiddenSnapshot({ hidden: layerState.hidden, opacity: layerState.opacity, locked: layerState.locked }) };
    setViews(next); storageSet(`bw-layer-views-${project.id}`, next);
  };
  const peelRoof = () => {
    snapshot();
    const hide: string[] = [];
    for (const g of model.nodes) if (!locked.has(g.id) && (/roof-finish|roof-covering|covering/i.test(`${g.id} ${g.label}`))) { if (!g.children.length) hide.push(g.id); else g.children.forEach((c) => { if (!locked.has(c.id)) hide.push(c.id); }); }
    setHidden(hide, true);
  };
  const framingOnly = () => {
    snapshot();
    const hide: string[] = [];
    for (const g of model.nodes) {
      if (g.analyticOnly || locked.has(g.id)) continue;
      const isFrame = /framing|frame|structure/i.test(`${g.id} ${g.label}`);
      if (!isFrame) hide.push(g.id);
      else if (groupBy !== 'system') hide.push(g.id); // non-system grouping cannot prove all children are framing; hide whole group honestly
    }
    setHidden(hide, true);
  };
  const hiddenCount = (() => { let n = 0; const h = new Set(layerState.hidden); for (const g of model.nodes) for (const c of g.children) if (h.has(g.id) || h.has(c.id)) n += c.solidIds.length + c.existingIds.length; for (const g of model.nodes) if (!g.children.length && h.has(g.id)) n += g.solidIds.length; return n; })();

  return (
    <div className="inspector-body r3-layers" data-layer-groupby={groupBy}>
      <div className="info-callout"><Info size={15} /><div><b>Layer visibility is a viewing tool.</b> Hiding, dimming or isolating never deletes geometry or changes solver, fit, water, insulation, cost or purchase totals. Hidden objects still count. Complete exports and the packet always include every layer; saved views cannot suppress warnings.</div></div>
      <div className="r3-layer-toolbar">
        <label>Group by <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as LayerGroupBy)}><option value="system">Building system</option><option value="assembly">Assembly / module</option><option value="material">Material</option><option value="location">Location / zone</option></select></label>
        <div className="r22-palette-search small"><Search size={13} /><input type="text" placeholder="Search layers, solids, roles, materials…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        {query && <small className="muted">{matches.size} row(s) match “{query}”</small>}
      </div>
      <div className="r3-layer-actions">
        <button className="btn btn-ghost btn-sm" disabled={!selectedSolidIds.length} onClick={hideSelected} title="Hide selected (Alt+Shift+H)">Hide selected</button>
        <button className="btn btn-ghost btn-sm" disabled={!selectedSolidIds.length} onClick={showOnlySelected} title="Show only selected (Alt+Shift+S)">Show only</button>
        <button className="btn btn-ghost btn-sm" onClick={invertVisible} title="Invert visible/hidden (Alt+Shift+I)">Invert</button>
        <button className="btn btn-ghost btn-sm" disabled={!undoAvail} onClick={restorePrevious} title="Restore previous visibility (Alt+Shift+R)">Restore previous</button>
        <button className="btn btn-ghost btn-sm" onClick={showAll} title="Show all (Alt+Shift+A)">Show all</button>
        {selectedSolidIds.length > 0 && <button className="btn btn-ghost btn-sm" onClick={onRevealSelection} title="Temporarily reveal the selected solid without changing saved visibility">Reveal selection</button>}
      </div>
      <div className="r3-layer-count"><span className="pill subtle">{model.totalSolids} solids</span><span className="pill subtle">{model.totalExisting} existing object(s)</span><span className={`pill ${hiddenCount ? 'warn' : 'good'}`}>{hiddenCount} hidden (still counted in cost/checks)</span>{layerState.isolate && <span className="pill subtle">isolating one row</span>}<span className="muted small">Hidden rows use pattern chips as well as dimming.</span></div>
      <div className="r3-named-views">
        <span className="side-label in-panel">Named views</span>
        <button className="btn btn-ghost btn-sm" onClick={peelRoof}>Peel roof finish</button>
        <button className="btn btn-ghost btn-sm" onClick={framingOnly}>Framing only</button>
        <button className="btn btn-ghost btn-sm" onClick={saveView}>Save current…</button>
        {Object.keys(views).map((v) => <span key={v} className="r3-view-chip"><button className="btn btn-ghost btn-sm" onClick={() => applyView(views[v])}>{v}</button><button className="icon-btn xs" title="Delete named view" onClick={() => { const next = { ...views }; delete next[v]; setViews(next); storageSet(`bw-layer-views-${project.id}`, next); }}><X size={11} /></button></span>)}
      </div>
      <div className="r3-shortcuts muted small">Shortcuts: Alt+Shift+H hide selected · Alt+Shift+S show only · Alt+Shift+I invert · Alt+Shift+R restore previous · Alt+Shift+A show all · Esc clears selection/overlays.</div>
      <div className="r3-layer-tree">
        {model.nodes.map((g) => {
          const ts = triState(g, hidden);
          const isOpen = expanded[g.id] ?? (!!query || (groupBy === 'system' && ['grp:framing', 'grp:wall-sheathing', 'grp:roof-finish'].includes(g.id)));
          const gMatched = !query || matches.has(g.id) || g.children.some((c) => matches.has(c.id));
          if (!gMatched) return null;
          const gOpacity = layerState.opacity[g.id] ?? 1;
          return (
            <div key={g.id} className={`r3-layer-group ${ts === 'off' ? 'all-hidden' : ts === 'mixed' ? 'mixed-hidden' : ''} ${g.analyticOnly ? 'analytic' : ''}`} data-layer-row={g.id} data-layer-state={ts}>
              <div className="r3-layer-row group">
                <button className="icon-btn xs" onClick={() => setExpanded((e) => ({ ...e, [g.id]: !isOpen }))} title={isOpen ? 'Collapse' : 'Expand'}>{isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
                <label className="r3-layer-check" title={g.analyticOnly ? 'Analytic envelope layers have no separate 3D solid; toggle in Water/Insulation panel only' : locked.has(g.id) ? 'Locked — unlock to change visibility' : 'Toggle whole group'}>
                  <input type="checkbox" disabled={g.analyticOnly || locked.has(g.id)} checked={ts === 'on'} ref={(el) => { if (el) el.indeterminate = ts === 'mixed'; }} onChange={(e) => toggleNode(g, e.target.checked)} />
                </label>
                <span className={`r3-pattern pat-${(g.pattern ?? 'solid').replace(/[^a-z]/g, '')}`} aria-hidden="true" />
                <div className="r3-layer-name"><b>{g.label}</b><small>{g.sublabel}</small></div>
                {!g.analyticOnly && <>
                  <input className="r3-opacity" type="range" min={0.05} max={1} step={0.05} value={gOpacity} disabled={locked.has(g.id)} onChange={(e) => setOpacity(g.id, Number(e.target.value))} title={`Group opacity ${Math.round(gOpacity * 100)}%`} />
                  <span className="r3-opacity-val">{Math.round(gOpacity * 100)}%</span>
                  <button className={`icon-btn xs ${layerState.isolate === g.id ? 'on' : ''}`} disabled={locked.has(g.id)} onClick={() => setIsolate(g)} title="Isolate this group (hide all other rows; locked rows stay)"><Footprints size={12} /></button>
                  <button className={`icon-btn xs ${locked.has(g.id) ? 'on' : ''}`} onClick={() => toggleLock(g.id)} title={locked.has(g.id) ? 'Unlock row (allow hide/isolate to affect it)' : 'Lock row visibility (hide selected / show only / invert / isolate will not hide it)'}>{locked.has(g.id) ? '🔒' : '🔓'}</button>
                  <button className="icon-btn xs" onClick={() => onZoom(g.bounds)} title="Zoom 3D view to this group"><Maximize2 size={12} /></button>
                </>}
                {g.analyticOnly && <span className="pill subtle">analytic only</span>}
              </div>
              {isOpen && g.children.length > 0 && (
                <div className="r3-layer-children">
                  {g.children.filter((c) => !query || matches.has(c.id) || gMatched && (!query || `${g.label} ${g.sublabel}`.toLowerCase().includes(query.trim().toLowerCase()))).map((c) => {
                    const isHidden = hidden.has(g.id) || hidden.has(c.id);
                    const cOpacity = layerState.opacity[c.id] ?? 1;
                    return (
                      <div key={c.id} className={`r3-layer-row leaf ${isHidden ? 'is-hidden' : ''}`} data-layer-row={c.id} data-layer-state={isHidden ? 'off' : 'on'}>
                        <span className="r3-indent" />
                        <label className="r3-layer-check" title={locked.has(g.id) || locked.has(c.id) ? 'Locked' : 'Show/hide this solid (viewing only)'}>
                          <input type="checkbox" disabled={locked.has(g.id) || locked.has(c.id)} checked={!isHidden} onChange={(e) => toggleLeaf(g, c, e.target.checked)} />
                        </label>
                        <span className={`r3-pattern small pat-${(c.pattern ?? 'solid').replace(/[^a-z]/g, '')}`} aria-hidden="true" />
                        <div className="r3-layer-name"><b>{c.label}</b><small>{c.sublabel}</small></div>
                        {!c.analyticOnly && <>
                          <input className="r3-opacity" type="range" min={0.05} max={1} step={0.05} value={cOpacity} disabled={locked.has(g.id) || locked.has(c.id)} onChange={(e) => setOpacity(c.id, Number(e.target.value))} title={`Opacity ${Math.round(cOpacity * 100)}%`} />
                          <span className="r3-opacity-val">{Math.round(cOpacity * 100)}%</span>
                          <button className="icon-btn xs" disabled={locked.has(g.id) || locked.has(c.id)} onClick={() => { snapshot(); setLayerState((s) => { const keep = new Set([c.id]); const hide: string[] = []; for (const gg of model.nodes) for (const cc of gg.children) if (!keep.has(cc.id) && cc.id !== c.id && !locked.has(cc.id) && !locked.has(gg.id)) hide.push(cc.id); return { ...s, hidden: hide, isolate: c.id }; }); }} title="Isolate this solid (hide all other rows)"><Footprints size={12} /></button>
                          <button className={`icon-btn xs ${locked.has(c.id) ? 'on' : ''}`} onClick={() => toggleLock(c.id)} title={locked.has(c.id) ? 'Unlock solid' : 'Lock solid visibility'}>{locked.has(c.id) ? '🔒' : '🔓'}</button>
                          <button className="icon-btn xs" onClick={() => onZoom(c.bounds)} title="Zoom 3D view to this solid"><Maximize2 size={12} /></button>
                        </>}
                      </div>
                    );
                  })}
                </div>
              )}
              {isOpen && g.analyticOnly && g.children.length > 0 && (
                <div className="r3-layer-children analytic-list">
                  {g.children.map((c) => <div key={c.id} className="r3-layer-row leaf analytic" data-layer-row={c.id}><span className="r3-indent" /><div className="r3-layer-name"><b>{c.label}</b><small>{c.sublabel}</small></div><span className="pill subtle">no solid</span></div>)}
                </div>
              )}
            </div>
          );
        })}
        {model.nodes.length === 0 && <div className="empty-note small">No modeled solids or existing objects yet. Add a module or palette object to populate the layer tree.</div>}
      </div>
      <div className="hint-line">Hidden counts are reported above. Selected/highlighted pieces are revealed temporarily in the viewport; deselecting restores the saved hidden state. <b>Water/Insulation layer “Present” checkboxes are different:</b> they are physical removal operations that change R, quantities and findings. This tree never does.</div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Round 4: in-app independent fabrication audit
// ---------------------------------------------------------------------------
interface AuditIssueLite { code: string; severity: 'error' | 'warning'; title: string; message: string; partId?: string; unitId?: string; stockId?: string; stepId?: string; label?: string; affected?: string; fixHint?: string }
interface AuditResultLite { ok: boolean; projectId?: string; inputFingerprint?: string; scope?: string; revisionNumber?: number; manifestSummary?: string; packet?: { projectName?: string; revisionNumber?: number; fingerprint?: string }; counts: { errors: number; warnings: number; stocks: number; demands: number; cuts: number; hardware: number; steps: number; accessories: number }; totals?: { inventoryCopies: number; purchaseCopies: number; purchasedPacks: number }; issues: AuditIssueLite[]; checked: string[]; limits: string[] }

const AUDIT_CATEGORY_DEFS: Array<{ id: string; label: string; test: (code: string) => boolean; note: string }> = [
  { id: 'packet', label: 'Packet integrity & revision binding', test: (c) => /^(PACKET_|FINGERPRINT_|ALLOWANCE_PROJECT|CONTRADICTORY_|STALE_|PACKET_REVISION|DEMAND_MALFORMED|DUPLICATE_UNIT|MISSING_UNIT|UNIT_ID_FORMAT|UNIT_QTY_INDEX|ORPHAN_CUT|MISSING_CUT|DUPLICATE_CUT|LABEL_MISMATCH|GEOMETRY_ID)/.test(c), note: 'manifest/project/shopping fingerprints, counts, labels, unit coverage' },
  { id: 'material', label: 'Material compatibility & qualification', test: (c) => /^(STOCK_|MATERIAL_|QUALIFICATION_|UNVERIFIED_RESAW|WRONG_STOCK_ID|DUPLICATE_PHYSICAL|UNIT_LINK)/.test(c), note: 'actual section/thickness, grade, treatment, exposure, species, span rating, unit→solid links' },
  { id: 'cut', label: 'Cut feasibility & stock conservation', test: (c) => /^(CUT_|SHEET_|IMPOSSIBLE_KERF|INTACT_PIECE|SECTION_GEOMETRY|CONTRADICTORY_LEFTOVER|CONTRADICTORY_YIELD|STOCK_USAGE|STOCK_CAPACITY)/.test(c), note: 'kerf/trim fit, overlap, order, closed dimensions, stock use/capacity' },
  { id: 'installation', label: 'Installation & hardware obligations', test: (c) => /^(STEP|CYCLIC_|MISSING_DEPENDENCY|ORPHAN_HARDWARE|ORPHAN_STEP|MISSING_INSTALLATION|INSTALLATION_|UNASSIGNED_INSTALLATION|MISSING_REQUIRED_OBLIGATION|MISSING_WATERPROOFING|ACCESSORY_|HARDWARE_|SHOPPING_|CONTRADICTORY_COUNT)/.test(c), note: 'step DAG, unit assignment, orphan hardware, independent accessories/obligations, procurement rows' },
  { id: 'spatial', label: 'Spatial fit & contact/support coherence', test: (c) => /^(SPATIAL_|SOLID_OUTSIDE_SPACE)/.test(c), note: 'room bounds, disconnected members, independent whole-system obligations; full structural analysis remains out of scope' },
];

export function AuditPanel({ project, analysis, onSelectUnit, onSelectPart, onPreview, toast, previewing = false, onFocusIssue }: {
  project: Project; analysis: Analysis; previewing?: boolean; onFocusIssue?: (issue: ValidationIssue) => void;
  onSelectUnit: (unitId: string) => void; onSelectPart: (partId: string) => void;
  onPreview: (ops: any[], label: string) => Promise<any>; toast: (m: string, k?: string) => void;
}) {
  const [storedRes, setRes] = useState<AuditResultLite | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const requestEpoch = useRef(0);
  const binding = analysis.inputFingerprint;
  const res = !previewing && storedRes?.inputFingerprint === binding && storedRes?.projectId === project.id && storedRes?.revisionNumber === project.revisionNumber ? storedRes : null;
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AuditIssueLite | null>(null);
  const run = useCallback(async () => {
    if (previewing || !binding) return;
    const epoch = ++requestEpoch.current;
    setLoading(true); setRes(null); setSelected(null); setAuditError(null);
    try {
      const r: AuditResultLite = await api(`/api/projects/${project.id}/audit?revision=${project.revisionNumber}&inputFingerprint=${encodeURIComponent(binding)}`);
      if (epoch !== requestEpoch.current) return;
      if (r.scope !== 'committed-packet-only' || r.inputFingerprint !== binding || r.projectId !== project.id || r.revisionNumber !== project.revisionNumber) throw new Error('Server audit is not for the displayed committed inputs. Refresh workspace.');
      setRes(r);
    } catch (e) { if (epoch === requestEpoch.current) { setAuditError((e as Error).message); toast(`Audit endpoint failed: ${(e as Error).message}`, 'err'); } }
    finally { if (epoch === requestEpoch.current) setLoading(false); }
  }, [project.id, project.revisionNumber, binding, previewing, toast]);
  useEffect(() => {
    setRes(null); setSelected(null); setAuditError(null); setLoading(false);
    if (!previewing) void run();
    let disposed = false;
    const checkContext = async () => {
      if (previewing || !binding) return;
      try {
        const live = await api(`/api/projects/${project.id}/analysis-context`);
        if (!disposed && (live.inputFingerprint !== binding || live.revisionNumber !== project.revisionNumber)) {
          ++requestEpoch.current; setRes(null); setSelected(null); setLoading(false); setAuditError('Committed design, inventory or catalog changed in another tab. Refresh the workspace before trusting or correcting this packet.');
        }
      } catch { if (!disposed) { ++requestEpoch.current; setRes(null); setSelected(null); setLoading(false); setAuditError('Could not confirm current committed inputs. Re-run after reconnecting.'); } }
    };
    const timer = !previewing ? window.setInterval(()=>void checkContext(),4000) : null;
    window.addEventListener('focus', checkContext);
    return () => { disposed = true; ++requestEpoch.current; if(timer!==null) window.clearInterval(timer); window.removeEventListener('focus', checkContext); };
  }, [run, project.id, project.revisionNumber, binding, previewing]);
  const selectIssue = (i: AuditIssueLite) => {
    setSelected(i);
    if (i.unitId) onSelectUnit(i.unitId);
    else if (i.partId) onSelectPart(i.partId);
  };
  const previewCorrection = async (i: AuditIssueLite) => {
    if (previewing || !res || !binding) return;
    try {
      const r = await api(`/api/projects/${project.id}/audit/correct-preview`, { method: 'POST', body: { code: i.code, unitId: i.unitId, affected: i.affected, expectedRevision: project.revisionNumber, expectedInputFingerprint: binding } });
      if (r.supported) await onPreview(r.operations, r.label);
      else toast(r.message, 'info');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const envPhysical = analysis.envelope?.physical;
  const errors = res?.counts.errors ?? 0, warnings = res?.counts.warnings ?? 0;
  const qualWarnings = (res?.issues ?? []).filter((i) => /QUALIFICATION_EVIDENCE|MATERIAL_QUALIFICATION/.test(i.code)).length;
  const readiness = !res ? 'Audit pending…' : errors > 0 ? `Packet FAILS ${errors} independent check${errors === 1 ? '' : 's'}. Do not buy or cut from this packet until corrected.` : warnings > 0 ? `Quantities and links reconcile. ${warnings} evidence/qualification item${warnings === 1 ? '' : 's'} need review (${qualWarnings} material evidence). This is not an approval.` : 'Committed packet only: quantities, links and packet checks reconcile. Physical shopping, cutting and construction release is withheld; review the applicable holds above.';
  return (
    <div className="dock-body r3-audit" data-audit-ready={res ? '1' : '0'} data-audit-ok={res ? (res.ok ? '1' : '0') : ''}>
      <div className="dock-toolbar">
        <div><strong><Layers size={14} /> Independent fabrication audit — what did the packet actually verify?</strong><div className="muted small">Runs the standalone auditor rules on the committed packet (manifest + project snapshot + shopping.csv) without generator/allocation helpers. Frozen originals are never modified; a correction is offered as a preview only.</div></div>
        <span className="flex-spacer" />
        <button className="btn btn-ghost btn-sm" onClick={() => void run()} disabled={loading || previewing || !binding}>{loading ? 'Auditing…' : 'Re-run audit'}</button>
      </div>
      <Readiness analysis={analysis} onFocusIssue={onFocusIssue} />
      {previewing ? <div className="empty-note big" role="status">PREVIEW — this design is not committed. No committed packet result is displayed. Commit or discard to run the independent audit.</div> : !res ? <div className="empty-note big" role="status">{auditError || (loading ? 'Auditing the committed packet…' : 'Awaiting a current committed analysis.')}</div> : (
        <>
          <div className={`r3-audit-readiness ${errors ? 'bad' : 'warn'}`} data-readiness={errors ? 'fail' : warnings ? 'review' : 'pass'} role="status">
            {errors ? <AlertTriangle size={16} /> : warnings ? <Info size={16} /> : <CheckCircle2 size={16} />}
            <div><strong>{readiness}</strong><small>Revision {res.packet?.revisionNumber ?? project.revisionNumber} · fingerprint {res.packet?.fingerprint ?? '?'} · {res.manifestSummary}</small></div>
          </div>
          <div className="r3-audit-cats">
            {AUDIT_CATEGORY_DEFS.map((cat) => {
              const list = res.issues.filter((i) => cat.test(i.code));
              const e = list.filter((i) => i.severity === 'error').length, w = list.filter((i) => i.severity === 'warning').length;
              const status = e ? 'fail' : w ? 'review' : 'pass';
              return <div key={cat.id} className={`r3-audit-cat ${status}`} data-audit-category={cat.id} data-audit-cat-status={status}><div className="cat-top"><span>{cat.label}</span><b>{e ? `${e} FAIL` : w ? `${w} REVIEW` : 'PASS'}</b></div><div className="cat-counts">{e} error(s) · {w} warning(s)</div><small>{cat.note}</small></div>;
            })}
            <div className="r3-audit-cat unsupported" data-audit-category="code-engineering" data-audit-cat-status="unsupported"><div className="cat-top"><span>Code, engineering & physical simulation</span><b>NOT ESTABLISHED</b></div><div className="cat-counts">0 approved</div><small>Local code edition/amendments, permit/zoning, sealed engineering, manufacturer hinge/slide motion, watertightness, hygrothermal/condensation and energy compliance are not established by packet reconciliation.</small></div>
          </div>
          {envPhysical?.findings?.length ? <div className="r3-audit-physical"><span className="pill warn">Geometry-derived envelope findings ({envPhysical.findings.length})</span> <small>These come from the Water &amp; Heat physical inspection and are separate from packet reconciliation; open Water &amp; Heat for measured gaps, obstructions and source labels.</small></div> : null}
          <div className="r3-audit-layout">
            <div className="r3-audit-issues">
              <div className="side-label in-panel">Findings ({res.issues.length}) — click a row to select the exact part/unit/stock</div>
              {res.issues.length === 0 && <div className="r3-status-box good">No packet audit findings. {res.counts.demands} demanded units, {res.counts.cuts} cuts, {res.counts.stocks} physical stock copies, {res.counts.steps} steps and {res.counts.hardware} hardware lines reconcile in this packet.</div>}
              {res.issues.map((i, idx) => <button key={`${i.code}-${i.unitId ?? i.affected ?? idx}`} className={`r3-audit-issue ${i.severity} ${selected?.code === i.code && selected?.unitId === i.unitId && selected?.affected === i.affected ? 'selected' : ''}`} onClick={() => selectIssue(i)} data-audit-issue={i.code}>
                <span className={`tag ${i.severity === 'error' ? 'lock' : 'subtle'}`}>{i.severity}</span><code>{i.code}</code><strong>{i.title}</strong><small>{i.affected ?? i.label ?? ''}{i.unitId ? ` · unit ${i.unitId}` : ''}{i.stockId ? ` · stock ${i.stockId}` : ''}</small>
              </button>)}
            </div>
            <div className="r3-audit-detail">
              {selected ? <>
                <div className="sel-card" data-audit-selected-issue={selected.code}>
                  <div className="sel-title"><AlertTriangle size={15} /><strong>{selected.title}</strong></div>
                  <div className="kv"><span>Code / severity</span><span><code>{selected.code}</code> · {selected.severity}</span></div>
                  {selected.affected && <div className="kv"><span>Affected</span><span>{selected.affected}</span></div>}
                  {selected.partId && <div className="kv"><span>Part</span><code>{selected.partId}</code></div>}
                  {selected.unitId && <div className="kv"><span>Cut unit</span><code>{selected.unitId}</code></div>}
                  {selected.stockId && <div className="kv"><span>Stock copy</span><code>{selected.stockId}</code></div>}
                  {selected.stepId && <div className="kv"><span>Step</span><code>{selected.stepId}</code></div>}
                  <div className="sel-sub">Measured discrepancy / evidence</div><p className="r3-msg">{selected.message}</p>
                  {selected.fixHint && <div className="sel-note">{selected.fixHint}</div>}
                  <div className="btn-row"><button className="btn btn-primary btn-sm" onClick={() => void previewCorrection(selected)}>Preview corrected revision</button><button className="btn btn-ghost btn-sm" onClick={() => { if (selected.unitId) onSelectUnit(selected.unitId); else if (selected.partId) onSelectPart(selected.partId); else toast('This issue is not tied to a selectable unit/part.', 'info'); }}>Select affected piece</button></div>
                  <small className="muted">The frozen packet, original revisions and actual purchase ticks are kept intact. Correction preview is non-committing; if no automatic correction is implemented the auditor says so explicitly.</small>
                </div>
              </> : <div className="empty-note small">Select a finding to inspect the measured discrepancy and jump to its part/unit/stock. {res.issues.length === 0 ? 'The checks below still ran and are listed exactly.' : ''}</div>}
              <div className="side-label in-panel">Checks exercised exactly ({res.checked.length})</div>
              <div className="r3-audit-checks">{res.checked.map((c) => <code key={c}>{c}</code>)}</div>
              <div className="side-label in-panel">Unsupported / not established by this packet</div>
              <ul className="r3-list">{res.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
