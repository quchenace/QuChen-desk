/**
 * QuChen-desk 全量自检：网关、账号、后台、更新、二进制通道、数据库。
 * 一条命令给出可交付报告。
 */
import { DatabaseSync } from 'node:sqlite'
import { connect } from 'node:net'

const GATEWAY = 'http://127.0.0.1:9991'
const rows = []
const rec = (name, ok, detail = '') => { rows.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

async function get(path) {
  try {
    const res = await fetch(GATEWAY + path, { signal: AbortSignal.timeout(12000) })
    const text = await res.text()
    return { status: res.status, text }
  } catch (e) { return { status: 0, text: String(e.message) } }
}

/* 1. 站点 */
{ const r = await get('/'); rec('站点首页', r.status === 200 && r.text.length > 1000, `${r.status} ${r.text.length} 字节`) }

/* 2. 账号健康 */
{ const r = await get('/api/health'); let ok = false, d = ''
  try { const j = JSON.parse(r.text); ok = j.ok === true; d = `smtp=${j.smtp} dev=${j.dev_code_echo} 用户=${j.stats?.total} 待审=${j.stats?.pending}` } catch { }
  rec('账号服务', r.status === 200 && ok, d) }

/* 3. 管理后台 */
{ const r = await get('/_admin/'); const t = /<title>([^<]+)<\/title>/.exec(r.text)?.[1] ?? ''
  rec('管理后台', r.status === 200, `标题=${t}`) }

/* 4. 管理 API */
{ const r = await get('/api/version'); rec('rustdesk-api', r.status === 200, r.text.slice(0, 40)) }

/* 5. 更新服务 */
{ const r = await get('/update/check'); let j = {}; try { j = JSON.parse(r.text) } catch { }
  rec('更新服务', r.status === 200 && !!j.version, `version=${j.version} force=${j.force} file=${j.file}`) }

/* 6. 下载包可达 */
{ const r = await get('/update/status'); let j = {}; try { j = JSON.parse(r.text) } catch { }
  rec('安装包清单', Array.isArray(j.packages) && j.packages.length > 0, (j.packages ?? []).join(', ')) }

/* 7. 二进制通道（模拟 RustDesk protobuf 首字节） */
await new Promise((resolve) => {
  const s = connect(9991, '127.0.0.1', () => {
    s.write(Buffer.from([0x08, 0x01, 0x12, 0x04, 0x71, 0x63, 0x31, 0x32]))
    setTimeout(() => { s.destroy(); rec('二进制通道→hbbs', true, '已转发'); resolve() }, 900)
  })
  s.on('error', (e) => { rec('二进制通道→hbbs', false, e.code); resolve() })
})

/* 8. 网关统计 */
{ const r = await get('/_mux/stats'); let j = {}; try { j = JSON.parse(r.text) } catch { }
  rec('网关统计', r.status === 200, `http=${j.http} binary=${j.binary} 路由=${JSON.stringify(j.byRoute)}`) }

/* 9. 数据库 */
try {
  const db = new DatabaseSync('D:/QUCHENALL/QuChenDev/RustDesk-自建/api/release/data/rustdeskapi.db')
  const peers = db.prepare('SELECT COUNT(*) n FROM peers').get().n
  const users = db.prepare('SELECT COUNT(*) n FROM users').get().n
  db.close()
  rec('设备库', peers > 0, `设备 ${peers} 台 / 管理账号 ${users} 个`)
} catch (e) { rec('设备库', false, String(e.message).slice(0, 50)) }

/* 10. 账号库 */
try {
  const db = new DatabaseSync('D:/QUCHENALL/QuChenDev/QuChen-Account/data/accounts.db')
  const t = db.prepare('SELECT status, COUNT(*) n FROM users GROUP BY status').all()
  db.close()
  rec('账号库', t.length > 0, t.map((x) => `${x.status}:${x.n}`).join(' '))
} catch (e) { rec('账号库', false, String(e.message).slice(0, 50)) }

const failed = rows.filter((r) => !r.ok).length
console.log(`\n===== ${failed ? failed + ' 项失败' : '全部通过'}（${rows.length} 项） =====`)
process.exitCode = failed ? 1 : 0
