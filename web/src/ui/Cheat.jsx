import { useEffect, useState } from 'react'
import { TRICKS, playFair, setTheScene, tryTrick } from '../cheat.js'
import { explainError } from '../chain/client.js'
import { Stage } from './Stage.jsx'

const ROWS = {
  condition: ['Condition', 'Perfect'],
  signed: ['Courier signature', 'none'],
  status: ['Order', 'On its way'],
  bond: ['Warehouse deposit', '₹2,300'],
  escrow: ['Buyer\'s money', '₹2,000'],
  verdict: ['Jury verdict', 'waiting'],
}
const POWERS = [
  ['Whoever deployed the contract', 'Nothing special. It has no owner, no admin key and no pause button.'],
  ['Seller, warehouse, courier, buyer', 'Sign for themselves only. Nobody can sign for another.'],
  ['Anyone in the world', 'Join the jury with a deposit, relay a signed handover, or close an order when its clock runs out.'],
  ['The jury', 'Two of three drawn jurors can decide a dispute. They cannot touch any other order.'],
]

/** The judge plays the company. The left side is a mock-up, the right side is the real contract. */
export function Cheat({ start }) {
  const [client, setClient] = useState(null)
  const [scene, setScene] = useState(null)
  const [error, setError] = useState(null)
  const [edits, setEdits] = useState({})
  const [results, setResults] = useState({})
  const [running, setRunning] = useState(null)
  const [last, setLast] = useState(null)
  const [honest, setHonest] = useState(null)

  useEffect(() => {
    let live = true
    start().then(async (c) => {
      const s = await setTheScene(c)
      if (live) { setClient(c); setScene(s) }
    }).catch((e) => live && setError(explainError(e)))
    return () => { live = false }
  }, [start])

  const go = async (trick) => {
    setRunning(trick.id)
    setError(null)
    setEdits((e) => ({ ...e, [trick.edit.row]: trick.edit.to }))
    try {
      const result = await tryTrick(client, scene, trick)
      setResults((r) => ({ ...r, [trick.id]: result }))
      setLast(trick)
    } catch (e) {
      setError(explainError(e))
    } finally {
      setRunning(null)
    }
  }
  const fair = async () => {
    setRunning('fair')
    setError(null)
    try {
      setHonest(await playFair(client))
    } catch (e) {
      setError(explainError(e))
    } finally {
      setRunning(null)
    }
  }
  const done = TRICKS.filter((t) => results[t.id])
  const held = done.filter((t) => results[t.id].refused && results[t.id].unchanged).length

  return (
    <div className="page cheat">
      <Stage title="Try to cheat" at={1} bad={[1]} mode="broken">
        <p className="say">You run the company now. A parcel was crushed in your warehouse and you would like someone else to pay.</p>
        <p className="say aim"><b>The contract should block you every time.</b> A block is not an error. It means the protection works. You don't need to set anything up.</p>
      </Stage>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="versus">
        <section className="company">
          <h2>A company database</h2>
          <p className="small">A mock-up, to show how an ordinary database behaves.</p>
          <dl>
            {Object.entries(ROWS).map(([id, [name, value]]) => (
              <div key={id} data-edited={Boolean(edits[id])}><dt>{name}</dt><dd key={edits[id] ?? value}>{edits[id] ?? value}</dd></div>
            ))}
          </dl>
          <p className="tally">{Object.keys(edits).length ? `${Object.keys(edits).length} of 6 records changed. Nobody was told.` : 'You can edit every row.'}</p>
        </section>
        <section className="contract" data-slam={done.length}>
          <h2>Our contract</h2>
          <p className="small">The real contract, on a practice chain inside this page.</p>
          <div className="gate" key={done.length} role="status">
            {!scene ? <p>{error ? 'It could not start.' : 'Setting up two real orders…'}</p>
              : running ? <p>{running === 'fair' ? 'Sending an honest handover…' : 'Sending your transaction…'}</p>
                : last ? <div><b>{results[last.id].refused ? 'Cheat blocked' : 'It worked'}</b><p>{results[last.id].refused ? `“${last.title}” failed, so the money is safe.` : 'The contract let it through.'}</p></div> : <p>Pick a trick below and see if you can get through.</p>}
          </div>
          <p className="tally">{done.length ? `${held} of ${done.length} tricks blocked. No record or balance changed.` : 'It checks every signature and every balance.'}</p>
        </section>
      </div>
      <ul className="tricks">
        {TRICKS.map((t) => {
          const r = results[t.id]
          return (
            <li key={t.id} data-done={Boolean(r)}>
              <div><h3>{t.title}</h3><p>{t.as}</p></div>
              {r ? <p className="verdict" data-safe={Boolean(r.refused)}><b>{r.refused ? 'Blocked, as it should be' : 'It worked'}</b></p>
                : <button data-guide="trick" className="go" disabled={!scene || Boolean(running)} onClick={() => go(t)}>{running === t.id ? 'Trying' : 'Try it'}</button>}
              {r && (
                <dl className="proof">
                  <div><dt>What was sent</dt><dd>A real call to <code>{r.sent.method}()</code> from {r.sent.from.slice(0, 6)}…{r.sent.from.slice(-4)}</dd></div>
                  <div><dt>What was false</dt><dd>{t.lie}</dd></div>
                  <div><dt>What the contract said</dt><dd>{r.refused ? <><code>{r.rule}</code> {r.refused}</> : 'Accepted'}</dd></div>
                  <div><dt>Afterwards</dt><dd>{r.unchanged ? 'We read the orders and balances again. Nothing changed.' : 'Something changed.'}</dd></div>
                </dl>
              )}
            </li>
          )
        })}
      </ul>
      <section className="fair">
        <div>
          <h2>Does it just say no to everything?</h2>
          <p>No. Send a handover that the warehouse, the courier and the chip really signed, and the same contract accepts it.</p>
        </div>
        {honest?.accepted ? <p role="status"><b>Accepted.</b> The parcel moved to the courier in block {honest.block}.</p>
          : <button disabled={!scene || Boolean(running)} onClick={fair}>{running === 'fair' ? 'Sending' : 'Send an honest handover'}</button>}
      </section>
      <section className="powers">
        <h2>Who can do what</h2>
        <dl>{POWERS.map(([who, what]) => <div key={who}><dt>{who}</dt><dd>{what}</dd></div>)}</dl>
        <p>In this demo one browser holds the keys of every role, so that one person can show all sides. In real use each person keeps their own.</p>
      </section>
    </div>
  )
}
