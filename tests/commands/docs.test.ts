import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOCS_ORIGIN, type DocsHit, type FakeApi, startFakeApi } from '../fakeApi.ts'
import { errorDocOf, execute, makeSandbox, type Sandbox, signInWith } from '../harness.ts'

let api: FakeApi
let box: Sandbox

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

const docs = (argv: string[], tty = false): ReturnType<typeof execute> =>
  execute(box, ['docs', ...argv], { baseUrl: api.url, tty })

const docsRequests = (): string[] =>
  api.requests.filter((request) => request.path.startsWith('/partner/docs')).map((r) => r.path)

const guide = (title: string, section: string, system: string | null = null): DocsHit => ({
  kind: 'guide',
  title,
  path: ['Guides', title],
  url: `${DOCS_ORIGIN}/guides/${title.toLowerCase().replaceAll(' ', '-')}`,
  snippet: `About ${title}.`,
  system,
  section,
})

const actionHit = (name: string, system = 'example-erp'): DocsHit => ({
  kind: 'action',
  title: name,
  path: [system, name],
  url: `${DOCS_ORIGIN}/systems/${system}/${name}`,
  snippet: `About ${name}.`,
  system,
  section: null,
  action: { system, name, method: 'POST' },
})

// Four characters make one token, so `tokens * 4` characters fill a budget exactly.
const textOf = (tokens: number): string => 'x'.repeat(tokens * 4)

describe('docs', () => {
  it('merges the hits into entries in rank order and prints Markdown', async () => {
    const outcome = await docs(['how', 'do', 'I', 'page'])
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toBe(
      [
        [
          `Source: ${DOCS_ORIGIN}/guides/paging`,
          '',
          '## Paging a read',
          '',
          'Send `limit` and `cursor` in the body.',
        ],
        [
          `Source: ${DOCS_ORIGIN}/systems/example-erp/searchCustomers`,
          '',
          '# searchCustomers',
          '',
          'Finds customers by name.',
          '',
          '## Inputs',
          '',
          'Field `limit`.',
        ],
        [
          `Source: ${DOCS_ORIGIN}/reference/errors`,
          '',
          '## Error codes',
          '',
          'Switch on `code`, never on `message`.',
        ],
        [
          '## Device endpoints',
          `Source: ${DOCS_ORIGIN}/reference/devices`,
          '',
          'List and read the paired devices.',
        ],
        [
          `Source: ${DOCS_ORIGIN}/systems/example-erp/createNote`,
          '',
          '# createNote',
          '',
          'Creates a note on a customer.',
        ],
        [
          `Source: ${DOCS_ORIGIN}/guides/other-erp-notes`,
          '',
          '## Notes in Other ERP',
          '',
          'A note needs an open case.',
        ],
      ]
        .map((block) => block.join('\n'))
        .join('\n\n---\n\n')
        .concat('\n'),
    )
    expect(outcome.stdout).not.toContain('Page:')
    expect(outcome.stderr).toContain('muster-it')
    expect(docsRequests()[0]).toBe('/partner/docs/search?q=how+do+I+page&limit=20')
  })

  it('prints the same Markdown on a terminal', async () => {
    const piped = await docs(['page'])
    const terminal = await docs(['page'], true)
    expect(terminal.stdout).toBe(piped.stdout)
  })

  it('keeps only the hits of --system', async () => {
    const outcome = await docs(['notes', '--system', 'example-erp', '--json'])
    const titles = JSON.parse(outcome.stdout).data.sections.map((s: { title: string }) => s.title)
    expect(titles).toEqual(['example-erp searchCustomers', 'example-erp createNote'])
  })

  it('asks the search for 60 hits with --system and for 20 without', async () => {
    await docs(['notes', '--system', 'example-erp'])
    await docs(['notes'])
    expect(docsRequests().filter((path) => path.startsWith('/partner/docs/search'))).toEqual([
      '/partner/docs/search?q=notes&limit=60',
      '/partner/docs/search?q=notes&limit=20',
    ])
  })

  it('filters an action hit without a system by the system of its action', async () => {
    api.state.docsHits = [
      { ...actionHit('createNote'), system: null },
      { ...actionHit('createNote', 'other-erp'), system: null },
    ]
    const outcome = await docs(['notes', '--system', 'example-erp', '--json'])
    expect(JSON.parse(outcome.stdout).data.sections).toMatchObject([
      { title: 'example-erp createNote', system: 'example-erp' },
    ])
  })

  it('removes escape and carriage-return characters and keeps line breaks', async () => {
    api.state.docsHits = [guide('Ansi', 'Line one\u001b[2J\r\nLine two')]
    const outcome = await docs(['ansi', '--json'])
    expect(JSON.parse(outcome.stdout).data.sections[0].text).toBe('Line one[2J\nLine two')
    expect(outcome.stdout).not.toContain('\\u001b')
  })

  it('falls back to the snippet for an empty section', async () => {
    api.state.docsHits = [guide('Empty', '')]
    const outcome = await docs(['empty', '--json'])
    expect(JSON.parse(outcome.stdout).data.sections[0].text).toBe('About Empty.')
  })

  it('answers --json as query and sections with the request id', async () => {
    api.state.headers['x-request-id'] = 'req-docs-1'
    const outcome = await docs(['page', 'a', 'read', '--json'])
    const document = JSON.parse(outcome.stdout)
    expect(document.meta).toEqual({
      org: { slug: 'muster-it', name: 'Muster IT' },
      requestId: 'req-docs-1',
    })
    expect(document.data.query).toBe('page a read')
    expect(document.data.sections).toHaveLength(6)
    expect(document.data.sections[0]).toEqual({
      kind: 'guide',
      title: 'Paging a read',
      url: `${DOCS_ORIGIN}/guides/paging`,
      system: null,
      text: '## Paging a read\n\nSend `limit` and `cursor` in the body.',
    })
    expect(document.data.sections[1]).toEqual({
      kind: 'action',
      title: 'example-erp searchCustomers',
      url: `${DOCS_ORIGIN}/systems/example-erp/searchCustomers`,
      system: 'example-erp',
      text: '# searchCustomers\n\nFinds customers by name.\n\n## Inputs\n\nField `limit`.',
      page: true,
    })
  })

  it('cuts a first entry at the last line break that leaves room for its header and the marker', async () => {
    const line = 'x'.repeat(50)
    api.state.docsHits = [guide('Long section', Array.from({ length: 60 }, () => line).join('\n'))]
    const outcome = await docs(['long', '--tokens', '200', '--json'])
    const { sections } = JSON.parse(outcome.stdout).data
    expect(sections).toHaveLength(1)
    // 200 tokens are 800 characters. The header takes 71, the marker line 22, so 707 remain: 13 whole
    // lines of 51 characters with their break (without the marker's 22 it would be 14).
    const text: string = sections[0].text
    expect(text).toBe(`${Array.from({ length: 13 }, () => line).join('\n')}\n[cut at --tokens 200]`)
    expect(`## Long section\nSource: ${sections[0].url}\n\n${text}`.length).toBeLessThanOrEqual(800)
  })

  it('counts headers and separators against --tokens, not only the texts', async () => {
    // The texts alone are 250 + 350 = 600 tokens; with their headers and the separator they are 631.
    api.state.docsHits = [guide('First', textOf(250)), guide('Second', textOf(350))]
    const outcome = await docs(['q', '--tokens', '600', '--json'])
    const titles = JSON.parse(outcome.stdout).data.sections.map((s: { title: string }) => s.title)
    expect(titles).toEqual(['First'])
  })

  it('keeps the title line above a text that starts with a hash but is not a heading', async () => {
    api.state.docsHits = [guide('Tags', '#hashtag is a tag')]
    const outcome = await docs(['tags'])
    expect(outcome.stdout).toBe(
      `## Tags\nSource: ${DOCS_ORIGIN}/guides/tags\n\n#hashtag is a tag\n`,
    )
  })

  it('stops at the first later entry that does not fit, even if a smaller one follows', async () => {
    api.state.docsHits = [
      guide('First', textOf(250)),
      guide('Second', textOf(500)),
      guide('Third', 'Tiny.'),
    ]
    const outcome = await docs(['q', '--tokens', '600', '--json'])
    const titles = JSON.parse(outcome.stdout).data.sections.map((s: { title: string }) => s.title)
    expect(titles).toEqual(['First'])
  })

  it('keeps every entry that fits within --tokens', async () => {
    api.state.docsHits = [guide('First', textOf(250)), guide('Second', textOf(350))]
    const outcome = await docs(['q', '--tokens', '700', '--json'])
    const titles = JSON.parse(outcome.stdout).data.sections.map((s: { title: string }) => s.title)
    expect(titles).toEqual(['First', 'Second'])
  })

  it('reads an action page only for an entry it can still show', async () => {
    api.state.docsHits = [guide('Full', textOf(800)), actionHit('createNote')]
    await docs(['q', '--tokens', '800'])
    expect(docsRequests()).toEqual(['/partner/docs/search?q=q&limit=20'])
  })

  it('reads the page of an entry that turns out not to fit, and no later one', async () => {
    api.state.docsHits = [
      guide('Small', textOf(100)),
      actionHit('createNote'),
      actionHit('searchCustomers'),
    ]
    api.state.docsActions['example-erp/createNote'] = textOf(1000)
    const outcome = await docs(['q', '--tokens', '500', '--json'])
    const titles = JSON.parse(outcome.stdout).data.sections.map((s: { title: string }) => s.title)
    expect(titles).toEqual(['Small'])
    expect(docsRequests()).toEqual([
      '/partner/docs/search?q=q&limit=20',
      '/partner/docs/actions/example-erp/createNote',
    ])
  })

  it('shows the hit text, says so on stderr and marks the section when the action page is gone', async () => {
    api.state.docsHits = [
      {
        ...actionHit('gone'),
        url: `${DOCS_ORIGIN}/systems/example-erp/gone#limit`,
        field: { name: 'limit', path: 'limit', role: 'input', type: 'integer', required: false },
      },
    ]
    const outcome = await docs(['gone', '--json'])
    expect(outcome.code).toBe(0)
    expect(outcome.stderr).toContain(
      'Warning: the page of example-erp/gone was not found; showing the search snippet only.',
    )
    expect(JSON.parse(outcome.stdout).data.sections).toEqual([
      {
        kind: 'action',
        title: 'example-erp gone',
        url: `${DOCS_ORIGIN}/systems/example-erp/gone`,
        system: 'example-erp',
        text: 'About gone.',
        page: false,
      },
    ])
    const human = await docs(['gone'])
    expect(human.stdout).toContain(`Source: ${DOCS_ORIGIN}/systems/example-erp/gone\n`)
  })

  it('writes no control character of an action name to stderr', async () => {
    api.state.docsHits = [actionHit('bad\u001b[2Jname')]
    const outcome = await docs(['bad', '--json'])
    expect(outcome.code).toBe(0)
    expect(outcome.stderr).toContain('the page of example-erp/bad[2Jname was not found')
    expect(outcome.stderr).not.toContain('\u001b')
  })

  it('says so and exits 0 when nothing matches', async () => {
    api.state.docsHits = []
    const outcome = await docs(['nothing', 'here'])
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toBe('No docs match "nothing here".\n')
    const json = await docs(['nothing', 'here', '--json'])
    expect(JSON.parse(json.stdout).data).toEqual({ query: 'nothing here', sections: [] })
  })

  it('accepts the budget bounds', async () => {
    expect((await docs(['page', '--tokens', '200'])).code).toBe(0)
    expect((await docs(['page', '--tokens', '20000'])).code).toBe(0)
  })

  it('refuses a blank question, a bad --tokens and a bad --system before any request', async () => {
    const bad = [
      [],
      [''],
      ['  '],
      ['page', '--tokens', '199'],
      ['page', '--tokens', '20001'],
      ['page', '--tokens', 'many'],
      ['page', '--tokens', '1.5'],
      ['page', '--system', 'not a system'],
    ]
    for (const argv of bad) {
      const outcome = await docs(argv)
      expect(outcome.code, argv.join(' ')).toBe(1)
      expect(errorDocOf(outcome.stderr).error.code).toBe('invalid_usage')
    }
    expect(docsRequests()).toEqual([])
  })

  it('answers the API refusal of a request with its code and exit code', async () => {
    api.state.forced['GET /partner/docs/search?q=page&limit=20'] = {
      status: 422,
      body: { error: { code: 'invalid_input', message: 'q is too long.' } },
    }
    const outcome = await docs(['page'])
    expect(outcome.code).toBe(2)
    expect(errorDocOf(outcome.stderr).error.code).toBe('invalid_input')
  })
})

describe('docs action', () => {
  it('prints the contract as bare Markdown', async () => {
    const outcome = await docs(['action', 'example-erp/searchCustomers'])
    expect(outcome.code).toBe(0)
    expect(outcome.stdout).toBe(
      `# searchCustomers\n\nPage: ${DOCS_ORIGIN}/systems/example-erp/searchCustomers\n\nFinds customers by name.\n\n## Inputs\n\nField \`limit\`.\n`,
    )
    expect(docsRequests()).toEqual(['/partner/docs/actions/example-erp/searchCustomers'])
  })

  it('prints the API data under --json', async () => {
    const outcome = await docs(['action', 'example-erp/createNote', '--json'])
    expect(JSON.parse(outcome.stdout).data).toEqual({
      system: 'example-erp',
      action: 'createNote',
      url: `${DOCS_ORIGIN}/systems/example-erp/createNote`,
      markdown: `# createNote\n\nPage: ${DOCS_ORIGIN}/systems/example-erp/createNote\n\nCreates a note on a customer.`,
    })
  })

  it('treats a question that starts with another word as a search', async () => {
    const outcome = await docs(['actions', 'for', 'notes'])
    expect(outcome.code).toBe(0)
    expect(docsRequests()[0]).toBe('/partner/docs/search?q=actions+for+notes&limit=20')
  })

  it('answers the normal error document and exit code for an action that is not there', async () => {
    const outcome = await docs(['action', 'example-erp/missing'])
    expect(outcome.code).toBe(2)
    expect(outcome.stdout).toBe('')
    const document = errorDocOf(outcome.stderr)
    expect(document.error.code).toBe('not_found')
    expect(document.error.message).toBe(
      'The action example-erp/missing is not assigned to this organisation or does not exist.',
    )
    expect(document.meta.hint).toContain('deepdock systems list')
  })

  it('refuses anything that is not <system>/<action> before any request', async () => {
    for (const target of [
      'searchCustomers',
      'example-erp/',
      '/searchCustomers',
      'example-erp/1create',
      'example-erp/create-note',
      'example-erp/a/b',
      'bad system/createNote',
    ]) {
      const outcome = await docs(['action', target])
      expect(outcome.code, target).toBe(1)
      expect(errorDocOf(outcome.stderr).error.code).toBe('invalid_usage')
    }
    expect(docsRequests()).toEqual([])
  })
})
