import { useState } from 'react'
import { explainError } from '../chain/client.js'
import { runExample } from '../companyRun.js'
import code from '../examples/scanner.js?raw'

const FILE = 'https://github.com/mra-2007/who-broke-it/blob/main/web/src/examples/scanner.js'
const STEPS = [
  ['Make a key for your company', 'You create it and you keep it, in your own system. Nobody gives it to you, so nobody can take it back.'],
  ['Put down a deposit', 'A warehouse or courier locks 115% of an item\'s price when it takes the item in. An insurer could pay this for you.'],
  ['Sign each scan', 'Your scanner software already knows the order, the weight and the time. The code below adds a signature.'],
  ['Send it, or let anyone send it', 'The contract checks the signatures, not the sender. So your partner\'s system can send it for both of you.'],
]
const short = (hex) => `${hex.slice(0, 14)}…${hex.slice(-6)}`
const parcels = ({ handled, losses }) => `${handled} ${handled === 1 ? 'parcel' : 'parcels'}, ${losses} losses`

/** How a company connects its own software. The code on the page is the code that runs. */
export function Companies({ start, dashboard }) {
  const [state, setState] = useState(null)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [copied, setCopied] = useState(false)
  const run = async () => {
    setState('Running')
    setError(null)
    try {
      setResult(await runExample(await start()))
    } catch (e) {
      setError(explainError(e))
    } finally {
      setState(null)
    }
  }
  const copy = () => navigator.clipboard.writeText(code).then(() => setCopied(true), () => setError('Your browser did not allow copying. Open the file on GitHub instead.'))
  return (
    <div className="page companies">
      <header className="dash-head">
        <h1>Connect your own scanners</h1>
        <p className="say">Your company needs no account and no API key from us. It signs with its own key, and the contract checks the signature.</p>
      </header>
      <ol className="how">{STEPS.map(([title, text]) => <li key={title}><span><b>{title}.</b> {text}</span></li>)}</ol>
      <section className="wide">
        <h2>Run the code</h2>
        <p>A warehouse and a courier sign a pickup with the code below. An account that is not part of the order sends it. This uses the real contract on a practice chain in this page, so no real company or money is involved.</p>
        <div className="row"><button className="go" disabled={Boolean(state)} onClick={run}>{state ?? (result ? 'Run it again' : 'Run it here')}</button></div>
        {error && <p className="error" role="alert">{error}</p>}
        {result && (
          <div className="panel" role="status">
            <p className="match"><b>Accepted.</b> The contract recorded the pickup for order {result.orderId}.</p>
            <dl className="proof">
              <div><dt>Warehouse signed</dt><dd><code>{short(result.giver)}</code></dd></div>
              <div><dt>Courier signed</dt><dd><code>{short(result.receiver)}</code></dd></div>
              <div><dt>Transaction</dt><dd><code>{short(result.tx)}</code>, {result.gas.toLocaleString('en-IN')} gas</dd></div>
              <div><dt>Warehouse's record</dt><dd>{parcels(result.warehouse)}</dd></div>
              <div><dt>Courier's record</dt><dd>{parcels(result.courier)}</dd></div>
            </dl>
            <p>The buyer then kept the item, so the parcel counts in both records. Any company can read them.</p>
          </div>
        )}
      </section>
      <section className="wide">
        <h2>The code</h2>
        <div className="row"><button onClick={copy}>{copied ? 'Copied' : 'Copy the code'}</button><a href={FILE} target="_blank" rel="noreferrer">Open it on GitHub</a></div>
        <pre tabIndex="0" aria-label="Example code"><code>{code}</code></pre>
      </section>
      <section className="wide">
        <h2>What is still missing</h2>
        <p>No company uses this yet. Ready-made connectors for warehouse and courier systems, payment in rupees, and a professional audit come next. The item's chip is simulated here, and a real one needs its own integration.</p>
        <button onClick={dashboard}>See the company dashboard</button>
      </section>
    </div>
  )
}
