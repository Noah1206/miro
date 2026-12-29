"""입은 옷. 구워 둔 주름(clothes.npz)을 촘촘한 면으로 만들고, 실행 중에는 거친 그물이 물리로 움직이며 그 면을 끌고 다닌다."""
from __future__ import annotations

import math

import numpy as np

from .body import relax
from .cloth import CUT, LOW, SLEEVE, Pattern, Solver, color, knit_pattern, skirt_pattern
from .mesh import normals, split, step, unit, weld

EACH = 3                                                    # 그물 한 칸이 촘촘한 면 세 칸을 끈다


class Wardrobe:
    """옷의 면과 그물. 그물의 점(마디)은 뼈처럼 쓰인다."""

    def __init__(self, sewn: dict, body, skin, bones):
        self.parts, self.at, self.panels = {}, [], []
        nodes = 0
        net = Pattern()
        for cloth, pattern in (("knit", knit_pattern(CUT["knit"])), ("skirt", skirt_pattern(CUT["skirt"]))):
            pattern.finish()
            x = sewn[cloth].astype(float)
            coarse = np.full(pattern.n, -1)
            use = np.unique(np.concatenate([ids[::EACH, ::EACH].ravel() for _, ids, _, _ in pattern.panels]))
            coarse[use] = np.arange(len(use)) + nodes
            nodes += len(use)
            self.at.append(x[use])
            points, faces, labels, first, base = [], [], [], 0, len(self.panels)
            for k, (name, ids, flat, wrap) in enumerate(pattern.panels):
                n, m = ids.shape
                j, i = np.meshgrid(np.arange(n), np.arange(m), indexing="ij")
                points.append(np.concatenate([x[ids], flat, j[..., None], i[..., None]], -1).reshape(-1, 7))
                a = (j[:-1, :-1] * m + i[:-1, :-1]).ravel() + first
                odd = ((j + i)[:-1, :-1].ravel() % 2).astype(bool)[:, None]          # 대각선을 번갈아 놓아 결이 쏠리지 않게
                q = np.where(odd, np.stack([a, a + m, a + 1, a + 1, a + m, a + m + 1], 1), np.stack([a, a + m, a + m + 1, a, a + m + 1, a + 1], 1))
                if name in ("back", "sleeveL", "collar"):
                    pass
                faces.append(q.reshape(-1, 3))
                row = np.repeat(j[:-1, :-1].ravel(), 2)
                rib = (row >= SLEEVE) if name.startswith("sleeve") else (row < 7) if name in ("front", "back") else np.full(len(row), name == "collar")
                labels.append(np.stack([np.full(len(row), k + base), rib], 1))
                self.panels.append(coarse[ids[::EACH, ::EACH]])
                net.add(name, self.panels[-1], x[ids[::EACH, ::EACH]], wrap)
                first += n * m
            v, f, l = np.concatenate(points), np.concatenate(faces), np.concatenate(labels)
            f = self.face_out(v[:, :3], f, l[:, 0], skin)
            f, w = split(f, dict(p=v[:, :3]), dict(rest=v[:, 3:]))
            l = np.tile(l, (4, 1))
            p, rest = w["p"], w["rest"]
            one, to = weld(p)
            smooth = relax(p[one], to[f], 40, .5)[to]
            n0, n1 = normals(p, f, to), normals(smooth, f, to)
            for name, pick, look in ((cloth, ~l[:, 1].astype(bool), None), (cloth + "Rib", l[:, 1].astype(bool), "rib")):
                if not pick.any():
                    continue
                used, g = np.unique(f[pick], return_inverse=True)
                panel = np.zeros(len(p), int)
                panel[f[pick].ravel()] = np.repeat(l[pick, 0], 3)
                j, w4 = self.bind(panel[used], rest[used, 2:])
                uv = rest[used, :2] * ([68, 12] if look else [6, 6] if cloth == "knit" else [7, 8])
                part = dict(p=p[used], n=n0[used], f=g.reshape(-1, 3), uv=uv, j4=j, w4=w4, m={}, fold=(p - smooth)[used], calm=n1[used], both=True)
                part.update(dict(art="skirt", bump="weave", grain=(3, .12), kind=7) if cloth == "skirt" else dict(art="knit", bump="rib", grain=(1, .8), kind=1) if look else dict(art="knit", bump="weave", grain=(2.2, .30), kind=1))
                self.parts[name] = part
        self.x0 = np.concatenate(self.at)
        net.n = len(self.x0)
        net.finish()
        self.pairs, self.rest, self.sort = net.pairs, net.rest, net.sort
        self.knit = len(self.at[0])
        # 마디마다 가장 가까운 살: 뼈의 가중치를 빌리고, 뚫고 들어가지 못할 벽으로 쓴다
        skin.move(bones)
        limb = skin.w[:, [i for i, n in enumerate(body.names) if any(k in n for k in ("Arm", "Hand"))]].sum(1)
        kind = np.zeros(len(self.x0), int)                                          # 소매는 팔에만, 몸통은 몸에만 붙인다. 늘어뜨린 팔이 골반 옆이라 헷갈리기 쉽다
        for name, ids, _, _ in net.panels:
            if name.startswith("sleeve"):
                kind[ids[1:]] = 1
        at = np.zeros(len(self.x0), int)
        for k, pool in ((0, np.flatnonzero(limb < .45)), (1, np.flatnonzero(limb > .55))):
            q = self.x0[kind == k]
            at[kind == k] = pool[((q[:, None] - skin.x[pool][None]) ** 2).sum(2).argmin(1)]
        d = ((self.x0[:, None] - skin.x[skin.near[at]]) ** 2).sum(2)
        k = 1 / (d + 1e-4)
        self.w = (skin.w[skin.near[at]] * k[..., None]).sum(1) / k.sum(1)[:, None]
        e = net.pairs[net.sort == 0]                                                # 솔기를 건너 가중치를 고르게 풀어 준다
        count = np.maximum(np.bincount(e.ravel(), minlength=len(self.x0)), 1)[:, None]
        for _ in range(5):
            s = np.zeros_like(self.w)
            np.add.at(s, e[:, 0], self.w[e[:, 1]])
            np.add.at(s, e[:, 1], self.w[e[:, 0]])
            self.w += (s / count - self.w) * .5
        self.w /= self.w.sum(1, keepdims=True)
        low = np.arange(len(self.x0)) >= self.knit                                  # 치마는 두 다리를 나눠 따르지 않고 골반을 주로 따른다
        names = body.names
        t = step(1.0, .60, self.x0[:, 1]) * .55
        side = step(-.10, .10, self.x0[:, 0])
        for name, v in (("hips", 1 - t), ("leftUpperLeg", t * side), ("rightUpperLeg", t * (1 - side))):
            self.w[low, names.index(name)] = v[low]
        self.w[low] *= 0
        for name, v in (("hips", 1 - t), ("leftUpperLeg", t * side), ("rightUpperLeg", t * (1 - side))):
            self.w[low, names.index(name)] = v[low]
        m = np.einsum("nk,kij->nij", self.w, bones)
        self.bind0 = np.einsum("nji,nj->ni", np.linalg.inv(m[:, :, :3]).transpose(0, 2, 1), self.x0 - m[:, :, 3])
        self.wall_w, self.wall_p = skin.w[at], skin.p[at]
        m = np.einsum("nk,kij->nij", self.wall_w, bones)
        self.wall_n = np.einsum("nji,nj->ni", m[:, :, :3], skin.n[at])
        self.clear = np.minimum(np.einsum("ni,ni->n", self.x0 - skin.x[at], skin.n[at]), .008)
        # 얼마나 자유로운가: 목깃과 허리춤, 소매 끝은 덜 움직인다
        free = np.ones(len(self.x0))
        for (name, ids, _, _) in net.panels:
            r = np.arange(ids.shape[0])[:, None] * EACH
            if name == "collar":
                free[ids] = .35
            elif name == "skirt":
                free[ids] = step(0, 18, r)
            elif name.startswith("sleeve"):
                free[ids] = np.minimum(1, 1 - .6 * step(SLEEVE - 3, SLEEVE + 2, r))
        self.free = free
        self.net = net.panels

    def face_out(self, p, f, panel, skin):
        """조각마다 겉이 바깥을 보게 면의 차례를 맞춘다."""
        f = f.copy()
        for k in np.unique(panel):
            pick = np.flatnonzero(panel == k)
            q = p[f[pick]]
            n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
            some = np.linspace(0, len(pick) - 1, 60).astype(int)
            c = q[some].mean(1)
            at = skin.find(c)
            if (n[some] * skin.n[at]).sum() < 0:
                f[pick] = f[pick][:, ::-1]
        return f

    def bind(self, panel, rc):
        j, w = np.zeros((len(panel), 4), int), np.zeros((len(panel), 4))
        for k in np.unique(panel):
            pick = panel == k
            ids = self.panels[k]
            g = np.minimum(rc[pick] / EACH, np.array(ids.shape) - 1)
            i = np.minimum(g.astype(int), np.array(ids.shape) - 2)
            t = g - i
            for c, (a, b) in enumerate(((0, 0), (0, 1), (1, 0), (1, 1))):
                j[pick, c] = ids[i[:, 0] + a, i[:, 1] + b]
                w[pick, c] = np.abs(1 - a - t[:, 0]) * np.abs(1 - b - t[:, 1])
        return j, w


class Cloth:
    """그물의 물리."""

    def __init__(self, w: Wardrobe):
        self.w = w
        self.x, self.v = w.x0.copy(), np.zeros_like(w.x0)
        self.solver = Solver(len(self.x), w.pairs, w.rest, w.sort, (0, 6e-6, 6e-5))
        self.home = w.bind0.copy()
        self.grab = None
        self.goal = self.x.copy()
        a = [ids for _, ids, _, _ in w.net]
        # 마디의 방향을 재는 이웃: 줄과 칸으로 하나씩
        n = len(self.x)
        self.ends = np.tile(np.arange(n)[:, None], (1, 4))
        for ids in a:
            up, down = np.vstack([ids[1:], ids[-1:]]), np.vstack([ids[:1], ids[:-1]])
            left, right = np.hstack([ids[:, :1], ids[:, :-1]]), np.hstack([ids[:, 1:], ids[:, -1:]])
            if (ids[:, 0] == ids[:, -1]).all():
                left[:, 0], right[:, -1] = ids[:, -2], ids[:, 1]
            self.ends[ids.ravel()] = np.stack([up, down, left, right], -1).reshape(-1, 4)
        self.f0 = self.frames(w.x0)
        self.edge = w.pairs[w.sort == 0]
        self.count = np.maximum(np.bincount(self.edge.ravel(), minlength=n), 1)[:, None]

    def frames(self, x):
        e = self.ends
        a, b = unit(x[e[:, 0]] - x[e[:, 1]]), x[e[:, 3]] - x[e[:, 2]]
        n = unit(np.cross(a, b))
        return np.stack([a, np.cross(n, a), n], 2)

    def step(self, dt, bones, knob):
        w = self.w
        m = (w.w @ bones.reshape(len(bones), 12)).reshape(-1, 3, 4)
        goal = np.einsum("nij,nj->ni", m[:, :, :3], self.home) + m[:, :, 3]
        m = (w.wall_w @ bones.reshape(len(bones), 12)).reshape(-1, 3, 4)
        wall = np.einsum("nij,nj->ni", m[:, :, :3], w.wall_p) + m[:, :, 3]
        out = unit(np.einsum("nij,nj->ni", m[:, :, :3], w.wall_n))
        s = self.solver
        s.rest = w.rest * knob["loose"]
        s.soft[2] = 6e-5 / max(knob["starch"], .05)
        n = max(1, min(5, math.ceil(dt / .008)))
        h = min(dt / n, .010)
        firm = (1 - np.exp(-h * (3.5 * knob["starch"] + 90 * (1 - w.free) ** 2)))[:, None]
        heavy = 9.8 * max(0, min(1, (knob["loose"] - 1) * 5)) * .5
        s.mass = np.where(w.free < .02, 0, 1.0)
        for j in range(n):
            want = self.goal + (goal - self.goal) * ((j + 1) / n)
            x = self.x + (goal - self.goal) * (.92 / n)                    # 몸이 움직이면 옷도 거의 함께 간다. 나머지가 늦게 따라오며 출렁인다
            self.v *= math.exp(-h * 5)
            self.v[:, 1] -= heavy * h
            q = x + self.v * h
            q += (want - q) * firm
            for _ in range(2):
                if self.grab is not None:
                    i, k, to = self.grab
                    q[i] += (to - q[i]) * k[:, None]
                s.pull(q, h)
            deep = w.clear - np.einsum("ij,ij->i", q - wall, out)
            q += out * np.maximum(deep, 0)[:, None]
            self.v = (q - x) / h
            fast = np.linalg.norm(self.v, axis=1, keepdims=True)
            self.v *= np.minimum(1, 4 / np.maximum(fast, 1e-9))
            self.x = q
        self.goal = goal
        # 마디 하나만 삐죽 튀지 않게, 제자리에서 벗어난 만큼을 이웃과 고르게 나눈다
        d = self.x - goal
        a, b = self.edge.T
        s = np.stack([np.bincount(a, d[b, k], len(d)) + np.bincount(b, d[a, k], len(d)) for k in range(3)], 1)
        self.x = self.x + (s / self.count - d) * min(1, dt * 14)

    def matrix(self):
        """마디마다 3x4 행렬: 처음 자리의 면을 지금 자리로 돌리고 옮긴다."""
        r = self.frames(self.x) @ self.f0.transpose(0, 2, 1)
        t = self.x - np.einsum("nij,nj->ni", r, self.w.x0)
        return np.concatenate([r, t[:, :, None]], 2).astype(np.float32)
