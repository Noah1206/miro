// 브라우저가 맡는 일은 세 가지뿐이다: 파이썬이 만든 모델을 그래픽 카드에 올리고,
// 손의 움직임을 파이썬에 보내고, 돌아온 뼈대와 표정 값으로 그린다. 계산과 반응은 모두 파이썬에 있다.
const $ = (id) => document.getElementById(id), canvas = $("stage"), say = $("say");
const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
const text = (u) => fetch(u).then((r) => r.text());
const fail = (m) => { $("wait").textContent = m; $("wait").hidden = false; throw new Error(m); };
if (!gl) fail("이 브라우저는 WebGL2 를 지원하지 않습니다. 최신 Chrome, Safari, Edge 로 열어 주세요.");

const [spec, light, bytes, ...codes] = await Promise.all([
  fetch("spec.json").then((r) => r.json()), text("light.glsl"), fetch("model.bin").then((r) => r.arrayBuffer()), ...["figure.vert", "figure.frag", "hair.vert", "hair.frag"].map(text)]);
function build(vert, frag) {
  const program = gl.createProgram(), u = {};
  for (const [kind, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, code.replace("//#light", light)); gl.compileShader(s); gl.attachShader(program, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(gl.getShaderInfoLog(s));
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(program));
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(program, i).name.replace("[0]", ""); u[n] = gl.getUniformLocation(program, n); }
  return { program, u };
}
const her = build(codes[0], codes[1]), hair = build(codes[2], codes[3]), u = her.u;
gl.useProgram(her.program);

// 모델: 한 번만 올린다
const put = (kind, [from, size]) => { gl.bindBuffer(kind, gl.createBuffer()); gl.bufferData(kind, new Uint8Array(bytes, from, size), gl.STATIC_DRAW); };
put(gl.ARRAY_BUFFER, spec.points);
const S = 64, H = gl.UNSIGNED_SHORT, F = gl.FLOAT, B = gl.UNSIGNED_BYTE;
[[0, 3, F, 0], [1, 3, F, 12], [2, 2, F, 24], [4, 4, B, 40], [5, 4, B, 44], [6, 3, F, 48], [7, 3, gl.BYTE, 60]].forEach(([slot, n, type, from]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, type, type !== F, S, from); });
gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, H, S, 32);
put(gl.ELEMENT_ARRAY_BUFFER, spec.index);
const strands = gl.createVertexArray(), SEG = 34;                // 가닥의 씨앗: 가닥마다 한 줄, 모양은 hair.vert 가 만든다
gl.bindVertexArray(strands); put(gl.ARRAY_BUFFER, spec.strands);
for (const k of [0, 1]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, F, false, 32, k * 16); gl.vertexAttribDivisor(k, 1); }
gl.bindVertexArray(null);

function sheet(unit, w, h, inside, format, data) {           // 숫자를 담는 텍스처
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, gl.FLOAT, data);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  return t;
}
sheet(2, 2048, spec.morph.rows, gl.RGB32F, gl.RGB, new Float32Array(bytes, ...[spec.morph.at[0], spec.morph.at[1] / 4]));
sheet(3, 3, spec.bones, gl.RGBA32F, gl.RGBA, null);
sheet(5, ...spec.guides, gl.RGBA32F, gl.RGBA, null);

const textures = {};
await Promise.all(spec.images.map(async (name) => {
  const image = await createImageBitmap(await fetch(name + ".png").then((r) => r.blob()), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const t = textures[name] = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}));

// 그림자 지도
const DARK = 2048, dark = gl.createTexture(), box = gl.createFramebuffer();
gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, dark);
gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, DARK, DARK);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
gl.bindFramebuffer(gl.FRAMEBUFFER, box);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dark, 0);
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
["uArt", "uBump", "uMorphs", "uBones", "uShade"].forEach((name, unit) => gl.uniform1i(u[name], unit));
gl.uniform1i(u.uMorphPoints, spec.morph.points);
gl.useProgram(hair.program); gl.uniform1i(hair.u.uGuides, 5); gl.uniform1i(hair.u.uShade, 4);
gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);

function draw(data) {
  const v = new Float32Array(data);
  let i = 0;
  const values = spec.uniforms.map(([name, kind, n]) => [name, kind, v.subarray(i, i += n)]);
  for (const p of [hair, her]) {
    gl.useProgram(p.program);
    for (const [name, kind, part] of values) if (p.u[name]) kind === "m" ? gl.uniformMatrix4fv(p.u[name], false, part) : gl["uniform" + kind + "fv"](p.u[name], part);
  }
  gl.activeTexture(gl.TEXTURE3); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, spec.bones, gl.RGBA, gl.FLOAT, v.subarray(i, i += spec.bones * 12));
  gl.activeTexture(gl.TEXTURE5); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ...spec.guides, gl.RGBA, gl.FLOAT, v.subarray(i, i += spec.guides[0] * spec.guides[1] * 4));
  const [many, ...wall] = v.subarray(i, i += 4);
  const comb = (pass, seg, part) => {
    gl.useProgram(hair.program); gl.bindVertexArray(strands); gl.disable(gl.CULL_FACE);
    gl.uniform1i(hair.u.uPass, pass); gl.uniform4f(hair.u.uFray, fray[0], fray[1], fray[2] / canvas.height, seg);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, seg * 2 + 2, Math.floor(spec.strands[1] / 32 * many * part));
    gl.bindVertexArray(null); gl.useProgram(her.program);
  }, fray = values.find(([name]) => name === "uFray")[2];
  const show = (d) => {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures[d.bump || spec.images[0]]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures[d.art]);
    gl.uniform1i(u.uKind, d.kind); gl.uniform1f(u.uNear, d.near); gl.uniform3fv(u.uColor, d.color); gl.uniform3fv(u.uInk, d.ink); gl.uniform2fv(u.uGrain, d.grain);
    gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, d.first * 4);
  };
  // 1. 해가 보는 깊이
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, box); gl.viewport(0, 0, DARK, DARK); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.CULL_FACE); gl.uniform1i(u.uPass, 2);
  for (const d of spec.draws) if (d.casts) show(d);
  comb(2, 14, .4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, dark);
  // 2. 인물
  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...wall, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform1i(u.uPass, 0);
  for (const d of spec.draws) if (!d.clear) { d.both ? gl.disable(gl.CULL_FACE) : gl.enable(gl.CULL_FACE); show(d); }
  gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); comb(0, SEG, 1); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);      // 가는 가닥은 옅게
  // 3. 외곽선: 조금 부풀린 면의 뒷면만 그린다
  gl.uniform1i(u.uPass, 1); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
  for (const d of spec.draws) if (d.line) { gl.uniform1f(u.uSwell, d.line); show(d); }
  gl.uniform1f(u.uSwell, 0); gl.cullFace(gl.BACK); gl.uniform1i(u.uPass, 0);
  // 4. 비치는 것: 속눈썹, 눈썹, 바닥
  gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE);
  for (const d of spec.draws) if (d.clear) show(d);
  gl.depthMask(true); gl.disable(gl.BLEND);
}

// ── 손 ──
let queue = [];
const spot = (e) => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
const send = (kind, e) => queue.push([kind, ...spot(e), e.pointerId % 1000]);
canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); send(e.button || e.shiftKey ? "turn" : "down", e); });
canvas.addEventListener("pointermove", (e) => { if (queue.length && queue.at(-1)[0] === "move" && queue.at(-1)[3] === e.pointerId % 1000) queue.pop(); send("move", e); });
for (const k of ["pointerup", "pointercancel"]) canvas.addEventListener(k, (e) => send("up", e));
canvas.addEventListener("pointerleave", (e) => send("leave", e));
canvas.addEventListener("wheel", (e) => { e.preventDefault(); queue.push(["zoom", Math.max(-60, Math.min(60, e.deltaY)), 0, 0]); }, { passive: false });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// ── 조정판: 항목은 파이썬(rig.py 의 KNOBS)이 정한다 ──
const inputs = {};
const tell = (key, value) => queue.push(["set", key, value]);
for (const group of spec.knobs) {
  const box = document.createElement("fieldset");
  box.innerHTML = `<legend>${group.name}</legend>`;
  for (const k of group.items) {
    const row = document.createElement("label");
    row.innerHTML = `<span>${k.label}</span><input type="range" min="${k.min}" max="${k.max}" step="${(k.max - k.min) / 200}" value="${k.value}"><output></output>`;
    const [, input, out] = row.children, show = () => { out.textContent = (+input.value).toFixed(k.max - k.min > 20 ? 0 : 2); };
    input.addEventListener("input", () => { show(); tell(k.key, +input.value); });
    inputs[k.key] = [input, show, k.value]; show(); box.append(row);
  }
  $("knobs").append(box);
}
function row(id, names, key, first, value = (n) => n) {        // 하나만 고르는 단추 줄
  const pick = (n) => { for (const o of $(id).children) o.setAttribute("aria-pressed", o.textContent === n); };
  for (const n of names) {
    const b = document.createElement("button");
    b.textContent = n; b.type = "button"; b.onclick = () => { pick(n); tell(key, value(n)); };
    $(id).append(b);
  }
  pick(first);
  return pick;
}
row("views", ["얼굴", "상반신", "전신"], "view", "상반신");
const pose = row("poses", ["편하게", "쉿"], "hush", "편하게", (n) => n === "쉿");
row("moods", spec.moods, "mood", spec.moods[0]);
$("reset").onclick = () => { for (const [key, [input, show, value]] of Object.entries(inputs)) { input.value = value; show(); tell(key, value); } $("moods").firstChild.click(); $("views").children[1].click(); queue.push(["home", 0, 0, 0]); };
$("fold").onclick = () => { const shut = document.body.classList.toggle("shut"); $("fold").setAttribute("aria-expanded", !shut); };
if (innerWidth < 760) $("fold").click();

// ── 매 장면: 그리고, 다음 장면을 부탁한다. 답이 와야 다음을 부르므로 밀리지 않는다 ──
let latest = null, asked = false, hush = 0, count = 0, since = performance.now();
const line = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/live");
line.binaryType = "arraybuffer";
line.onmessage = (e) => {
  if (typeof e.data !== "string") { latest = e.data; asked = false; return; }
  const m = JSON.parse(e.data);
  if (m.say) { say.textContent = m.say; say.classList.add("on"); clearTimeout(hush); hush = setTimeout(() => say.classList.remove("on"), 2600); }
  if (m.hand) canvas.style.cursor = m.hand;
  if ("hush" in m) pose(m.hush ? "쉿" : "편하게");
  if (m.set) { const [input, show] = inputs[m.set[0]]; input.value = m.set[1]; show(); }
};
line.onclose = () => { $("wait").textContent = "파이썬 프로그램이 멈췄습니다. 터미널에서 다시 실행한 뒤 새로 고쳐 주세요."; $("wait").hidden = false; };
function tick(now) {
  requestAnimationFrame(tick);
  const ratio = Math.min(devicePixelRatio * (spec.sharp || 1), 2.5), w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (latest) { draw(latest); latest = null; count++; $("wait").hidden = true; window.drawn = (window.drawn || 0) + 1; }
  if (now - since > 1000) { $("fps").textContent = Math.round(count * 1000 / (now - since)) + " FPS"; count = 0; since = now; }
  if (!asked && line.readyState === 1) { asked = true; line.send(JSON.stringify({ size: [w, h], on: queue })); queue = []; }
}
requestAnimationFrame(tick);
