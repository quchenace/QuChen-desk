/**
 * QuChen 控制台后端代理
 *
 * 目的：把两个后端（账号服务 8788、设备管理 21114）聚合成一个自家界面，
 * 前端不需要知道两套鉴权（一个用 Bearer，一个用 api-token 头）。
 *
 * 凭据来源：环境变量优先，其次 console-secrets.json（本机文件，不进仓库）
 *   QC_ADMIN_USER / QC_ADMIN_PASS     rustdesk-api 的管理员
 *   QC_OWNER_EMAIL / QC_OWNER_PASS    账号服务的 owner（审批用户用）
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.env.QC_ROOT || 'D:/QUCHENALL/QuChenDev/RustDesk-自建'
const SECRETS_FILE = join(ROOT, 'console-secrets.json')

export function loadSecrets() {
  let file = {}
  try { if (existsSync(SECRETS_FILE)) file = JSON.parse(readFileSync(SECRETS_FILE, 'utf8')) } catch { /* ignore */ }
  return {
    adminUser: process.env.QC_ADMIN_USER || file.adminUser || 'admin',
    adminPass: process.env.QC_ADMIN_PASS || file.adminPass || '',
    ownerEmail: process.env.QC_OWNER_EMAIL || file.ownerEmail || 'quchenace@qq.com',
    ownerPass: process.env.QC_OWNER_PASS || file.ownerPass || '',
  }
}

/* ------------------------------ 令牌缓存 ------------------------------ */

const cache = { adminToken: null, adminAt: 0, ownerToken: null, ownerAt: 0 }
const TOKEN_TTL = 6 * 60 * 60 * 1000

async function jfetch(url, options = {}, timeoutMs = 15000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}

/** 登进 rustdesk-api，拿 api-token（该头是它的鉴权方式）。 */
async function adminToken(force = false) {
  const s = loadSecrets()
  if (!force && cache.adminToken && Date.now() - cache.adminAt < TOKEN_TTL) return cache.adminToken
  const r = await jfetch('http://127.0.0.1:21114/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: s.adminUser, password: s.adminPass }),
  })
  const token = r.json?.data?.token
  if (!token) throw new Error(`admin login failed: ${r.status} ${String(r.json?.message ?? r.text.slice(0, 60))}`)
  cache.adminToken = token
  cache.adminAt = Date.now()
  return token
}

/** 登进账号服务，拿 Bearer token（审批用户用）。 */
async function ownerToken(force = false) {
  const s = loadSecrets()
  if (!force && cache.ownerToken && Date.now() - cache.ownerAt < TOKEN_TTL) return cache.ownerToken
  const r = await jfetch('http://127.0.0.1:8788/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: s.ownerEmail, password: s.ownerPass }),
  })
  const token = r.json?.access_token ?? r.json?.token
  if (!token) throw new Error(`owner login failed: ${r.status} ${String(r.json?.message ?? r.text.slice(0, 60))}`)
  cache.ownerToken = token
  cache.ownerAt = Date.now()
  return token
}

async function adminCall(path, { method = 'GET', body } = {}) {
  const token = await adminToken()
  const r = await jfetch(`http://127.0.0.1:21114${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'api-token': token },
    ...body ? { body: JSON.stringify(body) } : {},
  })
  if (r.status === 403 || r.status === 401) {
    cache.adminToken = null
    const fresh = await adminToken(true)
    return jfetch(`http://127.0.0.1:21114${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'api-token': fresh },
      ...body ? { body: JSON.stringify(body) } : {},
    })
  }
  return r
}

async function ownerCall(path, { method = 'GET', body } = {}) {
  const token = await ownerToken()
  const r = await jfetch(`http://127.0.0.1:8788${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...body ? { body: JSON.stringify(body) } : {},
  })
  if (r.status === 401) {
    cache.ownerToken = null
    const fresh = await ownerToken(true)
    return jfetch(`http://127.0.0.1:8788${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${fresh}` },
      ...body ? { body: JSON.stringify(body) } : {},
    })
  }
  return r
}

/* ------------------------------ 聚合接口 ------------------------------ */

export async function summary() {
  const out = { devices: [], users: [], stats: {}, version: null, error: null }
  try {
    const peers = await adminCall('/api/admin/peer/list?page=1&page_size=200')
    const list = peers.json?.data?.peers ?? peers.json?.data?.list ?? []
    out.devices = list.map((p) => ({
      id: p.id,
      hostname: p.hostname ?? '',
      username: p.username ?? '',
      os: p.os ?? '',
      version: p.version ?? '',
      alias: p.alias ?? '',
      online: (p.last_online_time ?? 0) > 0,
      lastOnline: p.last_online_time ?? 0,
    }))
    out.stats.devices = out.devices.length
  } catch (e) { out.error = `设备接口: ${e.message}` }

  try {
    const users = await ownerCall('/api/admin/users?limit=200')
    const list = users.json?.users ?? users.json?.data?.users ?? []
    out.users = list.map((u) => ({
      id: u.id, email: u.email, role: u.role, status: u.status,
      createdAt: u.created_at, lastLogin: u.last_login_at,
    }))
    out.stats.users = out.users.length
    out.stats.pending = out.users.filter((u) => u.status === 'pending').length
    out.stats.active = out.users.filter((u) => u.status === 'active').length
  } catch (e) { out.error = (out.error ? out.error + ' | ' : '') + `用户接口: ${e.message}` }

  try {
    const v = await jfetch('http://127.0.0.1:9991/update/status')
    out.version = v.json
  } catch { /* ignore */ }

  return out
}

export async function userAction(id, action, extra = {}) {
  const allowed = ['approve', 'reject', 'ban', 'unban', 'reset-password']
  if (!allowed.includes(action)) throw new Error(`unsupported action: ${action}`)
  return ownerCall(`/api/admin/users/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: extra })
}

export async function peerList() {
  return adminCall('/api/admin/peer/list?page=1&page_size=200')
}

/* ------------------------------ 审计 ------------------------------ */

const API_DB = 'D:/QUCHENALL/QuChenDev/RustDesk-自建/api/release/data/rustdeskapi.db'
const ACCOUNT_DB = 'D:/QUCHENALL/QuChenDev/QuChen-Account/data/accounts.db'

function openDb(file) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  return new DatabaseSync(file, { readOnly: true })
}

/** 设备连接审计（谁在什么时候连了哪台机器）。 */
export function connectionAudit(limit = 50) {
  let db
  try {
    db = openDb(API_DB)
    const cols = db.prepare('PRAGMA table_info(audit_conns)').all().map((c) => c.name)
    const pick = ['id', 'peer_id', 'from_peer', 'action', 'ip', 'created_at', 'user_id'].filter((c) => cols.includes(c))
    const rows = db.prepare(`SELECT ${pick.join(',')} FROM audit_conns ORDER BY rowid DESC LIMIT ${Number(limit) || 50}`).all()
    return { ok: true, rows, columns: pick }
  } catch (e) {
    return { ok: false, message: String(e.message ?? e).slice(0, 120), rows: [] }
  } finally { try { db?.close() } catch { /* ignore */ } }
}

/** 登录审计（账号服务的 login_logs 或 users.last_login_at）。 */
export function loginAudit(limit = 50) {
  let db
  try {
    db = openDb(ACCOUNT_DB)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name)
    if (tables.includes('login_logs')) {
      const rows = db.prepare(`SELECT * FROM login_logs ORDER BY rowid DESC LIMIT ${Number(limit) || 50}`).all()
      return { ok: true, source: 'login_logs', rows }
    }
    const rows = db.prepare('SELECT email, role, status, last_login_at, created_at FROM users ORDER BY last_login_at DESC LIMIT 50').all()
    return { ok: true, source: 'users', rows }
  } catch (e) {
    return { ok: false, message: String(e.message ?? e).slice(0, 120), rows: [] }
  } finally { try { db?.close() } catch { /* ignore */ } }
}

export function auditSummary() {
  return { connections: connectionAudit(50), logins: loginAudit(50) }
}
