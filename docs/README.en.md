# Conversation Time Zone

[简体中文](../README.md) · [Usage details](DETAIL.en.md) · [Release notes](CHANGELOG.en.md) · [npm](https://www.npmjs.com/package/@lostgost/dsh-timezone-set)

Choose the time zone that [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) gives the model for phrases like “today” or “tomorrow at 8 a.m.” You don't have to change your device time zone or browser settings.

## Quick start

1. Open **Plugins → Add plugin**, enter `@lostgost/dsh-timezone-set`, then install and enable it. You can also pick a version from [GitHub Releases](https://github.com/lostgost888/dsh-timezone-set/releases).
2. Click the clock in the conversation header or open **Settings → Conversation time zone**. Pick a supported IANA time zone, such as `UTC` or `Asia/Shanghai`. Both controls share the same setting.
3. No restart is needed. To restore the default, choose **Follow browser / device time zone** in the dropdown. The header then shows **Device zone**.

Monday at 16:30 UTC is Tuesday at 00:30 in Shanghai: the date changes, but it's the same instant. The plugin converts only the next timestamp DSH sends to the model. It doesn't edit past messages, change elapsed time, or reschedule tasks. If the preset has no built-in clock, the plugin doesn't add one.

## Requirements

Use DSH with the conversation UI. No other third-party plugin is required. Plugin version `0.6.1` supports compatible DSH 0.3 and 0.4 releases. If you're still on a compatible DSH 0.2 release, keep `0.5.4`. See [Compatibility and tested versions](DETAIL.en.md#compatibility-and-tested-versions), and [back up your data](DETAIL.en.md#upgrade-and-rollback) before upgrading DSH.

## Data and permissions

DSH saves one time zone setting per profile and applies it to all conversations in that profile. The plugin doesn't look up your IP address or location, send telemetry, connect to the network on its own, or make extra model requests. DSH still sends the clock in its regular requests, with no change to billing.

To clear a custom time zone, restore the default and confirm it was saved before disabling or uninstalling. If replies still use the previous zone, see [Troubleshooting](DETAIL.en.md#troubleshooting).

## License

Copyright (c) 2026 lostgost · [MIT license](../LICENSE)
