// Bundle the same dependency-free evaluator and fixed receipt index for file:// use.
import { readFile, writeFile } from 'node:fs/promises'
import { loadCases } from './grader.mjs'

const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const shell = await read('../order.html')
const open = '<!-- BEGIN FIXTURE -->'
const close = '<!-- END FIXTURE -->'
const start = shell.indexOf(open)
const end = shell.indexOf(close)
if (start < 0 || end < start || shell.lastIndexOf(open) !== start || shell.lastIndexOf(close) !== end) {
  throw new Error('Ambiguous panel markers')
}
const { cards, cases } = await loadCases()
const js = (await read('engine.mjs') + '\n' + await read('order.mjs'))
  .replace(/^import \{[^}]+\} from '\.\/engine\.mjs'\n/m, '').replace(/^export /gm, '').trimEnd()
if (/<\/script|^(import|export) /im.test(js)) throw new Error('Check browser bundle dependencies')
const payload = JSON.stringify({ cards, cases }).replaceAll('<', '\\u003c')
const part = open + '\n<script>\n' + js + '\nconst snapshot = ' + payload + '\n</script>\n' + close
const result = shell.slice(0, start) + part + shell.slice(end + close.length)
if (process.argv.includes('--check')) {
  if (shell !== result) throw new Error('Run node src/panel.mjs to refresh order.html')
} else {
  await writeFile(new URL('../order.html', import.meta.url), result)
}
