import { useEffect, useState } from 'react'
import qrcode from 'qrcode-generator'
import { explainError } from '../chain/client.js'
import { CONDITIONS, STATUS } from '../domain.js'
import { Label } from './Stage.jsx'

export const itemLink = (tag) => `${location.origin}${location.pathname}#live/item/${tag}`

/** A QR code that opens the item's page on any phone. */
export function ItemLabel({ tag }) {
  const qr = qrcode(0, 'M')
  qr.addData(itemLink(tag))
  qr.make()
  const n = qr.getModuleCount()
  let path = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
  return (
    <figure className="label">
      <svg viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label="QR code for this item" shapeRendering="crispEdges">
        <rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" />
        <path d={path} fill="#161616" />
      </svg>
      <figcaption>Scan to see this item's history. The label is only a link and can be copied. The chip is what proves the item.</figcaption>
    </figure>
  )
}

/** Public page behind the QR code. */
export function Item({ client, tag, open }) {
  const [item, setItem] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { client.loadItem(tag).then(setItem, (e) => setError(explainError(e))) }, [client, tag])
  if (error) return <div className="page"><p className="error" role="alert">{error}</p></div>
  if (!item) return <div className="page"><p className="busy" role="status">Reading the item from the chain…</p></div>
  if (!item.registered) return <div className="page"><p className="notice">No item with this chip is registered on this contract.</p></div>
  return (
    <section className="page">
      <h1>Item history</h1>
      <div className="passport">
      <Label kind="Item passport" name="Cup and saucer" code={tag}>
        <b className="rubber" data-c={item.condition}>{CONDITIONS[item.condition].name}</b>
      </Label>
      <div className="panel">
        <dl>
          <dt>Chip</dt><dd><code className="full">{tag}</code></dd>
          <dt>First registered by</dt><dd><code className="full">{item.origin}</code></dd>
          <dt>Owner now</dt><dd>{item.owner === item.origin ? 'The first seller' : 'A buyer'}. We do not show the address here, but it can still be read on the chain.</dd>
          <dt>Worst recorded condition</dt><dd>{CONDITIONS[item.condition].name}</dd>
          <dt>Times sold</dt><dd>{item.timesSold}</dd>
        </dl>
        <p>This page came from a printed label, which anyone can copy. Only a signature from the item's chip proves that this is the real item.</p>
      </div>
      </div>
      <h2>Its orders</h2>
      <ul className="orders">
        {item.orders.map((o) => <li key={o.id}><button className="plain" onClick={() => open(o.id)}>Order {o.id}</button> {STATUS[o.status]}, {CONDITIONS[o.condition].name}</li>)}
      </ul>
    </section>
  )
}
