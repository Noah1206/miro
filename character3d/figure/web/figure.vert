#version 300 es
// 점 하나의 자리: 표정(모프)을 더하고, 뼈대로 옮기고, 카메라로 비춘다. 값은 모두 파이썬이 보낸다.
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location=0) in vec3 aAt;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in uvec4 aJoint;
layout(location=4) in vec4 aWeight;
layout(location=5) in vec4 aPaint;      // 가려진 정도, 외곽선 굵기, 정점 색 두 칸
layout(location=6) in vec3 aFold;       // 천의 주름: 매끈한 면에서 튀어나온 만큼
layout(location=7) in vec3 aCrease;     // 주름이 기울인 법선
uniform float uFold;
uniform sampler2D uBones;               // 한 줄에 뼈 하나: 3x4 행렬
uniform sampler2D uMorphs;
uniform vec2 uFaces[12];                // 지금 쓰는 표정만: 번호, 세기
uniform int uMorphPoints;
uniform vec4 uPoke[2];                  // 누른 자리와 당긴 만큼
uniform mat4 uView, uLightView;
uniform vec3 uEye;
uniform float uSwell, uNear;
uniform int uPass;                      // 0 그리기, 1 외곽선, 2 그림자
out vec3 vAt, vNormal;
out vec2 vUv;
out vec4 vPaint, vLit;

void main() {
  vec3 p = aAt + aFold * uFold, n = normalize(aNormal + aCrease * 2. * uFold);
  p += n * max(-dot(aFold, n) * uFold, 0.) * .7;                  // 깊은 골이 몸속으로 파고들지 않게
  if (gl_VertexID < uMorphPoints)
    for (int k = 0; k < 12 && uFaces[k].y != 0.; k++) {
      int i = int(uFaces[k].x) * uMorphPoints + gl_VertexID;
      p += uFaces[k].y * texelFetch(uMorphs, ivec2(i % 2048, i / 2048), 0).xyz;
    }
  if (gl_VertexID < uMorphPoints) { vec3 d = aAt - uPoke[0].xyz; p += uPoke[1].xyz * exp(-dot(d, d) / (uPoke[0].w * uPoke[0].w)); }
  vec4 a = vec4(0), b = vec4(0), c = vec4(0);
  for (int k = 0; k < 4; k++) {
    int j = int(aJoint[k]);
    a += aWeight[k] * texelFetch(uBones, ivec2(0, j), 0);
    b += aWeight[k] * texelFetch(uBones, ivec2(1, j), 0);
    c += aWeight[k] * texelFetch(uBones, ivec2(2, j), 0);
  }
  vec4 h = vec4(p, 1);
  vAt = vec3(dot(a, h), dot(b, h), dot(c, h));
  vNormal = normalize(vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n)));
  vUv = aUv;
  vPaint = aPaint;
  vLit = uLightView * vec4(vAt + vNormal * 0.004, 1);
  if (uPass == 2) { gl_Position = uLightView * vec4(vAt, 1); return; }
  if (uPass == 1) vAt += vNormal * uSwell * aPaint.y * clamp(distance(uEye, vAt), 0.3, 2.5);
  gl_Position = uView * vec4(vAt + normalize(uEye - vAt) * uNear, 1);      // 겉옷은 속옷감보다 조금 앞에 그린다
}
