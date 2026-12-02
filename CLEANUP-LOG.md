# 本地清理记录

按「只删可重建产物，不碰源码」的原则执行。所有删除项均可在需要时重新生成。

## 第 1 轮（2026-12-02 22:40）

| 路径 | 大小 | 说明 |
| --- | --- | --- |
| `QuChen-desk/node_modules` | 931 MB | 可 `pnpm install` 重建 |
| `QuChen-desk/electron-release` | 629 MB | electron-builder 产物 |
| `QuChen-desk/_portable` | 163 MB | 免安装 zip |
| `RustDesk-自建/_downloads/*.zip` | 55 MB | 已在本地解压，包冗余 |

小计 **1,778 MB**

## 第 2 轮（2026-12-02 22:45）

| 路径 | 大小 | 说明 |
| --- | --- | --- |
| `_src/QUCHEN-Radio/dist` | 624 MB | 与主项目重复的构建产物 |
| `QuChen-Debug/release` | 670 MB | 打包产物 |
| `_src/QuChen-Debug/release` | 431 MB | 打包产物 |
| `_src/QuChen-Debug/node_modules` | 305 MB | 可重装 |
| `_review/asar-out` | 85 MB | 分析中间产物 |

小计 **2,115 MB**

## 第 3 轮（2026-12-02 22:47）

| 路径 | 大小 | 说明 |
| --- | --- | --- |
| `QuChen-Radio/dist` | 624 MB | 旧版安装包；GitHub 已有更新 v3.1.3 |
| `QuChen-Debug/staging` | 604 MB | Electron 打包暂存目录 |

小计 **1,228 MB**

## 合计约 5,121 MB（5 GB）

## 明确保留

- 所有项目**源码**（QuChen-Radio / QuChen-VPN / QuChen-Debug / _src 全部保留）
- `QuChen-Radio/node_modules`（702 MB）—— 保留以便直接运行
- `QuChen-Debug/backup`（226 MB）—— 含一份可用的旧版 exe 备份
- QuChen-desk 源码（7 MB）—— BilldDesk 派生的 Electron 客户端源码，未启用但保留

## 开机启动项（已改为静默，不再弹 cmd 窗口）

| 任务 | 启动方式 |
| --- | --- |
| QuChenAccount-8788 | `wscript.exe run-hidden.vbs`（无窗口） |
| QuChenWeb-9991 | `wscript.exe run-hidden.vbs`（无窗口） |
| QuChenGateway-9991 | node 直跑（无窗口，新增） |
| QuChenWeb-Publish | powershell `-WindowStyle Hidden` |
| dshBridgeRestart | 已补 `-WindowStyle Hidden` |
