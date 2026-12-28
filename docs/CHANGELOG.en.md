# Conversation Time Zone · Release notes

[简体中文（主文档）](../CHANGELOG.md) · [English guide](README.en.md)

## 0.6.0

- **Drops DSH 0.2 support.** Keep `0.5.4` on compatible 0.2 hosts. The new range is `>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`, including prereleases of later 0.4 patches. Not every admitted version has been tested.
- Supports DSH 0.4 associated service keys and Schemastery while retaining 0.3 settings access. Converts only a new clock for the current step whose body matches its snapshot. History and unknown formats pass through unchanged.
- Fixed keyboard focus loss after changing the zone in the header. Escape now returns focus to the clock button after saving.
- Upgrading from `0.5.4` retains the saved zone. Back up before changing hosts. For rollback, restore a compatible host and its backup first. See [installation](README.en.md#installation).

## 0.5.4

- Replaced individual DSH 0.3 RC entries with `>=0.3.0-rc.1 <0.4.0-0` and retained `^0.2.2-rc.5`. The `-0` upper bound excludes every 0.4.0 prerelease as well.
- Upgrading from 0.5.3 requires no migration of the saved time zone. Clock rewriting and settings behavior are unchanged.

## 0.5.3

- **DSH `0.3.0-rc.2` compatibility.** Expanded `engines.dsh` to `^0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2`, verified against the official DSH `0.3.0-rc.2` npm distribution via isolated CLI installation, config/schema composition, in-process gateway tests (clock rewriting and multi-process cold-start persistence), and offline browser fixture checks for both UI entry points.
- **Seamless upgrade.** Package name, configuration entry ID, and saved data format are unchanged from `0.5.2`; upgrading on a supported host preserves your existing time-zone setting without manual migration.

Tested on Windows with DSH Desktop `0.2.2-rc.5` and the DSH `0.3.0-rc.1` / `0.3.0-rc.2` npm distributions. See the [guide](README.en.md) for installation, scope, and privacy details.

## 0.5.2 · Initial release

Choose the time zone the model uses for phrases like “today” or “tomorrow at 8” in DeepSeek Harness without changing your computer or browser time zone.

- **Two ways to switch.** Click the clock in the conversation header or open **Settings → Conversation time zone**. Choose a common region, UTC, or another supported IANA time zone.
- **One saved choice.** Both controls share the current profile setting, which loads automatically on startup. Choose **Follow browser / device time zone** to restore the default.
- **New clock readings only.** The instant and elapsed time stay the same. Message history and existing scheduled tasks are unchanged. No restart is required when switching zones.

Tested on Windows with DSH Desktop `0.2.2-rc.5` and the DSH `0.3.0-rc.1` npm distribution. See the [guide](README.en.md) for installation, scope, and privacy details.
