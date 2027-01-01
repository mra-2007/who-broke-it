import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Wallet, formatEther, isAddress, parseEther } from 'ethers'
import { CODE, Client, explainError } from './chain/client.js'
import { SEPOLIA, sandboxProvider, sepoliaProvider } from './chain/network.js'
import { CONDITION, NORMAL_WEIGHT, PARTY, S } from './domain.js'
import { saveEvidence } from './chain/evidence.js'
import { CaseView } from './ui/CaseView.jsx'
import { CodePage } from './ui/CodePage.jsx'
import { Live } from './ui/Live.jsx'
import { Opening } from './ui/Progress.jsx'
import { Item } from './ui/Item.jsx'
import { Cheat } from './ui/Cheat.jsx'
import { Companies } from './ui/Companies.jsx'
import { Dashboard } from './ui/Dashboard.jsx'
import { Guide } from './ui/Guide.jsx'
import { Home } from './ui/Home.jsx'
import { RolePage } from './ui/RolePage.jsx'
import { Setup } from './ui/Setup.jsx'
import { calm } from './scene/writing.jsx'
import { createOffers } from './offers.js'
import { realOrder } from './realOrders.js'
import { ROLES } from './roles.js'

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(`wbi.${k}`)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(`wbi.${k}`, JSON.stringify(v)) } catch { /* private mode */ } },
}

const LIVE = 'live', PRACTICE = 'practice'
/**
 * Every page has a link: `#live/seller`, `#practice/cheat`. `#live/order/5` and `#live/item/0x…` can
 * be shared. Practice orders exist only in this tab.
 */
function readLink() {
  const [first, page, value] = location.hash.slice(1).split('/')
  const mode = first === LIVE ? LIVE : PRACTICE
  const orderId = /^[1-9]\d{0,9}$/.test(value) ? Number(value) : null
  if (page === 'code' && orderId) return { mode, view: { page, orderId } }
  if (page === 'order' && orderId) return { mode, view: { page: 'case', orderId } }
  if (page === 'item' && isAddress(value)) return { mode, view: { page: 'item', tag: value } }
  if (ROLES.some((r) => r.id === page)) return { mode, view: { page: 'role', role: page, orderId } }
  if (['cheat', 'setup', 'dashboard', 'companies'].includes(page)) return { mode, view: { page } }
  return { mode, view: { page: 'home' } }
}
function linkTo(mode, view) {
  const path = { case: `order/${view.orderId}`, code: `code/${view.orderId}`, item: `item/${view.tag}`, role: [view.role, view.orderId].filter(Boolean).join('/'), home: '' }[view.page] ?? view.page
  if (mode === PRACTICE && !path) return '#'
  return `#${mode}${path && '/'}${path}`
}

/** What only this browser knows: which story and chip belong to an order, and half-signed scans. */
function openBook(client) {
  const passkey = { get: () => store.get('passkey'), set: (k) => store.set('passkey', k) }
  if (client.sandbox) {
    const memory = {}
    return {
      passkey,
      couriers: { save: () => {} },
      recall: (id) => memory[id] ?? null,
      remember: (id, entry) => { memory[id] = entry },
      expect: () => {},
      find: () => {},
      offers: createOffers({ get: (k) => memory[k], set: (k, v) => { memory[k] = v } }),
    }
  }
  const at = (id) => `${client.address}:${id}`
  return {
    passkey,
    couriers: { save: (list) => store.set(`couriers.${client.address}`, list) },
    recall: (id) => store.get('cases.live')?.[at(id)] ?? null,
    remember: (id, entry) => store.set('cases.live', { ...store.get('cases.live'), [at(id)]: entry }),
    expect: (entry) => store.set(`expected.${client.address}`, entry),
    /** Recognises an order by its chip, if the page closed before the order had a number. */
    find(orders) {
      const entry = store.get(`expected.${client.address}`)
      const order = entry && orders.find((o) => o.tag === client.makeChip(entry.chip).address)
      if (order && !this.recall(order.id)) this.remember(order.id, entry)
    },
    offers: createOffers({ get: (k) => store.get(`${k}.${client.address}`), set: (k, v) => store.set(`${k}.${client.address}`, v) }),
  }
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
  const published = await fetch('./deployment.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({}))
  const own = store.get('deployment')
  const deployment = [own, published].find((d) => d?.address && d.code === CODE)
  const client = new Client({ provider, address: deployment?.address ?? null, operatorKey: store.get('operator') })
  if (client.canAct) {
    for (const c of store.get(`couriers.${client.address}`) ?? []) {
      client.addInsured(c)
      if (c.active) client.useCourier(c.address)
    }
  }
  return client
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

/** Says plainly that this is the real testnet, and what to do next. */
function LiveBar({ client, failed, setup, run }) {
  const [balance, setBalance] = useState(null)
  useEffect(() => {
    setBalance(null)
    if (!client?.operator) return
    let on = true
    const read = () => client.provider.getBalance(client.operator.address).then((b) => on && setBalance(b), () => {})
    read()
    const timer = setInterval(read, 15_000)
    return () => { on = false; clearInterval(timer) }
  }, [client])
  const ready = client?.canAct
  return (
    <div className="live-bar" role="status">
      <p><b>You are on the Sepolia testnet.</b>{' '}
        {failed ? 'It is not answering right now.'
          : !client ? 'Connecting…'
            : !ready ? 'This browser has no test account yet, so it can only look.'
              : balance === null ? 'Your test account is ready.'
                : balance === 0n ? 'Your test account has no test ETH yet.'
                  : `Your test account has ${Number(formatEther(balance)).toFixed(4)} test ETH.`}</p>
      {client && (ready && balance !== 0n ? run && <button onClick={run}>Run a guided case</button> : setup && <button onClick={setup}>{ready ? 'Get free test ETH' : 'Set up a test account'}</button>)}
    </div>
  )
}

export function App() {
  const [mode, setMode] = useState(() => readLink().mode)
  const [client, setClient] = useState(null)
  const [view, setView] = useState(() => readLink().view)
  const [busy, setBusy] = useState('Starting the practice chain')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState(null)
  const [orders, setOrders] = useState([])
  // The opening plays on the first visit, and again when somebody asks. The number restarts it.
  const [opening, setOpening] = useState(() => (readLink().view.page === 'home' && !store.get('opened') ? 1 : 0))
  const generation = useRef(0)
  const book = useMemo(() => (client ? openBook(client) : null), [client])

  const connect = useCallback(async (next) => {
    const mine = ++generation.current
    setClient(null)
    setError(null)
    setBusy(next === LIVE ? 'Connecting to Sepolia' : 'Starting the practice chain')
    try {
      const c = await (next === LIVE ? startLive() : startSandbox())
      if (mine === generation.current) setClient(c)
    } catch (e) {
      if (mine === generation.current) setError(explainError(e))
    } finally {
      if (mine === generation.current) setBusy(null)
    }
  }, [])

  useEffect(() => { connect(mode) }, [mode, connect])
  useEffect(() => {
    const follow = () => { const next = readLink(); setMode(next.mode); setView(next.view) }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    if (view.page === 'home' && client?.address) client.listOrders(6).then(setOrders, () => setOrders([]))
    else setOrders([])
  }, [view, client])

  /** Opens a page and gives it its own step in the browser's history. */
  const go = (next, nextMode = mode) => {
    const swap = () => {
      setOpening(0)
      history.pushState(null, '', linkTo(nextMode, next))
      setError(null)
      setMode(nextMode)
      setView(next)
      scrollTo(0, 0)
    }
    if (!document.startViewTransition || calm()) return swap()
    // One page fades into the next. A second click may cut this short, which is fine.
    const change = document.startViewTransition(() => flushSync(swap))
    for (const step of [change.ready, change.finished]) step.catch(() => {})
  }
  const home = () => go({ page: 'home' })
  /** The testnet has its own start page. */
  const goLive = () => go({ page: 'home' }, LIVE)
  const enter = (role, orderId = null) => go({ page: 'role', role, orderId })
  const open = (orderId) => go({ page: 'case', orderId })
  const setup = () => go({ page: 'setup' }, LIVE)

  const begin = (story) => alone(() => start(story))
  /** Pays for an order that was listed, if the page was closed before the buyer paid. */
  const resume = (orderId) => alone(() => openCase(async () => {
    setBusy('Paying into escrow')
    // The payment may already be on its way from before the page was closed.
    const unpaid = async () => Number((await client.reader.getOrder(orderId)).status) === S.Listed
    if (await unpaid()) await client.buy(orderId).catch(async (e) => {
      // A refusal can come before the block that holds the first payment, so give that block time to arrive.
      for (let i = 0; i < 10 && await unpaid(); i++) await new Promise((r) => setTimeout(r, 3000))
      if (await unpaid()) throw e
    })
    return orderId
  }))
  async function alone(job) {
    // Two starts at once would both count on the same deposits, also from two tabs.
    if (!navigator.locks) return job()
    await navigator.locks.request(`wbi.start.${client.sandbox ? client.address : LIVE}`, { ifAvailable: true }, (lock) =>
      lock ? job() : setError('A case is already being started in this browser. Wait for that one to open.'))
  }
  async function openCase(job) {
    setError(null)
    setStarting(true)
    try {
      open(await job())
    } catch (e) {
      setError(explainError(e))
    } finally {
      setBusy(null)
      setStarting(false)
    }
  }
  const start = (story) => openCase(async () => {
    setBusy('Preparing the demo accounts')
    await client.prepareCast(setBusy)
    const seeded = story.seedCourierRecord && client.sandbox && !client.seeded
    if (seeded) {
      setBusy(`Adding one earlier damaged parcel to the courier's record${client.isInsured(client.roles[PARTY.Courier].address) ? '. Your device asks for two extra signatures' : ''}`)
      await seedCourierRecord(client)
      client.seeded = true
    }
    const chip = `${story.id}:${Date.now()}`
    // The chain does not know about stories, so this browser remembers which one it is.
    book.expect({ story: story.id, chip }) // in case the page closes before the listing is confirmed
    const { orderId } = await client.openOrder(chip, { onStep: setBusy, onListed: (id) => book.remember(id, { story: story.id, chip }) })
    return orderId
  })

  const needsSetup = mode === LIVE && client && !client.canAct
  const onRole = view.page === 'role'
  const tab = (active) => (active ? 'page' : undefined)
  return (
    <>
      <div className="head">
      <header className="top">
        <button className="logo" onClick={home}>Who broke it?</button>
        <nav aria-label="Pages">
          {ROLES.map((r) => <button key={r.id} aria-current={tab(onRole && view.role === r.id)} onClick={() => enter(r.id)}>{r.name}</button>)}
          <button aria-current={tab(view.page === 'cheat')} onClick={() => go({ page: 'cheat' })}>Try to cheat</button>
          <button aria-current={tab(['dashboard', 'companies'].includes(view.page))} onClick={() => go({ page: 'dashboard' })}>Dashboard</button>
        </nav>
        <div className="tools">
          <div className="net" role="group" aria-label="Network">
            <button aria-pressed={mode === PRACTICE} onClick={() => mode === LIVE && go(onRole ? { ...view, orderId: null } : { page: 'home' }, PRACTICE)}>Practice</button>
            <button aria-pressed={mode === LIVE} onClick={() => mode === PRACTICE && goLive()}>Sepolia testnet</button>
          </div>
          <Guide page={onRole ? view.role : view.page === 'home' && mode === LIVE ? 'live' : view.page} seen={store.get('guided')} onSeen={() => store.set('guided', true)} />
        </div>
      </header>
      {mode === LIVE && (
        <LiveBar client={client} failed={Boolean(error) && !client} setup={['setup', 'home'].includes(view.page) ? null : setup}
          run={view.page === 'home' ? null : goLive} />
      )}
      </div>
      <main>
        {(error || busy) && (
          <div className="toast">
            {error && <p className="error" role="alert">{error} <button className="plain" onClick={() => (client ? setError(null) : connect(mode))}>{client ? 'Dismiss' : 'Try again'}</button></p>}
            {busy && starting && mode === LIVE && <Opening at={busy} />}
            {busy && !(starting && mode === LIVE) && !(mode === LIVE && view.page === 'home') && view.page !== 'cheat' && <p className="busy" role="status">{busy}…</p>}
          </div>
        )}
        {view.page === 'home' && mode === LIVE && (
          <Live client={client} book={book} busy={busy} begin={begin} resume={resume} open={open} enter={enter} setup={setup} practice={() => go({ page: 'home' }, PRACTICE)} />
        )}
        {view.page === 'home' && mode === PRACTICE && (
          <Home ready={Boolean(client) && !busy} orders={orders} begin={begin} open={open} enter={enter} cheat={() => go({ page: 'cheat' })} dashboard={() => go({ page: 'dashboard' })} companies={() => go({ page: 'companies' })} opening={opening} onOpened={() => store.set('opened', true)} />
        )}
        {view.page === 'cheat' && <Cheat start={startSandbox} />}
        {view.page === 'dashboard' && <Dashboard client={client} companies={() => go({ page: 'companies' })} />}
        {view.page === 'companies' && <Companies start={startSandbox} dashboard={() => go({ page: 'dashboard' })} />}
        {view.page === 'setup' && mode === LIVE && client && (
          <Setup client={client} store={store} reconnect={() => connect(LIVE)} done={home} />
        )}
        {onRole && needsSetup && (
          <div className="page"><h1>Sign in with a key</h1><p className="say">There is no email or password here. On the testnet you act with a throwaway test account that lives in this browser.</p>
            <div className="row"><button data-guide="signin" className="go" onClick={setup}>Set up a test account</button><button onClick={() => go(view, PRACTICE)}>Practice without one</button></div></div>
        )}
        {onRole && client?.canAct && <RolePage key={`${mode}${view.role}${view.orderId}${client.address}`} client={client} book={book} role={view.role} orderId={view.orderId} enter={enter} open={open} />}
        {['item', 'case', 'code'].includes(view.page) && client && !client.address && <div className="page"><p className="notice">The testnet contract is not set up here yet.</p></div>}
        {view.page === 'code' && client?.address && <CodePage client={client} orderId={view.orderId} />}
        {view.page === 'item' && client?.address && <Item client={client} tag={view.tag} open={open} />}
        {view.page === 'case' && client?.address && (
          <CaseView key={`${client.address}:${view.orderId}`} client={client} orderId={view.orderId} {...(book.recall(view.orderId) ?? { story: realOrder(client, view.orderId)?.story })} back={() => history.back()} again={home} />
        )}
      </main>
      <footer>
        {mode === PRACTICE
          ? 'Practice mode runs the real contract on a private chain inside this page. Nothing is sent anywhere.'
          : <>Live on Sepolia{client?.address && <>, contract <a href={`${SEPOLIA.explorer}/address/${client.address}`} target="_blank" rel="noreferrer">{client.address.slice(0, 10)}…</a></>}. Test ETH has no value. <button className="plain" onClick={setup}>Set up</button></>}
        {' '}Rupee amounts are labels for the demo.
        {view.page === 'home' && mode === PRACTICE && <> <button className="plain" onClick={() => { scrollTo(0, 0); setOpening(opening + 1) }}>Play the opening again</button></>}
      </footer>
    </>
  )
}
