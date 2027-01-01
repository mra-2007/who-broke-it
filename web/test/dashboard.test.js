// The dashboard only shows sums of its sample parcels, so the sums have to agree with each other.
import test from 'node:test'
import assert from 'node:assert/strict'
import { VIEWS, expectedLoss, makeSample, riskOf, summarise, toCsv } from '../src/dashboard.js'

const data = makeSample()
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`)
const sum = (list) => list.reduce((a, b) => a + b, 0)

test('everyone sees the same sample, and every loss is paid in full', () => {
  assert.deepEqual(makeSample(), data)
  for (const p of data.parcels.filter((x) => x.loss)) near(sum(Object.values(p.pays)), p.loss)
  assert.ok(data.parcels.every((p) => !(p.opened && p.cause === 'unknown')))
})

test('the rows, the weeks and the filters add up to the headline numbers', () => {
  const all = summarise(data, 'route')
  near(sum(all.rows.map((r) => r.total)), all.lost)
  near(sum(all.weeks), all.lost)
  for (const view of Object.keys(VIEWS)) {
    const parts = VIEWS[view][1].map((name) => summarise(data, view, name))
    for (const key of ['lost', 'noClue', 'atRisk', 'parcels', 'losses']) near(sum(parts.map((p) => p[key])), all[key])
    assert.equal(sum(parts.map((p) => p.open.length)), all.open.length)
  }
  assert.equal(toCsv(all.open).split('\n').length, all.open.length + 1)
})

test('the risk follows the contract formula', () => {
  assert.equal(riskOf({ blame: 0, handled: 0 }), 0.02)
  assert.equal(riskOf({ blame: 1, handled: 100 }), 0.015)
  assert.equal(riskOf({ blame: 0, handled: 9900 }), 0.005)
})

test('the estimate is the price times the risk of each firm', () => {
  const clean = { blame: 0, handled: 0 }
  near(expectedLoss({ a: clean, b: clean }, 1000, ['a', 'b']).total, 40)
})
