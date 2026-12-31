import { useState } from 'react'
import { readEvidence } from '../chain/evidence.js'
import { PhotoCheck } from './PhotoCheck.jsx'

/** What the jury was sent: the claim, the photos and the AI report, checked against the chain. */
export function Claim({ order }) {
  const opened = order.history.filter((e) => e.name === 'DisputeOpened').at(-1)
  const [claim] = useState(() => readEvidence(opened.args.evidence))
  const [before] = useState(() => (claim?.check ? readEvidence(claim.check.before) : null))
  if (!claim) return <p>The claim's evidence is not on this device. Open the case file to see it.</p>
  return (
    <>
      <p>The claim: “{claim.note}” {claim.matches ? 'It matches the fingerprint on the chain.' : 'It does not match the fingerprint on the chain.'}</p>
      {before?.photo && <PhotoCheck before={before.photo} after={claim.photo} saved={claim.check.report} />}
    </>
  )
}
