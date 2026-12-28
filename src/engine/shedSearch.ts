import type {
  Analysis,
  InventoryItem,
  Project,
  PurchaseCatalogItem,
  ShedCandidateSummary,
  DesignNode,
  ShedDesignConstraints,
  ShedSearchResult,
  ValidationIssue,
} from './types';
import { analyzeWithoutSearch } from './analyzeCore';
import { RAFTER_SECTIONS, nominalSection } from './catalog';
import { roofDeckDepthFor, shedSheathingSpec } from './roofGeometry';
import { bendingStress, pointDeflection, sectionI, uniformDeflection } from './validators';

/** Price is a secondary tiebreaker only when known for the complete
 * basket. Never compare lower bounds as though they were actual totals. */
export function compareCandidateCost(a:ShedCandidateSummary,b:ShedCandidateSummary):number {
  const aComplete=a.score.costComplete!==false,bComplete=b.score.costComplete!==false;
  if(aComplete!==bComplete)return aComplete?-1:1;
  return aComplete ? a.score.purchaseCost-b.score.purchaseCost : (a.score.unknownPriceLines??0)-(b.score.unknownPriceLines??0);
}
export function lowestPricedCandidate(candidates:ShedCandidateSummary[]): ShedCandidateSummary | undefined {
  return candidates.filter(c=>c.feasible && c.score.costComplete!==false).sort((a,b)=>compareCandidateCost(a,b)||a.score.fieldCuts-b.score.fieldCuts||b.score.usableAreaSqFt-a.score.usableAreaSqFt)[0];
}

const RAFTERS = ['2x4', '2x6', '2x8', '2x10'] as const;
const JOISTS = ['2x6', '2x8', '2x10', '2x12'] as const;

function chooseRafter(width: number, ovSide: number, pitchRatio: number, spacing: number, livePsf: number, deadPsf: number): string {
  const angle = Math.atan(pitchRatio);
  const cos = Math.cos(angle);
  const slope = (width / 2 + ovSide) / cos;
  const E = 1_600_000;
  const Fb = 1_100;
  for (const nominal of RAFTERS) {
    const sec = RAFTER_SECTIONS[nominal];
    const I = sectionI(sec.thickness, sec.width);
    const w = ((livePsf + deadPsf) * spacing * cos) / 144;
    const defl = uniformDeflection(w, slope, E, I);
    const M = (w * slope * slope) / 8;
    const fb = bendingStress(M, sec.width / 2, I);
    if (defl <= slope / 180 + 1e-9 && fb <= Fb) return nominal;
  }
  return '2x10';
}

function chooseJoist(width: number, spacing: number, livePsf: number, deadPsf: number): string {
  const nSkids = Math.min(6, Math.max(2, Math.ceil(width / 48) + 1));
  const span = (width - 3.5) / (nSkids - 1);
  const E = 1_600_000;
  const Fb = 1_100;
  for (const nominal of JOISTS) {
    const sec = RAFTER_SECTIONS[nominal];
    const I = sectionI(sec.thickness, sec.width);
    const w = ((livePsf + deadPsf) * spacing) / 144;
    const defl = uniformDeflection(w, span, E, I);
    const M = (w * span * span) / 8;
    const fb = bendingStress(M, sec.width / 2, I);
    if (defl <= span / 360 + 1e-9 && fb <= Fb) return nominal;
  }
  return '2x12';
}

const OSB_ACTUAL_W = 47.875;
const PANEL_GAP = 0.125;
const PANEL_TOL = 0.875;

/** Roof sheathing runs in full-width strips along the ridge direction; may overhang at gables. */
export function shedRoofDepthFor(depth: number): number {
  // Round 6: open seams add span (n * width + (n-1) * gap); tolerance only selects a candidate.
  let n = Math.max(1, Math.ceil((depth - PANEL_TOL + PANEL_GAP) / (OSB_ACTUAL_W + PANEL_GAP)));
  if (n > 12) n = 12;
  return n * OSB_ACTUAL_W + (n - 1) * PANEL_GAP;
}

/** Recommend the automatic initial position using actual modeled roof depth.
 * A deliberate placement survives parameter/space edits and alternatives. */
export function recommendedShedPlacement(project:Project,params:Record<string,unknown>):DesignNode['placement'] {
  const depth=Number(params.depth??96), end=Number(params.roofOverhangEnd??0);
  const roofDepth=roofDeckDepthFor(depth+2*end,shedSheathingSpec(project).actualWidth,depth).actualRoofDepth;
  return {x:project.space.width/2,y:0,z:project.space.depth-roofDepth/2-.05,rotY:0};
}
export function followsAutomaticShedPlacement(project:Project,node:DesignNode):boolean {
  if(node.type!=='shed.gable')return false;
  // Recognize prior automatic positions (including the rounded original
  // blueprint within 0.1 in) without adding hidden persistent state.
  try {
    const p=recommendedShedPlacement(project,node.params),q=node.placement;
    return Math.abs(p.x-q.x)<.1&&Math.abs(p.z-q.z)<.1&&Math.abs(q.y)<1e-6&&Math.abs(q.rotY)<1e-6;
  } catch { return false; }
}

function estimatedHeight(wallHeight: number, width: number, pitchRatio: number, floorSystem: string, rafterNominal: string): number {
  const floorTop = floorSystem === 'slab' ? 4.0 : 3.5 + nominalSection('2x6').width + 0.75;
  const frameW = width - 0.875;
  const rise = (frameW / 2) * pitchRatio;
  const r = RAFTER_SECTIONS[rafterNominal];
  return floorTop + wallHeight + rise + (r.width + 0.4375) / Math.cos(Math.atan(pitchRatio)) + 0.3;
}

function isBaseError(issue: ValidationIssue): boolean {
  if (issue.severity !== 'error') return false;
  if (issue.code.startsWith('constraint.')) return false;
  if (issue.code === 'tool.missing-required') return false;
  return true;
}

function baseErrorIssues(issues: ValidationIssue[]): ValidationIssue[] {
  return issues.filter(isBaseError);
}

interface EvaluatedCandidate {
  summary: ShedCandidateSummary;
  analysis: Analysis;
  flags: {
    baseValid: boolean;
    dimsOk: boolean;
    areaOk: boolean;
    ripsOk: boolean;
    sheetOk: boolean;
    toolsOk: boolean;
    feasible: boolean;
    baseReasons: string[];
    dimReasons: string[];
    areaReasons: string[];
    toolMissing: string[];
  };
}

export function searchShedCandidates(project: Project, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): ShedSearchResult {
  const constraints: ShedDesignConstraints = project.shed;
  const shedNode = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
  const baseParams: Record<string, unknown> = shedNode ? { ...shedNode.params } : {};
  const autoPlace=!shedNode||followsAutomaticShedPlacement(project,shedNode);
  const widthLimitSpace = project.space.width;
  const depthLimitSpace = Math.max(0, project.space.depth - 44); // door swing/approach clearance allowance
  const pitchInPerFt = Number(baseParams.pitch ?? 3);
  const pitchRatio = (Number.isFinite(pitchInPerFt) ? pitchInPerFt : 3) / 12;
  const ovSide = Number(baseParams.roofOverhangSide ?? 12);
  const rafterSpacing = Number(baseParams.rafterSpacing ?? 16);
  const joistSpacing = Number(baseParams.joistSpacing ?? 16);
  const wallHeights = Array.from(new Set(constraints.wallHeightsIn.length ? constraints.wallHeightsIn : [96, 108])).sort((a, b) => a - b);
  const roofStyles = (constraints.roofStyles.length ? constraints.roofStyles : ['gable']).filter((r) => r === 'gable');
  const floorSystems = ['framed', 'slab'] as const;
  const bounds = { footprints: constraints.footprints.length, wallHeights: wallHeights.length, roofStyles: roofStyles.length, maxCandidates: 120 };
  const evaluated: EvaluatedCandidate[] = [];
  const rejected: Array<{ label: string; reasons: string[] }> = [];
  let candidatesTried = 0;

  for (const fp of constraints.footprints) {
    if (candidatesTried >= bounds.maxCandidates) break;
    const width = fp.width;
    const depth = fp.depth;
    const areaSqFt = (width * depth) / 144;
    for (const wallHeight of wallHeights) {
      for (const floorSystem of floorSystems) {
        for (const roofStyle of roofStyles) {
          if (candidatesTried >= bounds.maxCandidates) break;
          // Pre-screen candidates that cannot fit the plot or height bounds before paying for full evaluation.
          const joistNom = chooseJoist(width, joistSpacing, project.loads.floorLiveLoadPsf, 10);
          const rafterNom = chooseRafter(width, ovSide, pitchRatio, rafterSpacing, project.loads.roofLiveLoadPsf, 12);
          const estH = estimatedHeight(wallHeight, width, pitchRatio, floorSystem, rafterNom);
          let roofRunDepth:number;
          try{roofRunDepth=roofDeckDepthFor(depth+2*Number(baseParams.roofOverhangEnd??0),shedSheathingSpec(project).actualWidth,depth).actualRoofDepth;}
          catch(e){rejected.push({label:`${fmtFeet(width)} x ${fmtFeet(depth)} ft roof`,reasons:[`Roof-strip layout unresolved: ${e instanceof Error?e.message:String(e)}`]});continue;}
          const centerZ = project.space.depth - roofRunDepth / 2 - 0.05;
          const frontApproachStart = centerZ - depth / 2 - 1.75 - 36 - 4; // door hinge face + swing/approach + side margin
          const preReasons: string[] = [];
          if (width > constraints.maxWidthIn + 0.01) preReasons.push(`width ${width} in exceeds search maximum ${constraints.maxWidthIn} in`);
          if (depth > constraints.maxDepthIn + 0.01) preReasons.push(`depth ${depth} in exceeds search maximum ${constraints.maxDepthIn} in`);
          if (autoPlace && width > widthLimitSpace + 0.01) preReasons.push(`width ${width} in exceeds available space width ${widthLimitSpace} in`);
          if (autoPlace && frontApproachStart < 0) preReasons.push(`roof/gable depth ${roofRunDepth.toFixed(2)} in + shed depth ${depth} in + 36 in door approach does not fit inside ${project.space.depth} in space depth`);
          if (estH > project.space.height + 0.5) preReasons.push(`estimated ridge height ${estH.toFixed(1)} in exceeds available height ${project.space.height} in`);
          const label = `${fmtFeet(width)} x ${fmtFeet(depth)} ft (${width} x ${depth} in) ${roofStyle} roof, ${wallHeight} in walls, ${floorSystem === 'slab' ? 'slab floor' : 'framed floor'}${floorSystem === 'framed' ? `, ${joistNom} joists` : ''}, ${rafterNom} rafters`;
          if (preReasons.length) {
            rejected.push({ label, reasons: preReasons });
            // still count bounds candidates sparingly? skip evaluation
            continue;
          }
          candidatesTried++;
          const params: Record<string, unknown> = {
            ...baseParams,
            width,
            depth,
            wallHeight,
            pitch: pitchInPerFt,
            roofStyle,
            rafterNominal: rafterNom,
            joistNominal: joistNom,
            floorSystem,
            roofOverhangEnd: Number(baseParams.roofOverhangEnd??0),
            doorOffset: Number(baseParams.doorOffset??0),
          };
          const node = shedNode ?? {
            id: 'shed-candidate',
            kind: 'component' as const,
            type: 'shed.gable',
            name: 'Storage shed',
            placement: { x: width / 2, y: 0, z: depth / 2, rotY: 0 },
            params,
          };
          const placedNode = {
            ...node,
            params,
            placement: autoPlace?recommendedShedPlacement(project,params):{...node.placement},
          };
          const candidateProject: Project = {
            ...project,
            design: { nodes: [placedNode, ...project.design.nodes.filter((n) => n.id !== node.id)] },
            // Neutralize core constraint flags so we can classify violations ourselves; geometry/structural still fully analyzed.
            shed: { ...constraints, noRips: false, sheetCutPolicy: 'allow', requireOwnedTools: false, minFloorAreaSqFt: 0, maxFloorAreaSqFt: 99999 },
          };
          const analysis = analyzeWithoutSearch(candidateProject, inventory, catalog);
          const baseErr = baseErrorIssues(analysis.issues);
          const baseReasons = baseErr.slice(0, 4).map((i) => `${i.title}: ${i.message}`);
          if (baseErr.length > 4) baseReasons.push(`…and ${baseErr.length - 4} more base error(s)`);
          const dimReasons: string[] = [];
          if (width > constraints.maxWidthIn + 0.01) dimReasons.push(`width ${width} in > maximum ${constraints.maxWidthIn} in`);
          if (depth > constraints.maxDepthIn + 0.01) dimReasons.push(`depth ${depth} in > maximum ${constraints.maxDepthIn} in`);
          const areaReasons: string[] = [];
          if (areaSqFt < constraints.minFloorAreaSqFt - 0.01) areaReasons.push(`area ${areaSqFt.toFixed(1)} sq ft < minimum ${constraints.minFloorAreaSqFt} sq ft`);
          if (areaSqFt > constraints.maxFloorAreaSqFt + 0.01) areaReasons.push(`area ${areaSqFt.toFixed(1)} sq ft > maximum ${constraints.maxFloorAreaSqFt} sq ft`);
          const rips = analysis.cutExceptions.ripSheet;
          const cuts = analysis.cutExceptions.totalFieldSheetCuts;
          const missing = analysis.toolReport.missing;
          const outsourcedRips = constraints.allowSupplierCuts ? Math.min(rips, Math.max(0, constraints.maxSupplierCuts ?? 0)) : 0;
          const ripsOk = !constraints.noRips || rips <= outsourcedRips + 1e-9;
          const sheetOk = constraints.sheetCutPolicy !== 'hard-zero' || cuts === 0;
          const toolsOk = !constraints.requireOwnedTools || missing.length === 0;
          const hardViolations: string[] = [...baseReasons, ...dimReasons, ...areaReasons];
          if (!ripsOk) hardViolations.push(`no-rip rule violated: ${rips} sheet part(s) require a longitudinal rip${constraints.allowSupplierCuts ? ` but only ${constraints.maxSupplierCuts ?? 0} store straight cut(s) are allowed` : ''} (${analysis.cutExceptions.partsRequiringRip.slice(0, 2).join('; ')})`);
          if (!sheetOk) hardViolations.push(`zero-sheet-cut rule violated: ${cuts} sheet part(s) require cuts (${analysis.cutExceptions.crosscutSheet} pure crosscut, ${analysis.cutExceptions.diagonalSheet} diagonal, ${analysis.cutExceptions.fullPanelWithCutout} full-panel cutout, ${rips} rip)`);
          if (!toolsOk) hardViolations.push(`required tools not owned: ${missing.join(', ')}`);
          const feasible = hardViolations.length === 0;
          const softViolations: string[] = [];
          if (constraints.sheetCutPolicy === 'prefer-zero' && cuts > 0) softViolations.push(`zero sheet cuts preferred but not achieved: ${cuts} sheet part(s) require cuts (${rips} rip; ${outsourcedRips} rip part(s) explicitly outsourced to store panel saw)`);
          const notes: string[] = [];
          const roofInfo = analysis.issues.find((i) => i.code === 'shed.roof-plan');
          if (roofInfo) notes.push(roofInfo.message.split('. ').slice(0, 2).join('. '));
          if (analysis.roof && !analysis.roof.readiness.ready) notes.push('Planning candidate only — roof fabrication held: ' + [...new Set(analysis.roof.readiness.blocks.map(b => b.code))].join(', ') + '.');
          if (analysis.inventory.purchaseComparison?.complete !== false && analysis.inventory.totals.cashSavings > 0.01) notes.push(`Uses shop inventory: saves about $${analysis.inventory.totals.cashSavings.toFixed(2)} vs. buying all new.`);
          if (analysis.inventory.purchaseComparison?.complete === false) notes.push('All-new cost comparison incomplete; displayed prices cover known items only.');
          if (floorSystem === 'slab') notes.push('Slab option is conceptual; frost depth, reinforcement, anchorage and site drainage remain unresolved (local review).');
          if (areaSqFt >= 120 && areaSqFt <= 200) notes.push('At or below the common 200 sq ft IRC R105.2 accessory-structure exemption size, but permit exemptions and zoning still depend on the local jurisdiction and use.');
          const unknownPriceLines=analysis.inventory.purchases.filter(p=>p.packsToBuy>0 && (p.unitPrice===null || !Number.isFinite(p.unitPrice))).length;
          const costComplete=unknownPriceLines===0 && analysis.inventory.unmakeable.length===0;
          if(!costComplete)notes.push(`Checkout incomplete: ${unknownPriceLines} unknown-price line(s); totals show known priced purchases only. This candidate is not comparable as cheapest checkout.`);
          const summary: ShedCandidateSummary = {
            id: `cand-${width}x${depth}-w${wallHeight}-${floorSystem}`,
            label,
            widthIn: width,
            depthIn: depth,
            wallHeightIn: wallHeight,
            roofStyle,
            pitch: pitchRatio,
            floorAreaSqFt: Math.round(areaSqFt * 10) / 10,
            source: floorSystem === 'slab' ? 'slab' : 'framed',
            floorSystem,
            roofSystem: `${roofStyle} roof, ${pitchInPerFt.toFixed(1)}:12 pitch, ${rafterNom} rafters @ ${rafterSpacing} in o.c., OSB sheathing with full-width strips`,
            feasible,
            hardViolations,
            softViolations,
            score: {
              fieldCuts: cuts,
              purchaseCost: analysis.totals.grandTotal,
              costComplete, unknownPriceLines,
              usableAreaSqFt: Math.round(areaSqFt * 10) / 10,
              sheetSheets: analysis.inventory.sheetBins.length,
              sheetRips: rips,
              outsourcedCuts: outsourcedRips,
            },
            cutExceptions: analysis.cutExceptions,
            notes,
            params,
          };
          evaluated.push({
            summary,
            analysis,
            flags: {
              baseValid: baseErr.length === 0,
              dimsOk: dimReasons.length === 0,
              areaOk: areaReasons.length === 0,
              ripsOk,
              sheetOk,
              toolsOk,
              feasible,
              baseReasons,
              dimReasons,
              areaReasons,
              toolMissing: missing,
            },
          });
          if (!feasible) rejected.push({ label, reasons: hardViolations });
        }
      }
    }
  }

  const feasible = evaluated.filter((c) => c.flags.feasible).map((c) => c.summary);
  // Ranking objectives
  const byCuts = [...feasible].sort((a, b) => a.score.fieldCuts - b.score.fieldCuts || a.score.sheetRips - b.score.sheetRips || compareCandidateCost(a,b) || b.score.usableAreaSqFt - a.score.usableAreaSqFt);
  const lowestCost = lowestPricedCandidate(feasible);
  const byArea = [...feasible].sort((a, b) => b.score.usableAreaSqFt - a.score.usableAreaSqFt || a.score.fieldCuts - b.score.fieldCuts || compareCandidateCost(a,b));
  const ranked = [...byCuts];
  ranked.forEach((c, i) => (c.ranked = i + 1));

  const feasibleRankings: ShedSearchResult['feasibleRankings'] = {
    fewestFieldCuts: byCuts[0]?.id,
    lowestPurchaseCost: lowestCost?.id,
    greatestUsableArea: byArea[0]?.id,
  };

  // Relaxation analysis using the already evaluated candidates (no extra solver runs).
  const relaxations: ShedSearchResult['relaxations'] = [];
  const baseValid = evaluated.filter((c) => c.flags.baseValid && c.flags.dimsOk && c.flags.areaOk);
  const fmtIds = (arr: EvaluatedCandidate[]) => arr.map((c) => c.summary.id);

  // 1) Zero / minimal sheet-cut compromise
  const noRipValid = baseValid.filter((c) => c.flags.ripsOk && c.flags.toolsOk);
  const zeroCut = noRipValid.filter((c) => c.summary.cutExceptions.totalFieldSheetCuts === 0);
  if (zeroCut.length === 0 && noRipValid.length > 0) {
    const least = Math.min(...noRipValid.map((c) => c.summary.cutExceptions.totalFieldSheetCuts));
    const best = noRipValid.filter((c) => c.summary.cutExceptions.totalFieldSheetCuts === least);
    const opening = Math.min(...best.map((c) => c.summary.cutExceptions.byPart.filter((p) => p.cutOps.includes('opening-cutout')).reduce((s, p) => s + p.qty, 0)));
    const diagonal = Math.min(...best.map((c) => c.summary.cutExceptions.diagonalSheet));
    if (constraints.sheetCutPolicy === 'prefer-zero') {
      relaxations.push({
        change: 'Accept the minimum field sheet cuts while keeping the no-rip rule',
        description: `With ${constraints.noRips ? 'rips banned' : 'rips allowed'}, no candidate in the searched bounds leaves every 4x8 sheet completely intact. Intact panels cannot cover the door opening, gables and roof to this geometry without at least some field cuts.`,
        wouldAllow: fmtIds(best).slice(0, 4),
        quantified: `At least ${least} sheet part(s) must be field-cut (minimum ${opening} opening cutout part(s), ${diagonal} diagonal gable cut(s)) — e.g. ${best[0].summary.label}.`,
      });
    }
    if (zeroCut.length === 0 && constraints.sheetCutPolicy === 'allow') {
      // no special relaxation needed
    }
  }
  // 2) Hard zero sheet cuts relaxation
  if (constraints.sheetCutPolicy === 'hard-zero') {
    const relaxed = baseValid.filter((c) => c.flags.ripsOk && c.flags.toolsOk && c.summary.cutExceptions.totalFieldSheetCuts > 0);
    if (relaxed.length > 0) {
      relaxed.sort((a, b) => a.summary.cutExceptions.totalFieldSheetCuts - b.summary.cutExceptions.totalFieldSheetCuts || compareCandidateCost(a.summary,b.summary));
      const least = relaxed[0].summary.cutExceptions.totalFieldSheetCuts;
      relaxations.push({
        change: 'Relax "Ban every sheet cut" to "No rips; prefer the fewest field sheet cuts"',
        description: 'Keeps the hard no-rip rule and allows only the specific crosscuts, gable diagonals and door-opening cutouts listed in the cut exceptions. This is a labeled relaxation and is not applied until you accept it.',
        wouldAllow: fmtIds(relaxed.filter((c) => c.summary.cutExceptions.totalFieldSheetCuts === least)).slice(0, 4),
        quantified: `Would make ${relaxed.length} candidate(s) feasible; fewest sheet cuts = ${least} sheet part(s) (e.g. ${relaxed[0].summary.label}).`,
      });
    }
  }
  // 3) No-rip relaxation (only if rips block candidates)
  if (constraints.noRips) {
    const ripBlocked = baseValid.filter((c) => !c.flags.ripsOk && c.flags.sheetOk && c.flags.toolsOk);
    if (ripBlocked.length > 0) {
      ripBlocked.sort((a, b) => a.summary.score.sheetRips - b.summary.score.sheetRips || a.summary.score.fieldCuts - b.summary.score.fieldCuts);
      const leastRips = ripBlocked[0].summary.score.sheetRips;
      relaxations.push({
        change: 'Allow sheet rips (requires a table saw/track saw or supplier cut)',
        description: 'Relaxes the hard no-rip rule. The listed parts would need longitudinal rips, which are counted explicitly, not silently accepted.',
        wouldAllow: fmtIds(ripBlocked.filter((c) => c.summary.score.sheetRips === leastRips)).slice(0, 4),
        quantified: `Would make ${ripBlocked.length} additional candidate(s) feasible; fewest sheet rips = ${leastRips} part(s) (e.g. ${ripBlocked[0].summary.label}).`,
      });
    }
  }
  // 4) Tool constraint
  if (constraints.requireOwnedTools) {
    const toolBlocked = baseValid.filter((c) => c.flags.ripsOk && c.flags.sheetOk && !c.flags.toolsOk);
    if (toolBlocked.length > 0) {
      const tools = Array.from(new Set(toolBlocked.flatMap((c) => c.flags.toolMissing))).sort();
      relaxations.push({
        change: 'Borrow/rent the missing tools (or record them as available for this build)',
        description: 'Keeps geometry, panel cuts and all other constraints unchanged; the hard "only tools already owned" rule is relaxed for the listed tools.',
        wouldAllow: fmtIds(toolBlocked).slice(0, 4),
        quantified: `Would make ${toolBlocked.length} candidate(s) feasible; tools needed beyond current ownership: ${tools.join(', ') || 'none'}.`,
      });
    }
  }
  // 5) Minimum floor area
  const belowMin = evaluated.filter((c) => c.flags.baseValid && c.flags.dimsOk && c.summary.floorAreaSqFt < constraints.minFloorAreaSqFt - 0.01 && c.flags.ripsOk && c.flags.sheetOk && c.flags.toolsOk);
  if (belowMin.length > 0) {
    belowMin.sort((a, b) => b.summary.floorAreaSqFt - a.summary.floorAreaSqFt || a.summary.score.fieldCuts - b.summary.score.fieldCuts);
    const bestArea = belowMin[0].summary.floorAreaSqFt;
    relaxations.push({
      change: `Lower the minimum usable floor area from ${constraints.minFloorAreaSqFt} to ${bestArea} sq ft`,
      description: 'Allows smaller footprints that satisfy every other hard constraint. Record the new minimum explicitly before using one.',
      wouldAllow: fmtIds(belowMin.filter((c) => Math.abs(c.summary.floorAreaSqFt - bestArea) < 0.05)).slice(0, 4),
      quantified: `Would make ${belowMin.length} candidate(s) available, up to ${bestArea} sq ft.`,
    });
  }

  let status: ShedSearchResult['status'];
  let message: string;
  if (feasible.length > 0) {
    status = 'feasible';
    const best = ranked[0];
    if (constraints.sheetCutPolicy === 'prefer-zero' && best.score.fieldCuts > 0) {
      message = `${feasible.length} feasible candidate(s) meet all hard constraints. Zero sheet cuts were not achievable in the searched bounds under the no-rip rule; the best compromise (${best.label}) needs ${best.score.fieldCuts} field-cut sheet part(s) and 0 rips. Review the quantified relaxation options.`;
    } else if (best.softViolations.length) {
      message = `${feasible.length} feasible candidate(s). Best by fewest field cuts: ${best.label}. ${best.softViolations.join(' ')}`;
    } else {
      message = `${feasible.length} feasible candidate(s) meet all hard constraints and preferences. Best by fewest field cuts: ${best.label}.`;
    }
    if (!lowestCost) message += ' No feasible candidate has a fully priced checkout; geometry rankings remain available, but no lowest-cost winner can be named.';
    else if(feasible.some(c=>c.score.costComplete===false)) message += ' Cost ranking compares only candidates with every purchase price supplied; other baskets remain incomplete.';
  } else if (evaluated.length === 0) {
    status = 'infeasible';
    message = 'No candidates could be evaluated within the current bounds and available space. Widen available space/constraints or review the pre-screen rejections.';
  } else {
    status = 'infeasible';
    message = `No candidate meets all active hard constraints (${evaluated.length} evaluated). No constraint was relaxed silently. The smallest quantified changes that would help are listed below; accept one explicitly to continue.`;
  }

  // Rank order for returned candidate list: feasible by cuts; include rejected separately only
  return {
    constraints,
    status,
    message,
    bounds,
    evaluated: evaluated.length,
    rejected: rejected.slice(0, 80),
    candidates: ranked,
    feasibleRankings,
    relaxations,
    searchMode: 'enumerated',
    optimalityClaim: 'Optimality is not claimed over continuous dimensions. The solver enumerates the finite footprint/wall/floor/roof set in constraints, rejects any candidate with a hard violation before ranking, and ranks feasible candidates by three published objectives (fewest field sheet cuts, lowest estimated checkout among fully priced baskets, greatest usable floor area). An incomplete-price candidate remains geometrically feasible but cannot win by unknown-price savings.',
  };
}

function fmtFeet(inches: number): string {
  const ft = inches / 12;
  return Math.abs(ft - Math.round(ft)) < 0.01 ? `${Math.round(ft)}` : ft.toFixed(1);
}
