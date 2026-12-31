import { useCallback, useEffect, useState } from 'react'
import { Wallet, formatEther, isAddress, isHexString, parseEther, toQuantity } from 'ethers'
import { CODE, Client, explainError } from '../chain/client.js'
import { SEPOLIA } from '../chain/network.js'

const FAUCETS = [
  ['Google Cloud', 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia'],
  ['Proof of work, no account', 'https://sepolia-faucet.pk910.de/'],
  ['QuickNode', 'https://faucet.quicknode.com/ethereum/sepolia'],
]
const NEEDED = parseEther('0.03')

/** Publishes the source on Sourcify, so that explorers can show it. */
async function publishSource(address, txHash) {
  const { compilerVersion, stdJsonInput } = await fetch('./verify-input.json').then((r) => r.json())
  const res = await fetch(`https://sourcify.dev/server/v2/verify/${SEPOLIA.chainId}/${address}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      stdJsonInput,
      compilerVersion,
      contractIdentifier: 'contracts/src/CustodyEscrow.sol:CustodyEscrow',
      ...(txHash ? { creationTransactionHash: txHash } : {}),
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok && body.customCode !== 'already_verified') throw new Error(body.message ?? `Sourcify answered ${res.status}`)
}

export function Setup({ client, store, reconnect, done }) {
  const [key, setKey] = useState(store.get('operator'))
  const [deployment, setDeployment] = useState(store.get('deployment'))
  const [balance, setBalance] = useState(null)
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState(null)
  const wallet = key ? new Wallet(key, client.provider) : null
  const old = deployment?.address && deployment.code !== CODE
  const address = old ? client.address : deployment?.address ?? client.address

  const readBalance = useCallback(async () => {
    if (key) setBalance(await client.provider.getBalance(new Wallet(key).address))
  }, [client, key])
  useEffect(() => {
    readBalance().catch(() => {})
    const timer = setInterval(() => readBalance().catch(() => {}), 12_000)
    return () => clearInterval(timer)
  }, [readBalance])

  const run = async (label, job, success) => {
    setBusy(label)
    setMessage(null)
    try {
      await job()
      await readBalance()
      setMessage(success)
    } catch (e) {
      setMessage(explainError(e))
    } finally {
      setBusy(null)
    }
  }
  const saveKey = (k) => { store.set('operator', k); setKey(k) }
  const saveDeployment = (d) => { store.set('deployment', d); setDeployment(d) }

  const restore = () => {
    const k = prompt('Paste the backup key of a throwaway test account')?.trim()
    if (!k) return
    if (isHexString(k, 32)) saveKey(k)
    else setMessage('That is not a valid backup key.')
  }
  const backup = () => {
    const url = URL.createObjectURL(new Blob([key], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href: url, download: 'who-broke-it-test-key.txt' }).click()
    URL.revokeObjectURL(url)
  }
  const fromMetaMask = () => run('Waiting for your wallet', async () => {
    const [from] = await window.ethereum.request({ method: 'eth_requestAccounts' })
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: toQuantity(SEPOLIA.chainId) }] })
    await window.ethereum.request({ method: 'eth_sendTransaction', params: [{ from, to: wallet.address, value: toQuantity(NEEDED) }] })
  }, 'Sent. The balance updates in about 15 seconds.')
  const deploy = () => run('Deploying, about 30 seconds', async () => {
    const d = await Client.deploy(wallet)
    saveDeployment(d)
  }, 'Deployed.')
  const verify = () => run('Publishing the source', () => publishSource(address, deployment?.txHash), 'Source sent to Sourcify. The check takes about a minute.')
  const useExisting = () => {
    const a = prompt('Paste the contract address')?.trim()
    if (!a) return
    if (isAddress(a)) saveDeployment({ address: a, code: CODE })
    else setMessage('That is not a valid address.')
  }

  return (
    <section className="page setup">
      <h1>Set up the testnet</h1>
      <p>This makes a throwaway account in this browser. Use it for free test ETH only, never for real money.</p>
      {message && <p className="notice" role="status">{message}</p>}
      <ol>
        <li>
          <h2>Make a test account</h2>
          {wallet ? (
            <>
              <p><code className="full">{wallet.address}</code></p>
              <div className="row">
                <button onClick={() => navigator.clipboard.writeText(wallet.address).then(() => setMessage('Address copied.'), () => setMessage('Copying was blocked. Select the address instead.'))}>Copy address</button>
                <button onClick={backup}>Download backup key</button>
              </div>
            </>
          ) : (
            <div className="row">
              <button className="go" onClick={() => saveKey(Wallet.createRandom().privateKey)}>Make a test account</button>
              <button className="plain" onClick={restore}>Restore from a backup</button>
            </div>
          )}
        </li>
        <li data-off={!wallet}>
          <h2>Get free test ETH</h2>
          <p>Paste the address into a faucet. About 0.01 ETH covers the first order at today's gas price. {formatEther(NEEDED)} ETH leaves room for many more.</p>
          <p>{FAUCETS.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noreferrer">{name}</a>)}</p>
          {wallet && window.ethereum && <button onClick={fromMetaMask} disabled={Boolean(busy)}>Send it from my browser wallet</button>}
          {wallet && <p>Balance: <strong>{balance === null ? 'checking' : `${Number(formatEther(balance)).toFixed(4)} ETH`}</strong></p>}
        </li>
        <li data-off={!balance}>
          <h2>Contract</h2>
          {address ? (
            <>
              <p><a href={`${SEPOLIA.explorer}/address/${address}`} target="_blank" rel="noreferrer"><code className="full">{address}</code></a></p>
              <div className="row">
                <button onClick={verify} disabled={Boolean(busy)}>Publish the source code</button>
                <button className="plain" onClick={useExisting}>Use a different contract</button>
              </div>
              {deployment?.txHash && !old && <><p>For the README and <code>web/public/deployment.json</code>:</p><pre>{JSON.stringify(deployment, null, 2)}</pre></>}
            </>
          ) : (
            <>
            {old && <p><b>There is a newer version of the contract.</b> It fixes how the jury is drawn. Deploy it once more. Your test account and its ETH stay the same.</p>}
            <div className="row">
              <button className="go" onClick={deploy} disabled={!balance || Boolean(busy)}>Deploy the contract</button>
              <button className="plain" onClick={useExisting}>I already have one</button>
            </div>
            </>
          )}
        </li>
      </ol>
      {busy && <p className="busy" role="status">{busy}…</p>}
      {wallet && address && <button className="go" onClick={() => { reconnect(); done() }}>Open the app</button>}
    </section>
  )
}
