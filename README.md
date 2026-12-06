# QuChen-desk

自建远程桌面：**单隧道复用网关 + 邮箱账号 + 管理后台 + 强制更新**。

底层用 RustDesk 内核（性能与画质最优），管理面用 rustdesk-api，账号用出邮件验证码的 QuChen-Account，
三者通过一个自制网关塞进**一条 TCP 隧道**里。

## 架构

```
SakuraFrp 单条 TCP 隧道
        │  frp-any.com:19549
        ▼
   127.0.0.1:9991  ← mux.mjs（首字节判别）
        ├── HTTP  /api/auth, /api/health, /api/me  → QuChen-Account  :8788
        ├── HTTP  /api/*, /_admin                  → rustdesk-api    :21114
        ├── HTTP  /update/*                        → 内置更新服务
        ├── HTTP  其它                             → QuChen-Web      :9990
        └── TCP   二进制（protobuf）                → hbbs（ID 服务器） :21116
```

判别只需**第一个字节**：HTTP 请求行以大写字母开头（0x41–0x5A），RustDesk 的 protobuf 首字节是字段标签（0x08/0x0A/0x12），互不重叠。

## 服务端口

| 端口 | 服务 | 说明 |
| --- | --- | --- |
| 9991 | **统一入口** | 唯一对外端口，隧道指这里 |
| 9990 | QuChen-Web | 站点 |
| 8788 | QuChen-Account | 邮箱注册/登录/验证码（真实 SMTP） |
| 21114 | rustdesk-api | 管理后台 `/_admin` |
| 21116 | hbbs | RustDesk ID 服务器 |
| 21117 | hbbr | 中继（局域网用；外网走 P2P） |

## 启动

```powershell
.\start-all.ps1     # 静默拉起全部服务，不弹黑窗
.\stop-all.ps1      # 全部停止
```

## 客户端分发

`dist\` 打包成 `QuChen-desk-0.1.0.zip`，用户解压后运行 `install.ps1`：

- 写入服务器配置（rendezvous / key / api-server）
- 建桌面与开始菜单快捷方式
- 设置开机自启
- 设置静默更新自检

## 强制更新

- 服务端：`/update/check` 返回 `{ version, force, minVersion, file, notes }`
- 客户端：`update-check.ps1` 开机静默检查；`force=true` 或当前版本低于 `minVersion` 时**拦截使用**，只弹「立即更新」
- 换包：把新 zip 放到 `update/packages/`，改 `update/version.json` 即可

发布新版：

```json
{
  "version": "0.2.0",
  "force": true,
  "minVersion": "0.2.0",
  "file": "QuChen-desk-0.2.0.zip",
  "notes": "本次说明"
}
```

## 邮箱注册

`/api/auth/send-code` → SMTP 发验证码 → `/api/auth/register`（可设自定义密码）。
QQ 邮箱 SMTP 已配好（`smtp.qq.com:465`，SSL）。实测发送成功。

注册审核策略在 `api\release\conf\config.yaml`：

```yaml
app:
  register: true
  register-status: 2   # 2 = 注册后禁用，管理员在后台点启用
```

## 管理后台

`http://frp-any.com:19549/_admin/`
账号 `admin`，初始密码 `C5V6e7Jw`（首次启动生成，请立即修改）。


## 交付状态（2026-12-02 22:40 实测）

| 项目 | 结果 |
| --- | --- |
| 单隧道复用网关 | 通过（HTTP 24 次 / 二进制 2 次，零误判） |
| 站点首页 | 200，110KB |
| 账号服务（真实 SMTP） | 通过，验证码实发成功 |
| 邮箱注册→待审→批准→登录 | 全链路通过 |
| 管理后台 | 200，标题已换 QuChen 控制台 |
| 更新服务 | 通过，v0.1.1 已发布 |
| 二进制通道→hbbs | 通过 |
| 设备库 | 1 台已注册 |
| 开机弹窗 | 已改为静默（wscript + run-hidden.vbs） |
| 管理密码 | owner 已重置为指定密码 |

### 默认账号

- 管理后台 / _admin/：admin / C5V6e7Jw（rustdesk-api 首次生成，建议改）
- 账号服务 owner：quchenace@qq.com / Quchennb1（可审批用户、重置密码、踢下线）

### 管理能力

- 审批：POST /api/admin/users/:id/approve|reject|ban|unban
- 重置密码：POST /api/admin/users/:id/reset-password
- 踢下线：POST /api/admin/users/:id/kick
- 用户列表：GET /api/admin/users?status=&q=

## 无人值守访问（管理员随时接入）

RustDesk 官方能力，与 TeamViewer / AnyDesk 的「无人值守」同形态：被控端安装时设定永久密码，
之后管理员可随时接入，无需对方点击接受。

设定方式（二选一）：

1. 安装包 `install.ps1` 里的 `$UNATTENDED` 常量填上密码，分发前改一次即可
2. 已装机器运行：`node set-unattended.mjs <密码>`，重启客户端生效

关闭：把密码改回空字符串。当前测试机已设 11 位密码并验证持久化。

## 网页远控（浏览器直接控制，无需装客户端）

```
https://frp-any.com:19549/webclient/
```

这是 rustdesk-api 自带的 Flutter Web 客户端（14.6 MB，主程序 2.9 MB）。
首次开会加载几秒，之后有缓存。信令走 `wss://frp-any.com:19549/ws`，由网关转发到 hbbs:21118。

实测：

- `/webclient/` 公网 HTTPS 200
- `main.dart.js`（2.86 MB）经隧道 10.8 秒加载完成
- **`wss://frp-any.com:19549/ws` 握手 101，0.1 秒** ← 信令通道确认可用

使用步骤：打开页面 → 填 ID 服务器 `frp-any.com:19549` → Key `DiTt+kxjc16UM7q+zTmnSfBCnsQLLCX5bX4Lo++36vM=` → 输入被控设备 ID → 连接。

## 隧道说明

隧道启用的是「自动 HTTPS」：HTTP 访问会被节点以 501 拦下并提示跳转，**必须用 HTTPS**。
原始 TCP 二进制（RustDesk 原生客户端信令）不走这个端口，所以：

- **网页远控**：走 HTTPS + WebSocket ✅ 完全可用
- **原生客户端**：需要纯 TCP 隧道（把「自动 HTTPS」关掉）或第二条端口 ✅ 目前仅局域网可用

## 已知限制

单条 TCP 隧道只能暴露一个端口，因此**中继（21117）无法对外**：

- 局域网内正常（中继可用）
- 外网依赖 P2P 打洞（RustDesk 绝大多数家用网络可打通）
- 若遇到双方都是对称 NAT，需要再开一条隧道映射 21117

## 文件

```
mux.mjs              统一入口网关
start-all.ps1        静默启动全部服务
stop-all.ps1         停止全部
dist\                客户端分发包内容
update\              更新服务（version.json + packages\）
server\x86_64\       hbbs / hbbr
api\release\         rustdesk-api + SQLite
logs\                运行日志
```

## License

MIT
