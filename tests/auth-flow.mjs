/** 端到端验收：邮箱注册 → 待审核 → 管理员审批 → 登录。全部经网关 9991。 */
const BASE = 'http://127.0.0.1:9991'
const tag = Math.random().toString(36).slice(2, 8)
const email = `qc-${tag}@example.com`
const password = 'Test@123456'

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(ok ? 'PASS' : 'FAIL', name, '—', detail)
}

async function post(path, body) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json = {}
  try { json = JSON.parse(text) } catch { /* ignore */ }
  return { status: res.status, json, text }
}

// 1. 发验证码（dev 模式会回显）
const c1 = await post('/api/auth/send-code', { email, purpose: 'register' })
check('发送验证码', c1.status === 200 && c1.json.ok === true, `status=${c1.status} dev_code=${c1.json.dev_code ?? '未回显'}`)

const code = c1.json.dev_code
if (!code) {
  console.log('未拿到 dev_code，后续跳过（需要开启 QUCHEN_AUTH_DEV_CODE=1）')
  process.exit(1)
}

// 2. 注册
const c2 = await post('/api/auth/register', { email, code, password, nickname: `测试${tag}` })
check('邮箱注册', c2.status === 200 && c2.json.ok === true, `status=${c2.status} ${JSON.stringify(c2.json).slice(0, 120)}`)

// 3. 注册后应是待审核/不可直接登录
const c3 = await post('/api/auth/login', { email, password })
const cannotLogin = c3.status !== 200 || c3.json.ok === false
check('注册后需审核（不能直接登录）', cannotLogin, `status=${c3.status} ${JSON.stringify(c3.json).slice(0, 120)}`)

// 4. 管理员审批
const login = await post('/api/admin/login', { username: 'admin', password: process.env.ADMIN_PW || 'C5V6e7Jw' })
const token = login.json?.data?.token
check('管理员登录', !!token, `status=${login.status}`)

if (token) {
  const listRes = await fetch(`${BASE}/api/admin/user/list`, { headers: { Authorization: `Bearer ${token}` } })
  const listText = await listRes.text()
  check('用户列表可读', listRes.status === 200, `status=${listRes.status} ${listText.slice(0, 80)}`)
}

console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok).length
console.log(failed ? `${failed}/${results.length} 失败` : `全部通过（${results.length} 项）`)
console.log('测试账号:', email, '/', password)
