/** 对话时区：共享 Host 确认值的标题栏按钮、弹窗和设置页。 */
window.__ModuleLoader__.load({
  id: '@lostgost/dsh-timezone-set',
  factory(require) {
    const PKG = '@lostgost/dsh-timezone-set'
    const ENTRY_ID = 'dsh-timezone-set' // 设置更新事件使用稳定的配置行 ID，而非 npm 包名。
    const NS = 'timezoneSet'
    const UI = `${PKG}.ui`
    const AUTO = 'auto'
    const COMMON = ['Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Seoul',
      'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'Europe/Moscow', 'America/New_York',
      'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC']
    const text = {
      zh: { title: '对话时区', auto: '跟随本机', autoOption: '不干预（跟随浏览器／本机时区）',
        common: '常用', all: '其他时区', loading: '读取中', unknown: '未读取', saving: '保存中', saved: '已保存',
        retry: '重新读取', close: '关闭', readError: '读取失败', writeError: '保存未确认',
        usage: '选择模型用来理解日期和时间的时区；不会更改系统时区或已有计划任务。',
        applies: '应用于下一条新生成的时钟上下文，历史消息不变。',
        invalid: '旧时区无效', invalidHint: '已忽略不支持的旧时区，暂时跟随浏览器。请重新选择命名时区、UTC 或不干预。',
        cities: '中国标准时间|香港|台北|日本|首尔|新加坡|伦敦|柏林|莫斯科|纽约|芝加哥|洛杉矶|悉尼|UTC' },
      en: { title: 'Conversation time zone', auto: 'Device zone', autoOption: 'Follow browser / device time zone',
        common: 'Common zones', all: 'Other zones', loading: 'Loading', unknown: 'Unavailable', saving: 'Saving', saved: 'Saved',
        retry: 'Read again', close: 'Close', readError: 'Read failed', writeError: 'Save not confirmed',
        usage: 'Choose the time zone the model uses for dates and times. Your device and existing schedules are unchanged.',
        applies: 'Applies to the next new clock reading, not to previous messages.',
        invalid: 'Invalid saved zone', invalidHint: 'The unsupported saved zone is ignored. Using the browser zone until you select a named zone, UTC, or the default.',
        cities: 'China|Hong Kong|Taipei|Japan|Seoul|Singapore|London|Berlin|Moscow|New York|Chicago|Los Angeles|Sydney|UTC' },
    }

    // 与 Host 公开的 timezoneSet/get、timezoneSet/set 契约一致；客户端没有 Node 依赖。
    const codec = (name, parse) => ({ mode: 'strict', typeSymbol: `${PKG}#${name}`, create: () => ({ parse }) })
    const resultCodec = codec('Result', value => value)
    const zoneShape = /^(?:UTC|[A-Za-z][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9_+.-]+)+)$/
    function parseZone(value) {
      if (value === AUTO) return value
      if (typeof value !== 'string' || !zoneShape.test(value.trim())) throw new Error('Expected UTC or an IANA Area/Location time zone')
      const zone = new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).resolvedOptions().timeZone
      if (!zoneShape.test(zone)) throw new Error('Invalid canonical time zone')
      return zone
    }
    const zoneCodec = codec('Zone', parseZone)
    const method = (name, parameters) => ({ id: `${PKG}#${NS}/${name}`, namespace: NS, service: NS,
      method: name, invocation: { kind: 'direct' }, result: resultCodec, parameters })
    const REMOTE = { package: PKG, descriptors: [method('get', []), method('set', [
      { name: 'zone', wire: 'zone', source: 'json', codec: zoneCodec },
    ])] }

    // Gateway 的返回值是 RemoteResult<T>；请求完成不等于业务成功。
    function acceptedZone(result) {
      if (result?.ok === false) throw result.error
      const zone = result?.value?.timeZone
      if (result?.ok !== true || typeof zone !== 'string' || !zone) throw new Error('Invalid timezoneSet response')
      return zone
    }
    const reason = err => (err?.code ? `${err.code}: ` : '') + String(err?.message ?? err)
    const temporary = new Set(['gateway/definition-unavailable', 'gateway/service-unavailable',
      'gateway/invocation-unavailable', 'gateway/internal', 'gateway/peer-disposed', 'gateway/cancelled'])

    /** 一份已确认值供两处订阅。null 是未知，只有 Host 明确返回 auto 才是「跟随本机」。 */
    function createZoneController(connect, timers = { setTimeout, clearTimeout }) {
      let snapshot = { zone: null, invalidTimeZone: false, status: 'loading', saving: false, saved: false, error: '', operation: 'read' }
      const listeners = new Set()
      let mounted, timer, generation = 0, disposed = false, refreshAfterWrite = false
      const publish = patch => {
        if (disposed) return
        snapshot = { ...snapshot, ...patch }
        for (const listener of listeners) listener()
      }
      const cancelTimer = () => { if (timer !== undefined) timers.clearTimeout(timer); timer = undefined }
      const service = () => (mounted ??= Promise.resolve().then(connect).catch(err => { mounted = undefined; throw err }))

      async function read(attempt = 0, keepWriteError = '') {
        if (disposed) return
        if (snapshot.saving) { refreshAfterWrite = true; return }
        cancelTimer()
        const token = ++generation
        if (attempt === 0) publish({ status: snapshot.zone === null ? 'loading' : 'refreshing',
          error: keepWriteError, operation: keepWriteError ? 'write' : 'read' })
        try {
          const api = await service()
          if (disposed || token !== generation) return
          const response = await api.get()
          const zone = acceptedZone(response), invalidTimeZone = response.value.invalidTimeZone === true
          if (!disposed && token === generation) publish({ zone, invalidTimeZone, status: 'ready', saved: !invalidTimeZone && !keepWriteError && snapshot.saved && snapshot.zone === zone,
            error: keepWriteError, operation: keepWriteError ? 'write' : 'read' })
        } catch (err) {
          if (disposed || token !== generation) return
          publish({ status: 'error', saved: false, operation: keepWriteError ? 'write' : 'read', error: keepWriteError || reason(err) })
          // 冷启动或断线只对暂时性网关故障退避；拒绝、契约错误立即可见，不做每秒轮询。
          if (temporary.has(err?.code) && attempt < 5) {
            timer = timers.setTimeout(() => { if (!disposed && token === generation) void read(attempt + 1, keepWriteError) }, 300 * 3 ** attempt)
          }
        }
      }
      return {
        getSnapshot: () => snapshot,
        subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
        refresh: () => read(),
        async change(next) {
          if (disposed || snapshot.zone === null || snapshot.saving || snapshot.status !== 'ready') return false
          ++generation; cancelTimer(); refreshAfterWrite = false
          publish({ saving: true, saved: false, error: '', operation: 'write' })
          let failure = ''
          try {
            const api = await service()
            if (disposed) return false
            const zone = acceptedZone(await api.set(parseZone(next)))
            publish({ zone, invalidTimeZone: false, status: 'ready', saving: false, saved: true, error: '' })
            return true
          } catch (err) {
            failure = reason(err)
            publish({ saving: false, saved: false, error: failure, operation: 'write' })
            return false
          } finally {
            // 拒绝或断线时不猜测是否落盘；从 Host 对账，但保留本次写入的失败提示。
            if (!disposed && (failure || refreshAfterWrite)) { refreshAfterWrite = false; void read(0, failure) }
          }
        },
        dispose() { disposed = true; ++generation; cancelTimer(); listeners.clear() },
      }
    }

    async function connectHost(ctx) {
      await ctx.get('remote').$mount(REMOTE)
      // 只在关联键缺失时兼容点号写法，绝不对已发出的 RPC 换键重试。
      const call = ctx.get(`remote:${NS}`) ?? ctx.get(`remote.${NS}`)
      if (typeof call?.get !== 'function' || typeof call.set !== 'function') {
        throw new Error('Remote timezoneSet requires both get and set')
      }
      return call
    }

    function createViews(model, t) {
      const React = require('react')
      const h = React.createElement
      const useZone = () => React.useSyncExternalStore(model.subscribe, model.getSnapshot)
      const all = new Set(COMMON)
      if (typeof Intl.supportedValuesOf === 'function') for (const zone of Intl.supportedValuesOf('timeZone')) all.add(zone)
      const other = [...all].filter(z => !COMMON.includes(z)).sort()
      const short = zone => {
        if (zone === AUTO) return t('auto')
        const i = COMMON.indexOf(zone)
        return i < 0 ? zone.split('/').at(-1).replace(/_/g, ' ') : t('cities').split('|')[i]
      }
      const hint = { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, margin: '8px 0 0', lineHeight: 1.6 }
      const control = { color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 6, padding: '5px 8px', font: 'inherit' }
      const option = (zone, label) => h('option', { key: zone, value: zone }, label)

      function Editor() {
        const state = useZone()
        const zone = state.zone
        const note = state.saving ? t('saving') : state.status === 'refreshing' ? t('loading') : state.saved ? t('saved') : t('applies')
        return h('div', null,
          zone === null && state.status === 'loading' ? h('p', { role: 'status', style: hint }, t('loading')) : null,
          zone === null ? null : h('select', { 'aria-label': t('title'), disabled: state.saving || state.status !== 'ready',
            style: { ...control, width: '100%' }, value: state.invalidTimeZone ? '' : zone, onChange: e => { void model.change(e.target.value) } },
            state.invalidTimeZone ? h('option', { value: '', disabled: true }, t('invalid')) : null,
            option(AUTO, t('autoOption')),
            zone !== AUTO && !all.has(zone) ? option(zone, zone) : null,
            h('optgroup', { label: t('common') }, COMMON.map(z => option(z, z === 'UTC' ? z : `${short(z)} · ${z}`))),
            h('optgroup', { label: t('all') }, other.map(z => option(z, z)))),
          zone !== null ? h('p', { role: 'status', style: hint }, state.invalidTimeZone && !state.saving ? t('invalidHint') : note) : null,
          !state.error ? null : h('div', null,
            h('p', { role: 'alert', style: { ...hint, color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' } },
              `${t(state.operation === 'write' ? 'writeError' : 'readError')}：${state.error}`),
            h('button', { type: 'button', style: control, disabled: state.saving, onClick: () => { void model.refresh() } }, t('retry'))))
      }
      function SettingsPage() {
        return h('section', { style: { padding: '4px 0 16px', maxWidth: 440 } },
          h('h2', { style: { fontSize: 16, color: 'var(--dsw-alias-label-primary)' } }, t('title')),
          h('p', { style: { ...hint, margin: '0 0 12px' } }, t('usage')), h(Editor))
      }
      function HeaderBadge() {
        const state = useZone()
        const button = React.useRef(null), panel = React.useRef(null), id = React.useId()
        const [open, setOpen] = React.useState(false)
        const label = state.invalidTimeZone ? t('invalid') : state.zone !== null ? short(state.zone) : t(state.status === 'error' ? 'unknown' : 'loading')
        const title = `${t('title')}：${state.zone === AUTO || state.zone === null ? label : state.zone}`
        function position() {
          const el = panel.current, anchor = button.current
          if (!el || !anchor || !el.matches(':popover-open')) return
          const box = anchor.getBoundingClientRect(), size = el.getBoundingClientRect()
          el.style.left = `${Math.max(8, Math.min(box.right - size.width, window.innerWidth - size.width - 8))}px`
          el.style.top = `${Math.max(8, box.bottom + size.height + 14 <= window.innerHeight ? box.bottom + 6 : box.top - size.height - 6)}px`
        }
        React.useEffect(() => {
          const el = panel.current
          const toggle = () => { const visible = el.matches(':popover-open'); setOpen(visible); if (visible) position() }
          el.addEventListener('toggle', toggle)
          return () => el.removeEventListener('toggle', toggle)
        }, [])
        React.useLayoutEffect(() => {
          if (!open) return
          position()
          const el = panel.current
          ;(el.querySelector('select:not(:disabled)') ?? el.querySelector('button')).focus()
          window.addEventListener('resize', position)
          return () => window.removeEventListener('resize', position)
        }, [open])
        function close() { panel.current.hidePopover(); button.current.focus() }
        // 保存时下拉框会被暂时禁用。先把焦点交给关闭按钮，避免 Esc 落到页面上。
        function keepFocus(event) {
          if (event.target.matches('select:focus')) event.currentTarget.querySelector('button').focus()
        }
        function toggle() {
          const el = panel.current
          if (el.matches(':popover-open')) { close(); return }
          el.showPopover(); setOpen(true); position()
        }
        // 使用浏览器顶层浮窗避开标题栏裁剪；不改 body、不计算屏幕坐标，也不抢回外部点击的焦点。
        return h(React.Fragment, null,
          h('button', { ref: button, type: 'button', title, 'aria-label': title, 'aria-haspopup': 'dialog', 'aria-controls': id,
            'aria-expanded': open, onClick: toggle, style: { ...control, height: 26, display: 'inline-flex', alignItems: 'center',
              gap: 5, flex: 'none', width: 'max-content', whiteSpace: 'nowrap', fontSize: 12, cursor: 'pointer',
              background: open ? 'var(--dsw-alias-bg-layer-2)' : 'transparent' } },
            h('span', { 'aria-hidden': true }, '🕐'), label),
          h('div', { ref: panel, id, popover: 'auto', role: 'dialog', 'aria-label': t('title'),
            onChangeCapture: keepFocus,
            onKeyDown: e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close() } },
            style: { ...control, position: 'fixed', inset: 'auto', margin: 0, boxSizing: 'border-box', width: 'min(320px, calc(100vw - 16px))',
              maxHeight: 'calc(100vh - 16px)', overflow: 'auto', padding: 14, background: 'var(--dsw-alias-bg-overlay)' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 } },
              h('strong', null, t('title')), h('button', { type: 'button', onClick: close, 'aria-label': t('close'), title: t('close'), style: control }, '×')),
            open ? h(Editor) : null))
      }
      return { SettingsPage, HeaderBadge }
    }

    return {
      // 控制器与描述符也是无 DOM 的集成测试入口；两处视图使用的是这个控制器的同一个实例。
      createZoneController, connectHost, REMOTE,
      inject: ['remote', 'slots', 'locale'],
      apply(ctx) {
        const remote = ctx.get('remote'), locale = ctx.get('locale')
        ctx.effect(() => locale.register(UI, text), `${PKG}: labels`)
        const t = locale.bind(UI)
        const model = createZoneController(() => connectHost(ctx))
        ctx.effect(() => () => model.dispose(), `${PKG}: client state`)
        ctx.on('connection/reset', () => { void model.refresh() })
        if (ctx.get('connection')?.interactions === 'answer') {
          ctx.effect(() => remote.$on('settings/document-updated', ns => { if (ns === ENTRY_ID) void model.refresh() }), `${PKG}: settings changes`)
        }
        const { SettingsPage, HeaderBadge } = createViews(model, t)
        for (const [name, order, render] of [['settings.section', 32, SettingsPage], ['conversation.session.header.utilities', 5, HeaderBadge]]) {
          ctx.slots.inject(name, () => ctx.slots.register({ name, id: PKG, order, locale: UI, label: () => t('title') }, render))
        }
        void model.refresh()
      },
    }
  },
})
