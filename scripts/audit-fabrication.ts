#!/usr/bin/env npx tsx
/**
 * Separately runnable fabrication auditor.
 *
 * Usage:
 *   npx tsx scripts/audit-fabrication.ts <export-folder> [--json <report.json>] [--quiet]
 *
 * Reads ONLY the frozen packet files in the export folder:
 *   fabrication-manifest.json, project.json, shopping.csv
 * It does not open data/buildworks.json or import fabrication/allocation helpers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { auditFabricationPacket, auditReportText } from '../src/audit/fabricationAudit';

function main(): void {
  const args = process.argv.slice(2);
  const folder = args.find((a) => !a.startsWith('--'));
  if (!folder) {
    console.error('Usage: npx tsx scripts/audit-fabrication.ts <export-folder> [--json <report.json>] [--quiet]');
    process.exit(2);
  }
  const jsonIdx = args.indexOf('--json');
  const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : undefined;
  const quiet = args.includes('--quiet');
  const dir = path.resolve(folder);
  const manifestPath = path.join(dir, 'fabrication-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error(`No fabrication-manifest.json found in ${dir}. Export a bundle first, or pass a folder that contains an exported packet.`);
    process.exit(2);
  }
  let manifest: any;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
  catch (e) { console.error(`Could not parse fabrication-manifest.json: ${(e as Error).message}`); process.exit(2); }
  const projectJsonPath = path.join(dir, 'project.json');
  const shoppingPath = path.join(dir, 'shopping.csv');
  const projectJson = fs.existsSync(projectJsonPath) ? JSON.parse(fs.readFileSync(projectJsonPath, 'utf8')) : undefined;
  const shoppingCsv = fs.existsSync(shoppingPath) ? fs.readFileSync(shoppingPath, 'utf8') : undefined;
  const result = auditFabricationPacket({ manifest, projectJson, shoppingCsv });
  const report = auditReportText(result);
  if (!quiet) process.stdout.write(report);
  if (jsonOut) {
    const out = path.resolve(jsonOut);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8');
    if (!quiet) process.stdout.write(`JSON audit report written to ${out}\n`);
  }
  process.exit(result.ok ? 0 : 1);
}

main();
