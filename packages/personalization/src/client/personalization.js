/**
 * dsh-personalization — 独立个性化页面。
 * 主面板 key 与侧栏 entry id 都是 personalization；不依赖其他插件的
 * 页面源、window 全局 store 或 metrics 路由。
 */
window.__ModuleLoader__.load({
  id: 'dsh-personalization',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'personalization'
    const PANEL_ID = 'personalization'
    const API = {
      persona: '/assist-suite/persona',
      style: '/assist-suite/style',
      features: '/personalization/features',
      preview: '/personalization/preview',
    }
    const VIEWS = [
      { id: 'overview', labelKey: 'viewOverview' },
      { id: 'profile', labelKey: 'viewProfile' },
      { id: 'cards', labelKey: 'viewCards' },
      { id: 'style', labelKey: 'viewStyle' },
      { id: 'preview', labelKey: 'viewPreview' },
      { id: 'quality', labelKey: 'viewQuality' },
    ]
    const VIEW_IDS = VIEWS.map(view => view.id)

    const zh = {
      panelName: '个性化',
      subtitle: '画像 · 规则卡 · 风格预设 · 生效预览 · 表达质量',
      versionLabel: 'v0.2.0',
      viewOverview: '总览', viewProfile: '画像事实', viewCards: '规则卡', viewStyle: '风格预设', viewPreview: '生效预览', viewQuality: '表达质量',
      retry: '重试', refresh: '刷新', refreshing: '刷新中…', loading: '正在读取…', close: '关闭', cancel: '取消', save: '保存', saving: '保存中…',
      edit: '编辑', add: '新增', delete: '删除', remove: '移除', enable: '启用', disable: '停用',
      readFailed: '读取失败：{error}', saveFailed: '保存失败：{error}', loadingLabel: '正在读取{label}…',
      labelOverview: '总览', labelFacts: '画像事实', labelCards: '规则卡', labelStyle: '风格设置', labelPreview: '生效预览', labelQuality: '表达质量',
      statusActive: '生效中', statusOff: '已关闭', statusLocked: '配置中关闭', statusDisabled: '配置已关闭', statusNotInjected: '未注入', statusEmpty: '没有可注入内容',
      switchOn: '已启用', switchOff: '已停用',
      source: '来源', priority: '优先级',
      'source.profile': '用户画像', 'source.styleCards': '规则卡', 'source.style': '风格预设',
      'reason.off': '功能开关已关闭', 'reason.locked': '已在 profile 配置中关闭', 'reason.disabled': '配置已关闭', 'reason.not-injected': '配置为不注入',
      'reason.empty': '没有可注入内容', 'reason.low-confidence': '置信度低于阈值', 'reason.section-limit': '超出单分区上限', 'reason.budget': '超出注入字符预算', 'reason.card-disabled': '规则卡已停用', 'reason.non-core': '非常驻核心（完整资料见编辑页）',
      'section.identity': '身份', 'section.personality': '性格', 'section.communication': '沟通', 'section.habits': '习惯', 'section.boundaries': '边界', 'section.taste': '品味',
      'channel.chat': '对话 chat', 'channel.engineering': '工程产物 engineering',
      'area.general': '通用', 'area.tone': '语气', 'area.structure': '结构', 'area.commit': '提交信息', 'area.comment': '代码注释', 'area.docs': '文档', 'area.naming': '命名', 'area.error': '报错', 'area.log': '日志', 'area.ui': '网页文案',
      overviewTitle: '个性化总览', overviewDesc: '统一管理画像、规则卡与风格预设，查看最终生效规则和表达质量；所有数据只保存在本机。',
      statFacts: '画像事实', statFactsDetail: '注入 {included} / 共 {total} 条', factsStatDetail: '共 {total} 条 · 共享 confluence 目录', statCards: '生效规则卡', statCardsDetail: '共 {total} 张 · {enabled} 张启用', statStyles: '风格预设', statStylesDetail: '{count} 类产物场景', statHits: '表达质量命中', statHitsDetail: '已检查 {checked} 条 · 注释 {comments} 处',
      featuresTitle: '功能开关', featuresDesc: '关闭后从下一次回复生效；已在 profile 配置中关闭的项不能在这里打开。', featuresNone: '没有可用的功能开关。', featuresSaved: '开关已更新。', featuresRunOnly: '未写入 profile 配置，仅本次运行生效。', featuresLockedHint: '已在 profile 配置中关闭',
      groupPersona: '画像与注入', groupStyle: '表达风格',
      'feature.profile': '用户画像', 'feature.profile.desc': '身份、沟通、习惯、边界、品味等持久事实，按开关注入会话。',
      'feature.styleCards': '规则卡', 'feature.styleCards.desc': '对话与工程产物的书写规则卡，按通道预算注入会话。',
      'feature.style': '风格预设', 'feature.style.desc': '四类产物的表达风格提示段，以及回复落地时的禁用词统计。',
      overviewConflict: '{count} 条冲突/提示', overviewNoConflict: '未发现冲突或提示。', overviewLinks: '快捷入口', open: '打开',
      linkProfile: '管理画像事实', linkCards: '管理规则卡', linkStyle: '设置风格预设', linkPreview: '查看生效预览', linkQuality: '查看表达质量',
      conflictTitle: '冲突与提示', conflictNone: '未发现冲突或提示。', conflictLevelWarn: '冲突', conflictLevelInfo: '提示',
      'conflict.source-off': '「{source}」的功能开关已关闭，当前不注入。',
      'conflict.source-locked': '「{source}」已在 profile 配置中关闭，当前不注入。',
      'conflict.source-disabled': '「{source}」的配置已关闭，当前不生效。',
      'conflict.source-not-injected': '「{source}」配置为不注入，当前不生效。',
      'conflict.profile-low-confidence': '{count} 条画像事实的置信度低于 {threshold}，不会注入。',
      'conflict.profile-section-limit': '{count} 条画像事实超过单分区上限 {limit} 条，按置信度与键名排序后截断。',
      'conflict.profile-non-core': '{count} 条画像资料（身份/组织等）不常驻注入，可在配置页查看；核心偏好与边界仍生效。',
      'conflict.profile-budget': '{count} 条画像事实超出注入字符预算 {budget}，从尾部截断。',
      'conflict.cards-disabled': '{count} 张规则卡已停用，不会注入。',
      'conflict.cards-budget': '{count} 张生效规则卡超出通道字符预算（chat {chat} / engineering {engineering}），按优先级从尾部截断。',
      'conflict.cards-priority-tie': '通道 {channel} 有 {count} 张规则卡优先级同为 {priority}，按 key 升序生效：{keys}。',
      'conflict.cards-duplicate-rule': '通道 {channel} 的规则卡 {keys} 规则文字相同，内容重复。',
      'conflict.card-uses-banned-word': '规则卡 {card} 使用了风格预设的禁用词「{word}」，两处规则相互矛盾。',
      factsTitle: '画像事实', factsDesc: '事实保存在 confluence 数据目录（与旧 assist-suite 共用，无需迁移）；启用后按置信度与预算注入后续会话。',
      addFact: '新增事实', editFactTitle: '编辑画像事实', newFactTitle: '新增画像事实', factSection: '分区', factKey: '键', factValue: '内容', factConfidence: '置信度（0–1，可留空）',
      keyHint: '小写字母或数字开头，可含 . _ -，最多 64 个字符', identityLocked: '编辑时分区、键和渠道保持不变',
      invalidKey: '键必须以小写字母或数字开头，只能包含小写字母、数字、点、下划线和连字符，最长 64 个字符。', invalidValue: '内容需填写，且不超过 80 个字符。', invalidConfidence: '置信度需在 0 到 1 之间。', required: '请填写必填项。',
      factsEmpty: '暂无画像事实', factsEmptyHint: '新增一条事实，整理你希望助手长期遵守的个人背景。', factsNoMatch: '没有匹配的画像事实',
      searchFacts: '搜索分区、键或内容', allSections: '全部分区',
      colSection: '分区', colKey: '键', colValue: '内容', colConfidence: '置信度', colSource: '来源', colActions: '操作',
      deleteFactTitle: '删除这条画像事实？', deleteFactBody: '{section} / {key}：删除后不再注入后续会话。', confirmDelete: '确认删除',
      factSaved: '画像事实已保存。', factUpdated: '画像事实已更新。', factDeleted: '已删除画像事实。',
      cardsTitle: '规则卡', cardsDesc: '对话与工程产物的书写规则；优先级高的先进入通道预算，停用的规则卡不会注入。',
      addCard: '新增规则卡', editCardTitle: '编辑规则卡', newCardTitle: '新增规则卡', cardChannel: '渠道', cardArea: '领域', cardKey: '键', cardTitleLabel: '标题', cardRule: '规则', cardPriority: '优先级（0–100）', cardTags: '标签（逗号分隔）', cardExamples: '示例（最多 3 组）', cardEnabledLabel: '启用并注入',
      badExample: '反例', goodExample: '正例', addExample: '添加一组示例', removeExample: '移除示例 {index}', exampleLimit: '最多 3 组示例',
      titleTooLong: '标题不能超过 120 个字符。', ruleTooLong: '规则不能超过 1024 字节。', priorityInvalid: '优先级需为 0 到 100 的整数。', tagsInvalid: '最多 8 个标签；每个以字母或数字开头，只含字母、数字、下划线或连字符，最长 32 个字符。', exampleTooLong: '每条示例不能超过 512 字节。', examplesTooMany: '最多 3 组示例。', invalidChannelArea: '渠道与领域不匹配。',
      cardsEmpty: '暂无规则卡', cardsEmptyHint: '新增一张规则卡，说明你希望助手怎样写。', cardsNoMatch: '没有匹配的规则卡',
      searchCards: '搜索渠道、标题、规则或标签', allChannels: '全部渠道', allStatus: '全部状态', onlyEnabled: '仅已启用', onlyDisabled: '仅已停用',
      colState: '状态', colChannel: '渠道', colArea: '领域', colTitle: '标题', colRule: '规则', colPriority: '优先级', colTags: '标签',
      removeCardTitle: '移除这张规则卡？', removeCardBody: '{channel} / {key}：移除后会停用并停止注入，可稍后重新启用。', confirmRemove: '确认移除',
      cardSaved: '规则卡已保存。', cardUpdated: '规则卡已更新。', cardStateUpdated: '规则卡状态已更新。', cardRemoved: '规则卡已移除并停用。',
      styleTitle: '表达风格预设', styleDesc: '给四类产物各选一种说话方式；保存后写入 style.selections，并从下一次回复生效。',
      scenario: '场景', stylePick: '风格', styleSave: '保存并生效', styleSaving: '保存中…', styleSaved: '已保存，下一次回复生效', styleSaveFailed: '保存失败', styleUnchanged: '没有改动', stylePersistedNo: '配置未能写入，本次运行有效',
      styleWords: '禁用词', styleCheckLine: '检查：已看 {checked} 条回复，命中 {hits} 次，注释废话 {comments} 处', styleCheckOff: '检查已关闭',
      stylePreview: '查看注入的系统提示', stylePreviewEmpty: '风格已关闭，不会注入任何提示。', styleOffNote: '风格预设当前已关闭；在总览打开开关后生效。',
      styleAnchor: '当前风格说明：{anchor}', styleRules: '风格细则：{rules}', styleOrderNote: '提示段 assist-style · order 900 · 来源 /assist-suite/style',
      previewTitle: '最终生效规则', previewDesc: '按提示段 order 升序组合当前启用的画像、规则卡与风格预设；这里的内容就是下一次请求会注入的部分。',
      previewOrder: '提示段顺序（order 升序）', previewBlock: '实际注入提示段', previewShowBlock: '展开提示段原文', previewHideBlock: '收起',
      previewEmptyBlock: '当前没有内容会注入。', previewNoFacts: '暂无画像事实。', previewNoCards: '暂无规则卡。', previewNoPresets: '没有风格预设目录。',
      previewFactsIncluded: '生效的画像事实', previewFactsExcluded: '未生效的画像事实', previewCardsIncluded: '生效的规则卡', previewCardsExcluded: '未生效的规则卡', previewPresets: '风格预设选择',
      previewIncluded: '已注入', previewExcluded: '未注入', previewSourceLine: '来源 {route} · 提示段 {name} · order {order}',
      previewChars: '{chars} 字符', previewDataCount: '{count} 条数据', previewRank: '顺序',
      previewPriorityNoteStyle: '优先级：提示段 order 900，最先注入；每个场景只取当前选中的一种风格。',
      previewStyleRules: '风格细则（按需查看，不常驻）：',
      previewPriorityNoteProfile: '优先级：提示段 order {order}，在风格预设之后、规则卡之前；核心层按沟通→品味→习惯（决策）→边界输出，分区内置信度降序、key 升序，单分区最多 {perSection} 条，总预算 {budget} 字符。身份、组织、性格等资料仅保存在编辑页与预览，不常驻。',
      previewPriorityNoteCards: '优先级：提示段 order {order}，最后注入；通道内 priority 降序、同优先级按 key 升序，通道字符预算 chat {chat} / engineering {engineering}，超限从尾部截断。',
      previewStorageNote: '画像与规则卡来自 DSH_HOME/storages/confluence/v1（与旧 assist-suite 共用）；预览为只读。',
      previewConflictHint: '提示覆盖：被开关/配置关闭的数据、画像置信度与预算截断、不常驻的画像资料、规则卡停用/预算截断/优先级并列/重复规则，以及规则卡与禁用词矛盾。',
      qualityTitle: '表达质量', qualityDesc: '来自 /assist-suite/style 的内存检查计数：只统计本次运行中已落地的助手消息，重启清零；不写 assist-suite/metrics.json。',
      qualityChecked: '已检查回复', qualityHits: '命中禁用词的消息', qualityComments: '注释噪声命中', qualityRate: '消息命中率',
      qualityCheckedDetail: '本次运行已落地的助手消息', qualityHitsDetail: '含禁用词的消息数', qualityCommentsDetail: '代码块内复述型注释', qualityRateDetail: '命中消息 / 已检查消息',
      qualityWordsTitle: '禁用词命中分布', qualityNoHits: '本次运行尚未命中禁用词。', qualityNoChecks: '本次运行尚未检查到助手消息。',
      qualityRecentTitle: '最近命中', qualityRecentComments: '最近的注释噪声', qualityNoRecent: '暂无记录。', qualityOff: '风格检查已关闭；开启风格预设后才会计数。',
      qualityMemoryNote: '统计保存在本进程内存（style GET → check），重启清零；不写 assist-suite/metrics.json。', qualityWordCount: '{count} 次',
    }
    const en = {
      panelName: 'Personalization',
      subtitle: 'Profile · rule cards · style presets · effective preview · expression quality',
      versionLabel: 'v0.2.0',
      viewOverview: 'Overview', viewProfile: 'Profile facts', viewCards: 'Rule cards', viewStyle: 'Style presets', viewPreview: 'Effective preview', viewQuality: 'Expression quality',
      retry: 'Retry', refresh: 'Refresh', refreshing: 'Refreshing…', loading: 'Loading…', close: 'Close', cancel: 'Cancel', save: 'Save', saving: 'Saving…',
      edit: 'Edit', add: 'Add', delete: 'Delete', remove: 'Remove', enable: 'Enable', disable: 'Disable',
      readFailed: 'Failed to load: {error}', saveFailed: 'Save failed: {error}', loadingLabel: 'Loading {label}…',
      labelOverview: 'overview', labelFacts: 'profile facts', labelCards: 'rule cards', labelStyle: 'style settings', labelPreview: 'effective preview', labelQuality: 'expression quality',
      statusActive: 'Active', statusOff: 'Off', statusLocked: 'Off in config', statusDisabled: 'Disabled in config', statusNotInjected: 'Not injected', statusEmpty: 'Nothing to inject',
      switchOn: 'Enabled', switchOff: 'Disabled',
      source: 'Source', priority: 'Priority',
      'source.profile': 'User profile', 'source.styleCards': 'Rule cards', 'source.style': 'Style presets',
      'reason.off': 'Feature switch is off', 'reason.locked': 'Off in profile config', 'reason.disabled': 'Disabled in config', 'reason.not-injected': 'Configured not to inject',
      'reason.empty': 'Nothing to inject', 'reason.low-confidence': 'Below the confidence threshold', 'reason.section-limit': 'Over the per-section limit', 'reason.budget': 'Over the character budget', 'reason.card-disabled': 'Rule card is disabled', 'reason.non-core': 'Detailed background (view it in the editor)',
      'section.identity': 'Identity', 'section.personality': 'Personality', 'section.communication': 'Communication', 'section.habits': 'Habits', 'section.boundaries': 'Boundaries', 'section.taste': 'Taste',
      'channel.chat': 'Chat', 'channel.engineering': 'Engineering',
      'area.general': 'General', 'area.tone': 'Tone', 'area.structure': 'Structure', 'area.commit': 'Commit', 'area.comment': 'Code comment', 'area.docs': 'Docs', 'area.naming': 'Naming', 'area.error': 'Errors', 'area.log': 'Logs', 'area.ui': 'Web copy',
      overviewTitle: 'Personalization overview', overviewDesc: 'Manage profile facts, rule cards and style presets, preview the effective rules and review expression quality. All data stays on this machine.',
      statFacts: 'Profile facts', statFactsDetail: '{included} injected / {total} total', factsStatDetail: '{total} total · shared confluence directory', statCards: 'Active rule cards', statCardsDetail: '{enabled} enabled / {total} total', statStyles: 'Style presets', statStylesDetail: '{count} artifact scenarios', statHits: 'Expression-quality hits', statHitsDetail: '{checked} replies checked · {comments} comment flags',
      featuresTitle: 'Feature switches', featuresDesc: 'A flip applies from the next reply. Features turned off in profile config stay off here.', featuresNone: 'No feature switches available.', featuresSaved: 'Switches updated.', featuresRunOnly: 'Not written to profile config; active for this run only.', featuresLockedHint: 'Off in profile config',
      groupPersona: 'Profile & injection', groupStyle: 'Expression style',
      'feature.profile': 'User profile', 'feature.profile.desc': 'Durable facts (identity, communication, habits, boundaries, taste) injected when enabled.',
      'feature.styleCards': 'Rule cards', 'feature.styleCards.desc': 'Writing-rule cards for chat and engineering artifacts, injected within each channel budget.',
      'feature.style': 'Style presets', 'feature.style.desc': 'The style prompt section for four artifact kinds and the banned-word counter.',
      overviewConflict: '{count} conflicts/hints', overviewNoConflict: 'No conflicts or hints.', overviewLinks: 'Shortcuts', open: 'Open',
      linkProfile: 'Manage profile facts', linkCards: 'Manage rule cards', linkStyle: 'Set style presets', linkPreview: 'Preview effective rules', linkQuality: 'Review expression quality',
      conflictTitle: 'Conflicts & hints', conflictNone: 'No conflicts or hints.', conflictLevelWarn: 'Conflict', conflictLevelInfo: 'Hint',
      'conflict.source-off': 'The feature switch for "{source}" is off; nothing is injected.',
      'conflict.source-locked': '"{source}" is off in profile config; nothing is injected.',
      'conflict.source-disabled': '"{source}" is disabled in config; it has no effect.',
      'conflict.source-not-injected': '"{source}" is configured not to inject.',
      'conflict.profile-low-confidence': '{count} profile facts are below confidence {threshold} and will not be injected.',
      'conflict.profile-section-limit': '{count} profile facts exceed the per-section limit of {limit} and are cut after sorting by confidence and key.',
      'conflict.profile-non-core': '{count} profile details (identity, organization, ...) stay out of the always-on prompt; view them in the editor. Core preferences and boundaries still apply.',
      'conflict.profile-budget': '{count} profile facts exceed the {budget}-character injection budget and are cut from the tail.',
      'conflict.cards-disabled': '{count} rule cards are disabled and will not be injected.',
      'conflict.cards-budget': '{count} enabled rule cards exceed the channel character budget (chat {chat} / engineering {engineering}) and are cut from the tail by priority.',
      'conflict.cards-priority-tie': '{count} rule cards in channel {channel} share priority {priority}; they apply by ascending key: {keys}.',
      'conflict.cards-duplicate-rule': 'Rule cards {keys} in channel {channel} have identical rule text.',
      'conflict.card-uses-banned-word': 'Rule card {card} uses the style banned word "{word}"; the two rules contradict each other.',
      factsTitle: 'Profile facts', factsDesc: 'Facts live in the confluence data directory (shared with the old assist-suite, no migration needed) and inject when enabled.',
      addFact: 'Add fact', editFactTitle: 'Edit profile fact', newFactTitle: 'New profile fact', factSection: 'Section', factKey: 'Key', factValue: 'Value', factConfidence: 'Confidence (0–1, optional)',
      keyHint: 'Starts with a lowercase letter or digit; may contain . _ -; up to 64 characters', identityLocked: 'Section and key stay fixed while editing',
      invalidKey: 'Key must start with a lowercase letter or digit and contain only lowercase letters, digits, dots, underscores or hyphens (max 64).', invalidValue: 'Value is required and must be at most 80 characters.', invalidConfidence: 'Confidence must be between 0 and 1.', required: 'This field is required.',
      factsEmpty: 'No profile facts yet', factsEmptyHint: 'Add a fact to describe durable personal context for the assistant.', factsNoMatch: 'No matching profile facts',
      searchFacts: 'Search section, key or value', allSections: 'All sections',
      colSection: 'Section', colKey: 'Key', colValue: 'Value', colConfidence: 'Confidence', colSource: 'Source', colActions: 'Actions',
      deleteFactTitle: 'Delete this profile fact?', deleteFactBody: '{section} / {key}: it will no longer be injected.', confirmDelete: 'Delete',
      factSaved: 'Profile fact saved.', factUpdated: 'Profile fact updated.', factDeleted: 'Profile fact deleted.',
      cardsTitle: 'Rule cards', cardsDesc: 'Writing rules for chat and engineering artifacts. Higher priority enters the channel budget first; disabled cards are not injected.',
      addCard: 'Add rule card', editCardTitle: 'Edit rule card', newCardTitle: 'New rule card', cardChannel: 'Channel', cardArea: 'Area', cardKey: 'Key', cardTitleLabel: 'Title', cardRule: 'Rule', cardPriority: 'Priority (0–100)', cardTags: 'Tags (comma separated)', cardExamples: 'Examples (up to 3 pairs)', cardEnabledLabel: 'Enable and inject',
      badExample: 'Bad example', goodExample: 'Good example', addExample: 'Add a pair', removeExample: 'Remove example {index}', exampleLimit: 'Up to 3 example pairs',
      titleTooLong: 'Title must be at most 120 characters.', ruleTooLong: 'Rule must be at most 1024 bytes.', priorityInvalid: 'Priority must be an integer from 0 to 100.', tagsInvalid: 'Up to 8 tags; each starts with a letter or digit and contains letters, digits, underscores or hyphens (max 32).', exampleTooLong: 'Each example side must be at most 512 bytes.', examplesTooMany: 'Up to 3 example pairs.', invalidChannelArea: 'Channel and area do not match.',
      cardsEmpty: 'No rule cards yet', cardsEmptyHint: 'Add a rule card to describe how the assistant should write.', cardsNoMatch: 'No matching rule cards',
      searchCards: 'Search channel, title, rule or tag', allChannels: 'All channels', allStatus: 'All states', onlyEnabled: 'Enabled only', onlyDisabled: 'Disabled only',
      colState: 'State', colChannel: 'Channel', colArea: 'Area', colTitle: 'Title', colRule: 'Rule', colPriority: 'Priority', colTags: 'Tags',
      removeCardTitle: 'Remove this rule card?', removeCardBody: '{channel} / {key}: removing disables the card and stops injection; you can enable it again later.', confirmRemove: 'Remove',
      cardSaved: 'Rule card saved.', cardUpdated: 'Rule card updated.', cardStateUpdated: 'Rule card state updated.', cardRemoved: 'Rule card removed and disabled.',
      styleTitle: 'Expression style presets', styleDesc: 'Pick one voice for each artifact kind. Saving writes style.selections and applies from the next reply.',
      scenario: 'Scenario', stylePick: 'Style', styleSave: 'Save and apply', styleSaving: 'Saving…', styleSaved: 'Saved — active from the next reply', styleSaveFailed: 'Save failed', styleUnchanged: 'No changes', stylePersistedNo: 'Not written to config; active for this run only',
      styleWords: 'Banned words', styleCheckLine: 'Checked {checked} replies, {hits} banned-word hits, {comments} noisy comments', styleCheckOff: 'Check is off',
      stylePreview: 'Preview the injected system section', stylePreviewEmpty: 'Styles are off; nothing is injected.', styleOffNote: 'Style presets are currently off; turn them on in Overview to apply.',
      styleAnchor: 'Current anchor: {anchor}', styleRules: 'Style rules: {rules}', styleOrderNote: 'Prompt section assist-style · order 900 · source /assist-suite/style',
      previewTitle: 'Effective rules', previewDesc: 'Compose the enabled profile, rule cards and style presets by ascending prompt order. This is what the next request receives.',
      previewOrder: 'Prompt order (ascending order)', previewBlock: 'Injected prompt section', previewShowBlock: 'Show raw section', previewHideBlock: 'Hide',
      previewEmptyBlock: 'Nothing is injected right now.', previewNoFacts: 'No profile facts.', previewNoCards: 'No rule cards.', previewNoPresets: 'No style preset catalog.',
      previewFactsIncluded: 'Injected profile facts', previewFactsExcluded: 'Excluded profile facts', previewCardsIncluded: 'Injected rule cards', previewCardsExcluded: 'Excluded rule cards', previewPresets: 'Style preset picks',
      previewIncluded: 'Injected', previewExcluded: 'Not injected', previewSourceLine: 'Source {route} · prompt section {name} · order {order}',
      previewChars: '{chars} chars', previewDataCount: '{count} records', previewRank: 'Rank',
      previewPriorityNoteStyle: 'Priority: prompt order 900, injected first; each scenario uses its one selected style.',
      previewStyleRules: 'Style rules (on demand, not always injected):',
      previewPriorityNoteProfile: 'Priority: prompt order {order}, after the style preset and before rule cards. The always-on core is ordered communication, taste, habits (decision), boundaries; inside a section by descending confidence then key, at most {perSection} per section, total budget {budget} chars. Identity, organization and personality stay in the editor/preview only.',
      previewPriorityNoteCards: 'Priority: prompt order {order}, injected last. Inside a channel by descending priority then ascending key; channel budget chat {chat} / engineering {engineering} chars, over-budget cards are cut from the tail.',
      previewStorageNote: 'Profile and rule cards come from DSH_HOME/storages/confluence/v1 (shared with the old assist-suite); this preview is read-only.',
      previewConflictHint: 'Hints cover data disabled by switches/config, profile confidence and budget cuts, non-core profile details, disabled/budget-cut/tied/duplicate rule cards, and cards contradicting banned words.',
      qualityTitle: 'Expression quality', qualityDesc: 'In-memory counters served by /assist-suite/style: only settled assistant messages from this run, reset on reload, never written to assist-suite/metrics.json.',
      qualityChecked: 'Replies checked', qualityHits: 'Messages with banned words', qualityComments: 'Noisy comment hits', qualityRate: 'Message hit rate',
      qualityCheckedDetail: 'Settled assistant messages in this run', qualityHitsDetail: 'Messages containing a banned word', qualityCommentsDetail: 'What-comments inside code fences', qualityRateDetail: 'hit messages / checked messages',
      qualityWordsTitle: 'Banned-word hits', qualityNoHits: 'No banned words hit in this run.', qualityNoChecks: 'No assistant messages checked in this run.',
      qualityRecentTitle: 'Recent hits', qualityRecentComments: 'Recent noisy comments', qualityNoRecent: 'No records.', qualityOff: 'Style checking is off; it counts only while style presets are enabled.',
      qualityMemoryNote: 'Counters live in process memory (style GET → check), reset on restart, and never write assist-suite/metrics.json.', qualityWordCount: '{count} times',
    }
    const STRINGS = { zh, en }

    function makeT(t) {
      return (key, params) => {
        let value = null
        try { value = t(key) } catch { value = null }
        if (typeof value !== 'string' || value === '' || value === key) value = zh[key]
        if (typeof value !== 'string') return key
        if (params === undefined || params === null) return value
        return value.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match))
      }
    }

    function errorText(error) {
      return error instanceof Error ? error.message : String(error)
    }

    // ---------------------------------------------------------------- API

    async function callApi(fetchImpl, url, options = {}) {
      const init = { method: options.method || 'GET', credentials: 'same-origin', cache: 'no-store' }
      if (options.body !== undefined) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(options.body)
      }
      const response = await fetchImpl(url, init)
      let payload = null
      try { payload = await response.json() } catch { payload = null }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload !== null && payload.error !== null && typeof payload.error === 'object' && typeof payload.error.message === 'string'
          ? payload.error.message : 'HTTP ' + response.status
        const error = new Error(message)
        error.code = payload !== null && payload.error !== null && typeof payload.error === 'object' ? payload.error.code || '' : ''
        error.status = response.status
        throw error
      }
      return payload.data
    }

    function createApi(fetchImpl) {
      const request = typeof fetchImpl === 'function' ? fetchImpl : (...args) => fetch(...args)
      const get = (url) => callApi(request, url)
      const post = (url, body) => callApi(request, url, { method: 'POST', body })
      return {
        features: {
          get: () => get(API.features),
          set: (id, enabled) => post(API.features, { id, enabled }),
        },
        persona: {
          list: () => get(API.persona),
          saveFact: (fact) => post(API.persona, { action: 'set', section: fact.section, key: fact.key, value: fact.value, confidence: fact.confidence }),
          deleteFact: (fact) => post(API.persona, { action: 'forget', section: fact.section, key: fact.key }),
          saveCard: (card) => post(API.persona, { action: 'set', target: 'style', channel: card.channel, area: card.area, key: card.key, title: card.title, rule: card.rule, examples: card.examples, tags: card.tags, priority: card.priority, enabled: card.enabled }),
          setCardEnabled: (channel, key, enabled) => post(API.persona, { action: enabled ? 'enable' : 'disable', target: 'style', channel, key }),
          removeCard: (channel, key) => post(API.persona, { action: 'remove', target: 'style', channel, key }),
        },
        style: {
          get: () => get(API.style),
          save: (selections) => post(API.style, { selections }),
        },
        preview: () => get(API.preview),
      }
    }

    function useRemote(loader, deps, initialData) {
      const [state, setState] = React.useState(initialData === undefined
        ? { status: 'loading', data: null, error: '', refreshing: false }
        : { status: 'ready', data: initialData, error: '', refreshing: false })
      const [nonce, setNonce] = React.useState(0)
      React.useEffect(() => {
        let alive = true
        setState(prev => ({ ...prev, status: prev.data === null ? 'loading' : 'refreshing', error: '', refreshing: true }))
        Promise.resolve().then(loader).then(data => {
          if (alive) setState({ status: 'ready', data, error: '', refreshing: false })
        }).catch(error => {
          if (alive) setState(prev => ({ ...prev, status: prev.data === null ? 'error' : 'ready', error: errorText(error), refreshing: false }))
        })
        return () => { alive = false }
      }, [...deps, nonce])
      return {
        ...state,
        reload: () => setNonce(value => value + 1),
        setData: (data) => setState({ status: 'ready', data, error: '', refreshing: false }),
      }
    }

    // ------------------------------------------------------------ constants

    const SECTIONS = ['identity', 'personality', 'communication', 'habits', 'boundaries', 'taste']
    const CHANNELS = [
      { id: 'chat', areas: ['general', 'tone', 'structure'] },
      { id: 'engineering', areas: ['commit', 'comment', 'docs', 'naming', 'error', 'log', 'ui'] },
    ]
    const AREAS_BY_CHANNEL = Object.fromEntries(CHANNELS.map(item => [item.id, item.areas]))
    const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/
    const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*$/u
    const FACT_LIMIT = 80

    function utf8Bytes(text) {
      if (typeof TextEncoder === 'function') return new TextEncoder().encode(text).length
      return unescape(encodeURIComponent(text)).length
    }
    function parseTags(value) {
      const seen = new Set()
      const tags = []
      for (const raw of String(value || '').split(/[,，]/)) {
        const tag = raw.trim().toLowerCase()
        if (tag === '' || seen.has(tag)) continue
        seen.add(tag)
        tags.push(tag)
      }
      return tags
    }
    function validateFactForm(form, t) {
      const say = key => (typeof t === 'function' ? t(key) : zh[key])
      if (!SECTIONS.includes(form.section)) return { ok: false, error: say('invalidValue') }
      if (!KEY_PATTERN.test(form.key)) return { ok: false, error: say('invalidKey') }
      const value = String(form.value || '').trim()
      if (value === '' || value.length > FACT_LIMIT) return { ok: false, error: say('invalidValue') }
      let confidence
      if (form.confidence !== '' && form.confidence !== null && form.confidence !== undefined) {
        confidence = Number(form.confidence)
        if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return { ok: false, error: say('invalidConfidence') }
      }
      return { ok: true, payload: { section: form.section, key: form.key, value, ...(confidence === undefined ? {} : { confidence }) } }
    }
    function validateCardForm(form, t) {
      const say = key => (typeof t === 'function' ? t(key) : zh[key])
      const channel = form.channel
      const area = form.area
      if (!AREAS_BY_CHANNEL[channel] || !AREAS_BY_CHANNEL[channel].includes(area)) return { ok: false, error: say('invalidChannelArea') }
      if (!KEY_PATTERN.test(form.key)) return { ok: false, error: say('invalidKey') }
      const title = String(form.title || '').trim()
      if (title.length > 120) return { ok: false, error: say('titleTooLong') }
      const rule = String(form.rule || '').trim()
      if (rule === '') return { ok: false, error: say('required') }
      if (utf8Bytes(rule) > 1024) return { ok: false, error: say('ruleTooLong') }
      const rawPriority = String(form.priority === null || form.priority === undefined ? '' : form.priority).trim()
      if (!/^\d+$/.test(rawPriority) || Number(rawPriority) > 100) return { ok: false, error: say('priorityInvalid') }
      const tags = parseTags(form.tags)
      if (tags.length > 8 || tags.some(tag => Array.from(tag).length > 32 || !TAG_PATTERN.test(tag))) return { ok: false, error: say('tagsInvalid') }
      const examples = []
      for (const example of Array.isArray(form.examples) ? form.examples : []) {
        const bad = String(example.bad || '').trim()
        const good = String(example.good || '').trim()
        if (bad === '' && good === '') continue
        if (utf8Bytes(bad) > 512 || utf8Bytes(good) > 512) return { ok: false, error: say('exampleTooLong') }
        examples.push({ ...(bad === '' ? {} : { bad }), ...(good === '' ? {} : { good }) })
        if (examples.length > 3) return { ok: false, error: say('examplesTooMany') }
      }
      return { ok: true, payload: { channel, area, key: form.key, title: title || form.key, rule, examples, tags, priority: Number(rawPriority), enabled: form.enabled === true } }
    }
    function blankFact() { return { mode: 'new', section: 'identity', key: '', value: '', confidence: '' } }
    function blankCard() { return { mode: 'new', channel: 'chat', area: 'general', key: '', title: '', rule: '', priority: '50', tags: '', enabled: true, examples: [] } }
    function factKeyOf(fact) { return fact.section + '\u0000' + fact.key }
    function cardKeyOf(card) { return card.channel + '\u0000' + card.key }

    const pad = value => String(value).padStart(2, '0')
    function formatTime(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
    }
    function formatPercent(value) {
      return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) + '%' : '—'
    }

    function Icon({ name, size = 16 }) {
      const paths = {
        refresh: 'M13 4.5V2m0 0H10.5M13 2.5A5.5 5.5 0 1 0 14.3 9',
        plus: 'M8 3v10M3 8h10', close: 'M4 4l8 8M12 4l-8 8', check: 'M3 8.5l3 3 7-7',
        alert: 'M8 2.5l6 11H2l6-11Zm0 4v3.5m0 1.8v.2',
        info: 'M8 7v4m0-6.2v.2M2.5 8a5.5 5.5 0 1 0 11 0 5.5 5.5 0 0 0-11 0Z',
        database: 'M3 4c0-1 2.2-1.8 5-1.8S13 3 13 4s-2.2 1.8-5 1.8S3 5 3 4Zm0 0v4c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4m-10 4v4c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V8',
      }
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: paths[name] || paths.info }))
    }

    function PanelIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 6, cy: 5, r: 2.4, stroke: 'currentColor', strokeWidth: 1.2 }),
        h('path', { d: 'M2 13.2c0-2.2 1.7-3.7 4-3.7s4 1.5 4 3.7', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }),
        h('path', { d: 'M10.5 5h3.2M10.5 8h3.2M10.5 11h3.2', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }))
    }

    function Notice({ notice, onClose }) {
      if (notice === null || notice === undefined) return null
      return h('div', { className: 'pz-notice pz-notice--' + (notice.tone || 'ok'), role: notice.tone === 'error' ? 'alert' : 'status' },
        h('span', null, notice.text),
        onClose ? h('button', { type: 'button', className: 'pz-icon-btn', 'aria-label': '关闭提示', onClick: onClose }, h(Icon, { name: 'close', size: 12 })) : null)
    }

    function ConfirmDialog({ t, confirm, busy, onCancel, onConfirm }) {
      if (confirm === null || confirm === undefined) return null
      return h('div', { className: 'pz-overlay', role: 'presentation' },
        h('div', { className: 'pz-dialog', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'pz-confirm-title' },
          h('h3', { id: 'pz-confirm-title' }, confirm.title),
          h('p', null, confirm.body),
          h('div', { className: 'pz-dialog-actions' },
            h('button', { type: 'button', className: 'pz-btn', disabled: busy, onClick: onCancel }, typeof t === 'function' ? t('cancel') : '取消'),
            h('button', { type: 'button', className: 'pz-btn pz-btn--danger', disabled: busy, onClick: onConfirm }, confirm.confirmLabel))))
    }

    function LoadingState({ t, label }) {
      return h('div', { className: 'pz-panel pz-empty pz-empty--panel', role: 'status', 'aria-busy': true },
        h('strong', null, t('loading')),
        label ? h('p', null, t('loadingLabel', { label: t(label) })) : null)
    }

    function ErrorState({ t, error, onRetry }) {
      return h('div', { className: 'pz-panel pz-empty pz-empty--panel', role: 'alert' },
        h('strong', null, t('readFailed', { error: error || '—' })),
        onRetry ? h('button', { type: 'button', className: 'pz-btn', onClick: onRetry }, t('retry')) : null)
    }

    function PageHead({ eyebrow, title, desc, children }) {
      return h('div', { className: 'pz-page-head' },
        h('div', { className: 'pz-page-head__text' },
          eyebrow ? h('p', { className: 'pz-eyebrow' }, eyebrow) : null,
          h('h2', null, title),
          desc ? h('p', { className: 'pz-page-desc' }, desc) : null),
        h('div', { className: 'pz-page-head__actions' }, children))
    }

    function StatTile({ label, value, detail, tone = 'neutral' }) {
      return h('article', { className: 'pz-stat pz-stat--' + tone },
        h('p', { className: 'pz-stat__label' }, label),
        h('p', { className: 'pz-stat__value' }, value),
        detail ? h('p', { className: 'pz-stat__detail' }, detail) : null)
    }

    function SwitchRow({ label, description, enabled, locked, pending, hint, onToggle }) {
      return h('div', { className: 'pz-row' },
        h('div', { className: 'pz-row__text' },
          h('span', { className: 'pz-row__name' }, label),
          h('span', { className: 'pz-row__desc' }, description),
          locked && hint ? h('span', { className: 'pz-row__note' }, hint) : null),
        h('button', {
          type: 'button', className: 'pz-switch', role: 'switch', 'aria-checked': enabled === true,
          'aria-label': label, title: locked ? hint : (enabled ? 'on' : 'off'), disabled: locked || pending,
          onClick: () => onToggle(!enabled),
        }, h('span', { className: 'pz-switch__thumb', 'aria-hidden': true })))
    }

    // ---------------------------------------------------------------- forms

    function FactForm({ t, form, busy, onChange, onSubmit, onCancel }) {
      if (form === null || form === undefined) return null
      const editing = form.mode === 'edit'
      return h('form', { className: 'pz-form', onSubmit: event => { event.preventDefault(); onSubmit() } },
        h('div', { className: 'pz-form__head' }, h('h3', null, editing ? t('editFactTitle') : t('newFactTitle')), h('button', { type: 'button', className: 'pz-icon-btn', 'aria-label': t('close'), onClick: onCancel }, h(Icon, { name: 'close' }))),
        editing ? h('p', { className: 'pz-hint' }, t('identityLocked')) : null,
        h('div', { className: 'pz-form__grid' },
          h('label', { className: 'pz-field' }, h('span', null, t('factSection')), h('select', { value: form.section, disabled: editing || busy, onChange: event => onChange({ section: event.target.value }) }, SECTIONS.map(id => h('option', { key: id, value: id }, t('section.' + id) + ' · ' + id)))),
          h('label', { className: 'pz-field' }, h('span', null, t('factKey')), h('input', { value: form.key, disabled: editing || busy, placeholder: 'e.g. education', autoComplete: 'off', spellCheck: false, onChange: event => onChange({ key: event.target.value }) }))),
        !editing ? h('p', { className: 'pz-hint' }, t('keyHint')) : null,
        h('label', { className: 'pz-field' }, h('span', null, t('factValue'), h('small', { className: 'pz-counter' }, String(form.value || '').length + '/' + FACT_LIMIT)), h('textarea', { rows: 2, value: form.value, disabled: busy, onChange: event => onChange({ value: event.target.value }) })),
        h('label', { className: 'pz-field pz-field--short' }, h('span', null, t('factConfidence')), h('input', { type: 'number', min: 0, max: 1, step: '0.05', value: form.confidence, disabled: busy, placeholder: '0.6', onChange: event => onChange({ confidence: event.target.value }) })),
        h('div', { className: 'pz-form__actions' }, h('button', { type: 'button', className: 'pz-btn', disabled: busy, onClick: onCancel }, t('cancel')), h('button', { type: 'submit', className: 'pz-btn pz-btn--primary', disabled: busy }, busy ? t('saving') : t('save'))))
    }

    function CardForm({ t, form, busy, onChange, onSubmit, onCancel }) {
      if (form === null || form === undefined) return null
      const editing = form.mode === 'edit'
      const areas = AREAS_BY_CHANNEL[form.channel] || []
      const changeChannel = (channel) => onChange({ channel, area: (AREAS_BY_CHANNEL[channel] || ['general'])[0] })
      const changeExample = (index, patch) => onChange({ examples: form.examples.map((item, at) => at === index ? { ...item, ...patch } : item) })
      return h('form', { className: 'pz-form', onSubmit: event => { event.preventDefault(); onSubmit() } },
        h('div', { className: 'pz-form__head' }, h('h3', null, editing ? t('editCardTitle') : t('newCardTitle')), h('button', { type: 'button', className: 'pz-icon-btn', 'aria-label': t('close'), onClick: onCancel }, h(Icon, { name: 'close' }))),
        editing ? h('p', { className: 'pz-hint' }, t('identityLocked')) : null,
        h('div', { className: 'pz-form__grid pz-form__grid--3' },
          h('label', { className: 'pz-field' }, h('span', null, t('cardChannel')), h('select', { value: form.channel, disabled: editing || busy, onChange: event => changeChannel(event.target.value) }, CHANNELS.map(item => h('option', { key: item.id, value: item.id }, t('channel.' + item.id))))),
          h('label', { className: 'pz-field' }, h('span', null, t('cardArea')), h('select', { value: form.area, disabled: busy, onChange: event => onChange({ area: event.target.value }) }, areas.map(id => h('option', { key: id, value: id }, t('area.' + id) + ' · ' + id)))),
          h('label', { className: 'pz-field' }, h('span', null, t('cardKey')), h('input', { value: form.key, disabled: editing || busy, placeholder: 'e.g. conclusion-first', autoComplete: 'off', spellCheck: false, onChange: event => onChange({ key: event.target.value }) }))),
        !editing ? h('p', { className: 'pz-hint' }, t('keyHint')) : null,
        h('div', { className: 'pz-form__grid pz-form__grid--title' },
          h('label', { className: 'pz-field' }, h('span', null, t('cardTitleLabel')), h('input', { value: form.title, disabled: busy, maxLength: 120, placeholder: '先给结论', onChange: event => onChange({ title: event.target.value }) })),
          h('label', { className: 'pz-field pz-field--short' }, h('span', null, t('cardPriority')), h('input', { type: 'number', min: 0, max: 100, step: 1, value: form.priority, disabled: busy, onChange: event => onChange({ priority: event.target.value }) }))),
        h('label', { className: 'pz-field' }, h('span', null, t('cardRule'), h('small', { className: 'pz-counter' }, utf8Bytes(form.rule || '') + '/1024 B')), h('textarea', { rows: 3, value: form.rule, disabled: busy, onChange: event => onChange({ rule: event.target.value }) })),
        h('label', { className: 'pz-field' }, h('span', null, t('cardTags')), h('input', { value: form.tags, disabled: busy, placeholder: '语气, 结构', autoComplete: 'off', onChange: event => onChange({ tags: event.target.value }) })),
        h('div', { className: 'pz-examples' },
          h('div', { className: 'pz-examples__head' }, h('span', null, t('cardExamples') + ' · ' + form.examples.length + '/3'), form.examples.length < 3 ? h('button', { type: 'button', className: 'pz-link', disabled: busy, onClick: () => onChange({ examples: [...form.examples, { bad: '', good: '' }] }) }, t('addExample')) : null),
          form.examples.map((example, index) => h('div', { key: index, className: 'pz-example' },
            h('label', { className: 'pz-field' }, h('span', null, t('badExample') + ' ' + (index + 1)), h('textarea', { rows: 2, value: example.bad, disabled: busy, onChange: event => changeExample(index, { bad: event.target.value }) })),
            h('label', { className: 'pz-field' }, h('span', null, t('goodExample') + ' ' + (index + 1)), h('textarea', { rows: 2, value: example.good, disabled: busy, onChange: event => changeExample(index, { good: event.target.value }) })),
            h('button', { type: 'button', className: 'pz-icon-btn pz-example__remove', disabled: busy, 'aria-label': t('removeExample', { index: index + 1 }), onClick: () => onChange({ examples: form.examples.filter((_, at) => at !== index) }) }, h(Icon, { name: 'close', size: 12 })))),
          form.examples.length === 0 ? h('p', { className: 'pz-hint' }, t('exampleLimit')) : null),
        h('label', { className: 'pz-check' }, h('input', { type: 'checkbox', checked: form.enabled === true, disabled: busy, onChange: event => onChange({ enabled: event.target.checked }) }), t('cardEnabledLabel')),
        h('div', { className: 'pz-form__actions' }, h('button', { type: 'button', className: 'pz-btn', disabled: busy, onClick: onCancel }, t('cancel')), h('button', { type: 'submit', className: 'pz-btn pz-btn--primary', disabled: busy }, busy ? t('saving') : t('save'))))
    }

    // ---------------------------------------------------------- navigation

    const nav = { view: 'overview', listeners: new Set() }
    let fallbackT = key => key

    function setActiveView(next) {
      if (!VIEW_IDS.includes(next) || nav.view === next) return false
      nav.view = next
      for (const listener of [...nav.listeners]) {
        try { listener(next) } catch { /* a view listener must not break navigation */ }
      }
      return true
    }

    function useActiveView() {
      const [view, setView] = React.useState(nav.view)
      React.useEffect(() => {
        const listener = (next) => setView(next)
        nav.listeners.add(listener)
        setView(nav.view)
        return () => { nav.listeners.delete(listener) }
      }, [])
      return view
    }

    const STATUS_KEYS = { active: 'statusActive', off: 'statusOff', locked: 'statusLocked', disabled: 'statusDisabled', 'not-injected': 'statusNotInjected', empty: 'statusEmpty' }
    function statusText(t, status) { return t(STATUS_KEYS[status] || 'statusEmpty') }
    function statusTone(status) { return status === 'active' ? 'ok' : status === 'empty' ? 'muted' : 'warn' }

    function reasonText(t, reason) {
      if (reason === '') return ''
      const key = 'reason.' + reason
      const text = t(key)
      return text === key ? reason : text
    }

    function conflictText(t, item) {
      const keys = Array.isArray(item.keys) ? item.keys.join(' / ') : ''
      switch (item.code) {
        case 'source-off': return t('conflict.source-off', { source: t('source.' + item.source) })
        case 'source-locked': return t('conflict.source-locked', { source: t('source.' + item.source) })
        case 'source-disabled': return t('conflict.source-disabled', { source: t('source.' + item.source) })
        case 'source-not-injected': return t('conflict.source-not-injected', { source: t('source.' + item.source) })
        case 'profile-low-confidence': return t('conflict.profile-low-confidence', { count: item.count, threshold: item.minConfidence })
        case 'profile-section-limit': return t('conflict.profile-section-limit', { count: item.count, limit: item.limit })
        case 'profile-budget': return t('conflict.profile-budget', { count: item.count, budget: item.budget })
        case 'profile-non-core': return t('conflict.profile-non-core', { count: item.count })
        case 'cards-disabled': return t('conflict.cards-disabled', { count: item.count })
        case 'cards-budget': return t('conflict.cards-budget', { count: item.count, chat: item.chat, engineering: item.engineering })
        case 'cards-priority-tie': return t('conflict.cards-priority-tie', { count: Array.isArray(item.keys) ? item.keys.length : item.count, channel: item.channel, priority: item.priority, keys })
        case 'cards-duplicate-rule': return t('conflict.cards-duplicate-rule', { channel: item.channel, keys })
        case 'card-uses-banned-word': return t('conflict.card-uses-banned-word', { card: item.channel + '/' + item.key, word: item.word })
        default: return typeof item.message === 'string' ? item.message : ''
      }
    }

    function ConflictList({ t, conflicts }) {
      const list = Array.isArray(conflicts) ? conflicts : []
      if (list.length === 0) return h('p', { className: 'pz-hint' }, t('conflictNone'))
      return h('ul', { className: 'pz-conflicts' }, list.map((item, index) => {
        const warn = item.level === 'warn'
        return h('li', { key: index, className: 'pz-conflict pz-conflict--' + (warn ? 'warn' : 'info') },
          h('span', { className: 'pz-badge pz-badge--' + (warn ? 'warn' : 'info') }, warn ? t('conflictLevelWarn') : t('conflictLevelInfo')),
          h('span', { className: 'pz-conflict__text' }, conflictText(t, item)))
      }))
    }

    // ------------------------------------------------------------- overview

    function OverviewView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(async () => {
        const results = await Promise.all([api.features.get(), api.style.get(), api.preview()])
        return { features: results[0].features || [], style: results[1], preview: results[2] }
      }, [], initialData)
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState(null)

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelOverview' })
      }

      const { features, style, preview } = remote.data
      const counts = preview.effective?.counts || {}
      const check = style.check || { checked: 0, hits: 0, commentHits: 0 }
      const conflicts = Array.isArray(preview.conflicts) ? preview.conflicts : []
      const warningCount = conflicts.filter(item => item.level === 'warn').length

      const toggle = async (id, enabled) => {
        if (busy !== '') return
        setBusy('toggle:' + id)
        setNotice(null)
        try {
          const out = await api.features.set(id, enabled)
          setNotice({ tone: out.warning ? 'warn' : 'ok', text: out.warning || t('featuresSaved') })
          remote.reload()
        } catch (error) {
          setNotice({ tone: 'error', text: t('saveFailed', { error: errorText(error) }) })
        } finally { setBusy('') }
      }

      const links = [
        { view: 'profile', label: t('linkProfile') },
        { view: 'cards', label: t('linkCards') },
        { view: 'style', label: t('linkStyle') },
        { view: 'preview', label: t('linkPreview') },
        { view: 'quality', label: t('linkQuality') },
      ]

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true || busy !== '' },
        h(PageHead, { eyebrow: 'PERSONALIZATION', title: t('overviewTitle'), desc: t('overviewDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing || busy !== '', onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        notice ? h(Notice, { notice, onClose: () => setNotice(null) }) : null,
        h('div', { className: 'pz-stats pz-stats--4' },
          h(StatTile, { label: t('statFacts'), value: String(counts.factsIncluded ?? 0), detail: t('statFactsDetail', { included: counts.factsIncluded ?? 0, total: counts.facts ?? 0 }), tone: 'info' }),
          h(StatTile, { label: t('statCards'), value: String(counts.cardsIncluded ?? 0), detail: t('statCardsDetail', { enabled: counts.cardsEnabled ?? 0, total: counts.cards ?? 0 }), tone: 'info' }),
          h(StatTile, { label: t('statStyles'), value: String(counts.presets ?? 0), detail: t('statStylesDetail', { count: counts.presets ?? 0 }) }),
          h(StatTile, { label: t('statHits'), value: String(check.hits ?? 0), detail: t('statHitsDetail', { checked: check.checked ?? 0, comments: check.commentHits ?? 0 }), tone: (check.hits ?? 0) > 0 ? 'warn' : 'ok' })),
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' },
            h('div', null, h('h3', null, t('featuresTitle')), h('p', { className: 'pz-panel__sub' }, t('featuresDesc')))),
          features.length === 0
            ? h('p', { className: 'pz-hint' }, t('featuresNone'))
            : features.map(feature => h(SwitchRow, {
              key: feature.id,
              label: t('feature.' + feature.id),
              description: t('feature.' + feature.id + '.desc'),
              enabled: feature.enabled === true,
              locked: feature.locked === true,
              pending: busy === 'toggle:' + feature.id,
              hint: t('featuresLockedHint'),
              onToggle: (next) => toggle(feature.id, next),
            }))),
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' },
            h('h3', null, t('conflictTitle')),
            h('span', { className: 'pz-count' }, warningCount > 0 ? t('overviewConflict', { count: conflicts.length }) : t('overviewNoConflict'))),
          h(ConflictList, { t, conflicts })),
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' }, h('h3', null, t('overviewLinks'))),
          h('div', { className: 'pz-links' }, links.map(item => h('button', {
            key: item.view, type: 'button', className: 'pz-link-btn', onClick: () => { setActiveView(item.view) },
          }, item.label, ' →')))))
    }

    // ---------------------------------------------------------------- facts

    function ProfileView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(() => api.persona.list(), [], initialData)
      const [query, setQuery] = React.useState('')
      const [sectionFilter, setSectionFilter] = React.useState('all')
      const [form, setForm] = React.useState(null)
      const [confirm, setConfirm] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [busy, setBusy] = React.useState('')

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelFacts' })
      }

      const data = remote.data
      const facts = Array.isArray(data.facts) ? data.facts : []
      const stats = data.stats || { sections: 0, facts: facts.length, styles: 0, activeStyles: 0 }
      const needle = query.trim().toLowerCase()
      const visibleFacts = facts.filter(fact => (sectionFilter === 'all' || fact.section === sectionFilter)
        && (needle === '' || [fact.section, t('section.' + fact.section) || '', fact.key, fact.value, fact.source || ''].some(value => String(value).toLowerCase().includes(needle))))

      const mutate = async (label, task, successText) => {
        setBusy(label)
        setNotice(null)
        try {
          const result = await task()
          if (result !== null && typeof result === 'object') remote.setData(result)
          setNotice({ tone: 'ok', text: successText })
          return result
        } catch (error) {
          setNotice({ tone: 'error', text: t('saveFailed', { error: errorText(error) }) })
          return null
        } finally { setBusy('') }
      }
      const saveFact = async () => {
        const checked = validateFactForm(form, t)
        if (checked.ok !== true) { setNotice({ tone: 'error', text: checked.error }); return }
        const wasEdit = form.mode === 'edit'
        const saved = await mutate('fact', () => api.persona.saveFact(checked.payload), wasEdit ? t('factUpdated') : t('factSaved'))
        if (saved !== null) setForm(null)
      }
      const askDelete = (fact) => setConfirm({
        title: t('deleteFactTitle'),
        body: t('deleteFactBody', { section: t('section.' + fact.section), key: fact.key }),
        confirmLabel: t('confirmDelete'),
        run: async () => { await mutate('fact', () => api.persona.deleteFact(fact), t('factDeleted')) },
      })
      const runConfirm = () => { const action = confirm?.run; setConfirm(null); if (typeof action === 'function') action() }

      const factRows = visibleFacts.map(fact => h('tr', { key: factKeyOf(fact) },
        h('td', null, h('span', { className: 'pz-tag' }, t('section.' + fact.section) || fact.section), h('code', { className: 'pz-subtle-code' }, fact.section)),
        h('td', null, h('code', { className: 'pz-key' }, fact.key)),
        h('td', { className: 'pz-cell-value' }, fact.value),
        h('td', null, h('span', { className: 'pz-mono' }, typeof fact.confidence === 'number' ? fact.confidence.toFixed(2) : '—')),
        h('td', null, fact.source || '—'),
        h('td', null, h('div', { className: 'pz-row-actions' },
          h('button', { type: 'button', className: 'pz-btn pz-btn--small', disabled: busy !== '', onClick: () => { setNotice(null); setForm({ mode: 'edit', section: fact.section, key: fact.key, value: fact.value, confidence: typeof fact.confidence === 'number' ? String(fact.confidence) : '' }) } }, t('edit')),
          h('button', { type: 'button', className: 'pz-btn pz-btn--small pz-btn--danger-ghost', disabled: busy !== '', onClick: () => askDelete(fact) }, t('delete'))))))
      let factsContent
      if (facts.length === 0) {
        factsContent = h('div', { className: 'pz-empty pz-empty--table' }, h('strong', null, t('factsEmpty')), h('p', null, t('factsEmptyHint')))
      } else if (visibleFacts.length === 0) {
        factsContent = h('div', { className: 'pz-empty pz-empty--table' }, h('strong', null, t('factsNoMatch')))
      } else {
        factsContent = h('div', { className: 'pz-table-wrap' }, h('table', { className: 'pz-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colSection')), h('th', null, t('colKey')), h('th', null, t('colValue')), h('th', null, t('colConfidence')), h('th', null, t('colSource')), h('th', null, t('colActions')))),
          h('tbody', null, factRows)))
      }

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true || busy !== '' },
        h(PageHead, { eyebrow: 'PROFILE', title: t('factsTitle'), desc: t('factsDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing || busy !== '', onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        notice ? h(Notice, { notice, onClose: () => setNotice(null) }) : null,
        h('div', { className: 'pz-stats pz-stats--3' },
          h(StatTile, { label: t('statFacts'), value: String(stats.facts ?? facts.length), detail: t('factsStatDetail', { total: facts.length }), tone: 'info' }),
          h(StatTile, { label: t('colSection'), value: String(stats.sections ?? 0), detail: SECTIONS.map(id => t('section.' + id)).join(' · ') }),
          h(StatTile, { label: t('statCards'), value: String(stats.activeStyles ?? 0), detail: t('statCardsDetail', { enabled: stats.activeStyles ?? 0, total: stats.styles ?? 0 }) })),
        h('div', { className: 'pz-panel' },
          h('div', { className: 'pz-toolbar' },
            h('label', { className: 'pz-search' }, h('span', { className: 'pz-sr' }, t('searchFacts')), h('input', { type: 'search', value: query, placeholder: t('searchFacts'), disabled: busy !== '', onChange: event => setQuery(event.target.value) })),
            h('label', { className: 'pz-select' }, h('span', { className: 'pz-sr' }, t('allSections')), h('select', { value: sectionFilter, disabled: busy !== '', onChange: event => setSectionFilter(event.target.value) },
              h('option', { value: 'all' }, t('allSections')),
              SECTIONS.map(id => h('option', { key: id, value: id }, t('section.' + id) + ' (' + facts.filter(fact => fact.section === id).length + ')')))),
            h('button', { type: 'button', className: 'pz-btn pz-btn--primary', disabled: busy !== '', onClick: () => { setNotice(null); setForm(blankFact()) } }, h(Icon, { name: 'plus', size: 13 }), t('addFact'))),
          form ? h(FactForm, { t, form, busy: busy !== '', onChange: patch => setForm(current => ({ ...current, ...patch })), onSubmit: saveFact, onCancel: () => setForm(null) }) : null,
          factsContent),
        h(ConfirmDialog, { t, confirm, busy: busy !== '', onCancel: () => { if (busy === '') setConfirm(null) }, onConfirm: runConfirm }))
    }

    // ---------------------------------------------------------------- cards

    function CardsView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(() => api.persona.list(), [], initialData)
      const [query, setQuery] = React.useState('')
      const [channelFilter, setChannelFilter] = React.useState('all')
      const [statusFilter, setStatusFilter] = React.useState('all')
      const [form, setForm] = React.useState(null)
      const [confirm, setConfirm] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [busy, setBusy] = React.useState('')

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelCards' })
      }

      const data = remote.data
      const cards = Array.isArray(data.styles) ? data.styles : []
      const stats = data.stats || { styles: cards.length, activeStyles: cards.filter(card => card.enabled !== false).length }
      const needle = query.trim().toLowerCase()
      const visibleCards = cards.filter(card => (channelFilter === 'all' || card.channel === channelFilter)
        && (statusFilter === 'all' || (statusFilter === 'enabled' ? card.enabled !== false : card.enabled === false))
        && (needle === '' || [card.channel, t('channel.' + card.channel) || '', card.title, card.key, card.rule, ...(card.tags || [])].some(value => String(value).toLowerCase().includes(needle))))

      const mutate = async (label, task, successText) => {
        setBusy(label)
        setNotice(null)
        try {
          const result = await task()
          if (result !== null && typeof result === 'object') remote.setData(result)
          setNotice({ tone: 'ok', text: successText })
          return result
        } catch (error) {
          setNotice({ tone: 'error', text: t('saveFailed', { error: errorText(error) }) })
          return null
        } finally { setBusy('') }
      }
      const saveCard = async () => {
        const checked = validateCardForm(form, t)
        if (checked.ok !== true) { setNotice({ tone: 'error', text: checked.error }); return }
        const wasEdit = form.mode === 'edit'
        const saved = await mutate('card', () => api.persona.saveCard(checked.payload), wasEdit ? t('cardUpdated') : t('cardSaved'))
        if (saved !== null) setForm(null)
      }
      const setCardState = async (card, enabled) => {
        await mutate('card', () => api.persona.setCardEnabled(card.channel, card.key, enabled), t('cardStateUpdated'))
      }
      const askRemove = (card) => setConfirm({
        title: t('removeCardTitle'),
        body: t('removeCardBody', { channel: t('channel.' + card.channel) || card.channel, key: card.key }),
        confirmLabel: t('confirmRemove'),
        run: async () => { await mutate('card', () => api.persona.removeCard(card.channel, card.key), t('cardRemoved')) },
      })
      const runConfirm = () => { const action = confirm?.run; setConfirm(null); if (typeof action === 'function') action() }

      const cardRows = visibleCards.map(card => {
        const active = card.enabled !== false
        return h('tr', { key: cardKeyOf(card) },
          h('td', null, h('button', { type: 'button', className: 'pz-switch pz-switch--small', role: 'switch', 'aria-checked': active, 'aria-label': (active ? t('disable') : t('enable')) + ' ' + (card.title || card.key), disabled: busy !== '', onClick: () => setCardState(card, !active) }, h('span', { className: 'pz-switch__thumb', 'aria-hidden': true }))),
          h('td', null, h('span', { className: 'pz-tag' }, t('channel.' + card.channel) || card.channel)),
          h('td', null, t('area.' + card.area) || card.area),
          h('td', null, h('code', { className: 'pz-key' }, card.key)),
          h('td', null, card.title || card.key),
          h('td', { className: 'pz-cell-rule' }, card.rule),
          h('td', null, h('span', { className: 'pz-mono' }, String(card.priority ?? 50))),
          h('td', null, (card.tags || []).length > 0 ? h('div', { className: 'pz-tags' }, card.tags.map(tag => h('span', { key: tag, className: 'pz-tag pz-tag--soft' }, tag))) : '—'),
          h('td', null, h('div', { className: 'pz-row-actions' },
            h('button', { type: 'button', className: 'pz-btn pz-btn--small', disabled: busy !== '', onClick: () => { setNotice(null); setForm({ mode: 'edit', channel: card.channel, area: card.area, key: card.key, title: card.title || '', rule: card.rule || '', priority: String(card.priority ?? 50), tags: (card.tags || []).join(', '), enabled: active, examples: (card.examples || []).map(example => ({ bad: example.bad || '', good: example.good || '' })) }) } }, t('edit')),
            h('button', { type: 'button', className: 'pz-btn pz-btn--small pz-btn--danger-ghost', disabled: busy !== '', onClick: () => askRemove(card) }, t('remove')))))
      })
      let cardsContent
      if (cards.length === 0) {
        cardsContent = h('div', { className: 'pz-empty pz-empty--table' }, h('strong', null, t('cardsEmpty')), h('p', null, t('cardsEmptyHint')))
      } else if (visibleCards.length === 0) {
        cardsContent = h('div', { className: 'pz-empty pz-empty--table' }, h('strong', null, t('cardsNoMatch')))
      } else {
        cardsContent = h('div', { className: 'pz-table-wrap' }, h('table', { className: 'pz-table pz-table--cards' },
          h('thead', null, h('tr', null,
            h('th', null, t('colState')), h('th', null, t('colChannel')), h('th', null, t('colArea')), h('th', null, t('colKey')), h('th', null, t('colTitle')), h('th', null, t('colRule')), h('th', null, t('colPriority')), h('th', null, t('colTags')), h('th', null, t('colActions')))),
          h('tbody', null, cardRows)))
      }

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true || busy !== '' },
        h(PageHead, { eyebrow: 'RULE CARDS', title: t('cardsTitle'), desc: t('cardsDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing || busy !== '', onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        notice ? h(Notice, { notice, onClose: () => setNotice(null) }) : null,
        h('div', { className: 'pz-stats pz-stats--3' },
          h(StatTile, { label: t('statCards'), value: String(stats.styles ?? cards.length), detail: t('statCardsDetail', { enabled: stats.activeStyles ?? 0, total: stats.styles ?? cards.length }), tone: 'info' }),
          h(StatTile, { label: t('statCards'), value: String(stats.activeStyles ?? 0), detail: t('statusActive'), tone: 'ok' }),
          h(StatTile, { label: t('colChannel'), value: String(new Set(cards.map(card => card.channel)).size), detail: CHANNELS.map(item => t('channel.' + item.id)).join(' · ') })),
        h('div', { className: 'pz-panel' },
          h('div', { className: 'pz-toolbar' },
            h('label', { className: 'pz-search' }, h('span', { className: 'pz-sr' }, t('searchCards')), h('input', { type: 'search', value: query, placeholder: t('searchCards'), disabled: busy !== '', onChange: event => setQuery(event.target.value) })),
            h('label', { className: 'pz-select' }, h('span', { className: 'pz-sr' }, t('allChannels')), h('select', { value: channelFilter, disabled: busy !== '', onChange: event => setChannelFilter(event.target.value) }, h('option', { value: 'all' }, t('allChannels')), CHANNELS.map(item => h('option', { key: item.id, value: item.id }, t('channel.' + item.id))))),
            h('label', { className: 'pz-select' }, h('span', { className: 'pz-sr' }, t('allStatus')), h('select', { value: statusFilter, disabled: busy !== '', onChange: event => setStatusFilter(event.target.value) }, h('option', { value: 'all' }, t('allStatus')), h('option', { value: 'enabled' }, t('onlyEnabled')), h('option', { value: 'disabled' }, t('onlyDisabled')))),
            h('button', { type: 'button', className: 'pz-btn pz-btn--primary', disabled: busy !== '', onClick: () => { setNotice(null); setForm(blankCard()) } }, h(Icon, { name: 'plus', size: 13 }), t('addCard'))),
          form ? h(CardForm, { t, form, busy: busy !== '', onChange: patch => setForm(current => ({ ...current, ...patch })), onSubmit: saveCard, onCancel: () => setForm(null) }) : null,
          cardsContent),
        h(ConfirmDialog, { t, confirm, busy: busy !== '', onCancel: () => { if (busy === '') setConfirm(null) }, onConfirm: runConfirm }))
    }



    // ---------------------------------------------------------------- style

    function StyleView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(() => api.style.get(), [], initialData)
      const [draft, setDraft] = React.useState(null)
      const [phase, setPhase] = React.useState('idle')
      const [note, setNote] = React.useState('')

      React.useEffect(() => {
        if (remote.data !== null && remote.data !== undefined) setDraft({ ...remote.data.selections })
      }, [remote.data])

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelStyle' })
      }

      const data = remote.data
      const scenarios = data.catalog?.scenarios || []
      const groups = data.catalog?.groups || []
      const current = draft ?? data.selections ?? {}
      const changed = scenarios.some(scenario => current[scenario.id] !== data.selections[scenario.id])
      const allStyles = groups.reduce((list, group) => list.concat(group.styles || []), [])
      const styleById = Object.fromEntries(allStyles.map(style => [style.id, style]))

      const save = async () => {
        if (phase === 'saving' || draft === null) return
        setPhase('saving')
        setNote('')
        try {
          const out = await api.style.save(current)
          setPhase('idle')
          remote.setData(out)
          setNote(out.persisted === false ? t('stylePersistedNo') : t('styleSaved'))
        } catch (error) {
          setPhase('idle')
          setNote(t('styleSaveFailed') + '：' + errorText(error))
        }
      }

      const rows = scenarios.map(scenario => {
        const selected = current[scenario.id] ?? scenario.defaultStyle
        const anchor = styleById[selected]?.anchor
        const rules = Array.isArray(styleById[selected]?.rules) ? styleById[selected].rules : []
        return h('div', { key: scenario.id, className: 'pz-style-row' },
          h('div', { className: 'pz-style-label' },
            h('span', { className: 'pz-style-name' }, scenario.name),
            h('span', { className: 'pz-hint' }, scenario.description + ' · ' + scenario.trigger)),
          h('div', { className: 'pz-style-pick' },
            h('select', {
              className: 'pz-style-select',
              value: selected,
              'aria-label': scenario.name + ' ' + t('stylePick'),
              disabled: phase === 'saving',
              onChange: event => {
                const next = { ...current }
                next[scenario.id] = event.target.value
                setDraft(next)
                setNote('')
              },
            }, groups.map(group => h('optgroup', { key: group.id, label: group.name },
              group.styles.map(style => h('option', { key: style.id, value: style.id, title: style.anchor }, group.name + ' · ' + style.name))))),
            anchor ? h('span', { className: 'pz-hint' }, t('styleAnchor', { anchor })) : null,
            rules.length > 0 ? h('span', { className: 'pz-hint' }, t('styleRules', { rules: rules.join('；') })) : null))
      })

      const preview = data.section?.text === '' ? t('stylePreviewEmpty') : (data.section?.text || '')
      const words = (data.bannedWords || []).length > 0 ? data.bannedWords.join('、') : '—'
      const check = data.check || { enabled: true, checked: 0, hits: 0, commentHits: 0 }

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true || phase === 'saving' },
        h(PageHead, { eyebrow: 'STYLE', title: t('styleTitle'), desc: t('styleDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing || phase === 'saving', onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        data.enabled === false ? h('div', { className: 'pz-banner pz-banner--warn', role: 'status' }, t('styleOffNote')) : null,
        h('div', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' }, h('h3', null, t('styleTitle')), h('span', { className: 'pz-panel__sub' }, t('styleOrderNote'))),
          rows.length === 0 ? h('div', { className: 'pz-empty pz-empty--table' }, h('strong', null, t('previewNoPresets'))) : rows,
          h('div', { className: 'pz-form__actions' },
            h('span', { className: 'pz-hint' }, note || (changed ? '' : t('styleUnchanged'))),
            h('button', { type: 'button', className: 'pz-btn pz-btn--primary', disabled: phase === 'saving' || !changed, onClick: save }, phase === 'saving' ? t('styleSaving') : t('styleSave')))),
        h('div', { className: 'pz-panel' },
          h('p', { className: 'pz-hint' }, t('styleWords') + '：' + words),
          h('p', { className: 'pz-hint' }, check.enabled === false ? t('styleCheckOff') : t('styleCheckLine', { checked: check.checked ?? 0, hits: check.hits ?? 0, comments: check.commentHits ?? 0 })),
          h('details', { className: 'pz-details' },
            h('summary', null, t('stylePreview')),
            h('pre', { className: 'pz-pre' }, preview))))
    }

    // -------------------------------------------------------------- preview

    function priorityNote(t, section, budgets) {
      if (section.id === 'style') return t('previewPriorityNoteStyle')
      if (section.id === 'profile') return t('previewPriorityNoteProfile', { order: section.order, perSection: budgets.profilePerSection ?? 3, budget: budgets.profileMaxInjectChars ?? 1200 })
      return t('previewPriorityNoteCards', { order: section.order, chat: budgets.chatMaxInjectChars ?? 600, engineering: budgets.engineeringMaxInjectChars ?? 900 })
    }

    function FactsTable({ t, facts, excluded }) {
      if (facts.length === 0) return h('p', { className: 'pz-hint' }, t('previewNoFacts'))
      return h('div', { className: 'pz-table-wrap' }, h('table', { className: 'pz-table' },
        h('thead', null, h('tr', null,
          h('th', null, t('colSection')), h('th', null, t('colKey')), h('th', null, t('colValue')), h('th', null, t('colConfidence')), h('th', null, t('colSource')), excluded ? h('th', null, t('conflictTitle')) : null)),
        h('tbody', null, facts.map(fact => h('tr', { key: factKeyOf(fact) },
          h('td', null, h('span', { className: 'pz-tag' }, t('section.' + fact.section) || fact.section)),
          h('td', null, h('code', { className: 'pz-key' }, fact.key)),
          h('td', { className: 'pz-cell-value' }, fact.value),
          h('td', null, h('span', { className: 'pz-mono' }, typeof fact.confidence === 'number' ? fact.confidence.toFixed(2) : '—')),
          h('td', null, fact.source || '—'),
          excluded ? h('td', null, h('span', { className: 'pz-badge pz-badge--muted' }, reasonText(t, fact.reason) || '—')) : null)))))
    }

    function CardsTable({ t, cards, excluded }) {
      if (cards.length === 0) return h('p', { className: 'pz-hint' }, t('previewNoCards'))
      return h('div', { className: 'pz-table-wrap' }, h('table', { className: 'pz-table pz-table--cards' },
        h('thead', null, h('tr', null,
          !excluded ? h('th', null, t('previewRank')) : null,
          h('th', null, t('colChannel')), h('th', null, t('colTitle')), h('th', null, t('colRule')), h('th', null, t('colPriority')), h('th', null, t('colSource')), excluded ? h('th', null, t('conflictTitle')) : null)),
        h('tbody', null, cards.map(card => h('tr', { key: cardKeyOf(card) },
          !excluded ? h('td', null, h('span', { className: 'pz-mono' }, card.rank === null ? '—' : String(card.rank + 1))) : null,
          h('td', null, h('span', { className: 'pz-tag' }, t('channel.' + card.channel) || card.channel)),
          h('td', null, card.title || card.key),
          h('td', { className: 'pz-cell-rule' }, card.rule),
          h('td', null, h('span', { className: 'pz-mono' }, String(card.priority))),
          h('td', null, card.source || '—'),
          excluded ? h('td', null, h('span', { className: 'pz-badge pz-badge--muted' }, reasonText(t, card.reason) || '—')) : null)))))
    }

    function PreviewView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(() => api.preview(), [], initialData)

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelPreview' })
      }

      const data = remote.data
      const sections = Array.isArray(data.sections) ? data.sections : []
      const effective = data.effective || { facts: [], cards: [], presets: [], counts: {} }
      const budgets = data.budgets || {}
      const conflicts = Array.isArray(data.conflicts) ? data.conflicts : []
      const includedFacts = effective.facts.filter(fact => fact.included)
      const excludedFacts = effective.facts.filter(fact => !fact.included)
      const includedCards = effective.cards.filter(card => card.included)
      const excludedCards = effective.cards.filter(card => !card.included)
      const presets = effective.presets || []

      const orderStrip = h('div', { className: 'pz-order' }, sections.map((section, index) => h('span', { key: section.id, className: 'pz-order__item' },
        index > 0 ? h('span', { className: 'pz-order__arrow', 'aria-hidden': true }, '→') : null,
        h('span', { className: 'pz-tag' }, t('source.' + section.id)),
        h('span', { className: 'pz-mono' }, String(section.order)))))
      const sectionCards = sections.map(section => h('article', { key: section.id, className: 'pz-panel' },
        h('div', { className: 'pz-panel__head' },
          h('div', null,
            h('h3', null, t('source.' + section.id), ' ', h('span', { className: 'pz-badge pz-badge--' + statusTone(section.status) }, statusText(t, section.status))),
            h('p', { className: 'pz-panel__sub' }, t('previewSourceLine', { route: section.route, name: section.promptName, order: section.order }))),
          h('span', { className: 'pz-count' }, t('previewChars', { chars: (section.text || '').length }))),
        h('p', { className: 'pz-hint' }, priorityNote(t, section, budgets)),
        section.text !== ''
          ? h('details', { className: 'pz-details' }, h('summary', null, t('previewShowBlock')), h('pre', { className: 'pz-pre' }, section.text))
          : h('p', { className: 'pz-empty-inline' }, t('previewEmptyBlock') + ' · ' + statusText(t, section.status))))
      const factsPanel = h('section', { className: 'pz-panel' },
        h('div', { className: 'pz-panel__head' }, h('h3', null, t('previewFactsIncluded')), h('span', { className: 'pz-count' }, String(includedFacts.length))),
        h(FactsTable, { t, facts: includedFacts, excluded: false }),
        excludedFacts.length > 0 ? h('div', null, h('h3', { className: 'pz-subhead' }, t('previewFactsExcluded')), h(FactsTable, { t, facts: excludedFacts, excluded: true })) : null)
      const cardsPanel = h('section', { className: 'pz-panel' },
        h('div', { className: 'pz-panel__head' }, h('h3', null, t('previewCardsIncluded')), h('span', { className: 'pz-count' }, String(includedCards.length))),
        h(CardsTable, { t, cards: includedCards, excluded: false }),
        excludedCards.length > 0 ? h('div', null, h('h3', { className: 'pz-subhead' }, t('previewCardsExcluded')), h(CardsTable, { t, cards: excludedCards, excluded: true })) : null)
      const presetRules = presets.filter(preset => Array.isArray(preset.rules) && preset.rules.length > 0)
      const presetsPanel = h('section', { className: 'pz-panel' },
        h('div', { className: 'pz-panel__head' }, h('h3', null, t('previewPresets')), h('span', { className: 'pz-count' }, String(presets.length))),
        presets.length === 0
          ? h('p', { className: 'pz-hint' }, t('previewNoPresets'))
          : h('div', { className: 'pz-table-wrap' }, h('table', { className: 'pz-table' },
            h('thead', null, h('tr', null, h('th', null, t('scenario')), h('th', null, t('stylePick')), h('th', null, t('colSource')))),
            h('tbody', null, presets.map(preset => h('tr', { key: preset.scenario },
              h('td', null, preset.scenarioName),
              h('td', null, (preset.groupName ? preset.groupName + ' · ' : '') + preset.styleName),
              h('td', null, h('code', { className: 'pz-key' }, preset.styleId))))))),
        presetRules.length > 0
          ? h('details', { className: 'pz-details' },
            h('summary', null, t('previewStyleRules')),
            h('ul', { className: 'pz-recent-list' }, presetRules.map(preset => h('li', { key: preset.scenario, className: 'pz-recent' },
              h('span', { className: 'pz-tag' }, preset.scenarioName),
              h('span', null, preset.rules.join('；'))))))
          : null)

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true },
        h(PageHead, { eyebrow: 'EFFECTIVE RULES', title: t('previewTitle'), desc: t('previewDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing, onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' }, h('h3', null, t('previewOrder'))),
          orderStrip,
          h('p', { className: 'pz-hint' }, t('previewConflictHint'))),
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' }, h('h3', null, t('conflictTitle')), h('span', { className: 'pz-count' }, String(conflicts.length))),
          h(ConflictList, { t, conflicts })),
        sectionCards,
        factsPanel,
        cardsPanel,
        presetsPanel,
        h('p', { className: 'pz-hint' }, t('previewStorageNote')))
    }

    // -------------------------------------------------------------- quality

    function QualityView({ t, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createApi()
      const api = apiRef.current
      const remote = useRemote(() => api.style.get(), [], initialData)

      if (remote.data === null || remote.data === undefined) {
        return remote.status === 'error'
          ? h(ErrorState, { t, error: remote.error, onRetry: remote.reload })
          : h(LoadingState, { t, label: 'labelQuality' })
      }

      const data = remote.data
      const check = data.check || { enabled: true, checked: 0, hits: 0, byWord: {}, commentHits: 0, recent: [], recentComments: [] }
      const entries = Object.entries(check.byWord || {}).sort((a, b) => b[1] - a[1])
      const max = Math.max(1, ...entries.map(entry => entry[1]))
      const recent = Array.isArray(check.recent) ? check.recent.slice(-10).reverse() : []
      const comments = Array.isArray(check.recentComments) ? check.recentComments.slice(-5).reverse() : []
      const rate = check.checked > 0 ? check.hits / check.checked : null

      return h('section', { className: 'pz-workspace', 'aria-busy': remote.refreshing === true },
        h(PageHead, { eyebrow: 'EXPRESSION QUALITY', title: t('qualityTitle'), desc: t('qualityDesc') },
          h('button', { type: 'button', className: 'pz-btn', disabled: remote.refreshing, onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'pz-banner pz-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        check.enabled === false ? h('div', { className: 'pz-banner pz-banner--warn', role: 'status' }, t('qualityOff')) : null,
        h('div', { className: 'pz-stats pz-stats--4' },
          h(StatTile, { label: t('qualityChecked'), value: String(check.checked ?? 0), detail: t('qualityCheckedDetail'), tone: 'info' }),
          h(StatTile, { label: t('qualityHits'), value: String(check.hits ?? 0), detail: t('qualityHitsDetail'), tone: (check.hits ?? 0) > 0 ? 'warn' : 'ok' }),
          h(StatTile, { label: t('qualityComments'), value: String(check.commentHits ?? 0), detail: t('qualityCommentsDetail') }),
          h(StatTile, { label: t('qualityRate'), value: formatPercent(rate), detail: t('qualityRateDetail') })),
        h('section', { className: 'pz-panel' },
          h('div', { className: 'pz-panel__head' }, h('h3', null, t('qualityWordsTitle'))),
          check.checked === 0
            ? h('p', { className: 'pz-hint' }, t('qualityNoChecks'))
            : entries.length === 0
              ? h('p', { className: 'pz-hint' }, t('qualityNoHits'))
              : h('div', { className: 'pz-words' }, entries.map(entry => h('div', { key: entry[0], className: 'pz-word' },
                h('span', { className: 'pz-word__name' }, entry[0]),
                h('span', { className: 'pz-word__track' }, h('i', { style: { width: Math.round((entry[1] / max) * 100) + '%' } })),
                h('span', { className: 'pz-word__count' }, String(entry[1])))))),
        h('div', { className: 'pz-two-col' },
          h('section', { className: 'pz-panel' },
            h('div', { className: 'pz-panel__head' }, h('h3', null, t('qualityRecentTitle'))),
            recent.length === 0
              ? h('p', { className: 'pz-hint' }, t('qualityNoRecent'))
              : h('ul', { className: 'pz-recent-list' }, recent.map((item, index) => h('li', { key: index, className: 'pz-recent' },
                h('code', { className: 'pz-mono' }, formatTime(item.at)),
                h('span', null, (item.words || []).join('、')))))),
          h('section', { className: 'pz-panel' },
            h('div', { className: 'pz-panel__head' }, h('h3', null, t('qualityRecentComments'))),
            comments.length === 0
              ? h('p', { className: 'pz-hint' }, t('qualityNoRecent'))
              : h('ul', { className: 'pz-recent-list' }, comments.map((item, index) => h('li', { key: index, className: 'pz-recent' }, h('code', { className: 'pz-key' }, String(item))))))),
        h('p', { className: 'pz-hint' }, t('qualityMemoryNote')))
    }

    // ------------------------------------------------------------------ hub

    function PersonalizationPage(props) {
      const t = makeT(typeof props?.t === 'function' ? props.t : fallbackT)
      const view = useActiveView()
      const navRef = React.useRef(null)
      const onTabKeyDown = (event) => {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
        if (!keys.includes(event.key)) return
        event.preventDefault()
        const index = Math.max(0, VIEW_IDS.indexOf(view))
        const count = VIEW_IDS.length
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + count) % count
        setActiveView(VIEW_IDS[next])
        const buttons = navRef.current !== null ? navRef.current.querySelectorAll('[role="tab"]') : []
        const target = buttons[next]
        if (target !== undefined && typeof target.focus === 'function') target.focus()
      }
      let body
      if (view === 'profile') body = h(ProfileView, { t })
      else if (view === 'cards') body = h(CardsView, { t })
      else if (view === 'style') body = h(StyleView, { t })
      else if (view === 'preview') body = h(PreviewView, { t })
      else if (view === 'quality') body = h(QualityView, { t })
      else body = h(OverviewView, { t })

      return h('div', { className: 'pz-root', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
        h('style', null, CSS),
        h('header', { className: 'pz-header' },
          h('div', { className: 'pz-brand' },
            h('div', { className: 'pz-brand__mark', 'aria-hidden': true }, h('span', null), h('span', null), h('span', null)),
            h('div', { className: 'pz-brand__text' },
              h('h1', null, t('panelName'), h('span', { className: 'pz-version' }, t('versionLabel'))),
              h('p', null, t('subtitle')))),
          h('nav', { ref: navRef, role: 'tablist', 'aria-label': t('panelName'), className: 'pz-nav', onKeyDown: onTabKeyDown },
            VIEWS.map(entry => h('button', {
              key: entry.id, id: 'pz-tab-' + entry.id, type: 'button', role: 'tab',
              'aria-selected': view === entry.id, 'aria-controls': 'pz-tabpanel',
              tabIndex: view === entry.id ? 0 : -1,
              className: view === entry.id ? 'pz-tab is-active' : 'pz-tab',
              onClick: () => setActiveView(entry.id),
            }, t(entry.labelKey))))),
        h('main', { id: 'pz-tabpanel', role: 'tabpanel', 'aria-labelledby': 'pz-tab-' + view, className: 'pz-content' }, body))
    }

    // ------------------------------------------------------------------ CSS

    const CSS = [
      '.pz-root,.pz-overlay{',
      '  --pz-border:var(--dsw-alias-border-l2);',
      '  --pz-line:var(--dsw-alias-border-l1);',
      '  --pz-surface:var(--dsw-alias-bg-layer-1);',
      '  --pz-raised:var(--dsw-alias-bg-layer-2);',
      '  --pz-muted:var(--dsw-alias-label-secondary);',
      '  --pz-faint:var(--dsw-alias-label-tertiary);',
      '  --pz-text:var(--dsw-alias-label-primary);',
      '  --pz-accent:var(--dsw-alias-state-business-primary);',
      '  --pz-accent-bg:var(--dsw-alias-state-business-tertiary);',
      '  --pz-ok:var(--dsw-alias-state-success-primary);',
      '  --pz-ok-bg:var(--dsw-alias-state-success-tertiary);',
      '  --pz-warn:var(--dsw-alias-state-warn-primary);',
      '  --pz-warn-bg:var(--dsw-alias-state-warn-tertiary);',
      '  --pz-danger:var(--dsw-alias-state-error-primary);',
      '  --pz-danger-bg:var(--dsw-alias-state-error-secondary);',
      '  --pz-on-accent:var(--dsw-alias-label-on-color);',
      '  --pz-soft:color-mix(in srgb,var(--pz-text) 7%,transparent);',
      '  --pz-mono:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;',
      '}',
      '.pz-root{color:var(--pz-text);font-size:13px;line-height:20px}',
      '.pz-root *,.pz-overlay *{box-sizing:border-box}',
      '.pz-header{flex:none;display:flex;flex-direction:column;gap:14px;padding:20px 28px 0;border-bottom:0.5px solid var(--pz-line)}',
      '.pz-brand{display:flex;align-items:center;gap:12px}',
      '.pz-brand__mark{width:36px;height:36px;border-radius:10px;background:var(--pz-accent-bg);display:flex;align-items:flex-end;justify-content:center;gap:3px;padding-bottom:9px;flex:none}',
      '.pz-brand__mark span{display:block;width:4px;border-radius:2px;background:var(--pz-accent)}',
      '.pz-brand__mark span:nth-child(1){height:8px;opacity:.72}.pz-brand__mark span:nth-child(2){height:15px}.pz-brand__mark span:nth-child(3){height:11px;opacity:.86}',
      '.pz-brand__text{min-width:0}',
      '.pz-brand h1{margin:0;font-size:19px;line-height:26px;font-weight:650;display:flex;align-items:center;gap:8px;color:var(--pz-text)}',
      '.pz-version{font:500 10.5px/16px var(--pz-mono);padding:0 6px;border-radius:5px;border:0.5px solid var(--pz-border);color:var(--pz-muted)}',
      '.pz-brand p{margin:1px 0 0;color:var(--pz-muted);font-size:12px;line-height:18px}',
      '.pz-nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}',
      '.pz-nav::-webkit-scrollbar{display:none}',
      '.pz-tab{position:relative;border:0;background:transparent;color:var(--pz-muted);font:inherit;font-size:13px;padding:8px 12px 11px;border-radius:8px 8px 0 0;cursor:pointer;white-space:nowrap}',
      '.pz-tab:hover{color:var(--pz-text);background:var(--pz-soft)}',
      '.pz-tab.is-active{color:var(--pz-accent);font-weight:600}',
      '.pz-tab.is-active::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--pz-accent)}',
      '.pz-tab:focus-visible,.pz-btn:focus-visible,.pz-icon-btn:focus-visible,.pz-link:focus-visible,.pz-link-btn:focus-visible,.pz-switch:focus-visible{outline:2px solid var(--pz-accent);outline-offset:2px}',
      '.pz-content{flex:1;min-height:0;overflow:auto;padding:20px 28px 36px}',
      '.pz-workspace{max-width:1240px;margin:0 auto;display:flex;flex-direction:column;gap:16px}',
      '.pz-page-head{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap}',
      '.pz-page-head__text{flex:1;min-width:220px}',
      '.pz-eyebrow{margin:0 0 4px;font:600 10px/14px var(--pz-mono);letter-spacing:.12em;color:var(--pz-accent)}',
      '.pz-page-head h2{margin:0;font-size:20px;line-height:28px;font-weight:650;letter-spacing:-.01em}',
      '.pz-page-desc{margin:4px 0 0;color:var(--pz-muted);font-size:12.5px;max-width:760px}',
      '.pz-page-head__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pz-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:0 12px;border-radius:8px;border:0.5px solid var(--pz-border);background:transparent;color:var(--pz-text);font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}',
      '.pz-btn:hover:not(:disabled){background:var(--pz-soft)}',
      '.pz-btn:disabled{opacity:.58;cursor:default}',
      '.pz-btn--primary{background:var(--pz-accent);border-color:var(--pz-accent);color:var(--pz-on-accent)}',
      '.pz-btn--primary:hover:not(:disabled){background:var(--pz-accent);border-color:var(--pz-accent);filter:brightness(1.06)}',
      '.pz-btn--danger{background:var(--pz-danger);border-color:var(--pz-danger);color:var(--pz-on-accent)}',
      '.pz-btn--danger:hover:not(:disabled){filter:brightness(1.06)}',
      '.pz-btn--danger-ghost{color:var(--pz-danger)}',
      '.pz-btn--small{min-height:26px;padding:0 9px;font-size:11.5px}',
      '.pz-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:var(--pz-muted);cursor:pointer;flex:none}',
      '.pz-icon-btn:hover:not(:disabled){background:var(--pz-soft);color:var(--pz-text)}',
      '.pz-icon-btn:disabled{opacity:.58;cursor:default}',
      '.pz-link{border:0;background:transparent;color:var(--pz-accent);font:inherit;font-size:12px;cursor:pointer;padding:0}',
      '.pz-link:hover:not(:disabled){text-decoration:underline}.pz-link:disabled{opacity:.58}',
      '.pz-link-btn{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:9px;border:0.5px solid var(--pz-border);background:var(--pz-surface);color:var(--pz-text);font:inherit;font-size:12px;cursor:pointer}',
      '.pz-link-btn:hover{background:var(--pz-soft);border-color:var(--pz-accent)}',
      '.pz-links{display:flex;flex-wrap:wrap;gap:8px}',
      '.pz-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}',
      '.pz-mono{font-family:var(--pz-mono);font-size:11.5px}',
      '.pz-hint{color:var(--pz-muted);font-size:11.5px;margin:6px 0 0;line-height:17px}',
      '.pz-count{display:inline-flex;align-items:center;justify-content:center;min-width:22px;padding:1px 7px;border-radius:999px;background:var(--pz-soft);color:var(--pz-muted);font-size:11px;line-height:18px;font-weight:500;white-space:nowrap}',
      '.pz-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:10.5px;line-height:17px;font-weight:600;white-space:nowrap;vertical-align:middle}',
      '.pz-badge--ok{background:var(--pz-ok-bg);color:var(--pz-ok)}',
      '.pz-badge--warn{background:var(--pz-warn-bg);color:var(--pz-warn)}',
      '.pz-badge--info{background:var(--pz-accent-bg);color:var(--pz-accent)}',
      '.pz-badge--muted{background:var(--pz-soft);color:var(--pz-muted)}',
      '.pz-notice{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:9px;border:0.5px solid var(--pz-border);background:var(--pz-surface);font-size:12.5px}',
      '.pz-notice--ok{border-color:var(--pz-ok);color:var(--pz-ok)}',
      '.pz-notice--warn{border-color:var(--pz-warn);color:var(--pz-warn)}',
      '.pz-notice--error{border-color:var(--pz-danger);color:var(--pz-danger)}',
      '.pz-banner{padding:10px 12px;border-radius:9px;font-size:12.5px;border:0.5px solid var(--pz-border);background:var(--pz-surface)}',
      '.pz-banner--warn{color:var(--pz-warn);border-color:var(--pz-warn)}',
      '.pz-stats{display:grid;gap:10px}.pz-stats--4{grid-template-columns:repeat(4,minmax(0,1fr))}.pz-stats--3{grid-template-columns:repeat(3,minmax(0,1fr))}',
      '.pz-stat{border:0.5px solid var(--pz-border);border-radius:12px;padding:13px 14px;background:var(--dsw-alias-bg-base);min-width:0}',
      '.pz-stat__label{margin:0;color:var(--pz-muted);font-size:11.5px;line-height:17px}',
      '.pz-stat__value{margin:4px 0 2px;font-size:20px;line-height:27px;font-weight:650;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pz-stat__detail{margin:0;color:var(--pz-muted);font-size:11px;line-height:16px}',
      '.pz-stat--ok .pz-stat__value{color:var(--pz-ok)}.pz-stat--warn .pz-stat__value{color:var(--pz-warn)}.pz-stat--danger .pz-stat__value{color:var(--pz-danger)}.pz-stat--info .pz-stat__value{color:var(--pz-accent)}.pz-stat--muted .pz-stat__value{color:var(--pz-muted)}',
      '.pz-panel{border:0.5px solid var(--pz-border);border-radius:13px;background:var(--dsw-alias-bg-base);min-width:0;padding:14px 16px}',
      '.pz-panel__head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}',
      '.pz-panel__head h3{margin:0;font-size:13.5px;line-height:20px;font-weight:620}',
      '.pz-panel__sub{margin:2px 0 0;color:var(--pz-muted);font-size:11.5px;line-height:17px}',
      '.pz-subhead{margin:14px 0 6px;font-size:12px;font-weight:620;color:var(--pz-muted)}',
      '.pz-two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}',
      '.pz-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 0;border-top:0.5px solid var(--pz-line)}',
      '.pz-row:first-child{border-top:0}',
      '.pz-row__text{display:flex;flex-direction:column;min-width:0;gap:2px}',
      '.pz-row__name{font-size:12.5px;font-weight:600;color:var(--pz-text)}',
      '.pz-row__desc{font-size:12px;color:var(--pz-muted);line-height:18px}',
      '.pz-row__note{font-size:11px;color:var(--pz-warn)}',
      '.pz-switch{position:relative;width:34px;height:19px;padding:0;border-radius:999px;border:1px solid var(--pz-border);background:var(--pz-soft);cursor:pointer;flex:none}',
      '.pz-switch[aria-checked="true"]{background:var(--pz-accent);border-color:var(--pz-accent)}',
      '.pz-switch:disabled{opacity:.55;cursor:default}',
      '.pz-switch__thumb{position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:var(--pz-on-accent);transition:left 120ms ease}',
      '.pz-switch[aria-checked="true"] .pz-switch__thumb{left:17px}',
      '.pz-switch--small{width:30px;height:17px}.pz-switch--small .pz-switch__thumb{width:11px;height:11px}.pz-switch--small[aria-checked="true"] .pz-switch__thumb{left:15px}',
      '.pz-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}',
      '.pz-search{flex:1;min-width:180px;display:flex}.pz-search input{width:100%;min-height:30px;padding:0 10px;border-radius:8px;border:0.5px solid var(--pz-border);background:var(--dsw-alias-bg-base);color:var(--pz-text);font:inherit;font-size:12px}',
      '.pz-select{display:flex}.pz-select select{min-height:30px;padding:0 8px;border-radius:8px;border:0.5px solid var(--pz-border);background:var(--dsw-alias-bg-base);color:var(--pz-text);font:inherit;font-size:12px}',
      '.pz-search input:focus-visible,.pz-select select:focus-visible,.pz-field input:focus-visible,.pz-field select:focus-visible,.pz-field textarea:focus-visible,.pz-style-select:focus-visible{outline:2px solid var(--pz-accent);outline-offset:1px}',
      '.pz-table-wrap{overflow-x:auto;border:0.5px solid var(--pz-line);border-radius:10px}',
      '.pz-table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}',
      '.pz-table th{font-weight:500;color:var(--pz-muted);font-size:11px;white-space:nowrap;padding:8px 10px;background:var(--pz-surface);border-bottom:0.5px solid var(--pz-line)}',
      '.pz-table td{padding:9px 10px;border-top:0.5px solid var(--pz-line);vertical-align:top;line-height:18px}',
      '.pz-table tbody tr:first-child td{border-top:0}',
      '.pz-table--cards{min-width:880px}',
      '.pz-cell-value,.pz-cell-rule{min-width:160px;max-width:360px;white-space:pre-wrap;overflow-wrap:anywhere}',
      '.pz-key{font:11.5px/17px var(--pz-mono);color:var(--pz-text);overflow-wrap:anywhere}',
      '.pz-subtle-code{display:block;font:10px/15px var(--pz-mono);color:var(--pz-muted);margin-top:2px}',
      '.pz-tag{display:inline-flex;align-items:center;padding:1px 7px;border-radius:5px;font-size:11px;line-height:17px;white-space:nowrap;background:var(--pz-accent-bg);color:var(--pz-accent)}',
      '.pz-tag--soft{background:var(--pz-soft);color:var(--pz-muted)}',
      '.pz-tags{display:flex;gap:4px;flex-wrap:wrap;max-width:170px}',
      '.pz-row-actions{display:flex;gap:6px;white-space:nowrap}',
      '.pz-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;padding:28px 16px;color:var(--pz-muted)}',
      '.pz-empty strong{font-size:13px;color:var(--pz-text);font-weight:600}.pz-empty p{margin:0;font-size:12px}',
      '.pz-empty--table{border:0.5px dashed var(--pz-border);border-radius:10px;min-height:140px}',
      '.pz-empty--panel{min-height:180px}',
      '.pz-empty-inline{margin:6px 0 0;padding:10px 12px;border:0.5px dashed var(--pz-border);border-radius:9px;color:var(--pz-muted);font-size:12px}',
      '.pz-form{border:0.5px solid var(--pz-border);border-radius:11px;background:var(--pz-surface);padding:14px;margin:0 0 12px;display:flex;flex-direction:column;gap:10px}',
      '.pz-form__head{display:flex;align-items:center;justify-content:space-between}',
      '.pz-form__head h3{margin:0;font-size:13.5px;font-weight:620}',
      '.pz-form__grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}',
      '.pz-form__grid--3{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr)}',
      '.pz-form__grid--title{grid-template-columns:minmax(0,1.8fr) minmax(100px,.4fr)}',
      '.pz-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:11.5px;color:var(--pz-muted)}',
      '.pz-field>span{display:flex;justify-content:space-between;align-items:center;gap:8px}',
      '.pz-field--short{max-width:none}',
      '.pz-field input,.pz-field select,.pz-field textarea{width:100%;min-height:30px;padding:5px 8px;border-radius:8px;border:0.5px solid var(--pz-border);background:var(--dsw-alias-bg-base);color:var(--pz-text);font:inherit;font-size:12.5px}',
      '.pz-field textarea{resize:vertical;line-height:18px}',
      '.pz-counter{font:10.5px var(--pz-mono);color:var(--pz-muted)}',
      '.pz-form__actions{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding-top:2px}',
      '.pz-form__actions .pz-hint{margin:0 auto 0 0}',
      '.pz-check{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--pz-text)}.pz-check input{accent-color:var(--pz-accent);width:14px;height:14px}',
      '.pz-examples{display:flex;flex-direction:column;gap:8px;padding:10px;border:0.5px dashed var(--pz-border);border-radius:9px}',
      '.pz-examples__head{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:var(--pz-muted)}',
      '.pz-example{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 26px;gap:8px;align-items:end}',
      '.pz-example__remove{margin-bottom:4px}',
      '.pz-dialog{width:min(420px,calc(100vw - 32px));border-radius:14px;border:0.5px solid var(--pz-border);background:var(--pz-raised);color:var(--pz-text);padding:18px;font-size:13px}',
      '.pz-dialog h3{margin:0 0 6px;font-size:15px;line-height:22px}.pz-dialog p{margin:0;color:var(--pz-muted);line-height:20px}',
      '.pz-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}',
      '.pz-overlay{position:fixed;inset:0;z-index:1000;background:var(--dsw-alias-bg-mask-1,var(--pz-soft));display:flex;align-items:center;justify-content:center;padding:16px;color:var(--pz-text);font-size:13px}',
      '.pz-conflicts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}',
      '.pz-conflict{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:18px;padding:7px 9px;border-radius:8px;border-left:2px solid var(--pz-line);background:var(--pz-surface)}',
      '.pz-conflict--warn{border-left-color:var(--pz-warn)}',
      '.pz-conflict--info{border-left-color:var(--pz-accent)}',
      '.pz-conflict__text{min-width:0;color:var(--pz-text)}',
      '.pz-order{display:flex;flex-wrap:wrap;align-items:center;gap:6px}',
      '.pz-order__item{display:inline-flex;align-items:center;gap:6px}',
      '.pz-order__arrow{color:var(--pz-muted)}',
      '.pz-details{margin-top:10px}',
      '.pz-details summary{cursor:pointer;font-size:12px;color:var(--pz-muted)}',
      '.pz-pre{margin:8px 0 0;padding:12px;border-radius:8px;background:var(--pz-surface);color:var(--pz-text);font:11.5px/1.65 var(--pz-mono);white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto}',
      '.pz-style-row{display:grid;grid-template-columns:minmax(160px,220px) minmax(220px,1fr);gap:12px;align-items:center;padding:12px 0;border-bottom:0.5px solid var(--pz-line)}',
      '.pz-style-label{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.pz-style-name{font-size:13px;color:var(--pz-text)}',
      '.pz-style-pick{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.pz-style-select{width:100%;min-height:30px;padding:0 8px;border-radius:8px;border:0.5px solid var(--pz-border);background:var(--dsw-alias-bg-base);color:var(--pz-text);font:inherit;font-size:12.5px}',
      '.pz-words{display:flex;flex-direction:column;gap:4px}',
      '.pz-word{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12px}',
      '.pz-word__name{width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:none}',
      '.pz-word__track{flex:1;height:7px;border-radius:999px;background:var(--pz-soft);overflow:hidden}',
      '.pz-word__track i{display:block;height:100%;border-radius:inherit;background:var(--pz-warn)}',
      '.pz-word__count{width:30px;text-align:right;font:11px var(--pz-mono);color:var(--pz-muted);flex:none}',
      '.pz-recent-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}',
      '.pz-recent{display:flex;align-items:baseline;gap:10px;padding:7px 0;border-top:0.5px solid var(--pz-line);font-size:12px}',
      '.pz-recent:first-child{border-top:0;padding-top:0}',
      '@media (max-width:1040px){.pz-stats--4{grid-template-columns:repeat(2,minmax(0,1fr))}.pz-stats--3{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media (max-width:860px){.pz-two-col{grid-template-columns:minmax(0,1fr)}.pz-form__grid--3{grid-template-columns:repeat(2,minmax(0,1fr))}.pz-style-row{grid-template-columns:minmax(0,1fr)}}',
      '@media (max-width:640px){.pz-header{padding:14px 14px 0}.pz-content{padding:14px 14px 28px}.pz-stats--4,.pz-stats--3{grid-template-columns:repeat(2,minmax(0,1fr))}.pz-form__grid,.pz-form__grid--3,.pz-form__grid--title,.pz-example{grid-template-columns:minmax(0,1fr)}.pz-example__remove{margin:0}.pz-row-actions{flex-wrap:wrap}}',
    ].join('\n')

    // ---------------------------------------------------------------- apply

    function apply(ctx) {
      if (ctx === null || typeof ctx !== 'object') return
      const alreadyDone = (error) => /already has/u.test(String(error && error.message))
      const tolerant = (register) => {
        try { return register() } catch (error) { if (alreadyDone(error)) return () => {}; throw error }
      }
      if (ctx.locale !== undefined && ctx.locale !== null && typeof ctx.locale.register === 'function') {
        const register = () => ctx.locale.register(NS, STRINGS)
        try {
          if (typeof ctx.effect === 'function') tolerant(() => ctx.effect(register, 'personalization:locale'))
          else tolerant(register)
        } catch (error) {
          try { console.warn('[dsh-personalization] locale unavailable', error) } catch { /* ignore */ }
        }
        if (typeof ctx.locale.bind === 'function') {
          try { const bound = ctx.locale.bind(NS); fallbackT = (key) => bound(key) } catch { /* keep zh fallback */ }
        }
      }

      const openView = (view) => {
        if (VIEW_IDS.includes(view)) setActiveView(view)
        let layout = ctx.layout
        if (layout === null || layout === undefined) {
          try { if (typeof ctx.get === 'function') layout = ctx.get('layout') } catch { layout = undefined }
        }
        if (layout !== null && layout !== undefined && typeof layout.selectPanel === 'function') {
          try { layout.selectPanel(PANEL_ID) } catch (error) {
            try { console.warn('[dsh-personalization] selectPanel failed', error) } catch { /* ignore */ }
          }
        }
      }

      const slots = ctx.slots
      if (slots !== undefined && slots !== null && typeof slots.register === 'function') {
        if (typeof slots.inject === 'function') {
          slots.inject('main', () => tolerant(() => slots.register({ name: 'main', key: PANEL_ID, locale: NS }, PersonalizationPage)))
          // A loaded workbench owns the single sidebar entry; standalone installs keep this one.
          slots.inject('sidebar.panellist', () => {
            let dispose = null
            const sync = () => {
              const managed = typeof window !== 'undefined' && window.__DSH_WORKBENCH_ACTIVE__ === true
              if (managed) {
                if (dispose !== null) { try { dispose() } catch { /* already gone */ } dispose = null }
              } else if (dispose === null) {
                dispose = tolerant(() => slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS, label: () => makeT(fallbackT)('panelName') }, PanelIcon))
              }
            }
            const onPresence = () => sync()
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('dsh-workbench:presence', onPresence)
            sync()
            return () => {
              if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('dsh-workbench:presence', onPresence)
              if (dispose !== null) { try { dispose() } catch { /* already gone */ } dispose = null }
            }
          })
        } else {
          // Older slot hosts may only expose register; still contribute both surfaces.
          tolerant(() => slots.register({ name: 'main', key: PANEL_ID, locale: NS }, PersonalizationPage))
          if (typeof window === 'undefined' || window.__DSH_WORKBENCH_ACTIVE__ !== true) {
            tolerant(() => slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS, label: () => makeT(fallbackT)('panelName') }, PanelIcon))
          }
        }
      }

      const provide = () => {
        if (typeof ctx.provide !== 'function') return () => {}
        try {
          const off = ctx.provide('personalizationNavigation', { open: openView, views: [...VIEW_IDS] })
          return typeof off === 'function' ? off : () => {}
        } catch { return () => {} }
      }
      if (typeof ctx.effect === 'function') {
        try { ctx.effect(provide, 'personalization:navigation') } catch { try { provide() } catch { /* ignore */ } }
      } else {
        provide()
      }
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      __test: {
        API, VIEW_IDS, STRINGS, CSS, PersonalizationPage, OverviewView, ProfileView, CardsView, StyleView, PreviewView, QualityView,
        FactForm, CardForm, ConfirmDialog, Notice, PageHead, StatTile, SwitchRow, LoadingState, ErrorState, ConflictList, FactsTable, CardsTable,
        makeT, createApi, callApi, validateFactForm, validateCardForm, parseTags, conflictText, statusText, reasonText, formatTime, formatPercent,
        getActiveView: () => nav.view, setActiveView, openViewForTest: (view, ctx) => {
          if (VIEW_IDS.includes(view)) setActiveView(view)
          try { ctx?.layout?.selectPanel?.(PANEL_ID) } catch { /* ignore */ }
        },
      },
      apply,
    }
  },
})
