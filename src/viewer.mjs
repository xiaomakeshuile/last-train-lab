import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { boardText, read, json, root, versions } from './knolo.mjs'

const path = join(root, 'index.html')
const open = '<!-- BEGIN GENERATED -->'
const close = '<!-- END GENERATED -->'
const shell = (await read(path)).replaceAll('\r\n', '\n')
const start = shell.indexOf(open)
const end = shell.indexOf(close)
assert(start >= 0 && end > start)
const cards = {}
for (const version of versions) {
  const dir = join(root, 'evidence', version)
  const audit = {}
  for (const lang of ['en', 'zh']) {
    const verify = await json(join(dir, lang + '.verify.json'))
    const cite = await json(join(dir, lang + '.cite.json'))
    audit[lang] = { verify, cite }
  }
  cards[version] = { text: await boardText(version), audit }
}
const source = (await read(join(root, 'src', 'engine.mjs'))).replaceAll('\r\n', '\n').replace(/^export /gm, '').trimEnd()
assert.ok(!/<\/script/i.test(source))
const payload = JSON.stringify(cards, null, 2).replaceAll('<', '\\u003c')
const generated = open + '\n<script>\n' + source + '\nconst cards = ' + payload + '\n</script>\n' + close
const expected = shell.slice(0, start) + generated + shell.slice(end + close.length)
if (process.argv.includes('--check')) {
  assert.equal(shell === expected, true, 'Stale viewer. Run node src/viewer.mjs')
  console.log('Offline viewer matches the route engine, fixtures and archived CLI output.')
} else {
  await writeFile(path, expected)
}
