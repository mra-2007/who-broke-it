import { useState } from 'react'
import { readEvidence } from '../chain/evidence.js'
import { Freshness } from './parts.jsx'
import { PhotoCheck } from './PhotoCheck.jsx'

/** What the jury was sent: the claim, the photos and the AI report, checked against the chain. */
export function Claim({ client, order }) {
  const opened = order.history.filter((e) => e.name === 'DisputeOpened').at(-1)
  const leg = order.history.slice(0, order.history.indexOf(opened)).filter((e) => e.name === 'HandedOver').length // the step at the time of the claim
  const [claim] = useState(() => readEvidence(opened.args.evidence))
  const [before] = useState(() => (claim?.check ? readEvidence(claim.check.before) : null))
  const packed = order.history.map((e) => e.name === 'HandedOver' && readEvidence(e.args.scan.evidence)?.serial).find(Boolean)
  if (!claim) return <p>The claim's evidence is not on this device. Open the case file to see it.</p>
  return (
    <>
      <p>The claim: “{claim.note}” {claim.matches ? 'It matches the fingerprint on the chain.' : 'It does not match the fingerprint on the chain.'}</p>
      {claim.live && <Freshness client={client} order={order} event={opened} leg={leg} proof={claim} />}
      {packed && claim.serial && <p className={packed === claim.serial ? 'match' : 'warn'}>{packed === claim.serial ? 'The serial number is the one that was packed.' : `The serial number is not the one that was packed. Packed: ${packed}. Now: ${claim.serial}.`}</p>}
      {before?.photo && <PhotoCheck before={before.photo} after={claim.photo} saved={claim.check.report} />}
    </>
  )
}
