"""몸과 옷. 바탕 모델의 몸을 그녀의 체형으로 고치고, 니트와 치마를 따로 지어 입힌다.

니트는 몸의 면을 띄우고 천처럼 팽팽하게 이어 만든다. 치마, 신발과 뒷모습은 원본 그림에 없어 추정했다.
"""
from __future__ import annotations

import numpy as np

from .mesh import grid, normals, split, step, unit, weld


def shape(p, arm):
    """체형: 높이마다 너비와 두께를 고친다. arm 은 팔에 붙은 정도."""
    q = p.copy()
    y = p[:, 1]
    leg = step(.80, .70, y)
    x = np.interp(y, [.70, .85, .95, 1.02, 1.08, 1.15, 1.22, 1.30, 1.36, 1.40], [1.05, 1.13, 1.17, 1.20, 1.24, 1.18, 1.10, 1.03, 1.05, 1.05])
    z = np.interp(y, [.70, .85, .95, 1.05, 1.15, 1.25, 1.35], [1.04, 1.10, 1.10, 1.08, 1.05, 1.03, 1.05])
    body = (1 - arm) * (1 - leg)
    q[:, 0] *= 1 + (x - 1) * body
    q[:, 2] = (p[:, 2] - .015) * (1 + (z - 1) * body) + .015
    bust = np.exp(-((np.abs(q[:, 0]) - .066) / .050) ** 2 - ((y - 1.205) / .052) ** 2) * step(.02, .07, p[:, 2]) * (1 - arm)
    q[:, 2] += .046 * bust
    # 다리와 팔은 축에서 조금 도톰하게
    side = np.sign(p[:, 0])
    axis = np.interp(y, [.137, .552, .904], [.0465, .057, .077]) * side
    depth = np.interp(y, [.137, .552, .904], [-.025, -.004, .002])
    fat = 1 + (np.interp(y, [.12, .2, .35, .55, .70, .80], [1.0, 1.04, 1.12, 1.08, 1.12, 1.10]) - 1) * leg * step(.10, .16, y)
    q[:, 0] = np.where(leg > 0, axis + (q[:, 0] - axis) * fat, q[:, 0])
    q[:, 2] = np.where(leg > 0, depth + (q[:, 2] - depth) * fat, q[:, 2])
    along = np.abs(p[:, 0])
    plump = np.interp(along, [.12, .2, .3, .42, .52, .56], [1.0, 1.14, 1.12, 1.12, 1.06, 1.0])
    q[:, 1] = np.where(arm > 0, 1.297 + (q[:, 1] - 1.297) * (1 + (plump - 1) * arm), q[:, 1])
    q[:, 2] = np.where(arm > 0, .002 + (q[:, 2] - .002) * (1 + (plump - 1) * arm), q[:, 2])
    return q


def neighbours(faces, n):
    e = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    count = np.zeros(n)
    np.add.at(count, e.ravel(), 1)
    return e, np.maximum(count, 1)[:, None]


def relax(p, faces, times, amount, hold=None):
    """천을 당겨 펴듯 이웃의 평균 쪽으로. hold 가 1 인 점은 움직이지 않는다."""
    e, count = neighbours(faces, len(p))
    k = amount if hold is None else amount * (1 - hold)[:, None]
    for _ in range(times):
        s = np.zeros_like(p)
        np.add.at(s, e[:, 0], p[e[:, 1]])
        np.add.at(s, e[:, 1], p[e[:, 0]])
        p = p + (s / count - p) * k
    return p


class Body:
    def __init__(self, base):
        names = list(base["bones"])
        self.names = names
        p, f = base["body_p"].astype(float), base["body_f"].astype(int)
        w = np.zeros((len(p), len(names)))
        np.add.at(w, (np.arange(len(p))[:, None], base["body_j"]), base["body_w"])
        w /= w.sum(1, keepdims=True)
        arms = [i for i, n in enumerate(names) if any(k in n for k in ("Arm", "Hand", "Index", "Middle", "Ring", "Little", "Thumb"))]
        arm = step(.15, .75, w[:, arms].sum(1))
        self.p, self.f, self.uv, self.w, self.arm = shape(p, arm), f, base["body_uv"].astype(float), w, arm
        self.g = base["body_g"]

    def nearest(self, q, pool=None):
        """가까운 몸의 점에서 가중치를 빌린다."""
        src = self.p if pool is None else self.p[pool]
        w = self.w if pool is None else self.w[pool]
        out = np.zeros((len(q), w.shape[1]))
        for a in range(0, len(q), 400):
            d = np.linalg.norm(q[a:a + 400, None] - src[None], axis=2)
            i = np.argpartition(d, 6, 1)[:, :6]
            k = 1 / (np.take_along_axis(d, i, 1) + 1e-3) ** 2
            out[a:a + 400] = (w[i] * k[..., None]).sum(1) / k.sum(1, keepdims=True)
        return out

    def skin(self):
        """옷 밖으로 보이는 살: 손과 목, 종아리, 발."""
        c = self.p[self.f].mean(1)
        x = np.abs(c[:, 0])
        keep = (self.g != 3) & ((x > .49) | ((c[:, 1] > 1.30) & (x < .07)) | (c[:, 1] < .62))
        out = {}
        for name, pick, times in (("hands", keep & (x > .4), 1), ("neck", keep & (x < .1) & (c[:, 1] > 1), 1), ("legs", keep & (c[:, 1] < .62) & (c[:, 1] > .0), 1)):
            used, f = np.unique(self.f[pick], return_inverse=True)
            f, v = split(f.reshape(-1, 3), dict(p=self.p[used], w=self.w[used]), dict(uv=self.uv[used]))
            out[name] = dict(p=v["p"], f=f, uv=v["uv"], w=v["w"], m={}, art="skin", kind=0)
        return out

    def knit(self):
        c = self.p[self.f].mean(1)
        x = np.abs(c[:, 0])
        pick = (self.g == 0) & (x < .515) & (c[:, 1] > .985) & (c[:, 1] < 1.365)
        first, to = weld(self.p)
        f = to[self.f[pick]]
        used, f = np.unique(f, return_inverse=True)
        f = f.reshape(-1, 3)
        p, w, arm = self.p[first[used]], self.w[first[used]], self.arm[first[used]]
        f, v = split(f, dict(p=p, w=w, arm=arm[:, None]), {})
        p, w, arm = v["p"], v["w"], v["arm"][:, 0]
        first, to = weld(p)
        f = to[f]
        p, w, arm = p[first], w[first], arm[first]
        n = normals(p, f, np.arange(len(p)))
        along = np.abs(p[:, 0])
        # 여유: 몸통은 조금, 소매는 넉넉하게, 소매 끝에서 모인다
        room = .0065 + arm * np.interp(along, [.15, .25, .40, .48, .515], [.004, .008, .013, .016, .007])
        p = p + n * room[:, None]
        rim = np.zeros(len(p))
        free = step(1.33, 1.28, p[:, 1])
        p = relax(p, f, 14, .5, rim + (1 - free))
        # 가슴 사이와 아래의 골을 천이 가로지른다: 높이마다 앞쪽의 볼록한 선을 따라 당긴다
        body = arm < .3
        front = body & (p[:, 2] > .02)
        for y in np.arange(1.03, 1.33, .008):
            row = front & (np.abs(p[:, 1] - y) < .009)
            if row.sum() < 6:
                continue
            a = np.abs(p[row, 0])
            top = np.quantile(p[row, 2], .97)
            want = top - .012 * np.exp(-(a / .02) ** 2) - np.maximum(a - .075, 0) ** 2 * 7
            k = np.exp(-(a / .09) ** 4) * step(1.33, 1.25, y) * step(1.05, 1.12, y)
            p[row, 2] = np.maximum(p[row, 2], p[row, 2] + (want - p[row, 2]) * .75 * k)
        peak = p[front][:, 2].max()
        drape = peak - np.maximum(1.19 - p[:, 1], 0) * .62 - np.maximum(np.abs(p[:, 0]) - .08, 0) ** 2 * 9
        p[:, 2] = np.where(front & (p[:, 1] < 1.19), np.maximum(p[:, 2], p[:, 2] + (drape - p[:, 2]) * .6), p[:, 2])
        p = relax(p, f, 10, .5, 1 - free)
        # 허리: 치마 위로 살짝 부풀었다가 안으로 들어간다
        y = p[:, 1]
        out = unit(p * [1, 0, 1] - [0, 0, .012])
        blouse = .010 * np.exp(-((y - 1.075) / .022) ** 2) - .012 * step(1.045, 1.005, y)
        p = p + out * (blouse * (1 - arm) * step(1.2, 1.1, y))[:, None]
        p = self.folds(p, f, arm)
        uv = self.wrap(p, arm)
        return dict(p=p, f=f, uv=uv, w=w, m={}, art="knit", bump="weave", grain=(2.2, .20), kind=1)

    @staticmethod
    def folds(p, f, arm):
        """주름: 팔꿈치와 겨드랑이, 허리에 모이는 천."""
        n = normals(p, f, np.arange(len(p)))
        x, y, z = p.T
        a = np.abs(x)
        angle = np.arctan2(y - 1.297, z)
        sleeve = arm * (np.sin(a * 175 + 1.6 * np.sin(angle + 1)) * np.exp(-((a - .335) / .045) ** 2) * .0032 * step(-1.0, .6, np.cos(angle - .6))
                        + np.sin(a * 130 + 2.2 * np.sin(angle * 1 + 2.4)) * np.exp(-((a - .455) / .040) ** 2) * .0042
                        + np.sin(a * 95 + 1.2 * angle) * np.exp(-((a - .19) / .05) ** 2) * .0022)
        pit = (1 - arm) * np.sin((y * .8 + a * 1.0) * 150) * np.exp(-((a - .135) / .035) ** 2 - ((y - 1.235) / .05) ** 2) * .0024
        waist = (1 - arm) * np.sin(np.arctan2(x, z) * 9 + y * 60 + np.sin(np.arctan2(x, z) * 4) * 1.5) * np.exp(-((y - 1.075) / .035) ** 2) * .0030
        return p + n * (sleeve + pit + waist)[:, None]

    @staticmethod
    def wrap(p, arm):
        """결의 자리: 몸통은 세로로, 소매는 팔을 따라."""
        x, y, z = p.T
        body = np.stack([x * 1.0 + np.sign(x) * 0, y], 1)
        sleeve = np.stack([(y - 1.297) * 1.0 + z * .35, x], 1)
        k = step(.35, .65, arm)[:, None]
        return (body * (1 - k) + sleeve * k) * 6

    def collar(self):
        """접어 내린 목 폴라. 바깥 겹이 턱 밑에서 둥글게 말린다."""
        t = np.linspace(-np.pi, np.pi, 65)
        prof = [(.050, 1.330), (.0475, 1.360), (.0470, 1.385), (.0485, 1.399), (.0525, 1.405), (.0570, 1.402), (.0600, 1.392), (.0625, 1.375), (.0655, 1.352), (.0690, 1.332), (.0720, 1.318), (.0700, 1.310), (.0640, 1.312)]
        rows = []
        for r, y in prof:
            lean = np.interp(y, [1.31, 1.40], [.004, .012])
            front = np.interp(y, [1.31, 1.40], [-.010, -.002])                   # 앞이 뒤보다 조금 낮다
            sag = .0018 * np.sin(t * 5 + 1.0) + .0012 * np.sin(t * 9)
            k = step(.052, .062, r)
            rows.append(np.stack([(r + sag * k) * np.sin(t) * 1.03, y + front * np.cos(t) + sag * k, lean - .014 + (r + sag * k) * np.cos(t) * .98], 1))
        p = np.stack(rows)
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.array(prof), axis=0), axis=1))])
        uv = np.stack(np.meshgrid(np.linspace(0, 26, 65), far * 12), -1)
        q = p.reshape(-1, 3)
        w = np.zeros((len(q), len(self.names)))
        k = step(1.32, 1.40, q[:, 1])
        w[:, self.names.index("neck")] = .25 + .45 * k
        w[:, self.names.index("upperChest")] = .75 - .45 * k
        return dict(p=q, f=grid(p), uv=uv.reshape(-1, 2), w=w, m={}, art="knit", bump="rib", grain=(1, 1.0), kind=1, both=True)

    def cuffs(self):
        out = {}
        for sign, side in ((1, "left"), (-1, "right")):
            t = np.linspace(0, 2 * np.pi, 41)
            prof = [(.440, .0370), (.446, .0415), (.458, .0405), (.475, .0375), (.495, .0350), (.512, .0342), (.520, .0325), (.519, .0285), (.505, .0275)]
            rows = [np.stack([np.full(41, x * sign), 1.294 + r * .95 * np.sin(t), -.004 + .006 * step(.44, .52, x) + r * np.cos(t)], 1) for x, r in prof]
            p = np.stack(rows)
            uv = np.stack(np.meshgrid(np.linspace(0, 16, 41), np.arange(9) * .15), -1)
            q = p.reshape(-1, 3)
            w = np.zeros((len(q), len(self.names)))
            k = step(.50, .56, np.abs(q[:, 0]))
            w[:, self.names.index(side + "Hand")] = k
            w[:, self.names.index(side + "LowerArm")] = 1 - k
            f = grid(p)
            out["cuff" + side[0].upper()] = dict(p=q, f=f if sign > 0 else f[:, ::-1], uv=uv.reshape(-1, 2), w=w, m={}, art="knit", bump="rib", grain=(1, 1.0), kind=1, both=True)
        return out

    def skirt(self):
        """검은 하이웨이스트 치마. 허리에서 무릎 아래까지."""
        ys = np.concatenate([[1.052, 1.056, 1.050], np.linspace(1.035, .50, 34), [.497, .503]])
        turns = 72
        t = np.linspace(-np.pi, np.pi, turns, endpoint=False)
        f, v = split(self.f[self.g == 0], dict(p=self.p, a=self.arm[:, None]), {})
        f, v = split(f, v, {})
        mine = v["p"][(v["a"][:, 0] < .1) & (np.abs(v["p"][:, 0]) < .3)]
        rows = []
        for i, y in enumerate(ys):
            near = mine[np.abs(mine[:, 1] - np.clip(y, .50, 1.05)) < .014]
            c = np.array([0, .004 if y > .8 else np.interp(y, [.5, .8], [-.012, .004])])
            d = near[:, [0, 2]] - c
            reach = np.array([(d @ np.array([np.sin(a), np.cos(a)])).max() for a in t])          # 볼록한 둘레: 두 다리를 함께 감싼다
            ease = np.interp(y, [.5, .62, .85, 1.0, 1.05], [.026, .020, .012, .008, .006])
            r = reach + ease
            r = r - (.006 if i in (0,) else 0) - (.008 if i == len(ys) - 1 else 0)
            rows.append(r)
        r = np.stack(rows)
        for _ in range(3):
            r[3:-3] = (r[2:-4] + 2 * r[3:-3] + r[4:-2]) / 4
            r = (np.roll(r, 1, 1) + 2 * r + np.roll(r, -1, 1)) / 4
        yy = ys[:, None]
        r = r + .0035 * np.sin(t * 7 + yy * 9) * step(.85, .5, yy) + .0012 * np.sin(yy * 95 + 3 * np.sin(t)) * step(1.0, .93, yy) * step(.78, .88, yy)
        cz = np.interp(yy, [.5, .8], [-.012, .004])
        # 앞에서 본 도형이 둘레의 지지선이므로 가로와 앞뒤 반지름의 타원으로 되돌린다
        rx = (r[:, [turns * 3 // 4]] + r[:, [turns // 4]]) / 2
        rf, rb = r[:, [turns // 2]], r[:, [0]]
        rz = np.where(np.cos(t) > 0, rf, rb)
        wob = r / np.maximum(np.sqrt((rx * np.sin(t)) ** 2 + (rz * np.cos(t)) ** 2), 1e-6)
        s, k = np.sin(t), np.cos(t)
        sq = (np.abs(s) ** 2.3 + np.abs(k) ** 2.3) ** (-1 / 2.3)
        p = np.stack([rx * s * sq * np.clip(wob, .97, 1.03), np.broadcast_to(yy, r.shape), cz + rz * k * sq * np.clip(wob, .97, 1.03)], -1)
        q = p.reshape(-1, 3)
        w = np.zeros((len(q), len(self.names)))
        leg = step(.96, .66, q[:, 1]) * .9
        left = step(-.07, .07, q[:, 0])
        for name, v in (("hips", 1 - leg), ("leftUpperLeg", leg * left), ("rightUpperLeg", leg * (1 - left))):
            w[:, self.names.index(name)] = v
        uv = np.stack([np.broadcast_to(t / np.pi * 4, r.shape), np.broadcast_to(yy * 8, r.shape)], -1)
        return dict(p=q, f=grid(p, True), uv=uv.reshape(-1, 2), w=w, m={}, art="skirt", bump="weave", grain=(3, .12), kind=7, both=True)

    def shoes(self):
        """낮은 굽의 검은 구두. 발의 면을 띄워 갑피를 만들고 밑창과 굽을 잇는다."""
        out = {}
        for sign, side in ((1, "left"), (-1, "right")):
            pick = (self.g == 1) & (self.p[self.f].mean(1)[:, 0] * sign > 0)
            first, to = weld(self.p)
            used, f = np.unique(to[self.f[pick]], return_inverse=True)
            f = f.reshape(-1, 3)
            p = self.p[first[used]]
            c = p[f].mean(1)
            top = np.interp(c[:, 2], [-.06, -.02, .04, .075], [.118, .088, .066, .074])            # 발등이 드러나는 목선
            f = f[c[:, 1] < top]
            f, v = split(f, dict(p=p), {})
            p = v["p"]
            n = normals(p, f)
            p = p + n * .0035
            w = np.zeros((len(p), len(self.names)))
            toe = step(.045, .085, p[:, 2])
            w[:, self.names.index(side + "Foot")] = 1 - toe
            w[:, self.names.index(side + "Toes")] = toe
            out["shoe" + side[0].upper()] = dict(p=p, f=f, uv=p[:, [0, 2]] * 3, w=w, m={}, art="plain", kind=7, color=(.022, .02, .022), both=True)
            foot = p[p[:, 1] < p[:, 1].min() + .07]
            zs = np.linspace(foot[:, 2].min() + .002, foot[:, 2].max() - .001, 26)
            rows = []
            for z in zs:
                near = foot[np.abs(foot[:, 2] - z) < .008]
                rows.append((near[:, 0].min(), near[:, 0].max(), near[:, 1].min()))
            r = np.array(rows)
            for _ in range(3):
                r[1:-1] = (r[:-2] + 2 * r[1:-1] + r[2:]) / 4
            floor = p[:, 1].min() - .004
            heel = step(zs[0] + .062, zs[0] + .050, zs)
            low = np.maximum(r[:, 2] - .005, floor) * (1 - heel) + floor * heel
            ring = [np.stack([r[:, 0], r[:, 2] + .004, zs], 1), np.stack([r[:, 1], r[:, 2] + .004, zs], 1), np.stack([r[:, 1] - .002 - .006 * heel, low, zs], 1), np.stack([r[:, 0] + .002 + .006 * heel, low, zs], 1)]
            q = np.stack(ring, 1)
            w = np.zeros((q.shape[0] * 4, len(self.names)))
            toe = np.repeat(step(.045, .085, zs), 4)
            w[:, self.names.index(side + "Foot")] = 1 - toe
            w[:, self.names.index(side + "Toes")] = toe
            out["sole" + side[0].upper()] = dict(p=q.reshape(-1, 3), f=grid(q, True), uv=np.zeros((len(w), 2)), w=w, m={}, art="plain", kind=7, color=(.03, .022, .018), both=True, hard=True)
        return out

    def finger(self, name):
        """손가락 끝 마디: 끝의 자리와 손등 쪽 겉면의 높이."""
        i = self.names.index(name)
        mine = self.p[self.w[:, i] > .6]
        sign = np.sign(mine[:, 0].mean())
        return i, sign, mine

    def nails(self):
        out = {}
        s, t = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(-1, 1, 9))
        for side in ("left", "right"):
            for f in ("Thumb", "Index", "Middle", "Ring", "Little"):
                i, sign, mine = self.finger(side + f + "Distal")
                d = unit(np.array([sign, 0, .75 if f == "Thumb" else 0.0]))
                along = mine @ d
                tip = mine[np.argmax(along)]
                long, wide = (.0066, .0056) if f == "Thumb" else (.0056 if f != "Little" else .0048, .0042 if f != "Little" else .0036)
                near = mine[along > along.max() - .016]
                mid = (near.max(0) + near.min(0)) / 2
                side_ = np.cross(d, [0, 1, 0])
                r = np.sqrt(np.clip(1 - (np.abs(s) ** 2.6 + np.abs(t) ** 2.6), 0, 1))
                k = np.maximum(1, (np.abs(s) ** 2.6 + np.abs(t) ** 2.6) ** (1 / 2.6))
                a, b = s / k * long, t / k * wide
                top = near[:, 1].max()
                c = tip - d * (long * .75)
                c = np.array([c[0] if f == "Thumb" else tip[0] - d[0] * long * .75, 0, mid[2] if f != "Thumb" else c[2]])
                p = c + a[..., None] * d + b[..., None] * side_
                p[..., 1] = top - .0010 + .0010 * r - (b / wide) ** 2 * .0022 - np.maximum(a / long, 0) ** 2 * .0016
                w = np.zeros((81, len(self.names)))
                w[:, i] = 1
                out["nail" + side[0].upper() + f] = dict(p=p.reshape(-1, 3), f=grid(p), uv=np.zeros((81, 2)), w=w, m={}, art="plain", kind=7, color=(.80, .36, .27), both=True)
        return out

    def ring(self):
        """왼손 약지의 은반지."""
        i, sign, mine = self.finger("leftRingProximal")
        x = np.quantile(mine[:, 0], .55)
        near = mine[np.abs(mine[:, 0] - x) < .009]
        c, r = (near.max(0) + near.min(0)) / 2, (near.max(0) - near.min(0)) / 2
        a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 28, endpoint=False), np.linspace(0, 2 * np.pi, 9))
        ry, rz = r[1] + .0006 + .0009 * np.cos(b), r[2] + .0006 + .0009 * np.cos(b)
        p = np.stack([x + .0022 * np.sin(b), c[1] + ry * np.sin(a), c[2] + rz * np.cos(a)], -1)
        w = np.zeros((p.shape[0] * p.shape[1], len(self.names)))
        w[:, i] = 1
        return dict(p=p.reshape(-1, 3), f=grid(p, True), uv=np.zeros((len(w), 2)), w=w, m={}, art="plain", kind=8, color=(.72, .73, .76), both=True)

    def parts(self):
        out = dict(self.skin(), **self.nails(), ring=self.ring(), knit=self.knit(), collar=self.collar(), **self.cuffs(), skirt=self.skirt(), **self.shoes())
        return out
