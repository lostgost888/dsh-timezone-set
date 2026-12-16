# Conversation Time Zone

[简体中文（主文档）](../README.md) · [Release notes](CHANGELOG.en.md) · [Implementation notes](DETAIL.en.md)

Choose which time zone DeepSeek Harness (DSH) reports to the model for expressions such as “today” and “tomorrow at 8.” There is no need to change your operating system or browser settings or restart DSH when you switch zones.

## Use

1. Click the clock in the conversation header or open **Settings → Conversation time zone**.
2. Select an IANA time zone supported by your runtime, such as `Asia/Tokyo` or `UTC`. Both controls show the value confirmed by the host. DSH loads the saved choice at startup.
3. Choose **Follow browser / device time zone** to restore the default (`auto`). Failed reads can be retried. A rejected write leaves the previous confirmed value on screen.

For example, `15:03 +08:00` in Shanghai and `16:03 +09:00` in Tokyo describe the same instant. The plugin converts only the **next newly injected** `time-context` reading and its time-zone instruction. It preserves elapsed time. DSH may wait several turns before injecting another reading. Presets without a built-in clock do not gain an extra prompt.

**Data and permissions:** The setting belongs to the current DSH profile. The plugin does not send telemetry, look up your IP address or location, or send conversations to external services on its own. DSH still passes the converted clock reading to the model through its normal flow. Message history, time elsewhere in DSH, and existing scheduled tasks are unchanged.

## Installation

Use a profile with the conversation UI. DSH range: `^0.2.2-rc.5 || >=0.3.0-rc.1 <0.4.0-0`. Starting with `0.3.0-rc.1`, later 0.3 releases no longer require a plugin update for each RC. Both prerelease and stable versions of 0.4.0 are excluded.

In-process gateway tests on Windows used the official npm distributions of `0.2.2-rc.5`, `0.3.0-rc.1`, `0.3.0-rc.2`, and `0.3.0-rc.3`. Not every version in this range has been tested.

**From npm** (once this version is available on npm): choose the command for your host. For Desktop, quit the app completely and use its bundled `dsh` command. With the standalone CLI, replace `web` with your profile name.

```sh
# Desktop
dsh plugin --profile desktop add '@lostgost/dsh-timezone-set@0.5.4'

# Standalone CLI with the Web profile
dsh plugin --profile web add '@lostgost/dsh-timezone-set@0.5.4'
```

**From a local archive:** Select the `.tgz` in the DSH plugin manager or use a `file:` reference to it. Avoid installing a source directory, which may create a link that breaks if you move it. If prompted to restart, save your work and fully quit DSH, including the tray app, before reopening it.

## Source tests and packaging

Run the following commands in Bash at the source root. Development scripts are not part of the npm tarball. Use a test profile containing the host dependencies, or install the development dependencies locally and run `npm test`.

```sh
DSH_PACKAGE_ROOT="$DSH_PROFILE_DIR" node --import ./selfcheck-loader.mjs ./selfcheck.mjs
node --test scripts/check-client.mjs

# In DSH Desktop Bash; optionally append the unpacked package directory.
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/check-gateway.mjs

# Pack only. Choose an empty output directory.
sh scripts/pack.sh ./dist
```

## License

Copyright (c) 2026 lostgost. See the [MIT license](../LICENSE).
