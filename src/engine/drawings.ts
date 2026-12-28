import { releaseSummary } from './readiness';
import type { Analysis, Project, Solid } from './types';
import { zExtrudedPolygon } from './geometry';
import { formatFtIn, formatInchesSmart, sqft } from './units';
import { sectionAtX, sectionAtY, sectionPathData, type SectionPolygon } from './sections';

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function solidCorners2D(s: Solid): Array<[number, number]> {
  const a = (s.rotY * Math.PI) / 180;
  const c = Math.cos(a), sn = Math.sin(a);
  const hx = s.size[0] / 2, hz = s.size[2] / 2;
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => [s.center[0] + x * c + z * sn, s.center[2] + (-x * sn + z * c)] as [number, number]);
}

function poly(points: Array<[number, number]>): string {
  return points.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');
}

export function renderPlanSvg(project: Project, analysis: Analysis, opts: { width?: number; hiddenSolidIds?: string[]; hiddenExistingIds?: string[]; opacityBySolid?: Record<string, number>; revealSolidIds?: string[] } = {}): string {
  const W = opts.width ?? 1200;
  const space = project.space;
  const left = 74, right = 34, top = 66, bottom = 64;
  const innerW = W - left - right;
  const maxH = 760;
  const scale = Math.min(innerW / Math.max(space.width, 1), (maxH - top - bottom) / Math.max(space.depth, 1));
  const sw = space.width * scale, sh = space.depth * scale;
  const H = Math.ceil(top + sh + bottom);
  const ox = left + (innerW - sw) / 2, oy = top;
  const px = (x: number) => ox + x * scale;
  const pz = (z: number) => oy + (space.depth - z) * scale; // back (z=depth) at top, front (z=0) at bottom
  const out: string[] = [];
  const hiddenSolids = new Set(opts.hiddenSolidIds ?? []);
  const revealedSolids = new Set(opts.revealSolidIds ?? []);
  const hiddenExisting = new Set(opts.hiddenExistingIds ?? []);
  const visSolid = (s: Solid) => !hiddenSolids.has(s.id) || revealedSolids.has(s.id);
  const opFactor = (s: Solid) => Math.max(0.02, Math.min(1, opts.opacityBySolid?.[s.id] ?? 1));
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Dimensioned plan drawing">`);
  out.push(`<desc>${esc(releaseSummary(analysis))}</desc>`);
  out.push(`<defs><pattern id="grid" width="${12 * scale}" height="${12 * scale}" patternUnits="userSpaceOnUse"><path d="M ${12 * scale} 0 L 0 0 0 ${12 * scale}" fill="none" stroke="#d9e0e8" stroke-width="0.6"/></pattern><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#b4531b" stroke-width="2" opacity="0.35"/></pattern></defs>`);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="${left}" y="28" font-size="20" font-weight="700" fill="#18222f">${esc(project.name)} — PLAN</text>`);
  out.push(`<text x="${left}" y="47" font-size="12" fill="#5a6675">Revision ${project.revisionNumber} • Units: inches (imperial), 1 grid square = 12 in • Scale bar below • DRAFT — no fabrication release</text>`);
  // floor grid
  out.push(`<rect x="${px(0)}" y="${pz(space.depth)}" width="${sw}" height="${sh}" fill="#f4f1e9" stroke="#273444" stroke-width="2.5"/>`);
  out.push(`<rect x="${px(0)}" y="${pz(space.depth)}" width="${sw}" height="${sh}" fill="url(#grid)" stroke="none"/>`);
  // motions: access first, then moving
  for (const m of analysis.scene.motions) {
    for (const env of m.envelopes) {
      const corners = solidCorners2D({ ...({} as Solid), center: env.center, size: env.size, rotY: env.rotY } as Solid);
      const isAccess = m.kind === 'access';
      if (isAccess) {
        out.push(`<polygon points="${poly(corners.map(([x, z]) => [px(x), pz(z)]))}" fill="url(#hatch)" stroke="#b4531b" stroke-width="1.2" stroke-dasharray="6 4" opacity="0.9"/>`);
      } else {
        out.push(`<polygon points="${poly(corners.map(([x, z]) => [px(x), pz(z)]))}" fill="${m.kind === 'caster' ? '#6b7280' : '#c2412d'}" fill-opacity="0.1" stroke="${m.kind === 'caster' ? '#6b7280' : '#c2412d'}" stroke-width="1.2" stroke-dasharray="4 3"/>`);
      }
    }
  }
  // existing objects + clearance zones
  for (const o of project.existingObjects) {
    if (hiddenExisting.has(o.id)) continue;
    const corners: Array<[number, number]> = [[-o.width / 2, -o.depth / 2], [o.width / 2, -o.depth / 2], [o.width / 2, o.depth / 2], [-o.width / 2, o.depth / 2]].map(([x, z]) => {
      const a = (o.rotY * Math.PI) / 180;
      return [o.x + x * Math.cos(a) + z * Math.sin(a), o.z + (-x * Math.sin(a) + z * Math.cos(a))] as [number, number];
    });
    const cl = o.clearance;
    const zones: Array<{ w: number; d: number; lx: number; lz: number }> = [];
    if (cl.front > 0) zones.push({ w: o.width, d: cl.front, lx: 0, lz: -(o.depth / 2 + cl.front / 2) });
    if (cl.back > 0) zones.push({ w: o.width, d: cl.back, lx: 0, lz: o.depth / 2 + cl.back / 2 });
    if (cl.left > 0) zones.push({ w: cl.left, d: o.depth, lx: -(o.width / 2 + cl.left / 2), lz: 0 });
    if (cl.right > 0) zones.push({ w: cl.right, d: o.depth, lx: o.width / 2 + cl.right / 2, lz: 0 });
    for (const z of zones) {
      const a = (o.rotY * Math.PI) / 180;
      const cx = o.x + z.lx * Math.cos(a) + z.lz * Math.sin(a);
      const cz = o.z - z.lx * Math.sin(a) + z.lz * Math.cos(a);
      out.push(`<rect x="${px(cx - z.w / 2)}" y="${pz(cz + z.d / 2)}" width="${z.w * scale}" height="${z.d * scale}" fill="#f59e0b" fill-opacity="0.1" stroke="#c27803" stroke-width="1" stroke-dasharray="5 3"/>`);
    }
    out.push(`<polygon points="${poly(corners.map(([x, z]) => [px(x), pz(z)]))}" fill="#e08a34" fill-opacity="0.78" stroke="#8a4b12" stroke-width="1.8"/>`);
    out.push(`<text x="${px(o.x)}" y="${pz(o.z) + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#2a1a08">${esc(o.name)}</text>`);
  }
  // module solids (exclude roof, rafters, gables so plans stay legible; interior partitions/doors remain)
  const planSolids = analysis.scene.solids.filter((s) => !s.visualOnly && s.role !== 'roof' && s.role !== 'gable' && s.role !== 'rafter' && !(s.role === 'sheathing' && s.center[1] > 0)).sort((a, b) => a.center[1] - b.center[1]);
  // Draw sheathing last as translucent outline so walls read clearly
  const walls = analysis.scene.solids.filter((s) => s.role === 'sheathing' && !s.visualOnly);
  for (const s of planSolids) {
    if (s.role === 'sheathing' || !visSolid(s)) continue;
    const pts = solidCorners2D(s).map(([x, z]) => [px(x), pz(z)] as [number, number]);
    out.push(`<polygon points="${poly(pts)}" fill="${s.color}" fill-opacity="${(Math.min(0.95, Math.max(0.35, s.opacity * 0.9)) * opFactor(s)).toFixed(3)}" stroke="#111111" stroke-width="0.9" stroke-linejoin="round" data-plan-solid="${esc(s.id)}"/>`);
  }
  for (const s of walls) {
    if (!visSolid(s)) continue;
    const pts = solidCorners2D(s).map(([x, z]) => [px(x), pz(z)] as [number, number]);
    out.push(`<polygon points="${poly(pts)}" fill="${s.color}" fill-opacity="${(0.55 * opFactor(s)).toFixed(3)}" stroke="#111111" stroke-width="1.1" stroke-linejoin="round" data-plan-solid="${esc(s.id)}"/>`);
  }
  // Round 4: geometry-derived physical envelope diagnostics (plan view path)
  for (const ov of analysis.envelope?.physical?.overlays ?? []) {
    const c = ov.center;
    const x0 = px(c[0] - ov.size[0] / 2), y0 = pz(c[2] + ov.size[2] / 2);
    const w = Math.max(2, ov.size[0] * scale), h = Math.max(2, ov.size[2] * scale);
    out.push(`<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${esc(ov.color)}" fill-opacity="0.26" stroke="${esc(ov.color)}" stroke-width="1.6" stroke-dasharray="${ov.kind === 'insulation-piece' ? '4 3' : '2 2'}" data-envelope-overlay="${esc(ov.id)}" data-envelope-kind="${esc(ov.kind)}"><title>${esc(ov.label)}</title></rect>`);
  }
  // node labels
  for (const ns of analysis.scene.nodeSummaries) {
    const cx = px((ns.bounds.min[0] + ns.bounds.max[0]) / 2);
    const cz = pz((ns.bounds.min[2] + ns.bounds.max[2]) / 2);
    const txt = ns.componentName.length > 28 ? ns.componentName.slice(0, 27) + '…' : ns.componentName;
    out.push(`<rect x="${cx - txt.length * 3.1 - 6}" y="${cz - 18}" width="${txt.length * 6.2 + 12}" height="18" rx="3" fill="#18222f" fill-opacity="0.88"/>`);
    out.push(`<text x="${cx}" y="${cz - 5}" text-anchor="middle" font-size="11" font-weight="600" fill="#ffffff">${esc(txt)}</text>`);
  }
  // dimension lines
  out.push(`<line x1="${px(0)}" y1="${oy - 18}" x2="${px(space.width)}" y2="${oy - 18}" stroke="#18222f" stroke-width="1.4" marker-start="url(#a)" marker-end="url(#a)"/>`);
  out.push(`<line x1="${px(0)}" y1="${oy - 24}" x2="${px(0)}" y2="${pz(space.depth) + 6}" stroke="#18222f" stroke-width="0.8"/>`);
  out.push(`<line x1="${px(space.width)}" y1="${oy - 24}" x2="${px(space.width)}" y2="${pz(space.depth) + 6}" stroke="#18222f" stroke-width="0.8"/>`);
  out.push(`<text x="${px(space.width / 2)}" y="${oy - 24}" text-anchor="middle" font-size="13" font-weight="700" fill="#18222f">${esc(formatFtIn(space.width))} (${space.width.toFixed(0)} in)</text>`);
  out.push(`<line x1="${px(space.width) + 24}" y1="${pz(space.depth)}" x2="${px(space.width) + 24}" y2="${pz(0)}" stroke="#18222f" stroke-width="1.4"/>`);
  out.push(`<line x1="${px(space.width) + 18}" y1="${pz(space.depth)}" x2="${px(0) - 4}" y2="${pz(space.depth)}" stroke="#18222f" stroke-width="0.8"/>`);
  out.push(`<text x="${px(space.width) + 30}" y="${pz(space.depth / 2)}" font-size="13" font-weight="700" fill="#18222f" transform="rotate(90 ${px(space.width) + 30} ${pz(space.depth / 2)})" text-anchor="middle">${esc(formatFtIn(space.depth))} (${space.depth.toFixed(0)} in)</text>`);
  // scale bar
  const barFt = Math.max(1, Math.floor(12 / Math.max(1, scale) / 4) * 4) / 12; // choose multiple of 4 inches
  const barIn = Math.max(12, Math.round((110 / scale) / 12) * 12);
  const bx = left, by = H - 30;
  out.push(`<line x1="${bx}" y1="${by}" x2="${bx + barIn * scale}" y2="${by}" stroke="#18222f" stroke-width="3"/>`);
  out.push(`<line x1="${bx}" y1="${by - 6}" x2="${bx}" y2="${by + 6}" stroke="#18222f" stroke-width="2"/><line x1="${bx + barIn * scale}" y1="${by - 6}" x2="${bx + barIn * scale}" y2="${by + 6}" stroke="#18222f" stroke-width="2"/>`);
  out.push(`<text x="${bx + barIn * scale + 10}" y="${by + 4}" font-size="11" fill="#354252">Scale bar: ${(barIn / 12).toFixed(barIn % 12 === 0 ? 0 : 2)} ft (${barIn} in) • Space ${space.width.toFixed(1)} x ${space.depth.toFixed(1)} x ${space.height.toFixed(1)} in</text>`);
  out.push(`<text x="${W - right}" y="${H - 30}" text-anchor="end" font-size="11" fill="#5a6675">@buildworks · rev ${project.revisionNumber} · ${analysis.generatedAt.slice(0, 10)} · Not sealed engineering</text>`);
  out.push('</svg>');
  void barFt; void sqft;
  return out.join('\n');
}

export function renderElevationSvg(project: Project, analysis: Analysis, side: 'front' | 'back' | 'left' | 'right', width = 720): string {
  const space = project.space;
  const horizontal = side === 'front' || side === 'back' ? space.width : space.depth;
  const left = 56, right = 24, top = 58, bottom = 34;
  const innerW = width - left - right;
  const scale = Math.min(innerW / Math.max(horizontal, 1), 440 / Math.max(space.height, 1));
  const sw = horizontal * scale, sh = space.height * scale;
  const H = Math.ceil(top + sh + bottom);
  const ox = left + (innerW - sw) / 2, oy = top;
  const mapX = (world: number) => {
    if (side === 'front') return ox + world * scale;
    if (side === 'back') return ox + (space.width - world) * scale;
    if (side === 'left') return ox + world * scale;
    return ox + (space.depth - world) * scale; // right viewed from +X: front (z=0) on right
  };
  const mapZ = (z: number) => {
    const u = side === 'front' ? z : side === 'back' ? space.depth - z : side === 'left' ? space.width - z : z;
    return mapX(u);
  };
  const py = (y: number) => oy + (space.height - y) * scale;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="${side} elevation">`);
  out.push(`<desc>${esc(releaseSummary(analysis))}</desc>`);
  out.push(`<rect width="${width}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="${left}" y="24" font-size="16" font-weight="700" fill="#18222f">${side.toUpperCase()} ELEVATION — ${esc(project.name)}</text>`);
  out.push(`<text x="${left}" y="41" font-size="11" fill="#5a6675">Rev ${project.revisionNumber} • inches • scale bar below • DRAFT — no cut release</text>`);
  out.push(`<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="#f4f1e9" stroke="#273444" stroke-width="2"/>`);
  // floor line
  out.push(`<line x1="${ox}" y1="${py(0)}" x2="${ox + sw}" y2="${py(0)}" stroke="#273444" stroke-width="3"/>`);
  const uMin = (s: Solid) => (side === 'front' || side === 'back' ? s.center[0] - (s.size[0] * Math.abs(Math.cos((s.rotY * Math.PI) / 180)) + s.size[2] * Math.abs(Math.sin((s.rotY * Math.PI) / 180))) / 2 : s.center[2] - (s.size[2] * Math.abs(Math.cos((s.rotY * Math.PI) / 180)) + s.size[0] * Math.abs(Math.sin((s.rotY * Math.PI) / 180))) / 2);
  const uMax = (s: Solid) => (side === 'front' || side === 'back' ? s.center[0] + (s.size[0] * Math.abs(Math.cos((s.rotY * Math.PI) / 180)) + s.size[2] * Math.abs(Math.sin((s.rotY * Math.PI) / 180))) / 2 : s.center[2] + (s.size[2] * Math.abs(Math.cos((s.rotY * Math.PI) / 180)) + s.size[0] * Math.abs(Math.sin((s.rotY * Math.PI) / 180))) / 2);
  const depthCoord = (s: Solid) => (side === 'front' ? s.center[2] : side === 'back' ? -s.center[2] : side === 'left' ? s.center[0] : -s.center[0]);
  const solids = analysis.scene.solids.filter((s) => !s.visualOnly).sort((a, b) => depthCoord(a) - depthCoord(b) || a.center[1] - b.center[1]);
  for (const s of solids) {
    // Round 5: front/back elevations show the true installed profile of prism members (rafters, gables, trimmed wall sheathing).
    if ((side === 'front' || side === 'back') && s.shape === 'prism' && s.profile && Math.abs(s.rotX) < 1e-6 && Math.abs(s.rotY) < 1e-6 && Math.abs(s.rotZ) < 1e-6) {
      const zp = zExtrudedPolygon(s);
      if (zp && zp.polygon.length >= 3) {
        const pts = zp.polygon.map(([wx, wy]) => { const u = side === 'back' ? horizontal - wx : wx; return `${(ox + u * scale).toFixed(2)},${py(wy).toFixed(2)}`; }).join(' ');
        out.push(`<polygon points="${pts}" fill="${s.color}" fill-opacity="${s.opacity}" stroke="#111111" stroke-width="0.7" fill-rule="evenodd" data-solid-id="${esc(s.id)}"/>`);
        continue;
      }
    }
    let u0 = uMin(s), u1 = uMax(s);
    if (side === 'back' || side === 'right') {
      const a = horizontal - u1, b = horizontal - u0;
      u0 = a; u1 = b;
    }
    const v0 = Math.max(0, s.center[1] - s.size[1] / 2), v1 = Math.min(space.height, s.center[1] + s.size[1] / 2);
    if (v1 <= v0) continue;
    const x0 = ox + u0 * scale, x1 = ox + u1 * scale, y0 = py(v1), y1 = py(v0);
    out.push(`<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(y1 - y0).toFixed(2)}" fill="${s.color}" fill-opacity="${s.opacity}" stroke="#111111" stroke-width="0.7"/>`);
  }
  for (const o of project.existingObjects) {
    const u0 = (side === 'front' || side === 'back' ? o.x : o.z) - (side === 'front' || side === 'back' ? o.width : o.depth) / 2;
    const u1 = (side === 'front' || side === 'back' ? o.x : o.z) + (side === 'front' || side === 'back' ? o.width : o.depth) / 2;
    const flip = side === 'back' || side === 'right';
    const a0 = flip ? horizontal - u1 : u0, a1 = flip ? horizontal - u0 : u1;
    out.push(`<rect x="${(ox + a0 * scale).toFixed(2)}" y="${py(o.y + o.height).toFixed(2)}" width="${((a1 - a0) * scale).toFixed(2)}" height="${(o.height * scale).toFixed(2)}" fill="#e08a34" fill-opacity="0.65" stroke="#8a4b12" stroke-width="1" stroke-dasharray="4 3"/>`);
  }
  // overall dimensions
  out.push(`<text x="${ox + sw / 2}" y="${oy - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#18222f">${esc(formatFtIn(horizontal))} (${horizontal.toFixed(0)} in)</text>`);
  out.push(`<text x="${ox - 8}" y="${py(space.height / 2)}" text-anchor="middle" font-size="11" font-weight="700" fill="#18222f" transform="rotate(-90 ${ox - 8} ${py(space.height / 2)})">${esc(formatFtIn(space.height))} available height</text>`);
  // scale bar (5 ft)
  const barIn = Math.min(horizontal, Math.max(12, Math.round(60 / scale / 12) * 12));
  const bx = left, by = H - 14;
  out.push(`<line x1="${bx}" y1="${by}" x2="${bx + barIn * scale}" y2="${by}" stroke="#18222f" stroke-width="2.5"/><text x="${bx + barIn * scale + 8}" y="${by + 4}" font-size="10.5" fill="#354252">${(barIn / 12).toFixed(barIn % 12 === 0 ? 0 : 2)} ft scale · ${side} view</text>`);
  out.push('</svg>');
  void mapX; void mapZ;
  return out.join('\n');
}

export function renderCutMapsSvg(project: Project, analysis: Analysis): string {
  const plan = analysis.inventory;
  const W = 1240;
  const s = 3.25; // pixels per inch for sheet maps
  const cellW = 48 * s + 26;
  const cols = 3;
  const rowH = 96 * s + 92;
  const out: string[] = [];
  const cutoff = analysis.cutExceptions;
  const sheetRows = Math.ceil(plan.sheetBins.length / cols);
  let yCur = 98 + sheetRows * rowH + 20;
  const linearRowH = 78;
  const linearRows = plan.linearBins.length;
  const H = Math.max(560, yCur + linearRows * linearRowH + 90);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" role="img" aria-label="Cutting maps">`);
  out.push(`<desc>${esc(releaseSummary(analysis))}</desc>`);
  out.push(`<rect width="${W}" height="${H}" fill="#fbfaf7"/>`);
  out.push(`<text x="34" y="30" font-size="20" font-weight="700" fill="#18222f">Cut maps &amp; stock plan — ${esc(project.name)}</text>`);
  out.push(`<text x="34" y="49" font-size="12" fill="#5a6675">Rev ${project.revisionNumber} • actual stock dimensions • kerf ${project.preferences.kerfIn} in • trim allowance ${project.preferences.trimAllowanceIn} in • DRAFT — no fabrication release; verify actual stock</text>`);
  out.push(`<text x="34" y="68" font-size="12" fill="#354252">Sheet yield ${plan.totals.sheetYieldPct.toFixed(1)}% • Linear yield ${plan.totals.linearYieldPct.toFixed(1)}% • Parts ${plan.totals.partsCount} • Sheet/board stock regions ${plan.sheetBins.length + plan.linearBins.length} • Field-cut sheet parts ${cutoff.totalFieldSheetCuts} (${cutoff.ripSheet} rips)</text>`);
  const palette = ['#d9b37c', '#a8c5a0', '#e3c27a', '#b8c7dd', '#e0a98a', '#c9b6d9', '#9fc9c2', '#d6c29b'];
  // Sheet maps
  plan.sheetBins.forEach((bin, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const x0 = 34 + col * cellW;
    const y0 = 92 + row * rowH;
    out.push(`<rect x="${x0 - 8}" y="${y0 - 6}" width="${cellW - 14}" height="${rowH - 18}" rx="6" fill="#ffffff" stroke="#d6dce3"/>`);
    out.push(`<text x="${x0}" y="${y0 + 10}" font-size="11" font-weight="700" fill="#18222f">${esc(bin.label.length > 54 ? bin.label.slice(0, 53) + '…' : bin.label)}</text>`);
    out.push(`<text x="${x0}" y="${y0 + 24}" font-size="10" fill="#5a6675">${bin.width.toFixed(3)} x ${bin.length.toFixed(3)} in • yield ${bin.yieldPct.toFixed(1)}% • ${bin.source === 'inventory' ? 'shop stock' : 'to purchase'}</text>`);
    const sx = x0, sy = y0 + 32;
    out.push(`<rect x="${sx}" y="${sy}" width="${bin.width * s}" height="${bin.length * s}" fill="#f1ede4" stroke="#273444" stroke-width="1.8"/>`);
    bin.placements.forEach((pl, pi) => {
      const rx = sx + pl.x * s, ry = sy + pl.y * s, rw = pl.w * s, rh = pl.h * s;
      out.push(`<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="${palette[pi % palette.length]}" stroke="#111111" stroke-width="1"/>`);
      const label = `#${pi + 1} ${pl.label}`;
      const fs = Math.min(9.5, Math.max(6.5, rw / 22));
      const maxChars = Math.max(4, Math.floor(rw / (fs * 0.56)));
      const txt = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
      out.push(`<text x="${rx + 3}" y="${ry + fs + 3}" font-size="${fs}" fill="#1c2530" font-weight="600">${esc(txt)}</text>`);
      const dim = `${formatInchesSmart(pl.w, 8)} x ${formatInchesSmart(pl.h, 8)}${pl.rotated ? ' ↻' : ''}`;
      if (rh > fs * 2.6) out.push(`<text x="${rx + 3}" y="${ry + fs * 2 + 5}" font-size="${Math.max(6.2, fs - 1)}" fill="#36414f">${esc(dim)}</text>`);
      const opsTxt = pl.cutOps.filter((o) => o !== 'none').join('+');
      if (opsTxt && rh > fs * 3.8) out.push(`<text x="${rx + 3}" y="${ry + fs * 3 + 6}" font-size="${Math.max(6, fs - 1.5)}" fill="#7a2e1b">${esc(opsTxt)}</text>`);
    });
    // legend under sheet (compact single line of part numbers with names in tooltip)
    const legendY = sy + bin.length * s + 14;
    if (bin.placements.length === 0) out.push(`<text x="${sx}" y="${legendY}" font-size="10" fill="#5a6675">No parts placed</text>`);
    bin.placements.forEach((pl, pi) => {
      const ly = legendY + Math.floor(pi / 2) * 13;
      if (ly < y0 + rowH - 24) {
        out.push(`<text x="${sx + (pi % 2) * 148}" y="${ly}" font-size="8.5" fill="#36414f">${pi + 1}. ${esc(pl.label.length > 24 ? pl.label.slice(0, 23) + '…' : pl.label)}</text>`);
      }
    });
  });
  // Linear bars
  out.push(`<text x="34" y="${98 + sheetRows * rowH}" font-size="16" font-weight="700" fill="#18222f">Linear stock maps (cut order left → right; hatched end = leftover / kerf+trim)</text>`);
  let ly = 98 + sheetRows * rowH + 18;
  if (!plan.linearBins.length) {
    out.push(`<text x="34" y="${ly + 20}" font-size="12" fill="#5a6675">No dimensional lumber required.</text>`);
  }
  plan.linearBins.forEach((bin, bi) => {
    const x0 = 34, barW = 940, xScale = barW / bin.length;
    const y0 = ly + bi * linearRowH;
    let cx = x0;
    out.push(`<text x="${x0}" y="${y0 + 12}" font-size="10.5" font-weight="700" fill="#18222f">${esc(bin.label.length > 80 ? bin.label.slice(0, 79) + '…' : bin.label)}</text>`);
    out.push(`<text x="${x0 + barW + 12}" y="${y0 + 12}" font-size="10" fill="#5a6675">${bin.length.toFixed(2)} in • yield ${bin.yieldPct.toFixed(1)}% • leftover ${(bin.leftoverLength ?? 0).toFixed(3)} in</text>`);
    out.push(`<rect x="${x0}" y="${y0 + 20}" width="${barW}" height="25" fill="#f1ede4" stroke="#273444" stroke-width="1.2"/>`);
    bin.cuts.forEach((c, ci) => {
      const wpx = c.length * xScale;
      out.push(`<rect x="${cx.toFixed(2)}" y="${y0 + 20}" width="${Math.max(0.8, wpx).toFixed(2)}" height="25" fill="${palette[ci % palette.length]}" stroke="#111111" stroke-width="0.8"/>`);
      if (wpx > 28) out.push(`<text x="${(cx + wpx / 2).toFixed(2)}" y="${y0 + 36}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#1c2530">${formatInchesSmart(c.length, 8)}</text>`);
      cx += wpx;
    });
    const leftW = Math.max(0, (bin.leftoverLength ?? 0) * xScale);
    if (leftW > 1) {
      out.push(`<rect x="${cx.toFixed(2)}" y="${y0 + 20}" width="${leftW.toFixed(2)}" height="25" fill="url(#hatch2)" stroke="#8a96a3" stroke-width="0.8" stroke-dasharray="3 2"/>`);
      if (leftW > 36) out.push(`<text x="${(cx + leftW / 2).toFixed(2)}" y="${y0 + 36}" text-anchor="middle" font-size="8.5" fill="#4b5563">leftover ${(bin.leftoverLength ?? 0).toFixed(3)}</text>`);
    }
    const cutLabels = bin.cuts.map((c, ci) => `#${ci + 1} ${c.label} (${formatInchesSmart(c.length, 8)})`).join('  ·  ');
    out.push(`<text x="${x0}" y="${y0 + 59}" font-size="8.6" fill="#36414f">${esc(cutLabels.length > 190 ? cutLabels.slice(0, 188) + '…' : cutLabels)}</text>`);
  });
  void ly; void linearRowH;
  out.push(`<defs><pattern id="hatch2" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa5b1" stroke-width="1.5" opacity="0.5"/></pattern></defs>`);
  out.push(`<text x="34" y="${H - 20}" font-size="10.5" fill="#5a6675">Leftover lengths are after kerf and trim allowances. Sheet leftover is the uncolored area inside each factory sheet rectangle. Cuts are numbered in placement order; verify each cut can be made from a factory edge before removing offcuts.</text>`);
  out.push('</svg>');
  return out.join('\n');
}


export function renderFloorBuildupSvg(project: Project, analysis: Analysis): string {
  const b = analysis.buildUp;
  if (!b) return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="160"><text x="20" y="40" font-family="Segoe UI,Arial" font-size="14">No floor/finish buildup is defined for this project.</text></svg>';
  const W = 860, H = 440;
  const cols = [
    { title: `BEFORE — baseline ${b.baselineTotalIn.toFixed(3)} in`, layers: b.baselineLayers, x0: 80, x1: 330 },
    { title: `AFTER — current ${b.totalIn.toFixed(3)} in (${b.deltaIn >= 0 ? '+' : ''}${b.deltaIn.toFixed(3)} in)`, layers: b.layers, x0: 520, x1: 770 },
  ];
  const scale = 230 / Math.max(b.totalIn, b.baselineTotalIn, b.baselineTotalIn + 1, 1);
  const baseY = 360;
  const colors = ['#b98b58', '#d6ad72', '#e5c995', '#7c93ad', '#a97950', '#9aa7b2'];
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Segoe UI,Arial,sans-serif">`);
  out.push(`<rect width="${W}" height="${H}" fill="#fff"/><text x="24" y="26" font-size="15" font-weight="700" fill="#18222f">Floor / finish buildup section — synthetic dimensional exercise, not a construction detail</text>`);
  out.push(`<text x="24" y="45" font-size="11" fill="#526070">Base framing datum (0.000 in) fixed. Door bottom/gap and exterior reference are shown separately; finishes are illustrative layers.</text>`);
  for (const col of cols) {
    const cx = (col.x0 + col.x1) / 2;
    out.push(`<text x="${cx}" y="68" text-anchor="middle" font-size="12.5" font-weight="700" fill="#18222f">${esc(col.title)}</text>`);
    let y = baseY;
    col.layers.forEach((l, i) => {
      const h = l.thicknessIn * scale;
      y -= h;
      const fill = l.compressible ? '#8fa8c0' : colors[i % colors.length];
      out.push(`<rect x="${col.x0}" y="${y.toFixed(2)}" width="${col.x1 - col.x0}" height="${h.toFixed(2)}" fill="${fill}" stroke="#4b5563" stroke-width="0.9" ${l.compressible ? 'stroke-dasharray="4 2"' : ''}/>`);
      if (h > 11) out.push(`<text x="${col.x0 + 8}" y="${(y + h / 2 + 3.5).toFixed(2)}" font-size="9.6" fill="#1f2933">${esc(l.name)} — ${l.thicknessIn.toFixed(4)} in (${l.source})</text>`);
    });
    out.push(`<line x1="${col.x0 - 20}" y1="${baseY}" x2="${col.x1 + 20}" y2="${baseY}" stroke="#111827" stroke-width="2"/><text x="${col.x0 - 18}" y="${baseY + 16}" font-size="9.5" fill="#111827">base framing datum 0.000</text>`);
    let yy = baseY;
    for (const l of col.layers) {
      const h = l.thicknessIn * scale; yy -= h;
      out.push(`<line x1="${col.x1 + 8}" y1="${yy + h}" x2="${col.x1 + 28}" y2="${yy + h}" stroke="#6b7280" stroke-width="0.7"/><line x1="${col.x1 + 8}" y1="${yy}" x2="${col.x1 + 28}" y2="${yy}" stroke="#6b7280" stroke-width="0.7"/><line x1="${col.x1 + 18}" y1="${yy}" x2="${col.x1 + 18}" y2="${yy + h}" stroke="#6b7280" stroke-width="0.7"/>`);
      out.push(`<text x="${col.x1 + 31}" y="${(yy + h / 2 + 3).toFixed(2)}" font-size="8.8" fill="#374151">${(l.topIn - l.bottomIn >= 0 ? '+' : '')}${l.thicknessIn.toFixed(4)}</text>`);
    }
    const topY = baseY - col.layers.reduce((s, l) => s + l.thicknessIn, 0) * scale;
    const total = col.layers.reduce((s, l) => s + l.thicknessIn, 0);
    out.push(`<line x1="${col.x0 - 34}" y1="${baseY}" x2="${col.x0 - 34}" y2="${topY}" stroke="#111827" stroke-width="1.1" marker-start="url(#arr)" marker-end="url(#arr)"/><text x="${col.x0 - 42}" y="${(baseY + topY) / 2}" text-anchor="end" font-size="10.5" font-weight="700" fill="#111827" transform="rotate(-90 ${col.x0 - 42} ${(baseY + topY) / 2})">total ${total.toFixed(4)} in</text>`);
    if (col === cols[1]) {
      const doorBottomY = baseY - (total - 0.1875) * scale;
      out.push(`<line x1="${col.x0 - 10}" y1="${doorBottomY.toFixed(2)}" x2="${col.x1 + 10}" y2="${doorBottomY.toFixed(2)}" stroke="#b91c1c" stroke-width="1.5" stroke-dasharray="6 3"/>`);
      out.push(`<text x="${col.x0 - 10}" y="${(doorBottomY - 5).toFixed(2)}" font-size="9.2" fill="#b91c1c">door bottom fixed (baseline gap 0.1875 in)</text>`);
      if (b.door.interferenceIn > 1e-6 && !project.buildUp?.opening.finishStopsAtBoundary) {
        const intH = b.door.interferenceIn * scale;
        out.push(`<rect x="${col.x0 + 40}" y="${doorBottomY.toFixed(2)}" width="${col.x1 - col.x0 - 80}" height="${Math.max(2, intH).toFixed(2)}" fill="none" stroke="#b91c1c" stroke-width="1.6" stroke-dasharray="3 2"/>`);
        out.push(`<text x="${cx}" y="${(doorBottomY - 20).toFixed(2)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#b91c1c">interference ${b.door.interferenceIn.toFixed(4)} in (1/16 in)</text>`);
      }
      if (project.buildUp?.opening.finishStopsAtBoundary) out.push(`<text x="${cx}" y="98" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">finish stops at opening — door interference 0.000 in; localized transition shown separately</text>`);
      const targetY = baseY - (project.buildUp?.locks.targetFinishedIn ?? total) * scale;
      out.push(`<line x1="${col.x0 - 20}" y1="${targetY.toFixed(2)}" x2="${col.x1 + 20}" y2="${targetY.toFixed(2)}" stroke="#7c3aed" stroke-width="1.2" stroke-dasharray="3 3"/><text x="${col.x1 + 22}" y="${(targetY - 4).toFixed(2)}" font-size="9" fill="#7c3aed">locked target ${(project.buildUp?.locks.targetFinishedIn ?? total).toFixed(4)}</text>`);
    }
  }
  out.push(`<text x="24" y="408" font-size="10.5" fill="#374151">Exterior datum: ${esc(b.exterior.message.slice(0, 170))}</text>`);
  out.push(`<text x="24" y="424" font-size="10.5" fill="#374151">Suitability: ${esc(b.door.moistureSuitability.slice(0, 165))}</text>`);
  out.push(`<defs><marker id="arr" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#111827"/></marker></defs></svg>`);
  return out.join('\n');
}

export function renderConnectionsSvg(analysis: Analysis): string {
  const evals = analysis.connections ?? [];
  if (!evals.length) return '';
  const cardW = 760, cardH = 340;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cardW} ${cardH * evals.length}" width="${cardW}" height="${cardH * evals.length}" font-family="Segoe UI,Arial,sans-serif">`);
  evals.forEach((ev, idx) => {
    const oy = idx * cardH;
    out.push(`<g transform="translate(0 ${oy})"><rect x="0" y="0" width="${cardW}" height="${cardH}" fill="#fff" stroke="#cbd5e1"/>`);
    out.push(`<text x="18" y="24" font-size="14" font-weight="700" fill="#18222f">${esc(ev.name)} — ${esc(ev.productModel ?? 'connection')} — ${ev.status.toUpperCase()}</text>`);
    out.push(`<text x="18" y="42" font-size="10.5" fill="#526070">Simplified schematic, not to scale. Fastener paths are schematic; follow the manufacturer installation guide and connection card.</text>`);
    const sx = 70, sy = 95, sw = 80, sh = 150;
    out.push(`<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#d9c2a0" stroke="#5b4631" stroke-width="1.5"/><text x="${sx + sw / 2}" y="${sy - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">SUPPORT / HEADER</text><text x="${sx + sw / 2}" y="${sy + sh + 18}" text-anchor="middle" font-size="10" fill="#526070">${esc(ev.supportFormatted ?? 'support')}</text>`);
    const jx = sx + sw + 8, jy = 125, jw = 480, jh = 90;
    out.push(`<rect x="${jx}" y="${jy}" width="${jw}" height="${jh}" fill="#e6c58f" stroke="#5b4631" stroke-width="1.5"/><text x="${jx + jw / 2}" y="${jy + jh / 2 + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#374151">CARRIED 2x6 JOIST (end seat)</text><text x="${jx + jw / 2}" y="${jy + jh + 18}" text-anchor="middle" font-size="10" fill="#526070">${esc(ev.carriedFormatted ?? 'carried')}</text>`);
    out.push(`<path d="M${jx} ${jy - 8} L${sx + sw + 26} ${jy - 8} L${sx + sw + 26} ${jy + jh + 8} L${jx} ${jy + jh + 8}" fill="none" stroke="#334155" stroke-width="3"/>`);
    const faceModels = ev.takeoff.filter((t) => t.group === 'face');
    const joistModels = ev.takeoff.filter((t) => t.group === 'joist');
    for (let i = 0; i < 4; i++) {
      const fy = jy + 10 + i * 23;
      out.push(`<line x1="${sx + sw + 8}" y1="${fy}" x2="${sx + sw - 42}" y2="${fy}" stroke="#b91c1c" stroke-width="2.2" marker-end="url(#arrow-red)"/>`);
      out.push(`<circle cx="${sx + sw + 10}" cy="${fy}" r="4.5" fill="#fff" stroke="#334155" stroke-width="2"/><text x="${sx + 8}" y="${fy + 3.5}" font-size="9.5" fill="#7f1d1d">face ${i + 1}</text>`);
    }
    for (let i = 0; i < 4; i++) {
      const py = jy + 12 + i * 22;
      out.push(`<circle cx="${jx + 24}" cy="${py}" r="4.5" fill="#fff" stroke="#334155" stroke-width="2"/><line x1="${jx + 24}" y1="${py}" x2="${jx + 100}" y2="${py}" stroke="#1d4ed8" stroke-width="2.2" stroke-dasharray="7 3" marker-end="url(#arrow-blue)"/><text x="${jx + 110}" y="${py + 3.5}" font-size="9.5" fill="#1e3a8a">joist ${i + 1} (double-shear path)</text>`);
    }
    out.push(`<text x="18" y="${sy + sh + 58}" font-size="10.5" font-weight="700" fill="#7f1d1d">Face/header group: ${esc(faceModels[0]?.spec ?? 'not computed')} ×${faceModels[0]?.qtyPerConnection ?? 4} per hanger</text>`);
    out.push(`<text x="18" y="${sy + sh + 74}" font-size="10.5" font-weight="700" fill="#1e3a8a">Joist group: ${esc(joistModels[0]?.spec ?? 'not computed')} ×${joistModels[0]?.qtyPerConnection ?? 4} per hanger</text>`);
    out.push(`<text x="18" y="${sy + sh + 92}" font-size="10.5" fill="#18222f">${esc(ev.scheduleLabel ?? '')}</text>`);
    out.push(`<text x="18" y="${sy + sh + 108}" font-size="10" fill="#526070">${esc(ev.card.howMany.slice(0, 130))}</text>`);
    out.push(`<text x="18" y="${sy + sh + 124}" font-size="10" fill="#526070">Demand/capacity: ${ev.demandLb ?? '?'} lb / ${ev.capacityLb ?? '?'} lb (${ev.utilizationPct ?? '?'}%); ${esc(ev.status.toUpperCase())}. One unresolved connector stays visible.</text>`);
    out.push(`<text x="18" y="${sy + sh + 140}" font-size="9.5" fill="#526070">Face nails/screws drive into the supporting member; joist fasteners pass through both hanger straps into the joist. Do not bend/remove tabs or mix schedules.</text>`);
    out.push('</g>');
  });
  out.push(`<defs><marker id="arrow-red" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#b91c1c"/></marker><marker id="arrow-blue" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#1d4ed8"/></marker></defs></svg>`);
  return out.join('\n');
}

export function renderSectionCapsSvg(project: Project, analysis: Analysis, opts: { plane?: 'horizontal' | 'verticalX'; coord?: number; width?: number } = {}): string {
  const plane = opts.plane ?? 'horizontal';
  const fallback = plane === 'horizontal' ? (analysis.scene.bounds ? Math.min(project.space.height - 1, Math.max(1, (analysis.scene.bounds.min[1] + analysis.scene.bounds.max[1]) / 2)) : Math.min(48, project.space.height / 2)) : project.space.width / 2;
  const coord = opts.coord ?? fallback;
  const caps = plane === 'horizontal' ? sectionAtY(analysis.scene, coord) : sectionAtX(analysis.scene, coord);
  if (!caps.length) return '';
  const W = opts.width ?? 1200, H = plane === 'horizontal' ? 560 : 460;
  const margin = 70;
  const allPts = caps.flatMap((c) => [...c.outer, ...c.holes.flat()]);
  const us = allPts.map((p) => p[0]), vs = allPts.map((p) => p[1]);
  const minU = Math.min(...us), maxU = Math.max(...us), minV = Math.min(...vs), maxV = Math.max(...vs);
  const spanU = Math.max(1, maxU - minU), spanV = Math.max(1, maxV - minV);
  const scale = Math.min((W - margin * 2) / spanU, (H - margin * 2 - 30) / spanV);
  const tx = (u: number) => margin + (u - minU) * scale + (W - margin * 2 - spanU * scale) / 2;
  const ty = (v: number) => H - margin - 24 - (v - minV) * scale - (H - margin * 2 - 24 - spanV * scale) / 2;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Segoe UI,Arial,sans-serif">`);
  out.push(`<rect width="${W}" height="${H}" fill="#fff"/><text x="20" y="24" font-size="14" font-weight="700" fill="#18222f">Solid section caps — ${plane === 'horizontal' ? `horizontal cut at y = ${coord.toFixed(2)} in` : `vertical X cut at x = ${coord.toFixed(2)} in`} — rev ${project.revisionNumber}</text>`);
  out.push(`<text x="20" y="42" font-size="10.5" fill="#526070">Caps are computed from the same evaluated solids as 3D/cut lists (not from screenshot pixels). Filled areas are cut material; un-filled holes/voids stay open. Coincident faces produce no cap. Not for construction.</text>`);
  for (const c of caps) {
    const d = c.outer.map((p, i) => `${i ? 'L' : 'M'}${tx(p[0]).toFixed(2)},${ty(p[1]).toFixed(2)}`).join(' ') + ' Z';
    const holesD = c.holes.map((h) => h.map((p, i) => `${i ? 'L' : 'M'}${tx(p[0]).toFixed(2)},${ty(p[1]).toFixed(2)}`).join(' ') + ' Z').join(' ');
    out.push(`<path d="${d} ${holesD}" fill="${c.color}" fill-opacity="0.86" fill-rule="evenodd" stroke="#111111" stroke-width="0.8"/>`);
  }
  const roleCounts = new Map<string, number>();
  for (const c of caps) roleCounts.set(c.role, (roleCounts.get(c.role) ?? 0) + 1);
  let lx = 20, ly = 62;
  for (const [role, n] of roleCounts) {
    out.push(`<text x="${lx}" y="${ly}" font-size="10" fill="#334155">${esc(role)}: ${n}</text>`);
    lx += 90; if (lx > W - 120) { lx = 20; ly += 14; }
  }
  out.push(`<text x="20" y="${H - 18}" font-size="10" fill="#526070">Caps: ${caps.length}. ${plane === 'horizontal' ? 'Plane coordinates (x, z); z increases upward in this drawing.' : 'Plane coordinates (-z, y).'} Holes shown are declared model voids; no hollow section is inferred for a solid member.</text>`);
  out.push('</svg>');
  return out.join('\n');
}

export function renderDrawingsHtml(project: Project, analysis: Analysis): string {
  const plan = renderPlanSvg(project, analysis, { width: 1200 });
  const elevations = (['front', 'back', 'left', 'right'] as const).map((s) => renderElevationSvg(project, analysis, s, 600)).join('\n');
  const cuts = renderCutMapsSvg(project, analysis);
  const unresolved = [...project.unknowns.filter((u) => !u.resolved).map((u) => `${u.label} — ${u.whyItMatters}`), ...project.assumptions.map((a) => `ASSUMPTION: ${a.label} = ${a.value}`)];
  const hasSolids = analysis.scene.solids.some((s) => !s.visualOnly);
  const hY = hasSolids && analysis.scene.bounds ? Math.min(project.space.height - 0.5, Math.max(0.5, (analysis.scene.bounds.min[1] + analysis.scene.bounds.max[1]) / 2)) : 0;
  const vX = hasSolids && analysis.scene.bounds ? (analysis.scene.bounds.min[0] + analysis.scene.bounds.max[0]) / 2 : 0;
  const sectionH = hasSolids ? renderSectionCapsSvg(project, analysis, { plane: 'horizontal', coord: hY }) : '';
  const sectionV = hasSolids ? renderSectionCapsSvg(project, analysis, { plane: 'verticalX', coord: vX, width: 1000 }) : '';
  const buildupSvg = analysis.buildUp ? renderFloorBuildupSvg(project, analysis) : '';
  const connectionsSvg = analysis.connections?.length ? renderConnectionsSvg(analysis) : '';
  const extraSheets = [
    buildupSvg ? `<div class="sheet"><h1>Floor / finish buildup section</h1><div class="meta">Revision ${project.revisionNumber} · synthetic dimensional exercise · <span class="draft">DRAFT</span></div><div class="cuts">${buildupSvg}</div><div class="foot">Layer arithmetic, before/after section, fixed-door interference and exterior framing datum are shown. Carpet/finish suitability is a separate unresolved decision. See report for fixes and locks.</div></div>` : '',
    connectionsSvg ? `<div class="sheet"><h1>Connection cards &amp; fastener paths (simplified, not to scale)</h1><div class="meta">Revision ${project.revisionNumber} · schedules are scope-limited; one unresolved connector stays visible · <span class="draft">DRAFT</span></div><div class="cuts">${connectionsSvg}</div><div class="foot">Exact fastener groups, counts, tools, sequence and source limits are in the report's Connection library section. Follow the manufacturer installation guide; never substitute same-length generic fasteners.</div></div>` : '',
    sectionH ? `<div class="sheet"><h1>Solid section caps — horizontal</h1><div class="meta">Revision ${project.revisionNumber} · filled material caps, holes/cavities open · <span class="draft">DRAFT</span></div><div class="cuts">${sectionH}</div></div>` : '',
    sectionV ? `<div class="sheet"><h1>Solid section caps — vertical X</h1><div class="meta">Revision ${project.revisionNumber} · filled material caps, holes/cavities open · <span class="draft">DRAFT</span></div><div class="cuts">${sectionV}</div></div>` : '',
  ].join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>BuildWorks drawings — ${esc(project.name)} rev ${project.revisionNumber}</title>
<style>
  body{font-family:"Segoe UI",Arial,sans-serif;background:#e9edf1;color:#18222f;margin:0;padding:24px}
  .sheet{max-width:1260px;margin:0 auto 24px;background:#fff;padding:26px 30px;border:1px solid #c9d2dc;box-shadow:0 2px 10px rgba(20,30,45,.08)}
  h1{font-size:24px;margin:0 0 4px} h2{font-size:18px;margin:26px 0 10px;border-bottom:2px solid #18222f;padding-bottom:5px}
  .meta{color:#526070;font-size:12.5px;margin-bottom:12px}.draft{display:inline-block;background:#fde9d8;color:#8a3b12;border:1px solid #e2a27a;padding:2px 8px;border-radius:4px;font-weight:700;font-size:11px;letter-spacing:.04em}
  .plan svg{width:100%;height:auto}.elev{display:grid;grid-template-columns:1fr 1fr;gap:14px}.elev svg{width:100%;height:auto;border:1px solid #d6dce3;background:#fff}
  .cuts svg{width:100%;height:auto;border:1px solid #d6dce3}
  .notes{font-size:12px;line-height:1.5}.notes li{margin-bottom:5px}.foot{margin-top:18px;font-size:11px;color:#5a6675;border-top:1px solid #ccd5df;padding-top:8px}
  @media print { body{background:#fff;padding:0} .sheet{box-shadow:none;border:none;margin:0;padding:10mm;max-width:none;page-break-after:always} .elev{grid-template-columns:1fr 1fr} @page{size:landscape;margin:8mm} }
</style></head><body>
<div class="sheet">
  <h1>${esc(project.name)} — Drawing Set</h1>
  <div class="meta">Revision ${project.revisionNumber} • Generated ${new Date(analysis.generatedAt).toLocaleString()} • Units: inches (imperial) • <span class="draft">DRAFT — NOT FOR CONSTRUCTION</span></div>
  <p class="notes" data-release="held"><b>${esc(releaseSummary(analysis))}</b></p>
  <h2>Dimensioned plan</h2><div class="plan">${plan}</div>
  <h2>Elevations (orthographic projections of the same evaluated model)</h2><div class="elev">${elevations}</div>
  <div class="notes"><p><b>Scale check:</b> every drawing carries its own scale bar and overall dimensions; if a printout is resized, verify the scale bar measures the stated length before using the drawing. Plan uses the same evaluated model as the 3D view, cut list, shopping list and stock maps.</p></div>
</div>
<div class="sheet">
  <h1>Cutting maps &amp; stock plan</h1>
  <div class="meta">Revision ${project.revisionNumber} • kerf ${project.preferences.kerfIn} in • trim ${project.preferences.trimAllowanceIn} in • <span class="draft">DRAFT</span></div>
  <div class="cuts">${cuts}</div>
  <p class="notes" data-release="held"><b>${esc(releaseSummary(analysis))}</b></p>
  <h2>Unresolved items &amp; assumptions carried on this drawing set</h2>
  <ul class="notes">${(analysis.readiness ?? []).filter(r => r.state === 'blocked' || r.state === 'unverified').map(r => `<li>${esc(r.label)}: ${esc(r.reasons.join(' '))}</li>`).join('')}${unresolved.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
  <div class="foot">Prepared with BuildWorks. This drawing set is a planning document. It is not sealed engineering, a permit submission, or a guarantee of code compliance. A qualified local reviewer must confirm site loads, connections, exterior envelope, zoning/setbacks and any required permits before construction.</div>
</div>
${extraSheets}
</body></html>`;
}
