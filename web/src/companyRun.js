// Runs the published example, unchanged, against the real contract on the practice chain.
import { ZeroHash } from 'ethers'
import { NORMAL_WEIGHT, PARTY } from './domain.js'
import { sendHandover, signScan, trackRecord } from './examples/scanner.js'

/** Two companies hand over a parcel with their own software. Returns what each step produced. */
export async function runExample(client) {
  const label = `company:${Date.now()}`
  await client.prepareCast()
  const { orderId } = await client.openOrder(label)
  const chip = client.makeChip(label)
  const scan = { condition: 0, sealIntact: true, opened: true, weightGrams: NORMAL_WEIGHT, evidence: ZeroHash }
  await client.handover({ orderId, leg: 0, scan, chip })

  const warehouse = client.roles[PARTY.Warehouse], courier = client.roles[PARTY.Courier]
  const pickup = { orderId, leg: 1, ...scan }
  const [giver, receiver, tag] = await Promise.all([warehouse, courier, chip].map((key) => signScan(key, client.address, pickup)))
  // The sender is an account that is not part of the order.
  const receipt = await sendHandover(client.signers.get(client.operator.address), client.address, pickup, { giver, receiver, tag })

  // The buyer takes it and keeps it, so that the parcel counts in both records.
  await client.handover({ orderId, leg: 2, scan, chip })
  await client.close(await client.loadCase(orderId), PARTY.Buyer)
  return {
    orderId, giver, receiver, tx: receipt.hash, gas: Number(receipt.gasUsed),
    warehouse: { address: warehouse.address, ...await trackRecord(client.provider, client.address, warehouse.address) },
    courier: { address: courier.address, ...await trackRecord(client.provider, client.address, courier.address) },
  }
}
