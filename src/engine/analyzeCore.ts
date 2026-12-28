import { assessReadiness } from './readiness';
import type {
  Analysis,
  CutExceptionCounts,
  InventoryItem,
  Project,
  PurchaseCatalogItem,
  Scene,
  StatusItem,
  StatusState,
  ValidationIssue,
} from './types';
import { evaluateScene } from './evaluate';
import { validateClearances } from './clearances';
import { computeCutExceptions, validateModels } from './validators';
import { makeCatalogResolver, optimizeInventory, allocatedCutScene } from './inventory';
import { roofModelForProject } from './roofGeometry';
import { verifyInstalledRoofContact } from './roofInstalled';
import { evaluateComposedAssemblies } from './composedAnalysis';
import { evaluateSupportStability } from './stabilityScreen';
import { evaluateTransportOpening } from './transportScreen';
import { TOOL_CATALOG, toolName } from './catalog';
import { clamp } from './units';
import { evaluateBuildUp } from './buildUp';
import { connectionIssues, connectionRequirementItems, evaluateConnections } from './connections';
import { envelopeExtraItems, evaluateEnvelope } from './envelope';

/** Tools that can substitute for another required tool. */
const TOOL_ALTERNATIVES: Record<string, string[]> = {
  'table-saw': ['track-saw'],
};

const STATUS_LABELS: Record<StatusItem['id'], string> = {
  geometry: 'Geometric fit',
  stock: 'Stock allocation',
  shopping: 'Shopping completeness',
  availability: 'Local availability',
  structural: 'Structural checks',
  code: 'Jurisdictional review',
  tools: 'Tools & outsourced cuts',
  buildUp: 'Floor buildup & openings',
  connections: 'Connections & fasteners',
  envelope: 'Water, air & insulation',
};

function footprintSqFt(project: Project, scene: Scene): number {
  const shedNode = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'shed.gable');
  if (shedNode) {
    const w = Number(shedNode.params.width ?? 96);
    const d = Number(shedNode.params.depth ?? 96);
    if (w > 0 && d > 0) return (w * d) / 144;
  }
  let area = 0;
  for (const ns of scene.nodeSummaries) {
    if (ns.type === 'assembly') continue;
    const fw = ns.bounds.max[0] - ns.bounds.min[0];
    const fd = ns.bounds.max[2] - ns.bounds.min[2];
    if (fw > 0 && fd > 0) area += (fw * fd) / 144;
  }
  return Math.round(area * 100) / 100;
}

function hasTool(owned: string[], required: string): boolean {
  if (owned.includes(required)) return true;
  return (TOOL_ALTERNATIVES[required] ?? []).some((alt) => owned.includes(alt));
}

function toolReport(project: Project, scene: Scene, cutExceptions: CutExceptionCounts) {
  const owned = project.tools.owned ?? [];
  const counts = new Map<string, { count: number; reasons: Set<string> }>();
  const addReq = (toolId: string, reason: string) => {
    if (!toolId) return;
    const rec = counts.get(toolId) ?? { count: 0, reasons: new Set<string>() };
    rec.count += 1;
    rec.reasons.add(reason);
    counts.set(toolId, rec);
  };
  for (const st of scene.steps) {
    for (const t of st.tools) {
      const known = TOOL_CATALOG.some((tc) => tc.id === t);
      if (known) addReq(t, st.title);
    }
  }
  // Cut operations always imply tools, even if a step omitted them.
  for (const p of scene.parts) {
    const ops = p.stock.kind === 'sheet'
      ? (p.cutOps && p.cutOps.length ? p.cutOps : [])
      : (p.cutOps && p.cutOps.length ? p.cutOps : ['crosscut']);
    if (ops.some((o) => o === 'crosscut' || o === 'rip' || o === 'diagonal' || o === 'opening-cutout' || o === 'notch' || o === 'hole')) {
      addReq('circular-saw', `Cutting ${p.description}`);
    }
    if (ops.includes('rip') && p.stock.kind === 'sheet') addReq('table-saw', `Ripping sheet: ${p.description}`);
    if (ops.includes('diagonal') || ops.includes('opening-cutout') || ops.includes('notch') || ops.includes('hole')) addReq('jigsaw', `Cutout/diagonal: ${p.description}`);
  }
  const required = Array.from(counts.entries()).map(([toolId, v]) => ({
    toolId,
    reason: Array.from(v.reasons).slice(0, 3).join('; ') + (v.reasons.size > 3 ? ` (+${v.reasons.size - 3} more)` : ''),
    count: v.count,
    owned: hasTool(owned, toolId),
    optional: false,
  }));
  const missing = required.filter((r) => !r.owned).map((r) => r.toolId);
  return {
    owned: [...owned],
    required,
    missing,
    missingNames: missing.map(toolName),
    outsourcedCuts: cutExceptions.partsRequiringOutsource,
  };
}

export function analyzeWithoutSearch(project: Project, inventory: InventoryItem[], catalog: PurchaseCatalogItem[]): Analysis {
  const scene: Scene = evaluateScene(project);
  const resolver = makeCatalogResolver(catalog, project.preferences.substitutes ?? {});
  const issues: ValidationIssue[] = [];

  issues.push(...validateClearances(project, scene));
  issues.push(...validateModels(scene.models, project, resolver));

  for (const c of scene.generatorChecks) {
    issues.push({
      id: `gen:${issues.length}`,
      code: c.code,
      severity: c.severity,
      category: c.category,
      title: c.title,
      message: c.message,
      componentId: c.componentId,
      nodeId: c.rootNodeId,
      data: c.data,
    });
  }

  let cutExceptions = computeCutExceptions(scene, project.tools.owned ?? []);
  const hasShed = project.design.nodes.some((n) => n.kind === 'component' && n.type === 'shed.gable');
  const scForCuts = project.shed;
  const outsourcedRipParts = cutExceptions.ripSheet;
  let supplierCutsUsed = hasShed && scForCuts.allowSupplierCuts ? Math.min(outsourcedRipParts, Math.max(0, scForCuts.maxSupplierCuts ?? 0)) : 0;
  let supplierCutsExcess = hasShed ? Math.max(0, outsourcedRipParts - (scForCuts.allowSupplierCuts ? Math.max(0, scForCuts.maxSupplierCuts ?? 0) : 0)) : 0;

  // Round 2: layered floor/finish buildup + connection library (independent decision scopes).
  const buildUp = evaluateBuildUp(project);
  if (buildUp) issues.push(...buildUp.issues);
  const connectionEvals = evaluateConnections(project, catalog);
  if (connectionEvals.length) issues.push(...connectionIssues(connectionEvals) as ValidationIssue[]);

  // Explicit item requirements from connections, store cuts and buildup accessories all enter the same plan.
  const extraItems: Scene['items'] = [];
  if (supplierCutsUsed > 0) extraItems.push({ id: 'supplier:panel-cuts', itemKey: 'supplier-panel-cut', qty: supplierCutsUsed, description: `Store panel-saw straight cuts (${supplierCutsUsed} rip part${supplierCutsUsed === 1 ? '' : 's'} explicitly outsourced)`, componentId: 'supplier', componentName: 'Store cut service', rootNodeId: 'supplier' });
  for (const req of connectionRequirementItems(connectionEvals)) {
    extraItems.push({ id: `conn:${req.itemKey}`, itemKey: req.itemKey, qty: req.qty, description: req.description, componentId: 'connections', componentName: 'Connection hardware', rootNodeId: 'connections' });
  }
  if (buildUp) {
    if (buildUp.door.status !== 'failed' || true) {
      if (buildUp.deltaIn > 1e-6) {
        extraItems.push({ id: 'buildup:floor-fasteners', itemKey: 'floor-patch-screws-1lb', qty: 1, description: `Fasteners for added floor layer (${buildUp.deltaIn.toFixed(3)} in buildup) — verify length against subfloor thickness`, componentId: 'buildup', componentName: 'Floor buildup', rootNodeId: 'buildup' });
      }
      if (project.buildUp?.opening.finishStopsAtBoundary && Math.abs(buildUp.deltaIn) > 1e-6) {
        extraItems.push({ id: 'buildup:transition', itemKey: 'finish-transition-strip', qty: 1, description: `Localized transition/treshold strip at ${project.buildUp.opening.name} (${Math.max(0, buildUp.deltaIn).toFixed(3)} in step)`, componentId: 'buildup', componentName: 'Floor buildup', rootNodeId: 'buildup' });
      }
    }
  }
  // Extra specialty items (connection hardware, floor-buildup fasteners/transition strip, outsourced
  // cut service) are referenced by one explicit synthetic installation step so procurement, labels and
  // steps reconcile in the independent audit (no orphan hardware).
  const extraHardware = Array.from(new Set(extraItems.map((i) => i.itemKey)));
  const extrasStep: Scene['steps'][number] | null = extraHardware.length ? {
    id: 'extras:install', localId: 'install', componentId: 'extras', componentName: 'Connections & floor transitions', rootNodeId: 'extras',
    title: 'Install specialty connections, floor transitions and outsourced cut service items',
    instruction: 'Install listed connector/hanger hardware with the verified product schedule and specified fasteners. Fit floor transition strips/fasteners only after floor layers and doorway clearances are reconciled. If store panel-saw cuts are listed, obtain them before field assembly and verify critical dimensions. Confirm product instructions, local code and inspection hold points.',
    tools: ['tape-measure', 'drill-driver', 'hammer', 'circular-saw', 'caulk-gun'], hardware: extraHardware, hardwareItemKeys: extraHardware, partIds: [], dependsOn: [], checkMeasurement: 'Hardware matches the verified connection schedule; floor transition clears the door swing or finish stops at the opening; outsourced cuts verified against the cut list before assembly.', reviewPoint: true,
    caution: 'Listing an item in this step does not approve its use outside the documented scope. Uplift, local code and site-specific conditions remain separate unresolved checks.',
  } : null;
  // Round 3: envelope/water/insulation items flow through the same purchase plan and synthetic step
  // so every generated layer/accessory is referenced by an installation step (no orphan hardware).
  const envAdd = envelopeExtraItems(project, scene);
  for (const it of envAdd.items) extraItems.push(it);
  const envHardware = Array.from(new Set(envAdd.items.map((i) => i.itemKey)));
  const envelopeStep: Scene['steps'][number] | null = envHardware.length ? {
    id: 'envelope:install', localId: 'install', componentId: 'envelope', componentName: 'Building envelope', rootNodeId: 'envelope',
    title: 'Install water management, air control and insulation layers',
    instruction: 'Install layers in the stated order from the drainage plane outward/inward. Integrate WRB, head/sill flashings, rainscreen gap, insulation (full cavity coverage; no compression), air barrier and interior finish. Inspect laps/flashing/air sealing BEFORE concealment. Do not install a vapor retarder on both sides unless a hygrothermal review approves it. Confirm product instructions and local code.',
    tools: ['tape-measure', 'utility-knife', 'caulk-gun', 'drill-driver', 'hammer', 'square', 'level', 'stapler'],
    hardware: envHardware, hardwareItemKeys: envHardware, partIds: [], dependsOn: [], checkMeasurement: 'Stage inspection before covering: WRB laps shed downhill; head flashing over WRB; weeps/base of rainscreen open; cavities fully filled at corners/edges; air barrier continuous at corners, plates, openings and penetrations; roof ventilation path open; required accessories present.', reviewPoint: true,
    caution: 'Water-route and thermal results are screening calculations only. Hidden defects remain in the issue list until repaired. No condensation immunity, watertightness, energy-code compliance or sealed engineering is claimed.',
  } : null;
  const sceneForPlan: Scene = (extraItems.length || envelopeStep || extrasStep) ? { ...scene, items: extraItems.length ? [...scene.items, ...extraItems] : scene.items, steps: [...scene.steps, ...(extrasStep ? [extrasStep] : []), ...(envelopeStep ? [envelopeStep] : [])] } : scene;
  let plan = optimizeInventory(sceneForPlan, project, inventory, catalog);
  const allocatedScene = allocatedCutScene(scene, plan);
  cutExceptions = computeCutExceptions(allocatedScene, project.tools.owned ?? []);
  const finalSupplier = hasShed && scForCuts.allowSupplierCuts ? Math.min(cutExceptions.ripSheet, Math.max(0,scForCuts.maxSupplierCuts??0)) : 0;
  // Sheet geometry is unchanged when a service line changes. Reevaluate purchase
  // quantity and fees so physical actual dimensions cannot silently bypass allowance.
  if(finalSupplier !== supplierCutsUsed){
    const old=sceneForPlan.items.find(i=>i.id==='supplier:panel-cuts');
    if(old){old.qty=finalSupplier;old.description=`Store panel-saw straight cuts (${finalSupplier} rip parts explicitly outsourced)`;}
    else {
      sceneForPlan.items=[...sceneForPlan.items,{id:'supplier:panel-cuts',itemKey:'supplier-panel-cut',qty:finalSupplier,description:`Store panel-saw straight cuts (${finalSupplier} rip parts explicitly outsourced)`,componentId:'supplier',componentName:'Store cut service',rootNodeId:'supplier'}];
      const step=sceneForPlan.steps.find(s=>s.id==='extras:install');
      if(step){step.hardware=[...step.hardware,'supplier-panel-cut'];step.hardwareItemKeys=[...step.hardwareItemKeys,'supplier-panel-cut'];}
      else sceneForPlan.steps=[...sceneForPlan.steps,{id:'extras:install',localId:'install',componentId:'extras',componentName:'Store cut service',rootNodeId:'extras',title:'Verify outsourced cuts',instruction:'Arrange listed store straight cuts. Verify actual dimensions before assembly.',tools:['tape-measure'],hardware:['supplier-panel-cut'],hardwareItemKeys:['supplier-panel-cut'],partIds:[],dependsOn:[],checkMeasurement:'Compare each cut with the planned finished size.',reviewPoint:true}];
    }
    supplierCutsUsed=finalSupplier;
    plan=optimizeInventory(sceneForPlan,project,inventory,catalog);
  }
  supplierCutsExcess=hasShed ? Math.max(0,cutExceptions.ripSheet-supplierCutsUsed) : cutExceptions.ripSheet;
  const tools = toolReport(project, allocatedScene, cutExceptions);
  const outsourcedFeeLine = plan.purchases.find((p) => p.catalogKey === 'supplier-panel-cut');
  const toolsWithSupplier = { ...tools, outsourcedCuts: cutExceptions.partsRequiringOutsource };

  // Inventory / procurement issues
  for (let i = 0; i < inventory.length; i++) {
    const it = inventory[i];
    if (!(it.qty >= 0) || !Number.isFinite(it.qty)) {
      issues.push({ id: `inv-qty-${it.id}`, code: 'inventory.invalid-quantity', severity: 'error', category: 'inventory', title: `Invalid inventory quantity for "${it.name}"`, message: 'Inventory quantities must be zero or positive numbers. Negative quantities are rejected before stock allocation.', data: { inventoryId: it.id } });
    }
    if (it.kind === 'sheet' && (!(it.actualWidth > 0) || !(it.actualLength > 0) || !(it.thickness > 0))) {
      issues.push({ id: `inv-dim-${it.id}`, code: 'inventory.invalid-dimensions', severity: 'error', category: 'inventory', title: `Invalid sheet dimensions for "${it.name}"`, message: 'Sheet actual width, length and thickness must be positive.', data: { inventoryId: it.id } });
    }
    if (it.kind === 'linear' && (!(it.length > 0) || !(it.width > 0) || !(it.thickness > 0))) {
      issues.push({ id: `inv-dim-${it.id}`, code: 'inventory.invalid-dimensions', severity: 'error', category: 'inventory', title: `Invalid board dimensions for "${it.name}"`, message: 'Board length and cross-section must be positive.', data: { inventoryId: it.id } });
    }
    if (!(it.unitCost >= 0) || !Number.isFinite(it.unitCost)) {
      issues.push({ id: `inv-cost-${it.id}`, code: 'inventory.invalid-cost', severity: 'error', category: 'inventory', title: `Invalid inventory value for "${it.name}"`, message: 'Inventory unit value must be zero or positive.', data: { inventoryId: it.id } });
    }
  }
  for (const u of plan.unmakeable) {
    issues.push({ id: `unmakeable-${u.partId}`, code: 'inventory.unmakeable', severity: 'error', category: 'inventory', title: `Cannot make part: ${u.description}`, message: u.reason });
  }
  for (const p of plan.purchases) {
    if (p.unitPrice === null || p.unitPrice === undefined) {
      issues.push({ id: `price-missing-${p.requestedKey}`, code: 'shopping.missing-price', severity: 'warning', category: 'shopping', title: `Price missing: ${p.name}`, message: `No verified or estimated price is available for "${p.name}" (${p.packsToBuy} ${p.packLabel ?? p.unit}${p.packsToBuy > 1 ? 's' : ''} needed). Add a price in Catalog before relying on the total.`, data: { itemKey: p.catalogKey, requestedKey: p.requestedKey } });
    }
    if (!p.sourceUrl) {
      issues.push({ id: `link-missing-${p.requestedKey}`, code: 'shopping.missing-link', severity: 'warning', category: 'shopping', title: `Product link missing: ${p.name}`, message: 'Add or verify a product URL in the catalog so the shopping list is traceable.', data: { itemKey: p.catalogKey, requestedKey: p.requestedKey } });
    }
    if (p.substitution) {
      issues.push({ id: `sub-${p.requestedKey}`, code: 'shopping.substitution', severity: 'info', category: 'shopping', title: `Substitution active: ${p.name}`, message: `Requested "${p.requestedKey}" is being supplied by substitute "${p.catalogKey}". Fit, capacity, price and cut checks were recomputed with the substituted catalog item.`, data: { requestedKey: p.requestedKey, catalogKey: p.catalogKey } });
    }
  }
  const budget = project.preferences.budget ?? 0;
  const costIncomplete = plan.unmakeable.length > 0 || plan.purchases.some(p=>p.unitPrice===null);
  if (budget > 0 && costIncomplete) {
    issues.push({id:'budget-incomplete',code:'inventory.budget-incomplete',severity:'warning',category:'inventory',title:'Budget comparison incomplete',message:'Unpriced or unallocated items are excluded from the known subtotal. Resolve them before relying on the remaining budget or making a purchase trip.'});
  }
  if (plan.totals.grandTotal > budget + 0.01 && budget > 0) {
    issues.push({ id: 'budget-over', code: 'inventory.budget-exceeded', severity: 'warning', category: 'inventory', title: 'Estimated checkout exceeds budget', message: `Estimated store checkout (purchases + contingency + tax) is $${plan.totals.grandTotal.toFixed(2)} vs. budget $${budget.toFixed(2)}. Reduce scope, use more stock, or record a higher budget.`, data: { grandTotal: plan.totals.grandTotal, budget } });
  } else if (budget > 0 && !costIncomplete) {
    issues.push({ id: 'budget-ok', code: 'inventory.budget', severity: 'pass', category: 'inventory', title: 'Estimated checkout within budget', message: `Estimated store checkout $${plan.totals.grandTotal.toFixed(2)} vs. budget $${budget.toFixed(2)} (margin $${plan.totals.budgetRemaining.toFixed(2)}). ${plan.purchaseComparison?.complete !== false ? `Compared with an all-new basket, estimated cash savings are $${plan.totals.cashSavings.toFixed(2)}.` : 'An all-new basket cannot be compared until its missing products or prices are resolved.'}`, data: { grandTotal: plan.totals.grandTotal, budget, savings: plan.totals.cashSavings } });
  }

  // Explicit constraint enforcement (independent of candidate filtering)
  const floorArea = footprintSqFt(project, scene);
  const sc = project.shed;
  if (sc.noRips && cutExceptions.partsRequiringRip.length > 0) {
    if (supplierCutsExcess > 0) {
      issues.push({ id: 'constraint-no-rips', code: 'constraint.no-rips-violated', severity: 'error', category: 'constraint', title: 'Hard no-rip constraint violated', message: `${cutExceptions.ripSheet} sheet part${cutExceptions.ripSheet === 1 ? '' : 's'} require a longitudinal rip, which is banned for field cuts. ${sc.allowSupplierCuts ? `Only ${Math.max(0, sc.maxSupplierCuts ?? 0)} store straight cut(s) are allowed, leaving ${supplierCutsExcess} rip part(s) unaddressed. ` : 'No supplier/store cuts are allowed. '}Offending parts: ${cutExceptions.partsRequiringRip.slice(0, 4).join('; ')}${cutExceptions.partsRequiringRip.length > 4 ? '.' : ''}`, data: { ripSheet: cutExceptions.ripSheet, supplierCutsAllowed: sc.allowSupplierCuts ? sc.maxSupplierCuts ?? 0 : 0, outsourced: supplierCutsUsed, unaddressed: supplierCutsExcess } });
    } else if (supplierCutsUsed > 0) {
      issues.push({ id: 'supplier-cuts-explicit', code: 'tool.supplier-cuts', severity: 'info', category: 'tools', title: 'Store straight cuts explicitly outsourced', message: `${supplierCutsUsed} rip part${supplierCutsUsed === 1 ? '' : 's'} out of ${cutExceptions.ripSheet} are explicitly assigned to the store panel saw under the active allowance (max ${sc.maxSupplierCuts}, used ${supplierCutsUsed}). ${outsourcedFeeLine ? `Shopping includes ${outsourcedFeeLine.packsToBuy} cut service line at $${outsourcedFeeLine.unitPrice?.toFixed(2) ?? '?'} each.` : ''} Field cuts remaining: ${Math.max(0, cutExceptions.totalFieldSheetCuts - supplierCutsUsed)} sheet part(s). This is an explicit outsourced-cut choice, not a silent waiver of the no-rip rule. Original no-outsourcing option remains available by setting supplier cuts to 0.`, data: { rips: cutExceptions.ripSheet, outsourced: supplierCutsUsed, fieldCutPartsAfterOutsourcing: Math.max(0, cutExceptions.totalFieldSheetCuts - supplierCutsUsed), supplierCutFeeTotal: outsourcedFeeLine?.extended ?? 0, maxSupplierCuts: sc.maxSupplierCuts } });
    } else {
      issues.push({ id: 'constraint-no-rips', code: 'constraint.no-rips-violated', severity: 'error', category: 'constraint', title: 'Hard no-rip constraint violated', message: `${cutExceptions.ripSheet} sheet part${cutExceptions.ripSheet === 1 ? '' : 's'} require a longitudinal rip, which is banned by the active no-rip constraint. Offending parts: ${cutExceptions.partsRequiringRip.slice(0, 4).join('; ')}`, data: { ripSheet: cutExceptions.ripSheet } });
    }
  }
  if (sc.sheetCutPolicy === 'hard-zero' && cutExceptions.totalFieldSheetCuts > 0) {
    issues.push({ id: 'constraint-zero-sheet-cuts', code: 'constraint.zero-sheet-cuts-violated', severity: 'error', category: 'constraint', title: 'Hard "no sheet cuts" constraint violated', message: `${cutExceptions.totalFieldSheetCuts} sheet part${cutExceptions.totalFieldSheetCuts === 1 ? '' : 's'} require at least one cut of a factory sheet (crosscuts, cutouts, diagonals or rips). The active constraint bans every sheet cut. This is a specific infeasibility, not a silent relaxation.`, data: { totalFieldSheetCuts: cutExceptions.totalFieldSheetCuts, ripSheet: cutExceptions.ripSheet, openingCutouts: cutExceptions.byPart.filter((p) => p.cutOps.includes('opening-cutout')).reduce((s, p) => s + p.qty, 0) } });
  }
  if (project.design.nodes.some((n) => n.kind === 'component' && n.type === 'shed.gable')) {
    if (floorArea < sc.minFloorAreaSqFt - 0.01) {
      issues.push({ id: 'constraint-min-area', code: 'constraint.min-area-violated', severity: 'error', category: 'constraint', title: 'Minimum usable floor area not met', message: `Footprint is ${floorArea.toFixed(1)} sq ft; the active scenario minimum is ${sc.minFloorAreaSqFt} sq ft.`, data: { floorAreaSqFt: floorArea, min: sc.minFloorAreaSqFt } });
    }
    if (floorArea > sc.maxFloorAreaSqFt + 0.01) {
      issues.push({ id: 'constraint-max-area', code: 'constraint.max-area-violated', severity: 'error', category: 'constraint', title: 'Maximum floor area exceeded', message: `Footprint is ${floorArea.toFixed(1)} sq ft; the active scenario maximum is ${sc.maxFloorAreaSqFt} sq ft.`, data: { floorAreaSqFt: floorArea, max: sc.maxFloorAreaSqFt } });
    }
  }
  if (sc.requireOwnedTools && tools.missing.length > 0) {
    issues.push({ id: 'constraint-tools', code: 'tool.missing-required', severity: 'error', category: 'tools', title: 'Required tools are not marked as owned', message: `Hard tool constraint: missing ${tools.missing.map(toolName).join(', ')}. Mark the tool owned only if you actually have it, outsource the cut explicitly, or accept a recorded relaxation.`, data: { missing: tools.missing.join(', ') } });
  } else if (tools.missing.length > 0) {
    issues.push({ id: 'tools-missing', code: 'tool.missing-not-owned', severity: 'warning', category: 'tools', title: `${tools.missing.length} required tool${tools.missing.length === 1 ? '' : 's'} not marked as owned`, message: `Plan to borrow, rent, or acquire: ${tools.missing.map(toolName).join(', ')}. Missing tools: ${tools.missing.join(', ')}. This does not invalidate the geometry, but you cannot complete the build with the currently listed tools.`, data: { missing: tools.missing.join(', ') } });
  }
  if (tools.outsourcedCuts.length > 0 && supplierCutsUsed === 0) {
    issues.push({ id: 'tools-outsource', code: 'tool.outsourced-cuts', severity: 'info', category: 'tools', title: 'Field cuts need a table saw or must be outsourced', message: `${tools.outsourcedCuts.length} cut(s) require ripping sheet goods. You do not own a table saw/track saw; explicitly outsource these cuts (allow store straight cuts) or use the listed relaxation. Cuts: ${tools.outsourcedCuts.slice(0, 5).join('; ')}${tools.outsourcedCuts.length > 5 ? '.' : ''}` });
  }

  // Site / code issues (never auto-pass)
  if (hasShed && (!project.site.jurisdictionResolved || !project.site.municipality.trim() || !project.site.county.trim())) {
    issues.push({ id: 'code-jurisdiction', code: 'code.jurisdiction-unresolved', severity: 'warning', category: 'code', title: 'Local jurisdiction is unresolved', message: 'Tennessee is known, but the city/town and county are not specified. Permit thresholds, zoning setbacks, adopted amendments, wind/snow/seismic values, and inspection requirements cannot be finalized until the local jurisdiction is identified and confirmed.', data: { state: project.site.state } });
  }
  if (hasShed) {
    issues.push({ id: 'code-review-needed', code: 'code.site-review', severity: 'warning', category: 'code', title: 'Site-specific structural and code review not performed', message: 'Implemented checks cover selected gravity load paths with conservative planning values. Wind uplift/bracing, continuous load path connectors, site-specific snow/wind/seismic loads, drainage, frost depth, flashing/weatherproofing details, and local amendments remain for the local authority or a qualified design professional. This report is not stamped engineering.' });
    const assumptions = project.assumptions.map((a) => `${a.label}: ${a.value}`).join(' | ');
    if (assumptions) {
      issues.push({ id: 'assumptions-summary', code: 'project.assumptions', severity: 'info', category: 'code', title: 'Active scenario assumptions', message: assumptions });
    }
  }

  // Round 3: envelope, water and thermal screening. Issues are part of the same authoritative list
  // and remain discoverable even when a layer is visually hidden in the viewport.
  const envelope = evaluateEnvelope(project, sceneForPlan);
  if (envelope) issues.push(...envelope.issues);

  // Round 6: composed assembly motions, sequenced access, tote fit, fixed height, slope/leveling, hardware and drill approach.
  issues.push(...evaluateComposedAssemblies(project, sceneForPlan, catalog));
  issues.push(...evaluateSupportStability(project, sceneForPlan));
  issues.push(...evaluateTransportOpening(project, sceneForPlan));

  const roof = (() => {
      const r = roofModelForProject(project);
      if (!r) return r;
      const node = project.design.nodes.find((n) => n.type === 'shed.gable');
      const ic = verifyInstalledRoofContact(r, scene.solids, node?.placement ?? { x: 0, y: 0, z: 0, rotY: 0 }, node?.id);
      (r as any).installedCheck = ic;
      if (!ic.ok) {
        r.joint.status = 'failed';
        r.readiness.geometricStatus = 'failed';
        r.readiness.ready = false;
        for (const msg of ic.issues) {
          r.readiness.blocks.push({ code: 'roof.installed-contact', message: msg });
          r.checks.push({ code: 'roof.installed-contact', severity: 'error', category: 'geometry', title: 'Installed roof contact check failed', message: msg });
        }
      }
      return r;
    })();
  // De-duplicate issue ids and sort by severity
  const seenIds = new Set<string>();
  issues.forEach((issue, idx) => {
    let id = issue.id || `${issue.code}-${idx}`;
    if (seenIds.has(id)) id = `${id}-${idx}`;
    seenIds.add(id);
    issue.id = id;
  });
  const sevOrder: Record<string, number> = { error: 0, warning: 1, info: 2, pass: 3 };
  issues.sort((a, b) => (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9) || a.category.localeCompare(b.category));

  const counts = {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    passes: issues.filter((i) => i.severity === 'pass').length,
    infos: issues.filter((i) => i.severity === 'info').length,
  };

  // Independent statuses
  const catIssues = (cats: string[], sev: string) => issues.filter((i) => cats.includes(i.category) && i.severity === sev);
  const geoErr = catIssues(['geometry', 'clearance'], 'error');
  const geoWarn = catIssues(['geometry', 'clearance'], 'warning');
  const geometryState: StatusState = geoErr.length ? 'fail' : geoWarn.length ? 'warn' : 'pass';
  const geometryDetails = geoErr.length
    ? geoErr.slice(0, 5).map((i) => i.title)
    : geoWarn.length
      ? geoWarn.slice(0, 5).map((i) => i.title)
      : ['All modeled solids are inside the space and free of unintended collisions.', 'All drawer, door, lid, bin, caster and access envelopes checked.', 'Existing-object required clearances respected.'];

  const stockErr = catIssues(['inventory'], 'error').filter((i) => i.code.startsWith('inventory.'));
  const stockState: StatusState = stockErr.length ? 'fail' : 'pass';
  const stockDetails = stockErr.length
    ? stockErr.slice(0, 5).map((i) => i.title)
    : [`${plan.sheetBins.length} sheet(s) / ${plan.linearBins.length} board(s) allocated; sheet yield ${plan.totals.sheetYieldPct.toFixed(1)}%, linear yield ${plan.totals.linearYieldPct.toFixed(1)}%.`, plan.stockUsage.length ? `${plan.stockUsage.length} inventory line(s) allocated. ${plan.purchaseComparison?.complete !== false ? `Estimated savings $${plan.totals.cashSavings.toFixed(2)} vs. all-new.` : 'An all-new cost comparison is incomplete.'}` : 'No shop inventory consumed; all material is purchased.', plan.unmakeable.length ? `${plan.unmakeable.length} part(s) cannot be made.` : 'Every part is placed on a stock or purchased sheet/board with kerf accounted for.'];

  const shopIssues = issues.filter((i) => i.category === 'shopping');
  const shopHard = shopIssues.filter((i) => i.severity === 'error');
  const shopUnresolved = plan.purchases.filter((p) => p.unitPrice === null || !p.sourceUrl || !p.productNumber || p.priceConfidence === 'estimate');
  const shoppingState: StatusState = shopHard.length || plan.unmakeable.length ? 'fail' : plan.purchases.length === 0 ? 'pass' : shopUnresolved.length > 0 ? 'warn' : 'pass';
  const missingPriceCount = plan.purchases.filter((p) => p.unitPrice === null).length;
  const missingPnCount = plan.purchases.filter((p) => !p.productNumber).length;
  const estCount = plan.purchases.filter((p) => p.priceConfidence !== 'verified').length;
  const shoppingDetails = plan.purchases.length === 0
    ? [plan.unmakeable.length ? 'Some items cannot be allocated; the empty purchase list is not proof the current stock is sufficient.' : 'No purchases required — current stock covers all parts and hardware.']
    : [
        `${plan.purchases.length} purchase line(s); known priced subtotal $${plan.totals.purchaseSubtotal.toFixed(2)}, checkout with ${project.preferences.contingencyPct}% contingency and ${project.preferences.taxRatePct}% tax ≈ $${plan.totals.grandTotal.toFixed(2)}.`,
        missingPriceCount ? `${missingPriceCount} line(s) have no price and are excluded from the subtotal.` : 'All lines have prices.',
        `${estCount} line(s) use sample estimates rather than verified live prices; ${missingPnCount} line(s) lack a product number.`,
        'Quantities are computed from model parts, coverage rules, package rounding and inventory; tool needs are listed separately.',
      ];

  const availabilityState: StatusState = plan.purchases.length === 0 ? 'na' : plan.purchases.every((p) => p.availability === 'in-stock' && p.availabilityCheckedAt) ? 'pass' : 'unresolved';
  const availabilityDetails = plan.purchases.length === 0
    ? ['No store purchases needed.']
    : ['Live stock was not queried from Lowe\'s or any retailer (no public store-inventory API is used).', 'Every purchase line starts as availability "unknown"; confirm stock at your selected store or update the catalog after checking.', `${plan.purchases.length} line(s) require a pre-trip stock confirmation.`];

  const structErr = catIssues(['structural'], 'error');
  const structWarn = catIssues(['structural'], 'warning');
  const structOtherWarn = issues.filter((i) => i.category === 'safety' && i.severity === 'error');
  const structuralState: StatusState = structErr.length || structOtherWarn.length ? 'fail' : structWarn.length ? 'warn' : 'pass';
  const structuralPasses = issues.filter((i) => i.category === 'structural' && i.severity === 'pass');
  const structuralDetails = [
    structErr.length || structOtherWarn.length ? `${structErr.length + structOtherWarn.length} structural/safety check(s) failed.` : `${structuralPasses.length} implemented structural/safety checks pass.`,
    structWarn.length ? `${structWarn.length} structural warning(s).` : 'No structural warnings.',
    'Scope: bending deflection/stress of work surfaces, shelves, rafters and floor joists; caster, drawer-slide and wall-mount capacities; bearing pressure; tip-over restraint. Planning values only — not a sealed engineering review.',
    structErr.concat(structOtherWarn).slice(0, 4).map((i) => i.title).join('; '),
  ].filter(Boolean);

  const codeState: StatusState = !hasShed ? 'na' : issues.some((i) => i.category === 'code' && i.severity === 'error') ? 'fail' : 'unresolved';
  const codeDetails = !hasShed
    ? ['Jurisdictional/code review is not modeled for non-building projects. Check local requirements for your use (for example deck/balcony loads, rental/HOA rules, or equipment ventilation).']
    : issues.filter((i) => i.category === 'code' && i.severity !== 'pass').slice(0, 5).map((i) => i.title);

  const toolsState: StatusState = sc.requireOwnedTools && tools.missing.length > 0 ? 'fail' : tools.missing.length > 0 ? 'warn' : 'pass';
  const toolsDetails = [
    `Owned: ${(tools.owned.length ? tools.owned : []).map(toolName).join(', ') || 'none listed'}.`,
    tools.missing.length ? `Not marked owned: ${tools.missing.map(toolName).join(', ')} (borrow/rent/acquire or confirm an alternative).` : 'All tools referenced by the build steps are marked owned.',
    `Field sheet cuts: ${cutExceptions.totalFieldSheetCuts} part(s) including ${cutExceptions.ripSheet} rip(s), ${cutExceptions.crosscutSheet} pure crosscut(s), ${cutExceptions.diagonalSheet} diagonal(s); field linear crosscuts: ${cutExceptions.linearCuts}.`,
    `Outsourced cuts needed with current tools: ${tools.outsourcedCuts.length}.`,
  ];

  const statuses: StatusItem[] = [
    { id: 'geometry', label: STATUS_LABELS.geometry, state: geometryState, summary: geometryState === 'pass' ? 'Fit and clearances clear' : geometryState === 'warn' ? 'Fit OK with warnings' : `${geoErr.length} fit/clearance error(s)`, details: geometryDetails },
    { id: 'stock', label: STATUS_LABELS.stock, state: stockState, summary: stockState === 'pass' ? 'All parts allocated' : `${stockErr.length} stock problem(s)`, details: stockDetails },
    { id: 'shopping', label: STATUS_LABELS.shopping, state: shoppingState, summary: shoppingState === 'pass' ? 'Draft quantities and price fields populated' : shoppingState === 'warn' ? 'Draft pricing / missing details' : 'Shopping list blocked', details: shoppingDetails },
    { id: 'availability', label: STATUS_LABELS.availability, state: availabilityState, summary: availabilityState === 'unresolved' ? 'Needs store confirmation' : availabilityState === 'na' ? 'No store items' : 'Availability recorded', details: availabilityDetails },
    { id: 'structural', label: STATUS_LABELS.structural, state: structuralState, summary: structuralState === 'pass' ? 'Implemented checks pass' : structuralState === 'warn' ? 'Checks pass with warnings' : 'Structural/safety failure', details: structuralDetails },
    { id: 'code', label: STATUS_LABELS.code, state: codeState, summary: codeState === 'na' ? 'Not modeled for this project type' : codeState === 'fail' ? 'Code conflict flagged' : 'Local review unresolved', details: codeDetails.length ? codeDetails : ['Local review has not been documented.'] },
    { id: 'tools', label: STATUS_LABELS.tools, state: toolsState, summary: tools.missing.length ? `${tools.missing.length} tool(s) not owned` : 'Tool list covered', details: toolsDetails },
  ];
  if (buildUp) {
    const buErr = buildUp.issues.filter((i) => i.severity === 'error');
    const buWarn = buildUp.issues.filter((i) => i.severity === 'warning');
    const state: StatusState = buErr.length ? 'fail' : buWarn.length ? 'warn' : 'pass';
    statuses.push({
      id: 'buildUp',
      label: STATUS_LABELS.buildUp,
      state,
      summary: state === 'fail' ? `${buErr.length} buildup/openings conflict(s)` : state === 'warn' ? 'Buildup math OK; suitability/limits unresolved' : 'Floor buildup and opening reconcile',
      details: [
        `${buildUp.baselineTotalIn.toFixed(3)} → ${buildUp.totalIn.toFixed(3)} in (${buildUp.deltaIn >= 0 ? '+' : ''}${buildUp.deltaIn.toFixed(3)} in) above fixed framing datum; compressible ${buildUp.compressibleTotalIn.toFixed(3)} in, structural support ${buildUp.structuralSupportIn.toFixed(3)} in.`,
        (project.buildUp?.locks.finishedFloor ?? 'free') === 'fixed' ? (buildUp.finishedElevationStatus === 'failed' ? `Finished-floor lock conflicts at ${(project.buildUp?.locks.targetFinishedIn ?? buildUp.baselineTotalIn).toFixed(3)} in.` : 'Finished-floor lock satisfied.') : 'Finished-floor elevation unlocked.',
        buildUp.door.message,
        buildUp.exterior.message,
      ],
    });
  }
  if (connectionEvals.length) {
    const cErr = connectionEvals.filter((e) => e.status === 'failed').length;
    const cUn = connectionEvals.filter((e) => e.status === 'unresolved' || e.status === 'unsupported').length;
    const cOk = connectionEvals.filter((e) => e.status === 'verified').length;
    const state: StatusState = cErr ? 'fail' : cUn ? 'warn' : 'pass';
    statuses.push({
      id: 'connections',
      label: STATUS_LABELS.connections,
      state,
      summary: state === 'fail' ? `${cErr} connection failure(s)` : state === 'warn' ? `${cUn} connection(s) unresolved` : `${cOk} connection(s) verified within scope`,
      details: connectionEvals.map((e) => `${e.name}: ${e.status.toUpperCase()} — ${e.productModel ?? 'no product'}${e.scheduleLabel ? `, ${e.scheduleLabel}` : ''}${e.utilizationPct !== undefined ? `, ${e.utilizationPct.toFixed(1)}% utilized` : ''}. ${e.checks.find((c) => c.status !== 'verified')?.title ?? e.card.howMany}`),
    });
  }

  if (envelope) {
    const envErrs = envelope.issues.filter((i) => i.severity === 'error').length;
    const envWarns = envelope.issues.filter((i) => i.severity === 'warning').length;
    const state: StatusState = envErrs ? 'fail' : envWarns || envelope.missingInputs.length ? 'warn' : 'pass';
    statuses.push({
      id: 'envelope', label: STATUS_LABELS.envelope, state,
      summary: state === 'fail' ? `${envErrs} water/thermal defect(s)` : state === 'warn' ? 'Screening only — assumptions & review items' : 'Screening checks pass within scope',
      details: [
        envelope.plainLanguage,
        ...envelope.systems.map((x) => `${x.label}: whole R ${x.wholeAssemblyR.toFixed(2)} vs clear-cavity R ${x.centerOfCavityR.toFixed(2)}; framing path ${x.framePathR.toFixed(2)}; area-weighted U ${x.areaWeightedU.toFixed(4)} (not an average of R-values).`),
        ...envelope.routes.map((r) => `${r.name}: ${r.status.toUpperCase()} · exit: ${r.exit}`),
        `Unresolved inputs: ${envelope.missingInputs.join('; ') || 'none listed'}.`,
      ],
    });
  }

  const totalWeight = Math.round(scene.solids.reduce((s, x) => s + x.weightLb, 0) * 10) / 10;
  // Keep useful quantities visible as a draft even when physical or sourcing holds block release.
  const canDraftShopping = scene.parts.length > 0 || scene.items.length > 0 || plan.purchases.length > 0;
  const canShop = canDraftShopping;
  const readiness = assessReadiness(project, issues, roof, canDraftShopping, sceneForPlan, plan, toolsWithSupplier);
  const engineeringReview: Analysis['deliverables']['engineeringReview'] = counts.errors === 0 ? 'draft-for-review' : 'not-ready';
  const deliverables: Analysis['deliverables'] = {
    canView: scene.solids.length > 0,
    canShop,
    canDraftShopping,
    canReleaseShopping: false,
    canReleaseFabrication: false,
    engineeringReview,
    canConstruct: false,
    headline: canDraftShopping
      ? 'Draft quantities available for comparison. No verified shopping or fabrication release; review applicable holds before buying or cutting.'
      : 'Draft planning only; no material quantities available yet. No verified shopping or fabrication release.'
  };

  return {
    projectId: project.id,
    revisionNumber: project.revisionNumber,
    generatedAt: new Date().toISOString(),
    scene: sceneForPlan,
    issues,
    counts,
    statuses,
    inventory: plan,
    cutExceptions,
    roof, readiness,
    shed: undefined,
    buildUp,
    envelope,
    connections: connectionEvals.length ? connectionEvals : undefined,
    toolReport: toolsWithSupplier,
    totals: {
      estimatedWeightLb: totalWeight,
      floorAreaSqFt: floorArea,
      moduleCount: project.design.nodes.length,
      partCount: plan.totals.partsCount,
      sheetCount: plan.sheetBins.length,
      purchaseSubtotal: plan.totals.purchaseSubtotal,
      grandTotal: plan.totals.grandTotal,
      budget: plan.totals.budget,
      budgetRemaining: plan.totals.budgetRemaining,
      allNewCost: plan.totals.allNewCost,
      cashSavings: plan.totals.cashSavings,
    },
    deliverables,
  };
}

function countErrors(issues: ValidationIssue[]): number {
  return issues.filter((i) => i.severity === 'error').length;
}

export { clamp };
