import { join } from 'node:path'
import { inScratch } from './knolo.mjs'
import { runLab, evidence } from './evidence.mjs'

if (process.argv.length === 2) {
  await inScratch(dir => runLab(join(dir, 'evidence'), { create: true }))
  console.log('Fresh demo complete. The checked-in evidence was left intact.')
} else if (process.argv.length === 3 && process.argv[2] === '--save') {
  await runLab(evidence, { create: true })
} else {
  throw new Error('Use node src/build.mjs [--save]')
}
