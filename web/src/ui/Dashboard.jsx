import { useEffect, useMemo, useState } from 'react'
import { formatEther } from 'ethers'
import { S } from '../domain.js'
import { VIEWS, makeSample, summarise, toCsv } from '../dashboard.js'
import { Count } from './parts.jsx'

const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
const ONE = { courier: 'courier', warehouse: 'warehouse', route: 'route' }

/** What a logistics manager would look at: who loses money, where, and what is still open. */
export function Dashboard({ client }) {
  const [sample] = useState(makeSample)
  const [view, setView] = useState('courier')
  const [chosen, setChosen] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const all = useMemo(() => summarise(sample, view), [sample, view])
  const now = useMemo(() => (chosen ? summarise(sample, view, chosen) : all), [sample, view, chosen, all])
  const top = Math.max(...all.rows.map((r) => r.total))
  const worst = all.rows[0]
  const isRoute = view === 'route'
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\ufeff' + toCsv(now.open)], { type: 'text/csv' }))
    Object.assign(document.createElement('a'), { href: url, download: 'open-claims-sample.csv' }).click()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="page dash">
      <header className="dash-head">
        <h1>Where the money is lost</h1>
        <p className="say">A dashboard for the company that runs the parcels. Signed handovers show which courier, warehouse or route costs the most.</p>
        <p className="sample"><b>Sample data.</b> These 1,200 parcels are made up. No real company is shown.</p>
      </header>
      <div className="dash-filter">
        <div className="net" role="group" aria-label="Group by">
          {Object.entries(VIEWS).map(([id, [label]]) => <button key={id} aria-pressed={view === id} onClick={() => { setView(id); setChosen(null) }}>{label}</button>)}
        </div>
        <p role="status">{chosen ? <>Showing {chosen} only. <button className="plain" onClick={() => setChosen(null)}>Show all</button></> : `Press a ${ONE[view]} below to see only its parcels.`}</p>
      </div>
      <dl className="tiles">
        <Tile name="Lost to damage" note={`${now.losses} closed cases in ${now.parcels.toLocaleString('en-IN')} parcels`}><Count value={Math.round(now.lost)} show={inr} /></Tile>
        <Tile name="Lost with no clue" note={`${now.noClueCount} cases in boxes that stayed sealed`}><Count value={Math.round(now.noClue)} show={inr} /></Tile>
        <Tile name="Open claims" note="Waiting for a signature or a jury"><Count value={now.open.length} /></Tile>
        <Tile name="Money at risk" note={`Value of ${now.moving} parcels on the way and every open claim`}><Count value={Math.round(now.atRisk)} show={inr} /></Tile>
      </dl>
      <div className="dash-charts">
        <section className="panel">
          <div className="dash-title"><h2>{isRoute ? 'Loss on each route' : `What each ${ONE[view]} paid`}</h2>
            <button className="plain" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? 'Show bars' : 'Show table'}</button></div>
          <ul className="key"><li data-k="proven">{isRoute ? 'Somebody was named' : 'Proven to be theirs'}</li><li data-k="none">{isRoute ? 'No clue' : 'Share of losses with no clue'}</li></ul>
          {asTable ? (
            <div className="scroll"><table>
              <thead><tr><th>{VIEWS[view][0].slice(0, -1)}</th><th>Parcels</th><th>{isRoute ? 'Named' : 'Proven'}</th><th>No clue</th><th>Per 100 parcels</th>{!isRoute && <th>Risk now</th>}</tr></thead>
              <tbody>{all.rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{r.parcels}</td><td>{inr(r.proven)}</td><td>{inr(r.noClue)}</td><td>{inr(r.per100)}</td>{!isRoute && <td>{(r.risk * 100).toFixed(1)}%</td>}</tr>)}</tbody>
            </table></div>
          ) : (
            <ul className="loss-bars">
              {all.rows.map((r) => (
                <li key={r.name}>
                  <button aria-pressed={chosen === r.name} data-faded={Boolean(chosen) && chosen !== r.name} onClick={() => setChosen(chosen === r.name ? null : r.name)}>
                    <span>{r.name}</span><b>{inr(r.total)}</b>
                    <i aria-hidden="true" style={{ width: `${(r.total / top) * 100}%` }}><u style={{ flexGrow: r.proven }} /><u data-k="none" style={{ flexGrow: r.noClue }} /></i>
                    <em>{inr(r.proven)} {isRoute ? 'named' : 'proven'}, {inr(r.noClue)} no clue. {inr(r.per100)} for every 100 parcels</em>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!isRoute && <p className="small soft">A loss with no clue is split by track record, with the formula in our contract. {worst.name} now counts as {(worst.risk * 100).toFixed(1)} losses in 100 parcels.</p>}
        </section>
        <section className="panel">
          <h2>Loss by week</h2>
          <Weeks values={now.weeks} />
          <p className="small soft">{chosen ?? `All ${VIEWS[view][0].toLowerCase()}`}. Open claims are not counted until they close, so the last weeks look lower.</p>
        </section>
      </div>
      {now.noClue > 0 && (
        <section className="advice">
          <h2>{inr(now.noClue)} was lost with nobody to name</h2>
          <p>All {now.noClueCount} boxes were passed on sealed. If both sides had opened them together at each handover, the record would show where each one broke.{isRoute && !chosen && ` Start with ${[...all.rows].sort((a, b) => b.noClue - a.noClue)[0].name}.`}</p>
        </section>
      )}
      <section className="panel">
        <div className="dash-title"><h2>Open claims</h2>{now.open.length > 0 && <button onClick={download}>Download as a spreadsheet</button>}</div>
        {now.open.length ? (
          <div className="scroll"><table>
            <thead><tr><th>Parcel</th><th>Route</th><th>Courier</th><th>Condition</th><th>Claim</th><th>Now</th></tr></thead>
            <tbody>{now.open.map((p) => <tr key={p.id}><th scope="row">{p.id}</th><td>{p.route}</td><td>{p.courier}</td><td>{p.condition}</td><td>{inr(p.loss)}</td><td>{p.state}</td></tr>)}</tbody>
          </table></div>
        ) : <p className="soft">No open claims here.</p>}
      </section>
      <OnChain client={client} />
    </div>
  )
}

const Tile = ({ name, note, children }) => <div><dt>{name}</dt><dd>{children}</dd><dd className="small soft">{note}</dd></div>

function Weeks({ values }) {
  const [at, setAt] = useState(null)
  const top = Math.max(...values, 1)
  const peak = values.indexOf(Math.max(...values))
  const shown = at ?? peak
  return (
    <div className="weeks" onMouseLeave={() => setAt(null)}>
      <p role="status"><b>{inr(values[shown])}</b> in week {shown + 1}{at === null && ', the highest'}</p>
      <ol>
        {values.map((v, i) => (
          <li key={i} tabIndex={0} aria-label={`Week ${i + 1}, ${inr(v)}`} data-on={shown === i} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}>
            <i style={{ height: `${(v / top) * 100}%` }} /><span>{i + 1}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The only real numbers on the page. They are read from the contract this site is connected to. */
function OnChain({ client }) {
  const [live, setLive] = useState(null)
  useEffect(() => {
    setLive(null)
    if (!client?.address) return
    let on = true
    Promise.all([client.listOrders(50), client.provider.getBalance(client.address)]).then(([orders, held]) => on && setLive({ orders, held }), () => {})
    return () => { on = false }
  }, [client])
  if (!live) return null
  const count = (test) => live.orders.filter((o) => test(o.status)).length
  return (
    <section className="onchain">
      <h2>{client.sandbox ? 'From your practice chain' : 'From the real Sepolia contract'}</h2>
      <p className="soft">This part is not sample data. It is read from the contract now{live.orders.length === 50 && ', for the newest 50 orders'}.</p>
      <dl>
        <div><dt>Orders</dt><dd>{live.orders.length}</dd></div>
        <div><dt>On the way</dt><dd>{count((s) => s === S.Outbound || s === S.Returning)}</dd></div>
        <div><dt>In dispute</dt><dd>{count((s) => s === S.Disputed)}</dd></div>
        <div><dt>Closed</dt><dd>{count((s) => s === S.Settled)}</dd></div>
        <div><dt>Held by the contract</dt><dd>{Number(formatEther(live.held)).toFixed(4)} test ETH</dd></div>
      </dl>
    </section>
  )
}
