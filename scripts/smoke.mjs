// Runs the built package (dist/) under the current Node.js version, without
// any dev dependency. CI uses it to prove the package works on Node 18+.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const STATIC =
  '00020101021126690016ID.CO.CONTOH.WWW0119936009990000000001902150000000000000190303UMI51440014ID.CO.QRIS.WWW0215ID10200123456780303UMI5204581253033605802ID5913WARUNG CONTOH6015JAKARTA SELATAN61051234562070703T0163040EC1'

const esm = await import('../dist/index.js')
const cjs = createRequire(import.meta.url)('../dist/index.cjs')

for (const [name, lib] of [
  ['esm', esm],
  ['cjs', cjs],
]) {
  const q = lib.parse(STATIC)
  assert.equal(q.qris.nmid, 'ID1020012345678', name)
  assert.equal(lib.crc16('123456789'), '29B1', name)
  const dyn = lib.toDynamic(STATIC, { amount: 25000 })
  assert.equal(lib.parse(dyn).amount, '25000', name)
  assert.equal(lib.validate(dyn).valid, true, name)
}

const out = execFileSync(process.execPath, ['dist/bin.mjs', 'validate', STATIC, '--lang', 'en']).toString()
assert.equal(out, 'Valid\n')

console.log(`smoke ok on Node ${process.versions.node}`)
