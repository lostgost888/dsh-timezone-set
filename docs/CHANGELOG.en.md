# Conversation Time Zone · Release notes

[简体中文（主文档）](../CHANGELOG.md) · [English guide](README.en.md)

## 0.5.2 · Initial release

Choose the time zone the model uses for phrases like “today” or “tomorrow at 8” in DeepSeek Harness without changing your computer or browser time zone.

- **Two ways to switch.** Click the clock in the conversation header or open **Settings → Conversation time zone**. Choose a common region, UTC, or another supported IANA time zone.
- **One saved choice.** Both controls share the current profile setting, which loads automatically on startup. Choose **Follow browser / device time zone** to restore the default.
- **New clock readings only.** The instant and elapsed time stay the same. Message history and existing scheduled tasks are unchanged. No restart is required when switching zones.

Tested on Windows with DSH Desktop `0.2.2-rc.5` and the DSH `0.3.0-rc.1` npm distribution. See the [guide](README.en.md) for installation, scope, and privacy details.
