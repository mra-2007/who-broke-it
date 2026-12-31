import { useCallback, useEffect, useRef, useState } from 'react'
import { Wallet, isAddress, parseEther } from 'ethers'
import { Client, explainError } from './chain/client.js'
import { SEPOLIA, sandboxProvider, sepoliaProvider } from './chain/network.js'
import { CONDITION, NORMAL_WEIGHT, PARTY, STATUS } from './domain.js'
import { STORIES } from './stories.js'
import { saveEvidence } from './chain/evidence.js'
import { CaseView } from './ui/CaseView.jsx'
import { Item } from './ui/Item.jsx'
import { Setup } from './ui/Setup.jsx'

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(`wbi.${k}`)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(`wbi.${k}`, JSON.stringify(v)) } catch { /* private mode */ } },
}

/** `#live`, `#live/order/5` and `#live/item/0x…` can be shared. Practice cases exist only in this tab. */
function readLink() {
  const [mode, page, value] = location.hash.slice(1).split('/')
  if (mode !== 'live') return { mode: 'sandbox', view: { page: 'home' } }
  if (page === 'order' && /^[1-9]\d{0,9}$/.test(value)) return { mode, view: openView(mode, Number(value)) }
  if (page === 'item' && isAddress(value)) return { mode, view: { page: 'item', tag: value } }
  return { mode, view: { page: 'home' } }
}
const linkTo = (view) => (view.page === 'case' ? `#live/order/${view.orderId}` : view.page === 'item' ? `#live/item/${view.tag}` : '#live')
/** Adds which story and chip this browser used for an order, if it started that order. */
function openView(mode, orderId) {
  const known = mode === 'live' ? Object.entries(store.get('cases.live') ?? {}).findLast(([k]) => k.endsWith(`:${orderId}`))?.[1] : null
  return { page: 'case', orderId, story: known?.story ?? null, chip: known?.chip ?? null }
}

async function startSandbox() {
  const { provider, sandbox } = await sandboxProvider()
  const operator = Wallet.createRandom()
  await sandbox.setBalance(operator.address, parseEther('100'))
  const { address } = await Client.deploy(operator.connect(provider))
  const client = new Client({ provider, sandbox, address, operatorKey: operator.privateKey })
  await client.prepareCast()
  return client
}

async function startLive() {
  const provider = await sepoliaProvider()
  const published = await fetch('./deployment.json').then((r) => r.json()).catch(() => ({}))
  const own = store.get('deployment')
  const deployment = own?.address ? own : published
  return new Client({ provider, address: deployment.address, operatorKey: store.get('operator') })
}

/** Gives the courier one earlier damaged parcel, so that track records differ in the story. */
async function seedCourierRecord(client) {
  const label = `seed:${Date.now()}`
  const { orderId } = await client.openOrder(label)
  const chip = client.makeChip(label)
  for (let leg = 0; leg < 3; leg++) {
    const condition = leg === 2 ? CONDITION.Damaged : CONDITION.Perfect
    const scan = { condition, sealIntact: true, opened: false, weightGrams: NORMAL_WEIGHT, evidence: saveEvidence({ note: 'Earlier parcel' }) }
    await client.handover({ orderId, leg, scan, chip })
  }
  await client.settle(orderId, PARTY.Buyer)
  await client.prepareCast()
}

export function App() {
  const [mode, setMode] = useState(() => readLink().mode)
  const [client, setClient] = useState(null)
  const [view, setView] = useState(() => readLink().view)
  const [busy, setBusy] = useState('Starting the practice chain')
  const [error, setError] = useState(null)
  const generation = useRef(0)

  const connect = useCallback(async (next) => {
    const mine = ++generation.current
    setClient(null)
    setError(null)
    setBusy(next === 'live' ? 'Connecting to Sepolia' : 'Starting the practice chain')
    try {
      const c = await (next === 'live' ? startLive() : startSandbox())
      if (mine === generation.current) setClient(c)
    } catch (e) {
      if (mine === generation.current) setError(explainError(e))
    } finally {
      if (mine === generation.current) setBusy(null)
    }
  }, [])

  useEffect(() => { connect(mode) }, [mode, connect])
  useEffect(() => { if (mode === 'live') history.replaceState(null, '', linkTo(view)) }, [mode, view])
  useEffect(() => {
    const follow = () => { const next = readLink(); setMode(next.mode); setView(next.view) }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])

  const switchMode = (next) => {
    if (next === mode) return
    history.replaceState(null, '', next === 'live' ? '#live' : '#')
    setView({ page: 'home' })
    setMode(next)
  }

  async function begin(story) {
    setError(null)
    try {
      setBusy('Preparing the demo accounts')
      await client.prepareCast(setBusy)
      const seeded = story.seedCourierRecord && client.sandbox && !client.seeded
      if (seeded) {
        setBusy('Adding one earlier damaged parcel to the courier\'s record')
        await seedCourierRecord(client)
        client.seeded = true
      }
      setBusy('The seller lists the item and the buyer pays into escrow')
      const chip = `${story.id}:${Date.now()}`
      const { orderId } = await client.openOrder(chip)
      // The chain does not know about stories, so this browser remembers which one it is.
      const cases = { ...(store.get(`cases.${mode}`) ?? {}), [`${client.address}:${orderId}`]: { story: story.id, chip } }
      if (!client.sandbox) store.set(`cases.${mode}`, cases)
      setView({ page: 'case', orderId, story: story.id, chip })
    } catch (e) {
      setError(explainError(e))
    } finally {
      setBusy(null)
    }
  }

  const open = (orderId) => setView(openView(mode, orderId))

  const needsSetup = mode === 'live' && client && !client.canAct
  return (
    <>
      <header className="top">
        <button className="logo" onClick={() => setView({ page: 'home' })}>Who broke it?</button>
        <nav aria-label="Network">
          <button aria-pressed={mode === 'sandbox'} onClick={() => switchMode('sandbox')}>Practice</button>
          <button aria-pressed={mode === 'live'} onClick={() => switchMode('live')}>Sepolia testnet</button>
          {mode === 'live' && <button className="plain" onClick={() => setView({ page: 'setup' })}>Set up</button>}
        </nav>
      </header>
      <main>
        {error && <p className="error" role="alert">{error} <button className="plain" onClick={() => (client ? setError(null) : connect(mode))}>{client ? 'Dismiss' : 'Try again'}</button></p>}
        {busy && <p className="busy" role="status">{busy}…</p>}
        {view.page === 'home' && (
          <Home client={client} mode={mode} busy={busy} needsSetup={needsSetup} begin={begin} open={open} setup={() => setView({ page: 'setup' })} />
        )}
        {view.page === 'setup' && client && (
          <Setup client={client} store={store} reconnect={() => connect('live')} done={() => setView({ page: 'home' })} />
        )}
        {view.page !== 'home' && view.page !== 'setup' && client && !client.address && <p className="notice">The testnet contract is not set up here yet.</p>}
        {view.page === 'item' && client?.address && <Item client={client} tag={view.tag} open={open} />}
        {view.page === 'case' && client?.address && (
          <CaseView key={`${client.address}:${view.orderId}`} client={client} {...view} back={() => setView({ page: 'home' })} />
        )}
      </main>
      <footer>
        {mode === 'sandbox'
          ? 'Practice mode runs the real contract on a private chain inside this page. Nothing is sent anywhere.'
          : <>Live on Sepolia{client?.address && <>, contract <a href={`${SEPOLIA.explorer}/address/${client.address}`} target="_blank" rel="noreferrer">{client.address.slice(0, 10)}…</a></>}. Test ETH has no value.</>}
        {' '}Rupee amounts are labels for the demo.
      </footer>
    </>
  )
}

function Home({ client, mode, busy, needsSetup, begin, open, setup }) {
  const [orders, setOrders] = useState([])
  useEffect(() => {
    if (client?.address && !busy) client.listOrders().then(setOrders).catch(() => setOrders([]))
  }, [client, busy])
  const stories = STORIES.filter((s) => mode === 'sandbox' || !s.sandboxOnly)
  return (
    <>
      <section className="intro">
        <h1>A return comes back broken. Who pays?</h1>
        <p>
          Today the marketplace decides, even when its own warehouse did it. Here the buyer's money sits in escrow, everyone who
          touches the parcel puts up a bond, and every handover is signed. The bond of whoever broke it pays.
        </p>
      </section>
      {needsSetup ? (
        <section className="notice">
          <h2>{client.address ? 'Run a case on the testnet' : 'The testnet contract is not set up here yet'}</h2>
          <p>You need a throwaway test account with a little free test ETH. Practice mode needs nothing.</p>
          <button className="go" onClick={setup}>Set up a test account</button>
        </section>
      ) : (
        <section aria-label="Pick a case">
          <h2>Pick a case</h2>
          <ul className="stories">
            {stories.map((s) => (
              <li key={s.id}>
                <button disabled={!client || Boolean(busy)} onClick={() => begin(s)}>
                  <strong>{s.title}</strong>
                  <span>{s.blurb}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {orders.length > 0 && (
        <section>
          <h2>Orders on this contract</h2>
          <ul className="orders">
            {orders.map((o) => (
              <li key={o.id}><button className="plain" onClick={() => open(o.id)}>Order {o.id}</button> {STATUS[o.status]}, {o.nextLeg} of 6 handovers</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
