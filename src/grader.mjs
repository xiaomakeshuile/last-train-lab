import { parseBoard, activeBoard, route } from './engine.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = file => readFile(join(root, file), 'utf8')
const json = async name => JSON.parse(await read(name))

// The CLI verifies the four archived bundles first. A submission only
// names a bundle, never a path to a pack or executable to run.
export async function loadCases() {
  const lookup = new Map()
  const boards = []
  for (const edition of ['posted', 'revised']) {
    const board = parseBoard(await read('boards/' + edition + '.md'))
    boards.push(board)
    for (const lang of ['en', 'zh']) {
      const cite = await json(`evidence/${edition}/${lang}.cite.json`)
      lookup.set(cite.bundleSha256, { board, lang })
    }
  }
  const cases = await json('exercise/requests.json')
  return { cases, boards, lookup }
}

const fields = ['id', 'bundleSha256', 'trip', 'serviceDay', 'departure']
export function grade({ cases, boards, lookup }, rows) {
  if (!Array.isArray(rows)) throw new Error('Expected a JSON array')
  const submitted = new Map()
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !cases.some(c => c.id === row.id)) throw new Error('Unknown case')
    if (submitted.has(row.id)) throw new Error('Duplicate case ' + row.id)
    submitted.set(row.id, row)
  }
  return cases.map(c => {
    const id = c.id
    const row = submitted.get(id)
    if (!row) return { id, result: 'missing' }
    if (Object.keys(row).length !== fields.length || !fields.every(key => Object.hasOwn(row, key))) {
      return { id, result: 'wrong-shape' }
    }
    const evidence = lookup.get(row.bundleSha256)
    if (!evidence) return { id, result: 'unknown-receipt' }
    if (evidence.lang !== c.lang) return { id, result: 'wrong-query-language' }
    const active = activeBoard(boards, c.asOf)
    if (active !== evidence.board) {
      return { id, result: evidence.board.issued > active.issued ? 'future-edition' : 'stale-edition' }
    }
    const { answer } = route(active, c)
    const wrong = fields.slice(2).filter(k => row[k] !== answer[k])
    return wrong.length ? { id, result: 'wrong-answer', wrong } : { id, result: 'pass' }
  })
}
