# Conversation Time Zone · Implementation and verification

[简体中文（主文档）](DETAIL.md) · [English guide](README.en.md)

## How the setting works

Installation, client loading, and both sides of the remote interface use `@lostgost/dsh-timezone-set`. The `settings/document-updated` event uses the configuration entry ID `dsh-timezone-set` to trigger a refresh. The host resolves `@deepseek-ai/schemastery` locally first, then from the DSH installation.

`Config.timeZone` is a volatile field whose default is `auto`. Both controls use the same profile value. The host persists it via `configEditor.edit()`. This does not modify the system clock, browser `Intl`, or the original `clientTimeZone` sent with a message. The built-in time-context fallback is not a per-user override.

## Host and client

- `timezoneSet/get` reads `result.value.timeZone`. A failed read is an error, not an implicit `auto`.
- `timezoneSet/set(zone)` stores a validated zone and returns its canonical name. On failure, the client retains the last known value and reads back from the host. It does not report success.

The gateway must bind `typertRemote` to the same service instance with matching `serviceKey` and `namespace`. The host returns `{ timeZone }`; the client receives `{ ok: true, value }` or `{ ok: false, error }`. A resolved promise is not proof of a successful save.

The header and settings page subscribe to the same state using `useSyncExternalStore`. Startup, reconnection, and relevant settings changes trigger a read. Only temporary connection and service failures get bounded retries. Writes are serialized; stale reads cannot replace a confirmed choice. Disposal clears timers. The header uses a top-layer popover; Escape returns focus to its button.

## Clock handling

An outer `agent/pre-step` listener calls `next()` first. It only rewrites new, recognized `time-context` text that matches its snapshot. The text must match the snapshot exactly, either alone or inside a single standard `system-reminder` frame. The plugin parses the original timestamp including the offset and renders the same instant in the selected zone. It preserves the frame when present, elapsed time, and other fields. Unknown formats, absent readings, rejected steps, and `auto` pass through. The plugin attaches to existing agents on load and releases listeners on agent disposal or unload.

## Manual checks

1. Select `Asia/Tokyo`. Confirm the other control and the full IANA name in the tooltip. Restart DSH and verify the value without clicking first.
2. Choose UTC in the popover and switch back to Tokyo in Settings. Check that both controls follow confirmed saves and that a read error can be retried.
3. Check that the next new clock reading shows `+09:00[Asia/Tokyo]`. Select `auto` to restore the original clock. Previous messages and existing schedules must not change.
