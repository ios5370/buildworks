import type { Analysis, ValidationIssue } from '../engine/types';
import { releaseSummary } from '../engine/readiness';
import './readiness.css';

export function Readiness({analysis, onFocusIssue}: { analysis: Analysis; onFocusIssue?: (issue: ValidationIssue) => void }) {
  const rows = analysis.readiness ?? [];
  return <details className="bw-checks">
    <summary>Before buying or cutting · planning draft · release held
      <span>{rows.filter(r => r.state === 'blocked').length} blocked · {rows.filter(r => r.state === 'unverified').length} unverified</span>
    </summary>
    <p role="status"><strong>{releaseSummary(analysis)}</strong> Quantities remain available for planning. Packet checks reconcile records; screened items cover modeled conditions only.</p>
    {rows.map(r => <div className="bw-check" key={r.label}>
      <strong>{r.label}</strong><b data-state={r.state}>{r.state.replaceAll('-', ' ')}</b>
      <div>{r.reasons.length ? r.reasons.map(x => <div key={x}>{x}</div>) : r.state === 'not-applicable' ? 'Not applicable to this modeled project.' : r.state === 'screened' ? 'No findings in this limited screen.' : r.state === 'verified-within-scope' ? 'Only this accounting/check scope is verified.' : 'Coverage has not been established.'}
        <small>{r.scope}</small>
        {r.findings?.length ? <details><summary>Measured details · {r.findings.reduce((n,g) => n+g.count,0)} finding(s)</summary>{r.findings.map(g => <div className="bw-check-group" key={`${g.code}-${g.title}`}>
          <strong>{g.title} · {g.count}</strong><code>{g.code}</code>
          {g.issues.map(i => { const actual = analysis.issues.find(x => x.id === i.id); return <div key={i.id} className="bw-check-finding">
            <span>{i.message}</span>
            {i.data && Object.keys(i.data).length ? <small>{Object.entries(i.data).map(([k,v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}</small> : null}
            {actual && onFocusIssue ? <button type="button" className="btn btn-ghost btn-sm" onClick={()=>onFocusIssue(actual)}>Inspect affected object</button> : null}
          </div>; })}
        </div>)}</details> : null}
      </div>
    </div>)}
  </details>;
}
