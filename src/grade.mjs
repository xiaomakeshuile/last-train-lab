import { readFile } from 'node:fs/promises'
import { evidence, runLab } from './evidence.mjs'
import { loadCases, grade } from './grader.mjs'

if (process.argv.length !== 3) throw new Error('Use node src/grade.mjs answers.json')
const rows = JSON.parse(await readFile(process.argv[2], 'utf8'))
await runLab(evidence)
const scores = grade(await loadCases(), rows)
console.table(scores)
const good = scores.filter(row => row.result === 'pass').length
console.log(`${good}/${scores.length} correct with an applicable receipt`)
if (good !== scores.length) process.exitCode = 1
