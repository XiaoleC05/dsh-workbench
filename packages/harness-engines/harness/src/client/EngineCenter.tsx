/** Plugins-page tab: information and explicit diagnostics for the eleven engine catalog entries. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { CheckRow, EngineActions } from '../preferences.ts'
import { formatClock } from './console-state.ts'
import type { HarnessKey, NS } from './locales.ts'
import css from './EngineCenter.module.css'
import {
  ENGINE_CENTER_CAPABILITIES, ENGINE_CENTER_ENTRIES, ENGINE_CENTER_FEATURES, ENGINE_CENTER_LIMITS,
  ENGINE_CENTER_SCENARIOS, engineCenterCopyKey, findEngineCenterEntry, isEngineCenterDetectable, isEngineCenterRegistered,
  type EngineCenterEntry, type EngineCenterId, type EngineCenterIntegration,
} from './engine-center-data.ts'

export interface EngineCenterInjected {
  /** Existing Harness actions request; the page only ever calls the `check` diagnostic through it. */
  readonly request?: NonNullable<EngineActions['request']> | undefined
  /** Public Host panel navigation: open the existing Harness engine/model console. */
  readonly openConfig?: (() => void) | undefined
}

export type EngineCenterProps = PropsRuntime<'plugins.tab'> & PropsLocale<typeof NS> & InjectFace<EngineCenterInjected>

export type EngineCenterDetectionStatus = 'unchecked' | 'checking' | 'checked' | 'error' | 'cancelled' | 'missing'

export interface EngineCenterDetection {
  readonly status: EngineCenterDetectionStatus
  readonly row?: CheckRow
  readonly checkedAt?: number
  readonly error?: string
}

const UNCHECKED: EngineCenterDetection = { status: 'unchecked' }

const STATUS_LABEL: Record<EngineCenterDetectionStatus, HarnessKey> = {
  unchecked: 'center.status.unchecked',
  checking: 'center.status.checking',
  checked: 'center.status.checked',
  error: 'center.status.error',
  cancelled: 'center.status.cancelled',
  missing: 'center.status.missing',
}

const INTEGRATION_LABEL: Record<EngineCenterIntegration, HarnessKey> = {
  native: 'center.badge.native',
  integrated: 'center.badge.integrated',
  catalog: 'center.badge.catalog',
}

function errorMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message !== '') return reason.message
  if (typeof reason === 'string' && reason !== '') return reason
  return 'unknown'
}

function asCheckRow(value: unknown): CheckRow | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const text = (key: string): string | undefined => {
    const field: unknown = Reflect.get(value, key)
    return typeof field === 'string' ? field : undefined
  }
  const name = text('name')
  const installed = text('installed')
  const auth = text('auth')
  const network = text('network')
  const models = text('models')
  if (name === undefined || installed === undefined || auth === undefined || network === undefined || models === undefined) return undefined
  return { name, installed, auth, network, models }
}

function findCheckRow(entry: EngineCenterEntry, result: readonly unknown[]): CheckRow | undefined {
  if (entry.checkName === undefined) return undefined
  for (const candidate of result) {
    const row = asCheckRow(candidate)
    if (row?.name === entry.checkName) return row
  }
  return undefined
}

function DetectionResult({ detection, t }: { readonly detection: EngineCenterDetection; readonly t: EngineCenterProps['t'] }): ReactNode {
  const time = detection.checkedAt === undefined ? null : (
    <p className={css.footnote} data-checked-at={detection.checkedAt}>{t('center.detect.checkedAt', { time: formatClock(detection.checkedAt) })}</p>
  )
  if (detection.status === 'unchecked') return <p className={css.footnote}>{t('center.detect.notRun')}</p>
  if (detection.status === 'checking') {
    return <p className={css.footnote} role="status" aria-busy="true">{t('center.detect.checking')}</p>
  }
  if (detection.status === 'checked') {
    const row = detection.row
    if (row === undefined) return null
    const fields = [
      ['installed', t('console.health.field.installed'), row.installed],
      ['auth', t('console.health.field.auth'), row.auth],
      ['network', t('console.health.field.network'), row.network],
      ['models', t('console.health.field.models'), row.models],
    ] as const
    return (
      <>
        <dl className={css.checkList}>
          {fields.map(([field, label, value]) => (
            <div key={field} className={css.checkRow} data-check-row={field}>
              <dt>{label}</dt><dd>{value}</dd>
            </div>
          ))}
        </dl>
        {time}
      </>
    )
  }
  if (detection.status === 'error') {
    return (
      <>
        <p className={css.error} role="alert">{t('center.detect.error', { message: detection.error ?? 'unknown' })}</p>
        {time}
      </>
    )
  }
  if (detection.status === 'cancelled') {
    return (
      <>
        <p className={css.footnote} role="status">{t('center.detect.cancelled')}</p>
        {time}
      </>
    )
  }
  return (
    <>
      <p className={css.footnote} role="status">{t('center.detect.missing')}</p>
      {time}
    </>
  )
}

function InstallGuidance({ entry, t }: { readonly entry: EngineCenterEntry; readonly t: EngineCenterProps['t'] }): ReactNode {
  const install = entry.install
  if (install.kind === 'builtin') return <p>{t('center.action.installBuiltin')}</p>
  if (install.kind === 'command') {
    return (
      <>
        <p>{t('center.action.installSafety')}</p>
        <p>{t('center.action.installCommand')}</p>
        <ul className={css.commandList}>
          {install.commands.map(command => <li key={command}><code>{command}</code></li>)}
        </ul>
        <p>{t('center.action.installNext')}</p>
      </>
    )
  }
  if (install.kind === 'manual') {
    return (
      <>
        <p>{t('center.action.installManual')}</p>
        <p>{t('center.action.installNext')}</p>
      </>
    )
  }
  return <p>{t('center.action.installUnavailable')}</p>
}

function EngineCenterActions({ entry, detection, requestAvailable, onCheck, onCancel, onConfigure, t }: {
  readonly entry: EngineCenterEntry
  readonly detection: EngineCenterDetection
  readonly requestAvailable: boolean
  readonly onCheck: () => void
  readonly onCancel: () => void
  readonly onConfigure?: (() => void) | undefined
  readonly t: EngineCenterProps['t']
}): ReactNode {
  const [installOpen, setInstallOpen] = useState(false)
  const detectable = isEngineCenterDetectable(entry)
  const configureAction = isEngineCenterRegistered(entry) ? onConfigure : undefined
  const detectionHint = !detectable
    ? 'center.detect.catalog'
    : requestAvailable ? 'center.action.detectHint' : 'center.detect.unsupported'
  const configureHint = !isEngineCenterRegistered(entry)
    ? 'center.action.configureCatalog'
    : configureAction === undefined ? 'center.action.configureUnsupported' : 'center.action.configureHint'
  return (
    <section className={css.actions} aria-labelledby="harness-engine-center-actions">
      <h3 id="harness-engine-center-actions">{t('center.section.actions')}</h3>
      <p className={css.note}>{t('center.actions.note')}</p>
      <div className={css.actionGrid}>
        <article className={css.actionCard} data-action="browse">
          <h4>{t('center.action.browse')}</h4>
          <p>{t('center.action.browseHint')}</p>
          <span className={css.availableTag}>{t('center.action.available')}</span>
        </article>
        <article className={css.actionCard} data-action="install">
          <h4>{t('center.action.install')}</h4>
          <p>{t('center.action.installHint')}</p>
          <button
            type="button" className={css.button} aria-expanded={installOpen}
            aria-controls="harness-engine-center-install-guidance"
            onClick={() => { setInstallOpen(open => !open) }}
          >
            {installOpen ? t('center.action.installClose') : t('center.action.installOpen')}
          </button>
          {installOpen ? (
            <div id="harness-engine-center-install-guidance" className={css.installPanel} data-install-guidance="open">
              <InstallGuidance entry={entry} t={t} />
            </div>
          ) : null}
        </article>
        <article className={css.actionCard} data-action="configure">
          <h4>{t('center.action.configure')}</h4>
          <p id="harness-engine-center-configure-reason">{t(configureHint)}</p>
          {configureAction === undefined ? (
            <button type="button" className={css.button} disabled
              aria-describedby="harness-engine-center-configure-reason">{t('center.action.configure')}</button>
          ) : (
            <button type="button" className={css.button} onClick={configureAction}>{t('center.action.configure')}</button>
          )}
        </article>
        <article className={css.actionCard} data-action="detect">
          <h4>{t('center.action.detect')}</h4>
          <p id="harness-engine-center-detect-reason">{t(detectionHint)}</p>
          {detectable && requestAvailable ? (
            detection.status === 'checking' ? (
              <button type="button" className={css.button} onClick={onCancel}>{t('center.detect.cancel')}</button>
            ) : (
              <button type="button" className={css.button} onClick={onCheck}>{t('center.action.detect')}</button>
            )
          ) : (
            <button type="button" className={css.button} disabled
              aria-describedby="harness-engine-center-detect-reason">{t('center.action.detect')}</button>
          )}
          {detectable && requestAvailable ? <DetectionResult detection={detection} t={t} /> : null}
        </article>
        <article className={css.actionCard} data-action="test">
          <h4>{t('center.action.test')}</h4>
          <p id="harness-engine-center-test-reason">{t('center.action.testHint')}</p>
          <button type="button" className={css.button} disabled
            aria-describedby="harness-engine-center-test-reason">{t('center.action.test')}</button>
          <p className={css.footnote}>{t('center.action.testStates')}</p>
        </article>
      </div>
    </section>
  )
}

function EngineCenterDetail({ entry, closePage, detection, requestAvailable, onCheck, onCancel, onConfigure, t }: {
  readonly entry: EngineCenterEntry
  readonly closePage: () => void
  readonly detection: EngineCenterDetection
  readonly requestAvailable: boolean
  readonly onCheck: () => void
  readonly onCancel: () => void
  readonly onConfigure?: (() => void) | undefined
  readonly t: EngineCenterProps['t']
}): ReactNode {
  return (
    <article className={css.page} data-engine-center="detail" data-engine-id={entry.id}>
      <button type="button" className={`${css.button} ${css.backButton}`} onClick={closePage}>{t('center.back')}</button>
      <header className={css.header}>
        <div className={css.titleRow}>
          <h2>{entry.name}</h2>
          <span className={css.badge} data-integration={entry.integration}>{t(INTEGRATION_LABEL[entry.integration])}</span>
          <span className={css.status} data-status={detection.status}>{t('center.statusLabel')}: {t(STATUS_LABEL[detection.status])}</span>
        </div>
        <p className={css.lead}>{t(engineCenterCopyKey(entry.id, 'summary'))}</p>
        <p className={css.note}>{t('center.detailNote')}</p>
      </header>
      <section className={css.section} aria-labelledby="harness-engine-center-intro">
        <h3 id="harness-engine-center-intro">{t('center.section.intro')}</h3>
        <p>{t(engineCenterCopyKey(entry.id, 'intro'))}</p>
      </section>
      <div className={css.columns}>
        <section className={css.section} aria-labelledby="harness-engine-center-features">
          <h3 id="harness-engine-center-features">{t('center.section.features')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_FEATURES.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `feature.${index}`))}</li>)}
          </ul>
        </section>
        <section className={css.section} aria-labelledby="harness-engine-center-scenarios">
          <h3 id="harness-engine-center-scenarios">{t('center.section.scenarios')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_SCENARIOS.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `scenario.${index}`))}</li>)}
          </ul>
        </section>
      </div>
      <div className={css.columns}>
        <section className={css.section} aria-labelledby="harness-engine-center-capabilities">
          <h3 id="harness-engine-center-capabilities">{t('center.section.capabilities')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_CAPABILITIES.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `capability.${index}`))}</li>)}
          </ul>
        </section>
        <section className={css.section} aria-labelledby="harness-engine-center-limits">
          <h3 id="harness-engine-center-limits">{t('center.section.limits')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_LIMITS.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `limit.${index}`))}</li>)}
          </ul>
        </section>
      </div>
      <EngineCenterActions
        entry={entry} detection={detection} requestAvailable={requestAvailable}
        onCheck={onCheck} onCancel={onCancel} onConfigure={onConfigure} t={t}
      />
    </article>
  )
}

/** Render the engine list or one engine detail page from the public plugins.tab owner props. */
export function EngineCenter({ page, openPage, closePage, request, openConfig, t }: EngineCenterProps): ReactNode {
  const [detections, setDetections] = useState<Partial<Record<EngineCenterId, EngineCenterDetection>>>({})
  const controllers = useRef(new Map<EngineCenterId, AbortController>())
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const active = controllers.current
    return () => {
      mounted.current = false
      for (const controller of active.values()) controller.abort()
      active.clear()
    }
  }, [])
  const detectionOf = (id: EngineCenterId): EngineCenterDetection => detections[id] ?? UNCHECKED
  const putDetection = (id: EngineCenterId, detection: EngineCenterDetection): void => {
    setDetections(previous => ({ ...previous, [id]: detection }))
  }
  const runCheck = async (entry: EngineCenterEntry): Promise<void> => {
    if (request === undefined || !isEngineCenterDetectable(entry) || controllers.current.has(entry.id)) return
    const controller = new AbortController()
    controllers.current.set(entry.id, controller)
    putDetection(entry.id, { status: 'checking' })
    try {
      const result = await request('check', undefined, controller.signal)
      if (!mounted.current || controllers.current.get(entry.id) !== controller) return
      controller.signal.throwIfAborted()
      if (!Array.isArray(result)) throw new Error('invalid')
      const checkedAt = Date.now()
      const row = findCheckRow(entry, result)
      putDetection(entry.id, row === undefined ? { status: 'missing', checkedAt } : { status: 'checked', row, checkedAt })
    } catch (reason) {
      if (!mounted.current || controllers.current.get(entry.id) !== controller) return
      controllers.current.delete(entry.id)
      putDetection(entry.id, controller.signal.aborted
        ? { status: 'cancelled', checkedAt: Date.now() }
        : { status: 'error', error: errorMessage(reason), checkedAt: Date.now() })
    } finally {
      if (controllers.current.get(entry.id) === controller) controllers.current.delete(entry.id)
    }
  }
  const cancelCheck = (entry: EngineCenterEntry): void => {
    const controller = controllers.current.get(entry.id)
    if (controller === undefined) return
    controllers.current.delete(entry.id)
    controller.abort()
    putDetection(entry.id, { status: 'cancelled', checkedAt: Date.now() })
  }
  const selected = page === undefined ? undefined : findEngineCenterEntry(page)
  if (selected !== undefined) {
    const openConfigAction = openConfig
    const configure = isEngineCenterRegistered(selected) && openConfigAction !== undefined
      ? (): void => { closePage(); openConfigAction() }
      : undefined
    return (
      <EngineCenterDetail
        entry={selected} closePage={closePage} detection={detectionOf(selected.id)}
        requestAvailable={request !== undefined}
        onCheck={() => { void runCheck(selected) }}
        onCancel={() => { cancelCheck(selected) }}
        onConfigure={configure}
        t={t}
      />
    )
  }
  return (
    <div className={css.page} data-engine-center="list">
      <header className={css.header}>
        <div className={css.titleRow}>
          <h2>{t('center.title')}</h2>
          <span className={css.count}>{t('center.count', { n: ENGINE_CENTER_ENTRIES.length })}</span>
        </div>
        <p className={css.lead}>{t('center.subtitle')}</p>
        <div className={css.statusRow}>
          <span>{t('center.listHint')}</span>
        </div>
      </header>
      <ul className={css.grid} aria-label={t('center.listAria')}>
        {ENGINE_CENTER_ENTRIES.map(entry => {
          const detection = detectionOf(entry.id)
          return (
            <li key={entry.id}>
              <button type="button" className={css.card} data-engine-id={entry.id}
                aria-label={t('center.openAria', { name: entry.name })} onClick={() => { openPage(entry.id) }}>
                <span className={css.cardHead}>
                  <span className={css.engineName}>{entry.name}</span>
                  <span className={css.badge} data-integration={entry.integration}>{t(INTEGRATION_LABEL[entry.integration])}</span>
                </span>
                <span className={css.cardSummary}>{t(engineCenterCopyKey(entry.id, 'summary'))}</span>
                <span className={css.cardMeta}>
                  <span className={css.status} data-status={detection.status}>{t(STATUS_LABEL[detection.status])}</span>
                  <span className={css.openLink}>{t('center.open')}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className={css.footnote}>{t('center.listFootnote')}</p>
    </div>
  )
}

export default EngineCenter
