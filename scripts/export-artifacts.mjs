// Copies what the web app needs from the Foundry build: ABI, bytecode, and the exact compiler
// input, so the app can publish verified source code right after deploying.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'out')
const dest = join(root, 'web/src/generated')
mkdirSync(dest, { recursive: true })

for (const name of ['CustodyEscrow', 'CastFunder', 'InsuredCourier']) {
  const { abi, bytecode } = JSON.parse(readFileSync(join(out, `${name}.sol/${name}.json`)))
  writeFileSync(join(dest, `${name}.json`), JSON.stringify({ abi, bytecode: bytecode.object }))
}

// The practice chain puts this code at Multicall3's address, so only the code is needed.
const batch = JSON.parse(readFileSync(join(out, 'Batch.sol/Batch.json')))
writeFileSync(join(dest, 'Batch.json'), JSON.stringify({ abi: batch.abi, code: batch.deployedBytecode.object }))

const infos = readdirSync(join(out, 'build-info')).map((f) => JSON.parse(readFileSync(join(out, 'build-info', f))))
const info = infos.find((i) => i.input?.sources?.['contracts/src/CustodyEscrow.sol'])
if (!info) throw new Error('No build info. Run: forge build --skip test --build-info --force')
const { language, settings } = info.input
let compilerVersion
for (const [name, file] of [['CustodyEscrow', 'verify-input'], ['InsuredCourier', 'verify-InsuredCourier']]) {
  const { metadata } = JSON.parse(readFileSync(join(out, `${name}.sol/${name}.json`)))
  compilerVersion = metadata.compiler.version
  // Only the files that this contract needs, so that other contracts cannot change its verification input.
  const sources = Object.fromEntries(Object.keys(metadata.sources).sort().map((path) => [path, info.input.sources[path]]))
  writeFileSync(
    join(root, `web/public/${file}.json`),
    JSON.stringify({ compilerVersion, stdJsonInput: { language, sources, settings } }),
  )
}
console.log('Exported ABI, bytecode and verification input. solc', compilerVersion)
