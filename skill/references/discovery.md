# Discovering systems and actions

Never hard-code an action's fields. Three sources, each authoritative for one thing:

| Question | Source | Key |
|---|---|---|
| Which systems and actions does my organisation have? | `deepdock systems list --json` | CLI sign-in |
| What does this device run, and is each action available or paused? | `GET /v1/devices/{deviceId}/systems` | organisation |
| Which actions can I call on this device's system, with which schemas? | `GET /v1/devices/{deviceId}/systems/{system}/actions` | organisation |
| The exact paths, operations, fields, patterns, enums, lengths, responses | `deepdock systems openapi <system>` (CLI sign-in) or `GET /v1/systems/{system}/openapi.json` (API key); per device `deepdock actions list <deviceId> <system>` (CLI sign-in) | CLI sign-in or API key |

## The OpenAPI document

```bash
deepdock systems openapi example-erp --org <slug> > openapi/example-erp.json
# from your backend, with the API key:
curl "$BASE/v1/systems/example-erp/openapi.json" -H "Authorization: Bearer $DEEPDOCK_API_KEY"
```

OpenAPI 3.1, one document per system, cacheable privately for 60 seconds. It is never public:
`GET /v1/systems/{system}/openapi.json` needs your API key like the rest of `/v1`
(`401 unauthenticated` without one), and the CLI fetches it with its sign-in instead. Discover through the CLI; check the
document into the repository and refresh it with the same command when you touch the integration.

What to read off it:

- **`paths`**: one operation per action at
  `/v1/devices/{deviceId}/systems/{system}/actions/{action}`; each is a `post` (read, create) or a `patch` (update);
  its `operation` says which. Any other method answers `405 invalid_request` with `Allow` naming
  the right one.
- **`summary` and `description`**: what the action does and what it changes in the system, what
  an omitted optional input becomes, action-specific refusals (`code` and when), and what the
  system only warns about and what the action does then. Read the description before mapping your
  fields.
- **Inputs** are the `requestBody` object schema of every action, read or write:
  `additionalProperties: false`, each property with its declared `type`, and for text `maxLength`
  and possibly `minLength`, `pattern`, `enum` and a `description` such as "prefix match: case, punctuation and
  umlaut spelling are ignored". A read's body also takes `limit` (integer, 1 to 250, default 25) and
  `cursor` (opaque). An optional input is not in `required` and its description says what an
  omitted value becomes. A write's `Idempotency-Key` header
  parameter carries its own pattern (8 to 128 characters of `A-Z a-z 0-9 _ -`).
- **Responses**: a read's `200` is `{ data: [...], nextCursor }` for `cardinality: many` (`nextCursor` only when the read can page) and `{ data: { ...record } }` for `cardinality: one`, which answers `404 not_found` when nothing matches; a file action's `200` is the file's bytes under its declared content type, with `Content-Disposition` and, when known, `Content-Length` ([calling-actions.md](calling-actions.md#file-actions)); a create's `201` and a
  replayed `200`; an update's `200`. Item and result fields are typed `string`, `integer` or `number`,
  often nullable (`["integer", "null"]`). The `Error` schema's `code` enum is the full list of codes.
- **`servers`**: the base URL of the API.

The document describes **Deepdock's whole catalogue** for the system. Your organisation may be
assigned a subset. Write code only for actions that appear in both the document and `systems list`
(or the device's action index); an action in the document but not assigned to you answers
`404 action_not_found`.

## The action index

```bash
curl "$BASE/v1/devices/$DEVICE/systems/example-erp/actions" \
  -H "Authorization: Bearer $DEEPDOCK_API_KEY"
```

Answers `{ data: [ { name, operation, method, description, input, output } ] }`, filtered to your assigned
actions (each entry also carries `available` and `reason`, `null` when the verdict is unknown, as on `GET .../systems`), with the same JSON Schemas the OpenAPI document carries. A file action also carries
`file: true`: it answers with the file's bytes, not JSON. Use it at runtime to confirm an
action exists before offering it in your UI, or to validate input client-side before sending.

## The device's systems

```bash
curl "$BASE/v1/devices/$DEVICE/systems" -H "Authorization: Bearer $DEEPDOCK_API_KEY"
```

A live call to the device. A list; each entry has `system`, `label`, `version` (may be absent),
`status`, `reportedAt` (when the device answered; for a system it did not report, the time of the read), `access` and `actions`, each with `action`,
`available` (`true`, `false` or `null`: unknown, so call the action anyway) and `reason` (the
error code a call answers with now when `available` is `false`, otherwise `null`), plus `pause`
(`reason` and `pausedAt`) while the device reports the action paused. `actions` lists every action
of yours on that system, the refused ones included. Answers `503 device_offline` when the device is not
connected: that is a normal state, not an error in your code. Do not poll it tightly; it reaches the
customer's PC.

## Generated clients

If the project already uses an OpenAPI generator (`openapi-typescript`, `openapi-generator`,
`kiota`), generating from the document is fine. The generator will not produce the envelope unwrap,
the idempotency rule or the error-code reactions; those come from this skill. Remember the
document is the whole catalogue, not your assigned set.
