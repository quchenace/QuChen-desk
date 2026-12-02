/** 安全地打补丁 config.yaml（UTF-8 无损，避免 PowerShell 字符串替换破坏中文注释）。 */
import { readFileSync, writeFileSync } from 'node:fs'

const FILE = 'D:/QUCHENALL/QuChenDev/RustDesk-自建/api/release/conf/config.yaml'
let s = readFileSync(FILE, 'utf8')
const before = s.length

const edits = [
  [/register:\s*false/, 'register: true'],
  [/register-status:\s*1/, 'register-status: 2'],
  [/title:\s*"RustDesk API Admin"/, 'title: "QuChen 控制台"'],
  [/id-server:\s*"192\.168\.1\.66:21116"/, 'id-server: "192.168.0.107:21116"'],
  [/relay-server:\s*"192\.168\.1\.66:21117"/, 'relay-server: "192.168.0.107:21117"'],
  [/key:\s*""/, 'key: "DiTt+kxjc16UM7q+zTmnSfBCnsQLLCX5bX4Lo++36vM="'],
  [/key-file:\s*"\/data\/id_ed25519\.pub"/, 'key-file: ""'],
]

for (const [re, to] of edits) {
  if (!re.test(s)) console.log('未命中:', re.source)
  s = s.replace(re, to)
}

writeFileSync(FILE, s, 'utf8')
console.log(`写入完成 ${before} -> ${s.length}`)

// 立刻自检关键字段
const check = ['register: true', 'register-status: 2', 'QuChen 控制台', '192.168.0.107:21116', 'DiTt+kxj']
for (const c of check) console.log(c, s.includes(c) ? 'OK' : 'MISSING')
