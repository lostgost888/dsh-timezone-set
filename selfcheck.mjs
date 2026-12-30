/**
 * 离线自检：用假的 ctx / agent / message 验证 Host 半的改写逻辑。
 * 不进 profile，不依赖 DSH 运行时（只借用它的 schemastery 解析）。
 *
 * 用法：
 *   DSH_PACKAGE_ROOT=<含 node_modules/@deepseek-ai/schemastery 的目录> \
 *     node --import ./selfcheck-loader.mjs ./selfcheck.mjs
 */
import assert from 'node:assert/strict'
import test from 'node:test'

const handlers = []
const logs = []
const liveAgents = []
const ctx = {
  get: key => key === 'agents' ? { list: () => liveAgents.slice() } : undefined,
  logger: { info: (...args) => logs.push(['info', args]), warn: (...args) => logs.push(['warn', args]) },
  on: (event, handler) => { handlers.push({ event, handler }) },
  // Host 半会注册自己的远程命名空间；自检只关心 pre-step 改写，这里给一个空实现。
  inject: () => undefined,
  // 保留插件级 effect 的清理函数，用于确认注册了清理。
  effect: (factory) => { cleanups.push(factory()) },
  fiber: { entry: undefined },
}
const cleanups = []

const { apply, Config } = await import('./index.js')

const wrap = text => `<system-reminder>\n${text}\n</system-reminder>`
/** 与内置 time-context 注入的消息同形。 */
function clockMessage(text) {
  return {
    id: 'm1',
    role: 'user',
    content: [{ type: 'text', text: wrap(text) }],
    source: { kind: 'time-context', form: 'snapshot', sections: [{ name: 'time-context', text }] },
  }
}

const ORIGINAL = 'Time sampled while preparing turn 3, step 1: 2026-12-05T15:03:25+08:00[Asia/Shanghai]\n'
  + 'Browser time zone for this request: Asia/Shanghai. Interpret otherwise-unqualified dates and times in this zone.\n'
  + 'Elapsed since the preceding model-visible message: 50s.'

/**
 * 模拟一次 agent 创建，并取出该 agent 上的 pre-step 监听器。
 * @returns 该 agent 注册的 pre-step 监听器与其注册选项。
 */
function attachAgent(id) {
  const created = handlers.filter(item => item.event === 'agent/created').at(-1)
  assert.ok(created, '插件应监听 agent/created')
  const registered = []
  const agent = {
    id,
    ctx: {
      on: (event, handler, options) => {
        registered.push({ event, handler, options })
        return () => undefined
      },
    },
  }
  created.handler({ agent })
  const preStep = registered.find(item => item.event === 'agent/pre-step')
  assert.ok(preStep, 'agent 上应注册 agent/pre-step')
  // 必须 prepend 才位于内置插件外层。
  assert.equal(preStep.options?.prepend, true, 'pre-step 必须以 prepend 注册')
  return preStep
}

/** 运行一次改写，返回决策。 */
async function run(timeZone, messages, proposed = []) {
  cleanups.length = 0
  handlers.length = 0
  apply(ctx, { timeZone: { get: () => timeZone } })
  const preStep = attachAgent('agent-1')
  return preStep.handler({ turn: 3, step: 1, messages: proposed }, async () => ({ kind: 'enter', messages, startsRequestSeries: true }))
}

// 1. 改到东京：时间戳平移为 +09:00，指令行改为该时区。
{
  const original = clockMessage(ORIGINAL)
  const decision = await run('Asia/Tokyo', [original])
  const text = decision.messages.at(-1).content[0].text
  assert.match(text, /2026-12-05T16:03:25\+09:00\[Asia\/Tokyo\]/)
  assert.match(text, /Browser time zone for this request: Asia\/Tokyo\./)
  assert.match(text, /Elapsed since the preceding model-visible message: 50s\./)
  assert.equal(wrap(decision.messages.at(-1).source.sections[0].text), text)
  assert.equal(original.content[0].text, wrap(ORIGINAL))
}

// 2. auto 表示不干预。
{
  const decision = await run('auto', [clockMessage(ORIGINAL)])
  assert.equal(decision.messages.at(-1).content[0].text, wrap(ORIGINAL))
}

// 3. 非法时区不抛错，原样放行。
{
  const decision = await run('Not/AZone', [clockMessage(ORIGINAL)])
  assert.equal(decision.messages.at(-1).content[0].text, wrap(ORIGINAL))
}

// 4. 没有时钟行时放行，且同一插件实例只提示一次。
{
  const plain = { id: 'm2', role: 'user', content: [{ type: 'text', text: '你好' }], source: { kind: 'user' } }
  cleanups.length = 0
  handlers.length = 0
  logs.length = 0
  apply(ctx, { timeZone: { get: () => 'Asia/Tokyo' } })
  const preStep = attachAgent('agent-2')
  const first = await preStep.handler({}, async () => ({ kind: 'enter', messages: [plain] }))
  const second = await preStep.handler({}, async () => ({ kind: 'enter', messages: [plain] }))
  assert.equal(first.messages[0].content[0].text, '你好')
  assert.equal(second.messages[0].content[0].text, '你好')
  assert.equal(logs.filter(([, args]) => String(args[0]).includes('没有找到')).length, 1)
}

// 5. reject 决策原样返回。
{
  cleanups.length = 0
  handlers.length = 0
  apply(ctx, { timeZone: { get: () => 'Asia/Tokyo' } })
  const preStep = attachAgent('agent-3')
  const decision = await preStep.handler({}, async () => ({ kind: 'reject' }))
  assert.deepEqual(decision, { kind: 'reject' })
}

// 6. 配置字段确实是 volatile（settings 服务据此投影成可改设置项）。
assert.equal(Config.dict.timeZone.meta.volatile, true)
assert.equal(Config.dict.timeZone.meta.default, 'auto')

// 一条已采样的时钟不能退化为“现在”，也不能覆盖不认识的行。
for (const [name, text] of [
  ['不可解析的采样时刻', ORIGINAL.replace('12-05T', '99-05T')],
  ['非时钟标题', ORIGINAL.replace('Time sampled while preparing turn', 'Audit record')],
  ['未知的第二行', ORIGINAL.replace(/^Browser .*$/m, 'Keep this annotation.')],
  ['第二行附加的文字', ORIGINAL.replace('times in this zone.', 'times in this zone. Keep this note.')],
  ['丢失经过时长', ORIGINAL.split('\n').slice(0, 2).join('\n')],
  ['未知的第三行', ORIGINAL.replace(/Elapsed .*/, 'Keep this annotation.')],
  ['多余行', ORIGINAL + '\nKeep this annotation.'],
  ['未知的混合时区格式', ORIGINAL.replace(/^Browser .*$/m, 'Browser time zone for this request: mixed [note]. Ask the user to clarify otherwise-unqualified dates and times.')],
]) {
  test(`${name}原样透传`, async () => {
    const original = clockMessage(text)
    const decision = await run('Asia/Tokyo', [original])
    assert.equal(decision.messages[0], original)
  })
}

test('只改时钟文本块和与之匹配的具名快照段', async () => {
  const original = clockMessage(ORIGINAL)
  const note = { type: 'text', text: 'Keep this note.' }
  const otherSection = { name: 'annotation', text: ORIGINAL }
  const otherSample = { name: 'time-context', text: 'Earlier sample.' }
  original.content.push(note)
  original.source.sections.push(otherSection, otherSample)
  const decision = await run('Asia/Tokyo', [original])
  const [message] = decision.messages
  assert.equal(decision.startsRequestSeries, true)
  assert.match(message.content[0].text, /Asia\/Tokyo/)
  assert.equal(wrap(message.source.sections[0].text), message.content[0].text)
  assert.equal(message.content[1], note)
  assert.equal(message.source.sections[1], otherSection)
  assert.equal(message.source.sections[2], otherSample)
})

test('带提醒外框的时钟只换算快照正文，保留外框、原消息和历史时钟', async () => {
  const prior = clockMessage(ORIGINAL)
  prior.content[0].text = ORIGINAL // 恢复的历史记录可能没有提醒框。
  const fresh = { ...clockMessage(ORIGINAL), id: 'm2' }
  const decision = await run('Asia/Tokyo', [prior, fresh], [prior])
  const [untouched, converted] = decision.messages
  assert.equal(untouched, prior)
  assert.equal(untouched.content[0].text, ORIGINAL)
  const body = converted.source.sections[0].text
  assert.match(body, /^Time sampled .*16:03:25\+09:00\[Asia\/Tokyo\]/)
  assert.match(body, /Browser time zone for this request: Asia\/Tokyo\./)
  assert.equal(body.split('\n')[2], ORIGINAL.split('\n')[2])
  assert.equal(converted.content[0].text, wrap(body))
  assert.equal(fresh.content[0].text, wrap(ORIGINAL))
  assert.equal(fresh.source.sections[0].text, ORIGINAL)
  assert.equal((await run('auto', [fresh])).messages[0], fresh)
})

test('外框或内部内容与时钟快照不严格匹配时，完整透传', async () => {
  for (const value of [
    ORIGINAL,
    wrap(wrap(ORIGINAL)),
    `<system-reminder>\n${ORIGINAL}\n`,
    `<system-reminder>\n${ORIGINAL}\n</system-reminder>\nother`,
    `<system-reminder>\n${ORIGINAL.replace('50s.', '51s.')}\n</system-reminder>`,
    `<unrelated>\n${ORIGINAL}\n</unrelated>`,
  ]) {
    const message = clockMessage(ORIGINAL)
    message.content[0].text = value
    assert.equal((await run('Asia/Tokyo', [message])).messages[0], message)
  }
})

test('用户文本、未知结构与非本步骤的记录都不改写，不补造时钟', async () => {
  const message = clockMessage(ORIGINAL)
  const given = [
    { ...message, source: { kind: 'user' } },
    { ...message, role: 'assistant' },
    { ...message, content: null },
    { ...message, source: { ...message.source, form: 'other' } },
    { ...message, source: { ...message.source, sections: [] } },
    clockMessage(ORIGINAL.replace('turn 3', 'turn 1')),
    clockMessage(ORIGINAL.replace('step 1', 'step 2')),
  ]
  const decision = await run('Asia/Tokyo', given)
  assert.equal(decision.messages, given)
})

for (const [sample, expected] of [
  ['2026-01-01T01:30:00Z', '2025-12-31T20:30:00-05:00'],
  ['2026-03-08T06:59:59Z', '2026-03-08T01:59:59-05:00'],
  ['2026-03-08T07:00:00Z', '2026-03-08T03:00:00-04:00'],
  ['2026-11-01T05:30:00Z', '2026-11-01T01:30:00-04:00'],
  ['2026-11-01T06:30:00Z', '2026-11-01T01:30:00-05:00'],
]) {
  test(`纽约跨日与夏令时：${sample} → ${expected}`, async () => {
    const input = ORIGINAL.replace('2026-12-05T15:03:25+08:00', sample).replaceAll('Asia/Shanghai', 'UTC')
    const { messages: [result] } = await run('America/New_York', [clockMessage(input)])
    assert.equal(result.content[0].text, wrap(input.replace(sample, expected).replaceAll('UTC', 'America/New_York')))
    assert.equal(Date.parse(expected), Date.parse(sample))
  })
}

test('其他文本在前时按快照找到真正的时钟块', async () => {
  const original = clockMessage(ORIGINAL)
  const note = { type: 'text', text: 'Keep this note.' }
  original.content.unshift(note)
  const { messages: [message] } = await run('Asia/Tokyo', [original])
  assert.equal(message.content[0], note)
  assert.match(message.content[1].text, /Asia\/Tokyo/)
})

test('只有来源标签、没有对应时钟快照，不改写正文', async () => {
  const original = clockMessage(ORIGINAL)
  original.source.sections[0].name = 'annotation'
  const { messages } = await run('Asia/Tokyo', [original])
  assert.equal(messages[0], original)
})

for (const zone of ['unavailable', 'mixed ["Asia/Shanghai","UTC"]']) {
  test(`保留内置 ${zone} 的时区覆盖行为`, async () => {
    const line = `Browser time zone for this request: ${zone}. Ask the user to clarify otherwise-unqualified dates and times.`
    const original = clockMessage(ORIGINAL.replace(/^Browser .*$/m, line))
    const { messages } = await run('Asia/Tokyo', [original])
    assert.match(messages[0].content[0].text, /Browser time zone for this request: Asia\/Tokyo\./)
  })
}

test('已在提案里的时钟不等于本步骤新注入的时钟', async () => {
  const prior = clockMessage(ORIGINAL)
  const fresh = { ...clockMessage(ORIGINAL), id: 'new' }
  const { messages } = await run('Asia/Tokyo', [prior, fresh], [prior])
  assert.equal(messages[0], prior)
  assert.match(messages[1].content[0].text, /Asia\/Tokyo/)
})

test('间隔跳过后遇到陌生时钟仍提示一次，后续步骤保留经过时长', async () => {
  cleanups.length = handlers.length = logs.length = 0
  apply(ctx, { timeZone: { get: () => 'UTC' } })
  const { handler } = attachAgent('clock-refresh')
  const step = messages => handler({ turn: 3, step: 2, messages: [] }, async () => ({ kind: 'enter', messages }))
  await step([])
  assert.equal(logs.some(([level]) => level === 'warn'), false)
  const unknown = clockMessage('Unknown format')
  for (let i = 0; i < 2; i++) assert.equal((await step([unknown])).messages[0], unknown)
  assert.equal(logs.filter(([level]) => level === 'warn').length, 1)
  const text = ORIGINAL.replace('step 1', 'step 2').replace('model-visible message: 50s', 'step context: 1d 4h 3m 2s')
  const [clock] = (await step([clockMessage(text)])).messages
  assert.equal(clock.content[0].text, wrap(text.replace('15:03:25+08:00', '07:03:25+00:00').replaceAll('Asia/Shanghai', 'UTC')))
})

function remoteFixture(read, editor) {
  let service, definition
  const entry = {}
  apply({ ...ctx, fiber: { entry }, inject: (_keys, install) => install({
    provide: (key, value) => { assert.equal(key, 'timezoneSet'); service = value },
    get: key => key === 'configEditor' ? editor : undefined,
    typert: { register: value => { definition = value } },
  }) }, { timeZone: { get: read } })
  return { service, definition, entry }
}

test('timezoneSet 挂载当前 Gateway 要求的同一接收者绑定', () => {
  const { service, definition } = remoteFixture(() => 'UTC')
  const binding = service.typertRemote
  assert.ok(binding, 'gateway/binding-invalid: no visible typertRemote binding')
  assert.equal(binding.service, service)
  for (const d of definition.invocations) {
    assert.equal(binding.serviceKey, d.service)
    assert.equal(binding.namespace, d.namespace)
  }
})

test('timezoneSet/get 不把读取异常冒充 auto', () => {
  const { service } = remoteFixture(() => { throw new Error('config unavailable') })
  assert.throws(() => service.get(), /config unavailable/)
})

test('拒绝固定偏移和缩写；旧值只提示，不改时钟、不回写配置', async () => {
  let raw = '+09:00', writes = 0
  const { service, definition } = remoteFixture(() => raw, { edit: async () => { writes++ } })
  const parse = definition.invocations.find(d => d.method === 'set').parameters[0].codec.create().parse
  const original = clockMessage(ORIGINAL)
  for (raw of ['+09:00', '+09', '-0330', 'EST', 'CST', 'GMT', 'Not/AZone', '']) {
    assert.throws(() => parse(raw))
    await assert.rejects(service.set(raw))
    assert.deepEqual(service.get(), { timeZone: 'auto', invalidTimeZone: true })
    assert.equal((await run(raw, [original])).messages[0], original)
  }
  assert.equal(writes, 0)
})

test('命名时区、UTC、auto 在读取、直接写入与 RPC 中保持同一契约', async () => {
  let raw, stored
  const { service, definition } = remoteFixture(() => raw, { edit: async (_, change) => { stored = change({ other: 1 }) } })
  const parse = definition.invocations.find(d => d.method === 'set').parameters[0].codec.create().parse
  for (raw of ['auto', 'UTC', 'US/Eastern', 'Etc/GMT-9', 'Asia/Tokyo', ' America/Argentina/Buenos_Aires ']) {
    const expected = raw === 'auto' ? raw : new Intl.DateTimeFormat('en-US', { timeZone: raw.trim() }).resolvedOptions().timeZone
    assert.equal(parse(raw), expected)
    assert.deepEqual(service.get(), { timeZone: expected })
    assert.deepEqual(await service.set(raw), { timeZone: expected })
    assert.deepEqual(stored, { other: 1, timeZone: expected })
  }
})

test('timezoneSet 成功时返回原有对象、编辑被拒时不返回成功', async () => {
  let saved = { other: 1 }
  const fixture = remoteFixture(() => saved.timeZone, { edit: async (entry, change) => {
    assert.equal(entry, fixture.entry)
    saved = change(saved)
  } })
  assert.deepEqual(fixture.service.get(), { timeZone: 'auto' })
  assert.deepEqual(await fixture.service.set('UTC'), { timeZone: 'UTC' })
  assert.deepEqual(fixture.service.get(), { timeZone: 'UTC' })
  assert.deepEqual(saved, { other: 1, timeZone: 'UTC' })
  const { service } = remoteFixture(() => 'auto', { edit: async () => { throw new Error('denied') } })
  await assert.rejects(service.set('UTC'), /denied/)
})

function lifecycleAgent(id) {
  const state = { active: 0, disposeCalls: 0 }
  const agent = { id, ctx: { on() {
    state.active++
    let active = true
    return () => {
      state.disposeCalls++
      if (active) state.active--
      active = false
    }
  } } }
  return { agent, state }
}

function lifecycle(existing = []) {
  cleanups.length = handlers.length = 0
  liveAgents.splice(0, liveAgents.length, ...existing)
  apply(ctx, { timeZone: { get: () => 'auto' } })
  liveAgents.length = 0
  return {
    emit(event, agent) { for (const h of handlers) if (h.event === event) h.handler({ agent }) },
    unload() { for (const cleanup of cleanups) cleanup() },
  }
}

test('热加载补挂存量 agent；后续创建通知不重复注册，卸载不留监听器', () => {
  const { agent, state } = lifecycleAgent('running')
  const plugin = lifecycle([agent])
  assert.equal(state.active, 1)
  plugin.emit('agent/created', agent)
  assert.equal(state.active, 1)
  plugin.unload()
  assert.equal(state.active, 0)
})

test('agent 退出后立即解绑，同 id 重开由新实例接管', () => {
  const old = lifecycleAgent('same-id'), fresh = lifecycleAgent('same-id')
  const plugin = lifecycle()
  plugin.emit('agent/created', old.agent)
  plugin.emit('agent/disposed', old.agent)
  assert.equal(old.state.active, 0)
  plugin.emit('agent/created', fresh.agent)
  assert.equal(fresh.state.active, 1)
  plugin.unload()
  assert.equal(fresh.state.active, 0)
  assert.equal(old.state.disposeCalls, 1, '卸载不应保留或再次调用离场 agent 的 disposer')
})
