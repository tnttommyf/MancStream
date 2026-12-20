# Deployment and acceptance notes

## Services to provision

Watch Together and manual encrypted sync are optional. Local playback needs neither. No public backend has been provisioned.

Install Server/requirements.txt in a Python 3.12 virtual environment. Run each service in its own supervised process from the repository root.

| Command | Loopback listener | Public route to configure |
| --- | --- | --- |
| python3 Server/rooms.py | 127.0.0.1 port 8765 | wss://YOUR-HOST/rooms |
| python3 Server/sync.py | 127.0.0.1 port 8766 | wss://YOUR-HOST/sync |

Supply a hostname, TLS certificate and reverse proxy with WebSocket upgrades. Keep loopback listeners private. Limit connection creation, join attempts and upload rates per client at the proxy before exposing either route. Disable request body logging and avoid logging credentials, codes or tokens. Each service holds state in one process. Restarts clear sessions and snapshots. Horizontal scaling requires shared state or session routing.

**Watch Together.** Enter the rooms endpoint on both devices. Host, share the six-digit code privately and join within 15 minutes. Both people must select the same title from their own sources. The service exchanges roles, one-time codes, reconnect tokens, playback positions and play/pause commands. The faster player waits from five seconds of drift until the gap is below 0.75 seconds. No video, provider login or stream address is exchanged. A room accommodates two people and expires after 12 hours. Reconnection relies on an in-memory token. Native controls are still accessible to the guest. Host seeking and concurrent buffering need further device verification.

**Sync.** Use Storage & Backup and a unique high-entropy passphrase of at least 16 characters. Send from one device, then receive on the other with the same passphrase and endpoint. Upload replaces that passphrase's previous snapshot. Anyone with the passphrase can retrieve or overwrite it. Snapshots are encrypted on the client using PBKDF2-SHA256 with 600,000 iterations and AES-GCM. One encrypted message must fit within 2 MiB. The relay stops serving a snapshot after 24 hours and removes expired entries on subsequent requests. Matching across devices requires identical stream URLs. Web Crypto must be available in the embedded browser. Keep an independent backup.

## Outstanding release work

| Area | Remaining work or input |
| --- | --- |
| Artwork | 13 original JPEGs are included. Slots 13 and 15–18 await original artwork. Supply dedicated app icon assets for release. See ARTWORK.md. |
| Signing | Supply an Apple team, provisioning profiles, certificates and App Store Connect access for distribution. Supply a persistent Android upload key and Play Console access. Keep secrets in protected CI storage. |
| Remote notifications | Supply APNs and FCM configuration, entitlements and a notification backend. Device reminders and local alerts for new episodes, seasons and provider-labelled film collections are implemented. Dedicated remote season, sequel and episode alerts are outstanding. Holiday dates are manual. Android reminders use inexact alarms and are not restored after reboot. |
| Refresh | Launch and active foreground checks support 3, 6, 12, 24, 48 and 62 hours. Reliable background jobs while the app is suspended are outstanding. Imported playlists are copies. Reimport to change their contents. |
| Metadata | Supply authorised sample feeds for interoperability testing. External cast, director, release, poster and trailer enrichment requires a licensed metadata service and any necessary API keys. |
| Playback | Test Cast with Google Play Services and a receiver. Default Media Receiver is configured. AirPlay uses Apple's player. Volume enhancement is Android-only. Mini-player behaviour differs by platform. Verify gesture conflicts, captions, audio tracks, lock screen and PiP on physical devices. |
| Personal data | Sync is manual. No continuous conflict resolution or account recovery. The legacy iOS view has separate preferences. Device caches and OS-managed buffers may persist after clearing the application URL cache. |
| Production validation | Complete localization review, accessibility review, provider-specific playback, large-playlist performance and device testing before store submission. |

## Physical-device acceptance checks

- Install on a clean iPhone and Android phone. Import two authorised playlists and one file. Select the second source, restart, and verify selection, progress, favourites and history after a refresh and a failed refresh.
- Play a film, seek, lock, resume and rotate. Test an episode boundary with both Cancel and autoplay. Verify playback and sound stop on sleep expiry.
- Compare XMLTV times with the device timezone. Try a reminder during quiet hours. Test two and four previews only with a subscription permitting those connections.
- Pair the two devices through a configured TLS endpoint. Verify host pause, five-second drift, reconnection after network loss, code replay rejection and release of both players on leave.
- Export a backup, confirm a wrong password fails, then restore on a matching source. Verify the raw snapshot and relay logs contain no source credentials.
