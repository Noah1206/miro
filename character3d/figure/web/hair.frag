#version 300 es
// 머리카락의 빛: 겉에서 튕긴 윤기, 속을 돌아 나온 색 있는 윤기, 뒤에서 비쳐 나오는 빛을 따로 더한다(Kajiya-Kay, Marschner).
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vAt, vAlong, vOut;
in vec4 vLit, vHair;
uniform vec3 uDye;
uniform float uShine;
uniform int uPass;
out vec4 oColor;
//#light
float lobe(float th, float shift, float sharp) { float x = th + shift; return pow(sqrt(max(1. - x * x, 0.)), sharp); }
void main() {
  if (uPass == 2) return;
  vec3 a = normalize(vAlong), n = normalize(vOut), e = normalize(uEye - vAt), h = normalize(uSun + e);
  float s = shadeAt(vLit, .0042, 3.4), id = vHair.z;
  float ao = mix(.42, 1., smoothstep(-.45, .75, vHair.y)) * mix(.55, 1., smoothstep(0., .10, vHair.x));
  vec3 base = uDye * (.72 + .56 * fract(id * 7.3)) * mix(vec3(1.), vec3(1.16, 1.05, 1.0), vHair.x);
  float tl = dot(a, uSun), wrap = clamp((dot(n, uSun) + .45) / 1.45, 0., 1.), sun = uTone.x * mix(.16, 1., s);
  vec3 sky = mix(vec3(.30, .235, .21), vec3(.56, .55, .60), n.y * .5 + .5) * uTone.y;
  vec3 c = base * (vec3(1., .93, .84) * sun * wrap * sqrt(max(1. - tl * tl, 0.)) * .95 + sky * 1.05);
  float jit = (fract(id * 31.7) - .5) * .16, th = dot(a, h), front = smoothstep(-.1, .55, dot(n, uSun));
  c += vec3(.34, .72, .78) * lobe(th, .10 + jit, 130.) * .11 * uShine * sun * front * smoothstep(.75, .2, vHair.x);
  c += (base * 2.6 + .02) * lobe(th, -.12 + jit * 1.3, 34.) * .55 * uShine * sun * front;
  vec3 up = normalize(vec3(.15, .9, .35) + e * .6);                                   // 방의 부드러운 빛이 만드는 넓은 윤기
  c += (base * 1.4 + vec3(.02, .028, .032)) * lobe(dot(a, up), .05 + jit, 40.) * .13 * uShine * uTone.y * clamp(dot(n, up) + .2, 0., 1.);
  vec3 lamp = normalize(vec3(.75, .35, -.6));
  float rim = pow(1. - clamp(dot(n, e), 0., 1.), 2.5) * smoothstep(-.2, .6, dot(n, lamp));
  c += (vec3(1., .72, .48) * .30 + base * 2.) * rim * uTone.z * .55;
  c *= ao;
  oColor = vec4(pow(film(c), vec3(1. / 2.2)), vHair.w);
}
