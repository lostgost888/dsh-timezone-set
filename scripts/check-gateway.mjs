/** 在独立临时 profile 中用发行版 Loader、ConfigEditor 与两端 Gateway 做冷启动和落盘测试。
 * 不打开端口，不接触运行中的用户 profile；仅物理传输替换为本进程内转发。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

const anchor = join(process.env.DSH_INSTALL_DIR, 'package.json')
const runtime = createRequire(anchor)
const source = resolve(process.argv[2] ?? fileURLToPath(new URL('../', import.meta.url)))
const { Context } = runtime('@deepseek-ai/cordis')
const { boot, readProfilePatches, composeEntries } = runtime('@deepseek-ai/dsh-app-boot')
const registry = runtime('@deepseek-ai/dsh-typert-registry').default
const serverGateway = runtime('@deepseek-ai/dsh-api-gateway').default
const browserGateway = runtime('@deepseek-ai/dsh-api-gateway/client')
const remoteAccess = runtime('@deepseek-ai/dsh-api-remote-access').default
const editor = runtime('@deepseek-ai/dsh-config-editor').default
const packageName = '@lostgost/dsh-timezone-set'
const entryId = 'dsh-timezone-set' // 旧 profile 覆盖按行 ID 寻址，不是按 npm 包名。
const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
assert.equal(manifest.name, packageName)
const dir = mkdtempSync(join(tmpdir(), 'dsh-tz-gateway-'))
const bundle = join(dir, 'node_modules', packageName)
const config = join(dir, 'cordis.yml'), patch = join(dir, 'cordis.patch.yml')
const profile = { name: 'timezone-test', dir, home: join(dir, 'isolated-home'), cwd: dir, patchPath: patch,
  startedBundles: [packageName], overlays: [], overlayPaths: [], installAnchor: anchor }
const entryUrl = pathToFileURL(join(bundle, 'index.js')).href
// 不注入模块解析钩子：空白 profile 必须能从 DSH 获取宿主依赖。
const persisted = () => composeEntries([readProfilePatches('tz-test', profile)]).find(r => r.id === entryId)?.config.timeZone
async function install(ctx, plugin) { const fiber = ctx.plugin(plugin); await fiber.await() }
async function coldStart() {
  let receiver, model, clientModule, lastInjectionTime = null
  const updated = []
  const signal = new AbortController(), browser = new Context()
  const host = await boot('tz-test', config, readProfilePatches('tz-test', profile), async ctx => {
    ctx.provide('profileContext', profile)
    ctx.provide('connection', { rpc: { intercept(path, accepts, dispatch) {
      assert.equal(path, '/api'); receiver = { accepts, dispatch }; return () => {}
    } } })
    await install(ctx, registry); await install(ctx, remoteAccess); await install(ctx, serverGateway); await install(ctx, editor)
    ctx.on('settings/document-updated', ns => updated.push(ns))
    await install(ctx, runtime('@deepseek-ai/dsh-settings').default)
    // 不生成真实会话。为内置 clock 提供本轮的投影读数，时钟内容与准入间隔由发行版生成。
    ctx.provide('agents', { list: () => [] })
    ctx.provide('sessionProjections', { register: () => ({ stateOf: () => ({ lastInjectionTime,
      lastTurnInjectionTime: null, lastMessageTime: null, browserTurn: 1, browserTimeZones: ['Asia/Shanghai'] }) }) })
    await install(ctx, runtime('@deepseek-ai/dsh-time-context'))
  }, pathToFileURL(config).href)
  const stop = async () => {
    model?.dispose(); signal.abort()
    try { await browser.fiber.dispose() } finally { await host.fiber.dispose() }
  }
  try {
    assert.ok(host.get('timezoneSet')); assert.ok(receiver?.accepts('timezoneSet/get'))
    const peer = { id: 'isolated-test', ctx: host, principal: { kind: 'owner' }, interactions: 'none', signal: signal.signal }
    browser.provide('connection', { interactions: 'none', isLoopback: true, generation: { getSnapshot: () => undefined }, rpc: {
      open() { throw new Error('unexpected stream') },
      async call(path, endpoint, payload, requestSignal) {
        assert.equal(path, '/api'); assert.ok(receiver.accepts(endpoint)); return receiver.dispatch(endpoint, payload, requestSignal, peer)
      },
    } })
    await install(browser, registry); await install(browser, browserGateway)
    // 先独立验证两端的 RPC，旧版会在 get 的 binding 校验失败，而不是进入业务方法。
    const hostDefinition = await import(entryUrl)
    const release = await browser.get('remote').$mount(hostDefinition.REMOTE)
    const read = () => (browser.get('remote:timezoneSet') ?? browser.get('remote.timezoneSet')).get()
    const first = await read()
    assert.ok(first.ok, `冷启动 GET 未成功：${first.error?.code}: ${first.error?.message}`); await release()

    vm.runInNewContext(readFileSync(join(bundle, 'client.js'), 'utf8'), {
      window: { __ModuleLoader__: { load: m => { clientModule = m } } }, Intl, setTimeout, clearTimeout,
    }, { filename: 'package/client.js' })
    assert.equal(clientModule.id, packageName)
    const face = clientModule.factory(() => { throw new Error('纯数据层测试不应加载 UI') })
    for (const remote of [hostDefinition.REMOTE, face.REMOTE]) {
      assert.equal(remote.package, packageName)
      assert.deepEqual(Array.from(remote.descriptors, d => d.id), [
        `${packageName}#timezoneSet/get`, `${packageName}#timezoneSet/set`,
      ])
    }
    await install(browser, { name: 'tz-test-data-owner', inject: ['remote'], apply(ctx) {
      model = face.createZoneController(() => face.connectHost(ctx))
      ctx.effect(() => () => model.dispose(), 'tz-test: client controller')
    } })
    await model.refresh()
    assert.equal(model.getSnapshot().zone, first.value.timeZone)
    const agent = { id: 'clock-fixture', ctx: host, session: { seq: 0 } }
    // 夹在内置时钟与插件之间：捕获本次原始采样，不能用另一次 Date.now() 代替。
    let original
    host.on('agent/pre-step', async (_, next) => {
      const decision = await next()
      original = decision.messages[0]?.source.sections[0].text
      return decision
    }, { prepend: true })
    host.emit('agent/created', { agent })
    const clock = async (recent = false) => {
      lastInjectionTime = recent ? Date.now() : null
      const decision = await host.waterfall('agent/pre-step', { agent, turn: 1, step: 1, signal: signal.signal, messages: [] },
        () => ({ kind: 'enter', startsRequestSeries: true, messages: [] }))
      assert.equal(decision.messages.length, recent ? 0 : 1)
      if (recent) assert.equal(original, undefined)
      else {
        const message = decision.messages[0]
        const body = message.content[0].text
        const snapshot = message.source.sections[0].text
        const framed = `<system-reminder>\n${snapshot}\n</system-reminder>`
        assert.equal(body, framed, '模型正文与时钟快照不匹配')
        assert.doesNotMatch(snapshot, /system-reminder/)
        assert.equal(message.content.length, 1)
        assert.equal(message.source.kind, 'time-context')
        assert.match(snapshot, /^Time sampled while preparing turn 1, step 1:/)
        assert.match(original, /\+08:00\[Asia\/Shanghai\]/)
        const instant = text => Date.parse(text.match(/step 1: ([^\[]+)\[/)[1])
        assert.ok(Number.isFinite(instant(original)))
        assert.equal(instant(snapshot), instant(original))
        assert.equal(snapshot.split('\n')[2], original.split('\n')[2])
        if (model.getSnapshot().zone === 'auto') assert.equal(snapshot, original)
        return body
      }
    }
    return { model, stop, clock, updated, read }
  } catch (err) { await stop(); throw err }
}
let app
try {
  mkdirSync(bundle, { recursive: true }); mkdirSync(profile.home)
  for (const file of ['package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'locale', 'icon.svg']) {
    cpSync(join(source, file), join(bundle, file), { recursive: true })
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'tz-integration', private: true, dsh: { profile: { bundles: [packageName] } } }))
  writeFileSync(config, '[]\n')
  // auto 会删除本插件自己的覆盖行；另一个分组及其注释必须原样保留。
  const neighbor = id => `- insert:\n    - id: ${id}\n      name: cordis:group\n      group: true\n      config: []\n`
  writeFileSync(patch, '# tz-profile-fixture\n' + neighbor('before-clock')
    + '- id: dsh-timezone-set\n  config:\n    timeZone: Asia/Tokyo\n' + neighbor('after-clock'))
  app = await coldStart(); assert.equal(app.model.getSnapshot().zone, 'Asia/Tokyo')
  console.log('PASS 无需点选，首次 GET 即解包为 Asia/Tokyo')
  assert.equal(await app.model.change('Not/AZone'), false); assert.equal(persisted(), 'Asia/Tokyo')
  await app.model.refresh()
  assert.equal(await app.model.change('+09:00'), false); assert.equal(persisted(), 'Asia/Tokyo')
  await app.model.refresh()
  assert.equal(await app.model.change('US/Eastern'), true)
  const canonical = new Intl.DateTimeFormat('en', { timeZone: 'US/Eastern' }).resolvedOptions().timeZone
  assert.equal(app.model.getSnapshot().zone, canonical); assert.equal(persisted(), canonical)
  app.updated.length = 0
  assert.equal(await app.model.change('UTC'), true); assert.equal(persisted(), 'UTC')
  assert.equal((await app.read()).value.timeZone, 'UTC')
  assert.ok(app.updated.includes(entryId), `设置事件命名空间与客户端不匹配：${app.updated.join(', ')}`)
  await app.stop(); app = undefined
  app = await coldStart(); assert.equal(app.model.getSnapshot().zone, 'UTC')
  console.log('PASS UTC 已通过真实 ConfigEditor 写入，销毁两端并冷启动后仍自动读到 UTC')
  // 同一条只读覆盖：有的宿主直接读取补丁，有的从启动时的文件路径重读。
  const overlay = { id: entryId, config: { timeZone: 'UTC' } }
  const overlayPath = join(dir, 'override.yml')
  writeFileSync(overlayPath, JSON.stringify([overlay]))
  profile.overlays.push(overlay); profile.overlayPaths.push(overlayPath)
  assert.equal(await app.model.change('Asia/Tokyo'), false)
  assert.match(app.model.getSnapshot().error, /overridden|overlay/i); assert.equal(persisted(), 'UTC')
  assert.equal((await app.read()).value.timeZone, 'UTC'); profile.overlays.length = 0; profile.overlayPaths.length = 0
  await app.model.refresh() // 下一次操作前等 Host 对账确认。
  for (const value of ['auto', 'Asia/Tokyo']) {
    assert.equal(await app.model.change(value), true); assert.equal(persisted(), value); assert.equal((await app.read()).value.timeZone, value)
    const entries = composeEntries([readProfilePatches('tz-test', profile)])
    for (const id of ['before-clock', 'after-clock']) {
      const neighbors = entries.filter(row => row.id === id)
      assert.equal(neighbors.length, 1); assert.equal(neighbors[0].name, 'cordis:group')
      assert.deepEqual(neighbors[0].config, [])
    }
  }
  assert.match(readFileSync(patch, 'utf8'), /# tz-profile-fixture/)
  console.log('PASS 拒绝写不误报、不落盘；auto 和日本回执、独立读回、落盘三者一致。未改真实 profile。')
  const tokyo = await app.clock(); assert.match(tokyo, /\+09:00\[Asia\/Tokyo\]\nBrowser time zone for this request: Asia\/Tokyo\./)
  await app.clock(true)
  assert.equal(await app.model.change('auto'), true)
  assert.match(await app.clock(), /\+08:00\[Asia\/Shanghai\]\nBrowser time zone for this request: Asia\/Shanghai\./)
  console.log('PASS 发行版内置时钟 + 真实 Cordis waterfall：上海采样改写东京 +09:00，间隔内不追加，auto 原样使用上海。')

  // 只读加载旧偏移值，不将其解释成另一个日期，也不自动覆盖用户配置。
  await app.stop(); app = undefined
  const offset = '- id: dsh-timezone-set\n  config:\n    timeZone: "+09:00"\n'
  writeFileSync(patch, offset)
  app = await coldStart()
  assert.equal(app.model.getSnapshot().zone, 'auto')
  assert.equal(app.model.getSnapshot().invalidTimeZone, true)
  assert.match(await app.clock(), /\+08:00\[Asia\/Shanghai\]/)
  assert.equal(readFileSync(patch, 'utf8'), offset)
  assert.equal(await app.model.change('Asia/Tokyo'), true)
  assert.equal(app.model.getSnapshot().invalidTimeZone, false)
  assert.equal(persisted(), 'Asia/Tokyo')
  console.log('PASS 旧偏移显示提示并跟随浏览器，读取不改盘；重新选择命名时区恢复。')

  // ConfigEditor 在旧版实际写入的覆盖项同时带有旧 name，不能只测裸 id。
  await app.stop(); app = undefined
  const fixture = '# tz-profile-fixture\n- id: dsh-timezone-set\n  name: dsh-timezone-set\n  config:\n    timeZone: Asia/Tokyo\n'
  writeFileSync(patch, fixture)
  app = await coldStart()
  const initial = app.model.getSnapshot().zone
  assert.ok(['auto', 'Asia/Tokyo'].includes(initial))
  assert.equal(readFileSync(patch, 'utf8'), fixture, '首次读取不能修改旧配置')
  if (initial === 'auto') assert.ok(await app.model.change('Asia/Tokyo'), app.model.getSnapshot().error)
  assert.equal(persisted(), 'Asia/Tokyo')
  await app.stop(); app = undefined
  app = await coldStart(); assert.equal(app.model.getSnapshot().zone, 'Asia/Tokyo')
  console.log(`PASS 带旧 name 的配置首次读到 ${initial}；${initial === 'auto' ? '重新选择后' : ''}重启读回 Asia/Tokyo`)
} finally {
  try { await app?.stop() } finally { rmSync(dir, { recursive: true, force: true }) }
}
