import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { buildBox } from '@knolo/box'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const versions = ['posted', 'revised']
export const queries = { en: 'Juniper Beacon', zh: '杜松站 灯塔站' }
export const sha = data => createHash('sha256').update(data).digest('hex')
export const read = file => readFile(file, 'utf8')
export const json = async file => JSON.parse(await read(file))
export const writeJSON = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
export const boardText = async version => {
  assert.ok(versions.includes(version))
  return (await read(join(root, 'boards', version + '.md'))).replaceAll('\r\n', '\n').trimEnd() + '\n'
}
const bin = name => join(root, 'node_modules', '@knolo', name, 'bin', name === 'cli' ? 'knolo.mjs' : 'knolo-mcp.mjs')
const runtime = home => ({
  cwd: home, windowsHide: true,
  env: { SYSTEMROOT: process.env.SYSTEMROOT ?? '', HOME: home, USERPROFILE: home,
    TEMP: home, TMP: home, TMPDIR: home, GROK_HOME: home, TZ: 'UTC', NO_COLOR: '1' }
})

export async function inScratch(fn) {
  const base = resolve(root, '.scratch')
  await mkdir(base, { recursive: true })
  const dir = await mkdtemp(join(base, 'run-'))
  try { return await fn(dir) }
  finally { await rm(dir, { recursive: true, force: true }) }
}

export function cli(dir, args, allowFailure = false) {
  const run = spawnSync(process.execPath, [bin('cli'), ...args],
    { ...runtime(dir), encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 })
  if (run.error) throw run.error
  if (run.status === null || (!allowFailure && run.status !== 0)) {
    throw new Error(`knolo ${args.slice(0, 2).join(' ')} failed\n${run.stderr}\n${run.stdout}`)
  }
  return run
}

// Only the two freshly written public documents are in scope. In particular,
// never inherit box defaults that might point at a user's home directory.
export async function makeImage(dir, version) {
  const input = join(dir, 'cards')
  const output = join(dir, 'box')
  await mkdir(input, { recursive: true })
  await writeFile(join(input, 'board.md'), await boardText(version), { flag: 'wx' })
  await writeFile(join(input, 'reading.md'), await boardTextForGuide(), { flag: 'wx' })
  const { scopes, skipped } = await buildBox({
    output, grokHome: dir, agents: ['box'], agentId: 'station', autoRebuild: false,
    scopes: { files: { roots: [input] }, skills: { roots: [] }, memory: { roots: [] }, transcripts: { roots: [] } }
  })
  assert.deepEqual(Object.keys(scopes), ['files'])
  assert.deepEqual(skipped, [])
  const image = join(output, 'files.v5')
  const policy = join(output, 'policy.json')
  const bytes = await readFile(image)
  const { sha256, stateRoot } = scopes.files
  assert.equal(sha(bytes), sha256)
  return { image, policy, bytes, pin: { sha256, stateRoot } }
}
async function boardTextForGuide() {
  return (await read(join(root, 'boards', 'reading.md'))).replaceAll('\r\n', '\n').trimEnd() + '\n'
}

export function mount(dir, { image, policy, pin }) {
  const config = join(dir, 'mounted.json')
  cli(dir, ['mount', 'add', 'sha256:' + pin.sha256, '--path', image, '--policy', policy,
    '--config', config, '--id', 'lantern', '--agent', 'reader', '--audit-dir', join(dir, 'audit')])
  return config
}

// One server and one request at a time. Ignore notifications, route replies by id.
export async function withServer(dir, config, task) {
  const proc = spawn(process.execPath, [bin('mcp'), '--config', config],
    { ...runtime(dir), stdio: ['pipe', 'pipe', 'pipe'] })
  let tail = ''
  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data', chunk => { tail = (tail + chunk).slice(-2000) })
  const closed = once(proc, 'close')
  const output = createInterface({ input: proc.stdout, crlfDelay: Infinity })
  const lines = output[Symbol.asyncIterator]()
  const watchdog = setTimeout(() => proc.kill(), 40000)
  let seq = 0
  function send(message) {
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
  }
  async function call(method, params = {}) {
    const id = ++seq
    send({ id, method, params })
    for (;;) {
      const next = await lines.next()
      if (next.done) throw new Error('No MCP reply. ' + tail)
      const message = JSON.parse(next.value)
      if (message.id !== id) continue
      if (message.error || message.result?.isError) throw new Error(JSON.stringify(message).slice(0, 1200))
      return message.result
    }
  }
  try {
    const hello = await call('initialize', { protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'last-train-lab', version: '1.0.0' } })
    assert.ok(hello.capabilities.tools)
    send({ method: 'notifications/initialized' })
    const available = (await call('tools/list')).tools.map(t => t.name)
    for (const name of ['knolo_search', 'knolo_get']) assert.ok(available.includes(name))
    return await task(async (name, args) => (await call('tools/call', { name, arguments: args })).structuredContent)
  } finally {
    proc.stdin.end()
    const stop = setTimeout(() => proc.kill(), 1600)
    await closed
    clearTimeout(stop)
    clearTimeout(watchdog)
    output.close()
  }
}

export async function queryBoard(tool, query, pin) {
  const search = await tool('knolo_search', { query, imageIds: ['lantern'] })
  const hit = search.hits[0]
  assert.ok(hit, 'No matching document for ' + query)
  assert.equal(hit.stateRoot, pin.stateRoot)
  assert.equal(hit.imageId, 'lantern')
  const { imageId, objectId, stateRoot } = hit
  const pages = []
  let offset = 0
  // These two cards are short. They have an explicit terminator and their
  // 1600-byte page break falls in ASCII. Refuse partial or lossy retrieval.
  for (let n = 0; n < 8; n++) {
    const part = await tool('knolo_get', { imageId, objectId, stateRoot, start: offset })
    assert.equal(part.stateRoot, stateRoot)
    assert.equal(part.objectId, objectId)
    assert.equal(part.imageId, imageId)
    assert.equal(part.start, offset)
    assert.ok(part.end > offset, 'Evidence reader made no progress')
    assert.equal(Buffer.byteLength(part.content), part.end - offset, 'Lossy UTF-8 page')
    assert.ok(!part.content.includes('\uFFFD'), 'Broken character boundary')
    pages.push(part.content)
    offset = part.end
    if (pages.join('').trimEnd().endsWith('END OF BULLETIN · 公告结束')) break
  }
  const content = pages.join('')
  assert.ok(content.startsWith('source: cards/board.md\n'))
  assert.ok(content.endsWith('END OF BULLETIN · 公告结束'), 'Missing final bulletin')
  const { receiptId } = search.receipts[0]
  assert.match(receiptId, /^qr_[a-z0-9]+$/)
  return { content, pages, receiptId, hit, search }
}
