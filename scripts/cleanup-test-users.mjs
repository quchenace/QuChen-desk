/** 清理测试账号（只删 qc-* 与 test*，保留 owner）。 */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('D:/QUCHENALL/QuChenDev/QuChen-Account/data/accounts.db')
const del = db.prepare("DELETE FROM users WHERE email LIKE 'qc-%' OR email LIKE 'test%'").run()
console.log('删除行数:', del.changes)
const left = db.prepare('SELECT email, role, status FROM users').all()
for (const x of left) console.log(' 保留:', x.email, x.role, x.status)
db.close()
