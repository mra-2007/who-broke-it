// Surprise checks. Every so many blocks there is a draw for each parcel on the way, from the hash of a
// block that nobody knows in advance. If a parcel is picked, its box has to be opened at the next
// handover. It stays due until somebody opens it, so waiting for a luckier draw does not help.
// Anybody can repeat the draw later. The contract does not force a check: the record shows a skipped one.
import { AbiCoder, keccak256 } from 'ethers'

export const ONE_IN = 5
const EVERY = 7200 // blocks: about a day on Ethereum and Sepolia
const EVERY_PRACTICE = 250 // the practice chain has a block only when something happens
const SETTLED = 3 // newer blocks can still be replaced, so they do not count yet

export const drawEvery = (client) => (client.sandbox ? EVERY_PRACTICE : EVERY)

const isPick = (hash, address, orderId) =>
  BigInt(keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'address', 'uint256'], [hash, address, orderId]))) % BigInt(ONE_IN) === 0n

/** The first block after `from` that picked this parcel and was settled by block `to`, or null. */
export async function firstPick(provider, { address, orderId, from, to, every }) {
  for (let n = (Math.floor(from / every) + 1) * every; n + SETTLED <= to; n += every) {
    const block = await provider.getBlock(n)
    if (!block) throw new Error(`Block ${n} could not be read.`)
    if (isPick(block.hash, address, orderId)) return n
  }
  return null
}

/**
 * Goes through an order's history.
 * @returns `done`: for each handover, null or `{ block, opened }` if a check was due; `due`: the block
 *          that asks for a check at the next handover, or null
 */
export async function surpriseChecks(client, order) {
  const ask = (from, to) => firstPick(client.provider, { address: client.address, orderId: order.id, from, to, every: drawEvery(client) })
  let from = order.history.find((e) => e.name === 'OrderPaid')?.block
  const done = []
  if (from === undefined) return { done, due: null }
  for (const e of order.history.filter((h) => h.name === 'HandedOver')) {
    const block = await ask(from, e.block)
    done.push(block === null ? null : { block, opened: e.args.scan.opened })
    if (e.args.scan.opened) from = e.block
  }
  return { done, due: await ask(from, await client.provider.getBlockNumber()) }
}

/** Practice chain only: lets blocks pass until the draw picks this parcel. */
export async function waitForPick(client, order) {
  for (let i = 0; i < 100; i++) {
    if ((await surpriseChecks(client, order)).due !== null) return
    const now = await client.provider.getBlockNumber()
    const every = drawEvery(client)
    await client.sandbox.mine((Math.floor(now / every) + 1) * every + SETTLED - now)
  }
}
