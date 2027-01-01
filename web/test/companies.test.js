// The code we publish for companies has to work against the real contract.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Wallet, ZeroHash, parseEther } from 'ethers'
import { Client } from '../src/chain/client.js'
import { sandboxProvider } from '../src/chain/network.js'
import { runExample } from '../src/companyRun.js'
import { sendHandover, signScan } from '../src/examples/scanner.js'

test('the published scanner example records a pickup, and a wrong key is refused', async () => {
  const { provider, sandbox } = await sandboxProvider()
  const operator = Wallet.createRandom()
  await sandbox.setBalance(operator.address, parseEther('100'))
  const { address } = await Client.deploy(operator.connect(provider))
  const client = new Client({ provider, sandbox, address, operatorKey: operator.privateKey })
  const result = await runExample(client)
  const order = await client.loadCase(result.orderId)
  assert.equal(order.history.filter((e) => e.name === 'HandedOver').length, 3)
  assert.equal(order.history.filter((e) => e.name === 'HandedOver')[1].hash, result.tx)
  assert.deepEqual([result.warehouse.handled, result.warehouse.losses, result.courier.handled], [1, 0, 1])

  await client.prepareCast()
  const { orderId } = await client.openOrder('wrong key')
  const scan = { orderId, leg: 0, condition: 0, sealIntact: true, opened: false, weightGrams: 820, evidence: ZeroHash }
  const [giver, tag] = await Promise.all([client.roles[0], client.makeChip('wrong key')].map((k) => signScan(k, address, scan)))
  const receiver = await signScan(Wallet.createRandom().connect(provider), address, scan)
  await assert.rejects(sendHandover(client.signers.get(client.operator.address), address, scan, { giver, receiver, tag }))
})
