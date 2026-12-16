# Contributing

**English** · [Bahasa Indonesia](CONTRIBUTING.id.md)

Thanks for helping.

## Most useful

**A real QRIS that is wrongly rejected.** If payment apps accept a code but `validate()` reports an error, open an issue with the "Real QRIS rejected" template and include the error code and path. **Do not paste a real merchant's full payload**: it holds the merchant's name, NMID and account numbers. Mask those parts, or rebuild the problem with `build()`.

**Sources.** A rule change needs a source: a section of the EMVCo specification, a Bank Indonesia or ASPI document, or a public acquirer integration guide. Conventions without a written source can only become warnings.

## Setup

Development needs Node.js 22 or newer. The published package itself runs on Node.js 18+.

```bash
git clone https://github.com/FSA-G/qris-parser.git
cd qris-parser
npm install
npm test
```

| Command                           | Does                                                                   |
| --------------------------------- | ---------------------------------------------------------------------- |
| `npm test`                        | Run the tests (Vitest)                                                 |
| `npm run coverage`                | Tests with coverage; lines, statements and functions must stay at 100% |
| `npm run lint` / `npm run format` | Check or fix lint and formatting (Biome)                               |
| `npm run typecheck`               | TypeScript                                                             |
| `npm run build`                   | Build `dist/` (tsdown)                                                 |
| `npm run check:package`           | Check the published package shape (publint, attw)                      |
| `npm run smoke`                   | Run the built package with plain Node, no dev tools                    |

## Changing code

- Write the test first. Test payloads must be fictional; `test/fixtures.ts` has helpers to build variants with a correct CRC.
- Keep the library free of runtime dependencies and of Node-only APIs (`src/cli.ts` and `src/bin.ts` are the exception).
- Issue codes are part of the public API. Add new ones, never rename existing ones in a minor release.
- Every issue needs both `message` (English) and `pesan` (Indonesian).

## Commits

Use the prefixes `feat:`, `fix:`, `docs:`, `test:` or `chore:`.
