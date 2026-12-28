# Conversation Time Zone · Implementation and verification

[简体中文（主文档）](DETAIL.md) · [English guide](README.en.md)

## How the setting works

Installation, client loading, and both sides of the remote interface use `@lostgost/dsh-timezone-set`. The `settings/document-updated` event uses the configuration entry ID `dsh-timezone-set` to trigger a refresh. The host resolves `@deepseek-ai/schemastery` locally first, then from the DSH installation. Version 0.6.0 accepts `~3.20.0 || ~3.21.0`. The peer is optional to avoid a second install in the profile; the library is still required at runtime.

`Config.timeZone` is a volatile field whose default is `auto`. Both controls use the same profile value. The host persists it via `configEditor.edit()`. This does not modify the system clock, browser `Intl`, or the original `clientTimeZone` sent with a message. The built-in time-context fallback is not a per-user override.

## Host and client

- `timezoneSet/get` reads `result.value.timeZone`. A failed read is an error, not an implicit `auto`.
- `timezoneSet/set(zone)` stores a validated zone and returns its canonical name. On failure, the client retains the last known value and reads back from the host. It does not report success.

The client looks up `remote:timezoneSet` first and only tries `remote.timezoneSet` if that key is absent. Both `get` and `set` are required. A denied request or failed write is never replayed under another key. The gateway checks the `typertRemote` receiver, `serviceKey`, and `namespace`. The host returns `{ timeZone }`; the client receives `{ ok: true, value }` or `{ ok: false, error }`. **Saved** confirms the setting, not a change to a model request.

The header and settings page subscribe to the same state using `useSyncExternalStore`. Startup, reconnection, and relevant settings changes trigger a read. Only temporary connection and service failures get bounded retries. Writes are serialized; stale reads cannot replace a confirmed choice. Disposal clears timers. The header uses a top-layer popover; Escape returns focus to its button.

## Clock handling

An outer `agent/pre-step` listener calls `next()` first. It handles only new `time-context` readings for the current turn and step. The body must match a recognized three-line snapshot inside a single standard `system-reminder` frame. The plugin parses the original timestamp including its offset, renders the same instant in the selected zone, and updates the zone instruction. It preserves the frame, elapsed time, and other fields. Historical readings, framed or not, remain unchanged.

With no clock, a refresh interval still in effect, a rejected step, or `auto`, the plugin does not add or replace messages. An unrecognized new clock passes through unchanged with a one-time host warning. The plugin attaches to existing agents on load and releases listeners on agent disposal or unload.

## Manual checks

1. Select `Asia/Tokyo`. Confirm the other control and the full IANA name in the tooltip. Restart DSH and verify the value without clicking first.
2. Choose UTC in the popover and switch back to Tokyo in Settings. Check that both controls follow confirmed saves and that a read error can be retried.
3. Check that the next new clock reading shows `+09:00[Asia/Tokyo]`. Select `auto` to restore the original clock. Previous messages and existing schedules must not change.
