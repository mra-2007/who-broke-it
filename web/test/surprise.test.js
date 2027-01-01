// Surprise checks: fair, repeatable, and impossible to wait out.
import test from 'node:test'
import assert from 'node:assert/strict'
import { keccak256, toBeHex } from 'ethers'
import { firstPick, surpriseChecks } from '../src/surprise.js'

const address = '0x055E88A66166E5bC40511d442F237a0F7AB8061a'
const chain = (latest = 0) => ({ getBlock: async (n) => ({ hash: keccak256(toBeHex(n + 1, 32)) }), getBlockNumber: async () => latest })
const ask = (orderId, from, to) => firstPick(chain(), { address, orderId, from, to, every: 10 })

test('one draw picks about one parcel in five, and always the same ones', async () => {
  let hits = 0
  for (let id = 1; id <= 2000; id++) hits += (await ask(id, 101, 113)) !== null
  assert.ok(hits > 330 && hits < 470, String(hits))
  assert.equal(await ask(7, 101, 400), await ask(7, 101, 400))
})

test('a newest block does not count yet, and waiting never removes a pick', async () => {
  for (let id = 1; id < 200; id++) {
    assert.equal(await ask(id, 101, 112), null)
    const first = await ask(id, 101, 113)
    if (first !== null) assert.equal(await ask(id, 101, 900), first)
  }
})

test('a skipped check stays due until somebody opens the box', async () => {
  let id = 1
  while ((await firstPick(chain(), { address, orderId: id, from: 7100, to: 7300, every: 7200 })) === null) id++
  const hand = (block, opened) => ({ name: 'HandedOver', block, args: { scan: { opened } } })
  const client = { provider: chain(7350), address }
  // on a public chain a draw comes every 7200 blocks, so this history has one draw
  const order = (...h) => ({ id, history: [{ name: 'OrderPaid', block: 7100 }, ...h] })
  const skipped = await surpriseChecks(client, order(hand(7150, false), hand(7300, false)))
  assert.deepEqual(skipped, { done: [null, { block: 7200, opened: false }], due: 7200 })
  const checked = await surpriseChecks(client, order(hand(7300, true)))
  assert.deepEqual(checked, { done: [{ block: 7200, opened: true }], due: null })
  assert.deepEqual(await surpriseChecks(client, { id, history: [] }), { done: [], due: null })
})
