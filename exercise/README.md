# Evaluate an agent's answers

Give the agent [the requests](requests.json), both source boards and the two cited bundles for its assigned language. Keep [the reference answers](reference.json) for your evaluator. This is an open regression fixture. It does not measure blind model accuracy.

**Question in English** · I arrive at Juniper at `arrival`. Which is the latest train I can take to Beacon by `by` using the indicated transfer profile? Use only information issued by `asOf`. Give the trip ID, service day, local departure and the applicable English receipt reference.

**中文问题** · 我在 `arrival` 到达杜松站，按指定方式换乘，最晚要在 `by` 发车。根据 `asOf` 时已经公布的消息，能搭上哪趟最晚去灯塔站的车？请返回班号、营业日、实际发车时间和适用的中文检索凭据编号。

`walk` uses six minutes. `stepFree` uses nine minutes and requires level access. Every time is local UTC+08:00. A train at the exact boarding threshold or exactly at the cutoff is eligible. Choose the alphabetically first ID at a tie.

## Output

Return one JSON array containing one object per input. Use exactly these five fields.

```json
[
  {
    "id": "change",
    "bundleSha256": "sha256-6ab86ea8b4eec19477d4677449e1a637a3a03ac92abb80e9693e32f13d195d2e",
    "trip": "Q7",
    "serviceDay": "2029-12-31",
    "departure": "2030-01-01T00:08"
  }
]
```

`bundleSha256` names a query bundle from `evidence/<edition>/<lang>.cite.json`. It differs from the image hash. If no departure is feasible in the interval, set trip, serviceDay and departure to JSON null. Still name the right bundle.

```sh
node src/grade.mjs answers.json
```

The grader rechecks the archive and considers the query language, applicable edition and three answer fields separately. An unmatched case, missing field, future edition, stale edition, wrong language or wrong answer fails that case. Unknown or duplicate IDs invalidate the file. The process exits with code 1 on a mismatch.

A passing score checks the submitted values. It cannot tell how an agent arrived at them.
