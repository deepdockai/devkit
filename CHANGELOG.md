# Changelog

## 2.1.1

- Refresh the device API pin: the `version_not_covered` description now reads "the program version
  is outside the range approved for this action, or the device could not read it". The `429` and
  `503` answers carry a `Retry-After` header, and the error body can carry `error.retryAfterSeconds`
  (the same seconds). A system's `connectors[].kind` can now be `objectStore`, beside `database`,
  `http` and `recordStore`. No other field, status, code or parameter changes.
- The bundled TypeScript client types `connectors[].kind` the same way. Copy the skill again.

## 2.1.0

- `deepdock docs "<question>"` prints the sections of the live partner documentation that answer a
  question, as Markdown with a source link each (`--system <s>` narrows it to one system,
  `--tokens <n>` sets about how much it prints). `deepdock docs action <system>/<action>` prints
  one action's full contract. Both need a sign-in and an organisation, like `systems list`.
- The skill now reads the live docs: it tells your coding agent to run them before it writes a
  call, and its references point to them instead of restating what the docs say.
- The skill corrects facts the earlier skill stated wrongly:
  - `device_timeout` is `504`, not `503`.
  - Pairing can answer `400 invalid_request`, `404 pairing_code_invalid`, `404 device_not_found`,
    `408 body_timeout`, `409 other_partner_build`, `413 payload_too_large`, `429 rate_limited` and
    `503 temporarily_unavailable`; it no longer answers `device_update_required` (the code stays
    in the contract). The installer link is `/public/client/download/<your slug>`.
  - Incident reasons are `structure_changed`, `readback_failed`, `system_stopped`,
    `access_missing`, `duplicate_identity`, `credentials_rejected` and `certificate_changed`; a
    program that is not installed opens no incident; pages hold 100 by default and up to 500.
  - Delete actions exist and are called with `DELETE`; the OpenAPI document is not cached.
  - Every error body carries `requestId`.
  - Deepdock lifts a `structure_changed` or `readback_failed` pause; the customer settles
    `credentials_rejected` and `certificate_changed` in the client.
  - `error.systems` on `system_not_on_device` lists the systems the device reports and the systems
    your organisation has actions in.
  - A field's `message` from the device is at most 200 characters.
  - `action_not_found` no longer covers a client that is too old; that answers `409 device_outdated`.
  - `Retry-After` also comes with `503` answers.
  - An incident's devices carry `resumeRequestedAt`.
  - To clean up after a test, use the system's delete action where it has one.
- Copy the skill again.

## 2.0.11

- Refresh the device API pin: a system's `connectors[].kind` can now be `recordStore` (a
  connection to the program's own data files), beside `database` and `http`. The API lists it only
  for a device whose client supports it. No other field, status, code or parameter changes.
- The bundled TypeScript client types `connectors[].kind` the same way. Copy the skill again.

## 2.0.10

- The skill describes `access_missing` and `action_not_configured` as the API now answers them. No
  field, type, status, code or exit code changes.
- `access_missing`: the device's access to the program is gone or was refused. Nothing ran. The
  Deepdock client on that PC shows the customer what to do; where it shows nothing, Deepdock
  restores the access. The skill no longer says the customer sets up the access again ("Erneut
  einrichten"): the `access_missing` rows of `errors.md`, `concepts.md` and `cli.md`, the `missing`
  and `password_missing` rows of `access`, the `wait-setup` note and the access check in `SKILL.md`
  follow.
- `action_not_configured` reads "this device is not set up for this action", without "yet".
- Copy the skill again.

## 2.0.9

- Refresh the device API pin for reworded descriptions. No field, type, status, code or parameter
  changes. `GET /v1/devices`, `POST /v1/devices` and `GET /v1/devices/{deviceId}` now say that a
  device's `lastKnownAt` is its last report, or its last contact when it reported no system;
  `GET /v1/devices/{deviceId}/systems` says that a system the device did not report carries the
  time of the read as its `reportedAt`. The `cursor` parameter of `GET /v1/devices` and
  `GET /v1/incidents` is described without the word "opaque" (it still is: pass it back as is).
  Other field descriptions are shorter.
- The skill's `lastKnownAt` and `reportedAt` rows follow. Copy the skill again.

## 2.0.8

- Refresh the device API pin for `timeZone` (`string | null`) on `PartnerDevice` (`GET /v1/devices`,
  `GET /v1/devices/{deviceId}`, `POST /v1/devices`): the IANA time zone of the device's Windows
  clock (such as `Europe/Berlin`), or `null` when the device cannot name its zone or has not
  reported one yet.
- The bundled TypeScript `Device` type and the skill's device references follow. Copy the skill
  again.

## 2.0.7

- Refresh the device API pin for the wording of an `outdated` database access. Nothing else about
  `access`, `lockedActions` or the `access_outdated` code changes (no field, status or code). The
  API now tells you to ask the customer to open the Deepdock client on that PC and follow the note
  there, usually "Set up again"; if the client offers no such button, Deepdock follows up with the
  customer. It no longer promises the button.
- The skill's `access`, `lockedActions` and `access_outdated` rows, the error table and the exit
  code 3 note follow. `access_missing` keeps its own "Set up again" instruction. Copy the skill
  again.

## 2.0.6

- Refresh the device API pin for HTTP 409 `structure_not_covered`: Deepdock could not confirm that
  the installed program stores an action's data in the structure it was verified on. Nothing ran,
  and a retry gets the same answer until Deepdock adapts the action. It is also a refusal reason
  (`reason`) of an action in `GET /v1/devices/{deviceId}/systems` and in the action index.
- The CLI returns exit 2 for this answer, like `version_not_covered`. The bundled TypeScript
  `UnavailableReason` and the skill's error table follow. Copy the skill again.

## 2.0.5

- **Breaking for code that reads action state:** `GET /v1/devices/{deviceId}/systems` now answers
  `available`, `reason` and, while an action is paused, `pause` for each action, and `reportedAt`
  for each system, without `state`. The values `active`, `paused` and `blocked` are gone. The
  action index entries carry `available` and `reason` in place of `availability`. The pinned
  OpenAPI document and the API references follow.
- The bundled TypeScript and Python clients and `deepdock devices systems` follow: the command
  shows `available` (yes, no or unknown) with the refusal reason and the pause, and counts paused,
  unavailable and unknown actions. Copy the skill again and update code that reads an action's
  `state`.

## 2.0.4

- Refresh the device API pin for HTTP 408 `body_timeout`. The CLI returns exit 3 for this answer.
- The bundled TypeScript and Python clients previously marked writes that received `body_timeout`
  as refused. They now retry those writes with the same idempotency key. Copy the skill again.

## 2.0.3

- Device status can now be `syncing`. Copy the skill again and update code that uses the
  bundled clients to handle the new value. The CLI already shows the status it receives
  in the device list and in `--json` output.

## 2.0.2

- The bundled TypeScript and Python clients now default to a 45-second timeout per attempt.
  The skill documents the per-device limits, how long a call can wait, and when to retry
  `target_busy`.

## 2.0.1

- **Breaking for code that uses the bundled clients:** The device field `claimedAt` is now
  `pairedAt`. Update code that reads the field after copying the skill again.
- The API references and pinned OpenAPI document use `pairedAt` for the device timestamp.
  CLI behaviour stays the same.

## 2.0.0

- **Breaking:** CLI device records in `--json` output now use `pairedAt` in place of
  `claimedAt`. Update scripts that read device records from the CLI to use the new field.
- When a table lists device fields by name, the pairing timestamp column is `PAIRED AT`.
- This release works before and after the API renames the field. Once the API serves
  `pairedAt`, it will require CLI 2.0.0 or newer and return `cli_outdated` to older versions.

## 1.12.2

- The errors reference: an `invalid_input` whose refusal the action itself declares may carry only a message, without `fields`, as the pinned `invalid_input` description says.

## 1.12.1

- The bundled TypeScript client's paused-action `reason` type and the concepts reference follow the current device systems API. The pin also includes `GET /v1/incidents` with its `PartnerIncident` schema, `GET /v1/systems/{system}/openapi.json`, and the updated `invalid_input` description.

## 1.12.0

- `deepdock webhooks`: manage webhook endpoints (`list`, `get`, `create`, `update`, `delete`, `disable`, `enable`, `secret`, `rotate-secret`, `test`, `events`). An endpoint always lists its event types (`--event` or `--all-events`, every assigned type that exists now). The signing secret is never printed: it goes only to an env file, like an API key.
- Webhooks follow the assignment of triggers to your organisation: until Deepdock assigns the first one, every `webhooks` command fails with `not_found` (exit 2) and the message "Webhooks are not available for this organisation yet"; `webhooks events` lists only the types of the assigned triggers; an event type that is not one of them is refused with `invalid_input` (exit 2), naming the type, and a human reading the error no longer sees "The device refused the input" for a webhook refusal.
- New error code `webhook_disabled` (exit 2): a test on a disabled endpoint; `webhooks enable` first.

## 1.11.0

- The current device API, three changes in the pinned device API, the bundled TypeScript client and the references:
  - A paused action's `reason` can be `http_signin_changed` (the program's sign-in answered in a way the device's recorded sign-in does not describe; only Deepdock lifts it). The bundled client's `ActionState` type and the concepts reference gain it.
  - The documented UUID pattern of the `id` fields (`PartnerDevice.id`, `ReleasedDevice.id`) accepts upper-case hex digits as well. The values the API accepts and answers are unchanged.
  - `error.fields` of an `invalid_input` can name one element of a list input (`list[index].field`, or `list[index]` when no element field is named, with a zero-based index) when a write refuses that element with a refusal the action declares, or with `not_found` or `too_many_rows`. The errors reference describes it.

## 1.10.0

- The current device API: pairing a device answers `409 device_update_required` (exit 2) when its Deepdock client is too old for a system of your organisation, or has not reported its client yet. `error.reason` is `lacks` (update the client on the device, then pair again) or `unreported` (retry in a minute). The pinned device API, the error code list and the errors reference describe it.

## 1.9.0

- The current device API: every system in `GET /v1/devices` and `GET /v1/devices/{deviceId}` carries `actions`, one entry per action of yours on that system that Deepdock can serve: `{ action, available, reason }`, where `available` is `true` (admitted now), `false` (`reason` is the error code a call answers with now) or `null` (unknown, not unavailable: call it). A stopped system carries `execution` (`{ "status": "stopped", "reason": "device_outdated" | "internal_error" }`) in the device listing, in `GET /v1/devices/{deviceId}/systems` and on each of its actions in the action index. The pinned device API, the bundled TypeScript client's `Device` and `DeviceSystem` types (new `ActionAvailability`, `UnavailableReason` and `ExecutionStop`) and the concepts reference describe both.

## 1.8.1

- The current device API: a device's `hostname` and `os` are always strings now (never `null`), in the pinned device API, the bundled TypeScript client's `Device` type and the keys reference. A device registered before both were required reads `unknown`.

## 1.8.0

- The current device API: the error code list gains `upload_incomplete` (400, exit 3: an upload broke off before the device had the whole file; this call wrote nothing, so send it again with the same file and the same `Idempotency-Key`).

## 1.7.0

- The current device API: the error code list gains `document_unreadable` (422, exit 2: a download's stored document is in an archive the device cannot read; a retry will not help). The action index's entry for an action that takes a file now carries `upload` (`field`, `maxBytes`, optional `mediaTypes` and `optional`). The 413 description names the action's file limit next to the 1 MiB body limit.

## 1.6.2

- The skill's access-setup reference describes the setup without naming specific systems. No command, field or error code changed.

## 1.6.1

- The bundled skill covers pairing a test device and setting up its database access, by the client's window or from an administrator shell on the partner's own test PC (`--admin pairing-code`, `--admin consent`, `--admin setup`, with their exit codes). The recipe gains a step that sets up the access and polls until the system's `access` is `ok`, and the skill names each client button in German and English ("Zugang einrichten" Set up access, "Erneut einrichten" Set up again, "Zugang erneut einrichten" Set up access again, "Anmeldung erneuern" Renew sign-in). No command, field or error code changed.

## 1.6.0

- The current device API: an action's `operation` in the action index can be `delete`, run with `DELETE` (the inputs go in the JSON body, as for `PATCH`; a write still needs an `Idempotency-Key`). The bundled TypeScript and Python clients and the skill accept it; before, the Python client refused `delete`.

## 1.5.0

- The current device API: in `GET /v1/devices/{deviceId}/systems` an action is `active`, `paused` or `blocked`, and a blocked one carries a `reason` (`client_update`, `access_missing`, `access_not_set_up`, `access_reapproval`). The list now holds every action of yours on that system, blocked ones included. A system there no longer carries `lockedActions` (the device list still does), and the action index's `availability` value is `blocked_pending_access` (was `locked_pending_access`). The bundled TypeScript client and the skill describe the new states.
- `deepdock devices systems` counts blocked actions next to paused ones.
- The error code list gains `device_timeout` (exit 3, retry with the same key) and `too_many_rows` (exit 2: the write matched more records than it may change and was rolled back).

## 1.4.1

- The package no longer ships Python bytecode from the bundled client.
- The docs and the bundled clients use neutral example names. No command, field or error code changed.

## 1.4.0

- The current device API: the error code `system_version_unverified` and the error fields `version` and `reason` are gone, and a system's `writes` state in `GET /v1/devices/{deviceId}` is replaced by `blockedActions` (the actions this device's client cannot run yet; each answers `device_outdated` until the client updates). An action whose system runs a program version Deepdock has not yet approved for it answers the new `409 version_not_covered` (CLI exit 2): nothing ran, retrying gets the same answer, and it works once Deepdock approves that version or the customer runs an approved one. The bundled TypeScript and Python clients, the skill's error reference and the device types follow. This needs the API from the Deepdock release that carries these changes.
- `deepdock devices` and `deepdock incidents list` read the organisation's lists as `{ "data": [...], "nextCursor": ... }`, the form `/v1` already uses (was `{ "data": { "items": [...], "nextCursor": ... } }`). They need the API from the next Deepdock release; an older API answers the old form, which this version does not read.
- The CLI follows the API's British spelling and its renamed code: `GET /partner/organisations` (was `/partner/orgs`), the error code `organisation_required` (was `organization_required`) and `cli_outdated` (was `client_outdated`, still exit 4). The bundled device types and the skill's error reference include them. These need the API from the next Deepdock release.
- The command group `org` is now `orgs` (`deepdock orgs list`, `deepdock orgs select`); the old name is gone, with no alias.
- A device is named `<deviceId>` in every usage string, help text, the README and the bundled skill (`devices rename|release|systems <deviceId>`, `actions list <deviceId> <system>`).
- The README and the bundled skill advise reusing one HTTP connection for calls (keep-alive), because a fresh connection can hit a cold start.
- The docs, the bundled skill and the device API pin say "pair" for taking a device into your organisation (was "claim"); the `rate_limited` and `pairing_code_invalid` texts follow, and `requestId` is described as present on every error body. Field names and error codes are unchanged (`claimedAt` stays).

## 1.2.0

- Every `/v1` answer uses one `data` envelope. A list (a `many` action read, `GET /v1/devices`) answers `{ "data": [...], "nextCursor": ... }` (was `{ "data": { "items": [...], "nextCursor": ... } }`); `nextCursor` sits beside `data` and appears only on a list that pages. A single-record read (`cardinality: one`) answers `{ "data": { ...record } }` and a record that is not found answers `404 not_found`. Writes and error bodies are unchanged.
- Every refused action input (type, length, enum, bounds, a missing or unknown field, a bad `limit` or `cursor`) answers `422 invalid_input` with `error.fields`; `400 invalid_request` is for a malformed request only.
- The bundled TypeScript and Python clients read the new shape (`Page.items` keeps its name and holds `data`) and gain `readOne` / `read_one` for a single-record read. The skill and its references show the new answers.
- The bundled TypeScript and Python clients gain `download` for a file action (`file: true` in the action index): it posts the inputs like a read and returns the bytes, the content type and the file name from `Content-Disposition` (`filename*` first). A body shorter than its `Content-Length` throws `DeepdockTransportError`; a refusal is a `DeepdockError` as for any action, and `503 target_busy` is retried the same way. The skill describes file actions in `calling-actions.md`.

## 1.1.2

- The bundled TypeScript and Python clients wait 35 seconds per attempt (was 30): a call can wait up to 10 seconds for the device's slot and then up to 20 seconds on the device. They also retry `503 target_busy` up to three attempts (`maxAttempts` / `max_attempts`), waiting the `Retry-After` seconds (at most 15, one second without the header) and sending the same request, so a write keeps its idempotency key. `DeepdockError` carries the header as `retryAfter` / `retry_after`.

## 1.1.1

- A new error code, `partner_deactivated` (403): Deepdock has deactivated the organisation, so none of its keys work and its devices are disconnected until Deepdock reactivates it. The CLI exits with 2 on it, as on `partner_not_approved`. The bundled device types and the skill's error reference include it.

## 1.1.0

- Each system in a device's `systems` answer carries `connectors`: the connectors the device runs for that system, each with a `name` and a `kind` (`database` or `http`). The bundled device types and the client's `DeviceSystem` include it.

## 1.0.29

- A paused action's `reason` can also read `credentials_rejected` (the program no longer accepts the stored sign-in) or `certificate_changed` (the program's server certificate changed). Both are fixed by the customer choosing "Anmeldung erneuern" in the Deepdock client, and the action resumes by itself. Calls answer `action_paused` meanwhile, as for any pause. The bundled device types and the skill's concepts list include them.

## 1.0.28

- The device API's `Error.code` list no longer names `organization_required`, `forbidden`, `conflict` and `already_member`: only the dashboard tree (`/partner`) answers them, never `/v1`. The CLI still meets them on its own `/partner` calls and keeps their exit codes (`organization_required` 1, the other three 2), now from a list of its own. Nothing changes for a script that reads `--json` or the exit code.

## 1.0.27

- An update is called with `PATCH` again; a read and a create stay `POST`. All three take a flat JSON body and nothing in the URL. The method must be the action's own: any other answers `405 invalid_request` with `Allow` naming the one method (`POST` or `PATCH`), so a `POST` to an update is refused and does nothing. A query string on an action path is still `400 invalid_request`. A write still needs an `Idempotency-Key`; a read ignores it.
- Each entry of the action index has a `method` (`POST` or `PATCH`) beside its `operation` (`read`, `create` or `update`).
- The bundled clients' `write` takes the action's operation after the action name (`write(deviceId, system, action, 'create' | 'update', key, input)`) and sends `POST` for a create and `PATCH` for an update; `PendingWrite` carries it as `operation`. Reads are unchanged. Idempotency handling is unchanged.
- The skill's references describe the contract.

## 1.0.26

- Every action is called with `POST /v1/devices/{deviceId}/systems/{system}/actions/{action}` and its inputs in a flat JSON body, reads and updates included. There is no `GET` read and no `PATCH` update any more: any other method answers `405 invalid_request` with `Allow: POST`, and a query string on an action path answers `400 invalid_request` ("inputs go in the JSON body, not in the URL"), so no value reaches a URL, a request log or a proxy. A read takes `limit` (a JSON integer) and `cursor` (a string) in the same body; a write still needs an `Idempotency-Key`, a read ignores it. Values are typed as given: an integer input is a JSON number, and `"1001"` is refused where it is declared as one.
- The action index keeps its route, but each entry's `method` is replaced by `operation` (`read`, `create` or `update`). `actions list` derives its read/write column from it.
- The bundled TypeScript and Python clients send reads as `POST` with a JSON body, including `limit` and `cursor`. `write` always sends `POST`, so its `method` parameter (and `PendingWrite.method`) is gone; input values are typed (`string | number | boolean`) instead of text only. Idempotency handling is unchanged.
- The skill's references describe the new contract.

## 1.0.25

- Three new error codes for writes over a customer system's own HTTP interface: `applied_unverified` (409, exit 2: the write landed but its read-back did not finish; `error.created` names the entry as `{ chartId }`, or null), `credentials_rejected` and `certificate_changed` (503, exit 3: a person at the customer renews the login or confirms the certificate in the Deepdock client). An earlier CLI already exits with the same codes through its status fallback.
- `system_version_unverified` can carry `error.reason: unreported` with `error.version: null`, and a system's `writes` can read `unverified` with reason `unreported`: such a write is verified for one exact release, and the system reported none.
- `error.uncertain` is documented on `outcome_unknown`. The skill's error reference describes all of it.

## 1.0.24

- `devices list` and `incidents list` read every page of the API's paged answer (`limit` and `cursor`, following `nextCursor`), so no device or incident past the first 500 or 100 stays invisible. Output is unchanged. They stop after 200 pages with a warning on stderr. This needs the API that pages these lists; an older answer is refused with exit 3.

## 1.0.23

- An incident's program version is named `programVersion` instead of `version`, in `GET /v1/incidents`, in `incidents list --json` and in the skill's concepts. Read the new name where you read the old one; the value is unchanged.

## 1.0.22

- `keys create --write-env` writes `DEEPDOCK_BASE_URL=<url>` beside the key when `DEEPDOCK_BASE_URL` points the CLI at another API than production, since a key works only on the API it was created on and the bundled clients default to production. A production key points such a line, left by an earlier key, at production. `meta.written.baseUrl` names the URL when the line was written. Revoking a key removes only the key line.
- The help of `keys create` names the temporary file the CLI writes beside the env file (`<file>.deepdock-tmp-*`), which git must ignore too; a pattern such as `.env*` covers both.

## 1.0.21

- A bad action input is refused before it reaches the device, with `400 invalid_request`, and the answer lists every input that failed in `error.fields`: `{ field, message }` items, sorted by name, at most 32, never the value you sent. An unknown or missing input used to come back as `422 invalid_input`; it is now this 400. `invalid_input` stays for the rules only the device can judge, such as a pattern or a calendar date. The skill's error reference describes `fields`.

## 1.0.20

- `409 check_failed` is renamed `409 readback_failed`, and a paused action's `reason` reads `readback_failed` instead of `check_failed`: Deepdock read the written record back, it did not match, so nothing was saved and the action is paused. The meaning is unchanged; handle the new name where you handled the old one.
- `unknown_author`, `unknown_provider` and `no_matching_period` leave the fixed list of error codes. An action can still refuse with them or with another code of its own; its OpenAPI description names each such code, and the CLI exits with 2 for any 422 it does not list.

## 1.0.19

- A device answer Deepdock cannot read answers `502 device_answer_unreadable` instead of `500 internal_error`, on action calls and the systems list; the body carries `requestId` for support. Retrying does not help until the Deepdock client on that PC is updated; after a write, read the record back before writing again, since the device may have applied it. The skill's error reference lists it, and the CLI exits with 2 for it.

## 1.0.18

- A read or write on a record the customer's system restricts (for example a locked record) answers `422 record_restricted`: a read returns no data instead of an empty answer, and a write writes nothing. The skill's error reference lists it, and the CLI exits with 2 for it.

## 1.0.17

- A device whose identity is held by two PCs (a copied PC or VM snapshot) answers every call with `409 device_connected_twice`; nothing runs and the `Idempotency-Key` is free. The skill's error reference lists it, and the CLI exits with 2 for it.

## 1.0.16

- A new organisation waits for Deepdock's approval before it can act as a partner: until then every call with its keys answers `403 partner_not_approved`. The skill's error reference lists it, and the CLI exits with 2 for it.

## 1.0.15

- `device_offline` also covers a call cut off by a Deepdock restart or deploy (retry a write with the same key). `temporarily_unavailable` is also sent, with `Retry-After: 5`, when Deepdock cannot reach its database. The skill's error reference, idempotency and concepts pages say so.

## 1.0.14

- A system's `access` can be `password_missing`: the database account exists, but its stored password is not on the PC. Like `missing`, every action of the system is refused with `access_missing` (its message names the password) and the customer repeats "Erneut einrichten" in the Deepdock client. The agent skill's TypeScript client types it, and its concepts reference explains it.

## 1.0.13

- A device carries `lastKnownAt`: the time of its last report while it is not connected, `null` while it is connected. Every system of a device carries `lockedActions`: the actions the device reports locked because its database account lacks a right they need, under its current action set, or `null` when there is no verdict or the verdict is for an older action set. Both are in the device list and, for `lockedActions`, in `GET /v1/devices/{deviceId}/systems`. The agent skill's TypeScript client types them, and its concepts reference explains them.

## 1.0.12

- The agent skill describes `rate_limited` for action calls: 600 calls and 120 writes per minute per API key, answered with `Retry-After: 60` and `retryAfterSeconds: 60`. It named only the pairing limit before.

## 1.0.11

- Every system of a device carries `accessLastCheckedAt`, in the device list and in `GET /v1/devices/{deviceId}/systems`. It is set when `access` is the last known value because the device could not read it (its database stopped or unreachable), and then says when the device last read it. It is `null` whenever the latest report read the access. The agent skill's TypeScript client types it, and its concepts reference explains it.

## 1.0.10

- `GET /v1/devices` and `GET /v1/incidents` page with a cursor: the answer is `{ items, nextCursor }`, with `limit` (1 to 500, default 100) and `cursor` query parameters. The agent skill's key and pairing reference says how to loop over the pages, and the pinned device API carries the new shape. The CLI lists devices through `/partner`, which is unchanged.
- The pinned device API documents the per-key `429 rate_limited` (600 calls and 120 writes per minute per API key, `Retry-After`).

## 1.0.9

- The CLI knows `device_learning_only` (exit code 2, refused): the PC runs the Deepdock client for learning only, which runs no actions, so action calls and the systems list on it are refused before anything is sent. It changes only when the Deepdock service is installed on that PC; retrying does not help. The skill's error reference lists it.

## 1.0.8

- The CLI knows `system_version_unverified` (exit code 3, retry later): a write on a customer system whose vendor version Deepdock has not verified yet is refused before anything is sent, and works once Deepdock has verified that version (`reason: unverified_version`). A version the API cannot parse (`reason: unparseable`) does not clear by waiting: contact Deepdock. Reads are unaffected.
- A device's systems carry `writes` (`verified`, `unknown`, `partial`, or `unverified` with a `reason`) in the agent skill's TypeScript client, and the skill's error, idempotency and concepts references describe the refusal.

## 1.0.7

- The CLI knows `device_syncing` and `device_outdated` (exit code 3, retry later) instead of falling back on the HTTP status.
- The agent skill's error reference and both clients' pending-write helpers retry them with the same key.
- `--help`, the README and the skill's CLI and idempotency references list every exit-3 code, `outcome_unknown` and the access codes included.

## 1.0.6

- The agent skill's TypeScript client types a device's `hostname`, `os` and `clientVersion` as `string | null`, as the API answers them before the device has reported them. The skill names `GET /v1/devices` and `GET /v1/devices/{deviceId}`.

## 1.0.5

- The agent skill's clients: `systems()` is typed as the list of systems the API answers, and a paired `Device` lists its systems as objects, with `outdated` and a `claimedAt` that can be `null`.
- The TypeScript client runs with plain `node file.ts` (Node 22.18+, or 22.13+ with `--experimental-strip-types`).
- Both clients take their base URL from `DEEPDOCK_BASE_URL` when it is set, like the CLI.
- The agent skill holds nothing specific to one system: the recipe for one system is gone, and the skill points to the system's behaviour notes in its OpenAPI document instead.

## 1.0.4

- `DEEPDOCK_CONFIG_DIR` moves the settings file (and only it) to a directory of your choice, on every platform; it must be an absolute path. Useful for keeping separate sign-ins apart, for example one per project or account.

## 1.0.3

- `auth logout --keep-keys` revokes only the sign-in. On a terminal, plain `auth logout` lists the API keys and asks before revoking them (default: keep); with `--json`, `--yes` or no terminal it still revokes them. `keys create` says so.
- `keys create` no longer advises revoking the key "when you ship"; it prints the expiry and how to revoke.
- With exactly one organisation it is used automatically (and named), and `auth login` selects it. With several and none chosen, `org_required` stays.
- The approval page opens in your browser on a terminal (not in CI, without a display, with `--no-browser` or `DEEPDOCK_NO_BROWSER=1`). The line says "Opening the approval page in your browser" when it does.
- `Organisation:` is printed once per command, not again after the wait.
- Output colours by role: warning and error labels, success verbs, bold organisation and approval prompt, dim waiting line.
- The approval link is blue and underlined, and clickable in terminals that support links. Plain text when output is piped, under `--json`, or with `NO_COLOR`.

## 1.0.2

- The install commands no longer pin a major version: `npx @deepdockai/cli auth login`, `npm install -g @deepdockai/cli`.

## 1.0.1

- The agent skill: page with `nextCursor` until it is `null` (a short page can carry a cursor), and cover the codes `access_outdated`, `access_missing`, `record_locked`, `record_not_editable`, `unknown_provider`, `payload_too_large` and the system status `unknown`, in the skill and the CLI's exit-code table.
- The agent skill: one statement on how to fetch the OpenAPI document, and a recipe for one system with its action names.
- The agent skill states the id rule in full: reads and creates answer ids as integers, a create's new id included; every id you send is a string of digits without a leading zero, at most 10 characters, in a query string and a write body alike.

## 1.0.0

First release of `@deepdockai/cli`, the `deepdock` command.
- Sign in from the terminal with approval in the browser: `deepdock auth login`, `auth status`, `auth logout`.
- Organisations: `org list`, `org select`, and `--org` or `DEEPDOCK_ORG` on every command that acts in one.
- Devices, systems, actions and incidents: `devices list|pair|rename|release|systems`, `systems list|openapi`, `actions list`, `incidents list`.
- API keys that never pass through the terminal: `keys create` (approved in the browser, written straight to your env file), `keys list`, `keys revoke`.
- The agent skill for Claude Code, Codex and Cursor: `deepdock skill`.
- Output built for scripts and coding agents: JSON when stdout is not a terminal, stable exit codes 0 to 5.
- Runs on Linux, macOS and Windows with Node 22.13 or newer.
