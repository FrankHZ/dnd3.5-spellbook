# D&D 3.5 Spellbook · 法术不大全

**[在线使用 · Open Spellbook](https://www.d20spellcodex.com/)**

[中文指南](#中文指南) · [查法术 API 指南](docs/api.md) · [English guide](#english-guide) · [Developer setup](#developer-setup) · [Feature map](docs/features.md) · [v1.5.0 release notes](docs/releases/v1.5/README.md)

供玩家和 DM 使用的中英双语 D&D 3.5 法术查询与备法工具。打开网站即可使用，顶部可切换语言。

A bilingual D&D 3.5 reference for players and DMs. Look up spells and track
daily preparations in your browser. Use the language selector to switch
between English and Chinese.

## 中文指南

1. **选书**　在「出版物」勾选本团允许的书。DM 分享浏览或搜索链接时，请一并告诉玩家书单。每个人都要在自己的浏览器里选书。
2. **查法**　在「浏览」选择职业或领域，再按环位筛选，例如查看法师三环法术。也可以在「搜索」输入「火球术」，只记得效果时切换到全文搜索。点开法术名核对施法时间、豁免和出处。缺少中文译文时可能显示英文。
3. **收藏与准备**　在详情页将常用法术添加到收藏。今天要用两发火球术，就点两次「准备」。在「自定义法表」的准备法表里逐发标记使用，或锁定要保留的条目。「重置已使用」会恢复已用条目，保留锁定状态。法术位和施法资格由玩家自行核对。
4. **备份**　收藏和准备记录只保存在当前浏览器中。换设备或清除网站数据前，分别打开法表导出 JSON。在另一台设备导入时，先检查将导入和跳过的数量，覆盖前可导出当前内容。同时编辑可能互相覆盖，请一次只在一个标签页操作。
5. **报错**　在法术详情页点「内容报错」，写明有问题的字段和原因，例如豁免条件与英文正文不符。无需登录即可私下提交。

## English Guide

1. **Choose books.** Select your table's sources under **Publications**.
   If you share a Browse or Search link as DM, send the book list too.
   Each player selects books in their own browser.
2. **Find a spell.** In **Browse**, pick a class or domain and a spell level,
   such as 3rd-level wizard spells. Or **Search** for *Fireball* by name.
   Switch to full text if you only remember an effect. Open the spell to check
   casting time, saving throw and source. Missing translations can fall back
   to English.
3. **Save and prepare.** Add frequent picks to **Favorites** from spell
   details. For two castings of *Fireball*, click **Prepare** twice. In **Spellbooks**,
   open **Prepared** to mark each copy used or lock one as reserved.
   **Reset used** restores spent copies and keeps reservations. Check your
   own slot limits and eligibility.
4. **Back up each book.** Favorites and preparations stay in this browser.
   Export each book as JSON before switching devices or clearing site data.
   On import, check the counts to be imported and skipped. You can export
   the current book before replacing it. Edit in one tab at a time because
   simultaneous writes can overwrite each other.
5. **Report an error.** On the spell detail page, choose **Report an error**.
   Identify the field and explain the discrepancy, such as a missing condition
   in a translated saving throw. Reports are private and require no sign-in.

## Developer Setup

The monorepo contains a React frontend, Express API, shared TypeScript contracts
and local data tooling. A fresh clone excludes runtime databases and source data.

Use Node.js 24.22.1 or a newer security patch in the 24.x line. Install
dependencies and build shared contracts from the repository root:

```bash
npm install
npm run build:contracts
```

Configure the local databases using [data setup](docs/operations/data-setup.md)
and [server configuration](server/README.md#configuration-and-files).

Run the API and frontend in separate terminals:

```bash
npm run -w server dev
npm run -w web dev
```

## Working In The Repository

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/FrankHZ/dnd3.5-spellbook)

- [GitHub issues](https://github.com/FrankHZ/dnd3.5-spellbook/issues) own feature
  scope, acceptance, dependencies and unresolved decisions. PRs and checks own
  implementation evidence; Git records actual files and history.
- [Documentation](docs/README.md) links current behavior and operations by task.
- [v1.4 content acceptance](docs/releases/v1.4/ACCEPTANCE.md) defines the shipped
  SC and DB-English QA boundary, retained fallback, and release metadata.
- Workspace setup and usage: [server](server/README.md), [web](web/README.md),
  [contracts](contracts/README.md), [data-tools](data-tools/README.md).
- The [review console](review-console/README.md) is a private localhost workspace
  for the suspended PHB workflow, not required for normal app development.
- [Deployment](docs/operations/deployment.md) covers the tracked deployment
  scripts. Backend deploys and database activation are operator actions;
  database deployment is not automatic CD.

## Scope And Data

The app does not provide full character sheets, automatic spell-slot legality,
multi-edition support, or a general rules engine.

This is an unofficial fan project, unaffiliated with Wizards of the Coast.
Source inputs and maintained decisions belong in the private data repo selected
by root `.env` `DATA_REPO_PATH`; runtime SQLite files under `server/db/local/`
are also excluded. Generated local reports live under `data-tools/out/`.
Do not publish those artifacts as portable source data. See
[public repository boundaries](docs/operations/public-repo-notes.md).

The [MIT license](LICENSE) covers repository code, not third-party game content,
imported databases or external source material. Review the underlying source
rights before redistributing data or derivatives.

Maintained by `FrankHZ`.
