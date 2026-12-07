/** 深挖：为什么 Vue 没挂载。检查 script 标签、资源加载状态、报错。 */
const DEBUG_PORT = Number(process.env.CDP_PORT || 9333)

const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()
const page = list.find((t) => t.type === 'page')
if (!page) { console.log('无页面'); process.exit(1) }

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws fail')) })

let seq = 0
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq
  const timer = setTimeout(() => reject(new Error('timeout ' + method)), 15000)
  const h = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id !== id) return
    ws.removeEventListener('message', h)
    clearTimeout(timer)
    resolve(m.result)
  }
  ws.addEventListener('message', h)
  ws.send(JSON.stringify({ id, method, params }))
})

await cdp('Runtime.enable')
await cdp('Log.enable')

const diag = await cdp('Runtime.evaluate', {
  expression: `JSON.stringify({
    scripts: [...document.scripts].map(s => ({src: s.src.slice(-40), type: s.type, module: s.type==='module'})),
    links: [...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.href.slice(-40)),
    appHtmlLen: document.querySelector('#app')?.innerHTML.length ?? -1,
    readyState: document.readyState,
    perfEntries: performance.getEntriesByType('resource').slice(-12).map(e => ({n: e.name.slice(-40), dur: Math.round(e.duration), size: e.transferSize}))
  }, null, 1)`,
  returnByValue: true,
})
console.log('=== 页面诊断 ===')
console.log(diag.result?.value)

// 尝试手动 import 主 bundle，看是否抛错
const tryImport = await cdp('Runtime.evaluate', {
  expression: `(async()=>{try{
    const s=[...document.scripts].find(x=>x.src&&x.src.endsWith('.js'));
    return s? 'found script: '+s.src.slice(-50) : 'no module script found';
  }catch(e){return 'ERR '+e.message}})()`,
  awaitPromise: true,
  returnByValue: true,
})
console.log('\n脚本查找:', tryImport.result?.value)

ws.close()
process.exit(0)
