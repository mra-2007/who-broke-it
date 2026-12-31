import { useCallback, useEffect, useState } from 'react'
import { explainError } from '../chain/client.js'
import { CONDITIONS, LEG_NAMES, NORMAL_WEIGHT, PARTY, PRICE_WEI, RETURN_WINDOW, ROUTE, S, STATUS, holderAt, partyName, rupees } from '../domain.js'
import { JURY, acceptAll, acceptAndKeep, acceptOffer, makeOffer, nextTask } from '../offers.js'
import { shareAfter } from '../risk.js'
import { ROLES } from '../roles.js'
import { Clock, Drift, Scribble, Tick } from './motion.jsx'
import { Label, Mini, Stage } from './Stage.jsx'
import { Fingerprint } from './Fingerprint.jsx'
import { Jury, Report, Settle } from './Desk.jsx'
import { Count, Payday, ScanForm, ScanSummary, Signatures, useEvidence } from './parts.jsx'

const roleOf = (who) => (who === JURY ? ROLES.at(-1) : ROLES[who])

/** One person's page: their money, what waits for them, and the desk where they do it. */
export function RolePage({ role: roleId, orderId, client, book, enter, open }) {
  const role = ROLES.find((r) => r.id === roleId)
  const me = role.party ?? JURY
  const [state, setState] = useState(null)
  const [picked, setPicked] = useState(orderId ?? null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [last, setLast] = useState(null) // the order this person just worked on
  const [note, setNote] = useState(null)

  const refresh = useCallback(async () => {
    const [listed, now, account] = await Promise.all([
      client.listOrders(20), client.now(), role.party === null ? null : client.loadAccount(client.roles[role.party].address),
    ])
    const mine = listed.filter((o) => o.parties[PARTY.Seller] === client.roles[PARTY.Seller].address && book.recall(o.id)?.chip)
    setState({ account, orders: mine.map((order) => ({ order, task: nextTask(order, book.offers.get(order), now) })) })
  }, [client, book, role])
  useEffect(() => {
    refresh().catch((e) => setError(explainError(e)))
    if (client.sandbox) return
    const timer = setInterval(() => refresh().catch(() => {}), 20_000)
    return () => clearInterval(timer)
  }, [refresh, client])

  const act = async (label, job, id = null) => {
    setBusy(label)
    setError(null)
    setNote(null)
    try {
      const result = await job()
      await refresh()
      const order = id ?? result?.orderId ?? null
      setLast(order)
      setPicked(null)
      return true
    } catch (e) {
      setError(explainError(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  if (!state) return <div className="page"><p className={error ? 'error' : 'busy'} role="status">{error ?? 'Reading your orders from the chain…'}</p></div>

  const waiting = state.orders.filter(({ task }) => task && (task.who === me || (task.kind === 'expired' && me !== JURY)) && task.kind !== 'buy')
  const others = state.orders.filter((o) => !waiting.includes(o) && !(o.task?.kind === 'buy' && me === PARTY.Buyer))
  const forSale = state.orders.filter(({ task }) => task?.kind === 'buy')
  const current = waiting.find(({ order }) => order.id === picked) ?? waiting[0]
  const after = last && state.orders.find(({ order }) => order.id === last)
  const wallet = role.party === null ? null : client.roles[role.party]

  // Only offers that report nothing new. A parcel that got worse deserves its own look.
  const clean = waiting.filter(({ order, task }) => task.kind === 'answer' && book.offers.get(order).scan.condition === order.condition)
  const van = clean.filter(({ order }) => order.nextLeg === clean[0].order.nextLeg)
  const signVan = () => act('Signing them all', async () => {
    const { recorded, gasUsed } = await acceptAll(client, van.map(({ order }) => ({
      orderId: order.id, offer: book.offers.get(order), party: me, chip: client.makeChip(book.recall(order.id).chip),
    })))
    setNote(`${recorded.length} of ${van.length} handovers recorded in one transaction, ${Math.round(Number(gasUsed) / van.length).toLocaleString('en-IN')} gas each.`)
  })

  const list = () => act('Locking your bond and listing the item', async () => {
    await client.prepareCast()
    const chip = `shop:${Date.now()}`
    const listed = await client.list(chip)
    book.remember(listed.orderId, { story: null, chip })
    return listed
  })
  const buy = (id) => act('Paying into escrow', async () => {
    await client.prepareCast()
    return client.buy(id)
  }, id)

  const scene = current?.order ?? after?.order ?? null
  const hurt = Boolean(scene) && (scene.condition > 1 || scene.status === S.Disputed)
  const money = state.account && (
          <dl className="money">
            <div><dt>Free</dt><dd><Count value={Number(state.account.available)} show={(n) => rupees(BigInt(n))} /><Drift value={Number(state.account.available)} show={(n) => rupees(BigInt(n))} /></dd></div>
            <div><dt>Locked as deposit</dt><dd><Count value={Number(state.account.locked)} show={(n) => rupees(BigInt(n))} /><Drift value={Number(state.account.locked)} show={(n) => rupees(BigInt(n))} /></dd></div>
            {me !== PARTY.Buyer && <div><dt>Track record</dt><dd>{state.account.blame.toFixed(1)} <small>lost of {state.account.handled}</small></dd></div>}
          </dl>
        )
  const listing = me === PARTY.Seller && (
        <section className="listing">
          <div className="product"><img src="./samples/cup.jpg" alt="Red cup and saucer" /><b className="price-tag">{rupees(PRICE_WEI)}</b></div>
          <div>
            <h2>Cup and saucer</h2>
            <p>Listing it locks {rupees((PRICE_WEI * 115n) / 100n)} of your money until the order closes, so a buyer can always be refunded.</p>
            <button data-guide="list" className="go" disabled={Boolean(busy)} onClick={list}>{busy ?? 'List this item'}</button>
          </div>
        </section>
  )
  return (
    <div className="page role-page">
      <Stage title={role.name} at={scene ? holderAt(scene.nextLeg) : role.party ?? PARTY.Warehouse} bad={hurt ? [holderAt(scene.nextLeg)] : []} mode={hurt ? 'broken' : 'whole'} scan={Boolean(busy)} foot={money}>
        <p className="say">{role.pitch}</p>
      </Stage>

      {error && <p className="error" role="alert">{error}</p>}
      {note && <div className="baton" role="status"><p><Tick /><b>Done.</b> {note}</p></div>}
      {after?.task && after.task.who !== me && (
        <div className="baton" role="status">
          <p><Tick /><b>Done.</b> Order {last} now waits for the {roleOf(after.task.who).name.toLowerCase()}.</p>
          <button data-guide="next" className="go" onClick={() => enter(roleOf(after.task.who).id, last)}>Go to the {roleOf(after.task.who).name.toLowerCase()} page</button>
        </div>
      )}
      {after?.task?.who === me && <div className="baton" role="status"><p><Tick /><b>Recorded on the chain.</b> Order {last} is with you now.</p><Scribble i={me} /></div>}
      {after && !after.task && (
        <div className="baton" role="status"><p><Tick /><b>Order {last} is closed.</b> Everyone has been paid.</p><button data-guide="paid" className="go" onClick={() => open(last)}>See who paid</button></div>
      )}

      {!current && listing}
      {me === PARTY.Buyer && forSale.length > 0 && (
        <section>
          <h2>Shop</h2>
          <ul className="shop">
            {forSale.map(({ order }) => (
              <li key={order.id}>
                <div className="product"><img src="./samples/cup.jpg" alt="Red cup and saucer" /><b className="price-tag">{rupees(order.price)}</b></div>
                <div><h3>Cup and saucer</h3><p>{CONDITIONS[order.condition].name === 'Perfect' ? 'New' : CONDITIONS[order.condition].name}, sold by {order.parties[0].slice(0, 8)}…</p>
                  <button data-guide="buy" className="go" disabled={Boolean(busy)} onClick={() => buy(order.id)}>{busy ?? `Pay ${rupees(order.price)} into escrow`}</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {van.length > 1 && (
        <section className="van">
          <div><h2>{van.length} parcels at once</h2>
            <p>Orders {van.map(({ order }) => order.id).join(', ')} are signed with nothing new to report. If you have checked them all, send them together. It costs less than one by one.</p></div>
          <button className="go" disabled={Boolean(busy)} onClick={signVan}>{busy ?? `Sign all ${van.length}`}</button>
        </section>
      )}

      <div className="work">
        <section className="queue">
          {waiting.length > 0 && (
            <>
              <h2>Waiting for you</h2>
              <ul>
                {waiting.map(({ order, task }) => (
                  <li key={order.id}><button aria-pressed={order === current.order} onClick={() => setPicked(order.id)}><b>Order {order.id}</b><span>{task.text}</span></button></li>
                ))}
              </ul>
            </>
          )}
          {wallet ? <Label kind={me === PARTY.Courier && client.isInsured(wallet.address) ? 'Signs with a fingerprint' : 'Signed in with this key'} name={role.name} code={wallet.address} /> : <Label kind="Five jurors in the pool" name="Three are drawn" code={client.jurors[0].address} />}
        </section>
        {current && (
          <Work key={`${current.order.id}-${current.task.kind}-${current.order.nextLeg}-${current.order.status}`}
            client={client} book={book} me={me} role={role} id={current.order.id} task={current.task} act={act} busy={busy} open={open} />
        )}
        {others.length > 0 && (
          <section className="tickets" data-below={Boolean(current)}>
            <h2>{current ? 'Other orders' : 'Your orders'}</h2>
            <ul>
              {others.map(({ order, task }) => (
                <li key={order.id} data-closed={!task}>
                  <button className="plain number" onClick={() => open(order.id)}>Order {order.id}</button>
                  <Mini at={holderAt(order.nextLeg)} bad={order.condition > 0} back={order.nextLeg > 3} />
                  <p>{task ? <button className="plain" data-guide="elsewhere" onClick={() => enter(roleOf(task.who).id, order.id)}>Waits for the {roleOf(task.who).name.toLowerCase()}</button> : STATUS[order.status]}
                    {me === PARTY.Seller && order.status === S.Listed && <> <button className="plain" disabled={Boolean(busy)} onClick={() => act('Taking it off sale', () => client.cancel(order.id), null)}>Take off sale</button></>}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!others.length && !current && (
          <section className="how">
            <h2>How it works for you</h2>
            <ol>{role.steps.map((text) => <li key={text}>{text}</li>)}</ol>
            {me !== PARTY.Seller && !forSale.length && <button data-guide="empty" onClick={() => enter('seller')}>List an item as the seller</button>}
          </section>
        )}
      </div>
      {me === PARTY.Courier && <Fingerprint client={client} book={book} act={act} busy={busy} />}
      {current && listing}
    </div>
  )
}

/** The desk for one order. It loads the whole case first, because the AI check needs its history. */
function Work({ client, book, me, id, task, act, busy, open }) {
  const [order, setOrder] = useState(null)
  const [reporting, setReporting] = useState(false)
  const [error, setError] = useState(null)
  const load = useCallback(() => client.loadCase(id).then(setOrder, (e) => setError(explainError(e))), [client, id])
  useEffect(() => { load() }, [load])
  if (!order) return <section className="panel desk"><p role="status">{error ?? 'Opening the order…'}</p></section>

  const chip = client.makeChip(book.recall(id).chip)
  const run = (label, job) => act(label, job, id)
  const shared = { order, client, chip, act: run, busy, me, book }
  if (task.kind === 'jury') {
    // A draw leaves the order with the jury, so this desk reloads instead of being replaced.
    const stay = async (label, job) => { const ok = await run(label, job); await load(); return ok }
    return <Jury {...shared} act={stay} />
  }
  const canReport = ['offer', 'answer', 'choose', 'accept'].includes(task.kind) && order.nextLeg > 0
  return (
    <section className="panel desk">
      {reporting ? <Report {...shared} as={me} />
        : task.kind === 'offer' ? <Offer {...shared} />
          : task.kind === 'answer' ? <Answer {...shared} />
            : task.kind === 'choose' ? <Choose {...shared} />
              : <Settle {...shared} step={{ by: me }} expired={task.kind === 'expired'} />}
      <div className="row">
        {canReport && <button className="plain" onClick={() => setReporting(!reporting)}>{reporting ? 'Go back' : 'Something is wrong with the item'}</button>}
        <button className="plain" onClick={() => open(id)}>See the full case</button>
      </div>
    </section>
  )
}

/** One side signs what it sees. The other side then finds it on its own page. */
function Offer({ order, client, me, book, act, busy, instead = null }) {
  const leg = order.nextLeg
  const other = ROUTE[leg].find((p) => p !== me)
  const [scan, setScan] = useState({
    condition: order.condition, sealIntact: true, opened: false, weightGrams: order.weightGrams || NORMAL_WEIGHT,
    ...instead,
  })
  const evidence = useEvidence(order, null)
  const sign = () => act('Signing', async () => {
    const offer = await makeOffer(client, { orderId: order.id, leg, scan: { ...scan, evidence: evidence.save() }, party: me })
    book.offers.put(order.id, offer)
  })
  return (
    <>
      <h2>{instead ? 'Say what you see' : LEG_NAMES[leg]}</h2>
      <ScanForm order={order} leg={leg} scan={scan} onChange={setScan} evidence={evidence} legend={`What do you see before it goes ${ROUTE[leg][0] === me ? `to the ${partyName(other).toLowerCase()}` : 'to you'}?`} />
      <Signatures leg={leg} signed={ROUTE[leg].map((p) => p === me && Boolean(busy))} />
      {me === PARTY.Courier && client.isInsured(order.courier) && <Prompt />}
      <button data-guide="offer" className="go" disabled={Boolean(busy) || evidence.pending} onClick={sign}>{busy ?? (evidence.pending ? 'Checking the photo' : 'Sign what I see')}</button>
      <p>Your signature costs nothing. Nothing goes on the chain until the {partyName(other).toLowerCase()} signs the same thing.</p>
    </>
  )
}

/** The other side of the handover: sign the same scan, or answer with a different one. */
function Answer({ order, client, chip, me, book, act, busy }) {
  const [disagree, setDisagree] = useState(false)
  const offer = book.offers.get(order)
  if (!offer) return null
  const { leg } = offer
  const them = partyName(offer.by).toLowerCase()
  if (disagree) {
    return <><Offer {...{ order, client, me, book, act, busy }} instead={{ sealIntact: offer.scan.sealIntact, opened: offer.scan.opened, weightGrams: offer.scan.weightGrams, condition: Number(offer.scan.condition) }} /><button className="plain" onClick={() => setDisagree(false)}>Go back to the {them}'s scan</button></>
  }
  const signed = ROUTE[leg].map((p) => p === offer.by || Boolean(busy))
  return (
    <>
      <h2>The {them} signed this</h2>
      <ScanSummary scan={offer.scan} />
      <Signatures leg={leg} signed={[...signed, Boolean(busy)]} />
      {ROUTE[leg][1] === me && me !== PARTY.Buyer && <Risk order={order} scan={offer.scan} me={me} />}
      {me === PARTY.Courier && leg === 2 && offer.scan.opened && Number(offer.scan.condition) > order.condition && (
        <p className="warn">Signing this means you accept all of the damage. If the box was sealed the whole time you had it, report it instead, and the jury can share the loss.</p>
      )}
      {leg === 2 && Number(offer.scan.condition) === order.condition && order.liabilityBps.every((b) => b === 0) && <Payday order={order} opened={offer.scan.opened} />}
      <p className="say">{ROUTE[leg][1] === me ? 'Once you sign, the item is your responsibility.' : `Sign only if you agree with what the ${them} saw.`}</p>
      {me === PARTY.Courier && client.isInsured(order.courier) && <Prompt />}
      <div className="row">
        <button data-guide="answer" className="go" disabled={Boolean(busy)} onClick={() => act('Signing and tapping the chip', () => acceptOffer(client, { orderId: order.id, offer, party: me, chip }))}>{busy ?? 'I see the same, sign'}</button>
        <button disabled={Boolean(busy)} onClick={() => setDisagree(true)}>I see something else</button>
      </div>
      {leg === 2 && me === PARTY.Buyer && offer.scan.opened && order.liabilityBps.every((b) => b === 0) && Number(offer.scan.condition) === order.condition && (
        <div className="keep">
          <p><b>Already sure?</b> You can sign and keep it in one step. The seller gets 100% now, and everyone's deposit is free again. <strong>You give up the 7 days to return it.</strong></p>
          <button disabled={Boolean(busy)} onClick={() => act('Signing and paying everyone', () => acceptAndKeep(client, { orderId: order.id, offer, party: me, chip }, order.dispute.round))}>Sign, keep it, no returns</button>
        </div>
      )}
      <p>The item's chip signs too, so a copied label does not work. The chip is simulated in this demo.</p>
    </>
  )
}

const Prompt = () => <p>Your device will ask for your fingerprint, face or PIN.</p>

/** What a firm takes on by signing, from the same formula as the contract. */
function Risk({ order, scan, me }) {
  const share = shareAfter(order, scan, me)
  const loss = (order.price * 6n) / 10n
  return (
    <div className="risk">
      <b><Count value={Number((loss * BigInt(Math.round(share * 1e4))) / 10000n)} show={(n) => rupees(BigInt(n))} /></b>
      <p>{scan.opened
        ? 'is your risk for damage from before you. The box was opened, so you only answer for what happens next.'
        : share === 0
        ? 'is your risk for damage from before you. The seal or the weight already changed, and that points to somebody else.'
        : share === 1
        ? 'is what you would pay if the cup is broken inside. The seal or the weight changed while you had it before.'
        : `of a ${rupees(loss)} loss would be yours if the cup turns out broken inside and nobody can say when. Open the box together before you sign, and it is ₹0.`}</p>
    </div>
  )
}

function Choose(props) {
  const [back, setBack] = useState(false)
  if (back) return <><Offer {...props} /><button className="plain" onClick={() => setBack(false)}>I changed my mind</button></>
  return (
    <>
      <h2>Your cup is here</h2>
      <Clock now={props.order.now} deadline={props.order.deadline} span={RETURN_WINDOW}>
        You have until {new Date(props.order.deadline * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })} to send it back. The rest of the seller's money stays locked until then.
      </Clock>
      <div className="row">
        <button data-guide="choose" className="go" disabled={Boolean(props.busy)} onClick={() => props.act('Paying everyone', () => props.client.close(props.order, props.me))}>{props.busy ?? 'Keep it'}</button>
        <button disabled={Boolean(props.busy)} onClick={() => setBack(true)}>Send it back</button>
      </div>
    </>
  )
}
