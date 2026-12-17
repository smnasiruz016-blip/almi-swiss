# RR-447 · Render the listening clips ONCE with the free Microsoft Edge voices (edge-tts: no key, no account, no per-play
# cost). The app only plays the files; nothing is rendered at runtime, and the browser's speech voice is no longer used.
#
#   python scripts/audio/build-audio-jobs.py      write the job list (voices, turns, file names)
#   python scripts/audio/render-edge.py            render every job without a file
#   python scripts/audio/render-edge.py --all      re-render all
#   python scripts/audio/render-edge.py --dry-run
#
# Needs: pip install edge-tts imageio-ffmpeg
#
# Every job is a list of turns (voice, pitch, text). The speaker labels were cut off by the job builder, so no label is
# ever spoken. Turns are joined with 0.45 s of silence. Output 24 kHz mono 48 kbit/s, leading/trailing silence trimmed.
# Record: scripts/audio/renders.json (url, voices, duration, bytes).
import argparse
import asyncio
import json
import pathlib
import re
import subprocess
import sys
import tempfile

import edge_tts
import imageio_ffmpeg

ROOT = pathlib.Path(__file__).resolve().parents[2]
JOBS = ROOT / "scripts" / "audio" / "audio-jobs.json"
REPORT = ROOT / "scripts" / "audio" / "renders.json"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
GAP = 0.45


def run(args):
    r = subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True, creationflags=NO_WINDOW)
    if r.returncode != 0:
        raise SystemExit(f"ffmpeg failed: {r.stderr[-400:]}")


def duration(path):
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path), "-f", "null", "-"], capture_output=True, text=True, creationflags=NO_WINDOW)
    m = re.findall(r"time=(\d+):(\d+):(\d+\.\d+)", r.stderr)
    if not m:
        raise SystemExit(f"could not read the duration of {path}")
    h, mi, s = m[-1]
    return int(h) * 3600 + int(mi) * 60 + float(s)


async def synth(text, voice, rate, pitch, path):
    err = None
    # RR-447: fr-CH-FabriceNeural answers "NoAudioReceived" about half the time, in runs, for the same text that works a
    # moment later. Many short retries get through where six long ones did not.
    for attempt in range(30):
        try:
            await asyncio.wait_for(
                edge_tts.Communicate(text, voice, rate=f"{rate:+d}%", pitch=f"{pitch:+d}Hz").save(str(path)), timeout=60
            )
            if path.stat().st_size > 0:
                return
        except Exception as e:
            err = e
        await asyncio.sleep(1.5 + min(attempt, 10) * 0.5)
    raise SystemExit(f"edge-tts failed for {voice}: {err!r}")


async def render(job, tmp):
    parts = []
    for n, t in enumerate(job["turns"]):
        raw = tmp / f"t{n}.mp3"
        await synth(t["text"], t["voice"], job["rate"], t.get("pitch", 0), raw)
        wav = tmp / f"t{n}.wav"
        run(["-i", str(raw), "-ac", "1", "-ar", "24000", "-y", str(wav)])
        parts.append(wav)
    silence = tmp / "gap.wav"
    run(["-f", "lavfi", "-i", f"anullsrc=r=24000:cl=mono", "-t", str(GAP), "-y", str(silence)])
    lst = tmp / "list.txt"
    seq = []
    for i, p in enumerate(parts):
        if i:
            seq.append(silence)
        seq.append(p)
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in seq), encoding="utf-8")
    joined = tmp / "joined.wav"
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-y", str(joined)])
    trim = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
    out = ROOT / job["out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    run(["-i", str(joined), "-af", trim, "-ac", "1", "-ar", "24000", "-b:a", "48k", "-codec:a", "libmp3lame", "-y", str(out)])
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--skip-voice", action="append", default=[], help="leave jobs that use this voice for a later run")
    a = ap.parse_args()
    jobs = json.loads(JOBS.read_text(encoding="utf-8"))
    report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {}
    todo = jobs if a.all else [j for j in jobs if not ((ROOT / j["out"]).exists() and j["url"] in report)]
    todo = [j for j in todo if not ({t["voice"] for t in j["turns"]} & set(a.skip_voice))]
    print(f"{len(todo)} of {len(jobs)} clip(s) to render", flush=True)
    if a.dry_run:
        for j in todo:
            print("  ", j["kind"], j["name"], len(j["turns"]), "turn(s)", sorted({t["voice"] for t in j["turns"]}), j["title"])
        return
    sem = asyncio.Semaphore(max(1, a.jobs))
    done = [0]

    def record(job, out):
        report[job["url"]] = {
            "kind": job["kind"],
            "title": job["title"],
            "voices": sorted({t["voice"] for t in job["turns"]}),
            "turns": len(job["turns"]),
            "rate": job["rate"],
            "durationSec": round(duration(out), 1),
            "bytes": out.stat().st_size,
        }
        REPORT.write_text(json.dumps(dict(sorted(report.items())), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        done[0] += 1
        print(f"  [{done[0]}/{len(todo)}] {job['kind']} {job['name']}  {report[job['url']]['durationSec']}s  {job['title']}", flush=True)

    failed = []

    async def one(job):
        async with sem:
            try:
                with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
                    out = await render(job, pathlib.Path(t))
            except SystemExit as e:
                # one clip the voice would not render is left for the next run; the others go on
                failed.append(job["name"])
                print(f"  ✗ {job['name']}: {e}", flush=True)
                return
            record(job, out)

    await asyncio.gather(*(one(j) for j in todo))
    if failed:
        raise SystemExit(f"{len(failed)} clip(s) not rendered this run; run again to render them")
    print("done", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
