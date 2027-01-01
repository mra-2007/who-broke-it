// The live code and the serial number, on a real practice chain and with a real QR reader.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sandboxProvider } from '../src/chain/network.js'
import { fingerprint } from '../src/chain/evidence.js'
import { checkCode, codeText, drawCode, findCode, parseCode, plainSerial } from '../src/liveCode.js'

const address = '0x055E88A66166E5bC40511d442F237a0F7AB8061a'

/** Draws the code as pixels, with a white edge. */
function picture(text, scale = 4) {
  const { n, path } = drawCode(text), side = (n + 8) * scale
  const data = new Uint8ClampedArray(side * side * 4).fill(255)
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)/g))
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) data.fill(0, (((+y + 4) * scale + dy) * side + (+x + 4) * scale + dx) * 4, (((+y + 4) * scale + dy) * side + (+x + 4) * scale + dx) * 4 + 3)
  return { data, width: side, height: side }
}

test('a live code is read back from a picture and matches its block', async () => {
  const { provider } = await sandboxProvider()
  const block = await provider.getBlock('latest')
  const text = codeText({ address, orderId: 12, leg: 2, block })
  const found = await findCode(picture(text))
  assert.equal(found.text, text)
  const ask = (more) => checkCode(provider, { text: found.text, address, orderId: 12, leg: 2, ...more })
  assert.deepEqual(await ask({ now: block.timestamp + 60 }), { block: block.number, time: block.timestamp })
  assert.equal((await ask({ now: block.timestamp + 3600 })).problem, 'old')
  assert.equal((await ask({ leg: 1 })).problem, 'other')
  assert.equal((await ask({ orderId: 13 })).problem, 'other')
  assert.equal((await ask({ address: '0x' + '1'.repeat(40) })).problem, 'other')
  assert.equal((await ask({ text: text.slice(0, -1) + (text.endsWith('0') ? '1' : '0') })).problem, 'fake')
  assert.equal((await ask({ text: text.replace(`:${block.number}:`, ':999999:') })).problem, 'fake')
  assert.equal((await ask({ text: undefined })).problem, 'none')
  assert.equal(await findCode(picture('https://example.org')), null)
  assert.equal(parseCode('WBI1:1:2'), null)
})

test('the fingerprint covers the code and the serial number, and older evidence keeps its own', () => {
  const item = { salt: '0x' + '11'.repeat(32), photo: 'data:image/jpeg;base64,AA', note: 'ok', check: null }
  const plain = fingerprint(item)
  assert.equal(fingerprint({ ...item, live: '', serial: '' }), plain)
  const all = [plain, fingerprint({ ...item, live: 'A' }), fingerprint({ ...item, serial: 'A' }), fingerprint({ ...item, live: 'A', serial: 'A' }), fingerprint({ ...item, live: 'AA' })]
  assert.equal(new Set(all).size, all.length)
  assert.equal(plainSerial(' cup-204 18 '), 'CUP20418')
})
