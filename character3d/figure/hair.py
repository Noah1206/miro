"""머리카락. 납작한 렌즈 모양의 가닥 묶음을 두피 위로 빗어 넘기고, 낮게 옆으로 묶는다.

가운데 가르마, 양쪽 앞머리, 그녀의 오른쪽 어깨 앞으로 내려온 묶은 머리는 원본 그림에서 자리를 쟀다. 뒤통수의 결은 추정이다.
"""
from __future__ import annotations

import numpy as np

from .head import at
from .mesh import grid, spline, step, unit

MIDDLE = np.array([0, 1.528, -.020])
SIZE = np.array([.0935, .1225, .1130])
TIE = np.array([-.066, 1.412, -.062])          # 묶은 자리: 그녀의 오른쪽 귀 아래 뒤


# 묶은 머리가 흐르는 길: 매듭에서 어깨 앞으로 넘어와 가슴 옆으로 내려온다
FALL = [TIE, [-.094, 1.375, -.048], [-.118, 1.328, .010], [-.130, 1.272, .078], [-.138, 1.205, .118], [-.142, 1.130, .122], [-.140, 1.060, .108], [-.130, .985, .098]]
TAIL = spline(FALL, 60)[np.linspace(0, 59, 7).astype(int)][:6]


def shell(d, more=0.0):
    """머리 덩어리의 겉. d 는 가운데에서 본 방향. 아래로 갈수록 목덜미로 좁아진다."""
    d = unit(np.asarray(d, float))
    p = MIDDLE + d * (SIZE + more)
    low = step(.0, -1.0, d[..., 1])[..., None]
    return p + low * np.array([0, .012, .012]) * step(.3, -.6, d[..., 2])[..., None]


def lock(path, wide, thick, out, n=26, turns=10, twist=0.0, tip=.02, wave=0.0, seed=0):
    """가닥 묶음 하나. path 를 따라 렌즈 모양 단면을 늘어놓는다. out 은 바깥을 보는 방향(점마다)."""
    c = spline(path, n)
    s = np.linspace(0, 1, n)
    o = np.stack([np.interp(s, np.linspace(0, 1, len(out)), np.asarray(out, float)[:, k]) for k in range(3)], 1)
    d = unit(np.gradient(c, axis=0))
    side = unit(np.cross(d, o))
    o = np.cross(side, d)
    if twist:
        a = twist * s
        side, o = side * np.cos(a)[:, None] + o * np.sin(a)[:, None], o * np.cos(a)[:, None] - side * np.sin(a)[:, None]
    if wave:
        r = np.random.default_rng(seed)
        c = c + side * (wave * np.sin(s * r.uniform(5, 8) + r.uniform(0, 6)) * s)[:, None]
    w = np.interp(s, np.linspace(0, 1, len(wide)), wide) / 2
    h = np.interp(s, np.linspace(0, 1, len(thick)), thick) / 2
    a = np.linspace(0, 2 * np.pi, turns, endpoint=False)
    x, y = np.cos(a), np.sin(a)
    y = np.sign(y) * np.abs(y) ** .8 * np.where(y < 0, .45, 1.0)
    p = c[:, None] + side[:, None] * (w[:, None] * x)[..., None] + o[:, None] * (h[:, None] * y)[..., None]
    u = np.concatenate([(x + 1) / 2])
    r = np.random.default_rng(seed + 100).uniform(0, 1)
    uv = np.stack([np.broadcast_to(u * .22 + r, (n, turns)), np.broadcast_to(s[:, None], (n, turns))], -1)
    return dict(p=p.reshape(-1, 3), f=grid(p, True), uv=uv.reshape(-1, 2), s=np.repeat(s, turns), m={}, line=(c, side, o, w, h))


def over(points, more=.004):
    """방향으로 적은 길을 머리 겉면의 길로."""
    d = unit(np.asarray(points, float))
    q = unit(spline(d, 12))
    return shell(q, more), q


def gather(path, d):
    """길의 끝을 묶은 자리로 모은다."""
    far = np.linalg.norm(path - TIE, axis=1)
    return np.concatenate([path[far > .022], TIE[None] + unit(path[-1:] - TIE) * .010, TIE[None]]), np.concatenate([d[far > .022], d[-1:], d[-1:]])


def cap():
    """두피를 덮는 속머리. 이마의 머리선에서 목덜미까지 막힌 껍질."""
    phi = np.linspace(-np.pi, np.pi, 72, endpoint=False)                       # 0 이 얼굴 쪽
    # 머리선까지의 각도(정수리에서): 이마는 M 자, 관자놀이와 귀 앞으로 내려간다
    front = np.abs(phi)
    end = np.interp(front, [0, .10, .35, .62, .95, 1.25, 1.55, 1.9, 2.4, np.pi], [.98, .96, 1.02, 1.22, 1.52, 1.80, 1.95, 2.25, 2.50, 2.55])
    rows = []
    for k in np.linspace(0, 1, 26):
        t = end * k
        d = np.stack([np.sin(t) * np.sin(phi), np.cos(t), np.sin(t) * np.cos(phi)], -1)
        rows.append(shell(d, -.001 - .009 * step(.85, 1.0, k)))
    p = np.stack(rows)
    uv = np.stack(np.meshgrid(np.linspace(0, 6, 72), np.linspace(0, 1, 26)), -1)
    return dict(p=p.reshape(-1, 3), f=grid(p, True), uv=uv.reshape(-1, 2), s=np.zeros(p.shape[0] * 72), m={}, bone="head", color=(.62, .60, .60))


def build(face):
    out = {"cap": dict(cap(), chain=None)}
    r = np.random.default_rng(7)
    tie = unit((TIE - MIDDLE) / SIZE)
    k = 0
    # 정수리의 가르마에서 양옆으로 빗어 내려 뒤로 모이는 묶음들
    for side in (-1, 1):
        starts = np.linspace(0, 1, 13)
        for i, v in enumerate(starts):
            a = np.interp(v, [0, .5, 1], [.80, .10, -.95])                       # 가르마 위의 자리: 앞 이마에서 뒤통수로
            s = np.array([side * .004, np.cos(a), np.sin(a)])
            drop = np.interp(v, [0, .5, 1], [-.02, .22, .10])                   # 옆에서 지나는 높이
            ahead = np.interp(v, [0, .25, .5, 1], [.40, .10, -.30, -.80])
            m1 = np.array([side * .72, .72 - v * .12, np.interp(v, [0, .5, 1], [.62, .05, -.62])])
            m2 = np.array([side * 1.0, drop, ahead])
            if side < 0:
                m3 = np.array([-.92, -.45 - .12 * (1 - v), -.30 - .45 * v])
                pts = [s, m1, m2, m3, tie + [0, .12, 0]]
            else:
                m3 = np.array([.72, -.52 - .16 * (1 - v), -.42 - .30 * v])
                m4 = np.array([.05, -.80 - .1 * (1 - v), -.72])
                pts = [s, m1, m2, m3, m4, tie + [0, .06, 0]]
            path, d = over(pts, .001 + .004 * (i % 2) + .003 * (1 - v))
            path, d = gather(path, d)
            width = .040 if side < 0 else .043
            out["comb%d" % k] = dict(lock(path, [.028, width * 1.05, width * 1.15, width * 1.05, .018], [.003, .012, .016, .014, .010], d, n=34, seed=k), bone="head")
            k += 1
    # 뒤통수: 정수리에서 부챗살처럼 퍼져 내려와 묶은 자리로 모인다
    for i in range(12):
        v = i / 11 * 2 - 1
        pts = [np.array([v * .16, .93, -.36 - .06 * (1 - v * v)]), np.array([v * .62, .55, -.80]), np.array([v * .84 - .02, .02, -.74 - .1 * (1 - v * v)]), np.array([v * .62 - .16, -.50, -.72]), tie + [.04, .05, -.05]]
        path, d = over(pts, .005 + .002 * (i % 2))
        path, d = gather(path, d)
        out["back%d" % i] = dict(lock(path, [.022, .036, .038, .030, .014], [.004, .012, .015, .013, .010], d, n=34, seed=200 + i), bone="head")
    # 목덜미를 덮는 짧은 묶음
    for side in (-1, 1):
        for i in range(4):
            v = i / 3
            pts = [np.array([side * .95, -.10 - .1 * v, -.05 - .55 * v]), np.array([side * (.80 - .3 * v), -.62, -.25 - .45 * v])]
            pts += [np.array([.1, -.95, -.55])] if side > 0 else []
            path, d = over(pts + [tie + [0, .02, 0]], .001)
            path, d = gather(path, d)
            out["nape%d" % k] = dict(lock(path, [.030, .046, .044, .020], [.006, .014, .014, .010], d, n=24, seed=k), bone="head")
            k += 1
    # 앞머리: 이마의 가르마에서 얼굴 옆으로 흘러내린다
    def curtain(points, wide, thick, seed, n=34, out_z=.9):
        q = np.array(points, float)
        xy = at(q[:, 0], q[:, 1])
        # 이마 위에서는 머리 덩어리와 이마에 붙여 놓고, 눈 아래로는 적어 둔 깊이를 따른다
        x, y = xy[:, 0] / SIZE[0], (xy[:, 1] - MIDDLE[1]) / SIZE[1]
        top = MIDDLE[2] + SIZE[2] * np.sqrt(np.maximum(1 - x ** 2 - y ** 2, 0)) + .004
        brow = np.array([face.z(np.clip(v, [-.055, 1.4], [.055, 1.585])[None])[0] for v in xy]) + .008 - np.maximum(xy[:, 1] - 1.585, 0) * .8
        k = step(-60, -190, q[:, 1])
        z = q[:, 2] * (1 - k) + np.maximum(top, np.where(xy[:, 1] < 1.60, brow, -1)) * k
        p = np.concatenate([xy, z[:, None]], 1)
        o = unit(np.stack([q[:, 0] / 230, np.full(len(q), .12), np.full(len(q), out_z)], 1))
        o = unit(o * (1 - k)[:, None] + unit((p - MIDDLE) / SIZE ** 2) * k[:, None])               # 머리 위에서는 두피에 눕힌다
        part = lock(p, wide, thick, o, n=n, seed=seed, wave=.002)
        # 물리의 마디: 귀 높이부터 끝까지 네 마디
        c = spline(p, 60)
        i = int(np.argmin(np.abs(c[:, 1] - 1.515)))
        joints = c[np.linspace(i, 59, 5).astype(int)][:4]
        return dict(part, chain=joints, at=np.clip((part["s"] * 59 - i) / (59 - i) * 4, 0, 4))
    left = [("lockA", [(-3, -405, .072), (-98, -352, .088), (-196, -225, .088), (-256, -80, .068), (-278, 60, .052), (-275, 200, .045), (-262, 330, .046), (-238, 430, .052)], [.020, .050, .050, .040, .030, .024, .016, .001]),
            ("lockB", [(-3, -392, .076), (-92, -345, .094), (-176, -225, .096), (-232, -90, .080), (-262, 20, .062), (-262, 130, .058), (-246, 250, .056), (-216, 345, .060)], [.012, .030, .032, .026, .020, .016, .010, .001]),
            ("lockC", [(-3, -432, .066), (-90, -370, .088), (-190, -240, .078), (-262, -80, .052), (-296, 60, .030), (-300, 180, .020), (-292, 300, .022)], [.022, .048, .052, .044, .032, .022, .001])]
    right = [("lockD", [(3, -405, .072), (98, -352, .088), (196, -225, .088), (258, -80, .068), (282, 60, .054), (284, 200, .050), (290, 330, .052), (278, 450, .062), (250, 560, .078)], [.020, .050, .050, .042, .034, .030, .024, .016, .001]),
             ("lockE", [(3, -392, .076), (92, -345, .094), (174, -225, .096), (232, -90, .080), (264, 20, .064), (270, 130, .062), (268, 260, .062), (262, 390, .068), (232, 480, .078)], [.012, .030, .032, .026, .021, .018, .014, .009, .001]),
             ("lockF", [(3, -432, .066), (92, -370, .088), (194, -240, .078), (266, -80, .052), (300, 60, .032), (308, 200, .024), (300, 340, .028), (290, 440, .036)], [.022, .048, .052, .044, .034, .026, .014, .001])]
    for j, (name, pts, wide) in enumerate(left + right):
        out[name] = curtain(pts, wide, [w * .34 + .001 for w in wide], 50 + j)
    # 묶은 머리: 매듭에서 어깨 앞으로 내려와 가슴 옆에서 끝난다
    main = np.array(FALL)
    for j in range(11):
        a = j * 2.4
        far = 0 if j == 0 else .30 + .70 * (j / 10) ** .5
        d = np.array([np.cos(a), np.sin(a) * .35, np.sin(a)]) * far
        spread = np.array([.004, .014, .020, .022, .021, .018, .013, .010])[:, None]
        path = main + d * spread + r.normal(0, .0015, main.shape)
        cut = r.uniform(.86, 1.0) if j else 1.0
        path = spline(path, 30)[:max(8, int(30 * cut))]
        o = np.tile(unit(d * [1, .2, 1] + [-.25, .1, .9]), (4, 1)) if j else np.tile([-.3, .1, .9], (4, 1))
        w = .034 if j == 0 else r.uniform(.022, .032)
        out["tail%d" % j] = dict(lock(path, [w * .45, w, w * 1.15, w, w * .75, .001], [w * .4, w * .62, w * .7, w * .6, w * .4, .001], o, n=36, seed=80 + j, wave=.003), bone="head", chain=TAIL)
        out["tail%d" % j]["at"] = np.interp(out["tail%d" % j]["s"] * len(path) / 30, np.linspace(0, 1, len(main)), np.linspace(0, 6, len(main)))
    # 머리끈
    t = np.linspace(0, 2 * np.pi, 20, endpoint=False)
    axis = unit(main[1] - main[0])
    x = unit(np.cross(axis, [0, 0, 1]))
    y = np.cross(axis, x)
    rows = []
    for h, rad in ((-.010, .010), (-.009, .0185), (-.003, .021), (.003, .021), (.009, .0185), (.010, .010)):
        rows.append(TIE + axis * (.010 + h) + rad * (np.cos(t)[:, None] * x + np.sin(t)[:, None] * y))
    p = np.stack(rows)
    out["tie"] = dict(p=p.reshape(-1, 3), f=grid(p, True), uv=np.zeros((120, 2)), s=np.zeros(120), m={}, bone="head", art="plain", kind=1, color=(.03, .03, .035))
    for part in out.values():
        part.setdefault("art", "hair")
        part.setdefault("kind", 2)
    return out


