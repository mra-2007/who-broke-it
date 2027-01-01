// Connect your own scanners to "Who broke it?". You need no account and no API key from us:
// your company signs with its own key, and the contract checks the signature.
import { Contract } from 'ethers'

const ABI = [
  'function handover(uint256 orderId, (uint8 condition, bool sealIntact, bool opened, uint32 weightGrams, bytes32 evidence) scan, (bytes giver, bytes receiver, bytes tag) sigs)',
  'function records(address company) view returns (uint64 handled, uint64 blame)',
]
const HANDOVER = {
  Handover: [
    { name: 'orderId', type: 'uint256' },
    { name: 'leg', type: 'uint8' }, // 0 warehouse intake, 1 courier pickup, 2 delivery, 3 to 5 the way back
    { name: 'condition', type: 'uint8' }, // 0 perfect, 1 worn, 2 damaged, 3 lost
    { name: 'sealIntact', type: 'bool' },
    { name: 'opened', type: 'bool' },
    { name: 'weightGrams', type: 'uint32' },
    { name: 'evidence', type: 'bytes32' }, // a hash of your photo and note, which stay with you
  ],
}

/** 1. The giver, the receiver and the item's chip each sign the same scan. Signing is free. */
export async function signScan(key, contract, { orderId, leg, ...scan }) {
  const { chainId } = await key.provider.getNetwork()
  const domain = { name: 'WhoBrokeIt', version: '1', chainId, verifyingContract: contract }
  return key.signTypedData(domain, HANDOVER, { orderId, leg, ...scan })
}

/** 2. Anybody can send the signed scan. The sender needs no permission and cannot change it. */
export async function sendHandover(sender, contract, { orderId, leg, ...scan }, signatures) {
  const tx = await new Contract(contract, ABI, sender).handover(orderId, scan, signatures)
  return tx.wait()
}

/** 3. Anybody can read a company's track record. `losses` counts each shared loss as a part. */
export async function trackRecord(provider, contract, company) {
  const { handled, blame } = await new Contract(contract, ABI, provider).records(company)
  return { handled: Number(handled), losses: Number(blame) / 1e6 }
}
