import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  root, versions, queries, boardText, inScratch, makeImage, mount,
  withServer, queryBoard, cli, json, sha, writeJSON
} from './knolo.mjs'
import { after, before, request, checkClaim, parseBoard, route } from './engine.mjs'

export const evidence = join(root, 'evidence')
const receiptPath = (folder, lang) => join(folder, lang + '.receipt.json')

function replay(dir, file, image, pin) {
  const run = verb => JSON.parse(cli(dir, ['receipt', verb, file, '--pack', image]).stdout)
  const verify = run('verify')
  assert.equal(verify.ok, true)
  assert.equal(verify.integrity, 'record-and-replay')
  assert.equal(verify.decision, 'allow')
  assert.equal(verify.redactedCaller, true)
  assert.equal(verify.byteSha256, pin.sha256)
  assert.equal(verify.stateRoot, pin.stateRoot)
  const cite = run('cite')
  assert.equal(cite.version, 'knolo-verified-answer-v1')
  assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot })
  return { verify, cite }
}

async function inspectReceipt(dir, folder, lang, hit, query, mounted) {
  const file = receiptPath(folder, lang)
  const { verify, cite } = replay(dir, file, mounted.image, mounted.pin)
  const { receipt, redacted } = await json(file)
  assert.equal(cite.bundleSha256, 'sha256-' + sha(await readFile(file)))
  assert.deepEqual(redacted, { caller: true })
  assert.ok(!Object.hasOwn(receipt, 'caller'))
  assert.equal(verify.receiptId, receipt.receiptId)
  assert.equal(receipt.query, query)
  assert.equal(receipt.imageId, hit.imageId)
  // Bind a verified search to this particular table. A valid receipt for
  // the reading guide, or a different search, is insufficient evidence.
  assert.equal(receipt.queryResult.hits[0].objectId, hit.objectId)
  assert.equal(receipt.queryResult.planRoot, hit.planRoot)
  assert.equal(receipt.queryResult.resultRoot, hit.resultRoot)
  return { verify, cite }
}

async function persistOrCompare(create, file, value) {
  if (create) await writeJSON(file, value)
  else assert.deepEqual(await json(file), value, 'Evidence differs from recomputation: ' + file)
}

async function examine(version, dest, create) {
  return inScratch(async dir => {
    const folder = join(dest, version)
    const image = join(folder, 'lantern.v5')
    const policy = join(folder, 'policy.json')
    const fresh = await makeImage(dir, version)
    const pin = fresh.pin
    if (create) {
      await mkdir(folder)
      await copyFile(fresh.image, image)
      await copyFile(fresh.policy, policy)
    }
    assert.deepEqual(await readFile(image), fresh.bytes, 'Stored image differs from a fresh Box build')
    assert.deepEqual(await json(policy), await json(fresh.policy))
    await persistOrCompare(create, join(folder, 'pin.json'), pin)
    const mounted = { image, policy, pin }
    const config = mount(dir, mounted)
    const source = (await boardText(version)).trimEnd()
    const findings = await withServer(dir, config, async tool => {
      const entries = []
      for (const [lang, query] of Object.entries(queries)) {
        const result = await queryBoard(tool, query, pin)
        const { content, pages, hit, receiptId } = result
        assert.equal(content.slice(content.indexOf('\n\n') + 2), source)
        assert.equal(pages.length, 2, 'This example exercises two real pages')
        assert.throws(() => parseBoard(pages[0]), /Incomplete bulletin/)
        const board = parseBoard(content)
        assert.equal(board.edition, version)
        entries.push({ lang, query, hit, receiptId, board, sizes: pages.map(s => Buffer.byteLength(s)) })
      }
      return entries
    })
    const [en, zh] = findings
    assert.equal(en.hit.objectId, zh.hit.objectId)
    assert.deepEqual(en.board, zh.board)
    for (const { lang, query, hit, receiptId } of findings) {
      if (create) {
        cli(dir, ['receipt', 'export', receiptId, '--config', config,
          '--out', receiptPath(folder, lang), '--redact'])
      }
      const { verify, cite } = await inspectReceipt(dir, folder, lang, hit, query, mounted)
      await persistOrCompare(create, join(folder, lang + '.verify.json'), verify)
      await persistOrCompare(create, join(folder, lang + '.cite.json'), cite)
    }
    const { answer } = route(en.board, request)
    const result = { objectId: en.hit.objectId, pageBytes: en.sizes, answer }
    await persistOrCompare(create, join(folder, 'decision.json'), result)
    console.log(`${version}  EN + 中文  ${en.sizes.join(' + ')} bytes  ${answer.trip}  ${answer.departure}  verify + cite OK`)
    return { board: en.board, answer, pin }
  })
}

export function compareAdvice(old, current) {
  const catalog = [old.board, current.board]
  const check = (date, evidence, claim) => checkClaim(catalog, date, request, evidence, claim)
  const earlier = check(before, old.board, old.answer)
  const stale = check(after, old.board, old.answer)
  const future = check(before, current.board, current.answer)
  const mistaken = check(after, current.board, { ...current.answer, trip: 'Q9', departure: old.answer.departure })
  const correct = check(after, current.board, current.answer)
  assert.equal(old.answer.trip, 'Q9')
  assert.equal(current.answer.trip, 'Q7')
  assert.equal(current.answer.ready, current.answer.departure)
  assert.deepEqual([earlier.ok, stale.ok, future.ok, mistaken.ok, correct.ok], [true, false, false, false, true])
  assert.equal(mistaken.reason, 'answer-mismatch')
  assert.equal(stale.reason, 'inapplicable-edition')
  return { earlier, stale, future, mistaken, correct }
}

export async function runLab(dest, { create = false } = {}) {
  dest = resolve(dest)
  if (create) await mkdir(dest) // never replace a submitted receipt
  const old = await examine(versions[0], dest, create)
  const current = await examine(versions[1], dest, create)
  assert.notEqual(old.pin.stateRoot, current.pin.stateRoot)
  const controls = compareAdvice(old, current)
  await persistOrCompare(create, join(dest, 'controls.json'), controls)
  // Both authentic receipts replay against their own images. Swapping an
  // image is a different failure from relying on an out-of-date answer.
  await inScratch(async dir => {
    const file = receiptPath(join(dest, 'posted'), 'en')
    const other = join(dest, 'revised', 'lantern.v5')
    for (const verb of ['verify', 'cite']) {
      const fail = cli(dir, ['receipt', verb, file, '--pack', other], true)
      assert.notEqual(fail.status, 0)
      if (verb === 'cite') assert.equal(fail.stdout.trim(), '')
      assert.match(fail.stderr + fail.stdout, /pin|image|mismatch|digest|sha256/i)
    }
  })
  console.log('Controls OK · wrong image, partial read, stale edition, future edition and incorrect answer rejected')
  return controls
}
