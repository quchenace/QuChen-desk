/**
 * Set RustDesk permanent password (unattended access) in RustDesk.toml.
 * Usage: node set-unattended.mjs <password>
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const pw = process.argv[2]
if (!pw) { console.error('usage: node set-unattended.mjs <password>'); process.exit(1) }

const file = join(homedir(), 'AppData', 'Roaming', 'RustDesk', 'config', 'RustDesk.toml')
if (!existsSync(file)) { console.error('config not found: ' + file); process.exit(1) }

let s = readFileSync(file, 'utf8')
const before = s
s = s.replace(/password\s*=\s*''/, "password = '" + pw + "'")
if (s === before) {
  if (/password\s*=\s*'/.test(s)) console.log('password already set, no change')
  else console.log('password field not found')
} else {
  writeFileSync(file, s, 'utf8')
  console.log('permanent password written, restart client to apply')
}
