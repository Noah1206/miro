"""얼굴. 바탕 모델의 얼굴을 원본 그림에서 잰 치수로 다시 빚는다.

그림에서 잰 값은 '두 눈 사이'가 원점인 픽셀(a: 오른쪽, b: 아래)이고, K 를 곱하면 미터가 된다.
고개가 기울고 살짝 돌아간 그림이라 왼쪽과 오른쪽을 평균해 좌우가 같은 얼굴로 만든다.
"""
from __future__ import annotations

import numpy as np

from .mesh import Bend, grid, loops, normals, spline, split, step, weld

K = .00031                      # 원본 1픽셀 = 0.31mm. 턱에서 정수리까지 24cm 가 된다
EYE_Y = 1.500                   # 두 눈 사이의 높이

# 높이: (바탕 모델에서, 원본에서) 턱끝, 입, 코끝, 눈, 눈썹, 정수리
ROWS = [(1.3887, 360), (1.4212, 216), (1.4457, 100), (1.4793, 16), (1.5180, -96), (1.6208, -430)]
# 얼굴의 반너비: 원본의 턱선에서
B = [-430, -330, -280, -200, -100, 0, 60, 100, 142, 180, 225, 260, 280, 307, 336, 352, 360]
WIDE = [150, 200, 222, 243, 252, 251, 243, 233, 219, 204, 183, 159, 141, 110, 70, 42, 24]
# 눈(좌우 평균, 안쪽 구석에서 바깥 구석으로)
UP = [(72, 27), (82, 19), (96, 12), (114, 6), (133, 2), (152, 1), (172, 3), (192, 7), (212, 14)]
LOW = [(72, 28), (84, 30), (96, 28), (114, 25), (133, 24), (152, 24), (172, 26), (190, 27), (203, 22), (212, 15)]
IRIS, IRIS_R = (134, 12), 37
BROW = [(50, -90), (72, -99), (105, -103), (140, -101), (175, -94), (205, -82), (232, -66), (248, -55)]
BROW_W = [12, 15.5, 16, 14.5, 12, 9, 5, 1]
# 입 모양: 반너비, 구석의 높이, 윗선, 아랫선, 턱이 내려가는 만큼, 앞으로 내미는 만큼
MOUTHS = {"다묾": (52, 211, 215, 216), "씩": (92, 204, 212, 247, 4), "미소": (66, 205, 215.5, 216.5), "활짝": (84, 203, 211, 272, 24), "오": (30, 218, 203, 240, 14, 10), "삐죽": (40, 219, 212, 213, 0, 9),
          "아": (50, 214, 206, 258, 22), "이": (76, 211, 210, 232, 4), "우": (26, 217, 209, 229, 8, 12), "에": (64, 211, 208, 240, 12)}


def at(a, b):
    return np.stack([np.asarray(a, float) * K, EYE_Y - np.asarray(b, float) * K], -1)


def height(y):
    old, new = np.array(ROWS).T
    new = EYE_Y - new * K
    slope = np.gradient(new, old)
    y = np.asarray(y, float)
    i = np.clip(np.searchsorted(old, y) - 1, 0, len(old) - 2)
    h = old[i + 1] - old[i]
    t = np.clip((y - old[i]) / h, 0, 1)
    v = (2 * t ** 3 - 3 * t ** 2 + 1) * new[i] + (t ** 3 - 2 * t ** 2 + t) * h * slope[i] + (3 * t ** 2 - 2 * t ** 3) * new[i + 1] + (t ** 3 - t ** 2) * h * slope[i + 1]
    return v + np.minimum(y - old[0], 0) * slope[0] + np.maximum(y - old[-1], 0) * slope[-1]


class Head:
    def __init__(self, base):
        p, f, uv = base["face_p"].astype(float), base["face_f"].astype(int), base["face_uv"].astype(float)
        ear = np.zeros(len(p), bool)
        ear[f[base["face_g"] == 1]] = True
        g = f[base["face_g"] == 0]
        edges = np.concatenate([g[:, [0, 1]], g[:, [1, 2]], g[:, [2, 0]]])
        u, v = p[edges[:, 0]], p[edges[:, 1]]
        rows = np.arange(1.3895, 1.62, .003)
        wide = []
        for y in rows:                                   # 높이마다 면을 잘라 실제 너비를 잰다
            hit = (u[:, 1] <= y) != (v[:, 1] <= y)
            k = (y - u[hit, 1]) / (v[hit, 1] - u[hit, 1])
            wide.append(np.abs(u[hit, 0] + k * (v[hit, 0] - u[hit, 0])).max())
        wide = np.array(wide)
        for _ in range(2):
            wide[1:-1] = (wide[:-2] + 2 * wide[1:-1] + wide[2:]) / 4
        self.rows, self.wide = rows, np.maximum(wide, .006)
        morphs = {k[7:]: base[k].astype(float) for k in base.files if k.startswith("face_m_")}
        q = self.coarse(p)
        # 눈: 바탕의 눈구멍을 원본의 눈꺼풀 선으로 옮긴다
        first, to = weld(p)
        rings = [first[r] for r in loops(to[f])]
        eyes = [r for r in rings if len(r) == 24]
        mouth = next(r for r in rings if len(r) == 32)
        src, dst, self.lids = [], [], {}
        for ring in eyes:
            e = q[ring]
            side = 1 if e[:, 0].mean() > 0 else -1
            x = e[:, 0] * side
            t = (x - x.min()) / (x.max() - x.min())
            ends = np.interp(t, [0, 1], [e[np.argmin(x), 1], e[np.argmax(x), 1]])
            up = e[:, 1] >= ends
            u, v = np.array(UP, float), np.array(LOW, float)
            want = np.zeros((len(e), 2))
            for line, pick in ((u, up), (v, ~up)):
                s = (line[:, 0] - line[0, 0]) / (line[-1, 0] - line[0, 0])
                want[pick] = at(np.interp(t[pick], s, line[:, 0]), np.interp(t[pick], s, line[:, 1]))
            want[:, 0] *= side
            src.append(e[:, :2])
            dst.append(want)
            self.lids["L" if side > 0 else "R"] = (ring, up, t)
        fixed = np.concatenate([at(np.array(WIDE) * s, B) for s in (1, -1)] + [at(np.zeros(12), np.linspace(-300, 340, 12))]
                               + [at(np.linspace(-200, 200, 9), np.full(9, b)) for b in (-190, 140)] + [q[mouth][:, :2]])
        src, dst = np.concatenate(src + [fixed]), np.concatenate(dst + [fixed])
        self.eye = Bend(src, dst - src)
        self.front = None
        r = self.fine(q)
        front = r[~ear]
        nz = normals(r, f, to)[~ear][:, 2]
        pick = (nz > .15) & (front[:, 2] > -.01)
        self.relief(front[pick])
        r[:, 2] += self.slide(q, r)
        self.p, self.f, self.uv, self.ear, self.ring = r, f, uv, ear, mouth
        self.m = {}
        for k, d in morphs.items():
            if k.startswith(("shut", "smile", "wide", "eye")):
                c = self.coarse(p + d)
                e = self.fine(c)
                # 감은 눈은 얼굴의 겉을 따라 내려온다
                self.m[k] = np.concatenate([(e - r)[:, :2], d[:, 2:] * .9 + self.slide(c, e)[:, None] - self.slide(q, self.fine(q))[:, None]], 1)
        self.lips()

    def coarse(self, p):
        """1단계: 높이와 너비의 비례. 코와 턱은 조금 앞으로."""
        y = height(p[:, 1])
        b = (EYE_Y - y) / K
        k = np.interp(b, B, WIDE) * K / np.interp(p[:, 1], self.rows, self.wide)
        q = np.stack([p[:, 0] * k, y, p[:, 2] * .92], 1)
        near = np.exp(-(q[:, 0] / (15 * K + .0)) ** 2)
        q[:, 2] += .0065 * near * step(-40, 92, b) * step(128, 104, b)                      # 콧대와 코끝
        q[:, 2] += .007 * step(230, 350, b) * step(-.02, .05, p[:, 2])                      # 턱끝
        q[:, 2] += .002 * np.exp(-(q[:, 0] / (60 * K)) ** 2) * np.exp(-((b - 214) / 34) ** 2)       # 입술 언저리
        return q

    def fine(self, q):
        """2단계: 눈매. 앞쪽 얼굴에만 듣는다."""
        r = q.copy()
        k = step(-.005, .03, q[:, 2])[:, None]
        r[:, :2] += self.eye(q[:, :2]) * k
        return r

    def relief(self, pts):
        self.pts = np.concatenate([pts, pts * [-1, 1, 1]])
        self.surface = Bend(self.pts[:, :2], self.pts[:, 2:], power=1, soft=2e-4)

    def z(self, xy):
        """얼굴 앞면의 깊이."""
        return self.surface(np.asarray(xy, float))[:, 0]

    def slide(self, a, b):
        k = step(-.005, .03, a[:, 2])
        return (self.z(b[:, :2]) - self.z(a[:, :2])) * k * .8

    def lips(self):
        """입: 다문 입의 틈을 넓히고, 입 모양마다 윗선과 아랫선으로 모프를 만든다."""
        ring = self.p[self.ring]
        x = ring[:, 0]
        t = (x - x.min()) / (x.max() - x.min()) * 2 - 1
        order = np.argsort(-np.abs(t))[:2]
        # 고리를 두 구석에서 나눠 윗입술과 아랫입술을 가른다
        i, j = sorted(int(v) for v in order)
        n = len(ring)
        part = np.zeros(n, bool)
        part[i + 1:j] = True
        self.upper = part if self.above(part) else ~part
        self.t = t
        self.corner = np.zeros(n, bool)
        self.corner[[i, j]] = True
        base, _ = self.say(*MOUTHS["다묾"])
        self.p = self.p + base
        for name, shape in MOUTHS.items():
            if name != "다묾":
                self.m["입 " + name] = self.say(*shape)[0]
        self.hole = self.p[self.ring]

    def say(self, wide, corner, up, low, jaw=0, out=0.0):
        """입 모양 하나: 반너비, 구석의 높이, 윗선과 아랫선의 가운데 높이, 턱이 내려가는 만큼."""
        q = self.p
        ring = q[self.ring]
        t, curve = self.t, 1 - np.abs(self.t) ** 2.2
        b = np.where(self.upper, corner + (up - corner) * curve, corner + (low - corner) * (1 - np.abs(t) ** 2.6))
        b = np.where(self.corner, corner, b)
        want = at(t * wide, b)
        a, d = q[:, 0] / K, (EYE_Y - q[:, 1]) / K
        # 입술 둘레의 살은 가장 가까운 입술 선을 따라가고, 멀어질수록 제자리에 남는다. 아래쪽은 턱을 따라간다
        half = np.abs(ring[:, 0]).max() / K
        side = np.maximum(np.abs(a) - half, 0)
        line = np.interp(a, *self.row(self.upper, (EYE_Y - ring[:, 1]) / K))
        above = d < line
        move = np.zeros_like(q)
        gap = np.where(above, (line - d) / 30, (d - line) / 34)
        near = np.exp(-gap ** 2 - (side / 42) ** 2)
        for k in (0, 1):
            by = [np.interp(a, *self.row(part, (want - ring[:, :2])[:, k])) for part in (self.upper, ~self.upper)]
            move[:, k] = np.where(above, *by) * near
        drop = step(0, 26, d - line) * step(170, 60, np.abs(a)) * ~above
        move[:, 1] -= jaw * K * drop * (1 - near)
        move[self.ring, :2] = want - ring[:, :2]
        k = step(.0, .03, q[:, 2]) * ~self.ear
        move *= k[:, None]
        move[:, 2] = np.clip(self.z(q[:, :2] + move[:, :2]) - self.z(q[:, :2]), -.010, .006) * k * np.exp(-gap ** 2 * .3) + out * K * np.exp(-(a / 45) ** 2 - ((d - 214) / 30) ** 2)
        return move, want

    def row(self, part, v):
        """입술 고리의 한쪽을 왼쪽에서 오른쪽으로 늘어놓는다."""
        pick = part | self.corner
        order = np.argsort(self.p[self.ring[pick], 0])
        return self.p[self.ring[pick], 0][order] / K, v[pick][order]

    def above(self, part):
        """고리의 이 반쪽이 윗입술인가: 붙어 있는 면의 가운데가 더 위에 있으면 윗입술이다."""
        first, to = weld(self.p)
        mine = set(to[self.ring[part]].tolist())
        f = to[self.f]
        hit = np.array([sum(v in mine for v in t) >= 2 for t in f])
        return self.p[first[f[hit]]].mean((0, 1))[1] > self.p[self.ring][:, 1].mean()

    # ───────── 얼굴에 얹는 것 ─────────
    def lid(self, side, s, upper=True, morph=None):
        """눈꺼풀 선 위의 점. s 는 안쪽 구석 0 에서 바깥 구석 1 까지."""
        ring, up, t = self.lids[side]
        ends = (t < .001) | (t > .999)
        pick = (up if upper else ~up) | ends
        order = np.argsort(t[pick])
        v = (self.p if morph is None else self.m[morph])[ring[pick]][order]
        x = t[pick][order]
        return np.stack([np.interp(s, x, v[:, k]) for k in range(3)], 1)

    def ribbon(self, side, s, low, high, upper=True, lift=.0012):
        """눈꺼풀을 따라가는 띠: low, high 는 선에서 바깥으로 떨어진 거리(픽셀)."""
        sign = 1 if side == "L" else -1
        line = self.lid(side, np.clip(s, 0, 1), upper)
        for _ in range(3):
            line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
        over = np.maximum(s - 1, 0)[:, None]                                    # 바깥 구석을 넘어 뻗는 꼬리
        line = line + over * np.array([150 * K * sign, 42 * K, -190 * K])
        d = np.gradient(line[:, :2], axis=0)
        n = np.stack([-d[:, 1], d[:, 0]], 1) * (sign if upper else -sign)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        n = np.where((n[:, 1:] > 0) == upper, n, -n)
        rows = []
        for k in np.linspace(0, 1, 4):
            w = (low + (high - low) * k) * K
            q = line.copy()
            q[:, :2] += n * w[:, None]
            q[:, 2] = np.where(s <= 1, self.z(q[:, :2]) * .5 + line[:, 2] * .5, np.maximum(line[:, 2], self.z(np.clip(q[:, :2], [-.0745, 0], [.0745, 9])) + .001)) + lift * (1 + k)
            rows.append(q)
        p = np.stack(rows)
        uv = np.stack(np.meshgrid(np.clip(s / 1.25, 0, 1), np.linspace(0, 1, 4)), -1)
        m = {}
        for name in self.m:
            if name.startswith(("shut", "smile", "wide", "eye")):
                d3 = self.lid(side, np.clip(s, 0, 1), upper, name)
                fade = np.where(s > 1, np.maximum(1 - (s - 1) * 1.5, 0), 1)[:, None]
                m[name] = np.tile((d3 * fade)[None], (4, 1, 1)).reshape(-1, 3)
        return dict(p=p.reshape(-1, 3), f=grid(p), uv=uv.reshape(-1, 2), m=m)

    def brow(self, sign):
        line = np.array(spline(BROW, 24))
        w = np.interp(np.linspace(0, 1, 24), np.linspace(0, 1, len(BROW_W)), BROW_W)
        d = np.gradient(line, axis=0)
        n = np.stack([d[:, 1], -d[:, 0]], 1) / np.linalg.norm(d, axis=1, keepdims=True)
        rows = []
        for k in np.linspace(-1, 1, 5):
            q = line + n * (w * k)[:, None]
            xy = at(q[:, 0] * sign, q[:, 1])
            rows.append(np.concatenate([xy, (self.z(xy) + .0014)[:, None]], 1))
        p = np.stack(rows)
        s = np.linspace(0, 1, 24)
        m = {}
        for name, move in dict(up=lambda s: 24 + 0 * s, down=lambda s: -14 + 0 * s, sad=lambda s: 20 * (1 - s) - 8 * s, angry=lambda s: -18 * (1 - s) + 8 * s).items():
            q = np.zeros((5, 24, 3))
            q[..., 1] = move(s) * K
            xy = p[..., :2] + q[..., :2]
            q[..., 2] = (self.z(xy.reshape(-1, 2)) - self.z(p[..., :2].reshape(-1, 2))).reshape(5, 24)
            m["brow_" + name] = q.reshape(-1, 3)
        return dict(p=p.reshape(-1, 3), f=grid(p), uv=np.stack(np.meshgrid(s, np.linspace(0, 1, 5)), -1).reshape(-1, 2), m=m)

    def patch(self, a, b, ra, rb, back, sign, rings=8, turns=36):
        """눈 뒤에 놓는 둥근 판: 흰자와 눈동자."""
        r, v = np.meshgrid(np.linspace(0, 1, rings), np.linspace(0, 2 * np.pi, turns, endpoint=False), indexing="ij")
        x, y = r * np.cos(v), r * np.sin(v)
        xy = at((a + ra * x) * sign, b - rb * y)
        c = self.z(at(a * sign, b)[None])[0]
        z = c + (self.z(xy.reshape(-1, 2)).reshape(xy.shape[:2]) - c) * .85 - back
        p = np.concatenate([xy, z[..., None]], -1)
        return dict(p=p.reshape(-1, 3), f=grid(p, True)[:, ::sign], uv=np.stack([.5 + x / 2 * sign, .5 - y / 2], -1).reshape(-1, 2), m={})

    def cavity(self):
        """입안: 입술의 고리에서 안으로 오목하게. 이는 윗니와 아랫니 두 줄."""
        n = len(self.ring)
        c = self.hole.mean(0)
        rows, moves = [], {k: [] for k in self.m if k.startswith("입 ")}
        for d, k in ((0, 1.0), (.004, 1.02), (.014, .9), (.022, .55), (.025, .02)):
            q = c + (self.hole - c) * [k, k, 1]
            q[:, 2] -= d
            if d > .01:
                q[:, 1] = np.where(self.upper, c[1] + .010 * k, c[1] - .012 * k)
                q[:, 0] = c[0] + self.t * .024 * k
            rows.append(q)
            for name in moves:
                moves[name].append(self.m[name][self.ring] * (1 if d < .01 else .75 if d < .02 else 0))
        p = np.stack(rows)
        f = grid(p, True)
        deep = np.repeat(np.linspace(0, 1, 5), n)
        bowl = dict(p=p.reshape(-1, 3), f=np.concatenate([f, f[:, ::-1]]), uv=np.stack([np.tile(np.linspace(0, 1, n), 5), deep], 1), m={k: np.concatenate(v) for k, v in moves.items()})
        teeth = []
        for top, bottom, move in ((198, 241, 0), (243, 268, 1)):
            s = np.linspace(-1, 1, 25)
            rows = []
            for b in np.linspace(top, bottom, 4):
                x = np.sin(s * 1.25) * 78
                z = self.z(at([0], [205]))[0] - .0075 - .020 * (1 - np.cos(s * 1.25)) - move * .002
                rows.append(np.concatenate([at(x, np.full(25, b)), z[:, None]], 1))
            p = np.stack(rows)
            m = {k: np.tile([0, -self.jaw(k) * K, 0], (100, 1)) for k in moves} if move else {}
            teeth.append(dict(p=p.reshape(-1, 3), f=grid(p), uv=np.stack(np.meshgrid(np.linspace(0, 1, 25), np.linspace(0, 1, 4)), -1).reshape(-1, 2) * [1, .5] + [0, .5 * move], m=m))
        return bowl, teeth

    @staticmethod
    def jaw(name):
        shape = MOUTHS[name[2:]]
        return shape[4] if len(shape) > 4 else 0

    def parts(self):
        """그릴 조각들. 이름, 그림, 재질, 면과 모프."""
        f, v = split(self.f, dict(p=self.p, **{"m " + k: m for k, m in self.m.items()}), dict(uv=self.uv))
        out = dict(face=dict(p=v["p"], f=f, uv=v["uv"], m={k: v["m " + k] for k in self.m}, art="face", kind=0))
        s = np.linspace(0, 1.22, 42)
        thick = np.interp(s, [0, .08, .3, .6, .9, 1.0, 1.22], [2, 8, 14, 17, 18, 15, .3])
        t = np.linspace(.12, 1, 28)
        for side, sign, bone in (("L", 1, "leftEye"), ("R", -1, "rightEye")):
            out["lash" + side] = dict(self.ribbon(side, s, np.full(42, -2.0) * (s < 1), thick), art="lash", kind=5, clear=True)
            out["under" + side] = dict(self.ribbon(side, t, np.full(28, -1.0), np.interp(t, [0, .5, 1], [2, 4, 5]), False), art="under", kind=5, clear=True)
            out["brow" + side] = dict(self.brow(sign), art="brow", kind=5, clear=True)
            out["white" + side] = dict(self.patch(141, 17, 80, 27, .0056, sign), art="white", kind=3)
            out["iris" + side] = dict(self.patch(*IRIS, IRIS_R, IRIS_R * 1.06, .0036, sign), art="iris", kind=4, bone=bone)
        bowl, teeth = self.cavity()
        out["inside"] = dict(bowl, art="inside", kind=6)
        for k, tooth in enumerate(teeth):
            out["teeth%d" % k] = dict(tooth, art="teeth", kind=3)
        for part in out.values():
            part.setdefault("bone", "head")
        return out
