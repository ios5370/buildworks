import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis, Project, Solid } from '../engine/types';
import { renderRafterFabricationSvg, renderRidgeSectionSvg, renderWallSeatSvg } from '../engine/roofDrawings';

export type RoofViewPreset = 'complete' | 'peel-roof' | 'ridge' | 'rafter-left' | 'rafter-right' | 'wall-seat' | 'gable-end';

const fmt = (v: number, d = 3) => Number(v.toFixed(d)).toString();

export function RoofJointPanel({
  project, analysis, preview, activePreset, onPreviewPitch, onCommitPitch, onDiscardPreview, onOps, onPreview, onViewPreset, onSelectSide, toast,
}: {
  project: Project;
  analysis: Analysis;
  preview: { token: string; project: Project; analysis: Analysis; label: string; baseRevision: number; changes: string[]; diff: any } | null;
  activePreset: RoofViewPreset;
  onPreviewPitch: (value: number, release: boolean) => void | Promise<void>;
  onCommitPitch: (value: number) => void | Promise<void>;
  onDiscardPreview: () => void;
  onOps: (ops: any[], label: string) => Promise<any>;
  onPreview?: (ops: any[], label: string) => Promise<any> | void;
  onViewPreset: (preset: RoofViewPreset) => void;
  onSelectSide: (side: 'left' | 'right', viewRafter: boolean) => void;
  toast: (m: string, k?: string) => void;
}) {
  const dp = preview?.project ?? project;
  const da = preview?.analysis ?? analysis;
  const roof = da.roof;
  const node = dp.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
  const params: Record<string, any> = node?.params ?? {};
  const committedPitch = Number(analysis.roof?.pitchRisePerRun ?? params.pitch ?? 3);
  const [pitchValue, setPitchValue] = useState<number>(committedPitch);
  const [pitchText, setPitchText] = useState<string>(String(committedPitch));
  const [fabSide, setFabSide] = useState<'left' | 'right'>('right');
  const draggingRef = useRef(false);
  const committingRef = useRef(false);
  const pitchValueRef = useRef<number>(committedPitch);
  useEffect(() => { pitchValueRef.current = pitchValue; }, [pitchValue]);
  useEffect(() => {
    const now = Number(analysis.roof?.pitchRisePerRun ?? params.pitch ?? 3);
    if (!draggingRef.current && !committingRef.current) { setPitchValue(now); setPitchText(String(Number(now.toFixed(3)))); }
  }, [project.id, project.revisionNumber, analysis.roof?.pitchRisePerRun]);
  useEffect(() => { committingRef.current = false; }, [preview?.token, project.revisionNumber]);
  useEffect(() => { if (activePreset === 'rafter-left') { setFabSide('left'); } else if (activePreset === 'rafter-right') { setFabSide('right'); } }, [activePreset]);

  const livePitch = Number(roof?.pitchRisePerRun ?? pitchValue);
  const liveAngle = Number(roof?.angleDeg ?? (Math.atan(livePitch / 12) * 180 / Math.PI));
  const commitPitch = async (v: number) => {
    if (committingRef.current) return;
    const current = Number(analysis.roof?.pitchRisePerRun ?? params.pitch ?? 3);
    draggingRef.current = false;
    if (!Number.isFinite(v)) return;
    if (Math.abs(v - current) < 1e-9) {
      if (preview) onDiscardPreview();
      setPitchValue(current); setPitchText(String(current));
      return;
    }
    committingRef.current = true;
    await onCommitPitch(v);
    setTimeout(() => { committingRef.current = false; }, 500);
  };
  const applyExact = (raw: string) => {
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0.5 || v > 12) { toast('Roof pitch must be between 0.5 and 12 in rise per 12 in run. Nothing was clamped silently.', 'err'); setPitchText(String(livePitch)); return; }
    const rounded = Math.round(v * 10000) / 10000;
    setPitchValue(rounded); setPitchText(String(rounded));
    void commitPitch(rounded);
  };
  const setParam = async (key: string, value: unknown, label: string) => {
    if (!node) return;
    if (preview) { toast('Commit or discard the active pitch/roof preview before changing another roof parameter.', 'info'); return; }
    await onOps([{ op: 'setNodeParam', nodeId: node.id, key, value }], label);
  };

  if (!roof) {
    return <div className="dock-body r5-roof-panel"><div className="empty-note big">This project has no shed gable roof. Add a shed.gable component to use the roof joint panel.</div></div>;
  }
  const diffs: string[] = [];
  if (preview?.diff) {
    for (const k of ['geometry', 'cuts', 'cost', 'checks', 'tools'] as const) for (const line of (preview.diff[k] ?? []).slice(0, 5)) diffs.push(`${k}: ${line}`);
  }
  const checks = roof.checks.filter((c) => c.severity !== 'info' || /ridge-gap/.test(c.code));
  const r = roof.rafterFabrication[fabSide];
  const binding = new URLSearchParams({ revision: String(project.revisionNumber), inputFingerprint: analysis.inputFingerprint ?? '', side: fabSide }).toString();
  const mayExport = !preview && !!analysis.inputFingerprint;
  const openTemplate = () => { if (mayExport && roof.readiness.ready) window.open(`/api/projects/${project.id}/roof/rafter-template?${binding}`, '_blank', 'noopener'); };
  const openSvg = (kind: 'ridge-section' | 'wall-seat' | 'rafter-fabrication') => { if (mayExport) window.open(`/api/projects/${project.id}/roof/${kind}.svg?${binding}`, '_blank', 'noopener'); };

  return (
    <div className="dock-body r5-roof-panel" data-roof-panel="1" data-roof-pitch={fmt(livePitch, 4)} data-roof-angle={fmt(liveAngle, 4)} data-roof-status={roof.joint.status} data-roof-readiness={roof.readiness.ready ? 'ready' : 'hold'} data-roof-preview={preview ? '1' : '0'}>
      <div className="r5-roof-head">
        <div>
          <strong>Roof joint — finished geometry, pitch and rafter fabrication</strong>
          <div className="muted small">One authoritative roof model drives the 3D view, section, collision checks, cut list, manifest evidence and auditor. Left/right rafters terminate on opposite ridge board faces; no roof-specific overlap exemption exists. {preview ? <b> · PREVIEWING pitch {fmt(livePitch, 3)}:12 (not committed; use the preview banner to commit/discard)</b> : null}</div>
        </div>
        <div className="btn-row" style={{ gap: 6, alignItems: 'center' }}>
          <span className={`pill ${roof.joint.status === 'verified' ? 'good' : roof.joint.status === 'verified-with-warning' ? 'warn' : 'bad'}`} data-roof-status-pill="1" title="Geometric joint profile result">{roof.joint.status.replace(/-/g, ' ')}</span>
          <span className={`pill ${roof.readiness.ready ? 'warn' : 'bad'}`} data-roof-readiness-pill="1" title="Build readiness is separate from geometry. Holds block ordering/fabrication.">{roof.readiness.ready ? 'Roof checks screened' : 'build held'}</span>
        </div>
      </div>

      <div className="r5-roof-top">
        <div className="r5-roof-left">
      <section className="r5-pitch-card" aria-label="Live roof pitch control">
        <div className="r5-pitch-top">
          <label htmlFor="r5-pitch-range"><strong>Roof pitch — rise per 12 units run</strong></label>
          <div className="r5-pitch-readout"><b data-pitch-readout="1">{fmt(livePitch, 3)} : 12</b><span> = {fmt(liveAngle, 3)}° from horizontal</span><span className="muted"> · slope ratio {fmt(livePitch / 12, 5)} · ridge apex {fmt(roof.metrics.ridgeApexTopY, 3)} in</span></div>
        </div>
        <div className="r5-pitch-row">
          <input id="r5-pitch-range" data-pitch-slider="1" type="range" min={0.5} max={12} step={0.5} value={pitchValue}
            onPointerDown={() => { draggingRef.current = true; }}
            onChange={(e) => { const v = Number(e.target.value); draggingRef.current = true; setPitchValue(v); setPitchText(String(v)); if (!committingRef.current) void onPreviewPitch(v, false); }}
            onPointerUp={() => { void commitPitch(pitchValueRef.current); }}
            onTouchEnd={() => { void commitPitch(pitchValueRef.current); }}
            onKeyUp={(e) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) void commitPitch(pitchValueRef.current); }}
            aria-valuetext={`${fmt(livePitch, 3)} in rise per 12 in run, angle ${fmt(liveAngle, 3)} degrees`} />
          <div className="r5-pitch-exact">
            <label htmlFor="r5-pitch-exact"><small>Exact rise / 12</small></label>
            <input id="r5-pitch-exact" data-pitch-exact="1" type="number" min={0.5} max={12} step={0.25} value={pitchText}
              onChange={(e) => { const t = e.target.value; setPitchText(t); const v = Number(t); if (Number.isFinite(v) && v >= 0.5 && v <= 12) { setPitchValue(v); if (!committingRef.current) void onPreviewPitch(v, false); } }}
              onBlur={(e) => applyExact(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); } }}
              aria-label="Exact roof pitch rise per 12 run" />
            <span>in / 12 in</span>
          </div>
          <div className="r5-pitch-note small">Drag updates the live preview; release commits a new revision with the exact pitch. If a lock blocks the edit, the previous accepted geometry stays live. Slider range 0.5–12:12 (step 0.5); exact input accepts decimals.</div>
        </div>
      </section>

      <div className="r5-roof-tools">
        <div className="r5-roof-controls">
          <span className="side-label in-panel">Roof assembly &amp; member controls</span>
          <label>Method <select data-roof-param="roofAssembly" value={params.roofAssembly ?? 'ridge-board'} onChange={(e) => void setParam('roofAssembly', e.target.value, `Roof construction method → ${e.target.value}`)}>
            <option value="ridge-board">Ridge board (verified geometry)</option>
            <option value="structural-ridge-beam">Structural ridge beam (UNSUPPORTED)</option>
            <option value="rafter-pair-direct">Paired rafters direct (UNSUPPORTED)</option>
            <option value="beam-supported">Beam-supported (UNSUPPORTED)</option>
            <option value="engineered-truss">Engineered truss (UNSUPPORTED)</option>
          </select></label>
          <label>Rafter <select data-roof-param="rafterNominal" value={params.rafterNominal ?? '2x6'} onChange={(e) => void setParam('rafterNominal', e.target.value, `Rafter section → ${e.target.value}`)}>{['2x4', '2x6', '2x8', '2x10'].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label>Ridge <select data-roof-param="ridgeNominal" value={params.ridgeNominal ?? params.rafterNominal ?? '2x6'} onChange={(e) => void setParam('ridgeNominal', e.target.value, `Ridge board size → ${e.target.value}`)}>{['2x4', '2x6', '2x8', '2x10'].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label>Ridge actual thickness <select data-roof-param="ridgeThickness" value={Number(params.ridgeThickness ?? 1.5)} onChange={(e) => void setParam('ridgeThickness', Number(e.target.value), `Ridge board thickness → ${e.target.value} in`)}><option value={1.5}>1.5 in (single)</option><option value={3}>3.0 in (built-up double)</option></select></label>
          <label>Eave overhang <input data-roof-param="roofOverhangSide" type="number" min={0} max={24} step={1} defaultValue={params.roofOverhangSide ?? 12} key={`oh-${project.id}-${project.revisionNumber}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== Number(params.roofOverhangSide ?? 12)) void setParam('roofOverhangSide', Math.max(0, Math.min(24, v)), `Eave overhang → ${v} in`); }} /> in</label>
          <label>Rafter support <select data-roof-param="rafterSeat" value={params.rafterSeat ?? 'birdsmouth'} onChange={(e) => void setParam('rafterSeat', e.target.value, `Rafter support detail → ${e.target.value}`)}><option value="birdsmouth">Birdsmouth seat/heel notch</option><option value="unnotched">Unnotched (bearing unresolved)</option></select></label>
          <label>Tail cut <select data-roof-param="tailCut" value={params.tailCut ?? 'plumb'} onChange={(e) => void setParam('tailCut', e.target.value, `Rafter tail cut → ${e.target.value}`)}><option value="plumb">Plumb</option><option value="square">Square</option></select></label>
        </div>
        <div className="r5-view-presets">
          <span className="side-label in-panel">Inspect views (visual only — never changes results)</span>
          <div className="btn-row">
            {([['peel-roof', 'Peel roof'], ['complete', 'Restore complete roof'], ['ridge', 'Ridge isolated'], ['rafter-left', 'Left rafter'], ['rafter-right', 'Right rafter'], ['wall-seat', 'Eave seat'], ['gable-end', 'Gable end']] as Array<[RoofViewPreset, string]>).map(([id, label]) => <button key={id} data-roof-view={id} className={`btn btn-sm ${activePreset === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onViewPreset(id)}>{label}</button>)}
          </div>
          <small className="muted">Front / Iso / Top / Fit camera buttons remain in the 3D viewport. View presets hide/show solids and zoom; they do not edit the model.</small>
        </div>
      </div>

        </div>
        <div className="r5-roof-right">
          <section className="r5-svg-card r5-ridge-live-card">
            <div className="r5-card-head"><strong>Transverse ridge section — actual finished profiles (linked to live pitch)</strong><div className="btn-row"><button className="btn btn-ghost btn-sm" onClick={() => { setFabSide('right'); onSelectSide('right', false); }}>Highlight right</button><button className="btn btn-ghost btn-sm" onClick={() => { setFabSide('left'); onSelectSide('left', false); }}>Highlight left</button><button className="btn btn-ghost btn-sm" disabled={!mayExport} onClick={() => openSvg('ridge-section')}>Open SVG</button></div></div>
            <div className="r5-svg-scroll" dangerouslySetInnerHTML={{ __html: renderRidgeSectionSvg(dp, da, { selectedSide: activePreset === 'rafter-left' ? 'left' : activePreset === 'rafter-right' ? 'right' : fabSide, compact: true, width: 760 }) }} />
          </section>
        </div>
      </div>

      <div className="r5-roof-metrics metric-row">
        <div className="metric"><span>Pitch / angle</span><strong>{fmt(livePitch, 2)} : 12</strong><small>{fmt(liveAngle, 3)}° · top line y = {fmt(roof.metrics.ridgeApexTopY, 3)} − |x|·{fmt(roof.pitchRatio, 5)}</small></div>
        <div className="metric"><span>Ridge joint</span><strong>{fmt(roof.joint.leftContactDepthIn, 3)} / {fmt(roof.joint.requiredContactDepthIn, 3)} in</strong><small>contact on {roof.ridge.nominal} face ({fmt(roof.joint.contactRatio * 100, 1)}%); face deficit {fmt(roof.ridge.faceDeficitIn, 3)} in; rafter gap across board {fmt(roof.joint.rafterRafterGapIn, 3)} in</small></div>
        <div className="metric"><span>Rafter blank</span><strong>{fmt(roof.metrics.rafterBlankLengthIn, 3)} in</strong><small>{roof.metrics.rafterQty} × {roof.rafter.nominal} {fmt(roof.rafter.depthIn, 2)} in deep; plumb face {fmt(roof.rafter.plumbFaceLengthIn, 3)} in; station diff {fmt(roof.rafter.stationDifferenceIn, 3)} in</small></div>
        <div className="metric"><span>Seat / bearing</span><strong>{roof.seat.detail === 'birdsmouth' ? `${fmt(roof.seat.bearingWidthIn, 3)} in bearing` : 'UNRESOLVED'}</strong><small>notch {fmt(roof.seat.notchDepthPerpIn, 3)} in perp ({fmt(roof.seat.notchFraction * 100, 1)}% ≤ {fmt(roof.seat.maxNotchFraction * 100, 0)}%); heel {fmt(roof.seat.heelHeightVerticalIn, 3)} in above plate; {roof.seat.bearingOk ? 'bearing OK' : 'INSUFFICIENT'}</small></div>
        <div className="metric"><span>Sheathing / overlap</span><strong>{fmt(roof.joint.rafterSheathingOverlapAreaLeftSqIn + roof.joint.rafterSheathingOverlapAreaRightSqIn, 3)} sq in</strong><small>slope length {fmt(roof.sheathing.slopeLengthIn, 3)} in; ridge gap {fmt(roof.sheathing.ridgeGapIn, 3)} in underside; roof area {fmt(roof.metrics.roofAreaSqFt, 2)} sq ft</small></div>
      </div>

      <section className="r5-svg-card r5-deck-card" data-roof-deck="1">
        <div className="r5-card-head">
          <strong>Roof panels, seams, overhang and build readiness (Round 6)</strong>
          <div className="btn-row"><span className={`pill ${roof.readiness.ready ? 'warn' : 'bad'}`}>{roof.readiness.ready ? 'Roof checks screened' : 'held'}</span><span className="muted small">{roof.readiness.blocks.length} unresolved item(s)</span></div>
        </div>
        <div className="r5-deck-grid">
          <div><small>Panel span equation</small><b>{roof.deck.spanEquation}</b></div>
          <div><small>Wall depth / target / achieved</small><b>{fmt(roof.deck.wallDepthIn, 4)} / {fmt(roof.deck.targetDepthIn, 4)} / {fmt(roof.deck.actualRoofDepthIn, 4)} in</b></div>
          <div><small>Requested / achieved projection per gable</small><b>{fmt(roof.deck.requestedPerEndIn, 4)} / {fmt(roof.deck.achievedPerEndIn, 4)} in (delta {fmt(roof.deck.deltaPerEndIn, 4)} in)</b></div>
          <div><small>Panel material vs covered plan vs open seams</small><b>{fmt(roof.deck.panelMaterialAreaSqIn, 1)} / {fmt(roof.deck.coveredPlanAreaSqIn, 1)} / {fmt(roof.deck.seamGapAreaSqIn, 1)} sq in</b></div>
          <div><small>Ridge assembly</small><b>{roof.ridge.thicknessIn === 3 ? '2 separate 1.5 in plies (connection schedule unresolved - do not order/fabricate)' : Math.abs(roof.ridge.thicknessIn - 1.5) < 1e-9 ? '1 x 1.5 in actual ridge board' : `UNSUPPORTED ${fmt(roof.ridge.thicknessIn, 2)} in placeholder - no orderable part`}</b></div>
          <div><small>Panel seam framing</small><select value={params.roofSeamSupport ?? "regular"} disabled={!!preview} onChange={e => { void setParam("roofSeamSupport", e.target.value, "Change roof seam framing"); }}><option value="regular">Regular spacing</option><option value="align-seams">Align stations to seams</option></select></div><div><small>Panel seams / backing</small><b>{roof.deck.seamPositionsZIn.length ? roof.deck.seamPositionsZIn.map((z) => `${fmt(z, 3)} in`).join(', ') : 'none (single panel layout)'} - {roof.checks.some((c) => c.code === 'roof.seam-backing') ? 'align rafter stations or provide designed backing' : 'backed by rafters'}</b></div>
        </div>
        {!preview && onPreview && node && roof.deck.wallDepthIn === 96 && Number(params.width ?? 96) === 96 && roof.deck.panelWidthIn === 47.875 && roof.deck.requestedPerEndIn === 0 && roof.ridge.depthIn === 5.5 && roof.pitchRisePerRun === 3 && <div className="r5-preview-diff"><b>Compare a fully backed roof geometry:</b> explicit 96 × 143.875 in footprint, 2×8 ridge board and seam-aligned rafters. This increases the shed footprint and estimated cost; it does not approve load, site or weather details. The preview recalculates quantities and hard constraints without changing this revision. <button className="btn btn-sm btn-primary" onClick={() => { void onPreview([{op:'setNodeParam',nodeId:node.id,key:'ridgeNominal',value:'2x8'},{op:'setNodeParam',nodeId:node.id,key:'depth',value:143.875},{op:'setNodeParam',nodeId:node.id,key:'roofSeamSupport',value:'align-seams'}], 'Compare physically backed full-panel roof geometry'); }}>Compare geometry</button></div>}
        {roof.readiness.blocks.length > 0 && <ul className="r5-readiness-blocks" data-readiness-blocks="1">{roof.readiness.blocks.map((b, i) => <li key={i}><code>{b.code}</code> {b.message}</li>)}</ul>}
        <details className="r5-field-notes" open={!roof.readiness.ready && Math.abs(roof.deck.deltaPerEndIn) > 1e-8}><summary>Compare exact-span / panel-count / trim alternatives ({roof.deck.options.length}) - preview before accepting; nothing changes silently</summary>
          <table className="data-table compact r5-deck-options"><thead><tr><th>Option</th><th>Panels/slope</th><th>Span (in)</th><th>Projection/gable</th><th>Delta/gable</th><th>Sheet delta$ (sample)</th><th>Cuts / tooling / constraints</th><th /></tr></thead><tbody>
            {roof.deck.options.map((o) => {
              const applyOps = o.id === 'accept-projection' && o.projectionPerEndIn >= 0 && Math.abs(o.projectionPerEndIn - Number(params.roofOverhangEnd ?? 0)) > 1e-6
                ? [{ op: 'setNodeParam', nodeId: node?.id, key: 'roofOverhangEnd', value: o.projectionPerEndIn }]
                : o.id === 'reduce-depth' && Number(params.roofOverhangEnd ?? 0) === 0
                  ? [{ op: 'setNodeParam', nodeId: node?.id, key: 'depth', value: roof.deck.actualRoofDepthIn }]
                  : null;
              return <tr key={o.id} data-deck-option={o.id}><td><b>{o.label}</b> {o.exact ? <span className="pill good">exact span</span> : null}</td><td>{o.nStrips}</td><td>{fmt(o.spanIn, 4)}</td><td>{fmt(o.projectionPerEndIn, 4)}</td><td>{o.deltaPerEndIn > 0 ? '+' : ''}{fmt(o.deltaPerEndIn, 4)}</td><td>{o.sheetCostDeltaEstimate === null ? 'unpriced' : (o.sheetCostDeltaEstimate === 0 ? '0' : (o.sheetCostDeltaEstimate > 0 ? '+' : '') + o.sheetCostDeltaEstimate.toFixed(2))}</td><td><small>{o.cutNote} {o.toolingNote} {o.constraintNote}</small></td><td>{applyOps && onPreview ? <button className="btn btn-sm btn-primary" data-deck-apply={o.id} onClick={() => { void onPreview(applyOps, `Roof panel option: ${o.id}`); }}>Preview &amp; accept</button> : <small className="muted">engineering choice - not auto-applied</small>}</td></tr>;
            })}
          </tbody></table>
          <p className="muted small">Prices are sample catalog estimates. Open-seam span is physical: panels are never stretched or silently resized; hard footprint boundaries are not changed without an explicit accepted preview. Inset/extra projections are not automatically code failures - verify product edge/support details.</p>
        </details>
      </section>

      {diffs.length > 0 && <div className="r5-preview-diff"><b>Preview changes vs committed revision {preview?.baseRevision}:</b><ul>{diffs.slice(0, 10).map((d, i) => <li key={i}>{d}</li>)}</ul></div>}

      {checks.length > 0 && <div className="r5-roof-checks">{checks.map((c) => <div key={c.code} className={`r5-roof-check ${c.severity}`} data-roof-check={c.code}><span className={`pill ${c.severity === 'error' ? 'bad' : c.severity === 'warning' ? 'warn' : 'subtle'}`}>{c.severity}</span> <code>{c.code}</code> <b>{c.title}</b><p>{c.message}</p></div>)}</div>}

      <div className="r5-section-grid">
        <section className="r5-svg-card r5-seat-card">
          <div className="r5-card-head"><strong>Wall-seat detail (right eave) — actual finished profiles</strong><div className="btn-row"><button className="btn btn-ghost btn-sm" onClick={() => onViewPreset('wall-seat')}>Show in 3D</button><button className="btn btn-ghost btn-sm" disabled={!mayExport} onClick={() => openSvg('wall-seat')}>Open / download SVG</button></div></div>
          <div className="r5-svg-scroll" dangerouslySetInnerHTML={{ __html: renderWallSeatSvg(dp, da) }} />
        </section>
      </div>

      <section className="r5-svg-card r5-fab-card">
        <div className="r5-card-head">
          <strong>Rafter fabrication — purchased blank → ordered cuts → finished profile</strong>
          <div className="btn-row">
            <button className={`btn btn-sm ${fabSide === 'left' ? 'btn-primary' : 'btn-ghost'}`} data-fab-side="left" onClick={() => { setFabSide('left'); onSelectSide('left', false); }}>Left rafter</button>
            <button className={`btn btn-sm ${fabSide === 'right' ? 'btn-primary' : 'btn-ghost'}`} data-fab-side="right" onClick={() => { setFabSide('right'); onSelectSide('right', false); }}>Right rafter</button>
            <button className="btn btn-ghost btn-sm" onClick={() => onSelectSide(fabSide, true)}>Select &amp; zoom {fabSide} rafter</button>
            <button className="btn btn-ghost btn-sm" disabled={!mayExport} onClick={() => openSvg('rafter-fabrication')}>SVG</button>
            <button className="btn btn-primary btn-sm" data-open-template="1" disabled={!mayExport || !roof.readiness.ready} onClick={openTemplate}>{roof.readiness.ready ? "Geometry-only 1:1 template" : "Template held"}</button>
          </div>
        </div>
        <div className="r5-fab-grid">
          <div className="r5-svg-scroll" dangerouslySetInnerHTML={{ __html: renderRafterFabricationSvg(dp, da, fabSide) }} />
          <div className="r5-fab-side">
            <div className="r5-fab-meta">
              <div><small>Handedness / reference</small><b>{fabSide} rafter · TOP face up · ridge end at u=0 · v down from top edge</b></div>
              <div><small>Blank envelope</small><b>{fmt(r.blank.lengthIn, 3)} × {fmt(r.blank.depthIn, 3)} × {fmt(r.blank.thicknessIn, 3)} in</b></div>
              <div><small>Long / short points</small><b>ridge long u={fmt(r.cuts[0].cutLines[0].p1[0], 3)} top · ridge short u={fmt(r.cuts[0].cutLines[0].p2[0], 3)} bottom · tail long u={fmt(r.longPoint.uIn, 3)} bottom · tail short u={fmt(r.shortPoint.uIn, 3)} top</b></div>
              <div><small>Blade loss / stock allowance</small><b>kerf {fmt(r.sawKerfIn, 3)} in in waste · allowance {fmt(r.stockAllowanceIn, 3)} in (trim + kerf) · {r.cuts.length} ordered operations</b></div>
            </div>
            <table className="data-table compact r5-cut-table"><thead><tr><th>#</th><th>Operation</th><th>From square</th><th>From grain</th><th>Blade bevel</th><th>Removed</th><th>Tool / field check</th></tr></thead><tbody>
              {r.cuts.map((c) => <tr key={c.id} data-cut-op={c.id}><td>{c.order}</td><td><b>{c.label}</b>{c.cutLines.length > 1 ? <small> (seat + heel; included {fmt(c.includedAngleDeg ?? 0, 2)}°)</small> : null}</td><td>{c.cutLines.map((l) => `${fmt(l.angleFromSquareDeg, 2)}°`).join(' / ')}</td><td>{c.cutLines.map((l) => `${fmt(l.angleFromGrainDeg, 2)}°`).join(' / ')}</td><td>{c.cutLines.map((l) => `${fmt(l.bladeBevelDeg, 1)}°`).join(' / ')}</td><td>{fmt(c.removedAreaSqIn, 3)} sq in</td><td><small><b>{c.tool}</b><br />{c.fieldMeasure ?? ''}</small></td></tr>)}
            </tbody></table>
            <details className="r5-field-notes"><summary>Measurement stations, tool fit &amp; field checks ({r.stations.length} stations)</summary>
              <ul>{r.stations.map((st) => <li key={st.id}><code>{st.id}</code> u={fmt(st.uIn, 3)}, v={fmt(st.vIn, 3)} in — {st.label}. {st.note}</li>)}</ul>
              <p className="muted small">{r.referenceEdgeNote} {r.retainedSideNote}</p>
              <ul>{r.fieldMeasureNotes.map((x, i) => <li key={i}>{x}</li>)}</ul>
              <ul>{r.toolCaveats.map((x, i) => <li key={i}>{x}</li>)}</ul>
              <p className="muted small">Independent reconstruction from blank + ordered cuts matches the finished stock profile: <b>{r.reconstruction.matches ? 'YES' : 'NO'}</b> (xor {fmt(r.reconstruction.xorAreaSqIn, 6)} sq in).</p>
            </details>
          </div>
        </div>
      </section>

      <section className="r5-signed-gaps">
        <span className="side-label in-panel">Signed gaps and contacts measured from the emitted profiles</span>
        <div className="r5-gap-grid">{roof.joint.signedGaps.map((g) => <div key={g.interface} className="r5-gap-row"><span>{g.interface}</span><b data-signed-gap={g.interface}>{g.signedGapIn === 0 ? '0.000 in (contact)' : `${fmt(g.signedGapIn, 3)} in`}</b><small>{g.note}</small></div>)}</div>
      </section>
    </div>
  );
}


/** Compute visual-only show/hide/zoom targets for a roof inspection preset. Never edits the model. */
export function computeRoofPresetView(solids: Solid[], preset: RoofViewPreset): { hidden: string[]; focus: Solid[]; selectSolidId?: string } {
  if (!solids.length) return { hidden: [], focus: [] };
  const l0 = solids.find((s) => /s-rafter-l-0$/.test(s.id));
  const r0 = solids.find((s) => /s-rafter-r-0$/.test(s.id));
  const ridgeSolids = solids.filter((s) => /s-ridge(-ply-2)?$/.test(s.id));
  const ridge = ridgeSolids[0];
  const roof = solids.filter((s) => s.role === 'roof');
  const gable = solids.filter((s) => s.role === 'gable');
  const rafters = solids.filter((s) => s.role === 'rafter' && !/s-ridge/.test(s.id));
  const rightSeat = solids.filter((s) => /Roof rafter right 1|Right top plate|Right wall sheathing|Roof sheathing \(right slope|Roof covering \(right slope/.test(s.name));
  let show: Solid[] | null = null;
  let focus: Solid[] = [];
  let selectSolidId: string | undefined;
  switch (preset) {
    case 'complete': show = null; focus = solids; break;
    case 'peel-roof': {
      const hide = new Set(roof.map((s) => s.id));
      return { hidden: [...hide], focus: [...rafters.filter((x) => /Ridge board|Roof rafter/.test(x.name))] };
    }
    case 'ridge': show = [...ridgeSolids, l0, r0].filter(Boolean) as Solid[]; focus = show; selectSolidId = ridge?.id; break;
    case 'rafter-left': show = [l0, ...ridgeSolids].filter(Boolean) as Solid[]; focus = l0 ? [l0] : show; selectSolidId = l0?.id; break;
    case 'rafter-right': show = [r0, ...ridgeSolids].filter(Boolean) as Solid[]; focus = r0 ? [r0] : show; selectSolidId = r0?.id; break;
    case 'wall-seat': show = rightSeat; focus = show; selectSolidId = r0?.id; break;
    case 'gable-end': show = [...roof, ...referenceGableOnly(solids), ...rafters]; focus = show; break;
  }
  function referenceGableOnly(list: Solid[]): Solid[] { return list.filter((s) => /Front gable infill/.test(s.name)); }
  if (!show) return { hidden: [], focus };
  const showIds = new Set(show.map((s) => s.id));
  return { hidden: solids.filter((s) => !s.visualOnly && !showIds.has(s.id)).map((s) => s.id), focus, selectSolidId };
}
export function boundsForSolids(solids: Solid[], pad = 1.25): { center: [number, number, number]; span: number } | null {
  if (!solids.length) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of solids) {
    const [cx, cy, cz] = s.center; const [sx, sy, sz] = s.size;
    minX = Math.min(minX, cx - sx / 2); maxX = Math.max(maxX, cx + sx / 2);
    minY = Math.min(minY, cy - sy / 2); maxY = Math.max(maxY, cy + sy / 2);
    minZ = Math.min(minZ, cz - sz / 2); maxZ = Math.max(maxZ, cz + sz / 2);
  }
  return { center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2], span: Math.max(maxX - minX, maxY - minY, maxZ - minZ, 12) * pad + 8 };
}
