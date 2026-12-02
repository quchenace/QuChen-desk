/**
 * 审批闭环验收：管理员在账号服务里批准待审用户 → 用户可登录。
 * 全程经网关 9991。
 */
const BASE = 'http://127.0.0.1:9991'
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'quchenace@qq.com'
const ADMIN_PW = process.env.ADMIN_PW || 'Quchennb1'

const results = []
const check = (n, ok, d) => { results.push({ n, ok }); console.log(ok ? 'PASS' : 'FAIL', n, '—', d) }

async function call(path, { method = 'POST', body, token } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const res = await fetch(BASE + path, { method, headers, ...body ? { body: JSON.stringify(body) } : {} })
  const text = await res.text()
  let json = {}
  try { json = JSON.parse(text) } catch { /* ignore */ }
  return { status: res.status, json, text }
}

// 1. 管理员登录账号服务
const login = await call('/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PW } })
const token = login.json?.token ?? login.json?.data?.token ?? login.json?.access_token
check('管理员登录账号服务', login.status === 200 && !!token, `status=${login.status} keys=${Object.keys(login.json).join(',')}`)

if (!token) {
  console.log('未取到 token，后续跳过。响应:', login.text.slice(0, 200))
  process.exit(1)
}

// 2. 拉用户列表，找待审核的
const list = await call('/api/admin/users?status=pending', { method: 'GET', token })
const users = list.json?.users ?? list.json?.data?.users ?? list.json?.data ?? []
check('读取待审用户列表', list.status === 200, `status=${list.status} count=${Array.isArray(users) ? users.length : 'n/a'}`)

const pending = Array.isArray(users) ? users.find((u) => u.status === 'pending' || u.email?.includes('qc-')) : null
if (!pending) {
  console.log('没找到待审用户，响应:', list.text.slice(0, 200))
  process.exit(1)
}

// 3. 批准
const appr = await call(`/api/admin/users/${pending.id}/approve`, { body: {}, token })
check('管理员批准用户', appr.status === 200 && (appr.json.ok !== false), `status=${appr.status} ${JSON.stringify(appr.json).slice(0, 80)}`)

// 4. 批准后能登录（用测试账号密码）
if (process.env.TEST_EMAIL && process.env.TEST_PW) {
  const u = await call('/api/auth/login', { body: { email: process.env.TEST_EMAIL, password: process.env.TEST_PW } })
  check('批准后用户可登录', u.status === 200, `status=${u.status}`)
}

const failed = results.filter((r) => !r.ok).length
console.log('\n' + (failed ? `${failed}/${results.length} 失败` : `全部通过（${results.length} 项）`))
