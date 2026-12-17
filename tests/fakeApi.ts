import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { components } from './skill/devices.openapi.generated.ts'

export type RecordedRequest = {
  method: string
  path: string
  headers: IncomingHttpHeaders
  body: unknown
}

export type FakeOrg = { slug: string | null; name: string; role: string }

export type DocsHit = {
  kind: 'guide' | 'reference' | 'action'
  title: string
  path: string[]
  url: string
  snippet: string
  system: string | null
  section: string | null
  action?: { system: string; name: string; method: string }
  field?: { name: string; path: string; role: string; type: string; required: boolean }
}

export type FakeState = {
  orgs: FakeOrg[]
  signInSecret: string
  signInId: string
  keyValue: string
  user: { firstName: string; email: string }
  devices: DeviceFixture[]
  deviceTimestamp: 'claimedAt' | 'pairedAt'
  incidents: Record<string, unknown>[]
  /** Rows per page on the paged lists; the cursor is the next offset. */
  pageSize: number
  /** Statuses answered by successive login polls; the last one repeats until collected. */
  loginPolls: string[]
  keyPolls: string[]
  /** Extra headers on every answer. */
  headers: Record<string, string>
  /** Forced answers by "METHOD /path". */
  forced: Record<string, { status: number; body: unknown }>
  cliKeys: {
    id: string
    hostname: string
    createdAt: string
    expiresAt: string
    revokedAt: string | null
  }[]
  revokedKeys: string[]
  revokedCliKeys: string[]
  keyRequestExpiresInMs: number
  /** The first `count` polls (either kind) answer this error before the scripted statuses. */
  pollFailures?: { count: number; status: number; code: string; retryAfter?: string }
  keysHandedOut: number
  /** A webhook's signing secret: the canary that no stream may carry. */
  webhookSecret: string
  /** The event types of the triggers assigned to the organisation; none: every webhook route answers 404. */
  eventTypes: EventTypeRow[]
  webhooks: Record<string, unknown>[]
  /** The hits `GET /partner/docs/search` answers, in rank order. */
  docsHits: DocsHit[]
  /** The Markdown of `GET /partner/docs/actions/:system/:action`, by "system/action"; others answer 404. */
  docsActions: Record<string, string>
}

export const DOCS_ORIGIN = 'https://docs.example.test'

export const docsFixtures = (): Pick<FakeState, 'docsHits' | 'docsActions'> => ({
  docsHits: [
    {
      kind: 'guide',
      title: 'Paging a read',
      path: ['Guides', 'Paging a read'],
      url: `${DOCS_ORIGIN}/guides/paging`,
      snippet: 'Send limit and cursor in the body.',
      system: null,
      section: '## Paging a read\n\nSend `limit` and `cursor` in the body.',
    },
    {
      kind: 'action',
      title: 'searchCustomers: limit',
      path: ['Example ERP', 'searchCustomers', 'limit'],
      url: `${DOCS_ORIGIN}/systems/example-erp/searchCustomers#limit`,
      snippet: 'How many customers one page holds.',
      system: 'example-erp',
      section: null,
      action: { system: 'example-erp', name: 'searchCustomers', method: 'POST' },
      field: { name: 'limit', path: 'limit', role: 'input', type: 'integer', required: false },
    },
    {
      kind: 'action',
      title: 'searchCustomers',
      path: ['Example ERP', 'searchCustomers'],
      url: `${DOCS_ORIGIN}/systems/example-erp/searchCustomers`,
      snippet: 'Finds customers by name.',
      system: 'example-erp',
      section: null,
      action: { system: 'example-erp', name: 'searchCustomers', method: 'POST' },
    },
    {
      kind: 'reference',
      title: 'Error codes',
      path: ['Reference', 'Error codes'],
      url: `${DOCS_ORIGIN}/reference/errors`,
      snippet: 'Every code and what to do.',
      system: null,
      section: '## Error codes\n\nSwitch on `code`, never on `message`.',
    },
    {
      kind: 'reference',
      title: 'Device endpoints',
      path: ['Reference', 'Device endpoints'],
      url: `${DOCS_ORIGIN}/reference/devices`,
      snippet: 'List and read the paired devices.',
      system: null,
      section: null,
    },
    {
      kind: 'action',
      title: 'createNote',
      path: ['Example ERP', 'createNote'],
      url: `${DOCS_ORIGIN}/systems/example-erp/createNote`,
      snippet: 'Creates a note on a customer.',
      system: 'example-erp',
      section: null,
      action: { system: 'example-erp', name: 'createNote', method: 'POST' },
    },
    {
      kind: 'guide',
      title: 'Notes in Other ERP',
      path: ['Guides', 'Notes in Other ERP'],
      url: `${DOCS_ORIGIN}/guides/other-erp-notes`,
      snippet: 'Notes work differently here.',
      system: 'other-erp',
      section: '## Notes in Other ERP\n\nA note needs an open case.',
    },
  ],
  docsActions: {
    // The real shape: a heading, a blank line, the page link, then the sections.
    'example-erp/searchCustomers': `# searchCustomers\n\nPage: ${DOCS_ORIGIN}/systems/example-erp/searchCustomers\n\nFinds customers by name.\n\n## Inputs\n\nField \`limit\`.`,
    'example-erp/createNote': `# createNote\n\nPage: ${DOCS_ORIGIN}/systems/example-erp/createNote\n\nCreates a note on a customer.`,
  },
})

/**
 * One row of `GET /partner/webhook-event-types`, in the shape the API answers (read from staging,
 * keys and types only, 2026-11-20); the values are invented.
 */
type EventTypeRow = {
  type: string
  system: string
  object: string
  label: string
  description: string
  readAction: string
  keys: Record<string, string>
  example: {
    id: string
    type: string
    system: string
    deviceId: string
    occurredAt: string
    data: Record<string, number>
  }
  headers: Record<'webhook-id' | 'webhook-timestamp' | 'webhook-signature', string>
}

export const eventTypeRow = (type: string): EventTypeRow => ({
  type,
  system: 'example-erp',
  object: 'customer',
  label: `Customer ${type.split('.')[1] ?? ''}`.trim(),
  description: 'A customer record changed in the example ERP.',
  readAction: 'getCustomer',
  keys: { customerId: 'The customer the change is about.' },
  example: {
    id: 'msg_2f6a1c9e0b7d4e3a8c5f1b2d',
    type,
    system: 'example-erp',
    deviceId: '9a1c2e3f-4b5d-4e6f-8a7b-1c2d3e4f5a6b',
    occurredAt: '2026-11-20T08:00:00.000Z',
    data: { customerId: 4712 },
  },
  headers: {
    'webhook-id': 'msg_2f6a1c9e0b7d4e3a8c5f1b2d',
    'webhook-timestamp': '1795161600',
    'webhook-signature': 'v1,<base64 HMAC-SHA256 of id.timestamp.body>',
  },
})

export type FakeApi = {
  url: string
  state: FakeState
  requests: RecordedRequest[]
  close: () => Promise<void>
}

export const DEVICE_ID = '450c3f0e-7a1b-4c2d-9e8f-1a2b3c4d5e6f'
export const OTHER_DEVICE_ID = '9d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6'
export const WEBHOOK_ID = '5b0c8a2e-91d4-4f3a-a6c7-3e8d1f2b4a90'
export const KEY_ID = 'k_6a2b9c1d-3e4f-4a5b-8c6d-7e8f9a0b1c2d'

type Device = components['schemas']['PartnerDevice']
type DeviceFixture = Pick<Partial<Device>, 'pairedAt'> & Record<string, unknown>
type LegacyDeviceFixture = Record<string, unknown> & { claimedAt: DeviceFixture['pairedAt'] }

export const PAIRED_AT = '2026-10-01T09:00:00.000Z'

export const EXAMPLE_DEVICE_SYSTEM: Device['systems'][number] = {
  system: 'example-erp',
  version: '25.3',
  status: 'running',
  versionIssue: null,
  access: 'ok',
  accessLastCheckedAt: null,
  lockedActions: null,
  actions: [],
  reportedAt: PAIRED_AT,
}

export const fakeDevice = (overrides: Partial<Device> = {}): Device => ({
  id: DEVICE_ID,
  label: null,
  hostname: 'demo-pc',
  os: 'windows',
  clientVersion: null,
  timeZone: 'Europe/Berlin',
  status: 'connected',
  lastSeenAt: null,
  lastKnownAt: null,
  pairedAt: PAIRED_AT,
  outdated: false,
  systems: [],
  ...overrides,
})

export const defaultState = (): FakeState => ({
  orgs: [
    { slug: 'muster-it', name: 'Muster IT', role: 'org:admin' },
    { slug: 'beispiel-handel', name: 'Beispiel Handel GmbH', role: 'org:member' },
  ],
  signInId: 'cli_signin_1',
  signInSecret: ['si', 'CANARYsignin0123456789abcdef'].join('_'),
  keyValue: ['ddk', 'test', 'CANARYkey0123456789abcdefghij0123456789abcd'].join('_'),
  user: { firstName: 'Anna', email: 'anna.mueller@muster-it.example' },
  devices: [],
  deviceTimestamp: 'pairedAt',
  incidents: [],
  pageSize: 500,
  loginPolls: ['approved'],
  keyPolls: ['approved'],
  headers: {},
  forced: {},
  cliKeys: [],
  revokedKeys: [],
  revokedCliKeys: [],
  keyRequestExpiresInMs: 10 * 60 * 1000,
  keysHandedOut: 0,
  webhookSecret: ['whsec', 'CANARY+secret/0123456789abcdefghijkl'].join('_'),
  eventTypes: [eventTypeRow('customer.created'), eventTypeRow('customer.updated')],
  webhooks: [],
  ...docsFixtures(),
})

const respond = (
  res: import('node:http').ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string>,
): void => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers })
  res.end(JSON.stringify(body))
}

const fail = (
  code: string,
  message: string,
): { error: { code: string; message: string; requestId: string } } => ({
  error: { code, message, requestId: '0b8f6a3e-7c1d-4e52-9a14-5d2c8e9f1a70' },
})

const compareVersions = (a: string, b: string): number => {
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export const startFakeApi = async (overrides: Partial<FakeState> = {}): Promise<FakeApi> => {
  const state: FakeState = { ...defaultState(), ...overrides }
  const deviceResponse = (device: DeviceFixture): DeviceFixture | LegacyDeviceFixture => {
    if (state.deviceTimestamp === 'pairedAt') return device
    const { pairedAt, ...record } = device
    return { ...record, claimedAt: pairedAt } satisfies LegacyDeviceFixture
  }
  const requests: RecordedRequest[] = []
  const collected = new Set<string>()
  const calls = { login: 0, key: 0, keyRequests: 0 }
  const nextStatus = (kind: 'login' | 'key'): string => {
    const list = kind === 'login' ? state.loginPolls : state.keyPolls
    const index = Math.min(calls[kind], list.length - 1)
    calls[kind] += 1
    return list[index] ?? 'pending'
  }

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      let body: unknown
      try {
        body = raw === '' ? undefined : JSON.parse(raw)
      } catch {
        body = raw
      }
      const path = req.url ?? '/'
      const method = req.method ?? 'GET'
      requests.push({ method, path, headers: req.headers, body })
      const send = (status: number, payload: unknown): void =>
        respond(res, status, payload, state.headers)

      const route = path.split('?')[0]
      const forced = state.forced[`${method} ${path}`] ?? state.forced[`${method} ${route}`]
      if (forced) return send(forced.status, forced.body)

      const version = String(req.headers['x-deepdock-cli'] ?? '')
      if (!version || compareVersions(version, '0.1.0') < 0) {
        return send(
          426,
          fail('cli_outdated', `This CLI (${version}) is older than the API accepts.`),
        )
      }

      const isPublic = path.startsWith('/public/')
      if (!isPublic && req.headers.authorization !== `Bearer ${state.signInSecret}`) {
        return send(401, fail('unauthenticated', 'Sign in.'))
      }
      const orgSlug = String(req.headers['x-deepdock-org'] ?? '')
      const org = state.orgs.find((candidate) => candidate.slug === orgSlug)
      const needsOrg =
        path.startsWith('/partner/') &&
        path !== '/partner/organisations' &&
        !path.startsWith('/partner/cli-keys')
      if (needsOrg && !org)
        return send(403, fail('organisation_required', 'Choose an organisation.'))
      const isAdmin = org?.role === 'org:admin'
      const record =
        typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}

      if (method === 'POST' && path === '/public/cli/logins') {
        collected.delete('login')
        calls.login = 0
        return send(201, {
          data: {
            requestId: '3c9d0e1a-5b6c-4d7e-8f90-a1b2c3d4e5f6',
            approveUrl: `http://${req.headers.host}/cli?request=3c9d0e1a-5b6c-4d7e-8f90-a1b2c3d4e5f6`,
            pollSecret: 'poll-login-secret',
            expiresAt: new Date(Date.now() + state.keyRequestExpiresInMs).toISOString(),
          },
        })
      }
      const isPoll = method === 'POST' && path.endsWith('/poll')
      if (isPoll && state.pollFailures && state.pollFailures.count > 0) {
        state.pollFailures.count -= 1
        if (state.pollFailures.retryAfter)
          res.setHeader('retry-after', state.pollFailures.retryAfter)
        return send(state.pollFailures.status, fail(state.pollFailures.code, 'Slow down.'))
      }
      if (method === 'POST' && path === '/public/cli/logins/poll') {
        if (collected.has('login')) return send(404, fail('not_found', 'Unknown request.'))
        const status = nextStatus('login')
        if (status !== 'approved') return send(200, { data: { status } })
        collected.add('login')
        return send(200, {
          data: {
            status,
            id: state.signInId,
            key: state.signInSecret,
            expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
            user: state.user,
            organisations: state.orgs,
            environment: 'test',
          },
        })
      }
      if (method === 'GET' && path === '/partner/organisations')
        return send(200, { data: state.orgs })
      if (method === 'GET' && path === '/partner/cli-keys')
        return send(200, { data: state.cliKeys })
      const cliKeyMatch = /^\/partner\/cli-keys\/(.+)$/.exec(path)
      if (method === 'DELETE' && cliKeyMatch) {
        const id = decodeURIComponent(cliKeyMatch[1] ?? '')
        state.revokedCliKeys.push(id)
        return send(200, { data: { id, revokedAt: new Date().toISOString() } })
      }
      if (method === 'GET' && path === '/partner/systems') {
        return send(200, {
          data: [
            {
              system: 'example-erp',
              label: 'Example ERP',
              actions: [
                { name: 'searchCustomers', kind: 'read', operation: 'read', method: 'POST' },
                { name: 'createNote', kind: 'write', operation: 'create', method: 'POST' },
              ],
            },
          ],
        })
      }
      const openapiMatch = /^\/partner\/systems\/([^/]+)\/openapi\.json$/.exec(path)
      if (method === 'GET' && openapiMatch) {
        return send(200, {
          data: { openapi: '3.1.0', info: { title: openapiMatch[1], version: '1' } },
        })
      }
      if (method === 'GET' && route === '/partner/docs/search') {
        const query = new URL(path, 'http://x').searchParams
        const limit = Number(query.get('limit') ?? 10)
        if (!query.get('q') || !Number.isInteger(limit) || limit < 1 || limit > 60)
          return send(422, fail('invalid_input', 'q is required and limit is 1 to 60.'))
        return send(200, { data: { results: state.docsHits.slice(0, limit) } })
      }
      const docsActionMatch = /^\/partner\/docs\/actions\/([^/]+)\/([^/]+)$/.exec(path)
      if (method === 'GET' && docsActionMatch) {
        const system = decodeURIComponent(docsActionMatch[1] ?? '')
        const action = decodeURIComponent(docsActionMatch[2] ?? '')
        const markdown = state.docsActions[`${system}/${action}`]
        if (markdown === undefined) return send(404, fail('not_found', 'No such action.'))
        return send(200, {
          data: { system, action, url: `${DOCS_ORIGIN}/systems/${system}/${action}`, markdown },
        })
      }
      const paged = (rows: unknown[]): void => {
        const query = new URL(path, 'http://x').searchParams
        const start = Number(query.get('cursor') ?? 0)
        const size = Math.min(Number(query.get('limit') ?? 100), state.pageSize)
        const end = start + size
        send(200, {
          data: rows.slice(start, end),
          nextCursor: end < rows.length ? String(end) : null,
        })
      }
      if (method === 'GET' && route === '/partner/devices')
        return paged(state.devices.map(deviceResponse))
      if (method === 'POST' && path === '/partner/devices') {
        if (record.code !== 'K7Q-4MX')
          return send(
            404,
            fail(
              'pairing_code_invalid',
              'The pairing code is unknown, expired, already used, or its device is offline.',
            ),
          )
        const device = fakeDevice({
          label: typeof record.label === 'string' ? record.label : null,
          systems: [EXAMPLE_DEVICE_SYSTEM],
        })
        state.devices.push(device)
        return send(201, { data: deviceResponse(device) })
      }
      const deviceMatch =
        /^\/partner\/devices\/([^/]+)(?:\/(systems)(?:\/([^/]+)\/actions)?)?$/.exec(path)
      if (deviceMatch) {
        const [, id, systems, system] = deviceMatch
        if (method === 'PATCH') {
          const device = state.devices.find((device) => device.id === id)
          if (!device) return send(404, fail('device_not_found', 'no such device'))
          return send(200, { data: deviceResponse({ ...device, label: record.label }) })
        }
        if (method === 'DELETE') {
          if (!isAdmin) return send(403, fail('forbidden', 'Only an admin can do this.'))
          return send(200, { data: { id, released: true } })
        }
        if (method === 'GET' && systems && !system) {
          if (id === OTHER_DEVICE_ID)
            return send(
              503,
              fail(
                'device_offline',
                'The device is not connected or did not answer within 20 seconds.',
              ),
            )
          return send(200, {
            data: [
              {
                system: 'example-erp',
                version: '25.3',
                status: 'running',
                reportedAt: '2026-10-20T08:15:00Z',
                actions: [
                  { action: 'searchCustomers', available: true, reason: null },
                  {
                    action: 'createNote',
                    available: false,
                    reason: 'action_paused',
                    pause: { reason: 'structure_changed', pausedAt: '2026-10-20T08:12:00Z' },
                  },
                  { action: 'updateNote', available: false, reason: 'device_outdated' },
                  { action: 'deleteNote', available: null, reason: null },
                ],
              },
            ],
          })
        }
        if (method === 'GET' && system) {
          return send(200, {
            data: {
              actions: [
                {
                  name: 'searchCustomers',
                  operation: 'read',
                  method: 'POST',
                  description:
                    'Finds customers whose last name starts with lastName. Matching ignores case.\n\nRefusals:\n- invalid_input: lastName is empty',
                  input: {
                    type: 'object',
                    properties: { lastName: { type: 'string' } },
                    required: ['lastName'],
                  },
                },
                {
                  name: 'createNote',
                  operation: 'create',
                  method: 'POST',
                  input: {
                    type: 'object',
                    properties: { text: { type: 'string' }, orderNumber: { type: 'string' } },
                    required: ['text'],
                  },
                },
              ],
            },
          })
        }
      }
      if (method === 'GET' && route === '/partner/incidents') return paged(state.incidents)
      if (method === 'GET' && path === '/partner/keys') {
        return send(200, {
          data: [
            {
              id: KEY_ID,
              name: 'myapp dev',
              keyPrefix: 'CANARYke',
              expiresAt: '2026-11-20T14:01:10Z',
            },
          ],
        })
      }
      if (method === 'POST' && path === '/partner/key-requests') {
        if (!isAdmin) return send(403, fail('forbidden', 'Only an admin can do this.'))
        if (record.name === 'taken')
          return send(409, fail('conflict', 'A key with this name exists.'))
        calls.keyRequests += 1
        const requestId = `7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f${(0x4a00 + calls.keyRequests).toString(16)}`
        return send(201, {
          data: {
            requestId,
            approveUrl: `http://${req.headers.host}/cli?request=${requestId}`,
            pollSecret: 'poll-key-secret',
            expiresAt: new Date(Date.now() + state.keyRequestExpiresInMs).toISOString(),
            keyExpiresAt: record.expiresAt,
          },
        })
      }
      if (method === 'POST' && path === '/partner/key-requests/poll') {
        const status = nextStatus('key')
        if (status !== 'approved') return send(200, { data: { status } })
        state.keysHandedOut += 1
        return send(200, {
          data: {
            status,
            key: {
              id: KEY_ID,
              name: 'myapp dev',
              keyPrefix: state.keyValue.slice(9, 17),
              key: state.keyValue,
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
            },
          },
        })
      }
      const keyMatch = /^\/partner\/keys\/(.+)$/.exec(path)
      if (method === 'DELETE' && keyMatch) {
        if (!isAdmin) return send(403, fail('forbidden', 'Only an admin can do this.'))
        const id = decodeURIComponent(keyMatch[1] ?? '')
        state.revokedKeys.push(id)
        return send(200, { data: { id, revokedAt: '2026-10-21T15:20:44Z' } })
      }
      const isWebhookRoute =
        path === '/partner/webhook-event-types' || path.startsWith('/partner/webhooks')
      const needsAdmin =
        path.startsWith('/partner/webhooks') && (method !== 'GET' || path.endsWith('/secret'))
      // The role comes first, then availability, as the API orders them: a member still gets the
      // role's 403 on an admin route, and 404 only where the role allows the call.
      if (needsAdmin && !isAdmin) return send(403, fail('forbidden', 'Only an admin can do this.'))
      if (isWebhookRoute && state.eventTypes.length === 0)
        return send(404, fail('not_found', 'no such route'))
      if (method === 'GET' && path === '/partner/webhook-event-types')
        return send(200, { data: state.eventTypes, nextCursor: null })
      if (method === 'GET' && path === '/partner/webhooks')
        return send(200, { data: state.webhooks, nextCursor: null })
      // The API's `webhookFindings`: the URL rule, and a type outside the assigned catalogue is `eventTypes[<index>]`.
      const findings = (): { field: string; message: string }[] => {
        const assigned = new Set(state.eventTypes.map((entry) => entry.type))
        const types: unknown[] = Array.isArray(record.eventTypes) ? record.eventTypes : []
        const url =
          typeof record.url === 'string' && !record.url.startsWith('https://')
            ? [{ field: 'url', message: 'must start with https://' }]
            : []
        return [
          ...url,
          ...types.flatMap((type, index) =>
            typeof type === 'string' && assigned.has(type)
              ? []
              : [{ field: `eventTypes[${index}]`, message: 'is not an event type' }],
          ),
        ]
      }
      const refusal = (fields: { field: string; message: string }[]): unknown => ({
        error: {
          ...fail(
            'invalid_input',
            `input ${fields.map((f) => `${f.field} ${f.message}`).join('; ')}`,
          ).error,
          fields,
        },
      })
      if (method === 'POST' && path === '/partner/webhooks') {
        if (findings().length > 0) return send(422, refusal(findings()))
        const webhook = {
          id: WEBHOOK_ID,
          url: record.url,
          description: record.description ?? '',
          eventTypes: record.eventTypes,
          status: 'active',
        }
        state.webhooks.push(webhook)
        return send(201, { data: webhook })
      }
      const webhookMatch = /^\/partner\/webhooks\/([^/]+)(\/[a-z/]+)?$/.exec(path)
      if (webhookMatch) {
        const [, id, tail = ''] = webhookMatch
        const webhook = state.webhooks.find((row) => row.id === id)
        if (!webhook) return send(404, fail('not_found', 'no such webhook'))
        if (method === 'GET' && tail === '') return send(200, { data: webhook })
        if (method === 'PATCH') {
          if (findings().length > 0) return send(422, refusal(findings()))
          return send(200, { data: Object.assign(webhook, record) })
        }
        if (method === 'DELETE') {
          state.webhooks.splice(state.webhooks.indexOf(webhook), 1)
          return send(200, { data: { id, deleted: true } })
        }
        if (method === 'POST' && (tail === '/disable' || tail === '/enable')) {
          webhook.status = tail === '/enable' ? 'active' : 'disabled'
          return send(200, { data: webhook })
        }
        if (method === 'GET' && tail === '/secret')
          return send(200, {
            data: {
              secret: state.webhookSecret,
              createdAt: '2026-11-16T10:00:00Z',
              previousExpiresAt: null,
            },
          })
        if (method === 'POST' && tail === '/secret/rotate')
          return send(200, {
            data: { createdAt: '2026-11-16T11:00:00Z', previousExpiresAt: '2026-11-17T11:00:00Z' },
          })
        if (method === 'POST' && tail === '/test') {
          if (webhook.status === 'disabled')
            return send(409, fail('webhook_disabled', 'this endpoint is paused'))
          return send(200, {
            data: {
              test: true,
              stored: false,
              message: { id: 'msg_test', type: record.type },
              attempt: {
                number: 1,
                at: '2026-11-16T10:05:00Z',
                outcome: 'http_error',
                statusCode: 500,
                durationMs: 42,
                responseBody: 'receiver says no',
              },
            },
          })
        }
      }
      return send(404, fail('not_found', `No route ${method} ${path}.`))
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}
