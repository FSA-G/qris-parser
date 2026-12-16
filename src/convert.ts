import { type AmountInput, formatAmount } from './amount'
import { assertNoNewErrors } from './build'
import { withCrc } from './crc'
import { type AdditionalDataInput, applyAdditionalData, applyTip, ObjectList, type TipInput } from './encode'
import { fail } from './errors'
import { inspect } from './inspect'
import { type ParseOptions, parse } from './parse'
import { decodeTlv } from './tlv'

export interface DynamicOptions extends ParseOptions {
  /** Transaction amount for ID 54, e.g. `15000` or `"15000"`. */
  amount: AmountInput
  /**
   * Tip or convenience fee (IDs 55 to 57). Leave out to keep whatever the
   * source payload has, pass `null` to remove it.
   */
  tip?: TipInput | null
  /** Fields to add to or replace in ID 62, e.g. `{ billNumber: 'INV-001' }`. */
  additionalData?: AdditionalDataInput
}

export interface StaticOptions extends ParseOptions {
  /** Remove IDs 55 to 57 as well. Default `false`. */
  removeTip?: boolean
}

function rewrite(payload: string, options: ParseOptions, edit: (list: ObjectList) => void): string {
  const q = parse(payload, options)
  const before = inspect(payload, 'emvco').issues
  const list = new ObjectList(q.dataObjects.filter((o) => o.id !== '63'))
  edit(list)
  const out = withCrc(list.encode())
  assertNoNewErrors(out, before)
  return out
}

/**
 * Turns a static QRIS into a dynamic one for a single payment: sets ID 01 to
 * `12`, writes the amount to ID 54, optionally sets a tip or convenience fee
 * (55 to 57) and additional data (62), then recomputes the CRC. Every other
 * data object, including merchant accounts and NMID, is kept byte for byte in
 * its original order.
 *
 * Also works on a dynamic payload, to change its amount.
 *
 * ```ts
 * toDynamic(staticPayload, { amount: 25000, tip: { fixed: 1000 } })
 * ```
 */
export function toDynamic(payload: string, options: DynamicOptions): string {
  if (options === null || typeof options !== 'object' || options.amount === undefined) {
    fail('INVALID_INPUT', '54', 'toDynamic needs an amount', 'toDynamic membutuhkan nominal (amount)')
  }
  const amount = formatAmount(options.amount, '54')
  return rewrite(payload, options, (list) => {
    list.set('01', '12')
    list.set('54', amount)
    if (options.tip !== undefined) applyTip(list, options.tip)
    if (options.additionalData) {
      const current = list.get('62')
      const sub = new ObjectList(current ? decodeTlv(current, '62') : [])
      applyAdditionalData(sub, options.additionalData)
      if (sub.items.length > 0) list.set('62', sub.encode('62'))
    }
  })
}

/**
 * Turns a dynamic payload back into a static one: sets ID 01 to `11` and
 * removes the amount (ID 54). The tip or fee is kept unless `removeTip` is set.
 */
export function toStatic(payload: string, options: StaticOptions = {}): string {
  return rewrite(payload, options, (list) => {
    list.set('01', '11')
    list.delete('54')
    if (options.removeTip) applyTip(list, null)
  })
}
