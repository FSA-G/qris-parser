import { byteLength, charLength, isAns, isNumeric, isPrecomposed } from './charset'
import { ADDITIONAL_DATA_IDS, MERCHANT_CHANNEL, MERCHANT_CRITERIA, QRIS_GUI } from './constants'
import { crc16 } from './crc'
import { type Issue, makeIssue, type QrisError } from './errors'
import { type DataObject, decodeTlv } from './tlv'
import type {
  AdditionalData,
  LanguageTemplate,
  MerchantAccount,
  Qris,
  QrisInfo,
  Tip,
  UnreservedTemplate,
} from './types'

export type Profile = 'qris' | 'emvco'

export interface Inspection {
  issues: Issue[]
  /** Present when the payload could be decoded and has every mandatory root data object. */
  qris?: Qris
}

type Format = 'N' | 'ans' | 'S'

const isMerchantAccountId = (n: number) => n >= 2 && n <= 51

/** Amount-like values (54, 56): digits with at most one '.' and not zero. */
function amountProblem(value: string): { en: string; id: string } | undefined {
  if (!/^[0-9]+(\.[0-9]*)?$/.test(value)) {
    return {
      en: `"${value}" must be digits with at most one "." as decimal mark (no commas, spaces or signs)`,
      id: `"${value}" harus berupa angka dengan paling banyak satu "." sebagai pemisah desimal (tanpa koma, spasi, atau tanda)`,
    }
  }
  if (Number(value) === 0) {
    return { en: 'must not be zero', id: 'tidak boleh nol' }
  }
  return undefined
}

class Checker {
  readonly issues: Issue[] = []

  error(code: Issue['code'], path: string, en: string, id: string): void {
    this.issues.push(makeIssue(code, path, en, id, 'error'))
  }

  warn(code: Issue['code'], path: string, en: string, id: string): void {
    this.issues.push(makeIssue(code, path, en, id, 'warning'))
  }

  /** Checks format and length of a primitive value. */
  field(path: string, value: string, format: Format, max: number, exact = false): void {
    const n = charLength(value)
    if (exact && n !== max) {
      this.error(
        'INVALID_FORMAT',
        path,
        `Must be exactly ${max} characters, got ${n}`,
        `Harus tepat ${max} karakter, bukan ${n}`,
      )
    } else if (n > max) {
      this.error(
        'TOO_LONG',
        path,
        `At most ${max} characters allowed, got ${n}`,
        `Paling banyak ${max} karakter, bukan ${n}`,
      )
    }
    if (format === 'N' && !isNumeric(value)) {
      this.error(
        'INVALID_FORMAT',
        path,
        `Must contain digits only, got "${value}"`,
        `Harus berisi angka saja, bukan "${value}"`,
      )
    } else if (format === 'ans' && !isAns(value)) {
      this.error(
        'INVALID_FORMAT',
        path,
        'Contains characters outside the EMV common character set (printable ASCII)',
        'Mengandung karakter di luar himpunan karakter umum EMV (ASCII yang dapat dicetak)',
      )
    } else if (format === 'S' && !isPrecomposed(value)) {
      this.error(
        'INVALID_FORMAT',
        path,
        'Contains Unicode characters that are not precomposed (not NFC)',
        'Mengandung karakter Unicode yang belum digabung (bukan NFC)',
      )
    }
  }

  /** Decodes a template value, reporting malformed data and duplicate sub-IDs. */
  template(path: string, value: string): DataObject[] | undefined {
    let objects: DataObject[]
    try {
      objects = decodeTlv(value, path)
    } catch (e) {
      // decodeTlv only throws QrisError.
      this.issues.push(...(e as QrisError).issues)
      return undefined
    }
    const seen = new Set<string>()
    for (const o of objects) {
      if (seen.has(o.id)) {
        this.error(
          'DUPLICATE_ID',
          `${path}.${o.id}`,
          `ID ${o.id} appears more than once in template ${path}`,
          `ID ${o.id} muncul lebih dari sekali di templat ${path}`,
        )
      }
      seen.add(o.id)
    }
    return objects
  }

  /** Checks the mandatory Globally Unique Identifier (sub-ID 00) of a template. */
  gui(path: string, fields: Record<string, string>): void {
    const gui = fields['00']
    if (gui === undefined) {
      this.error(
        'MISSING',
        `${path}.00`,
        `Template ${path} must start its context with a Globally Unique Identifier (ID 00)`,
        `Templat ${path} wajib memiliki Globally Unique Identifier (ID 00)`,
      )
    } else {
      this.field(`${path}.00`, gui, 'ans', 32)
    }
  }
}

function toRecord(objects: DataObject[] | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const o of objects ?? []) if (!(o.id in out)) out[o.id] = o.value
  return out
}

function checkAdditionalData(c: Checker, objects: DataObject[]): void {
  // A non-empty template value always decodes to at least one object.
  for (const { id, value } of objects) {
    const path = `62.${id}`
    const n = Number(id)
    if (n >= 1 && n <= 8) {
      c.field(path, value, 'ans', 25)
    } else if (n === 9) {
      c.field(path, value, 'ans', 3)
      if (!/^[AME]{1,3}$/.test(value) || new Set(value).size !== value.length) {
        c.error(
          'INVALID_VALUE',
          path,
          `Additional Consumer Data Request must combine "A", "M" and "E", each at most once; got "${value}"`,
          `Additional Consumer Data Request harus gabungan "A", "M", dan "E", masing-masing paling banyak sekali; bukan "${value}"`,
        )
      }
    } else if (n === 10) {
      c.field(path, value, 'ans', 20)
    } else if (n === 11) {
      c.field(path, value, 'ans', 3, true)
      if (
        value.length === 3 &&
        !(
          MERCHANT_CHANNEL.media[value[0] as string] &&
          MERCHANT_CHANNEL.location[value[1] as string] &&
          MERCHANT_CHANNEL.presence[value[2] as string]
        )
      ) {
        c.error(
          'INVALID_VALUE',
          path,
          `Merchant Channel "${value}" uses values not defined in EMVCo Tables 4.5 to 4.7`,
          `Merchant Channel "${value}" memakai nilai yang tidak ada di Tabel 4.5 sampai 4.7 EMVCo`,
        )
      }
    } else if (n >= 12 && n <= 49) {
      c.error(
        'RFU_ID',
        path,
        `ID ${id} is reserved for future use and must not be present`,
        `ID ${id} dicadangkan dan tidak boleh dipakai`,
      )
    } else if (n >= 50) {
      const sub = c.template(path, value)
      if (sub) c.gui(path, toRecord(sub))
    } else {
      // n === 0
      c.error('RFU_ID', path, 'ID 00 is not defined in this template', 'ID 00 tidak didefinisikan di templat ini')
    }
  }
}

function checkLanguage(c: Checker, objects: DataObject[]): void {
  const f = toRecord(objects)
  if (f['00'] === undefined) {
    c.error('MISSING', '64.00', 'Language Preference (ID 00) is mandatory', 'Language Preference (ID 00) wajib ada')
  } else if (!/^[A-Za-z]{2}$/.test(f['00'])) {
    c.error(
      'INVALID_VALUE',
      '64.00',
      'Language Preference must be two letters (ISO 639)',
      'Language Preference harus dua huruf (ISO 639)',
    )
  }
  if (f['01'] === undefined) {
    c.error(
      'MISSING',
      '64.01',
      'Merchant Name - Alternate Language (ID 01) is mandatory',
      'Merchant Name - Alternate Language (ID 01) wajib ada',
    )
  } else {
    c.field('64.01', f['01'], 'S', 25)
  }
  if (f['02'] !== undefined) c.field('64.02', f['02'], 'S', 15)
  for (const o of objects) {
    if (Number(o.id) >= 3) {
      c.error(
        'RFU_ID',
        `64.${o.id}`,
        `ID ${o.id} is reserved for future use`,
        `ID ${o.id} dicadangkan untuk masa depan`,
      )
    }
  }
}

function checkQrisProfile(c: Checker, raw: Record<string, string>, accounts: MerchantAccount[]): void {
  const national = accounts.find((a) => a.gui?.toUpperCase() === QRIS_GUI)
  if (!national) {
    c.warn(
      'NOT_QRIS',
      '',
      `No merchant account template with GUI ${QRIS_GUI}; this looks like a non-QRIS EMV code`,
      `Tidak ada templat akun merchant dengan GUI ${QRIS_GUI}; sepertinya ini bukan QRIS`,
    )
  } else {
    const p = national.id
    const nmid = national.fields['02']
    if (nmid === undefined) {
      c.warn('MISSING', `${p}.02`, 'National Merchant ID (NMID) is missing', 'NMID (National Merchant ID) tidak ada')
    } else if (!/^ID[0-9]{13}$/.test(nmid)) {
      c.warn(
        'UNUSUAL_VALUE',
        `${p}.02`,
        `NMID "${nmid}" does not have the usual shape "ID" + 13 digits`,
        `NMID "${nmid}" tidak berbentuk lazim "ID" + 13 digit`,
      )
    }
    const crit = national.fields['03']
    if (crit === undefined) {
      c.warn('MISSING', `${p}.03`, 'Merchant criteria is missing', 'Kriteria merchant tidak ada')
    } else if (!(crit in MERCHANT_CRITERIA)) {
      c.warn(
        'UNUSUAL_VALUE',
        `${p}.03`,
        `Unknown merchant criteria "${crit}" (expected UMI, UKE, UME, UBE or URE)`,
        `Kriteria merchant "${crit}" tidak dikenal (biasanya UMI, UKE, UME, UBE, atau URE)`,
      )
    }
  }
  if (raw['58'] !== undefined && raw['58'] !== 'ID') {
    c.warn(
      'UNUSUAL_VALUE',
      '58',
      `Country code is "${raw['58']}", QRIS merchants use "ID"`,
      `Kode negara "${raw['58']}", merchant QRIS memakai "ID"`,
    )
  }
  if (raw['53'] !== undefined && raw['53'] !== '360') {
    c.warn(
      'UNUSUAL_VALUE',
      '53',
      `Currency is "${raw['53']}", QRIS uses "360" (IDR)`,
      `Mata uang "${raw['53']}", QRIS memakai "360" (rupiah)`,
    )
  }
  if (raw['01'] === undefined) {
    c.warn('MISSING', '01', 'Point of Initiation Method is missing', 'Point of Initiation Method tidak ada')
  } else if (raw['01'] === '12' && raw['54'] === undefined) {
    c.warn('INCONSISTENT', '54', 'Dynamic QRIS without a transaction amount', 'QRIS dinamis tanpa nominal transaksi')
  } else if (raw['01'] === '11' && raw['54'] !== undefined) {
    c.warn(
      'INCONSISTENT',
      '54',
      'Static QRIS with a fixed transaction amount',
      'QRIS statis dengan nominal transaksi tetap',
    )
  }
}

function buildAccount(id: string, value: string, fields: Record<string, string> | undefined): MerchantAccount {
  if (!fields) return { id, primitive: Number(id) <= 25, value, fields: {} }
  const acc: MerchantAccount = { id, primitive: false, fields }
  if (fields['00'] !== undefined) acc.gui = fields['00']
  if (fields['01'] !== undefined) {
    acc.pan = fields['01']
    if (/^[0-9]{8,}$/.test(fields['01'])) acc.nns = fields['01'].slice(0, 8)
  }
  if (fields['02'] !== undefined) acc.merchantId = fields['02']
  if (fields['03'] !== undefined) acc.criteria = fields['03']
  return acc
}

function buildAdditional(fields: Record<string, string>): AdditionalData {
  const out: AdditionalData = { fields }
  for (const [key, id] of Object.entries(ADDITIONAL_DATA_IDS) as [keyof typeof ADDITIONAL_DATA_IDS, string][]) {
    const v = fields[id]
    if (v !== undefined) out[key] = v
  }
  return out
}

/**
 * Decodes a payload and lists every problem found, without throwing for bad
 * input. `parse` and `validate` are built on top of this.
 */
export function inspect(payload: string, profile: Profile = 'qris'): Inspection {
  const c = new Checker()
  if (typeof payload !== 'string') {
    c.error('INVALID_INPUT', '', 'Payload must be a string', 'Payload harus berupa string')
    return { issues: c.issues }
  }
  const p = payload.trim()
  if (p === '') {
    c.error('EMPTY_PAYLOAD', '', 'Payload is empty', 'Payload kosong')
    return { issues: c.issues }
  }

  let root: DataObject[]
  try {
    root = decodeTlv(p)
  } catch (e) {
    // decodeTlv only throws QrisError.
    return { issues: (e as QrisError).issues }
  }

  // Root structure ---------------------------------------------------------
  const raw: Record<string, string> = {}
  for (const o of root) {
    if (o.id in raw) {
      c.error('DUPLICATE_ID', o.id, `ID ${o.id} appears more than once`, `ID ${o.id} muncul lebih dari sekali`)
    } else {
      raw[o.id] = o.value
    }
  }

  if (raw['00'] === undefined) {
    c.error(
      'MISSING',
      '00',
      'Payload Format Indicator (ID 00) is missing',
      'Payload Format Indicator (ID 00) tidak ada',
    )
  } else if (root[0]?.id !== '00') {
    c.error(
      'WRONG_POSITION',
      '00',
      'Payload Format Indicator (ID 00) must be the first data object',
      'Payload Format Indicator (ID 00) harus menjadi objek data pertama',
    )
  }

  let crcValid = false
  const last = root[root.length - 1] as DataObject
  if (raw['63'] === undefined) {
    c.error('MISSING', '63', 'CRC (ID 63) is missing', 'CRC (ID 63) tidak ada')
  } else if (last.id !== '63') {
    c.error(
      'WRONG_POSITION',
      '63',
      'CRC (ID 63) must be the last data object',
      'CRC (ID 63) harus menjadi objek data terakhir',
    )
  } else if (!/^[0-9A-Fa-f]{4}$/.test(last.value)) {
    c.error(
      'INVALID_FORMAT',
      '63',
      `CRC must be 4 hexadecimal characters, got "${last.value}"`,
      `CRC harus 4 karakter heksadesimal, bukan "${last.value}"`,
    )
  } else {
    const expected = crc16(p.slice(0, p.length - last.value.length))
    crcValid = expected === last.value.toUpperCase()
    if (!crcValid) {
      c.error(
        'CRC_MISMATCH',
        '63',
        `CRC is ${last.value} but the payload computes to ${expected}`,
        `CRC tertulis ${last.value}, padahal hasil hitungnya ${expected}`,
      )
    } else if (last.value !== last.value.toUpperCase()) {
      c.warn('INVALID_FORMAT', '63', 'CRC hex letters should be uppercase', 'Huruf heksadesimal CRC seharusnya kapital')
    }
  }

  for (const id of ['52', '53', '58', '59', '60']) {
    if (raw[id] === undefined) {
      c.error('MISSING', id, `Mandatory data object ${id} is missing`, `Objek data wajib ${id} tidak ada`)
    }
  }
  if (!root.some((o) => isMerchantAccountId(Number(o.id)))) {
    c.error(
      'MISSING',
      '',
      'At least one Merchant Account Information data object (IDs 02 to 51) is required',
      'Minimal harus ada satu Merchant Account Information (ID 02 sampai 51)',
    )
  }

  // Root values ------------------------------------------------------------
  const accounts: MerchantAccount[] = []
  const unreserved: UnreservedTemplate[] = []
  let additional: AdditionalData | undefined
  let language: LanguageTemplate | undefined
  const seen = new Set<string>()

  for (const { id, value } of root) {
    if (seen.has(id)) continue
    seen.add(id)
    const n = Number(id)
    switch (id) {
      case '00':
        c.field(id, value, 'N', 2, true)
        if (value !== '01')
          c.error(
            'INVALID_VALUE',
            id,
            `Payload Format Indicator must be "01", got "${value}"`,
            `Payload Format Indicator harus "01", bukan "${value}"`,
          )
        break
      case '01':
        if (value !== '11' && value !== '12') {
          c.error(
            'INVALID_VALUE',
            id,
            `Point of Initiation Method must be "11" (static) or "12" (dynamic), got "${value}"`,
            `Point of Initiation Method harus "11" (statis) atau "12" (dinamis), bukan "${value}"`,
          )
        }
        break
      case '52':
        c.field(id, value, 'N', 4, true)
        break
      case '53':
        c.field(id, value, 'N', 3, true)
        break
      case '54':
      case '56': {
        c.field(id, value, 'ans', 13)
        const problem = amountProblem(value)
        if (problem)
          c.error(
            'INVALID_VALUE',
            id,
            `${id === '54' ? 'Transaction Amount' : 'Convenience fee'} ${problem.en}`,
            `${id === '54' ? 'Nominal transaksi' : 'Biaya layanan'} ${problem.id}`,
          )
        break
      }
      case '55':
        if (!['01', '02', '03'].includes(value)) {
          c.error(
            'INVALID_VALUE',
            id,
            `Tip or Convenience Indicator must be "01", "02" or "03", got "${value}"`,
            `Tip or Convenience Indicator harus "01", "02", atau "03", bukan "${value}"`,
          )
        }
        break
      case '57': {
        c.field(id, value, 'ans', 5)
        const num = Number(value)
        if (!/^[0-9]+(\.[0-9]*)?$/.test(value) || !(num >= 0.01 && num <= 99.99)) {
          c.error(
            'INVALID_VALUE',
            id,
            `Convenience fee percentage must be a number from 00.01 to 99.99 without "%", got "${value}"`,
            `Persentase biaya layanan harus angka 00.01 sampai 99.99 tanpa "%", bukan "${value}"`,
          )
        }
        break
      }
      case '58':
        c.field(id, value, 'ans', 2, true)
        if (!/^[A-Z]{2}$/.test(value))
          c.error(
            'INVALID_VALUE',
            id,
            `Country Code must be two uppercase letters (ISO 3166-1 alpha-2), got "${value}"`,
            `Kode negara harus dua huruf kapital (ISO 3166-1 alpha-2), bukan "${value}"`,
          )
        break
      case '59':
        c.field(id, value, 'ans', 25)
        break
      case '60':
        c.field(id, value, 'ans', 15)
        break
      case '61':
        c.field(id, value, 'ans', 10)
        break
      case '62': {
        const sub = c.template(id, value)
        if (sub) {
          checkAdditionalData(c, sub)
          additional = buildAdditional(toRecord(sub))
        }
        break
      }
      case '63':
        break
      case '64': {
        const sub = c.template(id, value)
        if (sub) {
          checkLanguage(c, sub)
          const f = toRecord(sub)
          language = { preference: f['00'] ?? '', merchantName: f['01'] ?? '', fields: f }
          if (f['02'] !== undefined) language.merchantCity = f['02']
        }
        break
      }
      default:
        if (n >= 2 && n <= 25) {
          c.field(id, value, 'ans', 99)
          accounts.push(buildAccount(id, value, undefined))
        } else if (n >= 26 && n <= 51) {
          const sub = c.template(id, value)
          const fields = sub ? toRecord(sub) : undefined
          if (fields) {
            c.gui(id, fields)
            for (const o of sub as DataObject[]) if (o.id !== '00') c.field(`${id}.${o.id}`, o.value, 'S', 99)
          }
          accounts.push(buildAccount(id, value, fields ?? {}))
        } else if (n >= 65 && n <= 79) {
          c.error(
            'RFU_ID',
            id,
            `ID ${id} is reserved for future use by EMVCo and must not be present`,
            `ID ${id} dicadangkan EMVCo dan tidak boleh dipakai`,
          )
        } else if (n >= 80) {
          const sub = c.template(id, value)
          const fields = sub ? toRecord(sub) : {}
          if (sub) c.gui(id, fields)
          const t: UnreservedTemplate = { id, fields }
          if (fields['00'] !== undefined) t.gui = fields['00']
          unreserved.push(t)
        }
    }
  }

  // Tip and convenience fee consistency ------------------------------------
  const ind = raw['55']
  if (ind === '02' && raw['56'] === undefined) {
    c.error(
      'MISSING',
      '56',
      'Indicator 55 = 02 requires a fixed convenience fee in ID 56',
      'Indikator 55 = 02 mewajibkan biaya layanan tetap di ID 56',
    )
  }
  if (ind === '03' && raw['57'] === undefined) {
    c.error(
      'MISSING',
      '57',
      'Indicator 55 = 03 requires a percentage convenience fee in ID 57',
      'Indikator 55 = 03 mewajibkan persentase biaya layanan di ID 57',
    )
  }
  if (raw['56'] !== undefined && ind !== '02') {
    c.error(
      'INCONSISTENT',
      '56',
      'ID 56 may only be present when ID 55 is "02"',
      'ID 56 hanya boleh ada bila ID 55 bernilai "02"',
    )
  }
  if (raw['57'] !== undefined && ind !== '03') {
    c.error(
      'INCONSISTENT',
      '57',
      'ID 57 may only be present when ID 55 is "03"',
      'ID 57 hanya boleh ada bila ID 55 bernilai "03"',
    )
  }

  if (byteLength(p) > 512) {
    c.warn(
      'PAYLOAD_TOO_LONG',
      '',
      `Payload is ${byteLength(p)} bytes; EMVCo recommends at most 512`,
      `Payload berukuran ${byteLength(p)} bita; EMVCo menyarankan paling banyak 512`,
    )
  }

  if (profile === 'qris') checkQrisProfile(c, raw, accounts)

  // Model ------------------------------------------------------------------
  const hasMandatory = ['00', '52', '53', '58', '59', '60', '63'].every((id) => raw[id] !== undefined)
  if (!hasMandatory) return { issues: c.issues }

  const national = accounts.find((a) => a.gui?.toUpperCase() === QRIS_GUI)
  let qrisInfo: QrisInfo | undefined
  if (national) {
    qrisInfo = { id: national.id, gui: national.gui as string }
    if (national.fields['02'] !== undefined) qrisInfo.nmid = national.fields['02']
    if (national.fields['03'] !== undefined) qrisInfo.criteria = national.fields['03']
  }

  let tip: Tip | undefined
  if (ind === '01') tip = { type: 'prompt' }
  else if (ind === '02' && raw['56'] !== undefined) tip = { type: 'fixed', value: raw['56'] }
  else if (ind === '03' && raw['57'] !== undefined) tip = { type: 'percentage', value: raw['57'] }

  const pim = raw['01']
  const acquirer = accounts.find((a) => !a.primitive && a !== national)
  const qris: Qris = {
    payloadFormatIndicator: raw['00'] as string,
    ...(pim !== undefined ? { pointOfInitiationMethod: pim } : {}),
    ...(pim === '11' ? { initiationMethod: 'static' as const } : {}),
    ...(pim === '12' ? { initiationMethod: 'dynamic' as const } : {}),
    merchantAccounts: accounts,
    ...(qrisInfo ? { qris: qrisInfo } : {}),
    ...(acquirer ? { acquirer } : {}),
    merchantCategoryCode: raw['52'] as string,
    currency: raw['53'] as string,
    ...(raw['54'] !== undefined ? { amount: raw['54'] } : {}),
    ...(tip ? { tip } : {}),
    countryCode: raw['58'] as string,
    merchantName: raw['59'] as string,
    merchantCity: raw['60'] as string,
    ...(raw['61'] !== undefined ? { postalCode: raw['61'] } : {}),
    ...(additional ? { additionalData: additional } : {}),
    ...(language ? { language } : {}),
    unreserved,
    crc: raw['63'] as string,
    crcValid,
    dataObjects: root,
  }

  return { issues: c.issues, qris }
}
