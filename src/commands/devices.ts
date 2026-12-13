import type { Command } from '@commander-js/extra-typings'
import { paint } from '../output/styles.ts'
import { usageError } from '../api/errors.ts'
import { deviceIdArg } from '../args.ts'
import type { Ctx, Result } from '../context.ts'
import { confirm } from '../output/confirm.ts'
import {
  DEVICE_SYSTEM_COLUMNS,
  deviceTable,
  field,
  genericView,
  isRecord,
  stripControl,
  systemsLabel,
} from '../output/human.ts'
import type { Run } from '../program.ts'
import { readAllPages } from './pages.ts'

const meta = (requestId: string | undefined): { requestId?: string } =>
  requestId ? { requestId } : {}

const normalizeDevice = (device: unknown): unknown => {
  if (!isRecord(device)) return device
  const { claimedAt, pairedAt = claimedAt, ...record } = device
  return { ...record, pairedAt }
}

const updateNotes = (ctx: Ctx, devices: unknown[]): void => {
  for (const device of devices.filter(isRecord)) {
    const update = field(device, 'updateAvailable')
    if (update) {
      const name = field(device, 'label') || field(device, 'id')
      ctx.note(
        ctx.err(
          'yellow',
          `${stripControl(name)}: update available (client ${stripControl(update)}).`,
        ),
      )
    }
  }
}

const list = async (ctx: Ctx): Promise<Result> => {
  const { items, requestId } = await readAllPages(ctx, '/partner/devices')
  const devices = items.map(normalizeDevice)
  if (devices.length === 0) {
    return {
      data: devices,
      meta: meta(requestId),
      text: 'No devices are paired. Pair one with `deepdock devices pair <code>`.',
    }
  }
  updateNotes(ctx, devices)
  return {
    data: devices,
    meta: meta(requestId),
    text: deviceTable(devices, ctx.rt.now(), ctx.out),
  }
}

const pair = async (ctx: Ctx, code: string, label: string | undefined): Promise<Result> => {
  if (label !== undefined && (label.length < 1 || label.length > 100)) {
    throw usageError('The label must be 1 to 100 characters.')
  }
  if (code.trim() === '') throw usageError('The pairing code is empty.')
  const response = await ctx.callInOrg({
    method: 'POST',
    path: '/partner/devices',
    body: label === undefined ? { code } : { code, label },
  })
  const device = isRecord(response.data) ? response.data : {}
  const id = field(device, 'id')
  const name = field(device, 'label')
  const lines = [
    `${paint(ctx.out, 'success', 'Paired')} device ${id}${name ? ` (${stripControl(name)})` : ''}.`,
  ]
  const status = field(device, 'status')
  if (status) lines.push(`  Status:   ${status}`)
  lines.push(`  Systems:  ${systemsLabel(device)}`)
  lines.push(`Next: \`deepdock devices systems ${id}\` shows its actions.`)
  return {
    data: normalizeDevice(response.data),
    meta: meta(response.requestId),
    text: lines.join('\n'),
  }
}

const rename = async (ctx: Ctx, id: string, label: string): Promise<Result> => {
  const deviceId = deviceIdArg(id)
  if (label.length < 1 || label.length > 100) {
    throw usageError('The label must be 1 to 100 characters.')
  }
  const response = await ctx.callInOrg({
    method: 'PATCH',
    path: `/partner/devices/${deviceId}`,
    body: { label },
  })
  return {
    data: normalizeDevice(response.data),
    meta: meta(response.requestId),
    text: `${paint(ctx.out, 'success', 'Renamed')} device ${deviceId} to ${stripControl(label)}.`,
  }
}

const release = async (ctx: Ctx, id: string): Promise<Result> => {
  const deviceId = deviceIdArg(id)
  if (!ctx.opts.yes && !ctx.interactive) {
    throw usageError(
      'Releasing a device needs a confirmation and there is no terminal.',
      'Run it again with --yes.',
    )
  }
  const org = await ctx.resolveOrg()
  if (!ctx.opts.yes) {
    let label = ''
    try {
      const { items } = await readAllPages(ctx, '/partner/devices', org.slug)
      const found = items.filter(isRecord).find((device) => field(device, 'id') === deviceId)
      label = found ? field(found, 'label') : ''
    } catch {
      // The label only decorates the question; the release itself reports real failures.
    }
    const named = label ? ` (${stripControl(label)})` : ''
    if (!(await confirm(ctx.rt, `Release device ${deviceId}${named}?`))) {
      throw usageError('Not released.', 'Nothing was changed.')
    }
  }
  const response = await ctx.call({
    method: 'DELETE',
    path: `/partner/devices/${deviceId}`,
    org: org.slug,
  })
  return {
    data: response.data,
    meta: meta(response.requestId),
    text: `${paint(ctx.out, 'success', 'Released')} device ${deviceId}.`,
  }
}

type ActionTally = { paused: number; unavailable: number; unknown: number }

/** One action as a flat row: `available` in words, the pause beside it. Other shapes pass through. */
const flattenAction = (action: unknown, tally: ActionTally): unknown => {
  if (!isRecord(action) || !('available' in action)) return action
  const { available, pause, ...rest } = action
  if (available === false) tally.unavailable += 1
  else if (available !== true) tally.unknown += 1
  if (isRecord(pause)) tally.paused += 1
  return {
    ...rest,
    available: available === true ? 'yes' : available === false ? 'no' : 'unknown',
    ...(isRecord(pause) ? { pausedReason: pause.reason, pausedAt: pause.pausedAt } : {}),
  }
}

const flattenSystem = (system: unknown, tally: ActionTally): unknown =>
  isRecord(system) && Array.isArray(system.actions)
    ? { ...system, actions: system.actions.map((action) => flattenAction(action, tally)) }
    : system

const countLine = (count: number, one: string, many: string): string =>
  count === 1 ? `One action is ${one}.` : `${count} actions are ${many}.`

const renderSystems = (ctx: Ctx, data: unknown): string => {
  const tally: ActionTally = { paused: 0, unavailable: 0, unknown: 0 }
  const shown = Array.isArray(data) ? data.map((system) => flattenSystem(system, tally)) : data
  const text = genericView(shown, ctx.out, DEVICE_SYSTEM_COLUMNS)
  if (text === '') return 'The device reports no systems.'
  const lines = [text]
  if (tally.paused > 0)
    lines.push(
      countLine(tally.paused, 'paused', 'paused'),
      'The pause reason says who resumes it: Deepdock, or the customer renewing the sign-in in the Deepdock client; `deepdock incidents list` shows the incident.',
    )
  if (tally.unavailable > 0)
    lines.push(
      countLine(tally.unavailable, 'unavailable', 'unavailable'),
      'Each reason is the error code a call gets now, and it says what makes the action available again.',
    )
  if (tally.unknown > 0)
    lines.push(
      countLine(tally.unknown, 'unknown', 'unknown'),
      'Unknown is not unavailable: the device has no complete answer yet, so call the action anyway.',
    )
  return lines.join('\n')
}

const systemsOf = async (ctx: Ctx, id: string): Promise<Result> => {
  const deviceId = deviceIdArg(id)
  const response = await ctx.callInOrg({
    method: 'GET',
    path: `/partner/devices/${deviceId}/systems`,
  })
  return {
    data: response.data,
    meta: meta(response.requestId),
    text: renderSystems(ctx, response.data),
  }
}

export const registerDevices = (program: Command, run: Run): void => {
  const devices = program.command('devices').description('Pair, list, rename and release devices')

  devices
    .command('list')
    .description('List the devices paired to the organisation')
    .action((_options, cmd) => run(cmd, list))

  devices
    .command('pair')
    .description('Pair a device with the code shown on its screen')
    .argument('<code>', 'the pairing code')
    .option('--label <text>', 'a label for the device, 1 to 100 characters')
    .action((code, options, cmd) => run(cmd, (ctx) => pair(ctx, code, options.label)))

  devices
    .command('rename')
    .description("Change a device's label")
    .argument('<deviceId>', 'the full device id')
    .argument('<label>', 'the new label, 1 to 100 characters')
    .action((id, label, _options, cmd) => run(cmd, (ctx) => rename(ctx, id, label)))

  devices
    .command('release')
    .description('Release a device from the organisation (admin)')
    .argument('<deviceId>', 'the full device id')
    .action((id, _options, cmd) => run(cmd, (ctx) => release(ctx, id)))

  devices
    .command('systems')
    .description('Show the systems a device runs and the availability of their actions')
    .argument('<deviceId>', 'the full device id')
    .action((id, _options, cmd) => run(cmd, (ctx) => systemsOf(ctx, id)))
}
