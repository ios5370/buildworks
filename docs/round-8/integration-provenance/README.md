# BuildWorks Round 8 source integration package

This is the isolated **Round 8** follow-on, after the previously supplied Round 7. It is not a full replacement checkout, and it does not contain dependencies, real project databases, credentials, runtime caches, or prior personal installation data. DeepSeek should use the already extracted folder via its local path rather than attempting another OpenCode ZIP attachment.

## Files

- `round8-source.patch`: incremental source/test patch only, against the supplied exact Round 7 snapshot.
- `changed-files/`: 54 exact changed source/test files to inspect or use during manual reconciliation, not a wholesale overwrite.
- `source-manifest.json`: SHA-256 for patch, each original file (null if new) and candidate file; source provenance.
- `docs/round-8/`: handback, implementation reports, actual test evidence, screenshots and residuals.
- `synthetic-exports/`: two example planning packets from the actual external-agent journey. Not field or construction approved.
- `BuildWorks-DeepSeek-Round8.md`: the complete next local integration/qualification prompt.

## Source provenance and verification

Original supplied R7 review identified product source `19eb4526ee571fe31c398b0ffb0e4469df96b297`. Dot had only the R7 snapshot, not the actual Windows repository history, so it created the immutable synthetic baseline `31d8074a0a01cb177d7d0a205f109b3b93bd1477`. Candidate executable code `e3c0b785bdd9266f44535f70f31498805545ab1e` on isolated branch `work/dot-round8-polish-20261228`. Preserve the true, newer Windows R7 ancestry and merge the *changes*, not the synthetic Git history. No push or merge. 
The final package source patch was independently dry-run with `git apply --check`, applied to a clean extraction of the exact R7 snapshot, and all 54 changed files matched the candidate SHA256 byte-for-byte. Existing R7 files mix CRLF/LF: use `git -c core.whitespace=cr-at-eol apply --check round8-source.patch` followed by the same command without `--check` only if the exact local ancestry applies cleanly. If your local qualified R7 has additional fixes, use the manifest, patch, and changed-files reference to reconcile the candidate rather than doing a blind copy. Do not apply the patch repeatedly.

Final local documentation-only descendant (tested code unchanged): `2a021e1fb64d6073ed08c579097c250d470eced3`. Final 243/243 host, 21/21 acceptance, 220/220 browser assertions on identical UI source; final host checks the last backend-only correction. See exact gate manifest in docs/round-8/regression-evidence.
