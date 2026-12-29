// 브라우저가 맡는 일은 세 가지뿐이다: 파이썬이 만든 모델을 그래픽 카드에 올리고,
// 손의 움직임을 파이썬에 보내고, 돌아온 값으로 그린다. 계산과 반응은 모두 파이썬에 있다.
const $ = (id) => document.getElementById(id), canvas = $("stage"), say = $("say");
const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
const text = (u) => fetch(u).then((r) => r.text());
const fail = (m) => { $("wait").textContent = m; $("wait").hidden = false; throw new Error(m); };
if (!gl) fail("이 브라우저는 WebGL2 를 지원하지 않습니다. 최신 Chrome, Safari, Edge 로 열어 주세요.");

const [spec, vert, frag, bytes] = await Promise.all([
  fetch("spec.json").then((r) => r.json()), text("layer.vert"), text("layer.frag"), fetch("model.bin").then((r) => r.arrayBuffer())]);

const program = gl.createProgram();
for (const [kind, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
  const s = gl.createShader(kind);
  gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(gl.getShaderInfoLog(s));
}
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(program));
gl.useProgram(program);
const at = (name) => gl.getUniformLocation(program, name);

// 점: 화면 자리는 매 장면 파이썬이 보내고, 그림의 어디인지(uv)와 삼각형은 한 번만 올린다
const places = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes, 0, spec.uvBytes), gl.STATIC_DRAW);
gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 0);
gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 20, 8);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bytes, spec.uvBytes), gl.STATIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, places);
gl.bufferData(gl.ARRAY_BUFFER, spec.points * spec.stride, gl.DYNAMIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, spec.stride, 0);
gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.BYTE, true, spec.stride, 16);

const textures = {};
await Promise.all(spec.images.map(async (name) => {
  const blob = await fetch(name + ".png").then((r) => r.blob());
  const image = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const t = textures[name] = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, ["room", "knit", "strand"].includes(name) ? name === "room" ? gl.MIRRORED_REPEAT : gl.REPEAT : gl.CLAMP_TO_EDGE);
}));
["uArt", "uBare", "uMouths", "uBalls", "uOver"].forEach((name, unit) => gl.uniform1i(at(name), unit));
["bare", "mouths", "balls"].forEach((name, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, textures[name]); });
gl.activeTexture(gl.TEXTURE0);
for (const [name, v] of Object.entries(spec.fixed)) gl.uniform4fv(at(name), v);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
gl.depthFunc(gl.LEQUAL);
const u = Object.fromEntries(["uKind", "uSwell", "uNearer", "uSize", "uWhole", "uColor", "uInk", "uRim", "uInside", "uEdge"].map((n) => [n, at(n)]));
const slots = spec.uniforms.map(([name, size, count]) => [at(name), size, count]);

function draw(data) {
  const floats = spec.uniforms.reduce((n, [, size, count]) => n + size * count, 0), v = new Float32Array(data, 0, floats);
  let i = 0;
  for (const [slot, size, count] of slots) gl["uniform" + size + "fv"](slot, v.subarray(i, i += size * count));
  const [turned, tall] = v.subarray(floats - 2, floats);                  // 옆으로 돌아간 정도, 화면의 반높이(원본 픽셀)
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(data, floats * 4));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(u.uSize, canvas.width / canvas.height, 0);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  const show = (d, kind) => {
    if (d.over) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, textures[d.over]); gl.activeTexture(gl.TEXTURE0); }
    gl.bindTexture(gl.TEXTURE_2D, textures[d.away && turned > 0.35 ? d.away : d.art]); gl.uniform1i(u.uKind, kind);
    gl.uniform3fv(u.uColor, d.color); gl.uniform3fv(u.uInk, d.ink); gl.uniform1f(u.uRim, d.rim); gl.uniform1i(u.uInside, d.inside); gl.uniform1i(u.uEdge, d.edge);
    gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, d.first * 4);
  };
  gl.uniform1f(u.uSwell, 0); gl.uniform1f(u.uNearer, 0);
  // 방
  gl.disable(gl.DEPTH_TEST); gl.uniform1i(u.uWhole, 1); gl.uniform1i(u.uKind, 3); gl.bindTexture(gl.TEXTURE_2D, textures.room);
  gl.drawArrays(gl.TRIANGLES, 0, 3); gl.uniform1i(u.uWhole, 0);
  // 인물. 가는 머리카락의 비침은 표본 수로 나타낸다(정렬하지 않아도 된다)
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  for (const d of spec.draws) show(d, d.kind);
  // 외곽선: 조금 부풀린 면의 뒷면만 그린다
  gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
  for (const d of spec.draws) if (d.width * (d.line || turned) > 0) { gl.uniform1f(u.uSwell, d.width * (d.line || turned) / tall); show(d, 5); }
  gl.uniform1f(u.uSwell, 0); gl.cullFace(gl.BACK); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  // 머리카락 위로 비치는 눈썹과 속눈썹
  gl.enable(gl.BLEND); gl.uniform1f(u.uNearer, 0.045); show(spec.draws.find((d) => d.kind === 1), 2);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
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
for (const m of spec.moods) {
  const b = document.createElement("button");
  b.textContent = m; b.type = "button"; b.setAttribute("aria-pressed", m === spec.moods[0]);
  b.onclick = () => { for (const o of $("moods").children) o.setAttribute("aria-pressed", o === b); tell("mood", m); };
  $("moods").append(b);
}
$("reset").onclick = () => { for (const [key, [input, show, value]] of Object.entries(inputs)) { input.value = value; show(); tell(key, value); } $("moods").firstChild.click(); queue.push(["home", 0, 0, 0]); };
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
