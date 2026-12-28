import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { releaseSummary } from '../engine/readiness';
import type { Analysis, Project } from '../engine/types';
import { buildObj, buildPrintHtml, buildProjectJson, buildReportMarkdown, cutListCsv, cutMapCsv, shoppingChecklistMarkdown, shoppingCsv } from '../engine/reports';
import { renderCutMapsSvg, renderDrawingsHtml, renderPlanSvg } from '../engine/drawings';
import { buildFabricationManifest } from '../engine/fabricationManifest';
import { buildFloorLayout, renderFloorLayoutSvg } from '../engine/floorLayout';
import { buildPortableChecklistHtml, shoppingFingerprint } from '../engine/portableChecklist';
import { renderCutLabelsHtml, renderFloorLayoutTiledHtml, renderCutWorkflowHtml } from '../engine/printables';
import { renderRidgeSectionSvg, renderWallSeatSvg, renderRafterFabricationSvg, renderRafterTemplateHtml } from '../engine/roofDrawings';
import type { PhysicalEvent, PhysicalLedger } from '../engine/physical';

export interface ExportBundleResult {
  folder: string;
  zip: string;
  path: string;
  files: string[];
  sizeBytes: number;
  revisionNumber: number;
  generatedAt: string;
}

export function safeExportName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'project';
}

export function exportStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Write a complete revision-stamped export folder and ZIP using one consistent analysis. */
export async function createExportBundle(project: Project, analysis: Analysis, exportsDir: string, opts: { folderName?: string; physical?: { journal: PhysicalEvent[]; ledger: PhysicalLedger; summary: string[] } } = {}): Promise<ExportBundleResult> {
  const physical = opts.physical;
  fs.mkdirSync(exportsDir, { recursive: true });
  const requested = opts.folderName ?? `${safeExportName(project.name)}-r${project.revisionNumber}-${exportStamp()}-${crypto.randomUUID().slice(0,8)}`;
  if (!/^[a-z0-9][a-z0-9_-]{0,160}$/i.test(requested)) throw new Error('Invalid export folder name.');
  let folder=requested;
  if (fs.existsSync(path.join(exportsDir,folder)) || fs.existsSync(path.join(exportsDir,folder+'.zip'))) folder=requested+'-'+crypto.randomUUID().slice(0,8);
  const dir = path.join(exportsDir, folder);
  const staging = path.join(exportsDir,'.staging-'+crypto.randomUUID());
  const files: Record<string, string> = {
    'project.json': buildProjectJson(project, analysis),
    'analysis.json': JSON.stringify(analysis, null, 2),
    'report.md': buildReportMarkdown(project, analysis, { physicalSummary: physical?.summary }),
    'shopping-checklist.md': shoppingChecklistMarkdown(project, analysis),
    'shopping-checklist.html': buildPortableChecklistHtml(project, analysis, { frozen: true, frozenAt: new Date().toISOString(), fingerprint: shoppingFingerprint(project, analysis) }),
    'cutlist.csv': '\uFEFF' + cutListCsv(analysis),
    'shopping.csv': '\uFEFF' + shoppingCsv(project, analysis),
    'cut-map.csv': '\uFEFF' + cutMapCsv(analysis),
    'model.obj': buildObj(project, analysis),
    'drawings.html': renderDrawingsHtml(project, analysis),
    'cut-maps.svg': renderCutMapsSvg(project, analysis),
    'plan.svg': renderPlanSvg(project, analysis, { width: 1200 }),
    'floor-layout.svg': renderFloorLayoutSvg(buildFloorLayout(project, analysis)),
    'floor-layout-tiled.html': renderFloorLayoutTiledHtml(project, analysis),
    'cut-labels.html': renderCutLabelsHtml(project, analysis),
    'cut-workflow.html': renderCutWorkflowHtml(project, analysis),
    'roof-ridge-section.svg': analysis.roof ? renderRidgeSectionSvg(project, analysis) : '',
    'roof-wall-seat.svg': analysis.roof ? renderWallSeatSvg(project, analysis) : '',
    'rafter-right-fabrication.svg': analysis.roof ? renderRafterFabricationSvg(project, analysis, 'right') : '',
    'rafter-left-fabrication.svg': analysis.roof ? renderRafterFabricationSvg(project, analysis, 'left') : '',
    'rafter-template-right.html': analysis.roof ? renderRafterTemplateHtml(project, analysis, 'right') : '',
    'rafter-template-left.html': analysis.roof ? renderRafterTemplateHtml(project, analysis, 'left') : '',
    'fabrication-manifest.json': JSON.stringify(buildFabricationManifest(project, analysis), null, 2),
    'print.html': buildPrintHtml(project, analysis),
    'physical-journal.json': JSON.stringify({ format: 'buildworks-physical-journal', exportedAt: new Date().toISOString(), projectId: project.id, revisionNumber: project.revisionNumber, journal: physical?.journal ?? [], ledger: physical?.ledger ?? null }, null, 2),
    'README.txt': [
      `BuildWorks export — ${project.name} — revision ${project.revisionNumber}`,
      `Generated: ${new Date().toISOString()}`,
      'Status: DRAFT — not construction-ready.',
      releaseSummary(analysis),
      ...((analysis.readiness ?? []).map(r => `${r.label}: ${r.state}: ${r.reasons.join(' ')}`)),
      '',
      'Contents:',
      '  project.json            editable, versioned project + analysis digest',
      '  analysis.json           full computed analysis (geometry, checks, stock plan)',
      '  report.md               complete draft report (assumptions, checks, solver, sources)',
      '  shopping-checklist.md   printable one-trip checklist grouped by department',
      '  shopping-checklist.html portable offline phone/print checklist with tick export for reconciliation',
      '  cutlist.csv             all parts with source stock, cut ops and stock/buy split',
      '  shopping.csv            itemized editable shopping lines with links and check states',
      '  cut-map.csv             every cut unit placed on a stock sheet/board with coordinates',
      '  drawings.html           dimensioned plan, four elevations and cut maps with scale bars',
      '  print.html              drawing set with Print / Save PDF button',
      '  cut-maps.svg / plan.svg vector assets',
      '  floor-layout.svg        ONE true-scale master floor drawing of all assigned materials (unscaled package strip marked)',
      '  floor-layout-tiled.html the same master floor layout tiled across overlapping letter pages with row/column index',
      '  cut-labels.html         printable cut labels (one per cut unit: size, material, stock copy, cut ops, edges, step, unit ID)',
      '  cut-workflow.html       phone-friendly cut workflow: guillotine cut order + tap-to-tick unit checklist (local browser storage only)',
      '  roof-ridge-section.svg   transverse ridge section with actual finished rafter profiles, cut labels and dimensions (blank when no shed roof)',
      '  roof-wall-seat.svg       wall-seat/eave detail with plate, trimmed side sheathing, rafter seat/heel/tail and dimensions',
      '  rafter-{left,right}-fabrication.svg stock-local blank, numbered cuts, waste, stations and angles',
      '  rafter-template-{left,right}.html optional 1:1 printable templates with 6 in calibration bar',
      '  fabrication-manifest.json typed supply/demand/cut/geometry/hardware manifest + roofEvidence for the independent fabrication auditor',
      '  model.obj               lightweight 3D geometry (box approximation, inches, Y-up)',
      '  physical-journal.json   append-only physical events, short-cut/offcut/installed record and ledger (independent of design undo)',
      '',
      'Independent fabrication audit (runs on this folder without the live database):',
      '  npx tsx scripts/audit-fabrication.ts "<this folder>"',
      '',
      'Caveats: prices are sample estimates unless the catalog marks them verified; live store stock is not queried.',
      'The key-free local parser is not an AI model. See report.md for limitations, sources and unresolved review items.',
    ].join('\r\n'),
  };
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(`${folder}/${name}`, content);
  const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const zipName = `${folder}.zip`;
  const zipPath = path.join(exportsDir, zipName);
  const stagingZip = staging+'.zip';
  let placedDir=false, placedZip=false;
  try {
    fs.mkdirSync(staging,{mode:0o700});
    for (const [name,content] of Object.entries(files)) fs.writeFileSync(path.join(staging,name),content,{encoding:'utf8',flag:'wx',mode:0o600});
    fs.writeFileSync(stagingZip,zipBuf,{flag:'wx',mode:0o600});
    if(fs.existsSync(dir)||fs.existsSync(zipPath)) throw new Error('Export name is already in use; retry to choose a new name.');
    // Both complete copies exist before publication; list ignores staging directories.
    fs.renameSync(stagingZip,zipPath); placedZip=true;
    fs.renameSync(staging,dir); placedDir=true;
    return { folder, zip: zipName, path: dir, files: Object.keys(files), sizeBytes: zipBuf.length, revisionNumber: project.revisionNumber, generatedAt: new Date().toISOString() };
  } catch (e) {
    if(placedZip&&!placedDir) try {fs.unlinkSync(zipPath);}catch{/* retain reportable error */}
    throw e;
  } finally {
    // Only remove the unique temporary paths created by this run.
    try{fs.rmSync(staging,{recursive:true,force:true});}catch{}
    try{fs.unlinkSync(stagingZip);}catch{}
  }
}
