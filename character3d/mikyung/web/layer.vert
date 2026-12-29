#version 300 es
// 자리 계산은 모두 파이썬이 했다. 여기서는 받은 값을 깊이로 바꾸고, 외곽선을 그릴 때만 면을 조금 부풀린다.
precision highp float;
layout(location = 0) in vec4 aPlace;      // 화면 자리 x, y, 거리 w, 밝기
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec3 aNormal;     // 보는 쪽에서 본 면의 방향
layout(location = 3) in vec3 aWrap;       // 감은 결의 자리와 몫
out vec2 vUv;
out vec3 vWrap;
out float vLit;
out vec3 vNormal;
uniform float uSwell, uNearer;            // 외곽선의 굵기, 앞으로 당기는 몫
uniform vec2 uSize;                       // 화면의 너비 ÷ 높이, 한 픽셀의 크기
uniform bool uWhole;                      // 화면을 다 덮는 방
void main() {
  vUv = aUv; vWrap = aWrap; vLit = aPlace.w; vNormal = aNormal;
  if (uWhole) { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; vUv = vec2(q.x, -q.y) * 0.5 + 0.5; gl_Position = vec4(q, 0.999, 1.0); return; }
  float w = aPlace.z;
  vec2 grow = normalize(aNormal.xy + 1e-5) * min(1.0, length(aNormal.xy) * 1.6) * uSwell;
  gl_Position = vec4(aPlace.xy + vec2(grow.x / uSize.x, grow.y), ((w - uNearer) - 0.7) / 0.7 * w * 2.0 - w, w);
}
