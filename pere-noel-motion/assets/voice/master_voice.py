"""Voice-over mastering for « Père Noël & Cie ».

Takes the raw TTS takes in assets/voice/raw/vNN.wav and writes the finished lines to assets/voice/vNN.wav:
trim to the speech (30 ms pads), high-pass, warmth, de-mud, presence and air EQ, de-esser, gentle
compression, every line at the same loudness (-17 LUFS), true-peak limit at -1.5 dBTP, 48 kHz mono.
Prints the new durations as JSON, for the clips in index.html and the music ducking.

Run:  python3 assets/voice/master_voice.py
"""

import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
TARGET_LUFS = -17.0

CHAIN = ",".join(
    [
        "highpass=f=75:p=2",
        "equalizer=f=190:t=q:w=0.9:g=1.5",  # warmth
        "equalizer=f=420:t=q:w=1.2:g=-2.0",  # less boxy
        "equalizer=f=3300:t=q:w=1.3:g=2.5",  # presence, intelligibility over the music
        "treble=g=2.0:f=9500",  # air
        "deesser=i=0.35:m=0.5:f=0.5",
        "acompressor=threshold=-21dB:ratio=2.8:attack=6:release=110:makeup=2:knee=4",
    ]
)


def run(args):
    return subprocess.run(args, capture_output=True, text=True, check=True)


def speech_bounds(path):
    """First and last sample above -45 dBFS, in seconds."""
    out = run(["ffmpeg", "-hide_banner", "-i", path, "-af", "silencedetect=n=-45dB:d=0.12", "-f", "null", "-"]).stderr
    dur = float(re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).groups()[2])
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]
    head = ends[0] if starts and starts[0] < 0.01 and ends else 0.0
    tail = dur
    if starts and (not ends or starts[-1] > ends[-1]):
        tail = starts[-1]
    return max(0.0, head - 0.03), min(dur, tail + 0.03)


def loudness(path):
    out = run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128", "-f", "null", "-"]).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])


def main():
    names = sorted(f for f in os.listdir(RAW) if re.fullmatch(r"v\d\d\.wav", f))
    durations = {}
    for name in names:
        src = os.path.join(RAW, name)
        tmp = os.path.join(HERE, "_tmp_" + name)
        dst = os.path.join(HERE, name)
        a, b = speech_bounds(src)
        run(["ffmpeg", "-y", "-v", "error", "-i", src, "-af", f"atrim={a}:{b},asetpts=N/SR/TB,aresample=48000,{CHAIN}", "-ac", "1", tmp])
        gain = TARGET_LUFS - loudness(tmp)
        run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", tmp,
                "-af", f"volume={gain:.2f}dB,alimiter=limit=0.84:attack=2:release=40:level=false,afade=t=in:d=0.01,areverse,afade=t=in:d=0.04,areverse",
                "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", dst,
            ]
        )
        os.remove(tmp)
        d = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst]).stdout)
        durations[name[:-4]] = round(d, 3)
        print(f"{name}: {d:.3f} s, {loudness(dst):.1f} LUFS", file=sys.stderr)
    print(json.dumps(durations))


if __name__ == "__main__":
    main()
