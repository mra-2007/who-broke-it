// Runs the app's own client against the in-page chain, so contract, signatures and client are
// tested together.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Wallet, parseEther, ZeroHash } from 'ethers'
import { Client, explainError } from '../src/chain/client.js'
import { sandboxProvider } from '../src/chain/network.js'
import { NORMAL_WEIGHT, PARTY, PRICE_WEI, S } from '../src/domain.js'

const BOX = { condition: 0, sealIntact: true, opened: false, weightGrams: NORMAL_WEIGHT, evidence: ZeroHash }

async function start() {
  const { provider, sandbox } = await sandboxProvider()
  const operator = Wallet.createRandom()
  await sandbox.setBalance(operator.address, parseEther('10'))
  const { address } = await Client.deploy(operator.connect(provider))
  const client = new Client({ provider, sandbox, address, operatorKey: operator.privateKey })
  await client.prepareCast()
  return client
}

async function walk(client, orderId, chip, conditions, from = 0) {
  for (const [i, condition] of conditions.entries()) {
    await client.handover({ orderId, leg: from + i, scan: { ...BOX, condition }, chip })
  }
}

test('a return damaged at the warehouse is paid for by the warehouse', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('a')
  await walk(c, orderId, c.makeChip('a'), [0, 0, 0, 0, 0, 2])
  await c.settle(orderId, PARTY.Seller)
  const o = await c.loadCase(orderId)
  assert.equal(o.status, S.Settled)
  assert.deepEqual(o.liabilityBps, [0, 6000, 0, 0])
  assert.equal(o.history.filter((e) => e.name === 'HandedOver').length, 6)
  assert.equal(await c.reader.available(c.roles[PARTY.Buyer].address), PRICE_WEI)
})

test('hidden damage goes to a jury of three', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('b')
  await walk(c, orderId, c.makeChip('b'), [0, 0, 0])
  await c.dispute({ orderId, by: PARTY.Buyer, evidence: ZeroHash })
  await c.drawJury(orderId)
  let o = await c.loadCase(orderId)
  assert.equal(o.dispute.jurors.length, 3)
  await c.resolve({
    orderId,
    round: o.dispute.round,
    verdict: { liable: PARTY.Courier, condition: 2, completeHandover: false, reason: ZeroHash },
    jurorAddresses: o.dispute.jurors.slice(0, 2),
  })
  o = await c.loadCase(orderId)
  assert.equal(o.status, S.Delivered)
  assert.deepEqual(o.liabilityBps, [0, 0, 6000, 0])
})

test('a lighter return points to the buyer', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('w')
  const chip = c.makeChip('w')
  await walk(c, orderId, chip, [0, 0, 0])
  await c.handover({ orderId, leg: 3, scan: { ...BOX, weightGrams: 400 }, chip })
  const o = await c.loadCase(orderId)
  assert.equal(o.clue, PARTY.Buyer)
  assert.equal(o.unknownShares[PARTY.Buyer], 10000)
})

test('a copied tag is refused with a readable reason, and the app can carry on', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('c')
  await assert.rejects(walk(c, orderId, c.makeChip('copy'), [0]), (e) => /chip/.test(explainError(e)))
  await walk(c, orderId, c.makeChip('c'), [0])
})

test('time can be skipped, and whoever holds a vanished parcel pays', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('d')
  await walk(c, orderId, c.makeChip('d'), [0, 0])
  await c.sandbox.skipTime(3 * 24 * 3600)
  await c.settle(orderId, PARTY.Buyer)
  assert.deepEqual((await c.loadCase(orderId)).liabilityBps, [0, 0, 10000, 0])
  await c.prepareCast() // tops the cast up again for the next story
  await c.openOrder('e')
})
