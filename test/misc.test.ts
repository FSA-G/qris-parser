import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { charLength, isAns } from '../src/charset'
import * as api from '../src/index'

describe('constants', () => {
  it('describes merchant channels from EMVCo Annex B.8', () => {
    expect(api.describeMerchantChannel('400')).toEqual({
      media: 'Screen/Electronic - Merchant POS/POI',
      location: 'At Merchant premises/registered address',
      presence: 'Attended POI',
    })
    expect(api.describeMerchantChannel('521')?.location).toBe('Remote Commerce')
    expect(api.describeMerchantChannel('800')).toBeUndefined()
    expect(api.describeMerchantChannel('40')).toBeUndefined()
  })

  it('names root IDs', () => {
    expect(api.rootName('59')).toBe('Merchant Name')
    expect(api.rootName('04')).toContain('primitive')
    expect(api.rootName('26')).toContain('template')
    expect(api.rootName('70')).toBe('RFU for EMVCo')
    expect(api.rootName('85')).toBe('Unreserved Template')
    expect(api.rootName('xx')).toBe('Unknown')
  })

  it('exposes QRIS constants', () => {
    expect(api.QRIS_GUI).toBe('ID.CO.QRIS.WWW')
    expect(api.IDR).toBe('360')
    expect(api.PROMPT).toBe('***')
    expect(Object.keys(api.MERCHANT_CRITERIA)).toEqual(['UMI', 'UKE', 'UME', 'UBE', 'URE'])
    expect(api.ADDITIONAL_DATA_IDS.billNumber).toBe('01')
  })
})

describe('charset', () => {
  it('counts code points', () => {
    expect(charLength('a😀b')).toBe(3)
  })

  it('accepts printable ASCII only as ans', () => {
    expect(isAns(' ~')).toBe(true)
    expect(isAns('\t')).toBe(false)
    expect(isAns('é')).toBe(false)
  })
})

describe('package', () => {
  it('VERSION matches package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(api.VERSION).toBe(pkg.version)
  })
})
