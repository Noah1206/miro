#version 300 es
// 재질과 빛. 피부·니트·머리카락·눈이 빛을 받는 방식이 서로 다르다.
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vAt, vNormal;
in vec2 vUv;
in vec4 vPaint, vLit;
uniform sampler2D uArt, uBump;
uniform vec3 uColor, uInk;
uniform int uKind, uPass;
uniform float uRoom;
uniform vec2 uGrain;                    // 결의 촘촘함, 깊이
out vec4 oColor;

//#light
float shade(float slope) { return shadeAt(vLit, .0009 + .0016 * slope, 2.7); }
vec3 bump(vec3 n) {                                   // 결 그림으로 면을 울퉁불퉁하게
  vec3 dx = dFdx(vAt), dy = dFdy(vAt);
  vec2 tx = dFdx(vUv * uGrain.x), ty = dFdy(vUv * uGrain.x);
  vec3 t = normalize(dx * ty.y - dy * tx.y + 1e-9), b = normalize(cross(n, t));
  vec2 g = texture(uBump, vUv * uGrain.x).xy * 2. - 1.;
  return normalize(n + (t * g.x + b * g.y * sign(dot(cross(dx, dy), n))) * uGrain.y);
}

void main() {
  vec4 art = texture(uArt, vUv);
  if (uPass == 2) { if (art.a < .5) discard; return; }
  vec3 base = pow(art.rgb, vec3(2.2)) * uColor;
  if (uPass == 1) { if (art.a < .5) discard; oColor = vec4(uInk, 1); return; }
  if (uKind == 10) { oColor = vec4(art.rgb * uColor * uRoom, 1); return; }           // 방
  if (uKind == 9) {                                    // 바닥: 그림자만 받는다
    float far = length(vAt.xz);
    oColor = vec4(pow(base * (.40 + .60 * shade(0.)), vec3(1. / 2.2)) * uRoom, smoothstep(1.6, .9, far));
    return;
  }
  vec3 n = normalize(vNormal), e = normalize(uEye - vAt);
  if (dot(n, e) < 0. && !gl_FrontFacing) n = -n;
  vec3 smoothN = n;
  if (uGrain.y > 0.) n = bump(n);
  float l = dot(n, uSun), s = shade(1. - clamp(l, 0., 1.)), ao = vPaint.x;
  float half_ = l * .5 + .5, fres = pow(1. - clamp(dot(smoothN, e), 0., 1.), 4.);
  vec3 h = normalize(uSun + e), sun = vec3(1., .93, .84) * uTone.x;
  vec3 sky = mix(vec3(.30, .235, .21), vec3(.56, .55, .60), n.y * .5 + .5) * uTone.y * ao;
  vec3 c;
  if (uKind == 0) {                                    // 피부: 밝고 어두운 경계가 붉게 번진다
    float lit = smoothstep(.30, .62, half_) * mix(.34, 1., s);
    vec3 warm = mix(vec3(.80, .47, .40), vec3(1.), smoothstep(.0, .85, lit));
    c = base * (sun * lit * .86 + sky * 1.05) * warm;
    c += sun * .05 * pow(max(dot(n, h), 0.), 28.) * s;
    c += base * vec3(1., .72, .6) * fres * .35 * uTone.z;
  } else if (uKind == 2) {                             // 머리카락: 결을 가로지르는 띠 모양의 윤기
    float lit = smoothstep(.25, .75, half_) * mix(.2, 1., s);
    c = base * (sun * lit * .8 + sky * 1.1);
    vec3 up = normalize(vec3(0, 1, 0) - n * n.y + 1e-4);
    float th = dot(normalize(up + n * (.10 + (art.a - .5) * .0) + n * (dot(art.rgb, vec3(.33)) - .3) * .5), h), band = pow(sqrt(max(1. - th * th, 0.)), 90.);
    c += (vec3(.24, .40, .44) * band * .55 + base * band * 1.2) * (.25 + .75 * s) * smoothstep(.2, .6, half_) * ao;
    c += vec3(.75, .62, .5) * fres * .28 * uTone.z * ao;
  } else if (uKind == 3) {                             // 흰자와 이: 눈꺼풀의 그늘
    c = base * (sun * (.45 + .35 * s * smoothstep(.2, .7, half_)) + sky * .75);
  } else if (uKind == 4) {                             // 눈동자: 스스로 조금 밝고 유리처럼 반짝인다
    c = base * (sun * .62 + sky * .8);
    c += vec3(1.) * pow(max(dot(reflect(-e, smoothN), normalize(vec3(-.3, .55, .8))), 0.), 260.) * .8;
  } else if (uKind == 5) {                             // 속눈썹·눈썹·선
    c = base * (.55 + .45 * s);
  } else if (uKind == 8) {                             // 쇠붙이
    vec3 r = reflect(-e, n);
    c = base * (.25 + 1.3 * smoothstep(-.2, .9, r.y) * smoothstep(.95, .3, abs(r.x)) + sun * pow(max(dot(n, h), 0.), 60.) * 2. * s);
  } else {                                             // 천: 보송한 가장자리
    float lit = smoothstep(.22, .80, half_) * mix(.10, 1., s);
    vec3 cool = mix(vec3(.80, .74, .74), vec3(1.), lit);
    c = base * (sun * lit * .85 + sky * 1.05) * cool;
    c += (base * .5 + .06) * fres * .55 * uTone.z * (.4 + .6 * s);
    if (uKind == 7) c += vec3(.05) * pow(max(dot(n, h), 0.), 18.) * s;
  }
  float edge = pow(1. - clamp(dot(smoothN, e), 0., 1.), 3.) * smoothstep(-.1, .7, dot(smoothN, normalize(vec3(.75, .35, -.6))));
  if (uKind != 4 && uKind != 3) c += vec3(1., .80, .58) * edge * .55 * uTone.z * ao;           // 방의 등불이 뒤에서 비치는 테두리
  oColor = vec4(pow(film(c), vec3(1. / 2.2)), art.a);
}
