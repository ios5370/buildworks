import { auditInstalledRearWindows } from './windowAudit';
import { auditComposedAssemblyRecords } from './composedAudit';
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
import * as pcNS from 'polygon-clipping';
const pc: any = ((pcNS as any).default ?? pcNS);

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


function fingerprintRawText(text: string): string {
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

interface AABB { min: [number, number, number]; max: [number, number, number] }

/** Independent world AABB for a manifest geometry solid (Three YXZ Euler order: Ry * Rx * Rz). */
function solidAABB(g: any): AABB {
  const hx = num(g?.size?.[0], 0) / 2, hy = num(g?.size?.[1], 0) / 2, hz = num(g?.size?.[2], 0) / 2;
  const c = g?.center ?? [0, 0, 0];
  const rx = num(g?.rotX, 0) * Math.PI / 180, ry = num(g?.rotY, 0) * Math.PI / 180, rz = num(g?.rotZ, 0) * Math.PI / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Ry * Rx * Rz
  const R = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx],
  ];
  const ex = Math.abs(R[0][0]) * hx + Math.abs(R[0][1]) * hy + Math.abs(R[0][2]) * hz;
  const ey = Math.abs(R[1][0]) * hx + Math.abs(R[1][1]) * hy + Math.abs(R[1][2]) * hz;
  const ez = Math.abs(R[2][0]) * hx + Math.abs(R[2][1]) * hy + Math.abs(R[2][2]) * hz;
  return { min: [num(c[0]) - ex, num(c[1]) - ey, num(c[2]) - ez], max: [num(c[0]) + ex, num(c[1]) + ey, num(c[2]) + ez] };
}
function boxesTouch(a: AABB, b: AABB, tol: number): boolean {
  for (let k = 0; k < 3; k++) if (a.min[k] > b.max[k] + tol || b.min[k] > a.max[k] + tol) return false;
  return true;
}
function boxGap(a: AABB, b: AABB): number {
  let g = 0; for (let k = 0; k < 3; k++) g = Math.max(g, a.min[k] - b.max[k], b.min[k] - a.max[k]); return Math.max(0, g);
}

/** Independently derive required whole-system obligations from the frozen project design/use, not from manifest counts. */
function deriveProjectObligations(project: any, demands: ManifestDemandUnit[], geometry: any[], steps: any[]): Array<{ id: string; label: string; reason: string; ok: boolean; detail: string }> {
  const out: Array<{ id: string; label: string; reason: string; ok: boolean; detail: string }> = [];
  const nodes = Array.isArray(project?.design?.nodes) ? project.design.nodes : [];
  const shed = nodes.find((n: any) => n?.type === 'shed.gable');
  const desc = (re: RegExp) => demands.filter((d) => re.test(d.description)).reduce((s, d) => s + Math.max(1, d.qty), 0);
  const geos = (re: RegExp) => geometry.filter((g) => re.test(String(g.name ?? '')));
  if (shed) {
    const p = shed.params ?? {};
    const floorSystem = String(p.floorSystem ?? 'framed');
    if (floorSystem === 'framed') {
      const skidD = desc(/4x4 floor skids|floor skids/i); const skidG = geos(/skid/i).length;
      out.push({ id: 'shed.floor-skids', label: 'Framed floor skid supports', reason: 'Shed floorSystem is framed: skid supports are an independent structural obligation.', ok: skidD >= 1 && skidG >= 1, detail: `${skidD} skid unit(s), ${skidG} skid solid(s)` });
      const joistD = desc(/floor joists/i); const joistG = geos(/joist/i).length;
      out.push({ id: 'shed.floor-joists', label: 'Floor joists spanning skids', reason: 'Framed shed floor requires joists; omitting them from every file cannot be hidden by file agreement.', ok: joistD >= 1 && joistG >= 1, detail: `${joistD} joist unit(s), ${joistG} joist solid(s)` });
    }
    const wallD = desc(/wall studs|full-height wall studs|bottom plate|top plate|door header/i); const wallG = geometry.filter((g) => ['stud', 'plate'].includes(String(g.role))).length;
    out.push({ id: 'shed.wall-framing', label: 'Wall framing (studs/plates/header)', reason: 'Enclosed shed requires wall framing.', ok: wallD >= 1 && wallG >= 1, detail: `${wallD} framing unit(s), ${wallG} framing solid(s)` });
    const sheathD = desc(/sheathing/i); const sheathG = geometry.filter((g) => ['sheathing', 'gable', 'roof'].includes(String(g.role)) && !/covering/i.test(String(g.name))).length;
    out.push({ id: 'shed.sheathing', label: 'Wall/gable/roof sheathing', reason: 'Shed enclosure requires sheathing panels.', ok: sheathD >= 1 && sheathG >= 1, detail: `${sheathD} sheathing unit(s), ${sheathG} sheathing solid(s)` });
    const rafD = desc(/rafters/i); const rafG = geometry.filter((g) => String(g.role) === 'rafter').length;
    out.push({ id: 'shed.roof-framing', label: 'Roof rafters and ridge', reason: 'Gable roof requires roof framing.', ok: rafD >= 1 && rafG >= 1, detail: `${rafD} rafter unit(s), ${rafG} rafter solid(s)` });
  }
  // Envelope layers that carry a purchased material must survive into the packet even if removed from all list rows by tampering.
  const env = project?.envelope;
  if (env && Array.isArray(env.layers)) {
    for (const l of env.layers) {
      if (!l || l.present === false || !l.purchaseKey) continue;
      out.push({ id: `envelope.layer.${l.id}`, label: `Envelope layer material: ${l.name ?? l.id}`, reason: 'Configured present envelope layer has a purchased material requirement.', ok: true, detail: l.purchaseKey });
    }
  }
  void steps;
  return out;
}

export function auditFabricationPacket(input: AuditPacketInput): FabricationAuditResult {
  const { manifest: m, projectJson, shoppingCsv } = input;
  const issues: AuditIssue[] = [];
  const checked: string[] = [];
  const add = (code: string, title: string, message: string, x: Partial<AuditIssue> = {}, severity: AuditIssue['severity'] = 'error') => {
    issues.push({ code, severity, title, message, ...x });
  };
  const journal = (name: string) => checked.push(name);
  const checkStockCutOrder = (stockId: string, kind: 'sheet' | 'linear', list: ManifestCut[]) => {
    const seen = new Set<number>();
    for (const c of list) {
      const ord = Number(c.cutOrder);
      const base = { stockId, unitId: c.unitId, partId: c.partId, label: c.localLabel, affected: `${c.localLabel} on ${stockId}` };
      if (!Number.isFinite(ord) || ord < 1 || Math.floor(ord) !== ord) { add('CUT_ORDER_INVALID', 'Cut order must be a positive integer', `Stock ${stockId} (${kind}) has cut ${c.localLabel} with invalid order ${String(c.cutOrder)}.`, base); continue; }
      if (seen.has(ord)) add('CUT_ORDER_DUPLICATE', 'Duplicate cut order on one stock copy', `Stock ${stockId} (${kind}) has two cuts numbered ${ord} (second: ${c.localLabel}).`, base);
      seen.add(ord);
    }
    const sorted = list.map((c) => Number(c.cutOrder)).filter((x) => Number.isFinite(x) && x >= 1).sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) if (sorted[i] !== i + 1) { add('CUT_ORDER_GAP', 'Cut order is not contiguous from 1', `Stock ${stockId} (${kind}) has cut orders [${sorted.join(', ')}]; sequential order must be 1..${sorted.length}.`, { stockId, affected: `Stock ${stockId}` }); break; }
  };

  const stocks = Array.isArray(m?.stocks) ? m.stocks : [];
  const demands = Array.isArray(m?.demands) ? m.demands : [];
  const cuts = Array.isArray(m?.cuts) ? m.cuts : [];
  const geometry = Array.isArray(m?.geometry) ? m.geometry : [];
  const hardware = Array.isArray(m?.hardware) ? m.hardware : [];
  const steps = Array.isArray(m?.steps) ? m.steps : [];
  const accessories = Array.isArray(m?.accessories) ? m.accessories : [];
  const byPartMap = new Map<string, { partId: string; labelCode: string; units: number; cuts: number; stockIds: Set<string> }>();

  // ----- Packet identity / fingerprint -----
  journal('packet.format-version');
  if (!m || m.format !== 'buildworks-fabrication-manifest') {
    add('PACKET_FORMAT', 'Unsupported or malformed manifest', `Expected buildworks-fabrication-manifest (legacy v1 or native v2); got ${m?.format} v${m?.version}.`);
    return finish();
  }
  if (m.version !== 1 && m.version !== 2) {
    add('PACKET_VERSION_UNSUPPORTED', 'Unsupported manifest schema version', `This auditor supports legacy manifest v1 and native v2; packet claims v${String((m as any).version)}. No blanket PASS/FAIL is inferred for an unknown schema.`);
    return finish();
  }
  const nativeV2 = m.version === 2;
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

  // ----- Native v2: stale combination binding (shopping.csv text hash) -----
  if (nativeV2) {
    journal('files.shopping-csv-fingerprint');
    if (!m.shoppingCsvFingerprint) add('STALE_FILE_BINDING', 'Native v2 manifest lacks shopping.csv fingerprint', 'The manifest cannot bind shopping.csv to the frozen revision; re-export the packet.');
    else if (typeof shoppingCsv === 'string' && shoppingCsv.trim()) {
      const h = fingerprintRawText(shoppingCsv.replace(/^\uFEFF/, ''));
      if (h !== m.shoppingCsvFingerprint) add('STALE_SHOPPING_FILE', 'shopping.csv does not match the frozen manifest revision', `shopping.csv fingerprint ${h} ≠ manifest ${m.shoppingCsvFingerprint}; files come from different exports/revisions.`);
    }
  }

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
  journal('stocks.capacity-and-identity');
  const stockById = new Map<string, ManifestStock>();
  const canonicalStockIds = new Map<string, string>();
  for (const s of stocks) {
    const initialQty = Number((s as any).initialQty), usedQty = Number((s as any).usedQty);
    if (!Number.isFinite(initialQty) || initialQty < 1) add('STOCK_CAPACITY', 'Used stock copy has insufficient physical capacity', `Stock ${s.stockId} reports initialQty ${String((s as any).initialQty)}; a copy carrying cuts must have at least 1 available.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
    if (!Number.isFinite(usedQty) || usedQty < 0 || (Number.isFinite(initialQty) && usedQty > initialQty + EPS)) add('STOCK_USAGE_RANGE', 'Stock used quantity outside physical capacity', `Stock ${s.stockId}: usedQty ${String((s as any).usedQty)} vs initialQty ${String((s as any).initialQty)}.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
    // Canonical physical identity: two IDs may not name the same inventory/purchase copy (copyIndex within a parent lot).
    const copy = (s as any).copyIndex;
    const parent = s.source === 'inventory' ? ((s as any).parentStockId ?? (s as any).inventoryId ?? s.lot ?? s.name ?? '') : ((s as any).purchaseKey ?? s.lot ?? `${s.material}|${s.nominal ?? s.thicknessIn}|${s.lengthIn}|${s.widthIn}`);
    const normParent = lc(parent);
    if (normParent && copy !== undefined && copy !== null) {
      const canon = `${s.source}|${normParent}|${String(copy)}`;
      const prev = canonicalStockIds.get(canon);
      if (prev && prev !== s.stockId) add('DUPLICATE_PHYSICAL_COPY', 'Two stock IDs claim the same physical copy', `Stocks ${prev} and ${s.stockId} both claim ${s.source} lot "${String(parent)}" copy index ${String(copy)}; one physical board/sheet cannot be counted twice under different IDs.`, { stockId: s.stockId, affected: `${prev} / ${s.stockId}` });
      else canonicalStockIds.set(canon, s.stockId);
    }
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
      if(c.rotated && (d.canRotate===false||['length','width'].includes(lc(d.stock.strengthAxis))))add('CUT_ROTATION_FORBIDDEN','Sheet cut rotation violates the frozen grain/axis restriction',`Unit ${c.localLabel}: rotation by 90 degrees is forbidden by its explicit demand orientation; equal dimensions are not permission to swap grain direction.`,base);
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
    checkStockCutOrder(stockId, 'linear', list);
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
    checkStockCutOrder(stockId, 'sheet', list);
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

  // ----- Physical sheet cutting order (guillotine) derived separately from allocator cutOrder -----
  const sheetPlans = Array.isArray((m as any).sheetCutPlans) ? (m as any).sheetCutPlans as Array<{ stockId: string; binId?: string; plan: any }> : [];
  if (sheetPlans.length > 0) {
    journal('cuts.guillotine-sequence');
    const planByStock = new Map<string, any>();
    for (const sp of sheetPlans) {
      const s = stockById.get(sp.stockId);
      const plan = sp.plan;
      const base = { stockId: sp.stockId, affected: `Sheet cutting order on ${sp.stockId}` };
      if (!s || s.kind !== 'sheet') { add('CUT_SEQUENCE_UNKNOWN_STOCK', 'Sheet cut plan names a stock that is not a sheet in this packet', `sheetCutPlans entry refers to "${sp.stockId}", which is not a sheet stock in the manifest.`, base); continue; }
      if (planByStock.has(sp.stockId)) add('CUT_SEQUENCE_DUPLICATE', 'More than one sheet cut plan for one stock copy', `Stock ${sp.stockId} has multiple sheetCutPlans entries.`, base);
      planByStock.set(sp.stockId, sp);
      const list = cutsByStock.get(sp.stockId) ?? [];
      if (!plan || typeof plan !== 'object') { add('CUT_SEQUENCE_MISMATCH', 'Sheet cut plan is missing', `Stock ${sp.stockId}: sheetCutPlans entry has no plan object.`, base); continue; }
      if (!near(Number(plan.stockWidthIn), s.widthIn, 0.02) || !near(Number(plan.stockLengthIn), s.lengthIn, 0.02)) add('CUT_SEQUENCE_MISMATCH', 'Sheet cut plan dimensions disagree with stock dimensions', `Stock ${sp.stockId}: plan ${plan.stockWidthIn}x${plan.stockLengthIn} in ? stock ${s.widthIn}x${s.lengthIn} in.`, base);
      if (!near(Number(plan.kerfIn), m.preferences.kerfIn, 0.002)) add('CUT_SEQUENCE_MISMATCH', 'Sheet cut plan kerf disagrees with project kerf', `Stock ${sp.stockId}: plan kerf ${plan.kerfIn} in ? project kerf ${m.preferences.kerfIn} in.`, base);
      if (!plan.feasible) {
        // Known physical limitation, not a document contradiction: the packet is still internally consistent
        // but this arrangement cannot be produced by full straight cuts as placed.
        add('CUT_SEQUENCE_NOT_GUILLOTINE', 'Sheet placement is not producible by full straight cuts', `Stock ${sp.stockId}: ${String(plan.reason ?? 'layout is interlocked').slice(0, 220)} Re-arrange these pieces on the sheet or split across sheets before cutting; allocator cutOrder is not a saw sequence.`, base, 'warning');
        continue;
      }
      const cutsArr = Array.isArray(plan.cuts) ? plan.cuts : [];
      let planOk = true;
      const seenIds = new Set<string>();
      if (cutsArr.length === 0 && list.length > 0) {
        const only = list[0];
        const fillsSheet = list.length === 1 && ((near(only.widthIn ?? 0, s.widthIn, 0.02) && near(only.heightIn ?? 0, s.lengthIn, 0.02)) || (near(only.widthIn ?? 0, s.lengthIn, 0.02) && near(only.heightIn ?? 0, s.widthIn, 0.02))) && near(only.xIn ?? 0, 0, 0.01) && near(only.yIn ?? 0, 0, 0.01);
        if (fillsSheet) seenIds.add(only.unitId);
        else { add('CUT_SEQUENCE_INVALID', 'Feasible sheet cut plan has no cuts', `Stock ${sp.stockId}: plan is marked feasible but lists no cuts for ${list.length} piece(s), and the layout is not a single full-sheet piece.`, base); planOk = false; }
      }
      for (let i = 0; i < cutsArr.length; i++) {
        const st = cutsArr[i];
        const ids = [...(Array.isArray(st.pieceIdsA) ? st.pieceIdsA : []), ...(Array.isArray(st.pieceIdsB) ? st.pieceIdsB : [])];
        if (st.order !== i + 1) { add('CUT_SEQUENCE_INVALID', 'Sheet cut step order is not sequential', `Stock ${sp.stockId}: step ${i + 1} reports order ${String(st.order)}.`, base); planOk = false; }
        if (!['vertical', 'horizontal'].includes(st.axis) || !['split', 'trim'].includes(st.kind)) { add('CUT_SEQUENCE_INVALID', 'Sheet cut step has an unknown axis/kind', `Stock ${sp.stockId}: step ${st.order} axis=${String(st.axis)} kind=${String(st.kind)}.`, base); planOk = false; }
        const limit = st.axis === 'vertical' ? s.widthIn : s.lengthIn;
        if (!Number.isFinite(st.cutStartIn) || st.cutStartIn < -0.02 || st.cutStartIn + m.preferences.kerfIn > limit + 0.02) { add('CUT_SEQUENCE_INVALID', 'Sheet cut kerf band lies outside the stock', `Stock ${sp.stockId}: step ${st.order} cut at ${String(st.cutStartIn)} in with kerf ${m.preferences.kerfIn} in exceeds ${limit} in.`, base); planOk = false; }
        for (const id of ids) { if (!cutsByStock.get(sp.stockId)?.some((c) => c.unitId === id)) { add('CUT_SEQUENCE_INVALID', 'Sheet cut step references a unit not cut from this stock', `Stock ${sp.stockId}: step ${st.order} references ${id}, which is not a cut on this stock.`, base); planOk = false; } seenIds.add(id); }
      }
      for (const c of list) if (!seenIds.has(c.unitId)) { add('CUT_SEQUENCE_INVALID', 'A cut unit on this sheet is missing from the guillotine sequence', `Stock ${sp.stockId}: unit ${c.localLabel} (${c.unitId}) is never produced by the sheet cut plan.`, { ...base, unitId: c.unitId, partId: c.partId, label: c.localLabel }); planOk = false; }
      if (planOk) {
        const placements = list.map((c) => ({ itemId: c.unitId, x: c.xIn ?? 0, y: c.yIn ?? 0, w: c.widthIn ?? 0, h: c.heightIn ?? 0 }));
        const replayErrors = replaySheetGuillotineLocal({ widthIn: s.widthIn, lengthIn: s.lengthIn }, placements, { ...plan, kerfIn: m.preferences.kerfIn });
        if (replayErrors.length) add('CUT_SEQUENCE_INVALID', 'Sheet cut plan does not replay against the actual placements', `Stock ${sp.stockId}: ${replayErrors[0]}`, base);
      }
    }
    for (const [stockId, list] of cutsByStock) {
      const s = stockById.get(stockId);
      if (s?.kind === 'sheet' && list.length > 0 && !planByStock.has(stockId)) add('CUT_SEQUENCE_MISSING', 'Sheet stock has cuts but no physical cutting plan', `Stock ${stockId} carries ${list.length} piece(s) but has no sheetCutPlans entry (guillotine order is not established).`, { stockId, affected: `Sheet cutting order on ${stockId}` });
    }
  }

  // ----- Physical stock usage accounting (one board/sheet counted once regardless of cut count) -----
  journal('stocks.usage-accounting');
  for (const s of stocks) {
    const list = cutsByStock.get(s.stockId) ?? [];
    const usedQty = Number((s as any).usedQty), initialQty = Number((s as any).initialQty);
    if (list.length > 0) {
      if (!Number.isFinite(initialQty) || initialQty < 1) add('STOCK_CAPACITY', 'Sheet/board carrying cuts has no available physical copy', `Stock ${s.stockId} carries ${list.length} cut(s) but initialQty is ${String((s as any).initialQty)}.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
      if (!Number.isFinite(usedQty) || usedQty < 1) add('STOCK_USAGE_CONTRADICTION', 'Stock carrying cuts reports zero/negative usage', `Stock ${s.stockId} carries ${list.length} cut(s) but usedQty is ${String((s as any).usedQty)}; one physical copy must be counted as used.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
    } else if (Number.isFinite(usedQty) && usedQty > 0) {
      add('STOCK_USAGE_CONTRADICTION', 'Stock with no cuts reports consumption', `Stock ${s.stockId} has no cuts but reports usedQty ${String((s as any).usedQty)}.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
    }
    if (Number.isFinite(usedQty) && Number.isFinite(initialQty) && usedQty > initialQty + EPS) add('STOCK_USAGE_RANGE', 'Stock consumption exceeds physical capacity', `Stock ${s.stockId}: usedQty ${usedQty} > initialQty ${initialQty}.`, { stockId: s.stockId, affected: `Stock ${s.stockId}` });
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
      if (g.shape !== 'box') continue; // size is the local box section/length, including rotated boxes; not a world AABB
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
  journal('steps.installation-graph');
  journal('steps.unit-installation');
  const stepIds = new Set(steps.map((s) => s.stepId));
  const referencedHardware = new Set<string>();
  const coveredUnits = new Set<string>();
  for (const st of steps) {
    for (const dep of st.dependsOn) if (!stepIds.has(dep)) add('MISSING_DEPENDENCY', 'Step depends on a missing step', `Step "${st.title}" (${st.stepId}) depends on "${dep}", absent from the manifest.`, { stepId: st.stepId, affected: st.title });
    for (const hk of st.hardware) {
      referencedHardware.add(hk);
      if (!hwByKey.has(hk)) add('ORPHAN_HARDWARE', 'Install step references hardware missing from demand', `Step "${st.title}" requires hardware "${hk}" but no hardware demand/purchase line exists for it.`, { stepId: st.stepId, affected: `${st.title} -> ${hk}`, fixHint: 'Add the hardware item and its purchase/stock quantity or correct the step reference.' });
    }
    for (const pid of st.partIds) if (!demandByPart.has(pid)) add('ORPHAN_STEP_PART', 'Install step references a part with no demanded units', `Step "${st.title}" lists part "${pid}" which has no units in the manifest.`, { stepId: st.stepId, partId: pid, affected: st.title });
    const declared = st.partUnitIds ?? [];
    for (const uid of declared) {
      coveredUnits.add(uid);
      if (!demandByUnit.has(uid)) add('ORPHAN_STEP_UNIT', 'Install step references a cut unit that does not exist', `Step "${st.title}" references unit "${uid}".`, { stepId: st.stepId, unitId: uid, affected: st.title });
    }
    // Step unit list must reconcile with the parts the step claims to install.
    const expectedUnits = st.partIds.flatMap((pid) => (demandByPart.get(pid) ?? []).map((d) => d.unitId));
    if (st.partIds.length > 0 && expectedUnits.length > 0) {
      const declaredSet = new Set(declared);
      const missing = expectedUnits.filter((u) => !declaredSet.has(u));
      const extra = declared.filter((u) => !expectedUnits.includes(u));
      if (missing.length) add('MISSING_INSTALLATION_UNITS', 'Install step omits cut units for its own parts', `Step "${st.title}" (${st.stepId}) lists ${expectedUnits.length} demanded unit(s) across its partIds but omits ${missing.length}: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` (+${missing.length - 6} more)` : ''}.`, { stepId: st.stepId, affected: st.title, fixHint: 'Re-export the packet so the step unit list matches its parts; do not drop installation obligations.' });
      if (extra.length) add('INSTALLATION_UNIT_MISMATCH', 'Install step declares units outside its own parts', `Step "${st.title}" declares units not belonging to its partIds: ${extra.slice(0, 6).join(', ')}.`, { stepId: st.stepId, affected: st.title });
    } else if (declared.length > 0 && expectedUnits.length === 0) {
      add('INSTALLATION_UNIT_MISMATCH', 'Install step declares units but no demanded parts', `Step "${st.title}" declares ${declared.length} unit(s) while listing no demanded parts.`, { stepId: st.stepId, affected: st.title });
    }
  }
  // Dependency cycles (self, two-node, longer) make the installation graph unbuildable.
  const depMap = new Map<string, string[]>(steps.map((st) => [st.stepId, (st.dependsOn ?? []).filter((d) => stepIds.has(d))]));
  const visitState = new Map<string, number>();
  const reportedCycles = new Set<string>();
  const stack: string[] = [];
  const visit = (id: string) => {
    visitState.set(id, 1); stack.push(id);
    for (const dep of depMap.get(id) ?? []) {
      const stt = visitState.get(dep) ?? 0;
      if (stt === 0) visit(dep);
      else if (stt === 1) {
        const idx = stack.indexOf(dep); const cyc = [...stack.slice(idx), dep];
        const key = [...cyc].sort().join('|');
        if (!reportedCycles.has(key)) { reportedCycles.add(key); add('CYCLIC_DEPENDENCY', 'Installation dependency cycle makes sequence impossible', `Installation steps form a cycle: ${cyc.map((sid) => steps.find((x) => x.stepId === sid)?.title ?? sid).join(' -> ')}. No step in this cycle has a valid prerequisite order.`, { stepId: dep, affected: cyc.join(' -> '), fixHint: 'Break the dependency loop or remove the self-dependency; installation order must be a DAG.' }); }
      }
    }
    stack.pop(); visitState.set(id, 2);
  };
  for (const st of steps) if ((visitState.get(st.stepId) ?? 0) === 0) visit(st.stepId);
  // Every demanded unit must be assigned to at least one installation step.
  const partsInAnyStep = new Set(steps.flatMap((st) => st.partIds));
  for (const d of demands) {
    if (coveredUnits.has(d.unitId)) continue;
    if (partsInAnyStep.has(d.partId)) add('MISSING_INSTALLATION_UNITS', 'Demanded cut unit is not assigned to any installation step', `Unit ${d.unitId} (${d.labelCode} ${d.description}) belongs to a part listed in installation steps but appears in no step partUnitIds list.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` });
    else add('UNASSIGNED_INSTALLATION_UNIT', 'Demanded cut unit has no installation step', `Unit ${d.unitId} (${d.labelCode} ${d.description}) is demanded but no installation step claims its part.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` });
  }
  // Independent project-derived obligations (whole assemblies, not agreement between files).
  journal('obligations.project-derived');
  const obligations = deriveProjectObligations(project, demands, geometry, steps);
  for (const ob of obligations) {
    let ok = ob.ok;
    if (ob.id.startsWith('envelope.layer.') && ob.detail) ok = !!hwByKey.get(ob.detail) && (hwByKey.get(ob.detail)!.qtyNeeded > 0);
    if (!ok) add('MISSING_REQUIRED_OBLIGATION', `Required system obligation missing: ${ob.label}`, `${ob.reason} Independent check found: ${ob.detail}. Dropping a required component from every export file does not make the assembly complete.`, { affected: ob.id, fixHint: 'Restore the missing component/layer/material or re-export a corrected revision.' });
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

  // ----- Spatial fit / assembly connectivity (works for legacy v1 and native v2) -----
  journal('spatial.room-bounds');
  journal('spatial.assembly-connectivity');
  const space = project?.space;
  const solidBoxes = new Map<string, AABB>();
  for (const g of geometry) if (g && g.solidId) solidBoxes.set(g.solidId, solidAABB(g));
  const nonVisual = geometry.filter((g) => g && !g.visualOnly && solidBoxes.has(g.solidId));
  if (space && num(space.width, 0) > 0 && num(space.depth, 0) > 0 && num(space.height, 0) > 0) {
    const sw = num(space.width), sd = num(space.depth), sh = num(space.height), tol = 0.75;
    for (const g of nonVisual) {
      const b = solidBoxes.get(g.solidId)!;
      const outside = b.min[0] < -tol || b.min[1] < -tol || b.min[2] < -tol || b.max[0] > sw + tol || b.max[1] > sh + tol || b.max[2] > sd + tol;
      if (outside) add('SOLID_OUTSIDE_SPACE', 'Modelled member lies outside the defined room/space', `Solid "${g.name ?? g.solidId}" spans [${b.min.map((v) => v.toFixed(1)).join(', ')}]..[${b.max.map((v) => v.toFixed(1)).join(', ')}] in, outside the ${sw} × ${sh} × ${sd} in space; it is spatially disconnected from the build.`, { affected: `${g.name ?? g.solidId} (${g.solidId})`, fixHint: 'Restore the member to its designed position or define a larger space; a translated member is not a supported design.' });
    }
  }
  // Connected contact graph (AABB gap tolerance 1.0 in). An isolated physical member with no contact path to any other non-visual solid is spatially unsupported.
  {
    const tol = 1.0;
    const n = nonVisual.length;
    const adj: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (boxesTouch(solidBoxes.get(nonVisual[i].solidId)!, solidBoxes.get(nonVisual[j].solidId)!, tol)) { adj[i].push(j); adj[j].push(i); }
    const seenC = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      if (seenC[i]) continue;
      const comp: number[] = []; const q = [i]; seenC[i] = true;
      while (q.length) { const cur = q.pop()!; comp.push(cur); for (const nb of adj[cur]) if (!seenC[nb]) { seenC[nb] = true; q.push(nb); } }
      if (comp.length === 1 && n > 1) {
        const g = nonVisual[i];
        // Visual-only/door-swing or standalone reference-like members may legitimately not touch in the simplified model; structural members may not.
        const exempt = ['decor', 'covering', 'roof', 'door'].includes(String(g.role));
        if (!exempt) add('SPATIAL_DISCONNECTED', 'Solid member has no physical contact/support path to the assembly', `Solid "${g.name ?? g.solidId}" (role ${g.role}) is spatially isolated: its nearest other modelled member is more than ${tol} in away, so no bearing/contact/support path exists in the packet geometry.`, { affected: `${g.name ?? g.solidId} (${g.solidId})`, fixHint: 'Restore the member to its supported position or correct the assembly; file agreement alone does not prove support.' });
      }
    }
  }

  // ----- Native v2: independent material/use qualification check (verified / unneeded / missing) -----
  if (nativeV2) {
    journal('material.qualification');
    const normQ = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const localEff = (s: any): Record<string, string | undefined> => {
      const material = normQ(s?.material), name = normQ(s?.name);
      const out: Record<string, string | undefined> = {};
      if (normQ(s?.grade)) out.grade = normQ(s.grade);
      if (normQ(s?.treatment)) out.treatment = normQ(s.treatment);
      else if (material.includes('treated')) out.treatment = /ground.?contact/.test(name) ? 'ground-contact' : 'pressure-treated';
      if (normQ(s?.species)) out.species = normQ(s.species);
      else if (material === 'cedar' || /\bcedar\b/.test(name)) out.species = 'cedar';
      if (normQ(s?.exposure)) out.exposure = normQ(s.exposure);
      else if (['plywood-ext', 'osb', 'cedar'].includes(material)) out.exposure = 'exterior';
      else if (material.includes('treated')) out.exposure = /ground.?contact/.test(name) ? 'ground-contact' : 'exterior';
      if (normQ(s?.strengthAxis)) out.strengthAxis = normQ(s.strengthAxis);
      return out;
    };
    const okQual = (field: string, required: string, eff: Record<string, string | undefined>): boolean => {
      const r = normQ(required), e = normQ(eff[field]); if (!e) return false;
      if (field === 'treatment') { if (r.includes('ground-contact')) return /ground.?contact/.test(e); if (r.includes('pressure') || r.includes('treated')) return /treated|ground.?contact/.test(e); return e === r || e.includes(r); }
      if (field === 'exposure') { if (r.includes('ground-contact')) return /ground.?contact/.test(e); if (r.includes('exterior')) return /exterior|ground.?contact/.test(e); return e === r || e.includes(r); }
      if (field === 'grade') { if (r.includes('span-rated')) return !/confirm|verify|unknown|not stated/.test(e) && /(ps2|span rating|\b2[04]\/\d{1,2}\b|24\/16|span-rated|span rated)/.test(e); return e === r || e.includes(r) || r.includes(e); }
      return e === r || e.includes(r);
    };
    for (const d of demands) {
      const assigned = stockById.get(d.assignedStockId ?? '') ?? stockById.get(cutsByUnit.get(d.unitId)?.[0]?.stockId ?? '');
      const eff = localEff(assigned ?? d.stock);
      const req: Record<string, { value: string; blocking: boolean; reason: string }> = {};
      const desc = normQ(d.description);
      const material = normQ(d.stock.material);
      for (const f of ['grade', 'treatment', 'exposure', 'species', 'strengthAxis'] as const) { const v = normQ((d.stock as any)[f]); if (v) req[f] = { value: v, blocking: true, reason: `Explicit requirement on ${d.description}.` }; }
      if (material.includes('treated')) {
        if (!req.treatment) { const gc = /\b(skids?|ground.?contact|sills?|bottom plates?|post bases?|footers?|in ground)\b/.test(desc); req.treatment = { value: gc ? 'ground-contact' : 'pressure-treated', blocking: true, reason: gc ? 'Ground-contact member requires ground-contact treatment.' : 'Treated lumber requires pressure treatment.' }; }
        if (!req.exposure) req.exposure = { value: 'exterior', blocking: true, reason: 'Treated lumber exterior exposure.' };
      } else if (material === 'cedar') {
        if (!req.species) req.species = { value: 'cedar', blocking: true, reason: 'Material cedar requires cedar species.' };
        if (!req.exposure) req.exposure = { value: 'exterior', blocking: true, reason: 'Exterior cedar exposure.' };
      } else if (material === 'plywood-ext') { if (!req.exposure) req.exposure = { value: 'exterior', blocking: true, reason: 'Exterior plywood exposure.' }; }
      else if (material === 'osb') {
        if (!req.exposure) req.exposure = { value: 'exterior', blocking: true, reason: 'Exterior sheathing exposure.' };
        if (!req.grade && /sheathing|roof|wall|gable/.test(desc)) req.grade = { value: 'span-rated sheathing', blocking: false, reason: 'Structural sheathing use is span-rating dependent.' };
      }
      // Compare with manifest's own demand qualification if present (manifest must not hide a requirement or claim verified when stock fails).
      if (!d.qualification) add('QUALIFICATION_RECORD_MISSING', 'Native v2 demand lacks qualification record', `Unit ${d.unitId} (${d.labelCode}) has no qualification record in a v2 manifest.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: `${d.labelCode}-${d.qtyIndex}` });
      for (const [field, r] of Object.entries(req)) {
        if (!okQual(field, r.value, eff)) {
          const x = { unitId: d.unitId, partId: d.partId, label: d.labelCode, stockId: assigned?.stockId, affected: `${d.labelCode}-${d.qtyIndex} ${d.description}` };
          if (r.blocking) add('MATERIAL_QUALIFICATION_FAILED', `Supplied stock is not qualified for ${field} "${r.value}"`, `Unit ${d.labelCode}-${d.qtyIndex} (${d.description}): ${r.reason} Assigned stock ${assigned?.stockId ?? '(none)'} "${assigned?.name ?? d.stock.material}" proves ${field} "${eff[field] ?? 'UNKNOWN'}" instead of "${r.value}".`, x);
          else add('QUALIFICATION_EVIDENCE_MISSING', `Qualification evidence missing: ${field} "${r.value}"`, `Unit ${d.labelCode}-${d.qtyIndex} (${d.description}): ${r.reason} Supplied stock does not state the required ${field}; this remains unverified, not approved.`, x, 'warning');
        }
      }
      if (d.qualification) {
        if (d.qualification.blocking.length > 0 && d.qualification.status === 'verified') add('QUALIFICATION_CONTRADICTION', 'Manifest claims verified qualification despite blocking gap', `Unit ${d.unitId} qualification says verified while blocking fields [${d.qualification.blocking.join(', ')}] are missing.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: d.unitId });
        const claimed = new Set([...d.qualification.bases.map((b) => `${b.field}:${normQ(b.value)}:${b.blocking ? '1' : '0'}`)]);
        for (const [field, r] of Object.entries(req)) if (!claimed.has(`${field}:${normQ(r.value)}:${r.blocking ? '1' : '0'}`)) add('QUALIFICATION_RECORD_INCOMPLETE', 'Manifest qualification omits a derived requirement', `Unit ${d.unitId}: independently required ${field} "${r.value}" (${r.blocking ? 'blocking' : 'evidence'}) is absent from the manifest qualification record.`, { unitId: d.unitId, partId: d.partId, label: d.labelCode, affected: d.unitId });
      }
    }
  }

  // ----- Round 5: gable roof joint/profile evidence (independent reconstruction from blank + ordered cuts) -----
  {
    const roofEv: any = (m as any).roofEvidence;
    const hasRoofParts = geometry.some((g) => /rafter|ridge board/i.test(String(g.name ?? '')) && ['rafter', 'roof', 'gable'].includes(String(g.role ?? '')));
    const shedNode = project?.design?.nodes?.find((n: any) => n?.type === 'shed.gable') ?? project?.design?.nodes?.find((n: any) => n?.kind === 'component' && Array.isArray(n?.params && Object.keys(n.params).length ? n.params : null));
    const shedParams: any = project?.design?.nodes?.find((n: any) => n?.type === 'shed.gable')?.params;
    const nodePlacement: any = project?.design?.nodes?.find((n: any) => n?.type === 'shed.gable')?.placement ?? { x: 0, y: 0, z: 0, rotY: 0 };
    void shedNode;
    if (roofEv && roofEv.model) {
      journal('roof.profile-reconstruction');
      journal('roof.joint-contract');
      const model: any = roofEv.model;
      const pitch = Number(model.pitchRisePerRun);
      const pitchRatio = pitch / 12;
      const pitchedDeg = Math.atan(pitchRatio) * 180 / Math.PI;
      if (!(pitch > 0) || !Number.isFinite(pitch)) add('ROOF_PITCH_MISMATCH', 'Roof evidence has an invalid pitch', `roofEvidence pitch ${String(model.pitchRisePerRun)} is not a positive rise per 12.`, { affected: 'Roof evidence pitch' });
      else {
        if (shedParams && Number.isFinite(Number(shedParams.pitch)) && Math.abs(Number(shedParams.pitch) - pitch) > 0.02) add('ROOF_PITCH_MISMATCH', 'Roof evidence pitch disagrees with the project revision', `roofEvidence pitch ${pitch}:12 vs project shed pitch ${Number(shedParams.pitch)}:12 (stale or inconsistent plan).`, { affected: 'Roof pitch' });
        if (Math.abs(pitchedDeg - Number(model.angleDeg)) > 0.05) add('ROOF_PITCH_MISMATCH', 'Roof evidence angle disagrees with its pitch', `Pitch ${pitch}:12 implies ${pitchedDeg.toFixed(4)}° but roofEvidence states ${Number(model.angleDeg).toFixed(4)}°.`, { affected: 'Roof angle' });
      }
      if (String(model.assembly) !== 'ridge-board' || model.assemblySupported === false) add('ROOF_ASSEMBLY_UNSUPPORTED', 'Roof assembly type is not verified by the joint model', `roofEvidence assembly "${String(model.assembly)}" is not a supported vertical ridge-board joint; no verified fit is claimed.`, { affected: `Roof assembly ${String(model.assembly)}` });
      const angle = Math.atan(pitchRatio), cosA = Math.cos(angle), sinA = Math.sin(angle);
      const geomById = new Map(geometry.map((g) => [g.solidId, g]));
      const instsAll: any[] = Array.isArray(roofEv.instances) ? roofEv.instances : [];
      const occurrenceContract = roofEv.occurrenceContract === 2 || model.deck?.seamSupport !== undefined || shedParams?.roofSeamSupport === 'align-seams';
      const stationModel: number[] = Array.isArray(model.rafter?.positionsZIn) ? model.rafter.positionsZIn.map(Number) : [];
      const expectedRafterCount = stationModel.length * 2;
      const roofScopeId = project?.design?.nodes?.find((n: any) => n?.type === 'shed.gable')?.id;
      const inRoofScope = (g: any) => !roofScopeId || !g.rootNodeId || g.rootNodeId === roofScopeId;
      const actualRafters = geometry.filter(g => inRoofScope(g) && /s-rafter-[lr]-\d+$/.test(String(g.solidId)));
      if (expectedRafterCount > 0 && (actualRafters.length !== expectedRafterCount || instsAll.length !== expectedRafterCount))
        add('ROOF_RAFTER_OCCURRENCE_COUNT', 'Rafter occurrence count disagrees', `Expected ${expectedRafterCount} rafters; ${actualRafters.length} emitted solids and ${instsAll.length} declared occurrences. Missing/duplicate members cannot prove support.`);
      const seenRafterSolid = new Set<string>(), seenRafterStation = new Set<string>(), seenRafterUnit = new Set<string>();
      for (const inst of instsAll) {
        const id = String(inst?.solidId), side = String(inst?.side), index = Number(inst?.index);
        if (seenRafterSolid.has(id) || seenRafterStation.has(side + ':' + index))
          add('ROOF_RAFTER_OCCURRENCE_DUPLICATE', 'Rafter occurrence or station identity duplicated', `Repeated solid ${id} or ${side} station ${index}.`, {affected:id});
        seenRafterSolid.add(id); seenRafterStation.add(side + ':' + index);
        const geometrySolid = geomById.get(id);
        if (!geometrySolid) continue;
        const actualLocal = rotateYLocal([geometrySolid.center[0] - Number(nodePlacement.x ?? 0), geometrySolid.center[1] - Number(nodePlacement.y ?? 0), geometrySolid.center[2] - Number(nodePlacement.z ?? 0)], -Number(nodePlacement.rotY ?? 0));
        const match = /s-rafter-([lr])-(\d+)$/.exec(id);
        if (!match || (match[1] === 'l' ? 'left' : 'right') !== side || Number(match[2]) !== index || !Number.isInteger(index) || index < 0 || index >= stationModel.length
            || !Number.isFinite(stationModel[index]) || Math.abs(actualLocal[2] - stationModel[index]) > 1e-5 || Math.abs(Number(geometrySolid.size[2]) - Number(model.rafter?.thicknessIn)) > 1e-5)
          add('ROOF_RAFTER_STATION', 'Rafter station or width differs from the modeled occurrence', `${id}: actual z=${actualLocal[2].toFixed(4)}, width=${geometrySolid.size[2]}, expected station ${index} at z=${stationModel[index]}.`, {affected:id});
        if (occurrenceContract) {
          const yawError = Math.abs((((Number(geometrySolid.rotY ?? 0) - Number(nodePlacement.rotY ?? 0)) % 360 + 540) % 360)-180);
          if (yawError > 1e-5 || Math.abs(Number(geometrySolid.rotX ?? 0)) > 1e-5 || Math.abs(Number(geometrySolid.rotZ ?? 0)) > 1e-5)
            add('ROOF_INSTALLED_CONTACT_UNVERIFIED','Installed rafter orientation differs from assembly', `${id}: local prism profile no longer lies in the transverse roof plane.`, {affected:id});
          const unit = String(inst.unitId ?? ''), part = String(inst.partId ?? '');
          const dm = demands.find(d => d.unitId === unit), cut = cuts.find(c => c.unitId === unit);
          const fab = model.rafterFabrication?.[side];
          const blank = Number(fab?.blank?.lengthIn);
          if (!unit || seenRafterUnit.has(unit) || !dm || !cut || dm.partId !== part || cut.partId !== part || dm.expectedSolidId !== id || !(geometrySolid.partIds ?? []).includes(part) || dm.assignedStockId !== cut.stockId)
            add('ROOF_RAFTER_STOCK_LINK', 'Rafter solid is not uniquely linked to its physical stock/cut unit', `${id}: part ${part || '(none)'}, unit ${unit || '(none)'}; verify the occurrence, demand, cut and assigned stock links.`, {affected:id});
          if (unit) seenRafterUnit.add(unit);
          const st = dm?.stock;
          if (!st || st.kind !== 'linear' || st.nominal !== model.rafter?.nominal || !Number.isFinite(blank)
              || !near(Number(st.length), blank, 1e-5) || !near(Number(st.width), Number(model.rafter?.depthIn), 1e-5)
              || !near(Number(st.thickness), Number(model.rafter?.thicknessIn), 1e-5) || !near(Number(cut?.lengthIn), blank, 1e-5))
            add('ROOF_RAFTER_STOCK_DIMENSIONS', 'Rafter cut and required blank dimensions disagree', `${id}: demand/cut must represent ${blank} × ${model.rafter?.depthIn} × ${model.rafter?.thicknessIn} in ${model.rafter?.nominal} stock, not a merely matching part count.`, {affected:id});
        }
      }
      if (stationModel.length) {
        const thickness = Number(model.rafter?.thicknessIn), spacing = Number(model.rafter?.spacingIn);
        const edge = Number(model.buildingDepthIn) / 2 - Number(model.sheathing?.thicknessIn) - thickness / 2;
        if (!stationModel.every(Number.isFinite) || !near(stationModel[0], -edge, 1e-5) || !near(stationModel[stationModel.length - 1], edge, 1e-5)
          || stationModel.slice(1).some((z: number, i: number) => z - stationModel[i] < thickness - 1e-5 || z - stationModel[i] > spacing + 1e-5))
          add('ROOF_RAFTER_STATION', 'Rafter grid violates physical spacing or flush end stations', 'Check actual member width, station positions and wall/ridge support boundaries.');
      }
      if (occurrenceContract) {
        const declared = roofEv.fabricationHold;
        const reasons = model.readiness?.blocks;
        if (!declared || !Array.isArray(declared.codes) || !Array.isArray(reasons)
            || declared.held !== !model.readiness?.ready || reasons.some((b: any) => !declared.codes.includes(b.code)))
          add('ROOF_FABRICATION_HOLD_EVIDENCE', 'Roof fabrication hold evidence is missing or inconsistent', 'The packet does not preserve the measured roof readiness/ordering holds.');
      }
      const faceX = Number(model.ridge?.faceXIn ?? (Number(model.ridge?.thicknessIn) / 2));
      const ridgeTopY = Number(model.ridge?.topY);
      // independent replay result per side + installed local polygon reconstructed from cuts/pitch/handedness
      const sideInstalledLocal: Record<string, Array<[number, number]>> = {};
      const sideStockLocal: Record<string, Array<[number, number]>> = {};
      for (const side of ['left', 'right'] as const) {
        const fab: any = model.rafterFabrication?.[side];
        if (!fab || !Array.isArray(fab.blank?.polygon) || !Array.isArray(fab.cuts)) { add('ROOF_MACHINING_MISSING', 'Rafter blank/cut operations are missing', `Side ${side}: roofEvidence has no blank polygon or ordered cut list; finished profile cannot be reconstructed.`, { affected: `${side} rafter` }); continue; }
        const stockProfile: Array<[number, number]> = (Array.isArray(fab.stockProfile) ? fab.stockProfile : []).map((p: any) => [Number(p[0]), Number(p[1])]);
        sideStockLocal[side] = stockProfile;
        const blankLen = Number(fab.blank.lengthIn), blankDep = Number(fab.blank.depthIn);
        let fits = true;
        for (const [u, v] of stockProfile) if (u < -0.02 || u > blankLen + 0.02 || v < -0.02 || v > blankDep + 0.02) fits = false;
        if (!fits) add('ROOF_BLANK_INSUFFICIENT', 'Rafter finished profile does not fit the stated blank', `Side ${side}: finished stock profile extents exceed blank ${blankLen.toFixed(3)} x ${blankDep.toFixed(3)} in.`, { affected: `${side} rafter blank` });
        const kinds = new Set((fab.cuts as any[]).map((c) => String(c.kind)));
        const seatDetail = String(model.seat?.detail ?? 'birdsmouth');
        const expectedKinds = ['ridge-plumb', (fab.cuts as any[]).some((c) => c.kind === 'tail-square') ? 'tail-square' : 'tail-plumb', ...(seatDetail === 'birdsmouth' ? ['birdsmouth-notch'] : [])];
        const missingKinds = expectedKinds.filter((k) => !kinds.has(k));
        for (const k of missingKinds) add('ROOF_MACHINING_MISSING', 'Ordered rafter machining step is missing', `Side ${side}: expected ${k} operation is absent from the ordered cut list; the emitted profile cannot be produced by the listed machining.`, { affected: `${side} rafter` });
        const replay = replayStockCutsIndependent(fab.blank.polygon, fab.cuts);
        let reconPoly: Array<[number, number]> = [];
        if (replay.error || !replay.polygon) add('ROOF_PROFILE_MISMATCH', 'Rafter blank/cut replay failed', `Side ${side}: ${replay.error ?? 'cut replay returned no polygon.'}`, { affected: `${side} rafter` });
        else {
          reconPoly = replay.polygon;
          const xa = xorAreaLocal(reconPoly, stockProfile);
          if (!Number.isFinite(xa) || xa > 0.03) add('ROOF_PROFILE_MISMATCH', 'Reconstructed rafter stock profile differs from the finished profile', `Side ${side}: independent blank-minus-ordered-cuts polygon differs from the stated finished stock profile by ${Number.isFinite(xa) ? xa.toFixed(4) : 'NaN'} sq in${missingKinds.length ? ' (missing operations: ' + missingKinds.join(', ') + ')' : ''}.`, { affected: `${side} rafter profile` });
        }
        // reconstruct installed profile from the reconstructed stock shape via declared handedness, pitch and ridge datum
        const usePoly = reconPoly.length ? reconPoly : stockProfile;
        const originX = side === 'right' ? faceX : -faceX;
        const installedLocal: Array<[number, number]> = usePoly.map(([u, v]) => side === 'right'
          ? [originX + u * cosA - v * sinA, ridgeTopY - u * sinA - v * cosA]
          : [originX - u * cosA + v * sinA, ridgeTopY - u * sinA - v * cosA]);
        sideInstalledLocal[side] = installedLocal;
        const insts = instsAll.filter((x) => x && x.side === side);
        if (!insts.length) add('ROOF_PROFILE_MISMATCH', 'Roof rafter instances are missing from evidence', `No roofEvidence instances for ${side} rafter side.`, { affected: `${side} rafter instances` });
        for (const inst of insts) {
          const g = geomById.get(inst.solidId);
          if (!g) { add('ROOF_PROFILE_MISMATCH', 'Roof rafter instance links to a missing geometry solid', `Side ${side} instance ${inst.index}: solid ${inst.solidId} is not in manifest geometry.`, { affected: `${side} rafter ${inst.index}` }); continue; }
          if (g.shape !== 'prism' || !Array.isArray((g as any).profile) || (g as any).profile.length < 3) {
            add('ROOF_SQUARE_END_REPLACED', 'Rafter solid is not the finished profile (square/box approximation returned)', `Side ${side} instance ${inst.index} (${inst.solidId}) has shape "${String(g.shape)}" without a finished prism profile; a rectangular/simple approximation cannot prove the cut joint.`, { affected: `${side} rafter ${inst.index} (${inst.solidId})` });
            continue;
          }
          // Emitted solid in NODE-LOCAL XY: inverse-transform its world center by the node placement, then add the local profile.
          const relC: [number, number, number] = [g.center[0] - Number(nodePlacement.x ?? 0), g.center[1] - Number(nodePlacement.y ?? 0), g.center[2] - Number(nodePlacement.z ?? 0)];
          const localC = rotateYLocal(relC, -Number(nodePlacement.rotY ?? 0));
          const emplLocal: Array<[number, number]> = ((g as any).profile as any[]).map(([px, py]) => [localC[0] + Number(px), localC[1] + Number(py)] as [number, number]);
          const xa = xorAreaLocal(installedLocal, emplLocal);
          if (!Number.isFinite(xa) || xa > 0.05) add('ROOF_PROFILE_MISMATCH', 'Reconstructed installed rafter differs from the emitted solid', `Side ${side} instance ${inst.index} (${inst.solidId}): independent blank+cuts+pitch+handedness reconstruction differs from the emitted prism by ${Number.isFinite(xa) ? xa.toFixed(4) : 'NaN'} sq in.`, { affected: `${side} rafter ${inst.index} (${inst.solidId})` });
          // Check evidence-declared installed polygon consistency (stale plan/geometry disagreement)
          const declaredInstalled = model.installed?.[side];
          if (Array.isArray(declaredInstalled)) {
            const xs = xorAreaLocal(declaredInstalled.map((p: any) => [Number(p[0]), Number(p[1])] as [number, number]), installedLocal);
            if (!Number.isFinite(xs) || xs > 0.05) add('ROOF_STALE_PLAN', 'Declared roof profile evidence disagrees with reconstructed profile', `Side ${side}: roofEvidence installed profile differs from independent reconstruction by ${Number.isFinite(xs) ? xs.toFixed(4) : 'NaN'} sq in (stale plan or inconsistent evidence).`, { affected: `${side} rafter evidence` });
          }
        }
      }
      // --- Joint contract checks from emitted polygons (local coordinates) ---
      const getLocalPoly = (solidId: string): Array<[number, number]> | null => {
        const g = geomById.get(solidId); if (!g) return null;
        if (g.shape === 'prism' && Array.isArray((g as any).profile)) return ((g as any).profile as any[]).map(([px, py]) => [Number(px), Number(py)] as [number, number]);
        return null;
      };
      // ridge solid local position/size
      const modelRidgeThickness = Number(model.ridge?.thicknessIn ?? 1.5);
      const modelRidgeDepth = Number(model.ridge?.depthIn ?? 0);
      const modelRidgeLength = Number(model.ridge?.lengthIn ?? 0);
      const pliesEv: any[] = Array.isArray(roofEv.ridgeSolids) && roofEv.ridgeSolids.length
        ? roofEv.ridgeSolids
        : (roofEv.ridgeSolid ? [{ ...roofEv.ridgeSolid, ply: 1 }] : []);
      const geomRidgeCandidates = geometry.filter((g) => inRoofScope(g) && (/s-ridge(-ply-2)?$/.test(String(g.solidId)) || /^Ridge (board|ply|placeholder)/i.test(String(g.name))));
      const tol = 0.03;
      const expectedPlyCount = Math.abs(modelRidgeThickness - 3) < 0.01 ? 2 : 1;
      const ridgeShiftCode = expectedPlyCount === 2 ? 'ROOF_RIDGE_PLY_SHIFTED' : 'ROOF_RIDGE_SHIFTED';
      const isSupportedRidgeThickness = Math.abs(modelRidgeThickness - 1.5) < 0.01 || Math.abs(modelRidgeThickness - 3) < 0.01;
      if (!isSupportedRidgeThickness) {
        add('ROOF_RIDGE_PRODUCT_UNSUPPORTED', 'Ridge thickness has no matching actual product', `Stated ridge thickness ${modelRidgeThickness.toFixed(3)} in is not a modelled 1.5 in single board or 3.0 in two-ply built-up assembly. Placeholder geometry must not be ordered or fabricated.`, { affected: 'Ridge board' });
      }
      if (expectedPlyCount === 2) {
        add('ROOF_RIDGE_CONNECTION_UNRESOLVED', 'Built-up ridge connection schedule is unresolved', 'Two 1.5 in ridge plies are modelled, but the connection schedule, fastener pattern, approval and load path are unresolved in this packet. Release remains blocked until a sourced detail is provided.', { affected: 'Built-up ridge connection' });
      }
      const ridgePlyInfo: Array<{ solid: any; localCenter: [number, number, number]; localTop: number; localBottom: number; poly: Array<[number, number]>; plyIndex: number; partId: string; expectedFace: number }> = [];
      const ridgePlyPolysLocal: Array<Array<[number, number]>> = [];
      if (pliesEv.length !== expectedPlyCount) {
        add('ROOF_RIDGE_PLY_MISSING', 'Ridge assembly does not contain the expected number of plies', `Expected ${expectedPlyCount} ridge ${expectedPlyCount === 1 ? 'board' : 'ply/plies'} for thickness ${modelRidgeThickness.toFixed(2)} in, found ${pliesEv.length} declared in roofEvidence.`, { affected: 'Ridge plies' });
      }
      const seenRidgeSolidIds = new Set<string>();
      const seenRidgePartIds = new Set<string>();
      const ridgeCentersX: number[] = [];
      let geomRidgeTop: number | null = null, geomRidgeBottom: number | null = null;
      for (let pi = 0; pi < Math.max(pliesEv.length, 1); pi++) {
        const ev: any = pliesEv[pi];
        const expectedFace = expectedPlyCount === 2 ? (pi === 0 ? -modelRidgeThickness / 4 : modelRidgeThickness / 4) : 0;
        const solidId = ev?.solidId ?? (pi === 0 ? 's-ridge' : 's-ridge-ply-2');
        const g: any = geomById.get(solidId) ?? geomById.get(String(solidId) + '') ?? geometry.find((x) => String(x.solidId).endsWith(String(solidId)));
        if (!ev) continue;
        if (seenRidgeSolidIds.has(String(solidId))) { add('ROOF_RIDGE_PLY_DOUBLE_COUNTED', 'Ridge ply solid is referenced more than once', `Ridge ply ${pi + 1} reuses solid id ${solidId}; each physical ply must be a distinct modelled solid.`, { affected: String(solidId) }); continue; }
        seenRidgeSolidIds.add(String(solidId));
        if (!g) { add('ROOF_RIDGE_PLY_MISSING', 'Declared ridge ply solid is missing from emitted geometry', `Ridge ply ${pi + 1} (${solidId}) is declared in roofEvidence but absent from manifest geometry.`, { affected: String(solidId) }); continue; }
        if (!(g.role === 'rafter') || String(g.materialId ?? '') !== 'lumber') add('ROOF_RIDGE_PLY_MATERIAL', 'Ridge ply has unexpected role or material', `Ridge ply ${pi + 1} (${solidId}) has role=${String(g.role)} material=${String(g.materialId)}; expected role rafter and material lumber.`, { affected: String(solidId) });
        const pl = nodePlacement;
        const rel: [number, number, number] = [g.center[0] - Number(pl.x ?? 0), g.center[1] - Number(pl.y ?? 0), g.center[2] - Number(pl.z ?? 0)];
        const lc = rotateYLocal(rel, -Number(pl.rotY ?? 0));
        const sz = g.size;
        const top = lc[1] + Number(sz[1]) / 2, bottom = lc[1] - Number(sz[1]) / 2;
        const poly: Array<[number, number]> = [[lc[0] - Number(sz[0]) / 2, bottom], [lc[0] + Number(sz[0]) / 2, bottom], [lc[0] + Number(sz[0]) / 2, top], [lc[0] - Number(sz[0]) / 2, top]];
        ridgePlyPolysLocal.push(poly);
        ridgePlyInfo.push({ solid: g, localCenter: lc, localTop: top, localBottom: bottom, poly, plyIndex: pi + 1, partId: String(ev.partId ?? g.partIds?.[0] ?? ''), expectedFace });
        ridgeCentersX.push(lc[0]);
        geomRidgeTop = geomRidgeTop === null ? top : Math.max(geomRidgeTop, top);
        geomRidgeBottom = geomRidgeBottom === null ? bottom : Math.min(geomRidgeBottom, bottom);
        if (Math.abs(Number(g.rotX ?? 0)) > 0.01 || Math.abs(Number(g.rotZ ?? 0)) > 0.01 || Math.abs(Number(g.rotY ?? 0) - Number(pl.rotY ?? 0)) > 0.05) {
          add('ROOF_RIDGE_PLY_ORIENTATION', 'Ridge ply is rotated away from the assembly orientation', `Ridge ply ${pi + 1} solid ${solidId} has rotation (${Number(g.rotX ?? 0).toFixed(2)}, ${Number(g.rotY ?? 0).toFixed(2)}, ${Number(g.rotZ ?? 0).toFixed(2)}) vs node rotY ${Number(pl.rotY ?? 0).toFixed(2)}.`, { affected: String(solidId) });
        }
        if (Math.abs(lc[0] - expectedFace) > 0.05) add(ridgeShiftCode, 'Ridge ply is shifted from its face datum', `Ridge ply ${pi + 1} local center x=${lc[0].toFixed(3)} vs expected ${expectedFace.toFixed(3)}.`, { affected: String(solidId) });
        if (Math.abs(Number(sz[0]) - 1.5) > 0.02) add(ridgeShiftCode, 'Ridge ply thickness differs from a 1.5 in actual board', `Ridge ply ${pi + 1} thickness=${Number(sz[0]).toFixed(3)} in; each ply must be 1.5 in.`, { affected: String(solidId) });
        if (Math.abs(top - ridgeTopY) > 0.05 || Math.abs(bottom - (ridgeTopY - modelRidgeDepth)) > 0.05) add(ridgeShiftCode, 'Ridge ply top/bottom is away from the joint datum', `Ridge ply ${pi + 1} topY=${top.toFixed(3)} bottomY=${bottom.toFixed(3)} vs expected top ${ridgeTopY.toFixed(3)} bottom ${(ridgeTopY - modelRidgeDepth).toFixed(3)}.`, { affected: String(solidId) });
        if (Math.abs(lc[2]) > 0.1) add(ridgeShiftCode, 'Ridge ply is shifted along the ridge length', `Ridge ply ${pi + 1} local z=${lc[2].toFixed(3)} vs datum 0.`, { affected: String(solidId) });
        if (Math.abs(Number(sz[1]) - modelRidgeDepth) > 0.05 || Math.abs(Number(sz[2]) - modelRidgeLength) > 0.1) add(ridgeShiftCode, 'Ridge ply extents disagree with the joint datum', `Ridge ply ${pi + 1} size=${Number(sz[0]).toFixed(3)} x ${Number(sz[1]).toFixed(3)} x ${Number(sz[2]).toFixed(3)} vs expected 1.5 x ${modelRidgeDepth.toFixed(3)} x ${modelRidgeLength.toFixed(3)}.`, { affected: String(solidId) });
        if (ev.rotY !== undefined && Math.abs(Number(ev.rotY) - Number(g.rotY ?? 0)) > 0.05) add('ROOF_RIDGE_PLY_ORIENTATION', 'Declared ridge ply rotation disagrees with emitted solid', `Ridge ply ${pi + 1}: evidence rotY ${Number(ev.rotY)} vs solid rotY ${Number(g.rotY ?? 0)}.`, { affected: String(solidId) });
        if (ev.localCenter && Array.isArray(ev.localCenter)) {
          const dl = Math.hypot(Number(ev.localCenter[0]) - lc[0], Number(ev.localCenter[1]) - lc[1], Number(ev.localCenter[2]) - lc[2]);
          if (dl > 0.05) add(ridgeShiftCode, 'Ridge ply local center evidence disagrees with emitted solid', `Ridge ply ${pi + 1}: evidence local center differs by ${dl.toFixed(3)} in.`, { affected: String(solidId) });
        }
        // part/unit identity and stock link
        const partId = String(ev.partId ?? '');
        if (!partId || !(g.partIds ?? []).includes(partId) || (g.partIds ?? []).length !== 1) add('ROOF_RIDGE_PLY_LINK', 'Ridge ply solid is not linked one-to-one to its own part', `Ridge ply ${pi + 1} solid partIds=[${(g.partIds ?? []).join(', ')}] vs declared part ${partId || '(none)'}. Each ply needs its own part occurrence.`, { affected: String(solidId) });
        if (partId && seenRidgePartIds.has(partId)) add('ROOF_RIDGE_PLY_COINCIDENT', 'Two ridge plies claim the same part occurrence', `Ridge ply ${pi + 1} reuses part id ${partId}; plies must not share one fabricated unit or double-count it.`, { affected: partId });
        if (partId) seenRidgePartIds.add(partId);
        const partDemands = demands.filter((d: any) => String(d.partId) === partId);
        const partCuts = cuts.filter((c: any) => String(c.partId) === partId);
        if (!partDemands.length) add('ROOF_RIDGE_PLY_LINK', 'Ridge ply part is missing from manifest demands', `Ridge ply ${pi + 1} part ${partId || '(none)'} not found in manifest demands.`, { affected: String(solidId) });
        else {
          const d0: any = partDemands[0];
          if (Math.abs(Number(d0.qty) - 1) > 0.001) add('ROOF_RIDGE_PLY_DOUBLE_COUNTED', 'Ridge ply part quantity is not one per solid', `Part ${partId} demand qty ${d0.qty} for one modelled ply solid; each ply must be one fabricated occurrence.`, { affected: partId });
          if (!d0.stock || d0.stock.kind !== 'linear' || String(d0.stock.material) !== 'lumber') add('ROOF_RIDGE_PLY_MATERIAL', 'Ridge ply part is not linked to linear lumber stock', `Part ${partId} stock=${JSON.stringify(d0.stock ?? null)}; expected linear lumber matching ${model.ridge?.nominal}.`, { affected: partId });
          if (String(d0.stock?.nominal) !== String(model.ridge?.nominal)) add('ROOF_RIDGE_PLY_MATERIAL', 'Ridge ply nominal disagrees with evidence', `Part ${partId} nominal=${String(d0.stock?.nominal)} vs model ridge nominal ${String(model.ridge?.nominal)}.`, { affected: partId });
          const unitIds = partDemands.map((d: any) => String(d.unitId));
          if (unitIds.length !== 1) add('ROOF_RIDGE_PLY_DOUBLE_COUNTED', 'Ridge ply part does not resolve to exactly one cut unit', `Part ${partId} has ${unitIds.length} demand unit(s); expected one traceable unit per ply.`, { affected: partId });
          if (partCuts.length !== 1) add('ROOF_RIDGE_PLY_LINK', 'Ridge ply part does not resolve to exactly one cut', `Part ${partId} has ${partCuts.length} cut(s); expected one cut per ply.`, { affected: partId });
          if (partCuts.length === 1 && !partDemands.some((d: any) => String(d.assignedStockId ?? '') === String(partCuts[0].stockId ?? ''))) add('ROOF_RIDGE_PLY_LINK', 'Ridge ply demand stock link disagrees with its cut stock', `Part ${partId}: assigned demand stock differs from cut stock ${String(partCuts[0].stockId)}.`, { affected: partId });
          if (ev.unitId && unitIds.length === 1 && String(ev.unitId) !== unitIds[0]) add('ROOF_RIDGE_PLY_LINK', 'Ridge ply unit evidence disagrees with cut units', `Ridge ply ${pi + 1} evidence unit ${ev.unitId} vs manifest unit ${unitIds[0]}.`, { affected: partId });
        }
      }
      // Coincident / overlapping / swapped plies.
      for (let i = 0; i < ridgePlyInfo.length; i++) for (let j = i + 1; j < ridgePlyInfo.length; j++) {
        const a = ridgePlyInfo[i], b = ridgePlyInfo[j];
        const zOverlap = Math.max(0, Math.min(a.localCenter[2] + a.solid.size[2] / 2, b.localCenter[2] + b.solid.size[2] / 2) - Math.max(a.localCenter[2] - a.solid.size[2] / 2, b.localCenter[2] - b.solid.size[2] / 2));
        const ov = intersectionAreaLocal(a.poly, b.poly) * zOverlap;
        if (ov > 0.05) add('ROOF_RIDGE_PLY_COINCIDENT', 'Ridge plies overlap or occupy the same slot', `Ridge plies ${a.plyIndex} and ${b.plyIndex} overlap by ${ov.toFixed(3)} cu in (same slot or coincident).`, { affected: 'Ridge plies' });
      }
      if (ridgePlyInfo.length === 2) {
        const [a, b] = ridgePlyInfo;
        // Swapped plies: ply 1 declared at +face and ply 2 at -face.
        if ((a.localCenter[0] > 0.05 && b.localCenter[0] < -0.05)) add('ROOF_RIDGE_PLY_SWAPPED', 'Ridge ply 1 and ply 2 are swapped', `Ply 1 local x=${a.localCenter[0].toFixed(3)} and ply 2 local x=${b.localCenter[0].toFixed(3)}; ply 1 must occupy the left (-) slot and ply 2 the right (+).`, { affected: 'Ridge plies' });
        if (Math.abs(Math.abs(a.localCenter[0] - b.localCenter[0]) - 1.5) > 0.05 && Math.abs(a.localCenter[0] - b.localCenter[0]) < 1.4) add('ROOF_RIDGE_PLY_COINCIDENT', 'Ridge plies are not separated by one board thickness', `Ply centers x=${a.localCenter[0].toFixed(3)} and ${b.localCenter[0].toFixed(3)} differ by ${Math.abs(a.localCenter[0] - b.localCenter[0]).toFixed(3)} in; expected 1.5 in.`, { affected: 'Ridge plies' });
      }
      if (ridgePlyInfo.length === 1 && expectedPlyCount === 2) {
        add('ROOF_RIDGE_PLY_MISSING', 'Only one ply of the built-up ridge is present', `Expected two 1.5 in ridge plies for ${modelRidgeThickness.toFixed(2)} in built-up ridge; found one.`, { affected: 'Ridge plies' });
      }
      const ridgeLocalTop = geomRidgeTop ?? ridgeTopY;
      const ridgeLocalBottom = geomRidgeBottom ?? (ridgeTopY - modelRidgeDepth);
      const ridgePolyLocal: Array<[number, number]> | null = ridgePlyInfo.length ? [[-modelRidgeThickness / 2, ridgeLocalBottom], [modelRidgeThickness / 2, ridgeLocalBottom], [modelRidgeThickness / 2, ridgeLocalTop], [-modelRidgeThickness / 2, ridgeLocalTop]] : null;
      if (ridgePlyInfo.length === 0) {
        add('ROOF_JOINT_GAP', 'Ridge board solid is missing from emitted geometry', 'roofEvidence declares a vertical ridge board joint but no ridge board or ridge ply solid was found in manifest geometry.', { affected: 'Ridge board' });
      }
      void geomRidgeCandidates;
      const firstInst = (side: string) => instsAll.find((x) => x && x.side === side);
      const rafterLocalOf = (side: 'left' | 'right'): Array<[number, number]> | null => {
        const inst = firstInst(side); if (!inst) return null;
        const g: any = geomById.get(inst.solidId); if (!g || !Array.isArray(g.profile)) return null;
        const relC: [number, number, number] = [g.center[0] - Number(nodePlacement.x ?? 0), g.center[1] - Number(nodePlacement.y ?? 0), g.center[2] - Number(nodePlacement.z ?? 0)];
        const localC = rotateYLocal(relC, -Number(nodePlacement.rotY ?? 0));
        return (g.profile as any[]).map(([px, py]) => [localC[0] + Number(px), localC[1] + Number(py)] as [number, number]);
      };
      const leftLocal = rafterLocalOf('left'); const rightLocal = rafterLocalOf('right');
      const rep = (side: 'left' | 'right') => sideInstalledLocal[side] ?? [];
      const polyCheckA = (side: 'left' | 'right') => sideInstalledLocal[side] ?? rafterLocalOf(side) ?? [];
      const reqPlumb = Number(model.rafter?.plumbFaceLengthIn ?? (Number(model.rafter?.depthIn ?? 5.5) / cosA));
      let measuredContactL = 0, measuredContactR = 0;
      if (leftLocal && rightLocal) {
        const overlapLR = intersectionAreaLocal(leftLocal, rightLocal);
        if (overlapLR > 0.03) add('ROOF_JOINT_PENETRATION', 'Opposing rafters penetrate each other at the ridge', `Left and right finished rafter profiles overlap by ${overlapLR.toFixed(4)} sq in; rafters must terminate on opposite ridge-board faces.`, { affected: 'Left/right rafters' });
        const minLeftX = Math.min(...leftLocal.map((p) => p[0])), maxLeftX = Math.max(...leftLocal.map((p) => p[0]));
        const minRightX = Math.min(...rightLocal.map((p) => p[0])), maxRightX = Math.max(...rightLocal.map((p) => p[0]));
        const tolGap = 0.03;
        // expected faces: left rafter ends at -faceX (maxLeftX=-faceX), right starts at +faceX (minRightX=+faceX)
        if (maxLeftX > -faceX + tolGap) add('ROOF_JOINT_PENETRATION', 'Left rafter crosses the ridge board face', `Left rafter reaches x=${maxLeftX.toFixed(3)} past the left ridge face x=${(-faceX).toFixed(3)}.`, { affected: 'Left rafter' });
        else if (maxLeftX < -faceX - tolGap) add('ROOF_JOINT_GAP', 'Left rafter does not reach the ridge board face', `Left rafter ends at x=${maxLeftX.toFixed(3)} leaving ${(-faceX - maxLeftX).toFixed(3)} in gap to ridge face x=${(-faceX).toFixed(3)}.`, { affected: 'Left rafter' });
        if (minRightX < faceX - tolGap) add('ROOF_JOINT_PENETRATION', 'Right rafter crosses the ridge board face', `Right rafter starts at x=${minRightX.toFixed(3)} past the right ridge face x=${faceX.toFixed(3)}.`, { affected: 'Right rafter' });
        else if (minRightX > faceX + tolGap) add('ROOF_JOINT_GAP', 'Right rafter does not reach the ridge board face', `Right rafter starts at x=${minRightX.toFixed(3)} leaving ${(minRightX - faceX).toFixed(3)} in gap to ridge face x=${faceX.toFixed(3)}.`, { affected: 'Right rafter' });
        void minLeftX; void maxRightX;
        if (ridgePolyLocal) {
          let ovL = 0, ovR = 0;
          for (const rp of ridgePlyPolysLocal) { ovL += intersectionAreaLocal(leftLocal, rp); ovR += intersectionAreaLocal(rightLocal, rp); }
          if (ovL > 0.03 || ovR > 0.03) add('ROOF_JOINT_PENETRATION', 'Rafter penetrates the ridge board', `Finished rafter profiles overlap the ridge board ply polygon(s): left=${ovL.toFixed(4)} sq in, right=${ovR.toFixed(4)} sq in.`, { affected: 'Rafter/ridge joint' });
          // measured contact along board faces (vertical overlap of rafter face endpoints with board depth)
          const faceRangeAt = (poly: Array<[number, number]>, xFace: number): { min: number; max: number } | null => {
            const ys = poly.filter((p) => Math.abs(p[0] - xFace) < 0.04).map((p) => p[1]);
            const yAt = (): number[] => { // intersect polygon edges with vertical line x=xFace
              const outY: number[] = [];
              for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if ((a[0] - xFace) * (b[0] - xFace) <= 0 && Math.abs(a[0] - b[0]) > 1e-9) { const t = (xFace - a[0]) / (b[0] - a[0]); if (t >= -1e-6 && t <= 1 + 1e-6) outY.push(a[1] + t * (b[1] - a[1])); } }
              return outY;
            };
            const all = [...ys, ...yAt()]; if (!all.length) return null;
            return { min: Math.min(...all), max: Math.max(...all) };
          };
          const fl = faceRangeAt(leftLocal, -faceX); const fr = faceRangeAt(rightLocal, faceX);
          const overlapY = (r: { min: number; max: number } | null) => r ? Math.max(0, Math.min(r.max, ridgeLocalTop) - Math.max(r.min, ridgeLocalBottom)) : 0;
          measuredContactL = overlapY(fl); measuredContactR = overlapY(fr);
          for (const [side, depth] of [['left', measuredContactL], ['right', measuredContactR]] as Array<[string, number]>) {
            if (depth <= 0.02) add('ROOF_PHANTOM_BEARING', 'Rafter has no physical bearing on the ridge board face', `${side} rafter face has zero measured vertical overlap with the ridge board face (phantom bearing).`, { affected: `${side} rafter/ridge face` });
            else if (depth < reqPlumb - 1e-5) {
              const ratio = depth / reqPlumb;
              add('ROOF_RIDGE_FACE_INSUFFICIENT', 'Ridge board face does not cover the rafter plumb face', `${side} rafter contact on ridge board is ${depth.toFixed(3)} in vs required plumb face ${reqPlumb.toFixed(3)} in (${(ratio * 100).toFixed(1)}%); measured from emitted profile, not just the stated number.`, { affected: `${side} rafter/ridge face` }, ratio < 0.5 ? 'error' : 'warning');
            }
          }
          const declaredRatio = Number(model.ridge?.contactRatio ?? 1);
          const measuredRatio = Math.min(measuredContactL, measuredContactR) / Math.max(reqPlumb, 1e-6);
          if (declaredRatio > measuredRatio + 0.03) add('ROOF_PHANTOM_BEARING', 'Declared ridge contact exceeds geometric contact', `roofEvidence claims contact ratio ${(declaredRatio * 100).toFixed(1)}% but emitted profiles show ${(Math.max(0, measuredRatio) * 100).toFixed(1)}% for the weaker rafter.`, { affected: 'Ridge face contact' });
        }
      } else if (instsAll.length) {
        add('ROOF_PROFILE_MISMATCH', 'Rafter profiles unavailable for joint measurement', 'Could not obtain both left/right emitted rafter prism profiles for interface measurements.', { affected: 'Roof rafter joint' });
      }
      // notch/seat checks from evidence + emitted geometry
      const notchPerp = Number(model.seat?.notchDepthPerpIn ?? 0);
      const depthIn = Number(model.rafter?.depthIn ?? 0);
      const maxFrac = Number(model.seat?.maxNotchFraction ?? 0.25);
      if (String(model.seat?.detail) === 'birdsmouth') {
        if (notchPerp > depthIn * maxFrac + 0.02) add('ROOF_NOTCH_TOO_DEEP', 'Birdsmouth notch exceeds the section-loss limit', `Stated notch depth ${notchPerp.toFixed(3)} in exceeds ${(maxFrac * 100).toFixed(0)}% of rafter depth (${(depthIn * maxFrac).toFixed(3)} in).`, { affected: 'Rafter seat notch' });
        const bw = Number(model.seat?.bearingWidthIn ?? 0), reqB = Number(model.seat?.requiredBearingIn ?? 1.5), plateW = Number(model.seat?.plateWidthIn ?? 3.5);
        if (!(bw >= reqB - 0.02)) add('ROOF_BEARING_INSUFFICIENT', 'Rafter seat bearing is below the required minimum', `Stated seat bearing ${bw.toFixed(3)} in is below required ${reqB.toFixed(2)} in (plate width ${plateW.toFixed(2)} in).`, { affected: 'Rafter seat bearing' });
        // verify notch exists in the stock cut list and its waste area matches seat/heel geometry
        const fabR: any = model.rafterFabrication?.right; const notchOp = fabR?.cuts?.find((c: any) => c.kind === 'birdsmouth-notch');
        if (!notchOp) add('ROOF_MACHINING_MISSING', 'Birdsmouth notch operation missing from cut list', 'Seat detail is birdsmouth but no birdsmouth-notch operation with waste polygon/cut lines is recorded.', { affected: 'Right rafter notch' });
        else {
          const expectedWasteArea = 0.5 * bw * (bw * pitchRatio);
          const actualWasteArea = Math.abs(polyAreaLocal(notchOp.wastePolygon ?? []));
          if (Math.abs(actualWasteArea - expectedWasteArea) > 0.05) add('ROOF_NOTCH_TOO_DEEP', 'Notch waste area contradicts the stated seat geometry', `Notch waste area ${actualWasteArea.toFixed(3)} sq in differs from 0.5·B²·m = ${expectedWasteArea.toFixed(3)} sq in for bearing ${bw.toFixed(3)} in at pitch ${pitch}:12.`, { affected: 'Rafter notch geometry' });
        }
      }
      // sheathing/rafter and sheathing pair contacts from emitted prisms (local polygons)
      const roofGeomByRole = geometry.filter((g) => inRoofScope(g) && g.shape === 'prism' && Array.isArray((g as any).profile) && ['roof', 'rafter'].includes(String(g.role)));
      const localPolyWorld = (g: any): Array<[number, number]> => ((g as any).profile as any[]).map(([px, py]) => { const r = rotateYLocal([Number(px), Number(py), 0], Number(g.rotY ?? 0)); return [r[0] + g.center[0], r[1] + g.center[1]] as [number, number]; });
      const localPolyOfG = (g: any): Array<[number, number]> => { const pl = nodePlacement; const rel: [number, number, number] = [g.center[0] - Number(pl.x ?? 0), g.center[1] - Number(pl.y ?? 0), g.center[2] - Number(pl.z ?? 0)]; const lc = rotateYLocal(rel, -Number(pl.rotY ?? 0)); return ((g as any).profile as any[]).map(([px, py]) => [lc[0] + Number(px), lc[1] + Number(py)] as [number, number]); };
      void localPolyWorld;
      const sheathGeoms = roofGeomByRole.filter((g) => /Roof sheathing/i.test(String(g.name)));
      const rafterGeoms = roofGeomByRole.filter((g) => String(g.role) === 'rafter');
      for (const sh of sheathGeoms) {
        const sp = localPolyOfG(sh);
        for (const rf of rafterGeoms) {
          const z0 = Math.max(sh.center[2] - sh.size[2] / 2, rf.center[2] - rf.size[2] / 2), z1 = Math.min(sh.center[2] + sh.size[2] / 2, rf.center[2] + rf.size[2] / 2);
          if (z1 - z0 <= 0.02) continue;
          const ar = intersectionAreaLocal(sp, localPolyOfG(rf));
          if (ar > 0.04) { add('ROOF_JOINT_PENETRATION', 'Roof sheathing penetrates a rafter', `Roof sheathing "${sh.name}" overlaps rafter "${rf.name}" by ${ar.toFixed(4)} sq in (z overlap ${(z1 - z0).toFixed(2)} in).`, { affected: `${sh.name} / ${rf.name}` }); break; }
        }
      }
      // Round 6: individual panel checks: occurrences, open seams, opposing slope gap, evidence coverage.
      const panelEv: any[] = Array.isArray(roofEv.panels) ? roofEv.panels : [];
      const panelGeoms = sheathGeoms;
      const roofDeck: any = (model as any).deck;
      const expectedPanels = Number(roofDeck?.panelsTotal ?? (2 * Number(roofDeck?.nStrips ?? 0)));
      if (panelGeoms.length < 2) add('ROOF_PANEL_MISSING', 'Roof sheathing panel solids are missing', `Expected individual roof sheathing panel solids; found ${panelGeoms.length}.`);
      if (expectedPanels > 0 && panelGeoms.length !== expectedPanels) add('ROOF_PANEL_MISSING', 'Roof sheathing panel solid count disagrees with the panel layout', `Model expects ${expectedPanels} panel solid(s) (${roofDeck?.nStrips} per slope) but emitted geometry has ${panelGeoms.length}.`);
      if (panelEv.length && panelEv.length !== panelGeoms.length) add('ROOF_PANEL_MISSING', 'Roof panel evidence count disagrees with emitted panel solids', `roofEvidence lists ${panelEv.length} panel(s); geometry has ${panelGeoms.length}.`);
      const seenPanelSolid = new Set<string>(), seenPanelUnit = new Set<string>();
      for (const pe of panelEv) {
        if (seenPanelSolid.has(String(pe.solidId))) add('ROOF_PANEL_DUPLICATE', 'Roof panel occurrence is duplicated in evidence', `Panel solid ${pe.solidId} is referenced more than once.`, { affected: String(pe.solidId) });
        seenPanelSolid.add(String(pe.solidId));
        if (!geomById.get(pe.solidId)) add('ROOF_PANEL_MISSING', 'Declared roof panel solid is absent from geometry', `Panel ${pe.solidId} listed in roofEvidence is missing from manifest geometry.`, { affected: String(pe.solidId) });
        if (pe.unitId) {
          if (seenPanelUnit.has(String(pe.unitId))) add('ROOF_PANEL_DOUBLE_COUNTED', 'Two panel solids claim the same cut unit', `Unit ${pe.unitId} is linked to more than one panel solid.`, { affected: String(pe.unitId) });
          seenPanelUnit.add(String(pe.unitId));
          const dm = demands.find((d: any) => String(d.unitId) === String(pe.unitId));
          if (!dm) add('ROOF_PANEL_LINK', 'Roof panel unit is missing from manifest demands', `Panel unit ${pe.unitId} has no demand line.`, { affected: String(pe.unitId) });
          const pc = cuts.find((c: any) => String(c.unitId) === String(pe.unitId));
          if (!pc) add('ROOF_PANEL_LINK', 'Roof panel unit has no cut row', `Panel unit ${pe.unitId} has no scheduled cut.`, { affected: String(pe.unitId) });
          const g = geomById.get(pe.solidId);
          if (occurrenceContract && dm && pc && g) {
            const yawError = Math.abs((((Number(g.rotY ?? 0) - Number(nodePlacement.rotY ?? 0)) % 360 + 540) % 360)-180);
            if (yawError > 1e-5 || Math.abs(Number(g.rotX ?? 0)) > 1e-5 || Math.abs(Number(g.rotZ ?? 0)) > 1e-5)
              add('ROOF_PANEL_ORIENTATION','Panel orientation differs from the roof assembly', `Panel ${g.solidId}: cannot assume physical seam/backing coordinates for this orientation.`, {affected:String(g.solidId)});
            const edges = (g.profile ?? []).map((v: any, i: number, a: any[]) => Math.hypot(v[0]-a[(i+1)%a.length][0], v[1]-a[(i+1)%a.length][1]));
            const slopeLen = Math.max(...edges);
            if (dm.expectedSolidId !== g.solidId || !g.partIds.includes(dm.partId) || pc.partId !== dm.partId || dm.assignedStockId !== pc.stockId
                || !near(dm.stock.width, slopeLen, 1e-5) || !near(dm.stock.length, g.size[2], 1e-5)
                || !near(pc.dimensions.widthIn, dm.stock.width, 1e-5) || !near(pc.dimensions.lengthIn, dm.stock.length, 1e-5)
                || !near(pc.dimensions.thicknessIn ?? 0, dm.stock.thickness ?? 0, 1e-5))
              add('ROOF_PANEL_LINK', 'Panel cut, demand and physical geometry disagree', `Panel ${g.solidId}: exact stock/cut/occurrence identity or dimensions do not match emitted panel.`, { affected: String(pe.solidId) });
          }
        } else add('ROOF_PANEL_LINK', 'Roof panel solid is not linked one-to-one to a cut unit', `Panel solid ${pe.solidId} has no deterministic unit mapping.`, { affected: String(pe.solidId) });
      }
      if (expectedPanels > 0 && panelEv.length && seenPanelUnit.size !== expectedPanels) add('ROOF_PANEL_LINK', 'Roof panel units do not reconcile one-to-one with panel occurrences', `Expected ${expectedPanels} unique panel units; found ${seenPanelUnit.size}.`);
      if (roofDeck && Number.isFinite(Number(roofDeck.panelMaterialAreaSqIn)) && Number.isFinite(Number(roofDeck.coveredPlanAreaSqIn))) {
        const matA = Number(roofDeck.panelMaterialAreaSqIn), planA = Number(roofDeck.coveredPlanAreaSqIn), gapA = Number(roofDeck.seamGapAreaSqIn ?? 0);
        if (Math.abs(matA + gapA - planA) > Math.max(1, planA * 0.005)) add('ROOF_PANEL_AREA', 'Panel material, open seam area and covered plan area do not reconcile', `Panel material ${matA.toFixed(3)} + seam gap ${gapA.toFixed(3)} vs covered plan ${planA.toFixed(3)} sq in; gross plan area must not be used as net panel material.`);
        if (Number(roofDeck.panelsTotal) > 0) {
          const surfaceAreaOf = (g: any): number => {
            const pr = (g.profile ?? []) as any[]; let maxEdge = 0;
            for (let i = 0; i < pr.length; i++) { const a = pr[i], b = pr[(i + 1) % pr.length]; maxEdge = Math.max(maxEdge, Math.hypot(Number(b[0]) - Number(a[0]), Number(b[1]) - Number(a[1]))); }
            return maxEdge * Number(g.size[2]);
          };
          const perPanelMaterial = panelGeoms.reduce((sum, g) => sum + surfaceAreaOf(g), 0);
          if (Math.abs(perPanelMaterial - matA) > Math.max(1, matA * 0.01)) add('ROOF_PANEL_AREA', 'Emitted panel solids surface area disagrees with panel material area', `Emitted per-panel material area ${perPanelMaterial.toFixed(3)} sq in vs declared ${matA.toFixed(3)} sq in.`);
        }
      }
      const localCenterOfG = (g: any): [number, number, number] => { const pl = nodePlacement; const rel: [number, number, number] = [Number(g.center[0]) - Number(pl.x ?? 0), Number(g.center[1]) - Number(pl.y ?? 0), Number(g.center[2]) - Number(pl.z ?? 0)]; return rotateYLocal(rel, -Number(pl.rotY ?? 0)); };
      const panelLocalZ = new Map<any, number>();
      for (const g of panelGeoms) panelLocalZ.set(g, localCenterOfG(g)[2]);
      const panelsBySide: Record<string, any[]> = { left: [], right: [] };
      const panelSideOf = (g: any): 'left' | 'right' | null => {
        const pe = panelEv.find((p: any) => String(p.solidId) === String(g.solidId));
        if (pe) return pe.side;
        if (/\(left slope/i.test(String(g.name))) return 'left';
        if (/\(right slope/i.test(String(g.name))) return 'right';
        return null;
      };
      for (const g of panelGeoms) { const side = panelSideOf(g); if (side) panelsBySide[side].push(g); }
      for (const side of ['left', 'right'] as const) {
        const arr = panelsBySide[side].sort((a, b) => (panelLocalZ.get(a) ?? 0) - (panelLocalZ.get(b) ?? 0));
        if (occurrenceContract && arr.length) {
          const lo = (panelLocalZ.get(arr[0]) ?? 0) - arr[0].size[2]/2;
          const hi = (panelLocalZ.get(arr[arr.length-1]) ?? 0) + arr[arr.length-1].size[2]/2;
          const wallDepth = Number(roofDeck?.wallDepthIn);
          if (!near(hi-lo, Number(roofDeck?.actualRoofDepthIn), 1e-5) || !near(lo+hi, 0, 1e-5)
              || arr.length !== Number(roofDeck?.nStrips))
            add('ROOF_PANEL_SPAN','Emitted roof panel span differs from layout', `${side}: actual interval [${lo}, ${hi}], claimed depth ${roofDeck?.actualRoofDepthIn}.`);
          if (!roofEv.fabricationHold?.held && (Math.abs(hi-lo-wallDepth) > 1e-5 || Math.abs((hi-lo-wallDepth)/2 - Number(roofDeck?.requestedPerEndIn)) > 1e-5))
            add('ROOF_FABRICATION_HOLD_EVIDENCE','Unverified gable edge support was released','Actual roof panel coverage does not end at the wall edges or does not achieve the requested projection; edge support must remain held.');
        }
        for (let i = 0; i + 1 < arr.length; i++) {
          const lower = arr[i], upper = arr[i + 1];
          const zEndLower = (panelLocalZ.get(lower) ?? 0) + Number(lower.size[2]) / 2;
          const zStartUpper = (panelLocalZ.get(upper) ?? 0) - Number(upper.size[2]) / 2;
          const gap = zStartUpper - zEndLower;
          if (gap < -0.03) add('ROOF_PANEL_OVERLAP', 'Same-slope roof sheathing panels overlap or lack an open seam', `${side} panels "${lower.name}" and "${upper.name}" overlap by ${(-gap).toFixed(4)} in along the slope; an open seam is required.`, { affected: `${lower.name} / ${upper.name}` });
          else {
            const intended = Number(roofDeck?.gapIn ?? model.sheathing?.ridgeGapIn ?? 0.125);
            if (Math.abs(gap - intended) > 0.03) add('ROOF_PANEL_GAP', 'Same-slope roof sheathing seam gap differs from the declared layout', `${side} panels "${lower.name}" and "${upper.name}" are ${gap.toFixed(4)} in apart vs declared open gap ${intended.toFixed(4)} in.`, { affected: `${lower.name} / ${upper.name}` });
          }
        }
      }
      for (const a of panelsBySide.left) for (const b of panelsBySide.right) {
        const az = panelLocalZ.get(a) ?? 0, bz = panelLocalZ.get(b) ?? 0;
        const z0 = Math.max(az - a.size[2] / 2, bz - b.size[2] / 2), z1 = Math.min(az + a.size[2] / 2, bz + b.size[2] / 2);
        if (z1 - z0 <= 0.02) continue;
        const ar = intersectionAreaLocal(localPolyOfG(a), localPolyOfG(b));
        if (ar > 0.04) add('ROOF_JOINT_PENETRATION', 'Opposing roof sheathing panels overlap at the ridge', `Roof sheathing panels "${a.name}" and "${b.name}" overlap by ${ar.toFixed(4)} sq in; expected a ridge gap with plumb/square panel ends.`, { affected: 'Roof sheathing ridge gap' });
      }
      // Independently derive seam backing from actual panel edges and actual emitted rafter
      // solids on that same slope. A shifted or absent support must not be rescued by a model list.
      if (roofDeck && Array.isArray(roofDeck.seamPositionsZIn)) {
        const bad: string[] = [];
        for (const side of ['left','right'] as const) {
          const arr = panelsBySide[side].sort((a,b) => panelLocalZ.get(a)! - panelLocalZ.get(b)!);
          const support = rafterGeoms.filter(g => new RegExp('s-rafter-' + (side === 'left' ? 'l' : 'r') + '-[0-9]+$').test(String(g.solidId)));
          for (let i = 0; i + 1 < arr.length; i++) {
            const lowerEdge = panelLocalZ.get(arr[i])! + Number(arr[i].size[2]) / 2;
            const upperEdge = panelLocalZ.get(arr[i+1])! - Number(arr[i+1].size[2]) / 2;
            const backed = support.some(g => {
              const z = localCenterOfG(g)[2], half = Number(g.size[2]) / 2;
              return z - half <= lowerEdge + 1e-5 && z + half >= upperEdge - 1e-5;
            });
            if (!backed) bad.push(side + ' seam z=' + ((lowerEdge + upperEdge) / 2).toFixed(4));
          }
        }
        if (bad.length) add('ROOF_SEAM_BACKING', 'One or more roof panel seams are not backed by a rafter', `${bad.length} slope seam(s) lack a physical rafter covering both panel edges; first ${bad[0]}. Provide actual support or adjust framing. This is a readiness hold, not automatically a pass.`, { affected: 'Roof sheathing seams' }, 'warning');
        if (occurrenceContract && bad.length && !roofEv.fabricationHold?.held)
          add('ROOF_FABRICATION_HOLD_EVIDENCE', 'Unbacked seam was released for fabrication', 'Measured panel edges lack physical supports; the packet must remain on hold.');
      }
      // Round 6: installed finite-face contact for every rafter/ridge-ply pair (all stations, Z overlap, area and gap).
      const installedIssues: string[] = [];
      const rafterInstancesAll: any[] = [];
      for (const inst of instsAll) {
        const g: any = geomById.get(inst.solidId);
        if (!g) continue;
        rafterInstancesAll.push({ inst, g });
      }
      if (rafterInstancesAll.length && ridgePlyInfo.length) {
        const reqPlumbLocal = Number(model.rafter?.plumbFaceLengthIn ?? (Number(model.rafter?.depthIn ?? 5.5) / Math.cos((Number(model.pitchRisePerRun ?? 0) / 12 === 0 ? 0 : Math.atan(Number(model.pitchRisePerRun ?? 0) / 12)))));
        let minArea = Infinity; let maxGap = 0; let contactOk = true;
        for (const { inst, g } of rafterInstancesAll) {
          const side = inst.side as 'left' | 'right';
          if (Math.abs(Number(g.rotX ?? 0)) > 0.05 || Math.abs(Number(g.rotZ ?? 0)) > 0.05) { add('ROOF_INSTALLED_CONTACT_UNVERIFIED', 'Rafter solid is rotated out of the transverse plane; contact cannot be verified', `Rafter ${g.name} (${g.solidId}) has rotX=${Number(g.rotX ?? 0)} rotZ=${Number(g.rotZ ?? 0)}; only assemblies rotated about the vertical (Y) axis are supported by the reduced finite-face check.`, { affected: String(g.solidId) }); contactOk = false; installedIssues.push('rotated-rafter'); continue; }
          const pl = nodePlacement;
          const relC: [number, number, number] = [g.center[0] - Number(pl.x ?? 0), g.center[1] - Number(pl.y ?? 0), g.center[2] - Number(pl.z ?? 0)];
          const lc = rotateYLocal(relC, -Number(pl.rotY ?? 0));
          const ply = [...ridgePlyInfo].sort((a,b) => side === 'left' ? a.localCenter[0]-b.localCenter[0] : b.localCenter[0]-a.localCenter[0])[0];
          const ridgeZMin = ply.localCenter[2] - Number(ply.solid.size[2])/2;
          const ridgeZMax = ply.localCenter[2] + Number(ply.solid.size[2])/2;
          const halfZ = Number(g.size[2]) / 2;
          const rz0 = lc[2] - halfZ, rz1 = lc[2] + halfZ;
          const overlapZ = Math.max(0, Math.min(rz1, ridgeZMax) - Math.max(rz0, ridgeZMin));
          const poly = ((g.profile ?? []) as any[]).map(([px, py]) => [lc[0] + Number(px), lc[1] + Number(py)] as [number, number]);
          if (poly.length < 3) { add('ROOF_PROFILE_MISMATCH', 'Rafter solid has no finished prism profile for installed contact check', `Rafter ${g.name} (${g.solidId}) is not a prism with profile.`, { affected: String(g.solidId) }); contactOk = false; installedIssues.push('missing-profile'); continue; }
          const extremeX = side === 'left' ? Math.max(...poly.map((p) => p[0])) : Math.min(...poly.map((p) => p[0]));
          const expectedFace = ply.localCenter[0] + (side === 'left' ? -1 : 1) * Number(ply.solid.size[0])/2;
          const faceGap = side === 'left' ? expectedFace - extremeX : extremeX - expectedFace; // + gap, - penetration
          if (Math.abs(faceGap) > 0.03) {
            maxGap = Math.max(maxGap, Math.abs(faceGap));
            if (faceGap > 0) add('ROOF_JOINT_GAP', 'Installed rafter face does not reach the ridge ply face', `${side} rafter ${g.name} (z=${lc[2].toFixed(3)}) ends ${faceGap.toFixed(4)} in short of ridge face x=${expectedFace.toFixed(3)} (installed solid, not just declared profile).`, { affected: String(g.solidId) });
            else add('ROOF_JOINT_PENETRATION', 'Installed rafter penetrates the ridge ply face', `${side} rafter ${g.name} (z=${lc[2].toFixed(3)}) crosses ridge face x=${expectedFace.toFixed(3)} by ${(-faceGap).toFixed(4)} in.`, { affected: String(g.solidId) });
            contactOk = false; installedIssues.push(`face-gap:${side}:${faceGap.toFixed(4)}`);
          }
          // face contact along Y at x=expectedFace
          const faceYs: number[] = [];
          const xTol = 1e-5;
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const da = a[0] - expectedFace, db = b[0] - expectedFace;
            if (Math.abs(da) <= xTol) faceYs.push(a[1]);
            if (Math.abs(db) <= xTol) faceYs.push(b[1]);
            if (Math.abs(da) > xTol && Math.abs(db) > xTol && da * db < 0) { const tt = da / (da - db); faceYs.push(a[1] + tt * (b[1] - a[1])); }
          }
          const yMin = faceYs.length ? Math.min(...faceYs) : NaN, yMax = faceYs.length ? Math.max(...faceYs) : NaN;
          const ridgeYL = ply.localCenter[1] - Number(ply.solid.size[1])/2;
          const ridgeYU = ply.localCenter[1] + Number(ply.solid.size[1])/2;
          const contactDepth = Number.isFinite(yMin) ? Math.max(0, Math.min(yMax, ridgeYU) - Math.max(yMin, ridgeYL)) : 0;
          const area = contactDepth * overlapZ;
          minArea = Math.min(minArea, area);
          if (overlapZ < Number(g.size[2]) - 0.03) {
            add('ROOF_JOINT_CONTACT_PARTIAL', 'Rafter bears on the ridge only over part of its width (Z)', `${side} rafter ${g.name} (z=${lc[2].toFixed(3)}) overlaps the ridge length by ${overlapZ.toFixed(4)} in of ${Number(g.size[2]).toFixed(3)} in width; partial contact reduces bearing area and leaves unsupported fibers.`, { affected: String(g.solidId) });
            contactOk = false; installedIssues.push(`partial-z:${side}:${overlapZ.toFixed(4)}`);
          }
          if (contactDepth <= 0.02) {
            add('ROOF_PHANTOM_BEARING', 'Installed rafter face has no physical bearing on the ridge ply', `${side} rafter ${g.name} face range [${Number.isFinite(yMin) ? yMin.toFixed(3) : 'none'}, ${Number.isFinite(yMax) ? yMax.toFixed(3) : 'none'}] does not overlap ridge face range [${ridgeYL.toFixed(3)}, ${ridgeYU.toFixed(3)}]; zero bearing area.`, { affected: String(g.solidId) });
            contactOk = false; installedIssues.push(`no-bearing:${side}`);
          } else if (contactDepth < reqPlumbLocal - 1e-5) {
            const ratio = contactDepth / Math.max(reqPlumbLocal, 1e-6);
            add('ROOF_RIDGE_FACE_INSUFFICIENT', 'Installed ridge face covers less than the rafter plumb face', `${side} rafter ${g.name}: measured contact depth ${contactDepth.toFixed(3)} in over ${overlapZ.toFixed(3)} in width = ${area.toFixed(3)} sq in vs required plumb face ${reqPlumbLocal.toFixed(3)} in at full width (${(ratio * 100).toFixed(1)}% depth contact); installed solid measurement.`, { affected: String(g.solidId) }, ratio < 0.5 ? 'error' : 'warning');
            contactOk = false; installedIssues.push(`short-face:${side}:${contactDepth.toFixed(4)}`);
            if (occurrenceContract && !roofEv.fabricationHold?.held) add('ROOF_FABRICATION_HOLD_EVIDENCE', 'Short ridge face was released for fabrication', 'Actual contact below full plumb face is an ordering/cutting hold.', {affected:String(g.solidId)});
          }
          // volumetric penetration against each ridge ply
          for (const rp of ridgePlyInfo) {
            const vol = intersectionAreaLocal(poly, rp.poly) * Math.max(0, Math.min(rz1, rp.localCenter[2] + rp.solid.size[2] / 2) - Math.max(rz0, rp.localCenter[2] - rp.solid.size[2] / 2));
            if (vol > 0.05) { add('ROOF_JOINT_PENETRATION', 'Installed rafter volume penetrates a ridge ply', `${side} rafter ${g.name} overlaps ridge ply ${rp.plyIndex} by ${vol.toFixed(4)} cu in (finite-face/volume check).`, { affected: String(g.solidId) }); contactOk = false; installedIssues.push(`penetration:${side}`); }
          }
        }
        const anyInstalledErr = issues.some((i) => i.severity === 'error' && i.code.startsWith('ROOF_') && (i.affected === 'Rafter/ridge installed contact' || (i.message ?? '').includes('installed solid')));
        if (!anyInstalledErr) {
          const declRatio = Number(model.ridge?.contactRatio ?? 1);
          const reqP = Number(model.rafter?.plumbFaceLengthIn ?? 5.5);
          const measuredRatio = Number.isFinite(minArea) && reqP > 0 && rafterInstancesAll.length ? Math.min(1, (minArea / Number(model.rafter?.thicknessIn ?? 1.5)) / reqP) : 0;
          if (declRatio > measuredRatio + 0.03) add('ROOF_PHANTOM_BEARING', 'Declared ridge contact exceeds installed finite-face contact', `roofEvidence declares contact ratio ${(declRatio * 100).toFixed(1)}% but worst installed rafter contact area is ${Number.isFinite(minArea) ? minArea.toFixed(3) : '0'} sq in (${(measuredRatio * 100).toFixed(1)}% of full plumb face area ${(reqP * Number(model.rafter?.thicknessIn ?? 1.5)).toFixed(3)} sq in).`, { affected: 'Ridge face contact' });
        }
        void contactOk; void maxGap; void installedIssues;
      }
    } else if (nativeV2 && hasRoofParts) {
      add('ROOF_JOINT_EVIDENCE_MISSING', 'Roof joint and finished-profile evidence is absent', 'This v2 packet has roof rafter/ridge solids but no roofEvidence block; rafter profiles, cut sequence and joint bearing are UNVERIFIED (not a pass).', { affected: 'Roof joint evidence' }, 'warning');
    }
  }

  // ----- Independent replay of typed composed occurrences / attachment placements -----
  if(nativeV2&&project){
    const composed=auditComposedAssemblyRecords(project,m);
    if(composed.checked||composed.issues.length)journal('geometry.composed-frozen-source-replay');
    issues.push(...composed.issues);
  }

  // ----- Rear window independent installed-opening check -----
  const windowIssues = auditInstalledRearWindows(project, geometry, hardware);
  if (windowIssues.length) journal('geometry.window-installed-opening');
  issues.push(...windowIssues);

  // ----- Cross-reference totals by part -----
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
        'Sheet/board cut order is checked for fit, overlap, kerf and trim. In v2 packets sheetCutPlans is replayed as full straight cuts with kerf bands and trim cuts; saw-table support, blade condition, clamp access and operator skill are not simulated. v1 packets have no cut plans, so that check is skipped.',
        'Composed source replay checks typed occurrence axes, positions, attachment geometry and prerequisites; it does not establish physical bearing, connection capacity or continuous motion clearance.',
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

/** Independent replay of a full-straight-cut (guillotine) sheet plan with no imports from generator modules. */
function replaySheetGuillotineLocal(stock: { widthIn: number; lengthIn: number }, placements: Array<{ itemId: string; x: number; y: number; w: number; h: number }>, plan: any): string[] {
  const errors: string[] = [];
  const boxes = new Map<string, { itemId: string; x: number; y: number; w: number; h: number }>();
  for (const p of placements) boxes.set(p.itemId, p);
  const sameReg = (a: any, b: any) => !!a && !!b && Math.abs(a.x - b.x) <= 0.02 && Math.abs(a.y - b.y) <= 0.02 && Math.abs(a.w - b.w) <= 0.02 && Math.abs(a.h - b.h) <= 0.02;
  const sameIds = (a: string[], b: string[]) => { if (a.length !== b.length) return false; const sa = [...a].sort(); const sb = [...b].sort(); return sa.every((v, i) => v === sb[i]); };
  interface Active { region: { x: number; y: number; w: number; h: number }; pieceIds: string[]; }
  let active: Active[] = [{ region: { x: 0, y: 0, w: stock.widthIn, h: stock.lengthIn }, pieceIds: [...boxes.keys()] }];
  const k = Number(plan.kerfIn);
  if (!Number.isFinite(k) || k < -1e-6) return ['Sheet cut plan has an invalid kerf.'];
  for (const st of (Array.isArray(plan.cuts) ? plan.cuts : []) as any[]) {
    const idsA: string[] = Array.isArray(st.pieceIdsA) ? st.pieceIdsA : [];
    const idsB: string[] = Array.isArray(st.pieceIdsB) ? st.pieceIdsB : [];
    const idx = active.findIndex((a) => sameReg(a.region, st.regionBefore) && sameIds(a.pieceIds, [...idsA, ...idsB]));
    if (idx < 0) { errors.push(`Cut ${String(st.order)}: the remaining piece does not match any active piece/list.`); continue; }
    const reg = active[idx].region;
    const axis = st.axis === 'horizontal' ? 'horizontal' : 'vertical';
    const startKey = axis === 'vertical' ? 'x' : 'y'; const sizeKey = axis === 'vertical' ? 'w' : 'h';
    const bandStart = Number(st.cutStartIn), bandEnd = bandStart + k;
    if (!Number.isFinite(bandStart) || bandStart < reg[startKey] - 0.02 || bandEnd > reg[startKey] + reg[sizeKey] + 0.02) { errors.push(`Cut ${String(st.order)}: kerf band lies outside the remaining piece.`); continue; }
    const low: any = axis === 'vertical' ? { x: reg.x, y: reg.y, w: bandStart - reg.x, h: reg.h } : { x: reg.x, y: reg.y, w: reg.w, h: bandStart - reg.y };
    const high: any = axis === 'vertical' ? { x: bandEnd, y: reg.y, w: reg.x + reg.w - bandEnd, h: reg.h } : { x: reg.x, y: bandEnd, w: reg.w, h: reg.y + reg.h - bandEnd };
    const a = st.regionAfterA, b = st.regionAfterB;
    const partitionOk = (sameReg(a, low) && (!b || sameReg(b, high))) || (sameReg(a, high) && (!b || sameReg(b, low)));
    if (!partitionOk) errors.push(`Cut ${String(st.order)}: reported sub-pieces do not add up to the piece being cut.`);
    for (const id of [...idsA, ...idsB]) {
      const p = boxes.get(id);
      if (!p) { errors.push(`Cut ${String(st.order)}: unknown cut unit ${id}.`); continue; }
      const crosses = axis === 'vertical' ? (p.x < bandEnd - 0.011 && p.x + p.w > bandStart + 0.011) : (p.y < bandEnd - 0.011 && p.y + p.h > bandStart + 0.011);
      if (crosses) errors.push(`Cut ${String(st.order)}: the kerf band cuts through unit ${id}.`);
    }
    const next: Active[] = [];
    if (idsA.length > 0 && a && a.w > 1e-4 && a.h > 1e-4) next.push({ region: a, pieceIds: [...idsA] });
    if (idsB.length > 0 && b && b.w > 1e-4 && b.h > 1e-4) next.push({ region: b, pieceIds: [...idsB] });
    active.splice(idx, 1, ...next);
    if (errors.length) break;
  }
  if (errors.length === 0) {
    const covered = new Set<string>();
    for (const a of active) {
      if (a.pieceIds.length !== 1) { errors.push(`After the last cut, ${a.pieceIds.length} units remain together in one piece.`); continue; }
      const p = boxes.get(a.pieceIds[0]);
      if (!p) continue;
      covered.add(a.pieceIds[0]);
      if (Math.abs(a.region.x - p.x) > 0.02 || Math.abs(a.region.y - p.y) > 0.02 || Math.abs(a.region.w - p.w) > 0.02 || Math.abs(a.region.h - p.h) > 0.02) errors.push(`Unit ${a.pieceIds[0]} is not isolated at its finished size.`);
    }
    for (const id of boxes.keys()) if (!covered.has(id)) errors.push(`Unit ${id} is not produced by this cut sequence.`);
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Round 5 independent roof helpers (do not import generator geometry code)
// ---------------------------------------------------------------------------
function polyAreaLocal(poly: Array<[number, number]>): number {
  let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2;
}
function closeRingLocal(poly: Array<[number, number]>): number[][] { const out = poly.map((p) => [p[0], p[1]]); if (out.length && (Math.abs(out[0][0] - out[out.length - 1][0]) > 1e-9 || Math.abs(out[0][1] - out[out.length - 1][1]) > 1e-9)) out.push([out[0][0], out[0][1]]); return out; }
function ringAreaClosedLocal(ring: number[][]): number { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; }
function multiAreaLocal(mp: any): number { let total = 0; for (const poly of mp ?? []) { if (!Array.isArray(poly) || !poly.length) continue; total += Math.abs(ringAreaClosedLocal(poly[0])); for (let h = 1; h < poly.length; h++) total -= Math.abs(ringAreaClosedLocal(poly[h])); } return Math.max(0, total); }
function intersectionAreaLocal(a: Array<[number, number]>, b: Array<[number, number]>): number {
  if (!a || !b || a.length < 3 || b.length < 3) return 0;
  try { return multiAreaLocal(pc.intersection([closeRingLocal(a)], [closeRingLocal(b)])); } catch { return NaN; }
}
function xorAreaLocal(a: Array<[number, number]>, b: Array<[number, number]>): number {
  if (!a || !b || a.length < 3 || b.length < 3) return NaN;
  try { return multiAreaLocal(pc.xor([closeRingLocal(a)], [closeRingLocal(b)])); } catch { return NaN; }
}
function rotateYLocal(p: [number, number, number], deg: number): [number, number, number] {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
/** Replay a rafter blank minus ordered stock-local waste polygons (independent of generator). */
function replayStockCutsIndependent(blank: any[], cuts: any[]): { polygon: Array<[number, number]> | null; error?: string; removedAreaSqIn: number } {
  let cur: Array<[number, number]> = (blank ?? []).map((p: any) => [Number(p[0]), Number(p[1])]);
  if (cur.length < 3) return { polygon: null, error: 'Blank polygon has fewer than 3 points.', removedAreaSqIn: 0 };
  if (polyAreaLocal(cur) < 0) cur = [...cur].reverse();
  let removed = 0;
  let expectedOrder = 1;
  for (const c of (Array.isArray(cuts) ? cuts : [])) {
    if (Number(c.order) !== expectedOrder) return { polygon: null, error: `Cut order is not sequential at operation ${String(c.id)} (expected ${expectedOrder}, got ${String(c.order)}).`, removedAreaSqIn: removed };
    expectedOrder++;
    const wp: Array<[number, number]> = Array.isArray(c.wastePolygon) ? c.wastePolygon.map((p: any) => [Number(p[0]), Number(p[1])]) : [];
    if (!wp.length || Math.abs(polyAreaLocal(wp)) < 1e-10) continue;
    let res: any;
    try { res = pc.difference([closeRingLocal(cur)], [closeRingLocal(wp)]); } catch (e) { return { polygon: null, error: `Cut ${String(c.id)} boolean failed: ${e instanceof Error ? e.message : String(e)}`, removedAreaSqIn: removed }; }
    const polys = (res ?? []).filter((p: any) => Array.isArray(p) && p.length);
    if (!polys.length) return { polygon: null, error: `Cut ${String(c.id)} removed the entire blank.`, removedAreaSqIn: removed };
    if (polys.length > 1) return { polygon: null, error: `Cut ${String(c.id)} split the remaining blank into ${polys.length} pieces.`, removedAreaSqIn: removed };
    if (polys[0].length > 1) return { polygon: null, error: `Cut ${String(c.id)} left an internal void.`, removedAreaSqIn: removed };
    const ring = polys[0][0].map((p: any) => [Number(p[0]), Number(p[1])] as [number, number]);
    const areaBefore = Math.abs(polyAreaLocal(cur));
    const nextRing = ring.length > 1 && Math.abs(ring[0][0] - ring[ring.length - 1][0]) < 1e-9 && Math.abs(ring[0][1] - ring[ring.length - 1][1]) < 1e-9 ? ring.slice(0, -1) : ring;
    const areaAfter = Math.abs(polyAreaLocal(nextRing));
    removed += Math.max(0, areaBefore - areaAfter);
    cur = polyAreaLocal(nextRing) < 0 ? [...nextRing].reverse() : nextRing;
  }
  return { polygon: cur, removedAreaSqIn: removed };
}
