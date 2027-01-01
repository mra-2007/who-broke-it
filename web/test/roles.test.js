import test from 'node:test'
import assert from 'node:assert/strict'
import { Wallet, ZeroHash, parseEther } from 'ethers'
import { Client } from '../src/chain/client.js'
import { sandboxProvider } from '../src/chain/network.js'
import { NORMAL_WEIGHT, PARTY as P, S } from '../src/domain.js'
import { JURY, acceptAll, acceptAndKeep, acceptOffer, createOffers, makeOffer, nextTask } from '../src/offers.js'
import { shareAfter } from '../src/risk.js'
import { TRICKS, playFair, setTheScene, tryTrick } from '../src/cheat.js'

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
const memory = (m = {}) => ({ get: (k) => m[k], set: (k, v) => { m[k] = JSON.parse(JSON.stringify(v)) } })

test('each side signs on its own page, and a different scan needs a new signature', async () => {
  const c = await start()
  const offers = createOffers(memory())
  const chip = c.makeChip('x')
  const { orderId } = await c.list('x')
  const look = async () => {
    const order = (await c.listOrders()).find((o) => o.id === orderId)
    return { order, task: nextTask(order, offers.get(order), await c.now()) }
  }
  assert.equal((await look()).task.kind, 'buy')
  await c.buy(orderId)
  assert.deepEqual([(await look()).task.who, (await look()).task.kind], [P.Seller, 'offer'])

  offers.put(orderId, await makeOffer(c, { orderId, leg: 0, scan: BOX, party: P.Seller }))
  let now = await look()
  assert.deepEqual([now.task.who, now.task.kind], [P.Warehouse, 'answer'])
  // The warehouse sees damage instead. The seller's signature does not cover that.
  const worse = { ...offers.get(now.order), scan: { ...BOX, condition: 2 } }
  await assert.rejects(acceptOffer(c, { orderId, offer: worse, party: P.Warehouse, chip }))
  offers.put(orderId, await makeOffer(c, { orderId, leg: 0, scan: worse.scan, party: P.Warehouse }))
  now = await look()
  assert.equal(now.task.who, P.Seller)
  await acceptOffer(c, { orderId, offer: offers.get(now.order), party: P.Seller, chip })
  now = await look()
  assert.deepEqual([now.order.condition, now.task.who, now.task.kind], [2, P.Warehouse, 'offer'])
})

test('a report moves the order to the jury page', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('y')
  await c.handover({ orderId, leg: 0, scan: BOX, chip: c.makeChip('y') })
  await c.dispute({ orderId, by: P.Warehouse, evidence: ZeroHash })
  const [order] = await c.listOrders()
  assert.equal(order.status, S.Disputed)
  assert.equal(nextTask(order, null, await c.now()).who, JURY)
})

test('the contract refuses every trick and nothing changes', async () => {
  const c = await start()
  const scene = await setTheScene(c)
  for (const trick of TRICKS) {
    const { refused, rule, sent, unchanged } = await tryTrick(c, scene, trick)
    assert.ok(refused, trick.id)
    assert.ok(rule && sent.method && sent.from, trick.id)
    assert.ok(unchanged, trick.id)
    console.log(trick.id, rule, refused)
  }
  // Not because it refuses everything.
  assert.ok((await playFair(c)).accepted)
})

test('preparing the accounts can be repeated after it stops halfway', async () => {
  const { provider, sandbox } = await sandboxProvider()
  const operator = Wallet.createRandom()
  await sandbox.setBalance(operator.address, parseEther('0.05'))
  const { address } = await Client.deploy(operator.connect(provider))
  const c = new Client({ provider, sandbox, address, operatorKey: operator.privateKey })
  await c.prepareCast()
  assert.equal(Number(await c.reader.jurorCount()), 0) // jurors wait for the first dispute
  const send = c.send.bind(c)
  c.send = (w, method, ...rest) => (method === 'joinJury' ? Promise.reject(new Error('stopped')) : send(w, method, ...rest))
  await assert.rejects(c.prepareJury(), /stopped/)
  const before = await provider.getBalance(address)
  c.send = send
  await c.prepareJury()
  assert.equal(await provider.getBalance(address), before) // no deposit was paid twice
  assert.equal(Number(await c.reader.jurorCount()), 5)
  await sandbox.setBalance(operator.address, 0n)
  await sandbox.setBalance(c.roles[P.Seller].address, 0n)
  await assert.rejects(c.prepareCast(), /more test ETH/)
})

test('a van full of parcels is signed in one transaction, and a bad one does not stop the rest', async () => {
  const c = await start()
  const items = []
  for (const n of [0, 1, 2, 3]) {
    await c.prepareCast()
    const { orderId } = await c.openOrder(`v${n}`)
    const offer = await makeOffer(c, { orderId, leg: 0, scan: BOX, party: P.Seller })
    items.push({ orderId, offer, party: P.Warehouse, chip: c.makeChip(n === 2 ? 'copied' : `v${n}`) })
  }
  const { recorded, gasUsed } = await acceptAll(c, items)
  assert.deepEqual(recorded, [items[0], items[1], items[3]].map((i) => i.orderId))
  console.log('gas per parcel in the van', Number(gasUsed) / 4)
  const { history } = await c.loadCase(items[0].orderId)
  assert.equal((await c.orderCost(history)).transactions, 3)
})

test('the buyer keeps the item in one step, and an old signature closes nothing', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('k')
  const chip = c.makeChip('k')
  for (const leg of [0, 1]) await c.handover({ orderId, leg, scan: BOX, chip })
  const scan = { ...BOX, opened: true }
  const early = await c.signClose({ orderId, nextLeg: 2, round: 0, condition: 0 }, P.Buyer)
  await assert.rejects(c.send(c.roles[P.Seller], 'settleWithSig', [orderId, early]))
  const offer = await makeOffer(c, { orderId, leg: 2, scan, party: P.Courier })
  const { events } = await acceptAndKeep(c, { orderId, offer, party: P.Buyer, chip }, 0)
  assert.ok(events.some((e) => e.name === 'HandedOver'))
  assert.equal((await c.loadCase(orderId)).status, S.Settled)
})

test('the risk shown before signing is the share the contract takes', async () => {
  const c = await start()
  const { orderId } = await c.openOrder('r')
  const chip = c.makeChip('r')
  const look = () => c.loadCase(orderId)
  await c.handover({ orderId, leg: 0, scan: BOX, chip })
  const shown = shareAfter(await look(), BOX, P.Courier)
  await c.handover({ orderId, leg: 1, scan: BOX, chip })
  assert.ok(Math.abs(shown - Number((await c.reader.unknownShares(orderId))[P.Courier]) / 1e4) < 2e-4, String(shown))
  assert.equal(shareAfter(await look(), { ...BOX, opened: true }, P.Courier), 0)
  // A broken seal or a changed weight points to the giver, so the receiver owes nothing for it.
  for (const clue of [{ sealIntact: false }, { weightGrams: 400 }]) assert.equal(shareAfter(await look(), { ...BOX, ...clue }, P.Buyer), 0)
  await c.handover({ orderId, leg: 2, scan: { ...BOX, sealIntact: false }, chip })
  assert.deepEqual((await c.reader.unknownShares(orderId)).map(Number), [0, 0, 10000, 0])
  assert.equal(shareAfter(await look(), BOX, P.Courier), 1)
})
