import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { grade, loadCases } from '../src/grader.mjs'

const ctx = await loadCases()
const rows = JSON.parse(await readFile(new URL('../exercise/reference.json', import.meta.url), 'utf8'))
test('a fixed reference set passes in any order', () => {
  assert.equal(ctx.cases.length, 8)
  assert.equal(ctx.lookup.size, 4)
  assert.ok(grade(ctx, [...rows].reverse()).every(row => row.result === 'pass'))
})

test('separate retrieval, date, language and timetable errors', () => {
  const changed = structuredClone(rows)
  changed[0].bundleSha256 = rows[1].bundleSha256
  changed[1].bundleSha256 = rows[0].bundleSha256
  changed[2].bundleSha256 = rows[1].bundleSha256
  changed[3].bundleSha256 = 'not-in-catalog'
  changed[4].serviceDay = '2029-12-31'
  changed[5].trip = 'Q9'
  delete changed[6].departure
  changed.pop()
  const report = grade(ctx, changed)
  assert.deepEqual(report.map(r => r.result), [
    'future-edition', 'stale-edition', 'wrong-query-language', 'unknown-receipt',
    'wrong-answer', 'wrong-answer', 'wrong-shape', 'missing'
  ])
  assert.deepEqual(report[4].wrong, ['serviceDay'])
})
test('extra IDs cannot silently replace an answer', () => {
  assert.throws(() => grade(ctx, [...rows, rows[0]]), /Duplicate/)
  assert.throws(() => grade(ctx, [{ id: 'another' }]), /Unknown/)
  assert.throws(() => grade(ctx, {}), /array/)
})
