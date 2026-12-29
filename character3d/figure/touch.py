"""손. 화면의 한 점에서 쏜 선이 어디에 닿는지 찾고, 닿은 것을 당기거나 누른다.

머리카락과 옷감은 정말로 당겨지고, 얼굴은 살짝 눌리고, 손은 잡아끌 수 있다.
반응하는 곳은 머리, 얼굴, 귀, 머리카락, 손, 소매, 어깨, 목깃, 옷자락이다. 가슴과 골반, 다리는 빈 곳과 같이 다룬다.
"""
from __future__ import annotations

import math

import numpy as np

from .cloth import HIGH, LOW, SLEEVE
from .head import EYE_Y, K
from .mesh import grid, unit
from .rig import MOODS, Figure
from .wear import EACH

LINES = {
    "머리": ["어머, 아줌마 머리를 왜 쓰다듬어~", "…이런 거 오랜만이네.", "헝클어지잖니, 살살."],
    "이마": ["열은 없는데?", "아줌마 걱정해 주는 거야?"],
    "볼": ["얘, 볼은 왜 찔러~", "안 늘어나, 그만해.", "후후, 재밌니?"],
    "코": ["읏, 간지러워.", "코는 왜~"],
    "입": ["쉿… 다들 깨겠다.", "할 말 있어?"],
    "턱": ["간지럽다니까.", "뭐 묻었니?"],
    "눈": ["어머, 깜짝이야.", "눈은 조심해야지."],
    "점": ["이 점? 어릴 때부터 있었어."],
    "귀": ["귀, 귀는 간지러워.", "뭐라고? 안 들려~"],
    "머리카락": ["당기면 아파~", "머리 묶은 거 풀리겠다."],
    "손": ["손이 차네. 밥은 먹었니?", "아줌마 손 거칠지?"],
    "반지": ["…이건 그냥, 습관이야.", "반지는 왜 봐."],
    "소매": ["소매 늘어난다~", "이거 아끼는 니트야."],
    "어깨": ["어깨 주물러 주게? 고마워라.", "시원하다~"],
    "목깃": ["목 간지러워.", "따뜻해 보이지?"],
    "옷자락": ["옷 늘어나, 얘.", "치마 구겨지잖니."],
}
FEEL = {
    "머리": {"입 미소": .8, "smileL": .8, "smileR": .8}, "이마": {"brow_up": .7}, "볼": {"입 삐죽": .7, "brow_up": .4}, "코": {"shutL": .9, "shutR": .9, "입 우": .5},
    "입": {"입 우": .8}, "턱": {"입 미소": .7}, "눈": {"brow_up": .5}, "점": {"brow_up": .5, "입 미소": .4}, "귀": {"입 오": .4, "brow_sad": .6}, "머리카락": {"brow_sad": .8, "입 에": .4},
    "손": {"입 미소": .7, "brow_up": .3}, "반지": {"brow_sad": .5}, "소매": {"brow_up": .5}, "어깨": {"smileL": .6, "smileR": .6, "입 미소": .5}, "목깃": {"입 오": .3, "brow_up": .5}, "옷자락": {"brow_sad": .4, "brow_up": .4},
}
FACE = ("이마", "볼", "코", "입", "턱", "눈", "점")
FABRIC = {"소매": .16, "어깨": .06, "목깃": .06, "옷자락": .07}                   # 끌 수 있는 거리(m)


def strike(eye, ray, p, f):
    """선이 처음 만나는 앞면 삼각형: (거리, 삼각형 번호, 무게 셋)."""
    a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
    u, v = b - a, c - a
    h = np.cross(ray, v)
    det = np.einsum("ij,ij->i", u, h)
    safe = np.where(np.abs(det) < 1e-12, 1e-12, det)
    s = eye - a
    x = np.einsum("ij,ij->i", s, h) / safe
    q = np.cross(s, u)
    y = q @ ray / safe
    t = np.einsum("ij,ij->i", v, q) / safe
    ok = np.flatnonzero((x >= 0) & (y >= 0) & (x + y <= 1) & (t > .01) & (np.abs(det) > 1e-12))
    if not len(ok):
        return None
    i = ok[t[ok].argmin()]
    return float(t[i]), int(i), np.array([1 - x[i] - y[i], x[i], y[i]])


class Touch:
    def __init__(self, her: Figure):
        self.her, m = her, her.m
        self.hands: dict[int, dict] = {}
        self.warm: dict[str, float] = {}
        self.said: dict[str, int] = {}
        self.quiet, self.hover, self.out = 0.0, "", []
        self.over = None                                            # 누르지 않은 손이 마지막으로 지나간 자리
        face = m["parts"]["face"]
        self.face_p, self.face_f = face["p"], np.asarray(face["f"])
        self.ears = len(self.face_p) and np.abs(self.face_p[self.face_f].mean(1)[:, 0]) > .0755
        hands = m["parts"]["hands"]
        self.hand_p, self.hand_f, self.hand_w = hands["p"], np.asarray(hands["f"]), hands["w"]
        self.legs = m["parts"]["legs"]
        faces, label = [], []
        for n, (name, ids, _, _) in enumerate(her.cloth.w.net):
            faces.append(ids.ravel()[grid(np.zeros(ids.shape + (3,)))])
            r, c = np.meshgrid(np.arange(ids.shape[0] - 1), np.arange(ids.shape[1] - 1), indexing="ij")
            label.append(np.tile(np.stack([np.full(r.size, n), r.ravel(), c.ravel()], 1), (2, 1)))
        self.net_f, self.net_l = np.concatenate(faces), np.concatenate(label)
        self.net_names = [n for n, _, _, _ in her.cloth.w.net]

    # ───── 어디에 닿았나 ─────
    def find(self, x, y):
        """(부위, 거리, 닿은 자리, 덧붙임). 가장 가까운 것이 만질 곳이 아니면 None."""
        her = self.her
        eye, ray = her.camera.eye, her.camera.ray(x, y)
        best = (None, 1e9, None, None)
        m = her.matrix
        # 얼굴: 머리와 함께 도는 좌표로 선을 옮겨서 잰다
        h = m[her.i["head"]].astype(float)
        e, r = (eye - h[:, 3]) @ h[:, :3], ray @ h[:, :3]
        hit = strike(e, r, self.face_p, self.face_f)
        if hit:
            t, i, w = hit
            q = w @ self.face_p[self.face_f[i]]
            best = ("귀" if self.ears[i] else self.zone(q), t, eye + ray * t, q)
        # 손
        b = (self.hand_w @ m[:self.hand_w.shape[1]].reshape(-1, 12)).reshape(-1, 3, 4)
        p = np.einsum("nij,nj->ni", b[:, :, :3], self.hand_p) + b[:, :, 3]
        hit = strike(eye, ray, p, self.hand_f)
        if hit and hit[0] < best[1]:
            t, i, w = hit
            k = self.hand_f[i][w.argmax()]
            side = "left" if self.hand_p[k, 0] > 0 else "right"
            ring = her.i["leftRingProximal"]
            best = ("반지" if self.hand_w[k, ring] > .6 and side == "left" else "손", t, eye + ray * t, side)
        # 옷
        cloth = her.cloth.x
        hit = strike(eye, ray, cloth, self.net_f)
        if hit and hit[0] < best[1]:
            t, i, w = hit
            best = (self.cloth_zone(*self.net_l[i]), t, eye + ray * t, int(self.net_f[i][w.argmax()]))
        # 머리카락: 길잡이가 선에서 가까우면 닿은 것이다
        q = her.hair.x - eye
        t = q @ ray
        off = np.linalg.norm(q - t[..., None] * ray, axis=2)
        near = (off < .009) & (t > .05)
        if near.any():
            g, k = np.nonzero(near)
            j = t[near].argmin()
            if t[g[j], k[j]] - .010 < best[1]:
                kind = her.hair.sort[g[j]]
                best = ("머리카락" if kind else "머리", float(t[g[j], k[j]]), her.hair.x[g[j], k[j]].copy(), (int(g[j]), int(k[j])))
        return best if best[0] else None

    @staticmethod
    def zone(q):
        a, b = q[0] / K, (EYE_Y - q[1]) / K
        if math.hypot(a - 197, b - 52) < 15:
            return "점"
        if abs(abs(a) - 140) < 84 and abs(b - 14) < 32:
            return "눈"
        if b < -40:
            return "이마"
        if abs(a) < 42 and b < 150:
            return "코"
        if abs(a) < 95 and 170 < b < 265:
            return "입"
        return "턱" if b >= 265 else "볼"

    def cloth_zone(self, panel, row, col):
        name, row = self.net_names[panel], row * EACH
        if name.startswith("sleeve"):
            return "소매"
        if name == "collar":
            return "목깃"
        if name == "skirt":
            return "옷자락" if row >= 42 else None
        if row >= LOW + HIGH - 4:
            return "어깨"
        if name == "back" and row >= LOW + 3:
            return "어깨"
        return "옷자락" if row < 5 else None

    # ───── 손의 움직임 ─────
    def handle(self, event) -> None:
        kind, x, y = event[:3]
        who = event[3] if len(event) > 3 else 0
        her, cam = self.her, self.her.camera
        if kind == "set":
            if x == "mood" and y in MOODS:
                her.mood = y
                her.blink()
            elif x == "hush":
                her.hush = bool(y)
            elif x == "view" and y in ("얼굴", "상반신", "전신"):
                far, high = {"얼굴": (.68, 1.47), "상반신": (1.46, 1.275), "전신": (3.4, .86)}[y]
                cam.goal.update(far=far, high=high, pitch=.03)
            elif x == "orbit":
                cam.goal["yaw"] = float(y)
            elif x in cam.goal and x != "yaw" and x != "pitch":
                cam.goal[x] = float(y)
            elif x in her.knob:
                her.knob[x] = float(y)
        elif kind == "home":
            her.camera.goal.update(yaw=.12, pitch=.03, far=1.46, high=1.275)
            cam.now["yaw"] = math.remainder(cam.now["yaw"], 2 * math.pi)
            her.hair.reset()
        elif kind == "zoom":
            cam.zoom(math.exp(x * .004))
        elif kind == "leave":
            her.interest = min(her.interest, .3)
        elif kind == "up":
            self.release(self.hands.pop(who, None))
        elif kind in ("down", "turn"):
            if len(self.hands) < 5:
                hit = None if kind == "turn" else self.find(x, y)
                hand = dict(at=(x, y), start=(x, y), zone=hit[0] if hit else "", hit=hit, rub=0.0, turn=kind == "turn")
                self.hands[who] = hand
                if hit:
                    self.press(hand)
        elif kind == "move":
            her.gaze, her.interest = np.clip(np.array([x, y - .15]), -1, 1), 1.0
            hand = self.hands.get(who)
            if hand is None:
                self.over = (x, y)                                  # 한 장면에 움직임이 여럿 와도 step 에서 한 번만 찾는다
                return
            dx, dy = x - hand["at"][0], y - hand["at"][1]
            hand["at"] = (x, y)
            if hand["zone"]:
                hand["rub"] += math.hypot(dx, dy)
                return
            others = [o for o in self.hands.values() if o is not hand and not o["zone"]]
            if others:                                             # 두 손가락: 벌리면 가까이, 함께 밀면 위아래로
                a, b = np.array(others[0]["at"]), np.array([x, y])
                cam.zoom(np.linalg.norm(b - [dx, dy] - a) / max(np.linalg.norm(b - a), 1e-3))
                cam.goal["high"] = float(np.clip(cam.goal["high"] - dy * cam.goal["far"] * .12, .1, 1.7))
            elif hand["turn"]:                                     # 오른쪽 단추: 위아래로 옮긴다
                cam.goal["high"] = float(np.clip(cam.goal["high"] - dy * cam.goal["far"] / cam.f, .1, 1.7))
                cam.goal["yaw"] -= dx * 1.2
            else:
                cam.goal["yaw"] -= dx * 2.6 * min(cam.a, 1.4)
                cam.goal["pitch"] = float(np.clip(cam.goal["pitch"] - dy * .9, -.25, 1.1))

    def press(self, hand):
        her, (name, far, spot, extra) = self.her, hand["hit"]
        self.warm[name] = 1.0
        if name in ("머리카락", "머리"):
            x = her.hair.x
            d = np.linalg.norm(x - spot, axis=2)
            g, k = np.nonzero(d < .030)
            if name == "머리":                                      # 쓰다듬을 때는 겉의 빗은 머리만
                keep = her.hair.sort[g] == 0
                g, k = g[keep], k[keep]
            w = np.exp(-(d[g, k] / .017) ** 2)
            hand["hold"] = (g, k, w, x[g, k].copy())
        elif name in FABRIC:
            d = np.linalg.norm(her.cloth.x - spot, axis=1)
            i = np.flatnonzero(d < .09)
            hand["hold"] = (i, np.exp(-(d[i] / .040) ** 2) * .8, her.cloth.x[i].copy())
        elif name in FACE:
            if name in ("눈", "코"):
                her.blink()
        if self.quiet <= 0:
            n = self.said.get(name, -1) + 1
            self.said[name] = n
            self.out.append({"say": LINES[name][n % len(LINES[name])]})
            self.quiet = 2.6
        self.out.append({"hand": "grabbing" if "hold" in hand or name == "손" else "pointer"})

    def release(self, hand):
        if not hand:
            return
        self.out.append({"hand": "default"})
        self.hover = ""
        if hand["zone"] == "손" and hand["rub"] < .02 and hand["hit"][3] == "left":     # 왼손을 톡 치면 자세를 바꾼다
            self.her.hush = not self.her.hush
            self.out.append({"hush": self.her.hush})

    def drag(self, hand):
        """손이 끌고 간 만큼: 닿은 자리를 지나는, 화면과 나란한 면 위에서 잰다."""
        cam, (_, far, spot, _) = self.her.camera, hand["hit"]
        ray = cam.ray(*hand["at"])
        front = -cam.look[2, :3]
        t = ((spot - cam.eye) @ front) / max(ray @ front, .1)
        return cam.eye + ray * t - spot

    def step(self, dt):
        her = self.her
        self.quiet = max(0.0, self.quiet - dt)
        if self.over and not self.hands:
            hit = self.find(*self.over)
            name = hit[0] if hit else ""
            if name != self.hover:
                self.hover = name
                self.out.append({"hand": "grab" if name in ("머리카락", "머리", "손") or name in FABRIC else "pointer" if name else "default"})
        self.over = None
        hair, cloth = [], []
        push, touch = np.zeros(3), np.zeros(3)
        her.reach = {"left": np.zeros(3), "right": np.zeros(3)}
        turn = her.matrix[her.i["head"]][:, :3].astype(float)
        for hand in self.hands.values():
            name = hand["zone"]
            if not name:
                continue
            self.warm[name] = 1.0
            d = self.drag(hand)
            size = np.linalg.norm(d)
            short = lambda most: d * min(1, most * math.tanh(size / most) / max(size, 1e-9))
            local = d @ turn
            if name in ("머리카락", "머리"):
                g, k, w, start = hand["hold"]
                move = short(.30 if name == "머리카락" else .035)
                hair.append((g, k, w, start + move))
                pull = np.clip(local, -.2, .2)
                touch += [pull[0] * 60, -pull[1] * 40, -pull[0] * 50] if name == "머리카락" else [local[0] * 40, 5 - local[1] * 30, -local[0] * 70]
            elif name in FABRIC:
                i, w, start = hand["hold"]
                move = short(FABRIC[name])
                if name == "옷자락":
                    move[1] = min(move[1], .008)                       # 옷자락은 들추지 않는다
                cloth.append((i, w, start + move))
            elif name in ("손", "반지"):
                her.reach[hand["hit"][3]] = short(.22)
            elif name == "귀":
                touch += [0, 2, 9 * (1 if hand["hit"][3][0] > 0 else -1)]
            else:
                q = hand["hit"][3]
                her.poke[:] = [*q, .017 if name in ("볼", "턱", "이마") else .010]
                pinch = local * min(1, .010 * math.tanh(size / .010) / max(size, 1e-9))
                push = pinch - np.array([0, 0, .0045])                  # 누르면 들어가고, 끌면 살이 따라온다
                touch += [np.clip(local[0] * 150, -8, 8) - q[0] * 40, np.clip(-local[1] * 100, -6, 6), 0]
        her.push = push
        her.touch += (np.clip(touch, -22, 22) - her.touch) * (1 - math.exp(-9 * dt))
        join = lambda many: tuple(np.concatenate(v) for v in zip(*many)) if many else None
        her.hair.grab, her.cloth.grab = join(hair), join(cloth)
        her.extra = {}
        for name in list(self.warm):
            self.warm[name] *= math.exp(-dt * .9)
            if self.warm[name] < .03:
                del self.warm[name]
                continue
            for k, v in FEEL[name].items():
                her.extra[k] = max(her.extra.get(k, 0), v * min(1, self.warm[name] * 1.4))
        out, self.out = self.out, []
        return out
