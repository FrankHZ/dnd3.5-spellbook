# Cross-book corrections

[#730](https://github.com/FrankHZ/dnd3.5-spellbook/issues/730) accepts 32
complete Chinese bodies and 26 individual summaries (14 English, 12 Chinese)
across 36 spells. The authority is the target spell's database English and
mechanics. Original books and errata were not verified.

| Review | Bodies | English summaries | Chinese summaries |
| --- | ---: | ---: | ---: |
| [#715](../reports/issue-715.md) | 7 | 0 | 0 |
| [#718](../reports/issue-718.md) | 0 | 4 | 1 |
| [#724](../reports/issue-724.md) | 13 | 3 | 4 |
| [#725](../reports/issue-725.md) | 8 | 4 | 4 |
| [#726](../reports/issue-726.md) | 4 | 3 | 3 |

The fixed entry binds the reviewed inputs to revision
`ff83f5392a92c4825640b8bc482021693ded4d1f` and checks the explicit field IDs.
Candidate flags stay inactive. The committed before rows preserve the old
text, selected variants and attribution. Partial, retained and deferred bodies
stay untouched, including summary-only targets 1942, 1171, 740 and 746.
No PHB extraction, full import, schema change or server deployment is required.

## Check and authorized apply

Start from the completed [saving corrections](save-corrections.md) and current
search index. Use absolute paths to an existing rules DB and a consistent,
isolated content copy. The private checkout remains read-only. Run from the
repository root, or omit `-w data-tools` inside the package. Relative command
arguments resolve from the package directory.

```powershell
$inputs = @('--data-root', '<private-data-root>', '--rules-db', '<rules-clean.sqlite>', '--content-db', '<content-copy.sqlite>')
npm run -w data-tools cross-book -- @inputs
npm run -w data-tools cross-book -- @inputs --apply
npm run -w data-tools cross-book -- @inputs --apply
```

The first command is read-only. Expect `state=before`, `complete=false` on the
accepted baseline. The JSON report goes to stdout. Keep local diagnostics
private. The command verifies DB roles, source bindings, prior overlay chain,
book and spell identity, full English, normalized relationships and mechanics,
CHM, effective selection, summary rows and search. Stop on drift or mixed state.

The same command with `--apply` rechecks under the immediate lock and commits
15 updates, 17 inserts, the 26 summary corrections and one build annotation
together. It compares protected tables and schema inside the transaction.
Existing effective names and their provenance stay intact. New names expose
`chm-reference:<id>` without a name review. The existing API maps the authored
Chinese body to `native` with key `db-english:<issue>:<id>:body`. The stored
evidence records the DB-English basis. There is no original-book claim or new
API review flag. Summary keys use `summary-review:<issue>:<id>:<lang>` and
`reviewed-summary-correction`. Selection stays on `en/imarvin` and `zh/chm`,
including the summary shown with explicit CHM text.

The maintained search step follows the content commit. On search failure,
keep the DB isolated. An exact after-state permits a search-only retry.
Expect `complete=true`, current search, and both stages reporting `no-op` on
repeat. Never rerun a predecessor to revert this operation.

Check default and explicit effective details, explicit CHM, English, batch
summaries and full-text matches. Confirm CHM fallback for summary-only targets,
unchanged SC and all protected rows. Run `npm run -w data-tools cross-book:test`
for the synthetic rollback, recovery and repeat checks.

Only the main gate may repeat the operation on backed-up operator content after
independent acceptance. Restore the pre-write content backup if verification
fails and recovery is unsafe. Follow the [deployment safeguards](deployment.md)
for separately authorized content-only activation. Never replace app-state.
