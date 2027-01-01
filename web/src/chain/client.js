// Everything the app does with the contract. It works the same on the sandbox and on Sepolia.
import { Contract, ContractFactory, formatEther, Interface, NonceManager, Wallet, id as hashText, keccak256, concat } from 'ethers'
import escrowArtifact from '../generated/CustodyEscrow.json' with { type: 'json' }
import funderArtifact from '../generated/CastFunder.json' with { type: 'json' }
import batchArtifact from '../generated/Batch.json' with { type: 'json' }
import { MULTICALL } from './network.js'
import { deployInsured, insuredAccount, passkeyRole } from './passkey.js'
import {
  CLOSE_TYPES, HANDOVER_TYPES, JUROR_BOND_WEI, JURY_WINDOW, LEG_TIMEOUT, PARTIES, PARTY, PRICE_WEI, REGISTER_TYPES, RETURN_WINDOW, ROUTE,
  VERDICT_TYPES,
} from '../domain.js'

export const escrowInterface = new Interface(escrowArtifact.abi)
/** Names the contract version this app was built for. A deployment of another version is not used. */
export const CODE = hashText(escrowArtifact.bytecode).slice(0, 18)
const ROLES = ['seller', 'warehouse', 'courier', 'buyer']
export const JUROR_NAMES = ['Asha', 'Bilal', 'Chitra', 'Dev', 'Esther']
const GAS_PRICE_FLOOR = 50_000_000n // 0.05 gwei, so that a jump in a tiny testnet fee does not stop an order
const LOG_SPAN = 45_000 // public endpoints cap how many blocks one query may cover

export class Client {
  /**
   * @param operatorKey private key of a throwaway account that pays for the demo. Every demo role
   *        is derived from it, so one backup restores the whole cast. Null means read-only.
   */
  constructor({ provider, address, operatorKey, sandbox = null }) {
    this.provider = provider
    this.address = address
    this.sandbox = sandbox
    this.reader = address ? new Contract(address, escrowArtifact.abi, provider) : null
    if (operatorKey) {
      const make = (name) => new Wallet(keccak256(concat([operatorKey, hashText(name)])), provider)
      this.operator = new Wallet(operatorKey, provider)
      this.roles = ROLES.map(make)
      // Every courier account that this browser can sign for. An order keeps the one it was listed with.
      this.couriers = new Map([[this.roles[PARTY.Courier].address, this.roles[PARTY.Courier]]])
      this.simpleCourier = this.roles[PARTY.Courier]
      this.jurors = JUROR_NAMES.map((n) => make(`juror:${n}`))
      this.makeChip = (label) => make(`chip:${label}`)
      this.signers = new Map(
        [this.operator, ...this.roles, ...this.jurors].map((w) => [w.address, new NonceManager(w)]),
      )
    }
  }

  get canAct() {
    return Boolean(this.operator && this.address)
  }

  // ------------------------------------------------- a courier with a passkey

  /** Adds a courier account whose bond an insurer pays and whose key is a passkey. */
  addInsured({ address, passkey }) {
    this.couriers.set(address, passkeyRole(address, passkey))
  }

  /** The insurer, played by the operator, opens the account and pays the first bond. */
  async hireInsured(passkey) {
    const bond = await this.reader.bondFor(PRICE_WEI)
    const insurer = this.signers.get(this.operator.address)
    try {
      const address = await deployInsured(insurer, this.address, passkey, bond)
      this.addInsured({ address, passkey })
      return address
    } catch (error) {
      insurer.reset()
      throw error
    }
  }

  /** Chooses the courier for the next items that are listed. */
  useCourier(address) {
    this.roles[PARTY.Courier] = this.couriers.get(address)
  }

  isInsured(address) {
    return Boolean(this.couriers?.has(address)) && address !== this.simpleCourier.address
  }

  /** Who signs for a party on this order. Only the courier can differ from order to order. */
  async signerOf(party, orderId) {
    if (party !== PARTY.Courier || this.couriers.size === 1) return this.roles[party]
    const { courier } = await this.reader.getOrder(orderId)
    return this.couriers.get(courier) ?? this.roles[party]
  }

  domain() {
    return {
      name: 'WhoBrokeIt',
      version: '1',
      chainId: this.sandbox ? 31337 : 11155111,
      verifyingContract: this.address,
    }
  }

  send(wallet, method, args = [], overrides = {}) {
    return this.transact(wallet, new Contract(this.address, escrowArtifact.abi), method, args, overrides)
  }

  async transact(wallet, target, method, args, overrides = {}) {
    const signer = this.signers.get(wallet.address)
    const contract = target.connect(signer)
    try {
      // Room above the estimate, because other people's transactions can change the cost in between.
      const estimate = () => contract[method].estimateGas(...args, overrides)
      // A public node can be a block behind the transaction that this one builds on, so ask it twice.
      const gas = await estimate().catch(async (error) => {
        if (this.sandbox) throw error
        await new Promise((r) => setTimeout(r, 4000))
        return estimate()
      })
      const gasLimit = (gas * 12n) / 10n
      const tx = await contract[method](...args, { ...overrides, gasLimit })
      const receipt = await tx.wait()
      return { hash: receipt.hash, gasUsed: receipt.gasUsed, receipt }
    } catch (error) {
      signer.reset() // the nonce may not have been used
      throw error
    }
  }

  // ---------------------------------------------------------------- setup

  static async deploy(wallet) {
    const factory = new ContractFactory(escrowArtifact.abi, escrowArtifact.bytecode, wallet)
    const contract = await factory.deploy(JUROR_BOND_WEI, JURY_WINDOW)
    const receipt = await contract.deploymentTransaction().wait()
    return { address: await contract.getAddress(), txHash: receipt.hash, block: receipt.blockNumber, code: CODE }
  }

  /**
   * What each demo account still needs, so setup can be repeated safely after an interruption.
   * @param jury true for the jurors, false for the four roles
   * @param parcels how many parcels the warehouse or the courier is about to accept
   * @param courier which courier account, if it is not the one used for new items
   */
  async castNeeds({ jury = false, parcels = 1, courier = this.roles[PARTY.Courier].address } = {}) {
    const bond = await this.reader.bondFor(PRICE_WEI)
    const fee = await this.reader.juryFee(PRICE_WEI)
    const { maxFeePerGas } = await this.provider.getFeeData()
    const gasPrice = maxFeePerGas > GAS_PRICE_FLOOR ? maxFeePerGas : GAS_PRICE_FLOOR
    const gas = (units) => gasPrice * BigInt(units)
    // Gas units follow Sepolia, which charges far more for new storage than the practice chain does.
    // A disputed order costs the seller about 5 million, and a juror 0.6 million to join.
    // `full` is what a top-up brings the wallet to. Below `least`, one more story may not finish.
    const role = (i, name, spend, full, least) => ({
      wallet: i === PARTY.Courier ? this.couriers.get(courier) : this.roles[i], name, bond: i === PARTY.Buyer ? 0n : i === PARTY.Seller ? bond : bond * BigInt(parcels), full: spend + gas(full), least: spend + gas(least),
    })
    const plan = [
      role(0, 'seller', fee, 14_000_000, 7_000_000), // also relays the handovers
      role(1, 'warehouse', fee, 2_000_000, 1_000_000),
      role(2, 'courier', fee, 2_000_000, 1_000_000),
      role(3, 'buyer', PRICE_WEI + fee, 3_000_000, 1_500_000),
      ...this.jurors.map((wallet, i) => ({
        wallet, name: JUROR_NAMES[i], bond: JUROR_BOND_WEI, full: gas(2_000_000), least: gas(1_000_000), juror: true,
      })),
    ]
    return Promise.all(
      plan.filter((p) => Boolean(p.juror) === jury).map(async ({ wallet, name, bond: target, full, least, juror }) => {
        const [balance, available, seated] = await Promise.all([
          this.provider.getBalance(wallet.address),
          this.reader.available(wallet.address),
          juror ? this.reader.isJuror(wallet.address) : false,
        ])
        if (seated) return { wallet, name, juror, seated, deposit: 0n, topUp: 0n }
        const deposit = available >= target ? 0n : target - available
        if (this.isInsured(wallet.address)) return { wallet, name, deposit, topUp: 0n, insured: true }
        const topUp = balance >= deposit + least ? 0n : deposit + full - balance
        return { wallet, name, juror, seated, deposit, topUp }
      }),
    )
  }

  /** Seats the demo jurors. Most orders never need a jury, so this waits for the first dispute. */
  prepareJury() {
    return this.prepareCast(() => {}, { jury: true })
  }

  async prepareCast(onStep = () => {}, options = {}) {
    const needs = await this.castNeeds(options)
    const topUps = needs.filter((n) => n.topUp > 0n)
    const cover = needs.filter((n) => n.insured && n.deposit > 0n)
    if (topUps.length) {
      onStep('Sending test ETH to the demo accounts')
      const total = topUps.reduce((sum, n) => sum + n.topUp, 0n)
      const missing = total - (await this.provider.getBalance(this.operator.address))
      if (missing > 0n) {
        throw new Error(`Your test account needs about ${Number(formatEther(missing + missing / 10n)).toFixed(4)} more test ETH. Nothing was sent.`)
      }
      const factory = new ContractFactory(
        funderArtifact.abi, funderArtifact.bytecode, this.signers.get(this.operator.address),
      )
      const funder = await factory.deploy(topUps.map((n) => n.wallet.address), topUps.map((n) => n.topUp), {
        value: total,
      })
      await funder.deploymentTransaction().wait()
    }
    onStep('Posting bonds')
    // Every account finishes before an error is reported, so that a retry sees the true balances.
    const results = await Promise.allSettled(
      needs.map(async (n) => {
        if (n.insured) return
        if (n.deposit > 0n) await this.send(n.wallet, 'deposit', [], { value: n.deposit })
        if (n.juror && !n.seated) await this.send(n.wallet, 'joinJury')
      }),
    )
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
    for (const n of cover) await this.transact(this.operator, insuredAccount(n.wallet.address), 'fund', [], { value: n.deposit })
  }

  // ---------------------------------------------------------------- order

  /** Lists an item. Its chip, derived from the label, signs that it belongs to this seller. */
  async list(chipLabel) {
    const [seller, warehouse, courier] = this.roles
    const chip = this.makeChip(chipLabel)
    const tagSig = await chip.signTypedData(this.domain(), REGISTER_TYPES, { owner: seller.address })
    const tx = await this.send(seller, 'list', [
      warehouse.address, courier.address, chip.address, PRICE_WEI, RETURN_WINDOW, LEG_TIMEOUT, tagSig,
    ])
    const event = tx.receipt.logs.map((l) => escrowInterface.parseLog(l)).find((e) => e?.name === 'OrderListed')
    return { ...tx, orderId: Number(event.args.orderId) }
  }

  buy(orderId) {
    return this.send(this.roles[PARTY.Buyer], 'buy', [orderId], { value: PRICE_WEI })
  }

  cancel(orderId) {
    return this.send(this.roles[PARTY.Seller], 'cancel', [orderId])
  }

  /** Lists an item and buys it. */
  async openOrder(chipLabel, { onStep = () => {}, onListed = () => {} } = {}) {
    onStep('Listing the item')
    const listed = await this.list(chipLabel)
    onListed(listed.orderId)
    onStep('Paying into escrow')
    return { orderId: listed.orderId, txs: [listed, await this.buy(listed.orderId)] }
  }

  /** One signature on one scan, by a party's wallet or by the item's chip. */
  signScan({ orderId, leg, scan }, wallet) {
    return wallet.signTypedData(this.domain(), HANDOVER_TYPES, { orderId, leg, ...scan })
  }

  /** Collects the three signatures for one handover. */
  async signHandover({ orderId, leg, scan, chip }) {
    const signers = [...await Promise.all(ROUTE[leg].map((party) => this.signerOf(party, orderId))), chip]
    const [giver, receiver, tag] = await Promise.all(signers.map((w) => this.signScan({ orderId, leg, scan }, w)))
    return { giver, receiver, tag }
  }

  /** Sends a signed handover. The seller's account relays it, but any account could. */
  submitHandover({ orderId, scan, sigs }) {
    return this.send(this.roles[PARTY.Seller], 'handover', [orderId, scan, sigs])
  }

  /** @param scan `{ condition, sealIntact, opened, weightGrams, evidence }` */
  async handover({ orderId, leg, scan, chip }) {
    const sigs = await this.signHandover({ orderId, leg, scan, chip })
    return this.submitHandover({ orderId, scan, sigs })
  }

  /** Several calls to the escrow in one transaction. */
  async batch(calls, allowFailure) {
    const tx = await this.transact(this.roles[PARTY.Seller], new Contract(MULTICALL, batchArtifact.abi), 'aggregate3', [
      calls.map(([method, args]) => ({
        target: this.address, allowFailure, callData: escrowInterface.encodeFunctionData(method, args),
      })),
    ])
    return { ...tx, events: tx.receipt.logs.map((l) => escrowInterface.parseLog(l)).filter(Boolean) }
  }

  /**
   * Many handovers in one transaction, for a van full of parcels. One bad signature stops only its
   * own parcel. Returns the ids of the orders that were recorded.
   */
  async submitBatch(items) {
    const tx = await this.batch(items.map(({ orderId, scan, sigs }) => ['handover', [orderId, scan, sigs]]), true)
    return { ...tx, recorded: tx.events.filter((e) => e.name === 'HandedOver').map((e) => Number(e.args.orderId)) }
  }

  /** The buyer's or the seller's signature that the order may be closed at exactly this step. */
  signClose({ orderId, nextLeg, round, condition }, party) {
    return this.roles[party].signTypedData(this.domain(), CLOSE_TYPES, { orderId, nextLeg, round, condition })
  }

  /** Closes an order for the person who has the item. They only sign, and the seller's account relays it. */
  async close({ id, nextLeg, condition, dispute }, party) {
    const sig = await this.signClose({ orderId: id, nextLeg, round: dispute.round, condition }, party)
    return this.send(this.roles[PARTY.Seller], 'settleWithSig', [id, sig])
  }

  /** Records the delivery and closes the order in one transaction. Either both happen, or neither. */
  async deliverAndClose({ orderId, scan, sigs }, round) {
    const sig = await this.signClose({ orderId, nextLeg: 3, round, condition: scan.condition }, PARTY.Buyer)
    return this.batch([['handover', [orderId, scan, sigs]], ['settleWithSig', [orderId, sig]]], false)
  }

  async dispute({ orderId, by, evidence }) {
    await this.prepareJury()
    const { price } = await this.reader.getOrder(orderId)
    const who = await this.signerOf(by, orderId)
    const value = await this.reader.juryFee(price)
    // The insurer reports for its courier, because the courier's account holds no key of its own.
    if (this.isInsured(who.address)) return this.transact(this.operator, insuredAccount(who.address), 'openDispute', [orderId, evidence], { value })
    return this.send(who, 'openDispute', [orderId, evidence], { value })
  }

  /** Waits for the draw block to pass, then draws. */
  async drawJury(orderId) {
    if (this.sandbox) await this.sandbox.mine(2)
    else {
      const { drawBlock } = await this.reader.getDispute(orderId)
      while (BigInt(await this.provider.getBlockNumber()) <= drawBlock) {
        await new Promise((r) => setTimeout(r, 4000))
      }
    }
    return this.send(this.roles[PARTY.Seller], 'drawJury', [orderId])
  }

  async resolve({ orderId, round, verdict, jurorAddresses }) {
    const sigs = await Promise.all(
      jurorAddresses.map((a) => {
        const juror = this.jurors.find((j) => j.address === a)
        if (!juror) throw new Error('This juror is not one of the demo accounts in this browser.')
        return juror.signTypedData(this.domain(), VERDICT_TYPES, { orderId, round, ...verdict })
      }),
    )
    return this.send(this.roles[PARTY.Seller], 'resolveDispute', [orderId, verdict, jurorAddresses, sigs])
  }

  settle(orderId, by) {
    // Whoever may close it, anyone can send it. An insured courier's account cannot send anything itself.
    const wallet = this.signers.has(this.roles[by].address) ? this.roles[by] : this.roles[PARTY.Seller]
    return this.send(wallet, 'settle', [orderId])
  }

  /** Moves an account's free money out of the contract and into its wallet. */
  async withdrawAll(party) {
    const wallet = this.roles[party]
    return this.send(wallet, 'withdraw', [await this.reader.available(wallet.address)])
  }

  // -------------------------------------------------------------- reading

  /** One order with its dispute, its item's passport and its full event history. */
  async loadCase(orderId) {
    const [order, dispute] = await Promise.all([this.reader.getOrder(orderId), this.reader.getDispute(orderId)])
    if (Number(order.status) === 0) return null
    const holders = [order.seller, order.warehouse, order.courier]
    const [passport, history, block, shares, ...records] = await Promise.all([
      this.reader.passportOf(order.tag),
      this.history(orderId, Number(order.listedBlock)),
      this.provider.getBlock('latest'),
      this.reader.unknownShares(orderId),
      ...holders.map((a) => this.reader.records(a)),
    ])
    return {
      id: Number(orderId),
      seller: order.seller,
      buyer: order.buyer,
      warehouse: order.warehouse,
      courier: order.courier,
      tag: order.tag,
      price: order.price,
      status: Number(order.status),
      nextLeg: Number(order.nextLeg),
      condition: Number(order.condition),
      startCondition: Number(order.startCondition),
      deadline: Number(order.deadline),
      advanceBps: Number(order.advanceBps),
      liabilityBps: order.liabilityBps.map(Number),
      suspects: PARTIES.map((_, i) => i).filter((i) => Number(order.suspects) & (1 << i)),
      clue: Number(order.clue),
      weightGrams: Number(order.weightGrams),
      unknownShares: shares.map(Number),
      records: records.map((r) => ({ handled: Number(r.handled), blame: Number(r.blame) / 1e6 })),
      now: block.timestamp,
      dispute: {
        round: Number(dispute.round),
        claimant: dispute.claimant,
        claimedBy: Number(dispute.claimedBy),
        resumeStatus: Number(dispute.resumeStatus),
        jurors: [...dispute.jurors].filter((a) => BigInt(a) !== 0n),
      },
      passport: {
        origin: passport.origin,
        owner: passport.owner,
        condition: Number(passport.condition),
        timesSold: Number(passport.timesSold),
      },
      history,
    }
  }

  async history(orderId, fromBlock) {
    const latest = await this.provider.getBlockNumber()
    const topic = '0x' + BigInt(orderId).toString(16).padStart(64, '0')
    const logs = await this.provider.getLogs({
      address: this.address,
      topics: [null, topic],
      fromBlock,
      toBlock: Math.min(latest, fromBlock + LOG_SPAN),
    })
    // The filter also matches other events whose first topic argument has the same value.
    return logs
      .map((log) => ({ hash: log.transactionHash, block: log.blockNumber, event: escrowInterface.parseLog(log) }))
      .filter(({ event }) => event?.fragment.inputs[0].name === 'orderId')
      .map(({ hash, block, event }) => ({ hash, block, name: event.name, args: event.args }))
  }

  /** What an order has cost in network fees so far. A shared transaction counts in full. */
  async orderCost(history) {
    this.receipts ??= new Map()
    const hashes = [...new Set(history.map((e) => e.hash))]
    const receipts = await Promise.all(hashes.map(async (hash) => {
      if (!this.receipts.has(hash)) this.receipts.set(hash, await this.provider.getTransactionReceipt(hash))
      return this.receipts.get(hash)
    }))
    return {
      transactions: hashes.length,
      gas: receipts.reduce((sum, r) => sum + r.gasUsed, 0n),
      fee: receipts.reduce((sum, r) => sum + r.fee, 0n),
    }
  }

  /** What one account holds in the contract, and its track record. */
  async loadAccount(address) {
    const [available, locked, record] = await Promise.all([
      this.reader.available(address), this.reader.locked(address), this.reader.records(address),
    ])
    return { available, locked, handled: Number(record.handled), blame: Number(record.blame) / 1e6 }
  }

  async now() {
    return (await this.provider.getBlock('latest')).timestamp
  }

  /** An item's passport, and its orders among the latest 50 on this contract. */
  async loadItem(tag) {
    const [passport, orders] = await Promise.all([this.reader.passportOf(tag), this.listOrders(50)])
    return {
      registered: BigInt(passport.origin) !== 0n,
      origin: passport.origin,
      owner: passport.owner,
      condition: Number(passport.condition),
      timesSold: Number(passport.timesSold),
      orders: orders.filter((o) => o.tag.toLowerCase() === tag.toLowerCase()),
    }
  }

  async listOrders(limit = 8) {
    const count = Number(await this.reader.orderCount())
    const ids = Array.from({ length: Math.min(limit, count) }, (_, i) => count - i)
    const orders = await Promise.all(ids.map((n) => this.reader.getOrder(n)))
    return orders.map((o, i) => ({
      id: ids[i], status: Number(o.status), condition: Number(o.condition), nextLeg: Number(o.nextLeg), tag: o.tag,
      parties: [o.seller, o.warehouse, o.courier, o.buyer], price: o.price, deadline: Number(o.deadline),
    }))
  }
}

/** The name of the contract error behind a failed call, or undefined if something else failed. */
export function revertName(error) {
  if (error?.revert?.name) return error.revert.name
  const data = error?.data ?? error?.info?.error?.data ?? error?.error?.data
  return typeof data === 'string' ? escrowInterface.parseError(data)?.name : undefined
}

/** Turns contract errors into a sentence a person can act on. */
export function explainError(error) {
  const name = revertName(error)
  const known = {
    InsufficientBond: 'That account does not have enough bond deposited for this step.',
    ConditionCannotImprove: 'The condition cannot get better than the last one signed.',
    BadSignature: 'A signature does not match. The person, or the chip, is not the expected one.',
    TooEarly: 'It is too early for this step. The clock is still running.',
    TooLate: 'The time for this step has passed.',
    AlreadyClaimed: 'This party has already used its one dispute on this order.',
    BadVerdict: 'The jury cannot give this verdict here.',
    NotEnoughJurors: 'There are not enough independent jurors in the pool.',
    DrawPending: 'A jury draw is due first. Anyone can make it, then you can leave.',
    NotAllowed: 'This account has no right to do that.',
    NotJuror: 'Only a juror who was drawn for this order can sign the verdict.',
    NoQuorum: 'One juror is not enough. At least two of the three must sign.',
    WrongStatus: 'The order has moved on, so this step no longer applies.',
  }
  if (known[name]) return known[name]
  if (error?.name === 'NotAllowedError') return 'The fingerprint step was cancelled, or this device does not have that key.'
  if (['NotSupportedError', 'SecurityError', 'ConstraintError'].includes(error?.name)) return 'This browser cannot make a fingerprint key here. Choose your phone when the browser offers it, or open this site on a phone. Practice works there on its own.'
  if (error?.code === 'INSUFFICIENT_FUNDS') return 'The paying account needs more test ETH.'
  return error?.shortMessage ?? error?.message ?? 'Something went wrong.'
}
