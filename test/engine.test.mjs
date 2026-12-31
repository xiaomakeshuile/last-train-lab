import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  serviceMinute, civilMinute, civilText, parseBoard, activeBoard, route,
  before, after, request, checkClaim
} from '../src/engine.mjs'

const read = v => readFileSync(new URL('../boards/' + v + '.md', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n')
const [a, b] = ['posted', 'revised'].map(v => parseBoard(read(v)))
const local = m => '2030-01-01T00:' + String(m).padStart(2, '0')

test('a service clock may roll over the year, but a civil input may not use 24:xx', () => {
  assert.equal(civilText(serviceMinute('2029-12-31', '24:08')), local(8))
  assert.equal(serviceMinute('2029-12-31', '00:08') + 1440, civilMinute(local(8)))
  assert.equal(civilText(serviceMinute('2028-02-28', '47:59')), '2028-02-29T23:59')
  for (const time of ['24:60', '48:00', '00:1', '-1:00', '24:00Z']) {
    assert.throws(() => serviceMinute('2029-12-31', time))
  }
  assert.throws(() => civilMinute('2029-12-31T24:00'))
  assert.throws(() => civilMinute('2029-02-29T00:00'))
  assert.throws(() => civilMinute('2030-01-01T00:08Z'))
})

test('vintage selection uses issue time, including the exact minute of the bulletin', () => {
  assert.equal(activeBoard([b, a], before), a)
  assert.equal(activeBoard([b, a], after), b)
  assert.equal(activeBoard([a, b], '2029-12-30T18:00'), a)
  assert.throws(() => activeBoard([a, b], '2029-12-30T17:59'), /No edition/)
  assert.throws(() => activeBoard([a, { ...b, issued: a.issued }], after), /Conflicting/)
})

test('do not reduce a missing, invalid or partial board to an empty service', () => {
  const text = read('revised')
  const errors = [
    text.split('FINAL BULLETIN')[0],
    text.replace('Withdraw = Q9', 'Withdraw = X3'),
    text.replace('Withdraw = Q9', 'Withdraw = H6'),
    text.replace('Withdraw = Q9', ''),
    text.replace('Walk = 6', 'Walk = 6\nWalk = 7'),
    text.replace('StepFree = 9', 'StepFree = 2'),
    text.replace('| S2 |', '| Q7 |'),
    text.replace('| runs |', '| maybe |'),
    text.replace('| B8 |', '\n| B8 |'),
    text.replace('| 24:08 |', '| 24:80 |'),
    text.replace('| 24:08 |', '| 24:08 | extra |'),
    text.replace('JUN | BCN', 'JUN | JUN')
  ]
  for (const mutated of errors) assert.throws(() => parseBoard(mutated))
  assert.deepEqual(parseBoard(text.replaceAll('\n', '\r\n')), b)
})

test('the service day, civil day, exception, slack and tie both survive selection', () => {
  const { answer, rows } = route(b, request)
  assert.deepEqual(answer, {
    edition: 'revised', issued: after, ...request, ready: local(8),
    kind: 'depart', trip: 'Q7', serviceDay: '2029-12-31', departure: local(8)
  })
  const byId = Object.fromEntries(rows.map(t => [t.id, t]))
  assert.equal(byId.Q7.slack, 0)
  assert.deepEqual(rows.filter(t => !t.reasons.length).map(t => t.id), ['Q7', 'S2'])
  assert.deepEqual(byId.Q9.reasons, ['cancelled'])
  assert.deepEqual(byId.E5.reasons, ['early'])
  assert.deepEqual(byId.H6.reasons, ['holiday-off'])
  assert.deepEqual(byId.B8.reasons, ['reverse'])
  assert.deepEqual(byId.L2.reasons, ['late'])
  const reversed = { ...b, trips: [...b.trips].reverse() }
  assert.deepEqual(route(reversed, request), { answer, rows })
})

test('step-free eligibility is independent of the walk-time threshold', () => {
  const fast = { ...b, stepFree: 6 }
  const result = route(fast, { ...request, profile: 'stepFree' })
  assert.equal(result.answer.trip, 'Q7')
  assert.deepEqual(result.rows.find(r => r.id === 'S2').reasons, ['steps'])
  const real = route(b, { ...request, profile: 'stepFree' }).answer
  assert.equal(real.kind, 'none-in-window')
  assert.equal(real.departure, null)
  assert.equal(route(a, { ...request, profile: 'stepFree' }).answer.trip, 'Q9')
})

test('a one-minute change, an extra train and the inclusive cutoff', () => {
  const find = (arr, end) => route(b, { ...request, arrival: local(arr), by: local(end) }).answer.trip
  assert.equal(find(1, 7), 'E5')
  assert.equal(find(2, 7), null)
  assert.equal(find(2, 8), 'Q7')
  assert.equal(find(3, 30), null)
  assert.equal(find(30, 30), null)
})

test('decline out-of-scope questions rather than guessing', () => {
  for (const change of [{ by: local(1) }, { by: local(31) },
    { arrival: '2029-12-31T23:59' }, { profile: 'unknown' }]) {
    assert.throws(() => route(a, { ...request, ...change }))
  }
})

test('three ways to get a false answer with a real search', () => {
  const prior = route(a, request).answer
  const now = route(b, request).answer
  const check = (board, claim) => checkClaim([a, b], after, request, board, claim)
  assert.deepEqual(check(b, now), { ok: true, reason: 'matches-fixture' })
  assert.equal(check(a, prior).reason, 'inapplicable-edition')
  assert.equal(check(b, { ...now, serviceDay: '2030-01-01' }).reason, 'answer-mismatch')
  assert.equal(check(b, { ...now, departure: local(21) }).reason, 'answer-mismatch')
  assert.equal(check(b, { ...now, guarantee: true }).reason, 'answer-mismatch')
})

test('1,984 comparisons with a hand-transcribed civil-minute oracle', () => {
  // Independent from the Markdown parser, service clock conversion, sorting
  // and bulletin application. Only forward, active trips are listed here.
  const posted = { 4: ['Q4'], 7: ['E5'], 8: ['Q7', 'S2'], 21: ['Q9'] }
  const revised = { 4: ['Q4'], 7: ['E5'], 8: ['Q7', 'S2'] }
  let checked = 0
  for (const [board, table] of [[a, posted], [b, revised]]) {
    for (const [profile, walk] of [['walk', 6], ['stepFree', 9]]) {
      for (let arrival = 0; arrival <= 30; arrival++) {
        for (let end = arrival; end <= 30; end++) {
          const expected = []
          for (let minute = end; minute >= arrival + walk; minute--) {
            for (const id of table[minute] ?? []) {
              if (id === 'S2' && profile === 'stepFree') continue
              expected.push(id)
            }
          }
          const { answer, rows } = route(board, { profile, arrival: local(arrival), by: local(end) })
          assert.equal(answer.trip, expected[0] ?? null)
          assert.deepEqual(rows.filter(t => !t.reasons.length).map(t => t.id).sort(), expected.sort())
          checked++
        }
      }
    }
  }
  assert.equal(checked, 1984)
})
