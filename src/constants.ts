/** Globally Unique Identifier of the national QRIS merchant account template. */
export const QRIS_GUI = 'ID.CO.QRIS.WWW'

/** ISO 4217 numeric code for Indonesian rupiah. */
export const IDR = '360'

/** Value for Additional Data IDs 01 to 08 that tells the app to ask the payer. */
export const PROMPT = '***'

/** Names of the root data objects, from EMVCo MPM v1.1 Table 3.6. */
export const ROOT_NAMES: Readonly<Record<string, string>> = {
  '00': 'Payload Format Indicator',
  '01': 'Point of Initiation Method',
  '52': 'Merchant Category Code',
  '53': 'Transaction Currency',
  '54': 'Transaction Amount',
  '55': 'Tip or Convenience Indicator',
  '56': 'Value of Convenience Fee Fixed',
  '57': 'Value of Convenience Fee Percentage',
  '58': 'Country Code',
  '59': 'Merchant Name',
  '60': 'Merchant City',
  '61': 'Postal Code',
  '62': 'Additional Data Field Template',
  '63': 'CRC',
  '64': 'Merchant Information - Language Template',
}

/** Human-readable name of a root data object ID. */
export function rootName(id: string): string {
  const known = ROOT_NAMES[id]
  if (known) return known
  const n = Number(id)
  if (n >= 2 && n <= 25) return 'Merchant Account Information (primitive)'
  if (n >= 26 && n <= 51) return 'Merchant Account Information (template)'
  if (n >= 65 && n <= 79) return 'RFU for EMVCo'
  if (n >= 80 && n <= 99) return 'Unreserved Template'
  return 'Unknown'
}

/**
 * Additional Data Field Template (ID 62) sub-IDs, from EMVCo MPM v1.1
 * Table 3.7.
 */
export const ADDITIONAL_DATA_IDS = {
  billNumber: '01',
  mobileNumber: '02',
  storeLabel: '03',
  loyaltyNumber: '04',
  referenceLabel: '05',
  customerLabel: '06',
  terminalLabel: '07',
  purposeOfTransaction: '08',
  additionalConsumerDataRequest: '09',
  merchantTaxId: '10',
  merchantChannel: '11',
} as const

export type AdditionalDataKey = keyof typeof ADDITIONAL_DATA_IDS

/**
 * Merchant criteria codes seen in sub-ID 03 of QRIS merchant account
 * templates. Bank Indonesia uses these business-size categories (UMKM) for
 * QRIS; the codes are not part of EMVCo.
 */
export const MERCHANT_CRITERIA: Readonly<Record<string, { id: string; en: string }>> = {
  UMI: { id: 'Usaha Mikro', en: 'Micro enterprise' },
  UKE: { id: 'Usaha Kecil', en: 'Small enterprise' },
  UME: { id: 'Usaha Menengah', en: 'Medium enterprise' },
  UBE: { id: 'Usaha Besar', en: 'Large enterprise' },
  URE: { id: 'Reguler', en: 'Regular' },
}

/** EMVCo MPM v1.1 Tables 4.5 to 4.7: the three characters of Merchant Channel (62.11). */
export const MERCHANT_CHANNEL = {
  media: {
    '0': 'Print - Merchant sticker',
    '1': 'Print - Bill/Invoice',
    '2': 'Print - Magazine/Poster',
    '3': 'Print - Other',
    '4': 'Screen/Electronic - Merchant POS/POI',
    '5': 'Screen/Electronic - Website',
    '6': 'Screen/Electronic - App',
    '7': 'Screen/Electronic - Other',
  } as Readonly<Record<string, string>>,
  location: {
    '0': 'At Merchant premises/registered address',
    '1': 'Not at Merchant premises/registered address',
    '2': 'Remote Commerce',
    '3': 'Other',
  } as Readonly<Record<string, string>>,
  presence: {
    '0': 'Attended POI',
    '1': 'Unattended',
    '2': 'Semi-attended (self-checkout)',
    '3': 'Other',
  } as Readonly<Record<string, string>>,
}

export interface MerchantChannelInfo {
  media: string
  location: string
  presence: string
}

/**
 * Explains a three-character Merchant Channel value such as `"400"`.
 * Returns `undefined` when any character is not defined by EMVCo.
 */
export function describeMerchantChannel(code: string): MerchantChannelInfo | undefined {
  if (code.length !== 3) return undefined
  const media = MERCHANT_CHANNEL.media[code[0] as string]
  const location = MERCHANT_CHANNEL.location[code[1] as string]
  const presence = MERCHANT_CHANNEL.presence[code[2] as string]
  if (!media || !location || !presence) return undefined
  return { media, location, presence }
}
