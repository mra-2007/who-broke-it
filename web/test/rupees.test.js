import test from 'node:test'
import assert from 'node:assert/strict'
import { PRICE_WEI, rupees, wholeRupees } from '../src/domain.js'

test('the shown rupees add up to the shown total', () => {
  // the first real order on Sepolia: 19.99%, 19.99% and 20.02% of 2,000 rupees
  const split = (...bps) => bps.map((b) => (PRICE_WEI * BigInt(b)) / 10000n)
  assert.deepEqual(wholeRupees(split(1999, 1999, 2002)).map(rupees), ['₹400', '₹400', '₹400'])
  for (let a = 0; a <= 6000; a += 7) {
    const sum = wholeRupees(split(a, 1234, 6000 - a)).reduce((x, y) => x + y)
    assert.equal(rupees(sum), rupees(split(a, 1234, 6000 - a).reduce((x, y) => x + y)))
  }
})
