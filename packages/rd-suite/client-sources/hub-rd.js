/**
 * 研发工作台 — 唯一侧栏入口与主区页（合并客户端的一个 surface）。
 *
 * 按控制面板六维度组织：
 *   1 信息层级：状态横幅 → 状态 KPI 卡 → 三步开始 → 流水线；低频明细全部收进折叠区。
 *   2 操作安全：面板只读，唯一动作是刷新；写操作发生在会话与 GitHub 交付插件里。
 *   3 数据流：30 秒轮询 /status（显式带当前 root 与 sessionId），页面隐藏时暂停，回前台立即补一次；
 *     切换作用域立即重取，AbortController + 序号丢弃迟到响应；单卡错误边界 + 重试。
 *   4 状态标识：横幅常驻连接状态与数据新鲜度（本地单用户，无租户）。
 *   5 状态反馈：连接状态点（绿实时 / 黄陈旧 / 红不可达）+ 更新时间 + 可读错误原因与动作。
 *   6 模块化：横幅 / KPI 卡 / 折叠区 / 耗时表 / 命令面板各是独立组件，数据契约是 /status 载荷。
 *
 * 成员页面只在首次打开对应标签时挂载，之后切换标签保留其状态。
 */
window.__ModuleLoader__.load({
  id: '@local/rd-hub',
  factory(require, pageSources) {
    const React = require('react')
    const h = React.createElement
    const NS = 'rdHub'
    const PANEL_ID = 'rd-hub'
    const OVERVIEW = -1
    /** 流水线里属于关卡的两步：S5 验证、S6 独立验收。 */
    const GATE_STEPS = [5, 6]
    /** 轮询间隔：状态数据变化慢，30 秒足够；页面隐藏时暂停。 */
    const POLL_MS = 30000
    /** 超过这个平均耗时的工具标黄，提醒用户它在拖慢会话。 */
    const SLOW_MS = 2000

    const STRINGS = {
      zh: {
        panelName: '研发工作台',
        subtitle: '一个模式覆盖完整研发流程：分级 → 侦察 → 实现 → 验证 → 独立验收 → 交付',
        overviewTab: '概览',
        facts: ['PTC 程序（run_code）', '压缩阈值约 199k', '两道关卡', '8 个按需技能'],
        bannerUpdated: '更新于 ',
        bannerPoll: '每 30 秒自动刷新，页面隐藏时暂停',
        bannerRefresh: '刷新',
        connLive: '实时',
        connStale: '陈旧：显示上次成功的数据',
        connOffline: '不可达',
        connLoading: '连接中',
        loading: '正在读取状态：首次加载通常不到一秒',
        errTrust: '信任闸门拒绝了请求（HTTP {code}）：从 Workbench 首页「研发模式」或侧栏入口打开本面板，不要直接访问接口',
        errService: '宿主 Connection 服务不可用（HTTP {code}）：检查 DSH 是否完整启动，然后重试',
        errHttp: '状态接口返回 HTTP {code}：查看宿主日志后重试',
        errNetwork: '状态路由不可达：检查 bundle 是否启用，然后重试',
        startTitle: '三步开始',
        // 成员项用「标题|说明」编码：locale 字典只存字符串，最长兼容、也便于逐条翻译。
        starts: [
          '新建会话|模式选「研发模式」，工作目录选要改的仓库。',
          '说清目标|写出目标与验收标准；L2/L3 会先给规格卡与计划再动手。',
          '照单验收|复杂任务自动独立验收，交付时给出带证据的验收表。',
        ],
        flowTitle: '流水线 S1–S8',
        flowHint:
          '标「关卡」的两步不接受口头通过：S5 要有本会话真实运行过的输出，S6 由 review_agent 亲自重跑。',
        ghTitle: 'GitHub 交付（独立插件）',
        ghHint: 'GitHub 交付规范保留在研发模式里；github_workflow 工具由独立插件 dsh-github-workflow 提供，安装并启用后按这条流程走。',
        ghSteps: [
          'G0 预检 strategy',
          'G1 每模块一个 Issue',
          'G2 分支 type/issue-slug',
          'G3 原子提交 Closes #N',
          'G4 格式与静态检查',
          'G5 PR 与 squash 合并',
          'G6 关闭 Issue',
          'G7 发版',
        ],
        flow: [
          'S1 规格卡',
          'S2 侦察',
          'S3 计划',
          'S4 实现',
          'S5 验证',
          'S6 独立验收',
          'S7 交付报告',
          'S8 沉淀',
        ],
        gateBadge: '关卡',
        guardTitle: '分级与关卡',
        tierTitle: '任务分级',
        tiers: [
          'L0 问答：不改文件，直接回答',
          'L1 微改：≤2 个文件，定位 → 改 → 最小验证',
          'L2 标准：先写规格卡与 AC，再实现、验证、交付',
          'L3 复杂/高风险：规格卡与计划一次批准，实现后独立验收',
        ],
        gateTitle: '两道关卡',
        gates: [
          'S5 验证：每条 AC 都要有本会话真实跑过的命令输出；没跑的写「未验证：原因」。',
          'S6 独立验收：review_agent 不带作者上下文、亲自重跑检查，先给 VERDICT 再列 BLOCKER / MAJOR / MINOR。',
        ],
        timingTitle: '工具耗时',
        timingHint: '本会话宿主侧记录的工具调用统计，按平均耗时排序；失败也计入。',
        timingHintNoSession: '尚未定位到当前会话：会话就绪后才显示对应会话的工具耗时。',
        timingNoSession: '尚未定位到当前会话：先打开或切回一个会话，再查看该会话的工具耗时。',
        warningsTitle: '状态提示',
        timingTool: '工具',
        timingCalls: '调用',
        timingMean: '平均 ms',
        timingMax: '最大 ms',
        timingFailures: '失败',
        timingEmpty: '尚无调用记录：在研发模式里运行一次任务后再来看',
        timingOffline: '状态路由未连接：检查 bundle 是否启用后重试',
        capTitle: '已装能力',
        caps: [
          '执行方式|PTC 程序化工具调用（run_code）：只有 run_code 可直接调用，其余工具是程序内 SDK 绑定，可把多次调用合并成一个程序。',
          'context7|由独立配置 bundle dsh-mcp-config 提供：直接检索库的最新官方文档，版本敏感的参数不凭记忆写。',
          'GitHub 交付|独立插件 dsh-github-workflow 提供 github_workflow：有 GitHub 远程时按固定流程走，预检不通过就停下报告。',
          '定时任务|把巡检、回归、报表排成周期任务，不占当前会话。',
          '领域技能|rd-spec、rd-code-standards、rd-testing、rd-web、rd-data、rd-ai、rd-ecosystem、rd-selftest，按需加载。',
          '只读面板|本面板只观测不写文件；改动发生在会话与独立 GitHub 交付插件里，高危动作在宪章红线内先征得同意。',
        ],
        diffTitle: '和其他模式的区别',
        diffs: [
          '标准模式：自由风格、按需用工具；研发模式固定一套流水线与验收段落。',
          '执行方式：PTC 程序化工具调用（run_code），与官方 ptc 预设一致；研发模式在标准预设之上加了分级、关卡、独立验收与领域技能。',
          '极简模式：只保终端与图片；研发模式工具更全，但读、搜索与网页输出都有上限，也不挂 workflow。',
          '创造模式：改 DSH 自身；研发模式改项目代码。',
        ],
        expand: '展开',
        collapse: '收起',
        retry: '重新渲染',
        liveTitle: '当前状态',
        liveHint: '插件版本来自当前安装；轮次与变更日志来自所选工作区，工具耗时来自当前会话。',
        liveHintNoSession: '插件版本来自当前安装；轮次与变更日志来自所选工作区，工具耗时需当前会话就绪后才显示。',
        liveVersion: '插件版本',
        liveRounds: '已迭代轮次',
        liveLedger: '账本行数',
        liveChangelog: '工作区变更日志',
        kpiCalls: '工具调用',
        kpiFailures: '失败 {n} 次',
        kpiSlowest: '最慢工具',
        emptyTabs: '当前没有额外的成员页面；概览、工具与运行状态不受影响。',
        paletteOpen: '搜索与跳转（Ctrl+K）',
        paletteTitle: '搜索与跳转',
        palettePlaceholder: '输入页签或能力名称',
        paletteEmpty: '没有匹配项：换个关键词',
        paletteTabGroup: '页签',
        paletteCapGroup: '能力',
        tabListLabel: '研发工作台的页面',
      },
      en: {
        panelName: 'R&D workbench',
        subtitle:
          'One mode for the whole delivery flow: tier → recon → implement → verify → independent review → report',
        overviewTab: 'Overview',
        facts: [
          'PTC programs (run_code)',
          'Compaction at about 199k',
          'Two gates',
          '8 on-demand skills',
        ],
        bannerUpdated: 'Updated ',
        bannerPoll: 'Auto-refresh every 30s, paused while the page is hidden',
        bannerRefresh: 'Refresh',
        connLive: 'Live',
        connStale: 'Stale: showing the last successful data',
        connOffline: 'Unreachable',
        connLoading: 'Connecting',
        loading: 'Reading state: the first load usually takes under a second',
        errTrust: 'The trust fence rejected the request (HTTP {code}): open this panel from the Workbench home "R&D mode" entry or the sidebar entry, not the raw endpoint',
        errService: 'The host Connection service is unavailable (HTTP {code}): check that DSH started fully, then retry',
        errHttp: 'The status endpoint returned HTTP {code}: check the host log, then retry',
        errNetwork: 'The status route is unreachable: check that the bundle is enabled, then retry',
        startTitle: 'Three steps',
        starts: [
          'New session|Pick "R&D mode" and set the working directory to the repository you will change.',
          'State the goal|Write the goal and acceptance criteria; L2/L3 produce a spec card and plan first.',
          'Check the evidence|Complex work goes through independent review and ends with an acceptance table.',
        ],
        flowTitle: 'Pipeline S1–S8',
        flowHint:
          'Steps marked "gate" never pass on words alone: S5 needs output actually produced in this session, S6 reruns the checks through review_agent.',
        ghTitle: 'GitHub delivery (separate plugin)',
        ghHint:
          'R&D mode keeps the GitHub delivery rules; the github_workflow tool comes from the separate dsh-github-workflow plugin. Install and enable it to use this flow.',
        ghSteps: [
          'G0 preflight strategy',
          'G1 one issue per module',
          'G2 branch type/issue-slug',
          'G3 atomic commit Closes #N',
          'G4 format and static checks',
          'G5 pull request, squash merge',
          'G6 close the issue',
          'G7 release',
        ],
        flow: [
          'S1 spec card',
          'S2 recon',
          'S3 plan',
          'S4 implement',
          'S5 verify',
          'S6 review',
          'S7 report',
          'S8 capture',
        ],
        gateBadge: 'gate',
        guardTitle: 'Tiers and gates',
        tierTitle: 'Task tiers',
        tiers: [
          'L0 question: no file changes, answer directly',
          'L1 micro change: up to two files, locate → edit → minimal check',
          'L2 standard: spec card with acceptance criteria first, then implement, verify, report',
          'L3 complex/high risk: spec card and plan approved once, independent review afterwards',
        ],
        gateTitle: 'Two gates',
        gates: [
          'S5 verification: every AC needs command output produced in this session; otherwise write "unverified: reason".',
          'S6 independent review: review_agent works without author context, reruns the checks, and reports a VERDICT with BLOCKER / MAJOR / MINOR.',
        ],
        timingTitle: 'Tool timing',
        timingHint: 'Host-side call statistics for this session, sorted by mean duration; failures count too.',
        timingHintNoSession: 'No active session yet: tool timing appears once the session is ready.',
        timingNoSession: 'No active session yet: open or switch to a session, then view tool timing for that session.',
        warningsTitle: 'Status notes',
        timingTool: 'Tool',
        timingCalls: 'Calls',
        timingMean: 'Mean ms',
        timingMax: 'Max ms',
        timingFailures: 'Failures',
        timingEmpty: 'No calls yet: run a task in R&D mode, then check back',
        timingOffline: 'The status route is not connected: check that the bundle is enabled, then retry',
        capTitle: 'Installed capabilities',
        caps: [
          'Execution|Programmatic tool calls (PTC, run_code): only run_code is callable directly; other tools are SDK bindings inside the program, so many calls can share one program.',
          'context7|Provided by the separate dsh-mcp-config bundle: reads the latest official documentation for a library instead of relying on memory.',
          'GitHub delivery|The separate dsh-github-workflow plugin provides github_workflow: on a GitHub remote, follow the fixed flow and stop on a failed preflight.',
          'Scheduled tasks|Run recurring checks, regressions, or reports without occupying this session.',
          'Domain skills|rd-spec, rd-code-standards, rd-testing, rd-web, rd-data, rd-ai, rd-ecosystem, rd-selftest, loaded on demand.',
          'Read-only panel|This panel observes and never writes files; changes happen in the session and the separate GitHub delivery plugin, and risky actions ask first.',
        ],
        diffTitle: 'Differences from other modes',
        diffs: [
          'Standard mode: free-form, tools on demand; R&D mode enforces a pipeline and an acceptance section.',
          'Execution: programmatic tool calls (PTC, run_code), matching the official ptc preset. R&D mode adds tiers, gates, independent review, and domain skills on top of Standard.',
          'Minimal mode keeps only terminal and images; R&D mode keeps more tools but caps reads, searches, and web output, and mounts no workflow.',
          'Creator mode changes DSH itself; R&D mode changes project code.',
        ],
        expand: 'Expand',
        collapse: 'Collapse',
        retry: 'Render again',
        liveTitle: 'Current state',
        liveHint: 'Plugin version comes from the installed bundle; rounds and changelog come from the selected workspace, and tool timing from the current session.',
        liveHintNoSession: 'Plugin version comes from the installed bundle; rounds and changelog come from the selected workspace; tool timing appears once the current session is ready.',
        liveVersion: 'Plugin version',
        liveRounds: 'Iterations done',
        liveLedger: 'Ledger rows',
        liveChangelog: 'Workspace changelog',
        kpiCalls: 'Tool calls',
        kpiFailures: '{n} failed',
        kpiSlowest: 'Slowest tool',
        emptyTabs:
          'No additional member pages are available; the overview and tools still run normally.',
        paletteOpen: 'Search and jump (Ctrl+K)',
        paletteTitle: 'Search and jump',
        palettePlaceholder: 'Type a tab or capability name',
        paletteEmpty: 'Nothing matches: try another keyword',
        paletteTabGroup: 'Tabs',
        paletteCapGroup: 'Capabilities',
        tabListLabel: 'R&D workbench pages',
      },
    }

    // 一个刻度：字号 21 / 14 / 13 / 12，间距 24 / 16 / 12 / 8。
    // 语义色只用于状态：绿正常 / 黄警告 / 红阻断，装饰不抢状态。
    const ui = {
      page: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        background: 'var(--dsw-alias-bg-base)',
      },
      header: {
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '18px 24px 0',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
      },
      titleRow: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
      h1: {
        margin: 0,
        fontSize: 21,
        lineHeight: '28px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
      },
      subtitle: {
        margin: 0,
        fontSize: 13,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      tabBar: { display: 'flex', gap: 4, overflowX: 'auto', scrollbarWidth: 'thin' },
      tab: {
        font: 'inherit',
        fontSize: 13,
        lineHeight: '20px',
        padding: '8px 12px',
        border: 0,
        borderBottom: '2px solid transparent',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      tabActive: {
        color: 'var(--dsw-alias-label-primary)',
        borderBottom: '2px solid currentColor',
        fontWeight: 600,
      },
      panel: { flex: 1, minHeight: 0, overflow: 'auto' },
      overview: {
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '16px 24px 28px',
        maxWidth: 1040,
        margin: '0 auto',
        width: '100%',
      },
      boardPane: { height: '100%', minHeight: 0 },
      section: { display: 'flex', flexDirection: 'column', gap: 8 },
      sectionHead: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
      h2: {
        margin: 0,
        fontSize: 14,
        lineHeight: '20px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
      },
      hint: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      grid: {
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
      },
      card: {
        border: '0.5px solid var(--dsw-alias-border-l2)',
        borderRadius: 10,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 0,
      },
      h3: {
        margin: 0,
        fontSize: 13,
        lineHeight: '20px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
      },
      body: {
        margin: 0,
        fontSize: 13,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      list: {
        margin: 0,
        paddingLeft: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        fontSize: 13,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      facts: {
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        margin: 0,
        padding: 0,
        listStyle: 'none',
      },
      fact: {
        fontSize: 12,
        lineHeight: '18px',
        padding: '2px 8px',
        borderRadius: 999,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      steps: {
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
      },
      step: { display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0 },
      stepText: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
      stepNo: {
        flex: 'none',
        width: 20,
        height: 20,
        borderRadius: 999,
        fontSize: 12,
        lineHeight: '20px',
        textAlign: 'center',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
        border: '0.5px solid var(--dsw-alias-border-l2)',
      },
      stepper: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        alignItems: 'stretch',
        margin: 0,
        padding: 0,
        listStyle: 'none',
      },
      stepChip: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 10px',
        borderRadius: 8,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      stepChipGate: {
        borderColor: 'var(--dsw-alias-label-primary)',
        color: 'var(--dsw-alias-label-primary)',
      },
      stepCode: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      gateTag: {
        fontSize: 11,
        lineHeight: '16px',
        padding: '0 4px',
        borderRadius: 4,
        border: '0.5px solid currentColor',
      },
      linkButton: {
        alignSelf: 'flex-start',
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        padding: '2px 0',
        border: 0,
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        cursor: 'pointer',
        textDecoration: 'underline',
      },
      banner: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap',
        padding: '8px 12px',
        borderRadius: 10,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer1, transparent)',
      },
      connWrap: { display: 'flex', alignItems: 'center', gap: 6 },
      dot: { width: 8, height: 8, borderRadius: 999, flex: 'none' },
      dotOk: { background: 'var(--dsw-alias-success, #3a7d44)' },
      dotWarn: { background: 'var(--dsw-alias-warning, #b58900)' },
      dotErr: { background: 'var(--dsw-alias-danger, #c0392b)' },
      dotIdle: { background: 'var(--dsw-alias-label-secondary)' },
      refreshButton: {
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        padding: '4px 12px',
        borderRadius: 8,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        cursor: 'pointer',
        marginLeft: 'auto',
      },
      metrics: {
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
      },
      metric: {
        border: '0.5px solid var(--dsw-alias-border-l2)',
        borderRadius: 10,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
      },
      metricValue: {
        fontSize: 21,
        lineHeight: '28px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      toneWarn: { color: 'var(--dsw-alias-warning, #b58900)' },
      toneErr: { color: 'var(--dsw-alias-danger, #c0392b)' },
      panelError: {
        border: '0.5px solid var(--dsw-alias-danger, #c0392b)',
        borderRadius: 10,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: 13, lineHeight: '20px' },
      th: {
        textAlign: 'left',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
        padding: '6px 10px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        whiteSpace: 'nowrap',
      },
      td: {
        padding: '6px 10px',
        borderBottom: '0.5px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      paletteTrigger: {
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        padding: '4px 10px',
        borderRadius: 8,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
        marginLeft: 'auto',
      },
      paletteBackdrop: {
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '12vh 16px 16px',
        zIndex: 60,
      },
      palette: {
        width: 'min(560px, 100%)',
        maxHeight: '70vh',
        overflow: 'auto',
        background: 'var(--dsw-alias-bg-base)',
        border: '0.5px solid var(--dsw-alias-border-l1)',
        borderRadius: 12,
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      },
      paletteInput: {
        font: 'inherit',
        fontSize: 13,
        lineHeight: '20px',
        padding: '8px 10px',
        borderRadius: 8,
        border: '0.5px solid var(--dsw-alias-border-l2)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        width: '100%',
      },
      paletteList: {
        margin: 0,
        padding: 0,
        listStyle: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      },
      paletteItem: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        padding: '7px 10px',
        borderRadius: 8,
        cursor: 'pointer',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 13,
        lineHeight: '20px',
      },
      paletteItemActive: {
        background: 'var(--dsw-alias-bg-layer2, rgba(127, 127, 127, 0.12))',
        color: 'var(--dsw-alias-label-primary)',
      },
      meta: { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-secondary)', flex: 'none' },
      itemTitle: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    }

    /** Locale values may be missing; every list renderer goes through this. */
    function asList(value) {
      return Array.isArray(value) ? value : []
    }

    /** "S5 验证" → { code: "S5", name: "验证" }. */
    function splitStep(text) {
      const label = String(text)
      const cut = label.indexOf(' ')
      return cut > 0
        ? { code: label.slice(0, cut), name: label.slice(cut + 1) }
        : { code: '', name: label }
    }

    /** "标题|说明" → [标题, 说明]。成员项在字典里是字符串，渲染时才拆开。 */
    function pair(text) {
      const value = String(text)
      const cut = value.indexOf('|')
      return cut < 0 ? [value, ''] : [value.slice(0, cut), value.slice(cut + 1)]
    }

    /** 占位符替换：字典里写 {n} / {code}，渲染时填值。 */
    function fill(text, values) {
      return String(text).replace(/\{(\w+)\}/gu, (whole, key) =>
        values[key] === undefined ? whole : String(values[key]),
      )
    }

    /** HH:MM:SS，不依赖 locale，测试环境也可读。 */
    function clockTime(ts) {
      return new Date(ts).toTimeString().slice(0, 8)
    }

    /**
     * 把失败翻译成「原因 + 下一步」。HTTP 码保留在文案里，方便对照宿主日志。
     * @param {number | null} httpStatus - 响应码；null 表示网络层失败
     * @returns {{ key: string, values: object }} 字典键与占位值
     */
    function describeFeedError(httpStatus) {
      if (httpStatus === 401 || httpStatus === 403) return { key: 'errTrust', values: { code: httpStatus } }
      if (httpStatus === 503) return { key: 'errService', values: { code: httpStatus } }
      if (typeof httpStatus === 'number') return { key: 'errHttp', values: { code: httpStatus } }
      return { key: 'errNetwork', values: {} }
    }

    function Section({ title, hint, children }) {
      return h(
        'section',
        { style: ui.section },
        h(
          'div',
          { style: ui.sectionHead },
          h('h2', { style: ui.h2 }, title),
          hint ? h('p', { style: ui.hint }, hint) : null,
        ),
        children,
      )
    }

    /** 渐进式披露：低频明细收进折叠区，标题常驻，展开状态由页面统一管理。 */
    function Collapsible({ title, hint, open, onToggle, t, children }) {
      return h(
        'section',
        { style: ui.section },
        h(
          'div',
          { style: ui.sectionHead },
          h('h2', { style: ui.h2 }, title),
          hint ? h('p', { style: ui.hint }, hint) : null,
          h(
            'button',
            {
              type: 'button',
              style: ui.linkButton,
              'aria-expanded': open,
              onClick: onToggle,
            },
            open ? t('collapse') : t('expand'),
          ),
        ),
        open ? children : null,
      )
    }

    function Card({ title, children }) {
      return h('div', { style: ui.card }, title ? h('h3', { style: ui.h3 }, title) : null, children)
    }

    function List({ items }) {
      return h(
        'ul',
        { style: ui.list },
        asList(items).map((text, index) => h('li', { key: index }, String(text))),
      )
    }

    function Stepper({ flow, badge, gates = GATE_STEPS }) {
      const steps = asList(flow)
      return h(
        'ol',
        { style: ui.stepper },
        steps.map((text, index) => {
          const { code, name } = splitStep(text)
          const gate = gates.includes(index + 1)
          return h(
            'li',
            { key: index, style: gate ? { ...ui.stepChip, ...ui.stepChipGate } : ui.stepChip },
            code ? h('span', { style: ui.stepCode }, code) : null,
            h('span', null, name),
            gate ? h('span', { style: ui.gateTag }, badge) : null,
          )
        }),
      )
    }

    /**
     * 面板错误边界：一个面板渲染失败只影响它自己。
     * 测试替身没有 React.Component 时退化为直通，保证无浏览器测试仍能渲染。
     */
    const PanelBoundary = typeof React.Component === 'function'
      ? class PanelBoundary extends React.Component {
          constructor(props) {
            super(props)
            this.state = { error: null }
            this.retry = () => this.setState({ error: null })
          }

          static getDerivedStateFromError(error) {
            return { error }
          }

          componentDidCatch(error) {
            // 控制台留一份，方便用户在浏览器里查完整栈。
            if (typeof console !== 'undefined' && typeof console.error === 'function') {
              console.error('[rd-hub] panel crashed:', error)
            }
          }

          render() {
            if (this.state.error === null) return this.props.children
            const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error)
            return h(
              'div',
              { style: ui.panelError, role: 'alert' },
              h('h3', { style: ui.h3 }, this.props.label ?? '面板渲染失败'),
              h('p', { style: ui.hint }, message),
              h('button', { type: 'button', style: ui.linkButton, onClick: this.retry }, this.props.retryLabel ?? '重新渲染'),
            )
          }
        }
      : ({ children }) => children

    /**
     * 状态横幅：连接状态 + 数据新鲜度 + 手动刷新。
     * 本地单用户工具不显示仓库路径；横幅只回答「这些数字是不是新的」。
     */
    function StatusBanner({ t, feed, onRefresh }) {
      const conn =
        feed.state === 'live'
          ? { key: 'connLive', tone: ui.dotOk }
          : feed.state === 'stale'
            ? { key: 'connStale', tone: ui.dotWarn }
            : feed.state === 'loading'
              ? { key: 'connLoading', tone: ui.dotIdle }
              : { key: 'connOffline', tone: ui.dotErr }
      return h(
        'div',
        { style: ui.banner },
        h(
          'span',
          { style: ui.connWrap },
          h('span', { style: { ...ui.dot, ...conn.tone }, 'aria-hidden': true }),
          h('span', { style: ui.hint, role: 'status' }, t(conn.key)),
        ),
        feed.updatedAt === null
          ? null
          : h('span', { style: ui.hint }, t('bannerUpdated') + clockTime(feed.updatedAt)),
        h('span', { style: ui.hint }, t('bannerPoll')),
        h('button', { type: 'button', style: ui.refreshButton, onClick: onRefresh }, t('bannerRefresh')),
      )
    }

    /**
     * 单个 KPI 卡：一个大数字加一行标签，可带副标签与语义色。
     * @param {{ label: string; value: string; sub?: string; tone?: object }} props - 文案与值
     */
    function Metric({ label, value, sub, tone }) {
      return h(
        'div',
        { style: ui.metric },
        h('span', { style: tone === undefined ? ui.metricValue : { ...ui.metricValue, ...tone } }, value),
        h('span', { style: ui.hint }, label),
        sub === undefined ? null : h('span', { style: ui.hint }, sub),
      )
    }

    /** 工具耗时表：观测数据，只读；失败列标黄提醒。 */
    function TimingTable({ t, rows }) {
      return h(
        'table',
        { style: ui.table },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            ['timingTool', 'timingCalls', 'timingMean', 'timingMax', 'timingFailures'].map((key) =>
              h('th', { key, scope: 'col', style: ui.th }, t(key)),
            ),
          ),
        ),
        h(
          'tbody',
          null,
          asList(rows).map((row) =>
            h(
              'tr',
              { key: String(row.tool) },
              h('td', { style: ui.td }, String(row.tool)),
              h('td', { style: ui.td }, String(row.calls)),
              h('td', { style: row.meanMs > SLOW_MS ? { ...ui.td, ...ui.toneWarn } : ui.td }, String(row.meanMs)),
              h('td', { style: ui.td }, String(row.maxMs)),
              h(
                'td',
                { style: row.failures > 0 ? { ...ui.td, ...ui.toneWarn } : ui.td },
                String(row.failures),
              ),
            ),
          ),
        ),
      )
    }

    function Overview({ t, hasTabs, status, feed, onRefresh, timingScopeKnown = true }) {
      const live = status ?? null
      const [open, setOpen] = React.useState({ gh: false, guard: false, timing: false, caps: false, diff: false })
      const toggle = (key) => setOpen((previous) => ({ ...previous, [key]: !previous[key] }))
      const sessionReady = timingScopeKnown !== false
      const timing = sessionReady ? asList(live?.toolTiming) : []
      const warnings =
        live === null ? [] : asList(live.warnings).filter((warning) => typeof warning === 'string' && warning !== '')
      const totalCalls = timing.reduce((sum, row) => sum + (Number(row.calls) || 0), 0)
      const totalFailures = timing.reduce((sum, row) => sum + (Number(row.failures) || 0), 0)
      const slowest = timing[0]
      return h(
        'div',
        { style: ui.overview },
        h(StatusBanner, { t, feed, onRefresh }),
        feed.state === 'loading'
          ? h('p', { style: ui.hint, role: 'status' }, t('loading'))
          : null,
        feed.state === 'offline' || feed.state === 'stale'
          ? h(
              'div',
              { style: ui.panelError, role: 'alert' },
              h('p', { style: ui.body }, fill(t(feed.error.key), feed.error.values)),
              h('button', { type: 'button', style: ui.linkButton, onClick: onRefresh }, t('bannerRefresh')),
            )
          : null,
        warnings.length === 0
          ? null
          : h(
              'div',
              { style: ui.card, role: 'status' },
              h('span', { style: ui.h3 }, t('warningsTitle')),
              h(
                'ul',
                { style: ui.list },
                warnings.map((warning, index) => h('li', { key: index }, warning)),
              ),
            ),
        h(
          'ul',
          { style: ui.facts, 'aria-label': t('panelName') },
          asList(t('facts')).map((text, index) =>
            h('li', { key: index, style: ui.fact }, String(text)),
          ),
        ),
        hasTabs ? null : h('p', { style: ui.hint, role: 'status' }, t('emptyTabs')),
        live === null
          ? null
          : h(
              Section,
              { title: t('liveTitle'), hint: sessionReady ? t('liveHint') : t('liveHintNoSession') },
              h(
                'div',
                { style: ui.metrics },
                h(Metric, {
                  label: t('liveVersion'),
                  value: String(live.pluginVersion ?? '—'),
                  sub:
                    live.changelogVersion === undefined
                      ? undefined
                      : `${t('liveChangelog')} ${live.changelogVersion}`,
                }),
                h(Metric, {
                  label: t('liveRounds'),
                  value: live.rounds === undefined ? '—' : String(live.rounds.lastRound),
                  sub: live.rounds === undefined ? undefined : `${t('liveLedger')} ${live.rounds.rows}`,
                }),
                h(Metric, {
                  label: t('kpiCalls'),
                  value: sessionReady ? String(totalCalls) : '—',
                  sub: sessionReady ? fill(t('kpiFailures'), { n: totalFailures }) : undefined,
                  tone: sessionReady && totalFailures > 0 ? ui.toneWarn : undefined,
                }),
                h(Metric, {
                  label: t('kpiSlowest'),
                  value: slowest === undefined ? '—' : String(slowest.tool),
                  sub: slowest === undefined ? undefined : `${slowest.meanMs} ms`,
                  tone: slowest !== undefined && slowest.meanMs > SLOW_MS ? ui.toneWarn : undefined,
                }),
              ),
            ),
        h(
          Section,
          { title: t('startTitle') },
          h(
            'div',
            { style: ui.steps },
            asList(t('starts')).map((text, index) => {
              const [title, desc] = pair(text)
              return h(
                'div',
                { key: index, style: ui.step },
                h('span', { style: ui.stepNo, 'aria-hidden': true }, String(index + 1)),
                h(
                  'div',
                  { style: ui.stepText },
                  h('span', { style: ui.h3 }, title),
                  h('span', { style: ui.hint }, desc),
                ),
              )
            }),
          ),
        ),
        h(
          Section,
          { title: t('flowTitle'), hint: t('flowHint') },
          h(Stepper, { flow: t('flow'), badge: t('gateBadge') }),
        ),
        h(
          Collapsible,
          { title: t('ghTitle'), hint: t('ghHint'), open: open.gh, onToggle: () => toggle('gh'), t },
          h(Stepper, { flow: t('ghSteps'), badge: t('gateBadge'), gates: [] }),
        ),
        h(
          Collapsible,
          { title: t('guardTitle'), open: open.guard, onToggle: () => toggle('guard'), t },
          h(
            'div',
            { style: ui.grid },
            h(Card, { title: t('tierTitle') }, h(List, { items: t('tiers') })),
            h(Card, { title: t('gateTitle') }, h(List, { items: t('gates') })),
          ),
        ),
        h(
          Collapsible,
          {
            title: t('timingTitle'),
            hint: sessionReady ? t('timingHint') : t('timingHintNoSession'),
            open: open.timing,
            onToggle: () => toggle('timing'),
            t,
          },
          !sessionReady
            ? h('p', { style: ui.hint, role: 'status' }, t('timingNoSession'))
            : live === null
              ? h('p', { style: ui.hint, role: 'status' }, t('timingOffline'))
              : timing.length === 0
                ? h('p', { style: ui.hint, role: 'status' }, t('timingEmpty'))
                : h(TimingTable, { t, rows: timing }),
        ),
        h(
          Collapsible,
          { title: t('capTitle'), open: open.caps, onToggle: () => toggle('caps'), t },
          h(
            'div',
            { style: ui.grid },
            asList(t('caps')).map((text, index) => {
              const [name, desc] = pair(text)
              return h(
                'div',
                { key: index, style: ui.card },
                h('h3', { style: ui.h3 }, name),
                h('p', { style: ui.body }, desc),
              )
            }),
          ),
        ),
        h(
          Collapsible,
          { title: t('diffTitle'), open: open.diff, onToggle: () => toggle('diff'), t },
          h(List, { items: t('diffs') }),
        ),
      )
    }

    function PanelIcon({ size = 16 }) {
      const s = size
      return h(
        'svg',
        { width: s, height: s, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M3 13h10M4.5 10.5 3 13l2.5.5m6-9.5L9 6.5l2.5 2.5L14 6.5 11.5 4 9 6.5Z',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M5 5 3.5 3.5',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
        }),
      )
    }

    /** 当前主视图会话：mainView 引用计数 > 0 的那一行。 */
    function currentSessionOf(sessions) {
      const byId = sessions?.byId
      if (byId === null || typeof byId !== 'object') return undefined
      const rows = Array.isArray(byId) ? byId : Object.values(byId)
      return rows.find(
        (row) => row !== null && typeof row === 'object' && (row.retainedBy?.mainView ?? 0) > 0,
      )
    }

    /** 最近工作区：没有当前会话时按 updatedAt 取最新的一项。 */
    function recentWorkspaceOf(workspaces) {
      const items = asList(workspaces?.items).filter((item) => item !== null && typeof item === 'object')
      let best
      let bestTime = -Infinity
      for (const item of items) {
        const stamp = typeof item.updatedAt === 'number' ? item.updatedAt : Date.parse(item.updatedAt ?? '')
        const score = Number.isFinite(stamp) ? stamp : -Infinity
        if (best === undefined || score > bestTime) {
          best = item
          bestTime = score
        }
      }
      return best
    }

    /** 当前会话所属工作区根；没有会话时退到会话 cwd，再退到最近工作区。 */
    function currentScopeOf(sessions, workspaces) {
      const session = currentSessionOf(sessions)
      const sessionId = typeof session?.id === 'string' && session.id !== '' ? session.id : undefined
      const items = asList(workspaces?.items).filter((item) => item !== null && typeof item === 'object')
      const owner =
        sessionId === undefined
          ? undefined
          : items.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
      let root = typeof owner?.path === 'string' && owner.path !== '' ? owner.path : undefined
      if (root === undefined && typeof session?.cwd === 'string' && session.cwd !== '') root = session.cwd
      if (root === undefined) {
        const recent = recentWorkspaceOf(workspaces)
        if (typeof recent?.path === 'string' && recent.path !== '') root = recent.path
      }
      return { sessionId, root }
    }

    /** 状态 URL 显式带当前 root 与 sessionId（有才带）。 */
    function buildStatusUrl(scope) {
      const params = new URLSearchParams()
      if (typeof scope?.root === 'string' && scope.root !== '') params.set('root', scope.root)
      if (typeof scope?.sessionId === 'string' && scope.sessionId !== '') params.set('sessionId', scope.sessionId)
      const query = params.toString()
      return '/dsh-code-pipeline/api/status' + (query === '' ? '' : '?' + query)
    }

    function HubPage(props) {
      const t = typeof props?.t === 'function' ? props.t : (key) => key
      const tabs = Array.isArray(props?.pageTabs) ? props.pageTabs : []
      const [active, setActive] = React.useState(OVERVIEW)
      // 首次打开才挂载成员页面；切换标签不再卸载，勾选与结果因此得以保留。
      const [mounted, setMounted] = React.useState(() => new Set([OVERVIEW]))
      const tabNodes = React.useRef({})
      // 概览的实时数据：成功就显示版本与账本进度，失败时给出原因与重试。
      // 允许外部直接传一份状态（宿主注入或测试用），没传就自己请求并轮询。
      const [status, setStatus] = React.useState(props?.status ?? null)
      const [feed, setFeed] = React.useState(() =>
        props?.status
          ? { state: 'live', updatedAt: Date.now(), error: null }
          : { state: 'loading', updatedAt: null, error: null },
      )
      // 命令面板：一个键盘入口覆盖页签与能力两类跳转。
      const [palette, setPalette] = React.useState({ open: false, query: '', cursor: 0 })

      // 标准 props 的会话与工作区快照是作用域来源；拿不到时退化为不带参数的旧请求。
      const sessionsState =
        typeof props?.useSessions === 'function' ? props.useSessions((state) => state) : undefined
      const workspacesState =
        typeof props?.useWorkspaces === 'function' ? props.useWorkspaces((state) => state) : undefined
      const scope = currentScopeOf(sessionsState, workspacesState)
      const scopeKey = String(scope.root ?? '') + '\n' + String(scope.sessionId ?? '')
      const scopeRef = React.useRef(scope)
      scopeRef.current = scope
      const requestSeq = React.useRef(0)
      const abortRef = React.useRef(null)
      const lastScopeRef = React.useRef(scopeKey)

      const load = React.useCallback(async () => {
        const seq = requestSeq.current + 1
        requestSeq.current = seq
        const previous = abortRef.current
        abortRef.current = null
        if (previous !== null && typeof previous.abort === 'function') previous.abort()
        const controller = typeof AbortController === 'function' ? new AbortController() : null
        abortRef.current = controller
        const url = buildStatusUrl(scopeRef.current)
        try {
          const options = { headers: { accept: 'application/json' } }
          if (controller !== null) options.signal = controller.signal
          const response = await fetch(url, options)
          if (seq !== requestSeq.current) return
          if (!response.ok) {
            const described = describeFeedError(response.status)
            setFeed((previous) => ({
              state: previous.updatedAt === null ? 'offline' : 'stale',
              updatedAt: previous.updatedAt,
              error: described,
            }))
            return
          }
          const payload = await response.json()
          if (seq !== requestSeq.current) return
          if (payload && payload.ok !== false) {
            setStatus(payload)
            setFeed({ state: 'live', updatedAt: Date.now(), error: null })
          }
        } catch {
          if (seq !== requestSeq.current) return
          const described = describeFeedError(null)
          setFeed((previous) => ({
            state: previous.updatedAt === null ? 'offline' : 'stale',
            updatedAt: previous.updatedAt,
            error: described,
          }))
        }
      }, [])

      React.useEffect(() => {
        // 外部注入了状态（测试或宿主）就不轮询，避免覆盖注入值。
        if (props?.status) return undefined
        // 切换工作区或会话：先清掉上一份数据，避免把旧会话耗时显示成当前作用域。
        if (lastScopeRef.current !== scopeKey) {
          lastScopeRef.current = scopeKey
          setStatus(null)
          setFeed({ state: 'loading', updatedAt: null, error: null })
        }
        void load()
        const timer = setInterval(() => {
          // 页面隐藏时暂停无效刷新；回到前台由 visibilitychange 立即补一次。
          if (typeof document !== 'undefined' && document.hidden) return
          void load()
        }, POLL_MS)
        const onVisible = () => {
          if (typeof document !== 'undefined' && !document.hidden) void load()
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('visibilitychange', onVisible)
        }
        return () => {
          clearInterval(timer)
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('visibilitychange', onVisible)
          }
          requestSeq.current += 1
          const controller = abortRef.current
          abortRef.current = null
          if (controller !== null && typeof controller.abort === 'function') controller.abort()
        }
      }, [load, scopeKey])

      const select = React.useCallback((index) => {
        setActive(index)
        setMounted((previous) => (previous.has(index) ? previous : new Set(previous).add(index)))
      }, [])

      // 条目与匹配都是纯计算：本地十几条内存条目即时过滤，无需防抖；
      // 防抖用在服务端查询场景，这里没有服务端查询。
      const paletteEntries = [
        { id: 'tab-overview', group: t('paletteTabGroup'), label: t('overviewTab'), run: () => select(OVERVIEW) },
        ...tabs.map((tab, index) => ({
          id: 'tab-' + index,
          group: t('paletteTabGroup'),
          label: tab.label(),
          run: () => select(index),
        })),
        ...asList(t('caps')).map((item) => {
          const [name, desc] = pair(item)
          return { id: 'cap-' + name, group: t('paletteCapGroup'), label: name, hint: desc, run: () => select(OVERVIEW) }
        }),
      ]

      const paletteQuery = palette.query.trim().toLowerCase()
      const paletteMatches =
        paletteQuery === ''
          ? paletteEntries
          : paletteEntries.filter((entry) => (entry.label + ' ' + (entry.hint ?? '')).toLowerCase().includes(paletteQuery))

      const runPaletteEntry = (index) => {
        const entry = paletteMatches[index]
        if (entry === undefined) return
        entry.run()
        setPalette({ open: false, query: '', cursor: 0 })
      }

      const onPaletteKey = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          setPalette({ open: false, query: '', cursor: 0 })
          return
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setPalette((previous) => ({ ...previous, cursor: Math.min(paletteMatches.length - 1, previous.cursor + 1) }))
          return
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          setPalette((previous) => ({ ...previous, cursor: Math.max(0, previous.cursor - 1) }))
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          runPaletteEntry(palette.cursor)
        }
      }

      const onPageKey = (event) => {
        if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
          event.preventDefault()
          setPalette((previous) => ({ open: !previous.open, query: '', cursor: 0 }))
        }
      }

      const onTabKey = React.useCallback(
        (event, index) => {
          const total = tabs.length + 1
          const position = index + 1
          let next
          if (event.key === 'ArrowRight') next = (position + 1) % total
          else if (event.key === 'ArrowLeft') next = (position - 1 + total) % total
          else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = total - 1
          else return
          event.preventDefault()
          const target = next - 1
          select(target)
          const node = tabNodes.current[next]
          if (node && typeof node.focus === 'function') node.focus()
        },
        [select, tabs.length],
      )

      const tabButton = (index, label) =>
        h(
          'button',
          {
            key: 'tab-' + index,
            ref: (node) => {
              tabNodes.current[index + 1] = node
            },
            type: 'button',
            role: 'tab',
            id: 'rd-hub-tab-' + (index + 1),
            ...(mounted.has(index) ? { 'aria-controls': 'rd-hub-panel-' + (index + 1) } : {}),
            'aria-selected': active === index,
            tabIndex: active === index ? 0 : -1,
            style: active === index ? { ...ui.tab, ...ui.tabActive } : ui.tab,
            onClick: () => select(index),
          },
          label,
        )

      const pane = (index, node) =>
        h(
          'div',
          {
            key: 'panel-' + (index + 1),
            id: 'rd-hub-panel-' + (index + 1),
            role: 'tabpanel',
            'aria-labelledby': 'rd-hub-tab-' + (index + 1),
            tabIndex: 0,
            style:
              index === OVERVIEW
                ? { display: active === index ? 'block' : 'none' }
                : { ...ui.boardPane, display: active === index ? 'block' : 'none' },
          },
          node,
        )

      const bodies = [
        pane(
          OVERVIEW,
          h(
            PanelBoundary,
            { label: t('panelName'), retryLabel: t('retry') },
            h(Overview, {
              t,
              hasTabs: tabs.length > 0,
              status,
              feed,
              timingScopeKnown: scope.sessionId !== undefined || Boolean(props?.status),
              onRefresh: () => void load(),
            }),
          ),
        ),
      ]
      tabs.forEach((tab, index) => {
        if (!mounted.has(index)) return
        // 共享上下文：/status 拿到的仓库与版本，成员页面用同一份。
        const sharedContext =
          status === null
            ? null
            : {
                repo: typeof status.root === 'string' ? status.root : null,
                version: typeof status.version === 'string' ? status.version : null,
              }
        let pageProps = { context: sharedContext }
        try {
          pageProps = tab.getProps() ?? {}
        } catch {
          pageProps = { t }
        }
        bodies.push(
          pane(
            index,
            h(PanelBoundary, { label: tab.label(), retryLabel: t('retry') }, h(tab.component, pageProps)),
          ),
        )
      })

      return h(
        'div',
        { style: ui.page },
        h(
          'header',
          { style: ui.header },
          h(
            'div',
            { style: ui.titleRow },
            h('h1', { style: ui.h1 }, t('panelName')),
            h('p', { style: ui.subtitle }, t('subtitle')),
            h(
              'button',
              {
                type: 'button',
                style: ui.paletteTrigger,
                'aria-keyshortcuts': 'Control+K',
                onClick: () => setPalette({ open: true, query: '', cursor: 0 }),
              },
              t('paletteOpen'),
            ),
          ),
          h(
            'div',
            {
              role: 'tablist',
              'aria-label': t('tabListLabel'),
              style: ui.tabBar,
              onKeyDown: (event) => onTabKey(event, active),
            },
            tabButton(OVERVIEW, t('overviewTab')),
            tabs.map((tab, index) => tabButton(index, tab.label())),
          ),
        ),
        h('div', { style: ui.panel, onKeyDown: onPageKey }, bodies),
        palette.open
          ? h(
              'div',
              { style: ui.paletteBackdrop, role: 'presentation' },
              h(
                'div',
                {
                  role: 'dialog',
                  'aria-modal': 'true',
                  'aria-label': t('paletteTitle'),
                  style: ui.palette,
                  onKeyDown: onPaletteKey,
                },
                h('h3', { style: ui.h3 }, t('paletteTitle')),
                h('input', {
                  type: 'search',
                  autoFocus: true,
                  'aria-label': t('palettePlaceholder'),
                  placeholder: t('palettePlaceholder'),
                  style: ui.paletteInput,
                  value: palette.query,
                  onChange: (event) => setPalette({ open: true, query: event.target.value, cursor: 0 }),
                }),
                paletteMatches.length === 0
                  ? h('p', { style: ui.hint, role: 'status' }, t('paletteEmpty'))
                  : h(
                      'ul',
                      { role: 'listbox', 'aria-label': t('paletteTitle'), style: ui.paletteList },
                      paletteMatches.map((entry, index) =>
                        h(
                          'li',
                          {
                            key: entry.id,
                            role: 'option',
                            'aria-selected': index === palette.cursor,
                            style: index === palette.cursor ? { ...ui.paletteItem, ...ui.paletteItemActive } : ui.paletteItem,
                            onClick: () => runPaletteEntry(index),
                          },
                          h('span', { style: ui.meta }, entry.group),
                          h('span', { style: ui.itemTitle }, entry.label),
                        ),
                      ),
                    ),
              ),
            )
          : null,
      )
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        if (typeof ctx.locale?.register === 'function') {
          ctx.effect(() => ctx.locale.register(NS, STRINGS), 'rd-hub: dictionaries')
        }
        const t = typeof ctx.locale?.bind === 'function' ? ctx.locale.bind(NS) : (key) => key
        const pageTabs = []
        const sources = Array.isArray(pageSources) ? pageSources : []
        for (const pages of sources) {
          if (!Array.isArray(pages)) continue
          for (const page of pages) {
            if (page === null || typeof page !== 'object' || page.component === undefined) continue
            let pageT = t
            try {
              if (typeof ctx.locale?.bind === 'function' && typeof page.locale === 'string')
                pageT = ctx.locale.bind(page.locale)
            } catch {
              pageT = t
            }
            pageTabs.push({
              id: String(page.id ?? page.labelKey ?? pageTabs.length),
              label: () => {
                try {
                  return String(pageT(page.labelKey))
                } catch {
                  return String(page.labelKey)
                }
              },
              component: page.component,
              getProps: () => {
                let extra = {}
                try {
                  extra = typeof page.props === 'function' ? (page.props() ?? {}) : {}
                } catch {
                  extra = {}
                }
                // embedded：成员页面已经在工作台的标签里，不必再渲染自己的标题。
                return { ...extra, t: pageT, embedded: true }
              },
            })
          }
        }
        const slots = ctx.slots
        if (slots === null || slots === undefined || typeof slots.register !== 'function') return
        // Workbench owns the sidebar entry while present; standalone installs keep the original one.
        ctx.slots.inject('sidebar.panellist', () => {
          let dispose = null
          const sync = () => {
            const managed = typeof window !== 'undefined' && window.__DSH_WORKBENCH_ACTIVE__ === true
            if (managed) {
              if (dispose) { try { dispose() } catch {} dispose = null }
            } else if (dispose === null) {
              dispose = ctx.slots.register(
                {
                  name: 'sidebar.panellist',
                  id: PANEL_ID,
                  order: 20,
                  locale: NS,
                  label: () => t('panelName'),
                },
                PanelIcon,
              )
            }
          }
          const onPresence = () => sync()
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('dsh-workbench:presence', onPresence)
          sync()
          return () => {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('dsh-workbench:presence', onPresence)
            if (dispose) { try { dispose() } catch {} dispose = null }
          }
        })
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register(
            { name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ pageTabs }) },
            HubPage,
          )
        })
      },
    }
  },
})
