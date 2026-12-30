/** 浏览器数据层回归测试；调用实际交付的模块，不渲染或仿造 React/DOM。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

let mod
vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), {
  window: { __ModuleLoader__: { load: value => { mod = value } } }, Intl, setTimeout, clearTimeout,
})
const { createZoneController, connectHost, REMOTE } = mod.factory(() => { throw new Error('数据层不应加载 React') })
const ok = timeZone => ({ ok: true, value: { timeZone } })
const fail = (code, message) => ({ ok: false, error: { code, message } })
function deferred() { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
function fixture(t, api) {
  const timers = new Map(); let next = 0
  const model = createZoneController(async () => api, {
    setTimeout(fn) { timers.set(++next, fn); return next }, clearTimeout(id) { timers.delete(id) },
  })
  t.after(() => model.dispose()); return { model, timers }
}

test('优先使用冒号键；仅当键不存在时才尝试点号键', async () => {
  const api = { get: () => ok('auto'), set: zone => ok(zone) }
  for (const available of ['remote:timezoneSet', 'remote.timezoneSet']) {
    const keys = []
    const connected = await connectHost({ get(key) {
      if (key === 'remote') return { $mount() {} }
      keys.push(key)
      return key === available ? api : undefined
    } })
    assert.equal(connected, api)
    assert.deepEqual(keys, available.includes(':') ? [available] : ['remote:timezoneSet', available])
  }
})

test('服务不完整、访问被拒或写入未确认均不得换键重发', async t => {
  let fallback = 0, writes = 0
  const ctx = api => ({ get(key) {
    if (key === 'remote') return { $mount() {} }
    if (key === 'remote.timezoneSet') { fallback++; return undefined }
    if (api instanceof Error) throw api
    return api
  } })
  await assert.rejects(connectHost(ctx({ get() {} })), /timezoneSet/)
  await assert.rejects(connectHost(ctx(new Error('denied'))), /denied/)
  const model = createZoneController(() => connectHost(ctx({
    get: () => ok('Asia/Tokyo'), set() { writes++; return fail('remote-access/denied', 'denied') },
  })))
  t.after(() => model.dispose())
  await model.refresh(); assert.equal(await model.change('UTC'), false)
  assert.equal(model.getSnapshot().saved, false)
  assert.equal(writes, 1); assert.equal(fallback, 0)
  await assert.rejects(connectHost(ctx(undefined)), /timezoneSet/)
  assert.equal(fallback, 1)
})

test('冷启动一次 GET 解开成功回执，东京无需手选；两个入口读取同一份确认值', async t => {
  let reads = 0; const { model, timers } = fixture(t, { get() { reads++; return ok('Asia/Tokyo') } })
  assert.equal(model.getSnapshot().zone, null)
  const values = [[], []]; for (const v of values) model.subscribe(() => v.push(model.getSnapshot().zone))
  await model.refresh(); assert.equal(reads, 1); assert.equal(timers.size, 0)
  assert.equal(model.getSnapshot().status, 'ready'); assert.equal(model.getSnapshot().zone, 'Asia/Tokyo')
  assert.equal(values[0].at(-1), 'Asia/Tokyo'); assert.deepEqual(values[0], values[1])
})
test('明确 auto、枚举外但 Host 接受的时区均保留；读取不写配置', async t => {
  let zone = 'auto'; const { model } = fixture(t, { get: () => ok(zone) })
  await model.refresh(); assert.equal(model.getSnapshot().zone, 'auto')
  zone = 'Etc/GMT+5'; await model.refresh(); assert.equal(model.getSnapshot().zone, zone)
})
test('客户端拒绝数值偏移和缩写；旧配置提示可通过重新选择消除', async t => {
  const parse = REMOTE.descriptors.find(d => d.method === 'set').parameters[0].codec.create().parse
  for (const zone of ['+09:00', '-0330', 'EST', 'GMT', 'Not/AZone']) assert.throws(() => parse(zone))
  for (const zone of ['UTC', 'auto', 'Etc/GMT-9', 'Asia/Tokyo']) assert.equal(parse(zone), zone)
  let writes = 0
  const { model } = fixture(t, { get: () => ({ ok: true, value: { timeZone: 'auto', invalidTimeZone: true } }),
    set(zone) { writes++; return ok(zone) } })
  await model.refresh(); assert.equal(model.getSnapshot().invalidTimeZone, true)
  assert.equal(model.getSnapshot().saved, false); assert.equal(writes, 0)
  assert.equal(await model.change('+09:00'), false); assert.equal(writes, 0)
  await model.refresh(); assert.equal(await model.change('Asia/Tokyo'), true)
  assert.equal(model.getSnapshot().invalidTimeZone, false); assert.equal(writes, 1)
})
test('拒绝与畸形成功回执不伪装成 auto、不无限重试，可手动恢复', async t => {
  let response = fail('remote-access/denied', '访问被拒绝'); const { model, timers } = fixture(t, { get: () => response })
  await model.refresh(); assert.equal(model.getSnapshot().zone, null); assert.match(model.getSnapshot().error, /访问被拒绝/)
  assert.equal(timers.size, 0); response = { ok: true, value: {} }; await model.refresh(); assert.equal(model.getSnapshot().status, 'error')
  assert.equal(timers.size, 0); response = ok('UTC'); await model.refresh(); assert.equal(model.getSnapshot().zone, 'UTC')
})
test('真实断线只保留一个退避任务，连接恢复后立即读取 Tokyo，停止重试', async t => {
  let connected = false; const { model, timers } = fixture(t, { get: () => connected ? ok('Asia/Tokyo') : fail('gateway/service-unavailable', 'starting') })
  await model.refresh(); assert.equal(timers.size, 1); assert.equal(model.getSnapshot().zone, null)
  connected = true; await model.refresh(); assert.equal(model.getSnapshot().zone, 'Asia/Tokyo'); assert.equal(timers.size, 0)
})
test('写入必须取得成功回执；拒绝时两个入口保留原值，不显示虚假成功', async t => {
  const { model } = fixture(t, { get: () => ok('Asia/Tokyo'), set: () => fail('settings/rejected', '拒绝写入') })
  await model.refresh(); assert.equal(await model.change('UTC'), false)
  assert.equal(model.getSnapshot().zone, 'Asia/Tokyo'); assert.match(model.getSnapshot().error, /拒绝写入/)
})
test('保存中保留已确认值，阻止第二次提交，成功采纳 Host 规范名而非请求名', async t => {
  const receipt = deferred(); let writes = 0
  const { model } = fixture(t, { get: () => ok('Asia/Tokyo'), set() { writes++; return receipt.promise } })
  await model.refresh(); const request = model.change('US/Eastern')
  assert.equal(model.getSnapshot().saving, true); assert.equal(model.getSnapshot().zone, 'Asia/Tokyo')
  assert.equal(await model.change('UTC'), false); receipt.resolve(ok('America/New_York')); assert.equal(await request, true)
  assert.equal(model.getSnapshot().zone, 'America/New_York'); assert.equal(model.getSnapshot().saving, false); assert.equal(writes, 1)
})
test('保存结果不确定时先对账；对账前不接受第二笔写，外部改值不打已保存标记', async t => {
  let actual = ok('Asia/Tokyo'); const confirm = deferred(); let reads = 0
  const { model } = fixture(t, { get: () => ++reads === 2 ? confirm.promise : actual, set: () => fail('gateway/internal', 'disconnected') })
  await model.refresh(); assert.equal(await model.change('UTC'), false)
  assert.equal(model.getSnapshot().status, 'refreshing'); assert.equal(model.getSnapshot().zone, 'Asia/Tokyo')
  assert.equal(await model.change('Europe/London'), false)
  const reconciled = new Promise(resolve => { const off = model.subscribe(() => { if (model.getSnapshot().status === 'ready') { off(); resolve() } }) })
  confirm.resolve(ok('UTC')); await reconciled; assert.equal(model.getSnapshot().zone, 'UTC'); assert.equal(model.getSnapshot().saved, false)
  actual = ok('auto'); await model.refresh(); assert.equal(model.getSnapshot().zone, 'auto')
})
test('旧读取不能覆盖已确认的新选择；卸载后迟到回包与计时器无效', async t => {
  let result = ok('Asia/Tokyo'); const { model, timers } = fixture(t, { get: () => result, set: zone => ok(zone) })
  await model.refresh(); const late = deferred(); result = late.promise
  const stale = model.refresh(); await Promise.resolve(); result = ok('Asia/Tokyo'); await model.refresh()
  assert.equal(await model.change('UTC'), true); late.resolve(ok('Asia/Tokyo')); await stale
  assert.equal(model.getSnapshot().zone, 'UTC'); assert.equal(model.getSnapshot().saved, true)
  result = ok('Europe/London'); await model.refresh(); assert.equal(model.getSnapshot().saved, false)
  const last = deferred(); result = last.promise; const read = model.refresh(); model.dispose(); const end = model.getSnapshot()
  last.resolve(ok('auto')); await read; assert.equal(model.getSnapshot(), end); assert.equal(timers.size, 0)
})

test('客户端 apply 区分作用域包名和设置命名空间', async t => {
  const pkg = '@lostgost/dsh-timezone-set'
  const ui = `${pkg}.ui`
  const mounts = [], slots = [], locales = [], disposers = []
  const events = new Map()
  const flush = () => new Promise(resolve => setImmediate(resolve))
  let reads = 0
  const services = {
    remote: {
      $mount: definition => { mounts.push(definition) },
      $on(event, listener) { events.set(event, listener); return () => events.delete(event) },
    },
    'remote:timezoneSet': { get() { reads++; return ok('Asia/Tokyo') }, set: zone => ok(zone) },
    connection: { interactions: 'answer' },
    locale: {
      register: (namespace, messages) => { locales.push({ namespace, messages }) },
      bind: namespace => key => locales.find(item => item.namespace === namespace)?.messages.zh[key],
    },
  }
  t.after(() => { for (const dispose of disposers.reverse()) dispose() })
  const client = mod.factory(name => {
    assert.equal(name, 'react')
    return { createElement() { assert.fail('注册客户端时不应渲染视图') } }
  })
  client.apply({
    get: name => services[name],
    effect(run) { const dispose = run(); if (typeof dispose === 'function') disposers.push(dispose) },
    on(event, listener) { events.set(event, listener) },
    slots: { inject: (_name, run) => run(), register: slot => { slots.push(slot) } },
  })
  await flush()

  await t.test('模块 ID、Remote 包名及 RPC ID 一致，服务仍为 timezoneSet', () => {
    assert.equal(mod.id, pkg)
    assert.equal(mounts.length, 1)
    assert.equal(mounts[0].package, pkg)
    assert.deepEqual(Array.from(mounts[0].descriptors, ({ id, namespace, service }) => [id, namespace, service]).sort(), [
      [`${pkg}#timezoneSet/get`, 'timezoneSet', 'timezoneSet'],
      [`${pkg}#timezoneSet/set`, 'timezoneSet', 'timezoneSet'],
    ])
  })
  await t.test('各注册一个设置和标题栏插槽，共用已注册的 locale', () => {
    assert.deepEqual(locales.map(({ namespace }) => namespace), [ui])
    assert.deepEqual(slots.map(({ name, id, locale }) => [name, id, locale]).sort(), [
      ['conversation.session.header.utilities', pkg, ui],
      ['settings.section', pkg, ui],
    ])
    for (const slot of slots) assert.equal(slot.label(), '对话时区')
  })
  await t.test('仅本插件的配置行 ID 触发回读，不使用 npm 包名匹配设置事件', async () => {
    const updated = events.get('settings/document-updated')
    assert.equal(typeof updated, 'function')
    assert.equal(reads, 1)
    updated('another-package')
    updated(pkg)
    await flush()
    assert.equal(reads, 1)
    updated('dsh-timezone-set')
    await flush()
    assert.equal(reads, 2)
    events.get('connection/reset')()
    await flush()
    assert.equal(reads, 3)
  })
})
