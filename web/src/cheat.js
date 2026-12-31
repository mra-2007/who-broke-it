// Six ways to cheat, each sent to the real contract on a private practice chain.
import { ZeroHash, id as hashText } from 'ethers'
import { CONDITION, NORMAL_WEIGHT, PARTY, VERDICT_TYPES } from './domain.js'
import { explainError, revertName } from './chain/client.js'

const BOX = { condition: CONDITION.Perfect, sealIntact: true, opened: false, weightGrams: NORMAL_WEIGHT, evidence: ZeroHash }

/** `edit` is what the same trick does to one row of a company's own database. */
export const TRICKS = [
  {
    id: 'forge',
    title: 'Forge a signature',
    as: 'The warehouse crushed a parcel and signs for the courier too, to pass on the blame.',
    edit: { row: 'signed', to: 'Courier, 14:02' },
    run: async (c, { parcel }) => {
      const scan = { ...BOX, condition: CONDITION.Damaged }
      const sigs = await c.signHandover({ orderId: parcel, leg: 1, scan, chip: c.makeChip('cheat:a') })
      const forged = await c.signScan({ orderId: parcel, leg: 1, scan }, c.roles[PARTY.Warehouse])
      return c.send(c.roles[PARTY.Warehouse], 'handover', [parcel, scan, { ...sigs, receiver: forged }])
    },
  },
  {
    id: 'edit',
    title: 'Change a signed record',
    as: 'Everyone signed “Perfect”. The warehouse changes it to “Damaged” before it is recorded.',
    edit: { row: 'condition', to: 'Damaged' },
    run: async (c, { parcel }) => {
      const sigs = await c.signHandover({ orderId: parcel, leg: 1, scan: BOX, chip: c.makeChip('cheat:a') })
      return c.send(c.roles[PARTY.Warehouse], 'handover', [parcel, { ...BOX, condition: CONDITION.Damaged }, sigs])
    },
  },
  {
    id: 'close',
    title: 'Close the case early',
    as: 'The company that runs the app closes the order before anyone can complain.',
    edit: { row: 'status', to: 'Closed' },
    run: (c, { parcel }) => c.send(c.operator, 'settle', [parcel]),
  },
  {
    id: 'bond',
    title: 'Take the deposit back',
    as: 'The warehouse knows it will lose, and pulls out its deposit first.',
    edit: { row: 'bond', to: '₹0' },
    run: async (c) => {
      const { address } = c.roles[PARTY.Warehouse]
      const all = (await c.reader.available(address)) + (await c.reader.locked(address))
      return c.send(c.roles[PARTY.Warehouse], 'withdraw', [all])
    },
  },
  {
    id: 'pool',
    title: 'Empty the vault',
    as: 'The people who built the app withdraw everybody\'s money.',
    edit: { row: 'escrow', to: '₹0' },
    run: async (c) => c.send(c.operator, 'withdraw', [await c.provider.getBalance(c.address)]),
  },
  {
    id: 'juror',
    title: 'Fix the verdict',
    as: 'One bribed juror tries to decide a dispute alone.',
    edit: { row: 'verdict', to: 'Buyer did it' },
    run: async (c, { disputed }) => {
      const { dispute } = await c.loadCase(disputed)
      const juror = c.jurors.find((j) => j.address === dispute.jurors[0])
      const verdict = { liable: PARTY.Buyer, condition: CONDITION.Damaged, completeHandover: false, reason: hashText('bribed') }
      const sig = await juror.signTypedData(c.domain(), VERDICT_TYPES, { orderId: disputed, round: dispute.round, ...verdict })
      return c.send(juror, 'resolveDispute', [disputed, verdict, [juror.address], [sig]])
    },
  },
]

/** One parcel on its way, and one in front of a jury. */
export async function setTheScene(client) {
  const disputed = (await client.openOrder('cheat:b')).orderId
  for (let leg = 0; leg < 3; leg++) await client.handover({ orderId: disputed, leg, scan: BOX, chip: client.makeChip('cheat:b') })
  await client.dispute({ orderId: disputed, by: PARTY.Buyer, evidence: ZeroHash })
  await client.drawJury(disputed)
  await client.prepareCast()
  const parcel = (await client.openOrder('cheat:a')).orderId
  await client.handover({ orderId: parcel, leg: 0, scan: BOX, chip: client.makeChip('cheat:a') })
  return { parcel, disputed }
}

/** Everything a trick could change, as text, so that before and after can be compared. */
async function record(client, scene) {
  const parts = await Promise.all([
    ...Object.values(scene).map((n) => client.loadCase(n)),
    client.provider.getBalance(client.address),
    ...client.roles.map((w) => client.loadAccount(w.address)),
  ])
  return JSON.stringify(parts, (k, v) => (k === 'now' ? undefined : typeof v === 'bigint' ? `${v}` : v))
}

export async function tryTrick(client, scene, trick) {
  const before = await record(client, scene)
  let refused = null // stays null if the trick works
  try {
    await trick.run(client, scene)
  } catch (error) {
    if (!revertName(error)) throw error // the contract never got to answer
    refused = trick.id === 'bond' || trick.id === 'pool'
      ? 'That money is locked, or belongs to someone else.'
      : explainError(error)
  }
  return { refused, unchanged: before === (await record(client, scene)) }
}
