import { parseArgs } from 'node:util'
import { toDynamic, toStatic } from './convert'
import { crc16 } from './crc'
import type { TipInput } from './encode'
import { type Issue, QrisError } from './errors'
import { parse, validate } from './parse'
import { VERSION } from './version'

export interface CliIo {
  stdout: (text: string) => void
  stderr: (text: string) => void
  /** Reads all of standard input; used when no payload argument is given. */
  readStdin: () => Promise<string>
}

const HELP = `qris-parser ${VERSION}

Pemakaian / Usage:
  qris-parser parse    [payload]                 Baca payload, cetak JSON / decode to JSON
  qris-parser validate [payload] [--profile emvco] [--json]
                                                 Periksa aturan EMVCo + QRIS / check rules
  qris-parser dynamic  [payload] --amount <n> [--fee <n> | --fee-percent <n> | --tip]
                       [--bill <s>] [--reference <s>] [--terminal <s>]
                                                 Ubah QRIS statis jadi dinamis / static to dynamic
  qris-parser static   [payload] [--remove-tip]  Ubah QRIS dinamis jadi statis / dynamic to static
  qris-parser crc      <data>                    Hitung CRC16-CCITT / compute the CRC

Payload dibaca dari standar input bila tidak diberikan.
The payload is read from standard input when not given.

Opsi umum / Common options:
  --lang id|en   Bahasa pesan galat (bawaan id) / language of error messages (default id)
  --no-crc       Jangan tolak CRC yang salah / do not reject a wrong CRC
  -h, --help     Bantuan / help
  -v, --version  Versi / version
`

function describe(issue: Issue, lang: string): string {
  const text = lang === 'en' ? issue.message : issue.pesan
  return `${issue.path ? `[${issue.path}] ` : ''}${issue.code}: ${text}`
}

const OPTIONS = {
  amount: { type: 'string' },
  fee: { type: 'string' },
  'fee-percent': { type: 'string' },
  tip: { type: 'boolean' },
  bill: { type: 'string' },
  reference: { type: 'string' },
  terminal: { type: 'string' },
  'remove-tip': { type: 'boolean' },
  profile: { type: 'string' },
  json: { type: 'boolean' },
  lang: { type: 'string' },
  'no-crc': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const

function parseCliArgs(argv: string[]) {
  return parseArgs({ args: argv, allowPositionals: true, options: OPTIONS })
}

/** Runs the command line tool and returns the exit code. */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  let parsed: ReturnType<typeof parseCliArgs>
  try {
    parsed = parseCliArgs(argv)
  } catch (e) {
    io.stderr(`${(e as Error).message}\n\n${HELP}`)
    return 2
  }
  const { values, positionals } = parsed
  const lang = values.lang === 'en' ? 'en' : 'id'

  if (values.version) {
    io.stdout(`${VERSION}\n`)
    return 0
  }
  const [command, arg] = positionals
  if (values.help || !command) {
    io.stdout(HELP)
    return command || values.help ? 0 : 2
  }

  const payload = async () => (arg ?? (await io.readStdin())).trim()
  const parseOptions = { checkCrc: !values['no-crc'] }

  try {
    switch (command) {
      case 'parse':
      case 'decode': {
        const { dataObjects: _omit, ...rest } = parse(await payload(), parseOptions)
        io.stdout(`${JSON.stringify(rest, null, 2)}\n`)
        return 0
      }
      case 'validate': {
        const profile = values.profile === 'emvco' ? 'emvco' : 'qris'
        const result = validate(await payload(), { profile })
        if (values.json) {
          const { qris: _omit, ...rest } = result
          io.stdout(`${JSON.stringify(rest, null, 2)}\n`)
        } else {
          for (const e of result.errors) io.stdout(`ERROR   ${describe(e, lang)}\n`)
          for (const w of result.warnings) io.stdout(`WARNING ${describe(w, lang)}\n`)
          io.stdout(result.valid ? (lang === 'en' ? 'Valid\n' : 'Sah\n') : lang === 'en' ? 'Invalid\n' : 'Tidak sah\n')
        }
        return result.valid ? 0 : 1
      }
      case 'dynamic': {
        if (values.amount === undefined) {
          io.stderr(lang === 'en' ? '--amount is required\n' : '--amount wajib diisi\n')
          return 2
        }
        const chosen = [values.fee !== undefined, values['fee-percent'] !== undefined, values.tip === true].filter(
          Boolean,
        )
        if (chosen.length > 1) {
          io.stderr(
            lang === 'en'
              ? 'Use only one of --fee, --fee-percent and --tip\n'
              : 'Pilih salah satu saja: --fee, --fee-percent, atau --tip\n',
          )
          return 2
        }
        let tip: TipInput | undefined
        if (values.fee !== undefined) tip = { fixed: values.fee }
        else if (values['fee-percent'] !== undefined) tip = { percentage: values['fee-percent'] }
        else if (values.tip) tip = 'prompt'
        const additionalData: Record<string, string> = {}
        if (values.bill !== undefined) additionalData.billNumber = values.bill
        if (values.reference !== undefined) additionalData.referenceLabel = values.reference
        if (values.terminal !== undefined) additionalData.terminalLabel = values.terminal
        const out = toDynamic(await payload(), {
          ...parseOptions,
          amount: values.amount,
          ...(tip !== undefined ? { tip } : {}),
          ...(Object.keys(additionalData).length > 0 ? { additionalData } : {}),
        })
        io.stdout(`${out}\n`)
        return 0
      }
      case 'static': {
        io.stdout(`${toStatic(await payload(), { ...parseOptions, removeTip: values['remove-tip'] === true })}\n`)
        return 0
      }
      case 'crc': {
        io.stdout(`${crc16(arg ?? (await io.readStdin()).replace(/\r?\n$/, ''))}\n`)
        return 0
      }
      default:
        io.stderr(`${lang === 'en' ? 'Unknown command' : 'Perintah tidak dikenal'}: ${command}\n\n${HELP}`)
        return 2
    }
  } catch (e) {
    if (e instanceof QrisError) {
      for (const issue of e.issues) io.stderr(`ERROR ${describe(issue, lang)}\n`)
      return 1
    }
    throw e
  }
}
