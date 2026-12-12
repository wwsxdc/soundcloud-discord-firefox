# Now Playing for SoundCloud & Discord

[Русская инструкция](README.ru.md) · [Windows setup](docs/HELPER-EN.txt) · [Development and tests](DEVELOPMENT.md)

Show the track playing in **one Firefox tab** on your Discord profile. The add-on follows SoundCloud's player, not your whole browser. It sends the track title and artist, plus a cover image when available. Pause to clear the activity, resume to bring it back, or stop sharing altogether.

**Version 1.1.1 · Windows · Firefox 142+**  
Unofficial. Not affiliated with SoundCloud, Discord or Mozilla.

> **Firefox Add-ons status:** This repository contains an unsigned build prepared for review, not a signed store release. For now, the Firefox step below is temporary and must be repeated after restarting Firefox. The Windows helper only needs registering once.

## What you need

- Firefox for Windows and the [Discord desktop app](https://discord.com/download), running and signed in. Discord in a browser is not enough.
- A supported [Node.js LTS](https://nodejs.org/en/download) release on PATH. No npm dependencies or background service.
- A public **Application ID** from your own [Discord developer application](https://discord.com/developers/applications). No password, user token, bot token or client secret is needed.

## Get started

### 1. Set up the Windows helper

[Download the source ZIP](https://github.com/wwsxdc/soundcloud-discord-firefox/archive/refs/heads/main.zip) and extract it to a permanent folder that only you can edit. Keep the whole folder together: the helper uses [the artwork filter](extension/artwork.js) shared with the extension.

In the Discord Developer Portal, pick your own app or create one with **New Application**. Its name can appear in your status. Copy **General Information → Application ID** (digits only). This isn't the Public Key or your Discord user ID.

Review [register.ps1](windows/register.ps1). Open PowerShell in the folder containing this README, without administrator rights, and replace the placeholder with those digits:

```powershell
node --version
.\windows\register.ps1 -ApplicationId 'YOUR_APPLICATION_ID'
```

This registers a [Native Messaging](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging) helper for the current Windows user. It doesn't start a service or change your Discord settings. If the **1.1.0 helper is already working**, keep it and skip registration. Do not move its folder.

### 2. Load the Firefox extension

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Select **Load Temporary Add-on** and choose [extension/manifest.json](extension/manifest.json) from the extracted folder.
3. Open or reload [SoundCloud](https://soundcloud.com/) in a regular tab. If prompted, allow access to `soundcloud.com`.

### 3. Share a track

Play a public track with the tab unmuted. Open **Now Playing for SoundCloud & Discord** in the Firefox extensions menu and select **Share on Discord**. A green **ON** means Discord acknowledged the activity, not that every viewer can see it. [Discord Activity Privacy](https://support.discord.com/hc/en-us/articles/7931156448919-Activity-Sharing-on-Discord-FAQ) determines visibility.

Sharing is **off by default**. The next tracks in the selected tab are shared until you choose **Stop sharing**, close the tab or reload it. After a reload, explicitly enable sharing again.

## Privacy and data flow

```text
Selected SoundCloud tab → Firefox extension → Windows helper → Discord desktop
                          Native Messaging                  Discord IPC
```

- Title, artist and the optional public artwork URL go to Discord. Artwork is limited to HTTPS track images on `i1.sndcdn.com` without query strings. Missing or rejected art falls back to text.
- The extension sends a clear signal on pause or stop. If updates cease, the helper clears the activity after about 14 seconds. Only connection status returns to the extension.
- No audio, track page URL, cookies, browser history or account credentials are sent. There is no developer telemetry or listening log. Clearing an activity does not erase any history [Discord](https://discord.com/privacy) may retain.
- Private windows are excluded. Known private markers and secret links are skipped, but private tracks cannot always be recognized. **Stop sharing before playing anything private.**

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Helper unavailable | Check `node --version` and the [registration path](docs/HELPER-EN.txt). Don't disable Windows security restrictions. |
| Waiting for a track | Reload SoundCloud after loading the extension. Play a public track with sound in the selected regular tab. |
| Discord doesn't respond | Open the desktop app in the same Windows session. Verify the numeric Application ID. |
| No artwork | Some covers don't match the approved URL format. Text-only activity is expected in that case. |

## Remove

Stop sharing, remove the extension from Firefox and run this in the original registered folder:

```powershell
.\windows\unregister.ps1
```

This removes this folder's registry entry and the three generated helper files. You can then delete the folder. Your Discord developer application remains yours.

## Verify the source

```powershell
node --test tests/extension.test.cjs tests/host.test.cjs
```

Tests simulate Firefox and Discord. The tests alone open a temporary local loopback peer; the installed helper uses Windows named pipes. See [DEVELOPMENT.md](DEVELOPMENT.md) for packaging and manual checks.

## License

[MIT](LICENSE) © 2026 wwsxdc.
