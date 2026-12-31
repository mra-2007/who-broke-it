import test from 'node:test'
import assert from 'node:assert/strict'
import { Wallet, ZeroHash, getBytes, hexlify, parseEther, sha256, toUtf8Bytes } from 'ethers'
import { Client, explainError } from '../src/chain/client.js'
import { sandboxProvider } from '../src/chain/network.js'
import { NORMAL_WEIGHT, PARTY as P, PRICE_WEI } from '../src/domain.js'
import { acceptAll, acceptOffer, makeOffer } from '../src/offers.js'

const SITE = 'example.test'
const BOX = { condition: 0, sealIntact: true, opened: false, weightGrams: NORMAL_WEIGHT, evidence: ZeroHash }

/** A stand-in for a phone: a P-256 key that answers like navigator.credentials. */
async function device() {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey))
  const id = hexlify(crypto.getRandomValues(new Uint8Array(16)))
  const int = (b) => { let v = [...b]; while (v.length > 1 && !v[0] && v[1] < 128) v = v.slice(1); return v[0] > 127 ? [0, ...v] : v }
  const get = async ({ publicKey: ask }) => {
    const data = new Uint8Array([...getBytes(sha256(toUtf8Bytes(ask.rpId))), 5, 0, 0, 0, 1])
    const challenge = Buffer.from(ask.challenge).toString('base64url')
    const json = new TextEncoder().encode(`{"type":"webauthn.get","challenge":"${challenge}","origin":"https://${ask.rpId}","crossOrigin":false}`)
    const signed = new Uint8Array([...data, ...getBytes(sha256(json))])
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, signed))
    const [r, s] = [int(sig.slice(0, 32)), int(sig.slice(32))]
    return { response: { clientDataJSON: json, authenticatorData: data, signature: new Uint8Array([48, r.length + s.length + 4, 2, r.length, ...r, 2, s.length, ...s]) } }
  }
  return { passkey: { id, qx: hexlify(raw.slice(1, 33)), qy: hexlify(raw.slice(33)), site: SITE }, get }
}

test('a courier signs with a passkey while the insurer pays the deposit and the damage', async () => {
  const { provider, sandbox } = await sandboxProvider()
  const operator = Wallet.createRandom()
  await sandbox.setBalance(operator.address, parseEther('10'))
  const { address } = await Client.deploy(operator.connect(provider))
  const c = new Client({ provider, sandbox, address, operatorKey: operator.privateKey })
  await c.prepareCast()
  const phone = await device(), thief = await device()
  const credentials = { get: phone.get }
  Object.defineProperty(globalThis.navigator, 'credentials', { value: credentials, configurable: true })

  const open = async (label) => { await c.prepareCast(); return { chip: c.makeChip(label), ...await c.openOrder(label) } }
  const old = await open('old') // listed before the switch, so it keeps the simple key
  const account = await c.hireInsured(phone.passkey)
  c.useCourier(account)
  const orders = [await open('a'), await open('b')]
  const bond = await c.reader.bondFor(PRICE_WEI)

  // Three parcels at once: one for the simple key, two for the passkey.
  const items = []
  for (const { orderId, chip } of [old, ...orders]) {
    await acceptOffer(c, { orderId, chip, party: P.Warehouse, offer: await makeOffer(c, { orderId, leg: 0, scan: BOX, party: P.Seller }) })
    items.push({ orderId, chip, party: P.Courier, offer: await makeOffer(c, { orderId, leg: 1, scan: BOX, party: P.Warehouse }) })
  }
  const { recorded } = await acceptAll(c, items)
  assert.equal(recorded.length, 3)
  assert.equal(await c.reader.locked(account), bond * 2n)
  assert.equal(await provider.getBalance(account), 0n)

  // Another device cannot sign for this courier.
  const [{ orderId, chip }, second] = orders
  credentials.get = thief.get
  const stolen = await makeOffer(c, { orderId, leg: 2, scan: BOX, party: P.Courier })
  await assert.rejects(acceptOffer(c, { orderId, chip, party: P.Buyer, offer: stolen }), (e) => /signature does not match/.test(explainError(e)))

  // Visible damage comes out of the insurer's deposit.
  credentials.get = phone.get
  const offer = await makeOffer(c, { orderId, leg: 2, scan: { ...BOX, condition: 2 }, party: P.Courier })
  await acceptOffer(c, { orderId, chip, party: P.Buyer, offer })
  await c.settle(orderId, P.Buyer)
  assert.equal((await c.reader.available(account)) + (await c.reader.locked(account)), bond * 2n - (PRICE_WEI * 6n) / 10n)

  // The insurer can report a problem for the courier.
  await c.dispute({ orderId: second.orderId, by: P.Courier, evidence: ZeroHash })
  assert.equal((await c.loadCase(second.orderId)).dispute.claimant, account)
})
