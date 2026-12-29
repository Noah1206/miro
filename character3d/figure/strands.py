"""머리카락 가닥. 묶음마다 길잡이 가닥 다섯 줄을 두고, 물리는 길잡이만 계산한다.

화면에 보이는 수만 가닥은 그래픽 카드가 길잡이 사이를 이어 만든다(web/hair.vert). 그래서 가닥 수·굵기·뭉침·곱슬·볼륨을 바로 바꿀 수 있다.
길잡이 가닥 방식은 AnyHair(Apache-2.0)와 mesh-2-hair(MIT)의 설명을 참고했고, 코드는 새로 썼다.
"""
from __future__ import annotations

import math

import numpy as np

from .hair import MIDDLE, SIZE
from .mesh import spline, step, unit

ROWS = 5                    # 묶음의 너비를 가로지르는 길잡이 수
POINTS = 24                 # 길잡이 하나의 마디 수
STRANDS = 42000


def even(line, n):
    """길이를 따라 고르게 다시 놓은 자리(0~1)."""
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    return np.interp(np.linspace(0, far[-1], n), far, np.linspace(0, 1, len(line))), far[-1]


def round_ear(p, half):
    """귀를 덮는 길잡이를 귀 위와 뒤로 돌린다. 원본에서 귀는 머리카락 밖에 나와 있다."""
    mid, size = np.array([1.487, -.018]), np.array([.026, .022]) + half * .4
    d = (p[:, 1:] - mid) / size
    d[:, 1] = np.minimum(d[:, 1], .35 * np.maximum(d[:, 0], 0))                  # 앞으로는 보내지 않는다
    r = np.linalg.norm(d, axis=1)
    near = np.linalg.norm((p[:, 1:] - mid) / size, axis=1)
    k = (step(1.30, .95, near) * step(.045, .065, np.abs(p[:, 0])))[:, None]
    to = mid + d / np.maximum(r, .2)[:, None] * np.maximum(r, 1 + .12 * r)[:, None] * size
    q = p.copy()
    q[:, 1:] += (to - p[:, 1:]) * k
    q[2:-2] = (q[:-4] + 2 * q[1:-3] + 3 * q[2:-2] + 2 * q[3:-1] + q[4:]) / 9
    return q


def comb(parts) -> dict:
    """묶음의 뼈대 선에서 길잡이와 가닥의 씨앗을 뽑는다."""
    rng = np.random.default_rng(3)
    rest, out, deep, free, sort, brow, seeds, weight = [], [], [], [], [], [], [], []
    for name, part in parts.items():
        if "line" not in part:
            continue
        c, side, o, w, h = part["line"]
        k, long = even(c, POINTS)
        at = np.linspace(0, 1, len(c))
        pick = lambda v: np.stack([np.interp(k, at, v[:, i]) for i in range(3)], 1)
        c, side, o, w, h = pick(c), unit(pick(side)), unit(pick(o)), np.interp(k, at, w), np.interp(k, at, h)
        base = len(rest)
        if name.startswith(("comb", "nape")):
            c = round_ear(c, w.max())
        kind = 2 if name.startswith("tail") else 1 if name.startswith("lock") else 0
        # 얼마나 자유로운가: 빗어 붙인 머리는 거의 붙어 있고, 앞머리는 귀 위부터, 묶은 머리는 매듭부터 풀린다
        t = np.linspace(0, 1, POINTS)
        loose = .06 * np.sin(np.pi * t) if kind == 0 else step(1.60, 1.47, c[:, 1]) if kind == 1 else step(.04, .30, t)
        for u in np.linspace(-1, 1, ROWS):
            round_ = math.sqrt(max(0, 1 - u * u * .92))
            rest.append(c + side * (w * u)[:, None] - o * (h * .25 * (1 - round_))[:, None])
            out.append(o)
            deep.append(h * max(round_, .3))
            free.append(loose)
            sort.append(kind)
            brow.append(.3 if name.startswith("tuck") else 0)                    # 이마에서 난다는 표시: 뿌리를 가늘고 옅게 그린다
        weight.append(long * (w.mean() + .006) * (1.0 if kind == 0 else 2.6 if kind == 1 else 1.7))
        seeds.append((base, kind, long))
    count = np.round(np.array(weight) / np.sum(weight) * STRANDS).astype(int)
    rows = []
    for (base, kind, long), n in zip(seeds, count):
        u, v = rng.uniform(-1.12, 1.12, n), rng.uniform(-.45, 1, n) ** 1
        tufts = max(4, n // 26)                                          # 서로 붙어 다니는 가는 다발
        cu, cv = rng.uniform(-1.05, 1.05, tufts), rng.uniform(-.4, 1, tufts)
        near = np.argmin(np.abs(u[:, None] - cu) + .45 * np.abs(v[:, None] - cv), 1)
        size = 1 - rng.beta(1.2, 6, n) * (.10 if kind == 0 else .42)     # 끝이 가지런하지 않게
        rows.append(np.stack([np.full(n, base), (u + 1) / 2 * (ROWS - 1), v, size, (cu[near] + 1) / 2 * (ROWS - 1), cv[near], near / tufts + rng.uniform(0, .02, n), rng.uniform(0, 1, n)], 1))
    seeds = np.concatenate(rows).astype(np.float32)
    rng.shuffle(seeds)                                                   # 앞에서부터 잘라도 고르게 줄어든다
    return dict(rest=np.array(rest), out=np.array(out), deep=np.array(deep), free=np.array(free), sort=np.array(sort), brow=np.array(brow), seeds=seeds)


class Hair:
    """길잡이 가닥의 물리. 자리만 기억하는 방식(PBD)이라 세게 당겨도 터지지 않는다."""

    def __init__(self, given):
        self.home = given["rest"].copy()                                 # 빗은 모양(머리에 붙은 좌표). 손으로 바꿀 수 있다
        self.out, self.deep, self.free, self.sort = given["out"], given["deep"], given["free"], given["sort"]
        self.mark = given["sort"] + given["brow"]
        self.x, self.v = self.home.copy(), np.zeros_like(self.home)
        self.goal = self.home.copy()
        self.grab = None
        self.first = self.home.copy()
        self.awake = 0.0
        self.near = []
        for c, r, bone in ((MIDDLE, SIZE - .006, "head"), ((0, 1.40, -.012), (.050, .085, .052), "neck"), ((0, 1.22, -.004), (.165, .185, .118), "chest"), ((.10, 1.335, -.012), (.11, .045, .055), "chest"), ((-.10, 1.335, -.012), (.11, .045, .055), "chest")):
            c, r = np.asarray(c, float), np.asarray(r, float)
            self.near.append(((c, r), bone, np.minimum(self.depth(self.home, c, r), .003)))
        self.t = 0.0

    @staticmethod
    def depth(x, c, s):
        return (np.linalg.norm((x - c) / s, axis=-1) - 1) * s.min()

    def step(self, dt, frames, knob, down=np.array([0, -1.0, 0])):
        """frames: 뼈 이름마다 (회전, 자리 옮김). 빗어 붙인 머리는 손이 닿았을 때만 계산한다."""
        turn, t = frames["head"]
        goal = self.home @ turn.T + t
        self.turn = turn
        self.t += dt
        if self.grab is not None and (self.sort[self.grab[0]] == 0).any():
            self.awake = 1.2
        self.awake = max(0.0, self.awake - dt)
        on = np.flatnonzero(self.sort > 0) if self.awake <= 0 else np.arange(len(self.x))
        off = np.flatnonzero(self.sort == 0) if self.awake <= 0 else on[:0]
        self.x[off], self.v[off] = goal[off], 0
        x, v, end, begin, free = self.x[on], self.v[on], goal[on], self.goal[on], self.free[on]
        self.goal = goal
        grab = None
        if self.grab is not None:
            g, k, w, to = self.grab
            back = np.full(len(self.x), -1)
            back[on] = np.arange(len(on))
            grab = back[g], k, w[:, None], to
        n = max(1, min(6, math.ceil(dt / .009)))
        h = min(dt / n, .012)
        rod = np.diff(end, axis=1)
        long = np.sqrt((rod * rod).sum(2, keepdims=True))
        across = np.diff(end.reshape(-1, ROWS, POINTS, 3), axis=1)
        soft = free[..., None]
        firm = 1 - np.exp(-h * (3.0 * knob["stiff"] + 260 * (1 - soft) ** 3))
        bend = (.10 + .5 * knob["stiff"]) * (1 - .75 * soft[:, 1:]) * .5
        lean = (down - turn @ np.array([0, -1.0, 0])) * 9.8                 # 빗은 모양은 이미 늘어진 모양이라, 기운 만큼만 더 끌린다
        walls = [(m, frames[bone], near[on]) for m, bone, near in self.near]
        for j in range(n):
            want = begin + (end - begin) * ((j + 1) / n)
            c = self.t + j * h
            gust = knob["wind"] * np.array([math.sin(c * .9) + .5 * math.sin(c * 2.3), .12 * math.sin(c * 1.7), .8 * math.sin(c * 1.3 + 1)]) * 2.2
            ripple = knob["wind"] * 1.1 * np.sin(c * 5 + x[..., :1] * 25 + x[..., 1:2] * 18)
            v = v * math.exp(-h * (3.2 + 5 * knob["stiff"])) + (lean + gust + ripple) * h * soft
            p = x + v * h
            p += (want - p) * firm
            for _ in range(2):
                if grab is not None:
                    g, k, w, to = grab
                    p[g, k] += (to - p[g, k]) * w
                p[:, 1:] += (p[:, :-1] + rod - p[:, 1:]) * bend
                q = p.reshape(-1, ROWS, POINTS, 3)                        # 이웃한 길잡이끼리 붙들어 묶음을 지킨다
                d = (q[:, 1:] - q[:, :-1] - across) * .16
                q[:, 1:] -= d
                q[:, :-1] += d
                for a in (0, 1):                                          # 마디의 길이
                    d = p[:, a + 1::2] - p[:, a:-1:2]
                    d *= .5 * (1 - long[:, a::2] / np.sqrt(np.maximum((d * d).sum(2, keepdims=True), 1e-12)))
                    p[:, a:-1:2] += d
                    p[:, a + 1::2] -= d
                p[:, 0] = want[:, 0]
            for (c, s), (br, bt), near in walls:
                q = ((p - bt) @ br - c) / s
                k = np.sqrt((q * q).sum(2))
                deep = near - (k - 1) * s.min()
                hit = deep > 0
                if hit.any():
                    p[hit] += (unit(q[hit] / s) @ br.T) * deep[hit][:, None]
            v = (p - x) / h
            v *= np.minimum(1, 6 / np.sqrt(np.maximum((v * v).sum(2, keepdims=True), 1e-9)))
            x = p
        self.x[on], self.v[on] = x, v
        if knob["keep"] > 0 and self.grab is not None:                    # 빗은 모양을 기억한다
            g = np.unique(self.grab[0])
            back = (self.x[g] - t) @ turn
            self.home[g] += (back - self.home[g]) * min(1, dt * 5 * knob["keep"]) * np.maximum(self.free[g][..., None], .15)

    def reset(self):
        self.home = self.first.copy()
        self.awake = 1.2

    def sheet(self):
        """그래픽 카드에 보낼 표: 자리와 두께, 바깥 방향."""
        old = unit(np.gradient(self.home, axis=1)) @ self.turn.T
        new = unit(np.gradient(self.x, axis=1))
        o = self.out @ self.turn.T
        v = np.cross(old, new)                                            # 휜 만큼 바깥 방향도 함께 돌린다
        c = (old * new).sum(2, keepdims=True)
        o = o * c + np.cross(v, o) + v * (v * o).sum(2, keepdims=True) / np.maximum(1 + c, .05)
        a = np.empty((len(self.x), 2, POINTS, 4), np.float32)
        a[:, 0, :, :3], a[:, 0, :, 3] = self.x, self.deep
        a[:, 1, :, :3], a[:, 1, :, 3] = o, self.mark[:, None]
        return a.reshape(-1, POINTS, 4)
