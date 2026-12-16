/**
 * CRC as required by EMVCo MPM section 4.7.3: ISO/IEC 13239, polynomial 0x1021,
 * initial value 0xFFFF, no reflection, no final XOR (also known as
 * CRC-16/CCITT-FALSE or CRC-16/IBM-3740). Computed over the UTF-8 bytes.
 */

const TABLE = (() => {
  const table = new Uint16Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i << 8
    for (let bit = 0; bit < 8; bit++) {
      c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff
    }
    table[i] = c
  }
  return table
})()

const encoder = new TextEncoder()

/** CRC of `data` as four uppercase hexadecimal characters, e.g. `"A13A"`. */
export function crc16(data: string): string {
  let crc = 0xffff
  for (const byte of encoder.encode(data)) {
    crc = ((crc << 8) & 0xffff) ^ (TABLE[((crc >> 8) ^ byte) & 0xff] as number)
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** The ID and Length of the CRC data object, which the checksum also covers. */
export const CRC_PREFIX = '6304'

/**
 * Appends the CRC data object to a payload that does not have one yet.
 *
 * ```ts
 * withCrc('000201...6007JAKARTA') // '000201...6007JAKARTA6304XXXX'
 * ```
 */
export function withCrc(payloadWithoutCrc: string): string {
  const body = payloadWithoutCrc + CRC_PREFIX
  return body + crc16(body)
}

/**
 * True when the last data object is a CRC (`6304XXXX`) that matches the rest
 * of the payload. Hex letters may be upper or lower case.
 */
export function verifyCrc(payload: string): boolean {
  const p = payload.trim()
  if (p.length < 8) return false
  const tail = p.slice(-8)
  if (!tail.startsWith(CRC_PREFIX)) return false
  const given = tail.slice(4).toUpperCase()
  if (!/^[0-9A-F]{4}$/.test(given)) return false
  return crc16(p.slice(0, -4)) === given
}
