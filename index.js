/**
 * dsh-timezone-set — Host half.
 *
 * 让 DSH 感知到的时区由用户自己指定，而不是本机/浏览器时区。
 *
 * 做法：不替换、不禁用内置的 `@deepseek-ai/dsh-time-context`，而是在更外层把
 * 它新注入的时钟行改写掉。按 agent 安装监听器，不列举或修改预设。
 * 没有内置读数时原样放行；不创建历史，不用当前时刻替换已采样的时刻。
 *
 * @module dsh-timezone-set
 */

import { createRequire } from 'node:module'
import { dirname, isAbsolute } from 'node:path'
import { existsSync, realpathSync } from 'node:fs'

// 与其他插件共用 ESM 加载过程，避免并发冷启动时同步 require 尚未完成的依赖。
async function loadSchema() {
  try {
    return (await import('@deepseek-ai/schemastery')).default
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || !error.message.includes("'@deepseek-ai/schemastery'")) throw error
  }
  // 空白 profile 或独立自检没有本地 peer 时，只向已知宿主入口查找。
  const paths = []
  const installDir = process.env.DSH_INSTALL_DIR
  if (installDir && isAbsolute(installDir)) paths.push(installDir)
  const entry = process.argv[1]
  if (entry && isAbsolute(entry) && existsSync(entry)) {
    const launcher = realpathSync(entry)
    if (/[/\\]@deepseek-ai[/\\]dsh(?:-desktop-host)?[/\\]lib[/\\][^/\\]+\.js$/.test(launcher)) paths.push(dirname(launcher))
  }
  const require = createRequire(import.meta.url)
  return require(require.resolve('@deepseek-ai/schemastery', { paths }))
}
const z = await loadSchema()

/** Cordis 内部名称与旧配置行保持稳定。远程接口用完整的 npm 包名。 */
export const name = 'dsh-timezone-set'
const PACKAGE = '@lostgost/dsh-timezone-set'

/** 配置：settings 服务会把 volatile 字段投影成可热改的设置项。 */
export const Config = z.object({
  /** 目标 IANA 时区；`auto` 表示不干预（跟随浏览器上报的时区）。 */
  timeZone: z.string().default('auto').volatile(),
})

/** 表示“不干预”的取值。 */
const AUTO = 'auto'

/** 本插件自己的远程命名空间，供浏览器半读写时区，不依赖 settings 的远程投影。 */
const NAMESPACE = 'timezoneSet'

/**
 * 生成一个 typert 结果/参数编解码器。
 * @param name - 类型符号后缀。
 * @param parse - 校验并规范化取值。
 */
function codec(name, parse) {
  return { mode: 'strict', typeSymbol: `${PACKAGE}#${name}`, create: () => ({ parse }) }
}

const jsonResult = codec('Result', value => value)

// Intl 也能解析固定偏移和部分缩写；宿主只接受 UTC 或 IANA 区域名。
const zoneShape = /^(?:UTC|[A-Za-z][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9_+.-]+)+)$/
function parseZone(value) {
  if (value === AUTO) return AUTO
  const zone = resolveZone(value)
  if (!zone) throw new Error('Expected auto, UTC or an IANA Area/Location time zone')
  return zone
}
const zoneCodec = codec('Zone', parseZone)

/**
 * 组装一条远程方法描述符。
 * @param name - 方法名。
 * @param parameter - 可选的单个参数描述。
 */
function remoteMethod(name, parameter) {
  return {
    id: `${PACKAGE}#${NAMESPACE}/${name}`,
    service: NAMESPACE,
    namespace: NAMESPACE,
    method: name,
    invocation: { kind: 'direct' },
    result: jsonResult,
    parameters: parameter === undefined
      ? []
      : [{ name: parameter.wire, wire: parameter.wire, source: 'json', codec: parameter.codec }],
  }
}

/** 本插件的远程方法契约；浏览器半内联同一份定义。 */
export const DESCRIPTORS = Object.freeze([
  remoteMethod('get'),
  remoteMethod('set', { wire: 'zone', codec: zoneCodec }),
])

/** 与 {@link DESCRIPTORS} 配套的远程挂载包。 */
export const REMOTE = Object.freeze({ package: PACKAGE, descriptors: DESCRIPTORS })

/** 内置 time-context 注入消息的来源标记。 */
const SOURCE_KIND = 'time-context'
const reminder = text => `<system-reminder>\n${text}\n</system-reminder>`

/** 匹配形如 `: 2026-12-05T14:38:09+08:00[Asia/Shanghai]` 的时间戳。 */
const STAMP = /^(Time sampled while preparing turn \d+, step \d+: )(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z))\[([^\]]+)\]$/
const browserLine = zone => `Browser time zone for this request: ${zone}. Interpret otherwise-unqualified dates and times in this zone.`
const UNRESOLVED = /^Browser time zone for this request: (?:unavailable|mixed \["[\w+/-]+"(?:,"[\w+/-]+")+\])\. Ask the user to clarify otherwise-unqualified dates and times\.$/
const ELAPSED = /^Elapsed since the preceding (?:model-visible message|step context): (?:unavailable|(?:\d+d )?(?:\d+h )?(?:\d+m )?\d+s)\.$/

/**
 * 构造与内置插件完全一致的格式化器。
 * @param timeZone - 目标 IANA 时区。
 * @returns 固定数值字段、长格式偏移的格式化器。
 */
function createFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  })
}

/**
 * 把 epoch 毫秒格式化为带数字偏移和 IANA 时区的 ISO 形状时间戳。
 * @param now - epoch 毫秒。
 * @param formatter - 目标时区的格式化器。
 * @param timeZone - 写入方括号的规范时区名。
 * @returns 时间戳文本。
 */
function formatStamp(now, formatter, timeZone) {
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map(part => [part.type, part.value]),
  )
  const offset = parts.timeZoneName.replace(/^GMT$/, 'GMT+00:00').slice(3)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}[${timeZone}]`
}

/**
 * 解析用户选择的时区，拒绝空值、非 IANA 名和不被运行时支持的名称。
 * @param value - 配置中的原始取值。
 * @returns 规范化的 IANA 时区名，或 `undefined` 表示不干预。
 */
function resolveZone(value) {
  if (typeof value !== 'string') return undefined
  const candidate = value.trim()
  if (!zoneShape.test(candidate)) return undefined
  try {
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: candidate }).resolvedOptions().timeZone
    return zoneShape.test(canonical) ? canonical : undefined
  } catch {
    return undefined
  }
}

/**
 * 用目标时区重写一条时钟行：时间戳按目标时区重新格式化，浏览器时区行改为
 * 明确的单一时区指令，经过时长行原样保留。
 * @param text - 原始时钟行文本。
 * @param timeZone - 目标时区。
 * @param formatter - 目标时区的格式化器。
 * @returns 重写后的文本，形状不符合预期时返回 `undefined`。
 */
function rewriteText(text, timeZone, formatter) {
  const lines = text.split('\n')
  if (lines.length !== 3 || !ELAPSED.test(lines[2])) return undefined
  const matched = STAMP.exec(lines[0])
  if (matched === null || (lines[1] !== browserLine(matched[3]) && !UNRESOLVED.test(lines[1]))) return undefined
  const parsed = Date.parse(matched[2])
  if (Number.isNaN(parsed)) return undefined
  lines[0] = matched[1] + formatStamp(parsed, formatter, timeZone)
  lines[1] = browserLine(timeZone)
  return lines.join('\n')
}

/** 只成对替换同名快照与对应正文块；附加说明和未知形状原样透传。 */
function rewriteClock(message, timeZone, formatter, { turn, step }) {
  const { content, source } = message
  if (message.role !== 'user' || source.form !== 'snapshot' || !Array.isArray(source.sections) || !Array.isArray(content)) return message
  for (const [i, section] of source.sections.entries()) {
    if (section?.name !== SOURCE_KIND || typeof section.text !== 'string') continue
    // 新读数必须属于本步骤，且只有正文带一层框。恢复的无框历史一律不改。
    if (!section.text.startsWith(`Time sampled while preparing turn ${turn}, step ${step}: `)) continue
    const framed = reminder(section.text)
    const j = content.findIndex(block => block?.type === 'text' && block.text === framed)
    if (j < 0) continue
    const text = rewriteText(section.text, timeZone, formatter)
    if (text === undefined) continue
    return {
      ...message,
      content: content.map((block, index) => index === j ? { ...block, text: reminder(text) } : block),
      source: { ...source, sections: source.sections.map((part, index) => index === i ? { ...part, text } : part) },
    }
  }
  return message
}

/**
 * 注册改写监听器。
 * @param ctx - 插件上下文；监听器随它释放。
 * @param config - 含 volatile `timeZone` 的配置。
 */
export function apply(ctx, config) {
  let reported = false
  let reportedMismatch = false

  /** 按 agent 实例记录释放函数，避免同 id 的两次生命周期互相干扰。 */
  const disposers = new Map()

  /**
   * 改写一个步骤里的时钟行。
   *
   * 注册在 `agent.ctx` 上：agent 必然晚于 preset（含内置 time-context）激活，
   * 因此本监听器的 `prepend` 一定排在内置插件之前，也就是瀑布链**外层**，
   * `next()` 返回时能看到内置插件追加的消息。这比在插件里注册更稳，不依赖加载顺序。
   * @param payload - pre-step 载荷。
   * @param next - 下游。
   * @returns 改写后的决策。
   */
  const rewriteStep = async (payload, next) => {
    const decision = await next()
    if (decision.kind !== 'enter') return decision

    let timeZone
    try {
      timeZone = resolveZone(config.timeZone.get())
    } catch (error) {
      ctx.logger.warn('dsh-timezone-set: 读取 timeZone 失败：%s', String(error))
      return decision
    }
    if (timeZone === undefined) return decision

    const messages = Array.isArray(decision.messages) ? decision.messages : []
    let formatter
    try {
      formatter = createFormatter(timeZone)
    } catch (error) {
      ctx.logger.warn('dsh-timezone-set: 时区 %s 无法格式化：%s', timeZone, String(error))
      return decision
    }

    const proposed = new Set(payload.messages?.map(message => message.id))
    let rewritten = false
    const rewrittenMessages = messages.map((message) => {
      if (message?.source?.kind !== SOURCE_KIND || proposed.has(message.id)) return message
      const result = rewriteClock(message, timeZone, formatter, payload)
      if (result !== message) rewritten = true
      else if (!reportedMismatch) {
        reportedMismatch = true
        ctx.logger.warn('dsh-timezone-set: 新时钟与本步骤或预期格式不符，已原样保留；请检查 time-context 兼容性。')
      }
      return result
    })

    if (!rewritten) {
      // 该步骤没有可改写的时钟行：内置插件因刷新间隔跳过，或本插件不在外层。
      // 只报告一次，避免刷屏；不改动会话，因此不会产生重复指令。
      if (!reported && !reportedMismatch) {
        reported = true
        ctx.logger.info(
          'dsh-timezone-set: 本步骤没有找到内置 time-context 时钟行（timeZone=%s，消息数=%d）；'
          + '若长期如此，请检查本插件是否位于 pre-step 监听器链的外层。',
          timeZone,
          messages.length,
        )
      }
      return decision
    }
    return { ...decision, messages: rewrittenMessages }
  }

  // 注册自己的远程命名空间，浏览器半据此读写时区。
  ctx.inject(['typert', 'configEditor'], (inner) => {
    const service = {
      /** 读取当前生效的时区取值。 */
      get() {
        const saved = config.timeZone.get() ?? AUTO
        if (saved === AUTO) return { timeZone: AUTO }
        const timeZone = resolveZone(saved)
        // 不静默改写旧配置；其他插件和时钟都按不干预处理。
        return timeZone ? { timeZone } : { timeZone: AUTO, invalidTimeZone: true }
      },
      /**
       * 写入时区取值到 profile 配置。volatile 字段原地生效，不重载插件。
       * @param value - RPC 和直接服务调用均须校验。
       */
      async set(value) {
        const zone = parseZone(value)
        const entry = ctx.fiber?.entry
        const editor = inner.get('configEditor')
        if (entry === undefined || editor === undefined) {
          throw new Error('dsh-timezone-set: configuration cannot be saved in this profile')
        }
        await editor.edit(entry, current => ({ ...current, timeZone: zone }))
        return { timeZone: zone }
      },
    }
    service.typertRemote = Object.freeze({ service, serviceKey: NAMESPACE, namespace: NAMESPACE })
    inner.provide(NAMESPACE, service)
    inner.typert.register({
      package: PACKAGE,
      face: 'host',
      schemas: [],
      model: { services: [], events: [], objects: [] },
      invocations: DESCRIPTORS,
    })
  })

  function attach(agent) {
    if (disposers.has(agent)) return
    disposers.set(agent, agent.ctx.on('agent/pre-step', rewriteStep, { prepend: true }))
  }
  ctx.on('agent/created', ({ agent }) => attach(agent))
  ctx.on('agent/disposed', ({ agent }) => {
    disposers.get(agent)?.()
    disposers.delete(agent)
  })

  // 插件先卸载时，主动释放仍由 agent.ctx 持有的监听器。
  ctx.effect(() => () => {
    for (const dispose of disposers.values()) dispose()
    disposers.clear()
  }, 'dsh-timezone-set: per-agent pre-step listeners')
  for (const agent of ctx.get('agents')?.list() ?? []) attach(agent)
}
