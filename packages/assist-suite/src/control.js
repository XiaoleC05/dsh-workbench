// Read-only control-plane snapshot for the SRE console.
// Aggregates module health without exposing profile facts, prompts, audio or credentials.

import { FEATURES } from './features.js'
import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, sendError, sendJson } from './web.js'

export const CONTROL_PATH = '/assist-suite/control'
export const METRICS_PATH = '/assist-suite/metrics'

export function mountControlRoute(ctx, services) {
  const log = createModuleLogger(ctx, 'assist-control')
  const webServer = safeGet(ctx, 'webServer')
  if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
    log('warn', 'control.no-web-server')
    return () => {}
  }
  const { gate, metrics, audit, proPrompt, style, persona, version = '0.6.0' } = services
  const catalog = new Map(FEATURES.map(item => [item.id, item]))

  async function snapshot() {
    const generatedAt = new Date().toISOString()
    const risks = []
    const risk = (level, code, title, detail) => risks.push({ level, code, title, detail })
    let promptStatus = null
    let promptError = ''
    if (proPrompt === undefined || proPrompt === null) {
      risk('info', 'PROMPT_OFF', '输入增强未启用', 'profile 配置关闭了 pro-prompt，或宿主没有 Web 服务。')
    } else {
      try {
        promptStatus = await proPrompt.voice.status()
      } catch (error) {
        promptError = error instanceof Error ? error.message : String(error)
        risk('error', 'PROMPT_STATUS', '输入增强状态读取失败', '本地语音状态暂不可用，请查看宿主日志。')
      }
    }
    if (promptStatus !== null) {
      const asr = promptStatus.asr !== null && typeof promptStatus.asr === 'object' ? promptStatus.asr : {}
      if (gate('voice') && asr.ready !== true) {
        if (asr.state === 'downloading') risk('info', 'MODEL_DOWNLOADING', '本地语音模型准备中', '正在下载并校验模型，完成后可离线识别。')
        else if (asr.state === 'error' || asr.state === 'invalid') risk('error', 'MODEL_UNAVAILABLE', '本地语音模型不可用', asr.error || '请检查模型目录或重新准备模型。')
        else risk('warning', 'MODEL_MISSING', '本地语音模型未准备', '首次使用前需显式下载约 230 MB 模型；转写本身不联网。')
      }
      if (promptStatus.defaultPersisted === false) risk('warning', 'MODE_NOT_PERSISTED', '默认优化模式未写入配置', '当前仅本次运行生效。')
      if (!gate('voice')) risk('info', 'VOICE_OFF', '离线语音已关闭', '输入框不显示麦克风按钮。')
      if (!gate('optimize')) risk('info', 'OPTIMIZE_OFF', '提示词优化已关闭', '输入框不显示 ✦ 按钮。')
    }

    let styleSummary = null
    if (style !== undefined && style !== null && typeof style.getState === 'function') {
      try {
        const state = style.getState()
        styleSummary = {
          enabled: state.enabled !== false, checked: state.check.checked, hits: state.check.hits,
          words: Object.values(state.check.byWord ?? {}).reduce((sum, count) => sum + (Number(count) || 0), 0),
          commentHits: state.check.commentHits, persisted: state.persisted !== false,
        }
        if (state.persisted === false) risk('warning', 'STYLE_NOT_PERSISTED', '风格预设未写入配置', '当前仅在本次运行生效。')
      } catch {
        risk('warning', 'STYLE_STATUS', '风格状态读取失败', '风格检查统计暂不可用。')
      }
    }
    if (!gate('style')) risk('info', 'STYLE_OFF', '风格预设已关闭', '不注入表达风格提示，也不统计禁用词。')

    let personaSummary = { ready: false, stats: { sections: 0, facts: 0, styles: 0, activeStyles: 0 }, error: '' }
    if (persona !== undefined && persona !== null && persona.services?.facade !== undefined) {
      try {
        const data = await persona.services.facade.list()
        personaSummary = { ready: data.health.ready === true, stats: data.stats, error: data.health.error || '' }
        if (!personaSummary.ready) risk('warning', 'PERSONA_UNAVAILABLE', '画像与规则卡存储未就绪', '管理后台暂时只能读取空状态。')
      } catch (error) {
        personaSummary.error = error instanceof Error ? error.message : String(error)
        risk('warning', 'PERSONA_UNAVAILABLE', '画像与规则卡存储未就绪', '管理后台写入可能失败，请稍后重试。')
      }
    }
    if (!gate('profile')) risk('info', 'PROFILE_OFF', '用户画像注入已关闭', '画像事实仍保留在本机，不参与提示词。')
    if (!gate('styleCards')) risk('info', 'CARDS_OFF', '规则卡注入已关闭', '规则卡仍保留在本机，不参与提示词。')

    let usage = null
    try {
      usage = await metrics.snapshot({ days: 7 })
      if (usage.health.ok !== true) risk('warning', 'METRICS_STORAGE', '用量统计暂未落盘', '功能不受影响；统计数据可能在重启后丢失。')
    } catch {
      risk('warning', 'METRICS_UNAVAILABLE', '用量统计暂不可用', '仅影响看板展示。')
    }
    let recent = { entries: [], total: 0, health: { ok: false, error: '' } }
    try {
      recent = await audit.list({ limit: 20 })
      if (recent.health.ok !== true) risk('warning', 'AUDIT_STORAGE', '操作审计暂未落盘', '功能不受影响；审计记录可能在重启后丢失。')
    } catch {
      risk('warning', 'AUDIT_UNAVAILABLE', '操作审计暂不可用', '仅影响控制台展示。')
    }

    const features = gate.snapshot().map(item => {
      const meta = catalog.get(item.id) ?? { zh: item.id, zhDesc: '' }
      return { ...item, name: meta.zh, description: meta.zhDesc }
    })
    const hasError = risks.some(item => item.level === 'error')
    const hasWarning = risks.some(item => item.level === 'warning')
    const asr = promptStatus?.asr ?? null
    return {
      version, generatedAt,
      health: { status: hasError ? 'error' : hasWarning ? 'degraded' : 'ok', risks },
      features,
      proPrompt: promptStatus === null ? { available: false, error: promptError } : {
        available: true, offlineRecognition: promptStatus.offlineRecognition === true,
        asrReady: promptStatus.asrReady === true, modelState: promptStatus.modelState || asr?.state || 'missing',
        asr: asr === null ? null : {
          engine: asr.engine, provider: asr.provider, model: asr.model, modelLabel: asr.modelLabel,
          ready: asr.ready === true, state: asr.state, totalBytes: asr.totalBytes, error: asr.error || '',
          directoryKind: asr.directoryKind || 'managed',
          download: asr.download === null || typeof asr.download !== 'object' ? null : {
            name: typeof asr.download.name === 'string' ? asr.download.name : '',
            percent: typeof asr.download.percent === 'number' ? asr.download.percent : 0,
            receivedBytes: asr.download.receivedBytes ?? 0, totalBytes: asr.totalBytes ?? 0,
          },
          files: Array.isArray(asr.files) ? asr.files.map(file => ({ key: file.key, name: file.name, valid: file.state === 'ready', state: file.state || 'missing', bytes: file.size ?? 0 })) : [],
        },
        language: promptStatus.language, maxSeconds: promptStatus.maxSeconds, polish: promptStatus.polish,
        polishProvider: promptStatus.polishProvider, defaultMode: promptStatus.defaultMode, defaultPersisted: promptStatus.defaultPersisted !== false,
        version: promptStatus.version,
      },
      style: styleSummary,
      persona: personaSummary,
      answerMode: { controller: services.answerMode !== undefined && services.answerMode !== null, enabled: gate('answerMode') },
      usage,
      audit: { entries: recent.entries, total: recent.total, health: recent.health },
    }
  }

  const handler = async (req, res, peer) => {
    const rejection = guard(ctx, req, peer)
    if (rejection) { sendError(req, res, rejection.status, rejection.code, guardMessage(rejection.code)); return }
    const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD')
      res.setHeader('cache-control', 'no-store')
      res.end()
      return undefined
    }
    try {
      sendJson(req, res, 200, { ok: true, data: await snapshot() })
    } catch (error) {
      log('warn', 'control.snapshot-failed', { message: error instanceof Error ? error.message.slice(0, 160) : 'unknown' })
      sendError(req, res, 503, 'CONTROL_UNAVAILABLE', '控制台状态暂时不可用，请稍后重试。')
    }
    return undefined
  }
  const metricsHandler = async (req, res, peer) => {
    const rejection = guard(ctx, req, peer)
    if (rejection) { sendError(req, res, rejection.status, rejection.code, guardMessage(rejection.code)); return undefined }
    const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD')
      res.setHeader('cache-control', 'no-store')
      res.end()
      return undefined
    }
    let requested = 7
    try {
      const parsed = Number(new URL(req.url ?? METRICS_PATH, 'http://localhost').searchParams.get('days'))
      if ([7, 14, 30].includes(parsed)) requested = parsed
    } catch { requested = 7 }
    try {
      sendJson(req, res, 200, { ok: true, data: await metrics.snapshot({ days: requested }) })
    } catch {
      log('warn', 'metrics.snapshot-failed', {})
      sendError(req, res, 503, 'METRICS_UNAVAILABLE', '用量统计暂时不可用，请稍后重试。')
    }
    return undefined
  }
  const registerRoute = (path, routeHandler, label) => {
    try {
      const register = () => webServer.register({ kind: 'exact', path, handler: routeHandler })
      const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, label) : register()
      return typeof dispose === 'function' ? dispose : () => {}
    } catch (error) {
      log('warn', 'control.route-failed', { path, message: error instanceof Error ? error.message.slice(0, 160) : 'unknown' })
      return () => {}
    }
  }
  const disposeControl = registerRoute(CONTROL_PATH, handler, 'assist-suite:control-route')
  const disposeMetrics = registerRoute(METRICS_PATH, metricsHandler, 'assist-suite:metrics-route')
  return () => { disposeControl(); disposeMetrics() }
}
