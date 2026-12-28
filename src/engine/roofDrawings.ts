/**
 * Round 5 — roof joint section, wall-seat detail and stock-local rafter fabrication drawings.
 * Every polygon drawn here is taken from the same authoritative roof model / installed solids as the
 * 3D view, collision checks and manifest evidence. No decorative/placeholder cut lines.
 */
import type { Analysis, Project } from './types';
import type { Pt, RoofModel, RafterFabrication } from './roofGeometry';

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number, d = 3) => Number(v.toFixed(d)).toString();
const ink = '#0b0f14';

function polyPath(poly: Pt[], tx: (x: number) => number, ty: (y: number) => number): string {
  return poly.map((p, i) => `${i === 0 ? 'M' : 'L'}${tx(p[0]).toFixed(2)},${ty(p[1]).toFixed(2)}`).join(' ') + ' Z';
}

interface Frame { tx: (x: number) => number; ty: (y: number) => number; sx: (x: number) => number; sy: (y: number) => number; scale: number; xMin: number; xMax: number; yMin: number; yMax: number; padL: number; padT: number; }

function makeFrame(xMin: number, xMax: number, yMin: number, yMax: number, width: number, height: number, padL: number, padR: number, padT: number, padB: number): Frame {
  const scale = Math.min((width - padL - padR) / Math.max(1e-6, xMax - xMin), (height - padT - padB) / Math.max(1e-6, yMax - yMin));
  const usedW = (xMax - xMin) * scale; const extra = (width - padL - padR - usedW) / 2;
  const tx = (x: number) => padL + extra + (x - xMin) * scale;
  const ty = (y: number) => padT + (yMax - y) * scale;
  return { tx, ty, sx: tx, sy: ty, scale, xMin, xMax, yMin, yMax, padL, padT };
}
function txF(f: Frame, x: number): number { return f.tx(x); }
void txF;

function dimH(f: Frame, x0: number, x1: number, yWorld: number, label: string, opts: { color?: string; title?: string; dy?: number; fs?: number } = {}): string {
  const y = f.ty(yWorld) + (opts.dy ?? 0);
  const xa = f.tx(x0), xb = f.tx(x1);
  const c = opts.color ?? '#0f4c81';
  const mx = (xa + xb) / 2;
  const ticks = [xa, xb].map((x) => `<line x1="${x.toFixed(2)}" y1="${(y - 4).toFixed(2)}" x2="${(x).toFixed(2)}" y2="${(y + 4).toFixed(2)}" stroke="${c}" stroke-width="1"/>`).join('');
  const text = `<text x="${mx.toFixed(2)}" y="${(y - 2).toFixed(2)}" text-anchor="middle" font-size="${opts.fs ?? 9.2}" font-weight="700" fill="${c}">${esc(label)}</text>`;
  return `<g data-dim="${esc(opts.title ?? label)}" data-value="${n(Math.abs(x1 - x0), 4)}">${ticks}<line x1="${xa.toFixed(2)}" y1="${y.toFixed(2)}" x2="${xb.toFixed(2)}" y2="${y.toFixed(2)}" stroke="${c}" stroke-width="1.1" marker-start="url(#dimArrowStart)" marker-end="url(#dimArrowEnd)"/>${text}</g>`;
}
function dimV(f: Frame, y0: number, y1: number, xWorld: number, label: string, opts: { color?: string; title?: string; dx?: number; fs?: number } = {}): string {
  const x = f.tx(xWorld) + (opts.dx ?? 0);
  const ya = f.ty(y0), yb = f.ty(y1);
  const c = opts.color ?? '#0f4c81';
  const my = (ya + yb) / 2;
  const fs = opts.fs ?? 9.2;
  return `<g data-dim="${esc(opts.title ?? label)}" data-value="${n(Math.abs(y1 - y0), 4)}"><line x1="${(x - 4).toFixed(2)}" y1="${ya.toFixed(2)}" x2="${(x + 4).toFixed(2)}" y2="${ya.toFixed(2)}" stroke="${c}" stroke-width="1"/><line x1="${(x - 4).toFixed(2)}" y1="${yb.toFixed(2)}" x2="${(x + 4).toFixed(2)}" y2="${yb.toFixed(2)}" stroke="${c}" stroke-width="1"/><line x1="${x.toFixed(2)}" y1="${ya.toFixed(2)}" x2="${x.toFixed(2)}" y2="${yb.toFixed(2)}" stroke="${c}" stroke-width="1.1" marker-start="url(#dimArrowStart)" marker-end="url(#dimArrowEnd)"/><text x="${(x - 5).toFixed(2)}" y="${my.toFixed(2)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${c}" transform="rotate(-90 ${(x - 5).toFixed(2)} ${my.toFixed(2)})">${esc(label)}</text></g>`;
}
function leader(f: Frame, px: number, py: number, lx: number, ly: number, label: string, opts: { color?: string; anchor?: 'start' | 'end' | 'middle'; fs?: number; data?: string } = {}): string {
  const x = f.tx(px), y = f.ty(py), tx = f.tx(lx), ty = f.ty(ly);
  const c = opts.color ?? ink; const anchor = opts.anchor ?? (lx >= px ? 'start' : 'end');
  return `<g data-leader="${esc(opts.data ?? label)}"><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.2" fill="${c}"/><line x1="${x.toFixed(2)}" y1="${y.toFixed(2)}" x2="${tx.toFixed(2)}" y2="${ty.toFixed(2)}" stroke="${c}" stroke-width="0.8" stroke-dasharray="2 2"/><text x="${tx.toFixed(2)}" y="${(ty + 3).toFixed(2)}" text-anchor="${anchor}" font-size="${opts.fs ?? 9}" font-weight="600" fill="${c}">${esc(label)}</text></g>`;
}
const defs = `<defs><marker id="dimArrowStart" markerWidth="6" markerHeight="6" refX="1" refY="3" orient="auto"><path d="M6,0 L0,3 L6,6" fill="none" stroke="#0f4c81" stroke-width="1.1"/></marker><marker id="dimArrowEnd" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#0f4c81" stroke-width="1.1"/></marker><pattern id="r5hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#b45309" stroke-width="1.1" opacity="0.5"/></pattern></defs>`;

/** Transverse section normal to the ridge at mid-depth: both rafter profiles, ridge board, sheathing, covering, wall plates, trimmed side sheathing, dimensions and cut labels. */
export function renderRidgeSectionSvg(project: Project, analysis: Analysis, opts: { width?: number; selectedSide?: 'left' | 'right' | null; compact?: boolean } = {}): string {
  const roof: RoofModel | undefined = analysis.roof;
  if (!roof) return `<div class="empty-note">No shed roof model in this revision.</div>`;
  const W = opts.width ?? 920;
  const eave = roof.datums.eaveOuterXIn;
  const xMin = -eave - 9, xMax = eave + 9;
  const yBottom = roof.datums.wallTopY - 9;
  const yTop = roof.metrics.ridgeApexTopY + 9;
  const H = opts.compact ? 300 : 470;
  const f = makeFrame(xMin, xMax, yBottom, yTop, W, H, 36, 36, 46, 58);
  const poly = (pts: Pt[], fill: string, stroke = ink, sw = 1.25, extra = '') => `<path d="${polyPath(pts, f.tx, f.ty)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Transverse ridge section — actual finished profiles" data-roof-section="ridge" data-pitch="${n(roof.pitchRisePerRun, 4)}" data-angle="${n(roof.angleDeg, 4)}" data-joint-status="${roof.joint.status}" data-fabrication-status="${roof.readiness.ready ? 'geometry-only' : 'held'}">`);
  out.push(defs);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="18" y="21" font-size="14" font-weight="800" fill="#0f172a">Transverse ridge section — normal to ridge (actual finished profiles, mid-depth)</text>`);
  out.push(`<text x="18" y="36" font-size="10.2" fill="#475569">${esc(project.name)} · rev ${project.revisionNumber} · pitch ${n(roof.pitchRisePerRun, 2)}:12 (${n(roof.angleDeg, 3)}° from horizontal) · ridge board ${n(roof.ridge.thicknessIn, 2)} × ${n(roof.ridge.depthIn, 2)} in · rafter ${n(roof.rafter.depthIn, 2)} in deep · support span ${n(roof.datums.supportSpanIn, 3)} in · contact ${(roof.ridge.contactRatio * 100).toFixed(1)}% of plumb face · ${esc(roof.joint.status.toUpperCase())}</text>`);
  // datum grid/box
  out.push(`<rect x="${f.tx(xMin).toFixed(1)}" y="${f.ty(yBottom).toFixed(1)}" width="${(f.sx(xMax) - f.sx(xMin)).toFixed(1)}" height="${(f.ty(yBottom) - f.ty(yTop)).toFixed(1)}" fill="#f8fafc" stroke="#e2e8f0"/>`);
  // wall plates and trimmed side wall sheathing (from roof model)
  const halfS = roof.datums.supportSpanIn / 2; const pw = roof.datums.plateWidthIn; const wt = roof.datums.wallTopY;
  for (const sx of [-1, 1]) {
    const plate: Pt[] = sx < 0 ? [[-halfS, wt - 1.5], [-halfS + pw, wt - 1.5], [-halfS + pw, wt], [-halfS, wt]] : [[halfS - pw, wt - 1.5], [halfS, wt - 1.5], [halfS, wt], [halfS - pw, wt]];
    out.push(poly(plate, '#caa063', ink, 1.1));
    const sidePoly = sx < 0 ? roof.sideWallSheathing.left : roof.sideWallSheathing.right;
    out.push(poly(sidePoly, '#d9b37c', ink, 1.0));
  }
  // sheathing & covering
  out.push(poly(roof.sheathing.left.polygon, '#c8a36b', ink, 1.25, 'data-profile="roof-sheathing-left"'));
  out.push(poly(roof.sheathing.right.polygon, '#c8a36b', ink, 1.25, 'data-profile="roof-sheathing-right"'));
  out.push(poly(roof.covering.left.polygon, '#626870', ink, 0.9, 'data-profile="roof-covering-left"'));
  out.push(poly(roof.covering.right.polygon, '#626870', ink, 0.9, 'data-profile="roof-covering-right"'));
  // ridge board
  out.push(poly(roof.ridgePolygon, '#b98b58', ink, 1.35, 'data-profile="ridge-board"'));
  // rafters (highlight selected side)
  out.push(poly(roof.installed.left, opts.selectedSide === 'left' ? '#f3b45b' : '#c39a61', opts.selectedSide === 'left' ? '#b45309' : ink, opts.selectedSide === 'left' ? 2.2 : 1.45, 'data-profile="rafter-left" data-cut-labels="ridge-plumb seat-cut heel-cut tail-cut"'));
  out.push(poly(roof.installed.right, opts.selectedSide === 'right' ? '#f3b45b' : '#c39a61', opts.selectedSide === 'right' ? '#b45309' : ink, opts.selectedSide === 'right' ? 2.2 : 1.45, 'data-profile="rafter-right" data-cut-labels="ridge-plumb seat-cut heel-cut tail-cut"'));
  // reference centerline and support lines
  out.push(`<line x1="${f.tx(0).toFixed(2)}" y1="${f.ty(yTop).toFixed(2)}" x2="${f.tx(0).toFixed(2)}" y2="${f.ty(yBottom).toFixed(2)}" stroke="#0f4c81" stroke-width="0.9" stroke-dasharray="6 4" data-datum="ridge-centerline"/>`);
  out.push(`<text x="${(f.tx(0) + 4).toFixed(1)}" y="${(f.ty(yTop) + 11).toFixed(1)}" font-size="8.8" fill="#0f4c81">ridge centerline x=0</text>`);
  for (const sx of [-1, 1]) out.push(`<line x1="${f.tx(sx * halfS).toFixed(2)}" y1="${f.ty(yTop).toFixed(2)}" x2="${f.tx(sx * halfS).toFixed(2)}" y2="${f.ty(yBottom).toFixed(2)}" stroke="#64748b" stroke-width="0.8" stroke-dasharray="3 3"/>`);
  // pitch angle arc at ridge on right top line (draw between horizontal and rafter top line near ridge)
  const ang = roof.angleDeg * Math.PI / 180;
  const arcR = 34;
  const ax = f.tx(0) + arcR, ay = f.ty(roof.ridge.topY) - 14;
  out.push(`<g data-pitch-angle="${n(roof.angleDeg, 4)}"><line x1="${f.tx(0).toFixed(1)}" y1="${f.ty(roof.ridge.topY).toFixed(1)}" x2="${(f.tx(0) + 90).toFixed(1)}" y2="${f.ty(roof.ridge.topY).toFixed(1)}" stroke="#7c3aed" stroke-width="0.8" stroke-dasharray="3 3"/><path d="M ${arcR} 0 A ${arcR} ${arcR} 0 0 0 ${(arcR * Math.cos(ang)).toFixed(2)} ${(arcR * Math.sin(ang)).toFixed(2)}" transform="translate(${f.tx(0).toFixed(2)} ${f.ty(roof.ridge.topY).toFixed(2)})" fill="none" stroke="#7c3aed" stroke-width="1.3"/><text x="${(f.tx(0) + 32).toFixed(1)}" y="${(f.ty(roof.ridge.topY) + 24).toFixed(1)}" font-size="8.8" font-weight="700" fill="#6d28d9">θ = ${n(roof.angleDeg, 3)}° (${n(roof.pitchRisePerRun, 3)}:12)</text></g>`);
  void ax; void ay;
  // dimensions
  out.push(dimH(f, -halfS, halfS, yBottom + 5.2, `support span ${n(roof.datums.supportSpanIn, 3)} in`, { title: 'support-span' }));
  out.push(dimV(f, wt, roof.ridge.topY, xMax - 4.2, `ridge top +${n(roof.ridge.topY - wt, 2)} in`, { title: 'ridge-top-above-wall', fs: 8.0 }));
  out.push(dimV(f, wt, roof.metrics.ridgeApexTopY, xMax - 9.6, `apex +${n(roof.metrics.ridgeApexTopY - wt, 2)} in`, { title: 'roof-apex-above-wall', fs: 8.0 }));
  out.push(dimV(f, roof.ridge.bottomY, roof.ridge.topY, -7.0, `ridge depth ${n(roof.ridge.depthIn, 2)} in`, { title: 'ridge-depth', fs: 8.2 }));
  out.push(dimH(f, -roof.ridge.thicknessIn / 2, roof.ridge.thicknessIn / 2, roof.ridge.topY + 2.4, `ridge t=${n(roof.ridge.thicknessIn, 2)}`, { title: 'ridge-thickness' }));
  out.push(dimH(f, -eave, -roof.datums.supportSpanIn / 2, yBottom + 2.2, `overhang ${n(roof.datums.eaveOverhangFromWallSheathingIn, 2)} in`, { title: 'eave-overhang-left', fs: 8.2 }));
  out.push(dimH(f, roof.datums.supportSpanIn / 2, eave, yBottom + 2.2, `overhang ${n(roof.datums.eaveOverhangFromWallSheathingIn, 2)} in`, { title: 'eave-overhang-right', fs: 8.2 }));
  // seat/heel callouts on right rafter
  const seatOuter: Pt = [halfS, wt];
  const heelBottom: Pt = [halfS, wt - roof.seat.notchDepthVerticalIn];
  const seatInner: Pt = [halfS - roof.seat.bearingWidthIn, wt];
  out.push(leader(f, seatInner[0] + roof.seat.bearingWidthIn / 2, wt, halfS - 3.5, wt - 6.5, `SEAT: bearing ${n(roof.seat.bearingWidthIn, 2)} in on plate`, { color: '#92400e', data: 'seat-cut-label', fs: 8.2 }));
  out.push(leader(f, heelBottom[0], (wt + heelBottom[1]) / 2, eave - 1.0, wt - 7.8, `HEEL: notch ${n(roof.seat.notchDepthVerticalIn, 2)} in vert (${n(roof.seat.notchDepthPerpIn, 2)} in perp)`, { color: '#92400e', data: 'heel-cut-label', anchor: 'end', fs: 8.2 }));
  out.push(leader(f, roof.installed.right[0][0], roof.installed.right[0][1] - 0.2, -eave + 1.5, roof.ridge.topY + 2.6, `RIDGE PLUMB CUT: ${n(roof.rafterFabrication.right.cuts[0].angleFromSquareDeg, 2)}° from square / ${n(roof.rafterFabrication.right.cuts[0].angleFromGrainDeg, 2)}° from grain, bevel ${n(roof.rafterFabrication.right.cuts[0].bladeBevelDeg, 1)}°`, { color: '#7c2d12', anchor: 'start', data: 'ridge-plumb-label', fs: 8.4 }));
  out.push(leader(f, roof.installed.right[1][0], roof.installed.right[1][1], eave - 3, roof.metrics.eaveTopY + 3.8, `TAIL ${roof.rafterFabrication.right.cuts[1].kind === 'tail-square' ? 'SQUARE' : 'PLUMB'} CUT`, { color: '#7c2d12', anchor: 'end', data: 'tail-cut-label', fs: 8.4 }));
  // signed gap/contact annotations
  const ax0 = f.tx(xMin).toFixed(1);
  out.push(`<g data-gap-annotations="1"><text x="${ax0}" y="${(H - 34).toFixed(1)}" font-size="8.6" fill="#334155">Signed contacts ( + open / − penetration): modeled rafter↔ridge X gaps ${n(roof.joint.signedGaps[0].signedGapIn, 3)} / ${n(roof.joint.signedGaps[1].signedGapIn, 3)} in · opposing rafters ${n(roof.joint.rafterRafterGapIn, 3)} in apart = ridge thickness</text><text x="${ax0}" y="${(H - 23).toFixed(1)}" font-size="8.6" fill="#334155">ridge face contact ${n(roof.joint.leftContactDepthIn, 3)} / ${n(roof.joint.requiredContactDepthIn, 3)} in plumb face (${(roof.joint.contactRatio * 100).toFixed(1)}%) · seat bearing ${n(roof.joint.plateBearingWidthIn, 3)} in · sheathing ridge gap ${n(roof.sheathing.ridgeGapIn, 3)} in · modeled rafter/ridge overlap ${n(roof.joint.rafterRidgeOverlapAreaLeftSqIn + roof.joint.rafterRidgeOverlapAreaRightSqIn, 3)} sq in</text><text x="${ax0}" y="${(H - 12).toFixed(1)}" font-size="8.2" fill="#64748b">Actual finished polygons extruded through member width. Ridge top flush with rafter tops at board faces; rafters never cross the board. ${roof.readiness.ready ? "Geometry review only; shop verification required." : "FABRICATION HOLD — see readiness findings."}</text></g>`);
  out.push('</svg>');
  return out.join('\n');
}

/** Wall-seat detail at the right eave: plate, trimmed side sheathing, rafter seat/heel/tail, sheathing/covering, bearing/overhang and heel dimensions. */
export function renderWallSeatSvg(project: Project, analysis: Analysis, opts: { width?: number } = {}): string {
  const roof: RoofModel | undefined = analysis.roof;
  if (!roof) return `<div class="empty-note">No shed roof model in this revision.</div>`;
  const W = opts.width ?? 920; const H = 330;
  const halfS = roof.datums.supportSpanIn / 2; const eave = roof.datums.eaveOuterXIn; const wt = roof.datums.wallTopY;
  const xMin = halfS - 8.5, xMax = eave + 4.5;
  const yMin = wt - 7.0, yMax = roof.metrics.eaveTopY + 6.5;
  const f = makeFrame(xMin, xMax, yMin, yMax, W, H, 42, 42, 44, 50);
  const poly = (pts: Pt[], fill: string, stroke = ink, sw = 1.25, extra = '') => `<path d="${polyPath(pts, f.tx, f.ty)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Wall-seat detail at right eave" data-roof-section="seat" data-fabrication-status="${roof.readiness.ready ? 'geometry-only' : 'held'}" data-pitch="${n(roof.pitchRisePerRun, 4)}">`);
  out.push(defs);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="18" y="21" font-size="14" font-weight="800" fill="#0f172a">Wall-seat detail — right eave (seat, heel, tail, trimmed wall sheathing)</text>`);
  out.push(`<text x="18" y="36" font-size="10.2" fill="#475569">${esc(project.name)} · rev ${project.revisionNumber} · pitch ${n(roof.pitchRisePerRun, 2)}:12 · seat detail: ${esc(roof.seat.detail)} · plate ${n(roof.seat.plateWidthIn, 2)} in · bearing ${n(roof.seat.bearingWidthIn, 3)} in · heel height above plate ${n(roof.seat.heelHeightVerticalIn, 3)} in i</text>`);
  out.push(`<rect x="${f.tx(xMin).toFixed(1)}" y="${f.ty(yMin).toFixed(1)}" width="${(f.sx(xMax) - f.sx(xMin)).toFixed(1)}" height="${(f.ty(yMin) - f.ty(yMax)).toFixed(1)}" fill="#f8fafc" stroke="#e2e8f0"/>`);
  // wall top plate (right): x [halfS - 3.5, halfS], y [wt-1.5, wt]
  const plate: Pt[] = [[halfS - roof.seat.plateWidthIn, wt - 1.5], [halfS, wt - 1.5], [halfS, wt], [halfS - roof.seat.plateWidthIn, wt]];
  out.push(poly(roof.sideWallSheathing.right, '#d9b37c', ink, 1.1, 'data-profile="side-wall-sheathing-right"'));
  out.push(poly(plate, '#caa063', ink, 1.2, 'data-profile="top-plate"'));
  out.push(poly(roof.sheathing.right.polygon, '#c8a36b', ink, 1.25, 'data-profile="roof-sheathing-right"'));
  out.push(poly(roof.covering.right.polygon, '#626870', ink, 0.9, 'data-profile="roof-covering-right"'));
  out.push(poly(roof.installed.right, '#c39a61', ink, 1.6, 'data-profile="rafter-right"'));
  // highlight trimmed wall sheathing top line and old square-corner ghost? no decorative ghost; show actual trimmed boundary only.
  const innerSeat = [halfS - roof.seat.bearingWidthIn, wt] as Pt; const outerSeat = [halfS, wt] as Pt; const heelBottom = [halfS, wt - roof.seat.notchDepthVerticalIn] as Pt;
  out.push(`<circle cx="${f.tx(innerSeat[0]).toFixed(1)}" cy="${f.ty(innerSeat[1]).toFixed(1)}" r="3" fill="#b45309" data-snap="seat-inner"/><circle cx="${f.tx(outerSeat[0]).toFixed(1)}" cy="${f.ty(outerSeat[1]).toFixed(1)}" r="3" fill="#b45309" data-snap="seat-outer"/><circle cx="${f.tx(heelBottom[0]).toFixed(1)}" cy="${f.ty(heelBottom[1]).toFixed(1)}" r="3" fill="#b45309" data-snap="heel-bottom"/>`);
  out.push(dimH(f, halfS - roof.seat.bearingWidthIn, halfS, wt + 3.6, `bearing ${n(roof.seat.bearingWidthIn, 3)} in (min ${n(roof.seat.requiredBearingIn, 2)})`, { title: 'seat-bearing' }));
  out.push(dimV(f, wt, wt + roof.seat.heelHeightVerticalIn, halfS + 1.8, `heel ${n(roof.seat.heelHeightVerticalIn, 3)} in`, { title: 'heel-height', dx: 0, fs: 8.6 }));
  out.push(dimV(f, wt - 1.5 - 3.0, wt - 1.5, halfS - 6.6, 'plate 2 layers 3.0 in', { title: 'plate-depth', fs: 8.2 }));
  out.push(dimH(f, roof.sheathing.eavePlumbCutXIn, roof.datums.eaveOuterXIn, yMin + 1.4, `eave outer x=${n(roof.datums.eaveOuterXIn, 2)}`, { title: 'eave-x', fs: 8.6 }));
  out.push(dimH(f, halfS, halfS + roof.datums.eaveOverhangFromWallSheathingIn, wt - 4.9, `horizontal overhang ${n(roof.datums.eaveOverhangFromWallSheathingIn, 2)} in + sheathing thickness`, { title: 'overhang-horizontal' }));
  out.push(leader(f, (innerSeat[0] + outerSeat[0]) / 2, wt, halfS - 5.5, wt - 6.0, `SEAT: ${n(roof.seat.bearingWidthIn, 3)} in horizontal bearing; notch ${n(roof.seat.notchDepthPerpIn, 3)} in perp (${(roof.seat.notchFraction * 100).toFixed(1)}% depth ≤ ${(roof.seat.maxNotchFraction * 100).toFixed(0)}%)`, { color: '#92400e', data: 'seat-label' }));
  out.push(leader(f, heelBottom[0], (wt + heelBottom[1]) / 2, halfS + 3.6, wt - 7.2, `HEEL plumb at outside plate face; tail underside y=${n(wt - roof.seat.notchDepthVerticalIn, 3)}`, { color: '#92400e', data: 'heel-label' }));
  out.push(leader(f, roof.sideWallSheathing.right[3][0] * 0.5 + roof.sideWallSheathing.right[2][0] * 0.5, roof.sideWallSheathing.right[3][1] * 0.5 + roof.sideWallSheathing.right[2][1] * 0.5, halfS - 6, yMin + 4.3, `Wall sheathing top fitted to rafter underside (no square corner past slope)`, { color: '#0f766e', anchor: 'start', data: 'wall-sheathing-trim-label' }));
  out.push(leader(f, roof.installed.right[1][0], roof.installed.right[1][1], eave - 5, roof.metrics.eaveTopY + 3.0, `TAIL ${roof.rafterFabrication.right.cuts[1].kind === 'tail-square' ? 'SQUARE' : 'PLUMB'} CUT (${n(roof.rafterFabrication.right.cuts[1].angleFromSquareDeg, 2)}° from square)`, { color: '#7c2d12', anchor: 'end', data: 'tail-cut-seat-label' }));
  out.push(`<g data-gap-annotations="1"><text x="${f.tx(xMin).toFixed(1)}" y="${(H - 16).toFixed(1)}" font-size="9.2" fill="#334155">Design intent: flush contact at sheathing and seat. Modeled plate overlap ${n(roof.joint.rafterPlateOverlapAreaSqIn, 3)} sq in · wall sheathing overlap ${n(roof.joint.wallSheathingRafterOverlapAreaSqIn, 3)} sq in · seat bearing ${n(roof.seat.bearingWidthIn, 3)} in. ${roof.seat.bearingOk ? 'Bearing OK.' : 'BEARING INSUFFICIENT — see findings.'}</text></g>`);
  out.push(`<text x="${f.tx(xMin).toFixed(1)}" y="${(H - 3).toFixed(1)}" font-size="8.8" fill="#64748b">Plate top is horizontal at wallTop; seat cut is horizontal in world and 90−θ from square in stock coordinates; heel cut is vertical in world. Top edge is the roof reference plane. Cutting bevel 0°; miter/guide angles differ from blade bevel.</text>`);
  out.push('</svg>');
  return out.join('\n');
}

/** Stock-local rafter fabrication diagram: purchased blank, numbered cuts, waste, finished profile, long/short points, stations and angles. */
export function renderRafterFabricationSvg(project: Project, analysis: Analysis, side: 'left' | 'right' = 'right', opts: { width?: number } = {}): string {
  const roof: RoofModel | undefined = analysis.roof;
  if (!roof) return `<div class="empty-note">No shed roof model in this revision.</div>`;
  const fab: RafterFabrication = roof.rafterFabrication[side];
  const W = opts.width ?? 920; const H = 300;
  const L = fab.blank.lengthIn, D = fab.blank.depthIn;
  const f = makeFrame(-3.5, L + 4.5, -D * 0.35, D * 1.55, W, H, 50, 44, 48, 62);
  const poly = (pts: Pt[], fill: string, stroke = ink, sw = 1.2, extra = '') => `<path d="${polyPath(pts, f.tx, f.ty)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="${side} rafter stock-local fabrication diagram" data-rafter-fabrication="${side}" data-fabrication-status="${roof.readiness.ready ? 'geometry-only' : 'held'}" data-blank-length="${n(fab.blank.lengthIn, 5)}" data-long-point="${n(fab.longPoint.uIn, 5)}" data-short-point="${n(fab.shortPoint.uIn, 5)}" data-portions="${fab.cuts.length}">`);
  out.push(defs);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="18" y="21" font-size="14" font-weight="800" fill="#0f172a">${side === 'left' ? 'Left' : 'Right'} rafter — ${roof.readiness.ready ? "geometry-only fabrication review" : "HOLD — diagnostic only; do not cut"} (top face up, ridge at left)</text>`);
  out.push(`<text x="18" y="36" font-size="10.2" fill="#475569">${esc(project.name)} · rev ${project.revisionNumber} · ${esc(roof.rafter.nominal)} ${n(roof.rafter.thicknessIn, 2)} × ${n(D, 2)} in · pitch ${n(roof.pitchRisePerRun, 2)}:12 (θ=${n(roof.angleDeg, 3)}°) · blank envelope ${n(L, 3)} in · kerf ${n(fab.sawKerfIn, 3)} in · stock allowance ${n(fab.stockAllowanceIn, 3)} in · position/placement index is separate from these operation numbers</text>`);
  // grid/blank
  out.push(poly(fab.blank.polygon, '#fffdf8', '#64748b', 1.1, 'data-blank="1" stroke-dasharray="5 3"'));
  // waste polygons hatched
  for (const c of fab.cuts) if (c.wastePolygon.length) out.push(`<path d="${polyPath(c.wastePolygon, f.tx, f.ty)}" fill="url(#r5hatch)" stroke="#b45309" stroke-width="0.9" data-waste-for="${esc(c.id)}"/>`);
  // finished profile
  out.push(poly(fab.stockProfile, '#e8c99a', ink, 1.7, 'data-finished-profile="1"'));
  // cut lines with order labels
  for (const c of fab.cuts) {
    for (const ln of c.cutLines) {
      out.push(`<line x1="${f.tx(ln.p1[0]).toFixed(2)}" y1="${f.ty(ln.p1[1]).toFixed(2)}" x2="${f.tx(ln.p2[0]).toFixed(2)}" y2="${f.ty(ln.p2[1]).toFixed(2)}" stroke="#b91c1c" stroke-width="1.35" stroke-dasharray="${c.kind === 'birdsmouth-notch' ? '4 2' : '7 3'}" data-cut-id="${esc(c.id)}" data-cut-order="${c.order}" data-cut-kind="${esc(c.kind)}"/>`);
      const mx = (ln.p1[0] + ln.p2[0]) / 2, my = (ln.p1[1] + ln.p2[1]) / 2;
      out.push(`<circle cx="${f.tx(mx).toFixed(2)}" cy="${f.ty(my).toFixed(2)}" r="8.5" fill="#b91c1c"/><text x="${f.tx(mx).toFixed(2)}" y="${(f.ty(my) + 3.2).toFixed(2)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${c.order}</text>`);
    }
  }
  // reference edge arrow
  out.push(`<line x1="${f.tx(0).toFixed(1)}" y1="${(f.ty(0) - 10).toFixed(1)}" x2="${f.tx(L).toFixed(1)}" y2="${(f.ty(0) - 10).toFixed(1)}" stroke="#0f4c81" stroke-width="1"/><text x="${f.tx(L / 2).toFixed(1)}" y="${(f.ty(0) - 14).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#0f4c81">TOP FACE / ROOF REFERENCE EDGE (crown up; mark this face first)</text>`);
  // stations
  for (const st of fab.stations) {
    out.push(`<circle cx="${f.tx(st.uIn).toFixed(2)}" cy="${f.ty(st.vIn).toFixed(2)}" r="2.6" fill="#0f4c81" data-station="${esc(st.id)}" data-u="${n(st.uIn, 4)}" data-v="${n(st.vIn, 4)}"><title>${esc(st.label)}: u=${n(st.uIn, 4)}, v=${n(st.vIn, 4)} — ${esc(st.note)}</title></circle>`);
  }
  // dimensions
  out.push(dimH(f, 0, fab.longPoint.uIn, D + 1.8, `blank envelope ${n(L, 3)} in`, { title: 'blank-length' }));
  out.push(dimH(f, 0, fab.cuts[0].cutLines[0].p2[0], -1.4, `ridge station diff ${n(fab.cuts[0].cutLines[0].p2[0], 3)} in`, { title: 'ridge-station-difference', fs: 8.4 }));
  out.push(dimH(f, fab.shortPoint.uIn, fab.longPoint.uIn, D + 4.2, `tail long−short ${n(fab.longPoint.uIn - fab.shortPoint.uIn, 3)} in`, { title: 'tail-station-difference', fs: 8.4 }));
  out.push(dimV(f, 0, D, L + 2.4, `depth ${n(D, 2)} in`, { title: 'rafter-depth' }));
  // cut summary table on right/bottom
  const lines: string[] = [];
  fab.cuts.forEach((c) => {
    lines.push(`#${c.order} ${c.label} — ${c.cutLines.map((l) => `${l.id}: ${n(l.angleFromSquareDeg, 2)}° from square / ${n(l.angleFromGrainDeg, 2)}° from grain, bevel ${n(l.bladeBevelDeg, 1)}°`).join('; ')} · waste ${n(c.removedAreaSqIn, 3)} sq in`);
  });
  const yBase = f.ty(-D * 0.35) + 2;
  lines.slice(0, 4).forEach((ln, i) => out.push(`<text x="18" y="${(yBase + i * 11.5).toFixed(1)}" font-size="8.9" fill="#334155">${esc(ln)}</text>`));
  const toolsLine = `${fab.cuts.map((c) => `#${c.order}: ${c.tool}`).join(' | ')} · ${fab.toolCaveats[1]}`;
  out.push(`<text x="18" y="${(H - 12).toFixed(1)}" font-size="8.6" fill="#64748b">${esc(toolsLine.slice(0, 185))}</text>`);
  void toolsLine;
  out.push('</svg>');
  return out.join('\n');
}

/** Full-size optional printable rafter template with calibration marks (print at 100%/Actual size). */
export function renderRafterTemplateHtml(project: Project, analysis: Analysis, side: 'left' | 'right' = 'right'): string {
  const roof = analysis.roof;
  if (!roof) return `<!doctype html><meta charset="utf-8"><body>No shed roof model in this revision.</body>`;
  if (!roof.readiness.ready || roof.joint.status === 'failed' || roof.joint.status === 'unsupported') {
    return `<!doctype html><html lang="en"><meta charset="utf-8"><body data-rafter-template-held="${side}"><h1>Rafter template held — not for cutting</h1><p>Resolve all roof geometry and installed-contact findings before generating a full-size template.</p><ul>${roof.readiness.blocks.map(b => `<li>${esc(b.message)}</li>`).join('')}</ul></body></html>`;
  }
  const fab = roof.rafterFabrication[side];
  const L = fab.blank.lengthIn; const D = fab.blank.depthIn;
  const pad = 2;
  const vbW = L + pad * 2, vbH = D + pad * 2 + 1.8;
  const path = (poly: Pt[]) => poly.map((p, i) => `${i === 0 ? 'M' : 'L'}${(p[0] + pad).toFixed(4)},${(D + pad - p[1]).toFixed(4)}`).join(' ') + ' Z';
  const cutLines = fab.cuts.map((c) => c.cutLines.map((ln) => `<line x1="${(ln.p1[0] + pad).toFixed(4)}" y1="${(D + pad - ln.p1[1]).toFixed(4)}" x2="${(ln.p2[0] + pad).toFixed(4)}" y2="${(D + pad - ln.p2[1]).toFixed(4)}" stroke="#b91c1c" stroke-width="0.035" stroke-dasharray="0.18 0.12"/>`).join('')).join('');
  const stationDots = fab.stations.map((st) => `<circle cx="${(st.uIn + pad).toFixed(4)}" cy="${(D + pad - st.vIn).toFixed(4)}" r="0.08" fill="#0f4c81"/>`).join('');
  const waste = fab.cuts.filter((c) => c.wastePolygon.length).map((c) => `<path d="${path(c.wastePolygon)}" fill="url(#tileHatch)" stroke="#b45309" stroke-width="0.03"/>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rafter template ${side} — ${esc(project.name)} rev ${project.revisionNumber}</title>
<style>
  body{font-family:"Segoe UI",Arial,sans-serif;margin:14px;color:#0f172a;background:#fff}
  h1{font-size:17px;margin:0 0 3px}.sub{font-size:11px;color:#475569;margin-bottom:8px;max-width:9.5in}
  .toolbar{position:sticky;top:0;background:#fff;padding:6px 0 8px;border-bottom:1px solid #e2e8f0;margin-bottom:8px}.toolbar button{background:#18222f;color:#fff;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  .calib{display:flex;gap:12px;align-items:center;margin:8px 0 10px;font-size:11px}.calib .bar{display:flex}.calib .bar span{display:inline-block;width:1in;height:.32in;border:.04in solid #111;border-left:0}.calib .bar span:first-child{border-left:.04in solid #111}
  svg.template{display:block;width:${vbW.toFixed(3)}in;height:${vbH.toFixed(3)}in;max-width:100%;height:auto;border:1px dashed #94a3b8}
  @media print{@page{size:auto;margin:0.25in}.toolbar{display:none} body{margin:0} svg.template{max-width:none;width:${vbW.toFixed(3)}in;height:${vbH.toFixed(3)}in}}
</style></head><body>
<h1>Full-size optional rafter template — ${side.toUpperCase()} rafter — ${esc(project.name)} rev ${project.revisionNumber}</h1>
<div class="sub">Geometry-only template; not structural approval. Print at 100% / Actual size (disable fit-to-page). Verify the 6 in calibration bar below measures exactly 6 in with a ruler before using. ${esc(roof.rafter.nominal)} ${n(roof.rafter.thicknessIn, 2)} × ${n(D, 2)} in; pitch ${n(roof.pitchRisePerRun, 2)}:12; blank ${n(L, 3)} in; TOP FACE UP, ridge end left, eave right. Hatched = waste; dashed red = cuts; blue dots = stations. Not a substitute for measuring the actual board, saw kerf/bevel and roof pitch in place.</div>
<div class="toolbar"><button onclick="window.print()">Print / Save PDF template</button></div>
<div class="calib"><div class="bar"><span></span><span></span><span></span><span></span><span></span><span></span></div><b>Calibration bar = 6 in (6 × 1 in blocks). If not 6 in after printing, do not cut from this template.</b></div>
<svg class="template" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW.toFixed(4)} ${vbH.toFixed(4)}" role="img" aria-label="${side} rafter full-size template" data-rafter-template="${side}" data-blank-length="${n(L, 5)}" data-pitch="${n(roof.pitchRisePerRun, 4)}">
<defs><pattern id="tileHatch" width="0.2" height="0.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.2" stroke="#b45309" stroke-width="0.035" opacity="0.5"/></pattern></defs>
<rect x="0" y="0" width="${vbW.toFixed(4)}" height="${vbH.toFixed(4)}" fill="#fffdf8" stroke="#64748b" stroke-width="0.03" stroke-dasharray="0.18 0.12"/>
<g transform="translate(0 ${(2 * D + 2 * pad + 0.9).toFixed(4)}) scale(1 -1)">${waste}<path d="${path(fab.stockProfile)}" fill="#e8c99a" stroke="#0b0f14" stroke-width="0.045"/>${cutLines}${stationDots}</g>
${fab.stations.map((st, i) => `<text x="${(st.uIn + pad + 0.12).toFixed(3)}" y="${(vbH - 0.35 - (i % 2) * 0.35).toFixed(3)}" font-size="0.22" fill="#334155">${esc(st.label.slice(0, 34))}</text>`).join('')}
<text x="${(pad + 0.05).toFixed(3)}" y="${(vbH - 0.6).toFixed(3)}" font-size="0.26" font-weight="700" fill="#0f4c81">TOP FACE UP · ridge end LEFT · eave RIGHT · blank ${n(L, 3)} in · ${side} rafter · cut numbers: ${fab.cuts.map((c) => `#${c.order} ${c.id}`).join(' / ')}</text>
</svg>
</body></html>`;
}
