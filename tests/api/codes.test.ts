import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractCodes, renderCodes } from '../../scripts/errorCodes.ts'
import { API_ERROR_CODES } from '../../src/api/codes.generated.ts'
import { EXIT_CODES, exitCodeFor, PARTNER_API_CODES } from '../../src/api/errors.ts'
import { EXIT_CODES_HELP } from '../../src/help.ts'

// The exit-code table of the design (section 4), row by row: a row here that EXIT_CODES maps
// differently fails.
const DESIGN_TABLE: Record<number, string[]> = {
  1: ['invalid_usage', 'org_required'],
  2: [
    'invalid_request',
    'forbidden',
    'not_found',
    'device_not_found',
    'system_not_on_device',
    'action_not_found',
    'action_not_configured',
    'invalid_input',
    'pairing_code_invalid',
    'other_partner_build',
    'device_update_required',
    'rate_limited',
    'target_rejected',
    'readback_failed',
    'idempotency_conflict',
    'conflict',
    'already_member',
    'webhook_disabled',
    'record_locked',
    'record_not_editable',
    'payload_too_large',
    'version_not_covered',
    'structure_not_covered',
  ],
  3: [
    'device_offline',
    'device_syncing',
    'device_outdated',
    'upload_incomplete',
    'body_timeout',
    'action_paused',
    'access_outdated',
    'access_missing',
    'system_unavailable',
    'target_busy',
    'temporarily_unavailable',
    'internal_error',
    'connection_lost',
  ],
  4: ['cli_outdated'],
  5: ['sign_in_needed', 'approval_denied', 'approval_expired'],
}

describe('error codes', () => {
  it('holds exactly the Error.code enum of the pinned device API', () => {
    const pin = JSON.parse(
      readFileSync(new URL('../skill/devices.openapi.json', import.meta.url), 'utf8'),
    )
    expect([...API_ERROR_CODES]).toEqual(extractCodes(pin))
    const designCodes = Object.values(DESIGN_TABLE).flat()
    for (const code of designCodes.filter((c) => !isCliOwn(c)))
      expect([...API_ERROR_CODES, ...PARTNER_API_CODES]).toContain(code)
  })

  it('keeps the dashboard-only codes out of the pinned device API', () => {
    for (const code of PARTNER_API_CODES) expect(API_ERROR_CODES).not.toContain(code)
  })

  it('gives every code the exit code the design table gives it', () => {
    for (const [exit, codes] of Object.entries(DESIGN_TABLE)) {
      for (const code of codes)
        expect(EXIT_CODES[code as keyof typeof EXIT_CODES]).toBe(Number(exit))
    }
  })

  it('names every retry-later code wherever the exit codes are listed', () => {
    const retryLater = Object.keys(EXIT_CODES).filter(
      (code) => EXIT_CODES[code as keyof typeof EXIT_CODES] === 3,
    )
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
    const cliDoc = readFileSync(new URL('../../skill/references/cli.md', import.meta.url), 'utf8')
    const rowOf = (text: string): string =>
      text.split('\n').find((line) => /^\| 3 /.test(line)) ?? ''
    for (const code of retryLater) {
      expect(EXIT_CODES_HELP, code).toContain(code)
      expect(rowOf(readme), code).toContain(`\`${code}\``)
      expect(rowOf(cliDoc), code).toContain(`\`${code}\``)
    }
  })

  it('lists every retry-later code in the skill error table and, where retried, in both clients', () => {
    const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
    const errorsDoc = read('../../skill/references/errors.md')
    const tsClient = read('../../skill/references/clients/deepdock.ts')
    const pyClient = read('../../skill/references/clients/deepdock.py')
    const tsRetrySet = /const RETRY_SAME_KEY = new Set\(\[([^\]]*)\]/.exec(tsClient)?.[1] ?? ''
    const pyRetrySet = /RETRY_SAME_KEY = \{([^}]*)\}/.exec(pyClient)?.[1] ?? ''
    // The clients are standalone files, so the sets cannot be imported and are read as text.
    const notInErrorTable = new Set(['connection_lost']) // raised by the CLI, never answered by the API
    const notRetriedByJob = new Set([
      'connection_lost', // CLI-only
      'outcome_unknown', // read the record back before any retry
      'access_outdated', // waits for the customer to set the access up again
      'access_missing', // same
      'credentials_rejected', // waits for the customer to renew the login
      'certificate_changed', // waits for the customer to confirm the certificate
    ])
    const retryLater = Object.keys(EXIT_CODES).filter(
      (code) => EXIT_CODES[code as keyof typeof EXIT_CODES] === 3,
    )
    expect(tsRetrySet).not.toBe('')
    expect(pyRetrySet).not.toBe('')
    for (const code of retryLater) {
      if (!notInErrorTable.has(code)) expect(errorsDoc, code).toContain(`| \`${code}\` |`)
      if (notRetriedByJob.has(code)) continue
      expect(tsRetrySet, code).toContain(`'${code}'`)
      expect(pyRetrySet, code).toContain(`"${code}"`)
    }
  })

  it('retries in the bundled clients only codes the API still has and the CLI exits 3 for', () => {
    const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
    const tsClient = read('../../skill/references/clients/deepdock.ts')
    const pyClient = read('../../skill/references/clients/deepdock.py')
    const tsRetrySet = /const RETRY_SAME_KEY = new Set\(\[([^\]]*)\]/.exec(tsClient)?.[1] ?? ''
    const pyRetrySet = /RETRY_SAME_KEY = \{([^}]*)\}/.exec(pyClient)?.[1] ?? ''
    for (const set of [tsRetrySet, pyRetrySet]) {
      const names = [...set.matchAll(/['"]([a-z_]+)['"]/g)].map((m) => m[1] as string)
      expect(names).not.toEqual([])
      for (const code of names) {
        expect(API_ERROR_CODES, code).toContain(code)
        expect(EXIT_CODES[code as keyof typeof EXIT_CODES], code).toBe(3)
      }
    }
  })

  it('maps the codes the design table leaves out explicitly', () => {
    expect(EXIT_CODES.unauthenticated).toBe(5)
    expect(EXIT_CODES.organisation_required).toBe(1)
    expect(EXIT_CODES.outcome_unknown).toBe(3)
  })

  it('classifies a 408 body_timeout answer as retry later', () => {
    expect(exitCodeFor('body_timeout', 408)).toBe(3)
  })

  it('falls back on the status for a code this build does not know', () => {
    expect(exitCodeFor('brand_new_code', 408)).toBe(2)
    expect(exitCodeFor('brand_new_code', 409)).toBe(2)
    expect(exitCodeFor('brand_new_code', 502)).toBe(3)
  })

  it('keeps the checked-in file identical to what the generator writes', () => {
    const file = readFileSync(new URL('../../src/api/codes.generated.ts', import.meta.url), 'utf8')
    expect(file).toBe(renderCodes(API_ERROR_CODES))
  })

  it('reads the Error.code enum out of an OpenAPI document', () => {
    const document = {
      components: {
        schemas: {
          Error: { properties: { error: { properties: { code: { enum: ['a_b', 'c_d'] } } } } },
        },
      },
    }
    expect(extractCodes(document)).toEqual(['a_b', 'c_d'])
    expect(() => extractCodes({})).toThrow('no Error.code enum')
  })
})

const isCliOwn = (code: string): boolean =>
  [
    'invalid_usage',
    'org_required',
    'connection_lost',
    'sign_in_needed',
    'approval_denied',
    'approval_expired',
  ].includes(code)
