"""그림(텍스처). 모두 코드로 그린다. 색은 원본 그림에서 재서 맞췄다."""
from __future__ import annotations

import cv2
import numpy as np

from .head import EYE_Y, K, UP
from .mesh import spline, step

SKIN = np.array([243, 224, 211.0])


def noise(h, w, sx, sy, seed):
    r = np.random.default_rng(seed)
    fx, fy = np.fft.rfftfreq(w), np.fft.fftfreq(h)[:, None]
    soft = np.exp(-2 * np.pi ** 2 * ((fx * sx) ** 2 + (fy * sy) ** 2))                 # 양끝이 이어지게 주파수에서 흐린다
    a = np.fft.irfft2(np.fft.rfft2(r.normal(0, 1, (h, w))) * soft, (h, w))
    return a / a.std()


def places(uv, f, p, size):
    """그림의 칸마다 얼굴의 어느 자리인지."""
    out = np.full((size, size, 3), np.nan, np.float32)
    q = uv[f] * size - .5
    for tri, at in zip(q, p[f]):
        lo, hi = np.floor(tri.min(0) - 2).astype(int), np.ceil(tri.max(0) + 2).astype(int)
        lo, hi = np.maximum(lo, 0), np.minimum(hi, size - 1)
        if (hi < lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        a, b, c = tri
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
        w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
        edge = 1.6 / max(1.0, abs(det) ** .5)
        hit = (v > -edge) & (w > -edge) & (v + w < 1 + edge)
        here = at[0] + v[..., None] * (at[1] - at[0]) + w[..., None] * (at[2] - at[0])
        box = out[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        solid = (v >= 0) & (w >= 0) & (v + w <= 1)
        use = hit & (solid | np.isnan(box[..., 0]))
        box[use] = here[use]
    return out


def mix(image, color, k):
    k = np.clip(k, 0, 1)[..., None]
    return image * (1 - k) + np.asarray(color, float) * k


def near(a, b, line):
    """(a, b) 에서 꺾은선까지의 거리."""
    out = np.full(a.shape, 1e9)
    line = np.asarray(line, float)
    lo, hi = line.min(0) - 50, line.max(0) + 50                    # 멀리 떨어진 곳은 재지 않는다
    pick = (a > lo[0]) & (a < hi[0]) & (b > lo[1]) & (b < hi[1])
    a, b = a[pick], b[pick]
    d = np.full(a.shape, 1e9)
    for p, q in zip(line[:-1], line[1:]):
        v = q - p
        t = np.clip(((a - p[0]) * v[0] + (b - p[1]) * v[1]) / (v @ v), 0, 1)
        d = np.minimum(d, np.hypot(a - p[0] - t * v[0], b - p[1] - t * v[1]))
    out[pick] = d
    return out


def face(part, ear, size=2048):
    at = places(part["uv"], part["f"], part["p"], size)
    empty = np.isnan(at[..., 0])
    at = np.nan_to_num(at)
    x, b, z = at[..., 0] / K, (EYE_Y - at[..., 1]) / K, at[..., 2]
    a = np.abs(x)
    im = np.broadcast_to(SKIN, (size, size, 3)).copy()
    front = step(-.01, .03, z)
    im = mix(im, (246, 231, 221), .8 * np.exp(-((a) / 90) ** 2 - ((b + 170) / 110) ** 2) * front)
    # 홍조: 넓게 번지고, 원본처럼 가는 빗금이 겹친다
    cheek = np.exp(-((a - 152) / 72) ** 2 - ((b - 92) / 46) ** 2) * front
    im = mix(im, (232, 150, 132), .62 * cheek)
    slant = a - (b - 90) * .10
    hatch = np.exp(-(((slant % 13) - 6.5) / 1.1) ** 2) * step(92, 100, slant) * step(214, 204, slant) * step(44, 58, b) * step(150, 128, b) * (.6 + .4 * np.sin(slant * 3.1))
    im = mix(im, (205, 98, 84), .50 * hatch * front)
    # 눈두덩과 눈꼬리의 붉은 기, 쌍꺼풀
    lid = spline(UP, 30)
    d = near(a, b, lid)
    above = b < np.interp(a, lid[:, 0], lid[:, 1]) + 3
    im = mix(im, (190, 104, 88), .75 * np.exp(-(d / 13) ** 2) * above * front)
    im = mix(im, (222, 160, 142), .45 * np.exp(-((a - 205) / 44) ** 2 - ((b - 6) / 26) ** 2) * front)
    fold = near(a, b, spline([(66, 10), (84, -8), (112, -20), (146, -24), (182, -20), (212, -8)], 30))
    im = mix(im, (176, 104, 92), .72 * np.exp(-(fold / 2.0) ** 2) * front)
    im = mix(im, (226, 186, 170), .5 * np.exp(-((a - 60) / 26) ** 2 - ((b + 26) / 40) ** 2) * front)
    low = near(a, b, spline([(84, 31), (133, 27), (190, 29), (212, 18)], 20))
    im = mix(im, (212, 140, 122), .45 * np.exp(-(low / 7) ** 2) * front)
    # 코: 그늘 한 덩이와 짧은 선
    im = mix(im, (214, 166, 150), .60 * np.exp(-((x + 9) / 13) ** 2 - ((b - 96) / 17) ** 2) * front)
    im = mix(im, (112, 62, 54), .85 * np.exp(-(near(x, b, [(-7, 104), (-3, 113), (2, 118)]) / 1.8) ** 2) * front)
    im = mix(im, (150, 92, 80), .5 * np.exp(-(near(a, b, [(9, 121), (15, 118)]) / 1.8) ** 2) * front)
    # 입술: 입의 선, 아랫입술의 살구빛과 윤기
    lipline = 212 + 4 * (1 - np.minimum(a / 52, 1) ** 2.2)
    im = mix(im, (226, 158, 142), .62 * step(48, 26, a) * step(236, 224, b) * step(214, 219, b) * front)
    im = mix(im, (224, 160, 146), .28 * step(46, 20, a) * step(205, 211, b) * step(218, 214, b) * front)
    im = mix(im, (255, 244, 236), .75 * np.exp(-((x + 6) / 15) ** 2 - ((b - 226) / 2.6) ** 2) * front)
    im = mix(im, (92, 38, 34), .92 * np.exp(-((b - lipline) / 2.0) ** 2) * step(56, 47, a) * front)
    im = mix(im, (70, 28, 26), .8 * np.exp(-((a - 53) / 4.5) ** 2 - ((b - 210.5) / 3.6) ** 2) * front)
    im = mix(im, (214, 172, 156), .5 * np.exp(-(a / 34) ** 2 - ((b - 252) / 9) ** 2) * front)
    # 왼눈 밑의 점
    im = mix(im, (38, 22, 20), step(6.2, 4.4, np.hypot(x - 190, b - 53)) * front)
    # 턱 아래와 귀
    im = mix(im, (224, 184, 168), .7 * step(.045, .0, z) * step(150, 260, b))
    if ear is not None:
        im = mix(im, (228, 170, 152), .55 * ear(x, b, z))
    for _ in range(6):                                            # 빈 곳은 둘레의 색으로 채워 이음매가 비치지 않게
        fill = cv2.blur(np.where(empty[..., None], 0, im).astype(np.float32), (9, 9))
        n = cv2.blur((~empty).astype(np.float32), (9, 9))
        new = empty & (n > .01)
        im[new] = fill[new] / n[new][:, None]
        empty = empty & ~new
    return im


def skin(size=64):
    return np.broadcast_to(SKIN - [2, 5, 7], (size, size, 3)).copy()


def solid(im, alpha=255):
    a = np.broadcast_to(np.asarray(alpha, float), im.shape[:2])
    return np.clip(np.dstack([im, a]), 0, 255).astype(np.uint8)


def iris(size=512):
    y, x = np.mgrid[0:size, 0:size] / (size - 1) * 2 - 1
    r, t = np.hypot(x, y), np.arctan2(y, x)
    im = np.empty((size, size, 3))
    im[:] = (112, 66, 44)
    ray = .5 + .5 * np.sin(t * 34 + 3 * np.sin(t * 5)) * step(.3, .8, r)
    im = mix(im, (164, 104, 70), step(-.1, .9, y) * step(.98, .6, r) * (.45 + .4 * ray))
    im = mix(im, (40, 20, 16), step(.35, -.75, y) * .85)
    im = mix(im, (24, 11, 10), step(.40, .33, r))
    im = mix(im, (30, 14, 12), step(.84, .97, r))
    im = mix(im, (255, 250, 244), step(.17, .13, np.hypot((x + .30), (y + .16) * 1.15)))
    im = mix(im, (232, 190, 160), .8 * step(.10, .07, np.hypot(x - .34, y - .42)))
    return solid(im)


def lash(w=512, h=64):
    y, x = np.mgrid[0:h, 0:w]
    x, y = x / (w - 1), y / (h - 1)
    top = .96 - .10 * np.abs(np.sin(x * 60)) * step(.35, .8, x)
    a = step(top, top - .10, y) * step(0, .03, x)
    im = np.empty((h, w, 3))
    im[:] = (30, 14, 14)
    im = mix(im, (112, 48, 38), step(.80, 1.0, y) * .9)
    return solid(im, a * 255)


def under(w=256, h=32):
    y, x = np.mgrid[0:h, 0:w]
    x, y = x / (w - 1), y / (h - 1)
    im = np.empty((h, w, 3))
    im[:] = (120, 54, 44)
    tick = np.exp(-(((x * 26) % 1 - .5) / .22) ** 2) * step(.45, .8, x)
    return solid(im, 255 * np.clip(step(.45, .1, y) * step(.0, .5, x) * .85 + tick * step(1, .6, y) * .8, 0, 1))


def brow(w=512, h=64):
    y, x = np.mgrid[0:h, 0:w]
    x, y = x / (w - 1), y / (h - 1)
    im = np.empty((h, w, 3))
    im[:] = (66, 50, 49)
    hair = noise(h, w, 9, .8, 5)
    im = im + hair[..., None] * 7
    edge = step(0, .20, y + hair * .03) * step(1, .80, y + hair * .03)
    return solid(im, 255 * np.clip(edge * step(0, .035, x) * (1 - .55 * step(.72, 1, x)), 0, 1))


def hair(w=512, h=1024):
    y, x = np.mgrid[0:h, 0:w]
    fine, broad = noise(h, w, 1.1, 160, 1), noise(h, w, 7, 220, 2)
    im = np.empty((h, w, 3))
    im[:] = (74, 60, 61)
    im = im * (1 + .10 * fine + .13 * broad)[..., None]
    line = noise(h, w, 1.6, 260, 9)
    im = mix(im, (34, 25, 28), .65 * step(1.5, 2.3, line))
    im = mix(im, (112, 93, 92), .35 * step(1.6, 2.4, -line))
    im = mix(im, (40, 31, 34), .55 * step(.16, .0, y / h) + .35 * step(.8, 1.0, y / h))
    return solid(im)


def relief(height, deep):
    """높낮이를 결 그림(법선)으로."""
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * deep
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * deep
    n = np.dstack([-gx, -gy, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return solid(n * 127.5 + 127.5)


def rib(size=256):
    x = np.arange(size) / size
    a = np.abs(np.sin(x * np.pi * 4)) ** .7
    y = np.arange(size)[:, None] / size
    return relief(np.broadcast_to(a, (size, size)) * (1 + .03 * np.sin(y * 2 * np.pi * 16)), 9)


def weave(size=256):
    y, x = np.mgrid[0:size, 0:size] / size
    n = 14
    v = np.abs(((x * n) % 1) - .5) * 2
    return relief(np.sin((y * n + v * .6) * 2 * np.pi) * .5 * (1 - v * .3) + (1 - v ** 2), 1.6)


def knit(size=512):
    im = np.empty((size, size, 3))
    im[:] = (214, 205, 193)
    return solid(im + noise(size, size, 1.2, 1.2, 3)[..., None] * 1.6 + noise(size, size, 40, 40, 4)[..., None] * 1.8)


def skirt(size=256):
    im = np.empty((size, size, 3))
    im[:] = (40, 38, 40)
    return solid(im + noise(size, size, 1, 1, 6)[..., None] * 2)


def teeth(w=256, h=128):
    y, x = np.mgrid[0:h, 0:w]
    im = np.empty((h, w, 3))
    im[:] = (252, 248, 243)
    gap = np.abs(((x / w * 12) % 1) - .5) * 2
    im = mix(im, (214, 204, 198), .35 * step(.90, 1.0, gap))
    im = mix(im, (232, 160, 150), step(.10, .0, (y / h * 2) % 1) * (y < h / 2))
    return solid(im)


def inside(w=64, h=128):
    y = (np.arange(h) / h)[:, None] * np.ones((1, w))
    im = np.empty((h, w, 3))
    im[:] = (196, 108, 96)
    im = mix(im, (92, 26, 28), step(.0, .20, y))
    return solid(mix(im, (46, 12, 16), step(.2, .7, y)))


def floor(size=512):
    y, x = np.mgrid[0:size, 0:size] / size
    im = np.empty((size, size, 3))
    im[:] = (142, 104, 76)
    im = im * (1 + .05 * noise(size, size, 60, 2, 8))[..., None]
    im = mix(im, (84, 58, 42), step(.985, .995, (y * 6) % 1))
    return solid(im)


def room(w=2048, h=512):
    """초점이 나간 거실. 원본의 등불, 커튼, 소파에서 색을 가져왔다. 가로로 한 바퀴 이어진다."""
    y, x = np.mgrid[0:h, 0:w]
    u, v = x / w, y / h                                          # v: 0 천장, 약 .85 바닥 선
    im = np.empty((h, w, 3))
    im[:] = (74, 56, 46)
    im = mix(im, (52, 38, 32), step(.5, 0, v))
    fold = .5 + .5 * np.sin(u * 2 * np.pi * 46 + 1.5 * np.sin(u * 2 * np.pi * 7))
    curtain = np.clip(step(.40, .42, u) * step(.62, .60, u) + step(.90, .92, u) + step(.10, .08, u), 0, 1) * step(.86, .84, v)
    im = mix(im, np.stack([34 + 30 * fold, 27 + 23 * fold, 26 + 20 * fold], -1), curtain)
    for a, b, top, base, color in ((.17, .33, .66, .92, (168, 148, 126)), (.66, .84, .64, .92, (150, 128, 108)), (.44, .57, .60, .92, (92, 62, 44))):
        im = mix(im, np.array(color) * (1.08 - .35 * v[..., None]), step(a, a + .008, u) * step(b, b - .008, u) * step(top, top + .02, v) * step(base, base - .02, v))
    im = mix(im, (58, 40, 30), step(.85, .87, v))
    glow = np.zeros((h, w, 3))
    for a, b, big in ((.13, .52, 1.0), (.37, .50, 1.1), (.63, .52, 1.0), (.87, .50, 1.1)):
        d = np.minimum(np.abs(u - a), 1 - np.abs(u - a)) * w
        e = (v - b) * h
        shade = step(26 * big + e * .34 + 4, 26 * big + e * .34, d) * step(-34 * big, -31 * big, e) * step(34 * big, 31 * big, e)
        im = mix(im, (255, 226, 170), shade)
        im = mix(im, (120, 92, 66), step(4, 2, d) * step(34, 38, e) * step(.80, .78, v))
        glow += (np.exp(-(d / 150) ** 2 - (e / 120) ** 2) * .55)[..., None] * np.array([150, 104, 58])
    im = np.clip(im + glow, 0, 255)
    big = np.concatenate([im[:, -128:], im, im[:, :128]], 1).astype(np.float32)
    return solid(cv2.GaussianBlur(big, (0, 0), 5.5)[:, 128:-128] * .92)


def everything(head_part, ear=None):
    return dict(face=solid(face(head_part, ear)), skin=solid(skin()), iris=iris(), lash=lash(), under=under(), brow=brow(), hair=hair(), rib=rib(), weave=weave(), knit=knit(), skirt=skirt(),
                teeth=teeth(), inside=inside(), floor=floor(), room=room(), white=solid(np.broadcast_to(np.array([247., 241, 237]), (16, 16, 3)).copy()), plain=np.full((8, 8, 4), 255, np.uint8))
