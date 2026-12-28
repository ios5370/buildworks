import { ChevronDown, ArrowRight, Ruler, Wrench, Boxes, ClipboardCheck, ShoppingCart, Hammer, AlertTriangle, MessageSquare, Eye, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Analysis, Project, ValidationIssue } from '../engine/types';
import { TOOL_CATALOG, toolName } from '../engine/catalog';
import type { Operation } from '../engine/operations';
import { briefFromProject, buildBriefOperations, guideFindings, type GuidedBriefDraft } from './guidedBrief';
import { formatMoney, formatInchesSmart } from '../engine/units';

export type GuideDestination = 'design' | 'requirements' | 'objects' | 'palette' | 'validation' | 'purchases' | 'assembly' | 'operate' | 'shed' | 'roof' | 'connections' | 'envelope' | 'cutlist';
function Group({ title, icon, children, open = false }: { title: string; icon: ReactNode; children: ReactNode; open?: boolean }) {
  return <details className="guide-group" open={open || undefined}><summary>{icon}<strong>{title}</strong><ChevronDown size={14} className="guide-chevron" /></summary><div className="guide-group-body">{children}</div></details>;
}
function Input({ id, label, value, set, error, placeholder }: { id: string; label: string; value: string; set: (v: string) => void; error?: string; placeholder?: string }) {
  return <label className="guide-field"><span>{label}</span><input id={id} value={value} onChange={e => set(e.target.value)} placeholder={placeholder} autoComplete="off" aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined}/>{error && <small id={id + '-error'} className="guide-error">{error}</small>}</label>;
}

export function DesignGuide({ project, analysis, onPreview, onOpen, onAdd, onConversation, onFocus, previewing, busy }: {
  project: Project; analysis: Analysis; onPreview: (ops: Operation[], label: string) => Promise<unknown>; onOpen: (destination: GuideDestination) => void;
  onAdd: () => void; onConversation: (prompt: string) => void; onFocus: (issue: ValidationIssue) => void; previewing: boolean; busy: boolean;
}) {
  const [draft, setDraft] = useState(() => briefFromProject(project));
  const [attempted, setAttempted] = useState(false);
  const [goal, setGoal] = useState('');
  const result = useMemo(() => buildBriefOperations(project, draft), [project, draft]);
  const findings = guideFindings(analysis);
  const openUnknowns = project.unknowns.filter(u => !u.resolved);
  const missingTools = analysis.toolReport.missing;
  const canEdit = !project.locked && !previewing && !busy;
  const set = <K extends keyof GuidedBriefDraft>(key: K, v: GuidedBriefDraft[K]) => setDraft(d => ({ ...d, [key]: v }));
  const field = (k: 'width' | 'depth' | 'height' | 'budget' | 'userHeight' | 'workZone' | 'doorWidth' | 'doorHeight', label: string, placeholder?: string) => <Input key={k} id={'guide-' + k} label={label} value={draft[k]} set={v => set(k,v)} error={attempted ? result.errors[k] : undefined} placeholder={placeholder}/>;
  const measureFirst=project.blueprintId==='empty' && project.revisionNumber===1 && project.design.nodes.length===0;
  const next = measureFirst ? { title:'Measure your space first',detail:'The initial room sizes are examples, not confirmed measurements. Enter your actual dimensions and preview the brief before placing components.',dest:'design' as const,action:()=>document.getElementById('guide-width')?.focus()} : project.design.nodes.length === 0 && !project.buildUp ? { title: 'Add something to the room', detail: 'Start with a workbench, cabinet, shelf or another editable component. Add anything already in the space before you refine its fit.', dest: 'design' as const, action: onAdd } :
    analysis.counts.errors ? { title: 'Resolve conflicts first', detail: `${analysis.counts.errors} modeled error${analysis.counts.errors === 1 ? '' : 's'} need attention. Make changes in the draft, then look at the measured results again.`, dest: 'validation' as const } :
    missingTools.length ? { title: 'Review the tools you need', detail: `${missingTools.length} required tool${missingTools.length === 1 ? '' : 's'} not in your current shop profile. Adjust tools or design; never assume you can safely make a cut.`, dest: 'requirements' as const } :
    openUnknowns.length || analysis.counts.warnings ? { title: 'Check assumptions before buying', detail: 'The model has no reported error, but warnings or open measurements still need review. Quantities are planning estimates, not permission to buy or build.', dest: 'validation' as const } :
    { title: 'Review the material draft', detail: 'The listed checks are clear within their modeled scope. Verify real products, availability, measurements and all release holds before ordering or cutting.', dest: 'purchases' as const };
  return <div className="design-guide" data-guide-project={project.id} data-guide-revision={project.revisionNumber}>
    <header className="guide-intro"><span className="guide-kicker">Your design, step by step</span><h2>Make it fit. Then make it work.</h2><p>Use a starter or compose your own. Each change updates the drawing, checks and materials together.</p><span className="guide-draft"><AlertTriangle size={13}/> Planning draft · not approved for construction</span></header>
    <div className="guide-next"><span className="guide-kicker">Suggested next step</span><strong>{next.title}</strong><p>{next.detail}</p><button className="btn btn-primary" onClick={() => next.action ? next.action() : onOpen(next.dest)}>Open next step <ArrowRight size={15}/></button></div>
    <Group title="1 · Measure & set your limits" icon={<Ruler size={16}/>} open>
      <p>Starter values are examples, not field measurements. Measure the usable space, not just the object you want to build. Leave room for doors, hands and movement.</p>
      <fieldset disabled={!canEdit} className="guide-fields"><legend>Available space</legend>
        <div className="guide-grid">{field('width','Width')}{field('depth','Depth')}{field('height','Height')}</div>
        <small className="guide-hint">Enter inches, mixed fractions (36 1/2), feet and inches (6' 2"), or metric (900 mm).</small>
        <Input id="guide-space" label="Space name / note (optional)" value={draft.spaceLabel} set={v=>set('spaceLabel',v)}/>
        <label className="guide-field"><span>How will you use it?</span><select value={draft.task} onChange={e=>set('task',e.target.value as GuidedBriefDraft['task'])}><option value="general">General assembly / woodworking</option><option value="precision">Precision / light work</option><option value="heavy">Heavy work</option><option value="seated">Seated desk or work surface</option><option value="gardening">Gardening / potting</option></select></label>
        <div className="guide-grid two">{field('userHeight','Your height')}{field('workZone','Clear working space in front')}</div>
        <details className="guide-inner"><summary>Check if it can get into the room</summary>
          <label className="guide-checkbox"><input type="checkbox" checked={draft.transport} disabled={!!project.transport} onChange={e=>set('transport',e.target.checked)}/> Check my doorway opening</label>
          {draft.transport && <><div className="guide-grid two">{field('doorWidth','Opening clear width','measured')}{field('doorHeight','Opening clear height','measured')}</div><small className="guide-hint">Straight passage only. Turns, slopes and route obstacles must be checked separately.</small></>}
        </details>
        <div className="guide-grid two">{field('budget','Budget in dollars')}<label className="guide-checkbox"><input type="checkbox" checked={draft.useInventory} onChange={e=>set('useInventory',e.target.checked)}/>Use my stock first</label></div>
        <details className="guide-inner"><summary><Wrench size={14}/> Tools & cutting rules</summary>
          <p>Choose what you actually have. Unowned required tools remain visible in the checks.</p>
          <div className="guide-tools">{TOOL_CATALOG.map(t=><label className="guide-checkbox" key={t.id}><input type="checkbox" checked={draft.owned.includes(t.id)} onChange={e=>set('owned',e.target.checked?[...draft.owned,t.id]:draft.owned.filter(id=>id!==t.id))}/>{t.name}</label>)}</div>
          <label className="guide-checkbox"><input type="checkbox" checked={draft.noRips} onChange={e=>set('noRips',e.target.checked)}/> No field ripping of sheet goods (hard rule)</label>
          <label className="guide-checkbox"><input type="checkbox" checked={draft.ownedOnly} onChange={e=>set('ownedOnly',e.target.checked)}/> Require owned tools only (hard rule)</label>
          <small className="guide-hint">Turning off a hard rule is an explicit choice, never an automatic optimization. Other existing constraints remain unchanged.</small>
        </details>
      </fieldset>
      {!canEdit && <p className="guide-hint">{previewing ? 'Finish or discard the current preview before editing the brief.' : project.locked ? 'Unlock the project to edit measurements.' : 'Waiting for the current action.'}</p>}
      {attempted && Object.keys(result.errors).length > 0 && <p role="alert" className="guide-error">Correct the highlighted measurements before previewing; no changes have been submitted.</p>}
      <div className="guide-action-row"><button className="btn btn-primary" disabled={!canEdit || (!result.operations.length && !Object.keys(result.errors).length)} onClick={async()=>{setAttempted(true); if (!Object.keys(result.errors).length && result.operations.length) await onPreview(result.operations,'Review measured brief');}}>Preview measured brief <ArrowRight size={14}/></button><button className="btn btn-ghost" disabled={!canEdit} onClick={()=>{setDraft(briefFromProject(project));setAttempted(false);}}>Reset fields</button></div>
      <small className="guide-hint">{result.operations.length ? `${result.operations.length} group(s) of pending edits. Preview first; commit only if the result fits.` : 'No valid changes pending. You can keep current assumptions and continue.'}</small>
    </Group>
    <Group title="2 · Shape the design" icon={<Boxes size={16}/>}>
      <p>{project.design.nodes.length ? `${project.design.nodes.length} editable module${project.design.nodes.length === 1 ? '' : 's'} in this model. Adjust finished dimensions and features, then check movement.` : 'Place a component in the measured space. Existing objects (a parked car, tools, doors) remain separate from materials to buy.'}</p>
      <div className="guide-action-row"><button className="btn btn-ghost" onClick={()=>onOpen('design')}><Ruler size={14}/> Edit dimensions</button><button className="btn btn-ghost" onClick={onAdd} disabled={!canEdit}><Plus size={14}/> Add component</button><button className="btn btn-ghost" onClick={()=>onOpen('objects')}>Add existing objects</button></div>
      <label className="guide-field"><span>Describe your goal (optional)</span><textarea value={goal} rows={3} placeholder="I need six totes under my bench and space for the car…" onChange={e=>setGoal(e.target.value)}/></label>
      <button className="btn btn-ghost" disabled={previewing} onClick={()=>onConversation(goal)}><MessageSquare size={14}/> Open conversation</button>
      <small className="guide-hint">Review the message before sending. Without a configured model provider, conversation is a limited local keyword parser; use the editors for other changes.</small>
    </Group>
    <Group title={`3 · Check fit & details (${analysis.counts.errors} errors)`} icon={<ClipboardCheck size={16}/>}>
      <div className="guide-counts"><span className={analysis.counts.errors?'guide-bad':'guide-neutral'}>{analysis.counts.errors} errors</span><span className="guide-neutral">{analysis.counts.warnings} warnings</span><span className="guide-neutral">{openUnknowns.length} unresolved</span></div>
      {findings.slice(0,5).map(({issue,count})=><article key={issue.id} className={`guide-finding ${issue.severity}`}><strong>{issue.title}{count>1 ? ` · ${count} findings` : ''}</strong><p>{issue.message}</p>{issue.componentId || issue.rootNodeId || issue.nodeId || issue.motionId ? <button className="btn btn-ghost btn-sm" onClick={()=>onFocus(issue)}><Eye size={13}/> Locate issue</button> : null}</article>)}
      {findings.length > 5 && <small className="guide-hint">{findings.length - 5} more groups in full checks.</small>}
      {openUnknowns.length>0 && <details className="guide-inner"><summary>Measurements and evidence still needed ({openUnknowns.length})</summary><ul>{openUnknowns.map(u=><li key={u.id}><strong>{u.label}</strong> — {u.whyItMatters}</li>)}</ul></details>}
      {missingTools.length > 0 && <p><strong>Missing tools:</strong> {missingTools.map(toolName).join(', ')}</p>}
      <div className="guide-action-row"><button className="btn btn-ghost" onClick={()=>onOpen('validation')}>See all checks</button><button className="btn btn-ghost" onClick={()=>onOpen('requirements')}>Needs & evidence</button>{analysis.scene.motions.length>0 && <button className="btn btn-ghost" onClick={()=>onOpen('operate')}>Test movement</button>}{analysis.shed && <button className="btn btn-ghost" onClick={()=>onOpen('shed')}>Compare shed options</button>}{analysis.roof && <button className="btn btn-ghost" onClick={()=>onOpen('roof')}>Review roof</button>}</div>
    </Group>
    <Group title="4 · Materials & shopping draft" icon={<ShoppingCart size={16}/>}>
      <p className="guide-price">{formatMoney(analysis.totals.grandTotal)} estimated</p><p>{analysis.inventory.purchases.length} purchase lines · {analysis.inventory.purchases.filter(p=>p.unitPrice===null).length} unpriced. Verify store stock, exact materials and tools independently; this is not a checkout total.</p>
      <div className="guide-action-row"><button className="btn btn-ghost" onClick={()=>onOpen('purchases')}>Shopping checklist</button><button className="btn btn-ghost" onClick={()=>onOpen('cutlist')}>Cut list draft</button></div>
    </Group>
    <Group title="5 · Understand the build sequence" icon={<Hammer size={16}/>}>
      <p>{analysis.scene.steps.length} modeled assembly steps. Review the order, checks and actual connection/installation requirements; a drawn assembly is not structural approval.</p>
      <button className="btn btn-ghost" onClick={()=>onOpen('assembly')}>Assembly steps draft</button>
    </Group>
    <footer className="guide-footer">{previewing?'Live revision':'Revision'} {project.revisionNumber} · {formatInchesSmart(project.space.width)} × {formatInchesSmart(project.space.depth)} × {formatInchesSmart(project.space.height)}. Your guide reads the same analysis as the drawing, full checks and shopping list.</footer>
  </div>;
}
