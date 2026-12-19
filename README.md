# MancStream

Native iOS IPTV player for lawful personal streams. No channels, providers, subscriptions or access credentials included.

## Features
- M3U/M3U8 link, local playlist file, direct stream, compatible Xtream-style provider credentials.
- Multiple saved sources with a quick switcher, separate playlists, recent playlist restoration, in-memory cache of the last three playlists and manual refresh; local Keychain credential storage, search, group filters, live/film/series classification, favorites.
- Native AVPlayer playback of formats supported by iOS (primarily HLS and compatible MP4); DRM integrations, arbitrary provider logins, and transcoding are not included.
- HTTPS by default; optional unencrypted HTTP for explicitly trusted legacy sources. Never use HTTPS credentials over HTTP.
- Native iOS Picture in Picture and background audio mode. Sleep timer with 15, 30, 45, 60, 90 or 120 minutes, countdown, cancellation and stream disconnect.
- No backend or account telemetry.

## Build
GitHub Actions uses XcodeGen, validates the parser, compiles for iPhone, and packages an unsigned IPA artifact. The IPA requires signing before installation. It is not an App Store distribution.
