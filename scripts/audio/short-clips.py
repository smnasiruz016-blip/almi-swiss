# SHORT CLIPS that ear-check.py could not confirm (a letter, one word, two words). Free transcription has no context there and guesses.
# Here the model does not write: it SCORES the right text against others, played three times after a spoken lead-in.
#   1. CHOICE. The clip is scored against every short text of the course and what ear-check.py wrote.
#   2. CONTROL. The three strongest rivals, and what ear-check.py wrote, are spoken by the same voice at the same speed and pitch. The clip
#      must favour its own text over each rival by at least LEAN more than the rival's own recording does. A clip that really says the
#      rival gets a difference of about 0 and fails; a pair the model cannot tell apart never passes.
#   3. LENGTH. The text is rendered once more; a clip shorter than 85% of that was cut off and fails.
# Words of the same sound (hej, haj_) are not rivals. A clip that passes is marked in ear-check.json with "by" and the evidence.
# Nobody has listened to it.
#
#   python scripts/audio/short-clips.py --part 1/3 (… 2/3, 3/3 at the same time), then --merge
#   python scripts/audio/short-clips.py --red      every open clip is judged as its strongest rival, and cut to 60%: all must fail
import argparse
import os
import asyncio
import concurrent.futures
import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import time

import numpy as np

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("ear_check", pathlib.Path(__file__).with_name("ear-check.py"))
E = importlib.util.module_from_spec(spec)
spec.loader.exec_module(E)
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
SR, LEAN, LEAD, LEAD_VOICE = 16000, 2.0, E.LEAD, "de-CH-LeniNeural"


def load(path):
    import imageio_ffmpeg
    r = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-i", str(path), "-ar", str(SR), "-ac", "1", "-f", "s16le", "-"], capture_output=True, creationflags=NO_WINDOW)
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768


def trim(x):
    loud = np.where(np.abs(x) > 0.004)[0]
    return x[loud[0]:loud[-1]]


def spoken(x):
    """seconds from the first to the last 20 ms that are louder than -50 dB (the renderer's own threshold). One loud sample does not count:
    the voice service leaves a tiny click about 0.25 s after some words, and measured to that click a whole clip looked cut off."""
    w = SR // 50
    e = [i for i in range(0, max(len(x) - w, 0) + 1, w // 4) if np.sqrt(np.mean(x[i:i + w] ** 2)) > 10 ** (-50 / 20)]
    return (e[-1] - e[0] + w) / SR if e else 0.0


class NoVoice(Exception):
    pass


def speak(text, line):
    import edge_tts
    for n in range(5):
        time.sleep(5 * n)  # a short outage of the service must not stop a run of hours
        try:
            p = pathlib.Path(tempfile.mkstemp(suffix=".mp3")[1])
            # the service sometimes leaves a connection open and silent: 15 s, then the next try
            asyncio.run(asyncio.wait_for(edge_tts.Communicate(text, line["voice"], rate=line.get("rate", "+0%"), pitch=line.get("pitch", "+0Hz")).save(str(p)), 15))
            x = load(p)
            if len(x):
                return trim(x)
        except Exception as e:
            last = e
        finally:
            try:
                p.unlink()
            except OSError:
                pass
    raise NoVoice(f"edge-tts failed: {last}")


def as_said(t):
    return t


def bare(t):
    return t.replace("\u00a0", " ").strip().strip(".!?").strip()


NEAR = 80  # texts the deciding model compares


def alike(a, b):
    """spelled almost the same (glas/glass, stor/stort): the small ear can miss such a pair, so it is always compared"""
    a, b = a.lower(), b.lower()
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for k, y in enumerate(b, 1):
            last, row[k] = row[k], min(row[k] + 1, row[k - 1] + 1, last + (x != y))
    return row[-1] <= (1 if min(len(a), len(b)) <= 3 else 2)


class Ear:
    def __init__(self, name, threads):
        from faster_whisper import WhisperModel
        from faster_whisper.tokenizer import Tokenizer
        # ONE model, two texts at a time: 4 threads score a text as fast as 8 (measured), so this halves the time for the same work
        self.m = WhisperModel(name, **(dict(device="cuda", compute_type="int8_float16") if os.environ.get("EAR_DEVICE") == "cuda" else dict(device="cpu", compute_type="int8", cpu_threads=max(1, threads // 2), num_workers=2)))
        self.two = concurrent.futures.ThreadPoolExecutor(2)
        self.tk = Tokenizer(self.m.hf_tokenizer, True, task="transcribe", language=E.LANG)
        self.lead = speak(LEAD, {"voice": LEAD_VOICE})
        self.known, self.lock = {}, threading.Lock()

    def scores(self, x, texts):
        from faster_whisper.audio import pad_or_trim
        g = np.zeros(int(SR * 0.45), dtype=np.float32)
        y = np.concatenate([self.lead, g, x, g, x, g, x])
        k = y.tobytes()
        with self.lock:
            if k not in self.known:  # listening costs 14 s, comparing one text 1 s: a clip is listened to once
                while len(self.known) > 30:
                    self.known.pop(next(iter(self.known)))
                self.known[k] = self.m.encode(pad_or_trim(self.m.feature_extractor(y)))
            enc = self.known[k]

        def one(w):
            r = self.m.model.align(enc, self.tk.sot_sequence, [self.tk.encode(f" {LEAD} {w}. {w}. {w}.")], int(len(y) / 160))[0]
            return float(np.log(np.maximum(r.text_token_probs, 1e-9)).sum()) / 3
        return dict(zip(texts, self.two.map(one, texts)))


def main():
    ap = argparse.ArgumentParser()
    A = ROOT / "scripts/teach/audio"
    ap.add_argument("--jobs", default=str(A / "jobs.json"))
    ap.add_argument("--renders", default=str(A / "renders.json"))
    ap.add_argument("--report", default=str(A / "ear-check.json"))
    ap.add_argument("--model", default="medium")
    ap.add_argument("--scout", default="base", help="the small ear that picks the nearest texts; empty = the model scores all of them")
    ap.add_argument("--part", default="1/1")
    ap.add_argument("--threads", type=int, default=5)
    ap.add_argument("--judges", type=int, default=1, help="clips judged at the same time by the one model: the voice service is slow, the graphics card waits")
    ap.add_argument("--only", default="", help="clip ids")
    ap.add_argument("--rivals", default="", help="with --only: one longer clip (a row of letters) is scored against these texts, separated by |")
    ap.add_argument("--rivals-file", default="", help="the same for many clips: a file {clip id: [texts]}")
    ap.add_argument("--merge", action="store_true")
    ap.add_argument("--red", action="store_true")
    a = ap.parse_args()
    read = lambda p: json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
    report, k, n = read(a.report), *map(int, a.part.split("/"))
    if a.merge:
        for p in pathlib.Path(a.report).parent.glob("short-clips.part*"):
            for i, v in read(p).items():
                report["clips"][i]["lines"][0].update(v)
                report["clips"][i]["pass"] = v["pass"] and report["clips"][i]["lengthOk"]
            p.unlink()
        pathlib.Path(a.report).write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        ok = sum(c["pass"] for c in report["clips"].values())
        print(f"ear check with short clips: {ok}/{len(report['clips'])} pass")
        sys.exit(0 if ok == len(report["clips"]) else 1)

    jobs, renders = read(a.jobs)["jobs"], read(a.renders)
    texts = sorted({bare(j["lines"][0]["text"]) for j in jobs if len(E.words(j["lines"][0]["text"])) <= 4})  # as long as the longest clip judged here: with 3, a 4-word clip never met its own neighbours
    many = read(a.rivals_file) if a.rivals_file else {}
    only = set(filter(None, a.only.split(","))) | set(many)
    todo = [j for j in jobs if (j["id"] in only and not (many and report["clips"][j["id"]]["pass"]) if only else not report["clips"][j["id"]]["pass"]) and (a.rivals or many or len(E.words(j["lines"][0]["text"])) <= 4) and j["id"] in renders][k - 1:: n]
    # judged clips are kept as they come (by file), so a stopped run carries on; --red never reads or writes them
    log = pathlib.Path(a.report).with_name(f"short-clips.heard{k}of{n}.jsonl")
    done = {} if a.red or not log.exists() else {(r[0], r[1], r[2]): r[3] for r in map(json.loads, log.read_text(encoding="utf-8").splitlines())}
    key = lambda j: (j["id"], report["clips"][j["id"]]["sha"], a.model)
    out = {} if many else {j["id"]: done[key(j)] for j in todo if key(j) in done}  # a clip with its own rivals is judged anew
    todo = [j for j in todo if j["id"] not in out]
    ear, blind, faults = Ear(a.model, a.threads) if todo else None, 0, 0
    # every text of the course is a possible rival. A small ear goes through all of them and hands over the NEAR nearest; the model above decides.
    scout = Ear(a.scout, a.threads) if a.scout and todo else None

    given = [bare(r) for r in a.rivals.split("|") if r]

    def judge(x, line, want, heard, rival=None, given=given):
        t = bare(want)
        pool = given or texts
        h = bare(heard or "")
        pool = {w for w in [*pool, *([h] if 0 < len(E.words(h)) <= 4 else [])] if w == t or E.words(w) != E.words(t)} | {t}
        control, far = {}, {}

        def listen(zs):
            """the recordings of the rivals, two at a time"""
            zs = [z for z in zs if z not in control]
            with concurrent.futures.ThreadPoolExecutor(2) as two:
                control.update(zip(zs, two.map(lambda z: ear.scores(speak(as_said(z), line), [t, z]), zs)))

        def against(z, of):
            """the clip must favour its text over z by at least LEAN more than a recording of z does"""
            c = control[z]
            lean = (of[t] - of[z]) - (c[t] - c[z])
            ok = lean >= LEAN and (c[z] > c[t] or of[t] < of[z] or lean >= 2 * LEAN)
            return ok, f"; against {z}: clip {of[t] - of[z]:+.1f}, its own recording {c[t] - c[z]:+.1f}{'' if ok else ' TOO NEAR'}"

        def fails(zs):
            """one rival that is too near is enough to fail, so the likely ones are tried before the long comparison"""
            of = ear.scores(x, [t, *zs])
            zs = sorted(zs, key=of.get, reverse=True)[:2]
            listen(zs)
            for ok, e in (against(z, of) for z in zs):
                if not ok:
                    return False, f"tried first{e}", zs

        first = [z for z in dict.fromkeys((h, rival)) if z and z in pool and z != t]
        if first and (no := fails(first)):
            return no
        if scout and len(pool) > NEAR:
            far = scout.scores(x, sorted(pool))
            if no := fails([z for z in sorted(far, key=far.get, reverse=True) if z != t][:12]):
                return no
            pool = set(sorted(far, key=far.get, reverse=True)[:NEAR]) | ({t, h, rival} & pool) | {w for w in pool if alike(w, t) or (h and alike(w, h))}
        of = ear.scores(x, sorted(pool))
        rank = sorted(of, key=of.get, reverse=True)
        rivals = [w for w in rank if w != t][: len(given) or 3]
        for extra in (h, rival):
            if extra and extra in pool and extra != t and extra not in rivals:
                rivals.append(extra)
        good, ev = True, f"best of {len(of)}: " + ", ".join(f"{w} {of[w]:.1f}" for w in rank[:3])
        listen(rivals)
        for z in rivals:
            ok, e = against(z, of)
            ev += e
            good = good and ok
        again = spoken(speak(line.get("say", line["text"]) if want == line["text"] else as_said(want), line))
        long = spoken(x) >= 0.85 * again
        return good and long, f"{ev}; {spoken(x):.2f} s, rendered again {again:.2f} s{'' if long else ' CUT SHORT'}", rivals

    def first_look(j):
        line, i = j["lines"][0], j["id"]
        x, heard = trim(load(ROOT / renders[i]["pieces"][0])), report["clips"][i]["lines"][0].get("heard", "")
        try:
            return j, x, heard, judge(x, line, line["text"], heard, given=[bare(r) for r in many[i]] if i in many else given)
        except NoVoice as e:  # not judged, so it stays open; the next run tries it again
            return j, x, heard, e

    crew = concurrent.futures.ThreadPoolExecutor(1 if a.red else a.judges)

    def looks():  # the voice service is sometimes away for minutes: a skipped clip gets two more rounds
        left = todo
        for turn in range(3):
            if turn and left:
                print(f"{len(left)} skipped clips once more, in a minute", flush=True)
                time.sleep(60)
            skipped = []
            for look in concurrent.futures.as_completed([crew.submit(first_look, j) for j in left]):
                if isinstance(look.result()[3], NoVoice) and turn < 2:
                    skipped.append(look.result()[0])
                else:
                    yield look.result()
            left = skipped

    for j, x, heard, said in looks():
        line, i = j["lines"][0], j["id"]
        if isinstance(said, NoVoice):
            print(f"SKIP {i} {line['text']}: {said}", flush=True)
            continue
        ok, ev, rivals = said
        if a.red:
            if not ok:
                continue
            try:
                wrong, w_ev, _ = judge(x, line, rivals[0], heard, bare(line["text"]))
                cut, c_ev, _ = judge(x[: int(len(x) * 0.6)], line, line["text"], heard)
            except NoVoice as e:  # not planted, so not counted as caught
                print(f"NOT PLANTED {i} {line['text']}: {e}", flush=True)
                continue
            faults += 2
            for bad, name, e in ((wrong, f"{line['text']} taken for {rivals[0]}", w_ev), (cut, f"{line['text']} cut to 60%", c_ev)):
                if bad:
                    blind += 1
                    print(f"BLIND {name}: {e}", flush=True)
            continue
        out[i] = {"pass": bool(ok), "evidence": ev, **({"by": "chosen against its rivals"} if ok else {})}
        with log.open("a", encoding="utf-8") as f:
            f.write(json.dumps([*key(j), out[i]], ensure_ascii=False) + "\n")
        print(f"{'PASS' if ok else 'FAIL'} {i} {line['text']} (heard: {heard}) · {ev}", flush=True)
    if a.red:
        print(f"SHORT CLIPS --red: {'all ' + str(faults) + ' planted faults caught' if faults and not blind else f'{blind} of {faults} NOT caught'}")
        sys.exit(0 if faults and not blind else 1)
    pathlib.Path(a.report).with_name(f"short-clips.part{k}").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"part {a.part}: {sum(v['pass'] for v in out.values())} of {len(out)} pass")


main()
