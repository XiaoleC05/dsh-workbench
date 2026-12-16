// pro-prompt (输入增强) — browser half, standalone inside dsh-input-studio.
//
// Plain browser module in the Dynamic ModuleLoader format used by DSH client
// plugins. React comes from the shared module table; no JSX and no
// build step.
//
// Surfaces:
//   - the input-studio main panel (key `input-studio`) with three views:
//     overview, optimize and quick prompts. The overview reuses the
//     mode / optimize cards and adds the two feature switches;
//   - one page in the right Sidebar (kind `input-studio`) with the same panel;
//   - one sidebar icon entry (id `input-studio`, hidden while Workbench owns
//     the single sidebar entry);
//   - suggestion chips below every completed formal answer (quick prompts).
//     A click quotes that answer; an empty draft asks for confirmation before
//     sending while a draft or attachments only insert at the cursor;
//   - right-side composer actions: optimize (direct, no confirmation, click
//     again to cancel). Offline voice is retired: its UI is no longer mounted
//     although the voice helpers below stay in the source for recovery.
//   - the `inputStudioNavigation` service: open(view) selects the main panel
//     and switches its view.
//
// Optimization runs on the current conversation's model, so the composer sends
// its session id and the panel shows which model runs. Each control is hidden
// while its switch is off in the input-studio switch store
// (`__INPUT_STUDIO_FEATURES__`).
//
// No template library, prompt history, audio history or credential input exists.
// The persisted preference is the default mode, written to the existing profile
// config by the host.

window.__ModuleLoader__.load({
  id: 'dsh-input-studio',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'inputStudio';
    const PLUGIN_ID = 'input-studio';
    const PANEL_ID = 'input-studio';
    const TAB_KIND = 'input-studio';
    const API_BASE = '/pro-prompt';
    const STYLE_ID = PLUGIN_ID + '/client.css';
    const VERSION = '0.1.0';
    const NAV_VIEWS = ['overview', 'optimize', 'quickPrompts'];
    const FEATURE_KEYS = {
      optimize: ['featureOptimize', 'featureOptimizeDesc'],
      quickPrompts: ['featureQuickPrompts', 'featureQuickPromptsDesc'],
    };
    const LEGACY_STORAGE_KEYS = [
      'dsh.prompt-studio.voice.prefs.v1',
      'dsh.prompt-studio.voice.history.v1',
    ];
    const FEATURE_STORE_KEY = '__INPUT_STUDIO_FEATURES__';
    const EMPTY_FEATURES = Object.freeze({ features: [], pending: {} });
    const INERT_FEATURES = Object.freeze({ getSnapshot: () => EMPTY_FEATURES, subscribe: () => () => {}, isEnabled: () => true });

    /** The shared switch store, or an inert stand-in when this surface runs without it. */
    function featureStore() {
      const store = typeof window !== 'undefined' ? window[FEATURE_STORE_KEY] : undefined
      return store !== undefined && store !== null && typeof store.getSnapshot === 'function' ? store : INERT_FEATURES
    }

    const MODES = [
      {
        id: 'structure',
        name: '结构优化',
        description: '分析任务并构建完整提示词：选择 DSH skill/MCP/插件，写清输入、处理、输出与验收；事实不足用执行前确认，绝不编造。',
      },
      {
        id: 'faithful',
        name: '保真润色',
        description: '100% 保留原意，只修语序、残句、歧义与口头禅；不新增结构、事实或要求。',
      },
    ];

    // Display copy for the sidebar. Keep the titles in sync with the host's
    // AGENT_CONSTRAINTS in lib/prompts.js; test/client.test.js asserts this.
    const AGENT_CONSTRAINTS = [
      ['目标明确', '第一句写清要智能体做什么；保留原文已有的角色与背景，不补造。'],
      ['结构与上下文分离', '任务、背景/输入、约束、输出、验收分开表达；没有的节不硬凑。'],
      ['事实保真', '事实、数字、专名、时间、约束、示例、代码原样保留，不补充、不推测。'],
      ['约束可执行', '逐条保留硬性限制，把模糊动词改成可检查的说法，不新增限制。'],
      ['输出明确', '写清交付物、格式与语言；原文未要求时不发明格式。'],
      ['验收明确', '保留已有验收标准；缺失时用执行前确认协议或执行约定，不写占位符。'],
      ['歧义不臆测', '信息不足时用执行前确认协议，不替用户假设具体事实。'],
      ['精简无冗余', '删除重复、空泛、客套和口头禅；不解释、不加元评论。'],
      ['代码任务先读后改', '涉及代码时保留先阅读相关文件、最小改动、说明验证结果的原始要求。'],
    ];

    const STRINGS = {
      "tabTitle": "增强",
      "tabGuideTitle": "输入增强",
      "tabGuideDesc": "提示词优化与每条回答下的快捷提问",
      "panelTitle": "输入增强",
      "panelSubtitle": "提示词优化与快捷提问",
      "refresh": "刷新",
      "retry": "重试",
      "cancel": "取消",
      "statusChecking": "正在检查服务…",
      "statusReady": "本地识别已就绪",
      "statusPreparing": "正在准备本地模型",
      "statusModelMissing": "本地识别模型未准备",
      "statusError": "服务状态不可用",
      "sectionMode": "优化模式",
      "sectionModeDesc": "两种模式作用于提示词优化；选择后立即生效。",
      "defaultMode": "默认模式",
      "defaultModeValue": "默认模式：{mode}",
      "setDefault": "将当前模式设为默认",
      "alreadyDefault": "当前模式已是默认",
      "retryDefault": "重试写入默认",
      "defaultBadgeRunOnly": "默认（仅本次）",
      "defaultModeValueRunOnly": "默认模式：{mode}（仅本次运行）",
      "savingDefault": "正在保存…",
      "defaultSaved": "默认模式已写入配置",
      "sectionVoice": "离线语音",
      "sectionVoiceDesc": "SenseVoiceSmall int8 在本机 CPU 非流式转写；可选润色才调用当前会话模型。",
      "voiceEngine": "识别引擎",
      "voiceEngineValue": "本地离线 · SenseVoiceSmall int8",
      "voiceReady": "模型已就绪",
      "voiceMissing": "模型未准备",
      "voicePreparing": "正在准备模型",
      "voiceReadyHint": "转写只在本机 CPU 运行，不调用在线识别接口。",
      "voiceMissingHint": "首次使用需显式下载约 230 MB 的模型与词表，逐文件校验大小与 SHA-256。",
      "voicePrepare": "下载并校验模型",
      "voiceRetry": "重试准备",
      "voicePreparingButton": "正在下载并校验…",
      "voiceDownloadLine": "{file} · {percent}%",
      "voiceDownloadUnknown": "等待下载进度…",
      "voiceModelError": "模型不可用：{message}",
      "voiceFinished": "本地模型已就绪",
      "voiceOptionalPolish": "可选润色",
      "voiceOptionalPolishValue": "宿主当前会话模型",
      "voicePolishExplain": "「自动」只在转写缺标点或含口头语时调用当前会话模型；识别本身不依赖网络。",
      "voicePrivacy": "识别音频只在内存中处理，不落盘、不保存语音历史；关闭润色后识别全程离线。",
      "language": "识别语言",
      "langZh": "中文",
      "langAuto": "自动",
      "langEn": "英文",
      "langYue": "粤语",
      "langJa": "日语",
      "langKo": "韩语",
      "maxSeconds": "最长录音",
      "seconds": "{n} 秒",
      "voiceSettings": "语音输入设置",
      "voiceSettingsOpen": "手动设置语音输入",
      "voiceSettingsSave": "保存设置",
      "voiceSettingsSaving": "保存中…",
      "voiceSettingsSaved": "语音设置已保存",
      "voiceSettingsRunOnly": "语音设置已在本次运行生效",
      "maxSecondsLabel": "最长录音（秒）",
      "maxSecondsHint": "5–120 秒，到时自动停止并识别。",
      "polishLabel": "语音润色",
      "polishAuto": "自动（已通顺时跳过）",
      "polishOn": "始终润色",
      "polishOff": "不润色（转写完即止）",
      "sectionOptimize": "提示词优化",
      "optimizeDesc": "输入框右侧 ✦ 按钮：点击后用当前对话的模型直接优化并替换输入，不弹确认；优化中再点一次取消。",
      "currentMode": "当前模式：{mode}",
      "modelLine": "优化模型：{model}",
      "modelLabel": "当前对话模型",
      "modelUnknown": "当前会话还没有可用模型",
      "modelReady": "可用",
      "modelMissing": "不可用",
      "constraintsSummary": "查看 {n} 条约束",
      "privacy": "提示词不存储。",
      "version": "版本 {v}",
      "quickSuggestions": "快捷追问",
      "quickConfirmLabel": "引用第 {turn} 轮回答并发送「{label}」？",
      "quickConfirmSend": "引用并发送",
      "quickConfirmCancel": "取消",
      "quickQuotedInserted": "已引用原回答并把快捷追问插入光标处，请确认后发送",
      "quickInserted": "已插入快捷追问，请确认后发送",
      "quickQuoteFailed": "无法引用原回答，快捷追问未发送",
      "quickWriteFailed": "未能写入快捷追问，未发送",
      "quickBusy": "输入框正在处理中，请稍后再试",
      "quickFailed": "快捷追问发送失败，请手动输入",
      "quickQuoteLabel": "原回答",
      "quickQuoteTitle": "第 {turn} 轮回答",
      "composerOptimizeTitle": "优化输入（{mode}）",
      "composerOptimizeModel": "优化输入（{mode} · {model}）",
      "composerOptimizeCancel": "正在优化，点击取消（{seconds}s）",
      "composerOptimizeMissing": "优化输入（当前会话没有可用模型）",
      "composerVoice": "语音输入（本地离线）",
      "composerVoiceStop": "停止录音并识别（Esc 取消）",
      "composerModelMissing": "语音输入（本地模型未准备）",
      "toastModelNotReady": "本地语音模型尚未准备，请在输入增强面板里下载模型",
      "toastEmpty": "输入框为空，请先输入要优化的内容",
      "toastModelMissing": "当前会话还没有可用的模型，请先在会话里选择模型。",
      "toastOptimized": "已用「{mode}」优化并替换输入框",
      "toastOptimizeTiming": "（{total}s）",
      "toastOptimizedChanged": "优化期间输入有改动，结果已插入光标处",
      "toastApplyFailed": "未能写入输入框（可能正忙）",
      "toastOptimizeFailed": "优化失败",
      "toastOptimizeCancelled": "已取消优化",
      "toastVoiceInserted": "已插入本地识别文本",
      "toastVoiceTiming": "（识别 {asr}s）",
      "toastVoiceTimingPolished": "（识别 {asr}s · 润色 {polish}s）",
      "toastVoiceEmpty": "没有识别到实质内容",
      "toastVoiceFallback": "润色未返回有效内容，已插入识别原文",
      "toastVoiceError": "语音处理失败",
      "toastVoiceCancelled": "已取消语音输入",
      "toastDefaultRunOnly": "默认模式已在本次运行生效",
      "requesting": "正在请求麦克风…",
      "processing": "本地识别中…",
      "requestingShort": "请求麦克风…",
      "processingShort": "本地识别中…",
      "voiceTooShort": "录音太短，请再说一次。",
      "micDenied": "麦克风权限被拒绝，请在系统设置中允许。",
      "micUnavailable": "当前环境不支持麦克风录音。",
      "insecure": "麦克风需要 HTTPS 或 localhost。",
      "noMic": "没有找到可用的麦克风",
      "micBusy": "麦克风被其他程序占用",
      "modeDefaultBadge": "默认",
      "sectionModeNote": "立即生效",
      "modeLabel": "当前模式",
      "optimizeHintKey": "当前会话有可用模型时，输入框右侧 ✦ 按钮即可优化当前输入。",
      "panelName": "输入增强",
      "tabsLabel": "输入增强页面",
      "viewOverview": "总览",
      "viewVoice": "语音",
      "viewOptimize": "优化",
      "viewQuickPrompts": "快捷提问",
      "featuresTitle": "功能开关",
      "featuresDesc": "关闭后立即隐藏对应输入控件，并写回当前 profile 的 input-studio 行。",
      "featureVoice": "语音输入",
      "featureVoiceDesc": "输入框右侧麦克风按钮：本地离线转写并插入文本。",
      "featureOptimize": "提示词优化",
      "featureOptimizeDesc": "输入框右侧 ✦ 按钮：用当前对话模型优化并替换输入。",
      "featureQuickPrompts": "快捷提问",
      "featureQuickPromptsDesc": "每条已完成回答下方的问题胶囊：空草稿先确认再引用原回答发送，已有草稿时只插入光标处。",
      "featureLocked": "已在配置中关闭",
      "featureSaveFailed": "功能开关保存失败",
      "featurePending": "保存中…",
      "sectionQuickPrompts": "快捷提问",
      "quickPromptsDesc": "每条已完成回答下方显示的问题胶囊；点击会把原回答作为引用插入。空草稿需再确认后发送；已有草稿或附件时只插入，不自动发送。",
      "quickPromptsEmpty": "当前没有可用的快捷提问。",
      "quickPromptsConfigHint": "快捷提问来自 input-studio 配置里的 proPrompt.quickPrompts（最多 6 条）。",
      "quickPromptsCount": "共 {n} 条"
    };

    function format(text, params) {
      if (params === undefined || params === null) return text;
      return String(text).replace(/\{(\w+)\}/g, function (match, key) {
        return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match;
      });
    }

    function makeT(ctx) {
      let bound = null;
      try {
        bound = ctx !== null && ctx.locale !== undefined && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;
      } catch {
        bound = null;
      }
      return function t(key, params) {
        let value = null;
        if (typeof bound === 'function') {
          try {
            value = bound(key);
          } catch {
            value = null;
          }
        }
        if (typeof value !== 'string' || value === '') value = STRINGS[key];
        if (typeof value !== 'string') value = key;
        return format(value, params);
      };
    }

    function modeById(id) {
      return MODES.find(function (mode) { return mode.id === id; }) || MODES[0];
    }

    function modeName(id) {
      return modeById(id).name;
    }

    function clsx() {
      const parts = [];
      for (let index = 0; index < arguments.length; index += 1) {
        if (arguments[index]) parts.push(arguments[index]);
      }
      return parts.join(' ');
    }

    // ------------------------------------------------------------------
    // icons
    // ------------------------------------------------------------------

    function Icon({ size = 16, children, ...rest }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        ...rest,
      }, children);
    }

    function ChatIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size },
        h('path', { d: 'M4.5 5.5h15v10h-9l-4 3v-3h-2z' }),
      );
    }
    function SparklesIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size },
        h('path', { d: 'M12 3.2l1.55 4.7 4.7 1.55-4.7 1.55L12 15.7l-1.55-4.7-4.7-1.55 4.7-1.55L12 3.2z' }),
        h('path', { d: 'M18.5 14.2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z' }),
      );
    }

    function MicIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size },
        h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
        h('path', { d: 'M5.5 11.5a6.5 6.5 0 0 0 13 0' }),
        h('path', { d: 'M12 18v3' }),
      );
    }

    function StopIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size }, h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: 'currentColor', stroke: 'none' }));
    }

    function RefreshIcon(props) {
      const size = props && props.size ? props.size : 14;
      return h(Icon, { size },
        h('path', { d: 'M20 11a8 8 0 1 0-2.3 6.3' }),
        h('path', { d: 'M20 5v6h-6' }),
      );
    }

    function CheckIcon(props) {
      const size = props && props.size ? props.size : 14;
      return h(Icon, { size }, h('path', { d: 'M5 12.5l4.2 4.2L19 6.8' }));
    }

    function AlertIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size },
        h('path', { d: 'M12 4l8.5 15h-17L12 4z' }),
        h('path', { d: 'M12 9.5v4.2' }),
        h('path', { d: 'M12 16.8h.01' }),
      );
    }

    function Spinner({ small }) {
      return h('span', { className: clsx('pp-spinner', small ? 'pp-spinner-sm' : ''), 'aria-hidden': 'true' });
    }

    function Button({ variant, disabled, children, className, ...rest }) {
      return h('button', {
        type: 'button',
        disabled,
        className: clsx('pp-btn', 'pp-btn-' + (variant || 'secondary'), className),
        ...rest,
      }, children);
    }

    // ------------------------------------------------------------------
    // studio store
    // ------------------------------------------------------------------

    function defaultAsr() {
      return {
        engine: 'sensevoice-local', provider: 'local', offlineRecognition: true, ready: false, state: 'missing',
        model: 'sensevoice-small-int8', modelLabel: 'SenseVoiceSmall int8', totalBytes: 241357257,
        files: [], download: null, error: '', directory: '', directoryKind: 'managed',
      };
    }

    function defaultServer() {
      return {
        enabled: true,
        offlineRecognition: true,
        asr: defaultAsr(),
        asrReady: false,
        modelState: 'missing',
        asrProvider: 'local-sensevoice',
        asrModel: 'sensevoice-small-int8',
        language: 'zh',
        maxSeconds: 60,
        polish: 'auto',
        polishProvider: '宿主当前会话模型',
        defaultMode: 'structure',
        defaultPersisted: true,
        // The model an optimize call would use; unknown until a status read with a session id.
        model: { available: true, provider: '', model: '', source: 'unknown' },
        features: { voice: true, optimize: true, quickPrompts: true },
        quickPrompts: [],
      };
    }

    /** 仅接受数组；丢弃无效条目，空数组表示清空。 */
    function readQuickPrompts(value) {
      if (!Array.isArray(value)) return null;
      return value.filter(function (entry) {
        return entry !== null && typeof entry === 'object'
          && typeof entry.label === 'string' && typeof entry.text === 'string'
          && entry.text.trim() !== '';
      });
    }

    function createStudio() {
      let state = {
        status: 'idle',
        error: null,
        server: defaultServer(),
        mode: 'structure',
        modeTouched: false,
        defaultMode: 'structure',
        defaultPersisted: true,
        preparing: false,
        prepareError: null,
        quickPromptsFor: '',
      };
      const listeners = new Set();
      let loading = null;
      let loadedFor = '';
      const quickPromptsBySession = new Map();

      function emit() {
        listeners.forEach(function (listener) { listener(); });
      }

      function set(patch) {
        state = { ...state, ...patch };
        emit();
      }

      async function request(path, options) {
        const opts = options || {};
        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(function () {
          timedOut = true;
          controller.abort();
        }, opts.timeoutMs || 20000);
        const external = opts.signal;
        const forward = function () { controller.abort(); };
        if (external !== undefined && external !== null) {
          if (external.aborted) controller.abort();
          else external.addEventListener('abort', forward, { once: true });
        }
        try {
          const response = await fetch(API_BASE + path, {
            method: opts.method || 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: opts.body,
            signal: controller.signal,
          });
          let payload = null;
          try {
            payload = await response.json();
          } catch {
            payload = null;
          }
          if (!response.ok || payload === null || payload.ok !== true) {
            const detail = payload !== null && payload.error !== undefined && payload.error !== null ? payload.error : null;
            const message = detail !== null && typeof detail.message === 'string'
              ? detail.message
              : '输入增强服务返回错误（HTTP ' + response.status + '）';
            const code = detail !== null && typeof detail.code === 'string' ? detail.code : 'HTTP_' + response.status;
            const error = new Error(message);
            error.code = code;
            error.status = response.status;
            throw error;
          }
          return payload.data;
        } catch (error) {
          if (error !== null && typeof error === 'object' && typeof error.code === 'string' && error.status !== undefined) throw error;
          if (timedOut) {
            const timeout = new Error('请求超时，请稍后重试');
            timeout.code = 'TIMEOUT';
            throw timeout;
          }
          if (external !== undefined && external !== null && external.aborted) {
            const aborted = new Error('请求已取消');
            aborted.code = 'ABORTED';
            throw aborted;
          }
          const network = new Error('无法连接输入增强服务，请确认 DSH 正在运行后重试');
          network.code = 'NETWORK';
          throw network;
        } finally {
          clearTimeout(timer);
          if (external !== undefined && external !== null) external.removeEventListener('abort', forward);
        }
      }

      function applyStatus(data, forSession) {
        const source = data !== null && typeof data === 'object' ? data : {};
        const incomingQuickPrompts = readQuickPrompts(source.quickPrompts);
        if (incomingQuickPrompts !== null) quickPromptsBySession.set(forSession, incomingQuickPrompts);
        const quickPrompts = incomingQuickPrompts !== null
          ? incomingQuickPrompts
          : (quickPromptsBySession.get(forSession) || []);
        const defaultMode = source.defaultMode === 'structure' ? 'structure' : 'faithful';
        const defaultPersisted = source.defaultPersisted !== false;
        const asr = source.asr !== null && typeof source.asr === 'object'
          ? { ...defaultAsr(), ...source.asr }
          : defaultAsr();
        const model = source.model !== null && typeof source.model === 'object'
          ? { ...defaultServer().model, ...source.model }
          : defaultServer().model;
        const patch = {
          status: 'ready',
          error: null,
          quickPromptsFor: forSession,
          server: {
            ...defaultServer(),
            ...source,
            asr,
            asrReady: source.asrReady === true || asr.ready === true,
            modelState: typeof source.modelState === 'string' ? source.modelState : asr.state,
            model,
            quickPrompts,
          },
          defaultMode,
          defaultPersisted,
        };
        if (!state.modeTouched) patch.mode = defaultMode;
        set(patch);
      }

      /**
       * Read the service status. With a session id the answer also names the
       * model an optimize call would run on for that conversation.
       */
      async function load(force, sessionId) {
        const forSession = typeof sessionId === 'string' ? sessionId : '';
        if (!force && state.status === 'loading') return;
        if (!force && state.status === 'ready' && (forSession === '' || loadedFor === forSession)) return;
        if (loading !== null && !force) return loading;
        const cachedQuickPrompts = quickPromptsBySession.get(forSession);
        const loadingQuickPrompts = Array.isArray(cachedQuickPrompts) ? cachedQuickPrompts : [];
        set({
          status: 'loading',
          error: null,
          quickPromptsFor: forSession,
          server: { ...state.server, quickPrompts: loadingQuickPrompts },
        });
        loading = (async function () {
          try {
            const query = forSession === '' ? '' : '?sessionId=' + encodeURIComponent(forSession);
            const data = await request('/status' + query, { timeoutMs: 15000 });
            applyStatus(data, forSession);
            loadedFor = forSession;
          } catch (error) {
            set({
              status: 'error',
              error: error !== null && typeof error.message === 'string' ? error.message : '服务状态不可用',
            });
          } finally {
            loading = null;
          }
        })();
        return loading;
      }

      function setMode(mode) {
        const normalized = mode === 'structure' ? 'structure' : 'faithful';
        set({ mode: normalized, modeTouched: true });
        return normalized;
      }

      async function setDefaultMode(mode) {
        const normalized = mode === 'structure' ? 'structure' : 'faithful';
        const data = await request('/default-mode', {
          method: 'POST',
          timeoutMs: 20000,
          body: JSON.stringify({ mode: normalized }),
        });
        const applied = data !== null && typeof data === 'object' && data.mode === 'structure' ? 'structure' : normalized;
        const persisted = data !== null && typeof data === 'object' && data.persisted === true;
        const patch = {
          defaultMode: applied,
          defaultPersisted: persisted,
          server: { ...state.server, defaultMode: applied, defaultPersisted: persisted },
        };
        if (!state.modeTouched) patch.mode = applied;
        set(patch);
        return data;
      }

      async function optimize(text, mode, sessionId, signal) {
        return await request('/optimize', {
          method: 'POST',
          timeoutMs: 200000,
          signal,
          body: JSON.stringify({ text, mode, sessionId }),
        });
      }

      async function processVoice(audioBase64, mode, language, sessionId, signal) {
        return await request('/voice/process', {
          method: 'POST',
          timeoutMs: 200000,
          signal,
          body: JSON.stringify({ audio: audioBase64, mode, language, sessionId }),
        });
      }

      /** Persist the manual voice settings; the answer carries the applied values. */
      async function saveVoiceSettings(patch) {
        const data = await request('/voice-settings', {
          method: 'POST',
          timeoutMs: 20000,
          body: JSON.stringify(patch),
        });
        const source = data !== null && typeof data === 'object' ? data : {};
        set({
          server: {
            ...state.server,
            maxSeconds: typeof source.maxSeconds === 'number' ? source.maxSeconds : state.server.maxSeconds,
            language: typeof source.language === 'string' ? source.language : state.server.language,
            polish: source.polish !== undefined ? source.polish : state.server.polish,
          },
        });
        return data;
      }

      /** Explicitly download missing pinned model files; status polling reports real progress. */
      async function prepareModel(sessionId) {
        if (state.preparing) return null;
        const forSession = typeof sessionId === 'string' ? sessionId : '';
        set({ preparing: true, prepareError: null });
        const poll = setInterval(function () { load(true, forSession).catch(function () {}); }, 800);
        try {
          const data = await request('/local-asr/prepare', { method: 'POST', body: '{}', timeoutMs: 900000 });
          await load(true, forSession);
          return data;
        } catch (error) {
          const message = error !== null && typeof error === 'object' && typeof error.message === 'string' && error.message !== '' ? error.message : '模型准备失败';
          set({ prepareError: message });
          await load(true, forSession).catch(function () {});
          throw error;
        } finally {
          clearInterval(poll);
          set({ preparing: false });
        }
      }

      function getMode() {
        return state.mode;
      }

      return {
        getSnapshot: function () { return state; },
        subscribe: function (listener) {
          listeners.add(listener);
          return function () { listeners.delete(listener); };
        },
        ensureLoaded: function (sessionId) { return load(false, sessionId); },
        refresh: function (sessionId) { return load(true, sessionId); },
        setMode,
        setDefaultMode,
        optimize,
        processVoice,
        saveVoiceSettings,
        prepareModel,
        getMode,
      };
    }

    // ------------------------------------------------------------------
    // navigation
    // ------------------------------------------------------------------

    /** Normalize a view id; unknown values fall back to overview. */
    function normalizeView(value) {
      return NAV_VIEWS.includes(value) ? value : 'overview';
    }

    /** Tiny store shared by the main panel and the inputStudioNavigation service. */
    function createNavigationStore(initial) {
      let state = Object.freeze({ view: normalizeView(initial) });
      const listeners = new Set();
      return {
        getSnapshot: function () { return state; },
        subscribe: function (listener) {
          listeners.add(listener);
          return function () { listeners.delete(listener); };
        },
        open: function (view) {
          const next = normalizeView(view);
          if (state.view !== next) {
            state = Object.freeze({ view: next });
            for (const listener of [...listeners]) {
              try { listener(); } catch { /* one listener must not stop the others */ }
            }
          }
          return next;
        },
      };
    }

    // ------------------------------------------------------------------
    // voice recording
    // ------------------------------------------------------------------

    function formatElapsed(ms) {
      const total = Math.max(0, Math.floor(ms / 1000));
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
    }

    function arrayBufferToBase64(buffer) {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunk = 0x8000;
      for (let index = 0; index < bytes.length; index += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, Math.min(index + chunk, bytes.length)));
      }
      return btoa(binary);
    }

    function encodeWav(samples, sampleRate) {
      const dataSize = samples.length * 2;
      const buffer = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buffer);
      const writeText = function (offset, text) {
        for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
      };
      writeText(0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeText(8, 'WAVE');
      writeText(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeText(36, 'data');
      view.setUint32(40, dataSize, true);
      let offset = 44;
      for (let index = 0; index < samples.length; index += 1) {
        const sample = Math.max(-1, Math.min(1, samples[index]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
      return buffer;
    }

    function chooseRecorderMimeType() {
      if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      for (const candidate of candidates) {
        if (MediaRecorder.isTypeSupported(candidate)) return candidate;
      }
      return '';
    }

    /**
     * Drop leading and trailing silence. Recognition time scales with audio
     * length, and a user always leaves a little dead air around a sentence.
     * The loudest 20 ms frame sets the bar (about 28 dB below it), 120 ms of
     * padding is kept on both sides, and anything that would leave less than
     * 600 ms of speech is returned untouched so a short word is never lost.
     * @param {Float32Array} samples mono samples in [-1, 1]
     * @param {number} sampleRate
     * @returns {{samples: Float32Array, trimmedMs: number}}
     */
    function trimSilence(samples, sampleRate) {
      const frame = Math.max(1, Math.round(sampleRate * 0.02));
      const frames = Math.floor(samples.length / frame);
      if (frames < 10) return { samples, trimmedMs: 0 };
      const level = new Float32Array(frames);
      let peak = 0;
      for (let index = 0; index < frames; index += 1) {
        let sum = 0;
        for (let offset = 0; offset < frame; offset += 1) {
          const value = samples[index * frame + offset];
          sum += value * value;
        }
        level[index] = Math.sqrt(sum / frame);
        if (level[index] > peak) peak = level[index];
      }
      const threshold = Math.max(0.004, peak * 0.04);
      let first = 0;
      while (first < frames && level[first] < threshold) first += 1;
      if (first >= frames) return { samples, trimmedMs: 0 };
      let last = frames - 1;
      while (last > first && level[last] < threshold) last -= 1;
      const padding = Math.round(sampleRate * 0.12);
      const start = Math.max(0, first * frame - padding);
      const end = Math.min(samples.length, (last + 1) * frame + padding);
      const trimmedMs = Math.round(((start + (samples.length - end)) / sampleRate) * 1000);
      if (trimmedMs < 150 || end - start < sampleRate * 0.6) return { samples, trimmedMs: 0 };
      return { samples: samples.subarray(start, end), trimmedMs };
    }

    /** Convert one MediaRecorder blob into canonical 16 kHz mono PCM16 WAV. */
    async function blobToVoiceAudio(blob) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (typeof AudioCtx !== 'function' || typeof OfflineCtx !== 'function') {
        throw new Error('当前浏览器不支持音频处理');
      }
      const arrayBuffer = await blob.arrayBuffer();
      const decodeContext = new AudioCtx();
      let decoded;
      try {
        decoded = await decodeContext.decodeAudioData(arrayBuffer.slice(0));
      } finally {
        try { await decodeContext.close(); } catch { /* already closed */ }
      }
      const durationMs = Math.round(decoded.duration * 1000);
      const frames = Math.max(1, Math.ceil(decoded.duration * 16000));
      const offline = new OfflineCtx(1, frames, 16000);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      const trimmed = trimSilence(rendered.getChannelData(0), 16000);
      const wav = encodeWav(trimmed.samples, 16000);
      return { base64: arrayBufferToBase64(wav), durationMs, trimmedMs: trimmed.trimmedMs };
    }

    class VoiceRecorder {
      constructor(options) {
        const opts = options || {};
        this.onLevel = typeof opts.onLevel === 'function' ? opts.onLevel : function () {};
        this.onError = typeof opts.onError === 'function' ? opts.onError : function () {};
        this.maxSeconds = opts.maxSeconds || 60;
        this.stream = null;
        this.mediaRecorder = null;
        this.chunks = [];
        this.audioContext = null;
        this.analyser = null;
        this.levelTimer = null;
        this.startedAt = 0;
        this.done = false;
        this.canceled = false;
        this.resolveStop = null;
        this.stopPromise = null;
      }

      elapsed() {
        return this.startedAt === 0 ? 0 : Math.max(0, performance.now() - this.startedAt);
      }

      async start() {
        if (window.isSecureContext === false) throw new Error('insecure-context');
        if (navigator.mediaDevices === undefined || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          throw new Error('media-unavailable');
        }
        if (typeof MediaRecorder === 'undefined') throw new Error('recorder-unavailable');
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (this.canceled) {
          this.releaseTracks();
          return;
        }
        const mimeType = chooseRecorderMimeType();
        this.mediaRecorder = mimeType === ''
          ? new MediaRecorder(this.stream)
          : new MediaRecorder(this.stream, { mimeType });
        this.chunks = [];
        this.done = false;
        this.stopPromise = new Promise((resolve) => { this.resolveStop = resolve; });
        this.mediaRecorder.ondataavailable = (event) => {
          if (event.data !== null && event.data !== undefined && event.data.size > 0) this.chunks.push(event.data);
        };
        this.mediaRecorder.onerror = (event) => {
          const error = event !== null && event !== undefined && event.error !== undefined ? event.error : new Error('录音失败');
          this.onError(error);
          this.finish(null);
        };
        this.mediaRecorder.onstop = () => {
          const type = this.mediaRecorder !== null && this.mediaRecorder.mimeType ? this.mediaRecorder.mimeType : (mimeType || 'audio/webm');
          const blob = new Blob(this.chunks, { type });
          const durationMs = this.elapsed();
          this.finish({ blob, durationMs });
        };
        this.startedAt = performance.now();
        this.mediaRecorder.start(200);
        this.startAnalyser();
      }

      startAnalyser() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (typeof AudioCtx !== 'function' || this.stream === null) return;
        try {
          this.audioContext = new AudioCtx();
          if (typeof this.audioContext.resume === 'function') this.audioContext.resume().catch(function () {});
          const source = this.audioContext.createMediaStreamSource(this.stream);
          this.analyser = this.audioContext.createAnalyser();
          this.analyser.fftSize = 256;
          source.connect(this.analyser);
          const data = new Uint8Array(this.analyser.fftSize);
          this.levelTimer = setInterval(() => {
            if (this.analyser === null) return;
            this.analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let index = 0; index < data.length; index += 1) {
              const value = (data[index] - 128) / 128;
              sum += value * value;
            }
            const rms = Math.sqrt(sum / data.length);
            this.onLevel(Math.min(1, rms * 4.5));
          }, 100);
        } catch {
          // A level meter is optional; recording continues without it.
        }
      }

      releaseTracks() {
        if (this.stream !== null) {
          try {
            this.stream.getTracks().forEach(function (track) { track.stop(); });
          } catch {
            // Tracks may already be released.
          }
          this.stream = null;
        }
      }

      releaseAnalyser() {
        if (this.levelTimer !== null) {
          clearInterval(this.levelTimer);
          this.levelTimer = null;
        }
        this.analyser = null;
        if (this.audioContext !== null) {
          try { this.audioContext.close().catch(function () {}); } catch { /* already closed */ }
          this.audioContext = null;
        }
      }

      finish(result) {
        if (this.done) return;
        this.done = true;
        const resolve = this.resolveStop;
        this.resolveStop = null;
        this.releaseAnalyser();
        this.releaseTracks();
        this.onLevel(0);
        if (typeof resolve === 'function') resolve(result);
      }

      async stop() {
        if (this.mediaRecorder === null || this.mediaRecorder.state === 'inactive') return null;
        this.mediaRecorder.stop();
        return await (this.stopPromise || Promise.resolve(null));
      }

      cancel() {
        this.canceled = true;
        if (this.mediaRecorder !== null && this.mediaRecorder.state !== 'inactive') {
          try { this.mediaRecorder.stop(); } catch { /* already stopped */ }
        }
        this.finish(null);
      }
    }

    function voiceErrorText(error, t) {
      const name = error !== null && error !== undefined ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') return t('micDenied');
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return t('noMic');
      if (name === 'NotReadableError') return t('micBusy');
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'insecure-context') return t('insecure');
      if (message === 'media-unavailable' || message === 'recorder-unavailable') return t('micUnavailable');
      return message || t('toastVoiceError');
    }

    /**
     * Write text into the closest composer.
     *
     * `replace` replaces the whole draft. `insert` prefers the host's cursor
     * insertion action, and falls back to appending a paragraph when the host
     * cannot report a selection.
     */
    function applyComposerText(inputActions, currentDraft, text, mode) {
      if (text === '' || inputActions === undefined || inputActions === null || typeof inputActions.setDraft !== 'function') return false;
      if (mode === 'replace') {
        inputActions.setDraft(text);
        return true;
      }
      const canInsert = typeof inputActions.captureInsertion === 'function' && typeof inputActions.insertText === 'function';
      if (canInsert) {
        try {
          const span = inputActions.captureInsertion();
          if (inputActions.insertText(text, span) === false) return false;
          return true;
        } catch {
          // Fall through to the whole-draft path when the host has no cursor API.
        }
      }
      const current = typeof currentDraft === 'string' ? currentDraft : '';
      const base = current.trim() === '' ? '' : current.replace(/\s+$/, '') + '\n\n';
      inputActions.setDraft(base + text);
      return true;
    }

    const QUICK_ANSWER_TEXT_LIMIT = 2000;
    const QUICK_INPUT_IDLE = 'pec';

    /** Concatenate the visible assistant text blocks (matches the host's assistantText). */
    function assistantAnswerText(blocks) {
      if (!Array.isArray(blocks)) return '';
      let text = '';
      for (const block of blocks) {
        if (block !== null && typeof block === 'object' && block.kind === 'text' && typeof block.text === 'string') text += block.text;
      }
      return text;
    }

    /**
     * Durable closing formal answer of one completed Turn, or null.
     * Reads the Chat-owned turn-tail data from the TurnLocation passed to the slot.
     */
    function formalAnswerOfTurn(turn) {
      try {
        if (turn === null || typeof turn !== 'object' || turn.status !== 'closed') return null;
        if (turn.data === null || typeof turn.data !== 'object' || typeof turn.data.get !== 'function') return null;
        const tail = turn.data.get('turn-tail');
        const closing = tail !== null && typeof tail === 'object' ? tail.closing : null;
        if (closing === null || typeof closing !== 'object') return null;
        const finalNode = closing.finalNode;
        const messageId = finalNode !== null && typeof finalNode === 'object' && typeof finalNode.messageId === 'string' ? finalNode.messageId : '';
        if (messageId === '') return null;
        const text = assistantAnswerText(closing.blocks).trim();
        if (text === '') return null;
        const turnValue = typeof turn.turn === 'number' ? turn.turn
          : tail !== null && typeof tail === 'object' && typeof tail.turn === 'number' ? tail.turn : 0;
        const seq = finalNode !== null && typeof finalNode === 'object' && typeof finalNode.seq === 'number' ? finalNode.seq
          : tail !== null && typeof tail === 'object' && typeof tail.seq === 'number' ? tail.seq : 0;
        return { turn: turnValue, messageId: messageId, seq: seq, text: text };
      } catch {
        return null;
      }
    }

    /** Primitive selector value for the composer state a quick prompt cares about. */
    function quickInputStatus(snapshot) {
      const plain = snapshot === null || typeof snapshot !== 'object' || snapshot.phase === undefined || snapshot.phase === 'plain';
      const draft = snapshot !== null && typeof snapshot === 'object' && typeof snapshot.draft === 'string' ? snapshot.draft : '';
      const attachments = snapshot !== null && typeof snapshot === 'object' && Array.isArray(snapshot.attachmentIds) ? snapshot.attachmentIds.length : 0;
      return (plain ? 'p' : 'b') + (draft.trim() === '' ? 'e' : 'd') + (attachments === 0 ? 'c' : 'a');
    }

    function decodeQuickInputStatus(status) {
      const value = typeof status === 'string' && status.length === 3 ? status : QUICK_INPUT_IDLE;
      return {
        plain: value[0] === 'p',
        empty: value[1] === 'e',
        attachmentsEmpty: value[2] === 'c',
        idle: value === QUICK_INPUT_IDLE,
      };
    }

    function quickQuoteText(answer) {
      const text = typeof answer.text === 'string' ? answer.text.replace(/\r\n?/g, '\n').trim() : '';
      if (text.length <= QUICK_ANSWER_TEXT_LIMIT) return text;
      return text.slice(0, QUICK_ANSWER_TEXT_LIMIT).replace(/\s+$/u, '') + '…';
    }

    function quickQuoteSummary(answer, t) {
      const localize = typeof t === 'function' ? t : function (key, params) {
        const fallback = { quickQuoteLabel: '原回答', quickQuoteTitle: '第 {turn} 轮回答' };
        let text = fallback[key] || key;
        if (params !== null && typeof params === 'object') text = text.replace(/\{(\w+)\}/g, function (m, k) { return params[k] !== undefined ? String(params[k]) : m; });
        return text;
      };
      const compact = answer.text.replace(/\s+/g, ' ').trim();
      const body = compact.length > 40 ? compact.slice(0, 40) + '…' : compact;
      return { label: localize('quickQuoteLabel'), title: localize('quickQuoteTitle', { turn: answer.turn }), detail: answer.messageId, body: body };
    }

    /**
     * Insert the original answer as a native quote followed by the prompt at the cursor.
     * Never sends and never replaces a draft.
     * @returns {'inserted'|'quote-failed'|'text-failed'|'failed'}
     */
    function insertQuickPrompt(inputActions, answer, text, t) {
      const prompt = typeof text === 'string' ? text.trim() : '';
      if (prompt === '' || answer === null || typeof answer !== 'object') return 'failed';
      if (inputActions === null || typeof inputActions !== 'object') return 'failed';
      if (typeof inputActions.insertQuote !== 'function' || typeof inputActions.captureInsertion !== 'function' || typeof inputActions.insertText !== 'function') return 'quote-failed';
      const quote = quickQuoteText(answer);
      if (quote === '') return 'quote-failed';
      try {
        if (!inputActions.insertQuote(quote, quickQuoteSummary(answer, t))) return 'quote-failed';
      } catch {
        return 'quote-failed';
      }
      let span;
      try {
        span = inputActions.captureInsertion();
      } catch {
        return 'text-failed';
      }
      try {
        if (inputActions.insertText(prompt, span) !== true) return 'text-failed';
      } catch {
        return 'text-failed';
      }
      return 'inserted';
    }

    /**
     * Empty-draft path only: quote the answer, insert the question, then submit once.
     * The caller must have confirmed an idle composer; a text failure restores the empty draft.
     * @returns {'sent'|'quote-failed'|'failed'}
     */
    function sendQuickPrompt(inputActions, answer, text, t) {
      const prompt = typeof text === 'string' ? text.trim() : '';
      if (prompt === '' || inputActions === null || typeof inputActions !== 'object' || typeof inputActions.submit !== 'function') return 'failed';
      const outcome = insertQuickPrompt(inputActions, answer, prompt, t);
      if (outcome === 'quote-failed') return 'quote-failed';
      if (outcome === 'text-failed') {
        try { if (typeof inputActions.setDraft === 'function') inputActions.setDraft(''); } catch { /* editor may be busy */ }
        return 'failed';
      }
      if (outcome !== 'inserted') return 'failed';
      setTimeout(function () {
        try { inputActions.submit(); } catch { /* submission phases may refuse */ }
      }, 0);
      return 'sent';
    }
    // ------------------------------------------------------------------
    // composer hooks
    // ------------------------------------------------------------------

    function useOptimizeController({ studio, t, flash, inputActions, draftRef, sessionId }) {
      const [busy, setBusy] = React.useState(false);
      const [seconds, setSeconds] = React.useState(0);
      const abortRef = React.useRef(null);
      const mountedRef = React.useRef(true);

      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          if (abortRef.current !== null) abortRef.current.abort();
        };
      }, []);

      // Tick the elapsed time while a rewrite runs, so the button can say how long it has waited.
      React.useEffect(function () {
        if (!busy) {
          setSeconds(0);
          return undefined;
        }
        const started = Date.now();
        const timer = setInterval(function () {
          if (mountedRef.current) setSeconds(Math.floor((Date.now() - started) / 1000));
        }, 500);
        return function () { clearInterval(timer); };
      }, [busy]);

      const cancel = React.useCallback(function () {
        if (abortRef.current !== null) abortRef.current.abort();
      }, []);

      const run = React.useCallback(async function () {
        if (busy) return;
        const submittedDraft = String(draftRef.current || '');
        const text = submittedDraft.trim();
        if (text === '') {
          flash(t('toastEmpty'));
          return;
        }
        const snapshot = studio.getSnapshot();
        const model = snapshot.server !== null && typeof snapshot.server === 'object' && snapshot.server.model !== null && typeof snapshot.server.model === 'object'
          ? snapshot.server.model
          : null;
        if (snapshot.status === 'ready' && model !== null && model.available === false) {
          flash(t('toastModelMissing'), 'error');
          return;
        }
        setBusy(true);
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const mode = studio.getMode();
          const result = await studio.optimize(text, mode, sessionId, controller.signal);
          if (!mountedRef.current) return;
          const currentDraft = String(draftRef.current || '');
          const changed = currentDraft !== submittedDraft;
          const applied = applyComposerText(inputActions, currentDraft, result.text, changed ? 'insert' : 'replace');
          if (!applied) {
            flash(t('toastApplyFailed'), 'error');
            return;
          }
          const baseToast = changed
            ? t('toastOptimizedChanged')
            : t('toastOptimized', { mode: modeName(mode) });
          const totalSeconds = result !== null && typeof result === 'object'
            && result.timings !== null && typeof result.timings === 'object'
            && typeof result.timings.totalMs === 'number'
            ? (result.timings.totalMs / 1000).toFixed(1)
            : '';
          flash(totalSeconds === '' ? baseToast : baseToast + ' ' + t('toastOptimizeTiming', { total: totalSeconds }));
        } catch (error) {
          if (!mountedRef.current) return;
          if (controller.signal.aborted) {
            flash(t('toastOptimizeCancelled'));
            return;
          }
          flash(error !== null && typeof error.message === 'string' && error.message !== '' ? error.message : t('toastOptimizeFailed'), 'error');
        } finally {
          abortRef.current = null;
          if (mountedRef.current) setBusy(false);
        }
      }, [busy, studio, t, flash, inputActions, draftRef, sessionId]);

      return { busy, seconds, run, cancel };
    }

    function useVoiceController({ studio, t, flash, inputActions, draftRef, sessionId }) {
      const [phase, setPhaseState] = React.useState('idle');
      const phaseRef = React.useRef('idle');
      const [elapsed, setElapsed] = React.useState(0);
      const recorderRef = React.useRef(null);
      const abortRef = React.useRef(null);
      const mountedRef = React.useRef(true);
      const stopRef = React.useRef(function () {});

      const setPhase = React.useCallback(function (value) {
        phaseRef.current = value;
        setPhaseState(value);
      }, []);

      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          if (recorderRef.current !== null) recorderRef.current.cancel();
          if (abortRef.current !== null) abortRef.current.abort();
        };
      }, []);

      const start = React.useCallback(async function () {
        if (phaseRef.current !== 'idle') return;
        const snapshot = studio.getSnapshot();
        if (snapshot.status === 'idle') studio.ensureLoaded();
        if (snapshot.status === 'ready' && snapshot.server.asrReady !== true) {
          flash(t('toastModelNotReady'));
          return;
        }
        setElapsed(0);
        setPhase('requesting');
        const recorder = new VoiceRecorder({
          maxSeconds: snapshot.server.maxSeconds || 60,
          onError: function (failure) {
            if (!mountedRef.current) return;
            flash(voiceErrorText(failure, t));
            setPhase('idle');
          },
        });
        recorderRef.current = recorder;
        try {
          await recorder.start();
          if (!mountedRef.current || recorder.canceled) {
            recorder.cancel();
            return;
          }
          setPhase('recording');
        } catch (failure) {
          recorderRef.current = null;
          if (!mountedRef.current) return;
          flash(voiceErrorText(failure, t));
          setPhase('idle');
        }
      }, [studio, t, flash, setPhase]);

      const stop = React.useCallback(async function () {
        if (phaseRef.current !== 'recording') return;
        const recorder = recorderRef.current;
        setPhase('processing');
        setElapsed(recorder !== null ? recorder.elapsed() : 0);
        let captured = null;
        try {
          captured = recorder !== null ? await recorder.stop() : null;
        } catch (failure) {
          recorderRef.current = null;
          if (!mountedRef.current) return;
          flash(voiceErrorText(failure, t));
          setPhase('idle');
          return;
        }
        recorderRef.current = null;
        if (!mountedRef.current) return;
        if (captured === null || captured.blob === null) {
          setPhase('idle');
          return;
        }
        if (captured.durationMs < 500) {
          flash(t('voiceTooShort'));
          setPhase('idle');
          return;
        }
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const audio = await blobToVoiceAudio(captured.blob);
          const data = await studio.processVoice(audio.base64, studio.getMode(), undefined, sessionId, controller.signal);
          if (!mountedRef.current) return;
          if (data === null || typeof data !== 'object') {
            flash(t('toastVoiceError'));
            setPhase('idle');
            return;
          }
          if (typeof data.text !== 'string' || data.text.trim() === '' || data.empty === true) {
            flash(t('toastVoiceEmpty'));
            setPhase('idle');
            return;
          }
          const applied = applyComposerText(inputActions, draftRef.current, data.text, 'insert');
          if (!applied) {
            flash(t('toastApplyFailed'));
            setPhase('idle');
            return;
          }
          const asrSeconds = data.timings !== null && typeof data.timings === 'object' && typeof data.timings.asrMs === 'number'
            ? (data.timings.asrMs / 1000).toFixed(1)
            : '';
          const polishSeconds = data.timings !== null && typeof data.timings === 'object' && typeof data.timings.polishMs === 'number'
            ? (data.timings.polishMs / 1000).toFixed(1)
            : '';
          const timingSuffix = asrSeconds === ''
            ? ''
            : data.polishSkipped === true || polishSeconds === '0.0'
              ? ' ' + t('toastVoiceTiming', { asr: asrSeconds })
              : ' ' + t('toastVoiceTimingPolished', { asr: asrSeconds, polish: polishSeconds });
          flash((typeof data.warning === 'string' && data.warning !== ''
            ? t('toastVoiceFallback')
            : t('toastVoiceInserted')) + timingSuffix);
          setPhase('idle');
        } catch (error) {
          if (!mountedRef.current) return;
          if (controller.signal.aborted) {
            setPhase('idle');
            return;
          }
          flash(error !== null && typeof error.message === 'string' && error.message !== '' ? error.message : t('toastVoiceError'), 'error');
          setPhase('idle');
        } finally {
          abortRef.current = null;
        }
      }, [studio, t, flash, inputActions, draftRef, setPhase, sessionId]);

      stopRef.current = stop;

      const cancel = React.useCallback(function () {
        if (recorderRef.current !== null) {
          recorderRef.current.cancel();
          recorderRef.current = null;
        }
        if (abortRef.current !== null) {
          abortRef.current.abort();
          abortRef.current = null;
        }
        setPhase('idle');
        setElapsed(0);
        flash(t('toastVoiceCancelled'));
      }, [setPhase, flash, t]);

      React.useEffect(function () {
        if (phase !== 'recording') return undefined;
        const timer = setInterval(function () {
          const recorder = recorderRef.current;
          if (recorder === null) return;
          const current = recorder.elapsed();
          if (mountedRef.current) setElapsed(current);
          const limit = (studio.getSnapshot().server.maxSeconds || 60) * 1000;
          if (current >= limit) {
            clearInterval(timer);
            stopRef.current();
          }
        }, 100);
        return function () { clearInterval(timer); };
      }, [phase, studio]);

      const toggle = React.useCallback(function () {
        if (phaseRef.current === 'recording') {
          stop();
          return;
        }
        if (phaseRef.current === 'idle') start();
      }, [start, stop]);

      return { phase, elapsed, toggle, cancel };
    }

    // ------------------------------------------------------------------
    // composer controls
    // ------------------------------------------------------------------

    function useComposerNotice() {
      const [notice, setNotice] = React.useState(null);
      const timer = React.useRef(null);
      const flash = React.useCallback(function (message, kind) {
        setNotice({ message: message, kind: kind === 'error' ? 'error' : 'info' });
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(function () { setNotice(null); }, kind === 'error' ? 5200 : 2800);
      }, []);
      React.useEffect(function () {
        return function () {
          if (timer.current !== null) clearTimeout(timer.current);
        };
      }, []);
      return { notice: notice, setNotice: setNotice, flash: flash };
    }

    function ComposerActions(props) {
      const studio = props.studio;
      const t = typeof props.t === 'function' ? props.t : function (key) { return key; };
      const useInput = props.useInput;
      const inputActions = props.inputActions;
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const state = React.useSyncExternalStore(studio.subscribe, studio.getSnapshot);
      const features = featureStore();
      React.useSyncExternalStore(features.subscribe, features.getSnapshot);
      const showOptimize = features.isEnabled('optimize');
      const draft = typeof useInput === 'function'
        ? useInput(function (snapshot) { return snapshot.draft; })
        : '';
      const draftRef = React.useRef(draft);
      draftRef.current = draft;
      const feedback = useComposerNotice();
      const flash = feedback.flash;
      const notice = feedback.notice;

      // The model an optimize call would use belongs to this conversation.
      React.useEffect(function () { studio.ensureLoaded(sessionId); }, [studio, sessionId]);
      const optimize = useOptimizeController({ studio, t, flash, inputActions, draftRef, sessionId });
      const model = state.server !== null && typeof state.server === 'object' && state.server.model !== null && typeof state.server.model === 'object'
        ? state.server.model
        : null;
      const modelName = model !== null && typeof model.model === 'string' && model.model !== '' ? model.model : '';
      const optimizeTitle = optimize.busy
        ? t('composerOptimizeCancel', { seconds: optimize.seconds })
        : model !== null && model.available === false
          ? t('composerOptimizeMissing')
          : modelName !== ''
            ? t('composerOptimizeModel', { mode: modeName(state.mode), model: modelName })
            : t('composerOptimizeTitle', { mode: modeName(state.mode) });

      if (!showOptimize) return null;
      const prevent = function (event) { event.preventDefault(); };
      return h('span', { className: 'pp-composer-actions' },
        h('button', {
          type: 'button',
          className: clsx('pp-composer-btn', optimize.busy ? 'pp-composer-btn-busy' : ''),
          'aria-label': optimizeTitle,
          title: optimizeTitle,
          'aria-busy': optimize.busy,
          // A running rewrite stays clickable: the second click cancels it.
          onMouseDown: prevent,
          onClick: optimize.busy ? optimize.cancel : optimize.run,
        }, optimize.busy ? h(Spinner, { small: true }) : h(SparklesIcon, { size: 16 })),
        notice !== null
          ? h('div', {
            className: clsx('pp-toast', notice.kind === 'error' ? 'pp-toast-error' : ''),
            role: notice.kind === 'error' ? 'alert' : 'status',
            title: t('cancel'),
            onClick: function () { feedback.setNotice(null); },
          }, notice.message)
          : null,
      );
    }

    function QuickSuggestions(props) {
      const studio = props.studio;
      const t = typeof props.t === 'function' ? props.t : function (key) { return key; };
      const useInput = props.useInput;
      const inputActions = props.inputActions;
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const turn = props.turn !== null && typeof props.turn === 'object' ? props.turn : null;
      const state = React.useSyncExternalStore(studio.subscribe, studio.getSnapshot);
      const features = featureStore();
      React.useSyncExternalStore(features.subscribe, features.getSnapshot);
      const showQuick = features.isEnabled('quickPrompts');
      // Select only the primitive gate so a long history does not re-render on every keystroke.
      const inputStatus = typeof useInput === 'function'
        ? useInput(function (snapshot) { return quickInputStatus(snapshot); })
        : QUICK_INPUT_IDLE;
      const gate = decodeQuickInputStatus(inputStatus);
      const gateRef = React.useRef(gate);
      gateRef.current = gate;
      const feedback = useComposerNotice();
      const [confirming, setConfirming] = React.useState(null);
      const confirmLockRef = React.useRef(null);

      // 等后台全局加载结束后补读本会话，避免首屏一直空。
      React.useEffect(function () {
        if (state.status !== 'error') studio.ensureLoaded(sessionId);
      }, [studio, sessionId, state.status, state.quickPromptsFor]);
      React.useEffect(function () {
        setConfirming(null);
        confirmLockRef.current = null;
      }, [inputStatus, sessionId]);

      const loadedPrompts = state.quickPromptsFor === sessionId && state.server !== null && typeof state.server === 'object'
        ? readQuickPrompts(state.server.quickPrompts)
        : null;
      const promptCache = React.useRef({ sessionId: '', prompts: [] });
      if (loadedPrompts !== null) promptCache.current = { sessionId: sessionId, prompts: loadedPrompts };
      const quickPrompts = promptCache.current.sessionId === sessionId ? promptCache.current.prompts : [];
      const answer = formalAnswerOfTurn(turn);
      if (!showQuick || quickPrompts.length === 0 || answer === null) return null;
      const effective = gate.idle && confirming !== null && quickPrompts[confirming] !== undefined ? confirming : null;
      const prevent = function (event) { event.preventDefault(); };
      const insertOnly = function (entry) {
        const outcome = insertQuickPrompt(inputActions, answer, entry.text, t);
        if (outcome === 'inserted') {
          feedback.flash(t('quickQuotedInserted'), 'info');
          return;
        }
        // A host without quote insertion may still accept the question at the cursor;
        // never replace the draft from this path.
        const cursorOnly = outcome === 'quote-failed'
          && inputActions !== null && typeof inputActions === 'object'
          && typeof inputActions.captureInsertion === 'function' && typeof inputActions.insertText === 'function'
          && applyComposerText(inputActions, '', entry.text, 'insert');
        if (cursorOnly) feedback.flash(t('quickInserted'), 'info');
        else feedback.flash(t(outcome === 'text-failed' ? 'quickWriteFailed' : 'quickFailed'), 'error');
      };
      const pick = function (index) {
        const entry = quickPrompts[index];
        if (entry === undefined) return;
        confirmLockRef.current = null;
        const current = gateRef.current;
        if (!current.plain) {
          setConfirming(null);
          feedback.flash(t('quickBusy'), 'error');
          return;
        }
        if (!current.empty || !current.attachmentsEmpty) {
          setConfirming(null);
          insertOnly(entry);
          return;
        }
        // An empty idle draft only arms this answer's inline confirmation.
        setConfirming(index);
      };
      const cancel = function () {
        confirmLockRef.current = null;
        setConfirming(null);
      };
      const confirm = function (index) {
        const entry = quickPrompts[index];
        if (entry === undefined) { cancel(); return; }
        // A duplicated confirm event before React removes the row must not submit twice.
        if (confirmLockRef.current === index) return;
        const current = gateRef.current;
        if (!current.plain) {
          cancel();
          feedback.flash(t('quickBusy'), 'error');
          return;
        }
        if (!current.empty || !current.attachmentsEmpty) {
          cancel();
          insertOnly(entry);
          return;
        }
        confirmLockRef.current = index;
        const outcome = sendQuickPrompt(inputActions, answer, entry.text, t);
        setConfirming(null);
        if (outcome === 'sent') return;
        if (outcome === 'quote-failed') feedback.flash(t('quickQuoteFailed'), 'error');
        else feedback.flash(t('quickFailed'), 'error');
      };
      const confirmingEntry = effective !== null ? quickPrompts[effective] : null;
      return h(React.Fragment, null,
        h('div', {
          className: 'pp-suggestions', role: 'group', 'aria-label': t('quickSuggestions'),
          'data-answer-turn': String(answer.turn), 'data-answer-message-id': answer.messageId,
        },
          quickPrompts.map(function (entry, index) {
            return h('button', {
              key: String(index),
              type: 'button',
              className: 'pp-suggestion',
              title: entry.text,
              onMouseDown: prevent,
              onClick: function () { pick(index); },
            }, entry.label);
          })),
        confirmingEntry !== null
          ? h('div', { className: 'pp-quick-confirm', role: 'group', 'aria-label': t('quickConfirmLabel', { turn: answer.turn, label: confirmingEntry.label }) },
            h('span', { className: 'pp-quick-confirm-text' }, t('quickConfirmLabel', { turn: answer.turn, label: confirmingEntry.label })),
            h('button', {
              type: 'button',
              className: 'pp-quick-confirm-send',
              onClick: function () { confirm(effective); },
            }, t('quickConfirmSend')),
            h('button', {
              type: 'button',
              className: 'pp-quick-confirm-cancel',
              onClick: cancel,
            }, t('quickConfirmCancel')),
          )
          : null,
        feedback.notice !== null
          ? h('div', {
            className: 'pp-toast pp-toast-error',
            role: 'alert',
            onClick: function () { feedback.setNotice(null); },
          }, feedback.notice.message)
          : null,
      );
    }

    const ComposerButton = ComposerActions;

    // ------------------------------------------------------------------
    // sidebar panel
    // ------------------------------------------------------------------

    // ------------------------------------------------------------------
    // sidebar panel
    // ------------------------------------------------------------------

    /** Mode card: pick the active mode and persist it as the default. */
    function ModeCard(props) {
      const t = props.t;
      const studio = props.studio;
      const state = props.state;
      const server = props.server;
      const flash = props.flash;
      const [savingDefault, setSavingDefault] = React.useState(false);

      const saveDefault = async function () {
        if (savingDefault) return;
        setSavingDefault(true);
        try {
          const result = await studio.setDefaultMode(state.mode);
          if (result !== null && result !== undefined && result.persisted === true) flash(t('defaultSaved'));
          else if (result !== null && result !== undefined && typeof result.warning === 'string' && result.warning !== '') flash(result.warning);
          else flash(t('toastDefaultRunOnly'));
        } catch (failure) {
          flash(failure !== null && typeof failure === 'object' && typeof failure.message === 'string' && failure.message !== ''
            ? failure.message
            : t('toastOptimizeFailed'));
        } finally {
          setSavingDefault(false);
        }
      };

      const onModeKeyDown = function (event) {
        const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        const currentIndex = Math.max(0, MODES.findIndex(function (mode) { return mode.id === state.mode; }));
        let nextIndex = currentIndex;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % MODES.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + MODES.length) % MODES.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = MODES.length - 1;
        const buttons = event.currentTarget.querySelectorAll('[role="radio"]');
        const nextButton = buttons[nextIndex];
        if (nextButton !== undefined) {
          nextButton.focus();
          studio.setMode(MODES[nextIndex].id);
        }
      };

      const isCurrentDefault = state.mode === server.defaultMode;
      const defaultPersisted = server.defaultPersisted !== false;

      return h('section', { className: 'pp-card' },
        h('header', { className: 'pp-card-head' },
          h('span', { className: 'pp-card-icon' }, h(SparklesIcon, { size: 15 })),
          h('h2', { className: 'pp-card-title' }, t('sectionMode')),
          h('span', { className: 'pp-card-note' }, t('sectionModeNote')),
        ),
        h('p', { className: 'pp-card-desc' }, t('sectionModeDesc')),
        h('div', { className: 'pp-mode-list', role: 'radiogroup', 'aria-label': t('sectionMode'), onKeyDown: onModeKeyDown },
          MODES.map(function (mode) {
            const selected = state.mode === mode.id;
            const isDefault = server.defaultMode === mode.id;
            return h('button', {
              key: mode.id,
              type: 'button',
              role: 'radio',
              'aria-checked': selected,
              tabIndex: selected ? 0 : -1,
              className: clsx('pp-mode-option', selected ? 'pp-mode-option-on' : ''),
              onClick: function () { studio.setMode(mode.id); },
            },
              h('span', { className: 'pp-mode-top' },
                h('span', { className: 'pp-mode-glyph', 'aria-hidden': 'true' }, selected ? h(CheckIcon, { size: 12 }) : null),
                h('span', { className: 'pp-mode-name' }, mode.name),
                isDefault
                  ? h('span', { className: 'pp-mode-badge' }, defaultPersisted ? t('modeDefaultBadge') : t('defaultBadgeRunOnly'))
                  : null,
              ),
              h('span', { className: 'pp-mode-desc' }, mode.description),
            );
          }),
        ),
        h('div', { className: 'pp-default-row' },
          h('div', { className: 'pp-default-text' },
            h('span', { className: 'pp-label' }, t('defaultMode')),
            h('span', { className: 'pp-default-value' }, defaultPersisted
              ? t('defaultModeValue', { mode: modeName(server.defaultMode) })
              : t('defaultModeValueRunOnly', { mode: modeName(server.defaultMode) })),
          ),
          h(Button, {
            variant: 'secondary',
            className: 'pp-btn-sm',
            disabled: savingDefault || (isCurrentDefault && defaultPersisted),
            onClick: saveDefault,
          }, savingDefault ? h(Spinner, { small: true }) : null, savingDefault
            ? t('savingDefault')
            : isCurrentDefault && defaultPersisted
              ? t('alreadyDefault')
              : isCurrentDefault
                ? t('retryDefault')
                : t('setDefault')),
        ),
      );
    }


    const POLISH_CHOICES = ['auto', 'on', 'off'];
    const LANGUAGE_CHOICES = ['zh', 'auto', 'en', 'yue', 'ja', 'ko'];
    const MAX_SECONDS_PRESETS = [15, 30, 60, 120];

    function polishChoice(value) {
      return value === true ? 'on' : value === false ? 'off' : 'auto';
    }

    function statusTone(state) {
      if (state.status === 'error') return 'warn';
      if (state.status !== 'ready') return 'loading';
      if (state.preparing || state.server.asr.state === 'downloading') return 'loading';
      return state.server.asrReady === true ? 'ready' : 'warn';
    }

    function statusLabel(t, state) {
      if (state.status === 'idle' || state.status === 'loading') return t('statusChecking');
      if (state.status === 'error') return t('statusError');
      const tone = statusTone(state);
      if (tone === 'ready') return t('statusReady');
      if (tone === 'loading') return t('statusPreparing');
      return t('statusModelMissing');
    }

    function languageLabel(t, language) {
      if (language === 'zh') return t('langZh');
      if (language === 'en') return t('langEn');
      if (language === 'yue') return t('langYue');
      if (language === 'ja') return t('langJa');
      if (language === 'ko') return t('langKo');
      return t('langAuto');
    }

    function Segmented({ label, value, choices, onChange }) {
      return h('div', { className: 'pp-field' },
        h('span', { className: 'pp-field-label' }, label),
        h('div', { className: 'pp-seg', role: 'radiogroup', 'aria-label': label },
          choices.map(function (choice) {
            return h('button', {
              key: choice.value, type: 'button', role: 'radio', 'aria-checked': value === choice.value, className: 'pp-seg-btn',
              onClick: function () { onChange(choice.value); },
            }, choice.label);
          })));
    }

    function VoiceCard(props) {
      const t = props.t;
      const studio = props.studio;
      const state = props.state;
      const server = props.server;
      const flash = props.flash;
      const [form, setForm] = React.useState(null);
      const [saving, setSaving] = React.useState(false);
      const asr = server.asr !== null && typeof server.asr === 'object' ? server.asr : defaultAsr();
      const ready = server.asrReady === true || asr.ready === true;
      const preparing = state.preparing === true || asr.state === 'downloading';
      const download = asr.download !== null && typeof asr.download === 'object' ? asr.download : null;
      const percent = download !== null && typeof download.percent === 'number' ? Math.max(0, Math.min(100, Math.round(download.percent))) : null;
      const errorText = state.prepareError || asr.error || '';

      React.useEffect(function () {
        setForm({ maxSeconds: server.maxSeconds, language: server.language, polish: polishChoice(server.polish) });
      }, [server.maxSeconds, server.language, server.polish]);

      const current = form !== null ? form : { maxSeconds: server.maxSeconds, language: server.language, polish: polishChoice(server.polish) };
      const seconds = Number(current.maxSeconds);
      const secondsValid = Number.isInteger(seconds) && seconds >= 5 && seconds <= 120;
      const dirty = seconds !== server.maxSeconds || current.language !== server.language || current.polish !== polishChoice(server.polish);
      const update = function (patch) { setForm({ ...current, ...patch }); };

      const save = async function () {
        if (saving || !dirty || !secondsValid) return;
        setSaving(true);
        try {
          const data = await studio.saveVoiceSettings({
            maxSeconds: seconds, language: current.language,
            polish: current.polish === 'auto' ? 'auto' : current.polish === 'on',
          });
          if (data !== null && typeof data === 'object' && data.persisted === true) flash(t('voiceSettingsSaved'));
          else if (data !== null && typeof data === 'object' && typeof data.warning === 'string' && data.warning !== '') flash(data.warning);
          else flash(t('voiceSettingsRunOnly'));
        } catch (failure) {
          flash(failure !== null && typeof failure === 'object' && typeof failure.message === 'string' && failure.message !== '' ? failure.message : t('voiceSettingsRunOnly'));
        } finally {
          setSaving(false);
        }
      };

      const prepare = async function () {
        if (preparing) return;
        try {
          await studio.prepareModel();
          flash(t('voiceFinished'));
        } catch (failure) {
          flash(failure !== null && typeof failure === 'object' && typeof failure.message === 'string' && failure.message !== '' ? failure.message : t('voiceModelError', { message: asr.error || 'download failed' }));
        }
      };

      const secondsOptions = MAX_SECONDS_PRESETS.includes(server.maxSeconds) ? MAX_SECONDS_PRESETS : MAX_SECONDS_PRESETS.concat([server.maxSeconds]).sort(function (a, b) { return a - b; });

      return h('section', { className: clsx('pp-card', ready ? '' : 'pp-card-attention'), 'data-voice-state': asr.state },
        h('header', { className: 'pp-card-head' },
          h('span', { className: 'pp-card-icon' }, h(MicIcon, { size: 15 })),
          h('h2', { className: 'pp-card-title' }, t('sectionVoice')),
          h('span', { className: clsx('pp-card-note', ready ? '' : 'pp-card-note-warn') }, ready ? t('voiceReady') : t('voiceMissing')),
        ),
        h('p', { className: 'pp-hint' }, t('sectionVoiceDesc')),
        h('dl', { className: 'pp-kv' },
          h('div', null, h('dt', null, t('voiceEngine')), h('dd', null, t('voiceEngineValue'))),
          h('div', null, h('dt', null, t('voiceOptionalPolish')), h('dd', null, t('voiceOptionalPolishValue'))),
        ),
        !ready ? h('div', { className: 'pp-model-box', role: preparing ? 'status' : undefined },
          h('p', { className: 'pp-hint' }, t('voiceMissingHint')),
          preparing ? h('div', { className: 'pp-model-progress' },
            h('div', { className: 'pp-model-bar', role: 'progressbar', 'aria-label': t('voicePreparing'), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent === null ? 0 : percent },
              h('span', { className: 'pp-model-fill', style: { width: (percent === null ? 8 : Math.max(2, percent)) + '%' } })),
            h('span', { className: 'pp-hint' }, download !== null && percent !== null
              ? t('voiceDownloadLine', { file: download.name || '模型', percent })
              : t('voiceDownloadUnknown')),
          ) : null,
          !preparing && errorText !== '' ? h('p', { className: 'pp-hint pp-hint-warn', role: 'alert' }, t('voiceModelError', { message: errorText })) : null,
          !preparing ? h('div', { className: 'pp-card-actions' },
            h(Button, { variant: 'primary', className: 'pp-btn-sm', disabled: state.status !== 'ready' || state.preparing, onClick: prepare },
              errorText !== '' ? t('voiceRetry') : t('voicePrepare')),
          ) : null,
        ) : h('p', { className: 'pp-hint pp-model-ok' }, t('voiceReadyHint')),
        h('p', { className: 'pp-hint' }, t('voicePolishExplain')),
        h('p', { className: 'pp-hint pp-voice-privacy' }, t('voicePrivacy')),
        h('details', { className: 'pp-details' },
          h('summary', null, t('voiceSettingsOpen')),
          h('div', { className: 'pp-voice-form' },
            h('label', { className: 'pp-field', htmlFor: 'pp-language' },
              h('span', { className: 'pp-field-label' }, t('language')),
              h('select', {
                id: 'pp-language', className: 'pp-select', value: current.language, disabled: saving,
                onChange: function (event) { update({ language: event.target.value }); },
              }, LANGUAGE_CHOICES.map(function (value) { return h('option', { key: value, value }, languageLabel(t, value)); })),
            ),
            h('label', { className: 'pp-field', htmlFor: 'pp-max-seconds' },
              h('span', { className: 'pp-field-label' }, t('maxSecondsLabel')),
              h('select', {
                id: 'pp-max-seconds', className: 'pp-select', value: String(seconds), disabled: saving,
                onChange: function (event) { update({ maxSeconds: Number(event.target.value) }); },
              }, secondsOptions.map(function (value) { return h('option', { key: value, value: String(value) }, t('seconds', { n: value })); })),
              h('span', { className: 'pp-hint' }, t('maxSecondsHint')),
            ),
            h(Segmented, {
              label: t('polishLabel'), value: current.polish, onChange: function (value) { update({ polish: value }); },
              choices: [{ value: 'auto', label: t('polishAuto') }, { value: 'on', label: t('polishOn') }, { value: 'off', label: t('polishOff') }],
            }),
            h('div', { className: 'pp-card-actions' },
              h(Button, { variant: 'secondary', className: 'pp-btn-sm', disabled: saving || !dirty || !secondsValid, onClick: save },
                saving ? t('voiceSettingsSaving') : t('voiceSettingsSave')),
            ),
          ),
        ),
      );
    }

    /** Optimize card: active mode, the model that runs it, and the constraint contract. */
    function OptimizeCard(props) {
      const t = props.t;
      const state = props.state;
      const server = props.server;
      const activeMode = modeById(state.mode);
      const model = server.model !== null && typeof server.model === 'object' ? server.model : null;
      const ready = model === null || model.available !== false;
      const modelText = model !== null && typeof model.model === 'string' && model.model !== ''
        ? (typeof model.provider === 'string' && model.provider !== '' ? model.provider + '/' : '') + model.model
        : t('modelUnknown');
      return h('section', { className: clsx('pp-card', ready ? '' : 'pp-card-attention') },
        h('header', { className: 'pp-card-head' },
          h('span', { className: 'pp-card-icon' }, h(SparklesIcon, { size: 15 })),
          h('h2', { className: 'pp-card-title' }, t('sectionOptimize')),
          h('span', { className: clsx('pp-card-note', ready ? '' : 'pp-card-note-warn') },
            ready ? t('modelReady') : t('modelMissing')),
        ),
        h('dl', { className: 'pp-kv' },
          h('div', null, h('dt', null, t('modeLabel')), h('dd', null, activeMode.name)),
          h('div', null, h('dt', null, t('modelLabel')), h('dd', null, modelText)),
        ),
        h('p', { className: 'pp-hint' }, ready ? t('optimizeDesc') : t('optimizeHintKey')),
        h('details', { className: 'pp-details' },
          h('summary', null, t('optimizeDetails', { n: AGENT_CONSTRAINTS.length })),
          h('ol', { className: 'pp-constraints' },
            AGENT_CONSTRAINTS.map(function (item, index) {
              return h('li', { key: index },
                h('strong', null, item[0]),
                h('span', null, '：' + item[1]),
              );
            }),
          ),
        ),
      );
    }

    /**
     * Normalize the injected translator: the hub passes the locale binding,
     * which does not interpolate `{param}` placeholders, so the panel formats
     * one layer above it and falls back to its own copy.
     */
    function panelT(props) {
      const base = props !== null && props !== undefined && typeof props.t === 'function' ? props.t : null;
      return function t(key, params) {
        let value = null;
        if (base !== null) {
          try {
            value = base(key);
          } catch {
            value = null;
          }
        }
        if (typeof value !== 'string' || value === '') value = STRINGS[key];
        if (typeof value !== 'string') value = key;
        return format(value, params);
      };
    }


    function SidebarPanel(props) {
      const studio = props.studio;
      const t = panelT(props);
      const state = React.useSyncExternalStore(studio.subscribe, studio.getSnapshot);
      const server = state.server;
      const [toast, setToast] = React.useState(null);
      const toastTimer = React.useRef(null);

      const flash = React.useCallback(function (message) {
        if (typeof message !== 'string' || message === '') return;
        setToast(message);
        if (toastTimer.current !== null) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(function () { setToast(null); }, 4200);
      }, []);

      React.useEffect(function () {
        studio.ensureLoaded();
        return function () {
          if (toastTimer.current !== null) clearTimeout(toastTimer.current);
        };
      }, [studio]);

      const tone = statusTone(state);
      return h('section', { className: 'pp-panel', 'data-plugin': PLUGIN_ID, 'data-status': tone },
        h('header', { className: 'pp-head' },
          h('div', { className: 'pp-head-row' },
            h('span', { className: 'pp-logo' }, h(SparklesIcon, { size: 17 })),
            h('div', { className: 'pp-head-text' },
              h('h1', { className: 'pp-title' }, t('panelTitle')),
              h('p', { className: 'pp-subtitle' }, t('panelSubtitle')),
            ),
            h('span', { className: 'pp-head-spacer' }),
            h('button', {
              type: 'button', className: 'pp-iconbtn', 'aria-label': t('refresh'), title: t('refresh'),
              disabled: state.status === 'loading',
              onClick: function () { studio.refresh(); },
            }, state.status === 'loading' ? h(Spinner, { small: true }) : h(RefreshIcon, { size: 15 })),
          ),
          h('div', { className: 'pp-head-status' },
            h('span', { className: clsx('pp-chip', 'pp-chip-' + tone) },
              h('span', { className: 'pp-dot' }),
              h('span', { className: 'pp-chip-text' }, statusLabel(t, state)),
            ),
          ),
        ),
        h('div', { className: 'pp-body' },
          state.status === 'error'
            ? h('div', { className: 'pp-warn', role: 'alert' },
              h(AlertIcon, { size: 15 }),
              h('div', null, h('strong', null, t('statusError')), h('div', { className: 'pp-warn-detail' }, state.error || '')),
              h(Button, { variant: 'secondary', className: 'pp-btn-sm', onClick: function () { studio.refresh(); } }, t('retry')),
            )
            : null,
          h('div', { className: 'pp-grid' },
            h(ModeCard, { t, studio, state, server, flash }),
            h(OptimizeCard, { t, state, server }),
          ),
          h('footer', { className: 'pp-foot' },
            h('div', null, t('privacy')),
            h('div', { className: 'pp-foot-version' }, t('version', { v: VERSION })),
          ),
        ),
        toast !== null ? h('div', { className: 'pp-toast pp-toast-panel', role: 'status' }, toast) : null,
      );
    }

    // ------------------------------------------------------------------
    // input-studio main panel
    // ------------------------------------------------------------------

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16;
      return h(SparklesIcon, { size });
    }

    /** Two switches backed by the input-studio feature store. */
    function FeatureSwitches(props) {
      const t = props.t;
      const features = featureStore();
      const snapshot = React.useSyncExternalStore(features.subscribe, features.getSnapshot);
      const state = snapshot !== null && typeof snapshot === 'object' ? snapshot : EMPTY_FEATURES;
      const pending = state.pending !== null && typeof state.pending === 'object' ? state.pending : {};
      const [notice, setNotice] = React.useState('');
      const timer = React.useRef(null);
      React.useEffect(function () {
        if (typeof features.ensureLoaded === 'function') features.ensureLoaded();
        return function () { if (timer.current !== null) clearTimeout(timer.current); };
      }, []);
      const flash = function (message) {
        setNotice(message);
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(function () { setNotice(''); }, 3600);
      };
      const toggle = async function (id, enabled) {
        if (typeof features.toggle !== 'function') { flash(t('featureSaveFailed')); return; }
        try {
          const result = await features.toggle(id, enabled);
          if (result === null || typeof result !== 'object' || result.ok !== true) {
            flash(result !== null && typeof result === 'object' && typeof result.error === 'string' && result.error !== '' ? result.error : t('featureSaveFailed'));
          } else if (typeof result.warning === 'string' && result.warning !== '') {
            flash(result.warning);
          }
        } catch (error) {
          flash(error !== null && typeof error === 'object' && typeof error.message === 'string' && error.message !== '' ? error.message : t('featureSaveFailed'));
        }
      };
      return h('section', { className: 'pp-card pp-features' },
        h('header', { className: 'pp-card-head' },
          h('span', { className: 'pp-card-icon' }, h(SparklesIcon, { size: 15 })),
          h('h2', { className: 'pp-card-title' }, t('featuresTitle')),
        ),
        h('p', { className: 'pp-card-desc' }, t('featuresDesc')),
        Object.keys(FEATURE_KEYS).map(function (id) {
          const entry = Array.isArray(state.features)
            ? state.features.find(function (item) { return item !== null && typeof item === 'object' && item.id === id; })
            : undefined;
          const enabled = entry === undefined ? true : entry.enabled !== false;
          const locked = entry !== undefined && entry.locked === true;
          const busy = pending[id] === true;
          const keys = FEATURE_KEYS[id];
          const name = t(keys[0]);
          return h('div', { className: 'pp-switch-row', key: id },
            h('div', { className: 'pp-switch-text' },
              h('span', { className: 'pp-switch-name' }, name),
              h('span', { className: 'pp-switch-desc' }, t(keys[1])),
            ),
            locked
              ? h('span', { className: 'pp-badge pp-badge-muted' }, t('featureLocked'))
              : h('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': enabled,
                'aria-label': name,
                className: clsx('pp-switch', enabled ? 'pp-switch-on' : ''),
                disabled: busy,
                onClick: function () { toggle(id, !enabled); },
              }, h('span', { className: 'pp-switch-knob', 'aria-hidden': true })),
          );
        }),
        notice !== '' ? h('p', { className: 'pp-hint pp-hint-warn', role: 'status' }, notice) : null,
      );
    }

    /** Quick prompts come from the loader config; this view only lists them. */
    function QuickPromptsCard(props) {
      const t = props.t;
      const server = props.server;
      const prompts = Array.isArray(server.quickPrompts)
        ? server.quickPrompts.filter(function (entry) {
          return entry !== null && typeof entry === 'object' && typeof entry.label === 'string' && typeof entry.text === 'string' && entry.text !== '';
        })
        : [];
      return h('section', { className: 'pp-card pp-quick-card' },
        h('header', { className: 'pp-card-head' },
          h('span', { className: 'pp-card-icon' }, h(ChatIcon, { size: 15 })),
          h('h2', { className: 'pp-card-title' }, t('sectionQuickPrompts')),
          h('span', { className: 'pp-card-note' }, t('quickPromptsCount', { n: prompts.length })),
        ),
        h('p', { className: 'pp-hint' }, t('quickPromptsDesc')),
        prompts.length === 0
          ? h('p', { className: 'pp-hint' }, t('quickPromptsEmpty'))
          : h('ul', { className: 'pp-quick-list' },
            prompts.map(function (entry, index) {
              return h('li', { key: String(index) },
                h('span', { className: 'pp-quick-label' }, entry.label),
                h('span', { className: 'pp-quick-text' }, entry.text),
              );
            })),
        h('p', { className: 'pp-hint pp-quick-config' }, t('quickPromptsConfigHint')),
      );
    }

    /** The input-studio main panel: three views over the same studio store. */
    function InputStudioPage(props) {
      const studio = props.studio;
      const t = panelT(props);
      const fallbackNav = { getSnapshot: function () { return { view: 'overview' }; }, subscribe: function () { return function () {}; } };
      const nav = props.nav !== null && typeof props.nav === 'object'
        && typeof props.nav.getSnapshot === 'function' && typeof props.nav.subscribe === 'function'
        ? props.nav : fallbackNav;
      const navState = React.useSyncExternalStore(nav.subscribe, nav.getSnapshot);
      const view = normalizeView(navState !== null && typeof navState === 'object' ? navState.view : 'overview');
      const state = React.useSyncExternalStore(studio.subscribe, studio.getSnapshot);
      const server = state.server;
      const [toast, setToast] = React.useState(null);
      const toastTimer = React.useRef(null);
      const flash = React.useCallback(function (message) {
        if (typeof message !== 'string' || message === '') return;
        setToast(message);
        if (toastTimer.current !== null) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(function () { setToast(null); }, 4200);
      }, []);
      React.useEffect(function () {
        studio.ensureLoaded();
        return function () { if (toastTimer.current !== null) clearTimeout(toastTimer.current); };
      }, [studio]);
      const tone = statusTone(state);
      const views = [['overview', 'viewOverview'], ['optimize', 'viewOptimize'], ['quickPrompts', 'viewQuickPrompts']];
      const modeCard = h(ModeCard, { t, studio, state, server, flash });
      const optimizeCard = h(OptimizeCard, { t, state, server });
      let body;
      if (view === 'optimize') body = h('div', { className: 'pp-grid' }, modeCard, optimizeCard);
      else if (view === 'quickPrompts') body = h(QuickPromptsCard, { t, state, server });
      else {
        body = h(React.Fragment, null,
          h(FeatureSwitches, { t }),
          h('div', { className: 'pp-grid' }, modeCard, optimizeCard),
        );
      }
      return h('section', { className: 'pp-panel pp-studio', 'data-plugin': PLUGIN_ID, 'data-status': tone, 'data-view': view },
        h('header', { className: 'pp-head' },
          h('div', { className: 'pp-head-row' },
            h('span', { className: 'pp-logo' }, h(SparklesIcon, { size: 17 })),
            h('div', { className: 'pp-head-text' },
              h('h1', { className: 'pp-title' }, t('panelTitle')),
              h('p', { className: 'pp-subtitle' }, t('panelSubtitle')),
            ),
            h('span', { className: 'pp-head-spacer' }),
            h('button', {
              type: 'button', className: 'pp-iconbtn', 'aria-label': t('refresh'), title: t('refresh'),
              disabled: state.status === 'loading',
              onClick: function () { studio.refresh(); },
            }, state.status === 'loading' ? h(Spinner, { small: true }) : h(RefreshIcon, { size: 15 })),
          ),
          h('div', { className: 'pp-head-status' },
            h('span', { className: clsx('pp-chip', 'pp-chip-' + tone) },
              h('span', { className: 'pp-dot' }),
              h('span', { className: 'pp-chip-text' }, statusLabel(t, state)),
            ),
          ),
        ),
        h('nav', { className: 'pp-tabs', role: 'tablist', 'aria-label': t('tabsLabel') },
          views.map(function (entry) {
            const selected = view === entry[0];
            return h('button', {
              key: entry[0], type: 'button', role: 'tab', 'aria-selected': selected,
              className: clsx('pp-tab', selected ? 'pp-tab-on' : ''),
              onClick: function () { if (typeof nav.open === 'function') nav.open(entry[0]); },
            }, t(entry[1]));
          })),
        h('div', { className: 'pp-body' },
          state.status === 'error'
            ? h('div', { className: 'pp-warn', role: 'alert' },
              h(AlertIcon, { size: 15 }),
              h('div', null, h('strong', null, t('statusError')), h('div', { className: 'pp-warn-detail' }, state.error || '')),
              h(Button, { variant: 'secondary', className: 'pp-btn-sm', onClick: function () { studio.refresh(); } }, t('retry')),
            )
            : null,
          body,
          h('footer', { className: 'pp-foot' },
            h('div', null, t('privacy')),
            h('div', { className: 'pp-foot-version' }, t('version', { v: VERSION })),
          ),
        ),
        toast !== null ? h('div', { className: 'pp-toast pp-toast-panel', role: 'status' }, toast) : null,
      );
    }
    // ------------------------------------------------------------------
    // styles
    // ------------------------------------------------------------------

    const CSS = `
.pp-panel, .pp-toast, .pp-suggestion, .pp-composer-btn, .pp-input, .pp-rec-label, .pp-voice-status {
  --pp-info: var(--dsw-alias-button-info-fill, #2563eb);
  --pp-text: var(--dsw-alias-label-primary, #1f2937);
  --pp-accent: color-mix(in srgb, var(--pp-info) 78%, var(--pp-text));
  --pp-ok: var(--dsw-alias-state-success-primary, #12805c);
  --pp-warn: var(--dsw-alias-state-warn-primary, #a15c07);
  --pp-danger: var(--dsw-alias-state-error-primary, #c43b3b);
  --pp-ok-ink: color-mix(in srgb, var(--pp-ok) 60%, var(--pp-text));
  --pp-warn-ink: color-mix(in srgb, var(--pp-warn) 55%, var(--pp-text));
  --pp-danger-ink: color-mix(in srgb, var(--pp-danger) 60%, var(--pp-text));
  --pp-action-fill: var(--dsw-alias-button-primary-fill, #111827);
  --pp-action-hover: var(--dsw-alias-button-primary-hover, #1f2937);
  --pp-action-ink: var(--dsw-alias-label-primary-foreground, #fff);
  --pp-raised: var(--dsw-alias-bg-layer-2, #fff);
}
.pp-panel, .pp-toast, .pp-suggestion, .pp-composer-btn, .pp-input { box-sizing: border-box; }
.pp-panel *, .pp-toast * { box-sizing: border-box; }
.pp-panel {
  container-type: inline-size;
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 13px;
  line-height: 1.5;
  background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, #fff));
}
.pp-head { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.pp-head-row { display: flex; align-items: center; gap: 9px; min-width: 0; }
.pp-logo { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 9px; color: var(--pp-action-ink); background: var(--pp-action-fill); }
.pp-head-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pp-title { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: .01em; }
.pp-subtitle { margin: 0; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-head-spacer { flex: 1; }
.pp-head-status { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.pp-chip { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; padding: 3px 8px; border-radius: 999px; font-size: 11px; line-height: 16px; }
.pp-chip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-chip-ready { background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #1a7f37) 12%, transparent); }
.pp-chip-warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 13%, transparent); }
.pp-chip-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c4314b) 12%, transparent); }
.pp-chip-loading { background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 12%, transparent); }
.pp-chip-quiet { color: var(--dsw-alias-label-secondary, #8a8f98); border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); }
.pp-dot { width: 6px; height: 6px; border-radius: 999px; flex: none; background: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-chip-ready .pp-dot { background: var(--pp-ok-ink); }
.pp-chip-warn .pp-dot { background: var(--pp-warn-ink); }
.pp-chip-error .pp-dot { background: var(--pp-danger-ink); }
.pp-iconbtn { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, #8a8f98); cursor: pointer; }
.pp-iconbtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.06)); color: var(--dsw-alias-label-primary, #1f2328); }
.pp-iconbtn:disabled { opacity: .58; cursor: default; }
.pp-body { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 10px; }
.pp-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-items: start; }
@container (min-width: 640px) {
  .pp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.pp-card { display: flex; flex-direction: column; gap: 9px; min-width: 0; padding: 12px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: 11px; background: var(--dsw-alias-bg-layer-1, transparent); }
.pp-card-key { border-color: var(--dsw-alias-border-l2, rgba(0,0,0,.16)); }
.pp-card-key-off { border-color: color-mix(in srgb, var(--pp-accent) 45%, var(--dsw-alias-border-l1, transparent)); }
.pp-card-attention { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 32%, var(--dsw-alias-border-l1, transparent)); }
.pp-card-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.pp-card-icon { display: grid; place-items: center; flex: none; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-card-title { flex: 1; margin: 0; min-width: 0; font-size: 12px; font-weight: 650; letter-spacing: .01em; }
.pp-card-note { flex: none; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-card-note-warn { color: var(--pp-warn-ink); }
.pp-account { display: flex; flex-direction: column; gap: 4px; }
.pp-account-links { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11.5px; }
.pp-account-link { color: var(--pp-accent); text-decoration: none; }
.pp-account-link:hover { text-decoration: underline; }
.pp-account-balance { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-account-text { min-width: 0; }
.pp-account-refresh { border: 0.5px solid var(--dsw-alias-border-l2, #3a3f47); background: transparent; color: inherit; border-radius: 6px; padding: 0 6px; line-height: 18px; cursor: pointer; font-size: 11.5px; }
.pp-account-refresh:disabled { opacity: 0.58; cursor: default; }
.pp-suggestions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; margin: 2px 0 4px; }
.pp-quick-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 4px; font-size: 12px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-quick-confirm-send, .pp-quick-confirm-cancel { min-height: 26px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 7px; background: transparent; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }
.pp-quick-confirm-send { border-color: var(--pp-accent); color: var(--pp-accent); }
.pp-quick-confirm-send:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.1)); }
.pp-quick-confirm-send:focus-visible, .pp-quick-confirm-cancel:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 2px; }
.pp-suggestion { display: inline-flex; align-items: center; justify-content: center; height: 28px; max-width: 100%; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary, #1f2328); font: inherit; font-size: 12px; line-height: 1; white-space: nowrap; cursor: pointer; transition: background-color .15s ease, border-color .15s ease; }
.pp-suggestion:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.1)); }
.pp-suggestion:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 2px; }
.pp-card-desc { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-badge { flex: none; font-size: 10px; line-height: 16px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 999px; color: var(--dsw-alias-label-secondary, #8a8f98); white-space: nowrap; }
.pp-badge-on { color: var(--pp-ok-ink); border-color: color-mix(in srgb, var(--pp-ok) 45%, transparent); }
.pp-badge-off { color: var(--pp-warn-ink); border-color: color-mix(in srgb, var(--pp-warn) 45%, transparent); }
.pp-badge-muted { color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-key-state { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03)); }
.pp-key-mask { flex: 1; min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-key-mask-empty { color: var(--dsw-alias-label-secondary, #8a8f98); font-family: inherit; }
.pp-key-source { flex: none; max-width: 55%; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-key-form { display: flex; flex-direction: column; gap: 8px; }
.pp-input-wrap { position: relative; display: flex; align-items: center; }
.pp-input { width: 100%; min-height: 30px; padding: 0 34px 0 9px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 8px; background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 11.5px; }
.pp-input::placeholder { color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-input:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: var(--pp-accent); }
.pp-input:disabled { opacity: .6; }
.pp-input-btn { position: absolute; right: 4px; display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #8a8f98); cursor: pointer; }
.pp-input-btn:hover { color: var(--dsw-alias-label-primary, #1f2328); background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.06)); }
.pp-key-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pp-key-error { display: flex; align-items: flex-start; gap: 5px; margin: 0; font-size: 11px; line-height: 1.45; color: var(--pp-danger-ink); overflow-wrap: anywhere; }
.pp-key-error > svg { flex: none; margin-top: 1px; }
.pp-mode-list { display: grid; gap: 6px; }
.pp-mode-option { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 8px 9px; border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: 8px; background: var(--dsw-alias-bg-base, transparent); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pp-mode-option:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.03)); }
.pp-mode-option-on { border-color: var(--pp-accent); box-shadow: inset 0 0 0 1px var(--pp-accent); background: color-mix(in srgb, var(--pp-info) 7%, var(--dsw-alias-bg-base, transparent)); }
.pp-mode-top { display: flex; align-items: center; gap: 5px; min-width: 0; }
.pp-mode-glyph { display: grid; place-items: center; width: 14px; height: 14px; flex: none; border: 1.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.2)); border-radius: 999px; color: transparent; }
.pp-mode-option-on .pp-mode-glyph { border-color: var(--pp-accent); background: var(--pp-accent); color: var(--pp-action-ink); }
.pp-mode-name { font-size: 12px; font-weight: 650; }
.pp-mode-badge { font-size: 10px; line-height: 15px; padding: 0 5px; border: 1px solid color-mix(in srgb, var(--pp-info) 40%, transparent); border-radius: 999px; color: var(--pp-accent); white-space: nowrap; }
.pp-mode-desc { padding-left: 19px; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-default-row { display: flex; align-items: center; gap: 8px; padding-top: 7px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.pp-default-text { display: flex; flex: 1; flex-direction: column; gap: 1px; min-width: 0; }
.pp-label { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-default-value { font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 7px; font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap; }
.pp-btn:disabled { opacity: .58; cursor: default; }
.pp-btn-sm { min-height: 26px; padding: 0 8px; font-size: 10.5px; }
.pp-btn-primary { color: var(--pp-action-ink); background: var(--pp-action-fill); }
.pp-btn-primary:hover:not(:disabled) { background: var(--pp-action-hover); }
.pp-btn-secondary { color: var(--dsw-alias-label-primary, #1f2328); border-color: var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: var(--dsw-alias-bg-base, transparent); }
.pp-btn-secondary:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.04)); }
.pp-btn-ghost { color: var(--dsw-alias-label-secondary, #8a8f98); background: transparent; }
.pp-btn-ghost:hover:not(:disabled) { color: var(--dsw-alias-label-primary, #1f2328); background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.04)); }
.pp-btn-danger { color: var(--pp-danger-ink); border-color: color-mix(in srgb, var(--pp-danger) 40%, transparent); background: color-mix(in srgb, var(--pp-danger) 8%, transparent); }
.pp-kv { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin: 0; }
.pp-kv > div { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.pp-kv dt { flex: none; width: 64px; margin: 0; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-kv dd { margin: 0; min-width: 0; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-hint { margin: 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-hint-warn { color: var(--pp-warn-ink); }
.pp-details { padding-top: 7px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.pp-details summary { cursor: pointer; user-select: none; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-details summary:hover { color: var(--dsw-alias-label-primary, #1f2328); }
.pp-details-body { margin: 6px 0 0; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; }
.pp-constraints { margin: 7px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-constraints strong { color: var(--dsw-alias-label-primary, #1f2328); font-weight: 600; }
.pp-warn { display: flex; align-items: flex-start; gap: 7px; padding: 8px 9px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 35%, transparent); border-radius: 8px; color: var(--dsw-alias-label-primary, #1f2328); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 8%, transparent); font-size: 11.5px; line-height: 1.45; min-width: 0; overflow-wrap: anywhere; }
.pp-warn > svg { flex: none; color: var(--pp-warn-ink); }
.pp-warn-detail { margin-top: 3px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-warn .pp-btn { margin-left: auto; flex: none; }
.pp-foot { display: flex; flex-direction: column; gap: 3px; padding-top: 2px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-spinner { width: 13px; height: 13px; flex: none; border: 1.8px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: pp-spin .7s linear infinite; }
.pp-spinner-sm { width: 11px; height: 11px; border-width: 1.6px; }
@keyframes pp-spin { to { transform: rotate(360deg); } }
.pp-composer-actions { display: inline-flex; align-items: center; gap: 2px; min-width: 0; }
.pp-composer-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary, #737780); font: inherit; cursor: pointer; }
.pp-composer-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.06)); color: var(--dsw-alias-label-primary, #1f2328); }
.pp-composer-btn:disabled { color: var(--dsw-alias-label-secondary, #737780); background: transparent; cursor: default; }
.pp-composer-btn-recording { color: var(--pp-danger-ink); background: color-mix(in srgb, var(--pp-danger) 10%, transparent); }
.pp-composer-btn-busy { color: var(--pp-accent); }
.pp-toast { cursor: pointer; }
.pp-toast-error { border-color: color-mix(in srgb, var(--pp-danger) 45%, transparent); color: var(--pp-danger-ink); }
.pp-card-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pp-settings { display: flex; flex-direction: column; gap: 10px; padding: 10px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03)); }
.pp-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.pp-field-label { font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-seg { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.pp-seg-btn { min-height: 26px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.12)); border-radius: 7px; background: transparent; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }
.pp-seg-btn:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.04)); }
.pp-seg-btn:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 1px; }
.pp-seg-btn[aria-checked="true"], .pp-seg-btn[aria-pressed="true"] { border-color: var(--pp-accent); color: var(--pp-accent); background: color-mix(in srgb, var(--pp-info) 8%, transparent); }
.pp-select { width: 100%; min-height: 28px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 7px; background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 11.5px; }
.pp-input-num { width: 72px; min-height: 26px; padding: 0 6px; }
.pp-settings-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pp-rec-label { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #1f2328); white-space: nowrap; }
.pp-rec-dot { width: 6px; height: 6px; border-radius: 999px; flex: none; background: var(--pp-danger-ink); }
.pp-voice-status { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); white-space: nowrap; }
.pp-linkbtn { border: 0; padding: 0; background: transparent; color: var(--pp-accent); font: inherit; font-size: 11px; cursor: pointer; }
.pp-linkbtn:hover { text-decoration: underline; }
.pp-toast { position: fixed; left: 50%; bottom: 88px; transform: translateX(-50%); z-index: 9999; max-width: min(520px, calc(100vw - 32px)); padding: 8px 12px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 9px; color: var(--dsw-alias-label-primary, #1f2328); background: var(--pp-raised); box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.18)); font-size: 12px; line-height: 1.45; }
.pp-toast-panel { position: absolute; left: 14px; right: 14px; bottom: 14px; transform: none; max-width: none; }
@media (hover: none) { .pp-mode-option:hover { background: var(--dsw-alias-bg-base, transparent); } }
@media (prefers-reduced-motion: reduce) { .pp-suggestion { transition: none; } }
.pp-model-box { display: flex; flex-direction: column; gap: 7px; padding: 8px 9px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: 8px; }
.pp-model-progress { display: flex; flex-direction: column; gap: 4px; }
.pp-model-bar { height: 6px; overflow: hidden; border-radius: 999px; background: var(--dsw-alias-border-l1, rgba(0,0,0,.1)); }
.pp-model-fill { display: block; height: 100%; border-radius: inherit; background: var(--pp-info); transition: width .25s ease; }
.pp-model-ok { color: var(--pp-ok-ink); }
.pp-voice-form { display: flex; flex-direction: column; gap: 9px; margin-top: 8px; }
.pp-voice-privacy { font-size: 10.5px; }
.pp-tabs { flex: none; display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 14px; border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.pp-tab { min-height: 27px; padding: 0 10px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, #8a8f98); font: inherit; font-size: 11.5px; line-height: 1; cursor: pointer; }
.pp-tab:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.05)); color: var(--dsw-alias-label-primary, #1f2328); }
.pp-tab:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 1px; }
.pp-tab-on { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.04)); border-color: var(--dsw-alias-border-l2, rgba(0,0,0,.14)); color: var(--dsw-alias-label-primary, #1f2328); font-weight: 650; }
.pp-features { margin-bottom: 10px; }
.pp-switch-row { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
.pp-switch-row:first-of-type { border-top: 0; }
.pp-switch-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pp-switch-name { font-size: 12px; font-weight: 650; }
.pp-switch-desc { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-switch { position: relative; flex: none; width: 34px; height: 19px; padding: 0; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.2)); border-radius: 999px; background: transparent; cursor: pointer; }
.pp-switch:disabled { opacity: .58; cursor: default; }
.pp-switch:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 2px; }
.pp-switch-on { background: var(--pp-accent); border-color: var(--pp-accent); }
.pp-switch-knob { position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--dsw-alias-bg-base, #fff); box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: left .12s ease; }
.pp-switch-on .pp-switch-knob { left: 17px; }
.pp-quick-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.pp-quick-list li { display: flex; align-items: flex-start; gap: 8px; padding: 7px 8px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03)); }
.pp-quick-label { flex: none; max-width: 40%; padding: 1px 6px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 999px; font-size: 10.5px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-quick-text { flex: 1; min-width: 0; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #8a8f98); overflow-wrap: anywhere; }
.pp-quick-config { padding-top: 7px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); }
@media (prefers-reduced-motion: reduce) { .pp-switch-knob { transition: none; } }

`;
    function ensureStyles() {
      if (typeof document === 'undefined') return;
      if (document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]') !== null) return;
      const element = document.createElement('style');
      element.dataset.plugin = PLUGIN_ID;
      element.dataset.pluginCss = STYLE_ID;
      element.textContent = CSS;
      document.head.appendChild(element);
    }

    // ------------------------------------------------------------------
    // plugin
    // ------------------------------------------------------------------

    // Pages previously fed the assistant hub through `pageSources`; the new
    // package owns its own main panel and no longer exports hub pages.

    return {
      inject: ['slots', 'locale', 'layout'],
      __test: {
        encodeWav,
        formatElapsed,
        arrayBufferToBase64,
        applyComposerText,
        sendQuickPrompt,
        insertQuickPrompt,
        assistantAnswerText,
        formalAnswerOfTurn,
        quickInputStatus,
        decodeQuickInputStatus,
        VoiceRecorder,
        blobToVoiceAudio,
        trimSilence,
        ComposerActions,
        ComposerButton,
        QuickSuggestions,
        chooseRecorderMimeType,
        createStudio,
        createNavigationStore,
        normalizeView,
        InputStudioPage,
        FeatureSwitches,
        QuickPromptsCard,
        PanelIcon,
        SidebarPanel,
        NAV_VIEWS,
        FEATURE_KEYS,
        STRINGS,
        MODES,
        AGENT_CONSTRAINTS,
        CSS,
      },
      apply(ctx) {
        if (ctx === null || typeof ctx !== 'object') return undefined;
        ensureStyles();
        try {
          for (const key of LEGACY_STORAGE_KEYS) window.localStorage.removeItem(key);
        } catch {
          // Older versions may have left storage entries; failing to remove them
          // must not block activation.
        }
        const tolerant = function (register) {
          try { return register(); } catch (error) {
            // A re-applied module finds its own earlier registration still present.
            if (!/already has/u.test(String(error && error.message))) throw error;
            return function () {};
          }
        };
        if (ctx.locale !== undefined && typeof ctx.locale.register === 'function') {
          const register = function () { ctx.locale.register(NS, { zh: STRINGS, en: STRINGS }); };
          try {
            if (typeof ctx.effect === 'function') tolerant(function () { return ctx.effect(register, 'input-studio:locale'); });
            else tolerant(register);
          } catch (error) {
            if (!/already has/u.test(String(error && error.message))) throw error;
          }
        }
        const t = makeT(ctx);
        const slots = ctx.slots;
        if (slots === null || slots === undefined || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
          return undefined;
        }
        const studio = createStudio();
        studio.ensureLoaded();
        const nav = createNavigationStore('overview');
        const features = featureStore();
        try { if (typeof features.ensureLoaded === 'function') features.ensureLoaded(); } catch { /* switches stay on */ }
        const safeService = function (name) {
          try {
            if (typeof ctx.get === 'function') {
              const value = ctx.get(name);
              if (value !== undefined) return value;
            }
          } catch { /* optional service */ }
          try { return ctx[name]; } catch { return undefined; }
        };
        /** Select this plugin's main panel and switch its view. */
        const openView = function (view) {
          const next = nav.open(view);
          try {
            const layout = safeService('layout');
            if (layout !== null && layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel(PANEL_ID);
          } catch (error) {
            try { console.warn('[input-studio] navigation failed', error); } catch { /* no console */ }
          }
          return next;
        };
        // Optional navigation service for Workbench and other plugins.
        if (typeof ctx.provide === 'function') {
          try {
            ctx.provide('inputStudioNavigation', {
              open: openView,
              views: NAV_VIEWS.slice(),
              panelId: PANEL_ID,
              getView: function () { return nav.getSnapshot().view; },
            });
          } catch (error) {
            try { console.warn('[input-studio] navigation service unavailable', error); } catch { /* no console */ }
          }
        }

        // Main panel: keyed `main` slot registered under the input-studio id.
        ctx.slots.inject('main', function () {
          return tolerant(function () {
            return slots.register({
              name: 'main',
              key: PANEL_ID,
              locale: NS,
              inject: function () { return { studio, nav, t }; },
            }, InputStudioPage);
          });
        });

        // Sidebar entry: hidden while Workbench owns the single sidebar entry.
        ctx.slots.inject('sidebar.panellist', function () {
          let dispose = null;
          const sync = function () {
            const managed = typeof window !== 'undefined' && window.__DSH_WORKBENCH_ACTIVE__ === true;
            if (managed) {
              if (dispose !== null) { try { dispose(); } catch { /* already gone */ } dispose = null; }
            } else if (dispose === null) {
              dispose = tolerant(function () {
                return slots.register({
                  name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS,
                  label: function () { return t('panelName'); },
                }, PanelIcon);
              });
            }
          };
          const onPresence = function () { sync(); };
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('dsh-workbench:presence', onPresence);
          sync();
          return function () {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('dsh-workbench:presence', onPresence);
            if (dispose !== null) { try { dispose(); } catch { /* already gone */ } dispose = null; }
          };
        });

        // Right-sidebar tab is optional; the main panel above is the primary surface.
        let tabs;
        try { tabs = safeService('sidebarRightTabs'); } catch { tabs = undefined; }
        if (tabs !== null && tabs !== undefined && typeof tabs.register === 'function') {
          ctx.effect(function () {
            return tabs.register({
              id: PLUGIN_ID,
              kind: TAB_KIND,
              priority: 'extension',
              multiple: false,
              keepMounted: true,
              title: function () { return t('tabTitle'); },
              guide: [
                {
                  id: PANEL_ID,
                  order: 40,
                  title: function () { return t('tabGuideTitle'); },
                  description: function () { return t('tabGuideDesc'); },
                  icon: SparklesIcon,
                },
              ],
            });
          }, 'input-studio:tab-type');

          ctx.effect(function () {
            return slots.inject('sidebar.right.pane.tab', function () {
              return tolerant(function () {
                return slots.register({
                  name: 'sidebar.right.pane.tab',
                  key: PLUGIN_ID,
                  locale: NS,
                  inject: function (sessionId) {
                    return { studio, sessionId: String(sessionId), t };
                  },
                }, SidebarPanel);
              });
            });
          }, 'input-studio:tab-body');
        }

        const registerComposerSlot = function (name, id, order, component, label) {
          ctx.effect(function () {
            return slots.inject(name, function () {
              return tolerant(function () {
                return slots.register({
                  name: name,
                  id: id,
                  order: order,
                  locale: NS,
                  inject: function (sessionId) {
                    return { studio, sessionId: String(sessionId), t };
                  },
                }, component);
              });
            });
          }, label);
        };
        registerComposerSlot('conversation.chat.turnTail', 'input-studio-quick-prompts', 30, QuickSuggestions, 'input-studio:quick-suggestions');
        registerComposerSlot('conversation.input.right', 'input-studio-actions', 30, ComposerActions, 'input-studio:composer-actions');

        return undefined;
      },
    };
  },
});
