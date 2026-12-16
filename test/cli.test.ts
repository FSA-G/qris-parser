import { describe, expect, it } from 'vitest'
import { runCli } from '../src/cli'
import { parse, VERSION } from '../src/index'
import { DYNAMIC, STATIC, variant } from './fixtures'

async function run(argv: string[], stdin = '') {
  let out = ''
  let err = ''
  const code = await runCli(argv, {
    stdout: (t) => {
      out += t
    },
    stderr: (t) => {
      err += t
    },
    readStdin: async () => stdin,
  })
  return { code, out, err }
}

describe('cli', () => {
  it('prints help and version', async () => {
    expect((await run(['--help'])).out).toContain('Pemakaian / Usage')
    expect((await run(['-v'])).out).toBe(`${VERSION}\n`)
    const none = await run([])
    expect(none.code).toBe(2)
    expect(none.out).toContain('qris-parser parse')
  })

  it('rejects unknown options and commands', async () => {
    expect((await run(['--wat'])).code).toBe(2)
    const r = await run(['frobnicate', STATIC])
    expect(r.code).toBe(2)
    expect(r.err).toContain('Perintah tidak dikenal')
    expect((await run(['frobnicate', '--lang', 'en'])).err).toContain('Unknown command')
  })

  it('parses from an argument or from stdin', async () => {
    const a = await run(['parse', STATIC])
    expect(a.code).toBe(0)
    const json = JSON.parse(a.out)
    expect(json.merchantName).toBe('WARUNG CONTOH')
    expect(json.dataObjects).toBeUndefined()
    const b = await run(['decode'], `${STATIC}\n`)
    expect(JSON.parse(b.out).qris.nmid).toBe('ID1020012345678')
  })

  it('reports parse errors in Indonesian by default and English on request', async () => {
    const bad = `${STATIC.slice(0, -4)}0000`
    const id = await run(['parse', bad])
    expect(id.code).toBe(1)
    expect(id.err).toContain('[63] CRC_MISMATCH: CRC tertulis 0000')
    const en = await run(['parse', bad, '--lang', 'en'])
    expect(en.err).toContain('CRC is 0000')
    expect((await run(['parse', bad, '--no-crc'])).code).toBe(0)
    expect((await run(['parse', 'xx'])).err).toContain('MALFORMED_TLV')
  })

  it('validates with text or JSON output', async () => {
    const ok = await run(['validate', STATIC])
    expect(ok).toEqual({ code: 0, out: 'Sah\n', err: '' })
    expect((await run(['validate', STATIC, '--lang', 'en'])).out).toBe('Valid\n')
    const bad = await run(['validate', variant({ '59': 'X'.repeat(26), '58': 'SG' })])
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('ERROR   [59] TOO_LONG')
    expect(bad.out).toContain('WARNING [58] UNUSUAL_VALUE')
    expect(bad.out).toContain('Tidak sah')
    expect((await run(['validate', variant({ '59': 'X'.repeat(26) }), '--lang', 'en'])).out).toContain('Invalid')
    const emv = await run(['validate', variant({ '51': null }), '--profile', 'emvco', '--json'])
    expect(JSON.parse(emv.out)).toEqual({ valid: true, errors: [], warnings: [] })
    const noProblem = await run(['validate', '', '--json'])
    expect(JSON.parse(noProblem.out).errors[0].code).toBe('EMPTY_PAYLOAD')
  })

  it('turns a static QRIS into a dynamic one', async () => {
    const r = await run(['dynamic', STATIC, '--amount', '25000', '--fee', '1000', '--bill', 'INV-001'])
    expect(r).toEqual({ code: 0, out: `${DYNAMIC}\n`, err: '' })
    const pct = parse((await run(['dynamic', STATIC, '--amount', '1', '--fee-percent', '2.5'])).out)
    expect(pct.tip).toEqual({ type: 'percentage', value: '2.5' })
    const tip = parse(
      (await run(['dynamic', '--amount', '1', '--tip', '--reference', 'R', '--terminal', 'T9'], STATIC)).out,
    )
    expect(tip.tip).toEqual({ type: 'prompt' })
    expect(tip.additionalData?.referenceLabel).toBe('R')
    expect(tip.additionalData?.terminalLabel).toBe('T9')
    const plain = parse((await run(['dynamic', STATIC, '--amount', '7'])).out)
    expect(plain.amount).toBe('7')
  })

  it('checks dynamic options', async () => {
    expect((await run(['dynamic', STATIC])).err).toContain('--amount wajib')
    expect((await run(['dynamic', STATIC, '--lang', 'en'])).err).toContain('--amount is required')
    const both = await run(['dynamic', STATIC, '--amount', '1', '--fee', '1', '--tip'])
    expect(both.code).toBe(2)
    expect(both.err).toContain('Pilih salah satu')
    expect((await run(['dynamic', STATIC, '--amount', '1', '--fee', '1', '--tip', '--lang', 'en'])).err).toContain(
      'only one',
    )
    expect((await run(['dynamic', STATIC, '--amount', '0'])).code).toBe(1)
  })

  it('turns a dynamic QRIS into a static one', async () => {
    const keep = parse((await run(['static', DYNAMIC])).out)
    expect(keep.amount).toBeUndefined()
    expect(keep.tip).toBeDefined()
    expect(parse((await run(['static', DYNAMIC, '--remove-tip'])).out).tip).toBeUndefined()
  })

  it('computes a CRC', async () => {
    expect((await run(['crc', '123456789'])).out).toBe('29B1\n')
    expect((await run(['crc'], '123456789\n')).out).toBe('29B1\n')
  })

  it('rethrows unexpected errors', async () => {
    await expect(
      runCli(['parse'], {
        stdout: () => {},
        stderr: () => {},
        readStdin: async () => {
          throw new Error('boom')
        },
      }),
    ).rejects.toThrow('boom')
  })
})
