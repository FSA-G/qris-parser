import { describe, expect, it } from 'vitest'
import { parse, QrisError, safeParse, withCrc } from '../src/index'
import { DYNAMIC, EMVCO_EXAMPLE, STATIC, STATIC_BODY, thrown, tlv, variant } from './fixtures'

describe('parse: static QRIS', () => {
  const q = parse(STATIC)

  it('reads the root fields', () => {
    expect(q.payloadFormatIndicator).toBe('01')
    expect(q.pointOfInitiationMethod).toBe('11')
    expect(q.initiationMethod).toBe('static')
    expect(q.merchantCategoryCode).toBe('5812')
    expect(q.currency).toBe('360')
    expect(q.countryCode).toBe('ID')
    expect(q.merchantName).toBe('WARUNG CONTOH')
    expect(q.merchantCity).toBe('JAKARTA SELATAN')
    expect(q.postalCode).toBe('12345')
    expect(q.amount).toBeUndefined()
    expect(q.tip).toBeUndefined()
    expect(q.crc).toBe('0EC1')
    expect(q.crcValid).toBe(true)
  })

  it('reads the national QRIS template', () => {
    expect(q.qris).toEqual({ id: '51', gui: 'ID.CO.QRIS.WWW', nmid: 'ID1020012345678', criteria: 'UMI' })
  })

  it('reads the acquirer template, PAN and NNS', () => {
    expect(q.acquirer).toEqual({
      id: '26',
      primitive: false,
      gui: 'ID.CO.CONTOH.WWW',
      pan: '9360099900000000019',
      nns: '93600999',
      merchantId: '000000000000019',
      criteria: 'UMI',
      fields: {
        '00': 'ID.CO.CONTOH.WWW',
        '01': '9360099900000000019',
        '02': '000000000000019',
        '03': 'UMI',
      },
    })
    expect(q.merchantAccounts.map((a) => a.id)).toEqual(['26', '51'])
  })

  it('reads additional data', () => {
    expect(q.additionalData).toEqual({ terminalLabel: 'T01', fields: { '07': 'T01' } })
  })

  it('keeps the raw data objects in order', () => {
    expect(q.dataObjects.map((o) => o.id)).toEqual([
      '00',
      '01',
      '26',
      '51',
      '52',
      '53',
      '58',
      '59',
      '60',
      '61',
      '62',
      '63',
    ])
  })

  it('accepts a lowercase CRC', () => {
    expect(parse(`${STATIC.slice(0, -4)}0ec1`).crc).toBe('0ec1')
  })

  it('ignores surrounding whitespace', () => {
    expect(parse(`\n ${STATIC} \r\n`).merchantName).toBe('WARUNG CONTOH')
  })
})

describe('parse: dynamic QRIS', () => {
  const q = parse(DYNAMIC)
  it('reads amount, fee and bill number', () => {
    expect(q.initiationMethod).toBe('dynamic')
    expect(q.amount).toBe('25000')
    expect(q.tip).toEqual({ type: 'fixed', value: '1000' })
    expect(q.additionalData?.billNumber).toBe('INV-001')
    expect(q.additionalData?.terminalLabel).toBe('T01')
  })

  it('reads tip prompt and percentage fee', () => {
    expect(parse(variant({ '55': '01' })).tip).toEqual({ type: 'prompt' })
    expect(parse(variant({ '55': '03', '57': '2.5' })).tip).toEqual({ type: 'percentage', value: '2.5' })
  })

  it('leaves tip undefined when the indicator is unknown or its value is missing', () => {
    expect(parse(variant({ '55': '09' })).tip).toBeUndefined()
    expect(parse(variant({ '55': '02' })).tip).toBeUndefined()
  })

  it('leaves initiationMethod undefined for an unknown value or a missing ID 01', () => {
    const odd = parse(variant({ '01': '13' }))
    expect(odd.pointOfInitiationMethod).toBe('13')
    expect(odd.initiationMethod).toBeUndefined()
    const none = parse(variant({ '01': null }))
    expect(none.pointOfInitiationMethod).toBeUndefined()
  })
})

describe('parse: EMVCo Annex B example', () => {
  const q = parse(EMVCO_EXAMPLE)
  it('decodes every part of the specification example', () => {
    expect(q.initiationMethod).toBe('dynamic')
    expect(q.merchantAccounts).toEqual([
      { id: '29', primitive: false, gui: 'D15600000000', fields: { '00': 'D15600000000', '05': 'A93FO3230Q' } },
      {
        id: '31',
        primitive: false,
        gui: 'D15600000001',
        criteria: '12345678',
        fields: { '00': 'D15600000001', '03': '12345678' },
      },
    ])
    expect(q.qris).toBeUndefined()
    expect(q.acquirer?.id).toBe('29')
    expect(q.merchantCategoryCode).toBe('4111')
    expect(q.countryCode).toBe('CN')
    expect(q.merchantName).toBe('BEST TRANSPORT')
    expect(q.merchantCity).toBe('BEIJING')
    expect(q.language).toEqual({
      preference: 'ZH',
      merchantName: '最佳运输',
      merchantCity: '北京',
      fields: { '00': 'ZH', '01': '最佳运输', '02': '北京' },
    })
    expect(q.amount).toBe('23.72')
    expect(q.currency).toBe('156')
    expect(q.tip).toEqual({ type: 'prompt' })
    expect(q.additionalData).toEqual({
      storeLabel: '1234',
      customerLabel: '***',
      terminalLabel: 'A6008667',
      additionalConsumerDataRequest: 'ME',
      fields: { '03': '1234', '06': '***', '07': 'A6008667', '09': 'ME' },
    })
    expect(q.unreserved).toEqual([
      { id: '91', gui: 'A011223344998877', fields: { '00': 'A011223344998877', '07': '12345678' } },
    ])
  })
})

describe('parse: other shapes', () => {
  it('reads primitive merchant accounts (IDs 02 to 25)', () => {
    const q = parse(variant({ '04': '5555444433332222' }))
    expect(q.merchantAccounts[0]).toEqual({ id: '04', primitive: true, value: '5555444433332222', fields: {} })
    expect(q.acquirer?.id).toBe('26')
  })

  it('does not set nns when the PAN is not numeric', () => {
    const q = parse(variant({ '26': tlv('00', 'ID.CO.CONTOH.WWW') + tlv('01', 'ABC') }))
    expect(q.acquirer?.pan).toBe('ABC')
    expect(q.acquirer?.nns).toBeUndefined()
  })

  it('matches the QRIS GUI case-insensitively', () => {
    const q = parse(variant({ '51': tlv('00', 'id.co.qris.www') + tlv('02', 'ID1020012345678') }))
    expect(q.qris).toEqual({ id: '51', gui: 'id.co.qris.www', nmid: 'ID1020012345678' })
  })

  it('has no acquirer when only the national template exists', () => {
    expect(parse(variant({ '26': null })).acquirer).toBeUndefined()
  })

  it('reads unreserved templates without a GUI and RFU IDs without failing', () => {
    const q = parse(variant({ '70': 'X', '80': tlv('01', 'abc') }))
    expect(q.unreserved).toEqual([{ id: '80', fields: { '01': 'abc' } }])
  })

  it('keeps going when a template is malformed', () => {
    const q = parse(variant({ '62': '07' }))
    expect(q.additionalData).toBeUndefined()
    const q2 = parse(variant({ '26': 'garbage' }))
    expect(q2.merchantAccounts[0]).toEqual({ id: '26', primitive: false, fields: {} })
    const q3 = parse(variant({ '64': 'xx', '80': 'yy' }))
    expect(q3.language).toBeUndefined()
    expect(q3.unreserved).toEqual([{ id: '80', fields: {} }])
  })

  it('fills language defaults when sub-IDs are missing', () => {
    const q = parse(variant({ '64': tlv('05', 'x') }))
    expect(q.language).toEqual({ preference: '', merchantName: '', fields: { '05': 'x' } })
  })
})

describe('parse: errors', () => {
  it('rejects a wrong CRC unless checkCrc is false', () => {
    const bad = `${STATIC.slice(0, -4)}0000`
    const e = thrown(() => parse(bad))
    expect(e.code).toBe('CRC_MISMATCH')
    expect(e.path).toBe('63')
    expect(e.message).toContain('0EC1')
    const q = parse(bad, { checkCrc: false })
    expect(q.crcValid).toBe(false)
    expect(q.merchantName).toBe('WARUNG CONTOH')
  })

  it('rejects empty and non-string input', () => {
    expect(thrown(() => parse('   ')).code).toBe('EMPTY_PAYLOAD')
    expect(thrown(() => parse(undefined as unknown as string)).code).toBe('INVALID_INPUT')
  })

  it('rejects broken TLV', () => {
    expect(thrown(() => parse('0002010102')).code).toBe('MALFORMED_TLV')
  })

  it('rejects duplicate root IDs', () => {
    const e = thrown(() => parse(variant({}, tlv('59', 'AGAIN'))))
    expect(e.code).toBe('DUPLICATE_ID')
    expect(e.path).toBe('59')
  })

  it('rejects a payload whose first object is not 00', () => {
    const body = STATIC_BODY.replace('000201', '')
    const e = thrown(() => parse(withCrc(`${body}000201`)))
    expect(e.code).toBe('WRONG_POSITION')
    expect(e.path).toBe('00')
  })

  it('rejects a payload whose CRC is not last', () => {
    const e = thrown(() => parse(`${STATIC}0802AB`))
    expect(e.code).toBe('WRONG_POSITION')
    expect(e.path).toBe('63')
  })

  it('rejects a CRC that is not 4 hex characters', () => {
    expect(thrown(() => parse(`${STATIC_BODY}6303ABC`)).code).toBe('INVALID_FORMAT')
    expect(thrown(() => parse(`${STATIC_BODY}6304XYZW`)).code).toBe('INVALID_FORMAT')
  })

  it('rejects missing mandatory objects', () => {
    for (const id of ['52', '53', '58', '59', '60']) {
      const e = thrown(() => parse(variant({ [id]: null })))
      expect(e.code).toBe('MISSING')
      expect(e.path).toBe(id)
    }
    expect(thrown(() => parse(STATIC_BODY)).path).toBe('63')
    expect(thrown(() => parse(withCrc(STATIC_BODY.replace('000201', '')))).path).toBe('00')
  })

  it('rejects a payload without merchant account information', () => {
    const e = thrown(() => parse(variant({ '26': null, '51': null })))
    expect(e.code).toBe('MISSING')
    expect(e.path).toBe('')
  })

  it('lists every fatal problem on the error', () => {
    const e = thrown(() => parse(variant({ '52': null, '59': null })))
    expect(e).toBeInstanceOf(QrisError)
    expect(e.name).toBe('QrisError')
    expect(e.issues.map((i) => i.path)).toEqual(['52', '59'])
    expect(e.message).toBe('[52] Mandatory data object 52 is missing')
    expect(e.pesan).toBe('Objek data wajib 52 tidak ada')
  })

  it('does not throw for value-level problems', () => {
    expect(parse(variant({ '59': 'X'.repeat(26) })).merchantName).toHaveLength(26)
  })
})

describe('safeParse', () => {
  it('returns ok with the value', () => {
    const r = safeParse(STATIC)
    expect(r.ok && r.value.merchantName).toBe('WARUNG CONTOH')
  })

  it('returns the error instead of throwing', () => {
    const r = safeParse('nope')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe('MALFORMED_TLV')
  })

  it('passes options through', () => {
    expect(safeParse(`${STATIC.slice(0, -4)}0000`, { checkCrc: false }).ok).toBe(true)
  })
})
