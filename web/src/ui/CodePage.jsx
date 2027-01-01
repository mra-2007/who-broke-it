import { useEffect, useState } from 'react'
import { LEG_NAMES, S } from '../domain.js'
import { QrCode } from './Item.jsx'
import { useLiveCode } from './parts.jsx'

/** The live code of an order, full size, for the other person's phone. It needs no account. */
export function CodePage({ client, orderId }) {
  const [order, setOrder] = useState(undefined)
  useEffect(() => {
    let on = true
    const read = () => client.reader.getOrder(orderId).then((o) => on && setOrder({ leg: Number(o.nextLeg), status: Number(o.status) }), () => {})
    read()
    const timer = setInterval(read, 15_000)
    return () => { on = false; clearInterval(timer) }
  }, [client, orderId])
  const known = order && order.status !== 0
  const over = known && order.status >= S.Settled
  const text = useLiveCode(client, orderId, order?.leg, Boolean(known && !over))
  return (
    <section className="page code-page">
      <h1>Order {orderId}</h1>
      {order && !known && <p className="notice">There is no such order on this contract.</p>}
      {over && <p className="notice">This order is closed, so it needs no more photos.</p>}
      {text && <div className="code-big"><QrCode text={text} label="Live code for this step" /></div>}
      {text && <p className="say">Hold this next to the item while the other person takes the photo. It changes with every block, so an old photo does not have it. Next step: {LEG_NAMES[order.leg]?.toLowerCase() ?? 'closing the order'}.</p>}
    </section>
  )
}
