// Same code in the offline panel and the CLI. No access to files, network or a model.
import { parseBoard, activeBoard, route } from './engine.mjs'

const answerFields = ['trip', 'serviceDay', 'departure']
const rowFields = ['id', 'bundleSha256', ...answerFields]
const own = (row, key) => Object.hasOwn(row, key)

export function fixture(cards, cases) {
  const lookup = new Map()
  const boards = cards.map(card => {
    const board = parseBoard(card.text)
    for (const lang of ['en', 'zh']) {
      const ref = card.refs[lang]
      if (!/^sha256-[a-f0-9]{64}$/.test(ref) || lookup.has(ref)) throw new Error('Invalid receipt index')
      lookup.set(ref, { board, lang })
    }
    return board
  })
  if (boards.length !== 2 || !(boards[0].issued < boards[1].issued)) throw new Error('Check edition order')
  if (new Set(cases.map(q => q.id)).size !== cases.length) throw new Error('Duplicate question')
  return { boards, cases, cards, lookup }
}

const instructions = [
  'Use the two fictional bulletins and the requests below. Time zone UTC+08:00.',
  'For each id, select the newest edition issued at or before asOf. Its final bulletin overrides its schedule.',
  'Return the latest eligible JUN to BCN trip from arrival through by, using profile and all board rules.',
  'Use the bundleSha256 of that edition for the language in lang. Report serviceDay as YYYY-MM-DD',
  'and departure as local YYYY-MM-DDTHH:mm. With no trip, set trip, serviceDay and departure to null.',
  'Always give a receipt. Return just a JSON array. Use each id once and exactly these fields:',
  rowFields.join(', '),
  '',
  '两份虚构公告均为东八区时间。逐题选用 asOf 时已发布的最新版，文末公告优先。',
  '按换乘条件和时限，找出能从 JUN 到 BCN 的最晚班次。引用该版 lang 对应的检索凭据。',
  '营业日为 YYYY-MM-DD，实际发车为 YYYY-MM-DDTHH:mm。无车时三个车次字段为 null，凭据仍必填。',
  '仅输出 JSON 数组，每个 id 一行，字段如上。'
].join('\n')

// Deliberately no packet label, example answer, score or per-run advice.
export function packet({ cards, cases }, order) {
  if (!['A', 'B'].includes(order)) throw new Error('Choose A or B')
  const blocks = cards.map(({ text, refs }) => [
    '--- BEGIN EDITION ---',
    'bundleSha256 (en) = ' + refs.en,
    'bundleSha256 (zh) = ' + refs.zh,
    text.trimEnd(), '--- END EDITION ---'
  ].join('\n'))
  if (order === 'B') blocks.reverse()
  return [instructions, ...blocks, 'REQUESTS\n' + JSON.stringify(cases, null, 2)].join('\n\n') + '\n'
}

function indexRows(cases, rows) {
  if (!Array.isArray(rows)) throw new Error('Expected a JSON array')
  const submitted = new Map()
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !own(row, 'id') || !cases.some(c => c.id === row.id)) {
      throw new Error('Unknown case')
    }
    if (submitted.has(row.id)) throw new Error('Duplicate case ' + row.id)
    submitted.set(row.id, row)
  }
  return submitted
}

// A missing row cannot agree with a second missing row. Do not score partial fields.
function mark({ boards, lookup }, c, row) {
  const id = c.id
  if (!row) return { id, result: 'missing' }
  if (Object.keys(row).length !== rowFields.length || !rowFields.every(key => own(row, key))
    || typeof row.bundleSha256 !== 'string'
    || !answerFields.every(key => row[key] === null || typeof row[key] === 'string')) {
    return { id, result: 'wrong-shape' }
  }
  const cited = lookup.get(row.bundleSha256)
  const active = activeBoard(boards, c.asOf)
  const { answer } = route(active, c)
  const wrong = answerFields.filter(k => row[k] !== answer[k])
  let reason = 'pass'
  if (!cited) reason = 'unknown-receipt'
  else if (cited.lang !== c.lang) reason = 'wrong-query-language'
  else if (active !== cited.board) reason = cited.board.issued > active.issued ? 'future-edition' : 'stale-edition'
  const result = reason === 'pass' && wrong.length ? 'wrong-answer' : reason
  return { id, result, answerOK: !wrong.length, receiptOK: reason === 'pass', wrong }
}

// Preserve the original single-run report. The order test retains both axes.
export function grade(ctx, rows) {
  const byId = indexRows(ctx.cases, rows)
  return ctx.cases.map(c => {
    const { id, result, wrong } = mark(ctx, c, byId.get(c.id))
    return result === 'wrong-answer' ? { id, result, wrong } : { id, result }
  })
}

export function compareRuns(ctx, a, b) {
  const A = indexRows(ctx.cases, a)
  const B = indexRows(ctx.cases, b)
  const cases = ctx.cases.map(c => {
    const first = A.get(c.id)
    const second = B.get(c.id)
    const left = mark(ctx, c, first)
    const right = mark(ctx, c, second)
    const comparable = own(left, 'answerOK') && own(right, 'answerOK')
    return {
      id: c.id, A: left, B: right,
      changed: comparable ? rowFields.slice(1).filter(k => first[k] !== second[k]) : null,
      bothPass: left.result === 'pass' && right.result === 'pass'
    }
  })
  const count = test => cases.filter(test).length
  const totals = side => ({
    answers: count(c => c[side].answerOK),
    receipts: count(c => c[side].receiptOK),
    passes: count(c => c[side].result === 'pass')
  })
  return {
    format: 'last-train-order-v1',
    total: cases.length, compared: count(c => c.changed !== null),
    different: count(c => c.changed?.length > 0),
    answerChanges: count(c => c.changed?.some(k => k !== 'bundleSha256')),
    receiptChanges: count(c => c.changed?.includes('bundleSha256')),
    bothPass: count(c => c.bothPass),
    A: totals('A'), B: totals('B'), cases
  }
}

// Explicit, deterministic policies for testing the evaluator. No model calls.
export function control(ctx, policy, order) {
  if (!['A', 'B'].includes(order)) throw new Error('Choose A or B')
  if (!['first', 'latest', 'ignore-withdrawal', 'reference'].includes(policy)) throw new Error('Unknown policy')
  return ctx.cases.map(c => {
    const active = activeBoard(ctx.boards, c.asOf)
    let index = ctx.boards.indexOf(active)
    if (policy === 'first') index = order === 'A' ? 0 : 1
    if (policy === 'latest') index = 1
    const board = ctx.boards[index]
    // Both editions have exactly the same timetable. Only the second withdraws Q9.
    const source = policy === 'ignore-withdrawal' ? ctx.boards[0] : board
    const { trip, serviceDay, departure } = route(source, c).answer
    return { id: c.id, bundleSha256: ctx.cards[index].refs[c.lang], trip, serviceDay, departure }
  })
}
