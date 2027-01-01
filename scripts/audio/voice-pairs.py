# ARE TWO ROLES TWO PEOPLE TO A LISTENER? Several roles are one Edge voice at another pitch. This compares speaker embeddings (Resemblyzer, free, local)
# of the rendered clips: how alike two clips of ONE role are, and how alike clips of TWO roles are. Usage: python scripts/audio/voice-pairs.py [--dir=<product>]
# Resemblyzer is not a dependency of the site: pip install resemblyzer torch, in an environment of its own. Nothing is written.
import collections
import itertools
import json
import pathlib
import random
import sys

import numpy as np
import torch

sys.stdout.reconfigure(encoding="utf-8")
_load = torch.load
torch.load = lambda *a, **k: _load(*a, **{**k, "weights_only": False})  # the package's own checkpoint is in an older file format
from resemblyzer import VoiceEncoder, preprocess_wav  # noqa: E402

torch.set_num_threads(2)
ROOT = pathlib.Path(next((a[6:] for a in sys.argv if a.startswith("--dir=")), "."))
A = ROOT / "scripts/teach/audio"
jobs, renders = json.loads((A / "jobs.json").read_text(encoding="utf-8"))["jobs"], json.loads((A / "renders.json").read_text(encoding="utf-8"))
by = collections.defaultdict(list)
for j in jobs:
    l, r = j["lines"][0], renders.get(j["id"])
    if r and r["seconds"] >= 2.2:
        by[f"{l['voice'].split('-', 2)[2].replace('Neural', '').replace('Multilingual', '')} {l.get('pitch', '')}".strip()].append(ROOT / "public/teach/audio" / r["file"])
random.seed(1)
enc, E = VoiceEncoder("cpu", verbose=False), {}
for role, files in by.items():
    pick = random.sample(files, min(24, len(files)))
    E[role] = np.array([enc.embed_utterance(preprocess_wav(f)) for f in pick])
own = {}
for r, e in E.items():
    s = e @ e.T
    own[r] = s[np.triu_indices(len(e), 1)]
    print(f"{r:18s} {len(e):2d} clips · two clips of this role: {own[r].mean():.3f} (lowest tenth {np.quantile(own[r], .1):.3f})")
print()
for a, b in itertools.combinations(sorted(E), 2):
    x, same = (E[a] @ E[b].T).ravel(), np.concatenate([own[a], own[b]])
    # how often a listener who only knows the embedding would say rightly "same" or "another person": 0.5 is a guess, 1.0 is always
    auc = (same[:, None] > x[None, :]).mean()
    c = E[a].mean(0) @ E[b].mean(0) / np.linalg.norm(E[a].mean(0)) / np.linalg.norm(E[b].mean(0))
    print(f"{a:18s} ↔ {b:18s} clips {x.mean():.3f} · centres {c:.3f} · told apart {auc:.2f}")
