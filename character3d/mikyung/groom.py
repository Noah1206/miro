"""머리카락. 머리를 결을 따라 여러 가닥의 닫힌 입체로 나누고, 가닥마다 마디를 둔 물리로 움직인다.

가닥은 쉬는 자리에서 원본 그림을 그대로 비춰 입으므로 정면에서는 원본과 겹치고, 당기면 그 가닥만 떨어져 나온다.
"""
from __future__ import annotations

import math

import numpy as np

from . import art
from .model import EDGE, HAIR_AT, cap_depth, normals, place, step

NODES, ALONG = 12, 26                       # 물리 마디, 그리는 단면의 수
ARC = np.array([-1, -.72, -.36, 0, .36, .72, 1, .5, -.5])           # 단면 한 바퀴: 겉 일곱 점, 속 두 점
RISE = np.array([0, .69, .93, 1, .93, .69, 0, -.7, -.7])

# 가르마에서 끝까지 흐르는 길잡이(원본 픽셀). 원본의 먹선을 따라 짚었다.
LEFT = [
    [(748, 186), (700, 168), (650, 188), (600, 262), (552, 348), (482, 400), (420, 404)],
    [(756, 150), (700, 124), (636, 152), (560, 250), (492, 342), (440, 392), (414, 412)],
    [(762, 110), (706, 66), (636, 86), (548, 184), (462, 304), (416, 400), (404, 470)],
    [(765, 70), (694, 12), (596, 60), (498, 184), (430, 304), (402, 430), (398, 600), (406, 740), (432, 830), (470, 880)],
    [(768, 30), (680, -22), (552, 42), (448, 184), (392, 330), (378, 500), (380, 690), (392, 810), (400, 890), (430, 912)],
    [(770, 0), (650, -44), (500, 26), (398, 184), (354, 330), (354, 500), (362, 690), (376, 820), (372, 912)],
    [(772, -20), (610, -46), (448, 34), (338, 190), (302, 330), (288, 470), (306, 620), (338, 700)],
    [(774, -35), (580, -46), (420, 48), (300, 196), (244, 360), (228, 490), (254, 630), (330, 698)],
    [(776, -48), (560, -44), (396, 66), (268, 262), (212, 400), (206, 540), (244, 652), (326, 700)]]
RIGHT = [
    [(752, 192), (782, 170), (812, 200), (822, 262), (826, 350), (836, 440), (850, 510)],
    [(758, 160), (796, 128), (836, 190), (846, 310), (850, 450), (856, 600), (858, 750), (842, 860), (806, 896)],
    [(764, 110), (806, 72), (868, 168), (880, 320), (874, 500), (870, 670), (872, 810), (860, 920), (832, 985)],
    [(769, 60), (824, 26), (908, 172), (922, 340), (904, 520), (886, 690), (884, 830), (872, 930), (856, 972)],
    [(772, 10), (842, 2), (944, 176), (962, 350), (940, 530), (914, 650), (898, 750)],
    [(775, -40), (866, 10), (972, 214), (986, 380), (974, 540), (946, 640), (926, 720)]]
TAIL_L = [(318, 684), (224, 746), (136, 832), (84, 926), (40, 1050), (14, 1190), (10, 1340), (18, 1520)]
TAIL_R = [(346, 684), (368, 746), (374, 830), (342, 936), (322, 1080), (232, 1194), (138, 1314), (88, 1520)]


def even(points, n):
    """길을 매끄럽게 잇고 같은 간격의 점 n 개로."""
    q = art.curve(points, 16, closed=False).astype(float)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])], 1)


def fan(guides, each):
    """길잡이 사이를 채운다."""
    g = np.stack([even(q, ALONG) for q in guides])
    t = np.linspace(0, len(g) - 1, (len(g) - 1) * each + 1)
    i = np.minimum(t.astype(int), len(g) - 2)
    f = (t - i)[:, None, None]
    return g[i] * (1 - f) + g[i + 1] * f


def reach(g, least, most, rim):
    """이웃 가닥까지의 거리로 정한 좌우 반너비. 서로 겹쳐서 틈이 보이지 않는다."""
    gap = np.stack([np.linalg.norm(g[i, :, None] - g[i + 1, None], axis=-1).min(1) for i in range(len(g) - 1)])
    left = np.concatenate([gap[:1] * 0 + rim, gap * .85 + 3])
    right = np.concatenate([gap * .85 + 3, gap[:1] * 0 + rim])
    for w in (left, right):
        np.clip(w, least, most, out=w)
        for _ in range(3):
            w[:, 1:-1] = (w[:, :-2] + 2 * w[:, 1:-1] + w[:, 2:]) / 4
    return left, right


def ribs(g, left, right):
    """가닥마다 단면의 평면 자리 (가닥, 길이, 단면, 2) 와 도톰함."""
    t = np.gradient(g, axis=1)
    t /= np.maximum(np.linalg.norm(t, axis=-1, keepdims=True), 1e-9)
    side = np.stack([-t[..., 1], t[..., 0]], -1)
    # 이웃이 있는 쪽을 +로 맞춘다
    if len(g) > 1:
        sign = np.sign(((np.roll(g, -1, 0) - g)[:-1] * side[:-1]).sum(-1).sum(1))
        sign = np.concatenate([sign, sign[-1:]])
        side = side * np.where(sign == 0, 1, sign)[:, None, None]
    w = np.where(ARC < 0, left[..., None], right[..., None]) * ARC
    fat = np.minimum((left + right) * .22, 11)[..., None] * RISE
    return g[:, :, None] + side[:, :, None] * w[..., None], fat


def front(guides, each, low):
    g = fan(guides, each)
    q, fat = ribs(g, *reach(g, 5, 46, 34))
    lift = 4 + 5 * (np.arange(len(g)) % 3)[:, None, None]
    d = q - HAIR_AT
    rho = np.hypot(d[..., 0], d[..., 1]) / np.interp(np.arctan2(d[..., 1], d[..., 0]), *front.shape, period=2 * math.pi)
    hang = step(430, 620, q[..., 1])
    z = cap_depth(np.minimum(rho, 1)) * (1 - hang) + np.interp(q[..., 1], *low) * hang
    return q, place(q[..., 0], q[..., 1], z + lift + fat)


def rear(tie):
    """뒤통수. 정수리와 옆에서 묶은 자리로 모이는 길은 뒷머리 그림(art.rear_hair)과 같다."""
    tx, ty = tie
    u = np.linspace(0, 1, ALONG)[None]
    a = np.linspace(-math.pi * 1.12, .95, 46)[:, None]
    x0, y0 = np.cos(a), np.sin(a)
    sag = .55 + .25 * np.maximum(0, -y0)
    b = [(1 - u) ** 3, 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, u ** 3]
    x = b[0] * x0 * 1.0 + b[1] * (x0 * .55 + .16) + b[2] * (tx + .34) + b[3] * tx
    y = b[0] * y0 * 1.0 + b[1] * (y0 * .35 + sag * .62) + b[2] * (ty - .02) + b[3] * ty
    g = np.stack([x, y], -1) * 300                         # 셈은 픽셀 크기로 한다
    q, fat = ribs(g, *reach(g, 6, 40, 30))
    v = q / 300
    rho = np.minimum(np.hypot(v[..., 0], v[..., 1]), 1)
    phi = np.arctan2(v[..., 1], v[..., 0])
    line, radius = front.shape
    soft = radius
    for _ in range(60):
        soft = (np.roll(soft, 1) + 2 * soft + np.roll(soft, -1)) / 4
    r = np.interp(phi, line, soft, period=2 * math.pi)
    r = r + (np.interp(phi, line, radius, period=2 * math.pi) - r) * rho ** 6
    px, py = HAIR_AT[0] + np.cos(phi) * r * rho, HAIR_AT[1] + np.sin(phi) * r * rho
    z = EDGE - 385 * np.sqrt(np.maximum(1 - rho ** 2, 0)) ** .92 + 95 * step(560, 800, py) * step(1.0, .5, rho)
    p = place(px, py, z)
    out = p - [0, 160, EDGE]
    out /= np.linalg.norm(out, axis=-1, keepdims=True)
    lift = 4 + 5 * (np.arange(len(g)) % 3)[:, None, None]
    return np.stack([px, py], -1), p + out * (lift + fat)[..., None], .5 + v / 2 * art.ROUND


def tail():
    """낮게 묶은 머리: 앞을 덮는 가닥과 뒤를 덮는 가닥."""
    l, r = even(TAIL_L, ALONG), even(TAIL_R, ALONG)
    half = np.linalg.norm(r - l, axis=1) / 2
    middle = np.interp((l + r)[:, 1] / 2, [680, 730, 800, 900, 1050, 1500], [-150, -120, -10, 95, 135, 150])
    deep = np.minimum(half * .72, 95)
    qs, ps = [], []
    for sign, count in ((1, 15), (-1, 11)):
        u = np.sin(np.linspace(-1, 1, count) * math.pi / 2)
        g = l[None] + (r - l)[None] * ((u + 1) / 2)[:, None, None]
        q, fat = ribs(g, *reach(g, 4, 34, 9))
        s = np.clip(((q - (l + r)[None, :, None] / 2) * (r - l)[None, :, None]).sum(-1) / (2 * half ** 2)[None, :, None], -1, 1)
        z = middle[None, :, None] + sign * (deep[None, :, None] * np.sqrt(1 - s ** 2) + fat + 3 * (np.arange(count) % 3)[:, None, None])
        qs.append(q)
        ps.append(place(q[..., 0], q[..., 1], z))
    return np.concatenate(qs), np.concatenate(ps)


def build(layers, phi, radius, tie) -> dict:
    """그릴 표면 세 장과, 물리가 쓸 가닥의 뼈대."""
    front.shape = (phi, radius)
    lq, lp = front(LEFT, 4, ([480, 640, 760, 920], [-50, -10, 45, 118]))
    rq, rp = front(RIGHT, 4, ([480, 600, 760, 990], [-75, -28, 40, 128]))
    bq, bp, buv = rear(tie)
    tq, tp = tail()
    sets = [("lockfront", "hair", np.concatenate([lq, rq]), np.concatenate([lp, rp]), None), ("lockrear", "rear", bq, bp, buv), ("locktail", "tail", tq, tp, None)]
    m = len(ARC)
    j, i = np.meshgrid(np.arange(ALONG - 1), np.arange(m), indexing="ij")
    a, b = (j * m + i).ravel(), (j * m + (i + 1) % m).ravel()
    one = np.concatenate([np.stack([a, a + m, b], 1), np.stack([b, a + m, b + m], 1)])
    surfaces, first = {}, 0
    for name, paint, q, p, uv in sets:
        flat = p.reshape(-1, 3)
        faces = (one[None] + (np.arange(len(p)) * ALONG * m)[:, None, None])
        tri = flat[faces]
        out = np.cross(tri[:, :, 1] - tri[:, :, 0], tri[:, :, 2] - tri[:, :, 0])
        core = p.mean(2)[:, np.concatenate([j.ravel(), j.ravel()])]
        turn = (out * (tri.mean(2) - core)).sum((1, 2)) < 0           # 삼각형이 바깥을 보게
        faces = np.where(turn[:, None, None], faces[..., ::-1], faces).reshape(-1, 3)
        px = q.reshape(-1, 2)
        if uv is None:
            image, corner = layers[paint]
            uv = (px - corner) / [image.shape[1], image.shape[0]]
        n = normals(flat, faces)
        t = np.linspace(0, 1, ALONG)[None, :, None]
        wrap = np.stack(np.broadcast_arrays((np.arange(len(p)) * .37 % 1)[:, None, None] + ARC * .09, t * 1.1, 0.0), -1).reshape(-1, 3).copy()
        if name != "lockrear":
            wrap[:, 2] = step(.8, .3, n[:, 2])
        if name == "locktail":
            wrap[15 * ALONG * m:, 2] = 2
        surfaces[name] = dict(group="groom", p=flat, n=n, faces=faces, px=px, uv=uv.reshape(-1, 2), wrap=wrap, over="strand", paint=paint, locks=slice(first, first + len(p)))
        first += len(p)
    core = np.concatenate([p.mean(2) for _, _, _, p, _ in sets])          # (가닥, 길이, 3)
    y = np.concatenate([q.mean(2)[..., 1] for _, _, q, _, _ in sets])
    count = [len(lp), len(rp), len(bp), 15, 11]
    kind = np.repeat([0, 0, 1, 2, 2], count)
    t = np.linspace(0, 1, ALONG)[None]
    # 붙어 있는 정도: 두피 위는 단단하고, 귀밑으로 늘어질수록 풀린다. 뒷머리는 양끝이 붙어 있다
    free = np.where(kind[:, None] == 0, .10 * np.sin(math.pi * np.minimum(t * 1.2, 1)) + step(300, 640, y), np.where(kind[:, None] == 1, .22 * np.sin(math.pi * t), step(0, .55, t)))
    hold = np.repeat(np.arange(5), count)
    return dict(surfaces=surfaces, core=core, free=np.clip(free, 0, 1), kind=kind, family=hold)


class Groom:
    """가닥들의 물리. 마디의 자리는 세상 좌표다."""

    def __init__(self, made: dict, parts: dict):
        self.core = made["core"].astype(np.float32)
        self.pick = np.round(np.linspace(0, ALONG - 1, NODES)).astype(int)
        self.rest = self.core[:, self.pick]
        self.free = made["free"][:, self.pick, None].astype(np.float32)
        self.kind = made["kind"]
        self.same = (made["family"][1:] == made["family"][:-1])[:, None, None].astype(np.float32)          # 옆 가닥과 이어지는가
        self.length = np.linalg.norm(np.diff(self.rest, axis=1), axis=-1, keepdims=True)
        t = np.linspace(0, 1, NODES)[None, :, None]
        self.share = np.where(self.kind[:, None, None] == 2, np.clip(t * 1.15 - .12, 0, 1), 0).astype(np.float32)          # 묶은 머리의 아래는 몸에 얹힌다
        # 마디의 옮김을 단면으로 잇는 매끄러운 표
        at = np.linspace(0, NODES - 1, ALONG)
        w = np.exp(-((at[:, None] - np.arange(NODES)[None]) / .62) ** 2)
        self.table = (w / w.sum(1, keepdims=True)).astype(np.float32)
        self.names = [k for k, v in parts.items() if v["group"] == "groom"]
        self.parts = [parts[k] for k in self.names]
        m = len(ARC)
        self.arm = np.concatenate([p["p"] for p in self.parts]).reshape(-1, ALONG, m, 3).astype(np.float32) - self.core[:, :, None]
        self.face = np.concatenate([p["n"] for p in self.parts]).reshape(-1, ALONG, m, 3).astype(np.float32)
        self.out = self.face[:, self.pick, 3]                   # 가닥이 바깥을 보는 쪽
        self.x, self.v = self.rest.copy(), np.zeros_like(self.rest)
        self.memory = np.zeros_like(self.rest)                  # 손질해서 남은 모양(머리를 기준으로)
        self.phase = np.random.default_rng(4).uniform(0, 6.28, len(self.rest)).astype(np.float32)
        self.held: list = []
        self.brush = None
        self.was = None

    def seat(self, q, head, body, share):
        up = q @ head[:3, :3].T + head[:3, 3]
        down = q @ body[:3, :3].T + body[:3, 3]
        return (up * (1 - share) + down * share).astype(np.float32)

    def grab(self, lock: int, p) -> dict:
        """잡은 자리에서 가까운 마디일수록, 잡은 가닥에 가까울수록 많이 따라온다."""
        near = np.exp(-(np.linalg.norm(self.rest - np.asarray(p), axis=-1) / 88) ** 2)
        near *= np.exp(-(np.abs(np.arange(len(self.rest)) - lock) / 3.2) ** 2)[:, None]
        near[lock] = np.maximum(near[lock], np.exp(-(np.linalg.norm(self.rest[lock] - np.asarray(p), axis=-1) / 70) ** 2))
        near /= max(near.max(), 1e-6)
        return dict(share=(near[..., None] * step(0, .12, self.free)).astype(np.float32), move=np.zeros(3), start=self.x.copy())

    def step(self, dt, head, body, knob, clock):
        goal0 = self.seat(self.rest, head, body, self.share)
        if self.was is not None:                               # 머리와 함께 도는 몫
            self.x += (goal0 - self.was) * (1 - .45 * self.free)
        self.was = goal0
        r = head[:3, :3].astype(np.float32)
        goal = goal0 + self.memory @ r.T
        down = np.array([0, -1, 0], np.float32)
        gust = .6 + .4 * math.sin(clock * .7) + .35 * math.sin(clock * 1.9 + 1)
        t = clock
        wind = np.stack([np.sin(t * 2.1 + self.phase) * .7 + .8, np.sin(t * 2.9 + self.phase * 2) * .2, np.sin(t * 1.7 + self.phase) * .4], 1)[:, None] * (1300 * knob["wind"] * gust)
        push = ((down - r @ down) * (2600 * knob["weight"]) + wind).astype(np.float32) * self.free
        w = (12 * knob["stiff"] * (1 + 3.2 * (1 - self.free)))
        n = max(1, min(3, math.ceil(dt / .012)))
        h = dt / n
        out = self.out @ r.T
        for _ in range(n):
            # 스프링은 암묵적으로 풀어 뻣뻣함을 끝까지 올려도 터지지 않는다
            self.v = (self.v + h * (push + w * w * (goal - self.x))) / (1 + 2 * h * w * knob["damp"] * 1.6 + h * h * w * w)
            if self.brush is not None:
                at, speed = self.brush
                near = np.exp(-(np.linalg.norm(self.x - at, axis=-1) / 120) ** 2)[..., None].astype(np.float32)
                self.v += near * np.asarray(speed, np.float32) * min(1.0, h * 26)
            was = self.x
            x = self.x + self.v * h
            # 옆 가닥과 엉겨 함께 움직인다
            d = (x[1:] - goal[1:]) - (x[:-1] - goal[:-1])
            c = d * self.same * min(.45, .22 * knob["cling"])
            x[:-1] += c
            x[1:] -= c
            for hand in self.held:
                x += hand["share"] * (hand["start"] + np.asarray(hand["move"], np.float32) - x)
            for i in range(1, NODES):                          # 길이는 늘어나지 않는다
                e = x[:, i] - x[:, i - 1]
                x[:, i] = x[:, i - 1] + e * np.clip(self.length[:, i - 1] / np.maximum(np.linalg.norm(e, axis=-1, keepdims=True), 1e-6), .8, 1.03)
            inside = ((x - goal0) * out).sum(-1, keepdims=True)
            x -= out * np.minimum(inside + 5, 0)               # 두피와 얼굴 속으로 들어가지 않는다
            self.x, self.v = x, (x - was) / h
        # 손질: 잡고 있는 동안의 모양이 남는다
        keep = knob["style"]
        off = (self.x - goal0) @ r
        for hand in self.held:
            self.memory += (off * keep - self.memory) * hand["share"].max(1, keepdims=True) * min(1.0, dt * 6)
        if keep < .02:
            self.memory *= math.exp(-3 * dt)

    def shape(self, head, body):
        """모든 단면의 점과 방향."""
        r = head[:3, :3].astype(np.float32)
        t = np.linspace(0, 1, ALONG)[None, :, None]
        share = np.where(self.kind[:, None, None] == 2, np.clip(t * 1.15 - .12, 0, 1), 0)
        seat = self.seat(self.core, head, body, share)
        core = seat + np.einsum("kn,lnc->lkc", self.table, self.x - self.was)
        a, b = np.gradient(seat, axis=1), np.gradient(core, axis=1)
        a /= np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6)
        b /= np.maximum(np.linalg.norm(b, axis=-1, keepdims=True), 1e-6)
        k = np.cross(a, b)[:, :, None]                         # 결이 휜 만큼 단면도 돌린다
        f = 1 / np.maximum(1 + (a * b).sum(-1), .15)[:, :, None, None]

        def spin(d):
            d = d @ r.T
            e = np.cross(k, d)
            return d + e + np.cross(k, e) * f
        return (core[:, :, None] + spin(self.arm)), spin(self.face)
