# Conversation Time Zone

[简体中文（主文档）](../README.md) · [Release notes](CHANGELOG.en.md) · [Implementation notes](DETAIL.en.md)

Choose which time zone DeepSeek Harness (DSH) reports to the model for expressions such as “today” and “tomorrow at 8.” There is no need to change your operating system or browser settings or restart DSH when you switch zones.

## Use

1. Click the clock in the conversation header or open **Settings → Conversation time zone**.
2. Select an IANA time zone supported by your runtime, such as `Asia/Tokyo` or `UTC`. Both controls show the value confirmed by the host. DSH loads the saved choice at startup.
3. Choose **Follow browser / device time zone** to restore the default (`auto`). Failed reads can be retried. A rejected write leaves the previous confirmed value on screen.

For example, `15:03 +08:00` in Shanghai and `16:03 +09:00` in Tokyo describe the same instant. The plugin converts only the **next newly injected** `time-context` reading and its time-zone instruction. It preserves elapsed time. DSH may wait several turns before injecting another reading. Presets without a built-in clock do not gain an extra prompt.

**Data and permissions:** Both controls share one choice per DSH profile, not per conversation. To clear your selection, save **Follow browser / device time zone** before disabling or uninstalling the plugin. It does not look up your IP address or location, send telemetry, access external services independently, or make additional model requests. DSH still includes the clock in its regular requests; normal billing applies. Message history, the system time zone, and existing scheduled tasks stay unchanged.

## Installation

**Version 0.6.0 drops DSH 0.2 support.** On a compatible 0.2 host, keep plugin `0.5.4`. Use a profile with the conversation UI. The DSH range for 0.6.0 is `>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`. It excludes early 0.4.0 prereleases but admits prereleases of later 0.4 patches under DSH matching rules.

Isolated gateway tests on Windows x64 with Node 26.15.0 used the official npm distributions of `0.3.0-rc.1`, `0.3.0-rc.5`, and `0.4.0-rc.1`. Not every version in the range has been tested.

**Upgrade and rollback:** On a supported DSH 0.3 host, upgrading from `0.5.4` retains your saved zone. Before changing hosts, quit DSH and back up your profile, sessions, and data. Upgrade the plugin on 0.3 first if possible. To roll back on a compatible host, substitute `0.5.4` in the command below. If you have moved to 0.4, set aside new work and restore the previous host and backup first. Do not just downgrade the plugin or open newer data with the old host.

**From npm** (once this version is available on npm): choose the command for your host. For Desktop, quit the app completely and use its bundled `dsh` command. With the standalone CLI, replace `web` with your profile name.

```sh
# Desktop
dsh plugin --profile desktop add '@lostgost/dsh-timezone-set@0.6.0'

# Standalone CLI with the Web profile
dsh plugin --profile web add '@lostgost/dsh-timezone-set@0.6.0'
```

**From a local archive:** Select the `.tgz` in the DSH plugin manager or use a `file:` reference to it. Avoid installing a source directory, which may create a link that breaks if you move it. If prompted to restart, save your work and fully quit DSH, including the tray app, before reopening it.

## Source tests and packaging

Run these commands in Bash at the source root. Development scripts are not part of the npm tarball. Set `DSH_INSTALL_DIR` to the official npm host's `@deepseek-ai/dsh` package directory. For unit tests alone, installing local development dependencies also works.

```sh
npm test

# Requires real host dependencies; optionally append the unpacked package directory.
node scripts/check-gateway.mjs

# Pack only. Choose an empty output directory.
sh scripts/pack.sh ./dist
```

## License

Copyright (c) 2026 lostgost. See the [MIT license](../LICENSE).
