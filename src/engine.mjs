// All civil times here use the same fixed zone. UTC is just a coordinate
// system for calendar arithmetic. Never parse a host-local date or use now().
const DAY = 1440
const DAY_MS = DAY * 60_000
const schema = ['Edition', 'Issued', 'From', 'Through', 'Walk', 'StepFree', 'Withdraw']
const allowed = (value, list, label) => {
  if (!list.includes(value)) throw new Error(`Unknown ${label}: ${value}`)
  return value
}
function dayMinutes(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Bad service day')
  const d = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== date) {
    throw new Error('Invalid calendar date')
  }
  return Math.floor(d.valueOf() / DAY_MS) * DAY
}
export function serviceMinute(date, clock) {
  if (!/^(?:[0-3]\d|4[0-7]):[0-5]\d$/.test(clock)) throw new Error('Bad service clock')
  return dayMinutes(date) + Number(clock.slice(0, 2)) * 60 + Number(clock.slice(-2))
}
export function civilMinute(value) {
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error('Use a local civil time YYYY-MM-DDTHH:mm')
  }
  return serviceMinute(value.slice(0, 10), value.slice(-5))
}
export function civilText(minute) {
  if (!Number.isSafeInteger(minute)) throw new Error('Expected whole minutes')
  return new Date(minute * 60_000).toISOString().slice(0, 16)
}
function walkMinutes(raw) {
  if (!/^(?:[1-9]|[1-5]\d|60)$/.test(raw)) throw new Error('Bad walking time')
  return Number(raw)
}
const header = '| Trip | Service day | Clock | Origin | End | Access | Run |'
const divider = '| --- | --- | --- | --- | --- | --- | --- |'
export function parseBoard(text) {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  if (lines.join('\n').trimEnd().split('\n').at(-1) !== 'END OF BULLETIN · 公告结束') {
    throw new Error('Incomplete bulletin')
  }
  const fields = Object.create(null)
  for (const line of lines) {
    const item = /^([A-Za-z]+) = (\S+)$/.exec(line)
    if (!item) continue
    const [, name, value] = item
    if (!schema.includes(name) || name in fields) throw new Error('Unexpected field ' + name)
    fields[name] = value
  }
  for (const key of schema) if (!(key in fields)) throw new Error('Missing ' + key)
  const edition = allowed(fields.Edition, ['posted', 'revised'], 'edition')
  const issued = civilMinute(fields.Issued)
  const from = civilMinute(fields.From)
  const through = civilMinute(fields.Through)
  const walk = walkMinutes(fields.Walk)
  const stepFree = walkMinutes(fields.StepFree)
  if (through < from || through - from > DAY || stepFree < walk) throw new Error('Invalid window or walking times')
  const start = lines.indexOf(header)
  if (start < 0 || lines[start + 1] !== divider) throw new Error('Missing timetable header')
  const trips = []
  const ids = new Set()
  let cursor = start + 2
  for (; cursor < lines.length && lines[cursor].trim() !== ''; cursor++) {
    const line = lines[cursor]
    if (!line.startsWith('|') || !line.endsWith('|')) throw new Error('Malformed trip row')
    const cells = line.slice(1, -1).split('|').map(x => x.trim())
    if (cells.length !== 7) throw new Error('Wrong column count')
    const [id, day, clock, origin, end, access, run] = cells
    if (!/^[A-Z][0-9]{1,3}$/.test(id) || ids.has(id)) throw new Error('Invalid or duplicate trip ' + id)
    ids.add(id)
    allowed(origin + '-' + end, ['JUN-BCN', 'BCN-JUN'], 'direction')
    allowed(access, ['steps', 'level'], 'access')
    allowed(run, ['runs', 'extra', 'holiday-off', 'cancelled'], 'service')
    trips.push({ id, day, clock, origin, end, access, run, minute: serviceMinute(day, clock) })
  }
  if (!trips.length || lines.slice(cursor).some(x => x.trim().startsWith('|'))) {
    throw new Error('Empty or split timetable')
  }
  if (fields.Withdraw !== 'none') {
    const withdrawn = trips.find(t => t.id === fields.Withdraw)
    if (!withdrawn || !['runs', 'extra'].includes(withdrawn.run)) throw new Error('Unknown or inactive withdrawal')
    withdrawn.run = 'cancelled'
  }
  return { edition, issued, from, through, walk, stepFree, trips }
}

// The catalog is an explicit input and may be newer than the receipt.
export function activeBoard(boards, asOf) {
  const cutoff = civilMinute(asOf)
  const unique = new Set(boards.map(b => b.issued))
  if (boards.length !== unique.size) throw new Error('Conflicting issue times')
  const current = boards.filter(b => b.issued <= cutoff).sort((a, b) => b.issued - a.issued)[0]
  if (!current) throw new Error('No edition available at this time')
  return current
}

export function route(board, { arrival, by, profile }) {
  allowed(profile, ['walk', 'stepFree'], 'transfer profile')
  const arrive = civilMinute(arrival)
  const end = civilMinute(by)
  if (arrive < board.from || end > board.through || end < arrive) throw new Error('Outside covered interval')
  const ready = arrive + board[profile]
  const rows = board.trips.map(t => {
    const reasons = []
    if (t.origin !== 'JUN' || t.end !== 'BCN') reasons.push('reverse')
    if (!['runs', 'extra'].includes(t.run)) reasons.push(t.run)
    if (profile === 'stepFree' && t.access !== 'level') reasons.push('steps')
    if (t.minute < ready) reasons.push('early')
    if (t.minute > end) reasons.push('late')
    return { ...t, reasons, slack: t.minute - ready }
  }).sort((a, b) => a.minute - b.minute || (a.id < b.id ? -1 : 1))
  const choices = rows.filter(t => t.reasons.length === 0)
  const latest = choices.find(t => t.minute === choices.at(-1)?.minute)
  const answer = {
    edition: board.edition, issued: civilText(board.issued), arrival, by, profile,
    ready: civilText(ready), kind: latest ? 'depart' : 'none-in-window',
    trip: latest?.id ?? null, serviceDay: latest?.day ?? null,
    departure: latest ? civilText(latest.minute) : null
  }
  return { answer, rows }
}

// This only checks a structured claim against this small timetable model.
// The actual Knolo receipt is verified separately by the official CLI.
export function checkClaim(boards, asOf, request, evidenceBoard, claim) {
  const active = activeBoard(boards, asOf)
  if (active.edition !== evidenceBoard.edition || active.issued !== evidenceBoard.issued) {
    return { ok: false, reason: 'inapplicable-edition' }
  }
  const canonical = route(active, request).answer
  const different = Object.keys(canonical).filter(k => !Object.hasOwn(claim, k) || claim[k] !== canonical[k])
  if (Object.keys(claim).length !== Object.keys(canonical).length) different.push('shape')
  if (different.length) return { ok: false, reason: 'answer-mismatch', different }
  return { ok: true, reason: 'matches-fixture' }
}

export const request = {
  arrival: '2030-01-01T00:02', by: '2030-01-01T00:30', profile: 'walk'
}
export const before = '2029-12-31T23:49'
export const after = '2029-12-31T23:50'
