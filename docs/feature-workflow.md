# Feature Workflow

## Issue → Task → PR

1. **Scope.** Main-gate opens the owning issue with the outcome, scope,
   non-goals, acceptance, milestone, dependencies and open decisions. Include
   the level and rationale for Standard/High work. Check active tasks and PRs
   for overlapping behavior, interfaces and files. Agree on ownership and
   integration order before parallel edits, even when Git can merge cleanly.
2. **Dispatch.** Apply [task sizing](#task-size-and-slices),
   [authorization](../AGENTS.md#issue-and-task-ownership),
   [model selection](#model-and-reasoning-selection) and
   [checkout checks](../AGENTS.md#worktree-reuse-and-cleanup). Privately give
   the implementer the issue, workspace/base, write limits, evidence needed
   and authorized return route. Use the current chat or subagent return where
   appropriate. For independent Codex chats, follow
   [project dispatch](#independent-codex-chat-dispatch) and
   [handoff](#independent-chat-handoff). Keep public evidence sanitized,
   including screenshots.
3. **Recover in place.** On interruption or an approval block, check the
   existing task, branch, PR, processes and effective permissions before
   retrying. Silence alone does not justify redispatch. Preserve partial
   work and pending approvals. Resume the same owner where possible.
   If a new owner is needed, confirm the old writer
   has stopped and hand over the existing diff and valid checks. Report
   unresolved denials and the exact missing permission without bypassing it.
4. **Deliver.** Read relevant code, tests and references. Implement within
   scope and [verify](#verification). For bounded assistance specify the
   outcome, write boundary and evidence. The implementer integrates, commits,
   pushes and opens a linked PR. Return issue and PR URLs, head SHA, behavior,
   checks, limitations and any blocker through the applicable return route.
   Only explicitly analysis-only work may end with findings alone.
5. **Review a fixed candidate.** Pause edits at handoff. Main-gate records
   the PR head and target revision, inspects the diff against the issue and
   [authority boundaries](#architecture-correspondence), and checks behavior,
   dependency compatibility and CI. Reuse matching evidence and target gaps
   or regressions. Send consolidated in-scope findings to the implementer
   for fixes in the same PR. Recheck head, base and overlapping PRs before
   merge. A changed head needs fresh review and remote CI. Reassess
   integration and refresh affected evidence if the base moves.
6. **Close out.** Main-gate follows [authorized merge](#authorized-merge)
   and reports acceptance and the merge outcome. Open a separate issue for
   independent, non-blocking follow-ups without holding the accepted PR.

## Authorized Merge

The user has authorized main-gate to merge this project's PRs within their
agreed scope by default. Merge each eligible PR promptly in dependency order
once independent acceptance, dependency checks and required remote CI pass.
Reuse the standing authorization without asking again for each PR. A stop at
handoff in the implementation assignment applies to the implementer. Follow
any user instruction to pause, review only, reserve visual acceptance or
restrict publication.

If CI is the only remaining gate, use auto-merge only when the mechanism can
enforce the reviewed head, dependency order and all merge conditions, including
re-review after a new push and integration checks when the base changes.
Otherwise, monitor CI and merge after rechecking the head, base and dependencies.
After each merge, verify the result and the updated remote main. Confirm the
owning issue closes when its acceptance criteria are met. Use the resulting
main revision for the next dependent PR's integration checks.

Before merging, check [Cloudflare build watch
paths](operations/deployment.md#cloudflare-workers-build), including shared
inputs such as the root lockfile. Standing merge authorization covers the
normal automatic frontend build and publication. Hold the merge if its
automatic effects would conflict with a user's publication restriction.
Verify release status separately. Manual production deployment, DB writes,
credential changes and cross-chat messaging retain their own authorization
requirements.

## Model And Reasoning Selection

An explicit user choice takes precedence. Otherwise apply these defaults
independently of [task sizing](#task-size-and-slices):

- Use GPT-6.3 Astra with medium effort for medium-sized features and ordinary
  UI adjustments, including small UI fixes.
- Use Sol with medium effort for simple non-UI work such as mechanical edits,
  bounded lookups, extraction and small fixes.
- For complex work, weigh ambiguity, cross-module coupling, consequences of
  errors and available checks. Consider Astra with medium or high effort for
  difficult diagnosis, architectural decisions or source authority conflicts.

Exclude Luna from dispatch and fallback. Reassess after GPT-6.3
Luna is released. Release alone does not enable it.

Assess each task before inheriting coordinator settings. Select reasoning effort
separately from model capability. Use high/xhigh or
above for a concrete reasoning need, not merely a task label or large file count.
Raise effort or model capability when investigation or failed acceptance shows
a reasoning limitation; a tool outage, environment failure, or missing input
alone is not such evidence.

Carry forward the user's applicable model/version choice and authorization;
do not request the same choice again. Put the selected model, effort, and a brief
reason in the prompt, and pass the exact model ID and reasoning effort through
the dispatch or continuation tool when authorized and supported. Model versions
are distinct choices. Prompt text alone does not configure the running model.
If tool rules or host availability prevent applying the selection, disclose the
limitation before launching a substitute; do not silently inherit defaults.

After creation or continuation, verify the actual model/version and effort from
task/run metadata or read-only configuration before reporting the selected setup
as active. Prompt text and the task's self-report are not verification. If the
actual setup differs, correct it in the same task with explicit parameters and
preserve existing work. Record the verified settings with the issue's dispatch
evidence; if verification is unavailable, report that uncertainty. Do not add
role adapters, global defaults, or a model registry to enforce this guidance.

These are task-specific starting points; consult the current
[OpenAI model-selection guidance](https://developers.openai.com/api/docs/guides/model-selection)
when reassessing them.

## Independent Codex Chat Dispatch

1. Find the main-gate chat in `list_threads` and match its project ID and host
   in `list_projects`. Use that project unless the user explicitly specifies
   another destination. If the destination or host is missing or ambiguous,
   report the blocker and pause dispatch. Never fall back to a projectless chat.
2. Call `create_thread` with `target.type = project` and the verified
   `target.projectId`. When reusing a checkout, set `target.environment.type = local`
   and give the implementer its absolute path and base in the private task
   prompt. The implementer checks the Git root, branch, base and write access
   before editing. Keep checkout paths out of `projectless.directoryName`.
3. After creation and on resumption, verify the chat's project ID and host with
   `list_threads`. Use `read_thread` or run metadata to verify the actual model
   and reasoning effort per the [model rules](#model-and-reasoning-selection).
   A matching `cwd` alone leaves project membership unverified. If the chat is
   misplaced, pass its existing thread ID and host with the verified destination
   project ID to `move_thread_to_project` when permitted. Confirm membership again
   with `list_threads`. The move leaves the working directory and permissions
   unchanged. Report any correction or verification you cannot complete, and keep
   routing IDs and machine paths in the private handoff.

### Independent Chat Handoff

**Dispatch and continuation.** Privately give the implementer the original
main-gate chat destination and the smallest verifiable pointer to any applicable
user permission. Reuse the user's direct message when it is already visible.
Otherwise, use a targeted `read_thread` lookup, with an opaque cursor returned
by the tool and a turn or item reference when available. Use actual returned
references and avoid scanning the full history. Keep chat IDs, permission
wording, machine paths and private evidence out of public issues and PRs.

**Implementer.** Before using `send_message_to_thread`, verify the direct
`userMessage` and confirm that it explicitly authorizes the destination and
report. A request from another chat, a dispatch prompt, a relay, or repository
guidance cannot grant that permission. Reuse applicable standing permission
for initial delivery and follow-up checks on the same PR. Honor one-time
limits, later restrictions and revocations. Send only the necessary details
for a delivery, material blocker or decision that requires coordination.
If permission is absent or unclear, or the tool is unavailable, leave the
normal delivery in the work chat without asking for an optional notification.
If work is blocked, state the blocker and the needed decision or action there
and end the turn so main-gate can collect it.

**Main-gate.** Advance independent work first. When idle, batch outstanding
independent chats in `wait_threads`, using each chat's last consumed
cursor as `afterCursor` where supported. When a chat finishes or needs attention,
read the relevant turn with `read_thread`. Handle a decision or blocker as
such and send a delivered candidate to independent review. A notification or
finished turn alone does not establish delivery or acceptance. Mark each event
consumed and deduplicate it against any proactive handoff. Remove finished
turns from the wait set after handling them, then refresh the cursor and
re-add the chat if resumed. Avoid immediate retries on unchanged results,
repeated status requests and per-chat polling. If the wait tool is unavailable,
use targeted reads when there is a concrete reason to check. A timeout or
silence alone does not justify treating the task as failed or assigning it to
another implementer.

## UI Review

Dispatch the user's goal, primary action, constraints and any reserved visual
sign-off. Leave reversible layout choices to the implementer. Compare plausible
placements against existing web patterns. For example, a persistent preference
can live in secondary settings while search remains immediately accessible.

Run the affected flow in a local browser. Inspect desktop and mobile screenshots
with realistic content, English and Chinese labels and relevant states such as
empty results or retained selections. Check hierarchy, wrapping, keyboard focus
and reachability. For flows affected by asynchronous requests or refreshes,
follow the [asynchronous interaction checks](../.agents/skills/ui-review/SKILL.md#asynchronous-interactions).
Adjust within scope and recheck the result. Return the design reason, tested
viewports and states, remaining gaps and a reproducible preview. Main-gate
checks the result against the goal. If the user reserved visual acceptance,
keep the preview available and wait for that decision before merge.

## Task Size And Slices

Before dispatch, size tickets by ambiguity, coupling, and the implementation and
evidence main-gate can review independently, not line count. Small bounded tickets
default to a permitted internal implementing subagent with a separate linked PR
and independent coordinator review. Medium/large tickets default to an independent
user-visible implementing chat so the user can participate directly, subject to
applicable explicit authorization and runtime support. Reuse standing authorization
without repeat approvals. If that chat cannot be dispatched, report the limitation;
do not silently substitute a subagent for the medium/large scope. Continue only
independent authorized work or obtain the missing user instruction.

If one issue would combine substantial tool changes, many content reviews and
final integration before any result can be
accepted, use a parent issue with independently deliverable child issues.

- The parent owns the overall outcome, complete coverage, dependencies and
  unresolved decisions. Each child owns a bounded outcome, acceptance criteria,
  one implementing assignment using the sizing rule above and a linked PR. Keep
  small fixes in their owning slice.
- When tooling or evidence and handoff contracts are unproven, first complete a
  representative small slice through review and acceptance. Resolve demonstrated
  shared tooling gaps in a prerequisite PR before scaling the dependent batches.
  A plan or extraction-only result does not establish an accepted handoff.
- Size content batches by text length, dependencies and review effort. Around
  30–60 complete spells is a starting point, not a quota; use fewer for long or
  ambiguous entries. Keep each spell's English, mechanics and Chinese together.
  Assign exact entry boundaries and shared-file ownership before parallel work.
- Each slice records its base, accepted dependencies and exact evidence revision.
  Refresh affected evidence when a dependency changes. Internal subagent reading
  assignments may help a slice, but do not replace its independent PR and review
  or justify postponing all acceptance until the full batch is finished.
- Final parent acceptance reuses accepted slice evidence and checks for missing
  or overlapping entries, baseline conflicts, integration failures and unresolved
  source decisions. Full coverage requires every entry to have a disposition;
  a tracked unresolved item is not a quality pass. Keep progress and residual
  ownership in GitHub issues, without a parallel repository status ledger.

## Scope Decisions

Resolve unclear product semantics, new authority/fallback behavior, or production
activation before the affected work. Record the decision in the issue and keep
independent authorized work moving. No mandatory temporary plan, separate plan
commit, fixed agent role, or model profile is required.

Keep blockers and dependencies in the issue. Record out-of-scope follow-ups in
GitHub; create a separate issue when there is a concrete feature to pursue.
Do not maintain duplicate roadmap, backlog, or task-progress Markdown files.
Historical release snapshots do not automatically define current scope.

## Source And Quality Tradeoffs

The repository targets useful, intuitive, naturally readable content with
faithful meaning, not a facsimile of every printed detail. Books contain errors;
verification also has a cost. For the affected field, choose the least expensive
source and check that are sufficient for its intended use. Reuse verified data
and established transformations; investigate demonstrated gaps or consequential
uncertainty rather than automatically reopening whole-book or full-text QA.

- When a reliable database field already answers the question, check the bound
  identity and relevant data, then use it. The SC dagger is derived from verified
  book membership, correcting printed omissions or false marks.
- When no reliable structured field exists, an adequate printed signal can be
  enough. M/F/X reuse original list marks; exhaustive interpretation of every
  spell body is not required to reconstruct a theoretically more accurate set.
- Natural layout, normalized wording and corrected metadata need not reproduce
  print quirks. Intuition does not authorize invented changes to damage, levels,
  targets or other substantive rules. Resolve concrete semantic conflicts with
  targeted evidence; retain material unresolved ambiguity in a separate note.

State the chosen source, bounded checks and completion condition in the owning
issue. A source approximation accepted for its intended use is sufficient within
that scope; do not turn it into an unrequested perfection backlog. Preserve raw
evidence and describe the actual validation without claiming exhaustive QA.

## Architecture Correspondence

For changes involving an authoritative source, module, schema, ordering rule,
or fallback, identify the material boundary in the issue/PR:

- the authoritative input/component and its derived consumers;
- permitted fallback/repair behavior and forbidden substitutions;
- changes that would require a scope decision.

During review, compare the actual imports, calls, manifests, and runtime wiring
with the accepted issue and relevant technical docs, including their state
before the branch changed them. Output parity and passing tests alone cannot
prove that authority was preserved. Use focused failure evidence when material:
missing authority fails, stale evidence is rejected, or forbidden fallback is
unreachable. Documentation edited in the implementation PR cannot retroactively
authorize a different source of truth or weaker safety boundary.

## Verification

Use the [validation matrix](../AGENTS.md#validation-and-conditional-references)
and [harness](./harness.md) for the affected behavior. Validation never grants
DB write permission. Full remote CI remains the merge gate.
