import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixture } from './order.mjs'

export { grade } from './order.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const read = async file => (await readFile(join(root, file), 'utf8')).replaceAll('\r\n', '\n')
const json = async name => JSON.parse(await read(name))

// The grading CLIs verify the bundles before scoring. An answer names a
// receipt from this fixed catalog, never a path or executable to run.
export async function loadCases() {
  const cards = []
  for (const edition of ['posted', 'revised']) {
    const text = await read('boards/' + edition + '.md')
    const refs = {}
    for (const lang of ['en', 'zh']) {
      const cite = await json('evidence/' + edition + '/' + lang + '.cite.json')
      refs[lang] = cite.bundleSha256
    }
    cards.push({ text, refs })
  }
  return fixture(cards, await json('exercise/requests.json'))
}
