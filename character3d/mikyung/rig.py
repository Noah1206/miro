"""움직임. Live2D 처럼 매개변수 몇 개로 표정과 자세를 적고, 스프링으로 부드럽게 따라가게 한다.

한 장면의 순서: 손(touch.py) → 매개변수의 목표 → 스프링 → 머리·몸의 자세 → 머리카락 물리 → 모든 점의 화면 자리 → 브라우저.
"""
from __future__ import annotations

import math

import numpy as np

from . import art
from .model import C, CX, CY, FAR, S, TAIL_FROM

# ───────────── 조정판에 나오는 값: 이름, 표시, 최소, 최대, 처음 값 ─────────────
KNOBS = [
    ("자세", [("tilt", "고개 기울기", -16, 16, 0), ("yaw", "고개 좌우", -28, 28, 0), ("pitch", "고개 상하", -14, 14, 0), ("follow", "시선 따라오기", 0, 1, .7), ("hand", "손 내리기", 0, 1, 0)]),
    ("얼굴", [("open", "눈 뜨기", 0, 1.8, 1), ("blink", "깜빡임 간격(초)", 1, 10, 3.6), ("brow", "눈썹", -1, 1, 0), ("blush", "홍조", 0, 1.5, 1)]),
    ("숨", [("breath", "깊이", 0, 2, 1), ("pace", "빠르기(회/분)", 6, 30, 13)]),
    ("머리카락", [("stiff", "뻣뻣함", .3, 2, 1), ("damp", "잦아듦", .05, 1, .3), ("weight", "무게", 0, 2, 1), ("wind", "바람", 0, 2, .3)]),
    ("만지기", [("soft", "살의 탄력", .3, 2, 1), ("feel", "반응 크기", 0, 2, 1)]),
    ("그림", [("tone", "입체 그늘", 0, 2, 1), ("room", "방의 밝기", .3, 1.3, 1)]),
]

# ───────────── 매개변수: 이름 → 스프링의 빠르기(라디안/초)와 감쇠 ─────────────
PARAMS = {
    "yaw": (7, .85), "pitch": (7, .85), "roll": (6, .75), "lean": (4, .9), "eyeX": (22, 1), "eyeY": (22, 1),
    "openL": (20, 1), "openR": (20, 1), "browL": (12, .85), "browR": (12, .85), "tiltL": (12, .9), "tiltR": (12, .9), "pupil": (6, 1),
    "blush": (2.4, 1), "hand": (6.5, .82), "ear": (16, .4),
}
REST = dict(openL=1.0, openR=1.0, pupil=1.0, blush=1.0)

# 표정: 원본 얼굴에서 얼마나 달라지는가. mouth 는 입 모양의 이름이다.
MOODS = {
    "쉿": dict(mouth="웃음"),
    "다정": dict(mouth="미소", hand=1, openL=.15, openR=.15, browL=3, browR=3, tiltL=2, tiltR=-2, roll=-3),
    "활짝": dict(mouth="활짝", hand=1, openL=-.45, openR=-.45, browL=9, browR=9, pitch=-3),
    "담담": dict(mouth="다묾", hand=1, openL=.35, openR=.35, blush=-.7, roll=5),
    "놀람": dict(mouth="오", hand=1, openL=.8, openR=.8, browL=17, browR=17, pupil=-.12, pitch=-4, blush=-.3),
    "걱정": dict(mouth="삐죽", hand=1, openL=.1, openR=.1, browL=4, browR=4, tiltL=-9, tiltR=9, blush=-.5, pitch=4, eyeY=4),
    "토라짐": dict(mouth="삐죽", hand=1, browL=-7, browR=-7, tiltL=8, tiltR=-8, openL=-.12, openR=-.12, yaw=13, eyeX=-13, blush=.2),
    "졸림": dict(mouth="다묾", hand=1, openL=-.6, openR=-.55, browL=5, browR=5, pitch=7, roll=-5, blush=-.3),
}

UNIFORMS = [("uEye", 4, 2), ("uLid", 4, 48), ("uGaze", 4, 1), ("uBrow", 4, 2), ("uMouth", 4, 1), ("uTone", 2, 1), ("uRoom", 4, 1), ("uSeen", 3, 1)]
PIVOT = np.array([565 - CX, CY - 800, -40.0])           # 목
WAIST = np.array([0.0, -900.0, -40.0])
ELBOW = np.array([1330 - CX, CY - 1480, 150.0])
LIPS = np.array([648 - CX, CY - 690, 170.0])
LIGHT = np.array([-.38, .52, .76])
PLACE = np.dtype([("at", "<f4", 4), ("n", "i1", 4)])          # 점 하나: 화면 자리 x, y, 거리, 밝기 + 보는 쪽에서 본 면의 방향


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turn(axis: str, a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


def about(r, pivot, move=(0, 0, 0)) -> np.ndarray:
    m = np.eye(4)
    m[:3, :3] = r
    m[:3, 3] = np.asarray(pivot) - r @ np.asarray(pivot) + np.asarray(move)
    return m


def put(m, p):
    return p @ m[:3, :3].T + m[:3, 3]


class Spring:
    """목표를 따라가는 값들의 묶음."""
    def __init__(self):
        self.i = {k: n for n, k in enumerate(PARAMS)}
        self.w, self.z = np.array(list(PARAMS.values()), float).T
        self.x = np.array([REST.get(k, 0.0) for k in PARAMS])
        self.v = np.zeros(len(PARAMS))

    def step(self, goal, dt):
        for _ in range(2):
            h = dt / 2
            self.v += h * (self.w ** 2 * (goal - self.x) - 2 * self.z * self.w * self.v)
            self.x += h * self.v

    def __getitem__(self, k):
        return float(self.x[self.i[k]])

    def kick(self, k, v):
        self.v[self.i[k]] += v


class Camera:
    """인물 둘레를 도는 카메라. yaw 0 이 원본 그림의 자리다."""
    TALL = 1290.0                   # 처음 화면에 담기는 높이(원본 픽셀)
    AXIS = np.array([-10.0, 40.0, -130.0])          # 도는 축

    def __init__(self):
        self.yaw = self.pitch = 0.0
        self.near = 1.0
        self.goal = [0.0, 0.0, 1.0]
        self.size = (1200, 900)

    def place(self, dt):
        k = 1 - math.exp(-13 * dt)
        self.yaw += (self.goal[0] - self.yaw) * k
        self.pitch += (self.goal[1] - self.pitch) * k
        self.near += (self.goal[2] - self.near) * k
        aspect = self.size[0] / max(1, self.size[1])
        tall = self.TALL * self.near * max(1.0, .66 / aspect)        # 세로로 긴 화면에서는 얼굴이 잘리지 않을 만큼 물러난다
        self.half = np.array([tall * aspect / 2, tall / 2])
        k = float(smooth(.35, 1.0, self.near))
        self.at = np.array([5.0, max(5 * k + 75 * (1 - k), -650 + self.half[1])])       # 아래 끝은 어깨 밑에서 멈춘다
        self.r = turn("x", self.pitch) @ turn("y", -self.yaw)                          # 세상 → 카메라

    def view(self, p):
        return (p - self.AXIS) @ self.r.T + self.AXIS

    def show(self, p):
        """점의 화면 자리 (x·w, y·w, w)."""
        p = self.view(p)
        w = (FAR - p[:, 2]) / FAR
        return np.stack([(p[:, 0] - self.at[0] * w) / self.half[0], (p[:, 1] - self.at[1] * w) / self.half[1], w], 1)

    def back(self, x, y, w):
        """화면의 자리와 거리 w 에서 세상의 점을."""
        p = np.array([(x * self.half[0] + self.at[0]) * w, (y * self.half[1] + self.at[1]) * w, FAR - w * FAR])
        return (p - self.AXIS) @ self.r + self.AXIS


class Mikyung:
    """한 사람의 상태. 접속마다 하나씩 생긴다."""

    def __init__(self, model: dict, seed=None):
        self.model, self.parts = model, model["parts"]
        self.rng = np.random.default_rng(seed)
        self.knob = {k: float(v) for _, items in KNOBS for k, _, _, _, v in items}
        self.mood = "쉿"
        self.camera = Camera()
        self.p = Spring()
        self.clock = self.phase = self.breath = self.shut = 0.0
        self.blinks, self.lidded = 1.6, -1.0
        self.gaze, self.interest = np.zeros(2), 0.0          # 손이 있는 화면 자리와 손에 두는 관심
        self.glance, self.glancing = np.zeros(2), 2.0
        self.extra: dict = {}                                 # 만지기 반응이 더하는 값
        self.mouth = [0.0, 0.0, 1.0]                          # 앞 모양, 뒤 모양, 섞는 정도
        self.lips = None                                      # 반응이 잠깐 정하는 입 모양
        # 머리카락
        self.rest = model["chains"]
        self.stiff = model["stiff"][:, None, None]
        self.hair, self.hairv = self.rest.copy(), np.zeros_like(self.rest)
        self.offset = np.zeros_like(self.rest)
        self.sway = self.rng.uniform(0, 6.28, len(self.rest))
        self.pulls, self.brush = [], None
        # 살
        self.poke, self.pull, self.pullv, self.pulled = np.zeros(3), np.zeros(3), np.zeros(3), np.zeros(3)
        self.head = self.body = self.arm = np.eye(4)
        self.headwas = np.eye(4)
        self.lidmap = self.eyelines()
        for part in self.parts.values():
            x, y = part["px"].T
            if part["group"] == "tail":                       # 묶은 머리는 아래로 갈수록 몸에 얹힌다
                part["share"] = smooth(1000, 690, y)[:, None]
            elif part["group"] == "body":                     # 목 둘레는 고개를 따라가고, 어깨는 숨과 함께 오르내린다
                part["share"] = (.8 * np.exp(-((x - 575) / 190) ** 2) * smooth(960, 720, y) + .2 * smooth(740, 680, y))[:, None]
                part["chest"] = smooth(1500, 800, y)[:, None]
            lit = smooth(-.6, .1, part["n"][:, 2])            # 원본에 이미 칠해진 빛은 빼고, 뒤쪽은 고르게
            part["base"] = part["n"] @ LIGHT * lit + .12 * (1 - lit)
        self.out = np.zeros(model["count"], PLACE)
        self.camera.place(1.0)
        self.deform()

    # ───── 얼굴과 자세 ─────
    def targets(self, dt):
        k, t, r = self.knob, self.clock, self.rng
        g = {name: REST.get(name, 0.0) for name in PARAMS}
        for source in (MOODS[self.mood], self.extra):
            for name, v in source.items():
                if name in g:
                    g[name] += v
        # 손이 있는 쪽을 본다. 눈이 먼저, 고개가 나중에 따라간다.
        self.interest = max(0.0, self.interest - dt / 5)
        self.glancing -= dt
        if self.glancing < 0:
            self.glancing = r.uniform(1.8, 5.5)
            self.glance = r.normal(0, 1, 2) * [.14, .06] if r.random() < .5 else np.zeros(2)
        a = float(smooth(0, .4, self.interest)) * k["follow"]
        # 앞에서 볼 때만 손과 보는 사람을 바라본다. 뒤로 돌아가면 앞을 본다.
        round_ = math.remainder(self.camera.yaw, 2 * math.pi)
        ahead = float(smooth(1.5, .7, abs(round_)))
        look = self.gaze * a * ahead + self.glance * (1 - a)
        shy = .3 if self.mood == "토라짐" else 1.0
        g["eyeX"] += float(np.clip(look[0] * 17, -14, 14)) * shy
        g["eyeY"] += float(np.clip(-look[1] * 7, -5, 5)) * shy
        g["yaw"] += look[0] * 13 * shy + math.degrees(round_) * .22 * ahead * k["follow"] + k["yaw"] + .9 * math.sin(t * .43) + .5 * math.sin(t * .97)
        g["pitch"] += -look[1] * 7 * shy + k["pitch"] + .6 * math.sin(t * .61)
        g["roll"] += k["tilt"] - look[0] * 2.4 + .8 * math.sin(t * .37)
        g["lean"] += .6 * math.sin(t * .29) + look[0] * .8
        g["blush"] = float(np.clip(g["blush"] - 1 + k["blush"], 0, 1.6))
        g["hand"] = float(np.clip(g["hand"] + k["hand"], 0, 1))
        for side in "LR":
            g["brow" + side] += 14 * k["brow"]
            g["open" + side] = max(0.0, g["open" + side] * k["open"])
        # 깜빡임: 빨리 감고, 잠깐 머물고, 조금 천천히 뜬다. 가끔 두 번 잇는다.
        self.blinks -= dt
        if self.lidded < 0 and self.blinks < 0:
            self.lidded = 0.0
        self.shut = 0.0
        if self.lidded >= 0:
            self.lidded += dt
            b = self.lidded
            self.shut = float(smooth(0, .07, b) * (1 - smooth(.12, .29, b)))
            if b > .29:
                self.lidded = -1.0
                self.blinks = .12 if r.random() < .12 else k["blink"] * r.uniform(.55, 1.45)
        # 입 모양이 바뀌면 짧게 섞는다.
        want = float(art.MOUTHS.index(self.lips or MOODS[self.mood]["mouth"]))
        if self.mouth[2] >= 1 and want != self.mouth[1]:
            self.mouth = [self.mouth[1], want, 0.0]
        self.mouth[2] = min(1.0, self.mouth[2] + dt / .13)
        return np.array([g[name] for name in PARAMS])

    def blink(self):
        if self.lidded < 0:
            self.lidded = 0.0

    def pose(self):
        p, d = self.p, math.radians
        yaw = float(np.clip(p["yaw"], -32, 32))
        pitch = float(np.clip(p["pitch"], -16, 16))
        self.body = about(turn("z", d(-p["lean"])) @ turn("y", d(yaw * .28)), WAIST)
        # 고개는 원본에서 기운 축을 따라 돈다: 끄덕임과 도리질이 얼굴 방향과 맞는다.
        frame = turn("z", -art.ROLL)
        local = frame @ turn("y", d(yaw * .72)) @ turn("x", d(pitch - self.breath * .5)) @ frame.T @ turn("z", d(-p["roll"]))
        move = (yaw * .5, self.breath * 5 - max(0.0, pitch) * .6, 0)
        self.head = self.body @ about(local, PIVOT, move)
        h = p["hand"]
        # 손가락은 입술에 닿아 있는 동안 고개를 따라간다.
        with_head = put(self.head, LIPS[None])[0] - LIPS
        rest = put(self.body, LIPS[None])[0] - LIPS
        swing = turn("z", d(-7 * h)) @ turn("x", d(6 * h))
        self.arm = about(swing, ELBOW, (with_head * (1 - h) + rest * h) + np.array([70, -265, -40]) * h + np.array([0, -30, 60]) * math.sin(math.pi * min(1.0, max(0.0, h))))

    # ───── 물리 ─────
    def anchor(self, q):
        """마디의 제자리. 묶은 머리는 위는 머리에, 아래는 몸에 붙는다."""
        up = put(self.head, q)
        t = np.array([0, .35, .8, 1.0])[None, :, None]
        down = put(self.body, q[TAIL_FROM:])
        up[TAIL_FROM:] = up[TAIL_FROM:] * (1 - t) + down * t
        return up

    def swing_hair(self, dt):
        k, t = self.knob, self.clock
        r = self.head[:3, :3]
        goal = self.anchor(self.rest)
        step = self.head @ np.linalg.inv(self.headwas)
        self.hair += (put(step, self.hair) - self.hair) * .5       # 머리와 함께 도는 몫
        self.headwas = self.head.copy()
        weights = np.array([0, .4, .8, 1.2])[None, :, None]
        down = np.array([0, -1.0, 0])
        lean = (down - r @ down) * 2600 * k["weight"]
        gust = .6 + .4 * math.sin(t * .7) + .35 * math.sin(t * 1.9 + 1)
        wind = np.stack([np.sin(t * 2.1 + self.sway) * .7 + .8, np.sin(t * 2.9 + self.sway * 2) * .2, np.sin(t * 1.7 + self.sway) * .4], 1)[:, None] * 1500 * k["wind"] * gust
        w = 13.0 * k["stiff"] * self.stiff * np.array([1.4, 1.15, .95, .8])[None, :, None]
        for share, move in self.pulls:
            goal = goal + share[..., None] * move
        n = max(1, min(6, math.ceil(dt / .008)))
        h = dt / n
        for _ in range(n):
            self.hairv += h * (-w * w * (self.hair - goal) - 2 * k["damp"] * w * self.hairv + (lean + wind) * weights)
            self.hair += h * self.hairv
        if self.brush is not None:
            at, speed = self.brush
            near = np.exp(-(np.linalg.norm(self.hair - at, axis=-1) / 130) ** 2)[..., None]
            self.hairv += near * speed * min(1.0, dt * 26) * .8
        off = self.hair - self.anchor(self.rest)
        size = np.linalg.norm(off, axis=-1, keepdims=True)
        most = np.array([1.0, 45, 80, 125])[None, :, None] * (1.5 if self.pulls else 1.0)
        off = off * np.where(size > 1e-6, most * np.tanh(size / most) / np.maximum(size, 1e-6), 1.0)
        off[..., 2] = np.maximum(off[..., 2], -18)               # 얼굴 뒤로는 들어가지 않는다
        self.offset = off
        self.hair = self.anchor(self.rest) + off

    def swing_flesh(self, dt):
        w = 30 / math.sqrt(self.knob["soft"])
        for _ in range(3):
            self.pullv += dt / 3 * (w * w * (self.pulled - self.pull) - 2 * .3 * w * self.pullv)
            self.pull += dt / 3 * self.pullv

    # ───── 한 장면 ─────
    def step(self, dt):
        dt = min(max(dt, 1e-4), .05)
        self.clock += dt
        goal = self.targets(dt)
        self.phase = (self.phase + dt * self.knob["pace"] / 60) % 1.0          # 들이쉬기 40%, 내쉬기 60%
        self.breath = self.knob["breath"] * float(smooth(0, .4, self.phase) * (1 - smooth(.42, .98, self.phase)))
        self.p.step(goal, dt)
        self.camera.place(dt)
        self.pose()
        self.swing_hair(dt)
        self.swing_flesh(dt)
        self.deform()

    def deform(self):
        """모든 점의 지금 자리와 화면 자리."""
        off = self.offset.reshape(-1, 3)
        pulled = np.abs(self.pull).max() > .01
        light = turn("y", self.camera.yaw - .5 * math.sin(self.camera.yaw)) @ LIGHT          # 빛은 보는 사람을 반쯤 따라온다
        bases = dict(head=self.head, tail=self.body, body=self.body, arm=self.arm)
        for name, part in self.parts.items():
            p, m = part["p"], bases[part["group"]]
            if name == "face" and pulled:
                p = p + np.exp(-(((p[:, :2] - self.poke[:2]) / 92) ** 2).sum(1))[:, None] * self.pull
            if name.startswith("ear"):
                p = p + np.array([-26, 5, -10]) * self.p["ear"] * smooth(350, 285, part["px"][:, 0])[:, None]
            q = put(m, p)
            if "share" in part:
                q = q * (1 - part["share"]) + put(self.head, p) * part["share"]
            if "weights" in part:
                q = q + part["weights"] @ off
            if "chest" in part:
                q[:, 1:2] += self.breath * 6 * part["chest"]
            n = part["n"] @ m[:3, :3].T
            some = self.out[part["start"]:part["stop"]]
            some["at"][:, :3] = self.camera.show(q)
            some["at"][:, 3] = 1 + .34 * (n @ light - part["base"])
            some["n"][:, :3] = np.clip(n @ self.camera.r.T * 127, -127, 127)

    # ───── 눈 ─────
    @staticmethod
    def eyelines():
        """눈마다 (안쪽 구석, 방향 × 길이, 24칸의 윗선, 아랫선). 위가 +."""
        out = []
        for e in ("L", "R"):
            e = art.EYES[e]
            a, b = (np.array(v, float) for v in e["ends"])
            axis = (b - a) / np.linalg.norm(b - a)
            up = np.array([axis[1], -axis[0]])
            up = up if up[1] < 0 else -up
            lines = []
            for key in ("up", "low"):
                q = art.curve(e[key], 8, closed=False) - a
                u = q @ axis / np.linalg.norm(b - a)
                i = np.argsort(u)
                lines.append(np.interp(np.linspace(0, 1, 24), u[i], (q @ up)[i]))
            out.append((a, b - a, np.maximum(lines[0], lines[1]), lines[1]))
        return out

    def lids(self):
        u = np.linspace(0, 1, 24)
        bump = np.sin(np.pi * u) ** .7
        rows, eyes = [], []
        for (a, along, up, low), side in zip(self.lidmap, "LR"):
            o = max(0.0, self.p["open" + side]) * (1 - self.shut)
            now = low + (up - low) * min(1.0, o) + bump * 24 * max(0.0, o - 1)
            eyes.append([*a, *along])
            rows.append(np.stack([up, low, now, low], 1))
        return np.concatenate(rows), eyes

    def uniforms(self):
        p = self.p
        lids, eyes = self.lids()
        brow = lambda x, y, side: [x, y, p["brow" + side] - 5 * self.shut, p["tilt" + side]]
        moved = math.hypot(p["eyeX"], p["eyeY"]) * .5 + abs(p["openL"] * (1 - self.shut) - 1) * 14 + abs(p["pupil"] - 1) * 20
        x, y = p["eyeX"], p["eyeY"]
        values = dict(uEye=eyes, uLid=lids, uGaze=[x * C - y * S, x * S + y * C, max(.6, p["pupil"]), float(smooth(.4, 2.2, moved))],
                      uBrow=[brow(520, 346, "L"), brow(795, 424, "R")], uMouth=[*self.mouth[:2], float(smooth(0, 1, self.mouth[2])), p["blush"]], uTone=[self.knob["tone"], self.knob["room"]], uRoom=self.wall(), uSeen=[float(smooth(.34, .14, abs(math.remainder(self.camera.yaw - math.radians(p["yaw"]), 2 * math.pi)))), float(smooth(.22, .85, abs(math.remainder(self.camera.yaw, 2 * math.pi)))), self.camera.half[1]])
        return np.concatenate([np.asarray(values[name], np.float32).ravel() for name, _, _ in UNIFORMS])

    def wall(self):
        """방 그림에서 화면에 보일 곳: 왼쪽 위와 크기. 한 바퀴 돌면 제자리로 온다."""
        cam = self.camera
        w, h = cam.half * 2
        x, y = CX + cam.at[0] - w / 2, CY - cam.at[1] - h / 2
        return [(x + art.W) / (3 * art.W) + cam.yaw / math.pi, (y + art.TOP) / 1500 - cam.pitch * .25, w / (3 * art.W), h / 1500]

    def frame(self) -> bytes:
        """브라우저로 보낼 숫자 한 묶음: 공통 값, 그다음 모든 점의 화면 자리."""
        return self.uniforms().tobytes() + self.out.tobytes()
