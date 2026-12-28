# Independent adversarial server review

Second lens after geometry work: disposable local workspaces, local synthetic provider HTTP servers, exact typed operations, and deterministic real-file interleavings. No real workspace, credentials, provider service or environment outside the temporary fixture was modified. In addition to the main server durability suite, retain this independent suite at `tests/round8-independent-server-probe.test.ts`.

| Probe | Confirmed failure before correction | Verified current behavior |
|---|---|---|
| Two workspace recovery clients | First reads backup A, competing client recovers and saves B, then first writes stale A. | Primary/backup revalidated under recovery write lock; B preserved. |
| Two dead-lock reclaimers | Both observe old dead token, both return live ownership. | Cooperating reclamation guarded by exclusive reaper lock; only one succeeds. Stale guard is intentionally fail-closed. |
| Provider successful connection test | Synthetic backend returns OK and embeds Authorization token in model and arbitrary usage metadata; API echoes it. | Sanitized model string reused; usage bounded to numeric token fields. |
| Credential echo in provider tool | Synthetic backend feeds exact authorization token to apply_operations/setNotes; project and chat would retain it. | Reject sensitive exact key in staged arguments before executor; no design edit or credential residue. |
| Manual shopping tick correction | HTTP raw current-project true→false→true returns 200 but third operation stays false because historic value is marked duplicate. | Manual update no-ops only when current requested fields already match. Repeat portable imports retain their source-bound receipt behavior. |
| Client loss before provider completion | Actual client HTTP connection destroyed after staged mutation but before final provider reply; stored project changed anyway. | Abort signal passed through active provider request, checked before commit; pending change discarded. Cannot undo an edit already durably committed; request identity permits safe response reconciliation where retained. |
| Undo chat turn save failure | Second primary rename fails with injected ENOSPC; request rejects but first save already undid model. | Undo and message pair run within one synchronous transaction and one durable primary rename, or all are rolled back. |
| Hard constraint provenance laundering | Two provider tool calls change hard user constraint source to scenario and then remove it, despite user saying preserve constraints. | Protected identity/key/source/unit/label/value retained and staged request rejected. |

| Custom roof project name after restart | Legacy prefix migration replaced user-supplied name, now persisted due additive migration. | Exact renamed project survives reopening; no recurring automatic rename. |
| Future-format project or retained revision snapshot | Workspace schema checked, but inner project schema previously rewritten regardless of version. | Both future project and retained snapshot versions fail closed; preserve exact primary and backup bytes. |

**Independent result:** original eight probes red before their respective corrections and green after, 8/8 in one run. Added custom-name repro (red before correction) and future inner schema/snapshot preservation, both green after correction. Tests also exercise a real baseline setup and exact final stored state, not just status or toast text. Boundaries: local synthetic Linux host qualification, no Windows DPAPI/ACL claim, no actual abrupt-power-loss or cross-host network-filesystem proof. Preserve separate pending Windows/build checks and full combined host suite.
