/** 检查客户端是否拿到设备 UUID，以及发起过哪些请求。 */
const DEBUG_PORT = Number(process.env.CDP_PORT || 9333)

const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()
const page = list.find((t) => t.type === 'page' && t.url.startsWith('file://'))
if (!page) { console.log('无应用页面'); process.exit(1) }

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws fail')) })

let seq = 0
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq
  const timer = setTimeout(() => reject(new Error('timeout')), 20000)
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

// localStorage 全量
const ls = await cdp('Runtime.evaluate', {
  expression: `JSON.stringify(Object.fromEntries(Object.entries(localStorage)), null, 1)`,
  returnByValue: true,
})
console.log('=== localStorage ===')
console.log(ls.result?.value)

// 页面上显示的文字（找设备 ID / 密码）
const text = await cdp('Runtime.evaluate', {
  expression: `(document.querySelector('#app')?.innerText ?? '').slice(0, 600)`,
  returnByValue: true,
})
console.log('\n=== 页面文字 ===')
console.log(text.result?.value)

// 主动测 create 接口（渲染进程内）
const probe = await cdp('Runtime.evaluate', {
  expression: `(async()=>{try{
    const r = await fetch('http://192.168.0.107:4300/desk_user/create',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    return r.status + ' ' + (await r.text()).slice(0,150);
  }catch(e){return 'FAIL '+e.message}})()`,
  awaitPromise: true,
  returnByValue: true,
})
console.log('\n=== create 接口测试 ===')
console.log(probe.result?.value)

ws.close()
process.exit(0)
