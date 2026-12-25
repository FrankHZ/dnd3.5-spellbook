# 用 API 查法术

正式站 `https://api.d20spellcodex.com/api`。本文的查询无需登录或 API 密钥。
在 PowerShell 7 中运行下面一行即可按名称查 Glitterdust（闪光尘）。

```powershell
Invoke-RestMethod 'https://api.d20spellcodex.com/api/spells/search?lang=zh&q=Glitterdust'
```

命令行和服务端脚本可直接请求。浏览器里的跨域脚本受 CORS 限制，来源未获允许时无法读取响应。

## 按本团书单查闪光尘

独立请求不会继承网页选书。请把允许的书名一并告诉 Agent。以下命令在同一个 PowerShell 会话中运行。

**1. 查出版物 ID。** 从 `items` 核对书名、缩写和版本。

```powershell
$api = 'https://api.d20spellcodex.com/api'
(Invoke-RestMethod "$api/rulebooks").items | Select-Object id,name,abbr,edition
```

**2. 限定书单并搜索。** 示例只查 Player's Handbook v.3.5（ID 为 6）。
多本书用英文逗号分隔，如 `$books = '6,4'`。搜索、按环浏览和名称匹配省略书单或传空列表时，
默认查目录中 `edition.slug` 为 `core-35` 的书。若本团书单未匹配到任何 ID，请先确认书名。

```powershell
$books = '6'
$r = Invoke-RestMethod "$api/spells/search?lang=zh&q=闪光尘&rulebookIds=$books"
$r.items | Select-Object id,name,rulebook,page
```

`items` 是当前页候选，`total` 是匹配总数，`rulebookIds` 是本次查询的书单。
每条的 `id` 是法术 ID，`rulebook.id` 是出版物 ID，`page` 是书中页码。

**3. 核对名称和出处，再取详情。** 按 ID 查询不再筛书。遇到重名，请先让玩家选定版本。

```powershell
$hits = @($r.items | Where-Object { $_.name -eq 'Glitterdust' -and $_.rulebook.id -eq 6 })
if ($hits.Count -ne 1) { throw '请先核对名称和出处' }
$spellId = $hits[0].id
$d = Invoke-RestMethod "$api/spells/${spellId}?lang=zh"
$d.i18n.name ?? $d.name
$d.i18n.description.text ?? $d.description.text
```

详情直接返回法术对象。中文名和正文可能分别缺失，上例逐字段回退到英文。

## 只记得效果时

用 `mode=full` 搜“隐形生物”。结果可能包含多种法术，仍需核对出处和正文。

```powershell
$f = Invoke-RestMethod "$api/spells/search?mode=full&lang=zh&q=隐形生物&rulebookIds=$books"
$f.items | Select-Object id,name,rulebook,page
```

| `GET /spells/search` 参数 | 用法 |
| --- | --- |
| `q`、`mode` | `q` 必填，构造 URL 时对参数值做 URL 编码。默认 `name` 查名称，中文可搜单字，英文至少两个字符。全文按空白分词，忽略不足 3 个 Unicode 码点的词，剩余词须同时命中。 |
| `lang` | 默认 `en`。用 `zh` 可搜中英文名称并请求中文字段，查详情时也要传。 |
| `classIds`、`domainIds`、`level` | 职业和领域分别用逗号分隔 ID。查某职业二环时传该职业的 `classIds` 和 `level=2`。环位可选 0–9 或 `all`，不限时可省略。 |
| `page`、`pageSize` | 页码从 1 开始，默认每页 20 条，可设 1–100。 |

## 其他查询

下列路径都接在 `$api` 后。POST 使用 `Content-Type: application/json`，语言仍放在 URL 的 `?lang=zh` 中。

| 需求 | 请求 | 用法 |
| --- | --- | --- |
| 查职业、领域 | `GET /classes`、`GET /domains` | 传同一份 `rulebookIds`，取 `items[].id`。职业默认不含进阶职业，可加 `includePrestige=true`。 |
| 查筛选词表 | `GET /meta/filters` | 查学派、描述符、成分等筛选项。 |
| 按环浏览 | `GET /spells/by-level` | 至少传一种职业或领域 ID 列表，并传 `level`。可带书单和分页参数。 |
| 匹配已有法表 | `POST /spells/resolve` | 请求体如 `{"names":["闪光尘"],"rulebookIds":[6]}`，最多 200 个名称。精确匹配，逐项看 `results[].status`。取 `resolved` 的 `spellId`，遇到 `ambiguous` 核对 `candidates`，`not_found` 时检查名称和书单。 |
| 已有多个法术 ID | `POST /spells/batch` | 请求体的 `ids` 为正整数数组，最多 100 个。返回列表项 `items` 和 `missingIds`。需要正文时按需用 `GET /spells/{id}`。 |

## 失败处理与调用礼仪

- 空结果先核对语言、书单和筛选条件。400 时检查参数和错误信息。`FULL_TEXT_QUERY_TOO_SHORT` 表示没有足够长的词，可把“隐形”改为“隐形生物”。详情 404 时重新核对 ID。
- 503 且 `code` 为 `FULL_TEXT_SEARCH_UNAVAILABLE` 时，全文检索暂不可用。已知名称时可主动改用名称搜索。
- 建议按需查询，缓存目录和相同参数的结果，尽量串行，限制并发。请勿遍历全库或高频轮询。
- 遇到 429 先暂停，遵守 `Retry-After`。没有该响应头或遇到临时网络错误、5xx 时，建议指数退避并加随机延迟，最多重试两次，仍失败就停止。
- 分页和批量上限来自当前请求校验。以上调用建议不代表固定配额，服务可用性和长期兼容性没有保证。
