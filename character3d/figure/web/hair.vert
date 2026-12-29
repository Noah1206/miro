#version 300 es
// 가닥 하나를 길잡이 두 줄 사이에 심는다. 길잡이의 자리는 파이썬의 물리가 매 장면 보낸다.
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location=0) in vec4 aSeat;       // 첫 길잡이의 줄, 너비에서의 자리, 두께에서의 자리, 길이
layout(location=1) in vec4 aTuft;       // 다발의 자리 두 칸, 다발 번호, 가닥 번호
uniform sampler2D uGuides;
uniform mat4 uView, uLightView;
uniform vec3 uEye;
uniform vec4 uStrand;                   // 굵기, 뭉침, 곱슬, 볼륨
uniform vec4 uFray;                     // 잔머리, 길이, 화면 한 점의 크기, 마디 수
uniform int uPass;
out vec3 vAt, vAlong, vOut;
out vec4 vLit, vHair;                   // 길이에서의 자리, 두께에서의 자리, 가닥 번호, 옅기

float rnd(float k) { return fract(sin(aTuft.w * 91.7 + aTuft.z * 17.3 + k * 47.1) * 43758.5453); }
void rail(int row, float s, out vec4 at, out vec3 along) {        // 길잡이를 매끈하게 잇는다
  int n = textureSize(uGuides, 0).x - 1, i = min(int(s), n - 1);
  float f = s - float(i), f2 = f * f, f3 = f2 * f;
  vec4 a = texelFetch(uGuides, ivec2(max(i - 1, 0), row), 0), b = texelFetch(uGuides, ivec2(i, row), 0), c = texelFetch(uGuides, ivec2(i + 1, row), 0), d = texelFetch(uGuides, ivec2(min(i + 2, n), row), 0);
  at = .5 * (2. * b + (c - a) * f + (2. * a - 5. * b + 4. * c - d) * f2 + (3. * b - a - 3. * c + d) * f3);
  along = .5 * ((c - a) + 2. * (2. * a - 5. * b + 4. * c - d) * f + 3. * (3. * b - a - 3. * c + d) * f2).xyz;
}
void main() {
  float t = float(gl_VertexID >> 1) / uFray.w, sgn = float(gl_VertexID & 1) * 2. - 1.;
  float s = (rnd(9.) * (texelFetch(uGuides, ivec2(0, int(aSeat.x) * 2 + 1), 0).w > .2 ? .075 : .035 * rnd(9.)) * (1. - t) + t * min(aSeat.w * uFray.y, 1.)) * float(textureSize(uGuides, 0).x - 1);
  float grip = uStrand.y * smoothstep(.0, .85, t);                // 끝으로 갈수록 다발로 뭉친다
  float stray = step(1. - .16 * uFray.x, rnd(1.));
  float u = mix(aSeat.y, aTuft.x, grip * (1. - stray)), v = mix(aSeat.z, aTuft.y, grip * .8 * (1. - stray));
  float a = clamp(floor(u), 0., 3.), k = u - a;
  int row = int(aSeat.x + a) * 2;
  vec4 p0, p1; vec3 d0, d1;
  rail(row, s, p0, d0); rail(row + 2, s, p1, d1);
  int i = int(s);
  vec4 o0 = texelFetch(uGuides, ivec2(i, row + 1), 0), o1 = texelFetch(uGuides, ivec2(i, row + 3), 0);
  vec3 o = normalize(mix(o0.xyz, o1.xyz, clamp(k, 0., 1.))), along = normalize(mix(d0, d1, clamp(k, 0., 1.)) + 1e-7);
  vec4 c = mix(p0, p1, k);
  vec3 side = normalize(cross(along, o));
  float loose = o0.w > .5 ? 1. : .35, root = smoothstep(0., .12, t);
  vec3 p = c.xyz + o * max(c.w, .0) * v * mix(1., uStrand.w, root);
  // 가닥마다 조금씩 다르게 휘고, 곱슬이면 다발째 말린다
  float turn = aSeat.x * 1.7 + sin(aTuft.z * 40.) * .7 + t * 15., curl = uStrand.z * (o0.w > .5 && o0.w < 1.5 ? .0045 : .010) * loose * smoothstep(.12, .6, t);
  p += curl * (side * cos(turn) + o * sin(turn));
  along = normalize(along + curl * 38. * (o * cos(turn) - side * sin(turn)));
  float wob = (.0009 + .0060 * uFray.x * stray * (rnd(7.) + .3)) * root * (.4 + .8 * t) * mix(.55, 1., loose);
  p += wob * (side * sin(t * (5. + 9. * rnd(2.)) + 6.28 * rnd(3.)) + o * (.35 + .65 * sin(t * (4. + 8. * rnd(4.)) + 6.28 * rnd(5.))));
  float thin = smoothstep(1.0, .72, t) * .85 + .15;
  if (o0.w > .2 && o0.w < 1.5) thin *= mix(.25, 1., smoothstep(0., .07, t));      // 이마의 뿌리는 가늘게 돋는다
  float wide = uStrand.x * (.7 + .6 * rnd(6.)) * thin, least = uFray.z * distance(uEye, p) * .5;
  vHair = vec4(t, v, aTuft.w, clamp(.55 + .8 * wide / least, .55, 1.) * (o0.w > .2 && o0.w < 1.5 ? smoothstep(-.012, .035, t) : 1.));
  if (uPass == 2) { wide *= 2.6; vec3 w = normalize(cross(along, vec3(uLightView[0][2], uLightView[1][2], uLightView[2][2]))); gl_Position = uLightView * vec4(p + w * sgn * wide, 1); return; }
  vec3 face = normalize(cross(along, uEye - p));
  p += face * sgn * max(wide, least);
  vAt = p; vAlong = along;
  vOut = normalize(o * (.75 + .25 * v) + side * (u - 2.) * .30 + face * sgn * .25);
  vLit = uLightView * vec4(p + o * .002, 1);
  gl_Position = uView * vec4(p, 1);
}
