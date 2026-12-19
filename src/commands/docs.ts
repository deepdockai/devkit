import type { Command } from '@commander-js/extra-typings'
import { systemArg } from '../args.ts'
import { CliError, usageError } from '../api/errors.ts'
import { parseAnswer } from '../api/schemas.ts'
import type { Ctx, Result } from '../context.ts'
import { stripControl, stripControlKeepLines } from '../output/human.ts'
import type { Run } from '../program.ts'

const DEFAULT_TOKENS = 4000
const MIN_TOKENS = 200
const MAX_TOKENS = 20000
// A system filter drops hits after the search, so it asks for the most the API gives.
const SEARCH_LIMIT = 20
const SEARCH_LIMIT_FOR_SYSTEM = 60
const ACTION_NAME = /^[A-Za-z][A-Za-z0-9]{0,99}$/

type Entry = {
  kind: string
  title: string
  url: string
  system: string | null
  /** The text the search already carries; an action entry has none and fetches its page. */
  text: string
  action?: { system: string; name: string }
}

type Section = {
  kind: string
  title: string
  url: string
  system: string | null
  text: string
  /** Action sections only: whether the action's page was read (`false`: the search text stands in). */
  page?: boolean
}

// A rough size: one token is about four characters.
const estimateTokens = (text: string): number => Math.ceil(text.length / 4)

const tokensArg = (value: string | undefined): number => {
  if (value === undefined) return DEFAULT_TOKENS
  const tokens = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!(tokens >= MIN_TOKENS && tokens <= MAX_TOKENS)) {
    throw usageError(
      `"${value}" is not a token budget.`,
      `Use a whole number from ${MIN_TOKENS} to ${MAX_TOKENS}, for example --tokens 2000.`,
    )
  }
  return tokens
}

const NOT_ASSIGNED_HINT = 'List what is assigned with `deepdock systems list`.'

const fetchAction = async (
  ctx: Ctx,
  system: string,
  name: string,
): Promise<{
  page: { url: string; markdown: string }
  /** The API's `data`, unchanged. */
  raw: unknown
  requestId: string | undefined
}> => {
  try {
    const response = await ctx.callInOrg({
      method: 'GET',
      path: `/partner/docs/actions/${encodeURIComponent(system)}/${encodeURIComponent(name)}`,
    })
    return {
      page: await parseAnswer('docsAction', response.data),
      raw: response.data,
      requestId: response.requestId,
    }
  } catch (error) {
    if (!(error instanceof CliError) || error.code !== 'not_found') throw error
    const message = `The action ${system}/${name} is not assigned to this organisation or does not exist.`
    throw new CliError({
      code: error.code,
      message,
      raw: { ...error.raw, message },
      requestId: error.requestId,
      status: error.status,
      hint: NOT_ASSIGNED_HINT,
    })
  }
}

/** Hits to entries in rank order: one per page, one per action (its field hits fold into it). */
const toEntries = (
  hits: Awaited<ReturnType<typeof parseAnswer<'docsSearch'>>>['results'],
  system: string | undefined,
): Entry[] => {
  const entries = new Map<string, Entry>()
  for (const hit of hits) {
    const hitSystem = hit.system ?? hit.action?.system ?? null
    if (system !== undefined && hitSystem !== system) continue
    const key = hit.action ? `action:${hit.action.system}/${hit.action.name}` : `url:${hit.url}`
    if (entries.has(key)) continue
    entries.set(key, {
      kind: hit.kind,
      title: hit.action ? `${hit.action.system} ${hit.action.name}` : hit.title,
      // A field hit points at an anchor; the section is the whole action.
      url: hit.action ? (hit.url.split('#')[0] ?? hit.url) : hit.url,
      system: hitSystem,
      text: hit.section || hit.snippet,
      action: hit.action,
    })
  }
  return [...entries.values()]
}

const SEPARATOR = '\n\n---\n\n'
const HEADING = /^#{1,6} /
// The real action Markdown: a heading, a blank line, then its own page link.
const PAGE_LINE = /^((?:#{1,6} [^\n]*\n\n)?)Page: [^\n]*\n*/

/** The lines above a section's text: its own heading stands in for the title when it has one. */
const headOf = (section: Section): string =>
  `${HEADING.test(section.text) ? '' : `## ${section.title}\n`}Source: ${section.url}\n\n`

const renderSections = (sections: Section[]): string =>
  sections.map((section) => `${headOf(section)}${section.text}`).join(SEPARATOR)

const cutToBudget = (section: Section, tokens: number): Section => {
  const room = tokens * 4
  if (headOf(section).length + section.text.length <= room) return section
  const marker = `[cut at --tokens ${tokens}]`
  const head = section.text.slice(0, Math.max(0, room - headOf(section).length - marker.length - 1))
  const lineBreak = head.lastIndexOf('\n')
  const kept = (lineBreak > 0 ? head.slice(0, lineBreak) : head).trimEnd()
  return { ...section, text: `${kept}\n${marker}` }
}

/** The entry with its full text: an action entry reads its page, and keeps the hit's text if the page is gone. */
const fill = async (ctx: Ctx, entry: Entry): Promise<Section> => {
  const { action } = entry
  const section = (text: string, url: string, page?: boolean): Section => ({
    kind: entry.kind,
    title: stripControl(entry.title),
    url: stripControl(url),
    system: entry.system,
    text: stripControlKeepLines(text),
    ...(page === undefined ? {} : { page }),
  })
  if (!action) return section(entry.text, entry.url)
  try {
    const { page } = await fetchAction(ctx, action.system, action.name)
    return section(page.markdown.replace(PAGE_LINE, '$1'), page.url, true)
  } catch (error) {
    if (!(error instanceof CliError) || error.code !== 'not_found') throw error
    ctx.note(
      `Warning: the page of ${stripControl(`${action.system}/${action.name}`)} was not found; showing the search snippet only.`,
    )
    return section(entry.text, entry.url, false)
  }
}

/**
 * Fills the budget in rank order, counting the rendered text (headings, links, separators). The
 * first section is always shown, cut if it alone is too long.
 */
const fillBudget = async (ctx: Ctx, entries: Entry[], tokens: number): Promise<Section[]> => {
  const sections: Section[] = []
  for (const entry of entries) {
    // Nothing more can fit, so an action's page is not fetched for it.
    if (sections.length > 0 && estimateTokens(renderSections(sections)) >= tokens) break
    const filled = await fill(ctx, entry)
    if (sections.length === 0) {
      sections.push(cutToBudget(filled, tokens))
      continue
    }
    if (estimateTokens(renderSections([...sections, filled])) > tokens) break
    sections.push(filled)
  }
  return sections
}

export const registerDocs = (program: Command, run: Run): void => {
  const docs = program
    .command('docs')
    .description(
      'Search the partner documentation; `docs action <system>/<action>` prints one action',
    )
    .argument(
      '[question...]',
      'what you need to know, in words; put it in quotes when it starts with the word action',
    )
    .option('--system <system>', 'only sections about this system')
    .option(
      '--tokens <n>',
      `answer at most about this many tokens (${MIN_TOKENS} to ${MAX_TOKENS}, default ${DEFAULT_TOKENS})`,
    )
    .action((words, options, cmd) =>
      run(cmd, async (ctx): Promise<Result> => {
        const question = words.join(' ').trim()
        if (question === '') {
          throw usageError(
            'Ask a question.',
            'For example `deepdock docs "how do I page through a read?"`.',
          )
        }
        const system = options.system === undefined ? undefined : systemArg(options.system)
        const tokens = tokensArg(options.tokens)
        const query = new URLSearchParams({
          q: question,
          limit: String(system === undefined ? SEARCH_LIMIT : SEARCH_LIMIT_FOR_SYSTEM),
        })
        const response = await ctx.callInOrg({
          method: 'GET',
          path: `/partner/docs/search?${query.toString()}`,
        })
        const { results } = await parseAnswer('docsSearch', response.data)
        const sections = await fillBudget(ctx, toEntries(results, system), tokens)
        return {
          data: { query: question, sections },
          meta: { requestId: response.requestId },
          text:
            sections.length === 0
              ? `No docs match "${stripControl(question)}".`
              : renderSections(sections),
          bare: true,
        }
      }),
    )

  docs
    .command('action')
    .description('Print the full contract of one action, as Markdown')
    .argument('<action>', 'the system and the action, as <system>/<action>')
    .action((target, _options, cmd) =>
      run(cmd, async (ctx): Promise<Result> => {
        const [system, name, ...rest] = target.split('/')
        if (system === undefined || name === undefined || rest.length > 0) {
          throw usageError(`"${target}" is not <system>/<action>.`, NOT_ASSIGNED_HINT)
        }
        const systemName = systemArg(system)
        if (!ACTION_NAME.test(name)) {
          throw usageError(`"${name}" is not an action name.`, NOT_ASSIGNED_HINT)
        }
        const { page, raw, requestId } = await fetchAction(ctx, systemName, name)
        return {
          data: raw,
          meta: { requestId },
          text: stripControlKeepLines(page.markdown),
          bare: true,
        }
      }),
    )
}
