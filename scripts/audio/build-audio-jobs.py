# RR-447 · Write the job list for the Edge voices: one job per listening item, its turns and voices.
#
#   python scripts/audio/build-audio-jobs.py        → scripts/audio/audio-jobs.json
#   python scripts/audio/render-edge.py             → public/audio/ch/<stem>.mp3
#
# The 340 clips used to be WAV files rendered with local Piper voices (411 MB). public/audio/ch/ was gitignored, so
# none of them was ever deployed, and every audioUrl returned 404 on the live site. Each clip is now an MP3
# (24 kHz mono, 48 kbit/s), committed beside the code like the other AlmiWorld products' clips, and audioUrl points at
# the .mp3.
#
# Turn splitting is the SAME function the Piper script used (copied verbatim from scripts/items/synth-listening.py:
# turns() and slug()), so the voices alternate per speaker exactly as before. A speaker's name ("Herr Ndiaye:") is
# never spoken. A numbered label that is content ("Mitteilung eins:") and an opening that is content
# ("Nächster Halt:") are spoken, as before: the item tests them.
#
# Voices: German de-CH-JanNeural (male, first speaker) / de-CH-LeniNeural (female);
#         French fr-CH-FabriceNeural (male, first speaker) / fr-CH-ArianeNeural (female).
# Pace: A1 −10 %, A2 −5 %, otherwise normal.
import io
import json
import os
import re
import sys
import unicodedata

ITEMS = os.path.join("src", "data", "items")
OUT = os.path.join("scripts", "audio", "audio-jobs.json")
VOICES = {
    "DE": ["de-CH-JanNeural", "de-CH-LeniNeural"],
    "FR": ["fr-CH-FabriceNeural", "fr-CH-ArianeNeural"],
}
RATE = {"A1": -10, "A2": -5}

# ── copied verbatim from scripts/items/synth-listening.py ──
ENUMERATED = re.compile(r"\b(\d+|eins|zwei|drei|vier|fünf|un|une|deux|trois|quatre|cinq)\s*$", re.I)
SPEAKER = re.compile(r"^([A-ZÄÖÜÉÈ][\w ÄÖÜäöüéèçà.'-]{0,24}?)\s*:\s*(.+)$")

# A colon does NOT mean a speaker label. "Information aux voyageurs:", "Nächster Halt:"
# and "Prochain arrêt:" all matched the pattern above and were deleted from the spoken
# audio — the Whisper check caught the station announcement because its opening phrase
# was simply not there. A stop announcement without "Nächster Halt" is missing the
# sentence the item is testing.
#
# So a prefix is only treated as a name when it LOOKS like one. The rule is deliberately
# asymmetric: speaking a label that turns out to be a name is a blemish, deleting a line
# that turns out to be content breaks the item. When unsure, speak it.
NAMEY = re.compile(
    r"^(?:(?:Herr|Frau|M\.|Mme|Monsieur|Madame|Dr\.?|Herrn)\s+[A-ZÄÖÜÉÈ][\wäöüßéèàç'-]+"
    r"|[A-ZÄÖÜÉÈ][a-zäöüßéèàç'-]+)$"
)
DASH = re.compile(r"^[—–-]\s*(.+)$")


def turns(transcript):
    out, speakers, dash_turn = [], [], 0
    for line in [l.strip() for l in transcript.split("\n") if l.strip()]:
        m = DASH.match(line)
        if m:
            out.append((dash_turn % 2, m.group(1)))
            dash_turn += 1
            continue
        m = SPEAKER.match(line)
        if m:
            who, rest = m.group(1), m.group(2)
            if NAMEY.match(who):
                if who not in speakers:
                    speakers.append(who)
                out.append((speakers.index(who) % 2, rest))
                continue
            if ENUMERATED.search(who):
                # "Mitteilung eins:", "Message deux:" — a numbered label. It is CONTENT and
                # is spoken, but it also still rotates the voice: four announcements read
                # in one voice run together, and telling them apart is the task. Dropping
                # the rotation here silently turned eight of these into single-voice reads.
                if who not in speakers:
                    speakers.append(who)
                out.append((speakers.index(who) % 2, line))
                continue
            # A content opening — "Nächster Halt:", "Information aux voyageurs:". Spoken,
            # on whichever voice is already talking.
            v = (speakers.index(speakers[-1]) % 2) if speakers else 0
            out.append((v, f"{who}. {rest}"))
            continue
        if out:
            out[-1] = (out[-1][0], out[-1][1] + " " + line)
        else:
            out.append((0, line))
    return out or [(0, transcript)]


def slug(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60]



# ── end of the copy ──

jobs, bad, used = [], [], {}
for f in sorted(os.listdir(ITEMS)):
    if "listening" not in f:
        continue
    for it in json.load(io.open(os.path.join(ITEMS, f), encoding="utf8")):
        p = it.get("payload") or {}
        t, url = p.get("transcript"), p.get("audioUrl")
        if not t or not url:
            bad.append(f"{f}: {it['title']} has no transcript or no audioUrl")
            continue
        stem = f"{slug(f[:-5])}--{slug(it['title'])}"
        if url not in (f"/audio/ch/{stem}.wav", f"/audio/ch/{stem}.mp3"):
            bad.append(f"{f}: {it['title']}: audioUrl {url} is not /audio/ch/{stem}.*")
            continue
        lang = it["language"]
        if lang not in VOICES:
            bad.append(f"{f}: {it['title']}: no voice for {lang}")
            continue
        turns_ = turns(t)
        jobs.append({
            "kind": "practice", "title": it["title"], "name": stem,
            "out": f"public/audio/ch/{stem}.mp3", "url": f"/audio/ch/{stem}.mp3",
            "rate": RATE.get(it.get("cefr"), 0),
            "turns": [{"voice": VOICES[lang][v], "pitch": 0, "text": text} for v, text in turns_],
        })
        for v, _ in turns_:
            used[VOICES[lang][v]] = used.get(VOICES[lang][v], 0) + 1
if bad:
    sys.exit("\n".join(bad))
names = [j["name"] for j in jobs]
if len(set(names)) != len(names):
    sys.exit("two items share one clip name")
io.open(OUT, "w", encoding="utf8", newline="\n").write(json.dumps(jobs, ensure_ascii=False, indent=1) + "\n")
two = sum(1 for j in jobs if len({t["voice"] for t in j["turns"]}) > 1)
print(f"{len(jobs)} clips · two voices in {two} · turns per voice {json.dumps(used)}")
