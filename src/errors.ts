/**
 * Stable issue codes. Codes never change between minor versions, so they are
 * safe to match on. Messages may be reworded.
 */
export type IssueCode =
  | 'EMPTY_PAYLOAD'
  | 'MALFORMED_TLV'
  | 'DUPLICATE_ID'
  | 'WRONG_POSITION'
  | 'MISSING'
  | 'INVALID_FORMAT'
  | 'INVALID_VALUE'
  | 'TOO_LONG'
  | 'CRC_MISMATCH'
  | 'RFU_ID'
  | 'INCONSISTENT'
  | 'PAYLOAD_TOO_LONG'
  | 'NOT_QRIS'
  | 'UNUSUAL_VALUE'
  | 'INVALID_INPUT'

export type Severity = 'error' | 'warning'

export interface Issue {
  /** Stable machine-readable code. */
  code: IssueCode
  /**
   * Where the problem is, as data object IDs joined by dots, e.g. `"59"` or
   * `"62.05"`. Empty string for the payload as a whole.
   */
  path: string
  /** English description. */
  message: string
  /** Indonesian description (pesan dalam Bahasa Indonesia). */
  pesan: string
  severity: Severity
}

export class QrisError extends Error {
  readonly code: IssueCode
  readonly path: string
  readonly pesan: string
  /** Every error found, when more than one was collected. */
  readonly issues: Issue[]

  constructor(issue: Issue, issues: Issue[] = [issue]) {
    super(issue.path ? `[${issue.path}] ${issue.message}` : issue.message)
    this.name = 'QrisError'
    this.code = issue.code
    this.path = issue.path
    this.pesan = issue.pesan
    this.issues = issues
  }
}

export function makeIssue(
  code: IssueCode,
  path: string,
  message: string,
  pesan: string,
  severity: Severity = 'error',
): Issue {
  return { code, path, message, pesan, severity }
}

export function fail(code: IssueCode, path: string, message: string, pesan: string): never {
  throw new QrisError(makeIssue(code, path, message, pesan))
}
