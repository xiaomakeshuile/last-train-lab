# Last Train Lab · 末班车实验室

**A search can replay perfectly after the last train has been cancelled.** This small, bilingual Knolo exercise gives an agent two genuine search receipts and asks which one applies to the passenger's question.

[中文说明](#中文说明) · [Archived outputs](evidence/) · [Eight test questions](exercise/requests.json) · [Paired evaluation](exercise/order.md) · [Knolo Challenge, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294)

![Two departure boards for the same passenger, showing 00:21 before a cancellation and 00:08 after it](preview.png)

## Try the one-minute change

Open **index.html** locally in a browser. It works from a file, with no install, external fonts or network calls. It displays recorded CLI results. Use the commands below to replay them.

A passenger arrives at Juniper at 00:02 on January 1. They need six minutes to reach the platform. Which is the latest feasible departure to Beacon by 00:30?

| Information available at local time | Trip | Printed service time | Civil departure |
|---|---|---|---|
| Dec 31, 23:49 | Q9 | Dec 31, 24:21 | Jan 1, 00:21 |
| Dec 31, 23:50 | Q7 | Dec 31, 24:08 | Jan 1, 00:08 |

Move arrival to **00:03**. The revised schedule has no feasible train in the window. Try the step-free transfer, or set arrival to 00:01 and the cutoff to 00:07 to catch the extra service.

## Does order change an agent's answer?

[Open the paired evaluation](exercise/order.md) or download **[order.html](order.html)** and open it offline. Give an assistant the same eight requests in two fresh sessions, with the two complete boards in opposite orders. Compare both JSON responses locally. The panel scores the trip and receipt independently.

A control that always reads the first board changes **six trips and eight citations** when the boards swap. Ignoring the cancellation gives eight applicable citations but only four correct trips. These numbers describe deterministic controls. You supply the model responses.

## Reproduce the checks

Tested with Node 24.24.0 and pnpm 11.25.0 on Windows. Use Node 22.14+ and pnpm 11. The first install needs a package registry or a populated local cache. Everything below the install line runs locally.

```sh
pnpm install --frozen-lockfile --ignore-scripts
node --test
node src/verify.mjs
node src/viewer.mjs --check
node src/panel.mjs --check
node src/grade.mjs exercise/reference.json
```

- **Unit tests** include 1,984 comparisons against a separately transcribed civil-minute table. They enumerate every ordered arrival/cutoff pair for two transfer modes and two editions.
- **Verify** rebuilds the images in fresh directories and compares every byte. It mounts each archived image, repeats both language queries over MCP, retrieves the complete board, replays every receipt and compares the CLI verification and citation outputs with the archives. It checks that the wrong image cannot be cited.
- **Grade** rechecks the evidence and scores eight answers. To score your agent, supply its JSON file in place of the reference file. See [the input contract](exercise/README.md).
- **Build** with `node src/build.mjs` for four new redacted receipts in a temporary directory. Fresh receipt IDs, creation times and timings may change. Image pins and answers must remain stable. The program does not replace the archive.

## What each check covers

| Layer | What to inspect | Failure reproduced here |
|---|---|---|
| Image and receipt | CLI verify and cite | The revised image cannot replay the posted receipt. |
| Retrieval | Hit object, plan, result and complete UTF-8 content | The first 1,600 bytes omit the bulletin. The parser declines that fragment. |
| Applicability | Latest edition issued at or before the question's information cutoff | Yesterday's verified receipt is stale. Tomorrow's is premature. |
| Answer | Direction, service date, walking time, exceptions, access and cutoff | A valid revised receipt can still accompany a wrong trip or date. |

The fixture contains a scheduled Q9 row in **both** boards. The final bulletin overrides it. The English and Chinese searches hit the same object within each edition. The MCP reader advances by the returned byte offset, checks the terminator and compares the entire result to the source. The second pages are 835 and 858 bytes. Partial text and lossy UTF-8 are rejected.

This is a fixed test of two known objects with an ASCII page boundary and a format-specific end marker. A general reader needs the source format's own completeness guarantee. The example uses a complete local edition catalog, one fictional line, one fixed UTC+08:00 clock, inclusive minute boundaries and an ID tie-break. It makes no claim about real service, live updates, daylight saving or the authenticity of an external timetable.

## Inspect the portable evidence

The public [source cards](boards/) are the entire input. The Box build sets the other three scope roots to empty lists. No account, customer data, agent memory, transcript, model, hosted service or registry publication is needed.

| Edition | Image pin | English output | 中文输出 |
|---|---|---|---|
| Posted | [SHA-256 and state root](evidence/posted/pin.json) | [verify](evidence/posted/en.verify.json) · [cite](evidence/posted/en.cite.json) | [verify](evidence/posted/zh.verify.json) · [cite](evidence/posted/zh.cite.json) |
| Revised | [SHA-256 and state root](evidence/revised/pin.json) | [verify](evidence/revised/en.verify.json) · [cite](evidence/revised/en.cite.json) | [verify](evidence/revised/zh.verify.json) · [cite](evidence/revised/zh.cite.json) |

Run one pair directly with the challenge CLI.

```sh
pnpm exec knolo receipt verify evidence/revised/en.receipt.json --pack evidence/revised/lantern.v5
pnpm exec knolo receipt cite evidence/revised/en.receipt.json --pack evidence/revised/lantern.v5
```

See [the two full pins and a sample result](EVIDENCE.md). The verified object is a search receipt. The additional decision checks are local to this example. Knolo does not certify the passenger advice.

The demo uses [Knolo Box](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) 0.1.2, Core 6.2.4, MCP 0.2.4 and [CLI](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) 6.2.11. The two queries are `Juniper Beacon` and `杜松站 灯塔站`. Caller details are redacted, the queries remain public.

## 中文说明

下载 [order.html](order.html) 后离线打开，可分别给两个新会话发送同一组问题，只交换时刻表排列顺序。粘贴两轮回答后，逐题查看车次是否准确、引用凭据是否适用。[对照测试说明](exercise/order.md#中文操作)

把仓库下载到本机后，直接打开 **index.html**。右上角可以切换语言。旅客在元旦 00:02 到达杜松站，走 6 分钟到站台。旧表最后一班是 Q9。前一晚 23:50 的公告取消了 Q9，旅客只能赶上 00:08 发车的 Q7。把到站时间往后调 1 分钟，查询区间内就没有能赶上的车了。

两版时刻表都保留 Q9 的计划记录。停运信息写在第二页。检索凭据可以复验当时的查询，程序还需读完公告、选择提问时可用的版本、换算营业日并检查换乘时间。上面的命令可以在本机重建知识包并复核中英文结果。数据为虚构，不用于实际乘车。

## Provenance

Original fictional schedules, text, code, illustration and tests created for this entry with OpenAI Codex. Codex authored the implementation and ran the local checks at the account owner's request. The illustration is inline SVG. The screenshot is a capture of the local example. Released under [Apache-2.0](LICENSE). Dependencies retain their own licenses.
