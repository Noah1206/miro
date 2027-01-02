"""니트. 몸을 두른 격자 천이다. 잡아당기면 실의 길이를 지키느라 둘레에 주름이 잡히고, 놓으면 구김이 천천히 풀린다."""
from __future__ import annotations

import math

import numpy as np


class Cloth:
    def __init__(self, front: dict, back: dict):
        """front, back 은 loft 가 만든 앞뒤 반쪽. 둘레를 이어 한 장의 천으로 다룬다."""
        rows = front["rows"]
        half = len(front["p"]) // rows
        turns = 2 * (half - 1)
        self.shape = (rows, turns)
        a, b = front["p"].reshape(rows, half, 3), back["p"].reshape(rows, half, 3)
        self.rest = np.concatenate([a[:, :-1], b[:, :-1]], 1).astype(np.float32)
        self.spots = [np.arange(half), (np.arange(half) + half - 1) % turns]           # 반쪽의 열 → 천의 열
        self.n0 = self.normal(self.rest)
        if (self.n0 * (self.rest - self.rest.mean(1, keepdims=True))).sum() < 0:
            self.side = -1
            self.n0 = -self.n0
        ease = 1.035                                             # 니트의 여유분: 이만큼 남아서 주름이 된다
        self.links = []
        for dy, dx, soft in ((0, 1, 1), (1, 0, 1), (1, 1, .45), (1, -1, .45), (0, 2, .12), (2, 0, .12)):
            d = self.ahead(self.rest, dy, dx) - self.rest[:rows - dy]
            self.links.append((dy, dx, np.linalg.norm(d, axis=-1, keepdims=True) * ease, soft))
        pin = np.ones((rows, 1, 1), np.float32)
        pin[:3] = 0                                              # 목둘레와 맨 아래는 고정
        pin[-2:] = 0
        self.pin = pin
        self.off, self.v, self.set = (np.zeros_like(self.rest) for _ in range(3))
        self.grain = np.random.default_rng(9).normal(0, 1, (rows, turns, 1)).astype(np.float32)
        self.held: list = []
        self.n = self.n0.copy()
        self.dent = np.zeros((rows, turns), np.float32)

    side = 1

    @staticmethod
    def ahead(p, dy, dx):
        return np.roll(p[dy:], -dx, 1) if dx else p[dy:]

    def normal(self, p):
        across = np.roll(p, -1, 1) - np.roll(p, 1, 1)
        down = np.gradient(p, axis=0)
        n = np.cross(down, across)
        return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6) * self.side

    def grab(self, p) -> dict:
        now = self.rest + self.off
        near = np.exp(-(np.linalg.norm(now - np.asarray(p, np.float32), axis=-1, keepdims=True) / 46) ** 2)
        return dict(share=near.astype(np.float32) * self.pin, move=np.zeros(3), start=self.off.copy())

    def near(self, p):
        """그 자리의 천이 지금 옮겨진 만큼."""
        d = ((self.rest - np.asarray(p, np.float32)) ** 2).sum(-1)
        return self.off.reshape(-1, 3)[d.argmin()]

    def step(self, dt, knob, jolt):
        """jolt: 몸이 움직여 천이 뒤처지는 빠르기."""
        if not self.held and np.abs(self.v).max() < .4 and np.abs(self.off - self.set).max() < .3 and np.abs(self.set).max() < .05 and np.abs(jolt).max() < 30:
            return
        h = min(dt, .02)
        w = 5.5
        v = self.v - np.asarray(jolt, np.float32) * self.pin * .10
        v = (v + h * w * w * (self.set - self.off)) / (1 + 2 * h * w * 1.0 + h * h * w * w)
        was = self.off
        p = self.rest + was + v * h
        if self.held:
            p += self.n0 * self.grain * (.35 * min(1.0, max(float(np.linalg.norm(q["move"])) for q in self.held) / 60))          # 고르지 않은 실이 주름의 씨가 된다
        rows = self.shape[0]
        for _ in range(9):
            for hand in self.held:
                p += hand["share"] * (self.rest + hand["start"] + np.asarray(hand["move"], np.float32) - p)
            for dy, dx, size, soft in self.links:
                d = self.ahead(p, dy, dx) - p[:rows - dy]
                far = np.linalg.norm(d, axis=-1, keepdims=True)
                # 늘어나는 것은 막고, 짧아지는 것은 접히게 둔다
                rate = np.where(far > size, .36, .20) * soft
                d *= rate * (1 - size / np.maximum(far, 1e-4))
                p[:rows - dy] += d
                p[dy:] -= np.roll(d, dx, 1) if dx else d
            inside = ((p - self.rest) * self.n0).sum(-1, keepdims=True)
            p -= self.n0 * np.minimum(inside, 0)                 # 몸 속으로 들어가지 않는다
            p = self.rest + (p - self.rest) * self.pin
        self.off = p - self.rest
        self.v = (self.off - was) / h * .96
        keep = knob["crease"]
        for hand in self.held:
            self.set += (self.off * keep - self.set) * min(1.0, dt * 5)
        if not self.held:
            self.set *= math.exp(-dt / (.15 + 12 * keep ** 2))
        self.n = self.normal(p)
        up = np.concatenate([p[:1], p[:-1]]) + np.concatenate([p[1:], p[-1:]]) + np.roll(p, 1, 1) + np.roll(p, -1, 1) - 4 * p
        rest = self.rest
        up -= np.concatenate([rest[:1], rest[:-1]]) + np.concatenate([rest[1:], rest[-1:]]) + np.roll(rest, 1, 1) + np.roll(rest, -1, 1) - 4 * rest
        self.dent = np.clip((up * self.n0).sum(-1), -14, 14)             # 접힌 골은 어둡게

    def halves(self):
        for spots in self.spots:
            yield self.off[:, spots].reshape(-1, 3), (self.n - self.n0)[:, spots].reshape(-1, 3), self.dent[:, spots].ravel()
