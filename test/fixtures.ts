import { withCrc } from '../src/crc'
import { QrisError } from '../src/errors'

/**
 * Fictional merchant. The NMID, PAN and GUI below are made up and do not
 * belong to any real merchant or acquirer. CRCs were computed with an
 * independent implementation.
 */
export const STATIC: string =
  '00020101021126690016ID.CO.CONTOH.WWW0119936009990000000001902150000000000000190303UMI51440014ID.CO.QRIS.WWW0215ID10200123456780303UMI5204581253033605802ID5913WARUNG CONTOH6015JAKARTA SELATAN61051234562070703T0163040EC1'

/** STATIC turned dynamic: amount 25000, fixed fee 1000, bill number INV-001. */
export const DYNAMIC: string =
  '00020101021226690016ID.CO.CONTOH.WWW0119936009990000000001902150000000000000190303UMI51440014ID.CO.QRIS.WWW0215ID10200123456780303UMI520458125303360540525000550202560410005802ID5913WARUNG CONTOH6015JAKARTA SELATAN61051234562180107INV-0010703T016304DE4F'

/** EMVCo MPM v1.1 Annex B.7 example, decoded from the hexadecimal listing in the specification. */
export const EMVCO_EXAMPLE: string =
  '00020101021229300012D156000000000510A93FO3230Q31280012D15600000001030812345678520441115802CN5914BEST TRANSPORT6007BEIJING64200002ZH0104最佳运输0202北京540523.7253031565502016233030412340603***0708A60086670902ME91320016A0112233449988770708123456786304A13A'

export function tlv(id: string, value: string): string {
  return id + String(Array.from(value).length).padStart(2, '0') + value
}

/** STATIC without its CRC object. */
export const STATIC_BODY: string = STATIC.slice(0, -8)

/** Root objects of STATIC in order, so tests can rebuild variants. */
export const PARTS: ReadonlyArray<readonly [string, string]> = [
  ['00', '01'],
  ['01', '11'],
  [
    '26',
    tlv('00', 'ID.CO.CONTOH.WWW') + tlv('01', '9360099900000000019') + tlv('02', '000000000000019') + tlv('03', 'UMI'),
  ],
  ['51', tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID1020012345678') + tlv('03', 'UMI')],
  ['52', '5812'],
  ['53', '360'],
  ['58', 'ID'],
  ['59', 'WARUNG CONTOH'],
  ['60', 'JAKARTA SELATAN'],
  ['61', '12345'],
  ['62', tlv('07', 'T01')],
]

/**
 * Builds a payload from STATIC's parts with a correct CRC. `changes` replaces
 * a value, or removes the object when the value is `null`. IDs that STATIC
 * does not have are inserted in ascending order. `extra` is raw text appended
 * just before the CRC.
 *
 * Note: object keys like "26" are integer-like, so `changes` is read by ID,
 * never by iteration order.
 */
export function variant(changes: Record<string, string | null> = {}, extra = ''): string {
  const ids = new Set([...PARTS.map(([id]) => id), ...Object.keys(changes)])
  const sorted = [...ids].sort()
  let body = ''
  for (const id of sorted) {
    const original = PARTS.find(([pid]) => pid === id)?.[1]
    const value = id in changes ? changes[id] : original
    if (value !== null && value !== undefined) body += tlv(id, value)
  }
  return withCrc(body + extra)
}

/** Runs `fn` and returns the QrisError it throws; fails the test otherwise. */
export function thrown(fn: () => unknown): QrisError {
  try {
    fn()
  } catch (e) {
    if (e instanceof QrisError) return e
    throw e
  }
  throw new Error('Expected a QrisError to be thrown')
}
