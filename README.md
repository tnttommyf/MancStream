# MancStream V2

MancStream is a personal iPhone and Android IPTV player. Use only playlists and streams you are authorised to access. Home includes two user-specified Xtream endpoints, Kong and Guides. No channels, subscriptions, credentials or advertising are bundled. This branch is a development build.

## Install a test build

Open **Actions** on GitHub, select a successful **Android** or **iOS build** run on `mancstream-v2`, then download its artifact while signed in. Unzip the outer GitHub archive first.

- **MancStream-debug** contains a debug APK for Android 8 or later. Each clean runner may create a different debug signing key. Preserve personal records before uninstalling a previous test build. A persistent signing key is needed for reliable upgrades.
- **MancStream-IPA** contains an unsigned iPhone app targeting iOS 17 or later. Sign and provision it with an Apple Developer team before installing. For local testing, generate the project with XcodeGen, open MancStream.xcodeproj, choose your team and device, then run in Xcode.

Both workflows check the executable or DEX, manifest, archive integrity and embedded Web files before upload. The package check prints the SHA-256 digest in the job log.

## First use

1. Open Settings → Playlists. Add a named HTTPS M3U/M3U8 link, Xtream server and credentials, a direct stream, or import a playlist file. The last selected source opens on launch. For Kong and Guides, tap the Home shortcut to enter credentials once. Edit them in Settings → Playlists. The default HTTP endpoints transmit credentials in clear text even though the app stores them encrypted. Prefer HTTPS where the provider supports it. A changed endpoint requires fresh credentials. Android allows cleartext requests only to the two exact preset hosts. Other hosts, including third-party stream hosts, require HTTPS. Other network sources in the shared interface use HTTPS. The retained classic iOS interface can explicitly allow legacy HTTP.
2. Select a film, episode or channel. Personal records are per playlist. The device uses URL hashes for exact matches. On refresh it attempts to restore changed URLs when kind, provider group, TV identifier and name form an unambiguous match. Review matches if a provider reuses programme names.
3. For live schedules, import an uncompressed UTF-8 XMLTV file in Settings → Live TV. Match XMLTV channel IDs with M3U tvg-id. The guide lives in memory until restart. Multi-screen starts separate streams. Set a limit consistent with the provider's contract.
4. Choose English (UK) or German under Language. Some system controls use the device language. The original iOS interface remains accessible in About → Classic iOS.
5. Under Storage & Backup, create a password-protected snapshot and copy all the encrypted text somewhere safe. Restore after loading the same playlist. Restore overwrites matching records only. Backups exclude sources, credentials, imported files and global settings. Forgotten passwords cannot be recovered.

## Data and provider support

- iOS stores network source configuration in Keychain and protects imported files with complete file protection. Android uses Android Keystore and AES-GCM for sources and imported files. Personal records and UI preferences use platform app storage. Logos and streams are fetched from the URLs supplied by your provider. Cast can share a full stream URL with a receiver. Use only trusted receivers.
- Xtream authenticates over player_api.php. The connection check repeats authentication independently of the catalogue. Live TV, VOD and series each use separate category and listing requests. Providers returning empty bulk lists are queried by category. Episodes load on demand using get_series_info. Network failures are reported by phase and a fixed error code without request URLs or provider response text. Availability depends on provider support. The client cannot enforce simultaneous use on other devices.
- Series grouping recognises S01E02 and 1x02 names. Optional M3U attributes include collection, cast, director, year, plot, release, trailer, intro and recap. Intro and recap are skip-to times in seconds. Trailers require playable HTTPS media. Catch-up supports an absolute HTTPS catchup-source with {utc} and {duration} in seconds.
- New content is inferred from playlist changes. Recommendations use local groups and viewing history. Release dates and metadata come from the playlist. No external metadata catalogue is configured.
- The player uses AVPlayer on iOS and Media3 on Android. Codec support depends on device and format. No transcoding or DRM service is included.

## Development

The original SwiftUI library, parser, secure store and player are in Sources. Shell.swift integrates the bundled Web catalogue with the native player. Android uses the same offline UI with a Java bridge. Restrict both bridges to bundled content. Never navigate the privileged WebView to a remote page.

Run these commands from the repository root with Node 24, Python 3.12 and Chrome or Chromium available.

```sh
node Tests/library.test.js
npm install --no-save playwright@1.56.1
CHROMIUM=/usr/bin/chromium node Tests/ui.cjs
python3 -m pip install -r Server/requirements.txt
python3 -m unittest discover Server
```

For Android use JDK 17, Android SDK 35 and Gradle 8.11.1. Run `gradle -p android assembleDebug`. On macOS use `xcodegen generate` and the commands in .github/workflows/ios.yml. Never commit signing keys or provider data.

See [deployment and acceptance notes](DEPLOYMENT.md) for missing inputs, optional services and limits.
