import { describe, expect, it } from 'vitest'
import {
  build,
  formatAmount,
  formatPercentage,
  PROMPT,
  parse,
  type QrisInput,
  toDynamic,
  toStatic,
  validate,
} from '../src/index'
import { DYNAMIC, EMVCO_EXAMPLE, STATIC, thrown, tlv, variant } from './fixtures'

const base: QrisInput = {
  qris: { nmid: 'ID1020012345678', criteria: 'UMI' },
  merchantAccounts: [
    { gui: 'ID.CO.CONTOH.WWW', pan: '9360099900000000019', merchantId: '000000000000019', criteria: 'UMI' },
  ],
  merchantCategoryCode: '5812',
  merchantName: 'WARUNG CONTOH',
  merchantCity: 'JAKARTA SELATAN',
  postalCode: '12345',
  additionalData: { terminalLabel: 'T01' },
}

describe('build', () => {
  it('reproduces the static fixture byte for byte', () => {
    expect(build(base)).toBe(STATIC)
  })

  it('reproduces the dynamic fixture byte for byte', () => {
    expect(
      build({
        ...base,
        amount: 25000,
        tip: { fixed: 1000 },
        additionalData: { billNumber: 'INV-001', terminalLabel: 'T01' },
      }),
    ).toBe(DYNAMIC)
  })

  it('reproduces the EMVCo Annex B example content', () => {
    const out = build({
      initiationMethod: 'dynamic',
      merchantAccounts: [
        { id: '29', gui: 'D15600000000', fields: { '05': 'A93FO3230Q' } },
        { id: '31', gui: 'D15600000001', fields: { '03': '12345678' } },
      ],
      merchantCategoryCode: '4111',
      currency: '156',
      amount: '23.72',
      tip: 'prompt',
      countryCode: 'CN',
      merchantName: 'BEST TRANSPORT',
      merchantCity: 'BEIJING',
      additionalData: {
        storeLabel: '1234',
        customerLabel: PROMPT,
        terminalLabel: 'A6008667',
        additionalConsumerDataRequest: 'ME',
      },
      language: { preference: 'ZH', merchantName: '最佳运输', merchantCity: '北京' },
      unreserved: [{ id: '91', gui: 'A011223344998877', fields: { '07': '12345678' } }],
    })
    const { dataObjects: a, crc: _c1, ...mine } = parse(out)
    const { dataObjects: b, crc: _c2, ...theirs } = parse(EMVCO_EXAMPLE)
    expect(mine).toEqual(theirs)
    // Same data objects; only the order (and therefore the CRC) differs.
    const key = (o: { id: string; value: string }) => `${o.id}${o.value}`
    expect(new Set(a.filter((o) => o.id !== '63').map(key))).toEqual(new Set(b.filter((o) => o.id !== '63').map(key)))
  })

  it('defaults to static without amount and dynamic with one', () => {
    expect(parse(build(base)).initiationMethod).toBe('static')
    expect(parse(build({ ...base, amount: '15000' })).initiationMethod).toBe('dynamic')
    expect(parse(build({ ...base, initiationMethod: 'dynamic' })).initiationMethod).toBe('dynamic')
  })

  it('writes percentage fees and prompts', () => {
    expect(parse(build({ ...base, tip: { percentage: 2.5 } })).tip).toEqual({ type: 'percentage', value: '2.5' })
    expect(parse(build({ ...base, tip: 'prompt' })).tip).toEqual({ type: 'prompt' })
  })

  it('allocates template IDs from 26 and keeps 51 for QRIS', () => {
    const out = parse(
      build({
        ...base,
        merchantAccounts: [{ gui: 'A.B' }, { gui: 'C.D' }, { id: '04', value: '4111111111111111' }],
      }),
    )
    expect(out.merchantAccounts.map((a) => a.id)).toEqual(['04', '26', '27', '51'])
  })

  it('puts QRIS on another ID when asked', () => {
    const out = parse(
      build({ ...base, qris: { nmid: 'ID1020012345678', id: '26' }, merchantAccounts: [{ gui: 'A.B' }] }),
    )
    expect(out.qris?.id).toBe('26')
    expect(out.merchantAccounts.map((a) => a.id)).toEqual(['26', '27'])
  })

  it('builds without a QRIS template and with raw additional data and unreserved templates', () => {
    const out = build({
      merchantAccounts: [{ gui: 'COM.EXAMPLE' }],
      merchantCategoryCode: '5999',
      merchantName: 'SHOP',
      merchantCity: 'SINGAPORE',
      currency: '702',
      countryCode: 'SG',
      additionalData: { fields: { '50': tlv('00', 'COM.EXAMPLE') + tlv('01', 'X') }, merchantChannel: '521' },
      language: { preference: 'ZH', merchantName: '商店' },
      unreserved: [{ gui: 'COM.EXAMPLE' }, { gui: 'COM.OTHER', fields: { '01': 'v' } }],
    })
    const q = parse(out)
    expect(q.qris).toBeUndefined()
    expect(q.additionalData?.merchantChannel).toBe('521')
    expect(q.additionalData?.fields['50']).toBe('0011COM.EXAMPLE0101X')
    expect(q.language?.merchantCity).toBeUndefined()
    expect(q.unreserved.map((u) => u.id)).toEqual(['80', '81'])
    expect(validate(out, { profile: 'emvco' }).valid).toBe(true)
  })

  it('skips an empty additional data template', () => {
    expect(parse(build({ ...base, additionalData: {} })).additionalData).toBeUndefined()
  })

  it('throws for invalid input with every problem listed', () => {
    const e = thrown(() => build({ ...base, merchantName: 'X'.repeat(30), merchantCity: 'Y'.repeat(20) }))
    expect(e.issues.map((i) => `${i.code}@${i.path}`)).toEqual(['TOO_LONG@59', 'TOO_LONG@60'])
  })

  it('rejects bad IDs and options', () => {
    expect(thrown(() => build(null as unknown as QrisInput)).code).toBe('INVALID_INPUT')
    expect(thrown(() => build({ ...base, initiationMethod: 'x' as 'static' })).path).toBe('01')
    expect(thrown(() => build({ ...base, merchantAccounts: [{ id: '51', gui: 'A' }] })).message).toContain('used twice')
    expect(thrown(() => build({ ...base, merchantAccounts: [{ id: '60', gui: 'A' }] })).message).toContain('26 to 51')
    expect(thrown(() => build({ ...base, merchantAccounts: [{ id: '30', value: 'x' }] })).message).toContain('2 to 25')
    expect(thrown(() => build({ ...base, unreserved: [{ id: '70', gui: 'A' }] })).message).toContain('80 to 99')
    expect(thrown(() => build({ ...base, qris: { nmid: 'ID1', id: '5' } })).path).toBe('5')
    expect(thrown(() => build({ ...base, merchantName: undefined as unknown as string })).path).toBe('59')
    expect(thrown(() => build({ ...base, tip: { bogus: 1 } as never })).path).toBe('55')
    expect(thrown(() => build({ ...base, additionalData: { fields: { x: 'y' } } })).path).toBe('62.x')
    const many = Array.from({ length: 26 }, (_, i) => ({ gui: `G${i}` }))
    expect(thrown(() => build({ ...base, merchantAccounts: many })).message).toContain('Too many')
  })
})

describe('toDynamic', () => {
  it('turns the static fixture into the dynamic fixture', () => {
    expect(toDynamic(STATIC, { amount: 25000, tip: { fixed: 1000 }, additionalData: { billNumber: 'INV-001' } })).toBe(
      DYNAMIC,
    )
  })

  it('keeps every other object untouched and in order', () => {
    const out = parse(toDynamic(STATIC, { amount: '15000' }))
    const before = parse(STATIC)
    expect(out.dataObjects.map((o) => o.id)).toEqual([
      '00',
      '01',
      '26',
      '51',
      '52',
      '53',
      '54',
      '58',
      '59',
      '60',
      '61',
      '62',
      '63',
    ])
    for (const id of ['26', '51', '52', '53', '58', '59', '60', '61', '62']) {
      expect(out.dataObjects.find((o) => o.id === id)).toEqual(before.dataObjects.find((o) => o.id === id))
    }
    expect(out.amount).toBe('15000')
    expect(out.initiationMethod).toBe('dynamic')
    expect(validate(toDynamic(STATIC, { amount: 15000 })).warnings).toEqual([])
  })

  it('inserts 01 after 00 when the source has no initiation method', () => {
    const out = parse(toDynamic(variant({ '01': null }), { amount: 1 }))
    expect(out.dataObjects.slice(0, 2).map((o) => o.id)).toEqual(['00', '01'])
  })

  it('changes the amount of an already dynamic payload and keeps its fee', () => {
    const out = parse(toDynamic(DYNAMIC, { amount: 50000 }))
    expect(out.amount).toBe('50000')
    expect(out.tip).toEqual({ type: 'fixed', value: '1000' })
  })

  it('replaces or removes the fee', () => {
    expect(parse(toDynamic(DYNAMIC, { amount: 1, tip: { percentage: '1.5' } })).tip).toEqual({
      type: 'percentage',
      value: '1.5',
    })
    expect(parse(toDynamic(DYNAMIC, { amount: 1, tip: 'prompt' })).tip).toEqual({ type: 'prompt' })
    const none = parse(toDynamic(DYNAMIC, { amount: 1, tip: null }))
    expect(none.tip).toBeUndefined()
    expect(none.dataObjects.some((o) => ['55', '56', '57'].includes(o.id))).toBe(false)
  })

  it('creates the additional data template when missing', () => {
    const out = parse(toDynamic(variant({ '62': null }), { amount: 1, additionalData: { referenceLabel: 'REF1' } }))
    expect(out.additionalData).toEqual({ referenceLabel: 'REF1', fields: { '05': 'REF1' } })
  })

  it('leaves ID 62 out when additional data is empty', () => {
    const out = parse(toDynamic(variant({ '62': null }), { amount: 1, additionalData: {} }))
    expect(out.additionalData).toBeUndefined()
  })

  it('rejects a wrong CRC unless checkCrc is false', () => {
    const bad = `${STATIC.slice(0, -4)}0000`
    expect(thrown(() => toDynamic(bad, { amount: 1 })).code).toBe('CRC_MISMATCH')
    expect(parse(toDynamic(bad, { amount: 1, checkCrc: false })).crcValid).toBe(true)
  })

  it('rejects bad amounts and missing options', () => {
    expect(thrown(() => toDynamic(STATIC, { amount: 0 })).code).toBe('INVALID_INPUT')
    expect(thrown(() => toDynamic(STATIC, { amount: '10.000,00' })).code).toBe('INVALID_INPUT')
    expect(thrown(() => toDynamic(STATIC, {} as never)).path).toBe('54')
    expect(thrown(() => toDynamic(STATIC, null as never)).path).toBe('54')
  })

  it('rejects results that break the rules, such as a too long bill number', () => {
    const e = thrown(() => toDynamic(STATIC, { amount: 1, additionalData: { billNumber: 'X'.repeat(26) } }))
    expect(e.code).toBe('TOO_LONG')
    expect(e.path).toBe('62.01')
  })

  it('does not blame the caller for problems already in the source', () => {
    const src = variant({ '59': 'X'.repeat(26) })
    expect(parse(toDynamic(src, { amount: 1 })).amount).toBe('1')
  })
})

describe('toStatic', () => {
  it('removes the amount and keeps the fee by default', () => {
    const out = parse(toStatic(DYNAMIC))
    expect(out.initiationMethod).toBe('static')
    expect(out.amount).toBeUndefined()
    expect(out.tip).toEqual({ type: 'fixed', value: '1000' })
  })

  it('removes the fee when asked', () => {
    expect(parse(toStatic(DYNAMIC, { removeTip: true })).tip).toBeUndefined()
  })

  it('round-trips the static fixture', () => {
    expect(toStatic(toDynamic(STATIC, { amount: 5000 }))).toBe(STATIC)
  })
})

describe('formatAmount', () => {
  it('formats numbers and strings', () => {
    expect(formatAmount(15000)).toBe('15000')
    expect(formatAmount(23.7)).toBe('23.70')
    expect(formatAmount(' 15000.00 ')).toBe('15000.00')
    expect(formatAmount('98.')).toBe('98.')
    expect(formatAmount(10n)).toBe('10')
  })

  it('rejects bad values', () => {
    for (const v of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '0',
      '1,000',
      '-5',
      '',
      '1.2.3',
      2 ** 60,
      '12345678901234',
    ]) {
      expect(thrown(() => formatAmount(v as number)).code).toBe('INVALID_INPUT')
    }
    expect(thrown(() => formatAmount({} as never)).code).toBe('INVALID_INPUT')
    expect(thrown(() => formatAmount(1e21 * 10)).code).toBe('INVALID_INPUT')
  })
})

describe('formatPercentage', () => {
  it('formats numbers and strings', () => {
    expect(formatPercentage(2.5)).toBe('2.5')
    expect(formatPercentage(2.555)).toBe('2.56')
    expect(formatPercentage(10)).toBe('10')
    expect(formatPercentage('00.01')).toBe('00.01')
    expect(formatPercentage(99.99)).toBe('99.99')
  })

  it('rejects out of range and malformed values', () => {
    for (const v of [0, 100, 0.001, '2%', '5,5', '012.50', Number.NaN]) {
      expect(thrown(() => formatPercentage(v)).code).toBe('INVALID_INPUT')
    }
    expect(thrown(() => formatPercentage(null as never)).code).toBe('INVALID_INPUT')
  })
})
