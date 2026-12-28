"""원본 그림에 맞춘 닫힌 3D 모델. 어느 쪽에서 봐도 속이 비지 않는다.

앞쪽 반은 정면 카메라의 시선을 따라 깊이만 준다. 그래서 정면에서 보면 원본 그림과 똑같이 겹친다.
뒤쪽 반은 실루엣에서 이어 뒤로 둥글게 닫는다. 옆모습의 비례(코, 턱, 귀 뒤로 넘긴 머리, 낮게 묶은 자리)는
작품의 다른 사진에서 재고, 어느 사진에도 없는 뒤통수와 등의 무늬는 추정해 그렸다.
단위는 원본의 픽셀, 원점은 (CX, CY), x 는 오른쪽, y 는 위, z 는 보는 사람 쪽이다.
"""
from __future__ import annotations

import hashlib
import math
import urllib.request
from pathlib import Path

import numpy as np

from . import art

CX, CY = 620.0, 565.0
FAR = 3200.0                        # 정면 카메라까지의 거리
C, S = math.cos(art.ROLL), math.sin(art.ROLL)
FACE_AT = (640.0, 478.0)            # 두 눈 사이. 얼굴 좌표 (a: 오른쪽, b: 아래)의 원점
EDGE = -120.0                       # 머리카락의 앞뒤가 만나는 깊이
HAIR_AT = (598.0, 400.0)

# 머리카락의 뼈대: 뿌리에서 끝까지 네 마디(원본 픽셀)와 뻣뻣함
CHAINS = [
    ([(372, 420), (378, 600), (385, 760), (382, 900)], 1.0), ([(404, 540), (408, 700), (425, 800), (470, 880)], .85),
    ([(560, 250), (520, 330), (470, 380), (425, 402)], 1.9), ([(612, 220), (588, 290), (552, 360), (500, 402)], 1.8),
    ([(822, 280), (820, 400), (836, 480), (850, 520)], 1.8), ([(870, 400), (870, 600), (865, 780), (845, 960)], .95), ([(886, 500), (884, 700), (880, 860), (865, 985)], .9),
    ([(330, 700), (210, 900), (130, 1150), (60, 1400)], .62), ([(340, 740), (270, 950), (210, 1150), (110, 1380)], .6), ([(350, 760), (335, 920), (325, 1050), (250, 1180)], .72)]
TAIL_FROM = 7                       # 여기부터가 묶은 머리
ADDRESS = "https://miroapp.app/media/character-images/f5a0dfcb-0e4c-443e-be17-c982234926c1/official/official-m-boarding-wife/01.jpg"
KNOWN = "1020914fa4fdc43550ebaf7012c61f78b4c943c39aac04eb9591678f33a8fe9c"


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def in_face(px, py):
    dx, dy = px - FACE_AT[0], py - FACE_AT[1]
    return dx * C + dy * S, dy * C - dx * S


def from_face(a, b):
    return FACE_AT[0] + a * C - b * S, FACE_AT[1] + a * S + b * C


def place(px, py, z):
    """원본의 점을 깊이 z 로. 정면 카메라에서 보면 늘 같은 자리다."""
    k = (FAR - z) / FAR
    return np.stack(np.broadcast_arrays((px - CX) * k, (CY - py) * k, z), -1).astype(float)


def pixel(p):
    k = FAR / (FAR - p[..., 2])
    return p[..., 0] * k + CX, CY - p[..., 1] * k


# ───────── 얼굴 ─────────
B = [-330, -280, -200, -100, 0, 100, 142, 180, 225, 260, 280, 307, 336, 352, 360]
WIDE = [96, 168, 217, 236, 238, 231, 217, 204, 183, 149, 124, 95, 51, 21, 4]                  # 얼굴의 반너비: 원본의 턱선
EDGE_Z = [-40, -60, -90, -112, -122, -112, -92, -66, -24, 18, 44, 76, 104, 114, 118]          # 턱선의 깊이: 귀 밑에서 턱 끝으로 나온다
MID = [20, 96, 146, 168, 158, 166, 170, 168, 176, 160, 160, 164, 156, 136, 118]               # 옆얼굴의 선(코는 따로)


def _jaw():
    """원본의 턱선을 얼굴 좌표로 옮겨 높이마다 왼쪽 끝과 오른쪽 끝을 잰다."""
    q = np.stack(in_face(*art.curve(art.FACE, 10).T), 1)
    rows = np.arange(100.0, 361.0, 4)
    ends = outline_rows(q, np.minimum(rows, q[:, 1].max() - 1), raw=True)
    return rows, ends[:, 0], ends[:, 1]


def span(b):
    """그 높이에서 얼굴의 가운데와 반너비."""
    rows, left, right = JAWLINE
    k = step(70, 140, b)
    w = np.interp(b, B, WIDE) + 26 * step(-90, -40, b) * step(80, 40, b)           # 눈꼬리의 속눈썹까지 담는다
    lo, hi = np.interp(b, rows, left), np.interp(b, rows, right)
    return k * (lo + hi) / 2, w * (1 - k) + np.maximum((hi - lo) / 2, 3) * k


def face_depth(a, b):
    c, w = span(b)
    s = np.clip(np.abs(a - c) / w, 0, 1)
    low, mid = np.interp(b, B, EDGE_Z), np.interp(b, B, MID)
    z = low + (mid - low) * (1 - s ** 2.5) ** .62
    x = a - 13
    z = z + 58 * np.exp(-(x / np.interp(b, [-20, 40, 95, 125], [15, 20, 30, 36])) ** 2) * step(-46, 88, b) ** 1.5 * step(136, 104, b)       # 코
    z -= 13 * np.exp(-((np.abs(a - 2) - 142) / 70) ** 2 - ((b - 4) / 36) ** 2)                  # 눈자리
    z += 6 * np.exp(-(a / 62) ** 2) * (np.exp(-((b - 203) / 11) ** 2) + np.exp(-((b - 232) / 12) ** 2))      # 입술
    return z


def face():
    rows = np.concatenate([np.arange(-330, 60, 11), np.arange(60, 356, 7), [357, 360]]).astype(float)
    cols = np.sin(np.linspace(-1, 1, 61) * math.pi / 2 * .94) / math.sin(math.pi / 2 * .94)
    b, s = np.meshgrid(rows, cols, indexing="ij")
    c, w = span(b)
    a = c + s * (w + 1)
    px, py = from_face(a, b)
    p = place(px, py, face_depth(a, b))
    front = sheet(p)
    # 턱 밑과 머리 뒤쪽: 턱선에서 안으로 말려 들어가 목으로 이어진다
    first = int(np.argmin(np.abs(rows - 60)))
    ring = np.concatenate([p[first:, 0], p[::-1][:len(rows) - first, -1]])
    deep = [(.985, 0, -4), (.95, 5, -22), (.88, 2, -60), (.74, -14, -120), (.60, -50, -190), (.0, -90, -230)]
    middle = np.array([*np.array(from_face(8, 170)), 0])
    middle = place(middle[0], middle[1], 0.0)
    loops = []
    for k, down, back in deep:
        q = ring.copy()
        q[:, :2] = middle[:2] + (ring[:, :2] - middle[:2]) * k
        q[:, 1] -= down
        q[:, 2] = np.minimum(ring[:, 2] + back, ring[:, 2] * (k > .9) + (40 + back) * (k <= .9))
        loops.append(q)
    return front, sheet(np.stack(loops))


# ───────── 면 만들기 ─────────
def sheet(p, wrap=False):
    """(행, 열, 3) 격자를 삼각형으로. 되돌리는 값: 점, 삼각형, 격자의 자리 0~1."""
    n, m = p.shape[:2]
    j, i = np.meshgrid(np.arange(n - 1), np.arange(m if wrap else m - 1), indexing="ij")
    a, b = (j * m + i).ravel(), (j * m + (i + 1) % m).ravel()
    c, d = a + m, b + m
    grid = np.stack(np.meshgrid(np.linspace(0, 1, m), np.linspace(0, 1, n)), -1).reshape(-1, 2)
    return p.reshape(-1, 3), np.concatenate([np.stack([a, c, b], 1), np.stack([b, c, d], 1)]), grid


def loft(rows, turns=48):
    """가로로 자른 단면을 쌓은 관. 앞쪽 반과 뒤쪽 반을 따로 돌려준다.

    rows: (높이 py, 옆으로 휜 몫 앞, 뒤, 가운데 px, 반너비, 가운데 깊이, 앞 두께, 뒤 두께)
    """
    rows = np.asarray(rows, float)
    out = []
    for start in (-math.pi / 2, math.pi / 2):
        t = np.linspace(start, start + math.pi, turns // 2 + 1)
        s, c = np.sin(t), np.cos(t)
        y, fwd, back, x, w, z, front, rear = (rows[:, k:k + 1] for k in range(8))
        far = np.where(c > 0, front, rear)
        p, f, g = sheet(place(x + w * s, y + np.where(c > 0, fwd, back) * np.abs(c), z + far * c))
        g[:, 0] = g[:, 0] / 2 + (0 if start < 0 else .5)              # 가로는 둘레의 각도: 앞 0~.5, 뒤 .5~1
        out.append((p, f, g))
    return out


def between(rows, n):
    """몇 개의 단면 사이를 매끄럽게 채운다."""
    rows = np.asarray(rows, float)
    t = np.linspace(0, len(rows) - 1, n)
    return np.stack([np.interp(t, np.arange(len(rows)), rows[:, k]) for k in range(rows.shape[1])], 1)


def cap_depth(rho):
    return EDGE + 290 * np.maximum(1 - rho ** 2, 0) ** .6


def hair_cap():
    """머리카락 덩어리. 앞은 원본의 실루엣까지 완만히 물러나고, 뒤는 타원체로 닫힌다."""
    line = art.curve([q for q in art.HAIR[1:art.HAIR.index((937, 680))]] + [(905, 716), (800, 742), (640, 760), (480, 752), (380, 730)], 10)
    d = line - HAIR_AT
    angle, size = np.arctan2(d[:, 1], d[:, 0]), np.hypot(d[:, 0], d[:, 1])
    order = np.argsort(angle)
    turns = 120
    phi = np.linspace(-math.pi, math.pi, turns, endpoint=False)
    radius = np.interp(phi, angle[order], size[order], period=2 * math.pi)
    for _ in range(3):
        radius = (np.roll(radius, 1) + 2 * radius + np.roll(radius, -1)) / 4
    out = []
    for forward in (True, False):
        k = np.linspace(0, 1, 38 if forward else 34)[:, None]
        rho = np.sin(k * math.pi / 2)
        rho = np.maximum(rho, .004)
        soft = radius
        for _ in range(60):
            soft = (np.roll(soft, 1) + 2 * soft + np.roll(soft, -1)) / 4
        r = radius if forward else soft + (radius - soft) * rho ** 6       # 뒤로 갈수록 실루엣의 굴곡을 지운다
        px, py = HAIR_AT[0] + np.cos(phi) * r * rho, HAIR_AT[1] + np.sin(phi) * r * rho
        if forward:
            z = cap_depth(rho) * np.ones_like(px)
        else:
            z = EDGE - 385 * np.cos(k * math.pi / 2) ** .92 * np.ones_like(px)
            z = z + 95 * step(560, 800, py) * step(1.0, .5, rho)          # 목덜미는 덜 튀어나온다
        p, f, g = sheet(place(px, py, z), wrap=True)
        r = np.broadcast_to(2 - k if forward else k, px.shape).ravel() * art.ROUND          # 어안 종이의 자리
        a = np.tile(phi, len(k))
        g = np.stack([.5 + .5 * r * np.cos(a), .5 + .5 * r * np.sin(a)], 1)
        out.append((p, f, g))
    return out, phi, radius


def outline_rows(points, ys, raw=False):
    """다각형을 높이마다 잘라 왼쪽과 오른쪽 끝을 구한다."""
    q = points if raw else art.curve(points, 10)
    a, b = q, np.roll(q, -1, 0)
    rows = []
    for y in ys:
        hit = (a[:, 1] <= y) != (b[:, 1] <= y)
        x = a[hit, 0] + (y - a[hit, 1]) / (b[hit, 1] - a[hit, 1]) * (b[hit, 0] - a[hit, 0])
        rows.append((x.min(), x.max()))
    return np.array(rows)


def strand(points, ys, depth, thick):
    """늘어진 머리 한 묶음: 원본의 실루엣을 옆으로도 도톰하게."""
    ends = outline_rows(points, ys)
    for _ in range(2):
        ends[1:-1] = (ends[:-2] + 2 * ends[1:-1] + ends[2:]) / 4
    x, w = ends.mean(1), np.maximum((ends[:, 1] - ends[:, 0]) / 2, 2)
    d = np.minimum(w * thick, 95)
    z = np.interp(ys, *depth)
    for _ in range(12):                       # 깊이를 바꾸는 곳에서 꺾이지 않게
        z[1:-1] = (z[:-2] + 2 * z[1:-1] + z[2:]) / 4
    return loft([(y, 0, 0, a, b, c, e, e) for y, a, b, c, e in zip(ys, x, w, z, d)], 32)


def puffed(image, corner, cell, depth, fat):
    """손처럼 윤곽이 복잡한 것: 가장자리에서 멀수록 도톰하게 부풀린 앞면과 뒷면."""
    import cv2
    solid = cv2.copyMakeBorder((image[..., 3] > 110).astype(np.uint8), 40, 40, 40, 40, cv2.BORDER_CONSTANT)
    solid[-60:, :] = np.maximum(solid[-60:, :], solid[-41:-40, :])               # 그림 밖으로 이어지는 팔은 잘린 끝을 둥글리지 않는다
    solid[:, -60:] = np.maximum(solid[:, -60:], solid[:, -41:-40])
    far = cv2.GaussianBlur(cv2.distanceTransform(solid, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - solid, cv2.DIST_L2, 5), (0, 0), 1.6)
    h, w = image.shape[:2]
    nx, ny = round(w / cell), round(h / cell)
    x, y = np.meshgrid(np.linspace(-cell, w + cell, nx + 3), np.linspace(-cell, h + cell, ny + 3))
    look = lambda m: cv2.remap(m.astype(np.float32), (x + 40).astype(np.float32), (y + 40).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    gy, gx = np.gradient(far)
    keep_far = look(far)
    for _ in range(4):                       # 가장자리 근처의 점은 윤곽선 위로 옮긴다
        d = look(far)
        move = np.where(keep_far < cell * .35, d - .6, 0)
        size = np.maximum(np.hypot(look(gx), look(gy)), .3)
        x, y = x - look(gx) / size * move, y - look(gy) / size * move
    d = np.maximum(look(far) - 1.2, 0)
    px, py = x + corner[0], y + corner[1]
    puff = np.minimum(np.sqrt(d * fat), fat * 1.25)
    inside = keep_far >= cell * .35
    out = []
    for side in (1, -1):
        p, f, g = sheet(place(px, py, depth(px, py) + side * puff))
        q = np.stack([x.ravel(), y.ravel()], 1)[f].mean(1) + 40
        deep = cv2.remap(far.astype(np.float32), *q.astype(np.float32).T[:, :, None], cv2.INTER_LINEAR)[:, 0]
        # 손가락 사이를 막는 면과, 윤곽으로 옮기다 뒤집히거나 납작해진 면은 버린다
        t = np.stack([x.ravel(), y.ravel()], 1)[f]
        turn = (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 1, 1] - t[:, 0, 1]) * (t[:, 2, 0] - t[:, 0, 0])
        long = np.linalg.norm(t - np.roll(t, 1, 1), axis=2).max(1)
        f = f[(long < cell * 2.6) & (turn * np.sign(np.median(turn)) > 1) & (deep > np.where(inside.ravel()[f].any(1), 0, 2.2))]
        used, f = np.unique(f, return_inverse=True)
        out.append((p[used], f.reshape(-1, 3) if side > 0 else f.reshape(-1, 3)[:, ::-1], g[used]))
    return out


# ───────── 몸 ─────────
def torso():
    ys = np.concatenate([[748, 762, 776], np.arange(790, 1010, 17), np.arange(1010, 1410, 40)]).astype(float)
    left = np.interp(ys, [748, 762, 780, 806, 832, 868, 918, 985, 1080, 1300, 1400], [420, 370, 300, 180, 108, 46, 16, 0, -14, -24, -22])
    right = np.interp(ys, [748, 762, 776, 787, 801, 822, 850, 900, 980, 1030, 1090, 1150, 1280, 1400], [745, 800, 896, 1000, 1062, 1102, 1124, 1153, 1188, 1206, 1230, 1252, 1300, 1344])
    front = np.interp(ys, [748, 800, 870, 1000, 1150, 1250, 1400], [60, 88, 126, 160, 222, 240, 215])
    rear = np.interp(ys, [748, 800, 870, 1000, 1200, 1400], [56, 82, 128, 186, 190, 170])
    rows = np.stack([ys, 0 * ys, 0 * ys, (left + right) / 2, (right - left) / 2, 0 * ys - 95, front, rear], 1)
    lid = rows[:1].copy(); lid[:, 4] = 2; lid[:, 6:] = 2
    base = rows[-1:].copy(); base[:, 4] = 2; base[:, 6:] = 2
    return loft(np.concatenate([lid, rows, base]), 72)


def collar():
    rows = between([(740, 88, -34, 566, 150, -66, 128, 118), (742, 94, -36, 566, 163, -66, 146, 132), (800, 98, -30, 574, 196, -64, 154, 146), (870, 102, -16, 583, 232, -62, 160, 158), (922, 106, 0, 590, 256, -62, 164, 172), (930, 104, 4, 590, 250, -62, 150, 160)], 22)
    return loft(rows, 56)


def neck():
    return loft(between([(560, 0, 0, 588, 160, -100, 96, 90), (700, 40, 0, 578, 176, -92, 104, 96), (790, 80, 0, 568, 168, -76, 124, 112), (850, 90, 0, 568, 160, -72, 124, 112)], 14), 40)


def ear_plate(phi, radius):
    """귀는 머리카락 겉에 얹혀 있다."""
    def at(px, py):
        d = np.stack([px, py], -1) - HAIR_AT
        rho = np.hypot(d[..., 0], d[..., 1]) / np.interp(np.arctan2(d[..., 1], d[..., 0]), phi, radius)
        return cap_depth(np.minimum(rho, .97)) + 12
    return at


def hand_depth(px, py):
    return 246 - 60 * np.clip((px - 800) / 480, 0, 1)


JAWLINE = _jaw()


# ───────── 모으기 ─────────
def normals(p, faces):
    """면의 방향. 앞면과 뒷면이 만나는 곳은 같은 점으로 쳐서 이음매가 보이지 않게 한다."""
    _, same = np.unique(np.round(p, 1), axis=0, return_inverse=True)
    same = same.ravel()
    t = p[faces]
    f = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n = np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(n, same[faces[:, k]], f)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


SKIN, SHADE = (232, 214, 203), (172, 128, 118)


def build(layers: dict) -> dict:
    cap, phi, radius = hair_cap()
    tie = np.array([(332 - HAIR_AT[0]), (690 - HAIR_AT[1])]) / np.interp(math.atan2(690 - HAIR_AT[1], 332 - HAIR_AT[0]), phi, radius)
    layers = dict(layers)
    opaque = lambda im: np.ascontiguousarray(np.dstack([im, np.full(im.shape[:2], 255, np.uint8)]))
    layers["rear"] = (opaque(art.rear_hair(tie)), (0, 0))
    layers["knit"] = (opaque(art.rear_knit()), (0, 0))
    image, corner = layers["hair"]
    y, x = np.mgrid[0:image.shape[0], 0:image.shape[1]] + 0.0
    x, y = x + corner[0] - HAIR_AT[0], y + corner[1] - HAIR_AT[1]
    rim = (np.hypot(x, y) / np.interp(np.arctan2(y, x), phi, radius) > .88) & (y < np.where(x < -215, 325, 280))
    image = image.copy()                      # 앞머리의 테두리에는 틈이 없어야 뒷머리와 이어진다
    image[..., 3] = np.where(rim, 255, image[..., 3])
    layers["hair"] = (image, corner)
    palm, corner = layers["hand"]
    layers["palm"] = (np.dstack([art.inner(palm), palm[..., 3]]), corner)          # 손의 옆면과 뒷면: 먹선을 뺀 살빛
    ear_side, corner_ear = layers["ear"]
    layers["lobe"] = (np.dstack([art.inner(ear_side), ear_side[..., 3]]), corner_ear)
    cheek, corner = layers["face"]
    layers["cheek"] = (np.dstack([art.inner(cheek, 22), cheek[..., 3]]), corner)
    layers["shade"] = (opaque(np.full((4, 4, 3), SHADE, np.uint8)), (0, 0))
    layers["plait"] = art.tidy(layers["tail"])                                     # 뒷면에는 흩어진 가닥을 두지 않는다
    layers["strand"] = (opaque(art.strand_page()), (0, 0))
    left = [(356, 480), (418, 480), (424, 640), (420, 652), (402, 660), (400, 700), (404, 745), (420, 800), (450, 838), (484, 882), (440, 915), (400, 890), (380, 920), (350, 925), (358, 850), (356, 780), (350, 700)]
    right = [(856, 480), (900, 480), (905, 560), (902, 745), (897, 850), (886, 920), (862, 990), (832, 990), (822, 976), (840, 930), (806, 905), (806, 880), (838, 850), (845, 800), (846, 700), (848, 640)]
    face_front, face_under = face()
    body, ring, throat = torso(), collar(), neck()
    tail = strand(art.TAIL, np.concatenate([[682, 690], np.arange(702, 1500, 22), [1512]]).astype(float), ([680, 730, 800, 900, 1050, 1500], [-150, -120, -10, 95, 135, 150]), .72)
    lockl = strand(left, np.arange(490, 920, 15).astype(float), ([480, 640, 760, 920], [-50, -10, 45, 118]), .55)
    lockr = strand(right, np.arange(490, 988, 17).astype(float), ([480, 600, 760, 990], [-75, -28, 40, 128]), .8)
    hand = puffed(*layers["hand"], 10, hand_depth, 46)
    ear = puffed(*layers["ear"], 7, ear_plate(phi, radius), 9)
    # 이름: (표면, 그림, 종류, 외곽선 굵기, 외곽선 색). 종류 0 그림, 1 얼굴, 2 비치는 눈썹, 3 방, 4 단색
    HAIR_INK, KNIT_INK, SKIN_INK = (38, 28, 28), (98, 68, 54), (52, 22, 20)
    surfaces = {
        "neck": ("body", throat[0], "body", SKIN_INK, 0), "nape": ("body", throat[1], SHADE, SKIN_INK, 0),
        "body": ("body", body[0], "body", KNIT_INK, 5), "bodyback": ("body", body[1], "knit", KNIT_INK, 5),
        "collar": ("body", ring[0], "body", KNIT_INK, 3), "collarback": ("body", ring[1], "knit", KNIT_INK, 3),
        "face": ("head", face_front, "face", SKIN_INK, 2), "under": ("head", face_under, SHADE, SKIN_INK, 0),
        "back": ("head", cap[1], "back", HAIR_INK, 4), "hair": ("head", cap[0], "hair", HAIR_INK, 4),
        "tail": ("tail", tail[0], "tail", HAIR_INK, 4), "tailback": ("tail", tail[1], "plait", HAIR_INK, 4),
        "lockl": ("head", lockl[0], "hair", HAIR_INK, 2), "locklback": ("head", lockl[1], "hair", HAIR_INK, 2),
        "lockr": ("head", lockr[0], "hair", HAIR_INK, 2), "lockrback": ("head", lockr[1], "hair", HAIR_INK, 2),
        "ear": ("head", ear[0], "ear", SKIN_INK, 2), "earback": ("head", ear[1], "ear", SKIN_INK, 2),
        "hand": ("arm", hand[0], "hand", SKIN_INK, 3), "handback": ("arm", hand[1], "hand", SKIN_INK, 3),
    }
    pairs = [("neck", "nape"), ("body", "bodyback"), ("collar", "collarback"), ("face", "under"), ("hair", "back"), ("tail", "tailback"), ("lockl", "locklback"), ("lockr", "lockrback"), ("ear", "earback"), ("hand", "handback")]
    parts, start = {}, 0
    shared = {}
    for a, b in pairs:
        (pa, fa, _), (pb, fb, _) = surfaces[a][1], surfaces[b][1]
        # 삼각형이 바깥을 보게 맞춘다
        flip = []
        for p, f in ((pa, fa), (pb, fb)):
            middle = np.concatenate([pa, pb]).mean(0)
            t = p[f]
            flip.append(np.einsum("ij,ij->i", np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), t.mean(1) - middle).sum() < 0)
        fa, fb = fa[:, ::-1] if flip[0] else fa, fb[:, ::-1] if flip[1] else fb
        n = normals(np.concatenate([pa, pb]), np.concatenate([fa, fb + len(pa)]))
        shared[a], shared[b] = (fa, n[:len(pa)]), (fb, n[len(pa):])
    wraps = dict(hair="rear", back="rear", body="knit", bodyback="knit", collar="knit", collarback="knit",
                 tail="strand", tailback="strand", lockl="strand", locklback="strand", lockr="strand", lockrback="strand", hand="palm", handback="palm", ear="lobe", earback="lobe", face="cheek", neck="shade")
    for name, (group, (p, _, g), paint, ink, width) in surfaces.items():
        f, n = shared[name]
        px = np.stack(pixel(p), 1)
        # 원본 그림은 앞에서 비춘 것이라 옆면에서는 늘어난다. 그런 곳은 돌아볼수록 감아 그린 결로 바꾼다(2 는 늘 감은 결)
        wrap = np.zeros((len(p), 3))
        if name in wraps:
            wrap[:, :2] = g
            if wraps[name] in ("palm", "lobe", "cheek", "shade"):
                image, corner = layers[wraps[name]]
                wrap[:, :2] = (px - corner) / [image.shape[1], image.shape[0]]
            elif wraps[name] != "rear":
                wrap[:, 1] = (px[:, 1] - 740) / 640 if wraps[name] == "knit" else px[:, 1] / 700
            wrap[:, 2] = 2 if name.endswith("back") else step(.8, .5, n[:, 2]) * (px[:, 1] > 600) if name == "face" else 1 if name == "neck" else step(.8, .3, n[:, 2])
        image, corner = layers[paint] if isinstance(paint, str) else (np.zeros((1, 1)), 0)
        uv = (px - corner) / [image.shape[1], image.shape[0]]
        if paint in ("rear", "knit"):
            uv = wrap[:, :2].copy()
        parts[name] = dict(group=group, p=p, n=n, faces=f, px=px, uv=uv, wrap=wrap, over=wraps.get(name), paint=paint, ink=ink, width=width, start=start, stop=start + len(p))
        start += len(p)
    chain = np.array([c for c, _ in CHAINS], float)
    for name, part in parts.items():
        if part["group"] == "tail":
            some, reach, base = slice(TAIL_FROM, None), 95, .02
        elif name in ("hair", "back") or name.startswith("lock"):
            some, reach, base = slice(0, TAIL_FROM), 60, .14
        else:
            continue
        q = chain[some]
        t = np.linspace(0, 3, 25)                 # 마디 사이를 잘게 나눠 가장 가까운 자리를 찾는다
        k = np.minimum(t.astype(int), 2)
        f = t - k
        fine = q[:, k] * (1 - f)[None, :, None] + q[:, k + 1] * f[None, :, None]
        d2 = ((part["px"][:, None, None] - fine[None]) ** 2).sum(-1)
        near = d2.argmin(-1)
        w = np.exp(-d2.min(-1) / reach ** 2)
        w = w / (w.sum(1, keepdims=True) + base)
        table = np.zeros((len(w), len(CHAINS), 4))
        rows, cols = np.arange(len(w))[:, None], np.arange(len(q))[None] + (some.start or 0)
        table[rows, cols, k[near]] += w * (1 - f[near])
        table[rows, cols, k[near] + 1] += w * f[near]
        table[:, :, 0] = 0
        if name in ("hair", "back"):              # 뒤통수는 움직이지 않는다
            table *= step(EDGE - 5, EDGE + 60, part["p"][:, 2])[:, None, None]
        part["weights"] = table.reshape(len(w), -1)
    z = np.zeros(chain.shape[:2]) + [90, 110, 90, 140]
    z[TAIL_FROM:] = [-130, 90, 135, 150]
    return dict(parts=parts, chains=place(chain[..., 0], chain[..., 1], z), stiff=np.array([s for _, s in CHAINS]), layers=layers, count=start)


def source(given: str | None, cache: Path) -> np.ndarray:
    """기준 그림. 저장소에는 그림을 넣지 않는다: 이 컴퓨터의 사진 폴더에서 찾고, 없으면 공개된 표지를 한 번 내려받는다."""
    import cv2
    tail = "/".join(ADDRESS.split("/")[-4:])
    places = [Path(given)] if given else [cache / "01.jpg", Path.home() / "miro-media/character-images" / tail]
    data = next((p.read_bytes() for p in places if p.is_file()), None)
    if data is None:
        if given:
            raise SystemExit("그림을 찾지 못했습니다: " + given)
        print("기준 그림을 내려받는 중 (한 번만)…", flush=True)
        try:
            with urllib.request.urlopen(urllib.request.Request(ADDRESS, headers={"User-Agent": "character3d"}), timeout=30) as r:
                data = r.read()
        except OSError as e:
            raise SystemExit("그림을 내려받지 못했습니다(%s). --art 로 01.jpg 의 위치를 알려 주세요." % e)
        (cache / "01.jpg").write_bytes(data)
    if hashlib.sha256(data).hexdigest() != KNOWN:
        print("알림: 기준 그림이 좌표를 잰 그림과 다릅니다. 부위가 어긋날 수 있습니다.", flush=True)
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise SystemExit("그림 파일을 읽지 못했습니다.")
    return np.ascontiguousarray(image[:, :, ::-1])


def load(given: str | None = None) -> dict:
    cache = Path(__file__).resolve().parents[1] / ".cache"
    cache.mkdir(exist_ok=True)
    image = source(given, cache)
    key = hashlib.sha256(image.tobytes() + Path(art.__file__).read_bytes()).hexdigest()[:16]
    file = cache / ("layers-%s.npz" % key)
    if file.exists():
        with np.load(file) as f:
            layers = {k[2:]: (f[k], tuple(int(v) for v in f["c_" + k[2:]])) for k in f.files if k.startswith("i_")}
    else:
        print("그림을 부위별로 나누는 중 (한 번만)…", flush=True)
        layers = art.split(image)
        for old in cache.glob("layers-*.npz"):
            old.unlink()
        np.savez_compressed(file, **{"i_" + k: v[0] for k, v in layers.items()}, **{"c_" + k: np.array(v[1]) for k, v in layers.items()})
    return build(layers)
