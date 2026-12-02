/**
 * 项目体检：对 D:\QUCHENALL\QuChenDev 下的项目逐个检查
 *  - package.json 是否合法、main/入口是否存在
 *  - 依赖是否装齐（node_modules 有无）
 *  - 关键 JS 入口语法是否通过
 *  - 是否有可疑的巨量文件/残留产物
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = 'D:/QUCHENALL/QuChenDev'
const PROJECTS = [
  'QuChen-Account', 'QuChen-Web', 'QuChen-Radio', 'QuChen-VPN', 'QuChen-Debug',
  'QuChen-desk', 'RustDesk-自建', 'QuchenAI-API', 'dsh-quchenai', 'dsh-quchen-search',
  'dsh-mobile-web', '_src', '_review', '_e2e', '_downloads',
]

const rows = []
const rec = (p, item, status, detail = '') => {
  rows.push({ p, item, status, detail })
  const mark = status === 'OK' ? 'OK  ' : status === 'WARN' ? 'WARN' : 'FAIL'
  console.log(`${mark} ${p.padEnd(20)} ${item.padEnd(12)} ${detail}`)
}

function dirSize(dir, cap = 300000) {
  let total = 0, files = 0
  try {
    const stack = [dir]
    while (stack.length && files < cap) {
      const cur = stack.pop()
      for (const e of readdirSync(cur, { withFileTypes: true })) {
        const f = join(cur, e.name)
        if (e.isDirectory()) stack.push(f)
        else { try { total += statSync(f).size; files++ } catch { /* skip */ } }
      }
    }
  } catch { /* skip */ }
  return { total, files }
}

for (const name of PROJECTS) {
  const dir = join(ROOT, name)
  if (!existsSync(dir)) { rec(name, '存在性', 'FAIL', '目录不存在'); continue }

  const pkgFile = join(dir, 'package.json')
  if (!existsSync(pkgFile)) { rec(name, 'package', 'WARN', '无 package.json'); continue }

  let pkg = null
  try { pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) } catch (e) {
    rec(name, 'package', 'FAIL', 'JSON 解析失败: ' + String(e.message).slice(0, 50)); continue
  }
  rec(name, 'package', 'OK', `${pkg.name ?? '(无名)'} ${pkg.version ?? ''}`.trim())

  // 入口
  const main = pkg.main
  if (main) {
    const mainPath = join(dir, main)
    rec(name, '入口', existsSync(mainPath) ? 'OK' : 'FAIL', main)
  }

  // 依赖
  const hasDeps = Object.keys(pkg.dependencies ?? {}).length
  const hasNM = existsSync(join(dir, 'node_modules'))
  if (hasDeps > 0) {
    rec(name, '依赖', hasNM ? 'OK' : 'WARN', `${hasDeps} 个运行时依赖，node_modules ${hasNM ? '已装' : '缺失'}`)
  }

  // 语法检查 JS 入口（只查非 Electron 主进程，避免 require 报错）
  const entry = pkg.type === 'module'
    ? [pkg.main, 'index.js', 'server.mjs'].filter(Boolean).map((m) => join(dir, m)).find(existsSync)
    : null
  if (entry && entry.endsWith('.mjs')) {
    const r = spawnSync(process.execPath, ['--check', entry], { encoding: 'utf8' })
    rec(name, '语法', r.status === 0 ? 'OK' : 'FAIL', r.status === 0 ? entry.split(/[\\/]/).pop() : (r.stderr ?? '').split('\n')[0].slice(0, 60))
  }

  // 体积
  const { total, files } = dirSize(dir)
  const mb = Math.round(total / 1048576)
  rec(name, '体积', mb > 500 ? 'WARN' : 'OK', `${mb} MB / ${files}+ 文件`)
}

console.log('\n===== 汇总 =====')
const fail = rows.filter((r) => r.status === 'FAIL').length
const warn = rows.filter((r) => r.status === 'WARN').length
console.log(`FAIL ${fail}  WARN ${warn}  OK ${rows.length - fail - warn}`)
