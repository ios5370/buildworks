/**
 * Alternative explorer and non-committing what-if previews.
 * Each alternative is applied to a clone through the same typed operations as chat/UI,
 * re-analysed in full, and compared with the current revision. Nothing is committed here.
 */
import type { Analysis, InventoryItem, Project, PurchaseCatalogItem } from './types';
import { applyOperations, OperationError, type Operation, type OperationContext } from './operations';
import { analyzeProject } from './analyze';
import { diffStates } from './diff';

export interface AlternativeResult {
  id: string;
  title: string;
  summary: string;
  category: 'design' | 'connection' | 'finish' | 'tool' | 'store' | 'finish-layers';
  recommended?: boolean;
  commitLabel: string;
  operations: Operation[];
  changes: string[];
  preview: Project;
  analysis: Analysis;
  diff: ReturnType<typeof diffStates>;
  comparison: {
    errors: number;
    warnings: number;
    fieldSheetCuts: number;
    sheetRips: number;
    purchaseSubtotal: number;
    grandTotal: number;
    knownDelta: number;
    unknownPriceLines: number;
    unknownDelta: boolean;
    unavailableCount: number;
    checkoutComplete: boolean;
    hoursNote?: string;
  };
  tradeoffs: {
    unchanged: string[];
    harder: string[];
    irreversibleNext: string[];
    measureNow: string[];
    locksPreserved: boolean;
  };
  notes: string[];
}

export interface PreviewResult {
  project: Project;
  analysis: Analysis;
  changes: string[];
  added?: { nodeId?: string; objectId?: string; libraryItemId?: string };
  diff: ReturnType<typeof diffStates>;
}

/** Apply operations to a clone and analyse; used for previews, alternatives and the server preview token. */
export function computePreview(project: Project, analysis: Analysis, operations: Operation[], ctx: OperationContext): PreviewResult {
  const applied = applyOperations(project, operations, ctx);
  const nextAnalysis = analyzeProject(applied.project, ctx.inventory ?? [], ctx.catalog ?? []);
  const diff = diffStates({ project, analysis }, { project: applied.project, analysis: nextAnalysis });
  return { project: applied.project, analysis: nextAnalysis, changes: applied.changes, added: applied.added, diff };
}

function moneyKnown(a: Analysis): { subtotal: number; grand: number; unknownLines: number; unavailable: number; complete: boolean } {
  const lines = a.inventory.purchases;
  const unknownLines = lines.filter((l) => l.packsToBuy>0&&(l.unitPrice === null || l.unitPrice === undefined)).length;
  const unavailable = lines.filter((l) => l.availability === 'unavailable').length;
  return { subtotal: a.inventory.totals.purchaseSubtotal, grand: a.inventory.totals.grandTotal, unknownLines, unavailable, complete: unknownLines === 0 && unavailable === 0 && a.inventory.unmakeable.length === 0 };
}

function makeAlternative(
  id: string,
  title: string,
  summary: string,
  category: AlternativeResult['category'],
  commitLabel: string,
  operations: Operation[],
  project: Project,
  analysis: Analysis,
  ctx: OperationContext,
  tradeoffs: Partial<AlternativeResult['tradeoffs']> & { harder?: string[]; irreversibleNext?: string[]; measureNow?: string[]; unchanged?: string[] },
  notes: string[] = [],
): AlternativeResult | null {
  try {
    const preview = computePreview(project, analysis, operations, ctx);
    const live = moneyKnown(analysis);
    const alt = moneyKnown(preview.analysis);
    const unknownDelta = !live.complete || !alt.complete;
    return {
      id,
      title,
      summary,
      category,
      commitLabel,
      operations,
      changes: preview.changes,
      preview: preview.project,
      analysis: preview.analysis,
      diff: preview.diff,
      comparison: {
        errors: preview.analysis.counts.errors,
        warnings: preview.analysis.counts.warnings,
        fieldSheetCuts: preview.analysis.cutExceptions.totalFieldSheetCuts,
        sheetRips: preview.analysis.cutExceptions.ripSheet,
        purchaseSubtotal: alt.subtotal,
        grandTotal: alt.grand,
        knownDelta: Math.round((alt.grand - live.grand) * 100) / 100,
        unknownPriceLines: alt.unknownLines,
        unknownDelta,
        unavailableCount: alt.unavailable,
        checkoutComplete: alt.complete && live.complete,
      },
      tradeoffs: {
        unchanged: tradeoffs.unchanged ?? [],
        harder: tradeoffs.harder ?? [],
        irreversibleNext: tradeoffs.irreversibleNext ?? [],
        measureNow: tradeoffs.measureNow ?? [],
        locksPreserved: project.locked===preview.project.locked &&
          project.constraints.filter(c=>c.kind==='hard').every(c=>{const n=preview.project.constraints.find(x=>x.id===c.id);return !!n&&n.kind==='hard'&&n.key===c.key&&JSON.stringify(n.value)===JSON.stringify(c.value);}) &&
          (!project.shed.noRips || preview.project.shed.noRips) &&
          (!project.shed.requireOwnedTools || preview.project.shed.requireOwnedTools) &&
          (project.shed.sheetCutPolicy!=='hard-zero'||preview.project.shed.sheetCutPolicy==='hard-zero') &&
          JSON.stringify(project.buildUp?.locks??null)===JSON.stringify(preview.project.buildUp?.locks??null),
      },
      notes,
    };
  } catch (err) {
    if (err instanceof OperationError) return null;
    return null;
  }
}

export function generateAlternatives(project: Project, analysis: Analysis, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): AlternativeResult[] {
  const ctx: OperationContext = { library: [], catalog, inventory };
  const out: AlternativeResult[] = [];
  const locks = project.constraints.filter((c) => c.kind === 'hard').map((c) => c.label);

  // ---------- Shed candidate alternatives ----------
  if (analysis.shed && analysis.shed.candidates.length) {
    const s = analysis.shed;
    const ids = [s.feasibleRankings.fewestFieldCuts, s.feasibleRankings.lowestPurchaseCost, s.feasibleRankings.greatestUsableArea].filter(Boolean);
    const picks: typeof s.candidates = [];
    for (const id of ids) { const c = s.candidates.find((x) => x.id === id); if (c && !picks.some((p) => p.id === c.id)) picks.push(c); }
    for (const c of picks.slice(0, 3)) {
      const badges = [s.feasibleRankings.fewestFieldCuts === c.id ? 'fewest field cuts' : '', s.feasibleRankings.lowestPurchaseCost === c.id ? 'lowest fully priced estimated basket' : '', s.feasibleRankings.greatestUsableArea === c.id ? 'greatest usable area' : ''].filter(Boolean).join(', ');
      const alt = makeAlternative(
        `shed-${c.id}`,
        `${c.label} — ${badges || 'feasible candidate'}`,
        `Apply the bounded-solver candidate ${c.label}: ${c.score.fieldCuts} field-cut sheet parts, ${c.score.sheetRips} rip(s), ${c.score.costComplete===false?'known subtotal (incomplete prices)':'estimated checkout'} $${c.score.purchaseCost.toFixed(2)}, ${c.score.usableAreaSqFt} sq ft floor area.`,
        'design',
        `Apply shed candidate ${c.label}`,
        [{ op: 'applyShedCandidate', params: c.params }],
        project, analysis, ctx,
        {
          unchanged: ['Shop inventory', 'Existing scenario constraints and hard rules', `Catalog snapshot (revision ${project.revisionNumber})`],
          harder: c.score.sheetRips > 0 ? ['Sheet rips require a table saw/track saw or explicit store cuts'] : [],
          irreversibleNext: ['Once sheets are cut to this footprint, changing dimensions wastes material; confirm the pad and door location first.'],
          measureNow: ['Pad footprint and diagonal', 'Door approach and swing clearance', 'Available vehicle/transport route for sheets and long lumber'],
        },
        [c.notes[0] ?? '', ...c.softViolations].filter(Boolean),
      );
      if (alt) { alt.recommended = s.feasibleRankings.fewestFieldCuts === c.id; out.push(alt); }
    }
  }

  // ---------- Store-cut / tool-access alternative ----------
  const hasShed = project.design.nodes.some((n) => n.kind === 'component' && n.type === 'shed.gable');
  if (hasShed) {
    const unaddressedRips = analysis.cutExceptions.ripSheet - (project.shed.allowSupplierCuts ? Math.max(0, project.shed.maxSupplierCuts ?? 0) : 0);
    if (unaddressedRips > 0) {
      const ops: Operation[] = [{ op: 'setShedConstraints', patch: { allowSupplierCuts: true, maxSupplierCuts: Math.min(analysis.cutExceptions.ripSheet, 2) } }];
      const alt = makeAlternative(
        'shed-store-cuts',
        'Outsource up to 2 straight panel-saw cuts (keep field no-rip rule)',
        `${analysis.cutExceptions.ripSheet} rip part(s) are flagged. With a store straight-cut allowance of 2, the rip parts are explicitly outsourced (planned $5/cut fee), the field no-rip rule stays hard, and an 8×10 or similar candidate may become feasible. Store service capability, precision, cost and stock are NOT confirmed.`,
        'store',
        'Allow up to 2 store straight cuts',
        ops,
        project, analysis, ctx,
        {
          unchanged: ['Field no-rip constraint', 'Cut list and geometry (rips are explicitly assigned to the store, not removed)', 'Shop inventory usage'],
          harder: ['Store panel-saw cuts must be ordered/verified at the store; panel-saw precision and sheet-size limits are unknown.'],
          irreversibleNext: ['Once you accept store cuts, the cutting plan depends on the store actually making them accurately; have a fallback or borrow a rip-capable saw.'],
          measureNow: ['Confirm your store\'s panel-saw service, maximum sheet size, cut count limit and price before relying on it.'],
        },
        ['Planning assumption: $5 per straight cut. Confirm with your local store; no store stock or service is queried live.'],
      );
      if (alt) out.push(alt);
    } else if (project.shed.allowSupplierCuts) {
      const alt = makeAlternative(
        'shed-no-store-cuts',
        'Field cuts only (no store straight-cut allowance)',
        'Set store straight cuts to 0 and keep the no-rip rule hard. The fee line disappears; any 8×10-style rip layout will show an explicit violation again.',
        'tool',
        'No store cuts — field cuts only',
        [{ op: 'setShedConstraints', patch: { allowSupplierCuts: false, maxSupplierCuts: 0 } }],
        project, analysis, ctx,
        { unchanged: ['Geometry', 'Hard no-rip field rule', 'Shop inventory'] },
      );
      if (alt) out.push(alt);
    }
    const missing = analysis.toolReport.missing;
    if (missing.length > 0 && project.shed.requireOwnedTools) {
      const alt = makeAlternative(
        'shed-borrow-missing-tools',
        'Allow a plan that requires borrowing or renting tools (keep ownership factual)',
        `Relax only the owned-tools-only rule; missing tools (${missing.join(', ')}) remain required and unowned. The no-rip rule stays unchanged. Rental/acquisition and cost require independent confirmation.`,
        'tool',
        `Borrow/rent: ${missing.join(', ')}`,
        [{ op: 'acceptRelaxation', key:'owned-tools', label:'Explicitly permit borrowed/rented tools; retain actual owned-tool list' }],
        project, analysis, ctx,
        {
          unchanged: ['Geometry, sheet layout and no-rip rule', 'Purchase lines (no tool purchase assumed)'],
          harder: ['Requires getting the tool before the cut day; confirm blade/guide availability.'],
          irreversibleNext: ['Do not cut sheets until the borrowed tool is physically on site; a dull or misadjusted saw can ruin a sheet.'],
          measureNow: ['Saw blade condition, rip capacity and guide availability'],
        },
        ['Borrow/rental cost and return window are unknown and excluded; no purchase is assumed.'],
      );
      if (alt) out.push(alt);
    }
  }

  // ---------- Workbench caster alternatives ----------
  const bench = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'workbench.modular');
  if (bench) {
    const curCaster = String(bench.params.casterType ?? 'none');
    const hasFixture = inventory.some(i=>i.kind==='item'&&i.itemKey==='caster-4.5in-owned'&&i.qty>=1);
    const opts = [...(hasFixture?['4.5in-owned']:[]), '4in', '5in-heavy'].filter((x) => x !== curCaster);
    for (const opt of opts) {
      const label = opt === '4.5in-owned' ? 'Compare the 4.5 in caster set in listed shop inventory (verify actual set)' : opt === '4in' ? 'Use a 4 in caster set' : 'Use a heavier 5 in caster set';
      const alt = makeAlternative(
        `bench-caster-${opt}`,
        label,
        `Change only the caster option on "${bench.name}" while keeping the requested finished height (${bench.params.height ?? '?'} in), replaceable top and bay layout. Storage clearance, caster capacity, envelopes and transport are rechecked.`,
        'tool',
        `Set caster option to ${opt}`,
        [{ op: 'setNodeParam', nodeId: bench.id, key: 'casterType', value: opt }],
        project, analysis, ctx,
        {
          unchanged: [`Finished top height request (${String(bench.params.height)} in)`, 'Bay layout and tote dimensions (never shrunk)', 'Replaceable top and drawer configuration'],
          harder: opt === '4.5in-owned' ? ['Reusing existing casters means verifying their mounting plate, swivel and load rating yourself.'] : ['Buying a set adds cash and creates old casters to dispose of.'],
          irreversibleNext: ['Check caster mounting holes before drilling the legs; a different caster plate may not match.'],
          measureNow: ['Actual caster mounting height, wheel diameter, plate hole spacing and load rating', 'Loaded bench weight and floor slope/thresholds'],
        },
        [analysis.counts.errors > 0 ? 'The current design already has errors; this preview shows whether the caster change helps or hurts.' : 'Current design has no errors.'],
      );
      if (alt) out.push(alt);
    }
  }

  // ---------- Connection schedule alternatives ----------
  if (project.connections?.length && analysis.connections?.length) {
    for (const intent of project.connections) {
      const ev = analysis.connections.find((e) => e.id === intent.id);
      if (!ev || intent.kind !== 'joist-hanger') continue;
      const flip: 'nails' | 'screws' = intent.schedulePreference === 'screws' ? 'nails' : 'screws';
      if (flip === 'screws' && (intent.supportConfig ?? 'double-ply') !== 'double-ply') continue;
      const label = flip === 'screws' ? 'Use SD Connector screws instead of nails' : 'Use the tabulated nail schedule instead of screws';
      const alt = makeAlternative(
        `connection-${intent.id}-${flip}`,
        `${intent.name}: ${label}`,
        `Re-evaluate the same connection geometry and demand with the ${flip} schedule. Both options are checked against the exact fastener groups, supporting member, coating and demand; the two schedules do not have equivalent capacity.`,
        'connection',
        `Switch ${intent.name} to ${flip}`,
        [{ op: 'setConnectionIntent', intentId: intent.id, patch: { schedulePreference: flip }, clearFasteners: true }],
        project, analysis, ctx,
        {
          unchanged: ['Connection geometry, members, span and demand basis', 'All other project modules and shopping lines'],
          harder: flip === 'screws' ? ['Requires the exact SD9112/SD9212 pairs and 1/4 in hex driver bit; generic screws are not equivalent.'] : ['Hand-driving HDG nails; confirm the exact nail length/coating schedule.'],
          irreversibleNext: ['Once holes are filled with one fastener type, switching schedules is not a simple swap; do not mix groups.'],
          measureNow: ['Exact carried/support member dimensions and species', 'Required fastener model/length/coating at the store'],
        },
        ['Observed retailer prices are listing snapshots, not checkout quotes; unknown prices never win as free.'],
      );
      if (alt) out.push(alt);
    }
  }

  // ---------- Floor / finish buildup alternatives ----------
  if (project.buildUp?.enabled && analysis.buildUp) {
    const bu = project.buildUp;
    const be = analysis.buildUp;
    if (be.deltaIn > 1e-6) {
      const altBoundary = makeAlternative(
        'buildup-stop-at-opening',
        'Stop finish at the doorway boundary (localized transition)',
        `Keep the thicker layers and the fixed floor/frame, but terminate the finish at the opening with a ${be.deltaIn.toFixed(3)} in transition. Door gap stays ${bu.opening.initialGapIn.toFixed(3)} in; interference becomes 0; exterior panels referenced to framing stay unchanged.`,
        'finish',
        'Stop finish at opening boundary',
        [{ op: 'setBuildUpOpening', patch: { finishStopsAtBoundary: true } }],
        project, analysis, ctx,
        {
          unchanged: ['Layer thicknesses and finished-floor elevation lock', 'Exterior sheathing height (framing reference)', 'Base framing datum'],
          harder: ['Adds a threshold/transition detail at the opening; finish edges must be sealed and the profile must suit the height difference.'],
          irreversibleNext: ['Do not lay finish through the door opening before deciding; cutting it back later creates a visible seam.'],
          measureNow: ['Door threshold width and current undercut gap', 'Finish thickness at the exact threshold line'],
        },
        ['Adds a sample-estimate transition strip to shopping when the boundary option is active.'],
      );
      if (altBoundary) out.push(altBoundary);

      const altBoundaryUnlock = makeAlternative(
        'buildup-boundary-unlock',
        'Stop finish at opening + accept the finished-floor rise',
        `Resolve both the door interference and the over-constrained finished-floor lock: release the finished-floor lock so the room finish sits at ${be.totalIn.toFixed(3)} in, and stop the finish at the ${bu.opening.name} boundary with a ${be.deltaIn.toFixed(3)} in transition. Door gap stays ${bu.opening.initialGapIn.toFixed(3)} in; exterior sheathing stays on framing.`,
        'finish',
        'Stop finish at opening and unlock finished floor',
        [{ op: 'setBuildUpOpening', patch: { finishStopsAtBoundary: true } }, { op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }],
        project, analysis, ctx,
        {
          unchanged: ['Layer thicknesses and base framing datum', 'Exterior sheathing height (framing reference)', 'Door bottom (no trimming)'],
          harder: ['Accepting the higher floor changes threshold/step height at the opening and any adjacent-space transition; add and finish a profile strip.'],
          irreversibleNext: ['The finish height and threshold detail become committed once flooring is ordered/cut; confirm the floor you actually want and the door swing before buying.'],
          measureNow: ['Door bottom gap at three points', 'Threshold width and step height', 'Actual thickness of the layers you can buy'],
        },
        ['Carpet suitability remains UNRESOLVED and separate from this dimensional resolution. Adds a sample-estimate transition strip + fasteners to shopping.'],
      );
      if (altBoundaryUnlock) out.push(altBoundaryUnlock);

      const altDoor = makeAlternative(
        'buildup-trim-door',
        `Trim/raise the door bottom by ${be.deltaIn.toFixed(3)} in`,
        `Keep full-floor finish and the fixed floor target; restore the ${bu.opening.initialGapIn.toFixed(3)} in door undercut by trimming or raising the door bottom ${be.deltaIn.toFixed(3)} in. Manufacturer trimming limits and door rating are not verified by this preview.`,
        'finish',
        'Allow trimming/raising door bottom',
        [{ op: 'setBuildUpOpening', patch: { doorBottomFixed: false } }],
        project, analysis, ctx,
        {
          unchanged: ['Layer thicknesses', 'Full-floor finish through the doorway', 'Exterior sheathing reference'],
          harder: ['Trimming a door bottom removes material and finish; check the bottom rail, weather seal/sweep, hinges and any fire/smoke or exterior rating.'],
          irreversibleNext: ['Trimming the door is physically irreversible; confirm the allowed trim before cutting.'],
          measureNow: ['Actual door bottom gap at three points', 'Door bottom rail thickness / manufacturer trim allowance', 'Threshold and sweep details'],
        },
        ['Do not trim a rated door or exceed the manufacturer allowance; this option is a dimensional experiment, not approval.'],
      );
      if (altDoor) out.push(altDoor);
    }
    if (be.finishedElevationStatus === 'failed') {
      const altUnlock = makeAlternative(
        'buildup-unlock-floor',
        'Unlock finished-floor elevation (accept the rise)',
        `Release the finished-floor lock and accept ${be.totalIn.toFixed(3)} in above the base datum. Still check the door interference and opening detail separately; exterior framing reference stays fixed.`,
        'finish',
        'Unlock finished-floor elevation',
        [{ op: 'setBuildUpLocks', patch: { finishedFloor: 'free' } }],
        project, analysis, ctx,
        {
          unchanged: ['Base framing datum', 'Layer thicknesses', 'Exterior sheathing reference'],
          harder: ['Door threshold/undercut must still be resolved; stairs/transitions at adjacent rooms may change.'],
          irreversibleNext: ['Raising the finish commits the threshold height and any trim at adjacent spaces.'],
          measureNow: ['Finished-floor target you actually need', 'Door bottom gap'],
        },
      );
      if (altUnlock) out.push(altUnlock);
    }
    // Thinner compatible layers: reduce the additional plywood by the delta (if enough) to preserve target.
    const reducible = bu.layers.find((l) => l.id === 'bu-ply' || l.id === 'bu-underlay');
    if (reducible && be.finishedElevationStatus === 'failed') {
      const need = be.totalIn - (bu.locks.targetFinishedIn ?? be.baselineTotalIn);
      if (need > 0 && reducible.thicknessIn - need >= 0) {
        const altThin = makeAlternative(
          'buildup-thin-layer',
          `Use a compatible thinner layer (remove ${need.toFixed(3)} in from "${reducible.name}")`,
          `Hold the base datum and locked finished floor at ${(bu.locks.targetFinishedIn ?? be.baselineTotalIn).toFixed(3)} in by reducing "${reducible.name}" by ${need.toFixed(3)} in. Confirm the thinner product is acceptable for structural, moisture and finish requirements.`,
          'finish-layers',
          `Reduce "${reducible.name}" by ${need.toFixed(3)} in`,
          [{ op: 'setBuildUpLayer', layerId: reducible.id, patch: { thicknessIn: Math.round((reducible.thicknessIn - need) * 1e6) / 1e6, source: 'assumed', productKey:'', evidence: 'Dimensional scenario only: find and verify a compatible thinner product before purchase' } }],
          project, analysis, ctx,
          {
            unchanged: ['Base datum and finished-floor lock', 'Door gap and exterior sheathing reference'],
            harder: ['A thinner layer may deflect, telegraph or fail finish manufacturer requirements; verify product data and span/deflection.'],
            irreversibleNext: ['Buying thinner product commits the floor assembly; do not rip a structural panel to make it thinner.'],
            measureNow: ['Actual thickness of the product you can buy', 'Finish manufacturer minimum substrate requirements'],
          },
          ['No structural adequacy is implied by the thickness arithmetic; verify the product listing/engineer.'],
        );
        if (altThin) out.push(altThin);
      }
    }
  }

  // Mark a recommended alternative only if it is error-free and unlocks a current failure where possible.
  for (const a of out) {
    if (a.recommended === undefined) a.recommended = a.comparison.errors === 0 && (analysis.counts.errors > 0 || a.comparison.knownDelta < 0 && a.comparison.checkoutComplete);
  }
  return out;
}
