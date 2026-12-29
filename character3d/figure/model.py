"""조각들을 한 덩어리로 묶는다: 점, 뼈 가중치, 표정(모프), 그릴 차례."""
from __future__ import annotations

from pathlib import Path

import numpy as np

from . import hair, paint, strands
from .cloth import Skin
from .rig import skeleton, stand
from .wear import Wardrobe
from .body import Body
from .head import EYE_Y, K, Head
from .mesh import grid, normals

POINT = np.dtype([("p", "<f4", 3), ("n", "<f4", 3), ("uv", "<f4", 2), ("j", "<u2", 4), ("w", "u1", 4), ("c", "u1", 4), ("fold", "<f4", 3), ("calm", "i1", 4)])
INK = dict(face=(.30, .13, .11), skin=(.30, .13, .11), hair=(.07, .045, .05), knit=(.28, .22, .19), skirt=(.02, .02, .025), plain=(.02, .02, .02))
WIDTH = dict(face=.0011, skin=.0010, hair=.0008, knit=.0011, skirt=.0011, plain=.0009)


def build() -> dict:
    with np.load(Path(__file__).parent / "base.npz") as f:
        base = {k: f[k] for k in f.files}

    class Files(dict):
        files = list(base)
    base = Files(base)
    head, body = Head(base), Body(base)
    joints, parents, names = base["joints"].astype(float), list(base["parents"]), list(base["bones"])
    pose = skeleton(stand(), joints, parents, names)[0][:-1].astype(float)
    middle = body.p[body.f].mean(1)
    skin = Skin(body.p, body.f[(body.g != 3) & (np.abs(middle[:, 0]) < .56)], body.w)
    with np.load(Path(__file__).parent / "clothes.npz") as f:
        wear = Wardrobe({k: f[k] for k in f.files}, body, skin, pose)
    many = len(names) + 1                                   # 뼈 다음에 움직이지 않는 뼈 하나, 그다음이 옷의 마디
    parts = dict(body.parts(), **wear.parts, **head.parts(), **hair.build(head))
    guides = strands.comb(parts)
    parts = {k: v for k, v in parts.items() if "line" not in v}
    # 눈의 뼈는 새 눈동자의 자리로
    for side, name in ((1, "leftEye"), (-1, "rightEye")):
        joints[names.index(name)] = [134 * K * side, 1.496, .03]
    moods = sorted({m for part in parts.values() for m in part["m"]})
    # 표정이 있는 조각을 앞에 모아 표정 표를 작게 한다
    order = sorted(parts, key=lambda k: not parts[k]["m"])
    points, index, draws, deltas, first, start = [], [], [], [], 0, 0
    for name in order:
        part = parts[name]
        p, f = part["p"], np.asarray(part["f"], np.int64)
        if part.get("hard"):
            uv, p, f = part["uv"][f.ravel()], p[f.ravel()], np.arange(f.size).reshape(-1, 3)
            part.update(uv=uv, w=part["w"][np.asarray(part["f"]).ravel()])
            n = normals(p, f, np.arange(len(p)))
        else:
            n = normals(p, f)
        v = np.zeros(len(p), POINT)
        v["p"], v["n"], v["uv"] = p, n, part["uv"]
        if "n" in part:
            v["n"] = part["n"]
        if "w4" in part:
            j, w = part["j4"] + many, part["w4"]
            v["fold"], v["calm"][:, :3] = part["fold"], np.round((v["n"] - part["calm"]) * 63)
        elif "w" in part:
            w = np.pad(part["w"], ((0, 0), (0, len(names) - part["w"].shape[1])))
            j = np.argsort(-w, 1)[:, :4]
            w = np.take_along_axis(w, j, 1)
        else:
            j = np.zeros((len(p), 4), int)
            j[:, 0] = names.index(part["bone"])
            w = np.eye(4)[np.zeros(len(p), int)]
        w = np.round(w / w.sum(1, keepdims=True) * 255).astype(int)
        w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
        v["j"], v["w"] = j, w
        v["c"] = 255
        if part["m"]:
            d = np.zeros((len(moods), len(p), 3), np.float32)
            for k, m in part["m"].items():
                d[moods.index(k)] = m
            deltas.append(d)
        art = part["art"]
        draws.append(dict(name=name, art=art, bump=part.get("bump"), grain=part.get("grain", (1, 0)), kind=part["kind"], color=part.get("color", (1, 1, 1)), ink=INK.get(art, (0, 0, 0)),
                          line=0 if part.get("clear") or part.get("hard") else WIDTH.get(art, 0), near=.009 if art == "knit" else 0, clear=bool(part.get("clear")), both=bool(part.get("both")),
                          casts=part["kind"] not in (3, 4, 5, 6), first=first, count=int(f.size), start=start, stop=start + len(p)))
        points.append(v)
        index.append((f + start).astype(np.uint32).ravel())
        first += f.size
        start += len(p)
    morph = np.concatenate(deltas, 1)
    # 방: 인물을 둘러싼 둥근 벽
    a, y = np.meshgrid(np.linspace(0, 2 * np.pi, 49), np.linspace(7.0, -.6, 9))
    p = np.stack([3.6 * np.sin(a), y, 3.6 * np.cos(a)], -1)
    wall = np.zeros(p.shape[0] * p.shape[1], POINT)
    wall["p"], wall["n"], wall["uv"], wall["c"] = p.reshape(-1, 3), (0, 1, 0), np.stack([a / (2 * np.pi), np.clip((3.4 - y) / 4, 0, 1)], -1).reshape(-1, 2), 255
    wall["w"][:, 0], wall["j"][:, 0] = 255, len(names)
    f = grid(p)
    draws.insert(0, dict(name="room", art="room", bump=None, grain=(1, 0), kind=10, color=(1, 1, 1), ink=(0, 0, 0), line=0, near=0, clear=False, both=True, casts=False, first=first, count=int(f.size), start=start, stop=start + len(wall)))
    points.append(wall)
    index.append((f + start).astype(np.uint32).ravel())
    first += f.size
    start += len(wall)
    # 바닥
    x, z = np.meshgrid(np.linspace(-1.6, 1.6, 9), np.linspace(-1.6, 1.6, 9))
    v = np.zeros(81, POINT)
    v["p"], v["n"], v["uv"], v["c"] = np.stack([x, 0 * x, z], -1).reshape(-1, 3), (0, 1, 0), np.stack([x, z], -1).reshape(-1, 2) / 1.0, 255
    v["w"][:, 0] = 255
    f = grid(np.stack([x, 0 * x, z], -1))
    draws.append(dict(name="floor", art="floor", bump=None, grain=(1, 0), kind=9, color=(1, 1, 1), ink=(0, 0, 0), line=0, near=0, clear=True, both=True, casts=False, first=first, count=int(f.size), start=start, stop=start + 81))
    points.append(v)
    index.append((f + start).astype(np.uint32).ravel())
    v = np.concatenate(points)
    v["j"][-81:, 0] = len(names)                                 # 마지막 줄은 움직이지 않는 뼈
    low = min(q["p"][:, 1].min() for q in points[:-2])
    v["p"][-81:, 1] = low
    ears = head.ear
    images = paint.everything(parts["face"])
    return dict(points=v, index=np.concatenate(index), draws=draws, morph=morph, moods=moods, joints=joints, parents=parents, names=names, images=images, floor=float(low), hair=guides, wear=wear, parts=parts, ears=ears, eye_y=EYE_Y)
