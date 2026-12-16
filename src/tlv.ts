import { charLength } from './charset'
import { fail } from './errors'

/** One ID-Length-Value data object. */
export interface DataObject {
  /** Two-digit ID, e.g. `"59"`. */
  id: string
  /** Value length in characters. */
  length: number
  value: string
}

/**
 * Splits a string into data objects. Lengths count Unicode characters, as
 * EMVCo section 4.4.1.1 requires. Throws `QrisError` (`MALFORMED_TLV`) when
 * the string is not a clean sequence of data objects.
 *
 * @param path Prefix for error paths when decoding a template, e.g. `"62"`.
 */
export function decodeTlv(input: string, path: string = ''): DataObject[] {
  const chars = Array.from(input)
  const out: DataObject[] = []
  const where = (id?: string) => (path && id ? `${path}.${id}` : (id ?? path))
  let i = 0
  while (i < chars.length) {
    if (chars.length - i < 4) {
      fail(
        'MALFORMED_TLV',
        path,
        `Trailing data at character ${i} is too short to be a data object`,
        `Sisa data di karakter ke-${i} terlalu pendek untuk menjadi objek data`,
      )
    }
    const id = chars.slice(i, i + 2).join('')
    const len = chars.slice(i + 2, i + 4).join('')
    if (!/^[0-9]{2}$/.test(id)) {
      fail(
        'MALFORMED_TLV',
        path,
        `Expected a two-digit ID at character ${i}, found "${id}"`,
        `Seharusnya ada ID dua digit di karakter ke-${i}, tetapi isinya "${id}"`,
      )
    }
    if (!/^[0-9]{2}$/.test(len)) {
      fail(
        'MALFORMED_TLV',
        where(id),
        `Length of ID ${id} is not two digits: "${len}"`,
        `Panjang ID ${id} bukan dua digit: "${len}"`,
      )
    }
    const length = Number(len)
    if (length === 0) {
      fail(
        'MALFORMED_TLV',
        where(id),
        `Length of ID ${id} is 00; it must be 01 to 99`,
        `Panjang ID ${id} bernilai 00, padahal harus 01 sampai 99`,
      )
    }
    if (i + 4 + length > chars.length) {
      fail(
        'MALFORMED_TLV',
        where(id),
        `ID ${id} declares ${length} characters but only ${chars.length - i - 4} remain`,
        `ID ${id} menyatakan panjang ${length} karakter, tetapi hanya tersisa ${chars.length - i - 4}`,
      )
    }
    const value = chars.slice(i + 4, i + 4 + length).join('')
    out.push({ id, length, value })
    i += 4 + length
  }
  return out
}

/**
 * Encodes one data object. Throws `QrisError` (`INVALID_INPUT`) when the ID is
 * not two digits or the value is empty or longer than 99 characters.
 */
export function encodeTlv(id: string, value: string, path: string = id): string {
  if (!/^[0-9]{2}$/.test(id)) {
    fail('INVALID_INPUT', path, `ID must be two digits, got "${id}"`, `ID harus dua digit, bukan "${id}"`)
  }
  if (typeof value !== 'string') {
    fail('INVALID_INPUT', path, `Value of ID ${id} must be a string`, `Nilai ID ${id} harus berupa string`)
  }
  const n = charLength(value)
  if (n < 1 || n > 99) {
    fail(
      'INVALID_INPUT',
      path,
      `Value of ID ${id} must be 1 to 99 characters long, got ${n}`,
      `Nilai ID ${id} harus 1 sampai 99 karakter, bukan ${n}`,
    )
  }
  return id + String(n).padStart(2, '0') + value
}

/** Encodes a list of data objects in the given order. */
export function encodeObjects(objects: ReadonlyArray<{ id: string; value: string }>, path: string = ''): string {
  return objects.map((o) => encodeTlv(o.id, o.value, path ? `${path}.${o.id}` : o.id)).join('')
}
