import { type Issue, QrisError } from './errors'
import { inspect, type Profile } from './inspect'
import type { Qris } from './types'

export interface ParseOptions {
  /** Throw when the CRC does not match. Default `true`. */
  checkCrc?: boolean
}

/** Root IDs whose absence makes a payload unreadable ('' = no merchant account at all). */
const MANDATORY = new Set(['', '00', '52', '53', '58', '59', '60', '63'])

function isFatal(issue: Issue, checkCrc: boolean, decoded: boolean): boolean {
  if (issue.severity !== 'error') return false
  switch (issue.code) {
    case 'INVALID_INPUT':
    case 'EMPTY_PAYLOAD':
    case 'WRONG_POSITION':
      return true
    case 'MALFORMED_TLV':
      // A malformed template only leaves that template empty.
      return !decoded
    case 'DUPLICATE_ID':
      return !issue.path.includes('.')
    case 'MISSING':
      return MANDATORY.has(issue.path)
    case 'CRC_MISMATCH':
    case 'INVALID_FORMAT':
      return checkCrc && issue.path === '63'
    default:
      return false
  }
}

/**
 * Decodes a QRIS (or any EMVCo merchant-presented) payload.
 *
 * Throws `QrisError` when the payload cannot be read: broken TLV structure,
 * duplicate or misplaced IDs, missing mandatory data objects, or (unless
 * `checkCrc: false`) a wrong CRC. Problems with individual values, such as a
 * merchant name longer than 25 characters, do not throw; use `validate` to
 * list them.
 *
 * ```ts
 * const q = parse(payload)
 * q.merchantName  // 'TOKO CONTOH'
 * q.qris?.nmid    // 'ID1020012345678'
 * ```
 */
export function parse(payload: string, options: ParseOptions = {}): Qris {
  const checkCrc = options.checkCrc ?? true
  const { issues, qris } = inspect(payload, 'emvco')
  const fatal = issues.filter((i) => isFatal(i, checkCrc, qris !== undefined))
  if (fatal.length > 0) throw new QrisError(fatal[0] as Issue, fatal)
  return qris as Qris
}

export type SafeParseResult = { ok: true; value: Qris } | { ok: false; error: QrisError }

/** Like `parse`, but returns the error instead of throwing it. */
export function safeParse(payload: string, options: ParseOptions = {}): SafeParseResult {
  try {
    return { ok: true, value: parse(payload, options) }
  } catch (e) {
    if (e instanceof QrisError) return { ok: false, error: e }
    /* v8 ignore next */
    throw e
  }
}

export interface ValidateOptions {
  /**
   * `"qris"` (default) also reports QRIS-specific warnings, such as a missing
   * NMID or a currency other than rupiah. `"emvco"` checks only the EMVCo
   * merchant-presented mode rules.
   */
  profile?: Profile
}

export interface ValidationResult {
  /** True when there are no errors. Warnings do not make a payload invalid. */
  valid: boolean
  errors: Issue[]
  warnings: Issue[]
  /** The decoded payload, when it could be decoded. */
  qris?: Qris
}

/**
 * Checks a payload against the EMVCo MPM v1.1 rules (and QRIS conventions,
 * as warnings) and returns every problem found. Never throws for bad input.
 */
export function validate(payload: string, options: ValidateOptions = {}): ValidationResult {
  const { issues, qris } = inspect(payload, options.profile ?? 'qris')
  const errors = issues.filter((i) => i.severity === 'error')
  const warnings = issues.filter((i) => i.severity === 'warning')
  const result: ValidationResult = { valid: errors.length === 0, errors, warnings }
  if (qris) result.qris = qris
  return result
}

/** True when `validate(payload).valid` is true. */
export function isValid(payload: string, options: ValidateOptions = {}): boolean {
  return validate(payload, options).valid
}
