import type { Analysis, InventoryItem, Project, PurchaseCatalogItem } from './types';
import { analyzeWithoutSearch } from './analyzeCore';
import { analysisInputFingerprint } from './readiness';
import { searchShedCandidates } from './shedSearch';

/**
 * Full analysis used by the UI, server, CLI, reports and tests.
 * For shed projects it also runs the bounded candidate search and attaches it as `analysis.shed`.
 */
export function analyzeProject(project: Project, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): Analysis {
  const base = analyzeWithoutSearch(project, inventory, catalog);
  const hasShed = project.design.nodes.some((n) => n.kind === 'component' && n.type === 'shed.gable');
  if (hasShed) base.shed = searchShedCandidates(project, inventory, catalog);
  base.inputFingerprint = analysisInputFingerprint(project, inventory, catalog);
  return base;
}

export { analyzeWithoutSearch };
