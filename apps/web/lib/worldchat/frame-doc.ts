// iframe 안의 window.miro. 부모와 postMessage 로만 말한다(sandbox, same-origin 없음 → 미로 쿠키·세션에 못 닿는다).
const SDK = `(()=>{let seq=0;const wait=new Map();const subs={state:new Set(),turn:new Set(),busy:new Set()};
const call=(type,payload)=>new Promise((res,rej)=>{const id=++seq;wait.set(id,{res,rej});parent.postMessage({miro:1,id,type,payload},'*')});
addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;if(!m||!m.miro)return;
if(m.reply){const w=wait.get(m.reply);if(!w)return;wait.delete(m.reply);m.error?w.rej(Object.assign(new Error(m.error),{reason:m.error})):w.res(m.value);return}
if(m.event==='state')window.miro.state=m.value;(subs[m.event]||new Set()).forEach(f=>{try{f(m.value)}catch(err){console.error(err)}})});
window.miro={state:__INIT__,on(ev,fn){if(!subs[ev])subs[ev]=new Set();subs[ev].add(fn);return()=>subs[ev].delete(fn)},
history:n=>call('history',{n:n||30}),send:t=>call('send',{text:String(t)}),act:(id,args)=>call('act',{id,args:args||{}}),asset:id=>__ASSETS__[String(id)]||''};})();`

const safe = (s: string) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')

/** 제작자 화면 iframe 문서(srcdoc). sandbox="allow-scripts" 와 함께 쓴다 — 불투명 출처라 미로 쿠키·세션에 못 닿고, CSP 로 외부 요청을 막는다. */
export function frameDoc(bundle: string, state: unknown, assets: Record<string, string> = {}) {
  // 그림은 이 사이트의 공개 미디어 주소로만(절대 주소). 불투명 출처라 'self' 가 듣지 않아 출처를 적는다.
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const abs = Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, origin + v]))
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: ${origin}/media/; font-src data:; connect-src 'none'">
<style>html,body,#root{margin:0;height:100%}</style></head><body><div id="root"></div>
<script>${safe(SDK.replace('__INIT__', json(state)).replace('__ASSETS__', json(abs)))}</script>
<script>${safe(bundle)}</script></body></html>`
}

