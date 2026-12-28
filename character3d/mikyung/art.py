"""원본 그림 한 장을 부위별 레이어로 나눈다. Live2D 에서 그림을 나누는 단계에 해당한다.

좌표는 모두 원본(1248×1824)의 픽셀이다. 그림을 확대해 짚은 값이라, 다른 그림을 쓰려면 이 파일의 외곽선부터 다시 짚어야 한다.
다른 부위에 가려 원본에 없는 곳(손가락 뒤의 입, 앞머리 밑의 이마, 손 뒤의 니트)은 둘레의 색으로 메우고 선을 이어 그린다.
"""
from __future__ import annotations

import math

import cv2
import numpy as np

W, H = 1248, 1824
TOP, SIDE = 90, 120             # 원본에서 잘린 정수리와 소매를 이어 그리려고 더하는 폭
ROLL = math.radians(16.8)       # 원본에서 고개가 기운 각도
INK = (44, 20, 18)              # 외곽선 색

# ───────── 외곽선 ─────────
JAW = [(396, 640), (399, 668), (420, 697), (440, 720), (460, 744), (480, 766), (500, 787), (520, 807), (534, 820), (546, 825), (560, 821), (590, 811), (625, 799), (672, 780),
       (700, 767), (740, 745), (762, 727), (786, 702), (806, 677), (826, 647), (841, 622), (854, 600)]
RIM = [(x + 5 * (x - 610) / max(1.0, math.hypot(x - 610, y - 560)), y + 5 * (y - 560) / max(1.0, math.hypot(x - 610, y - 560))) for x, y in JAW]      # 턱선의 굵기까지 담는다
FACE = RIM + [(876, 560), (892, 450), (888, 300), (840, 185), (740, 122), (640, 112), (520, 142), (430, 232), (384, 350), (376, 480), (384, 580)]
HAIR = [(330, 702), (306, 690), (286, 682), (262, 662), (236, 642), (218, 622), (208, 592), (206, 560), (201, 527), (184, 497), (176, 470), (186, 438), (202, 412), (219, 392), (232, 358), (242, 328),
        (254, 298), (271, 262), (286, 222), (306, 187), (336, 147), (361, 112), (386, 82), (411, 57), (437, 35), (467, 15), (498, -2), (545, -26), (600, -45), (664, -53), (728, -45), (783, -26), (830, -2),
        (863, 17), (889, 42), (914, 77), (934, 112), (950, 148), (965, 188), (975, 228), (984, 270), (990, 320), (993, 370), (992, 430), (987, 490), (979, 532), (965, 577), (950, 610), (937, 680), (900, 745),
        (897, 850), (886, 920), (862, 988), (832, 990), (820, 976), (846, 930), (800, 905), (803, 880), (838, 850), (845, 800), (846, 700), (848, 640), (852, 600), (853, 560), (852, 512),
        (836, 496), (822, 455), (816, 400), (815, 330), (814, 270), (806, 246), (792, 228), (772, 208), (752, 200), (738, 200), (716, 190), (698, 181), (668, 178), (654, 186), (634, 206), (614, 240), (594, 276), (584, 312),
        (566, 345), (548, 378), (520, 402), (480, 412), (440, 408), (416, 404), (415, 432), (407, 500), (402, 560), (424, 640), (420, 652), (402, 640), (400, 700), (404, 745), (420, 800), (450, 838), (484, 882), (440, 915), (400, 890), (380, 920), (350, 925), (364, 850), (366, 780), (346, 720)]
BACK = [(700, 600), (850, 560), (872, 600), (866, 720), (852, 766), (800, 772), (740, 752), (690, 760)]
TAIL = [(338, 676), (352, 700), (366, 740), (374, 790), (372, 840), (350, 885), (340, 950), (334, 990), (342, 1040), (338, 1080), (314, 1112), (272, 1144), (250, 1180), (205, 1224), (164, 1262), (150, 1310),
        (106, 1378), (90, 1440), (84, 1520), (20, 1520), (12, 1400), (8, 1290), (12, 1190), (20, 1120), (36, 1060), (56, 1000), (78, 940), (100, 890), (124, 848), (156, 806), (196, 768), (234, 740), (274, 712), (308, 690)]
BODY = [(-SIDE - 20, 1840), (-20, 1840), (-24, 1300), (-14, 1080), (0, 985), (16, 918), (46, 868), (108, 832), (180, 806), (300, 780), (380, 740), (396, 600), (560, 560), (760, 600), (762, 738), (850, 764), (896, 776), (1000, 787), (1062, 801),
        (1102, 822), (1124, 850), (1153, 900), (1188, 980), (1206, 1030), (1230, 1090), (1252, 1150), (1300, 1280), (1340, 1390), (1385, 1510), (1385, 1840)]
EAR = [(302, 340), (322, 340), (342, 352), (352, 368), (349, 420), (346, 480), (343, 566), (330, 560), (318, 535), (304, 500), (292, 455), (287, 410), (287, 372), (293, 350)]
HAND = [(650, 612), (640, 617), (632, 635), (625, 668), (622, 720), (621, 790), (626, 832), (633, 880), (635, 913), (608, 930), (579, 944), (555, 924), (520, 901), (500, 896), (493, 906), (497, 925), (512, 955), (541, 1003), (525, 1030),
        (495, 1070), (486, 1085), (494, 1097), (515, 1094), (532, 1092), (545, 1100), (565, 1098), (581, 1090), (596, 1128), (612, 1164), (650, 1230), (688, 1300), (718, 1346), (750, 1368), (800, 1402), (850, 1433), (900, 1468), (962, 1504),
        (1030, 1570), (1130, 1625), (1260, 1672), (1260, 1318), (1170, 1294), (1100, 1273), (1046, 1256), (1000, 1211), (950, 1156), (907, 1111), (888, 1098), (864, 1050), (862, 1016), (836, 1000), (822, 975), (802, 956), (800, 938), (777, 921), (768, 884),
        (735, 883), (706, 877), (692, 851), (682, 810), (675, 770), (668, 720), (663, 660), (660, 622)]
SHADOW = [(592, 806), (598, 740), (606, 700), (614, 668), (628, 640), (632, 800)]          # 손가락이 턱에 드리운 그늘
BROWL = [(402, 347), (430, 333), (460, 325), (500, 321), (545, 327), (580, 337), (602, 350), (612, 366), (618, 384), (600, 377), (560, 364), (520, 355), (480, 348), (440, 345)]
BROWR = [(714, 414), (726, 402), (742, 394), (765, 393), (800, 401), (835, 417), (862, 440), (882, 470), (894, 492), (870, 474), (850, 462), (820, 445), (790, 431), (750, 420)]
EYEL = [(378, 395), (404, 404), (440, 400), (480, 407), (515, 418), (545, 435), (572, 465), (574, 486), (560, 484), (540, 480), (500, 470), (460, 460), (425, 452), (410, 442), (408, 426)]
EYER = [(688, 527), (700, 512), (722, 500), (750, 497), (780, 501), (812, 512), (852, 526), (858, 545), (886, 554), (884, 559), (858, 560), (842, 565), (820, 570), (795, 562), (770, 550), (730, 541), (700, 535)]
CHEEKL = [(404, 452), (440, 460), (480, 468), (520, 480), (560, 492), (572, 530), (556, 580), (500, 594), (440, 590), (396, 570), (398, 500)]
CHEEKR = [(672, 560), (700, 546), (740, 549), (780, 560), (815, 575), (856, 566), (856, 600), (828, 645), (790, 680), (730, 678), (690, 640), (668, 600)]
MOLE = (816.5, 582)

# 눈: (안쪽 구석, 바깥 구석), 윗눈꺼풀의 아랫선, 아랫눈꺼풀의 선, (홍채 가운데, 반지름)
EYES = dict(
    L=dict(ends=((566, 479), (412, 424)), up=[(566, 479), (555, 468), (540, 457), (520, 446), (500, 437), (480, 431), (453, 426), (430, 420), (412, 421)],
           low=[(566, 481), (548, 476), (540, 471), (520, 464), (500, 457), (480, 451), (460, 446), (440, 443), (425, 438), (412, 428)], iris=((496, 441), 41)),
    R=dict(ends=((693, 526), (842, 553)), up=[(693, 526), (706, 523), (720, 521), (740, 519), (760, 521), (780, 526), (800, 532), (820, 542), (842, 552)],
           low=[(693, 528), (706, 531), (716, 532), (740, 536), (760, 540), (780, 546), (800, 556), (815, 562), (823, 564), (832, 558), (842, 554)], iris=((753, 528), 38)))
MOUTH = (583.0, 688.0)          # 입의 가운데
CELL = (256, 192)               # 입 모양 한 칸
MOUTHS = ["웃음", "미소", "다묾", "오", "삐죽", "활짝"]


def curve(points, n=8, closed=True):
    p = np.asarray(points, np.float32)
    if closed:
        a, b, c, d = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
    else:
        q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
        a, b, c, d = q[:-3], q[1:-2], q[2:-1], q[3:]
    t = np.linspace(0, 1, n, endpoint=False, dtype=np.float32)[:, None, None]
    r = (b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))).transpose(1, 0, 2).reshape(-1, 2)
    return r if closed else np.concatenate([r, p[-1:]])


class Sheet:
    """원본 좌표로 그릴 수 있는 큰 종이."""
    size = (H + TOP, W + 2 * SIDE)

    @staticmethod
    def at(points):
        return np.round((np.asarray(points, np.float32) + [SIDE, TOP]) * 16).astype(np.int32)

    @classmethod
    def poly(cls, points, soft=0.0, smooth=True):
        m = np.zeros(cls.size, np.uint8)
        cv2.fillPoly(m, [cls.at(curve(points) if smooth else points)], 255, cv2.LINE_AA, 4)
        m = m.astype(np.float32) / 255
        return cv2.GaussianBlur(m, (0, 0), soft) if soft else m

    @classmethod
    def line(cls, image, points, color, width, alpha=1.0):
        """굵기가 양끝으로 갈수록 가늘어지는 선."""
        p = curve(points, 14, closed=False)
        m = np.zeros(cls.size, np.uint8)
        w = np.broadcast_to(width, 1) if np.ndim(width) == 0 else np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(width)), width)
        for i in range(len(p) - 1):
            cv2.line(m, *map(tuple, cls.at(p[i:i + 2]).tolist()), 255, max(1, int(round(w[min(i, len(w) - 1)]))), cv2.LINE_AA, 4)
        a = (m.astype(np.float32) / 255 * alpha)[..., None]
        image[:] = (image * (1 - a) + np.array(color, np.float32) * a).astype(image.dtype)


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grow(m, r):
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))


def heal(image, hole):
    """구멍을 둘레의 색이 번져 들어온 매끄러운 면으로 메운다."""
    hole = (hole > 0.02).astype(np.float32)
    levels = [(image.astype(np.float32) * (1 - hole)[..., None], 1 - hole)]
    while min(levels[-1][1].shape) > 3:
        levels.append(tuple(cv2.pyrDown(v) for v in levels[-1]))
    fill = levels[-1][0] / np.maximum(levels[-1][1], 1e-4)[..., None]
    for c, w in reversed(levels[:-1]):
        fill = cv2.pyrUp(fill, dstsize=(w.shape[1], w.shape[0]))
        a = np.clip(w, 0, 1)[..., None]
        fill = np.where(a > 0.02, c / np.maximum(a, 0.02), fill) * a + fill * (1 - a)
    k = cv2.GaussianBlur(grow(hole, 1), (0, 0), 1.2)[..., None]
    k = np.maximum(k, hole[..., None])
    return np.clip(image * (1 - k) + fill * k, 0, 255).astype(np.uint8)


def spread(image, alpha, r=6):
    """투명한 바깥으로 테두리의 색을 번지게 한다. 줄여 그릴 때 테두리에 다른 색이 끼지 않는다."""
    a = (alpha > 0.35).astype(np.float32)
    w = cv2.GaussianBlur(a, (0, 0), r / 2)
    c = cv2.GaussianBlur(image.astype(np.float32) * a[..., None], (0, 0), r / 2) / np.maximum(w, 1e-3)[..., None]
    return np.where((alpha > 0.35)[..., None], image, np.clip(c, 0, 255)).astype(np.uint8)


def derim(image, band, near):
    """띠를 바로 안쪽 색(near)으로 메운다."""
    fill = heal(image, 1 - (near > .5).astype(np.float32))
    k = cv2.GaussianBlur((band > .3).astype(np.float32), (0, 0), 1.5)[..., None]
    return np.clip(image * (1 - k) + fill * k, 0, 255).astype(np.uint8)


def widen(source):
    """원본을 큰 종이에 놓고, 잘려 나간 정수리와 오른쪽 소매를 이어 그린다."""
    page = cv2.copyMakeBorder(source, TOP, 0, SIDE, SIDE, cv2.BORDER_REFLECT_101)
    x = np.arange(500, 829, dtype=np.float32)
    top = -52 * (1 - ((x - 664) / 164) ** 2)
    rows = np.arange(-TOP, 130, dtype=np.float32)[:, None]
    back = (rows - top) / (130 - top) * 130
    cap = cv2.remap(source, np.repeat(x[None], len(rows), 0), np.maximum(back, 0).astype(np.float32), cv2.INTER_CUBIC)
    keep = (rows >= top)[..., None]
    area = page[:TOP + 130, SIDE + 500:SIDE + 829]
    area[:] = np.where(keep, cap, area)
    ridge = np.concatenate([[(468, 14), (484, 5)], np.stack([x, top], 1)[6:-6:12], [(845, 6), (862, 17)]])
    Sheet.line(page, ridge + [0, 5], (226, 214, 184), [6, 4, 3, 4, 6], .85)
    Sheet.line(page, ridge, (40, 30, 28), [3, 3], 1)
    # 소매: 가장자리의 색을 팔의 기울기대로 밀어 잇는다.
    for i in range(SIDE):
        y = np.clip(np.arange(H + TOP) - 2.65 * (i + 1), 0, None).astype(int)
        low = np.arange(H + TOP) > TOP + 1150 + 2.65 * i - 40
        page[low, SIDE + W + i] = page[y[low], SIDE + W - 2]
    return page


def split(source: np.ndarray) -> dict:
    """RGB 원본 → {이름: (RGBA, 왼쪽 위 좌표)}."""
    if source.shape[:2] != (H, W):
        raise ValueError("기준 그림의 크기가 다릅니다: %s" % (source.shape,))
    page = widen(source)
    lum = page.astype(np.float32) @ np.array([.299, .587, .114], np.float32)
    P = Sheet.poly
    face, hair, hand, ear, tail = P(FACE), P(HAIR, .5), P(HAND, .6), P(EAR, .5), P(TAIL, .5)
    marks = np.maximum.reduce([P(BROWL), P(BROWR), P(EYEL), P(EYER)])
    cheeks = np.maximum(P(CHEEKL), P(CHEEKR))
    window = P([(400, 640), (400, 430), (416, 398), (470, 340), (620, 190), (660, 150), (760, 150), (840, 220), (860, 330), (862, 560), (846, 660), (700, 640), (560, 560)])
    layers = {}

    def put(name, image, alpha, clean=True):
        ys, xs = np.where(alpha > 0.004)
        x0, x1, y0, y1 = max(0, xs.min() - 3), xs.max() + 4, max(0, ys.min() - 3), ys.max() + 4
        rgb = spread(image, alpha) if clean else image
        rgba = np.dstack([rgb, np.clip(alpha * 255, 0, 255).astype(np.uint8)])[y0:y1, x0:x1]
        layers[name] = (np.ascontiguousarray(rgba), (int(x0 - SIDE), int(y0 - TOP)))

    # ── 머리카락: 얼굴 위에 걸친 가는 가닥은 살빛보다 어두운 정도로 비침을 구한다 ──
    thin = step(178, 105, lum) * window * (1 - marks) * grow(hair, 6) * (1 - cv2.erode(cheeks, np.ones((3, 3), np.uint8), iterations=8))
    sure = cv2.erode(hair, np.ones((3, 3), np.uint8), iterations=2)
    glint = P([(560, 180), (640, 180), (640, 200), (616, 244), (570, 240)]) + P([(812, 240), (850, 240), (850, 296), (814, 296)])
    dark = np.maximum(step(190, 120, lum), glint)
    alpha = np.where(window > .5, np.maximum(hair * dark, thin), hair)
    alpha = np.maximum(alpha, sure * np.where(window > .5, dark, 1))
    # 니트 위로 늘어진 끝: 어두운 가닥만 남긴다
    ends = P([(388, 748), (500, 748), (500, 940), (340, 940), (352, 850), (380, 830)], 2) + P([(780, 800), (884, 800), (884, 890), (900, 1000), (780, 1000)], 2)
    alpha = alpha * (1 - ends) + np.minimum(alpha, step(112, 76, lum)) * ends
    alpha *= 1 - hand
    over = marks * (hair > .3)                                             # 머리카락 위로 비쳐 그린 눈썹과 속눈썹
    strands = cv2.inpaint(page, ((np.maximum(over, ear) > .1) * 255).astype(np.uint8), 5, cv2.INPAINT_TELEA)
    pale = (strands.mean(-1) > 92) & (grow(over, 4) > .1) & (glint < .1)                                      # 살빛이 번진 곳은 가까운 머리카락 색으로
    strands = derim(strands, pale.astype(np.float32), (alpha > .9) * (over < .1) * (lum < 105) * (1 - grow(ear, 4)))
    outer = P([(330, 712)] + HAIR[1:HAIR.index((897, 850))] + [(860, 850), (600, 700)], 0)
    rim = np.clip(outer - cv2.erode(outer, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (47, 47))), 0, 1) * (1 - P([(330, 640), (860, 560), (850, 860), (330, 860)]))
    sheen = step(95, 135, lum) * grow(rim, 14) * (1 - glint) * (1 - window)
    strands = derim(strands, np.maximum(rim * (outer > .02), sheen), (outer > .5) * (1 - rim) * (1 - ear) * (lum < 120) * (1 - window))
    put("hair", strands, np.maximum(alpha, grow(over, 2) * (P([(300, 380), (416, 380), (412, 440), (300, 450)]) + P([(822, 380), (900, 380), (900, 580), (853, 580), (852, 505), (836, 494)]) + P([(396, 300), (570, 300), (540, 352), (430, 396), (396, 396)])).clip(0, 1)))
    put("ear", page, ear)

    # ── 얼굴: 머리카락과 손을 걷어 낸다 ──
    finger = np.maximum(grow(hand, 5), grow(P(SHADOW), 6))
    away = np.maximum.reduce([grow(((alpha > .06) & (marks < .5)).astype(np.float32), 3), finger, (face < .02).astype(np.float32),
                              (P([(840, 500), (900, 500), (900, 700), (846, 700), (850, 600)]) > .5).astype(np.float32)])
    away = np.where(marks > .5, 0, away)
    hidden = np.maximum(grow((alpha > .06).astype(np.float32), 3), finger)
    row = np.arange(H + TOP)[:, None] > TOP + 610
    edge = grow((face < .98).astype(np.float32), 6) * np.maximum(hidden, ~row)      # 보이는 턱선은 원본 그대로 둔다
    away = np.maximum(away, np.where(marks > .5, 0, edge))
    inner = P([(x - 11 * (x - 610) / math.hypot(x - 610, y - 560), y - 11 * (y - 560) / math.hypot(x - 610, y - 560)) for x, y in JAW] + FACE[len(JAW):])
    beside = np.maximum.reduce([away, grow(over, 4), (inner < .98) * row.astype(np.float32)])                               # 머리카락 위의 눈썹은 살빛을 흐리므로 메울 때 뺀다
    skin = np.where((away > .02)[..., None], heal(page, beside), page).astype(np.uint8)
    skin = np.where((marks > .5)[..., None], page, skin)
    seen = P([(470, 630), (607, 630), (607, 718), (594, 726), (594, 740), (470, 740)], .6)[..., None]                     # 손 그림자 앞까지는 원본 그대로
    grin = (skin * (1 - seen) + page * seen).astype(np.uint8)
    # 손가락에 가렸던 웃는 입의 오른쪽
    lip = P([(606, 713), (625, 713), (650, 711), (668, 706), (660, 722), (640, 733), (606, 733)], 2.0)[..., None] * .8
    grin[:] = (grin * (1 - lip) + np.array([233, 186, 168]) * lip).astype(np.uint8)
    teeth = P([(604, 687), (608, 688), (623, 693), (650, 700), (664, 705), (650, 710), (628, 713), (604, 713)], .8)[..., None]
    grin[:] = (grin * (1 - teeth) + np.array([229, 232, 235]) * teeth).astype(np.uint8)
    Sheet.line(grin, [(606, 687), (623, 692), (645, 698), (668, 705)], INK, [1])
    Sheet.line(grin, [(604, 714), (622, 714), (640, 712), (666, 707)], INK, [1])
    Sheet.line(grin, [(662, 709), (668, 706), (674, 700)], (20, 8, 8), [4, 7, 3])
    zone = P([(476, 640), (500, 636), (560, 656), (640, 680), (684, 688), (690, 704), (672, 724), (630, 746), (570, 744), (520, 722), (484, 682)], 3)
    whole = np.maximum(grow(zone, 9), finger * face)
    blank = np.where((whole > .02)[..., None], heal(skin, np.maximum.reduce([whole, beside * (over + row + (face < .98)).clip(0, 1)])), skin).astype(np.uint8)
    calm = cv2.GaussianBlur(blank, (0, 0), 14)
    k = P([(470, 640), (560, 640), (690, 670), (690, 760), (560, 806), (500, 750)], 12)[..., None]
    blank = (blank * (1 - k) + calm * k).astype(np.uint8)
    lined = blank.copy()
    Sheet.line(lined, [((a + c) / 2, (b + d) / 2) for (a, b), (c, d) in zip(JAW, RIM)], (48, 18, 17), [2, 3, 3, 3, 3, 3, 2])
    blank = np.where((hidden > .02)[..., None], lined, blank)
    bare = heal(blank, cheeks * (1 - marks) * (1 - P([(MOLE[0] + a, MOLE[1] + b) for a, b in ((-5, 0), (0, -5), (5, 0), (0, 5))])))
    put("face", blank, face, clean=False)
    x, y = layers["face"][1]
    h, w = layers["face"][0].shape[:2]
    cut = lambda m: m[y + TOP:y + TOP + h, x + SIDE:x + SIDE + w]
    layers["bare"] = (np.dstack([cut(bare), (cut(over) * 255).astype(np.uint8)]), (x, y))
    layers["mouths"] = (mouths(grin, zone), (0, 0))
    for name, e in EYES.items():
        layers["eye" + name] = eyeball(page, e)

    # ── 손과 팔 ──
    put("hand", page, hand)

    # ── 묶은 머리 ──
    inside = cv2.erode(tail, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    plait = derim(page, grow(tail, 6) * (1 - inside) * step(80, 120, lum), inside * (lum < 110))
    put("tail", plait, tail * np.maximum(step(128, 88, lum), P([(330, 670), (366, 700), (366, 840), (320, 940), (290, 1060), (230, 1150), (150, 1240), (96, 1340), (60, 1540), (0, 1540), (0, 1100), (100, 860), (240, 700)], 3)) * (1 - ear))

    # ── 뒷머리: 턱 뒤로 보이는 곳 ──
    rear = heal(page, np.maximum.reduce([face, alpha > .1, hand]).astype(np.float32))
    rear = np.where((face + (alpha > .1) > .5)[..., None], np.minimum(rear, [44, 36, 36]), rear).astype(np.uint8)
    put("back", rear, np.maximum(P(BACK, 1), P([(420, 300), (840, 300), (880, 560), (850, 700), (700, 690), (560, 640), (420, 640), (360, 560)], 2)))

    # ── 몸: 얼굴, 머리카락, 손을 걷어 내고 목과 깃을 잇는다 ──
    m = np.maximum.reduce([grow(face, 5), grow((alpha > .1).astype(np.float32), 4), grow(tail, 6), grow(hand, 5), P([(836, 768), (905, 780), (922, 900), (908, 1010), (836, 1010)])])
    neck = P([(404, 560), (404, 748), (430, 782), (470, 808), (512, 826), (545, 835), (590, 829), (640, 806), (690, 782), (726, 752), (760, 700), (760, 560)])
    knit = heal(page, np.maximum.reduce([m, neck, (P(BODY) < .98).astype(np.float32)]))
    flesh = heal(page, np.maximum(m, 1 - neck))
    body = (knit * (1 - neck[..., None]) + np.minimum(flesh, [170, 126, 116]) * neck[..., None]).astype(np.uint8)
    ribs = P([(372, 760), (430, 790), (545, 842), (640, 814), (730, 760), (800, 830), (800, 960), (740, 1010), (620, 1036), (500, 1030), (400, 990), (338, 930)], 3) * (1 - neck) * np.clip(m, 0, 1)
    stripe = (np.sin((np.arange(W + 2 * SIDE) - SIDE) / 4.6) * 5)[None, :, None]
    body = np.clip(body + stripe * ribs[..., None], 0, 255).astype(np.uint8)
    Sheet.line(body, [(404, 740), (430, 780), (470, 806), (512, 825), (545, 836), (590, 829), (640, 806), (690, 780), (724, 752)], (58, 36, 32), [2, 3, 3, 3, 2])
    Sheet.line(body, [(335, 935), (372, 980), (420, 1008), (470, 1025), (520, 1034), (580, 1036), (640, 1030), (700, 1012), (760, 984), (812, 942), (846, 900)], (112, 94, 84), [2, 3, 3, 3, 2], .8)
    Sheet.line(body, [(150, 814), (220, 797), (300, 780), (350, 758), (384, 734)], (92, 62, 48), [4, 5, 5, 4])
    low = np.arange(H + TOP)[:, None] < TOP + 1400                          # 화면에 나오지 않는 아래는 버린다
    shape = P(BODY)
    brim = (shape - cv2.erode(shape, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))) * (np.arange(H + TOP)[:, None] > TOP + 745)
    body = derim(body, np.maximum(brim, 1 - shape), shape * (1 - brim) * (1 - neck) * (lum > 105))
    put("body", body, np.maximum(P(BODY, .6), P([(390, 640), (770, 640), (770, 800), (390, 800)])) * low, clean=False)

    # ── 방: 사람을 걷어 내고 흐린다. 넓은 화면을 위해 양옆을 거울처럼 잇는다 ──
    figure = np.maximum.reduce([grow(P(HAIR), 16), grow(P(BODY), 14), grow(face, 4), grow(tail, 34)])
    figure[:TOP + 30, SIDE + 330:SIDE + 1000] = 1                          # 위로 이어 붙인 자리에 비친 머리
    room = heal(page, figure)[:, SIDE:SIDE + W][:1500]
    room = cv2.GaussianBlur(cv2.resize(room, (312, 375), interpolation=cv2.INTER_AREA), (0, 0), 3.2)
    far = np.arange(-312, 624)
    wave = lambda v, n: np.abs((v + n) % (2 * n) - n)
    far = np.where(far < 0, wave(-far, 50), np.where(far > 311, 311 - wave(far - 311, 56), far))
    room = room[:, far]
    layers["room"] = (np.dstack([room, np.full(room.shape[:2], 255, np.uint8)]), (-W, -TOP))
    return layers


def inner(image, depth=13):
    """가장자리의 먹선을 안쪽 색으로 덮은 그림."""
    solid = (image[..., 3] > 110).astype(np.uint8)
    core = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * depth + 1, 2 * depth + 1)), borderValue=1)
    core = core * (image[..., :3].mean(-1) > 120)
    return heal(image[..., :3], 1 - core.astype(np.float32)) if core.any() else image[..., :3]


def tidy(layer):
    """가는 가닥과 떨어진 조각을 지우고 윤곽이 매끄러운 한 덩어리만 남긴다."""
    image, corner = layer
    round_ = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    pad = cv2.copyMakeBorder(image[..., 3], 60, 60, 60, 60, cv2.BORDER_REPLICATE)
    solid = cv2.morphologyEx(cv2.morphologyEx(pad, cv2.MORPH_OPEN, round_(7)), cv2.MORPH_CLOSE, round_(16))
    solid = (cv2.morphologyEx(solid, cv2.MORPH_OPEN, round_(22)) > 127).astype(np.uint8)
    _, parts, stats, _ = cv2.connectedComponentsWithStats(solid)
    main = (parts == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.float32)
    smooth = np.clip((cv2.GaussianBlur(main, (0, 0), 9) - .5) * 12 + .5, 0, 1)[60:-60, 60:-60]
    # 묶은 자리는 가늘어서 다듬지 않는다
    top = step(230, 150, np.arange(len(smooth), dtype=np.float32))[:, None]
    alpha = np.maximum(smooth, image[..., 3] / 255 * top)
    return np.dstack([spread(image[..., :3], image[..., 3] / 255 * (alpha > 0)), (alpha * 255).astype(np.uint8)]), corner


def strokes(size, lines, base, seed=5):
    """머리카락 결. lines 는 (점들, 색, 굵기)."""
    image = np.zeros((*size, 3), np.uint8) + np.array(base, np.uint8)
    for points, color, width in lines:
        p = np.round(np.asarray(points) * 16).astype(np.int32)
        cv2.polylines(image, [p], False, tuple(int(v) for v in color), max(1, int(width)), cv2.LINE_AA, 4)
    return image


ROUND = .72                           # 뒷머리 종이에서 앞머리와 만나는 원의 반지름


def rear_hair(tie, n=1200):
    """뒷머리. 원본에 없어서 추정해 그린다. 정수리에서 내려온 머리가 목덜미의 묶은 자리로 모인다.

    종이는 뒤통수를 어안 렌즈로 본 원이다: 가운데가 뒤통수, 가장자리가 앞머리와 만나는 곳.
    """
    rng = np.random.default_rng(7)
    c = n / 2
    to = lambda x, y: np.stack([c + np.asarray(x) * c * ROUND, c + np.asarray(y) * c * ROUND], -1)
    tx, ty = tie
    lines = []
    t = np.linspace(0, 1, 40)

    def lock(a, wobble=0.0, stop=1.0):
        """가장자리의 각도 a 에서 묶은 자리까지 흘러가는 길. 아래로 처지며 휜다."""
        x0, y0 = math.cos(a), math.sin(a)
        sag = .55 + .25 * max(0.0, -y0)
        x1, y1 = x0 * .55 + .16 + wobble, y0 * .35 + sag * .62
        x2, y2 = tx + .34 + wobble, ty - .02 + .1 * wobble
        u = t * stop
        x = (1 - u) ** 3 * x0 * 1.04 + 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3 * tx
        y = (1 - u) ** 3 * y0 * 1.04 + 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3 * ty
        # 앞머리 쪽으로는 들어온 방향 그대로 이어, 앞뒤가 만나는 곳에서 결이 꺾이지 않게 한다
        size = math.hypot(x1 - x0, y1 - y0) + 1e-6
        ex, ey = .3 * x0 - .7 * (x1 - x0) / size, .3 * y0 - .7 * (y1 - y0) / size
        s = np.array([.5, .35, .2, .1])
        return np.concatenate([to(x0 * 1.04 + ex * s, y0 * 1.04 + ey * s), to(x, y)])
    BASE = np.array([93, 78, 78])
    for k in range(1500):                      # 옅은 결
        a = rng.uniform(-math.pi * 1.12, .95)
        lines.append((lock(a, rng.normal(0, .035)), BASE * rng.uniform(.91, 1.07), rng.integers(2, 6)))
    for k in range(46):                        # 짙은 골
        lines.append((lock(rng.uniform(-math.pi * 1.1, .9), rng.normal(0, .03)), BASE * rng.uniform(.62, .8), rng.integers(1, 4)))
    for k in range(17):                        # 먹선
        lines.append((lock(rng.uniform(-math.pi * 1.1, .9), rng.normal(0, .03), rng.uniform(.6, 1)), (44, 32, 33), rng.integers(1, 3)))
    image = strokes((n, n), lines, BASE)
    # 윤기: 원본의 푸른 띠를 뒤통수 위쪽에도 잇는다
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    u, v = (x - c) / c / ROUND, (y - c) / c / ROUND
    bend = v + .42 - .32 * u * u
    jag = np.random.default_rng(3).uniform(.35, 1, 64)
    band = np.clip(1 - np.abs(bend) / (.045 * jag[(np.arctan2(v - 1.2, u) * 19).astype(int) % 64] + .012), 0, 1) ** .6 * np.clip(1.1 - np.abs(u) * 1.6, 0, 1)
    tint = np.array([104, 128, 146], np.float32)
    k = (band * .55)[..., None]
    image = image * (1 - k) + tint * k
    dark = step(.25, .95, v)[..., None] * .28                    # 아래로 갈수록 그늘
    return np.clip(image * (1 - dark), 0, 255).astype(np.uint8)


def strand_page(w=512, h=1024):
    """묶은 머리와 옆머리의 옆면과 뒷면에 감는 결. 세로로 흐르고 가로로 이어진다."""
    rng = np.random.default_rng(11)
    base = np.array([80, 67, 68])
    y = np.linspace(-.05, 1.05, 30)
    lines = []
    for k in range(560):
        x, tone = rng.uniform(0, 1), rng.uniform(.55, 1.3) if k < 540 else .42
        q = x + .03 * np.sin(2 * math.pi * y + rng.uniform(-.6, .6)) + rng.normal(0, .02) * y
        for shift in (-1, 0, 1):
            lines.append((np.stack([(q + shift) * w, y * h], 1), base * (1 + (tone - 1) * .6), rng.integers(1, 5)))
    return strokes((h, w), lines, base)


def rear_knit(w=1024, h=512):
    """등. 원본에 없어서 추정해 그린다. 가로는 둘레의 각도(오른쪽 끝 → 등 → 왼쪽 끝), 세로는 높이."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w * 2 - 1, y / h
    base = np.zeros((h, w, 3), np.float32) + [206, 198, 185]
    base *= (1 - .10 * step(.3, 1, v) - .07 * np.exp(-((np.abs(u) - .62) / .10) ** 2) * step(.3, .6, v) - .08 * np.exp(-(u / .035) ** 2) * step(.2, .5, v))[..., None]
    base += (np.sin(x * .42) * 1.6)[..., None]
    image = np.clip(base, 0, 255).astype(np.uint8)
    line = lambda pts, a, t: cv2.polylines(image, [np.round(np.array(pts) * [w, h] * 16).astype(np.int32)], False, a, t, cv2.LINE_AA, 4)
    for s in (-1, 1):                          # 소매와 등이 만나는 주름
        for k, (d, tone) in enumerate(((0, (128, 108, 94)), (.012, (172, 158, 144)), (-.016, (176, 162, 148)))):
            q = [(.5 + s * (.30 + d + .02 * math.sin(i / 11 * 2.4)), .42 + k * .05 + i / 11 * (.55 - .1 * k)) for i in range(12)]
            line(q, tone, 3 if k == 0 else 2)
    front = np.zeros_like(image) + np.array([214, 206, 194], np.uint8)
    k = step(.0, .12, np.minimum(x / w, 1 - x / w))[..., None]
    return np.concatenate([front, (image * k + front * (1 - k)).astype(np.uint8)], 1)       # 앞쪽 반은 옆구리에서만 비친다


def eyeball(page, e):
    """흰자 한 칸과 홍채 한 칸. 홍채의 가려진 부분은 보이는 색으로 이어 그린다."""
    (cx, cy), r = e["iris"]
    lid = curve(e["up"], 6, closed=False)
    low = curve(e["low"], 6, closed=False)
    seen = Sheet.poly(np.concatenate([lid + [0, 2], low[::-1] - [0, 4]]), .7, smooth=False)
    x0, x1, y0, y1 = int(lid[:, 0].min()) - 16, int(lid[:, 0].max()) + 16, int(cy - 70), int(cy + 70)
    crop = lambda m: m[y0 + TOP:y1 + TOP, x0 + SIDE:x1 + SIDE]
    base, seen = crop(page).astype(np.float32), crop(seen)
    y, x = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d = np.hypot((x - cx) / .98, (y - cy) / 1.04)
    ring = step(r + 1, r - 1, d)
    # 흰자
    white = np.zeros_like(base) + [196, 184, 180]
    # 홍채: 테두리, 바깥, 안쪽 밝은 띠, 동공, 빛
    iris = np.zeros_like(base) + [128, 86, 66]
    low_light = step(-6, 24, y - cy)[..., None]
    iris = iris * (1 - low_light) + np.array([158, 110, 80]) * low_light
    iris *= (1 - .38 * step(r * .2, -r * .7, y - cy))[..., None]
    edge = step(r - 9, r - 6, d)[..., None]
    iris = iris * (1 - edge) + np.array([18, 8, 8]) * edge
    pupil = step(15, 13, np.hypot((x - cx - 2) / .9, (y - cy - 2) / 1.05))[..., None]
    iris = iris * (1 - pupil) + np.array([14, 8, 9]) * pupil
    # 원본에 보이는 곳은 원본 그대로
    a = (seen * ring)[..., None]
    iris = iris * (1 - a) + base * a
    near = step(r + 4, r + 9, d) * seen
    white = white * (1 - near[..., None]) + base * near[..., None]
    left = np.dstack([white, np.full(d.shape, 255.0)])
    right = np.dstack([iris, ring * 255])
    return np.ascontiguousarray(np.clip(np.concatenate([left, right], 1), 0, 255).astype(np.uint8)), (x0, y0)


def mouths(grin, zone):
    """입 모양들을 세로로 이어 붙인 한 장. 첫 칸이 원본의 웃는 입이다."""
    k = 4
    w, h = CELL
    x0, y0 = int(MOUTH[0] - w / 2), int(MOUTH[1] - h / 2)
    crop = lambda m: m[y0 + TOP:y0 + TOP + h, x0 + SIDE:x0 + SIDE + w]
    cells = [np.dstack([crop(grin), (crop(zone) * 255).astype(np.uint8)])]
    c, s = math.cos(ROLL), math.sin(ROLL)

    def at(points):
        p = np.asarray(points, np.float32)
        return np.round((p @ np.array([[c, s], [-s, c]]) + [w / 2, h / 2]) * k * 16).astype(np.int32)

    def paint(*parts):
        color, alpha = np.zeros((h * k, w * k, 3), np.float32) + [226, 176, 158], np.zeros((h * k, w * k), np.float32)
        for kind, points, tint, size, a in parts:
            m = np.zeros((h * k, w * k), np.uint8)
            if kind == "면":
                cv2.fillPoly(m, [at(curve(points, 12))], 255, cv2.LINE_AA, 4)
                m = cv2.GaussianBlur(m, (0, 0), size * k) if size else m
            else:
                p = at(curve(points, 16, closed=False))
                width = np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(size)), size)
                for i in range(len(p) - 1):
                    cv2.line(m, tuple(p[i].tolist()), tuple(p[i + 1].tolist()), 255, max(1, int(round(width[i] * k))), cv2.LINE_AA, 4)
            m = m.astype(np.float32) / 255 * a
            total = m + alpha * (1 - m)
            color = (np.array(tint) * m[..., None] + color * (alpha * (1 - m))[..., None]) / np.maximum(total, 1e-4)[..., None]
            alpha = total
        im = np.dstack([color, alpha * 255])
        im = cv2.resize(np.clip(im, 0, 255).astype(np.uint8), (w, h), interpolation=cv2.INTER_AREA)
        return im

    LIP, WET, DARK = (229, 168, 146), (252, 236, 226), (92, 34, 36)
    lip = lambda wide, y, deep: ("면", [(-wide, y), (0, y + 3), (wide, y), (wide * .55, y + deep), (0, y + deep + 3), (-wide * .55, y + deep)], LIP, 2.2, .75)
    shine = lambda y, r: [("선", [(-r + i * 9, y), (-r + i * 9 + 4, y)], WET, [2.6, 2.6], .8) for i in range(int(r / 4.5))]
    cells.append(paint(lip(38, 12, 14), *shine(23, 14), ("선", [(-64, -9), (-44, 4), (-20, 11), (0, 13), (20, 11), (44, 4), (64, -9)], INK, [5, 2.6, 2.6, 2.6, 5], 1)))
    cells.append(paint(lip(27, 6, 12), *shine(15, 9), ("선", [(-35, 4), (-16, 5), (0, 7), (16, 5), (35, 4)], INK, [2, 3, 2.4, 3, 2], 1)))
    cells.append(paint(("면", [(-24, -4), (0, -24), (24, -4), (20, 22), (0, 32), (-20, 22)], LIP, 2, .7), ("면", [(-14, 0), (0, -14), (14, 0), (12, 14), (0, 20), (-12, 14)], DARK, 0, 1),
                       ("면", [(-9, 12), (0, 8), (9, 12), (6, 17), (0, 19), (-6, 17)], (206, 116, 108), 0, .9), ("선", [(-14, 0), (-10, -11), (0, -14), (10, -11), (14, 0), (12, 13), (0, 20), (-12, 13), (-14, 0)], INK, [2.4, 2.4], 1)))
    cells.append(paint(lip(24, 9, 11), ("선", [(-34, 12), (-20, 5), (-8, 2), (0, 5), (8, 2), (20, 5), (34, 12)], INK, [4, 2.6, 3, 2.6, 4], 1)))
    big = [(-62, -14), (-30, -8), (0, -6), (30, -8), (62, -14), (48, 18), (24, 38), (0, 43), (-24, 38), (-48, 18)]
    cells.append(paint(("면", [(x * 1.02, y + 8 if y > 0 else y) for x, y in big], LIP, 2, .7), ("면", big, DARK, 0, 1), ("면", [(-34, 26), (0, 16), (34, 26), (20, 37), (0, 41), (-20, 37)], (214, 124, 114), 0, 1),
                       ("면", [(-56, -11), (-30, -7), (0, -5), (30, -7), (56, -11), (44, 5), (0, 9), (-44, 5)], (238, 239, 241), 0, 1), ("선", big + [big[0]], INK, [3.4, 2.6, 2.6, 3.4], 1)))
    return np.ascontiguousarray(np.concatenate(cells, 0))
