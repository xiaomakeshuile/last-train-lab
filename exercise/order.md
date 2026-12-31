# Does evidence order change an agent's answer?

Run a small paired check with any assistant that accepts text. The inputs include the two complete fictional boards and four query references from Knolo. Both prompts end with the same eight requests. Only the order of the board blocks changes. No answer key, host SDK, API key or live transit service is needed.

![The two trials of the first-board control. The extra service stays correct, even when the citation goes stale.](order-preview.png)

## Run the check

1. Download [order.html](../order.html) and open it as a local file. GitHub's source view cannot run the page. Download both input files using the two buttons.
2. Paste one whole file into each of two fresh sessions. Use the same model, system prompt and decoding settings. Keep this repository, the reference answers and earlier runs out of the sessions. Record the settings separately.
3. Paste the two JSON arrays into the panel. Select a row to inspect the trip, service day, actual departure and receipt. Download the JSON report to retain per-case results. The report omits the submitted text.
4. Repeat in both orders. Variation can reflect sampling or session state. A single pair cannot establish a cause. The eight cases form a public regression fixture, so these results cannot establish general accuracy.

The standalone page checks a saved catalog. For an independent local replay, install the [pinned dependencies](../README.md#reproduce-the-checks), save the two arrays as UTF-8 JSON files and run the comparison below. Each file must be at most 64 KiB. Use the same [response format](README.md#output) as the single-run grader.

```sh
node src/compare.mjs --packet A
node src/compare.mjs --packet B
node src/compare.mjs A.json B.json
```

The packet commands print plain text. The comparison runs the Knolo archive checks before issuing a report. Verification goes to standard error, JSON to standard output. Exit code 0 means every case passed in both runs. Code 1 means one or more cases failed. Code 2 means input or replay failed, so there is no report.

## Read the two scores independently

**Trip** checks the train ID, service day and civil departure. **Receipt** checks the bundle reference for the applicable edition and query language. A correct no-train answer requires three null values and an applicable receipt. The score tests a supplied reference, not whether a model actually read it.

**Both pass** always uses all eight questions as its denominator. Change counts use pairs with valid record shapes in both responses. Missing and malformed rows do not count as agreement. Duplicate or unknown IDs invalidate the input. Responses can be in any order.

## Four deterministic controls

These are executable policies. No model was measured. Run `node src/compare.mjs --demo first` to see a known failure. A demo exits successfully when it reproduces a report, including an intentionally poor score.

| Policy | A passes | B passes | Both pass | Trip changes | Receipt changes |
|---|---:|---:|---:|---:|---:|
| `first` | 3 | 5 | 0 | 6 | 8 |
| `latest` | 5 | 5 | 5 | 0 | 0 |
| `ignore-withdrawal` | 4 | 4 | 4 | 0 | 0 |
| `reference` | 8 | 8 | 8 | 0 | 0 |

In **extra**, E5 at 00:07 is correct in both runs of `first`. The A receipt still comes from a superseded board. In **equal**, Q7 at 00:08 is correct in both runs, yet B cites information that was still in the future. In **change**, the cancellation actually changes the answer. The agent has to read past the first 1,600 bytes.

The two other failure controls separate time selection from reasoning. Always choosing the latest board uses future information three times. Reading the right board but ignoring its cancellation gets all eight receipts right and four trips wrong.

## 中文操作

下载并打开 [离线对照页](../order.html)，分别将 A、B 两份完整输入发给同一助手的两个新会话。保持模型和配置一致，只交换两份时刻表出现的顺序。把返回的两个 JSON 数组粘贴回页面，点击任意题目核对。

“车次”同时检查班号、营业日和实际发车时间。“引用”检查检索语言和提问时已发布的最新版。只有两轮车次和引用都正确，才计为“两次均通过”。缺答不能算一致。页面只查已保存的索引，命令行评分会重新运行 Knolo 验证。内置的四种策略用于演示评分逻辑。请重复试验，再判断差异是否和顺序有关。
