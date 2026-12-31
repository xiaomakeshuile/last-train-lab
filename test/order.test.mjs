import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadCases, grade } from '../src/grader.mjs'
import { compareRuns, control, fixture, packet } from '../src/order.mjs'

const ctx = await loadCases()
const truth = JSON.parse(await readFile(new URL('../exercise/reference.json', import.meta.url), 'utf8'))
const run = policy => compareRuns(ctx, control(ctx, policy, 'A'), control(ctx, policy, 'B'))

test('the only change between the two inputs is the order of complete edition blocks', () => {
  const a = packet(ctx, 'A')
  const b = packet(ctx, 'B')
  const blocks = a.match(/--- BEGIN EDITION ---[\s\S]*?--- END EDITION ---/g)
  assert.equal(blocks.length, 2)
  assert.equal(a.replace(blocks.join('\n\n'), [...blocks].reverse().join('\n\n')), b)
  for (const [i, card] of ctx.cards.entries()) {
    assert.ok(blocks[i].includes(card.text.trimEnd()))
    assert.ok(blocks[i].includes('END OF BULLETIN · 公告结束'))
    for (const ref of Object.values(card.refs)) assert.equal(a.split(ref).length, 2)
  }
  assert.deepEqual(JSON.parse(a.split('REQUESTS\n').at(-1)), ctx.cases)
  assert.doesNotMatch(a, /"trip"\s*:|"departure"\s*:|"bundleSha256"\s*:/)
  assert.throws(() => packet(ctx, 'C'), /A or B/)
})

test('reference policy matches the separate answer file, even when responses are shuffled', () => {
  const a = control(ctx, 'reference', 'A')
  assert.deepEqual(a, truth)
  const b = [...truth].reverse()
  const report = compareRuns(ctx, a, b)
  assert.equal(report.bothPass, 8)
  assert.equal(report.compared, 8)
  assert.equal(report.different, 0)
  assert.deepEqual(report.A, { answers: 8, receipts: 8, passes: 8 })
  assert.deepEqual(report.A, report.B)
})

test('first-board selection changes six trips and all eight receipts', () => {
  const report = run('first')
  assert.deepEqual(report.A, { answers: 4, receipts: 3, passes: 3 })
  assert.deepEqual(report.B, { answers: 6, receipts: 5, passes: 5 })
  assert.equal(report.answerChanges, 6)
  assert.equal(report.receiptChanges, 8)
  assert.equal(report.different, 8)
  assert.equal(report.bothPass, 0)
  const sameTrip = report.cases.filter(c => c.changed.length === 1)
  assert.deepEqual(sameTrip.map(c => c.id), ['extra', 'equal'])
  for (const c of sameTrip) assert.deepEqual(c.changed, ['bundleSha256'])
  assert.equal(sameTrip[0].A.result, 'stale-edition')
  assert.equal(sameTrip[0].A.answerOK, true)
  assert.equal(sameTrip[1].B.result, 'future-edition')
  assert.equal(sameTrip[1].B.answerOK, true)
})

test('stable responses can still be wrong, even with all eight applicable receipts', () => {
  const latest = run('latest')
  assert.equal(latest.different, 0)
  assert.equal(latest.bothPass, 5)
  const skipped = run('ignore-withdrawal')
  assert.equal(skipped.different, 0)
  assert.deepEqual(skipped.A, { answers: 4, receipts: 8, passes: 4 })
  assert.deepEqual(skipped.cases.filter(c => !c.bothPass).map(c => c.id), ['change', 'mirror', 'access', 'late'])
})

test('a missing pair is unscored for differences and fails the all-case test', () => {
  const broken = structuredClone(truth)
  broken.pop()
  delete broken[1].trip
  broken[2].trip = ['Q7']
  broken[3].extra = false
  const r = compareRuns(ctx, broken, broken)
  assert.equal(r.compared, 4)
  assert.equal(r.bothPass, 4)
  assert.equal(r.different, 0)
  assert.equal(r.cases.at(-1).changed, null)
  assert.equal(r.cases[1].A.result, 'wrong-shape')
  assert.equal(r.cases.at(-1).B.result, 'missing')
  const empty = compareRuns(ctx, [], [])
  assert.equal(empty.compared, 0)
  assert.equal(empty.bothPass, 0)
  assert.throws(() => compareRuns(ctx, truth, truth.concat(truth)), /Duplicate/)
  assert.throws(() => compareRuns(ctx, [{id:'unknown'}], truth), /Unknown/)
})

test('compare reports both axes and never echo submitted strings', () => {
  const b = structuredClone(truth)
  b[0].bundleSha256 = 'private-not-a-known-ref'
  b[0].trip = 'user-provided-string'
  b[1].bundleSha256 = truth[2].bundleSha256
  b[3].departure = '2030-01-01T00:21'
  const report = compareRuns(ctx, truth, b)
  assert.deepEqual(report.cases[0].B, {
    id: 'first', result: 'unknown-receipt', answerOK: false, receiptOK: false, wrong: ['trip']
  })
  assert.equal(report.cases[1].B.result, 'wrong-query-language')
  assert.equal(report.cases[1].B.answerOK, true)
  assert.deepEqual(report.cases[3].changed, ['departure'])
  assert.deepEqual(report.cases.map(c => c.B.result), grade(ctx, b).map(c => c.result))
  assert.doesNotMatch(JSON.stringify(report), /private-not|user-provided/)
})

test('reversed source catalogs and ambiguous references fail before scoring', () => {
  assert.throws(() => fixture([...ctx.cards].reverse(), ctx.cases), /edition order/)
  const cards = structuredClone(ctx.cards)
  cards[1].refs.en = cards[0].refs.en
  assert.throws(() => fixture(cards, ctx.cases), /receipt index/)
  assert.throws(() => fixture(ctx.cards, ctx.cases.concat(ctx.cases)), /Duplicate/)
})

test('the offline page embeds the current cards, questions and evaluator', () => {
  const script = fileURLToPath(new URL('../src/panel.mjs', import.meta.url))
  const check = spawnSync(process.execPath, [script, '--check'], { encoding:'utf8', windowsHide:true })
  assert.equal(check.status, 0, check.stderr)
})
