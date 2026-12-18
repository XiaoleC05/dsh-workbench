window.__ModuleLoader__.load({
  id: 'dsh-workbench',
  factory(require) {
    const React = require('react');
    const baseH = React.createElement;
    const { useState, useEffect, useCallback, useRef, useSyncExternalStore } = React;
    const NS = 'workbench';
    const PANEL_ID = 'workbench';
    const API = '/dsh-workbench/api';

    // Self-contained copy of the shared DSH-style Tooltip (native tokens, placement and hover/focus behavior).
    /**
     * Shared Tooltip and placement for the self-developed DSH plugins.
     *
     * Local copy of the host primitive Tooltip styling (MIT, 0.3.0-rc.3):
     * fixed-position bubble, transform-based sides, data-align edges, preferred
     * side then opposite then perpendicular, 12px viewport margin, hover/focus
     * triggers and Escape dismissal. It imports no host UI module and renders its
     * bubble in place (no portal), so each plugin bundle stays self-contained.
     */

    const TOOLTIP_CSS = `
    .dsh-tooltip{
      display:inline-flex;
      align-items:safe center;
      gap:8px;
      position:fixed;
      z-index:100;
      width:max-content;
      box-sizing:border-box;
      max-width:min(50vw, calc(100vw - 24px));
      max-height:calc(100vh - 24px);
      overflow:auto;
      padding:3px 7px;
      border-radius:var(--dsw-radius-sm);
      background:var(--dsw-alias-tooltip-bg);
      color:var(--dsw-alias-tooltip-label);
      font-size:13px;
      line-height:20px;
      white-space:pre-line;
      overflow-wrap:break-word;
      pointer-events:none;
      animation:dsh-tooltip-in 150ms var(--ds-ease-in-out);
    }
    :where(html[data-platform='darwin']) .dsh-tooltip{-webkit-app-region:no-drag}
    .dsh-tooltip-label{min-width:0}
    .dsh-tooltip[data-side='right'],.dsh-tooltip[data-side='left']{transform:translateY(-50%)}
    .dsh-tooltip[data-side='bottom']{transform:translateX(-50%)}
    .dsh-tooltip[data-side='top']{transform:translate(-50%,-100%)}
    .dsh-tooltip[data-side='bottom'][data-align='end']{transform:translateX(-100%)}
    .dsh-tooltip[data-side='top'][data-align='end']{transform:translate(-100%,-100%)}
    @keyframes dsh-tooltip-in{from{opacity:0}}
    @media (prefers-reduced-motion: reduce){.dsh-tooltip{animation:none}}
    `

    /**
     * Place a bubble around an anchor rectangle without covering it when a side fits.
     * @param {{anchor: {left:number,right:number,top:number,bottom:number}, width:number, height:number, viewportWidth:number, viewportHeight:number, side:'right'|'left'|'top'|'bottom', align:'center'|'end', gap?:number}} input
     */
    function placeTooltip(input) {
      const { anchor, viewportWidth, viewportHeight, side, align } = input
      const gap = typeof input.gap === 'number' ? input.gap : 8
      const margin = 12
      const maxWidth = Math.max(0, viewportWidth - margin * 2)
      const maxHeight = Math.max(0, viewportHeight - margin * 2)
      const width = Math.min(Math.max(0, input.width), maxWidth)
      const height = Math.min(Math.max(0, input.height), maxHeight)
      const clampX = x => Math.max(margin, Math.min(x, viewportWidth - margin - width))
      const clampY = y => Math.max(margin, Math.min(y, viewportHeight - margin - height))
      const opposite = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }
      const horizontal = side === 'right' || side === 'left'
      const candidates = [side, opposite[side], ...(horizontal ? ['bottom', 'top'] : ['right', 'left'])]
      const positions = {
        right: { left: anchor.right + 10, top: clampY((anchor.top + anchor.bottom - height) / 2) },
        left: { left: anchor.left - 10 - width, top: clampY((anchor.top + anchor.bottom - height) / 2) },
        bottom: { left: clampX(align === 'end' ? anchor.right - width : (anchor.left + anchor.right - width) / 2), top: anchor.bottom + gap },
        top: { left: clampX(align === 'end' ? anchor.right - width : (anchor.left + anchor.right - width) / 2), top: anchor.top - gap - height },
      }
      for (const candidate of candidates) {
        const position = positions[candidate]
        if (position.left >= margin && position.top >= margin && position.left + width <= viewportWidth - margin && position.top + height <= viewportHeight - margin) {
          return { ...position, side: candidate, width, height, overflow: false }
        }
      }
      const fallback = positions[side]
      return { left: clampX(fallback.left), top: clampY(fallback.top), side, width, height, overflow: true }
    }

    function createTooltip(React) {
      const h = React.createElement
      const cloneElement = React.cloneElement
      const Fragment = React.Fragment

      function isClipped(anchor) {
        if (!anchor) return false
        if (anchor.scrollWidth > anchor.clientWidth) return true
        if (typeof anchor.querySelectorAll !== 'function') return false
        for (const el of anchor.querySelectorAll('*')) {
          if (el && el.scrollWidth > el.clientWidth) return true
        }
        return false
      }

      function Tooltip(props) {
        const { label, side = 'right', align = 'center', delayMs = 0, focusDelayMs = 0, gap = 8, disabled = false, onlyWhenClipped = false, maxWidth, children } = props
        const [visible, setVisible] = React.useState(false)
        const anchorRef = React.useRef(null)
        const bubbleRef = React.useRef(null)
        const triggers = React.useRef({ hover: false, focus: false })
        const timer = React.useRef(null)
        const pointerFocus = React.useRef(false)
        const pointerTimer = React.useRef(null)

        const cancel = () => {
          if (timer.current !== null) { clearTimeout(timer.current); timer.current = null }
        }
        const withdraw = () => {
          cancel()
          triggers.current.hover = false
          triggers.current.focus = false
          setVisible(false)
        }

        React.useEffect(() => {
          if (disabled) withdraw()
          return () => {
            cancel()
            if (pointerTimer.current !== null) { clearTimeout(pointerTimer.current); pointerTimer.current = null }
          }
        }, [disabled])

        React.useEffect(() => {
          if (!visible) return undefined
          if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
          const onKeyDown = event => {
            if (event && event.key === 'Escape') withdraw()
          }
          document.addEventListener('keydown', onKeyDown)
          return () => { if (typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKeyDown) }
        }, [visible])

        React.useEffect(() => {
          if (!visible) return undefined
          const bubble = bubbleRef.current
          const anchor = anchorRef.current
          if (!bubble || !anchor) return undefined
          const fit = () => {
            if (typeof anchor.getBoundingClientRect !== 'function' || typeof bubble.getBoundingClientRect !== 'function') return
            const rect = anchor.getBoundingClientRect()
            const measured = bubble.getBoundingClientRect()
            const width = measured && measured.width > 0 ? measured.width : (bubble.offsetWidth || 0)
            const height = measured && measured.height > 0 ? measured.height : (bubble.offsetHeight || 0)
            const viewportWidth = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 0
            const viewportHeight = typeof window !== 'undefined' && typeof window.innerHeight === 'number' ? window.innerHeight : 0
            const placement = placeTooltip({ anchor: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, width, height, viewportWidth, viewportHeight, side, align, gap })
            if (bubble.style) {
              const horizontal = placement.side === 'right' || placement.side === 'left'
              const offsetX = horizontal ? 0 : align === 'end' ? placement.width : placement.width / 2
              const offsetY = horizontal ? placement.height / 2 : placement.side === 'top' ? placement.height : 0
              bubble.style.left = (placement.left + offsetX) + 'px'
              bubble.style.top = (placement.top + offsetY) + 'px'
              bubble.style.visibility = 'visible'
            }
            if (bubble.dataset) bubble.dataset.side = placement.side
            else if (typeof bubble.setAttribute === 'function') bubble.setAttribute('data-side', placement.side)
          }
          fit()
          let observer = null
          if (typeof ResizeObserver === 'function') {
            try { observer = new ResizeObserver(fit); observer.observe(bubble) } catch { observer = null }
          }
          const host = typeof window !== 'undefined' ? window : null
          if (host && typeof host.addEventListener === 'function') host.addEventListener('resize', fit)
          return () => {
            if (observer && typeof observer.disconnect === 'function') observer.disconnect()
            if (host && typeof host.removeEventListener === 'function') host.removeEventListener('resize', fit)
          }
        }, [visible, side, align, gap, maxWidth, label])

        const anchor = Array.isArray(children) ? children[0] : children
        if (!anchor || typeof anchor !== 'object') return anchor
        const anchorProps = anchor.props || {}

        const showNow = () => {
          if (disabled || typeof label !== 'string' || label === '') return
          const el = anchorRef.current
          if (!el) return
          if (onlyWhenClipped && !isClipped(el)) return
          setVisible(true)
        }
        const afterDelay = delay => {
          cancel()
          if (delay > 0) {
            timer.current = setTimeout(() => { timer.current = null; showNow() }, delay)
          } else {
            showNow()
          }
        }
        const chain = (name, run) => event => {
          const own = anchorProps[name]
          if (typeof own === 'function') own(event)
          run(event)
        }
        const mergedRef = el => {
          anchorRef.current = el
          const ref = anchorProps.ref
          if (typeof ref === 'function') ref(el)
          else if (ref && typeof ref === 'object') ref.current = el
        }
        const propsForAnchor = {
          ref: mergedRef,
          onPointerEnter: chain('onPointerEnter', event => {
            if (event && event.pointerType === 'touch') return
            if (event && event.pointerType === 'mouse' && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(any-hover: hover)').matches) return
            triggers.current.hover = true
            afterDelay(delayMs)
          }),
          onPointerLeave: chain('onPointerLeave', () => {
            triggers.current.hover = false
            cancel()
            if (!triggers.current.focus) setVisible(false)
          }),
          onPointerDown: chain('onPointerDown', event => {
            pointerFocus.current = true
            if (pointerTimer.current !== null) clearTimeout(pointerTimer.current)
            pointerTimer.current = setTimeout(() => { pointerFocus.current = false; pointerTimer.current = null }, 0)
            if (event && event.pointerType === 'touch') withdraw()
          }),
          onClick: chain('onClick', () => {
            triggers.current.focus = false
            cancel()
            setVisible(false)
          }),
          onFocus: chain('onFocus', () => {
            if (pointerFocus.current) return
            triggers.current.focus = true
            afterDelay(focusDelayMs)
          }),
          onBlur: chain('onBlur', () => {
            triggers.current.focus = false
            cancel()
            if (!triggers.current.hover) setVisible(false)
          }),
        }
        const bubble = visible && typeof label === 'string' && label !== ''
          ? h('span', {
              ref: bubbleRef,
              role: 'tooltip',
              className: 'dsh-tooltip',
              'data-side': side,
              'data-align': align,
              style: { left: 0, top: 0, visibility: 'hidden', ...(maxWidth === undefined ? {} : { maxWidth: 'min(' + maxWidth + 'px, calc(100vw - 24px))' }) },
            }, h('span', { className: 'dsh-tooltip-label' }, label))
          : null
        return h(Fragment, null, cloneElement(anchor, propsForAnchor), bubble)
      }

      return { Tooltip, CSS: TOOLTIP_CSS, placeTooltip }
    }
    const workbenchTooltip = createTooltip(React);
    const Tooltip = workbenchTooltip.Tooltip;
    const tipAnchorStyle = { display: 'inline-flex', minWidth: 0 };
    // Workbench's own controls still declare tooltips as title; route them through the native-styled Tooltip instead of a browser title box.
    const h = (type, props, ...children) => {
      if (typeof type !== 'string' || !props || !Object.prototype.hasOwnProperty.call(props, 'title')) return baseH(type, props, ...children);
      const { title, ...rest } = props;
      const anchor = baseH(type, rest, ...children);
      if (typeof title !== 'string' || title === '') return anchor;
      const wrapped = rest.disabled ? baseH('span', { style: tipAnchorStyle }, anchor) : anchor;
      return baseH(Tooltip, { label: title, side: 'top', align: 'center', delayMs: 250, maxWidth: 320 }, wrapped);
    };

    const STRINGS = {
      zh: {
        panelName: '工作台', title: '工作台', subtitle: '按任务进入常用功能；版本、开关和更新统一管理。',
        check: '检查更新', updateAll: '更新全部', backToWorkbench: '返回工作台', open: '打开', enabled: '已启用', disabled: '已停用',
        installed: '已安装', latest: '已是最新', needsUpdate: '需要更新', update: '一键更新', updating: '更新中…',
        checking: '正在检查并下载更新…', downloading: '正在下载…', unknown: '尚未检查', notInstalled: '未安装', noRelease: '未找到发布版',
        downloadError: '下载失败', error: '检查失败', restart: '已更新，重启生效', refresh: '刷新状态',
        lastChecked: '上次检查', neverChecked: '本次运行尚未检查', installedCount: '已安装', updateCount: '待更新',
        note: '更新来自 GitHub Release；不保留旧版本，也不提供回退。', noItems: '没有受管插件。', working: '处理中…',
        openMissing: '插件尚未安装，请到插件管理安装。', openDisabled: '插件已停用，请到插件管理启用。', notInstalledHint: '请从 GitHub Release 或社区插件市场安装。',
        version: '版本', latestLabel: '最新', sourceDev: '开发链接', sourceRelease: '发布包', errorPrefix: '错误：',
        actionFailed: '操作失败：', toggleFailed: '切换失败：', updateDone: '更新完成。', updateSomeFailed: '部分插件更新失败。',
        install: '安装', installing: '安装中…', installDone: '安装完成。', installFailed: '安装失败：', readyInstall: '可安装',
        activation: '启用状态', partialEnabled: '部分启用', restartPending: '待重启生效', toggleRestart: '已切换，重启 DSH 生效。', healthPartial: '部分启用',
        activationUnknown: '状态未知', activationPending: '待生效', activationStarting: '生效中', activationFailed: '启动失败',
        toggleOverridden: '切换被 profile 中的更高层设置覆盖，未生效。', toggleCancelled: '切换已取消，未生效。',
        readOnlyManagementRequired: '该插件由 Host 管理，不能在 Workbench 中切换。', readOnlyUnaddressable: '该插件无法从 profile 定位，不能在 Workbench 中切换。', readOnlyUnknown: '该插件当前只读，不能在 Workbench 中切换。',
        viewInPluginManager: '在插件管理中查看',
        importTitle: '导入插件', importHint: '把已安装或计划发布的自研插件加入受管目录；填 GitHub 仓库与 Release 前缀后可检查更新。',
        importCandidate: '已安装但未纳管', importFill: '填入', importEmpty: '没有未纳管的已安装插件，可在下方手动填写。',
        importId: '插件 ID', importBundle: '包名', importName: '显示名称', importDesc: '说明', importRepo: 'GitHub 仓库', importPanel: '面板 ID（可选）',
        importTag: 'Tag 前缀', importAsset: '资产前缀', importPrefixHint: '前缀留空时：Tag 用 <id>-v，资产用包名的连字符形式。',
        importSubmit: '导入', importSubmitting: '导入中…', importDone: '插件已导入。可检查更新并安装或启用。', importFailed: '导入失败：',
        navAria: '工作台页面', homeTab: '首页', overviewTab: '运行概览', pluginsTab: '插件管理', appTab: '应用管理', diagnosticsTab: '运行诊断',
        groupCommon: '常用功能', groupCollab: '多模型协作', groupMore: '更多功能', groupOptional: '可选扩展', groupImported: '已导入插件',
        fPersonal: '个性化', fPersonalD: '画像、规则卡、风格预设与最终生效规则。',
        fAnswer: '回答模式', fAnswerD: '讨论（只读）与执行（全工具）。',
        fRd: '研发模式', fRdD: '分级流水线、领域技能、验证与独立验收。',
        fGithub: 'GitHub 交付', fGithubD: 'Issue、分支、PR、检查、合并与 Release。',
        fCompare: '同题对比', fCompareD: '2–4 个模型回答同一个问题并排展示。',
        fAssign: '智能分工', fAssignD: '按任务类型与近期耗时把多行任务分配给模型。',
        fRelay: '接力复核', fRelayD: '后一个模型复核并修订前一个模型的结果。',
        fCascade: '协同推演', fCascadeD: '提案、审查、裁决、异议与可回放轨迹。',
        fEval: '模型评测', fEvalD: '测试集、质量、耗时与成本分析。',
        fHistory: '历史与回放', fHistoryD: '找回推演任务、报告与历史轨迹。',
        fEngines: '引擎与模型', fEnginesD: '各引擎配置、模型选择、会话默认与故障恢复。',
        fDefaults: '会话默认设置', fDefaultsD: '新会话默认模型与协作方式。',
        fPets: '动物办公室', fPetsD: '右栏 2.5D 动物办公室、值班台与会话导航。',
        fSkills: '技能库', fSkillsD: '本地技能的新建、编辑、导入、导出与多来源管理。',
        yes: '是', no: '否',
        overviewTitle: '运行概览', overviewHint: '各插件提供自己的摘要；刷新可重新收集。', refreshOverview: '刷新摘要',
        noSummary: '还没有插件提供运行摘要。', providerError: '摘要读取失败：', generatedAt: '生成于',
        summaryRefresh: '刷新中…', summaryUpdated: '摘要已刷新。', summaryRefreshFailed: '刷新摘要失败：',
        appTitle: '应用管理', appDesc: '管理 DeepSeek Harness 本身；插件版本与开关仍在插件管理。',
        runtimeLabel: 'DSH 运行时', workbenchLabel: 'Workbench', pluginCounts: '插件', lastRefresh: '最近生成',
        appActionsTitle: '桌面应用操作', appActionsNote: '桌面更新与插件更新使用各自原有机制；缺少宿主桥时只说明原因，不伪造按钮。',
        restartTitle: '重启 DeepSeek Harness', restartDescription: '修改需要重启生效的设置后，在这里重新启动。已保存的会话会保留。',
        restartButton: '重启应用', restartBusy: '等待确认…', restarting: '正在重启 DeepSeek Harness…',
        restartRequested: '已请求重启 DeepSeek Harness。', restartCancelled: '已取消重启。', restartBlocked: '当前有更新或安装正在进行，请完成后再试。',
        restartMissing: '当前桌面版本未提供重启入口，可从托盘菜单选择“重启应用与 Host”，或退出后重新打开。', restartWebOnly: '此入口只在 DeepSeek Harness 桌面应用中提供。',
        checkUpdates: '检查应用更新', checkingUpdates: '正在检查更新…', updatesTitle: '检查 DeepSeek Harness 更新',
        updatesDescription: '检查 DSH 本身是否有可用更新。发现更新后，再由你决定是否下载并安装。',
        updatesCheckRequested: '已发起更新检查，结果会显示在桌面更新提示中。', updatesOpened: '已打开桌面更新入口。',
        updatesMissing: '当前桌面版本未提供更新检查入口。', failed: '操作未完成，请稍后重试。',
        diagnosticsTitle: '运行诊断', diagnosticsHint: '先看插件是否已安装、启用和报错，再看运行摘要的来源。',
        diagPlugins: '插件加载状态', diagProviders: '摘要提供方', healthOk: '正常', healthDisabled: '已停用', healthNotInstalled: '未安装', healthError: '有错误',
        noPluginErrors: '没有插件错误。', providerReady: '已提供摘要',
        diagnosticsEmpty: '状态仍在加载，或管理器没有返回任何受管插件。',
      },
      en: {
        panelName: 'Workbench', title: 'Workbench', subtitle: 'Start from the task you need; versions, switches and updates live in one place.',
        check: 'Check updates', updateAll: 'Update all', backToWorkbench: 'Back to Workbench', open: 'Open', enabled: 'Enabled', disabled: 'Disabled',
        installed: 'Installed', latest: 'Up to date', needsUpdate: 'Update available', update: 'Update', updating: 'Updating…',
        checking: 'Checking and downloading updates…', downloading: 'Downloading…', unknown: 'Not checked', notInstalled: 'Not installed', noRelease: 'No release found',
        downloadError: 'Download failed', error: 'Check failed', restart: 'Updated; restart required', refresh: 'Refresh',
        lastChecked: 'Last checked', neverChecked: 'Not checked in this run', installedCount: 'Installed', updateCount: 'Updates',
        note: 'Updates come from GitHub Releases. Old versions are not kept and there is no rollback.', noItems: 'No managed plugins.', working: 'Working…',
        openMissing: 'This plugin is not installed. Install it in plugin management first.', openDisabled: 'This plugin is disabled. Enable it in plugin management first.', notInstalledHint: 'Install it from GitHub Releases or the community market.',
        version: 'Version', latestLabel: 'Latest', sourceDev: 'Dev link', sourceRelease: 'Release package', errorPrefix: 'Error: ',
        actionFailed: 'Action failed: ', toggleFailed: 'Toggle failed: ', updateDone: 'Update complete.', updateSomeFailed: 'Some updates failed.',
        install: 'Install', installing: 'Installing…', installDone: 'Installed.', installFailed: 'Install failed: ', readyInstall: 'Ready to install',
        activation: 'Activation', partialEnabled: 'Partially enabled', restartPending: 'Restart required', toggleRestart: 'Switched; restart DSH to apply.', healthPartial: 'Partially enabled',
        activationUnknown: 'Status unknown', activationPending: 'Pending activation', activationStarting: 'Activation in progress', activationFailed: 'Activation failed',
        toggleOverridden: 'The switch is overridden by a higher-priority profile setting and did not take effect.', toggleCancelled: 'The switch was cancelled and did not take effect.',
        readOnlyManagementRequired: 'This plugin is managed by the Host and cannot be switched in Workbench.', readOnlyUnaddressable: 'This plugin cannot be addressed from the profile and cannot be switched in Workbench.', readOnlyUnknown: 'This plugin is read-only and cannot be switched in Workbench.',
        viewInPluginManager: 'View in Plugin Manager',
        importTitle: 'Import plugin', importHint: 'Add a self-developed plugin to the managed catalog; enter its GitHub repository and Release prefixes to check for updates.',
        importCandidate: 'Installed but unmanaged', importFill: 'Fill', importEmpty: 'No unmanaged installed plugins. Fill in the fields below manually.',
        importId: 'Plugin ID', importBundle: 'Bundle name', importName: 'Display name', importDesc: 'Description', importRepo: 'GitHub repository', importPanel: 'Panel ID (optional)',
        importTag: 'Tag prefix', importAsset: 'Asset prefix', importPrefixHint: 'Leave prefixes blank to derive them from the ID and bundle name.',
        importSubmit: 'Import', importSubmitting: 'Importing…', importDone: 'Plugin imported. Check updates to install or enable it.', importFailed: 'Import failed: ',
        navAria: 'Workbench views', homeTab: 'Home', overviewTab: 'Overview', pluginsTab: 'Plugins', appTab: 'Application', diagnosticsTab: 'Diagnostics',
        groupCommon: 'Frequently used', groupCollab: 'Multi-model collaboration', groupMore: 'More features', groupOptional: 'Optional extension', groupImported: 'Imported plugins',
        fPersonal: 'Personalization', fPersonalD: 'Profile, rule cards, style presets and the effective rule preview.',
        fAnswer: 'Answer mode', fAnswerD: 'Discuss (read-only) and Execute (all tools).',
        fRd: 'Development mode', fRdD: 'Tiered workflow, domain skills, verification and independent review.',
        fGithub: 'GitHub delivery', fGithubD: 'Issue, branch, PR, checks, merge and release.',
        fCompare: 'Compare models', fCompareD: 'Two to four models answer the same prompt side by side.',
        fAssign: 'Assign work', fAssignD: 'Split task lines by type and recent latency across models.',
        fRelay: 'Relay review', fRelayD: 'Each model reviews and revises the previous model answer.',
        fCascade: 'Cascade review', fCascadeD: 'Proposal, review, verdict, dissent and replayable traces.',
        fEval: 'Model evaluation', fEvalD: 'Cases, quality, latency and cost analysis.',
        fHistory: 'History & replay', fHistoryD: 'Find cascade tasks, reports and previous traces.',
        fEngines: 'Engines & models', fEnginesD: 'Engine settings, model choice, session defaults and recovery.',
        fDefaults: 'New-session defaults', fDefaultsD: 'Default model and collaboration mode for new sessions.',
        fPets: 'Work pets', fPetsD: '2.5D animal office, duty console and session navigation in the right sidebar.',
        fSkills: 'Skills', fSkillsD: 'Create, edit, import, export and organize local skills with read-only sources.',
        yes: 'Yes', no: 'No',
        overviewTitle: 'Runtime overview', overviewHint: 'Plugins contribute their own summaries; refresh to collect again.', refreshOverview: 'Refresh summaries',
        noSummary: 'No plugin has contributed a runtime summary yet.', providerError: 'Summary failed: ', generatedAt: 'Generated',
        summaryRefresh: 'Refreshing…', summaryUpdated: 'Summaries refreshed.', summaryRefreshFailed: 'Could not refresh summaries: ',
        appTitle: 'Application', appDesc: 'Manage DeepSeek Harness itself; plugin versions and switches stay in plugin management.',
        runtimeLabel: 'DSH runtime', workbenchLabel: 'Workbench', pluginCounts: 'Plugins', lastRefresh: 'Last generated',
        appActionsTitle: 'Desktop actions', appActionsNote: 'App updates and plugin updates keep their own mechanisms; unavailable host bridges explain why.',
        restartTitle: 'Restart DeepSeek Harness', restartDescription: 'Restart here after changing settings that take effect on launch. Saved sessions are kept.',
        restartButton: 'Restart app', restartBusy: 'Waiting for confirmation…', restarting: 'Restarting DeepSeek Harness…',
        restartRequested: 'Restart requested.', restartCancelled: 'Restart canceled.', restartBlocked: 'An update or installation is in progress. Try again when it finishes.',
        restartMissing: 'This desktop version has no restart entry. Choose “Restart App and Host” from the tray menu, or quit and reopen the app.', restartWebOnly: 'This entry is available in the DeepSeek Harness desktop app.',
        checkUpdates: 'Check app updates', checkingUpdates: 'Checking for updates…', updatesTitle: 'Check DeepSeek Harness updates',
        updatesDescription: 'Check whether DSH itself has an update. You decide whether to download and install it.',
        updatesCheckRequested: 'Update check started. The result appears in the desktop update prompt.', updatesOpened: 'Desktop updates are open.',
        updatesMissing: 'This desktop version has no update check entry.', failed: 'The action did not finish. Try again shortly.',
        diagnosticsTitle: 'Diagnostics', diagnosticsHint: 'First check whether plugins are installed, enabled and reporting errors; then review summary sources.',
        diagPlugins: 'Plugin load state', diagProviders: 'Summary providers', healthOk: 'OK', healthDisabled: 'Disabled', healthNotInstalled: 'Not installed', healthError: 'Error',
        noPluginErrors: 'No plugin errors.', providerReady: 'Summary ready',
        diagnosticsEmpty: 'State is still loading, or the manager returned no managed plugins.',
      },
    };

    const S = {
      page: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: 'calc(var(--dsh-frame-top-clearance, 0px) + 24px) 28px 36px', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
      wrap: { maxWidth: 1040, margin: '0 auto' },
      header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', marginBottom: 16 },
      h1: { margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 650, letterSpacing: '-0.01em' },
      sub: { margin: '6px 0 0', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: '20px' },
      headerActions: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      btn: { border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '7px 12px', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontFamily: 'inherit' },
      btnPrimary: { border: '1px solid var(--dsw-alias-state-business-primary)', borderRadius: 8, padding: '7px 12px', background: 'var(--dsw-alias-state-business-primary)', color: 'var(--dsw-alias-label-on-color)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontWeight: 600, fontFamily: 'inherit' },
      btnQuiet: { border: '1px solid transparent', borderRadius: 8, padding: '7px 10px', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontFamily: 'inherit' },
      nav: { display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid var(--dsw-alias-border-l1)', paddingBottom: 8, marginBottom: 18 },
      tab: { border: '1px solid transparent', borderRadius: 8, padding: '7px 12px', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontFamily: 'inherit' },
      tabActive: { background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', borderColor: 'var(--dsw-alias-border-l2)', fontWeight: 600 },
      summaryRow: { display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', padding: '12px 16px', marginBottom: 16, borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)' },
      stat: { display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' },
      statNum: { fontSize: 20, fontWeight: 650, color: 'var(--dsw-alias-label-primary)' },
      alert: (kind) => ({ margin: '0 0 14px', padding: '10px 12px', borderRadius: 10, fontSize: 13, lineHeight: '20px', border: '1px solid ' + (kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-border-l2)'), background: 'var(--dsw-alias-card-fill)', color: kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)' }),
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(295px, 1fr))', gap: 14 },
      card: { display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderRadius: 14, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', minWidth: 0 },
      cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
      cardTitle: { margin: 0, fontSize: 16, fontWeight: 650, lineHeight: '22px' },
      cardDesc: { margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },
      metaGrid: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '5px 12px', fontSize: 12.5, lineHeight: '18px' },
      metaKey: { color: 'var(--dsw-alias-label-tertiary)' },
      metaVal: { color: 'var(--dsw-alias-label-primary)', textAlign: 'right', overflowWrap: 'anywhere' },
      cardFoot: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 2 },
      spacer: { flex: 1 },
      badge: (tone) => ({ display: 'inline-block', padding: '3px 8px', borderRadius: 999, fontSize: 12, lineHeight: '16px', fontWeight: 550, whiteSpace: 'nowrap', border: '1px solid transparent',
        color: tone === 'ok' ? 'var(--dsw-alias-state-success-primary)' : tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : tone === 'error' ? 'var(--dsw-alias-state-error-primary)' : tone === 'info' ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-label-secondary)',
        background: tone === 'ok' ? 'var(--dsw-alias-state-success-tertiary)' : tone === 'warn' ? 'var(--dsw-alias-state-warn-tertiary)' : tone === 'error' ? 'var(--dsw-alias-state-error-secondary)' : tone === 'info' ? 'var(--dsw-alias-state-business-tertiary)' : 'var(--dsw-alias-bg-layer-1)' }),
      errorText: { margin: 0, fontSize: 12, lineHeight: '17px', color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' },
      footer: { marginTop: 18, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
      sw: { position: 'relative', width: 36, height: 20, padding: 0, borderRadius: 999, border: '1px solid var(--dsw-alias-border-l3)', background: 'var(--dsw-alias-bg-layer-3)', cursor: 'pointer', flex: '0 0 auto' },
      swOn: { background: 'var(--dsw-alias-state-business-primary)', borderColor: 'var(--dsw-alias-state-business-primary)' },
      swKnob: (on) => ({ position: 'absolute', top: 2, left: on ? 18 : 2, width: 14, height: 14, borderRadius: '50%', background: 'var(--dsw-alias-switch-thumb, var(--dsw-alias-label-on-color))', transition: 'left 120ms ease' }),
      spinner: { display: 'inline-block', width: 12, height: 12, borderRadius: '50%', border: '2px solid var(--dsw-alias-border-l3)', borderTopColor: 'var(--dsw-alias-state-business-primary)', verticalAlign: '-2px', marginRight: 6, animation: 'wb-spin 0.8s linear infinite' },
      section: { marginBottom: 24 },
      sectionHead: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
      sectionTitle: { margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 650, color: 'var(--dsw-alias-label-secondary)' },
      feature: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, width: '100%', boxSizing: 'border-box', textAlign: 'left', padding: '12px 14px', borderRadius: 11, border: '1px solid transparent', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', fontFamily: 'inherit' },
      featurePrimary: { padding: '16px', borderRadius: 14, minHeight: 104, gap: 9, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)' },
      featureMuted: { opacity: 0.62 },
      featureHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, width: '100%' },
      featureTitle: { fontSize: 14, lineHeight: '20px', fontWeight: 600 },
      featureTitleLarge: { fontSize: 15, lineHeight: '22px', fontWeight: 650 },
      featureDesc: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      featureTag: { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap' },
      featureIcon: { width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto', borderRadius: 9, color: 'var(--dsw-alias-state-business-primary)', background: 'var(--dsw-alias-state-business-tertiary)' },
      featureIconSmall: { width: 26, height: 26, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto', borderRadius: 8, color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-1)' },
      collabItem: { display: 'flex', alignItems: 'flex-start', gap: 10, width: '100%', boxSizing: 'border-box', padding: '9px 10px', borderRadius: 9, border: '1px solid transparent', background: 'transparent', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' },
      collabBody: { display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, flex: 1 },
      collabDesc: { fontSize: 12, lineHeight: '17px', color: 'var(--dsw-alias-label-secondary)' },
      returnLayer: { position: 'absolute', top: 'calc(var(--dsh-frame-top-clearance, 0px) + 12px)', right: 16, zIndex: 30 },
      returnBtn: { display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 999, padding: '6px 12px', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', fontSize: 12, lineHeight: '18px', fontWeight: 550, fontFamily: 'inherit', whiteSpace: 'nowrap' },
      panel: { padding: '16px', borderRadius: 12, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', marginBottom: 14 },
      row: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, padding: '12px 0', borderBottom: '1px solid var(--dsw-alias-border-l1)' },
      rowTitle: { margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 600 },
      rowDesc: { margin: '3px 0 0', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      kv: { display: 'grid', gridTemplateColumns: 'minmax(120px, auto) 1fr', gap: '6px 14px', fontSize: 13, lineHeight: '20px' },
      kvKey: { color: 'var(--dsw-alias-label-secondary)' },
      kvVal: { color: 'var(--dsw-alias-label-primary)', overflowWrap: 'anywhere' },
      provHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
      provRows: { margin: 0, display: 'grid', gridTemplateColumns: 'minmax(100px, auto) 1fr', gap: '4px 12px', fontSize: 12, lineHeight: '18px' },
      mono: { fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)' },
      importBox: { padding: '12px 16px', marginBottom: 16, borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)' },
      importSummary: { cursor: 'pointer', fontSize: 13, lineHeight: '20px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      importCandidates: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '10px 0 0' },
      importForm: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px 14px', marginTop: 12 },
      importField: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, lineHeight: '18px' },
      input: { width: '100%', boxSizing: 'border-box', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '7px 10px', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 13, lineHeight: '18px' },
    };

    const GROUPS = [
      { key: 'groupCommon', layout: 'primary', items: [
        { key: 'fAnswer', desc: 'fAnswerD', pluginId: 'session-control', panelId: 'session-control', view: 'answer-mode', nav: 'sessionControlNavigation' },
        { key: 'fEngines', desc: 'fEnginesD', pluginId: 'engines', panelId: 'harness-engines' },
      ] },
      { key: 'groupMore', layout: 'compact', items: [
        { key: 'fPersonal', desc: 'fPersonalD', pluginId: 'personalization', panelId: 'personalization', view: 'overview', nav: 'personalizationNavigation' },
        { key: 'fDefaults', desc: 'fDefaultsD', pluginId: 'session-control', panelId: 'session-control', view: 'defaults', nav: 'sessionControlNavigation' },
        { key: 'fRd', desc: 'fRdD', pluginId: 'rd', panelId: 'rd-hub' },
        { key: 'fGithub', desc: 'fGithubD', pluginId: 'github-workflow', action: 'conversation' },
        { key: 'fSkills', desc: 'fSkillsD', pluginId: 'skills', panelId: 'skills-console' },
      ] },
      { key: 'groupCollab', layout: 'collab', items: [
        { key: 'fCompare', desc: 'fCompareD', pluginId: 'game-sim', panelId: 'cascade', view: 'compare', nav: 'collaborationNavigation' },
        { key: 'fAssign', desc: 'fAssignD', pluginId: 'game-sim', panelId: 'cascade', view: 'assign', nav: 'collaborationNavigation' },
        { key: 'fRelay', desc: 'fRelayD', pluginId: 'game-sim', panelId: 'cascade', view: 'relay', nav: 'collaborationNavigation' },
        { key: 'fCascade', desc: 'fCascadeD', pluginId: 'game-sim', panelId: 'cascade', view: 'setup', nav: 'collaborationNavigation' },
        { key: 'fEval', desc: 'fEvalD', pluginId: 'game-sim', panelId: 'cascade', view: 'eval', nav: 'collaborationNavigation' },
        { key: 'fHistory', desc: 'fHistoryD', pluginId: 'game-sim', panelId: 'cascade', view: 'history', nav: 'collaborationNavigation' },
      ] },
      { key: 'groupOptional', layout: 'compact', items: [
        { key: 'fPets', desc: 'fPetsD', pluginId: 'work-pets', rightbar: true },
      ] },
    ];

    const ICONS = {
      fAnswer: ['M4 5h16v11H9l-5 4V5Z', 'M8 9h8', 'M8 12h5'],
      fEngines: ['M8 8h8v8H8z', 'M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'M5 6l2 2', 'M17 16l2 2', 'M19 6l-2 2', 'M7 16l-2 2'],
      fPersonal: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4 21a8 8 0 0 1 16 0'],
      fDefaults: ['M4 6h9', 'M17 6h3', 'M4 12h3', 'M11 12h9', 'M4 18h7', 'M15 18h5', 'M13 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M7 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M11 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
      fRd: ['M5 4h14v16H5z', 'M8 9l2 2 4-4'],
      fGithub: ['M6 4v16', 'M6 8a6 6 0 0 0 6 6h2', 'M16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M18 14v2a4 4 0 0 1-4 4h-2', 'M6 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'],
      fCompare: ['M4 5h6v14H4z', 'M14 5h6v14h-6z'],
      fAssign: ['M4 6h10', 'M4 12h7', 'M4 18h5', 'M17 8l3 3-3 3', 'M14 11h6'],
      fRelay: ['M4 10a6 6 0 0 1 10-4l2 2', 'M16 4v4h-4', 'M20 14a6 6 0 0 1-10 4l-2-2', 'M8 20v-4h4'],
      fCascade: ['M12 4h4v4h-4z', 'M4 16h4v4H4z', 'M16 16h4v4h-4z', 'M14 8v4H6v4', 'M18 12v4'],
      fEval: ['M5 19V9', 'M10 19V5', 'M15 19v-7', 'M20 19V3'],
      fHistory: ['M4 12a8 8 0 1 0 2-5', 'M4 4v4h4', 'M12 8v5l3 2'],
      fPets: ['M12 13c-3 0-6 2-6 5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2c0-3-3-5-6-5Z', 'M5 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M9 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M15 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'],
      fSkills: ['M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z', 'M5 17a2 2 0 0 1 2-2h12', 'M9 8h6'],
      fImported: ['M5 5h5v5H5z', 'M14 5h5v5h-5z', 'M5 14h5v5H5z', 'M14 14h5v5h-5z'],
    };

    const WORKBENCH_CSS = [
      '@keyframes wb-spin{to{transform:rotate(360deg)}}',
      '.wb-btn:hover:not(:disabled){background:var(--dsw-alias-card-fill-hover)}',
      '.wb-btn-primary:hover:not(:disabled){filter:brightness(1.05)}',
      '.wb-feature{transition:background 120ms ease,border-color 120ms ease}',
      '.wb-feature:hover{background:var(--dsw-alias-card-fill-hover);border-color:var(--dsw-alias-border-l2)}',
      '.wb-collab-item:hover{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l1)}',
      '.wb-return-btn:hover{background:var(--dsw-alias-card-fill-hover)}',
      '.wb-btn:focus-visible,.wb-switch:focus-visible,.wb-feature:focus-visible,.wb-collab-item:focus-visible,.wb-return-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}',
      '.wb-primary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}',
      '.wb-feature-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '.wb-single-grid{grid-template-columns:minmax(0,1fr);max-width:520px}',
      '.wb-collab-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 6px}',
      '@media (max-width:760px){.wb-primary-grid,.wb-feature-grid,.wb-collab-grid{grid-template-columns:minmax(0,1fr)}.wb-single-grid{max-width:none}}',
      '@media (prefers-reduced-motion:reduce){.wb-feature{transition:none}}',
    ].join('\n');

    const PROVIDER_LABELS = {
      'personalization': 'fPersonal', 'session-control': 'fAnswer', 'github-workflow': 'fGithub',
      'collaboration': 'fCascade', 'game-sim': 'fCascade', 'rd-suite': 'fRd', 'harness': 'fEngines', 'engines': 'fEngines', 'work-pets': 'fPets', 'skills': 'fSkills', 'skills-console': 'fSkills',
    };

    const clientSummaryProviders = new Map();
    const clientSummaryRegistry = {
      register(id, read) {
        if (typeof id !== 'string' || !id || typeof read !== 'function') throw new TypeError('summary provider requires an id and a read function');
        clientSummaryProviders.set(id, read);
        return () => { if (clientSummaryProviders.get(id) === read) clientSummaryProviders.delete(id); };
      },
      async collect() {
        const rows = await Promise.all([...clientSummaryProviders].map(async ([id, read]) => {
          try { return { id, ok: true, data: (await read()) ?? null }; }
          catch (error) { return { id, ok: false, error: error instanceof Error ? error.message : String(error) }; }
        }));
        return rows.sort((a, b) => a.id.localeCompare(b.id));
      },
    };

    async function mergeOverview(hostOverview) {
      let clientRows = [];
      try { clientRows = await clientSummaryRegistry.collect(); } catch (error) { void error; }
      const providers = Array.isArray(hostOverview?.providers) ? hostOverview.providers : [];
      const merged = new Map(providers.map(provider => [provider.id, provider]));
      for (const row of clientRows) if (!merged.has(row.id)) merged.set(row.id, row);
      return { ...(hostOverview ?? {}), providers: [...merged.values()].sort((a, b) => String(a.id).localeCompare(String(b.id))) };
    }

    function PanelIcon(props) {
      const size = props && props.size ? props.size : 18;
      const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('path', { d: 'M17 13.5v7M13.5 17h7', ...stroke }));
    }

    function FeatureIcon(props) {
      const paths = ICONS[props.name] || ICONS.fCompare;
      const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
      return h('svg', { width: props.size || 18, height: props.size || 18, viewBox: '0 0 24 24', 'aria-hidden': true, style: { display: 'block' } },
        paths.map((d, index) => h('path', { key: index, d, ...stroke })));
    }

    function getSidebarRightService(ctx = pageContext) {
      try {
        if (!ctx) return null;
        return typeof ctx.get === 'function' ? ctx.get('sidebarRight') : ctx.sidebarRight;
      } catch { return null; }
    }

    function readRightbarSnapshot(sidebarRight) {
      if (!sidebarRight || typeof sidebarRight.isExpanded !== 'function' || typeof sidebarRight.active !== 'function') return null;
      try {
        if (sidebarRight.isExpanded() !== true) return null;
        const tab = sidebarRight.active();
        if (!tab || typeof tab.kind !== 'string' || tab.kind === '') return null;
        let sessionId = null;
        try {
          const mounted = sidebarRight.mounted;
          const value = mounted && typeof mounted.getSnapshot === 'function' ? mounted.getSnapshot() : null;
          if (typeof value === 'string' && value !== '') sessionId = value;
        } catch {}
        return { kind: tab.kind, tabId: typeof tab.id === 'string' && tab.id !== '' ? tab.id : null, sessionId };
      } catch { return null; }
    }

    function rightbarTargetActive(sidebarRight, state) {
      if (!state || state.kind !== 'rightbar') return false;
      const current = readRightbarSnapshot(sidebarRight);
      if (current === null || current.kind !== state.target) return false;
      if (state.tabId && current.tabId !== state.tabId) return false;
      if (state.sessionId && current.sessionId !== state.sessionId) return false;
      return true;
    }

    const workbenchMemory = { view: 'home', scrollTop: 0 };
    const returnStore = {
      snapshot: { target: null, view: 'home', scrollTop: 0 },
      listeners: new Set(),
      subscribe(listener) {
        returnStore.listeners.add(listener);
        return () => { returnStore.listeners.delete(listener) };
      },
      getSnapshot() { return returnStore.snapshot },
      emit() {
        for (const listener of [...returnStore.listeners]) { try { listener() } catch {} }
      },
      arm(target, view, scrollTop) {
        if (typeof target !== 'string' || !target || target === PANEL_ID) return;
        returnStore.snapshot = { target, view, scrollTop };
        returnStore.emit();
      },
      armRightbar(target, tabId, sessionId, view, scrollTop) {
        if (typeof target !== 'string' || !target) return;
        returnStore.snapshot = {
          target, kind: 'rightbar',
          tabId: typeof tabId === 'string' && tabId !== '' ? tabId : null,
          sessionId: typeof sessionId === 'string' && sessionId !== '' ? sessionId : null,
          view, scrollTop,
        };
        returnStore.emit();
      },
      clear() {
        if (returnStore.snapshot.target === null) return;
        returnStore.snapshot = { target: null, view: 'home', scrollTop: 0 };
        returnStore.emit();
      },
      // A manual jump away from the opened target ends the workbench return flow.
      sync(activePanelId, rightbarActive) {
        const state = returnStore.snapshot;
        if (state.target === null) return;
        if (state.kind === 'rightbar') {
          if (activePanelId !== null || rightbarActive !== true) returnStore.clear();
          return;
        }
        if (activePanelId === null || activePanelId === PANEL_ID || activePanelId !== state.target) returnStore.clear();
      },
    };

    function ReturnToWorkbench({ t, usePanelInfo }) {
      const state = useSyncExternalStore(returnStore.subscribe, returnStore.getSnapshot, returnStore.getSnapshot);
      const activePanelId = typeof usePanelInfo === 'function' ? usePanelInfo(info => info.activePanelId) : null;
      const sidebarRight = getSidebarRightService();
      const rightbarActive = state.kind === 'rightbar' && rightbarTargetActive(sidebarRight, state);
      useEffect(() => { returnStore.sync(activePanelId, state.kind === 'rightbar' ? rightbarActive : undefined) }, [activePanelId, state.kind, state.target, state.tabId, state.sessionId, rightbarActive]);
      useEffect(() => {
        if (state.kind !== 'rightbar' || activePanelId !== null) return undefined;
        const check = () => { returnStore.sync(activePanelId, rightbarTargetActive(getSidebarRightService(), returnStore.getSnapshot())); };
        const offs = [];
        const service = getSidebarRightService();
        for (const observable of [service?.mounted, service?.openTabs]) {
          if (!observable || typeof observable.subscribe !== 'function') continue;
          try { const off = observable.subscribe(check); if (typeof off === 'function') offs.push(off); } catch {}
        }
        // Host observables cover session/membership changes; active/expanded has no public event in 0.3.0-rc.3.
        const timer = setInterval(check, 200);
        check();
        return () => {
          for (const off of offs) { try { off() } catch {} }
          clearInterval(timer);
        };
      }, [activePanelId, state.kind, state.target, state.tabId, state.sessionId]);
      if (state.target === null) return null;
      if (state.kind === 'rightbar') {
        if (activePanelId !== null || !rightbarActive) return null;
      } else if (activePanelId !== state.target) return null;
      const tr = typeof t === 'function' ? t : (pageContext && pageContext.__t) || ((key) => key);
      const back = () => {
        if (state.kind === 'rightbar' && !rightbarTargetActive(getSidebarRightService(), state)) { returnStore.clear(); return; }
        workbenchMemory.view = state.view;
        workbenchMemory.scrollTop = state.scrollTop;
        returnStore.clear();
        try { pageContext?.layout?.selectPanel?.(PANEL_ID) } catch {}
      };
      return h('div', { style: S.returnLayer },
        h('button', { type: 'button', className: 'wb-return-btn', style: S.returnBtn, title: tr('backToWorkbench'), 'aria-label': tr('backToWorkbench'), onClick: back }, '← ' + tr('backToWorkbench')));
    }

    function statusInfo(item, busy) {
      const s = item.status;
      if (busy === 'check') return { tone: 'info', key: 'checking' };
      if (s === 'latest') return { tone: 'ok', key: 'latest' };
      if (s === 'ready') return { tone: 'warn', key: 'needsUpdate' };
      if (s === 'downloading') return { tone: 'info', key: 'downloading' };
      if (s === 'outdated') return { tone: 'warn', key: 'needsUpdate' };
      if (s === 'updating') return { tone: 'info', key: 'updating' };
      if (s === 'installing') return { tone: 'info', key: 'installing' };
      if (s === 'ready-to-install') return { tone: 'info', key: 'readyInstall' };
      if (s === 'restart-required') return { tone: 'info', key: 'restart' };
      if (s === 'not-installed') return { tone: 'muted', key: 'notInstalled' };
      if (s === 'download-error') return { tone: 'error', key: 'downloadError' };
      if (s === 'error') return { tone: 'error', key: 'error' };
      if (s === 'unknown') return { tone: 'muted', key: 'unknown' };
      return { tone: 'muted', key: 'unknown' };
    }

    function activationInfo(item, t) {
      if (!item.installed) return { tone: 'muted', label: t('notInstalled') };
      if (item.error) return { tone: 'error', label: t('healthError') };
      if (item.pendingRestart) return { tone: 'info', label: t('restartPending') };
      if (item.stateUnknown) return { tone: 'muted', label: t('activationUnknown') };
      if (item.activationPhase === 'starting') return { tone: 'info', label: t('activationStarting') };
      if (item.activationPhase === 'pending') return { tone: 'info', label: t('activationPending') };
      if (item.activationPhase === 'failed') return { tone: 'error', label: t('activationFailed') };
      if (item.partial) {
        const runningRowCount = typeof item.activeRowCount === 'number' ? item.activeRowCount : item.enabledRowCount;
        return { tone: 'warn', label: t('partialEnabled') + ' (' + runningRowCount + '/' + item.rowCount + ')' };
      }
      if (item.enabled) return { tone: 'ok', label: t('enabled') };
      return { tone: 'muted', label: t('disabled') };
    }
    function healthLabel(item, t) {
      if (item.health === 'ok') return t('healthOk');
      if (item.health === 'disabled') return t('healthDisabled');
      if (item.health === 'partial') return t('healthPartial');
      if (item.health === 'pending') return t('activationPending');
      if (item.health === 'starting') return t('activationStarting');
      if (item.health === 'failed') return t('activationFailed');
      if (item.health === 'unknown') return t('activationUnknown');
      if (item.health === 'not-installed') return t('healthNotInstalled');
      return t('healthError');
    }
    function readOnlyReasonText(reason, t) {
      if (reason === 'management-required') return t('readOnlyManagementRequired');
      if (reason === 'unaddressable') return t('readOnlyUnaddressable');
      return t('readOnlyUnknown');
    }
    function needsPluginManager(item) {
      return Boolean(item && (item.partial || item.stateUnknown || item.error || item.readOnlyReason
        || item.activationPhase === 'pending' || item.activationPhase === 'starting' || item.activationPhase === 'failed'));
    }
    function pluginNavigationOf(ctx) {
      try {
        const service = ctx && typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : (ctx ? ctx.pluginNavigation : undefined);
        return service !== null && service !== undefined && typeof service.openBundle === 'function' ? service : null;
      } catch { return null; }
    }

    function canOpenItem(item) {
      return Boolean(item && item.installed && item.enabled && (item.panelId || item.rightbar || item.action === 'conversation'));
    }
    function unavailableKey(item) {
      return item !== null && item !== undefined && item.installed === true ? 'openDisabled' : 'openMissing';
    }

    function readDesktopHost() {
      try {
        const host = globalThis.dshDesktop;
        return host !== null && typeof host === 'object' ? host : null;
      } catch {
        return null;
      }
    }

    function hasRestart(host) {
      return host !== null && host !== undefined && typeof host.lifecycle?.restart === 'function';
    }

    function hasUpdateCheck(host) {
      if (host === null || host === undefined) return false;
      return typeof host.updates?.check === 'function' || typeof host.updates?.open === 'function';
    }

    function DesktopActions({ t }) {
      const host = readDesktopHost();
      const restartReady = hasRestart(host);
      const updatesReady = hasUpdateCheck(host);
      const [busy, setBusy] = useState('');
      const [notice, setNotice] = useState(null);
      const restart = async () => {
        if (!restartReady || busy) return;
        setBusy('restart'); setNotice(null);
        try {
          const result = await host.lifecycle.restart();
          if (result === 'restarting') setNotice({ tone: 'info', text: t('restarting') });
          else if (result === 'cancelled') setNotice({ tone: 'info', text: t('restartCancelled') });
          else if (result === 'blocked') setNotice({ tone: 'warn', text: t('restartBlocked') });
          else setNotice({ tone: 'error', text: t('failed') });
        } catch { setNotice({ tone: 'error', text: t('failed') }); }
        finally { setBusy(''); }
      };
      const checkUpdates = async () => {
        if (!updatesReady || busy) return;
        setBusy('updates'); setNotice(null);
        try {
          if (typeof host.updates.check === 'function') { await host.updates.check(); setNotice({ tone: 'info', text: t('updatesCheckRequested') }); }
          else { await host.updates.open(); setNotice({ tone: 'info', text: t('updatesOpened') }); }
        } catch { setNotice({ tone: 'error', text: t('failed') }); }
        finally { setBusy(''); }
      };
      const restartHint = restartReady ? '' : (host === null ? t('restartWebOnly') : t('restartMissing'));
      const updatesHint = updatesReady ? '' : t('updatesMissing');
      return h('div', { style: S.panel },
        h('h2', { style: S.sectionTitle }, t('appActionsTitle')),
        h('p', { style: S.cardDesc }, t('appActionsNote')),
        notice ? h('p', { role: notice.tone === 'error' ? 'alert' : 'status', style: S.alert(notice.tone === 'error' ? 'error' : 'info') }, notice.text) : null,
        h('div', { style: S.row },
          h('div', { style: { minWidth: 0 } }, h('h3', { style: S.rowTitle }, t('restartTitle')), h('p', { style: S.rowDesc }, t('restartDescription')), restartHint ? h('p', { style: S.rowDesc }, restartHint) : null),
          h('button', { type: 'button', className: 'wb-btn', style: { ...S.btn, opacity: restartReady ? 1 : 0.5 }, disabled: !restartReady || Boolean(busy), onClick: restart }, busy === 'restart' ? t('restartBusy') : t('restartButton'))),
        h('div', { style: { ...S.row, borderBottom: 'none' } },
          h('div', { style: { minWidth: 0 } }, h('h3', { style: S.rowTitle }, t('updatesTitle')), h('p', { style: S.rowDesc }, t('updatesDescription')), updatesHint ? h('p', { style: S.rowDesc }, updatesHint) : null),
          h('button', { type: 'button', className: 'wb-btn', style: { ...S.btn, opacity: updatesReady ? 1 : 0.5 }, disabled: !updatesReady || Boolean(busy), onClick: checkUpdates }, busy === 'updates' ? t('checkingUpdates') : t('checkUpdates'))));
    }

    function formatSummaryValue(value, t) {
      if (typeof value === 'boolean') return value ? t('yes') : t('no');
      if (typeof value === 'number') return String(value);
      if (typeof value === 'string') return value.length > 160 ? value.slice(0, 157) + '…' : value;
      if (Array.isArray(value)) return String(value.length);
      return '';
    }

    function summaryRows(data, t) {
      if (data === null || data === undefined) return [];
      if (typeof data !== 'object') return [['', formatSummaryValue(data, t)]];
      if (Array.isArray(data)) return [['', formatSummaryValue(data, t) + ' 项']];
      const rows = [];
      if (typeof data.headline === 'string') rows.push(['', data.headline]);
      for (const [key, value] of Object.entries(data)) {
        if (key === 'headline' || key === 'id' || key === 'title' || key === 'version') continue;
        if (value === null || ['string', 'number', 'boolean'].includes(typeof value) || Array.isArray(value)) {
          const formatted = formatSummaryValue(value, t);
          if (formatted !== '') rows.push([key, formatted]);
        }
        if (rows.length >= 8) break;
      }
      return rows;
    }

    function useWorkbench(ctx, t, pageRef) {
      const [data, setData] = useState(null);
      const [overview, setOverview] = useState(null);
      const [overviewError, setOverviewError] = useState('');
      const [overviewLoading, setOverviewLoading] = useState(false);
      const [view, setViewState] = useState(() => workbenchMemory.view || 'home');
      const [loading, setLoading] = useState(true);
      const [busy, setBusy] = useState('');
      const [notice, setNotice] = useState('');
      const [fatal, setFatal] = useState('');
      const aliveRef = useRef(true);
      const bootRef = useRef(false);

      const setView = useCallback((next) => {
        workbenchMemory.view = next;
        setViewState(next);
      }, []);

      const rememberScroll = useCallback(() => {
        const scroller = pageRef && pageRef.current;
        if (scroller) workbenchMemory.scrollTop = scroller.scrollTop;
      }, [pageRef]);

      const call = useCallback(async (path, options) => {
        const res = await fetch(API + path, { credentials: 'same-origin', method: options?.method || 'GET', headers: options?.body ? { 'content-type': 'application/json' } : undefined, body: options?.body ? JSON.stringify(options.body) : undefined });
        let json = null;
        try { json = await res.json() } catch {}
        if (!res.ok || !json || json.ok !== true) throw new Error((json && json.error && json.error.message) || ('HTTP ' + res.status));
        return json.data;
      }, []);

      const refreshState = useCallback(async () => {
        const next = await call('/state');
        if (aliveRef.current) { setData(next); setLoading(false); setFatal(''); }
        return next;
      }, [call]);

      const loadOverview = useCallback(async () => {
        if (!aliveRef.current) return;
        setOverviewLoading(true);
        try {
          const next = await mergeOverview(await call('/overview'));
          if (aliveRef.current) { setOverview(next); setOverviewError(''); }
        } catch (error) {
          if (aliveRef.current) setOverviewError(error instanceof Error ? error.message : String(error));
        } finally {
          if (aliveRef.current) setOverviewLoading(false);
        }
      }, [call]);

      const check = useCallback(async () => {
        setBusy('check'); setNotice('');
        try {
          const next = await call('/check', { method: 'POST', body: {} });
          if (!aliveRef.current) return;
          setData(next);
          if (next.error) setNotice(t('actionFailed') + next.error);
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy(''); }
      }, [call, t]);

      useEffect(() => {
        aliveRef.current = true;
        if (bootRef.current) return () => { aliveRef.current = false };
        bootRef.current = true;
        (async () => {
          try {
            const first = await refreshState();
            if (!aliveRef.current) return;
            void loadOverview();
            const age = first.checkedAt ? Date.now() - new Date(first.checkedAt).getTime() : Infinity;
            if (!first.checkedAt || age > 300000) await check();
          } catch (error) {
            if (aliveRef.current) { setLoading(false); setFatal(error instanceof Error ? error.message : String(error)) }
          }
        })();
        return () => { aliveRef.current = false };
      }, [check, loadOverview, refreshState]);

      useEffect(() => {
        if (!ctx?.remote || typeof ctx.remote.$on !== 'function') return undefined;
        let disposed = false;
        let timer = null;
        const refresh = () => {
          if (disposed) return;
          void Promise.all([refreshState().catch(() => {}), loadOverview()]);
        };
        const schedule = () => {
          if (disposed || timer !== null) return;
          timer = setTimeout(() => {
            timer = null;
            refresh();
          }, 100);
        };
        let offChanged = () => {};
        let offReset = () => {};
        try { offChanged = ctx.remote.$on('plugin-manager/changed', schedule) || offChanged; } catch {}
        try { if (typeof ctx.on === 'function') offReset = ctx.on('connection/reset', schedule) || offReset; } catch {}
        return () => {
          disposed = true;
          if (timer !== null) clearTimeout(timer);
          try { offChanged() } catch {}
          try { offReset() } catch {}
        };
      }, [ctx, refreshState, loadOverview]);

      const updateOne = useCallback(async (id) => {
        setBusy('update:' + id); setNotice('');
        try {
          const out = await call('/update', { method: 'POST', body: { id } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('actionFailed') + failed.map(item => item.message).join('；') : t('updateDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy(''); }
      }, [call, t]);

      const updateAll = useCallback(async () => {
        setBusy('update:all'); setNotice('');
        try {
          const out = await call('/update', { method: 'POST', body: { all: true } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('updateSomeFailed') + ' ' + failed.map(item => item.id + ': ' + item.message).join('；') : t('updateDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy(''); }
      }, [call, t]);

      const toggle = useCallback(async (item, enabled) => {
        setBusy('toggle:' + item.id); setNotice('');
        try {
          const out = await call('/toggle', { method: 'POST', body: { id: item.id, enabled } });
          if (out && out.state && aliveRef.current) setData(out.state);
          if (aliveRef.current) {
            const application = out?.application || out?.result?.application;
            if (application === 'overridden') setNotice(t('toggleOverridden'));
            else if (application === 'cancelled') setNotice(t('toggleCancelled'));
            else if (out && out.ok === false) setNotice(t('toggleFailed') + (out.message || out.error || ''));
            else if (application === 'restart-required') setNotice(t('toggleRestart'));
          }
        } catch (error) { if (aliveRef.current) setNotice(t('toggleFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy(''); }
      }, [call, t]);

      const install = useCallback(async (id) => {
        setBusy('install:' + id); setNotice('');
        try {
          const out = await call('/install', { method: 'POST', body: { id } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('installFailed') + failed.map(item => item.message).join('；') : t('installDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('installFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy(''); }
      }, [call, t]);

      const importPlugin = useCallback(async (fields) => {
        setBusy('import'); setNotice('');
        try {
          const out = await call('/import', { method: 'POST', body: fields });
          if (out && out.state && aliveRef.current) setData(out.state);
          else await refreshState();
          if (aliveRef.current) setNotice(t('importDone'));
          return true;
        } catch (error) {
          if (aliveRef.current) setNotice(t('importFailed') + (error instanceof Error ? error.message : String(error)));
          return false;
        } finally { if (aliveRef.current) setBusy(''); }
      }, [call, refreshState, t]);

      const openItem = useCallback(async (item) => {
        if (!item.installed || !item.enabled) { setNotice(t(unavailableKey(item))); return }
        const layout = ctx.layout;
        if (!layout) { setNotice(t('actionFailed') + 'layout service unavailable'); return }
        if (item.action === 'conversation') {
          try { layout.selectPanel(null) }
          catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
          return;
        }
        if (item.panelId) {
          try {
            const origin = view;
            rememberScroll();
            layout.selectPanel(item.panelId);
            returnStore.arm(item.panelId, origin, workbenchMemory.scrollTop);
          } catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        }
        else if (item.rightbar) {
          const sidebarRight = getSidebarRightService(ctx);
          if (!sidebarRight || typeof sidebarRight.openTab !== 'function' || !item.rightbarTabKind) { setNotice(t('actionFailed') + 'sidebar right service unavailable'); return }
          try {
            const origin = view;
            rememberScroll();
            layout.selectPanel(null);
            sidebarRight.openTab(item.rightbarTabKind);
            const current = readRightbarSnapshot(sidebarRight);
            if (current && current.kind === item.rightbarTabKind) {
              returnStore.armRightbar(item.rightbarTabKind, current.tabId, current.sessionId, origin, workbenchMemory.scrollTop);
            }
          }
          catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        }
      }, [ctx, t, view, rememberScroll]);

      const openFeature = useCallback((feature) => {
        const items = data?.items || [];
        const item = items.find(entry => entry.id === feature.pluginId) || null;
        if (!item || !item.installed || !item.enabled) { setNotice(t(unavailableKey(item))); setView('plugins'); return }
        if (feature.action === 'conversation' || item.action === 'conversation') { openItem(item); return; }
        if (feature.rightbar) { openItem(item); return; }
        if (!feature.panelId) { setNotice(t('failed')); return; }
        const layout = ctx.layout;
        if (!layout || typeof layout.selectPanel !== 'function') { setNotice(t('actionFailed') + 'layout service unavailable'); return; }
        try {
          const origin = view;
          rememberScroll();
          layout.selectPanel(feature.panelId);
          returnStore.arm(feature.panelId, origin, workbenchMemory.scrollTop);
        } catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))); return; }
        if (feature.nav) {
          let navigation;
          try { navigation = typeof ctx.get === 'function' ? ctx.get(feature.nav) : ctx[feature.nav] } catch {}
          if (navigation && typeof navigation.open === 'function') {
            try { navigation.open(feature.view) } catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
          }
        }
      }, [ctx, data, openItem, t, view, rememberScroll]);

      const refreshOverview = useCallback(async () => {
        setNotice(''); setOverviewLoading(true);
        try {
          const next = await mergeOverview(await call('/overview'));
          if (aliveRef.current) { setOverview(next); setOverviewError(''); setNotice(t('summaryUpdated')); }
        } catch (error) {
          if (aliveRef.current) {
            const message = error instanceof Error ? error.message : String(error);
            setOverviewError(message); setNotice(t('summaryRefreshFailed') + message);
          }
        } finally { if (aliveRef.current) setOverviewLoading(false); }
      }, [call, t]);

      return { data, overview, overviewError, overviewLoading, view, setView, loading, busy, notice, fatal, setNotice, loadOverview, refreshOverview, check, updateOne, updateAll, toggle, install, importPlugin, openItem, openFeature };
    }

    function WorkbenchPage() {
      const ctx = pageContext;
      const t = ctx.__t;
      const pageRef = useRef(null);
      const importFormRef = useRef(null);
      const wb = useWorkbench(ctx, t, pageRef);
      const { data, overview, overviewError, overviewLoading, view, setView, loading, busy, notice, fatal } = wb;
      const items = data?.items || [];
      const installedCount = items.filter(item => item.installed).length;
      const enabledCount = items.filter(item => item.installed && item.enabled).length;
      const pendingItems = items.filter(item => item.needsUpdate && item.status !== 'restart-required');
      const readyCount = pendingItems.filter(item => item.downloaded).length;
      const updatableCount = pendingItems.length;
      const providers = overview?.providers || [];
      const generated = overview?.generatedAt ? new Date(overview.generatedAt).toLocaleString() : '—';
      const noticeIsError = notice.startsWith(t('actionFailed')) || notice.startsWith(t('toggleFailed')) || notice.startsWith(t('installFailed')) || notice.startsWith(t('importFailed')) || notice.startsWith(t('toggleOverridden'));

      useEffect(() => {
        if (loading || fatal) return;
        const scroller = pageRef.current;
        if (scroller) scroller.scrollTop = workbenchMemory.scrollTop;
      }, [loading, fatal]);

      if (loading && !data) return h('div', { style: S.page }, h('div', { style: S.wrap }, h('p', { style: S.sub }, t('checking'))));
      if (fatal) return h('div', { style: S.page }, h('div', { style: S.wrap }, h('h1', { style: S.h1 }, t('title')), h('p', { style: S.alert('error') }, t('errorPrefix') + fatal)));

      function itemFor(pluginId) { return items.find(entry => entry.id === pluginId) || null; }

      function featureButton(feature, primary) {
        const item = itemFor(feature.pluginId);
        const ready = Boolean(item?.installed && item?.enabled);
        const style = primary ? { ...S.feature, ...S.featurePrimary } : S.feature;
        return h('button', {
          key: feature.key, type: 'button', className: 'wb-feature', style: ready ? style : { ...style, ...S.featureMuted },
          onClick: () => wb.openFeature(feature), title: ready ? t(feature.key) : t(unavailableKey(item)),
        },
        h('span', { style: S.featureHead },
          h('span', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
            h('span', { style: primary ? S.featureIcon : S.featureIconSmall }, h(FeatureIcon, { name: feature.key, size: primary ? 18 : 15 })),
            h('span', { style: primary ? S.featureTitleLarge : S.featureTitle }, t(feature.key))),
          !ready ? h('span', { style: S.badge('muted') }, t(item?.installed ? 'disabled' : 'notInstalled')) : null),
        h('span', { style: S.featureDesc }, t(feature.desc)));
      }

      function collabButton(feature) {
        const item = itemFor(feature.pluginId);
        const ready = Boolean(item?.installed && item?.enabled);
        return h('button', {
          key: feature.key, type: 'button', className: 'wb-collab-item',
          style: ready ? S.collabItem : { ...S.collabItem, ...S.featureMuted },
          onClick: () => wb.openFeature(feature), title: ready ? t(feature.key) : t(unavailableKey(item)),
        },
        h('span', { style: S.featureIconSmall }, h(FeatureIcon, { name: feature.key, size: 15 })),
        h('span', { style: S.collabBody }, h('span', { style: S.featureTitle }, t(feature.key)), h('span', { style: S.collabDesc }, t(feature.desc))),
        !ready ? h('span', { style: S.badge('muted') }, t(item?.installed ? 'disabled' : 'notInstalled')) : null);
      }

      function homeView() {
        const importedItems = items.filter(item => item.imported === true && (item.panelId || item.rightbar || item.action === 'conversation'));
        return h(React.Fragment, null,
          h('div', { style: S.summaryRow },
            h('div', { style: S.stat }, h('span', { style: S.statNum }, enabledCount + '/' + items.length), h('span', null, t('enabled'))),
            h('div', { style: S.stat }, h('span', { style: { ...S.statNum, color: updatableCount ? 'var(--dsw-alias-state-warn-primary)' : undefined } }, updatableCount), h('span', null, t('updateCount')))),
          GROUPS.map(group => h('section', { key: group.key, style: S.section, 'aria-label': t(group.key) },
            h('h2', { style: { ...S.sectionTitle, marginBottom: 10 } }, t(group.key)),
            group.layout === 'collab'
              ? h('div', { style: S.panel }, h('div', { className: 'wb-collab-grid' }, group.items.map(collabButton)))
              : h('div', { className: group.layout === 'primary' ? 'wb-primary-grid' : (group.items.length === 1 ? 'wb-feature-grid wb-single-grid' : 'wb-feature-grid') },
                group.items.map(feature => featureButton(feature, group.layout === 'primary'))))),
          importedItems.length === 0 ? null : h('section', { key: 'imported-plugins', style: S.section, 'aria-label': t('groupImported') },
            h('h2', { style: { ...S.sectionTitle, marginBottom: 10 } }, t('groupImported')),
            h('div', { className: 'wb-feature-grid' }, importedItems.map(item => {
              const ready = item.installed === true && item.enabled === true;
              return h('button', {
                key: 'imported-' + item.id, type: 'button', className: 'wb-feature',
                style: ready ? S.feature : { ...S.feature, ...S.featureMuted },
                onClick: () => wb.openItem(item), title: ready ? item.title : t(unavailableKey(item)),
              },
                h('span', { style: S.featureHead },
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
                    h('span', { style: S.featureIconSmall }, h(FeatureIcon, { name: 'fImported', size: 15 })),
                    h('span', { style: S.featureTitle }, item.title)),
                  !ready ? h('span', { style: S.badge('muted') }, t(item.installed ? 'disabled' : 'notInstalled')) : null),
                h('span', { style: S.featureDesc }, item.description || ''));
            }))));
      }

      function overviewView() {
        return h('div', null,
          h('div', { style: S.sectionHead }, h('div', null, h('h2', { style: S.sectionTitle }, t('overviewTitle')), h('p', { style: S.sub }, t('overviewHint'))),
            h('button', { type: 'button', className: 'wb-btn', style: S.btn, disabled: overviewLoading, onClick: wb.refreshOverview }, overviewLoading ? t('summaryRefresh') : t('refreshOverview'))),
          overviewError ? h('p', { role: 'alert', style: S.alert('error') }, t('providerError') + overviewError) : null,
          h('div', { style: S.summaryRow },
            h('div', { style: S.stat }, h('span', { style: S.statNum }, installedCount), h('span', null, t('installedCount'))),
            h('div', { style: S.stat }, h('span', { style: S.statNum }, enabledCount), h('span', null, t('enabled')), h('span', null, '· ' + t('updateCount') + ' ' + updatableCount)),
            h('div', { style: S.stat }, h('span', { style: S.statNum }, providers.length), h('span', null, t('diagProviders'))),
            h('div', { style: S.spacer }),
            h('div', { style: S.stat, title: generated }, t('generatedAt') + '：' + generated)),
          providers.length === 0 ? h('div', { style: S.panel }, h('p', { style: S.cardDesc }, overviewLoading ? t('working') : t('noSummary'))) :
            h('div', { style: S.grid }, providers.map(provider => {
              const label = PROVIDER_LABELS[provider.id] ? t(PROVIDER_LABELS[provider.id]) : provider.id;
              const rows = provider.ok ? summaryRows(provider.data, t) : [];
              return h('article', { key: provider.id, style: S.card },
                h('div', { style: S.provHead }, h('h3', { style: S.cardTitle }, label), !provider.ok ? h('span', { style: S.badge('error') }, t('healthError')) : null),
                !provider.ok ? h('p', { style: S.errorText }, t('providerError') + provider.error) : null,
                rows.length ? h('div', { style: S.provRows }, rows.flatMap((row, index) => [h('span', { key: 'k' + index, style: S.metaKey }, row[0] || '—'), h('span', { key: 'v' + index, style: S.metaVal }, row[1])])) :
                  h('p', { style: S.cardDesc }, provider.ok ? '—' : ''));
            })));
      }

      function fillImportCandidate(candidate) {
        const form = importFormRef.current;
        if (!form) return;
        const set = (name, value) => { const field = form.elements.namedItem(name); if (field && 'value' in field) field.value = value == null ? '' : value; };
        set('id', candidate.suggestedId || '');
        set('bundleName', candidate.bundleName || '');
        set('title', candidate.title || '');
        set('description', candidate.description || '');
        set('tagPrefix', candidate.suggestedTagPrefix || '');
        set('assetPrefix', candidate.suggestedAssetPrefix || '');
        const repo = form.elements.namedItem('repository');
        if (repo && typeof repo.focus === 'function') repo.focus();
      }

      function importPanel() {
        const importable = Array.isArray(data?.importable) ? data.importable : [];
        const field = (name, label, extra) => h('label', { style: S.importField }, h('span', { style: S.metaKey }, label),
          h('input', { name, style: S.input, autoComplete: 'off', ...extra }));
        return h('details', { style: S.importBox },
          h('summary', { style: S.importSummary }, t('importTitle')),
          h('p', { style: S.rowDesc }, t('importHint')),
          h('div', { style: S.importCandidates },
            h('span', { style: S.metaKey }, t('importCandidate') + '：'),
            importable.length === 0 ? h('span', { style: S.rowDesc }, t('importEmpty')) : importable.map(candidate =>
              h('button', { key: candidate.bundleName, type: 'button', style: S.btn, disabled: Boolean(busy), onClick: () => fillImportCandidate(candidate), title: candidate.bundleName },
                t('importFill') + ' ' + candidate.title))),
          h('form', { ref: importFormRef, style: S.importForm, onSubmit: async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = Object.fromEntries(new FormData(form).entries());
            const ok = await wb.importPlugin({
              id: values.id, bundleName: values.bundleName, title: values.title, description: values.description,
              repository: values.repository, tagPrefix: values.tagPrefix, assetPrefix: values.assetPrefix, panelId: values.panelId,
            });
            if (ok) form.reset();
          } },
            field('id', t('importId'), { placeholder: 'skills' }),
            field('bundleName', t('importBundle'), { placeholder: '@local/dsh-skills-console', required: true }),
            field('title', t('importName'), { required: true }),
            field('repository', t('importRepo'), { placeholder: 'XiaoleC05/dsh-skills', required: true }),
            field('panelId', t('importPanel'), { placeholder: 'skills-console' }),
            field('tagPrefix', t('importTag'), { placeholder: 'skills-v' }),
            field('assetPrefix', t('importAsset'), { placeholder: 'local-dsh-skills-console-' }),
            field('description', t('importDesc')),
            h('p', { style: { ...S.rowDesc, gridColumn: '1 / -1' } }, t('importPrefixHint')),
            h('div', { style: { gridColumn: '1 / -1' } }, h('button', { type: 'submit', className: 'wb-btn-primary', style: S.btnPrimary, disabled: busy === 'import' }, busy === 'import' ? t('importSubmitting') : t('importSubmit'))),
          ));
      }

      function pluginsView() {
        const pluginNavigation = pluginNavigationOf(ctx);
        return h('div', null,
          importPanel(),
          h('div', { style: S.summaryRow },
            h('div', { style: S.stat }, h('span', { style: S.statNum }, installedCount), h('span', null, t('installedCount') + ' / ' + items.length)),
            h('div', { style: S.stat }, h('span', { style: { ...S.statNum, color: updatableCount ? 'var(--dsw-alias-state-warn-primary)' : undefined } }, updatableCount), h('span', null, t('updateCount'))),
            h('div', { style: S.spacer }),
            h('div', { style: S.stat, title: data?.checkedAt || '' }, h('span', null, t('lastChecked') + '：' + (data?.checkedAt ? new Date(data.checkedAt).toLocaleString() : t('neverChecked'))))),
          h('div', { style: S.grid }, items.map(item => {
            const info = statusInfo(item, busy);
            const activation = activationInfo(item, t);
            const statusBadge = item.pendingRestart && item.status !== 'restart-required' ? { tone: 'info', key: 'restartPending' }
              : item.stateUnknown ? { tone: 'muted', key: 'activationUnknown' }
                : item.activationPhase === 'pending' ? { tone: 'info', key: 'activationPending' }
                  : item.activationPhase === 'starting' ? { tone: 'info', key: 'activationStarting' }
                    : item.activationPhase === 'failed' ? { tone: 'error', key: 'activationFailed' }
                      : info;
            const itemBusy = busy === ('update:' + item.id) || busy === ('toggle:' + item.id) || busy === ('install:' + item.id);
            const canOpen = canOpenItem(item);
            const sourceIsDev = typeof item.source === 'string' && item.source.startsWith('link:');
            const readOnly = typeof item.readOnlyReason === 'string' && item.readOnlyReason !== '';
            const readOnlyText = readOnly ? readOnlyReasonText(item.readOnlyReason, t) : '';
            const showManagerLink = pluginNavigation !== null && needsPluginManager(item);
            return h('article', { key: item.id, style: S.card, 'data-plugin-id': item.id },
              h('div', { style: S.cardTop },
                h('div', { style: { minWidth: 0 } }, h('h2', { style: S.cardTitle }, item.title), h('p', { style: S.cardDesc }, item.description)),
                h('span', { style: S.badge(statusBadge.tone), 'aria-live': 'polite' }, statusBadge.key === 'checking' ? t('checking') : t(statusBadge.key))),
              h('div', { style: S.metaGrid },
                h('span', { style: S.metaKey }, t('version')), h('span', { style: S.metaVal }, item.installed ? 'v' + item.version : t('notInstalled')),
                h('span', { style: S.metaKey }, t('latestLabel')), h('span', { style: S.metaVal }, item.latestVersion ? 'v' + item.latestVersion : '—'),
                h('span', { style: S.metaKey }, t('sourceRelease')), h('span', { style: S.metaVal }, item.installed ? (sourceIsDev ? t('sourceDev') : (item.source ? 'GitHub Release' : '—')) : '—'),
                h('span', { style: S.metaKey }, t('activation')), h('span', { style: S.metaVal }, activation.label)),
              !item.installed ? h('p', { style: S.cardDesc }, t('notInstalledHint')) : null,
              item.error ? h('p', { style: S.errorText }, t('errorPrefix') + item.error) : null,
              readOnly ? h('p', { style: S.rowDesc }, readOnlyText) : null,
              h('div', { style: S.cardFoot },
                item.installed ? h('button', {
                  className: 'wb-switch', role: 'switch', 'aria-checked': item.enabled, 'aria-label': (readOnly ? readOnlyText : (item.enabled ? t('disabled') : t('enabled'))) + ' ' + item.title, title: readOnlyText || (item.enabled ? t('disabled') : t('enabled')),
                  style: { ...S.sw, ...(item.enabled ? S.swOn : {}) }, disabled: Boolean(busy) || itemBusy || readOnly, onClick: () => wb.toggle(item, !item.enabled),
                }, h('span', { style: S.swKnob(item.enabled), 'aria-hidden': true })) : null,
                !item.installed ? h('button', {
                  className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!item.canInstall || busy || itemBusy) ? 0.5 : 1 },
                  disabled: !item.canInstall || Boolean(busy) || itemBusy, onClick: () => wb.install(item.id),
                }, busy === ('install:' + item.id) ? t('installing') : t('install')) : null,
                h('button', { className: 'wb-btn', style: { ...S.btn, opacity: canOpen ? 1 : 0.5 }, disabled: !canOpen || Boolean(busy), title: canOpen ? t('open') : t(unavailableKey(item)), onClick: () => wb.openItem(item) }, t('open')),
                showManagerLink ? h('button', {
                  type: 'button', className: 'wb-btn', style: S.btn,
                  onClick: () => { try { pluginNavigation.openBundle(item.bundleName) } catch { wb.setNotice(t('failed')) } },
                }, t('viewInPluginManager')) : null,
                h('span', { style: S.spacer }),
                item.needsUpdate && item.status !== 'restart-required' ? h('button', {
                  className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!item.canUpdate || busy || itemBusy) ? 0.5 : 1 },
                  disabled: !item.canUpdate || Boolean(busy) || itemBusy, onClick: () => wb.updateOne(item.id),
                }, busy === ('update:' + item.id) ? t('updating') : (!item.downloaded ? (item.status === 'download-error' ? t('downloadError') : t('downloading')) : t('update'))) : null));
          })),
          items.length === 0 ? h('p', { style: S.sub }, t('noItems')) : null);
      }

      function appView() {
        return h('div', null,
          h('div', { style: S.sectionHead }, h('div', null, h('h2', { style: S.sectionTitle }, t('appTitle')), h('p', { style: S.sub }, t('appDesc')))),
          h('div', { style: S.panel },
            h('div', { style: S.kv },
              h('span', { style: S.kvKey }, t('runtimeLabel')), h('span', { style: { ...S.kvVal, ...S.mono } }, data?.runtimeVersion || '—'),
              h('span', { style: S.kvKey }, t('workbenchLabel')), h('span', { style: { ...S.kvVal, ...S.mono } }, data?.workbenchVersion ? 'v' + data.workbenchVersion : '—'),
              h('span', { style: S.kvKey }, t('pluginCounts')), h('span', { style: S.kvVal }, installedCount + ' / ' + items.length + ' ' + t('installedCount') + ' · ' + enabledCount + ' ' + t('enabled')),
              h('span', { style: S.kvKey }, t('lastRefresh')), h('span', { style: S.kvVal }, generated))),
          h(DesktopActions, { t }));
      }

      function diagnosticsView() {
        const errors = items.filter(item => item.error);
        return h('div', null,
          h('div', { style: S.sectionHead }, h('div', null, h('h2', { style: S.sectionTitle }, t('diagnosticsTitle')), h('p', { style: S.sub }, t('diagnosticsHint')))),
          h('div', { style: S.panel },
            h('h3', { style: S.sectionTitle }, t('diagPlugins')),
            items.length === 0 ? h('p', { style: S.cardDesc }, t('diagnosticsEmpty')) : h('div', { style: S.kv },
              items.flatMap(item => [
                h('span', { key: item.id + '-name', style: S.kvKey }, item.title),
                h('span', { key: item.id + '-state', style: S.kvVal }, healthLabel(item, t) + (item.error ? ' — ' + item.error : '')),
              ])),
            errors.length === 0 && items.length > 0 ? h('p', { style: S.rowDesc }, t('noPluginErrors')) : null,
            data?.error ? h('p', { role: 'alert', style: S.errorText }, t('errorPrefix') + data.error) : null),
          h('div', { style: S.panel },
            h('h3', { style: S.sectionTitle }, t('diagProviders')),
            providers.length === 0 ? h('p', { style: S.cardDesc }, t('noSummary')) : h('div', { style: S.kv },
              providers.flatMap(provider => [
                h('span', { key: provider.id + '-name', style: S.kvKey }, PROVIDER_LABELS[provider.id] ? t(PROVIDER_LABELS[provider.id]) : provider.id),
                h('span', { key: provider.id + '-state', style: S.kvVal }, provider.ok ? t('providerReady') : (t('providerError') + provider.error)),
              ])),
            overviewError ? h('p', { role: 'alert', style: S.errorText }, t('providerError') + overviewError) : null));
      }

      const tabs = [['home', 'homeTab'], ['overview', 'overviewTab'], ['plugins', 'pluginsTab'], ['app', 'appTab'], ['diagnostics', 'diagnosticsTab']];

      const openTab = (next) => {
        workbenchMemory.scrollTop = 0;
        if (pageRef.current) pageRef.current.scrollTop = 0;
        setView(next);
      };

      return h('div', { style: S.page, ref: pageRef, onScroll: event => { workbenchMemory.scrollTop = event.currentTarget.scrollTop } },
        h('style', null, WORKBENCH_CSS + '\n' + workbenchTooltip.CSS),
        h('div', { style: S.wrap },
          h('div', { style: S.header },
            h('div', null, h('h1', { style: S.h1 }, t('title')), h('p', { style: S.sub }, t('subtitle'))),
            view === 'plugins' ? h('div', { style: S.headerActions },
              h('button', { className: 'wb-btn', style: S.btn, onClick: wb.check, disabled: Boolean(busy), title: t('check') }, busy === 'check' ? h('span', null, h('span', { style: S.spinner }), t('checking')) : t('check')),
              h('button', { className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!updatableCount || busy) ? 0.5 : 1 }, onClick: wb.updateAll, disabled: Boolean(busy) || readyCount === 0, title: t('updateAll') }, t('updateAll') + (updatableCount ? ' (' + readyCount + '/' + updatableCount + ')' : ''))) : null),
          h('nav', { style: S.nav, role: 'tablist', 'aria-label': t('navAria') },
            tabs.map(tab => h('button', { key: tab[0], type: 'button', role: 'tab', 'aria-selected': view === tab[0], style: view === tab[0] ? { ...S.tab, ...S.tabActive } : S.tab, onClick: () => openTab(tab[0]) }, t(tab[1])))),
          notice ? h('p', { style: S.alert(noticeIsError ? 'error' : 'info'), role: noticeIsError ? 'alert' : 'status' }, notice) : null,
          data?.error ? h('p', { style: S.alert('error'), role: 'alert' }, t('errorPrefix') + data.error) : null,
          view === 'home' ? homeView() : view === 'overview' ? overviewView() : view === 'plugins' ? pluginsView() : view === 'app' ? appView() : diagnosticsView(),
          h('p', { style: S.footer }, t('note'))));
    }

    let pageContext = null;

    return {
      inject: ['slots', 'layout', 'locale', 'remote'],
      __test: { returnStore, workbenchMemory, STRINGS, WORKBENCH_CSS, activationInfo, healthLabel, readOnlyReasonText, needsPluginManager, pluginNavigationOf, canOpenItem, unavailableKey, summaryRows, rightbarTargetActive, readRightbarSnapshot },
      apply(ctx) {
        if (!ctx || !ctx.slots) return;
        let t = (key) => key;
        try {
          ctx.effect(() => ctx.locale.register(NS, STRINGS), 'dsh-workbench:locale');
          t = ctx.locale.bind(NS);
        } catch (error) { try { console.warn('[dsh-workbench] locale unavailable', error) } catch {} }
        pageContext = ctx;
        pageContext.__t = t;
        try { if (typeof ctx.provide === 'function') ctx.provide('dshWorkbenchSummaries', clientSummaryRegistry); } catch (error) { try { console.warn('[dsh-workbench] client summary service unavailable', error) } catch {} }

        ctx.effect(() => {
          if (typeof window === 'undefined') return () => {};
          const token = {};
          window.__DSH_WORKBENCH_TOKEN__ = token;
          window.__DSH_WORKBENCH_ACTIVE__ = true;
          try { window.dispatchEvent(new Event('dsh-workbench:presence')); } catch {}
          return () => {
            if (window.__DSH_WORKBENCH_TOKEN__ === token) {
              delete window.__DSH_WORKBENCH_TOKEN__;
              delete window.__DSH_WORKBENCH_ACTIVE__;
              try { window.dispatchEvent(new Event('dsh-workbench:presence')); } catch {}
            }
          };
        }, 'dsh-workbench:presence');

        ctx.effect(() => () => { returnStore.clear() }, 'dsh-workbench:return');

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 1, locale: NS, label: () => t('panelName'),
        }, PanelIcon));
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, WorkbenchPage));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'dsh-workbench.return', order: 20, locale: NS,
        }, ReturnToWorkbench));
      },
    };
  },
});
