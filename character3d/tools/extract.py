"""바탕이 되는 인체를 꺼낸다: VRoid 공식 샘플 HairSample_Female (CC0) → figure/base.npz

이 파일은 바탕을 다시 만들 때만 쓴다. 프로그램을 실행하는 데는 필요 없다.
    python3 tools/extract.py HairSample_Female.vrm
얼굴·몸·손의 면, 뼈대, 피부 가중치, 표정(모프)만 가져오고 머리카락과 옷, 그림은 가져오지 않는다.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

TYPES = {5120: "i1", 5121: "u1", 5122: "i2", 5123: "u2", 5125: "u4", 5126: "f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
FACE = {"FaceMouth": "mouth", "EyeWhite": "white", "FaceEyeline": "line", "FaceEyelash": "lash", "FaceBrow": "brow", "EyeIris": "iris", "Face_00_SKIN": "face"}
MORPHS = {"BRW_Angry": "browDown", "BRW_Fun": "browFun", "BRW_Joy": "browJoy", "BRW_Sorrow": "browSad", "BRW_Surprised": "browUp",
          "EYE_Close_L": "shutL", "EYE_Close_R": "shutR", "EYE_Joy_L": "smileL", "EYE_Joy_R": "smileR", "EYE_Surprised": "wide", "EYE_Angry": "eyeAngry", "EYE_Sorrow": "eyeSad", "Eye_Fun": "eyeFun",
          "MTH_Fun": "mouthFun", "MTH_Joy": "mouthJoy", "MTH_Angry": "mouthAngry", "MTH_Sorrow": "mouthSad", "MTH_Surprised": "mouthO", "MTH_Up": "mouthUp", "MTH_Down": "mouthDown",
          "MTH_A": "A", "MTH_I": "I", "MTH_U": "U", "MTH_E": "E", "MTH_O": "O"}


def main(path, out):
    data = Path(path).read_bytes()
    n, = struct.unpack("<I", data[12:16])
    doc, blob = json.loads(data[20:20 + n]), data[28 + n:]

    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        c = WIDTH[a["type"]]
        return np.frombuffer(blob, "<" + TYPES[a["componentType"]], a["count"] * c, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, c)

    vrm = doc["extensions"]["VRM"]
    if vrm["meta"]["licenseName"] != "CC0":
        raise SystemExit("CC0 모델이 아닙니다: " + vrm["meta"]["licenseName"])
    human = {b["node"]: b["bone"] for b in vrm["humanoid"]["humanBones"]}
    nodes = doc["nodes"]
    parent = {c: i for i, node in enumerate(nodes) for c in node.get("children", [])}

    def lift(i):                                     # 사람 뼈가 나올 때까지 위로
        while i is not None and i not in human:
            i = parent.get(i)
        return i

    def world(i):
        p = np.zeros(3)
        while i is not None:
            p += nodes[i].get("translation", [0, 0, 0])
            i = parent.get(i)
        return p

    order = []

    def walk(i):
        if i in human:
            order.append(i)
        for c in nodes[i].get("children", []):
            walk(c)

    for root in doc["scenes"][0]["nodes"]:
        walk(root)
    slot = {n: k for k, n in enumerate(order)}
    face_front = np.array([-1.0, 1, -1])             # 이 모델은 -z 를 본다. 보는 사람 쪽(+z)으로 돌린다
    store = dict(bones=np.array([human[i] for i in order]), parents=np.array([slot.get(lift(parent.get(i)), -1) for i in order]),
                 joints=np.array([world(i) * face_front for i in order], np.float32))
    for mesh in doc["meshes"]:
        if mesh["name"].startswith("Hair"):
            continue
        skin = next(doc["skins"][node["skin"]] for node in nodes if node.get("mesh") == doc["meshes"].index(mesh))
        remap = np.array([slot[lift(j)] if lift(j) is not None else 0 for j in skin["joints"]])
        names = mesh.get("extras", {}).get("targetNames") or mesh["primitives"][0].get("extras", {}).get("targetNames", [])
        parts = {}
        for prim in mesh["primitives"]:
            name = doc["materials"][prim["material"]]["name"]
            part = next((v for k, v in FACE.items() if k in name), None) if mesh["name"].startswith("Face") else "body" if "Body" in name else None
            if part:
                parts.setdefault(part, []).append(prim)
        for part, prims in parts.items():
            faces = np.concatenate([read(p["indices"]).reshape(-1, 3) for p in prims]).astype(np.int64)
            a = prims[0]["attributes"]
            used, faces = np.unique(faces, return_inverse=True)
            store[part + "_p"] = read(a["POSITION"])[used] * face_front.astype(np.float32)
            store[part + "_uv"] = read(a["TEXCOORD_0"])[used]
            store[part + "_f"] = faces.reshape(-1, 3).astype(np.uint16)
            store[part + "_j"] = remap[read(a["JOINTS_0"])[used]].astype(np.uint8)
            store[part + "_w"] = read(a["WEIGHTS_0"])[used].astype(np.float32)
            store[part + "_g"] = np.concatenate([np.full(doc["accessors"][p["indices"]]["count"] // 3, k) for k, p in enumerate(prims)]).astype(np.uint8)
            for k, target in enumerate(names):
                key = next((v for m, v in MORPHS.items() if target.endswith("Fcl_" + m)), None)
                if key and part != "body":
                    d = read(prims[0]["targets"][k]["POSITION"])[used] * face_front.astype(np.float32)
                    if np.abs(d).max() > 1e-5:
                        store["%s_m_%s" % (part, key)] = d
    np.savez_compressed(out, **store)
    print(out, {k: v.shape for k, v in store.items() if "_m_" not in k})


if __name__ == "__main__":
    main(sys.argv[1], Path(__file__).resolve().parents[1] / "figure" / "base.npz")
