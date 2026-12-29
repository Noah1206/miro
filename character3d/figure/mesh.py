"""면을 다루는 도구: 꿰매기, 매끈하게 쪼개기, 법선, 관 만들기."""
from __future__ import annotations

import numpy as np


def step(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v, axis=-1):
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


def weld(p, digits=5):
    """같은 자리의 점을 하나로. (대표 점의 번호, 점마다 몇 번째 대표인지)"""
    _, first, inverse = np.unique(np.round(p, digits) + 0.0, axis=0, return_index=True, return_inverse=True)
    return first, inverse.ravel()


def rims(faces):
    """한 면에만 붙은 모서리."""
    e = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1)
    e, n = np.unique(e, axis=0, return_counts=True)
    return e[n == 1]


def loops(faces):
    """가장자리를 고리로 이어 돌려준다. 차례대로 늘어놓은 점의 번호."""
    near: dict = {}
    for a, b in rims(faces):
        near.setdefault(int(a), []).append(int(b))
        near.setdefault(int(b), []).append(int(a))
    out, seen = [], set()
    for start in near:
        if start in seen:
            continue
        ring, at = [start], start
        seen.add(start)
        while True:
            go = [n for n in near[at] if n not in seen]
            if not go:
                break
            at = go[0]
            seen.add(at)
            ring.append(at)
        out.append(np.array(ring))
    return out


def split(faces, moved: dict, straight: dict):
    """루프 세분: 삼각형 하나를 넷으로 나눈다.

    moved 는 매끈하게 옮길 값(자리, 모프, 가중치), straight 는 가운데만 잇는 값(그림 자리)이다.
    자리로 꿰맨 뒤 계산하므로 그림의 이음매에서 벌어지지 않는다.
    """
    faces = np.asarray(faces)
    first, to = weld(moved["p"])
    w = to[faces]
    n = len(first)
    key = lambda e: e[:, 0].astype(np.int64) * (e.max() + 1 if len(e) else 1) + e[:, 1]
    # 꿰맨 모서리
    he = np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]])
    far = np.concatenate([w[:, 2], w[:, 0], w[:, 1]])
    se = np.sort(he, 1)
    edges, back, count = np.unique(se, axis=0, return_inverse=True, return_counts=True)
    back = back.ravel()
    rim = count == 1
    # 꿰매지 않은 모서리(그림 자리를 위해)
    raw = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1)
    redge, rback = np.unique(raw, axis=0, return_inverse=True)
    rback = rback.ravel()
    link = np.zeros(len(redge), int)
    link[rback] = back
    valence = np.zeros(n)
    np.add.at(valence, edges.ravel(), 1)
    on_rim = np.zeros(n, bool)
    on_rim[edges[rim].ravel()] = True
    beta = np.where(valence > 3, 3 / (8 * np.maximum(valence, 1)), 3 / 16)
    out = {}
    for name, v in moved.items():
        v = np.asarray(v, float)
        shape = v.shape[1:]
        x = v[first].reshape(n, -1)
        mid = (x[edges[:, 0]] + x[edges[:, 1]]) / 2
        wing = np.zeros_like(mid)
        np.add.at(wing, back, x[far])
        new = np.where(rim[:, None], mid, mid * .75 + wing / 8)
        near = np.zeros_like(x)
        np.add.at(near, edges[:, 0], x[edges[:, 1]])
        np.add.at(near, edges[:, 1], x[edges[:, 0]])
        old = x * (1 - valence * beta)[:, None] + near * beta[:, None]
        side = np.zeros_like(x)
        np.add.at(side, edges[rim][:, 0], x[edges[rim][:, 1]])
        np.add.at(side, edges[rim][:, 1], x[edges[rim][:, 0]])
        old = np.where(on_rim[:, None], x * .75 + side / 8, old)
        out[name] = np.concatenate([old[to], new[link]]).reshape((-1,) + shape)
    for name, v in straight.items():
        v = np.asarray(v, float)
        out[name] = np.concatenate([v, (v[redge[:, 0]] + v[redge[:, 1]]) / 2])
    m = len(faces)
    ab, bc, ca = (rback[k * m:(k + 1) * m] + len(to) for k in range(3))
    a, b, c = faces.T
    f = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca))])
    return f, out


def normals(p, faces, to=None):
    """점의 법선. 같은 자리의 점은 같은 법선을 갖는다."""
    if to is None:
        _, to = weld(p)
    q = p[faces]
    n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    out = np.zeros((to.max() + 1, 3))
    for k in range(3):
        a, b = q[:, (k + 1) % 3] - q[:, k], q[:, (k + 2) % 3] - q[:, k]
        angle = np.arccos(np.clip((unit(a) * unit(b)).sum(1), -1, 1))
        np.add.at(out, to[faces[:, k]], unit(n) * angle[:, None])
    return unit(out)[to]


def grid(p, wrap=False):
    """(줄, 칸, 3) 격자를 삼각형으로."""
    n, m = p.shape[:2]
    j, i = np.meshgrid(np.arange(n - 1), np.arange(m if wrap else m - 1), indexing="ij")
    a, b = (j * m + i).ravel(), (j * m + (i + 1) % m).ravel()
    return np.concatenate([np.stack([a, a + m, b], 1), np.stack([b, a + m, b + m], 1)])


def spline(points, n):
    """점들을 지나는 부드러운 선을 n 개의 점으로 고르게."""
    p = np.asarray(points, float)
    q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    t = np.linspace(0, 1, 16, endpoint=False)[:, None, None]
    a, b, c, d = q[:-3], q[1:-2], q[2:-1], q[3:]
    r = b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    r = np.concatenate([r.transpose(1, 0, 2).reshape(-1, p.shape[1]), p[-1:]])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(r, axis=0), axis=1))])
    want = np.linspace(0, far[-1], n)
    return np.stack([np.interp(want, far, r[:, k]) for k in range(p.shape[1])], 1)


class Bend:
    """흩어진 점의 움직임을 온 공간으로 매끄럽게 퍼뜨린다(다중조화 스플라인)."""
    def __init__(self, at, move, power=1, soft=1e-9):
        at, move = np.asarray(at, float), np.asarray(move, float)
        self.at, self.power = at, power
        n, d = at.shape
        k = np.linalg.norm(at[:, None] - at[None], axis=2) ** power + np.eye(n) * soft
        side = np.concatenate([np.ones((n, 1)), at], 1)
        a = np.block([[k, side], [side.T, np.zeros((d + 1, d + 1))]])
        self.c = np.linalg.lstsq(a, np.concatenate([move, np.zeros((d + 1, move.shape[1]))]), rcond=None)[0]

    def __call__(self, p):
        p = np.asarray(p, float)
        k = np.linalg.norm(p[:, None] - self.at[None], axis=2) ** self.power
        return np.concatenate([k, np.ones((len(p), 1)), p], 1) @ self.c
