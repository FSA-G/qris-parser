import { describe, expect, it } from 'vitest'
import { type Issue, isValid, validate } from '../src/index'
import { DYNAMIC, EMVCO_EXAMPLE, STATIC, STATIC_BODY, tlv, variant } from './fixtures'

const codes = (issues: Issue[]) => issues.map((i) => `${i.code}@${i.path}`)
const errorsOf = (payload: string) => codes(validate(payload, { profile: 'emvco' }).errors)
const warningsOf = (payload: string) => codes(validate(payload).warnings)

describe('validate: good payloads', () => {
  it('accepts the fixtures without errors or warnings', () => {
    for (const p of [STATIC, DYNAMIC]) {
      const r = validate(p)
      expect(r.errors).toEqual([])
      expect(r.warnings).toEqual([])
      expect(r.valid).toBe(true)
      expect(r.qris?.merchantName).toBe('WARUNG CONTOH')
    }
  })

  it('accepts the EMVCo example under the emvco profile', () => {
    const r = validate(EMVCO_EXAMPLE, { profile: 'emvco' })
    expect(r.valid).toBe(true)
    expect(r.warnings).toEqual([])
  })

  it('isValid mirrors validate().valid', () => {
    expect(isValid(STATIC)).toBe(true)
    expect(isValid('x')).toBe(false)
    expect(isValid(EMVCO_EXAMPLE, { profile: 'emvco' })).toBe(true)
  })

  it('every issue carries both languages and a severity', () => {
    const r = validate(variant({ '59': 'x'.repeat(30), '58': 'MY' }))
    for (const i of [...r.errors, ...r.warnings]) {
      expect(i.message.length).toBeGreaterThan(0)
      expect(i.pesan.length).toBeGreaterThan(0)
      expect(['error', 'warning']).toContain(i.severity)
    }
  })
})

describe('validate: structure', () => {
  it('reports structural errors without throwing', () => {
    expect(validate('').errors[0]?.code).toBe('EMPTY_PAYLOAD')
    expect(validate(42 as unknown as string).errors[0]?.code).toBe('INVALID_INPUT')
    expect(validate('0002').errors[0]?.code).toBe('MALFORMED_TLV')
    expect(validate('0002').qris).toBeUndefined()
  })

  it('reports a CRC mismatch and a lowercase CRC', () => {
    expect(codes(validate(`${STATIC.slice(0, -4)}0000`).errors)).toEqual(['CRC_MISMATCH@63'])
    const lower = validate(`${STATIC.slice(0, -4)}0ec1`)
    expect(lower.valid).toBe(true)
    expect(codes(lower.warnings)).toEqual(['INVALID_FORMAT@63'])
  })

  it('reports oversized payloads as a warning', () => {
    const big = variant({ '80': tlv('00', 'COM.EXAMPLE') + tlv('01', 'x'.repeat(80)) }, '')
    const huge = variant({
      '80': tlv('00', 'A') + tlv('01', 'x'.repeat(90)),
      '81': tlv('00', 'A') + tlv('01', 'x'.repeat(90)),
      '82': tlv('00', 'A') + tlv('01', 'x'.repeat(90)),
      '83': tlv('00', 'A') + tlv('01', 'x'.repeat(90)),
    })
    expect(warningsOf(big)).not.toContain('PAYLOAD_TOO_LONG@')
    expect(warningsOf(huge)).toContain('PAYLOAD_TOO_LONG@')
  })

  it('reports duplicate sub-IDs in templates', () => {
    expect(errorsOf(variant({ '62': tlv('07', 'A') + tlv('07', 'B') }))).toEqual(['DUPLICATE_ID@62.07'])
  })

  it('reports malformed templates', () => {
    expect(errorsOf(variant({ '62': 'XX' }))).toEqual(['MALFORMED_TLV@62'])
  })

  it('reports RFU root IDs 65 to 79', () => {
    expect(errorsOf(variant({ '65': 'X' }))).toEqual(['RFU_ID@65'])
  })
})

describe('validate: root values', () => {
  const cases: Array<[string, Record<string, string | null>, string[]]> = [
    ['payload format indicator', { '00': '02' }, ['INVALID_VALUE@00']],
    ['payload format indicator length', { '00': '1' }, ['INVALID_FORMAT@00', 'INVALID_VALUE@00']],
    ['point of initiation', { '01': '13' }, ['INVALID_VALUE@01']],
    ['MCC not numeric', { '52': '58A2' }, ['INVALID_FORMAT@52']],
    ['MCC length', { '52': '581' }, ['INVALID_FORMAT@52']],
    ['currency', { '53': '36O' }, ['INVALID_FORMAT@53']],
    ['amount with comma', { '01': '12', '54': '25,000' }, ['INVALID_VALUE@54']],
    ['amount with space', { '01': '12', '54': '3 705' }, ['INVALID_VALUE@54']],
    ['amount zero', { '01': '12', '54': '0.00' }, ['INVALID_VALUE@54']],
    ['amount too long', { '01': '12', '54': '12345678901234' }, ['TOO_LONG@54']],
    ['country lowercase', { '58': 'id' }, ['INVALID_VALUE@58']],
    ['country length', { '58': 'IDN' }, ['INVALID_FORMAT@58', 'INVALID_VALUE@58']],
    ['merchant name too long', { '59': 'X'.repeat(26) }, ['TOO_LONG@59']],
    ['merchant name non-ASCII', { '59': 'WARUNG CAFÉ' }, ['INVALID_FORMAT@59']],
    ['merchant city too long', { '60': 'KOTA ADMINISTRASI' }, ['TOO_LONG@60']],
    ['postal code too long', { '61': '12345678901' }, ['TOO_LONG@61']],
    ['primitive account not ans', { '04': 'é' }, ['INVALID_FORMAT@04']],
  ]
  for (const [name, change, expected] of cases) {
    it(`reports ${name}`, () => {
      expect(errorsOf(variant(change))).toEqual(expected)
    })
  }

  it('accepts EMVCo amount examples "98.73", "98" and "98."', () => {
    for (const a of ['98.73', '98', '98.']) expect(errorsOf(variant({ '01': '12', '54': a }))).toEqual([])
  })
})

describe('validate: tip and convenience fee', () => {
  it('accepts the three indicators with matching values', () => {
    expect(errorsOf(variant({ '55': '01' }))).toEqual([])
    expect(errorsOf(variant({ '55': '02', '56': '1000' }))).toEqual([])
    expect(errorsOf(variant({ '55': '03', '57': '2.5' }))).toEqual([])
    expect(errorsOf(variant({ '55': '03', '57': '00.01' }))).toEqual([])
    expect(errorsOf(variant({ '55': '03', '57': '99.99' }))).toEqual([])
  })

  it('rejects unknown indicators', () => {
    expect(errorsOf(variant({ '55': '04' }))).toEqual(['INVALID_VALUE@55'])
  })

  it('requires 56 for indicator 02 and 57 for indicator 03', () => {
    expect(errorsOf(variant({ '55': '02' }))).toEqual(['MISSING@56'])
    expect(errorsOf(variant({ '55': '03' }))).toEqual(['MISSING@57'])
  })

  it('rejects 56 or 57 without the matching indicator', () => {
    expect(errorsOf(variant({ '56': '1000' }))).toEqual(['INCONSISTENT@56'])
    expect(errorsOf(variant({ '55': '02', '56': '1000', '57': '1' }))).toEqual(['INCONSISTENT@57'])
  })

  it('rejects bad fee values', () => {
    expect(errorsOf(variant({ '55': '02', '56': '0' }))).toEqual(['INVALID_VALUE@56'])
    expect(errorsOf(variant({ '55': '03', '57': '2%' }))).toEqual(['INVALID_VALUE@57'])
    expect(errorsOf(variant({ '55': '03', '57': '100' }))).toEqual(['INVALID_VALUE@57'])
    expect(errorsOf(variant({ '55': '03', '57': '0.00' }))).toEqual(['INVALID_VALUE@57'])
    expect(errorsOf(variant({ '55': '03', '57': '12.345' }))).toEqual(['TOO_LONG@57'])
  })
})

describe('validate: templates', () => {
  it('requires a GUI in merchant account templates', () => {
    expect(errorsOf(variant({ '26': tlv('01', '123') }))).toEqual(['MISSING@26.00'])
  })

  it('limits the GUI to 32 ans characters', () => {
    expect(errorsOf(variant({ '26': tlv('00', 'X'.repeat(33)) }))).toEqual(['TOO_LONG@26.00'])
  })

  it('requires template sub-values to be precomposed', () => {
    expect(errorsOf(variant({ '26': tlv('00', 'A') + tlv('05', 'é') }))).toEqual(['INVALID_FORMAT@26.05'])
  })

  it('checks additional data sub-IDs', () => {
    expect(errorsOf(variant({ '62': tlv('01', 'X'.repeat(26)) }))).toEqual(['TOO_LONG@62.01'])
    expect(errorsOf(variant({ '62': tlv('09', 'AME') }))).toEqual([])
    expect(errorsOf(variant({ '62': tlv('09', 'AA') }))).toEqual(['INVALID_VALUE@62.09'])
    expect(errorsOf(variant({ '62': tlv('09', 'X') }))).toEqual(['INVALID_VALUE@62.09'])
    expect(errorsOf(variant({ '62': tlv('10', 'X'.repeat(21)) }))).toEqual(['TOO_LONG@62.10'])
    expect(errorsOf(variant({ '62': tlv('11', '400') }))).toEqual([])
    expect(errorsOf(variant({ '62': tlv('11', '480') }))).toEqual(['INVALID_VALUE@62.11'])
    expect(errorsOf(variant({ '62': tlv('11', '40') }))).toEqual(['INVALID_FORMAT@62.11'])
    expect(errorsOf(variant({ '62': tlv('12', 'X') }))).toEqual(['RFU_ID@62.12'])
    expect(errorsOf(variant({ '62': tlv('00', 'X') }))).toEqual(['RFU_ID@62.00'])
    expect(errorsOf(variant({ '62': tlv('50', tlv('00', 'COM.EXAMPLE') + tlv('01', 'x')) }))).toEqual([])
    expect(errorsOf(variant({ '62': tlv('50', tlv('01', 'x')) }))).toEqual(['MISSING@62.50.00'])
    expect(errorsOf(variant({ '62': tlv('50', 'bad') }))).toEqual(['MALFORMED_TLV@62.50'])
  })

  it('accepts *** for IDs 01 to 08', () => {
    expect(errorsOf(variant({ '62': tlv('01', '***') + tlv('05', '***') }))).toEqual([])
  })

  it('checks the language template', () => {
    expect(errorsOf(variant({ '64': tlv('00', 'ID') + tlv('01', 'Warung') }))).toEqual([])
    expect(errorsOf(variant({ '64': tlv('01', 'Warung') }))).toEqual(['MISSING@64.00'])
    expect(errorsOf(variant({ '64': tlv('00', 'ID') }))).toEqual(['MISSING@64.01'])
    expect(errorsOf(variant({ '64': tlv('00', 'I1') + tlv('01', 'W') }))).toEqual(['INVALID_VALUE@64.00'])
    expect(errorsOf(variant({ '64': tlv('00', 'ID') + tlv('01', 'W') + tlv('02', 'X'.repeat(16)) }))).toEqual([
      'TOO_LONG@64.02',
    ])
    expect(errorsOf(variant({ '64': tlv('00', 'ID') + tlv('01', 'W') + tlv('03', 'X') }))).toEqual(['RFU_ID@64.03'])
  })

  it('requires a GUI in unreserved templates', () => {
    expect(errorsOf(variant({ '80': tlv('00', 'COM.EXAMPLE') }))).toEqual([])
    expect(errorsOf(variant({ '80': tlv('01', 'x') }))).toEqual(['MISSING@80.00'])
  })
})

describe('validate: QRIS profile warnings', () => {
  it('warns when there is no national QRIS template', () => {
    expect(warningsOf(variant({ '51': null }))).toEqual(['NOT_QRIS@'])
    expect(validate(variant({ '51': null }), { profile: 'emvco' }).warnings).toEqual([])
  })

  it('warns about NMID and criteria', () => {
    expect(warningsOf(variant({ '51': tlv('00', 'ID.CO.QRIS.WWW') + tlv('03', 'UMI') }))).toEqual(['MISSING@51.02'])
    expect(
      warningsOf(variant({ '51': tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID12345') + tlv('03', 'UMI') })),
    ).toEqual(['UNUSUAL_VALUE@51.02'])
    expect(warningsOf(variant({ '51': tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID1020012345678') }))).toEqual([
      'MISSING@51.03',
    ])
    expect(
      warningsOf(variant({ '51': tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID1020012345678') + tlv('03', 'XYZ') })),
    ).toEqual(['UNUSUAL_VALUE@51.03'])
  })

  it('accepts every known merchant criteria', () => {
    for (const c of ['UMI', 'UKE', 'UME', 'UBE', 'URE']) {
      expect(
        warningsOf(variant({ '51': tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID1020012345678') + tlv('03', c) })),
      ).toEqual([])
    }
  })

  it('warns about country and currency', () => {
    expect(warningsOf(variant({ '58': 'SG' }))).toEqual(['UNUSUAL_VALUE@58'])
    expect(warningsOf(variant({ '53': '702' }))).toEqual(['UNUSUAL_VALUE@53'])
  })

  it('warns about initiation method and amount mismatches', () => {
    expect(warningsOf(variant({ '01': null }))).toEqual(['MISSING@01'])
    expect(warningsOf(variant({ '01': '12' }))).toEqual(['INCONSISTENT@54'])
    expect(warningsOf(variant({ '54': '1000' }))).toEqual(['INCONSISTENT@54'])
  })

  it('does not run QRIS checks for mandatory-missing payloads twice', () => {
    const r = validate(STATIC_BODY)
    expect(r.valid).toBe(false)
    expect(r.qris).toBeUndefined()
  })
})
