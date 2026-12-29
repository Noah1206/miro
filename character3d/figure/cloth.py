"""천. 재단(펼친 옷감의 크기) → 봉제(점을 이어 붙임) → 입히기(몸에 부딪히며 늘어지기).

주름은 그려 넣지 않는다. 옷감의 크기가 몸보다 넉넉해서 남는 만큼 접히며 생긴다. CUT 의 숫자가 곧 옷본이다.
옷본으로 꿰매 입히는 순서는 2233admin/MRelay 의 공개 작업 노트에서 배웠고, 코드는 새로 썼다.
"""
from __future__ import annotations

import numpy as np

from .mesh import normals, split, step, unit, weld

CUT = dict(
    knit=dict(width=.495, shoulder=.385, below=.300, armhole=.138, slope=.030, neck=.165, scoop=.042, back=.012, rib=.86, sleeve=.312, upper=.292, lower=.245, cuff=.178, collar=.118, gap=.0065),
    skirt=dict(waist=.705, hip=.95, hem=1.42, long=.560, top=1.050, gap=.004),
)
C, NECK, LOW, HIGH, SLEEVE, CUFF = 60, 18, 27, 18, 51, 9          # 칸 수. 거친 그물(3칸에 하나)과 맞도록 모두 3의 배수
ROUND, DOWN = 96, 54


class Pattern:
    """꿰맨 옷본: 조각마다 펼친 자리(flat)와 점 번호(ids)를 갖는다."""

    def __init__(self):
        self.panels, self.n = [], 0

    def new(self, *shape):
        ids = np.arange(self.n, self.n + int(np.prod(shape))).reshape(shape)
        self.n += ids.size
        return ids

    def add(self, name, ids, flat, wrap=False):
        self.panels.append((name, ids, flat, wrap))

    def finish(self):
        """안 쓰는 번호를 지우고, 조각마다 실(거리 제약)을 뽑는다."""
        used, back = np.unique(np.concatenate([p[1].ravel() for p in self.panels]), return_inverse=True)
        at, panels = 0, []
        for name, ids, flat, wrap in self.panels:
            panels.append((name, back[at:at + ids.size].reshape(ids.shape), flat, wrap))
            at += ids.size
        self.panels, self.n = panels, len(used)
        self.used = used
        pairs, rest, sort = [], [], []
        for name, ids, flat, wrap in panels:
            for kind, (a, b) in enumerate((((0, 0), (0, 1)), ((0, 0), (1, 0)), ((0, 0), (1, 1)), ((0, 1), (1, 0)), ((0, 0), (0, 2)), ((0, 0), (2, 0)))):
                n, m = ids.shape
                dr, dc = abs(a[0] - b[0]), abs(a[1] - b[1])
                cut = lambda g, o: g[o[0]:n - dr + o[0], o[1]:m - dc + o[1]]
                pairs.append(np.stack([cut(ids, a).ravel(), cut(ids, b).ravel()], 1))
                rest.append(np.linalg.norm(cut(flat, a) - cut(flat, b), axis=-1).ravel())
                sort.append(np.full(len(rest[-1]), 0 if kind < 2 else 1 if kind < 4 else 2))
        pairs, rest, sort = np.sort(np.concatenate(pairs), 1), np.concatenate(rest), np.concatenate(sort)
        key = pairs[:, 0].astype(np.int64) * self.n + pairs[:, 1] + sort * self.n * self.n
        _, first, inv = np.unique(key, return_index=True, return_inverse=True)
        mean = np.bincount(inv, rest) / np.bincount(inv)
        ok = pairs[first][:, 0] != pairs[first][:, 1]
        self.pairs, self.rest, self.sort = pairs[first][ok], mean[ok], sort[first][ok]
        return self


def color(pairs, n):
    """같은 점을 두 번 건드리지 않는 묶음으로 나눈다. 묶음 안에서는 한꺼번에 계산할 수 있다."""
    left, out = np.arange(len(pairs)), []
    rng = np.random.default_rng(0)
    while len(left):
        pick, busy = [], np.zeros(n, bool)
        rest = rng.permutation(left)
        for _ in range(6):
            e = pairs[rest]
            free = ~(busy[e[:, 0]] | busy[e[:, 1]])
            rest = rest[free]
            if not len(rest):
                break
            e = pairs[rest]
            order = np.arange(len(rest))
            low = np.full(n, len(rest))
            np.minimum.at(low, e.ravel(), np.repeat(order, 2))
            win = (low[e[:, 0]] == order) & (low[e[:, 1]] == order)
            pick.append(rest[win])
            busy[e[win].ravel()] = True
            rest = rest[~win]
        pick = np.concatenate(pick)
        out.append(pick)
        left = np.setdiff1d(left, pick, assume_unique=True)
    return out


def knit_pattern(cut):
    p = Pattern()
    rows = LOW + HIGH
    front, back = p.new(rows + 1, C + 1), p.new(rows + 1, C + 1)
    a, b = (C - NECK) // 2, (C + NECK) // 2
    back[:LOW + 1, 0], back[:LOW + 1, C] = front[:LOW + 1, 0], front[:LOW + 1, C]                    # 옆솔기
    back[rows, :a + 1], back[rows, b:] = front[rows, :a + 1], front[rows, b:]                        # 어깨솔기
    u = np.linspace(-1, 1, C + 1)
    r = np.arange(rows + 1)
    high = np.clip((r - LOW) / HIGH, 0, 1)
    half = cut["width"] / 2 * np.interp(r, [0, 5, 9], [cut["rib"], cut["rib"] + .02, 1]) * (1 - high) + (cut["shoulder"] / 2 + .012 * np.sin(np.pi * high)) * high
    half = np.where(high > 0, np.maximum(half, cut["shoulder"] / 2) * (1 - .06 * np.sin(np.pi * high)), half)
    # 목둘레가 놓이는 칸은 어깨 폭과 상관없이 목 너비를 갖는다
    un = NECK / C
    neck = cut["neck"] / 2
    for name, ids, dip in (("front", front, cut["scoop"]), ("back", back, cut["back"])):
        flat = np.zeros((rows + 1, C + 1, 2))
        for i in range(rows + 1):
            top = np.interp(np.abs(u), [0, un, 1], [0, neck, cut["shoulder"] / 2]) * np.sign(u)
            k = high[i] ** 1.5
            flat[i, :, 0] = u * half[i] * (1 - k) + top * k
        line = np.where(np.abs(u) < un, -dip * np.sqrt(np.maximum(1 - (u / un) ** 2, 0)), -cut["slope"] * (np.abs(u) - un) / (1 - un))
        low = np.arange(LOW + 1) / LOW * cut["below"]
        for j in range(C + 1):
            flat[:LOW + 1, j, 1] = low
            flat[LOW:, j, 1] = cut["below"] + np.linspace(0, 1, HIGH + 1) * (cut["armhole"] + line[j])
        p.add(name, ids, flat)
    for side in (1, -1):
        j = C if side > 0 else 0
        ring = np.concatenate([front[LOW:, j], back[LOW:rows, j][::-1]])                              # 겨드랑이에서 앞, 어깨, 뒤를 돌아 겨드랑이로
        n = len(ring) - 1
        ids = np.concatenate([ring[None], np.zeros((SLEEVE + CUFF, n + 1), int)])
        ids[1:, :n] = p.new(SLEEVE + CUFF, n)
        ids[1:, n] = ids[1:, 0]
        q = np.arange(SLEEVE + CUFF + 1)
        wide = np.interp(q, [0, 14, SLEEVE - 3, SLEEVE, SLEEVE + 1.5, SLEEVE + CUFF], [cut["upper"], cut["upper"] * .92, cut["lower"], cut["lower"] * .97, cut["cuff"] * 1.05, cut["cuff"]])
        far = np.interp(q, [0, SLEEVE, SLEEVE + CUFF], [0, cut["sleeve"], cut["sleeve"] + .070])
        x = np.linspace(-.5, .5, n + 1)
        flat = np.stack([x[None] * wide[:, None], np.broadcast_to(far[:, None], (len(q), n + 1))], -1)
        p.add("sleeve" + "RL"[side > 0], ids, flat)
    ring = np.concatenate([front[rows, a:b + 1], back[rows, a:b][::-1]])
    n = len(ring) - 1
    tall = 18
    ids = np.concatenate([ring[None], np.zeros((tall, n + 1), int)])
    ids[1:, :n] = p.new(tall, n)
    ids[1:, n] = ids[1:, 0]
    t = np.arange(tall + 1) / tall
    wide = np.interp(t, [0, .2, .5, 1], [.345, .325, .335, .40])
    p.add("collar", ids, np.stack([np.linspace(-.5, .5, n + 1)[None] * wide[:, None], np.broadcast_to(t[:, None] * cut["collar"], (tall + 1, n + 1))], -1))
    return p


def skirt_pattern(cut):
    p = Pattern()
    ids = np.zeros((DOWN + 1, ROUND + 1), int)
    ids[:, :ROUND] = p.new(DOWN + 1, ROUND)
    ids[:, ROUND] = ids[:, 0]
    t = np.linspace(0, 1, DOWN + 1)
    wide = np.interp(t * cut["long"], [0, .035, .20, .56], [cut["waist"], cut["waist"] * 1.01, cut["hip"], cut["hem"]])
    p.add("skirt", ids, np.stack([np.linspace(-.5, .5, ROUND + 1)[None] * wide[:, None], np.broadcast_to(-t[:, None] * cut["long"], ids.shape)], -1))
    return p


class Skin:
    """천이 부딪히는 몸. 천의 점마다 가장 가까운 몸의 점을 이웃으로 옮겨 가며 따라간다."""

    def __init__(self, p, f, w):
        first, to = weld(p)
        f = to[f]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        f, v = split(f, dict(p=p[first], w=w[first]), {})
        first, to = weld(v["p"])
        self.p, self.f, self.w = v["p"][first], to[f], v["w"][first]
        e = np.unique(np.sort(np.concatenate([self.f[:, [0, 1]], self.f[:, [1, 2]], self.f[:, [2, 0]]]), 1), axis=0)
        e = np.concatenate([e, e[:, ::-1]])
        e = e[np.argsort(e[:, 0], kind="stable")]
        start = np.searchsorted(e[:, 0], np.arange(len(self.p)))
        k = np.arange(len(e)) - start[e[:, 0]]
        ok = k < 9
        self.near = np.repeat(np.arange(len(self.p))[:, None], 10, 1)
        self.near[e[ok, 0], k[ok] + 1] = e[ok, 1]
        self.move(None)

    def move(self, bones):
        if bones is None:
            self.x = self.p
        else:
            m = (self.w @ bones.reshape(len(bones), 12)).reshape(-1, 3, 4)
            self.x = np.einsum("nij,nj->ni", m[:, :, :3], self.p) + m[:, :, 3]
        f = self.f
        n = np.cross(self.x[f[:, 1]] - self.x[f[:, 0]], self.x[f[:, 2]] - self.x[f[:, 0]])
        self.n = np.zeros_like(self.x)
        for k in range(3):
            for i in range(3):
                self.n[:, i] += np.bincount(f[:, k], n[:, i], len(self.x))
        self.n = unit(self.n)

    def find(self, q):
        out = np.empty(len(q), int)
        for a in range(0, len(q), 256):
            d = ((q[a:a + 256, None] - self.x[None]) ** 2).sum(2)
            out[a:a + 256] = d.argmin(1)
        return out

    def follow(self, q, at):
        near = self.near[at]
        d = ((self.x[near] - q[:, None]) ** 2).sum(2)
        return near[np.arange(len(q)), d.argmin(1)]


class Solver:
    """거리 제약을 조금씩 여러 번 푸는 천 계산(XPBD, 작은 걸음)."""

    def __init__(self, n, pairs, rest, sort, soft=(0, 4e-7, 6e-6)):
        self.n, self.rest = n, rest
        self.groups = []
        for kind in (0, 1, 2):
            pick = np.flatnonzero(sort == kind)
            for g in color(pairs[pick], n):
                i = pick[g]
                self.groups.append((kind, pairs[i, 0], pairs[i, 1], i))
        self.soft = list(soft)
        self.mass = np.ones(n)

    def pull(self, x, h):
        for kind, a, b, i in self.groups:
            d = x[a] - x[b]
            far = np.sqrt(np.einsum("ij,ij->i", d, d))
            wa, wb = self.mass[a], self.mass[b]
            k = (far - self.rest[i]) / (np.maximum(far, 1e-9) * (wa + wb + self.soft[kind] / (h * h) + 1e-9))
            d *= k[:, None]
            x[a] -= d * wa[:, None]
            x[b] += d * wb[:, None]
