"""Voice-over takes for « Père Noël & Cie » with Chatterbox Multilingual (Resemble AI, MIT licence).

For every line: several seeded takes with their own direction (expressiveness, pacing), each one transcribed
by Whisper and scored. The take that says the words exactly (compared by sound), fits its slot in the edit,
is not hurried, does not start or stop in the middle of a sound, has no mumbled word and reads the most
clearly is copied to
raw/vNN.wav; master_voice.py then finishes it. The scores are in takes_report.json.

Takes 0-3 are directed (more expressive, a little slower or faster from take to take); takes 4 and up use
calmer settings, for short lines that tend to trail off into invented syllables. A take is fully set by its
line and its number (seed and settings), so it can be made again with --redo.

The untrimmed take is kept in raw/takes/full/; the trimmed one in raw/takes/ ends at the first real
silence after the last expected word (found by Whisper, then checked on the waveform), so no word is cut short.

Run (Python 3.11 env with chatterbox-tts and faster-whisper):
  python assets/voice/make_voice.py [--takes 4] [--start 4] [--only v04,v09]   make takes, then pick
  python assets/voice/make_voice.py --rescore                                  pick again from the takes on disk
  python assets/voice/make_voice.py --redo v05:7,v08:6                         make those takes again
"""

import argparse
import json
import os
import re
import glob
import shutil
import unicodedata

import numpy as np
import soundfile as sf

import torch
import torchaudio

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
TAKES = os.path.join(RAW, "takes")
FULL = os.path.join(TAKES, "full")
CALM_FROM = 4  # takes from this number on use the calmer settings

# id, text, max seconds in the edit, expressiveness (exaggeration), pacing (cfg weight, lower = slower)
LINES = [
    ("v01", "Le vingt-quatre décembre, Léa poste sa lettre.", 3.9, 0.55, 0.45),
    ("v02", "Ce soir-là, des millions d'enfants font pareil.", 2.8, 0.6, 0.5),
    ("v03", "Et pour tout livrer, il n'y a qu'une seule nuit.", 2.8, 0.6, 0.5),
    ("v04", "Heureusement, le Père Noël, c'est une entreprise.", 2.9, 0.75, 0.45),
    ("v05", "Chaque lettre est lue, et triée.", 2.0, 0.5, 0.5),
    ("v06", "Chaque cadeau, fabriqué sur mesure.", 2.6, 0.5, 0.5),
    ("v07", "Emballé avec soin.", 1.8, 0.55, 0.45),
    ("v08", "Et chargé à bord, pile à l'heure.", 2.6, 0.55, 0.5),  # was « à la seconde près », which the model rarely said cleanly
    ("v09", "Puis, direction les toits ! Une cheminée après l'autre.", 3.8, 0.75, 0.5),
    ("v10", "Au réveil, tout est là.", 2.1, 0.45, 0.35),
    ("v11", "Père Noël et Compagnie. Livré avant le matin.", 4.2, 0.6, 0.45),
]


def norm_words(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = s.replace("24", "vingt-quatre").replace("&", "et").replace("cie", "compagnie")
    s = re.sub(r"[^a-z0-9' -]", " ", s).replace("-", " ").replace("'", " ")
    return s.split()


def phon(s):
    """A crude French sound string: no accents, no word gaps, silent endings and homophones folded
    (emballé = emballez, est lue = élu, chargé = charger)."""
    out = []
    for w in norm_words(s):
        if w in ("est", "et", "es"):
            w = "e"
        w = re.sub(r"(ees|ee|es|ez|er)$", "e", w) if len(w) > 3 else w
        w = re.sub(r"(?<=[aeiouy])[stxdz]$", "", w) if len(w) > 2 else w
        w = re.sub(r"(?<=[^aeiouy])s$", "", w) if len(w) > 3 else w
        out.append(w)
    t = "".join(out).replace("qu", "k").replace("ph", "f")
    return re.sub(r"(.)\1+", r"\1", t)


def syllables(text):
    """Rough French syllable count: vowel groups, an accented e or a diaeresis starts its own (Lé-a, No-ël),
    a final mute e does not count (lettre, triée)."""
    n = 0
    for w in re.findall(r"[a-zàâäéèêëîïôöùûüç]+", text.lower().replace("qu", "k")):
        g = re.findall(r"[éèêë]|[aeiouyàâäîïôöùûü]+", w)
        if len(g) > 1 and w.endswith(("e", "es")) and g[-1] == "e":
            g = g[:-1]
        n += len(g)
    return n


def cer(ref, hyp):
    """Edit distance between the sound strings, over the length of the line."""
    r, h = phon(ref), phon(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(h)] / max(1, len(r))


def settings(k, exa, cfg):
    """Seed, expressiveness, pacing and temperature of take k."""
    if k >= CALM_FROM:
        return 1000 + 17 * k, min(exa + (k % 2) * 0.1, 0.45), 0.6, 0.6
    return 1000 + 17 * k, exa + (k % 2) * 0.1, cfg - ((k // 2) % 2) * 0.05, 0.75


def frames_db(x, sr, hop=0.01):
    n = int(hop * sr)
    m = len(x) // n
    r = np.sqrt((x[: m * n].reshape(m, n) ** 2).mean(1) + 1e-12)
    return 20 * np.log10(r / r.max())


def cut_to_words(full, out, text, asr):
    """Keep only the expected words: a take can trail off into invented syllables after the line.
    Whisper finds the last expected word; the cut then goes to the first silence of at least 120 ms after it
    (longer than the closure of a t or a k inside a word), so the word is never clipped."""
    x, sr = sf.read(full)
    segs, _ = asr.transcribe(full, language="fr", beam_size=5, word_timestamps=True)
    words = [w for s in segs for w in s.words]
    ref = norm_words(text)
    end = None
    count = 0
    for w in words:  # searched from the start, so a trailing babble cannot be picked
        count += len(norm_words(w.word))
        if ref[-1] in norm_words(w.word) and count >= len(ref) - 2:
            end = w.end
            break
    db = frames_db(x, sr)
    quiet = db < -38
    b = len(db)
    if end is not None:
        e0 = max(0, int(end / 0.01) - 3)
        b = None
        for f in range(e0, min(len(db), e0 + 60)):
            if quiet[f : f + 12].all():
                b = f + 3
                break
        if b is None:  # no silence before something else starts: cut at the quietest point
            win = db[e0 : e0 + 30]
            b = e0 + int(np.argmin(win)) if len(win) else len(db)
    a = 0
    if words:
        s0 = int(words[0].start / 0.01)
        for f in range(min(s0, len(db) - 1), max(-1, s0 - 50), -1):
            if quiet[max(0, f - 8) : f + 1].all():
                a = max(0, f - 2)
                break
    n = int(0.01 * sr)
    sf.write(out, x[a * n : b * n], sr)


def edges_db(path):
    """Level of the first and last 30 ms against the loudest 10 ms: near 0 means the take starts or stops
    in the middle of a sound."""
    x, sr = sf.read(path)
    db = frames_db(x, sr)
    return float(db[:3].max()), float(db[-3:].max())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", default=None, help="reference voice (wav, 6-12 s)")
    ap.add_argument("--takes", type=int, default=4)
    ap.add_argument("--only", default="")
    ap.add_argument("--tag", default="", help="suffix for the take files (A/B tests)")
    ap.add_argument("--no-pick", action="store_true", help="only make and score takes")
    ap.add_argument("--start", type=int, default=0, help="first take number (adds takes to the existing ones)")
    ap.add_argument("--rescore", action="store_true", help="score the existing takes again, make none")
    ap.add_argument("--redo", default="", help="make these takes again, e.g. v05:7,v08:6, then pick")
    args = ap.parse_args()
    only = set(filter(None, args.only.split(",")))
    redo = {}
    for item in filter(None, args.redo.split(",")):
        vid, k = item.split(":")
        redo.setdefault(vid, []).append(int(k))
    if redo:
        only = set(redo)

    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    from faster_whisper import WhisperModel

    torch.set_num_threads(os.cpu_count() or 4)
    tts = None if args.rescore else ChatterboxMultilingualTTS.from_pretrained(device="cpu")
    asr = WhisperModel("small", device="cpu", compute_type="int8")
    os.makedirs(FULL, exist_ok=True)
    report = {}
    for vid, text, max_s, exa, cfg in LINES:
        if only and vid not in only:
            continue
        scored = []
        if not args.rescore:
            for k in redo.get(vid) or range(args.start, args.start + args.takes):
                seed, e, c, temp = settings(k, exa, cfg)
                torch.manual_seed(seed)
                wav = tts.generate(text, language_id="fr", audio_prompt_path=args.ref, exaggeration=e, cfg_weight=c, temperature=temp)
                name = f"{vid}{args.tag}_{k}.wav"
                torchaudio.save(os.path.join(FULL, name), wav.cpu(), tts.sr)
                cut_to_words(os.path.join(FULL, name), os.path.join(TAKES, name), text, asr)
        for path in sorted(glob.glob(os.path.join(TAKES, f"{vid}{args.tag}_*.wav"))):
            k = int(path.rsplit("_", 1)[1][:-4])
            segs, _ = asr.transcribe(path, language="fr", beam_size=5, word_timestamps=True)
            segs = list(segs)
            hyp = " ".join(s.text.strip() for s in segs)
            words = [w for s in segs for w in s.words]
            # the least clear content word: short words are skipped (Whisper hesitates between homophones such as
            # « est lue » and « élu », which says nothing about the diction), and so is the very first onset
            content = [w for w in words[1:] if len(re.sub(r"[^\w]", "", w.word)) >= 4] or words[1:]
            weakest = min(content, key=lambda w: w.probability) if content else None
            weak = 1 - weakest.probability if weakest else 1.0
            lp = sum(s.avg_logprob for s in segs) / max(1, len(segs))
            dur = sf.info(path).duration
            ce = cer(text, hyp)
            over = max(0.0, dur - max_s)
            head, tail = edges_db(path)
            clipped = (max(0.0, head + 30) + max(0.0, tail + 30)) / 10  # starts or stops mid-sound
            rushed = max(0.0, syllables(text) / dur - 5.8) * 0.6  # a voice-over sounds hurried past ~6 syllables/s
            score = ce * 12 + over * 3 + clipped + rushed + weak - lp
            scored.append({"take": k, "file": os.path.basename(path), "sound_error": round(ce, 3), "dur": round(dur, 2), "syllables_per_s": round(syllables(text) / dur, 1), "logprob": round(lp, 3), "weakest_word": [weakest.word.strip(), round(weakest.probability, 2)] if weakest else None, "head_db": round(head, 1), "tail_db": round(tail, 1), "heard": hyp, "score": round(score, 3)})
            print(vid, k, f"err={ce:.2f} dur={dur:.2f}/{max_s} lp={lp:.2f} weak={weak:.2f} edges={head:.0f}/{tail:.0f}dB score={score:.2f}", hyp, flush=True)
        best = min(scored, key=lambda s: s["score"])
        if args.no_pick:
            continue
        shutil.copy(os.path.join(TAKES, best["file"]), os.path.join(RAW, f"{vid}.wav"))
        report[vid] = {"text": text, "chosen": best["take"], "takes": scored}
    path = os.path.join(HERE, "takes_report.json")
    old = json.load(open(path)) if os.path.exists(path) else {}
    old.update(report)
    json.dump(old, open(path, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
