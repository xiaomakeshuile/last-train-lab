import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { loadCases } from './grader.mjs'
import { control, compareRuns, packet } from './order.mjs'

// stdout is always the requested packet or report. The native verification
// transcript goes to stderr. Never invoke a model or run a supplied command.
async function readRun(file) {
  const info = await stat(file)
  if (!info.isFile() || info.size > 65536) throw new Error('Use a regular JSON file of at most 64 KiB')
  try {
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Cannot read a UTF-8 JSON response')
  }
}

async function main(args) {
  const [a, b] = args
  if (args.length !== 2) throw new Error('Use --packet A|B, --demo POLICY, or A.json B.json')
  const data = await loadCases()
  if (a === '--packet') {
    process.stdout.write(packet(data, b))
    return
  }
  const inputs = a === '--demo'
    ? [control(data, b, 'A'), control(data, b, 'B')]
    : [await readRun(a), await readRun(b)]
  const report = compareRuns(data, ...inputs)
  const check = spawnSync(process.execPath, [fileURLToPath(new URL('./verify.mjs', import.meta.url))],
    { windowsHide: true, stdio: ['ignore', 2, 2] })
  if (check.error || check.status !== 0) throw new Error('Archive verification failed. No report issued.')
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  if (a !== '--demo' && report.bothPass !== report.total) process.exitCode = 1
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
