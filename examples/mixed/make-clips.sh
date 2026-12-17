#!/bin/sh
# Makes the clips of the mixed-media story with ffmpeg. They are test
# patterns, not footage: what matters is that no two are encoded alike.
# The clips are not kept in the repository; run this to build them.
#
#   sh examples/mixed/make-clips.sh
#
# Any clip can be swapped for a real one of the same name (a phone video,
# say); run `node cli.ts pack examples/mixed --probe` afterwards so the
# document records its length and size.
set -e
cd "$(dirname "$0")"
rm -rf clips
mkdir -p clips/stream
ff() { ffmpeg -loglevel error -y "$@"; }
tone() { echo "sine=frequency=$1:sample_rate=$2:duration=$3"; }

# H.264, 1280x720, 30 fps, stereo AAC at 48 kHz, MP4
ff -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=4" -f lavfi -i "$(tone 330 48000 4)" \
   -c:v libx264 -pix_fmt yuv420p -c:a aac -ac 2 -shortest clips/open.mp4

# HEVC, 1920x1080, 25 fps, mono AAC at 44.1 kHz, MP4
ff -f lavfi -i "smptehdbars=size=1920x1080:rate=25:duration=4" -f lavfi -i "$(tone 440 44100 4)" \
   -c:v libx265 -tag:v hvc1 -pix_fmt yuv420p -x265-params log-level=error -c:a aac -ac 1 -shortest clips/wide.mp4

# VP9, 640x360, 24 fps, Opus, WebM
ff -f lavfi -i "mandelbrot=size=640x360:rate=24" -f lavfi -i "$(tone 550 48000 4)" \
   -t 4 -c:v libvpx-vp9 -b:v 600k -pix_fmt yuv420p -c:a libopus clips/small.webm

# An HLS stream: H.264, 854x480, 30 fps, AAC, in two-second segments
ff -f lavfi -i "testsrc=size=854x480:rate=30:duration=6" -f lavfi -i "$(tone 660 48000 6)" \
   -c:v libx264 -pix_fmt yuv420p -g 60 -keyint_min 60 -sc_threshold 0 -c:a aac -ac 2 -shortest \
   -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_filename "clips/stream/part%d.ts" clips/stream/index.m3u8

# Held upright, as a phone films: H.264, 720x1280, 60 fps, no sound, MOV
ff -f lavfi -i "rgbtestsrc=size=720x1280:rate=60:duration=3" -c:v libx264 -pix_fmt yuv420p -an clips/upright.mov

# The same encoding as the opening clip, so the two can be joined without re-encoding
ff -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=4" -f lavfi -i "$(tone 220 48000 4)" \
   -vf hue=h=120 -c:v libx264 -pix_fmt yuv420p -c:a aac -ac 2 -shortest clips/last.mp4

ls -1 clips clips/stream | grep -c '\.' | xargs echo "clips made, files:"
