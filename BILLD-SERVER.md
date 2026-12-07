# QuChen-desk 正式版（BilldDesk 内核）

这一版客户端**不再基于 RustDesk**，而是基于 **BilldDesk**（Vue3 + WebRTC + Electron）源码，
可以完整改品牌 —— 因为它的界面是源码，不是编译产物。

## 为什么换成 BilldDesk

| | RustDesk | BilldDesk |
| --- | --- | --- |
| 客户端界面 | Flutter 编译产物，改不动 | **Vue3 源码，可以完全改** |
| 传输协议 | 原始 TCP（穿不过「自动 HTTPS」隧道） | **HTTP + WebSocket（能穿隧道）** |
| 自带管理后台 | 无 | 有（用户/设备/角色/审计） |
| 网页远控 | 需自建 | 服务端内置 |

结论：BilldDesk 才是这条 HTTPS 单隧道下能跑通的方案。

## 已完成

### 服务端（本机，全部常驻）

| 组件 | 端口 | 状态 |
| --- | --- | --- |
| MariaDB（MySQL 兼容） | 3306 | 运行中，38 张表已建 |
| Redis | 6379 | 运行中 |
| BilldDesk 服务端（Koa2 + Socket.IO） | 4300 | 运行中，API 返回 200 |

启动脚本：`BillDesk-服务端\start-billd.ps1`（静默拉起三个组件）

实测：

```
GET http://127.0.0.1:4300/                                → 200 欢迎访问billd-desk-server
GET http://127.0.0.1:4300/desk_user/find_receiver_by_uuid → 200 {"code":200,...}
GET http://127.0.0.1:9991/socket.io/?EIO=4                → 200 {"sid":"...","upgrades":["websocket"]}
```

### 客户端（完整品牌化）

| 项 | 值 |
| --- | --- |
| ProductName | **QuChen-desk** |
| FileDescription | **QuChen-desk** |
| 窗口标题 | **QuChen-desk**（实测启动确认） |
| 包名 | QuChen-desk |
| appId | com.quchen.desk |

界面文字替换：`src/**/*.vue` 中 10 处 `BilldDesk` → `QuChen-desk`（只替换独立单词，
`BilldWebrtc`、`WsBilldDeskBehavior` 等**内部标识符保持原样**，否则编译失败）。

服务器地址已写死指向我们的隧道：

```ts
// src/constant.ts
export const WEBSOCKET_URL = ... : `wss://frp-any.com:19549`;
export const AXIOS_BASEURL = ... : `https://frp-any.com:19549`;
```

### 分发产物

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `electron-release/0.0.1/QuChen-desk-win-win32-0.0.1-x64-installer.exe` | 115 MB | NSIS 安装包 |
| `update/packages/QuChen-desk-billd-0.1.0.zip` | 162.8 MB | 免安装绿色版 |

安装包已发布到更新服务：`/update/check` 返回 `0.2.0`，下载 HEAD 200（115 MB）。

## 网关新增路由

`mux.mjs` 增加了 BilldDesk 分流：

- 30 个 REST 前缀（`/desk_user`、`/user`、`/live`…）→ **4300**
- `/socket.io/`（含 WebSocket upgrade）→ **4300**

实测经网关：REST 200、Socket.IO 200（含 `sid`）。

## 待验证

1. **WebRTC 实际远控**：需要两台设备同时在线。本机已装客户端并指向自己的服务器，
   但公网隧道在测试时反复掉线（SakuraFrp 日志大量「网络波动导致数据连接断开」），
   公网 WSS 时通时断，尚未完成公网双机实测。
2. **COTURN**：客户端仍指向官方 `turn:hk.hsslive.cn`。自建 TURN 需要公网 UDP，
   当前单条 HTTPS 隧道无法承载。局域网与 P2P 打洞不受影响。

## 下次开机

服务端需要手动起一次（或用 `start-billd.ps1`），尚未注册进自愈巡检。
待办：把 3306/6379/4300 加入 `watchdog.ps1`。

## 白屏问题的根因（已修复）

打包后客户端打开是白屏，bodyLen 只有 20，Vue 完全没挂载，但网络正常。

两个原因叠加：

1. **vite base 是绝对路径**
   `base: outputStaticUrl()` 生成 `/dist/assets/index-xxx.js`，Electron 用 `file://` 加载时，
   这个绝对路径被解析成 `D:\dist\assets\index-xxx.js` → 脚本 404 → 应用不执行。
   修复：`vite.config.ts` 改为 `base: './'`。

2. **file:// 下 ES module 被拦**
   Vite 产物是 `<script type="module">`，在 file:// 协议下受 CORS 限制。
   修复：`electron-main/index.ts` 两处 `webPreferences` 加 `webSecurity: false`。

验证方式（DevTools 协议）：

```bash
# 启动时加 --remote-debugging-port=9333
node tests/check-app.mjs     # appLen 从 0 变成 31558，hash=#/remote
node tests/check-state.mjs   # localStorage 出现 deskUserUuid
```

修复后实测：

```
设备代码: jWHfkFXw
临时密码: jMslAusN
到 4300 的连接: 已建立
数据库: desk_user 表新增 id=4 uuid=jWHfkFXw
```

## CORS 修复

服务端 CORS 白名单只有 hsslive.cn 域名，Electron 的 origin 是 `null`，请求被拦。
`app.middleware.ts` 补了放行分支，`constant.ts` 加了 `NODE_APP_CORS_ALLOW_ORIGIN=*` 开关。
