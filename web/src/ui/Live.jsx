import { useEffect, useState } from 'react'
import { formatEther } from 'ethers'
import { SEPOLIA } from '../chain/network.js'
import { S } from '../domain.js'
import { REAL_ORDERS, realOrder } from '../realOrders.js'
import { ROLES } from '../roles.js'
import { STORIES } from '../stories.js'
import { Stage } from './Stage.jsx'

const tx = (hash) => `${SEPOLIA.explorer}/tx/${hash}`
const MINUTES = { warehouse: 5, sealed: 6, brick: 6 } // the two real orders took about 5 and 4 minutes, after opening
const over = (o) => o.status === S.Settled || o.status === S.Cancelled

/** The start page of the testnet: what already happened there, then how to run an order yourself. */
export function Live({ client, book, busy, begin, resume, open, enter, setup, practice }) {
  const [balance, setBalance] = useState(null)
  const [mine, setMine] = useState([])
  useEffect(() => {
    if (!client?.canAct || busy) return
    let on = true
    client.provider.getBalance(client.operator.address).then((b) => on && setBalance(b), () => {})
    client.listOrders(20).then((all) => {
      if (!on) return
      book.find(all)
      setMine(all.filter((o) => book.recall(o.id)?.chip))
    }, () => {})
    return () => { on = false }
  }, [client, book, busy])

  const canRun = Boolean(client?.canAct) && balance !== 0n
  const going = mine.find((o) => !over(o))
  const finished = mine.filter((o) => over(o) && !realOrder(client, o.id))
  const name = (o) => STORIES.find((s) => s.id === book.recall(o.id)?.story)?.title ?? 'Your own order'
  const real = client ? REAL_ORDERS.filter((o) => realOrder(client, o.id)) : []
  return (
    <div className="page live">
      <Stage title="On the real testnet" at={3}>
        <p className="say">Same app, same contract, on a public blockchain. Anyone can check every step. Test ETH is free and has no value.</p>
        {client?.address && <p><a href={`${SEPOLIA.explorer}/address/${client.address}`} target="_blank" rel="noreferrer">See the contract on Etherscan</a></p>}
      </Stage>

      {going && (
        <section className="panel resume">
          <div><h2>Carry on with order {going.id}</h2><p>{name(going)}. {going.status === S.Listed ? 'It is listed, and the buyer has not paid yet.' : 'It is not finished yet.'}</p></div>
          <button data-guide="resume" className="go big" disabled={Boolean(busy)} onClick={() => (going.status === S.Listed ? resume(going.id) : open(going.id))}>{going.status === S.Listed ? 'Pay and carry on' : 'Carry on'}</button>
        </section>
      )}

      {real.length > 0 && (
        <section>
          <h2>Finished orders you can check now</h2>
          <p className="soft">You need no account for this. These really happened on Sepolia.</p>
          <ul className="real">
            {real.map((o) => (
              <li key={o.id} className="panel">
                <img src={`./samples/${o.photo}`} alt="" />
                <div>
                  <h3>{o.title}</h3>
                  <p>{o.result}</p>
                  <div className="row">
                    <button onClick={() => open(o.id)}>See every step</button>
                    <a href={tx(o.verdict)} target="_blank" rel="noreferrer">Verdict</a>
                    <a href={tx(o.payout)} target="_blank" rel="noreferrer">Payout</a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Run one yourself</h2>
        {!client ? <p className="busy" role="status">Connecting to Sepolia…</p> : canRun ? (
          <>
            <p className="soft">Press a case. The app opens the order, then tells you what to press at each step.{balance !== null && ` You have ${Number(formatEther(balance)).toFixed(4)} test ETH.`}</p>
            <ul className="stories">
              {STORIES.filter((s) => !s.sandboxOnly).map((s) => (
                <li key={s.id}>
                  <button data-guide={going ? undefined : 'case'} disabled={Boolean(busy)} onClick={() => begin(s)}>
                    <strong>{s.title}</strong><span>{s.blurb}</span>
                    {s.steps.length > 0 && <small>{s.steps.length} steps, about {MINUTES[s.id]} minutes</small>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <ol className="how">
            <li><span><b>Make a test account.</b> One press. It lives in this browser and needs no email.</span></li>
            <li><span><b>Get free test ETH.</b> A faucet gives it to you. This can take a few minutes.</span></li>
            <li><span><b>Press a case.</b> The app tells you what to do at each step.</span></li>
          </ol>
        )}
        <div className="row">
          {client && !canRun && <button data-guide="signin" className="go big" onClick={setup}>{client.canAct ? 'Get free test ETH' : 'Make a test account'}</button>}
          <button className="plain" onClick={practice}>{canRun ? 'Use practice mode, which is instant' : 'Skip this and use practice mode'}</button>
        </div>
      </section>

      {finished.length > 0 && (
        <section>
          <h2>Your finished orders</h2>
          <ul className="done-orders">{finished.map((o) => <li key={o.id}><button className="plain" onClick={() => open(o.id)}>Order {o.id}</button> {name(o)}</li>)}</ul>
        </section>
      )}

      {canRun && (
        <section>
          <h2>Or play one person at a time</h2>
          <p className="soft">Each person has their own page. This takes longer, because you switch pages to sign for both sides.</p>
          <div className="row">{ROLES.map((r) => <button key={r.id} onClick={() => enter(r.id)}>{r.name}</button>)}</div>
        </section>
      )}
    </div>
  )
}
