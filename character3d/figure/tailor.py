"""재봉사. 옷본을 몸에 두르고, 팔을 내리며 천을 늘어뜨려 주름이 잡힌 옷을 만든다.

    python3 -m figure.tailor        옷본(cloth.py 의 CUT)을 고친 뒤 다시 입힌다. 결과는 figure/clothes.npz
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np

from .body import Body
from .cloth import C, CUFF, CUT, HIGH, LOW, NECK, SLEEVE, Skin, Solver, knit_pattern, skirt_pattern
from .mesh import step, unit
from .rig import skeleton, stand

FILE = Path(__file__).parent / "clothes.npz"


def drape(p, x, skin, gap, bones_at, seconds, hold=None, want=None, still=1.2, soft=(0, 4e-7, 6e-6), damp=1.6, tell=""):
    """x 에서 시작해 seconds 동안 늘어뜨린다. bones_at(k) 는 k(0~1) 때의 뼈대. hold 는 want 를 따라가는 정도."""
    s = Solver(p.n, p.pairs, p.rest, p.sort, soft)
    h, steps = 1 / 600, int(seconds * 600)
    v = np.zeros_like(x)
    skin.move(bones_at(0))
    at = skin.find(x)
    body = skin.x.copy()
    began = time.time()
    for i in range(steps):
        if i % 5 == 0:
            old = skin.x.copy()
            k = min(1, i / (steps - still * 600)) if steps > still * 600 else 1
            skin.move(bones_at(step(0, 1, k)))
            glide = (skin.x - old) / 5
            if want is not None:
                aim = want(step(0, 1, k))
        v[:, 1] -= 9.8 * h
        v *= 1 - damp * h
        q = x + v * h
        s.pull(q, h)
        if hold is not None:
            q += (aim - q) * hold[:, None]
        at = skin.follow(q, at)
        n = skin.n[at]
        deep = gap - np.einsum("ij,ij->i", q - skin.x[at], n)
        hit = deep > 0
        q[hit] += n[hit] * np.minimum(deep[hit], .01)[:, None]
        slip = q[hit] - x[hit] - glide[at[hit]]                        # 살과 닿은 천은 쉽게 미끄러지지 않는다
        slip -= n[hit] * np.einsum("ij,ij->i", slip, n[hit])[:, None]
        q[hit] -= slip * .25
        v = (q - x) / h
        fast = np.linalg.norm(v, axis=1, keepdims=True)
        v *= np.minimum(1, 3 / np.maximum(fast, 1e-9))
        x = q
        if tell and i % 600 == 0:
            print("%s %.1f초째, 걸린 시간 %.0f초" % (tell, i / 600, time.time() - began), flush=True)
    return x, at


def start_knit(p, cut):
    """T 자로 선 몸에 헐렁하게 두른 처음 자리."""
    x = np.zeros((p.n, 3))
    names = {n: (ids, flat) for n, ids, flat, _ in p.panels}
    top = 1.345
    for name, sign in (("front", 1), ("back", -1)):
        ids, flat = names[name]
        y = top - (cut["below"] + cut["armhole"]) + flat[..., 1]
        k = step(cut["below"] - .02, cut["below"] + cut["armhole"], flat[..., 1])
        half = np.abs(flat[..., 0]).max(1, keepdims=True)
        u = flat[..., 0] / half
        a = np.pi / 2 * u
        wide = half * (.66 * (1 - k) + 1.0 * k)
        px = wide * (np.sin(a) * (1 - k) + u * k)
        deep = (.150 if sign > 0 else .105) * (1 - k) + (.050 if sign > 0 else .062) * k
        pz = sign * deep * np.maximum(np.cos(a), 0) ** .7 * (1 - k * .25) + (-.012) * k + .004 * sign
        x[ids] = np.stack([px, y, pz], -1)
    for side in (1, -1):
        ids, flat = names["sleeve" + "RL"[side > 0]]
        n = ids.shape[1] - 1
        ring = x[ids[0]]
        a = np.linspace(0, 2 * np.pi, n + 1)
        far = flat[:, 0, 1]
        wide = np.ptp(flat[..., 0], axis=1) / (2 * np.pi)
        tube = np.stack([np.broadcast_to((cut["shoulder"] / 2 + far * .80)[:, None], ids.shape), 1.297 - wide[:, None] * np.cos(a), wide[:, None] * np.sin(a)], -1)
        tube[..., 0] *= side
        k = np.clip(np.arange(len(ids)) / 10, 0, 1)[:, None, None]
        x[ids[1:]] = (ring * (1 - k) + tube * k)[1:]
    return x


def collar_goal(p):
    """목깃이 서 있을 자리: 위로 올라갔다가 밖으로 접혀 내려온다."""
    ids = next(i for n, i, _, _ in p.panels if n == "collar")
    n = ids.shape[1] - 1
    prof = np.array([(.0610, 1.322), (.0545, 1.340), (.0505, 1.362), (.0500, 1.384), (.0515, 1.398), (.0560, 1.404), (.0605, 1.398), (.0630, 1.380), (.0655, 1.358), (.0690, 1.338)])
    from .mesh import spline
    prof = spline(prof, len(ids))
    # 고리는 앞의 왼쪽 끝에서 시작해 앞을 지나 뒤로 돈다
    a = np.concatenate([np.linspace(-np.pi / 2, np.pi / 2, NECK + 1), np.linspace(np.pi / 2, 3 * np.pi / 2, NECK + 1)[1:]])[:n + 1]
    r, y = prof[:, :1], prof[:, 1:]
    low = step(1.40, 1.32, y)
    q = np.stack([r * 1.03 * np.sin(a), y - .010 * low * np.cos(a), -.012 + .010 * step(1.31, 1.40, y) + r * np.cos(a)], -1)
    return ids, q


def sew(cut=CUT, tell=False):
    with np.load(Path(__file__).parent / "base.npz") as f:
        base = {k: f[k] for k in f.files}

    class Files(dict):
        files = list(base)
    b = Body(Files(base))
    joints, parents, names = base["joints"].astype(float), list(base["parents"]), [str(n) for n in base["bones"]]
    c = b.p[b.f].mean(1)
    skin = Skin(b.p, b.f[(b.g != 3) & (np.abs(c[:, 0]) < .56)], b.w)
    bones = lambda k: skeleton(stand(0, k), joints, parents, names)[0][:-1].astype(float)
    out = {}
    # 치마: 허리는 몸에 붙들고 나머지는 늘어뜨린다
    sk = skirt_pattern(cut["skirt"]).finish()
    ids, flat = sk.panels[0][1], sk.panels[0][2]
    a = np.linspace(-np.pi, np.pi, ids.shape[1])
    wide = np.ptp(flat[..., 0], axis=1)
    x = np.zeros((sk.n, 3))
    body = skin.p[(np.abs(skin.p[:, 0]) < .25) & (skin.p[:, 1] < 1.1)]
    for i in range(len(ids)):
        y = cut["skirt"]["top"] + flat[i, 0, 1]
        near = body[np.abs(body[:, 1] - max(y, .72)) < .02]
        rx, z0, z1 = np.abs(near[:, 0]).max() + .006, near[:, 2].min() - .006, near[:, 2].max() + .006
        s = max(1, wide[i] / (2 * np.pi * np.sqrt((rx ** 2 + ((z1 - z0) / 2) ** 2) / 2)))
        x[ids[i]] = np.stack([rx * s * np.sin(a), np.full(len(a), y), (z0 + z1) / 2 + (z1 - z0) / 2 * s * np.cos(a)], 1)
    hold = np.zeros(sk.n)
    hold[ids[:4]] = np.array([.9, .7, .4, .1])[:, None]
    first = x.copy()
    x, at = drape(sk, x, skin, cut["skirt"]["gap"], bones, 3.0, hold, lambda k: first, still=2.6, soft=(0, 2e-7, 1.5e-6), tell="치마" if tell else "")
    out["skirt"] = x
    # 니트
    kn = knit_pattern(cut["knit"]).finish()
    x = start_knit(kn, cut["knit"])
    ids, goal = collar_goal(kn)
    x[ids[1:]] = goal[1:]
    hold = np.zeros(kn.n)
    hold[ids] = step(0, 4, np.arange(len(ids)))[:, None] * .10
    want = np.zeros((kn.n, 3))
    want[ids] = goal
    gap = np.full(kn.n, cut["knit"]["gap"])
    gap[kn.panels[0][1][:12]] = gap[kn.panels[1][1][:12]] = .012       # 치마 위로 겹치는 자리
    gap[ids[len(ids) // 2:]] = .013
    x, at = drape(kn, x, skin, gap, bones, 5.0, hold, lambda k: want, still=2.0, tell="니트" if tell else "")
    out["knit"] = x
    return out


if __name__ == "__main__":
    np.savez_compressed(FILE, **{k: v.astype(np.float32) for k, v in sew(tell=True).items()})
    print("저장:", FILE)
