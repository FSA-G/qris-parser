# qris-parser

[![CI](https://github.com/FSA-G/qris-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/FSA-G/qris-parser/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@fsa-g/qris-parser.svg)](https://www.npmjs.com/package/@fsa-g/qris-parser)
[![license](https://img.shields.io/npm/l/@fsa-g/qris-parser.svg)](LICENSE)

Baca, periksa, dan buat payload **QRIS**, juga kode QR pembayaran **EMVCo merchant-presented** lainnya. Ubah QRIS statis menjadi dinamis lengkap dengan nominal dan biaya layanan dalam satu panggilan. Tanpa dependensi, berjalan di Node.js dan peramban, tersedia dalam ESM, CommonJS, dan tipe TypeScript.

[English](README.md) · **Bahasa Indonesia**

> **Status: 0.x.** Aturannya diambil dari spesifikasi EMVCo MPM v1.1. Pemeriksaan khusus QRIS (NMID, kriteria merchant) dilaporkan sebagai peringatan, karena standar teknis QRIS dari ASPI tidak dibuka untuk umum. Lihat [Apa saja yang diperiksa](#apa-saja-yang-diperiksa).

## Fitur

- **Membaca** semua objek data dan templat: akun merchant, templat QRIS nasional (NMID, kriteria), GUI acquirer, PAN dan NNS, nominal, tip atau biaya layanan, data tambahan, templat bahasa, dan templat bebas.
- **Memeriksa** sesuai EMVCo MPM v1.1: struktur TLV, CRC16-CCITT, objek wajib, posisi, format, panjang, serta kecocokan tip dan biaya. Setiap masalah punya kode tetap, path seperti `62.01`, dan pesan dalam bahasa Inggris dan Indonesia.
- **Mengubah** statis ke dinamis (`toDynamic`) dan sebaliknya (`toStatic`). Hanya ID yang memang harus berubah yang disentuh; sisanya tetap sama persis dan urutannya tidak berubah.
- **Membuat** payload dari kolom biasa, lengkap dengan CRC, lalu hasilnya diperiksa.
- **Baris perintah**: `npx @fsa-g/qris-parser validate <payload>`.

## Pasang

```bash
npm install @fsa-g/qris-parser
```

Butuh Node.js 18 atau lebih baru, atau peramban modern. Tidak ada dependensi runtime dan tidak memakai API khusus Node.

## Mulai cepat

### Membaca QRIS

```ts
import { parse } from '@fsa-g/qris-parser'

const q = parse(payload) // teks di dalam kode QR

q.merchantName // 'WARUNG CONTOH'
q.merchantCity // 'JAKARTA SELATAN'
q.initiationMethod // 'static' | 'dynamic'
q.qris // { id: '51', gui: 'ID.CO.QRIS.WWW', nmid: 'ID1020012345678', criteria: 'UMI' }
q.acquirer // { id: '26', gui: 'ID.CO.CONTOH.WWW', pan: '9360099900000000019', nns: '93600999', merchantId: '000000000000019', criteria: 'UMI', ... }
q.amount // '25000' (hanya dinamis)
q.tip // { type: 'fixed', value: '1000' } | { type: 'percentage', value: '2.5' } | { type: 'prompt' }
q.additionalData // { billNumber: 'INV-001', terminalLabel: 'T01', fields: { ... } }
```

`parse` melempar `QrisError` bila payload tidak bisa dibaca: strukturnya rusak, ada ID ganda atau salah posisi, objek wajib hilang, atau CRC salah. Beri `{ checkCrc: false }` untuk tetap membaca payload yang CRC-nya salah. Pakai `safeParse` bila ingin hasil `{ ok, value | error }` tanpa exception.

### Memeriksa

```ts
import { validate } from '@fsa-g/qris-parser'

const r = validate(payload)
r.valid // false
r.errors // [{ code: 'TOO_LONG', path: '59', message: 'At most 25 characters allowed, got 26', pesan: 'Paling banyak 25 karakter, bukan 26', severity: 'error' }]
r.warnings // kebiasaan QRIS, misalnya NMID tidak ada
```

Beri `{ profile: 'emvco' }` untuk memeriksa aturan EMVCo saja, misalnya untuk kode QR dari negara lain.

### Statis ke dinamis

```ts
import { toDynamic } from '@fsa-g/qris-parser'

const dinamis = toDynamic(payloadStatis, {
  amount: 25000, // ID 54
  tip: { fixed: 1000 }, // 55 = 02, 56 = 1000. Atau { percentage: 2.5 } atau 'prompt'
  additionalData: { billNumber: 'INV-001' }, // ID 62.01
})
```

Fungsi ini mengubah ID 01 menjadi `12`, mengisi nominal, memperbarui ID 55 sampai 57 dan 62, lalu menghitung ulang CRC. Akun merchant, NMID, nama, dan kota tidak diubah sama sekali. Kosongkan `tip` untuk mempertahankan biaya dari payload asal, atau isi `null` untuk menghapusnya. `toStatic(payload)` melakukan kebalikannya.

Nominal ditulis apa adanya: `25000` menjadi `"25000"`, `23.7` menjadi `"23.70"`, dan string `"25000.00"` tetap seperti itu. Koma, spasi, tanda minus, dan nol ditolak.

### Membuat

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
  amount: 25000, // opsional, menjadikannya dinamis
})
```

Mata uang bawaan `360` (rupiah) dan negara `ID`. Semua nilai diperiksa, dan semua masalah dilempar sekaligus dalam satu `QrisError`.

### Baris perintah

```bash
npx @fsa-g/qris-parser parse    "<payload>"                  # JSON
npx @fsa-g/qris-parser validate "<payload>" [--profile emvco] [--json]
npx @fsa-g/qris-parser dynamic  "<payload>" --amount 25000 [--fee 1000 | --fee-percent 2.5 | --tip] [--bill INV-001]
npx @fsa-g/qris-parser static   "<payload>" [--remove-tip]
npx @fsa-g/qris-parser crc      "<data>"
```

Payload juga bisa dikirim lewat standar input. Pesan berbahasa Indonesia secara bawaan; tambahkan `--lang en` untuk bahasa Inggris. `validate` keluar dengan kode 1 bila payload tidak sah.

```
$ npx @fsa-g/qris-parser validate "<payload>"
ERROR   [63] CRC_MISMATCH: CRC tertulis 0000, padahal hasil hitungnya 0EC1
Tidak sah
```

## API

| Fungsi                                                             | Kegunaan                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `parse(payload, { checkCrc? })`                                    | Membaca, melempar `QrisError` bila tidak terbaca                               |
| `safeParse(payload, options?)`                                     | Sama, mengembalikan `{ ok: true, value }` atau `{ ok: false, error }`          |
| `validate(payload, { profile? })`                                  | `{ valid, errors, warnings, qris? }`, tidak pernah melempar                    |
| `isValid(payload, options?)`                                       | `validate(...).valid`                                                          |
| `toDynamic(payload, { amount, tip?, additionalData?, checkCrc? })` | Statis ke dinamis, atau mengganti nominal                                      |
| `toStatic(payload, { removeTip?, checkCrc? })`                     | Dinamis ke statis                                                              |
| `build(input)`                                                     | Membuat payload lengkap dengan CRC                                             |
| `crc16(teks)`                                                      | CRC16-CCITT (poli `1021`, awal `FFFF`) sebagai 4 karakter heksadesimal kapital |
| `withCrc(body)` / `verifyCrc(payload)`                             | Menambahkan atau memeriksa objek `6304XXXX`                                    |
| `decodeTlv(teks)` / `encodeTlv(id, nilai)`                         | Pembantu ID-Length-Value tingkat rendah                                        |
| `formatAmount(nilai)` / `formatPercentage(nilai)`                  | Memformat nilai untuk ID 54, 56, dan 57                                        |
| `describeMerchantChannel('400')`                                   | Menjelaskan nilai ID 62.11                                                     |

Konstanta: `QRIS_GUI`, `IDR`, `PROMPT` (`"***"`), `MERCHANT_CRITERIA`, `MERCHANT_CHANNEL`, `ADDITIONAL_DATA_IDS`.

### Kode masalah

`EMPTY_PAYLOAD`, `MALFORMED_TLV`, `DUPLICATE_ID`, `WRONG_POSITION`, `MISSING`, `INVALID_FORMAT`, `INVALID_VALUE`, `TOO_LONG`, `CRC_MISMATCH`, `RFU_ID`, `INCONSISTENT`, `PAYLOAD_TOO_LONG`, `NOT_QRIS`, `UNUSUAL_VALUE`, `INVALID_INPUT`. Kodenya tetap; kalimat pesannya bisa berubah.

## Apa saja yang diperiksa

**Galat** mengikuti aturan EMVCo MPM v1.1:

| Aturan                                                                                                                                                  | Bagian             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| ID 00 di awal dan bernilai `01`; ID 63 di akhir, 4 karakter heksadesimal, CRC cocok                                                                     | 4.6, 4.7.1, 4.7.3  |
| ID unik di root dan di setiap templat; panjang `01` sampai `99`, dihitung per karakter                                                                  | 4.3, 4.4           |
| ID 52, 53, 58, 59, 60 ada; minimal satu akun merchant di ID 02 sampai 51                                                                                | 4.2, 4.7.9         |
| ID 01 bernilai `11` atau `12`                                                                                                                           | 4.7.2              |
| Nominal (54) dan biaya tetap (56): angka dengan satu `.` opsional, bukan nol, paling banyak 13 karakter                                                 | 4.7.4, 4.7.7       |
| 55 bernilai `01`, `02`, atau `03`; 56 hanya bersama `02`; 57 hanya bersama `03`, dari `00.01` sampai `99.99`, tanpa `%`                                 | 4.7.6 sampai 4.7.8 |
| Panjang: nama 25, kota 15, kode pos 10; kolom ans hanya boleh ASCII yang dapat dicetak                                                                  | Tabel 3.6, 4.5     |
| Templat 26 sampai 51 dan 80 sampai 99 punya GUI (ID 00) paling panjang 32 karakter                                                                      | 4.7.11, 4.11       |
| ID 62: sub-ID 01 sampai 08 paling banyak 25 karakter, 09 gabungan `A`, `M`, `E`, 10 paling banyak 20, 11 sesuai tabel kanal, 12 sampai 49 tidak dipakai | 4.8                |
| ID 64 punya 00 (dua huruf) dan 01; 02 paling banyak 15 karakter                                                                                         | 4.9                |
| ID 65 sampai 79 dicadangkan dan tidak boleh ada                                                                                                         | 4.10               |

**Peringatan** (profil `qris`, bawaan) adalah kebiasaan QRIS:

- Ada templat dengan GUI `ID.CO.QRIS.WWW`, dengan NMID (sub-ID 02) berbentuk `ID` + 13 digit dan kriteria (sub-ID 03) `UMI`, `UKE`, `UME`, `UBE`, atau `URE`.
- Negara `ID` dan mata uang `360`.
- Kode dinamis (01 = 12) punya nominal; kode statis (01 = 11) tidak.
- Payload tidak lebih dari 512 bita (saran EMVCo 4.1).

Yang **tidak** dilakukan pustaka ini: memastikan NMID, PAN, atau MCC benar-benar terdaftar, atau mencocokkan kategori merchant dengan daftar ISO 18245.

## Catatan keamanan

- **CRC bukan tanda tangan.** Siapa pun bisa mengubah QRIS, misalnya menukar akun merchant, lalu menghitung ulang CRC-nya. CRC yang cocok hanya membuktikan teksnya tidak rusak secara tidak sengaja. Jangan percaya nama merchant di dalam payload begitu saja; sebelum membayar, bandingkan dengan nama yang ditampilkan aplikasi pembayaran setelah aplikasi itu mencari data merchant.
- `toDynamic` tidak mengubah akun merchant sama sekali, jadi uang tetap masuk ke merchant yang sama dengan kode statisnya. Periksa payload asal sebelum mengubahnya.
- Payload berisi nama merchant, NMID, dan nomor akun. Hindari menaruh payload merchant asli di log, tes, atau laporan galat.

## Rujukan

- EMVCo, _EMV® QR Code Specification for Payment Systems: Merchant-Presented Mode_, versi 1.1. Tersedia di [emvco.com](https://www.emvco.com/). Tes memakai contoh dari Annex B.7 spesifikasi ini.
- Bank Indonesia, [QRIS](https://www.bi.go.id/id/fungsi-utama/sistem-pembayaran/ritel/kanal-layanan/qris/default.aspx), dan [PADG No. 21/18/PADG/2019](https://www.bi.go.id/en/publikasi/peraturan/Documents/PADG_211819.pdf) tentang implementasi standar QRIS.

Standar teknis QRIS sendiri diterbitkan ASPI hanya untuk anggotanya. Susunan templat nasional (GUI `ID.CO.QRIS.WWW`, NMID di 02, kriteria di 03) mengikuti kode QRIS yang beredar; koreksi yang disertai rujukan sangat diterima.

## Ikut mengembangkan

Lihat [CONTRIBUTING.id.md](CONTRIBUTING.id.md).

## Lisensi

[MIT](LICENSE)
