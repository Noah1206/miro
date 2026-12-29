# 만질 수 있는 3D 윤미경

miro 작품 「니 엄마 잘먹겠습니다」의 윤미경을 전신 3D로 빚어, 머리카락과 옷 주름까지 직접 당기고 만지는 로컬 웹 프로그램입니다.
miro 앱과는 따로 돌아가며, 앱의 코드는 건드리지 않습니다.

## 실행

파이썬 3.9 이상이 있으면 저장소 폴더에서 한 줄이면 됩니다.

```
python3 character3d/run.py
```

numpy 와 opencv 가 없으면 처음 한 번만 `character3d/.venv` 에 받습니다. 준비가 끝나면 브라우저가 `http://localhost:8765` 을 엽니다. 끝낼 때는 터미널에서 Ctrl+C 를 누릅니다.

| 옵션 | 뜻 |
| --- | --- |
| `--port 9000` | 다른 포트로 연다 |
| `--no-open` | 브라우저를 자동으로 열지 않는다 |
| `--sharp 0.7` | 그리는 해상도의 배율(느리면 낮추고, 더 선명하게는 1.5) |
| `--picture` | 원본 그림을 입힌 이전 버전으로 연다 |

## 조작

- 앞머리와 묶은 머리, 소매, 목깃, 옷자락을 잡아당깁니다. 옷감은 끌려가며 새 주름이 접힙니다.
- 머리는 쓰다듬고, 볼·코·턱은 누르고, 손은 잡아끕니다. 왼손을 톡 치면 "쉿" 자세로 바뀝니다. 가슴, 골반, 다리는 반응하지 않습니다.
- 빈 곳을 끌면 둘레를 돌고, 휠이나 두 손가락으로 다가갑니다. 오른쪽 단추로 끌면 위아래로 옮깁니다.
- 조정판에서 가닥 수·굵기·뭉침·곱슬·볼륨·길이·윤기, 주름 깊이·넉넉함·빳빳함, 고개, 눈, 숨, 빛을 바꿉니다. `빗은 모양 유지` 를 올리고 당기면 그 모양이 남습니다.

## 옷을 새로 짓기

옷은 옷본의 숫자에서 나옵니다. `figure/cloth.py` 의 `CUT` 에서 품, 소매 길이, 치마 폭을 고치고 다시 입힙니다. 1분쯤 걸립니다.

```
cd character3d && python3 -m figure.tailor
```

## 구조

| 파일 | 맡은 일 |
| --- | --- |
| `figure/head.py`, `body.py` | 원본에서 잰 치수로 얼굴과 몸을 빚는다. 눈, 입 모양, 손톱, 반지, 구두 |
| `figure/hair.py`, `strands.py` | 머리카락이 흐르는 길과 길잡이 가닥 345줄, 그 물리. 보이는 4만여 가닥은 길잡이 사이를 잇는다 |
| `figure/cloth.py`, `tailor.py` | 옷본, 봉제, 몸에 부딪히는 천 시뮬레이션. 결과가 `clothes.npz` |
| `figure/wear.py` | 실행 중에 움직이는 옷감(마디 약 1,800개) |
| `figure/rig.py`, `touch.py` | 표정, 숨, 눈길, 팔의 역기구학, 만지기와 반응 |
| `figure/paint.py` | 피부, 눈동자, 뜨개 결 같은 무늬를 코드로 그린다 |
| `figure/web/` | 그리기만 하는 JavaScript 와 GLSL |
| `mikyung/` | 원본 그림을 입힌 이전 버전 |

모양, 물리, 반응은 모두 파이썬이 계산합니다. JavaScript 와 GLSL 이 남은 까닭은 두 가지입니다. 브라우저의 그래픽 카드는
GLSL 로만 다룰 수 있고, 손의 움직임을 받아 파이썬에 보내는 일은 브라우저 안에서만 할 수 있습니다.

## 추정한 곳

원본은 얼굴과 어깨까지만 그려져 있습니다. **치마, 구두, 다리, 뒤통수, 니트의 등은 추정입니다.** 저장소가 공개되어 있어 원본 그림은 넣지 않았습니다.

## 가져온 것과 참고한 것

- 바탕 얼굴, 몸, 손, 뼈대: VRoid 공식 샘플 `HairSample_Female`(CC0). `tools/extract.py` 로 필요한 부분만 뽑아 `figure/base.npz` 에 두었고, 비례와 얼굴은 원본에 맞게 다시 빚었습니다.
- 코드는 가져오지 않고 방식만 참고한 것: [AnyHair](https://github.com/baitouwuya/any-hair)(Apache-2.0)와 [mesh-2-hair](https://github.com/vibegameengine/mesh-2-hair)(MIT)의 길잡이 가닥, [MRelay 의 재단 작업 노트](https://github.com/2233admin/MRelay/issues/65), [andrewtdiz/anime-pilot](https://github.com/andrewtdiz/anime-pilot)(MIT)의 코드로 만드는 캐릭터, Live2D 방식의 리깅과 물리, [mintotukinogg 의 제작기](https://note.com/mintotukinogg/n/n0b28fd1767dd).
