import type { DataObject } from './tlv'

export type InitiationMethod = 'static' | 'dynamic'

/** Tip or convenience fee (IDs 55, 56, 57). */
export type Tip =
  /** 55 = 01: the app asks the payer to enter a tip. */
  | { type: 'prompt' }
  /** 55 = 02: a fixed fee in 56, e.g. `"1000"`. */
  | { type: 'fixed'; value: string }
  /** 55 = 03: a percentage fee in 57, e.g. `"2.5"`. */
  | { type: 'percentage'; value: string }

/** A Merchant Account Information data object (IDs 02 to 51). */
export interface MerchantAccount {
  /** Root ID, e.g. `"26"` or `"51"`. */
  id: string
  /** True for IDs 02 to 25, which hold a single value instead of a template. */
  primitive: boolean
  /** Raw value of a primitive ID (02 to 25). */
  value?: string
  /** Sub-ID 00 of a template: the Globally Unique Identifier, e.g. `"ID.CO.QRIS.WWW"`. */
  gui?: string
  /** Sub-ID 01. In QRIS acquirer templates this is the merchant PAN. */
  pan?: string
  /**
   * First 8 digits of `pan`, when `pan` is all digits. In Indonesia this prefix
   * is commonly the acquirer's NNS (Nomor Nasional Switching).
   */
  nns?: string
  /** Sub-ID 02. In QRIS acquirer templates this is the merchant ID; in the national QRIS template it is the NMID. */
  merchantId?: string
  /** Sub-ID 03: QRIS merchant criteria, e.g. `"UMI"`. */
  criteria?: string
  /** Every sub-ID of the template, raw. */
  fields: Record<string, string>
}

/** The national QRIS template (GUI `ID.CO.QRIS.WWW`). */
export interface QrisInfo {
  /** Root ID that carries it, usually `"51"`. */
  id: string
  gui: string
  /** National Merchant ID (sub-ID 02), e.g. `"ID1020012345678"`. */
  nmid?: string
  /** Merchant criteria (sub-ID 03), e.g. `"UMI"`. */
  criteria?: string
}

/** Additional Data Field Template (ID 62). */
export interface AdditionalData {
  billNumber?: string
  mobileNumber?: string
  storeLabel?: string
  loyaltyNumber?: string
  referenceLabel?: string
  customerLabel?: string
  terminalLabel?: string
  purposeOfTransaction?: string
  additionalConsumerDataRequest?: string
  merchantTaxId?: string
  merchantChannel?: string
  /** Every sub-ID, raw, including payment system specific templates (50 to 99). */
  fields: Record<string, string>
}

/** Merchant Information - Language Template (ID 64). */
export interface LanguageTemplate {
  /** ISO 639 two-letter code, e.g. `"ID"` or `"ZH"`. */
  preference: string
  merchantName: string
  merchantCity?: string
  fields: Record<string, string>
}

/** An Unreserved Template (IDs 80 to 99). */
export interface UnreservedTemplate {
  id: string
  gui?: string
  fields: Record<string, string>
}

/** A decoded QRIS / EMVCo merchant-presented payload. */
export interface Qris {
  /** ID 00, always `"01"` in a valid payload. */
  payloadFormatIndicator: string
  /** ID 01: `"static"` for 11, `"dynamic"` for 12, `undefined` when absent or unknown. */
  initiationMethod?: InitiationMethod
  /** Raw value of ID 01. */
  pointOfInitiationMethod?: string
  /** All Merchant Account Information data objects (IDs 02 to 51), in payload order. */
  merchantAccounts: MerchantAccount[]
  /** The national QRIS template, when present. */
  qris?: QrisInfo
  /**
   * The first Merchant Account Information template that is not the national
   * QRIS template. In QRIS this is the acquirer (PJSP) that issued the code.
   */
  acquirer?: MerchantAccount
  /** ID 52, ISO 18245. */
  merchantCategoryCode: string
  /** ID 53, ISO 4217 numeric, `"360"` for rupiah. */
  currency: string
  /** ID 54, as written in the payload, e.g. `"15000"`. */
  amount?: string
  /** IDs 55 to 57. */
  tip?: Tip
  /** ID 58, ISO 3166-1 alpha-2. */
  countryCode: string
  /** ID 59. */
  merchantName: string
  /** ID 60. */
  merchantCity: string
  /** ID 61. */
  postalCode?: string
  /** ID 62. */
  additionalData?: AdditionalData
  /** ID 64. */
  language?: LanguageTemplate
  /** IDs 80 to 99. */
  unreserved: UnreservedTemplate[]
  /** ID 63, as written. */
  crc: string
  /** True when the CRC matches. */
  crcValid: boolean
  /** Root data objects in payload order. */
  dataObjects: DataObject[]
}
