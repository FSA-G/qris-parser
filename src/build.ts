import { type AmountInput, formatAmount } from './amount'
import { IDR, QRIS_GUI } from './constants'
import { withCrc } from './crc'
import { type AdditionalDataInput, applyAdditionalData, applyTip, ObjectList, type TipInput } from './encode'
import { fail, type Issue, QrisError } from './errors'
import { inspect } from './inspect'
import { encodeTlv } from './tlv'

/** A Merchant Account Information template (IDs 26 to 51). */
export interface MerchantAccountInput {
  /** Root ID from `"26"` to `"51"`. Picked automatically from 26 upward when left out. */
  id?: string
  /** Globally Unique Identifier (sub-ID 00), e.g. `"ID.CO.EXAMPLE.WWW"`. */
  gui: string
  /** Sub-ID 01, the merchant PAN in QRIS. */
  pan?: string
  /** Sub-ID 02, the merchant ID. */
  merchantId?: string
  /** Sub-ID 03, the merchant criteria, e.g. `"UMI"`. */
  criteria?: string
  /** Other sub-IDs, raw. */
  fields?: Record<string, string>
}

/** A primitive Merchant Account Information value (IDs 02 to 25, reserved for card networks). */
export interface PrimitiveAccountInput {
  id: string
  value: string
}

export interface QrisInput {
  /**
   * `"static"` (01 = 11) or `"dynamic"` (01 = 12). Defaults to dynamic when
   * `amount` is given, static otherwise.
   */
  initiationMethod?: 'static' | 'dynamic'
  /** The national QRIS template, written to ID 51 with GUI `ID.CO.QRIS.WWW`. */
  qris?: { nmid: string; criteria?: string; id?: string }
  /** Acquirer (PJSP) templates and other merchant accounts. */
  merchantAccounts?: Array<MerchantAccountInput | PrimitiveAccountInput>
  /** ID 52, four digits (ISO 18245). */
  merchantCategoryCode: string
  /** ID 53. Default `"360"` (rupiah). */
  currency?: string
  /** ID 54. Leave out to let the payer type the amount. */
  amount?: AmountInput
  /** IDs 55 to 57. */
  tip?: TipInput
  /** ID 58. Default `"ID"`. */
  countryCode?: string
  /** ID 59, at most 25 characters. */
  merchantName: string
  /** ID 60, at most 15 characters. */
  merchantCity: string
  /** ID 61, at most 10 characters. */
  postalCode?: string
  /** ID 62. */
  additionalData?: AdditionalDataInput
  /** ID 64. */
  language?: { preference: string; merchantName: string; merchantCity?: string }
  /** IDs 80 to 99. */
  unreserved?: Array<{ id?: string; gui: string; fields?: Record<string, string> }>
}

function encodeTemplate(path: string, fields: Record<string, string>): string {
  const ids = Object.keys(fields).sort()
  return ids.map((id) => encodeTlv(id, fields[id] as string, `${path}.${id}`)).join('')
}

function isPrimitive(a: MerchantAccountInput | PrimitiveAccountInput): a is PrimitiveAccountInput {
  return 'value' in a && !('gui' in a)
}

/**
 * Throws a `QrisError` listing the errors in `payload` that were not already in
 * `before` (compared by code and path).
 */
export function assertNoNewErrors(payload: string, before: Issue[] = []): void {
  const known = new Set(before.filter((i) => i.severity === 'error').map((i) => `${i.code}@${i.path}`))
  const errors = inspect(payload, 'emvco').issues.filter(
    (i) => i.severity === 'error' && !known.has(`${i.code}@${i.path}`),
  )
  if (errors.length > 0) throw new QrisError(errors[0] as Issue, errors)
}

/**
 * Builds a complete payload with CRC. The result is checked against the
 * EMVCo rules; any error throws a `QrisError` listing every problem.
 *
 * ```ts
 * build({
 *   qris: { nmid: 'ID1020012345678', criteria: 'UMI' },
 *   merchantAccounts: [{ gui: 'ID.CO.EXAMPLE.WWW', pan: '9360012300000000017', merchantId: '000000000000017', criteria: 'UMI' }],
 *   merchantCategoryCode: '5812',
 *   merchantName: 'WARUNG CONTOH',
 *   merchantCity: 'JAKARTA',
 * })
 * ```
 */
export function build(input: QrisInput): string {
  if (input === null || typeof input !== 'object') {
    fail('INVALID_INPUT', '', 'Input must be an object', 'Masukan harus berupa objek')
  }
  const list = new ObjectList()
  list.set('00', '01')
  const method = input.initiationMethod ?? (input.amount !== undefined ? 'dynamic' : 'static')
  if (method !== 'static' && method !== 'dynamic') {
    fail(
      'INVALID_INPUT',
      '01',
      'initiationMethod must be "static" or "dynamic"',
      'initiationMethod harus "static" atau "dynamic"',
    )
  }
  list.set('01', method === 'static' ? '11' : '12')

  const used = new Set<string>()
  const claim = (id: string, min: number, max: number, what: string) => {
    const n = Number(id)
    if (!/^[0-9]{2}$/.test(id) || n < min || n > max) {
      fail(
        'INVALID_INPUT',
        id,
        `${what} ID must be ${min} to ${max}, got "${id}"`,
        `ID ${what} harus ${min} sampai ${max}, bukan "${id}"`,
      )
    }
    if (used.has(id)) {
      fail('INVALID_INPUT', id, `ID ${id} is used twice`, `ID ${id} dipakai dua kali`)
    }
    used.add(id)
  }

  const qrisId = input.qris?.id ?? '51'
  if (input.qris) claim(qrisId, 26, 51, 'QRIS template')

  let next = 26
  const nextFree = () => {
    while (used.has(String(next)) || String(next) === qrisId) next++
    if (next > 51) fail('INVALID_INPUT', '', 'Too many merchant accounts', 'Terlalu banyak akun merchant')
    return String(next)
  }

  for (const acc of input.merchantAccounts ?? []) {
    if (isPrimitive(acc)) {
      claim(acc.id, 2, 25, 'Primitive merchant account')
      list.set(acc.id, acc.value)
      continue
    }
    const id = acc.id ?? nextFree()
    claim(id, 26, 51, 'Merchant account template')
    const fields: Record<string, string> = { ...(acc.fields ?? {}), '00': acc.gui }
    if (acc.pan !== undefined) fields['01'] = acc.pan
    if (acc.merchantId !== undefined) fields['02'] = acc.merchantId
    if (acc.criteria !== undefined) fields['03'] = acc.criteria
    list.set(id, encodeTemplate(id, fields))
  }

  if (input.qris) {
    const fields: Record<string, string> = { '00': QRIS_GUI, '02': input.qris.nmid }
    if (input.qris.criteria !== undefined) fields['03'] = input.qris.criteria
    list.set(qrisId, encodeTemplate(qrisId, fields))
  }

  list.set('52', input.merchantCategoryCode)
  list.set('53', input.currency ?? IDR)
  if (input.amount !== undefined) list.set('54', formatAmount(input.amount, '54'))
  if (input.tip !== undefined) applyTip(list, input.tip)
  list.set('58', input.countryCode ?? 'ID')
  list.set('59', input.merchantName)
  list.set('60', input.merchantCity)
  if (input.postalCode !== undefined) list.set('61', input.postalCode)

  if (input.additionalData) {
    const sub = new ObjectList()
    applyAdditionalData(sub, input.additionalData)
    sub.items.sort((a, b) => (a.id < b.id ? -1 : 1))
    if (sub.items.length > 0) list.set('62', sub.encode('62'))
  }

  if (input.language) {
    const fields: Record<string, string> = { '00': input.language.preference, '01': input.language.merchantName }
    if (input.language.merchantCity !== undefined) fields['02'] = input.language.merchantCity
    list.set('64', encodeTemplate('64', fields))
  }

  let nextUnreserved = 80
  for (const t of input.unreserved ?? []) {
    let id = t.id
    if (id === undefined) {
      while (used.has(String(nextUnreserved))) nextUnreserved++
      id = String(nextUnreserved)
    }
    claim(id, 80, 99, 'Unreserved template')
    list.set(id, encodeTemplate(id, { ...(t.fields ?? {}), '00': t.gui }))
  }

  const payload = withCrc(list.encode())
  assertNoNewErrors(payload)
  return payload
}
