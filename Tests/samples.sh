#!/bin/bash
set -eu
cd "$(dirname "$0")/Media"
video(){ ffmpeg -loglevel error -y -f lavfi -i color=navy:s=128x96:r=12:d=2 -c:v "$@" ; }
video libx264 -movflags faststart h264.mp4
video libx264 h264.mkv
video libx264 h264.mov
video libx264 h264.m4v
video libx264 h264.ts
video libx264 -g 12 -hls_time 1 hls.m3u8
video libx265 -x265-params log-level=error:pools=1 -tag:v hvc1 hevc.mp4
video libaom-av1 -cpu-used 8 av1.mp4
video libvpx vp8.webm
video libvpx-vp9 vp9.webm
video mpeg4 mpeg4.avi
video wmv2 wmv.wmv
ffmpeg -loglevel error -y -f lavfi -i color=navy:s=128x96:r=25:d=2 -c:v mpeg2video mpeg2.mpg
for pair in aac:m4a ac3:ac3 eac3:eac3 dca:dts libmp3lame:mp3 libopus:opus; do
 ffmpeg -loglevel error -y -f lavfi -i sine=duration=2:sample_rate=48000 -ac 2 -c:a "${pair%:*}" -strict -2 "tone.${pair#*:}"
done
video flv legacy.flv
ffmpeg -loglevel error -y -f lavfi -i sine=duration=2 -c:a flac tone.flac
