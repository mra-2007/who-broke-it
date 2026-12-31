import { SEPOLIA } from './network.js'

/** Publishes the source on Sourcify, so that explorers can show it. */
export async function publishSource(address, txHash, name = 'CustodyEscrow') {
  const { compilerVersion, stdJsonInput } = await fetch(`./verify-${name === 'CustodyEscrow' ? 'input' : name}.json`).then((r) => r.json())
  const res = await fetch(`https://sourcify.dev/server/v2/verify/${SEPOLIA.chainId}/${address}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      stdJsonInput,
      compilerVersion,
      contractIdentifier: `contracts/src/${name}.sol:${name}`,
      ...(txHash ? { creationTransactionHash: txHash } : {}),
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok && body.customCode !== 'already_verified') throw new Error(body.message ?? `Sourcify answered ${res.status}`)
}
