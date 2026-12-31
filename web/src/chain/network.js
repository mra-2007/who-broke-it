// The two places the app can run: the sandbox inside the page, or the public Sepolia testnet.
import { BrowserProvider, JsonRpcProvider, Network } from 'ethers'
import batch from '../generated/Batch.json' with { type: 'json' }

// Multicall3 lives at this address on Sepolia and most other chains. It has no owner.
export const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11'

export const SEPOLIA = {
  id: 'sepolia',
  chainId: 11155111,
  explorer: 'https://sepolia.etherscan.io',
  rpcs: ['https://ethereum-sepolia-rpc.publicnode.com', 'https://sepolia.drpc.org', 'https://1rpc.io/sepolia'],
}

export async function sandboxProvider() {
  const { createSandbox } = await import('./sandbox.js')
  const sandbox = await createSandbox()
  await sandbox.setCode(MULTICALL, batch.code)
  const provider = new BrowserProvider(sandbox, 31337, { cacheTimeout: -1, staticNetwork: true })
  provider.pollingInterval = 50
  return { provider, sandbox }
}

/** Uses the first public endpoint that answers. */
export async function sepoliaProvider() {
  const network = Network.from(SEPOLIA.chainId)
  for (const url of SEPOLIA.rpcs) {
    const provider = new JsonRpcProvider(url, network, { staticNetwork: network, batchMaxCount: 1 })
    provider.pollingInterval = 3000
    try {
      await Promise.race([
        provider.getBlockNumber(),
        new Promise((_, fail) => setTimeout(() => fail(new Error('timeout')), 6000)),
      ])
      return provider
    } catch {
      provider.destroy()
    }
  }
  throw new Error('No Sepolia endpoint is answering. Check your connection and try again.')
}
