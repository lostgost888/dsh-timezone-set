# 对话时区：实现与验收

[使用说明](../README.md) · [English](DETAIL.en.md)

## 设置如何生效

`Config.timeZone` 是默认值为 `auto` 的可热改字段。标题栏和设置页通过 `useSyncExternalStore` 订阅同一个已确认值，由宿主通过 `configEditor.edit()` 保存到当前 profile。插件不会改写操作系统、浏览器的 `Intl` 或消息携带的真实 `clientTimeZone`。

安装、客户端模块和远程接口使用 `@lostgost/dsh-timezone-set`。设置更新事件 `settings/document-updated` 依据配置行 ID `dsh-timezone-set` 触发回读。宿主优先从本地解析 `@deepseek-ai/schemastery`，也能从 DSH 的安装目录读取它。

## 宿主与客户端

| 接口 | 成功 | 失败 |
|---|---|---|
| `timezoneSet/get` | 从 `result.value.timeZone` 读取当前值，包括 `auto` | 显示错误并允许重试，不把未知误报为「跟随本机」 |
| `timezoneSet/set(zone)` | 校验、保存并采用宿主确认的规范时区名 | 保留上次确认值，显示错误并重新读取，不报告已保存 |

网关先校验 `typertRemote` 的接收对象、服务名和命名空间。宿主方法返回 `{ timeZone }`，客户端检查 `{ ok: true, value }` 或 `{ ok: false, error }`。请求完成不代表保存成功。

客户端在启动、重新连接及相关设置发生变化时读取确认值。只有暂时性连接故障才会有限重试。保存过程中不并发写入，迟到的读取结果不会覆盖新选择，卸载时清理计时器。标题栏小窗使用浏览器顶层弹窗，按 Esc 关闭后焦点回到时钟按钮。

## 模型时钟

插件在 `agent/pre-step` 中先调用 `next()`，只处理本步新注入、来自 `time-context` 且与对应快照匹配的时钟文本。正文必须与快照完全一致，或仅比快照多一对标准 `system-reminder` 外框。插件从快照读取原时间戳的数字偏移，再用目标时区表示同一时刻，同步调整时区解释行，保留外框、经过时长和其他字段。格式未知、没有新读数、设置为 `auto` 或步骤被拒时均不干预。插件会挂接已有会话的代理，并在代理销毁或插件卸载时解绑。

## 手动验收

1. 选择「日本 · Asia/Tokyo」，确认另一个入口显示「日本」，悬停查看完整 IANA 名。完整退出并重启 DSH，检查两个入口能否自动读回。
2. 在弹窗选择 UTC，再从设置页切回东京。检查显示值只在保存确认后同步，读取失败时能手动重试。
3. 检查下一条新时钟读数是否含 `+09:00[Asia/Tokyo]`。切回「跟随本机」后使用 DSH 原有读数；历史消息和已有计划任务均不变。
