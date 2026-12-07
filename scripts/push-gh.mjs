/** 鐢?GitHub Contents API 鎺ㄩ€?QuChen-desk 浠撳簱锛坓ithub.com:443 涓嶉€氭椂浣跨敤锛夈€?*/
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOKEN = process.env.GHT
if (!TOKEN) { console.error('缂哄皯 GHT'); process.exit(1) }
const OWNER = 'quchenace'
const REPO = process.env.GH_REPO || 'QuChen-desk'
const BRANCH = 'main'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents`
const HEAD = { authorization: `Bearer ${TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'qc', 'content-type': 'application/json' }
const MSG = process.env.GH_MSG || 'feat: QuChen-desk'

const FILES = [
  'README.md',
  'BILLD-SERVER.md',
  'console-backend.mjs',
  'console/index.html',
  'CLEANUP-LOG.md',
  'mux.mjs',
  'start-all.ps1',
  'stop-all.ps1',
  'dist/install.ps1',
  'dist/update-check.ps1',
  'dist/run-hidden.vbs',
  'watchdog.ps1',
  'dist/launcher.vbs',
  'dist/set-unattended.mjs',
  'update/version.json',
  'scripts/check-db.mjs',
  'scripts/patch-config.mjs',
  'scripts/cleanup-test-users.mjs',
  'tests/selftest.mjs',
  'tests/deep-diag.mjs',
  'tests/inspect-client.mjs',
  'tests/check-state.mjs',
  'tests/check-app.mjs',
  'tests/project-health.mjs',
  'tests/auth-flow.mjs',
  'tests/approval-flow.mjs',
  'scripts/push-gh.mjs',
]

async function sha(path) {
  const res = await fetch(`${API}/${path}?ref=${BRANCH}`, { headers: HEAD })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${path} ${res.status}`)
  return (await res.json()).sha
}

let ok = 0, fail = 0
for (const path of FILES) {
  const full = join(ROOT, path)
  if (!existsSync(full)) { console.log('SKIP', path); continue }
  const content = readFileSync(full).toString('base64')
  const existing = await sha(path).catch(() => null)
  const res = await fetch(`${API}/${path}`, {
    method: 'PUT', headers: HEAD,
    body: JSON.stringify({ message: MSG, content, branch: BRANCH, ...existing ? { sha: existing } : {} }),
  })
  if (!res.ok) { console.log('FAIL', path, res.status, (await res.text()).slice(0, 100)); fail++; continue }
  console.log('OK  ', path, existing ? '(update)' : '(new)')
  ok++
}
console.log(`\ndone ${ok} ok / ${fail} fail -> https://github.com/${OWNER}/${REPO}`)







