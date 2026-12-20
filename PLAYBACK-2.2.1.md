# MancStream 2.2.1 (7)

Private device build. Keep the existing identifier com.mancstream.iptv, signing team, application identifier and keychain access group. Sign the IPA locally before installing over the old build. Do not remove the previous installation. The IPA contains no provider credentials.

AVPlayer remains the primary player. A VOD format failure, an unsupported byte-range response or a prolonged stall can activate the in-app KSMEPlayer decoder. Both paths use the provider URL and saved position. Normal playback does not trigger a preceding HEAD or range probe. A missing extension stays absent. A provider URL or metadata correction can be attempted after failure. Stream redirects and byte ranges are handled by each engine. Provider API redirects retain the existing same-host restriction. Live TV stays on AVPlayer. No app-specific authentication headers are sent to arbitrary redirect targets.

The secondary decoder uses VideoToolbox where possible, with FFmpeg software decoding where available. Its PiP controller uses AVSampleBufferDisplayLayer and is offered when the system permits PiP. It does not duplicate every AVKit control. Dolby/DTS capabilities, alternate tracks, subtitles, background sound, PiP transitions and reconnection need device testing.

Images are fetched from the playlist and then from get_vod_info, cached as protected JPEG thumbnails in Caches/Posters221 and requested from visible rows in groups of up to four. TMDB is optional and disabled by default. A private build may supply TMDBReadToken in Info.plist. A bundled token is extractable, so use a service relay before public distribution. Only an exact TMDB ID and title plus a matching year when available are accepted. No app-owned TMDB key is included.

Timing values in UserDefaults use the ms. prefix with startup (web coordinator to first catalogue), api, apiFirstByte, resolve (local lookup), buffer, firstFrame and poster. No addresses, credentials or titles are part of these timing keys. Use Instruments on the signed device to measure process launch, CPU and peak memory. Run node Tests/bench.cjs OLD_TREE NEW_TREE for the Chromium workload. Tests/samples.py serves synthetic loopback files with HTTP byte ranges. Tests/DecoderTests.swift runs only in the CI simulator scheme.

KSPlayer 2.3.4 (https://github.com/kingslay/KSPlayer/tree/2.3.4) is GPLv3. It depends on FFmpegKit (https://github.com/kingslay/FFmpegKit). Review all licences, corresponding source and redistribution obligations before providing builds to third parties.
