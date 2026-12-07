/**
 * QuChen gateway - single-tunnel multiplexer.
 *
 * One SakuraFrp TCP tunnel must expose both:
 *   1. HTTP (site, admin console, account API)
 *   2. RustDesk ID server (hbbs, binary protobuf on 21116)
 *
 * Discrimination: first byte only.
 *   HTTP request line starts with an uppercase letter (0x41-0x5A).
 *   RustDesk protobuf starts with a field tag (0x08/0x0A/0x12...), never in that range.
 *
 * HTTP routing (first match wins):
 *   /api/auth/*, /api/health, /api/me  -> QuChen-Account  8788
 *   /_admin/*, /api/admin/*           -> rustdesk-api    21114
 *   /update/*                         -> built-in updater
 *   everything else                   -> QuChen-Web      9990
 *
 * Node builtins only.
 */
import { createServer } from 'node:http'
import { createServer as createNetServer, connect as netConnect } from 'node:net'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LISTEN_PORT = Number(process.env.QC_PORT || 9991)
const ACCOUNT = { host: '127.0.0.1', port: Number(process.env.QC_ACCOUNT || 8788) }
const ADMIN = { host: '127.0.0.1', port: Number(process.env.QC_ADMIN || 21114) }
const WEB = { host: '127.0.0.1', port: Number(process.env.QC_WEB || 9990) }
const HBBS = { host: '127.0.0.1', port: Number(process.env.QC_HBBS || 21116) }
const BILLD = { host: '127.0.0.1', port: Number(process.env.QC_BILLD || 4300) }

/** BilldDesk 服务端的全部路由前缀（来自 src/router/*.ts 的 new Router({prefix})）。 */
const BILLD_PREFIXES = [
  '/area', '/auth', '/bilibili', '/desk_user', '/desk_version', '/gift_record',
  '/global_msg', '/goods', '/init', '/live', '/live_config', '/live_play',
  '/live_record', '/live_room', '/login_record', '/order', '/other', '/qiniu_data',
  '/qq_user', '/role', '/settings', '/signin_record', '/signin_statistics', '/srs',
  '/tencentcloud_css', '/user', '/user_live_room', '/wallet', '/wallet_record',
  '/wechat_user', '/ws_message',
]
/** Socket.IO 默认路径，网页与客户端都用它做实时信令。 */
const BILLD_WS_PATH = '/socket.io/'
const ROOT = process.env.QC_ROOT || 'D:/QUCHENALL/QuChenDev/RustDesk-自建'
const UPDATE_DIR = join(ROOT, 'update')
const PKG_DIR = join(UPDATE_DIR, 'packages')
const VERSION_FILE = join(UPDATE_DIR, 'version.json')

/* ------------------------------ stats ------------------------------ */

const stats = { http: 0, binary: 0, byRoute: { web: 0, admin: 0, account: 0, update: 0 } }
const startedAt = Date.now()

/* ------------------------------ HTTP ------------------------------ */

function pickUpstream(pathname) {
  // 账号服务独占：登录注册与「用户审批」
  if (/^\/api\/auth\//.test(pathname)) return { target: ACCOUNT, tag: 'account' }
  if (/^\/api\/admin\/users/.test(pathname)) return { target: ACCOUNT, tag: 'account' }
  if (/^\/api\/admin\/(me|login|logout)/.test(pathname)) return { target: ACCOUNT, tag: 'account' }
  if (/^\/api\/health$/.test(pathname) || /^\/api\/me$/.test(pathname)) return { target: ACCOUNT, tag: 'account' }
  // 自家控制台
  if (/^\/console(\/|$)/.test(pathname)) return { target: null, tag: 'console' }
  // 网页远控客户端（rustdesk-api 内置的 flutter web 构建）
  if (/^\/webclient(\/|$)/.test(pathname)) return { target: ADMIN, tag: 'webclient' }
  // BilldDesk 服务端：REST + Socket.IO（远控走这条，全部 HTTP/WS，能穿自动 HTTPS 隧道）
  if (pathname.startsWith(BILLD_WS_PATH)) return { target: BILLD, tag: 'billd-ws' }
  for (const p of BILLD_PREFIXES) {
    if (pathname === p || pathname.startsWith(p + '/')) return { target: BILLD, tag: 'billd' }
  }
  // 其余 /api/*（设备/分组/审计 + 客户端接口）归 rustdesk-api
  if (/^\/api\//.test(pathname)) return { target: ADMIN, tag: 'admin' }
  if (/^\/_admin(\/|$)/.test(pathname)) return { target: ADMIN, tag: 'admin' }
  if (/^\/update(\/|$)/.test(pathname)) return { target: null, tag: 'update' }
  if (/^\/_mux\/stats$/.test(pathname)) return { target: null, tag: 'stats' }
  return { target: WEB, tag: 'web' }
}

function forward(req, res, target, tag) {
  const { request: httpRequest } = process.getBuiltinModule('node:http')
  const upstream = httpRequest({
    host: target.host,
    port: target.port,
    method: req.method,
    path: req.url,
    headers: { ...req.headers, host: `${target.host}:${target.port}`, 'x-qc-route': tag },
  }, (upRes) => {
    res.writeHead(upRes.statusCode ?? 502, upRes.headers)
    upRes.pipe(res)
  })
  upstream.on('error', (err) => {
    if (res.headersSent) return res.end()
    res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ code: 502, message: `upstream down ${target.host}:${target.port} ${err.code ?? err.message}` }))
  })
  upstream.setTimeout(120000, () => upstream.destroy(new Error('upstream timeout')))
  req.pipe(upstream)
}

/* ---------------------------- updater ---------------------------- */

function readVersion() {
  try { return JSON.parse(readFileSync(VERSION_FILE, 'utf8')) } catch {
    return { version: '0.0.0', force: false, minVersion: '0.0.0', file: '', notes: 'not published' }
  }
}

function serveUpdate(res, pathname) {
  const json = (body) => {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  if (/^\/update\/check$/.test(pathname)) return json(readVersion())
  if (/^\/update\/status$/.test(pathname)) {
    return json({ ...readVersion(), packages: existsSync(PKG_DIR) ? readdirSync(PKG_DIR) : [] })
  }
  if (/^\/update\/download/.test(pathname)) {
    const name = decodeURIComponent(pathname.replace(/^\/update\/download\/?/, '')) || readVersion().file
    if (!name || !/^[\w.\-]+$/.test(name)) {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      return res.end('bad file name')
    }
    const file = join(PKG_DIR, name)
    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      return res.end('package not found')
    }
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': String(statSync(file).size),
      'content-disposition': `attachment; filename="${name}"`,
    })
    return createReadStream(file).pipe(res)
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
  res.end('updater: /update/check  /update/download/<name>  /update/status')
}

/* ---------------------------- 自家控制台 ---------------------------- */

const CONSOLE_DIR = join(ROOT, 'console')
let consoleMod = null

async function consoleApi(req, res, pathname) {
  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  try {
    consoleMod ??= await import('./console-backend.mjs')
    const parts = pathname.replace(/^\/console\/api\/?/, '').split('/').filter(Boolean)

    if (parts[0] === 'summary') return json(200, await consoleMod.summary())
    if (parts[0] === 'audit') return json(200, consoleMod.auditSummary())
    if (parts[0] === 'update') return json(200, readVersion())

    if (parts[0] === 'user' && parts[1] && parts[2] && req.method === 'POST') {
      const body = await readJsonBody(req)
      const r = await consoleMod.userAction(decodeURIComponent(parts[1]), parts[2], body)
      return json(r.status, r.json ?? { message: r.text.slice(0, 200) })
    }

    if (parts[0] === 'publish' && req.method === 'POST') {
      const body = await readJsonBody(req)
      if (!body.version || !body.file) return json(400, { message: 'version 和 file 必填' })
      const next = {
        version: String(body.version),
        force: !!body.force,
        minVersion: String(body.minVersion || body.version),
        file: String(body.file),
        notes: String(body.notes || ''),
        publishedAt: new Date().toISOString(),
        sha256: '',
      }
      if (!existsSync(join(PKG_DIR, next.file))) return json(400, { message: `安装包不存在：${next.file}` })
      writeFileSync(VERSION_FILE, JSON.stringify(next, null, 2), 'utf8')
      return json(200, next)
    }

    return json(404, { message: `未知控制台接口 /${parts.join('/')}` })
  } catch (error) {
    return json(502, { message: String(error?.message || error).slice(0, 200) })
  }
}

function readJsonBody(req, limit = 1024 * 1024) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size <= limit) chunks.push(c)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      try { resolve(text ? JSON.parse(text) : {}) } catch { resolve({}) }
    })
    req.on('error', () => resolve({}))
  })
}

function serveConsole(res, pathname) {
  if (/^\/console\/api(\/|$)/.test(pathname)) return false
  const file = join(CONSOLE_DIR, 'index.html')
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('console not installed')
    return true
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
  createReadStream(file).pipe(res)
  return true
}

const httpServer = createServer((req, res) => {
  stats.http++
  const pathname = new URL(req.url ?? '/', 'http://local').pathname
  const pick = pickUpstream(pathname)
  stats.byRoute[pick.tag] = (stats.byRoute[pick.tag] ?? 0) + 1
  if (pick.tag === 'update') return serveUpdate(res, pathname)
  if (pick.tag === 'stats') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify({ ...stats, uptimeSec: Math.round((Date.now() - startedAt) / 1000) }))
  }
  if (pick.tag === 'console') {
    if (/^\/console\/api(\/|$)/.test(pathname)) return void consoleApi(req, res, pathname)
    return void serveConsole(res, pathname)
  }
  forward(req, res, pick.target, pick.tag)
})

/* ---------------------- WebSocket 升级（网页远控） ---------------------- */
/**
 * RustDesk 的网页客户端通过 WebSocket 连到 hbbs 的 21118 端口做信令。
 * 单隧道下没有独立端口，所以在这里把 HTTP Upgrade 请求原样转发给 21118，
 * 握手完成后两端裸字节互通。
 */
function rawUpgrade(req, socket, head) {
  const url = req.url ?? '/'
  // Socket.IO（BilldDesk 远控信令）走 4300；其余走 RustDesk hbbs 的 21118
  const isBilld = url.startsWith(BILLD_WS_PATH)
  const target = isBilld
    ? { host: BILLD.host, port: BILLD.port }
    : { host: '127.0.0.1', port: Number(process.env.QC_HBBS_WS || 21118) }
  const up = netConnect(target.port, target.host, () => {
    const headerLines = Object.entries(req.headers)
      .filter(([k, v]) => v !== undefined)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    const raw = `${req.method} ${req.url} HTTP/1.1\r\n${headerLines.join('\r\n')}\r\n\r\n`
    up.write(raw)
    if (head && head.length) up.write(head)
    bridge(socket, up)
    const key = isBilld ? 'wsBilld' : 'ws'
    stats.byRoute[key] = (stats.byRoute[key] ?? 0) + 1
  })
  up.on('error', () => { try { socket.destroy() } catch { /* ignore */ } })
  socket.on('error', () => { try { up.destroy() } catch { /* ignore */ } })
}

httpServer.on('upgrade', (req, socket, head) => {
  const isBilld = (req.url ?? '').startsWith(BILLD_WS_PATH)
  console.error('[mux] ws upgrade ->', isBilld ? 'billd:4300' : 'hbbs:21118', req.url)
  rawUpgrade(req, socket, head)
})

/* --------------------------- byte sniffing --------------------------- */

function firstByteIsHttp(byte) {
  return byte >= 0x41 && byte <= 0x5a
}

function bridge(socket, upstream) {
  // 长连接（远控会话）不能挂 5 分钟空闲超时，否则画面静止几分钟就被踢断
  socket.setTimeout(0)
  upstream.setTimeout(0)
  upstream.on('data', (d) => socket.write(d))
  upstream.on('end', () => socket.end())
  upstream.on('error', () => socket.destroy())
  socket.on('data', (d) => upstream.write(d))
  socket.on('end', () => upstream.end())
  socket.on('error', () => upstream.destroy())
}

const netServer = createNetServer((socket) => {
  socket.setNoDelay(true)
  // 任何 socket 在拿到数据前就必须有 error 监听，否则客户端一 RST 就会把整个进程打挂
  const swallow = () => { try { socket.destroy() } catch { /* ignore */ } }
  socket.on('error', swallow)
  socket.on('data', () => {}) // 占位，避免 pause 期间丢事件

  socket.once('data', (chunk) => {
    if (firstByteIsHttp(chunk[0])) {
      // HTTP：交还给 http 解析器
      try {
        socket.pause()
        socket.unshift(chunk)
        httpServer.emit('connection', socket)
        socket.resume()
      } catch (err) {
        console.error('[mux] http handoff failed', err?.message ?? err)
        swallow()
      }
      return
    }
    // 二进制：转发给 hbbs
    stats.binary++
    console.error('[mux] binary -> hbbs', chunk[0])
    const up = netConnect(HBBS.port, HBBS.host, () => {
      try { up.write(chunk) } catch { /* ignore */ }
      bridge(socket, up)
    })
    up.on('error', swallow)
    up.on('close', swallow)
    socket.on('close', () => { try { up.destroy() } catch { /* ignore */ } })
  })

  socket.setTimeout(60000, () => { try { socket.destroy() } catch { /* ignore */ } })
})

// 兜底：任何未捕获异常只记录，不让网关整个退出
process.on('uncaughtException', (err) => {
  console.error('[mux] uncaughtException', err?.message ?? err)
})
process.on('unhandledRejection', (err) => {
  console.error('[mux] unhandledRejection', err?.message ?? err)
})

netServer.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(`[QuChen gateway] 0.0.0.0:${LISTEN_PORT}`)
  console.log(`  http  /api/auth        -> ${ACCOUNT.host}:${ACCOUNT.port}`)
  console.log(`  http  /_admin /api/admin -> ${ADMIN.host}:${ADMIN.port}`)
  console.log(`  http  /update          -> builtin`)
  console.log(`  http  other            -> ${WEB.host}:${WEB.port}`)
  console.log(`  tcp   binary           -> ${HBBS.host}:${HBBS.port}`)
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { try { netServer.close() } catch { /* ignore */ } process.exit(0) })
}
