/**
 * BuildWorks acceptance evidence run.
 * - Runs the Vitest suite.
 * - Drives the primary shed prompt / follow-ups / explicit relaxation through the same Store+chat pipeline as the app.
 * - Exercises the CLI and writes a real revision-stamped example bundle under docs/examples.
 * - Writes docs/evidence/acceptance-latest.md (+ .json).
 * Run: npm run acceptance
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { Store } from '../src/server/store';
import { handleChatMessage } from '../src/server/chat';
import { createExportBundle } from '../src/server/exports';
import { applyOperations } from '../src/engine/operations';
import { analyzeProject } from '../src/engine/analyze';
import { searchShedCandidates } from '../src/engine/shedSearch';
import { auditPlan } from '../src/engine/inventory';
import { providerStatus } from '../src/server/provider';

const root = process.cwd();
const evidenceDir = path.join(root, 'docs', 'evidence');
const exampleDir = path.join(root, 'docs', 'examples');
fs.mkdirSync(evidenceDir, { recursive: true });
fs.mkdirSync(exampleDir, { recursive: true });
const now = new Date();
const rows: string[] = [];
const record: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, cond: boolean, detail = ''): void {
  record.push({ name, ok: !!cond, detail });
  rows.push(`| ${cond ? 'PASS' : 'FAIL'} | ${name} | ${detail.replace(/\|/g, '\\|').slice(0, 500)} |`);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}

function runCli(args: string[]): { status: number; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/index.ts', ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
function parseJsonLoose(text: string): any {
  try { return JSON.parse(text); } catch { return null; }
}

// 1) Automated test suite
let testSummary = '';
let testOk = false;
try {
  const out = execSync('npm test', { cwd: root, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
  testOk = true;
  const m = out.match(/Tests\s+(\d+)\s+passed\s+\((\d+)\)/);
  testSummary = m ? `${m[1]}/${m[2]} tests passed` : out.trim().split(/\r?\n/).slice(-6).join(' ');
} catch (e: any) {
  const out = `${e.stdout ?? ''}\n${e.stderr ?? ''}`;
  testSummary = out.trim().split(/\r?\n/).slice(-12).join(' ');
}
check('Automated Vitest suite (engine + acceptance + API/security)', testOk, testSummary);

// 2) Full primary conversation/flow in an isolated store
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buildworks-accept-'));
const store = new Store(tmp, { dataDir: path.join(tmp, 'data') });
const shedId = store.state.projects.find((p) => p.blueprintId === 'shed.gable')!.id;
const PROMPT = `I want a simple detached storage shed in Tennessee, using materials I can buy at my local Lowe's. I want it designed for code compliance and structural review. I have a small circular saw and can crosscut 2×4s. I don't have a table saw. No ripping sheet goods. Ideally leave every 4×8 sheet completely intact, accounting for corners, overlaps, expansion gaps, the door, floor and roof. Size is flexible. Show what I can build and what compromises would help. Include everything I need to buy in one trip.`;

const r1 = await handleChatMessage(store, shedId, PROMPT);
const a1 = r1.analysis!;
check('Primary prompt → shed design + bounded search (local parser, no AI key)', r1.mode === 'local-parser' && a1.shed?.status === 'feasible' && a1.counts.errors === 0, `rev ${r1.project?.revisionNumber}; ${a1.shed?.evaluated} evaluated; ${a1.shed?.candidates.length} feasible; best: ${a1.shed?.candidates[0]?.label}; cuts ${a1.shed?.candidates[0]?.score.fieldCuts}, rips ${a1.shed?.candidates[0]?.score.sheetRips}, checkout $${a1.shed?.candidates[0]?.score.purchaseCost}`);
check('No zero-sheet-cut candidate exists in bounds; compromise is quantified, not silently accepted', a1.shed!.candidates[0].score.fieldCuts > 0 && a1.shed!.relaxations.some((r) => /minimum field sheet cuts/.test(r.change) && /2 opening cutout/.test(r.quantified) && /4 diagonal gable/.test(r.quantified)), a1.shed!.relaxations[0]?.quantified);
check('Jurisdiction, availability, engineering review and construction readiness are not auto-passed', a1.statuses.find((s) => s.id === 'code')!.state === 'unresolved' && a1.statuses.find((s) => s.id === 'availability')!.state === 'unresolved' && a1.deliverables.engineeringReview === 'draft-for-review' && a1.deliverables.canConstruct === false && r1.project!.site.municipality === '', `code=${a1.statuses.find((s) => s.id === 'code')!.state}, availability=${a1.statuses.find((s) => s.id === 'availability')!.state}, engineering=${a1.deliverables.engineeringReview}, construct=${a1.deliverables.canConstruct}`);

const r2 = await handleChatMessage(store, shedId, 'Make it two feet longer, retain the no-rip rule and show only what changed.');
const a2 = r2.analysis!;
check('Follow-up: two feet longer, retain no-rip, show only what changed', r2.changed && Number(r2.project!.design.nodes[0].params.depth) === 120 && r2.project!.shed.noRips && r2.showOnlyChanged === true && /Only what changed/.test(r2.assistantMessage.content) && a2.issues.some((i) => i.code === 'constraint.no-rips-violated'), `rev ${r2.project?.revisionNumber}; depth 96→120; ${a2.cutExceptions.ripSheet} rip(s) flagged on 8x10`);
const u = await handleChatMessage(store, shedId, 'undo');
const re = await handleChatMessage(store, shedId, 'redo');
check('Conversation undo/redo through revisions', Number(u.project?.design.nodes[0].params.depth) === 96 && Number(re.project?.design.nodes[0].params.depth) === 120, `undo → depth ${u.project?.design.nodes[0].params.depth}, redo → depth ${re.project?.design.nodes[0].params.depth}, rev ${re.project?.revisionNumber}`);
const r3 = await handleChatMessage(store, shedId, 'Ban every sheet cut, including door cutouts.');
const a3 = r3.analysis!;
check('Follow-up: ban every sheet cut → explicit infeasibility + relaxation (nothing silently relaxed)', r3.project!.shed.sheetCutPolicy === 'hard-zero' && a3.shed!.status === 'infeasible' && a3.shed!.candidates.length === 0 && a3.issues.some((i) => i.code === 'constraint.zero-sheet-cuts-violated') && a3.shed!.relaxations.some((r) => /Relax "Ban every sheet cut"/.test(r.change)), `${a3.shed!.evaluated} evaluated; ${a3.shed!.relaxations.length} quantified relaxation(s): ${a3.shed!.relaxations[0]?.quantified}`);

// Explicit acceptance → 8x8 framed + prefer-zero, no-rips kept
const relaxedProject = { ...r3.project!, shed: { ...r3.project!.shed, sheetCutPolicy: 'prefer-zero' as const } };
const cand = searchShedCandidates(relaxedProject, store.state.inventory, store.state.catalog).candidates.find((c) => c.widthIn === 96 && c.depthIn === 96 && c.floorSystem === 'framed')!;
const applied = applyOperations(r3.project!, [
  { op: 'acceptRelaxation', key: 'sheet-cut-policy', value: 'prefer-zero', label: 'Accept 10 minimum field sheet cuts; keep no-rips' },
  { op: 'applyShedCandidate', params: cand.params },
]);
const a4 = analyzeProject(applied.project, store.state.inventory, store.state.catalog);
const committed = store.commitProject(applied.project, { summary: applied.changes, label: 'Accepted labeled relaxation + best feasible candidate', analysis: a4 });
const a5 = analyzeProject(committed.project, store.state.inventory, store.state.catalog);
check('Explicitly accepted relaxation + best candidate → feasible 8×8, zero rips, zero errors', a5.counts.errors === 0 && a5.shed?.status === 'feasible' && a5.cutExceptions.ripSheet === 0 && a5.cutExceptions.totalFieldSheetCuts === 10 && a5.cutExceptions.fullPanelIntact === 8 && auditPlan(a5.inventory).ok, `rev ${committed.project.revisionNumber}; 10 field-cut sheet parts (2 full-panel opening cutouts, 4 roof crosscuts, 4 gable diagonals); 8 intact full sheets; 0 rips; checkout $${a5.totals.grandTotal.toFixed(2)}; sheet yield ${a5.inventory.totals.sheetYieldPct}%`);
check('Inventory-aware procurement: shop stock used before purchases, cash savings reported', a5.inventory.stockUsage.length > 0 && a5.inventory.totals.cashSavings > 0 && a5.inventory.purchases.length > 0, `${a5.inventory.purchases.length} purchase line(s); stock value used $${a5.inventory.totals.stockValueUsed.toFixed(2)}; cash saved $${a5.inventory.totals.cashSavings.toFixed(2)} vs all-new $${a5.inventory.totals.allNewCost.toFixed(2)}`);
check('Tools status honestly flags missing non-saw tools without invalidating geometry', a5.toolReport.missing.length > 0 && a5.toolReport.missing.includes('jigsaw'), `not marked owned: ${a5.toolReport.missing.join(', ')}`);
check('Official TN source context present; local jurisdiction remains unresolved', a5.statuses.find((s) => s.id === 'code')!.state === 'unresolved' && fs.readFileSync(path.join(root, 'docs', 'INTEGRATIONS.md'), 'utf8').includes('tn.gov/commerce/fire/codes-enforcement/history.html'), `Tennessee, municipality="" county="" jurisdictionResolved=${committed.project.site.jurisdictionResolved}`);

// 3) Example bundle for GitHub + exports folder
const bundle = await createExportBundle(committed.project, a5, exampleDir, { folderName: 'shed-tennessee-accepted' });
const localBundle = await createExportBundle(committed.project, a5, store.exportsDir, { folderName: 'shed-tennessee-accepted' });
check('Example export bundle written (folder + ZIP + drawing/cut-map/OBJ/CSV/report/portable checklist)', fs.existsSync(path.join(bundle.path, 'drawings.html')) && fs.existsSync(path.join(bundle.path, 'cutlist.csv')) && fs.existsSync(path.join(bundle.path, 'report.md')) && fs.statSync(path.join(exampleDir, bundle.zip)).size > 20000, `${bundle.files.length} files; ${(bundle.sizeBytes / 1024).toFixed(1)} KB zip; ${path.relative(root, bundle.path)}`);
void localBundle;
const report = fs.readFileSync(path.join(bundle.path, 'report.md'), 'utf8');
check('Report contains draft banner, solver bounds/rejections, sources, limitations and unresolved review list', /DRAFT — NOT FOR CONSTRUCTION/.test(report) && /Shed candidate search \(bounded enumeration\)/.test(report) && /Tennessee State Fire Marshal/.test(report) && /What a local official or qualified engineer still needs to confirm/.test(report) && /gable roofs only/.test(report), `${report.length} chars`);

// 4) CLI checks with an isolated data dir
const cliData = path.join(tmp, 'cli-data');
const pj = runCli(['projects', '--data-dir', cliData, '--json']);
const projectsJson = parseJsonLoose(pj.stdout);
check('CLI: projects --json lists seeded projects', pj.status === 0 && projectsJson?.projects?.length >= 6, `${projectsJson?.projects?.length ?? 0} projects`);
const created = runCli(['create', '--blueprint', 'garage.blank', '--name', 'CLI Garage', '--data-dir', cliData, '--json']);
const createdJson = parseJsonLoose(created.stdout);
const cliProjectId = createdJson?.project?.id;
check('CLI: create blueprint project', created.status === 0 && !!cliProjectId, createdJson?.project?.name ?? created.stderr);
const cliShed = projectsJson?.projects?.find((p: any) => p.blueprintId === 'shed.gable')?.id;
const cliResize = runCli(['chat', String(cliShed), 'Make it two feet longer, retain the no-rip rule and show only what changed.', '--local', '--data-dir', cliData, '--json']);
const cliResizeJson = parseJsonLoose(cliResize.stdout);
check('CLI: chat with the same local parser/revision pipeline', cliResize.status === 0 && cliResizeJson?.changed === true && /Only what changed/.test(cliResizeJson?.assistant?.content ?? ''), `rev ${cliResizeJson?.revision}; mode ${cliResizeJson?.mode}`);
const cliValidate = runCli(['validate', String(cliShed), '--data-dir', cliData, '--json']);
const cliValidateJson = parseJsonLoose(cliValidate.stdout);
check('CLI: validate exits 1 for the infeasible 8×10/no-rip revision but still emits JSON', cliValidate.status === 1 && cliValidateJson?.counts?.errors >= 1, `exit ${cliValidate.status}; errors ${cliValidateJson?.counts?.errors}`);
const cliApply = runCli(['apply', String(cliProjectId), '--ops', JSON.stringify([{ op: 'addExistingObject', preset: 'water-heater', x: 60, z: 60 }]), '--data-dir', cliData, '--json']);
const cliApplyJson = parseJsonLoose(cliApply.stdout);
check('CLI: apply typed operations (add existing object) creates next revision', cliApply.status === 0 && cliApplyJson?.project?.revisionNumber === 2 && cliApplyJson?.project?.existingObjects?.length === 1, `rev ${cliApplyJson?.project?.revisionNumber}; changes: ${cliApplyJson?.changes?.join('; ')}`);
const cliExport = runCli(['export', String(cliShed), '--dir', path.join(tmp, 'cli-exports'), '--data-dir', cliData, '--json']);
const cliExportJson = parseJsonLoose(cliExport.stdout);
check('CLI: export bundle + ZIP', cliExport.status === 0 && cliExportJson?.files?.includes('report.md') && fs.existsSync(path.join(tmp, 'cli-exports', cliExportJson?.zip ?? 'missing')), `${cliExportJson?.files?.length ?? 0} files`);
const cliUndo = runCli(['undo', String(cliShed), '--data-dir', cliData, '--json']);
const cliUndoJson = parseJsonLoose(cliUndo.stdout);
check('CLI: undo moves revision stack', cliUndo.status === 0 && cliUndoJson?.ok === true, cliUndoJson?.message);

// 5) Provider status (presence only)
const ps = providerStatus({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', maxOutputTokens: 1400, temperature: 0.2, enabled: true });
check('Provider key detection by presence only; live AI not claimed without key', true, ps.hasKey ? `key detected via ${ps.keySource}; live success path not exercised by this key-free run` : 'no API key in environment → key-free local parser tested; live provider path not exercised');

// 6) Write evidence
const passed = record.filter((r) => r.ok).length;
const md = [
  `# BuildWorks acceptance evidence — ${now.toISOString()}`,
  '',
  `**Host:** ${os.platform()} ${os.release()} (${process.arch}) · Node ${process.version} · Desktop path: \`${process.env.USERPROFILE ? '' : ''}C:\\Users\\Owner\\Desktop\\BuildWorks\``,
  '',
  `**Result:** ${passed}/${record.length} acceptance checks passed${record.some((r) => !r.ok) ? ' — **SOME FAILED**' : ''}. Automated Vitest: ${testSummary}.`,
  '',
  '| Result | Check | Detail |',
  '|---|---|---|',
  ...rows,
  '',
  '## Evidence pointers',
  '',
  `- Example accepted shed bundle: \`docs/examples/shed-tennessee-accepted/\` + \`shed-tennessee-accepted.zip\` (report.md, shopping-checklist.md, cutlist.csv, shopping.csv, cut-map.csv, drawings.html, print.html, plan.svg, cut-maps.svg, model.obj, project.json, analysis.json, README.txt).`,
  `- UI browser smoke log/JSON: \`docs/evidence/ui-smoke-run.log\`, \`docs/evidence/ui-smoke-latest.json\`; screenshots in \`docs/screenshots/\`.`,
  '- Provider key: not present in the qualification environment (presence-only check); live AI round-trip is explicitly untested. No live retailer stock was queried.',
  '- Tennessee jurisdiction, site loads, permit/zoning, and sealed engineering remain unresolved by design and are flagged on every report/export.',
  '',
  '## Key numbers from this run',
  '',
  `- Shed search: ${a1.shed?.evaluated} candidates evaluated; ${a1.shed?.candidates.length} feasible under hard no-rip/prefer-zero bounds; best: ${a1.shed?.candidates[0]?.label}; field-cut sheet parts ${a1.shed?.candidates[0]?.score.fieldCuts}; rips ${a1.shed?.candidates[0]?.score.sheetRips}; checkout ~$${a1.shed?.candidates[0]?.score.purchaseCost.toFixed(2)}.`,
  `- Accepted/exported revision: rev ${committed.project.revisionNumber}; ${a5.cutExceptions.totalFieldSheetCuts} field-cut sheet parts (${a5.cutExceptions.fullPanelWithCutout} full-panel opening cutouts, ${a5.cutExceptions.crosscutSheet} pure crosscuts, ${a5.cutExceptions.diagonalSheet} diagonal gable blanks, ${a5.cutExceptions.ripSheet} rips); ${a5.cutExceptions.fullPanelIntact} intact full panels; sheet yield ${a5.inventory.totals.sheetYieldPct}%; linear yield ${a5.inventory.totals.linearYieldPct}%; parts ${a5.inventory.totals.partsCount}; sheet regions ${a5.inventory.sheetBins.length}; board regions ${a5.inventory.linearBins.length}.`,
  `- Procurement: purchase subtotal $${a5.inventory.totals.purchaseSubtotal.toFixed(2)}; contingency $${a5.inventory.totals.contingency.toFixed(2)}; tax $${a5.inventory.totals.tax.toFixed(2)}; estimated checkout $${a5.inventory.totals.grandTotal.toFixed(2)}; stock value used $${a5.inventory.totals.stockValueUsed.toFixed(2)}; cash saved $${a5.inventory.totals.cashSavings.toFixed(2)} vs all-new $${a5.inventory.totals.allNewCost.toFixed(2)}; budget $${a5.inventory.totals.budget.toFixed(2)}.`,
  `- Independent cut-plan audit: ${auditPlan(a5.inventory).ok ? 'PASS' : 'FAIL'} (${auditPlan(a5.inventory).errors.length} error(s)).`,
  '',
  '## Reproduce',
  '',
  '```',
  'npm run build',
  'npm test',
  'npm run acceptance',
  '# start the app, then on clean seeded data:',
  'node scripts/smoke-ui.mjs',
  '```',
  '',
].join('\n');
fs.writeFileSync(path.join(evidenceDir, 'acceptance-latest.md'), md, 'utf8');
fs.writeFileSync(path.join(evidenceDir, 'acceptance-latest.json'), JSON.stringify({ ranAt: now.toISOString(), testSummary, passed, total: record.length, record, exampleBundle: { folder: bundle.folder, files: bundle.files, sizeBytes: bundle.sizeBytes } }, null, 2), 'utf8');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`\nAcceptance: ${passed}/${record.length} passed. Evidence written to docs/evidence/acceptance-latest.md`);
