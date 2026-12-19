"""Music bed for "Père Noël & Cie" — synthesised, deterministic.

Music box / celesta, glockenspiel, pizzicato bass (Karplus-Strong), soft pad,
sleigh bells, light kick. 120 BPM, bar lines on odd seconds so the sleigh
launches on a downbeat at 29.0 s. The chorus is the public-domain
"Jingle Bells" (J. Pierpont, 1857). Ducks under the voice-over lines.

Run:  python3 assets/music/make_bed.py  ->  assets/music/bed.wav
"""

import os
import wave

import numpy as np

SR = 44100
DUR = 46.0
N = int(SR * DUR)
rng = np.random.default_rng(1224)

L = np.zeros(N)
R = np.zeros(N)


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def n(name):
    pitch, octave = name[:-1], int(name[-1])
    return 12 * (octave + 1) + NOTE[pitch]


def place(sig, t0, pan=0.0, gain=1.0):
    i0 = int(round(t0 * SR))
    if i0 >= N:
        return
    sig = sig[: N - i0] * gain
    lg = np.cos((pan + 1) * np.pi / 4)
    rg = np.sin((pan + 1) * np.pi / 4)
    L[i0 : i0 + len(sig)] += sig * lg
    R[i0 : i0 + len(sig)] += sig * rg


def env_ar(length, attack=0.004, release=0.05):
    t = np.arange(length) / SR
    e = np.minimum(1.0, t / attack)
    rel = int(release * SR)
    if rel > 0 and rel < length:
        e[-rel:] *= np.linspace(1, 0, rel)
    return e


def celesta(m, dur, vel=1.0):
    f = midi(m)
    length = int(min(dur + 1.4, 3.0) * SR)
    t = np.arange(length) / SR
    x = (
        np.sin(2 * np.pi * f * t) * np.exp(-t / 1.1)
        + 0.30 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.32)
        + 0.10 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t / 0.14)
        + 0.06 * np.sin(2 * np.pi * 4.18 * f * t) * np.exp(-t / 0.05)
    )
    return x * env_ar(length, 0.003, 0.12) * vel


def glock(m, vel=1.0):
    f = midi(m)
    length = int(2.2 * SR)
    t = np.arange(length) / SR
    x = (
        np.sin(2 * np.pi * f * t) * np.exp(-t / 0.8)
        + 0.32 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t / 0.22)
        + 0.14 * np.sin(2 * np.pi * 5.40 * f * t) * np.exp(-t / 0.09)
    )
    return x * env_ar(length, 0.002, 0.1) * vel


def pizz(m, dur=0.45, vel=1.0):
    """Karplus-Strong pluck, vectorised by period."""
    f = midi(m)
    period = int(round(SR / f))
    length = int((dur + 0.25) * SR)
    burst = rng.uniform(-1, 1, period)
    # soften the excitation for a round pizzicato
    for _ in range(3):
        burst = 0.5 * (burst + np.roll(burst, 1))
    out = np.zeros(length + period + 1)
    out[:period] = burst
    decay = 0.996
    k = period
    while k < length:
        seg = out[k - period : k - period + period + 1]
        blk = 0.5 * (seg[:-1] + seg[1:]) * decay
        end = min(k + period, length)
        out[k:end] = blk[: end - k]
        k += period
    x = out[:length]
    x = x * env_ar(length, 0.002, 0.18)
    # body: a little low-end
    t = np.arange(length) / SR
    x += 0.35 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.18)
    return x * vel


def pad(ms, dur, vel=1.0):
    length = int((dur + 0.7) * SR)
    t = np.arange(length) / SR
    x = np.zeros(length)
    for m in ms:
        for det in (-0.0035, 0.0035):
            f = midi(m) * (1 + det)
            for h in range(1, 9):
                x += np.sin(2 * np.pi * f * h * t + h) / h**1.9
    e = np.minimum(1, t / 0.45) * np.where(t > dur, np.exp(-(t - dur) / 0.25), 1.0)
    return x * e * vel / (len(ms) * 3)


def bells(vel=1.0, accent=False):
    length = int(0.22 * SR)
    t = np.arange(length) / SR
    x = np.zeros(length)
    for _ in range(7):
        f = rng.uniform(4200, 9800)
        x += np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / rng.uniform(0.03, 0.09))
    noise = rng.uniform(-1, 1, length)
    noise = noise - np.concatenate([[0], noise[:-1]])
    x += 0.5 * noise * np.exp(-t / 0.02)
    return x * vel * (1.3 if accent else 1.0) / 6


def kick(vel=1.0):
    length = int(0.35 * SR)
    t = np.arange(length) / SR
    f = 48 + 70 * np.exp(-t / 0.04)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / 0.2) * env_ar(length, 0.002, 0.05) * vel


def tick(vel=1.0):
    length = int(0.06 * SR)
    t = np.arange(length) / SR
    x = np.sin(2 * np.pi * 1150 * t) * np.exp(-t / 0.018) + 0.6 * np.sin(2 * np.pi * 1730 * t) * np.exp(-t / 0.012)
    return x * vel


CH = {
    "G": ["G", "B", "D"],
    "Em": ["E", "G", "B"],
    "C": ["C", "E", "G"],
    "D": ["D", "F#", "A"],
    "A7": ["A", "C#", "E"],
    "D7": ["D", "F#", "A"],
}
ROOT = {"G": "G", "Em": "E", "C": "C", "D": "D", "A7": "A", "D7": "D"}


def chord_midis(name, octave):
    out = []
    last = -1
    for p in CH[name]:
        m = 12 * (octave + 1) + NOTE[p]
        while m <= last:
            m += 12
        out.append(m)
        last = m
    return out


BEAT = 0.5

# ---------------------------------------------------------------- 0–13: night magic
intro = [(0.0, "G", 1.0), (1.0, "G", 2.0), (3.0, "Em", 2.0), (5.0, "C", 2.0), (7.0, "D", 2.0), (9.0, "Em", 2.0), (11.0, "D", 2.0)]
for t0, ch, length in intro:
    tones = chord_midis(ch, 4)
    pattern = [tones[0], tones[1], tones[2], tones[0] + 12, tones[2], tones[1], tones[2], tones[0] + 12]
    steps = int(length / (BEAT / 2))
    for i in range(steps):
        tt = t0 + i * BEAT / 2
        vel = 0.16 + 0.10 * (tt / 13.0)
        if t0 == 11.0:
            # rising run into the reveal
            m = tones[i % 3] + 12 * (i // 3)
            place(celesta(m, 0.25, vel * 1.1), tt, pan=-0.2)
        else:
            place(celesta(pattern[i % 8], 0.25, vel), tt, pan=-0.2)
    if t0 >= 5.0:
        place(pad(chord_midis(ch, 3), length, 0.07), t0, pan=0.1)
        for b in range(int(length / BEAT)):
            if b % 2 == 0:
                m = n(ROOT[ch] + "2") if b % 4 == 0 else n(ROOT[ch] + "2") + 7
                place(pizz(m, 0.4, 0.5), t0 + b * BEAT, pan=0.0)
    if t0 >= 9.0:
        for i in range(int(length / (BEAT / 2))):
            tt = t0 + i * BEAT / 2
            place(bells(0.06 + 0.10 * (tt - 9) / 4, i % 2 == 1), tt, pan=0.35)

# ---------------------------------------------------------------- 13.0: the reveal hit
for m in chord_midis("G", 4) + [n("G5")]:
    place(celesta(m, 1.8, 0.32), 13.0, pan=-0.15)
for m in [n("G5"), n("B5"), n("D6")]:
    place(glock(m, 0.18), 13.0, pan=0.25)
place(pizz(n("G2"), 1.0, 0.9), 13.0)
place(kick(0.55), 13.0)
place(bells(0.35, True), 13.0, pan=0.35)
place(pad(chord_midis("G", 3), 1.9, 0.09), 13.0)

# ---------------------------------------------------------------- 15–28: the workshop
groove = [(15.0, "G"), (17.0, "Em"), (19.0, "C"), (21.0, "D"), (23.0, "G"), (25.0, "C"), (27.0, "D")]
for t0, ch in groove:
    length = 2.0 if t0 < 27.0 else 1.0
    tones = chord_midis(ch, 4)
    osti = [tones[0], tones[2], tones[1] + 12, tones[2]]
    for i in range(int(length / (BEAT / 2))):
        tt = t0 + i * BEAT / 2
        place(celesta(osti[i % 4], 0.2, 0.17), tt, pan=-0.25)
        place(tick(0.05 if i % 2 else 0.0), tt, pan=0.2)
        place(bells(0.05, i % 4 == 2), tt, pan=0.4)
    for b in range(int(length / BEAT)):
        root = n(ROOT[ch] + "2")
        m = root if b % 2 == 0 else root + 7
        place(pizz(m, 0.3, 0.55), t0 + b * BEAT)
        if b % 2 == 0:
            place(kick(0.32), t0 + b * BEAT)
    place(pad(chord_midis(ch, 3), length, 0.055), t0, pan=0.1)
    # a small glockenspiel figure every other bar
    if t0 in (17.0, 21.0, 25.0):
        fig = [tones[2] + 12, tones[1] + 12, tones[0] + 12]
        for j, m in enumerate(fig):
            place(glock(m, 0.12), t0 + 1.0 + j * 0.25, pan=0.3)

# ---------------------------------------------------------------- 28–29: the held breath (riser SFX plays here)

# ---------------------------------------------------------------- 29–45: the chorus, sleigh in the air
q, h, w, e, dq = BEAT, 2 * BEAT, 4 * BEAT, BEAT / 2, 1.5 * BEAT
melody = [
    ("B4", q), ("B4", q), ("B4", h),
    ("B4", q), ("B4", q), ("B4", h),
    ("B4", q), ("D5", q), ("G4", dq), ("A4", e),
    ("B4", w),
    ("C5", q), ("C5", q), ("C5", dq), ("C5", e),
    ("C5", q), ("B4", q), ("B4", q), ("B4", e), ("B4", e),
    ("B4", q), ("A4", q), ("A4", q), ("B4", q),
    ("A4", h), ("D5", h),
]
tt = 29.0
for name, d in melody:
    m = n(name)
    place(celesta(m + 12, d, 0.34), tt, pan=-0.1)
    place(glock(m + 12, 0.10), tt, pan=0.3)
    tt += d
assert abs(tt - 45.0) < 1e-6, tt
chorus = ["G", "G", "G", "G", "C", "G", "A7", "D7"]
for i, ch in enumerate(chorus):
    t0 = 29.0 + i * 2.0
    root = n(ROOT[ch] + "2")
    for b in range(4):
        m = root if b % 2 == 0 else root + 7
        place(pizz(m, 0.35, 0.7), t0 + b * BEAT)
        if b % 2 == 0:
            place(kick(0.45), t0 + b * BEAT)
    for j in range(8):
        place(bells(0.10, j % 2 == 1), t0 + j * BEAT / 2, pan=0.4)
    place(pad(chord_midis(ch, 3), 2.0, 0.065), t0, pan=0.1)
    # off-beat chord stabs on the celesta
    for b in (1, 3):
        for m in chord_midis(ch, 4):
            place(celesta(m, 0.2, 0.07), t0 + b * BEAT, pan=-0.3)

# ---------------------------------------------------------------- 45: home
for m in chord_midis("G", 4) + [n("G5"), n("B5")]:
    place(celesta(m, 1.0, 0.3), 45.0, pan=-0.1)
place(glock(n("G6"), 0.14), 45.0, pan=0.3)
place(pizz(n("G2"), 0.9, 0.8), 45.0)
place(bells(0.3, True), 45.0, pan=0.4)
place(pad(chord_midis("G", 3), 0.9, 0.08), 45.0)

# ---------------------------------------------------------------- room: reverb
def reverb(x, seconds=1.6, seed=7):
    r = np.random.default_rng(seed)
    length = int(seconds * SR)
    t = np.arange(length) / SR
    ir = r.normal(0, 1, length) * np.exp(-t / (seconds / 6.9))
    for _ in range(4):
        ir = 0.5 * (ir + np.concatenate([[0], ir[:-1]]))
    ir[: int(0.012 * SR)] = 0
    ir /= np.sqrt(np.sum(ir**2))
    size = 1
    while size < len(x) + length:
        size *= 2
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return y


wetL = reverb(L, seed=7)
wetR = reverb(R, seed=8)
outL = L + 0.28 * wetL
outR = R + 0.28 * wetR

# ---------------------------------------------------------------- duck under the voice
# the voice-over clips, read from the composition so the ducking follows every edit
import re as _re

_html = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "index.html"), encoding="utf-8").read()
vo = [
    (float(m.group(1)), float(m.group(2)))
    for m in _re.finditer(r'<audio id="vo\d+"[^>]*data-start="([\d.]+)" data-duration="([\d.]+)"', _html)
]
assert len(vo) == 11, vo
tt = np.arange(N) / SR
duck = np.ones(N)
for s0, d in vo:
    a = np.clip((tt - (s0 - 0.12)) / 0.12, 0, 1) * np.clip(((s0 + d + 0.25) - tt) / 0.25, 0, 1)
    duck = np.minimum(duck, 1 - 0.6 * a)
outL *= duck
outR *= duck

# a quiet breath before the launch, then the end fades out
fade = np.ones(N)
fade *= np.where((tt > 27.85) & (tt < 29.0), np.clip((28.0 - tt) / 0.15, 0, 1), 1)
fade *= np.where(tt > 45.6, np.clip((46.0 - tt) / 0.4, 0, 1), 1)
outL *= fade
outR *= fade

peak = max(np.max(np.abs(outL)), np.max(np.abs(outR)))
gain = 10 ** (-1.5 / 20) / peak
outL = np.tanh(outL * gain * 1.05) / np.tanh(1.05)
outR = np.tanh(outR * gain * 1.05) / np.tanh(1.05)

data = np.stack([outL, outR], axis=1)
data = np.clip(data * 32767 * 0.94, -32768, 32767).astype(np.int16)
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bed.wav")
with wave.open(path, "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(data.tobytes())
print("wrote", path, f"{N / SR:.2f}s")
