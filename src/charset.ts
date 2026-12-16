/**
 * Number of characters in a value, as EMVCo counts them for the Length field
 * (Unicode code points, not UTF-16 units and not bytes).
 */
export function charLength(value: string): number {
  let n = 0
  for (const _ of value) n++
  return n
}

/** Number of UTF-8 bytes. */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

/** Format N: digits only. */
export function isNumeric(value: string): boolean {
  return /^[0-9]+$/.test(value)
}

/**
 * Format ans: the Common Character Set of EMV Book 4, which is the printable
 * ASCII range 0x20 to 0x7E.
 */
export function isAns(value: string): boolean {
  return /^[\x20-\x7E]*$/.test(value)
}

/** Format S: precomposed Unicode, approximated as "already in NFC". */
export function isPrecomposed(value: string): boolean {
  return value === value.normalize('NFC')
}
