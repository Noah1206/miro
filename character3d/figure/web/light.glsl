// 그림자와 밝기: 재질마다 함께 쓴다.
uniform highp sampler2DShadow uShade;
uniform vec3 uEye, uSun;
uniform vec4 uTone;                     // 해의 세기, 둘레 빛, 역광, 홍조
float shadeAt(vec4 lit, float bias, float wide) {
  vec3 s = lit.xyz / lit.w * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) return 1.;
  s.z -= bias;
  float v = 0., r = wide / 2048.;
  for (int i = 0; i < 12; i++) {                       // 가장자리가 부드러운 그림자
    float a = float(i) * 2.399963 + 6.283 * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5), d = sqrt((float(i) + .5) / 12.) * r;
    v += texture(uShade, vec3(s.xy + d * vec2(cos(a), sin(a)), s.z));
  }
  return v / 12.;
}
vec3 film(vec3 x) { return mix(x, .72 + .28 * (1. - exp(-(x - .72) / .28)), step(.72, x)); }       // 밝은 곳만 부드럽게 누른다. 그림의 색은 그대로 둔다
