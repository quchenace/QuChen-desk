/** 查询 rustdesk-api 的 SQLite 库，确认设备/用户是否已入库。 */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('D:/QUCHENALL/QuChenDev/RustDesk-自建/api/release/data/rustdeskapi.db')

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
console.log('表:', tables.map((t) => t.name).join(', '))

for (const t of ['peers', 'users', 'user_peers', 'groups', 'tags']) {
  try {
    const c = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()
    console.log(`  ${t.padEnd(12)} 行数: ${c.n}`)
  } catch (error) {
    console.log(`  ${t.padEnd(12)} 不存在/读取失败`)
  }
}

try {
  const rows = db.prepare('SELECT id, hostname, username, status, updated_at FROM peers LIMIT 5').all()
  console.log('\n=== peers 明细 ===')
  for (const r of rows) console.log(' ', JSON.stringify(r))
} catch (error) {
  console.log('peers 读取失败:', String(error.message).slice(0, 60))
}

try {
  const users = db.prepare('SELECT id, username, status FROM users LIMIT 5').all()
  console.log('\n=== users 明细 ===')
  for (const r of users) console.log(' ', JSON.stringify(r))
} catch { /* 忽略 */ }

db.close()
