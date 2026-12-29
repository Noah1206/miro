"""움직임. 매개변수의 목표를 스프링이 따라가고, 뼈대의 행렬과 표정 값만 브라우저로 보낸다."""
from __future__ import annotations

import math

import numpy as np

from .mesh import unit
from .strands import Hair

KNOBS = [
    ("머리카락", [("many", "가닥 수", .1, 1, 1), ("thick", "굵기", .3, 3, 1), ("clump", "뭉침", 0, 1, .55), ("curl", "곱슬", 0, 2, 0), ("volume", "볼륨", .4, 3, 1), ("fray", "잔머리", 0, 3, 1), ("long", "길이", .3, 1.2, 1),
                ("stiff", "뻣뻣함", 0, 3, 1), ("wind", "바람", 0, 3, .25), ("keep", "빗은 모양 유지", 0, 1, 0), ("shine", "윤기", 0, 3, 1), ("dye", "머리색 밝기", .4, 5, 1)]),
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


class Camera:
    def __init__(self):
        self.goal = dict(yaw=0.0, pitch=.02, far=3.4, high=.86)
        self.now = dict(self.goal)
        self.size = (1200, 900)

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
        self.lens = np.array([[f / a, 0, 0, 0], [0, f, 0, 0], [0, 0, (far + near) / (near - far), 2 * far * near / (near - far)], [0, 0, -1, 0]])
        self.view = self.lens @ look(self.eye, at)


class Figure:
    def __init__(self, model):
        self.m = model
        self.names, self.parents, self.rest = model["names"], model["parents"], model["joints"]
        self.i = {n: k for k, n in enumerate(self.names)}
        self.knob = {k: float(v) for _, items in KNOBS for k, _, _, _, v in items}
        self.mood = "다정"
        self.camera = Camera()
        self.clock = 0.0
        self.face = np.zeros(48)
        self.hair = Hair(model["hair"])
        self.warm = False
        self.uniforms = [("uView", "m", 16), ("uLightView", "m", 16), ("uEye", "3", 3), ("uSun", "3", 3), ("uTone", "4", 4), ("uFaces", "2", 24), ("uStrand", "4", 4), ("uFray", "4", 4), ("uDye", "3", 3), ("uShine", "1", 1), ("uRoom", "1", 1), ("uPoke", "4", 8)]

    def pose(self):
        t = self.clock
        r = {}
        for side, s in (("left", 1), ("right", -1)):
            r[side + "Shoulder"] = turn("z", math.radians(-5 * s))
            r[side + "UpperArm"] = turn("z", math.radians(-70 * s))
            r[side + "LowerArm"] = turn("y", math.radians(-14 * s))
            r[side + "Hand"] = turn("x", math.radians(-10))
            for f, a in (("Index", 10), ("Middle", 15), ("Ring", 19), ("Little", 22)):
                for part, k in (("Proximal", .8), ("Intermediate", 1.3), ("Distal", .7)):
                    r[side + f + part] = turn("z", math.radians(-a * k * s))
            r[side + "ThumbProximal"] = turn("y", math.radians(10 * s)) @ turn("z", math.radians(-14 * s))
        r["neck"] = turn("x", math.radians(2))
        r["head"] = turn("z", math.radians(0)) @ turn("y", 0.02 * math.sin(t * .5))
        return r

    def bones(self):
        r = self.pose()
        n = len(self.names)
        world = np.zeros((n, 4, 4))
        out = np.zeros((n + 1, 3, 4), np.float32)
        for k in range(n):
            up = self.parents[k]
            local = np.eye(4)
            local[:3, :3] = r.get(self.names[k], np.eye(3))
            local[:3, 3] = self.rest[k] - (self.rest[up] if up >= 0 else 0)
            world[k] = local if up < 0 else world[up] @ local
            out[k, :, :3] = world[k][:3, :3]
            out[k, :, 3] = world[k][:3, 3] - world[k][:3, :3] @ self.rest[k]
        out[n, :, :3] = np.eye(3)
        self.world = world
        return out

    def step(self, dt):
        self.clock += dt
        self.camera.step(dt)
        goal = np.zeros(48)
        for k, v in MOODS[self.mood].items():
            goal[self.m["moods"].index(k)] = v
        self.matrix = self.bones()
        frames = {n: (self.matrix[self.i[b], :, :3].astype(float), self.matrix[self.i[b], :, 3].astype(float)) for n, b in (("head", "head"), ("neck", "neck"), ("chest", "upperChest"))}
        for _ in range(max(1, round(min(dt, 1.5) / .04))):
            self.hair.step(min(dt, .04), frames, self.knob)
        self.face += (goal - self.face) * (1 - math.exp(-12 * dt))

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
                               np.array([.068, .046, .048]) * k["dye"], [k["shine"], k["bright"] ** .5], np.array([0, 0, 0, 1, 0, 0, 0, 0])])
        return np.concatenate([head, self.matrix.ravel(), self.hair.sheet().ravel(), [k["many"], .115, .085, .07]]).astype(np.float32).tobytes()
