/**
 * 通过 DevTools 协议检查 QuChen-desk 渲染进程：
 *   1. 读 document.title / DOM 是否有内容
 *   2. 抓 console 错误
 *   3. 手动执行一次 fetch 测试连通性
 *
 * 用法：先以 --remote-debugging-port=9333 启动客户端，再跑本脚本。
 */
const DEBUG_PORT = Number(process.env.CDP_PORT || 9333)

async function targets() {
  const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
  return res.json()
}

function cdp(ws, method, params = {}) {
  const id = ++cdp.seq
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), 15000)
    const handler = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id !== id) return
      ws.removeEventListener('message', handler)
      clearTimeout(timer)
      resolve(msg.result)
    }
    ws.addEventListener('message', handler)
    ws.send(JSON.stringify({ id, method, params }))
  })
}
cdp.seq = 0

const list = await targets()
const page = list.find((t) => t.type === 'page')
if (!page) { console.log('没有可调试页面'); process.exit(1) }

console.log('调试目标:', page.title, page.url.slice(0, 90))

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws connect failed')) })

// 收集 console 消息
const consoleMsgs = []
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
    consoleMsgs.push(`[${msg.params.type}] ${text}`.slice(0, 200))
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    consoleMsgs.push(`[EXCEPTION] ${d.text} ${d.exception?.description ?? ''}`.slice(0, 300))
  }
})

await cdp(ws, 'Runtime.enable')

// 1. 页面基本信息
const evalInfo = await cdp(ws, 'Runtime.evaluate', {
  expression: `JSON.stringify({
    title: document.title,
    bodyLen: document.body.innerHTML.length,
    hash: location.hash,
    appDiv: (document.getElementById('app')||{}).innerHTML ? document.getElementById('app').innerHTML.length : 0,
    keys: Object.keys(localStorage).slice(0,10)
  })`,
  returnByValue: true,
})
console.log('页面状态:', evalInfo.result?.value)

// 2. 手动测连通性（从渲染进程内发起，能暴露 CORS/网络问题）
const evalFetch = await cdp(ws, 'Runtime.evaluate', {
  expression: `(async()=>{ try {
    const r = await fetch('http://192.168.0.107:4300/desk_user/find_receiver_by_uuid?uuid=probe', {cache:'no-store'});
    return 'HTTP ' + r.status + ' ' + (await r.text()).slice(0,60);
  } catch(e) { return 'FETCH_FAIL ' + e.message } })()`,
  awaitPromise: true,
  returnByValue: true,
})
console.log('渲染进程内 fetch 测试:', evalFetch.result?.value)

// 3. 输出 console
console.log('\n=== console（最近 20 条）===')
for (const m of consoleMsgs.slice(-20)) console.log('  ' + m)

ws.close()
process.exit(0)
