/**
 * Per-cut-unit → modelled solid traceability.
 *
 * A part definition can produce several identical instances (for example a two-layer worktop
 * uses one cut part with qty 2 and two modelled solids). In that case the k-th cut unit maps to
 * the k-th solid in deterministic scene order. When the counts differ we never invent a one-to-one
 * mapping: the unit is flagged ambiguous and only its associated solids are shown secondarily.
 */
import type { Analysis } from './types';

export interface PartUnitMapping {
  partId: string;
  qty: number;
  /** 'deterministic-order' means solid count equals unit count and index k maps to solid k. */
  method: 'deterministic-order' | 'ambiguous' | 'missing-geometry';
  relatedSolidIds: string[];
  /** unitId -> actual solid ids; empty when geometry is missing. */
  unitToSolid: Record<string, string[]>;
  note: string;
}

export function unitIdFor(partId: string, index: number): string {
  return `${partId}#${index}`;
}

export function partIdFromUnit(unitId: string): string {
  const i = unitId.lastIndexOf('#');
  return i >= 0 ? unitId.slice(0, i) : unitId;
}

export function unitIndexFromUnit(unitId: string): number {
  const i = unitId.lastIndexOf('#');
  const n = i >= 0 ? Number(unitId.slice(i + 1)) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

/**
 * Deterministic mapping for every part in the scene. Solids are sorted by their stable full id;
 * cut units use the allocator's `${partId}#k` ids (k = 1..qty).
 */
export function buildPartUnitMappings(analysis: Analysis): Record<string, PartUnitMapping> {
  const out: Record<string, PartUnitMapping> = {};
  for (const part of analysis.scene.parts) {
    const qty = Math.max(0, Math.round(part.qty));
    const related = analysis.scene.solids.filter((s) => s.partIds.includes(part.id)).map((s) => s.id).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const unitToSolid: Record<string, string[]> = {};
    let method: PartUnitMapping['method'];
    let note: string;
    if (qty === 0) {
      method = 'missing-geometry';
      note = 'Part has zero required units.';
    } else if (related.length === 0) {
      method = 'missing-geometry';
      for (let k = 1; k <= qty; k++) unitToSolid[unitIdFor(part.id, k)] = [];
      note = 'No modelled solid is linked to this part; selection cannot highlight geometry.';
    } else if (related.length === qty) {
      method = 'deterministic-order';
      for (let k = 1; k <= qty; k++) unitToSolid[unitIdFor(part.id, k)] = [related[k - 1]];
      note = `Unit k maps to solid k in stable scene order (${qty} unit${qty === 1 ? '' : 's'} = ${related.length} solid${related.length === 1 ? '' : 's'}).`;
    } else {
      method = 'ambiguous';
      for (let k = 1; k <= qty; k++) unitToSolid[unitIdFor(part.id, k)] = [...related];
      note = `${qty} cut unit(s) share ${related.length} modelled solid(s); a unique one-to-one map is not proven, so selecting a unit highlights all associated solids as related only.`;
    }
    out[part.id] = { partId: part.id, qty, method, relatedSolidIds: related, unitToSolid, note };
  }
  return out;
}

/** Resolve a unit id to the actual solid ids that should be highlighted. */
export function solidsForUnit(mappings: Record<string, PartUnitMapping>, unitId: string): { solidIds: string[]; method: PartUnitMapping['method'] | 'unknown'; note: string; partId: string } {
  const partId = partIdFromUnit(unitId);
  const m = mappings[partId];
  if (!m) return { solidIds: [], method: 'unknown', note: 'No part definition found for this cut unit.', partId };
  return { solidIds: m.unitToSolid[unitId] ?? m.relatedSolidIds, method: m.method, note: m.note, partId };
}
