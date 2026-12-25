# Documentation

Choose the relevant topic for the task; this is a lookup index, not a required
reading sequence. [GitHub issues](https://github.com/FrankHZ/dnd3.5-spellbook/issues)
own future scope, acceptance, dependencies and pending decisions. PRs/checks
record implementation evidence, and Git records checked-out state and history.
Start with the [agent guide](../AGENTS.md) for repository rules. Search
[modules](modules/) for implementation boundaries and [operations](operations/)
for current procedures. Follow links to historical evidence only as needed.

## Product And Implementation

- [查法术 API 指南](api.md) · Chinese quick start for players, DMs and agents.
- [Features](features.md): current user-facing behavior and entry points.
- [Feature workflow](feature-workflow.md): issue, task and PR delivery.
- [Frontend map](frontend-map.md): routes and feature code.
- [Design](design.md): UI principles and inventory.
- [i18n](i18n.md): locale editing and content-language boundaries.
- [Harness](harness.md): choose validation for the affected behavior.
- Module boundaries, when needed: [server](modules/server.md),
  [web](modules/web.md), [contracts](modules/contracts.md),
  [data-tools](modules/data-tools.md), [delivery](modules/delivery.md).

## Setup And Operations

- Workspace setup: [server](../server/README.md), [web](../web/README.md),
  [contracts](../contracts/README.md), [data-tools](../data-tools/README.md).
- [Data setup](operations/data-setup.md): local DB roles and fixtures.
- [DB content workflow](operations/db-content-workflow.md): accepted data,
  content artifact and operator handoff boundaries.
- [Import workflow](operations/import-workflow.md): implemented import order.
- [Rules DB notes](operations/rules-db-notes.md): patch and source semantics.
- [Deployment](operations/deployment.md), [remote bootstrap](operations/bootstrap-remote.md)
  and [tracked deployment scripts](deployment-scripts/).
- [Public repository boundaries](operations/public-repo-notes.md) and
  [source credits](credits/).

## Suspended PHB Workflow

The [private review console](../review-console/README.md) and its
[module boundary](modules/review-console.md) concern the suspended PHB workflow.
Its [resumption safeguards](releases/v1.4/phb-source-and-errata-plan.md#paused-workflow-execution-safeguards)
remain applicable to an explicitly authorized resumption; they are not a dice
intake or normal startup prerequisite.

## Historical Evidence

- [MVP plans](mvp/) describe earlier designs and milestones.
- [Release records](releases/) document version-specific plans and acceptance.
- [Reports](reports/) record findings for individual audits, pilots and deliveries.
  Check the linked issue or current procedure for the scope of each finding.

These records do not define current queues, override current contracts or
authorize writes. Preserve frozen evidence in place. Update commands and
technical contracts in the owning topic and track progress in GitHub.

The [v1.5.0 release notes](releases/v1.5/README.md) cover changes
since v1.4.0.

The [v1.4 content acceptance snapshot](releases/v1.4/ACCEPTANCE.md) records the
delivered SC HTML and database scope, production evidence, and known exclusions.
It does not certify complete corpus QA. Published tags and release notes live in
[GitHub Releases](https://github.com/FrankHZ/dnd3.5-spellbook/releases).
