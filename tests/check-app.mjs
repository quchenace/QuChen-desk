/** 精确检查应用页面（排除 DevTools 自身页面）。 */
const DEBUG_PORT = Number(process.env.CDP_PORT || 9333)

const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()
const page = list.find((t) => t.type === 'page' && t.url.startsWith('file://'))
if (!page) { console.log('未找到应用页面，现有目标：', list.map(t => t.url.slice(0, 40))); process.exit(1) }

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws fail')) })

let seq = 0
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq
  const timer = setTimeout(() => reject(new Error('timeout ' + method)), 20000)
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

const info = await cdp('Runtime.evaluate', {
  expression: `JSON.stringify({
    title: document.title,
    bodyLen: document.body.innerHTML.length,
    appLen: document.querySelector('#app')?.innerHTML.length ?? -1,
    hash: location.hash,
    scripts: [...document.scripts].map(s => s.src.slice(-45)),
    resourcesFailed: performance.getEntriesByType('resource').filter(e=>e.transferSize===0&&e.duration===0).map(e=>e.name.slice(-45)).slice(0,5)
  }, null, 1)`,
  returnByValue: true,
})
console.log('=== 应用页面状态 ===')
console.log(info.result?.value)

ws.close()
process.exit(0)
