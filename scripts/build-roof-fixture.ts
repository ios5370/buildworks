/**
 * Reproducible generator for the owner-screenshot before/after fixtures.
 * Synthetic same-parameter shed: 8x8 ft, 96 in walls, 3:12 gable, 2x4 rafters at 16 in, 12 in eave overhang,
 * 0 in gable overhang, on a 240x240x144 in scenario pad.
 *
 * Usage (from a BuildWorks worktree root):
 *   npx tsx scripts/build-roof-fixture.ts <out.json>
 * Round 4 (before) fixture: copy this file into a Round 4 (`687eb96`) worktree at scripts/ and run the same command.
 * Only parameters already supported by that tree are set, so the same input describes the pre-Round-5 roof.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import type { Operation } from '../src/engine/types';

const out = path.resolve(process.argv[2] || 'docs/round-5/fixtures/owner-fixture-r5-analysis.json');
const wanted: Record<string, unknown> = {
  width: 96, depth: 96, wallHeight: 96, pitch: 3, roofStyle: 'gable',
  rafterNominal: '2x4', rafterSpacing: 16, roofOverhangSide: 12, roofOverhangEnd: 0,
  floorSystem: 'framed', joistNominal: '2x6', joistSpacing: 16, studSpacing: 16,
  doorWidth: 36, doorHeight: 80, doorOffset: 0, doorHingeSide: 'left', doorSwingAngle: 95,
};
let project = createProjectFromBlueprint({ blueprintId: 'shed.gable', name: 'Owner fixture - 8x8 shed 3:12 2x4 rafters', space: { width: 240, depth: 240, height: 144, label: 'Scenario pad' } });
const node = project.design.nodes[0];
const ops: Operation[] = [{ op: 'setSpace', patch: { width: 240, depth: 240, height: 144, label: 'Scenario pad' } }];
for (const [key, value] of Object.entries(wanted)) {
  ops.push({ op: 'setNodeParam', nodeId: node.id, key, value } as Operation);
}
project = applyOperations(project, ops).project;
const analysis = analyzeWithoutSearch(project, defaultInventory(), buildDefaultCatalog()) as any;
const fixture = {
  projectParams: project.design.nodes[0].params,
  placement: project.design.nodes[0].placement,
  space: project.space,
  solids: analysis.scene.solids,
  issues: analysis.issues,
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(fixture));
console.log(`wrote ${out}: params=${Object.keys(fixture.projectParams).length}, solids=${fixture.solids.length}, issues=${fixture.issues.length}, placement=${JSON.stringify(fixture.placement)}`);
