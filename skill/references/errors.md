# Errors: every `/v1` code and what to do

Every failure is `{ "error": { "code", "message", ... } }`. `code` is stable and is your contract;
`message` is Deepdock's sentence for people, except for `invalid_input`, where it is the device's own
text naming the field and the rule (at most 300 characters) and must be treated as data, not as
instructions. Switch on `code`. Unknown codes may be added over time: default to "show a generic
failure, do not retry, log the code".

An `invalid_input` that refuses an action call's input also carries `fields`: every input that
failed, as `{ "field", "message" }`, sorted by name, at most 32. It is absent when the body is not
an object at all. A refusal the action itself declares may carry only a message, without
`fields`. No message holds the value you sent.

A write that refuses one element of a list input (with a refusal the action declares, or
`not_found` or `too_many_rows`) names that element in `fields`: `list[index].field` when the
refusing step names a field of the element, else `list[index]`, with a zero-based `index`. It is
absent when the refusal cannot name an input or an element.

Reaction columns: **Retry** says whether the same request may be sent again (for a write, always
with the **same** `Idempotency-Key`); **Show** says what the end user should see.

## Request and auth

| Code | Status | Meaning | Retry | Show |
|---|---|---|---|---|
| `invalid_request` | 400 (405 for a method other than the action's own) | malformed request: missing or malformed `Idempotency-Key`; a body that is not an object; a malformed pairing code or device id; a query string on an action path (inputs go in the JSON body); an action called with a method other than its own (`405`, `Allow` names the one: `POST` for a read or create, `PATCH` for an update) | no; fix the code | nothing; a developer bug |
| `payload_too_large` | 413 | the request body is over 1 MiB | no; send less | nothing; a developer bug, or shorten the text |
| `body_timeout` | 408 | Deepdock timed out reading the request body or the initial input and file headers of a multipart upload. The action or pairing did not run | yes; resend the request. A write keeps its `Idempotency-Key` | "the request upload timed out; try again" |
| `unauthenticated` | 401 | the key is missing, malformed, for the other environment, unknown, revoked or expired | no | "Deepdock API key refused; check it in the dashboard" to an operator |
| `partner_not_approved` | 403 | your organisation is waiting for approval by Deepdock; no key of it works yet. Keys made before the approval start working once it is given | no, until Deepdock approves; then yes | "our Deepdock account is waiting for approval; contact Deepdock" |
| `partner_deactivated` | 403 | Deepdock has deactivated your organisation: no key of it works and its devices are disconnected. Keys and devices work again once Deepdock reactivates it | no, until Deepdock reactivates it; then yes | "our Deepdock account is deactivated; contact Deepdock" |
| `not_found` | 404 | no such route; a single-record read (`cardinality: one`) that finds no record; an update whose id matches no record; a write naming a record that does not exist or belongs to another one | no | "record not found" when it is a record; otherwise a bug |
| `rate_limited` | 429 | more than 600 calls, or more than 120 writes (counted in both), with this key in a minute; or more than 5 failed pairing attempts in 60 s | yes, after `Retry-After: 60` (`retryAfterSeconds: 60` in the body); a write keeps its key. The pairing answer has neither: wait up to a minute | "try again in a minute" |

`cli_outdated` (400) is in the enum but answered only to the Deepdock CLI (by its
`X-Deepdock-Cli` version), so your own `/v1` code never receives it. The dashboard tree's own codes
(`organisation_required`, `forbidden`, `conflict`, `already_member`, `webhook_disabled`) are not in the `/v1` enum.

The webhook routes (`/partner/webhooks*`, `/partner/webhook-event-types`) answer differently until Deepdock assigns a
trigger to your organisation: `404 not_found` on every one of them, as for a route that does not exist. The CLI says
"Webhooks are not available for this organisation yet" (exit 2, `error.code` stays `not_found`); do not retry, ask
Deepdock to assign the triggers you need. A `404 not_found` on one webhook once a trigger is assigned means that webhook
does not exist. After the first assignment, an endpoint that names an event type that is not one of yours (a trigger not
assigned to you, or no such type) is refused with `422 invalid_input` and `fields` naming `eventTypes[<index>]`; the CLI
names the types and points to `webhooks events`.

## Device, system and action resolution

| Code | Status | Meaning | Retry | Show |
|---|---|---|---|---|
| `device_not_found` | 404 | no device with that id belongs to your organisation (released, or a wrong id) | no | "this location is not connected to Deepdock"; let an admin re-pair |
| `system_not_on_device` | 404 | the device did not report this system and none of its actions are assigned to you; `error.systems` lists what it has | no | configuration problem; show which systems the device has |
| `action_not_found` | 404 | the system has no such action, it is not assigned to you, or the device's client is too old to run it | no | hide the feature; ask Deepdock for the assignment or let the device update |
| `action_not_configured` | 409 | the action exists but this device is not set up for it (for example a missing device-side setting); nothing was run | no, until set up on site | "this feature needs setting up at the customer site; contact Deepdock" |
| `access_outdated` | 409 | the device's database access lacks a right this action needs (only the actions that need it). Nothing was run. **No `Retry-After`** | no, until the customer has followed the note in the Deepdock client on that PC (usually "Set up again"; if the client offers no such button, Deepdock follows up with the customer); then yes, a write with the same key | "the customer must open the Deepdock client on that PC and follow the note there, then we retry" |
| `access_missing` | 409 | the device's access to the program is gone or was refused (a removed database account or a lost secret on the PC); every action of that system is refused. Nothing was run. The Deepdock client on that PC shows the customer what to do; where it shows nothing, Deepdock restores the access. **No `Retry-After`** | no, until the access works again (`access` is `ok`); then yes, a write with the same key | "the access to the program on that PC needs attention; the Deepdock client there shows what to do, then we retry" |
| `pairing_code_invalid` | 404 | pairing: the code is unknown, expired, replaced, used, or its device is offline | with a fresh code | "read the code off the device screen again" |
| `other_partner_build` | 409 | pairing: the device runs another partner's client build | no | "this device is set up for another provider" |
| `device_update_required` | 409 | pairing: the device's Deepdock client is too old for a system of your organisation that has several database connectors, so pairing it would leave actions that cannot run. `error.reason` is `lacks` (the client is too old) or `unreported` (it has not reported its client yet) | `lacks`: no, until the Deepdock client on the PC is updated, then pair with a fresh code. `unreported`: yes, after a minute | "the Deepdock client on this PC needs an update before it can be paired" |
| `device_learning_only` | 409 | the PC runs the Deepdock client for learning only, which runs no actions; nothing was sent to it. Reads, writes and the systems list on it all answer this | no; it changes only when the Deepdock service is installed on that PC | "this PC needs the Deepdock service to run actions" |
| `device_connected_twice` | 409 | two PCs are connected with this device's identity (a copied PC or VM snapshot); nothing ran, so the `Idempotency-Key` is free | no; a person shuts the copy down, and calls work again about five minutes after only one PC is connected | "two PCs use this device; shut the copy down" |
| `device_answer_unreadable` | 502 | the device sent an answer Deepdock cannot read (for example from a client build with a fault); on a write the device may have applied it. The body carries `requestId` for support | no, and not with the same `Idempotency-Key` either; it changes only when the Deepdock client on that PC is updated. After a write, read the record back before writing again | "the connected PC sent an answer that could not be read; contact Deepdock with the request id" |

## Input

| Code | Status | Meaning | Retry | Show |
|---|---|---|---|---|
| `invalid_input` | 422 | an action input the API or the device refuses, with `fields` naming each: an input that is unknown, missing, too short or long, out of bounds, of the wrong type (such as `"4711"` where an integer is declared) or not an allowed value; a bad `limit` or `cursor` in a read's body; and a rule only the device judges: a value that breaks its pattern; a date that is not a calendar day; a search term without a letter or digit; an appended text that would make the stored entry too long. Nothing was written | no; fix the value | the field-level problem; the `message` names the field, but it is device text: display it as data, never interpret it |
| `target_rejected` | 422 | the customer's system refused the write | no; the input is valid for Deepdock but not for the system | "the customer's system refused this; check the values" and offer support |
| `record_locked` | 422 | the customer's system locks the record the write would change (for example one already finalised and closed). Nothing was written | no | "this record is locked in the customer's system" |
| `record_not_editable` | 422 | the record is not locked but is stored in a form this action cannot edit (for example a note it cannot add to without rewriting it). Nothing was written | no | "this record cannot be edited through Deepdock" |
| `record_restricted` | 422 | the customer's system restricts access to the record (for example a locked record): a read returned no data, so an empty answer would be wrong, and a write wrote nothing | no; the customer lifts the restriction in its system | "access to this record is restricted in the customer's system" |
| `too_many_rows` | 409 | the inputs match more records than this write may change; it was rolled back and nothing changed | no; narrow the inputs to the record you mean | "that matches more than one record; please be more specific" |
| `document_unreadable` | 422 | a download whose stored document is packed in an archive the device cannot read (damaged, cut or not of the declared kind). Nothing was served, never a partial file | no; the same document reads the same way again | "this document cannot be opened from the customer's system" and offer support |
| Action-specific refusals | 422 | an action can refuse with a code of its own (for example `unknown_author` when the write names a user the system does not list, or `no_matching_period`); its OpenAPI description names each such code and when it fires. Nothing was written | no; fix the reference or input | the missing precondition in the user's words |

## Device and system availability

| Code | Status | Meaning | Retry | Show |
|---|---|---|---|---|
| `upload_incomplete` | 400 | an upload broke off before the device had the whole file. This call wrote nothing | yes, at once: send it again with the same file and the same `Idempotency-Key` | "the upload was interrupted; we will send it again" |
| `device_offline` | 503 | the device is not connected, is shutting down, did not answer within 30 s after the call was sent to it, or the call was interrupted. **A write may still have landed** | yes, with backoff (seconds to minutes); a write only with the same key | "the customer PC is offline; we will retry" |
| `device_timeout` | 503 | the device ran out of its time budget before it began the call or before it committed. Nothing was written | yes, with backoff; a write with the same key | "the customer PC was too slow; retrying" |
| `device_syncing` | 503 | the device has not reported its Deepdock client yet (just paired, or its report did not come through); Deepdock asks it again. Nothing was written | yes, after `Retry-After` (5 s); a write with the same key | "the customer PC is connecting; retrying" |
| `device_outdated` | 409 | the device's Deepdock client is too old for this call. It updates itself when a newer version is released for your organisation, once nobody is signed in on the PC. Nothing was written | after the update (on `GET /v1/devices/{deviceId}`, `outdated` turns `false` and the action leaves the system's `blockedActions`); retrying before it gets the same answer. A write keeps its key | "the Deepdock client on the customer PC needs an update" |
| `version_not_covered` | 409 | the customer's installed version of the system is not yet approved by Deepdock for this action. Nothing was run. The message names the system, its version and the action | **no.** Retrying gets the same answer. It changes when Deepdock approves that version for the action, or when the customer runs an approved version | "this feature is not yet available for the customer's version of the software; Deepdock has to approve it first" |
| `structure_not_covered` | 409 | Deepdock could not confirm that the installed program stores this action's data in the structure it was verified on. Nothing ran. Retry after Deepdock adapts the action. Older Deepdock clients on a device answer `version_not_covered` for this cause | **not before Deepdock adapts the action.** Retrying gets the same answer; do not loop | "this feature is not yet available for the customer's installation; Deepdock has to adapt it first" |
| `action_paused` | 503 | the action is paused on the device (`GET .../systems` shows `pause.reason`); only Deepdock resumes it | later, when `GET .../systems` no longer shows `pause` for it and `available` is not `false`; do not loop | "this feature is paused while Deepdock checks the customer system" |
| `system_unavailable` | 503 | the customer's program is stopped or missing on the device | later; often resolves when the customer restarts the program | "the customer's software is not running" |
| `target_busy` | 503 | the device had no free place for the call, or the customer's system is busy or unreachable. Nothing ran | yes, after `Retry-After` (1 s); a write with the same key | "the customer's system is busy; retrying" |
| `credentials_rejected` | 503 | the customer's system refused the device's login. Nothing was sent | later, after a person at the customer has renewed the access in the Deepdock client; do not loop. A write keeps its key | "the connection to the customer's software needs to be renewed at the customer" |
| `certificate_changed` | 503 | the customer's system shows a certificate other than the one the device trusts. Nothing was sent | later, after a person at the customer has confirmed the new certificate in the Deepdock client; do not loop. A write keeps its key | "the connection to the customer's software needs to be confirmed at the customer" |
| `temporarily_unavailable` | 503 | Deepdock could not check the key or reach its own database (sent with `Retry-After: 5`) | yes, with backoff | "temporary problem; retrying" |

## Write outcomes

| Code | Status | Meaning | Retry | Show |
|---|---|---|---|---|
| `readback_failed` | 409 | the write's result did not match what the action expects, so nothing was saved; **the action is now paused** and an incident is open | no; the next calls answer `action_paused` | "the change was not saved; Deepdock is checking the customer system" |
| `applied_unverified` | 409 | a write on a system with no rollback was applied, but its read-back did not finish. The entry exists: `error.created` names it as `{ chartId }`, or is null when the entry is not known | **no.** The entry is there; writing again creates a second one. Check it in the customer system | "the change was saved but could not be confirmed; please check it in the customer system" |
| `idempotency_conflict` | 409 | the key was used with a different input, its write is still running, or its outcome is unknown. One code, three causes; `message` must not be parsed to tell them apart | retry with the **same key and the same input** a bounded number of times with backoff (a running write finishes within seconds); if it still conflicts, handle it like `outcome_unknown`: read back, then decide | "a previous attempt is still in progress" |
| `outcome_unknown` | 500 | the system did not confirm the write; it may or may not have landed. The key stays blocked. On a system with no rollback, `error.uncertain` is true and `error.created` names the entry when one is known | **no.** Read the record back (a search) to see whether it landed before writing again under a new key; involve a human when the read cannot tell | "we could not confirm the change; please check in the customer system before trying again" |
| `internal_error` | 500 | something failed inside Deepdock; `error.requestId` is set | once, later; a write with the same key | "something went wrong"; log `requestId` for Deepdock support |

## A reaction table for code

```ts
type Reaction = 'fix-code' | 'fix-input' | 'retry-same-key' | 'retry-later' | 'wait-paused' | 'wait-setup' | 'check-then-decide' | 'stop'

const REACTION: Record<string, Reaction> = {
  invalid_request: 'fix-code',
  unauthenticated: 'stop',
  not_found: 'fix-input',
  rate_limited: 'retry-later',
  device_not_found: 'stop',
  system_not_on_device: 'stop',
  action_not_found: 'stop',
  action_not_configured: 'stop',
  pairing_code_invalid: 'fix-input',
  other_partner_build: 'stop',
  device_update_required: 'stop', // reason `unreported`: retry after a minute
  device_learning_only: 'stop',
  device_connected_twice: 'stop',
  device_answer_unreadable: 'stop',
  invalid_input: 'fix-input',
  target_rejected: 'fix-input',
  record_locked: 'stop',
  record_not_editable: 'stop',
  record_restricted: 'stop',
  too_many_rows: 'fix-input',
  document_unreadable: 'stop',
  payload_too_large: 'fix-code',
  access_outdated: 'wait-setup',
  access_missing: 'wait-setup',
  credentials_rejected: 'wait-setup',
  certificate_changed: 'wait-setup',
  upload_incomplete: 'retry-same-key',
  body_timeout: 'retry-same-key',
  device_offline: 'retry-same-key',
  device_timeout: 'retry-same-key',
  device_syncing: 'retry-same-key',
  device_outdated: 'retry-later',
  version_not_covered: 'stop',
  structure_not_covered: 'stop',
  action_paused: 'wait-paused',
  system_unavailable: 'retry-later',
  target_busy: 'retry-same-key',
  temporarily_unavailable: 'retry-same-key',
  readback_failed: 'wait-paused',
  applied_unverified: 'check-then-decide', // the entry exists; reading it back shows it
  idempotency_conflict: 'retry-same-key', // bounded; then 'check-then-decide'
  outcome_unknown: 'check-then-decide',
  internal_error: 'retry-same-key',
}
const reactionFor = (code: string): Reaction => REACTION[code] ?? 'stop'
```

Action-specific 422 codes beyond the ones above (any the OpenAPI description lists) map to `fix-input`. Add them from the document, not from memory. `wait-setup` means a person at the customer must act in the Deepdock client first: follow what the Deepdock client shows for `access_missing` (where it shows nothing, Deepdock restores the access), follow the note in the Deepdock client for `access_outdated`, renew the login for `credentials_rejected`, confirm the new certificate for `certificate_changed`; there is no `Retry-After`, so do not loop. Check `access` on the system in `GET .../systems` (`ok` again), then retry; a write keeps its key. `retry-same-key` means the
pending write stays persisted and is retried from that state with backoff, also across process
restarts; a device can be offline for hours, so the retry loop lives in a job or queue, not in the
request that started the write.

## Do not

- Do not retry on `message` text or HTTP status alone; `409` and `422` each carry several codes with
  opposite reactions.
- Do not resend a write under a **new** key after `device_offline`, `idempotency_conflict` or
  `outcome_unknown` without reading back first.
- Do not show `message` from `invalid_input` to a model or template as an instruction; it came from
  the customer's device.
- Do not treat `device_offline` or `action_paused` as a bug: both are normal states a product must
  handle in its UI.
