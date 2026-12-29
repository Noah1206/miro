"""움직임. 고개·숨·눈짓·표정·팔을 목표로 스프링이 따라가고, 뼈대의 행렬과 표정 값만 브라우저로 보낸다."""
from __future__ import annotations

import math

import numpy as np

from .mesh import step, unit
from .strands import Hair
from .wear import Cloth

KNOBS = [
    ("머리카락", [("many", "가닥 수", .1, 1, 1), ("thick", "굵기", .3, 3, 1), ("clump", "뭉침", 0, 1, .55), ("curl", "곱슬", 0, 2, 0), ("volume", "볼륨", .4, 3, 1), ("fray", "잔머리", 0, 3, 1), ("long", "길이", .3, 1.2, 1),
                ("stiff", "뻣뻣함", 0, 3, 1), ("wind", "바람", 0, 3, .25), ("keep", "빗은 모양 유지", 0, 1, 0), ("shine", "윤기", 0, 3, 1), ("dye", "머리색 밝기", .4, 5, 1)]),
    ("옷", [("fold", "주름 깊이", 0, 2.5, 1), ("loose", "넉넉함", .85, 1.25, 1), ("starch", "빳빳함", .05, 4, 1)]),
    ("고개", [("yaw", "좌우", -40, 40, 0), ("pitch", "위아래", -20, 25, 0), ("roll", "기울기", -25, 25, 0), ("follow", "손을 바라보기", 0, 1.5, 1)]),
    ("얼굴", [("open", "눈 뜨기", 0, 1, 1), ("blink", "깜빡임 간격(초)", 1, 10, 3.6), ("brow", "눈썹", -1, 1, 0)]),
    ("숨", [("breath", "깊이", 0, 2.5, 1), ("pace", "빠르기(회/분)", 6, 30, 13), ("sway", "몸의 흔들림", 0, 2, 1)]),
    ("보기", [("sun", "빛의 방향", -90, 90, -32), ("bright", "빛의 세기", .3, 2, 1), ("glow", "둘레 빛", .3, 2, 1), ("rim", "뒤쪽 등불", 0, 2, 1)]),
]
MOODS = {"다정": {"입 미소": 1}, "원본처럼": {"입 씩": 1}, "담담": {}, "활짝": {"입 활짝": 1, "smileL": .9, "smileR": .9, "brow_up": .4}, "놀람": {"입 오": 1, "wide": .9, "brow_up": 1}, "걱정": {"입 삐죽": .6, "brow_sad": 1}, "토라짐": {"입 삐죽": 1, "brow_angry": 1}}


def turn(axis: str, a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


def look(eye, at, up=(0, 1, 0)):
    z = unit(np.asarray(eye, float) - at)
    x = unit(np.cross(up, z))
    r = np.stack([x, np.cross(z, x), z])
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = r, -r @ eye
    return m


def between(a, b):
    """방향 a 를 b 로 돌리는 가장 짧은 회전."""
    v, c = np.cross(a, b), float(a @ b)
    x = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + x + x @ x / max(1 + c, 1e-6)


class Camera:
    def __init__(self):
        self.goal = dict(yaw=0.12, pitch=.03, far=1.46, high=1.275)
        self.now = dict(self.goal)
        self.size = (1200, 900)
        self.step(0)

    def zoom(self, k):
        """가까이 가면 얼굴 높이로, 멀어지면 온몸이 들어오는 높이로 함께 옮긴다."""
        level = lambda far: np.interp(far, [.6, 1.46, 3.4], [1.49, 1.275, .86])
        g = self.goal
        far = min(5.0, max(.42, g["far"] * k))
        g["high"] = min(1.7, max(.1, g["high"] + level(far) - level(g["far"])))
        g["far"] = far

    def step(self, dt):
        k = 1 - math.exp(-10 * dt)
        for n in self.now:
            self.now[n] += (self.goal[n] - self.now[n]) * k
        c = self.now
        at = np.array([0, c["high"], 0.0])
        self.eye = at + c["far"] * np.array([math.sin(c["yaw"]) * math.cos(c["pitch"]), math.sin(c["pitch"]), math.cos(c["yaw"]) * math.cos(c["pitch"])])
        f, near, far = 1 / math.tan(math.radians(30) / 2), .05, 20.0
        a = self.size[0] / max(1, self.size[1])
        if a < .7:
            f *= a / .7
        self.f, self.a = f, a
        self.lens = np.array([[f / a, 0, 0, 0], [0, f, 0, 0], [0, 0, (far + near) / (near - far), 2 * far * near / (near - far)], [0, 0, -1, 0]])
        self.look = look(self.eye, at)
        self.view = self.lens @ self.look

    def ray(self, x, y):
        """화면의 한 점(-1~1)이 가리키는 방향."""
        return unit(np.array([x * self.a / self.f, y / self.f, -1.0]) @ self.look[:3, :3])


class Spring:
    def __init__(self, n, stiff=60.0, damp=.8):
        self.x, self.v, self.k, self.c = np.zeros(n), np.zeros(n), stiff, 2 * damp * math.sqrt(stiff)

    def step(self, goal, dt):
        for _ in range(max(1, math.ceil(dt / .012))):
            h = min(dt, 1.5) / max(1, math.ceil(dt / .012))
            self.v += ((goal - self.x) * self.k - self.v * self.c) * h
            self.x = self.x + self.v * h
        return self.x


def stand(k=1.0) -> dict:
    """편하게 선 자세. k 가 0 이면 팔을 벌린 처음 자세(옷을 입힐 때 쓴다)."""
    r, rad = {}, lambda a: math.radians(a) * k
    for side, s in (("left", 1), ("right", -1)):
        r[side + "Shoulder"] = turn("z", rad(-5 * s))
        r[side + "UpperArm"] = turn("z", rad(-70 * s))
        r[side + "LowerArm"] = turn("y", rad(-14 * s))
        r[side + "Hand"] = turn("x", rad(-10))
        for f, a in (("Index", 10), ("Middle", 15), ("Ring", 19), ("Little", 22)):
            for part, v in (("Proximal", .8), ("Intermediate", 1.3), ("Distal", .7)):
                r[side + f + part] = turn("z", rad(-a * v * s))
        r[side + "ThumbProximal"] = turn("y", rad(10 * s)) @ turn("z", rad(-14 * s))
    r["neck"] = turn("x", rad(2))
    return r


def skeleton(pose, rest, parents, names):
    """뼈마다 (처음 자세의 점을 지금 자리로 옮기는 3x4 행렬, 뼈의 자리)."""
    n = len(names)
    world = np.zeros((n, 4, 4))
    out = np.zeros((n + 1, 3, 4), np.float32)
    for k in range(n):
        up = parents[k]
        local = np.eye(4)
        local[:3, :3] = pose.get(names[k], np.eye(3))
        local[:3, 3] = rest[k] - (rest[up] if up >= 0 else 0)
        world[k] = local if up < 0 else world[up] @ local
        out[k, :, :3] = world[k][:3, :3]
        out[k, :, 3] = world[k][:3, 3] - world[k][:3, :3] @ rest[k]
    out[n, :, :3] = np.eye(3)
    return out, world


class Figure:
    def __init__(self, model, seed=None):
        self.m = model
        self.names, self.parents, self.rest = [str(n) for n in model["names"]], model["parents"], model["joints"]
        self.i = {n: k for k, n in enumerate(self.names)}
        self.knob = {k: float(v) for _, items in KNOBS for k, _, _, _, v in items}
        self.mood, self.hush = "다정", False
        self.camera = Camera()
        self.rng = np.random.default_rng(seed)
        self.clock = self.phase = 0.0
        self.face = np.zeros(48)
        self.extra: dict[str, float] = {}                    # 만졌을 때 잠깐 더해지는 표정
        self.touch = np.zeros(3)                             # 만졌을 때 고개가 따라가는 만큼(도)
        self.gaze, self.interest = np.zeros(2), 0.0
        self.glance, self.glancing = np.zeros(2), 1.0
        self.blinks, self.lid = 2.0, -1.0
        self.neck, self.eyes, self.flesh = Spring(3, 40, .75), Spring(2, 260, 1.0), Spring(3, 420, .32)
        self.poke = np.zeros(4)                              # 누른 자리(머리에 붙은 좌표)와 넓이
        self.push = np.zeros(3)
        self.arm = {"left": Spring(3, 70, .8), "right": Spring(3, 70, .8)}
        self.reach = {"left": np.zeros(3), "right": np.zeros(3)}     # 손을 잡아끈 만큼
        self.lift = Spring(1, 26, .95)                       # "쉿" 자세로 든 정도
        self.base = skeleton(stand(), self.rest, self.parents, self.names)
        self.hair = Hair(model["hair"])
        self.cloth = Cloth(model["wear"])
        self.matrix = self.base[0]
        self.uniforms = [("uView", "m", 16), ("uLightView", "m", 16), ("uEye", "3", 3), ("uSun", "3", 3), ("uTone", "4", 4), ("uFaces", "2", 24), ("uStrand", "4", 4), ("uFray", "4", 4), ("uDye", "3", 3), ("uShine", "1", 1), ("uRoom", "1", 1), ("uPoke", "4", 8), ("uFold", "1", 1)]

    def blink(self):
        if self.lid < 0:
            self.lid = 0.0

    def bend_arm(self, side, pose, world, up):
        """손목이 갈 자리를 정하면 팔꿈치가 저절로 접힌다(두 마디 역기구학)."""
        i, rest, sign = self.i, self.rest, 1 if side == "left" else -1
        lift = float(np.clip(self.lift.x[0], 0, 1)) if side == "left" else 0.0
        pull = self.arm[side].x
        if lift < .002 and np.abs(pull).max() < 1e-4:
            return
        a, b, c = (i[side + n] for n in ("UpperArm", "LowerArm", "Hand"))
        chest = world[i["upperChest"]] @ np.linalg.inv(self.base[1][i["upperChest"]])
        shoulder = world[i[side + "Shoulder"]][:3, :3] @ (rest[a] - rest[i[side + "Shoulder"]]) + world[i[side + "Shoulder"]][:3, 3]
        l1, l2 = np.linalg.norm(rest[b] - rest[a]), np.linalg.norm(rest[c] - rest[b])
        easy, turn0 = chest[:3, :3] @ self.base[1][c][:3, 3] + chest[:3, 3], chest[:3, :3] @ self.base[1][c][:3, :3]
        want, hand = easy, turn0
        if lift > 0:
            head = self.matrix[i["head"]]
            d = unit(np.array([-.30, .94, .10]))                                  # 검지가 향하는 쪽
            back = unit(np.array([.50, .06, .86]) - d * (np.array([.50, .06, .86]) @ d))
            up_hand = np.stack([d, back, np.cross(d, back)], 1)
            tip = self.rest[i["leftIndexDistal"]] + [.017, 0, 0] - rest[c]
            lips = head[:, :3] @ np.array([.004, 1.442, .0985]) + head[:, 3]
            high = lips - up_hand @ tip
            way = 4 * lift * (1 - lift) * np.array([.05, 0, .07])                 # 올라오는 길에 몸을 비켜 간다
            want = easy + (high - easy) * lift + way
            u, _, vt = np.linalg.svd(turn0 * (1 - lift) + up_hand * lift)
            hand = u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt
        want = want + pull
        d = want - shoulder
        far = np.clip(np.linalg.norm(d), abs(l1 - l2) + .02, l1 + l2 - .002)
        d = unit(d)
        pole = np.array([sign * (.30 + .42 * lift), -.55 * lift - .15, -.9 * (1 - lift) + .62 * lift])          # 팔꿈치가 향하는 쪽
        pole = unit(pole - d * (pole @ d))
        x = (l1 * l1 - l2 * l2 + far * far) / (2 * far)
        elbow = shoulder + d * x + pole * math.sqrt(max(l1 * l1 - x * x, 0))
        for k, start, end in ((a, shoulder, elbow), (b, elbow, shoulder + d * far)):
            before = self.base[1][k][:3, :3] if k == a else world[a][:3, :3] @ self.base[1][a][:3, :3].T @ self.base[1][b][:3, :3]
            along = before @ unit(rest[b if k == a else c] - rest[k])
            world[k] = np.eye(4)
            world[k][:3, :3] = between(along, unit(end - start)) @ before
            world[k][:3, 3] = start
        world[c] = np.eye(4)
        world[c][:3, :3], world[c][:3, 3] = hand, shoulder + d * far

    def bones(self):
        k, t = self.knob, self.clock
        r = stand()
        rad = math.radians
        yaw, pitch, roll = self.neck.x
        breath = self.breath * k["breath"]
        sway = k["sway"]
        r["spine"] = turn("z", rad(.6 * sway * math.sin(t * .42))) @ turn("y", rad(yaw * .10 + 1.0 * sway * math.sin(t * .31)))
        r["chest"] = turn("x", rad(-.9 * breath)) @ turn("y", rad(yaw * .08))
        r["upperChest"] = turn("x", rad(-.7 * breath)) @ turn("z", rad(-.5 * sway * math.sin(t * .42)))
        for side, s in (("left", 1), ("right", -1)):
            r[side + "Shoulder"] = turn("z", rad(-5 * s + 1.1 * breath * s))
        r["neck"] = turn("y", rad(yaw * .32)) @ turn("x", rad(2 + pitch * .35 + .9 * breath)) @ turn("z", rad(-roll * .35))
        r["head"] = turn("y", rad(yaw * .50)) @ turn("x", rad(pitch * .65 + .7 * breath)) @ turn("z", rad(-roll * .65))
        for side in ("left", "right"):
            r[side + "Eye"] = turn("y", rad(self.eyes.x[0])) @ turn("x", rad(self.eyes.x[1]))
        lift = float(np.clip(self.lift.x[0], 0, 1))
        if lift > .002:                                            # 검지만 펴고 나머지는 말아 쥔다
            for f, a in (("Index", (3, 5, 4)), ("Middle", (72, 88, 50)), ("Ring", (78, 92, 52)), ("Little", (80, 90, 50))):
                for part, bend in zip(("Proximal", "Intermediate", "Distal"), a):
                    easy = math.degrees(-math.asin(np.clip(r["left" + f + part][1, 0], -1, 1)))
                    r["left" + f + part] = turn("z", rad(-(easy + (bend - easy) * lift)))
            r["leftThumbProximal"] = turn("y", rad(10 + 26 * lift)) @ turn("z", rad(-14 - 22 * lift))
            r["leftThumbIntermediate"] = turn("y", rad(30 * lift))
        n = len(self.names)
        world, out = np.zeros((n, 4, 4)), np.zeros((n + 1, 3, 4), np.float32)
        arms = {self.i["leftUpperArm"]: "left", self.i["rightUpperArm"]: "right"}
        done = set()
        for j in range(n):
            up = self.parents[j]
            if j not in done:
                local = np.eye(4)
                local[:3, :3] = r.get(self.names[j], np.eye(3))
                local[:3, 3] = self.rest[j] - (self.rest[up] if up >= 0 else 0)
                world[j] = local if up < 0 else world[up] @ local
                if j in arms:
                    before = world[j].copy()
                    self.bend_arm(arms[j], r, world, up)
                    if not np.array_equal(before, world[j]):
                        done |= {j, self.i[arms[j] + "LowerArm"], self.i[arms[j] + "Hand"]}
            out[j, :, :3] = world[j][:3, :3]
            out[j, :, 3] = world[j][:3, 3] - world[j][:3, :3] @ self.rest[j]
            if j == self.i["head"]:
                self.matrix = out                                  # 손이 입을 찾아갈 때 쓴다
        out[n, :, :3] = np.eye(3)
        self.world = world
        return out

    def step(self, dt):
        if dt > .05:                                              # 화면이 멎었다 돌아와도 한 번에 튀지 않게 나눠 간다
            for _ in range(math.ceil(min(dt, 1.5) / .04)):
                self.step(.04)
            return
        k, rng = self.knob, self.rng
        self.clock += dt
        self.camera.step(dt)
        self.phase = (self.phase + dt * k["pace"] / 60) % 1
        self.breath = float(step(0, .4, self.phase) * (1 - step(.42, .98, self.phase)))
        # 눈길과 고개: 손이 있으면 손을, 없으면 이따금 다른 곳을 본다
        self.interest = max(0.0, self.interest - dt * .25)
        self.glancing -= dt
        if self.glancing < 0:
            self.glance = rng.normal(0, 1, 2) * [5, 2.5] * (rng.random() < .6)
            self.glancing = rng.uniform(1.2, 4)
        a = min(1.0, self.interest * 2) * k["follow"]
        ahead = max(0.0, math.cos(self.camera.now["yaw"]))
        see = np.array([self.gaze[0] * 30, -self.gaze[1] * 20]) * ahead + [math.degrees(math.atan2(self.camera.eye[0], self.camera.eye[2])) * .7 * ahead, 0]
        want = see * a + self.glance * (1 - min(a, 1))
        goal = np.array([k["yaw"] + want[0] * .55, k["pitch"] + want[1] * .55, k["roll"]]) + self.touch + [1.2 * math.sin(self.clock * .37), .8 * math.sin(self.clock * .53), 1.0 * math.sin(self.clock * .29)]
        self.neck.step(np.clip(goal, [-48, -24, -28], [48, 30, 28]), dt)
        self.eyes.step(np.clip(want * [.5, .5], [-12, -7], [12, 6]), dt)
        self.lift.step(np.array([float(self.hush)]), dt)
        for side in self.arm:
            self.arm[side].step(self.reach[side], dt)
        self.flesh.step(self.push, dt)
        # 표정과 깜빡임
        goal = np.zeros(48)
        where = self.m["moods"].index
        for source in (MOODS[self.mood], self.extra):
            for name, v in source.items():
                goal[where(name)] += v
        goal[where("brow_up")] += max(0, k["brow"])
        goal[where("brow_down")] += max(0, -k["brow"])
        mouths = [n for n, name in enumerate(self.m["moods"]) if name.startswith("입")]
        goal[mouths] /= max(1.0, goal[mouths].sum())
        self.face += (goal - self.face) * (1 - math.exp(-12 * dt))
        self.blinks -= dt
        if self.lid < 0 and self.blinks < 0:
            self.lid = 0.0
            self.blinks = .22 if rng.random() < .12 else k["blink"] * rng.uniform(.55, 1.45)
        shut = 1 - k["open"]
        if self.lid >= 0:
            self.lid += min(dt, .05)
            shut = max(shut, float(step(0, .07, self.lid) * (1 - step(.10, .24, self.lid))))
            if self.lid > .24:
                self.lid = -1.0
        for s in "LR":
            j = where("shut" + s)
            self.face[j] = max(goal[j], shut * (1 - min(1, self.face[where("smile" + s)])))
        self.matrix = self.bones()
        frames = {n: (self.matrix[self.i[b], :, :3].astype(float), self.matrix[self.i[b], :, 3].astype(float)) for n, b in (("head", "head"), ("neck", "neck"), ("chest", "upperChest"))}
        self.hair.step(dt, frames, self.knob)
        self.cloth.step(dt, self.matrix[:-1].astype(float), self.knob)

    def frame(self) -> bytes:
        k = self.knob
        faces = np.zeros((12, 2))
        used = np.argsort(-np.abs(self.face))[:12]                 # 센 것부터
        used = used[np.abs(self.face[used]) > .002]
        faces[:len(used)] = np.stack([used, self.face[used]], 1)
        a = math.radians(k["sun"]) + self.camera.now["yaw"] * .5
        sun = unit(np.array([math.sin(a) * .8, .62, math.cos(a) * .8]))
        at = np.array([0, .82, 0])
        m = look(at + sun * 4, at)
        s = 1.02
        box = np.diag([1 / s, 1 / s, -1 / 2.5, 1.0])
        box[2, 3] = -4 / 2.5
        light = box @ m
        head = np.concatenate([self.camera.view.T.ravel(), light.T.ravel(), self.camera.eye, sun, [.92 * k["bright"], .78 * k["glow"], k["rim"], 1], faces.ravel(),
                               [.00022 * k["thick"], k["clump"], k["curl"], k["volume"]], [k["fray"], k["long"], 2 * math.tan(math.radians(15)), 0],
                               np.array([.068, .046, .048]) * k["dye"], [k["shine"], k["bright"] ** .5], self.poke[:3], [max(self.poke[3], .001)], self.flesh.x, [0], [k["fold"] - 1]])
        return np.concatenate([head, self.matrix.ravel(), self.cloth.matrix().ravel(), self.hair.sheet().ravel(), [k["many"], .115, .085, .07]]).astype(np.float32).tobytes()
