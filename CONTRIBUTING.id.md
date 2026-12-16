# Ikut mengembangkan

[English](CONTRIBUTING.md) · **Bahasa Indonesia**

Terima kasih sudah mau membantu.

## Yang paling dibutuhkan

**QRIS asli yang salah ditolak.** Bila aplikasi pembayaran menerima sebuah kode tetapi `validate()` melaporkan galat, buka isu dengan templat "QRIS asli ditolak" dan sertakan kode galat serta path-nya. **Jangan menempelkan payload lengkap milik merchant asli**: isinya nama merchant, NMID, dan nomor akun. Samarkan bagian itu, atau buat ulang masalahnya dengan `build()`.

**Rujukan.** Perubahan aturan harus punya rujukan: bagian spesifikasi EMVCo, dokumen Bank Indonesia atau ASPI, atau panduan integrasi acquirer yang terbuka untuk umum. Kebiasaan tanpa rujukan tertulis hanya boleh masuk sebagai peringatan.

## Menyiapkan

Pengembangan butuh Node.js 22 atau lebih baru. Paket yang diterbitkan tetap berjalan di Node.js 18+.

```bash
git clone https://github.com/FSA-G/qris-parser.git
cd qris-parser
npm install
npm test
```

| Perintah                          | Kegunaan                                                                 |
| --------------------------------- | ------------------------------------------------------------------------ |
| `npm test`                        | Menjalankan tes (Vitest)                                                 |
| `npm run coverage`                | Tes dengan cakupan; baris, pernyataan, dan fungsi harus tetap 100%       |
| `npm run lint` / `npm run format` | Memeriksa atau merapikan lint dan format (Biome)                         |
| `npm run typecheck`               | TypeScript                                                               |
| `npm run build`                   | Membangun `dist/` (tsdown)                                               |
| `npm run check:package`           | Memeriksa bentuk paket yang diterbitkan (publint, attw)                  |
| `npm run smoke`                   | Menjalankan paket hasil build dengan Node biasa, tanpa alat pengembangan |

## Mengubah kode

- Tulis tesnya dulu. Payload untuk tes harus rekaan; `test/fixtures.ts` punya pembantu untuk membuat variasi dengan CRC yang benar.
- Pustaka tidak boleh punya dependensi runtime dan tidak boleh memakai API khusus Node (kecuali `src/cli.ts` dan `src/bin.ts`).
- Kode masalah termasuk API publik. Tambahkan kode baru bila perlu, jangan pernah mengganti nama kode lama di rilis minor.
- Setiap masalah wajib punya `message` (Inggris) dan `pesan` (Indonesia).

## Pesan commit

Pakai awalan `feat:`, `fix:`, `docs:`, `test:`, atau `chore:`.
