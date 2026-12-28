#!/usr/bin/env node
/**
 * BuildWorks CLI / agent interface.
 * Every command is a thin wrapper over the same typed operations, analyzer and exporters as the web app.
 * Run: npm run bw -- <command> ...   (add --json for machine-readable output)
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { Store } from '../server/store';
import { handleChatMessage } from '../server/chat';
import { createExportBundle } from '../server/exports';
import { analyzeProject } from '../engine/analyze';
import { applyOperations, type Operation } from '../engine/operations';
import { createEmptyProject, createProjectFromBlueprint, BLUEPRINTS, CATEGORIES } from '../engine/templates';
import { createLibrarySnapshot } from '../engine/library';
import { buildReportMarkdown, shoppingChecklistMarkdown, cutListCsv, shoppingCsv } from '../engine/reports';
import { renderCutMapsSvg, renderDrawingsHtml, renderPlanSvg } from '../engine/drawings';
import { providerStatus } from '../server/provider';
import type { Analysis, Project } from '../engine/types';

const argv = process.argv.slice(2);
let dataDir: string | undefined;
const di = argv.indexOf('--data-dir');
if (di >= 0) {
  dataDir = argv[di + 1];
  argv.splice(di, 2);
}
const JSON_OUT = argv.includes('--json');
const FULL = argv.includes('--full');
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : '';
};
const has = (name: string) => argv.includes(name);
const positionals = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && ['--data-dir', '--blueprint', '--name', '--ops', '--ops-file', '--message', '--key', '--value', '--nodes', '--dir', '--query', '--rev', '--out'].includes(argv[i - 1])));
const rootDir = process.env.BUILDWORKS_ROOT || process.cwd();
const store = new Store(rootDir, dataDir ? { dataDir } : {});
const inv = () => store.state.inventory;
const cat = () => store.state.catalog;
const analyze = (p: Project) => analyzeProject(p, inv(), cat());

function out(obj: unknown, human: string): void {
  if (JSON_OUT) console.log(JSON.stringify(obj, null, 2));
  else console.log(human);
}

function resolveProject(ref: string | undefined): Project {
  const list = store.state.projects;
  const target = ref && ref !== 'active' ? ref : store.state.activeProjectId;
  let p = list.find((x) => x.id === target);
  if (!p && ref) p = list.find((x) => x.id.startsWith(ref));
  if (!p && !ref) p = list[0];
  if (!p) throw new Error(`Project not found: ${ref ?? 'active'}. Use "projects" to list ids.`);
  return p;
}

function analysisDigest(a: Analysis) {
  return {
    projectId: a.projectId,
    revision: a.revisionNumber,
    generatedAt: a.generatedAt,
    counts: a.counts,
    statuses: a.statuses,
    deliverables: a.deliverables,
    readiness: a.readiness,
    inputFingerprint: a.inputFingerprint,
    cutExceptions: { ...a.cutExceptions, byPart: a.cutExceptions.byPart.filter((x) => x.requiresSheetCut) },
    shed: a.shed ? { status: a.shed.status, message: a.shed.message, bounds: a.shed.bounds, evaluated: a.shed.evaluated, candidates: a.shed.candidates.slice(0, 6), feasibleRankings: a.shed.feasibleRankings, relaxations: a.shed.relaxations, rejectedCount: a.shed.rejected.length } : undefined,
    totals: a.totals,
    purchases: a.inventory.purchases.map((p) => ({ itemKey: p.catalogKey, name: p.name, packs: p.packsToBuy, unitPrice: p.unitPrice, extended: p.extended, priceConfidence: p.priceConfidence, availability: p.availability, link: p.sourceUrl, supplies: p.suppliedParts })),
    issues: a.issues.filter((i) => i.severity !== 'pass'),
    missingTools: a.toolReport.missing,
  };
}

function printHelp(): void {
  const text = `BuildWorks CLI ${'1.0.0'} — agent and terminal interface

Usage: npm run bw -- <command> [options]     (or: npx tsx src/cli/index.ts ...)
Global flags: --json (machine-readable JSON), --data-dir <dir>, --full (include full analysis in "show")

Commands:
  help
  projects [--json]                                  List projects and active id
  blueprints [--json]                                List blueprint ids/categories
  show [projectId|active] [--json] [--full]          Show project + analysis summary
  create --blueprint <id> [--name <name>] [--json]   Create project from blueprint
  apply <projectId> --ops '<json array>' [--json]    Apply typed operations atomically (or --ops-file <file>)
  chat <projectId|active> "<message>" [--local] [--json]   Same conversation pipeline as the app (local parser when no key or --local)
  validate <projectId> [--json]                      Run analysis; exit code 1 if any red errors
  candidates <projectId> [--json]                    Print shed candidate search results
  undo <projectId> / redo <projectId>                Revision stack
  revisions <projectId>                              List saved revisions
  restore <projectId> --rev <revisionId|number>      Restore a saved revision as a new revision
  fork <projectId> [--rev <id>] [--name <name>]      Fork project or revision
  constraint <projectId> --key <k> --value <v>       Shorthand for setConstraintByKey (noRips, sheetCutPolicy, requireOwnedTools)
  export <projectId> [--dir <exportsDir>] [--json]   Write revision-stamped folder + ZIP (reports, CSVs, drawings, OBJ)
  render <projectId> --out <dir> [--json]            Write plan.svg, cut-maps.svg, drawings.html
  inventory [--json]                                 Show shop inventory
  apply-inventory <projectId> [--json]               Deduct consumed stock/hardware from inventory (only if no errors)
  catalog [--query <text>] [--json]                  Search purchase catalog
  library list [--json]                              List reusable assemblies
  library add <projectId> --nodes <id1,id2> --name <name> [--json]   Save reusable assembly snapshot
  provider [--json]                                  Provider status (never prints keys)

Examples:
  npm run bw -- show active
  npm run bw -- chat active "Make it two feet longer, retain the no-rip rule and show only what changed." --local --json
  npm run bw -- apply <id> --ops '[{"op":"setConstraintByKey","key":"sheetCutPolicy","value":"hard-zero"}]' --json
  npm run bw -- export <id> --json

Typed operation format is documented in AGENT_INSTRUCTIONS.md and validated by src/engine/operations.ts.
Only operations accepted by the engine change the project; failed batches are atomic.`;
  console.log(text);
}

async function main(): Promise<number> {
  const cmd = argv[0] ?? 'help';
  const rest = argv.slice(1);
  const p0 = positionals[1];

  switch (cmd) {
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      return 0;

    case 'projects':
      out({ activeProjectId: store.state.activeProjectId, projects: store.state.projects.map((p) => ({ id: p.id, name: p.name, category: p.category, blueprintId: p.blueprintId, revision: p.revisionNumber, locked: p.locked, updatedAt: p.updatedAt })) }, store.state.projects.map((p) => `${p.revisionNumber === store.state.projects.find((x) => x.id === store.state.activeProjectId)?.revisionNumber && p.id === store.state.activeProjectId ? '*' : ' '} ${p.id}  r${p.revisionNumber}  ${p.category.padEnd(11)} ${p.locked ? '[locked] ' : ''}${p.name}`).join('\n'));
      return 0;

    case 'blueprints':
      out({ blueprints: BLUEPRINTS.map((b) => ({ id: b.id, name: b.name, category: b.category, tagline: b.tagline, featured: !!b.featured })), categories: CATEGORIES }, BLUEPRINTS.map((b) => `${b.id.padEnd(24)} ${b.category.padEnd(12)} ${b.name}${b.featured ? ' ★' : ''}`).join('\n'));
      return 0;

    case 'show': {
      const p = resolveProject(p0);
      const a = analyze(p);
      out({ project: p, analysis: FULL ? a : analysisDigest(a), provider: providerStatus(store.state.provider) }, [
        `# ${p.name} [${p.id}] rev ${p.revisionNumber}${p.locked ? ' (LOCKED)' : ''}`,
        `Category: ${p.category} · blueprint: ${p.blueprintId} · nodes: ${p.design.nodes.length} · space ${p.space.width} x ${p.space.depth} x ${p.space.height} in`,
        `Statuses: ${a.statuses.map((s) => `${s.id}=${s.state.toUpperCase()}`).join(' | ')}`,
        `Counts: ${a.counts.errors} errors, ${a.counts.warnings} warnings, ${a.counts.passes} pass, ${a.counts.infos} info · purchase $${a.totals.purchaseSubtotal.toFixed(2)} · checkout $${a.totals.grandTotal.toFixed(2)} · budget remaining $${a.totals.budgetRemaining.toFixed(2)}`,
        `Top issues:\n${a.issues.filter((i) => i.severity === 'error' || i.severity === 'warning').slice(0, 8).map((i) => `  [${i.severity.toUpperCase()}] ${i.code}: ${i.title}`).join('\n') || '  (none)'}`,
        a.shed ? `Shed search: ${a.shed.status.toUpperCase()} — ${a.shed.candidates.length} feasible of ${a.shed.evaluated} evaluated. ${a.shed.message}` : '',
        `Deliverables: viewing=${a.deliverables.canView}, shopping draft=${a.deliverables.canDraftShopping}; verified shopping release=${a.deliverables.canReleaseShopping}; fabrication release=${a.deliverables.canReleaseFabrication}, engineering=${a.deliverables.engineeringReview}, construction=${a.deliverables.canConstruct}`,
      ].filter(Boolean).join('\n'));
      return 0;
    }

    case 'create': {
      const empty = has('--empty');
      const bp = flag('--blueprint') || p0;
      if (!empty && !bp) throw new Error('--blueprint <id> or --empty is required.');
      const project = empty ? createEmptyProject({ name: flag('--name') || undefined }) : createProjectFromBlueprint({ blueprintId: String(bp), name: flag('--name') || undefined });
      const stored = store.addNewProject(project, empty ? 'Created empty project (CLI)' : 'Created from blueprint (CLI)');
      out({ project: stored, analysis: analysisDigest(analyze(stored)) }, `Created ${stored.id} - ${stored.name} (rev 1)`);
      return 0;
    }

    case 'apply': {
      const p = resolveProject(p0);
      const opsRaw = flag('--ops-file') ? fs.readFileSync(String(flag('--ops-file')), 'utf8') : flag('--ops');
      if (!opsRaw) throw new Error('--ops "<json array>" or --ops-file <path> is required.');
      let ops: Operation[];
      try {
        const parsed = JSON.parse(opsRaw);
        ops = Array.isArray(parsed) ? parsed : [parsed];
      } catch (e) {
        throw new Error(`Invalid operations JSON: ${(e as Error).message}`);
      }
      const prevA = analyze(p);
      const applied = applyOperations(p, ops, { library: store.state.library, catalog: cat(), inventory: inv() });
      const nextA = analyze(applied.project);
      const committed = store.commitProject({ ...applied.project, lastChangeSummary: applied.changes }, { expectedBaseRevision: p.revisionNumber, label: flag('--name') || 'CLI edit', summary: applied.changes, analysis: nextA });
      const finalA = analyze(committed.project);
      out({ project: committed.project, revision: committed.revision, changes: applied.changes, added: applied.added, analysis: analysisDigest(finalA) }, `Applied ${applied.changes.length} change(s) → rev ${committed.project.revisionNumber}\n${applied.changes.map((c) => `• ${c}`).join('\n')}\nStatuses: ${finalA.statuses.map((s) => `${s.id}=${s.state.toUpperCase()}`).join(' | ')}`);
      return 0;
    }

    case 'chat': {
      const cargs = positionals.slice(1); // [projectRef?, ...messageWords]
      let ref: string | undefined;
      let msgWords = cargs;
      if (cargs[0] === 'active' || store.state.projects.some((x) => x.id === cargs[0] || x.id.startsWith(cargs[0]))) {
        ref = cargs[0];
        msgWords = cargs.slice(1);
      } else if (cargs[0] && /^(proj_|project)/.test(cargs[0])) {
        ref = cargs[0];
        msgWords = cargs.slice(1);
      }
      let msg = msgWords.join(' ');
      // Preserve original punctuation/quoting for the message by taking the raw suffix after the project ref if provided.
      if (ref) {
        const idx = argv.indexOf(ref);
        msg = argv.slice(idx + 1).filter((a) => a !== '--local' && a !== '--json').join(' ');
      }
      if (!msg.trim()) throw new Error('Message text is required.');
      const p = resolveProject(ref);
      const forceLocal = has('--local');
      const result = await handleChatMessage(store, p.id, msg, { forceLocal });
      out({ projectId: result.projectId, mode: result.mode, changed: result.changed, showOnlyChanged: !!result.showOnlyChanged, assistant: result.assistantMessage, project: result.project, analysis: result.analysis ? analysisDigest(result.analysis) : undefined, revision: result.project?.revisionNumber }, result.assistantMessage.content);
      return 0;
    }

    case 'validate': {
      const p = resolveProject(p0);
      const a = analyze(p);
      const failing = a.issues.filter((i) => i.severity === 'error');
      out({ projectId: p.id, revision: p.revisionNumber, counts: a.counts, statuses: a.statuses, deliverables: a.deliverables, errors: failing, warnings: a.issues.filter((i) => i.severity === 'warning'), shed: a.shed ? { status: a.shed.status, message: a.shed.message, relaxations: a.shed.relaxations } : undefined }, [
        `Validation ${p.id} rev ${p.revisionNumber}: ${a.counts.errors} error(s), ${a.counts.warnings} warning(s)`,
        ...a.statuses.map((s) => `  ${s.id.padEnd(13)} ${s.state.toUpperCase().padEnd(10)} ${s.summary}`),
        ...failing.slice(0, 20).map((e) => `  ERROR ${e.code}: ${e.title} — ${e.message.slice(0, 200)}`),
        ...(a.shed ? [`  Shed search: ${a.shed.status.toUpperCase()} — ${a.shed.message}`] : []),
      ].join('\n'));
      return failing.length > 0 ? 1 : 0;
    }

    case 'candidates': {
      const p = resolveProject(p0);
      const a = analyze(p);
      if (!a.shed) throw new Error('No shed structure in this project.');
      out({ projectId: p.id, revision: p.revisionNumber, shed: a.shed }, [
        `Shed search: ${a.shed.status.toUpperCase()} — ${a.shed.evaluated} evaluated, ${a.shed.candidates.length} feasible`,
        a.shed.message,
        ...a.shed.candidates.map((c) => `  ${c.ranked}. ${c.id} — ${c.label} | cuts ${c.score.fieldCuts} rips ${c.score.sheetRips} checkout $${c.score.purchaseCost.toFixed(2)} area ${c.score.usableAreaSqFt} sq ft`),
        ...a.shed.relaxations.map((r) => `  RELAX: ${r.change} — ${r.quantified}`),
      ].join('\n'));
      return 0;
    }

    case 'undo':
    case 'redo': {
      const p = resolveProject(p0);
      const res = cmd === 'undo' ? store.undo(p.id) : store.redo(p.id);
      if (!res.project) {
        out({ ok: false, message: res.message }, res.message);
        return 1;
      }
      const a = analyze(res.project);
      out({ ok: true, message: res.message, project: res.project, analysis: analysisDigest(a) }, `${res.message} → rev ${res.project.revisionNumber}; errors ${a.counts.errors}, warnings ${a.counts.warnings}`);
      return 0;
    }

    case 'revisions': {
      const p = resolveProject(p0);
      const revs = store.listRevisions(p.id).map((r) => ({ id: r.id, revisionNumber: r.revisionNumber, createdAt: r.createdAt, label: r.label, summary: r.summary, analysisSummary: r.analysisSummary, isCurrent: r.revisionNumber === p.revisionNumber }));
      const redo = (store.state.redo ?? []).filter((x) => x.projectId === p.id).map((x) => ({ revisionNumber: x.revision.revisionNumber, label: x.revision.label }));
      out({ projectId: p.id, revisions: revs, redo }, [...revs.map((r) => `${r.isCurrent ? '*' : ' '} r${r.revisionNumber} ${r.id} — ${r.label} (${r.createdAt}) ${r.analysisSummary ? `[errors ${r.analysisSummary.errors}, $${r.analysisSummary.grandTotal.toFixed(2)}]` : ''}`), ...(redo.length ? [`  redo available: ${redo.map((x) => `r${x.revisionNumber}`).join(', ')}`] : [])].join('\n'));
      return 0;
    }

    case 'restore': {
      const p = resolveProject(p0);
      const rev = flag('--rev');
      if (!rev) throw new Error('--rev <revisionId|number> is required.');
      const target = store.listRevisions(p.id).find((r) => r.id === rev || String(r.revisionNumber) === rev);
      if (!target) throw new Error('Revision not found.');
      const restored = store.restoreRevision(p.id, target.id, { analysis: analyze(target.snapshot) });
      const a = analyze(restored.project);
      out({ project: restored.project, revision: restored.revision, analysis: analysisDigest(a) }, `Restored rev ${target.revisionNumber} content as new rev ${restored.project.revisionNumber}`);
      return 0;
    }

    case 'fork': {
      const p = resolveProject(p0);
      const rev = flag('--rev');
      const target = rev ? store.listRevisions(p.id).find((r) => r.id === rev || String(r.revisionNumber) === rev) : store.listRevisions(p.id).find((r) => r.revisionNumber === p.revisionNumber);
      if (rev && !target) throw new Error('Revision not found.');
      const fork = store.forkProject(p.id, { name: flag('--name') || undefined, revisionId: rev, analysis: analyze(target?.snapshot ?? p) });
      const a = analyze(fork.project);
      out({ project: fork.project, revision: fork.revision, analysis: analysisDigest(a) }, `Forked into ${fork.project.id} — ${fork.project.name}`);
      return 0;
    }

    case 'constraint': {
      const p = resolveProject(p0);
      const key = flag('--key');
      const rawVal = flag('--value');
      if (!key || rawVal === undefined) throw new Error('--key and --value are required.');
      const value: unknown = rawVal === 'true' || rawVal === 'on' ? true : rawVal === 'false' || rawVal === 'off' ? false : rawVal;
      const prevA = analyze(p);
      const applied = applyOperations(p, [{ op: 'setConstraintByKey', key, value }], { library: store.state.library, catalog: cat(), inventory: inv() });
      const nextA = analyze(applied.project);
      const committed = store.commitProject({ ...applied.project, lastChangeSummary: applied.changes }, { expectedBaseRevision: p.revisionNumber, label: `Constraint ${key}`, summary: applied.changes, analysis: nextA });
      const finalA = analyze(committed.project);
      out({ project: committed.project, changes: applied.changes, counts: finalA.counts, shed: finalA.shed ? { status: finalA.shed.status, message: finalA.shed.message, relaxations: finalA.shed.relaxations } : undefined, analysis: analysisDigest(finalA) }, `${applied.changes.join('; ')} → rev ${committed.project.revisionNumber}; errors ${finalA.counts.errors}${finalA.shed ? `; shed search ${finalA.shed.status.toUpperCase()}: ${finalA.shed.message}` : ''}`);
      void prevA;
      return 0;
    }

    case 'export': {
      const p = resolveProject(p0);
      const a = analyze(p);
      const dir = flag('--dir') || store.exportsDir;
      const bundle = await createExportBundle(p, a, dir);
      out(bundle, `Exported rev ${p.revisionNumber} → ${bundle.path}\nZIP: ${path.join(dir, bundle.zip)} (${(bundle.sizeBytes / 1024).toFixed(1)} KB, ${bundle.files.length} files)`);
      return 0;
    }

    case 'render': {
      const p = resolveProject(p0);
      const outDir = flag('--out');
      if (!outDir) throw new Error('--out <dir> is required.');
      fs.mkdirSync(outDir, { recursive: true });
      const a = analyze(p);
      const files = { 'plan.svg': renderPlanSvg(p, a, { width: 1200 }), 'cut-maps.svg': renderCutMapsSvg(p, a), 'drawings.html': renderDrawingsHtml(p, a) };
      for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(outDir, n), c, 'utf8');
      out({ projectId: p.id, revision: p.revisionNumber, outDir, files: Object.keys(files) }, `Rendered drawings → ${outDir} (${Object.keys(files).join(', ')})`);
      return 0;
    }

    case 'inventory': {
      out({ inventory: store.state.inventory }, store.state.inventory.map((i) => `${i.kind.padEnd(6)} ${i.qty.toString().padStart(5)} ${i.unitCost ? `$${i.unitCost}`.padStart(7) : ''}  ${i.name}`).join('\n'));
      return 0;
    }

    case 'apply-inventory': {
      const p = resolveProject(p0);
      const a = analyze(p);
      if (a.counts.errors > 0) throw new Error('Resolve red validation errors before deducting inventory.');
      const updated = inv().map((it) => ({ ...it, qty: Math.max(0, a.inventory.inventoryRemaining[it.id] ?? it.qty) }));
      store.setInventory(updated);
      out({ inventory: store.state.inventory, message: 'Deducted used stock/hardware. Offcuts are not added back automatically.' }, `Deducted used stock for ${p.id} rev ${p.revisionNumber}. ${store.state.inventory.filter((i) => i.qty === 0).length} inventory line(s) now at zero.`);
      return 0;
    }

    case 'catalog': {
      const q = (flag('--query') || '').toLowerCase();
      const items = store.state.catalog.filter((c) => !q || `${c.name} ${c.itemKey} ${c.material ?? ''} ${c.nominal ?? ''}`.toLowerCase().includes(q));
      out({ items }, items.slice(0, 80).map((c) => `${c.itemKey.padEnd(34)} $${c.price === null ? '???' : c.price.toFixed(2).padStart(7)} ${c.priceConfidence.padEnd(8)} ${c.availability.padEnd(9)} ${c.name}`).join('\n'));
      return 0;
    }

    case 'library': {
      const sub = rest[0];
      if (sub === 'list' || !sub) {
        out({ library: store.state.library }, store.state.library.map((l) => `${l.id}  ${l.name}  ${l.dims.width.toFixed(1)}x${l.dims.depth.toFixed(1)}x${l.dims.height.toFixed(1)} in  ${l.weightLb} lb  [${l.category}]`).join('\n') || 'Library is empty.');
        return 0;
      }
      if (sub === 'add') {
        const p = resolveProject(positionals[2]);
        const nodesRaw = flag('--nodes');
        const name = flag('--name');
        if (!nodesRaw || !name) throw new Error('library add <projectId> --nodes <id1,id2> --name <name>');
        const ids = nodesRaw.split(',').map((s) => s.trim()).filter(Boolean);
        const resolvedIds = ids.map((id) => p.design.nodes.find((n) => n.id === id || n.id.startsWith(id))?.id).filter((x): x is string => !!x);
        if (resolvedIds.length !== ids.length) throw new Error('One or more node ids were not found in the project.');
        const analysis = analyze(p);
        const item = createLibrarySnapshot(p, analysis, { name, nodeIds: resolvedIds, description: flag('--description') });
        const stored = store.addLibrary(item);
        out({ item: stored }, `Saved reusable assembly "${stored.name}" [${stored.id}] — ${stored.dims.width.toFixed(1)} x ${stored.dims.depth.toFixed(1)} x ${stored.dims.height.toFixed(1)} in, ${stored.weightLb} lb`);
        return 0;
      }
      throw new Error('Use "library list" or "library add ...".');
    }

    case 'provider':
      out(providerStatus(store.state.provider), JSON.stringify(providerStatus(store.state.provider), null, 2));
      return 0;

    case 'report': {
      const p = resolveProject(p0);
      const a = analyze(p);
      if (has('--checklist')) console.log(shoppingChecklistMarkdown(p, a));
      else if (has('--cutlist-csv')) console.log(cutListCsv(a));
      else if (has('--shopping-csv')) console.log(shoppingCsv(p, a));
      else console.log(buildReportMarkdown(p, a));
      return 0;
    }

    default:
      console.error(`Unknown command "${cmd}". Run "help".`);
      return 1;
  }
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((err) => {
    if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2));
    else console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
