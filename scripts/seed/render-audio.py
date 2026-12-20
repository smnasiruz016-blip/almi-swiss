"""RR-485 - pre-render the pack's audio ONCE with the free Microsoft Edge voices. Never runs on the site or in the build.

    python scripts/seed/render-audio.py <manifest.json> <output folder>

The manifest (written by scripts/seed/build-fide-mocks.mjs --audio) is {"<clip id>": [{"voice","pitch","rate","text"}, ...]}.
Every line is spoken exactly as written; lines are joined with 400 ms of silence. A clip that exists is kept. A voice that
does not exist stops the run before anything is rendered. The texts are never changed.
"""
import asyncio, json, os, subprocess, sys, tempfile

import edge_tts
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
HIDE = 0x08000000 if os.name == "nt" else 0  # no console window on Windows
GAP_MS = 400


async def say(line, path):
    for attempt in range(5):
        try:
            await asyncio.wait_for(edge_tts.Communicate(line["text"], line["voice"], rate=line["rate"], pitch=line["pitch"]).save(path), 60)  # a dead connection must not stop the run
            if os.path.getsize(path) > 500:
                return
        except Exception as e:  # the free service drops a connection now and then
            if attempt == 4:
                raise RuntimeError(f"{line['voice']}: {line['text'][:60]!r}: {e}")
        await asyncio.sleep(2 * (attempt + 1))
    raise RuntimeError(f"empty sound for {line['text'][:60]!r}")


async def clip(cid, lines, out, gate):
    target = os.path.join(out, cid + ".mp3")
    if os.path.exists(target) and os.path.getsize(target) > 1000:
        return "kept"
    async with gate:
        with tempfile.TemporaryDirectory() as tmp:
            parts = []
            for i, line in enumerate(lines):
                p = os.path.join(tmp, f"{i}.mp3")
                await say(line, p)
                parts.append(p)
            cmd = [FF, "-v", "error", "-y"]
            for p in parts:
                cmd += ["-i", p]
            chain = "".join(
                f"[{i}:a]aresample=24000,aformat=channel_layouts=mono" + (f",apad=pad_dur={GAP_MS}ms" if i < len(parts) - 1 else "") + f"[a{i}];"
                for i in range(len(parts))
            )
            chain += "".join(f"[a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1[o]"
            made = target + ".part.mp3"
            cmd += ["-filter_complex", chain, "-map", "[o]", "-b:a", "48k", "-ar", "24000", "-ac", "1", made]
            r = await asyncio.to_thread(subprocess.run, cmd, capture_output=True, text=True, creationflags=HIDE)
            if r.returncode:
                raise RuntimeError(f"{cid}: {r.stderr[:300]}")
            os.replace(made, target)
    return "made"


async def main():
    manifest, out = sys.argv[1], sys.argv[2]
    clips = json.load(open(manifest, encoding="utf8"))
    os.makedirs(out, exist_ok=True)
    have = {v["ShortName"] for v in await edge_tts.list_voices()}
    missing = {l["voice"] for ls in clips.values() for l in ls} - have
    if missing:
        sys.exit(f"these voices do not exist: {sorted(missing)}. Nothing rendered.")
    gate = asyncio.Semaphore(4)
    done = await asyncio.gather(*(clip(c, ls, out, gate) for c, ls in clips.items()), return_exceptions=True)
    bad = [f"{c}: {d}" for c, d in zip(clips, done) if isinstance(d, Exception)]
    print(f"{len(clips)} clips: {done.count('made')} made, {done.count('kept')} kept, {len(bad)} failed")
    for b in bad:
        print("  x", b)
    sys.exit(1 if bad else 0)


asyncio.run(main())
