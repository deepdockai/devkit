import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_PAGES } from '../../src/commands/pages.ts'
import {
  DEVICE_ID,
  EXAMPLE_DEVICE_SYSTEM,
  type FakeApi,
  fakeDevice,
  OTHER_DEVICE_ID,
  PAIRED_AT,
  startFakeApi,
} from '../fakeApi.ts'
import { errorDocOf, execute, makeSandbox, type Sandbox, signInWith } from '../harness.ts'

let api: FakeApi
let box: Sandbox
const SYNCING_DEVICE_ID = 'a4d8c29e-3c41-4bbc-a4fe-d92602bc2558'

beforeEach(async () => {
  api = await startFakeApi()
  box = makeSandbox()
  await signInWith(box, api.url)
  await execute(box, ['orgs', 'select', 'muster-it'], { baseUrl: api.url })
  api.requests.length = 0
})
afterEach(async () => {
  await api.close()
  box.cleanup()
})

const run = (argv: string[], options: Parameters<typeof execute>[2] = {}) =>
  execute(box, argv, { baseUrl: api.url, ...options })

const seedDevices = (): void => {
  api.state.devices.push(
    {
      ...fakeDevice({
        label: 'Demo PC',
        lastSeenAt: new Date().toISOString(),
        systems: [EXAMPLE_DEVICE_SYSTEM],
      }),
      internalNote: '2026-10-01T10:00:00Z',
    },
    fakeDevice({
      id: OTHER_DEVICE_ID,
      label: 'Reception PC',
      status: 'offline',
      lastSeenAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      updateAvailable: '1.8.2',
    }),
    fakeDevice({
      id: SYNCING_DEVICE_ID,
      label: 'Setup PC',
      status: 'syncing',
    }),
  )
}

describe('fake API device answers', () => {
  it('serves the current timestamp by default and the legacy timestamp when requested', async () => {
    const device = fakeDevice()
    api.state.devices.push(device)
    const list = async (): Promise<unknown> => {
      const response = await fetch(`${api.url}/partner/devices`, {
        headers: {
          authorization: `Bearer ${api.state.signInSecret}`,
          'x-deepdock-cli': '2.0.0',
          'x-deepdock-org': 'muster-it',
        },
      })
      expect(response.status).toBe(200)
      return response.json()
    }

    expect(await list()).toEqual({ data: [device], nextCursor: null })
    const { pairedAt, ...record } = device
    api.state.deviceTimestamp = 'claimedAt'
    expect(await list()).toEqual({
      data: [{ ...record, claimedAt: pairedAt }],
      nextCursor: null,
    })
  })
})

describe('devices list', () => {
  it('prints a table with full ids and relative times, showing only the view columns', async () => {
    seedDevices()
    const outcome = await run(['devices', 'list'], { tty: true })
    const [header] = outcome.stdout.split('\n')
    expect(header?.split(/\s{3,}/)).toEqual(['ID', 'LABEL', 'STATUS', 'SYSTEMS', 'LAST SEEN'])
    expect(outcome.stdout).toContain(DEVICE_ID)
    expect(outcome.stdout).toMatch(/Demo PC\s+connected\s+example-erp 25\.3\s+just now/)
    expect(outcome.stdout).toMatch(/Reception PC\s+offline\s+\(none reported\)\s+3 days ago/)
    expect(outcome.stdout).toMatch(/Setup PC\s+syncing\s+\(none reported\)/)
    expect(outcome.stdout).not.toContain('internalNote')
    expect(outcome.stdout).not.toContain('2026-10-01T10:00:00Z')
    expect(outcome.stderr).toContain('Organisation: Muster IT (muster-it)')
    expect(outcome.stderr).toContain('Reception PC: update available (client 1.8.2).')
  })

  it.each(['pairedAt', 'claimedAt'] as const)(
    'passes the rest of each API device record using %s through unchanged under --json',
    async (timestamp) => {
      api.state.deviceTimestamp = timestamp
      seedDevices()
      const outcome = await run(['devices', 'list', '--json'])
      const doc = JSON.parse(outcome.stdout)
      expect(doc.data.map(({ pairedAt, ...rest }: Record<string, unknown>) => rest)).toEqual(
        api.state.devices.map(({ pairedAt, ...rest }) => rest),
      )
      expect(doc.data[0].internalNote).toBe('2026-10-01T10:00:00Z')
      expect(doc.data).toContainEqual(
        expect.objectContaining({ id: SYNCING_DEVICE_ID, status: 'syncing' }),
      )
    },
  )

  it('says so when nothing is paired', async () => {
    const outcome = await run(['devices', 'list'], { tty: true })
    expect(outcome.stdout).toContain('No devices are paired.')
  })
})

describe.each(['pairedAt', 'claimedAt'] as const)('device responses using %s', (timestamp) => {
  it.each([PAIRED_AT, null])('lists %s as pairedAt in JSON', async (value) => {
    api.state.deviceTimestamp = timestamp
    api.state.devices.push(fakeDevice({ pairedAt: value }))

    const outcome = await run(['devices', 'list', '--json'])
    expect(outcome.code).toBe(0)
    const doc = JSON.parse(outcome.stdout)
    expect(doc.data).toHaveLength(1)
    expect(doc.data[0]).toHaveProperty('pairedAt', value)
    expect(doc.data[0]).not.toHaveProperty('claimedAt')
  })

  it('prints the full paired device with pairedAt in JSON', async () => {
    api.state.deviceTimestamp = timestamp

    const outcome = await run(['devices', 'pair', 'K7Q-4MX', '--json'])
    expect(outcome.code).toBe(0)
    expect(api.state.devices).toHaveLength(1)
    const [expected] = api.state.devices
    expect(JSON.parse(outcome.stdout).data).toEqual(expected)
  })

  it.each([PAIRED_AT, null])(
    'prints the full renamed device with pairedAt %s in JSON',
    async (value) => {
      api.state.deviceTimestamp = timestamp
      const device = fakeDevice({ pairedAt: value, systems: [EXAMPLE_DEVICE_SYSTEM] })
      api.state.devices.push(device)

      const outcome = await run(['devices', 'rename', DEVICE_ID, 'Front desk', '--json'])
      expect(outcome.code).toBe(0)
      expect(JSON.parse(outcome.stdout).data).toEqual({ ...device, label: 'Front desk' })
    },
  )
})

it('gives pairedAt precedence over claimedAt even when pairedAt is null', async () => {
  api.state.forced['GET /partner/devices'] = {
    status: 200,
    body: { data: [{ ...fakeDevice({ pairedAt: null }), claimedAt: PAIRED_AT }], nextCursor: null },
  }

  const outcome = await run(['devices', 'list', '--json'])
  expect(outcome.code).toBe(0)
  const doc = JSON.parse(outcome.stdout)
  expect(doc.data[0]).toHaveProperty('pairedAt', null)
  expect(doc.data[0]).not.toHaveProperty('claimedAt')
})

it('omits both timestamp names when a device record has neither', async () => {
  const { pairedAt, ...record } = fakeDevice()
  api.state.forced['GET /partner/devices'] = {
    status: 200,
    body: { data: [record], nextCursor: null },
  }

  const outcome = await run(['devices', 'list', '--json'])
  expect(outcome.code).toBe(0)
  expect(JSON.parse(outcome.stdout).data).toEqual([record])
})

describe('paged lists', () => {
  const manyDevices = (count: number): void => {
    for (let index = 0; index < count; index++) {
      api.state.devices.push(
        fakeDevice({
          id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
          label: `PC ${index}`,
          status: 'offline',
        }),
      )
    }
  }
  const listRequests = (): string[] =>
    api.requests
      .filter((entry) => entry.path.startsWith('/partner/devices?'))
      .map((entry) => entry.path)

  it.each(['pairedAt', 'claimedAt'] as const)(
    'follows nextCursor across two pages and joins the rows that use %s',
    async (timestamp) => {
      api.state.deviceTimestamp = timestamp
      manyDevices(5)
      api.state.pageSize = 3
      const outcome = await run(['devices', 'list', '--json'])
      expect(outcome.code).toBe(0)
      expect(JSON.parse(outcome.stdout).data).toEqual(api.state.devices)
      expect(listRequests()).toEqual([
        '/partner/devices?limit=500',
        '/partner/devices?limit=500&cursor=3',
      ])
    },
  )

  it('pages incidents the same way', async () => {
    for (let index = 0; index < 3; index++) {
      api.state.incidents.push({ id: `incident-${index}` })
    }
    api.state.pageSize = 2
    const outcome = await run(['incidents', 'list', '--json'])
    expect(JSON.parse(outcome.stdout).data).toHaveLength(3)
  })

  it.each([
    ['the earlier items form', { data: { items: [], nextCursor: null } }],
    ['a list without nextCursor', { data: [] }],
    ['an empty cursor', { data: [], nextCursor: '' }],
    ['a non-string cursor', { data: [], nextCursor: 3 }],
  ])('refuses %s, which the API no longer answers', async (_name, body) => {
    api.state.forced['GET /partner/devices'] = { status: 200, body }
    const outcome = await run(['devices', 'list'])
    expect(outcome.code).toBe(3)
    expect(outcome.stderr).toContain('shape this CLI does not read')
  })

  it('stops at the page cap and says so on stderr', async () => {
    manyDevices(MAX_PAGES + 5)
    api.state.pageSize = 1
    const outcome = await run(['devices', 'list', '--json'])
    expect(outcome.code).toBe(0)
    expect(JSON.parse(outcome.stdout).data).toHaveLength(MAX_PAGES)
    expect(outcome.stderr).toContain(`stopped after ${MAX_PAGES} pages`)
  })
})

describe('devices pair, rename, release', () => {
  it('pairs with a label', async () => {
    const outcome = await run(['devices', 'pair', 'K7Q-4MX', '--label', 'Demo PC'], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toContain(`Paired device ${DEVICE_ID} (Demo PC).`)
    expect(outcome.stdout).toContain('Systems:  example-erp 25.3')
    expect(api.requests.find((entry) => entry.method === 'POST')?.body).toEqual({
      code: 'K7Q-4MX',
      label: 'Demo PC',
    })
  })

  it('answers a wrong code with exit 2 and the API message', async () => {
    const outcome = await run(['devices', 'pair', 'WRONG'], { tty: true })
    expect(outcome.code).toBe(2)
    expect(outcome.stderr).toContain('[pairing_code_invalid]')
    expect(outcome.stderr).toContain('Request id: 0b8f6a3e-7c1d-4e52-9a14-5d2c8e9f1a70')
  })

  it('rejects an over-long label before any request', async () => {
    const outcome = await run(['devices', 'pair', 'K7Q-4MX', '--label', 'x'.repeat(101)])
    expect(outcome.code).toBe(1)
    expect(api.requests).toHaveLength(0)
  })

  it('renames by full id and refuses a short one', async () => {
    api.state.devices.push(fakeDevice())
    const renamed = await run(['devices', 'rename', DEVICE_ID, 'Front desk'], { tty: true })
    expect(renamed.stdout).toContain(`Renamed device ${DEVICE_ID} to Front desk.`)
    const short = await run(['devices', 'rename', '450c3f0e', 'x'])
    expect(short.code).toBe(1)
    expect(errorDocOf(short.stderr).error.message).toContain('not a full device id')
  })

  it('reports device_not_found when renaming a missing device', async () => {
    const outcome = await run(['devices', 'rename', DEVICE_ID, 'Front desk'])
    expect(outcome.code).toBe(2)
    expect(errorDocOf(outcome.stderr).error.code).toBe('device_not_found')
  })

  it('release without a terminal and without --yes stops before any request', async () => {
    const outcome = await run(['devices', 'release', DEVICE_ID])
    expect(outcome.code).toBe(1)
    expect(errorDocOf(outcome.stderr).meta.hint).toContain('--yes')
    expect(api.requests).toHaveLength(0)
  })

  it('release --yes deletes without asking', async () => {
    const outcome = await run(['devices', 'release', DEVICE_ID, '--yes'])
    expect(outcome.code).toBe(0)
    expect(api.requests.some((entry) => entry.method === 'DELETE')).toBe(true)
  })

  it('asks on a terminal and honours yes and no', async () => {
    seedDevices()
    const declined = await run(['devices', 'release', DEVICE_ID], { tty: true, stdin: 'n\n' })
    expect(declined.code).toBe(1)
    expect(declined.stderr).toContain(`Release device ${DEVICE_ID} (Demo PC)? [y/N]`)
    expect(api.requests.some((entry) => entry.method === 'DELETE')).toBe(false)
    const accepted = await run(['devices', 'release', DEVICE_ID], { tty: true, stdin: 'y\n' })
    expect(accepted.code).toBe(0)
    expect(accepted.stdout).toContain(`Released device ${DEVICE_ID}.`)
  })

  it('shows the API refusal for a member as exit 2', async () => {
    const outcome = await run([
      'devices',
      'release',
      DEVICE_ID,
      '--yes',
      '--org',
      'beispiel-handel',
    ])
    expect(outcome.code).toBe(2)
    expect(errorDocOf(outcome.stderr).error.code).toBe('forbidden')
  })
})

describe('devices systems and actions', () => {
  it('shows availability, reasons and pauses and counts each kind, exit 0', async () => {
    const outcome = await run(['devices', 'systems', DEVICE_ID], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toContain('system: example-erp')
    expect(outcome.stdout).toContain('version: 25.3')
    expect(outcome.stdout).toContain('reportedAt: 2026-10-20T08:15:00Z')
    expect(outcome.stdout).toMatch(/searchCustomers\s+yes/)
    expect(outcome.stdout).toMatch(/createNote\s+no\s+action paused\s+structure changed/)
    expect(outcome.stdout).toMatch(/updateNote\s+no\s+device outdated/)
    expect(outcome.stdout).toMatch(/deleteNote\s+unknown/)
    expect(outcome.stdout).toContain('One action is paused.')
    expect(outcome.stdout).toContain('2 actions are unavailable.')
    expect(outcome.stdout).toContain('One action is unknown.')
    expect(outcome.stdout).toContain('Unknown is not unavailable')
  })

  it('leaves the answer untouched under --json and prints no counts when all are available', async () => {
    const data = [
      {
        system: 'example-erp',
        reportedAt: PAIRED_AT,
        actions: [{ action: 'searchCustomers', available: true, reason: null }],
      },
    ]
    api.state.forced[`GET /partner/devices/${DEVICE_ID}/systems`] = { status: 200, body: { data } }
    const plain = await run(['devices', 'systems', DEVICE_ID], { tty: true })
    expect(plain.code).toBe(0)
    expect(plain.stdout).toMatch(/searchCustomers\s+yes/)
    expect(plain.stdout).not.toMatch(/actions? (is|are)/)
    const json = await run(['devices', 'systems', DEVICE_ID, '--json'])
    expect(JSON.parse(json.stdout).data).toEqual(data)
  })

  it('renders a differently shaped answer from the allowed keys it has', async () => {
    api.state.forced[`GET /partner/devices/${DEVICE_ID}/systems`] = {
      status: 200,
      body: {
        data: {
          systems: [
            { name: 'billing', version: '3', state: 'running', internalNote: 'x', tags: ['a'] },
          ],
          note: 'fine',
        },
      },
    }
    const outcome = await run(['devices', 'systems', DEVICE_ID], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toMatch(/NAME\s+VERSION\s+STATE/)
    expect(outcome.stdout).toMatch(/billing\s+3\s+running/)
    expect(outcome.stdout).not.toContain('internalNote')
    expect(outcome.stdout).not.toContain('tags')
    expect(outcome.stdout).not.toContain('fine')
    expect(outcome.stdout).not.toContain('paused')
  })

  it('does not fail on a scalar, an empty or an odd answer', async () => {
    for (const data of ['text', null, [], [1, 2], { a: [[1]] }]) {
      api.state.forced[`GET /partner/devices/${DEVICE_ID}/systems`] = {
        status: 200,
        body: { data },
      }
      const outcome = await run(['devices', 'systems', DEVICE_ID], { tty: true })
      expect(outcome.code).toBe(0)
    }
  })

  it('treats an offline device as exit 3', async () => {
    const outcome = await run(['devices', 'systems', OTHER_DEVICE_ID], { tty: true })
    expect(outcome.code).toBe(3)
    expect(outcome.stderr).toContain('[device_offline]')
  })

  it('lists actions with kind and fields', async () => {
    const outcome = await run(['actions', 'list', DEVICE_ID, 'example-erp'], { tty: true })
    expect(outcome.stdout).toMatch(/searchCustomers\s+read\s+lastName/)
    expect(outcome.stdout).toMatch(/createNote\s+write\s+text, orderNumber \(optional\)/)
    expect(outcome.stdout).toContain('keys create --help')
  })

  it('lists actions of another shape from the allowed keys present', async () => {
    api.state.forced[`GET /partner/devices/${DEVICE_ID}/systems/example-erp/actions`] = {
      status: 200,
      body: {
        data: [
          { name: 'Find', description: 'Looks up', cost: 3 },
          { name: 'Make', description: 'Creates' },
        ],
      },
    }
    const outcome = await run(['actions', 'list', DEVICE_ID, 'example-erp'], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toMatch(/NAME\s+DESCRIPTION/)
    expect(outcome.stdout).toMatch(/Find\s+Looks up/)
    expect(outcome.stdout).not.toContain('COST')
  })

  it('lists devices without the usual id and status from the allowed keys present', async () => {
    api.state.devices.push({
      label: 'Front desk',
      os: 'windows',
      serial: 'X-1',
      owner: 'Muster IT',
    })
    const outcome = await run(['devices', 'list'], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toMatch(/LABEL\s+OS/)
    expect(outcome.stdout).not.toContain('SERIAL')
    expect(outcome.stdout).not.toContain('X-1')
  })

  it('says so when an answer has none of the columns a view shows', async () => {
    api.state.devices.push({ serial: 'X-1' })
    const outcome = await run(['devices', 'list'], { tty: true })
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toContain('nothing to show in this view')
  })

  it('passes the action index through under --json', async () => {
    const outcome = await run(['actions', 'list', DEVICE_ID, 'example-erp', '--json'])
    const doc = JSON.parse(outcome.stdout)
    expect(doc.data.actions[0].input.properties.lastName.type).toBe('string')
    expect(doc.meta.org.slug).toBe('muster-it')
  })

  it('rejects a bad system name before any request', async () => {
    const outcome = await run(['actions', 'list', DEVICE_ID, '../x'])
    expect(outcome.code).toBe(1)
    expect(api.requests).toHaveLength(0)
  })
})

describe('systems, incidents, keys list', () => {
  it('prints the OpenAPI document as data', async () => {
    const outcome = await run(['systems', 'openapi', 'example-erp', '--json'])
    expect(JSON.parse(outcome.stdout).data.openapi).toBe('3.1.0')
  })

  it('lists systems, incidents and keys', async () => {
    expect((await run(['systems', 'list'], { tty: true })).stdout).toContain('example-erp')
    expect((await run(['incidents', 'list'], { tty: true })).stdout).toContain('No incidents.')
    const keys = await run(['keys', 'list'], { tty: true })
    expect(keys.stdout).toContain('myapp dev')
  })
})
