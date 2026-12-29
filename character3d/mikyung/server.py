"""로컬 서버. 파이썬 기본 기능만으로 파일과 웹소켓을 내준다.

브라우저가 '다음 장면'을 부탁하면 그때 한 걸음 계산해 답한다. 화면 주사율에 저절로 맞고, 느린 기기에서도 밀리지 않는다.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import struct
import time
from pathlib import Path

import cv2
import numpy as np

from . import art, model
from .rig import KNOBS, MOODS, PLACE, UNIFORMS, Mikyung
from .touch import Touch

WEB = Path(__file__).parent / "web"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png"}


def png(image: np.ndarray) -> bytes:
    order = [2, 1, 0, 3]
    return cv2.imencode(".png", image[:, :, order], [cv2.IMWRITE_PNG_COMPRESSION, 1])[1].tobytes()


class Server:
    web, figure, touch = WEB, Mikyung, Touch          # figure/server.py 가 바꿔 끼운다

    def __init__(self, sharp: float = 1.0, given: str | None = None):
        self.model = model.load(given)
        layers, parts = self.model["layers"], self.model["parts"]
        # 그리는 차례: 방, 닫힌 면, 구멍이 있는 그림, 외곽선, 머리카락 위로 비치는 눈썹
        uv = np.concatenate([np.hstack([p["uv"], p["wrap"]]) for p in parts.values()]).astype(np.float32)
        index, draws, at = [], [], 0
        for name, part in parts.items():
            index.append((part["faces"] + part["start"]).astype(np.uint32))
            flat = isinstance(part["paint"], tuple)
            draws.append(dict(art="face" if flat else part["paint"], first=at, count=int(part["faces"].size), kind=4 if flat else 1 if name == "face" else 0,
                              color=[c / 255 for c in (part["paint"] if flat else (0, 0, 0))], ink=[c / 255 for c in part["ink"]], width=part["width"],
                              rim=1 if part["paint"] in ("hair", "back", "tail", "plait") else 0, inside=int(name == "back"), edge=1 if name.startswith(("hand", "ear")) else 2 if name.startswith(("tail", "lock")) else 0, away="plait" if name == "tail" else None, over=part["over"], line=0 if name.startswith(("hand", "ear", "face", "collar", "lock", "tail")) else 1))
            at += part["faces"].size
        left, right = layers["eyeL"], layers["eyeR"]
        balls = np.zeros((280, max(left[0].shape[1], right[0].shape[1]), 4), np.uint8)
        for i, (image, _) in enumerate((left, right)):
            balls[i * 140:(i + 1) * 140, :image.shape[1]] = image
        (fx, fy), (fh, fw) = layers["face"][1], layers["face"][0].shape[:2]
        w, h = art.CELL
        fixed = dict(uFace=[fx, fy, fw, fh], uMouthAt=[int(art.MOUTH[0] - w / 2), int(art.MOUTH[1] - h / 2), w, h],
                     uBallAt=[v for image, corner in (left, right) for v in (*corner, image.shape[1] / 2, 140)])
        images = {name: layers[name][0] for name in ("room", "body", "face", "hair", "tail", "ear", "hand", "back", "rear", "knit", "strand", "palm", "lobe", "cheek", "shade", "plait")}
        images.update(bare=layers["bare"][0], mouths=layers["mouths"][0], balls=balls)
        spec = dict(points=len(uv), uvBytes=uv.nbytes, draws=draws, images=list(images), fixed=fixed, uniforms=UNIFORMS, stride=PLACE.itemsize, sharp=sharp, moods=list(MOODS),
                    knobs=[dict(name=n, items=[dict(zip(("key", "label", "min", "max", "value"), k)) for k in items]) for n, items in KNOBS])
        self.files = {"/spec.json": json.dumps(spec).encode(), "/model.bin": uv.tobytes() + np.concatenate([i.ravel() for i in index]).tobytes()}
        self.files.update({"/%s.png" % k: png(v) for k, v in images.items()})

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            head = (await reader.readuntil(b"\r\n\r\n")).decode("latin1").split("\r\n")
            method, path = head[0].split()[:2]
            fields = {k.strip().lower(): v.strip() for k, _, v in (h.partition(":") for h in head[1:])}
            path = path.split("?")[0]
            if path == "/live" and "sec-websocket-key" in fields:
                # 다른 사이트의 페이지가 이 프로그램에 붙지 못하게 한다.
                if fields.get("origin", "").split("://")[-1] != fields.get("host"):
                    writer.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    return
                accept = base64.b64encode(hashlib.sha1((fields["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
                writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
                await self.live(reader, writer)
                return
            name = "/index.html" if path == "/" else path
            data = self.files.get(name)
            if data is None and method in ("GET", "HEAD") and (self.web / name[1:]) in set(self.web.iterdir()):
                data = (self.web / name[1:]).read_bytes()
            kind = TYPES.get(Path(name).suffix, "text/plain; charset=utf-8")
            status = "200 OK" if data is not None else "404 Not Found"
            data = data or b""
            writer.write(("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n" % (status, kind, len(data))).encode())
            if method != "HEAD":
                writer.write(data)
            await writer.drain()
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError, ValueError):
            pass
        finally:
            writer.close()

    async def live(self, reader, writer) -> None:
        her = self.figure(self.model)
        hand = self.touch(her)
        last = time.perf_counter()
        while True:
            code, data = await self.receive(reader)
            if code == 8:
                return
            if code == 9:
                self.send(writer, 10, data)
            if code != 1:
                continue
            ask = json.loads(data)
            her.camera.size = tuple(max(1, int(v)) for v in ask["size"])
            for event in ask["on"][:200]:
                hand.handle(event)
            now = time.perf_counter()
            dt, last = ask.get("dt") or min(now - last, 0.08), now      # 멈췄던 시간은 버린다. 다 따라잡으면 그 한 장면이 0.5초 걸린다
            for note in hand.step(min(dt, 0.05)):
                self.send(writer, 1, json.dumps(note, ensure_ascii=False).encode())
            her.step(dt)
            self.send(writer, 2, her.frame())
            await writer.drain()

    @staticmethod
    async def receive(reader):
        a, b = await reader.readexactly(2)
        size = b & 127
        if size == 126:
            size, = struct.unpack(">H", await reader.readexactly(2))
        elif size == 127:
            size, = struct.unpack(">Q", await reader.readexactly(8))
        if size > 1 << 20 or not b & 128:
            raise ValueError("잘못된 웹소켓 묶음")
        mask = await reader.readexactly(4)
        data = await reader.readexactly(size)
        return a & 15, bytes(c ^ mask[i & 3] for i, c in enumerate(data))

    @staticmethod
    def send(writer, code: int, data: bytes) -> None:
        n = len(data)
        size = bytes([n]) if n < 126 else b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n)
        writer.write(bytes([128 | code]) + size + data)


async def run(host: str, port: int, sharp: float, given: str | None = None, ready=None, kind=Server) -> None:
    app = kind(sharp, given)
    for p in range(port, port + 20):              # 이미 쓰는 번호면 다음 번호로
        try:
            server = await asyncio.start_server(app.serve, host, p)
            break
        except OSError:
            continue
    else:
        raise SystemExit("빈 포트를 찾지 못했습니다. --port 로 다른 번호를 지정해 주세요.")
    url = "http://localhost:%d" % p
    print("\n윤미경이 기다립니다 →  %s\n멈추려면 Ctrl+C" % url, flush=True)
    if ready:
        ready(url)
    async with server:
        await server.serve_forever()
