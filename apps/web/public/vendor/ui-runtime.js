/* 1/2 제작자 JSX 화면을 샌드박스 iframe 안에서 돌리는 작은 실행기(components/ui-inline 이 부른다). React 18 전역이 먼저 있어야 한다.
   미로와는 postMessage 로만 말한다: height · send · fill · toast · value · error. 값 저장과 입력창 채우기를 받아 줄지는 바깥(미로)이 정한다. */
(function () {
  var R = window.React, D = {}, defs = {}, mods = {}, subs = []
  var post = function (type, data) { parent.postMessage(Object.assign({ miro: type }, data), '*') }
  var text = function (v) { return v == null ? '' : String(v) }
  ;['useState', 'useEffect', 'useLayoutEffect', 'useRef', 'useMemo', 'useCallback', 'useReducer', 'useContext', 'useId', 'useTransition', 'useDeferredValue', 'Fragment'].forEach(function (k) { window[k] = R[k] })

  window.t = function (key, values) {
    var pick = function (l) { return D.strings && D.strings[l] && D.strings[l][key] }
    var s = pick(D.lang) || pick(String(D.lang).split('-')[0]) || pick('ko') || text(key)
    return s.replace(/\{(\w+)\}/g, function (m, k) { return values && values[k] != null ? String(values[k]) : m })
  }
  window.sendMessage = function (v) { post('send', { text: text(v) }) }
  window.fillInput = function (v) { post('fill', { text: text(v) }) }
  window.showNotification = function (v) { post('toast', { text: text(v) }) }
  // 상황 사진 — 주소가 오거나, 로그인해야 열리는 사진은 파일째(blob) 온다.
  var urls = {}
  var pic = function (p) { if (!p) return null; if (p.url) return p.url; return urls[p.id] || (urls[p.id] = URL.createObjectURL(p.blob)) }
  function takePhotos(d) { if ('photos' in d) { D.photoUrls = d.photos.map(pic); window.miro.state.photos = D.photoUrls } if ('photo' in d) { D.photoUrl = pic(d.photo); window.miro.state.photo = D.photoUrl } }
  var store = function (read) { return R.useSyncExternalStore(function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f }) } }, read) }
  var NO = []
  window.usePhoto = function () { return store(function () { return D.photoUrl || null }) }
  window.usePhotos = function () { return store(function () { return D.photoUrls || NO }) }
  window.usePhotoBehind = function () { return store(function () { return !!D.photoBehind }) }

  window.miro = { state: { status: null, photo: null, photos: [] }, send: window.sendMessage, notify: window.showNotification }

  window.getUserValue = function (k) { return D.values ? D.values[k] : undefined }
  window.setUserValue = function (k, v) {
    if (!D.live) return
    D.values = Object.assign({}, D.values)
    if (v === null || v === undefined) delete D.values[k]; else D.values[k] = v
    post('value', { key: text(k), value: v === undefined ? null : v })
    subs.forEach(function (f) { f() })
  }
  window.useUserValue = function (k, initial) {
    var v = R.useSyncExternalStore(function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f }) } }, function () { return window.getUserValue(k) })
    var now = v === undefined ? initial : v
    return [now, function (next) { var cur = window.getUserValue(k); window.setUserValue(k, typeof next === 'function' ? next(cur === undefined ? initial : cur) : next) }]
  }

  function clsx() {
    var out = []
    for (var i = 0; i < arguments.length; i++) { var a = arguments[i]; if (!a) continue
      if (Array.isArray(a)) { var n = clsx.apply(null, a); if (n) out.push(n) } else if (typeof a === 'object') { for (var k in a) if (a[k]) out.push(k) } else out.push(a) }
    return out.join(' ')
  }
  clsx.clsx = clsx; clsx.default = clsx; clsx.__esModule = true

  function icon(name, node) {
    var C = R.forwardRef(function (p, ref) {
      var q = Object.assign({}, p), size = q.size || 24, width = q.strokeWidth || 2
      if (q.absoluteStrokeWidth) width = Number(width) * 24 / Number(size)
      var color = q.color || 'currentColor', kids = q.children
      delete q.size; delete q.color; delete q.absoluteStrokeWidth; delete q.children
      return R.createElement.apply(null, ['svg', Object.assign({ ref: ref, xmlns: 'http://www.w3.org/2000/svg', width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, q, { strokeWidth: width, className: clsx('lucide', p.className) })]
        .concat(node.map(function (n, i) { return R.createElement(n[0], Object.assign({ key: i }, n[1])) }), kids))
    })
    C.displayName = name
    return C
  }
  var made = {}
  function icons() { for (var k in D.icons) if (!made[k]) made[k] = icon(k, D.icons[k]); return Object.assign({ __esModule: true, icons: made }, made) }

  function req(path) {
    if (path === 'react') return R
    if (path === 'react-dom' || path === 'react-dom/client') return window.ReactDOM
    if (path === 'react/jsx-runtime') return { jsx: R.createElement, jsxs: R.createElement, Fragment: R.Fragment }
    if (path === 'clsx') return clsx
    if (path === 'lucide-react') return icons()
    if (path === 'motion/react' || path === 'framer-motion') return window.__miroMotion.react
    if (path === 'motion') return window.__miroMotion.dom
    return load(path.split('/').pop().replace(/\.(jsx|tsx|js|ts)$/, ''))
  }
  function load(name) {
    if (mods[name]) return mods[name].exports
    if (!defs[name]) throw new Error(name + ' 화면이 없어요.')
    var m = (mods[name] = { exports: {} })
    defs[name](m.exports, req, m)
    return m.exports
  }

  var failed = false
  function fail(e) { if (failed) return; failed = true; post('error', { text: text((e && e.message) || e).slice(0, 300) }) }
  window.addEventListener('error', function (e) { fail(e.error || e.message) })

  function Boundary(p) { R.Component.call(this, p); this.state = { bad: false } }
  Boundary.prototype = Object.create(R.Component.prototype)
  Boundary.getDerivedStateFromError = function () { return { bad: true } }
  Boundary.prototype.componentDidCatch = function (e) { fail(e) }
  Boundary.prototype.render = function () { return this.state.bad ? null : this.props.children }

  var draw = null
  window.__miroDef = function (name, fn) { defs[name] = fn }
  window.__miroRun = function (data) {
    D = data
    window.miro.state = { status: D.status || null, photo: null, photos: [] }
    takePhotos({ photo: data.photo, photos: data.photos || [] })
    if (D.dark) document.documentElement.classList.add('dark')
    try {
      if (defs['@shared']) { var s = load('@shared'); for (var k in s) if (k !== 'default' && k !== '__esModule') try { window[k] = s[k] } catch (e) { /* 이미 있는 이름 */ } }
      var main = load(D.tag), root = document.getElementById('root')
      var view = window.ReactDOM.createRoot(root)
      draw = function () { view.render(R.createElement(Boundary, null, R.createElement(main.default || main[D.tag], D.props || {}))) }
      draw()
      if (D.fit) new ResizeObserver(function () { post('height', { h: Math.ceil(root.getBoundingClientRect().height) }) }).observe(root)
    } catch (e) { fail(e) }
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || !e.data.miroSet) return
    var changed = e.data.miroSet.props && JSON.stringify(e.data.miroSet.props) !== JSON.stringify(D.props || {})
    Object.assign(D, e.data.miroSet)
    takePhotos(e.data.miroSet)
    if (changed && draw) draw()
    subs.forEach(function (f) { f() })
  })
})()
