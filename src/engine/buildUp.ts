import type {
  BuildUpEvaluation,
  BuildUpFix,
  BuildUpLayerResult,
  DecisionStatus,
  FloorBuildUpConfig,
  FloorBuildUpLayer,
  Project,
  ValidationIssue,
} from './types';

export const DEFAULT_FLOOR_BUILDUP: FloorBuildUpConfig = {
  enabled: true,
  layers: [
    { id: 'bu-subfloor', name: 'Structural subfloor (3/4 in plywood)', material: 'plywood', thicknessIn: 0.75, source: 'catalog', productKey: 'sheet-plywood-3-4', evidence: 'Synthetic arithmetic fixture; catalog layer' },
    { id: 'bu-ply', name: 'Additional plywood (1/2 in)', material: 'plywood', thicknessIn: 0.5, source: 'catalog', productKey: 'sheet-plywood-1-2', evidence: 'Synthetic arithmetic fixture; changed from 3/8 to 1/2 in' },
    { id: 'bu-underlay', name: 'Underlayment (1/4 in)', material: 'plywood', thicknessIn: 0.25, source: 'catalog', productKey: 'sheet-plywood-1-4', evidence: 'Synthetic arithmetic fixture; changed from 1/8 to 1/4 in' },
    { id: 'bu-carpet', name: 'Carpet, assumed installed (3/8 in)', material: 'carpet', thicknessIn: 0.375, compressible: true, source: 'assumed', evidence: 'Synthetic arithmetic fixture; installed thickness assumed, not measured' },
  ],
  baselineLayers: [
    { id: 'bu-subfloor', name: 'Structural subfloor (3/4 in plywood)', material: 'plywood', thicknessIn: 0.75, source: 'baseline', productKey: 'sheet-plywood-3-4', evidence: 'Synthetic arithmetic fixture baseline' },
    { id: 'bu-ply', name: 'Additional plywood (3/8 in)', material: 'plywood', thicknessIn: 0.375, source: 'baseline', productKey: 'sheet-plywood-3-8', evidence: 'Synthetic arithmetic fixture baseline' },
    { id: 'bu-underlay', name: 'Underlayment (1/8 in)', material: 'plywood', thicknessIn: 0.125, source: 'baseline', productKey: 'sheet-plywood-1-8', evidence: 'Synthetic arithmetic fixture baseline' },
    { id: 'bu-carpet', name: 'Carpet, assumed installed (3/8 in)', material: 'carpet', thicknessIn: 0.375, compressible: true, source: 'assumed', evidence: 'Synthetic arithmetic fixture baseline; assumed installed thickness' },
  ],
  locks: { baseDatum: 'fixed', finishedFloor: 'fixed', targetFinishedIn: 1.625 },
  opening: {
    name: 'Laundry-to-shop doorway door',
    initialGapIn: 0.1875,
    doorBottomFixed: true,
    finishStopsAtBoundary: false,
    swingInward: true,
    thresholdStepIn: 0,
    codeMaxStepIn: 7.75,
  },
  exterior: {
    name: 'Exterior wall sheathing',
    framingUnchanged: true,
    panelReference: 'framing',
    panelTopAboveFramingIn: 96,
    panelNote: 'Framing top plate and sheathing reference are unchanged. Interior finish buildup must not be used to shorten exterior panels referenced to framing.',
  },
};

export function cloneBuildUp(bu: FloorBuildUpConfig): FloorBuildUpConfig {
  return JSON.parse(JSON.stringify(bu)) as FloorBuildUpConfig;
}

function layerResults(layers: FloorBuildUpLayer[]): { rows: BuildUpLayerResult[]; total: number } {
  let y = 0;
  const rows = layers.map((l, index) => {
    const bottomIn = y;
    y += Math.max(0, Number(l.thicknessIn) || 0);
    return { ...l, thicknessIn: Math.max(0, Number(l.thicknessIn) || 0), index, bottomIn, topIn: y };
  });
  return { rows, total: y };
}

function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Evaluate the layered floor/finish buildup against locks, a fixed door and an exterior panel datum. */
export function evaluateBuildUp(project: Project): BuildUpEvaluation | undefined {
  const bu = project.buildUp;
  if (!bu?.enabled) return undefined;
  const current = layerResults(bu.layers);
  const baseline = layerResults(bu.baselineLayers?.length ? bu.baselineLayers : bu.layers);
  const totalIn = current.total;
  const baselineTotalIn = baseline.total;
  const deltaIn = totalIn - baselineTotalIn;
  const compressibleTotalIn = current.rows.filter((l) => l.compressible).reduce((s, l) => s + l.thicknessIn, 0);
  const structuralSupportIn = totalIn - compressibleTotalIn;
  const target = bu.locks.targetFinishedIn ?? baselineTotalIn;
  const conflicts: string[] = [];
  const issues: ValidationIssue[] = [];

  // Base datum is the structural framing/floor reference. Locking it fixed is the normal case.
  const baseDatumStatus: DecisionStatus = bu.locks.baseDatum === 'fixed' ? 'verified' : 'verified';
  let finishedElevationStatus: DecisionStatus = 'verified';
  if (bu.locks.finishedFloor === 'fixed' && Math.abs(totalIn - target) > 1e-6) {
    finishedElevationStatus = 'failed';
    conflicts.push(`Finished floor is locked at ${target.toFixed(3)} in above the base datum, but the current layers total ${totalIn.toFixed(3)} in (${deltaIn >= 0 ? '+' : ''}${deltaIn.toFixed(3)} in). At least one layer, the lock, or the opening detail must change.`);
    issues.push({
      id: 'buildup:lock-conflict',
      code: 'buildup.lock-conflict',
      severity: 'error',
      category: 'constraint',
      title: 'Finished-floor elevation lock conflicts with layer thicknesses',
      message: `Fixed base datum plus locked finished floor (${target.toFixed(3)} in) is overconstrained: layers total ${totalIn.toFixed(3)} in (${deltaIn >= 0 ? '+' : ''}${deltaIn.toFixed(3)} in vs. baseline ${baselineTotalIn.toFixed(3)} in). Unlock the finished floor elevation, choose a thinner layer, or move the opening detail.`,
      data: { targetFinishedIn: target, actualFinishedIn: round(totalIn), deltaIn: round(deltaIn), baselineTotalIn: round(baselineTotalIn) },
    });
  }
  if (bu.locks.baseDatum === 'fixed' && bu.locks.finishedFloor === 'fixed' && Math.abs(deltaIn) > 1e-6) {
    conflicts.push(`Base datum is fixed AND finished floor is locked at ${target.toFixed(3)} in; changing both thickness layers while holding both ends fixed is mutually incompatible.`);
  }

  // Door / opening check. Rigid-envelope model: door bottom stays fixed, finish rises by delta.
  const op = bu.opening;
  const trimmedDelta = Math.max(0, deltaIn);
  const fullFloorGapAfter = op.finishStopsAtBoundary ? op.initialGapIn : op.doorBottomFixed ? op.initialGapIn - deltaIn : op.initialGapIn;
  const interference = op.finishStopsAtBoundary ? 0 : Math.max(0, -fullFloorGapAfter);
  // If the door bottom stays fixed this is the needed fix; if it is allowed to move this is the trim/raise amount.
  const trimNeeded = !op.finishStopsAtBoundary && deltaIn > 1e-6 ? deltaIn : 0;
  const boundaryGapAfter = op.initialGapIn;
  const boundaryInterference = 0;
  let doorStatus: DecisionStatus;
  let doorMessage: string;
  let boundaryMessage: string;
  if (op.finishStopsAtBoundary) {
    doorStatus = 'verified';
    boundaryMessage = `Finish stops at the ${op.name} threshold/opening boundary. Under the same rigid-envelope assumption the door keeps its ${op.initialGapIn.toFixed(3)} in undercut gap and does not interfere. Only a localized transition/threshold strip ${trimmedDelta.toFixed(3)} in high (or a flush reducer) is needed at the opening; panels do not have to be trimmed all the way around.`;
    doorMessage = boundaryMessage;
  } else if (op.doorBottomFixed && interference > 1e-6) {
    doorStatus = 'failed';
    doorMessage = `Fixed door bottom + full-floor finish: the finished floor rises ${deltaIn.toFixed(3)} in. Initial undercut gap ${op.initialGapIn.toFixed(3)} in − rise ${deltaIn.toFixed(3)} in = ${fullFloorGapAfter.toFixed(3)} in. The rigid floor envelope interferes with the door bottom by ${interference.toFixed(3)} in${Math.abs(interference - 0.0625) < 1e-6 ? ' (1/16 in)' : ''}. The door will drag/bind; fix by trimming/raising the door bottom, stopping finish at the opening, or reducing buildup.`;
    boundaryMessage = `If the finish stops at the ${op.name} boundary instead, the door gap stays ${op.initialGapIn.toFixed(3)} in and interference becomes 0.000 in. A localized transition strip ${trimmedDelta.toFixed(3)} in high is needed at the opening.`;
    issues.push({
      id: 'buildup:door-interference',
      code: 'buildup.door-interference',
      severity: 'error',
      category: 'geometry',
      title: `Door interference — ${op.name}`,
      message: doorMessage,
      data: { initialGapIn: op.initialGapIn, deltaIn: round(deltaIn), gapAfterIn: round(fullFloorGapAfter), interferenceIn: round(interference) },
    });
  } else if (!op.doorBottomFixed) {
    doorStatus = deltaIn > 1e-6 ? 'verified' : 'verified';
    doorMessage = deltaIn > 1e-6
      ? `Door bottom is not fixed: raising the door bottom by ${deltaIn.toFixed(3)} in (trim the slab bottom or raise the frame) preserves the ${op.initialGapIn.toFixed(3)} in gap. Check the door manufacturer's trimming limit, hinge/header geometry and any fire/smoke rating before trimming; an exterior or rated door may not allow this.`
      : `No buildup increase; the existing ${op.initialGapIn.toFixed(3)} in gap remains.`;
    boundaryMessage = boundaryMessageDefault(op.name, op.initialGapIn, trimmedDelta);
  } else {
    doorStatus = 'verified';
    doorMessage = deltaIn > 1e-6
      ? `The existing ${op.initialGapIn.toFixed(3)} in door gap still clears the ${deltaIn.toFixed(3)} in floor rise (remaining gap ${fullFloorGapAfter.toFixed(3)} in). Verify the door swings freely through its full travel.`
      : `No floor rise; the existing ${op.initialGapIn.toFixed(3)} in gap remains.`;
    boundaryMessage = boundaryMessageDefault(op.name, op.initialGapIn, trimmedDelta);
  }
  if (!op.finishStopsAtBoundary && interference > 1e-6 && op.swingInward) {
    // The interference error above already covers this; note swing consequence in data.
  }
  if (totalIn > 1e-6 && structuralSupportIn <= 0) {
    issues.push({
      id: 'buildup:no-structural-support',
      code: 'buildup.compressible-only-support',
      severity: 'error',
      category: 'structural',
      title: 'Compressible finish has no structural support',
      message: 'Carpet/pad is compressible and cannot substitute for plywood, OSB or underlayment as structural support. Keep a structural substrate beneath it.',
      data: { compressibleTotalIn: round(compressibleTotalIn), structuralSupportIn: round(structuralSupportIn) },
    });
  }
  // Moisture / product-use suitability is deliberately separate from the dimensional answer.
  const hasCarpet = current.rows.some((l) => /carpet/i.test(`${l.name} ${l.material}`));
  const moistureSuitability = hasCarpet
    ? 'UNRESOLVED — carpet and cushion over a wood substrate need a dry, enclosed, conditioned use and a manufacturer-accepted underlayment/moisture system; do not treat the dimensional experiment as approval for a damp, garage, laundry-spill or exterior location.'
    : /tile|stone|hardwood|laminate/i.test(current.rows.map((l) => l.name).join(' '))
      ? 'UNRESOLVED — confirm the finish manufacturer\'s substrate, deflection, moisture and acclimation requirements before purchase.'
      : 'No moisture-sensitive finish flagged; confirm the substrate and room moisture conditions before closing the assembly.';
  if (hasCarpet) {
    issues.push({
      id: 'buildup:carpet-suitability',
      code: 'buildup.finish-suitability',
      severity: 'warning',
      category: 'code',
      title: 'Carpet suitability is unresolved (separate from thickness math)',
      message: moistureSuitability,
    });
  }

  // Exterior panel referenced to unchanged framing must not be shortened by interior buildup.
  const ex = bu.exterior;
  let exterior: BuildUpEvaluation['exterior'];
  if (!ex) {
    exterior = { status: 'inapplicable', deltaIn: 0, message: 'No exterior panel datum supplied for this buildup.', requiredTrimIn: 0 };
  } else if (ex.panelReference === 'framing') {
    exterior = {
      status: ex.framingUnchanged ? 'verified' : 'unresolved',
      deltaIn: 0,
      requiredTrimIn: 0,
      message: ex.framingUnchanged
        ? `${ex.name} is referenced to unchanged framing (panel top ${ex.panelTopAboveFramingIn.toFixed(3)} in above framing datum). Interior buildup does not move that datum, so panel height/width stays unchanged (delta 0.000 in). Do not shorten the panel for the ${deltaIn.toFixed(3)} in interior floor rise; keep its framing reference and flash/threshold transitions at the opening instead. ${ex.panelNote ?? ''}`.trim()
        : `${ex.name} references unchanged framing, but the framing-unchanged lock is not confirmed. Resolve framing stability before cutting panels.`,
    };
    if (ex.framingUnchanged) {
      issues.push({
        id: 'buildup:exterior-datum',
        code: 'buildup.exterior-datum',
        severity: 'warning',
        category: 'code',
        title: 'Exterior sheathing stays referenced to framing — do not trim it for interior buildup',
        message: exterior.message,
      });
    }
  } else {
    exterior = {
      status: deltaIn > 1e-6 ? 'unresolved' : 'verified',
      deltaIn: round(deltaIn),
      requiredTrimIn: round(trimmedDelta),
      message: deltaIn > 1e-6
        ? `${ex.name} currently references the finished floor. The floor rise of ${deltaIn.toFixed(3)} in would shorten the panel top edge by ${deltaIn.toFixed(3)} in (height trim) if the top reference is fixed. Preferred fix: change the panel reference to unchanged framing or sequence the panel before finish; do not rip/narrow the width for a height change, and never cut a rated panel without checking its listing.`
        : `${ex.name} references the finished floor; no floor delta, so no panel trim is needed.`,
    };
    if (deltaIn > 1e-6) {
      issues.push({
        id: 'buildup:exterior-trim',
        code: 'buildup.exterior-panel-trim',
        severity: 'warning',
        category: 'geometry',
        title: 'Exterior panel height reference moves with finish',
        message: exterior.message,
        data: { deltaIn: round(deltaIn), trimHeightIn: round(trimmedDelta) },
      });
    }
  }

  // Step/threshold check.
  if (op.thresholdStepIn !== undefined && op.codeMaxStepIn !== undefined) {
    const step = Math.max(0, op.thresholdStepIn + trimmedDelta);
    if (step > op.codeMaxStepIn + 1e-6) {
      issues.push({
        id: 'buildup:threshold-step',
        code: 'buildup.threshold-step',
        severity: 'error',
        category: 'code',
        title: 'Threshold step exceeds planning limit',
        message: `Threshold step would be ${step.toFixed(3)} in vs. configured planning limit ${op.codeMaxStepIn.toFixed(2)} in. Confirm local code and product thresholds; reduce buildup or adjust the threshold detail.`,
      });
    }
  }

  // Alternatives / fixes.
  const fixes: BuildUpFix[] = [];
  if (deltaIn > 1e-6) {
    fixes.push({
      id: 'stop-at-opening',
      label: `Stop finish at the ${op.name} boundary`,
      description: `Keep full-floor finish out of the door opening; terminate it with a localized transition/threshold strip ${trimmedDelta.toFixed(3)} in high. Door gap stays ${op.initialGapIn.toFixed(3)} in and interference becomes 0.000 in. No perimeter trim of exterior panels; only the opening edge is detailed.`,
      deltaIn: round(trimmedDelta),
      feasible: true,
      requires: 'Transition/threshold strip at opening; finish edges sealed/trimmed at boundary',
      costImpact: 'Adds 1 transition strip (sample catalog estimate)',
    });
    if (op.doorBottomFixed) {
      fixes.push({
        id: 'trim-door-bottom',
        label: `Trim or raise the ${op.name} bottom by ${trimmedDelta.toFixed(3)} in`,
        description: `Preserve the full-floor finish and cut ${trimmedDelta.toFixed(3)} in off the door bottom (or raise the frame) to restore the ${op.initialGapIn.toFixed(3)} in gap. Check the door manufacturer's maximum trimming allowance, hinge/header geometry and rating before cutting.`,
        deltaIn: round(trimmedDelta),
        feasible: true,
        requires: 'Door bottom has at least the required trim allowance; not a rated door that prohibits trimming',
        costImpact: 'No material purchase; labor and finish touch-up',
      });
    }
    fixes.push({
      id: 'thin-layer',
      label: `Use compatible thinner layers and remove ${Math.max(0, totalIn - target).toFixed(3)} in`,
      description: `Keep base datum and finished-floor target (${target.toFixed(3)} in) by reducing a non-structural or optional layer by ${Math.max(0, totalIn - target).toFixed(3)} in. Confirm the thinner product is suitable for deflection, moisture and finish requirements; do not shave a structural panel.`,
      deltaIn: round(-Math.max(0, totalIn - target)),
      feasible: totalIn - target <= 0.5 + 1e-9,
      requires: 'Product data for thinner layer; structural panel thickness cannot be reduced without re-check',
      costImpact: 'Often lower material cost; verify local price',
    });
    fixes.push({
      id: 'unlock-floor',
      label: `Unlock finished-floor elevation and accept +${deltaIn.toFixed(3)} in`,
      description: `If the finish is meant to rise, release the finished-floor lock and resolve the door bottom/transition detail. Exterior sheathing stays on the framing datum.`,
      deltaIn: round(deltaIn),
      feasible: true,
      requires: 'Accept finished-floor change and fix opening',
      costImpact: 'No material cost for the lock change',
    });
  }

  const door = {
    status: doorStatus,
    initialGapIn: op.initialGapIn,
    gapAfterIn: round(fullFloorGapAfter),
    interferenceIn: round(interference),
    trimHeightNeededIn: trimNeeded > 1e-6 ? round(trimNeeded) : null,
    boundaryGapAfterIn: boundaryGapAfter,
    boundaryInterferenceIn: boundaryInterference,
    message: doorMessage,
    boundaryMessage,
    moistureSuitability,
  };

  const perimeterTrimAround = false;
  const affected = {
    openingName: op.name,
    trimAtOpeningIn: trimmedDelta > 1e-6 ? round(trimmedDelta) : null,
    panelTrimIn: exterior.deltaIn,
    perimeterTrimAround,
    scope: trimmedDelta > 1e-6
      ? `Localized: ${exterior.status === 'verified' && exterior.deltaIn === 0 ? 'no exterior panel height change; ' : ''}opening/threshold transition only${op.finishStopsAtBoundary ? ' (finish stops at opening)' : ''}. Do not trim every wall panel or rip panel width for a height change.`
      : 'No trim required from thickness change.',
  };

  const plainLanguage = `Changing the floor layers adds ${deltaIn.toFixed(3)} in to the finished floor above the fixed framing datum (${baselineTotalIn.toFixed(3)} → ${totalIn.toFixed(3)} in). You do ${interference > 1e-6 && !op.finishStopsAtBoundary ? 'NOT ' : 'not '}need to trim panels all the way around: ${op.finishStopsAtBoundary ? 'finish stops at the opening and only a localized transition is needed' : interference > 1e-6 ? `the fixed door interferes by ${interference.toFixed(3)} in unless the door bottom is trimmed/raised or the finish stops at the opening` : 'the door still clears'}. Exterior sheathing referenced to unchanged framing is not shortened.`;

  if (!issues.some((i) => i.category === 'constraint' || i.code === 'buildup.door-interference')) {
    issues.push({
      id: 'buildup:geometry-ok',
      code: 'buildup.geometry',
      severity: 'pass',
      category: 'geometry',
      title: 'Floor buildup, locks and opening clearances reconcile',
      message: `${baselineTotalIn.toFixed(3)} → ${totalIn.toFixed(3)} in (${deltaIn >= 0 ? '+' : ''}${deltaIn.toFixed(3)} in); ${doorMessage}${op.finishStopsAtBoundary ? ' ' + boundaryMessage : ''}`,
      data: { baselineTotalIn: round(baselineTotalIn), totalIn: round(totalIn), deltaIn: round(deltaIn), gapAfterIn: round(fullFloorGapAfter), interferenceIn: round(interference) },
    });
  }

  return {
    projectId: project.id,
    revisionNumber: project.revisionNumber,
    layers: current.rows,
    baselineLayers: baseline.rows,
    totalIn: round(totalIn),
    baselineTotalIn: round(baselineTotalIn),
    deltaIn: round(deltaIn),
    compressibleTotalIn: round(compressibleTotalIn),
    structuralSupportIn: round(structuralSupportIn),
    finishedElevationStatus,
    baseDatumStatus,
    conflicts,
    door,
    exterior,
    affected,
    fixes,
    plainLanguage,
    issues,
  };
}

function boundaryMessageDefault(name: string, gap: number, delta: number): string {
  return delta > 1e-6
    ? `Alternative: stop finish at the ${name} boundary — the door keeps its ${gap.toFixed(3)} in gap, interference is 0.000 in, and only a localized transition/threshold strip ${delta.toFixed(3)} in high is needed.`
    : `Finish stops at the ${name} boundary; no transition height is required.`;
}

/** Apply a simulated thickness change (catalog edit, field measurement or store substitution) to a clone. */
export function applyLayerThickness(
  layers: FloorBuildUpLayer[],
  layerId: string,
  thicknessIn: number,
  source: FloorBuildUpLayer['source'],
  evidence?: string,
): FloorBuildUpLayer[] {
  return layers.map((l) => l.id === layerId ? { ...l, thicknessIn: Math.max(0, thicknessIn), source, evidence: evidence ?? l.evidence } : l);
}
