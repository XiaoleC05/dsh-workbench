/** Stable composer-dock summary for the active route and external process state. */
import { useState, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ModelCatalogSnapshot } from './route.ts'
import { routeDetails } from './route.ts'
import { isProcessBusy, type ProcessSnapshot } from './processes.ts'
import type { NS } from './locales.ts'
import type {} from './projections.ts'
import css from './DockStatus.module.css'

export interface DockStatusInjected {
  hooks: {
    catalog: ObservableSnapshot<ModelCatalogSnapshot | null>
    processes: ObservableSnapshot<ProcessSnapshot>
  }
  /** Open a fresh Session in the current workspace. Null means success; otherwise the string is the failure. */
  newSession: () => Promise<string | null>
  /** Retry the external process status and renew its bounded retry budget. */
  retryProcesses: () => void
}

export type DockStatusProps = PropsRuntime<'conversation.composer.dock'>
  & PropsLocale<typeof NS> & InjectFace<DockStatusInjected>

function LockIcon(): ReactNode {
  return (
    <svg className={css.lock} viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.6" />
      <path d="M5.5 7V5.1a2.5 2.5 0 0 1 5 0V7" />
    </svg>
  )
}

/**
 * Keep the active engine/model/effort and external process state readable below the composer.
 * Missing data holds a same-height placeholder; failed process reads keep and mark the last valid snapshot.
 * @param props - Session projections, process source, new-Session action, and locale.
 * @returns the dock item for root Sessions.
 */
export function DockStatus({
  sessionId, useProjection, useSession, useSessions, useCatalog, useProcesses, newSession, retryProcesses, t,
}: DockStatusProps): ReactNode {
  const lock = useProjection('modelSelectionLock')
  const recorded = useProjection('modelSelection')?.next ?? null
  const roster = useProjection('harnessEngines')
  const addressed = useSession(snapshot => snapshot.subagent !== null)
  const listed = useSessions(state => state.byId[sessionId]?.origin === 'subagent')
  const catalog = useCatalog(value => value)
  const processes = useProcesses(value => value)
  const [failure, setFailure] = useState<string>()
  if (addressed || listed) return null
  const locked = lock?.selection != null
  const selection = lock?.selection ?? recorded ?? catalog?.default ?? null
  const engines = catalog?.engines ?? roster?.engines ?? []
  const details = routeDetails({ engines, selection, groups: catalog?.groups ?? [] })
  const engineName = details?.engine ?? selection?.provider
  const modelName = details?.model ?? selection?.model
  const effortName = details?.effort ?? t('engine.effortDefault')
  const loading = selection === null && catalog === null && roster === undefined && lock === undefined
  const stateLabel = locked ? t('engine.locked') : selection !== null ? t('engine.selected') : t('engine.unselected')
  const routeAria = selection === null
    ? undefined
    : t('dock.routeAria', { engine: engineName ?? '', model: modelName ?? '', effort: effortName, state: stateLabel })
  const openNewSession = (): void => {
    void newSession().then((error) => { setFailure(error ?? undefined) }, (reason: unknown) => {
      setFailure(reason instanceof Error ? reason.message : String(reason))
    })
  }
  let processText: string | null = null
  let processTone: 'busy' | 'ok' | 'error' | 'neutral' = 'neutral'
  let processTitle: string | undefined
  if (processes.status === 'loading') {
    processText = t('dock.processLoading')
  } else if (processes.status === 'ready') {
    if (processes.engine === null) {
      processText = t('dock.processEmpty')
    } else {
      const busy = isProcessBusy(processes.engine)
      processText = t('dock.processLive', {
        engine: processes.engine.engine,
        state: busy ? t('dock.processBusy') : t('dock.processIdle'),
      })
      processTone = busy ? 'busy' : 'ok'
    }
  } else if (processes.status === 'error') {
    const engine = processes.engine
    processText = engine === null
      ? t('dock.processError')
      : t('dock.processStale', {
        engine: engine.engine,
        state: isProcessBusy(engine) ? t('dock.processBusy') : t('dock.processIdle'),
      })
    processTone = 'error'
    processTitle = t('dock.processErrorTitle', { message: processes.error ?? '' })
  }
  const processDot = processTone === 'busy' ? css.dotBusy
    : processTone === 'ok' ? css.dotOk
      : processTone === 'error' ? css.dotError : css.dotNeutral
  return (
    <div className={css.root} data-dock-state={locked ? 'locked' : 'selected'}>
      {loading ? (
        <span className={css.placeholder} role="status" aria-label={t('dock.routeLoading')}>
          <span className={css.skeleton} aria-hidden="true" />
          <span className={css.srOnly}>{t('dock.routeLoading')}</span>
        </span>
      ) : selection === null ? (
        <span className={css.route} data-engine-state="unselected">{t('dock.routeUnselected')}</span>
      ) : (
        <span className={css.route} role="group" aria-label={routeAria} title={locked ? t('panel.locked') : t('engine.lockHint')}>
          <span className={css.routeText}>{engineName} · {modelName} · {effortName}</span>
          {locked ? (
            <span className={css.locked}><LockIcon />{t('engine.locked')}</span>
          ) : (
            <span className={css.state}>{t('engine.selected')}</span>
          )}
        </span>
      )}
      {locked && (
        <button type="button" className={css.action} onClick={openNewSession} title={t('engine.newSessionHint')}>
          {t('engine.newSession')}
        </button>
      )}
      {processText !== null && (
        <span className={css.process} role="status" data-process-status={processes.status} title={processTitle}>
          {processes.status === 'loading'
            ? <span className={css.dotLoading} aria-hidden="true" />
            : <span className={css.dot + ' ' + processDot} aria-hidden="true" />}
          <span className={css.processText}>{processText}</span>
          {processes.status === 'error' && processes.retrying && (
            <span className={css.retrying}>{t('dock.processRetrying')}</span>
          )}
          {processes.status === 'error' && !processes.retrying && (
            <button type="button" className={css.retry} onClick={retryProcesses}>{t('dock.processRetry')}</button>
          )}
        </span>
      )}
      {failure !== undefined && (
        <span className={css.error} role="alert">{t('error.newSession', { message: failure })}</span>
      )}
    </div>
  )
}
