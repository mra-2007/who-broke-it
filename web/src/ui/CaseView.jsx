import { useCallback, useEffect, useState } from 'react'
import { formatEther } from 'ethers'
import { explainError } from '../chain/client.js'
import { SEPOLIA } from '../chain/network.js'
import { readEvidence } from '../chain/evidence.js'
import { CONDITIONS, LEG_NAMES, LEG_TIMEOUT, RETURN_WINDOW, holderAt, PARTIES, PARTY, S, partyName, rupees, wholeRupees, seen } from '../domain.js'
import { STORIES, stepsDone } from '../stories.js'
import { Route } from './Route.jsx'
import { Detective } from './Detective.jsx'
import { CaseFile } from './CaseFile.jsx'
import { Claim } from './Claim.jsx'
import { Desk } from './Desk.jsx'
import { NextBar } from './Progress.jsx'
import { Count, Freshness, useSurprise } from './parts.jsx'
import { Clock, Payments } from './motion.jsx'
import { ItemLabel } from './Item.jsx'

export function CaseView({ client, orderId, story: storyId, chip, back, again }) {
  const [order, setOrder] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [skipped, setSkipped] = useState(false)
  const [imports, setImports] = useState(0) // remounts what reads local evidence

  const refresh = useCallback(async () => {
    const next = await client.loadCase(orderId)
    if (!next) throw new Error('This order does not exist.')
    setOrder(next)
  }, [client, orderId])

  useEffect(() => { refresh().catch((e) => setError(explainError(e))) }, [refresh])

  /** Runs one action, then reloads the order from the chain. */
  const act = async (label, job) => {
    setBusy(label)
    setError(null)
    try {
      await job()
      await refresh()
      return true
    } catch (e) {
      setError(explainError(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  if (!order) return <div className="page"><p className={error ? 'error' : 'busy'} role="status">{error ?? 'Reading the order from the chain…'}</p></div>

  const story = STORIES.find((s) => s.id === storyId)
  // After a page reload, a second handover shows that the draws were already done.
  const drawn = storyId === 'surprise' && order.history.filter((e) => e.name === 'HandedOver').length > 1
  const done = stepsDone(order.history, skipped || drawn)
  const step = story?.steps[done] ?? null
  const settled = order.status === S.Settled
  const mine = client.canAct && client.roles[PARTY.Seller].address === order.seller && chip
  const looking = !client.sandbox && !mine // somebody who checks the record
  return (
    <div className="page">
      <Route order={order} title={story?.title ?? `Order ${order.id}`} scan={Boolean(busy)}>
        <p>{story ? `Order ${order.id}, ` : ''}{rupees(order.price)} cup and saucer{story?.steps.length ? `, step ${Math.min(done + 1, story.steps.length)} of ${story.steps.length}` : ''}</p>
        <button className="plain" onClick={back}>Back</button>
      </Route>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="columns">
        <div>
          {order.status === S.Settled ? (
            <Outcome order={order} client={client} mine={mine} act={act} busy={busy} />
          ) : mine ? (
            <Desk key={`${done}-${order.status}-${imports}`} order={order} step={step} client={client} chip={client.makeChip(chip)} act={act} busy={busy} onSkip={() => setSkipped(true)} />
          ) : (
            <section className="panel"><h2>You are looking at someone else's order</h2><p>You can check everything here. Only the account that opened the order can act on it.</p></section>
          )}
          {looking && <Log client={client} order={order} live />}
          {order.dispute.round > 0 && !(mine && order.status === S.Disputed) && (
            <section className="panel"><h2>The evidence</h2><Claim key={imports} client={client} order={order} /></section>
          )}
          <Detective key={`d${imports}-${order.history.length}`} order={order} />
          {!looking && <Log client={client} order={order} live={!client.sandbox} />}
        </div>
        <aside>
          <Time order={order} />
          <Money order={order} />
          <Suspects order={order} />
          <Cost order={order} client={client} />
          <Passport order={order} live={!client.sandbox} />
          <CaseFile order={order} onOpened={() => setImports((n) => n + 1)} />
        </aside>
      </div>
      {(mine || settled) && <NextBar at={Math.min(done + 1, story?.steps.length || 1)} of={story?.steps.length ?? 0} label={order.status === S.Disputed && step?.do === 'verdict' ? 'Look at the evidence, then sign the verdict.' : step?.say ?? 'Choose what happens next.'} busy={busy} live={!client.sandbox} finished={settled ? whoPays(order) : null} again={again} />}
    </div>
  )
}

/** One line that says who carried the loss. */
function whoPays(order) {
  const names = order.history.find((e) => e.name === 'OrderSettled').args.paidByParty.flatMap((v, i) => (v > 0n ? [partyName(i)] : []))
  return names.length ? `${names.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${names.length > 1 ? 'pay' : 'pays'}.` : 'Nobody owes anything.'
}

function Outcome({ order, client, mine, act, busy }) {
  const settled = order.history.find((e) => e.name === 'OrderSettled')
  const kept = settled.args.buyerKeptItem
  const paid = settled.args.paidByParty.map((v, i) => ({ i, v })).filter(({ v }) => v > 0n)
  const [free, setFree] = useState(0n)
  useEffect(() => { client.reader.available(order.buyer).then(setFree) }, [client, order])
  const compensated = paid.reduce((sum, { v }) => sum + v, 0n)
  const buyerLoss = kept ? 0n : settled.args.paidByParty[PARTY.Buyer]
  // The price leaves the escrow, and whoever is at fault pays the person who lost.
  const loser = kept ? PARTY.Buyer : PARTY.Seller
  const payers = paid.filter(({ i }) => i !== PARTY.Buyer && i !== loser)
  const shown = wholeRupees(payers.map(({ v }) => v))
  const rows = [
    { from: 'Escrow', to: partyName(kept ? PARTY.Seller : PARTY.Buyer), amount: order.price - buyerLoss },
    { from: 'Escrow', to: 'Seller', amount: buyerLoss },
    ...payers.map(({ i }, n) => ({ from: `${partyName(i)}'s deposit`, to: partyName(loser), amount: shown[n] })),
  ].filter(({ amount }) => amount > 0n)
  return (
    <section className="panel outcome">
      <h2>{paid.length ? `${paid.map(({ i }) => partyName(i)).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${paid.length > 1 ? 'pay' : 'pays'}` : order.condition === 3 ? 'The buyer is refunded' : 'Nobody owes anything'}</h2>
      <Payments rows={rows} show={(v) => <Count value={Number(v)} show={(n) => rupees(BigInt(n))} />} />
      {!kept && !compensated && <p>{order.condition === 3 ? 'The seller is paid nothing, because the item was not what they sold.' : 'The seller has the item back.'}</p>}
      <p>No platform approved this. The contract paid it out of the money already locked.{!client.sandbox && <> <a href={`${SEPOLIA.explorer}/tx/${settled.hash}`} target="_blank" rel="noreferrer">See the payout on Etherscan</a></>}</p>
      {mine && free > 0n && (
        <button data-guide="withdraw" disabled={Boolean(busy)} onClick={() => act('Withdrawing', () => client.withdrawAll(PARTY.Buyer))}>
          {busy ?? `Withdraw the buyer's balance, ${rupees(free)}`}
        </button>
      )}
    </section>
  )
}

/** Whose turn it is, and how long they have. */
function Time({ order }) {
  if (![S.Outbound, S.Delivered, S.Returning, S.Returned, S.Disputed].includes(order.status)) return null
  const stopped = order.status === S.Disputed
  return (
    <section className="panel">
      <h2>{order.status === S.Delivered ? 'Return window' : 'The clock'}</h2>
      <Clock now={order.now} deadline={order.deadline} span={order.status === S.Delivered ? RETURN_WINDOW : LEG_TIMEOUT} stopped={stopped}>
        {stopped ? 'It runs on when the jury has decided.' : order.status === S.Delivered ? 'Then the seller is paid in full.' : `The ${partyName(holderAt(order.nextLeg)).toLowerCase()} has the item and must move it on.`}
      </Clock>
    </section>
  )
}

function Money({ order }) {
  const max = 10000
  return (
    <section className="panel">
      <h2>{order.status === S.Settled ? 'Final blame' : 'Blame so far'}</h2>
      <ul className="bars">
        {PARTIES.map((name, i) => {
          const bps = order.liabilityBps[i]
          return (
            <li key={name}>
              <span>{name}</span>
              <span className="bar"><i style={{ width: `${(bps / max) * 100}%` }} /></span>
              <span className="amount"><Count value={bps} show={(n) => rupees((order.price * BigInt(n)) / 10000n)} /></span>
            </li>
          )
        })}
      </ul>
      {order.status !== S.Settled && <p>{order.advanceBps ? `The seller already has ${order.advanceBps / 100}% of the price.` : 'The buyer\'s payment is locked in the contract.'}</p>}
    </section>
  )
}

/** Shows what happens if damage turns up that nobody could see. */
function Suspects({ order }) {
  if (order.status === S.Settled || order.status === S.Listed) return null
  const hasClue = order.clue < 4
  return (
    <section className="panel">
      <h2>If the inside is broken</h2>
      {hasClue ? (
        <p><strong>{partyName(order.clue)}</strong> is the suspect. The seal broke or the weight changed while they had it.</p>
      ) : order.suspects.every((i) => i === PARTY.Buyer) ? (
        <p>The box was opened and signed for at the door, so everyone before the buyer is cleared.</p>
      ) : (
        <>
          <p>The box was not opened while these people had it, so any of them could have done it. Their share follows their track record.</p>
          <ul className="shares">
            {order.suspects.filter((i) => i !== PARTY.Buyer).map((i) => (
              <li key={i}><strong>{(order.unknownShares[i] / 100).toFixed(0)}%</strong> {partyName(i)}, {order.records[i].blame.toFixed(1)} losses in {order.records[i].handled} {order.records[i].handled === 1 ? 'parcel' : 'parcels'}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function Cost({ order, client }) {
  const [cost, setCost] = useState(null)
  useEffect(() => { client.orderCost(order.history).then(setCost, () => {}) }, [client, order])
  if (!cost) return null
  return (
    <section className="panel">
      <h2>What it cost</h2>
      <dl>
        <dt>Transactions</dt><dd>{cost.transactions}</dd>
        <dt>Gas</dt><dd>{Number(cost.gas).toLocaleString('en-IN')}</dd>
        {!client.sandbox && <><dt>Network fee</dt><dd>{cost.fee > 0n && cost.fee < 10n ** 9n ? 'Less than 0.000000001' : Number(formatEther(cost.fee)).toFixed(9)} test ETH</dd></>}
      </dl>
      <p>Signing, photos and AI checks cost nothing.{client.sandbox ? ' Sepolia charges more gas for storage than this practice chain.' : ''}</p>
    </section>
  )
}

function Passport({ order, live }) {
  const { passport } = order
  const who = (a) => {
    const i = [order.seller, order.warehouse, order.courier, order.buyer].indexOf(a)
    return i < 0 ? `${a.slice(0, 8)}…` : partyName(i)
  }
  const condition = order.status === S.Settled ? passport.condition : order.condition
  return (
    <section className="panel">
      <h2>Item passport</h2>
      <dl>
        <dt>Chip</dt><dd><code>{order.tag.slice(0, 10)}…{order.tag.slice(-4)}</code></dd>
        <dt>First registered by</dt><dd>{who(passport.origin)}</dd>
        <dt>Owner</dt><dd>{who(passport.owner)}</dd>
        <dt>Condition</dt><dd>{CONDITIONS[condition].name}</dd>
      </dl>
      <p>{condition === 0 ? 'This unit belongs to one seller and cannot be swapped with another seller\'s stock.' : 'This stays with the item, so it can never be listed as new again.'}</p>
      {live && <ItemLabel tag={order.tag} />}
    </section>
  )
}

const describe = {
  OrderListed: () => 'Seller listed the item and locked a bond',
  OrderPaid: () => 'Buyer paid into escrow',
  HandedOver: ({ leg, scan }) => `${LEG_NAMES[leg]}: ${seen(scan)}, ${scan.weightGrams} g, seal ${scan.sealIntact ? 'whole' : 'broken'}${scan.opened ? ', box opened' : ''}`,
  ClueFound: ({ party, sealBroken }) => `Clue: ${sealBroken ? 'the seal broke' : 'the weight changed'} while the ${partyName(party).toLowerCase()} had it`,
  LiabilityAssigned: ({ party, bps, byJury }) => `${partyName(party)} is liable for ${Number(bps) / 100}% of the price${byJury ? ', after the jury' : ''}`,
  AdvancePaid: ({ amount }) => `Seller was paid ${rupees(amount)} at delivery`,
  DisputeOpened: () => 'Hidden problem reported, clock stopped',
  JuryDrawn: () => 'Three jurors drawn',
  DisputeResolved: ({ verdict }) => `Jury: ${verdict.liable === 4n ? 'no new damage' : verdict.liable === 5n ? 'real damage, cause unknown' : `${partyName(verdict.liable)} did it`}`,
  DisputeExpired: () => 'Jury did not answer, the signed record stands',
  OrderSettled: () => 'Everyone was paid',
  OrderCancelled: () => 'Seller cancelled the listing',
}

function Log({ client, order, live }) {
  const { done: checks } = useSurprise(client, order)
  let done = 0 // handovers so far
  return (
    <section className="log">
      <h2>On the chain</h2>
      <ol>
        {order.history.map((e, i) => {
          const proof = e.name === 'HandedOver' ? readEvidence(e.args.scan.evidence) : e.name === 'DisputeOpened' ? readEvidence(e.args.evidence) : null
          const leg = e.name === 'HandedOver' ? done++ : done
          const check = e.name === 'HandedOver' && checks[leg]
          return (
            <li key={i} data-kind={e.name}>
              <span>{describe[e.name]?.(e.args) ?? e.name}</span>
              {proof?.note && <span className="proof">{proof.photo && <img src={proof.photo} alt="Evidence" />}“{proof.note}” {proof.matches ? '(on this device, matches the chain)' : '(does not match the chain)'}</span>}
              {proof?.live && proof.matches && <Freshness client={client} order={order} event={e} leg={leg} proof={proof} />}
              {check && <span className={check.opened ? 'match' : 'warn'}><b>{check.opened ? 'Surprise check done.' : 'Surprise check skipped.'}</b> Block {check.block} had picked this parcel, and the box was {check.opened ? 'opened' : 'not opened'}.</span>}
              {live && <a href={`${SEPOLIA.explorer}/tx/${e.hash}`} target="_blank" rel="noreferrer">Transaction</a>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

