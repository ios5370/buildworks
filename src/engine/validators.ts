import type {
  CutExceptionCounts,
  CutClass,
  EvaluatedModel,
  Project,
  PurchaseCatalogItem,
  Scene,
  Severity,
  ValidationIssue,
} from './types';
import { MATERIAL_PROPS, RAFTER_SECTIONS, type MaterialProps } from './catalog';
import { defaultSheetOps } from './components/helpers';

export type MaterialKey = 'plywood' | 'mdf' | 'osb' | 'lumber' | 'cedar';

export function matProps(material: string): MaterialProps {
  return MATERIAL_PROPS[material] ?? MATERIAL_PROPS.lumber;
}

export function sectionI(b: number, h: number): number {
  return (b * h ** 3) / 12;
}

export function pointDeflection(P: number, L: number, E: number, I: number): number {
  return (P * L ** 3) / (48 * E * I);
}

export function uniformDeflection(W: number, L: number, E: number, I: number): number {
  return (5 * W * L ** 3) / (384 * E * I);
}

export function bendingStress(M: number, c: number, I: number): number {
  return (M * c) / I;
}

/**
 * Ergonomically recommended work-surface height range (floor to top) for a user height & task.
 * Planning heuristics only — not a substitute for personal fit testing.
 */
export function ergonomicRange(userHeightIn: number, task: Project['ergonomics']['primaryTask']): { min: number; max: number; elbow: number; label: string } {
  const elbow = 0.62 * userHeightIn;
  switch (task) {
    case 'precision':
      return { min: elbow - 2, max: elbow + 4, elbow, label: 'precision / light assembly (around elbow height)' };
    case 'general':
      return { min: elbow - 8, max: elbow - 1, elbow, label: 'general assembly / woodworking (slightly below elbow)' };
    case 'heavy':
      return { min: elbow - 12, max: elbow - 5, elbow, label: 'heavy work (well below elbow)' };
    case 'seated':
      return { min: 28, max: 31, elbow, label: 'seated desk work' };
    case 'gardening':
      return { min: elbow - 10, max: elbow - 3, elbow, label: 'gardening / repotting' };
  }
}

export interface ResolvedCatalog {
  get(requestedKey: string): PurchaseCatalogItem | undefined;
}

export function validateModels(
  models: EvaluatedModel[],
  project: Project,
  catalog: ResolvedCatalog,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (key: string, m: Omit<ValidationIssue, 'id' | 'nodeId' | 'componentId' | 'rootNodeId'> & { nodeId?: string; componentId?: string; rootNodeId?: string }) => {
    issues.push({ ...m, id: `val:${key}` });
  };

  for (const m of models) {
    const base = { nodeId: m.rootNodeId, componentId: m.componentId, rootNodeId: m.rootNodeId };
    switch (m.kind) {
      case 'work-surface': {
        const mp = matProps(m.material);
        const I = sectionI(m.depthIn, m.thicknessIn);
        const L = m.spanIn;
        const W = m.loadLb;
        if (!(L > 0) || !(m.depthIn > 0) || !(m.thicknessIn > 0) || I <= 0) {
          add(`${m.fullId}:invalid`, { ...base, code: 'structural.invalid-input', severity: 'error', category: 'structural', title: `Cannot check ${m.name}`, message: 'Span, depth, or thickness is zero or negative.' });
          break;
        }
        const defl = m.pointLoad ? pointDeflection(W, L, mp.E, I) : uniformDeflection(W, L, mp.E, I);
        const M = m.pointLoad ? (W * L) / 4 : (W * L) / 8;
        const fb = bendingStress(M, m.thicknessIn / 2, I);
        const limit = L / m.limitDivisor;
        const warnLimit = m.warningDivisor ? L / m.warningDivisor : undefined;
        let severity: Severity = 'pass';
        let note = '';
        if (defl > limit + 1e-9) {
          severity = 'error';
        } else if (warnLimit !== undefined && defl > warnLimit + 1e-9) {
          severity = 'warning';
        }
        if (fb > mp.Fb) {
          severity = 'error';
          note = ` Bending stress ${fb.toFixed(0)} psi exceeds the planning allowable ${mp.Fb} psi.`;
        }
        const maxLoadLimit = defl > 1e-12 ? W * (limit / defl) : Infinity;
        const maxLoadWarn = warnLimit !== undefined && defl > 1e-12 ? W * (warnLimit / defl) : undefined;
        const label = m.label === 'lid' ? 'seat' : 'centre point';
        const summary = `${W.toFixed(0)} lb ${label} load on a ${L.toFixed(2)} in span deflects ${defl.toFixed(3)} in (L/${defl > 1e-9 ? Math.round(L / defl) : '∞'}). Limit L/${m.limitDivisor} = ${limit.toFixed(3)} in; bending stress ${fb.toFixed(0)} psi vs ${mp.Fb} psi planning allowable.${note}`;
        const maxNote = ` Estimated load at the L/${m.limitDivisor} deflection limit: ${maxLoadLimit.toFixed(0)} lb${maxLoadWarn !== undefined ? ` (L/${m.warningDivisor} warning threshold: ${maxLoadWarn.toFixed(0)} lb)` : ''}.`;
        add(`${m.fullId}:work`, {
          ...base,
          code: severity === 'error' ? 'structural.work-surface-deflection' : severity === 'warning' ? 'structural.work-surface-deflection-warning' : 'structural.work-surface-deflection',
          severity,
          category: 'structural',
          title: `${m.label === 'lid' ? 'Lid seat' : 'Work surface'} deflection — ${m.name} (${m.componentName})`,
          message: summary + maxNote,
          data: { deflectionIn: +defl.toFixed(4), limitIn: +limit.toFixed(4), loadLb: W, spanIn: +L.toFixed(3), thicknessIn: m.thicknessIn, material: m.material, stressPsi: +fb.toFixed(1), maxLoadAtLimitLb: +maxLoadLimit.toFixed(1) },
        });

        if (m.ergonomic && m.heightIn !== undefined) {
          const u = project.ergonomics;
          const rec = ergonomicRange(u.userHeightIn, u.primaryTask);
          const height = m.heightIn;
          const inRange = height >= rec.min - 0.01 && height <= rec.max + 0.01;
          // Treat seated knee requirement separately
          let kneeOk = true;
          let kneeNote = '';
          if (u.primaryTask === 'seated') {
            const kw = m.kneeWidthIn ?? 0;
            const kh = m.kneeHeightIn ?? 0;
            kneeOk = !!m.kneeProvided && kw >= 24 && kh >= 25;
            kneeNote = kneeOk
              ? ` Knee opening ${kw.toFixed(1)} in wide x ${kh.toFixed(1)} in clear high is adequate (min 24 x 25 in planning target).`
              : ` Seated work needs a clear knee opening at least 24 in wide x 25 in high; current open bay: ${m.kneeProvided ? `${kw.toFixed(1)} in wide x ${kh.toFixed(1)} in high` : 'none'}. Add an "O" bay or choose a standing task.`;
          }
          add(`${m.fullId}:ergoheight`, {
            ...base,
            code: inRange ? 'ergonomic.work-height' : 'ergonomic.height-mismatch',
            severity: inRange ? 'pass' : 'warning',
            category: 'ergonomic',
            title: `Ergonomics — ${m.name} height`,
            message: `Top height ${height.toFixed(2)} in vs. recommended ${rec.min.toFixed(1)}–${rec.max.toFixed(1)} in for ${rec.label} (user height ${u.userHeightIn} in, elbow ≈ ${rec.elbow.toFixed(1)} in). ${inRange ? 'Within the preferred range.' : `Outside the preferred range by ${height < rec.min ? (rec.min - height).toFixed(2) + ' in low' : (height - rec.max).toFixed(2) + ' in high'}; adjust height or change the task preference.`}${kneeNote}`,
            data: { heightIn: height, recommendedMinIn: +rec.min.toFixed(2), recommendedMaxIn: +rec.max.toFixed(2), userHeightIn: u.userHeightIn, task: u.primaryTask },
          });
          if (u.primaryTask === 'seated') {
            add(`${m.fullId}:knee`, {
              ...base,
              code: kneeOk ? 'ergonomic.knee-clearance' : 'ergonomic.knee-clearance-missing',
              severity: kneeOk ? 'pass' : 'warning',
              category: 'ergonomic',
              title: `Ergonomics — seated knee clearance (${m.name})`,
              message: kneeNote.trim(),
              data: { kneeWidthIn: m.kneeWidthIn ?? 0, kneeHeightIn: m.kneeHeightIn ?? 0, kneeProvided: !!m.kneeProvided },
            });
          }
          const reach = 0.44 * u.userHeightIn + 4;
          const depth = m.depthInReach ?? m.depthIn;
          if (depth > reach + 0.01) {
            add(`${m.fullId}:reach`, {
              ...base,
              code: 'ergonomic.reach-exceeds',
              severity: 'warning',
              category: 'ergonomic',
              title: `Ergonomics — ${m.name} is deeper than comfortable reach`,
              message: `Depth ${depth.toFixed(1)} in exceeds the estimated comfortable forward reach of ${reach.toFixed(1)} in for a ${u.userHeightIn} in user (planning heuristic). Keep frequently used items near the front edge or reduce depth.`,
              data: { depthIn: depth, comfortableReachIn: +reach.toFixed(1) },
            });
          }
        }
        break;
      }
      case 'shelf': {
        const mp = matProps(m.material);
        const L = m.spanIn;
        const I = sectionI(m.depthIn, m.thicknessIn);
        if (!(L > 0) || I <= 0) {
          add(`${m.fullId}:invalid`, { ...base, code: 'structural.invalid-input', severity: 'error', category: 'structural', title: `Cannot check shelf ${m.name}`, message: 'Shelf span, depth, or thickness is zero or negative.' });
          break;
        }
        const W = m.loadLb;
        const defl = uniformDeflection(W, L, mp.E, I);
        const M = (W * L) / 8;
        const fb = bendingStress(M, m.thicknessIn / 2, I);
        const limit = L / m.limitDivisor;
        const maxLoad = defl > 1e-12 ? W * (limit / defl) : Infinity;
        const over = defl > limit + 1e-9 || fb > mp.Fb;
        add(`${m.fullId}:shelf`, {
          ...base,
          code: over ? 'structural.shelf-deflection' : 'structural.shelf-deflection',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Shelf deflection — ${m.name} (${m.componentName})`,
          message: `${W.toFixed(0)} lb uniformly distributed on a ${L.toFixed(2)} in span deflects ${defl.toFixed(3)} in (limit L/${m.limitDivisor} = ${limit.toFixed(3)} in); bending stress ${fb.toFixed(0)} psi vs ${mp.Fb} psi planning allowable. Estimated capacity at the deflection limit ≈ ${maxLoad.toFixed(0)} lb.`,
          data: { deflectionIn: +defl.toFixed(4), limitIn: +limit.toFixed(4), loadLb: W, spanIn: +L.toFixed(3), maxLoadAtLimitLb: +maxLoad.toFixed(1), stressPsi: +fb.toFixed(1) },
        });
        break;
      }
      case 'casters': {
        const item = catalog.get(m.casterKey);
        const cap = item?.capacityLb ?? 0;
        const total = (m.selfWeightLb + m.liveLoadLb) * m.dynamicFactor;
        const per = total / Math.max(1, m.count);
        if (!item || !(cap > 0)) {
          add(`${m.fullId}:missing`, { ...base, code: 'catalog.missing-capacity', severity: 'warning', category: 'structural', title: `Caster capacity unknown — ${m.name}`, message: `No catalog capacity is available for "${m.casterKey}". Confirm the caster load rating before use. Required per caster with ${m.dynamicFactor}× dynamic/uneven-load factor: ${per.toFixed(0)} lb.`, data: { requiredPerCasterLb: +per.toFixed(1) } });
          break;
        }
        const over = per > cap + 1e-6;
        add(`${m.fullId}:casters`, {
          ...base,
          code: over ? 'structural.caster-overload' : 'structural.caster-capacity',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Caster load — ${m.name} (${m.componentName})`,
          message: `Estimated self weight ${m.selfWeightLb.toFixed(0)} lb + live load ${m.liveLoadLb.toFixed(0)} lb = ${(m.selfWeightLb + m.liveLoadLb).toFixed(0)} lb; with ${m.dynamicFactor}× dynamic/uneven-load factor each of ${m.count} casters carries ≈ ${per.toFixed(0)} lb vs. ${cap} lb rated capacity (${item.name}).${over ? ' Use a higher-rated caster set or reduce load.' : ''}`,
          data: { selfWeightLb: +m.selfWeightLb.toFixed(1), liveLoadLb: +m.liveLoadLb.toFixed(1), requiredPerCasterLb: +per.toFixed(1), capacityPerCasterLb: cap, dynamicFactor: m.dynamicFactor },
        });
        break;
      }
      case 'drawer-slides': {
        const item = catalog.get(m.slideKey);
        const cap = item?.capacityLb ?? 0;
        const required = m.loadLb * m.safetyFactor;
        if (!item || !(cap > 0)) {
          add(`${m.fullId}:missing`, { ...base, code: 'catalog.missing-capacity', severity: 'warning', category: 'structural', title: `Drawer slide capacity unknown — ${m.name}`, message: `No catalog capacity is available for "${m.slideKey}". Confirm slide load class. Required per pair: ${required.toFixed(1)} lb.` });
          break;
        }
        const over = required > cap + 1e-6;
        add(`${m.fullId}:slides`, {
          ...base,
          code: over ? 'structural.drawer-slide-overload' : 'structural.drawer-slide-capacity',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Drawer slide load — ${m.name} (${m.componentName})`,
          message: `Intended ${m.loadLb.toFixed(0)} lb per drawer × ${m.safetyFactor} safety factor = ${required.toFixed(1)} lb vs. ${cap} lb slide-pair class (${item.name}) for ${m.count} drawer${m.count > 1 ? 's' : ''}.${over ? ' Use heavier slides or reduce intended drawer load.' : ''}`,
          data: { requiredLb: +required.toFixed(1), capacityLb: cap, loadLb: m.loadLb, count: m.count },
        });
        break;
      }
      case 'roof-rafters': {
        const sec = RAFTER_SECTIONS[m.nominal] ?? RAFTER_SECTIONS['2x6'];
        const mp = matProps('lumber');
        const angle = Math.atan(m.pitchRisePerRun);
        const cos = Math.cos(angle);
        const Lslope = m.horizontalSpanIn / cos;
        const I = sectionI(sec.thickness, sec.width);
        const w = ((m.liveLoadPsf + m.deadLoadPsf) * m.spacingIn * cos) / 144; // lb/in along rafter
        const defl = uniformDeflection(w, Lslope, mp.E, I);
        const M = (w * Lslope * Lslope) / 8;
        const fb = bendingStress(M, sec.width / 2, I);
        const limit = Lslope / m.limitDivisor;
        const maxPsfTotal = defl > 1e-12 ? (m.liveLoadPsf + m.deadLoadPsf) * (limit / defl) : Infinity;
        const over = defl > limit + 1e-9 || fb > mp.Fb;
        add(`${m.fullId}:rafters`, {
          ...base,
          code: over ? 'structural.rafter-overload' : 'structural.rafter-check',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Roof rafter check — ${m.name} (${m.componentName})`,
          message: `${m.nominal} rafters @ ${m.spacingIn} in o.c., ${m.horizontalSpanIn.toFixed(2)} in horizontal span (${Lslope.toFixed(2)} in slope at ${(m.pitchRisePerRun * 12).toFixed(1)}:12), ${m.liveLoadPsf} psf live + ${m.deadLoadPsf} psf dead: deflection ${defl.toFixed(3)} in vs. L/${m.limitDivisor} = ${limit.toFixed(3)} in; bending stress ${fb.toFixed(0)} psi vs. ${mp.Fb} psi planning allowable. Estimated total load capacity at deflection limit ≈ ${maxPsfTotal.toFixed(0)} psf (live + dead).${over ? ` Upgrade rafter size, reduce spacing, or reduce span/pitch.` : ''}`,
          data: { slopeLengthIn: +Lslope.toFixed(3), deflectionIn: +defl.toFixed(4), limitIn: +limit.toFixed(4), stressPsi: +fb.toFixed(1), totalLoadPsf: m.liveLoadPsf + m.deadLoadPsf, maxTotalPsfAtLimit: +maxPsfTotal.toFixed(1), nominal: m.nominal, spacingIn: m.spacingIn },
        });
        break;
      }
      case 'floor-joists': {
        const sec = RAFTER_SECTIONS[m.nominal] ?? RAFTER_SECTIONS['2x6'];
        const mp = matProps('lumber');
        const I = sectionI(sec.thickness, sec.width);
        const w = ((m.liveLoadPsf + m.deadLoadPsf) * m.spacingIn) / 144;
        const defl = uniformDeflection(w, m.spanIn, mp.E, I);
        const M = (w * m.spanIn * m.spanIn) / 8;
        const fb = bendingStress(M, sec.width / 2, I);
        const limit = m.spanIn / m.limitDivisor;
        const maxPsfTotal = defl > 1e-12 ? (m.liveLoadPsf + m.deadLoadPsf) * (limit / defl) : Infinity;
        const over = defl > limit + 1e-9 || fb > mp.Fb;
        add(`${m.fullId}:joists`, {
          ...base,
          code: over ? 'structural.joist-overload' : 'structural.joist-check',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Floor joist check — ${m.name} (${m.componentName})`,
          message: `${m.nominal} joists @ ${m.spacingIn} in o.c., ${m.spanIn.toFixed(2)} in span between skids, ${m.liveLoadPsf} psf live + ${m.deadLoadPsf} psf dead: deflection ${defl.toFixed(3)} in vs. L/${m.limitDivisor} = ${limit.toFixed(3)} in; bending stress ${fb.toFixed(0)} psi vs. ${mp.Fb} psi. Estimated total load capacity at deflection limit ≈ ${maxPsfTotal.toFixed(0)} psf (live + dead).${over ? ' Add skids/girders, use deeper joists, or reduce spacing.' : ''}`,
          data: { deflectionIn: +defl.toFixed(4), limitIn: +limit.toFixed(4), stressPsi: +fb.toFixed(1), totalLoadPsf: m.liveLoadPsf + m.deadLoadPsf, maxTotalPsfAtLimit: +maxPsfTotal.toFixed(1) },
        });
        break;
      }
      case 'bearing': {
        if (!(m.footprintSqFt > 0) || !(m.weightLb >= 0)) {
          add(`${m.fullId}:invalid`, { ...base, code: 'structural.invalid-input', severity: 'error', category: 'structural', title: `Cannot check bearing — ${m.name}`, message: 'Bearing footprint or weight is invalid.' });
          break;
        }
        const limit = m.limitPsf ?? project.loads.maxBearingPsf;
        const psf = m.weightLb / m.footprintSqFt;
        const over = psf > limit + 1e-6;
        add(`${m.fullId}:bearing`, {
          ...base,
          code: over ? 'structural.bearing-overload' : 'structural.bearing-pressure',
          severity: over ? 'error' : 'pass',
          category: 'structural',
          title: `Support pressure — ${m.name} (${m.componentName})`,
          message: `Estimated loaded weight ${m.weightLb.toFixed(0)} lb on ${m.footprintSqFt.toFixed(2)} sq ft = ${psf.toFixed(1)} psf vs. ${limit} psf planning limit.${m.note ? ' ' + m.note : ''}${over ? ' Verify the supporting surface or provide a load-spreading base.' : ''}`,
          data: { weightLb: +m.weightLb.toFixed(1), footprintSqFt: +m.footprintSqFt.toFixed(2), pressurePsf: +psf.toFixed(1), limitPsf: limit },
        });
        break;
      }
      case 'wall-mount': {
        const cap = m.fastenerCount * m.capacityEachLb;
        const required = m.weightLb * m.safetyFactor;
        const over = !m.anchored || required > cap + 1e-6;
        add(`${m.fullId}:wall`, {
          ...base,
          code: !m.anchored ? 'safety.wall-anchor-required' : over ? 'structural.wall-mount-overload' : 'structural.wall-mount',
          severity: over ? 'error' : 'pass',
          category: over && !m.anchored ? 'safety' : 'structural',
          title: `Wall mounting — ${m.name} (${m.componentName})`,
          message: !m.anchored
            ? `Wall anchoring is disabled. This component must be fastened to wall studs/blocking before use. Required capacity: ${required.toFixed(0)} lb (${m.weightLb.toFixed(0)} lb × ${m.safetyFactor} safety factor).`
            : `Estimated load including contents ${m.weightLb.toFixed(0)} lb × ${m.safetyFactor} safety factor = ${required.toFixed(0)} lb vs. ${m.fastenerCount} fasteners × ${m.capacityEachLb} lb = ${cap.toFixed(0)} lb planning capacity. Only valid when fasteners engage studs or approved blocking (not drywall alone).${over ? ' Add fasteners/blocking or reduce load.' : ''}${m.note ? ' ' + m.note : ''}`,
          data: { weightLb: m.weightLb, requiredLb: +required.toFixed(1), capacityLb: cap, fastenerCount: m.fastenerCount, anchored: m.anchored },
        });
        break;
      }
      case 'antitip': {
        const fail = m.required && !m.anchored;
        add(`${m.fullId}:antitip`, {
          ...base,
          code: fail ? 'safety.tip-over' : 'safety.tip-over-restraint',
          severity: fail ? 'error' : 'pass',
          category: 'safety',
          title: `Tip-over restraint — ${m.name} (${m.componentName})`,
          message: fail
            ? `Unit is ${m.heightIn.toFixed(0)} in tall and ${m.depthIn.toFixed(0)} in deep; wall anchoring is required to prevent tip-over when loaded shelves are pulled forward or doors/drawers are opened. Enable wall anchoring and install the anti-tip kit.`
            : m.required
              ? 'Tall/deep unit is anchored to the wall; anti-tip requirement met by design (installer must hit studs/blocking).'
              : 'Anti-tip anchoring is not triggered by the height/depth rule, but anchoring is still recommended.',
          data: { required: m.required, anchored: m.anchored, heightIn: m.heightIn, depthIn: m.depthIn },
        });
        break;
      }
      case 'door-access': {
        const wOk = m.clearWidthIn >= m.minWidthIn - 1e-6;
        const hOk = m.clearHeightIn >= m.minHeightIn - 1e-6;
        add(`${m.fullId}:door`, {
          ...base,
          code: wOk && hOk ? 'code.door-clearance' : 'code.door-too-small',
          severity: wOk && hOk ? 'pass' : 'error',
          category: 'code',
          title: `Door clear opening — ${m.name}`,
          message: `Modeled clear opening ${m.clearWidthIn.toFixed(1)} in wide × ${m.clearHeightIn.toFixed(1)} in high vs. scenario minimum ${m.minWidthIn} in wide × ${m.minHeightIn} in high.${wOk && hOk ? '' : ' Widen the door or accept a recorded constraint change.'}`,
          data: { clearWidthIn: m.clearWidthIn, clearHeightIn: m.clearHeightIn, minWidthIn: m.minWidthIn, minHeightIn: m.minHeightIn },
        });
        break;
      }
      case 'panel-coverage': {
        const gap = m.seamGapIn;
        const filler = m.fillerWidthIn && m.fillerWidthIn > 0.01 ? m.fillerWidthIn + gap : 0;
        const coveredW = m.panelCount * m.panelWidthIn + (m.panelCount - 1) * gap + filler;
        const shortW = Math.max(0, m.requiredWidthIn - coveredW);
        const coveredH = Math.min(m.requiredHeightIn, m.panelLengthIn);
        const shortH = Math.max(0, m.requiredHeightIn - coveredH);
        const wOk = shortW <= m.cornerOverlapIn + 1e-6;
        const hOk = shortH <= 0.25 + 1e-6;
        const ok = wOk && hOk && m.backedEdges;
        add(`${m.fullId}:coverage`, {
          ...base,
          code: ok ? 'geometry.panel-coverage' : 'geometry.panel-coverage-shortfall',
          severity: ok ? 'pass' : 'error',
          category: 'geometry',
          title: `Panel coverage — ${m.name} (${m.componentName})`,
          message: `${m.panelCount} full-width panel${m.panelCount === 1 ? '' : 's'} at ${m.panelWidthIn.toFixed(3)} in (actual) x ${m.panelLengthIn.toFixed(3)} in with ${gap} in seams${filler > 0 ? ` plus a ${m.fillerWidthIn!.toFixed(3)} in ripped filler` : ''}: covered width ${coveredW.toFixed(3)} in vs. required ${m.requiredWidthIn.toFixed(3)} in (allowance for corner/trim overlap ${m.cornerOverlapIn.toFixed(3)} in); height available ${coveredH.toFixed(3)} in vs. required ${m.requiredHeightIn.toFixed(3)} in (max 0.25 in top gap).${ok ? ' Edges must land on framing/blocking and be fastened per manufacturer.' : wOk ? '' : ` Width shortfall ${shortW.toFixed(3)} in beyond allowance: add a ripped filler panel (field rip) or adjust the footprint to fit full panels.`}${shortH > 1e-6 ? ` Height shortfall ${shortH.toFixed(3)} in${hOk ? ' is within the 0.25 in top-gap/trim allowance' : ': use a taller panel/length or reduce wall height.'}` : ''}${m.backedEdges ? '' : ' Some panel edges are not backed by framing.'}`,
          data: { coveredWidthIn: +coveredW.toFixed(3), requiredWidthIn: m.requiredWidthIn, shortfallWidthIn: +shortW.toFixed(3), coveredHeightIn: +coveredH.toFixed(3), requiredHeightIn: m.requiredHeightIn, shortfallHeightIn: +shortH.toFixed(3), cornerAllowanceIn: m.cornerOverlapIn },
        });
        break;
      }
      case 'transport': {
        const dw = m.doorwayWidthIn;
        const dh = m.doorwayHeightIn;
        const lengthwise = m.depthIn <= dw + 0.01 && m.heightIn <= dh + 0.01;
        const sideways = m.widthIn <= dw + 0.01 && m.heightIn <= dh + 0.01;
        const fits = lengthwise || sideways;
        const margin = lengthwise ? dw - m.depthIn : sideways ? dw - m.widthIn : Math.min(dw - m.depthIn, dw - m.widthIn);
        const diagonal = Math.hypot(dw, dh);
        add(`${m.fullId}:transport`, {
          ...base,
          code: fits ? 'geometry.transport-doorway' : 'geometry.transport-doorway-warning',
          severity: fits ? 'pass' : 'warning',
          category: 'geometry',
          title: `Transport through doorway — ${m.name} (${m.componentName})`,
          message: fits
            ? `Assembled envelope ${m.widthIn.toFixed(1)} W x ${m.depthIn.toFixed(1)} D x ${m.heightIn.toFixed(1)} H in fits through a ${dw} W x ${dh} H in doorway ${lengthwise ? 'rolled lengthwise (depth across opening)' : 'turned sideways'}; width margin ${margin.toFixed(2)} in. ${m.note ?? ''} Transport through the opening is checked separately from fit at the destination; assemble-in-place remains possible if the route is blocked.`
            : `Assembled envelope ${m.widthIn.toFixed(1)} W x ${m.depthIn.toFixed(1)} D x ${m.heightIn.toFixed(1)} H in does not pass a ${dw} W x ${dh} H in doorway on its casters (depth ${m.depthIn.toFixed(1)} in and width ${m.widthIn.toFixed(1)} in both exceed or height ${m.heightIn.toFixed(1)} in exceeds; door diagonal ${diagonal.toFixed(1)} in). Options: roll it in on its side if the lid/top can be removed, transport the modular bays and replaceable top separately and assemble in place (a 0.75 in top layer up to ${diagonal.toFixed(1)} in long can pass on edge), or revise width/height. Turning space at the doorway is unknown and not checked. ${m.note ?? ''}`,
          data: { widthIn: m.widthIn, depthIn: m.depthIn, heightIn: m.heightIn, doorwayWidthIn: dw, doorwayHeightIn: dh, widthMarginIn: +margin.toFixed(2), doorwayDiagonalIn: +diagonal.toFixed(2), fitsLengthwise: lengthwise, fitsSideways: sideways },
        });
        break;
      }
      case 'info': {
        add(`${m.fullId}:info`, {
          ...base,
          code: m.code,
          severity: m.severity,
          category: m.category,
          title: m.title,
          message: m.message,
          data: m.data,
        });
        break;
      }
    }
  }
  return issues;
}

export function sheetCutOps(part: { stock: { kind: string; width: number; length: number; material?: string; thickness?: number }; cutOps?: CutClass[] }): CutClass[] {
  if (part.stock.kind !== 'sheet') return part.cutOps && part.cutOps.length ? part.cutOps : ['crosscut'];
  if (part.cutOps && part.cutOps.length) return part.cutOps;
  return defaultSheetOps(part.stock.width, part.stock.length, (part.stock.material ?? 'plywood') as never, part.stock.thickness ?? 0.75);
}

export function computeCutExceptions(scene: Scene, ownedTools?: string[]): CutExceptionCounts {
  const byPart: CutExceptionCounts['byPart'] = [];
  const out: CutExceptionCounts = {
    fullPanelIntact: 0,
    fullPanelWithCutout: 0,
    crosscutSheet: 0,
    ripSheet: 0,
    diagonalSheet: 0,
    notchSheet: 0,
    holeSheet: 0,
    linearCuts: 0,
    totalFieldSheetCuts: 0,
    partsRequiringRip: [],
    partsRequiringSheetCut: [],
    partsRequiringOutsource: [],
    byPart: [],
  };
  const canRip = !ownedTools || ownedTools.includes('table-saw') || ownedTools.includes('track-saw');
  for (const part of scene.parts) {
    const qty = Math.round(part.qty);
    if (part.stock.kind === 'sheet') {
      const ops = sheetCutOps(part);
      const nonNone = ops.filter((o) => o !== 'none');
      const hasRip = nonNone.includes('rip');
      const hasSheetCut = nonNone.length > 0;
      if (!hasSheetCut) out.fullPanelIntact += qty;
      if (nonNone.length === 1 && nonNone[0] === 'opening-cutout') out.fullPanelWithCutout += qty;
      if (nonNone.includes('crosscut') && !hasRip && !nonNone.includes('diagonal') && !nonNone.includes('notch') && !nonNone.includes('hole') && !nonNone.includes('opening-cutout')) out.crosscutSheet += qty;
      if (hasRip) {
        out.ripSheet += qty;
        out.partsRequiringRip.push(`${part.description} (${part.componentName})`);
        if (!canRip) out.partsRequiringOutsource.push(`${part.description} (${part.componentName})`);
      }
      if (nonNone.includes('diagonal')) out.diagonalSheet += qty;
      if (nonNone.includes('notch')) out.notchSheet += qty;
      if (nonNone.includes('hole')) out.holeSheet += qty;
      if (hasSheetCut) {
        out.totalFieldSheetCuts += qty;
        out.partsRequiringSheetCut.push(`${part.description} (${part.componentName})`);
      }
      byPart.push({ partId: part.id, label: `${part.description} (${part.componentName})`, qty, cutOps: ops, requiresRip: hasRip, requiresSheetCut: hasSheetCut });
    } else {
      const ops: CutClass[] = part.cutOps && part.cutOps.length ? part.cutOps : ['crosscut'];
      if (ops.some((o) => o !== 'none')) out.linearCuts += qty;
      const hasRip = ops.includes('rip');
      byPart.push({ partId: part.id, label: `${part.description} (${part.componentName})`, qty, cutOps: ops, requiresRip: hasRip, requiresSheetCut: false });
      if (hasRip) {
        out.partsRequiringRip.push(`${part.description} (${part.componentName})`);
        if (!canRip) out.partsRequiringOutsource.push(`${part.description} (${part.componentName})`);
      }
    }
  }
  out.byPart = byPart;
  return out;
}

export function makeIssueFactory() {
  let seq = 0;
  return (i: Omit<ValidationIssue, 'id'> & { id?: string }): ValidationIssue => ({ ...i, id: i.id ?? `iss-${++seq}` });
}
