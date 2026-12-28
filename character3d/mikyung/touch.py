"""손. 화면의 한 점이 어느 레이어의 어디에 닿는지 찾고, 닿은 곳마다 다르게 반응한다.

반응하는 곳은 머리, 얼굴, 귀, 머리카락, 손, 어깨다. 그 밖의 몸은 빈 곳과 같이 다룬다.
"""
from __future__ import annotations

import math

import numpy as np

from .model import in_face
from .rig import MOODS, Mikyung, smooth

LINES = {
    "머리": ["어머, 아줌마 머리를 왜 쓰다듬어~", "…이런 거 오랜만이네.", "헝클어지잖니, 살살."],
    "이마": ["열은 없는데?", "아줌마 걱정해 주는 거야?"],
    "볼": ["얘, 볼은 왜 찔러~", "안 늘어나, 그만해.", "후후, 재밌니?"],
    "코": ["읏, 간지러워.", "코는 왜~"],
    "입": ["쉿… 준서 깨겠다.", "할 말 있어?"],
    "턱": ["간지럽다니까.", "뭐 묻었니?"],
    "눈": ["어머, 깜짝이야.", "눈은 조심해야지."],
    "점": ["이 점? 어릴 때부터 있었어."],
    "귀": ["귀, 귀는 간지러워.", "뭐라고? 안 들려~"],
    "머리카락": ["당기면 아파~", "머리 묶은 거 풀리겠다."],
    "손": ["손이 차네. 밥은 먹었니?", "비밀이야, 알았지?", "아줌마 손 거칠지?"],
    "반지": ["…이건 그냥, 습관이야.", "반지는 왜 봐."],
    "옷": ["옷 늘어나, 살살 당겨.", "이거 손뜨개야.", "주름지잖니~"],
    "어깨": ["어깨 주물러 주게? 고마워라.", "시원하다~", "밥 더 먹고 가."],
}
GRAB = ("머리카락", "볼", "손", "옷", "어깨")


class Touch:
    def __init__(self, her: Mikyung):
        self.her = her
        self.hands: dict[int, dict] = {}
        self.warm = {k: 0.0 for k in LINES}       # 부위마다 남아 있는 느낌, 0~1
        self.quiet = 0.0                          # 다음 말까지 쉬는 시간
        self.said: dict[str, int] = {}
        self.out: list[dict] = []
        self.hover = ""
        self.side = "L"
        self.surprise = 0.0

    # ───── 어디에 닿았나 ─────
    def find(self, x: float, y: float):
        """(부위, 표면, 원본 좌표, 쉬는 자리의 점, 거리). 보는 쪽을 향한 삼각형 가운데 가장 가까운 것."""
        her, best = self.her, None
        for name, part in her.parts.items():
            spot = her.out["at"][part["start"]:part["stop"]]
            q = spot[:, :2] / spot[:, 2:3]
            if x < q[:, 0].min() or x > q[:, 0].max() or y < q[:, 1].min() or y > q[:, 1].max():
                continue
            a, b, c = (q[part["faces"][:, i]] for i in range(3))
            area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
            safe = np.where(np.abs(area) < 1e-12, 1e-12, area)
            u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (y - a[:, 1]) * (c[:, 0] - a[:, 0])) / safe
            v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])) / safe
            for i in np.nonzero((area > 0) & (u >= 0) & (v >= 0) & (u + v <= 1))[0]:
                w = np.array([1 - u[i] - v[i], u[i], v[i]])
                f = part["faces"][i]
                far = float(w @ spot[f, 2])
                if best and far >= best[4]:
                    continue
                if isinstance(part["paint"], str) and name != "back":
                    s, t = w @ part["uv"][f]
                    image = her.model["layers"][part["paint"]][0]
                    h, wide = image.shape[:2]
                    if image[min(h - 1, max(0, int(t * h))), min(wide - 1, max(0, int(s * wide))), 3] < 110:
                        continue
                px = w @ part["px"][f]
                best = (self.zone(name, *px), name, px, w @ part["p"][f], far, int(f[0]))
        return best if best and best[0] else None

    @staticmethod
    def zone(layer: str, px: float, py: float) -> str:
        if layer.startswith("ear"):
            return "귀"
        if layer.startswith("lock"):                   # 정수리는 쓰다듬고, 그 아래는 잡는다
            return "머리" if py < (150 if layer == "lockfront" else 260) else "머리카락"
        if layer == "back":
            return "머리"
        if layer in ("neck", "nape", "collar", "collarback", "under"):
            return ""
        if layer.startswith("hand"):
            return "반지" if math.hypot(px - 696, py - 930) < 34 else "손"
        if layer == "bodyback":
            return "어깨" if py < 960 else "옷"
        if layer == "body":                            # 앞쪽은 어깨와 소매만
            return "" if 120 < px < 1080 and py >= 1010 or 260 < px < 900 else "어깨" if py < 960 else "옷"
        a, b = in_face(px, py)
        if layer == "hair":
            return "머리" if py < 330 else "머리카락"
        if math.hypot(px - 816, py - 582) < 13:
            return "점"
        if abs(abs(a - 2) - 142) < 86 and abs(b) < 34:
            return "눈"
        if b < -34:
            return "이마"
        if abs(a - 10) < 34 and b < 150:
            return "코"
        if abs(a) < 100 and 168 < b < 262:
            return "입"
        return "턱" if b >= 262 else "볼"

    # ───── 손의 움직임 ─────
    def handle(self, event: list) -> None:
        kind, x, y = event[:3]
        who = event[3] if len(event) > 3 else 0
        her, cam = self.her, self.her.camera
        if kind == "set":
            if x == "mood" and y in MOODS:
                her.mood = y
                her.blink()
            elif x in her.knob:
                her.knob[x] = float(y)
        elif kind == "home":
            her.groom.memory[:] = 0
            her.cloth.set[:] = 0
            cam.goal = [0.0, 0.0, 1.0]
            cam.yaw = math.remainder(cam.yaw, 2 * math.pi)
        elif kind == "zoom":
            self.zoom(math.exp(x * .004))
        elif kind == "leave":
            her.interest = min(her.interest, .3)
        elif kind == "up":
            self.release(self.hands.pop(who, None))
        elif kind in ("down", "turn"):
            if len(self.hands) > 4:
                return
            hit = None if kind == "turn" else self.find(x, y)
            hand = dict(at=(x, y), start=(x, y), zone=hit[0] if hit else "", hit=hit, rub=0.0)
            self.hands[who] = hand
            if hit:
                self.press(hand)
        elif kind == "move":
            her.gaze, her.interest = np.clip(np.array([x, y - .22]), -1, 1), 1.0
            hand = self.hands.get(who)
            if hand is None:
                hit = self.find(x, y)
                name = hit[0] if hit else ""
                if name != self.hover:
                    self.hover = name
                    self.out.append({"hand": "grab" if name in GRAB else "pointer" if name else "default"})
                return
            dx, dy = x - hand["at"][0], y - hand["at"][1]
            hand["at"] = (x, y)
            if not hand["zone"]:
                others = [h for h in self.hands.values() if h is not hand and not h["zone"]]
                if others:                                     # 두 손가락: 벌리면 가까이
                    a, b = np.array(others[0]["at"]), np.array([x, y])
                    self.zoom(np.linalg.norm(b - [dx, dy] - a) / max(np.linalg.norm(b - a), 1e-3))
                else:
                    cam.goal[0] -= dx * 2.6 * cam.size[0] / max(cam.size)
                    cam.goal[1] = min(.5, max(-.35, cam.goal[1] - dy * .9))
                return
            hand["rub"] = min(1.0, hand["rub"] + math.hypot(dx, dy) * 4)
            self.drag(hand, x, y, dx, dy)

    def zoom(self, k: float) -> None:
        cam = self.her.camera
        cam.goal[2] = float(min(1.0, max(.34, cam.goal[2] * k)))

    def press(self, hand: dict) -> None:
        her, (zone, layer, px, p, _, corner) = self.her, hand["hit"]
        feel = her.knob["feel"]
        self.warm[zone] = max(self.warm[zone], .5)
        self.side = "L" if in_face(*px)[0] < 0 else "R"
        out = -1 if self.side == "L" else 1
        if layer == "face":
            her.poke = p.copy()
            inward = {"볼": 16, "코": 9, "턱": 10, "입": 6, "이마": 4, "눈": 5, "점": 8}[zone]
            her.pulled = np.array([-out * inward * (zone == "볼") * .8, {"코": -5, "턱": 8}.get(zone, 0), -inward * 1.4])
            her.p.kick("yaw", -out * 22 * feel * (zone == "볼"))
        if zone in ("코", "눈"):
            her.blink()
            her.p.kick("pitch", -34 * feel)
        if zone == "귀":
            her.p.kick("ear", 9 * feel)
            her.p.kick("roll", 26 * feel)
        if zone == "반지":
            self.surprise = 1.0
        if zone == "머리카락":
            part = her.parts[layer]
            if "locks" in part:
                each = len(part["p"]) // (part["locks"].stop - part["locks"].start)
                hand["pull"] = her.groom.grab(part["locks"].start + corner // each, p)
        if zone in ("옷", "어깨"):
            hand["pull"] = her.cloth.grab(p + her.cloth.near(p))
        if zone == "손":
            hand["lowered"] = her.knob["hand"]
        self.speak(zone)

    def drag(self, hand: dict, x: float, y: float, dx: float, dy: float) -> None:
        her, (zone, layer, _, _, far, _) = self.her, hand["hit"]
        self.warm[zone] = min(1.0, self.warm[zone] + .012)
        move = her.camera.back(x, y, far) - her.camera.back(*hand["start"], far)
        size = float(np.linalg.norm(move))
        if layer == "face":
            most = {"볼": 46, "코": 14, "턱": 20, "입": 12, "이마": 14, "눈": 10, "점": 24}[zone]
            if size > 1e-6:
                her.pulled = her.head[:3, :3].T @ move / size * most * math.tanh(size / (most * 2.2))
        elif "pull" in hand:
            most = 420 if zone == "머리카락" else 130
            hand["pull"]["move"] = move * (most * math.tanh(size / most) / max(size, 1e-6))
            if zone != "머리카락":
                hand["pull"]["move"] = her.body[:3, :3].T @ hand["pull"]["move"]
        elif zone == "손":
            # 잡아 내리면 손이 내려가고, 올리면 다시 입술에 댄다.
            change = -dy * her.camera.half[1] / 380
            base = MOODS[her.mood].get("hand", 0)
            her.knob["hand"] = float(np.clip(her.knob["hand"] + change, -base, 1 - base))
            self.out.append({"set": ["hand", max(0.0, her.knob["hand"])]})
        elif zone == "귀":
            her.p.kick("ear", (abs(dx) + abs(dy)) * 30)

    def release(self, hand) -> None:
        if not hand or not hand["zone"]:
            return
        if hand["hit"][1] == "face":
            self.her.pulled = np.zeros(3)
        if hand["zone"] == "손":
            base = MOODS[self.her.mood].get("hand", 0)
            total = base + self.her.knob["hand"]
            self.her.knob["hand"] = (1.0 if total > .4 else 0.0) - base        # 가까운 쪽으로 마저 움직인다
            self.out.append({"set": ["hand", max(0.0, self.her.knob["hand"])]})

    def speak(self, zone: str) -> None:
        if self.quiet > 0:
            return
        lines = LINES[zone]
        i = self.said.get(zone, -1) + 1
        self.said[zone] = i
        self.out.append({"say": lines[i % len(lines)]})
        self.quiet = 1.6

    # ───── 한 장면 ─────
    def step(self, dt: float) -> list[dict]:
        her, warm = self.her, self.warm
        self.quiet = max(0.0, self.quiet - dt)
        self.surprise = max(0.0, self.surprise - dt / 1.6)
        held = {h["zone"] for h in self.hands.values()}
        for k in warm:
            if k not in held:
                warm[k] = max(0.0, warm[k] - dt / 1.5)
        pulls = {k: [h["pull"] for h in self.hands.values() if "pull" in h and (h["zone"] == "머리카락") == k] for k in (True, False)}
        her.groom.held, her.cloth.held, her.groom.brush = pulls[True], pulls[False], None
        extra: dict[str, float] = {}

        def add(**values):
            for k, v in values.items():
                extra[k] = extra.get(k, 0.0) + v * her.knob["feel"]
        side = -1 if self.side == "L" else 1
        for h in self.hands.values():
            if h["zone"] in ("머리", "이마") and h["rub"] > 0:
                x, y = h["at"]
                at = her.camera.back(x, y, h["hit"][4])
                was = h.get("was", at)
                her.groom.brush = (at, np.clip((at - was) / max(dt, 1e-3), -900, 900))
                h["was"] = at
        s = lambda k: float(smooth(0, 1, warm[k]))
        # 쓰다듬으면 눈을 감고 손 쪽으로 고개를 기댄다.
        a = max(s("머리"), .7 * s("이마"))
        add(openL=-.95 * a, openR=-.95 * a, browL=6 * a, browR=6 * a, pitch=4 * a, roll=5 * a * side, blush=.25 * a)
        a = s("볼")
        add(**{"open" + self.side: -.75 * a, "blush": .45 * a, "roll": -3 * a * side})
        a = max(s("턱"), .6 * s("입"))
        add(pitch=-7 * a, openL=-.4 * a, openR=-.4 * a, blush=.2 * a)
        a = max(s("눈"), s("코"))
        add(openL=-1.0 * a, openR=-1.0 * a, browL=-5 * a, browR=-5 * a, tiltL=4 * a, tiltR=-4 * a)
        a = s("귀")
        add(roll=-7 * a, openL=-.5 * a, openR=-.3 * a, blush=.5 * a, yaw=6 * a)
        a = s("머리카락")
        add(browL=-3 * a, browR=-3 * a, tiltL=5 * a, tiltR=-5 * a, eyeX=-6 * a)
        a = s("반지")
        add(eyeY=5 * a, eyeX=2 * a, pitch=5 * a, browL=5 * a, browR=5 * a, tiltL=-6 * a, tiltR=6 * a, blush=-.4 * a)
        a = s("어깨")
        add(openL=-.6 * a, openR=-.6 * a, roll=4 * a, pitch=3 * a)
        her.extra = extra
        her.lips = "오" if self.surprise > .35 or s("눈") > .6 else "다묾" if s("반지") > .3 else "미소" if s("머리") > .5 and her.p["hand"] > .5 else None
        out, self.out = self.out, []
        return out
