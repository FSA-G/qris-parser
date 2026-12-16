import { type AmountInput, formatAmount, formatPercentage } from './amount'
import { ADDITIONAL_DATA_IDS, type AdditionalDataKey } from './constants'
import { fail } from './errors'
import { encodeObjects } from './tlv'

/** How to fill IDs 55 to 57. */
export type TipInput =
  /** Ask the payer to enter a tip (55 = 01). */
  | 'prompt'
  /** Fixed convenience fee (55 = 02, 56 = value). */
  | { fixed: AmountInput }
  /** Percentage convenience fee (55 = 03, 57 = value). */
  | { percentage: number | string }

/** Fields of the Additional Data Field Template (ID 62). Use `"***"` to have the app ask the payer. */
export type AdditionalDataInput = { [K in AdditionalDataKey]?: string } & {
  /** Raw sub-IDs, e.g. `{ "50": "0012COM.EXAMPLE..." }`. Named fields win on conflict. */
  fields?: Record<string, string>
}

/**
 * An ordered list of data objects that keeps the original order of existing
 * IDs and inserts new IDs before the first larger ID.
 */
export class ObjectList {
  readonly items: { id: string; value: string }[]

  constructor(items: ReadonlyArray<{ id: string; value: string }> = []) {
    this.items = items.map((o) => ({ id: o.id, value: o.value }))
  }

  get(id: string): string | undefined {
    return this.items.find((o) => o.id === id)?.value
  }

  set(id: string, value: string): void {
    const existing = this.items.find((o) => o.id === id)
    if (existing) {
      existing.value = value
      return
    }
    const at = this.items.findIndex((o) => o.id > id)
    if (at === -1) this.items.push({ id, value })
    else this.items.splice(at, 0, { id, value })
  }

  delete(id: string): void {
    const at = this.items.findIndex((o) => o.id === id)
    if (at !== -1) this.items.splice(at, 1)
  }

  encode(path = ''): string {
    return encodeObjects(this.items, path)
  }
}

/** Writes IDs 55 to 57 for a tip input, or removes them for `null`. */
export function applyTip(list: ObjectList, tip: TipInput | null): void {
  list.delete('55')
  list.delete('56')
  list.delete('57')
  if (tip === null) return
  if (tip === 'prompt') {
    list.set('55', '01')
  } else if (typeof tip === 'object' && 'fixed' in tip) {
    list.set('55', '02')
    list.set('56', formatAmount(tip.fixed, '56'))
  } else if (typeof tip === 'object' && 'percentage' in tip) {
    list.set('55', '03')
    list.set('57', formatPercentage(tip.percentage, '57'))
  } else {
    fail(
      'INVALID_INPUT',
      '55',
      'tip must be "prompt", { fixed } or { percentage }',
      'tip harus "prompt", { fixed }, atau { percentage }',
    )
  }
}

/** Merges additional data input into an existing list of ID 62 sub-objects. */
export function applyAdditionalData(list: ObjectList, input: AdditionalDataInput): void {
  for (const [id, value] of Object.entries(input.fields ?? {})) {
    if (!/^[0-9]{2}$/.test(id)) {
      fail(
        'INVALID_INPUT',
        `62.${id}`,
        `Sub-ID must be two digits, got "${id}"`,
        `Sub-ID harus dua digit, bukan "${id}"`,
      )
    }
    list.set(id, value)
  }
  for (const [key, id] of Object.entries(ADDITIONAL_DATA_IDS) as [AdditionalDataKey, string][]) {
    const value = input[key]
    if (value !== undefined) list.set(id, value)
  }
}
