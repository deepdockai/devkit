# Concepts

The words the API, the CLI and the dashboard use. Use them unchanged in code and copy.

## Organisation and partner

You, the partner, are an **organisation** in Deepdock. Everything you own (keys, devices,
incidents) is scoped to it. Members of your organisation see the dashboard; admins manage keys,
release devices.

## Keys

- **API key** (`ddk_live_` on production; a `ddk_test_` key belongs to a test deployment): your product's
  credential on `/v1`. It runs actions, pairs and releases devices, and reads incidents. Created by an
  admin in the dashboard (shown once) or from the CLI, which writes it straight into the app's env
  file, keeps no copy and shows it to nobody; optionally expiring.
- **CLI sign-in**: one person's credential, used only by the `deepdock` CLI after `deepdock auth
  login`. Valid 90 days. It manages (devices, keys, listing systems) and never runs an action.

Details: [auth-and-keys.md](auth-and-keys.md).

## Device

The Deepdock client installed on the customer's Windows PC next to their system. It connects
outwards to Deepdock; nothing in the customer's network is opened to the internet. A device is
identified by a UUID (`id`), carries a `label`, `hostname`, `os`, `clientVersion`, `timeZone`
(IANA time zone of the device's Windows clock, or `null` when unknown or not yet reported), `status`
(`connected`, `syncing`, `offline` or `inactive`), `lastSeenAt`, `lastKnownAt`, `pairedAt` (may be `null`),
`outdated` (an assigned action needs a newer client: it answers `device_outdated`) and the `systems` it reported (each with a `versionIssue` when `version` is missing, `blockedActions` when this device's client cannot run some actions yet: those answer `device_outdated` until the client updates, the others keep running, `execution` while the system is stopped, and `actions`: whether each of your actions on that system would be admitted now). An action whose system runs a program version Deepdock has not yet approved for it answers `version_not_covered`; nothing is sent to the system, and it works once Deepdock has approved that version. An action whose data the installed program no longer stores in the structure Deepdock verified it on answers `structure_not_covered`; nothing runs, and it works again once Deepdock has adapted the action. A device whose Deepdock client is older than this answer still answers `version_not_covered` for the same cause.

- **Pair**: take a device into your organisation with the 6-character code it shows while unpaired.
- **Release**: `DELETE /v1/devices/{deviceId}` gives the device back; it shows a new code.
- **Inactive**: a paired device that has not connected for 7 days. It stays yours and is active again
  when it connects.
- **Update**: the client updates itself. A device on an older build than Deepdock ships reports
  `updateAvailable`.

## System

A program on the device that Deepdock has made reachable, named by a slug such as `example-erp`. Each
has a display `label` (may be `null`), a `version` the device reported (may be absent), a `status`, and actions.
`GET /v1/devices/{deviceId}/systems` is a live call to the device, so it can answer
`device_offline`.

### Every status value and what it means for you

| Field | Value | Meaning | What to do |
|---|---|---|---|
| device `status` | `connected` | the device is online and can run actions | normal |
| device `status` | `syncing` | Deepdock is waiting for the device to report its client. The `systems` list stays empty until the device reports. | show "syncing"; if a call answers `device_syncing`, retry after `Retry-After` |
| device `status` | `offline` | the device is not connected right now (PC off, no network) | calls answer `device_offline` (also while `connected`, if a Deepdock restart cuts a call off); retry later, show "offline" |
| device `status` | `inactive` | not connected for 7 days; still paired | as offline; check with the site whether the PC still exists |
| device `lastKnownAt` | ISO time or `null` | the time of the device's last report, or of its last contact when it reported no system. `null` while it is connected or syncing | show the last known state with this time; it may be out of date |
| system `status` | `running` | the customer's program is running on the device | normal |
| system `status` | `stopped` | the program is installed but not running | calls answer `system_unavailable`; the site starts the program |
| system `status` | `missing` | the device has never found the program on this PC | the PC does not run it; calls answer `system_unavailable` |
| system `status` | `vanished` | the device found the program once and cannot find it now | check that it is still installed on that PC; calls answer `system_unavailable`; contact the site and Deepdock |
| system `status` | `unknown` | the device could not tell whether the program runs (its probe failed or is unavailable on that PC) | do not read it as stopped; the device decides when a call arrives |
| system `access` | `ok`, `outdated`, `missing`, `password_missing`, `not_set_up`, or `null` | the database access the device last reported (`null`: none known yet) | `outdated` refuses the actions that need the missing right with `access_outdated`, `missing` (the access is gone or was refused, or the device cannot reach the database) and `password_missing` (the account exists but its stored password is not on the PC) refuse every action with `access_missing`; for `missing` and `password_missing` the Deepdock client on that PC shows the customer what to do; where it shows nothing, Deepdock restores the access. For `outdated`, ask the customer to open the Deepdock client on that PC and follow the note there, usually "Set up again"; if the client offers no such button, Deepdock follows up with the customer. The incident closes by itself once `access` is `ok`, nothing to resume |
| system `accessLastCheckedAt` | ISO time or `null` | set when `access` is the last known value because the device could not read it (its database stopped or unreachable): when it last read it. `null` when the latest report read it | show the access as last known, with this time; nothing to do until the device reads it again |
| system `versionIssue` | `not_installed`, `not_found`, `unreadable`, or `null` | why `version` is missing, when the device says: its database service is not on the PC, its program file was not found, or the file carries no readable version. `null` (absent on `GET .../systems`) with a version, and from a device that does not say | show the reason beside the missing version; there is nothing to do on your side |
| system `lockedActions` (device list only) | list of action names or `null` | the actions blocked because the device's database account lacks a right they need, under its current action set; on `GET .../systems` their `actions` entries read `available: false` with `access_outdated`, unless a check earlier in that order refuses first. `null`: no verdict yet, or the verdict is for an older action set | do not offer a listed action as available; it answers `access_outdated` until the customer follows the note in the Deepdock client on that PC |
| system `blockedActions` | list of action names, or absent | the actions this device's Deepdock client cannot run yet, because they need something only a newer client can do. Absent: none | do not offer a listed action as available; a call answers `device_outdated` and nothing runs, until the client updates itself and the action leaves the list |
| system `execution` | `{ "status": "stopped", "reason": ... }`, or absent | the device cannot use what Deepdock sent for this system: every action of it answers with `reason`, `device_outdated` (`409`: the client needs an update; the device's other systems keep running) or `internal_error` (`500`: only Deepdock can look into it, and Deepdock is told). Also on `GET .../systems` and on each of the system's actions. While it is set, the system's `status` is `unknown`. Absent: no stop confirmed, which is not a promise that the system is ready | do not offer the system's actions as available; the stop lifts once the device confirms it can use the system again |
| system `actions` (device list and device) | list of `{ action, available, reason }` | one entry per action of yours on this system that Deepdock can serve, refused and unknown ones included, in action index order. `available: true` with `reason: null`: no check refuses a fresh call. `false`: `reason` is the error code a call answers with now (where several apply, the first in this order: `device_learning_only`, `device_syncing`, `device_outdated`, `internal_error`, `device_connected_twice`, `device_offline`, `action_paused`, `credentials_rejected`, `certificate_changed`, `system_unavailable`, `access_missing`, `access_outdated`, `action_not_configured`, `version_not_covered`, `structure_not_covered`; meanings in [errors.md](errors.md)). `null` with `reason: null`: no complete verdict, which is **unknown, not unavailable**. A snapshot, not a promise: a call is decided again when it runs, and `true` never means the call will succeed | test `available === false` for the refused ones (`!available` also matches `null`); call an action whose `available` is `null`. Do not wait for `true` |
| action `pause` | `{ "pausedAt": ..., "reason": ... }`, or absent | the device reports the action paused. It is present whatever the entry's own `reason` says: a call may be refused for an earlier check first (`device_offline`, say) while the pause lasts | show the feature as paused; poll `GET .../systems` at a low rate; the pause `reason` rows below say who resumes it |
| action `reason` | `device_outdated` | the device's Deepdock client is too old for this action | calls answer `device_outdated`; the client updates itself |
| action `reason` | `access_missing` | the device's access to the program is gone or was refused (the account cannot log in, or its password is missing) | calls answer `access_missing`; nothing ran. The Deepdock client on that PC shows the customer what to do; where it shows nothing, Deepdock restores the access |
| action `reason` | `action_not_configured` | this device is not set up for the action (no database access, a missing target or a missing record folder) | calls answer `action_not_configured`; when the system's `access` is `not_set_up`, the customer sets up the access ("Zugang einrichten", Set up access); otherwise contact Deepdock |
| action `reason` | `access_outdated` | the database access lacks a right this action needs | calls answer `access_outdated`; ask the customer to open the Deepdock client on that PC and follow the note there, usually "Set up again". If the client offers no such button, Deepdock follows up with the customer |
| pause `reason` | `structure_changed` | the system changed in a way the action depends on (for example a vendor update); Deepdock reviews and resumes | wait; nothing to do on your side |
| pause `reason` | `readback_failed` | a write's result did not match, so nothing was saved | wait; tell the user the change was not saved |
| pause `reason` | `credentials_rejected` | the program no longer accepts the sign-in the device stored for it (for example a changed password) | tell the user to choose "Anmeldung erneuern" (Renew sign-in) in the Deepdock client; the action resumes by itself once the new sign-in works, nothing to resume |
| pause `reason` | `certificate_changed` | the program's server certificate is not the one the device accepted at sign-in | tell the user to choose "Anmeldung erneuern" (Renew sign-in) in the Deepdock client, compare the fingerprint it shows and sign in again; the action resumes by itself, nothing to resume |

Switch on these values; any value you do not know is shown as it is.

## Action

One deterministic, validated operation on a system: for example search customers by surname prefix,
create a note, update a note's text. Deepdock builds and verifies each action before
offering it; it then runs the same way every time. Actions are
**assigned** to your organisation by Deepdock, so the set you can call is yours, not the whole
catalogue.

- Every action takes a flat JSON body; its `operation` says what it does: `POST` for a read or a
  create, `PATCH` for an update.
- A **read** also pages with `limit` and `cursor` in the body.
- A **write** is a `create` (answers `201`) or an `update` (answers `200`), and needs an
  `Idempotency-Key` header.
- A write **either fully applies or not**: Deepdock checks the result before confirming, and if the check fails it saves nothing
  and pauses the action (`409 readback_failed`).
- `GET /v1/devices/{deviceId}/systems` shows for each action whether a fresh call would be admitted:
  `available` is `true`, `false` with the refusal `reason`, or `null` (unknown). A paused action
  also carries `pause` with its `reason` and `pausedAt`.

## Pause and incident

Deepdock pauses an action instead of guessing when the customer's system no longer looks the way
the action expects:

| Reason | What you get | Meaning |
|---|---|---|
| `structure_changed` | `503 action_paused` | the system changed (for example a vendor update); Deepdock reviews and resumes |
| `readback_failed` | that call `409 readback_failed`, later calls `503 action_paused` | a write's result did not match, so nothing was saved |
| `system_stopped`, `system_missing` | `503 system_unavailable` | the customer's program is stopped or not found on the device |

Each pause opens an **incident** (`GET /v1/incidents`). Only Deepdock lifts a pause; staff at the
customer's site see that an action is paused but cannot resume it; there is no partner call to
resume. A stopped or missing system needs no resume: its incident closes once the system is back.

An incident has `id`, `system`, `programVersion` (the version of the vendor's program its devices
run, `null` when they reported none), `action` (`null` for a system-level incident), `reason`,
`openedAt`, `closedAt`, and `devices` with `deviceId`, `pausedAt`, `resumedAt` and `inactiveAt`. It
closes once none of its devices is still paused. `GET /v1/incidents` lists incidents that are open
or closed within the last 30 days, newest first, at most 100.
