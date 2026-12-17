---
name: deepdock-integration
description: Build, debug or test an integration with Deepdock's partner API, the REST actions under /v1 that read and write records in a customer's on-premise business system through a paired Deepdock device. Use when code calls api.deepdock.ai, handles ddk_ API keys, pairs a device by code, calls a system action, handles error codes such as device_offline, action_paused, idempotency_conflict or outcome_unknown, or runs the deepdock CLI.
metadata:
  cli: "@deepdockai/cli"
---

# Deepdock integration

Deepdock makes a customer's on-premise system (a business's software,
installed on a PC in their office) reachable as a REST API. A small Deepdock client
runs next to that system; your code talks to Deepdock's cloud API, never to the customer's network.

Use this skill to integrate Deepdock into a product, write or review a client for it, or test an
integration against a demo device. It is not for building or changing actions: Deepdock does that.

## The model in eight sentences

1. Your **organisation** holds **API keys** (`ddk_live_...`), the only credential that runs
   actions; one is sent as `Authorization: Bearer` on every `/v1` request.
2. A **device** is the Deepdock client on the customer's PC; you **pair** it with a code shown on its
   screen, and from then on it belongs to your organisation until you release it.
3. A device reports the **systems** it runs; each system has **actions**, deterministic operations
   that Deepdock builds and verifies before offering them.
4. Every action takes a flat JSON body, never a value in the URL: `POST` for a read or create,
   `PATCH` for an update, `DELETE` for a delete. A **read** (the
   action's `operation`) also takes `limit` and `cursor` in that body to page; a **write** (`create`,
   `update` or `delete`) needs an `Idempotency-Key` as well.
5. Every write needs an `Idempotency-Key`: a new key per intended write, the same key on every retry,
   and a repeat answers the stored result with `Idempotent-Replayed: true`, writing nothing twice.
6. A write either fully applies or not: Deepdock checks its result before confirming, and a write
   whose result does not match is not saved and the action is paused.
7. A device can be offline and an action can be paused; your code treats both as normal answers.
8. Every answer is `{ "data": ... }` or `{ "error": { "code", "message" } }`; `code` is the contract,
   `message` is for people.

## The recipe

Work through these in order. Each step names the CLI command (see [references/cli.md](references/cli.md))
and what your code does with the result.

Before you write a call, run `deepdock docs "<what you need>"` and read the sections it prints.
Before you call an action, run `deepdock docs action <system>/<action>` for its full contract.
Never guess a field, a value or a code that the docs do not state.

1. **Sign in.** `deepdock auth login --json`: without a terminal the CLI prints the request and
   exits; show the human the link and wait for them to click Approve in the dashboard, then run
   `deepdock auth login --wait <request>`. You never see the resulting sign-in. Then pass
   `--org <slug>` on every command (`deepdock orgs list --json` shows the slugs).
2. **See what you have, pair the test device.** `deepdock systems list --json` (the systems and
   actions assigned to your organisation) and `deepdock devices list --json` (your paired devices).
   To pair a new device, the human names it as their own test PC. Then either:
   - **Screen:** ask the human to open the Deepdock client on that PC. Under "Client einrichten"
     (Set up the client) it shows "Ihr Verbindungscode" (Your connection code), six characters such
     as `K7Q-4MX`. Ask them for the code.
   - **Shell:** only if you have an administrator shell on that test PC, read the code there with
     `--admin pairing-code`
     ([references/auth-and-keys.md](references/auth-and-keys.md#pairing-from-a-shell)). Never on a
     customer's PC: there the screen path is the only one.

   Then run `deepdock devices pair <code> --label "Demo" --org <slug> --json` straight away (the
   code lives about 10 minutes and is replaced before it expires; the first claim wins) and keep the
   device `id`. On `pairing_code_invalid`, get a fresh code.
3. **Set up its access, then check it.** A paired device runs nothing until its database access is
   set up. This is a one-time step on the PC, with a Windows administrator's approval, and it can
   restart the program's database.
   - **Screen:** tell the human: "In the Deepdock client, click **Zugang einrichten** (Set up
     access). Read the notice, close the program on every workstation, tick that it is closed,
     click **Weiter** (Continue) and confirm the Windows administrator prompt."
   - **Shell** (test PC only): `--admin consent <system> --json`, show the human the notice and say
     that the database may restart, ask that the program is closed on every workstation and wait
     for their yes, then `--admin setup <system> <hash>`
     ([references/auth-and-keys.md](references/auth-and-keys.md#pairing-from-a-shell)).

   Check: from the moment the human confirms the setup is done (after the Windows administrator
   prompt), or `--admin setup` exits 0, poll `deepdock devices list --json` (or
   `GET /v1/devices/{id}`) every 10 seconds, for at most 1 minute, until the system's `access` is
   `ok`. On timeout, ask the human what the client window shows. Then read each action's availability once
   with `deepdock devices systems <deviceId> --json`. For `not_set_up` and `outdated`, tell the human the matching button
   ([references/concepts.md](references/concepts.md#every-status-value-and-what-it-means-for-you)).
   For `missing` and `password_missing`, ask the human to open the Deepdock client on that PC and
   follow what it shows; where it shows nothing, Deepdock restores the access.
   Check `access` again after the client updates itself or new actions are assigned: `outdated`
   means the human sets up again.
4. **Fetch the schemas.** `deepdock systems openapi <system> --org <slug> > openapi/<system>.json`
   and read it; `deepdock actions list <deviceId> <system> --json` shows the same fields per device.
   Check the document into the repository and refresh it with the same command. Write code only for
   actions that appear both in the document and in `systems list`.
5. **Write the client.** A thin client in the project's own language: bearer header, envelope
   unwrap, idempotency header with replay detection, and an error-code switch. Read
   [references/calling-actions.md](references/calling-actions.md) and
   [references/example-integration.md](references/example-integration.md) first.
6. **Get a key into the app.** `deepdock keys create "<project> dev" --expires 30d --write-env
   .env.local --org <slug> --json`, then `--wait <request>` once a human has clicked Approve in the
   dashboard. The CLI receives the key once, writes `DEEPDOCK_API_KEY=<key>` into that file (it
   must be ignored by git) and keeps no copy. It is displayed to you or to the human by nobody.
   You work only with the key's id, prefix and the file name. Never ask for, read, print or paste
   a key value. If the CLI runs with `DEEPDOCK_BASE_URL` set (a non-production API), it writes the
   same `DEEPDOCK_BASE_URL=<url>` line into that file too ([auth-and-keys.md](references/auth-and-keys.md)).
7. **Test it.** Run your own code against the demo device the human named, with the key from
   `.env.local`, and read back with the read action. The CLI runs no action. Read
   [references/testing.md](references/testing.md) before any write.
8. **Ship.** The human creates the production key the same way, from their own CLI, into the
   production secret store. Tell the human to revoke the development key.

## Rules that are not in the OpenAPI document

- **Read the system's behaviour notes first.** Before the first write, read the system's behaviour
  notes in its OpenAPI document (each action's `description`): what it needs (an author, an open
  case), what it accepts and what cannot be undone. Nothing system-specific lives in this skill.
- **Discover, never hard-code.** Field names, patterns, enums and lengths come from the live OpenAPI
  document (`deepdock systems openapi <system>`, or `GET /v1/systems/{system}/openapi.json` with
  your key), never from memory or from this skill. The document lists Deepdock's whole catalogue for the system; your organisation's assigned
  subset is `systems list` (or `GET /v1/devices/{deviceId}/systems/{system}/actions`).
  [references/discovery.md](references/discovery.md).
- **Keys.** API keys run actions and pair devices. The CLI sign-in manages only, never runs an
  action and never holds an API key. Keys are created and placed by `keys create`; you never ask
  for, read, print or paste a key value, and never put one in a command argument, a URL, a log
  line, a commit or this conversation. In code, read it from the destination the CLI wrote to
  (`DEEPDOCK_API_KEY` by convention).
  [references/auth-and-keys.md](references/auth-and-keys.md).
- **Idempotency.** New key per intended write, persisted before sending; same key per retry; after
  `device_offline` retry with the same key; after `outcome_unknown` or a persisting
  `idempotency_conflict` do not write again under a new key until a read shows the write did not
  land. [references/idempotency.md](references/idempotency.md).
- **Errors.** Every `/v1` code, whether to retry, and what to show the user:
  [references/errors.md](references/errors.md). Switch on `code`, never on `message`.
- **Timeouts.** A call can wait up to 10 seconds for a free place, then up to 30 seconds for the
  device to answer. Set your HTTP client timeout to at least 45 seconds. If the device does
  not answer in time, Deepdock returns `503 device_offline`. For a write that times out or
  fails on the network, retry with the same key as you would for `device_offline`.
  [Per-device limits and retries](references/calling-actions.md#timeouts-and-latency).
- **Test data only.** Test against a demo device with invented, marked data: a `TEST-DEEPDOCK-`
  marker in every created record, no real customer data in fixtures, logs or prompts. [references/testing.md](references/testing.md).
- **Authoring fields.** Some writes need a reference the system already knows (an author user, an
  open case). Read it first with the matching read action and pass the id back; never invent one.
  [references/calling-actions.md](references/calling-actions.md).

## Reference files

| File | Read when |
|---|---|
| [references/concepts.md](references/concepts.md) | you need the vocabulary: device, system, action, pause, incident, release |
| [references/auth-and-keys.md](references/auth-and-keys.md) | creating, storing, sending or revoking a key; pairing or releasing a device |
| [references/discovery.md](references/discovery.md) | reading the action index or the OpenAPI document |
| [references/calling-actions.md](references/calling-actions.md) | writing the client: reads, writes, paging, file downloads, authoring fields, timeouts |
| [references/errors.md](references/errors.md) | handling any `error.code` |
| [references/idempotency.md](references/idempotency.md) | retries, replays, unknown outcomes |
| [references/cli.md](references/cli.md) | any `deepdock ...` command, including `deepdock docs` |
| [references/testing.md](references/testing.md) | before the first write against a device |
| [references/example-integration.md](references/example-integration.md) | the full TypeScript and Python clients (`references/clients/`), curl for any other language, and a create-then-read flow |
