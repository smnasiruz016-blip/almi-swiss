# Render the lesson clips ONCE with the free Microsoft Edge German voices (Swiss and German) (edge-tts: no key, no account, no per-play cost). The app only
# plays the files; nothing is rendered at runtime and no browser speech voice is ever used.
#
#   python scripts/audio/render-teach.py                 render every job that has no file yet (jobs from scripts/teach/audio/jobs.json)
#   python scripts/audio/render-teach.py --all           re-render all
#   python scripts/audio/render-teach.py --only id,id    re-render these
#
# Needs: pip install edge-tts imageio-ffmpeg
#
# EVERY SENTENCE IS RENDERED ON ITS OWN and kept as a piece for the ear check (edge-tts sometimes returns audio that stops early; a check of
# a whole clip missed that in another product). Output 24 kHz mono 48 kbit/s MP3.
import argparse
import asyncio
import json
import pathlib
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import edge_tts
import imageio_ffmpeg

ROOT = pathlib.Path(__file__).resolve().parents[2]
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
GAP = 0.45
ALLOWED = {"de-CH-LeniNeural", "de-CH-JanNeural", "de-DE-AmalaNeural", "de-DE-ConradNeural", "de-DE-KillianNeural"}


def ff(args):
    r = subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True, creationflags=NO_WINDOW)
    if r.returncode != 0:
        raise SystemExit(f"ffmpeg failed: {r.stderr[-400:]}")


def duration(path):
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path), "-f", "null", "-"], capture_output=True, text=True, creationflags=NO_WINDOW)
    m = re.findall(r"time=(\d+):(\d+):(\d+\.\d+)", r.stderr)
    if not m:
        raise SystemExit(f"could not read the duration of {path}")
    h, mi, s = m[-1]
    return int(h) * 3600 + int(mi) * 60 + float(s)


async def synth(text, voice, path, rate="+0%", pitch="+0Hz"):
    last = None
    for n in range(25):
        try:
            await asyncio.wait_for(edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(path)), timeout=60)
            if path.stat().st_size > 0:
                return
        except Exception as e:  # edge-tts drops connections now and then; short retries get through
            last = e
        await asyncio.sleep(min(8, 1 + n))  # the free service is shared: when it is busy, wait longer each time
    raise RuntimeError(f"edge-tts failed for {voice}: {last}")


def trim(mp3, wav):
    """silence off both ends, but 80 ms stay: a soft consonant (h, f, s, a final d) lies below the threshold and would be cut off"""
    end = "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08"
    ff(["-i", str(mp3), "-ar", "24000", "-ac", "1", "-af", f"{end},areverse,{end},areverse", str(wav)])


async def render(job, out_dir, pieces_dir):
    pdir = pieces_dir / job["id"]
    pdir.mkdir(parents=True, exist_ok=True)
    wavs = []
    for k, line in enumerate(job["lines"]):
        if line["voice"] not in ALLOWED:
            raise SystemExit(f"{job['id']}: voice {line['voice']} is not one of the free voices of this course")
        mp3, wav = pdir / f"{k:02d}.mp3", pdir / f"{k:02d}.wav"
        await synth(line.get("say", line["text"]), line["voice"], mp3, line.get("rate", "+0%"), line.get("pitch", "+0Hz"))
        await asyncio.to_thread(trim, mp3, wav)
        wavs.append(wav)
    seq = [wavs[0]]
    if len(wavs) > 1:
        gap = pdir / "gap.wav"
        ff(["-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(GAP), str(gap)])
        for w in wavs[1:]:
            seq += [gap, w]
    lst = pdir / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in seq), encoding="utf-8")
    out = out_dir / f"{job['id']}.mp3"
    await asyncio.to_thread(ff, ["-f", "concat", "-safe", "0", "-i", str(lst), "-ar", "24000", "-ac", "1", "-b:a", "48k", str(out)])
    return {"asked": job["lines"], "file": out.name, "voices": sorted({l["voice"] for l in job["lines"]}), "seconds": round(await asyncio.to_thread(duration, out), 2), "pieces": [w.relative_to(ROOT).as_posix() if w.is_relative_to(ROOT) else str(w) for w in wavs]}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--jobs", default=str(ROOT / "scripts/teach/audio/jobs.json"))
    ap.add_argument("--out-dir", default=str(ROOT / "public/teach/audio"))
    ap.add_argument("--pieces-dir", default=str(ROOT / ".audio-pieces"))
    ap.add_argument("--report", default=str(ROOT / "scripts/teach/audio/renders.json"))
    ap.add_argument("--workers", type=int, default=6, help="clips asked for at the same time")
    a = ap.parse_args()
    jobs = json.loads(pathlib.Path(a.jobs).read_text(encoding="utf-8"))["jobs"]
    out_dir, pieces_dir, report, only = pathlib.Path(a.out_dir), pathlib.Path(a.pieces_dir), pathlib.Path(a.report), set(filter(None, a.only.split(",")))
    out_dir.mkdir(parents=True, exist_ok=True)
    known = {j["id"] for j in jobs}
    done = {k: v for k, v in (json.loads(report.read_text(encoding="utf-8")) if report.exists() else {}).items() if k in known}
    gate, made, failed = asyncio.Semaphore(a.workers), 0, []
    save = lambda: report.write_text(json.dumps(done, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    async def one(job):
        nonlocal made
        if job["id"] not in only and (only or not a.all) and job["id"] in done and done[job["id"]].get("asked", job["lines"]) == job["lines"] and (out_dir / done[job["id"]]["file"]).exists():
            return
        async with gate:
            try:
                done[job["id"]] = await render(job, out_dir, pieces_dir)
            except RuntimeError as e:  # one clip the service does not give now stops no other clip; run again for it
                failed.append(job["id"])
                print(f"{job['id']}: {e}", flush=True)
                return
        made += 1
        if made % 25 == 0:
            save()
            print(f"{made} rendered", flush=True)

    await asyncio.gather(*(one(j) for j in jobs))
    save()
    print(f"rendered now: {made}; {len(done)} clip(s) of {len(jobs)} in {report}")
    if failed:
        raise SystemExit(f"{len(failed)} clip(s) NOT rendered: {' '.join(failed)}")


if __name__ == "__main__":
    asyncio.run(main())
