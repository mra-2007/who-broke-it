// A tiny private Ethereum chain that runs inside the page. It executes the same compiled
// contract as the testnet, so anyone can try every path with no wallet and no test ETH.
// It speaks EIP-1193, so the rest of the app cannot tell the difference.
import { Common, Hardfork, Mainnet } from '@ethereumjs/common'
import { createBlock } from '@ethereumjs/block'
import { createTxFromRLP } from '@ethereumjs/tx'
import { createVM, runTx } from '@ethereumjs/vm'
import { bytesToHex, createAccount, createAddressFromString, createZeroAddress, hexToBytes } from '@ethereumjs/util'

const CHAIN_ID = 31337
const GAS_LIMIT = 30_000_000n
const BASE_FEE = 7n
const hex = (n) => '0x' + BigInt(n).toString(16)
const ZERO_HASH = '0x' + '00'.repeat(32)

export async function createSandbox() {
  const common = new Common({ chain: { ...Mainnet, chainId: CHAIN_ID }, hardfork: Hardfork.Cancun })
  const blocks = []
  const blockchain = {
    getBlock: async (n) => blocks[Number(n)] ?? blocks[0],
    putBlock: async () => {},
    shallowCopy: () => blockchain,
  }
  const vm = await createVM({ common, blockchain })
  const receipts = new Map()
  const txs = new Map()
  const logs = []
  let clockOffset = 0

  const makeBlock = () => {
    const parent = blocks.at(-1)
    const now = BigInt(Math.floor(Date.now() / 1000) + clockOffset)
    const timestamp = parent && now <= parent.header.timestamp ? parent.header.timestamp + 1n : now
    return createBlock(
      {
        header: {
          number: blocks.length,
          parentHash: parent?.hash(),
          timestamp,
          gasLimit: GAS_LIMIT,
          baseFeePerGas: BASE_FEE,
          mixHash: crypto.getRandomValues(new Uint8Array(32)), // prevrandao
        },
      },
      { common, skipConsensusFormatValidation: true, setHardfork: false },
    )
  }
  const mine = () => blocks.push(makeBlock())
  mine()

  async function simulate({ from, to, data, value }) {
    await vm.stateManager.checkpoint()
    try {
      const caller = from ? createAddressFromString(from) : createZeroAddress()
      const { execResult } = await vm.evm.runCall({
        caller,
        origin: caller,
        to: to ? createAddressFromString(to) : undefined,
        data: data ? hexToBytes(data) : undefined,
        value: value ? BigInt(value) : 0n,
        gasLimit: GAS_LIMIT,
        block: makeBlock(),
      })
      const returned = bytesToHex(execResult.returnValue)
      if (execResult.exceptionError) {
        throw Object.assign(new Error('execution reverted'), { code: 3, data: returned })
      }
      return { returned, gas: execResult.executionGasUsed }
    } finally {
      await vm.stateManager.revert()
    }
  }

  async function send(raw) {
    const tx = createTxFromRLP(hexToBytes(raw), { common })
    const block = makeBlock()
    const result = await runTx(vm, { tx, block, skipBlockGasLimitValidation: true })
    blocks.push(block)
    const hash = bytesToHex(tx.hash())
    const blockHash = bytesToHex(block.hash())
    const place = { blockNumber: hex(block.header.number), blockHash, transactionHash: hash, transactionIndex: '0x0' }
    const own = (result.receipt.logs ?? []).map(([address, topics, data], i) => ({
      ...place,
      address: bytesToHex(address),
      topics: topics.map((t) => bytesToHex(t)),
      data: bytesToHex(data),
      logIndex: hex(i),
      removed: false,
    }))
    logs.push(...own)
    const from = tx.getSenderAddress().toString()
    receipts.set(hash, {
      ...place,
      from,
      to: tx.to?.toString() ?? null,
      contractAddress: result.createdAddress?.toString() ?? null,
      cumulativeGasUsed: hex(result.totalGasSpent),
      gasUsed: hex(result.totalGasSpent),
      effectiveGasPrice: hex(BASE_FEE),
      logs: own,
      logsBloom: '0x' + '00'.repeat(256),
      status: result.execResult.exceptionError ? '0x0' : '0x1',
      type: '0x2',
    })
    txs.set(hash, {
      ...place,
      hash,
      from,
      to: tx.to?.toString() ?? null,
      nonce: hex(tx.nonce),
      gas: hex(tx.gasLimit),
      gasPrice: hex(BASE_FEE),
      value: hex(tx.value),
      input: bytesToHex(tx.data),
      chainId: hex(CHAIN_ID),
      type: '0x2',
      v: hex(tx.v),
      r: hex(tx.r),
      s: hex(tx.s),
    })
    return hash
  }

  const account = async (a) => (await vm.stateManager.getAccount(createAddressFromString(a))) ?? createAccount({})
  const blockAt = (tag) => (/^0x/.test(tag) ? blocks[Number(tag)] : blocks.at(-1))
  const topicMatches = (want, got) => !want || (Array.isArray(want) ? want.includes(got) : want === got)

  const methods = {
    eth_chainId: () => hex(CHAIN_ID),
    net_version: () => String(CHAIN_ID),
    eth_accounts: () => [],
    eth_blockNumber: () => hex(blocks.length - 1),
    eth_gasPrice: () => hex(BASE_FEE),
    eth_maxPriorityFeePerGas: () => '0x0',
    eth_getBalance: async ([a]) => hex((await account(a)).balance),
    eth_getTransactionCount: async ([a]) => hex((await account(a)).nonce),
    eth_getCode: async ([a]) => bytesToHex(await vm.stateManager.getCode(createAddressFromString(a))),
    eth_call: async ([call]) => (await simulate({ ...call, data: call.data ?? call.input })).returned,
    eth_estimateGas: async ([call]) => {
      const data = call.data ?? call.input ?? '0x'
      const { gas } = await simulate({ ...call, data })
      // Execution, plus the flat and per-byte costs, plus a margin for refunds and code deposit.
      return hex((gas * 13n) / 10n + 80_000n + BigInt(data.length) * 8n)
    },
    eth_sendRawTransaction: ([raw]) => send(raw),
    eth_getTransactionReceipt: ([h]) => receipts.get(h) ?? null,
    eth_getTransactionByHash: ([h]) => txs.get(h) ?? null,
    eth_getBlockByNumber: ([tag]) => {
      const b = blockAt(tag)
      if (!b) return null
      return {
        number: hex(b.header.number),
        hash: bytesToHex(b.hash()),
        parentHash: b.header.number ? bytesToHex(b.header.parentHash) : ZERO_HASH,
        timestamp: hex(b.header.timestamp),
        nonce: '0x0000000000000000',
        difficulty: '0x0',
        gasLimit: hex(GAS_LIMIT),
        gasUsed: '0x0',
        miner: '0x' + '00'.repeat(20),
        extraData: '0x',
        baseFeePerGas: hex(BASE_FEE),
        transactions: [],
      }
    },
    eth_getLogs: ([{ address, topics = [], fromBlock = '0x0', toBlock = 'latest' }]) => {
      const lo = Number(blockAt(fromBlock)?.header.number ?? 0)
      const hi = Number(blockAt(toBlock)?.header.number ?? blocks.length)
      return logs.filter(
        (l) =>
          (!address || l.address === address.toLowerCase()) &&
          Number(l.blockNumber) >= lo &&
          Number(l.blockNumber) <= hi &&
          topics.every((t, i) => topicMatches(t, l.topics[i])),
      )
    },
  }

  // The VM keeps one shared state, so requests run strictly one after another.
  let queue = Promise.resolve()
  const enqueue = (job) => {
    const run = queue.then(job)
    queue = run.catch(() => {})
    return run
  }

  return {
    request: ({ method, params = [] }) => {
      const handler = methods[method]
      if (!handler) return Promise.reject(Object.assign(new Error(`Unsupported: ${method}`), { code: -32601 }))
      return enqueue(() => handler(params))
    },
    /** Test helpers that a real chain does not have. */
    mine: (n = 1) => enqueue(() => { for (let i = 0; i < n; i++) mine() }),
    skipTime: (seconds) => enqueue(() => { clockOffset += seconds; mine() }),
    setCode: (a, code) => enqueue(() => vm.stateManager.putCode(createAddressFromString(a), hexToBytes(code))),
    setBalance: (a, wei) => enqueue(() => vm.stateManager.putAccount(createAddressFromString(a), createAccount({ balance: wei }))),
  }
}
