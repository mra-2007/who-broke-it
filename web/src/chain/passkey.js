// The courier's real key: a passkey, held by the fingerprint, face or PIN lock of their own device.
// The private key never reaches this page. InsuredCourier.sol checks the signature on the chain.
import { AbiCoder, Contract, ContractFactory, TypedDataEncoder, getBytes, hexlify, sha256, toUtf8Bytes, zeroPadValue } from 'ethers'
import insuredArtifact from '../generated/InsuredCourier.json' with { type: 'json' }

const N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551n

export const passkeysWork = () => Boolean(globalThis.PublicKeyCredential && globalThis.isSecureContext)

/** Asks the device to make a passkey. Returns only public facts, safe to store. */
export async function createPasskey(name = 'Courier') {
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Who broke it?', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    },
  })
  const key = await crypto.subtle.importKey(
    'spki', credential.response.getPublicKey(), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key))
  return { id: hexlify(new Uint8Array(credential.rawId)), qx: hexlify(raw.slice(1, 33)), qy: hexlify(raw.slice(33)), site: location.hostname }
}

/** The two numbers inside a DER signature, with `s` in the lower half, as the contract demands. */
export function readDer(der) {
  let at = 2
  const next = () => {
    const size = der[at + 1]
    const value = BigInt(hexlify(der.slice(at + 2, at + 2 + size)))
    at += 2 + size
    return value
  }
  const r = next(), s = next()
  const word = (v) => zeroPadValue(`0x${v.toString(16).padStart(64, '0')}`, 32)
  return { r: word(r), s: word(s > N / 2n ? N - s : s) }
}

/** Shows the device's own prompt and returns a signature for the contract. */
export async function signWithPasskey(passkey, digest) {
  const { response } = await navigator.credentials.get({
    publicKey: {
      challenge: getBytes(digest),
      rpId: passkey.site,
      allowCredentials: [{ type: 'public-key', id: getBytes(passkey.id) }],
      userVerification: 'required',
    },
  })
  const json = new TextDecoder().decode(response.clientDataJSON)
  const { r, s } = readDer(new Uint8Array(response.signature))
  return AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'bytes32', 'uint256', 'uint256', 'bytes', 'string'],
    [r, s, json.indexOf('"challenge"'), json.indexOf('"type"'), hexlify(new Uint8Array(response.authenticatorData)), json])
}

/** The insurer deploys the courier's account and pays the bond into the escrow. */
export async function deployInsured(insurer, escrow, passkey, bond) {
  const factory = new ContractFactory(insuredArtifact.abi, insuredArtifact.bytecode, insurer)
  const contract = await factory.deploy(escrow, sha256(toUtf8Bytes(passkey.site)), passkey.qx, passkey.qy, { value: bond })
  await contract.deploymentTransaction().wait()
  return contract.getAddress()
}

export const insuredAccount = (address, runner = null) => new Contract(address, insuredArtifact.abi, runner)

/** Stands in for a role's wallet wherever the app only needs an address and a signature. */
export const passkeyRole = (address, passkey) => ({
  address,
  passkey,
  signTypedData: (domain, types, message) => signWithPasskey(passkey, TypedDataEncoder.hash(domain, types, message)),
})
