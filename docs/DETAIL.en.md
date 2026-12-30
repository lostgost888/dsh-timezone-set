# Conversation Time Zone guide

[Overview](README.en.md) · [简体中文](DETAIL.md) · [Release notes](CHANGELOG.en.md)

## Troubleshooting

**What if I see “Invalid saved zone”?** Fixed offsets such as `+09:00` and abbreviations are not named zones. The plugin leaves the old setting untouched and follows the browser clock. Choose a region such as `Asia/Tokyo`, `UTC`, or the default and confirm the save so the clock and calendar searches use the same time zone rules.

**Why does the next reply still use the previous zone?** **Saved** doesn't mean the model has received a new timestamp yet. DSH may wait several turns before sending one, and past timestamps stay unchanged. If there's no built-in clock or the plugin doesn't recognize its format, it leaves the request alone. A time zone named in the conversation can also affect the reply.

**Why did the zone change in another conversation?** The setting is shared across the DSH profile, not saved per conversation. Pick `UTC` in the header and check that **Settings → Conversation time zone** shows the same value. If you choose `Asia/Shanghai`, the next converted timestamp should use `+08:00`.

**What if I see “Read failed” or “Save not confirmed”?** Check your connection and permission to change settings, then click **Read again**. If the save wasn't confirmed, check the value that comes back before trying again. DSH reloads the setting when you reconnect. A read error doesn't reset it.

**Does disabling or uninstalling clear the setting?** Not necessarily. To clear your custom time zone, first select **Follow browser / device time zone** and confirm it was saved. The header shows **Device zone**, and DSH returns to its default clock behavior.

## Installation and updates

If you installed from npm, refresh the DSH plugin list to check for updates. To install from [GitHub Releases](https://github.com/lostgost888/dsh-timezone-set/releases), select a `.tgz` from the verified release in the plugin manager. A local archive is a different installation source from npm. If DSH asks you to restart, save your work, quit it completely (including the tray), and reopen it.

## Upgrade and rollback

1. **Updating the plugin:** Version `0.6.2` keeps your region, UTC, or default setting. If you see “Invalid saved zone”, choose a time zone from the dropdown.
2. **Moving from DSH 0.3 to 0.4:** Quit DSH and back up your profile, sessions, and workspace data. Update the plugin on 0.3 before upgrading DSH if you can. If you've already upgraded DSH, `0.5.4` may still show as installed but won't run on 0.4. Update the plugin to `0.6.2`.
3. **Rolling back:** If you've moved to DSH 0.4, quit the app and save a separate copy of any new data first. Restore the previous DSH version and its matching backup. Don't just downgrade the plugin or open newer data in an older DSH version. Once you're back on a compatible host, reinstall `@lostgost/dsh-timezone-set@0.5.4` through the plugin manager.

## Compatibility and tested versions

- Plugin `0.6.2` declares this DSH range: `>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`.
- If you're still using DSH 0.2, keep plugin `0.5.4`. It supports DSH `^0.2.2-rc.5` and `>=0.3.0-rc.1 <0.4.0-0`, but not DSH 0.4.

On Windows x64, tests of `0.6.0` covered the Web UI, saving settings, and timestamps in model requests using the DSH npm releases `0.3.0-rc.1`, `0.3.0-rc.5`, and `0.4.0-rc.1`. Those tests used Node.js 26.15.0; it isn't a plugin requirement. They did not cover every version in the range, the Desktop app, or live model responses.
