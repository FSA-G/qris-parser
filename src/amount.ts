import { fail } from './errors'

export type AmountInput = number | string | bigint

/**
 * Formats an amount the way EMVCo IDs 54 and 56 require: digits with an
 * optional "." decimal mark, no separators, not zero, at most 13 characters.
 *
 * - Whole numbers are written without decimals: `15000` gives `"15000"`.
 * - Other numbers are written with two decimals: `23.7` gives `"23.70"`.
 * - Strings are checked and kept as written, so `"15000.00"` stays as is.
 *
 * Throws `QrisError` (`INVALID_INPUT`) otherwise.
 */
export function formatAmount(value: AmountInput, path = '54'): string {
  let out: string
  if (typeof value === 'bigint') {
    out = value.toString()
  } else if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      fail(
        'INVALID_INPUT',
        path,
        `Amount must be a positive finite number, got ${value}`,
        `Nominal harus angka positif, bukan ${value}`,
      )
    }
    if (Number.isInteger(value)) {
      if (!Number.isSafeInteger(value)) {
        fail(
          'INVALID_INPUT',
          path,
          'Amount is too large to be represented exactly; pass it as a string',
          'Nominal terlalu besar untuk angka JavaScript; kirim sebagai string',
        )
      }
      out = String(value)
    } else {
      out = value.toFixed(2)
    }
  } else if (typeof value === 'string') {
    out = value.trim()
  } else {
    fail(
      'INVALID_INPUT',
      path,
      'Amount must be a number, bigint or string',
      'Nominal harus berupa number, bigint, atau string',
    )
  }
  if (!/^[0-9]+(\.[0-9]*)?$/.test(out)) {
    fail(
      'INVALID_INPUT',
      path,
      `Amount "${out}" must be digits with at most one "." (no commas, spaces or signs)`,
      `Nominal "${out}" harus angka dengan paling banyak satu "." (tanpa koma, spasi, atau tanda)`,
    )
  }
  if (Number(out) === 0) {
    fail('INVALID_INPUT', path, 'Amount must not be zero', 'Nominal tidak boleh nol')
  }
  if (out.length > 13) {
    fail(
      'INVALID_INPUT',
      path,
      `Amount "${out}" is longer than 13 characters`,
      `Nominal "${out}" lebih dari 13 karakter`,
    )
  }
  return out
}

/**
 * Formats a convenience fee percentage for ID 57: a number from 0.01 to 99.99,
 * at most 5 characters, without "%". `2.5` gives `"2.5"`, `"02.50"` stays.
 */
export function formatPercentage(value: number | string, path = '57'): string {
  let out: string
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      fail('INVALID_INPUT', path, 'Percentage must be a finite number', 'Persentase harus angka yang valid')
    }
    out = String(Math.round(value * 100) / 100)
  } else if (typeof value === 'string') {
    out = value.trim()
  } else {
    fail('INVALID_INPUT', path, 'Percentage must be a number or string', 'Persentase harus berupa number atau string')
  }
  const n = Number(out)
  if (!/^[0-9]+(\.[0-9]*)?$/.test(out) || !(n >= 0.01 && n <= 99.99) || out.length > 5) {
    fail(
      'INVALID_INPUT',
      path,
      `Percentage must be 0.01 to 99.99, at most 5 characters, without "%"; got "${out}"`,
      `Persentase harus 0.01 sampai 99.99, paling banyak 5 karakter, tanpa "%"; bukan "${out}"`,
    )
  }
  return out
}
