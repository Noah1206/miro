#version 300 es
// 그림을 표면에 입힌다. 얼굴만은 Live2D 처럼 눈꺼풀·눈썹·입을 픽셀마다 움직여야 해서 여기서 처리한다.
precision highp float;
in vec2 vUv;
in float vLit;
in vec3 vNormal;
in vec3 vWrap;
out vec4 color;
uniform sampler2D uArt, uBare, uMouths, uBalls;
uniform int uKind;                 // 0 그림, 1 얼굴, 2 머리카락 위로 비치는 눈썹과 속눈썹, 3 방, 4 단색, 5 외곽선
uniform vec3 uColor, uInk;
uniform int uEdge;                 // 1 면이 윤곽을 따라 잘려 있어 오려 낼 것이 없음, 2 끝이 성긴 머리 묶음
uniform bool uInside;              // 뒷머리의 안쪽
uniform float uRim;                // 머리카락 가장자리의 역광
uniform vec4 uRoom;                // 방 그림에서 보이는 곳
uniform sampler2D uOver;           // 옆과 뒤에 감는 결
uniform vec3 uSeen;                // 눈썹이 비치는 정도, 옆으로 돌아간 정도, 화면의 반높이
uniform vec4 uFace;                // 얼굴 레이어의 왼쪽 위와 크기(원본 픽셀)
uniform vec4 uBallAt[2];           // 눈 그림의 왼쪽 위와 한 칸의 크기
uniform vec4 uEye[2];              // 안쪽 구석, 바깥으로 가는 방향 × 길이
uniform vec4 uLid[48];             // 눈마다 24칸: 원본의 윗선, 원본의 아랫선, 지금의 윗선, 지금의 아랫선
uniform vec4 uGaze;                // 눈동자의 옮김 x y, 크기, 원본에서 벗어난 정도
uniform vec4 uBrow[2];             // 눈썹 가운데 x y, 올림, 기울임
uniform vec4 uMouth;               // 앞 모양, 뒤 모양, 섞는 정도, 홍조
uniform vec4 uMouthAt;             // 입 칸의 왼쪽 위와 크기
uniform vec2 uTone;                // 입체 그늘, 방의 밝기

vec4 lids(int e, float u) {
  float t = clamp(u, 0.0, 1.0) * 23.0;
  int i = e * 24 + int(min(t, 22.0));
  return mix(uLid[i], uLid[i + 1], t - float(int(min(t, 22.0))));
}

void main() {
  if (uKind == 3) { color = vec4(texture(uArt, uRoom.xy + vUv * uRoom.zw).rgb * uTone.y, 1.0); return; }
  vec4 plain = uKind == 4 ? vec4(uColor, 1.0) : texture(uArt, vUv);
  plain.a = clamp((plain.a - 0.5) / max(fwidth(plain.a), 0.004) + 0.5, 0.0, 1.0);          // 오려 낸 가장자리를 또렷하게
  if (uEdge == 1) plain.a = 1.0;
  // 성긴 머리끝의 틈으로는 묶음의 속이나 먼 쪽 외곽선이 아니라 그 뒤의 옷이 보여야 한다
  if (uEdge == 2 && ((uKind == 5 && normalize(vNormal).z < -0.25) || (uKind != 5 && !gl_FrontFacing))) discard;
  if (uInside && uKind == 5) { if (uSeen.x > 0.9 && normalize(vNormal).z < -0.3) discard; color = vec4(uInk, 1.0); return; }
  if (uInside && plain.a < 0.5) { if (uSeen.x > 0.9 && !gl_FrontFacing) discard; plain = vec4(uInk * 1.25, 1.0); }      // 정면에서 목 옆으로 벽이 보이던 틈
  if (uKind == 5) { if (plain.a < 0.5) discard; color = vec4(uInk, 1.0); return; }
  if (!gl_FrontFacing) { if (plain.a < 0.5) discard; color = vec4(uInside ? plain.rgb : uInk * 1.25, 1.0); return; }          // 머리카락 속: 원본에서 목 뒤로 보이던 머리
  if (uKind == 0 || uKind == 4) {
    vec3 n = normalize(vNormal);
    color = plain;
    float round_ = clamp(vWrap.z * uSeen.y + max(vWrap.z - 1.0, 0.0), 0.0, 1.0);
    if (round_ > 0.0) color.rgb = mix(color.rgb, texture(uOver, vWrap.xy).rgb, round_);
    if ((uRim == 0.0 || uInside) && round_ > 0.5) color.a = 1.0;                         // 손과 옷의 옆면에는 틈이 없다
    color.rgb *= 1.0 + (vLit - 1.0) * uTone.x;
    float rim = smoothstep(0.34, 0.16, n.z) * smoothstep(-0.55, 0.1, n.y + 0.35 * abs(n.x)) * uRim;
    color.rgb = mix(color.rgb, vec3(0.90, 0.85, 0.74), rim * 0.85);
    return;
  }
  vec2 at = uFace.xy + vUv * uFace.zw, from = at;
  // 눈썹: 가운데에서 멀어질수록 덜 움직인다
  for (int e = 0; e < 2; e++) {
    vec2 d = at - uBrow[e].xy;
    float along = d.x * 0.957 + d.y * 0.289, up = d.y * 0.957 - d.x * 0.289;
    float w = exp(-up * up / 900.0) * smoothstep(175.0, 110.0, abs(along));
    from.y += (uBrow[e].z + uBrow[e].w * along / 100.0) * w;
  }
  // 눈꺼풀: 속눈썹은 모양을 지키고, 눈썹까지의 살이 늘어나거나 접힌다
  vec4 ball = vec4(0.0);
  for (int e = 0; e < 2; e++) {
    float len = length(uEye[e].zw);
    vec2 axis = uEye[e].zw / len, up = vec2(axis.y, -axis.x);
    if (up.y > 0.0) up = -up;
    vec2 d = at - uEye[e].xy;
    float u = dot(d, axis) / len, v = dot(d, up);
    if (u < -0.12 || u > 1.25 || v > 90.0 || v < -60.0) continue;
    vec4 l = lids(e, u);
    float t = v - l.z, gone = l.x - l.z;
    if (t > -0.6) {
      const float lash = 27.0, top = 78.0;
      float s = t < lash ? t : t < top + gone ? lash + (t - lash) * (top - lash) / max(top + gone - lash, 4.0) : t - gone;
      if (t < top + gone) from += up * (l.x + s - v);
    } else if (v < l.w) {
      from += up * ((l.y - l.w) * smoothstep(-46.0, 0.0, v - l.w));
    }
    if (t < 0.6 && v > l.w - 0.6 && u > 0.0 && u < 1.0) {
      vec2 cell = uBallAt[e].zw, q = at - uBallAt[e].xy, c = q - uGaze.xy, all = vec2(textureSize(uBalls, 0)), row = vec2(0.0, float(e) * all.y * 0.5);
      c = (c - cell * 0.5) / uGaze.z + cell * 0.5;                          // 오른쪽 칸이 홍채
      vec3 white = textureLod(uBalls, (clamp(q, vec2(2.0), cell - 2.0) + row) / all, 0.0).rgb;
      vec4 iris = textureLod(uBalls, (clamp(c, vec2(2.0), cell - 2.0) + row + vec2(cell.x, 0.0)) / all, 0.0);
      vec3 seen = mix(white, iris.rgb, iris.a) * mix(1.0, 0.62, smoothstep(-9.0, 0.0, t));
      ball = vec4(seen, uGaze.w * smoothstep(0.6, -0.6, t) * smoothstep(-0.6, 0.6, v - l.w));
    }
  }
  vec2 uv = (from - uFace.xy) / uFace.zw;
  vec4 skin = texture(uArt, uv), bare = texture(uBare, uv);
  color = vec4(clamp(mix(bare.rgb, skin.rgb, uMouth.w), 0.0, 1.0), plain.a);
  if (uKind == 2) { color.a = smoothstep(0.15, 0.6, bare.a) * uSeen.x; ball.a *= step(0.01, bare.a); }
  else {
    vec2 m = (from - uMouthAt.xy) / uMouthAt.zw;
    if (all(greaterThan(m, vec2(0.004))) && all(lessThan(m, vec2(0.996)))) {
      vec4 a = textureLod(uMouths, vec2(m.x, (m.y + uMouth.x) / 6.0), 0.0), b = textureLod(uMouths, vec2(m.x, (m.y + uMouth.y) / 6.0), 0.0);
      float alpha = mix(a.a, b.a, uMouth.z);
      vec3 paint = mix(a.rgb * a.a, b.rgb * b.a, uMouth.z) / max(alpha, 0.001);
      color.rgb = mix(color.rgb, paint, alpha);
    }
  }
  color.rgb = mix(color.rgb, ball.rgb, ball.a);
  if (uKind == 1) color.rgb = mix(color.rgb, texture(uOver, vWrap.xy).rgb, vWrap.z * uSeen.y);
  color.rgb *= 1.0 + (vLit - 1.0) * uTone.x;
}
