# qris-parser

[![CI](https://github.com/FSA-G/qris-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/FSA-G/qris-parser/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@fsa-g/qris-parser.svg)](https://www.npmjs.com/package/@fsa-g/qris-parser)
[![license](https://img.shields.io/npm/l/@fsa-g/qris-parser.svg)](LICENSE)

Parse, validate and build **QRIS** payloads, the Indonesian standard QR for payments, and any other **EMVCo merchant-presented QR code**. Turn a static QRIS into a dynamic one with an amount and a service fee in one call. Zero dependencies, works in Node.js and the browser, ships ESM, CommonJS and TypeScript types.

**English** · [Bahasa Indonesia](README.id.md)

> **Status: 0.x.** The rules come from the EMVCo MPM specification v1.1. QRIS-specific checks (NMID, merchant criteria) are reported as warnings, because the full QRIS technical standard from ASPI is not public. See [What is checked](#what-is-checked).

## Features

- **Parse** every root data object and template: merchant accounts, the national QRIS template (NMID, criteria), acquirer GUI, PAN and NNS, amount, tip or fee, additional data, language template, unreserved templates.
- **Validate** against EMVCo MPM v1.1: TLV structure, CRC16-CCITT, mandatory objects, positions, formats, lengths, tip and fee consistency. Each problem has a stable code, a path like `62.01`, and messages in English and Indonesian.
- **Convert** static to dynamic (`toDynamic`) and back (`toStatic`). Only the IDs that must change are touched; everything else stays byte for byte in its original order.
- **Build** a payload from plain fields, with the CRC computed and the result validated.
- **CLI**: `npx @fsa-g/qris-parser validate <payload>`.

## Install

```bash
npm install @fsa-g/qris-parser
```

Node.js 18 or newer, or any modern browser. The library has no runtime dependencies and uses no Node-only APIs.

## Quick start

### Read a QRIS

```ts
import { parse } from '@fsa-g/qris-parser'

const q = parse(payload) // the text inside the QR code

q.merchantName // 'WARUNG CONTOH'
q.merchantCity // 'JAKARTA SELATAN'
q.initiationMethod // 'static' | 'dynamic'
q.qris // { id: '51', gui: 'ID.CO.QRIS.WWW', nmid: 'ID1020012345678', criteria: 'UMI' }
q.acquirer // { id: '26', gui: 'ID.CO.CONTOH.WWW', pan: '9360099900000000019', nns: '93600999', merchantId: '000000000000019', criteria: 'UMI', ... }
q.amount // '25000' (dynamic only)
q.tip // { type: 'fixed', value: '1000' } | { type: 'percentage', value: '2.5' } | { type: 'prompt' }
q.additionalData // { billNumber: 'INV-001', terminalLabel: 'T01', fields: { ... } }
```

`parse` throws a `QrisError` when the payload cannot be read: broken structure, duplicate or misplaced IDs, a missing mandatory object, or a wrong CRC. Pass `{ checkCrc: false }` to read a payload whose CRC is wrong. Use `safeParse` to get `{ ok, value | error }` instead of an exception.

### Validate

```ts
import { validate } from '@fsa-g/qris-parser'

const r = validate(payload)
r.valid // false
r.errors // [{ code: 'TOO_LONG', path: '59', message: 'At most 25 characters allowed, got 26', pesan: 'Paling banyak 25 karakter, bukan 26', severity: 'error' }]
r.warnings // QRIS conventions, e.g. a missing NMID
```

Pass `{ profile: 'emvco' }` to check only the EMVCo rules, for example for QR codes from other countries.

### Static to dynamic

```ts
import { toDynamic } from '@fsa-g/qris-parser'

const dynamic = toDynamic(staticPayload, {
  amount: 25000, // ID 54
  tip: { fixed: 1000 }, // 55 = 02, 56 = 1000. Or { percentage: 2.5 } or 'prompt'
  additionalData: { billNumber: 'INV-001' }, // ID 62.01
})
```

This sets ID 01 to `12`, writes the amount, updates IDs 55 to 57 and 62, and recomputes the CRC. Merchant accounts, NMID, name and city are kept exactly. Leave `tip` out to keep the source's fee, or pass `null` to remove it. `toStatic(payload)` does the reverse.

Amounts are written as given: `25000` becomes `"25000"`, `23.7` becomes `"23.70"`, and the string `"25000.00"` stays as is. Commas, spaces, signs and zero are rejected.

### Build

```ts
import { build } from '@fsa-g/qris-parser'

const payload = build({
  qris: { nmid: 'ID1020012345678', criteria: 'UMI' }, // ID 51
  merchantAccounts: [
    { gui: 'ID.CO.CONTOH.WWW', pan: '9360099900000000019', merchantId: '000000000000019', criteria: 'UMI' }, // ID 26
  ],
  merchantCategoryCode: '5812',
  merchantName: 'WARUNG CONTOH',
  merchantCity: 'JAKARTA SELATAN',
  postalCode: '12345',
  amount: 25000, // optional, makes it dynamic
})
```

Currency defaults to `360` (rupiah) and country to `ID`. Every value is checked, and all problems are thrown together in one `QrisError`.

### Command line

```bash
npx @fsa-g/qris-parser parse    "<payload>"                  # JSON
npx @fsa-g/qris-parser validate "<payload>" [--profile emvco] [--json]
npx @fsa-g/qris-parser dynamic  "<payload>" --amount 25000 [--fee 1000 | --fee-percent 2.5 | --tip] [--bill INV-001]
npx @fsa-g/qris-parser static   "<payload>" [--remove-tip]
npx @fsa-g/qris-parser crc      "<data>"
```

The payload can also come from standard input. Messages are in Indonesian by default; add `--lang en` for English. `validate` exits with code 1 when the payload is invalid.

```
$ npx @fsa-g/qris-parser validate "<payload>" --lang en
ERROR   [59] TOO_LONG: At most 25 characters allowed, got 26
Invalid
```

## API

| Function                                                           | Does                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `parse(payload, { checkCrc? })`                                    | Decode, throw `QrisError` if unreadable                              |
| `safeParse(payload, options?)`                                     | Same, returns `{ ok: true, value }` or `{ ok: false, error }`        |
| `validate(payload, { profile? })`                                  | `{ valid, errors, warnings, qris? }`, never throws                   |
| `isValid(payload, options?)`                                       | `validate(...).valid`                                                |
| `toDynamic(payload, { amount, tip?, additionalData?, checkCrc? })` | Static to dynamic, or change the amount                              |
| `toStatic(payload, { removeTip?, checkCrc? })`                     | Dynamic to static                                                    |
| `build(input)`                                                     | Make a payload with CRC                                              |
| `crc16(text)`                                                      | CRC16-CCITT (poly `1021`, init `FFFF`) as 4 uppercase hex characters |
| `withCrc(body)` / `verifyCrc(payload)`                             | Append or check the `6304XXXX` object                                |
| `decodeTlv(text)` / `encodeTlv(id, value)`                         | Low-level ID-Length-Value helpers                                    |
| `formatAmount(value)` / `formatPercentage(value)`                  | Format values for IDs 54, 56 and 57                                  |
| `describeMerchantChannel('400')`                                   | Explain an ID 62.11 value                                            |

Constants: `QRIS_GUI`, `IDR`, `PROMPT` (`"***"`), `MERCHANT_CRITERIA`, `MERCHANT_CHANNEL`, `ADDITIONAL_DATA_IDS`.

### Issue codes

`EMPTY_PAYLOAD`, `MALFORMED_TLV`, `DUPLICATE_ID`, `WRONG_POSITION`, `MISSING`, `INVALID_FORMAT`, `INVALID_VALUE`, `TOO_LONG`, `CRC_MISMATCH`, `RFU_ID`, `INCONSISTENT`, `PAYLOAD_TOO_LONG`, `NOT_QRIS`, `UNUSUAL_VALUE`, `INVALID_INPUT`. Codes are stable; wording may change.

## What is checked

**Errors** follow the EMVCo MPM v1.1 rules:

| Rule                                                                                                                               | Section           |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| ID 00 first and equal to `01`; ID 63 last, 4 hex characters, CRC matches                                                           | 4.6, 4.7.1, 4.7.3 |
| IDs unique under the root and within each template; lengths `01` to `99` counted in characters                                     | 4.3, 4.4          |
| IDs 52, 53, 58, 59, 60 present; at least one merchant account in 02 to 51                                                          | 4.2, 4.7.9        |
| ID 01 is `11` or `12`                                                                                                              | 4.7.2             |
| Amount (54) and fixed fee (56): digits with one optional `.`, not zero, up to 13 characters                                        | 4.7.4, 4.7.7      |
| 55 is `01`, `02` or `03`; 56 only with `02`; 57 only with `03`, from `00.01` to `99.99`, without `%`                               | 4.7.6 to 4.7.8    |
| Lengths: name 25, city 15, postal code 10; ans fields use printable ASCII only                                                     | Table 3.6, 4.5    |
| Templates 26 to 51 and 80 to 99 have a GUI (ID 00) of at most 32 characters                                                        | 4.7.11, 4.11      |
| ID 62: sub-IDs 01 to 08 up to 25 characters, 09 combines `A`, `M`, `E`, 10 up to 20, 11 uses the channel tables, 12 to 49 not used | 4.8               |
| ID 64 has 00 (two letters) and 01; 02 up to 15 characters                                                                          | 4.9               |
| IDs 65 to 79 are reserved and must not be present                                                                                  | 4.10              |

**Warnings** (profile `qris`, the default) are QRIS conventions:

- A template with GUI `ID.CO.QRIS.WWW` exists, with an NMID (sub-ID 02) shaped `ID` + 13 digits and a criteria (sub-ID 03) of `UMI`, `UKE`, `UME`, `UBE` or `URE`.
- Country is `ID` and currency `360`.
- A dynamic code (01 = 12) has an amount; a static code (01 = 11) does not.
- The payload is not over 512 bytes (EMVCo 4.1 recommendation).

What the library does **not** do: check that an NMID, PAN or MCC is really registered, or check the merchant category against ISO 18245.

## Security notes

- **The CRC is not a signature.** Anyone can change a QRIS, for example swap the merchant account, and recompute the CRC. A valid CRC only proves the text was not damaged by accident. Never trust the merchant name inside a payload on its own; before paying, compare it with the name the payment app shows after it looks the merchant up.
- `toDynamic` keeps the merchant accounts exactly as they are, so the money goes to the same merchant as the static code. Check the source payload before you convert it.
- Payloads contain merchant names, NMIDs and account numbers. Avoid putting real merchants' payloads in logs, tests or bug reports.

## Sources

- EMVCo, _EMV® QR Code Specification for Payment Systems: Merchant-Presented Mode_, version 1.1. Available from [emvco.com](https://www.emvco.com/). The test suite uses the example from its Annex B.7.
- Bank Indonesia, [QRIS](https://www.bi.go.id/id/fungsi-utama/sistem-pembayaran/ritel/kanal-layanan/qris/default.aspx), and [PADG No. 21/18/PADG/2019](https://www.bi.go.id/en/publikasi/peraturan/Documents/PADG_211819.pdf) on implementing the QRIS standard.

The QRIS technical standard itself is published by ASPI to its members only. The national template layout (GUI `ID.CO.QRIS.WWW`, NMID in 02, criteria in 03) is what QRIS codes in the field use; corrections backed by a source are welcome.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
