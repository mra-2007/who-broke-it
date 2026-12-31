import test from 'node:test'
import assert from 'node:assert/strict'

const memory = new Map()
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
const { saveEvidence, readEvidence } = await import('../src/chain/evidence.js')
const { buildCaseFile, openCaseFile } = await import('../src/caseFile.js')

test('a case file moves to another device, and anything altered is left out', () => {
  const first = saveEvidence({ note: 'sealed', photo: 'data:image/jpeg;base64,AA' })
  const claim = saveEvidence({ note: 'cracked', check: { before: first, report: { finding: 'changed' } } })
  const order = {
    id: 1,
    history: [
      { name: 'HandedOver', args: { scan: { evidence: first } } },
      { name: 'DisputeOpened', args: { evidence: claim } },
    ],
  }
  const file = buildCaseFile(order)
  assert.equal(file.items.length, 2)

  memory.clear() // the juror's device
  file.items[0].note = 'already broken'
  const result = openCaseFile(JSON.stringify(file), order)
  assert.deepEqual([result.good.length, result.rejected], [1, 1])
  assert.equal(readEvidence(first), null)
  assert.equal(readEvidence(claim).matches, true)
  assert.throws(() => openCaseFile('{"a":1}', order), /not a case file/)
})
