/**
 * Independent fabrication auditor.
 *
 * Runs on an exported packet (fabrication-manifest.json + project.json + shopping.csv) with no
 * live database and no allocation helpers. It reconstructs supply and demand from the emitted
 * records, then compares procurement, labels, quantities, installation links and geometry in
 * both directions. It never repairs the frozen record: findings are reported by affected unit
 * so the caller can open a corrected new revision.
 */
import type { FabricationManifest, ManifestCut, ManifestDemandUnit, ManifestGeometry, ManifestStock } from '../engine/fabricationManifest';

export interface AuditIssue {
  code: string;
  severity: 'error' | 'warning';
  title: string;
  message: string;
  partId?: string;
  unitId?: string;
  stockId?: string;
  stepId?: string;
  label?: string;
  affected?: string;
  fixHint?: string;
}

export interface FabricationAuditResult {
  ok: boolean;
  auditVersion: number;
  auditedAt: string;
  packet: { manifestFormat: string; projectId?: string; projectName?: string; revisionNumber?: number; fingerprint?: string };
  counts: { errors: number; warnings: number; stocks: number; demands: number; cuts: number; hardware: number; steps: number; accessories: number };
  totals: { inventoryCopies: number; purchaseCopies: number; purchasedPacks: number; byPart: Array<{ partId: string; labelCode: string; units: number; cuts: number; stockIds: string[] }> };
  issues: AuditIssue[];
  checked: string[];
  limits: string[];
}

export interface AuditPacketInput {
  manifest: FabricationManifest;
  projectJson?: any;
  shoppingCsv?: string;
}

const EPS = 0.011;
const AUDIT_VERSION = 1;

function lc(v: unknown): string {
  return String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}
function num(v: unknown, d = NaN): number { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
function near(a: number, b: number, tol = EPS): boolean { return Math.abs(a - b) <= tol; }

/** Minimal RFC-4180-style CSV parser for shopping.csv (quoted commas/newlines supported). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c === '\r') { /* skip CR */ }
    else cell += c;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] ?? '').trim() !== '');
}

/** Independent fingerprint implementation (FNV-1a x2 on sorted-key JSON) — no engine helpers imported. */
function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
}
function independentFingerprint(v: unknown): string {
  const text = stable(v);
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Independent compatibility rules (not imported from the allocator). */
function checkLinearCompat(d: ManifestDemandUnit['stock'], s: ManifestStock): string[] {
  const why: string[] = [];
  if (lc(d.material) !== lc(s.material)) why.push(`material ${s.material} ≠ required ${d.material}`);
  if (!near(d.thickness ?? 0, s.thicknessIn, 0.006)) why.push(`section thickness ${s.thicknessIn} ≠ required ${d.thickness}`);
  if (!near(d.width, s.widthIn, 0.006)) why.push(`section width ${s.widthIn} ≠ required ${d.width}`);
  for (const key of ['grade', 'treatment', 'exposure', 'species'] as const) {
    const req = lc((d as any)[key]); if (!req) continue;
    const got = lc((s as any)[key]);
    if (!got) why.push(`stock does not establish required ${key} "${(d as any)[key]}"`);
    else if (got !== req) why.push(`${key} "${(s as any)[key]}" ≠ required "${(d as any)[key]}"`);
  }
  return why;
}

function checkSheetCompat(d: ManifestDemandUnit['stock'], s: ManifestStock, canRotate: boolean): string[] {
  const why: string[] = [];
  if (lc(d.material) !== lc(s.material)) why.push(`sheet material ${s.material} ≠ required ${d.material}`);
  if (!near(d.thickness ?? 0, s.thicknessIn, 0.006)) why.push(`sheet thickness ${s.thicknessIn} ≠ required ${d.thickness}`);
  if (d.width > s.usableWidthIn + 0.006 || d.length > s.usableLengthIn + 0.006) {
    if (!(canRotate && d.length <= s.usableWidthIn + 0.006 && d.width <= s.usableLengthIn + 0.006)) why.push(`part ${d.width}×${d.length} does not fit stock ${s.usableWidthIn}×${s.usableLengthIn}${canRotate ? '' : ' (rotation not allowed)'}`);
  }
  for (const key of ['grade', 'strengthAxis'] as const) {
    const req = lc((d as any)[key]); if (!req) continue;
    const got = lc((s as any)[key]);
    if (!got) why.push(`stock does not establish required ${key} "${(d as any)[key]}"`);
    else if (got !== req) why.push(`${key} "${(s as any)[key]}" ≠ required "${(d as any)[key]}"`);
  }
  return why;
}

export function auditFabricationPacket(input: AuditPacketInput): FabricationAuditResult {
  const { manifest: m, projectJson, shoppingCsv } = input;
  const issues: AuditIssue[] = [];
  const checked: string[] = [];
  const add = (code: string, title: string, message: string, x: Partial<AuditIssue> = {}, severity: AuditIssue['severity'] = 'error') => {
    issues.push({ code, severity, title, message, ...x });
  };
  const journal = (name: string) => checked.push(name);

  // ----- Packet identity / fingerprint -----
  journal('packet.format-version');
  if (!m || m.format !== 'buildworks-fabrication-manifest' || m.version !== 1) {
    add('PACKET_FORMAT', 'Unsupported or malformed manifest', `Expected buildworks-fabrication-manifest version 1; got ${m?.format} v${m?.version}.`);
    return finish();
  }
  journal('fingerprint.project-vs-manifest');
  const project = projectJson?.project;
  if (!project) add('PACKET_PROJECT_MISSING', 'project.json missing', 'The packet has no project.json project payload; the frozen revision cannot be independently verified.');
  else {
    if (project.id !== m.project.id) add('PACKET_PROJECT_ID', 'Project id mismatch', `manifest ${m.project.id} vs project.json ${project.id}.`);
    if (project.revisionNumber !== m.project.revisionNumber) add('PACKET_REVISION_MISMATCH', 'Revision mismatch', `manifest rev ${m.project.revisionNumber} vs project.json rev ${project.revisionNumber}.`);
    const fp = independentFingerprint(project);
    if (fp !== m.revisionFingerprint) add('FINGERPRINT_MISMATCH', 'Project fingerprint does not match manifest', `project.json fingerprint ${fp} ≠ manifest ${m.revisionFingerprint}; project.json or manifest was edited after export.`);
    journal('allowances.project-vs-manifest');
    const pk = num(project?.preferences?.kerfIn, 0.125), pt = num(project?.preferences?.trimAllowanceIn, 0);
    if (!near(pk, m.preferences.kerfIn, 1e-6) || !near(pt, m.preferences.trimAllowanceIn, 1e-6)) {
      add('ALLOWANCE_PROJECT_MISMATCH', 'Kerf/trim allowance differs from project preferences', `manifest kerf ${m.preferences.kerfIn}, trim ${m.preferences.trimAllowanceIn}; project kerf ${pk}, trim ${pt}.`);
    }
  }

  const stocks = Array.isArray(m.stocks) ? m.stocks : [];
  const demands = Array.isArray(m.demands) ? m.demands : [];
  const cuts = Array.isArray(m.cuts) ? m.cuts : [];
  const geometry = Array.isArray(m.geometry) ? m.geometry : [];
  const hardware = Array.isArray(m.hardware) ? m.hardware : [];
  const steps = Array.isArray(m.steps) ? m.steps : [];
  const accessories = Array.isArray(m.accessories) ? m.accessories : [];

  // ----- Summary consistency -----
  journal('summary.counts');
  const expectSummary: Array<[keyof FabricationManifest['summary'], number]> = [
    ['demandUnits', demands.length], ['cuts', cuts.length], ['stockCopies', stocks.length],
    ['purchaseStockCopies', stocks.filter((s) => s.source === 'purchase').length],
    ['inventoryStockCopies', stocks.filter((s) => s.source === 'inventory').length],
    ['hardwareLines', hardware.length], ['steps', steps.length], ['solids', geometry.length], ['accessories', accessories.length],
  ];
  for (const [key, actual] of expectSummary) {
    if (m.summary?.[key] !== actual) add('CONTRADICTORY_COUNT', `Summary count "${String(key)}" contradicts records`, `summary.${String(key)} = ${m.summary?.[key]} but manifest contains ${actual}.`);
  }
  if (m.summary?.purchaseLines !== hardware.filter((h) => h.packsToBuy > 0).length) {
    add('CONTRADICTORY_COUNT', 'Purchase line count contradicts hardware lines', `summary.purchaseLines = ${m.summary?.purchaseLines} but ${hardware.filter((h) => h.packsToBuy > 0).length} hardware line(s) have packsToBuy > 0.`);
  }

  // ----- Stocks -----
  journal('stocks.ids-unique');
  const stockById = new Map<string, ManifestStock>();
  for (const s of stocks) {
    if (!s.stockId) { add('STOCK_ID_MISSING', 'Stock copy without id', `Stock bin ${s.binId} has no stockId.`, { stockId: s.binId }); continue; }
    if (stockById.has(s.stockId)) add('STOCK_ID_DUPLICATE', 'Duplicate physical stock id', `Stock id ${s.stockId} occurs more than once; a physical board/sheet can only be counted once.`, { stockId: s.stockId });
    stockById.set(s.stockId, s);
    if (s.source !== 'inventory' && s.source !== 'purchase') add('STOCK_SOURCE', 'Unknown stock source', `Stock ${s.stockId} has source "${s.source}".`, { stockId: s.stockId });
    if (s.kind === 'linear' && !(s.lengthIn > 0 && s.widthIn > 0 && s.thicknessIn > 0)) add('STOCK_DIMENSIONS', 'Invalid board dimensions', `Stock ${s.stockId} has non-positive dimensions.`, { stockId: s.stockId });
    if (s.kind === 'sheet' && !(s.usableWidthIn > 0 && s.usableLengthIn > 0 && s.thicknessIn > 0)) add('STOCK_DIMENSIONS', 'Invalid sheet dimensions', `Stock ${s.stockId} has non-positive dimensions.`, { stockId: s.stockId });
    if (s.kind === 'sheet' && (s.usableWidthIn > s.widthIn + EPS || s.usableLengthIn > s.lengthIn + EPS)) add('STOCK_DIMENSIONS', 'Usable sheet exceeds stated stock size', `Stock ${s.stockId}: usable ${s.usableWidthIn}×${s.usableLengthIn} > ${s.widthIn}×${s.lengthIn}.`, { stockId: s.stockId });
    if (s.kind === 'linear' && (s.usableLengthIn > s.lengthIn + EPS || s.usableWidthIn > s.widthIn + EPS)) add('STOCK_DIMENSIONS', 'Usable board exceeds stated stock size', `Stock ${s.stockId}: usable length/width exceed stock.`, { stockId: s.stockId });
  }

  // ----- Demands -----
  journal('demands.unit-ids-unique');
  const demandByUnit = new Map<string, ManifestDemandUnit>();
  for (const d of demands) {
    if (demandByUnit.has(d.unitId)) add('DUPLICATE_UNIT', 'Duplicate demand unit', `Cut unit ${d.unitId} is demanded more than once.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: `${d.labelCode} ${d.description}` });
    demandByUnit.set(d.unitId, d);
    if (!d.unitId.startsWith(`${d.partId}#`)) add('UNIT_ID_FORMAT', 'Unit id does not match part', `Unit ${d.unitId} is not prefixed by its part id ${d.partId}.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode });
    if (!(d.qty >= 1) || d.qtyIndex < 1 || d.qtyIndex > d.qty) add('UNIT_QTY_INDEX', 'Unit index outside demand quantity', `Unit ${d.unitId} has qtyIndex ${d.qtyIndex} for part qty ${d.qty}.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode });
    if (!d.description || !d.stock || !(d.stock.width > 0) || !(d.stock.length > 0)) add('DEMAND_MALFORMED', 'Demand unit missing required specification', `Unit ${d.unitId} is missing a description or positive required stock size.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode });
  }
  journal('demands.part-quantities');
  const demandByPart = new Map<string, ManifestDemandUnit[]>();
  for (const d of demands) { const a = demandByPart.get(d.partId) ?? []; a.push(d); demandByPart.set(d.partId, a); }
  for (const [partId, list] of demandByPart) {
    const qty = list[0]?.qty ?? 0;
    if (list.length !== qty) add('CONTRADICTORY_COUNT', 'Part quantity contradicts expanded units', `Part ${list[0]?.labelCode ?? '?'} (${partId}) states qty ${qty} but ${list.length} unit record(s) were emitted.`, { partId, label: list[0]?.labelCode, affected: `${list[0]?.labelCode} ${list[0]?.description}` });
    const idx = new Set(list.map((d) => d.qtyIndex));
    for (let k = 1; k <= qty; k++) if (!idx.has(k)) add('MISSING_UNIT', 'Required cut unit missing from demand', `Part ${list[0]?.labelCode ?? '?'} needs unit #${k} of ${qty} but it is not in the manifest.`, { partId, unitId: `${partId}#${k}`, label: list[0]?.labelCode, affected: `${list[0]?.labelCode}-${k} ${list[0]?.description}` });
  }

  // ----- Cuts: one per demanded unit; supply compatibility, layout, kerf/trim -----
  journal('cuts.unit-coverage');
  const cutsByUnit = new Map<string, ManifestCut[]>();
  const cutsByStock = new Map<string, ManifestCut[]>();
  for (const c of cuts) {
    const arr = cutsByUnit.get(c.unitId) ?? []; arr.push(c); cutsByUnit.set(c.unitId, arr);
    const sa = cutsByStock.get(c.stockId) ?? []; sa.push(c); cutsByStock.set(c.stockId, sa);
    if (!demandByUnit.has(c.unitId)) add('ORPHAN_CUT', 'Cut references an unknown cut unit', `Cut ${c.cutId} references unit ${c.unitId}, which is not demanded.`, { unitId: c.unitId, partId: c.partId, label: c.labelCode, stockId: c.stockId });
    if (!stockById.has(c.stockId)) add('WRONG_STOCK_ID', 'Cut references a stock id that does not exist', `Cut ${c.cutId} is assigned to stock "${c.stockId}", which is not among the physical stock copies.`, { unitId: c.unitId, partId: c.partId, label: c.localLabel, stockId: c.stockId, affected: `${c.localLabel} ${c.partId}` });
    if (!near(c.kerfIn, m.preferences.kerfIn, 1e-6) || !near(c.trimIn, m.preferences.trimAllowanceIn, 1e-6)) {
      add('ALLOWANCE_MISMATCH', 'Cut allowance differs from manifest preferences', `Cut ${c.cutId} uses kerf ${c.kerfIn} / trim ${c.trimIn}; manifest preferences are kerf ${m.preferences.kerfIn} / trim ${m.preferences.trimAllowanceIn}.`, { unitId: c.unitId, partId: c.partId, label: c.localLabel, stockId: c.stockId });
    }
    const d = demandByUnit.get(c.unitId);
    if (d && (c.partId !== d.partId || c.labelCode !== d.labelCode || c.localLabel !== `${d.labelCode}-${d.qtyIndex}`)) {
      add('LABEL_MISMATCH', 'Cut label does not match demand label', `Cut ${c.cutId} label ${c.localLabel}/${c.partId} contradicts demand label ${d.labelCode}-${d.qtyIndex}/${d.partId}.`, { unitId: c.unitId, partId: c.partId, label: c.localLabel, stockId: c.stockId });
    }
  }
  for (const d of demands) {
    const list = cutsByUnit.get(d.unitId) ?? [];
    if (list.length === 0) add('MISSING_CUT', 'Demanded cut unit has no cut instruction', `Unit ${d.unitId} (${d.labelCode} ${d.description}) is demanded but no stock cut supplies it.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` });
    else if (list.length > 1) add('DUPLICATE_CUT', 'Demanded cut unit is supplied more than once', `Unit ${d.unitId} has ${list.length} cut instructions; one physical cut unit must be counted exactly once.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode });
  }

  journal('cuts.stock-compatibility');
  for (const c of cuts) {
    const d = demandByUnit.get(c.unitId); const s = stockById.get(c.stockId);
    if (!d || !s) continue;
    const base = { unitId: c.unitId, partId: c.partId, label: c.localLabel, stockId: c.stockId, affected: `${c.localLabel} ${d.description}` };
    if (c.kind !== s.kind || d.stock.kind !== c.kind) {
      add('STOCK_KIND_MISMATCH', 'Cut stock kind differs from demanded stock kind', `Unit ${c.unitId} demands ${d.stock.kind} stock but is cut from ${s.kind} stock ${s.stockId}.`, base);
      continue;
    }
    const why = c.kind === 'linear' ? checkLinearCompat(d.stock, s) : checkSheetCompat(d.stock, s, d.canRotate !== false);
    // A larger cross-section is allowed only when the stock copy records an explicit resaw transform matching the demand.
    if (why.length && c.kind === 'linear' && s.resaw) {
      const residual = why.filter((w) => !w.startsWith('section ') && !w.startsWith('material '));
      const targetOk = near(s.resaw.targetSectionIn[0], d.stock.thickness ?? 0, 0.006) && near(s.resaw.targetSectionIn[1], d.stock.width, 0.006);
      const tool = lc(s.resaw.tool);
      if (residual.length === 0 && targetOk && tool && s.resaw.kerfIn >= 0 && s.thicknessIn >= (d.stock.thickness ?? 0) - 0.006 && s.widthIn >= d.stock.width - 0.006) { /* explicit transform documented */ }
      else if (residual.length) add('STOCK_INCOMPATIBLE', 'Stock is incompatible with the demanded material/rating', `Unit ${c.localLabel} cannot use stock ${s.stockId}: ${residual.join('; ')}.`, base);
      else add('UNVERIFIED_RESAW', 'Larger stock used without a valid explicit resaw transformation', `Unit ${c.localLabel} requires ${d.stock.thickness}×${d.stock.width} in but stock ${s.stockId} is ${s.thicknessIn}×${s.widthIn} in; recorded resaw is missing, unpowered or targets the wrong section. ${why.join('; ')}`, base);
    } else if (why.length) {
      add('STOCK_INCOMPATIBLE', c.kind === 'linear' ? 'Wrong section/material/rating stock supplies the cut' : 'Wrong sheet thickness/material/rating supplies the cut', `Unit ${c.localLabel} (${d.description}) is assigned to stock ${s.stockId}: ${why.join('; ')}.`, { ...base, fixHint: 'Reassign to compatible stock or a corrected purchase; do not silently resize or substitute.' });
    }
    if (c.lengthIn !== undefined && !near(c.lengthIn, d.stock.length, 0.006)) {
      add('CUT_LENGTH_MISMATCH', 'Cut length differs from demanded part length', `Unit ${c.localLabel}: cut length ${c.lengthIn} in ≠ demanded ${d.stock.length} in.`, base);
    }
    if (c.kind === 'sheet') {
      const expW = c.rotated ? d.stock.length : d.stock.width;
      const expH = c.rotated ? d.stock.width : d.stock.length;
      if (!near(c.widthIn ?? 0, expW, 0.006) || !near(c.heightIn ?? 0, expH, 0.006)) {
        add('CUT_DIMENSION_MISMATCH', 'Sheet cut size differs from demanded part size', `Unit ${c.localLabel}: placed size ${c.widthIn}×${c.heightIn} in ≠ demanded oriented size ${expW}×${expH} in (${c.rotated ? 'rotated' : 'not rotated'}).`, base);
      }
    }
  }

  journal('cuts.linear-kerf-trim-fit');
  for (const [stockId, list] of cutsByStock) {
    const s = stockById.get(stockId); if (!s || s.kind !== 'linear') continue;
    const sorted = [...list].sort((a, b) => a.cutOrder - b.cutOrder);
    const kerf = m.preferences.kerfIn, trim = m.preferences.trimAllowanceIn;
    // Cut orders must be contiguous and unique.
    sorted.forEach((c, i) => { if (c.cutOrder !== i + 1) add('CUT_ORDER', 'Cut order is not contiguous', `Stock ${stockId} has cut order ${c.cutOrder} at position ${i + 1}.`, { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel }); });
    const seenOrders = new Set<number>();
    for (const c of sorted) { if (seenOrders.has(c.cutOrder)) add('CUT_ORDER_DUPLICATE', 'Duplicate cut order on one board', `Stock ${stockId} has two cuts numbered ${c.cutOrder}.`, { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel }); seenOrders.add(c.cutOrder); }
    let pos = 0;
    for (const c of sorted) {
      const exact = c.cutOrder === 1 && trim <= 1e-9 && near(c.lengthIn ?? 0, s.lengthIn, 1e-4);
      const expectedStart = pos + (exact ? 0 : trim);
      if (!near(c.positionAlongIn ?? 0, expectedStart, 0.011)) {
        add('CUT_POSITION_MISMATCH', 'Cut position does not follow accumulated trim/kerf', `Unit ${c.localLabel} on ${stockId}: recorded start ${c.positionAlongIn} in ≠ independent start ${expectedStart.toFixed(3)} in after previous cut + trim ${trim} + kerf ${kerf}.`, { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel, affected: `${c.localLabel}` });
      }
      const consumed = exact ? (c.lengthIn ?? 0) : (c.lengthIn ?? 0) + trim + kerf;
      if (pos + consumed > s.lengthIn + 0.011) {
        add('IMPOSSIBLE_KERF', 'Cuts plus kerf and trim exceed the physical board length', `Unit ${c.localLabel}: independent consumption reaches ${(pos + consumed).toFixed(3)} in on a ${s.lengthIn} in board (${stockId}); kerf ${kerf} + trim ${trim} cannot fit.`, { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel, affected: `${c.localLabel} on ${stockId}` });
      }
      if (pos + trim > s.lengthIn + 0.011) add('CUT_OVERFLOW', 'End trim starts past the end of stock', `Unit ${c.localLabel} trim starts at ${(pos + trim).toFixed(3)} in beyond ${s.lengthIn} in.`, { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel });
      pos += consumed;
    }
    const independentLeftover = Math.max(0, s.lengthIn - pos);
    if (s.leftoverLengthIn !== undefined && !near(s.leftoverLengthIn, independentLeftover, 0.02)) {
      add('CONTRADICTORY_LEFTOVER', 'Stated board remainder contradicts independent cut arithmetic', `Stock ${stockId}: stated remainder ${s.leftoverLengthIn.toFixed(3)} in ≠ independent ${independentLeftover.toFixed(3)} in.`, { stockId, affected: `Stock ${stockId}` });
    }
  }

  journal('cuts.sheet-placement-fit-kerf-overlap');
  for (const [stockId, list] of cutsByStock) {
    const s = stockById.get(stockId); if (!s || s.kind !== 'sheet') continue;
    const kerf = m.preferences.kerfIn;
    const eff: Array<{ c: ManifestCut; x: number; y: number; w: number; h: number }> = [];
    for (const c of list) {
      const x = c.xIn ?? 0, y = c.yIn ?? 0, w = c.widthIn ?? 0, h = c.heightIn ?? 0;
      const base = { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel, affected: `${c.localLabel} on ${stockId}` };
      if (x < -0.011 || y < -0.011 || x + w > s.usableWidthIn + 0.011 || y + h > s.usableLengthIn + 0.011) {
        add('SHEET_OUT_OF_BOUNDS', 'Sheet piece lies outside the usable stock rectangle', `Unit ${c.localLabel}: (${x}, ${y}, ${w}×${h}) lies outside usable sheet ${s.usableWidthIn}×${s.usableLengthIn} in (${stockId}).`, base);
      }
      const intact = c.cutOps.length === 1 && c.cutOps[0] === 'none';
      if (intact) {
        const full = (near(w, s.usableWidthIn, 0.011) && near(h, s.usableLengthIn, 0.011)) || (near(w, s.usableLengthIn, 0.011) && near(h, s.usableWidthIn, 0.011));
        if (!full) add('INTACT_PIECE_DIMENSION', 'Intact factory sheet marked "none" does not fill the sheet', `Unit ${c.localLabel} is marked intact but is ${w}×${h} in on a ${s.usableWidthIn}×${s.usableLengthIn} in sheet.`, base);
      }
      // Kerf is added only on sides that actually cut inside the factory sheet.
      const ew = w + (w < s.usableWidthIn - 1e-4 ? kerf : 0);
      const eh = h + (h < s.usableLengthIn - 1e-4 ? kerf : 0);
      if (x + ew > s.usableWidthIn + 0.011 || y + eh > s.usableLengthIn + 0.011) {
        add('IMPOSSIBLE_KERF', 'Sheet piece plus blade kerf exceeds usable sheet', `Unit ${c.localLabel}: effective ${ew.toFixed(3)}×${eh.toFixed(3)} in (including kerf ${kerf}) at (${x}, ${y}) does not fit usable sheet ${s.usableWidthIn}×${s.usableLengthIn} in (${stockId}).`, base);
      }
      eff.push({ c, x, y, w: ew, h: eh });
    }
    for (let i = 0; i < eff.length; i++) for (let j = i + 1; j < eff.length; j++) {
      const a = eff[i], b = eff[j];
      if (a.x < b.x + b.w - 0.011 && a.x + a.w > b.x + 0.011 && a.y < b.y + b.h - 0.011 && a.y + a.h > b.y + 0.011) {
        add('SHEET_OVERLAP', 'Two sheet pieces (including kerf) overlap on the same stock copy', `On ${stockId}, ${a.c.localLabel} and ${b.c.localLabel} overlap after blade kerf is included.`, { stockId, unitId: b.c.unitId, partId: b.c.partId, label: b.c.localLabel, affected: `${a.c.localLabel} / ${b.c.localLabel} on ${stockId}` });
      }
    }
    // Area / yield cannot exceed the physical sheet.
    const usedArea = list.reduce((sum, c) => sum + (c.widthIn ?? 0) * (c.heightIn ?? 0), 0);
    const totalArea = s.usableWidthIn * s.usableLengthIn;
    if (usedArea > totalArea + 0.05) add('SHEET_AREA_OVER', 'Cut pieces exceed sheet area', `Stock ${stockId}: piece area ${usedArea.toFixed(2)} > sheet area ${totalArea.toFixed(2)} sq in.`, { stockId });
    const expectedYield = totalArea > 0 ? (usedArea / totalArea) * 100 : 0;
    if (!near(s.yieldPct, expectedYield, 0.15)) add('CONTRADICTORY_YIELD', 'Stated sheet yield contradicts placed piece area', `Stock ${stockId}: yield ${s.yieldPct.toFixed(2)}% ≠ independent ${expectedYield.toFixed(2)}%.`, { stockId });
  }

  // ----- Geometry / unit-to-solid links / section reconciliation -----
  journal('geometry.unit-solid-links');
  const geomById = new Map<string, ManifestGeometry>();
  for (const g of geometry) {
    if (geomById.has(g.solidId)) add('GEOMETRY_ID_DUPLICATE', 'Duplicate solid id in geometry', `Solid id ${g.solidId} occurs more than once.`, { affected: g.solidId });
    geomById.set(g.solidId, g);
  }
  journal('geometry.section-vs-solid');
  for (const [partId, list] of demandByPart) {
    const d0 = list[0];
    const expectedSolids = geometry.filter((g) => g.partIds.includes(partId)).map((g) => g.solidId).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const qty = list.length;
    const deterministic = expectedSolids.length === qty && qty > 0;
    const sortedUnits = [...list].sort((a, b) => a.qtyIndex - b.qtyIndex);
    if (deterministic) {
      sortedUnits.forEach((d, i) => {
        const expected = expectedSolids[i];
        if ((d.linkMethod === 'deterministic-order' || d.linkMethod === 'ambiguous') && d.expectedSolidId !== expected) {
          add('UNIT_LINK_SWAP', 'Cut unit points to the wrong sibling solid', `Unit ${d.labelCode}-${d.qtyIndex} points to solid "${d.expectedSolidId}" but deterministic order requires "${expected}" (identical-looking siblings must not be swapped).`, { unitId: d.unitId, partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` });
        }
        if (d.linkMethod !== 'deterministic-order') add('UNIT_LINK_METHOD', 'Unique unit-to-solid mapping not declared', `Unit ${d.unitId} can be mapped one-to-one (${qty} units = ${expectedSolids.length} solids) but manifest says "${d.linkMethod}".`, { unitId: d.unitId, partId, label: d.labelCode });
      });
    } else if (deterministic === false) {
      // Do not require a guessed mapping; but linked solid ids must exist if any were named.
      for (const d of sortedUnits) if (d.expectedSolidId && !geomById.has(d.expectedSolidId)) add('UNIT_LINK_MISSING_SOLID', 'Unit references a solid not present in geometry', `Unit ${d.unitId} references "${d.expectedSolidId}", missing from geometry.`, { unitId: d.unitId, partId, label: d.labelCode });
    }
    // Section vs geometry: when the mapping is deterministic, each linked solid's box extents must agree with the demanded stock section/dimensions.
    for (const d of sortedUnits) {
      const gid = d.expectedSolidId; if (!gid) continue;
      const g = geomById.get(gid); if (!g) { add('UNIT_LINK_MISSING_SOLID', 'Unit references a missing modelled solid', `Unit ${d.unitId} references solid "${gid}" which is absent from manifest geometry.`, { unitId: d.unitId, partId, label: d.labelCode }); continue; }
      if (!g.partIds.includes(partId)) add('UNIT_LINK_WRONG_PART', 'Linked solid belongs to a different part', `Unit ${d.unitId} (${d.labelCode}) links to solid ${gid}, whose partIds are [${g.partIds.join(', ')}].`, { unitId: d.unitId, partId, label: d.labelCode });
      if (g.shape !== 'box' || !g.axisAligned) continue; // triangles, cylinders and skewed solids are not section-checked by bounding box
      const ext = [...g.size].sort((a, b) => a - b);
      const req = d.stock.kind === 'linear'
        ? [d.stock.thickness ?? 0, d.stock.width, d.stock.length].sort((a, b) => a - b)
        : [d.stock.thickness ?? 0, Math.min(d.stock.width, d.stock.length), Math.max(d.stock.width, d.stock.length)].sort((a, b) => a - b);
      if (!ext.every((x, k) => near(x, req[k], 0.035))) {
        add('SECTION_GEOMETRY_MISMATCH', 'Demanded section/dimensions contradict the modelled solid', `Unit ${d.labelCode}-${d.qtyIndex} (${d.description}): demand stock ${d.stock.material} ${d.stock.kind === 'linear' ? `${d.stock.thickness}×${d.stock.width}` : d.stock.thickness + ' in'} × ${d.stock.length} in [${req.map((x) => x.toFixed(3)).join(' × ')}] but linked solid ${gid} extents are [${ext.map((x) => x.toFixed(3)).join(' × ')}] in.`, { unitId: d.unitId, partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` });
      }
    }
  }

  // ----- Hardware, steps, accessories, procurement reconciliation -----
  journal('hardware.unique-and-quantities');
  const hwByKey = new Map<string, (typeof hardware)[number]>();
  for (const h of hardware) {
    if (hwByKey.has(h.itemKey)) add('HARDWARE_DUPLICATE', 'Duplicate hardware key', `Hardware item "${h.itemKey}" occurs more than once.`, { affected: h.itemKey });
    hwByKey.set(h.itemKey, h);
    if (!(h.qtyNeeded > 0)) add('HARDWARE_QTY', 'Hardware demand has non-positive quantity', `Hardware "${h.itemKey}" has qtyNeeded ${h.qtyNeeded}.`, { affected: h.itemKey });
    if (h.packsToBuy > 0) {
      if (!(h.packQty >= 1)) add('HARDWARE_PACK', 'Invalid pack quantity', `Hardware "${h.itemKey}" has packQty ${h.packQty}.`, { affected: h.itemKey });
      const expPacks = Math.max(0, Math.ceil((h.buyQty - 1e-6) / Math.max(1, h.packQty)));
      if (h.packsToBuy !== expPacks) add('CONTRADICTORY_COUNT', 'Purchase pack count contradicts shortfall and pack size', `Hardware "${h.itemKey}": packsToBuy ${h.packsToBuy} ≠ ceil(${h.buyQty}/${h.packQty}) = ${expPacks}.`, { affected: h.itemKey });
      if (h.unitsBought !== h.packsToBuy * h.packQty) add('CONTRADICTORY_COUNT', 'Units bought contradict packs × pack size', `Hardware "${h.itemKey}": unitsBought ${h.unitsBought} ≠ ${h.packsToBuy} × ${h.packQty}.`, { affected: h.itemKey });
      if (h.unitPrice !== null && h.extended !== null && !near(h.extended, h.packsToBuy * h.unitPrice, 0.02)) add('CONTRADICTORY_COUNT', 'Extended price contradicts packs × unit price', `Hardware "${h.itemKey}": extended ${h.extended} ≠ ${h.packsToBuy} × ${h.unitPrice}.`, { affected: h.itemKey });
    } else if (h.buyQty > 1e-6) {
      add('CONTRADICTORY_COUNT', 'Hardware has a buy shortfall but zero packs', `Hardware "${h.itemKey}": buyQty ${h.buyQty} > 0 but packsToBuy is 0.`, { affected: h.itemKey });
    }
    const covered = h.qtyNeeded + 1e-6 >= h.stockUsed + (h.ownedApplied ?? 0) + h.buyQty;
    if (!covered) add('CONTRADICTORY_COUNT', 'Hardware supply accounting does not add up', `Hardware "${h.itemKey}": ${h.stockUsed} stock + ${h.ownedApplied ?? 0} owned + ${h.buyQty} buy < ${h.qtyNeeded} needed.`, { affected: h.itemKey });
  }
  journal('steps.hardware-and-dependencies');
  const stepIds = new Set(steps.map((s) => s.stepId));
  const referencedHardware = new Set<string>();
  for (const st of steps) {
    for (const dep of st.dependsOn) if (!stepIds.has(dep)) add('MISSING_DEPENDENCY', 'Step depends on a missing step', `Step "${st.title}" (${st.stepId}) depends on "${dep}", absent from the manifest.`, { stepId: st.stepId, affected: st.title });
    for (const hk of st.hardware) {
      referencedHardware.add(hk);
      if (!hwByKey.has(hk)) add('ORPHAN_HARDWARE', 'Install step references hardware missing from demand', `Step "${st.title}" requires hardware "${hk}" but no hardware demand/purchase line exists for it.`, { stepId: st.stepId, affected: `${st.title} → ${hk}`, fixHint: 'Add the hardware item and its purchase/stock quantity or correct the step reference.' });
    }
    for (const pid of st.partIds) if (!demandByPart.has(pid)) add('ORPHAN_STEP_PART', 'Install step references a part with no demanded units', `Step "${st.title}" lists part "${pid}" which has no units in the manifest.`, { stepId: st.stepId, partId: pid, affected: st.title });
    for (const uid of st.partUnitIds ?? []) if (!demandByUnit.has(uid)) add('ORPHAN_STEP_UNIT', 'Install step references a cut unit that does not exist', `Step "${st.title}" references unit "${uid}".`, { stepId: st.stepId, unitId: uid, affected: st.title });
  }
  for (const h of hardware) {
    if (!referencedHardware.has(h.itemKey)) add('ORPHAN_HARDWARE', 'Hardware demand is not referenced by any installation step', `Hardware "${h.itemKey}" (${h.name}) is demanded/purchased but no step uses it.`, { affected: h.itemKey });
  }
  journal('accessories.required-obligations');
  // Expected roof water-management accessories are derived independently from geometry/roles, not only from the accessories list.
  const hasRoof = geometry.some((g) => /roof|covering/.test(g.role) || /roof/i.test(g.name)) || steps.some((s) => /roof/i.test(s.title));
  const expectedAccessoryPatterns: Array<{ label: string; re: RegExp }> = hasRoof
    ? [{ label: 'roof drip edge', re: /drip[-_ ]?edge/i }, { label: 'roofing underlayment', re: /underlayment/i }]
    : [];
  for (const pat of expectedAccessoryPatterns) {
    const found = hardware.some((h) => pat.re.test(h.itemKey) && h.qtyNeeded > 0);
    if (!found) add('MISSING_WATERPROOFING_ACCESSORY', `Required ${pat.label} missing from manifest`, `The project has a roof, but no "${pat.label}" hardware demand/purchase line exists. This is an independent water-management obligation, not inferred from other files.`, { affected: `roof → ${pat.label}`, fixHint: 'Add the accessory item, e.g., drip edge and underlayment, and re-export the corrected revision.' });
  }
  for (const a of accessories) {
    if (!a.key) { add('ACCESSORY_MALFORMED', 'Accessory obligation has no key', 'An accessory record has an empty key.'); continue; }
    const h = hwByKey.get(a.key);
    if (!h) add('MISSING_WATERPROOFING_ACCESSORY', 'Listed accessory obligation has no hardware line', `Required accessory "${a.key}" (${a.reason}) appears in the accessory obligation list but not in hardware demand/purchases.`, { affected: a.key });
    else if (a.required && !(h.qtyNeeded > 0)) add('MISSING_WATERPROOFING_ACCESSORY', 'Required accessory has zero quantity', `Required accessory "${a.key}" has qtyNeeded ${h.qtyNeeded}.`, { affected: a.key });
  }
  // Explicit envelope obligations recorded on the project snapshot (if any) must also survive export.
  const envAccessories: Array<{ key: string; qty?: number; reason?: string }> = Array.isArray(project?.envelope?.requiredAccessories) ? project.envelope.requiredAccessories : [];
  for (const o of envAccessories) {
    const h = hwByKey.get(o.key);
    if (!h || h.qtyNeeded <= 0) add('MISSING_WATERPROOFING_ACCESSORY', 'Envelope-required accessory is missing from the packet', `project.envelope.requiredAccessories requires "${o.key}"${o.reason ? ` (${o.reason})` : ''} but the manifest has no positive hardware demand for it.`, { affected: o.key });
  }

  journal('procurement.shopping-csv-reconciliation');
  if (typeof shoppingCsv === 'string' && shoppingCsv.trim()) {
    const rows = parseCsv(shoppingCsv);
    const head = rows[0] ?? [];
    const col = (name: string) => head.indexOf(name);
    const iKey = col('item_key'), iReq = col('requested_key'), iPacks = col('packs_to_buy'), iShort = col('shortfall'), iQty = col('qty_needed'), iSourcing = col('sourcing');
    if (iKey < 0 || iPacks < 0 || iShort < 0) add('SHOPPING_MALFORMED', 'shopping.csv lacks required columns', 'shopping.csv must contain item_key, packs_to_buy and shortfall columns for independent reconciliation.');
    else {
      const data = rows.slice(1).filter((r) => (r[iKey] ?? '').trim() !== '');
      const purchaseRows = data.filter((r) => !/^stock|owned/i.test((r[iSourcing] ?? '').trim()) && Number(r[iPacks] ?? 0) > 0);
      const hwBuy = hardware.filter((h) => h.packsToBuy > 0);
      const stockBuy = stocks.filter((s) => s.source === 'purchase');
      // Material purchase lines in shopping.csv are keyed by purchaseKey (one row can buy several copies); hardware lines by itemKey.
      const expectedKeys = new Set<string>([...hwBuy.map((h) => h.itemKey), ...stockBuy.map((s) => s.purchaseKey ?? '')].filter(Boolean));
      const csvKeys = new Set(purchaseRows.flatMap((r) => [r[iKey] ?? '', iReq >= 0 ? r[iReq] ?? '' : '']).filter(Boolean));
      for (const k of expectedKeys) if (!csvKeys.has(k)) add('SHOPPING_LINE_MISSING', 'Purchased line missing from shopping.csv', `Manifest needs purchases for "${k}" but shopping.csv has no purchased row for it.`, { affected: k });
      for (const k of csvKeys) if (!expectedKeys.has(k)) add('CONTRADICTORY_COUNT', 'shopping.csv contains a purchased line absent from the manifest', `shopping.csv purchases "${k}" but the manifest has neither a hardware line nor a purchased stock copy for it.`, { affected: k });
      for (const h of hwBuy) {
        const row = purchaseRows.find((r) => (r[iKey] ?? '') === h.itemKey || (iReq >= 0 && (r[iReq] ?? '') === h.itemKey));
        if (!row) continue; // already reported missing
        const csvPacks = Number(row[iPacks]);
        if (csvPacks !== h.packsToBuy) add('CONTRADICTORY_COUNT', 'shopping.csv pack count contradicts manifest', `Hardware "${h.itemKey}": shopping.csv packs_to_buy ${csvPacks} ≠ manifest ${h.packsToBuy}.`, { affected: h.itemKey });
        const csvShort = Number(row[iShort]);
        if (Number.isFinite(csvShort) && !near(csvShort, h.buyQty, 0.011)) add('CONTRADICTORY_COUNT', 'shopping.csv shortfall contradicts manifest buy quantity', `Hardware "${h.itemKey}": shopping.csv shortfall ${csvShort} ≠ manifest buyQty ${h.buyQty}.`, { affected: h.itemKey });
        if (iQty >= 0 && Number.isFinite(Number(row[iQty])) && !near(Number(row[iQty]), h.qtyNeeded, 0.011)) add('CONTRADICTORY_COUNT', 'shopping.csv quantity needed contradicts manifest', `Hardware "${h.itemKey}": shopping.csv qty_needed ${row[iQty]} ≠ manifest ${h.qtyNeeded}.`, { affected: h.itemKey });
      }
      const stockBuyByKey = new Map<string, number>();
      for (const s of stockBuy) stockBuyByKey.set(s.purchaseKey ?? '', (stockBuyByKey.get(s.purchaseKey ?? '') ?? 0) + 1);
      for (const [pk, copies] of stockBuyByKey) {
        if (!pk) continue;
        const row = purchaseRows.find((r) => (r[iKey] ?? '') === pk || (iReq >= 0 && (r[iReq] ?? '') === pk));
        if (!row) continue;
        const rowQty = Number(row[iQty]);
        if (iQty >= 0 && Number.isFinite(rowQty) && !near(rowQty, copies, 0.011)) add('CONTRADICTORY_COUNT', 'shopping.csv material quantity contradicts physical stock copies', `Purchased material "${pk}": shopping.csv qty_needed ${rowQty} ≠ ${copies} physical stock cop${copies === 1 ? 'y' : 'ies'} in manifest.`, { affected: pk });
      }
    }
  } else {
    add('SHOPPING_MISSING', 'shopping.csv not available for reconciliation', 'The packet has no shopping.csv text; procurement cannot be compared independently.', {}, 'warning');
  }

  // ----- Cross-reference totals by part -----
  const byPartMap = new Map<string, { partId: string; labelCode: string; units: number; cuts: number; stockIds: Set<string> }>();
  for (const [partId, list] of demandByPart) byPartMap.set(partId, { partId, labelCode: list[0]?.labelCode ?? '?', units: list.length, cuts: 0, stockIds: new Set() });
  for (const c of cuts) {
    const e = byPartMap.get(c.partId) ?? { partId: c.partId, labelCode: c.labelCode, units: 0, cuts: 0, stockIds: new Set<string>() };
    e.cuts += 1; e.stockIds.add(c.stockId); byPartMap.set(c.partId, e);
  }

  return finish();

  function finish(): FabricationAuditResult {
    const errors = issues.filter((i) => i.severity === 'error').length;
    const warnings = issues.filter((i) => i.severity === 'warning').length;
    return {
      ok: errors === 0,
      auditVersion: AUDIT_VERSION,
      auditedAt: new Date().toISOString(),
      packet: { manifestFormat: String(m?.format ?? 'missing'), projectId: m?.project?.id, projectName: m?.project?.name, revisionNumber: m?.project?.revisionNumber, fingerprint: m?.revisionFingerprint },
      counts: { errors, warnings, stocks: stocks.length, demands: demands.length, cuts: cuts.length, hardware: hardware.length, steps: steps.length, accessories: accessories.length },
      totals: {
        inventoryCopies: stocks.filter((s) => s.source === 'inventory').length,
        purchaseCopies: stocks.filter((s) => s.source === 'purchase').length,
        purchasedPacks: hardware.reduce((sum, h) => sum + (h.packsToBuy || 0), 0),
        byPart: Array.from(byPartMap.values()).map((e) => ({ partId: e.partId, labelCode: e.labelCode, units: e.units, cuts: e.cuts, stockIds: Array.from(e.stockIds) })).sort((a, b) => a.labelCode.localeCompare(b.labelCode)),
      },
      issues,
      checked,
      limits: [
        'Geometry-based fabrication audit; not a sealed engineering check and not a substitute for local code/product instructions.',
        'Sheet/board cut order is checked for fit, overlap, kerf and trim; physical saw support, guillotine sequence, clamp access and operator skill are not simulated here.',
        'Hardware schedules are limited to the manifest item quantities; fastener adequacy, uplift and connection design remain separate scope-limited checks.',
        'The auditor never repairs the frozen record; create a corrected revision and re-export.',
      ],
    };
  }
}

export function auditReportText(r: FabricationAuditResult): string {
  const lines: string[] = [];
  lines.push(`BuildWorks independent fabrication audit — ${r.ok ? 'PASS' : 'FAIL'}`);
  lines.push(`Packet: ${r.packet.projectName ?? '?'} rev ${r.packet.revisionNumber ?? '?'} · fingerprint ${r.packet.fingerprint ?? '?'} · audit v${r.auditVersion}`);
  lines.push(`Counts: ${r.counts.demands} demand units · ${r.counts.cuts} cuts · ${r.counts.stocks} physical stock copies (${r.totals.inventoryCopies} shop stock, ${r.totals.purchaseCopies} purchased) · ${r.counts.hardware} hardware lines · ${r.totals.purchasedPacks} purchased packs · ${r.counts.errors} errors, ${r.counts.warnings} warnings`);
  lines.push(`Checks exercised: ${r.checked.join(', ')}`);
  if (r.issues.length) {
    lines.push('');
    lines.push('Issues by affected part/piece:');
    for (const i of r.issues) lines.push(`  [${i.severity.toUpperCase()}] ${i.code} — ${i.title}: ${i.message}${i.affected ? ` (affected: ${i.affected})` : ''}${i.fixHint ? ` → ${i.fixHint}` : ''}`);
  }
  lines.push('');
  lines.push('Limits:');
  for (const l of r.limits) lines.push(`  - ${l}`);
  return lines.join('\n') + '\n';
}
