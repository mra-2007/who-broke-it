import { createPasskey, passkeysWork } from '../chain/passkey.js'
import { publishSource } from '../chain/source.js'
import { PARTY, PRICE_WEI, rupees } from '../domain.js'

/** Lets the courier sign with their own device, while an insurer pays the deposit. */
export function Fingerprint({ client, book, act, busy }) {
  const current = client.roles[PARTY.Courier].address
  const on = client.isInsured(current)
  const bond = rupees((PRICE_WEI * 115n) / 100n)

  const keep = () => book.couriers.save([...client.couriers.keys()].filter((a) => client.isInsured(a)).map((address) => ({
    address, passkey: client.couriers.get(address).passkey, active: address === client.roles[PARTY.Courier].address,
  })))
  const hire = async (passkey) => {
    book.passkey.set(passkey)
    const address = await client.hireInsured(passkey)
    if (!client.sandbox) publishSource(address, null, 'InsuredCourier').catch(() => {}) // the account works without it
    return address
  }
  const turnOn = () => act('Making your key', async () => {
    let address = [...client.couriers.keys()].filter((a) => client.isInsured(a)).at(-1)
    address ??= await hire(book.passkey.get() ?? await createPasskey())
    client.useCourier(address)
    keep()
  })
  const startAgain = () => act('Making a new key', async () => {
    client.useCourier(await hire(await createPasskey()))
    keep()
  })
  const turnOff = () => act('Switching back', async () => { client.useCourier(client.simpleCourier.address); keep() })

  return (
    <section className="van">
      {on ? (
        <>
          <div>
            <h2>You sign with your fingerprint</h2>
            <p>Every new item goes to this account. The insurer's {bond} is the deposit, so you never put in money, and the insurer cannot sign for you. In this demo your test account plays the insurer.</p>
          </div>
          <div className="row">
            <button disabled={Boolean(busy)} onClick={turnOff}>Use the simple key</button>
            <button className="plain" disabled={Boolean(busy)} onClick={startAgain}>Make a new fingerprint key</button>
          </div>
        </>
      ) : (
        <>
          <div>
            <h2>Work without a wallet</h2>
            <p>Sign with your fingerprint, face or PIN. An insurer puts up the {bond} deposit, and you never hold money. It starts with the next item that is listed.</p>
            <p>If this computer's own fingerprint or PIN does not work, choose your phone when the browser offers it, or open this site on the phone.</p>
            {!passkeysWork() && <p className="warn">This browser does not support fingerprint keys.</p>}
          </div>
          <button disabled={Boolean(busy) || !passkeysWork()} onClick={turnOn}>{busy ?? 'Turn on fingerprint signing'}</button>
        </>
      )}
    </section>
  )
}
