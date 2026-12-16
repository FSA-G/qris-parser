import { describe, expect, it } from 'vitest'
import { crc16, decodeTlv, encodeTlv, QrisError, verifyCrc, withCrc } from '../src/index'
import { encodeObjects } from '../src/tlv'
import { DYNAMIC, EMVCO_EXAMPLE, STATIC, thrown, variant } from './fixtures'

describe('crc16', () => {
  it('matches the CRC-16/CCITT-FALSE check value', () => {
    expect(crc16('123456789')).toBe('29B1')
  })

  it('returns FFFF for empty input (the initial value)', () => {
    expect(crc16('')).toBe('FFFF')
  })

  it('pads to four uppercase hex characters', () => {
    const value = crc16('A')
    expect(value).toMatch(/^[0-9A-F]{4}$/)
  })

  it('reproduces the CRC of the EMVCo Annex B example, which contains UTF-8', () => {
    expect(crc16(EMVCO_EXAMPLE.slice(0, -4))).toBe('A13A')
  })

  it('reproduces fixtures computed independently', () => {
    expect(crc16(STATIC.slice(0, -4))).toBe('0EC1')
    expect(crc16(DYNAMIC.slice(0, -4))).toBe('DE4F')
  })
})

describe('withCrc / verifyCrc', () => {
  it('appends 6304 and the checksum', () => {
    expect(withCrc(STATIC.slice(0, -8))).toBe(STATIC)
  })

  it('verifies good payloads', () => {
    expect(verifyCrc(STATIC)).toBe(true)
    expect(verifyCrc(EMVCO_EXAMPLE)).toBe(true)
    expect(verifyCrc(`  ${STATIC}\n`)).toBe(true)
  })

  it('accepts lowercase hex', () => {
    expect(verifyCrc(`${STATIC.slice(0, -4)}0ec1`)).toBe(true)
  })

  it('rejects wrong, missing or malformed CRCs', () => {
    expect(verifyCrc(`${STATIC.slice(0, -4)}0EC2`)).toBe(false)
    expect(verifyCrc(STATIC.slice(0, -8))).toBe(false)
    expect(verifyCrc(`${STATIC.slice(0, -4)}ZZZZ`)).toBe(false)
    expect(verifyCrc('6304')).toBe(false)
  })

  it('detects a single changed character', () => {
    const tampered = STATIC.replace('WARUNG CONTOH', 'WARUNG CONTOX')
    expect(verifyCrc(tampered)).toBe(false)
  })

  it('works with variant()', () => {
    expect(variant()).toBe(STATIC)
  })
})

describe('decodeTlv', () => {
  it('splits data objects', () => {
    expect(decodeTlv('000201010211')).toEqual([
      { id: '00', length: 2, value: '01' },
      { id: '01', length: 2, value: '11' },
    ])
  })

  it('counts length in characters, not bytes or UTF-16 units', () => {
    expect(decodeTlv('0104最佳运输')).toEqual([{ id: '01', length: 4, value: '最佳运输' }])
    expect(decodeTlv('0102😀a')).toEqual([{ id: '01', length: 2, value: '😀a' }])
  })

  it('returns an empty list for an empty string', () => {
    expect(decodeTlv('')).toEqual([])
  })

  const bad: Array<[string, string]> = [
    ['000', 'short trailing data'],
    ['AB0201', 'non-numeric ID'],
    ['00A201', 'non-numeric length'],
    ['0000', 'zero length'],
    ['000501', 'length past end'],
  ]
  for (const [input, why] of bad) {
    it(`rejects ${why}`, () => {
      expect(() => decodeTlv(input)).toThrow(QrisError)
      const e = thrown(() => decodeTlv(input, '62'))
      expect(e.code).toBe('MALFORMED_TLV')
      expect(e.path.startsWith('62')).toBe(true)
      expect(e.pesan.length).toBeGreaterThan(0)
    })
  }
})

describe('encodeTlv', () => {
  it('encodes id, two-digit length and value', () => {
    expect(encodeTlv('59', 'WARUNG')).toBe('5906WARUNG')
    expect(encodeTlv('01', '最佳运输')).toBe('0104最佳运输')
  })

  it('rejects bad ids, empty, too long and non-string values', () => {
    expect(() => encodeTlv('5', 'x')).toThrow(/two digits/)
    expect(() => encodeTlv('59', '')).toThrow(/1 to 99/)
    expect(() => encodeTlv('59', 'x'.repeat(100))).toThrow(/1 to 99/)
    expect(() => encodeTlv('59', 5 as unknown as string)).toThrow(/string/)
  })

  it('encodes lists with nested paths in errors', () => {
    expect(encodeObjects([{ id: '01', value: 'A' }], '62')).toBe('0101A')
    expect(thrown(() => encodeObjects([{ id: '01', value: '' }], '62')).path).toBe('62.01')
  })
})
