// dsh-input-studio — browser half: quick prompts only.
//
// Plain browser module in the Dynamic ModuleLoader format used by DSH client
// plugins. React comes from the shared module table; no JSX and no build step.
//
// Surfaces:
//   - the quick-prompt main panel (key `input-studio`) with the quick-prompts
//     switch and the configured prompt list;
//   - one page in the right Sidebar (kind `input-studio`) with the same panel;
//   - one sidebar icon entry (id `input-studio`, hidden while Workbench owns
//     the single sidebar entry);
//   - suggestion chips below every completed formal answer: a click quotes that
//     answer; an empty draft asks for inline confirmation before submitting,
//     while a draft or attachments only insert at the cursor;
//   - the `inputStudioNavigation` service: open(view) selects the main panel.

window.__ModuleLoader__.load({
  id: 'dsh-input-studio',
  factory(require, shared = {}) {
    const React = require('react');
    const h = React.createElement;
    const tooltip = shared.tooltip ?? (typeof createTooltip === 'function' ? createTooltip(React) : null);
    const Tooltip = tooltip ? tooltip.Tooltip : null;

    const NS = 'inputStudio';
    const PLUGIN_ID = 'input-studio';
    const PANEL_ID = 'input-studio';
    const TAB_KIND = 'input-studio';
    const STYLE_ID = PLUGIN_ID + '/client.css';
    const VERSION = '0.3.1';
    const QUICK_PROMPTS_PATH = '/input-studio/quick-prompts';
    const NAV_VIEWS = ['overview'];
    const FEATURE_KEYS = {
      quickPrompts: ['featureQuickPrompts', 'featureQuickPromptsDesc'],
    };
    // Old voice drafts may still sit in the user's localStorage; clear them on load.
    const LEGACY_STORAGE_KEYS = [
      'dsh.prompt-studio.voice.prefs.v1',
      'dsh.prompt-studio.voice.history.v1',
    ];
    const FEATURE_STORE_KEY = '__INPUT_STUDIO_FEATURES__';
    const EMPTY_FEATURES = Object.freeze({ features: [], pending: {} });
    const INERT_FEATURES = Object.freeze({ getSnapshot: () => EMPTY_FEATURES, subscribe: () => () => {}, isEnabled: () => true });
    const QUICK_ANSWER_TEXT_LIMIT = 2000;
    const QUICK_INPUT_IDLE = 'pec';

    /** The shared switch store, or an inert stand-in when this surface runs without it. */
    function featureStore() {
      const store = typeof window !== 'undefined' ? window[FEATURE_STORE_KEY] : undefined;
      return store !== undefined && store !== null && typeof store.getSnapshot === 'function' ? store : INERT_FEATURES;
    }

    const STRINGS = {
      "tabTitle": "快捷提问",
      "tabGuideTitle": "快捷提问",
      "tabGuideDesc": "每条已完成回答下方的问题胶囊",
      "panelTitle": "快捷提问",
      "panelSubtitle": "每条已完成回答下方的问题胶囊",
      "panelName": "快捷提问",
      "refresh": "刷新",
      "retry": "重试",
      "cancel": "取消",
      "statusLoading": "正在加载快捷提问…",
      "statusReady": "快捷提问已加载",
      "statusError": "快捷提问服务不可用",
      "quickSuggestions": "快捷提问",
      "quickConfirmLabel": "引用第 {turn} 轮回答并发送「{label}」？",
      "quickConfirmSend": "引用并发送",
      "quickConfirmCancel": "取消",
      "quickSubmitting": "正在提交…",
      "quickSubmitAccepted": "已提交，输入框已清空",
      "quickSubmitRejected": "未发送，内容已保留，可在输入框重试发送",
      "quickQuotedInserted": "已引用原回答并把快捷提问插入光标处，请确认后发送",
      "quickInserted": "已插入快捷提问，请确认后发送",
      "quickQuoteFailed": "无法引用原回答，快捷提问未发送",
      "quickWriteFailed": "未能写入快捷提问，未发送",
      "quickBusy": "输入框正在处理中，请稍后再试",
      "quickFailed": "快捷提问处理失败，请手动输入",
      "quickQuoteLabel": "原回答",
      "quickQuoteTitle": "第 {turn} 轮回答",
      "featuresTitle": "功能开关",
      "featuresDesc": "关闭后立即隐藏每条回答下方的快捷提问，并写回当前 profile 的 input-studio 行。",
      "featureQuickPrompts": "快捷提问",
      "featureQuickPromptsDesc": "每条已完成回答下方的问题胶囊：空草稿先确认再引用原回答发送，已有草稿或附件时只插入光标处。",
      "featureLocked": "已在配置中关闭",
      "featureSaveFailed": "功能开关保存失败",
      "sectionQuickPrompts": "快捷提问",
      "quickPromptsDesc": "每条已完成回答下方显示的问题胶囊；点击会把原回答作为引用插入。空草稿需再确认后提交；已有草稿或附件时只插入，不自动发送。",
      "quickPromptsEmpty": "当前没有可用的快捷提问。",
      "quickPromptsConfigHint": "快捷提问来自 input-studio 配置里的 proPrompt.quickPrompts（最多 6 条）。",
      "quickPromptsCount": "共 {n} 条",
      "privacy": "快捷提问不写入额外存储。",
      "version": "版本 {v}"
    };

    function format(text, params) {
      if (params === undefined || params === null) return text;
      return String(text).replace(/\{(\w+)\}/g, function (match, key) {
        return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match;
      });
    }

    /** 宿主返回空值或原键时回退内置文案。 */
    function translateValue(base, key, params) {
      let value = null;
      if (typeof base === 'function') {
        try { value = base(key); } catch { value = null; }
      }
      if (typeof value !== 'string' || value === '' || value === key) value = STRINGS[key];
      if (typeof value !== 'string') value = key;
      return format(value, params);
    }

    function makeT(ctx) {
      let bound = null;
      try {
        bound = ctx !== null && ctx.locale !== undefined && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;
      } catch { bound = null; }
      return function t(key, params) { return translateValue(bound, key, params); };
    }

    function panelT(props) {
      const base = props !== null && props !== undefined && typeof props.t === 'function' ? props.t : null;
      return function t(key, params) { return translateValue(base, key, params); };
    }

    function localized(t, key, params) {
      let value = null;
      if (typeof t === 'function') { try { value = t(key); } catch { value = null; } }
      if (typeof value !== 'string' || value === '' || value === key) value = STRINGS[key];
      if (typeof value !== 'string') value = key;
      return format(value, params);
    }

    function clsx() {
      const parts = [];
      for (let index = 0; index < arguments.length; index += 1) { if (arguments[index]) parts.push(arguments[index]); }
      return parts.join(' ');
    }

    // ------------------------------------------------------------------
    // icons and tiny primitives
    // ------------------------------------------------------------------

    function Icon({ size = 16, children, ...rest }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', ...rest,
      }, children);
    }
    function ChatIcon(props) {
      return h(Icon, { size: props && props.size ? props.size : 16 }, h('path', { d: 'M4.5 5.5h15v10h-9l-4 3v-3h-2z' }));
    }
    function SparklesIcon(props) {
      const size = props && props.size ? props.size : 16;
      return h(Icon, { size },
        h('path', { d: 'M12 3.2l1.55 4.7 4.7 1.55-4.7 1.55L12 15.7l-1.55-4.7-4.7-1.55 4.7-1.55L12 3.2z' }),
        h('path', { d: 'M18.5 14.2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z' }),
      );
    }
    function RefreshIcon(props) {
      return h(Icon, { size: props && props.size ? props.size : 14 }, h('path', { d: 'M20 11a8 8 0 1 0-2.3 6.3' }), h('path', { d: 'M20 5v6h-6' }));
    }
    function AlertIcon(props) {
      return h(Icon, { size: props && props.size ? props.size : 16 }, h('path', { d: 'M12 4l8.5 15h-17L12 4z' }), h('path', { d: 'M12 9.5v4.2' }), h('path', { d: 'M12 16.8h.01' }));
    }
    function Spinner({ small }) {
      return h('span', { className: clsx('pp-spinner', small ? 'pp-spinner-sm' : ''), 'aria-hidden': 'true' });
    }
    function Button({ variant, disabled, children, className, ...rest }) {
      return h('button', { type: 'button', disabled, className: clsx('pp-btn', 'pp-btn-' + (variant || 'secondary'), className), ...rest }, children);
    }

    // ------------------------------------------------------------------
    // quick prompt catalog store
    // ------------------------------------------------------------------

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
      let state = { status: 'idle', error: null, quickPrompts: [] };
      const listeners = new Set();
      let loading = null;
      let loaded = false;
      function emit() { listeners.forEach(function (listener) { listener(); }); }
      function set(patch) { state = { ...state, ...patch }; emit(); }

      async function request(path) {
        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(function () { timedOut = true; controller.abort(); }, 15000);
        try {
          const response = await fetch(path, {
            method: 'GET', credentials: 'same-origin', cache: 'no-store',
            headers: { 'content-type': 'application/json' }, signal: controller.signal,
          });
          let payload = null;
          try { payload = await response.json(); } catch { payload = null; }
          if (!response.ok || payload === null || payload.ok !== true) {
            const detail = payload !== null && payload.error !== undefined && payload.error !== null ? payload.error : null;
            const message = detail !== null && typeof detail.message === 'string' ? detail.message : '快捷提问服务返回错误（HTTP ' + response.status + '）';
            const error = new Error(message);
            error.code = detail !== null && typeof detail.code === 'string' ? detail.code : 'HTTP_' + response.status;
            throw error;
          }
          return payload.data;
        } catch (error) {
          if (error !== null && typeof error === 'object' && typeof error.code === 'string' && error.message !== undefined) throw error;
          if (timedOut) { const timeout = new Error('请求超时，请稍后重试'); timeout.code = 'TIMEOUT'; throw timeout; }
          const network = new Error('无法连接快捷提问服务，请确认 DSH 正在运行后重试'); network.code = 'NETWORK'; throw network;
        } finally { clearTimeout(timer); }
      }

      async function load(force) {
        if (loading !== null && !force) return loading;
        if (!force && loaded && state.status === 'ready') return;
        set({ status: 'loading', error: null });
        loading = (async function () {
          try {
            const data = await request(QUICK_PROMPTS_PATH);
            const prompts = readQuickPrompts(data !== null && typeof data === 'object' ? data.quickPrompts : null);
            if (prompts === null) throw new Error('快捷提问列表格式无效');
            loaded = true;
            set({ status: 'ready', error: null, quickPrompts: prompts });
          } catch (error) {
            set({ status: 'error', error: error !== null && typeof error.message === 'string' && error.message !== '' ? error.message : '快捷提问服务不可用' });
          } finally { loading = null; }
        })();
        return loading;
      }

      return {
        getSnapshot: function () { return state; },
        subscribe: function (listener) { listeners.add(listener); return function () { listeners.delete(listener); }; },
        ensureLoaded: function () { return load(false); },
        refresh: function () { return load(true); },
      };
    }

    // ------------------------------------------------------------------
    // navigation (single view; legacy view ids fall back to overview)
    // ------------------------------------------------------------------

    function normalizeView(value) {
      return NAV_VIEWS.includes(value) ? value : 'overview';
    }

    function createNavigationStore(initial) {
      let state = Object.freeze({ view: normalizeView(initial) });
      const listeners = new Set();
      return {
        getSnapshot: function () { return state; },
        subscribe: function (listener) { listeners.add(listener); return function () { listeners.delete(listener); }; },
        open: function (view) {
          const next = normalizeView(view);
          if (state.view !== next) {
            state = Object.freeze({ view: next });
            for (const listener of [...listeners]) { try { listener(); } catch { /* one listener must not stop the others */ } }
          }
          return next;
        },
      };
    }

    // ------------------------------------------------------------------
    // quick prompt helpers
    // ------------------------------------------------------------------

    /** Concatenate the visible assistant text blocks (matches the host's assistantText). */
    function assistantAnswerText(blocks) {
      if (!Array.isArray(blocks)) return '';
      let text = '';
      for (const block of blocks) {
        if (block !== null && typeof block === 'object' && block.kind === 'text' && typeof block.text === 'string') text += block.text;
      }
      return text;
    }

    /** Durable closing formal answer of one completed Turn, or null. */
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
      } catch { return null; }
    }

    /**
     * Primitive selector value for the composer state a quick prompt cares about.
     * p = plain, s = sending, b = other busy phase; e/d = empty/non-empty draft;
     * c/a = no/with attachments.
     */
    function quickInputStatus(snapshot) {
      const phase = snapshot !== null && typeof snapshot === 'object' && typeof snapshot.phase === 'string' ? snapshot.phase : 'plain';
      const tag = phase === 'plain' ? 'p' : phase === 'sending' ? 's' : 'b';
      const draft = snapshot !== null && typeof snapshot === 'object' && typeof snapshot.draft === 'string' ? snapshot.draft : '';
      const attachments = snapshot !== null && typeof snapshot === 'object' && Array.isArray(snapshot.attachmentIds) ? snapshot.attachmentIds.length : 0;
      return tag + (draft.trim() === '' ? 'e' : 'd') + (attachments === 0 ? 'c' : 'a');
    }

    function decodeQuickInputStatus(status) {
      const value = typeof status === 'string' && status.length === 3 ? status : QUICK_INPUT_IDLE;
      return {
        plain: value[0] === 'p', sending: value[0] === 's', busy: value[0] === 'b',
        empty: value[1] === 'e', attachmentsEmpty: value[2] === 'c', idle: value === QUICK_INPUT_IDLE,
      };
    }

    /**
     * Read the submission receipt from the observed composer state. DSH's
     * InputActions.submit() returns void; the machine clears the committed draft
     * only on an accepted sink outcome and keeps it on refusal/failure, so the
     * next published InputState is the evidence we report.
     * @returns {'inflight'|'accepted'|'rejected'}
     */
    function quickSubmitVerdict(input) {
      const status = typeof input === 'string' ? decodeQuickInputStatus(input) : input;
      if (status === null || typeof status !== 'object') return 'rejected';
      if (!status.plain) return 'inflight';
      return status.empty && status.attachmentsEmpty ? 'accepted' : 'rejected';
    }

    function quickQuoteText(answer) {
      const text = typeof answer.text === 'string' ? answer.text.replace(/\r\n?/g, '\n').trim() : '';
      if (text.length <= QUICK_ANSWER_TEXT_LIMIT) return text;
      return text.slice(0, QUICK_ANSWER_TEXT_LIMIT).replace(/\s+$/u, '') + '…';
    }

    function quickQuoteSummary(answer, t) {
      const compact = answer.text.replace(/\s+/g, ' ').trim();
      const body = compact.length > 40 ? compact.slice(0, 40) + '…' : compact;
      return {
        label: localized(t, 'quickQuoteLabel'),
        title: localized(t, 'quickQuoteTitle', { turn: answer.turn }),
        detail: answer.messageId,
        body: body,
      };
    }

    /**
     * Insert the original answer as a native quote followed by the prompt at the cursor.
     * Never submits and never replaces a draft.
     * @returns {'inserted'|'quote-failed'|'text-failed'|'failed'}
     */
    function insertQuickPrompt(inputActions, answer, text, t) {
      const prompt = typeof text === 'string' ? text.trim() : '';
      if (prompt === '' || answer === null || typeof answer !== 'object') return 'failed';
      if (inputActions === null || typeof inputActions !== 'object') return 'failed';
      if (typeof inputActions.insertQuote !== 'function' || typeof inputActions.captureInsertion !== 'function' || typeof inputActions.insertText !== 'function') return 'quote-failed';
      const quote = quickQuoteText(answer);
      if (quote === '') return 'quote-failed';
      try { if (!inputActions.insertQuote(quote, quickQuoteSummary(answer, t))) return 'quote-failed'; } catch { return 'quote-failed'; }
      let span;
      try { span = inputActions.captureInsertion(); } catch { return 'text-failed'; }
      try { if (inputActions.insertText(prompt, span) !== true) return 'text-failed'; } catch { return 'text-failed'; }
      return 'inserted';
    }

    /**
     * Empty-draft path only: quote the answer, insert the prompt, then call submit()
     * immediately. 'requested' means the void submit call was dispatched; acceptance
     * is observed from InputState afterwards (see quickSubmitVerdict).
     * @returns {'requested'|'quote-failed'|'write-failed'|'submit-failed'|'failed'}
     */
    function sendQuickPrompt(inputActions, answer, text, t) {
      const prompt = typeof text === 'string' ? text.trim() : '';
      if (prompt === '' || inputActions === null || typeof inputActions !== 'object') return 'failed';
      const outcome = insertQuickPrompt(inputActions, answer, prompt, t);
      if (outcome === 'quote-failed') return 'quote-failed';
      if (outcome === 'text-failed') {
        try { if (typeof inputActions.setDraft === 'function') inputActions.setDraft(''); } catch { /* editor may be busy */ }
        return 'write-failed';
      }
      if (outcome !== 'inserted') return 'failed';
      if (typeof inputActions.submit !== 'function') return 'submit-failed';
      try { inputActions.submit(); } catch { return 'submit-failed'; }
      return 'requested';
    }

    function useComposerNotice() {
      const [notice, setNotice] = React.useState(null);
      const timer = React.useRef(null);
      const flash = React.useCallback(function (message, kind) {
        setNotice({ message: message, kind: kind === 'error' ? 'error' : 'info' });
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(function () { setNotice(null); }, kind === 'error' ? 5200 : 2800);
      }, []);
      React.useEffect(function () {
        return function () { if (timer.current !== null) clearTimeout(timer.current); };
      }, []);
      return { notice: notice, setNotice: setNotice, flash: flash };
    }

    // ------------------------------------------------------------------
    // answer-tail quick suggestions
    // ------------------------------------------------------------------

    function QuickSuggestions(props) {
      const studio = props.studio;
      const t = panelT(props);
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
      const [pending, setPending] = React.useState(null);
      const pendingRef = React.useRef(null);
      const pendingActive = pending !== null;

      React.useEffect(function () { studio.ensureLoaded(); }, [studio, sessionId]);
      React.useEffect(function () {
        setConfirming(null);
        confirmLockRef.current = null;
        pendingRef.current = null;
        setPending(null);
      }, [sessionId]);
      // Observe the real submission receipt: DSH clears the draft only after the host accepts.
      React.useEffect(function () {
        if (pending === null) return;
        if (pending.sessionId !== sessionId) {
          pendingRef.current = null;
          setPending(null);
          return;
        }
        const verdict = quickSubmitVerdict(gateRef.current);
        if (verdict === 'inflight') return;
        pendingRef.current = null;
        setPending(null);
        if (verdict === 'accepted') feedback.flash(t('quickSubmitAccepted'), 'info');
        else feedback.flash(t('quickSubmitRejected'), 'error');
      }, [inputStatus, pendingActive, sessionId]);

      const quickPrompts = Array.isArray(state.quickPrompts) ? state.quickPrompts : [];
      const answer = formalAnswerOfTurn(turn);
      if (!showQuick || quickPrompts.length === 0 || answer === null) return null;
      const effective = gate.idle && !pendingActive && confirming !== null && quickPrompts[confirming] !== undefined ? confirming : null;
      const prevent = function (event) { event.preventDefault(); };
      const insertOnly = function (entry) {
        const outcome = insertQuickPrompt(inputActions, answer, entry.text, t);
        if (outcome === 'inserted') feedback.flash(t('quickQuotedInserted'), 'info');
        else if (outcome === 'text-failed') feedback.flash(t('quickWriteFailed'), 'error');
        else feedback.flash(t('quickQuoteFailed'), 'error');
      };
      const pick = function (index) {
        if (pendingRef.current !== null) return;
        const entry = quickPrompts[index];
        if (entry === undefined) return;
        confirmLockRef.current = null;
        const current = gateRef.current;
        if (!current.plain) { setConfirming(null); feedback.flash(t('quickBusy'), 'error'); return; }
        if (!current.empty || !current.attachmentsEmpty) { setConfirming(null); insertOnly(entry); return; }
        // An empty idle draft only arms this answer's inline confirmation.
        setConfirming(index);
      };
      const cancel = function () { confirmLockRef.current = null; setConfirming(null); };
      const confirm = function (index) {
        if (pendingRef.current !== null) return;
        const entry = quickPrompts[index];
        if (entry === undefined) { cancel(); return; }
        // A duplicated confirm event before React removes the row must not submit twice.
        if (confirmLockRef.current === index) return;
        const current = gateRef.current;
        if (!current.plain) { cancel(); feedback.flash(t('quickBusy'), 'error'); return; }
        if (!current.empty || !current.attachmentsEmpty) { cancel(); insertOnly(entry); return; }
        confirmLockRef.current = index;
        const record = { sessionId: sessionId, turn: answer.turn, messageId: answer.messageId, index: index };
        pendingRef.current = record;
        setPending(record);
        const outcome = sendQuickPrompt(inputActions, answer, entry.text, t);
        setConfirming(null);
        if (outcome === 'requested') return;
        pendingRef.current = null;
        setPending(null);
        if (outcome === 'quote-failed') feedback.flash(t('quickQuoteFailed'), 'error');
        else if (outcome === 'write-failed') feedback.flash(t('quickWriteFailed'), 'error');
        else if (outcome === 'submit-failed') feedback.flash(t('quickSubmitRejected'), 'error');
        else feedback.flash(t('quickFailed'), 'error');
      };
      const confirmingEntry = effective !== null ? quickPrompts[effective] : null;
      const pendingInFlight = pendingActive && quickSubmitVerdict(gate) === 'inflight';
      return h(React.Fragment, null,
        h('div', {
          className: 'pp-suggestions', role: 'group', 'aria-label': t('quickSuggestions'),
          'data-answer-turn': String(answer.turn), 'data-answer-message-id': answer.messageId,
        },
          quickPrompts.map(function (entry, index) {
            const chip = h('button', {
              type: 'button', className: 'pp-suggestion', 'aria-label': entry.label,
              onMouseDown: prevent, onClick: function () { pick(index); },
            }, entry.label);
            if (!Tooltip) return h(React.Fragment, { key: String(index) }, chip);
            return h(Tooltip, { key: String(index), label: entry.text, side: 'top', align: 'center', delayMs: 250, maxWidth: 360 }, chip);
          })),
        confirmingEntry !== null
          ? h('div', { className: 'pp-quick-confirm', role: 'group', 'aria-label': t('quickConfirmLabel', { turn: answer.turn, label: confirmingEntry.label }) },
            h('span', { className: 'pp-quick-confirm-text' }, t('quickConfirmLabel', { turn: answer.turn, label: confirmingEntry.label })),
            h('button', { type: 'button', className: 'pp-quick-confirm-send', onClick: function () { confirm(effective); } }, t('quickConfirmSend')),
            h('button', { type: 'button', className: 'pp-quick-confirm-cancel', onClick: cancel }, t('quickConfirmCancel')),
          )
          : null,
        pendingInFlight
          ? h('div', { className: 'pp-quick-submit', role: 'status', 'aria-live': 'polite' }, t('quickSubmitting'))
          : null,
        feedback.notice !== null
          ? h('div', {
            className: clsx('pp-toast', feedback.notice.kind === 'error' ? 'pp-toast-error' : ''),
            role: feedback.notice.kind === 'error' ? 'alert' : 'status',
            onClick: function () { feedback.setNotice(null); },
          }, feedback.notice.message)
          : null,
      );
    }

    // ------------------------------------------------------------------
    // panel surfaces
    // ------------------------------------------------------------------

    function statusTone(state) {
      if (state.status === 'error') return 'error';
      if (state.status === 'ready') return 'ready';
      return 'loading';
    }

    function statusLabel(t, state) {
      if (state.status === 'error') return t('statusError');
      if (state.status === 'ready') return t('statusReady');
      return t('statusLoading');
    }

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16;
      return h(SparklesIcon, { size });
    }

    /** One switch backed by the input-studio feature store. */
    function FeatureSwitches(props) {
      const t = panelT(props);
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
          } else if (typeof result.warning === 'string' && result.warning !== '') flash(result.warning);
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
                type: 'button', role: 'switch', 'aria-checked': enabled, 'aria-label': name,
                className: clsx('pp-switch', enabled ? 'pp-switch-on' : ''), disabled: busy,
                onClick: function () { toggle(id, !enabled); },
              }, h('span', { className: 'pp-switch-knob', 'aria-hidden': true })),
          );
        }),
        notice !== '' ? h('p', { className: 'pp-hint pp-hint-warn', role: 'status' }, notice) : null,
      );
    }

    /** Quick prompts come from the loader config; this card only lists them. */
    function QuickPromptsCard(props) {
      const t = panelT(props);
      const prompts = Array.isArray(props.quickPrompts)
        ? props.quickPrompts.filter(function (entry) {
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

    /** Shared panel body for the main slot and the right-sidebar tab. */
    function StudioPanel(props) {
      const studio = props.studio;
      const t = panelT(props);
      const state = React.useSyncExternalStore(studio.subscribe, studio.getSnapshot);
      const tone = statusTone(state);
      React.useEffect(function () { studio.ensureLoaded(); }, [studio]);
      return h('section', { className: clsx('pp-panel', props.className), 'data-plugin': PLUGIN_ID, 'data-status': tone },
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
            h(FeatureSwitches, { t }),
            h(QuickPromptsCard, { t, quickPrompts: state.quickPrompts }),
          ),
          h('footer', { className: 'pp-foot' },
            h('div', null, t('privacy')),
            h('div', { className: 'pp-foot-version' }, t('version', { v: VERSION })),
          ),
        ),
      );
    }

    function InputStudioPage(props) {
      return h(StudioPanel, { ...props, className: 'pp-studio' });
    }

    function SidebarPanel(props) {
      return h(StudioPanel, props);
    }

    // ------------------------------------------------------------------
    // styles
    // ------------------------------------------------------------------

    const CSS = `
.pp-panel, .pp-toast, .pp-suggestion {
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
  --pp-action-ink: var(--dsw-alias-label-primary-foreground, #fff);
  --pp-raised: var(--dsw-alias-bg-layer-2, #fff);
}
.pp-panel, .pp-toast, .pp-suggestion { box-sizing: border-box; }
.pp-panel * { box-sizing: border-box; }
.pp-panel { container-type: inline-size; position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; color: var(--dsw-alias-label-primary, #1f2328); font-size: 13px; line-height: 1.5; background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, #fff)); }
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
.pp-chip-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c4314b) 12%, transparent); }
.pp-chip-loading { background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 12%, transparent); }
.pp-dot { width: 6px; height: 6px; border-radius: 999px; flex: none; background: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-chip-ready .pp-dot { background: var(--pp-ok-ink); }
.pp-chip-error .pp-dot { background: var(--pp-danger-ink); }
.pp-iconbtn { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, #8a8f98); cursor: pointer; }
.pp-iconbtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.06)); color: var(--dsw-alias-label-primary, #1f2328); }
.pp-iconbtn:disabled { opacity: .58; cursor: default; }
.pp-body { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 10px; }
.pp-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-items: start; }
@container (min-width: 640px) { .pp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.pp-card { display: flex; flex-direction: column; gap: 9px; min-width: 0; padding: 12px; border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: 11px; background: var(--dsw-alias-bg-layer-1, transparent); }
.pp-card-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.pp-card-icon { display: grid; place-items: center; flex: none; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-card-title { flex: 1; margin: 0; min-width: 0; font-size: 12px; font-weight: 650; }
.pp-card-note { flex: none; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-card-desc, .pp-hint { margin: 0; font-size: 11.5px; line-height: 1.45; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-hint-warn { color: var(--pp-warn-ink); }
.pp-badge { flex: none; font-size: 10px; line-height: 16px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 999px; color: var(--dsw-alias-label-secondary, #8a8f98); white-space: nowrap; }
.pp-quick-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
.pp-quick-list li { display: flex; align-items: baseline; gap: 7px; min-width: 0; font-size: 11.5px; }
.pp-quick-label { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pp-quick-text { min-width: 0; color: var(--dsw-alias-label-secondary, #8a8f98); overflow-wrap: anywhere; }
.pp-switch-row { display: flex; align-items: center; gap: 10px; min-width: 0; padding-top: 2px; }
.pp-switch-text { display: flex; flex: 1; flex-direction: column; gap: 1px; min-width: 0; }
.pp-switch-name { font-size: 11.5px; font-weight: 600; }
.pp-switch-desc { font-size: 10.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-switch { position: relative; flex: none; width: 32px; height: 18px; padding: 0; border: 0; border-radius: 999px; background: var(--dsw-alias-border-l2, rgba(0,0,0,.2)); cursor: pointer; transition: background-color .15s ease; }
.pp-switch:disabled { opacity: .55; cursor: default; }
.pp-switch-knob { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 999px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s ease; }
.pp-switch-on { background: var(--pp-accent); }
.pp-switch-on .pp-switch-knob { transform: translateX(14px); }
.pp-suggestions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; margin: 2px 0 4px; }
.pp-suggestion { display: inline-flex; align-items: center; justify-content: center; height: 28px; max-width: 100%; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary, #1f2328); font: inherit; font-size: 12px; line-height: 1; white-space: nowrap; cursor: pointer; transition: background-color .15s ease, border-color .15s ease; }
.pp-suggestion:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.1)); }
.pp-suggestion:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 2px; }
.pp-quick-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 4px; font-size: 12px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-quick-confirm-send, .pp-quick-confirm-cancel { min-height: 26px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 7px; background: transparent; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }
.pp-quick-confirm-send { border-color: var(--pp-accent); color: var(--pp-accent); }
.pp-quick-confirm-send:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.1)); }
.pp-quick-confirm-send:focus-visible, .pp-quick-confirm-cancel:focus-visible { outline: 2px solid var(--pp-accent); outline-offset: 2px; }
.pp-quick-submit { margin: 0 0 4px; font-size: 11px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-toast { cursor: pointer; position: fixed; left: 50%; bottom: 88px; transform: translateX(-50%); z-index: 9999; max-width: min(520px, calc(100vw - 32px)); padding: 8px 12px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 9px; color: var(--dsw-alias-label-primary, #1f2328); background: var(--pp-raised); box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0,0,0,.18)); font-size: 12px; line-height: 1.45; }
.pp-toast-error { border-color: color-mix(in srgb, var(--pp-danger) 45%, transparent); color: var(--pp-danger-ink); }
.pp-warn { display: flex; align-items: flex-start; gap: 7px; padding: 8px 9px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 35%, transparent); border-radius: 8px; color: var(--dsw-alias-label-primary, #1f2328); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #9a6700) 8%, transparent); font-size: 11.5px; line-height: 1.45; min-width: 0; overflow-wrap: anywhere; }
.pp-warn > svg { flex: none; color: var(--pp-warn-ink); }
.pp-warn-detail { margin-top: 3px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-warn .pp-btn { margin-left: auto; flex: none; }
.pp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 7px; font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap; }
.pp-btn-sm { min-height: 26px; padding: 0 8px; font-size: 10.5px; }
.pp-btn-secondary { color: var(--dsw-alias-label-primary, #1f2328); border-color: var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: var(--dsw-alias-bg-base, transparent); }
.pp-btn-secondary:hover { background: var(--dsw-alias-interactive-bg-hover-solid, rgba(0,0,0,.04)); }
.pp-foot { display: flex; flex-direction: column; gap: 3px; padding-top: 2px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #8a8f98); }
.pp-spinner { width: 13px; height: 13px; flex: none; border: 1.8px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: pp-spin .7s linear infinite; }
.pp-spinner-sm { width: 11px; height: 11px; border-width: 1.6px; }
@keyframes pp-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pp-suggestion, .pp-switch, .pp-switch-knob { transition: none; } }
` + (tooltip ? tooltip.CSS : '');

    function ensureStyles() {
      try {
        if (document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]') !== null) return;
        const element = document.createElement('style');
        element.dataset.plugin = PLUGIN_ID;
        element.dataset.pluginCss = STYLE_ID;
        element.textContent = CSS;
        document.head.appendChild(element);
      } catch { /* styling is optional */ }
    }

    // ------------------------------------------------------------------
    // plugin
    // ------------------------------------------------------------------

    return {
      inject: ['slots', 'locale', 'layout'],
      __test: {
        QuickSuggestions,
        QuickPromptsCard,
        FeatureSwitches,
        InputStudioPage,
        SidebarPanel,
        PanelIcon,
        StudioPanel,
        createStudio,
        readQuickPrompts,
        createNavigationStore,
        normalizeView,
        sendQuickPrompt,
        insertQuickPrompt,
        assistantAnswerText,
        formalAnswerOfTurn,
        quickInputStatus,
        decodeQuickInputStatus,
        quickSubmitVerdict,
        panelT,
        NAV_VIEWS,
        FEATURE_KEYS,
        STRINGS,
        CSS,
        QUICK_PROMPTS_PATH,
        Tooltip,
      },
      apply(ctx) {
        if (ctx === null || typeof ctx !== 'object') return undefined;
        ensureStyles();
        try { for (const key of LEGACY_STORAGE_KEYS) window.localStorage.removeItem(key); } catch { /* older versions may have left storage entries */ }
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
        if (slots === null || slots === undefined || typeof slots.inject !== 'function' || typeof slots.register !== 'function') return undefined;
        const studio = createStudio();
        studio.ensureLoaded();
        const nav = createNavigationStore('overview');
        const features = featureStore();
        try { if (typeof features.ensureLoaded === 'function') features.ensureLoaded(); } catch { /* switches stay on */ }
        const safeService = function (name) {
          try { if (typeof ctx.get === 'function') { const value = ctx.get(name); if (value !== undefined) return value; } } catch { /* optional service */ }
          try { return ctx[name]; } catch { return undefined; }
        };
        /** Select this plugin's main panel. */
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
        if (typeof ctx.provide === 'function') {
          try {
            ctx.provide('inputStudioNavigation', { open: openView, views: NAV_VIEWS.slice(), panelId: PANEL_ID, getView: function () { return nav.getSnapshot().view; } });
          } catch (error) {
            try { console.warn('[input-studio] navigation service unavailable', error); } catch { /* no console */ }
          }
        }

        ctx.slots.inject('main', function () {
          return tolerant(function () {
            return slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: function () { return { studio, t }; } }, InputStudioPage);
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
                return slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS, label: function () { return t('panelName'); } }, PanelIcon);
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
              id: PLUGIN_ID, kind: TAB_KIND, priority: 'extension', multiple: false, keepMounted: true,
              title: function () { return t('tabTitle'); },
              guide: [{ id: PANEL_ID, order: 40, title: function () { return t('tabGuideTitle'); }, description: function () { return t('tabGuideDesc'); }, icon: SparklesIcon }],
            });
          }, 'input-studio:tab-type');
          ctx.effect(function () {
            return slots.inject('sidebar.right.pane.tab', function () {
              return tolerant(function () {
                return slots.register({ name: 'sidebar.right.pane.tab', key: PLUGIN_ID, locale: NS, inject: function (sessionId) { return { studio, sessionId: String(sessionId), t }; } }, SidebarPanel);
              });
            });
          }, 'input-studio:tab-body');
        }

        // Only the answer-tail quick prompts remain; the composer action slot is retired.
        ctx.effect(function () {
          return slots.inject('conversation.chat.turnTail', function () {
            return tolerant(function () {
              return slots.register({
                name: 'conversation.chat.turnTail', id: 'input-studio-quick-prompts', order: 30, locale: NS,
                inject: function (sessionId) { return { studio, sessionId: String(sessionId), t }; },
              }, QuickSuggestions);
            });
          });
        }, 'input-studio:quick-suggestions');

        return undefined;
      },
    };
  },
});
