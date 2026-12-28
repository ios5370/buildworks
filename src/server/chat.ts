import { analysisInputFingerprint, releaseSummary } from '../engine/readiness';
import type { Analysis, ChatMessage, DesignNode, Project, PurchaseCatalogItem } from '../engine/types';
import { analyzeProject } from '../engine/analyze';
import { applyOperations, OperationError, type Operation } from '../engine/operations';
import { parseLocalInstruction } from '../engine/localParser';
import { diffStates, formatDiff, type RevisionLike } from '../engine/diff';
import { createProjectFromBlueprint } from '../engine/templates';
import { resolvedParams } from '../engine/components';
import { answerProjectQuestion } from '../engine/qa';
import { providerStatus, runProviderAgent } from './provider';
import type { Store } from './store';

export interface ChatResult {
  projectId: string;
  project?: Project;
  analysis?: Analysis;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  showOnlyChanged?: boolean;
  changed: boolean;
  mode: 'local-parser' | 'provider';
}

function hasShed(p: Project): boolean {
  return p.design.nodes.some((n) => n.kind === 'component' && n.type === 'shed.gable');
}

function compactIssues(a: Analysis, limit = 8) {
  return a.issues.filter((i) => i.severity === 'error' || i.severity === 'warning').slice(0, limit).map((i) => ({ severity: i.severity, code: i.code, title: i.title, message: i.message.slice(0, 240) }));
}

function analysisSummary(a: Analysis, shedDetail = true): Record<string, unknown> {
  const summary: Record<string, unknown> = {
    revision: a.revisionNumber,
    counts: a.counts,
    deliverables: a.deliverables,
    readiness: (a.readiness ?? []).map(r => ({ label: r.label, applicable: r.applicable, state: r.state, reasons: r.reasons, scope: r.scope })),
    statuses: a.statuses.map((s) => ({ id: s.id, state: s.state, summary: s.summary })),
    issues: compactIssues(a, 10),
    totals: a.totals,
    cutExceptions: {
      totalFieldSheetCuts: a.cutExceptions.totalFieldSheetCuts,
      ripSheet: a.cutExceptions.ripSheet,
      crosscutSheet: a.cutExceptions.crosscutSheet,
      diagonalSheet: a.cutExceptions.diagonalSheet,
      fullPanelIntact: a.cutExceptions.fullPanelIntact,
      fullPanelWithCutout: a.cutExceptions.fullPanelWithCutout,
      partsRequiringSheetCut: a.cutExceptions.partsRequiringSheetCut.slice(0, 10),
      partsRequiringRip: a.cutExceptions.partsRequiringRip.slice(0, 6),
    },
    missingTools: a.toolReport.missing,
    outsourcing: a.toolReport.outsourcedCuts.slice(0, 5),
    purchases: a.inventory.purchases.slice(0, 30).map((p) => ({ itemKey: p.catalogKey, name: p.name, packs: p.packsToBuy, unitPrice: p.unitPrice, extended: p.extended, priceConfidence: p.priceConfidence, availability: p.availability })),
    sources: a.inventory.purchases.length ? a.inventory.purchases[0].sourceUrl ? 'catalog lines carry source URLs' : 'missing links' : 'none',
  };
  if (a.shed && shedDetail) {
    summary.shed = {
      status: a.shed.status,
      message: a.shed.message,
      constraints: a.shed.constraints,
      bounds: a.shed.bounds,
      evaluated: a.shed.evaluated,
      feasibleCount: a.shed.candidates.length,
      feasibleRankings: a.shed.feasibleRankings,
      candidates: a.shed.candidates.slice(0, 10).map((c) => ({ id: c.id, label: c.label, ranked: c.ranked, areaSqFt: c.floorAreaSqFt, cuts: c.score.fieldCuts, rips: c.score.sheetRips, checkout: c.score.purchaseCost, sheets: c.score.sheetSheets, softViolations: c.softViolations, params: c.params })),
      relaxations: a.shed.relaxations.map((r) => ({ change: r.change, quantified: r.quantified, wouldAllow: r.wouldAllow.slice(0, 4) })),
      rejectedSample: a.shed.rejected.slice(0, 6),
      optimalityClaim: a.shed.optimalityClaim,
    };
  }
  return summary;
}

function nodeSummary(n: DesignNode): Record<string, unknown> {
  const base: Record<string, unknown> = { id: n.id, kind: n.kind, type: n.type, name: n.name, placement: n.placement };
  if (n.kind === 'component') base.params = resolvedParams(n);
  else base.assembly = { sourceProjectName: n.assembly?.sourceProjectName, children: n.assembly?.nodes.map((c) => c.name) };
  return base;
}

function projectDigest(p: Project, a: Analysis, library: Store['state']['library']): string {
  return JSON.stringify(
    {
      project: { id: p.id, name: p.name, category: p.category, blueprintId: p.blueprintId, revision: p.revisionNumber, locked: p.locked, description: p.description },
      space: p.space,
      ergonomics: p.ergonomics,
      loads: p.loads,
      preferences: { budget: p.preferences.budget, store: p.preferences.store, kerfIn: p.preferences.kerfIn, trimAllowanceIn: p.preferences.trimAllowanceIn, contingencyPct: p.preferences.contingencyPct, taxRatePct: p.preferences.taxRatePct, useInventory: p.preferences.useInventory, substitutes: p.preferences.substitutes },
      nodes: p.design.nodes.map(nodeSummary),
      existingObjects: p.existingObjects.map((o) => ({ id: o.id, name: o.name, width: o.width, depth: o.depth, height: o.height, x: o.x, z: o.z, y: o.y, rotY: o.rotY, clearance: o.clearance, productUrl: o.productUrl })),
      site: p.site,
      tools: p.tools,
      constraints: p.constraints.map((c) => ({ id: c.id, kind: c.kind, key: c.key, label: c.label, value: c.value, unit: c.unit, source: c.source })),
      assumptions: p.assumptions.map((x) => `${x.label}: ${x.value}`),
      unknowns: p.unknowns.map((u) => ({ id: u.id, label: u.label, resolved: !!u.resolved, resolution: u.resolution })),
      shedRules: hasShed(p) ? p.shed : undefined,
      library: library.map((l) => ({ id: l.id, name: l.name, dims: l.dims, category: l.category })),
      analysis: analysisSummary(a, true),
    },
    null,
    1,
  ).slice(0, 26000);
}

const SYSTEM_PROMPT = `You are the BuildWorks design agent, operating inside a local construction-planning workbench. You modify a single authoritative typed project model ONLY through the provided tools. Never invent a final bill of materials, prices, stock availability, code approvals, or engineering stamps: quantities come from run_analysis and catalog lines carry sample/verified confidence labels.

Rules:
1. Preserve the user's explicit hard constraints and preferences unless the user explicitly changes them. Hard constraints (e.g. no rips, hard zero sheet cuts, only-owned-tools, min floor area) are never silently relaxed. To relax one, first explain the quantified consequence from run_analysis and wait for the user's explicit acceptance; then call accept_relaxation (or apply_operations with acceptRelaxation).
2. Separate hard constraints, preferences, assumptions and unknowns. For a Tennessee shed, never infer a city/county, site wind/snow/seismic/soil values, or permit outcome. If critical information is missing and blocks a responsible design, ask a small grouped set of questions; otherwise continue with clearly labeled scenario assumptions.
3. For sheds, use run_analysis to get the bounded candidate list, verdicts, rejected reasons and quantified relaxations. Distinguish "ideal zero sheet cuts" (not achievable in this engine's module layouts) from "hard zero sheet cuts" (infeasible infeasibility you must preserve and report). Never quietly allow a prohibited cut. Use apply_shed_candidate to choose a feasible candidate; use apply_operations adjustShedSize for size follow-ups so the no-rip rule is retained.
4. When the user says "show only what changed", make the actual change, then summarize only the diff categories that changed and list unresolved checks; unchanged inputs remain. The app also renders a machine diff.
5. The local parser is limited; you are a live configured provider. If a tool fails, read the error and do not invent success. If you make no changes, say so.
6. Readiness is separate from computed quantities: never claim a shopping, fabrication or construction release. Report applicable physical, product, load, tool or site holds even if a packet audit, fit screen or estimated subtotal succeeds. A candidate can be a useful draft while these remain unresolved.
7. Keep replies concise and practical: what changed, current statuses, any infeasibility/relaxations, and the exactly unresolved review inputs. Do not use markdown tables unless asked.

Tool usage cheat-sheet:
- apply_operations.operations is an array of {"op": ...} objects. Examples: {"op":"setNodeParam","nodeId":"...","key":"bayLayout","value":"DCC"} ; {"op":"setLoads","patch":{"topLoadLb":350}} ; {"op":"setConstraintByKey","key":"sheetCutPolicy","value":"hard-zero"} ; {"op":"adjustShedSize","deltaDepth":24} ; {"op":"setSite","patch":{"municipality":"...","county":"..."}} ; {"op":"setTools","owned":["tape-measure","circular-saw","drill-driver","square"]} ; {"op":"addExistingObject","preset":"water-heater","x":40,"z":80} ; {"op":"insertAssemblyById","libraryItemId":"...","x":120,"z":80,"rotY":0}.
- For novel designs that do not fit a knowledge preset, use addComponent{type:"composed.assembly",name,placement:{x,y,z,rotY}} on the current project, then read its exact node id. Use addComposedPrimitive{nodeId,primitive:{id,name,kind:"board"|"panel"|"reference"|"bought",...}}. Board: nominal, material, lengthIn, lengthAxis x/y/z, orientation flat/edge as appropriate. Panel: lengthIn,widthIn,thicknessIn,lengthAxis,thicknessAxis (choose distinct axes), material and grain; never infer ambiguous axes by sorting. Reference: sizeIn[x,y,z] and centerIn; bought: exact catalog itemKey, whole qty and exact group. Physical pieces use centerIn or attach:{to,face,offsetIn,instance?}; face in target local frame. Pattern:{axis,count,pitchIn}; exact group/instance IDs, stable occurrence IDs. Motion may be group-based with kind door/drawer/slide/container/access, direction and travelIn for translation, or pivotOffsetIn,pivotAxisIn,hingeSign,angleDeg for fixed-axis rotation; do not claim linkage certification. Edit via updateComposedPrimitive{nodeId,primitiveId,patch,instance?}, removeComposedPrimitive or reorderComposedPrimitive. Use explicit addUnknown for missing measurements, hardware, loads, tool constraints and unavailable stock. Do not use a preset when it cannot represent the requested design. Read actual analysis after edits; user may explicitly request a preview or choose the external preview/commit workflow.
- Prefer targeted operations; never set arbitrary fields not accepted by the engine.`;

function outcomeLines(project: Project, a: Analysis): string[] {
  const out: string[] = [];
  if (a.shed) {
    const s = a.shed;
    out.push(`**Recomputed result:** search **${s.status.toUpperCase()}** — ${s.message}`);
    if (s.candidates.length) {
      const best = s.candidates[0];
      out.push(`Best feasible by fewest field cuts: **${best.label}** — field-cut sheet parts **${best.score.fieldCuts}**, sheet rips **${best.score.sheetRips}**, checkout ≈ **$${best.score.purchaseCost.toFixed(2)}**, usable floor **${best.score.usableAreaSqFt} sq ft**, sheet regions ${best.score.sheetSheets}.`);
      const nameOf = (id?: string) => s.candidates.find((c) => c.id === id)?.label ?? '—';
      out.push(`Winners — fewest cuts: ${nameOf(s.feasibleRankings.fewestFieldCuts)}; lowest checkout: ${nameOf(s.feasibleRankings.lowestPurchaseCost)}; greatest area: ${nameOf(s.feasibleRankings.greatestUsableArea)}.`);
    }
    const currentErrors = a.issues.filter((i) => i.severity === 'error' && (i.category === 'constraint' || i.category === 'geometry' || i.category === 'inventory')).slice(0, 4);
    if (currentErrors.length) {
      out.push('**Current design on canvas is not compliant with its own rules:**');
      for (const e of currentErrors) out.push(`• ${e.title}: ${e.message.slice(0, 260)}`);
    }
    if (project.shed.allowSupplierCuts) {
      const feeLine = a.inventory.purchases.find((p) => p.catalogKey === 'supplier-panel-cut');
      const outsourced = a.cutExceptions.ripSheet > 0 ? Math.min(a.cutExceptions.ripSheet, Math.max(0, project.shed.maxSupplierCuts ?? 0)) : 0;
      const fieldRemaining = Math.max(0, a.cutExceptions.totalFieldSheetCuts - outsourced);
      out.push(`Store straight cuts explicitly allowed (max ${project.shed.maxSupplierCuts}): ${outsourced} rip part(s) outsourced${feeLine ? `, supplier-cut fee line ${feeLine.packsToBuy} × $${feeLine.unitPrice?.toFixed(2) ?? '?'} = $${(feeLine.extended ?? 0).toFixed(2)}` : ''}; field sheet-cut parts after outsourcing ${fieldRemaining}; estimated checkout $${a.totals.grandTotal.toFixed(2)}; sheet regions ${a.inventory.sheetBins.length}. This makes a layout with up to ${project.shed.maxSupplierCuts} rip parts feasible without a table saw, at extra sheet/cut cost versus the 8×8 baseline; the original no-outsourcing option remains available by turning store cuts off.`);
    }
    if (s.relaxations.length) {
      out.push('Quantified options (not applied silently):');
      for (const r of s.relaxations.slice(0, 4)) out.push(`• ${r.change} — ${r.quantified}`);
    }
    out.push(`Unresolved review items remain: local city/county and permit/zoning, site wind/snow/seismic/soil/drainage, final exterior/door/roof product selections, live store prices/stock. Current cut exceptions: ${a.cutExceptions.totalFieldSheetCuts} field-cut sheet part(s) including ${a.cutExceptions.ripSheet} rip(s); intact full panels ${a.cutExceptions.fullPanelIntact}.`);
  } else {
    out.push(`**Recomputed result:** ${a.counts.errors} error(s), ${a.counts.warnings} warning(s), ${a.counts.passes} passing check(s). Purchase subtotal $${a.totals.purchaseSubtotal.toFixed(2)}; estimated checkout $${a.totals.grandTotal.toFixed(2)}; budget remaining $${a.totals.budgetRemaining.toFixed(2)}.`);
    const errs = a.issues.filter((i) => i.severity === 'error').slice(0, 4);
    const passesOfInterest = a.issues.filter((i) => i.severity === 'pass' && ['bay.tote-fit', 'wb.clamp-overhang', 'geometry.transport-doorway'].includes(i.code)).slice(0, 4);
    if (errs.length) {
      out.push('**Current blockers (measured vs required):**');
      for (const e of errs) out.push(`• ${e.title}: ${e.message.slice(0, 420)}`);
    }
    if (passesOfInterest.length && !errs.some((e) => e.code === 'bay.tote-fit')) {
      for (const p of passesOfInterest.filter((x) => x.code === 'bay.tote-fit')) out.push(`• ${p.title}: ${p.message.slice(0, 240)}`);
    }
  }
  out.push(releaseSummary(a));
  return out;
}

function formatDiffMessage(diff: ReturnType<typeof diffStates>, full: boolean): string {
  const text = formatDiff(diff, true);
  if (full) return `**Only what changed**\n${text}`;
  const lines = text.split('\n');
  const totalLines = lines.length;
  const clipped = lines.slice(0, 11).join('\n');
  return `**What changed**\n${clipped}${totalLines > 11 ? `\n… (${totalLines - 11} more diff line(s); use “show only what changed” for the full diff)` : ''}`;
}

function persist(store: Store, projectId: string | undefined, userText: string, assistant: Omit<ChatMessage, 'id' | 'createdAt'>, projectIdForThread: string): ChatResult {
  const userMessage = store.addChatMessage({ projectId: projectIdForThread, role: 'user', content: userText });
  const assistantMessage = store.addChatMessage({ ...assistant, projectId: projectIdForThread });
  return { projectId: projectIdForThread, userMessage, assistantMessage, changed: false, mode: assistant.mode ?? 'local-parser' };
}

export async function handleChatMessage(store: Store, requestedProjectId: string | undefined, text: string, opts: { forceLocal?: boolean } = {}): Promise<ChatResult> {
  const inventory = store.state.inventory;
  const catalog = store.state.catalog;
  const library = store.state.library;
  const ctx = { library, catalog, inventory };
  const current = (requestedProjectId ? store.getProject(requestedProjectId) : undefined) ?? store.getProject(store.state.activeProjectId ?? '') ?? store.state.projects[0];
  const messageText = String(text ?? '').trim();
  if (!messageText) throw new Error('Message cannot be empty.');
  const userForThread = current?.id;
  const pStatus = providerStatus(store.state.provider);
  const useProvider = !opts.forceLocal && pStatus.hasKey && store.state.provider.enabled;

  // -----------------------------------------------------------------------
  // Local key-free parser path
  // -----------------------------------------------------------------------
  if (!useProvider) {
    if (!current) {
      const pm = persist(store, userForThread, messageText, { role: 'assistant', content: 'No project exists yet. Create a design first.', mode: 'local-parser', error: true }, 'none');
      return { ...pm, changed: false };
    }
    const prevAnalysis = analyzeProject(current, inventory, catalog);
    // Revision-grounded Q&A first: why this part, substitutions, owned hardware, what to check before closing, store-trip risks, build-up/door questions.
    // These answer from the current revision and never mutate the design or pretend to be an AI model.
    const qaEligible = messageText.length <= 380 && !/^(design|build|make|create|plan|help me|i'?ve got|i have|i want|i need|put|add|move|swap|replace|change|set |resize|remove|delete|show me|use )/i.test(messageText);
    const qa = qaEligible ? answerProjectQuestion(current, prevAnalysis, messageText) : { answered: false, intent: 'unhandled', answer: '', sources: [] };
    if (qa.answered) {
      const note = 'Answered from the current revision and recipe evidence. No design revision, quantity or inventory was changed by this answer.';
      const content = `${qa.answer}\n\n_${note} ${qa.intent === 'substitute-needs-context' || qa.intent === 'why-needs-context' ? '' : 'Use Compare or the structured editors to preview and commit any change.'} (Local revision Q&A — no AI provider configured; live prices/stock not queried.)_`;
      const trace = [{ tool: 'revision-qa', ok: true, summary: qa.intent }];
      const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'local-parser' });
      const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content, mode: 'local-parser', toolTrace: trace });
      return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: am, changed: false, mode: 'local-parser' };
    }
    const parse = parseLocalInstruction(messageText, current, prevAnalysis, { hasShedComponent: hasShed(current) });
    const trace = [{ tool: 'local-parser', ok: parse.parsed, summary: parse.label ?? (parse.parsed ? 'Parsed instruction' : 'Not understood (no changes)') }];

    if (parse.action === 'undo' || parse.action === 'redo') {
      const res = parse.action === 'undo' ? store.undo(current.id) : store.redo(current.id);
      if (!res.project) {
        const msg = store.addChatMessage({ projectId: current.id, role: 'assistant', content: `${res.message} The limited local parser made no changes.`, mode: 'local-parser', toolTrace: trace });
        const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText });
        return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: msg, changed: false, mode: 'local-parser' };
      }
      const nextAnalysis = analyzeProject(res.project, inventory, catalog);
      const diff = diffStates({ project: current, analysis: prevAnalysis }, { project: res.project, analysis: nextAnalysis });
      const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'local-parser' });
      const content = `${res.message}\n\n${formatDiffMessage(diff, true)}\n\n${releaseSummary(nextAnalysis)}`;
      const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content, mode: 'local-parser', toolTrace: [{ tool: parse.action, ok: true, summary: res.message }] });
      return { projectId: current.id, project: res.project, analysis: nextAnalysis, userMessage: um, assistantMessage: am, changed: true, mode: 'local-parser', showOnlyChanged: true };
    }

    if (!parse.parsed) {
      const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText });
      const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content: `${parse.reply}\n\n${releaseSummary(prevAnalysis)}`, mode: 'local-parser', toolTrace: trace });
      return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: am, changed: false, mode: 'local-parser' };
    }

    try {
      let baseProject = current;
      let baseAnalysis = prevAnalysis;
      let threadProjectId = current.id;
      let label = parse.label ?? 'Local parser edit';
      let newProjectJustCreated = false;

      if (parse.createBlueprintId && current.blueprintId !== parse.createBlueprintId && (parse.createBlueprintId !== 'shed.gable' || !hasShed(current))) {
        const fresh = createProjectFromBlueprint({ blueprintId: parse.createBlueprintId, name: parse.createBlueprintId === 'shed.gable' ? 'Detached storage shed - Tennessee scenario' : undefined, now: new Date().toISOString() });
        store.addNewProject(fresh, 'Created for parsed brief');
        baseProject = fresh;
        baseAnalysis = analyzeProject(fresh, inventory, catalog);
        threadProjectId = fresh.id;
        newProjectJustCreated = true;
        label = 'Shed prompt → constraints + bounded search';
      }

      const applied = applyOperations(baseProject, parse.ops, ctx);
      const nextProjectRaw = { ...applied.project, lastChangeSummary: [...applied.changes] };
      const nextAnalysis = analyzeProject(nextProjectRaw, inventory, catalog);
      const committed = store.commitProject(nextProjectRaw, { expectedBaseRevision: baseProject.revisionNumber, label, summary: applied.changes, analysis: nextAnalysis });
      const finalAnalysis = { ...nextAnalysis, revisionNumber: committed.project.revisionNumber, inputFingerprint: analysisInputFingerprint(committed.project, inventory, catalog) };
      const prevState: RevisionLike = { project: baseProject, analysis: baseAnalysis };
      const nextState: RevisionLike = { project: committed.project, analysis: finalAnalysis };
      const diff = diffStates(prevState, nextState);
      const tail = `${outcomeLines(committed.project, finalAnalysis).join('\n')}\n\n${formatDiffMessage(diff, !!parse.showOnlyChanged)}`;
      const content = `${parse.reply}\n\n${tail}`;
      const um = store.addChatMessage({ projectId: threadProjectId, role: 'user', content: messageText, mode: 'local-parser' });
      const am = store.addChatMessage({ projectId: threadProjectId, role: 'assistant', content, mode: 'local-parser', toolTrace: trace });
      void newProjectJustCreated;
      return { projectId: threadProjectId, project: committed.project, analysis: finalAnalysis, userMessage: um, assistantMessage: am, changed: true, mode: 'local-parser', showOnlyChanged: !!parse.showOnlyChanged };
    } catch (err) {
      const msg = err instanceof OperationError ? `Could not apply instruction: ${err.message} (operation: ${err.operation}). No partial changes were saved.` : `Could not apply instruction: ${err instanceof Error ? err.message : String(err)}. No partial changes were saved.`;
      const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'local-parser' });
      const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content: `${msg}\n\n${parse.limitedParserNote ?? ''}`, mode: 'local-parser', error: true, toolTrace: trace });
      return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: am, changed: false, mode: 'local-parser' };
    }
  }

  // -----------------------------------------------------------------------
  // Live configured provider path (typed tool loop)
  // -----------------------------------------------------------------------
  if (!current) throw new Error('No project exists for the provider to edit.');
  const prevAnalysis = analyzeProject(current, inventory, catalog);
  let working = structuredClone(current);
  let workingAnalysis = prevAnalysis;
  const changes: string[] = [];
  let workingDirty = false;
  const libraryNow = store.state.library;
  const ctxNow = { library: libraryNow, catalog: store.state.catalog, inventory: store.state.inventory };

  const recalc = (): Analysis => {
    workingAnalysis = analyzeProject(working, store.state.inventory, store.state.catalog);
    return workingAnalysis;
  };

  const executor = async (name: string, args: Record<string, unknown>): Promise<{ ok: boolean; result: unknown }> => {
    try {
      if (name === 'get_project_state') return { ok: true, result: { digest: JSON.parse(projectDigest(working, workingAnalysis, store.state.library)), analysis: analysisSummary(workingAnalysis, true) } };
      if (name === 'list_library') return { ok: true, result: { items: store.state.library.map((l) => ({ id: l.id, name: l.name, dims: l.dims, category: l.category, description: l.description })) } };
      if (name === 'search_catalog') {
        const q = String(args.query ?? '').toLowerCase();
        const kind = typeof args.kind === 'string' ? args.kind : '';
        const items = store.state.catalog.filter((c) => (!kind || c.kind === kind) && (!q || `${c.name} ${c.itemKey} ${c.material ?? ''} ${c.nominal ?? ''}`.toLowerCase().includes(q))).slice(0, 12).map((c) => ({ itemKey: c.itemKey, name: c.name, kind: c.kind, supplier: c.supplier, price: c.price, priceConfidence: c.priceConfidence, unit: c.unit, packQty: c.packQty, capacityLb: c.capacityLb, sourceUrl: c.sourceUrl, productNumber: c.productNumber, availability: c.availability, notes: c.notes }));
        return { ok: true, result: { items: items.map((c) => ({ ...c, notes: c.notes ? c.notes.slice(0, 120) : undefined })) } };
      }
      if (name === 'run_analysis') {
        recalc();
        return { ok: true, result: analysisSummary(workingAnalysis, true) };
      }
      if (name === 'apply_operations') {
        const ops = args.operations;
        if (!Array.isArray(ops) || !ops.length) return { ok: false, result: { error: 'operations must be a non-empty array of typed operation objects.' } };
        const applied = applyOperations(working, ops as Operation[], ctxNow);
        working = applied.project;
        workingDirty = true;
        changes.push(...applied.changes);
        recalc();
        return { ok: true, result: { changes: applied.changes, added: applied.added, analysis: analysisSummary(workingAnalysis, true), digestNodes: working.design.nodes.map(nodeSummary) } };
      }
      if (name === 'apply_shed_candidate') {
        recalc();
        const cid = String(args.candidateId ?? '');
        const cand = workingAnalysis.shed?.candidates.find((c) => c.id === cid || c.label === cid);
        if (!cand) return { ok: false, result: { error: `Feasible candidate "${cid}" not found. Call run_analysis to list current feasible candidate ids.` } };
        const applied = applyOperations(working, [{ op: 'applyShedCandidate', params: cand.params }], ctxNow);
        working = applied.project;
        workingDirty = true;
        changes.push(...applied.changes);
        recalc();
        return { ok: true, result: { label: cand.label, changes: applied.changes, analysis: analysisSummary(workingAnalysis, true) } };
      }
      if (name === 'accept_relaxation') {
        const key = String(args.key ?? '');
        if (!['sheet-cut-policy', 'no-rips', 'owned-tools', 'min-area'].includes(key)) return { ok: false, result: { error: 'key must be one of sheet-cut-policy, no-rips, owned-tools, min-area.' } };
        const applied = applyOperations(working, [{ op: 'acceptRelaxation', key: key as never, value: args.value as never, label: String(args.label ?? key) }], ctxNow);
        working = applied.project;
        workingDirty = true;
        changes.push(...applied.changes);
        recalc();
        return { ok: true, result: { changes: applied.changes, analysis: analysisSummary(workingAnalysis, true) } };
      }
      return { ok: false, result: { error: `Unknown tool "${name}".` } };
    } catch (err) {
      return { ok: false, result: { error: err instanceof Error ? err.message : String(err) } };
    }
  };

  const userPrompt = `Current BuildWorks project digest and analysis:\n${projectDigest(working, workingAnalysis, store.state.library)}\n\nUser message:\n${messageText}\n\nRespond using tools when changes are needed. Do not claim changes you did not apply via tools.`;
  const run = await runProviderAgent(store.state.provider, SYSTEM_PROMPT, userPrompt, executor);
  const latest = store.getProject(current.id);
  if (!latest || analysisInputFingerprint(latest, store.state.inventory, store.state.catalog) !== prevAnalysis.inputFingerprint) {
    throw new Error('Project, catalog or inventory changed during the provider request. No tool edits were committed; refresh and repeat the request.');
  }
  const providerLabel = `${store.state.provider.provider} / ${store.state.provider.model} @ ${store.state.provider.baseUrl.replace(/\/+$/, '')}`;

  // Chat thread belongs to current project (new shed creation is only supported on the local path; provider can modify existing shed or add a component in blank project).
  if (!run.ok) {
    let content = `**Live provider request failed — no AI response was used and no silent fallback occurred.**\n${run.error ?? 'Unknown provider error.'}\n\nYou can fix the provider key/model/URL in Conversation settings, disable the external provider to use the limited key-free local parser, or use the structured editor.`;
    if (workingDirty) {
      content += `\n\nThe ${changes.length} staged tool change(s) were NOT committed because the provider did not finish. Your previous project revision is unchanged. Retry the complete request or make a deliberate structured preview.`;
    }
    const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'provider' });
    const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content, mode: 'provider', providerLabel, error: true, toolTrace: run.trace });
    return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: am, changed: false, mode: 'provider' };
  }

  if (!workingDirty) {
    const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'provider' });
    const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content: `${run.content || 'No changes were made.'}\n\n_No project mutations were applied by the provider._\n\n**Authoritative analysis:** ${releaseSummary(prevAnalysis)}`, mode: 'provider', providerLabel, toolTrace: run.trace });
    const diff = diffStates({ project: current, analysis: prevAnalysis }, { project: current, analysis: prevAnalysis });
    return { projectId: current.id, project: current, analysis: prevAnalysis, userMessage: um, assistantMessage: am, changed: false, mode: 'provider', showOnlyChanged: /show only what changed/i.test(messageText) && false };
    void diff;
  }

  const committed = store.commitProject({ ...working, lastChangeSummary: changes }, { expectedBaseRevision: current.revisionNumber, label: 'Live provider chat edit', summary: changes, analysis: workingAnalysis });
  const nextAnalysis = analyzeProject(committed.project, store.state.inventory, store.state.catalog);
  const diff = diffStates({ project: current, analysis: prevAnalysis }, { project: committed.project, analysis: nextAnalysis });
  const showOnly = /show only (what changed|the changes)/i.test(messageText);
  const content = `${run.content || 'Changes applied.'}\n\n**Applied ${changes.length} tool-validated change(s):**\n${changes.map((c) => `• ${c}`).join('\n')}\n\n${formatDiffMessage(diff, showOnly)}\n\n**Authoritative analysis:** ${releaseSummary(nextAnalysis)}`;
  const um = store.addChatMessage({ projectId: current.id, role: 'user', content: messageText, mode: 'provider' });
  const am = store.addChatMessage({ projectId: current.id, role: 'assistant', content, mode: 'provider', providerLabel, toolTrace: run.trace });
  return { projectId: current.id, project: committed.project, analysis: nextAnalysis, userMessage: um, assistantMessage: am, changed: true, mode: 'provider', showOnlyChanged: showOnly };
}
