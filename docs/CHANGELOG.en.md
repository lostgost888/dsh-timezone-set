# Conversation Time Zone · Release notes

[简体中文](../CHANGELOG.md) · [Overview](README.en.md) · [Usage details](DETAIL.en.md)

## 0.6.2

I fixed a date mismatch around midnight. If you entered `+09:00` by hand, chat and memory searches could disagree about the day. The plugin now asks you to pick a time zone without changing past records. Already using a zone like `Asia/Tokyo`? You're all set.

I also fixed a startup issue that could keep the time zone settings from loading when several plugins started together.

## 0.6.1

- Updated the quick start and troubleshooting guide in Chinese and English. Each DSH profile saves one time zone for all its conversations.
- Documentation only. Behavior, compatibility, and saved settings are unchanged.

## 0.6.0

- **Adds DSH 0.4 support and drops DSH 0.2 support.** Keep `0.5.4` if you're on a compatible DSH 0.2 release. The new range is `>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`. See [tested versions](DETAIL.en.md#compatibility-and-tested-versions).
- Converts only new timestamps in a recognized format. Past messages and unrecognized formats stay unchanged.
- Fixed keyboard focus loss after changing the zone in the header. Escape now returns focus to the clock button after saving.
- Updating from `0.5.4` on compatible DSH 0.3 keeps your saved time zone. Back up before upgrading DSH. To roll back, first restore the previous DSH version and its matching backup. See [Upgrade and rollback](DETAIL.en.md#upgrade-and-rollback).

## 0.5.4

- Replaced individual DSH 0.3 RC entries with `>=0.3.0-rc.1 <0.4.0-0` and retained `^0.2.2-rc.5`. The `-0` upper bound excludes every 0.4.0 prerelease as well.
- Updating from `0.5.3` keeps your saved time zone. Settings and timestamp conversion work as before.

## 0.5.3

- **Adds DSH `0.3.0-rc.2` support.** The supported range is `^0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2`.
- Updating from `0.5.2` on a compatible DSH release keeps your saved time zone.

Tested on Windows with DSH Desktop `0.2.2-rc.5` and the DSH `0.3.0-rc.1` / `0.3.0-rc.2` npm distributions. See the [guide](README.en.md) for installation, scope, and privacy details.

## 0.5.2 · Initial release

Choose the time zone the model uses for phrases like “today” or “tomorrow at 8 a.m.” without changing your device time zone or browser settings.

- **Two ways to switch.** Click the clock in the conversation header or open **Settings → Conversation time zone**. Choose a common region, UTC, or another supported IANA time zone.
- **One saved choice.** Both controls share the current profile setting, which loads automatically on startup. Choose **Follow browser / device time zone** to restore the default.
- **New clock readings only.** The instant and elapsed time stay the same. Message history and existing scheduled tasks are unchanged. No restart is required when switching zones.

Tested on Windows with DSH Desktop `0.2.2-rc.5` and the DSH `0.3.0-rc.1` npm distribution. See the [guide](README.en.md) for installation, scope, and privacy details.
