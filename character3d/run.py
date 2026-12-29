#!/usr/bin/env python3
"""한 줄 실행: python3 character3d/run.py

처음 실행할 때 이 폴더 안에 가상환경(.venv)을 만들고 numpy 와 opencv 를 넣는다. 컴퓨터의 다른 파이썬 설정은 건드리지 않는다.
"""
import argparse
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if sys.version_info < (3, 9):
    raise SystemExit("파이썬 3.9 이상이 필요합니다. 지금 버전: " + sys.version.split()[0])


def prepare() -> None:
    try:
        import cv2  # noqa: F401
        import numpy  # noqa: F401
        return
    except ImportError:
        pass
    env = HERE / ".venv"
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if Path(sys.prefix).resolve() == env.resolve():
        raise SystemExit("numpy 나 opencv 를 불러오지 못했습니다. character3d/.venv 폴더를 지우고 다시 실행해 주세요.")
    if not python.exists() or subprocess.run([str(python), "-c", "import numpy, cv2"], capture_output=True).returncode:
        print("처음 준비하는 중: 가상환경, numpy, opencv (한 번만, 인터넷 필요)…", flush=True)
        subprocess.check_call([sys.executable, "-m", "venv", str(env)])
        subprocess.check_call([str(python), "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "-r", str(HERE / "requirements.txt")])
    raise SystemExit(subprocess.call([str(python), str(HERE / "run.py")] + sys.argv[1:]))


def main() -> None:
    a = argparse.ArgumentParser(description="윤미경 3D")
    a.add_argument("--port", type=int, default=8765)
    a.add_argument("--no-open", action="store_true", help="브라우저를 저절로 열지 않는다")
    a.add_argument("--sharp", type=float, default=1.0, help="그리는 해상도 배율. 느리면 0.7, 더 선명하게는 1.5")
    a.add_argument("--picture", action="store_true", help="원본 그림을 입힌 이전 버전으로 연다")
    a.add_argument("--art", help="이전 버전이 쓸 기준 그림(01.jpg)의 위치. 없으면 이 컴퓨터에서 찾거나 공개된 표지를 내려받는다")
    o = a.parse_args()
    prepare()
    import asyncio
    import webbrowser
    sys.path.insert(0, str(HERE))
    if o.picture:
        from mikyung.server import run
    else:
        from figure.server import run
        print("머리카락을 심고 옷을 입히는 중… (15초쯤)", flush=True)
    try:
        asyncio.run(run("127.0.0.1", o.port, o.sharp, o.art, None if o.no_open else webbrowser.open))
    except KeyboardInterrupt:
        print("\n또 놀러 와.")


if __name__ == "__main__":
    main()
