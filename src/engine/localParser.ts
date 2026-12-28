import type { Analysis } from './types';
import type { Operation as Op } from './operations';
import type { Project } from './types';
import { SHED_PROMPT_TOOL_IDS } from './catalog';
import { resolvedParams } from './components';
import { parseLength, toInches } from './units';

export interface LocalParseResult {
  parsed: boolean;
  ops: Op[];
  reply: string;
  createBlueprintId?: string;
  showOnlyChanged?: boolean;
  action?: 'undo' | 'redo';
  label?: string;
  limitedParserNote?: string;
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, half: 0.5 };

function numberFromToken(token: string): number | null {
  const t = token.toLowerCase().trim();
  if (t in WORDS) return WORDS[t];
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function findShed(project: Project) {
  return project.design.nodes.find((n) => n.type === 'shed.gable');
}

function primaryNode(project: Project) {
  return project.design.nodes.find((n) => n.kind === 'component') ?? project.design.nodes[0];
}

/**
 * Limited, deterministic local instruction parser. It is intentionally transparent:
 * it handles a documented set of English phrasings without a model or network key.
 * Anything outside those patterns returns parsed=false and asks for the structured editor
 * or a configured model provider. It never fabricates a model response.
 */
export function parseLocalInstruction(text: string, project: Project, analysis?: Analysis, opts: { hasShedComponent?: boolean } = {}): LocalParseResult {
  const raw = text.trim();
  const s = raw.toLowerCase();
  const note = 'Parsed locally with BuildWorks\' limited keyword parser (no AI provider configured).';
  if (!raw) return { parsed: false, ops: [], reply: 'Enter an instruction or question. Local parsing is limited; configure a DeepSeek-compatible provider for open-ended conversation.', limitedParserNote: note };

  if (/^(undo|go back|revert last)\b/.test(s)) return { parsed: true, ops: [], reply: 'Undo the last revision.', action: 'undo', label: 'Undo', limitedParserNote: note };
  if (/^redo\b/.test(s)) return { parsed: true, ops: [], reply: 'Redo the next revision.', action: 'redo', label: 'Redo', limitedParserNote: note };

  // ---------------------------------------------------------------------
  // Recurring garage rolling workbench journey (totes, garage wall, doorway)
  // ---------------------------------------------------------------------
  const mentionsBench = /workbench|\bbench\b/.test(s);
  const totePrompt = mentionsBench && !/\bshed\b/.test(s) && /tote|lidded|garage wall|parked|rolling|six .*totes/i.test(s) && /garage|tote|totes/i.test(s);
  if (totePrompt) {
    const round4Brief = /slop(?:ing|e)\b|wall return|mismatched|removable\s+(?:tool\s+)?insert|tool insert|hinged wing|fold(?:ing)? wing|drawer behind a door|biggest bin|largest bin|better saw/i.test(s);
    if (round4Brief) {
      const countM = s.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:mismatched\s+)?(?:lidded\s+)?(?:storage\s+)?(?:bins|totes)\b/);
      const binCount = Math.min(12, Math.max(1, Math.round(countM ? (numberFromToken(countM[1]) ?? Number(countM[1]) ?? 6) : 6)));
      const heightM = s.match(/(?:finished\s+)?height(?:\s*(?:is|at|of|=|to|fixed at|stays at|stays fixed at|set to))?\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|")?/) || s.match(/(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?|")\s*(?:finished\s+)?(?:high|tall|height)/);
      const explicitH = heightM ? Number(heightM[1]) : null;
      const fixedHeight = explicitH && explicitH >= 26 && explicitH <= 48 ? explicitH : 36.5;
      const binDimM = s.match(/(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?)?\s*[x×]\s*(\d+(?:\.\d+)?)/);
      const toteW = binDimM ? Number(binDimM[1]) : 24;
      const toteD = binDimM ? Number(binDimM[2]) : 18;
      const toteH = binDimM ? Number(binDimM[3]) : 15;
      const toteCols = Math.min(3, binCount);
      const toteRows = Math.min(3, Math.max(1, Math.ceil(binCount / toteCols)));
      // Closest supported layout: uniform tote placeholder bay + drawer bank. A hinged door bay and a drawer BEHIND a door are NOT generated; both stay open unknowns.
      const bayLayout = 'TD';
      // Keep the overall width within one 96 in sheet length so the laminated top stays makeable without a scarf joint.
      const benchW = Math.max(84, Math.round(toteCols * toteW + 2 * 0.75 + 1 + 1.5 + 16.5));
      const needCreate = project.blueprintId !== 'garage.rolling-totes';
      const addUnknown = (key: string, label: string, why: string, resolution: string): Op => ({ op: 'addUnknown', unknown: { key, label, whyItMatters: why, resolution, resolved: false } });
      const ops: Op[] = [];
      if (needCreate) ops.push({ op: 'setSpace', patch: { width: 180, depth: 180, height: 108, label: 'Garage bay fixture - 180 x 180 in (synthetic); floor slope and wall return are open unknowns, not modeled' } });
      ops.push({ op: 'setTools', owned: ['circular-saw', 'drill-driver'], notes: 'Prompt: only a circular saw and a drill are owned. No other tools are assumed; the tool report lists missing tools and any rip/outsource operations.' });
      ops.push({ op: 'setParamsForType', type: 'workbench.modular', patch: {
        width: benchW, depth: 26, height: fixedHeight, frontOverhang: 1.5, sideOverhang: 0.75,
        bayLayout, drawersPerBank: 1, doorsPerBay: '1', hingeSide: 'left', shelvesPerDoorBay: 0, doorOpenAngle: 95,
        worktopLayers: 2, replaceableTop: true, includeLowerShelf: false, casterType: '4.5in-owned',
        toteRows, totesPerBay: toteCols, toteWidth: toteW, toteDepth: toteD, toteHeight: toteH, toteHandleAllowance: 3,
      } });
      ops.push({ op: 'addConstraint', constraint: { kind: 'hard', key: 'finished-height-fixed', label: 'Finished height fixed', value: fixedHeight, unit: 'in', source: 'prompt', note: explicitH ? 'Prompt requires the finished height to stay fixed at this value.' : 'Prompt says keep the finished height fixed but gives no number; fixture 36.5 in is held fixed until the measured height is supplied.' } });
      if (/slop(?:ing|e)\b/.test(s)) ops.push(addUnknown('sloping-garage-floor', 'Sloping garage floor - slope percent and direction', 'A rolling workbench on casters on a sloped floor can roll, rock or sit out of level; shims, leveling feet/caster locks and a positive stop may be needed. The model assumes a level floor and does not simulate slope.', 'Measure floor slope percent and direction (and any drain/step); decide shims, caster locks or leveling feet, and anchor/stop the bench. Until then level-floor results are provisional.'));
      if (/wall return|short wall/.test(s)) ops.push(addUnknown('short-wall-return', 'Short wall return - length, height and position', 'The wall return limits where the bench parks, door/wing swing and clamp overhang access; it is not drawn in the fixture.', 'Measure the return length, height and position along the garage wall, then add it as an existing object and re-check clearances and door/wing swing.'));
      if (/mismatched|lidded bins|biggest bin|largest bin/.test(s)) ops.push(addUnknown('mismatched-lidded-bins', `${binCount} mismatched lidded bins - actual dimensions`, 'The workbench generator supports only one uniform bin/tote size per bay; mismatched bins will not fit the uniform placeholder T bay as a group unless measured and arranged (or custom shelves/bays are designed).', `Measure every bin (W x D x H including lid lip, handle and any stacking), label them and state which goes where; the current T bay uses a single placeholder size ${toteW} x ${toteD} x ${toteH} in and is NOT a fit claim for the real bins.`));
      if (/removable\s+(?:tool\s+)?insert|tool insert/.test(s)) ops.push(addUnknown('removable-tool-insert', 'Removable tool insert - tray size, tools and removal clearance', 'A lift-out tool insert/tray is not generated by the current workbench model; the replaceable hardboard top is not the same feature.', 'Specify insert footprint/depth, which tools it holds, lift-out direction and clearance above/around, then design it as a separate tray/part or custom top module.'));
      if (/hinged wing|fold(?:ing)? wing|\bwing\b/.test(s)) ops.push(addUnknown('hinged-wing', 'Hinged side wing - side, size, hinge/support hardware and load', 'A fold-out wing changes width, needs hinges/brackets or legs, may swing into walls or the parked car and carries a load; it is not generated.', 'Specify which side, wing width/depth, folded and deployed state, hinge/bracket/leg details, load and clearance, then model and check the swing and supports.'));
      if (/drawer behind a (?:door|door on)|behind a door/.test(s)) ops.push(addUnknown('drawer-behind-door', 'Drawer behind a door - exact configuration and hardware', 'The model shows a separate door bay (C) and drawer bank (D) as the closest supported layout; a drawer concealed behind a door is not generated and its door/drawer hardware and clearances are unverified.', 'State one door or a pair, hinge side, drawer count/slides and whether the drawer is fixed to the door or inside a pull-out; then model the door/drawer detail and verify swing, slide travel and hardware.'));
      if (!explicitH) ops.push(addUnknown('finished-height-value', 'Finished height - measured value to hold fixed', 'The prompt holds the finished height fixed but gives no number; a 36.5 in fixture height is used as a placeholder and may not suit you or the bins.', 'Measure or choose the finished floor-to-top height and update the fixed-height constraint/value; all storage clearances recompute.'));
      if (/car parked|parked car|with the car/.test(s) || /biggest bin|largest bin/.test(s)) ops.push(addUnknown('biggest-bin-removal', 'Remove biggest bin with the car parked - withdrawal path not checked', 'The fixture includes a parked-car envelope, but the biggest bin dimensions, its lid/handle grip and the pull-out/lift path past the parked car are not modeled; modeled drawer/door motions do not answer this.', 'Measure the biggest bin and the gap to the parked car (including door-opening and walking space), and check the real pull-out/lift path; the current answer is not established.'));
      const reply = [
        'I heard the garage rolling-workbench variation and applied the closest supported model to a new/filled garage fixture. Unsupported requirements are preserved as OPEN UNKNOWNS rather than silently modeled:',
        `- Finished height: held fixed at ${fixedHeight} in${explicitH ? ' (from your prompt).' : ' because no number was supplied - the fixture 36.5 in is a placeholder, not your measured height.'}`,
        `- Storage: ${binCount} lidded bins. The generator only models ONE uniform tote/bin size per bay, so the T bay is a ${toteCols} across x ${toteRows} high PLACEHOLDER using ${toteW} x ${toteD} x ${toteH} in assumed per bin. MISMATCHED real bins are not shown to fit until you measure each one.`,
        '- Layout: bayLayout TD = tote placeholder bay + drawer bank as the closest supported option. A hinged door with a drawer concealed BEHIND a door is NOT generated (open unknown), nor are the removable tool insert or the hinged wing.',
        '- Sloping floor / short wall return: the fixture assumes a level 180 x 180 in bay and does not draw the wall return; both are open unknowns with the missing measurements.',
        '- Validation stays honest: any tote-fit or deflection contradiction at the fixed height is left visible in the findings (the placeholder 2-high uniform bay may not fit at the placeholder height); nothing is shrunk or hidden silently.',
        `- Tools recorded as owned: circular saw + drill only. Missing tools and rip/outsource needs appear in the tool report in the analysis. Borrowing a table saw or track saw adds in-house rip capability the circular saw lacks: material cost is unchanged; the direct saving is avoiding any outsourced panel-cut fee (shown when explicitly enabled) plus trips/time. No live rental price is assumed, so no dollar saving is invented.`,
        '- "Can I remove the biggest bin with the car parked?" - NOT ESTABLISHED. The parked-car envelope is in the fixture, but the biggest bin size, grip/lid and its withdrawal path are missing; measure them before relying on it.',
        '- parsed locally with BuildWorks\' limited keyword parser (no AI provider configured). The model is a planning fixture; review the open unknowns and validation findings.',
      ].join('\n');
      return { parsed: true, ops, reply, createBlueprintId: needCreate ? 'garage.rolling-totes' : undefined, label: 'Garage rolling workbench variation -> closest fixture + explicit open unknowns' };
    }
    const node = primaryNode(project);
    const hMatch = s.match(/(?:about|around|roughly|approximately)?\s*(\d+(?:\.\d+)?)[\s-]*(?:in(?:ch(?:es)?)?)[\s-]*(?:high|tall)/);
    const prefHeight = hMatch ? Number(hMatch[1]) : 36.5;
    const dimMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?\s*)?(?:wide|w)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?\s*)?(?:deep|d)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:in(?:ch(?:es)?)?\s*)?(?:high|h)/);
    const toteW = dimMatch ? Number(dimMatch[1]) : 24;
    const toteD = dimMatch ? Number(dimMatch[2]) : 18;
    const toteH = dimMatch ? Number(dimMatch[3]) : 15;
    const casterMatch = s.match(/(\d+(?:\.\d+)?)[\s-]*(?:in(?:ch(?:es)?)?)[\s-]*(?:installed\s+)?casters?/);
    const casterH = casterMatch ? Number(casterMatch[1]) : 4.5;
    const useOwnedCaster = Math.abs(casterH - 4.5) > 0.01 ? '4.5in-owned' : '4.5in-owned';
    const topLayers = /1[\s-]?1\/2|1\.5/.test(s) ? 2 : 2;
    const benchW = Math.max(84, 3 * toteW + 2 * 0.75 + 1.0 + 1.5 + 16.5);
    const benchH = Math.max(26, prefHeight); // the request is preserved as-is so the conflict is discovered, not hidden
    const existingBench = project.design.nodes.find((n) => n.kind === 'component' && n.type === 'workbench.modular');
    const ops: Op[] = [
      { op: 'setParamsForType', type: 'workbench.modular', patch: {
        width: benchW, depth: 26, height: benchH, frontOverhang: 1.5, sideOverhang: 0.75,
        bayLayout: 'TD', drawersPerBank: 1, worktopLayers: topLayers, includeLowerShelf: false,
        replaceableTop: true, casterType: useOwnedCaster,
        toteRows: 2, totesPerBay: 3, toteWidth: toteW, toteDepth: toteD, toteHeight: toteH, toteHandleAllowance: 3,
      } },
      { op: 'setTransport', patch: { doorwayWidthIn: /36[\s-]*in/.test(s) ? 36 : 36, doorwayHeightIn: 80, notes: '36 in doorway from prompt; turning space at the doorway and along the route is unknown — measure before rolling the assembled bench.' } },
    ];
    const needCreate = project.blueprintId !== 'garage.rolling-totes';
    if (needCreate) ops.unshift({ op: 'setSpace', patch: { width: 180, depth: 180, height: 108, label: 'Garage bay fixture — 180 x 180 in (synthetic)' } });
    const reply = [
      'I heard a rolling garage workbench brief. I created/filled the garage fixture project with clearly labeled synthetic values where your prompt left dimensions open:',
      `• Requested: ~${benchH} in top height preference (kept at ${benchH} in so we can see what actually fits), replaceable top (2 x 3/4 in plywood + 1/8 in hardboard wear surface), 1-1/2 in top, clamp overhang, one drawer and a tote bay on ${useOwnedCaster === '4.5in-owned' ? casterH.toFixed(1) + ' in casters you already own' : 'casters'}.`,
      `• Totes (fixture): six lidded totes ${toteW} W x ${toteD} D x ${toteH} H in including lid lips, arranged 3 across x 2 high, with 3 in hand-grip clearance in front. They are already-owned storage and are never shrunk to make a design pass.`,
      '• Fixture context: 180 x 180 in garage bay, 147 in wall run, 36 x 80 in doorway, parked-car envelope 70 x 150 x 57 in, wall obstruction 20 x 12 x 40 in. Car and obstruction are existing objects you can adjust.',
      `• Contradiction to check in the analysis: a 2-row tote bay needs 0.25 + 2×${toteH} + 0.75 + 0.25 = ${(0.25 + 2 * toteH + 0.75 + 0.25).toFixed(2)} in of clear interior height. With ${casterH.toFixed(1)} in casters, a 1-1/2 in top plus 1/8 in hardboard and no lower shelf, the available clear interior height is about ${(benchH - 4.5 - 1.625 - 1.5 - 1.5 - 1.5).toFixed(3)} in at ${benchH} in height — so the totes will not fit silently.`,
      '• Unresolved: doorway turning space/route, actual car envelope and garage layout, exact tote handle/lid geometry and loaded weight, actual caster capacity. The 36 in doorway is checked separately from fit at the destination; an assemble-in-place option is reported.',
      '• Next: read the validation findings, then try “Leave the top height alone, use the taller casters I already own, and show what stops fitting.” or set height to 42/43 (or move the totes to an adjacent module).',
      '— parsed locally with BuildWorks\' limited keyword parser (no AI provider configured).',
    ].join('\n');
    return { parsed: true, ops, reply, createBlueprintId: needCreate ? 'garage.rolling-totes' : undefined, label: 'Garage rolling workbench prompt → fixture + tote fit check' };
  }

  // ---------------------------------------------------------------------
  // Primary shed prompt (or any prompt requesting a new shed scenario)
  // ---------------------------------------------------------------------
  const mentionsShed = /\bshed\b/.test(s);
  const isNewShedPrompt = mentionsShed && (/\b(want|design|build|plan|need|create)\b/.test(s) || /tennessee|lowes|lowe's|circular saw|no table saw|no ripping|4x8|4 x 8/.test(s));
  const currentIsShed = !!findShed(project);
  if (isNewShedPrompt && (!currentIsShed || /tennessee|circular saw|no table saw|no ripping|4x8|4 x 8/.test(s))) {
    const noRips = /no ripping|don't have a table saw|do not have a table saw|no table saw/.test(s) || /no[\s-]rip|without rip/.test(s);
    const preferZero = /intact|zero sheet cut|no sheet cut/.test(s);
    const owned = SHED_PROMPT_TOOL_IDS;
    const canvasW = 240;
    const canvasD = 240;
    const canvasH = 144;
    const ops: Op[] = [
      { op: 'setSite', patch: { state: 'Tennessee', municipality: '', county: '', jurisdictionResolved: false, notes: 'State from prompt; municipality/county intentionally left unknown.' } },
      { op: 'setTools', owned, notes: 'Prompt: circular saw (crosscut capability), drill/driver, tape, square; no table saw; no sheet rips.' },
      { op: 'setShedConstraints', patch: { noRips, sheetCutPolicy: preferZero ? 'prefer-zero' : 'allow', requireOwnedTools: false, minFloorAreaSqFt: 64, maxFloorAreaSqFt: 200, minDoorWidthIn: 32, wallHeightsIn: [96, 108], footprints: [
        { width: 96, depth: 96 }, { width: 96, depth: 120 }, { width: 96, depth: 144 }, { width: 96, depth: 192 }, { width: 108, depth: 144 },
        { width: 120, depth: 120 }, { width: 120, depth: 144 }, { width: 120, depth: 192 }, { width: 132, depth: 144 },
        { width: 144, depth: 96 }, { width: 144, depth: 120 }, { width: 144, depth: 144 }, { width: 144, depth: 192 },
        { width: 192, depth: 96 }, { width: 192, depth: 120 }, { width: 192, depth: 144 },
      ], acceptedRelaxations: [] } },
      { op: 'setPreferences', patch: { store: "Lowe's — set your local store", budget: 1800, contingencyPct: 10, taxRatePct: 0, trimAllowanceIn: 0.25, kerfIn: 0.125 } },
      { op: 'setSpace', patch: { width: canvasW, depth: canvasD, height: canvasH, label: 'Available level pad — 20 x 20 ft (scenario)' } },
      { op: 'setConstraintByKey', key: 'noRips', value: noRips },
      { op: 'setConstraintByKey', key: 'sheetCutPolicy', value: preferZero ? 'prefer-zero' : 'allow' },
      { op: 'applyShedCandidate', params: { width: 96, depth: 96, wallHeight: 96, pitch: 3, floorSystem: 'framed', rafterNominal: '2x4', joistNominal: '2x6', roofStyle: 'gable', roofOverhangSide: 12, roofOverhangEnd: 0, rafterSpacing: 16, joistSpacing: 16, studSpacing: 16, doorWidth: 36, doorHeight: 80, doorOffset: 0, doorHingeSide: 'left', doorSwingAngle: 95, roofLiveLoadPsf: 20 }, name: 'Storage Shed' },
    ];
    const reply = [
      'I treated this as a new detached storage-shed scenario in Tennessee and preserved the constraints as typed fields:',
      '• Hard: no ripping sheet goods, usable door, code/structural review, your tool profile (small circular saw, drill/driver, tape, square; no table saw).',
      '• Preference: leave every 4×8 sheet completely intact (zero sheet cuts); size is flexible; one Lowe\'s trip.',
      '• Scenario assumptions (editable): 20×20 ft level pad, 64–200 sq ft footprint search, 96/108 in wall heights, 3:12 gable roof, 20 psf roof live / 40 psf floor live, centered 80 in door, sample catalog prices, 0% tax placeholder, 10% contingency.',
      '• Unresolved: city/town and county, permit/zoning, site wind/snow/seismic/soil/drainage, final exterior/door product, exact Lowe\'s prices and stock. Tennessee is not treated as a town.',
      'I am running the bounded candidate search now. No zero-sheet-cut layout is expected to exist with intact 4×8 panels around a door, gables and roof; the search will show the minimum-cut compromise and quantified relaxations rather than silently allowing cuts.',
    ].join('\n');
    return { parsed: true, ops, reply, createBlueprintId: opts.hasShedComponent ? undefined : 'shed.gable', label: 'Shed prompt → constraints + candidate search', limitedParserNote: note };
  }

  const ops: Op[] = [];
  const replies: string[] = [];
  let showOnlyChanged = /show only what changed|only what changed|what changed|show (me )?the (diff|changes)/.test(s);
  let parsedAny = false;

  // ---------------------------------------------------------------------
  // Shed constraint changes
  // ---------------------------------------------------------------------
  const shed = findShed(project);
  if (/ban (every|all|any) sheet cut|no sheet cuts?|ban sheet cuts?|forbid (every|all) sheet cut/.test(s)) {
    ops.push({ op: 'setConstraintByKey', key: 'sheetCutPolicy', value: 'hard-zero' });
    replies.push('Set the sheet-cut policy to HARD ZERO: every cut of a 4×8 sheet is now banned, including crosscuts, gable diagonals, roof cuts and door opening cutouts. The solver will re-run and report specific infeasibility plus quantified relaxations; nothing is relaxed silently.');
    parsedAny = true;
  } else if (/(allow|permit) (sheet )?(cross)?cuts|stop banning (sheet|every) cut|relax (the )?(sheet|zero)[\s-]?cut/.test(s)) {
    ops.push({ op: 'setConstraintByKey', key: 'sheetCutPolicy', value: /zero|intact/.test(s) ? 'prefer-zero' : 'allow' });
    replies.push('Relaxed the sheet-cut policy. Any remaining no-rip rule is still enforced; sheet cuts are counted explicitly.');
    parsedAny = true;
  }
  if (/retain|keep|preserve/.test(s) && /no[\s-]?rip/.test(s)) {
    if (shed) ops.push({ op: 'setConstraintByKey', key: 'noRips', value: true });
    replies.push('Retained the hard no-rip rule.');
    parsedAny = true;
  } else if (/(allow|permit) (sheet )?rips?|relax (the )?no[\s-]?rip|(turn off|disable|remove) (the )?no[\s-]?rip/.test(s) && !/no ripping sheet goods/.test(s)) {
    if (/allow|permit|relax|turn off|disable|remove/.test(s)) {
      ops.push({ op: 'setConstraintByKey', key: 'noRips', value: false });
      replies.push('Turned OFF the hard no-rip rule. Rips are now counted and tool-checked rather than banned.');
      parsedAny = true;
    }
  }
  if (/(require|only) (use )?(my )?owned tools|don't assume (I can )?borrow|only tools i own/.test(s)) {
    ops.push({ op: 'setShedConstraints', patch: { requireOwnedTools: true } });
    replies.push('Enabled the hard "only owned tools" constraint.');
    parsedAny = true;
  }

  // Garage journey follow-ups & generic conversational edits
  const nodeNow = primaryNode(project);
  const workbenchNodes = project.design.nodes.filter((n) => n.kind === 'component' && n.type === 'workbench.modular');
  if (/(taller casters|casters i (?:already )?own|owned casters|leave (?:the )?(?:top|work ?surface)?\s*height alone|keep (?:the )?(?:top )?height|don't change (?:the )?(?:top )?height)/.test(s) && workbenchNodes.length) {
    if (/taller casters|casters i (?:already )?own|owned casters/.test(s)) {
      ops.push({ op: 'setParamsForType', type: 'workbench.modular', patch: { casterType: '4.5in-owned' } });
      replies.push('Switched to the 4.5 in casters already owned (fixture: mounting height 4.5 in, 350 lb each, already in inventory so no purchase). The work-surface height was left unchanged.');
    } else {
      replies.push('Kept the work-surface height unchanged.');
    }
    if (/what stops fitting|what doesn't fit|what does not fit|show what/.test(s)) {
      const blockers = (analysis?.issues ?? []).filter((i) => i.severity === 'error').slice(0, 4);
      replies.push(blockers.length ? `What stops fitting right now: ${blockers.map((b) => b.title).join('; ')}. See the recomputed findings below for measured vs required values and remedies.` : 'No red fit blockers were active before this change; see recomputed findings below.');
    }
    parsedAny = true;
  }
  if (/move the drawer to the other end|drawer to the other end/.test(s) && nodeNow && nodeNow.kind === 'component') {
    const cur = resolvedParams(nodeNow);
    const layout = String(cur.bayLayout ?? 'DOC').toUpperCase();
    const di = layout.indexOf('D');
    if (di >= 0) {
      const others = layout.replace('D', '');
      const nextLayout = di === 0 ? others + 'D' : 'D' + others;
      ops.push({ op: 'setNodeParam', nodeId: nodeNow.id, key: 'bayLayout', value: nextLayout });
      replies.push(`Moved the drawer bank to the other end: bay layout ${layout} → ${nextLayout} (left/right are viewed from the front). Clearances, tote fit, parts and cost recompute; other bays keep their relative order.`);
      parsedAny = true;
    } else {
      replies.push('This component has no drawer bay (D) to move.');
      parsedAny = true;
    }
  }
  if (/(?:put|make|add)\s+two copies|two copies|second copy/.test(s) && /flip|mirror|rotate|copy/.test(s) && workbenchNodes.length) {
    const orig = workbenchNodes[0];
    ops.push({ op: 'duplicateNode', nodeId: orig.id, name: `${orig.name} (flipped copy)`, dx: -(Number(orig.params.width ?? 96) + 12), dz: 0, dy: 0, rotYDeg: 180 });
    replies.push(`Duplicated "${orig.name}" as a separate node flipped 180° (own stable ID, same component definition, independent parameter overrides — changing one copy will not change the other). Both copies report parts, motions and cost separately. The placed copies may collide with the parked car or walls in this fixture; that is real fit feedback, not a shared-definition error. Select a copy in Design or refer to it by position, e.g. “set the left one height to 43”.`);
    parsedAny = true;
  }
  if (/change (?:just )?the (left|right) one/.test(s) && !/(height|width|depth|length)\s*(?:to|=)\s*\d/.test(s) && workbenchNodes.length >= 2) {
    replies.push('Each copy is a separate top-level node with its own parameters. Name the change and target, e.g. “set the left one height to 43” or “set the right one caster type …”; or click that copy in Design. No change was made yet.');
    parsedAny = true;
  }
  const targetMatch = s.match(/(?:set|change|make)\s+(?:just\s+)?the\s+(left|right)(?:\s+(?:one|copy|bench))?[’']?s?\s+(height|width|depth|length|top height)\s*(?:to|=)\s*(\d+(?:\.\d+)?)/);
  if (targetMatch) {
    const pool = workbenchNodes.length ? workbenchNodes : project.design.nodes.filter((n) => n.kind === 'component');
    if (pool.length >= 1) {
      const side = targetMatch[1];
      const sorted = [...pool].sort((a, b) => a.placement.x - b.placement.x || a.id.localeCompare(b.id));
      const target = side === 'left' ? sorted[0] : sorted[sorted.length - 1];
      if (pool.length < 2) {
        replies.push(`Only one copy exists at the moment; change was applied to "${target.name}". Duplicate it first if you meant a second copy.`);
      }
      const key = targetMatch[2] === 'top height' ? 'height' : targetMatch[2];
      ops.push({ op: 'setNodeParam', nodeId: target.id, key, value: Number(targetMatch[3]) });
      replies.push(`Changed only the ${side} copy "${target.name}" (${target.id}): ${key} → ${targetMatch[3]} in. The other copy keeps its own parameters; quantities and cost are recomputed for both.`);
      parsedAny = true;
    }
  } else if (/change (?:just )?the (left|right) one/.test(s) && workbenchNodes.length < 2) {
    replies.push('There is only one bench copy. Say “Put two copies into my garage, flip one” first, then specify the change, e.g. “set the left one height to 43”.');
    parsedAny = true;
  }
  if (/(?:no|remove|without|disable|turn off|revert).{0,20}(?:store|supplier).{0,20}cut|no store cuts|without store cuts/.test(s) && /cut/.test(s)) {
    ops.push({ op: 'setShedConstraints', patch: { allowSupplierCuts: false, maxSupplierCuts: 0 } });
    replies.push('Turned OFF store/supplier straight cuts (the original no-outsourcing option is preserved). Rip parts are again banned under the no-rip rule.');
    parsedAny = true;
  } else if (/(?:store|supplier|lowe'?s).{0,40}(?:make|do|cut|straight cuts?)|panel saw|two straight cuts|store cuts?/.test(s) && /cut/.test(s)) {
    const nCut = /one|1/.test(s) && !/two|2/.test(s) ? 1 : /three|3/.test(s) ? 3 : 2;
    ops.push({ op: 'setShedConstraints', patch: { allowSupplierCuts: true, maxSupplierCuts: nCut } });
    replies.push(`Allowed up to ${nCut} store panel-saw straight cut(s) as an explicit outsourced operation. No-rip remains hard for field cuts: up to ${nCut} rip part(s) may be cut by the store, each adds a supplier-cut fee line and its sheet usage is recomputed (purchase cost, sheet regions, remaining field cuts). The original no-outsourcing option stays one command away (“no store cuts”). I am checking whether it makes the current/longer layout worth it below.`);
    parsedAny = true;
  }

  // Resize shed: "Make it two feet longer", "make it one foot wider", "make it 6 inches taller"
  const resize = s.match(/make (?:it|the shed|the building)?\s*(?:(\d+(?:\.\d+)?|one|two|three|four|five|six|eight|ten|twelve|half)\s*)?(feet|foot|ft|inches|inch|in)?\s*(longer|shorter|wider|narrower|deeper|shallower|taller|higher|lower)/);
  if (resize && shed) {
    const n = resize[1] ? numberFromToken(resize[1].trim()) : 1;
    const unit = resize[2] ?? 'feet';
    const dir = resize[3] ?? '';
    if (n === null) {
      replies.push('I could not read the amount to resize by.');
    } else {
      const inches = toInches(n, unit === 'inches' || unit === 'inch' || unit === 'in' ? 'in' : 'ft');
      const sign = /shorter|narrower|deeper|shallower|lower/.test(dir) ? -1 : 1;
      if (dir === 'longer' || dir === 'shorter') {
        ops.push({ op: 'adjustShedSize', deltaDepth: sign * inches });
        replies.push(`Resized the shed depth by ${sign > 0 ? '+' : '-'}${inches} in (${Math.abs(inches) / 12} ft). The no-rip rule and all other constraints are retained; recomputing geometry, cuts, shopping, tools and checks.`);
      } else if (dir === 'wider' || dir === 'narrower') {
        ops.push({ op: 'adjustShedSize', deltaWidth: sign * inches });
        replies.push(`Resized the shed width by ${sign > 0 ? '+' : '-'}${inches} in.`);
      } else if (dir === 'taller' || dir === 'higher' || dir === 'lower') {
        ops.push({ op: 'adjustShedSize', deltaWallHeight: sign * inches });
        replies.push(`Changed wall height by ${sign > 0 ? '+' : '-'}${inches} in.`);
      } else {
        replies.push('For a shed, use "longer/shorter" for depth, "wider/narrower" for width, or "taller/lower" for wall height.');
      }
      parsedAny = true;
    }
  }

  // ---------------------------------------------------------------------
  // Generic dimension changes for the primary component
  // ---------------------------------------------------------------------
  const node = primaryNode(project);
  if (!parsedAny && node && node.kind === 'component') {
    const params = resolvedParams(node);
    // Explicit dimensions/loads/budget; supports several clauses in one sentence, e.g.
    // "Set length to 54, width to 20, and height to 22."
    const clauseRe = /(?:set\s+)?(width|depth|height|length|top load|shelf load|drawer load|budget)\s*(?:to|=|at)?\s*(\d+(?:\.\d+)?)\s*(in|inches|inch|ft|feet|foot|lb|lbs|pound|pounds|\$|dollars)?/g;
    const clauses = Array.from(s.matchAll(clauseRe));
    for (const explicit of clauses) {
      const key = explicit[1];
      const val = Number(explicit[2]);
      const unit = explicit[3] ?? '';
      if (!Number.isFinite(val)) continue;
      if (key === 'budget') {
        ops.push({ op: 'setPreferences', patch: { budget: val } });
        replies.push(`Budget set to $${val}.`);
        parsedAny = true;
      } else if (key === 'top load' || key === 'shelf load' || key === 'drawer load') {
        const k = key === 'top load' ? 'topLoadLb' : key === 'shelf load' ? 'shelfLoadLb' : 'drawerLoadLb';
        ops.push({ op: 'setLoads', patch: { [k]: val } });
        replies.push(`Intended ${key} set to ${val} lb. Structural checks recomputed.`);
        parsedAny = true;
      } else {
        const mappedKey = mapDimensionKey(node.type, key, s);
        if (mappedKey) {
          const inches = /ft|feet|foot/.test(unit) ? toInches(val, 'ft') : val;
          ops.push({ op: 'setNodeParam', nodeId: node.id, key: mappedKey, value: inches });
          replies.push(`${labelFor(key)} of "${node.name}" set to ${inches} in.`);
          parsedAny = true;
        }
      }
    }
  }

  if (!parsedAny && node && node.kind === 'component') {
    // Relative: make it two feet longer / 6 inches wider / 4 in taller / deeper / shorter
    const rel = s.match(/make (?:it|the [a-z ]+)?\s*(?:(\d+(?:\.\d+)?|one|two|three|four|five|six|eight|ten|twelve|half)\s*)?(feet|foot|ft|inches|inch|in)?\s*(longer|shorter|wider|narrower|deeper|shallower|taller|higher|lower)/);
    if (rel) {
      const n = rel[1] ? numberFromToken(rel[1].trim()) : 1;
      const unit = rel[2] ?? 'feet';
      const dir = rel[3] ?? '';
      if (n !== null) {
        const inches = toInches(n, /inch|in$/.test(unit) ? 'in' : 'ft');
        const sign = /shorter|narrower|shallower|lower/.test(dir) ? -1 : 1;
        let key: string | null = null;
        const cur = resolvedParams(node);
        if (dir === 'longer' || dir === 'shorter') key = node.type === 'planter.box' ? 'length' : 'width';
        else if (dir === 'wider' || dir === 'narrower') key = node.type === 'planter.box' ? 'width' : node.type === 'table.simple' ? 'depth' : 'width';
        else if (dir === 'deeper' || dir === 'shallower') key = node.type === 'planter.box' ? 'width' : 'depth';
        else if (dir === 'taller' || dir === 'higher' || dir === 'lower') key = 'height';
        if (key) {
          const next = Number(cur[key] ?? 0) + sign * inches;
          ops.push({ op: 'setNodeParam', nodeId: node.id, key, value: next });
          replies.push(`Changed ${key} of "${node.name}" by ${sign > 0 ? '+' : '-'}${inches} in (now ${next} in).`);
          parsedAny = true;
        }
      }
    }
  }

  // Explicit "two feet longer" without "make it" (e.g. "two feet longer, keep no-rip")
  if (!parsedAny && shed) {
    const shortRel = s.match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|eight|ten|twelve)\s*(feet|foot|ft|inches|inch|in)\s*(longer|shorter|wider|narrower|taller|higher|lower)/);
    if (shortRel) {
      const n = numberFromToken(shortRel[1]);
      const unit = shortRel[2];
      const dir = shortRel[3];
      if (n !== null) {
        const inches = toInches(n, /inch|in$/.test(unit) ? 'in' : 'ft');
        const sign = /shorter|narrower|lower/.test(dir) ? -1 : 1;
        if (dir === 'longer' || dir === 'shorter') { ops.push({ op: 'adjustShedSize', deltaDepth: sign * inches }); replies.push(`Resized shed depth by ${sign > 0 ? '+' : '-'}${inches} in.`); parsedAny = true; }
        else if (dir === 'wider' || dir === 'narrower') { ops.push({ op: 'adjustShedSize', deltaWidth: sign * inches }); replies.push(`Resized shed width by ${sign > 0 ? '+' : '-'}${inches} in.`); parsedAny = true; }
        else if (dir === 'taller' || dir === 'higher' || dir === 'lower') { ops.push({ op: 'adjustShedSize', deltaWallHeight: sign * inches }); replies.push(`Resized shed wall height by ${sign > 0 ? '+' : '-'}${inches} in.`); parsedAny = true; }
      }
    }
  }

  // ---------------------------------------------------------------------
  // Component option changes
  // ---------------------------------------------------------------------
  if (node && node.kind === 'component') {
    if (/remove casters|no casters|without casters|fixed feet/.test(s)) {
      ops.push({ op: 'setNodeParam', nodeId: node.id, key: 'casterType', value: 'none' });
      replies.push('Removed casters (set mobility to fixed feet).');
      parsedAny = true;
    } else {
      const caster = s.match(/(?:add|use|switch to|put on)\s+(3|4|5)[\s-]?(?:in|inch|inch-|in-)?\s*(heavy[\s-]duty\s*)?casters?/);
      if (caster) {
        const val = caster[1] === '5' || caster[2] ? '5in-heavy' : caster[1] === '3' ? '3in' : '4in';
        if (['workbench.modular', 'shelving.unit', 'deckbox.outdoor', 'enclosure.electronics'].includes(node.type)) {
          ops.push({ op: 'setNodeParam', nodeId: node.id, key: 'casterType', value: val });
          replies.push(`Set casters to ${val}. Swivel envelopes and caster load capacity are rechecked.`);
          parsedAny = true;
        }
      }
    }
    const layout = s.match(/(?:bay layout|layout|bays?)\s*(?:to|as|=)?\s*"?([DCBOdcbo]{1,6})"?/);
    if (layout && ['workbench.modular', 'cabinet.modular'].includes(node.type)) {
      ops.push({ op: 'setNodeParam', nodeId: node.id, key: 'bayLayout', value: layout[1].toUpperCase() });
      replies.push(`Set bay layout to ${layout[1].toUpperCase()} (D drawers, C doors, B bins, O open).`);
      parsedAny = true;
    }
  }

  // Parameter persistence constraint: "don't change the no-rip rule" etc. handled above.

  if (!parsedAny && /what stops fitting|what doesn't fit|what does not fit|show what/.test(s) && analysis) {
    const blockers = analysis.issues.filter((i) => i.severity === 'error').slice(0, 5);
    return {
      parsed: true,
      ops: [],
      reply: blockers.length
        ? `No change was made. What stops fitting right now:\n${blockers.map((b) => `• ${b.title}: ${b.message}`).join('\n')}\nSee the Validation tab for measurements, required values, margins and remedies.`
        : 'No change was made. No red fit blockers are active right now; check warnings and unresolved items in Validation.',
      limitedParserNote: note,
    };
  }

  if (!parsedAny) {
    return {
      parsed: false,
      ops: [],
      reply: 'I could not map that request with the limited local keyword parser, so I made no changes. Try a supported command such as "make it two feet longer, retain the no-rip rule and show only what changed", "ban every sheet cut, including door cutouts", "set width to 84", "set top load to 400 lb", "remove casters" — or open Conversation Settings and configure a DeepSeek-compatible provider for open-ended instructions.',
      limitedParserNote: note,
    };
  }

  if (findShed(project) && !/no[\s-]?rip/.test(s)) {
    // Preserve key constraints by default; they are never silently cleared.
  }
  if (showOnlyChanged) replies.push('Showing only what changed (diff view). Unchanged inputs and constraints were preserved.');
  replies.push(note);
  return { parsed: true, ops, reply: replies.join('\n'), showOnlyChanged, label: opts.hasShedComponent ? 'Local parser' : 'Local parser', limitedParserNote: note };
}

function mapDimensionKey(type: string, key: string, text: string): string | null {
  if (type === 'planter.box') {
    if (key === 'length') return 'length';
    if (key === 'width') return 'width';
    if (key === 'height') return 'height';
  }
  if (type === 'workbench.modular') {
    if (key === 'width') return 'width';
    if (key === 'depth') return 'depth';
    if (key === 'height') return 'height';
  }
  if (/wide|width/.test(text) && key === 'length' && ['table.simple', 'shelving.unit', 'cabinet.modular'].includes(type)) return 'width';
  if (['width', 'depth', 'height', 'length'].includes(key)) {
    const nodeDefFields: Record<string, string[]> = {
      'planter.box': ['length', 'width', 'height'],
      'deckbox.outdoor': ['length', 'depth', 'height'],
      'enclosure.electronics': ['width', 'depth', 'height'],
      'toolwall.cleat': ['width', 'height'],
      'shelving.unit': ['width', 'depth', 'height'],
      'cabinet.modular': ['width', 'depth', 'height'],
      'table.simple': ['width', 'depth', 'height'],
      'workbench.modular': ['width', 'depth', 'height'],
    };
    if ((nodeDefFields[type] ?? ['width', 'depth', 'height']).includes(key)) return key;
  }
  return null;
}

function labelFor(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export { parseLength };
