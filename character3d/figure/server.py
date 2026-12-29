"""로컬 서버. 파일과 웹소켓은 mikyung/server.py 의 것을 그대로 쓰고, 모델과 장면만 바꾼다."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from mikyung import server as plain

from . import model
from .rig import KNOBS, MOODS, Figure
from .touch import Touch

WEB = Path(__file__).parent / "web"


class Server(plain.Server):
    web, figure, touch = WEB, Figure, Touch

    def __init__(self, sharp: float = 1.0, given: str | None = None):
        m = self.model = model.build()
        blobs, at, places = [], 0, {}
        d = m["morph"]
        size = int(np.ceil(d.shape[0] * d.shape[1] / 2048))
        sheet = np.zeros((size * 2048, 3), np.float32)
        sheet[:d.shape[0] * d.shape[1]] = d.reshape(-1, 3)
        for name, data in (("points", m["points"].tobytes()), ("index", m["index"].tobytes()), ("morph", sheet.tobytes()), ("strands", m["hair"]["seeds"].tobytes())):
            places[name] = [at, len(data)]
            blobs.append(data)
            at += len(data)
        her = Figure(m)
        spec = dict(points=places["points"], index=places["index"], strands=places["strands"], guides=[m["hair"]["rest"].shape[1], len(m["hair"]["rest"]) * 2], morph=dict(at=places["morph"], rows=size, count=d.shape[0], points=d.shape[1]), bones=len(m["names"]) + 1 + len(m["wear"].x0),
                    draws=[{k: v for k, v in e.items() if k not in ("start", "stop")} for e in m["draws"]], images=list(m["images"]), uniforms=her.uniforms, sharp=sharp, moods=list(MOODS),
                    knobs=[dict(name=n, items=[dict(zip(("key", "label", "min", "max", "value"), k)) for k in items]) for n, items in KNOBS])
        self.files = {"/spec.json": json.dumps(spec).encode(), "/model.bin": b"".join(blobs)}
        self.files.update({"/%s.png" % k: plain.png(v) for k, v in m["images"].items()})

async def run(host, port, sharp, given=None, ready=None):
    await plain.run(host, port, sharp, given, ready, Server)
